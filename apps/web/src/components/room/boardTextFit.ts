import { useEffect, useLayoutEffect, useRef } from "react";

import { observeResize } from "~/lib/observeResize";

/**
 * The sizes a note's words step down through to fit its card, largest first: the note's own
 * (from its class), down to the smallest text the app shows. Past that the words scroll.
 */
const NOTE_TEXT_SIZES = ["", "0.875rem", "0.8125rem", "0.75rem", "0.6875rem"] as const;

/**
 * The first of `count` (at least one) sizes, largest first, at which `fits` holds, or the last
 * when none does.
 * It looks at the first, then the last, then halves what is between: a smaller size never fits
 * worse than a larger one.
 */
export function firstFittingSize(
  count: number,
  fits: (index: number) => boolean,
): { readonly index: number; readonly fits: boolean } {
  if (fits(0)) return { index: 0, fits: true };
  const last = count - 1;
  if (last === 0 || !fits(last)) return { index: last, fits: false };
  let low = 1;
  let high = last;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle)) high = middle;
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

/** Sets the largest size at which the field's words fit its box, reading first and writing least. */
function fitText(field: HTMLTextAreaElement): void {
  // Not drawn yet, or folded away: nothing to fit to.
  if (field.clientHeight === 0) return;
  if (field.style.fontSize === "" && !overflows(field)) {
    markMore(field, false);
    return;
  }
  const sizeAt = (index: number) => {
    const size = NOTE_TEXT_SIZES[index] ?? "";
    if (field.style.fontSize !== size) field.style.fontSize = size;
  };
  const fit = firstFittingSize(NOTE_TEXT_SIZES.length, (index) => {
    sizeAt(index);
    return !overflows(field);
  });
  sizeAt(fit.index);
  markMore(field, !fit.fits);
}

/**
 * A note's text field whose words shrink to fit its card, as a sticky note's do, down to the
 * smallest size the app shows; past that they scroll, faded at the bottom while there is more.
 * It measures only when the words or the field's box change.
 */
export function useBoardTextFit(text: string, enabled: boolean) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures how the browser wrapped the words just rendered, before they paint
  useLayoutEffect(() => {
    const field = ref.current;
    if (field === null) return;
    if (enabled) fitText(field);
    else {
      field.style.fontSize = "";
      markMore(field, false);
    }
  }, [
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- new words wrap anew in the same box, so they are measured again.
    text,
    enabled,
  ]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a resize or a font loading changes how the words wrap with no React event
  useEffect(() => {
    const field = ref.current;
    if (!enabled || field === null) return;
    const fit = () => fitText(field);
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
  }, [enabled]);
  return ref;
}
