import { ChevronDownIcon, EllipsisIcon, EyeOffIcon, LayoutGridIcon, PlusIcon } from "lucide-react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Group, GroupSeparator } from "../../ui/group";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu";
import { boardSlideTitle } from "../boardSlide.logic";
import { useNearRows } from "../LiveFrames";
import { slideSkipped } from "./slidePresent.logic";
import { RailPeople, type SlideEditLive } from "./liveEditing";
import { RailAgent, type SlideAgentsLink } from "./SlideAgents";
import { SlideCommentCount } from "./SlideComments";
import { Tip } from "./SlideFields";
import { SlideThumb } from "./SlideThumb";
import { useListDrag } from "./useListDrag";

const THUMB_WIDTH = 168;
const STRIP_THUMB_WIDTH = 96;

const showInRail = (thumb: HTMLButtonElement | null) => thumb?.scrollIntoView({ block: "nearest" });

/** Why `count` slides of a deck of `total` cannot be deleted, or null when they can. */
export const slideDeleteBlocked = (count: number, total: number, anyRemovable: boolean) =>
  count >= total
    ? "A deck keeps at least one slide."
    : anyRemovable
      ? null
      : `Only whoever added ${count === 1 ? "it" : "them"}, or the board owner, can delete ${count === 1 ? "it" : "them"}.`;

/** How a click picks slides: Shift picks a run, Ctrl or Cmd adds one or takes it away. */
export const slidePickHow = (event: {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}) => (event.shiftKey ? "range" : event.ctrlKey || event.metaKey ? "toggle" : "one");

/** What can be done to the slides picked, beside the rail's own actions for one. */
export interface SlideRailSet {
  /** The slides picked, in deck order. */
  readonly picked: ReadonlyArray<string>;
  readonly onPick: (slideId: string, how: "one" | "toggle" | "range") => void;
  /** The picked slides, dragged together to this place between slides. */
  readonly onDrop: (at: number) => void;
  readonly onSkip: (slideId: string) => void;
  readonly onCopy: (slideId: string) => void;
  readonly onCut: (slideId: string) => void;
  readonly onPaste: () => void;
  readonly onSorter: () => void;
}

/** The deck's slides down the editor's left side: open one, reorder, duplicate, delete, add. */
export function SlideRail({
  slides,
  openId,
  onOpen,
  onDuplicate,
  onRemove,
  onMove,
  onAdd,
  onPickLayout,
  picking,
  live,
  agents,
  commentCounts,
  set,
}: {
  readonly slides: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly removable: boolean;
  }>;
  readonly openId: string;
  readonly onOpen: (slideId: string) => void;
  readonly onDuplicate: (slideId: string) => void;
  readonly onRemove: (slideId: string) => void;
  readonly onMove: (slideId: string, toIndex: number) => void;
  readonly onAdd: () => void;
  /** Opens the layouts to add a slide from. */
  readonly onPickLayout: () => void;
  readonly picking: boolean;
  /** Who else has the deck open, drawn on the tiles of the slides they are on. */
  readonly live?: SlideEditLive | undefined;
  /** Agents' replies, marked on the tiles of the slides they just rewrote. */
  readonly agents?: SlideAgentsLink | undefined;
  /** How many open comments each slide has. */
  readonly commentCounts?: ReadonlyMap<string, number> | undefined;
  readonly set?: SlideRailSet | undefined;
}) {
  const picked = set?.picked ?? [];
  const many = (slideId: string) => picked.length > 1 && picked.includes(slideId);
  const { drag, begin } = useListDrag("slide", "between", (from, at) => {
    const to = at > from ? at - 1 : at;
    const slide = slides[from];
    if (slide !== undefined && set !== undefined && many(slide.id)) set.onDrop(at);
    else if (slide !== undefined && to !== from) onMove(slide.id, to);
  });
  // In a narrow window the rail is a strip across the top, of smaller slides.
  const strip = useMediaQuery("max-md");
  const dropAt = drag?.at ?? null;
  const dragging = drag === null ? null : (slides[drag.from]?.id ?? null);
  const draggingMany = dragging !== null && many(dragging);
  const { list: nearList, isLive } = useNearRows(slides.map((slide) => slide.id));
  return (
    <nav
      ref={nearList}
      aria-label="Slides"
      data-slide-set
      className="flex w-56 shrink-0 flex-col overflow-y-auto border-e border-border bg-background max-md:w-full max-md:flex-row max-md:overflow-x-auto max-md:overflow-y-hidden max-md:border-e-0 max-md:border-b"
    >
      <ol
        className="flex flex-col gap-1 p-3 max-md:flex-row max-md:gap-2 max-md:p-2"
        data-drag-list
      >
        {slides.map((slide, index) => {
          const open = slide.id === openId;
          const skipped = slideSkipped(slide.body);
          const isPicked = picked.length > 1 && picked.includes(slide.id);
          const count = many(slide.id) ? picked.length : 1;
          const several = count > 1 ? ` ${count} slides` : "";
          const blocked = slideDeleteBlocked(count, slides.length, count > 1 || slide.removable);
          return (
            <li
              key={slide.id}
              data-near-row={slide.id}
              className="group/slide relative flex gap-2"
              data-drag-row="slide"
            >
              {dropAt === index && dragging !== null ? (
                <span
                  aria-hidden
                  className="absolute -top-1 right-0 left-6 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              {dropAt === index + 1 && index === slides.length - 1 && dragging !== null ? (
                <span
                  aria-hidden
                  className="absolute right-0 -bottom-1 left-6 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              <span
                className={cn(
                  "w-4 shrink-0 pt-1 text-end text-xs tabular-nums",
                  open ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <button
                  type="button"
                  aria-label={`Slide ${index + 1}`}
                  aria-current={open ? "true" : undefined}
                  aria-description={isPicked ? "Selected" : undefined}
                  ref={open ? showInRail : undefined}
                  data-slide-thumb={slide.id}
                  data-slide-skipped={skipped ? "" : undefined}
                  onPointerDown={(event) => begin(event, index)}
                  onClick={(event) =>
                    set === undefined ? onOpen(slide.id) : set.onPick(slide.id, slidePickHow(event))
                  }
                  data-slide-picked={isPicked ? "" : undefined}
                  className={cn(
                    "relative scroll-my-4 cursor-pointer touch-none overflow-hidden max-md:touch-pan-x rounded-md ring-1 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                    open
                      ? "ring-2 ring-primary"
                      : isPicked
                        ? "ring-2 ring-primary/45"
                        : "ring-border hover:ring-foreground/25",
                    (dragging === slide.id || (draggingMany && isPicked)) && "opacity-50",
                  )}
                >
                  <span className={cn("block", skipped && "opacity-40")}>
                    <SlideThumb
                      body={slide.body}
                      width={strip ? STRIP_THUMB_WIDTH : THUMB_WIDTH}
                      live={open || isLive(slide.id)}
                    />
                  </span>
                  {skipped ? (
                    <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded-sm bg-background/90 px-1 py-0.5 text-3xs font-medium text-muted-foreground ring-1 ring-border">
                      <EyeOffIcon aria-hidden className="size-3" />
                      Skipped
                    </span>
                  ) : null}
                  <RailPeople live={live} slideId={slide.id} />
                  <RailAgent agents={agents} slideId={slide.id} />
                  <SlideCommentCount
                    count={commentCounts?.get(slide.id)}
                    className="absolute right-1 bottom-1"
                  />
                </button>
                <span className="w-42 truncate text-xs text-muted-foreground max-md:hidden">
                  {boardSlideTitle(slide.body) || "Untitled"}
                </span>
              </div>
              <div className="absolute top-1 right-1 opacity-0 group-hover/slide:opacity-100 group-focus-within/slide:opacity-100 has-[[data-popup-open]]:opacity-100">
                <Menu>
                  <MenuTrigger
                    render={
                      <Button
                        size="icon-micro"
                        variant="outline"
                        aria-label={`Slide ${index + 1} actions`}
                      />
                    }
                  >
                    <EllipsisIcon />
                  </MenuTrigger>
                  <MenuPopup align="start">
                    <MenuItem onClick={() => onDuplicate(slide.id)}>Duplicate{several}</MenuItem>
                    <MenuItem
                      disabled={index === 0 || count > 1}
                      onClick={() => onMove(slide.id, index - 1)}
                    >
                      Move up
                    </MenuItem>
                    <MenuItem
                      disabled={index === slides.length - 1 || count > 1}
                      onClick={() => onMove(slide.id, index + 1)}
                    >
                      Move down
                    </MenuItem>
                    {set === undefined ? null : (
                      <>
                        <MenuItem onClick={() => set.onSkip(slide.id)}>
                          {skipped ? "Show when presenting" : "Skip when presenting"}
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem onClick={() => set.onCopy(slide.id)}>Copy{several}</MenuItem>
                        <MenuItem onClick={() => set.onCut(slide.id)}>Cut{several}</MenuItem>
                        <MenuItem onClick={set.onPaste}>Paste</MenuItem>
                      </>
                    )}
                    <MenuSeparator />
                    <MenuItem
                      variant="destructive"
                      disabled={blocked !== null}
                      aria-describedby={blocked === null ? undefined : `slide-delete-why-${index}`}
                      onClick={() => onRemove(slide.id)}
                    >
                      Delete{several}
                    </MenuItem>
                    {blocked === null ? null : (
                      <p
                        id={`slide-delete-why-${index}`}
                        className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground"
                      >
                        {blocked}
                      </p>
                    )}
                  </MenuPopup>
                </Menu>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex items-center gap-1.5 px-3 pb-3 ps-9 max-md:shrink-0 max-md:p-2">
        <Group aria-label="New slide">
          <Button size="sm" variant="outline" onClick={onAdd} data-slide-new>
            <PlusIcon />
            New slide
          </Button>
          <GroupSeparator />
          <Tip label="New slide from a layout">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="New slide from a layout"
              aria-expanded={picking}
              onClick={onPickLayout}
              data-slide-layouts
            >
              <ChevronDownIcon />
            </Button>
          </Tip>
        </Group>
        {set === undefined ? null : (
          <Tip label="All slides  G">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="All slides"
              onClick={set.onSorter}
              data-slide-sorter-open
            >
              <LayoutGridIcon />
            </Button>
          </Tip>
        )}
      </div>
    </nav>
  );
}
