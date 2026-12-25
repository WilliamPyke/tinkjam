import type { KeyboardEvent } from "react";
import { useRef, useState } from "react";

import type { SlideRailSet } from "./SlideRail";
import {
  NO_SLIDE_SET,
  type SlideSet,
  slideOrderMoved,
  slidePasteSaid,
  slideSetClicked,
  slideSetIn,
} from "./slideSet.logic";
import { slidePageRenewed } from "./slidePoll.logic";
import { slideSkipped } from "./slidePresent.logic";
import { slideFurnished, slideWithLook } from "./slideFurniture.logic";
import { slideDeckTheme, slideThemeApplies } from "./slideTheme.logic";

/** What adding several slides at once did: the new slides, and why the rest did not fit. */
export interface SlidesAdded {
  readonly added: ReadonlyArray<string>;
  readonly why: string | null;
}

/**
 * A slide pasted into a deck: one that follows a theme takes the deck's theme and what it puts
 * on every slide; a slide made by hand stays as it is.
 */
function slidePastedInto(page: string, deckPages: ReadonlyArray<string>): string {
  if (!slideThemeApplies(page)) return page;
  const theme = slideDeckTheme(deckPages);
  const themed = theme === undefined ? page : slideWithLook(page, { theme });
  return slideFurnished(typeof themed === "string" ? themed : page, deckPages);
}

/**
 * The slides picked in the rail and the slide sorter, and what is done to them together. Every
 * change is an ordinary board change, so it merges with what others do to the deck meanwhile.
 */
export function useSlideSet({
  slides,
  openId,
  pageOf,
  open,
  onArrange,
  onAddSlides,
  duplicateOne,
  remove,
  skip,
  notify,
  adding,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly removable: boolean }>;
  readonly openId: string;
  /** A slide's page as it is now, the open one with its unsaved changes. */
  readonly pageOf: (slideId: string) => string;
  readonly open: (slideId: string) => void;
  readonly onArrange: ((order: ReadonlyArray<string>) => void) | undefined;
  readonly onAddSlides:
    | ((afterSlideId: string, pages: ReadonlyArray<string>) => SlidesAdded)
    | undefined;
  readonly duplicateOne: (slideId: string) => void;
  /** Deletes slides, asking first for more than one. */
  readonly remove: (slideIds: ReadonlyArray<string>) => void;
  readonly skip: (slideIds: ReadonlyArray<string>, skip: boolean) => void;
  readonly notify: (text: string) => void;
  /** Says slides are on their way, so the first to arrive opens. */
  readonly adding: () => void;
}) {
  // The set, and the slide open when it was picked: opening another by other means starts afresh.
  const [state, setState] = useState<{ readonly set: SlideSet; readonly open: string }>({
    set: NO_SLIDE_SET,
    open: openId,
  });
  const [sorting, setSorting] = useState(false);
  const pasteTimerRef = useRef(0);
  const order = slides.map((slide) => slide.id);
  const picked = state.open === openId ? slideSetIn(order, state.set, openId) : [openId];
  const targets = (slideId: string) =>
    picked.length > 1 && picked.includes(slideId) ? picked : [slideId];
  const pickOnly = (ids: ReadonlyArray<string>, opening: string) =>
    setState({ set: { ids, anchor: ids[0] ?? null }, open: opening });

  const addPages = (after: string, pages: ReadonlyArray<string>) => {
    if (onAddSlides === undefined || pages.length === 0) return;
    const result = onAddSlides(after, pages);
    if (result.added.length > 0) adding();
    const first = result.added[0];
    if (first !== undefined) pickOnly(result.added, first);
    const said = slidePasteSaid(pages.length, result.added.length, result.why);
    if (said !== null) notify(said);
  };
  const duplicate = (ids: ReadonlyArray<string>) => {
    const one = ids[0];
    const last = ids.at(-1);
    if (one === undefined || last === undefined) return;
    if (ids.length === 1 || onAddSlides === undefined) duplicateOne(one);
    else
      addPages(
        last,
        ids.map((id) => slidePageRenewed(pageOf(id))),
      );
  };
  const skipSet = (ids: ReadonlyArray<string>) =>
    skip(ids, !ids.every((id) => slideSkipped(pageOf(id))));
  const drop = (at: number) => {
    const next = slideOrderMoved(order, picked, at);
    if (onArrange !== undefined) onArrange(next);
  };

  /** The rail's and sorter's actions; copying and pasting are the editor's. */
  const rail: Omit<SlideRailSet, "onCopy" | "onCut" | "onPaste"> = {
    picked,
    onPick: (slideId, how) => {
      // Nothing picked yet: the open slide is, and a Shift-click counts from it.
      const now =
        state.open === openId && state.set.ids.length > 0
          ? state.set
          : { ids: [openId], anchor: openId };
      const next = slideSetClicked(order, now, slideId, how);
      if (how === "one") {
        setState({ set: next, open: slideId });
        open(slideId);
      } else setState({ set: next, open: openId });
    },
    onDrop: drop,
    onSkip: (slideId) => skipSet(targets(slideId)),
    onSorter: () => setSorting(true),
  };

  return {
    rail,
    picked,
    /** The slide, or every slide picked when it is one of them. */
    targets,
    /** The pages of these slides, to copy. */
    pagesOf: (ids: ReadonlyArray<string>) => ids.map(pageOf),
    /** Deletes those of these slides this person may, as a cut does. */
    removeOwn: (ids: ReadonlyArray<string>) =>
      remove(ids.filter((id) => slides.find((slide) => slide.id === id)?.removable)),
    /** Duplicates the slide, or every slide picked when it is one of them. */
    duplicate: (slideId: string) => duplicate(targets(slideId)),
    /** Deletes the slide, or every slide picked when it is one of them. */
    remove: (slideId: string) => remove(targets(slideId)),
    /** Picks these slides, as after a paste of them. */
    pick: pickOnly,
    sorting,
    setSorting,
    /**
     * Keys on the rail or in the sorter; true when one was for the slides picked. `pasteKept`
     * answers a paste key the browser sends no paste event for.
     */
    key: (event: KeyboardEvent<HTMLElement>, pasteKept: () => void): boolean => {
      const mod = event.ctrlKey || event.metaKey;
      const letter = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (mod && !event.altKey && letter === "a") {
        event.preventDefault();
        setState({ set: { ids: order, anchor: openId }, open: openId });
        return true;
      }
      // Copy, cut and paste go on to their clipboard events.
      if (mod && !event.altKey && (letter === "c" || letter === "x")) return true;
      if (mod && !event.altKey && letter === "v") {
        window.clearTimeout(pasteTimerRef.current);
        pasteTimerRef.current = window.setTimeout(pasteKept, 0);
        return true;
      }
      if (mod && !event.altKey && letter === "d") {
        event.preventDefault();
        duplicate(picked);
        return true;
      }
      if (!mod && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault();
        remove(picked);
        return true;
      }
      if (!mod && event.key === "Escape" && sorting) {
        event.preventDefault();
        setSorting(false);
        return true;
      }
      return false;
    },
    /** The paste event came: the key's fallback is not needed. */
    pasted: () => window.clearTimeout(pasteTimerRef.current),
    /** Pastes whole slides after the open one, in this deck's look where they follow a theme. */
    paste: (pages: ReadonlyArray<string>) => {
      const deckPages = slides.map((slide) => pageOf(slide.id));
      addPages(
        openId,
        pages.map((page) => slidePastedInto(page, deckPages)),
      );
    },
  };
}
