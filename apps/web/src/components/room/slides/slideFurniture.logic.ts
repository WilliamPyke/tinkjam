import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";

import { slideSkipped } from "./slidePresent.logic";
import { SLIDE_THEMES, headSpans, slideThemeOf, slideWithTheme, splice } from "./slideTheme.logic";

/**
 * What every slide of a deck carries at its edges: a logo, a footer and its number. Each themed
 * slide's head holds the deck's choice as a style block, so a copied board keeps it and the board
 * tile, Present and downloads draw it with no code of ours. The number is not stored: where a
 * slide is shown, its place in the deck is added to the page (`slideWithNumber`).
 */
export interface SlideFurniture {
  readonly numbers: boolean;
  /** Empty for none. */
  readonly footer: string;
  /** The logo's address; empty for none. */
  readonly logo: string;
}

export const NO_FURNITURE: SlideFurniture = { numbers: false, footer: "", logo: "" };

const FOOTER_MAX = 120;
const LOGO_MAX = 2_000;
const HIDE = "data-tj-no-furniture";

const furnitureIsOff = (furniture: SlideFurniture) =>
  !furniture.numbers && furniture.footer === "" && furniture.logo === "";

const cleanFooter = (text: string) =>
  text
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, FOOTER_MAX);

const cleanLogo = (address: string) => {
  const trimmed = address.trim();
  return trimmed.length <= LOGO_MAX && /^https?:\/\/[^\s"'\\<>()]+$/i.test(trimmed) ? trimmed : "";
};

const cssString = (text: string) =>
  `"${[...text]
    .map((character) =>
      /["\\<>]/.test(character) ? `\\${character.codePointAt(0)!.toString(16)} ` : character,
    )
    .join("")}"`;

const attribute = (text: string) =>
  text.replace(/[&"<>]/g, (character) => `&#${character.codePointAt(0)};`);

const SHOWN = `body>section:not([${HIDE}])`;
const EDGE = "position:absolute;z-index:2;pointer-events:none;box-sizing:border-box";
const TYPE =
  "font:400 24px/1 var(--tj-body,Arial,sans-serif);color:var(--tj-muted,#57525e);letter-spacing:0;text-transform:none;font-variant-numeric:tabular-nums";

/** The block a slide's head carries for the deck's furniture; empty when it has none. */
const slideFurnitureBlock = (given: SlideFurniture): string => {
  const furniture = {
    numbers: given.numbers,
    footer: cleanFooter(given.footer),
    logo: cleanLogo(given.logo),
  };
  if (furnitureIsOff(furniture)) return "";
  const rules: string[] = [];
  if (furniture.footer !== "" || furniture.logo !== "") {
    rules.push(
      `${SHOWN}::before{content:${cssString(furniture.footer)};${EDGE};left:0;right:0;bottom:0;height:128px;padding:0 400px 40px;display:flex;align-items:flex-end;justify-content:center;white-space:nowrap;overflow:hidden;${TYPE}${
        furniture.logo === ""
          ? ""
          : `;background:url(${cssString(furniture.logo)}) left 128px bottom 34px/auto 44px no-repeat`
      }}`,
    );
  }
  if (furniture.numbers) {
    rules.push(
      `${SHOWN}::after{content:var(--tj-slide-number,"");${EDGE};right:128px;bottom:40px;${TYPE}}`,
    );
  }
  const attributes = [
    furniture.numbers ? " data-tj-numbers" : "",
    furniture.footer === "" ? "" : ` data-tj-footer="${attribute(furniture.footer)}"`,
    furniture.logo === "" ? "" : ` data-tj-logo="${attribute(furniture.logo)}"`,
  ].join("");
  return `<style data-tj-furniture${attributes}>${rules.join("")}</style>`;
};

const afterDoctype = (body: string) => /^\s*<!doctype[^>]*>/i.exec(body)?.[0].length ?? 0;

const parse = (body: string): Document => new DOMParser().parseFromString(body, "text/html");

/** The furniture a slide carries; none when it has no block. */
export const slideFurnitureOf = (body: string): SlideFurniture => {
  if (!body.includes("data-tj-furniture")) return NO_FURNITURE;
  const block = parse(body).head.querySelector("style[data-tj-furniture]");
  if (block === null) return NO_FURNITURE;
  return {
    numbers: block.hasAttribute("data-tj-numbers"),
    footer: cleanFooter(block.getAttribute("data-tj-footer") ?? ""),
    logo: cleanLogo(block.getAttribute("data-tj-logo") ?? ""),
  };
};

/** A deck's furniture: that of its first slide with a theme. */
export const slideDeckFurniture = (bodies: Iterable<string>): SlideFurniture => {
  for (const body of bodies) {
    if (body.includes("data-tj-theme")) return slideFurnitureOf(body);
  }
  return NO_FURNITURE;
};

/**
 * The slide with this furniture: its block replaced, added to the head, or taken away, and every
 * other character as it was.
 */
export const slideWithFurniture = (
  body: string,
  furniture: SlideFurniture,
): string | { tooLong: true } => {
  const { furniture: blocks, themes, headEnd } = headSpans(body);
  const block = slideFurnitureBlock(furniture);
  const [first, ...extra] = blocks;
  const gone = (span: { start: number; end: number }) => ({
    ...span,
    end: body[span.end] === "\n" ? span.end + 1 : span.end,
    text: "",
  });
  const after = themes.at(-1);
  const at = after?.end ?? (headEnd >= 0 ? headEnd : afterDoctype(body));
  const added = block === "" ? "" : after === undefined ? `${block}\n` : `\n${block}`;
  const placed =
    first === undefined
      ? { start: at, end: at, text: added }
      : block === ""
        ? gone(first)
        : { ...first, text: block };
  const page = splice(body, [...extra.map(gone), placed]);
  return page.length > ROOM_ARTIFACT_MAX_LENGTH ? { tooLong: true } : page;
};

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

/** A new slide for a deck, with the deck's footer, logo and number like the rest. */
export const slideFurnished = (page: string, deckBodies: ReadonlyArray<string>): string => {
  const furnished = slideWithFurniture(page, slideDeckFurniture(deckBodies));
  return typeof furnished === "string" ? furnished : page;
};
