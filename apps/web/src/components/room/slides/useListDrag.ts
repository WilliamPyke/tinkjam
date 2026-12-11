import type { PointerEvent as ReactPointerEvent } from "react";
import { useState } from "react";

export interface ListDrag {
  readonly from: number;
  /** Between rows: the row it would go before (the count for the end). Into rows: the row under it, or -1. */
  readonly at: number;
}

const THRESHOLD = 4;

/**
 * Reorders a vertical list by dragging with the pointer, so it works with a mouse, a pen or a
 * finger alike. Rows carry `data-drag-row={name}` inside an element with `data-drag-list`; a row
 * calls `begin` from its `onPointerDown`. A drag that moved swallows the click that follows it.
 */
export function useListDrag(
  name: string,
  mode: "between" | "into",
  onDrop: (from: number, at: number) => void,
) {
  const [drag, setDrag] = useState<ListDrag | null>(null);
  const begin = (event: ReactPointerEvent<HTMLElement>, from: number) => {
    if (event.button !== 0) return;
    const list = event.currentTarget.closest("[data-drag-list]");
    if (!(list instanceof HTMLElement)) return;
    const start = { x: event.clientX, y: event.clientY };
    let moving = false;
    let at = from;
    const style = getComputedStyle(list);
    const across = style.display.endsWith("flex") && style.flexDirection.startsWith("row");
    // A grid reads in rows: before the first row below, or the first one to the right in its row.
    const grid = style.display.endsWith("grid");
    const place = (x: number, y: number) => {
      const rows = Array.from(list.querySelectorAll<HTMLElement>(`[data-drag-row="${name}"]`));
      if (mode === "into") {
        return rows.findIndex((row) => {
          const rect = row.getBoundingClientRect();
          return y >= rect.top && y < rect.bottom;
        });
      }
      const index = rows.findIndex((row) => {
        const rect = row.getBoundingClientRect();
        if (grid) return y < rect.top || (y < rect.bottom && x < rect.left + rect.width / 2);
        return across ? x < rect.left + rect.width / 2 : y < rect.top + rect.height / 2;
      });
      return index < 0 ? rows.length : index;
    };
    const move = (moved: PointerEvent) => {
      if (!moving && Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < THRESHOLD) {
        return;
      }
      if (!moving) {
        window.getSelection()?.removeAllRanges();
        document.documentElement.style.userSelect = "none";
      }
      moving = true;
      moved.preventDefault();
      at = place(moved.clientX, moved.clientY);
      setDrag({ from, at });
    };
    const stop = (ended: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDrag(null);
      if (!moving) return;
      document.documentElement.style.removeProperty("user-select");
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      if (ended.type === "pointerup") onDrop(from, at);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  return { drag, begin };
}
