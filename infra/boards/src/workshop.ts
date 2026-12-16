import {
  type GuestId,
  type GuestWorkshopRequest,
  type RoomBoard,
  ROOM_TIMER_ADD_MS,
  ROOM_TIMER_MAX_MINUTES,
  ROOM_TIMES_UP_MS,
  type RoomVoteCount,
  type RoomVoteScope,
  type RoomWorkshopEvent,
} from "@t3tools/contracts";
import { plainLine } from "@t3tools/shared/promptLinks";
import { roomBoardWithVoteResults, roomVoteCards, roomVoteTally } from "@t3tools/shared/roomVote";
import * as Result from "effect/Result";

import { roomFailure, type RoomFailure } from "./room.ts";

/**
 * A board's shared timer and its dot-voting session. Live only, as pointers are: kept in the
 * board's object, never in the board, so a restart of the object forgets them. Ballots stay here
 * until the vote ends: no page is sent anyone's votes but its own person's before then.
 */

interface Timer {
  readonly id: string;
  /** While it runs: when it reaches zero, epoch ms. Null while paused. */
  readonly endsAt: number | null;
  /** While paused: what is left. */
  readonly remainingMs: number;
  readonly durationMs: number;
  readonly startedBy: GuestId;
}

type Ballot = ReadonlyMap<string, number>;

interface Vote {
  readonly id: string;
  readonly prompt: string;
  readonly perPerson: number;
  readonly scope: RoomVoteScope;
  readonly startedBy: GuestId;
  /** It ends when the board's timer runs out. */
  readonly untilTimer: boolean;
  readonly ballots: ReadonlyMap<GuestId, Ballot>;
  /** Null while it is open. */
  readonly results: ReadonlyArray<RoomVoteCount> | null;
}

export interface RoomWorkshop {
  readonly timer: Timer | null;
  readonly vote: Vote | null;
  /** When each person's requests were taken lately, by `kind:guestId`. */
  readonly sent: ReadonlyMap<string, ReadonlyArray<number>>;
}

export const EMPTY_WORKSHOP: RoomWorkshop = { timer: null, vote: null, sent: new Map() };

/** Starting, pausing or adding to the timer, and starting or ending a vote. */
export const WORKSHOP_CONTROL_LIMIT = { count: 20, windowMs: 60_000 } as const;
/** Putting a vote on a card or taking one off: quick clicks, never a flood. */
export const WORKSHOP_VOTE_LIMIT = { count: 20, windowMs: 5_000 } as const;

const MAX_TIMER_MS = ROOM_TIMER_MAX_MINUTES * 60_000;

export interface WorkshopFrom {
  readonly guestId: GuestId;
  /** Manages the board: may end or cancel someone else's vote. */
  readonly manages: boolean;
}

export interface WorkshopOutcome {
  readonly workshop: RoomWorkshop;
  /** Whom to tell: everyone, the sender's own pages only (their votes), or nobody. */
  readonly tell: "everyone" | "sender" | "none";
  /** The vote ended just now: the board with its results kept on the cards it covered. */
  readonly revealed?: { readonly board: RoomBoard; readonly author: GuestId };
}

const VOTE_OPEN = roomFailure("rejected", "A vote is already on. End it first.", "vote_open");
const NO_VOTE = roomFailure("rejected", "There is no vote on now.", "no_vote");
const NOT_IN_VOTE = roomFailure("rejected", "This card is not in the vote.", "not_in_vote");
const NO_VOTES_LEFT = roomFailure(
  "rejected",
  "You have no votes left. Take one off a card to use it again.",
  "no_votes_left",
);
const NOT_STARTER = roomFailure(
  "not_maker",
  "Only whoever started the vote can end it.",
  "not_starter",
);
const NO_TIMER = roomFailure("rejected", "The timer is not running.", "no_timer");
const NO_CARDS = roomFailure("rejected", "There are no cards to vote on there.", "no_cards");

const ended = (timer: Timer, now: number) => timer.endsAt !== null && timer.endsAt <= now;

const leftOf = (timer: Timer, now: number) =>
  timer.endsAt === null ? timer.remainingMs : timer.endsAt - now;

const sumOf = (ballot: Ballot | undefined) =>
  [...(ballot?.values() ?? [])].reduce((total, votes) => total + votes, 0);

/** The vote ended: its results, and the board with them on its cards. */
function reveal(vote: Vote, board: RoomBoard): { vote: Vote; board: RoomBoard } {
  const cards = roomVoteCards(board, vote.scope);
  return {
    vote: { ...vote, results: roomVoteTally(vote.ballots.values(), cards) },
    board: roomBoardWithVoteResults(board, new Set(cards.map((card) => card.id)), vote.ballots),
  };
}

/**
 * The workshop as it is at `now`: a vote that ends with the timer ends once it ran out, and a
 * timer that showed "Time's up" long enough goes.
 */
export function settleWorkshop(live: RoomWorkshop, board: RoomBoard, now: number): WorkshopOutcome {
  const timer = live.timer;
  if (timer === null || !ended(timer, now)) return { workshop: live, tell: "none" };
  const vote = live.vote;
  if (vote !== null && vote.untilTimer && vote.results === null) {
    const done = reveal(vote, board);
    return {
      workshop: { ...live, vote: done.vote },
      tell: "everyone",
      revealed: { board: done.board, author: vote.startedBy },
    };
  }
  if (timer.endsAt !== null && timer.endsAt + ROOM_TIMES_UP_MS <= now) {
    return { workshop: { ...live, timer: null }, tell: "everyone" };
  }
  return { workshop: live, tell: "none" };
}

/** When the workshop next changes by itself, epoch ms, or null when it waits on someone. */
export function nextWorkshopDue(live: RoomWorkshop, now: number): number | null {
  const endsAt = live.timer?.endsAt;
  if (endsAt === null || endsAt === undefined) return null;
  return endsAt > now ? endsAt : endsAt + ROOM_TIMES_UP_MS;
}

const newTimer = (minutesMs: number, startedBy: GuestId, now: number, id: string): Timer => ({
  id,
  endsAt: now + minutesMs,
  remainingMs: minutesMs,
  durationMs: minutesMs,
  startedBy,
});

/**
 * Counts one request of `guestId`'s before anything is looked up for it, so refused ones count too,
 * or says they sent too many lately.
 */
export function countWorkshopRequest(
  live: RoomWorkshop,
  guestId: GuestId,
  type: GuestWorkshopRequest["type"],
  now: number,
): Result.Result<RoomWorkshop, RoomFailure> {
  const voting = type === "vote.add" || type === "vote.remove";
  const limit = voting ? WORKSHOP_VOTE_LIMIT : WORKSHOP_CONTROL_LIMIT;
  const key = `${voting ? "vote" : "control"}:${guestId}`;
  const recent = (live.sent.get(key) ?? []).filter((at) => at > now - limit.windowMs);
  if (recent.length >= limit.count) return Result.fail(roomFailure("too_fast"));
  return Result.succeed({ ...live, sent: new Map(live.sent).set(key, [...recent, now]) });
}

/** Applies one request, counted already, from someone who can change the board, or says why not. */
export function workshopRequest(
  counted: RoomWorkshop,
  from: WorkshopFrom,
  request: GuestWorkshopRequest,
  context: { readonly now: number; readonly board: RoomBoard; readonly newId: () => string },
): Result.Result<WorkshopOutcome, RoomFailure> {
  const { now, board } = context;
  const everyone = (workshop: RoomWorkshop): WorkshopOutcome => ({ workshop, tell: "everyone" });
  const unchanged = Result.succeed<WorkshopOutcome>({ workshop: counted, tell: "none" });
  const timer = counted.timer;
  const vote = counted.vote;

  switch (request.type) {
    case "timer.start":
      return Result.succeed(
        everyone({
          ...counted,
          timer: newTimer(request.minutes * 60_000, from.guestId, now, context.newId()),
        }),
      );
    case "timer.pause":
      if (timer === null || timer.endsAt === null || ended(timer, now)) return unchanged;
      return Result.succeed(
        everyone({
          ...counted,
          timer: { ...timer, endsAt: null, remainingMs: timer.endsAt - now },
        }),
      );
    case "timer.resume":
      if (timer === null || timer.endsAt !== null) return unchanged;
      return Result.succeed(
        everyone({ ...counted, timer: { ...timer, endsAt: now + timer.remainingMs } }),
      );
    case "timer.add": {
      if (timer === null) return unchanged;
      // One more minute after it ran out is a new minute, with its own sound at the end.
      if (ended(timer, now)) {
        return Result.succeed(
          everyone({
            ...counted,
            timer: newTimer(ROOM_TIMER_ADD_MS, from.guestId, now, context.newId()),
          }),
        );
      }
      const left = Math.min(leftOf(timer, now) + ROOM_TIMER_ADD_MS, MAX_TIMER_MS);
      const added = left - leftOf(timer, now);
      return Result.succeed(
        everyone({
          ...counted,
          timer:
            timer.endsAt === null
              ? { ...timer, remainingMs: left, durationMs: timer.durationMs + added }
              : { ...timer, endsAt: now + left, durationMs: timer.durationMs + added },
        }),
      );
    }
    case "timer.stop":
      if (timer === null) return unchanged;
      return Result.succeed(
        everyone({
          ...counted,
          timer: null,
          // A vote that was to end with the timer stays on until its starter ends it.
          vote: vote?.untilTimer === true ? { ...vote, untilTimer: false } : vote,
        }),
      );
    case "vote.start": {
      if (vote !== null && vote.results === null) return Result.fail(VOTE_OPEN);
      if (roomVoteCards(board, request.scope).length === 0) return Result.fail(NO_CARDS);
      const timing =
        request.minutes !== undefined
          ? newTimer(request.minutes * 60_000, from.guestId, now, context.newId())
          : timer;
      if (
        request.untilTimer === true &&
        request.minutes === undefined &&
        (timer === null || ended(timer, now))
      ) {
        return Result.fail(NO_TIMER);
      }
      return Result.succeed(
        everyone({
          ...counted,
          timer: timing,
          vote: {
            id: context.newId(),
            prompt: plainLine(request.prompt),
            perPerson: request.perPerson,
            scope: request.scope,
            startedBy: from.guestId,
            untilTimer: request.minutes !== undefined || request.untilTimer === true,
            ballots: new Map(),
            results: null,
          },
        }),
      );
    }
    case "vote.add":
    case "vote.remove": {
      if (vote === null || vote.results !== null) return Result.fail(NO_VOTE);
      const inScope = new Set(roomVoteCards(board, vote.scope).map((card) => card.id));
      if (!inScope.has(request.noteId)) return Result.fail(NOT_IN_VOTE);
      // Votes on cards the vote no longer covers (deleted, or moved out of its section) come back.
      const before = new Map(
        [...(vote.ballots.get(from.guestId) ?? [])].filter(([noteId]) => inScope.has(noteId)),
      );
      const on = before.get(request.noteId) ?? 0;
      if (request.type === "vote.add" && sumOf(before) >= vote.perPerson) {
        return Result.fail(NO_VOTES_LEFT);
      }
      if (request.type === "vote.remove" && on === 0) return unchanged;
      const ballot = new Map(before);
      const votes = on + (request.type === "vote.add" ? 1 : -1);
      if (votes === 0) ballot.delete(request.noteId);
      else ballot.set(request.noteId, votes);
      const ballots = new Map(vote.ballots);
      if (ballot.size === 0) ballots.delete(from.guestId);
      else ballots.set(from.guestId, ballot);
      // Others hear only how many have voted, so they are told when that changes.
      const tell = ballots.size === vote.ballots.size ? "sender" : "everyone";
      return Result.succeed({ workshop: { ...counted, vote: { ...vote, ballots } }, tell });
    }
    case "vote.end": {
      if (vote === null || vote.results !== null) return Result.fail(NO_VOTE);
      if (vote.startedBy !== from.guestId && !from.manages) return Result.fail(NOT_STARTER);
      const done = reveal(vote, board);
      return Result.succeed({
        workshop: { ...counted, vote: done.vote },
        tell: "everyone",
        revealed: { board: done.board, author: from.guestId },
      });
    }
    case "vote.cancel":
      if (vote === null) return unchanged;
      if (vote.startedBy !== from.guestId && !from.manages) return Result.fail(NOT_STARTER);
      return Result.succeed(everyone({ ...counted, vote: null }));
  }
}

/** The timer and vote as `reader` gets them: of the ballots, only their own until it ends. */
export function workshopEventFor(
  live: RoomWorkshop,
  reader: GuestId,
  now: number,
): RoomWorkshopEvent {
  const timer = live.timer;
  const vote = live.vote;
  const shownTimer =
    timer === null || (timer.endsAt !== null && timer.endsAt + ROOM_TIMES_UP_MS <= now)
      ? null
      : {
          id: timer.id,
          remainingMs: Math.round(leftOf(timer, now)),
          running: timer.endsAt !== null,
          durationMs: timer.durationMs,
          startedBy: timer.startedBy,
        };
  if (vote === null) return { type: "workshop", timer: shownTimer, vote: null };
  return {
    type: "workshop",
    timer: shownTimer,
    vote: {
      id: vote.id,
      prompt: vote.prompt,
      perPerson: vote.perPerson,
      scope: vote.scope,
      startedBy: vote.startedBy,
      ...(vote.untilTimer ? { untilTimer: true as const } : {}),
      status: vote.results === null ? "open" : "revealed",
      mine: [...(vote.ballots.get(reader) ?? [])].map(([noteId, votes]) => ({ noteId, votes })),
      voters: vote.ballots.size,
      ...(vote.results === null ? {} : { results: vote.results }),
    },
  };
}
