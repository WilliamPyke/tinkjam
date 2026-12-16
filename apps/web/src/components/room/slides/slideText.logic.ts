import { SLIDE_THEMES } from "./slideTheme.logic";

export type SlideFontGroup = "Sans" | "Serif" | "Mono" | "Display";

/** A Google Fonts family the slide editor offers, with the weights its link loads. */
export interface SlideFont {
  readonly family: string;
  readonly group: SlideFontGroup;
  /** The `css2` family spec, such as `Inter:wght@300..800`. */
  readonly spec: string;
  readonly fallback: string;
}

const SANS = "Arial,sans-serif";
const SERIF = "Georgia,serif";
const MONO = "ui-monospace,monospace";

const font = (spec: string, group: SlideFontGroup, fallback: string): SlideFont => ({
  family: spec.split(":")[0] ?? spec,
  group,
  spec,
  fallback,
});

export const SLIDE_FONTS: ReadonlyArray<SlideFont> = [
  font("Inter:wght@300..800", "Sans", SANS),
  font("DM Sans:wght@300..800", "Sans", SANS),
  font("Manrope:wght@300..800", "Sans", SANS),
  font("Work Sans:wght@300..800", "Sans", SANS),
  font("Plus Jakarta Sans:wght@300..800", "Sans", SANS),
  font("Rubik:wght@300..800", "Sans", SANS),
  font("Outfit:wght@300..800", "Sans", SANS),
  font("Space Grotesk:wght@300..700", "Sans", SANS),
  font("Playfair Display:wght@400..800", "Serif", SERIF),
  font("Lora:wght@400..700", "Serif", SERIF),
  font("Source Serif 4:wght@300..800", "Serif", SERIF),
  font("Fraunces:wght@300..800", "Serif", SERIF),
  font("EB Garamond:wght@400..800", "Serif", SERIF),
  font("JetBrains Mono:wght@300..800", "Mono", MONO),
  font("Roboto Mono:wght@300..700", "Mono", MONO),
  font("Space Mono:wght@400;700", "Mono", MONO),
  font("Bebas Neue", "Display", SANS),
  font("Archivo Black", "Display", SANS),
  font("Syne:wght@400..800", "Display", SANS),
  font("Caveat:wght@400..700", "Display", "cursive"),
];

export const SLIDE_FONT_GROUPS: ReadonlyArray<SlideFontGroup> = [
  "Sans",
  "Serif",
  "Mono",
  "Display",
];

/** The weights the editor names, lightest first. */
export const SLIDE_WEIGHTS = [
  { value: 300, label: "Light" },
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Extra bold" },
] as const;

export type SlideWeight = (typeof SLIDE_WEIGHTS)[number]["value"];

const ALL_WEIGHTS: ReadonlyArray<SlideWeight> = SLIDE_WEIGHTS.map((weight) => weight.value);

const GOOGLE_FONTS = "https://fonts.googleapis.com/css2";

/** The weights a `css2` family spec loads, among those the editor names. */
const weightsOfSpec = (spec: string): ReadonlyArray<SlideWeight> => {
  const axis = /wght@([\d.;]+)/.exec(spec)?.[1];
  if (axis === undefined) return [400];
  const span = /^(\d+)\.\.(\d+)$/.exec(axis);
  if (span !== null) {
    const from = Number(span[1]);
    const to = Number(span[2]);
    return ALL_WEIGHTS.filter((weight) => weight >= from && weight <= to);
  }
  const listed = axis.split(";").map(Number);
  return ALL_WEIGHTS.filter((weight) => listed.includes(weight));
};

/** The first family in a CSS `font-family` value, without quotes. */
export const slideFontFamilyOf = (value: string): string =>
  (value.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "");

const themeSpecs = (): ReadonlyArray<string> => SLIDE_THEMES.flatMap((theme) => theme.fonts);

/**
 * The weights to offer for text in `family`: those its link loads. Text that follows the theme
 * gets the theme's own; a family nothing here loads may be on the computer, so it gets all.
 */
export function slideFontWeights(
  family: string,
  followsTheme: boolean,
): ReadonlyArray<SlideWeight> {
  const name = family.toLowerCase();
  const picked = SLIDE_FONTS.find((one) => one.family.toLowerCase() === name);
  if (picked !== undefined && !followsTheme) return weightsOfSpec(picked.spec);
  const themed = themeSpecs().filter(
    (spec) => slideFontFamilyOf(spec.split(":")[0] ?? "").toLowerCase() === name,
  );
  if (themed.length > 0) {
    const weights = new Set(themed.flatMap(weightsOfSpec));
    return ALL_WEIGHTS.filter((weight) => weights.has(weight));
  }
  return picked === undefined ? ALL_WEIGHTS : weightsOfSpec(picked.spec);
}

/** The theme's heading and body families, by name; null for a slide with no theme of ours. */
export function slideThemeFonts(
  themeId: string | undefined,
): { readonly heading: string; readonly body: string } | null {
  const theme = SLIDE_THEMES.find((one) => one.id === themeId);
  if (theme === undefined) return null;
  return {
    heading: slideFontFamilyOf(theme.variables["--tj-heading"]),
    body: slideFontFamilyOf(theme.variables["--tj-body"]),
  };
}

/** What the editor's frame needs to set and load each family it offers. */
export const SLIDE_FONT_LINKS: Readonly<
  Record<string, { readonly css: string; readonly href: string }>
> = Object.fromEntries(
  SLIDE_FONTS.map((one) => [
    one.family,
    {
      css: `"${one.family}",${one.fallback}`,
      href: `${GOOGLE_FONTS}?family=${one.spec.replaceAll(" ", "+")}&display=swap`,
    },
  ]),
);

const FONT_LINK = "data-tj-font";

/** The offered families an element or its children set inline, in the editor's order. */
export function slideFontsUsed(root: Element): Array<string> {
  const used = new Set<string>();
  for (const el of [root, ...Array.from(root.querySelectorAll("[style]"))]) {
    if (!(el instanceof HTMLElement) || el.style.fontFamily === "") continue;
    used.add(slideFontFamilyOf(el.style.fontFamily));
  }
  return SLIDE_FONTS.filter((one) => used.has(one.family)).map((one) => one.family);
}

/**
 * Gives the page's head one font link for each offered family its slide uses, and none for the
 * rest. Links are kept apart from the theme's, so a theme change leaves them.
 */
export function slideFontLinksSync(doc: Document, section: Element): void {
  // A page's own stylesheet stays; the theme's changes with the theme, so it does not count.
  const own = Array.from(
    doc.head.querySelectorAll(`link[href]:not([${FONT_LINK}]):not([data-tj-fonts])`),
    (link) => link.getAttribute("href") ?? "",
  ).join(" ");
  const used = slideFontsUsed(section).filter(
    (family) => !new RegExp(`family=${family.replaceAll(" ", "\\+")}(?:[:&\\s]|$)`).test(own),
  );
  const links = Array.from(doc.head.querySelectorAll(`link[${FONT_LINK}]`));
  const have = links.map((link) => link.getAttribute(FONT_LINK) ?? "");
  if (have.length === used.length && have.every((family, index) => family === used[index])) {
    return;
  }
  for (const link of links) link.remove();
  const after = doc.head.querySelector("link[data-tj-fonts]");
  const made = used.flatMap((family) => {
    const href = SLIDE_FONT_LINKS[family]?.href;
    if (href === undefined) return [];
    const link = doc.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute(FONT_LINK, family);
    link.setAttribute("href", href);
    return [link];
  });
  if (after === null) doc.head.append(...made);
  else after.after(...made);
}

/** Takes the font links off a page's head, for comparing heads that differ only in them. */
export const slideFontLinksDropped = (head: Element): void => {
  for (const link of Array.from(head.querySelectorAll(`link[${FONT_LINK}]`))) link.remove();
};

/**
 * A small stylesheet for showing each family's name in its own face: only the letters of the
 * names, so opening the list does not download every font.
 */
export function slideFontPreviewHref(families: ReadonlyArray<string>): string {
  const letters = [...new Set(families.join(""))].join("");
  return `${GOOGLE_FONTS}?${families
    .map((family) => `family=${family.replaceAll(" ", "+")}`)
    .join("&")}&text=${encodeURIComponent(letters)}&display=swap`;
}

const LINK_MAX_LENGTH = 2_048;

const EMAIL = /^[^@\s/:?#]+@[^@\s/:?#]+\.[^@\s/:?#]+$/;

/**
 * A link someone typed, as an address a slide may open: `http:`, `https:` or `mailto:`. A bare
 * site gets `https://` and a bare email address `mailto:`. Anything else is null.
 */
export function slideLinkAddress(text: string): string | null {
  const typed = text.trim();
  if (typed === "" || typed.length > LINK_MAX_LENGTH || /[\s<>"]/.test(typed)) return null;
  if (/^mailto:/i.test(typed))
    return EMAIL.test(typed.slice(7)) ? `mailto:${typed.slice(7)}` : null;
  if (EMAIL.test(typed)) return `mailto:${typed}`;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(typed)?.[1]?.toLowerCase();
  // Another scheme, such as `javascript:`; a site's port, as in `example.com:8080`, is not one.
  if (scheme === undefined && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(typed)) return null;
  if (scheme !== undefined && scheme !== "http" && scheme !== "https") return null;
  try {
    const url = new URL(scheme === undefined ? `https://${typed}` : typed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.hostname === "" || (scheme === undefined && !url.hostname.includes("."))) return null;
    return url.href.length > LINK_MAX_LENGTH ? null : url.href;
  } catch {
    return null;
  }
}

/**
 * Our text tools for the slide editor's frame, as text, so they use nothing outside themselves.
 * Styling a run works one text node at a time: each is split off from the inline elements around
 * it, given the change on one span (or link), and the slide's markup is then tidied, so styling a
 * run and styling it back leaves no empty spans behind.
 */
export function slideTextKit() {
  const INLINE = /^(SPAN|A|B|STRONG|I|EM|U|S|STRIKE|DEL|INS|MARK|SMALL|SUB|SUP|FONT|CODE)$/;
  const LIST = /^(UL|OL)$/;
  const MAX_DEPTH = 5;
  const DECORATIONS = ["underline", "line-through"];
  const isInline = (node: Node | null): node is HTMLElement =>
    node instanceof HTMLElement &&
    INLINE.test(node.tagName) &&
    (node.isConnected
      ? getComputedStyle(node).display === "inline"
      : node.style.display === "" || node.style.display === "inline");
  const tokensOf = (el: HTMLElement) =>
    el.style.textDecorationLine.split(/\s+/).filter((token) => DECORATIONS.includes(token));
  const unwrap = (el: Element) => {
    el.replaceWith(...Array.from(el.childNodes));
  };
  const sameShell = (a: Element, b: Element) => {
    if (a.tagName !== b.tagName) return false;
    const names = a.getAttributeNames();
    if (names.length !== b.getAttributeNames().length) return false;
    return names.every((name) =>
      name === "style" && a instanceof HTMLElement && b instanceof HTMLElement
        ? a.style.cssText === b.style.cssText
        : a.getAttribute(name) === b.getAttribute(name),
    );
  };
  /** Where a point is, as characters of text into `root`. */
  const charsTo = (root: Node, container: Node, offset: number) => {
    const range = document.createRange();
    range.setStart(root, 0);
    range.setEnd(container, offset);
    return range.toString().length;
  };
  /** A range over characters `start` to `end` of `root`'s text. */
  const rangeAt = (root: Node, start: number, end: number): Range => {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(true);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let seen = 0;
    let startSet = false;
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const length = node.textContent?.length ?? 0;
      if (!startSet && (start < seen + length || (start === seen + length && start === end))) {
        range.setStart(node, start - seen);
        startSet = true;
      }
      if (startSet && end <= seen + length) {
        range.setEnd(node, end - seen);
        return range;
      }
      seen += length;
    }
    if (startSet) range.setEnd(root, root.childNodes.length);
    else {
      range.selectNodeContents(root);
      range.collapse(false);
    }
    return range;
  };
  /** The text nodes the range covers, each split so it holds only what the range covers. */
  const piecesOf = (root: Element, range: Range): Array<Text> => {
    const found: Array<Text> = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node instanceof Text && range.intersectsNode(node)) found.push(node);
    }
    const pieces: Array<Text> = [];
    for (const node of found) {
      const parent = node.parentElement;
      if (parent === null || parent.closest("svg, style, template, script") !== null) continue;
      if (LIST.test(parent.tagName) && (node.textContent ?? "").trim() === "") continue;
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      if (start >= end) continue;
      if (end < node.length) node.splitText(end);
      pieces.push(start > 0 ? node.splitText(start) : node);
    }
    return pieces;
  };
  /** Splits the inline elements around `node` so each holds only it; answers the outermost. */
  const isolate = (node: ChildNode, root: Element): ChildNode => {
    let at: ChildNode = node;
    let parent = at.parentElement;
    while (parent !== null && parent !== root && isInline(parent)) {
      const children = Array.from(parent.childNodes);
      const index = children.findIndex((child) => child === at);
      const before = children.slice(0, index);
      const after = children.slice(index + 1);
      const head = parent.cloneNode(false);
      const tail = parent.cloneNode(false);
      if (before.length > 0 && head instanceof Element) {
        head.append(...before);
        parent.before(head);
      }
      if (after.length > 0 && tail instanceof Element) {
        tail.append(...after);
        parent.after(tail);
      }
      at = parent;
      parent = at.parentElement;
    }
    return at;
  };
  /** The inline elements from `node` out to `top`, innermost first. */
  const chainOf = (node: Node, top: Node): Array<HTMLElement> => {
    const chain: Array<HTMLElement> = [];
    if (top === node) return chain;
    for (let el = node.parentElement; el !== null; el = el.parentElement) {
      chain.push(el);
      if (el === top) break;
    }
    return chain;
  };
  /** Moves an element's own underline or strikethrough onto what is inside it. */
  const lowerDecoration = (block: HTMLElement) => {
    const tokens = tokensOf(block);
    if (tokens.length === 0) return;
    block.style.removeProperty("text-decoration-line");
    if (block.style.textDecoration !== "") block.style.removeProperty("text-decoration");
    for (const child of Array.from(block.childNodes)) {
      if (child instanceof Text) {
        if ((child.textContent ?? "") === "") continue;
        const span = document.createElement("span");
        span.style.textDecorationLine = tokens.join(" ");
        child.replaceWith(span);
        span.append(child);
      } else if (child instanceof HTMLElement && child.tagName !== "BR") {
        child.style.textDecorationLine = [...new Set([...tokensOf(child), ...tokens])].join(" ");
      }
    }
  };
  /** Joins what styling split back together: no bare or empty spans, no twin neighbours. */
  const tidy = (root: Element) => {
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      for (const el of Array.from(root.querySelectorAll("span, a"))) {
        if (!(el instanceof HTMLElement) || !el.isConnected || !root.contains(el)) continue;
        if (el.tagName === "SPAN" && el.getAttribute("style") === "") el.removeAttribute("style");
        if (
          el.childNodes.length === 0 ||
          (el.textContent === "" && el.querySelector("br") === null)
        ) {
          el.remove();
          changed = true;
          continue;
        }
        if (el.tagName === "SPAN" && el.getAttributeNames().length === 0) {
          unwrap(el);
          changed = true;
          continue;
        }
        const next = el.nextSibling;
        if (next instanceof HTMLElement && sameShell(el, next)) {
          el.append(...Array.from(next.childNodes));
          next.remove();
          changed = true;
          continue;
        }
        const only = el.childNodes.length === 1 ? el.firstChild : null;
        if (
          el.tagName === "SPAN" &&
          only instanceof HTMLElement &&
          only.tagName === "SPAN" &&
          el.getAttributeNames().every((name) => name === "style") &&
          only.getAttributeNames().every((name) => name === "style")
        ) {
          const lines = new Set([...tokensOf(el), ...tokensOf(only)]);
          for (let index = 0; index < only.style.length; index++) {
            const name = only.style.item(index);
            el.style.setProperty(name, only.style.getPropertyValue(name));
          }
          if (lines.size > 0) el.style.textDecorationLine = [...lines].join(" ");
          unwrap(only);
          changed = true;
        }
      }
      root.normalize();
      if (!changed) break;
    }
  };
  /**
   * Styles the text `range` covers in `root`: `css` on a span around each piece of it (left off
   * where the text around already has it), `underline` and `strike` turned on or off, and `link`
   * put on (an address) or taken off (empty). Answers a range over the same text afterwards.
   */
  const styleRun = (
    root: HTMLElement,
    range: Range,
    change: {
      readonly css?: Readonly<Record<string, string>>;
      readonly underline?: boolean;
      readonly strike?: boolean;
      readonly link?: string;
    },
  ): Range => {
    const start = charsTo(root, range.startContainer, range.startOffset);
    const end = charsTo(root, range.endContainer, range.endOffset);
    const css = Object.entries(change.css ?? {});
    const decorating = change.underline !== undefined || change.strike !== undefined;
    for (const piece of piecesOf(root, range)) {
      if (decorating) {
        const blocks: Array<HTMLElement> = [];
        for (let el = piece.parentElement; el !== null && el !== root; el = el.parentElement) {
          if (!isInline(el)) blocks.unshift(el);
        }
        for (const block of [root, ...blocks]) lowerDecoration(block);
      }
      let top = isolate(piece, root);
      let chain = chainOf(piece, top);
      const tokens = new Set(chain.flatMap(tokensOf));
      if (change.link !== undefined) {
        for (const el of chain) if (el.tagName === "A") unwrap(el);
        top = isolate(piece, root);
        chain = chainOf(piece, top);
      }
      if (css.length > 0 || decorating) {
        let holder = chain.find((el) => el.tagName === "SPAN");
        if (holder === undefined) {
          holder = document.createElement("span");
          top.before(holder);
          holder.append(top);
          chain.push(holder);
        }
        for (const [name, value] of css) {
          for (const el of chain) el.style.removeProperty(name);
          holder.style.setProperty(name, value);
          const mine = getComputedStyle(holder).getPropertyValue(name);
          holder.style.removeProperty(name);
          const around = getComputedStyle(holder).getPropertyValue(name);
          if (mine !== around) holder.style.setProperty(name, value);
        }
        if (decorating) {
          if (change.underline === true) tokens.add("underline");
          if (change.underline === false) tokens.delete("underline");
          if (change.strike === true) tokens.add("line-through");
          if (change.strike === false) tokens.delete("line-through");
          for (const el of chain) {
            el.style.removeProperty("text-decoration-line");
            if (el.style.textDecoration !== "") el.style.removeProperty("text-decoration");
          }
          if (tokens.size > 0) holder.style.textDecorationLine = [...tokens].join(" ");
        }
        top = chain.at(-1) ?? piece;
      }
      if (change.link !== undefined && change.link !== "") {
        const link = document.createElement("a");
        link.setAttribute("href", change.link);
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
        top.before(link);
        link.append(top);
      }
    }
    tidy(root);
    return rangeAt(root, start, end);
  };
  /** The word around a collapsed range, when it is in one. */
  const wordAt = (range: Range): Range | null => {
    const node = range.startContainer;
    if (!(node instanceof Text)) return null;
    const text = node.textContent ?? "";
    let from = range.startOffset;
    let to = range.startOffset;
    while (from > 0 && /[\p{L}\p{N}'’_-]/u.test(text[from - 1] ?? "")) from--;
    while (to < text.length && /[\p{L}\p{N}'’_-]/u.test(text[to] ?? "")) to++;
    if (from === to) return null;
    const word = document.createRange();
    word.setStart(node, from);
    word.setEnd(node, to);
    return word;
  };

  const itemOf = (node: Node | null, root: Element): HTMLElement | null => {
    const el = node instanceof Element ? node : (node?.parentElement ?? null);
    const item = el?.closest("li") ?? null;
    return item instanceof HTMLElement && root.contains(item) ? item : null;
  };
  const depthOf = (item: Element, root: Element) => {
    let depth = 0;
    for (let el: Element | null = item; el !== null; el = el.parentElement) {
      if (LIST.test(el.tagName)) depth++;
      if (el === root) break;
    }
    return depth;
  };
  const subListOf = (item: Element) =>
    Array.from(item.children).find((child) => LIST.test(child.tagName)) ?? null;
  const deepest = (item: Element): number => {
    const sub = subListOf(item);
    if (sub === null) return 0;
    return 1 + Math.max(0, ...Array.from(sub.children).map(deepest));
  };
  const newList = (like: Element, depth: number) => {
    const list = document.createElement(like.tagName.toLowerCase());
    list.style.margin = "0";
    list.style.paddingLeft = "1.2em";
    if (like.tagName === "OL") {
      list.style.listStyleType = ["decimal", "lower-alpha", "lower-roman"][(depth - 1) % 3] ?? "";
    }
    return list;
  };
  /** Makes a list item a step deeper, under the one before it. False when it cannot go. */
  const indent = (item: HTMLElement, root: Element): boolean => {
    const before = item.previousElementSibling;
    const list = item.parentElement;
    if (before === null || before.tagName !== "LI" || list === null) return false;
    const depth = depthOf(item, root) + 1;
    if (depth + deepest(item) > MAX_DEPTH) return false;
    let sub = subListOf(before);
    if (sub === null || sub !== before.lastElementChild) {
      sub = newList(list, depth);
      before.append(sub);
    }
    sub.append(item);
    return true;
  };
  /** Brings a list item a step out, taking the items after it along as its own. */
  const outdent = (item: HTMLElement, root: Element): boolean => {
    const list = item.parentElement;
    const owner = list?.parentElement ?? null;
    if (list === null || owner === null || owner.tagName !== "LI" || !root.contains(owner)) {
      return false;
    }
    const after: Array<Element> = [];
    for (let next = item.nextElementSibling; next !== null; next = next.nextElementSibling) {
      after.push(next);
    }
    if (after.length > 0) {
      let sub = subListOf(item);
      if (sub === null) {
        sub = newList(list, depthOf(item, root));
        item.append(sub);
      }
      sub.append(...after);
    }
    owner.after(item);
    if (list.children.length === 0) list.remove();
    return true;
  };
  /** An item's own words, not those of the items inside it. */
  const ownText = (item: Element) =>
    Array.from(item.childNodes)
      .filter((child) => !(child instanceof Element && LIST.test(child.tagName)))
      .map((child) => child.textContent ?? "")
      .join("");
  /** Breaks a list item at `range` into two; answers the new one, after it. */
  const splitItem = (item: HTMLElement, range: Range): HTMLElement => {
    if (!range.collapsed) range.deleteContents();
    const rest = document.createRange();
    rest.setStart(range.startContainer, range.startOffset);
    rest.setEnd(item, item.childNodes.length);
    const next = document.createElement("li");
    for (const name of item.getAttributeNames())
      next.setAttribute(name, item.getAttribute(name) ?? "");
    next.append(rest.extractContents());
    item.after(next);
    for (const one of [item, next]) {
      tidy(one);
      if (ownText(one) === "" && one.querySelector(":scope > br") === null) {
        one.prepend(document.createElement("br"));
      }
    }
    return next;
  };

  return {
    styleRun,
    tidy,
    wordAt,
    charsTo,
    rangeAt,
    itemOf,
    depthOf,
    indent,
    outdent,
    ownText,
    splitItem,
  };
}
