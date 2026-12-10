import {
  type GuestWorkshopRequest,
  ROOM_TIMER_MAX_MINUTES,
  ROOM_TIMES_UP_MS,
  type RoomBoard,
  type RoomTimer,
  type RoomVoteScope,
  type RoomVoteSession,
  type RoomWorkshopEvent,
} from "@t3tools/contracts";
import { roomVoteCards } from "@t3tools/shared/roomVote";
import type { Atom } from "effect/reactivity";

/** A cloud board's timer and vote as the page last heard them, and when (`Date.now()`). */
export interface BoardWorkshopState {
  readonly event: RoomWorkshopEvent;
  readonly at: number;
}

/**
 * The board's shared timer and dot voting, where its host keeps them: a cloud board's only.
 * `send` resolves to what went wrong, for the person, or null.
 */
export interface BoardWorkshopLink {
  readonly state: Atom.Atom<BoardWorkshopState | null>;
  readonly send: (request: GuestWorkshopRequest) => Promise<string | null>;
  /** This person, who may vote; null for someone looking on from the view link. */
  readonly me: string | null;
  /** May start and change the timer and votes, and vote. */
  readonly canEdit: boolean;
  /** Manages the board: may end or cancel a vote someone else started. */
  readonly manages: boolean;
  readonly nameOf: (guestId: string) => string;
}

type BoardTimerPhase = "running" | "paused" | "up";

/** What is left of the timer at `now`, counted from when this page heard of it. */
export const boardTimerLeft = (timer: RoomTimer, heardAt: number, now: number): number =>
  timer.running ? timer.remainingMs - (now - heardAt) : timer.remainingMs;

/** Running, paused, or run out; null once "Time's up" showed long enough. */
export function boardTimerPhase(timer: RoomTimer, left: number): BoardTimerPhase | null {
  if (!timer.running) return "paused";
  if (left > 0) return "running";
  return left > -ROOM_TIMES_UP_MS ? "up" : null;
}

/** How long until what the timer shows next changes: the next whole second, or it going. */
export function boardTimerNextTick(phase: BoardTimerPhase, left: number): number | null {
  if (phase === "paused") return null;
  if (phase === "up") return left + ROOM_TIMES_UP_MS;
  const into = left % 1_000;
  return into === 0 ? 1_000 : into;
}

/** "4:05", or "1:02:00" past an hour: rounded up, so it reads 0:00 only when it ran out. */
export function formatBoardTimer(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1_000));
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** Minutes typed for a timer, or null when they are not a whole number the timer takes. */
export function boardTimerMinutes(typed: string): number | null {
  const text = typed.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const minutes = Number(text);
  return minutes >= 1 && minutes <= ROOM_TIMER_MAX_MINUTES ? minutes : null;
}

/** The ids of the cards a vote covers on the board as it is now. */
export const boardVoteCardIds = (
  board: Pick<RoomBoard, "notes">,
  scope: RoomVoteScope,
): ReadonlySet<string> => new Set(roomVoteCards(board, scope).map((card) => card.id));

/** This person's votes on a card. */
export const boardMyVotesOn = (vote: RoomVoteSession, noteId: string): number =>
  vote.mine.find((count) => count.noteId === noteId)?.votes ?? 0;

/** The votes this person has left: those on cards the vote no longer covers come back. */
export function boardVotesLeft(vote: RoomVoteSession, inScope: ReadonlySet<string>): number {
  const used = vote.mine
    .filter((count) => inScope.has(count.noteId))
    .reduce((total, count) => total + count.votes, 0);
  return Math.max(0, vote.perPerson - used);
}

/** "You have 2 votes left", as the banner says it. */
export function boardVotesLeftLabel(left: number): string {
  if (left === 0) return "You used all your votes";
  return `You have ${left} ${left === 1 ? "vote" : "votes"} left`;
}

/** Whether this person may end or cancel the vote. */
export const boardEndsVote = (
  vote: Pick<RoomVoteSession, "startedBy">,
  link: Pick<BoardWorkshopLink, "me" | "manages">,
): boolean => link.manages || (link.me !== null && vote.startedBy === link.me);
