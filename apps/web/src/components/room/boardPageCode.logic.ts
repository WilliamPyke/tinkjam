/**
 * Laying out a page's code for the person editing it: HTML squeezed onto long lines is broken
 * between its block tags and indented. Only whitespace the browser ignores is added, so the page
 * looks and works the same once saved.
 */

// Elements that lay out as blocks, or are never drawn: whitespace beside their tags shows nothing.
const BLOCKS = new Set([
  "!doctype",
  "html",
  "head",
  "body",
  "meta",
  "link",
  "title",
  "base",
  "script",
  "style",
  "noscript",
  "template",
  "div",
  "section",
  "header",
  "footer",
  "main",
  "nav",
  "article",
  "aside",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
  "colgroup",
  "col",
  "form",
  "fieldset",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "figure",
  "figcaption",
  "blockquote",
  "hr",
]);

const VOID = new Set([
  "!doctype",
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

// Their contents are kept exactly: raw text, or text whose whitespace shows.
const KEPT = new Set(["script", "style", "textarea", "title", "pre", "xmp", "plaintext"]);

/**
 * Where added whitespace could show or change what a script finds: inline layout, kept
 * whitespace, scripts walking text nodes or reading markup back. Such a page is shown as stored.
 */
const WHITESPACE_MATTERS =
  /display\s*:\s*(?:inline|contents)|white-space\s*:\s*(?:pre|break-spaces)|class\s*=\s*["'][^"']*\b(?:inline|inline-block|inline-flex|inline-grid|contents|whitespace-pre|whitespace-pre-wrap|whitespace-pre-line|whitespace-break-spaces)\b|childNodes|firstChild|lastChild|nextSibling|previousSibling|(?:textContent|innerHTML)(?!\s*\+?=(?!=))/i;

/** A line this long that holds tags is HTML someone squeezed, not wrote. */
const SQUEEZED_LINE = 240;

interface Tag {
  readonly name: string;
  readonly closing: boolean;
  readonly selfClosing: boolean;
  readonly start: number;
  readonly end: number;
}

/** The tag starting at `start` (a `<`), or null where that `<` starts none. */
function tagAt(html: string, start: number): Tag | null {
  const head = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*|!doctype)/i.exec(html.slice(start, start + 64));
  if (head === null) return null;
  let at = start + head[0].length;
  let quote: string | null = null;
  for (; at < html.length; at++) {
    const char = html[at];
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") break;
  }
  if (at >= html.length) return null;
  return {
    name: head[2]!.toLowerCase(),
    closing: head[1] === "/",
    selfClosing: html[at - 1] === "/",
    start,
    end: at + 1,
  };
}

/**
 * The page's code as the editor first shows it: HTML on long squeezed lines laid out one block
 * per line, else exactly as stored. Null where it is shown as stored.
 */
export function boardPageCodeLaidOut(html: string): string | null {
  if (!html.split("\n").some((line) => line.length >= SQUEEZED_LINE && line.includes("<"))) {
    return null;
  }
  if (WHITESPACE_MATTERS.test(html)) return null;
  const out: Array<string> = [];
  const open: Array<string> = [];
  // The end of the last tag written, and whether it was a block's.
  let last: { readonly end: number; readonly block: boolean } | null = null;
  let copied = 0;
  let at = html.indexOf("<");
  while (at !== -1) {
    if (html.startsWith("<!--", at)) {
      const end = html.indexOf("-->", at + 4);
      if (end === -1) break;
      last = null;
      at = html.indexOf("<", end + 3);
      continue;
    }
    const tag = tagAt(html, at);
    if (tag === null) {
      at = html.indexOf("<", at + 1);
      continue;
    }
    const block = BLOCKS.has(tag.name);
    if (tag.closing) {
      const index = open.lastIndexOf(tag.name);
      if (index !== -1) open.length = index;
    }
    // Only between two block tags with nothing but whitespace between them.
    if (block && last?.block === true && html.slice(last.end, tag.start).trim() === "") {
      out.push(html.slice(copied, last.end), `\n${"  ".repeat(open.length)}`);
      copied = tag.start;
    }
    if (!tag.closing && !tag.selfClosing && !VOID.has(tag.name)) open.push(tag.name);
    if (!tag.closing && KEPT.has(tag.name)) {
      const close = new RegExp(`</${tag.name}\\s*>`, "i").exec(html.slice(tag.end));
      if (close === null) break;
      open.pop();
      const end = tag.end + close.index + close[0].length;
      last = { end, block };
      at = html.indexOf("<", end);
      continue;
    }
    last = { end: tag.end, block };
    at = html.indexOf("<", tag.end);
  }
  out.push(html.slice(copied));
  const laidOut = out.join("");
  return laidOut === html ? null : laidOut;
}
