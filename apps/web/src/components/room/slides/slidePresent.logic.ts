import { boardSlidePage } from "../boardSlide.logic";
import { type SlideSectionCues, slideMotionOf } from "./slideMotion.logic";
import { slidePageWithMotion } from "./slideMotionPage";
import { SLIDE_PRESENT_SOURCE } from "./slidePlay.logic";
import { slideLinkAddress } from "./slideText.logic";

/** What tells the messages between Present and a slide's frame from the slide's own. */
const SLIDE_PRESENT_MESSAGE = SLIDE_PRESENT_SOURCE;

/** What a key does while presenting. */
export type SlidePresentKey =
  | "next"
  | "previous"
  | "first"
  | "last"
  | "leave"
  | "full-screen"
  | "presenter"
  | "overview"
  | "laser"
  | "draw"
  | "black"
  | "white"
  | "keys"
  | "go";

const KEYS: Readonly<Record<string, SlidePresentKey>> = {
  ArrowRight: "next",
  ArrowDown: "next",
  " ": "next",
  PageDown: "next",
  Enter: "next",
  n: "next",
  ArrowLeft: "previous",
  ArrowUp: "previous",
  PageUp: "previous",
  Backspace: "previous",
  p: "presenter",
  Home: "first",
  End: "last",
  Escape: "leave",
  f: "full-screen",
  g: "overview",
  l: "laser",
  d: "draw",
  b: "black",
  ".": "black",
  w: "white",
  ",": "white",
  "?": "keys",
};

/** The keys the "?" sheet lists, in order. */
export const SLIDE_PRESENT_KEYS: ReadonlyArray<{ readonly keys: string; readonly does: string }> = [
  { keys: "→  Space  Enter", does: "Next" },
  { keys: "←  Backspace", does: "Back" },
  { keys: "Home  End", does: "First or last slide" },
  { keys: "2 4 Enter", does: "Go to slide 24" },
  { keys: "G", does: "All slides" },
  { keys: "P", does: "Presenter view" },
  { keys: "L", does: "Laser pointer" },
  { keys: "D", does: "Pen" },
  { keys: "B  W", does: "Black or white screen" },
  { keys: "F", does: "Full screen" },
  { keys: "Esc", does: "Stop presenting" },
];

/**
 * What a key pressed while presenting does, if anything. A digit is `go` (the number typed so far
 * is the caller's). Keys with a modifier do nothing, so the browser's own shortcuts still work.
 */
export function slidePresentKey(event: {
  readonly key: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}): SlidePresentKey | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (/^[0-9]$/.test(event.key)) return "go";
  return KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key] ?? null;
}

/** What a presented slide's frame posted. */
export type SlidePresentFrameMessage =
  | { readonly type: "key"; readonly key: string }
  /** The pointer moved, `y` down the frame from 0 to 1. */
  | { readonly type: "move"; readonly y: number }
  /** A click or tap on the slide that pressed nothing of the slide's own, `y` down the frame. */
  | { readonly type: "click"; readonly y: number; readonly touch: boolean }
  /** A finger swiped across the slide: left for forward, right for back. */
  | { readonly type: "swipe"; readonly forward: boolean }
  /** Two fingers tapped the slide: the controls are wanted. */
  | { readonly type: "controls" }
  /** A click on a link: an `http:`, `https:` or `mailto:` address to open in a new tab. */
  | { readonly type: "link"; readonly href: string }
  /** A click action on the slide moves on a step. */
  | { readonly type: "next" }
  /** Someone following clicked something interactive, which only the presenter can use. */
  | { readonly type: "held" }
  /** A click action starts or stops the video of the slide's element with this `data-tj-id`. */
  | { readonly type: "video"; readonly id: string; readonly play: boolean }
  /** A click action on the slide goes to the deck's slide with this number, from 1. */
  | { readonly type: "slide"; readonly number: number };

/** What a presented slide's frame posted: untrusted, so only a known key, a move or a click. */
export function slidePresentMessage(data: unknown): SlidePresentFrameMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...data };
  if (said.source !== SLIDE_PRESENT_MESSAGE) return null;
  if (said.type === "move") {
    const y = typeof said.y === "number" && Number.isFinite(said.y) ? said.y : 0;
    return { type: "move", y: Math.min(1, Math.max(0, y)) };
  }
  if (said.type === "click") {
    const y = typeof said.y === "number" && Number.isFinite(said.y) ? said.y : 0;
    return { type: "click", y: Math.min(1, Math.max(0, y)), touch: said.touch === true };
  }
  if (said.type === "swipe") return { type: "swipe", forward: said.forward === true };
  if (said.type === "controls") return { type: "controls" };
  if (said.type === "next") return { type: "next" };
  if (said.type === "held") return { type: "held" };
  if (said.type === "video") {
    return typeof said.id === "string" && /^[a-z0-9]{4,12}$/.test(said.id)
      ? { type: "video", id: said.id, play: said.play === true }
      : null;
  }
  if (said.type === "slide") {
    const number = said.number;
    return typeof number === "number" && Number.isInteger(number) && number >= 1 && number <= 999
      ? { type: "slide", number }
      : null;
  }
  if (said.type === "link") {
    const href = typeof said.href === "string" ? slideLinkAddress(said.href) : null;
    return href === null ? null : { type: "link", href };
  }
  if (said.type !== "key" || typeof said.key !== "string" || said.key.length > 16) return null;
  return slidePresentKey({ key: said.key, altKey: false, ctrlKey: false, metaKey: false }) === null
    ? null
    : { type: "key", key: said.key };
}

/** What Present tells a slide's frame: whether to hide the pointer while it is still. */
export const slidePresentCursor = (hidden: boolean) => ({
  source: SLIDE_PRESENT_MESSAGE,
  type: "cursor",
  hidden,
});

/**
 * Our script inside a presented slide, as text. It tells the presenter the keys that move through
 * the deck once the slide's own handlers had them, that the pointer moved, and clicks that pressed
 * nothing of the slide's. Keys typed into a field, or that press a button or link, stay the
 * slide's; so does a drag.
 */
function slidePresentFrame(config: {
  readonly source: string;
  readonly keys: ReadonlyArray<string>;
}): void {
  const interactive =
    "input,textarea,select,button,a[href],summary,label,video,audio,[role=button],[role=link],[role=slider],[tabindex],[contenteditable]:not([contenteditable=false])";
  const typing = (target: EventTarget | null) =>
    target instanceof Element &&
    (target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false])") !==
      null ||
      (target instanceof HTMLElement && target.isContentEditable));
  const pressing = (target: EventTarget | null) =>
    target instanceof Element && target.closest("button,a[href],summary,[role=button]") !== null;
  const say = (message: Record<string, unknown>) =>
    window.parent.postMessage(Object.assign({ source: config.source }, message), "*");
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (config.keys.indexOf(key) === -1 && !/^[0-9]$/.test(key)) return;
    if (typing(event.target)) return;
    if ((key === " " || key === "Enter") && pressing(event.target)) return;
    event.preventDefault();
    say({ type: "key", key: event.key });
  });
  let last = 0;
  window.addEventListener(
    "pointermove",
    (event) => {
      const now = Date.now();
      if (now - last < 120) return;
      last = now;
      say({ type: "move", y: event.clientY / Math.max(1, window.innerHeight) });
    },
    true,
  );
  let down: { x: number; y: number; touch: boolean } | null = null;
  // Touch has no pointer to hover: a swipe moves through the deck and two fingers ask for controls.
  const fingers = new Map<number, { x: number; y: number; down: PointerEvent }>();
  let gesture = { most: 0, moved: false, swipe: 0 };
  const gestures = document.createElement("style");
  gestures.textContent = "html{touch-action:pinch-zoom}";
  document.head.append(gestures);
  window.addEventListener(
    "pointerdown",
    (event) => {
      const touch = event.pointerType === "touch";
      down = event.button === 0 ? { x: event.clientX, y: event.clientY, touch } : null;
      // A drag on something the slide lets you drag is never a swipe.
      const grabbed =
        event.target instanceof Element &&
        event.target.closest("[data-tj-live] [data-tj-grab]") !== null;
      if (!touch || grabbed) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, down: event });
      gesture.most = Math.max(gesture.most, fingers.size);
    },
    true,
  );
  const lifted = (event: PointerEvent) => {
    const start = fingers.get(event.pointerId);
    if (event.pointerType !== "touch" || start === undefined) return;
    fingers.delete(event.pointerId);
    // A piece of the slide took the finger (a dot pulled, a handle dragged): never a swipe.
    if (start.down.defaultPrevented) gesture.moved = true;
    else if (event.type === "pointerup") {
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) > 24) gesture.moved = true;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) gesture.swipe = dx < 0 ? 1 : -1;
    } else gesture.moved = true;
    if (fingers.size > 0) return;
    if (gesture.most > 1 && !gesture.moved) say({ type: "controls" });
    else if (gesture.most === 1 && gesture.swipe !== 0)
      say({ type: "swipe", forward: gesture.swipe > 0 });
    gesture = { most: 0, moved: false, swipe: 0 };
  };
  window.addEventListener("pointerup", lifted, true);
  window.addEventListener("pointercancel", lifted, true);
  window.addEventListener("click", (event) => {
    const from = down;
    down = null;
    if (event.defaultPrevented || event.button !== 0 || from === null) return;
    if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 6) return;
    const target = event.target instanceof Element ? event.target : null;
    // The frame may not open pages itself: Present opens the link, in a new tab.
    const link = target === null ? null : target.closest("a[href]");
    if (link instanceof HTMLAnchorElement && /^(https?:|mailto:)/i.test(link.href)) {
      event.preventDefault();
      say({ type: "link", href: link.href });
      return;
    }
    if (target !== null && target.closest(interactive) !== null) return;
    const selected = window.getSelection();
    if (selected !== null && !selected.isCollapsed) return;
    say({ type: "click", y: event.clientY / Math.max(1, window.innerHeight), touch: from.touch });
  });
  const hiding = document.createElement("style");
  hiding.textContent = "*{cursor:none!important}";
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const said = data as { readonly source?: unknown; readonly type?: unknown; hidden?: unknown };
    if (said.source !== config.source || said.type !== "cursor") return;
    if (said.hidden === true) document.head.append(hiding);
    else hiding.remove();
  });
}

/** Hides what the page marks as hidden while presenting. */
export const SLIDE_PRESENT_HIDDEN =
  "<style>section>[data-tj-hide]{visibility:hidden!important}</style>";

const PRESENT_PARTS =
  SLIDE_PRESENT_HIDDEN +
  `<script>try{(${slidePresentFrame.toString()})(${JSON.stringify({
    source: SLIDE_PRESENT_MESSAGE,
    keys: Object.keys(KEYS),
  })})}catch(error){}</script>`;

/**
 * A slide as Present shows it: fitted on black, with our scripts after the page's own, so the
 * page hears its keys first. `timeScale` multiplies every motion's duration; 0 plays at once.
 */
export const slidePresentPage = (body: string, timeScale = 1): string =>
  slidePageWithMotion(boardSlidePage(`${body}\n${PRESENT_PARTS}`, "black"), {
    timeScale,
    play: "present",
  });

/** A deck's slide as Present needs it, read from its page. */
export interface PresentSlide {
  readonly id: string;
  readonly steps: number;
  /** Left out of the presentation, but still on the board. */
  readonly skip: boolean;
  /** Milliseconds after its last step before the next slide, or null to wait. */
  readonly advance: number | null;
  readonly transition: SlideSectionCues["transition"];
  readonly notes: string;
}

/** Where a presentation is: a slide, and how many of its steps have played. */
export interface PresentAt {
  readonly slideId: string;
  readonly step: number;
}

/**
 * What the board answered a presenting request: taken, refused as someone else presents, refused
 * as this page does not present the deck (yet), or lost.
 */
export type PresentAnswer = "ok" | "taken" | "not_presenting" | "ended" | "failed";

const SECTION_START = /<section\b(?:[^>"']|"[^"]*"|'[^']*')*>/i;

/** Whether the page's `<section>` says to leave it out: `data-tj-skip`, unless it says "false". */
export function slideSkipped(body: string): boolean {
  const bodyStart = body.search(/<body[\s>]/i);
  const tag = SECTION_START.exec(bodyStart === -1 ? body : body.slice(bodyStart))?.[0];
  if (tag === undefined) return false;
  const found = /\sdata-tj-skip(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/i.exec(tag);
  if (found === null) return false;
  return (found[1] ?? found[2] ?? found[3] ?? "").trim().toLowerCase() !== "false";
}

const readSlides = new Map<string, Omit<PresentSlide, "id">>();

/** A slide's motion, notes and skip, read once per page text. */
export function presentSlideOf(id: string, body: string): PresentSlide {
  let read = readSlides.get(body);
  if (read === undefined) {
    const motion = slideMotionOf(body);
    read = {
      steps: motion.steps.length,
      skip: slideSkipped(body),
      advance: motion.advance,
      transition: motion.transition,
      notes: motion.notes,
    };
    if (readSlides.size >= 200) readSlides.clear();
    readSlides.set(body, read);
  }
  return { id, ...read };
}

const indexOf = (deck: ReadonlyArray<PresentSlide>, slideId: string) =>
  deck.findIndex((slide) => slide.id === slideId);

/** The first slide shown after (or before) `from` in the deck, skipping skipped ones. */
const shownFrom = (
  deck: ReadonlyArray<PresentSlide>,
  from: number,
  direction: 1 | -1,
): PresentSlide | undefined => {
  for (let at = from + direction; at >= 0 && at < deck.length; at += direction) {
    const slide = deck[at];
    if (slide !== undefined && !slide.skip) return slide;
  }
  return undefined;
};

const stepIn = (slide: PresentSlide, step: number) => Math.max(0, Math.min(slide.steps, step));

/**
 * Where a presentation starts on `slideId`: there, or the next slide shown when that one is
 * skipped, or the one before. Null when the deck shows nothing.
 */
export function presentStart(
  deck: ReadonlyArray<PresentSlide>,
  slideId: string,
  step = 0,
): PresentAt | null {
  const at = indexOf(deck, slideId);
  const slide = deck[at];
  if (slide !== undefined && !slide.skip) return { slideId, step: stepIn(slide, step) };
  const other = shownFrom(deck, at === -1 ? -1 : at, 1) ?? shownFrom(deck, Math.max(0, at), -1);
  return other === undefined ? null : { slideId: other.id, step: 0 };
}

/** The next step, else the next slide from its start; the same place at the end. */
export function presentNext(deck: ReadonlyArray<PresentSlide>, at: PresentAt): PresentAt {
  const index = indexOf(deck, at.slideId);
  const slide = deck[index];
  if (slide === undefined) return at;
  if (!slide.skip && at.step < slide.steps) return { slideId: slide.id, step: at.step + 1 };
  const next = shownFrom(deck, index, 1);
  return next === undefined ? at : { slideId: next.id, step: 0 };
}

/** The step before, else the slide before at its end; the same place at the start. */
export function presentBack(deck: ReadonlyArray<PresentSlide>, at: PresentAt): PresentAt {
  const index = indexOf(deck, at.slideId);
  const slide = deck[index];
  if (slide === undefined) return at;
  if (!slide.skip && at.step > 0) return { slideId: slide.id, step: stepIn(slide, at.step - 1) };
  const before = shownFrom(deck, index, -1);
  return before === undefined ? at : { slideId: before.id, step: before.steps };
}

/** The slides shown, in order. */
export const presentShown = (deck: ReadonlyArray<PresentSlide>): Array<PresentSlide> =>
  deck.filter((slide) => !slide.skip);

/** The shown slide numbered `number` (from 1), from its start; null past the end. */
export function presentGoto(deck: ReadonlyArray<PresentSlide>, number: number): PresentAt | null {
  const slide = presentShown(deck)[Math.round(number) - 1];
  return slide === undefined ? null : { slideId: slide.id, step: 0 };
}

/** The first or last shown slide, from its start. */
export function presentEnd(
  deck: ReadonlyArray<PresentSlide>,
  end: "first" | "last",
): PresentAt | null {
  const shown = presentShown(deck);
  const slide = end === "first" ? shown[0] : shown.at(-1);
  return slide === undefined ? null : { slideId: slide.id, step: 0 };
}

/** A place as people read it: slide `number` of `total`, `step` of `steps`. */
export interface PresentPlace {
  readonly number: number;
  readonly total: number;
  readonly step: number;
  readonly steps: number;
  /** How far through the deck, from 0 to 1, counting steps as parts of their slide. */
  readonly progress: number;
  readonly atStart: boolean;
  readonly atEnd: boolean;
}

export function presentPlace(deck: ReadonlyArray<PresentSlide>, at: PresentAt): PresentPlace {
  const shown = presentShown(deck);
  const index = shown.findIndex((slide) => slide.id === at.slideId);
  const slide = deck[indexOf(deck, at.slideId)];
  const steps = slide?.steps ?? 0;
  const step = Math.min(steps, at.step);
  const total = shown.length;
  const before =
    index === -1 ? shown.filter((one) => indexOf(deck, one.id) < indexOf(deck, at.slideId)) : [];
  const number = index === -1 ? before.length : index + 1;
  const done = Math.max(0, number - 1) + (steps === 0 ? 1 : step / steps);
  return {
    number,
    total,
    step,
    steps,
    progress: total === 0 ? 0 : Math.min(1, done / total),
    atStart: presentBack(deck, at) === at,
    atEnd: presentNext(deck, at) === at,
  };
}

/** What the audience's frames do to go from the place shown to the place wanted. */
export type PresentStageMove =
  | { readonly kind: "none" }
  /** Play the shown slide's next step. */
  | { readonly kind: "step" }
  /** Put the shown slide at `step` at once. */
  | { readonly kind: "goto"; readonly step: number }
  /**
   * Show another slide at `step`. A transition plays only between slides next to each other in
   * the presentation: forwards it is the arriving slide's, backwards the leaving slide's, played
   * in reverse. Null cuts.
   */
  | {
      readonly kind: "slide";
      readonly from: string | null;
      readonly to: string;
      readonly step: number;
      readonly back: boolean;
      readonly transition: SlideSectionCues["transition"];
    };

export function presentStageMove(
  deck: ReadonlyArray<PresentSlide>,
  shown: PresentAt | null,
  wanted: PresentAt,
): PresentStageMove {
  const to = deck[indexOf(deck, wanted.slideId)];
  const step = to === undefined ? wanted.step : stepIn(to, wanted.step);
  if (shown !== null && shown.slideId === wanted.slideId) {
    if (step === shown.step) return { kind: "none" };
    return step === shown.step + 1 ? { kind: "step" } : { kind: "goto", step };
  }
  const cut = {
    kind: "slide",
    from: shown?.slideId ?? null,
    to: wanted.slideId,
    step,
    back: false,
    transition: null,
  } as const;
  if (shown === null || to === undefined) return cut;
  const fromIndex = indexOf(deck, shown.slideId);
  const from = deck[fromIndex];
  if (from === undefined) return cut;
  if (shownFrom(deck, fromIndex, 1)?.id === to.id) return { ...cut, transition: to.transition };
  if (shownFrom(deck, fromIndex, -1)?.id === to.id) {
    return { ...cut, back: true, transition: from.transition };
  }
  return cut;
}

/** Whether the slide at `at` should move on by itself once its last step settles. */
export const presentAdvanceAfter = (
  deck: ReadonlyArray<PresentSlide>,
  at: PresentAt,
): number | null => {
  const slide = deck[indexOf(deck, at.slideId)];
  if (slide === undefined || slide.advance === null || at.step < slide.steps) return null;
  return presentNext(deck, at) === at ? null : slide.advance;
};
