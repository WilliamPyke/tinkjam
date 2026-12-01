import { ROOM_SLIDE_FORMAT } from "@t3tools/shared/roomSlideFormat";
import { roomReplySlide } from "@t3tools/shared/roomSlides";
import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_POLL_ATTR,
  slidePageRenewed,
  slidePageWithResults,
  slidePollHtml,
  slidePollKit,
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

  it("gives a pasted or duplicated poll its own id and none of the original's results", () => {
    const kept = slidePageWithResults(page(poll("a", ["Red", "Blue"])), new Map([["a", [2, 1]]]))!;
    const doc = new DOMParser().parseFromString(kept, "text/html");
    const original = doc.querySelector(`[${SLIDE_POLL_ATTR}]`)!;
    const group = doc.createElement("div");
    group.append(original.cloneNode(true), original.cloneNode(true));
    const copy = original.cloneNode(true) as Element;
    slidePollKit().renew([copy, group]);
    const ids = [copy, ...group.children].map(
      (el) => JSON.parse(el.getAttribute(SLIDE_POLL_ATTR) ?? "{}") as Record<string, unknown>,
    );
    expect(new Set(ids.map((one) => one.id)).size).toBe(3);
    expect(ids.map((one) => one.id)).not.toContain("a");
    for (const one of ids) {
      expect(one).toEqual({ id: one.id, question: "Poll a?", options: ["Red", "Blue"] });
    }
    expect(copy.textContent).not.toContain("votes");
    expect(original.textContent).toContain("3 votes");

    // A duplicated slide's page: the same, but its polls start afresh.
    const duplicated = slidePageRenewed(kept);
    const [renewed] = slidePollsOf(duplicated);
    expect(renewed).toEqual({ id: renewed?.id, question: "Poll a?", options: ["Red", "Blue"] });
    expect(renewed?.id).not.toBe("a");
    expect(duplicated).not.toContain("votes");
    const plain = page('<h1 style="left:10px">Hi</h1>');
    expect(slidePageRenewed(plain)).toBe(plain);
  });

  it("reads charts and polls in the form agents are given, drawn as they arrive", () => {
    const example = (attr: string) =>
      new RegExp(`<div ${attr}='[^']*'></div>`).exec(ROOM_SLIDE_FORMAT)?.[0] ?? "";
    const written = page(example("data-tj-chart"), example("data-tj-poll"));
    const placed = roomReplySlide(written)?.body ?? "";
    expect(slidePollsOf(placed)).toEqual([
      { id: "p1", question: "Lunch?", options: ["Pizza", "Soup"] },
    ]);
    const doc = new DOMParser().parseFromString(placed, "text/html");
    expect(doc.querySelector("[data-tj-chart] svg")).not.toBeNull();
    expect(doc.querySelector("[data-tj-poll]")?.textContent).toContain("Lunch?");
  });
});
