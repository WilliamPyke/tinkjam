import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";
import type { RoomChart } from "@t3tools/shared/roomSlideChart";
import { roomSlideChartKit } from "@t3tools/shared/roomSlideChart";
import { roomSlideTableKit } from "@t3tools/shared/roomSlideTable";
import {
  roomSlidePlayKit,
  type RoomSlidePlaySettings,
  roomSlidePlaySettingsOf,
} from "@t3tools/shared/roomSlidePlay";

import { boardSlideTitle } from "../boardSlide.logic";
import { slideArranged, slideFreeSpot } from "./slideArrange.logic";
import { type SlideTableState, slideChartOf, slideTableStateOf } from "./slideBlocks.logic";
import { type SlidePoll, slidePollFromText, slidePollKit } from "./slidePoll.logic";
import { slideBlockFrame } from "./slideBlockFrame";
import { slidePlayFrame } from "./slidePlayFrame";
import { slideClipKit } from "./slideClipKit";
import { slideCropKit } from "./slideCrop.logic";
import { slideEditPage } from "./slideEditFrame";
import { slideLayoutPromptWords } from "./slideLayouts";
import { slidePromptsFound, slidePromptsHidden, slideTypedLines } from "./slideLines";
import { slideProviderStillsHidden } from "./slideVideoStill";
import { slideMediaFrame } from "./slideMediaFrame";
import { slideGeometryKit } from "./slideGeometry.logic";
import { slideTransformFrame } from "./slideTransformFrame";
import { slideShapeKit } from "./slideShapes.logic";
import { type SlideBackdrop, slideGradientKit } from "./slideGradient.logic";
import {
  type SlideLineDash,
  type SlideLineHead,
  type SlideLineRoute,
  slideConnectorKit,
} from "./slideConnector.logic";
import { slideConnectorFrame } from "./slideConnectorFrame";
import { slideGuideFrame } from "./slideGuideFrame";
import { type SlideKeep, slideElementsMerged } from "./slideMerge.logic";
import { slidePageWithMotion } from "./slideMotionPage";
import {
  SLIDE_FONT_LINKS,
  slideFontFamilyOf,
  slideFontLinksDropped,
  slideFontLinksSync,
  slideLinkAddress,
  slideTextKit,
} from "./slideText.logic";

/** What tells the slide editor's messages from a slide page's own. */
export const SLIDE_EDIT_SOURCE = "tinkjam-slide-edit";
export const SLIDE_WIDTH = 1920;
export const SLIDE_HEIGHT = 1080;
export const SLIDE_FULL = "This slide is full. Remove something first.";
/** Room around the slide inside the editing frame, in slide pixels, so handles near an edge show. */
export const SLIDE_EDIT_MARGIN = 240;

/** The longest section a frame may send: more than a slide can hold, so the editor can say so. */
const SECTION_MAX_LENGTH = ROOM_SLIDE_MAX_LENGTH * 4;
const FRAME_REACH = 20_000;
const KEEP = "data-tj-keep";
const SCRIPT = "data-tj-script";

/** The board's paints, then white, ink and cobalt. */
export const SLIDE_PAINTS: ReadonlyArray<{ readonly name: string; readonly value: string }> = [
  { name: "Yellow", value: "#ffe58a" },
  { name: "Green", value: "#bfebc9" },
  { name: "Blue", value: "#bfdfff" },
  { name: "Pink", value: "#ffc9e0" },
  { name: "Purple", value: "#dcceff" },
  { name: "Grey", value: "#e6e5e1" },
  { name: "White", value: "#ffffff" },
  { name: "Ink", value: "#17141c" },
  { name: "Cobalt", value: "#2f5bea" },
];

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const SHAPES = slideShapeKit();
const GRADIENTS = slideGradientKit();
const CONNECTORS = slideConnectorKit();
// Nothing after `</html>`: a parser would move it into the body, and the page would grow each time.
const serialize = (doc: Document) => `<!doctype html>\n${doc.documentElement.outerHTML}`;
const sectionOf = (doc: Document): HTMLElement | null =>
  doc.body.querySelector(":scope > section") ?? doc.querySelector("section");

const RUNS_SCRIPT = /^(?:javascript|vbscript):/i;
/** Whether an attribute can run script: a handler, a frame's own page, or a script address. */
const runsScript = (name: string, value: string) =>
  /^on/i.test(name) ||
  name.toLowerCase() === "srcdoc" ||
  RUNS_SCRIPT.test(value.replace(/[\p{Cc}\s]+/gu, ""));

const everyElement = (root: Element) => [root, ...Array.from(root.querySelectorAll("*"))];

/** The attributes in a slide's section that could run script, in order, and its scripts. */
function keptParts(section: Element) {
  const attributes: Array<ReadonlyArray<readonly [string, string]>> = [];
  const scripts: Array<Element> = [];
  for (const el of everyElement(section)) {
    if (el.tagName === "SCRIPT") {
      scripts.push(el);
      continue;
    }
    const risky = el
      .getAttributeNames()
      .filter((name) => runsScript(name, el.getAttribute(name) ?? ""))
      .map((name) => [name, el.getAttribute(name) ?? ""] as const);
    if (risky.length > 0) attributes.push(risky);
  }
  return { attributes, scripts };
}

/**
 * A slide's section as the editor's frame shows it: its scripts become inert placeholders and its
 * script-running attributes are taken off, each marked so the stored page gets them back as they
 * were (`slidePageWithSection`).
 */
function editableSection(section: Element) {
  let attributeIndex = 0;
  let scriptIndex = 0;
  for (const el of everyElement(section)) {
    if (el.tagName === "SCRIPT") {
      const holder = el.ownerDocument.createElement("template");
      holder.setAttribute(SCRIPT, String(scriptIndex++));
      el.replaceWith(holder);
      continue;
    }
    const risky = el
      .getAttributeNames()
      .filter((name) => runsScript(name, el.getAttribute(name) ?? ""));
    if (risky.length === 0) continue;
    for (const name of risky) el.removeAttribute(name);
    el.setAttribute(KEEP, String(attributeIndex++));
  }
}

/** Takes away whatever could run script anywhere in a page or a part of one. */
function disarm(root: Element) {
  for (const script of Array.from(root.querySelectorAll("script"))) script.remove();
  for (const el of everyElement(root)) {
    for (const name of el.getAttributeNames()) {
      if (runsScript(name, el.getAttribute(name) ?? "")) el.removeAttribute(name);
    }
  }
}

const FRAME_STYLE = `html,body{margin:0!important;padding:0!important;overflow:hidden!important}
body>section{position:relative;width:${SLIDE_WIDTH}px;height:${SLIDE_HEIGHT}px;overflow:hidden;margin:0}`;
const EDIT_STYLE = `html{color-scheme:light!important;background:transparent!important}
body{-webkit-user-select:none;user-select:none;background:transparent!important;padding:${SLIDE_EDIT_MARGIN}px!important}
section,section *{cursor:inherit!important;pointer-events:auto!important}
[contenteditable]{-webkit-user-select:text!important;user-select:text!important;cursor:text!important;outline:none!important}
[data-tj-prompt]:not(:focus-within){opacity:.45}`;

function quietHead(doc: Document, policy: string, style: string) {
  for (const meta of Array.from(doc.querySelectorAll("meta[http-equiv], base"))) meta.remove();
  const csp = doc.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute("content", policy);
  const css = doc.createElement("style");
  css.textContent = style;
  doc.head.prepend(csp, css);
}

/**
 * The page a slide's editing frame loads: the stored page with every script and handler taken
 * away, a policy that lets only our own script run (its `nonce`), and that script after it.
 */
export function slideEditDocument(body: string, nonce: string): string {
  const doc = parse(body);
  const section = sectionOf(doc);
  if (section !== null) {
    slideTypedLines(section);
    slidePromptsFound(section, slideLayoutPromptWords());
    slideProviderStillsHidden(section);
    editableSection(section);
  }
  disarm(doc.documentElement);
  quietHead(
    doc,
    `script-src 'nonce-${nonce}'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`,
    `${FRAME_STYLE}\n${EDIT_STYLE}`,
  );
  const script = doc.createElement("script");
  script.setAttribute("nonce", nonce);
  script.textContent = `try{(${slideEditPage.toString()})(${JSON.stringify({
    source: SLIDE_EDIT_SOURCE,
    htmlMax: SECTION_MAX_LENGTH,
    width: SLIDE_WIDTH,
    height: SLIDE_HEIGHT,
    fonts: SLIDE_FONT_LINKS,
  })},${slideArranged.toString()},${slideTextKit.toString()},${slideBlockFrame.toString()},${roomSlideTableKit.toString()},${roomSlideChartKit.toString()},${slideClipKit.toString()},${slideTypedLines.toString()},${slideFreeSpot.toString()},${slideMediaFrame.toString()},${slideCropKit.toString()},${slideGeometryKit.toString()},${slideTransformFrame.toString()},${slideShapeKit.toString()},${slideGradientKit.toString()},${slideConnectorKit.toString()},${slideConnectorFrame.toString()},${slideGuideFrame.toString()},${slidePollKit.toString()},${slidePlayFrame.toString()},${roomSlidePlayKit.toString()})}catch(error){}`;
  doc.body.append(script);
  return serialize(doc);
}

/** A slide's section as `slideEditDocument` shows it, for the frame to swap in without reloading. */
export function slideEditSection(body: string): string {
  const section = sectionOf(parse(body));
  if (section === null) return "";
  slideTypedLines(section);
  slidePromptsFound(section, slideLayoutPromptWords());
  slideProviderStillsHidden(section);
  editableSection(section);
  disarm(section);
  return section.outerHTML;
}

/**
 * A slide's page without its section, name and notes, to tell whether two versions differ only in
 * what the editing frame can take in without loading again.
 */
export function slideFrame(body: string): string {
  const doc = parse(body);
  sectionOf(doc)?.replaceWith(doc.createElement("section"));
  for (const extra of Array.from(doc.querySelectorAll('title, meta[name="tinkjam-notes" i]'))) {
    extra.remove();
  }
  // The frame loads the fonts its section uses by itself.
  slideFontLinksDropped(doc.head);
  return serialize(doc);
}

/** A slide's page with no script at all and nothing able to run one, for a still picture of it. */
export function slideStillDocument(body: string): string {
  const doc = parse(body);
  const section = sectionOf(doc);
  if (section !== null) {
    slideTypedLines(section);
    slidePromptsFound(section, slideLayoutPromptWords());
    slidePromptsHidden(section, true);
    slideProviderStillsHidden(section);
  }
  disarm(doc.documentElement);
  // After the slide, a slow font sheet holds back nothing that is drawn.
  for (const sheet of Array.from(
    doc.head.querySelectorAll('link[rel="stylesheet"][href^="http"]'),
  )) {
    doc.body.append(sheet);
  }
  quietHead(
    doc,
    "script-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'",
    FRAME_STYLE,
  );
  return serialize(doc);
}

/**
 * A slide's page for playing its animations in the editor: none of its own scripts or handlers,
 * only the motion script, which the policy lets run by its `nonce`.
 */
export function slidePreviewDocument(body: string, nonce: string): string {
  const doc = parse(body);
  const section = sectionOf(doc);
  if (section !== null) {
    slideTypedLines(section);
    slidePromptsFound(section, slideLayoutPromptWords());
    slidePromptsHidden(section);
    slideProviderStillsHidden(section);
  }
  disarm(doc.documentElement);
  quietHead(
    doc,
    `script-src 'nonce-${nonce}'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`,
    `${FRAME_STYLE}
html{color-scheme:light}`,
  );
  const page = slidePageWithMotion(serialize(doc), { play: "preview" });
  const at = page.lastIndexOf("<script>try{");
  return at < 0 ? page : `${page.slice(0, at)}<script nonce="${nonce}">${page.slice(at + 8)}`;
}

/**
 * The page to store when the editor's frame sends a new section: `base` (the page the frame's
 * section came from) with that section in place of its own. What the frame sent is read as
 * untrusted: scripts, handlers and script addresses are dropped, and only what `base` itself had
 * comes back, where its markers say. Null when the frame sent something other than one section.
 */
export function slidePageWithSection(base: string, sectionHtml: string): string | null {
  const doc = parse(base);
  const own = sectionOf(doc);
  if (own === null) return null;
  const kept = keptParts(own);
  const sent = parse(`<!doctype html><html><head></head><body>${sectionHtml}</body></html>`);
  const next = sent.body.firstElementChild;
  if (next === null || next.tagName !== "SECTION" || sent.body.children.length !== 1) return null;
  disarm(next);
  const restored = new Set<number>();
  for (const el of everyElement(next)) {
    const scriptIndex = el.getAttribute(SCRIPT);
    if (el.tagName === "TEMPLATE" && scriptIndex !== null) {
      const script = kept.scripts[Number(scriptIndex)];
      if (script === undefined || restored.has(Number(scriptIndex))) el.remove();
      else {
        restored.add(Number(scriptIndex));
        el.replaceWith(doc.importNode(script, true));
      }
      continue;
    }
    const keepIndex = el.getAttribute(KEEP);
    el.removeAttribute(KEEP);
    el.removeAttribute(SCRIPT);
    if (keepIndex === null) continue;
    for (const [name, value] of kept.attributes[Number(keepIndex)] ?? []) {
      el.setAttribute(name, value);
    }
  }
  const placed = doc.importNode(next, true);
  own.replaceWith(placed);
  slideFontLinksSync(doc, placed);
  return serialize(doc);
}

/** Whether a page fits in a slide. */
export const slideFits = (body: string) => body.length <= ROOM_SLIDE_MAX_LENGTH;

const escapeAttribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Longhands, since a shorthand with var() in it loses its parts when one is changed alone.
const THEMED_BOX_FONT =
  "font-weight:500;font-size:34px;line-height:1.28;font-family:var(--tj-body)";

export type SlideInsertKind = "text" | "note" | "rectangle" | "ellipse" | "line" | "arrow";

/**
 * A new element for a slide, with inline styles only; the frame puts it in the middle. A note in a
 * themed slide takes the theme's body font, and a shape its colour, so a change of theme restyles
 * them.
 */
export function slideInsertHtml(kind: SlideInsertKind, themed = false): string {
  if (kind === "line" || kind === "arrow") {
    const tip =
      kind === "arrow"
        ? `<path data-tj-tip="504" data-tj-tip-y="24" d="M504 24L480 35L480 13Z" fill="#17141c"/>`
        : "";
    const end = kind === "arrow" ? 490 : 504;
    return `<svg data-tj-line="" width="528" height="48" viewBox="0 0 528 48" style="position:absolute;left:0px;top:0px;width:528px;height:48px;overflow:visible"><line x1="24" y1="24" x2="${end}" y2="24" stroke="transparent" stroke-width="24"/><line x1="24" y1="24" x2="${end}" y2="24" stroke="#17141c" stroke-width="6" stroke-linecap="round"/>${tip}</svg>`;
  }
  if (kind === "text") {
    return `<p style="position:absolute;left:0px;top:0px;width:720px;margin:0;font:400 32px/1.35 'Instrument Sans',Arial,sans-serif;color:#17141c">Text</p>`;
  }
  if (kind === "note") {
    return `<div style="position:absolute;left:0px;top:0px;box-sizing:border-box;width:380px;padding:32px;margin:0;border-radius:8px;background:#ffe58a;box-shadow:0 2px 4px rgba(0,0,0,0.06),0 10px 22px -8px rgba(0,0,0,0.18);color:#1f1d1a;${themed ? THEMED_BOX_FONT : "font:500 34px/1.28 'Instrument Sans',Arial,sans-serif"}">Note</div>`;
  }
  return `<div data-tj-shape="${kind}" style="position:absolute;left:0px;top:0px;width:${kind === "ellipse" ? 320 : 480}px;height:320px;margin:0;border-radius:${kind === "ellipse" ? "50%" : "24px"};background:${themed ? "var(--tj-note-3)" : "#bfdfff"}"></div>`;
}

const IMAGE_ADDRESS_MAX_LENGTH = 2_048;

/** An image address someone typed, when it is an `https:` address; anything else is null. */
export function slideImageAddress(text: string): string | null {
  const address = text.trim();
  if (address.length > IMAGE_ADDRESS_MAX_LENGTH || !/^https?:\/\//i.test(address)) return null;
  try {
    const url = new URL(address);
    // Plain `http:` only from this computer, as a board host run for testing answers.
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.hostname !== "" && (url.protocol === "https:" || (url.protocol === "http:" && local))
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** An image for a slide at most `width` wide, kept to its own shape. */
export function slideImageHtml(
  address: string,
  natural: { readonly width: number; readonly height: number },
): string | null {
  const url = slideImageAddress(address);
  if (url === null) return null;
  const ratio = natural.width > 0 && natural.height > 0 ? natural.height / natural.width : 0.5625;
  const width = Math.round(Math.min(960, natural.width > 0 ? natural.width : 960, 720 / ratio));
  return `<img src="${escapeAttribute(url)}" alt="" style="position:absolute;left:0px;top:0px;width:${width}px;height:${Math.round(width * ratio)}px;margin:0;object-fit:cover">`;
}

export type SlideElementKind =
  | "text"
  | "note"
  | "shape"
  | "image"
  | "line"
  | "group"
  | "table"
  | "chart"
  | "poll"
  | "play"
  | "icon"
  | "video"
  | "other"
  | "many";
export type SlideAlign = "left" | "center" | "right" | "justify";
export type SlideVerticalAlign = "top" | "middle" | "bottom";
export type SlideList = "none" | "bullets" | "numbers";
export type SlideSizing = "auto-width" | "auto-height" | "fixed";

/** What is selected in the frame: enough for the panel, read from the frame and checked. */
export interface SlideSelection {
  readonly count: number;
  readonly kind: SlideElementKind | null;
  readonly editing: boolean;
  /** Whether words typed in the text being edited are not on the slide yet. */
  readonly typed: boolean;
  /** Whether a group is open for editing what is inside it. */
  readonly inGroup: boolean;
  /** The selected elements as indexes among the section's children (a group's, inside one). */
  readonly indexes: ReadonlyArray<number>;
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly text: {
    readonly size: number;
    readonly weight: number;
    readonly italic: boolean;
    readonly underline: boolean;
    readonly strike: boolean;
    /** `#rrggbb`, or empty when it cannot be told. */
    readonly color: string;
    /** The first family it is set in; `theme` when that is the theme's heading or body font. */
    readonly font: { readonly family: string; readonly theme: "heading" | "body" | null };
    /** The address of the link at the cursor, or in the element; null for none. */
    readonly link: string | null;
    readonly align: SlideAlign;
    readonly valign: SlideVerticalAlign;
    /** Space after each list item or paragraph; null where the text has only one. */
    readonly paragraph: number | null;
    readonly lineHeight: number;
    readonly letterSpacing: number;
    /** Null where the element's markup is too rich to turn into a list and back. */
    readonly list: SlideList | null;
    readonly sizing: SlideSizing;
  } | null;
  /** `#rrggbb`, empty for none, or null where fill does not apply. A line's colour. */
  readonly fill: string | null;
  readonly border: { readonly color: string; readonly width: number } | null;
  readonly shadow: boolean | null;
  readonly radius: number | null;
  readonly rotation: number | null;
  /** 0 to 100. */
  readonly opacity: number | null;
  readonly flip: { readonly x: boolean; readonly y: boolean };
  readonly image: { readonly fit: "cover" | "contain"; readonly src: string } | null;
  readonly line: {
    readonly width: number;
    readonly arrow: boolean;
    readonly route: SlideLineRoute;
    readonly headA: SlideLineHead;
    readonly headB: SlideLineHead;
    readonly dash: SlideLineDash;
    readonly label: string;
  } | null;
  readonly locked: boolean;
  readonly hidden: boolean;
  /** The slide's own background, `#rrggbb` or empty. */
  readonly background: string;
  /** A note's or shape's gradient fill, as CSS; null for none. */
  readonly gradient: string | null;
  /** The slide's own background in full: its colour, gradient and picture. */
  readonly backdrop: SlideBackdrop;
  readonly table: SlideTableState | null;
  readonly chart: RoomChart | null;
  readonly poll?: SlidePoll | null;
  /** A selected interactive piece's settings. */
  readonly play?: RoomSlidePlaySettings | null;
  /** About a selected image, icon or video; null for anything else. */
  readonly media: SlideMediaState | null;
}

/** What the Design panel shows of a selected image, icon or video. */
export interface SlideMediaState {
  /** Its description for screen readers; empty when it has none. */
  readonly alt: string;
  /** An image's crop: whether it can be cropped, is, and whether crop mode is on and how far in. */
  readonly crop: {
    readonly can: boolean;
    readonly cropped: boolean;
    readonly cropping: boolean;
    readonly zoom: number;
  } | null;
  readonly shape: "rectangle" | "rounded" | "circle" | null;
  /** A video's stored address (`roomSlideVideoOf` reads it) and whether it plays by itself. */
  readonly video: { readonly address: string; readonly autoplay: boolean } | null;
}

export type SlideFrameMessage =
  | { readonly type: "ready" | "undo" | "redo" | "full" | "link" }
  /** Guides moved or taken off on the slide, for the deck. */
  | {
      readonly type: "guides";
      readonly xs: ReadonlyArray<number>;
      readonly ys: ReadonlyArray<number>;
    }
  /**
   * A paste on the slide. `data` is what the clipboard held, when the browser let the frame read
   * it; `plain` asks for its text alone.
   */
  | {
      readonly type: "paste";
      readonly plain: boolean;
      readonly data: {
        readonly custom: string;
        readonly html: string;
        readonly text: string;
      } | null;
    }
  | { readonly type: "section"; readonly html: string; readonly tag: string | null }
  | { readonly type: "copy"; readonly html: string }
  /** An image file pasted or dropped on the slide; null when what was dropped was no image. */
  | { readonly type: "picture"; readonly file: Blob | null }
  | { readonly type: "selection"; readonly selection: SlideSelection }
  | { readonly type: "menu"; readonly x: number; readonly y: number; readonly on: boolean }
  | {
      readonly type: "wheel";
      readonly dx: number;
      readonly dy: number;
      readonly zoom: boolean;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "pan"; readonly dx: number; readonly dy: number }
  /** Where the ghost of an element was dragged for "move it here", from where it is now. */
  | { readonly type: "ghost"; readonly x: number; readonly y: number; readonly kept: boolean }
  /** The element under a spot the editor asked about, as an index among the slide's; null for none. */
  | { readonly type: "hit"; readonly x: number; readonly y: number; readonly index: number | null }
  /** The pointer over the frame in slide pixels, null once it left; the selection's box mid-move. */
  | {
      readonly type: "pointer";
      readonly at: { readonly x: number; readonly y: number } | null;
      readonly box: SlideSelection["box"];
    }
  | {
      readonly type: "unheard";
      readonly key: string;
      readonly shift: boolean;
      readonly mod: boolean;
      readonly alt: boolean;
    };

const KINDS: ReadonlyArray<SlideElementKind> = [
  "text",
  "note",
  "shape",
  "image",
  "line",
  "group",
  "table",
  "chart",
  "poll",
  "play",
  "icon",
  "video",
  "other",
  "many",
];

const colorOf = (value: unknown): string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "";

const numberIn = (value: unknown, least: number, most: number): number | null =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(most, Math.max(least, value))
    : null;

const recordOf = (value: unknown): Readonly<Record<string, unknown>> | null =>
  typeof value === "object" && value !== null ? { ...value } : null;

const oneOf = <Value extends string>(list: ReadonlyArray<Value>, value: unknown): Value | null =>
  list.find((known) => known === value) ?? null;

function selectionOf(said: Readonly<Record<string, unknown>>): SlideSelection | null {
  const count = numberIn(said.count, 0, 10_000);
  if (count === null) return null;
  const kind = oneOf(KINDS, said.kind);
  const box = recordOf(said.box);
  const boxed =
    box === null
      ? null
      : {
          x: numberIn(box.x, -FRAME_REACH, FRAME_REACH),
          y: numberIn(box.y, -FRAME_REACH, FRAME_REACH),
          width: numberIn(box.width, 0, FRAME_REACH),
          height: numberIn(box.height, 0, FRAME_REACH),
        };
  const text = recordOf(said.text);
  const size = text === null ? null : numberIn(text.size, 1, 2_000);
  const font = recordOf(text?.font);
  const family = typeof font?.family === "string" ? font.family.slice(0, 100) : "";
  const weight = text === null ? null : numberIn(text.weight, 1, 1_000);
  const border = recordOf(said.border);
  const flip = recordOf(said.flip);
  const image = recordOf(said.image);
  const line = recordOf(said.line);
  const src = typeof image?.src === "string" ? slideImageAddress(image.src) : null;
  const indexes = Array.isArray(said.indexes)
    ? said.indexes
        .slice(0, 500)
        .filter(
          (index): index is number =>
            typeof index === "number" && Number.isInteger(index) && index >= 0 && index < 10_000,
        )
    : [];
  const poll = slidePollFromText(typeof said.poll === "string" ? said.poll : null);
  const pieceAttributes = recordOf(said.play);
  const play =
    pieceAttributes === null
      ? null
      : roomSlidePlaySettingsOf((name) => {
          const value = pieceAttributes[name];
          return typeof value === "string" ? value : null;
        });
  return {
    count: Math.round(count),
    kind: count === 0 ? null : kind,
    editing: said.editing === true,
    typed: said.typed === true,
    inGroup: said.inGroup === true,
    indexes,
    box:
      boxed === null ||
      boxed.x === null ||
      boxed.y === null ||
      boxed.width === null ||
      boxed.height === null
        ? null
        : { x: boxed.x, y: boxed.y, width: boxed.width, height: boxed.height },
    text:
      text === null || size === null || weight === null
        ? null
        : {
            size: Math.round(size * 10) / 10,
            weight: Math.round(weight),
            italic: text.italic === true,
            underline: text.underline === true,
            strike: text.strike === true,
            color: colorOf(text.color),
            font: {
              family: slideFontFamilyOf(family).replace(/[^\p{L}\p{N} _-]/gu, ""),
              theme: oneOf(["heading", "body"] as const, font?.theme),
            },
            link:
              typeof text.link === "string" && text.link.length <= 2_048
                ? slideLinkAddress(text.link)
                : null,
            align: oneOf(["center", "right", "justify"] as const, text.align) ?? "left",
            valign: oneOf(["middle", "bottom"] as const, text.valign) ?? "top",
            paragraph: text.paragraph === null ? null : numberIn(text.paragraph, 0, 400),
            lineHeight: Math.round((numberIn(text.lineHeight, 0.5, 4) ?? 1.2) * 100) / 100,
            letterSpacing: Math.round((numberIn(text.letterSpacing, -50, 200) ?? 0) * 10) / 10,
            list: oneOf(["none", "bullets", "numbers"] as const, text.list),
            sizing: oneOf(["auto-width", "auto-height", "fixed"] as const, text.sizing) ?? "fixed",
          },
    fill: said.fill === null || said.fill === undefined ? null : colorOf(said.fill),
    border:
      border === null
        ? null
        : { color: colorOf(border.color), width: Math.round(numberIn(border.width, 0, 200) ?? 0) },
    shadow: typeof said.shadow === "boolean" ? said.shadow : null,
    radius: numberIn(said.radius, 0, 2_000),
    rotation: numberIn(said.rotation, -360, 360),
    opacity: numberIn(said.opacity, 0, 100),
    flip: { x: flip?.x === true, y: flip?.y === true },
    image:
      image === null
        ? null
        : { fit: image.fit === "contain" ? "contain" : "cover", src: src ?? "" },
    line:
      line === null
        ? null
        : {
            width: Math.round(numberIn(line.width, 1, 80) ?? 6),
            arrow: line.arrow === true,
            route: CONNECTORS.oneOf(CONNECTORS.ROUTES, line.route) ?? "straight",
            headA: CONNECTORS.oneOf(CONNECTORS.HEADS, line.headA) ?? "none",
            headB:
              CONNECTORS.oneOf(CONNECTORS.HEADS, line.headB) ??
              (line.arrow === true ? "arrow" : "none"),
            dash: CONNECTORS.oneOf(CONNECTORS.DASHES, line.dash) ?? "solid",
            label: typeof line.label === "string" ? line.label.slice(0, 120) : "",
          },
    locked: said.locked === true,
    hidden: said.hidden === true,
    background: colorOf(said.background),
    gradient: (() => {
      const found = GRADIENTS.parse(typeof said.gradient === "string" ? said.gradient : null);
      return found === null ? null : GRADIENTS.css(found);
    })(),
    backdrop: GRADIENTS.backdropFrom(said.backdrop) ?? { color: "", gradient: null, image: null },
    table: slideTableStateOf(said.table),
    chart: slideChartOf(said.chart),
    ...(poll === null ? {} : { poll }),
    ...(play === null ? {} : { play }),
    media: mediaOf(said.media),
  };
}

function mediaOf(value: unknown): SlideMediaState | null {
  const said = recordOf(value);
  if (said === null) return null;
  const crop = recordOf(said.crop);
  const video = recordOf(said.video);
  return {
    alt: typeof said.alt === "string" ? said.alt.slice(0, 1_000) : "",
    crop:
      crop === null
        ? null
        : {
            can: crop.can === true,
            cropped: crop.cropped === true,
            cropping: crop.cropping === true,
            zoom: numberIn(crop.zoom, 1, 5) ?? 1,
          },
    shape: oneOf(["rectangle", "rounded", "circle"] as const, said.shape),
    video:
      video === null || typeof video.address !== "string"
        ? null
        : { address: video.address.slice(0, 2_100), autoplay: video.autoplay === true },
  };
}

const KEY_MAX_LENGTH = 20;

/**
 * What the editing frame posted, read as untrusted: every field is checked and capped, nothing is
 * evaluated, and anything else is null.
 */
export function slideFrameMessage(data: unknown): SlideFrameMessage | null {
  const said = recordOf(data);
  if (said === null || said.source !== SLIDE_EDIT_SOURCE) return null;
  const { type } = said;
  if (
    type === "ready" ||
    type === "undo" ||
    type === "redo" ||
    type === "full" ||
    type === "link"
  ) {
    return { type };
  }
  if (type === "paste") {
    const form = (value: unknown) =>
      typeof value === "string" && value.length <= SECTION_MAX_LENGTH * 10 ? value : "";
    const data =
      typeof said.html === "string" || typeof said.text === "string"
        ? { custom: form(said.custom), html: form(said.html), text: form(said.text) }
        : null;
    return { type, plain: said.plain === true, data };
  }
  if (type === "section" || type === "copy") {
    if (typeof said.html !== "string" || said.html.length > SECTION_MAX_LENGTH) return null;
    if (type === "copy") return { type, html: said.html };
    const tag = typeof said.tag === "string" && said.tag.length <= 80 ? said.tag : null;
    return { type, html: said.html, tag };
  }
  if (type === "picture") {
    return { type, file: said.file instanceof Blob ? said.file : null };
  }
  if (type === "menu") {
    const x = numberIn(said.x, -FRAME_REACH, FRAME_REACH);
    const y = numberIn(said.y, -FRAME_REACH, FRAME_REACH);
    return x === null || y === null ? null : { type, x, y, on: said.on === true };
  }
  if (type === "wheel") {
    const dx = numberIn(said.dx, -FRAME_REACH, FRAME_REACH);
    const dy = numberIn(said.dy, -FRAME_REACH, FRAME_REACH);
    const x = numberIn(said.x, -FRAME_REACH, FRAME_REACH);
    const y = numberIn(said.y, -FRAME_REACH, FRAME_REACH);
    return dx === null || dy === null || x === null || y === null
      ? null
      : { type, dx, dy, x, y, zoom: said.zoom === true };
  }
  if (type === "pan") {
    const dx = numberIn(said.dx, -FRAME_REACH, FRAME_REACH);
    const dy = numberIn(said.dy, -FRAME_REACH, FRAME_REACH);
    return dx === null || dy === null ? null : { type, dx, dy };
  }
  if (type === "ghost") {
    const x = numberIn(said.x, -4_000, 4_000);
    const y = numberIn(said.y, -4_000, 4_000);
    return x === null || y === null
      ? null
      : { type, x: Math.round(x), y: Math.round(y), kept: said.kept === true };
  }
  if (type === "hit") {
    const x = numberIn(said.x, -FRAME_REACH, FRAME_REACH);
    const y = numberIn(said.y, -FRAME_REACH, FRAME_REACH);
    const index =
      Number.isInteger(said.index) && Number(said.index) >= 0 && Number(said.index) <= 9_999
        ? Number(said.index)
        : null;
    return x === null || y === null ? null : { type, x, y, index };
  }
  if (type === "guides") {
    const read = (value: unknown) =>
      Array.isArray(value)
        ? value.slice(0, 40).filter((n): n is number => typeof n === "number" && Number.isFinite(n))
        : [];
    return { type, xs: read(said.xs), ys: read(said.ys) };
  }
  if (type === "pointer") {
    const x = numberIn(said.x, -FRAME_REACH, FRAME_REACH);
    const y = numberIn(said.y, -FRAME_REACH, FRAME_REACH);
    const box = recordOf(said.box);
    const left = numberIn(box?.x, -FRAME_REACH, FRAME_REACH);
    const top = numberIn(box?.y, -FRAME_REACH, FRAME_REACH);
    const width = numberIn(box?.width, 0, FRAME_REACH);
    const height = numberIn(box?.height, 0, FRAME_REACH);
    return {
      type,
      at: x === null || y === null ? null : { x, y },
      box:
        left === null || top === null || width === null || height === null
          ? null
          : { x: left, y: top, width, height },
    };
  }
  if (type === "unheard") {
    return typeof said.key === "string" && said.key.length <= KEY_MAX_LENGTH
      ? {
          type,
          key: said.key,
          shift: said.shift === true,
          mod: said.mod === true,
          alt: said.alt === true,
        }
      : null;
  }
  if (type !== "selection") return null;
  const selection = selectionOf(said);
  return selection === null ? null : { type, selection };
}

/** One of a slide's elements, as the Layers list shows it. */
export interface SlideLayer {
  /** Its index among the section's children, as the editing frame and motion address it. */
  readonly index: number;
  readonly label: string;
  /** Whether `label` is a name someone gave it. */
  readonly named: boolean;
  readonly kind: "text" | "image" | "icon" | "video" | "line" | "group" | "shape";
  readonly locked: boolean;
  readonly hidden: boolean;
}

const LAYER_SKIP = /^(template|style|script|meta|link|title|noscript|base)$/;
const LABEL_MAX_LENGTH = 40;

/** A slide's elements, the top-most last, as they stand in its page. */
export function slideLayersOf(body: string): Array<SlideLayer> {
  const section = sectionOf(parse(body));
  if (section === null) return [];
  return Array.from(section.children).flatMap((el, index) => {
    const tag = el.localName.toLowerCase();
    if (LAYER_SKIP.test(tag)) return [];
    const name = (el.getAttribute("data-tj-name") ?? "").replace(/\s+/g, " ").trim();
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const pieces: Array<string> = [];
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.parentElement?.closest("style, script, template") == null) {
        pieces.push(node.textContent ?? "");
      }
    }
    const words = pieces.join(" ").replace(/\s+/g, " ").trim();
    const clipped =
      words.length > LABEL_MAX_LENGTH
        ? `${words.slice(0, LABEL_MAX_LENGTH - 1).trimEnd()}…`
        : words;
    const shapeName = SHAPES.nameOf(el);
    const kind: SlideLayer["kind"] = el.hasAttribute("data-tj-group")
      ? "group"
      : el.hasAttribute("data-tj-line")
        ? "line"
        : el.hasAttribute("data-tj-video")
          ? "video"
          : tag === "svg" && el.hasAttribute("data-tj-icon")
            ? "icon"
            : tag === "img" ||
                tag === "picture" ||
                tag === "video" ||
                el.querySelector("img") !== null
              ? "image"
              : words !== "" && tag !== "svg" && shapeName === null
                ? "text"
                : "shape";
    const fallback =
      kind === "group"
        ? "Group"
        : kind === "line"
          ? el.getAttribute("data-tj-route") === "elbow"
            ? "Elbow line"
            : el.getAttribute("data-tj-route") === "curve"
              ? "Curved line"
              : el.querySelector("[data-tj-tip]") === null &&
                  el.getAttribute("data-tj-head-b") !== "arrow"
                ? "Line"
                : "Arrow"
          : kind === "image"
            ? "Image"
            : kind === "icon"
              ? "Icon"
              : kind === "video"
                ? "Video"
                : kind === "text" || (shapeName !== null && words !== "")
                  ? clipped
                  : tag === "svg"
                    ? "Shape"
                    : (shapeName ??
                      (/^50%/.test((el as HTMLElement).style.borderRadius)
                        ? "Ellipse"
                        : "Rectangle"));
    // Text a layout, agent or import named follows its words; a name the person typed stays.
    const shownName =
      name !== "" && (kind !== "text" || el.hasAttribute("data-tj-named")) ? name : "";
    return [
      {
        index,
        label: shownName === "" ? fallback : shownName.slice(0, 60),
        named: shownName !== "",
        kind,
        locked: el.hasAttribute("data-tj-lock"),
        hidden: el.hasAttribute("data-tj-hide"),
      },
    ];
  });
}

/** The page with its `<section>` changed by `edit`; null when it has none. */
function pageWithEditedSection(
  body: string,
  edit: (section: HTMLElement, doc: Document) => void,
): string | null {
  const doc = parse(body);
  const section = sectionOf(doc);
  if (section === null) return null;
  edit(section, doc);
  return serialize(doc);
}

/** Marks the slide to be left out when presenting, or not. */
export const slideSkipSet = (body: string, skip: boolean) =>
  pageWithEditedSection(body, (section) => {
    if (skip) section.setAttribute("data-tj-skip", "");
    else section.removeAttribute("data-tj-skip");
  });

const NAMED = "data-tj-named";

/** The name someone typed for the slide; empty when it goes by its heading. */
export const slideNameOf = (body: string) => {
  const title = parse(body).head.querySelector("title");
  return title?.hasAttribute(NAMED) === true ? (title.textContent ?? "").trim() : "";
};

/** The page with its `<title>` set to this text, marked as typed or not. */
const withTitle = (body: string, text: string, typed: boolean) =>
  pageWithEditedSection(body, (_section, doc) => {
    let title = doc.head.querySelector("title");
    if (title === null) {
      title = doc.createElement("title");
      doc.head.append(title);
    }
    title.textContent = text;
    title.toggleAttribute(NAMED, typed);
  });

/** Names the slide: its page's `<title>`, kept over its heading. An empty name follows the heading. */
export const slideNameSet = (body: string, name: string) => {
  const clean = name
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, 120);
  if (clean !== "") return withTitle(body, clean, true);
  const plain = withTitle(body, "", false);
  return plain === null ? null : withTitle(plain, boardSlideTitle(plain), false);
};

/** The edited page, its `<title>` following its first heading unless someone named the slide. */
export const slideNameFollowed = (before: string, after: string): string => {
  const heading = boardSlideTitle(after);
  if (heading === boardSlideTitle(before) || heading === "" || slideNameOf(before) !== "") {
    return after;
  }
  return withTitle(after, heading, false) ?? after;
};

interface Hunk {
  /** The base's elements it replaces, `[start, end)`; empty for an insertion. */
  readonly start: number;
  readonly end: number;
  readonly elements: ReadonlyArray<string>;
}

/** How `next` differs from `base`, as runs of elements replaced, by a longest common subsequence. */
function hunksOf(base: ReadonlyArray<string>, next: ReadonlyArray<string>): Array<Hunk> {
  const rows = base.length + 1;
  const cols = next.length + 1;
  const common = new Uint16Array(rows * cols);
  for (let i = base.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      common[i * cols + j] =
        base[i] === next[j]
          ? (common[(i + 1) * cols + j + 1] ?? 0) + 1
          : Math.max(common[(i + 1) * cols + j] ?? 0, common[i * cols + j + 1] ?? 0);
    }
  }
  const hunks: Array<Hunk> = [];
  let i = 0;
  let j = 0;
  let open: { start: number; elements: Array<string> } | null = null;
  const close = () => {
    if (open !== null) hunks.push({ start: open.start, end: i, elements: open.elements });
    open = null;
  };
  while (i < base.length || j < next.length) {
    if (i < base.length && j < next.length && base[i] === next[j]) {
      close();
      i += 1;
      j += 1;
      continue;
    }
    open ??= { start: i, elements: [] };
    if (
      j < next.length &&
      (i >= base.length || (common[i * cols + j + 1] ?? 0) >= (common[(i + 1) * cols + j] ?? 0))
    ) {
      open.elements.push(next[j] ?? "");
      j += 1;
    } else i += 1;
  }
  close();
  return hunks;
}

const clashes = (a: Hunk, b: Hunk) =>
  (a.start < b.end && b.start < a.end) ||
  (a.start === a.end && b.start === b.end && a.start === b.start) ||
  (a.start === a.end && b.start < a.start && a.start < b.end) ||
  (b.start === b.end && a.start < b.start && b.start < a.end);

const sameHunk = (a: Hunk, b: Hunk) =>
  a.start === b.start &&
  a.end === b.end &&
  a.elements.length === b.elements.length &&
  a.elements.every((element, index) => element === b.elements[index]);

/** Both sides' element changes applied to `base`, or null where they touch the same elements. */
function mergedElements(
  base: ReadonlyArray<string>,
  mine: ReadonlyArray<string>,
  theirs: ReadonlyArray<string>,
): Array<string> | null {
  const ours = hunksOf(base, mine);
  const others = hunksOf(base, theirs).filter((hunk) => !ours.some((own) => sameHunk(own, hunk)));
  if (ours.some((own) => others.some((other) => clashes(own, other)))) return null;
  const all = [...ours, ...others].toSorted(
    (a, b) => a.start - b.start || (a.start === a.end ? -1 : 1) - (b.start === b.end ? -1 : 1),
  );
  const out: Array<string> = [];
  let at = 0;
  for (const hunk of all) {
    out.push(...base.slice(at, hunk.start), ...hunk.elements);
    at = hunk.end;
  }
  out.push(...base.slice(at));
  return out;
}

/** The one of three versions that changed, the same change twice, or null when both differ. */
const pick = <Value>(base: Value, mine: Value, theirs: Value): { value: Value } | null =>
  mine === base || mine === theirs ? { value: theirs } : theirs === base ? { value: mine } : null;

interface PageParts {
  readonly doc: Document;
  readonly section: HTMLElement;
  readonly head: string;
  readonly outside: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly elements: ReadonlyArray<string>;
}

const partsOf = (body: string): PageParts | null => {
  const doc = parse(body);
  const section = sectionOf(doc);
  if (section === null) return null;
  // Loose words straight inside the slide have no element to follow: too unsure to merge.
  if (
    Array.from(section.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
    )
  ) {
    return null;
  }
  const outside = doc.body.cloneNode(true);
  if (!(outside instanceof HTMLElement)) return null;
  const ownSection = outside.querySelector(":scope > section") ?? outside.querySelector("section");
  ownSection?.replaceWith(doc.createElement("section"));
  const head = doc.head.cloneNode(true);
  if (!(head instanceof Element)) return null;
  // Font links follow the slide's elements, so they are made again after merging.
  slideFontLinksDropped(head);
  return {
    doc,
    section,
    head: head.outerHTML,
    outside: outside.outerHTML,
    attributes: new Map(
      section.getAttributeNames().map((name) => [name, section.getAttribute(name) ?? ""]),
    ),
    elements: Array.from(section.children, (child) => child.outerHTML),
  };
};

/**
 * Two people's edits to one slide put together: `mine` and `theirs` both started from `base`.
 * Each element, the slide's own attributes, the page's head and the rest of its body are taken
 * from whichever side changed them. Null when both changed the same thing differently, or when
 * the elements cannot be followed safely; the caller then keeps one side whole.
 */
export function slideMerged(base: string, mine: string, theirs: string): string | null {
  return mergedPage(base, mine, theirs, null)?.body ?? null;
}

/**
 * Two people's edits to one slide put together as `slideMerged` does, and where both changed the
 * same thing (a property of one element, an element one removed and the other changed, the
 * stacking order, a setting of the slide's own) `keep`'s change stays and the clash is counted.
 * Null only when the elements cannot be followed safely.
 */
export function slideMergedKeeping(
  base: string,
  mine: string,
  theirs: string,
  keep: SlideKeep,
): { readonly body: string; readonly clashes: number } | null {
  return mergedPage(base, mine, theirs, keep);
}

function mergedPage(
  base: string,
  mine: string,
  theirs: string,
  keep: SlideKeep | null,
): { readonly body: string; readonly clashes: number } | null {
  if (mine === base) return { body: theirs, clashes: 0 };
  if (theirs === base || theirs === mine) return { body: mine, clashes: 0 };
  const b = partsOf(base);
  const m = partsOf(mine);
  const t = partsOf(theirs);
  if (b === null || m === null || t === null) return null;
  let clashes = 0;
  const choose = <Value>(was: Value, ours: Value, others: Value): { value: Value } | null => {
    const picked = pick(was, ours, others);
    if (picked !== null || keep === null) return picked;
    clashes += 1;
    return { value: keep === "mine" ? ours : others };
  };
  const head = choose(b.head, m.head, t.head);
  const outside = choose(b.outside, m.outside, t.outside);
  if (head === null || outside === null) return null;
  const names = new Set([...b.attributes.keys(), ...m.attributes.keys(), ...t.attributes.keys()]);
  const attributes = new Map<string, string>();
  for (const name of names) {
    const chosen = choose(b.attributes.get(name), m.attributes.get(name), t.attributes.get(name));
    if (chosen === null) return null;
    if (chosen.value !== undefined) attributes.set(name, chosen.value);
  }
  let elements: ReadonlyArray<string> | null;
  if (keep === null) elements = mergedElements(b.elements, m.elements, t.elements);
  else {
    const merged = slideElementsMerged(b.elements, m.elements, t.elements, keep);
    clashes += merged.clashes;
    elements = merged.elements;
  }
  if (elements === null) return null;
  const into = outside.value === m.outside ? m : t;
  const doc = into.doc;
  if (head.value !== into.head) {
    const source = head.value === m.head ? m.doc.head : t.doc.head;
    doc.head.replaceWith(doc.importNode(source, true));
  }
  const section = into.section;
  for (const name of section.getAttributeNames()) section.removeAttribute(name);
  for (const [name, value] of attributes) section.setAttribute(name, value);
  section.innerHTML = `\n${elements.join("\n")}\n`;
  slideFontLinksSync(doc, section);
  return { body: serialize(doc), clashes };
}
