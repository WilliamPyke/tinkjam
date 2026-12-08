import * as Schema from "effect/Schema";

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

export const ScribeMeetingsListResult = Schema.Struct({
  /** The Scribe folder is on this computer. False is an answer, not a failure. */
  found: Schema.Boolean,
  /** Newest first. */
  meetings: Schema.Array(ScribeMeeting).check(Schema.isMaxLength(SCRIBE_MEETINGS_MAX)),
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
});
export type ScribeSession = typeof ScribeSession.Type;

export const ScribeSessionSubscribeInput = Schema.Struct({});
export type ScribeSessionSubscribeInput = typeof ScribeSessionSubscribeInput.Type;
