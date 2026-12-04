import { describe, expect, it } from "vite-plus/test";

import { slideGeometryKit } from "./slideGeometry.logic";

const kit = slideGeometryKit();
const box = { l: 100, t: 100, r: 300, b: 200 };

describe("slideGeometryKit", () => {
  it("turns points about a centre, and keeps angles between -180 and 180", () => {
    const turned = kit.rotateAbout({ x: 200, y: 100 }, { x: 100, y: 100 }, 90);
    expect(turned.x).toBeCloseTo(100);
    expect(turned.y).toBeCloseTo(200);
    expect(kit.angleOf({ x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90);
    expect([kit.normal(370), kit.normal(-190), kit.normal(180), kit.normal(-180)]).toEqual([
      10, 170, 180, 180,
    ]);
    expect([kit.snapAngle(37), kit.snapAngle(-52), kit.snapAngle(7)]).toEqual([30, -45, 0]);
  });

  it("sizes from a handle, keeping the opposite side, the centre, or the shape", () => {
    const size = { w: 200, h: 100 };
    expect(kit.sizeChange("se", 20, 10, size, false, null)).toEqual({ dw: 20, dh: 10 });
    expect(kit.sizeChange("nw", 20, 10, size, true, null)).toEqual({ dw: -40, dh: -20 });
    // Keeping its 2:1 shape, the larger pull wins.
    expect(kit.sizeChange("se", 40, 0, size, false, 2)).toEqual({ dw: 40, dh: 20 });
    expect(kit.sizeChange("e", 40, 0, size, false, 2)).toEqual({ dw: 40, dh: 0 });
    expect(kit.resized(box, "nw", 50, 20, false)).toEqual({ l: 50, t: 80, r: 300, b: 200 });
    expect(kit.resized(box, "e", 50, 0, true)).toEqual({ l: 75, t: 100, r: 325, b: 200 });
    expect(kit.resized(box, "s", 0, 30, false)).toEqual({ l: 100, t: 100, r: 300, b: 230 });
  });

  it("snaps only the edges a resize moves, and only those near a line", () => {
    const xs = [{ at: 310, lo: 0, hi: 1080 }];
    const ys = [{ at: 205, lo: 0, hi: 1920 }];
    const options = { centred: false, ratio: null, tall: true };
    const snapped = kit.snapResize(box, "se", { dw: 6, dh: 3 }, options, xs, ys, 6);
    expect([snapped.dw, snapped.dh]).toEqual([10, 5]);
    expect(snapped.marks).toEqual([
      { x: 310, from: 0, to: 1080 },
      { y: 205, from: 0, to: 1920 },
    ]);
    // The left edge stays where it is, so a line beside it does not pull.
    const still = kit.snapResize(
      box,
      "e",
      { dw: 0, dh: 0 },
      options,
      [{ at: 98, lo: 0, hi: 1 }],
      [],
      6,
    );
    expect([still.dw, still.marks]).toEqual([0, []]);
    // A box sized by its text does not snap its height.
    const wide = kit.snapResize(
      box,
      "se",
      { dw: 6, dh: 3 },
      { ...options, tall: false },
      xs,
      ys,
      6,
    );
    expect([wide.dw, wide.dh]).toEqual([10, 3]);
    // From the centre each side moves half as much, so a snap of one side counts twice.
    const centred = kit.snapResize(
      box,
      "w",
      { dw: 16, dh: 0 },
      { ...options, centred: true },
      [{ at: 90, lo: 0, hi: 1 }],
      [],
      6,
    );
    expect(centred.dw).toBe(20);
    // Keeping the shape, the nearer snap wins and the other side follows.
    const kept = kit.snapResize(box, "se", { dw: 6, dh: 3 }, { ...options, ratio: 2 }, xs, ys, 6);
    expect([kept.dw, kept.dh]).toEqual([10, 5]);
  });

  it("fits what was in one box into a stretched one, turned things by their own sides", () => {
    const to = { l: 100, t: 100, r: 500, b: 300 };
    expect(kit.mapPoint({ x: 200, y: 150 }, box, to)).toEqual({ x: 300, y: 200 });
    expect(kit.scaledSize(50, 20, 0, 2, 3)).toEqual({ w: 100, h: 60 });
    const upright = kit.scaledSize(50, 20, 90, 2, 3);
    expect(upright.w).toBeCloseTo(150);
    expect(upright.h).toBeCloseTo(40);
  });
});
