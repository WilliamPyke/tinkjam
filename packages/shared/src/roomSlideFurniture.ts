import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";

/**
 * What every slide of a deck carries at its edges: a logo, a footer and its number, as a style
 * block in each themed slide's head. The number is filled in where a slide is shown. Read from the
 * page's text alone, so the server and the board host furnish agents' slides as the app does.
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
/** On a slide's section: it leaves the deck's furniture off. */
export const SLIDE_FURNITURE_HIDE = "data-tj-no-furniture";

interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * Finds our theme, fonts and furniture blocks and where the head ends, in the page's own text. Comments
 * and the text inside scripts, styles and titles are stepped over, so a look-alike there is kept.
 */
export const headSpans = (body: string) => {
  const themes: Span[] = [];
  const fonts: Span[] = [];
  const furniture: Span[] = [];
  let headEnd = -1;
  const tokens =
    /<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<link\b[^>]*>|<\/head\s*>|<body\b/gi;
  for (const match of body.matchAll(tokens)) {
    const text = match[0];
    const span = { start: match.index, end: match.index + text.length };
    const opening = text.slice(0, text.indexOf(">") + 1);
    if (/^<\/head|^<body/i.test(text)) {
      headEnd = match.index;
      break;
    }
    if (/^<style\b/i.test(text) && /\sdata-tj-theme\b/i.test(opening)) themes.push(span);
    else if (/^<style\b/i.test(text) && /\sdata-tj-furniture\b/i.test(opening)) {
      furniture.push(span);
    } else if (/^<link\b/i.test(text) && /\sdata-tj-fonts\b/i.test(opening)) fonts.push(span);
  }
  return { themes, fonts, furniture, headEnd };
};

export const splice = (
  body: string,
  edits: readonly (Span & { readonly text: string })[],
): string =>
  [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((page, edit) => page.slice(0, edit.start) + edit.text + page.slice(edit.end), body);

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

const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const unescaped = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
    const code =
      name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : whole;
  });

/** An attribute of an opening tag, unescaped; undefined when the tag has none. */
const attributeOf = (tag: string, name: string): string | undefined => {
  const match = new RegExp(
    `\\s${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+)))?(?=[\\s/>])`,
    "i",
  ).exec(tag);
  if (match === null) return undefined;
  return unescaped(match[1] ?? match[2] ?? match[3] ?? "");
};

const SHOWN = `body>section:not([${SLIDE_FURNITURE_HIDE}])`;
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

export const afterDoctype = (body: string) => /^\s*<!doctype[^>]*>/i.exec(body)?.[0].length ?? 0;

/** The furniture a slide carries; none when it has no block. */
export const slideFurnitureOf = (body: string): SlideFurniture => {
  if (!body.includes("data-tj-furniture")) return NO_FURNITURE;
  const span = headSpans(body).furniture[0];
  if (span === undefined) return NO_FURNITURE;
  const block = body.slice(span.start, span.end);
  const tag = block.slice(0, block.indexOf(">") + 1);
  return {
    numbers: attributeOf(tag, "data-tj-numbers") !== undefined,
    footer: cleanFooter(attributeOf(tag, "data-tj-footer") ?? ""),
    logo: cleanLogo(attributeOf(tag, "data-tj-logo") ?? ""),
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
  return page.length > ROOM_SLIDE_MAX_LENGTH ? { tooLong: true } : page;
};

/** A new slide for a deck, with the deck's footer, logo and number like the rest. */
export const slideFurnished = (page: string, deckBodies: Iterable<string>): string => {
  const furnished = slideWithFurniture(page, slideDeckFurniture(deckBodies));
  return typeof furnished === "string" ? furnished : page;
};
