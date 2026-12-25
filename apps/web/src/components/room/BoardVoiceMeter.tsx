import { useEffect, useRef } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { VOICE_LEVEL } from "./boardVoiceClauses.logic";
import { VOICE_LEVEL_MS } from "./boardVoiceSpeech";
import type { BoardVoiceStore } from "./boardVoiceSession";

/** Bars drawn, whatever the meter's width: a wider one shows more of the last few seconds. */
const BARS = 120;
const PITCH = 4;
const HEIGHT = 32;
const REACH = 14;
/** Quiet for this long, the bars fall back to the resting line. */
const HOLD_MS = 350;
const FALL_MS = 420;
const RISE_MS = 90;
/** Readings kept back, as they arrive two at a time, and the most that may wait to be drawn. */
const LEAD = 2;
const WAITING_MAX = 10;

const x = (bar: number, slide: number) => BARS * PITCH - 1 - (bar + slide) * PITCH;
const drawBars = (reach: (bar: number) => number, slide = 0) => {
  let path = "";
  for (let bar = 0; bar < BARS; bar += 1) {
    const half = Math.max(0.01, reach(bar));
    const at = x(bar, slide).toFixed(2);
    path += `M${at} ${(HEIGHT / 2 - half).toFixed(2)}V${(HEIGHT / 2 + half).toFixed(2)}`;
  }
  return path;
};
const REST = drawBars(() => 0);
/** Shown for a voice where nothing may move, or where the browser gives no level to draw. */
const SOUNDING = drawBars((bar) => (bar % 2 === 0 ? 6 : 3.5));

/** Speech sits low on a straight scale: this opens the quiet end up. */
const reachOf = (level: number) => REACH * Math.min(1, 1.25 * level ** 0.65);

/**
 * The microphone's level over the last few seconds, newest at the right. Drawn outside React, and
 * only from a sound until just after it: in silence nothing runs and nothing repaints.
 */
export function BoardVoiceMeter({
  store,
  state,
  speaking,
  metered,
  className,
}: {
  readonly store: Pick<BoardVoiceStore, "onLevels">;
  readonly state: "starting" | "on";
  readonly speaking: boolean;
  /** False where the browser itself listens, which tells of a voice but not how loud it is. */
  readonly metered: boolean;
  readonly className?: string;
}) {
  const line = useRef<SVGPathElement>(null);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const live = state === "on" && metered && !still;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws the microphone's level on the page, frame by frame, outside React
  useEffect(() => {
    const path = line.current;
    if (!live || path === null) return;
    let frame: number | null = null;
    let before: number | null = null;
    let bars: Array<number> = [];
    let waiting: Array<number> = [];
    let slide = 0;
    let quiet = 0;
    let gain = 0;
    let primed = false;

    const draw = (now: number) => {
      const passed = before === null ? 0 : Math.min(100, now - before);
      before = now;
      quiet += passed;
      gain = quiet < HOLD_MS ? Math.min(1, gain + passed / RISE_MS) : gain - passed / FALL_MS;
      if (gain <= 0 && quiet >= HOLD_MS) {
        frame = null;
        path.setAttribute("d", REST);
        return;
      }
      primed ||= waiting.length >= LEAD;
      if (primed) slide += (passed / VOICE_LEVEL_MS) * (waiting.length > LEAD + 2 ? 1.25 : 1);
      while (slide >= 1 && waiting.length > 0) {
        bars.unshift(waiting.shift() ?? 0);
        bars.length = Math.min(bars.length, BARS);
        slide -= 1;
      }
      slide = Math.min(slide, 1);
      path.setAttribute(
        "d",
        // A bar swells in over its first steps, so none pops up at the edge.
        drawBars((bar) => reachOf(bars[bar] ?? 0) * gain * Math.min(1, (bar + slide) / 2), slide),
      );
      frame = requestAnimationFrame(draw);
    };

    const stop = store.onLevels((levels) => {
      const loud = levels.some((level) => level >= VOICE_LEVEL);
      if (loud) quiet = 0;
      if (frame === null) {
        if (!loud) return;
        before = null;
        bars = [];
        waiting = [];
        slide = 0;
        gain = 0;
        primed = false;
        frame = requestAnimationFrame(draw);
      }
      waiting.push(...levels);
      if (waiting.length > WAITING_MAX) waiting = waiting.slice(-WAITING_MAX);
    });
    return () => {
      stop();
      if (frame !== null) cancelAnimationFrame(frame);
      path.setAttribute("d", REST);
    };
  }, [store, live]);
  return (
    <span
      aria-hidden
      data-board-voice-meter
      className={cn(
        "relative block h-8 min-w-10 overflow-hidden transition-colors duration-300 [mask-image:linear-gradient(to_right,transparent,black_30%)]",
        state === "on" ? "text-accent-text" : "text-foreground/30",
        className,
      )}
    >
      <svg
        width={BARS * PITCH}
        height={HEIGHT}
        fill="none"
        className="absolute top-0 right-0 max-w-none stroke-current stroke-2"
      >
        <path
          key={live ? "live" : "still"}
          ref={line}
          strokeLinecap="round"
          d={!live && state === "on" && speaking ? SOUNDING : REST}
        />
      </svg>
    </span>
  );
}

/** How much of the speech model has arrived, on the same ruled line as the level. */
export function BoardVoiceProgress({ percent }: { readonly percent: number }) {
  return (
    <span
      role="progressbar"
      aria-label="Speech model download"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="relative block h-3 min-w-10 flex-1 bg-foreground/22 [mask-image:repeating-linear-gradient(to_right,black_0_2px,transparent_2px_4px)]"
    >
      <span className="absolute inset-y-0 left-0 bg-accent-text" style={{ width: `${percent}%` }} />
    </span>
  );
}
