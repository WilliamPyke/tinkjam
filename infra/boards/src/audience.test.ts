import {
  GuestId,
  GuestPresentRequest,
  GuestStreamEvent,
  ROOM_POLL_LIMITS,
  ROOM_PRESENT_DRAW_LIMITS,
  ROOM_QUESTION_LIMITS,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { audienceEventFor, drawEventFor } from "./audience.ts";
import {
  EMPTY_SHOWS,
  presentRequest,
  withoutStream,
  type PresentFrom,
  type RoomShows,
} from "./presenting.ts";

const NOW = 1_000_000;
const decodeEvent = Schema.decodeSync(GuestStreamEvent);
const decodeRequest = Schema.decodeUnknownOption(GuestPresentRequest);
const ada: PresentFrom = { stream: "ada-page", guestId: GuestId.make("ada"), presents: true };
const bea: PresentFrom = { stream: "bea-page", guestId: GuestId.make("bea"), presents: true };
const cal: PresentFrom = { stream: "cal-page", guestId: GuestId.make("cal"), presents: false };
const viewer: PresentFrom = {
  stream: "viewer-page",
  guestId: GuestId.make("viewer-1"),
  presents: false,
  viewLink: true,
};

type Request = { readonly type: string } & Record<string, unknown>;
const ask = (live: RoomShows, from: PresentFrom, request: Request, now = NOW) =>
  presentRequest(
    live,
    from,
    { stream: from.stream, deckId: "deck", ...request } as GuestPresentRequest,
    now,
  );
const apply = (live: RoomShows, from: PresentFrom, request: Request, now = NOW) =>
  Result.getOrThrow(ask(live, from, request, now));

/** Ada presents slide `s1`; Bea and someone on the view link follow. */
function presenting(): RoomShows {
  let live = apply(EMPTY_SHOWS, ada, { type: "present", at: { slideId: "s1", step: 0 } }).shows;
  for (const from of [bea, viewer]) live = apply(live, from, { type: "follow" }).shows;
  return live;
}
const stroke = (strokeId: string, points: ReadonlyArray<number>, slideId = "s1") => ({
  type: "draw",
  slideId,
  strokeId,
  ink: "red",
  pen: "thin",
  points,
});
const poll = (pollId: string, extra: Record<string, unknown> = {}) => ({
  type: "poll",
  slideId: "s1",
  pollId,
  options: 3,
  shown: false,
  closed: false,
  ...extra,
});
const vote = (option: number, pollId = "p1") => ({
  type: "vote",
  slideId: "s1",
  pollId,
  option,
});

describe("drawing while presenting", () => {
  it("lets only the presenter draw, and passes each stroke's new points on", () => {
    const live = presenting();
    for (const from of [bea, viewer]) {
      expect(ask(live, from, stroke("a", [1, 2]))).toMatchObject({
        failure: { reason: "rejected" },
      });
    }
    const first = apply(live, ada, stroke("a", [10, 20, 30, 40]));
    const more = apply(first.shows, ada, stroke("a", [50, 60]));
    expect(more.draw).toEqual({
      type: "draw",
      deckId: "deck",
      slideId: "s1",
      add: { id: "a", ink: "red", pen: "thin", points: [50, 60] },
    });
    expect(decodeEvent(more.draw!)).toEqual(more.draw);
    expect(drawEventFor(more.shows, "deck", "s1").strokes).toEqual([
      { id: "a", ink: "red", pen: "thin", points: [10, 20, 30, 40, 50, 60] },
    ]);
    // A point below the slide, or half a point, is refused.
    expect(ask(live, ada, stroke("b", [10, 1_500]))).toMatchObject({
      failure: { reason: "invalid" },
    });
    expect(ask(live, ada, stroke("b", [10]))).toMatchObject({ failure: { reason: "invalid" } });
  });

  it("caps strokes on a slide and points in a stroke", () => {
    let live = presenting();
    const full = Array.from({ length: ROOM_PRESENT_DRAW_LIMITS.pointsPerBatch * 2 }, () => 5);
    for (let batch = 0; batch < 5; batch++) {
      live = apply(live, ada, stroke("long", full), NOW + batch * 1_000).shows;
    }
    expect(drawEventFor(live, "deck", "s1").strokes?.[0]?.points.length).toBe(
      ROOM_PRESENT_DRAW_LIMITS.pointsPerStroke * 2,
    );
    expect(ask(live, ada, stroke("long", [1, 1]), NOW + 9_000)).toMatchObject({
      failure: { reason: "limit" },
    });
    for (let index = 1; index < ROOM_PRESENT_DRAW_LIMITS.strokesPerSlide; index++) {
      live = apply(live, ada, stroke(`s${index}`, [1, 1]), NOW + 10_000 + index * 100).shows;
    }
    expect(ask(live, ada, stroke("one-more", [1, 1]), NOW + 50_000)).toMatchObject({
      failure: { reason: "limit" },
    });
    // Another slide has room of its own.
    expect(Result.isSuccess(ask(live, ada, stroke("x", [1, 1], "s2"), NOW + 50_000))).toBe(true);
  });

  it("limits how fast the pen sends, as the laser", () => {
    let live = presenting();
    for (let batch = 0; batch < 20; batch++) live = apply(live, ada, stroke("a", [1, 1])).shows;
    expect(ask(live, ada, stroke("a", [1, 1]))).toMatchObject({ failure: { reason: "too_fast" } });
  });

  it("erases a stroke or clears the slide, and sends what is left", () => {
    let live = presenting();
    live = apply(live, ada, stroke("a", [1, 1])).shows;
    live = apply(live, ada, stroke("b", [2, 2])).shows;
    const erased = apply(live, ada, { type: "erase", slideId: "s1", strokeId: "a" });
    expect(erased.draw?.strokes?.map((one) => one.id)).toEqual(["b"]);
    const cleared = apply(erased.shows, ada, { type: "erase", slideId: "s1", strokeId: null });
    expect(cleared.draw?.strokes).toEqual([]);
    expect(drawEventFor(cleared.shows, "deck", "s1").strokes).toEqual([]);
  });

  it("keeps each slide's drawing through a take over, and forgets it when the presentation ends", () => {
    let live = presenting();
    live = apply(live, ada, stroke("a", [1, 1])).shows;
    live = apply(live, ada, { type: "present", at: { slideId: "s2", step: 0 } }).shows;
    live = apply(live, bea, {
      type: "present",
      at: { slideId: "s1", step: 0 },
      takeOver: true,
    }).shows;
    expect(drawEventFor(live, "deck", "s1").strokes?.map((one) => one.id)).toEqual(["a"]);
    // Ada no longer presents, so her pen no longer draws.
    expect(Result.isFailure(ask(live, ada, stroke("b", [1, 1])))).toBe(true);
    const ended = withoutStream(live, bea.stream, null).shows;
    expect(ended.audience.size).toBe(0);
    const again = apply(ended, ada, { type: "present", at: { slideId: "s1", step: 0 } }).shows;
    expect(drawEventFor(again, "deck", "s1").strokes).toEqual([]);
  });
});

describe("polls while presenting", () => {
  it("takes one vote per page for an option that exists, and lets it change while open", () => {
    let live = apply(presenting(), ada, poll("p1")).shows;
    expect(ask(live, ada, vote(0))).toMatchObject({ failure: { reason: "rejected" } });
    expect(ask(live, bea, vote(3))).toMatchObject({ failure: { reason: "invalid" } });
    expect(decodeRequest({ ...vote(6), stream: "x", deckId: "deck" })._tag).toBe("None");
    live = apply(live, bea, vote(0)).shows;
    live = apply(live, viewer, vote(2)).shows;
    live = apply(live, bea, vote(1), NOW + 1_000).shows;
    const presenterSees = audienceEventFor(live, "deck", ada.stream, {
      polls: true,
      questions: false,
    });
    expect(presenterSees.polls).toEqual([
      {
        slideId: "s1",
        pollId: "p1",
        options: 3,
        shown: false,
        closed: false,
        votes: 2,
        counts: [0, 1, 1],
      },
    ]);
    expect(decodeEvent(presenterSees)).toEqual(presenterSees);
    // Followers see their own vote, and the counts only once the presenter shows them.
    const beaSees = audienceEventFor(live, "deck", bea.stream, { polls: true, questions: false });
    expect(beaSees.polls?.[0]).toMatchObject({ mine: 1, votes: 2 });
    expect(beaSees.polls?.[0]?.counts).toBeUndefined();
    live = apply(live, ada, poll("p1", { shown: true, closed: true })).shows;
    expect(
      audienceEventFor(live, "deck", bea.stream, { polls: true, questions: false }).polls?.[0]
        ?.counts,
    ).toEqual([0, 1, 1]);
    expect(ask(live, bea, vote(0), NOW + 5_000)).toMatchObject({
      failure: { reason: "rejected" },
    });
  });

  it("refuses votes for a poll that is not on the slide shown, and too many polls", () => {
    let live = apply(presenting(), ada, poll("p1")).shows;
    live = apply(live, ada, { type: "present", at: { slideId: "s2", step: 0 } }).shows;
    expect(ask(live, bea, vote(0))).toMatchObject({ failure: { reason: "rejected" } });
    expect(ask(live, bea, vote(0, "nope"))).toMatchObject({ failure: { reason: "rejected" } });
    for (let index = 2; index <= ROOM_POLL_LIMITS.pollsPerSlide; index++) {
      live = apply(live, ada, poll(`p${index}`), NOW + index * 1_000).shows;
    }
    expect(ask(live, ada, poll("extra"), NOW + 60_000)).toMatchObject({
      failure: { reason: "limit" },
    });
  });

  it("takes a poll only once the page presents, and says why it refused one sent before", () => {
    const notPresenting = { failure: { reason: "rejected", detail: "not_presenting" } };
    expect(ask(EMPTY_SHOWS, ada, poll("p1"))).toMatchObject(notPresenting);
    expect(ask(EMPTY_SHOWS, ada, stroke("a", [1, 2]))).toMatchObject(notPresenting);
    const live = apply(EMPTY_SHOWS, ada, { type: "present", at: { slideId: "s1", step: 0 } });
    expect(ask(live.shows, ada, poll("p1"))).toMatchObject({ success: { audience: {} } });
    expect(ask(live.shows, bea, poll("p1"))).toMatchObject(notPresenting);
  });

  it("limits how fast a page votes", () => {
    let live = apply(presenting(), ada, poll("p1")).shows;
    for (let index = 0; index < ROOM_POLL_LIMITS.votes.count; index++) {
      live = apply(live, bea, vote(index % 2)).shows;
    }
    expect(ask(live, bea, vote(2))).toMatchObject({ failure: { reason: "too_fast" } });
  });
});

describe("questions while presenting", () => {
  it("lets followers ask and upvote, names them, and sorts by upvotes", () => {
    let live = presenting();
    expect(ask(live, ada, { type: "ask", text: "Mine?" })).toMatchObject({
      failure: { reason: "rejected" },
    });
    const asked = apply(live, bea, { type: "ask", text: "  When does it ship?  " });
    expect(asked.audience).toEqual({ deckId: "deck", polls: false, questions: true });
    live = asked.shows;
    live = apply(live, viewer, { type: "ask", text: "Is it free?" }).shows;
    live = apply(live, bea, { type: "upvote", questionId: "q2", on: true }).shows;
    // A page's own question takes no upvote from it.
    live = apply(live, viewer, { type: "upvote", questionId: "q2", on: true }).shows;
    const seen = audienceEventFor(live, "deck", viewer.stream, { polls: false, questions: true });
    expect(seen.questions).toEqual([
      { id: "q2", text: "Is it free?", by: null, votes: 1, asked: true },
      { id: "q1", text: "When does it ship?", by: "bea", votes: 0 },
    ]);
    expect(decodeEvent(seen)).toEqual(seen);
    expect(
      decodeRequest({
        type: "ask",
        stream: "x",
        deckId: "deck",
        text: "x".repeat(ROOM_QUESTION_LIMITS.textMax + 1),
      })._tag,
    ).toBe("None");
  });

  it("lets only the presenter answer, dismiss, and show a question on screen", () => {
    let live = apply(presenting(), bea, { type: "ask", text: "Why?" }).shows;
    expect(ask(live, bea, { type: "moderate", questionId: "q1", action: "show" })).toMatchObject({
      failure: { reason: "rejected" },
    });
    live = apply(live, ada, { type: "moderate", questionId: "q1", action: "show" }).shows;
    expect(
      audienceEventFor(live, "deck", bea.stream, { polls: false, questions: true }).onScreen,
    ).toBe("q1");
    live = apply(live, ada, { type: "moderate", questionId: "q1", action: "answer" }).shows;
    const answered = audienceEventFor(live, "deck", bea.stream, { polls: false, questions: true });
    expect(answered).toMatchObject({ onScreen: null, questions: [{ answered: true }] });
    live = apply(live, ada, { type: "moderate", questionId: "q1", action: "dismiss" }).shows;
    expect(
      audienceEventFor(live, "deck", bea.stream, { polls: false, questions: true }).questions,
    ).toEqual([]);
  });

  it("limits how often a page asks, and how many a presentation holds", () => {
    let live = presenting();
    for (let index = 0; index < ROOM_QUESTION_LIMITS.asks.count; index++) {
      live = apply(live, bea, { type: "ask", text: `Q${index}` }).shows;
    }
    expect(ask(live, bea, { type: "ask", text: "More" })).toMatchObject({
      failure: { reason: "too_fast" },
    });
    for (
      let index = ROOM_QUESTION_LIMITS.asks.count;
      index < ROOM_QUESTION_LIMITS.perDeck;
      index++
    ) {
      const from = { ...cal, stream: `page-${index}` };
      live = apply(live, from, { type: "follow" }).shows;
      live = apply(live, from, { type: "ask", text: `Q${index}` }).shows;
    }
    const late = { ...cal, stream: "late-page" };
    live = apply(live, late, { type: "follow" }).shows;
    expect(ask(live, late, { type: "ask", text: "One more" })).toMatchObject({
      failure: { reason: "limit" },
    });
    // Someone not following cannot ask at all.
    expect(ask(live, cal, { type: "ask", text: "Hello" })).toMatchObject({
      failure: { reason: "rejected" },
    });
  });
});

describe("an audience across a dropped connection", () => {
  const polls = { polls: true, questions: false } as const;
  const questions = { polls: false, questions: true } as const;

  it("keeps votes, questions and drawings while the presenter is away, and takes votes then", () => {
    let live = presenting();
    live = apply(live, ada, poll("p1")).shows;
    live = apply(live, ada, stroke("a", [1, 1])).shows;
    live = apply(live, bea, vote(0)).shows;
    live = apply(live, viewer, { type: "ask", text: "Is it free?" }).shows;
    live = withoutStream(live, ada.stream, NOW).shows;
    live = apply(live, bea, vote(1), NOW + 2_000).shows;
    live = apply(live, viewer, vote(2), NOW + 2_000).shows;
    live = apply(live, bea, { type: "upvote", questionId: "q1", on: true }, NOW + 2_000).shows;
    // The presenter's tools wait for the page to take the presentation back.
    const back: PresentFrom = { ...ada, stream: "ada-page-2" };
    expect(ask(live, back, poll("p1", { shown: true }))).toMatchObject({
      failure: { detail: "not_presenting" },
    });
    live = apply(live, back, { type: "present", at: { slideId: "s1", step: 0 } }).shows;
    expect(audienceEventFor(live, "deck", back.stream, polls).polls?.[0]).toMatchObject({
      votes: 2,
      counts: [0, 1, 1],
    });
    expect(audienceEventFor(live, "deck", back.stream, questions).questions).toEqual([
      { id: "q1", text: "Is it free?", by: null, votes: 1 },
    ]);
    expect(drawEventFor(live, "deck", "s1").strokes?.map((one) => one.id)).toEqual(["a"]);
    live = apply(live, back, poll("p1", { shown: true })).shows;
    expect(audienceEventFor(live, "deck", bea.stream, polls).polls?.[0]?.counts).toEqual([0, 1, 1]);
  });

  it("gives a page coming back its own vote and question, and never a second vote", () => {
    const page = "page-id-of-beas-tab";
    let live = apply(presenting(), ada, poll("p1")).shows;
    live = apply(live, cal, { type: "follow", page }).shows;
    live = apply(live, cal, vote(0)).shows;
    live = apply(live, cal, { type: "ask", text: "Why?" }).shows;
    live = withoutStream(live, cal.stream, NOW).shows;
    const again: PresentFrom = { ...cal, stream: "cal-page-2" };
    live = apply(live, again, { type: "follow", page }).shows;
    expect(audienceEventFor(live, "deck", again.stream, polls).polls?.[0]).toMatchObject({
      mine: 0,
      votes: 1,
    });
    expect(audienceEventFor(live, "deck", again.stream, questions).questions?.[0]).toMatchObject({
      asked: true,
    });
    live = apply(live, again, vote(1)).shows;
    expect(audienceEventFor(live, "deck", ada.stream, polls).polls?.[0]).toMatchObject({
      votes: 1,
      counts: [0, 1, 0],
    });
    // A page cannot change who it is to vote again, nor be someone else's page.
    live = apply(live, again, { type: "follow", page: "another-page-id-1" }).shows;
    live = apply(live, again, vote(2), NOW + 2_000).shows;
    live = apply(live, bea, { type: "follow", page }).shows;
    expect(audienceEventFor(live, "deck", bea.stream, polls).polls?.[0]?.mine).toBeUndefined();
    const viewerAgain: PresentFrom = { ...viewer, stream: "viewer-page-2" };
    live = apply(live, viewerAgain, { type: "follow", page }).shows;
    expect(
      audienceEventFor(live, "deck", viewerAgain.stream, polls).polls?.[0]?.mine,
    ).toBeUndefined();
    expect(audienceEventFor(live, "deck", ada.stream, polls).polls?.[0]).toMatchObject({
      votes: 1,
      counts: [0, 0, 1],
    });
    expect(decodeRequest({ type: "follow", stream: "x", deckId: "deck", page: "x" })._tag).toBe(
      "None",
    );
  });
});
