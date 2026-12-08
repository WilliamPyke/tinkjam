import {
  AArrowDownIcon,
  AArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MonitorUpIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import type { SlidePlayState } from "./slidePlay.logic";
import type { PresentAt, PresentPlace, PresentSlide } from "./slidePresent.logic";
import { type SlidePoint, SlideStage } from "./SlideStage";
import { PRESENT_BUTTON, PRESENT_TOOL } from "./presentChrome";

const two = (value: number) => String(value).padStart(2, "0");

/** Elapsed time as people read it on a stopwatch: 4:05, 1:02:09. */
const presentElapsed = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds % 60)}`
    : `${minutes}:${two(seconds % 60)}`;
};

/**
 * What the presenter sees while the audience sees the slide: the slide now, what comes next,
 * the speaker notes, a timer and the clock, and the controls.
 */
export function SlidePresenterView({
  slides,
  deck,
  at,
  next,
  place,
  notes,
  notesSize,
  elapsed,
  timing,
  now,
  timeScale,
  primary,
  audience,
  tools,
  laser,
  onPointer,
  overlay,
  under,
  side,
  onNotesSize,
  onTiming,
  onResetTimer,
  onBack,
  onNext,
  play,
  onPlay,
  onSlide,
  onAudience,
  onClose,
  onSettled,
  onFrameKey,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  readonly deck: ReadonlyArray<PresentSlide>;
  readonly at: PresentAt;
  readonly next: PresentAt | null;
  readonly place: PresentPlace;
  readonly notes: string;
  readonly notesSize: number;
  readonly elapsed: number;
  readonly timing: boolean;
  readonly now: Date;
  readonly timeScale: number;
  /** Whether this window's slide is the one the audience sees: no audience window is open. */
  readonly primary: boolean;
  readonly audience: "open" | "blocked" | "closed";
  readonly tools: ReactNode;
  readonly laser: SlidePoint | null;
  readonly onPointer: ((point: SlidePoint | null, click: boolean) => void) | undefined;
  /** Drawn over the slide now: what the pen drew. */
  readonly overlay?: ReactNode;
  /** Under the slide now: the pen's colours while it is on. */
  readonly under?: ReactNode;
  /** Beside the slides: what the audience sends, such as the polls on the slide now. */
  readonly side?: ReactNode;
  readonly onNotesSize: (size: number) => void;
  readonly onTiming: () => void;
  readonly onResetTimer: () => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
  readonly play: NonNullable<ComponentProps<typeof SlideStage>["play"]> | null;
  readonly onPlay: (slideId: string, state: SlidePlayState) => void;
  /** A click action on the slide asks for the deck's slide with this number. */
  readonly onSlide: (number: number) => void;
  readonly onAudience: () => void;
  readonly onClose: () => void;
  readonly onSettled: (at: PresentAt) => void;
  readonly onFrameKey: (key: string) => void;
}) {
  const nextLabel =
    next === null ? "End of slides" : next.slideId === at.slideId ? "Next step" : "Next slide";
  return (
    <div
      className="absolute inset-0 flex flex-col bg-present text-present-ink"
      data-slide-presenter
    >
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-present-ring px-5">
        <p className="text-sm tabular-nums text-present-ink" aria-live="polite">
          Slide {place.number} of {place.total}
          {place.steps > 0 ? (
            <span className="text-present-ink-3">
              {" "}
              · Step {place.step} of {place.steps}
            </span>
          ) : null}
        </p>
        <div className="ml-auto flex items-center gap-1.5">
          <span
            className={cn(
              "min-w-16 text-right font-medium text-lg tabular-nums",
              timing ? "text-present-ink" : "text-present-ink-3",
            )}
            aria-label="Time presenting"
            data-present-timer
          >
            {presentElapsed(elapsed)}
          </span>
          <button
            type="button"
            className={PRESENT_TOOL}
            aria-label={timing ? "Pause timer" : "Start timer"}
            onClick={onTiming}
          >
            {timing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            className={PRESENT_TOOL}
            aria-label="Reset timer"
            onClick={onResetTimer}
          >
            <RotateCcwIcon />
          </button>
        </div>
        <p
          className="text-right text-sm whitespace-nowrap tabular-nums text-present-ink-2"
          aria-label="Clock"
        >
          {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </p>
        <button
          type="button"
          className={PRESENT_TOOL}
          aria-label="Stop presenting"
          onClick={onClose}
        >
          <XIcon />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 gap-5 p-5">
        <section aria-label="Current slide" className="flex min-w-0 flex-[1.7] flex-col gap-2">
          <h2 className="font-mono text-2xs text-present-ink-3">Now</h2>
          <div className="relative min-h-0 flex-1" style={{ containerType: "size" }}>
            <SlideStage
              slides={slides}
              deck={deck}
              at={at}
              label={`Slide ${place.number}`}
              timeScale={timeScale}
              laser={laser}
              onPointer={onPointer}
              overlay={overlay}
              play={play}
              onPlay={onPlay}
              onSettled={primary ? onSettled : undefined}
              onFrame={(message) => {
                if (message.type === "key") onFrameKey(message.key);
                else if ((message.type === "click" || message.type === "next") && primary) {
                  onNext();
                } else if (message.type === "slide") onSlide(message.number);
                else if (message.type === "link") {
                  window.open(message.href, "_blank", "noopener,noreferrer");
                }
              }}
              className="absolute inset-0 m-auto max-h-full rounded-md ring-1 ring-present-ring"
              style={{ width: "min(100cqw, calc(100cqh * 16 / 9))", aspectRatio: "16 / 9" }}
            />
          </div>
          {place.steps > 0 ? (
            <ol className="flex h-2 items-center gap-1.5" aria-label="Steps on this slide">
              {Array.from({ length: place.steps }, (_, index) => (
                <li
                  key={index}
                  className={cn(
                    "size-1.5 rounded-full",
                    index < place.step ? "bg-primary" : "bg-present-ring-strong",
                  )}
                />
              ))}
            </ol>
          ) : (
            <div className="h-2" />
          )}
          {under === undefined || under === null ? null : (
            <div className="flex justify-center">{under}</div>
          )}
        </section>
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <section aria-label={nextLabel} className="flex flex-col gap-2">
            <h2 className="font-mono text-2xs text-present-ink-3">{nextLabel}</h2>
            {next === null ? (
              <div className="grid aspect-video place-items-center rounded-md text-sm text-present-ink-3 ring-1 ring-present-ring">
                That was the last slide.
              </div>
            ) : (
              <SlideStage
                slides={slides}
                deck={deck}
                at={next}
                label={nextLabel}
                timeScale={0}
                preload={false}
                className="aspect-video rounded-md ring-1 ring-present-ring"
              />
            )}
          </section>
          {side}
          <section aria-label="Speaker notes" className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-1">
              <h2 className="font-mono text-2xs text-present-ink-3">Notes</h2>
              <button
                type="button"
                className={cn(PRESENT_TOOL, "ml-auto")}
                aria-label="Smaller notes"
                disabled={notesSize <= NOTES_SIZES[0]}
                onClick={() => onNotesSize(-1)}
              >
                <AArrowDownIcon />
              </button>
              <button
                type="button"
                className={PRESENT_TOOL}
                aria-label="Larger notes"
                disabled={notesSize >= (NOTES_SIZES.at(-1) ?? 0)}
                onClick={() => onNotesSize(1)}
              >
                <AArrowUpIcon />
              </button>
            </div>
            <div
              className="min-h-0 flex-1 overflow-y-auto rounded-md bg-present-hover px-4 py-3 whitespace-pre-wrap text-present-ink leading-snug"
              style={{ fontSize: notesSize }}
              data-present-notes
            >
              {notes.trim() === "" ? (
                <span className="text-present-ink-3" style={{ fontSize: 15 }}>
                  No notes on this slide.
                </span>
              ) : (
                notes
              )}
            </div>
          </section>
        </div>
      </div>
      <footer className="flex h-16 shrink-0 items-center gap-2 border-t border-present-ring px-5">
        <button type="button" className={PRESENT_BUTTON} onClick={onBack} disabled={place.atStart}>
          <ChevronLeftIcon />
          Back
        </button>
        <Button variant="default" size="sm" onClick={onNext} disabled={place.atEnd}>
          Next
          <ChevronRightIcon />
        </Button>
        <div className="mx-2 h-5 w-px bg-present-ring-strong" />
        {tools}
        <div className="ml-auto flex items-center gap-3">
          <p className="text-xs text-present-ink-3" aria-live="polite">
            {audience === "open"
              ? "Audience window open. Move it to the projector and press F in it."
              : audience === "blocked"
                ? "The audience window could not open. If the browser blocked it, allow pop-ups for this site."
                : "No audience window."}
          </p>
          <button type="button" className={PRESENT_BUTTON} onClick={onAudience}>
            <MonitorUpIcon />
            {audience === "open" ? "Show audience window" : "Open audience window"}
          </button>
        </div>
      </footer>
    </div>
  );
}

export const NOTES_SIZES = [16, 18, 20, 22, 26, 30, 36, 44] as const;
