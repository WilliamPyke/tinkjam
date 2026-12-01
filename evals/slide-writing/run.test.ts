import { describe, expect, it } from "vite-plus/test";

import { cases, slidePage } from "./cases.ts";
import { grade } from "./grade.ts";

const block = (page: string, info = "") => ["```html" + info, page, "```"].join("\n");
const caseOf = (id: string) => cases.find((one) => one.id === id)!;

describe("grade", () => {
  it("passes a new deck of the asked length and fails a short one or one with bad motion", () => {
    const deck = (count: number, extra = "") =>
      Array.from({ length: count }, (_, index) =>
        block(slidePage(`S${index}`, `<h1 data-tj-name="Title"${extra}>S${index}</h1>`)),
      ).join("\n");
    expect(grade(caseOf("new-deck").expect, deck(6)).pass).toBe(true);
    expect(grade(caseOf("new-deck").expect, deck(5)).notes).toEqual(["5 slides, not 6"]);
    expect(
      grade(caseOf("new-deck").expect, deck(6, ' data-tj-build="spin" data-tj-step="1"')).pass,
    ).toBe(false);
  });

  it("passes changes to slide 3 alone, and fails a reply that reprints the deck", () => {
    const partial = caseOf("partial-twelve");
    if (partial.expect.kind !== "partial") throw new Error("not a partial case");
    const three = slidePage("Part 3", '<h1 data-tj-name="Title">Part 3</h1>');
    expect(grade(partial.expect, block(three, " slide=slide-3")).pass).toBe(true);
    const whole = partial.expect.deck
      .map((slide) => block(slide.id === "slide-3" ? three : slide.body, ` slide=${slide.id}`))
      .join("\n");
    expect(grade(partial.expect, whole).pass).toBe(false);
    expect(grade(partial.expect, "```html slide=slide-4 remove\n```").notes).toContain(
      "touched slide-4, not slide-3",
    );
  });

  it("checks builds, a transition and Connect tiles by what the editor and Present read", () => {
    const motion = slidePage(
      "Three",
      ["a", "b", "c"]
        .map((word, index) => `<p data-tj-build="rise" data-tj-step="${index + 1}">${word}</p>`)
        .join(""),
      ' data-tj-transition="fade"',
    );
    expect(grade(caseOf("build-and-transition").expect, block(motion)).pass).toBe(true);
    expect(
      grade(
        caseOf("build-and-transition").expect,
        block(motion.replace(' data-tj-transition="fade"', "")),
      ).notes,
    ).toEqual(["no fade transition"]);
    const tiles = (b: string) =>
      slidePage(
        "Partners",
        `<div data-tj-play="connect" data-tj-id="acme1"></div><div data-tj-play="connect" data-tj-id="${b}"></div>`,
      );
    expect(grade(caseOf("connect-tiles").expect, block(tiles("globex1"))).pass).toBe(true);
    expect(grade(caseOf("connect-tiles").expect, block(tiles("acme1"))).notes).toEqual([
      "tile ids not unique",
    ]);
    const demo = (action: string, again: string) =>
      slidePage(
        "Demo",
        `<div data-tj-id="demo1" data-tj-video="youtube:abc"></div><p data-tj-do="${action}">Watch</p><p data-tj-play="count" data-tj-id="teams1"${again}></p>`,
      );
    const video = caseOf("video-and-count").expect;
    expect(grade(video, block(demo("play demo1", " data-tj-count-again"))).pass).toBe(true);
    expect(grade(video, block(demo("show demo1", ""))).notes).toEqual([
      "nothing plays the video",
      "the count does not run again",
    ]);
  });
});
