import * as Schema from "effect/Schema";

import { GuestId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { GUEST_ROUTE_PREFIX, ROOM_CLOUD_BOARD_MAX_NOTES } from "./guestShare.ts";

/**
 * A workshop's shared timer and dot-voting session on a cloud board. Both are live only: the
 * board host keeps them in memory, never in the board, and a host restart forgets them.
 */

/** Where a cloud board's timer and votes are changed. */
export const GUEST_BOARD_WORKSHOP_ROUTE = `${GUEST_ROUTE_PREFIX}/board/workshop`;

/** The timer's quick picks, in minutes. */
export const ROOM_TIMER_PRESETS = [1, 3, 5, 10] as const;
/** The longest timer, in minutes, however it is set or added to. */
export const ROOM_TIMER_MAX_MINUTES = 120;
/** What "+1 min" adds. */
export const ROOM_TIMER_ADD_MS = 60_000;
/** How long a timer that ran out still shows "Time's up" before it goes. */
export const ROOM_TIMES_UP_MS = 60_000;

export const ROOM_VOTE_PROMPT_MAX_LENGTH = 140;
export const ROOM_VOTE_DEFAULT_PER_PERSON = 3;
export const ROOM_VOTE_MAX_PER_PERSON = 10;

const NoteId = TrimmedNonEmptyString.check(Schema.isMaxLength(64));
const Minutes = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: ROOM_TIMER_MAX_MINUTES }));

/** What a vote is on: the whole board, the cards in one section, or chosen cards. */
export const RoomVoteScope = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("board") }),
  Schema.Struct({ kind: Schema.Literal("section"), sectionId: NoteId }),
  Schema.Struct({
    kind: Schema.Literal("cards"),
    noteIds: Schema.Array(NoteId).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(ROOM_CLOUD_BOARD_MAX_NOTES),
    ),
  }),
]);
export type RoomVoteScope = typeof RoomVoteScope.Type;

/** Votes on one card: the reader's own before the results, everyone's after. */
export const RoomVoteCount = Schema.Struct({
  noteId: NoteId,
  votes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});
export type RoomVoteCount = typeof RoomVoteCount.Type;

/**
 * The board's timer as the host saw it when it sent this. `remainingMs` counts from when the page
 * got it, so a page's own clock never matters; below zero, it ran out that long ago.
 */
export const RoomTimer = Schema.Struct({
  /** Tells one timer from the next, so a page plays its sound once per timer. */
  id: TrimmedNonEmptyString,
  remainingMs: Schema.Int,
  running: Schema.Boolean,
  durationMs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  startedBy: GuestId,
});
export type RoomTimer = typeof RoomTimer.Type;

/**
 * A dot-voting session. While it is open nobody is sent anyone else's votes: `mine` is the reader's
 * own, and `voters` only how many have voted. `results` comes to everyone at once when it ends.
 */
export const RoomVoteSession = Schema.Struct({
  id: TrimmedNonEmptyString,
  prompt: Schema.String.check(Schema.isMaxLength(ROOM_VOTE_PROMPT_MAX_LENGTH)),
  perPerson: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: ROOM_VOTE_MAX_PER_PERSON })),
  scope: RoomVoteScope,
  startedBy: GuestId,
  /** It ends when the board's timer runs out. */
  untilTimer: Schema.optional(Schema.Literal(true)),
  status: Schema.Literals(["open", "revealed"]),
  mine: Schema.Array(RoomVoteCount),
  voters: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** Every card's votes, most first. Only once it ended. */
  results: Schema.optional(Schema.Array(RoomVoteCount)),
});
export type RoomVoteSession = typeof RoomVoteSession.Type;

/** The board's timer and vote, sent when either changes and when a page opens the board. */
export const RoomWorkshopEvent = Schema.Struct({
  type: Schema.Literal("workshop"),
  timer: Schema.NullOr(RoomTimer),
  vote: Schema.NullOr(RoomVoteSession),
});
export type RoomWorkshopEvent = typeof RoomWorkshopEvent.Type;

/** What someone who can change the board asks of its timer and vote. */
export const GuestWorkshopRequest = Schema.Union([
  Schema.Struct({ type: Schema.Literal("timer.start"), minutes: Minutes }),
  Schema.Struct({ type: Schema.Literal("timer.pause") }),
  Schema.Struct({ type: Schema.Literal("timer.resume") }),
  Schema.Struct({ type: Schema.Literal("timer.add") }),
  Schema.Struct({ type: Schema.Literal("timer.stop") }),
  Schema.Struct({
    type: Schema.Literal("vote.start"),
    prompt: Schema.String.check(Schema.isMaxLength(ROOM_VOTE_PROMPT_MAX_LENGTH)),
    perPerson: Schema.Int.check(
      Schema.isBetween({ minimum: 1, maximum: ROOM_VOTE_MAX_PER_PERSON }),
    ),
    scope: RoomVoteScope,
    /** Starts the board's timer with this many minutes, and ends the vote with it. */
    minutes: Schema.optional(Minutes),
    /** Ends the vote when the timer already running runs out. */
    untilTimer: Schema.optional(Schema.Literal(true)),
  }),
  Schema.Struct({ type: Schema.Literal("vote.add"), noteId: NoteId }),
  Schema.Struct({ type: Schema.Literal("vote.remove"), noteId: NoteId }),
  Schema.Struct({ type: Schema.Literal("vote.end") }),
  Schema.Struct({ type: Schema.Literal("vote.cancel") }),
]);
export type GuestWorkshopRequest = typeof GuestWorkshopRequest.Type;
