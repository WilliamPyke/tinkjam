import { ROOM_BOARD_MAX_SLIDES, ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";
import { roomSlideBlocksFilled } from "@t3tools/shared/roomSlideChart";

import { isBoardSlide } from "../boardSlide.logic";
import { slideTables } from "./slideBlocks.logic";
import { slideClipKit } from "./slideClipKit";
import { slideCropKit } from "./slideCrop.logic";
import { slideShapeKit } from "./slideShapes.logic";
import { slideConnectorKit } from "./slideConnector.logic";
import { SLIDE_PLAY_KIT } from "./slidePlay.logic";
import type { SlideStyleChange } from "./SlideDesign";
import type { SlideSelection } from "./slideEdit.logic";
import { type SlideWeight, slideLinkAddress } from "./slideText.logic";
import {
  ROOM_SLIDE_VIDEO_ATTR,
  ROOM_SLIDE_VIDEO_AUTOPLAY_ATTR,
  roomSlideVideoOf,
} from "@t3tools/shared/roomSlideVideo";

const KIT = slideClipKit();
export const SLIDE_CLIP_MIME = KIT.MIME;
export const slideClipWrite = KIT.write;

/** Slide elements or whole slide pages, as Tinkjam copies them. */
export interface SlideClip {
  readonly kind: "elements" | "slides";
  readonly items: ReadonlyArray<string>;
}

/** What a paste carried, each form empty when it had none. */
export interface SlidePasteData {
  readonly custom: string;
  readonly html: string;
  readonly text: string;
}

const ELEMENTS_MAX = 500;
const ELEMENTS_MAX_LENGTH = ROOM_SLIDE_MAX_LENGTH * 2;
/** Elements a pasted one may not be or hold: they run or load something, or restyle the page. */
const UNSAFE =
  /^(SCRIPT|STYLE|TEMPLATE|IFRAME|FRAME|FRAMESET|OBJECT|EMBED|APPLET|LINK|META|BASE|TITLE|NOSCRIPT|FORM|PORTAL)$/;
const SCRIPT_ADDRESS = /^[\s\u0000-\u001f]*(javascript|vbscript|data\s*:\s*text\/html)/i;
/** What inline SVG in a pasted element may hold: drawing alone, nothing that loads, animates or holds a page. */
const SVG_DRAWING = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "rect",
  "text",
  "tspan",
  "title",
  "desc",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "pattern",
  "marker",
  "symbol",
  "use",
]);
const CROPS = slideCropKit();
const PLAY = SLIDE_PLAY_KIT;
/** Interactive attributes that hold words, and the most of each kept. */
const PLAY_WORDS: Readonly<Record<string, number>> = {
  "data-tj-label": 60,
  "data-tj-before": 160,
  "data-tj-after": 160,
  "data-tj-chip": 30,
  "data-tj-chip-after": 30,
  "data-tj-front": 160,
  "data-tj-back": 160,
  "data-tj-prefix": 8,
  "data-tj-suffix": 8,
  "data-tj-text": 160,
};

/**
 * A pasted element's interactive pieces and click actions, kept only as values our own script
 * reads: anything it would not understand goes, and a piece's inside is drawn again from its
 * settings rather than taken from the clipboard.
 */
function playChecked(node: Element) {
  const get = (name: string) => node.getAttribute(name);
  const keep = (name: string, value: string | null) => {
    if (get(name) === null) return;
    if (value === null) node.removeAttribute(name);
    else node.setAttribute(name, value);
  };
  const kind = PLAY.kindOf(get("data-tj-play"));
  keep("data-tj-play", kind);
  for (const [name, most] of Object.entries(PLAY_WORDS)) {
    const value = get(name);
    if (value !== null) keep(name, PLAY.text(value, most));
  }
  keep("data-tj-src", PLAY.picture(get("data-tj-src")));
  keep("data-tj-src-after", PLAY.picture(get("data-tj-src-after")));
  keep("data-tj-href", PLAY.link(get("data-tj-href")));
  keep("data-tj-wire", PLAY.colour(get("data-tj-wire")));
  const groups = PLAY.actionsOf(get("data-tj-do"));
  keep("data-tj-do", groups.length === 0 ? null : PLAY.actionsText(groups));
  const on = PLAY.whenOf(get("data-tj-on"));
  keep(
    "data-tj-on",
    on === null || on === "click" ? null : typeof on === "object" ? `after ${on.after}` : on,
  );
  const settings = kind === null ? null : PLAY.settingsOf(get);
  keep("data-tj-tabs", settings?.kind === "tabs" ? JSON.stringify(settings.tabs) : null);
  keep("data-tj-spots", settings?.kind === "hotspots" ? JSON.stringify(settings.spots) : null);
  if (settings !== null && settings.kind !== "drag") node.replaceChildren();
}
const SHAPES = slideShapeKit();
const CONNECTORS = slideConnectorKit();

/** Inline SVG kept to drawing and references to its own parts; our media attributes checked. */
function mediaChecked(el: Element) {
  for (const node of [el, ...Array.from(el.querySelectorAll("*"))]) {
    const drawn = node.closest("svg") !== null;
    if (drawn && !SVG_DRAWING.has(node.tagName.toLowerCase())) {
      node.remove();
      continue;
    }
    for (const name of drawn ? node.getAttributeNames() : []) {
      if (/^(xlink:)?href$/i.test(name) && !(node.getAttribute(name) ?? "").startsWith("#")) {
        node.removeAttribute(name);
      }
    }
    if (drawn && node.tagName.toLowerCase() === "use" && !node.hasAttribute("href")) {
      if (!node.hasAttribute("xlink:href")) node.remove();
    }
    if (node.hasAttribute(ROOM_SLIDE_VIDEO_ATTR)) {
      if (roomSlideVideoOf(node.getAttribute(ROOM_SLIDE_VIDEO_ATTR)) === null) {
        node.removeAttribute(ROOM_SLIDE_VIDEO_ATTR);
        node.removeAttribute(ROOM_SLIDE_VIDEO_AUTOPLAY_ATTR);
      }
    }
    if (node.hasAttribute(CROPS.ATTR) && CROPS.parse(node.getAttribute(CROPS.ATTR)) === null) {
      node.removeAttribute(CROPS.ATTR);
    }
    // A shape's cut is drawn from its own points, never fetched.
    if (node.hasAttribute(SHAPES.ATTR) && SHAPES.nameOf(node) === null) {
      node.removeAttribute(SHAPES.ATTR);
    }
    if (node instanceof HTMLElement && /url\(/i.test(node.style.clipPath)) {
      node.style.removeProperty("clip-path");
    }
    // What a line is attached to: an id of ours and a side, nothing else.
    if (
      node.hasAttribute("data-tj-id") &&
      !CONNECTORS.ID.test(node.getAttribute("data-tj-id") ?? "")
    ) {
      node.removeAttribute("data-tj-id");
    }
    for (const name of ["data-tj-from", "data-tj-to"]) {
      if (node.hasAttribute(name) && CONNECTORS.attachmentOf(node.getAttribute(name)) === null) {
        node.removeAttribute(name);
      }
    }
  }
  // After the loop: a piece's inside is emptied, to be drawn again from its settings.
  for (const node of [el, ...Array.from(el.querySelectorAll("*"))]) playChecked(node);
}

/**
 * A clip's elements, each one element with nothing that could run or reach beyond the slide.
 * Charts are drawn again from their data and tables get their style block back, as the editor
 * draws them, rather than taking either from the clipboard.
 */
function slideClipElements(items: ReadonlyArray<string>): Array<string> {
  const kept: Array<string> = [];
  for (const item of items) {
    const template = document.createElement("template");
    template.innerHTML = item;
    for (const el of Array.from(template.content.children)) {
      if (UNSAFE.test(el.tagName.toUpperCase())) continue;
      for (const inner of Array.from(el.querySelectorAll("*"))) {
        if (UNSAFE.test(inner.tagName.toUpperCase())) inner.remove();
      }
      for (const node of [el, ...Array.from(el.querySelectorAll("*"))]) {
        for (const name of node.getAttributeNames()) {
          if (/^on/i.test(name) || SCRIPT_ADDRESS.test(node.getAttribute(name) ?? "")) {
            node.removeAttribute(name);
          }
        }
      }
      mediaChecked(el);
      for (const chart of [el, ...Array.from(el.querySelectorAll("[data-tj-chart]"))]) {
        if (chart.hasAttribute("data-tj-chart")) chart.replaceChildren();
      }
      kept.push(roomSlideBlocksFilled(el.outerHTML));
    }
  }
  return kept;
}

const markedIn = (html: string): string => {
  if (!html.includes(KIT.MARK)) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.querySelector(`[${KIT.MARK}]`)?.getAttribute(KIT.MARK) ?? "";
};

/** Tinkjam's own clip in what was pasted, read as untrusted; null when it holds none. */
export function slideClipRead(data: Pick<SlidePasteData, "custom" | "html">): SlideClip | null {
  const raw = data.custom.trim() === "" ? markedIn(data.html) : data.custom;
  if (raw === "") return null;
  let said: unknown;
  try {
    said = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof said !== "object" || said === null) return null;
  const { tinkjam, kind, items } = { ...said } as Record<string, unknown>;
  if (tinkjam !== 1 || !Array.isArray(items)) return null;
  const strings = items.filter((item): item is string => typeof item === "string");
  if (kind === "slides") {
    const slides = strings
      .slice(0, ROOM_BOARD_MAX_SLIDES)
      .filter((page) => page.length <= ROOM_SLIDE_MAX_LENGTH && isBoardSlide(page));
    return slides.length === 0 ? null : { kind, items: slides };
  }
  if (kind !== "elements") return null;
  let length = 0;
  const within = strings.slice(0, ELEMENTS_MAX).filter((item) => {
    length += item.length;
    return length <= ELEMENTS_MAX_LENGTH;
  });
  const elements = slideClipElements(within);
  return elements.length === 0 ? null : { kind, items: elements };
}

interface Marks {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
}
type Run =
  | { readonly text: string; readonly marks: Marks; readonly href: string | null }
  | { readonly br: true };
interface ListItem {
  readonly runs: Array<Run>;
  readonly lists: Array<ListBlock>;
}
interface ListBlock {
  readonly kind: "list";
  readonly ordered: boolean;
  readonly items: Array<ListItem>;
}
/** Pasted text as the editor keeps it: paragraphs of runs, and lists. */
type SlideTextBlock = { readonly kind: "p"; readonly runs: ReadonlyArray<Run> } | ListBlock;

const PLAIN: Marks = { bold: false, italic: false, underline: false };
/** Dropped with all they hold: they run, load or ask for something, or show no text. */
const DROP =
  /^(script|style|template|noscript|head|title|meta|link|base|iframe|frame|frameset|object|embed|applet|svg|math|canvas|video|audio|picture|source|track|img|map|area|select|option|optgroup|textarea|input|button|datalist|dialog|portal)$/;
const BLOCK =
  /^(p|div|section|article|header|footer|main|aside|nav|h[1-6]|blockquote|pre|figure|figcaption|address|dl|dt|dd|table|thead|tbody|tfoot|tr|caption|hr|center|details|summary|form|fieldset|legend|body|html|li)$/;
const LIST = /^(ul|ol)$/;
const CELL = /^(td|th)$/;
const TEXT_MAX = 20_000;
const NODES_MAX = 20_000;
const LIST_DEPTH_MAX = 3;

const marksOf = (el: Element, outer: Marks): Marks => {
  const tag = el.tagName.toLowerCase();
  const style = el instanceof HTMLElement ? el.style : null;
  let bold = outer.bold || tag === "b" || tag === "strong" || /^h[1-6]$/.test(tag);
  const weight = style?.fontWeight ?? "";
  if (weight === "bold" || weight === "bolder" || Number(weight) >= 600) bold = true;
  else if (weight === "normal" || weight === "lighter" || Number(weight) > 0) bold = false;
  let italic = outer.italic || tag === "i" || tag === "em";
  const slant = style?.fontStyle ?? "";
  if (slant === "italic" || slant === "oblique") italic = true;
  else if (slant === "normal") italic = false;
  const lines = `${style?.textDecorationLine ?? ""} ${style?.textDecoration ?? ""}`;
  const underline = outer.underline || tag === "u" || tag === "ins" || lines.includes("underline");
  return { bold, italic, underline };
};

/**
 * Rich text pasted from another app, kept to what the editor itself writes: paragraphs, line
 * breaks, bold, italic, underline, links and lists. Every other tag, attribute, style and class
 * goes; text is taken as text, and a link only to an address `slideLinkAddress` allows.
 */
function slideRichBlocks(html: string): Array<SlideTextBlock> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: Array<SlideTextBlock> = [];
  // Emptied in place, so text after a list inside an inline element lands after the list.
  const runs: Array<Run> = [];
  let budget = TEXT_MAX;
  let nodes = 0;
  const hasText = (some: ReadonlyArray<Run>) =>
    some.some((run) => "text" in run && run.text.trim() !== "");
  const flush = () => {
    if (hasText(runs)) blocks.push({ kind: "p", runs: [...runs] });
    runs.length = 0;
  };
  const textOf = (node: Node, pre: boolean) => {
    const raw = node.textContent ?? "";
    const text = (pre ? raw : raw.replace(/\s+/g, " ")).slice(0, Math.max(0, budget));
    budget -= text.length;
    return text;
  };
  /** The runs of `node`, into `into`: block edges in it become line breaks. */
  const inline = (
    node: Node,
    marks: Marks,
    href: string | null,
    pre: boolean,
    into: Array<Run>,
    onList: ((el: Element) => void) | null,
  ) => {
    if (++nodes > NODES_MAX || budget <= 0) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = textOf(node, pre);
      if (!pre) {
        if (text !== "") into.push({ text, marks, href });
        return;
      }
      text.split("\n").forEach((line, index) => {
        if (index > 0) into.push({ br: true });
        if (line !== "") into.push({ text: line, marks, href });
      });
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName.toLowerCase();
    if (DROP.test(tag)) return;
    if (tag === "br") {
      into.push({ br: true });
      return;
    }
    if (LIST.test(tag) && onList !== null) {
      onList(node);
      return;
    }
    const block = BLOCK.test(tag) || LIST.test(tag);
    const own = marksOf(node, marks);
    const link = href ?? (tag === "a" ? slideLinkAddress(node.getAttribute("href") ?? "") : null);
    if (CELL.test(tag) && node.previousElementSibling !== null) {
      into.push({ text: " ", marks: PLAIN, href: null });
    }
    if (block && into.length > 0 && !("br" in (into.at(-1) ?? { br: true }))) {
      into.push({ br: true });
    }
    for (const child of Array.from(node.childNodes)) {
      inline(child, own, link, pre || tag === "pre", into, onList);
    }
    if (block && into.length > 0 && !("br" in (into.at(-1) ?? { br: true }))) {
      into.push({ br: true });
    }
  };
  const listOf = (el: Element, depth: number): ListBlock => {
    const list: ListBlock = { kind: "list", ordered: el.tagName === "OL", items: [] };
    const nest = (inner: Element) => {
      const last = list.items.at(-1) ?? { runs: [], lists: [] };
      if (list.items.length === 0) list.items.push(last);
      if (depth < LIST_DEPTH_MAX) last.lists.push(listOf(inner, depth + 1));
      else for (const child of Array.from(inner.children)) item(child, last);
    };
    const item = (child: Node, into: ListItem) =>
      inline(child, PLAIN, null, false, into.runs, (inner) => {
        if (depth < LIST_DEPTH_MAX) into.lists.push(listOf(inner, depth + 1));
        else for (const each of Array.from(inner.children)) item(each, into);
      });
    for (const child of Array.from(el.childNodes)) {
      if (child instanceof Element && child.tagName === "LI") {
        const one: ListItem = { runs: [], lists: [] };
        list.items.push(one);
        for (const inner of Array.from(child.childNodes)) item(inner, one);
      } else if (child instanceof Element && LIST.test(child.tagName.toLowerCase())) {
        nest(child);
      } else if ((child.textContent ?? "").trim() !== "") {
        const one: ListItem = { runs: [], lists: [] };
        list.items.push(one);
        item(child, one);
      }
    }
    return {
      ...list,
      items: list.items.filter((one) => one.lists.length > 0 || hasText(one.runs)),
    };
  };
  const walk = (node: Node, marks: Marks, href: string | null) => {
    if (budget <= 0 || nodes > NODES_MAX) return;
    if (
      !(node instanceof Element) ||
      !(BLOCK.test(node.tagName.toLowerCase()) || LIST.test(node.tagName.toLowerCase()))
    ) {
      inline(node, marks, href, false, runs, (el) => {
        flush();
        blocks.push(listOf(el, 1));
      });
      return;
    }
    nodes++;
    const tag = node.tagName.toLowerCase();
    if (LIST.test(tag)) {
      flush();
      blocks.push(listOf(node, 1));
      return;
    }
    flush();
    const own = marksOf(node, marks);
    if (tag === "pre") {
      for (const child of Array.from(node.childNodes)) inline(child, own, href, true, runs, null);
    } else {
      for (const child of Array.from(node.childNodes)) {
        if (CELL.test(child instanceof Element ? child.tagName.toLowerCase() : "")) {
          inline(child, own, href, false, runs, null);
        } else walk(child, own, href);
      }
    }
    flush();
  };
  walk(doc.body, PLAIN, null);
  flush();
  return blocks.filter((block) => block.kind === "p" || block.items.length > 0);
}

/** Tab-separated rows, as a spreadsheet copies cells, for pasting as lines of text. */
function slidePastedCells(text: string): Array<Array<string>> | null {
  const rows = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  if (!rows.some((row) => row.includes("\t"))) return null;
  return rows.map((row) => row.split("\t"));
}

const linkText = (address: string) =>
  address.replace(/^mailto:|^https?:\/\//, "").replace(/\/$/, "");

/** Plain text as the editor keeps it: a web address alone is a link, cells and lines are lines. */
function slideTextBlocks(text: string): Array<SlideTextBlock> {
  const typed = text.replace(/\r\n?/g, "\n").slice(0, TEXT_MAX).trim();
  if (typed === "") return [];
  if (!/\s/.test(typed) && /^(https?:\/\/|www\.)/i.test(typed)) {
    const address = slideLinkAddress(typed);
    if (address !== null) {
      return [{ kind: "p", runs: [{ text: linkText(typed), marks: PLAIN, href: address }] }];
    }
  }
  const cells = slidePastedCells(typed);
  const lines = cells === null ? typed.split("\n") : cells.map((row) => row.join(" "));
  const blocks: Array<SlideTextBlock> = [];
  let runs: Array<Run> = [];
  for (const line of [...lines, ""]) {
    if (line.trim() === "") {
      if (runs.length > 0) blocks.push({ kind: "p", runs });
      runs = [];
      continue;
    }
    if (runs.length > 0) runs.push({ br: true });
    runs.push({ text: line.replace(/[ \t]+/g, " "), marks: PLAIN, href: null });
  }
  return blocks;
}

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");

const runsHtml = (runs: ReadonlyArray<Run>): string => {
  let html = "";
  let open: string | null = null;
  let lineStart = true;
  const close = () => {
    if (open !== null) html += "</a>";
    open = null;
  };
  const kept = [...runs];
  while (kept.length > 0 && "br" in kept.at(-1)!) kept.pop();
  for (const [index, run] of kept.entries()) {
    if ("br" in run) {
      close();
      html += "<br>";
      lineStart = true;
      continue;
    }
    let text = run.text;
    if (lineStart) text = text.replace(/^ +/, "");
    const next = kept[index + 1];
    if (next === undefined || "br" in next) text = text.replace(/ +$/, "");
    if (text === "") continue;
    lineStart = text.endsWith(" ");
    if (run.href !== open) {
      close();
      if (run.href !== null) {
        html += `<a href="${escapeAttribute(run.href)}" target="_blank" rel="noopener noreferrer">`;
        open = run.href;
      }
    }
    const styles = [
      run.marks.bold ? "font-weight:700" : "",
      run.marks.italic ? "font-style:italic" : "",
      run.marks.underline ? "text-decoration-line:underline" : "",
    ].filter((style) => style !== "");
    html +=
      styles.length === 0
        ? escapeText(text)
        : `<span style="${styles.join(";")}">${escapeText(text)}</span>`;
  }
  close();
  return html;
};

const LIST_STYLE = "margin:0;padding-left:1.2em";
const listHtml = (list: ListBlock, depth: number, style: string): string => {
  const tag = list.ordered ? "ol" : "ul";
  const kind = list.ordered
    ? `;list-style-type:${["decimal", "lower-alpha", "lower-roman"][(depth - 1) % 3]}`
    : "";
  const items = list.items
    .map(
      (item) =>
        `<li>${runsHtml(item.runs)}${item.lists.map((inner) => listHtml(inner, depth + 1, LIST_STYLE)).join("")}</li>`,
    )
    .join("");
  return `<${tag} style="${style}${kind}">${items}</${tag}>`;
};

const PLACED = "position:absolute;left:0px;top:0px;width:960px;margin:0";
const THEMED_TEXT = "font-family:var(--tj-body);font-size:34px;line-height:1.4;color:var(--tj-ink)";
const OWN_TEXT =
  "font-family:'Instrument Sans',Arial,sans-serif;font-size:32px;line-height:1.35;color:#17141c";

/** One text box of these blocks, in the slide's own text style; null for none. */
function slideTextBoxHtml(blocks: ReadonlyArray<SlideTextBlock>, themed: boolean): string | null {
  const look = `${PLACED};${themed ? THEMED_TEXT : OWN_TEXT}`;
  const only = blocks.length === 1 ? blocks[0] : undefined;
  if (only === undefined && blocks.length === 0) return null;
  if (only?.kind === "p") return `<p style="${look}">${runsHtml(only.runs)}</p>`;
  if (only?.kind === "list") return listHtml(only, 1, `${look};padding-left:1.2em`);
  const inner = blocks
    .map((block) =>
      block.kind === "p"
        ? `<p style="margin:0 0 16px">${runsHtml(block.runs)}</p>`
        : listHtml(block, 1, "margin:0 0 16px;padding-left:1.2em"),
    )
    .join("");
  return `<div style="${look}">${inner}</div>`;
}

/** Whether some HTML is one table of a single column and nothing else, as a spreadsheet copies one. */
const oneColumnTable = (html: string): boolean => {
  if (!/<table[\s>]/i.test(html)) return false;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const tables = doc.querySelectorAll("table");
  const table = tables[0];
  if (tables.length !== 1 || table === undefined) return false;
  if (Array.from(table.rows).some((row) => row.cells.length > 1)) return false;
  for (const el of Array.from(doc.querySelectorAll("style, script, template"))) el.remove();
  return (doc.body.textContent ?? "").trim() === (table.textContent ?? "").trim();
};

/**
 * Cells copied from a spreadsheet, at least two columns or two rows of them, every row as long;
 * null for anything else.
 */
function slidePastedGrid(data: Pick<SlidePasteData, "html" | "text">): Array<Array<string>> | null {
  const text = data.text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  if (text.trim() === "" || text.length > TEXT_MAX) return null;
  if (!text.includes("\t") && !(text.includes("\n") && oneColumnTable(data.html))) return null;
  const rows = slideTables.grid(text);
  const cols = rows?.[0]?.length ?? 0;
  if (rows === null || (rows.length < 2 && cols < 2)) return null;
  // Without a table beside them, as a spreadsheet copies one, every row needs a first cell: lines
  // indented with tabs are not cells.
  const sheet = /<table[\s>]/i.test(data.html);
  if (!sheet && (cols < 2 || rows.some((row) => (row[0] ?? "").trim() === ""))) return null;
  if (rows.length > slideTables.ROWS_MAX || cols > slideTables.COLS_MAX) return null;
  return rows.every((row) => row.length === cols) ? rows : null;
}

/**
 * What another app put on the clipboard, as something new for the slide: cells from a
 * spreadsheet as a table, unless `plain` asks for text alone; otherwise a text box of its rich
 * text when it has some and `plain` is not asked for, else of its plain text. Null when it holds
 * no text.
 */
export function slidePastedBox(
  data: Pick<SlidePasteData, "html" | "text">,
  how: { readonly plain: boolean; readonly themed: boolean },
): string | null {
  const grid = how.plain ? null : slidePastedGrid(data);
  if (grid !== null) {
    return slideTables.html({
      ...slideTables.blank(grid.length, grid[0]?.length ?? 1),
      cells: grid.map((row) => row.map(slideTables.escape)),
    });
  }
  const rich = how.plain || data.html.trim() === "" ? [] : slideRichBlocks(data.html);
  return slideTextBoxHtml(rich.length > 0 ? rich : slideTextBlocks(data.text), how.themed);
}

const WEIGHTS: ReadonlyArray<SlideWeight> = [300, 400, 500, 600, 700, 800];

/**
 * The look of the one selected element, to put on others: its text's styles for text, and its
 * fill, border, shadow, corners and opacity for a shape or note. Null when there is none to take.
 */
export function slideStyleCopied(selection: SlideSelection | null): SlideStyleChange | null {
  if (selection === null || selection.count !== 1) return null;
  const { text, kind } = selection;
  const textLook: SlideStyleChange =
    text === null || (kind !== "text" && kind !== "note")
      ? {}
      : {
          size: text.size,
          weight:
            WEIGHTS.find(
              (weight) => weight >= Math.min(800, Math.round(text.weight / 100) * 100),
            ) ?? 400,
          italic: text.italic,
          underline: text.underline,
          strike: text.strike,
          ...(text.color === "" ? {} : { color: text.color }),
          ...(text.font.theme !== null
            ? { font: `var(--tj-${text.font.theme})` }
            : text.font.family === ""
              ? {}
              : { font: text.font.family }),
          align: text.align,
          lineHeight: text.lineHeight,
          letterSpacing: text.letterSpacing,
        };
  const shapeLook: SlideStyleChange =
    kind !== "shape" && kind !== "note"
      ? {}
      : {
          ...(selection.fill === null || selection.fill === "" ? {} : { fill: selection.fill }),
          ...(selection.gradient === null ? {} : { gradient: selection.gradient }),
          ...(selection.border === null
            ? {}
            : {
                borderWidth: selection.border.width,
                ...(selection.border.color === "" ? {} : { borderColor: selection.border.color }),
              }),
          ...(selection.shadow === null ? {} : { shadow: selection.shadow }),
          ...(selection.radius === null ? {} : { radius: selection.radius }),
          ...(selection.opacity === null ? {} : { opacity: selection.opacity }),
        };
  const look = { ...textLook, ...shapeLook };
  return Object.keys(look).length === 0 ? null : look;
}
