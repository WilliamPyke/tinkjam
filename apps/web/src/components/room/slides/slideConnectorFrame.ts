import type {
  SlideConnectorKit,
  SlideLineDash,
  SlideLineHead,
  SlideLineRoute,
  SlideSide,
} from "./slideConnector.logic";

type Point = { x: number; y: number };
type Frame = {
  x: number;
  y: number;
  w: number;
  h: number;
  m: Array<number>;
  ox: number;
  oy: number;
};

/** What the slide editor's frame lends the connector tools. */
export interface SlideConnectorHost {
  readonly section: () => HTMLElement;
  readonly selected: () => ReadonlyArray<Element>;
  readonly isLine: (el: Element) => el is SVGSVGElement;
  readonly isLocked: (el: Element) => boolean;
  readonly isHidden: (el: Element) => boolean;
  readonly items: () => ReadonlyArray<Element>;
  readonly frameOf: (el: Element) => Frame;
  readonly point: (f: Frame, x: number, y: number) => Point;
  /** A line's ends as the frame reads a plain straight line. */
  readonly plainEnds: (svg: SVGSVGElement) => { a: Point; b: Point };
  readonly origin: () => Point;
  readonly scale: () => number;
  readonly color: () => string;
  readonly hex: (value: string) => string;
}

/**
 * Routed lines in the slide editor's frame: path, heads, dashes, a label, and ends attached to
 * other elements' sides. A plain line becomes one when such a setting changes or an end attaches.
 * Stringified into the frame, so it uses nothing outside itself and its arguments.
 */
export function slideConnectorFrame(host: SlideConnectorHost, kit: SlideConnectorKit) {
  const SVG = "http://www.w3.org/2000/svg";
  const ROUTE = "data-tj-route";
  const ENDS = "data-tj-ends";
  const FROM = "data-tj-from";
  const TO = "data-tj-to";
  const HEAD_A = "data-tj-head-a";
  const HEAD_B = "data-tj-head-b";
  const DASH = "data-tj-dash";
  const ID = "data-tj-id";
  const STROKE = "data-tj-stroke";
  const HEAD = "data-tj-head";
  const LABEL = "data-tj-label";
  const r = (value: number) => Math.round(value * 10) / 10;
  /** While an end is dragged: the side it would attach to. */
  let aiming: { el: Element; side: SlideSide; point: Point } | null = null;
  let near: Element | null = null;
  /** Whether a line was redrawn to follow its element since the slide was last saved. */
  let unsaved = false;
  let dragged: { svg: SVGSVGElement; end: "a" | "b" } | null = null;

  const isRouted = (el: Element): boolean => el instanceof SVGSVGElement && el.hasAttribute(ROUTE);
  const routeOf = (svg: Element): SlideLineRoute =>
    kit.oneOf(kit.ROUTES, svg.getAttribute(ROUTE)) ?? "straight";
  const headOf = (svg: Element, end: "a" | "b"): SlideLineHead =>
    kit.oneOf(kit.HEADS, svg.getAttribute(end === "a" ? HEAD_A : HEAD_B)) ?? "none";
  const dashOf = (svg: Element): SlideLineDash =>
    kit.oneOf(kit.DASHES, svg.getAttribute(DASH)) ?? "solid";
  const strokeOf = (svg: Element) => svg.querySelector("[" + STROKE + "]");
  const widthOf = (svg: Element) => {
    const stroke = strokeOf(svg);
    return stroke instanceof SVGElement ? parseFloat(stroke.style.strokeWidth) || 6 : 6;
  };
  const paintOf = (svg: Element) => {
    const stroke = strokeOf(svg);
    return stroke instanceof SVGElement ? stroke.style.stroke || "#17141c" : "#17141c";
  };
  const labelOf = (svg: Element) => svg.querySelector("[" + LABEL + "]")?.textContent ?? "";

  /** A routed line's ends on the slide; null for a plain line. */
  const ends = (svg: SVGSVGElement): { a: Point; b: Point } | null => {
    if (!isRouted(svg)) return null;
    const [ax = 0, ay = 0, bx = 0, by = 0] = (svg.getAttribute(ENDS) ?? "")
      .split(/\s+/)
      .map(Number)
      .map((value) => (Number.isFinite(value) ? value : 0));
    const f = host.frameOf(svg);
    return { a: { x: f.x + ax, y: f.y + ay }, b: { x: f.x + bx, y: f.y + by } };
  };

  const element = (name: string, attributes: Record<string, string>) => {
    const made = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
    return made;
  };

  /** Draws a routed line between two points on the slide, its box fitted around its path. */
  const place = (svg: SVGSVGElement, a: Point, b: Point) => {
    const kind = routeOf(svg);
    const width = widthOf(svg);
    const paint = paintOf(svg);
    const dash = dashOf(svg);
    const label = labelOf(svg);
    const sideA = kit.attachmentOf(svg.getAttribute(FROM))?.side ?? null;
    const sideB = kit.attachmentOf(svg.getAttribute(TO))?.side ?? null;
    const points = kit.route(kind, a, b, sideA, sideB);
    const pad = Math.max(24, width * 4);
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const left = Math.round(Math.min(...xs) - pad);
    const top = Math.round(Math.min(...ys) - pad);
    const w = Math.round(Math.max(...xs) - Math.min(...xs) + pad * 2);
    const h = Math.round(Math.max(...ys) - Math.min(...ys) + pad * 2);
    // Where the box's holder starts on the slide, from where the box is now.
    const f = host.frameOf(svg);
    const holder = {
      x: f.x - (parseFloat(svg.style.left) || 0),
      y: f.y - (parseFloat(svg.style.top) || 0),
    };
    svg.style.left = left - Math.round(holder.x) + "px";
    svg.style.top = top - Math.round(holder.y) + "px";
    svg.style.width = w + "px";
    svg.style.height = h + "px";
    svg.style.overflow = "visible";
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    const local = points.map((p) => ({ x: r(p.x - left), y: r(p.y - top) }));
    const first = local[0] ?? { x: 0, y: 0 };
    const last = local[local.length - 1] ?? first;
    svg.setAttribute(ENDS, [first.x, first.y, last.x, last.y].join(" "));
    const heads = (["a", "b"] as const).map((end) => {
      const tip = end === "a" ? first : last;
      return { end, drawn: kit.headOf(headOf(svg, end), tip, kit.towards(local, end), width) };
    });
    const trimA = heads[0]?.drawn?.trim ?? 0;
    const trimB = heads[1]?.drawn?.trim ?? 0;
    const d = kit.pathOf(kind, kit.trimmed(local, trimA, trimB));
    svg.replaceChildren();
    svg.appendChild(
      element("path", {
        d: kit.pathOf(kind, local),
        fill: "none",
        stroke: "transparent",
        "stroke-width": String(Math.max(24, width + 18)),
      }),
    );
    const stroke = element("path", {
      [STROKE]: "",
      d,
      fill: "none",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
    if (stroke instanceof SVGElement) {
      stroke.style.stroke = paint;
      stroke.style.strokeWidth = width + "px";
      const pattern = kit.dashOf(dash, width);
      if (pattern !== "") stroke.style.strokeDasharray = pattern;
    }
    svg.appendChild(stroke);
    for (const { end, drawn } of heads) {
      if (drawn === null) continue;
      const head = element("path", { [HEAD]: end, d: drawn.d, "stroke-linecap": "round" });
      if (head instanceof SVGElement) {
        if (drawn.filled) head.style.fill = paint;
        else {
          head.style.fill = "none";
          head.style.stroke = paint;
          head.style.strokeWidth = width + "px";
        }
      }
      svg.appendChild(head);
    }
    if (label.trim() !== "") {
      const middle = kit.middleOf(kind, local);
      const text = element("text", {
        [LABEL]: "",
        x: String(middle.x),
        y: String(middle.y),
        "text-anchor": "middle",
        "dominant-baseline": "central",
      });
      text.textContent = label;
      if (text instanceof SVGElement) {
        text.style.cssText =
          "font-family:var(--tj-body,Arial,sans-serif);font-size:" +
          Math.max(20, Math.round(width * 4)) +
          "px;font-weight:600;stroke:var(--tj-paper,#ffffff);stroke-width:10px;stroke-linejoin:round;paint-order:stroke";
        text.style.fill = paint;
      }
      svg.appendChild(text);
    }
  };

  /**
   * A routed line redrawn between two points; false for a plain line, which the frame draws. An
   * end moved off the element it is attached to lets go, unless that element moves with it.
   */
  const set = (svg: SVGSVGElement, a: Point, b: Point): boolean => {
    if (!isRouted(svg)) return false;
    const moving = host.selected();
    for (const [name, end] of [
      [FROM, a],
      [TO, b],
    ] as const) {
      const attached = kit.attachmentOf(svg.getAttribute(name));
      const target = attached === null ? null : findById(attached.id);
      if (attached === null || target === null) continue;
      if (moving.some((el) => el === target || el.contains(target))) continue;
      const point = sidesOf(target)[attached.side];
      if (Math.abs(point.x - end.x) > 1 || Math.abs(point.y - end.y) > 1) {
        svg.removeAttribute(name);
      }
    }
    place(svg, a, b);
    return true;
  };

  /** Makes a plain line a routed one, looking the same. */
  const convert = (svg: SVGSVGElement) => {
    if (isRouted(svg)) return;
    const { a, b } = host.plainEnds(svg);
    const plain = svg.querySelector('line:not([stroke="transparent"])');
    const width = parseFloat(plain?.getAttribute("stroke-width") ?? "6") || 6;
    const paint = plain?.getAttribute("stroke") ?? "#17141c";
    const arrow = svg.querySelector("[data-tj-tip]") !== null;
    svg.setAttribute(ROUTE, "straight");
    if (arrow) svg.setAttribute(HEAD_B, "arrow");
    svg.replaceChildren();
    const stroke = element("path", { [STROKE]: "" });
    if (stroke instanceof SVGElement) {
      stroke.style.stroke = paint;
      stroke.style.strokeWidth = width + "px";
    }
    svg.appendChild(stroke);
    place(svg, a, b);
  };

  const findById = (id: string): Element | null =>
    host.section().querySelector("[" + ID + '="' + id + '"]');
  const sidesOf = (el: Element): Record<SlideSide, Point> => {
    const f = host.frameOf(el);
    return {
      top: host.point(f, f.w / 2, 0),
      right: host.point(f, f.w, f.h / 2),
      bottom: host.point(f, f.w / 2, f.h),
      left: host.point(f, 0, f.h / 2),
    };
  };
  const newId = () => {
    let id = "";
    do id = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
    while (findById(id) !== null);
    return id;
  };
  const idOf = (el: Element) => {
    const known = el.getAttribute(ID);
    if (known !== null && kit.ID.test(known) && findById(known) === el) return known;
    const id = newId();
    el.setAttribute(ID, id);
    return id;
  };

  /**
   * Puts each attached end where its element's side is now; an end whose element is gone stays
   * where it is. A copy that took another element's id gets its own. True when anything moved.
   */
  const settle = (): boolean => {
    const section = host.section();
    const seen = new Set<string>();
    for (const el of Array.from(section.querySelectorAll("[" + ID + "]"))) {
      const id = el.getAttribute(ID) ?? "";
      if (!kit.ID.test(id)) el.removeAttribute(ID);
      else if (seen.has(id)) el.setAttribute(ID, newId());
      else seen.add(id);
    }
    let moved = false;
    for (const svg of Array.from(section.querySelectorAll("svg[" + ROUTE + "]"))) {
      if (!(svg instanceof SVGSVGElement)) continue;
      if (!svg.hasAttribute(FROM) && !svg.hasAttribute(TO)) continue;
      const now = ends(svg);
      if (now === null) continue;
      const next = { a: now.a, b: now.b };
      for (const [name, end] of [
        [FROM, "a"],
        [TO, "b"],
      ] as const) {
        if (!svg.hasAttribute(name)) continue;
        const attached = kit.attachmentOf(svg.getAttribute(name));
        const target = attached === null ? null : findById(attached.id);
        if (attached === null || target === null || target === svg) {
          svg.removeAttribute(name);
          moved = true;
          continue;
        }
        next[end] = sidesOf(target)[attached.side];
      }
      const far = (p: Point, q: Point) => Math.abs(p.x - q.x) > 0.6 || Math.abs(p.y - q.y) > 0.6;
      if (far(next.a, now.a) || far(next.b, now.b)) {
        place(svg, next.a, next.b);
        moved = true;
      }
    }
    if (moved) unsaved = true;
    return moved;
  };
  /** Whether lines followed their elements since the last save; asking forgets it. */
  const takeUnsaved = () => {
    const was = unsaved;
    unsaved = false;
    return was;
  };

  /**
   * Things just pasted or copied: an attachment to an element copied with it follows the copy;
   * one to an element left behind is let go, the end staying where it is.
   */
  const adopt = (added: ReadonlyArray<Element>) => {
    const renamed = new Map<string, string>();
    for (const el of added) {
      for (const holder of [el, ...Array.from(el.querySelectorAll("[" + ID + "]"))]) {
        const id = holder.getAttribute(ID);
        if (id === null) continue;
        const fresh = newId();
        holder.setAttribute(ID, fresh);
        renamed.set(id, fresh);
      }
    }
    for (const svg of added) {
      for (const name of [FROM, TO]) {
        const attached = kit.attachmentOf(svg.getAttribute(name));
        if (attached === null) continue;
        const fresh = renamed.get(attached.id);
        if (fresh === undefined) svg.removeAttribute(name);
        else svg.setAttribute(name, fresh + ":" + attached.side);
      }
    }
  };

  /** While an end of `svg` is dragged to `at`: the side middle it snaps to, or `at` itself. */
  const aim = (svg: SVGSVGElement, end: "a" | "b", at: Point): Point => {
    dragged = { svg, end };
    svg.removeAttribute(end === "a" ? FROM : TO);
    const reach = 24 / host.scale();
    const targets = host
      .items()
      .filter((el) => el !== svg && !host.isLine(el) && !host.isLocked(el) && !host.isHidden(el))
      .map((el) => ({ target: el, sides: sidesOf(el) }));
    const found = kit.nearestSide(at, targets, reach);
    near =
      found?.target ??
      targets.find(({ target }) => {
        const f = host.frameOf(target);
        return (
          at.x >= f.x - reach &&
          at.x <= f.x + f.w + reach &&
          at.y >= f.y - reach &&
          at.y <= f.y + f.h + reach
        );
      })?.target ??
      null;
    aiming = found === null ? null : { el: found.target, side: found.side, point: found.point };
    return found === null ? at : found.point;
  };

  /** The dragged end let go: attached to the side it snapped to, or to nothing. */
  const release = (svg: SVGSVGElement, end: "a" | "b") => {
    const target = aiming;
    aiming = null;
    near = null;
    dragged = null;
    const name = end === "a" ? FROM : TO;
    if (target === null) {
      svg.removeAttribute(name);
      return;
    }
    const now = isRouted(svg) ? ends(svg) : host.plainEnds(svg);
    convert(svg);
    svg.setAttribute(name, idOf(target.el) + ":" + target.side);
    if (now !== null) place(svg, now.a, now.b);
  };

  /** The Design panel's line settings on a line; false for anything else. */
  const style = (el: Element, change: Readonly<Record<string, unknown>>): boolean => {
    if (!host.isLine(el)) return false;
    const route = kit.oneOf(kit.ROUTES, change.route);
    const headA = kit.oneOf(kit.HEADS, change.headA);
    const headB = kit.oneOf(kit.HEADS, change.headB);
    const dash = kit.oneOf(kit.DASHES, change.dash);
    const label =
      typeof change.label === "string"
        ? change.label.replace(/[\p{Cc}]+/gu, " ").slice(0, 120)
        : null;
    const fresh =
      route !== null || headA !== null || headB !== null || dash !== null || label !== null;
    if (!isRouted(el) && !fresh) return false;
    convert(el);
    const at = ends(el);
    if (at === null) return false;
    if (route !== null) el.setAttribute(ROUTE, route);
    if (headA !== null) {
      if (headA === "none") el.removeAttribute(HEAD_A);
      else el.setAttribute(HEAD_A, headA);
    }
    if (headB !== null) {
      if (headB === "none") el.removeAttribute(HEAD_B);
      else el.setAttribute(HEAD_B, headB);
    }
    if (typeof change.arrow === "boolean") {
      if (change.arrow) el.setAttribute(HEAD_B, "arrow");
      else el.removeAttribute(HEAD_B);
    }
    if (dash !== null) {
      if (dash === "solid") el.removeAttribute(DASH);
      else el.setAttribute(DASH, dash);
    }
    const paint =
      typeof change.fill === "string" &&
      /^(#[0-9a-f]{6}|var\(--tj-[a-z0-9-]{1,24}\))$/i.test(change.fill)
        ? change.fill
        : null;
    const stroke = strokeOf(el);
    if (stroke instanceof SVGElement) {
      // A style takes a theme colour, so a routed line follows the theme.
      if (paint !== null) stroke.style.stroke = paint;
      if (typeof change.strokeWidth === "number" && Number.isFinite(change.strokeWidth)) {
        stroke.style.strokeWidth = Math.max(1, Math.min(80, Math.round(change.strokeWidth))) + "px";
      }
    }
    if (label !== null) {
      let text = el.querySelector("[" + LABEL + "]");
      if (text === null) {
        text = element("text", { [LABEL]: "" });
        el.appendChild(text);
      }
      text.textContent = label.trim();
    }
    if (typeof change.opacity === "number" && change.opacity >= 0 && change.opacity <= 100) {
      el.style.opacity = String(Math.round(change.opacity) / 100);
    }
    place(el, at.a, at.b);
    return true;
  };

  /** What the Design panel shows of a routed line; null for anything else. */
  const report = (el: Element | null) => {
    if (el === null || !isRouted(el)) return null;
    const stroke = strokeOf(el);
    return {
      fill: stroke === null ? "" : host.hex(getComputedStyle(stroke).stroke),
      line: {
        width: widthOf(el),
        arrow: headOf(el, "b") === "arrow",
        route: routeOf(el),
        headA: headOf(el, "a"),
        headB: headOf(el, "b"),
        dash: dashOf(el),
        label: labelOf(el),
      },
    };
  };

  /** While an end is dragged: the sides of the element under it, the one it snaps to filled. */
  const draw = (layer: (css: string) => HTMLDivElement, px: number) => {
    if (dragged === null || near === null || !near.isConnected) return;
    const o = host.origin();
    const color = host.color();
    const sides = sidesOf(near);
    for (const side of kit.SIDES) {
      const point = sides[side];
      const on = aiming !== null && aiming.el === near && aiming.side === side;
      const size = (on ? 12 : 8) * px;
      const dot = layer("border-radius:50%");
      dot.style.left = o.x + point.x - size / 2 + "px";
      dot.style.top = o.y + point.y - size / 2 + "px";
      dot.style.width = size + "px";
      dot.style.height = size + "px";
      dot.style.border = px + "px solid " + color;
      dot.style.background = on ? color : "#fff";
    }
  };

  return {
    isRouted,
    ends,
    set,
    convert,
    settle,
    takeUnsaved,
    adopt,
    aim,
    release,
    style,
    report,
    draw,
    routeOf,
  };
}
