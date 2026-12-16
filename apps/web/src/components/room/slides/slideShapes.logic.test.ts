import { describe, expect, it } from "vite-plus/test";

import { slideShapeKit } from "./slideShapes.logic";

const kit = slideShapeKit();
const pointsOf = (kind: string) =>
  kit
    .pointsOf(kind)
    .split(" ")
    .map((pair) => pair.split(",").map(Number));

describe("slideShapeKit", () => {
  it("draws every shape inside its box, the same polygon as a clip and as an outline", () => {
    for (const kind of kit.KINDS) {
      if (kind === "rounded") continue;
      const points = pointsOf(kind);
      expect(points.length, kind).toBeGreaterThanOrEqual(3);
      for (const [x = -1, y = -1] of points) {
        expect(x, kind).toBeGreaterThanOrEqual(0);
        expect(x, kind).toBeLessThanOrEqual(100);
        expect(y, kind).toBeGreaterThanOrEqual(0);
        expect(y, kind).toBeLessThanOrEqual(100);
      }
      // It reaches every side of its box, so the box is the shape's size.
      expect(Math.min(...points.map(([x = 0]) => x)), kind).toBe(0);
      expect(Math.max(...points.map(([x = 0]) => x)), kind).toBe(100);
      expect(Math.min(...points.map(([, y = 0]) => y)), kind).toBe(0);
      expect(Math.max(...points.map(([, y = 0]) => y)), kind).toBe(100);
      expect(kit.clipOf(kind)).toBe(`polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(",")})`);
    }
    expect(kit.clipOf("hexagon")).toBe("polygon(25% 0%,75% 0%,100% 50%,75% 100%,25% 100%,0% 50%)");
    expect([kit.clipOf("blob"), kit.pointsOf("toString")]).toEqual(["", ""]);
  });

  it("writes a small shape that follows the theme in a themed slide", () => {
    const star = kit.html("star", true);
    expect(star).toContain('data-tj-shape="star"');
    expect(star).toContain("background:var(--tj-note-3)");
    expect(kit.html("star", false)).toContain("background:#bfdfff");
    expect(star.length).toBeLessThan(500);
    expect(kit.html("rounded", false)).toContain("border-radius:80px");
  });
});
