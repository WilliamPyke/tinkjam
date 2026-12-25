import { ROOM_SLIDE_PART_MAX_LENGTH, type RoomAskFocus } from "@t3tools/contracts";

import type { BoardAskSuggestion } from "../boardAsk.logic";

/** What an ask from the slide editor is about. */
export type SlideAskScope = "part" | "slide" | "slides" | "deck";

/** What the person has in front of them in the editor. */
export interface SlideAskPlace {
  /** The open slide. */
  readonly slideId: string;
  /** The slides picked in the rail or the sorter, the open one among them. */
  readonly picked: ReadonlyArray<string>;
  /** Every slide of the deck, in order. */
  readonly deck: ReadonlyArray<string>;
  /** The deck's section; absent for slides outside every section, which ask one at a time. */
  readonly sectionId: string | undefined;
  /** The selected parts of the open slide, by the names an agent finds them by. */
  readonly parts: ReadonlyArray<string>;
}

/** What an ask edits: the slide or the deck's section, and the slides or parts it is about. */
export interface SlideAskAbout {
  readonly artifactId: string;
  readonly focus?: RoomAskFocus | undefined;
  /** The slides the reply may rewrite. */
  readonly slides: ReadonlyArray<string>;
}

/** The scopes offered, and the one an ask starts on: the most particular thing picked. */
export function slideAskScopes(place: SlideAskPlace): {
  readonly scopes: ReadonlyArray<SlideAskScope>;
  readonly start: SlideAskScope;
} {
  const inDeck = place.sectionId !== undefined;
  const several = inDeck && place.picked.length > 1;
  const scopes: ReadonlyArray<SlideAskScope> = [
    ...(place.parts.length > 0 ? (["part"] as const) : []),
    "slide",
    ...(several ? (["slides"] as const) : []),
    ...(inDeck && place.deck.length > 1 ? (["deck"] as const) : []),
  ];
  return { scopes, start: several ? "slides" : place.parts.length > 0 ? "part" : "slide" };
}

/** What an ask in `scope` edits, from where the person is. */
export function slideAskAbout(scope: SlideAskScope, place: SlideAskPlace): SlideAskAbout {
  const slide = { artifactId: place.slideId, slides: [place.slideId] };
  const section = place.sectionId;
  switch (scope) {
    case "part":
      return { ...slide, focus: { parts: place.parts } };
    case "slide":
      return slide;
    case "slides": {
      const picked = place.deck.filter((id) => place.picked.includes(id));
      return section === undefined
        ? slide
        : { artifactId: section, focus: { slides: picked }, slides: picked };
    }
    case "deck":
      return section === undefined ? slide : { artifactId: section, slides: place.deck };
  }
}

/**
 * The selected elements of a slide by the names an agent finds them by: the name someone gave it,
 * else its first words, else what it is. Each once, at most as many as an ask carries.
 */
export function slideAskParts(
  layers: ReadonlyArray<{ readonly index: number; readonly label: string }>,
  indexes: ReadonlyArray<number>,
): ReadonlyArray<string> {
  const names = indexes.flatMap((index) => {
    const label = layers.find((layer) => layer.index === index)?.label.trim() ?? "";
    return label === "" ? [] : [label.slice(0, ROOM_SLIDE_PART_MAX_LENGTH)];
  });
  return [...new Set(names)].slice(0, 20);
}

/** What a reply that rewrote the open slide changed: "Your agent changed Title and Chart." */
export function slideAgentChangeText(who: string, parts: ReadonlyArray<string>): string {
  if (parts.length === 0) return `${who} changed this slide.`;
  const named = parts.slice(0, 3).map((part) => `“${part}”`);
  const more = parts.length - named.length;
  const list =
    more > 0
      ? `${named.join(", ")} and ${more} more`
      : named.length === 1
        ? named[0]!
        : `${named.slice(0, -1).join(", ")} and ${named.at(-1)!}`;
  return `${who} changed ${list}.`;
}

/** How the choice of scope reads. */
export const slideAskScopeLabel = (scope: SlideAskScope, picked: number): string =>
  scope === "part"
    ? "This part"
    : scope === "slide"
      ? "This slide"
      : scope === "slides"
        ? `These ${picked} slides`
        : "Whole deck";

const suggestion = (label: string, prompt: string): BoardAskSuggestion => ({ label, prompt });

/** Asks that fit slides, worded for the scope. Picking one fills in the ask; it sends nothing. */
export function slideAskSuggestions(scope: SlideAskScope): ReadonlyArray<BoardAskSuggestion> {
  const what =
    scope === "part"
      ? "the parts I picked"
      : scope === "slide"
        ? "this slide"
        : scope === "slides"
          ? "these slides"
          : "every slide";
  return [
    suggestion("Tighten the words", `Tighten the words on ${what}, keeping what matters.`),
    ...(scope === "part" ? [] : [suggestion("Add speaker notes", `Add speaker notes to ${what}.`)]),
    suggestion(
      "Animate this slide",
      `Animate ${what}: reveal the parts one by one in a sensible order${scope === "part" ? "" : ", and add a transition"}.`,
    ),
    suggestion(
      "Make it interactive",
      `Make ${what} interactive while presenting, with a piece that fits what it says.`,
    ),
    ...(scope === "part" || scope === "slide"
      ? [suggestion("Turn this into a chart", `Turn ${what} into a chart.`)]
      : []),
    suggestion(
      "Match the rest of the deck",
      scope === "deck"
        ? "Make every slide match the deck's look and layout."
        : `Make ${what} match the rest of the deck's look and layout.`,
    ),
  ];
}
