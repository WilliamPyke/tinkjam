import { boardSlidePage } from "../boardSlide.logic";

/** What tells the messages between Present and a slide's frame from the slide's own. */
const SLIDE_PRESENT_MESSAGE = "tinkjam-present";

/** What a key does while presenting. */
export type SlidePresentStep = "next" | "previous" | "first" | "last" | "leave";

const STEPS: Readonly<Record<string, SlidePresentStep>> = {
  ArrowRight: "next",
  ArrowDown: "next",
  " ": "next",
  PageDown: "next",
  Enter: "next",
  ArrowLeft: "previous",
  ArrowUp: "previous",
  PageUp: "previous",
  Backspace: "previous",
  Home: "first",
  End: "last",
  Escape: "leave",
};

/** What a key pressed while presenting does, if anything. Keys with a modifier do nothing. */
export function slidePresentStep(event: {
  readonly key: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}): SlidePresentStep | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  return STEPS[event.key] ?? null;
}

/** What a presented slide's frame posted: untrusted, so only a known key or a move is read. */
export function slidePresentMessage(
  data: unknown,
): { readonly type: "key"; readonly step: SlidePresentStep } | { readonly type: "move" } | null {
  if (typeof data !== "object" || data === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...data };
  if (said.source !== SLIDE_PRESENT_MESSAGE) return null;
  if (said.type === "move") return { type: "move" };
  if (said.type !== "key" || typeof said.key !== "string" || said.key.length > 16) return null;
  const step = STEPS[said.key];
  return step === undefined ? null : { type: "key", step };
}

/**
 * Our script inside a presented slide, as text: tells the presenter the keys that move through
 * the deck, which the frame would keep while it has the focus, and that the pointer moved. Keys
 * typed into a field, or that press a button or link in the slide, stay the slide's.
 */
function slidePresentFrame(config: {
  readonly source: string;
  readonly keys: ReadonlyArray<string>;
}): void {
  const typing = (target: EventTarget | null) =>
    target instanceof Element &&
    (target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false])") !==
      null ||
      (target instanceof HTMLElement && target.isContentEditable));
  const pressing = (target: EventTarget | null) =>
    target instanceof Element && target.closest("button,a[href],summary,[role=button]") !== null;
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (config.keys.indexOf(event.key) === -1 || typing(event.target)) return;
      if ((event.key === " " || event.key === "Enter") && pressing(event.target)) return;
      event.preventDefault();
      window.parent.postMessage({ source: config.source, type: "key", key: event.key }, "*");
    },
    true,
  );
  let last = 0;
  window.addEventListener(
    "pointermove",
    () => {
      const now = Date.now();
      if (now - last < 250) return;
      last = now;
      window.parent.postMessage({ source: config.source, type: "move" }, "*");
    },
    true,
  );
}

const PRESENT_SCRIPT = `<script>try{(${slidePresentFrame.toString()})(${JSON.stringify({
  source: SLIDE_PRESENT_MESSAGE,
  keys: Object.keys(STEPS),
})})}catch(error){}</script>`;

/** A slide as Present shows it: fitted on black, with our key script after it. */
export const slidePresentPage = (body: string): string =>
  `${boardSlidePage(body, "black")}\n${PRESENT_SCRIPT}`;
