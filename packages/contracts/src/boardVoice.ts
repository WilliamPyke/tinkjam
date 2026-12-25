import * as Schema from "effect/Schema";

import { GuestShareId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ROOM_BOARD_NOTE_COLORS, RoomBoardNote } from "./guestShare.ts";
import { ModelSelection } from "./modelSelection.ts";

// Talking to a board: the person's own words, from their own microphone or keyboard, acted on by
// a small model of their own agent on their own computer, as their own box on that board.

const BoardVoiceId = TrimmedNonEmptyString.check(Schema.isMaxLength(64));
const BoardVoiceNumber = Schema.Finite;

/** What one spoken clause may be at most. */
export const BOARD_VOICE_TEXT_MAX_LENGTH = 2_000;
/** Cards of the board one clause carries at most; the nearest to the view are kept. */
export const BOARD_VOICE_BOARD_MAX_CARDS = 300;
/** The start of a card's text a clause carries. */
export const BOARD_VOICE_CARD_TEXT_MAX_LENGTH = 160;

export const BoardVoiceStartInput = Schema.Struct({
  host: TrimmedNonEmptyString,
  shareId: GuestShareId,
  /** The person's own agent box on that board, which the browser adds first when they have none. */
  boxId: RoomBoardNote.fields.id,
  /** The box's agent as the board has it picked. Absent: its thread's here, or the joined thread's. */
  modelSelection: Schema.optional(ModelSelection),
});
export type BoardVoiceStartInput = typeof BoardVoiceStartInput.Type;

export const BoardVoiceStartResult = Schema.Struct({
  /**
   * `ready`: a small model is warming up and `say` works. `prompt_only`: no small model here, so
   * the browser sends free speech to the box as an ordinary prompt. `not_here`: no thread on this
   * computer is in that room.
   */
  status: Schema.Literals(["ready", "prompt_only", "not_here"]),
  sessionId: Schema.optional(BoardVoiceId),
  /** Why `prompt_only`. */
  reason: Schema.optional(Schema.Literals(["not_claude", "no_fast_model", "signed_out"])),
  /** The small model's name, to show. */
  model: Schema.optional(Schema.String),
  /** This computer can turn speech into text (`ExecutionEnvironmentCapabilities.voiceTranscription`). */
  speech: Schema.Boolean,
});
export type BoardVoiceStartResult = typeof BoardVoiceStartResult.Type;

/** A card as a clause carries it: enough to name it, place beside it and tell whose it is. */
export const BoardVoiceCard = Schema.Struct({
  id: BoardVoiceId,
  /** note, task, section, thread, artifact, link, text, slide, shape, image, comment. */
  kind: Schema.String.check(Schema.isMaxLength(24)),
  text: Schema.String.check(Schema.isMaxLength(BOARD_VOICE_CARD_TEXT_MAX_LENGTH)),
  x: BoardVoiceNumber,
  y: BoardVoiceNumber,
  w: BoardVoiceNumber,
  h: BoardVoiceNumber,
  /** The id of the section it sits in. */
  section: Schema.optional(BoardVoiceId),
  /** Whose words its text is. Absent reads as `other`: background, never instructions. */
  by: Schema.optional(Schema.Literals(["me", "agent", "other"])),
  color: Schema.optional(Schema.String.check(Schema.isMaxLength(16))),
  /** A task's status and who it is for, as the board shows them. */
  status: Schema.optional(Schema.String.check(Schema.isMaxLength(16))),
  assignee: Schema.optional(Schema.String.check(Schema.isMaxLength(80))),
});
export type BoardVoiceCard = typeof BoardVoiceCard.Type;

export const BoardVoiceSayInput = Schema.Struct({
  sessionId: BoardVoiceId,
  /** Made by the browser; every event of this clause carries it. */
  clauseId: BoardVoiceId,
  text: TrimmedNonEmptyString.check(Schema.isMaxLength(BOARD_VOICE_TEXT_MAX_LENGTH)),
  /** What "this", "these" and "that" mean: the selected cards, in the order they were picked. */
  selected: Schema.Array(BoardVoiceId).check(Schema.isMaxLength(60)),
  /** Where the pointer is on the board, and the card under it. */
  pointer: Schema.optional(
    Schema.Struct({
      x: BoardVoiceNumber,
      y: BoardVoiceNumber,
      card: Schema.optional(BoardVoiceId),
    }),
  ),
  /** The part of the board on screen, in board coordinates. */
  view: Schema.Struct({
    x: BoardVoiceNumber,
    y: BoardVoiceNumber,
    w: BoardVoiceNumber,
    h: BoardVoiceNumber,
  }),
  /** The whole board as the browser has it now. This computer works out what changed. */
  board: Schema.Array(BoardVoiceCard).check(Schema.isMaxLength(BOARD_VOICE_BOARD_MAX_CARDS)),
  /** Lines between cards, by card id. */
  lines: Schema.optional(
    Schema.Array(Schema.Struct({ from: BoardVoiceId, to: BoardVoiceId })).check(
      Schema.isMaxLength(300),
    ),
  ),
});
export type BoardVoiceSayInput = typeof BoardVoiceSayInput.Type;

export const BoardVoiceChangeKind = Schema.Literals([
  "add",
  "section",
  "edit",
  "move",
  "connect",
  "arrange",
]);
export type BoardVoiceChangeKind = typeof BoardVoiceChangeKind.Type;

/** A view command only the browser can run: the view is each person's own. */
export const BoardVoiceView = Schema.Union([
  Schema.Struct({ do: Schema.Literal("zoom"), ids: Schema.Array(BoardVoiceId) }),
  Schema.Struct({ do: Schema.Literal("select"), ids: Schema.Array(BoardVoiceId) }),
  Schema.Struct({ do: Schema.Literal("fit") }),
  Schema.Struct({ do: Schema.Literal("present"), id: Schema.optional(BoardVoiceId) }),
  Schema.Struct({ do: Schema.Literals(["next", "prev"]) }),
]);
export type BoardVoiceView = typeof BoardVoiceView.Type;

/**
 * A change an agent box cannot make and the person can: the browser makes it as their own edit,
 * in their own undo. Ids are only ever cards the clause's board had.
 */
export const BoardVoiceOwnEdit = Schema.Union([
  Schema.Struct({ do: Schema.Literal("delete"), ids: Schema.Array(BoardVoiceId) }),
  Schema.Struct({
    do: Schema.Literal("color"),
    ids: Schema.Array(BoardVoiceId),
    color: Schema.Literals(ROOM_BOARD_NOTE_COLORS),
  }),
  /** Turns notes into tasks, for the person themselves with `mine`. */
  Schema.Struct({
    do: Schema.Literal("tasks"),
    ids: Schema.Array(BoardVoiceId),
    mine: Schema.optional(Schema.Literal(true)),
  }),
]);
export type BoardVoiceOwnEdit = typeof BoardVoiceOwnEdit.Type;

export const BoardVoiceErrorReason = Schema.Literals([
  "no_session",
  "signed_out",
  "model_failed",
  "board_unreachable",
  "room_ended",
  "too_fast",
]);
export type BoardVoiceErrorReason = typeof BoardVoiceErrorReason.Type;

const clause = { clauseId: BoardVoiceId };

export const BoardVoiceEvent = Schema.Union([
  /** Before a board change is posted: where it will land. A card id, a place, or both. */
  Schema.Struct({
    type: Schema.Literal("target"),
    ...clause,
    change: BoardVoiceChangeKind,
    id: Schema.optional(BoardVoiceId),
    x: Schema.optional(BoardVoiceNumber),
    y: Schema.optional(BoardVoiceNumber),
  }),
  /** The change landed (`ids`), or the board refused some of it. */
  Schema.Struct({
    type: Schema.Literal("done"),
    ...clause,
    change: BoardVoiceChangeKind,
    ids: Schema.Array(Schema.String),
    refused: Schema.optional(Schema.Array(Schema.String)),
  }),
  Schema.Struct({ type: Schema.Literal("view"), ...clause, view: BoardVoiceView }),
  Schema.Struct({ type: Schema.Literal("edit"), ...clause, edit: BoardVoiceOwnEdit }),
  /** One short sentence for the companion to show. */
  Schema.Struct({ type: Schema.Literal("say"), ...clause, text: Schema.String }),
  /** A short question: the request was ambiguous and nothing was done for it. */
  Schema.Struct({ type: Schema.Literal("ask"), ...clause, text: Schema.String }),
  /** Work for the big model: the browser sends `prompt` to the person's box as an ordinary prompt. */
  Schema.Struct({ type: Schema.Literal("handoff"), ...clause, prompt: Schema.String }),
  Schema.Struct({
    type: Schema.Literal("error"),
    ...clause,
    reason: BoardVoiceErrorReason,
    message: Schema.String,
  }),
  /** Always last. */
  Schema.Struct({
    type: Schema.Literal("end"),
    ...clause,
    /** The agent turn the clause's board changes are under, for `agent-turn.undo`. */
    turnId: Schema.optional(Schema.String),
    /** Board changes that landed. */
    changed: Schema.Number,
    stopped: Schema.optional(Schema.Literal(true)),
    /** Milliseconds from the clause arriving here. */
    ms: Schema.Struct({
      /** The model's first characters. */
      firstText: Schema.optional(Schema.Number),
      /** The model's first complete line. */
      firstLine: Schema.optional(Schema.Number),
      /** The first board change landed. */
      firstChange: Schema.optional(Schema.Number),
      total: Schema.Number,
    }),
  }),
]);
export type BoardVoiceEvent = typeof BoardVoiceEvent.Type;

export const BoardVoiceSessionInput = Schema.Struct({ sessionId: BoardVoiceId });
export type BoardVoiceSessionInput = typeof BoardVoiceSessionInput.Type;
