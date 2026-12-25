import { describe, expect, it } from "vite-plus/test";

import { slideArranged, slideFreeSpot } from "./slideArrange.logic";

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

describe("slideFreeSpot", () => {
  const slide = { width: 1920, height: 1080 };
  const clear = (
    spot: { x: number; y: number } | null,
    size: { w: number; h: number },
    boxes: ReadonlyArray<ReturnType<typeof box>>,
  ) =>
    spot !== null &&
    spot.x >= 0 &&
    spot.y >= 0 &&
    spot.x + size.w <= slide.width &&
    spot.y + size.h <= slide.height &&
    boxes.every(
      (other) =>
        spot.x >= other.r ||
        spot.x + size.w <= other.l ||
        spot.y >= other.b ||
        spot.y + size.h <= other.t,
    );

  it("puts a new text box clear of a blank slide's parts, and a table where there is room", () => {
    // The Blank deck's title slide: label, dot, title, subtitle and footer.
    const blank = [
      box(128, 128, 1096, 34),
      box(1728, 128, 64, 64),
      box(128, 300, 1380, 144),
      box(128, 628, 954, 62),
      box(128, 872, 1664, 69),
    ];
    const text = { w: 720, h: 43 };
    expect(clear(slideFreeSpot(blank, text, slide), text, blank)).toBe(true);
    const table = { w: 900, h: 200 };
    expect(slideFreeSpot(blank, table, slide)).toBeNull();
    const titled = blank.slice(0, 3);
    expect(clear(slideFreeSpot(titled, table, slide), table, titled)).toBe(true);
  });

  it("takes the middle of an empty slide, and looks past a background over all of it", () => {
    expect(slideFreeSpot([], { w: 480, h: 320 }, slide)).toEqual({
      x: 720,
      y: 380,
      w: 480,
      h: 320,
    });
    const background = [box(0, 0, 1920, 1080), box(100, 60, 400, 80)];
    const spot = slideFreeSpot(background, { w: 480, h: 320 }, slide);
    expect(clear(spot, { w: 480, h: 320 }, background.slice(1))).toBe(true);
  });

  it("finds no spot for what cannot shrink when nothing fits clear of what is there", () => {
    expect(slideFreeSpot([box(160, 90, 1600, 900)], { w: 480, h: 320 }, slide)).toBeNull();
  });

  it("puts what can shrink at its smallest where it covers least, apart from one already there", () => {
    const overlap = (
      a: ReturnType<typeof box>,
      spot: { x: number; y: number; w: number; h: number },
    ) =>
      Math.max(0, Math.min(a.r, spot.x + spot.w) - Math.max(a.l, spot.x)) *
      Math.max(0, Math.min(a.b, spot.y + spot.h) - Math.max(a.t, spot.y));
    const titled = [box(128, 160, 1500, 100), box(128, 276, 1100, 60)];
    const poll = { w: 960, h: 600 };
    const first = slideFreeSpot(titled, poll, slide, 0.5);
    expect(clear(first, first ?? poll, titled)).toBe(true);
    const placed = [...titled, box(first!.x, first!.y, first!.w, first!.h)];
    const second = slideFreeSpot(placed, poll, slide, 0.5);
    expect(second).toMatchObject({ w: 480, h: 300 });
    expect(second).not.toMatchObject({ x: first!.x, y: first!.y });
    const covered = placed.reduce((sum, one) => sum + overlap(one, second!), 0);
    // Anywhere over the middle of the slide would cover far more of the title or the first poll.
    expect(covered).toBeLessThan(480 * 300 * 0.25);
    const middle = { x: 720, y: 390, w: 480, h: 300 };
    expect(covered).toBeLessThan(placed.reduce((sum, one) => sum + overlap(one, middle), 0));
    const full = slideFreeSpot([box(160, 90, 1600, 900)], { w: 480, h: 320 }, slide, 0.5);
    expect(full).toMatchObject({ w: 240, h: 160 });
  });

  it("shrinks a big new element, keeping its shape, to fit the largest clear area", () => {
    const titled = [box(128, 128, 1096, 34), box(1728, 128, 64, 64), box(128, 300, 1380, 144)];
    const poll = { w: 960, h: 600 };
    expect(slideFreeSpot(titled, poll, slide)).toBeNull();
    const spot = slideFreeSpot(titled, poll, slide, 0.5);
    expect(spot).not.toBeNull();
    if (spot === null) return;
    expect(spot.w).toBeLessThan(poll.w);
    expect(spot.w).toBeGreaterThanOrEqual(poll.w / 2);
    expect(spot.w / spot.h).toBeCloseTo(poll.w / poll.h, 1);
    expect(clear(spot, spot, titled)).toBe(true);
    // What fits whole is not shrunk.
    expect(slideFreeSpot(titled.slice(0, 2), poll, slide, 0.5)).toMatchObject(poll);
  });
});
