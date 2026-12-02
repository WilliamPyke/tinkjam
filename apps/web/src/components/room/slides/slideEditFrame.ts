import type { roomSlideChartKit } from "@t3tools/shared/roomSlideChart";
import type { roomSlideTableKit } from "@t3tools/shared/roomSlideTable";

import type { slideArranged, slideFreeSpot } from "./slideArrange.logic";
import type { slideClipKit } from "./slideClipKit";
import type { slideTypedLines } from "./slideLines";
import type { slideTextKit } from "./slideText.logic";
import type { slideBlockFrame } from "./slideBlockFrame";
import type { slideCropKit } from "./slideCrop.logic";
import type { slideMediaFrame } from "./slideMediaFrame";
import type { slideGeometryKit } from "./slideGeometry.logic";
import type { slideTransformFrame } from "./slideTransformFrame";
import type { slideShapeKit } from "./slideShapes.logic";
import type { slideGradientKit } from "./slideGradient.logic";
import type { slideConnectorKit } from "./slideConnector.logic";
import type { slideConnectorFrame } from "./slideConnectorFrame";
import type { slideGuideFrame } from "./slideGuideFrame";
import type { slidePollKit } from "./slidePoll.logic";
import type { roomSlidePlayKit } from "@t3tools/shared/roomSlidePlay";
import type { slidePlayFrame } from "./slidePlayFrame";

/**
 * Our script in the slide editor's frame, turned into text, so it uses nothing outside itself,
 * `arranged` and `textKit` (handed in the same way). It selects, moves, resizes and retypes the
 * section's children here at full speed, and posts what is selected and, after each finished
 * change, the section's HTML.
 */
export function slideEditPage(
  config: {
    readonly source: string;
    readonly htmlMax: number;
    readonly width: number;
    readonly height: number;
    /** Each family the panel offers: what to set, and the stylesheet that loads it. */
    readonly fonts: Readonly<Record<string, { readonly css: string; readonly href: string }>>;
  },
  arranged: typeof slideArranged,
  textKit: typeof slideTextKit,
  blockFrame: typeof slideBlockFrame,
  tableKit: typeof roomSlideTableKit,
  chartKit: typeof roomSlideChartKit,
  clipKit: typeof slideClipKit,
  typedLines: typeof slideTypedLines,
  freeSpot: typeof slideFreeSpot,
  mediaFrame: typeof slideMediaFrame,
  cropKit: typeof slideCropKit,
  geometryKit: typeof slideGeometryKit,
  transformFrame: typeof slideTransformFrame,
  shapeKit: typeof slideShapeKit,
  gradientKit: typeof slideGradientKit,
  connectorKit: typeof slideConnectorKit,
  connectorFrame: typeof slideConnectorFrame,
  guideFrame: typeof slideGuideFrame,
  pollKit: typeof slidePollKit,
  playFrame: typeof slidePlayFrame,
  playKit: typeof roomSlidePlayKit,
): void {
  const tools = textKit();
  const polls = pollKit();
  const clips = clipKit();
  const found =
    document.body.querySelector(":scope > section") ?? document.querySelector("section");
  if (!(found instanceof HTMLElement)) return;
  let section: HTMLElement = found;
  // The group being edited inside, or the section.
  let scope: HTMLElement = section;
  type Box = { l: number; t: number; r: number; b: number };
  type Point = { x: number; y: number };
  type Frame = {
    x: number;
    y: number;
    w: number;
    h: number;
    m: Array<number>;
    ox: number;
    oy: number;
  };
  type Gesture =
    | {
        kind: "move";
        start: Point;
        moved: boolean;
        box: Box;
        copy: boolean;
        items: Array<{
          el: Element;
          left: number;
          top: number;
          ends: { a: Point; b: Point } | null;
        }>;
      }
    | {
        kind: "resize";
        el: HTMLElement | SVGElement;
        handle: string;
        start: Point;
        inverse: Array<number>;
        left: number;
        top: number;
        w: number;
        h: number;
        frame: Frame;
        textual: boolean;
        image: boolean;
      }
    | { kind: "end"; el: SVGSVGElement; end: "a" | "b"; other: Point }
    | { kind: "marquee"; from: Point; to: Point; base: Array<Element> }
    | { kind: "pan"; x: number; y: number };
  let selected: Array<Element> = [];
  let hovered: Element | null = null;
  let editing: {
    root: Element;
    block: HTMLElement;
    before: string | null;
    html: string;
    /** The words as last posted while typing. */
    saved: string;
    /** Typing in a shape that had no text: its style before, to put back if none is typed. */
    shape: { before: string | null } | null;
  } | null = null;
  // Words being typed are posted after a short pause, and at least this often while typing goes on.
  const TYPING_PAUSE_MS = 200;
  const TYPING_MOST_MS = 1_000;
  let typingTimer = 0;
  let typingSince = 0;
  let gesture: Gesture | null = null;
  let guides: Array<{ x?: number; y?: number; from: number; to: number }> = [];
  let gaps: Array<{ x?: number; y?: number; from: number; to: number }> = [];
  let badges: Array<{ index: number; text: string }> = [];
  let scale = 1;
  let color = "#2f5bea";
  let ink = "#ffffff";
  let nudgeTimer = 0;
  let spaceHeld = false;
  let pendingTag: string | null = null;
  const W = config.width;
  const H = config.height;
  const SKIP = /^(TEMPLATE|STYLE|SCRIPT|META|LINK|TITLE|NOSCRIPT|BASE)$/;
  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const GROUP = "data-tj-group";
  const UNDER = "data-tj-under";
  const LOCK = "data-tj-lock";
  const HIDE = "data-tj-hide";
  const LINE = "data-tj-line";
  const PROMPT = "data-tj-prompt";
  const SVG = "http://www.w3.org/2000/svg";
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden";
  // Closed, so the slide's own styles never reach the outlines and handles.
  const root = host.attachShadow({ mode: "closed" });
  const say = (message: Record<string, unknown>) =>
    window.parent.postMessage(Object.assign({ source: config.source }, message), "*");
  const tables = tableKit();
  const shapes = shapeKit();
  const grads = gradientKit();
  const blocks = blockFrame(
    {
      selected: () => selected,
      editingBlock: () => editing?.block ?? null,
      startEditing: (el, block) => startEditing(el, block),
      stopEditing: () => stopEditing(),
      commit: () => commit(),
      report: () => report(),
      draw: () => draw(),
      scale: () => scale,
      color: () => color,
      ink: () => ink,
      setCursor: (cursor) => setCursor(cursor),
    },
    tables,
    chartKit(),
  );
  const media = mediaFrame(
    {
      selected: () => selected,
      select: (els) => select(els),
      kindOf: (el) => kindOf(el),
      isLocked: (el) => isLocked(topOf(el)),
      pin: (el) => pin(el),
      frameOf: (el) => frameOf(el),
      point: (f, x, y) => point(f, x, y),
      origin: () => origin(),
      toSlide: (event) => toSlide(event),
      commit: () => commit(),
      report: () => report(),
      draw: () => draw(),
      scale: () => scale,
      color: () => color,
      setCursor: (cursor) => setCursor(cursor),
    },
    cropKit(),
  );
  const transform = transformFrame(
    {
      selected: () => selected,
      busy: () => gesture !== null || editing !== null,
      isLine: (el): el is SVGSVGElement => isLine(el),
      isLocked: (el) => isLocked(topOf(el)),
      isHidden: (el) => isHidden(el),
      kindOf: (el) => kindOf(el),
      items: () => items(),
      frameOf: (el) => frameOf(el),
      point: (f, x, y) => point(f, x, y),
      boxOf: (el) => boxOf(el),
      pin: (el) => pin(el),
      endsOf: (svg) => endsOf(svg),
      setLine: (svg, a, b) => setLine(svg, a, b),
      toSlide: (event) => toSlide(event),
      origin: () => origin(),
      extraLines: () => rulers.lines(),
      commit: () => commit(),
      report: () => report(),
      draw: () => draw(),
      scale: () => scale,
      color: () => color,
      ink: () => ink,
      setCursor: (cursor) => setCursor(cursor),
      width: config.width,
      height: config.height,
    },
    geometryKit(),
  );
  const rulers = guideFrame({
    toSlide: (event) => toSlide(event),
    origin: () => origin(),
    scale: () => scale,
    color: () => color,
    ink: () => ink,
    setCursor: (cursor) => setCursor(cursor),
    draw: () => draw(),
    changed: (lines) => say({ type: "guides", xs: lines.xs, ys: lines.ys }),
    width: config.width,
    height: config.height,
    margin: 4000,
  });
  const connectors = connectorFrame(
    {
      section: () => section,
      selected: () => selected,
      isLine: (el): el is SVGSVGElement => isLine(el),
      isLocked: (el) => isLocked(topOf(el)),
      isHidden: (el) => isHidden(el),
      items: () => items(),
      frameOf: (el) => frameOf(el),
      point: (f, x, y) => point(f, x, y),
      plainEnds: (svg) => endsOf(svg),
      origin: () => origin(),
      scale: () => scale,
      color: () => color,
      hex: (value) => hex(value),
    },
    connectorKit(),
  );
  const plays = playFrame(
    {
      section: () => section,
      selected: () => selected,
      items: () => items(),
      commit: () => commit(),
      report: () => report(),
      draw: () => draw(),
      color: () => color,
      ink: () => ink,
      say: (message) => say(message),
    },
    playKit(),
  );

  const isLocked = (el: Element) => el.hasAttribute(LOCK);
  const isHidden = (el: Element) =>
    el.hasAttribute(HIDE) || getComputedStyle(el).visibility === "hidden";
  const isLine = (el: Element): el is SVGSVGElement =>
    el instanceof SVGSVGElement && el.hasAttribute(LINE);
  const items = () => Array.from(scope.children).filter((el) => !SKIP.test(el.tagName));
  /** What can be picked on the slide: shown and not locked. */
  const pickable = () => items().filter((el) => !isLocked(el) && !isHidden(el));
  const childOf = (node: Node | null, within: Element = scope): Element | null => {
    let el: Element | null = node instanceof Element ? node : (node?.parentElement ?? null);
    while (el !== null && el.parentElement !== within) el = el.parentElement;
    return el !== null && !SKIP.test(el.tagName) ? el : null;
  };
  const topOf = (el: Element) => childOf(el, section) ?? el;
  const indexOf = (el: Element) => Array.from(section.children).indexOf(topOf(el));
  const origin = () => {
    const rect = section.getBoundingClientRect();
    return { x: rect.left + section.clientLeft, y: rect.top + section.clientTop };
  };
  const toSlide = (event: { clientX: number; clientY: number }) => {
    const o = origin();
    return { x: event.clientX - o.x, y: event.clientY - o.y };
  };
  const matrixOf = (transform: string): Array<number> => {
    const values = /\(([^)]*)\)/.exec(transform)?.[1]?.split(",").map(parseFloat) ?? [];
    if (values.length === 6 && values.every(Number.isFinite)) return values;
    if (values.length === 16 && values.every(Number.isFinite)) {
      return [
        values[0] ?? 1,
        values[1] ?? 0,
        values[4] ?? 0,
        values[5] ?? 1,
        values[12] ?? 0,
        values[13] ?? 0,
      ];
    }
    return [1, 0, 0, 1, 0, 0];
  };
  const multiply = (p: Array<number>, q: Array<number>): Array<number> => {
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = p;
    const [g = 1, h = 0, i = 0, j = 1, k = 0, l = 0] = q;
    return [
      a * g + c * h,
      b * g + d * h,
      a * i + c * j,
      b * i + d * j,
      a * k + c * l + e,
      b * k + d * l + f,
    ];
  };
  const degreesOf = (value: string) => {
    const match = /^(?:z\s+)?(-?[\d.]+)deg$/.exec(value.trim());
    return match === null ? 0 : parseFloat(match[1] ?? "0") || 0;
  };
  const flipOf = (style: CSSStyleDeclaration) => {
    if (style.scale === "" || style.scale === "none") return { x: 1, y: 1 };
    const [sx = 1, sy = sx] = style.scale.split(/\s+/).map(parseFloat);
    return { x: Number.isFinite(sx) ? sx : 1, y: Number.isFinite(sy) ? sy : 1 };
  };
  /** The element's whole transform: `rotate` and `scale` as CSS applies them, then `transform`. */
  const fullMatrix = (style: CSSStyleDeclaration) => {
    const turn = (degreesOf(style.rotate || "0deg") * Math.PI) / 180;
    const flip = flipOf(style);
    const spin = [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0];
    return multiply(multiply(spin, [flip.x, 0, 0, flip.y, 0, 0]), matrixOf(style.transform));
  };
  /** Where `scope`'s own box starts on the slide. */
  const scopeAt = (): Point => {
    if (scope === section) return { x: 0, y: 0 };
    const o = origin();
    const rect = scope.getBoundingClientRect();
    return { x: rect.left + scope.clientLeft - o.x, y: rect.top + scope.clientTop - o.y };
  };
  const frameOf = (el: Element): Frame => {
    if (el instanceof HTMLElement && el.offsetParent === scope) {
      const style = getComputedStyle(el);
      const [ox, oy] = style.transformOrigin.split(" ").map(parseFloat);
      const at = scopeAt();
      return {
        x: at.x + el.offsetLeft,
        y: at.y + el.offsetTop,
        w: el.offsetWidth,
        h: el.offsetHeight,
        m: fullMatrix(style),
        ox: ox ?? 0,
        oy: oy ?? 0,
      };
    }
    const o = origin();
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left - o.x,
      y: rect.top - o.y,
      w: rect.width,
      h: rect.height,
      m: [1, 0, 0, 1, 0, 0],
      ox: 0,
      oy: 0,
    };
  };
  const point = (f: Frame, x: number, y: number) => {
    const [a = 1, b = 0, c = 0, d = 1, e = 0, g = 0] = f.m;
    const dx = x - f.ox;
    const dy = y - f.oy;
    return { x: f.x + f.ox + a * dx + c * dy + e, y: f.y + f.oy + b * dx + d * dy + g };
  };
  const handlePoint = (f: Frame, handle: string) =>
    point(
      f,
      handle.includes("w") ? 0 : handle.includes("e") ? f.w : f.w / 2,
      handle.includes("n") ? 0 : handle.includes("s") ? f.h : f.h / 2,
    );
  const boxOf = (el: Element): Box => {
    const f = frameOf(el);
    const corners = [point(f, 0, 0), point(f, f.w, 0), point(f, f.w, f.h), point(f, 0, f.h)];
    return {
      l: Math.min(...corners.map((c) => c.x)),
      t: Math.min(...corners.map((c) => c.y)),
      r: Math.max(...corners.map((c) => c.x)),
      b: Math.max(...corners.map((c) => c.y)),
    };
  };
  const unionOf = (els: ReadonlyArray<Element>): Box | null =>
    els.map(boxOf).reduce<Box | null>(
      (all, box) =>
        all === null
          ? box
          : {
              l: Math.min(all.l, box.l),
              t: Math.min(all.t, box.t),
              r: Math.max(all.r, box.r),
              b: Math.max(all.b, box.b),
            },
      null,
    );
  const isBackdrop = (el: Element) => {
    const box = boxOf(el);
    return box.r - box.l >= W * 0.85 && box.b - box.t >= H * 0.85;
  };
  /**
   * The element under a point. One covering almost the whole slide is its background: a click
   * there reaches what is under it, or empty space, unless it is already selected or `backdrop`.
   * Locked and hidden elements are never picked here.
   */
  const hitAt = (x: number, y: number, backdrop = false): Element | null => {
    for (const hit of document.elementsFromPoint(x, y)) {
      if (hit === section || !section.contains(hit)) break;
      if (hit instanceof SVGSVGElement && hit.parentElement === scope) continue;
      const el = childOf(hit);
      if (el === null) continue;
      if (isLocked(el) || el.hasAttribute(HIDE)) continue;
      if (!backdrop && !selected.includes(el) && isBackdrop(el)) continue;
      return el;
    }
    // Off the slide, where the section clips them: still there to be grabbed back.
    const at = toSlide({ clientX: x, clientY: y });
    if (at.x >= 0 && at.y >= 0 && at.x <= W && at.y <= H) return null;
    return (
      pickable()
        .reverse()
        .find((el) => {
          const box = boxOf(el);
          return at.x >= box.l && at.x <= box.r && at.y >= box.t && at.y <= box.b;
        }) ?? null
    );
  };
  const hex = (value: string): string => {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
      value,
    );
    if (m === null) return "";
    const alpha =
      m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (alpha === 0) return "";
    return (
      "#" +
      [m[1], m[2], m[3]]
        .map((v) =>
          Math.max(0, Math.min(255, Math.round(parseFloat(v ?? "0"))))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  const hasText = (el: Element) =>
    (el instanceof HTMLElement ? el.innerText : (el.textContent ?? "")).trim() !== "";
  const painted = (style: CSSStyleDeclaration) =>
    hex(style.backgroundColor) !== "" ||
    style.backgroundImage !== "none" ||
    (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none");
  const kindOf = (el: Element): string => {
    const block = blocks.kind(el);
    if (block !== null) return block;
    const piece = plays.kind(el);
    if (piece !== null) return piece;
    const tag = el.tagName.toLowerCase();
    if (el.hasAttribute(GROUP)) return "group";
    if (isLine(el)) return "line";
    if (shapes.isDrawn(el)) return hasText(el) ? "note" : "shape";
    if (el.hasAttribute("data-tj-video")) return "video";
    if (tag === "svg" && el.hasAttribute("data-tj-icon")) return "icon";
    if (tag === "img" || tag === "picture" || tag === "video") return "image";
    if (tag === "svg") return "other";
    if (el.children.length === 1 && el.firstElementChild?.tagName === "IMG" && !hasText(el)) {
      return "image";
    }
    if (hasText(el)) return painted(getComputedStyle(el)) ? "note" : "text";
    return el instanceof HTMLElement && painted(getComputedStyle(el)) ? "shape" : "other";
  };
  const imageOf = (el: Element): HTMLImageElement | null =>
    el instanceof HTMLImageElement
      ? el
      : el.children.length === 1 && el.firstElementChild instanceof HTMLImageElement
        ? el.firstElementChild
        : null;
  const blockOf = (node: Node, within: Element): HTMLElement | null => {
    let el: Element | null = node instanceof Element ? node : node.parentElement;
    while (el !== null && el !== within && getComputedStyle(el).display === "inline") {
      el = el.parentElement;
    }
    return el instanceof HTMLElement && within.contains(el) ? el : null;
  };
  const textTarget = (el: Element): HTMLElement | null => {
    if (editing !== null && editing.root === el) return editing.block;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if ((node.textContent ?? "").trim() === "") continue;
      if (node.parentElement?.closest("svg, style, template") != null) continue;
      return blockOf(node, el);
    }
    return null;
  };
  /** The elements in `el` that hold its text themselves, `el` too when it does. */
  const textHolders = (el: Element): Array<HTMLElement> => {
    const holders = new Set<HTMLElement>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if ((node.textContent ?? "").trim() === "") continue;
      const holder = node.parentElement;
      if (holder === null || holder.closest("svg, style, template") !== null) continue;
      if (holder instanceof HTMLElement) holders.add(holder);
    }
    return [...holders];
  };
  /** The text selected while retyping, when some is. */
  const selectedRun = (block: HTMLElement): Range | null => {
    const selection = window.getSelection();
    if (selection === null || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (range.collapsed || !block.contains(range.commonAncestorContainer)) return null;
    return range;
  };
  /** The element the cursor or selected words are in while retyping, else the text selected. */
  const textNow = (): Element | null => {
    if (editing !== null) {
      const selection = window.getSelection();
      const node =
        selection !== null && selection.rangeCount > 0
          ? selection.getRangeAt(0).startContainer
          : null;
      const el = node instanceof Element ? node : (node?.parentElement ?? null);
      return el !== null && editing.block.contains(el) ? el : editing.block;
    }
    const one = selected.length === 1 ? selected[0] : undefined;
    if (one === undefined || isLine(one) || one.hasAttribute(GROUP)) return null;
    const kind = kindOf(one);
    if (
      kind === "chart" ||
      kind === "table" ||
      kind === "poll" ||
      kind === "play" ||
      kind === "video" ||
      kind === "icon"
    )
      return null;
    return textTarget(one);
  };
  /** Whether text is drawn with a line, its own or from the elements around it. */
  const decorated = (el: Element, line: string) => {
    for (let at: Element | null = el; at !== null; at = at.parentElement) {
      if (getComputedStyle(at).textDecorationLine.includes(line)) return true;
      if (at === section) break;
    }
    return false;
  };
  const firstFamily = (value: string) =>
    (value.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "");
  /** The text's family, and whether it follows the theme's heading or body font. */
  const fontOf = (el: Element) => {
    const family = firstFamily(getComputedStyle(el).fontFamily);
    for (let at: Element | null = el; at !== null; at = at.parentElement) {
      const theme = /font(?:-family)?\s*:[^;]*var\(\s*--tj-(heading|body)\b/.exec(
        at.getAttribute("style") ?? "",
      )?.[1];
      if (theme !== undefined) return { family, theme };
      if (at instanceof HTMLElement && at.style.fontFamily !== "") return { family, theme: null };
      if (at === section) break;
    }
    const root = getComputedStyle(document.documentElement);
    const theme = ["heading", "body"].find(
      (name) => family !== "" && firstFamily(root.getPropertyValue("--tj-" + name)) === family,
    );
    return { family, theme: theme ?? null };
  };
  /** Adds a stylesheet for each offered family the slide sets, once. */
  const loadFonts = () => {
    for (const el of [section, ...Array.from(section.querySelectorAll("[style]"))]) {
      if (!(el instanceof HTMLElement) || el.style.fontFamily === "") continue;
      const family = firstFamily(el.style.fontFamily);
      const font = Object.hasOwn(config.fonts, family) ? config.fonts[family] : undefined;
      if (font === undefined) continue;
      if (document.head.querySelector('link[data-tj-font="' + CSS.escape(family) + '"]') !== null) {
        continue;
      }
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.setAttribute("data-tj-font", family);
      link.href = font.href;
      document.head.appendChild(link);
    }
  };
  const sizeOf = (el: Element) =>
    el instanceof HTMLElement
      ? { w: el.offsetWidth, h: el.offsetHeight }
      : { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height };
  const styleOf = (el: Element): CSSStyleDeclaration | null =>
    el instanceof HTMLElement || el instanceof SVGElement ? el.style : null;
  /** Puts an element's position in inline px, so moving and resizing write what they change. */
  const pin = (el: Element): { left: number; top: number } => {
    const style = styleOf(el);
    if (style === null) return { left: 0, top: 0 };
    const computed = getComputedStyle(el);
    if (computed.position === "static") {
      style.position = "relative";
      style.left = "0px";
      style.top = "0px";
      return { left: 0, top: 0 };
    }
    const left = parseFloat(computed.left) || 0;
    const top = parseFloat(computed.top) || 0;
    if (computed.position === "absolute" || computed.position === "fixed") {
      const size = sizeOf(el);
      const width = computed.width;
      const height = computed.height;
      style.left = left + "px";
      style.top = top + "px";
      style.right = "auto";
      style.bottom = "auto";
      const after = sizeOf(el);
      if (Math.abs(after.w - size.w) > 0.5) style.width = width;
      if (Math.abs(after.h - size.h) > 0.5) style.height = height;
      // Kept only where the page's own rules set them, so the style stays plain left and top.
      const pinned = el.getBoundingClientRect();
      style.removeProperty("right");
      style.removeProperty("bottom");
      const free = el.getBoundingClientRect();
      if (
        Math.abs(free.left - pinned.left) > 0.5 ||
        Math.abs(free.top - pinned.top) > 0.5 ||
        Math.abs(free.width - pinned.width) > 0.5 ||
        Math.abs(free.height - pinned.height) > 0.5
      ) {
        style.right = "auto";
        style.bottom = "auto";
      }
    } else {
      style.left = left + "px";
      style.top = top + "px";
    }
    return { left, top };
  };
  const shift = (el: Element, dx: number, dy: number) => {
    if (dx === 0 && dy === 0) return;
    const at = pin(el);
    const style = styleOf(el);
    if (style === null) return;
    style.left = Math.round(at.left + dx) + "px";
    style.top = Math.round(at.top + dy) + "px";
  };
  const pathOf = (el: Element): Array<number> => {
    const path: Array<number> = [];
    let node: Element | null = el;
    while (node !== null && node !== section) {
      const parent: Element | null = node.parentElement;
      if (parent === null) return [];
      path.unshift(Array.from(parent.children).indexOf(node));
      node = parent;
    }
    return path;
  };
  // The placeholders still showing their hint are faded by a sheet of the frame's own, which is
  // never saved: a placeholder typed over keeps its hint, to show again once it is emptied.
  const hintSheet = document.createElement("style");
  document.head.append(hintSheet);
  const hints = () => {
    hintSheet.textContent = Array.from(section.querySelectorAll(`[${PROMPT}]`))
      .filter((el) => (el.textContent ?? "").trim() === el.getAttribute(PROMPT))
      .map(
        (el) =>
          `body>section${pathOf(el)
            .map((index) => `>:nth-child(${index + 1})`)
            .join("")}:not(:focus-within){opacity:.45}`,
      )
      .join("");
  };
  const serialize = (): string => {
    const copy = section.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return "";
    if (editing !== null) {
      let node: Element | undefined = copy;
      for (const index of pathOf(editing.block)) node = node?.children[index];
      if (node !== undefined) {
        if (editing.before === null) node.removeAttribute("contenteditable");
        else node.setAttribute("contenteditable", editing.before);
        typedLines(node);
      }
    }
    return copy.outerHTML;
  };

  const strokeOf = (svg: Element) => svg.querySelector('line:not([stroke="transparent"])');
  /** A line's two ends on the slide. */
  const endsOf = (svg: SVGSVGElement): { a: Point; b: Point } => {
    const routed = connectors.ends(svg);
    if (routed !== null) return routed;
    const f = frameOf(svg);
    const line = svg.querySelector("line");
    const read = (name: string) => parseFloat(line?.getAttribute(name) ?? "0") || 0;
    const tip = svg.querySelector("[data-tj-tip]");
    const bx = tip === null ? read("x2") : parseFloat(tip.getAttribute("data-tj-tip") ?? "") || 0;
    const by = tip === null ? read("y2") : parseFloat(tip.getAttribute("data-tj-tip-y") ?? "") || 0;
    return {
      a: { x: f.x + read("x1"), y: f.y + read("y1") },
      b: { x: f.x + bx, y: f.y + by },
    };
  };
  /** Redraws a line between two points on the slide, its box fitted around them. */
  const setLine = (svg: SVGSVGElement, a: Point, b: Point) => {
    if (connectors.set(svg, a, b)) return;
    const width = parseFloat(strokeOf(svg)?.getAttribute("stroke-width") ?? "6") || 6;
    const pad = Math.max(24, width * 4);
    const at = scopeAt();
    const left = Math.round(Math.min(a.x, b.x) - pad);
    const top = Math.round(Math.min(a.y, b.y) - pad);
    const w = Math.round(Math.abs(b.x - a.x) + pad * 2);
    const h = Math.round(Math.abs(b.y - a.y) + pad * 2);
    svg.style.left = left - at.x + "px";
    svg.style.top = top - at.y + "px";
    svg.style.width = w + "px";
    svg.style.height = h + "px";
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    const ax = Math.round(a.x - left);
    const ay = Math.round(a.y - top);
    const bx = Math.round(b.x - left);
    const by = Math.round(b.y - top);
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const ux = (bx - ax) / length;
    const uy = (by - ay) / length;
    const tip = svg.querySelector("[data-tj-tip]");
    const head = Math.max(18, width * 4);
    const end =
      tip === null ? { x: bx, y: by } : { x: bx - ux * head * 0.6, y: by - uy * head * 0.6 };
    for (const line of Array.from(svg.querySelectorAll("line"))) {
      line.setAttribute("x1", String(ax));
      line.setAttribute("y1", String(ay));
      line.setAttribute("x2", String(Math.round(end.x)));
      line.setAttribute("y2", String(Math.round(end.y)));
    }
    if (tip !== null) {
      const bx0 = bx - ux * head;
      const by0 = by - uy * head;
      const half = head * 0.45;
      tip.setAttribute(
        "d",
        "M" +
          bx +
          " " +
          by +
          "L" +
          Math.round(bx0 - uy * half) +
          " " +
          Math.round(by0 + ux * half) +
          "L" +
          Math.round(bx0 + uy * half) +
          " " +
          Math.round(by0 - ux * half) +
          "Z",
      );
      tip.setAttribute("data-tj-tip", String(bx));
      tip.setAttribute("data-tj-tip-y", String(by));
    }
  };

  const report = () => {
    const one = selected.length === 1 ? (selected[0] ?? null) : null;
    const kind = one !== null ? kindOf(one) : selected.length > 1 ? "many" : null;
    const box = unionOf(selected);
    const target = textNow();
    const text = target === null ? null : getComputedStyle(target);
    const own = one === null ? null : getComputedStyle(one);
    const align = text?.textAlign ?? "";
    const link =
      target === null || one === null
        ? null
        : (target.closest("a[href]") ?? (editing === null ? one.querySelector("a[href]") : null));
    const textBox = one === null ? null : shapes.textBox(one, false);
    const along = textBox === null ? own : getComputedStyle(textBox);
    const vertical =
      along === null
        ? ""
        : along.display.includes("flex")
          ? along.flexDirection.startsWith("column")
            ? along.justifyContent
            : along.alignItems
          : along.display.includes("grid")
            ? along.alignContent + " " + along.alignItems
            : "";
    const paragraphs =
      one === null
        ? []
        : /^(UL|OL)$/.test(one.tagName)
          ? Array.from(one.querySelectorAll("li"))
          : Array.from(one.children).filter((child) =>
              /^(P|DIV|H[1-6]|BLOCKQUOTE)$/.test(child.tagName),
            );
    const firstParagraph =
      paragraphs.length >= 2 || one?.tagName === "UL" || one?.tagName === "OL"
        ? (paragraphs[0] ?? null)
        : null;
    const image = one === null ? null : imageOf(one);
    const line = one !== null && isLine(one) ? one : null;
    const stroke = line === null ? null : strokeOf(line);
    const list = (() => {
      if (one === null || text === null) return null;
      if (one.tagName === "UL") return "bullets";
      if (one.tagName === "OL") return "numbers";
      // Text set to the middle or bottom of its box, or typed in a shape, sits in one block.
      const only = one.children.length === 1 ? one.children[0] : undefined;
      const lines =
        only instanceof HTMLElement &&
        /^(SPAN|DIV)$/.test(only.tagName) &&
        own?.display.includes("flex") === true &&
        Array.from(one.childNodes).every(
          (node) =>
            node === only || (node instanceof Text && (node.textContent ?? "").trim() === ""),
        )
          ? only
          : one;
      return /^(P|H[1-6]|DIV|SPAN|BLOCKQUOTE)$/.test(one.tagName) && lines.children.length === 0
        ? "none"
        : /^(P|H[1-6]|DIV)$/.test(one.tagName) &&
            Array.from(lines.children).every((child) => child.tagName === "BR")
          ? "none"
          : null;
    })();
    const sizing =
      one instanceof HTMLElement
        ? one.style.width === "max-content"
          ? "auto-width"
          : one.style.height === "" || one.style.height === "auto"
            ? "auto-height"
            : "fixed"
        : "fixed";
    const lineHeight =
      text === null ? 1.2 : parseFloat(text.lineHeight) / parseFloat(text.fontSize);
    const m = own === null ? null : fullMatrix(own);
    const flip = own === null ? { x: 1, y: 1 } : flipOf(own);
    const radius = own === null ? "" : own.borderTopLeftRadius;
    say({
      type: "selection",
      count: selected.length,
      kind,
      editing: editing !== null,
      typed: editing !== null && editing.block.innerHTML !== editing.saved,
      inGroup: scope !== section,
      indexes: [...new Set(selected.map(indexOf))],
      box:
        box === null ? null : { x: box.l, y: box.t, width: box.r - box.l, height: box.b - box.t },
      text:
        text === null
          ? null
          : {
              size: parseFloat(text.fontSize),
              weight: Number(text.fontWeight) || 400,
              italic: text.fontStyle !== "normal",
              underline: target !== null && decorated(target, "underline"),
              strike: target !== null && decorated(target, "line-through"),
              color: hex(text.color),
              font: target === null ? null : fontOf(target),
              link: link === null || !section.contains(link) ? null : link.getAttribute("href"),
              align:
                align === "center"
                  ? "center"
                  : align === "right" || align === "end"
                    ? "right"
                    : align === "justify"
                      ? "justify"
                      : "left",
              valign: /center/.test(vertical) ? "middle" : /end/.test(vertical) ? "bottom" : "top",
              paragraph:
                firstParagraph === null
                  ? null
                  : parseFloat(getComputedStyle(firstParagraph).marginBottom) || 0,
              lineHeight: Number.isFinite(lineHeight) ? Math.round(lineHeight * 100) / 100 : 1.2,
              letterSpacing: parseFloat(text.letterSpacing) || 0,
              list,
              sizing,
            },
      fill:
        own !== null && (kind === "note" || kind === "shape")
          ? hex(own.backgroundColor)
          : own !== null && kind === "icon"
            ? hex(own.color)
            : kind === "line" && stroke !== null
              ? hex(getComputedStyle(stroke).stroke)
              : null,
      border:
        own !== null &&
        (kind === "note" || kind === "shape" || kind === "image" || kind === "video")
          ? {
              color: hex(own.borderTopColor),
              width: own.borderTopStyle === "none" ? 0 : parseFloat(own.borderTopWidth) || 0,
            }
          : null,
      shadow:
        own !== null &&
        (kind === "note" || kind === "shape" || kind === "image" || kind === "video")
          ? own.boxShadow !== "none"
          : null,
      radius:
        own !== null &&
        (kind === "shape" || kind === "note" || kind === "image" || kind === "video") &&
        !radius.includes("%")
          ? parseFloat(radius) || 0
          : null,
      rotation:
        m === null || kind === "line"
          ? null
          : Math.round((Math.atan2(m[1] ?? 0, m[0] ?? 1) * 180) / Math.PI),
      opacity: own === null ? null : Math.round((Number(own.opacity) || 0) * 100),
      flip: { x: flip.x < 0, y: flip.y < 0 },
      image:
        image === null
          ? null
          : {
              fit: getComputedStyle(image).objectFit === "contain" ? "contain" : "cover",
              src: image.getAttribute("src") ?? "",
            },
      line:
        stroke === null
          ? null
          : {
              width: parseFloat(stroke.getAttribute("stroke-width") ?? "6") || 6,
              arrow: line?.querySelector("[data-tj-tip]") !== null,
            },
      locked: one !== null && isLocked(topOf(one)),
      hidden: one !== null && topOf(one).hasAttribute(HIDE),
      background: hex(getComputedStyle(section).backgroundColor),
      ...blocks.report(),
      ...media.report(),
      ...(one === null ? {} : shapes.report(one, hex)),
      ...connectors.report(one),
      ...plays.report(),
      gradient:
        one !== null && (kind === "note" || kind === "shape")
          ? (() => {
              const found = grads.parse(
                (shapes.paintOf(one)?.style ?? styleOf(one))?.backgroundImage,
              );
              return found === null ? null : grads.css(found);
            })()
          : null,
      backdrop: grads.readBackdrop(
        section.style,
        section.style.backgroundColor.startsWith("var(")
          ? section.style.backgroundColor
          : hex(section.style.backgroundColor),
      ),
    });
  };
  const commit = () => {
    connectors.settle();
    connectors.takeUnsaved();
    loadFonts();
    hints();
    const html = serialize();
    const tag = pendingTag;
    pendingTag = null;
    if (html.length > config.htmlMax) say({ type: "full" });
    else say({ type: "section", html, tag });
    report();
    draw();
  };
  const select = (els: ReadonlyArray<Element>) => {
    selected = els.slice();
    report();
    draw();
  };
  const leaveGroup = () => {
    if (scope === section) return false;
    const group = scope;
    const parent = group.parentElement;
    scope =
      parent instanceof HTMLElement && parent !== section && section.contains(parent)
        ? parent
        : section;
    select(section.contains(group) ? [group] : []);
    return true;
  };

  const draw = () => {
    // Attached lines follow their elements as those move, live.
    connectors.settle();
    root.textContent = "";
    const o = origin();
    const px = 1 / scale;
    const layer = (css: string) => {
      const div = document.createElement("div");
      div.style.cssText = "position:fixed;box-sizing:border-box;" + css;
      root.appendChild(div);
      return div;
    };
    const outline = (el: Element, weight: number, dashed = false) => {
      const f = frameOf(el);
      const div = layer("");
      div.style.left = o.x + f.x + "px";
      div.style.top = o.y + f.y + "px";
      div.style.width = f.w + "px";
      div.style.height = f.h + "px";
      div.style.transformOrigin = f.ox + "px " + f.oy + "px";
      div.style.transform = "matrix(" + f.m.join(",") + ")";
      div.style.border = weight * px + "px " + (dashed ? "dashed " : "solid ") + color;
    };
    const dot = (at: Point, round: boolean) => {
      const size = 8 * px;
      const div = layer("background:#fff;border-radius:" + (round ? "50%" : 1.5 * px + "px"));
      div.style.left = o.x + at.x - size / 2 + "px";
      div.style.top = o.y + at.y - size / 2 + "px";
      div.style.width = size + "px";
      div.style.height = size + "px";
      div.style.border = px + "px solid " + color;
    };
    if (media.draw(layer, px)) return;
    rulers.draw(layer, px);
    if (scope !== section && scope.isConnected) outline(scope, 1, true);
    if (
      hovered !== null &&
      gesture === null &&
      !selected.includes(hovered) &&
      hovered.isConnected
    ) {
      outline(hovered, 1.5);
    }
    for (const el of selected) {
      if (el.isConnected && !isLine(el)) outline(el, editing === null ? 1.5 : 1);
    }
    const box = unionOf(selected.filter((el) => el.isConnected));
    if (box !== null && selected.length > 1) {
      const div = layer("");
      div.style.left = o.x + box.l + "px";
      div.style.top = o.y + box.t + "px";
      div.style.width = box.r - box.l + "px";
      div.style.height = box.b - box.t + "px";
      div.style.border = px + "px solid " + color;
    }
    const one = selected.length === 1 ? selected[0] : undefined;
    if (one !== undefined && one.isConnected && editing === null && gesture?.kind !== "move") {
      if (isLine(one) && connectors.routeOf(one) !== "straight") {
        const ends = endsOf(one);
        dot(ends.a, true);
        dot(ends.b, true);
      } else if (isLine(one)) {
        const ends = endsOf(one);
        const line = layer("");
        const length = Math.hypot(ends.b.x - ends.a.x, ends.b.y - ends.a.y);
        line.style.left = o.x + ends.a.x + "px";
        line.style.top = o.y + ends.a.y - px / 2 + "px";
        line.style.width = length + "px";
        line.style.height = px + "px";
        line.style.background = color;
        line.style.transformOrigin = "0 50%";
        line.style.transform =
          "rotate(" + Math.atan2(ends.b.y - ends.a.y, ends.b.x - ends.a.x) + "rad)";
        dot(ends.a, true);
        dot(ends.b, true);
      } else if (!isLocked(one)) {
        const f = frameOf(one);
        for (const handle of HANDLES) dot(handlePoint(f, handle), false);
      }
    }
    if (box !== null && editing === null && !(one !== undefined && isLine(one))) {
      const label = layer(
        "white-space:nowrap;transform:translateX(-50%);font-family:system-ui,sans-serif;font-weight:600;line-height:1.5",
      );
      label.textContent = Math.round(box.r - box.l) + " × " + Math.round(box.b - box.t);
      label.style.left = o.x + (box.l + box.r) / 2 + "px";
      label.style.top = o.y + box.b + 8 * px + "px";
      label.style.fontSize = 11 * px + "px";
      label.style.padding = "0 " + 5 * px + "px";
      label.style.borderRadius = 4 * px + "px";
      label.style.background = color;
      label.style.color = ink;
    }
    for (const guide of guides) {
      const line = layer("");
      line.style.background = color;
      if (guide.x !== undefined) {
        line.style.left = o.x + guide.x - px / 2 + "px";
        line.style.top = o.y + guide.from + "px";
        line.style.width = px + "px";
        line.style.height = guide.to - guide.from + "px";
      } else if (guide.y !== undefined) {
        line.style.left = o.x + guide.from + "px";
        line.style.top = o.y + guide.y - px / 2 + "px";
        line.style.width = guide.to - guide.from + "px";
        line.style.height = px + "px";
      }
    }
    for (const gap of gaps) {
      const bar = layer("");
      bar.style.background = "color-mix(in srgb, " + color + " 22%, transparent)";
      bar.style.border = px + "px solid " + color;
      if (gap.y !== undefined) {
        bar.style.left = o.x + gap.from + "px";
        bar.style.top = o.y + gap.y - 3 * px + "px";
        bar.style.width = gap.to - gap.from + "px";
        bar.style.height = 6 * px + "px";
      } else if (gap.x !== undefined) {
        bar.style.left = o.x + gap.x - 3 * px + "px";
        bar.style.top = o.y + gap.from + "px";
        bar.style.width = 6 * px + "px";
        bar.style.height = gap.to - gap.from + "px";
      }
    }
    if (gesture?.kind === "marquee") {
      const { from, to } = gesture;
      const div = layer("");
      div.style.left = o.x + Math.min(from.x, to.x) + "px";
      div.style.top = o.y + Math.min(from.y, to.y) + "px";
      div.style.width = Math.abs(to.x - from.x) + "px";
      div.style.height = Math.abs(to.y - from.y) + "px";
      div.style.border = px + "px solid " + color;
      div.style.background = "color-mix(in srgb, " + color + " 12%, transparent)";
    }
    const all = Array.from(section.children);
    for (const badge of badges) {
      const el = all[badge.index];
      if (el === undefined || !el.isConnected) continue;
      const box = boxOf(el);
      const size = 20 * px;
      const div = layer(
        "display:grid;place-items:center;font-family:system-ui,sans-serif;font-weight:600;border-radius:999px",
      );
      div.textContent = badge.text;
      div.style.left = o.x + box.l - size / 2 + "px";
      div.style.top = o.y + box.t - size / 2 + "px";
      div.style.minWidth = size + "px";
      div.style.height = size + "px";
      div.style.padding = "0 " + 5 * px + "px";
      div.style.fontSize = 11 * px + "px";
      div.style.background = color;
      div.style.color = ink;
      div.style.boxShadow = "0 0 0 " + 2 * px + "px #fff";
    }
    blocks.draw(layer, px);
    transform.draw(layer, px);
    connectors.draw(layer, px);
    plays.draw(layer, px);
  };

  const handleAt = (at: Point): string | null => {
    const one = selected.length === 1 ? selected[0] : undefined;
    if (one === undefined || editing !== null) return null;
    const reach = 7 / scale;
    const near = (p: Point) => Math.abs(p.x - at.x) <= reach && Math.abs(p.y - at.y) <= reach;
    if (isLine(one)) {
      const ends = endsOf(one);
      return near(ends.b) ? "b" : near(ends.a) ? "a" : null;
    }
    if (isLocked(one)) return null;
    const f = frameOf(one);
    return HANDLES.find((handle) => near(handlePoint(f, handle))) ?? null;
  };
  const cursorOf = (handle: string) =>
    handle === "a" || handle === "b"
      ? "crosshair"
      : handle === "n" || handle === "s"
        ? "ns-resize"
        : handle === "e" || handle === "w"
          ? "ew-resize"
          : handle === "nw" || handle === "se"
            ? "nwse-resize"
            : "nesw-resize";
  const setCursor = (cursor: string) => {
    if (document.documentElement.style.cursor !== cursor) {
      document.documentElement.style.cursor = cursor;
    }
  };

  /**
   * Snaps a moving box to the slide's middle and edges, to the other elements' lines, and to an
   * even gap between its two neighbours.
   */
  const snap = (box: Box, dx: number, dy: number) => {
    const reach = Math.max(6, 4 / scale);
    type Line = { at: number; lo: number; hi: number };
    const xs: Array<Line> = [0, W / 2, W].map((at) => ({ at, lo: 0, hi: H }));
    const ys: Array<Line> = [0, H / 2, H].map((at) => ({ at, lo: 0, hi: W }));
    const others = items()
      .filter((el) => !selected.includes(el) && !isHidden(el))
      .map(boxOf);
    for (const other of others) {
      for (const at of [other.l, (other.l + other.r) / 2, other.r])
        xs.push({ at, lo: other.t, hi: other.b });
      for (const at of [other.t, (other.t + other.b) / 2, other.b])
        ys.push({ at, lo: other.l, hi: other.r });
    }
    const ruled = rulers.lines();
    xs.push(...ruled.xs);
    ys.push(...ruled.ys);
    const nearest = (lo: number, hi: number, lines: ReadonlyArray<Line>) => {
      let best: { diff: number; line: Line } | null = null;
      for (const value of [lo, (lo + hi) / 2, hi]) {
        for (const line of lines) {
          const diff = line.at - value;
          if (Math.abs(diff) <= reach && (best === null || Math.abs(diff) < Math.abs(best.diff))) {
            best = { diff, line };
          }
        }
      }
      return best;
    };
    /** Places the box midway between its nearest neighbours on one axis, when it is nearly there. */
    const even = (axis: "x" | "y", moved: Box) => {
      const lo = axis === "x" ? "l" : "t";
      const hi = axis === "x" ? "r" : "b";
      const across = (other: Box) =>
        axis === "x"
          ? other.t < moved.b && other.b > moved.t
          : other.l < moved.r && other.r > moved.l;
      const before = others
        .filter((other) => across(other) && other[hi] <= moved[lo])
        .sort((a, b) => b[hi] - a[hi])[0];
      const after = others
        .filter((other) => across(other) && other[lo] >= moved[hi])
        .sort((a, b) => a[lo] - b[lo])[0];
      if (before === undefined || after === undefined) return null;
      const room = after[lo] - before[hi] - (moved[hi] - moved[lo]);
      const diff = before[hi] + room / 2 - moved[lo];
      if (Math.abs(diff) > reach || room < 0) return null;
      const middle =
        axis === "x"
          ? (Math.max(moved.t, before.t, after.t) + Math.min(moved.b, before.b, after.b)) / 2
          : (Math.max(moved.l, before.l, after.l) + Math.min(moved.r, before.r, after.r)) / 2;
      return { diff, before, after, middle };
    };
    const x = nearest(box.l + dx, box.r + dx, xs);
    const y = nearest(box.t + dy, box.b + dy, ys);
    const shifted = { l: box.l + dx, r: box.r + dx, t: box.t + dy, b: box.b + dy };
    const evenX = x === null ? even("x", shifted) : null;
    const evenY = y === null ? even("y", shifted) : null;
    const sx = dx + (x?.diff ?? evenX?.diff ?? 0);
    const sy = dy + (y?.diff ?? evenY?.diff ?? 0);
    guides = [];
    gaps = [];
    if (x !== null) {
      guides.push({
        x: x.line.at,
        from: Math.min(x.line.lo, box.t + sy),
        to: Math.max(x.line.hi, box.b + sy),
      });
    }
    if (y !== null) {
      guides.push({
        y: y.line.at,
        from: Math.min(y.line.lo, box.l + sx),
        to: Math.max(y.line.hi, box.r + sx),
      });
    }
    if (evenX !== null) {
      gaps.push({ y: evenX.middle, from: evenX.before.r, to: box.l + sx });
      gaps.push({ y: evenX.middle, from: box.r + sx, to: evenX.after.l });
    }
    if (evenY !== null) {
      gaps.push({ x: evenY.middle, from: evenY.before.b, to: box.t + sy });
      gaps.push({ x: evenY.middle, from: box.b + sy, to: evenY.after.t });
    }
    return { dx: sx, dy: sy };
  };

  const startEditing = (
    el: Element,
    item: HTMLElement,
    at?: Point,
    shape: { before: string | null } | null = null,
  ) => {
    // A list is retyped whole, so Enter and Tab can add and move its items.
    let block = item;
    for (let up = item.parentElement; up !== null && el.contains(up); up = up.parentElement) {
      if (/^(UL|OL)$/.test(up.tagName)) block = up;
    }
    selected = [el];
    hovered = null;
    editing = {
      root: el,
      block,
      before: block.getAttribute("contenteditable"),
      html: block.innerHTML,
      saved: block.innerHTML,
      shape,
    };
    try {
      block.contentEditable = "plaintext-only";
    } catch {
      block.contentEditable = "true";
    }
    block.focus({ preventScroll: true });
    const selection = window.getSelection();
    let range: Range | null = null;
    if (at !== undefined && typeof document.caretRangeFromPoint === "function") {
      range = document.caretRangeFromPoint(at.x, at.y);
    }
    if (range === null || !block.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(block);
    }
    // A placeholder is typed over whole, as in any slide tool.
    let prompt: Node | null = range.startContainer;
    while (prompt !== null && !(prompt instanceof Element && prompt.hasAttribute(PROMPT))) {
      prompt = prompt === el ? null : prompt.parentNode;
    }
    if (prompt === null) {
      const inside = block.querySelectorAll(`[${PROMPT}]`);
      if (inside.length === 1 && inside[0]!.textContent === block.textContent) prompt = inside[0]!;
    }
    if (
      prompt instanceof Element &&
      (prompt.textContent ?? "").trim() === prompt.getAttribute(PROMPT)
    ) {
      range = document.createRange();
      range.selectNodeContents(prompt);
    }
    selection?.removeAllRanges();
    selection?.addRange(range);
    report();
    draw();
  };
  /** Posts the words being typed, so they are saved before the person leaves the box. */
  const postTyping = () => {
    window.clearTimeout(typingTimer);
    typingSince = 0;
    if (editing === null || editing.block.innerHTML === editing.saved) return;
    const html = serialize();
    // One too long says so once typing ends.
    if (html.length > config.htmlMax) return;
    editing.saved = editing.block.innerHTML;
    say({ type: "section", html, tag: `typing:${indexOf(editing.root)}` });
    report();
  };
  const typedSome = () => {
    if (editing === null) return;
    const now = Date.now();
    if (typingSince === 0) typingSince = now;
    window.clearTimeout(typingTimer);
    typingTimer = window.setTimeout(
      postTyping,
      Math.min(TYPING_PAUSE_MS, typingSince + TYPING_MOST_MS - now),
    );
  };
  const stopEditing = () => {
    if (editing === null) return;
    const { root: host, block, before, html, shape } = editing;
    editing = null;
    window.clearTimeout(typingTimer);
    typingSince = 0;
    if (before === null) block.removeAttribute("contenteditable");
    else block.setAttribute("contenteditable", before);
    block.blur();
    window.getSelection()?.removeAllRanges();
    typedLines(block);
    // A placeholder emptied and left shows its hint again.
    let refilled = false;
    for (const prompt of [block, ...Array.from(block.querySelectorAll(`[${PROMPT}]`))]) {
      if (prompt.hasAttribute(PROMPT) && (prompt.textContent ?? "").trim() === "") {
        prompt.textContent = prompt.getAttribute(PROMPT);
        refilled = true;
      }
    }
    if (shape !== null && block.innerText.trim() === "") {
      block.remove();
      shapes.tidy(host);
      if (shape.before === null) host.removeAttribute("style");
      else host.setAttribute("style", shape.before);
      commit();
      return;
    }
    if (block.innerHTML !== html || shape !== null || refilled) commit();
    else {
      report();
      draw();
    }
  };

  /** Starts typing in a rectangle or ellipse with no text yet, like a note, centred both ways. */
  const typeInShape = (el: Element): boolean => {
    if (
      !(el instanceof HTMLElement) ||
      el.tagName !== "DIV" ||
      (el.children.length > 0 && !shapes.isDrawn(el))
    )
      return false;
    if (kindOf(el) !== "shape") return false;
    const before = el.getAttribute("style");
    el.style.display = "flex";
    el.style.flexDirection = "column";
    el.style.justifyContent = "center";
    el.style.boxSizing = "border-box";
    el.style.padding = "24px";
    el.style.textAlign = "center";
    el.style.color = "#17141c";
    // In a themed slide the words take the theme's body font, so a change of theme restyles them.
    if (getComputedStyle(document.documentElement).getPropertyValue("--tj-body").trim() !== "") {
      el.style.fontWeight = "500";
      el.style.fontSize = "34px";
      el.style.lineHeight = "1.28";
      el.style.fontFamily = "var(--tj-body)";
    } else el.style.font = "500 34px/1.28 'Instrument Sans',Arial,sans-serif";
    const inner = document.createElement("div");
    inner.appendChild(document.createElement("br"));
    (shapes.textBox(el, true) ?? el).appendChild(inner);
    startEditing(el, inner, undefined, { before });
    return true;
  };

  const remove = () => {
    if (selected.length === 0) return;
    for (const el of selected) el.remove();
    selected = [];
    commit();
  };
  const cloneAfter = (el: Element, offset: number) => {
    const copy = el.cloneNode(true);
    if (!(copy instanceof Element)) return el;
    copy.removeAttribute(LOCK);
    el.after(copy);
    if (offset !== 0) shift(copy, offset, offset);
    return copy;
  };
  const duplicate = () => {
    if (selected.length === 0) return;
    selected = selected.map((el) => cloneAfter(el, 24));
    connectors.adopt(selected);
    polls.renew(selected);
    commit();
  };
  // Once the stack is rearranged, what a group's parts were under no longer holds.
  const forgetUnder = () => {
    for (const el of Array.from(section.querySelectorAll("[" + UNDER + "]"))) {
      el.removeAttribute(UNDER);
    }
  };
  const order = (to: string) => {
    if (selected.length === 0) return;
    const visual = (el: Element | null, forward: boolean): Element | null => {
      let next = el;
      while (next !== null && SKIP.test(next.tagName)) {
        next = forward ? next.nextElementSibling : next.previousElementSibling;
      }
      return next;
    };
    const ordered = items().filter((el) => selected.includes(el));
    if (to === "forward") {
      for (const el of ordered.reverse()) {
        const next = visual(el.nextElementSibling, true);
        if (next !== null && !selected.includes(next)) next.after(el);
      }
    } else if (to === "backward") {
      for (const el of ordered) {
        const previous = visual(el.previousElementSibling, false);
        if (previous !== null && !selected.includes(previous)) previous.before(el);
      }
    } else if (to === "front") {
      for (const el of ordered) scope.appendChild(el);
    } else if (to === "back") {
      const first = items()[0];
      for (const el of ordered) if (first !== undefined && el !== first) first.before(el);
    }
    forgetUnder();
    commit();
  };
  /** Moves the element at one place in the section's stack to another, both as section indexes. */
  const restack = (from: number, to: number) => {
    stopEditing();
    scope = section;
    const all = Array.from(section.children);
    const el = all[from];
    const target = all[to];
    if (el === undefined || target === undefined || el === target) return;
    if (from < to) target.after(el);
    else target.before(el);
    forgetUnder();
    commit();
  };
  const nudge = (dx: number, dy: number) => {
    if (selected.length === 0) return;
    for (const el of selected) {
      if (isLine(el)) {
        const ends = endsOf(el);
        setLine(el, { x: ends.a.x + dx, y: ends.a.y + dy }, { x: ends.b.x + dx, y: ends.b.y + dy });
      } else shift(el, dx, dy);
    }
    draw();
    window.clearTimeout(nudgeTimer);
    nudgeTimer = window.setTimeout(commit, 400);
  };
  const arrange = (how: string, against: string) => {
    const els = selected.filter((el) => !isLocked(el));
    if (els.length === 0) return;
    const boxes = els.map(boxOf);
    const deltas = arranged(
      boxes,
      how,
      against === "slide" || els.length === 1 ? { l: 0, t: 0, r: W, b: H } : null,
    );
    if (deltas === null) return;
    els.forEach((el, index) => {
      const delta = deltas[index];
      if (delta === undefined) return;
      if (isLine(el)) {
        const ends = endsOf(el);
        setLine(
          el,
          { x: ends.a.x + delta.dx, y: ends.a.y + delta.dy },
          { x: ends.b.x + delta.dx, y: ends.b.y + delta.dy },
        );
      } else shift(el, delta.dx, delta.dy);
    });
    commit();
  };
  const group = () => {
    const ordered = items().filter((el) => selected.includes(el));
    if (ordered.length < 2) return;
    const box = unionOf(ordered);
    const last = ordered[ordered.length - 1];
    if (box === null || last === undefined) return;
    const at = scopeAt();
    const left = Math.round(box.l - at.x);
    const top = Math.round(box.t - at.y);
    const wrapper = document.createElement("div");
    wrapper.setAttribute(GROUP, "");
    wrapper.style.cssText =
      "position:absolute;left:" +
      left +
      "px;top:" +
      top +
      "px;width:" +
      Math.round(box.r - box.l) +
      "px;height:" +
      Math.round(box.b - box.t) +
      "px;margin:0";
    last.after(wrapper);
    // What sat between them goes under the group; each remembers how much was over it, for Ungroup.
    const between = items().filter(
      (el) =>
        !selected.includes(el) &&
        el !== wrapper &&
        (ordered[0]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
        (el.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );
    for (const el of ordered) {
      const over = between.filter(
        (other) => (el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ).length;
      if (over > 0) el.setAttribute(UNDER, String(over));
      else el.removeAttribute(UNDER);
    }
    for (const el of ordered) {
      const f = frameOf(el);
      const computed = getComputedStyle(el);
      const placed = computed.position === "absolute" || computed.position === "fixed";
      const pinned = placed ? pin(el) : null;
      wrapper.appendChild(el);
      const style = styleOf(el);
      if (style === null) continue;
      if (pinned !== null) {
        style.left = Math.round(pinned.left - left) + "px";
        style.top = Math.round(pinned.top - top) + "px";
      } else {
        style.position = "absolute";
        style.margin = "0";
        style.left = Math.round(f.x - box.l) + "px";
        style.top = Math.round(f.y - box.t) + "px";
        style.width = f.w + "px";
      }
    }
    selected = [wrapper];
    commit();
  };
  const ungroup = () => {
    const groups = selected.filter((el) => el.hasAttribute(GROUP));
    if (groups.length === 0) return;
    const freed: Array<Element> = [];
    for (const wrapper of groups) {
      if (!(wrapper instanceof HTMLElement)) continue;
      const offset = pin(wrapper);
      const below: Array<Element> = [];
      for (let el = wrapper.previousElementSibling; el !== null; el = el.previousElementSibling) {
        if (!SKIP.test(el.tagName)) below.push(el);
      }
      for (const el of Array.from(wrapper.children)) {
        if (SKIP.test(el.tagName)) continue;
        const at = pin(el);
        const over = Math.min(Number(el.getAttribute(UNDER)) || 0, below.length);
        el.removeAttribute(UNDER);
        (over > 0 ? below[over - 1]! : wrapper).before(el);
        const style = styleOf(el);
        if (style !== null) {
          style.left = Math.round(at.left + offset.left) + "px";
          style.top = Math.round(at.top + offset.top) + "px";
        }
        freed.push(el);
      }
      wrapper.remove();
    }
    selected = [...selected.filter((el) => !groups.includes(el)), ...freed];
    commit();
  };
  const enterGroup = (wrapper: Element, at?: { clientX: number; clientY: number }) => {
    if (!(wrapper instanceof HTMLElement) || !wrapper.hasAttribute(GROUP)) return false;
    scope = wrapper;
    const inside = at === undefined ? null : hitAt(at.clientX, at.clientY);
    select(inside === null ? [] : [inside]);
    return true;
  };
  /** Toggles locked or hidden on what is selected, or on the section's children at `indexes`. */
  const flag = (name: string, on: boolean | null, indexes: ReadonlyArray<number> | null) => {
    const all = Array.from(section.children);
    const targets =
      indexes === null
        ? [...new Set(selected.map(topOf))]
        : indexes.map((index) => all[index]).filter((el): el is Element => el !== undefined);
    if (targets.length === 0) return;
    const next = on ?? !targets.every((el) => el.hasAttribute(name));
    for (const el of targets) {
      if (next) el.setAttribute(name, "");
      else el.removeAttribute(name);
      if (name === HIDE) {
        const style = styleOf(el);
        if (style !== null) {
          if (next) style.visibility = "hidden";
          else style.removeProperty("visibility");
        }
      }
    }
    if (next && name === HIDE) selected = selected.filter((el) => !targets.includes(topOf(el)));
    commit();
  };
  const rename = (index: number, name: string) => {
    const el = section.children[index];
    if (el === undefined) return;
    const clean = name
      .replace(/[\p{Cc}\s]+/gu, " ")
      .trim()
      .slice(0, 60)
      .trim();
    if (clean === "") el.removeAttribute("data-tj-name");
    else el.setAttribute("data-tj-name", clean);
    el.toggleAttribute("data-tj-named", clean !== "");
    commit();
  };
  const walk = (back: boolean) => {
    const all = pickable();
    if (all.length === 0) return;
    const last = selected.at(-1);
    const current = last === undefined ? -1 : all.indexOf(last);
    const next =
      current < 0
        ? back
          ? all.length - 1
          : 0
        : (current + (back ? -1 : 1) + all.length) % all.length;
    const el = all[next];
    if (el !== undefined) select([el]);
  };
  const strip = (el: Element) => {
    for (const script of Array.from(el.querySelectorAll("script"))) script.remove();
    for (const node of [el, ...Array.from(el.querySelectorAll("*"))]) {
      for (const name of node.getAttributeNames()) {
        if (/^on/i.test(name)) node.removeAttribute(name);
      }
    }
  };
  const insert = (html: string, place: string) => {
    stopEditing();
    const template = document.createElement("template");
    template.innerHTML = html;
    const added = Array.from(template.content.children).filter((el) => el.tagName !== "SCRIPT");
    if (added.length === 0) return;
    for (const el of added) {
      strip(el);
      scope.appendChild(el);
    }
    connectors.adopt(added);
    polls.renew(added);
    // A new thing goes in the largest clear part of the slide that holds it; else in the middle,
    // stepping down and right off one already there, so none hides another.
    const corners = items()
      .filter((el) => !added.includes(el))
      .map((el) => frameOf(el));
    const taken = (x: number, y: number) =>
      corners.some((f) => Math.abs(f.x - x) < 2 && Math.abs(f.y - y) < 2);
    for (const el of added) {
      const f = frameOf(el);
      if (place === "centre") {
        // A big thing shrinks, to half its size at most, to land clear; with no clear room left it
        // goes at half its size where it covers least.
        const kind = kindOf(el);
        const shrinks = ["poll", "chart", "table", "video", "image", "play"].includes(kind);
        const clear = freeSpot(
          corners.map((one) => ({ l: one.x, t: one.y, r: one.x + one.w, b: one.y + one.h })),
          { w: f.w, h: f.h },
          { width: W, height: H },
          shrinks ? 0.5 : 1,
        );
        const style = styleOf(el);
        if (clear !== null && clear.w < f.w && style !== null) {
          style.width = clear.w + "px";
          if (style.height !== "" && style.height !== "auto") style.height = clear.h + "px";
          blocks.resized(el);
          media.relayout(el);
          f.w = clear.w;
          f.h = el instanceof HTMLElement ? el.offsetHeight : clear.h;
        }
        let x = clear?.x ?? Math.round((W - f.w) / 2);
        let y = clear?.y ?? Math.round((H - f.h) / 2);
        if (clear === null) {
          for (let step = 0; step < 40 && taken(x, y); step++) {
            x += 32;
            y += 32;
          }
        }
        shift(el, x - Math.round(f.x), y - Math.round(f.y));
        corners.push({ ...f, x, y });
      }
    }
    // A set made to work together (tiles to connect, notes and their boxes) goes in as one, in the
    // largest clear part; with none big enough, in the middle of the clearest.
    if (place === "group") {
      const frames = added.map((el) => frameOf(el));
      const l = Math.min(...frames.map((f) => f.x));
      const t = Math.min(...frames.map((f) => f.y));
      const w = Math.max(...frames.map((f) => f.x + f.w)) - l;
      const h = Math.max(...frames.map((f) => f.y + f.h)) - t;
      const clear = freeSpot(
        corners.map((one) => ({ l: one.x, t: one.y, r: one.x + one.w, b: one.y + one.h })),
        { w, h },
        { width: W, height: H },
        0.5,
      );
      if (clear !== null) {
        const x = Math.round(Math.max(0, Math.min(W - w, clear.x + (clear.w - w) / 2)));
        const y = Math.round(Math.max(0, Math.min(H - h, clear.y + (clear.h - h) / 2)));
        for (const el of added) shift(el, x - Math.round(l), y - Math.round(t));
      }
    }
    // Pasted again on the same slide: down and right, past any copy already there, together.
    const first = added[0];
    if (place === "offset" && first !== undefined) {
      const f = frameOf(first);
      let step = 24;
      while (step < 24 * 40 && taken(Math.round(f.x) + step, Math.round(f.y) + step)) step += 24;
      for (const el of added) shift(el, step, step);
    }
    selected = added;
    commit();
    const only = added.length === 1 ? added[0] : undefined;
    if (
      place === "centre" &&
      only !== undefined &&
      (kindOf(only) === "text" || kindOf(only) === "note")
    ) {
      const block = textTarget(only);
      if (block !== null) startEditing(only, block);
    }
  };
  const replace = (html: string) => {
    const template = document.createElement("template");
    template.innerHTML = html;
    const next = template.content.firstElementChild;
    if (!(next instanceof HTMLElement) || next.tagName !== "SECTION") return;
    strip(next);
    // A picture cropped or uncropped changes its tag, and stays the picture selected.
    const kept = selected.map((el) => ({
      index: indexOf(el),
      tag: topOf(el).tagName,
      image: kindOf(topOf(el)) === "image",
    }));
    // Words being typed stay while the person types: their element goes into the new version in
    // its place, taking the other person's changes to its attributes but keeping its words.
    const typing = editing;
    let restore: (() => void) | null = null;
    const counterpart =
      typing === null || typing.root.parentElement !== section
        ? undefined
        : next.children[indexOf(typing.root)];
    if (
      typing !== null &&
      counterpart !== undefined &&
      counterpart.tagName === typing.root.tagName &&
      typing.block.innerHTML !== typing.html
    ) {
      const own = (name: string) => typing.root === typing.block && name === "contenteditable";
      for (const name of typing.root.getAttributeNames()) {
        if (!own(name) && !counterpart.hasAttribute(name)) typing.root.removeAttribute(name);
      }
      for (const name of counterpart.getAttributeNames()) {
        if (!own(name)) typing.root.setAttribute(name, counterpart.getAttribute(name) ?? "");
      }
      const range = window.getSelection()?.rangeCount ? window.getSelection()?.getRangeAt(0) : null;
      const caret =
        range == null
          ? null
          : ([
              range.startContainer,
              range.startOffset,
              range.endContainer,
              range.endOffset,
            ] as const);
      counterpart.replaceWith(typing.root);
      restore = () => {
        typing.block.focus({ preventScroll: true });
        if (caret === null) return;
        const again = document.createRange();
        again.setStart(caret[0], caret[1]);
        again.setEnd(caret[2], caret[3]);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(again);
      };
    } else if (editing !== null) {
      editing = null;
      window.getSelection()?.removeAllRanges();
    }
    window.clearTimeout(nudgeTimer);
    section.replaceWith(next);
    section = next;
    scope = section;
    hovered = null;
    restore?.();
    loadFonts();
    hints();
    selected = [
      ...new Set(
        kept
          .map(({ index }) => section.children[index])
          .filter(
            (el, index): el is Element =>
              el !== undefined &&
              (el.tagName === kept[index]?.tag ||
                (kept[index]?.image === true && kindOf(el) === "image")),
          ),
      ),
    ];
    blocks.replaced();
    media.replaced();
    // Someone moved an element while another attached a line to it: the line goes to it.
    if (connectors.settle()) commit();
    else {
      report();
      draw();
    }
  };
  // What the last copy took, for the clipboard event that follows the key.
  let copied = "";
  let copiedItems: Array<string> = [];
  const copy = () => {
    copiedItems = selected.map((el) => el.outerHTML);
    const html = copiedItems.join("");
    copied = html.length <= config.htmlMax ? html : "";
    if (copied !== "") say({ type: "copy", html });
  };
  // Ctrl+Shift+V asks for text alone; the paste event that follows cannot say so itself.
  let pastePlain = false;
  // A paste goes by the clipboard event, which can hold an image file; this answers for a browser
  // that sends none.
  let pasteTimer = 0;
  const imageIn = (data: DataTransfer | null): File | null => {
    for (const file of Array.from(data?.files ?? [])) {
      if (file.type.startsWith("image/")) return file;
    }
    for (const item of Array.from(data?.items ?? [])) {
      if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
    }
    return null;
  };

  const caretOf = (block: HTMLElement): Range | null => {
    const selection = window.getSelection();
    if (selection === null || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return block.contains(range.startContainer) ? range : null;
  };
  const placeCaret = (range: Range) => {
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  };
  const startOf = (el: Node) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const text = walker.nextNode();
    if (text === null) range.setStart(el, 0);
    else range.setStart(text, 0);
    range.collapse(true);
    return range;
  };
  /** Bold, italic, underline or strikethrough on or off, as the text where it starts has it. */
  const toggle = (what: "bold" | "italic" | "underline" | "strike"): boolean => {
    const target = textNow();
    if (target === null) return false;
    if (editing !== null && selectedRun(editing.block) === null) {
      // With nothing selected, the word the cursor is in.
      const caret = caretOf(editing.block);
      const word = caret === null ? null : tools.wordAt(caret);
      if (word === null) return true;
      placeCaret(word);
    }
    const style = getComputedStyle(target);
    applyStyle(
      what === "bold"
        ? { weight: (Number(style.fontWeight) || 400) >= 600 ? 400 : 700 }
        : what === "italic"
          ? { italic: style.fontStyle === "normal" }
          : what === "underline"
            ? { underline: !decorated(target, "underline") }
            : { strike: !decorated(target, "line-through") },
    );
    return true;
  };
  /** Ctrl or Cmd with a letter, on text: true when it was ours. */
  const textKey = (name: string, shift: boolean): boolean => {
    const letter = name.toLowerCase();
    if (letter === "b" && !shift) return toggle("bold");
    if (letter === "i" && !shift) return toggle("italic");
    if (letter === "u" && !shift) return toggle("underline");
    if (letter === "x" && shift) return toggle("strike");
    if (letter === "k" && !shift && textNow() !== null) {
      say({ type: "link" });
      return true;
    }
    return false;
  };
  /** Moves the list item the cursor is in a step in or out; false outside a list. */
  const listStep = (deeper: boolean): boolean => {
    if (editing === null) return false;
    const { block } = editing;
    const caret = caretOf(block);
    const item = caret === null ? null : tools.itemOf(caret.startContainer, block);
    if (caret === null || item === null) return false;
    const kept = [
      caret.startContainer,
      caret.startOffset,
      caret.endContainer,
      caret.endOffset,
    ] as const;
    if (deeper ? tools.indent(item, block) : tools.outdent(item, block)) {
      const range = document.createRange();
      range.setStart(kept[0], kept[1]);
      range.setEnd(kept[2], kept[3]);
      placeCaret(range);
      report();
      draw();
    }
    return true;
  };
  /** Enter in a list: a new item, or on an empty one, a step out or the end of the list. */
  const listEnter = (): boolean => {
    if (editing === null) return false;
    const { block } = editing;
    const caret = caretOf(block);
    const item = caret === null ? null : tools.itemOf(caret.startContainer, block);
    if (caret === null || item === null) return false;
    if (caret.collapsed && tools.ownText(item).trim() === "") {
      if (tools.depthOf(item, block) > 1) {
        tools.outdent(item, block);
        placeCaret(startOf(item));
      } else {
        const next = item.nextElementSibling;
        if (next === null && item.previousElementSibling === null) return true;
        item.remove();
        if (next === null) {
          stopEditing();
          return true;
        }
        placeCaret(startOf(next));
      }
    } else placeCaret(startOf(tools.splitItem(item, caret)));
    report();
    draw();
    return true;
  };
  /** The link at the cursor changed to `address`, or taken off; or `address` added there. */
  const linkAtCaret = (block: HTMLElement, address: string) => {
    const caret = caretOf(block);
    if (caret === null) return;
    const holder =
      caret.startContainer instanceof Element
        ? caret.startContainer
        : caret.startContainer.parentElement;
    const found = holder?.closest("a[href]") ?? null;
    if (found !== null && block.contains(found)) {
      const at = tools.charsTo(block, caret.startContainer, caret.startOffset);
      if (address === "") found.replaceWith(...Array.from(found.childNodes));
      else found.setAttribute("href", address);
      tools.tidy(block);
      placeCaret(tools.rangeAt(block, at, at));
      return;
    }
    if (address === "") return;
    const word = caret.collapsed ? tools.wordAt(caret) : null;
    if (word !== null) {
      placeCaret(tools.styleRun(block, word, { link: address }));
      return;
    }
    const link = document.createElement("a");
    link.setAttribute("href", address);
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    link.textContent = address.replace(/^mailto:|^https?:\/\//, "").replace(/\/$/, "");
    caret.insertNode(link);
    const after = document.createRange();
    after.setStartAfter(link);
    after.collapse(true);
    placeCaret(after);
  };

  /** Retyping the same text again later, with the cursor where it is now, by its place in the words. */
  const retyping = (): (() => void) | null => {
    if (editing === null) return null;
    const { root } = editing;
    const caret = caretOf(editing.block);
    const at =
      caret === null
        ? null
        : [
            tools.charsTo(root, caret.startContainer, caret.startOffset),
            tools.charsTo(root, caret.endContainer, caret.endOffset),
          ];
    const index = selected.indexOf(root);
    return () => {
      const now = selected[index] ?? root;
      const block = now.isConnected ? textTarget(now) : null;
      if (block === null) return;
      window.focus();
      startEditing(now, block);
      if (at !== null) placeCaret(tools.rangeAt(now, at[0]!, at[1]!));
    };
  };

  /** A key pressed in the frame, or in the editor around it; true when it was ours. */
  const key = (name: string, shift: boolean, mod: boolean, alt: boolean): boolean => {
    if (media.key(name, shift, mod)) return true;
    if (blocks.key(name, shift, mod, alt)) return true;
    const letter = name.length === 1 ? name.toLowerCase() : name;
    if (mod && !alt && textKey(name, shift)) return true;
    if (mod && letter === "z") say({ type: shift ? "redo" : "undo" });
    else if (mod && letter === "y") say({ type: "redo" });
    else if (mod && letter === "d") duplicate();
    else if (mod && letter === "c") copy();
    else if (mod && letter === "x") {
      copy();
      remove();
    } else if (mod && letter === "v") say({ type: "paste" });
    else if (mod && letter === "a") select(pickable());
    else if (mod && letter === "g") {
      if (shift) ungroup();
      else group();
    } else if (mod && shift && letter === "l") flag(LOCK, null, null);
    else if (mod && shift && letter === "h") flag(HIDE, null, null);
    else if (mod && (letter === "]" || letter === "}")) order(alt || shift ? "front" : "forward");
    else if (mod && (letter === "[" || letter === "{")) order(alt || shift ? "back" : "backward");
    else if (mod) return false;
    else if (alt) {
      const how = { a: "left", d: "right", w: "top", s: "bottom", h: "center", v: "middle" }[
        letter
      ];
      if (how === undefined || selected.length === 0) return false;
      arrange(how, selected.length > 1 ? "selection" : "slide");
    } else if (name === "Escape") {
      if (leaveGroup()) return true;
      if (selected.length === 0) return false;
      select([]);
    } else if (name === "Delete" || name === "Backspace") remove();
    else if (name === "Tab") {
      // With nothing selected, Tab leaves the slide for the rest of the editor.
      if (selected.length === 0) return false;
      walk(shift);
    } else if (name === "ArrowLeft") nudge(shift ? -10 : -1, 0);
    else if (name === "ArrowRight") nudge(shift ? 10 : 1, 0);
    else if (name === "ArrowUp") nudge(0, shift ? -10 : -1);
    else if (name === "ArrowDown") nudge(0, shift ? 10 : 1);
    else if (name === "Enter") {
      const one = selected.length === 1 ? selected[0] : undefined;
      if (one === undefined) return false;
      if (one.hasAttribute(GROUP)) {
        scope = one instanceof HTMLElement ? one : scope;
        select(pickable().slice(0, 1));
        return true;
      }
      const block = textTarget(one);
      if (block === null) return typeInShape(one);
      startEditing(one, block);
    } else return false;
    return true;
  };

  const applyStyle = (change: Readonly<Record<string, unknown>>) => {
    if (media.style(change)) return;
    const text = (name: string, test: (value: unknown) => boolean) =>
      test(change[name]) ? change[name] : undefined;
    const isColor = (value: unknown) =>
      typeof value === "string" &&
      (/^#[0-9a-f]{6}$/i.test(value) || /^var\(--tj-[a-z0-9-]{1,24}\)$/.test(value));
    // An SVG attribute takes no variable: a line gets the theme colour as it is now.
    const solid = (value: string) =>
      value.startsWith("var(")
        ? getComputedStyle(document.documentElement).getPropertyValue(value.slice(4, -1)).trim() ||
          "#17141c"
        : value;
    const within = (least: number, most: number) => (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
    const isBoolean = (value: unknown) => typeof value === "boolean";
    const background = text("background", isColor);
    const gradient = (() => {
      const found = grads.parse(typeof change.gradient === "string" ? change.gradient : null);
      return found === null ? undefined : grads.css(found);
    })();
    const backdrop = grads.backdropFrom(change.backdrop) ?? undefined;
    if (selected.length === 0) {
      if (backdrop !== undefined) {
        grads.writeBackdrop(section.style, backdrop);
        commit();
      } else if (typeof gradient === "string") {
        grads.writeBackdrop(section.style, {
          color: "",
          gradient: grads.parse(gradient),
          image: null,
        });
        commit();
      } else if (typeof background === "string") {
        grads.writeBackdrop(section.style, { color: background, gradient: null, image: null });
        commit();
      }
      return;
    }
    const size = text("size", within(1, 2000));
    const weight = text(
      "weight",
      (value) => typeof value === "number" && [300, 400, 500, 600, 700, 800].includes(value),
    );
    const italic = text("italic", isBoolean);
    const underline = text("underline", isBoolean);
    const strike = text("strike", isBoolean);
    const ink = text("color", isColor);
    const font = text(
      "font",
      (value) =>
        value === "var(--tj-heading)" ||
        value === "var(--tj-body)" ||
        (typeof value === "string" && Object.hasOwn(config.fonts, value)),
    );
    const family =
      typeof font !== "string"
        ? undefined
        : font.startsWith("var(")
          ? font
          : config.fonts[font]?.css;
    const link = text(
      "link",
      (value) =>
        typeof value === "string" &&
        value.length <= 2048 &&
        (value === "" || /^(https?:\/\/|mailto:)/i.test(value)),
    );
    const valign = text(
      "valign",
      (value) => value === "top" || value === "middle" || value === "bottom",
    );
    const paragraph = text("paragraph", within(0, 400));
    const indent = text("indent", (value) => value === 1 || value === -1);
    const align = text(
      "align",
      (value) => value === "left" || value === "center" || value === "right" || value === "justify",
    );
    const lineHeight = text("lineHeight", within(0.5, 4));
    const letterSpacing = text("letterSpacing", within(-50, 200));
    const list = text(
      "list",
      (value) => value === "none" || value === "bullets" || value === "numbers",
    );
    const sizing = text(
      "sizing",
      (value) => value === "auto-width" || value === "auto-height" || value === "fixed",
    );
    const fill = text("fill", isColor);
    const radius = text("radius", within(0, 2000));
    const borderColor = text("borderColor", isColor);
    const borderWidth = text("borderWidth", within(0, 200));
    const shadow = text("shadow", isBoolean);
    const opacity = text("opacity", within(0, 100));
    const rotation = text("rotation", within(-360, 360));
    const flipX = text("flipX", isBoolean);
    const flipY = text("flipY", isBoolean);
    const x = text("x", within(-20000, 20000));
    const y = text("y", within(-20000, 20000));
    const w = text("w", within(1, 20000));
    const h = text("h", within(1, 20000));
    const fit = text("fit", (value) => value === "cover" || value === "contain");
    const src = text(
      "src",
      (value) => typeof value === "string" && value.length <= 2048 && /^https:\/\//i.test(value),
    );
    const strokeWidth = text("strokeWidth", within(1, 80));
    const arrow = text("arrow", isBoolean);
    const restyle = (
      holders: ReadonlyArray<HTMLElement>,
      blocks: ReadonlyArray<HTMLElement>,
      main: HTMLElement | null,
    ) => {
      // A new size scales every line by as much as the main one changes, so a name line stays
      // smaller than its note.
      const from = main === null ? 0 : parseFloat(getComputedStyle(main).fontSize);
      const sizes = holders.map((holder) => parseFloat(getComputedStyle(holder).fontSize));
      holders.forEach((holder, at) => {
        if (typeof size === "number") {
          const own = sizes[at] ?? from;
          const next = from > 0 && own > 0 ? (own * size) / from : size;
          holder.style.fontSize = Math.max(1, Math.round(next)) + "px";
        }
        if (typeof weight === "number") holder.style.fontWeight = String(weight);
        if (typeof italic === "boolean") holder.style.fontStyle = italic ? "italic" : "normal";
        if (typeof underline === "boolean" || typeof strike === "boolean") {
          const lines = new Set(
            holder.style.textDecorationLine
              .split(/\s+/)
              .filter((line) => line === "underline" || line === "line-through"),
          );
          if (typeof underline === "boolean") lines[underline ? "add" : "delete"]("underline");
          if (typeof strike === "boolean") lines[strike ? "add" : "delete"]("line-through");
          holder.style.textDecorationLine = lines.size > 0 ? [...lines].join(" ") : "none";
        }
        if (typeof family === "string") holder.style.fontFamily = family;
        if (typeof ink === "string") holder.style.color = ink;
        if (typeof lineHeight === "number") holder.style.lineHeight = String(lineHeight);
        if (typeof letterSpacing === "number") holder.style.letterSpacing = letterSpacing + "px";
      });
      if (typeof align === "string") for (const block of blocks) block.style.textAlign = align;
    };
    if (editing !== null && typeof indent === "number") {
      listStep(indent > 0);
      return;
    }
    // The box's own settings: retyping ends first, and goes on after with the cursor where it was.
    const resume =
      editing !== null && (valign ?? paragraph ?? list) !== undefined ? retyping() : null;
    if (resume !== null) stopEditing();
    if (editing !== null) {
      const { block } = editing;
      const run = selectedRun(block);
      const css: Record<string, string> = {};
      if (typeof size === "number") css["font-size"] = Math.max(1, Math.round(size)) + "px";
      if (typeof weight === "number") css["font-weight"] = String(weight);
      if (typeof italic === "boolean") css["font-style"] = italic ? "italic" : "normal";
      if (typeof ink === "string") css["color"] = ink;
      if (typeof family === "string") css["font-family"] = family;
      if (
        run !== null &&
        (Object.keys(css).length > 0 || (underline ?? strike ?? link) !== undefined)
      ) {
        placeCaret(
          tools.styleRun(block, run, {
            css,
            ...(typeof underline === "boolean" ? { underline } : {}),
            ...(typeof strike === "boolean" ? { strike } : {}),
            ...(typeof link === "string" ? { link } : {}),
          }),
        );
        if (typeof align === "string") block.style.textAlign = align;
      } else if (typeof link === "string") {
        linkAtCaret(block, link);
      } else {
        restyle(
          [block, ...textHolders(block).filter((holder) => holder !== block)],
          [block],
          block,
        );
      }
      commit();
      return;
    }
    // X and Y move the selection as a whole; W and H size each part of it. Locked parts stay put.
    const box = typeof x === "number" || typeof y === "number" ? unionOf(selected) : null;
    const loose = selected.filter((el) => !isLocked(topOf(el)));
    if (box !== null) {
      const dx = typeof x === "number" ? x - box.l : 0;
      const dy = typeof y === "number" ? y - box.t : 0;
      for (const el of loose) {
        if (isLine(el)) {
          const ends = endsOf(el);
          setLine(
            el,
            { x: ends.a.x + dx, y: ends.a.y + dy },
            { x: ends.b.x + dx, y: ends.b.y + dy },
          );
        } else shift(el, Math.round(dx), Math.round(dy));
      }
    }
    if (typeof w === "number" || typeof h === "number") {
      for (const el of loose) {
        const style = isLine(el) ? null : styleOf(el);
        if (style === null) continue;
        pin(el);
        if (typeof w === "number") style.width = Math.round(w) + "px";
        if (typeof h === "number") style.height = Math.round(h) + "px";
        blocks.resized(el);
        media.relayout(el);
      }
    }
    for (const el of selected) {
      const style = styleOf(el);
      if (style === null) continue;
      const kind = kindOf(el);
      if (kind === "line" && el instanceof SVGSVGElement && connectors.style(el, change)) {
        continue;
      }
      if (kind === "line" && el instanceof SVGSVGElement) {
        const strokes = Array.from(el.querySelectorAll("line"));
        const visible = strokes.filter((line) => line.getAttribute("stroke") !== "transparent");
        if (typeof fill === "string") {
          for (const line of visible) line.setAttribute("stroke", solid(fill));
          el.querySelector("[data-tj-tip]")?.setAttribute("fill", solid(fill));
        }
        if (typeof strokeWidth === "number") {
          for (const line of visible)
            line.setAttribute("stroke-width", String(Math.round(strokeWidth)));
        }
        if (typeof arrow === "boolean") {
          const tip = el.querySelector("[data-tj-tip]");
          const ends = endsOf(el);
          if (arrow && tip === null) {
            const path = document.createElementNS(SVG, "path");
            path.setAttribute("data-tj-tip", "0");
            path.setAttribute("fill", visible[0]?.getAttribute("stroke") ?? "#17141c");
            el.appendChild(path);
          } else if (!arrow) tip?.remove();
          setLine(el, ends.a, ends.b);
        } else if (typeof strokeWidth === "number") {
          const ends = endsOf(el);
          setLine(el, ends.a, ends.b);
        }
        if (typeof opacity === "number") style.opacity = String(opacity / 100);
        continue;
      }
      const holders = kind === "group" ? [] : textHolders(el);
      if (holders.length > 0) {
        restyle(
          holders,
          [
            ...new Set(
              holders.map((holder) => blockOf(holder, el)).filter((block) => block !== null),
            ),
          ],
          textTarget(el),
        );
      }
      const drawn = shapes.restyle(
        el,
        {
          fill: typeof fill === "string" ? fill : undefined,
          borderWidth: typeof borderWidth === "number" ? borderWidth : undefined,
          borderColor: typeof borderColor === "string" ? borderColor : undefined,
          shadow: typeof shadow === "boolean" ? shadow : undefined,
          gradient: kind === "note" || kind === "shape" ? gradient : undefined,
        },
        hex,
      );
      if (!drawn && typeof fill === "string" && (kind === "note" || kind === "shape")) {
        style.background = fill;
      }
      if (!drawn && typeof gradient === "string" && (kind === "note" || kind === "shape")) {
        style.removeProperty("background");
        style.backgroundImage = gradient;
      }
      if (typeof fill === "string" && kind === "icon") style.color = fill;
      if (
        !drawn &&
        typeof radius === "number" &&
        (kind === "shape" || kind === "note" || kind === "image" || kind === "video")
      ) {
        style.borderRadius = Math.round(radius) + "px";
        const image = imageOf(el);
        if (image !== null && image !== el && !media.isCropped(el)) {
          image.style.borderRadius = Math.round(radius) + "px";
        }
      }
      if (!drawn && (typeof borderWidth === "number" || typeof borderColor === "string")) {
        const computed = getComputedStyle(el);
        const width =
          typeof borderWidth === "number"
            ? borderWidth
            : computed.borderTopStyle === "none"
              ? 4
              : parseFloat(computed.borderTopWidth) || 4;
        const tone =
          typeof borderColor === "string" ? borderColor : hex(computed.borderTopColor) || "#17141c";
        if (width <= 0) style.border = "none";
        else style.border = Math.round(width) + "px solid " + tone;
        if (style.boxSizing === "") style.boxSizing = "border-box";
      }
      if (!drawn && typeof shadow === "boolean") {
        style.boxShadow = shadow
          ? "0 2px 4px rgba(0,0,0,0.06),0 10px 22px -8px rgba(0,0,0,0.18)"
          : "none";
      }
      if (typeof opacity === "number") style.opacity = String(Math.round(opacity) / 100);
      if (typeof rotation === "number") {
        const own = matrixOf(getComputedStyle(el).transform);
        const base = (Math.atan2(own[1] ?? 0, own[0] ?? 1) * 180) / Math.PI;
        const turn = Math.round((rotation - base) * 10) / 10;
        style.setProperty("rotate", turn === 0 ? "" : turn + "deg");
      }
      if (typeof flipX === "boolean" || typeof flipY === "boolean") {
        const now = flipOf(getComputedStyle(el));
        const sx = typeof flipX === "boolean" ? (flipX ? -1 : 1) * Math.abs(now.x) : now.x;
        const sy = typeof flipY === "boolean" ? (flipY ? -1 : 1) * Math.abs(now.y) : now.y;
        style.setProperty("scale", sx === 1 && sy === 1 ? "" : sx + " " + sy);
      }
      const image = imageOf(el);
      if (image !== null) {
        if (typeof fit === "string") image.style.objectFit = fit;
        if (typeof src === "string") image.setAttribute("src", src);
        media.relayout(el);
      }
      if (typeof link === "string" && el instanceof HTMLElement && holders.length > 0) {
        if (link === "") {
          for (const found of Array.from(el.querySelectorAll("a[href]"))) {
            found.replaceWith(...Array.from(found.childNodes));
          }
          tools.tidy(el);
        } else {
          const all = document.createRange();
          all.selectNodeContents(el);
          tools.styleRun(el, all, { link });
        }
      }
      const aligned = shapes.textBox(el, false) ?? el;
      if (
        typeof valign === "string" &&
        aligned instanceof HTMLElement &&
        (kind === "text" || kind === "note" || kind === "shape")
      ) {
        // A flex box stacks each inline child on its own line: the text goes in one block first.
        const loose = Array.from(aligned.childNodes).some((node) =>
          node instanceof Text
            ? (node.textContent ?? "").trim() !== ""
            : node instanceof HTMLElement &&
              (node.tagName === "BR" || getComputedStyle(node).display === "inline"),
        );
        if (loose && !/^(UL|OL)$/.test(aligned.tagName)) {
          const inner = document.createElement(
            /^(P|H[1-6])$/.test(aligned.tagName) ? "span" : "div",
          );
          inner.style.display = "block";
          inner.append(...Array.from(aligned.childNodes));
          aligned.appendChild(inner);
        }
        aligned.style.display = "flex";
        aligned.style.flexDirection = "column";
        aligned.style.justifyContent =
          valign === "middle" ? "center" : valign === "bottom" ? "flex-end" : "flex-start";
      }
      if (typeof paragraph === "number" && el instanceof HTMLElement) {
        const items = /^(UL|OL)$/.test(el.tagName)
          ? Array.from(el.querySelectorAll("li"))
          : Array.from(el.children).filter((child) =>
              /^(P|DIV|H[1-6]|BLOCKQUOTE)$/.test(child.tagName),
            );
        for (const item of items) {
          if (item instanceof HTMLElement) item.style.marginBottom = Math.round(paragraph) + "px";
        }
      }
      if (typeof sizing === "string" && el instanceof HTMLElement) {
        pin(el);
        if (sizing === "auto-width") {
          style.width = "max-content";
          style.removeProperty("height");
        } else if (sizing === "auto-height") {
          style.width = el.offsetWidth + "px";
          style.removeProperty("height");
        } else {
          style.width = el.offsetWidth + "px";
          style.height = el.offsetHeight + "px";
        }
      }
      if (typeof list === "string" && el instanceof HTMLElement && el.parentElement !== null) {
        const lines = (
          el.tagName === "UL" || el.tagName === "OL"
            ? Array.from(el.querySelectorAll("li")).map((item) => tools.ownText(item))
            : el.innerText.split("\n")
        )
          .map((line) => line.trim())
          .filter((line) => line !== "");
        const tag = list === "bullets" ? "ul" : list === "numbers" ? "ol" : "p";
        if (el.tagName.toLowerCase() === tag) continue;
        const next = document.createElement(tag);
        for (const name of el.getAttributeNames()) {
          next.setAttribute(name, el.getAttribute(name) ?? "");
        }
        if (tag !== "p" && (el.tagName === "UL" || el.tagName === "OL")) {
          // Bullets to numbers and back: the items stay as they are, nested ones too.
          next.append(...Array.from(el.childNodes));
          for (const inner of Array.from(next.querySelectorAll("ul, ol"))) {
            const made = document.createElement(tag);
            for (const name of inner.getAttributeNames()) {
              made.setAttribute(name, inner.getAttribute(name) ?? "");
            }
            const depth = tools.depthOf(inner, next);
            made.style.removeProperty("list-style-type");
            if (tag === "ol") {
              made.style.listStyleType =
                ["decimal", "lower-alpha", "lower-roman"][(depth - 1) % 3] ?? "decimal";
            }
            made.append(...Array.from(inner.childNodes));
            inner.replaceWith(made);
          }
          el.replaceWith(next);
          selected = selected.map((one) => (one === el ? next : one));
          continue;
        }
        if (tag === "p") {
          // Text set to the middle or bottom goes in one block, as that setting puts it.
          const into = next.style.display === "flex" ? document.createElement("span") : next;
          if (into !== next) {
            into.style.display = "block";
            next.appendChild(into);
          }
          lines.forEach((line, index) => {
            if (index > 0) into.appendChild(document.createElement("br"));
            into.appendChild(document.createTextNode(line));
          });
          next.style.removeProperty("padding-left");
        } else {
          for (const line of lines) {
            const item = document.createElement("li");
            item.textContent = line;
            next.appendChild(item);
          }
          next.style.margin = "0";
          next.style.paddingLeft = "1.2em";
        }
        el.replaceWith(next);
        selected = selected.map((one) => (one === el ? next : one));
      }
    }
    commit();
    resume?.();
  };

  window.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target instanceof Node ? event.target : null;
      if (editing !== null && target !== null && editing.block.contains(target)) return;
      event.preventDefault();
      window.focus();
      if (spaceHeld || event.button === 1) {
        gesture = { kind: "pan", x: event.screenX, y: event.screenY };
        setCursor("grabbing");
        document.documentElement.setPointerCapture(event.pointerId);
        return;
      }
      if (event.button === 2) {
        stopEditing();
        let el = hitAt(event.clientX, event.clientY);
        if (el === null && scope !== section) {
          leaveGroup();
          el = hitAt(event.clientX, event.clientY);
        }
        if (el !== null && !selected.includes(el)) select([el]);
        if (el === null) select([]);
        blocks.aim(event);
        say({ type: "menu", x: event.clientX, y: event.clientY, on: el !== null });
        return;
      }
      if (event.button !== 0) return;
      stopEditing();
      if (plays.down(event)) return;
      if (media.down(event)) return;
      if (blocks.down(event)) return;
      if (transform.down(event)) return;
      if (rulers.down(event)) return;
      const at = toSlide(event);
      const handle = handleAt(at);
      const one = selected[0];
      if (handle !== null && one !== undefined && isLine(one)) {
        const ends = endsOf(one);
        gesture = {
          kind: "end",
          el: one,
          end: handle === "a" ? "a" : "b",
          other: handle === "a" ? ends.b : ends.a,
        };
        document.documentElement.setPointerCapture(event.pointerId);
        return;
      }
      if (
        handle !== null &&
        one !== undefined &&
        (one instanceof HTMLElement || one instanceof SVGElement)
      ) {
        const kind = kindOf(one);
        const textual = kind === "text" || kind === "note" || kind === "table";
        const pinned = pin(one);
        const computed = getComputedStyle(one);
        const f = frameOf(one);
        const [a = 1, b = 0, c = 0, d = 1] = f.m;
        const det = a * d - b * c || 1;
        gesture = {
          kind: "resize",
          el: one,
          handle,
          start: at,
          inverse: [d / det, -b / det, -c / det, a / det],
          left: pinned.left,
          top: pinned.top,
          w: parseFloat(computed.width) || f.w,
          h: parseFloat(computed.height) || f.h,
          frame: f,
          textual: textual && one.style.height === "",
          image: kind === "image" || kind === "icon" || kind === "video",
        };
        document.documentElement.setPointerCapture(event.pointerId);
        return;
      }
      let el = hitAt(event.clientX, event.clientY);
      if (el === null && scope !== section) {
        const point = { x: at.x, y: at.y };
        const box = boxOf(scope);
        if (point.x < box.l || point.x > box.r || point.y < box.t || point.y > box.b) {
          leaveGroup();
          el = hitAt(event.clientX, event.clientY);
        }
      }
      if (el === null) {
        if (!event.shiftKey) selected = [];
        gesture = { kind: "marquee", from: at, to: at, base: selected.slice() };
        document.documentElement.setPointerCapture(event.pointerId);
        report();
        draw();
        return;
      }
      if (event.shiftKey) {
        if (selected.includes(el)) {
          select(selected.filter((other) => other !== el));
          return;
        }
        selected = [...selected, el];
      } else if (!selected.includes(el)) selected = [el];
      report();
      const box = unionOf(selected);
      if (box === null) return;
      gesture = {
        kind: "move",
        start: at,
        moved: false,
        box,
        copy: event.altKey,
        items: selected.map((item) => ({ el: item, left: 0, top: 0, ends: null })),
      };
      document.documentElement.setPointerCapture(event.pointerId);
      draw();
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (plays.move(event)) return;
      if (blocks.move(event)) return;
      if (media.move(event)) return;
      if (transform.move(event)) return;
      if (rulers.move(event)) return;
      const at = toSlide(event);
      if (gesture === null) {
        if (editing !== null) return;
        if (spaceHeld) {
          setCursor("grab");
          return;
        }
        const handle = handleAt(at);
        const special = handle === null ? (transform.hover(at) ?? rulers.hover(at)) : null;
        setCursor(handle === null ? (special ?? "default") : cursorOf(handle));
        const over =
          handle === null && special === null ? hitAt(event.clientX, event.clientY) : null;
        if (over !== hovered) {
          hovered = over;
          draw();
        }
        return;
      }
      if (gesture.kind === "pan") {
        say({ type: "pan", dx: event.screenX - gesture.x, dy: event.screenY - gesture.y });
        gesture.x = event.screenX;
        gesture.y = event.screenY;
        return;
      }
      if (gesture.kind === "move") {
        let dx = at.x - gesture.start.x;
        let dy = at.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) < 3 / scale) return;
          gesture.moved = true;
          if (gesture.copy) {
            const copies = gesture.items.map((item) => cloneAfter(item.el, 0));
            connectors.adopt(copies);
            polls.renew(copies);
            gesture.items = copies.map((el) => ({ el, left: 0, top: 0, ends: null }));
            selected = copies;
          }
          for (const item of gesture.items) {
            if (isLine(item.el)) item.ends = endsOf(item.el);
            else Object.assign(item, pin(item.el));
          }
          setCursor(gesture.copy ? "copy" : "move");
        }
        if (event.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (event.ctrlKey || event.metaKey) {
          guides = [];
          gaps = [];
        } else {
          const snapped = snap(gesture.box, dx, dy);
          dx = event.shiftKey && dx === 0 ? 0 : snapped.dx;
          dy = event.shiftKey && dy === 0 ? 0 : snapped.dy;
        }
        for (const item of gesture.items) {
          if (isLine(item.el) && item.ends !== null) {
            const { a, b } = item.ends;
            setLine(item.el, { x: a.x + dx, y: a.y + dy }, { x: b.x + dx, y: b.y + dy });
            continue;
          }
          const style = styleOf(item.el);
          if (style === null) continue;
          style.left = Math.round(item.left + dx) + "px";
          style.top = Math.round(item.top + dy) + "px";
        }
        draw();
      } else if (gesture.kind === "end") {
        let next = at;
        if (event.shiftKey) {
          const angle = Math.atan2(at.y - gesture.other.y, at.x - gesture.other.x);
          const step = Math.PI / 4;
          const snapped = Math.round(angle / step) * step;
          const length = Math.hypot(at.x - gesture.other.x, at.y - gesture.other.y);
          next = {
            x: gesture.other.x + Math.cos(snapped) * length,
            y: gesture.other.y + Math.sin(snapped) * length,
          };
        }
        if (!(event.ctrlKey || event.metaKey)) next = connectors.aim(gesture.el, gesture.end, next);
        if (gesture.end === "a") setLine(gesture.el, next, gesture.other);
        else setLine(gesture.el, gesture.other, next);
        draw();
      } else if (gesture.kind === "resize") {
        const g = gesture;
        const dx = at.x - g.start.x;
        const dy = at.y - g.start.y;
        const [ia = 1, ib = 0, ic = 0, id = 1] = g.inverse;
        const lx = ia * dx + ic * dy;
        const ly = ib * dx + id * dy;
        const centred = event.altKey;
        const grow = centred ? 2 : 1;
        let dw = (g.handle.includes("e") ? lx : g.handle.includes("w") ? -lx : 0) * grow;
        let dh = (g.handle.includes("s") ? ly : g.handle.includes("n") ? -ly : 0) * grow;
        const keep = (g.image || event.shiftKey) && g.handle.length === 2;
        if (keep) {
          const ratio = g.w / g.h || 1;
          if (Math.abs(dw) >= Math.abs(dh * ratio)) dh = (g.w + dw) / ratio - g.h;
          else dw = (g.h + dh) * ratio - g.w;
        }
        const upright = g.handle === "n" || g.handle === "s";
        const tall = !g.textual || upright;
        guides = [];
        if (!(event.ctrlKey || event.metaKey)) {
          const snapped = transform.snapSize(
            g.el,
            g.frame,
            g.handle,
            { dw, dh },
            { centred, ratio: keep ? g.w / g.h || 1 : null, tall },
          );
          dw = snapped.dw;
          dh = snapped.dh;
          guides = snapped.marks;
        }
        const style = g.el.style;
        style.width = Math.max(8, Math.round(g.w + dw)) + "px";
        if (tall && dh !== 0) style.height = Math.max(8, Math.round(g.h + dh)) + "px";
        style.left = g.left + "px";
        style.top = g.top + "px";
        const f = frameOf(g.el);
        const anchorOf = (frame: Frame) =>
          centred
            ? point(frame, frame.w / 2, frame.h / 2)
            : point(
                frame,
                g.handle.includes("e") ? 0 : g.handle.includes("w") ? frame.w : frame.w / 2,
                g.textual && !upright
                  ? 0
                  : g.handle.includes("s")
                    ? 0
                    : g.handle.includes("n")
                      ? frame.h
                      : frame.h / 2,
              );
        const anchor = anchorOf(g.frame);
        const now = anchorOf(f);
        style.left = Math.round(g.left + anchor.x - now.x) + "px";
        style.top = Math.round(g.top + anchor.y - now.y) + "px";
        media.relayout(g.el);
        draw();
      } else {
        const marquee = gesture;
        marquee.to = at;
        const l = Math.min(marquee.from.x, at.x);
        const r = Math.max(marquee.from.x, at.x);
        const t = Math.min(marquee.from.y, at.y);
        const b = Math.max(marquee.from.y, at.y);
        const inside = pickable().filter((el) => {
          const box = boxOf(el);
          if (marquee.base.includes(el)) return false;
          if (isBackdrop(el)) return box.l >= l && box.r <= r && box.t >= t && box.b <= b;
          return box.l < r && box.r > l && box.t < b && box.b > t;
        });
        selected = [...marquee.base, ...inside];
        draw();
      }
    },
    true,
  );
  const finish = () => {
    if (plays.up()) return;
    if (blocks.up()) return;
    if (media.up()) return;
    if (transform.up()) return;
    if (rulers.up()) return;
    const done = gesture;
    gesture = null;
    guides = [];
    gaps = [];
    setCursor(spaceHeld ? "grab" : "default");
    if (done === null) return;
    if ((done.kind === "move" && done.moved) || done.kind === "resize" || done.kind === "end") {
      if (done.kind === "resize") blocks.resized(done.el);
      if (done.kind === "end") connectors.release(done.el, done.end);
      commit();
    } else if (done.kind !== "pan") {
      report();
      draw();
    }
  };
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointercancel", finish, true);
  window.addEventListener(
    "dblclick",
    (event) => {
      // In the words being typed, the browser selects the word clicked.
      const target = event.target instanceof Node ? event.target : null;
      if (editing !== null && target !== null && editing.block.contains(target)) return;
      event.preventDefault();
      const el = hitAt(event.clientX, event.clientY) ?? hitAt(event.clientX, event.clientY, true);
      if (el === null) return;
      if (media.dblclick(el)) return;
      if (el.hasAttribute(GROUP)) {
        enterGroup(el, event);
        return;
      }
      if (!selected.includes(el)) {
        select([el]);
        if (isBackdrop(el)) return;
      }
      const under = document.elementFromPoint(event.clientX, event.clientY);
      let block = under === null ? null : blockOf(under, el);
      if (block !== null && block.innerText.trim() === "") block = null;
      if (block !== null && block.closest("svg") !== null) block = null;
      block ??= textTarget(el);
      if (block === null) typeInShape(el);
      else startEditing(el, block, { x: event.clientX, y: event.clientY });
    },
    true,
  );
  for (const type of ["click", "auxclick", "contextmenu", "submit", "dragstart"]) {
    window.addEventListener(
      type,
      (event) => {
        const target = event.target instanceof Node ? event.target : null;
        if (
          editing !== null &&
          target !== null &&
          editing.block.contains(target) &&
          type === "click"
        )
          return;
        event.preventDefault();
      },
      true,
    );
  }
  window.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      say({
        type: "wheel",
        dx: event.deltaX * unit,
        dy: event.deltaY * unit,
        zoom: event.ctrlKey || event.metaKey,
        x: event.clientX,
        y: event.clientY,
      });
    },
    { capture: true, passive: false },
  );
  window.addEventListener(
    "paste",
    (event) => {
      if (blocks.paste(event)) return;
      event.preventDefault();
      if (editing === null) {
        window.clearTimeout(pasteTimer);
        const data = event.clipboardData;
        const file = pastePlain ? null : imageIn(data);
        const read = (type: string) => {
          const value = data?.getData(type) ?? "";
          // Room for a whole deck of slides copied together.
          return value.length <= config.htmlMax * 10 ? value : "";
        };
        say(
          file === null
            ? {
                type: "paste",
                custom: read(clips.MIME),
                html: read("text/html"),
                text: read("text/plain"),
                plain: pastePlain,
              }
            : { type: "picture", file },
        );
        pastePlain = false;
        return;
      }
      const text = event.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    },
    true,
  );
  for (const kind of ["copy", "cut"]) {
    window.addEventListener(
      kind,
      (event) => {
        if (editing !== null || !(event instanceof ClipboardEvent)) return;
        event.preventDefault();
        if (copied === "" || event.clipboardData === null) return;
        // So a paste anywhere next takes these, not an image copied before them.
        const clip = clips.write({ kind: "elements", items: copiedItems });
        event.clipboardData.setData(clips.MIME, clip.custom);
        event.clipboardData.setData("text/html", clip.html);
        // One table goes to a spreadsheet as its cells.
        const template = document.createElement("template");
        template.innerHTML = copied;
        const only =
          template.content.children.length === 1 ? template.content.firstElementChild : null;
        event.clipboardData.setData(
          "text/plain",
          (only !== null && tables.is(only) ? tables.tsv(tables.read(only)) : "") || clip.text,
        );
      },
      true,
    );
  }
  window.addEventListener(
    "dragover",
    (event) => {
      const data = event.dataTransfer;
      if (data === null || !Array.from(data.types).includes("Files")) return;
      event.preventDefault();
      data.dropEffect = "copy";
    },
    true,
  );
  window.addEventListener(
    "drop",
    (event) => {
      const data = event.dataTransfer;
      if (data === null || !Array.from(data.types).includes("Files")) return;
      event.preventDefault();
      say({ type: "picture", file: imageIn(data) });
    },
    true,
  );
  window.addEventListener(
    "input",
    () => {
      draw();
      typedSome();
    },
    true,
  );
  document.addEventListener("selectionchange", () => {
    if (editing !== null) report();
  });
  window.addEventListener(
    "keydown",
    (event) => {
      if (blocks.keydown(event)) return;
      if (editing !== null) {
        const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
        if (event.key === "Escape") {
          event.preventDefault();
          stopEditing();
        } else if (
          ((event.ctrlKey || event.metaKey) &&
            !event.altKey &&
            textKey(event.key, event.shiftKey)) ||
          (plain && event.key === "Tab" && listStep(!event.shiftKey)) ||
          (plain && event.key === "Enter" && !event.shiftKey && !event.isComposing && listEnter())
        ) {
          event.preventDefault();
        }
        return;
      }
      if (event.key === " ") {
        event.preventDefault();
        if (!spaceHeld) {
          spaceHeld = true;
          hovered = null;
          setCursor("grab");
          draw();
        }
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const letter = event.key.toLowerCase();
      // Copy and paste a look: the editor keeps it.
      if (mod && event.altKey && (event.code === "KeyC" || event.code === "KeyV")) {
        event.preventDefault();
        say({
          type: "unheard",
          key: event.code === "KeyC" ? "c" : "v",
          shift: event.shiftKey,
          mod: true,
          alt: true,
        });
        return;
      }
      if (mod && !event.altKey && letter === "v") {
        window.clearTimeout(pasteTimer);
        pastePlain = event.shiftKey;
        pasteTimer = window.setTimeout(() => {
          say({ type: "paste", plain: pastePlain });
          pastePlain = false;
        }, 0);
        return;
      }
      if (key(event.key, event.shiftKey, mod, event.altKey)) {
        // Copy and cut go on to the clipboard event, which writes what they took.
        if (!(mod && !event.altKey && (letter === "c" || letter === "x"))) event.preventDefault();
        return;
      }
      // The editor's own keys, such as zoom and the shortcut list.
      if (event.key.length <= 20) {
        if (mod || event.key === "?" || (event.shiftKey && /^[0-9!)]$/.test(event.key))) {
          event.preventDefault();
        }
        say({ type: "unheard", key: event.key, shift: event.shiftKey, mod, alt: event.altKey });
      }
    },
    true,
  );
  window.addEventListener(
    "keyup",
    (event) => {
      if (event.key !== " ") return;
      spaceHeld = false;
      if (gesture?.kind !== "pan") setCursor("default");
    },
    true,
  );
  window.addEventListener("blur", () => {
    spaceHeld = false;
  });
  window.addEventListener("load", () => draw(), true);
  void document.fonts.ready.then(() => {
    draw();
    report();
    // An element moved where this editor was not open: its attached lines are saved where they go.
    if (connectors.takeUnsaved()) commit();
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const said: Readonly<Record<string, unknown>> = { ...data };
    if (said.source !== config.source) return;
    const html =
      typeof said.html === "string" && said.html.length <= config.htmlMax ? said.html : null;
    const indexes = Array.isArray(said.indexes)
      ? said.indexes.filter(
          (index): index is number => typeof index === "number" && Number.isInteger(index),
        )
      : null;
    if (said.type === "view") {
      if (typeof said.scale === "number" && Number.isFinite(said.scale) && said.scale > 0.01) {
        scale = Math.min(said.scale, 8);
      }
      if (typeof said.color === "string" && said.color.length < 200) color = said.color;
      if (typeof said.ink === "string" && said.ink.length < 200) ink = said.ink;
      draw();
    } else if (said.type === "style" && typeof said.change === "object" && said.change !== null) {
      pendingTag = typeof said.tag === "string" && said.tag.length <= 80 ? said.tag : null;
      applyStyle({ ...said.change });
      pendingTag = null;
    } else if (said.type === "block") {
      blocks.message(said);
    } else if (said.type === "play" || said.type === "play-ghost") {
      plays.message(said);
    } else if (said.type === "guides") {
      rulers.message(said);
    } else if (said.type === "insert" && html !== null) {
      insert(
        html,
        said.place === "centre" || said.place === "keep" || said.place === "group"
          ? said.place
          : "offset",
      );
    } else if (said.type === "end-edit") {
      stopEditing();
    } else if (said.type === "section" && html !== null) {
      replace(html);
    } else if (said.type === "order" && typeof said.to === "string") {
      stopEditing();
      order(said.to);
    } else if (said.type === "arrange" && typeof said.how === "string") {
      stopEditing();
      if (said.how === "group") group();
      else if (said.how === "ungroup") ungroup();
      else arrange(said.how, said.against === "slide" ? "slide" : "selection");
    } else if (said.type === "flag" && (said.flag === "lock" || said.flag === "hide")) {
      stopEditing();
      flag(
        said.flag === "lock" ? LOCK : HIDE,
        typeof said.on === "boolean" ? said.on : null,
        indexes,
      );
    } else if (
      said.type === "restack" &&
      typeof said.from === "number" &&
      typeof said.to === "number"
    ) {
      restack(said.from, said.to);
    } else if (
      said.type === "name" &&
      typeof said.index === "number" &&
      typeof said.name === "string"
    ) {
      rename(said.index, said.name.slice(0, 200));
    } else if (said.type === "badges" && Array.isArray(said.items)) {
      badges = said.items
        .slice(0, 200)
        .flatMap((item: unknown) =>
          typeof item === "object" &&
          item !== null &&
          "index" in item &&
          "text" in item &&
          typeof item.index === "number" &&
          typeof item.text === "string"
            ? [{ index: item.index, text: item.text.slice(0, 8) }]
            : [],
        );
      draw();
    } else if (said.type === "key" && typeof said.key === "string" && said.key.length <= 20) {
      if (editing !== null) {
        if (said.key === "Escape") stopEditing();
        return;
      }
      key(said.key, said.shift === true, said.mod === true, said.alt === true);
    } else if (said.type === "hit" && typeof said.x === "number" && typeof said.y === "number") {
      const o = origin();
      const el = hitAt(o.x + said.x, o.y + said.y);
      say({ type: "hit", x: said.x, y: said.y, index: el === null ? null : indexOf(el) });
    } else if (said.type === "select" && indexes !== null) {
      stopEditing();
      scope = section;
      const all = Array.from(section.children);
      select(
        indexes
          .map((index) => all[index])
          .filter((el): el is Element => el !== undefined && !SKIP.test(el.tagName)),
      );
    }
  });
  // Where the pointer is on the slide, and the selection's box while it is moved, for the others.
  window.addEventListener("pointermove", (event) => {
    const at = toSlide(event);
    const box =
      (gesture !== null && gesture.kind !== "marquee" && gesture.kind !== "pan") || transform.busy()
        ? unionOf(selected)
        : null;
    say({
      type: "pointer",
      x: at.x,
      y: at.y,
      box:
        box === null ? null : { x: box.l, y: box.t, width: box.r - box.l, height: box.b - box.t },
    });
  });
  document.documentElement.addEventListener("pointerleave", () =>
    say({ type: "pointer", x: null, y: null, box: null }),
  );
  document.documentElement.appendChild(host);
  loadFonts();
  hints();
  say({ type: "ready" });
}
