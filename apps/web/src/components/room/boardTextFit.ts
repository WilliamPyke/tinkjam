import { useEffect, useLayoutEffect, useRef } from "react";

import { observeResize } from "~/lib/observeResize";

/**
 * The sizes a note's words step down through to fit its card, largest first: the note's own
 * (from its class), down to the smallest text the app shows. Past that the words scroll.
 */
const NOTE_TEXT_SIZES = ["", "0.875rem", "0.8125rem", "0.75rem", "0.6875rem"] as const;
/** Zoomed out, the words first try to be this large, so short notes read from afar. */
const FAR_TEXT_SIZES = {
  20: ["20px", "18px", ...NOTE_TEXT_SIZES],
  26: ["26px", "22px", "20px", "18px", ...NOTE_TEXT_SIZES],
} as const;
type FarText = keyof typeof FAR_TEXT_SIZES | null;

/**
 * Finds the first of `count` (at least one) sizes, largest first, that fits, or the last when none
 * does. It yields each size to try and is told whether that one fits: the first, then the last,
 * then halves of what is between, as a smaller size never fits worse than a larger one.
 */
export function* firstFittingSize(
  count: number,
): Generator<number, { readonly index: number; readonly fits: boolean }, boolean> {
  if (yield 0) return { index: 0, fits: true };
  const last = count - 1;
  if (last === 0 || !(yield last)) return { index: last, fits: false };
  let low = 1;
  let high = last;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (yield middle) high = middle;
    else low = middle + 1;
  }
  return { index: low, fits: true };
}

const overflows = (field: HTMLTextAreaElement) => field.scrollHeight > field.clientHeight + 1;

// The fade says there is more below until the words are scrolled to their end.
const markMore = (field: HTMLTextAreaElement, more: boolean) =>
  field.toggleAttribute(
    "data-text-more",
    more && field.scrollTop + field.clientHeight < field.scrollHeight - 1,
  );

const setSize = (field: HTMLTextAreaElement, size: string) => {
  if (field.style.fontSize !== size) field.style.fontSize = size;
};

const waiting = new Map<HTMLTextAreaElement, FarText>();

/** Fits the field with every other one that asks in the same moment, before the browser paints. */
function fitText(field: HTMLTextAreaElement, far: FarText): void {
  if (waiting.size === 0) queueMicrotask(fitWaiting);
  waiting.set(field, far);
}

/**
 * Sets the largest size at which each field's words fit its box. All fields try a size, then all
 * are read: reading each after its own change would lay the board out once per field and size.
 */
function fitWaiting(): void {
  // One not drawn yet, or folded away, has nothing to fit to.
  const fields = [...waiting].filter(([field]) => field.clientHeight > 0);
  waiting.clear();
  const found: Array<{ readonly field: HTMLTextAreaElement; readonly fits: boolean }> = [];
  let trying = fields.map(([field, far]) => {
    const sizes: ReadonlyArray<string> = far === null ? NOTE_TEXT_SIZES : FAR_TEXT_SIZES[far];
    const search = firstFittingSize(sizes.length);
    return { field, sizes, search, step: search.next() };
  });
  while (trying.length > 0) {
    for (const { field, sizes, step } of trying) {
      const index = typeof step.value === "number" ? step.value : step.value.index;
      setSize(field, sizes[index] ?? "");
    }
    const searching = trying.filter(({ field, step }) => {
      if (step.done === true) found.push({ field, fits: step.value.fits });
      return step.done !== true;
    });
    const fits = searching.map(({ field }) => !overflows(field));
    trying = searching.map((one, at) => ({ ...one, step: one.search.next(fits[at] === true) }));
  }
  for (const { field, fits } of found) markMore(field, !fits);
}

/**
 * A note's text field whose words shrink to fit its card, as a sticky note's do, down to the
 * smallest size the app shows; past that they scroll, faded at the bottom while there is more.
 * It measures only when the words or the field's box change.
 */
export function useBoardTextFit(text: string, enabled: boolean, far: FarText) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures how the browser wrapped the words just rendered, before they paint
  useLayoutEffect(() => {
    const field = ref.current;
    if (field === null) return;
    if (enabled) fitText(field, far);
    else {
      waiting.delete(field);
      field.style.fontSize = "";
      markMore(field, false);
    }
  }, [
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- new words wrap anew in the same box, so they are measured again.
    text,
    enabled,
    far,
  ]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a resize or a font loading changes how the words wrap with no React event
  useEffect(() => {
    const field = ref.current;
    if (!enabled || field === null) return;
    const fit = () => fitText(field, far);
    const stopObserving = observeResize(field, fit);
    // A font that loads after the first look wraps the words anew.
    document.fonts.addEventListener("loadingdone", fit);
    const scrolled = () => markMore(field, overflows(field));
    field.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      stopObserving();
      document.fonts.removeEventListener("loadingdone", fit);
      field.removeEventListener("scroll", scrolled);
    };
  }, [enabled, far]);
  return ref;
}
