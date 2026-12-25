import { describe, expect, it } from "vite-plus/test";

import { type SlideRect, slideCropKit } from "./slideCrop.logic";

const kit = slideCropKit();
const close = (actual: SlideRect, expected: Partial<SlideRect>) => {
  for (const key of ["x", "y", "w", "h"] as const) {
    const value = expected[key];
    if (value !== undefined) expect(actual[key]).toBeCloseTo(value, 3);
  }
};

describe("slideCropKit", () => {
  it("reads only a crop inside the picture", () => {
    expect(kit.parse("0.1 0.2 0.5 0.6")).toEqual({ x: 0.1, y: 0.2, w: 0.5, h: 0.6 });
    expect(kit.parse(kit.attr({ x: 1 / 3, y: 0, w: 2 / 3, h: 1 }))).toEqual({
      x: 0.3333,
      y: 0,
      w: 0.6667,
      h: 1,
    });
    for (const bad of [null, "", "0 0 1", "0 0 1 1 1", "-0.1 0 1 1", "0.5 0 0.6 1", "0 0 0 1"]) {
      expect(kit.parse(bad)).toBeNull();
    }
    expect(kit.parse("0 0 1 1; background:url(x)")).toBeNull();
  });

  it("places the picture so the crop fills the box, or fits inside it", () => {
    // A 2:1 picture, its middle half shown in a 400 by 400 box.
    const crop = { x: 0.25, y: 0, w: 0.5, h: 1 };
    close(kit.pictureIn(2, crop, { w: 400, h: 400 }, "cover"), { x: -200, y: 0, w: 800, h: 400 });
    // A wider box: filled, the crop's top and bottom cut evenly; fitted, bands at the sides.
    close(kit.pictureIn(2, crop, { w: 800, h: 400 }, "cover"), {
      x: -400,
      y: -200,
      w: 1600,
      h: 800,
    });
    close(kit.pictureIn(2, crop, { w: 800, h: 400 }, "contain"), {
      x: 0,
      y: 0,
      w: 800,
      h: 400,
    });
    expect(kit.imageStyle({ x: -200, y: 0, w: 800, h: 400 }, { w: 400, h: 400 })).toEqual({
      left: "-50%",
      top: "0%",
      width: "200%",
      height: "100%",
    });
  });

  it("turns a frame over the picture into a crop and back", () => {
    const picture = { x: 100, y: 50, w: 1000, h: 500 };
    const frame = { x: 350, y: 150, w: 500, h: 250 };
    const crop = kit.cropOf(frame, picture);
    close(crop, { x: 0.25, y: 0.2, w: 0.5, h: 0.5 });
    close(kit.pictureIn(2, crop, { w: 500, h: 250 }, "cover"), {
      x: picture.x - frame.x,
      y: picture.y - frame.y,
      w: 1000,
      h: 500,
    });
  });

  it("reads what an uncropped image shows now", () => {
    // A 2:1 picture filling a square box shows its middle half; object-position moves it.
    close(kit.shownNow(2, { w: 300, h: 300 }, "cover", { x: 50, y: 50 }), {
      x: 0.25,
      y: 0,
      w: 0.5,
      h: 1,
    });
    close(kit.shownNow(2, { w: 300, h: 300 }, "cover", { x: 0, y: 50 }), { x: 0, w: 0.5 });
    expect(kit.shownNow(2, { w: 300, h: 300 }, "contain", { x: 50, y: 50 })).toEqual({
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    });
    expect(kit.whole(kit.shownNow(2, { w: 600, h: 300 }, "cover", { x: 50, y: 50 }))).toBe(true);
  });

  it("keeps the picture under the frame as it is dragged or zoomed", () => {
    const frame = { x: 0, y: 0, w: 400, h: 200 };
    close(kit.covering(frame, { x: 50, y: -500, w: 1000, h: 500 }), { x: 0, y: -300 });
    // Too small to cover: grown about its middle first.
    close(kit.covering(frame, { x: 0, y: 0, w: 200, h: 100 }), { w: 400, h: 200 });
    const picture = { x: -100, y: -50, w: 600, h: 300 };
    expect(kit.zoomOf(frame, picture)).toBeCloseTo(1.5);
    const twice = kit.zoomed(frame, picture, 3);
    expect(kit.zoomOf(frame, twice)).toBeCloseTo(3);
    close(twice, { x: -400, y: -200 });
    expect(kit.zoomOf(frame, kit.zoomed(frame, picture, 0.2))).toBeCloseTo(1);
  });

  it("drags a frame edge no further than the picture and no smaller than the least", () => {
    const picture = { x: 0, y: 0, w: 1000, h: 500 };
    const start = { x: 100, y: 100, w: 400, h: 200 };
    expect(kit.framed(start, picture, "nw", -500, -500, 16)).toEqual({
      x: 0,
      y: 0,
      w: 500,
      h: 300,
    });
    expect(kit.framed(start, picture, "e", -1000, 0, 16)).toEqual({
      x: 100,
      y: 100,
      w: 16,
      h: 200,
    });
    expect(kit.squareIn({ x: 0, y: 0, w: 400, h: 200 })).toEqual({ x: 100, y: 0, w: 200, h: 200 });
  });
});
