import {
  SLIDE_FURNITURE_HIDE as HIDE,
  type SlideFurniture,
  afterDoctype,
  headSpans,
  slideFurnitureOf,
  slideWithFurniture,
} from "@t3tools/shared/roomSlideFurniture";

import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";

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

/** Lines across the slide that moving and resizing snap to, at these slide pixels. */
export interface SlideGuides {
  readonly xs: ReadonlyArray<number>;
  readonly ys: ReadonlyArray<number>;
}

const NO_GUIDES: SlideGuides = { xs: [], ys: [] };

const GUIDES_MAX = 40;
const GUIDES_META = /<meta\s+name="tinkjam-guides"\s+content="([^"]*)"\s*\/?>\n?/i;

/** Guides checked: whole pixels on the slide or just off it, in order, each once. */
const slideGuidesChecked = (guides: SlideGuides): SlideGuides => {
  const clean = (values: ReadonlyArray<number>, most: number) =>
    [...new Set(values.filter(Number.isFinite).map(Math.round))]
      .filter((value) => value >= 0 && value <= most)
      .sort((a, b) => a - b)
      .slice(0, GUIDES_MAX);
  return { xs: clean(guides.xs, 1920), ys: clean(guides.ys, 1080) };
};

/**
 * A slide's guides. Like the deck's furniture they are the deck's, kept in each slide's head (a
 * deck is only its slides), as one `<meta>` that shows nowhere: not in Present, tiles or downloads.
 */
export const slideGuidesOf = (body: string): SlideGuides => {
  const content = GUIDES_META.exec(body.slice(0, headSpans(body).headEnd))?.[1] ?? "";
  const xs: Array<number> = [];
  const ys: Array<number> = [];
  for (const part of content.split(/\s+/)) {
    const match = /^([xy])(\d{1,4})$/.exec(part);
    if (match !== null) (match[1] === "x" ? xs : ys).push(Number(match[2]));
  }
  return slideGuidesChecked({ xs, ys });
};

/** The deck's guides: those of the first slide that has any. */
export const slideDeckGuides = (bodies: Iterable<string>): SlideGuides => {
  for (const body of bodies) {
    if (!body.includes("tinkjam-guides")) continue;
    const guides = slideGuidesOf(body);
    if (guides.xs.length + guides.ys.length > 0) return guides;
  }
  return NO_GUIDES;
};

/** The slide with these guides in its head, every other character as it was. */
const slideWithGuides = (body: string, guides: SlideGuides): string => {
  const { xs, ys } = slideGuidesChecked(guides);
  const { headEnd } = headSpans(body);
  if (headEnd < 0) return body;
  const head = body.slice(0, headEnd);
  const content = [...xs.map((x) => `x${x}`), ...ys.map((y) => `y${y}`)].join(" ");
  const meta = content === "" ? "" : `<meta name="tinkjam-guides" content="${content}">\n`;
  const found = GUIDES_META.exec(head);
  if (found !== null) {
    return body.slice(0, found.index) + meta + body.slice(found.index + found[0].length);
  }
  return meta === "" ? body : body.slice(0, headEnd) + meta + body.slice(headEnd);
};

/**
 * A change to a deck's look: its theme, its furniture, its slides' background, its guides, or
 * several.
 */
export interface SlideLook {
  readonly theme?: string;
  readonly furniture?: SlideFurniture;
  /** The section's own background declarations as CSS text; empty for the theme's. */
  readonly background?: string;
  readonly guides?: SlideGuides;
}

const BACKGROUND_PARTS = [
  "background-color",
  "background-image",
  "background-size",
  "background-position",
  "background-repeat",
] as const;

const sectionOfPage = (doc: Document) =>
  doc.body.querySelector<HTMLElement>(":scope > section") ?? doc.querySelector("section");

/** The slide's own background (`slideLookOf`), as declarations to put on another slide. */
export const slideBackgroundOf = (body: string): string => {
  const section = sectionOfPage(parse(body));
  if (section === null) return "";
  return BACKGROUND_PARTS.map((name) => [name, section.style.getPropertyValue(name)] as const)
    .filter(([, value]) => value !== "")
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
};

/** The slide with this background in place of its own; null when it has no section. */
const slideWithBackground = (
  body: string,
  background: string,
): string | { tooLong: true } | null => {
  if (slideBackgroundOf(body) === background) return body;
  const doc = parse(body);
  const section = sectionOfPage(doc);
  if (section === null) return null;
  section.style.removeProperty("background");
  for (const name of BACKGROUND_PARTS) section.style.removeProperty(name);
  const given = doc.createElement("div");
  given.setAttribute("style", background);
  for (const name of BACKGROUND_PARTS) {
    const value = given.style.getPropertyValue(name);
    if (value !== "") section.style.setProperty(name, value);
  }
  if (section.getAttribute("style") === "") section.removeAttribute("style");
  const page = `<!doctype html>\n${doc.documentElement.outerHTML}`;
  return page.length > ROOM_SLIDE_MAX_LENGTH ? { tooLong: true } : page;
};

/** The slide's whole look, to put back on Undo. */
export const slideLookOf = (body: string): Required<SlideLook> => ({
  theme: slideThemeOf(body) ?? SLIDE_THEMES[0]!.id,
  furniture: slideFurnitureOf(body),
  background: slideBackgroundOf(body),
  guides: slideGuidesOf(body),
});

/** The slide with this look; what the change leaves out stays as it was. */
export const slideWithLook = (body: string, look: SlideLook): string | { tooLong: true } => {
  const themed = look.theme === undefined ? body : slideWithTheme(body, look.theme);
  if (typeof themed !== "string") return themed;
  const furnished =
    look.furniture === undefined ? themed : slideWithFurniture(themed, look.furniture);
  if (typeof furnished !== "string") return furnished;
  const guided = look.guides === undefined ? furnished : slideWithGuides(furnished, look.guides);
  if (look.background === undefined) return guided;
  return slideWithBackground(guided, look.background) ?? guided;
};
