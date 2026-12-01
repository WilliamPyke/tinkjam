interface SlideArrangeBox {
  readonly l: number;
  readonly t: number;
  readonly r: number;
  readonly b: number;
}

/**
 * How far to move each box to line it up against `bounds` (or all the boxes), or to space three or
 * more evenly between the outer two (`distribute-x`, `distribute-y`). Null when there is nothing
 * to do. Stringified into the slide editor's frame, so it uses nothing outside itself.
 */
export function slideArranged(
  boxes: ReadonlyArray<SlideArrangeBox>,
  how: string,
  bounds: SlideArrangeBox | null,
): Array<{ dx: number; dy: number }> | null {
  if (boxes.length === 0) return null;
  if (how === "distribute-x" || how === "distribute-y") {
    if (boxes.length < 3) return null;
    const horizontal = how === "distribute-x";
    const start = (box: SlideArrangeBox) => (horizontal ? box.l : box.t);
    const size = (box: SlideArrangeBox) => (horizontal ? box.r - box.l : box.b - box.t);
    const order = boxes
      .map((box, index) => ({ box, index }))
      .sort((a, b) => start(a.box) - start(b.box));
    const first = order[0];
    const last = order[order.length - 1];
    if (first === undefined || last === undefined) return null;
    const span = start(last.box) + size(last.box) - start(first.box);
    const gap = (span - order.reduce((sum, one) => sum + size(one.box), 0)) / (order.length - 1);
    const moves = boxes.map(() => ({ dx: 0, dy: 0 }));
    let at = start(first.box);
    for (const one of order) {
      const move = Math.round(at - start(one.box));
      moves[one.index] = horizontal ? { dx: move, dy: 0 } : { dx: 0, dy: move };
      at += size(one.box) + gap;
    }
    return moves;
  }
  const area = bounds ?? {
    l: Math.min(...boxes.map((box) => box.l)),
    t: Math.min(...boxes.map((box) => box.t)),
    r: Math.max(...boxes.map((box) => box.r)),
    b: Math.max(...boxes.map((box) => box.b)),
  };
  const across = (box: SlideArrangeBox): number | null => {
    if (how === "left") return area.l - box.l;
    if (how === "right") return area.r - box.r;
    if (how === "center") return (area.l + area.r) / 2 - (box.l + box.r) / 2;
    return null;
  };
  const down = (box: SlideArrangeBox): number | null => {
    if (how === "top") return area.t - box.t;
    if (how === "bottom") return area.b - box.b;
    if (how === "middle") return (area.t + area.b) / 2 - (box.t + box.b) / 2;
    return null;
  };
  if (across(boxes[0] ?? area) === null && down(boxes[0] ?? area) === null) return null;
  return boxes.map((box) => ({
    dx: Math.round(across(box) ?? 0),
    dy: Math.round(down(box) ?? 0),
  }));
}

/**
 * Where a new `w` by `h` box goes: the middle of the largest area clear of `boxes` that holds it,
 * else shrunk (to `smallest` of its size at least, same shape) into the clear area that takes it
 * largest; null when none does. Boxes over nearly all the slide are its background. Stringified.
 */
export function slideFreeSpot(
  boxes: ReadonlyArray<SlideArrangeBox>,
  size: { readonly w: number; readonly h: number },
  slide: { readonly width: number; readonly height: number },
  smallest = 1,
): { x: number; y: number; w: number; h: number } | null {
  const edge = 64;
  const gap = 32;
  const least = Math.min(1, smallest);
  const solid = boxes
    .filter((box) => !(box.r - box.l >= slide.width * 0.9 && box.b - box.t >= slide.height * 0.9))
    .map((box) => ({ l: box.l - gap, t: box.t - gap, r: box.r + gap, b: box.b + gap }));
  const lefts = [edge, ...solid.map((box) => box.r)].filter((x) => x >= edge);
  const rights = [slide.width - edge, ...solid.map((box) => box.l)].filter(
    (x) => x <= slide.width - edge,
  );
  let best: { l: number; t: number; r: number; b: number; area: number; scale: number } | null =
    null;
  for (const l of lefts) {
    for (const r of rights) {
      if (r - l < size.w * least) continue;
      const across = solid.filter((box) => box.l < r && box.r > l).toSorted((a, b) => a.t - b.t);
      let top = edge;
      const stops = [...across, { l, r, t: slide.height - edge, b: slide.height - edge }];
      for (const box of stops) {
        const bottom = Math.min(box.t, slide.height - edge);
        const area = (r - l) * (bottom - top);
        const scale = Math.min(1, (r - l) / size.w, (bottom - top) / size.h);
        if (
          scale >= least &&
          (best === null || scale > best.scale || (scale === best.scale && area > best.area))
        ) {
          best = { l, t: top, r, b: bottom, area, scale };
        }
        top = Math.max(top, box.b);
      }
    }
  }
  if (best === null) return null;
  const w = Math.floor(size.w * best.scale);
  const h = Math.floor(size.h * best.scale);
  return {
    x: Math.round(best.l + (best.r - best.l - w) / 2),
    y: Math.round(best.t + (best.b - best.t - h) / 2),
    w,
    h,
  };
}
