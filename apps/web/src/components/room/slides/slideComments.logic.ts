import {
  ROOM_SLIDE_ANCHOR_KEY_MAX_LENGTH,
  type RoomBoard,
  type RoomBoardNote,
  type RoomSlideAnchor,
  roomBoardNoteRef,
} from "@t3tools/contracts";

import { BOARD_PIN_SIZE, type BoardPoint, boardNoteBox } from "../roomBoard.logic";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./slideEdit.logic";

/** A comment thread on a slide: at a spot on it, or (`anchor` absent) on the whole slide. */
export interface SlideThread {
  readonly note: RoomBoardNote;
  readonly slideId: string;
}

/** The comment threads on each of these slides, oldest first: at a spot, or lined to its card. */
export function slideThreadsOf(
  board: RoomBoard,
  slideIds: ReadonlyArray<string>,
): ReadonlyMap<string, ReadonlyArray<SlideThread>> {
  const slides = new Set(slideIds);
  const byRef = new Map(slideIds.map((id) => [roomBoardNoteRef(id), id]));
  const lined = new Map<string, string>();
  for (const edge of board.edges ?? []) {
    const slide = byRef.get(edge.to) ?? byRef.get(edge.from);
    const other = byRef.has(edge.to) ? edge.from : edge.to;
    if (slide !== undefined && !lined.has(other)) lined.set(other, slide);
  }
  const all = new Map<string, Array<SlideThread>>();
  for (const note of board.notes) {
    if (note.kind !== "comment") continue;
    const slideId =
      note.anchor === undefined
        ? lined.get(roomBoardNoteRef(note.id))
        : slides.has(note.anchor.slide)
          ? note.anchor.slide
          : undefined;
    if (slideId === undefined) continue;
    all.set(slideId, [...(all.get(slideId) ?? []), { note, slideId }]);
  }
  for (const threads of all.values()) {
    threads.sort((left, right) =>
      (left.note.createdAt ?? "").localeCompare(right.note.createdAt ?? ""),
    );
  }
  return all;
}

const isOpen = (thread: SlideThread) => thread.note.resolved !== true;

/** How many open threads each slide has, leaving out slides with none. */
export const slideOpenCounts = (
  threads: ReadonlyMap<string, ReadonlyArray<SlideThread>>,
): ReadonlyMap<string, number> =>
  new Map(
    [...threads].flatMap(([slideId, list]) => {
      const open = list.filter(isOpen).length;
      return open === 0 ? [] : [[slideId, open] as const];
    }),
  );

/** The number each of a slide's open spot comments goes by, from 1, oldest first. */
export const slideSpotNumbers = (
  threads: ReadonlyArray<SlideThread>,
): ReadonlyMap<string, number> =>
  new Map(
    threads
      .filter((thread) => thread.note.anchor !== undefined && isOpen(thread))
      .map((thread, index) => [thread.note.id, index + 1] as const),
  );

// The slide's own tile under its title bar, as the board draws a slide card.
const SLIDE_TILE_BAR = 33;

/**
 * Where the board draws the pin of a comment on a spot of `slide`: at that spot on its card's
 * tile, the pin's point on it, so the pin sits on the slide it is about.
 */
export function slideCommentBoardSpot(
  slide: RoomBoardNote,
  anchor: Pick<RoomSlideAnchor, "x" | "y">,
): BoardPoint {
  const card = boardNoteBox(slide);
  const tile = Math.max(0, card.height - SLIDE_TILE_BAR);
  return {
    x: Math.round(card.x + (anchor.x / SLIDE_WIDTH) * card.width),
    y: Math.round(card.y + SLIDE_TILE_BAR + (anchor.y / SLIDE_HEIGHT) * tile - BOARD_PIN_SIZE),
  };
}

/**
 * The board with each comment on a spot of a slide drawn on that slide's card, wherever the card
 * is now, so the pin follows the slide. The same board when it has none.
 */
export function boardWithSlideCommentSpots(board: RoomBoard): RoomBoard {
  if (!board.notes.some((note) => note.anchor !== undefined)) return board;
  const slides = new Map(board.notes.map((note) => [note.id, note]));
  return {
    ...board,
    notes: board.notes.map((note) => {
      const slide = note.anchor === undefined ? undefined : slides.get(note.anchor.slide);
      if (note.kind !== "comment" || note.anchor === undefined || slide?.kind !== "artifact") {
        return note;
      }
      const spot = slideCommentBoardSpot(slide, note.anchor);
      return spot.x === note.x && spot.y === note.y ? note : { ...note, ...spot };
    }),
  };
}

/** A "Mark up" note on a slide's card, as the editor lists it: read only. */
export interface SlideMarkNote {
  readonly id: string;
  readonly number: number | undefined;
  readonly text: string;
}

/** The "Mark up" notes with a line into each of these slides. */
export function slideMarksOf(
  board: RoomBoard,
  slideIds: ReadonlyArray<string>,
  numbers: ReadonlyMap<string, number>,
): ReadonlyMap<string, ReadonlyArray<SlideMarkNote>> {
  const byRef = new Map(slideIds.map((id) => [roomBoardNoteRef(id), id]));
  const marks = new Map(
    board.notes
      .filter((note) => note.mark !== undefined)
      .map((note) => [roomBoardNoteRef(note.id), note]),
  );
  const all = new Map<string, Array<SlideMarkNote>>();
  for (const edge of board.edges ?? []) {
    const slideId = byRef.get(edge.to);
    const note = marks.get(edge.from);
    if (slideId === undefined || note === undefined) continue;
    all.set(slideId, [
      ...(all.get(slideId) ?? []),
      { id: note.id, number: numbers.get(note.id), text: note.text },
    ]);
  }
  return all;
}

// Parsing a page is slow next to a render, and the same few pages are read again and again.
const PARSED_KEPT = 6;
const parsed = new Map<string, ReadonlyArray<Element>>();
const childrenOf = (body: string): ReadonlyArray<Element> => {
  const known = parsed.get(body);
  if (known !== undefined) return known;
  const doc = new DOMParser().parseFromString(body, "text/html");
  const section = doc.body.querySelector(":scope > section") ?? doc.querySelector("section");
  const children = section === null ? [] : Array.from(section.children);
  parsed.set(body, children);
  if (parsed.size > PARSED_KEPT) parsed.delete(parsed.keys().next().value!);
  return children;
};

const KEY_TEXT_LENGTH = 24;

/** What tells an element from the slide's others: the name someone gave it, else its tag and words. */
function slideElementKey(el: Element): string {
  const name = (el.getAttribute("data-tj-name") ?? "").replace(/\s+/g, " ").trim();
  if (name !== "") return name.slice(0, ROOM_SLIDE_ANCHOR_KEY_MAX_LENGTH);
  const words = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, KEY_TEXT_LENGTH);
  return `${el.localName}:${words}`.slice(0, ROOM_SLIDE_ANCHOR_KEY_MAX_LENGTH);
}

const corner = (el: Element) => {
  const style = el instanceof HTMLElement || el instanceof SVGElement ? el.style : null;
  const left = Number.parseFloat(style?.left ?? "");
  const top = Number.parseFloat(style?.top ?? "");
  return { x: Number.isFinite(left) ? left : 0, y: Number.isFinite(top) ? top : 0 };
};

type ElementRef = NonNullable<RoomSlideAnchor["el"]>;

/** The element `ref` names among a slide's: the one at its index if it still fits, else the nearest that does. */
function locate(children: ReadonlyArray<Element>, ref: ElementRef): number | null {
  if (children[ref.i] !== undefined && slideElementKey(children[ref.i]!) === ref.key) return ref.i;
  let best: number | null = null;
  children.forEach((el, index) => {
    if (slideElementKey(el) !== ref.key) return;
    if (best === null || Math.abs(index - ref.i) < Math.abs(best - ref.i)) best = index;
  });
  return best;
}

const sameKind = (left: Element, right: Element) =>
  left.localName === right.localName &&
  (left.getAttribute("data-tj-name") ?? "") === (right.getAttribute("data-tj-name") ?? "");

const clamp = (value: number, most: number) => Math.min(most, Math.max(0, Math.round(value)));

/**
 * The anchor once its slide's page went from `before` to `after`: moved as far as the element it
 * was placed on moved, and naming that element as `after` has it. Where the element is gone, it
 * stays where it last was.
 */
export function slideAnchorFollowed<Anchor extends Omit<RoomSlideAnchor, "slide">>(
  anchor: Anchor,
  before: string,
  after: string,
): Anchor {
  if (anchor.el === undefined || before === after) return anchor;
  const was = childrenOf(before);
  const from = locate(was, anchor.el);
  if (from === null) return anchor;
  const now = childrenOf(after);
  // Its words may have changed, so the same place holding the same kind of element is it.
  const same = now[from] !== undefined && sameKind(now[from], was[from]!) ? from : null;
  const to = locate(now, { i: from, key: anchor.el.key }) ?? same;
  if (to === null) return anchor;
  const old = corner(was[from]!);
  const moved = corner(now[to]!);
  const key = slideElementKey(now[to]!);
  const x = clamp(anchor.x + moved.x - old.x, SLIDE_WIDTH);
  const y = clamp(anchor.y + moved.y - old.y, SLIDE_HEIGHT);
  if (x === anchor.x && y === anchor.y && to === anchor.el.i && key === anchor.el.key)
    return anchor;
  return { ...anchor, x, y, el: { i: to, key } };
}

/** The anchor for a click at `x`, `y` on the slide, on the element at `index` among its children. */
export function slideAnchorAt(
  body: string,
  x: number,
  y: number,
  index: number | null,
): Omit<RoomSlideAnchor, "slide"> {
  const at = { x: clamp(x, SLIDE_WIDTH), y: clamp(y, SLIDE_HEIGHT) };
  const el = index === null ? undefined : childrenOf(body)[index];
  return el === undefined ? at : { ...at, el: { i: index!, key: slideElementKey(el) } };
}
