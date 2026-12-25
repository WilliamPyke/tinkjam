import {
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  EyeIcon,
  EyeOffIcon,
  ScissorsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { boardSlideTitle } from "../boardSlide.logic";
import { WhyNot } from "../RoomBoardWhy";
import { RailPeople, type SlideEditLive } from "./liveEditing";
import { slideSkipped } from "./slidePresent.logic";
import { Tip } from "./SlideFields";
import { SLIDE_GRID_THUMB_WIDTH, SlideGrid } from "./SlideGrid";
import { slideDeleteBlocked, type SlideRailSet, slidePickHow } from "./SlideRail";
import { SlideCommentCount } from "./SlideComments";
import { SlideThumb } from "./SlideThumb";
import { useListDrag } from "./useListDrag";

/**
 * The whole deck as a grid inside the editor, for working with many slides at once: pick them,
 * drag them to a new place together, and duplicate, skip, copy, cut, paste or delete them.
 */
export function SlideSorter({
  slides,
  openId,
  set,
  onOpen,
  onMove,
  onDuplicate,
  onRemove,
  onClose,
  live,
  commentCounts,
}: {
  readonly slides: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly removable: boolean;
  }>;
  readonly openId: string;
  readonly set: SlideRailSet;
  /** Opens a slide in the editor, leaving the sorter. */
  readonly onOpen: (slideId: string) => void;
  readonly onMove: (slideId: string, toIndex: number) => void;
  readonly onDuplicate: (slideId: string) => void;
  readonly onRemove: (slideId: string) => void;
  readonly onClose: () => void;
  /** Who else has the deck open, drawn on the slides they are on. */
  readonly live?: SlideEditLive | undefined;
  /** How many open comments each slide has. */
  readonly commentCounts?: ReadonlyMap<string, number> | undefined;
}) {
  const picked = set.picked;
  // The open slide takes the focus as the sorter opens, and only then.
  const [focusOnce] = useState(() => {
    let done = false;
    return (button: HTMLButtonElement | null) => {
      if (button === null || done) return;
      done = true;
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: "nearest" });
    };
  });
  const first = picked[0] ?? openId;
  const { drag, begin } = useListDrag("sorted", "between", (from, at) => {
    const slide = slides[from];
    if (slide === undefined) return;
    if (picked.length > 1 && picked.includes(slide.id)) {
      set.onDrop(at);
      return;
    }
    const to = at > from ? at - 1 : at;
    if (to !== from) onMove(slide.id, to);
  });
  const dragging = drag === null ? null : (slides[drag.from]?.id ?? null);
  const draggingMany = dragging !== null && picked.length > 1 && picked.includes(dragging);
  const allSkipped =
    picked.length > 0 &&
    picked.every((id) => slideSkipped(slides.find((slide) => slide.id === id)?.body ?? ""));
  const count = picked.length;
  const blocked = slideDeleteBlocked(
    count,
    slides.length,
    slides.some((slide) => picked.includes(slide.id) && slide.removable),
  );
  return (
    <div
      role="region"
      aria-label="All slides"
      className="absolute inset-0 z-20 flex flex-col bg-background"
      data-slide-set
      data-slide-sorter
    >
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2">
        <h2 className="text-sm font-semibold">All slides</h2>
        <p className="text-xs text-muted-foreground" role="status">
          {count > 1 ? `${count} of ${slides.length} selected` : `${slides.length} slides`}
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-0.5">
          <Tip label="Duplicate  Ctrl+D">
            <Button size="sm" variant="ghost" onClick={() => onDuplicate(first)}>
              <CopyPlusIcon />
              <span className="max-lg:sr-only">Duplicate</span>
            </Button>
          </Tip>
          <Button size="sm" variant="ghost" onClick={() => set.onSkip(first)}>
            {allSkipped ? <EyeIcon /> : <EyeOffIcon />}
            <span className="max-lg:sr-only">
              {allSkipped ? "Show when presenting" : "Skip when presenting"}
            </span>
          </Button>
          <Tip label="Copy  Ctrl+C">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Copy"
              onClick={() => set.onCopy(first)}
            >
              <CopyIcon />
            </Button>
          </Tip>
          <Tip label="Cut  Ctrl+X">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Cut"
              onClick={() => set.onCut(first)}
            >
              <ScissorsIcon />
            </Button>
          </Tip>
          <Tip label="Paste after the open slide  Ctrl+V">
            <Button size="icon-sm" variant="ghost" aria-label="Paste" onClick={set.onPaste}>
              <ClipboardPasteIcon />
            </Button>
          </Tip>
          {blocked === null ? (
            <Tip label="Delete  Del">
              <Button
                size="icon-sm"
                variant="ghost-destructive"
                aria-label={count > 1 ? `Delete ${count} slides` : "Delete slide"}
                onClick={() => onRemove(first)}
              >
                <Trash2Icon />
              </Button>
            </Tip>
          ) : (
            <WhyNot reason={blocked}>
              <Button
                size="icon-sm"
                variant="ghost-destructive"
                aria-label={count > 1 ? `Delete ${count} slides` : "Delete slide"}
                disabled
              >
                <Trash2Icon />
              </Button>
            </WhyNot>
          )}
          <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          <Button size="sm" variant="outline" onClick={onClose}>
            <XIcon />
            Back to slide
          </Button>
        </div>
      </div>
      <SlideGrid
        slides={slides}
        drag="sorted"
        className="pt-5"
        renderCell={(slide, index, near) => {
          const open = slide.id === openId;
          const isPicked = picked.includes(slide.id);
          const skipped = slideSkipped(slide.body);
          return (
            <>
              {drag?.at === index && dragging !== null ? (
                <span
                  aria-hidden
                  className="absolute top-1 bottom-7 -left-2.5 w-0.5 rounded-full bg-primary"
                />
              ) : null}
              {drag?.at === index + 1 && index === slides.length - 1 && dragging !== null ? (
                <span
                  aria-hidden
                  className="absolute top-1 bottom-7 -right-2.5 w-0.5 rounded-full bg-primary"
                />
              ) : null}
              <button
                type="button"
                aria-label={`Slide ${index + 1}`}
                aria-current={open ? "true" : undefined}
                aria-pressed={isPicked}
                ref={open ? focusOnce : undefined}
                onPointerDown={(event) => begin(event, index)}
                onClick={(event) => set.onPick(slide.id, slidePickHow(event))}
                onDoubleClick={() => onOpen(slide.id)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.ctrlKey &&
                    !event.metaKey
                  ) {
                    event.preventDefault();
                    onOpen(slide.id);
                  }
                }}
                className={cn(
                  "block w-full cursor-pointer touch-none rounded-lg p-1 text-left outline-none ring-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isPicked ? "ring-primary" : "ring-transparent hover:ring-foreground/15",
                  (dragging === slide.id || (draggingMany && isPicked)) && "opacity-50",
                )}
                data-slide-sorted={slide.id}
              >
                <span className="relative block overflow-hidden rounded-md ring-1 ring-border">
                  <span className={cn("block", skipped && "opacity-40")}>
                    <SlideThumb
                      body={slide.body}
                      width={SLIDE_GRID_THUMB_WIDTH}
                      live={open || near}
                    />
                  </span>
                  <RailPeople live={live} slideId={slide.id} />
                  <SlideCommentCount
                    count={commentCounts?.get(slide.id)}
                    className="absolute right-1 bottom-1"
                  />
                </span>
                <span className="mt-1.5 flex items-baseline gap-2 px-0.5 text-xs">
                  <span
                    className={cn(
                      "tabular-nums",
                      open ? "font-semibold text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="truncate text-foreground">
                    {boardSlideTitle(slide.body) || "Untitled"}
                  </span>
                  {skipped ? (
                    <span className="ms-auto flex shrink-0 items-center gap-1 text-muted-foreground">
                      <EyeOffIcon aria-hidden className="size-3" />
                      Skipped
                    </span>
                  ) : null}
                </span>
              </button>
            </>
          );
        }}
      />
    </div>
  );
}
