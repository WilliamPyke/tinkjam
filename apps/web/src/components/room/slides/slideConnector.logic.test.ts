import { describe, expect, it } from "vite-plus/test";

import { slideConnectorKit } from "./slideConnector.logic";

const kit = slideConnectorKit();
const a = { x: 100, y: 100 };
const b = { x: 500, y: 300 };

describe("slideConnectorKit", () => {
  it("routes straight, at right angles out of and into the sides it joins, and curved", () => {
    expect(kit.route("straight", a, b, null, null)).toEqual([a, b]);
    // Wider than tall: across, down at the middle, across.
    expect(kit.route("elbow", a, b, null, null)).toEqual([
      a,
      { x: 300, y: 100 },
      { x: 300, y: 300 },
      b,
    ]);
    // Out of a bottom side into a left side: one bend.
    expect(kit.route("elbow", a, b, "bottom", "left")).toEqual([a, { x: 100, y: 300 }, b]);
    expect(kit.route("elbow", a, b, "bottom", "top")).toEqual([
      a,
      { x: 100, y: 200 },
      { x: 500, y: 200 },
      b,
    ]);
    const curve = kit.route("curve", a, b, "right", "top");
    expect(curve[1]?.x).toBeGreaterThan(a.x);
    expect(curve[1]?.y).toBe(a.y);
    expect(curve[2]?.x).toBe(b.x);
    expect(curve[2]?.y).toBeLessThan(b.y);
    expect(kit.pathOf("curve", curve)).toMatch(/^M100 100C[\d. ]+ 500 300$/);
    expect(kit.pathOf("elbow", kit.route("elbow", a, b, null, null))).toBe(
      "M100 100L300 100L300 300L500 300",
    );
  });

  it("points each head along the end of the path, and stops the line short of an arrow", () => {
    const points = kit.route("elbow", a, b, null, null);
    expect(kit.towards(points, "b")).toEqual({ x: 300, y: 300 });
    expect(kit.towards(points, "a")).toEqual({ x: 300, y: 100 });
    const arrow = kit.headOf("arrow", b, { x: 300, y: 300 }, 6);
    expect(arrow?.d.startsWith("M500 300L476 ")).toBe(true);
    expect(arrow?.trim).toBeCloseTo(14.4);
    expect(kit.headOf("none", b, a, 6)).toBeNull();
    expect(kit.headOf("bar", b, { x: 300, y: 300 }, 6)?.filled).toBe(false);
    expect(kit.trimmed(points, 0, 14.4).at(-1)).toEqual({ x: 485.6, y: 300 });
    expect(kit.dashOf("dashed", 6)).toBe("18 12");
    expect(kit.dashOf("solid", 6)).toBe("");
  });

  it("puts a label at the middle of the path", () => {
    expect(kit.middleOf("straight", [a, b])).toEqual({ x: 300, y: 200 });
    expect(kit.middleOf("elbow", kit.route("elbow", a, b, null, null))).toEqual({ x: 300, y: 200 });
  });

  it("reads only an attachment it wrote, and snaps to the nearest side middle in reach", () => {
    expect(kit.attachmentOf("k3x9ab:left")).toEqual({ id: "k3x9ab", side: "left" });
    for (const bad of [
      null,
      "k3x9ab",
      "k3x9ab:middle",
      "K3X9:left",
      "a:left",
      "k3x9ab:left:x",
      '"><x:left',
    ]) {
      expect(kit.attachmentOf(bad), String(bad)).toBeNull();
    }
    const sides = {
      top: { x: 50, y: 0 },
      right: { x: 100, y: 50 },
      bottom: { x: 50, y: 100 },
      left: { x: 0, y: 50 },
    };
    expect(kit.nearestSide({ x: 96, y: 58 }, [{ target: "box", sides }], 20)).toEqual({
      target: "box",
      side: "right",
      point: { x: 100, y: 50 },
    });
    expect(kit.nearestSide({ x: 50, y: 50 }, [{ target: "box", sides }], 20)).toBeNull();
  });
});
