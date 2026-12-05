import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { useNearRows } from "../LiveFrames";

/** How wide a slide's picture is in a grid of slides. */
export const SLIDE_GRID_THUMB_WIDTH = 240;

/**
 * A deck's slides as a grid, the way Present's "All slides" and the editor's slide sorter show
 * them. Only slides near the screen draw their pages (`live`), so a long deck stays quick.
 * `drag` names the rows for `useListDrag`.
 */
export function SlideGrid<Slide extends { readonly id: string }>({
  slides,
  renderCell,
  drag,
  className,
}: {
  readonly slides: ReadonlyArray<Slide>;
  readonly renderCell: (slide: Slide, index: number, live: boolean) => ReactNode;
  readonly drag?: string;
  readonly className?: string;
}) {
  const { list, isLive } = useNearRows(slides.map((slide) => slide.id));
  return (
    <ol
      ref={list}
      data-drag-list={drag === undefined ? undefined : ""}
      className={cn(
        "grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,248px)] justify-center gap-x-4 gap-y-5 overflow-y-auto scrollbar-gutter-both px-6 pb-8",
        className,
      )}
    >
      {slides.map((slide, index) => (
        <li key={slide.id} data-near-row={slide.id} data-drag-row={drag} className="relative">
          {renderCell(slide, index, isLive(slide.id))}
        </li>
      ))}
    </ol>
  );
}
