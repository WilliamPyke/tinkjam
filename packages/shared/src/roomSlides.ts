import {
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_MAX_NOTES,
  ROOM_BOARD_MAX_SLIDES,
  ROOM_DECK_ASK_MAX_LENGTH,
  ROOM_SLIDE_MAX_LENGTH,
  ROOM_TURN_POST_MAX_BYTES,
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_MIN_CARD_SIZE,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomArtifactContent,
  type RoomArtifactRead,
  type RoomArtifactSlide,
  type RoomBoard,
  type RoomBoardNote,
  type RoomBoardSize,
  type RoomSlideOutline,
  type RoomSlideStamps,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import {
  BOARD_SECTION_PADDING,
  BOARD_SECTION_TITLE_HEIGHT,
  BOARD_TIDY_GAP,
} from "./boardLayout.ts";
import {
  applyRoomBoardChange,
  roomArtifactAfterFill,
  roomArtifactChangeWithinLimits,
  roomArtifactCut,
  roomArtifactSource,
  roomBoardNoteSize,
  roomBoardUsage,
  roomTextHash,
} from "./roomBoard.ts";
import { roomSlideBlocksFilled } from "./roomSlideChart.ts";
import { isBoardSlide } from "./roomSlideFormat.ts";
import { headSpans, slideFurnished } from "./roomSlideFurniture.ts";

export { isBoardSlide };

/**
 * Slides and decks as every holder of a board reads them: a slide is an artifact whose page says
 * so, and a deck is the slides in one section, in reading order.
 */

/** A slide's size in its own pixels: the app scales it to fit, the page never does. */
export const BOARD_SLIDE_WIDTH = 1920;
export const BOARD_SLIDE_HEIGHT = 1080;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
};
const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "")
    .replace(/\s+/g, " ")
    .trim();

const firstOf = (pattern: RegExp, body: string) => plainText(pattern.exec(body)?.[1] ?? "");
const HEADING = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i;
const TITLE = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
const PLACEHOLDER = /<title\b[^>]*\sdata-tj-placeholder="([^"]*)"/i;
const PROMPTED = /<(\w+)\b[^>]*\sdata-tj-prompt="([^"]*)"[^>]*>([^<]*)<\/\1>/gi;
/** A slide's markup without the layout placeholders nobody filled in. */
const withoutPrompts = (html: string) =>
  html.replace(PROMPTED, (whole, _tag: string, prompt: string, text: string) =>
    plainText(text) === plainText(prompt) ? "" : whole,
  );
const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A slide's name for labels: a name someone typed, else its first heading, else its `<title>`. A
 * heading still showing the placeholder its layout gave it names the slide by its `<title>` (the
 * layout's name) until someone changes it.
 */
export function boardSlideTitle(body: string): string {
  const named = firstOf(/<title\b[^>]*\sdata-tj-named\b[^>]*>([\s\S]*?)<\/title>/i, body);
  if (named !== "") return named;
  const heading = firstOf(HEADING, body);
  const placeholder = PLACEHOLDER.exec(body);
  const title = firstOf(TITLE, body);
  if (heading !== "" && (placeholder === null || plainText(placeholder[1]!) !== heading)) {
    return heading;
  }
  return title || heading;
}

/** A new slide named `name` until its first heading is changed from the placeholder it has. */
export function boardSlideNamedByLayout(body: string, name: string): string {
  const title = `<title data-tj-placeholder="${escapeText(firstOf(HEADING, body))}">${escapeText(name)}</title>`;
  return TITLE.test(body) ? body.replace(TITLE, title) : body;
}

/** The slide a card shows: its own page, or the one it is a live view of. */
export function boardSlideBody(board: RoomBoard, note: RoomBoardNote): string | undefined {
  if (note.kind !== "artifact") return undefined;
  const body = roomArtifactSource(board, note.id)?.artifact?.body;
  return body !== undefined && isBoardSlide(body) ? body : undefined;
}

// A slide card's title bar and borders, around a page area kept at 16:9.
const SLIDE_CARD_CHROME = 35;
const SLIDE_CARD_BORDERS = 2;
const SLIDE_CARD_WIDTH = 480;

/** A slide card's size for a width: the page area under its title bar stays 16:9. */
export function boardSlideCardSize(width: number): RoomBoardSize {
  const w = Math.max(ROOM_BOARD_MIN_CARD_SIZE * 2, Math.round(width));
  return {
    w,
    h: Math.round(
      SLIDE_CARD_CHROME + ((w - SLIDE_CARD_BORDERS) * BOARD_SLIDE_HEIGHT) / BOARD_SLIDE_WIDTH,
    ),
  };
}

/** A new slide card's size. */
export const BOARD_SLIDE_CARD_SIZE = boardSlideCardSize(SLIDE_CARD_WIDTH);

/** The width a slide card takes for a resize that moved only its top or bottom edge. */
export const boardSlideCardWidthFor = (height: number): number =>
  Math.round(
    ((height - SLIDE_CARD_CHROME) * BOARD_SLIDE_WIDTH) / BOARD_SLIDE_HEIGHT + SLIDE_CARD_BORDERS,
  );

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const rectOf = (note: RoomBoardNote): Rect => {
  const size = roomBoardNoteSize(note);
  return { x: note.x, y: note.y, w: size.w, h: size.h };
};
const holds = (outer: Rect, x: number, y: number) =>
  x >= outer.x && x <= outer.x + outer.w && y >= outer.y && y <= outer.y + outer.h;
const centreOf = (rect: Rect) => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

/** The innermost section whose rect holds the card's centre, as a dragged section carries it. */
function sectionOf(board: RoomBoard, note: RoomBoardNote): RoomBoardNote | undefined {
  const { x, y } = centreOf(rectOf(note));
  let inner: RoomBoardNote | undefined;
  for (const candidate of board.notes) {
    if (candidate.section !== true || candidate.id === note.id) continue;
    if (!holds(rectOf(candidate), x, y)) continue;
    const size = roomBoardNoteSize(candidate);
    if (inner === undefined) {
      inner = candidate;
      continue;
    }
    const best = roomBoardNoteSize(inner);
    if (size.w * size.h < best.w * best.h) inner = candidate;
  }
  return inner;
}

/** Cards in reading order: rows top to bottom, each left to right. */
function readingOrder(notes: ReadonlyArray<RoomBoardNote>): ReadonlyArray<RoomBoardNote> {
  const rows: Array<{ readonly anchor: Rect; readonly cards: Array<RoomBoardNote> }> = [];
  const byMiddle = notes
    .map((note) => ({ note, rect: rectOf(note) }))
    .sort((a, b) => centreOf(a.rect).y - centreOf(b.rect).y || a.rect.x - b.rect.x);
  for (const { note, rect } of byMiddle) {
    const row = rows.at(-1);
    if (
      row !== undefined &&
      Math.abs(centreOf(rect).y - centreOf(row.anchor).y) <= Math.min(rect.h, row.anchor.h) / 2
    ) {
      row.cards.push(note);
    } else rows.push({ anchor: rect, cards: [note] });
  }
  return rows.flatMap((row) => [...row.cards].sort((a, b) => a.x - b.x || a.y - b.y));
}

/** The slides read together with one: those in its section, or those outside every section. */
export interface BoardDeck {
  /** The section the deck is in; absent for the slides outside every section. */
  readonly sectionId: string | undefined;
  readonly title: string;
  readonly slides: ReadonlyArray<RoomBoardNote>;
}

/** The deck a slide belongs to, in reading order. */
export function boardDeckOf(board: RoomBoard, noteId: string): BoardDeck {
  const note = board.notes.find((candidate) => candidate.id === noteId);
  const section = note === undefined ? undefined : sectionOf(board, note);
  const slides = board.notes.filter(
    (candidate) =>
      boardSlideBody(board, candidate) !== undefined &&
      candidate.pinnedTo === undefined &&
      sectionOf(board, candidate)?.id === section?.id,
  );
  return {
    sectionId: section?.id,
    title: section?.text.trim() || "Slides",
    slides: readingOrder(slides),
  };
}

/** The decks on a board: each section's slides, then the slides outside every section. */
export function boardDecks(board: RoomBoard): ReadonlyArray<BoardDeck> {
  const seen = new Set<string>();
  const decks: Array<BoardDeck> = [];
  for (const note of board.notes) {
    if (seen.has(note.id) || boardSlideBody(board, note) === undefined) continue;
    const deck = boardDeckOf(board, note.id);
    for (const slide of deck.slides) seen.add(slide.id);
    decks.push(deck);
  }
  return decks;
}

/** What an artifact nobody titled is called, when it is no slide. */
export const ROOM_UNTITLED_ARTIFACT = "Untitled artifact";

/**
 * Names a board's artifact cards as people read them: the title someone gave the card, else the
 * title of the artifact it is a live view of. Without one a slide is "Slide 3", by its place in
 * its deck as the slide editor numbers it, and any other artifact is `untitled`.
 */
export function roomArtifactNamer(
  board: RoomBoard,
  /** The board's decks, when the caller already has them. */
  decks?: ReadonlyArray<BoardDeck>,
): (note: RoomBoardNote, untitled?: string) => string {
  let places: ReadonlyMap<string, number> | undefined;
  return (note, untitled = ROOM_UNTITLED_ARTIFACT) => {
    const own = note.text.trim();
    if (own !== "") return own;
    const shown =
      note.viewOf === undefined ? "" : (roomArtifactSource(board, note.id)?.text.trim() ?? "");
    if (shown !== "") return shown;
    if (boardSlideBody(board, note) === undefined) return untitled;
    places ??= new Map(
      (decks ?? boardDecks(board)).flatMap((deck) =>
        deck.slides.map((slide, index) => [slide.id, index + 1] as const),
      ),
    );
    const place = places.get(note.id);
    // A slide pinned to another card is in no deck.
    return place === undefined ? "Slide" : `Slide ${place}`;
  };
}

/** A card's new place. */
export interface BoardDeckMove {
  readonly noteId: string;
  readonly x: number;
  readonly y: number;
}

/**
 * Where a new slide goes, the later slides' moves along the deck to make room for it, and how far
 * its section grows to hold them, if at all.
 */
export interface BoardDeckSpot {
  readonly x: number;
  readonly y: number;
  readonly size: RoomBoardSize;
  readonly moves: ReadonlyArray<BoardDeckMove>;
  readonly grow?: { readonly sectionId: string; readonly size: RoomBoardSize } | undefined;
}

type DeckEnd = Omit<BoardDeckSpot, "moves">;

const DECK_SEARCH_ROWS = 200;
const LOOSE_DECK_COLUMNS = 4;

/**
 * Where a slide added after `afterNoteId` goes: in the place of the slide that followed it, each
 * later slide taking the next one's place and the last the deck's next spot, so the new slide is
 * next in the deck. Same size as the slide it follows.
 */
export function boardDeckSpot(
  board: RoomBoard,
  deck: BoardDeck,
  afterNoteId: string,
): BoardDeckSpot {
  const index = deck.slides.findIndex((slide) => slide.id === afterNoteId);
  const after = deck.slides[index === -1 ? deck.slides.length - 1 : index];
  const end = deckEnd(board, deck);
  const later = index === -1 ? [] : deck.slides.slice(index + 1);
  const first = later[0];
  if (first === undefined) {
    return { ...end, size: after === undefined ? end.size : roomBoardNoteSize(after), moves: [] };
  }
  const places = [...later.slice(1), end];
  return {
    x: first.x,
    y: first.y,
    size: after === undefined ? end.size : roomBoardNoteSize(after),
    moves: later.map((slide, at) => ({ noteId: slide.id, x: places[at]!.x, y: places[at]!.y })),
    ...(end.grow === undefined ? {} : { grow: end.grow }),
  };
}

/**
 * The moves that close the gaps slides leave in their deck: the slides left keep their order,
 * each moving up to the next place the deck's first places leave open.
 */
export function boardDeckGapMoves(
  deck: BoardDeck,
  noteId: string | ReadonlyArray<string>,
): ReadonlyArray<BoardDeckMove> {
  const deleting = new Set(typeof noteId === "string" ? [noteId] : noteId);
  let place = 0;
  return deck.slides.flatMap((slide) => {
    if (deleting.has(slide.id)) return [];
    const slot = deck.slides[place]!;
    place += 1;
    return slot.x === slide.x && slot.y === slide.y
      ? []
      : [{ noteId: slide.id, x: slot.x, y: slot.y }];
  });
}

/**
 * How far a deck's section shrinks once `noteId` is deleted and the gap closed: by as much as its
 * lowest card rises, so a row left empty goes and any room its maker left below stays. Undefined
 * when it keeps its size.
 */
export function boardDeckShrink(
  board: RoomBoard,
  deck: BoardDeck,
  noteId: string | ReadonlyArray<string>,
): { readonly sectionId: string; readonly size: RoomBoardSize } | undefined {
  const section =
    deck.sectionId === undefined
      ? undefined
      : board.notes.find((note) => note.id === deck.sectionId);
  if (section === undefined) return undefined;
  const area = rectOf(section);
  const moved = new Map(boardDeckGapMoves(deck, noteId).map((move) => [move.noteId, move]));
  const deleting = new Set(typeof noteId === "string" ? [noteId] : noteId);
  const inside = board.notes.filter(
    (note) =>
      note.id !== section.id &&
      note.pinnedTo === undefined &&
      sectionOf(board, note)?.id === section.id,
  );
  const bottom = (notes: ReadonlyArray<RoomBoardNote>) =>
    Math.max(
      ...notes.map((note) => {
        const rect = rectOf(note);
        return (moved.get(note.id)?.y ?? rect.y) + rect.h;
      }),
    );
  const left = inside.filter((note) => !deleting.has(note.id));
  if (left.length === 0) return undefined;
  const was = Math.max(...inside.map((note) => rectOf(note).y + rectOf(note).h));
  const rise = was - bottom(left);
  if (rise <= 0) return undefined;
  return { sectionId: section.id, size: { w: area.w, h: Math.round(area.h - rise) } };
}

/**
 * The deck's next spot after its last slide: just right of it, a gap away, when that is clear and
 * inside its section; else the first clear spot on the deck's grid after it, wrapping rows, the
 * section growing down to hold it.
 */
function deckEnd(board: RoomBoard, deck: BoardDeck): DeckEnd {
  const after = deck.slides.at(-1);
  const section =
    deck.sectionId === undefined
      ? undefined
      : board.notes.find((note) => note.id === deck.sectionId);
  const area = section === undefined ? undefined : rectOf(section);
  const size = after === undefined ? BOARD_SLIDE_CARD_SIZE : roomBoardNoteSize(after);
  const others = board.notes
    .filter((note) => note.section !== true && note.pinnedTo === undefined)
    .map(rectOf);
  const clear = (at: { readonly x: number; readonly y: number }) =>
    !others.some(
      (rect) =>
        at.x < rect.x + rect.w &&
        rect.x < at.x + size.w &&
        at.y < rect.y + rect.h &&
        rect.y < at.y + size.h,
    );
  const insideAcross = (x: number) =>
    area === undefined || (x >= area.x && x + size.w <= area.x + area.w);
  if (after === undefined) {
    const at =
      area === undefined
        ? { x: 0, y: 0 }
        : { x: area.x + BOARD_SECTION_PADDING, y: area.y + BOARD_SECTION_PADDING + 40 };
    return withGrowth({ ...at, size }, section, area);
  }
  const next = { x: after.x + size.w + BOARD_TIDY_GAP, y: after.y };
  if (
    clear(next) &&
    insideAcross(next.x) &&
    (area === undefined || next.y + size.h <= area.y + area.h)
  ) {
    return { ...next, size };
  }
  const stepX = size.w + BOARD_TIDY_GAP;
  const stepY = size.h + BOARD_TIDY_GAP;
  const origin = {
    x: Math.min(...deck.slides.map((slide) => slide.x)),
    y: Math.min(...deck.slides.map((slide) => slide.y)),
  };
  const columns =
    area === undefined
      ? Math.max(
          LOOSE_DECK_COLUMNS,
          ...deck.slides.map((slide) => Math.round((slide.x - origin.x) / stepX) + 1),
        )
      : Math.max(
          1,
          Math.floor((area.x + area.w - BOARD_SECTION_PADDING - origin.x + BOARD_TIDY_GAP) / stepX),
        );
  const firstRow = Math.max(0, Math.round((after.y - origin.y) / stepY));
  const firstColumn = Math.round((after.x - origin.x) / stepX) + 1;
  for (let row = firstRow; row < firstRow + DECK_SEARCH_ROWS; row++) {
    for (let column = row === firstRow ? firstColumn : 0; column < columns; column++) {
      const at = {
        x: Math.round(origin.x + column * stepX),
        y: Math.round(origin.y + row * stepY),
      };
      if (clear(at)) return withGrowth({ ...at, size }, section, area);
    }
  }
  return withGrowth(
    { x: origin.x, y: Math.round(origin.y + (firstRow + DECK_SEARCH_ROWS) * stepY), size },
    section,
    area,
  );
}

function withGrowth(
  spot: DeckEnd,
  section: RoomBoardNote | undefined,
  area: Rect | undefined,
): DeckEnd {
  if (section === undefined || area === undefined) return spot;
  const w = Math.max(area.w, spot.x + spot.size.w + BOARD_SECTION_PADDING - area.x);
  const h = Math.max(area.h, spot.y + spot.size.h + BOARD_SECTION_PADDING - area.y);
  if (w === area.w && h === area.h) return spot;
  return {
    ...spot,
    grow: {
      sectionId: section.id,
      size: {
        w: Math.min(ROOM_BOARD_MAX_SECTION_SIZE, Math.ceil(w)),
        h: Math.min(ROOM_BOARD_MAX_SECTION_SIZE, Math.ceil(h)),
      },
    },
  };
}

/**
 * The moves that put a slide at `toIndex` of its deck: the slides trade places, so the grid stays
 * where it is and only the order changes. Only cards that move are listed.
 */
export function boardDeckMoves(
  deck: BoardDeck,
  noteId: string,
  toIndex: number,
): ReadonlyArray<BoardDeckMove> {
  const from = deck.slides.findIndex((slide) => slide.id === noteId);
  if (from === -1) return [];
  const to = Math.max(0, Math.min(deck.slides.length - 1, Math.round(toIndex)));
  if (to === from) return [];
  const order = deck.slides.filter((slide) => slide.id !== noteId);
  order.splice(to, 0, deck.slides[from]!);
  return order.flatMap((slide, index) => {
    const slot = deck.slides[index]!;
    return slot.x === slide.x && slot.y === slide.y
      ? []
      : [{ noteId: slide.id, x: slot.x, y: slot.y }];
  });
}

/**
 * The moves that put the slides `order` names in that order, in the places they hold now: the
 * slides trade places, so the grid stays put. Slides it leaves out, as one someone else just
 * added, keep their places.
 */
export function boardDeckOrderMoves(
  deck: BoardDeck,
  order: ReadonlyArray<string>,
): ReadonlyArray<BoardDeckMove> {
  const byId = new Map(deck.slides.map((slide) => [slide.id, slide]));
  const named = [...new Set(order)].flatMap((id) => {
    const slide = byId.get(id);
    return slide === undefined ? [] : [slide];
  });
  const listed = new Set(named.map((slide) => slide.id));
  const slots = deck.slides.filter((slide) => listed.has(slide.id));
  return named.flatMap((slide, index) => {
    const slot = slots[index]!;
    return slot.x === slide.x && slot.y === slide.y
      ? []
      : [{ noteId: slide.id, x: slot.x, y: slot.y }];
  });
}

/** Where slides added together go: each as `boardDeckSpot` places it after the one before. */
interface BoardDeckSpots {
  readonly spots: ReadonlyArray<{
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly size: RoomBoardSize;
  }>;
  /** The deck's own slides' new places. */
  readonly moves: ReadonlyArray<BoardDeckMove>;
  readonly grow?: { readonly sectionId: string; readonly size: RoomBoardSize } | undefined;
}

/** Where new slides named `ids` go, in that order, after `afterNoteId` in its deck. */
export function boardDeckSpots(
  board: RoomBoard,
  deck: BoardDeck,
  afterNoteId: string,
  ids: ReadonlyArray<string>,
): BoardDeckSpots {
  let notes: Array<RoomBoardNote> = [...board.notes];
  let slides: Array<RoomBoardNote> = [...deck.slides];
  let after = afterNoteId;
  const moved = new Map<string, BoardDeckMove>();
  let grow: BoardDeckSpots["grow"];
  for (const id of ids) {
    const spot = boardDeckSpot({ ...board, notes }, { ...deck, slides }, after);
    const to = new Map(spot.moves.map((move) => [move.noteId, move]));
    const placed = (note: RoomBoardNote) => {
      const move = to.get(note.id);
      return move === undefined ? note : { ...note, x: move.x, y: move.y };
    };
    notes = notes.map(placed);
    slides = slides.map(placed);
    for (const move of spot.moves) moved.set(move.noteId, move);
    const grown = spot.grow;
    if (grown !== undefined) {
      grow = grown;
      notes = notes.map((note) =>
        note.id === grown.sectionId ? { ...note, size: grown.size } : note,
      );
    }
    const note: RoomBoardNote = {
      id,
      text: "",
      x: spot.x,
      y: spot.y,
      kind: "artifact",
      size: spot.size,
    };
    notes.push(note);
    const at = slides.findIndex((slide) => slide.id === after);
    slides.splice(at === -1 ? slides.length : at + 1, 0, note);
    after = id;
  }
  const fresh = new Set(ids);
  return {
    spots: ids.flatMap((id) => {
      const note = notes.find((candidate) => candidate.id === id);
      return note === undefined
        ? []
        : [{ id, x: note.x, y: note.y, size: roomBoardNoteSize(note) }];
    }),
    moves: [...moved.values()].filter((move) => !fresh.has(move.noteId)),
    ...(grow === undefined ? {} : { grow }),
  };
}

/**
 * How many of these slides, from the first, a board still has room for: `slotsLeft` more slides
 * and `roomLeft` more characters of pages. `full` says which ran out first, when one did.
 */
export function boardSlidesThatFit(
  lengths: ReadonlyArray<number>,
  slotsLeft: number,
  roomLeft: number,
): { readonly count: number; readonly full: "slides" | "room" | null } {
  let room = roomLeft;
  for (const [index, length] of lengths.entries()) {
    if (index >= slotsLeft) return { count: index, full: "slides" };
    room -= length;
    if (room < 0) return { count: index, full: "room" };
  }
  return { count: lengths.length, full: null };
}

/**
 * Where a slide dragged within its deck goes in its order: the place of the slide its middle was
 * dropped on, or null when it landed on none of them and simply moves.
 */
export function boardDeckDropIndex(
  deck: BoardDeck,
  noteId: string,
  dropped: { readonly x: number; readonly y: number },
): number | null {
  const slide = deck.slides.find((candidate) => candidate.id === noteId);
  if (slide === undefined) return null;
  const size = roomBoardNoteSize(slide);
  const x = dropped.x + size.w / 2;
  const y = dropped.y + size.h / 2;
  const index = deck.slides.findIndex(
    (candidate) => candidate.id !== noteId && holds(rectOf(candidate), x, y),
  );
  return index === -1 ? null : index;
}

/** The slides in a section, in reading order. Undefined when it is not a section. */
export function boardSectionDeck(board: RoomBoard, sectionId: string): BoardDeck | undefined {
  const section = board.notes.find((note) => note.id === sectionId && note.section === true);
  if (section === undefined) return undefined;
  const slides = board.notes.filter(
    (candidate) =>
      boardSlideBody(board, candidate) !== undefined &&
      candidate.pinnedTo === undefined &&
      sectionOf(board, candidate)?.id === section.id,
  );
  return {
    sectionId: section.id,
    title: section.text.trim() || "Slides",
    slides: readingOrder(slides),
  };
}

interface DeckPage {
  readonly id: string;
  readonly body: string;
}

/** What an ask about a deck shows its agent: some slides' pages, and every slide as a line. */
interface RoomDeckAsk {
  readonly title: string;
  /** The pages shown, in deck order: the only slides the reply may change or remove. */
  readonly slides: ReadonlyArray<DeckPage>;
  /** Every slide in order as a line, when `slides` leaves some out; else empty. */
  readonly outline: ReadonlyArray<RoomSlideOutline>;
}

/** A slide as one line of a deck's outline. */
const roomSlideOutlineOf = (slide: DeckPage): RoomSlideOutline => ({
  id: slide.id,
  name: boardSlideTitle(slide.body).slice(0, 120),
  words: plainText(
    withoutPrompts(/<body\b[^>]*>([\s\S]*)<\/body>/i.exec(slide.body)?.[1] ?? slide.body),
  ).slice(0, 160),
});

/**
 * Which of a deck's pages an ask shows: those `focus` names when it names any in the deck, else
 * all; in deck order, as many as one ask carries. When some are left out, every slide goes as a
 * line too, so the agent knows the deck it changes part of.
 */
export function roomDeckAskOf(
  slides: ReadonlyArray<DeckPage>,
  focus?: ReadonlyArray<string>,
): Pick<RoomDeckAsk, "slides" | "outline"> {
  const wanted = new Set(focus ?? []);
  const named = slides.filter((slide) => wanted.has(slide.id));
  const asked = named.length > 0 ? named : slides;
  const shown: Array<DeckPage> = [];
  let total = 0;
  for (const slide of asked) {
    total += slide.body.length;
    if (total > ROOM_DECK_ASK_MAX_LENGTH && shown.length > 0) break;
    shown.push(slide);
  }
  return {
    slides: shown,
    outline: shown.length === slides.length ? [] : slides.map(roomSlideOutlineOf),
  };
}

/**
 * A section asked about as a deck: its title, the pages of the slides the ask is about (`focus`,
 * else all of them, as many as fit) and the rest as lines. Undefined unless it is a section
 * holding a slide.
 */
export function roomDeckAsk(
  board: RoomBoard | undefined,
  noteId: string | undefined,
  focus?: ReadonlyArray<string>,
): RoomDeckAsk | undefined {
  if (board === undefined || noteId === undefined) return undefined;
  const deck = boardSectionDeck(board, noteId);
  if (deck === undefined || deck.slides.length === 0) return undefined;
  const pages = deck.slides.flatMap((slide) => {
    const body = boardSlideBody(board, slide);
    return body === undefined ? [] : [{ id: slide.id, body }];
  });
  return { title: deck.title, ...roomDeckAskOf(pages, focus) };
}

/** Whether a deck's slides fit in one ask, which shows the agent every one of them. */
export const roomDeckAskFits = (slides: ReadonlyArray<{ readonly body: string }>): boolean =>
  slides.reduce((total, slide) => total + slide.body.length, 0) <= ROOM_DECK_ASK_MAX_LENGTH;

/** A slide page as a card takes it, cut to what one holds; undefined when it is not a slide. */
export function roomReplySlide(page: string, id?: string): RoomArtifactSlide | undefined {
  const written = page.trim();
  if (!isBoardSlide(written)) return undefined;
  const filled = roomSlideBlocksFilled(written);
  const trimmed = filled.length <= ROOM_SLIDE_MAX_LENGTH ? filled : written;
  const named = id === undefined || id === "" ? {} : { id };
  const body = roomArtifactCut(trimmed, ROOM_SLIDE_MAX_LENGTH);
  return body === trimmed ? { ...named, body } : { ...named, body, truncated: true };
}

const SLIDE_FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*html(?:[ \t]+(.*))?$/i;
const SLIDE_ID = /(?:^|\s)slide\s*=\s*["']?([^\s"']{1,64})/i;
const SLIDE_AFTER = /(?:^|\s)after\s*=\s*["']?([^\s"']{1,64})/i;
const SLIDE_REMOVE = /(?:^|\s)remove(?:\s|$)/i;
/** A new slide's `after=` that puts it first in its deck. */
export const ROOM_SLIDE_FIRST = "start";

/**
 * The slides a reply holds, in order: each ```html block of a whole slide page, its fence naming
 * the card it rewrites (`slide=<id>`) or a new slide's place (`after=<id>`); else the reply itself
 * when it is one page. `slide=<id> remove` lists the card in `removed`. At most a board's slides,
 * the rest counted in `leftOut`. None: the reply fills an artifact as any other reply does.
 */
export function roomReplySlides(reply: string): {
  readonly slides: ReadonlyArray<RoomArtifactSlide>;
  readonly leftOut: number;
  readonly removed: ReadonlyArray<string>;
} {
  const lines = reply.split(/\r?\n/);
  const slides: Array<RoomArtifactSlide> = [];
  const removed: Array<string> = [];
  for (let start = 0; start < lines.length; start++) {
    const open = SLIDE_FENCE_OPEN.exec(lines[start] ?? "");
    const fence = open?.[1];
    if (open === null || fence === undefined) continue;
    const close = new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}[ \t]*$`);
    let end = start + 1;
    while (end < lines.length && !close.test(lines[end] ?? "")) end++;
    const info = open[2] ?? "";
    const id = SLIDE_ID.exec(info)?.[1];
    const after = SLIDE_AFTER.exec(info)?.[1];
    if (id !== undefined && SLIDE_REMOVE.test(info)) {
      if (!removed.includes(id)) removed.push(id);
    } else {
      const slide = roomReplySlide(lines.slice(start + 1, end).join("\n"), id);
      if (slide !== undefined) {
        slides.push(id === undefined && after !== undefined ? { ...slide, after } : slide);
      }
    }
    start = end;
  }
  if (slides.length === 0 && removed.length === 0) {
    const whole = roomReplySlide(reply);
    if (whole !== undefined) slides.push(whole);
  }
  return {
    slides: slides.slice(0, ROOM_BOARD_MAX_SLIDES),
    leftOut: Math.max(0, slides.length - ROOM_BOARD_MAX_SLIDES),
    removed,
  };
}

/**
 * The slides of a finished reply as its turn posts them, for the ask that showed the agent
 * `shown` with stamps `restored`. An ask for changes (`changes`) names in `slidesShown` only the
 * slides the reply rewrites or removes, so the rest stay, on a board that knows the partial form
 * or not; its stamps are those slides' alone.
 */
export function roomReplySlidesPosted(
  reply: string,
  ask: {
    readonly shown?: ReadonlyArray<string> | undefined;
    readonly restored?: RoomSlideStamps | undefined;
    readonly changes?: boolean | undefined;
  },
): {
  readonly slides?: ReadonlyArray<RoomArtifactSlide>;
  readonly slidesLeftOut?: number;
  readonly slidesShown?: ReadonlyArray<string>;
  readonly slidesRestored?: RoomSlideStamps;
  readonly slidesPartial?: true;
} {
  const { slides, leftOut, removed } = roomReplySlides(reply);
  const shown = ask.shown;
  const partial = ask.changes === true && shown !== undefined;
  const asked = new Set(shown);
  const touched = partial
    ? [
        ...new Set([
          ...slides.flatMap((slide) =>
            slide.id !== undefined && asked.has(slide.id) ? [slide.id] : [],
          ),
          ...removed.filter((id) => asked.has(id)),
        ]),
      ]
    : shown;
  const kept = new Set(touched);
  const restored = partial ? ask.restored?.filter((stamp) => kept.has(stamp.id)) : ask.restored;
  if (slides.length === 0 && !(partial && kept.size > 0)) {
    return restored === undefined ? {} : { slidesRestored: restored };
  }
  return {
    slides,
    ...(leftOut === 0 ? {} : { slidesLeftOut: leftOut }),
    ...(touched === undefined ? {} : { slidesShown: touched }),
    ...(restored === undefined ? {} : { slidesRestored: restored }),
    ...(partial ? { slidesPartial: true as const } : {}),
  };
}

/** What a turn posted to the room's host may weigh: what both kinds of host take, less a margin. */
const TURN_POST_MAX_BYTES = ROOM_TURN_POST_MAX_BYTES - 16 * 1024;

/**
 * A turn as it is posted to the room's host: its slides cut from the end until the post fits what
 * hosts take, those cut counted as left out so the board says so.
 */
export function roomTurnPostWithin<
  T extends {
    readonly artifact?:
      | {
          readonly slides?: ReadonlyArray<RoomArtifactSlide> | undefined;
          readonly slidesLeftOut?: number | undefined;
        }
      | undefined;
  },
>(request: T): T {
  const weight = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
  const artifact = request.artifact;
  const all = artifact?.slides;
  if (artifact === undefined || all === undefined) return request;
  let next = request;
  for (let kept = all.length; kept > 1 && weight(next) > TURN_POST_MAX_BYTES; kept--) {
    next = {
      ...request,
      artifact: {
        ...artifact,
        slides: all.slice(0, kept - 1),
        slidesLeftOut: (artifact.slidesLeftOut ?? 0) + all.length - (kept - 1),
      },
    };
  }
  return next;
}

/** What every card a reply of slides writes carries, besides its page. */
type SlideFill = Omit<RoomArtifactContent, "previous" | "body" | "truncated" | "slidesLeftOut">;

/** The latest restore that put slide `id` back, or the slide it shows: 0 when none did. */
function roomSlideRestoredN(board: RoomBoard | undefined, id: string): number {
  const note = board?.notes.find((candidate) => candidate.id === id);
  return Math.max(note?.restored?.n ?? 0, roomArtifactSource(board, id)?.restored?.n ?? 0);
}

/** A short hash of a slide's page, as an ask records the page it showed. */
export const roomSlidePageHash = (body: string): string => roomTextHash(body);

/** Cards `ids` with their restore stamps and pages now, as an ask records the slides it showed. */
export const roomSlideStamps = (
  board: RoomBoard | undefined,
  ids: ReadonlyArray<string>,
): RoomSlideStamps =>
  ids.map((id) => {
    const body = roomArtifactSource(board, id)?.artifact?.body;
    return {
      id,
      n: roomSlideRestoredN(board, id),
      ...(body === undefined ? {} : { h: roomSlidePageHash(body) }),
    };
  });

/**
 * Of the slides an ask showed, those restored or changed since: a reply written against the
 * slides as they were is set aside rather than written over either. None for a reply without
 * stamps; a stamp without a page's hash, from an older ask, notices only restores.
 */
export const roomSlidesChangedSince = (
  board: RoomBoard,
  stamps: RoomSlideStamps | undefined,
): ReadonlyArray<string> =>
  (stamps ?? []).flatMap((stamp) => {
    const body = roomArtifactSource(board, stamp.id)?.artifact?.body;
    const restored = roomSlideRestoredN(board, stamp.id) > stamp.n;
    const changed =
      stamp.h !== undefined && body !== undefined && roomSlidePageHash(body) !== stamp.h;
    return restored || changed ? [stamp.id] : [];
  });

/**
 * The board with cards `ids` saying that a reply was set aside because a restore or someone's
 * change came after the agent was shown them; the same board when they say so already.
 */
export function roomBoardWithReplySetAside(
  board: RoomBoard,
  ids: ReadonlyArray<string>,
  fill: Pick<RoomArtifactContent, "turnId" | "guestId" | "askedBy" | "updatedAt">,
): RoomBoard {
  const marked = new Set(ids);
  const setAside: NonNullable<RoomBoardNote["replySetAside"]> = {
    turnId: fill.turnId,
    ...(fill.guestId === undefined ? {} : { guestId: fill.guestId }),
    ...(fill.askedBy === undefined ? {} : { askedBy: fill.askedBy }),
    at: fill.updatedAt,
  };
  const marks = (note: RoomBoardNote) =>
    marked.has(note.id) &&
    (note.replySetAside?.turnId !== fill.turnId || note.replySetAside.guestId !== fill.guestId);
  if (!board.notes.some(marks)) return board;
  return {
    ...board,
    notes: board.notes.map((note) => (marks(note) ? { ...note, replySetAside: setAside } : note)),
  };
}

const NO_SCOPE = { hasCard: () => false, hasPerson: () => false };

/** Names the cards one turn adds the same each time, so the same turn again adds none. */
const stampOf = (fill: SlideFill) => {
  return roomTextHash(`${fill.guestId ?? ""}\n${fill.turnId}`);
};

const withMoves = (board: RoomBoard, moves: ReadonlyArray<BoardDeckMove>): RoomBoard => {
  if (moves.length === 0) return board;
  const to = new Map(moves.map((move) => [move.noteId, move]));
  return {
    ...board,
    notes: board.notes.map((note) => {
      const move = to.get(note.id);
      return move === undefined ? note : { ...note, x: move.x, y: move.y };
    }),
  };
};

const withSectionSize = (
  board: RoomBoard,
  change: { readonly sectionId: string; readonly size: RoomBoardSize } | undefined,
): RoomBoard =>
  change === undefined
    ? board
    : {
        ...board,
        notes: board.notes.map((note) =>
          note.id === change.sectionId ? { ...note, size: change.size } : note,
        ),
      };

const SECTION_COLUMNS = 3;

/**
 * A slide an agent wrote, with the deck's footer, logo and numbers as the app gives a slide it
 * makes, when it carries none of its own and has room for them.
 */
export function roomSlideFurnished(body: string, deckBodies: ReadonlyArray<string>): string {
  if (headSpans(body).furniture.length > 0) return body;
  const placed = slideFurnished(body, deckBodies);
  return placed.length > ROOM_SLIDE_MAX_LENGTH ? body : placed;
}

/**
 * The board once a reply of slides is written into the artifact asked about (others go after it
 * in its deck), or into a section's deck (by id, else by place; slides it was shown and left out
 * are removed where this person may). Slides with no room are counted on the first written; a
 * turn applies once, and is set aside whole when its ask showed a slide restored since.
 */
export function roomBoardWithSlides(
  board: RoomBoard,
  noteId: string,
  reply: {
    readonly slides: ReadonlyArray<RoomArtifactSlide>;
    readonly slidesLeftOut?: number | undefined;
    readonly slidesShown?: ReadonlyArray<string> | undefined;
    readonly slidesRestored?: RoomSlideStamps | undefined;
    readonly slidesPartial?: true | undefined;
  },
  fill: SlideFill,
  maxCards = ROOM_BOARD_MAX_NOTES,
): RoomBoard {
  const slides = reply.slides;
  // A reply of changes to a deck names the slides it removes, so it may write none.
  const partial = reply.slidesPartial === true && reply.slidesShown !== undefined;
  const sameTurn = (version: Pick<RoomArtifactContent, "turnId" | "guestId"> | undefined) =>
    version?.turnId === fill.turnId && version.guestId === fill.guestId;
  if (
    (slides.length === 0 && !(partial && (reply.slidesShown?.length ?? 0) > 0)) ||
    board.notes.some((note) => sameTurn(note.artifact) || sameTurn(note.artifact?.previous))
  ) {
    return board;
  }
  const changed = roomSlidesChangedSince(board, reply.slidesRestored);
  if (changed.length > 0) return roomBoardWithReplySetAside(board, changed, fill);
  const asked = board.notes.find((note) => note.id === noteId);
  if (asked === undefined) return board;
  const deck = asked.section === true ? boardSectionDeck(board, asked.id) : undefined;
  const target = deck === undefined ? roomArtifactSource(board, asked.id) : undefined;
  if (deck === undefined && target === undefined) return board;
  // The card each reply slide writes, by the card on the board; undefined: a new card.
  const claims: Array<string | undefined> = slides.map(() => undefined);
  // Reply slides that rewrite a slide the agent was shown and someone deleted or moved away since,
  // or, in a reply of changes, one it was not shown.
  const gone = new Set<number>();
  let removed: ReadonlyArray<string> = [];
  if (deck !== undefined) {
    const ids = deck.slides.map((slide) => slide.id);
    // Only the slides the agent was shown are the reply's: any added since stay as they are.
    const asked = reply.slidesShown ?? ids;
    const shown = new Set(asked);
    const named = partial || slides.some((slide) => slide.id !== undefined && shown.has(slide.id));
    const taken = new Set<string>();
    slides.forEach((slide, index) => {
      const id = named ? slide.id : asked[index];
      if (partial && id !== undefined && !shown.has(id)) gone.add(index);
      if (id === undefined || !shown.has(id) || taken.has(id)) return;
      taken.add(id);
      if (ids.includes(id)) claims[index] = id;
      else gone.add(index);
    });
    // A reply cut short may have lost slides it meant to keep, so it removes none.
    removed =
      reply.slidesShown === undefined || (reply.slidesLeftOut ?? 0) > 0
        ? []
        : ids.filter((id) => shown.has(id) && !taken.has(id));
  } else if (target !== undefined) {
    const own = slides.findIndex((slide) => slide.id === target.id || slide.id === asked.id);
    claims[own === -1 ? 0 : own] = asked.id;
  }
  const author = fill.guestId ?? null;
  const at = fill.updatedAt;
  const person = fill.guestId === undefined ? {} : { guestId: fill.guestId };
  let next = board;
  // Removed first, so the deck closes up before new slides take their places.
  for (const id of removed) {
    const removal = applyRoomBoardChange(
      next,
      NO_SCOPE,
      author,
      { type: "note.remove", noteId: id },
      at,
    );
    if (Result.isFailure(removal)) continue;
    const from = boardDeckOf(next, id);
    next = withSectionSize(
      withMoves(removal.success, boardDeckGapMoves(from, id)),
      boardDeckShrink(next, from, id),
    );
  }
  const becomesSlide =
    target !== undefined &&
    asked.viewOf === undefined &&
    !isBoardSlide(target.artifact?.body ?? "");
  const fresh = claims.filter((claim, index) => claim === undefined && !gone.has(index)).length;
  const wrap = becomesSlide && fresh > 0 && sectionOf(board, asked) === undefined;
  // Slides the board has no room for, counted on the first slide written.
  let leftOut = reply.slidesLeftOut ?? 0;
  const written: Array<string> = [];
  // The deck's footer, logo and numbers, as the app gives a slide it makes, on each slide written
  // that does not carry its own. A loose artifact's slides start a deck of their own.
  const deckBodies = wrap
    ? []
    : (deck ?? boardDeckOf(board, asked.id)).slides.flatMap(
        (slide) => boardSlideBody(board, slide) ?? [],
      );
  const contentOf = (slide: RoomArtifactSlide): RoomArtifactContent => ({
    ...fill,
    body: roomSlideFurnished(slide.body, deckBodies),
    ...(slide.truncated === true ? { truncated: true } : {}),
  });
  slides.forEach((slide, index) => {
    const claim = claims[index];
    if (claim === undefined) return;
    const note = roomArtifactSource(next, claim);
    const filled =
      note === undefined ? undefined : withSlideWritten(next, note, contentOf(slide), true);
    if (note === undefined || filled === undefined) {
      leftOut++;
      return;
    }
    next = filled;
    written.push(note.id);
  });
  if (becomesSlide && written.includes(asked.id)) {
    next = {
      ...next,
      notes: next.notes.map((note) =>
        note.id === asked.id ? { ...note, size: BOARD_SLIDE_CARD_SIZE } : note,
      ),
    };
  }
  const stamp = stampOf(fill);
  // A new deck's section is a card, so new slides go only if the board has room for it.
  const usage = roomBoardUsage(next);
  const planned = Math.min(fresh, ROOM_BOARD_MAX_SLIDES - usage.slides);
  const sectionId = `deck-${stamp}`;
  const wrapped = wrap && planned > 0 && usage.cards < maxCards;
  if (wrapped) {
    const columns = Math.min(SECTION_COLUMNS, planned + 1);
    const rows = Math.ceil((planned + 1) / columns);
    const size = BOARD_SLIDE_CARD_SIZE;
    const title = (
      asked.text.trim() ||
      boardSlideTitle(slides[claims.indexOf(asked.id)]?.body ?? "") ||
      "Slides"
    ).slice(0, ROOM_BOARD_NOTE_MAX_LENGTH);
    const section: RoomBoardNote = {
      id: sectionId,
      text: title,
      x: asked.x - BOARD_SECTION_PADDING,
      y: asked.y - BOARD_SECTION_PADDING - BOARD_SECTION_TITLE_HEIGHT,
      section: true,
      size: {
        w: Math.min(
          ROOM_BOARD_MAX_SECTION_SIZE,
          columns * size.w + (columns - 1) * BOARD_TIDY_GAP + 2 * BOARD_SECTION_PADDING,
        ),
        h: Math.min(
          ROOM_BOARD_MAX_SECTION_SIZE,
          BOARD_SECTION_TITLE_HEIGHT +
            rows * size.h +
            (rows - 1) * BOARD_TIDY_GAP +
            2 * BOARD_SECTION_PADDING,
        ),
      },
      ...person,
      changed: { at, ...person },
    };
    // First, so it is drawn behind the cards over it.
    next = { ...next, notes: [section, ...next.notes] };
  }
  const anchorOf = () =>
    claims.find((claim) => claim !== undefined && next.notes.some((note) => note.id === claim));
  let before: string | undefined;
  let made = 0;
  // Once one new slide has no room, those after it stay out too, so the deck keeps its order.
  let full = wrap && !wrapped;
  // In a reply of changes, a new slide goes where its `after=` says, else after the block before
  // it, else at the deck's end.
  const placedAfter = (slide: RoomArtifactSlide): string | undefined => {
    if (!partial || slide.after === undefined || deck?.sectionId === undefined) return undefined;
    const now = boardSectionDeck(next, deck.sectionId)?.slides ?? [];
    if (slide.after === ROOM_SLIDE_FIRST) return now[0]?.id;
    return now.some((one) => one.id === slide.after) ? slide.after : undefined;
  };
  slides.forEach((slide, index) => {
    const claim = claims[index];
    if (gone.has(index)) return;
    if (claim !== undefined) {
      if (next.notes.some((note) => note.id === claim)) before = claim;
      return;
    }
    const after = placedAfter(slide);
    const anchor = after ?? before ?? (partial ? undefined : anchorOf());
    const into =
      anchor !== undefined
        ? boardDeckOf(next, anchor)
        : deck?.sectionId === undefined
          ? undefined
          : boardSectionDeck(next, deck.sectionId);
    if (full || into === undefined) {
      leftOut++;
      return;
    }
    const spot = boardDeckSpot(next, into, anchor ?? "");
    const id = `slide-${stamp}-${index}`;
    const card: RoomBoardNote = {
      id,
      text: "",
      x: spot.x,
      y: spot.y,
      kind: "artifact",
      slide: true,
      size: spot.size,
      ...person,
      changed: { at, ...person },
    };
    const added = withSlideWritten(next, card, contentOf(slide), false);
    if (added === undefined) {
      full = true;
      leftOut++;
      return;
    }
    next = withSectionSize(withMoves(added, spot.moves), spot.grow);
    // A slide before every slide the reply kept goes before the first of them; one placed first
    // goes before the deck's first.
    const first = slide.after === ROOM_SLIDE_FIRST && after !== undefined;
    if (first || (after === undefined && before === undefined && anchor !== undefined)) {
      const now = boardDeckOf(next, id);
      next = withMoves(
        next,
        boardDeckMoves(
          now,
          id,
          now.slides.findIndex((one) => one.id === anchor),
        ),
      );
    }
    before = id;
    written.push(id);
    made++;
  });
  if (wrapped && made === 0) {
    next = { ...next, notes: next.notes.filter((note) => note.id !== sectionId) };
  }
  // Nothing fit: the board stays as it was, as an artifact's reply with no room leaves it; a reply
  // of changes still removes the slides it names.
  const first = written[0];
  if (first === undefined) return partial && removed.length > 0 ? next : board;
  if (leftOut === 0) return next;
  return {
    ...next,
    notes: next.notes.map((note) =>
      note.id === first && note.artifact !== undefined
        ? { ...note, artifact: { ...note.artifact, slidesLeftOut: leftOut } }
        : note,
    ),
  };
}

/**
 * `board` with card `note`'s artifact filled with `content`, or the card added with it when the
 * board lacks it, within the board's limits; undefined when they leave no room. With `cut`, a
 * page longer than the characters the board has left is cut to them while it stays a slide.
 */
function withSlideWritten(
  board: RoomBoard,
  note: RoomBoardNote,
  content: RoomArtifactContent,
  cut: boolean,
): RoomBoard | undefined {
  const room =
    ROOM_BOARD_MAX_ARTIFACT_TOTAL - roomBoardUsage(board).shown + (note.artifact?.body.length ?? 0);
  let fits = content;
  if (content.body.length > room) {
    const body = roomArtifactCut(content.body, Math.max(0, room));
    if (!cut || !isBoardSlide(body)) return undefined;
    fits = { ...content, body, truncated: true };
  }
  const filled = { ...note, artifact: roomArtifactAfterFill(note.artifact, fits) };
  const next = board.notes.includes(note)
    ? { ...board, notes: board.notes.map((other) => (other === note ? filled : other)) }
    : { ...board, notes: [...board.notes, filled] };
  const kept = roomArtifactChangeWithinLimits(board, next, note.id);
  return Result.isSuccess(kept) ? kept.success : undefined;
}

// The machine that asked may predate longer card texts, and refuses a longer title.
const titleForOlderReaders = (title: string) => title.slice(0, ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH);

/**
 * What a reply asked of `noteId` reads before it writes: an artifact's title and content, or a
 * section's slides as a deck. Undefined when it is neither.
 */
export function roomArtifactRead(
  board: RoomBoard | undefined,
  noteId: string,
  focus?: ReadonlyArray<string>,
): RoomArtifactRead | undefined {
  const note = roomArtifactSource(board, noteId);
  if (note !== undefined) {
    return {
      title: titleForOlderReaders(note.text),
      ...(note.artifact === undefined ? {} : { body: note.artifact.body }),
      slidesRestored: roomSlideStamps(board, [noteId]),
    };
  }
  const deck = roomDeckAsk(board, noteId, focus);
  return deck === undefined
    ? undefined
    : {
        title: titleForOlderReaders(deck.title),
        deck: deck.slides,
        slidesRestored: roomSlideStamps(
          board,
          deck.slides.map((slide) => slide.id),
        ),
        ...(deck.outline.length === 0 ? {} : { outline: deck.outline }),
      };
}

/** The ids an ask's `slides` address parameter names, as a board host reads them. */
export const roomAskSlidesParam = (param: string | null | undefined): ReadonlyArray<string> =>
  (param ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "" && id.length <= 64)
    .slice(0, ROOM_BOARD_MAX_SLIDES);
