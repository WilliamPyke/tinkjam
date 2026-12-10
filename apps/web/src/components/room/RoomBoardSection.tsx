import {
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomBoardNote,
  type RoomBoardNoteColor,
} from "@t3tools/contracts";
import { LockIcon, XIcon } from "lucide-react";
import { type PointerEvent, type ReactNode, use, useState } from "react";

import { cn } from "~/lib/utils";

import {
  BOARD_HOVER_CHROME_CLASS,
  BOARD_ICON_BUTTON_CLASS,
  BOARD_MULTI_SELECTED_CLASS,
  BOARD_SELECTED_CHROME_CLASS,
} from "./BoardChrome";
import { BOARD_SECTION_SIZE, boardEditKey } from "./roomBoard.logic";
import { BoardScaleContext, boardScaleStyle, boardStroke } from "./RoomBoardEdge";
import { boardLiveRect, boardLiveStyle, boardLiveText, useBoardLiveDrag } from "./roomBoardLive";
import { dragHandlers, leaveText } from "./roomBoardPointer";
import { useBoardSelected, useBoardSelectedAlone } from "./RoomBoardSelection";
import { NoteColorPicker, sectionColorClassName, sectionLabelClassName } from "./RoomNoteColor";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

const SECTION_TITLE_SIZE = "calc(12px * min(var(--board-line-scale, 1), 2.5))";
const SECTION_SUMMARY_SIZE = "calc(10.5px * min(var(--board-line-scale, 1), 2.5))";

/** A section's first words, short enough to be part of a control's accessible name. */
const sectionExcerpt = (text: string) => {
  const words = text.trim().replace(/\s+/g, " ");
  return words.length > 80 ? `${words.slice(0, 79)}…` : words;
};

// A band along each edge that the section is moved by, thicker as the board zooms out. The top
// one reaches little into the title bar, and the sides start under it, clear of its buttons.
const FRAME_EDGES = [
  "inset-x-0 -top-[calc(8px*var(--board-line-scale,1))] h-[calc(12px*var(--board-line-scale,1))]",
  "inset-x-0 -bottom-[calc(8px*var(--board-line-scale,1))] h-[calc(16px*var(--board-line-scale,1))]",
  "top-9 bottom-0 -left-[calc(8px*var(--board-line-scale,1))] w-[calc(16px*var(--board-line-scale,1))]",
  "top-9 bottom-0 -right-[calc(8px*var(--board-line-scale,1))] w-[calc(16px*var(--board-line-scale,1))]",
];

/**
 * A section: a titled frame drawn behind the cards. Dragging its title, its title bar or its edge
 * moves it with what sits over it, which the board decides; it holds nothing of its own. Its
 * inside is the board's until it is selected: then dragging there moves it too.
 */
export function BoardSection({
  note,
  summary,
  covered = false,
  canRename,
  canDelete,
  canMove,
  onUnlock,
  onMove,
  onDrop,
  handles,
  onText,
  onBlur,
  onRevert,
  onDelete,
  onPickColor,
}: {
  readonly note: RoomBoardNote;
  /** What it holds, in words: "4 notes, 1 image". Absent while it holds nothing. */
  readonly summary: string | undefined;
  /** A card lies over its name: the name shows on a plate above the card. */
  readonly covered?: boolean;
  readonly canRename: boolean;
  readonly canDelete: boolean;
  /** Whether this person may move it; for whoever may not, a press on it pans the board. */
  readonly canMove: boolean;
  /** Set on a locked section for whoever may edit the board. */
  readonly onUnlock?: (() => void) | undefined;
  /** Dragged by this far, in screen pixels, and let go. */
  readonly onMove: (dx: number, dy: number) => void;
  readonly onDrop: () => void;
  /** Its resize and line grips. */
  readonly handles: ReactNode;
  readonly onText: (text: string) => void;
  readonly onBlur: () => void;
  /** Escape: the title goes back to what is stored. */
  readonly onRevert: () => void;
  readonly onDelete: () => void;
  readonly onPickColor: ((color: RoomBoardNoteColor) => void) | undefined;
}) {
  const size = note.size ?? BOARD_SECTION_SIZE;
  const ref = boardEditKey({ kind: "note", id: note.id });
  const selected = useBoardSelected(ref);
  const alone = useBoardSelectedAlone(ref);
  const liveDrag = useBoardLiveDrag(ref);
  const live = boardLiveRect({ x: note.x, y: note.y, w: size.w, h: size.h }, liveDrag);
  // Once this person types here, their own draft shows until they leave it.
  const [drafting, setDrafting] = useState(false);
  const text = (drafting ? null : boardLiveText(note.text, liveDrag)) ?? note.text;
  const excerpt = sectionExcerpt(text);
  const sectionName = excerpt === "" ? "Section" : `Section: ${excerpt}`;
  // A click on the title types in it; a drag from it moves the section.
  const grab = canMove
    ? dragHandlers(onMove, onDrop, (_event, on) => {
        if (!canRename || !(on instanceof HTMLInputElement)) return;
        on.focus({ preventScroll: true });
        on.setSelectionRange(on.value.length, on.value.length);
      })
    : undefined;
  const marked = selected ? "" : undefined;
  const scales = boardScaleStyle(use(BoardScaleContext));
  return (
    <div
      role="group"
      aria-label={sectionName}
      className={cn(
        // Its title, edges and grips take the pointer; pressing inside pans or selects the board.
        "group/item pointer-events-none absolute flex flex-col rounded-2xl border",
        sectionColorClassName(note.color),
        selected &&
          (alone
            ? cn(
                "ring-2 ring-primary ring-offset-4 ring-offset-board-canvas",
                BOARD_SELECTED_CHROME_CLASS,
              )
            : BOARD_MULTI_SELECTED_CLASS),
      )}
      style={{
        ...scales,
        left: note.x,
        top: note.y,
        width: live?.w ?? size.w,
        height: live?.h ?? size.h,
        // Its frame thickens as the board zooms out, as lines do, so it still reads as a region.
        borderWidth: boardStroke(1),
        ...boardLiveStyle(note, live),
      }}
      data-board-item={ref}
      data-board-section=""
      data-board-locked={note.locked === true ? "" : undefined}
      data-board-selected={marked}
    >
      <div
        className={cn(
          "pointer-events-auto relative isolate flex h-9 shrink-0 items-center gap-1 rounded-t-2xl bg-board-canvas ps-2.5 pe-1",
          grab !== undefined && "cursor-move",
          // A card lies over its name: the bar, opaque, rises above the card (lines' labels stay above).
          covered && "z-10",
        )}
        data-board-section-name={covered ? "above" : undefined}
        data-board-selected={marked}
        {...grab}
      >
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 -z-10 rounded-[inherit]",
            sectionColorClassName(note.color),
          )}
        />
        <input
          aria-label="Section title"
          // Resting, it is the section's to grab; focused, it is typed in.
          data-board-rest="title"
          data-board-selected={marked}
          value={text}
          readOnly={!canRename}
          maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
          placeholder={canRename ? "Name this section" : "Untitled section"}
          className={cn(
            "field-sizing-content h-[1.6em] min-w-0 truncate rounded-sm bg-transparent px-1 font-semibold outline-none placeholder:font-medium placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            sectionLabelClassName(note.color),
            grab !== undefined ? "cursor-move focus:cursor-text" : "cursor-default",
          )}
          // The board's heading: large, and larger as the board zooms out, up to 2.5 times.
          style={{ fontSize: SECTION_TITLE_SIZE }}
          {...grab}
          onChange={(event) => {
            setDrafting(true);
            onText(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              onRevert();
            }
            if (event.key === "Enter" || event.key === "Escape") leaveText(event.currentTarget);
          }}
          onBlur={() => {
            setDrafting(false);
            onBlur();
          }}
        />
        {note.locked !== true ? null : onUnlock === undefined ? (
          <span
            aria-label="Locked"
            role="img"
            className={cn(
              "grid size-6 shrink-0 place-items-center",
              sectionLabelClassName(note.color),
            )}
          >
            <LockIcon className="size-3.5" />
          </span>
        ) : (
          <button
            type="button"
            aria-label={`Unlock ${sectionName}`}
            className={cn(
              BOARD_ICON_BUTTON_CLASS,
              "opacity-100",
              sectionLabelClassName(note.color),
            )}
            onPointerDown={stopPointer}
            onClick={onUnlock}
          >
            <LockIcon className="size-3.5" />
          </button>
        )}
        {summary === undefined ? null : (
          <span
            data-board-section-summary
            className="min-w-0 truncate font-mono whitespace-nowrap text-faint"
            style={{ fontSize: SECTION_SUMMARY_SIZE }}
          >
            {summary}
          </span>
        )}
        <div
          data-board-card-chrome
          className={cn(
            "ms-auto flex shrink-0 items-center gap-1",
            !selected && BOARD_HOVER_CHROME_CLASS,
          )}
        >
          {onPickColor === undefined ? null : (
            <NoteColorPicker color={note.color ?? "grey"} onPick={onPickColor} section />
          )}
          {canDelete ? (
            <button
              type="button"
              aria-label={`Delete ${sectionName}`}
              className={BOARD_ICON_BUTTON_CLASS}
              onPointerDown={stopPointer}
              onClick={onDelete}
            >
              <XIcon className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>
      {grab !== undefined && selected ? (
        <div
          aria-hidden
          data-board-section-body
          data-board-selected=""
          className="pointer-events-auto absolute inset-x-0 top-9 bottom-0 cursor-move touch-none"
          {...grab}
          // With Shift, Ctrl or Cmd held the inside is the board's: a marquee starts there.
          onPointerDown={(event) => {
            if (!event.shiftKey && !event.ctrlKey && !event.metaKey) grab.onPointerDown(event);
          }}
        />
      ) : null}
      {grab === undefined
        ? null
        : FRAME_EDGES.map((edge) => (
            <div
              key={edge}
              aria-hidden
              data-board-frame-edge
              data-board-selected={marked}
              className={cn("pointer-events-auto absolute cursor-move touch-none", edge)}
              {...grab}
            />
          ))}
      <div className="pointer-events-auto contents">{handles}</div>
    </div>
  );
}
