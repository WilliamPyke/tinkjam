import type {
  SlideBox,
  SlideGeometryKit,
  SlideGuideMark,
  SlideSnapLine,
} from "./slideGeometry.logic";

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

/** What the slide editor's frame lends the turning and sizing tools. */
export interface SlideTransformHost {
  readonly selected: () => ReadonlyArray<Element>;
  /** Whether the frame is in the middle of its own drag, or text is being typed. */
  readonly busy: () => boolean;
  readonly isLine: (el: Element) => el is SVGSVGElement;
  readonly isLocked: (el: Element) => boolean;
  readonly isHidden: (el: Element) => boolean;
  readonly kindOf: (el: Element) => string;
  readonly items: () => ReadonlyArray<Element>;
  readonly frameOf: (el: Element) => Frame;
  readonly point: (f: Frame, x: number, y: number) => Point;
  readonly boxOf: (el: Element) => SlideBox;
  readonly pin: (el: Element) => { left: number; top: number };
  readonly endsOf: (svg: SVGSVGElement) => { a: Point; b: Point };
  readonly setLine: (svg: SVGSVGElement, a: Point, b: Point) => void;
  readonly toSlide: (event: { clientX: number; clientY: number }) => Point;
  readonly origin: () => Point;
  /** Lines the person added to the slide's rulers, to snap to as well. */
  readonly extraLines: () => { xs: Array<SlideSnapLine>; ys: Array<SlideSnapLine> };
  readonly commit: () => void;
  readonly report: () => void;
  readonly draw: () => void;
  readonly scale: () => number;
  readonly color: () => string;
  readonly ink: () => string;
  readonly setCursor: (cursor: string) => void;
  readonly width: number;
  readonly height: number;
}

/**
 * Turning what is selected by a handle above it, and sizing several things together by the
 * selection's handles, in the slide editor's frame. Stringified into the frame with
 * `slideEditPage`, so it uses nothing outside itself and its arguments; that page calls these
 * hooks at the points named.
 */
export function slideTransformFrame(host: SlideTransformHost, geometry: SlideGeometryKit) {
  const GROUP = "data-tj-group";
  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const SKIP = /^(TEMPLATE|STYLE|SCRIPT|META|LINK|TITLE|NOSCRIPT|BASE)$/;
  /** How far above the selection its turning handle sits, in screen pixels. */
  const LIFT = 28;
  type Placed = {
    el: Element;
    ends: { a: Point; b: Point } | null;
    left: number;
    top: number;
    w: number;
    h: number;
    centre: Point;
    turn: number;
    degrees: number;
    tall: boolean;
  };
  type Gesture =
    | {
        kind: "turn";
        centre: Point;
        start: number;
        base: number;
        single: boolean;
        items: Array<Placed>;
        shown: number;
        changed: boolean;
      }
    | {
        kind: "scale";
        handle: string;
        start: Point;
        box: SlideBox;
        items: Array<Placed>;
        changed: boolean;
      };
  let gesture: Gesture | null = null;
  let marks: Array<SlideGuideMark> = [];
  let pointer: Point = { x: 0, y: 0 };

  const loose = () => host.selected().filter((el) => el.isConnected && !host.isLocked(el));
  const styleOf = (el: Element) =>
    el instanceof HTMLElement || el instanceof SVGElement ? el.style : null;
  const degreesOf = (m: ReadonlyArray<number>) =>
    (Math.atan2(m[1] ?? 0, m[0] ?? 1) * 180) / Math.PI;
  const turnOf = (el: Element) => {
    const match = /^(?:z\s+)?(-?[\d.]+)deg$/.exec(getComputedStyle(el).rotate.trim());
    return match === null ? 0 : parseFloat(match[1] ?? "0") || 0;
  };
  const centreOf = (el: Element) => {
    const f = host.frameOf(el);
    return host.point(f, f.w / 2, f.h / 2);
  };
  const isGroup = (el: Element) => el.hasAttribute(GROUP);
  const upright = (el: Element) => Math.abs(geometry.normal(degreesOf(host.frameOf(el).m))) < 0.5;
  /** Several things, or one group, size together from the selection's own box. */
  const together = () => {
    const els = loose();
    const one = els[0];
    return els.length > 1 || (one !== undefined && isGroup(one) && upright(one));
  };
  const unionOf = (els: ReadonlyArray<Element>): SlideBox | null =>
    els.map(host.boxOf).reduce<SlideBox | null>(
      (all, box) =>
        all === null
          ? box
          : {
              l: Math.min(all.l, box.l),
              t: Math.min(all.t, box.t),
              r: Math.max(all.r, box.r),
              b: Math.max(all.b, box.b),
            },
      null,
    );
  const boxPoint = (box: SlideBox, handle: string): Point => ({
    x: handle.includes("w") ? box.l : handle.includes("e") ? box.r : (box.l + box.r) / 2,
    y: handle.includes("n") ? box.t : handle.includes("s") ? box.b : (box.t + box.b) / 2,
  });
  /** Where the turning handle is, and the point it hangs from; null with nothing to turn. */
  const knob = (): { at: Point; from: Point } | null => {
    if (host.busy() && gesture === null) return null;
    const els = loose();
    const one = els.length === 1 ? els[0] : undefined;
    if (els.length === 0 || (one !== undefined && host.isLine(one))) return null;
    const lift = LIFT / host.scale();
    if (one !== undefined) {
      const f = host.frameOf(one);
      const top = host.point(f, f.w / 2, 0);
      const centre = host.point(f, f.w / 2, f.h / 2);
      const length = Math.hypot(top.x - centre.x, top.y - centre.y) || 1;
      return {
        from: top,
        at: {
          x: top.x + ((top.x - centre.x) / length) * lift,
          y: top.y + ((top.y - centre.y) / length) * lift,
        },
      };
    }
    const box = unionOf(els);
    if (box === null) return null;
    const from = { x: (box.l + box.r) / 2, y: box.t };
    return { from, at: { x: from.x, y: from.y - lift } };
  };
  const near = (p: Point, at: Point, reach = 8) =>
    Math.abs(p.x - at.x) <= reach / host.scale() && Math.abs(p.y - at.y) <= reach / host.scale();
  const handleAt = (at: Point): string | null => {
    if (host.busy() || !together()) return null;
    const box = unionOf(loose());
    if (box === null) return null;
    return HANDLES.find((handle) => near(boxPoint(box, handle), at, 7)) ?? null;
  };
  const cursorOf = (handle: string) =>
    handle === "n" || handle === "s"
      ? "ns-resize"
      : handle === "e" || handle === "w"
        ? "ew-resize"
        : handle === "nw" || handle === "se"
          ? "nwse-resize"
          : "nesw-resize";

  /** The cursor over a turning or sizing handle, else null. */
  const hover = (at: Point): string | null => {
    if (gesture !== null) return null;
    const handle = knob();
    if (handle !== null && near(handle.at, at)) return "grab";
    const side = handleAt(at);
    return side === null ? null : cursorOf(side);
  };

  /** What each thing is now, groups' parts after their group, so each is placed after its holder. */
  const placedOf = (els: ReadonlyArray<Element>, deep: boolean): Array<Placed> => {
    const out: Array<Placed> = [];
    const add = (el: Element) => {
      if (host.isLine(el)) {
        out.push({
          el,
          ends: host.endsOf(el),
          left: 0,
          top: 0,
          w: 0,
          h: 0,
          centre: { x: 0, y: 0 },
          turn: 0,
          degrees: 0,
          tall: true,
        });
        return;
      }
      const computed = getComputedStyle(el);
      const f = host.frameOf(el);
      const kind = host.kindOf(el);
      const pinned = host.pin(el);
      const textual = kind === "text" || kind === "note" || kind === "table";
      const style = styleOf(el);
      out.push({
        el,
        ends: null,
        left: pinned.left,
        top: pinned.top,
        w: parseFloat(computed.width) || f.w,
        h: parseFloat(computed.height) || f.h,
        centre: host.point(f, f.w / 2, f.h / 2),
        turn: turnOf(el),
        degrees: degreesOf(f.m),
        tall: !(textual && style !== null && style.height === ""),
      });
      if (deep && isGroup(el)) {
        for (const child of Array.from(el.children)) if (!SKIP.test(child.tagName)) add(child);
      }
    };
    for (const el of els) add(el);
    return out;
  };
  /** Puts a thing's centre at `to`, whatever its turn and the point it turns about. */
  const centreAt = (item: Placed, to: Point) => {
    const style = styleOf(item.el);
    if (style === null) return;
    style.left = item.left + "px";
    style.top = item.top + "px";
    const now = centreOf(item.el);
    style.left = Math.round(item.left + to.x - now.x) + "px";
    style.top = Math.round(item.top + to.y - now.y) + "px";
  };
  /** Draws a line between two points on the slide, wherever its holder is. */
  const lineAt = (svg: SVGSVGElement, a: Point, b: Point) => {
    host.setLine(svg, a, b);
    const now = host.endsOf(svg).a;
    const dx = Math.round(a.x - now.x);
    const dy = Math.round(a.y - now.y);
    if (dx === 0 && dy === 0) return;
    svg.style.left = (parseFloat(svg.style.left) || 0) + dx + "px";
    svg.style.top = (parseFloat(svg.style.top) || 0) + dy + "px";
  };

  const snapLines = (exclude: ReadonlyArray<Element>) => {
    const W = host.width;
    const H = host.height;
    const extra = host.extraLines();
    const xs: Array<SlideSnapLine> = [
      ...[0, W / 2, W].map((at) => ({ at, lo: 0, hi: H })),
      ...extra.xs,
    ];
    const ys: Array<SlideSnapLine> = [
      ...[0, H / 2, H].map((at) => ({ at, lo: 0, hi: W })),
      ...extra.ys,
    ];
    for (const el of host.items()) {
      if (exclude.includes(el) || host.isHidden(el)) continue;
      const other = host.boxOf(el);
      for (const at of [other.l, (other.l + other.r) / 2, other.r]) {
        xs.push({ at, lo: other.t, hi: other.b });
      }
      for (const at of [other.t, (other.t + other.b) / 2, other.b]) {
        ys.push({ at, lo: other.l, hi: other.r });
      }
    }
    return { xs, ys };
  };
  const reach = () => Math.max(6, 4 / host.scale());

  /**
   * One thing resized by the frame's own handles: the size change after snapping its moving
   * edges, with the lines to show. Only for a thing that is not turned.
   */
  const snapSize = (
    el: Element,
    frame: Frame,
    handle: string,
    change: { dw: number; dh: number },
    options: { centred: boolean; ratio: number | null; tall: boolean },
  ) => {
    if (Math.abs(geometry.normal(degreesOf(frame.m))) > 0.5) return { ...change, marks: [] };
    const box = { l: frame.x, t: frame.y, r: frame.x + frame.w, b: frame.y + frame.h };
    const { xs, ys } = snapLines([el]);
    return geometry.snapResize(box, handle, change, options, xs, ys, reach());
  };

  const down = (event: PointerEvent): boolean => {
    const at = host.toSlide(event);
    const handle = knob();
    if (handle !== null && near(handle.at, at)) {
      const els = loose();
      const one = els.length === 1 ? els[0] : undefined;
      const centre =
        one !== undefined
          ? centreOf(one)
          : (() => {
              const box = unionOf(els);
              return box === null ? at : { x: (box.l + box.r) / 2, y: (box.t + box.b) / 2 };
            })();
      const items = placedOf(els, false);
      gesture = {
        kind: "turn",
        centre,
        start: geometry.angleOf(centre, at),
        base: one === undefined ? 0 : degreesOf(host.frameOf(one).m),
        single: one !== undefined,
        items,
        shown: 0,
        changed: false,
      };
      pointer = at;
      host.setCursor("grabbing");
      document.documentElement.setPointerCapture(event.pointerId);
      host.draw();
      return true;
    }
    const side = handleAt(at);
    if (side !== null) {
      const els = loose();
      const box = unionOf(els);
      if (box === null) return false;
      gesture = {
        kind: "scale",
        handle: side,
        start: at,
        box,
        items: placedOf(els, true),
        changed: false,
      };
      host.setCursor(cursorOf(side));
      document.documentElement.setPointerCapture(event.pointerId);
      return true;
    }
    return false;
  };

  const move = (event: PointerEvent): boolean => {
    if (gesture === null) return false;
    const at = host.toSlide(event);
    pointer = at;
    if (gesture.kind === "turn") {
      const g = gesture;
      let delta = geometry.angleOf(g.centre, at) - g.start;
      if (g.single) {
        if (event.shiftKey) delta = geometry.snapAngle(g.base + delta) - g.base;
      } else if (event.shiftKey) delta = geometry.snapAngle(delta);
      g.shown = geometry.normal(g.single ? g.base + delta : delta);
      g.changed = true;
      for (const item of g.items) {
        if (item.ends !== null && host.isLine(item.el)) {
          lineAt(
            item.el,
            geometry.rotateAbout(item.ends.a, g.centre, delta),
            geometry.rotateAbout(item.ends.b, g.centre, delta),
          );
          continue;
        }
        const style = styleOf(item.el);
        if (style === null) continue;
        const next = geometry.normal(item.turn + delta);
        style.setProperty("rotate", next === 0 ? "" : next + "deg");
        centreAt(item, geometry.rotateAbout(item.centre, g.centre, delta));
      }
      host.draw();
      return true;
    }
    const g = gesture;
    const w = g.box.r - g.box.l;
    const h = g.box.b - g.box.t;
    const centred = event.altKey;
    const ratio = event.shiftKey ? w / h || 1 : null;
    let change = geometry.sizeChange(
      g.handle,
      at.x - g.start.x,
      at.y - g.start.y,
      { w, h },
      centred,
      ratio,
    );
    marks = [];
    if (!(event.ctrlKey || event.metaKey)) {
      const { xs, ys } = snapLines(loose());
      const snapped = geometry.snapResize(
        g.box,
        g.handle,
        change,
        { centred, ratio, tall: true },
        xs,
        ys,
        reach(),
      );
      change = { dw: snapped.dw, dh: snapped.dh };
      marks = snapped.marks;
    }
    const to = geometry.resized(
      g.box,
      g.handle,
      Math.max(change.dw, 8 - w),
      Math.max(change.dh, 8 - h),
      centred,
    );
    const sx = (to.r - to.l) / (w || 1);
    const sy = (to.b - to.t) / (h || 1);
    g.changed = true;
    for (const item of g.items) {
      if (item.ends !== null && host.isLine(item.el)) {
        lineAt(
          item.el,
          geometry.mapPoint(item.ends.a, g.box, to),
          geometry.mapPoint(item.ends.b, g.box, to),
        );
        continue;
      }
      const style = styleOf(item.el);
      if (style === null) continue;
      const size = geometry.scaledSize(item.w, item.h, item.degrees, sx, sy);
      style.width = Math.max(1, Math.round(size.w)) + "px";
      if (item.tall) style.height = Math.max(1, Math.round(size.h)) + "px";
      centreAt(item, geometry.mapPoint(item.centre, g.box, to));
    }
    host.draw();
    return true;
  };

  const up = (): boolean => {
    if (gesture === null) return false;
    const done = gesture;
    gesture = null;
    marks = [];
    host.setCursor("default");
    if (done.changed) host.commit();
    else {
      host.report();
      host.draw();
    }
    return true;
  };

  /** The turning handle, the selection's sizing handles, and while dragging, the angle. */
  const draw = (layer: (css: string) => HTMLDivElement, px: number) => {
    const o = host.origin();
    const color = host.color();
    const dot = (at: Point, round: boolean, size = 8) => {
      const div = layer("background:#fff;border-radius:" + (round ? "50%" : 1.5 * px + "px"));
      div.style.left = o.x + at.x - (size * px) / 2 + "px";
      div.style.top = o.y + at.y - (size * px) / 2 + "px";
      div.style.width = size * px + "px";
      div.style.height = size * px + "px";
      div.style.border = px + "px solid " + color;
    };
    for (const mark of marks) {
      const line = layer("");
      line.style.background = color;
      if (mark.x !== undefined) {
        line.style.left = o.x + mark.x - px / 2 + "px";
        line.style.top = o.y + mark.from + "px";
        line.style.width = px + "px";
        line.style.height = mark.to - mark.from + "px";
      } else if (mark.y !== undefined) {
        line.style.left = o.x + mark.from + "px";
        line.style.top = o.y + mark.y - px / 2 + "px";
        line.style.width = mark.to - mark.from + "px";
        line.style.height = px + "px";
      }
    }
    if (gesture?.kind === "turn") {
      const label = layer(
        "white-space:nowrap;font-family:system-ui,sans-serif;font-weight:600;line-height:1.5",
      );
      label.textContent = gesture.shown + "°";
      label.style.left = o.x + pointer.x + 14 * px + "px";
      label.style.top = o.y + pointer.y + 14 * px + "px";
      label.style.fontSize = 11 * px + "px";
      label.style.padding = "0 " + 5 * px + "px";
      label.style.borderRadius = 4 * px + "px";
      label.style.background = color;
      label.style.color = host.ink();
      return;
    }
    if (gesture?.kind === "scale") return;
    const handle = knob();
    if (handle === null) return;
    if (loose().length > 1) {
      const box = unionOf(loose());
      if (box !== null) for (const side of HANDLES) dot(boxPoint(box, side), false);
    }
    const stem = layer("");
    const length = Math.hypot(handle.at.x - handle.from.x, handle.at.y - handle.from.y);
    stem.style.left = o.x + handle.from.x + "px";
    stem.style.top = o.y + handle.from.y - px / 2 + "px";
    stem.style.width = length + "px";
    stem.style.height = px + "px";
    stem.style.background = color;
    stem.style.transformOrigin = "0 50%";
    stem.style.transform =
      "rotate(" + Math.atan2(handle.at.y - handle.from.y, handle.at.x - handle.from.x) + "rad)";
    dot(handle.at, true, 10);
  };

  return {
    hover,
    down,
    move,
    up,
    draw,
    snapSize,
    snapLines,
    busy: () => gesture !== null,
  };
}
