import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";

import { slideEditPage } from "./slideEditFrame";

/** What tells the slide editor's messages from a slide page's own. */
export const SLIDE_EDIT_SOURCE = "tinkjam-slide-edit";
export const SLIDE_WIDTH = 1920;
export const SLIDE_HEIGHT = 1080;
export const SLIDE_FULL = "This slide is full. Remove something first.";

/** The longest section a frame may send: more than a slide can hold, so the editor can say so. */
const SECTION_MAX_LENGTH = ROOM_ARTIFACT_MAX_LENGTH * 4;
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

const FONTS =
  "https://fonts.googleapis.com/css2?family=Outfit:wght@400..700&family=Instrument+Sans:wght@400..700&display=swap";

/** A clean title slide in the slide format. */
export function newSlideBody(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>New slide</title>
<link rel="stylesheet" href="${FONTS}">
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#ffffff}</style>
</head>
<body>
<section>
<h1 style="position:absolute;left:128px;top:160px;width:1500px;margin:0;font:600 80px/1.1 Outfit,Arial,sans-serif;color:#17141c">Title</h1>
<p style="position:absolute;left:128px;top:276px;width:1100px;margin:0;font:400 32px/1.4 'Instrument Sans',Arial,sans-serif;color:#4a4652">Subtitle</p>
</section>
</body>
</html>
`;
}

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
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
const EDIT_STYLE = `body{-webkit-user-select:none;user-select:none}
section,section *{cursor:inherit!important;pointer-events:auto!important}
[contenteditable]{-webkit-user-select:text!important;user-select:text!important;cursor:text!important;outline:none!important}`;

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
  if (section !== null) editableSection(section);
  disarm(doc.documentElement);
  quietHead(
    doc,
    `script-src 'nonce-${nonce}'; object-src 'none'; base-uri 'none'; form-action 'none'`,
    `${FRAME_STYLE}\n${EDIT_STYLE}`,
  );
  const script = doc.createElement("script");
  script.setAttribute("nonce", nonce);
  script.textContent = `try{(${slideEditPage.toString()})(${JSON.stringify({
    source: SLIDE_EDIT_SOURCE,
    htmlMax: SECTION_MAX_LENGTH,
    width: SLIDE_WIDTH,
    height: SLIDE_HEIGHT,
  })})}catch(error){}`;
  doc.body.append(script);
  return serialize(doc);
}

/** A slide's section as `slideEditDocument` shows it, for the frame to swap in without reloading. */
export function slideEditSection(body: string): string {
  const section = sectionOf(parse(body));
  if (section === null) return "";
  editableSection(section);
  disarm(section);
  return section.outerHTML;
}

/** A slide's page without its section, to tell whether two versions differ only in the slide. */
export function slideFrame(body: string): string {
  const doc = parse(body);
  sectionOf(doc)?.replaceWith(doc.createElement("section"));
  return serialize(doc);
}

/** A slide's page with no script at all and nothing able to run one, for a still picture of it. */
export function slideStillDocument(body: string): string {
  const doc = parse(body);
  disarm(doc.documentElement);
  quietHead(doc, "script-src 'none'; object-src 'none'; base-uri 'none'", FRAME_STYLE);
  return serialize(doc);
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
    for (const name of el.getAttributeNames()) {
      if (name.startsWith("data-tj-")) el.removeAttribute(name);
    }
    if (keepIndex === null) continue;
    for (const [name, value] of kept.attributes[Number(keepIndex)] ?? []) {
      el.setAttribute(name, value);
    }
  }
  own.replaceWith(doc.importNode(next, true));
  return serialize(doc);
}

/** Whether a page fits in a slide. */
export const slideFits = (body: string) => body.length <= ROOM_ARTIFACT_MAX_LENGTH;

const escapeAttribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type SlideInsertKind = "text" | "note" | "rectangle" | "ellipse";

/** A new element for a slide, with inline styles only; the frame puts it in the middle. */
export function slideInsertHtml(kind: SlideInsertKind): string {
  if (kind === "text") {
    return `<p style="position:absolute;left:0px;top:0px;width:720px;margin:0;font:400 32px/1.35 'Instrument Sans',Arial,sans-serif;color:#17141c">Text</p>`;
  }
  if (kind === "note") {
    return `<div style="position:absolute;left:0px;top:0px;box-sizing:border-box;width:380px;padding:32px;margin:0;border-radius:8px;background:#ffe58a;box-shadow:0 2px 4px rgba(0,0,0,0.06),0 10px 22px -8px rgba(0,0,0,0.18);color:#1f1d1a;font:500 34px/1.28 'Instrument Sans',Arial,sans-serif">Note</div>`;
  }
  return `<div style="position:absolute;left:0px;top:0px;width:${kind === "ellipse" ? 320 : 480}px;height:320px;margin:0;border-radius:${kind === "ellipse" ? "50%" : "24px"};background:#bfdfff"></div>`;
}

const IMAGE_ADDRESS_MAX_LENGTH = 2_048;

/** An image address someone typed, when it is an `https:` address; anything else is null. */
export function slideImageAddress(text: string): string | null {
  const address = text.trim();
  if (address.length > IMAGE_ADDRESS_MAX_LENGTH || !/^https:\/\//i.test(address)) return null;
  try {
    const url = new URL(address);
    return url.protocol === "https:" && url.hostname !== "" ? url.href : null;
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

export type SlideElementKind = "text" | "note" | "shape" | "image" | "other" | "group";
export type SlideAlign = "left" | "center" | "right";

/** What is selected in the frame: enough for the toolbar, read from the frame and checked. */
export interface SlideSelection {
  readonly count: number;
  readonly kind: SlideElementKind | null;
  readonly editing: boolean;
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
    /** `#rrggbb`, or empty when it cannot be told. */
    readonly color: string;
    readonly align: SlideAlign;
  } | null;
  /** `#rrggbb`, empty for none, or null where fill does not apply. */
  readonly fill: string | null;
  readonly radius: number | null;
  /** The slide's own background, `#rrggbb` or empty. */
  readonly background: string;
}

export type SlideFrameMessage =
  | { readonly type: "ready" | "undo" | "redo" | "paste" | "full" }
  | { readonly type: "section" | "copy"; readonly html: string }
  | { readonly type: "selection"; readonly selection: SlideSelection };

const KINDS: ReadonlyArray<SlideElementKind> = ["text", "note", "shape", "image", "other", "group"];

const colorOf = (value: unknown): string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "";

const numberIn = (value: unknown, least: number, most: number): number | null =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(most, Math.max(least, value))
    : null;

const recordOf = (value: unknown): Readonly<Record<string, unknown>> | null =>
  typeof value === "object" && value !== null ? { ...value } : null;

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
    type === "paste" ||
    type === "full"
  ) {
    return { type };
  }
  if (type === "section" || type === "copy") {
    return typeof said.html === "string" && said.html.length <= SECTION_MAX_LENGTH
      ? { type, html: said.html }
      : null;
  }
  if (type !== "selection") return null;
  const count = numberIn(said.count, 0, 10_000);
  if (count === null) return null;
  const kind = KINDS.find((known) => known === said.kind) ?? null;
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
  const weight = text === null ? null : numberIn(text.weight, 1, 1_000);
  return {
    type,
    selection: {
      count: Math.round(count),
      kind: count === 0 ? null : kind,
      editing: said.editing === true,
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
              color: colorOf(text.color),
              align: text.align === "center" || text.align === "right" ? text.align : "left",
            },
      fill: said.fill === null || said.fill === undefined ? null : colorOf(said.fill),
      radius: numberIn(said.radius, 0, 2_000),
      background: colorOf(said.background),
    },
  };
}
