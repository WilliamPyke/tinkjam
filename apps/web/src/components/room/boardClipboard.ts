import {
  type GuestId,
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_COORDINATE,
  ROOM_BOARD_MAX_EDGES,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_MAX_SLIDES,
  type RoomBoard,
  RoomArtifactContent,
  RoomBoardEdge,
  RoomBoardNote,
  roomBoardNoteRef,
} from "@t3tools/contracts";
import { ROOM_BOARD_ARTIFACTS_FULL } from "@t3tools/shared/roomBoard";
import { isBoardSlide } from "@t3tools/shared/roomSlideFormat";
import { boardSlideTitle } from "@t3tools/shared/roomSlides";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "~/hooks/useLocalStorage";

import { type BoardRect, isBoardCopyable } from "./roomBoard.logic";
import { pictureFileOf } from "./slides/slidePicture";

/**
 * One card of a copy: what makes it, where it was drawn, and an artifact's page as it is now.
 * Nothing about who made it, when, its versions or what anyone asked an agent: a paste is new.
 */
interface BoardCopyCard {
  readonly text: string;
  readonly kind?: "task" | "link" | "artifact";
  readonly section?: true;
  readonly shape?: RoomBoardNote["shape"];
  readonly textStyle?: RoomBoardNote["textStyle"];
  readonly slide?: true;
  readonly url?: string;
  readonly framed?: true;
  readonly image?: RoomBoardNote["image"];
  readonly size?: RoomBoardNote["size"];
  readonly color?: RoomBoardNote["color"];
  readonly rect: BoardRect;
  readonly page?: string;
}

/** Cards copied together, and the lines between two of them, by their place in `cards`. */
export interface BoardCopy {
  readonly cards: ReadonlyArray<BoardCopyCard>;
  readonly lines: ReadonlyArray<{
    readonly from: number;
    readonly to: number;
    readonly shape?: "elbow";
    readonly label?: string;
  }>;
}

const cardOf = (note: RoomBoardNote, rect: BoardRect, page: string | undefined): BoardCopyCard => {
  const common = {
    text: note.text,
    rect,
    ...(note.size === undefined ? {} : { size: note.size }),
    ...(note.color === undefined ? {} : { color: note.color }),
  };
  if (note.section === true) return { ...common, section: true };
  if (note.shape !== undefined) return { ...common, shape: note.shape };
  if (note.textStyle !== undefined) return { ...common, textStyle: note.textStyle };
  if (note.kind === "link") {
    return {
      ...common,
      kind: "link",
      ...(note.url === undefined ? {} : { url: note.url }),
      ...(note.framed === true ? { framed: true as const } : {}),
      ...(note.image === undefined ? {} : { image: note.image }),
    };
  }
  if (note.kind === "artifact") {
    const slide = page === undefined ? note.slide === true : isBoardSlide(page);
    return {
      ...common,
      kind: "artifact",
      ...(slide ? { slide: true as const } : {}),
      ...(page === undefined ? {} : { page }),
    };
  }
  return note.kind === "task" ? { ...common, kind: "task" } : common;
};

/**
 * What copying `selected` copies: its copyable cards and those `inSection` puts in its sections,
 * each where it is drawn (one not drawn stays), sections first, and every line between two of
 * them. `considered` is all it looked at, to say what it left out.
 */
export function boardCopyOfSelection(input: {
  readonly board: Pick<RoomBoard, "notes" | "edges">;
  readonly selected: ReadonlyArray<RoomBoardNote>;
  readonly inSection: (section: RoomBoardNote) => ReadonlyArray<string>;
  readonly rectOf: (noteId: string) => BoardRect | null;
  readonly pageOf: (note: RoomBoardNote) => string | undefined;
}): {
  readonly copy: BoardCopy;
  readonly considered: ReadonlyArray<RoomBoardNote>;
  readonly copied: ReadonlyArray<RoomBoardNote>;
} {
  const byId = new Map(input.board.notes.map((note) => [note.id, note]));
  const considered = new Map<string, RoomBoardNote>();
  for (const note of input.selected) {
    considered.set(note.id, note);
    if (note.section !== true) continue;
    for (const id of input.inSection(note)) {
      const inside = byId.get(id);
      if (inside !== undefined && !considered.has(id)) considered.set(id, inside);
    }
  }
  const drawn = [...considered.values()].flatMap((note) => {
    if (!isBoardCopyable(note)) return [];
    const rect = input.rectOf(note.id);
    return rect === null ? [] : [{ note, rect }];
  });
  const ordered = drawn.toSorted(
    (a, b) =>
      Number(b.note.section === true) - Number(a.note.section === true) ||
      a.rect.y - b.rect.y ||
      a.rect.x - b.rect.x,
  );
  const indexOf = new Map(ordered.map(({ note }, index) => [roomBoardNoteRef(note.id), index]));
  const lines = (input.board.edges ?? []).flatMap((edge) => {
    const from = indexOf.get(edge.from);
    const to = indexOf.get(edge.to);
    if (from === undefined || to === undefined || from === to) return [];
    return [
      {
        from,
        to,
        ...(edge.shape === "elbow" ? { shape: "elbow" as const } : {}),
        ...(edge.label === undefined ? {} : { label: edge.label }),
      },
    ];
  });
  return {
    copy: {
      cards: ordered.map(({ note, rect }) =>
        cardOf(note, rect, note.kind === "artifact" ? input.pageOf(note) : undefined),
      ),
      lines,
    },
    considered: [...considered.values()],
    copied: ordered.map(({ note }) => note),
  };
}

/** What a board still has room for. */
export interface BoardRoomLeft {
  readonly maxCards: number;
  readonly cards: number;
  readonly pages: number;
  readonly slides: number;
  readonly characters: number;
  readonly lines: number;
}

export interface BoardPastePlan {
  /** The new cards, where they were copied: the paste moves them all together. */
  readonly cards: ReadonlyArray<{
    readonly note: RoomBoardNote;
    readonly rect: BoardRect;
    readonly page?: string;
  }>;
  readonly lines: ReadonlyArray<RoomBoardEdge>;
  /** How many cards were copied. */
  readonly wanted: number;
  /** Why some cards or lines did not fit, when some did not. */
  readonly why: string | null;
  readonly linesLeftOut: number;
}

const PAGES_FULL = `The board holds ${ROOM_BOARD_MAX_ARTIFACTS} pages at most.`;
const SLIDES_FULL = `The board holds ${ROOM_BOARD_MAX_SLIDES} slides at most.`;
const LINES_FULL = `The board holds ${ROOM_BOARD_MAX_EDGES} lines at most.`;

/**
 * The cards and lines a paste of `copy` adds: new ids, `viewer`'s own (null: the owner's), as many
 * as `left` has room for, in the copy's order; a line only when both its cards fit. `renew` makes a
 * slide's page its own copy, as a slide duplicated in the editor is.
 */
export function boardPastePlan(
  copy: BoardCopy,
  left: BoardRoomLeft,
  viewer: GuestId | null,
  newId: () => string,
  renew: (page: string) => string = (page) => page,
): BoardPastePlan {
  const room = { ...left };
  let why: string | null = null;
  const ids: Array<string | null> = [];
  const cards: Array<BoardPastePlan["cards"][number]> = [];
  for (const card of copy.cards) {
    const page = card.page === undefined || !isBoardSlide(card.page) ? card.page : renew(card.page);
    const slide =
      card.kind === "artifact" &&
      (card.slide === true || (page !== undefined && isBoardSlide(page)));
    const length = page?.length ?? 0;
    const refusal = slide
      ? room.slides < 1
        ? SLIDES_FULL
        : room.characters < length
          ? ROOM_BOARD_ARTIFACTS_FULL
          : null
      : room.cards < 1
        ? `The board holds ${left.maxCards} cards at most.`
        : card.kind === "artifact" && room.pages < 1
          ? PAGES_FULL
          : room.characters < length
            ? ROOM_BOARD_ARTIFACTS_FULL
            : null;
    if (refusal !== null) {
      why ??= refusal;
      ids.push(null);
      continue;
    }
    if (slide) room.slides -= 1;
    else {
      room.cards -= 1;
      if (card.kind === "artifact") room.pages -= 1;
    }
    room.characters -= length;
    const id = newId();
    ids.push(id);
    cards.push({
      note: {
        id,
        text: card.text,
        x: card.rect.x,
        y: card.rect.y,
        ...(viewer === null ? {} : { guestId: viewer }),
        ...(card.kind === undefined ? {} : { kind: card.kind }),
        ...(card.section === true ? { section: true as const } : {}),
        ...(card.shape === undefined ? {} : { shape: card.shape }),
        ...(card.textStyle === undefined ? {} : { textStyle: card.textStyle }),
        ...(slide ? { slide: true as const } : {}),
        ...(card.url === undefined ? {} : { url: card.url }),
        ...(card.framed === true ? { framed: true as const } : {}),
        ...(card.image === undefined ? {} : { image: card.image }),
        ...(card.size === undefined ? {} : { size: card.size }),
        ...(card.color === undefined ? {} : { color: card.color }),
      },
      rect: card.rect,
      ...(page === undefined ? {} : { page }),
    });
  }
  const joined = copy.lines.flatMap(({ from, to, shape, label }) => {
    const a = ids[from];
    const b = ids[to];
    return a == null || b == null
      ? []
      : [
          {
            id: newId(),
            from: roomBoardNoteRef(a),
            to: roomBoardNoteRef(b),
            ...(shape === undefined ? {} : { shape }),
            ...(label === undefined ? {} : { label }),
          },
        ];
  });
  const lines = joined.slice(0, Math.max(0, left.lines));
  const linesLeftOut = joined.length - lines.length;
  if (linesLeftOut > 0) why ??= LINES_FULL;
  return { cards, lines, wanted: copy.cards.length, why, linesLeftOut };
}

/** What to tell someone after a paste or duplicate of `plan`, or null when all of it came in. */
export function boardPasteSaid(
  plan: Pick<BoardPastePlan, "cards" | "wanted" | "why" | "linesLeftOut">,
  action: "Pasted" | "Added" = "Pasted",
): { readonly title: string; readonly description: string | null } | null {
  const pasted = plan.cards.length;
  if (pasted === plan.wanted && plan.linesLeftOut === 0) return null;
  if (pasted === 0) {
    return action === "Pasted"
      ? { title: "Nothing was pasted", description: plan.why }
      : {
          title: "No cards added",
          description: `${plan.wanted} did not fit. ${plan.why ?? ""}`.trim(),
        };
  }
  if (pasted === plan.wanted) {
    const lines = plan.linesLeftOut === 1 ? "1 line was" : `${plan.linesLeftOut} lines were`;
    return {
      title: `${action} ${pasted}`,
      description: `${lines} left out. ${plan.why ?? ""}`.trim(),
    };
  }
  return {
    title: `${action} ${pasted} of ${plan.wanted}`,
    description: `${plan.wanted - pasted} did not fit. ${plan.why ?? ""}`.trim(),
  };
}

// Under this, the cards also go on the system clipboard; a larger copy (most of a board's pages)
// pastes from this browser's own copy only.
export const BOARD_CLIP_MAX_LENGTH = 1_000_000;
const BOARD_CLIP_MAX_CARDS = ROOM_CLOUD_BOARD_MAX_NOTES + ROOM_BOARD_MAX_SLIDES;
// This browser's own copy holds as much as the board it came from can.
const KEPT_MAX_LENGTH = 4 * (ROOM_BOARD_MAX_ARTIFACT_TOTAL + 64 * 1024);
const BOARD_CLIP_MIME = "application/x-tinkjam-board";
const BOARD_CLIP_MARK = "data-tinkjam-board";

const ClipLength = Schema.Finite.check(
  Schema.isBetween({ minimum: 1, maximum: ROOM_BOARD_MAX_SECTION_SIZE }),
);
const ClipPlace = Schema.Finite.check(
  Schema.isBetween({ minimum: -ROOM_BOARD_MAX_COORDINATE, maximum: ROOM_BOARD_MAX_COORDINATE }),
);
const ClipCard = Schema.Struct({
  text: RoomBoardNote.fields.text,
  kind: Schema.optional(Schema.Literals(["task", "link", "artifact"])),
  section: RoomBoardNote.fields.section,
  shape: RoomBoardNote.fields.shape,
  textStyle: RoomBoardNote.fields.textStyle,
  slide: RoomBoardNote.fields.slide,
  url: RoomBoardNote.fields.url,
  framed: RoomBoardNote.fields.framed,
  image: RoomBoardNote.fields.image,
  size: RoomBoardNote.fields.size,
  color: RoomBoardNote.fields.color,
  rect: Schema.Struct({ x: ClipPlace, y: ClipPlace, width: ClipLength, height: ClipLength }),
  page: Schema.optional(RoomArtifactContent.fields.body),
});
const ClipLine = Schema.Struct({
  from: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: BOARD_CLIP_MAX_CARDS - 1 })),
  to: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: BOARD_CLIP_MAX_CARDS - 1 })),
  shape: Schema.optional(Schema.Literal("elbow")),
  label: RoomBoardEdge.fields.label,
});
const decodeCard = Schema.decodeUnknownOption(ClipCard);
const decodeLine = Schema.decodeUnknownOption(ClipLine);

/** A card read from a clip as one this paste makes: only what its kind holds. */
const cardRead = (card: typeof ClipCard.Type): BoardCopyCard => {
  const { text, rect, size, color } = card;
  const common = {
    text,
    rect,
    ...(size === undefined ? {} : { size }),
    ...(color === undefined ? {} : { color }),
  };
  if (card.section === true) return { ...common, section: true };
  if (card.kind === undefined && card.shape !== undefined) return { ...common, shape: card.shape };
  if (card.kind === undefined && card.textStyle !== undefined) {
    return { ...common, textStyle: card.textStyle };
  }
  if (card.kind === "link") {
    return {
      ...common,
      kind: "link",
      ...(card.url === undefined ? {} : { url: card.url }),
      ...(card.framed === true ? { framed: true as const } : {}),
      ...(card.image === undefined ? {} : { image: card.image }),
    };
  }
  if (card.kind === "artifact") {
    const slide = card.page === undefined ? card.slide === true : isBoardSlide(card.page);
    return {
      ...common,
      kind: "artifact",
      ...(slide ? { slide: true as const } : {}),
      ...(card.page === undefined ? {} : { page: card.page }),
    };
  }
  return card.kind === "task" ? { ...common, kind: "task" } : common;
};

/**
 * Board cards in a clip, read as untrusted: each card checked against the board's own limits and
 * kept to the kinds a paste makes, everything else in it ignored; lines only between two cards
 * kept. Null when it holds no card.
 */
export function boardClipRead(raw: string, maxLength = BOARD_CLIP_MAX_LENGTH): BoardCopy | null {
  if (raw === "" || raw.length > maxLength) return null;
  let said: unknown;
  try {
    said = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof said !== "object" || said === null) return null;
  const { tinkjam, kind, cards, lines } = { ...said } as Record<string, unknown>;
  if (tinkjam !== 1 || kind !== "board" || !Array.isArray(cards)) return null;
  const places: Array<number | null> = [];
  const kept: Array<BoardCopyCard> = [];
  for (const card of cards.slice(0, BOARD_CLIP_MAX_CARDS)) {
    const read = Option.getOrNull(decodeCard(card));
    const fits =
      read !== null &&
      (read.kind !== "link" || read.url !== undefined) &&
      (read.section !== true || read.kind === undefined);
    places.push(fits ? kept.length : null);
    if (fits) kept.push(cardRead(read));
  }
  if (kept.length === 0) return null;
  const joined = (Array.isArray(lines) ? lines : [])
    .slice(0, ROOM_BOARD_MAX_EDGES)
    .flatMap((line) => {
      const read = Option.getOrNull(decodeLine(line));
      const from = read === null ? null : (places[read.from] ?? null);
      const to = read === null ? null : (places[read.to] ?? null);
      if (read === null || from === null || to === null || from === to) return [];
      return [
        {
          from,
          to,
          ...(read.shape === undefined ? {} : { shape: read.shape }),
          ...(read.label === undefined ? {} : { label: read.label }),
        },
      ];
    });
  return { cards: kept, lines: joined };
}

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");

/** A card's words for another app: its text and address, or a slide's title. */
const wordsOf = (card: BoardCopyCard): string => {
  const title =
    card.text.trim() !== "" || card.page === undefined || !isBoardSlide(card.page)
      ? card.text.trim()
      : boardSlideTitle(card.page) || "Slide";
  return [title, card.url ?? ""].filter((part) => part !== "").join("\n");
};

/**
 * The forms a copy goes on the clipboard in: Tinkjam's own under `BOARD_CLIP_MIME` and marked in
 * `text/html`, beside plain HTML and text for other apps. Too large for the clipboard, only the
 * text goes (`custom` and `html` empty), and the cards paste from this browser's copy.
 */
export function boardClipWrite(copy: BoardCopy): {
  readonly custom: string;
  readonly html: string;
  readonly text: string;
} {
  const words = copy.cards.map(wordsOf).filter((one) => one !== "");
  const text = words.length === 0 ? "Copied from Tinkjam" : words.join("\n\n");
  const custom = JSON.stringify({
    tinkjam: 1,
    kind: "board",
    cards: copy.cards,
    lines: copy.lines,
  });
  if (custom.length > BOARD_CLIP_MAX_LENGTH) return { custom: "", html: "", text };
  const plain = words.map((one) => `<p>${escapeText(one).replace(/\n/g, "<br>")}</p>`).join("");
  return {
    custom,
    html: `<div ${BOARD_CLIP_MARK}="${escapeAttribute(custom)}">${plain}</div>`,
    text,
  };
}

const markedIn = (html: string): string => {
  if (!html.includes(BOARD_CLIP_MARK)) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.querySelector(`[${BOARD_CLIP_MARK}]`)?.getAttribute(BOARD_CLIP_MARK) ?? "";
};

const Kept = Schema.Struct({ text: Schema.String, clip: Schema.String });
type Kept = typeof Kept.Type;

// Per browser, so cards copied on one board paste as cards on another, in any tab, when the
// system clipboard did not take them. What went on the clipboard with them tells a paste of them
// from a paste of something copied since.
const COPIED_STORAGE_KEY = "t3code:room-board-copied:v2";
let copiedHere: Kept | null = null;

/** Keeps `copy` in this browser, and answers the forms to put on the clipboard. */
export function rememberBoardCopy(copy: BoardCopy) {
  const forms = boardClipWrite(copy);
  copiedHere = {
    text: forms.text,
    clip: JSON.stringify({ tinkjam: 1, kind: "board", cards: copy.cards, lines: copy.lines }),
  };
  try {
    setLocalStorageItem(COPIED_STORAGE_KEY, copiedHere, Kept);
  } catch {
    // Blocked or full storage keeps the copy in this tab only, and an older one there goes.
    try {
      removeLocalStorageItem(COPIED_STORAGE_KEY);
    } catch {
      // Nothing more to do.
    }
  }
  return forms;
}

/** What a paste carried, each form empty when it had none. */
export interface BoardPasteData {
  readonly custom: string;
  readonly html: string;
  readonly text: string;
  /** An image file on the clipboard, such as a screenshot or a copied GIF. */
  readonly image?: Blob | null;
}

/**
 * The cards a paste carries: Tinkjam's own on the clipboard, else this browser's copy when the
 * clipboard holds the text that went with it; null when it holds something else.
 */
export function boardClipOf(data: BoardPasteData): BoardCopy | null {
  const raw = data.custom.trim() === "" ? markedIn(data.html) : data.custom;
  const onClipboard = boardClipRead(raw);
  if (onClipboard !== null) return onClipboard;
  let stored: Kept | null = null;
  try {
    stored = getLocalStorageItem(COPIED_STORAGE_KEY, Kept);
  } catch {
    // Unreadable storage leaves what this tab copied.
  }
  const kept = [stored, copiedHere].find(
    (one) => one != null && data.text.trim() !== "" && lines(one.text) === lines(data.text),
  );
  return kept == null ? null : boardClipRead(kept.clip, KEPT_MAX_LENGTH);
}

// Some systems hand pasted text back with other line endings than were copied.
const lines = (text: string) => text.replace(/\r\n?/g, "\n").trimEnd();

/** Puts a copy's forms on a copy or cut event's clipboard. */
export function writeBoardClipEvent(data: DataTransfer, forms: ReturnType<typeof boardClipWrite>) {
  if (forms.custom !== "") {
    data.setData(BOARD_CLIP_MIME, forms.custom);
    data.setData("text/html", forms.html);
  }
  data.setData("text/plain", forms.text);
}

/** What a paste event carried. */
export const boardPasteDataOf = (data: DataTransfer): BoardPasteData => ({
  custom: data.getData(BOARD_CLIP_MIME),
  html: data.getData("text/html"),
  text: data.getData("text/plain"),
  image: pictureFileOf(data),
});

/**
 * The image a paste puts on the board, or null when it is text: a spreadsheet's copied cells come
 * with a picture of them, and those are meant as their words. A lone address is the image's own.
 */
export function boardPastedImage(data: BoardPasteData): Blob | null {
  if (data.image == null) return null;
  const text = data.text.trim();
  return text === "" || /^https?:\/\/\S+$/.test(text) ? data.image : null;
}

/** What the system clipboard holds, when the browser lets us read it; null when it does not. */
export async function readBoardClipboard(): Promise<BoardPasteData | null> {
  try {
    const items = await navigator.clipboard.read();
    let html = "";
    let text = "";
    let image: Blob | null = null;
    for (const item of items) {
      if (item.types.includes("text/html") && html === "") {
        html = await (await item.getType("text/html")).text();
      }
      if (item.types.includes("text/plain") && text === "") {
        text = await (await item.getType("text/plain")).text();
      }
      const type = item.types.find((one) => one.startsWith("image/"));
      if (type !== undefined && image === null) image = await item.getType(type);
    }
    return { custom: "", html, text, image };
  } catch {
    try {
      return { custom: "", html: "", text: await navigator.clipboard.readText() };
    } catch {
      return null;
    }
  }
}
