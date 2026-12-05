import { describe, expect, it } from "vite-plus/test";

import {
  NO_SLIDE_SET,
  slideOrderMoved,
  slidePasteSaid,
  slideSetClicked,
  slideSetIn,
} from "./slideSet.logic";

const DECK = ["a", "b", "c", "d", "e"];

describe("slideSetClicked", () => {
  it("picks one, adds and takes away with Ctrl, and picks a run with Shift from the anchor", () => {
    const one = slideSetClicked(DECK, NO_SLIDE_SET, "b", "one");
    expect(one).toEqual({ ids: ["b"], anchor: "b" });
    const more = slideSetClicked(DECK, one, "d", "toggle");
    expect(more).toEqual({ ids: ["b", "d"], anchor: "d" });
    expect(slideSetClicked(DECK, more, "b", "toggle")).toEqual({ ids: ["d"], anchor: "b" });
    // Shift counts from the last slide clicked, either way along the deck.
    expect(slideSetClicked(DECK, more, "a", "range")).toEqual({
      ids: ["a", "b", "c", "d"],
      anchor: "d",
    });
    expect(slideSetClicked(DECK, one, "e", "range")).toEqual({
      ids: ["b", "c", "d", "e"],
      anchor: "b",
    });
  });

  it("starts a run from the slide clicked when the anchor has gone from the deck", () => {
    const gone = { ids: ["x"], anchor: "x" };
    expect(slideSetClicked(DECK, gone, "c", "range")).toEqual({ ids: ["c"], anchor: "c" });
    expect(slideSetClicked(DECK, NO_SLIDE_SET, "c", "range")).toEqual({ ids: ["c"], anchor: "c" });
  });
});

describe("slideSetIn", () => {
  it("keeps deck order, drops slides someone removed, and falls back to the open slide", () => {
    expect(slideSetIn(DECK, { ids: ["d", "x", "a"], anchor: "a" }, "c")).toEqual(["a", "d"]);
    expect(slideSetIn(DECK, { ids: ["x"], anchor: "x" }, "c")).toEqual(["c"]);
    expect(slideSetIn(DECK, NO_SLIDE_SET, "zzz")).toEqual([]);
  });
});

describe("slideOrderMoved", () => {
  it("moves picked slides together to the place they were dropped, keeping their order", () => {
    expect(slideOrderMoved(DECK, ["b", "d"], 0)).toEqual(["b", "d", "a", "c", "e"]);
    expect(slideOrderMoved(DECK, ["b", "d"], 5)).toEqual(["a", "c", "e", "b", "d"]);
    // Dropped between c and d, which is itself moving: they land after c.
    expect(slideOrderMoved(DECK, ["d", "b"], 3)).toEqual(["a", "c", "b", "d", "e"]);
    expect(slideOrderMoved(DECK, ["a"], 2)).toEqual(["b", "a", "c", "d", "e"]);
    expect(slideOrderMoved(DECK, ["b", "c"], 2)).toEqual(DECK);
  });
});

describe("slidePasteSaid", () => {
  it("says nothing for a whole paste, and how many did and did not fit for part of one", () => {
    expect(slidePasteSaid(3, 3, null)).toBeNull();
    expect(slidePasteSaid(3, 1, "The board holds 200 slides at most.")).toBe(
      "Pasted 1 slide. 2 slides did not fit. The board holds 200 slides at most.",
    );
    expect(slidePasteSaid(2, 0, null)).toBe("Could not paste 2 slides.");
  });
});
