import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import {
  type PresentAt,
  type PresentSlide,
  type SlidePresentFrameMessage,
  slidePresentPage,
} from "./slidePresent.logic";
import type { SlidePlayState } from "./slidePlay.logic";
import { SlideStageDriver } from "./slideStageDriver";
import { SlideVideoLayer } from "./SlideVideoLayer";

/** A point on the slide, each from 0 to 1. */
export interface SlidePoint {
  readonly x: number;
  readonly y: number;
}

/** The slide's box inside a stage: 16:9, as large as fits, centred. */
export const SLIDE_BOX = {
  width: "min(100cqw, calc(100cqh * 16 / 9))",
  aspectRatio: "16 / 9",
} as const;

/**
 * One presentation's frames: the slide at `at` with its steps and transitions, the slides either
 * side loaded and hidden, and what Present draws over the slide (laser, black or white screen,
 * progress). Renders into whichever window it is mounted in, so the audience window shows the
 * same stage.
 */
export function SlideStage({
  slides,
  deck,
  at,
  label,
  timeScale = 1,
  preload = true,
  cursorHidden = false,
  laser = null,
  cover = null,
  progress = null,
  videos = false,
  onSettled,
  onFrame,
  onPointer,
  play = null,
  onPlay,
  overlay,
  className,
  style,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  readonly deck: ReadonlyArray<PresentSlide>;
  readonly at: PresentAt | null;
  readonly label: string;
  readonly timeScale?: number;
  /** Keeps the slides either side loaded, so moving on never waits. */
  readonly preload?: boolean;
  readonly cursorHidden?: boolean;
  readonly laser?: SlidePoint | null;
  readonly cover?: "black" | "white" | null;
  /** How far through the deck, from 0 to 1, for the bar along the bottom; null hides it. */
  readonly progress?: number | null;
  /** Plays the shown slide's videos: on for the stage the audience watches, and no other. */
  readonly videos?: boolean;
  readonly onSettled?: ((at: PresentAt) => void) | undefined;
  readonly onFrame?: (message: SlidePresentFrameMessage) => void;
  /** With this, the stage takes the pointer itself (for the laser) and says where it is. */
  readonly onPointer?: ((point: SlidePoint | null, click: boolean) => void) | undefined;
  /** What each slide's interactive pieces show, and whether pressing them does anything. */
  readonly play?: {
    readonly states: ReadonlyMap<string, SlidePlayState>;
    readonly interactive: boolean;
  } | null;
  /** The shown slide's interactive pieces changed, pressed on this stage. */
  readonly onPlay?: (slideId: string, state: SlidePlayState) => void;
  /** Drawn over the slide, under the black or white screen: what the pen drew. */
  readonly overlay?: ReactNode;
  readonly className?: string;
  readonly style?: CSSProperties;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const settled = useStableCallback((reached: PresentAt) => onSettled?.(reached));
  // What the shown slide's click actions asked of its videos, by the element's `data-tj-id`.
  const [videoPlay, setVideoPlay] = useState<{
    readonly slideId: string;
    readonly playing: ReadonlyMap<string, boolean>;
  } | null>(null);
  const framed = useStableCallback((message: SlidePresentFrameMessage) => {
    if (message.type !== "video") return onFrame?.(message);
    const slideId = at?.slideId;
    if (slideId === undefined) return;
    setVideoPlay((now) => ({
      slideId,
      playing: new Map(now?.slideId === slideId ? now.playing : []).set(message.id, message.play),
    }));
  });
  const played = useStableCallback((slideId: string, state: SlidePlayState) =>
    onPlay?.(slideId, state),
  );
  const [driver] = useState(
    () =>
      new SlideStageDriver(
        {
          onShown: (slideId) => setShownId(slideId),
          onSettled: settled,
          onFrame: framed,
          onPlay: played,
        },
        timeScale,
      ),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears the slide frames' messages in the window this stage is in, which may be the audience window
  useLayoutEffect(() => {
    const root = rootRef.current;
    return root === null ? undefined : driver.connect(root);
  }, [driver]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the frames are outside React: each render tells them the place wanted, and they catch up
  useLayoutEffect(() => {
    driver.sync(deck, at);
    driver.hideCursor(cursorHidden);
    if (play !== null) driver.play(play.states, play.interactive);
  });

  const wantedIndex = at === null ? -1 : deck.findIndex((slide) => slide.id === at.slideId);
  const neighbour = (direction: 1 | -1) => {
    for (
      let index = wantedIndex + direction;
      index >= 0 && index < deck.length;
      index += direction
    ) {
      const slide = deck[index];
      if (slide !== undefined && !slide.skip) return slide.id;
    }
    return undefined;
  };
  const mounted = new Set(
    [at?.slideId, shownId, ...(preload ? [neighbour(1), neighbour(-1)] : [])].filter(
      (id) => id !== undefined,
    ),
  );
  const pointAt = (clientX: number, clientY: number): SlidePoint | null => {
    const box = boxRef.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) return null;
    const x = (clientX - box.left) / box.width;
    const y = (clientY - box.top) / box.height;
    return x < 0 || x > 1 || y < 0 || y > 1 ? null : { x, y };
  };

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      aria-label={label}
      className={cn("relative overflow-hidden bg-black outline-none", className)}
      style={{ ...style, containerType: "size" }}
      data-slide-stage
    >
      {slides.map((slide) =>
        mounted.has(slide.id) ? (
          <StageFrame
            key={slide.id}
            slideId={slide.id}
            body={slide.body}
            timeScale={timeScale}
            driver={driver}
            title={slide.id === at?.slideId ? label : "Slide waiting"}
          />
        ) : null,
      )}
      {videos && at !== null && shownId === at.slideId ? (
        <SlideVideoLayer
          key={at.slideId}
          body={slides.find((slide) => slide.id === at.slideId)?.body ?? ""}
          step={at.step}
          style={SLIDE_BOX}
          playing={videoPlay?.slideId === at.slideId ? videoPlay.playing : undefined}
        />
      ) : null}
      <div
        ref={boxRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 m-auto"
        style={SLIDE_BOX}
      >
        {laser === null ? null : (
          <div
            className="absolute size-5 -translate-1/2 rounded-full bg-primary shadow-lg shadow-primary/60 ring-6 ring-primary/30"
            style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }}
            data-slide-laser
          />
        )}
      </div>
      {overlay}
      {onPointer === undefined ? null : (
        <div
          className="absolute inset-0 z-[5] cursor-none"
          onPointerMove={(event) => onPointer(pointAt(event.clientX, event.clientY), false)}
          onPointerLeave={() => onPointer(null, false)}
          onClick={(event) => onPointer(pointAt(event.clientX, event.clientY), true)}
        />
      )}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 z-[6] transition-opacity duration-200",
          cover === "white" ? "bg-white" : "bg-black",
          cover === null ? "opacity-0" : "opacity-100",
        )}
        data-slide-cover={cover ?? undefined}
      />
      {progress === null ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[6] h-1 origin-left bg-primary transition-transform duration-300"
          style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress))})` }}
          data-slide-progress
        />
      )}
    </div>
  );
}

function StageFrame({
  slideId,
  body,
  timeScale,
  driver,
  title,
}: {
  readonly slideId: string;
  readonly body: string;
  readonly timeScale: number;
  readonly driver: SlideStageDriver;
  readonly title: string;
}) {
  const page = slidePresentPage(body, timeScale);
  const [loadedPage, setLoadedPage] = useState(page);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  if (loadedPage !== page) {
    setLoadedPage(page);
    driver.reloading(slideId);
  }
  const attach = (frame: HTMLIFrameElement | null) => {
    frameRef.current = frame;
    return frame === null ? undefined : driver.attach(slideId, frame);
  };
  return (
    <iframe
      ref={attach}
      title={title}
      sandbox="allow-scripts"
      srcDoc={page}
      onLoad={() => {
        if (frameRef.current !== null) driver.loaded(slideId, frameRef.current);
      }}
      className="absolute inset-0 size-full border-0"
      data-slide-frame={slideId}
    />
  );
}
