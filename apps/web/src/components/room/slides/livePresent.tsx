import {
  type GuestId,
  type GuestPresentRequest,
  ROOM_LOOSE_DECK,
  ROOM_POLL_LIMITS,
  ROOM_PRESENT_REACT_LIMIT,
  ROOM_QUESTION_LIMITS,
  type RoomPresentReaction,
  type RoomPresenting,
  type RoomStroke,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import type { Atom } from "effect/reactivity";
import { type ComponentProps, useState } from "react";

import {
  NO_AUDIENCE,
  NO_DRAWINGS,
  type PresentAudience,
  type PresentDrawings,
} from "../../../guest/presentAudience";
import { randomUUID } from "~/lib/utils";
import { Button } from "../../ui/button";
import { BoardFloat } from "../BoardChrome";
import type { SlidePlayAt } from "./slidePlay.logic";
import type { PresentAnswer, PresentAt } from "./slidePresent.logic";
import type { SlidePresent } from "./SlidePresent";
import { SlidePresentLater } from "./slidesLater";
import type { SlidePoint } from "./SlideStage";

/**
 * Presenting to the others on a board whose host passes it on. Each atom holds its own live
 * state, so a step moving on renders Present and never the board.
 */
export interface LivePresentLink {
  readonly me: GuestId | null;
  /** Someone on the board who can change it; anyone else follows only. */
  readonly canPresent: boolean;
  readonly nameOf: (guestId: GuestId) => string;
  readonly presenting: Atom.Atom<{
    readonly presenting: ReadonlyArray<RoomPresenting>;
    /** Null until this page's stream named it; nothing is sent before then. */
    readonly stream: string | null;
  }>;
  /** Who presents which deck, and whether their page is gone for now; changed only when that does. */
  readonly presenters: Atom.Atom<
    ReadonlyArray<{ readonly deckId: string; readonly guestId: GuestId; readonly away?: true }>
  >;
  readonly reaction: Atom.Atom<{
    readonly deckId: string;
    readonly reaction: string;
    readonly count: number;
  } | null>;
  /** What is drawn over the slides of the deck this page has in Present. */
  readonly drawings: Atom.Atom<{
    readonly deckId: string;
    readonly drawings: PresentDrawings;
  } | null>;
  /** The polls and questions of the deck this page has in Present. */
  readonly audience: Atom.Atom<{
    readonly deckId: string;
    readonly audience: PresentAudience;
  } | null>;
  /** Shows on this page, at once, what it drew on a slide. */
  readonly drawn: (deckId: string, slideId: string, strokes: ReadonlyArray<RoomStroke>) => void;
  readonly send: (request: GuestPresentRequest) => Promise<PresentAnswer>;
  /** One per page, as the board host counts this page's reactions. */
  readonly takeReaction: ReturnType<typeof reactionLimiter>;
}

export const deckIdOf = (deck: { readonly sectionId: string | undefined }) =>
  deck.sectionId ?? ROOM_LOOSE_DECK;

// Names this page to the board host while it is open, so its vote and questions stay its own when
// its connection comes back.
const PAGE_ID = randomUUID();

// A step goes at once; a laser moving goes at most this often, the last one always.
const PRESENT_EVERY_MS = 80;

interface WaitingPresent {
  request: GuestPresentRequest;
  readonly answers: Array<(answer: PresentAnswer) => void>;
}

/** Sends a request to present, keeping only the latest while one waits its turn. */
export function presentSender(
  post: (request: GuestPresentRequest) => Promise<Response>,
): (request: GuestPresentRequest) => Promise<PresentAnswer> {
  const sent: { lastAt: number; waiting: WaitingPresent | null } = { lastAt: 0, waiting: null };
  const answerOf = async (request: GuestPresentRequest): Promise<PresentAnswer> => {
    sent.lastAt = Date.now();
    const response = await post(request).catch(() => null);
    if (response === null) return "failed";
    if (response.ok) return "ok";
    const body: unknown = await response.json().catch(() => null);
    const detail =
      typeof body === "object" && body !== null && "detail" in body ? body.detail : null;
    return detail === "presenting"
      ? "taken"
      : detail === "not_presenting"
        ? "not_presenting"
        : detail === "presenting_ended"
          ? "ended"
          : "failed";
  };
  return (request) => {
    if (request.type !== "present") return answerOf(request);
    const waiting = sent.waiting;
    if (waiting !== null) {
      waiting.request = request;
      return new Promise((resolve) => waiting.answers.push(resolve));
    }
    const wait = sent.lastAt + PRESENT_EVERY_MS - Date.now();
    if (wait <= 0) return answerOf(request);
    const queued: WaitingPresent = { request, answers: [] };
    sent.waiting = queued;
    setTimeout(() => {
      sent.waiting = null;
      void answerOf(queued.request).then((answer) => {
        for (const resolve of queued.answers) resolve(answer);
      });
    }, wait);
    return new Promise((resolve) => queued.answers.push(resolve));
  };
}

// Requests reach the host a little apart from when they left, so the browser waits a bit longer.
const REACT_MARGIN_MS = 250;

/**
 * Holds this page's reactions to what the board host takes, so none is sent to be refused: each
 * says whether it may go now, and how long until the next one may.
 */
export function reactionLimiter() {
  const windowMs = ROOM_PRESENT_REACT_LIMIT.windowMs + REACT_MARGIN_MS;
  let sent: ReadonlyArray<number> = [];
  return (now: number): { readonly taken: boolean; readonly wait: number } => {
    sent = sent.filter((at) => now - at < windowMs);
    const taken = sent.length < ROOM_PRESENT_REACT_LIMIT.count;
    if (taken) sent = [...sent, now];
    const first = sent[0];
    return {
      taken,
      wait:
        sent.length < ROOM_PRESENT_REACT_LIMIT.count || first === undefined
          ? 0
          : first + windowMs - now,
    };
  };
}

/**
 * Holds requests of one kind (votes, upvotes) to what the board host takes, `limit` in a while,
 * so none is sent to be refused. One per key is in flight at a time; while it waits, a later one
 * with the same key replaces it and the earlier answers "replaced", so the latest always goes.
 */
export function heldSender<Answer>(limit: {
  readonly count: number;
  readonly windowMs: number;
}): (key: string, go: () => Promise<Answer>) => Promise<Answer | "replaced"> {
  const windowMs = limit.windowMs + REACT_MARGIN_MS;
  let sent: ReadonlyArray<number> = [];
  const busy = new Set<string>();
  const waiting = new Map<
    string,
    { go: () => Promise<Answer>; done: (answer: Answer | "replaced") => void }
  >();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pump = () => {
    for (const [key, one] of waiting) {
      if (busy.has(key)) continue;
      const now = Date.now();
      sent = sent.filter((at) => now - at < windowMs);
      const first = sent[0];
      if (sent.length >= limit.count && first !== undefined) {
        if (timer === undefined) {
          timer = setTimeout(
            () => {
              timer = undefined;
              pump();
            },
            first + windowMs - now,
          );
        }
        return;
      }
      sent = [...sent, now];
      waiting.delete(key);
      busy.add(key);
      void one.go().then((answer) => {
        busy.delete(key);
        one.done(answer);
        pump();
      });
    }
  };
  return (key, go) =>
    new Promise((done) => {
      waiting.get(key)?.done("replaced");
      waiting.set(key, { go, done });
      pump();
    });
}

/** Present with this deck's live presentation, where the board passes one on. */
export function LiveSlidePresent({
  link,
  deckId,
  follow,
  ...props
}: Omit<ComponentProps<typeof SlidePresent>, "live"> & {
  readonly link: LivePresentLink | undefined;
  readonly deckId: string;
  /** Opened to follow: from a link to present, or the board's Follow. */
  readonly follow: boolean;
}) {
  if (link === undefined) return <SlidePresentLater {...props} />;
  return <LinkedSlidePresent link={link} deckId={deckId} follow={follow} {...props} />;
}

function LinkedSlidePresent({
  link,
  deckId,
  follow,
  ...props
}: Omit<ComponentProps<typeof SlidePresent>, "live"> & {
  readonly link: LivePresentLink;
  readonly deckId: string;
  readonly follow: boolean;
}) {
  const { presenting, stream } = useAtomValue(link.presenting);
  const reaction = useAtomValue(link.reaction);
  const drawn = useAtomValue(link.drawings);
  const audience = useAtomValue(link.audience);
  const show = presenting.find((one) => one.deckId === deckId) ?? null;
  const [held] = useState(() => ({
    votes: heldSender<PresentAnswer>(ROOM_POLL_LIMITS.votes),
    upvotes: heldSender<PresentAnswer>(ROOM_QUESTION_LIMITS.upvotes),
  }));
  const send = (request: DistributiveOmit<GuestPresentRequest, "stream">) =>
    stream === null
      ? Promise.resolve<PresentAnswer>("failed")
      : link.send({ ...request, stream } as GuestPresentRequest);
  return (
    <SlidePresentLater
      {...props}
      live={{
        show,
        me: link.me,
        canPresent: link.canPresent,
        follow,
        nameOf: link.nameOf,
        stream,
        reaction: reaction?.deckId === deckId ? reaction : null,
        present: (
          at: PresentAt,
          laser: SlidePoint | null,
          takeOver: boolean,
          resume?: true,
          play?: SlidePlayAt | null,
        ) =>
          send({
            type: "present",
            deckId,
            at,
            ...(laser === null ? {} : { laser }),
            ...(play === undefined || play === null
              ? {}
              : {
                  play: {
                    slideId: play.slideId,
                    state: play.state.map(([key, value]) => [key, value] as const),
                  },
                }),
            ...(takeOver ? { takeOver: true } : {}),
            ...(resume === true ? { resume } : {}),
          }),
        stop: () => void send({ type: "stop", deckId }),
        leave: () => void send({ type: "leave" }),
        following: (on: boolean) =>
          void send({ type: "follow", deckId: on ? deckId : null, page: PAGE_ID }),
        react: (sent: RoomPresentReaction) => {
          const turn = link.takeReaction(Date.now());
          if (turn.taken) void send({ type: "react", deckId, reaction: sent });
          return turn.wait;
        },
        drawings: drawn?.deckId === deckId ? drawn.drawings : NO_DRAWINGS,
        drawn: (slideId, strokes) => link.drawn(deckId, slideId, strokes),
        draw: (request) => send({ ...request, deckId }),
        audience: audience?.deckId === deckId ? audience.audience : NO_AUDIENCE,
        poll: (poll) => send({ type: "poll", deckId, ...poll }),
        vote: (slideId, pollId, option) =>
          held.votes(`${slideId}:${pollId}`, () =>
            send({ type: "vote", deckId, slideId, pollId, option }),
          ),
        ask: (text) => send({ type: "ask", deckId, text }),
        upvote: (questionId, on) =>
          held.upvotes(questionId, () => send({ type: "upvote", deckId, questionId, on })),
        moderate: (questionId, action) =>
          void send({ type: "moderate", deckId, questionId, action }),
      }}
    />
  );
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * "Ada is presenting Pitch deck" for each deck someone else presents, with a way to follow, in
 * the board's own notices, and "You were presenting Pitch deck" for one this person's page left
 * while it waits for them. Reads who presents apart from the board, so it alone re-renders.
 */
export function PresentingNotices({
  link,
  decks,
  presentingDeckId,
  onFollow,
  onGoOn,
}: {
  readonly link: LivePresentLink | undefined;
  readonly decks: ReadonlyArray<{
    readonly sectionId: string | undefined;
    readonly title: string;
    readonly slides: ReadonlyArray<{ readonly id: string }>;
  }>;
  /** The deck this person has in Present, which needs no notice. */
  readonly presentingDeckId: string | null;
  readonly onFollow: (slideId: string) => void;
  /** Presents again a deck this person's page left, from the slide and step it had got to. */
  readonly onGoOn: (slideId: string, step: number) => void;
}) {
  if (link === undefined) return null;
  return (
    <PresentersNotices
      link={link}
      decks={decks}
      presentingDeckId={presentingDeckId}
      onFollow={onFollow}
      onGoOn={onGoOn}
    />
  );
}

function PresentersNotices({
  link,
  decks,
  presentingDeckId,
  onFollow,
  onGoOn,
}: Parameters<typeof PresentingNotices>[0] & { readonly link: LivePresentLink }) {
  const presenters = useAtomValue(link.presenters);
  return presenters.flatMap(({ deckId, guestId, away }) => {
    const deck = decks.find((candidate) => deckIdOf(candidate) === deckId);
    const first = deck?.slides[0];
    if (deckId === presentingDeckId || first === undefined) return [];
    // This person's page that presented is gone: the presentation waits a while for them.
    if (guestId === link.me) {
      return away && link.canPresent
        ? [
            <PresentLeftNotice
              key={deckId}
              link={link}
              deckId={deckId}
              title={deck?.title ?? ""}
              slideIds={deck?.slides.map((slide) => slide.id) ?? []}
              onGoOn={onGoOn}
            />,
          ]
        : [];
    }
    // A presenter whose page is gone may be back in a moment; until then there is nothing to follow.
    if (away) return [];
    return [
      <BoardFloat key={deckId} className="gap-2 py-1 ps-3 pe-1 text-xs" data-board-presenting>
        {link.nameOf(guestId)} is presenting {deck?.title}
        <Button size="xs" variant="outline" onClick={() => onFollow(first.id)}>
          Follow
        </Button>
      </BoardFloat>,
    ];
  });
}

/**
 * "You were presenting Pitch deck", for a presentation this person's page left: going on takes it
 * back where it was, with everyone following; ending it tells them it ended.
 */
function PresentLeftNotice({
  link,
  deckId,
  title,
  slideIds,
  onGoOn,
}: {
  readonly link: LivePresentLink;
  readonly deckId: string;
  readonly title: string;
  readonly slideIds: ReadonlyArray<string>;
  readonly onGoOn: (slideId: string, step: number) => void;
}) {
  const { presenting, stream } = useAtomValue(link.presenting);
  const show = presenting.find((one) => one.deckId === deckId);
  const first = slideIds[0];
  if (show === undefined || first === undefined) return null;
  const there = slideIds.includes(show.slideId);
  return (
    <BoardFloat className="gap-2 py-1 ps-3 pe-1 text-xs" data-board-presenting>
      You were presenting {title}
      <Button
        size="xs"
        variant="outline"
        onClick={() => onGoOn(there ? show.slideId : first, there ? show.step : 0)}
      >
        Go on
      </Button>
      <Button
        size="xs"
        variant="outline"
        disabled={stream === null}
        onClick={() => {
          if (stream !== null) void link.send({ type: "stop", deckId, stream });
        }}
      >
        End
      </Button>
    </BoardFloat>
  );
}
