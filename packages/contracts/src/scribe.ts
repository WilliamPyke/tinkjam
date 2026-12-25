import * as Schema from "effect/Schema";

import { NonNegativeInt, ThreadId } from "./baseSchemas.ts";

/** How many recent meetings one listing gives. */
export const SCRIBE_MEETINGS_MAX = 50;
/** An enhanced note longer than this is not read: Scribe writes a few thousand characters. */
export const SCRIBE_NOTE_MAX_CHARS = 200_000;
/** How many meetings one prompt takes. */
export const SCRIBE_PROMPT_MEETINGS_MAX = 3;

/** What a prompt is refused with when a meeting that goes with it cannot be read here. */
export const SCRIBE_MEETING_GONE =
  "This meeting is not in Scribe on the computer that runs this agent, or Scribe has not enhanced it yet.";

const Bounded = (max: number) => Schema.String.check(Schema.isMaxLength(max));

/** A call's `meeting_id` as Scribe writes it into every file of the call: it outlasts a rename. */
export const ScribeMeetingId = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(128),
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
);
export type ScribeMeetingId = typeof ScribeMeetingId.Type;

/** A call in the Scribe folder of this computer, read from its files' frontmatter alone. */
export const ScribeMeeting = Schema.Struct({
  meetingId: ScribeMeetingId,
  title: Bounded(300),
  /** The call's day, `YYYY-MM-DD`, or empty when its files carry none. */
  date: Bounded(10),
  /** When it started, as Scribe wrote it, or empty. */
  started: Bounded(64),
  /** Display names only. */
  participants: Schema.Array(Bounded(200)).check(Schema.isMaxLength(50)),
  /** Scribe wrote its enhanced note, which is what goes on a board. */
  enhanced: Schema.Boolean,
  /** Its transcript is finished: nothing is recording into it. */
  finished: Schema.Boolean,
});
export type ScribeMeeting = typeof ScribeMeeting.Type;

/** The folder of the Scribe folder that holds a shared note: one name, never a path. */
export const ScribeSharedNoteId = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(255),
  Schema.isPattern(/^[^./\\\u0000-\u001F][^/\\\u0000-\u001F]*$/),
);
export type ScribeSharedNoteId = typeof ScribeSharedNoteId.Type;

/**
 * A note the person shares with others in Scribe that is not a call they recorded: one they
 * joined from a link, or one of their own with no recording. Read from its frontmatter alone.
 */
export const ScribeSharedNote = Schema.Struct({
  noteId: ScribeSharedNoteId,
  title: Bounded(300),
  /** Its day, `YYYY-MM-DD`, or empty when its files carry none. */
  date: Bounded(10),
  /** Display names only. */
  participants: Schema.Array(Bounded(200)).check(Schema.isMaxLength(50)),
});
export type ScribeSharedNote = typeof ScribeSharedNote.Type;

export const ScribeMeetingsListResult = Schema.Struct({
  /** The Scribe folder is on this computer. False is an answer, not a failure. */
  found: Schema.Boolean,
  /** Newest first. */
  meetings: Schema.Array(ScribeMeeting).check(Schema.isMaxLength(SCRIBE_MEETINGS_MAX)),
  /**
   * The shared notes there, newest first. Absent from an earlier Tinkjam Sync, which also has no
   * `scribe.readSharedNote`.
   */
  shared: Schema.optional(
    Schema.Array(ScribeSharedNote).check(Schema.isMaxLength(SCRIBE_MEETINGS_MAX)),
  ),
});
export type ScribeMeetingsListResult = typeof ScribeMeetingsListResult.Type;

export const ScribeMeetingReadInput = Schema.Struct({ meetingId: ScribeMeetingId });
export type ScribeMeetingReadInput = typeof ScribeMeetingReadInput.Type;

export const ScribeMeetingReadResult = Schema.Struct({
  /** Null when this computer has no such call. */
  meeting: Schema.NullOr(ScribeMeeting),
  /** Its enhanced note's markdown; null while it has none, or one too long to read. */
  note: Schema.NullOr(Bounded(SCRIBE_NOTE_MAX_CHARS)),
});
export type ScribeMeetingReadResult = typeof ScribeMeetingReadResult.Type;

export const ScribeSharedNoteReadInput = Schema.Struct({ noteId: ScribeSharedNoteId });
export type ScribeSharedNoteReadInput = typeof ScribeSharedNoteReadInput.Type;

export const ScribeSharedNoteReadResult = Schema.Struct({
  /** Null when this computer has no such shared note. */
  note: Schema.NullOr(ScribeSharedNote),
  /**
   * Its markdown as this computer's Scribe last saved it, without what Scribe keeps to the person
   * alone (a "Note to Self" section); null when it cannot be read, or is too long.
   */
  text: Schema.NullOr(Bounded(SCRIBE_NOTE_MAX_CHARS)),
  /** `text` is the note Scribe wrote from it, rather than what people typed. */
  enhanced: Schema.Boolean,
});
export type ScribeSharedNoteReadResult = typeof ScribeSharedNoteReadResult.Type;

/** What Scribe is doing on this computer, as its session file says. */
export const ScribeSession = Schema.Struct({
  /** Scribe has run here: its session file is there. */
  found: Schema.Boolean,
  /** A meeting is being recorded now. A dictation is not a meeting. */
  recording: Schema.Boolean,
  /** The call being recorded, or the last one recorded when idle. Null when it is not a call. */
  meeting: Schema.NullOr(ScribeMeeting),
  /** When the last session ended, as Scribe wrote it. Present only when idle. */
  endedAt: Schema.optional(Bounded(64)),
  /** When the call being recorded started, as Scribe wrote it. Present only while recording. */
  startedAt: Schema.optional(Bounded(64)),
  /** Scribe's folder is on this computer. Absent from an earlier Tinkjam Sync. */
  folder: Schema.optional(Schema.Boolean),
  /**
   * Goes up each time Scribe's folder changes while the session is listened to, so a listing of
   * it can be read again. Absent from an earlier Tinkjam Sync.
   */
  folderVersion: Schema.optional(NonNegativeInt),
  /**
   * While a call records: how many bytes of transcript follow its frontmatter, the same count as
   * live notes' `from` and `next`. Grows as people talk. Absent when it cannot be read, and from
   * an earlier Tinkjam Sync.
   */
  heard: Schema.optional(NonNegativeInt),
});
export type ScribeSession = typeof ScribeSession.Type;

export const ScribeSessionSubscribeInput = Schema.Struct({});
export type ScribeSessionSubscribeInput = typeof ScribeSessionSubscribeInput.Type;

/** How many cards a section of live notes holds. */
export const SCRIBE_LIVE_NOTES_MAX = 40;
/** How long one live note's words are. A card shows about this much. */
export const SCRIBE_LIVE_NOTE_MAX_CHARS = 200;

/** What a live note is: each kind is a column of its section. */
export const ScribeLiveNoteKind = Schema.Literals(["decision", "task", "question", "point"]);
export type ScribeLiveNoteKind = typeof ScribeLiveNoteKind.Type;

/** One card of a section of live notes, as live notes last wrote it. */
export const ScribeLiveNote = Schema.Struct({
  /** A short name the browser gives the card for this update alone. */
  id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(16)),
  kind: ScribeLiveNoteKind,
  text: Bounded(SCRIBE_LIVE_NOTE_MAX_CHARS),
});
export type ScribeLiveNote = typeof ScribeLiveNote.Type;

/** How many requests from one call a person's agent runs, at most. */
export const SCRIBE_CALL_REQUESTS_PER_CALL_MAX = 20;
/** How many requests one update of live notes passes on, at most. */
export const SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX = 5;
/** How long the words quoted from the call are, at most. */
export const SCRIBE_CALL_REQUEST_QUOTE_MAX_CHARS = 400;
/** How long what the agent is asked to do is, at most. */
export const SCRIBE_CALL_REQUEST_ASK_MAX_CHARS = 300;

/**
 * Something said in a call that asks for work on the board, as live notes found it. Only the
 * agent's owner, who turned this on for the board, runs it; its words come from the transcript.
 */
export const ScribeCallRequest = Schema.Struct({
  /**
   * Where the line it was said in starts, in bytes after the transcript's frontmatter (from the
   * top of the file on older computers). Names the request while the transcript is not written
   * again: one found again by a later update is the same one.
   */
  at: NonNegativeInt,
  /**
   * When in the call that line was said, as the transcript has it (`00:03:05`). With `speaker`,
   * names the request after Scribe writes the transcript again. Absent from older computers.
   */
  time: Schema.optional(Bounded(16)),
  /** Who said it, as the transcript labels them: a name, `Me`, or `Speaker 2`. */
  speaker: Bounded(100),
  /** Their words, as the transcript has them. */
  quote: Bounded(SCRIBE_CALL_REQUEST_QUOTE_MAX_CHARS),
  /** What to do on the board, in a line, with what from the call it needs. */
  ask: Bounded(SCRIBE_CALL_REQUEST_ASK_MAX_CHARS),
});
export type ScribeCallRequest = typeof ScribeCallRequest.Type;

/**
 * One update of live notes for a call being recorded. Sent by the person's own browser, with
 * only the cards that live notes wrote and that nobody changed since: never other cards.
 */
export const ScribeLiveNotesInput = Schema.Struct({
  /** The thread on this computer that the person's agent on the board runs from. */
  threadId: ThreadId,
  meetingId: ScribeMeetingId,
  /** Where in the transcript the last update stopped reading, from the last answer; 0 at first. */
  from: NonNegativeInt,
  /** The call ended: read what is left, however little. */
  final: Schema.Boolean,
  notes: Schema.Array(ScribeLiveNote).check(Schema.isMaxLength(SCRIBE_LIVE_NOTES_MAX)),
  /**
   * Also find requests for the board made in the call. Sent only to a computer whose
   * capabilities include `scribeCallRequests`, for a person who turned it on for the board.
   */
  requests: Schema.optional(Schema.Boolean),
  /**
   * The note-taker's own name on the board, so live notes know who `Me` in the transcript is.
   * Ignored by an earlier Tinkjam Sync.
   */
  noteTaker: Schema.optional(Bounded(80)),
});
export type ScribeLiveNotesInput = typeof ScribeLiveNotesInput.Type;

export const ScribeLiveNotesResult = Schema.Struct({
  /**
   * `updated`: `notes` is the section now. `quiet`: too little was said since to update.
   * `busy`: the person's agent is working for them, so this update was skipped.
   * `unavailable`: that agent's kind cannot run with every tool off, or the thread is gone.
   * `no_meeting`: this computer has no transcript of the call. `failed`: the run wrote nothing usable.
   */
  status: Schema.Literals(["updated", "quiet", "busy", "unavailable", "no_meeting", "failed"]),
  /** Where the next update starts reading. */
  next: NonNegativeInt,
  /** With `updated`. Each keeps the `id` of a card it was given, or has none when it is new. */
  notes: Schema.optional(
    Schema.Array(
      Schema.Struct({
        id: Schema.optional(ScribeLiveNote.fields.id),
        kind: ScribeLiveNoteKind,
        text: ScribeLiveNote.fields.text,
      }),
    ).check(Schema.isMaxLength(SCRIBE_LIVE_NOTES_MAX)),
  ),
  /** With `updated`, when requests were asked for: those made in what was read, oldest first. */
  requests: Schema.optional(
    Schema.Array(ScribeCallRequest).check(Schema.isMaxLength(SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX)),
  ),
});
export type ScribeLiveNotesResult = typeof ScribeLiveNotesResult.Type;

export const ScribeRecordInput = Schema.Struct({
  /** A call in the room, recorded from the microphone alone, rather than a call on this computer. */
  inPerson: Schema.optional(Schema.Boolean),
});
export type ScribeRecordInput = typeof ScribeRecordInput.Type;

export const ScribeStopRecordingInput = Schema.Struct({});
export type ScribeStopRecordingInput = typeof ScribeStopRecordingInput.Type;

/**
 * What asking Scribe to start or stop recording came to, as its session file then said.
 * `recording` and `stopped`: it did. `no_scribe`: Scribe's app is not on this computer.
 * `did_not_start`: Scribe did not do it in time. `already_recording` and `not_recording`: there
 * was nothing to do.
 */
export const ScribeRecordResult = Schema.Struct({
  status: Schema.Literals([
    "recording",
    "stopped",
    "no_scribe",
    "did_not_start",
    "already_recording",
    "not_recording",
  ]),
});
export type ScribeRecordResult = typeof ScribeRecordResult.Type;
