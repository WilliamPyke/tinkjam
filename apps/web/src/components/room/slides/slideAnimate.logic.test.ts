import { describe, expect, it } from "vite-plus/test";

import {
  slideCueMoved,
  slideCueWhenSet,
  slideStepBadges,
  slideStepReordered,
  slideStepRows,
} from "./slideAnimate.logic";
import { type SlideMotionEdit, slideMotionOf } from "./slideMotion.logic";

const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="tinkjam" content="slide"><title>Plan</title></head>
<body>
<section>
<h1 data-tj-build="fade" data-tj-step="1">A</h1>
<p data-tj-build="rise" data-tj-step="1" data-tj-delay="400">B</p>
<p data-tj-build="fade" data-tj-step="2" data-tj-exit="fade" data-tj-exit-step="3">C</p>
<div>D</div>
</section>
</body>
</html>`;

const bodyOf = (edit: SlideMotionEdit) => {
  if (!edit.ok) throw new Error(edit.reason);
  return edit.body;
};

/** Each step as its cues, e.g. `A:build:click`. */
const order = (body: string) =>
  slideStepRows(slideMotionOf(body)).map((row) =>
    row.entries.map((entry) => `${"ABCD"[entry.index]}:${entry.kind}:${entry.when}`),
  );

describe("slideStepRows", () => {
  it("reads each step's first cue as a click and the rest as with or after it", () => {
    expect(order(PAGE)).toEqual([
      ["A:build:click", "B:build:after"],
      ["C:build:click"],
      ["C:exit:click"],
    ]);
  });
});

describe("slideCueWhenSet", () => {
  it("gives a cue its own click by opening a step after the one it was in", () => {
    const body = bodyOf(slideCueWhenSet(PAGE, 1, "build", "click"));
    expect(order(body)).toEqual([
      ["A:build:click"],
      ["B:build:click"],
      ["C:build:click"],
      ["C:exit:click"],
    ]);
    expect(slideMotionOf(body).elements[1]?.delay).toBe(0);
  });

  it("joins a step's first cue to the step before, with it or after it", () => {
    const withIt = bodyOf(slideCueWhenSet(PAGE, 2, "build", "with"));
    expect(order(withIt)).toEqual([
      ["A:build:click", "C:build:with", "B:build:after"],
      ["C:exit:click"],
    ]);
    const afterIt = bodyOf(slideCueWhenSet(PAGE, 2, "build", "after"));
    expect(order(afterIt)[0]).toEqual(["A:build:click", "B:build:after", "C:build:after"]);
    expect(slideMotionOf(afterIt).elements[2]?.delay).toBe(800);
  });

  it("refuses what would make an element leave before it appears", () => {
    expect(slideCueWhenSet(PAGE, 2, "exit", "with")).toEqual({ ok: false, reason: "out-of-order" });
    expect(slideCueWhenSet(PAGE, 0, "build", "with")).toEqual({
      ok: false,
      reason: "out-of-order",
    });
  });
});

describe("slideCueMoved and slideStepReordered", () => {
  it("moves a cue into another step and steps around each other", () => {
    const moved = bodyOf(slideCueMoved(PAGE, 0, "build", 2));
    expect(order(moved)).toEqual([
      ["B:build:click"],
      ["A:build:click", "C:build:with"],
      ["C:exit:click"],
    ]);
    const reordered = bodyOf(slideStepReordered(PAGE, 1, 0));
    expect(order(reordered)).toEqual([
      ["C:build:click"],
      ["A:build:click", "B:build:after"],
      ["C:exit:click"],
    ]);
    expect(slideStepReordered(PAGE, 2, 0)).toEqual({ ok: false, reason: "out-of-order" });
  });
});

describe("slideStepBadges", () => {
  it("numbers each animated element by the places of its steps", () => {
    expect(slideStepBadges(slideMotionOf(PAGE))).toEqual([
      { index: 0, text: "1" },
      { index: 1, text: "1" },
      { index: 2, text: "2·3" },
    ]);
  });
});
