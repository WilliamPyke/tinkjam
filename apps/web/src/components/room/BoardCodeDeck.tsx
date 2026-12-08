import { PencilIcon, PlayIcon } from "lucide-react";
import { useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { BoardChip } from "./BoardChrome";
import { boardCodeSlideCount } from "./boardCode.logic";
import { boardSlidePage } from "./boardSlide.logic";
import { FrameStandIn, useNearRows } from "./LiveFrames";
import { BoardProgressLine } from "./RoomBoardArtifact";
import { useArtifactProgress } from "./roomBoardLive";

/** A slide as the Code view's deck shows it. */
export interface BoardCodeDeckSlide {
  readonly id: string;
  /** Its page as its card shows it, its number filled in. */
  readonly page: string;
  readonly title: string;
  /** What to say while an agent writes it and the board has heard no more; else null. */
  readonly writing: string | null;
}

/** The room a slide scrolled to keeps above it, in px: the column's own padding. */
const ROW_LEAD = 12;

const frameName = (title: string) => (title.trim() === "" ? "Slide" : `Slide: ${title.trim()}`);

function DeckSlide({
  slide,
  number,
  live,
  mark,
  boxName,
  onEdit,
}: {
  readonly slide: BoardCodeDeckSlide;
  readonly number: number;
  /** Near what the column shows, so its page is loaded. */
  readonly live: boolean;
  /** Why it is ringed, in words; null when it is not. */
  readonly mark: string | null;
  readonly boxName: (boxId: string) => string;
  readonly onEdit: (() => void) | undefined;
}) {
  const progress = useArtifactProgress(slide.id);
  const busy = progress !== undefined || slide.writing !== null;
  // Not while an agent writes a new version: saving would race it.
  const edit = busy ? undefined : onEdit;
  return (
    <li
      data-near-row={slide.id}
      data-code-slide={slide.id}
      data-code-slide-marked={mark === null ? undefined : ""}
      className="group/slide flex flex-col gap-1"
    >
      <div className="flex min-h-6 items-center gap-2 text-xs text-muted-foreground">
        <span className="shrink-0 font-medium text-foreground tabular-nums">{number}</span>
        <span className="min-w-0 flex-1 truncate">{slide.title}</span>
        {mark === null ? null : <span className="shrink-0 text-primary">{mark}</span>}
        {edit === undefined ? null : (
          <Button size="xs" variant="ghost" data-code-slide-edit onClick={edit}>
            <PencilIcon />
            Edit
          </Button>
        )}
      </div>
      <div
        className={cn(
          "relative aspect-video w-full overflow-hidden rounded-lg border border-board-hairline bg-muted",
          mark !== null && "ring-2 ring-primary",
        )}
        onDoubleClick={edit}
      >
        {live || busy ? (
          <iframe
            title={frameName(slide.title)}
            sandbox="allow-scripts"
            srcDoc={boardSlidePage(slide.page)}
            tabIndex={-1}
            className="pointer-events-none absolute inset-0 size-full border-0"
          />
        ) : (
          <FrameStandIn
            body={slide.page}
            slide
            name={slide.title}
            label={frameName(slide.title)}
            className="absolute inset-0"
          />
        )}
        {progress !== undefined ? (
          <p role="status" className="pointer-events-none absolute start-2 bottom-2 flex">
            <BoardChip tone="primary">
              {boxName(progress.boxId)} · <BoardProgressLine progress={progress} />
            </BoardChip>
          </p>
        ) : slide.writing !== null ? (
          <p role="status" className="pointer-events-none absolute start-2 bottom-2 flex">
            <BoardChip tone="primary">{slide.writing}</BoardChip>
          </p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * A deck beside its agent's conversation: every slide in order in one scrolling column as wide as
 * the pane, each with its number. Only slides near what the column shows load their pages. It
 * opens scrolled to `open`, and the numbers along its top jump to a slide.
 */
export function BoardCodeDeckView({
  slides,
  marked,
  mark,
  open,
  boxName,
  onPresent,
  onEdit,
  onView,
}: {
  readonly slides: ReadonlyArray<BoardCodeDeckSlide>;
  /** The slides ringed. */
  readonly marked: ReadonlyArray<string>;
  /** Why they are ringed, in words. */
  readonly mark: string;
  /** The slide it opens scrolled to. */
  readonly open: string | undefined;
  readonly boxName: (boxId: string) => string;
  /** Presents the deck from this slide. */
  readonly onPresent: (slideId: string) => void;
  /** Opens the slide editor on this slide. Absent where this person only looks. */
  readonly onEdit: ((slideId: string) => void) | undefined;
  /** Says which slide the column shows first, as it is scrolled. */
  readonly onView: (slideId: string) => void;
}) {
  const { list, isLive } = useNearRows(slides.map((slide) => slide.id));
  const column = useRef<HTMLOListElement | null>(null);
  const [inView, setInView] = useState(open ?? slides[0]?.id);
  // The slide a number just jumped to, until the column is scrolled away from the end.
  const jumped = useRef<string | null>(null);
  const shown = slides.some((slide) => slide.id === inView) ? inView : slides[0]?.id;
  const rowOf = (id: string) =>
    column.current?.querySelector<HTMLElement>(`[data-code-slide="${CSS.escape(id)}"]`) ?? null;
  const scrollTo = (id: string) => {
    const row = rowOf(id);
    if (column.current === null || row === null) return;
    column.current.scrollTop = row.offsetTop - ROW_LEAD;
  };
  // Opens on the slide that matters, once: after that the scroll is this person's.
  const opening = useRef({ open, onView, done: false });
  const mount = useStableCallback((element: HTMLOListElement | null) => {
    list(element);
    column.current = element;
    const first = opening.current;
    if (element === null || first.done) return;
    first.done = true;
    if (first.open === undefined) return;
    const row = element.querySelector<HTMLElement>(`[data-code-slide="${CSS.escape(first.open)}"]`);
    if (row !== null) element.scrollTop = row.offsetTop - ROW_LEAD;
    first.onView(first.open);
  });
  const view = (id: string) => {
    setInView(id);
    onView(id);
  };
  // The slide whose top half the column shows first; every row is as tall as the next.
  const scrolled = () => {
    const rows = column.current?.querySelectorAll<HTMLElement>("[data-code-slide]");
    const first = rows?.[0];
    if (column.current === null || rows === undefined || first === undefined) return;
    const { scrollTop, clientHeight, scrollHeight } = column.current;
    // A slide near the end cannot reach the top: the one jumped to stays the one in view there.
    if (jumped.current !== null && scrollTop + clientHeight >= scrollHeight - 1) return;
    jumped.current = null;
    const pitch = (rows[1]?.offsetTop ?? first.offsetTop + first.offsetHeight) - first.offsetTop;
    const top = column.current.scrollTop + ROW_LEAD - first.offsetTop;
    const index = pitch <= 0 ? 0 : Math.round(top / pitch);
    const id = slides[Math.min(slides.length - 1, Math.max(0, index))]?.id;
    if (id !== undefined && id !== shown) view(id);
  };
  return (
    <div data-code-deck className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-board-hairline px-3 py-1.5">
        <span className="shrink-0 text-xs text-muted-foreground" data-code-deck-count>
          {boardCodeSlideCount(slides.length)}
        </span>
        <nav
          aria-label="Go to a slide"
          className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto py-0.5 [scrollbar-width:thin]"
        >
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              aria-label={`Slide ${index + 1}`}
              aria-current={slide.id === shown ? "true" : undefined}
              data-code-slide-jump={slide.id}
              className={cn(
                "h-6 min-w-6 shrink-0 rounded-md px-1 text-2xs text-muted-foreground tabular-nums outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                marked.includes(slide.id) && "text-primary ring-1 ring-primary ring-inset",
                slide.id === shown && "bg-accent text-foreground",
              )}
              onClick={() => {
                jumped.current = slide.id;
                scrollTo(slide.id);
                view(slide.id);
              }}
            >
              {index + 1}
            </button>
          ))}
        </nav>
        <Button
          size="xs"
          variant="outline"
          data-slide-present
          disabled={shown === undefined}
          onClick={() => (shown === undefined ? undefined : onPresent(shown))}
        >
          <PlayIcon />
          Present
        </Button>
      </div>
      <ol
        ref={mount}
        className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 scrollbar-gutter-both"
        onScroll={scrolled}
      >
        {slides.map((slide, index) => (
          <DeckSlide
            key={slide.id}
            slide={slide}
            number={index + 1}
            live={isLive(slide.id)}
            mark={marked.includes(slide.id) ? mark : null}
            boxName={boxName}
            onEdit={onEdit === undefined ? undefined : () => onEdit(slide.id)}
          />
        ))}
      </ol>
    </div>
  );
}
