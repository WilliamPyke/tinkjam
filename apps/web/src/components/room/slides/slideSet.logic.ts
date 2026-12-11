/** Slides picked in the rail or the slide sorter, and the one a Shift-click counts from. */
export interface SlideSet {
  readonly ids: ReadonlyArray<string>;
  readonly anchor: string | null;
}

export const NO_SLIDE_SET: SlideSet = { ids: [], anchor: null };

/**
 * The set after a click on `id`: `one` picks only it, `toggle` (Ctrl or Cmd) adds or takes it
 * away, and `range` (Shift) picks every slide from the anchor to it.
 */
export function slideSetClicked(
  order: ReadonlyArray<string>,
  set: SlideSet,
  id: string,
  how: "one" | "toggle" | "range",
): SlideSet {
  if (how === "one") return { ids: [id], anchor: id };
  if (how === "toggle") {
    const ids = set.ids.includes(id) ? set.ids.filter((one) => one !== id) : [...set.ids, id];
    return { ids, anchor: id };
  }
  const anchor = set.anchor ?? set.ids[0] ?? id;
  const from = order.indexOf(anchor);
  const to = order.indexOf(id);
  if (from === -1 || to === -1) return { ids: [id], anchor: id };
  return { ids: order.slice(Math.min(from, to), Math.max(from, to) + 1), anchor };
}

/** The slides picked that are still in the deck, in its order; the open one when none are. */
export function slideSetIn(
  order: ReadonlyArray<string>,
  set: SlideSet,
  openId: string,
): ReadonlyArray<string> {
  const picked = new Set(set.ids);
  const ids = order.filter((id) => picked.has(id));
  if (ids.length > 0) return ids;
  return order.includes(openId) ? [openId] : [];
}

/**
 * The deck's order once `moving` is dragged to `at`, the place between slides counted in the
 * order before the drag (0 before the first, the count after the last). The moved slides go
 * together, in the order they had.
 */
export function slideOrderMoved(
  order: ReadonlyArray<string>,
  moving: ReadonlyArray<string>,
  at: number,
): Array<string> {
  const picked = new Set(moving);
  const rest = order.filter((id) => !picked.has(id));
  const block = order.filter((id) => picked.has(id));
  const before = order.slice(0, Math.max(0, at)).filter((id) => !picked.has(id)).length;
  rest.splice(before, 0, ...block);
  return rest;
}

/** What to say after a paste of `wanted` slides placed only `pasted` of them. */
export function slidePasteSaid(wanted: number, pasted: number, why: string | null): string | null {
  if (pasted === wanted) return null;
  const left = wanted - pasted;
  const slides = (count: number) => `${count} ${count === 1 ? "slide" : "slides"}`;
  const reason = why === null ? "" : ` ${why}`;
  return pasted === 0
    ? `Could not paste ${slides(wanted)}.${reason}`
    : `Pasted ${slides(pasted)}. ${slides(left)} did not fit.${reason}`;
}
