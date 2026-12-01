import { describe, expect, it } from "vite-plus/test";

import {
  type PresentAt,
  type PresentSlide,
  presentAdvanceAfter,
  presentBack,
  presentEnd,
  presentGoto,
  presentNext,
  presentPlace,
  presentSlideOf,
  presentStageMove,
  presentStart,
  slidePresentKey,
  slidePresentMessage,
  slidePresentPage,
  slideSkipped,
} from "./slidePresent.logic";

const page = (section: string, children = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<script>const fake = "<section data-tj-skip>";</script>
</head>
<body>
<section${section}>
${children}
</section>
</body>
</html>`;

const slide = (id: string, steps = 0, more: Partial<PresentSlide> = {}): PresentSlide => ({
  id,
  steps,
  skip: false,
  advance: null,
  transition: null,
  notes: "",
  ...more,
});

// a: two steps; b: skipped; c: none, arrives by push; d: one step, arrives by Smart move.
const DECK: ReadonlyArray<PresentSlide> = [
  slide("a", 2),
  slide("b", 1, { skip: true }),
  slide("c", 0, { transition: { effect: "push-left", ms: 500, ease: "out" } }),
  slide("d", 1, { transition: { effect: "smart", ms: 800, ease: null }, advance: 2000 }),
];

const walk = (from: PresentAt, move: (at: PresentAt) => PresentAt, times: number) => {
  const seen = [from];
  for (let at = 0; at < times; at++) seen.push(move(seen.at(-1) ?? from));
  return seen.map((at) => `${at.slideId}${at.step}`);
};

describe("moving through a deck", () => {
  it("plays each step, then the next slide shown from its start, and stops at the end", () => {
    expect(walk({ slideId: "a", step: 0 }, (at) => presentNext(DECK, at), 6)).toEqual([
      "a0",
      "a1",
      "a2",
      "c0",
      "d0",
      "d1",
      "d1",
    ]);
  });

  it("undoes each step, then shows the slide before at its end, and stops at the start", () => {
    expect(walk({ slideId: "d", step: 1 }, (at) => presentBack(DECK, at), 6)).toEqual([
      "d1",
      "d0",
      "c0",
      "a2",
      "a1",
      "a0",
      "a0",
    ]);
  });

  it("moves on from a slide marked skipped while it was shown", () => {
    expect(presentNext(DECK, { slideId: "b", step: 1 })).toEqual({ slideId: "c", step: 0 });
    expect(presentBack(DECK, { slideId: "b", step: 1 })).toEqual({ slideId: "a", step: 2 });
  });

  it("starts on the slide asked for, or the next shown when it is skipped", () => {
    expect(presentStart(DECK, "c")).toEqual({ slideId: "c", step: 0 });
    expect(presentStart(DECK, "a", 9)).toEqual({ slideId: "a", step: 2 });
    expect(presentStart(DECK, "b")).toEqual({ slideId: "c", step: 0 });
    expect(presentStart([slide("x"), slide("y", 0, { skip: true })], "y")).toEqual({
      slideId: "x",
      step: 0,
    });
    expect(presentStart(DECK, "gone")).toEqual({ slideId: "a", step: 0 });
    expect(presentStart([slide("y", 0, { skip: true })], "y")).toBeNull();
  });

  it("goes to a slide by its number among those shown, or to either end", () => {
    expect(presentGoto(DECK, 2)).toEqual({ slideId: "c", step: 0 });
    expect(presentGoto(DECK, 4)).toBeNull();
    expect(presentGoto(DECK, 0)).toBeNull();
    expect(presentEnd(DECK, "first")).toEqual({ slideId: "a", step: 0 });
    expect(presentEnd(DECK, "last")).toEqual({ slideId: "d", step: 0 });
    expect(presentEnd([], "last")).toBeNull();
  });

  it("says where the presentation is, counting only slides shown", () => {
    expect(presentPlace(DECK, { slideId: "a", step: 1 })).toEqual({
      number: 1,
      total: 3,
      step: 1,
      steps: 2,
      progress: 0.5 / 3,
      atStart: false,
      atEnd: false,
    });
    expect(presentPlace(DECK, { slideId: "c", step: 0 })).toMatchObject({
      number: 2,
      progress: 2 / 3,
    });
    expect(presentPlace(DECK, { slideId: "a", step: 0 }).atStart).toBe(true);
    expect(presentPlace(DECK, { slideId: "d", step: 1 })).toMatchObject({
      atEnd: true,
      progress: 1,
    });
  });

  it("moves on by itself only after the last step of a slide that says so, with a slide after", () => {
    const deck = [...DECK, slide("e")];
    expect(presentAdvanceAfter(deck, { slideId: "d", step: 0 })).toBeNull();
    expect(presentAdvanceAfter(deck, { slideId: "d", step: 1 })).toBe(2000);
    expect(presentAdvanceAfter(DECK, { slideId: "d", step: 1 })).toBeNull();
    expect(presentAdvanceAfter(deck, { slideId: "c", step: 0 })).toBeNull();
  });
});

describe("what the audience's frames do", () => {
  it("plays one step forward, and sets any other step at once", () => {
    const shown = { slideId: "a", step: 1 };
    expect(presentStageMove(DECK, shown, shown)).toEqual({ kind: "none" });
    expect(presentStageMove(DECK, shown, { slideId: "a", step: 2 })).toEqual({ kind: "step" });
    expect(presentStageMove(DECK, shown, { slideId: "a", step: 0 })).toEqual({
      kind: "goto",
      step: 0,
    });
    expect(presentStageMove(DECK, { slideId: "a", step: 0 }, { slideId: "a", step: 2 })).toEqual({
      kind: "goto",
      step: 2,
    });
  });

  it("plays the arriving slide's transition forwards, and the leaving slide's backwards", () => {
    const push = { effect: "push-left", ms: 500, ease: "out" } as const;
    expect(presentStageMove(DECK, { slideId: "a", step: 2 }, { slideId: "c", step: 0 })).toEqual({
      kind: "slide",
      from: "a",
      to: "c",
      step: 0,
      back: false,
      transition: push,
    });
    expect(presentStageMove(DECK, { slideId: "c", step: 0 }, { slideId: "a", step: 2 })).toEqual({
      kind: "slide",
      from: "c",
      to: "a",
      step: 2,
      back: true,
      transition: push,
    });
    expect(
      presentStageMove(DECK, { slideId: "d", step: 0 }, { slideId: "c", step: 0 }),
    ).toMatchObject({ back: true, transition: { effect: "smart" } });
  });

  it("catches up after several presses at once: a slide and its first step arrive together", () => {
    expect(presentStageMove(DECK, { slideId: "c", step: 0 }, { slideId: "d", step: 1 })).toEqual({
      kind: "slide",
      from: "c",
      to: "d",
      step: 1,
      back: false,
      transition: { effect: "smart", ms: 800, ease: null },
    });
  });

  it("cuts to a slide that is not next to the one shown, and to the first slide shown", () => {
    expect(
      presentStageMove(DECK, { slideId: "a", step: 0 }, { slideId: "d", step: 0 }),
    ).toMatchObject({ kind: "slide", transition: null, back: false });
    expect(presentStageMove(DECK, null, { slideId: "c", step: 0 })).toMatchObject({
      kind: "slide",
      from: null,
      transition: null,
    });
    expect(
      presentStageMove(DECK, { slideId: "gone", step: 0 }, { slideId: "c", step: 0 }),
    ).toMatchObject({ transition: null });
  });
});

describe("reading slides", () => {
  it("reads a skipped slide from its section, not from text that looks like one", () => {
    expect(slideSkipped(page(" data-tj-skip"))).toBe(true);
    expect(slideSkipped(page(' class="x" data-tj-skip=""'))).toBe(true);
    expect(slideSkipped(page(" data-tj-skip='false'"))).toBe(false);
    expect(slideSkipped(page(' data-title="a > b"'))).toBe(false);
    expect(slideSkipped(page(' data-title="a > b" data-tj-skip'))).toBe(true);
  });

  it("reads a slide's steps, arrival, advance and notes", () => {
    const body = page(
      ' data-tj-transition="fade" data-tj-advance="3000"',
      '<p data-tj-build="fade" data-tj-step="1">One</p><p data-tj-build="rise" data-tj-step="4">Two</p>',
    );
    expect(presentSlideOf("s", body)).toEqual({
      id: "s",
      steps: 2,
      skip: false,
      advance: 3000,
      transition: { effect: "fade", ms: 400, ease: "out" },
      notes: "",
    });
  });

  it("puts the slide's own scripts before ours, so the slide hears its keys first", () => {
    const shown = slidePresentPage(
      page("", "<p>Hi</p>").replace("</section>", "</section><script>own()</script>"),
    );
    expect(shown.indexOf("own()")).toBeLessThan(shown.indexOf("tinkjam-present"));
    expect(shown.indexOf("tinkjam-present")).toBeLessThan(shown.indexOf("tinkjam-slide-motion"));
    expect(shown).toContain("[data-tj-hide]");
  });
});

describe("keys and frame messages", () => {
  it("maps keys to what they do, and leaves keys with a modifier to the browser", () => {
    const key = (k: string, ctrlKey = false) =>
      slidePresentKey({ key: k, altKey: false, ctrlKey, metaKey: false });
    expect(key("ArrowRight")).toBe("next");
    expect(key("Backspace")).toBe("previous");
    expect(key("F")).toBe("full-screen");
    expect(key("g")).toBe("overview");
    expect(key("7")).toBe("go");
    expect(key("?")).toBe("keys");
    expect(key("f", true)).toBeNull();
    expect(key("x")).toBeNull();
  });

  it("reads only a known key, a move within the frame, or a click from a frame", () => {
    const source = "tinkjam-present";
    expect(slidePresentMessage({ source, type: "key", key: "ArrowRight" })).toEqual({
      type: "key",
      key: "ArrowRight",
    });
    expect(slidePresentMessage({ source, type: "key", key: "q" })).toBeNull();
    expect(slidePresentMessage({ source, type: "key", key: "x".repeat(40) })).toBeNull();
    expect(slidePresentMessage({ source, type: "move", y: 4 })).toEqual({ type: "move", y: 1 });
    expect(slidePresentMessage({ source, type: "move", y: "top" })).toEqual({
      type: "move",
      y: 0,
    });
    expect(slidePresentMessage({ source, type: "click", x: 1 })).toEqual({
      type: "click",
      y: 0,
      touch: false,
    });
    expect(slidePresentMessage({ source, type: "click", y: 0.9, touch: true })).toEqual({
      type: "click",
      y: 0.9,
      touch: true,
    });
    expect(slidePresentMessage({ source, type: "swipe", forward: "yes" })).toEqual({
      type: "swipe",
      forward: false,
    });
    expect(slidePresentMessage({ source, type: "link", href: "https://example.com/a" })).toEqual({
      type: "link",
      href: "https://example.com/a",
    });
    expect(slidePresentMessage({ source, type: "link", href: "javascript:alert(1)" })).toBeNull();
    expect(slidePresentMessage({ source, type: "held" })).toEqual({ type: "held" });
    expect(slidePresentMessage({ source, type: "video", id: "vid001", play: true })).toEqual({
      type: "video",
      id: "vid001",
      play: true,
    });
    expect(slidePresentMessage({ source, type: "video", id: "<b>", play: true })).toBeNull();
    expect(slidePresentMessage({ source: "other", type: "click" })).toBeNull();
    expect(slidePresentMessage("click")).toBeNull();
  });
});
