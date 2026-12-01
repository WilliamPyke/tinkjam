/** A box on the slide by its edges, in slide pixels. */
export interface SlideBox {
  readonly l: number;
  readonly t: number;
  readonly r: number;
  readonly b: number;
}

export interface SlidePoint {
  readonly x: number;
  readonly y: number;
}

/** A line things snap to: at `at` on one axis, drawn from `lo` to `hi` on the other. */
export interface SlideSnapLine {
  readonly at: number;
  readonly lo: number;
  readonly hi: number;
}

/** A snapping line to draw: upright at `x`, or across at `y`, from `from` to `to`. */
export interface SlideGuideMark {
  readonly x?: number;
  readonly y?: number;
  readonly from: number;
  readonly to: number;
}

/**
 * Turning and sizing by hand: angles, a box resized from one of its handles, snapping its moving
 * edges, and fitting what was in one box into another. Stringified into the slide editor's frame,
 * so it uses nothing outside itself.
 */
export function slideGeometryKit() {
  const TURN_STEP = 15;

  /** `p` turned `degrees` clockwise (on screen) about `c`. */
  const rotateAbout = (p: SlidePoint, c: SlidePoint, degrees: number): SlidePoint => {
    const turn = (degrees * Math.PI) / 180;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
  };

  /** An angle as -180 (left out) to 180, to a tenth of a degree. */
  const normal = (degrees: number) => {
    let value = ((degrees % 360) + 360) % 360;
    if (value > 180) value -= 360;
    return Math.round(value * 10) / 10 || 0;
  };

  /** The nearest step of 15 degrees. */
  const snapAngle = (degrees: number, step = TURN_STEP) => Math.round(degrees / step) * step;

  /** The angle in degrees from `c` to `p`, clockwise from pointing right. */
  const angleOf = (c: SlidePoint, p: SlidePoint) =>
    (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;

  /**
   * How much a box's width and height change when `handle` is dragged by `dx`, `dy` in the box's
   * own directions. From the centre (`centred`) each side moves, so it changes twice as much.
   * With `ratio` (width over height) on a corner, the box keeps its shape.
   */
  const sizeChange = (
    handle: string,
    dx: number,
    dy: number,
    size: { readonly w: number; readonly h: number },
    centred: boolean,
    ratio: number | null,
  ) => {
    const grow = centred ? 2 : 1;
    let dw = (handle.includes("e") ? dx : handle.includes("w") ? -dx : 0) * grow;
    let dh = (handle.includes("s") ? dy : handle.includes("n") ? -dy : 0) * grow;
    if (ratio !== null && handle.length === 2) {
      if (Math.abs(dw) >= Math.abs(dh * ratio)) dh = (size.w + dw) / ratio - size.h;
      else dw = (size.h + dh) * ratio - size.w;
    }
    return { dw, dh };
  };

  /** The box with its size changed from `handle`, the opposite side (or the centre) staying put. */
  const resized = (box: SlideBox, handle: string, dw: number, dh: number, centred: boolean) => {
    const w = box.r - box.l;
    const h = box.b - box.t;
    const nw = Math.max(1, w + dw);
    const nh = Math.max(1, h + dh);
    const cx = (box.l + box.r) / 2;
    const cy = (box.t + box.b) / 2;
    const l = centred
      ? cx - nw / 2
      : handle.includes("w")
        ? box.r - nw
        : handle.includes("e")
          ? box.l
          : cx - nw / 2;
    const t = centred
      ? cy - nh / 2
      : handle.includes("n")
        ? box.b - nh
        : handle.includes("s")
          ? box.t
          : cy - nh / 2;
    return { l, t, r: l + nw, b: t + nh };
  };

  /**
   * Snaps the edges a resize moves to the nearest line within `reach`, giving back the size
   * change after snapping and the lines to show. `tall` is false for a box whose height follows
   * its text, which only gets wider.
   */
  const snapResize = (
    box: SlideBox,
    handle: string,
    change: { readonly dw: number; readonly dh: number },
    options: { readonly centred: boolean; readonly ratio: number | null; readonly tall: boolean },
    xs: ReadonlyArray<SlideSnapLine>,
    ys: ReadonlyArray<SlideSnapLine>,
    reach: number,
  ) => {
    const { centred, ratio, tall } = options;
    const w = box.r - box.l;
    const h = box.b - box.t;
    let { dw, dh } = change;
    const nearest = (values: ReadonlyArray<{ value: number; sign: number }>, lines: typeof xs) => {
      let best: { diff: number; sign: number; line: SlideSnapLine } | null = null;
      for (const { value, sign } of values) {
        for (const line of lines) {
          const diff = line.at - value;
          if (Math.abs(diff) <= reach && (best === null || Math.abs(diff) < Math.abs(best.diff))) {
            best = { diff, sign, line };
          }
        }
      }
      return best;
    };
    const moving = (
      lo: string,
      hi: string,
      size: number,
      d: number,
      start: number,
      end: number,
    ) => {
      const out: Array<{ value: number; sign: number }> = [];
      if (centred && (handle.includes(lo) || handle.includes(hi))) {
        out.push({ value: start - d / 2, sign: -2 }, { value: end + d / 2, sign: 2 });
      } else if (handle.includes(hi)) out.push({ value: start + size + d, sign: 1 });
      else if (handle.includes(lo)) out.push({ value: end - size - d, sign: -1 });
      return out;
    };
    const x = nearest(moving("w", "e", w, dw, box.l, box.r), xs);
    const y = tall ? nearest(moving("n", "s", h, dh, box.t, box.b), ys) : null;
    const corner = ratio !== null && handle.length === 2;
    if (corner) {
      // One axis snaps; the other follows the shape.
      const useX = x !== null && (y === null || Math.abs(x.diff) <= Math.abs(y.diff));
      if (useX && x !== null) {
        dw += x.diff * x.sign;
        dh = (w + dw) / ratio - h;
      } else if (y !== null) {
        dh += y.diff * y.sign;
        dw = (h + dh) * ratio - w;
      }
    } else {
      if (x !== null) dw += x.diff * x.sign;
      if (y !== null) dh += y.diff * y.sign;
    }
    const after = resized(box, handle, dw, dh, centred);
    const marks: Array<SlideGuideMark> = [];
    const onEdge = (value: number, edges: ReadonlyArray<number>) =>
      edges.some((edge) => Math.abs(edge - value) < 0.5);
    if (x !== null && onEdge(x.line.at, [after.l, after.r])) {
      marks.push({
        x: x.line.at,
        from: Math.min(x.line.lo, after.t),
        to: Math.max(x.line.hi, after.b),
      });
    }
    if (y !== null && onEdge(y.line.at, [after.t, after.b])) {
      marks.push({
        y: y.line.at,
        from: Math.min(y.line.lo, after.l),
        to: Math.max(y.line.hi, after.r),
      });
    }
    return { dw, dh, marks };
  };

  /** Where a point in box `from` goes when `from` is stretched to `to`. */
  const mapPoint = (p: SlidePoint, from: SlideBox, to: SlideBox): SlidePoint => {
    const sx = (to.r - to.l) / (from.r - from.l || 1);
    const sy = (to.b - to.t) / (from.b - from.t || 1);
    return { x: to.l + (p.x - from.l) * sx, y: to.t + (p.y - from.t) * sy };
  };

  /**
   * The new width and height of a thing turned `degrees` inside a box stretched by `sx` and `sy`:
   * each of its sides grows by as much as the stretch along that side.
   */
  const scaledSize = (w: number, h: number, degrees: number, sx: number, sy: number) => {
    const turn = (degrees * Math.PI) / 180;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return {
      w: w * Math.hypot(sx * cos, sy * sin),
      h: h * Math.hypot(sx * sin, sy * cos),
    };
  };

  return {
    TURN_STEP,
    rotateAbout,
    normal,
    snapAngle,
    angleOf,
    sizeChange,
    resized,
    snapResize,
    mapPoint,
    scaledSize,
  };
}

export type SlideGeometryKit = ReturnType<typeof slideGeometryKit>;
