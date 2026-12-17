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
import { liveNotesName } from "@t3tools/shared/scribeLiveNotes";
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
/**
 * An update that has not answered for this long is given up on, and the next one asked. The
 * person's computer gives up on a run after 3 minutes.
 */
export const LIVE_NOTES_GIVE_UP_MS = 4 * 60_000;
/** After this many updates in a row that did not work, they are tried a minute apart and said so. */
export const LIVE_NOTES_FAILS_SHOWN = 3;
/** How long Scribe says a call is not recording before it counts as ended: a pause is not. */
export const LIVE_NOTES_PAUSE_MS = 30_000;
/** How long live notes run on a call Scribe has heard nothing of before they say so. */
export const LIVE_NOTES_QUIET_MS = 3 * 60_000;
/**
 * A read this long left more to read. One read is at most 60 KB of transcript, cut at a line
 * (`SCRIBE_TRANSCRIPT_PART_BYTES` on the person's computer).
 */
export const LIVE_NOTES_READ_FULL = 55_000;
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
  "unfinished",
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
  /** How many updates in a row did not work, or were not answered. */
  readonly failures: number;
  /** When Scribe was first seen not recording the call, while it has not recorded since. */
  readonly pausedAt: number | null;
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
      failures: Schema.optional(Schema.Number),
      pausedAt: Schema.optional(Schema.NullOr(Schema.Number)),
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
  failures: kept.failures ?? 0,
  pausedAt: kept.pausedAt ?? null,
  asking: false,
  problem: null,
});

/**
 * Scribe records another call than the run's while the run still goes: the run's call is over,
 * and it owes its last update before the new call's notes start.
 */
export const liveNotesAnotherCall = (
  run: Pick<LiveNotesRun, "meetingId" | "stopped"> | null,
  recording: Pick<BoardPromptMeeting, "meetingId"> | null,
): boolean =>
  run !== null &&
  recording !== null &&
  run.stopped === null &&
  run.meetingId !== recording.meetingId;

/**
 * The call live notes start on by themselves, when the person turned them on for this board:
 * the one Scribe records now, unless live notes already ran for it here. A call they stopped
 * stays stopped. A new call waits while the last call's run still goes, so that run's last
 * update is not lost.
 */
export function liveNotesToStart(
  run: Pick<LiveNotesRun, "meetingId" | "stopped"> | null,
  recording: BoardPromptMeeting | null,
): BoardPromptMeeting | null {
  if (recording === null || liveNotesAnotherCall(run, recording)) return null;
  return run !== null && run.meetingId === recording.meetingId ? null : recording;
}

/** The section live notes keep: "Notes: Pricing sync". */
const liveNotesSectionTitle = (title: string): string =>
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

/**
 * A new run. One for the call the last run was for reads on from where that one stopped, and
 * keeps its requests, so the call's cap holds.
 */
export function liveNotesStart(input: {
  readonly meetingId: string;
  readonly title: string;
  readonly sectionId: string;
  readonly now: number;
  readonly previous?: Pick<LiveNotesRun, "meetingId" | "from" | "calls"> | null;
}): LiveNotesRun {
  const same = input.previous?.meetingId === input.meetingId ? input.previous : null;
  return {
    meetingId: input.meetingId,
    title: input.title,
    sectionId: input.sectionId,
    startedAt: input.now,
    from: same?.from ?? 0,
    askedAt: null,
    updatedAt: null,
    written: {},
    asking: false,
    finalTries: 0,
    failures: 0,
    pausedAt: null,
    problem: null,
    stopped: null,
    ...(same?.calls === undefined ? {} : { calls: same.calls }),
  };
}

/**
 * The run as Scribe now says of its call. Not recording marks when that began; recording again
 * clears it and any last update begun, and reopens a run that ended. The same run when nothing
 * changed.
 */
export function liveNotesSeen(
  run: LiveNotesRun,
  recording: boolean | undefined,
  now: number,
): LiveNotesRun {
  if (recording === false) {
    return run.stopped === null && run.pausedAt === null ? { ...run, pausedAt: now } : run;
  }
  if (recording !== true) return run;
  if (run.stopped === "ended" || run.stopped === "unfinished") {
    return { ...run, stopped: null, finalTries: 0, pausedAt: null, askedAt: null };
  }
  if (run.stopped !== null || (run.pausedAt === null && run.finalTries === 0)) return run;
  return { ...run, pausedAt: null, finalTries: 0 };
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

/** The note-taker's own name as live notes are given it, cut to fit; undefined for none. */
export const liveNotesNoteTaker = (name: string | undefined): string | undefined => {
  const named = name === undefined ? "" : liveNotesName(name);
  return named === "" ? undefined : named;
};

/**
 * Scribe heard more of the call than the run read: worth a look now, not at the next timer, which
 * a hidden tab slows. `liveNotesNext` still keeps updates apart.
 */
export const liveNotesHeardMore = (
  run: Pick<LiveNotesRun, "from"> | null,
  heard: number | undefined,
): boolean => run !== null && heard !== undefined && heard > run.from;

/**
 * Live notes have run for a while and Scribe has heard nothing of the call: nothing was read, and
 * nothing waits to be. Said quietly, as a muted microphone looks the same as a broken one.
 */
export const liveNotesNothingHeard = (
  run: Pick<LiveNotesRun, "stopped" | "from" | "updatedAt" | "startedAt">,
  heard: number | undefined,
  now: number,
): boolean =>
  run.stopped === null &&
  run.from === 0 &&
  run.updatedAt === null &&
  (heard ?? 0) === 0 &&
  now - run.startedAt >= LIVE_NOTES_QUIET_MS;

/** The call ended with no transcript at all: its section stays on the board, empty. */
export const liveNotesEndedEmpty = (
  run: Pick<LiveNotesRun, "stopped" | "from" | "written">,
): boolean => run.stopped === "ended" && run.from === 0 && Object.keys(run.written).length === 0;

/**
 * Why live notes cannot be turned on here, for their switch: one sentence with what to do. Null
 * when they can.
 */
export function liveNotesUnavailable(input: {
  /** The computer's name, as the person gave it. */
  readonly computer: string;
  readonly connected: boolean;
  /** Its Tinkjam Sync takes live notes. */
  readonly takesLiveNotes: boolean;
  /** The person's agent is on this board. */
  readonly agent: boolean;
  /** Whether Scribe has run on that computer, once it said. */
  readonly scribe: boolean | undefined;
}): string | null {
  const name = input.computer.trim() || "your computer";
  if (!input.connected) return `Open Tinkjam Sync on ${name} to take live notes.`;
  if (!input.takesLiveNotes) return `Update Tinkjam Sync on ${name} to take live notes.`;
  if (!input.agent) return "Bring your agent to this board to take live notes.";
  if (input.scribe === false) {
    return `Scribe was not found on ${name}. Install Scribe there, or set its folder under Recent.`;
  }
  return null;
}

type LiveNotesStep =
  | { readonly kind: "wait" }
  | { readonly kind: "ask"; readonly final: boolean }
  | { readonly kind: "stop"; readonly why: LiveNotesStop };

/**
 * What live notes do now. One update every `LIVE_NOTES_EVERY_MS` at most, and no second while one
 * is on its way for less than `LIVE_NOTES_GIVE_UP_MS`. Once the call has not recorded for
 * `LIVE_NOTES_PAUSE_MS`, or `another` records, one last update, tried again a few times a minute
 * apart (once with `another`), then a stop as unfinished. A stop too with no section, or at the cap.
 */
export function liveNotesNext(
  run: LiveNotesRun,
  input: {
    readonly now: number;
    readonly recording: boolean | undefined;
    readonly sectionThere: boolean;
    /** Scribe records another call now: see `liveNotesAnotherCall`. */
    readonly another?: boolean;
  },
): LiveNotesStep {
  if (run.stopped !== null) return { kind: "wait" };
  const givenUp =
    run.asking && run.askedAt !== null && input.now - run.askedAt >= LIVE_NOTES_GIVE_UP_MS;
  if (run.asking && !givenUp) return { kind: "wait" };
  if (!input.sectionThere) return { kind: "stop", why: "section_gone" };
  if (input.now - run.startedAt >= LIVE_NOTES_MAX_MS) return { kind: "stop", why: "cap" };
  const another = input.another === true;
  const ended =
    another ||
    (input.recording === false &&
      run.pausedAt !== null &&
      input.now - run.pausedAt >= LIVE_NOTES_PAUSE_MS);
  // Updates that keep failing are tried less often: each may run the agent on the person's plan.
  const slow = ended || run.failures >= LIVE_NOTES_FAILS_SHOWN;
  const every = slow ? LIVE_NOTES_FINAL_EVERY_MS : LIVE_NOTES_EVERY_MS;
  const due = run.askedAt === null || input.now - run.askedAt >= every;
  if (ended) {
    if (run.finalTries >= (another ? 1 : LIVE_NOTES_FINAL_TRIES)) {
      return { kind: "stop", why: "unfinished" };
    }
    return run.finalTries === 0 || due ? { kind: "ask", final: true } : { kind: "wait" };
  }
  return due ? { kind: "ask", final: false } : { kind: "wait" };
}

/**
 * Whether an answer is to an update that was given up on, with a later one asked since: it is
 * dropped, as the later one's answer is the section now.
 */
export const liveNotesSuperseded = (
  now: Pick<LiveNotesRun, "askedAt">,
  asked: Pick<LiveNotesRun, "askedAt">,
): boolean => now.askedAt !== null && asked.askedAt !== null && now.askedAt > asked.askedAt;

/** The run as it asks for an update. One still on its way counts as not answered. */
export const liveNotesAsking = (run: LiveNotesRun, now: number, final: boolean): LiveNotesRun => ({
  ...run,
  asking: true,
  askedAt: now,
  finalTries: run.finalTries + (final ? 1 : 0),
  ...(run.asking ? { failures: run.failures + 1, problem: "offline" as const } : {}),
});

const isTask = (note: Pick<RoomBoardNote, "kind">) => note.kind === "task";

/**
 * Whether a card is as live notes wrote it: the same words and kind, their colour, and nothing a
 * person sets on a task or note. Any of those changed makes it that person's.
 */
const untouched = (note: RoomBoardNote, written: LiveNoteWritten) =>
  note.text === written.text &&
  isTask(note) === (written.kind === "task") &&
  note.color === COLORS[written.kind] &&
  note.assignee === undefined &&
  note.status === undefined &&
  note.done === undefined &&
  note.due === undefined &&
  note.priority === undefined &&
  note.mentions === undefined;

/**
 * The cards live notes wrote that are still theirs: in the section, untouched. Anything else,
 * including a card of theirs someone changed or moved out, is left out.
 */
function liveNotesOwnCards(
  run: Pick<LiveNotesRun, "sectionId" | "written">,
  board: Pick<RoomBoard, "notes">,
): ReadonlyArray<{ readonly note: RoomBoardNote; readonly written: LiveNoteWritten }> {
  const section = board.notes.find((note) => note.id === run.sectionId && note.section === true);
  if (section === undefined) return [];
  return roomSectionCards(board, section).flatMap((note) => {
    const written = run.written[note.id];
    return written !== undefined && untouched(note, written) ? [{ note, written }] : [];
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
  /** Always none: a card an update leaves out stays, as a merge cannot be told from a slip. */
  readonly removes: ReadonlyArray<string>;
  /** The section, grown to hold them, when it had to grow. */
  readonly section: RoomBoardNote | null;
  readonly written: Readonly<Record<string, LiveNoteWritten>>;
  /** Notes that did not fit on the board. */
  readonly leftOut: number;
}

/**
 * The section's cards as an update left them: a column a kind, decisions first, each a screen
 * tall, around anyone else's cards. Only live notes' own cards change; one the update left out
 * stays as it was, and new ones stop at the section's cap.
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

  const kept = new Set<string>();
  const resolved = KINDS.flatMap((kind) =>
    input.notes.flatMap((note): ReadonlyArray<LiveNoteDraft> => {
      if (note.kind !== kind) return [];
      const text = boardScribeText(note.text, maxText);
      if (text === "") return [];
      const cardId = note.id === undefined ? undefined : input.cardOf[note.id];
      const mine = cardId === undefined ? undefined : own.get(cardId);
      // A card someone changed while the update ran is theirs now: the update's version of it goes.
      if (cardId !== undefined && mine === undefined) return [];
      if (mine !== undefined && !kept.has(mine.note.id)) {
        kept.add(mine.note.id);
        return [{ kind, text, current: mine.note }];
      }
      return [{ kind, text, current: undefined }];
    }),
  );
  const stays = [...own.values()].flatMap(({ note, written }): ReadonlyArray<LiveNoteDraft> =>
    kept.has(note.id) ? [] : [{ kind: written.kind, text: written.text, current: note }],
  );
  let room = Math.max(
    0,
    Math.min(input.cardsLeft, SCRIBE_LIVE_NOTES_MAX - kept.size - stays.length),
  );
  let leftOut = 0;
  const drafts = [...resolved, ...stays]
    .filter((draft) => {
      if (draft.current !== undefined) return true;
      if (room === 0) {
        leftOut += 1;
        return false;
      }
      room -= 1;
      return true;
    })
    .toSorted((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));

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
    const color = COLORS[draft.kind];
    // A card the update moved to another kind becomes a task, or stops being one, in place.
    const {
      kind: _kind,
      color: _color,
      ...rest
    } = draft.current ?? {
      id: "",
      text: "",
      x: 0,
      y: 0,
      ...(input.viewer === null ? {} : { guestId: input.viewer }),
    };
    const shaped: RoomBoardNote = {
      ...rest,
      ...shape,
      text: draft.text,
      ...(color === undefined ? {} : { color }),
    };
    const size = roomBoardNoteSize(shaped);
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
    const id = draft.current?.id ?? input.newId();
    const next: RoomBoardNote = { ...shaped, id, x: spot.x, y: spot.y };
    written[id] = { kind: draft.kind, text: draft.text };
    const was = draft.current;
    if (
      was === undefined ||
      was.text !== next.text ||
      was.kind !== next.kind ||
      was.x !== next.x ||
      was.y !== next.y ||
      was.color !== next.color
    ) {
      puts.push(next);
    }
  }

  const size = roomBoardNoteSize(section);
  const wanted = {
    w: Math.min(maxSide, Math.max(size.w, right + BOARD_SECTION_PADDING - section.x)),
    h: Math.min(maxSide, Math.max(size.h, lowest + BOARD_SECTION_PADDING - section.y)),
  };
  return {
    puts,
    removes: [],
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
  if (answer.kind === "offline") {
    return { ...settled, problem: "offline", failures: run.failures + 1 };
  }
  const { result, changes } = answer;
  const next = { ...settled, from: result.next, failures: 0 };
  // Skipped without running the agent: tried again soon, so notes follow the talk closely.
  const soon =
    run.finalTries === 0 ? { askedAt: answer.now - LIVE_NOTES_EVERY_MS + LIVE_NOTES_RETRY_MS } : {};
  // The last update read what was left: live notes are done. One that read a whole part has more
  // to read, and asks again at once.
  const read = result.next >= run.from ? result.next - run.from : result.next;
  const ended =
    run.finalTries === 0
      ? {}
      : read >= LIVE_NOTES_READ_FULL
        ? { finalTries: 0 }
        : { stopped: "ended" as const };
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
      return { ...next, problem: "failed", failures: run.failures + 1 };
    case "unavailable":
      return { ...next, stopped: "unavailable" };
    case "no_meeting":
      return { ...next, stopped: "no_meeting" };
  }
}
