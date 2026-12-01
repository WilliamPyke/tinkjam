import {
  SLIDE_FURNITURE_HIDE as HIDE,
  type SlideFurniture,
  afterDoctype,
  headSpans,
  slideFurnitureOf,
  slideWithFurniture,
} from "@t3tools/shared/roomSlideFurniture";

import { slideSkipped } from "./slidePresent.logic";
import { SLIDE_THEMES, slideThemeOf, slideWithTheme } from "./slideTheme.logic";

export {
  NO_FURNITURE,
  type SlideFurniture,
  slideDeckFurniture,
  slideFurnished,
  slideFurnitureOf,
  slideWithFurniture,
} from "@t3tools/shared/roomSlideFurniture";

const parse = (body: string): Document => new DOMParser().parseFromString(body, "text/html");

/** Whether this slide leaves the deck's furniture off. */
export const slideFurnitureHidden = (body: string): boolean => {
  const bodyStart = body.search(/<body[\s>]/i);
  const tag = /<section\b[^>]*>/i.exec(bodyStart === -1 ? body : body.slice(bodyStart))?.[0];
  return tag !== undefined && new RegExp(`\\s${HIDE}\\b`, "i").test(tag);
};

/** Leaves the deck's furniture off this slide, or puts it back. */
export const slideFurnitureHiddenSet = (body: string, hidden: boolean): string | null => {
  const doc = parse(body);
  const section = doc.body.querySelector(":scope > section") ?? doc.querySelector("section");
  if (section === null) return null;
  if (hidden) section.setAttribute(HIDE, "");
  else section.removeAttribute(HIDE);
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
};

/**
 * Each slide's number as the audience counts them, by its place in the deck: skipped slides are
 * not counted and have none.
 */
export const slideDeckNumbers = (bodies: ReadonlyArray<string>): Array<number | null> => {
  let shown = 0;
  return bodies.map((body) => (slideSkipped(body) ? null : ++shown));
};

/** Whether a slide shows its number, so a change of place changes how it looks. */
export const slideShowsNumber = (body: string): boolean => body.includes("data-tj-numbers");

/** The slide as shown at this place in its deck: its number filled in. Never what is stored. */
export const slideWithNumber = (body: string, number: number | null): string => {
  if (number === null || !slideShowsNumber(body)) return body;
  const { headEnd } = headSpans(body);
  const at = headEnd >= 0 ? headEnd : afterDoctype(body);
  return `${body.slice(0, at)}<style data-tj-number>:root{--tj-slide-number:"${number}"}</style>${body.slice(at)}`;
};

/** A deck's slides as shown, each with its number filled in. */
export const slideDeckNumbered = <Slide extends { readonly body: string }>(
  slides: ReadonlyArray<Slide>,
): ReadonlyArray<Slide> => {
  if (!slides.some((slide) => slideShowsNumber(slide.body))) return slides;
  const numbers = slideDeckNumbers(slides.map((slide) => slide.body));
  return slides.map((slide, index) => {
    const body = slideWithNumber(slide.body, numbers[index] ?? null);
    return body === slide.body ? slide : { ...slide, body };
  });
};

/** A change to a deck's look: its theme, its furniture, or both. */
export interface SlideLook {
  readonly theme?: string;
  readonly furniture?: SlideFurniture;
}

/** The slide's whole look, to put back on Undo. */
export const slideLookOf = (body: string): Required<SlideLook> => ({
  theme: slideThemeOf(body) ?? SLIDE_THEMES[0]!.id,
  furniture: slideFurnitureOf(body),
});

/** The slide with this look; what the change leaves out stays as it was. */
export const slideWithLook = (body: string, look: SlideLook): string | { tooLong: true } => {
  const themed = look.theme === undefined ? body : slideWithTheme(body, look.theme);
  if (typeof themed !== "string" || look.furniture === undefined) return themed;
  return slideWithFurniture(themed, look.furniture);
};
