import {
  ROOM_BOARD_AGENT_ARRANGED_CAP,
  ROOM_BOARD_AGENT_KEPT_MAX_LENGTH,
  ROOM_BOARD_AGENT_MAX_ARRANGED,
  ROOM_BOARD_AGENT_MAX_DELETES,
  ROOM_BOARD_AGENT_TURNS_MAX,
  ROOM_BOARD_AGENT_TURN_MAX_CARDS,
  ROOM_BOARD_MAX_CARD_SIZE,
  ROOM_BOARD_MAX_COORDINATE,
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_MIN_CARD_SIZE,
  ROOM_BOARD_AGENT_PAGES_MAX_LENGTH,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  ROOM_BOARD_ROOM_BOX,
  ROOM_SLIDE_MAX_LENGTH,
  ROOM_ARTIFACT_MAX_LENGTH,
  ROOM_BOARD_THREAD_CARD,
  isRoomSlidePage,
  roomBoardCardRef,
  roomBoardNoteRef,
  type GuestId,
  type RoomBoard,
  type RoomArtifactFrame,
  type RoomBoardAgentAddInput,
  type RoomBoardAgentArrangeInput,
  type RoomBoardAgentArrangeOp,
  type RoomBoardAgentArrangeResult,
  type RoomBoardAgentDeleteSlidesInput,
  type RoomBoardAgentResult,
  type RoomBoardAgentTurn,
  type RoomBoardAgentUndoInput,
  type RoomBoardAgentSlidesInput,
  type RoomBoardAgentUpdateInput,
  type RoomBoardAgentView,
  type RoomBoardAssignee,
  type RoomBoardChange,
  type RoomBoardNote,
  type RoomBoardSize,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";

import {
  BOARD_SECTION_PADDING,
  BOARD_SECTION_TITLE_HEIGHT,
  boardFrameAround,
  boardGrid,
  boardReadingOrder,
  boardSectionColumns,
} from "./boardLayout.ts";
import { ROOM_AGENT_UNDO_NOT_YOURS } from "./guestRoom.ts";
import { plainLine, sanitizeLinkedPrompt } from "./promptLinks.ts";
import {
  ROOM_BOARD_SECTION_SIZE,
  roomArtifactChangeWithinLimits,
  roomArtifactSource,
  roomBoardAfterAgentTurn,
  roomBoardAgentTurnCards,
  roomBoardAgentTurnDeck,
  roomBoardAgentTurnSplit,
  roomBoardNewlyGiven,
  type RoomBoardAgentTurnTear,
  roomBoardNoteOfRef,
  roomBoardNoteSize,
  roomBoxIdOfRef,
  roomBoxesReachedFrom as boxesReachedFrom,
  roomLinesOfDoneTasks,
  roomBoxPerson as personOfBox,
  roomSectionCarried,
  roomSectionCards,
  roomTaskStatus,
  roomWindowBoxId,
} from "./roomBoard.ts";
import {
  ROOM_SLIDE_FIRST,
  boardDeckGapMoves,
  boardDeckMoves,
  boardDeckOf,
  boardDeckOrderMoves,
  boardDeckShrink,
  boardDeckSpot,
  boardDecks,
  boardSectionDeck,
  boardSlideBody,
  boardSlideTitle,
  roomReplySlide,
  roomSlideFurnished,
  roomSlideStamps,
  roomSlidesChangedSince,
  type BoardDeck,
  type BoardDeckMove,
} from "./roomSlides.ts";

export { roomBoardNoteSize } from "./roomBoard.ts";

// The sizes the board draws a card at until someone resizes it.
export const ROOM_BOARD_CARD_SIZE: RoomBoardSize = { w: 320, h: 240 };
export const ROOM_THREAD_CARD_SIZE: RoomBoardSize = { w: 320, h: 420 };
// What one read of the board shows an agent at most, so a big board fits in its context.
export const ROOM_BOARD_AGENT_VIEW_MAX_CARDS = 100;
export const ROOM_BOARD_AGENT_VIEW_MAX_LINES = 150;
// Where the board puts its own thread's card before anyone moves it.
export const ROOM_THREAD_ORIGIN = { x: 80, y: 72 };

/** The room thread's own card's size, as the board draws it until someone resizes it. */
export const roomThreadCardSize = (board: RoomBoard | undefined): RoomBoardSize =>
  board?.sizes?.[ROOM_BOARD_THREAD_CARD] ?? ROOM_THREAD_CARD_SIZE;

/**
 * The board a box's agent works on, kept up to date with what it changed in this call. A board
 * with no room thread (a cloud board) has no card for it.
 */
export interface RoomBoardAgentTarget {
  readonly roomTitle: string;
  readonly boxId: string;
  readonly hasRoomCard: boolean;
  readonly maxCards?: number;
  /** Who a task can be for, by the name the board shows: null for the room's owner. */
  readonly people: ReadonlyArray<{ readonly guestId: GuestId | null; readonly name: string }>;
  /**
   * The person whose rights the agent has, whom "me" names: null for the room's owner, or the
   * guest whose own box it is.
   */
  readonly me: GuestId | null;
  /** The turn the agent is in, which its changes are recorded under so they can be undone. */
  readonly turnId?: string | undefined;
  /** Whether a person has this slide open in the slide editor now, where the host knows. */
  readonly editing?: ((slideId: string) => boolean) | undefined;
  board: RoomBoard;
}

/**
 * How the agent's changes are made: `apply` checks one against the board and makes it, moving
 * `target.board` on, or says why the board did not take it.
 */
export interface RoomBoardAgentOps<E, R> {
  readonly apply: (change: RoomBoardChange) => Effect.Effect<string | undefined, E, R>;
  readonly uuid: Effect.Effect<string, E, R>;
}

// Untraced: the server's RoomBoardAgent traces each call that runs these.

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const GAP = 24;
// Room for a section's title bar above the cards in it.
const SECTION_HEADER = 56;
const MAX_ROWS = 40;

/**
 * One screen of the board, in board pixels: what a 1440×900 laptop shows at 100% zoom under the
 * browser's bars (about 790), the board's header (56) and its toolbar (60). One part of a project
 * fits in it and grows to the right; a new part starts below.
 */
export const ROOM_BOARD_SCREEN_HEIGHT = 680;

/**
 * An artifact card's size for what its page is laid out for. The page shows 1:1 at the card's
 * width less its two 1px borders: a phone's 390, a desktop page's 1024 beside a scrollbar, or a
 * tablet's 768 for one that adapts. Never taller than a screen.
 */
export const ROOM_ARTIFACT_FRAME_SIZES: Readonly<Record<RoomArtifactFrame, RoomBoardSize>> = {
  mobile: { w: 392, h: ROOM_BOARD_SCREEN_HEIGHT },
  web: { w: 1_056, h: ROOM_BOARD_SCREEN_HEIGHT },
  adaptive: { w: 800, h: 600 },
};

/** What a page says it is laid out for: a viewport of a fixed width, when it names one. */
export function roomArtifactFrameOf(page: string): RoomArtifactFrame {
  const viewport = /<meta\b[^>]*\bname\s*=\s*["']?viewport\b[^>]*>/i.exec(page)?.[0] ?? "";
  const width = Number(/\bwidth\s*=\s*(\d+)/i.exec(viewport)?.[1] ?? Number.NaN);
  return width <= 600 ? "mobile" : width >= 1_000 ? "web" : "adaptive";
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

/** The fewest columns from `from` that keep a grid within one screen tall, else one row. */
function screenColumns(from: number, count: number, heightOf: (columns: number) => number) {
  let columns = Math.max(1, Math.min(from, count));
  while (columns < count && heightOf(columns) > ROOM_BOARD_SCREEN_HEIGHT) columns++;
  return columns;
}

/** The first place rightwards from `origin` where a card of `size` keeps a gap from all `taken`. */
function spotRightOf(
  size: RoomBoardSize,
  origin: { readonly x: number; readonly y: number },
  taken: ReadonlyArray<Rect>,
): Rect | undefined {
  const y = Math.round(origin.y);
  let x = Math.round(origin.x);
  // Each step clears at least one card, so it ends after as many steps as there are.
  for (let step = 0; step <= taken.length; step++) {
    const spot: Rect = { x, y, ...size };
    const blocking = taken.filter((rect) => overlaps(spot, rect));
    if (blocking.length === 0) {
      return spot.x + spot.w > ROOM_BOARD_MAX_COORDINATE ? undefined : spot;
    }
    x = Math.round(Math.max(...blocking.map((rect) => rect.x + rect.w)) + GAP);
  }
  return undefined;
}

const noteRect = (note: RoomBoardNote): Rect => ({
  x: note.x,
  y: note.y,
  ...roomBoardNoteSize(note),
});

const isCard = (note: RoomBoardNote) => note.pinnedTo === undefined;
const sectionsOf = (board: RoomBoard) => board.notes.filter((note) => note.section === true);

/** Where the room thread's own card is, as the board draws it. */
const roomCardRect = (board: RoomBoard): Rect => ({
  ...(board.positions[ROOM_BOARD_THREAD_CARD] ?? ROOM_THREAD_ORIGIN),
  ...roomThreadCardSize(board),
});

/** Everything a card must not cover: people's cards, and the cards on the board `among` keeps. */
function obstacles(
  target: RoomBoardAgentTarget,
  among: (note: RoomBoardNote) => boolean = () => true,
): Array<Rect> {
  const board = target.board;
  const people = Object.entries(board.positions).flatMap(([cardId, at]) =>
    cardId === ROOM_BOARD_THREAD_CARD
      ? []
      : [{ ...at, ...(board.sizes?.[cardId] ?? ROOM_BOARD_CARD_SIZE) }],
  );
  return [
    ...(target.hasRoomCard ? [roomCardRect(board)] : []),
    ...people,
    ...board.notes.filter((note) => isCard(note) && among(note)).map(noteRect),
  ];
}

const notSection = (note: RoomBoardNote) => note.section !== true;
const NONE: ReadonlySet<string> = new Set();

/** The box this agent runs in, as the board draws it. */
const boxRect = (target: RoomBoardAgentTarget): Rect => {
  const box = target.board.notes.find((note) => note.id === target.boxId && note.kind === "thread");
  return box === undefined ? roomCardRect(target.board) : noteRect(box);
};

/** The smallest section a card sits in, by its centre. */
function sectionOf(board: RoomBoard, note: RoomBoardNote): RoomBoardNote | undefined {
  if (note.section === true) return undefined;
  const rect = noteRect(note);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return sectionsOf(board)
    .filter((section) => {
      const area = noteRect(section);
      return cx >= area.x && cx <= area.x + area.w && cy >= area.y && cy <= area.y + area.h;
    })
    .sort((left, right) => {
      const a = noteRect(left);
      const b = noteRect(right);
      return a.w * a.h - b.w * b.h;
    })[0];
}

const findSection = (board: RoomBoard, name: string) => {
  const title = name.trim().toLowerCase();
  const sections = sectionsOf(board);
  return (
    sections.find((section) => section.id === name.trim()) ??
    sections.find((section) => section.text.trim().toLowerCase() === title)
  );
};

/** A card's ref on lines, from what an agent calls it. */
const refOf = (id: string) =>
  id === ROOM_BOARD_ROOM_BOX
    ? roomBoardCardRef(ROOM_BOARD_THREAD_CARD)
    : id.startsWith("note:") || id.startsWith("card:")
      ? id
      : roomBoardNoteRef(id);

/** What an agent calls a card on a line. */
const idOfRef = (ref: string) =>
  ref === roomBoardCardRef(ROOM_BOARD_THREAD_CARD)
    ? ROOM_BOARD_ROOM_BOX
    : ref.startsWith("note:")
      ? ref.slice("note:".length)
      : ref;

const cleanText = (text: string) =>
  sanitizeLinkedPrompt(text).text.trim().slice(0, ROOM_BOARD_NOTE_MAX_LENGTH);

/** A free place for a new card right of the agent's box, in line with its top. */
const spotNearBox = (target: RoomBoardAgentTarget, size: RoomBoardSize) => {
  const box = boxRect(target);
  return spotRightOf(size, { x: box.x + box.w + GAP * 2, y: box.y }, obstacles(target));
};

/**
 * Where a new section goes: beside the agent's box while the board has none, else a new screen
 * row under everything on the board, in line with the sections above.
 */
function spotForSection(
  target: RoomBoardAgentTarget,
  size: RoomBoardSize,
  at?: { readonly x: number; readonly y: number },
) {
  if (at !== undefined) return spotRightOf(size, at, obstacles(target));
  const sections = sectionsOf(target.board);
  if (sections.length === 0) return spotNearBox(target, size);
  const taken = obstacles(target);
  const bottom = Math.max(...taken.map((rect) => rect.y + rect.h));
  return spotRightOf(
    size,
    { x: Math.min(...sections.map((section) => section.x)), y: bottom + GAP * 2 },
    taken,
  );
}

const GROUP_COLUMNS = 4;

/** A group's grid: four across, more while it is taller than a screen, each card its own size. */
function groupGrid(sizes: ReadonlyArray<RoomBoardSize>) {
  const items = sizes.map((size, index) => ({
    ref: String(index),
    rect: { x: 0, y: 0, width: size.w, height: size.h },
  }));
  return boardGrid(
    items,
    screenColumns(GROUP_COLUMNS, items.length, (columns) => boardGrid(items, columns).height),
  );
}

/**
 * Free places for a call's cards as one tidy grid, never taller than a screen: next to the tasks
 * already on the board that sit in no section when it adds tasks, else next to the agent's box,
 * right of whatever is there. Undefined when no room is left for the whole grid.
 */
function spotsForGroup(
  target: RoomBoardAgentTarget,
  sizes: ReadonlyArray<RoomBoardSize>,
  nearTasks: boolean,
  at?: { readonly x: number; readonly y: number },
): ReadonlyArray<Rect> | undefined {
  if (sizes.length === 0) return [];
  const grid = groupGrid(sizes);
  const tasks =
    nearTasks && at === undefined
      ? target.board.notes.filter(
          (note) =>
            note.kind === "task" && isCard(note) && sectionOf(target.board, note) === undefined,
        )
      : [];
  const box = boxRect(target);
  const origin =
    at !== undefined
      ? at
      : tasks.length === 0
        ? { x: box.x + box.w + GAP * 2, y: box.y }
        : {
            x: Math.min(...tasks.map((note) => note.x)),
            y: Math.min(...tasks.map((note) => note.y)),
          };
  // A place someone pointed at may be inside a section: the cards land in it, beside its cards.
  const taken = at === undefined ? obstacles(target) : obstacles(target, notSection);
  const start = spotRightOf({ w: grid.width, h: grid.height }, origin, taken);
  if (start === undefined) return undefined;
  const places = grid.at(start);
  return sizes.map((size, index) => ({
    x: places[index]?.x ?? start.x,
    y: places[index]?.y ?? start.y,
    ...size,
  }));
}

/** Who a board tool names: "me" for the agent's own person, or someone by the name the board shows. */
function assigneeNamed(
  target: RoomBoardAgentTarget,
  name: string,
): Result.Result<RoomBoardAssignee, string> {
  const of = (guestId: GuestId | null): RoomBoardAssignee => (guestId === null ? {} : { guestId });
  const wanted = name.trim().toLowerCase();
  if (wanted === "me") return Result.succeed(of(target.me));
  const found = target.people.filter((person) => person.name.trim().toLowerCase() === wanted);
  if (found.length === 1 && found[0] !== undefined) return Result.succeed(of(found[0].guestId));
  return Result.fail(
    found.length === 0
      ? `Nobody called "${name}" is on this board. Its people: ${target.people.map((person) => person.name).join(", ")}. Leave the task unassigned, or ask your user who it is for.`
      : `More than one person on this board is called "${name}". Leave the task unassigned and say so.`,
  );
}

/**
 * The name of someone else whose agent's box is among `boxIds`. An agent never writes into another
 * person's agent's context: only that person, pressing Send, puts anything there.
 */
function someoneElsesBox(
  target: RoomBoardAgentTarget,
  boxIds: Iterable<string | undefined>,
): string | undefined {
  for (const boxId of boxIds) {
    if (boxId === undefined || boxId === target.boxId) continue;
    const person = personOfBox(target.board, boxId);
    if (person === target.me) continue;
    return target.people.find((candidate) => candidate.guestId === person)?.name ?? "someone else";
  }
  return undefined;
}

/** A section the agent may put cards in: never one whose lines take them to another's agent. */
function sectionForCards(
  target: RoomBoardAgentTarget,
  sectionId: string,
): Result.Result<string, string> {
  const elsewhere = someoneElsesBox(
    target,
    boxesReachedFrom(target.board, roomBoardNoteRef(sectionId)),
  );
  return elsewhere === undefined
    ? Result.succeed(sectionId)
    : Result.fail(
        `Cards in this section go to ${elsewhere}'s agent with their next message. Only ${elsewhere} attaches cards to their agent: tell your user instead.`,
      );
}

/**
 * A free place in a section: inside it, else where it grows wider to the right within a screen's
 * height, else taller. It never grows over another card.
 */
const spotInSection = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  sectionId: string,
  size: RoomBoardSize,
) {
  const section = target.board.notes.find((note) => note.id === sectionId);
  if (section === undefined) return Result.fail("This section is no longer on the board.");
  const area = noteRect(section);
  const taken = obstacles(target, notSection);
  const step = { w: size.w + GAP, h: size.h + GAP };
  const across = Math.floor((area.w - GAP) / step.w);
  const rowsInside = Math.floor((area.h - SECTION_HEADER) / step.h);
  const rowsInScreen = Math.max(
    1,
    rowsInside,
    Math.floor((ROOM_BOARD_SCREEN_HEIGHT - SECTION_HEADER) / step.h),
  );
  const spotAt = (column: number, row: number): Rect => ({
    x: area.x + GAP + column * step.w,
    y: area.y + SECTION_HEADER + row * step.h,
    ...size,
  });
  const places = function* () {
    for (let row = 0; row < rowsInside; row++) {
      for (let column = 0; column < across; column++) yield spotAt(column, row);
    }
    for (let column = across; column < across + MAX_ROWS; column++) {
      for (let row = 0; row < rowsInScreen; row++) yield spotAt(column, row);
    }
    for (let row = Math.max(0, rowsInside); row < MAX_ROWS; row++) {
      for (let column = 0; column < Math.max(1, across); column++) yield spotAt(column, row);
    }
  };
  for (const spot of places()) {
    if (taken.some((rect) => overlaps(spot, rect))) continue;
    const grown = {
      w: Math.ceil(Math.max(area.w, spot.x + spot.w + GAP - area.x)),
      h: Math.ceil(Math.max(area.h, spot.y + spot.h + GAP - area.y)),
    };
    if (grown.w === area.w && grown.h === area.h) return Result.succeed(spot);
    if (
      grown.w > ROOM_BOARD_MAX_SECTION_SIZE ||
      grown.h > ROOM_BOARD_MAX_SECTION_SIZE ||
      growthCovers(target, section, { x: area.x, y: area.y, ...grown }, NONE)
    ) {
      continue;
    }
    const refused = yield* ops.apply({
      type: "note.put",
      noteId: section.id,
      existing: true,
      text: section.text,
      x: section.x,
      y: section.y,
      size: grown,
    });
    return refused === undefined ? Result.succeed(spot) : Result.fail(refused);
  }
  return Result.fail(`Section "${section.text}" is full. Put the rest in a new section.`);
});

/**
 * The section a name gives, made where a new section goes when no section has it: big enough for
 * cards of `holding` as a group, or as a new section is.
 */
const sectionFor = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  name: string,
  made: Array<{ readonly id: string; readonly title: string }>,
  holding: ReadonlyArray<RoomBoardSize> = [],
  at?: { readonly x: number; readonly y: number },
) {
  const found = findSection(target.board, name);
  if (found !== undefined) return Result.succeed(found.id);
  const title = cleanText(name);
  if (title === "") return Result.fail("A section needs a title.");
  const grid = holding.length === 0 ? undefined : groupGrid(holding);
  const size = {
    w: Math.max(ROOM_BOARD_SECTION_SIZE.w, (grid?.width ?? 0) + GAP * 2),
    h: Math.max(ROOM_BOARD_SECTION_SIZE.h, SECTION_HEADER + (grid?.height ?? 0) + GAP),
  };
  const spot = spotForSection(target, size, at);
  if (spot === undefined) return Result.fail("There is no free space for a new section.");
  const id = yield* ops.uuid;
  const refused = yield* ops.apply({
    type: "note.put",
    noteId: id,
    text: title,
    x: spot.x,
    y: spot.y,
    section: true,
    ...(sameSize(size, ROOM_BOARD_SECTION_SIZE) ? {} : { size }),
  });
  if (refused !== undefined) return Result.fail(refused);
  made.push({ id, title });
  return Result.succeed(id);
});

/**
 * The board as a box's agent reads it: a bounded set of cards, their authors and sections,
 * and the lines between them.
 */
export function roomBoardAgentView(
  target: RoomBoardAgentTarget,
  nameOf: (guestId: GuestId | undefined) => string | undefined,
  slides?: ReadonlyArray<string>,
): RoomBoardAgentView {
  const person = (guestId: RoomBoardNote["guestId"]) =>
    nameOf(guestId) ?? (guestId === undefined ? "the owner" : "a guest");
  const by = (note: RoomBoardNote) =>
    note.agent === undefined
      ? person(note.guestId)
      : note.agent.boxId === target.boxId
        ? "you"
        : `${person(note.guestId)}'s agent`;
  const board = target.board;
  const yours = refOf(target.boxId);
  // A section's line attaches every card and comment thread in it.
  const attached = new Set(
    (board.edges ?? [])
      .flatMap((edge) => (edge.from === yours ? [edge.to] : edge.to === yours ? [edge.from] : []))
      .flatMap((ref) => {
        const section = roomBoardNoteOfRef(board, ref);
        return section?.section === true
          ? [ref, ...roomSectionCarried(board, section).map((card) => roomBoardNoteRef(card.id))]
          : [ref];
      }),
  );
  // On a big board, what this box is most likely to work on stays: itself, what is attached to
  // it, sections and open tasks, then the rest, each in board order.
  const rank = (note: RoomBoardNote) => {
    const ref = roomBoardNoteRef(note.id);
    if (ref === yours || attached.has(ref)) return 0;
    if (note.section === true) return 1;
    if (note.kind === "task") return roomTaskStatus(note) === "done" ? 3 : 2;
    return 4;
  };
  // A comment on a spot of a slide reaches an agent only in a prompt someone sends with it.
  const all = board.notes.filter((note) => isCard(note) && note.anchor === undefined);
  const kept = new Set(
    all
      .map((note, index) => ({ note, index }))
      .sort((left, right) => rank(left.note) - rank(right.note) || left.index - right.index)
      .slice(0, ROOM_BOARD_AGENT_VIEW_MAX_CARDS - (target.hasRoomCard ? 1 : 0))
      .map(({ note }) => note),
  );
  const cards = all.filter((note) => kept.has(note));
  const shown = new Set([
    ...(target.hasRoomCard ? [roomBoardCardRef(ROOM_BOARD_THREAD_CARD)] : []),
    ...cards.map((note) => roomBoardNoteRef(note.id)),
  ]);
  const lines = (board.edges ?? []).filter((edge) => shown.has(edge.from) && shown.has(edge.to));
  const assigneeName = (note: RoomBoardNote) =>
    note.assignee === undefined ? {} : { assignee: person(note.assignee.guestId) };
  const room = roomCardRect(board);
  const omitted = {
    cards: all.length - cards.length,
    lines: Math.max(0, lines.length - ROOM_BOARD_AGENT_VIEW_MAX_LINES),
  };
  const turns = board.agentTurns ?? [];
  const isBox = (id: string) =>
    board.notes.some((note) => note.id === id && note.kind === "thread");
  const work = turns.flatMap((turn, index) =>
    isMine(target, turn)
      ? [
          {
            turn: turn.id,
            at: turn.at,
            did: turnSummary(turn),
            cards: roomBoardAgentTurnCards(turn)
              .filter((id) => !isBox(id))
              .slice(0, ROOM_BOARD_AGENT_VIEW_MAX_CARDS),
            // The board keeps the last turns of every agent on it together.
            keptFor: ROOM_BOARD_AGENT_TURNS_MAX - turns.length + index,
            ...(turn.undone === true ? { undone: true as const } : {}),
            ...(turn.id === target.turnId ? { now: true as const } : {}),
          },
        ]
      : [],
  );
  const decks = boardDecks(board).flatMap((deck) =>
    deck.sectionId === undefined
      ? []
      : [{ id: deck.sectionId, title: deck.title, slides: deck.slides.map((slide) => slide.id) }],
  );
  return {
    you: target.boxId,
    cards: [
      ...(target.hasRoomCard
        ? [
            {
              id: ROOM_BOARD_ROOM_BOX,
              kind: "thread" as const,
              text: target.roomTitle.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH),
              by: person(undefined),
              x: Math.round(room.x),
              y: Math.round(room.y),
              w: Math.round(room.w),
              h: Math.round(room.h),
            },
          ]
        : []),
      ...cards.map((note) => {
        const section = sectionOf(board, note);
        const size = roomBoardNoteSize(note);
        const slide = boardSlideBody(board, note);
        // An image's bytes and address stay off the board's read: only someone's Send carries it.
        const image = note.kind === "link" ? note.image : undefined;
        return {
          id: note.id,
          kind:
            note.section === true
              ? ("section" as const)
              : image !== undefined
                ? "image"
                : note.shape !== undefined
                  ? `${note.shape} shape`
                  : note.textStyle !== undefined
                    ? "text"
                    : (note.kind ?? "note"),
          text:
            image !== undefined && note.text.trim() === ""
              ? `An image, ${image.w} by ${image.h} pixels`
              : slide === undefined || note.text.trim() !== ""
                ? note.text
                : boardSlideTitle(slide).slice(0, ROOM_BOARD_NOTE_MAX_LENGTH),
          by: by(note),
          ...(note.kind === "task"
            ? {
                done: note.done === true,
                status: roomTaskStatus(note),
                ...(note.priority === undefined ? {} : { priority: note.priority }),
                ...(note.due === undefined ? {} : { due: note.due }),
                ...assigneeName(note),
              }
            : {}),
          ...(section === undefined ? {} : { section: section.id }),
          x: Math.round(note.x),
          y: Math.round(note.y),
          w: Math.round(size.w),
          h: Math.round(size.h),
          ...(note.textStyle?.color !== undefined
            ? { color: note.textStyle.color }
            : note.color === undefined || note.textStyle !== undefined
              ? {}
              : { color: note.color }),
          ...(note.kind === "link" && image === undefined && note.url !== undefined
            ? { url: note.url }
            : {}),
          ...(slide === undefined ? {} : { slide: true as const }),
          ...(note.locked === true ? { locked: true as const } : {}),
        };
      }),
    ],
    ...(decks.length === 0 ? {} : { decks }),
    ...(slides === undefined || slides.length === 0 ? {} : roomBoardAgentPages(board, slides)),
    lines: lines.slice(0, ROOM_BOARD_AGENT_VIEW_MAX_LINES).map((edge) => {
      // Labels stored before the board cleaned them may still hide characters.
      const label = plainLine(edge.label ?? "");
      return {
        from: idOfRef(edge.from),
        to: idOfRef(edge.to),
        ...(label === "" ? {} : { label }),
      };
    }),
    attachedToYou: [...attached].filter((ref) => shown.has(ref)).map(idOfRef),
    people: target.people.map((candidate) => ({
      name: candidate.name,
      ...(candidate.guestId === target.me ? { me: true } : {}),
    })),
    ...(omitted.cards === 0 && omitted.lines === 0 ? {} : { omitted }),
    ...(work.length === 0 ? {} : { yourWork: work }),
  };
}

/** Whether a turn on the board is this agent's own: its box's, for its own person. */
const isMine = (target: RoomBoardAgentTarget, turn: RoomBoardAgentTurn) =>
  turn.boxId === target.boxId && (turn.guestId ?? null) === target.me;

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** What one turn did, in a line an agent reads. */
function turnSummary(turn: RoomBoardAgentTurn): string {
  const added = turn.cards.filter((step) => step.before === undefined).length;
  const parts = [
    added === 0 ? "" : `added ${counted(added, "card", "cards")}`,
    turn.cards.length === added
      ? ""
      : `changed or moved ${counted(turn.cards.length - added, "card", "cards")}`,
    turn.pages === undefined ? "" : `rewrote ${counted(turn.pages.length, "page", "pages")}`,
    turn.removed === undefined ? "" : `deleted ${counted(turn.removed.length, "slide", "slides")}`,
    turn.edges === undefined ? "" : `drew ${counted(turn.edges.length, "line", "lines")}`,
    turn.unlinked === undefined ? "" : `removed ${counted(turn.unlinked.length, "line", "lines")}`,
  ].filter((part) => part !== "");
  return parts.length === 0 ? "nothing left to undo" : parts.join(", ");
}

/** An artifact's page as an agent wrote it, checked as the board checks one, or why not. */
function artifactPage(page: string): Result.Result<string, string> {
  // Characters nobody can see have no place in text the whole room reads.
  const body = sanitizeLinkedPrompt(page).text.trim();
  if (body === "") return Result.fail("Write the artifact's page first.");
  if (isRoomSlidePage(body))
    return Result.fail("This is a slide: write slides with t3_board_slides.");
  if (body.length > ROOM_ARTIFACT_MAX_LENGTH) {
    return Result.fail(
      `This page is longer than an artifact holds (${ROOM_ARTIFACT_MAX_LENGTH.toLocaleString("en-US")} characters). Make it shorter.`,
    );
  }
  return Result.succeed(body);
}

/**
 * Rewrites an artifact's page from the version the agent read; an empty artifact a person drew
 * needs no version. Never a slide, nor one that goes to another person's agent.
 */
const rewriteArtifact = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  note: RoomBoardNote | undefined,
  page: string,
  version: string | undefined,
) {
  const board = target.board;
  const source = note?.kind === "artifact" ? roomArtifactSource(board, note.id) : undefined;
  if (note === undefined || source === undefined) {
    return "Only an artifact's page can be written. Read the board for the ids.";
  }
  const body = source.artifact?.body;
  if (body !== undefined && isRoomSlidePage(body)) {
    return "This is a slide: rewrite it with t3_board_slides.";
  }
  if (body !== undefined) {
    const read = SLIDE_VERSION.exec(version ?? "");
    if (read === null) {
      return "Read this artifact with t3_board_read `slides` first, and pass the `version` it gave with its page.";
    }
    if (
      roomSlidesChangedSince(board, [{ id: note.id, n: Number(read[1]), h: read[2] ?? "" }])
        .length > 0
    ) {
      return "Someone changed this artifact since you read it. Read it again and make your change to the page as it is now.";
    }
  }
  const elsewhere = someoneElsesBox(target, [
    ...boxesReachedFrom(board, roomBoardNoteRef(note.id)),
    ...boxesReachedFrom(board, roomBoardNoteRef(source.id)),
  ]);
  if (elsewhere !== undefined) {
    return `This artifact goes to ${elsewhere}'s agent with their next message, so only a person changes it. Tell your user instead.`;
  }
  const checked = artifactPage(page);
  if (Result.isFailure(checked)) return checked.failure;
  return yield* ops.apply({ type: "artifact.write", noteId: note.id, body: checked.success });
});

/**
 * Sizes an artifact's card for what its page is laid out for, where it is when that covers no
 * other card, else the first free place to its right.
 */
const reframe = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  id: string,
  frame: RoomArtifactFrame,
) {
  const note = target.board.notes.find((candidate) => candidate.id === id);
  if (note?.kind !== "artifact" || boardSlideBody(target.board, note) !== undefined) {
    return "Only an artifact that is no slide has a frame.";
  }
  const size = ROOM_ARTIFACT_FRAME_SIZES[frame];
  if (sameSize(roomBoardNoteSize(note), size)) return undefined;
  const home = sectionOf(target.board, note);
  const spot = spotRightOf(
    size,
    note,
    obstacles(target, (other) => other.id !== note.id && other.id !== home?.id),
  );
  if (spot === undefined) return "There is no free space for this card at that size.";
  // A card in a section stays in it: the section grows right and down to hold it.
  const area = home === undefined ? spot : noteRect(home);
  const grown = {
    w: Math.ceil(Math.max(area.w, spot.x + spot.w + GAP - area.x)),
    h: Math.ceil(Math.max(area.h, spot.y + spot.h + GAP - area.y)),
  };
  const grows = home !== undefined && !sameSize(grown, area);
  if (grows) {
    if (grown.w > ROOM_BOARD_MAX_SECTION_SIZE || grown.h > ROOM_BOARD_MAX_SECTION_SIZE) {
      return TOO_BIG_FOR_SECTION;
    }
    if (growthCovers(target, home, { x: home.x, y: home.y, ...grown }, new Set([note.id]))) {
      return growsOverCards(home);
    }
  }
  const refused = yield* ops.apply({
    type: "note.put",
    noteId: note.id,
    existing: true,
    text: note.text,
    x: spot.x,
    y: spot.y,
    size,
  });
  if (refused !== undefined || !grows) return refused;
  return yield* ops.apply({
    type: "note.put",
    noteId: home.id,
    existing: true,
    text: home.text,
    x: home.x,
    y: home.y,
    size: grown,
  });
});

/** The size an add gives a card: an artifact's by its page's frame, else a task's or a note's. */
const addedSize = (card: RoomBoardAgentAddInput["cards"][number]): RoomBoardSize =>
  card.page !== undefined
    ? ROOM_ARTIFACT_FRAME_SIZES[card.frame ?? roomArtifactFrameOf(card.page)]
    : roomBoardNoteSize(
        card.task === true ||
          card.status !== undefined ||
          card.priority !== undefined ||
          card.due !== undefined ||
          card.assignee !== undefined
          ? { kind: "task" }
          : {},
      );

/**
 * Adds cards as one group next to the agent's box or the board's tasks, or in a section it names,
 * which is made when missing. Assigning a task only names who it is for: it starts nothing.
 * With `at`, the group, or the section it makes, takes the first free place rightwards from there.
 */
export const roomBoardAgentAdd = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  input: RoomBoardAgentAddInput,
  at?: { readonly x: number; readonly y: number },
) {
  const done: Array<string> = [];
  const refused: Array<{ readonly card: string; readonly reason: string }> = [];
  const made: Array<{ readonly id: string; readonly title: string }> = [];
  const found =
    input.section === undefined
      ? undefined
      : yield* sectionFor(target, ops, input.section, made, input.cards.map(addedSize), at);
  const section =
    found === undefined || Result.isFailure(found) ? found : sectionForCards(target, found.success);
  if (section !== undefined && Result.isFailure(section)) {
    refused.push({ card: input.section ?? "", reason: section.failure });
  }
  // Checked before any is placed, so the ones the board takes sit together.
  const valid = input.cards.flatMap((card) => {
    const text = cleanText(card.text);
    if (text === "") {
      refused.push({ card: card.text, reason: "A card needs some text." });
      return [];
    }
    const assignee = card.assignee === undefined ? undefined : assigneeNamed(target, card.assignee);
    if (assignee !== undefined && Result.isFailure(assignee)) {
      refused.push({ card: text, reason: assignee.failure });
      return [];
    }
    const task =
      card.task === true ||
      card.status !== undefined ||
      card.priority !== undefined ||
      card.due !== undefined ||
      card.assignee !== undefined;
    const page = card.page === undefined ? undefined : artifactPage(card.page);
    if (page !== undefined && Result.isFailure(page)) {
      refused.push({ card: text, reason: page.failure });
      return [];
    }
    if (page !== undefined && task) {
      refused.push({ card: text, reason: "A card with a page is an artifact, not a task." });
      return [];
    }
    const size = addedSize(card);
    return [{ card, text, task, size, assignee: assignee?.success, page: page?.success }];
  });
  // The cards go next to the box, or the tasks there, when they have no section.
  const group =
    section === undefined || Result.isFailure(section)
      ? spotsForGroup(
          target,
          valid.map((card) => card.size),
          valid.some((card) => card.task),
          at,
        )
      : undefined;
  const placed: Array<{ readonly id: string; readonly x: number; readonly y: number }> = [];
  for (const [index, { card, text, task, size, assignee, page }] of valid.entries()) {
    const grouped = group?.[index];
    const spot =
      section !== undefined && Result.isSuccess(section)
        ? yield* spotInSection(target, ops, section.success, size)
        : Result.fromNullishOr(
            grouped ?? spotNearBox(target, size),
            () => "There is no free space near this thread's box.",
          );
    if (Result.isFailure(spot)) {
      refused.push({ card: text, reason: spot.failure });
      continue;
    }
    const id = yield* ops.uuid;
    if (page !== undefined) {
      const at = { x: spot.success.x, y: spot.success.y };
      // Checked whole first, so a page the board has no room for leaves no empty card behind.
      const fits = roomArtifactChangeWithinLimits(
        target.board,
        {
          ...target.board,
          notes: [
            ...target.board.notes,
            {
              id,
              text,
              ...at,
              kind: "artifact",
              size,
              artifact: { body: page, turnId: "check", updatedAt: "" },
            },
          ],
        },
        id,
        target.maxCards,
      );
      const no = Result.isFailure(fits)
        ? fits.failure
        : ((yield* ops.apply({
            type: "note.put",
            noteId: id,
            text,
            ...at,
            kind: "artifact",
            size,
          })) ?? (yield* ops.apply({ type: "artifact.write", noteId: id, body: page })));
      if (no === undefined) {
        done.push(id);
        placed.push({ id, ...at });
      } else refused.push({ card: text, reason: no });
      continue;
    }
    const reason = yield* ops.apply({
      type: "note.put",
      noteId: id,
      text,
      x: spot.success.x,
      y: spot.success.y,
      ...(task ? { kind: "task" as const } : {}),
      ...(card.status === undefined ? {} : { status: card.status }),
      ...(card.priority === undefined ? {} : { priority: card.priority }),
      ...(card.due === undefined ? {} : { due: card.due }),
      ...(assignee === undefined ? {} : { assignee }),
    });
    if (reason === undefined) {
      done.push(id);
      placed.push({ id, x: spot.success.x, y: spot.success.y });
    } else refused.push({ card: text, reason });
  }
  for (const section of made) {
    const note = target.board.notes.find((candidate) => candidate.id === section.id);
    if (note !== undefined) placed.push({ id: note.id, x: note.x, y: note.y });
  }
  const result: RoomBoardAgentResult = {
    done,
    ...(made.length === 0 ? {} : { sections: made }),
    refused,
    ...(at === undefined ? {} : { placed }),
  };
  return result;
});

/**
 * Edits, plans, moves into a section, and draws or removes lines from, cards the agent names by id.
 * It never changes what goes to another person's agent: no line drawn toward their box or removed
 * from it, no edit of a card on one.
 */
export const roomBoardAgentUpdate = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  input: RoomBoardAgentUpdateInput,
) {
  const done: Array<string> = [];
  const refused: Array<{ readonly card: string; readonly reason: string }> = [];
  const made: Array<{ readonly id: string; readonly title: string }> = [];
  for (const change of input.changes) {
    const refuse = (reason: string) => refused.push({ card: change.id, reason });
    const note = target.board.notes.find((candidate) => candidate.id === change.id);
    const room = target.hasRoomCard && change.id === ROOM_BOARD_ROOM_BOX;
    if ((note === undefined || !isCard(note)) && !room) {
      refuse("No card with this id is on the board. Read the board for the ids.");
      continue;
    }
    if (change.page !== undefined) {
      const no = yield* rewriteArtifact(target, ops, note, change.page, change.version);
      if (no !== undefined) {
        refuse(no);
        continue;
      }
    }
    const plans =
      change.status !== undefined ||
      change.priority !== undefined ||
      change.due !== undefined ||
      change.assignee !== undefined;
    const edits =
      change.text !== undefined ||
      change.done !== undefined ||
      change.section !== undefined ||
      plans;
    if (edits) {
      if (note === undefined) {
        refuse("The room thread's card can only have lines drawn from it.");
        continue;
      }
      const editable =
        note.section !== true &&
        (note.kind === undefined || note.kind === "task" || note.kind === "artifact");
      if (change.text !== undefined && !editable) {
        refuse("Only a note's, a task's or an artifact's text can be changed.");
        continue;
      }
      if (change.done !== undefined && note.kind !== "task") {
        refuse("Only a task can be ticked.");
        continue;
      }
      if (plans && note.kind !== "task") {
        refuse("Only a task has a status, priority, due date or assignee.");
        continue;
      }
      const assignee =
        change.assignee === undefined || change.assignee === null
          ? Result.succeed(change.assignee)
          : assigneeNamed(target, change.assignee);
      if (Result.isFailure(assignee)) {
        refuse(assignee.failure);
        continue;
      }
      const elsewhere =
        change.text !== undefined && cleanText(change.text) !== note.text
          ? someoneElsesBox(target, boxesReachedFrom(target.board, roomBoardNoteRef(note.id)))
          : undefined;
      if (elsewhere !== undefined) {
        refuse(
          `This card goes to ${elsewhere}'s agent with their next message, so only a person changes what it says. Tell your user instead.`,
        );
        continue;
      }
      if (change.section !== undefined && (note.section === true || note.kind === "comment")) {
        refuse("Only a card can go in a section.");
        continue;
      }
      const text = change.text === undefined ? note.text : cleanText(change.text);
      if (text === "") {
        refuse("A card needs some text.");
        continue;
      }
      let at = { x: note.x, y: note.y };
      if (change.section !== undefined) {
        const section = yield* sectionFor(target, ops, change.section, made, [
          roomBoardNoteSize(note),
        ]);
        if (Result.isFailure(section)) {
          refuse(section.failure);
          continue;
        }
        if (sectionOf(target.board, note)?.id !== section.success) {
          const open = sectionForCards(target, section.success);
          if (Result.isFailure(open)) {
            refuse(open.failure);
            continue;
          }
          const spot = yield* spotInSection(target, ops, section.success, roomBoardNoteSize(note));
          if (Result.isFailure(spot)) {
            refuse(spot.failure);
            continue;
          }
          at = { x: spot.success.x, y: spot.success.y };
        }
      }
      const reason = yield* ops.apply({
        type: "note.put",
        noteId: note.id,
        existing: true,
        text,
        ...at,
        ...(change.done === undefined ? {} : { done: change.done }),
        ...(change.status === undefined ? {} : { status: change.status }),
        ...(change.priority === undefined ? {} : { priority: change.priority }),
        ...(change.due === undefined ? {} : { due: change.due }),
        ...(assignee.success === undefined ? {} : { assignee: assignee.success }),
      });
      if (reason !== undefined) {
        refuse(reason);
        continue;
      }
      // A task it ticks leaves its own person's boxes, as one a person ticks does. A line into
      // another person's agent is that person's to take away.
      const ticked =
        note.done !== true && (change.done === true || change.status === "done")
          ? roomLinesOfDoneTasks(target.board, [note.id])
          : [];
      for (const edge of ticked) {
        if (someoneElsesBox(target, [roomBoxIdOfRef(target.board, edge.to)]) !== undefined) {
          continue;
        }
        yield* ops.apply({ type: "edge.remove", edgeId: edge.id });
      }
    }
    if (change.frame !== undefined) {
      const no = yield* reframe(target, ops, change.id, change.frame);
      if (no !== undefined) {
        refuse(no);
        continue;
      }
    }
    if (change.lineLabel !== undefined && change.lineTo === undefined) {
      refuse("`lineLabel` labels the line `lineTo` draws: send both.");
      continue;
    }
    if (change.lineTo !== undefined) {
      const from = refOf(change.id);
      const to = refOf(change.lineTo);
      const elsewhere = someoneElsesBox(target, [
        roomBoxIdOfRef(target.board, from),
        roomBoxIdOfRef(target.board, to),
        ...boxesReachedFrom(target.board, to),
      ]);
      if (elsewhere !== undefined) {
        refuse(
          `This line would send the card to ${elsewhere}'s agent. Only ${elsewhere} attaches cards to their agent: tell your user instead.`,
        );
        continue;
      }
      const label = change.lineLabel?.trim();
      // A line already drawn between them takes the label; drawing it again changes nothing.
      const drawn = (target.board.edges ?? []).find((edge) => edge.from === from && edge.to === to);
      const reason =
        drawn !== undefined && label !== undefined
          ? yield* ops.apply({ type: "edge.label", edgeId: drawn.id, label })
          : yield* ops.apply({
              type: "edge.put",
              edgeId: yield* ops.uuid,
              from,
              to,
              ...(label === undefined || label === "" ? {} : { label }),
            });
      if (reason !== undefined) {
        refuse(reason);
        continue;
      }
    }
    if (change.removeLineTo !== undefined) {
      const one = refOf(change.id);
      const other = refOf(change.removeLineTo);
      const lines = (target.board.edges ?? []).filter(
        (edge) =>
          (edge.from === one && edge.to === other) || (edge.from === other && edge.to === one),
      );
      if (lines.length === 0) {
        refuse("No line joins these two cards. Read the board for its lines.");
        continue;
      }
      // What another person's agent is given is that person's to take away, as it is to attach.
      const elsewhere = lines
        .map((edge) =>
          someoneElsesBox(target, [
            roomBoxIdOfRef(target.board, edge.from),
            roomBoxIdOfRef(target.board, edge.to),
            ...boxesReachedFrom(target.board, edge.to),
          ]),
        )
        .find((name) => name !== undefined);
      if (elsewhere !== undefined) {
        refuse(
          `This line goes to ${elsewhere}'s agent. Only ${elsewhere} removes it: tell your user instead.`,
        );
        continue;
      }
      let failed: string | undefined;
      for (const edge of lines) {
        failed ??= yield* ops.apply({ type: "edge.remove", edgeId: edge.id });
      }
      if (failed !== undefined) {
        refuse(failed);
        continue;
      }
    }
    done.push(change.id);
  }
  const result: RoomBoardAgentResult = {
    done,
    ...(made.length === 0 ? {} : { sections: made }),
    refused,
  };
  return result;
});

interface Placement {
  readonly x: number;
  readonly y: number;
  readonly size?: RoomBoardSize;
}
type ArrangeOp<Do extends RoomBoardAgentArrangeOp["do"]> = Extract<
  RoomBoardAgentArrangeOp,
  { readonly do: Do }
>;

const NO_CARD = "No card with this id is on the board. Read the board for the ids.";

/** A card an arrange op names: never the room thread's own card, which is not a note. */
function cardNamed(target: RoomBoardAgentTarget, id: string): Result.Result<RoomBoardNote, string> {
  const note = target.board.notes.find((candidate) => candidate.id === id);
  if (note !== undefined && isCard(note)) return Result.succeed(note);
  return Result.fail(
    target.hasRoomCard && id === ROOM_BOARD_ROOM_BOX
      ? "The room thread's own card stays where people put it."
      : NO_CARD,
  );
}

/** Whose thread box or code window this is, when it is not this agent's person's. */
function othersCard(target: RoomBoardAgentTarget, note: RoomBoardNote): string | undefined {
  if (note.kind === "thread") {
    const whose = someoneElsesBox(target, [note.id]);
    return whose === undefined
      ? undefined
      : `This is ${whose}'s agent's box. Only people move, resize or rename it.`;
  }
  if (note.kind !== "code") return undefined;
  const boxId = roomWindowBoxId(target.board, note.id);
  const adder = note.guestId ?? null;
  const whose =
    boxId !== undefined
      ? someoneElsesBox(target, [boxId])
      : adder === target.me
        ? undefined
        : (target.people.find((person) => person.guestId === adder)?.name ?? "someone else");
  return whose === undefined
    ? undefined
    : `This is ${whose}'s code window. Only people move, resize or rename it.`;
}

/** Whose agent a section's cards go to, when it is someone else's. */
const sectionGoesTo = (target: RoomBoardAgentTarget, section: RoomBoardNote) =>
  someoneElsesBox(target, boxesReachedFrom(target.board, roomBoardNoteRef(section.id)));

const sectionHeld = (section: RoomBoardNote, whose: string) =>
  `Cards in section "${section.text}" go to ${whose}'s agent with their next message, so only people arrange it or put cards in it. Tell your user instead.`;

/** Why the board would not take these places: someone else's card, or a card into their section. */
function arrangeRefusal(
  target: RoomBoardAgentTarget,
  placements: ReadonlyMap<string, Placement>,
): string | undefined {
  const board = target.board;
  for (const [id, at] of placements) {
    const note = board.notes.find((candidate) => candidate.id === id);
    if (note === undefined) return NO_CARD;
    const held = othersCard(target, note);
    if (held !== undefined) return held;
    const whose = note.section === true ? sectionGoesTo(target, note) : undefined;
    if (whose !== undefined) return sectionHeld(note, whose);
    if (Math.abs(at.x) > ROOM_BOARD_MAX_COORDINATE || Math.abs(at.y) > ROOM_BOARD_MAX_COORDINATE) {
      return "That place is off the board.";
    }
  }
  const after = {
    notes: board.notes.map((note) => {
      const at = placements.get(note.id);
      return at === undefined
        ? note
        : { ...note, x: at.x, y: at.y, ...(at.size === undefined ? {} : { size: at.size }) };
    }),
  };
  for (const section of sectionsOf(board)) {
    const whose = sectionGoesTo(target, section);
    if (whose === undefined) continue;
    const before = new Set(roomSectionCards(board, section).map((card) => card.id));
    if (roomSectionCards(after, section).some((card) => !before.has(card.id))) {
      return sectionHeld(section, whose);
    }
  }
  return undefined;
}

const cardName = (note: RoomBoardNote) =>
  note.text.trim() === ""
    ? note.slide === true
      ? "a slide"
      : "a card"
    : `"${note.text.trim().slice(0, 60)}"`;

/**
 * Why these places would put a card on another it was not on before, which no arrange op does. A
 * card may sit wholly inside a section, but a section may not grow over a card that stays put.
 */
function coverRefusal(
  target: RoomBoardAgentTarget,
  placements: ReadonlyMap<string, Placement>,
): string | undefined {
  const cards = target.board.notes.filter(isCard);
  const after = (note: RoomBoardNote): Rect => {
    const at = placements.get(note.id);
    return at === undefined
      ? noteRect(note)
      : { x: at.x, y: at.y, ...(at.size ?? roomBoardNoteSize(note)) };
  };
  const fixed = obstacles(target, () => false);
  const refusal = (note: RoomBoardNote, other: string) =>
    `That would put ${cardName(note)} on ${other}. Pick a free place: \`place\` puts a card beside another.`;
  for (const note of cards) {
    if (!placements.has(note.id)) continue;
    const from = noteRect(note);
    const to = after(note);
    if (fixed.some((rect) => intersects(to, rect) && !intersects(from, rect))) {
      return refusal(note, "a person's card");
    }
    for (const other of cards) {
      if (other.id === note.id || intersects(from, noteRect(other))) continue;
      const there = after(other);
      if (!intersects(to, there)) continue;
      if (other.section === true && note.section !== true && within(to, there)) continue;
      if (note.section === true && other.section !== true && placements.has(other.id)) {
        if (within(there, to)) continue;
      }
      return refusal(note, cardName(other));
    }
  }
  return undefined;
}

const sizeWithin = (note: RoomBoardNote, size: RoomBoardSize): RoomBoardSize => {
  const max = note.section === true ? ROOM_BOARD_MAX_SECTION_SIZE : ROOM_BOARD_MAX_CARD_SIZE;
  const side = (length: number) =>
    Math.round(Math.min(max, Math.max(ROOM_BOARD_MIN_CARD_SIZE, length)));
  return { w: side(size.w), h: side(size.h) };
};

const layoutItem = (note: RoomBoardNote) => {
  const rect = noteRect(note);
  return { ref: note.id, rect: { x: rect.x, y: rect.y, width: rect.w, height: rect.h } };
};

/** Moves a section's cards with it, as dragging it does, but those already placed. */
function carry(
  board: RoomBoard,
  section: RoomBoardNote,
  to: { readonly x: number; readonly y: number },
  placements: Map<string, Placement>,
) {
  for (const card of roomSectionCards(board, section)) {
    if (placements.has(card.id)) continue;
    placements.set(card.id, {
      x: Math.round(card.x + to.x - section.x),
      y: Math.round(card.y + to.y - section.y),
    });
  }
}

function placeAll(
  board: RoomBoard,
  places: ReadonlyArray<{ readonly ref: string; readonly x: number; readonly y: number }>,
): Map<string, Placement> {
  const placements = new Map<string, Placement>(
    places.map(({ ref, x, y }) => [ref, { x, y }] as const),
  );
  for (const { ref, x, y } of places) {
    const note = board.notes.find((candidate) => candidate.id === ref);
    if (note?.section === true) carry(board, note, { x, y }, placements);
  }
  return placements;
}

/**
 * Where a layout puts its cards. A section title no section has makes one beside the agent's box,
 * big enough for them, once the cards are known to be ones it may move.
 */
const layoutPlan = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  op: ArrangeOp<"layout">,
  made: Array<{ readonly id: string; readonly title: string }>,
) {
  const board = target.board;
  if (new Set(op.cards).size !== op.cards.length) return Result.fail("A card is listed twice.");
  const notes: Array<RoomBoardNote> = [];
  for (const id of op.cards) {
    const note = cardNamed(target, id);
    if (Result.isFailure(note)) return Result.fail(`${id}: ${note.failure}`);
    notes.push(note.success);
  }
  const first = notes[0];
  if (first === undefined) return Result.fail("Name the cards to lay out.");
  const items = notes.map(layoutItem);
  const columnsOf = (fit: number, chrome: number) =>
    op.as === "row"
      ? items.length
      : op.as === "column"
        ? 1
        : (op.columns ??
          screenColumns(fit, items.length, (columns) => chrome + boardGrid(items, columns).height));
  if (op.in === undefined) {
    const grid = boardGrid(items, columnsOf(Math.ceil(Math.sqrt(items.length)), 0));
    // From the first card, right past whatever else is there; inside the section it sits in.
    const moving = new Set([
      ...op.cards,
      ...notes.flatMap((note) => roomSectionCards(board, note).map((card) => card.id)),
    ]);
    const home = sectionOf(board, first);
    const at = spotRightOf(
      { w: grid.width, h: grid.height },
      first,
      obstacles(target, (note) => !moving.has(note.id) && note.id !== home?.id),
    );
    if (at === undefined) return Result.fail("There is no free space for this layout.");
    return Result.succeed(placeAll(board, grid.at(at)));
  }
  if (
    notes.some((note) => note.section === true || note.kind === "thread" || note.kind === "comment")
  ) {
    return Result.fail("Only cards go in a section: not sections, thread boxes or comments.");
  }
  const found = findSection(board, op.in);
  const area = found === undefined ? { x: 0, y: 0, ...ROOM_BOARD_SECTION_SIZE } : noteRect(found);
  const listed = new Set(op.cards);
  const others =
    found === undefined
      ? []
      : roomSectionCards(board, found).filter((card) => !listed.has(card.id));
  // Under the cards the section keeps, so nothing lands on them.
  const top =
    others.length === 0
      ? BOARD_SECTION_TITLE_HEIGHT + BOARD_SECTION_PADDING
      : Math.max(...others.map((card) => card.y + roomBoardNoteSize(card).h)) + GAP - area.y;
  const sizeOf = (columns: number) => {
    const shape = boardGrid(items, columns);
    return {
      w: Math.ceil(Math.max(area.w, shape.width + BOARD_SECTION_PADDING * 2)),
      h: Math.ceil(Math.max(area.h, top + shape.height + BOARD_SECTION_PADDING)),
    };
  };
  const wanted = columnsOf(boardSectionColumns(items, area.w), top + BOARD_SECTION_PADDING);
  const columns =
    found === undefined
      ? Result.succeed(wanted)
      : columnsThatFit(
          target,
          found,
          new Set([...listed, ...others.map((card) => card.id)]),
          wanted,
          items.length,
          op.as === "grid",
          sizeOf,
        );
  if (Result.isFailure(columns)) return Result.fail(columns.failure);
  const grid = boardGrid(items, columns.success);
  const size = sizeOf(columns.success);
  if (size.w > ROOM_BOARD_MAX_SECTION_SIZE || size.h > ROOM_BOARD_MAX_SECTION_SIZE) {
    return Result.fail(TOO_BIG_FOR_SECTION);
  }
  let section = found;
  if (section === undefined) {
    const title = cleanText(op.in);
    const held = notes.map((note) => othersCard(target, note)).find((why) => why !== undefined);
    if (title === "" || held !== undefined) return Result.fail(held ?? "A section needs a title.");
    const spot = spotForSection(target, size);
    if (spot === undefined) return Result.fail("There is no free space for a new section.");
    const id = yield* ops.uuid;
    const refused = yield* ops.apply({
      type: "note.put",
      noteId: id,
      text: title,
      x: spot.x,
      y: spot.y,
      section: true,
      size,
    });
    section = target.board.notes.find((note) => note.id === id);
    if (refused !== undefined || section === undefined) {
      return Result.fail(refused ?? "The board did not take the new section.");
    }
    made.push({ id, title });
  }
  const placements = placeAll(
    target.board,
    grid.at({ x: section.x + BOARD_SECTION_PADDING, y: section.y + top }),
  );
  if (!sameSize(roomBoardNoteSize(section), size)) {
    placements.set(section.id, { x: section.x, y: section.y, size });
  }
  return Result.succeed(placements);
});

/** Whether a section at `to` would cover a card it does not cover now, other than those in `keep`. */
function growthCovers(
  target: RoomBoardAgentTarget,
  section: RoomBoardNote,
  to: Rect,
  keep: ReadonlySet<string>,
): boolean {
  const from = noteRect(section);
  return obstacles(target, (note) => note.id !== section.id && !keep.has(note.id)).some(
    (rect) => intersects(to, rect) && !intersects(from, rect),
  );
}

const TOO_BIG_FOR_SECTION =
  "A section cannot grow to fit these. Use more columns or another section.";
const growsOverCards = (section: RoomBoardNote) =>
  `Section "${section.text}" would grow over other cards. Move it somewhere with more room first, or put fewer cards in it.`;

/**
 * The columns for a grid in a section that grows it over no other card: `wanted`, else with
 * `reshape` the nearest count that fits, so it grows down instead of sideways or the other way.
 */
function columnsThatFit(
  target: RoomBoardAgentTarget,
  section: RoomBoardNote,
  keep: ReadonlySet<string>,
  wanted: number,
  count: number,
  reshape: boolean,
  sizeOf: (columns: number) => RoomBoardSize,
): Result.Result<number, string> {
  const tries = reshape
    ? Array.from({ length: count }, (_, index) => index + 1).sort(
        (a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b,
      )
    : [wanted];
  let tooBig = true;
  for (const columns of tries) {
    const size = sizeOf(columns);
    if (size.w > ROOM_BOARD_MAX_SECTION_SIZE || size.h > ROOM_BOARD_MAX_SECTION_SIZE) continue;
    tooBig = false;
    if (!growthCovers(target, section, { x: section.x, y: section.y, ...size }, keep)) {
      return Result.succeed(columns);
    }
  }
  return Result.fail(tooBig ? TOO_BIG_FOR_SECTION : growsOverCards(section));
}

const PLACE_NUDGES = 50;

function placePlan(
  target: RoomBoardAgentTarget,
  op: ArrangeOp<"place">,
): Result.Result<Map<string, Placement>, string> {
  const board = target.board;
  const card = cardNamed(target, op.card);
  if (Result.isFailure(card)) return Result.fail(card.failure);
  const note = card.success;
  if (op.of === op.card) return Result.fail("A card goes beside another card.");
  const beside =
    target.hasRoomCard && op.of === ROOM_BOARD_ROOM_BOX
      ? Result.succeed(roomCardRect(board))
      : Result.map(cardNamed(target, op.of), noteRect);
  if (Result.isFailure(beside)) return Result.fail(`${op.of}: ${beside.failure}`);
  const of = beside.success;
  const size = roomBoardNoteSize(note);
  const carried = new Set(
    note.section === true ? roomSectionCards(board, note).map((inside) => inside.id) : [],
  );
  // A card may sit wholly inside a section; a section may not sit on anything it does not carry.
  const taken = obstacles(
    target,
    (other) =>
      other.id !== note.id &&
      !carried.has(other.id) &&
      (other.section !== true || note.section === true),
  );
  const sections =
    note.section === true
      ? []
      : board.notes.filter((other) => other.section === true && other.id !== note.id).map(noteRect);
  let spot: Rect = {
    x: Math.round(
      op.side === "right" ? of.x + of.w + GAP : op.side === "left" ? of.x - GAP - size.w : of.x,
    ),
    y: Math.round(
      op.side === "below" ? of.y + of.h + GAP : op.side === "above" ? of.y - GAP - size.h : of.y,
    ),
    ...size,
  };
  for (let nudge = 0; nudge <= PLACE_NUDGES; nudge++) {
    const blocking = [
      ...taken.filter((rect) => overlaps(spot, rect)),
      ...sections.filter((rect) => overlaps(spot, rect) && !within(spot, rect)),
    ];
    if (blocking.length === 0) {
      const placements = new Map<string, Placement>([[note.id, { x: spot.x, y: spot.y }]]);
      if (note.section === true) carry(board, note, spot, placements);
      return Result.succeed(placements);
    }
    const far = (edges: ReadonlyArray<number>, side: 1 | -1) =>
      Math.round(side === 1 ? Math.max(...edges) + GAP : Math.min(...edges) - GAP);
    spot =
      op.side === "right"
        ? {
            ...spot,
            x: far(
              blocking.map((rect) => rect.x + rect.w),
              1,
            ),
          }
        : op.side === "left"
          ? {
              ...spot,
              x:
                far(
                  blocking.map((rect) => rect.x),
                  -1,
                ) - size.w,
            }
          : op.side === "below"
            ? {
                ...spot,
                y: far(
                  blocking.map((rect) => rect.y + rect.h),
                  1,
                ),
              }
            : {
                ...spot,
                y:
                  far(
                    blocking.map((rect) => rect.y),
                    -1,
                  ) - size.h,
              };
  }
  return Result.fail("There is no free space on that side.");
}

function sectionPlan(
  target: RoomBoardAgentTarget,
  op: ArrangeOp<"tidy"> | ArrangeOp<"fit">,
): Result.Result<Map<string, Placement>, string> {
  const board = target.board;
  const section = findSection(board, op.section);
  if (section === undefined) return Result.fail(`No section "${op.section}" is on the board.`);
  const cards = roomSectionCards(board, section);
  const items = cards.map(layoutItem);
  if (items.length === 0) return Result.fail(`Section "${section.text}" has no cards in it.`);
  const area = noteRect(section);
  const keep = new Set(cards.map((card) => card.id));
  if (op.do === "fit") {
    const frame = boardFrameAround(items.map(({ rect }) => rect));
    if (frame === null) return Result.fail(`Section "${section.text}" has no cards in it.`);
    const size = sizeWithin(section, { w: Math.ceil(frame.width), h: Math.ceil(frame.height) });
    if (growthCovers(target, section, { x: frame.x, y: frame.y, ...size }, keep)) {
      return Result.fail(growsOverCards(section));
    }
    return Result.succeed(new Map([[section.id, { x: frame.x, y: frame.y, size }]]));
  }
  const ordered = boardReadingOrder(items);
  const sizeOf = (columns: number) => {
    const shape = boardGrid(ordered, columns);
    return sizeWithin(section, {
      w: Math.ceil(Math.max(area.w, shape.width + BOARD_SECTION_PADDING * 2)),
      h: Math.ceil(
        Math.max(area.h, shape.height + BOARD_SECTION_PADDING * 2 + BOARD_SECTION_TITLE_HEIGHT),
      ),
    });
  };
  const columns = columnsThatFit(
    target,
    section,
    keep,
    screenColumns(
      boardSectionColumns(ordered, area.w),
      ordered.length,
      (columns) =>
        boardGrid(ordered, columns).height + BOARD_SECTION_PADDING * 2 + BOARD_SECTION_TITLE_HEIGHT,
    ),
    ordered.length,
    true,
    sizeOf,
  );
  if (Result.isFailure(columns)) return Result.fail(columns.failure);
  const grid = boardGrid(ordered, columns.success);
  const placements = placeAll(
    board,
    grid.at({
      x: area.x + BOARD_SECTION_PADDING,
      y: area.y + BOARD_SECTION_TITLE_HEIGHT + BOARD_SECTION_PADDING,
    }),
  );
  const size = sizeOf(columns.success);
  if (size.w !== area.w || size.h !== area.h) {
    placements.set(section.id, { x: section.x, y: section.y, size });
  }
  return Result.succeed(placements);
}

function cardPlan(
  target: RoomBoardAgentTarget,
  op: ArrangeOp<"move"> | ArrangeOp<"resize">,
): Result.Result<Map<string, Placement>, string> {
  const card = cardNamed(target, op.card);
  if (Result.isFailure(card)) return Result.fail(card.failure);
  const note = card.success;
  if (op.do === "resize") {
    if (note.kind === "comment") return Result.fail("A comment's pin has no size to change.");
    const size = sizeWithin(note, { w: op.w, h: op.h });
    return Result.succeed(new Map([[note.id, { x: note.x, y: note.y, size }]]));
  }
  const to = { x: Math.round(op.x), y: Math.round(op.y) };
  const placements = new Map<string, Placement>([[note.id, to]]);
  if (note.section === true) carry(target.board, note, to, placements);
  return Result.succeed(placements);
}

const sameSize = (left: RoomBoardSize | undefined, right: RoomBoardSize | undefined) =>
  left?.w === right?.w && left?.h === right?.h;

/**
 * Arranges cards the agent names: lays them out, places one beside another, tidies or fits a
 * section, moves, resizes and renames. Each op is done whole or refused. It never moves another
 * person's box or code window, nor a card into a section that goes to another person's agent.
 */
export const roomBoardAgentArrange = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  input: RoomBoardAgentArrangeInput,
) {
  const start = target.board;
  const refused: Array<{ readonly op: number; readonly reason: string }> = [];
  const renamed = new Map<string, string>();
  const made: Array<{ readonly id: string; readonly title: string }> = [];
  const touched = new Set<string>();
  for (const [index, op] of input.ops.entries()) {
    const refuse = (reason: string) => refused.push({ op: index, reason });
    if (op.do === "rename") {
      const card = cardNamed(target, op.card);
      if (Result.isFailure(card)) {
        refuse(card.failure);
        continue;
      }
      const note = card.success;
      const title = cleanText(op.title);
      if (note.kind === "comment" || title === "") {
        refuse(title === "" ? "A card needs some text." : "A comment thread has no title.");
        continue;
      }
      if (title === note.text) continue;
      const elsewhere = someoneElsesBox(
        target,
        boxesReachedFrom(target.board, roomBoardNoteRef(note.id)),
      );
      const held =
        othersCard(target, note) ??
        (elsewhere === undefined
          ? undefined
          : `This card goes to ${elsewhere}'s agent with their next message, so only a person changes what it says. Tell your user instead.`);
      if (
        held !== undefined ||
        (!touched.has(note.id) && touched.size >= ROOM_BOARD_AGENT_MAX_ARRANGED)
      ) {
        refuse(held ?? ROOM_BOARD_AGENT_ARRANGED_CAP);
        continue;
      }
      const reason = yield* ops.apply({
        type: "note.put",
        noteId: note.id,
        existing: true,
        text: title,
        x: note.x,
        y: note.y,
      });
      if (reason !== undefined) {
        refuse(reason);
        continue;
      }
      touched.add(note.id);
      renamed.set(note.id, title);
      continue;
    }
    const plan =
      op.do === "layout"
        ? yield* layoutPlan(target, ops, op, made)
        : op.do === "place"
          ? placePlan(target, op)
          : op.do === "tidy" || op.do === "fit"
            ? sectionPlan(target, op)
            : cardPlan(target, op);
    if (Result.isFailure(plan)) {
      refuse(plan.failure);
      continue;
    }
    // Only what would change is checked and counted: a card already in place is left alone.
    const changes = [...plan.success].flatMap(([id, at]) => {
      const note = target.board.notes.find((candidate) => candidate.id === id);
      const same =
        note !== undefined &&
        note.x === at.x &&
        note.y === at.y &&
        (at.size === undefined || sameSize(at.size, note.size));
      return note === undefined || same ? [] : [{ note, at }];
    });
    const placed = new Map(changes.map(({ note, at }) => [note.id, at]));
    const reason = arrangeRefusal(target, placed) ?? coverRefusal(target, placed);
    if (reason !== undefined) {
      refuse(reason);
      continue;
    }
    if (
      new Set([...touched, ...changes.map(({ note }) => note.id)]).size >
      ROOM_BOARD_AGENT_MAX_ARRANGED
    ) {
      refuse(ROOM_BOARD_AGENT_ARRANGED_CAP);
      continue;
    }
    for (const { note, at } of changes) {
      const no = yield* ops.apply({
        type: "note.put",
        noteId: note.id,
        existing: true,
        text: note.text,
        x: at.x,
        y: at.y,
        ...(at.size === undefined ? {} : { size: at.size }),
      });
      if (no !== undefined) {
        refuse(no);
        break;
      }
      touched.add(note.id);
    }
  }
  const result: RoomBoardAgentArrangeResult = {
    moved: target.board.notes.flatMap((note) => {
      const was = start.notes.find((candidate) => candidate.id === note.id);
      if (was === undefined) return [];
      if (was.x === note.x && was.y === note.y && sameSize(was.size, note.size)) return [];
      return [{ id: note.id, x: note.x, y: note.y, ...roomBoardNoteSize(note) }];
    }),
    renamed: [...renamed].map(([id, title]) => ({ id, title })),
    ...(made.length === 0 ? {} : { sections: made }),
    refused,
  };
  return result;
});

/**
 * Makes room for one more slide right of a deck's last, when the deck is one row: an agent's deck
 * reads left to right, so its section grows right over no other card rather than wrapping down.
 * A deck that cannot widen wraps as one a person adds to does.
 */
const widenDeck = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  deck: BoardDeck,
) {
  const last = deck.slides.at(-1);
  const section = target.board.notes.find((note) => note.id === deck.sectionId);
  if (last === undefined || section === undefined) return;
  if (deck.slides.some((slide) => slide.y !== last.y)) return;
  const area = noteRect(section);
  const size = roomBoardNoteSize(last);
  const w = Math.ceil(last.x + (size.w + GAP) * 2 - GAP + BOARD_SECTION_PADDING - area.x);
  if (w <= area.w || w > ROOM_BOARD_MAX_SECTION_SIZE || last.y + size.h > area.y + area.h) return;
  if (growthCovers(target, section, { ...area, w }, NONE)) return;
  yield* ops.apply({
    type: "note.put",
    noteId: section.id,
    existing: true,
    text: section.text,
    x: section.x,
    y: section.y,
    size: { w, h: area.h },
  });
});

/** A slide's version as a read gives it and a rewrite passes back: its restores, and its page. */
const slideVersionOf = (board: RoomBoard, id: string): string => {
  const [stamp] = roomSlideStamps(board, [id]);
  return `${stamp?.n ?? 0}.${stamp?.h ?? ""}`;
};

/**
 * The pages of the slides and artifacts `ids` names, in that order, as many as one read carries;
 * the rest, and ids of no page, as unread with why. Every page is read whole, speaker notes and all: a rewrite
 * must keep what it does not change.
 */
function roomBoardAgentPages(
  board: RoomBoard,
  ids: ReadonlyArray<string>,
): Pick<RoomBoardAgentView, "pages" | "unread"> {
  const pages: Array<{ id: string; version: string; page: string }> = [];
  const unread: Array<{ id: string; reason: string }> = [];
  let total = 0;
  for (const id of new Set(ids)) {
    const note = board.notes.find((candidate) => candidate.id === id);
    const page =
      note?.kind === "artifact" ? roomArtifactSource(board, note.id)?.artifact?.body : undefined;
    if (page === undefined) {
      unread.push({ id, reason: "No slide or artifact with a page has this id on the board." });
      continue;
    }
    if (total + page.length > ROOM_BOARD_AGENT_PAGES_MAX_LENGTH && pages.length > 0) {
      unread.push({ id, reason: "Left out to keep this answer short: read it in another call." });
      continue;
    }
    total += page.length;
    pages.push({ id, version: slideVersionOf(board, id), page });
  }
  return { pages, ...(unread.length === 0 ? {} : { unread }) };
}

const SLIDE_VERSION = /^(\d{1,9})\.([0-9a-z]{0,32})$/;
const NOT_A_SLIDE =
  'Not a slide page: write a whole HTML page with <meta name="tinkjam" content="slide"> in its <head>, as the slide format says.';
const SLIDE_TOO_LONG = `This page is longer than a slide holds (${ROOM_SLIDE_MAX_LENGTH.toLocaleString("en-US")} characters). Make it shorter.`;
const SLIDE_READ_FIRST =
  "Read this slide with t3_board_read `slides` first, and pass the `version` it gave with its page.";
const SLIDE_CHANGED =
  "Someone changed this slide since you read it. Read it again and make your change to the page as it is now.";
const NO_SLIDE = "No slide with this id is on the board. Read the board for the ids.";
const NAME_THE_DECK =
  "Name the deck with `deck`: a section's id or title, or a new title to start one.";

/**
 * Writes slides as the agent's: rewrites those it names by id, from the version it read, and adds
 * new ones to a deck in place, starting the deck's section when its title is new; and reorders a
 * deck. A slide passes the checks a reply's does. It never removes a slide, nor writes one that
 * goes to another person's agent.
 */
export const roomBoardAgentSlides = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  input: RoomBoardAgentSlidesInput,
) {
  const done: Array<string> = [];
  const refused: Array<{ readonly card: string; readonly reason: string }> = [];
  const made: Array<{ readonly id: string; readonly title: string }> = [];
  const refuse = (card: string, reason: string) => refused.push({ card, reason });
  const put = (
    noteId: string,
    at: { readonly x: number; readonly y: number },
    size?: RoomBoardSize,
  ) =>
    Effect.suspend(() => {
      const note = target.board.notes.find((candidate) => candidate.id === noteId);
      return note === undefined
        ? Effect.succeed<string | undefined>(undefined)
        : ops.apply({
            type: "note.put",
            noteId,
            existing: true,
            text: note.text,
            x: at.x,
            y: at.y,
            ...(size === undefined ? {} : { size }),
          });
    });
  const moveAll = Effect.fnUntraced(function* (moves: ReadonlyArray<BoardDeckMove>) {
    for (const move of moves) {
      const no = yield* put(move.noteId, move);
      if (no !== undefined) return no;
    }
    return undefined;
  });

  let deckId: Result.Result<string, string> = Result.fail(NAME_THE_DECK);
  if (input.deck !== undefined) {
    const found = yield* sectionFor(target, ops, input.deck, made);
    deckId = Result.isFailure(found) ? found : sectionForCards(target, found.success);
    if (Result.isFailure(deckId)) refuse(input.deck, deckId.failure);
  }
  const deckNow = () =>
    Result.isFailure(deckId) ? undefined : boardSectionDeck(target.board, deckId.success);

  if (input.order !== undefined) {
    const deck = deckNow();
    const ids = deck?.slides.map((slide) => slide.id) ?? [];
    const named = new Set(input.order);
    if (deck === undefined || Result.isFailure(deckId)) {
      // A deck the call named and the board refused is refused once, above.
      if (input.deck === undefined) refuse("order", NAME_THE_DECK);
    } else if (
      named.size !== input.order.length ||
      named.size !== ids.length ||
      ids.some((id) => !named.has(id))
    ) {
      refuse(
        deckId.success,
        `\`order\` names every slide of this deck once. Its slides now: ${ids.join(", ") || "none"}.`,
      );
    } else {
      const moves = boardDeckOrderMoves(deck, input.order);
      const no = yield* moveAll(moves);
      if (no === undefined) done.push(...moves.map((move) => move.noteId));
      else refuse(deckId.success, no);
    }
  }

  let before: string | undefined;
  for (const [index, slide] of (input.slides ?? []).entries()) {
    const label = slide.id ?? `new slide ${index + 1}`;
    const previous = before;
    before = undefined;
    const checked = roomReplySlide(slide.page);
    if (checked === undefined) {
      refuse(label, NOT_A_SLIDE);
      continue;
    }
    if (checked.truncated === true) {
      refuse(label, SLIDE_TOO_LONG);
      continue;
    }
    const board = target.board;
    const bodiesOf = (deck: BoardDeck) =>
      deck.slides.flatMap((one) => boardSlideBody(board, one) ?? []);

    if (slide.id !== undefined) {
      const note = board.notes.find((candidate) => candidate.id === slide.id);
      const source = note === undefined ? undefined : roomArtifactSource(board, note.id);
      if (note === undefined || source === undefined || boardSlideBody(board, note) === undefined) {
        refuse(label, NO_SLIDE);
        continue;
      }
      const version = SLIDE_VERSION.exec(slide.version ?? "");
      if (version === null) {
        refuse(label, SLIDE_READ_FIRST);
        continue;
      }
      const stamp = { id: note.id, n: Number(version[1]), h: version[2] ?? "" };
      if (roomSlidesChangedSince(board, [stamp]).length > 0) {
        refuse(label, SLIDE_CHANGED);
        continue;
      }
      const elsewhere = someoneElsesBox(target, [
        ...boxesReachedFrom(board, roomBoardNoteRef(note.id)),
        ...boxesReachedFrom(board, roomBoardNoteRef(source.id)),
      ]);
      if (elsewhere !== undefined) {
        refuse(
          label,
          `This slide goes to ${elsewhere}'s agent with their next message, so only a person changes it. Tell your user instead.`,
        );
        continue;
      }
      const body = roomSlideFurnished(checked.body, bodiesOf(boardDeckOf(board, note.id)));
      const no = yield* ops.apply({ type: "artifact.write", noteId: note.id, body });
      if (no !== undefined) {
        refuse(label, no);
        continue;
      }
      done.push(note.id);
      before = note.id;
      continue;
    }

    const deck = deckNow();
    if (deck === undefined || Result.isFailure(deckId)) {
      refuse(
        label,
        Result.isFailure(deckId)
          ? deckId.failure
          : "This deck's section is no longer on the board.",
      );
      continue;
    }
    const ids = deck.slides.map((one) => one.id);
    const first = slide.after === ROOM_SLIDE_FIRST;
    if (slide.after !== undefined && !first && !ids.includes(slide.after)) {
      refuse(
        label,
        `\`after\` names no slide of this deck. Its slides now: ${ids.join(", ") || "none"}.`,
      );
      continue;
    }
    const anchor = first
      ? ids[0]
      : (slide.after ?? (previous !== undefined && ids.includes(previous) ? previous : ids.at(-1)));
    yield* widenDeck(target, ops, deck);
    const spot = boardDeckSpot(target.board, deckNow() ?? deck, anchor ?? "");
    const id = yield* ops.uuid;
    const body = roomSlideFurnished(checked.body, bodiesOf(deck));
    const card: RoomBoardNote = {
      id,
      text: "",
      x: spot.x,
      y: spot.y,
      kind: "artifact",
      slide: true,
      size: spot.size,
      artifact: { body, turnId: "check", updatedAt: "" },
    };
    // Checked whole first, so a slide the board has no room for leaves no empty card behind.
    const fits = roomArtifactChangeWithinLimits(
      board,
      { ...board, notes: [...board.notes, card] },
      id,
    );
    if (Result.isFailure(fits)) {
      refuse(label, fits.failure);
      continue;
    }
    const grow = spot.grow;
    const section =
      grow === undefined ? undefined : board.notes.find((note) => note.id === grow.sectionId);
    if (
      grow !== undefined &&
      section !== undefined &&
      growthCovers(target, section, { x: section.x, y: section.y, ...grow.size }, NONE)
    ) {
      refuse(label, growsOverCards(section));
      continue;
    }
    const no =
      (grow === undefined || section === undefined
        ? undefined
        : yield* put(section.id, section, grow.size)) ??
      (yield* moveAll(spot.moves)) ??
      (yield* ops.apply({
        type: "note.put",
        noteId: id,
        text: "",
        x: spot.x,
        y: spot.y,
        kind: "artifact",
        slide: true,
        size: spot.size,
      })) ??
      (yield* ops.apply({ type: "artifact.write", noteId: id, body })) ??
      (first && anchor !== undefined
        ? yield* moveAll(
            boardDeckMoves(boardSectionDeck(target.board, deck.sectionId ?? "") ?? deck, id, 0),
          )
        : undefined);
    if (no !== undefined) {
      refuse(label, no);
      continue;
    }
    done.push(id);
    before = id;
  }
  const result: RoomBoardAgentResult = {
    done,
    ...(made.length === 0 ? {} : { sections: made }),
    refused,
  };
  return result;
});

const LAST_SLIDE =
  "This is its deck's last slide, and a deck keeps at least one. Tell your user: they can delete the deck's section on the board.";
const UNDO_NEEDS_TURN =
  "This board keeps no record of this turn's changes, so a delete could not be undone. Tell your user instead.";
const UNDO_RECORD_FULL =
  "This turn changed as many cards as the board keeps to undo. Delete this slide in your next turn.";

const ANY_CARD = { hasCard: () => true, hasPerson: () => true };

/** The name of a person other than the agent's whose box `given` names, if any. */
const givenTo = (
  target: RoomBoardAgentTarget,
  given: ReadonlyArray<{ readonly card: string; readonly boxId: string }>,
) =>
  someoneElsesBox(
    target,
    given.map((one) => one.boxId),
  );

/**
 * Deletes slides the agent read, from the version it read, closing the gap in their deck; each is
 * kept whole in the turn's record for undo, or not deleted. Never a deck's last slide, one changed
 * since the read or open in the slide editor, nor one that would go to another person's agent.
 */
export const roomBoardAgentDeleteSlides = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  input: RoomBoardAgentDeleteSlidesInput,
) {
  const done: Array<string> = [];
  const refused: Array<{ readonly card: string; readonly reason: string }> = [];
  for (const { id, version } of input.slides) {
    const refuse = (reason: string) => refused.push({ card: id, reason });
    const board = target.board;
    const note = board.notes.find((candidate) => candidate.id === id);
    if (note === undefined || boardSlideBody(board, note) === undefined) {
      refuse(NO_SLIDE);
      continue;
    }
    const read = SLIDE_VERSION.exec(version);
    if (read === null) {
      refuse(SLIDE_READ_FIRST);
      continue;
    }
    if (roomSlidesChangedSince(board, [{ id, n: Number(read[1]), h: read[2] ?? "" }]).length > 0) {
      refuse(SLIDE_CHANGED);
      continue;
    }
    const source = roomArtifactSource(board, id);
    const elsewhere = someoneElsesBox(target, [
      ...boxesReachedFrom(board, roomBoardNoteRef(id)),
      ...(source === undefined ? [] : boxesReachedFrom(board, roomBoardNoteRef(source.id))),
    ]);
    if (elsewhere !== undefined) {
      refuse(
        `This slide goes to ${elsewhere}'s agent with their next message, so only a person deletes it. Tell your user instead.`,
      );
      continue;
    }
    if (target.editing?.(id) === true) {
      refuse(
        "Someone has this slide open in the slide editor. Leave it, or try again once they close it.",
      );
      continue;
    }
    // Slides outside every section are no deck: deleting one moves no other, anyone's.
    const deck = boardDeckOf(board, id);
    const loose = deck.sectionId === undefined;
    if (!loose && deck.slides.length <= 1) {
      refuse(LAST_SLIDE);
      continue;
    }
    if (target.turnId === undefined) {
      refuse(UNDO_NEEDS_TURN);
      continue;
    }
    const moves = loose ? [] : boardDeckGapMoves(deck, id);
    const shrink = boardDeckShrink(board, deck, id);
    const section =
      shrink === undefined ? undefined : board.notes.find((one) => one.id === shrink.sectionId);
    const turn = board.agentTurns?.find(
      (candidate) => candidate.id === target.turnId && candidate.undone !== true,
    );
    const recorded = new Set(turn?.cards.map((step) => step.id));
    const steps = new Set([...moves.map((move) => move.noteId), ...(section ? [section.id] : [])]);
    if (
      (turn?.removed?.length ?? 0) >= ROOM_BOARD_AGENT_MAX_DELETES ||
      recorded.size + [...steps].filter((one) => !recorded.has(one)).length >
        ROOM_BOARD_AGENT_TURN_MAX_CARDS
    ) {
      refuse(UNDO_RECORD_FULL);
      continue;
    }
    // The deck closed up must not take a card to another person's agent either.
    const moved = new Map(moves.map((move) => [move.noteId, move]));
    const closed: RoomBoard = {
      ...board,
      notes: board.notes.flatMap((one) => {
        if (one.id === id) return [];
        const move = moved.get(one.id);
        if (move !== undefined) return [{ ...one, x: move.x, y: move.y }];
        return [one.id === shrink?.sectionId ? { ...one, size: shrink.size } : one];
      }),
    };
    const whose = givenTo(target, roomBoardNewlyGiven(board, closed, target.me));
    if (whose !== undefined) {
      refuse(
        `Closing up its deck would send a card to ${whose}'s agent. Only ${whose} attaches cards to their agent: tell your user instead.`,
      );
      continue;
    }
    const no = yield* ops.apply({ type: "note.remove", noteId: id });
    if (no !== undefined) {
      refuse(no);
      continue;
    }
    done.push(id);
    // The gap closes as when a person deletes a slide in the slide editor.
    let gap: string | undefined;
    for (const move of moves) {
      const slide = target.board.notes.find((one) => one.id === move.noteId);
      if (slide === undefined) continue;
      gap ??= yield* ops.apply({
        type: "note.put",
        noteId: slide.id,
        existing: true,
        text: slide.text,
        x: move.x,
        y: move.y,
      });
    }
    if (gap === undefined && section !== undefined && shrink !== undefined) {
      gap = yield* ops.apply({
        type: "note.put",
        noteId: section.id,
        existing: true,
        text: section.text,
        x: section.x,
        y: section.y,
        size: shrink.size,
      });
    }
    if (gap !== undefined) refuse(`Deleted, but its place in the deck stays empty: ${gap}`);
  }
  const result: RoomBoardAgentResult = { done, refused };
  return result;
});

/** Why an undo or redo of the agent's own turn was not made, for the agent. */
function tearReason(why: RoomBoardAgentTurnTear, redo: boolean): string {
  const nothing = redo ? "nothing was done again" : "nothing was undone";
  switch (why) {
    case "changed":
      return `Someone changed this since, so ${nothing}: their change stays. ${redo ? "Tell your user." : "Undo the rest with `cards`, or tell your user."}`;
    case "no-copy":
      return redo
        ? `Its page is not kept, so ${nothing}: a redo cannot add a slide or page again. Write it again with t3_board_slides if your user asks.`
        : `The board no longer keeps this page as it was before your turn (only one earlier version is kept, and undoing a later turn replaced it), so ${nothing}. Undo the rest with \`cards\`, or tell your user.`;
    case "no-room":
      return `The board has no room to bring this back (it holds as many cards, slides or pages as it can), so ${nothing}. Tell your user.`;
    case "no-keep":
      return `Deleting this again would pass the ${ROOM_BOARD_AGENT_KEPT_MAX_LENGTH.toLocaleString("en-US")} characters of deleted slides the board keeps so they can be undone, so ${nothing}. Space frees up when agent turns are undone or leave the board's last ${ROOM_BOARD_AGENT_TURNS_MAX}. Tell your user.`;
    case "deck":
      return `This would leave two slides on one spot or an empty place in its deck, so ${nothing}. Tell your user.`;
    case "theirs":
      return `This now goes to another person's agent, and an agent never changes or deletes such a card, so ${nothing}. Tell your user.`;
    case "line":
      return `This line now goes to another person's agent, and only that person removes it, so ${nothing}. Tell your user.`;
    case "last":
      return `This is now its deck's last slide, and a deck keeps at least one, so ${nothing}. Tell your user.`;
  }
}

/**
 * Takes back, or with `redo` does again, one of this agent's own turns, through the record a
 * person's Undo uses: whole, or only the cards `cards` names. Never another's work, never half,
 * never giving a card to another person's agent; the host checks the same again on its board.
 */
export const roomBoardAgentUndo = Effect.fnUntraced(function* <E, R>(
  target: RoomBoardAgentTarget,
  ops: RoomBoardAgentOps<E, R>,
  input: RoomBoardAgentUndoInput,
) {
  const refusal = (card: string, reason: string): RoomBoardAgentResult => ({
    done: [],
    refused: [{ card, reason }],
  });
  const redo = input.redo === true;
  if (redo && input.cards !== undefined) {
    return refusal("cards", "A redo does a whole turn again: leave out `cards`.");
  }
  const turns = target.board.agentTurns ?? [];
  const turn =
    input.turn === undefined
      ? turns.findLast((one) => isMine(target, one) && (one.undone === true) === redo)
      : turns.find((one) => one.id === input.turn);
  if (turn === undefined) {
    return refusal(
      input.turn ?? "turn",
      input.turn !== undefined
        ? "The board no longer keeps this work to undo: it keeps the last few agent turns of everyone on it. Read the board for `yourWork`."
        : redo
          ? "You have no undone work on this board to do again."
          : "You have no work on this board left to undo.",
    );
  }
  if (!isMine(target, turn)) return refusal(turn.id, ROOM_AGENT_UNDO_NOT_YOURS);
  if ((turn.undone === true) !== redo) {
    return refusal(turn.id, redo ? "This work is not undone." : "This work is already undone.");
  }
  const isBox = (id: string) =>
    target.board.notes.some((note) => note.id === id && note.kind === "thread");
  const touched = new Set(roomBoardAgentTurnCards(turn));
  const named = input.cards === undefined ? undefined : new Set(input.cards);
  const refused: Array<{ readonly card: string; readonly reason: string }> = [];
  for (const id of named ?? []) {
    if (!touched.has(id)) refused.push({ card: id, reason: "This turn did not change this card." });
  }
  const picked = named === undefined ? undefined : [...named].filter((id) => touched.has(id));
  if (picked !== undefined && picked.length === 0) return { done: [], refused };
  // Slides move back only all together, as the turn moved them: some alone would stack or part them.
  const deck = new Set(roomBoardAgentTurnDeck(target.board, turn));
  const parted = picked?.filter((id) => deck.has(id)) ?? [];
  if (parted.length > 0) {
    return {
      done: [],
      refused: [
        ...refused,
        ...parted.map((card) => ({
          card,
          reason:
            "This turn moved, added or deleted slides, and those are undone only with the whole turn, so nothing was undone. Leave out `cards` to undo all of it, or tell your user.",
        })),
      ],
    };
  }
  // As a fresh delete: never a slide someone has open in the slide editor.
  const open = redo
    ? (turn.removed ?? []).filter(
        (entry) =>
          target.editing?.(entry.id) === true &&
          target.board.notes.some((note) => note.id === entry.id),
      )
    : [];
  if (open.length > 0) {
    return {
      done: [],
      refused: open.map((entry) => ({
        card: entry.id,
        reason:
          "Someone has this slide open in the slide editor, so nothing was done again. Try again once they close it.",
      })),
    };
  }
  const part = picked === undefined ? turn : roomBoardAgentTurnSplit(turn, new Set(picked)).part;
  const after = roomBoardAfterAgentTurn(
    target.board,
    ANY_CARD,
    part,
    !redo,
    target.me,
    turn.at,
    target.maxCards,
  );
  if (after.torn.length > 0) {
    return {
      done: [],
      refused: [
        ...refused,
        ...after.torn.map(({ id, why }) => ({ card: id, reason: tearReason(why, redo) })),
      ],
    };
  }
  // Never by an undo either: a card put back where it would go to another person's agent.
  const given = roomBoardNewlyGiven(target.board, after.board, target.me);
  const whose = givenTo(target, given);
  if (whose !== undefined) {
    return {
      done: [],
      refused: [
        ...refused,
        ...[...new Set(given.map((one) => one.card))].map((card) => ({
          card,
          reason: `Putting this back would give it to ${whose}'s agent, so nothing was ${redo ? "done again" : "undone"}. Only ${whose} attaches cards to their agent: undo the rest with \`cards\`, or tell your user.`,
        })),
      ],
    };
  }
  const no = yield* ops.apply({
    type: "agent-turn.undo",
    turnId: turn.id,
    undone: !redo,
    ...(picked === undefined ? {} : { cards: picked }),
  });
  if (no !== undefined) return { done: [], refused: [...refused, { card: turn.id, reason: no }] };
  const stayed = new Set(after.left);
  const result: RoomBoardAgentResult = {
    done: (picked ?? roomBoardAgentTurnCards(part)).filter((id) => !stayed.has(id) && !isBox(id)),
    refused: [
      ...refused,
      ...after.left.map((card) => ({
        card,
        reason:
          "Left on the board: someone took up this card you added since, so it is theirs too.",
      })),
      ...after.unpinned.map((edge) => ({
        card: idOfRef(edge.from),
        reason: `Its line to ${idOfRef(edge.to)} is back, but not pinned: it leads to another person's agent, and only they pin cards there.`,
      })),
      ...after.unlined.map(({ edge, why }) => ({
        card: idOfRef(edge.from),
        reason: `Its line to ${idOfRef(edge.to)} was not put back: ${why}`,
      })),
    ],
  };
  return result;
});
