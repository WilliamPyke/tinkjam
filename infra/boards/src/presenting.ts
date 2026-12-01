import {
  type GuestId,
  type GuestPresentRequest,
  ROOM_PRESENT_REACT_LIMIT,
  type RoomPresenting,
  type RoomPresentingEvent,
  type RoomDrawEvent,
  type RoomReactionEvent,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import {
  type AudienceChange,
  audienceRequest,
  type DeckAudience,
  type Sent,
  take,
} from "./audience.ts";
import { roomFailure, type RoomFailure } from "./room.ts";

/**
 * Presenting to the others is live only, as pointers are: never kept, never in the board's
 * history, and gone with the page that presents. Everything here is keyed by the page's stream.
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
}

export const EMPTY_SHOWS: RoomShows = {
  shows: new Map(),
  follows: new Map(),
  sent: new Map(),
  audience: new Map(),
};

// A step or the laser moving: as often as a pointer.
const MOVE_LIMIT = { count: 20, windowMs: 1_000 };
const FOLLOW_LIMIT = { count: 10, windowMs: 1_000 };
// A few reactions from each page, and a deck's audience together never floods it.
const REACT_LIMIT = ROOM_PRESENT_REACT_LIMIT;
const DECK_REACT_LIMIT = { count: 20, windowMs: 1_000 };

export const PRESENTING_TAKEN_DETAIL = "presenting";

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
}

const sameShow = (left: Show | undefined, right: Show) =>
  left !== undefined &&
  left.guestId === right.guestId &&
  left.stream === right.stream &&
  left.slideId === right.slideId &&
  left.step === right.step &&
  left.laser?.x === right.laser?.x &&
  left.laser?.y === right.laser?.y;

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
  return { shows, follows, sent, audience };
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
      if (current !== undefined && current.stream !== from.stream && request.takeOver !== true) {
        return Result.fail(
          roomFailure(
            "rejected",
            "Someone else is presenting these slides.",
            PRESENTING_TAKEN_DETAIL,
          ),
        );
      }
      const show: Show = {
        guestId: from.guestId,
        stream: from.stream,
        slideId: request.at.slideId,
        step: request.at.step,
        ...(request.laser == null ? {} : { laser: request.laser }),
      };
      if (sameShow(current, show)) return Result.succeed(unchanged());
      // One page presents one deck, and does not follow while it does.
      const elsewhere = [...live.shows]
        .filter(([deckId, other]) => other.stream === from.stream && deckId !== request.deckId)
        .map(([deckId]) => deckId);
      const rest = withoutShows(live, elsewhere, sent);
      const shows = new Map(rest.shows).set(request.deckId, show);
      const follows = new Map(rest.follows);
      follows.delete(from.stream);
      return Result.succeed({
        shows: { shows, follows, sent, audience: rest.audience },
        changed: true,
      });
    }
    case "stop": {
      if (live.shows.get(request.deckId)?.stream !== from.stream)
        return Result.succeed(unchanged());
      return Result.succeed({
        shows: withoutShows(live, [request.deckId], sent),
        changed: true,
      });
    }
    case "follow": {
      if (!take(sent, `follow:${from.stream}`, FOLLOW_LIMIT, now)) {
        return Result.fail(roomFailure("too_fast"));
      }
      const before = live.follows.get(from.stream);
      // Only a deck presented now can be followed; its followers go when it ends.
      const deckId =
        request.deckId !== null &&
        live.shows.has(request.deckId) &&
        live.shows.get(request.deckId)?.stream !== from.stream
          ? request.deckId
          : null;
      if (before?.deckId === (deckId ?? undefined)) return Result.succeed(unchanged());
      const follows = new Map(live.follows);
      if (deckId === null) follows.delete(from.stream);
      else follows.set(from.stream, { deckId, guestId: from.guestId });
      return Result.succeed({ shows: { ...live, follows, sent }, changed: true });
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

/** The shows once a page closed: what it presented ends, and it follows nothing. */
export function withoutStream(
  live: RoomShows,
  stream: string,
): { readonly shows: RoomShows; readonly changed: boolean } {
  const ended = [...live.shows]
    .filter(([, show]) => show.stream === stream)
    .map(([deckId]) => deckId);
  const followed = live.follows.has(stream);
  const keys = [...live.sent.keys()].filter((key) => key.endsWith(`:${stream}`));
  if (ended.length === 0 && !followed && keys.length === 0) return { shows: live, changed: false };
  const sent: Sent = new Map(live.sent);
  for (const key of keys) sent.delete(key);
  const rest = withoutShows(live, ended, sent);
  const follows = new Map(rest.follows);
  follows.delete(stream);
  return { shows: { ...rest, follows }, changed: ended.length > 0 || followed };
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
        followers: followers.size,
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
