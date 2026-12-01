import type { CSSProperties } from "react";

import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./slideEdit.logic";
import { slideCuesOf, slideMotionOf } from "./slideMotion.logic";
import {
  ROOM_SLIDE_VIDEO_ATTR,
  ROOM_SLIDE_VIDEO_AUTOPLAY_ATTR,
  type RoomSlideVideo,
  roomSlideVideoOf,
  roomSlideVideoPlayer,
} from "@t3tools/shared/roomSlideVideo";

/** A video on a slide as Present plays it: where it is, and the steps it shows between. */
export interface SlideVideoSpot {
  readonly video: RoomSlideVideo;
  readonly autoplay: boolean;
  readonly label: string;
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly radius: string;
  /** The first step it shows at, and the step it leaves at (null: it stays). */
  readonly from: number;
  readonly until: number | null;
}

const px = (value: string) => {
  const found = /^(-?\d+(?:\.\d+)?)px$/.exec(value.trim());
  return found === null ? null : Number(found[1]);
};

/**
 * The videos a slide's page holds, read from their `data-tj-video` attribute alone (checked
 * strictly) and their inline place; anything else on the element is ignored. Hidden ones and those
 * with no place in pixels are left out.
 */
export function slideVideoSpots(body: string): Array<SlideVideoSpot> {
  if (!body.includes(ROOM_SLIDE_VIDEO_ATTR)) return [];
  const doc = new DOMParser().parseFromString(body, "text/html");
  const section = doc.body.querySelector(":scope > section") ?? doc.querySelector("section");
  if (section === null) return [];
  const steps = slideMotionOf(body).steps.map((step) => step.number);
  const spots: Array<SlideVideoSpot> = [];
  for (const el of Array.from(section.querySelectorAll(`[${ROOM_SLIDE_VIDEO_ATTR}]`))) {
    const video = roomSlideVideoOf(el.getAttribute(ROOM_SLIDE_VIDEO_ATTR));
    if (video === null || !(el instanceof HTMLElement)) continue;
    let top: Element = el;
    let x = px(el.style.left);
    let y = px(el.style.top);
    const w = px(el.style.width);
    const h = px(el.style.height);
    for (let at = el.parentElement; at !== null && at !== section; at = at.parentElement) {
      if (!(at instanceof HTMLElement)) break;
      x = x === null ? null : x + (px(at.style.left) ?? 0);
      y = y === null ? null : y + (px(at.style.top) ?? 0);
      top = at;
    }
    if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) continue;
    if (top.hasAttribute("data-tj-hide") || el.hasAttribute("data-tj-hide")) continue;
    const cues = slideCuesOf((name) => top.getAttribute(name));
    const place = (step: number | undefined) =>
      step === undefined ? null : steps.indexOf(step) + 1 || null;
    spots.push({
      video,
      autoplay: el.hasAttribute(ROOM_SLIDE_VIDEO_AUTOPLAY_ATTR),
      label: (el.getAttribute("aria-label") ?? "").trim().slice(0, 200) || "Video",
      box: { x, y, w, h },
      radius: el.style.borderRadius.slice(0, 40),
      from: place(cues.build?.step) ?? 0,
      until: place(cues.exit?.step),
    });
  }
  return spots;
}

/**
 * The players of the shown slide's videos, over the slide: mounted while the slide is shown and
 * gone when it changes, which stops them. Each person watching loads their own player.
 */
export function SlideVideoLayer({
  body,
  step,
  style,
}: {
  readonly body: string;
  readonly step: number;
  readonly style: CSSProperties;
}) {
  const spots = slideVideoSpots(body);
  if (spots.length === 0) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[4] m-auto"
      style={style}
      data-slide-videos
    >
      {spots.map((spot) =>
        step >= spot.from && (spot.until === null || step < spot.until) ? (
          <div
            key={`${spot.box.x},${spot.box.y},${spot.box.w},${spot.box.h}:${spot.video.id}`}
            className="pointer-events-auto absolute overflow-hidden bg-black"
            style={{
              left: `${(spot.box.x / SLIDE_WIDTH) * 100}%`,
              top: `${(spot.box.y / SLIDE_HEIGHT) * 100}%`,
              width: `${(spot.box.w / SLIDE_WIDTH) * 100}%`,
              height: `${(spot.box.h / SLIDE_HEIGHT) * 100}%`,
              borderRadius: spot.radius === "" ? undefined : spot.radius,
            }}
          >
            <VideoPlayer spot={spot} />
          </div>
        ) : null,
      )}
    </div>
  );
}

function VideoPlayer({ spot }: { readonly spot: SlideVideoSpot }) {
  const player = roomSlideVideoPlayer(spot.video, spot.autoplay);
  if (player === null) {
    return (
      <video
        src={spot.video.id}
        aria-label={spot.label}
        controls
        playsInline
        preload="metadata"
        autoPlay={spot.autoplay}
        className="size-full"
      />
    );
  }
  return (
    <iframe
      src={player}
      title={spot.label}
      // oxlint-disable-next-line react/iframe-missing-sandbox -- a player on its own origin needs both; the pair only lets a frame escape on our origin
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="size-full border-0"
    />
  );
}
