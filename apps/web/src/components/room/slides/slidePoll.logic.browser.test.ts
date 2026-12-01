import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_POLL_ATTR,
  slidePageWithResults,
  slidePollHtml,
  slidePollOf,
  slidePollsOf,
} from "./slidePoll.logic";

const page = (...elements: ReadonlyArray<string>) =>
  `<!doctype html><html><head><meta name="tinkjam" content="slide"></head><body><section>${elements.join("")}</section></body></html>`;
const poll = (id: string, options = ["Yes", "No"]) =>
  slidePollHtml({ id, question: `Poll ${id}?`, options });

describe("slide polls", () => {
  it("reads a poll's data within its limits, and refuses one that is not a poll", () => {
    expect(slidePollOf({ id: "p1", question: "Q", options: ["One"] })).toBeNull();
    expect(slidePollOf({ id: "bad id!", question: "Q", options: ["A", "B"] })).toBeNull();
    const many = slidePollOf({
      id: "p1",
      question: "Q",
      options: ["A", "B", "C", "D", "E", "F", "G", "H"],
      results: [3, -1, "x"],
    });
    expect(many?.options).toHaveLength(6);
    expect(many?.results).toEqual([3, 0, 0, 0, 0, 0]);
  });

  it("finds a slide's polls once each, as many as a presentation runs", () => {
    const body = page(poll("a"), poll("a"), poll("b"), poll("c"), poll("d"), poll("e"));
    expect(slidePollsOf(body).map((one) => one.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps final counts on the slide, drawn as bars", () => {
    const body = page(poll("a", ["Red", "Blue", "Green"]), poll("b"));
    expect(slidePageWithResults(body, new Map([["zzz", [1, 2]]]))).toBeNull();
    const kept = slidePageWithResults(body, new Map([["a", [1, 3, 0]]]))!;
    const [first, second] = slidePollsOf(kept);
    expect(first?.results).toEqual([1, 3, 0]);
    expect(second?.results).toBeUndefined();
    const doc = new DOMParser().parseFromString(kept, "text/html");
    const drawn = doc.querySelector(`[${SLIDE_POLL_ATTR}]`)!.textContent;
    expect(drawn).toContain("75% · 3");
    expect(drawn).toContain("4 votes");
  });
});
