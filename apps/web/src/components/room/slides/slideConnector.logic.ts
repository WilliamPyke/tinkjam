export type SlideLineRoute = "straight" | "elbow" | "curve";
export type SlideLineHead = "none" | "arrow" | "dot" | "bar";
export type SlideLineDash = "solid" | "dashed" | "dotted";
export type SlideSide = "top" | "right" | "bottom" | "left";

interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Lines that bend and connect: the path between two ends (straight, at right angles, or curved),
 * leaving and entering the sides they are attached to; the heads drawn at each end; and the
 * attachment of an end to a side of an element, stored as that element's `data-tj-id` and the
 * side. Stringified into the slide editor's frame, so it uses nothing outside itself.
 */
export function slideConnectorKit() {
  const ROUTES = ["straight", "elbow", "curve"] as const;
  const HEADS = ["none", "arrow", "dot", "bar"] as const;
  const DASHES = ["solid", "dashed", "dotted"] as const;
  const SIDES = ["top", "right", "bottom", "left"] as const;
  const ID = /^[a-z0-9]{4,12}$/;
  const r = (value: number) => Math.round(value * 10) / 10;

  const oneOf = <T extends string>(list: ReadonlyArray<T>, value: unknown): T | null =>
    typeof value === "string" && (list as ReadonlyArray<string>).includes(value)
      ? (value as T)
      : null;

  /** An attachment as stored, `id:side`, read; null for anything else. */
  const attachmentOf = (value: string | null): { id: string; side: SlideSide } | null => {
    if (value === null) return null;
    const [id = "", side = "", ...rest] = value.split(":");
    const known = oneOf(SIDES, side);
    return rest.length === 0 && ID.test(id) && known !== null ? { id, side: known } : null;
  };

  /** The way out of a side, or null for none. */
  const outOf = (side: SlideSide | null): Point | null =>
    side === "top"
      ? { x: 0, y: -1 }
      : side === "bottom"
        ? { x: 0, y: 1 }
        : side === "left"
          ? { x: -1, y: 0 }
          : side === "right"
            ? { x: 1, y: 0 }
            : null;

  /**
   * The points a path goes through from `a` to `b`: the corners of an elbow, or the two control
   * points of a curve between its ends.
   */
  const route = (
    kind: SlideLineRoute,
    a: Point,
    b: Point,
    from: SlideSide | null,
    to: SlideSide | null,
  ): Array<Point> => {
    if (kind === "straight") return [a, b];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const across = Math.abs(dx) >= Math.abs(dy);
    if (kind === "elbow") {
      const startH = from === null ? across : from === "left" || from === "right";
      const endH = to === null ? startH : to === "left" || to === "right";
      if (startH && endH) {
        const x = r((a.x + b.x) / 2);
        return [a, { x, y: a.y }, { x, y: b.y }, b];
      }
      if (!startH && !endH) {
        const y = r((a.y + b.y) / 2);
        return [a, { x: a.x, y }, { x: b.x, y }, b];
      }
      return startH ? [a, { x: b.x, y: a.y }, b] : [a, { x: a.x, y: b.y }, b];
    }
    const reach = Math.max(40, Math.hypot(dx, dy) * 0.4);
    const out =
      outOf(from) ?? (across ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 });
    const into =
      outOf(to) ??
      (across ? { x: -(Math.sign(dx) || 1), y: 0 } : { x: 0, y: -(Math.sign(dy) || 1) });
    return [
      a,
      { x: r(a.x + out.x * reach), y: r(a.y + out.y * reach) },
      { x: r(b.x + into.x * reach), y: r(b.y + into.y * reach) },
      b,
    ];
  };

  /** The SVG path through `points`: lines, or one cubic curve for a curve's four points. */
  const pathOf = (kind: SlideLineRoute, points: ReadonlyArray<Point>): string => {
    const [first, ...rest] = points;
    if (first === undefined) return "";
    const at = (p: Point) => r(p.x) + " " + r(p.y);
    if (kind === "curve" && rest.length === 3) {
      return "M" + at(first) + "C" + rest.map(at).join(" ");
    }
    return "M" + at(first) + rest.map((p) => "L" + at(p)).join("");
  };

  /** Where a path's end points from: the point before it on the path, for its direction. */
  const towards = (points: ReadonlyArray<Point>, end: "a" | "b"): Point => {
    const list = end === "b" ? points : [...points].reverse();
    const tip = list[list.length - 1] ?? { x: 0, y: 0 };
    for (let at = list.length - 2; at >= 0; at--) {
      const p = list[at];
      if (p !== undefined && Math.hypot(p.x - tip.x, p.y - tip.y) > 0.5) return p;
    }
    return { x: tip.x - 1, y: tip.y };
  };

  /** How long a head is for a line `width` wide. */
  const headSize = (width: number) => Math.max(18, width * 4);

  /** A head's drawing at `tip`, pointing away from `back`: an SVG path, filled or stroked. */
  const headOf = (head: SlideLineHead, tip: Point, back: Point, width: number) => {
    const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
    const ux = (tip.x - back.x) / length;
    const uy = (tip.y - back.y) / length;
    const size = headSize(width);
    const at = (x: number, y: number) => r(x) + " " + r(y);
    if (head === "arrow") {
      const bx = tip.x - ux * size;
      const by = tip.y - uy * size;
      const half = size * 0.45;
      return {
        d:
          "M" +
          at(tip.x, tip.y) +
          "L" +
          at(bx - uy * half, by + ux * half) +
          "L" +
          at(bx + uy * half, by - ux * half) +
          "Z",
        filled: true,
        trim: size * 0.6,
      };
    }
    if (head === "dot") {
      const radius = size * 0.32;
      return {
        d:
          "M" +
          at(tip.x - radius, tip.y) +
          "a" +
          r(radius) +
          " " +
          r(radius) +
          " 0 1 0 " +
          r(radius * 2) +
          " 0a" +
          r(radius) +
          " " +
          r(radius) +
          " 0 1 0 " +
          r(-radius * 2) +
          " 0Z",
        filled: true,
        trim: 0,
      };
    }
    if (head === "bar") {
      const half = size * 0.45;
      return {
        d:
          "M" +
          at(tip.x - uy * half, tip.y + ux * half) +
          "L" +
          at(tip.x + uy * half, tip.y - ux * half),
        filled: false,
        trim: 0,
      };
    }
    return null;
  };

  /** The points with each end pulled back by `trim`, so a stroke stops short of an arrow's tip. */
  const trimmed = (points: ReadonlyArray<Point>, trimA: number, trimB: number): Array<Point> => {
    const out = points.slice();
    const pull = (index: number, back: Point, by: number) => {
      const p = out[index];
      if (p === undefined || by <= 0) return;
      const length = Math.hypot(p.x - back.x, p.y - back.y) || 1;
      const step = Math.min(by, length * 0.9);
      out[index] = {
        x: r(p.x + ((back.x - p.x) / length) * step),
        y: r(p.y + ((back.y - p.y) / length) * step),
      };
    };
    pull(out.length - 1, towards(points, "b"), trimB);
    pull(0, towards(points, "a"), trimA);
    return out;
  };

  /** Where a label sits: the middle of the path. */
  const middleOf = (kind: SlideLineRoute, points: ReadonlyArray<Point>): Point => {
    const [p0, p1, p2, p3] = points;
    if (kind === "curve" && p0 && p1 && p2 && p3) {
      return {
        x: r((p0.x + 3 * p1.x + 3 * p2.x + p3.x) / 8),
        y: r((p0.y + 3 * p1.y + 3 * p2.y + p3.y) / 8),
      };
    }
    const lengths = points.slice(1).map((p, i) => {
      const q = points[i] ?? p;
      return Math.hypot(p.x - q.x, p.y - q.y);
    });
    let left = lengths.reduce((sum, length) => sum + length, 0) / 2;
    for (let i = 0; i < lengths.length; i++) {
      const length = lengths[i] ?? 0;
      const q = points[i];
      const p = points[i + 1];
      if (q === undefined || p === undefined) break;
      if (left <= length || i === lengths.length - 1) {
        const t = length === 0 ? 0 : Math.min(1, left / length);
        return { x: r(q.x + (p.x - q.x) * t), y: r(q.y + (p.y - q.y) * t) };
      }
      left -= length;
    }
    return points[0] ?? { x: 0, y: 0 };
  };

  /** The dash pattern for a line `width` wide. */
  const dashOf = (dash: SlideLineDash, width: number) =>
    dash === "dashed"
      ? r(width * 3) + " " + r(width * 2)
      : dash === "dotted"
        ? "0 " + r(width * 2)
        : "";

  /** Where on an element's sides an end attaches: the middle of each side, given its corners. */
  const sidePoint = (
    corners: {
      readonly top: Point;
      readonly right: Point;
      readonly bottom: Point;
      readonly left: Point;
    },
    side: SlideSide,
  ) => corners[side];

  /** The nearest side middle within `reach` of `at`, among `targets`; null when none is near. */
  const nearestSide = <T>(
    at: Point,
    targets: ReadonlyArray<{
      readonly target: T;
      readonly sides: Readonly<Record<SlideSide, Point>>;
    }>,
    reach: number,
  ): { target: T; side: SlideSide; point: Point } | null => {
    let best: { target: T; side: SlideSide; point: Point; distance: number } | null = null;
    for (const { target, sides } of targets) {
      for (const side of SIDES) {
        const point = sides[side];
        const distance = Math.hypot(point.x - at.x, point.y - at.y);
        if (distance <= reach && (best === null || distance < best.distance)) {
          best = { target, side, point, distance };
        }
      }
    }
    return best === null ? null : { target: best.target, side: best.side, point: best.point };
  };

  return {
    ROUTES,
    HEADS,
    DASHES,
    SIDES,
    ID,
    oneOf,
    attachmentOf,
    route,
    pathOf,
    towards,
    headSize,
    headOf,
    trimmed,
    middleOf,
    dashOf,
    sidePoint,
    nearestSide,
  };
}

export type SlideConnectorKit = ReturnType<typeof slideConnectorKit>;
