import type JSZip from "jszip";
import { roomSlideTableKit, type RoomTableAlign } from "@t3tools/shared/roomSlideTable";
import { BOARD_SLIDE_HEIGHT, BOARD_SLIDE_WIDTH } from "@t3tools/shared/roomSlides";

import { type SlideCrop, slideCropKit } from "./slideCrop.logic";
import { slideImageAddress } from "./slideEdit.logic";
import { SLIDE_FONTS, SLIDE_FONT_LINKS, slideLinkAddress } from "./slideText.logic";
import { slideThemeHead } from "./slideTheme.logic";
import { SLIDE_NOTES_MAX_LENGTH } from "./slideMotion.logic";

// Everything here reads an untrusted file: text is escaped, colours are rebuilt from hex digits,
// numbers are parsed, fonts come from our own list and links pass `slideLinkAddress`.

const CROPS = slideCropKit();

/** What could not come in as it was, said once per kind with the slides it was on. */
export type PptxSimplified =
  | "chart"
  | "smartart"
  | "video"
  | "sound"
  | "object"
  | "shape"
  | "wordart"
  | "picture"
  | "linked-picture"
  | "notes-cut"
  | "too-big"
  | "unreadable";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface Run {
  readonly text: string;
  readonly br: boolean;
  readonly style: RunStyle;
  readonly link: string | null;
}

interface RunStyle {
  readonly size?: number | undefined;
  readonly bold?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly underline?: boolean | undefined;
  readonly strike?: boolean | undefined;
  readonly color?: string | undefined;
  readonly font?: string | undefined;
  readonly caps?: boolean | undefined;
  readonly baseline?: number | undefined;
}

type Bullet =
  | { readonly kind: "none" }
  | { readonly kind: "char"; readonly char: string }
  | { readonly kind: "number"; readonly scheme: string; readonly start: number };

interface ParaStyle {
  readonly align?: string | undefined;
  readonly marL?: number | undefined;
  readonly indent?: number | undefined;
  readonly bullet?: Bullet | undefined;
  readonly bulletColor?: string | undefined;
  readonly lineSpacing?: number | undefined;
  readonly before?: number | undefined;
  readonly after?: number | undefined;
  readonly run: RunStyle;
}

interface Paragraph {
  readonly level: number;
  readonly style: ParaStyle;
  readonly runs: ReadonlyArray<Run>;
  readonly end: RunStyle;
}

interface TextBody {
  readonly paragraphs: ReadonlyArray<Paragraph>;
  readonly anchor: "t" | "ctr" | "b";
  readonly insets: readonly [number, number, number, number];
  readonly scale: number;
  readonly spacingScale: number;
}

interface Line {
  readonly color: string;
  readonly width: number;
  readonly dashed: boolean;
}

/** One thing on a slide, in slide EMU, before it is written as markup. */
type PptxPart =
  | {
      readonly kind: "box";
      readonly name: string;
      readonly box: Box;
      readonly rotation: number;
      readonly fill: string | null;
      readonly line: Line | null;
      readonly radius: "none" | "ellipse" | number;
      readonly text: TextBody | null;
    }
  | {
      readonly kind: "picture";
      readonly name: string;
      readonly box: Box;
      readonly rotation: number;
      readonly flip: { readonly h: boolean; readonly v: boolean };
      readonly media: string;
      readonly alt: string;
      readonly crop: { readonly x: number; readonly y: number } | null;
      /** The part of the picture the file shows, each 0 to 1, when it is cropped. */
      readonly cut?: SlideCrop;
      readonly locked?: boolean;
    }
  | {
      readonly kind: "line";
      readonly name: string;
      readonly a: { readonly x: number; readonly y: number };
      readonly b: { readonly x: number; readonly y: number };
      readonly line: Line;
      readonly arrow: boolean;
    }
  | {
      readonly kind: "table";
      readonly name: string;
      readonly box: Box;
      readonly rows: ReadonlyArray<ReadonlyArray<string>>;
      readonly header: boolean;
      readonly stripes: boolean;
      readonly size: number;
      readonly widths: ReadonlyArray<number>;
      readonly aligns: ReadonlyArray<RoomTableAlign>;
    }
  | {
      readonly kind: "missing";
      readonly name: string;
      readonly box: Box;
      readonly label: string;
      readonly fill: string | null;
    };

/** One slide read from the deck, its pictures still named by their place in the file. */
interface PptxSlide {
  readonly title: string;
  readonly hidden: boolean;
  readonly notes: string;
  readonly background: string | null;
  readonly backgroundPicture: string | null;
  readonly parts: ReadonlyArray<PptxPart>;
  readonly simplified: ReadonlyArray<PptxSimplified>;
  /** Every picture the slide needs, by its path in the file. */
  readonly media: ReadonlyArray<string>;
}

/** The slide area in slide EMU and how it maps onto the 1920x1080 slide. */
interface PptxFrame {
  readonly scale: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface PptxDeck {
  readonly frame: PptxFrame;
  readonly count: number;
  readonly read: (index: number) => Promise<PptxSlide>;
}

const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const EMU_PER_POINT = 12_700;
const DEFAULT_SIZE = { cx: 9_144_000, cy: 6_858_000 };
const NAME_MAX = 60;

const kids = (el: Element | null | undefined, name: string): Element[] =>
  el == null ? [] : Array.from(el.children).filter((child) => child.localName === name);
const kid = (el: Element | null | undefined, name: string): Element | null =>
  el == null ? null : (Array.from(el.children).find((child) => child.localName === name) ?? null);
const at = (el: Element | null | undefined, ...names: string[]): Element | null => {
  let current: Element | null = el ?? null;
  for (const name of names) current = kid(current, name);
  return current;
};
const num = (el: Element | null | undefined, name: string): number | undefined => {
  const value = el?.getAttribute(name);
  if (value == null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};
const flag = (el: Element | null | undefined, name: string): boolean | undefined => {
  const value = el?.getAttribute(name);
  return value == null ? undefined : value === "1" || value === "true";
};
const rId = (el: Element | null | undefined, name: string): string | null =>
  el?.getAttributeNS(R, name) ?? el?.getAttribute(`r:${name}`) ?? null;

const parseXml = (text: string): Document | null => {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  return doc.getElementsByTagName("parsererror").length > 0 ? null : doc;
};

const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
const relsPathOf = (path: string) =>
  `${dirOf(path)}_rels/${path.slice(path.lastIndexOf("/") + 1)}.rels`;
function resolvePath(from: string, target: string): string {
  const parts = (target.startsWith("/") ? target.slice(1) : dirOf(from) + target).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "..") out.pop();
    else if (part !== "." && part !== "") out.push(part);
  }
  return out.join("/");
}

interface Rel {
  readonly type: string;
  readonly target: string;
  readonly external: boolean;
}

interface Theme {
  readonly colors: ReadonlyMap<string, string>;
  readonly major: string;
  readonly minor: string;
}

const PRESET: Readonly<Record<string, string>> = {
  black: "000000",
  white: "ffffff",
  red: "ff0000",
  green: "008000",
  blue: "0000ff",
  yellow: "ffff00",
  gray: "808080",
  grey: "808080",
  orange: "ffa500",
  purple: "800080",
  navy: "000080",
  ltGray: "d3d3d3",
  dkGray: "a9a9a9",
};

const HEX = /^[0-9a-f]{6}$/i;
const hexOr = (value: string | null | undefined): string | null =>
  value != null && HEX.test(value) ? value.toLowerCase() : null;

type Rgb = [number, number, number];
const rgbOf = (hex: string): Rgb => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
];
const toHsl = ([r, g, b]: Rgb): Rgb => {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rr
      ? (gg - bb) / d + (gg < bb ? 6 : 0)
      : max === gg
        ? (bb - rr) / d + 2
        : (rr - gg) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = ([h, s, l]: Rgb): Rgb => {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
};
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const cssColor = ([r, g, b]: Rgb, alpha: number): string => {
  const c = (value: number) => Math.round(Math.min(255, Math.max(0, value)));
  if (alpha >= 0.999)
    return `#${[r, g, b].map((v) => c(v).toString(16).padStart(2, "0")).join("")}`;
  return `rgba(${c(r)},${c(g)},${c(b)},${Math.round(clamp01(alpha) * 1000) / 1000})`;
};

const COLOR_TAGS = ["srgbClr", "schemeClr", "sysClr", "prstClr", "scrgbClr", "hslClr"];

interface PartCtx {
  readonly path: string;
  readonly rels: ReadonlyMap<string, Rel>;
}

interface SlideCtx {
  readonly theme: Theme;
  readonly clrMap: ReadonlyMap<string, string>;
  readonly master: Document;
  readonly layout: Document | null;
  readonly defaults: Element | null;
  readonly frame: PptxFrame;
  readonly simplified: Set<PptxSimplified>;
  readonly media: Set<string>;
}

/** The family a slide uses for a font the deck names: ours when offered, else the closest kind. */
function pptxFontFor(name: string): string {
  const named = name.trim().toLowerCase();
  const offered = SLIDE_FONTS.find((font) => font.family.toLowerCase() === named);
  if (offered !== undefined) return offered.family;
  if (/mono|courier|consolas|menlo|monaco|code/.test(named)) return "Roboto Mono";
  if (/script|hand|brush|comic|marker/.test(named)) return "Caveat";
  if (
    /serif|times|georgia|garamond|cambria|palatino|book|baskerville|didot|bodoni|century|minion|constantia/.test(
      named,
    ) &&
    !/sans/.test(named)
  ) {
    return "Source Serif 4";
  }
  if (/impact|bebas|black|heavy/.test(named)) return "Archivo Black";
  return "Inter";
}

/** Opens a .pptx's slides for reading, one at a time. Throws when it is not one. */
export async function openPptxDeck(zip: JSZip): Promise<PptxDeck> {
  const textOf = async (path: string) => {
    const file = zip.file(path);
    return file === null ? null : file.async("string");
  };
  const docs = new Map<string, Promise<Document | null>>();
  const docOf = (path: string) => {
    let doc = docs.get(path);
    if (doc === undefined) {
      doc = textOf(path).then((text) => (text === null ? null : parseXml(text)));
      docs.set(path, doc);
    }
    return doc;
  };
  const relsOf = async (path: string): Promise<Map<string, Rel>> => {
    const doc = await docOf(relsPathOf(path));
    const rels = new Map<string, Rel>();
    for (const rel of Array.from(doc?.documentElement.children ?? [])) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (id === null || target === null) continue;
      const external = rel.getAttribute("TargetMode") === "External";
      rels.set(id, {
        type: rel.getAttribute("Type") ?? "",
        target: external ? target : resolvePath(path, target),
        external,
      });
    }
    return rels;
  };
  const relOfType = (rels: ReadonlyMap<string, Rel>, type: string) =>
    Array.from(rels.values()).find((rel) => rel.type.endsWith(`/${type}`) && !rel.external);

  const presentationPath = "ppt/presentation.xml";
  const presentation = await docOf(presentationPath);
  if (presentation === null) throw new Error("No presentation.xml");
  const presentationRels = await relsOf(presentationPath);
  const root = presentation.documentElement;
  const slidePaths = kids(kid(root, "sldIdLst"), "sldId").flatMap((entry) => {
    const rel = presentationRels.get(rId(entry, "id") ?? "");
    return rel === undefined || rel.external ? [] : [rel.target];
  });
  const sizeEl = kid(root, "sldSz");
  const cx = num(sizeEl, "cx") ?? DEFAULT_SIZE.cx;
  const cy = num(sizeEl, "cy") ?? DEFAULT_SIZE.cy;
  const width = cx > 0 ? cx : DEFAULT_SIZE.cx;
  const height = cy > 0 ? cy : DEFAULT_SIZE.cy;
  const scale = Math.min(BOARD_SLIDE_WIDTH / width, BOARD_SLIDE_HEIGHT / height);
  const frame: PptxFrame = {
    scale,
    left: (BOARD_SLIDE_WIDTH - width * scale) / 2,
    top: (BOARD_SLIDE_HEIGHT - height * scale) / 2,
    width,
    height,
  };
  const defaults = kid(root, "defaultTextStyle");

  const themes = new Map<string, Promise<Theme>>();
  const themeOf = (path: string) => {
    let theme = themes.get(path);
    if (theme === undefined) {
      theme = docOf(path).then((doc) => {
        const colors = new Map<string, string>();
        const scheme = doc?.getElementsByTagNameNS(A, "clrScheme")[0];
        for (const entry of Array.from(scheme?.children ?? [])) {
          const srgb = hexOr(kid(entry, "srgbClr")?.getAttribute("val"));
          const sys = hexOr(kid(entry, "sysClr")?.getAttribute("lastClr"));
          const value = srgb ?? sys;
          if (value !== null) colors.set(entry.localName, value);
        }
        const fontScheme = doc?.getElementsByTagNameNS(A, "fontScheme")[0];
        const face = (name: string) =>
          at(kid(fontScheme, name), "latin")?.getAttribute("typeface") ?? "Calibri";
        return { colors, major: face("majorFont"), minor: face("minorFont") };
      });
      themes.set(path, theme);
    }
    return theme;
  };

  const read = async (index: number): Promise<PptxSlide> => {
    const slidePath = slidePaths[index];
    const slideDoc = slidePath === undefined ? null : await docOf(slidePath);
    if (slidePath === undefined || slideDoc === null) throw new Error("Slide missing");
    const slideRels = await relsOf(slidePath);
    const layoutPath = relOfType(slideRels, "slideLayout")?.target;
    const layout = layoutPath === undefined ? null : await docOf(layoutPath);
    const layoutRels = layoutPath === undefined ? new Map<string, Rel>() : await relsOf(layoutPath);
    const masterPath = relOfType(layoutRels, "slideMaster")?.target;
    const master = masterPath === undefined ? null : await docOf(masterPath);
    if (master === null || masterPath === undefined) throw new Error("Master missing");
    const masterRels = await relsOf(masterPath);
    const themePath = relOfType(masterRels, "theme")?.target;
    const theme =
      themePath === undefined
        ? { colors: new Map<string, string>(), major: "Calibri", minor: "Calibri" }
        : await themeOf(themePath);

    const clrMap = new Map<string, string>();
    for (const attr of Array.from(kid(master.documentElement, "clrMap")?.attributes ?? [])) {
      clrMap.set(attr.localName, attr.value);
    }
    for (const doc of [layout, slideDoc]) {
      const override = at(doc?.documentElement, "clrMapOvr", "overrideClrMapping");
      for (const attr of Array.from(override?.attributes ?? [])) {
        clrMap.set(attr.localName, attr.value);
      }
    }
    const ctx: SlideCtx = {
      theme,
      clrMap,
      master,
      layout,
      defaults,
      frame,
      simplified: new Set(),
      media: new Set(),
    };
    const slideRoot = slideDoc.documentElement;
    const parts: PptxPart[] = [];
    const showsMaster = (doc: Document | null) =>
      doc?.documentElement.getAttribute("showMasterSp") !== "0";
    const own = { path: slidePath, rels: slideRels };
    if (showsMaster(slideDoc) && showsMaster(layout)) {
      readTree(
        at(master.documentElement, "cSld", "spTree"),
        ctx,
        { path: masterPath, rels: masterRels },
        identity,
        parts,
        true,
      );
    }
    if (showsMaster(slideDoc) && layout !== null && layoutPath !== undefined) {
      readTree(
        at(layout.documentElement, "cSld", "spTree"),
        ctx,
        { path: layoutPath, rels: layoutRels },
        identity,
        parts,
        true,
      );
    }
    readTree(at(slideRoot, "cSld", "spTree"), ctx, own, identity, parts, false);

    let background: string | null = null;
    let backgroundPicture: string | null = null;
    const backgrounds: Array<[Document | null, PartCtx]> = [
      [slideDoc, own],
      [layout, { path: layoutPath ?? "", rels: layoutRels }],
      [master, { path: masterPath, rels: masterRels }],
    ];
    for (const [doc, part] of backgrounds) {
      const bg = at(doc?.documentElement, "cSld", "bg");
      if (bg === null) continue;
      const props = kid(bg, "bgPr");
      if (props !== null) {
        const blip = at(props, "blipFill", "blip");
        const media = blip === null ? undefined : part.rels.get(rId(blip, "embed") ?? "");
        if (media !== undefined && !media.external) {
          backgroundPicture = media.target;
          ctx.media.add(media.target);
        }
        background = fillOf(props, ctx) ?? null;
      } else {
        background = colorOf(kid(bg, "bgRef"), ctx) ?? null;
      }
      break;
    }

    let notes = "";
    const notesPath = relOfType(slideRels, "notesSlide")?.target;
    const notesDoc = notesPath === undefined ? null : await docOf(notesPath);
    if (notesDoc !== null) {
      const body = Array.from(notesDoc.getElementsByTagNameNS("*", "sp")).find(
        (sp) => at(sp, "nvSpPr", "nvPr", "ph")?.getAttribute("type") === "body",
      );
      notes = kids(kid(body, "txBody"), "p")
        .map((p) => plainText(p))
        .join("\n")
        .trim();
    }
    const cleanNotes = notes.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "");
    if (cleanNotes.length > SLIDE_NOTES_MAX_LENGTH) ctx.simplified.add("notes-cut");

    const titleBox = Array.from(slideRoot.getElementsByTagNameNS("*", "sp")).find((sp) =>
      ["title", "ctrTitle"].includes(at(sp, "nvSpPr", "nvPr", "ph")?.getAttribute("type") ?? ""),
    );
    const title = kids(kid(titleBox, "txBody"), "p")
      .map((p) => plainText(p))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      title: title === "" ? `Slide ${index + 1}` : title.slice(0, 200),
      hidden: slideRoot.getAttribute("show") === "0",
      notes: cleanNotes.slice(0, SLIDE_NOTES_MAX_LENGTH),
      background,
      backgroundPicture,
      parts,
      simplified: Array.from(ctx.simplified),
      media: Array.from(ctx.media),
    };
  };

  return { frame, count: slidePaths.length, read };
}

const plainText = (p: Element): string =>
  Array.from(p.children)
    .map((child) =>
      child.localName === "br"
        ? "\n"
        : child.localName === "r" || child.localName === "fld"
          ? (kid(child, "t")?.textContent ?? "")
          : "",
    )
    .join("");

/** Maps a child's EMU box into the slide's EMU, for shapes inside groups. */
type Place = (box: Box) => Box;
const identity: Place = (box) => box;

const xfrmOf = (
  spPr: Element | null,
): (Box & { rot: number; flipH: boolean; flipV: boolean }) | null => {
  const xfrm = kid(spPr, "xfrm");
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  if (off === null || ext === null) return null;
  return {
    x: num(off, "x") ?? 0,
    y: num(off, "y") ?? 0,
    w: Math.max(0, num(ext, "cx") ?? 0),
    h: Math.max(0, num(ext, "cy") ?? 0),
    rot: (num(xfrm, "rot") ?? 0) / 60_000,
    flipH: flag(xfrm, "flipH") === true,
    flipV: flag(xfrm, "flipV") === true,
  };
};

interface Placeholder {
  readonly type: string;
  readonly idx: string | null;
}

const placeholderOf = (el: Element): Placeholder | null => {
  const nv = Array.from(el.children).find((child) => child.localName.startsWith("nv"));
  const ph = at(nv, "nvPr", "ph");
  if (ph === null) return null;
  return { type: ph.getAttribute("type") ?? "body", idx: ph.getAttribute("idx") };
};

const masterType = (type: string) =>
  type === "ctrTitle" ? "title" : ["subTitle", "obj", "body"].includes(type) ? "body" : type;

function findPlaceholder(doc: Document | null, ph: Placeholder, master: boolean): Element | null {
  if (doc === null) return null;
  const shapes = Array.from(doc.getElementsByTagNameNS("*", "sp"));
  const withPh = shapes.flatMap((sp) => {
    const found = placeholderOf(sp);
    return found === null ? [] : [{ sp, found }];
  });
  if (!master && ph.idx !== null) {
    const byIdx = withPh.find((one) => one.found.idx === ph.idx);
    if (byIdx !== undefined) return byIdx.sp;
  }
  const want = master ? masterType(ph.type) : ph.type;
  return (
    withPh.find((one) => (master ? masterType(one.found.type) : one.found.type) === want)?.sp ??
    (master
      ? null
      : (withPh.find((one) => masterType(one.found.type) === masterType(ph.type))?.sp ?? null))
  );
}

function colorOf(parent: Element | null, ctx: SlideCtx, placeholder?: string): string | undefined {
  const el = Array.from(parent?.children ?? []).find((child) =>
    COLOR_TAGS.includes(child.localName),
  );
  if (el === undefined) return undefined;
  let hex: string | null = null;
  const val = el.getAttribute("val");
  switch (el.localName) {
    case "srgbClr":
      hex = hexOr(val);
      break;
    case "sysClr":
      hex = hexOr(el.getAttribute("lastClr")) ?? (val === "window" ? "ffffff" : "000000");
      break;
    case "prstClr":
      hex = val === null ? null : (PRESET[val] ?? null);
      break;
    case "schemeClr": {
      if (val === "phClr") {
        hex = placeholder === undefined ? null : hexOr(placeholder.slice(1, 7));
        break;
      }
      const mapped = val === null ? null : (ctx.clrMap.get(val) ?? val);
      hex = mapped === null ? null : (ctx.theme.colors.get(mapped) ?? null);
      break;
    }
    case "scrgbClr": {
      const part = (name: string) => clamp01((num(el, name) ?? 0) / 100_000) ** (1 / 2.2) * 255;
      hex = [part("r"), part("g"), part("b")]
        .map((v) => Math.round(v).toString(16).padStart(2, "0"))
        .join("");
      break;
    }
    case "hslClr": {
      const rgb = fromHsl([
        (num(el, "hue") ?? 0) / 21_600_000,
        clamp01((num(el, "sat") ?? 0) / 100_000),
        clamp01((num(el, "lum") ?? 0) / 100_000),
      ]);
      hex = rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
      break;
    }
  }
  if (hex === null) return undefined;
  let rgb = rgbOf(hex);
  let alpha = 1;
  for (const mod of Array.from(el.children)) {
    const amount = (num(mod, "val") ?? 100_000) / 100_000;
    switch (mod.localName) {
      case "lumMod": {
        const [h, s, l] = toHsl(rgb);
        rgb = fromHsl([h, s, clamp01(l * amount)]);
        break;
      }
      case "lumOff": {
        const [h, s, l] = toHsl(rgb);
        rgb = fromHsl([h, s, clamp01(l + amount)]);
        break;
      }
      case "satMod": {
        const [h, s, l] = toHsl(rgb);
        rgb = fromHsl([h, clamp01(s * amount), l]);
        break;
      }
      case "tint":
        rgb = rgb.map((v) => v * amount + 255 * (1 - amount)) as Rgb;
        break;
      case "shade":
        rgb = rgb.map((v) => v * amount) as Rgb;
        break;
      case "alpha":
        alpha = clamp01(amount);
        break;
    }
  }
  return cssColor(rgb, alpha);
}

/** A fill as CSS: a colour, a gradient, or "none"; undefined when the element says nothing. */
function fillOf(parent: Element | null, ctx: SlideCtx, placeholder?: string): string | undefined {
  for (const child of Array.from(parent?.children ?? [])) {
    switch (child.localName) {
      case "noFill":
        return "none";
      case "solidFill":
        return colorOf(child, ctx, placeholder) ?? "none";
      case "pattFill":
        return colorOf(kid(child, "fgClr"), ctx, placeholder) ?? "none";
      case "gradFill": {
        const stops = kids(kid(child, "gsLst"), "gs").flatMap((gs) => {
          const color = colorOf(gs, ctx, placeholder);
          const pos = Math.round((num(gs, "pos") ?? 0) / 1000);
          return color === undefined ? [] : [`${color} ${Math.min(100, Math.max(0, pos))}%`];
        });
        if (stops.length === 0) return "none";
        if (stops.length === 1) return stops[0]!.split(" ")[0];
        const angle = Math.round((num(kid(child, "lin"), "ang") ?? 0) / 60_000) + 90;
        return `linear-gradient(${angle}deg,${stops.join(",")})`;
      }
    }
  }
  return undefined;
}

const solidOf = (fill: string | undefined): string | undefined =>
  fill === undefined || fill === "none" ? fill : fill.startsWith("linear") ? undefined : fill;

function readRunStyle(rPr: Element | null, ctx: SlideCtx): RunStyle {
  if (rPr === null) return {};
  const latin = kid(rPr, "latin")?.getAttribute("typeface");
  const font =
    latin == null || latin === ""
      ? undefined
      : latin === "+mj-lt"
        ? ctx.theme.major
        : latin === "+mn-lt"
          ? ctx.theme.minor
          : latin.startsWith("+")
            ? undefined
            : latin;
  const fill = fillOf(rPr, ctx);
  const sz = num(rPr, "sz");
  const u = rPr.getAttribute("u");
  const strike = rPr.getAttribute("strike");
  const cap = rPr.getAttribute("cap");
  return {
    size: sz === undefined ? undefined : sz / 100,
    bold: flag(rPr, "b"),
    italic: flag(rPr, "i"),
    underline: u === null ? undefined : u !== "none",
    strike: strike === null ? undefined : strike !== "noStrike",
    color: fill === undefined ? undefined : fill.startsWith("linear") ? undefined : fill,
    font,
    caps: cap === null ? undefined : cap === "all",
    baseline: num(rPr, "baseline"),
  };
}

const defined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

function readParaStyle(pPr: Element | null, ctx: SlideCtx): Partial<ParaStyle> & { run: RunStyle } {
  if (pPr === null) return { run: {} };
  let bullet: Bullet | undefined;
  if (kid(pPr, "buNone") !== null) bullet = { kind: "none" };
  const buChar = kid(pPr, "buChar");
  if (buChar !== null) {
    bullet = {
      kind: "char",
      char: bulletChar(
        buChar.getAttribute("char") ?? "•",
        kid(pPr, "buFont")?.getAttribute("typeface") ?? "",
      ),
    };
  }
  const buNum = kid(pPr, "buAutoNum");
  if (buNum !== null) {
    bullet = {
      kind: "number",
      scheme: buNum.getAttribute("type") ?? "arabicPeriod",
      start: Math.max(1, Math.min(9999, Math.round(num(buNum, "startAt") ?? 1))),
    };
  }
  const spacing = (name: string) => {
    const el = kid(pPr, name);
    const pts = num(kid(el, "spcPts"), "val");
    return pts === undefined ? undefined : pts / 100;
  };
  const lnPct = num(at(pPr, "lnSpc", "spcPct"), "val");
  return {
    ...defined({
      align: pPr.getAttribute("algn") ?? undefined,
      marL: num(pPr, "marL"),
      indent: num(pPr, "indent"),
      bullet,
      bulletColor: colorOf(kid(pPr, "buClr"), ctx),
      lineSpacing: lnPct === undefined ? undefined : lnPct / 100_000,
      before: spacing("spcBef"),
      after: spacing("spcAft"),
    }),
    run: readRunStyle(kid(pPr, "defRPr"), ctx),
  };
}

const SYMBOL_BULLETS: Readonly<Record<string, string>> = {
  "§": "▪",
  Ø: "➢",
  ü: "✓",
  q: "❑",
  v: "❖",
  n: "■",
  l: "●",
  "·": "•",
  "": "•",
};

function bulletChar(char: string, font: string): string {
  const first = Array.from(char)[0] ?? "•";
  if (/wingdings|symbol|webdings/i.test(font)) return SYMBOL_BULLETS[first] ?? "•";
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(first) ? first : "•";
}

const mergePara = (base: ParaStyle, over: Partial<ParaStyle> & { run: RunStyle }): ParaStyle => ({
  ...base,
  ...over,
  run: { ...base.run, ...defined(over.run) },
});

/** The containers of `lvlNpPr` styles a shape's text inherits from, nearest last, not its own. */
function textStyleChain(ph: Placeholder | null, ctx: SlideCtx, onSlide: boolean): Element[] {
  const txStyles = kid(ctx.master.documentElement, "txStyles");
  const chain: Element[] = [];
  if (ph === null) {
    if (ctx.defaults !== null) chain.push(ctx.defaults);
    const other = kid(txStyles, "otherStyle");
    if (other !== null && ctx.defaults === null) chain.push(other);
  } else {
    const base =
      masterType(ph.type) === "title"
        ? "titleStyle"
        : ["body"].includes(masterType(ph.type))
          ? "bodyStyle"
          : "otherStyle";
    const style = kid(txStyles, base);
    if (style !== null) chain.push(style);
    const fromMaster = at(findPlaceholder(ctx.master, ph, true), "txBody", "lstStyle");
    if (fromMaster !== null) chain.push(fromMaster);
    if (onSlide) {
      const fromLayout = at(findPlaceholder(ctx.layout, ph, false), "txBody", "lstStyle");
      if (fromLayout !== null) chain.push(fromLayout);
    }
  }
  return chain;
}

function bodyPrChain(
  sp: Element,
  ph: Placeholder | null,
  ctx: SlideCtx,
  onSlide: boolean,
): Element[] {
  const chain: Element[] = [];
  if (ph !== null) {
    const fromMaster = at(findPlaceholder(ctx.master, ph, true), "txBody", "bodyPr");
    if (fromMaster !== null) chain.push(fromMaster);
    if (onSlide) {
      const fromLayout = at(findPlaceholder(ctx.layout, ph, false), "txBody", "bodyPr");
      if (fromLayout !== null) chain.push(fromLayout);
    }
  }
  const own = at(sp, "txBody", "bodyPr");
  if (own !== null) chain.push(own);
  return chain;
}

function readText(
  sp: Element,
  ph: Placeholder | null,
  ctx: SlideCtx,
  part: PartCtx,
  onSlide: boolean,
  fontColor: string | undefined,
): TextBody | null {
  const txBody = kid(sp, "txBody");
  if (txBody === null) return null;
  const chain = textStyleChain(ph, ctx, onSlide);
  const ownList = kid(txBody, "lstStyle");
  const bodies = bodyPrChain(sp, ph, ctx, onSlide);
  const bodyAttr = (name: string) => {
    for (let index = bodies.length - 1; index >= 0; index--) {
      const value = num(bodies[index], name);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  let anchor: TextBody["anchor"] = "t";
  for (const body of bodies) {
    const value = body.getAttribute("anchor");
    if (value === "t" || value === "ctr" || value === "b") anchor = value;
  }
  const own = kid(txBody, "bodyPr");
  const autofit = kid(own, "normAutofit");
  if (own !== null && kid(own, "prstTxWarp") !== null) {
    const warp = kid(own, "prstTxWarp")?.getAttribute("prst");
    if (warp !== null && warp !== "textNoShape") ctx.simplified.add("wordart");
  }
  const paragraphs = kids(txBody, "p").map((p): Paragraph => {
    const pPr = kid(p, "pPr");
    const level = Math.min(9, Math.max(1, Math.round((num(pPr, "lvl") ?? 0) + 1)));
    let style: ParaStyle = { run: {} };
    for (const container of chain) {
      style = mergePara(style, readParaStyle(kid(container, `lvl${level}pPr`), ctx));
    }
    // A shape's own font colour (its style's fontRef) wins over the deck's defaults.
    if (fontColor !== undefined) style = { ...style, run: { ...style.run, color: fontColor } };
    style = mergePara(style, readParaStyle(kid(ownList, `lvl${level}pPr`), ctx));
    style = mergePara(style, readParaStyle(pPr, ctx));
    const runs: Run[] = [];
    for (const child of Array.from(p.children)) {
      if (child.localName === "br") {
        runs.push({
          text: "",
          br: true,
          style: { ...style.run, ...defined(readRunStyle(kid(child, "rPr"), ctx)) },
          link: null,
        });
        continue;
      }
      if (child.localName !== "r" && child.localName !== "fld") continue;
      const rPr = kid(child, "rPr");
      if (
        rPr !== null &&
        (kid(rPr, "effectLst") !== null || kid(rPr, "ln") !== null || kid(rPr, "gradFill") !== null)
      ) {
        ctx.simplified.add("wordart");
      }
      const click = kid(rPr, "hlinkClick");
      const rel = click === null ? undefined : part.rels.get(rId(click, "id") ?? "");
      const link =
        rel !== undefined && rel.external && /^(https?:|mailto:)/i.test(rel.target.trim())
          ? slideLinkAddress(rel.target)
          : null;
      runs.push({
        text: kid(child, "t")?.textContent ?? "",
        br: false,
        style: { ...style.run, ...defined(readRunStyle(rPr, ctx)) },
        link,
      });
    }
    const end = { ...style.run, ...defined(readRunStyle(kid(p, "endParaRPr"), ctx)) };
    return { level, style, runs, end };
  });
  if (paragraphs.every((p) => p.runs.every((run) => run.text.trim() === ""))) return null;
  const inset = (name: string, fallback: number) => bodyAttr(name) ?? fallback;
  return {
    paragraphs,
    anchor,
    insets: [
      inset("tIns", 45_720),
      inset("rIns", 91_440),
      inset("bIns", 45_720),
      inset("lIns", 91_440),
    ],
    scale: autofit === null ? 1 : (num(autofit, "fontScale") ?? 100_000) / 100_000,
    spacingScale: autofit === null ? 1 : 1 - (num(autofit, "lnSpcReduction") ?? 0) / 100_000,
  };
}

const nameOf = (el: Element, fallback: string) => {
  const nv = Array.from(el.children).find((child) => child.localName.startsWith("nv"));
  const name = (kid(nv, "cNvPr")?.getAttribute("name") ?? "").replace(/[^\P{Cc}]/gu, "").trim();
  return (name === "" ? fallback : name).slice(0, NAME_MAX);
};
const hiddenShape = (el: Element) => {
  const nv = Array.from(el.children).find((child) => child.localName.startsWith("nv"));
  return flag(kid(nv, "cNvPr"), "hidden") === true;
};

const ROUND_PRESETS = new Set(["roundRect", "flowChartAlternateProcess"]);
const ELLIPSE_PRESETS = new Set(["ellipse", "flowChartConnector"]);
const RECT_PRESETS = new Set(["rect", "flowChartProcess", "snipRect", "plaque", "frame"]);
const LINE_PRESETS = /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/;

function lineOf(spPr: Element | null, style: Element | null, ctx: SlideCtx): Line | null {
  const ln = kid(spPr, "ln");
  const ref = kid(style, "lnRef");
  let color: string | undefined;
  const lnFill = ln === null ? undefined : solidOf(fillOf(ln, ctx));
  if (lnFill === "none") return null;
  if (lnFill !== undefined) color = lnFill;
  else if (ref !== null && (num(ref, "idx") ?? 0) > 0) color = colorOf(ref, ctx);
  if (color === undefined) return null;
  const width = num(ln, "w") ?? 12_700;
  const dash = kid(ln, "prstDash")?.getAttribute("val");
  return { color, width, dashed: dash != null && dash !== "solid" };
}

function readTree(
  tree: Element | null,
  ctx: SlideCtx,
  part: PartCtx,
  place: Place,
  out: PptxPart[],
  inherited: boolean,
): void {
  for (const child of Array.from(tree?.children ?? [])) {
    readShape(child, ctx, part, place, out, inherited);
  }
}

function readShape(
  el: Element,
  ctx: SlideCtx,
  part: PartCtx,
  place: Place,
  out: PptxPart[],
  inherited: boolean,
): void {
  switch (el.localName) {
    case "AlternateContent": {
      const fallback = kid(el, "Fallback");
      const chosen =
        fallback !== null && fallback.children.length > 0 ? fallback : kid(el, "Choice");
      for (const inner of Array.from(chosen?.children ?? []))
        readShape(inner, ctx, part, place, out, inherited);
      return;
    }
    case "grpSp": {
      if (hiddenShape(el)) return;
      const xfrm = kid(kid(el, "grpSpPr"), "xfrm");
      const off = kid(xfrm, "off");
      const ext = kid(xfrm, "ext");
      const chOff = kid(xfrm, "chOff");
      const chExt = kid(xfrm, "chExt");
      const ox = num(off, "x") ?? 0;
      const oy = num(off, "y") ?? 0;
      const cx = num(chOff, "x") ?? 0;
      const cy = num(chOff, "y") ?? 0;
      const sx = (num(chExt, "cx") ?? 0) > 0 ? (num(ext, "cx") ?? 0) / (num(chExt, "cx") ?? 1) : 1;
      const sy = (num(chExt, "cy") ?? 0) > 0 ? (num(ext, "cy") ?? 0) / (num(chExt, "cy") ?? 1) : 1;
      const inner: Place = (box) =>
        place({
          x: ox + (box.x - cx) * sx,
          y: oy + (box.y - cy) * sy,
          w: box.w * sx,
          h: box.h * sy,
        });
      readTree(el, ctx, part, inner, out, inherited);
      return;
    }
    case "sp":
    case "cxnSp":
      readSp(el, ctx, part, place, out, inherited);
      return;
    case "pic":
      readPic(el, ctx, part, place, out, null);
      return;
    case "graphicFrame":
      readFrame(el, ctx, part, place, out);
      return;
    case "contentPart":
      return;
  }
}

function readSp(
  el: Element,
  ctx: SlideCtx,
  part: PartCtx,
  place: Place,
  out: PptxPart[],
  inherited: boolean,
): void {
  if (hiddenShape(el)) return;
  const ph = placeholderOf(el);
  // A master's or layout's placeholders are only prompts for the slide's own.
  if (inherited && ph !== null) return;
  const spPr = kid(el, "spPr");
  let xfrm = xfrmOf(spPr);
  if (xfrm === null && ph !== null) {
    xfrm =
      xfrmOf(kid(findPlaceholder(ctx.layout, ph, false), "spPr")) ??
      xfrmOf(kid(findPlaceholder(ctx.master, ph, true), "spPr"));
  }
  if (xfrm === null) return;
  const box = place(xfrm);
  const name = nameOf(el, "Shape");
  const style = kid(el, "style");
  const geometry =
    kid(spPr, "prstGeom")?.getAttribute("prst") ??
    (kid(spPr, "custGeom") === null ? "rect" : "custom");
  const line = lineOf(spPr, style, ctx);
  if (LINE_PRESETS.test(geometry)) {
    if (line === null) return;
    const x1 = xfrm.flipH ? box.x + box.w : box.x;
    const x2 = xfrm.flipH ? box.x : box.x + box.w;
    const y1 = xfrm.flipV ? box.y + box.h : box.y;
    const y2 = xfrm.flipV ? box.y : box.y + box.h;
    const ln = kid(spPr, "ln");
    const tipAt = (end: string) => {
      const type = kid(ln, end)?.getAttribute("type");
      return type != null && type !== "none";
    };
    const head = tipAt("headEnd");
    const tail = tipAt("tailEnd");
    const [a, b] =
      head && !tail
        ? [
            { x: x2, y: y2 },
            { x: x1, y: y1 },
          ]
        : [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ];
    out.push({ kind: "line", name, a, b, line, arrow: head || tail });
    return;
  }
  const blip = at(spPr, "blipFill", "blip");
  if (blip !== null) {
    readPic(el, ctx, part, place, out, { blip, box, xfrm });
    return;
  }
  let fill = fillOf(spPr, ctx);
  const fillRef = kid(style, "fillRef");
  if (fill === undefined && fillRef !== null && (num(fillRef, "idx") ?? 0) > 0)
    fill = colorOf(fillRef, ctx);
  const fontColor = colorOf(kid(style, "fontRef"), ctx);
  const text = readText(el, ph, ctx, part, !inherited, fontColor);
  const shown = (fill !== undefined && fill !== "none") || line !== null;
  if (text === null && !shown) return;
  const known =
    RECT_PRESETS.has(geometry) || ROUND_PRESETS.has(geometry) || ELLIPSE_PRESETS.has(geometry);
  if (!known && shown) {
    ctx.simplified.add("shape");
    if (text === null) {
      out.push({ kind: "missing", name, box, label: "Shape", fill: solidOf(fill) ?? null });
      return;
    }
  }
  const adj = Array.from(at(spPr, "prstGeom", "avLst")?.children ?? []).find(
    (gd) => gd.getAttribute("name") === "adj",
  );
  const adjValue = Number(/^val\s+(-?\d+)$/.exec(adj?.getAttribute("fmla") ?? "")?.[1] ?? 16_667);
  out.push({
    kind: "box",
    name,
    box,
    rotation: xfrm.rot,
    fill: fill === undefined || fill === "none" ? null : fill,
    line,
    radius: ELLIPSE_PRESETS.has(geometry)
      ? "ellipse"
      : ROUND_PRESETS.has(geometry)
        ? (Math.min(box.w, box.h) * Math.min(50_000, Math.max(0, adjValue))) / 100_000
        : "none",
    text,
  });
}

function readPic(
  el: Element,
  ctx: SlideCtx,
  part: PartCtx,
  place: Place,
  out: PptxPart[],
  filled: { blip: Element; box: Box; xfrm: NonNullable<ReturnType<typeof xfrmOf>> } | null,
): void {
  if (hiddenShape(el)) return;
  const name = nameOf(el, "Picture");
  const xfrm = filled?.xfrm ?? xfrmOf(kid(el, "spPr"));
  if (xfrm === null) return;
  const box = filled?.box ?? place(xfrm);
  const nvPr = at(el, "nvPicPr", "nvPr");
  if (kid(nvPr, "videoFile") !== null || nvPr?.getElementsByTagNameNS("*", "media").length) {
    ctx.simplified.add(kid(nvPr, "audioFile") !== null ? "sound" : "video");
  } else if (kid(nvPr, "audioFile") !== null) {
    ctx.simplified.add("sound");
  }
  const blipFill = filled === null ? kid(el, "blipFill") : filled.blip.parentElement;
  const blip = filled?.blip ?? kid(blipFill, "blip");
  const embedded = part.rels.get(rId(blip, "embed") ?? "");
  if (embedded === undefined || embedded.external) {
    ctx.simplified.add(rId(blip, "link") !== null ? "linked-picture" : "picture");
    out.push({ kind: "missing", name, box, label: "Picture", fill: null });
    return;
  }
  const rect = kid(blipFill, "srcRect");
  const edge = (side: string) => Math.max(0, num(rect, side) ?? 0);
  const [l, t, r, b] = [edge("l"), edge("t"), edge("r"), edge("b")];
  ctx.media.add(embedded.target);
  out.push({
    kind: "picture",
    name,
    box,
    rotation: xfrm.rot,
    flip: { h: xfrm.flipH, v: xfrm.flipV },
    media: embedded.target,
    alt: (at(el, "nvPicPr", "cNvPr")?.getAttribute("descr") ?? "").slice(0, 300),
    crop:
      l + t + r + b === 0
        ? null
        : { x: l + r === 0 ? 50 : (l / (l + r)) * 100, y: t + b === 0 ? 50 : (t / (t + b)) * 100 },
    ...(l + t + r + b === 0
      ? {}
      : {
          cut: {
            x: l / 100_000,
            y: t / 100_000,
            w: 1 - (l + r) / 100_000,
            h: 1 - (t + b) / 100_000,
          },
        }),
  });
}

const GRAPHIC_LABELS: ReadonlyArray<readonly [RegExp, PptxSimplified, string]> = [
  [/\/chart$|chartex/i, "chart", "Chart"],
  [/\/diagram$/i, "smartart", "SmartArt diagram"],
  [/\/ole$/i, "object", "Embedded object"],
];

function readFrame(el: Element, ctx: SlideCtx, part: PartCtx, place: Place, out: PptxPart[]): void {
  if (hiddenShape(el)) return;
  const xfrm = kid(el, "xfrm");
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  if (off === null || ext === null) return;
  const box = place({
    x: num(off, "x") ?? 0,
    y: num(off, "y") ?? 0,
    w: num(ext, "cx") ?? 0,
    h: num(ext, "cy") ?? 0,
  });
  const data = at(el, "graphic", "graphicData");
  const uri = data?.getAttribute("uri") ?? "";
  const name = nameOf(el, "Object");
  const table = kid(data, "tbl");
  if (table !== null) {
    out.push(readTable(table, name, box, ctx));
    return;
  }
  // An embedded object or newer drawing often carries a picture of itself.
  const picture = Array.from(data?.getElementsByTagNameNS("*", "pic") ?? [])[0];
  if (picture !== undefined) {
    const before = out.length;
    readPic(picture, ctx, part, () => box, out, null);
    const added = out[before];
    if (added?.kind === "picture") {
      out[before] = { ...added, box, name };
      return;
    }
    out.length = before;
  }
  const [, kind, label] = GRAPHIC_LABELS.find(([pattern]) => pattern.test(uri)) ?? [
    null,
    "object" as const,
    "Object",
  ];
  ctx.simplified.add(kind);
  out.push({ kind: "missing", name, box, label, fill: null });
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

function readTable(table: Element, name: string, box: Box, ctx: SlideCtx): PptxPart {
  const tblPr = kid(table, "tblPr");
  const widths = kids(kid(table, "tblGrid"), "gridCol").map((col) =>
    Math.max(1, num(col, "w") ?? 1),
  );
  const aligns: RoomTableAlign[] = [];
  let size: number | undefined;
  const rows = kids(table, "tr").map((tr, rowIndex) =>
    kids(tr, "tc").map((tc, colIndex) => {
      if (flag(tc, "hMerge") === true || flag(tc, "vMerge") === true) return "";
      const paragraphs = kids(kid(tc, "txBody"), "p");
      if (rowIndex === 0 || aligns[colIndex] === undefined) {
        const algn = kid(paragraphs[0] ?? null, "pPr")?.getAttribute("algn");
        if (aligns[colIndex] === undefined || algn != null) {
          aligns[colIndex] = algn === "ctr" ? "center" : algn === "r" ? "right" : "left";
        }
      }
      return paragraphs
        .map((p) =>
          kids(p, "r")
            .map((r) => {
              const rPr = kid(r, "rPr");
              const sz = num(rPr, "sz");
              if (size === undefined && sz !== undefined) size = sz / 100;
              const text = escapeHtml(kid(r, "t")?.textContent ?? "");
              return flag(rPr, "b") === true && text !== "" ? `<strong>${text}</strong>` : text;
            })
            .join(""),
        )
        .join("<br>");
    }),
  );
  return {
    kind: "table",
    name,
    box,
    rows,
    header: flag(tblPr, "firstRow") === true,
    stripes: flag(tblPr, "bandRow") === true,
    size: (size ?? 18) * EMU_PER_POINT * ctx.frame.scale,
    widths,
    aligns,
  };
}

const attr = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "&#10;");

const round = (value: number) => Math.round(value * 10) / 10;

/** A CSS string, each character escaped as hex, so nothing from the file can end it. */
const cssString = (text: string) =>
  `"${Array.from(text)
    .map((c) => `\\${c.codePointAt(0)!.toString(16)} `)
    .join("")}"`;

const ROMAN: ReadonlyArray<readonly [number, string]> = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];
const roman = (value: number) => {
  let left = value;
  let out = "";
  for (const [amount, letters] of ROMAN) {
    while (left >= amount) {
      out += letters;
      left -= amount;
    }
  }
  return out;
};
const alpha = (value: number) => {
  let left = value;
  let out = "";
  while (left > 0) {
    left -= 1;
    out = String.fromCharCode(97 + (left % 26)) + out;
    left = Math.floor(left / 26);
  }
  return out;
};

/** A numbered paragraph's label, as PowerPoint writes it for `scheme`. */
export function pptxNumberLabel(scheme: string, value: number): string {
  const base = /^alphaLc/.test(scheme)
    ? alpha(value)
    : /^alphaUc/.test(scheme)
      ? alpha(value).toUpperCase()
      : /^romanLc/.test(scheme)
        ? roman(value)
        : /^romanUc/.test(scheme)
          ? roman(value).toUpperCase()
          : String(value);
  return /ParenBoth$/.test(scheme)
    ? `(${base})`
    : /ParenR$/.test(scheme)
      ? `${base})`
      : /Plain$/.test(scheme)
        ? base
        : `${base}.`;
}

interface Writer {
  readonly px: (emu: number) => number;
  readonly pt: (points: number) => number;
  readonly x: (emu: number) => number;
  readonly y: (emu: number) => number;
  readonly font: (name: string | undefined) => string | undefined;
}

const writerOf = (frame: PptxFrame, fonts: Map<string, string>, used: Set<string>): Writer => ({
  px: (emu) => round(emu * frame.scale),
  pt: (points) => round(points * EMU_PER_POINT * frame.scale),
  x: (emu) => round(frame.left + emu * frame.scale),
  y: (emu) => round(frame.top + emu * frame.scale),
  font: (name) => {
    if (name === undefined) return undefined;
    const family = pptxFontFor(name);
    if (family.toLowerCase() !== name.trim().toLowerCase())
      fonts.set(name.trim().slice(0, 60), family);
    used.add(family);
    return family;
  },
});

const placeCss = (w: Writer, box: Box) =>
  `position:absolute;left:${w.x(box.x)}px;top:${w.y(box.y)}px;width:${w.px(box.w)}px;height:${w.px(box.h)}px`;

const familyCss = (family: string) => SLIDE_FONT_LINKS[family]?.css ?? "Inter,Arial,sans-serif";

function runCss(style: RunStyle, base: RunStyle, scale: number, w: Writer): string {
  const out: string[] = [];
  if (style.size !== undefined && style.size !== base.size)
    out.push(`font-size:${w.pt(style.size * scale)}px`);
  if ((style.bold ?? false) !== (base.bold ?? false))
    out.push(`font-weight:${style.bold === true ? 700 : 400}`);
  if ((style.italic ?? false) !== (base.italic ?? false))
    out.push(`font-style:${style.italic === true ? "italic" : "normal"}`);
  const decoration = [
    style.underline === true ? "underline" : "",
    style.strike === true ? "line-through" : "",
  ]
    .filter(Boolean)
    .join(" ");
  if (decoration !== "") out.push(`text-decoration:${decoration}`);
  if (style.color !== undefined && style.color !== base.color) out.push(`color:${style.color}`);
  const family = w.font(style.font);
  if (family !== undefined && style.font !== base.font)
    out.push(`font-family:${familyCss(family)}`);
  if (style.caps === true) out.push("text-transform:uppercase");
  if (style.baseline !== undefined && style.baseline !== 0) {
    out.push(`vertical-align:${style.baseline > 0 ? "super" : "sub"}`, "font-size:.7em");
  }
  return out.join(";");
}

/** The most common value of a run property across the text, by characters. */
function common<K extends keyof RunStyle>(
  paragraphs: ReadonlyArray<Paragraph>,
  key: K,
): RunStyle[K] {
  const counts = new Map<RunStyle[K], number>();
  for (const p of paragraphs) {
    for (const run of p.runs) {
      if (run.br) continue;
      counts.set(run.style[key], (counts.get(run.style[key]) ?? 0) + Math.max(1, run.text.length));
    }
  }
  let best: RunStyle[K] = undefined as RunStyle[K];
  let most = -1;
  for (const [value, count] of counts) {
    if (count > most) {
      best = value;
      most = count;
    }
  }
  return best;
}

function textHtml(text: TextBody, w: Writer): { css: string; html: string } {
  const base: RunStyle = {
    size: common(text.paragraphs, "size") ?? 18,
    bold: common(text.paragraphs, "bold"),
    italic: common(text.paragraphs, "italic"),
    color: common(text.paragraphs, "color"),
    font: common(text.paragraphs, "font"),
  };
  const family = w.font(base.font);
  const boxCss = [
    `font-size:${w.pt((base.size ?? 18) * text.scale)}px`,
    `font-family:${familyCss(family ?? "Inter")}`,
    `font-weight:${base.bold === true ? 700 : 400}`,
    `color:${base.color ?? "#000000"}`,
    ...(base.italic === true ? ["font-style:italic"] : []),
  ];
  if (family === undefined) w.font("Inter");
  const counters: number[] = [];
  let list: string[] | null = null;
  const blocks: string[] = [];
  const closeList = () => {
    if (list !== null) blocks.push(`<ul style="margin:0;padding:0">${list.join("")}</ul>`);
    list = null;
  };
  for (const p of text.paragraphs) {
    const style = p.style;
    const css: string[] = [];
    const align =
      style.align === "ctr"
        ? "center"
        : style.align === "r"
          ? "right"
          : style.align === "just"
            ? "justify"
            : null;
    if (align !== null) css.push(`text-align:${align}`);
    css.push(
      `line-height:${round(1.2 * (style.lineSpacing ?? 1) * text.spacingScale * 100) / 100}`,
    );
    if (style.before !== undefined && style.before > 0)
      css.push(`margin-top:${w.pt(style.before * text.spacingScale)}px`);
    if (style.after !== undefined && style.after > 0)
      css.push(`margin-bottom:${w.pt(style.after * text.spacingScale)}px`);
    const runs = p.runs
      .map((run) => {
        if (run.br) return "<br>";
        if (run.text === "") return "";
        const css = runCss(run.style, base, text.scale, w);
        const inner = escapeHtml(run.text);
        const span = css === "" ? inner : `<span style="${attr(css)}">${inner}</span>`;
        return run.link === null
          ? span
          : `<a href="${attr(run.link)}" target="_blank" rel="noopener noreferrer">${span}</a>`;
      })
      .join("");
    const emptyCss =
      p.runs.length === 0 && p.end.size !== undefined && p.end.size !== base.size
        ? `;font-size:${w.pt(p.end.size * text.scale)}px`
        : "";
    const content = runs === "" ? "<br>" : runs;
    const bullet = style.bullet;
    const listed = bullet !== undefined && bullet.kind !== "none" && runs !== "";
    for (let level = p.level; level < counters.length; level++) counters[level] = 0;
    if (!listed) {
      counters.length = Math.min(counters.length, p.level - 1);
      closeList();
      if (style.marL !== undefined && style.marL > 0) css.push(`margin-left:${w.px(style.marL)}px`);
      blocks.push(`<p style="${attr(["margin:0", ...css].join(";") + emptyCss)}">${content}</p>`);
      continue;
    }
    let marker: string;
    if (bullet.kind === "number") {
      const index = p.level - 1;
      counters[index] = (counters[index] ?? 0) === 0 ? bullet.start : (counters[index] ?? 0) + 1;
      marker = `${pptxNumberLabel(bullet.scheme, counters[index] ?? 1)} `;
    } else {
      counters[p.level - 1] = 0;
      marker = `${bullet.char} `;
    }
    const indent = style.marL ?? (p.level - 1) * 457_200 + 342_900;
    css.push(`margin-left:${w.px(Math.max(0, indent))}px`, `list-style-type:${cssString(marker)}`);
    if (style.bulletColor !== undefined) css.push(`--tj-bullet:${style.bulletColor}`);
    list ??= [];
    list.push(`<li style="${attr(css.join(";") + emptyCss)}">${content}</li>`);
  }
  closeList();
  const [top, right, bottom, left] = text.insets.map((inset) => w.px(inset));
  boxCss.push(
    `padding:${top}px ${right}px ${bottom}px ${left}px`,
    "display:flex",
    "flex-direction:column",
    `justify-content:${text.anchor === "ctr" ? "center" : text.anchor === "b" ? "flex-end" : "flex-start"}`,
    "white-space:pre-wrap",
    "overflow-wrap:break-word",
  );
  return { css: boxCss.join(";"), html: blocks.join("") };
}

function partHtml(part: PptxPart, w: Writer, pictures: ReadonlyMap<string, string | null>): string {
  const name = attr(part.name);
  switch (part.kind) {
    case "box": {
      const css = [placeCss(w, part.box), "margin:0", "box-sizing:border-box"];
      if (part.fill !== null) css.push(`background:${part.fill}`);
      if (part.line !== null) {
        css.push(
          `border:${Math.max(1, w.px(part.line.width))}px ${part.line.dashed ? "dashed" : "solid"} ${part.line.color}`,
        );
      }
      if (part.radius === "ellipse") css.push("border-radius:50%");
      else if (part.radius !== "none" && part.radius > 0)
        css.push(`border-radius:${w.px(part.radius)}px`);
      if (part.rotation !== 0) css.push(`transform:rotate(${round(part.rotation)}deg)`);
      const text = part.text === null ? null : textHtml(part.text, w);
      if (text !== null) css.push(text.css);
      return `<div data-tj-name="${name}" style="${attr(css.join(";"))}">${text?.html ?? ""}</div>`;
    }
    case "picture": {
      const kept = pictures.get(part.media) ?? null;
      const src = kept === null ? null : slideImageAddress(kept);
      if (src === null) return missingHtml(part.name, part.box, "Picture", null, w);
      const transforms = [
        part.rotation !== 0 ? `rotate(${round(part.rotation)}deg)` : "",
        part.flip.h || part.flip.v ? `scale(${part.flip.h ? -1 : 1},${part.flip.v ? -1 : 1})` : "",
      ].filter(Boolean);
      const css = [
        placeCss(w, part.box),
        "margin:0",
        part.crop === null
          ? "object-fit:fill"
          : `object-fit:cover;object-position:${round(part.crop.x)}% ${round(part.crop.y)}%`,
        ...(transforms.length > 0 ? [`transform:${transforms.join(" ")}`] : []),
      ];
      const lock = part.locked === true ? " data-tj-lock" : "";
      const cut = CROPS.parse(part.cut === undefined ? null : CROPS.attr(part.cut));
      if (cut !== null) {
        // The crop as the editor keeps it: the whole picture in a box, stretched as the file has it.
        const inside = CROPS.imageStyle(
          { x: -cut.x / cut.w, y: -cut.y / cut.h, w: 1 / cut.w, h: 1 / cut.h },
          { w: 1, h: 1 },
        );
        const box = [placeCss(w, part.box), "margin:0", "overflow:hidden", ...css.slice(3)];
        return `<div data-tj-name="${name}"${lock} ${CROPS.ATTR}="${CROPS.attr(cut)}" style="${attr(box.join(";"))}"><img src="${attr(src)}" alt="${attr(part.alt)}" style="position:absolute;left:${inside.left};top:${inside.top};width:${inside.width};height:${inside.height};max-width:none;max-height:none;margin:0;object-fit:fill"></div>`;
      }
      return `<img data-tj-name="${name}"${lock} src="${attr(src)}" alt="${attr(part.alt)}" style="${attr(css.join(";"))}">`;
    }
    case "line": {
      const stroke = Math.max(1, w.px(part.line.width));
      const a = { x: w.x(part.a.x), y: w.y(part.a.y) };
      const b = { x: w.x(part.b.x), y: w.y(part.b.y) };
      const pad = Math.max(24, stroke * 4);
      const left = Math.round(Math.min(a.x, b.x) - pad);
      const top = Math.round(Math.min(a.y, b.y) - pad);
      const width = Math.round(Math.abs(b.x - a.x) + pad * 2);
      const height = Math.round(Math.abs(b.y - a.y) + pad * 2);
      const ax = Math.round(a.x - left);
      const ay = Math.round(a.y - top);
      const bx = Math.round(b.x - left);
      const by = Math.round(b.y - top);
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const ux = (bx - ax) / length;
      const uy = (by - ay) / length;
      const head = Math.max(18, stroke * 4);
      const end = part.arrow
        ? { x: Math.round(bx - ux * head * 0.6), y: Math.round(by - uy * head * 0.6) }
        : { x: bx, y: by };
      const dash = part.line.dashed ? ` stroke-dasharray="${stroke * 3} ${stroke * 2}"` : "";
      const segment = (color: string, strokeWidth: number, extra = "") =>
        `<line x1="${ax}" y1="${ay}" x2="${end.x}" y2="${end.y}" stroke="${color}" stroke-width="${strokeWidth}"${extra}/>`;
      const half = head * 0.45;
      const bx0 = bx - ux * head;
      const by0 = by - uy * head;
      const tip = part.arrow
        ? `<path data-tj-tip="${bx}" data-tj-tip-y="${by}" d="M${bx} ${by}L${Math.round(bx0 - uy * half)} ${Math.round(by0 + ux * half)}L${Math.round(bx0 + uy * half)} ${Math.round(by0 - ux * half)}Z" fill="${part.line.color}"/>`
        : "";
      return `<svg data-tj-line="" data-tj-name="${name}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;overflow:visible">${segment("transparent", 24)}${segment(part.line.color, stroke, ` stroke-linecap="round"${dash}`)}${tip}</svg>`;
    }
    case "table": {
      const kit = roomSlideTableKit();
      const html = kit.html({
        cells: part.rows,
        header: part.header,
        fill: part.header ? "accent" : "none",
        stripes: part.stripes,
        lines: true,
        size: part.size,
        widths: part.widths,
        aligns: part.aligns,
      });
      return html.replace(
        /^<table data-tj-name="Table" (class="[^"]*") style="position:absolute;left:0px;top:0px;width:\d+px;/,
        `<table data-tj-name="${name}" $1 style="position:absolute;left:${w.x(part.box.x)}px;top:${w.y(part.box.y)}px;width:${w.px(part.box.w)}px;`,
      );
    }
    case "missing":
      return missingHtml(part.name, part.box, part.label, part.fill, w);
  }
}

function missingHtml(
  name: string,
  box: Box,
  label: string,
  fill: string | null,
  w: Writer,
): string {
  const css = [
    placeCss(w, box),
    "margin:0",
    "box-sizing:border-box",
    "display:grid",
    "place-items:center",
    "text-align:center",
    "padding:12px",
    `background:${fill ?? "#f4f4f5"}`,
    "border:3px dashed #a1a1aa",
    "color:#52525b",
    `font:500 ${Math.max(16, Math.min(32, w.px(box.h) / 4))}px/1.3 ${familyCss("Inter")}`,
  ];
  w.font("Inter");
  return `<div data-tj-name="${attr(`${label} (not brought in): ${name}`.slice(0, NAME_MAX))}" style="${attr(css.join(";"))}">${escapeHtml(label)}</div>`;
}

/**
 * The slide page for one read slide. `pictures` holds each picture's address on the board, or
 * null for one that could not be kept, which then shows as a labelled box. Fonts the deck named
 * that the editor does not offer are added to `swappedFonts`, with what they became.
 */
export function pptxSlidePage(
  slide: PptxSlide,
  frame: PptxFrame,
  pictures: ReadonlyMap<string, string | null>,
  swappedFonts: Map<string, string> = new Map(),
): string {
  const used = new Set<string>();
  const w = writerOf(frame, swappedFonts, used);
  const elements: string[] = [];
  const backgroundSrc =
    slide.backgroundPicture === null ? null : (pictures.get(slide.backgroundPicture) ?? null);
  if (backgroundSrc !== null) {
    elements.push(
      partHtml(
        {
          kind: "picture",
          name: "Background picture",
          box: { x: 0, y: 0, w: frame.width, h: frame.height },
          rotation: 0,
          flip: { h: false, v: false },
          media: slide.backgroundPicture ?? "",
          alt: "",
          crop: { x: 50, y: 50 },
          locked: true,
        },
        w,
        pictures,
      ),
    );
  }
  for (const part of slide.parts) elements.push(partHtml(part, w, pictures));
  const links = Array.from(used)
    .flatMap((family) => {
      const href = SLIDE_FONT_LINKS[family]?.href;
      return href === undefined
        ? []
        : [`<link rel="stylesheet" data-tj-font="${attr(family)}" href="${attr(href)}">`];
    })
    .join("\n");
  const background =
    slide.background === null || slide.background === "none" ? "#ffffff" : slide.background;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${escapeHtml(slide.title)}</title>${slide.notes === "" ? "" : `\n<meta name="tinkjam-notes" content="${attr(slide.notes)}">`}
${slideThemeHead(undefined)}${links === "" ? "" : `\n${links}`}
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden}section>*{margin:0;box-sizing:border-box}section li::marker{color:var(--tj-bullet,inherit)}</style>
</head>
<body>
<section${slide.hidden ? " data-tj-skip" : ""} style="${attr(`background:${background}`)}">
${elements.join("\n")}
</section>
</body>
</html>
`;
}

/**
 * A stand-in slide for one that could not be kept, saying why on the slide.
 * @public Reached through the import's dynamic `import()`, which knip does not follow.
 */
export function pptxStandInPage(title: string, hidden: boolean, why: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${escapeHtml(title)}</title>
${slideThemeHead(undefined)}
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#ffffff}</style>
</head>
<body>
<section${hidden ? " data-tj-skip" : ""}>
${missingHtml("Slide", { x: 0, y: 0, w: 1920, h: 1080 }, `${title}: ${why}`, null, writerOf({ scale: 1, left: 0, top: 0, width: 1920, height: 1080 }, new Map(), new Set()))}
</section>
</body>
</html>
`;
}
