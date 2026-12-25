import { GuestId, GuestPresentRequest, GuestStreamEvent } from "@t3tools/contracts";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { audienceEventFor } from "./audience.ts";
import {
  AWAY_GRACE_MS,
  AWAY_TOTAL_MS,
  EMPTY_SHOWS,
  nextAwayEnd,
  PRESENTING_ENDED_DETAIL,
  PRESENTING_TAKEN_DETAIL,
  presentRequest,
  presentingEventFor,
  streamsInPresent,
  withoutAwayPast,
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
  }) as Extract<GuestPresentRequest, { readonly type: "present" }>;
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

  it("ends a presentation and its follows at once with a presenter's page that was ended", () => {
    const shown = apply(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), viewer, followDeck(viewer));
    expect(withoutStream(shown, "someone-else", NOW)).toEqual({ shows: shown, changed: false });
    const gone = withoutStream(shown, ada.stream, null);
    expect(gone.changed).toBe(true);
    expect(presentingEventFor(gone.shows).presenting).toEqual([]);
    expect(gone.shows.follows.size).toBe(0);
    expect([...gone.shows.sent.keys()].some((key) => key.endsWith(ada.stream))).toBe(false);
    // A follower going only takes them off the count.
    const left = withoutStream(shown, viewer.stream, NOW);
    expect(presentingEventFor(left.shows).presenting[0]?.followers).toBe(0);
  });

  it("waits for the presenter's page to come back, and gives the same person it back", () => {
    const shown = apply(
      apply(EMPTY_SHOWS, ada, { ...presentAt(ada, "s1", 2), laser: { x: 0.5, y: 0.5 } }),
      viewer,
      followDeck(viewer),
    );
    const away = withoutStream(shown, ada.stream, NOW);
    expect(away.changed).toBe(true);
    expect(presentingEventFor(away.shows).presenting).toEqual([
      { deckId: "deck", guestId: "ada", slideId: "s1", step: 2, followers: 1, away: true },
    ]);
    expect(nextAwayEnd(away.shows)).toBe(NOW + AWAY_GRACE_MS);
    expect(withoutAwayPast(away.shows, NOW + AWAY_GRACE_MS - 1).changed).toBe(false);
    // The followers stay, and someone may still start following.
    const followed = apply(away.shows, bea, followDeck(bea));
    expect(followed.follows.size).toBe(2);
    const back: PresentFrom = { ...ada, stream: "ada-page-2" };
    const resumed = apply(followed, back, presentAt(back, "s2"), NOW + 10_000);
    expect(presentingEventFor(resumed).presenting).toEqual([
      { deckId: "deck", guestId: "ada", slideId: "s2", step: 0, followers: 2 },
    ]);
    expect(streamsInPresent(resumed, "deck")).toEqual(
      new Set(["ada-page-2", viewer.stream, bea.stream]),
    );
    expect(nextAwayEnd(resumed)).toBeNull();
    // While the page presents, the same person's other page asks to take over as before.
    const other: PresentFrom = { ...ada, stream: "ada-page-3" };
    expect(presentRequest(resumed, other, presentAt(other, "s1"), NOW)).toMatchObject({
      failure: { detail: PRESENTING_TAKEN_DETAIL },
    });
    // A page whose old stream the host has not noticed gone yet says it is coming back.
    const said = apply(resumed, other, { ...presentAt(other, "s1"), resume: true });
    expect(said.shows.get("deck")?.stream).toBe(other.stream);
  });

  it("lets only a presenting page say it is leaving, which waits for it as a dropped one does", () => {
    const shown = apply(
      apply(EMPTY_SHOWS, ada, presentAt(ada, "s1", 2)),
      viewer,
      followDeck(viewer),
    );
    const leave = (from: PresentFrom) => ({ type: "leave", stream: from.stream }) as const;
    const left = Result.getOrThrow(presentRequest(shown, ada, leave(ada), NOW));
    expect([left.left, left.changed]).toEqual([true, false]);
    // A page presenting nothing goes on as it was, and says so no faster than it follows.
    let live = shown;
    for (let index = 0; index < 10; index++) {
      const said = Result.getOrThrow(presentRequest(live, viewer, leave(viewer), NOW));
      expect(said.left).toBeUndefined();
      live = said.shows;
    }
    expect(presentRequest(live, viewer, leave(viewer), NOW)).toMatchObject({
      failure: { reason: "too_fast" },
    });
    // The host ends the page's stream as if it dropped: the presentation waits, and is not stopped.
    const away = withoutStream(left.shows, ada.stream, NOW).shows;
    expect(presentingEventFor(away).presenting).toEqual([
      { deckId: "deck", guestId: "ada", slideId: "s1", step: 2, followers: 1, away: true },
    ]);
    const back: PresentFrom = { ...ada, stream: "ada-page-2" };
    const resumed = apply(away, back, { ...presentAt(back, "s1", 2), resume: true }, NOW + 500);
    expect(presentingEventFor(resumed).presenting).toEqual([
      { deckId: "deck", guestId: "ada", slideId: "s1", step: 2, followers: 1 },
    ]);
    const decode = Schema.decodeUnknownOption(Schema.fromJsonString(GuestPresentRequest));
    expect(decode(JSON.stringify(leave(ada)))._tag).toBe("Some");
  });

  it("ends the presentation when its presenter does not come back in time", () => {
    const shown = apply(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), viewer, followDeck(viewer));
    const away = withoutStream(shown, ada.stream, NOW).shows;
    const ended = withoutAwayPast(away, NOW + AWAY_GRACE_MS);
    expect(ended.changed).toBe(true);
    expect(ended.shows.shows.size).toBe(0);
    expect(ended.shows.follows.size).toBe(0);
    expect(nextAwayEnd(ended.shows)).toBeNull();
    // Coming back to it is told it ended, and starts nothing; presenting anew starts again.
    const back: PresentFrom = { ...ada, stream: "ada-page-2" };
    expect(
      presentRequest(ended.shows, back, { ...presentAt(back, "s1"), resume: true }, NOW),
    ).toMatchObject({ failure: { detail: PRESENTING_ENDED_DETAIL } });
    expect(apply(ended.shows, back, presentAt(back, "s1")).shows.size).toBe(1);
  });

  it("never lets dropping again keep a presentation waiting past its whole allowance", () => {
    let live = withoutStream(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), ada.stream, NOW).shows;
    for (let round = 0; round < 10; round++) {
      const until = nextAwayEnd(live) ?? 0;
      expect(until).toBeLessThanOrEqual(NOW + AWAY_TOTAL_MS);
      const page: PresentFrom = { ...ada, stream: `ada-page-${round}` };
      live = apply(live, page, presentAt(page, "s1"), until - 1);
      live = withoutStream(live, page.stream, until - 1).shows;
    }
    expect(withoutAwayPast(live, NOW + AWAY_TOTAL_MS).shows.shows.size).toBe(0);
    // Back with none of it left, the next drop ends it at once.
    const page: PresentFrom = { ...ada, stream: "ada-last" };
    const until = nextAwayEnd(live) ?? 0;
    live = apply(live, page, presentAt(page, "s1"), until);
    expect(withoutStream(live, page.stream, until).shows.shows.size).toBe(0);
  });

  it("refuses someone else coming back as the presenter, and lets them present while away", () => {
    const shown = apply(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), viewer, followDeck(viewer));
    const away = withoutStream(shown, ada.stream, NOW).shows;
    expect(presentRequest(away, bea, { ...presentAt(bea, "s1"), resume: true }, NOW)).toMatchObject(
      { failure: { detail: PRESENTING_TAKEN_DETAIL } },
    );
    expect(presentRequest(away, viewer, presentAt(viewer, "s1", 0, true), NOW)).toMatchObject({
      failure: { reason: "view_only" },
    });
    // Nobody is asked to take over from a page that is gone.
    const taken = apply(away, bea, presentAt(bea, "s3"));
    expect(presentingEventFor(taken).presenting).toEqual([
      { deckId: "deck", guestId: "bea", slideId: "s3", step: 0, followers: 1 },
    ]);
    expect(nextAwayEnd(taken)).toBeNull();
    const back: PresentFrom = { ...ada, stream: "ada-page-2" };
    expect(
      presentRequest(taken, back, { ...presentAt(back, "s1"), resume: true }, NOW),
    ).toMatchObject({ failure: { detail: PRESENTING_TAKEN_DETAIL } });
    // Ada following now counts among Bea's followers.
    expect(presentingEventFor(apply(taken, back, followDeck(back))).presenting[0]?.followers).toBe(
      2,
    );
  });

  it("ends a presentation stopped on purpose at once, even while its page is away", () => {
    const shown = apply(apply(EMPTY_SHOWS, ada, presentAt(ada, "s1")), viewer, followDeck(viewer));
    const stop = (from: PresentFrom) =>
      ({ type: "stop", stream: from.stream, deckId: "deck" }) as const;
    expect(apply(shown, ada, stop(ada)).shows.size).toBe(0);
    const away = withoutStream(shown, ada.stream, NOW).shows;
    expect(apply(away, bea, stop(bea)).shows.size).toBe(1);
    const back: PresentFrom = { ...ada, stream: "ada-page-2" };
    const stopped = apply(away, back, stop(back));
    expect(stopped.shows.size).toBe(0);
    expect(nextAwayEnd(stopped)).toBeNull();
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
      play: {
        slideId: "s1",
        state: [
          ["ab12cd", "ef34gh"],
          ["~ij56kl", "v1-fade|m120,-40,1.2,15"],
        ],
      },
    } as GuestPresentRequest);
    const event = presentingEventFor(live, "page-id");
    expect(decodeEvent(event)).toEqual(event);
    expect(event.presenting[0]?.laser).toEqual({ x: 0.25, y: 0.5 });
    expect(event.presenting[0]?.play?.state).toHaveLength(2);
    const decodeRequest = Schema.decodeUnknownResult(GuestPresentRequest);
    for (const state of [
      [["<b>", "1"]],
      [["ab12cd", "javascript:alert(1)"]],
      [["ab12cd", "x".repeat(65)]],
      Array.from({ length: 65 }, (_, at) => [`p${String(at).padStart(4, "0")}`, "1"]),
    ]) {
      const request = { ...presentAt(ada, "s1"), play: { slideId: "s1", state } };
      expect(Result.isFailure(decodeRequest(request))).toBe(true);
    }
  });

  it("passes on what the shown slide's pieces show, and nothing for another slide", () => {
    const play = { slideId: "s1", state: [["ab12cd", "1"]] as Array<[string, string]> };
    const shown = apply(EMPTY_SHOWS, ada, { ...presentAt(ada, "s1"), play });
    expect(presentingEventFor(shown).presenting[0]?.play).toEqual(play);
    const same = presentRequest(shown, ada, { ...presentAt(ada, "s1"), play }, NOW + 100);
    expect(Result.getOrThrow(same).changed).toBe(false);
    const moved = Result.getOrThrow(
      presentRequest(
        shown,
        ada,
        { ...presentAt(ada, "s1"), play: { ...play, state: [["ab12cd", "2"]] } },
        NOW + 200,
      ),
    );
    expect(moved.changed).toBe(true);
    const stale = apply(shown, ada, { ...presentAt(ada, "s2"), play }, NOW + 300);
    expect(presentingEventFor(stale).presenting[0]?.play).toBeUndefined();
    // A follower who comes while the presenter's page is away still sees the pieces as they were.
    const away = withoutStream(shown, ada.stream, NOW + 400);
    expect(presentingEventFor(away.shows).presenting[0]?.play).toEqual(play);
  });

  it("keeps each slide's pieces for the whole presentation, for late followers and whoever takes over", () => {
    const flipped = { slideId: "s2", state: [["card01", "1"]] as Array<[string, string]> };
    const linked = { slideId: "s1", state: [["tile01", "tile02"]] as Array<[string, string]> };
    let live = apply(EMPTY_SHOWS, ada, { ...presentAt(ada, "s1"), play: linked });
    live = apply(live, ada, { ...presentAt(ada, "s2"), play: flipped }, NOW + 100);
    // Leaving a slide says nothing of its pieces: they stay as the presenter left them.
    live = apply(live, ada, presentAt(ada, "s3"), NOW + 200);
    expect(presentingEventFor(live).presenting[0]?.play).toBeUndefined();
    live = apply(live, viewer, followDeck(viewer), NOW + 300);
    const plays = (stream: string, shows = live) =>
      audienceEventFor(shows, "deck", stream, { polls: false, questions: false, plays: true })
        .plays;
    expect(plays(viewer.stream)).toEqual([linked, flipped]);
    // Back on a slide, its pieces come with it for everyone following.
    live = apply(live, ada, presentAt(ada, "s2"), NOW + 400);
    expect(presentingEventFor(live).presenting[0]?.play).toEqual(flipped);
    // Turned back to rest, the slide has nothing kept.
    live = apply(
      live,
      ada,
      { ...presentAt(ada, "s2"), play: { slideId: "s2", state: [] } },
      NOW + 500,
    );
    expect(presentingEventFor(live).presenting[0]?.play).toBeUndefined();
    expect(plays(viewer.stream)).toEqual([linked]);
    // Taking over hands them on.
    live = apply(live, bea, presentAt(bea, "s1", 0, true), NOW + 600);
    expect(presentingEventFor(live).presenting[0]).toMatchObject({ guestId: "bea", play: linked });
    expect(plays(bea.stream)).toEqual([linked]);
    // A new presentation starts with nothing.
    const ended = apply(live, bea, { type: "stop", stream: bea.stream, deckId: "deck" });
    const again = apply(ended, ada, presentAt(ada, "s1"), NOW + 700);
    expect(presentingEventFor(again).presenting[0]?.play).toBeUndefined();
    expect(plays(ada.stream, again)).toEqual([]);
  });

  it("keeps at most a few hundred short entries a presentation, the slides used longest ago going first", () => {
    let live = EMPTY_SHOWS;
    for (let slide = 0; slide < 6; slide++) {
      const state = Array.from(
        { length: 64 },
        (_, at) => [`p${String(at).padStart(4, "0")}`, "1"] as [string, string],
      );
      const slideId = `s${slide}`;
      live = apply(
        live,
        ada,
        { ...presentAt(ada, slideId), play: { slideId, state } },
        NOW + slide * 100,
      );
    }
    const kept = audienceEventFor(live, "deck", ada.stream, {
      polls: false,
      questions: false,
      plays: true,
    }).plays;
    expect(kept?.map((one) => one.slideId)).toEqual(["s2", "s3", "s4", "s5"]);
    expect(kept?.reduce((sum, one) => sum + one.state.length, 0)).toBeLessThanOrEqual(256);
  });
});
