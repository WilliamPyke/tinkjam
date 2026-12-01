import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_BUILDS,
  SLIDE_EASES,
  SLIDE_EMPHASES,
  SLIDE_EXITS,
  SLIDE_MOTION_MESSAGE,
  SLIDE_NOTES_MAX_LENGTH,
  SLIDE_TRANSITIONS,
  slideAdvanceSet,
  slideElementMotionSet,
  slideFrameTransition,
  slideMotionCommand,
  slideMotionMessage,
  slideMotionNormalised,
  slideMotionOf,
  slideNotesSet,
  slideStepCount,
  slideStepMoved,
  slideTransitionSet,
  type SlideMotionEdit,
} from "./slideMotion.logic";

const page = (section: string, children: string, head = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">${head}
<title>Plan</title>
<style>section{position:relative;width:1920px;height:1080px}</style>
</head>
<body>
<section${section}>
${children}
</section>
<script>document.addEventListener("click", () => { if (1 < 2 && "</section>") {} });</script>
</body>
</html>`;

const SLIDE = page(
  ' class="board" data-owner="priya"',
  `  <h1 style="position:absolute;left:128px" data-tj-name="Title">Plan</h1>
  <p class=lede data-tj-build="rise" data-tj-step="2" data-tj-ms="600" data-x='keep "me"'>Why</p>
  <img src="https://example.com/a.png" alt="">
  <div data-tj-build="fade" data-tj-step="2" data-tj-delay="150"><p>Nested</p></div>
  <svg width="10" height="10"><path d="M0 0"/><circle r="1"/></svg>
  <p data-tj-build="type" data-tj-step="5" data-tj-exit="fade" data-tj-exit-step="9">Bye</p>`,
);

const bodyOf = (edit: SlideMotionEdit) => {
  if (!edit.ok) throw new Error(`refused: ${edit.reason}`);
  return edit.body;
};

/** `body` with its one occurrence of `from` replaced, failing when there is not exactly one. */
const only = (body: string, from: string, to: string) => {
  expect(body.split(from)).toHaveLength(2);
  return body.replace(from, to);
};

describe("slideMotionOf", () => {
  it("reads the steps in order, addressing elements by their place in the section", () => {
    const motion = slideMotionOf(SLIDE);
    expect(motion.elements.map((element) => element.tag)).toEqual([
      "h1",
      "p",
      "img",
      "div",
      "svg",
      "p",
    ]);
    expect(motion.elements[0]?.name).toBe("Title");
    expect(motion.elements[1]).toMatchObject({
      build: { effect: "rise", step: 2 },
      ms: 600,
      delay: 0,
      ease: "out",
    });
    expect(motion.elements[3]).toMatchObject({
      build: { effect: "fade", step: 2 },
      ms: 400,
      delay: 150,
    });
    expect(motion.steps).toEqual([
      { number: 2, builds: [1, 3], exits: [], emphases: [] },
      { number: 5, builds: [5], exits: [], emphases: [] },
      { number: 9, builds: [], exits: [5], emphases: [] },
    ]);
    expect(motion.transition).toBeNull();
    expect(motion.advance).toBeNull();
    expect(motion.notes).toBe("");
    expect(slideStepCount(SLIDE)).toBe(3);
  });

  it("reads the arrival, auto-advance and notes", () => {
    const body = page(
      ' data-tj-transition="Push-Left" data-tj-transition-ms="9000" data-tj-advance="2500"',
      "<p>Hi</p>",
      '\n<meta name="tinkjam-notes" content="Say hello&#10;then &quot;wave&quot; &amp; smile">',
    );
    expect(slideMotionOf(body)).toMatchObject({
      transition: { effect: "push-left", ms: 3000, ease: "out" },
      advance: 2500,
      notes: 'Say hello\nthen "wave" & smile',
      steps: [],
    });
  });

  it("drops what it cannot play: unknown effects, missing steps, cues out of order", () => {
    const body = page(
      ' data-tj-transition="explode" data-tj-advance="soon"',
      `<p data-tj-build="explode" data-tj-step="1">a</p>
<p data-tj-build="fade">b</p>
<p data-tj-build="fade" data-tj-step="3" data-tj-exit="fade" data-tj-exit-step="2">c</p>
<p data-tj-build="fade" data-tj-step="3" data-tj-emph="pulse" data-tj-emph-step="3">d</p>
<p data-tj-build="fade" data-tj-step="1e9" data-tj-ms="-4" data-tj-ease="bouncy">e</p>
<p data-tj-build="zoom" data-tj-step="99999999999999999999999" data-tj-delay="12.6">f</p>`,
    );
    const motion = slideMotionOf(body);
    expect(motion.transition).toBeNull();
    expect(motion.advance).toBeNull();
    expect(
      motion.elements.map((element) => [element.build, element.exit, element.emphasis]),
    ).toEqual([
      [null, null, null],
      [null, null, null],
      [{ effect: "fade", step: 3 }, null, null],
      [{ effect: "fade", step: 3 }, null, null],
      [null, null, null],
      [{ effect: "zoom", step: 99 }, null, null],
    ]);
    expect(motion.elements[4]).toMatchObject({ ms: 50, ease: "out" });
    expect(motion.elements[5]?.delay).toBe(13);
  });

  it("follows the markup the way a browser does where motion could be misplaced", () => {
    const body = page(
      "",
      `<!-- <p data-tj-build="fade" data-tj-step="1"> -->
<style>p::before{content:"<div data-tj-build='fade' data-tj-step='1'>"}</style>
<textarea><p data-tj-build="fade" data-tj-step="1"></textarea>
<ul><li>one<li>two</ul>
<p>first<p data-tj-build="rise" data-tj-step="1">second
<br><hr/>
<h2>a<h3 data-tj-name="Sub">b</h3>`,
    );
    expect(slideMotionOf(body).elements.map((element) => element.tag)).toEqual([
      "style",
      "textarea",
      "ul",
      "p",
      "p",
      "hr",
      "h2",
      "h3",
    ]);
    expect(slideMotionOf(body).steps).toEqual([
      { number: 1, builds: [4], exits: [], emphases: [] },
    ]);
  });

  it("reads a page with no slide in it as having no motion", () => {
    expect(slideMotionOf("<p>Just a page</p>")).toEqual({
      transition: null,
      advance: null,
      notes: "",
      elements: [],
      steps: [],
    });
    expect(slideElementMotionSet("<p>Just a page</p>", 0, { build: "fade" })).toEqual({
      ok: false,
      reason: "no-slide",
    });
  });
});

describe("writing an element's motion", () => {
  it("changes only that element's attributes and leaves every other byte alone", () => {
    const after = bodyOf(slideElementMotionSet(SLIDE, 0, { build: "zoom", ease: "spring" }));
    expect(after).toBe(
      only(
        SLIDE,
        'data-tj-name="Title">',
        'data-tj-name="Title" data-tj-build="zoom" data-tj-step="10" data-tj-ease="spring">',
      ),
    );
    expect(slideMotionOf(after).elements[0]).toMatchObject({
      build: { effect: "zoom", step: 10 },
      ease: "spring",
      name: "Title",
    });
  });

  it("sets and clears every field, keeping unknown attributes and quotes intact", () => {
    let body = bodyOf(
      slideElementMotionSet(SLIDE, 1, {
        step: 3,
        ms: 99_999,
        delay: -5,
        name: '  A "quoted" <b>\nname ',
      }),
    );
    expect(slideMotionOf(body).elements[1]).toMatchObject({
      build: { effect: "rise", step: 3 },
      ms: 5000,
      delay: 0,
      name: 'A "quoted" <b> name',
    });
    expect(body).toContain(`data-x='keep "me"'`);
    expect(body).toContain('data-tj-name="A &quot;quoted&quot; &lt;b&gt; name"');
    body = bodyOf(slideElementMotionSet(body, 1, { emphasis: "shake", exit: "left" }));
    expect(slideMotionOf(body).elements[1]).toMatchObject({
      emphasis: { effect: "shake", step: 10 },
      exit: { effect: "left", step: 11 },
    });
    body = bodyOf(slideElementMotionSet(body, 1, { emphasis: null, ms: null, name: null }));
    expect(slideMotionOf(body).elements[1]).toMatchObject({ emphasis: null, ms: 400, name: null });
    expect(body).not.toContain("data-tj-emph");
    const cleared = bodyOf(slideElementMotionSet(body, 1, { build: null, exit: null }));
    expect(cleared).toBe(
      only(SLIDE, ' data-tj-build="rise" data-tj-step="2" data-tj-ms="600"', ""),
    );
  });

  it("returns the same page when nothing changes, and refuses what cannot be", () => {
    const same = slideElementMotionSet(SLIDE, 1, { build: "rise", step: 2, ms: 600 });
    expect(same).toEqual({ ok: true, body: SLIDE });
    expect(same.ok && same.body === SLIDE).toBe(true);
    expect(slideElementMotionSet(SLIDE, 1, { exit: "fade", exitStep: 1 })).toEqual({
      ok: false,
      reason: "out-of-order",
    });
    expect(slideElementMotionSet(SLIDE, 42, { build: "fade" })).toEqual({
      ok: false,
      reason: "no-element",
    });
    expect(slideElementMotionSet(SLIDE, 2, { step: 4 })).toEqual({ ok: true, body: SLIDE });
    const hostile = slideElementMotionSet(SLIDE, 2, {
      // @ts-expect-error: what an untyped caller could pass
      build: "explode",
      // @ts-expect-error: what an untyped caller could pass
      ease: '"><script>',
      ms: Number.NaN,
    });
    expect(hostile).toEqual({ ok: true, body: SLIDE });
  });

  it("refuses to grow a page past the size a slide may be, but lets a long one shrink", () => {
    const filler = "x".repeat(ROOM_ARTIFACT_MAX_LENGTH - SLIDE.length - 20);
    const full = SLIDE.replace("<title>Plan</title>", `<title>Plan${filler}</title>`);
    expect(slideElementMotionSet(full, 0, { build: "fade" })).toEqual({
      ok: false,
      reason: "too-long",
    });
    const over = SLIDE.replace(
      "<title>Plan</title>",
      `<title>${"x".repeat(ROOM_ARTIFACT_MAX_LENGTH)}</title>`,
    );
    expect(bodyOf(slideElementMotionSet(over, 1, { build: null })).length).toBeLessThan(
      over.length,
    );
  });
});

describe("writing the slide's own motion", () => {
  it("sets and clears the arrival and auto-advance on the section alone", () => {
    const body = bodyOf(slideTransitionSet(SLIDE, { effect: "smart", ms: 50, ease: "in-out" }));
    expect(body).toBe(
      only(
        SLIDE,
        'data-owner="priya">',
        'data-owner="priya" data-tj-transition="smart" data-tj-transition-ms="100" data-tj-transition-ease="in-out">',
      ),
    );
    expect(slideMotionOf(body).transition).toEqual({ effect: "smart", ms: 100, ease: "in-out" });
    expect(bodyOf(slideTransitionSet(body, null))).toBe(SLIDE);
    const advancing = bodyOf(slideAdvanceSet(SLIDE, 1e9));
    expect(slideMotionOf(advancing).advance).toBe(60_000);
    expect(bodyOf(slideAdvanceSet(advancing, null))).toBe(SLIDE);
  });

  it("writes notes into the head after the slide marker, and removes them when emptied", () => {
    const notes = 'Open with the "why".\r\nThen <the> numbers & close.\u0007';
    const body = bodyOf(slideNotesSet(SLIDE, notes));
    expect(body).toBe(
      only(
        SLIDE,
        '<meta name="tinkjam" content="slide">',
        '<meta name="tinkjam" content="slide">\n<meta name="tinkjam-notes" content="Open with the &quot;why&quot;.&#10;Then &lt;the&gt; numbers &amp; close.">',
      ),
    );
    expect(slideMotionOf(body).notes).toBe('Open with the "why".\nThen <the> numbers & close.');
    const changed = bodyOf(slideNotesSet(body, "Shorter"));
    expect(slideMotionOf(changed).notes).toBe("Shorter");
    expect(bodyOf(slideNotesSet(changed, "  "))).toBe(SLIDE);
    expect(slideMotionOf(bodyOf(slideNotesSet(SLIDE, "n".repeat(5_000)))).notes).toHaveLength(
      SLIDE_NOTES_MAX_LENGTH,
    );
    expect(slideNotesSet(SLIDE, "")).toEqual({ ok: true, body: SLIDE });
  });
});

describe("reordering steps", () => {
  it("moves a step and numbers the steps 1..n", () => {
    const body = bodyOf(slideStepMoved(SLIDE, 5, "earlier"));
    const motion = slideMotionOf(body);
    expect(motion.steps.map((step) => [step.number, step.builds, step.exits])).toEqual([
      [1, [5], []],
      [2, [1, 3], []],
      [3, [], [5]],
    ]);
    expect(body).toContain(`data-x='keep "me"'`);
    expect(slideStepMoved(SLIDE, 2, "earlier")).toEqual({ ok: true, body: SLIDE });
    expect(slideStepMoved(SLIDE, 7, "later")).toEqual({ ok: true, body: SLIDE });
  });

  it("refuses an order where an element leaves before it appears", () => {
    expect(slideStepMoved(SLIDE, 9, "earlier")).toEqual({ ok: false, reason: "out-of-order" });
  });
});

describe("slideMotionNormalised", () => {
  it("repairs gaps, ranges and unknown values, and reads the same as before", () => {
    const messy = page(
      ' data-tj-transition="dissolve" data-tj-transition-ms="1" data-tj-transition-ease="wobbly" data-tj-advance="-3"',
      `<p data-tj-build="explode" data-tj-step="1" data-tj-ms="300">a</p>
<p data-tj-build="fade" data-tj-step="40" data-tj-ms="1">b</p>
<p data-tj-build="fade" data-tj-step="12" data-tj-exit="drop" data-tj-exit-step="3" data-tj-name="  Keep  ">c</p>
<p data-other="1">d</p>`,
    );
    const body = bodyOf(slideMotionNormalised(messy));
    expect(body).toContain('<p data-other="1">d</p>');
    expect(body).toContain("<p>a</p>");
    expect(body).toContain('<p data-tj-build="fade" data-tj-step="2" data-tj-ms="50">b</p>');
    expect(body).toContain('<p data-tj-build="fade" data-tj-step="1" data-tj-name="Keep">c</p>');
    expect(body).toContain(
      '<section data-tj-transition="dissolve" data-tj-transition-ms="100" data-tj-advance="0">',
    );
    const { steps, elements, transition, advance } = slideMotionOf(messy);
    const repaired = slideMotionOf(body);
    expect(repaired.elements.map((element) => element.build?.effect)).toEqual(
      elements.map((element) => element.build?.effect),
    );
    expect(repaired.steps.map((step) => step.builds)).toEqual(steps.map((step) => step.builds));
    expect([repaired.transition, repaired.advance]).toEqual([transition, advance]);
    expect(slideMotionNormalised(body)).toEqual({ ok: true, body });
    expect(bodyOf(slideMotionNormalised(SLIDE))).toBe(
      SLIDE.replace('data-tj-step="2"', 'data-tj-step="1"')
        .replace('data-tj-step="2"', 'data-tj-step="1"')
        .replace('data-tj-step="5"', 'data-tj-step="2"')
        .replace('data-tj-exit-step="9"', 'data-tj-exit-step="3"'),
    );
  });
});

describe("the words the editor and Present show", () => {
  it("has a label for every choice, and only the values the page reads", () => {
    for (const list of [
      SLIDE_BUILDS,
      SLIDE_EXITS,
      SLIDE_EMPHASES,
      SLIDE_EASES,
      SLIDE_TRANSITIONS,
    ]) {
      for (const choice of list) expect(choice.label).toMatch(/^[A-Z][a-z ]+$/);
    }
    for (const { value } of SLIDE_BUILDS) {
      const body = page("", `<p data-tj-build="${value}" data-tj-step="1">x</p>`);
      expect(slideMotionOf(body).elements[0]?.build?.effect).toBe(value);
    }
    for (const { value } of SLIDE_TRANSITIONS) {
      expect(slideMotionOf(page(` data-tj-transition="${value}"`, "")).transition?.effect).toBe(
        value,
      );
    }
  });
});

describe("slideMotionMessage", () => {
  const said = (fields: Record<string, unknown>) =>
    slideMotionMessage({ source: SLIDE_MOTION_MESSAGE, ...fields });

  it("reads each message a slide's page sends, checked and capped", () => {
    expect(said({ type: "ready", steps: 3, advance: null, extra: "x" })).toEqual({
      type: "ready",
      steps: 3,
      advance: null,
    });
    expect(said({ type: "stepped", step: 2, steps: 3 })).toEqual({
      type: "stepped",
      step: 2,
      steps: 3,
    });
    expect(said({ type: "done", advance: 2000 })).toEqual({ type: "done", advance: 2000 });
    expect(said({ type: "key", key: "next" })).toEqual({ type: "key", key: "next" });
    const boxes = said({
      type: "boxes",
      boxes: [
        {
          name: " Logo\n",
          x: 1e9,
          y: 12.3456,
          width: 40,
          height: -2,
          opacity: 7,
          rotate: "9deg",
          radius: "8px",
          background: "rgb(47, 91, 234)",
          color: "url(javascript:alert(1))",
        },
        { name: "", x: 0, y: 0, width: 1, height: 1 },
        { name: "No size", x: 0, y: 0 },
        "box",
      ],
    });
    expect(boxes).toEqual({
      type: "boxes",
      boxes: [
        {
          name: "Logo",
          x: 20_000,
          y: 12.35,
          width: 40,
          height: 0,
          opacity: 1,
          rotate: 0,
          radius: "8px",
          background: "rgb(47, 91, 234)",
          color: "",
        },
      ],
    });
  });

  it("takes nothing from anything else a page can post", () => {
    for (const bad of [
      null,
      "ready",
      { type: "ready", steps: 1, advance: null },
      { source: "tinkjam-mark", type: "ready", steps: 1, advance: null },
    ]) {
      expect(slideMotionMessage(bad)).toBeNull();
    }
    expect(said({ type: "ready", steps: 1000, advance: null })).toBeNull();
    expect(said({ type: "ready", steps: 1.5, advance: null })).toBeNull();
    expect(said({ type: "ready", steps: 1, advance: "soon" })).toBeNull();
    expect(said({ type: "stepped", step: 4, steps: 3 })).toBeNull();
    expect(said({ type: "boxes", boxes: "all" })).toBeNull();
    expect(said({ type: "key", key: "Delete" })).toBeNull();
    expect(said({ type: "eval", code: "1" })).toBeNull();
  });

  it("tags the shell's commands with the same source", () => {
    expect(slideMotionCommand({ type: "goto", step: 2 })).toEqual({
      source: SLIDE_MOTION_MESSAGE,
      type: "goto",
      step: 2,
    });
  });
});

describe("slideFrameTransition", () => {
  it("describes both frames for each arrival, and plays it in reverse going back", () => {
    expect(
      slideFrameTransition(
        { effect: "push-left", ms: 600, ease: "linear" },
        { reducedMotion: false },
      ),
    ).toEqual({
      outgoing: [{ transform: "translateX(0%)" }, { transform: "translateX(-100%)" }],
      incoming: [{ transform: "translateX(100%)" }, { transform: "translateX(0%)" }],
      duration: 600,
      easing: "linear",
      incomingOnTop: true,
    });
    const back = slideFrameTransition(
      { effect: "slide-up", ms: null, ease: null },
      {
        reducedMotion: false,
        back: true,
      },
    );
    expect(back).toMatchObject({
      outgoing: [{ transform: "translateY(0%)" }, { transform: "translateY(100%)" }],
      incoming: [{ opacity: 1 }, { opacity: 1 }],
      duration: 400,
      incomingOnTop: false,
    });
    const smartBack = slideFrameTransition(
      { effect: "smart", ms: 800, ease: "out" },
      {
        reducedMotion: false,
        back: true,
      },
    );
    // The slide before plays Smart move into itself, from the leaving slide's boxes.
    expect(smartBack).toEqual(
      slideFrameTransition({ effect: "smart", ms: 800, ease: "out" }, { reducedMotion: false }),
    );
  });

  it("is nothing for none, and a quick fade with reduced motion", () => {
    expect(slideFrameTransition(null, { reducedMotion: false })).toMatchObject({
      duration: 0,
      incoming: [],
    });
    expect(
      slideFrameTransition({ effect: "flip", ms: 2000, ease: "spring" }, { reducedMotion: true }),
    ).toEqual({
      outgoing: [{ opacity: 1 }, { opacity: 0 }],
      incoming: [{ opacity: 0 }, { opacity: 1 }],
      duration: 150,
      easing: "linear",
      incomingOnTop: true,
    });
    for (const { value } of SLIDE_TRANSITIONS) {
      const plan = slideFrameTransition(
        { effect: value, ms: 500, ease: "out" },
        { reducedMotion: false },
      );
      for (const frame of [...plan.outgoing, ...plan.incoming]) {
        expect(
          Object.keys(frame).every((key) => ["transform", "opacity", "offset"].includes(key)),
        ).toBe(true);
      }
    }
  });
});
