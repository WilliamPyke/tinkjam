import {
  type GuestId,
  type GuestPresentRequest,
  ROOM_POLL_LIMITS,
  ROOM_PRESENT_DRAW_LIMITS,
  ROOM_PRESENT_PLAY_LIMITS,
  ROOM_QUESTION_LIMITS,
  type RoomAudienceEvent,
  type RoomDrawEvent,
  type RoomPoll,
  type RoomPresentPlay,
  type RoomQuestion,
  type RoomStroke,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import { pageOf, type PresentFrom, type PresentOutcome, type RoomShows } from "./presenting.ts";
import { roomFailure, type RoomFailure } from "./room.ts";

/**
 * What a presentation's audience shares while it lasts: what the presenter draws over each slide,
 * its polls' votes and the questions people ask. Like presenting, live only: never kept, never in
 * the board's history, and gone when the presentation ends. Nothing here reaches anyone's agent.
 */

export type AudienceRequest = Extract<
  GuestPresentRequest,
  { readonly type: "draw" | "erase" | "poll" | "vote" | "ask" | "upvote" | "moderate" }
>;

interface Poll {
  readonly slideId: string;
  readonly pollId: string;
  readonly options: number;
  readonly shown: boolean;
  readonly closed: boolean;
  /** Each page's vote, by its page (`pageOf`). */
  readonly votes: ReadonlyMap<string, number>;
}

interface Question {
  readonly id: string;
  readonly text: string;
  readonly by: GuestId | null;
  /** The page that asked, and those that upvoted, as `pageOf` names them. */
  readonly page: string;
  readonly answered: boolean;
  readonly upvotes: ReadonlySet<string>;
}

export interface DeckAudience {
  /** By slide. */
  readonly drawings: ReadonlyMap<string, ReadonlyArray<RoomStroke>>;
  /** Every point drawn on the deck's slides now. */
  readonly points: number;
  /** By `slideId:pollId`. */
  readonly polls: ReadonlyMap<string, Poll>;
  /** In the order asked; dismissed ones are gone. */
  readonly questions: ReadonlyArray<Question>;
  /** How many were ever asked, dismissed ones too. */
  readonly asked: number;
  readonly onScreen: string | null;
  /** What each slide's interactive pieces show, as the presenter left them, by slide. */
  readonly plays: ReadonlyMap<string, RoomPresentPlay["state"]>;
}

/** A deck whose polls or questions changed, and which; `plays` asks for every slide's pieces. */
export interface AudienceChange {
  readonly deckId: string;
  readonly polls: boolean;
  readonly questions: boolean;
  readonly plays?: boolean;
}

export const EMPTY_AUDIENCE: DeckAudience = {
  drawings: new Map(),
  points: 0,
  polls: new Map(),
  questions: [],
  asked: 0,
  onScreen: null,
  plays: new Map(),
};

/**
 * The deck with one slide's pieces as the presenter left them (none once back at rest). Past
 * `deckEntries` in all, the slides changed longest ago are forgotten.
 */
export function withPlay(
  deck: DeckAudience,
  slideId: string,
  state: RoomPresentPlay["state"],
): DeckAudience {
  const before = deck.plays.get(slideId);
  if (JSON.stringify(before ?? []) === JSON.stringify(state)) return deck;
  const plays = new Map(deck.plays);
  plays.delete(slideId);
  if (state.length > 0) plays.set(slideId, state);
  let total = 0;
  for (const one of plays.values()) total += one.length;
  for (const [other, one] of plays) {
    if (total <= ROOM_PRESENT_PLAY_LIMITS.deckEntries) break;
    if (other === slideId) continue;
    plays.delete(other);
    total -= one.length;
  }
  return { ...deck, plays };
}

export type Sent = Map<string, ReadonlyArray<number>>;

/** Takes one request of `key` at `now` within `limit`, or says there were too many. */
export function take(
  sent: Sent,
  key: string,
  limit: { readonly count: number; readonly windowMs: number },
  now: number,
): boolean {
  const recent = (sent.get(key) ?? []).filter((at) => at > now - limit.windowMs);
  if (recent.length >= limit.count) return false;
  sent.set(key, [...recent, now]);
  return true;
}

// The pen goes as often as the laser; showing, closing and moderating are a person's clicks.
const DRAW_LIMIT = { count: 20, windowMs: 1_000 };
const HOST_LIMIT = { count: 10, windowMs: 1_000 };
const POLLS_PER_DECK = 60;

const SLIDE_HEIGHT = 1080;

/** The page is not the deck's presenter (yet): it may present first, then send again. */
export const NOT_PRESENTING_DETAIL = "not_presenting";
const notPresenting = () =>
  Result.fail(
    roomFailure("rejected", "This page is not presenting these slides.", NOT_PRESENTING_DETAIL),
  );
const pollKey = (slideId: string, pollId: string) => `${slideId}:${pollId}`;

/** Applies one request of the presenter's or the audience's, or says why not. */
export function audienceRequest(
  live: RoomShows,
  from: PresentFrom,
  request: AudienceRequest,
  now: number,
): Result.Result<PresentOutcome, RoomFailure> {
  const show = live.shows.get(request.deckId);
  const presenterOnly =
    request.type === "draw" ||
    request.type === "erase" ||
    request.type === "poll" ||
    request.type === "moderate";
  if (show === undefined)
    return presenterOnly ? notPresenting() : Result.fail(roomFailure("rejected"));
  const presenter = show.stream === from.stream && from.presents;
  const follower = !presenter && live.follows.get(from.stream)?.deckId === request.deckId;
  const page = pageOf(live, from.stream);
  const sent: Sent = new Map(live.sent);
  const deck = live.audience.get(request.deckId) ?? EMPTY_AUDIENCE;
  const unchanged = (): PresentOutcome => ({ shows: { ...live, sent }, changed: false });
  const changed = (
    next: DeckAudience,
    extra: Pick<PresentOutcome, "draw" | "audience">,
  ): PresentOutcome => ({
    shows: { ...live, sent, audience: new Map(live.audience).set(request.deckId, next) },
    changed: false,
    ...extra,
  });
  const told = (polls: boolean, questions: boolean) => ({
    audience: { deckId: request.deckId, polls, questions },
  });

  switch (request.type) {
    case "draw": {
      if (!presenter) return notPresenting();
      if (!take(sent, `draw:${from.stream}`, DRAW_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const points = request.points;
      if (
        points.length % 2 !== 0 ||
        points.some((at, index) => index % 2 === 1 && at > SLIDE_HEIGHT)
      ) {
        return Result.fail(roomFailure("bad_request"));
      }
      const strokes = deck.drawings.get(request.slideId) ?? [];
      const before = strokes.find((stroke) => stroke.id === request.strokeId);
      if (before === undefined && strokes.length >= ROOM_PRESENT_DRAW_LIMITS.strokesPerSlide) {
        return Result.fail(roomFailure("limit"));
      }
      const room = Math.min(
        ROOM_PRESENT_DRAW_LIMITS.pointsPerStroke * 2 - (before?.points.length ?? 0),
        (ROOM_PRESENT_DRAW_LIMITS.pointsPerDeck - deck.points) * 2,
      );
      const added = points.slice(0, Math.max(0, room - (room % 2)));
      if (added.length === 0 && points.length > 0) return Result.fail(roomFailure("limit"));
      const stroke: RoomStroke =
        before === undefined
          ? { id: request.strokeId, ink: request.ink, pen: request.pen, points: added }
          : { ...before, points: [...before.points, ...added] };
      const next =
        before === undefined
          ? [...strokes, stroke]
          : strokes.map((one) => (one === before ? stroke : one));
      return Result.succeed(
        changed(
          {
            ...deck,
            drawings: new Map(deck.drawings).set(request.slideId, next),
            points: deck.points + added.length / 2,
          },
          {
            draw: {
              type: "draw",
              deckId: request.deckId,
              slideId: request.slideId,
              add: { id: stroke.id, ink: stroke.ink, pen: stroke.pen, points: added },
            },
          },
        ),
      );
    }
    case "erase": {
      if (!presenter) return notPresenting();
      if (!take(sent, `draw:${from.stream}`, DRAW_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const strokes = deck.drawings.get(request.slideId) ?? [];
      const left =
        request.strokeId === null ? [] : strokes.filter((stroke) => stroke.id !== request.strokeId);
      if (left.length === strokes.length) return Result.succeed(unchanged());
      const drawings = new Map(deck.drawings);
      if (left.length === 0) drawings.delete(request.slideId);
      else drawings.set(request.slideId, left);
      const count = (list: ReadonlyArray<RoomStroke>) =>
        list.reduce((sum, stroke) => sum + stroke.points.length / 2, 0);
      return Result.succeed(
        changed(
          { ...deck, drawings, points: deck.points - count(strokes) + count(left) },
          {
            draw: {
              type: "draw",
              deckId: request.deckId,
              slideId: request.slideId,
              strokes: left,
            },
          },
        ),
      );
    }
    case "poll": {
      if (!presenter) return notPresenting();
      if (!take(sent, `host:${from.stream}`, HOST_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const key = pollKey(request.slideId, request.pollId);
      const before = deck.polls.get(key);
      if (before === undefined) {
        const onSlide = [...deck.polls.values()].filter((poll) => poll.slideId === request.slideId);
        if (onSlide.length >= ROOM_POLL_LIMITS.pollsPerSlide || deck.polls.size >= POLLS_PER_DECK) {
          return Result.fail(roomFailure("limit"));
        }
      }
      const votes = new Map(
        [...(before?.votes ?? [])].filter(([, option]) => option < request.options),
      );
      const poll: Poll = {
        slideId: request.slideId,
        pollId: request.pollId,
        options: request.options,
        shown: request.shown,
        closed: request.closed,
        votes,
      };
      if (
        before !== undefined &&
        before.options === poll.options &&
        before.shown === poll.shown &&
        before.closed === poll.closed
      ) {
        return Result.succeed(unchanged());
      }
      return Result.succeed(
        changed({ ...deck, polls: new Map(deck.polls).set(key, poll) }, told(true, false)),
      );
    }
    case "vote": {
      if (!follower) return Result.fail(roomFailure("rejected"));
      if (!take(sent, `vote:${from.stream}`, ROOM_POLL_LIMITS.votes, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const key = pollKey(request.slideId, request.pollId);
      const poll = deck.polls.get(key);
      // Only the poll on the slide shown now, while it is open, takes votes.
      if (poll === undefined || poll.closed || poll.slideId !== show.slideId) {
        return Result.fail(roomFailure("rejected"));
      }
      if (request.option >= poll.options) return Result.fail(roomFailure("bad_request"));
      if (poll.votes.get(page) === request.option) return Result.succeed(unchanged());
      const voted: Poll = { ...poll, votes: new Map(poll.votes).set(page, request.option) };
      return Result.succeed(
        changed({ ...deck, polls: new Map(deck.polls).set(key, voted) }, told(true, false)),
      );
    }
    case "ask": {
      if (!follower) return Result.fail(roomFailure("rejected"));
      if (deck.asked >= ROOM_QUESTION_LIMITS.perDeck) return Result.fail(roomFailure("limit"));
      if (!take(sent, `ask:${from.stream}`, ROOM_QUESTION_LIMITS.asks, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const text = request.text.replace(/\p{Cc}+/gu, " ").trim();
      if (text === "") return Result.fail(roomFailure("empty"));
      const question: Question = {
        id: `q${deck.asked + 1}`,
        text,
        by: from.viewLink === true ? null : from.guestId,
        page,
        answered: false,
        upvotes: new Set(),
      };
      return Result.succeed(
        changed(
          { ...deck, questions: [...deck.questions, question], asked: deck.asked + 1 },
          told(false, true),
        ),
      );
    }
    case "upvote": {
      if (!follower) return Result.fail(roomFailure("rejected"));
      if (!take(sent, `upvote:${from.stream}`, ROOM_QUESTION_LIMITS.upvotes, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const question = deck.questions.find((one) => one.id === request.questionId);
      if (question === undefined) return Result.fail(roomFailure("rejected"));
      if (question.page === page || question.upvotes.has(page) === request.on) {
        return Result.succeed(unchanged());
      }
      const upvotes = new Set(question.upvotes);
      if (request.on) upvotes.add(page);
      else upvotes.delete(page);
      return Result.succeed(
        changed(
          {
            ...deck,
            questions: deck.questions.map((one) =>
              one === question ? { ...question, upvotes } : one,
            ),
          },
          told(false, true),
        ),
      );
    }
    case "moderate": {
      if (!presenter) return notPresenting();
      if (!take(sent, `host:${from.stream}`, HOST_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const question = deck.questions.find((one) => one.id === request.questionId);
      if (question === undefined) return Result.succeed(unchanged());
      const next: DeckAudience =
        request.action === "dismiss"
          ? {
              ...deck,
              questions: deck.questions.filter((one) => one !== question),
              onScreen: deck.onScreen === question.id ? null : deck.onScreen,
            }
          : request.action === "answer"
            ? {
                ...deck,
                questions: deck.questions.map((one) =>
                  one === question ? { ...question, answered: true } : one,
                ),
                onScreen: deck.onScreen === question.id ? null : deck.onScreen,
              }
            : request.action === "show"
              ? { ...deck, onScreen: question.id }
              : { ...deck, onScreen: deck.onScreen === question.id ? null : deck.onScreen };
      return Result.succeed(changed(next, told(false, true)));
    }
  }
}

/** All that is drawn over `slideId`, for someone who comes to it. */
export function drawEventFor(live: RoomShows, deckId: string, slideId: string): RoomDrawEvent {
  return {
    type: "draw",
    deckId,
    slideId,
    strokes: live.audience.get(deckId)?.drawings.get(slideId) ?? [],
  };
}

/**
 * A deck's polls and questions as the page on `stream` sees them: its own vote and upvotes, and
 * a poll's counts only for the presenter until they show them. Questions go most upvoted first.
 */
export function audienceEventFor(
  live: RoomShows,
  deckId: string,
  stream: string,
  parts: { readonly polls: boolean; readonly questions: boolean; readonly plays?: boolean },
): RoomAudienceEvent {
  const deck = live.audience.get(deckId) ?? EMPTY_AUDIENCE;
  const presenter = live.shows.get(deckId)?.stream === stream;
  const page = pageOf(live, stream);
  const polls = (): ReadonlyArray<RoomPoll> =>
    [...deck.polls.values()].map((poll) => {
      const mine = poll.votes.get(page);
      const counts = Array.from({ length: poll.options }, () => 0);
      for (const option of poll.votes.values()) counts[option] = (counts[option] ?? 0) + 1;
      return {
        slideId: poll.slideId,
        pollId: poll.pollId,
        options: poll.options,
        shown: poll.shown,
        closed: poll.closed,
        votes: poll.votes.size,
        ...(presenter || poll.shown ? { counts } : {}),
        ...(mine === undefined ? {} : { mine }),
      };
    });
  const questions = (): ReadonlyArray<RoomQuestion> =>
    deck.questions
      .map((question, order) => ({ question, order }))
      .toSorted(
        (left, right) =>
          right.question.upvotes.size - left.question.upvotes.size || left.order - right.order,
      )
      .map(({ question }) => ({
        id: question.id,
        text: question.text,
        by: question.by,
        votes: question.upvotes.size,
        ...(question.answered ? { answered: true as const } : {}),
        ...(question.page === page ? { asked: true as const } : {}),
        ...(question.upvotes.has(page) ? { upvoted: true as const } : {}),
      }));
  return {
    type: "audience",
    deckId,
    ...(parts.polls ? { polls: polls() } : {}),
    ...(parts.questions ? { questions: questions(), onScreen: deck.onScreen } : {}),
    ...(parts.plays === true
      ? { plays: [...deck.plays].map(([slideId, state]) => ({ slideId, state })) }
      : {}),
  };
}
