import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";

/**
 * Motion lives in the slide's own page as `data-tj-*` attributes, so it needs nothing new from a
 * board host. Elements have no ids: an element is addressed by its index among the `<section>`'s
 * direct element children, counting from 0, as the browser builds them.
 */
export type SlideChildIndex = number;

export const SLIDE_BUILDS = [
  { value: "fade", label: "Fade in" },
  { value: "rise", label: "Rise" },
  { value: "drop", label: "Drop in" },
  { value: "left", label: "From the left" },
  { value: "right", label: "From the right" },
  { value: "zoom", label: "Zoom in" },
  { value: "wipe", label: "Wipe" },
  { value: "type", label: "Type on" },
] as const;

export const SLIDE_EXITS = [
  { value: "fade", label: "Fade out" },
  { value: "rise", label: "Float up" },
  { value: "drop", label: "Fall away" },
  { value: "left", label: "Out to the left" },
  { value: "right", label: "Out to the right" },
  { value: "zoom", label: "Zoom out" },
] as const;

export const SLIDE_EMPHASES = [
  { value: "pulse", label: "Pulse" },
  { value: "shake", label: "Shake" },
  { value: "pop", label: "Pop" },
] as const;

export const SLIDE_EASES = [
  { value: "out", label: "Ease out" },
  { value: "in-out", label: "Ease in and out" },
  { value: "spring", label: "Spring" },
  { value: "linear", label: "Steady" },
] as const;

export const SLIDE_TRANSITIONS = [
  { value: "none", label: "None" },
  { value: "fade", label: "Fade" },
  { value: "dissolve", label: "Dissolve" },
  { value: "slide-left", label: "Slide left" },
  { value: "slide-right", label: "Slide right" },
  { value: "slide-up", label: "Slide up" },
  { value: "slide-down", label: "Slide down" },
  { value: "push-left", label: "Push left" },
  { value: "push-right", label: "Push right" },
  { value: "zoom", label: "Zoom" },
  { value: "flip", label: "Flip" },
  { value: "smart", label: "Smart move" },
] as const;

export type SlideBuildEffect = (typeof SLIDE_BUILDS)[number]["value"];
export type SlideExitEffect = (typeof SLIDE_EXITS)[number]["value"];
export type SlideEmphasisEffect = (typeof SLIDE_EMPHASES)[number]["value"];
export type SlideEase = (typeof SLIDE_EASES)[number]["value"];
export type SlideTransitionEffect = (typeof SLIDE_TRANSITIONS)[number]["value"];

/** How long things take when a page does not say, in milliseconds. */
export const SLIDE_MOTION_DEFAULTS = { ms: 400, delay: 0, ease: "out", transitionMs: 400 } as const;
export const SLIDE_NOTES_MAX_LENGTH = 2_000;

/** The CSS timing function for each ease, shared by the shell and the page. */
export const SLIDE_EASINGS: Readonly<Record<SlideEase, string>> = {
  out: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  "in-out": "cubic-bezier(0.65, 0, 0.35, 1)",
  spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  linear: "linear",
};

export interface SlideCue<Effect extends string> {
  readonly effect: Effect;
  /** The step as the page stores it; steps play in ascending order and may have gaps. */
  readonly step: number;
}

/** One element's motion exactly as the page holds it, checked; null where it says nothing valid. */
export interface SlideCues {
  readonly build: SlideCue<SlideBuildEffect> | null;
  readonly exit: SlideCue<SlideExitEffect> | null;
  readonly emphasis: SlideCue<SlideEmphasisEffect> | null;
  readonly ms: number | null;
  readonly delay: number | null;
  readonly ease: SlideEase | null;
  readonly name: string | null;
}

export interface SlideSectionCues {
  readonly transition: {
    readonly effect: SlideTransitionEffect;
    readonly ms: number | null;
    readonly ease: SlideEase | null;
  } | null;
  readonly advance: number | null;
}

/**
 * Reads one element's `data-tj-*` attributes. It is also stringified into the slide's own page
 * (`slideMotionPage.ts`), so the shell and the page agree on every rule: it uses nothing outside
 * itself. Unknown effects drop their cue; numbers are rounded and clamped; a build must come
 * before its emphasis, and both before the exit.
 */
export function slideCuesOf(get: (name: string) => string | null) {
  const number = (value: string | null, least: number, most: number) => {
    if (value === null || !/^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(value)) return null;
    return Math.min(most, Math.max(least, Math.round(Number(value))));
  };
  const effect = <Effect extends string>(
    value: string | null,
    allowed: ReadonlyArray<Effect>,
  ): Effect | null => {
    const trimmed = (value ?? "").trim().toLowerCase();
    return allowed.find((one) => one === trimmed) ?? null;
  };
  const cue = <Effect extends string>(
    kind: string,
    allowed: ReadonlyArray<Effect>,
  ): SlideCue<Effect> | null => {
    const chosen = effect(get("data-tj-" + kind), allowed);
    const step = number(
      get(kind === "build" ? "data-tj-step" : "data-tj-" + kind + "-step"),
      1,
      99,
    );
    return chosen === null || step === null ? null : { effect: chosen, step };
  };
  const build = cue("build", ["fade", "rise", "drop", "left", "right", "zoom", "wipe", "type"]);
  let emphasis = cue("emph", ["pulse", "shake", "pop"]);
  if (emphasis !== null && build !== null && emphasis.step <= build.step) emphasis = null;
  let exit = cue("exit", ["fade", "rise", "drop", "left", "right", "zoom"]);
  if (
    exit !== null &&
    ((build !== null && exit.step <= build.step) ||
      (emphasis !== null && exit.step <= emphasis.step))
  ) {
    exit = null;
  }
  const name = (get("data-tj-name") ?? "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, 60)
    .trim();
  const cues: SlideCues = {
    build,
    exit,
    emphasis,
    ms: number(get("data-tj-ms"), 50, 5000),
    delay: number(get("data-tj-delay"), 0, 5000),
    ease: effect(get("data-tj-ease"), ["out", "in-out", "spring", "linear"]),
    name: name === "" ? null : name,
  };
  return cues;
}

/** Reads the `<section>`'s own motion. Stringified into the page like `slideCuesOf`. */
export function slideSectionCuesOf(get: (name: string) => string | null) {
  const number = (value: string | null, least: number, most: number) => {
    if (value === null || !/^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(value)) return null;
    return Math.min(most, Math.max(least, Math.round(Number(value))));
  };
  const transitions: ReadonlyArray<SlideTransitionEffect> = [
    "none",
    "fade",
    "dissolve",
    "slide-left",
    "slide-right",
    "slide-up",
    "slide-down",
    "push-left",
    "push-right",
    "zoom",
    "flip",
    "smart",
  ];
  const eases: ReadonlyArray<SlideEase> = ["out", "in-out", "spring", "linear"];
  const said = (get("data-tj-transition") ?? "").trim().toLowerCase();
  const effect = transitions.find((one) => one === said) ?? null;
  const easeSaid = (get("data-tj-transition-ease") ?? "").trim().toLowerCase();
  const cues: SlideSectionCues = {
    transition:
      effect === null
        ? null
        : {
            effect,
            ms: number(get("data-tj-transition-ms"), 100, 3000),
            ease: eases.find((one) => one === easeSaid) ?? null,
          },
    advance: number(get("data-tj-advance"), 0, 60_000),
  };
  return cues;
}

/** A named element's box on a slide, in slide pixels, for Smart move. */
export interface SlideBox {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly opacity: number;
  /** Its turn in degrees; the box is the one it has before turning. */
  readonly rotate: number;
  /** CSS `border-radius`, or empty. */
  readonly radius: string;
  /** CSS colours, or empty. */
  readonly background: string;
  readonly color: string;
}

/**
 * One box from untrusted data, checked and capped, or null. Stringified into the page too, which
 * reads the boxes the shell hands it with the same rules.
 */
export function slideBoxOf(value: unknown) {
  if (typeof value !== "object" || value === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...value };
  const length = (field: unknown, least: number, most: number) =>
    typeof field === "number" && Number.isFinite(field)
      ? Math.min(most, Math.max(least, Math.round(field * 100) / 100))
      : null;
  const text = (field: unknown, pattern: RegExp) =>
    typeof field === "string" && field.length <= 96 && pattern.test(field.trim())
      ? field.trim()
      : "";
  const colour =
    /^(?:#[0-9a-f]{3,8}|transparent|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([\w\s.,%/+-]{1,80}\))$/i;
  const name =
    typeof said.name === "string"
      ? said.name
          .replace(/[\p{Cc}\s]+/gu, " ")
          .trim()
          .slice(0, 60)
          .trim()
      : "";
  const x = length(said.x, -20_000, 20_000);
  const y = length(said.y, -20_000, 20_000);
  const width = length(said.width, 0, 20_000);
  const height = length(said.height, 0, 20_000);
  if (name === "" || x === null || y === null || width === null || height === null) return null;
  const box: SlideBox = {
    name,
    x,
    y,
    width,
    height,
    opacity: length(said.opacity, 0, 1) ?? 1,
    rotate: length(said.rotate, -3600, 3600) ?? 0,
    radius: text(said.radius, /^[\d.\s%a-z/]{1,64}$/i),
    background: text(said.background, colour),
    color: text(said.color, colour),
  };
  return box;
}

/** What the slide's page tells the shell. */
export const SLIDE_MOTION_MESSAGE = "tinkjam-slide-motion";
const SLIDE_MAX_STEPS = 99;
export const SLIDE_MAX_BOXES = 200;

export type SlideMotionPageMessage =
  | { readonly type: "ready"; readonly steps: number; readonly advance: number | null }
  | { readonly type: "stepped"; readonly step: number; readonly steps: number }
  /** After the last step settles, or right after `ready` when there are none. */
  | { readonly type: "done"; readonly advance: number | null }
  | { readonly type: "boxes"; readonly boxes: ReadonlyArray<SlideBox> }
  /** A key the page did not use, pressed while the page had the focus. */
  | { readonly type: "key"; readonly key: "next" | "back" | "escape" };

/**
 * What the shell tells a slide's page. Hand `from-boxes` the outgoing page's `boxes` (read with
 * `slideMotionMessage`), then send `enter`.
 */
export type SlideMotionCommand =
  | { readonly type: "step" }
  | { readonly type: "back" }
  | { readonly type: "goto"; readonly step: number }
  /**
   * Play the slide's arrival by Smart move. `smart` plays it even when the slide arrives some other
   * way: going back, the leaving slide's Smart move plays into this one.
   */
  | {
      readonly type: "enter";
      readonly smart?: { readonly ms: number | null; readonly ease: SlideEase | null };
    }
  | {
      readonly type: "preview";
      readonly index: SlideChildIndex;
      readonly cue?: "build" | "exit" | "emphasis";
    }
  | { readonly type: "reset" }
  | { readonly type: "measure" }
  | { readonly type: "from-boxes"; readonly boxes: ReadonlyArray<SlideBox> };

export const slideMotionCommand = (command: SlideMotionCommand) => ({
  source: SLIDE_MOTION_MESSAGE,
  ...command,
});

const count = (value: unknown, most: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most
    ? value
    : null;

/** What a slide's page posted, read as untrusted data: every field checked and capped, or null. */
export function slideMotionMessage(data: unknown): SlideMotionPageMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...data };
  if (said.source !== SLIDE_MOTION_MESSAGE) return null;
  const advance = said.advance === null ? null : count(said.advance, 60_000);
  const steps = count(said.steps, SLIDE_MAX_STEPS);
  switch (said.type) {
    case "ready":
      return steps === null || (advance === null && said.advance !== null)
        ? null
        : { type: "ready", steps, advance };
    case "stepped": {
      const step = count(said.step, steps ?? 0);
      return steps === null || step === null ? null : { type: "stepped", step, steps };
    }
    case "done":
      return advance === null && said.advance !== null ? null : { type: "done", advance };
    case "boxes":
      return Array.isArray(said.boxes)
        ? {
            type: "boxes",
            boxes: said.boxes
              .slice(0, SLIDE_MAX_BOXES)
              .flatMap((box: unknown) => slideBoxOf(box) ?? []),
          }
        : null;
    case "key":
      return said.key === "next" || said.key === "back" || said.key === "escape"
        ? { type: "key", key: said.key }
        : null;
    default:
      return null;
  }
}

/** One keyframe for a slide's frame: only `transform` and `opacity`, so it stays on the compositor. */
export interface SlideFrameKeyframe {
  readonly transform?: string;
  readonly opacity?: number;
  readonly offset?: number;
}

/**
 * How the shell moves two slide frames from one slide to the next. Animate each frame with its
 * keyframes, `duration` and `easing`, `fill: "both"`, then drop the outgoing frame. For Smart move
 * the incoming page also moves its named elements itself (`from-boxes`, then `enter`).
 */
export interface SlideFrameTransition {
  readonly outgoing: ReadonlyArray<SlideFrameKeyframe>;
  readonly incoming: ReadonlyArray<SlideFrameKeyframe>;
  readonly duration: number;
  readonly easing: string;
  /** Whether the incoming frame is drawn above the outgoing one. */
  readonly incomingOnTop: boolean;
}

const still: ReadonlyArray<SlideFrameKeyframe> = [{ opacity: 1 }, { opacity: 1 }];
const shift = (axis: "X" | "Y", percent: number) => `translate${axis}(${percent}%)`;
const flip = (degrees: number) => `perspective(2400px) rotateY(${degrees}deg)`;

const forwardFrames = (
  effect: Exclude<SlideTransitionEffect, "none">,
): Pick<SlideFrameTransition, "outgoing" | "incoming" | "incomingOnTop"> => {
  const covering = (axis: "X" | "Y", from: number) => ({
    outgoing: still,
    incoming: [{ transform: shift(axis, from) }, { transform: shift(axis, 0) }],
    incomingOnTop: true,
  });
  const pushing = (from: number) => ({
    outgoing: [{ transform: shift("X", 0) }, { transform: shift("X", -from) }],
    incoming: [{ transform: shift("X", from) }, { transform: shift("X", 0) }],
    incomingOnTop: true,
  });
  switch (effect) {
    case "fade":
      return { outgoing: still, incoming: [{ opacity: 0 }, { opacity: 1 }], incomingOnTop: true };
    case "dissolve":
      return {
        outgoing: [{ opacity: 1 }, { opacity: 0 }],
        incoming: [{ opacity: 0 }, { opacity: 1 }],
        incomingOnTop: true,
      };
    case "slide-left":
      return covering("X", 100);
    case "slide-right":
      return covering("X", -100);
    case "slide-up":
      return covering("Y", 100);
    case "slide-down":
      return covering("Y", -100);
    case "push-left":
      return pushing(100);
    case "push-right":
      return pushing(-100);
    case "zoom":
      return {
        outgoing: [
          { transform: "scale(1)", opacity: 1 },
          { transform: "scale(1.08)", opacity: 0 },
        ],
        incoming: [
          { transform: "scale(0.92)", opacity: 0 },
          { transform: "scale(1)", opacity: 1 },
        ],
        incomingOnTop: true,
      };
    case "flip":
      return {
        outgoing: [
          { transform: flip(0), opacity: 1 },
          { transform: flip(-90), opacity: 1, offset: 0.5 },
          { transform: flip(-90), opacity: 0, offset: 0.5 },
          { transform: flip(-90), opacity: 0 },
        ],
        incoming: [
          { transform: flip(90), opacity: 0 },
          { transform: flip(90), opacity: 0, offset: 0.5 },
          { transform: flip(90), opacity: 1, offset: 0.5 },
          { transform: flip(0), opacity: 1 },
        ],
        incomingOnTop: true,
      };
    case "smart":
      return {
        outgoing: still,
        incoming: [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1 }],
        incomingOnTop: true,
      };
  }
};

const reversed = (frames: ReadonlyArray<SlideFrameKeyframe>): Array<SlideFrameKeyframe> =>
  frames
    .toReversed()
    .map((frame) => (frame.offset === undefined ? frame : { ...frame, offset: 1 - frame.offset }));

/**
 * The keyframes for a slide's arrival. With `back`, the slide that arrived this way is leaving
 * towards the one before it, so the same motion plays in reverse; Smart move moves the shared
 * elements back. Reduced motion is a quick fade.
 */
export function slideFrameTransition(
  transition: SlideSectionCues["transition"],
  options: { readonly reducedMotion: boolean; readonly back?: boolean },
): SlideFrameTransition {
  const effect = transition?.effect ?? "none";
  if (effect === "none") {
    return { outgoing: [], incoming: [], duration: 0, easing: "linear", incomingOnTop: true };
  }
  if (options.reducedMotion) {
    return {
      outgoing: [{ opacity: 1 }, { opacity: 0 }],
      incoming: [{ opacity: 0 }, { opacity: 1 }],
      duration: 150,
      easing: "linear",
      incomingOnTop: true,
    };
  }
  const frames = forwardFrames(effect);
  const timing = {
    duration: transition?.ms ?? SLIDE_MOTION_DEFAULTS.transitionMs,
    easing: SLIDE_EASINGS[transition?.ease ?? SLIDE_MOTION_DEFAULTS.ease],
  };
  // The arriving page plays Smart move, so going back it plays the same way, into the slide before.
  if (options.back !== true || effect === "smart") return { ...frames, ...timing };
  return {
    outgoing: reversed(frames.incoming),
    incoming: reversed(frames.outgoing),
    incomingOnTop: !frames.incomingOnTop,
    ...timing,
  };
}

interface SourceAttribute {
  readonly name: string;
  /** Where the whitespace before it starts, so removing it leaves no gap. */
  readonly lead: number;
  readonly start: number;
  readonly end: number;
  readonly value: string;
}

interface SourceTag {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  /** Where a new attribute goes: after the last one, before any `/>`. */
  readonly insertAt: number;
  readonly attributes: ReadonlyArray<SourceAttribute>;
}

interface SourceScan {
  readonly doctypeEnd: number | null;
  readonly head: SourceTag | null;
  readonly metas: ReadonlyArray<SourceTag>;
  readonly section: SourceTag | null;
  readonly children: ReadonlyArray<SourceTag>;
}

const RAW_TEXT = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
]);
const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const CLOSES_P = new Set(
  "address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section summary table ul li dd dt".split(
    " ",
  ),
);
const HEADING = /^h[1-6]$/;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decodeAttribute = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith("#")) {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "�";
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? whole;
  });

const encodeAttribute = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "&#10;");

/** Reads one start tag whose `<` is at `start`; null when it is not one. */
function readStartTag(source: string, start: number): SourceTag | null {
  const nameMatch = /^<([a-zA-Z][^\s/>]*)/.exec(source.slice(start, start + 64));
  if (nameMatch === null) return null;
  const attributes: Array<SourceAttribute> = [];
  let at = start + nameMatch[0].length;
  let lastEnd = at;
  while (at < source.length) {
    const lead = at;
    while (at < source.length && /[\s/]/.test(source[at] ?? "")) at += 1;
    if (at >= source.length) break;
    if (source[at] === ">") {
      return {
        name: (nameMatch[1] ?? "").toLowerCase(),
        start,
        end: at + 1,
        insertAt: lastEnd,
        attributes,
      };
    }
    const nameStart = at;
    at += 1;
    while (at < source.length && !/[\s/>=]/.test(source[at] ?? "")) at += 1;
    const name = source.slice(nameStart, at).toLowerCase();
    let afterName = at;
    while (afterName < source.length && /\s/.test(source[afterName] ?? "")) afterName += 1;
    let value = "";
    if (source[afterName] === "=") {
      at = afterName + 1;
      while (at < source.length && /\s/.test(source[at] ?? "")) at += 1;
      const quote = source[at];
      if (quote === '"' || quote === "'") {
        const close = source.indexOf(quote, at + 1);
        if (close < 0) return null;
        value = source.slice(at + 1, close);
        at = close + 1;
      } else {
        const valueStart = at;
        while (at < source.length && !/[\s>]/.test(source[at] ?? "")) at += 1;
        value = source.slice(valueStart, at);
      }
    }
    attributes.push({ name, lead, start: nameStart, end: at, value: decodeAttribute(value) });
    lastEnd = at;
  }
  return null;
}

/**
 * Finds the tags motion lives on without building a document, so an edit can change those
 * attributes and leave every other byte alone. Where it cannot follow the markup the way a
 * browser would, `pageViewOf` notices and uses the browser's own parser instead.
 */
function scanSource(source: string): SourceScan {
  let doctypeEnd: number | null = null;
  let head: SourceTag | null = null;
  const metas: Array<SourceTag> = [];
  let section: SourceTag | null = null;
  let sectionDepth = -1;
  let sectionDone = false;
  const children: Array<SourceTag> = [];
  const open: Array<string> = [];
  let foreign = 0;
  let at = 0;
  while (at < source.length) {
    const next = source.indexOf("<", at);
    if (next < 0) break;
    at = next;
    if (source.startsWith("<!--", at)) {
      const close = source.indexOf("-->", at + 4);
      at = close < 0 ? source.length : close + 3;
      continue;
    }
    if (source[at + 1] === "!" || source[at + 1] === "?") {
      const close = source.indexOf(">", at);
      if (doctypeEnd === null && /^<!doctype/i.test(source.slice(at, at + 9))) {
        doctypeEnd = close < 0 ? source.length : close + 1;
      }
      at = close < 0 ? source.length : close + 1;
      continue;
    }
    if (source[at + 1] === "/") {
      const close = source.indexOf(">", at);
      const name = (
        /^<\/([a-zA-Z][^\s/>]*)/.exec(source.slice(at, at + 64))?.[1] ?? ""
      ).toLowerCase();
      at = close < 0 ? source.length : close + 1;
      const index = open.lastIndexOf(name);
      if (name === "" || index < 0) continue;
      for (const closed of open.splice(index)) {
        if (closed === "svg" || closed === "math") foreign -= 1;
      }
      if (section !== null && open.length <= sectionDepth) sectionDone = true;
      continue;
    }
    const tag = readStartTag(source, at);
    if (tag === null) {
      at += 1;
      continue;
    }
    at = tag.end;
    if (foreign === 0) {
      const top = open.at(-1);
      if (top === "p" && CLOSES_P.has(tag.name)) open.pop();
      else if (top === "li" && tag.name === "li") open.pop();
      else if ((top === "dd" || top === "dt") && (tag.name === "dd" || tag.name === "dt")) {
        open.pop();
      } else if (top !== undefined && HEADING.test(top) && HEADING.test(tag.name)) open.pop();
    }
    if (section !== null && !sectionDone && open.length <= sectionDepth) sectionDone = true;
    if (section !== null && !sectionDone && open.length === sectionDepth + 1) children.push(tag);
    if (tag.name === "head" && head === null) head = tag;
    if (tag.name === "meta") metas.push(tag);
    if (tag.name === "section" && section === null && foreign === 0) {
      section = tag;
      sectionDepth = open.length;
    }
    const selfClosed = foreign > 0 && source.slice(tag.start, tag.end).endsWith("/>");
    if (VOID.has(tag.name) || selfClosed) continue;
    if (foreign === 0 && RAW_TEXT.has(tag.name)) {
      const close = new RegExp(`</${tag.name}[\\s/>]`, "i").exec(source.slice(at));
      at = close === null ? source.length : at + close.index;
      open.push(tag.name);
      continue;
    }
    if (tag.name === "svg" || tag.name === "math") foreign += 1;
    open.push(tag.name);
  }
  return { doctypeEnd, head, metas, section, children };
}

export interface PageNode {
  readonly tag: string;
  readonly get: (name: string) => string | null;
}

type AttributeChanges = Readonly<Record<string, string | null>>;

export interface PageView {
  readonly section: PageNode | null;
  readonly children: ReadonlyArray<PageNode>;
  readonly notes: string | null;
  /** The page with these changes made; `notes` null removes the notes. */
  readonly edited: (edits: {
    readonly section?: AttributeChanges;
    readonly children?: ReadonlyMap<SlideChildIndex, AttributeChanges>;
    readonly notes?: string | null;
  }) => string;
}

const NOTES_META = "tinkjam-notes";

const sourceNode = (tag: SourceTag): PageNode => ({
  tag: tag.name,
  get: (name) => tag.attributes.find((attribute) => attribute.name === name)?.value ?? null,
});

interface Splice {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const tagSplices = (tag: SourceTag, changes: AttributeChanges): Array<Splice> => {
  const splices: Array<Splice> = [];
  let added = "";
  for (const [name, value] of Object.entries(changes)) {
    const found = tag.attributes.filter((attribute) => attribute.name === name);
    const [first, ...rest] = found;
    for (const extra of value === null ? found : rest) {
      splices.push({ start: extra.lead, end: extra.end, text: "" });
    }
    if (value === null) continue;
    const written = `${name}="${encodeAttribute(value)}"`;
    if (first === undefined) added += ` ${written}`;
    else splices.push({ start: first.start, end: first.end, text: written });
  }
  if (added !== "") splices.push({ start: tag.insertAt, end: tag.insertAt, text: added });
  return splices;
};

const spliced = (source: string, splices: ReadonlyArray<Splice>) =>
  splices
    .toSorted((a, b) => b.start - a.start || b.end - a.end)
    .reduce(
      (text, splice) => text.slice(0, splice.start) + splice.text + text.slice(splice.end),
      source,
    );

const notesMetaTag = (notes: string) =>
  `<meta name="${NOTES_META}" content="${encodeAttribute(notes)}">`;

function sourceView(source: string, scan: SourceScan): PageView {
  const notesTag =
    scan.metas.find((meta) => sourceNode(meta).get("name")?.toLowerCase() === NOTES_META) ?? null;
  return {
    section: scan.section === null ? null : sourceNode(scan.section),
    children: scan.children.map(sourceNode),
    notes: notesTag === null ? null : sourceNode(notesTag).get("content"),
    edited: (edits) => {
      const splices: Array<Splice> = [];
      if (edits.section !== undefined && scan.section !== null) {
        splices.push(...tagSplices(scan.section, edits.section));
      }
      for (const [index, changes] of edits.children ?? []) {
        const tag = scan.children[index];
        if (tag !== undefined) splices.push(...tagSplices(tag, changes));
      }
      if (edits.notes !== undefined) {
        if (notesTag !== null) {
          if (edits.notes !== null) {
            splices.push(...tagSplices(notesTag, { content: edits.notes }));
          } else {
            const start = source[notesTag.start - 1] === "\n" ? notesTag.start - 1 : notesTag.start;
            splices.push({ start, end: notesTag.end, text: "" });
          }
        } else if (edits.notes !== null) {
          const marker = scan.metas.find(
            (meta) => sourceNode(meta).get("name")?.toLowerCase() === "tinkjam",
          );
          const at = marker?.end ?? scan.head?.end ?? scan.doctypeEnd ?? 0;
          splices.push({ start: at, end: at, text: `\n${notesMetaTag(edits.notes)}` });
        }
      }
      return spliced(source, splices);
    },
  };
}

function documentView(source: string, doc: Document): PageView {
  const section = doc.querySelector("section");
  const children = section === null ? [] : Array.from(section.children);
  const node = (element: Element): PageNode => ({
    tag: element.localName.toLowerCase(),
    get: (name) => element.getAttribute(name),
  });
  const notesMeta = Array.from(doc.querySelectorAll("meta")).find(
    (meta) => meta.getAttribute("name")?.toLowerCase() === NOTES_META,
  );
  const apply = (element: Element, changes: AttributeChanges) => {
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) element.removeAttribute(name);
      else element.setAttribute(name, value);
    }
  };
  return {
    section: section === null ? null : node(section),
    children: children.map(node),
    notes: notesMeta?.getAttribute("content") ?? null,
    edited: (edits) => {
      // The browser read this page differently from the markup scan, so the browser's reading
      // is written back whole: every element, script and attribute it holds survives.
      const copy = new DOMParser().parseFromString(source, "text/html");
      const copySection = copy.querySelector("section");
      if (edits.section !== undefined && copySection !== null) apply(copySection, edits.section);
      for (const [index, changes] of edits.children ?? []) {
        const child = copySection?.children.item(index);
        if (child !== null && child !== undefined) apply(child, changes);
      }
      if (edits.notes !== undefined) {
        const meta = Array.from(copy.querySelectorAll("meta")).find(
          (one) => one.getAttribute("name")?.toLowerCase() === NOTES_META,
        );
        if (edits.notes === null) meta?.remove();
        else if (meta !== undefined) meta.setAttribute("content", edits.notes);
        else {
          const added = copy.createElement("meta");
          added.setAttribute("name", NOTES_META);
          added.setAttribute("content", edits.notes);
          const marker = copy.querySelector('meta[name="tinkjam" i]');
          if (marker !== null) marker.after(added);
          else copy.head.prepend(added);
        }
      }
      const doctype = copy.doctype === null ? "" : `<!doctype ${copy.doctype.name}>\n`;
      return doctype + copy.documentElement.outerHTML;
    },
  };
}

/**
 * Reads a page by scanning its markup, checked against the browser's own parser when there is
 * one: where they disagree on the slide's elements, the browser's reading wins.
 */
export function pageViewOf(source: string): PageView {
  const scan = scanSource(source);
  if (typeof DOMParser === "undefined") return sourceView(source, scan);
  const doc = new DOMParser().parseFromString(source, "text/html");
  const section = doc.querySelector("section");
  const agrees =
    (section === null) === (scan.section === null) &&
    (section === null ||
      (section.children.length === scan.children.length &&
        Array.from(section.children).every(
          (child, index) => child.localName.toLowerCase() === scan.children[index]?.name,
        )));
  return agrees ? sourceView(source, scan) : documentView(source, doc);
}

export interface SlideElementMotion {
  readonly index: SlideChildIndex;
  /** The element's tag, such as `h1` or `div`. */
  readonly tag: string;
  readonly name: string | null;
  readonly build: SlideCue<SlideBuildEffect> | null;
  readonly exit: SlideCue<SlideExitEffect> | null;
  readonly emphasis: SlideCue<SlideEmphasisEffect> | null;
  readonly ms: number;
  readonly delay: number;
  readonly ease: SlideEase;
}

export interface SlideStep {
  /** The step's number as the page stores it. Its place in the order is its index in `steps`. */
  readonly number: number;
  readonly builds: ReadonlyArray<SlideChildIndex>;
  readonly exits: ReadonlyArray<SlideChildIndex>;
  readonly emphases: ReadonlyArray<SlideChildIndex>;
}

export interface SlideMotion {
  readonly transition: {
    readonly effect: SlideTransitionEffect;
    readonly ms: number;
    readonly ease: SlideEase;
  } | null;
  /** How long after its last step the slide moves on by itself, or null when it waits. */
  readonly advance: number | null;
  readonly notes: string;
  /** One per element of the slide, in order. */
  readonly elements: ReadonlyArray<SlideElementMotion>;
  readonly steps: ReadonlyArray<SlideStep>;
}

const notesText = (value: string) =>
  value
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .slice(0, SLIDE_NOTES_MAX_LENGTH);

const stepsOf = (cues: ReadonlyArray<SlideCues>): Array<SlideStep> => {
  const numbers = [
    ...new Set(cues.flatMap((cue) => [cue.build?.step, cue.exit?.step, cue.emphasis?.step])),
  ]
    .filter((step) => step !== undefined)
    .toSorted((a, b) => a - b);
  const at = (step: number, kind: "build" | "exit" | "emphasis") =>
    cues.flatMap((cue, index) => (cue[kind]?.step === step ? [index] : []));
  return numbers.map((number) => ({
    number,
    builds: at(number, "build"),
    exits: at(number, "exit"),
    emphases: at(number, "emphasis"),
  }));
};

const readMotion = (view: PageView): SlideMotion => {
  const cues = view.children.map((child) => slideCuesOf(child.get));
  const section = view.section === null ? null : slideSectionCuesOf(view.section.get);
  const transition = section?.transition ?? null;
  return {
    transition:
      transition === null
        ? null
        : {
            effect: transition.effect,
            ms: transition.ms ?? SLIDE_MOTION_DEFAULTS.transitionMs,
            ease: transition.ease ?? SLIDE_MOTION_DEFAULTS.ease,
          },
    advance: section?.advance ?? null,
    notes: notesText(view.notes ?? ""),
    elements: cues.map((cue, index) => ({
      index,
      tag: view.children[index]?.tag ?? "",
      name: cue.name,
      build: cue.build,
      exit: cue.exit,
      emphasis: cue.emphasis,
      ms: cue.ms ?? SLIDE_MOTION_DEFAULTS.ms,
      delay: cue.delay ?? SLIDE_MOTION_DEFAULTS.delay,
      ease: cue.ease ?? SLIDE_MOTION_DEFAULTS.ease,
    })),
    steps: stepsOf(cues),
  };
};

/** A slide page's motion: its arrival, auto-advance, speaker notes and steps. */
export const slideMotionOf = (body: string): SlideMotion => readMotion(pageViewOf(body));

export const slideStepCount = (body: string): number => slideMotionOf(body).steps.length;

export type SlideMotionEdit =
  | { readonly ok: true; readonly body: string }
  | {
      readonly ok: false;
      /**
       * `too-long`: the page would pass the size a slide may be. `no-slide`: the page has no
       * `<section>`. `no-element`: no element at that index. `out-of-order`: an element would
       * leave or be emphasised before it appears.
       */
      readonly reason: "too-long" | "no-slide" | "no-element" | "out-of-order";
    };

const finished = (before: string, after: string): SlideMotionEdit =>
  after.length > ROOM_SLIDE_MAX_LENGTH && after.length > before.length
    ? { ok: false, reason: "too-long" }
    : { ok: true, body: after === before ? before : after };

const changesFrom = (
  node: PageNode,
  wanted: Readonly<Record<string, string | null>>,
): Record<string, string | null> =>
  Object.fromEntries(Object.entries(wanted).filter(([name, value]) => node.get(name) !== value));

const MOTION_ATTRIBUTES = [
  "data-tj-build",
  "data-tj-step",
  "data-tj-exit",
  "data-tj-exit-step",
  "data-tj-emph",
  "data-tj-emph-step",
  "data-tj-ms",
  "data-tj-delay",
  "data-tj-ease",
] as const;

const clampStep = (step: number) => Math.min(SLIDE_MAX_STEPS, Math.max(1, Math.round(step)));
const clampTo = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, Math.round(value)));

const cleanName = (name: string) =>
  name
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, 60)
    .trim();

/** What to change on one element; a field left out stays as it is, null clears it. */
export interface SlideElementPatch {
  /** Appear on click. A new build without a `step` goes into a new last step. */
  readonly build?: SlideBuildEffect | null;
  readonly step?: number;
  /** Leave on click. */
  readonly exit?: SlideExitEffect | null;
  readonly exitStep?: number;
  readonly emphasis?: SlideEmphasisEffect | null;
  readonly emphasisStep?: number;
  readonly ms?: number | null;
  readonly delay?: number | null;
  readonly ease?: SlideEase | null;
  readonly name?: string | null;
}

const isOneOf = <Value extends string>(
  list: ReadonlyArray<{ readonly value: Value }>,
  value: string,
): value is Value => list.some((choice) => choice.value === value);

/** The cues an element states in full that `slideCuesOf` still drops: their steps are out of order. */
const misordered = (get: (name: string) => string | null) => {
  const cues = slideCuesOf(get);
  const stated = (effect: string, step: string) =>
    get(effect) !== null && /^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(get(step) ?? "");
  return [
    ...(stated("data-tj-emph", "data-tj-emph-step") && cues.emphasis === null ? ["emphasis"] : []),
    ...(stated("data-tj-exit", "data-tj-exit-step") && cues.exit === null ? ["exit"] : []),
  ];
};

/** Sets or clears one element's motion and name. */
export function slideElementMotionSet(
  body: string,
  index: SlideChildIndex,
  patch: SlideElementPatch,
): SlideMotionEdit {
  const view = pageViewOf(body);
  if (view.section === null) return { ok: false, reason: "no-slide" };
  const node = view.children[index];
  if (node === undefined) return { ok: false, reason: "no-element" };
  const wanted: Record<string, string | null> = {};
  const lastStep = Math.max(
    0,
    ...stepsOf(view.children.map((child) => slideCuesOf(child.get))).map((step) => step.number),
  );
  let fresh = lastStep;
  const cue = (
    effectName: string,
    stepName: string,
    effect: string | null | undefined,
    step: number | undefined,
    allowed: ReadonlyArray<{ readonly value: string }>,
  ) => {
    if (effect === null) {
      wanted[effectName] = null;
      wanted[stepName] = null;
      return;
    }
    if (effect !== undefined && isOneOf(allowed, effect)) wanted[effectName] = effect;
    const hasEffect = (wanted[effectName] ?? node.get(effectName)) !== null;
    if (!hasEffect) return;
    if (step !== undefined && Number.isFinite(step)) wanted[stepName] = String(clampStep(step));
    else if (!/^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(node.get(stepName) ?? "")) {
      fresh = Math.min(SLIDE_MAX_STEPS, fresh + 1);
      wanted[stepName] = String(fresh);
    }
  };
  cue("data-tj-build", "data-tj-step", patch.build, patch.step, SLIDE_BUILDS);
  cue("data-tj-emph", "data-tj-emph-step", patch.emphasis, patch.emphasisStep, SLIDE_EMPHASES);
  cue("data-tj-exit", "data-tj-exit-step", patch.exit, patch.exitStep, SLIDE_EXITS);
  const timing = (name: string, value: number | null | undefined, least: number, most: number) => {
    if (value === null) wanted[name] = null;
    else if (value !== undefined && Number.isFinite(value)) {
      wanted[name] = String(clampTo(value, least, most));
    }
  };
  timing("data-tj-ms", patch.ms, 50, 5000);
  timing("data-tj-delay", patch.delay, 0, 5000);
  if (patch.ease === null) wanted["data-tj-ease"] = null;
  else if (patch.ease !== undefined && isOneOf(SLIDE_EASES, patch.ease)) {
    wanted["data-tj-ease"] = patch.ease;
  }
  if (patch.name !== undefined) {
    const name = patch.name === null ? "" : cleanName(patch.name);
    wanted["data-tj-name"] = name === "" ? null : name;
  }
  const after = (name: string) => (name in wanted ? (wanted[name] ?? null) : node.get(name));
  const said = (name: string) => after(name) !== null;
  const before = misordered(node.get);
  if (misordered(after).some((kind) => !before.includes(kind))) {
    return { ok: false, reason: "out-of-order" };
  }
  if (!said("data-tj-build") && !said("data-tj-emph") && !said("data-tj-exit")) {
    for (const name of MOTION_ATTRIBUTES) wanted[name] = null;
  }
  const changes = changesFrom(node, wanted);
  if (Object.keys(changes).length === 0) return { ok: true, body };
  return finished(body, view.edited({ children: new Map([[index, changes]]) }));
}

/** Sets how the slide arrives, or clears it with null. */
export function slideTransitionSet(
  body: string,
  transition: {
    readonly effect: SlideTransitionEffect;
    readonly ms?: number | null;
    readonly ease?: SlideEase | null;
  } | null,
): SlideMotionEdit {
  const view = pageViewOf(body);
  if (view.section === null) return { ok: false, reason: "no-slide" };
  const cleared = transition === null || !isOneOf(SLIDE_TRANSITIONS, transition.effect);
  const wanted: Record<string, string | null> = cleared
    ? {
        "data-tj-transition": null,
        "data-tj-transition-ms": null,
        "data-tj-transition-ease": null,
      }
    : { "data-tj-transition": transition.effect };
  if (!cleared) {
    if (transition.ms === null) wanted["data-tj-transition-ms"] = null;
    else if (transition.ms !== undefined && Number.isFinite(transition.ms)) {
      wanted["data-tj-transition-ms"] = String(clampTo(transition.ms, 100, 3000));
    }
    if (transition.ease === null) wanted["data-tj-transition-ease"] = null;
    else if (transition.ease !== undefined && isOneOf(SLIDE_EASES, transition.ease)) {
      wanted["data-tj-transition-ease"] = transition.ease;
    }
  }
  const changes = changesFrom(view.section, wanted);
  if (Object.keys(changes).length === 0) return { ok: true, body };
  return finished(body, view.edited({ section: changes }));
}

/** Sets how long after its last step the slide moves on by itself; null waits for a click. */
export function slideAdvanceSet(body: string, ms: number | null): SlideMotionEdit {
  const view = pageViewOf(body);
  if (view.section === null) return { ok: false, reason: "no-slide" };
  const changes = changesFrom(view.section, {
    "data-tj-advance": ms === null || !Number.isFinite(ms) ? null : String(clampTo(ms, 0, 60_000)),
  });
  if (Object.keys(changes).length === 0) return { ok: true, body };
  return finished(body, view.edited({ section: changes }));
}

/** Sets the speaker notes; empty text removes them. */
export function slideNotesSet(body: string, notes: string): SlideMotionEdit {
  const view = pageViewOf(body);
  const text = notesText(notes);
  const wanted = text.trim() === "" ? null : text;
  if (wanted === view.notes || (wanted === null && view.notes === null)) return { ok: true, body };
  return finished(body, view.edited({ notes: wanted }));
}

const stepAttributes = [
  ["build", "data-tj-step"],
  ["exit", "data-tj-exit-step"],
  ["emphasis", "data-tj-emph-step"],
] as const;

/** Every element's step numbers moved through `renumber`, with invalid motion dropped. */
const renumbered = (
  view: PageView,
  renumber: (step: number) => number,
): Map<SlideChildIndex, Record<string, string | null>> => {
  const edits = new Map<SlideChildIndex, Record<string, string | null>>();
  view.children.forEach((child, index) => {
    const cues = slideCuesOf(child.get);
    const wanted: Record<string, string | null> = {
      "data-tj-build": cues.build?.effect ?? null,
      "data-tj-exit": cues.exit?.effect ?? null,
      "data-tj-emph": cues.emphasis?.effect ?? null,
      "data-tj-ms": cues.ms === null ? null : String(cues.ms),
      "data-tj-delay": cues.delay === null ? null : String(cues.delay),
      "data-tj-ease": cues.ease,
      "data-tj-name": cues.name,
    };
    for (const [kind, attribute] of stepAttributes) {
      const cue = cues[kind];
      wanted[attribute] = cue === null ? null : String(renumber(cue.step));
    }
    if (cues.build === null && cues.exit === null && cues.emphasis === null) {
      for (const name of MOTION_ATTRIBUTES) wanted[name] = null;
    }
    const changes = changesFrom(child, wanted);
    if (Object.keys(changes).length > 0) edits.set(index, changes);
  });
  return edits;
};

/**
 * Moves one step (by its stored number) one place earlier or later, then numbers the steps 1..n.
 * Refused when an element would leave or be emphasised before it appears.
 */
export function slideStepMoved(
  body: string,
  step: number,
  direction: "earlier" | "later",
): SlideMotionEdit {
  const view = pageViewOf(body);
  if (view.section === null) return { ok: false, reason: "no-slide" };
  const order = readMotion(view).steps.map((one) => one.number);
  const from = order.indexOf(step);
  const to = from + (direction === "earlier" ? -1 : 1);
  if (from < 0 || to < 0 || to >= order.length) return { ok: true, body };
  const moved = order.toSpliced(from, 1).toSpliced(to, 0, step);
  const place = new Map(moved.map((number, position) => [number, position + 1]));
  const renumber = (number: number) => place.get(number) ?? number;
  const ordered = view.children.every((child) => {
    const cues = slideCuesOf(child.get);
    const build = cues.build === null ? 0 : renumber(cues.build.step);
    const emphasis = cues.emphasis === null ? build : renumber(cues.emphasis.step);
    const exit = cues.exit === null ? Number.POSITIVE_INFINITY : renumber(cues.exit.step);
    return (cues.emphasis === null || emphasis > build) && exit > emphasis && exit > build;
  });
  if (!ordered) return { ok: false, reason: "out-of-order" };
  return finished(body, view.edited({ children: renumbered(view, renumber) }));
}

/**
 * Repairs a page's motion: unknown effects and eases are dropped, numbers are clamped into range,
 * cues without a valid step or out of order are dropped, and steps are numbered 1..n.
 */
export function slideMotionNormalised(body: string): SlideMotionEdit {
  const view = pageViewOf(body);
  if (view.section === null) {
    if (view.notes === null) return { ok: true, body };
    const notes = notesText(view.notes);
    if (notes === view.notes) return { ok: true, body };
    return finished(body, view.edited({ notes: notes.trim() === "" ? null : notes }));
  }
  const motion = readMotion(view);
  const place = new Map(motion.steps.map((step, position) => [step.number, position + 1]));
  const children = renumbered(view, (number) => place.get(number) ?? number);
  const section = slideSectionCuesOf(view.section.get);
  const sectionChanges = changesFrom(view.section, {
    "data-tj-transition": section.transition?.effect ?? null,
    "data-tj-transition-ms":
      section.transition?.ms === null || section.transition?.ms === undefined
        ? null
        : String(section.transition.ms),
    "data-tj-transition-ease": section.transition?.ease ?? null,
    "data-tj-advance": section.advance === null ? null : String(section.advance),
  });
  const notes = view.notes === null ? null : notesText(view.notes);
  const notesChange =
    view.notes === null || notes === view.notes
      ? {}
      : { notes: notes === null || notes.trim() === "" ? null : notes };
  if (
    children.size === 0 &&
    Object.keys(sectionChanges).length === 0 &&
    !("notes" in notesChange)
  ) {
    return { ok: true, body };
  }
  return finished(
    body,
    view.edited({
      children,
      ...(Object.keys(sectionChanges).length === 0 ? {} : { section: sectionChanges }),
      ...notesChange,
    }),
  );
}
