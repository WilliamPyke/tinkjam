import { GuestId, GuestStreamEvent, type GuestPresentRequest } from "@t3tools/contracts";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_SHOWS,
  PRESENTING_TAKEN_DETAIL,
  presentRequest,
  presentingEventFor,
  streamsInPresent,
  withoutStream,
  type PresentFrom,
  type RoomShows,
} from "./presenting.ts";

const NOW = 1_000_000;
const decodeEvent = Schema.decodeSync(GuestStreamEvent);
const ada: PresentFrom = { stream: "ada-page", guestId: GuestId.make("ada"), presents: true };
const bea: PresentFrom = { stream: "bea-page", guestId: GuestId.make("bea"), presents: true };
const viewer: PresentFrom = {
  stream: "viewer-page",
  guestId: GuestId.make("viewer-1"),
  presents: false,
};

const presentAt = (from: PresentFrom, slideId: string, step = 0, takeOver = false) =>
  ({
    type: "present",
    stream: from.stream,
    deckId: "deck",
    at: { slideId, step },
    ...(takeOver ? { takeOver: true } : {}),
  }) as GuestPresentRequest;
const followDeck = (from: PresentFrom, deckId: string | null = "deck") =>
  ({ type: "follow", stream: from.stream, deckId }) as GuestPresentRequest;

function apply(live: RoomShows, from: PresentFrom, request: GuestPresentRequest, now = NOW) {
  return Result.getOrThrow(presentRequest(live, from, request, now)).shows;
}

describe("presenting", () => {
  it("lets only someone who can change the board present, and anyone follow", () => {
    expect(presentRequest(EMPTY_SHOWS, viewer, presentAt(viewer, "s1"), NOW)).toMatchObject({
      failure: { reason: "view_only" },
    });
    const shown = apply(EMPTY_SHOWS, ada, presentAt(ada, "s1", 2));
    const followed = apply(shown, viewer, followDeck(viewer));
    expect(presentingEventFor(followed)).toEqual({
      type: "presenting",
      presenting: [{ deckId: "deck", guestId: "ada", slideId: "s1", step: 2, followers: 1 }],
    });
    // A deck nobody presents cannot be followed, so it never counts a follower later.
    expect(apply(EMPTY_SHOWS, viewer, followDeck(viewer)).follows.size).toBe(0);
  });

  it("refuses a second presenter unless they take over, and keeps the followers", () => {
    const shown = apply(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), viewer, followDeck(viewer));
    expect(presentRequest(shown, bea, presentAt(bea, "s3"), NOW)).toMatchObject({
      failure: { status: 409, detail: PRESENTING_TAKEN_DETAIL },
    });
    // Bea's stop does not end Ada's presentation.
    const stop = { type: "stop", stream: bea.stream, deckId: "deck" } as const;
    expect(Result.getOrThrow(presentRequest(shown, bea, stop, NOW)).changed).toBe(false);
    const taken = apply(shown, bea, presentAt(bea, "s3", 0, true));
    expect(presentingEventFor(taken).presenting).toEqual([
      { deckId: "deck", guestId: "bea", slideId: "s3", step: 0, followers: 1 },
    ]);
    // Ada's page moving on now asks again rather than taking it back by accident.
    expect(Result.isFailure(presentRequest(taken, ada, presentAt(ada, "s2"), NOW))).toBe(true);
  });

  it("ends a presentation and its follows with the presenter's page, however it went", () => {
    const shown = apply(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), viewer, followDeck(viewer));
    expect(withoutStream(shown, "someone-else")).toEqual({ shows: shown, changed: false });
    const gone = withoutStream(shown, ada.stream);
    expect(gone.changed).toBe(true);
    expect(presentingEventFor(gone.shows).presenting).toEqual([]);
    expect(gone.shows.follows.size).toBe(0);
    expect([...gone.shows.sent.keys()].some((key) => key.endsWith(ada.stream))).toBe(false);
    // A follower going only takes them off the count.
    const left = withoutStream(shown, viewer.stream);
    expect(presentingEventFor(left.shows).presenting[0]?.followers).toBe(0);
  });

  it("counts each person following once, and never the presenter", () => {
    const secondPage: PresentFrom = { ...bea, stream: "bea-page-2" };
    let live = apply(EMPTY_SHOWS, ada, presentAt(ada, "s1"));
    for (const from of [bea, secondPage, viewer, { ...ada, stream: "ada-page-2" }]) {
      live = apply(live, from, followDeck(from));
    }
    expect(presentingEventFor(live).presenting[0]?.followers).toBe(2);
    expect(apply(live, viewer, followDeck(viewer, null)).follows.has(viewer.stream)).toBe(false);
  });

  it("moves one page's presentation to the deck it presents now", () => {
    const first = apply(EMPTY_SHOWS, ada, presentAt(ada, "s1"));
    const other = apply(first, ada, {
      ...presentAt(ada, "t1"),
      deckId: "other",
    } as GuestPresentRequest);
    expect(presentingEventFor(other).presenting.map((show) => show.deckId)).toEqual(["other"]);
  });

  it("limits how fast a page moves and reacts, and how fast a deck's audience reacts", () => {
    let live = apply(EMPTY_SHOWS, ada, presentAt(ada, "s1", 0));
    for (let step = 1; step < 20; step++) live = apply(live, ada, presentAt(ada, "s1", step));
    expect(presentRequest(live, ada, presentAt(ada, "s2"), NOW)).toMatchObject({
      failure: { reason: "too_fast" },
    });
    expect(Result.isSuccess(presentRequest(live, ada, presentAt(ada, "s2"), NOW + 1_001))).toBe(
      true,
    );

    const react = (from: PresentFrom) =>
      ({
        type: "react",
        stream: from.stream,
        deckId: "deck",
        reaction: "👏",
      }) as GuestPresentRequest;
    // Someone not in Present on the deck cannot react to it.
    expect(presentRequest(live, viewer, react(viewer), NOW)).toMatchObject({
      failure: { reason: "rejected" },
    });
    live = apply(live, viewer, followDeck(viewer));
    for (let index = 0; index < 4; index++) {
      const sent = Result.getOrThrow(presentRequest(live, viewer, react(viewer), NOW));
      expect(sent.reaction).toEqual({ type: "reaction", deckId: "deck", reaction: "👏" });
      expect(sent.changed).toBe(false);
      live = sent.shows;
    }
    expect(presentRequest(live, viewer, react(viewer), NOW)).toMatchObject({
      failure: { reason: "too_fast" },
    });

    const audience = Array.from({ length: 6 }, (_, index) => ({
      ...viewer,
      stream: `audience-${index}`,
      guestId: GuestId.make(`viewer-a${index}`),
    }));
    for (const from of audience) live = apply(live, from, followDeck(from), NOW + 5_000);
    let taken = 0;
    for (const from of audience) {
      for (let index = 0; index < 4; index++) {
        const sent = presentRequest(live, from, react(from), NOW + 5_000);
        if (Result.isSuccess(sent)) {
          taken++;
          live = sent.success.shows;
        }
      }
    }
    expect(taken).toBe(20);
  });

  it("sends a reaction to the deck's presenter and followers only", () => {
    let live = apply(EMPTY_SHOWS, ada, presentAt(ada, "s1"));
    live = apply(live, viewer, followDeck(viewer));
    live = apply(live, bea, { ...presentAt(bea, "t1"), deckId: "other" } as GuestPresentRequest);
    expect([...streamsInPresent(live, "deck")].toSorted()).toEqual([ada.stream, viewer.stream]);
  });

  it("is an event every client can read", () => {
    const live = apply(EMPTY_SHOWS, ada, {
      ...presentAt(ada, "s1"),
      laser: { x: 0.25, y: 0.5 },
    } as GuestPresentRequest);
    const event = presentingEventFor(live, "page-id");
    expect(decodeEvent(event)).toEqual(event);
    expect(event.presenting[0]?.laser).toEqual({ x: 0.25, y: 0.5 });
  });
});
