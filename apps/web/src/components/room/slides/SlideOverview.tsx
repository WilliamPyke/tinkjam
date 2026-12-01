import { XIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { boardSlideTitle } from "../boardSlide.logic";
import { useNearRows } from "../LiveFrames";
import { SlideThumb } from "./SlideThumb";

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
  const { list: nearList, isLive } = useNearRows(slides.map((slide) => slide.id));
  return (
    <div
      role="dialog"
      aria-label="All slides"
      className="absolute inset-0 z-20 flex flex-col bg-black text-white"
      data-slide-overview
    >
      <div className="flex shrink-0 items-center gap-3 px-6 pt-5 pb-3">
        <h2 className="text-sm font-medium text-white/85">All slides</h2>
        <p className="text-xs text-white/50">
          {typed === "" ? "Click a slide, or type its number and press Enter." : `Go to ${typed}`}
        </p>
        <Button
          size="icon-sm"
          variant="overlay"
          aria-label="Close all slides"
          className="ml-auto"
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>
      <ol
        ref={nearList}
        className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,248px)] justify-center gap-x-4 gap-y-5 overflow-y-auto scrollbar-gutter-both px-6 pb-8"
      >
        {slides.map((slide, index) => (
          <li key={slide.id} data-near-row={slide.id}>
            <button
              type="button"
              aria-current={slide.id === current ? "true" : undefined}
              aria-label={`Slide ${index + 1}`}
              onClick={() => onGo(index + 1)}
              className={cn(
                "group block w-full rounded-lg p-1 text-left outline-none ring-2 ring-transparent focus-visible:ring-white",
                slide.id === current && "ring-primary",
                index === selected && slide.id !== current && "ring-white/70",
              )}
              ref={(button) => {
                if (index === selected) button?.scrollIntoView({ block: "nearest" });
              }}
            >
              <span className="block overflow-hidden rounded-md">
                <SlideThumb
                  body={slide.body}
                  width={240}
                  live={slide.id === current || index === selected || isLive(slide.id)}
                />
              </span>
              <span className="mt-1.5 flex items-baseline gap-2 px-0.5 text-xs">
                <span className="tabular-nums text-white/55">{index + 1}</span>
                <span className="truncate text-white/80">{boardSlideTitle(slide.body)}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
