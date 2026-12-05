import {
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type CloudDeckRestoreResult,
  type GuestId,
  type RoomBoard,
  type RoomBoardChange,
  type RoomBoardNote,
  type RoomBoardSize,
} from "@t3tools/contracts";
import {
  BOARD_SECTION_PADDING,
  BOARD_SECTION_TITLE_HEIGHT,
  BOARD_TIDY_GAP,
} from "@t3tools/shared/boardLayout";
import { EMPTY_ROOM_BOARD, isRoomCardOwnedBy, roomBoardNoteSize } from "@t3tools/shared/roomBoard";
import {
  BOARD_SLIDE_CARD_SIZE,
  boardDeckGapMoves,
  boardDeckMoves,
  boardDeckShrink,
  boardDeckSpot,
  boardSlideBody,
  type BoardDeckMove,
} from "@t3tools/shared/roomSlides";
import * as Result from "effect/Result";

import { deckOf, type DeckSlide } from "./deckHistory.ts";
import { changeBoard, roomFailure, type CloudRoom, type RoomFailure } from "./room.ts";

/**
 * Restoring and copying a deck's version, as the ordinary board changes the person would make by
 * hand: each passes the board's limits and rules, and the whole goes to everyone as one change.
 */

const SECTION_GONE = "This deck's section is gone. Copy the version as a new deck instead.";
const COPY_COLUMNS = 4;
const COPY_GAP = 160;
const COPY_TRIES = 60;

/** Applies changes one after another as `author`, stopping at the first the board refuses. */
function changer(room: CloudRoom, author: GuestId, now: string) {
  let current = room;
  let refused: RoomFailure | undefined;
  const apply = (change: RoomBoardChange): boolean => {
    if (refused !== undefined) return false;
    const next = changeBoard(current, author, change, now);
    if (Result.isFailure(next)) {
      refused = next.failure;
      return false;
    }
    current = next.success;
    return true;
  };
  const board = (): RoomBoard => current.board ?? EMPTY_ROOM_BOARD;
  const note = (id: string) => board().notes.find((candidate) => candidate.id === id);
  const move = (moves: ReadonlyArray<BoardDeckMove>) =>
    moves.every(({ noteId, x, y }) => {
      const found = note(noteId);
      return found === undefined || apply({ type: "note.put", noteId, text: found.text, x, y });
    });
  const resize = (
    grow: { readonly sectionId: string; readonly size: RoomBoardSize } | undefined,
  ) => {
    const section = grow === undefined ? undefined : note(grow.sectionId);
    if (grow === undefined || section === undefined) return true;
    return apply({
      type: "note.put",
      noteId: section.id,
      text: section.text,
      x: section.x,
      y: section.y,
      size: grow.size,
    });
  };
  return {
    apply,
    board,
    move,
    resize,
    room: () => current,
    refused: () => refused ?? roomFailure("rejected"),
  };
}

/**
 * Marks slides `ids` as put back by a restore by `author`, numbered after every restore on the
 * board before it, so a page made before it is refused (`restoredSince`).
 */
function stampRestored(
  room: CloudRoom,
  ids: ReadonlySet<string>,
  author: GuestId,
  now: string,
): CloudRoom {
  const board = room.board ?? EMPTY_ROOM_BOARD;
  const n = board.notes.reduce((most, note) => Math.max(most, note.restored?.n ?? 0), 0) + 1;
  const restored = { n, guestId: author };
  const notes = board.notes.map((note) => (ids.has(note.id) ? { ...note, restored } : note));
  return { ...room, board: { ...board, notes }, updatedAt: now };
}

/**
 * Makes deck `deckId` the version `slides` as `author`, its slides stamped (`stampRestored`) even
 * when nothing else changed: slides added since by `author` are deleted, others stay after the
 * rest, slides deleted since come back (as copies when now in another deck), pages are written
 * back, and the order is the version's. `changed`: whether the deck itself changed.
 */
export function restoreDeck(
  room: CloudRoom,
  author: GuestId,
  deckId: string,
  slides: ReadonlyArray<DeckSlide>,
  now: string,
  newId: () => string,
): Result.Result<
  { room: CloudRoom; result: CloudDeckRestoreResult; changed: boolean },
  RoomFailure
> {
  const change = changer(room, author, now);
  const deck = () => deckOf(change.board(), deckId);
  const start = deck();
  if (start === undefined) return Result.fail(roomFailure("bad_request", SECTION_GONE));
  const inDeck = new Set(start.slides.map((slide) => slide.id));
  const onBoard = new Set(change.board().notes.map((note) => note.id));
  const wanted = slides.map((slide) => ({
    body: slide.body,
    existing: inDeck.has(slide.id),
    card: inDeck.has(slide.id) || !onBoard.has(slide.id) ? slide.id : newId(),
  }));
  const wantedIds = new Set(wanted.map((slide) => slide.card));
  const leaving = start.slides.filter((slide) => !wantedIds.has(slide.id));
  const removing = leaving.filter((slide) => isRoomCardOwnedBy(slide, author));
  for (const slide of removing) {
    const from = deck();
    if (from === undefined) break;
    const gaps = boardDeckGapMoves(from, slide.id);
    const shrink = boardDeckShrink(change.board(), from, slide.id);
    if (
      !change.apply({ type: "note.remove", noteId: slide.id }) ||
      !change.move(gaps) ||
      !change.resize(shrink)
    ) {
      return Result.fail(change.refused());
    }
  }
  const kept = wanted.filter((slide) => slide.existing);
  for (const [index, slide] of kept.entries()) {
    const now = deck();
    if (now === undefined || !change.move(boardDeckMoves(now, slide.card, index))) {
      return Result.fail(change.refused());
    }
  }
  let added = 0;
  for (const [index, slide] of wanted.entries()) {
    if (slide.existing) continue;
    const into = deck();
    if (into === undefined) return Result.fail(roomFailure("bad_request", SECTION_GONE));
    const before = wanted[index - 1]?.card;
    const spot = boardDeckSpot(change.board(), into, before ?? into.slides.at(-1)?.id ?? "");
    const placed =
      change.resize(spot.grow) &&
      change.move(spot.moves) &&
      change.apply({
        type: "note.put",
        noteId: slide.card,
        text: "",
        x: spot.x,
        y: spot.y,
        kind: "artifact",
        slide: true,
        size: spot.size,
      }) &&
      change.apply({ type: "artifact.write", noteId: slide.card, body: slide.body });
    if (!placed) return Result.fail(change.refused());
    if (before === undefined) {
      const now = deck();
      if (now === undefined || !change.move(boardDeckMoves(now, slide.card, 0))) {
        return Result.fail(change.refused());
      }
    }
    added++;
  }
  let changed = 0;
  for (const slide of kept) {
    const note = change.board().notes.find((candidate) => candidate.id === slide.card);
    if (note === undefined || boardSlideBody(change.board(), note) === slide.body) continue;
    const against = note.restored?.n;
    const write: RoomBoardChange = {
      type: "artifact.write",
      noteId: slide.card,
      body: slide.body,
      ...(against === undefined ? {} : { against }),
    };
    if (!change.apply(write)) {
      return Result.fail(change.refused());
    }
    changed++;
  }
  const restored = change.room();
  return Result.succeed({
    room: stampRestored(restored, wantedIds, author, now),
    result: { changed, added, removed: removing.length, kept: leaving.length - removing.length },
    changed: restored !== room,
  });
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const rectOf = (note: RoomBoardNote): Rect => ({
  x: note.x,
  y: note.y,
  ...roomBoardNoteSize(note),
});
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Puts the version `slides` beside deck `deckId` as a new section of its own, named after the
 * deck, made by `author`. The copy's first slide, to open.
 */
export function copyDeck(
  room: CloudRoom,
  author: GuestId,
  deckId: string,
  slides: ReadonlyArray<DeckSlide>,
  now: string,
  newId: () => string,
): Result.Result<{ room: CloudRoom; slideId: string }, RoomFailure> {
  const change = changer(room, author, now);
  const board = change.board();
  const deck = deckOf(board, deckId);
  const section =
    deck?.sectionId === undefined
      ? undefined
      : board.notes.find((note) => note.id === deck.sectionId);
  const beside: ReadonlyArray<Rect> =
    section !== undefined ? [rectOf(section)] : (deck?.slides.map(rectOf) ?? []);
  const right = beside.length === 0 ? 0 : Math.max(...beside.map((rect) => rect.x + rect.w));
  const top = beside.length === 0 ? 0 : Math.min(...beside.map((rect) => rect.y));
  const card = BOARD_SLIDE_CARD_SIZE;
  const columns = Math.max(COPY_COLUMNS, Math.ceil(Math.sqrt(slides.length)));
  const rows = Math.max(1, Math.ceil(slides.length / columns));
  const size = {
    w: Math.min(
      ROOM_BOARD_MAX_SECTION_SIZE,
      BOARD_SECTION_PADDING * 2 + card.w * columns + BOARD_TIDY_GAP * (columns - 1),
    ),
    h: Math.min(
      ROOM_BOARD_MAX_SECTION_SIZE,
      BOARD_SECTION_TITLE_HEIGHT +
        BOARD_SECTION_PADDING * 2 +
        card.h * rows +
        BOARD_TIDY_GAP * (rows - 1),
    ),
  };
  const others = board.notes.filter((note) => note.pinnedTo === undefined).map(rectOf);
  let at = { x: Math.round(right + COPY_GAP), y: Math.round(top) };
  for (let tries = 0; tries < COPY_TRIES; tries++) {
    const area = { ...at, ...size };
    const hit = others.filter((other) => overlaps(area, other));
    if (hit.length === 0) break;
    at = { x: Math.round(Math.max(...hit.map((other) => other.x + other.w)) + COPY_GAP), y: at.y };
  }
  const title = `${deck?.title.trim() || "Slides"} (copy)`.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH);
  const sectionId = newId();
  if (
    !change.apply({
      type: "note.put",
      noteId: sectionId,
      text: title,
      x: at.x,
      y: at.y,
      size,
      section: true,
    })
  ) {
    return Result.fail(change.refused());
  }
  const ids: Array<string> = [];
  for (const [index, slide] of slides.entries()) {
    const id = newId();
    const placed =
      change.apply({
        type: "note.put",
        noteId: id,
        text: "",
        x: at.x + BOARD_SECTION_PADDING + (index % columns) * (card.w + BOARD_TIDY_GAP),
        y:
          at.y +
          BOARD_SECTION_TITLE_HEIGHT +
          BOARD_SECTION_PADDING +
          Math.floor(index / columns) * (card.h + BOARD_TIDY_GAP),
        kind: "artifact",
        slide: true,
        size: card,
      }) && change.apply({ type: "artifact.write", noteId: id, body: slide.body });
    if (!placed) return Result.fail(change.refused());
    ids.push(id);
  }
  const first = ids[0];
  if (first === undefined)
    return Result.fail(roomFailure("bad_request", "This version has no slides."));
  return Result.succeed({ room: change.room(), slideId: first });
}
