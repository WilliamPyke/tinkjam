/**
 * Lines an agent writes empty between two parts of a slide: `<svg data-tj-line data-tj-from="id:side"
 * data-tj-to="id:side">`, drawn here as the slide editor draws a routed line (`slideConnector.logic.ts`
 * and `slideConnectorFrame.ts` in the web app), so every board, Present and the editor show it the
 * same. The editor redraws it whenever the parts move. Text only: the server runs it too.
 */

interface Point {
  readonly x: number;
  readonly y: number;
}
type Side = "top" | "right" | "bottom" | "left";
type Route = "straight" | "elbow" | "curve";

const SIDES: ReadonlyArray<Side> = ["top", "right", "bottom", "left"];
const ROUTES: ReadonlyArray<Route> = ["straight", "elbow", "curve"];
const HEADS = ["arrow", "dot", "bar"] as const;
const WIDTH = 6;
const PAINT = "var(--tj-ink)";

const r = (value: number) => Math.round(value * 10) / 10;
const TAG_WITH_ID = /<[a-z][a-z0-9-]*\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const EMPTY_LINE =
  /<svg\b((?:[^>"']|"[^"]*"|'[^']*')*\sdata-tj-line\b(?:[^>"']|"[^"]*"|'[^']*')*)>\s*<\/svg>/gi;

const attributeOf = (attrs: string, name: string): string | null => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
  return found === null ? null : (found[1] ?? found[2] ?? "");
};
const pixels = (style: string, name: string): number | null => {
  const found = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)px`, "i").exec(style);
  return found === null ? null : Number(found[1]);
};

/** Each part's box by its `data-tj-id`, from its inline style; parts without all four are left out. */
function boxesOf(
  page: string,
): ReadonlyMap<string, { x: number; y: number; w: number; h: number }> {
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const [, attrs = ""] of page.matchAll(TAG_WITH_ID)) {
    const id = attributeOf(attrs, "data-tj-id");
    if (id === null || !/^[a-z0-9]{4,12}$/.test(id) || boxes.has(id)) continue;
    const style = attributeOf(attrs, "style") ?? "";
    const [x, y, w, h] = ["left", "top", "width", "height"].map((name) => pixels(style, name));
    if (x == null || y == null || w == null || h == null) continue;
    boxes.set(id, { x, y, w, h });
  }
  return boxes;
}

function route(kind: Route, a: Point, b: Point, from: Side, to: Side): ReadonlyArray<Point> {
  if (kind === "straight") return [a, b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (kind === "elbow") {
    const startH = from === "left" || from === "right";
    const endH = to === "left" || to === "right";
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
  const out = outOf(from);
  const into = outOf(to);
  return [
    a,
    { x: r(a.x + out.x * reach), y: r(a.y + out.y * reach) },
    { x: r(b.x + into.x * reach), y: r(b.y + into.y * reach) },
    b,
  ];
}

const outOf = (side: Side): Point =>
  side === "top"
    ? { x: 0, y: -1 }
    : side === "bottom"
      ? { x: 0, y: 1 }
      : side === "left"
        ? { x: -1, y: 0 }
        : { x: 1, y: 0 };

const at = (p: Point) => `${r(p.x)} ${r(p.y)}`;
const pathOf = (kind: Route, points: ReadonlyArray<Point>): string => {
  const [first, ...rest] = points;
  if (first === undefined) return "";
  if (kind === "curve" && rest.length === 3) return `M${at(first)}C${rest.map(at).join(" ")}`;
  return `M${at(first)}${rest.map((p) => `L${at(p)}`).join("")}`;
};

/** A head at `tip`, pointing away from `back`: its path, whether filled, and how far the stroke stops short. */
function headOf(head: (typeof HEADS)[number], tip: Point, back: Point) {
  const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
  const ux = (tip.x - back.x) / length;
  const uy = (tip.y - back.y) / length;
  const size = Math.max(18, WIDTH * 4);
  const half = size * 0.45;
  if (head === "arrow") {
    const bx = tip.x - ux * size;
    const by = tip.y - uy * size;
    return {
      d: `M${at(tip)}L${at({ x: bx - uy * half, y: by + ux * half })}L${at({ x: bx + uy * half, y: by - ux * half })}Z`,
      filled: true,
      trim: size * 0.6,
    };
  }
  if (head === "dot") {
    const radius = r(size * 0.32);
    return {
      d: `M${at({ x: tip.x - radius, y: tip.y })}a${radius} ${radius} 0 1 0 ${r(radius * 2)} 0a${radius} ${radius} 0 1 0 ${r(-radius * 2)} 0Z`,
      filled: true,
      trim: 0,
    };
  }
  return {
    d: `M${at({ x: tip.x - uy * half, y: tip.y + ux * half })}L${at({ x: tip.x + uy * half, y: tip.y - ux * half })}`,
    filled: false,
    trim: 0,
  };
}

/** The point before an end along the path, for the way it points. */
const towards = (points: ReadonlyArray<Point>, end: "a" | "b"): Point => {
  const list = end === "b" ? points : [...points].reverse();
  const tip = list.at(-1) ?? { x: 0, y: 0 };
  for (let index = list.length - 2; index >= 0; index--) {
    const p = list[index];
    if (p !== undefined && Math.hypot(p.x - tip.x, p.y - tip.y) > 0.5) return p;
  }
  return { x: tip.x - 1, y: tip.y };
};

const pulledBack = (points: ReadonlyArray<Point>, trimA: number, trimB: number) => {
  const out = [...points];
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

const KEPT =
  /\s(data-tj-(?:name|id|from|to|head-a|head-b|dash|route|lock|hide)|aria-label)\s*=\s*(?:"[^"]*"|'[^']*')/gi;

/** One empty line drawn, or null when its ends do not name two parts with boxes. */
function lineDrawn(attrs: string, boxes: ReturnType<typeof boxesOf>): string | null {
  const end = (name: string) => {
    const [id = "", side = ""] = (attributeOf(attrs, name) ?? "").split(":");
    const box = boxes.get(id);
    const known = SIDES.find((one) => one === side);
    if (box === undefined || known === undefined) return null;
    const point =
      known === "top"
        ? { x: box.x + box.w / 2, y: box.y }
        : known === "bottom"
          ? { x: box.x + box.w / 2, y: box.y + box.h }
          : known === "left"
            ? { x: box.x, y: box.y + box.h / 2 }
            : { x: box.x + box.w, y: box.y + box.h / 2 };
    return { side: known, point };
  };
  const a = end("data-tj-from");
  const b = end("data-tj-to");
  if (a === null || b === null) return null;
  const kind = ROUTES.find((one) => one === attributeOf(attrs, "data-tj-route")) ?? "straight";
  const points = route(kind, a.point, b.point, a.side, b.side);
  const pad = Math.max(24, WIDTH * 4);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.round(Math.min(...xs) - pad);
  const top = Math.round(Math.min(...ys) - pad);
  const w = Math.round(Math.max(...xs) - Math.min(...xs) + pad * 2);
  const h = Math.round(Math.max(...ys) - Math.min(...ys) + pad * 2);
  const local = points.map((p) => ({ x: r(p.x - left), y: r(p.y - top) }));
  const first = local[0] ?? { x: 0, y: 0 };
  const last = local.at(-1) ?? first;
  const heads = (["a", "b"] as const).flatMap((which) => {
    const head = HEADS.find((one) => one === attributeOf(attrs, `data-tj-head-${which}`));
    return head === undefined
      ? []
      : [{ which, drawn: headOf(head, which === "a" ? first : last, towards(local, which)) }];
  });
  const trimOf = (which: "a" | "b") => heads.find((one) => one.which === which)?.drawn.trim ?? 0;
  const dash = attributeOf(attrs, "data-tj-dash");
  const dashes =
    dash === "dashed"
      ? `;stroke-dasharray:${r(WIDTH * 3)} ${r(WIDTH * 2)}`
      : dash === "dotted"
        ? `;stroke-dasharray:0 ${r(WIDTH * 2)}`
        : "";
  const kept = [...attrs.matchAll(KEPT)].map((match) => match[0]).join("");
  return (
    `<svg data-tj-line=""${kept}${attributeOf(attrs, "data-tj-route") === null ? ` data-tj-route="${kind}"` : ""}` +
    ` data-tj-ends="${first.x} ${first.y} ${last.x} ${last.y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"` +
    ` style="position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px;overflow:visible">` +
    `<path d="${pathOf(kind, local)}" fill="none" stroke="transparent" stroke-width="${Math.max(24, WIDTH + 18)}"></path>` +
    `<path data-tj-stroke="" d="${pathOf(kind, pulledBack(local, trimOf("a"), trimOf("b")))}" fill="none" stroke-linecap="round" stroke-linejoin="round" style="stroke:${PAINT};stroke-width:${WIDTH}px${dashes}"></path>` +
    heads
      .map(({ which, drawn }) =>
        drawn.filled
          ? `<path data-tj-head="${which}" d="${drawn.d}" stroke-linecap="round" style="fill:${PAINT}"></path>`
          : `<path data-tj-head="${which}" d="${drawn.d}" stroke-linecap="round" style="fill:none;stroke:${PAINT};stroke-width:${WIDTH}px"></path>`,
      )
      .join("") +
    "</svg>"
  );
}

/** The page with each empty line between two parts drawn; lines it cannot place stay as written. */
export function roomSlideLinesFilled(page: string): string {
  if (!/\sdata-tj-line\b/i.test(page)) return page;
  const boxes = boxesOf(page);
  return page.replace(EMPTY_LINE, (whole, attrs: string) => lineDrawn(attrs, boxes) ?? whole);
}
