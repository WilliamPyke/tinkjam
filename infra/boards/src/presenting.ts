import {
  type GuestId,
  type GuestPresentRequest,
  ROOM_PRESENT_REACT_LIMIT,
  type RoomPresenting,
  type RoomPresentPlay,
  type RoomPresentingEvent,
  type RoomDrawEvent,
  type RoomReactionEvent,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import {
  type AudienceChange,
  audienceRequest,
  type DeckAudience,
  EMPTY_AUDIENCE,
  type Sent,
  take,
  withPlay,
} from "./audience.ts";
import { roomFailure, type RoomFailure } from "./room.ts";

/**
 * Presenting to the others is live only, as pointers are: never kept, never in the board's
 * history. A presentation whose page lost its connection waits a while for the same person to
 * come back (`withoutStream`); one stopped on purpose ends at once. Keyed by the page's stream.
 */

/** The open page a presenting request came from. */
export interface PresentFrom {
  readonly stream: string;
  /** The person, or the page's own id for someone looking on from the view link. */
  readonly guestId: GuestId;
  /** Someone on the board who can change it may present; anyone may follow. */
  readonly presents: boolean;
  /** The page looks on from the view link: its questions show no name. */
  readonly viewLink?: boolean;
}

interface Show {
  readonly guestId: GuestId;
  readonly stream: string;
  readonly slideId: string;
  readonly step: number;
  readonly laser?: { readonly x: number; readonly y: number };
  /** What the shown slide's interactive pieces show, when any moved from rest. */
  readonly play?: RoomPresentPlay;
  /** How long the presenter's page was away before, in ms, toward `AWAY_TOTAL_MS`. */
  readonly awayMs: number;
  /** While the presenter's page is away: when it went, and when the presentation ends. */
  readonly away?: { readonly since: number; readonly until: number };
}

interface Follow {
  readonly deckId: string;
  readonly guestId: GuestId;
}

export interface RoomShows {
  /** By deck. */
  readonly shows: ReadonlyMap<string, Show>;
  /** By stream. */
  readonly follows: ReadonlyMap<string, Follow>;
  /** When each kind of request was taken lately, by `kind:stream` or `react-deck:deck`. */
  readonly sent: ReadonlyMap<string, ReadonlyArray<number>>;
  /** What each deck's presentation drew, and its polls and questions, by deck. */
  readonly audience: ReadonlyMap<string, DeckAudience>;
  /**
   * By stream: whose votes, questions and upvotes a page's are, kept by the page across its
   * reconnects. Set once per stream from the page's own id; a stream without one is its own.
   */
  readonly pages: ReadonlyMap<string, string>;
}

export const EMPTY_SHOWS: RoomShows = {
  shows: new Map(),
  follows: new Map(),
  sent: new Map(),
  audience: new Map(),
  pages: new Map(),
};

/**
 * How long a presentation waits for its presenter's page to come back: long enough for a wifi
 * drop, a lid closed for a moment or the stream's own reconnect (the host may take two heartbeats
 * to notice), short enough that the audience is not left waiting on someone who left.
 */
export const AWAY_GRACE_MS = 60_000;
/** All the waiting one presenter's presentation gets, so dropping again never keeps it going. */
export const AWAY_TOTAL_MS = 5 * 60_000;

/** The page whose votes and questions are this stream's. */
export function pageOf(live: RoomShows, stream: string): string {
  return live.pages.get(stream) ?? stream;
}

// A step or the laser moving: as often as a pointer.
const MOVE_LIMIT = { count: 20, windowMs: 1_000 };
const FOLLOW_LIMIT = { count: 10, windowMs: 1_000 };
// A few reactions from each page, and a deck's audience together never floods it.
const REACT_LIMIT = ROOM_PRESENT_REACT_LIMIT;
const DECK_REACT_LIMIT = { count: 20, windowMs: 1_000 };

export const PRESENTING_TAKEN_DETAIL = "presenting";
/** A page coming back to present found its presentation ended while it was away. */
export const PRESENTING_ENDED_DETAIL = "presenting_ended";

export interface PresentOutcome {
  readonly shows: RoomShows;
  /** Whether the decks presented, where they are, or how many follow changed. */
  readonly changed: boolean;
  /** A reaction to send to everyone in Present on its deck. */
  readonly reaction?: RoomReactionEvent;
  /** Drawing to send to everyone in Present on its deck but the presenter. */
  readonly draw?: RoomDrawEvent;
  /** A deck whose polls or questions changed, for everyone in Present on it. */
  readonly audience?: AudienceChange;
  /** The presenting page is going away: its stream ends as if it dropped (`withoutStream`). */
  readonly left?: true;
}

const sameShow = (left: Show | undefined, right: Show) =>
  left !== undefined &&
  left.guestId === right.guestId &&
  left.stream === right.stream &&
  left.away === undefined &&
  left.slideId === right.slideId &&
  left.step === right.step &&
  left.laser?.x === right.laser?.x &&
  left.laser?.y === right.laser?.y &&
  JSON.stringify(left.play ?? null) === JSON.stringify(right.play ?? null);

/** The shows without those of decks in `ended`, and nobody following those decks. */
function withoutShows(live: RoomShows, ended: ReadonlyArray<string>, sent: Sent): RoomShows {
  if (ended.length === 0) return { ...live, sent };
  const shows = new Map(live.shows);
  const follows = new Map(live.follows);
  const audience = new Map(live.audience);
  for (const deckId of ended) {
    shows.delete(deckId);
    audience.delete(deckId);
    sent.delete(`react-deck:${deckId}`);
  }
  for (const [stream, follow] of follows) if (ended.includes(follow.deckId)) follows.delete(stream);
  return { shows, follows, sent, audience, pages: live.pages };
}

/** Applies one presenting request from `from`, or says why not. */
export function presentRequest(
  live: RoomShows,
  from: PresentFrom,
  request: GuestPresentRequest,
  now: number,
): Result.Result<PresentOutcome, RoomFailure> {
  const sent: Sent = new Map(live.sent);
  const unchanged = (): PresentOutcome => ({ shows: { ...live, sent }, changed: false });
  switch (request.type) {
    case "present": {
      if (!from.presents) return Result.fail(roomFailure("view_only"));
      if (!take(sent, `move:${from.stream}`, MOVE_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const current = live.shows.get(request.deckId);
      if (current === undefined && request.resume === true) {
        return Result.fail(
          roomFailure(
            "rejected",
            "The presentation ended while you were away.",
            PRESENTING_ENDED_DETAIL,
          ),
        );
      }
      const mine = current?.stream === from.stream;
      // The same person's page coming back takes its presentation back, with its audience.
      const back =
        current !== undefined &&
        !mine &&
        current.guestId === from.guestId &&
        (current.away !== undefined || request.resume === true);
      // Someone whose page is gone holds nobody else back: another person may present at once.
      const left = current?.away !== undefined && request.resume !== true;
      if (current !== undefined && !mine && !back && !left && request.takeOver !== true) {
        return Result.fail(
          roomFailure(
            "rejected",
            "Someone else is presenting these slides.",
            PRESENTING_TAKEN_DETAIL,
          ),
        );
      }
      // Each slide's pieces stay as the presenter left them while the presentation lasts, also
      // for whoever takes over; a page says only what the shown slide's show now.
      const deck = live.audience.get(request.deckId);
      const played =
        request.play === undefined || request.play.slideId !== request.at.slideId
          ? deck
          : withPlay(deck ?? EMPTY_AUDIENCE, request.at.slideId, request.play.state);
      const audience =
        played === deck || played === undefined
          ? live.audience
          : new Map(live.audience).set(request.deckId, played);
      const kept = played?.plays.get(request.at.slideId);
      const show: Show = {
        guestId: from.guestId,
        stream: from.stream,
        slideId: request.at.slideId,
        step: request.at.step,
        ...(request.laser == null ? {} : { laser: request.laser }),
        ...(kept === undefined ? {} : { play: { slideId: request.at.slideId, state: kept } }),
        awayMs:
          current === undefined || (!mine && !back)
            ? 0
            : current.awayMs + (current.away === undefined ? 0 : now - current.away.since),
      };
      if (sameShow(current, show)) return Result.succeed(unchanged());
      // One page presents one deck, and does not follow while it does.
      const elsewhere = [...live.shows]
        .filter(([deckId, other]) => other.stream === from.stream && deckId !== request.deckId)
        .map(([deckId]) => deckId);
      const rest = withoutShows({ ...live, audience }, elsewhere, sent);
      const shows = new Map(rest.shows).set(request.deckId, show);
      const follows = new Map(rest.follows);
      follows.delete(from.stream);
      return Result.succeed({
        shows: { ...rest, shows, follows },
        changed: true,
      });
    }
    case "stop": {
      const show = live.shows.get(request.deckId);
      const left =
        show?.away !== undefined && show.guestId === from.guestId && from.presents === true;
      if (show?.stream !== from.stream && !left) return Result.succeed(unchanged());
      return Result.succeed({
        shows: withoutShows(live, [request.deckId], sent),
        changed: true,
      });
    }
    case "leave": {
      if (!take(sent, `leave:${from.stream}`, FOLLOW_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      // Only a page presenting now goes: one that is not has nothing waiting on it.
      const presenting = [...live.shows.values()].some((show) => show.stream === from.stream);
      return Result.succeed(presenting ? { ...unchanged(), left: true } : unchanged());
    }
    case "follow": {
      if (!take(sent, `follow:${from.stream}`, FOLLOW_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const before = live.follows.get(from.stream);
      const pages =
        request.page === undefined || live.pages.has(from.stream)
          ? live.pages
          : new Map(live.pages).set(
              from.stream,
              `${from.viewLink === true ? "link" : from.guestId}:${request.page}`,
            );
      // Only a deck presented now can be followed; its followers go when it ends.
      const deckId =
        request.deckId !== null &&
        live.shows.has(request.deckId) &&
        live.shows.get(request.deckId)?.stream !== from.stream
          ? request.deckId
          : null;
      if (before?.deckId === (deckId ?? undefined)) {
        return Result.succeed({ shows: { ...live, sent, pages }, changed: false });
      }
      const follows = new Map(live.follows);
      if (deckId === null) follows.delete(from.stream);
      else follows.set(from.stream, { deckId, guestId: from.guestId });
      return Result.succeed({ shows: { ...live, follows, sent, pages }, changed: true });
    }
    case "react": {
      const show = live.shows.get(request.deckId);
      const inPresent =
        show !== undefined &&
        (show.stream === from.stream || live.follows.get(from.stream)?.deckId === request.deckId);
      if (!inPresent) return Result.fail(roomFailure("rejected"));
      if (
        !take(sent, `react:${from.stream}`, REACT_LIMIT, now) ||
        !take(sent, `react-deck:${request.deckId}`, DECK_REACT_LIMIT, now)
      ) {
        return Result.fail(roomFailure("too_fast"));
      }
      return Result.succeed({
        ...unchanged(),
        reaction: { type: "reaction", deckId: request.deckId, reaction: request.reaction },
      });
    }
    default:
      return audienceRequest(live, from, request, now);
  }
}

/**
 * The shows once a page closed: it follows nothing, and what it presented waits for it to come
 * back (`now`), with all its audience, or ends at once when the page was ended (`now` null) or
 * its presenter already used their waiting.
 */
export function withoutStream(
  live: RoomShows,
  stream: string,
  now: number | null,
): { readonly shows: RoomShows; readonly changed: boolean } {
  const presented = [...live.shows].filter(([, show]) => show.stream === stream);
  const followed = live.follows.has(stream);
  const keys = [...live.sent.keys()].filter((key) => key.endsWith(`:${stream}`));
  if (presented.length === 0 && !followed && keys.length === 0 && !live.pages.has(stream)) {
    return { shows: live, changed: false };
  }
  const sent: Sent = new Map(live.sent);
  for (const key of keys) sent.delete(key);
  const ended: Array<string> = [];
  const waiting = new Map(live.shows);
  for (const [deckId, show] of presented) {
    const left = AWAY_TOTAL_MS - show.awayMs;
    if (now === null || left <= 0) ended.push(deckId);
    else
      waiting.set(deckId, {
        guestId: show.guestId,
        stream: show.stream,
        slideId: show.slideId,
        step: show.step,
        ...(show.play === undefined ? {} : { play: show.play }),
        awayMs: show.awayMs,
        away: { since: now, until: now + Math.min(AWAY_GRACE_MS, left) },
      });
  }
  const rest = withoutShows({ ...live, shows: waiting }, ended, sent);
  const follows = new Map(rest.follows);
  follows.delete(stream);
  const pages = new Map(rest.pages);
  pages.delete(stream);
  return { shows: { ...rest, follows, pages }, changed: presented.length > 0 || followed };
}

/** The shows once every presentation whose presenter did not come back in time ended. */
export function withoutAwayPast(
  live: RoomShows,
  now: number,
): { readonly shows: RoomShows; readonly changed: boolean } {
  const ended = [...live.shows]
    .filter(([, show]) => show.away !== undefined && show.away.until <= now)
    .map(([deckId]) => deckId);
  if (ended.length === 0) return { shows: live, changed: false };
  return { shows: withoutShows(live, ended, new Map(live.sent)), changed: true };
}

/** When the next presentation waiting for its presenter ends, if one does. */
export function nextAwayEnd(live: RoomShows): number | null {
  let next: number | null = null;
  for (const show of live.shows.values()) {
    if (show.away !== undefined && (next === null || show.away.until < next)) {
      next = show.away.until;
    }
  }
  return next;
}

/** Every deck presented now, with how many follow it, the same for everyone. */
export function presentingEventFor(live: RoomShows, stream?: string): RoomPresentingEvent {
  const presenting = [...live.shows]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([deckId, show]): RoomPresenting => {
      const followers = new Set<GuestId>();
      for (const follow of live.follows.values()) {
        if (follow.deckId === deckId && follow.guestId !== show.guestId) {
          followers.add(follow.guestId);
        }
      }
      return {
        deckId,
        guestId: show.guestId,
        slideId: show.slideId,
        step: show.step,
        ...(show.laser === undefined ? {} : { laser: show.laser }),
        ...(show.play === undefined ? {} : { play: show.play }),
        followers: followers.size,
        ...(show.away === undefined ? {} : { away: true as const }),
      };
    });
  return stream === undefined
    ? { type: "presenting", presenting }
    : { type: "presenting", presenting, stream };
}

/** The streams that are in Present on `deckId`: its presenter's and its followers'. */
export function streamsInPresent(live: RoomShows, deckId: string): ReadonlySet<string> {
  const streams = new Set<string>();
  const show = live.shows.get(deckId);
  if (show !== undefined) streams.add(show.stream);
  for (const [stream, follow] of live.follows) if (follow.deckId === deckId) streams.add(stream);
  return streams;
}
