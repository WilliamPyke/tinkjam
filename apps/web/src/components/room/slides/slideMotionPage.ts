import {
  SLIDE_EASINGS,
  SLIDE_MAX_BOXES,
  SLIDE_MOTION_DEFAULTS,
  SLIDE_MOTION_MESSAGE,
  slideBoxOf,
  slideCuesOf,
  slideSectionCuesOf,
  type SlideBox,
  type SlideCues,
  type SlideSectionCues,
} from "./slideMotion.logic";
import type { SlidePlayMode } from "./slidePlay.logic";
import { slidePlayScript } from "./slidePlayPage";

interface SlideMotionPageConfig {
  readonly source: string;
  /** Multiplies every duration and delay; 0 plays everything at once. */
  readonly timeScale: number;
  /** Starts with every step played, as the slide looks after its last click. */
  readonly atEnd: boolean;
  readonly easings: Readonly<Record<string, string>>;
  readonly defaults: typeof SLIDE_MOTION_DEFAULTS;
  readonly maxBoxes: number;
}

/**
 * Our script inside a slide's page, as text: it hides what appears on a click before the first
 * paint, plays the slide's steps on the shell's word, and moves named elements for Smart move. It
 * uses nothing outside itself and the three readers it is handed, and leaves the page's own
 * scripts and handlers alone.
 */
function slideMotionPage(
  cuesOf: (get: (name: string) => string | null) => SlideCues,
  sectionCuesOf: (get: (name: string) => string | null) => SlideSectionCues,
  boxOf: (value: unknown) => SlideBox | null,
  config: SlideMotionPageConfig,
): void {
  const section = document.querySelector("section");
  const parts = (section === null ? [] : Array.from(section.children)).map((element) => ({
    element,
    cues: cuesOf((name) => element.getAttribute(name)),
  }));
  const own = section === null ? null : sectionCuesOf((name) => section.getAttribute(name));
  const steps = Array.from(
    new Set(
      parts.flatMap(({ cues }) =>
        [cues.build, cues.emphasis, cues.exit].flatMap((cue) => (cue === null ? [] : [cue.step])),
      ),
    ),
  ).sort((a, b) => a - b);
  const SHOWN = "data-tj-shown";
  const GONE = "data-tj-gone";
  for (const element of Array.from(document.querySelectorAll("[data-tj-build]"))) {
    if (!parts.some((part) => part.element === element && part.cues.build !== null)) {
      element.setAttribute(SHOWN, "");
    }
  }
  const say = (message: Record<string, unknown>) =>
    window.parent.postMessage(Object.assign({ source: config.source }, message), "*");
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const running = new Set<Animation>();
  let current = 0;
  let round = 0;
  let fromBoxes: Array<SlideBox> = [];

  const toggle = (element: Element, name: string, on: boolean) => {
    if (on) element.setAttribute(name, "");
    else element.removeAttribute(name);
  };
  const stop = () => {
    round += 1;
    for (const animation of Array.from(running)) animation.cancel();
    running.clear();
  };
  const show = (position: number) => {
    stop();
    current = Math.max(0, Math.min(steps.length, position));
    const now = current === 0 ? 0 : (steps[current - 1] ?? 0);
    for (const { element, cues } of parts) {
      if (cues.build !== null) toggle(element, SHOWN, cues.build.step <= now);
      toggle(element, GONE, cues.exit !== null && cues.exit.step <= now);
    }
  };
  const timing = (cues: SlideCues, fill: FillMode, duration?: number) => {
    const instant = reduced();
    return {
      duration: instant ? 0 : (duration ?? cues.ms ?? config.defaults.ms) * config.timeScale,
      delay: instant ? 0 : (cues.delay ?? config.defaults.delay) * config.timeScale,
      easing: config.easings[cues.ease ?? config.defaults.ease] ?? "ease",
      fill,
    };
  };
  const play = (element: Element, frames: Array<Keyframe>, options: KeyframeAnimationOptions) => {
    const animation = element.animate(frames, options);
    running.add(animation);
    const forget = () => running.delete(animation);
    animation.addEventListener("finish", forget);
    animation.addEventListener("cancel", forget);
    return animation;
  };
  const opacityOf = (element: Element) => Number(getComputedStyle(element).opacity) || 0;
  const away: Readonly<Record<string, Keyframe>> = {
    fade: {},
    rise: { translate: "0 -48px" },
    drop: { translate: "0 48px" },
    left: { translate: "-96px 0" },
    right: { translate: "96px 0" },
    zoom: { scale: "0.85" },
  };
  const buildFrom: Readonly<Record<string, Keyframe>> = {
    fade: {},
    rise: { translate: "0 48px" },
    drop: { translate: "0 -48px" },
    left: { translate: "-96px 0" },
    right: { translate: "96px 0" },
    zoom: { scale: "0.85" },
  };
  /** The element's lines of text, top to bottom, in its own pixels, each with its letter count. */
  const linesOf = (element: Element) => {
    const box = element.getBoundingClientRect();
    const own =
      element instanceof HTMLElement && box.width > 0 ? element.offsetWidth / box.width : 1;
    const lines: Array<{
      top: number;
      bottom: number;
      left: number;
      right: number;
      letters: number;
    }> = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (let at = 0; at < text.length; at++) {
        if (text[at]!.trim() === "") continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        const top = (rect.top - box.top) * own;
        const bottom = (rect.bottom - box.top) * own;
        const left = (rect.left - box.left) * own;
        const right = (rect.right - box.left) * own;
        const line = lines.find((each) => top < each.bottom - 1 && bottom > each.top + 1);
        if (line === undefined) lines.push({ top, bottom, left, right, letters: 1 });
        else {
          line.top = Math.min(line.top, top);
          line.bottom = Math.max(line.bottom, bottom);
          line.left = Math.min(line.left, left);
          line.right = Math.max(line.right, right);
          line.letters += 1;
        }
        if (lines.length > 60) return lines;
      }
    }
    return lines.sort((a, b) => a.top - b.top);
  };
  /** Types the text on in reading order: each line left to right, then the next. */
  const typeOn = (element: Element, options: KeyframeAnimationOptions, letters: number) => {
    const lines = linesOf(element);
    if (lines.length < 2) {
      return play(element, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], {
        ...options,
        easing: `steps(${letters}, end)`,
      });
    }
    const total = lines.reduce((sum, line) => sum + line.letters, 0);
    // Everything above the line, and the line itself up to `x`.
    const shape = (top: number, bottom: number, x: number) =>
      `polygon(-50% -50%, 150% -50%, 150% ${top}px, ${x}px ${top}px, ${x}px ${bottom}px, -50% ${bottom}px)`;
    const frames: Array<Keyframe> = [];
    let done = 0;
    lines.forEach((line, index) => {
      const top = index === 0 ? -20_000 : line.top;
      const bottom = index === lines.length - 1 ? 20_000 : (lines[index + 1]?.top ?? line.bottom);
      frames.push({
        offset: done / total,
        clipPath: shape(top, bottom, line.left),
        easing: `steps(${line.letters}, end)`,
      });
      done += line.letters;
      frames.push({ offset: done / total, clipPath: shape(top, bottom, line.right + 1) });
    });
    return play(element, frames, { ...options, easing: "linear" });
  };
  const build = (element: Element, cues: SlideCues) => {
    const effect = cues.build?.effect ?? "fade";
    element.setAttribute(SHOWN, "");
    if (effect === "type") {
      const letters = Math.max(1, Math.min(400, (element.textContent ?? "").trim().length));
      return typeOn(
        element,
        timing(cues, "backwards", cues.ms === null ? Math.min(5000, letters * 40) : undefined),
        letters,
      );
    }
    if (effect === "wipe") {
      return play(
        element,
        [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
        timing(cues, "backwards"),
      );
    }
    const settled = opacityOf(element);
    return play(
      element,
      [
        { opacity: 0, ...buildFrom[effect] },
        { opacity: settled, translate: "0 0", scale: "1" },
      ],
      timing(cues, "backwards"),
    );
  };
  const leave = (element: Element, cues: SlideCues) => {
    const animation = play(
      element,
      [
        { opacity: opacityOf(element), translate: "0 0", scale: "1" },
        { opacity: 0, ...away[cues.exit?.effect ?? "fade"] },
      ],
      timing(cues, "both"),
    );
    animation.finished.then(
      () => {
        element.setAttribute(GONE, "");
        animation.cancel();
      },
      () => {},
    );
    return animation;
  };
  const emphasise = (element: Element, cues: SlideCues) => {
    const frames: Readonly<Record<string, Array<Keyframe>>> = {
      pulse: [{ scale: "1" }, { scale: "1.08" }, { scale: "1" }],
      shake: [
        { translate: "0 0" },
        { translate: "-16px 0" },
        { translate: "16px 0" },
        { translate: "-10px 0" },
        { translate: "10px 0" },
        { translate: "0 0" },
      ],
      pop: [
        { scale: "1" },
        { scale: "1.18", offset: 0.4 },
        { scale: "0.96", offset: 0.7 },
        { scale: "1" },
      ],
    };
    return play(element, frames[cues.emphasis?.effect ?? "pulse"] ?? [], timing(cues, "none"));
  };
  const settleThen = (animations: Array<Animation>, then: () => void) => {
    const mine = round;
    Promise.all(animations.map((animation) => animation.finished)).then(
      () => {
        if (mine === round) then();
      },
      () => {},
    );
  };
  const advance = own?.advance ?? null;

  const step = () => {
    if (current >= steps.length) return;
    // Whatever is still moving, or a preview, lands where it ends before the next step starts.
    show(current);
    const number = steps[current];
    current += 1;
    const started: Array<Animation> = [];
    for (const { element, cues } of parts) {
      if (cues.build?.step === number) started.push(build(element, cues));
      if (cues.emphasis?.step === number) started.push(emphasise(element, cues));
      if (cues.exit?.step === number) started.push(leave(element, cues));
    }
    say({ type: "stepped", step: current, steps: steps.length });
    if (current === steps.length) settleThen(started, () => say({ type: "done", advance }));
  };

  const scaleOf = () => {
    if (section === null) return 1;
    const width = section.getBoundingClientRect().width;
    const own = Number.parseFloat(getComputedStyle(section).width);
    return width > 0 && own > 0 ? own / width : 1;
  };
  const boxOfElement = (element: Element, name: string): SlideBox | null => {
    if (section === null) return null;
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || style.display === "none") return null;
    const scale = scaleOf();
    const origin = section.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const matrix = style.transform.startsWith("matrix(")
      ? style.transform.slice(7, -1).split(",").map(Number)
      : [];
    const turned =
      (matrix.length === 6 ? (Math.atan2(matrix[1]!, matrix[0]!) * 180) / Math.PI : 0) +
      (Number.parseFloat(style.rotate) || 0);
    const rotate = Math.round(turned * 100) / 100;
    // A turned element's outer box grows as it turns: its own box, about the same middle.
    const [scaleX = 1, scaleY = scaleX] =
      style.scale === "none" ? [] : style.scale.split(" ").map(Number);
    const own =
      rotate !== 0 && element instanceof HTMLElement
        ? { width: element.offsetWidth * scaleX, height: element.offsetHeight * scaleY }
        : { width: rect.width * scale, height: rect.height * scale };
    const middle = {
      x: (rect.left + rect.width / 2 - origin.left) * scale,
      y: (rect.top + rect.height / 2 - origin.top) * scale,
    };
    return boxOf({
      name,
      x: middle.x - own.width / 2,
      y: middle.y - own.height / 2,
      width: own.width,
      height: own.height,
      rotate,
      opacity: Number(style.opacity),
      radius: style.borderRadius,
      background: style.backgroundColor,
      color: style.color,
    });
  };
  const measure = () => {
    const boxes: Array<SlideBox> = [];
    for (const { element, cues } of parts) {
      if (cues.name === null || boxes.length >= config.maxBoxes) continue;
      const box = boxOfElement(element, cues.name);
      if (box !== null) boxes.push(box);
    }
    say({ type: "boxes", boxes });
  };
  const enter = (given: { readonly ms: number | null; readonly ease: string | null } | null) => {
    const transition = given === null ? (own?.transition ?? null) : { effect: "smart", ...given };
    if (transition?.effect !== "smart" || reduced()) return;
    stop();
    const options = {
      duration: (transition.ms ?? config.defaults.transitionMs) * config.timeScale,
      easing: config.easings[transition.ease ?? config.defaults.ease] ?? "ease",
      fill: "backwards" as const,
    };
    for (const { element, cues } of parts) {
      const to = cues.name === null ? null : boxOfElement(element, cues.name);
      if (to === null && cues.name !== null) continue;
      const from = to === null ? undefined : fromBoxes.find((box) => box.name === to.name);
      if (to === null || from === undefined) {
        if (getComputedStyle(element).visibility === "hidden") continue;
        play(element, [{ opacity: 0 }, { opacity: opacityOf(element) }], options);
        continue;
      }
      const ratio = (a: number, b: number) => (b > 0 ? Math.min(100, Math.max(0.01, a / b)) : 1);
      const start: Keyframe = {
        translate: `${from.x + from.width / 2 - (to.x + to.width / 2)}px ${from.y + from.height / 2 - (to.y + to.height / 2)}px`,
        scale: `${ratio(from.width, to.width)} ${ratio(from.height, to.height)}`,
        opacity: from.opacity,
      };
      const end: Keyframe = { translate: "0 0", scale: "1 1", opacity: to.opacity };
      if (from.rotate !== to.rotate) {
        start.rotate = `${from.rotate - to.rotate}deg`;
        end.rotate = "0deg";
      }
      for (const [key, before, after] of [
        ["backgroundColor", from.background, to.background],
        ["color", from.color, to.color],
        ["borderRadius", from.radius, to.radius],
      ] as const) {
        if (before !== "" && after !== "" && before !== after) {
          start[key] = before;
          end[key] = after;
        }
      }
      play(element, [start, end], options);
    }
  };
  const preview = (index: number, kind: unknown) => {
    const part = parts[index];
    if (part === undefined) return;
    show(current);
    const { element, cues } = part;
    const restore = () => show(current);
    if (kind === "exit" && cues.exit !== null) {
      element.removeAttribute(GONE);
      settleThen([leave(element, cues)], restore);
    } else if (kind === "emphasis" && cues.emphasis !== null) {
      settleThen([emphasise(element, cues)], restore);
    } else if (cues.build !== null) {
      settleThen([build(element, cues)], restore);
    }
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const said = data as { readonly source?: unknown; readonly type?: unknown } & Readonly<
      Record<string, unknown>
    >;
    if (said.source !== config.source) return;
    if (said.type === "step") step();
    else if (said.type === "back") {
      show(current - 1);
      say({ type: "stepped", step: current, steps: steps.length });
    } else if (said.type === "goto") {
      const target = typeof said.step === "number" && Number.isFinite(said.step) ? said.step : 0;
      show(Math.round(target));
      say({ type: "stepped", step: current, steps: steps.length });
    } else if (said.type === "reset") {
      fromBoxes = [];
      show(0);
      say({ type: "stepped", step: current, steps: steps.length });
    } else if (said.type === "measure") measure();
    else if (said.type === "from-boxes" && Array.isArray(said.boxes)) {
      fromBoxes = said.boxes.slice(0, config.maxBoxes).flatMap((box: unknown) => boxOf(box) ?? []);
    } else if (said.type === "enter") {
      const smart =
        typeof said.smart === "object" && said.smart !== null
          ? (said.smart as Readonly<Record<string, unknown>>)
          : null;
      const ms =
        typeof smart?.ms === "number" && Number.isFinite(smart.ms)
          ? Math.min(3000, Math.max(100, Math.round(smart.ms)))
          : null;
      const ease =
        typeof smart?.ease === "string" && smart.ease in config.easings ? smart.ease : null;
      enter(smart === null ? null : { ms, ease });
    } else if (said.type === "preview" && typeof said.index === "number") {
      preview(Math.round(said.index), said.cue);
    }
  });
  // Heard last, so a page that handles its own keys keeps them; typing never moves the slide.
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (
      target !== null &&
      target.closest("input, textarea, select, button, a[href], [contenteditable]") !== null
    ) {
      return;
    }
    const key =
      event.key === "Escape"
        ? "escape"
        : ["ArrowRight", "ArrowDown", "PageDown", " "].includes(event.key)
          ? "next"
          : ["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)
            ? "back"
            : null;
    if (key === null) return;
    event.preventDefault();
    say({ type: "key", key });
  });
  show(config.atEnd ? steps.length : 0);
  say({ type: "ready", steps: steps.length, advance });
  if (steps.length === 0) say({ type: "done", advance });
}

const HIDING_STYLE =
  "<style>[data-tj-build]:not([data-tj-shown]),[data-tj-gone]{visibility:hidden!important}</style>";

/** Where the hiding style goes: right after `<head>`, else after the doctype, else first. */
const headStart = (body: string): number => {
  const head = /<head(?:\s[^>]*)?>/i.exec(body);
  if (head !== null) return head.index + head[0].length;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(body);
  return doctype === null ? 0 : doctype[0].length;
};

/**
 * A slide's page as Present or the motion preview shows it, with our script after it. Never what
 * is stored. It composes with other injected scripts, such as `boardPageWithMarks`.
 */
export function slidePageWithMotion(
  body: string,
  options: {
    readonly timeScale?: number;
    readonly atEnd?: boolean;
    /** Runs the slide's interactive pieces and click actions too, for this place. */
    readonly play?: SlidePlayMode;
  } = {},
): string {
  const config: SlideMotionPageConfig = {
    source: SLIDE_MOTION_MESSAGE,
    timeScale: Math.max(0, Math.min(10, options.timeScale ?? 1)),
    atEnd: options.atEnd === true,
    easings: SLIDE_EASINGS,
    defaults: SLIDE_MOTION_DEFAULTS,
    maxBoxes: SLIDE_MAX_BOXES,
  };
  const script = `<script>try{(${slideMotionPage.toString()})(${slideCuesOf.toString()},${slideSectionCuesOf.toString()},${slideBoxOf.toString()},${JSON.stringify(
    config,
  )})}catch(error){for(const element of document.querySelectorAll("[data-tj-build]"))element.setAttribute("data-tj-shown","")}${
    options.play === undefined ? "" : slidePlayScript(options.play, config.timeScale)
  }</script>`;
  const at = headStart(body);
  return `${body.slice(0, at)}${HIDING_STYLE}${body.slice(at)}\n${script}`;
}
