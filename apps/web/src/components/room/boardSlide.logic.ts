import {
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_MIN_CARD_SIZE,
  type RoomBoard,
  type RoomBoardNote,
  type RoomBoardSize,
} from "@t3tools/contracts";
import { BOARD_SECTION_PADDING, BOARD_TIDY_GAP } from "@t3tools/shared/boardLayout";
import { roomArtifactSource, roomBoardNoteSize } from "@t3tools/shared/roomBoard";

/** A slide's size in its own pixels: the app scales it to fit, the page never does. */
const BOARD_SLIDE_WIDTH = 1920;
const BOARD_SLIDE_HEIGHT = 1080;

const SLIDE_META = /<meta\b[^>]*>/gi;
const attributeOf = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(
    tag,
  );
  return found === null ? undefined : (found[1] ?? found[2] ?? found[3] ?? "").trim();
};

/** Whether an artifact's body is a slide: an HTML page whose head says so. */
export function isBoardSlide(body: string): boolean {
  if (!/^\s*(?:<!doctype html|<html)/i.test(body)) return false;
  const headEnd = body.search(/<\/head\s*>|<body[\s>]/i);
  const head = headEnd === -1 ? body : body.slice(0, headEnd);
  for (const tag of head.match(SLIDE_META) ?? []) {
    if (
      attributeOf(tag, "name")?.toLowerCase() === "tinkjam" &&
      attributeOf(tag, "content")?.toLowerCase() === "slide"
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Our code inside a slide's frame, as text: scales the 1920x1080 section to fit the frame and
 * centres it, again whenever the frame changes size. Runs before the page is first drawn. On
 * black, a section that shows its page's background through keeps that background.
 */
function boardSlideFit(config: {
  readonly width: number;
  readonly height: number;
  readonly black: boolean;
}): void {
  const slide = document.body?.querySelector(":scope > section");
  if (!(slide instanceof HTMLElement)) return;
  if (config.black) {
    const clear = (style: CSSStyleDeclaration) =>
      style.backgroundImage === "none" &&
      /^(transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/.test(style.backgroundColor);
    if (clear(getComputedStyle(slide))) {
      const page = [document.body, document.documentElement]
        .map((el) => getComputedStyle(el))
        .find((style) => !clear(style));
      if (page !== undefined) {
        slide.style.setProperty("background-color", page.backgroundColor);
        slide.style.setProperty("background-image", page.backgroundImage);
        slide.style.setProperty("background-size", page.backgroundSize);
        slide.style.setProperty("background-position", page.backgroundPosition);
        slide.style.setProperty("background-repeat", page.backgroundRepeat);
      }
    }
    for (const el of [document.documentElement, document.body]) {
      el.style.setProperty("background", "#000", "important");
    }
  }
  const fit = () => {
    const scale = Math.min(window.innerWidth / config.width, window.innerHeight / config.height);
    const left = (window.innerWidth - config.width * scale) / 2;
    const top = (window.innerHeight - config.height * scale) / 2;
    slide.style.setProperty(
      "transform",
      "translate(" + left + "px," + top + "px) scale(" + scale + ")",
      "important",
    );
  };
  fit();
  window.addEventListener("resize", fit);
}

const slideFitParts = (black: boolean) =>
  `<style>${black ? "" : ":where(html){background:#e4e4e7}"}html,body{margin:0!important;width:100%!important;height:100%!important;overflow:hidden!important}body>section{width:${BOARD_SLIDE_WIDTH}px;height:${BOARD_SLIDE_HEIGHT}px;overflow:hidden;position:absolute!important;left:0!important;top:0!important;margin:0!important;transform-origin:0 0!important}</style>` +
  `<script>try{(${boardSlideFit.toString()})(${JSON.stringify({
    width: BOARD_SLIDE_WIDTH,
    height: BOARD_SLIDE_HEIGHT,
    black,
  })})}catch(error){}</script>`;

const SLIDE_FIT = slideFitParts(false);
const SLIDE_FIT_DARK = slideFitParts(true);

/**
 * A slide as a frame shows it outside the editor: the stored page with our fit code after it, on
 * a neutral backdrop, or black for presenting. Never what is stored.
 */
export const boardSlidePage = (body: string, backdrop: "neutral" | "black" = "neutral"): string =>
  `${body}\n${backdrop === "black" ? SLIDE_FIT_DARK : SLIDE_FIT}`;

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ??
      character,
  );

/** A new title slide, clean and white, in the slide format. */
export function newBoardSlide(title = "Title"): string {
  const name = escapeHtml(title.trim() === "" ? "Title" : title.trim());
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${name}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400..700&family=Instrument+Sans:wght@400..700&display=swap">
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#ffffff}</style>
</head>
<body>
<section>
<h1 style="position:absolute;left:128px;top:160px;width:1500px;margin:0;font:600 80px/1.1 Outfit,Arial,sans-serif;color:#17141c">${name}</h1>
<p style="position:absolute;left:128px;top:276px;width:1100px;margin:0;font:400 32px/1.4 'Instrument Sans',Arial,sans-serif;color:#4a4652">Subtitle</p>
</section>
</body>
</html>
`;
}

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

/** A slide's name for labels: its first heading, else its `<title>`, else empty. */
export function boardSlideTitle(body: string): string {
  for (const pattern of [
    /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i,
    /<title\b[^>]*>([\s\S]*?)<\/title>/i,
  ]) {
    const text = plainText(pattern.exec(body)?.[1] ?? "");
    if (text !== "") return text;
  }
  return "";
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
    .toSorted((a, b) => centreOf(a.rect).y - centreOf(b.rect).y || a.rect.x - b.rect.x);
  for (const { note, rect } of byMiddle) {
    const row = rows.at(-1);
    if (
      row !== undefined &&
      Math.abs(centreOf(rect).y - centreOf(row.anchor).y) <= Math.min(rect.h, row.anchor.h) / 2
    ) {
      row.cards.push(note);
    } else rows.push({ anchor: rect, cards: [note] });
  }
  return rows.flatMap((row) => row.cards.toSorted((a, b) => a.x - b.x || a.y - b.y));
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
 * The moves that close the gap a slide leaves in its deck: each later slide takes the place of
 * the one before it.
 */
export function boardDeckGapMoves(deck: BoardDeck, noteId: string): ReadonlyArray<BoardDeckMove> {
  const index = deck.slides.findIndex((slide) => slide.id === noteId);
  if (index === -1) return [];
  return deck.slides.slice(index + 1).map((slide, at) => {
    const place = deck.slides[index + at]!;
    return { noteId: slide.id, x: place.x, y: place.y };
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
  noteId: string,
): { readonly sectionId: string; readonly size: RoomBoardSize } | undefined {
  const section =
    deck.sectionId === undefined
      ? undefined
      : board.notes.find((note) => note.id === deck.sectionId);
  if (section === undefined) return undefined;
  const area = rectOf(section);
  const moved = new Map(boardDeckGapMoves(deck, noteId).map((move) => [move.noteId, move]));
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
  const left = inside.filter((note) => note.id !== noteId);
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
