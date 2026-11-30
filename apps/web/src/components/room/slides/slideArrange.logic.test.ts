import { describe, expect, it } from "vite-plus/test";

import { slideArranged } from "./slideArrange.logic";

const box = (l: number, t: number, w: number, h: number) => ({ l, t, r: l + w, b: t + h });

describe("slideArranged", () => {
  it("lines boxes up against each other, or against the slide", () => {
    const boxes = [box(100, 50, 200, 100), box(400, 300, 100, 40)];
    expect(slideArranged(boxes, "left", null)).toEqual([
      { dx: 0, dy: 0 },
      { dx: -300, dy: 0 },
    ]);
    expect(slideArranged(boxes, "bottom", null)).toEqual([
      { dx: 0, dy: 190 },
      { dx: 0, dy: 0 },
    ]);
    expect(slideArranged(boxes, "center", null)).toEqual([
      { dx: 100, dy: 0 },
      { dx: -150, dy: 0 },
    ]);
    const slide = { l: 0, t: 0, r: 1920, b: 1080 };
    expect(slideArranged([box(100, 50, 200, 100)], "middle", slide)).toEqual([{ dx: 0, dy: 440 }]);
    expect(slideArranged([box(100, 50, 200, 100)], "right", slide)).toEqual([{ dx: 1620, dy: 0 }]);
  });

  it("spaces three or more boxes evenly between the outer two, whatever their order", () => {
    const boxes = [box(500, 0, 100, 10), box(0, 0, 100, 10), box(900, 0, 100, 10)];
    expect(slideArranged(boxes, "distribute-x", null)).toEqual([
      { dx: -50, dy: 0 },
      { dx: 0, dy: 0 },
      { dx: 0, dy: 0 },
    ]);
    expect(slideArranged(boxes.slice(0, 2), "distribute-x", null)).toBeNull();
    const tall = [box(0, 0, 10, 100), box(0, 150, 10, 50), box(0, 400, 10, 100)];
    expect(slideArranged(tall, "distribute-y", null)?.map((move) => move.dy)).toEqual([0, 75, 0]);
  });

  it("does nothing for an unknown way or no boxes", () => {
    expect(slideArranged([box(0, 0, 10, 10)], "sideways", null)).toBeNull();
    expect(slideArranged([], "left", null)).toBeNull();
  });
});
