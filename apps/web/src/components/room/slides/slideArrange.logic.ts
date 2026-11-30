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
