import {
  type GuestId,
  ROOM_BOARD_LEGACY_MAX_CARD_SIZE,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomBoard,
  type RoomBoardNote,
  type RoomBoardNoteColor,
  type RoomBoardSize,
  SCRIBE_LIVE_NOTES_MAX,
  type ScribeLiveNote,
  ScribeLiveNoteKind,
  type ScribeLiveNotesResult,
  type ScribeSession,
  roomBoardNoteRef,
} from "@t3tools/contracts";
import {
  BOARD_SECTION_PADDING,
  BOARD_SECTION_TITLE_HEIGHT,
  BOARD_TIDY_GAP,
} from "@t3tools/shared/boardLayout";
import {
  ROOM_BOARD_NOTE_SIZE,
  roomBoardNoteSize,
  roomSectionCards,
} from "@t3tools/shared/roomBoard";
import * as Schema from "effect/Schema";

import type { AgentStep } from "./agentActivity.logic";
import { CallRequestsStored } from "./boardCallRequests.logic";
import type { BoardPromptMeeting } from "./boardMeetings.logic";
import { boardScribeText } from "./boardScribe.logic";

/**
 * How often live notes ask the person's agent for an update, at most. Their computer skips one
 * when too little was said since; one still running holds the next, which then reads all since.
 * Each update runs the agent on the person's plan, so this stays at about 15 seconds or more.
 */
export const LIVE_NOTES_EVERY_MS = 15_000;
/** How soon an update skipped for too little talk, or a busy agent, is tried again. */
export const LIVE_NOTES_RETRY_MS = 5_000;
/** How often the last update of a call that ended is tried again while it is skipped. */
export const LIVE_NOTES_FINAL_EVERY_MS = 60_000;
/** Live notes stop by themselves after this long, whatever the call does. */
export const LIVE_NOTES_MAX_MS = 3 * 60 * 60_000;
/** How tall a column of notes grows before the next one starts: about a screen. */
const LIVE_NOTES_COLUMN_HEIGHT = 760;
/** How many times the last update is tried once the call ended, while the agent is busy. */
export const LIVE_NOTES_FINAL_TRIES = 3;
const COLUMNS = 4;
const KINDS: ReadonlyArray<ScribeLiveNoteKind> = ["decision", "task", "question", "point"];
const COLORS: Readonly<Record<ScribeLiveNoteKind, RoomBoardNoteColor | undefined>> = {
  decision: "green",
  task: undefined,
  question: "purple",
  point: undefined,
};

const LIVE_NOTES_STOPS = [
  "stopped",
  "ended",
  "cap",
  "section_gone",
  "unavailable",
  "no_meeting",
  "no_room",
] as const;
/** Why live notes stopped for a call: `stopped` is the person's Stop. */
export type LiveNotesStop = (typeof LIVE_NOTES_STOPS)[number];

/** Why the last update changed nothing, while live notes go on. */
export type LiveNotesProblem = "busy" | "failed" | "offline" | "full";

/** Live notes for one call on one board, in the browser of the person who started them. */
export interface LiveNotesRun {
  readonly meetingId: string;
  readonly title: string;
  readonly sectionId: string;
  readonly startedAt: number;
  /** Where in the transcript the next update reads from. */
  readonly from: number;
  /**
   * When an update was last asked for, which paces the next. One skipped for too little talk or
   * a busy agent counts as asked earlier, so the next try comes soon.
   */
  readonly askedAt: number | null;
  /** When live notes last changed the section. */
  readonly updatedAt: number | null;
  /**
   * The cards live notes wrote, as they wrote them. Only these go to the agent, and each only
   * while it is still in the section with those words: a card someone changed is theirs.
   */
  readonly written: Readonly<Record<string, LiveNoteWritten>>;
  /** An update is on its way. */
  readonly asking: boolean;
  /** How many times the last update was asked for, once the call ended. */
  readonly finalTries: number;
  readonly problem: LiveNotesProblem | null;
  /** Null while live notes run. */
  readonly stopped: LiveNotesStop | null;
  /** Requests heard in this call, where the person turned acting on them on. */
  readonly calls?: CallRequestsStored | undefined;
}

interface LiveNoteWritten {
  readonly kind: ScribeLiveNoteKind;
  readonly text: string;
}

/**
 * What this browser keeps of live notes on one board: whether the person turned them on, and the
 * call they last ran for, so a reload carries on with the same section rather than start another.
 */
export const LiveNotesStored = Schema.Struct({
  on: Schema.Boolean,
  /** The person's agent acts on requests made in the call, too. Off unless they turned it on. */
  act: Schema.optional(Schema.Boolean),
  run: Schema.NullOr(
    Schema.Struct({
      meetingId: Schema.String,
      title: Schema.String,
      sectionId: Schema.String,
      startedAt: Schema.Number,
      from: Schema.Number,
      askedAt: Schema.NullOr(Schema.Number),
      updatedAt: Schema.NullOr(Schema.Number),
      written: Schema.Record(
        Schema.String,
        Schema.Struct({ kind: ScribeLiveNoteKind, text: Schema.String }),
      ),
      finalTries: Schema.Number,
      stopped: Schema.NullOr(Schema.Literals(LIVE_NOTES_STOPS)),
      calls: Schema.optional(CallRequestsStored),
    }),
  ),
});
export type LiveNotesStored = typeof LiveNotesStored.Type;

export const LIVE_NOTES_OFF: LiveNotesStored = { on: false, run: null };

/** Where this browser keeps live notes of a board, which adding a meeting shares. */
export const liveNotesStoreKey = (boardKey: string) => `t3code:live-notes:v1:${boardKey}`;

/** A run as this browser keeps it: nothing of an update on its way. */
export function liveNotesKept(run: LiveNotesRun | null): LiveNotesStored["run"] {
  if (run === null) return null;
  const { asking: _asking, problem: _problem, ...kept } = run;
  return kept;
}

/** A kept run as it carries on in this tab. One that was asking when the tab closed asks again. */
export const liveNotesResumed = (kept: NonNullable<LiveNotesStored["run"]>): LiveNotesRun => ({
  ...kept,
  asking: false,
  problem: null,
});

/**
 * The call live notes start on by themselves, when the person turned them on for this board:
 * the one Scribe records now, unless live notes already ran for it here. A call they stopped
 * stays stopped.
 */
export function liveNotesToStart(
  run: Pick<LiveNotesRun, "meetingId"> | null,
  recording: BoardPromptMeeting | null,
): BoardPromptMeeting | null {
  if (recording === null) return null;
  return run !== null && run.meetingId === recording.meetingId ? null : recording;
}

/** The section live notes keep: "Notes: Pricing sync". */
export const liveNotesSectionTitle = (title: string): string =>
  `Notes: ${title.trim() === "" ? "Meeting" : title.trim()}`;

/** A new section's size: four columns, a screen tall. */
const LIVE_NOTES_SECTION_SIZE: RoomBoardSize = {
  w: COLUMNS * ROOM_BOARD_NOTE_SIZE.w + (COLUMNS - 1) * BOARD_TIDY_GAP + BOARD_SECTION_PADDING * 2,
  h: LIVE_NOTES_COLUMN_HEIGHT + BOARD_SECTION_TITLE_HEIGHT + BOARD_SECTION_PADDING * 2,
};

/** The section live notes put down when they start, at 0, 0, for the board to place. */
export function liveNotesSection(input: {
  readonly id: string;
  readonly title: string;
  readonly meetingId: string;
  readonly viewer: GuestId | null;
  readonly older: boolean;
}): RoomBoardNote {
  return {
    id: input.id,
    text: boardScribeText(
      liveNotesSectionTitle(input.title),
      input.older ? ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH : ROOM_BOARD_NOTE_MAX_LENGTH,
    ),
    x: 0,
    y: 0,
    ...(input.viewer === null ? {} : { guestId: input.viewer }),
    section: true,
    meetingId: input.meetingId,
    size: LIVE_NOTES_SECTION_SIZE,
  };
}

export function liveNotesStart(input: {
  readonly meetingId: string;
  readonly title: string;
  readonly sectionId: string;
  readonly now: number;
}): LiveNotesRun {
  return {
    meetingId: input.meetingId,
    title: input.title,
    sectionId: input.sectionId,
    startedAt: input.now,
    from: 0,
    askedAt: null,
    updatedAt: null,
    written: {},
    asking: false,
    finalTries: 0,
    problem: null,
    stopped: null,
  };
}

/**
 * Whether this call is still being recorded: null when Scribe says it is not, or that another
 * one is; undefined when that cannot be told yet, as before the computer answers or while Scribe
 * names no call.
 */
export function liveNotesRecording(
  session: ScribeSession | null,
  meetingId: string,
): boolean | undefined {
  if (session === null) return undefined;
  if (!session.recording) return false;
  if (session.meeting === null) return undefined;
  return session.meeting.meetingId === meetingId;
}

type LiveNotesStep =
  | { readonly kind: "wait" }
  | { readonly kind: "ask"; readonly final: boolean }
  | { readonly kind: "stop"; readonly why: LiveNotesStop };

/**
 * What live notes do now. At most one update every `LIVE_NOTES_EVERY_MS`; never a second while one
 * is on its way. When the call ends, one last update at once, tried again a minute apart a few
 * times if it is skipped, then a stop; a stop too when the section is gone or after the hard cap.
 */
export function liveNotesNext(
  run: LiveNotesRun,
  input: {
    readonly now: number;
    readonly recording: boolean | undefined;
    readonly sectionThere: boolean;
  },
): LiveNotesStep {
  if (run.stopped !== null || run.asking) return { kind: "wait" };
  if (!input.sectionThere) return { kind: "stop", why: "section_gone" };
  if (input.now - run.startedAt >= LIVE_NOTES_MAX_MS) return { kind: "stop", why: "cap" };
  const every = input.recording === false ? LIVE_NOTES_FINAL_EVERY_MS : LIVE_NOTES_EVERY_MS;
  const due = run.askedAt === null || input.now - run.askedAt >= every;
  if (input.recording === false) {
    if (run.finalTries >= LIVE_NOTES_FINAL_TRIES) return { kind: "stop", why: "ended" };
    return run.finalTries === 0 || due ? { kind: "ask", final: true } : { kind: "wait" };
  }
  return due ? { kind: "ask", final: false } : { kind: "wait" };
}

/** The run as it asks for an update. */
export const liveNotesAsking = (run: LiveNotesRun, now: number, final: boolean): LiveNotesRun => ({
  ...run,
  asking: true,
  askedAt: now,
  finalTries: run.finalTries + (final ? 1 : 0),
});

const isTask = (note: Pick<RoomBoardNote, "kind">) => note.kind === "task";

/**
 * The cards live notes wrote that are still theirs: in the section, with the words they wrote.
 * Anything else, including a card of theirs someone changed or moved out, is left out.
 */
function liveNotesOwnCards(
  run: Pick<LiveNotesRun, "sectionId" | "written">,
  board: Pick<RoomBoard, "notes">,
): ReadonlyArray<{ readonly note: RoomBoardNote; readonly written: LiveNoteWritten }> {
  const section = board.notes.find((note) => note.id === run.sectionId && note.section === true);
  if (section === undefined) return [];
  return roomSectionCards(board, section).flatMap((note) => {
    const written = run.written[note.id];
    return written !== undefined &&
      note.text === written.text &&
      isTask(note) === (written.kind === "task")
      ? [{ note, written }]
      : [];
  });
}

/**
 * What an update sends: the cards live notes wrote that are still theirs, by short names of this
 * update alone, and those names' cards. Nothing else on the board goes, not even other cards in
 * the section: what goes is only the words live notes wrote.
 */
export function liveNotesOutgoing(
  run: Pick<LiveNotesRun, "sectionId" | "written">,
  board: Pick<RoomBoard, "notes">,
): {
  readonly notes: ReadonlyArray<ScribeLiveNote>;
  readonly cardOf: Readonly<Record<string, string>>;
} {
  const own = liveNotesOwnCards(run, board).slice(0, SCRIBE_LIVE_NOTES_MAX);
  const cardOf: Record<string, string> = {};
  const notes = own.map(({ note, written }, index) => {
    const id = `c${index + 1}`;
    cardOf[id] = note.id;
    return { id, kind: written.kind, text: written.text };
  });
  return { notes, cardOf };
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

interface LiveNoteDraft {
  readonly kind: ScribeLiveNoteKind;
  readonly text: string;
  /** The card it rewrites; absent for a new one. */
  readonly current: RoomBoardNote | undefined;
}

export interface LiveNotesChanges {
  /** Cards to add or rewrite, whole. */
  readonly puts: ReadonlyArray<RoomBoardNote>;
  /** Cards of live notes' own that the update merged away. */
  readonly removes: ReadonlyArray<string>;
  /** The section, grown to hold them, when it had to grow. */
  readonly section: RoomBoardNote | null;
  readonly written: Readonly<Record<string, LiveNoteWritten>>;
  /** Notes that did not fit on the board. */
  readonly leftOut: number;
}

/**
 * The section's cards as an update left them, laid out in it: a column for each kind, decisions
 * first, each about a screen tall and the next to its right, around any card someone else put
 * there. A card whose name the update kept stays that card, if it is still live notes' own; one
 * it left out goes. Only live notes' own cards are changed or removed.
 */
export function liveNotesChanges(input: {
  readonly run: Pick<LiveNotesRun, "sectionId" | "written">;
  /** The board as it is now, which may have changed while the update ran. */
  readonly board: Pick<RoomBoard, "notes">;
  readonly notes: NonNullable<ScribeLiveNotesResult["notes"]>;
  readonly cardOf: Readonly<Record<string, string>>;
  readonly viewer: GuestId | null;
  readonly older: boolean;
  readonly cardsLeft: number;
  readonly newId: () => string;
}): LiveNotesChanges | null {
  const { board, run } = input;
  const section = board.notes.find((note) => note.id === run.sectionId && note.section === true);
  if (section === undefined) return null;
  const maxText = input.older ? ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH : ROOM_BOARD_NOTE_MAX_LENGTH;
  const maxSide = input.older ? ROOM_BOARD_LEGACY_MAX_CARD_SIZE : ROOM_BOARD_MAX_SECTION_SIZE;
  const own = new Map(liveNotesOwnCards(run, board).map((entry) => [entry.note.id, entry]));
  const area: Rect = { x: section.x, y: section.y, ...sizeOf(section) };
  const obstacles = board.notes.flatMap((note): ReadonlyArray<Rect> => {
    if (note.section === true || note.pinnedTo !== undefined || own.has(note.id)) return [];
    const rect = { x: note.x, y: note.y, ...sizeOf(note) };
    return overlaps(rect, area) ? [rect] : [];
  });

  let added = 0;
  let leftOut = 0;
  const kept = new Set<string>();
  const drafts = KINDS.flatMap((kind) =>
    input.notes.flatMap((note): ReadonlyArray<LiveNoteDraft> => {
      if (note.kind !== kind) return [];
      const text = boardScribeText(note.text, maxText);
      if (text === "") return [];
      const cardId = note.id === undefined ? undefined : input.cardOf[note.id];
      const mine = cardId === undefined ? undefined : own.get(cardId);
      // A card someone changed while the update ran is theirs now: the update's version of it goes.
      if (cardId !== undefined && mine === undefined) return [];
      if (
        mine !== undefined &&
        !kept.has(mine.note.id) &&
        isTask(mine.note) === (kind === "task")
      ) {
        kept.add(mine.note.id);
        return [{ kind, text, current: mine.note }];
      }
      if (added >= input.cardsLeft) {
        leftOut += 1;
        return [];
      }
      added += 1;
      return [{ kind, text, current: undefined }];
    }),
  );

  const left = section.x + BOARD_SECTION_PADDING;
  const top = section.y + BOARD_SECTION_PADDING + BOARD_SECTION_TITLE_HEIGHT;
  const bottom = top + LIVE_NOTES_COLUMN_HEIGHT;
  let x = left;
  let y = top;
  let columnWidth = 0;
  let lastKind: ScribeLiveNoteKind | undefined;
  let right = section.x + roomBoardNoteSize(section).w - BOARD_SECTION_PADDING;
  let lowest = top;
  const nextColumn = () => {
    x += columnWidth + BOARD_TIDY_GAP;
    y = top;
    columnWidth = 0;
  };
  const puts: Array<RoomBoardNote> = [];
  const written: Record<string, LiveNoteWritten> = {};
  for (const draft of drafts) {
    if (lastKind !== undefined && draft.kind !== lastKind && columnWidth > 0) nextColumn();
    lastKind = draft.kind;
    const shape = draft.kind === "task" ? { kind: "task" as const } : {};
    const size = roomBoardNoteSize(draft.current ?? shape);
    let spot: Rect = { x, y, ...size };
    for (let guard = 0; guard < 200; guard += 1) {
      if (spot.y + spot.h > bottom && y > top) {
        nextColumn();
        spot = { x, y, ...size };
        continue;
      }
      const blocked = obstacles.find((rect) => overlaps(spot, rect));
      if (blocked === undefined) break;
      y = blocked.y + blocked.h + BOARD_TIDY_GAP;
      spot = { x: spot.x, y, ...size };
    }
    if (spot.x + spot.w + BOARD_SECTION_PADDING - section.x > maxSide) {
      leftOut += 1;
      continue;
    }
    y = spot.y + spot.h + BOARD_TIDY_GAP;
    columnWidth = Math.max(columnWidth, spot.w);
    right = Math.max(right, spot.x + spot.w);
    lowest = Math.max(lowest, spot.y + spot.h);
    const color = COLORS[draft.kind];
    const { color: _color, ...rest }: RoomBoardNote = draft.current ?? {
      id: input.newId(),
      text: "",
      x: 0,
      y: 0,
      ...(input.viewer === null ? {} : { guestId: input.viewer }),
      ...shape,
    };
    const id = rest.id;
    const next: RoomBoardNote = {
      ...rest,
      text: draft.text,
      x: spot.x,
      y: spot.y,
      ...(color === undefined ? {} : { color }),
    };
    written[id] = { kind: draft.kind, text: draft.text };
    const current = draft.current;
    if (
      current === undefined ||
      current.text !== next.text ||
      current.x !== next.x ||
      current.y !== next.y ||
      current.color !== next.color
    ) {
      puts.push(next);
    }
  }

  const removes = [...own.keys()].filter((id) => !kept.has(id));
  const size = roomBoardNoteSize(section);
  const wanted = {
    w: Math.min(maxSide, Math.max(size.w, right + BOARD_SECTION_PADDING - section.x)),
    h: Math.min(maxSide, Math.max(size.h, lowest + BOARD_SECTION_PADDING - section.y)),
  };
  return {
    puts,
    removes,
    // A locked section keeps its size: the cards that do not fit run past its edge.
    section:
      section.locked === true || (wanted.w === size.w && wanted.h === size.h)
        ? null
        : { ...section, size: wanted },
    written,
    leftOut,
  };
}

/**
 * What the person's agent did, for its cursor: each card live notes added or reworded, in the
 * order they are laid out. A card only moved to make room is not one.
 */
export function liveNotesAgentSteps(
  boxId: string,
  board: Pick<RoomBoard, "notes">,
  puts: ReadonlyArray<RoomBoardNote>,
): ReadonlyArray<AgentStep> {
  return puts.flatMap((note): ReadonlyArray<AgentStep> => {
    const was = board.notes.find((candidate) => candidate.id === note.id);
    const ref = roomBoardNoteRef(note.id);
    if (was === undefined) return [{ boxId, kind: "added", ref }];
    return was.text !== note.text || was.color !== note.color
      ? [{ boxId, kind: "changed", ref }]
      : [];
  });
}

const sizeOf = (note: RoomBoardNote) => {
  const size = roomBoardNoteSize(note);
  return { w: size.w, h: size.h };
};

/** The run once its update answered, or its computer did not. */
export function liveNotesAnswered(
  run: LiveNotesRun,
  answer:
    | { readonly kind: "offline" }
    | {
        readonly kind: "answer";
        readonly result: Pick<ScribeLiveNotesResult, "status" | "next">;
        readonly changes: LiveNotesChanges | null;
        readonly now: number;
      },
): LiveNotesRun {
  const settled = { ...run, asking: false };
  if (answer.kind === "offline") return { ...settled, problem: "offline" };
  const { result, changes } = answer;
  const next = { ...settled, from: result.next };
  // Skipped without running the agent: tried again soon, so notes follow the talk closely.
  const soon =
    run.finalTries === 0 ? { askedAt: answer.now - LIVE_NOTES_EVERY_MS + LIVE_NOTES_RETRY_MS } : {};
  // The last update read what was left: live notes are done.
  const ended = run.finalTries > 0 ? { stopped: "ended" as const } : {};
  switch (result.status) {
    case "updated":
      if (changes === null) return { ...next, stopped: "section_gone" };
      return {
        ...next,
        written: changes.written,
        updatedAt: answer.now,
        problem: changes.leftOut > 0 ? "full" : null,
        ...ended,
      };
    case "quiet":
      return { ...next, ...soon, problem: null, ...ended };
    case "busy":
      return { ...next, ...soon, problem: "busy" };
    case "failed":
      return { ...next, problem: "failed" };
    case "unavailable":
      return { ...next, stopped: "unavailable" };
    case "no_meeting":
      return { ...next, stopped: "no_meeting" };
  }
}
