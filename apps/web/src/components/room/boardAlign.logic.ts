import type { BoardRect } from "./roomBoard.logic";

/** Lining the selection up along one edge or middle, as FigJam's Align does. */
type BoardAlignment = "left" | "centre" | "right" | "top" | "middle" | "bottom";
/** Spacing the selection out with even gaps between them, across or down. */
type BoardDistribution = "across" | "down";
export type BoardArrangement = BoardAlignment | BoardDistribution;

/** How far each item moves, in board pixels; items already in place are left out. */
interface BoardShift {
  readonly ref: string;
  readonly dx: number;
  readonly dy: number;
}

/** Distributing needs a first and a last that stay put, and something between them. */
export const BOARD_DISTRIBUTE_MIN = 3;

/**
 * Where each item goes to line up, or to space out evenly between the first and last, within the
 * box they take together. Whole pixels, as the room keeps them.
 */
export function boardArrange(
  items: ReadonlyArray<{ readonly ref: string; readonly rect: BoardRect }>,
  how: BoardArrangement,
): Array<BoardShift> {
  if (items.length < (how === "across" || how === "down" ? BOARD_DISTRIBUTE_MIN : 2)) return [];
  const left = Math.min(...items.map(({ rect }) => rect.x));
  const top = Math.min(...items.map(({ rect }) => rect.y));
  const right = Math.max(...items.map(({ rect }) => rect.x + rect.width));
  const bottom = Math.max(...items.map(({ rect }) => rect.y + rect.height));
  const to = (ref: string, rect: BoardRect, x: number, y: number): Array<BoardShift> => {
    const dx = Math.round(x - rect.x);
    const dy = Math.round(y - rect.y);
    return dx === 0 && dy === 0 ? [] : [{ ref, dx, dy }];
  };
  if (how === "across" || how === "down") {
    const across = how === "across";
    const start = (rect: BoardRect) => (across ? rect.x : rect.y);
    const length = (rect: BoardRect) => (across ? rect.width : rect.height);
    // By where each starts, then by its middle, so two starting together keep a steady order.
    const order = items.toSorted(
      (a, b) =>
        start(a.rect) - start(b.rect) ||
        start(a.rect) + length(a.rect) / 2 - (start(b.rect) + length(b.rect) / 2),
    );
    const first = order[0];
    const last = order.at(-1);
    if (first === undefined || last === undefined) return [];
    const from = start(first.rect);
    const end = start(last.rect) + length(last.rect);
    const gap =
      (end - from - order.reduce((sum, { rect }) => sum + length(rect), 0)) / (order.length - 1);
    let at = from;
    return order.flatMap(({ ref, rect }) => {
      const place = at;
      at += length(rect) + gap;
      return across ? to(ref, rect, place, rect.y) : to(ref, rect, rect.x, place);
    });
  }
  return items.flatMap(({ ref, rect }) => {
    switch (how) {
      case "left":
        return to(ref, rect, left, rect.y);
      case "centre":
        return to(ref, rect, (left + right) / 2 - rect.width / 2, rect.y);
      case "right":
        return to(ref, rect, right - rect.width, rect.y);
      case "top":
        return to(ref, rect, rect.x, top);
      case "middle":
        return to(ref, rect, rect.x, (top + bottom) / 2 - rect.height / 2);
      case "bottom":
        return to(ref, rect, rect.x, bottom - rect.height);
    }
  });
}

/**
 * FigJam's Alt keys for each, by the key's place (Option types a character on a Mac). Align left
 * (Alt+A) and vertical middles (Alt+V) have none: the board gives those keys to Ask and Vote.
 */
export const BOARD_ARRANGE_KEYS: ReadonlyArray<{
  readonly how: BoardArrangement;
  readonly letter: string;
  readonly shift: boolean;
}> = [
  { how: "right", letter: "D", shift: false },
  { how: "top", letter: "W", shift: false },
  { how: "bottom", letter: "S", shift: false },
  { how: "centre", letter: "H", shift: false },
  { how: "across", letter: "H", shift: true },
  { how: "down", letter: "V", shift: true },
];

/** The arrangement an Alt key asks for, or null. */
export function boardArrangeKey(event: {
  readonly code: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}): BoardArrangement | null {
  if (!event.altKey || event.ctrlKey || event.metaKey) return null;
  return (
    BOARD_ARRANGE_KEYS.find(
      (key) => event.code === `Key${key.letter}` && event.shiftKey === key.shift,
    )?.how ?? null
  );
}
