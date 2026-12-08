import { XIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { boardSlideTitle } from "../boardSlide.logic";
import { SLIDE_GRID_THUMB_WIDTH, SlideGrid } from "./SlideGrid";
import { SlideThumb } from "./SlideThumb";
import { PRESENT_TOOL } from "./presentChrome";

/** Every slide shown, as a grid to jump from. */
export function SlideOverview({
  slides,
  current,
  selected,
  typed,
  onGo,
  onClose,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  readonly current: string | undefined;
  /** The slide the arrow keys are on. */
  readonly selected: number;
  readonly typed: string;
  readonly onGo: (number: number) => void;
  readonly onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label="All slides"
      className="absolute inset-0 z-20 flex flex-col bg-present text-present-ink"
      data-slide-overview
    >
      <div className="flex shrink-0 items-center gap-3 px-6 pt-5 pb-3">
        <h2 className="text-sm font-medium text-present-ink">All slides</h2>
        <p className="text-xs text-present-ink-3">
          {typed === "" ? "Click a slide, or type its number and press Enter." : `Go to ${typed}`}
        </p>
        <button
          type="button"
          className={cn(PRESENT_TOOL, "ml-auto")}
          aria-label="Close all slides"
          onClick={onClose}
        >
          <XIcon />
        </button>
      </div>
      <SlideGrid
        slides={slides}
        renderCell={(slide, index, live) => (
          <button
            type="button"
            aria-current={slide.id === current ? "true" : undefined}
            aria-label={`Slide ${index + 1}`}
            onClick={() => onGo(index + 1)}
            className={cn(
              "group block w-full rounded-lg p-1 text-left outline-none ring-2 ring-transparent focus-visible:ring-present-ink",
              slide.id === current && "ring-primary",
              index === selected && slide.id !== current && "ring-present-ink-2",
            )}
            ref={(button) => {
              if (index === selected) button?.scrollIntoView({ block: "nearest" });
            }}
          >
            <span className="block overflow-hidden rounded-md">
              <SlideThumb
                body={slide.body}
                width={SLIDE_GRID_THUMB_WIDTH}
                live={slide.id === current || index === selected || live}
              />
            </span>
            <span className="mt-1.5 flex items-baseline gap-2 px-0.5 text-xs">
              <span className="tabular-nums text-present-ink-3">{index + 1}</span>
              <span className="truncate text-present-ink">{boardSlideTitle(slide.body)}</span>
            </span>
          </button>
        )}
      />
    </div>
  );
}
