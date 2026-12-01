import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";

import { Button } from "../../ui/button";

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
  /** The `data-tj-id` of its element on the slide, which click actions name. */
  readonly id: string | null;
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
    const id = (top.getAttribute("data-tj-id") ?? "").trim();
    spots.push({
      id: /^[a-z0-9]{4,12}$/.test(id) ? id : null,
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

const PLAYER = "data-slide-video-player";

/**
 * Whether a video player's frame has the keyboard in the window `where` names once mounted: that
 * one frame, or with `frame` null any player. Keys pressed in another site's frame never reach
 * Present, so it says when one has them.
 */
export function usePlayerFocused(
  where: () => { readonly view: Window; readonly frame: Element | null } | null,
): boolean {
  const [focused, setFocused] = useState(false);
  const whereRef = useRef(where);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows where the window's keyboard focus is, which a frame's own clicks change unseen
  useEffect(() => {
    const at = whereRef.current();
    if (at === null) return;
    const { view, frame } = at;
    const doc = view.document;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const active = doc.activeElement;
      setFocused(frame === null ? active?.hasAttribute(PLAYER) === true : active === frame);
    };
    // The window loses focus to a frame before the frame shows as the one focused.
    const blurred = () => {
      clearTimeout(timer);
      timer = setTimeout(check, 0);
    };
    view.addEventListener("blur", blurred);
    view.addEventListener("focus", check);
    doc.addEventListener("focusin", check);
    return () => {
      clearTimeout(timer);
      view.removeEventListener("blur", blurred);
      view.removeEventListener("focus", check);
      doc.removeEventListener("focusin", check);
    };
  }, []);
  return focused;
}

/**
 * The players of the shown slide's videos, over the slide: mounted while the slide is shown and
 * gone when it changes, which stops them. Each person watching loads their own player.
 */
export function SlideVideoLayer({
  body,
  step,
  style,
  playing,
}: {
  readonly body: string;
  readonly step: number;
  readonly style: CSSProperties;
  /** Whether a click action started or stopped each video, by its element's `data-tj-id`. */
  readonly playing?: ReadonlyMap<string, boolean> | undefined;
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
          <VideoSpot
            key={`${spot.box.x},${spot.box.y},${spot.box.w},${spot.box.h}:${spot.video.id}`}
            spot={spot}
            playing={spot.id === null ? undefined : playing?.get(spot.id)}
          />
        ) : null,
      )}
    </div>
  );
}

/** One player, and while its frame has the keyboard, a way back to Present's keys beside it. */
function VideoSpot({
  spot,
  playing,
}: {
  readonly spot: SlideVideoSpot;
  readonly playing: boolean | undefined;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const focused = usePlayerFocused(() => {
    const frame = frameRef.current;
    const view = frame?.ownerDocument.defaultView;
    return frame === null || view === null || view === undefined ? null : { view, frame };
  });
  const low = spot.box.y + spot.box.h > SLIDE_HEIGHT * 0.9;
  return (
    <>
      <div
        className="pointer-events-auto absolute overflow-hidden bg-black"
        style={{
          left: `${(spot.box.x / SLIDE_WIDTH) * 100}%`,
          top: `${(spot.box.y / SLIDE_HEIGHT) * 100}%`,
          width: `${(spot.box.w / SLIDE_WIDTH) * 100}%`,
          height: `${(spot.box.h / SLIDE_HEIGHT) * 100}%`,
          borderRadius: spot.radius === "" ? undefined : spot.radius,
        }}
      >
        <VideoPlayer spot={spot} frameRef={frameRef} playing={playing} />
      </div>
      {/* Right after the player, so Tab out of its frame comes here. */}
      {focused ? (
        <div
          className={`pointer-events-auto absolute ${low ? "-translate-y-[calc(100%+0.5rem)]" : "translate-y-2"}`}
          style={{
            left: `${(spot.box.x / SLIDE_WIDTH) * 100}%`,
            top: `${((low ? spot.box.y : spot.box.y + spot.box.h) / SLIDE_HEIGHT) * 100}%`,
          }}
        >
          <Button size="xs" variant="overlay">
            Click here or press Tab to use the arrow keys
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** What a player on another site is asked to do, in each one's own words; others ignore it. */
const PLAYER_SAYS = {
  play: ['{"event":"command","func":"playVideo","args":[]}', '{"method":"play"}'],
  pause: ['{"event":"command","func":"pauseVideo","args":[]}', '{"method":"pause"}'],
} as const;

function VideoPlayer({
  spot,
  frameRef,
  playing,
}: {
  readonly spot: SlideVideoSpot;
  readonly frameRef: RefObject<HTMLIFrameElement | null>;
  /** Started or stopped by a click action; undefined until one did. */
  readonly playing: boolean | undefined;
}) {
  const fileRef = useRef<HTMLVideoElement>(null);
  // Started by an action, a player on another site loads again muted, as browsers let a page
  // start it only without sound; after that it is told to pause and play.
  const [started, setStarted] = useState(false);
  if (playing === true && !started) setStarted(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the player, outside React, when a click action on the slide starts or stops it
  useEffect(() => {
    if (playing === undefined) return;
    const file = fileRef.current;
    if (file !== null) {
      if (!playing) return file.pause();
      // Someone following never pressed anything here: the browser plays it only muted.
      void file.play().catch(() => {
        file.muted = true;
        void file.play().catch(() => {});
      });
      return;
    }
    const frame = frameRef.current?.contentWindow;
    for (const said of PLAYER_SAYS[playing ? "play" : "pause"]) frame?.postMessage(said, "*");
  }, [playing, frameRef]);
  const player = roomSlideVideoPlayer(spot.video, spot.autoplay || started);
  if (player === null) {
    return (
      <video
        ref={fileRef}
        src={spot.video.id}
        aria-label={spot.label}
        controls
        playsInline
        preload="metadata"
        autoPlay={spot.autoplay}
        muted={spot.autoplay}
        className="size-full"
      />
    );
  }
  return (
    <iframe
      ref={frameRef}
      {...{ [PLAYER]: "" }}
      src={started && spot.video.provider === "youtube" ? `${player}&enablejsapi=1` : player}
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
