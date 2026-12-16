import { roomSlidePlayKit, type RoomSlidePlayKit } from "@t3tools/shared/roomSlidePlay";

import { slideConnectorKit } from "./slideConnector.logic";
import { SLIDE_EASINGS, SLIDE_MOTION_DEFAULTS } from "./slideMotion.logic";
import { SLIDE_PLAY_MESSAGE, SLIDE_PRESENT_SOURCE, type SlidePlayMode } from "./slidePlay.logic";

interface SlidePlayPageConfig {
  readonly source: string;
  readonly present: string;
  readonly mode: SlidePlayMode;
  readonly ms: number;
  /** Multiplies every other duration; 0 plays everything at once. */
  readonly scale: number;
  readonly easing: string;
  /** Present says when the slide is shown; elsewhere it is shown from the start. */
  readonly waitShown: boolean;
}

/**
 * Our script for a slide's interactive pieces and click actions, as text: it reads their
 * `data-tj-*` attributes with `kit`, lets the presenter use them, and says what they show so
 * others can show the same. It never runs what a slide holds; it only reads checked values.
 */
function slidePlayPage(
  kit: RoomSlidePlayKit,
  wires: ReturnType<typeof slideConnectorKit>,
  config: SlidePlayPageConfig,
): void {
  const found = document.querySelector("section");
  if (!(found instanceof HTMLElement)) return;
  const section: HTMLElement = found;
  type Settings = NonNullable<ReturnType<RoomSlidePlayKit["settingsOf"]>>;
  type Trigger = NonNullable<ReturnType<RoomSlidePlayKit["triggerOf"]>>;
  type Action = Trigger["groups"][number][number];
  type Point = { x: number; y: number };
  const END = config.mode === "end";
  const say = (message: Record<string, unknown>) =>
    window.parent.postMessage(Object.assign({ source: config.source }, message), "*");
  const tell = (message: Record<string, unknown>) =>
    window.parent.postMessage(Object.assign({ source: config.present }, message), "*");
  const reduced = () =>
    END || window.matchMedia("(prefers-reduced-motion: reduce)").matches || config.scale === 0;
  const time = (ms: number) => (reduced() ? 0 : Math.round(ms * config.scale));

  const byId = new Map<string, Element>();
  for (const el of Array.from(section.querySelectorAll("[data-tj-id]"))) {
    const id = kit.idOf(el.getAttribute("data-tj-id"));
    if (id !== null && !byId.has(id)) byId.set(id, el);
  }
  const pieces: Array<{ el: HTMLElement; id: string | null; s: Settings }> = [];
  for (const el of Array.from(section.querySelectorAll("[data-tj-play]"))) {
    if (!(el instanceof HTMLElement)) continue;
    const s = kit.settingsOf((name) => el.getAttribute(name));
    if (s !== null) pieces.push({ el, id: kit.idOf(el.getAttribute("data-tj-id")), s });
  }
  const triggers: Array<{ el: Element; id: string | null; t: Trigger }> = [];
  for (const el of Array.from(section.querySelectorAll("[data-tj-do]"))) {
    const t = kit.triggerOf((name) => el.getAttribute(name));
    if (t !== null) triggers.push({ el, id: kit.idOf(el.getAttribute("data-tj-id")), t });
  }
  const zones = Array.from(section.querySelectorAll("[data-tj-zone]"));
  if (pieces.length === 0 && triggers.length === 0) return;

  const pieceOf = (id: string) => pieces.find((piece) => piece.id === id) ?? null;
  const shownLater = new Set<string>();
  for (const { t } of triggers) {
    for (const group of t.groups) {
      for (const action of group) if (action.do === "show") shownLater.add(action.id);
    }
  }
  // What an element looked like before any action touched it, to go back to.
  const resting = new Map<Element, { style: string | null; html: string }>();
  const remember = (el: Element) => {
    if (!resting.has(el)) resting.set(el, { style: el.getAttribute("style"), html: el.innerHTML });
  };
  for (const id of new Set(
    triggers.flatMap(({ t }) =>
      t.groups.flat().flatMap((action) => ("id" in action ? [action.id] : [])),
    ),
  )) {
    const el = byId.get(id);
    if (el !== undefined) remember(el);
  }
  for (const piece of pieces) remember(piece.el);

  if (!END) {
    const style = document.createElement("style");
    style.textContent =
      "[data-tj-veil]{visibility:hidden!important}" +
      "[data-tj-live] [data-tj-grab]{touch-action:none;cursor:grab;user-select:none}" +
      "[data-tj-live] [data-tj-press]{cursor:pointer}" +
      "[data-tj-near]{outline:6px solid var(--tj-accent,#2f5bea);outline-offset:6px}";
    document.head.append(style);
  }

  const state = new Map<string, string>();
  let interactive = true;
  let shown = !config.waitShown;
  // Says on the slide whether pressing its pieces does anything now.
  const live = () => section.toggleAttribute("data-tj-live", interactive && shown);
  let round = 0;
  const running = new Set<Animation>();
  const play = (
    el: Element,
    frames: Array<Keyframe>,
    ms: number,
    fill: FillMode = "none",
    composite: CompositeOperation = "replace",
  ) => {
    const animation = el.animate(frames, {
      duration: time(ms),
      easing: config.easing,
      fill,
      composite,
    });
    running.add(animation);
    const done = () => running.delete(animation);
    animation.addEventListener("finish", done);
    animation.addEventListener("cancel", done);
    return animation;
  };
  const settled = (animations: Array<Animation>) =>
    Promise.all(
      animations.map((one) =>
        one.finished.then(
          () => {},
          () => {},
        ),
      ),
    ).then(() => {});

  const ratio = () => {
    const box = section.getBoundingClientRect();
    return box.width > 0 ? section.offsetWidth / box.width : 1;
  };
  const toSection = (x: number, y: number): Point => {
    const box = section.getBoundingClientRect();
    const k = ratio();
    return { x: (x - box.left) * k, y: (y - box.top) * k };
  };
  const middleOf = (el: Element): Point => {
    const box = el.getBoundingClientRect();
    return toSection(box.left + box.width / 2, box.top + box.height / 2);
  };
  const part = (el: Element, name: string) => el.querySelector('[data-tj-part="' + name + '"]');
  const parts = (el: Element, name: string) =>
    Array.from(el.querySelectorAll('[data-tj-part="' + name + '"]'));
  const setStyle = (el: Element | null, values: Record<string, string>) => {
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
    for (const [name, value] of Object.entries(values)) el.style.setProperty(name, value);
  };

  // Lines between connected tiles, drawn over the slide.
  const SVG = "http://www.w3.org/2000/svg";
  const wireLayer = document.createElementNS(SVG, "svg");
  wireLayer.setAttribute("width", String(section.offsetWidth || 1920));
  wireLayer.setAttribute("height", String(section.offsetHeight || 1080));
  wireLayer.setAttribute("aria-hidden", "true");
  wireLayer.style.cssText =
    "position:absolute;left:0;top:0;overflow:visible;pointer-events:none;z-index:2147483000";
  const pathFor = (from: Settings, a: Point, b: Point, to: Settings["port"] | null) => {
    const points = wires.route("curve", a, b, from.port, to);
    return wires.pathOf("curve", points);
  };
  const wireOf = (s: Settings) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", kit.colourCss(s.wire));
    path.setAttribute("stroke-width", "8");
    path.setAttribute("stroke-linecap", "round");
    const dash = s.dash === "dashed" ? "24 16" : s.dash === "dotted" ? "1 16" : "";
    if (dash !== "") path.setAttribute("stroke-dasharray", dash);
    return path;
  };
  const drawn = new Map<string, SVGPathElement>();
  const portOf = (el: Element) => part(el, "port") ?? part(el, "box") ?? el;

  const renderConnect = (animate: boolean) => {
    const pairs = new Map<string, string>();
    for (const piece of pieces) {
      if (piece.s.kind !== "connect" || piece.id === null) continue;
      const to = state.get(piece.id);
      const target = to === undefined ? null : pieceOf(to);
      if (target !== null && target.s.kind === "connect" && target !== piece) {
        pairs.set(piece.id, to!);
      }
    }
    const on = new Set<string>([...pairs.keys(), ...pairs.values()]);
    for (const piece of pieces) {
      if (piece.s.kind !== "connect") continue;
      const lit = piece.id !== null && on.has(piece.id);
      const was = piece.el.hasAttribute("data-tj-on");
      if (lit) piece.el.setAttribute("data-tj-on", "");
      else piece.el.removeAttribute("data-tj-on");
      const says = part(piece.el, "says");
      if (says !== null && piece.s.after !== "") {
        says.textContent = lit ? piece.s.after : piece.s.before;
      }
      const chip = part(piece.el, "chip");
      if (chip !== null) {
        chip.textContent = lit && piece.s.chipAfter !== "" ? piece.s.chipAfter : piece.s.chip;
        setStyle(chip, {
          background: lit ? "var(--tj-accent)" : "var(--tj-surface)",
          color: lit ? "var(--tj-accent-ink)" : "var(--tj-muted)",
        });
      }
      setStyle(part(piece.el, "port"), {
        background: lit ? kit.colourCss(piece.s.wire) : "var(--tj-paper)",
      });
      if (lit && !was && animate) {
        play(
          part(piece.el, "box") ?? piece.el,
          [{ scale: "1" }, { scale: "1.08" }, { scale: "1" }],
          380,
        );
      }
    }
    for (const [from, path] of drawn) {
      if (!pairs.has(from)) {
        path.remove();
        drawn.delete(from);
      }
    }
    for (const [from, to] of pairs) {
      const a = pieceOf(from);
      const b = pieceOf(to);
      if (a === null || b === null) continue;
      const d = pathFor(a.s, middleOf(portOf(a.el)), middleOf(portOf(b.el)), b.s.port);
      let path = drawn.get(from);
      const fresh = path === undefined || path.dataset.to !== to;
      if (path === undefined) {
        path = wireOf(a.s);
        drawn.set(from, path);
        wireLayer.append(path);
      }
      path.dataset.to = to;
      path.setAttribute("d", d);
      if (fresh && animate && !reduced()) {
        const length = path.getTotalLength();
        if (a.s.dash === "solid") {
          play(
            path,
            [
              { strokeDasharray: length + " " + length, strokeDashoffset: String(length) },
              { strokeDasharray: length + " " + length, strokeDashoffset: "0" },
            ],
            520,
          );
        } else play(path, [{ opacity: 0 }, { opacity: 1 }], 300);
      }
    }
    if (pairs.size > 0 || section.contains(wireLayer)) section.append(wireLayer);
  };

  const flipped = (el: HTMLElement, open: boolean, animate: boolean) => {
    const s = pieces.find((piece) => piece.el === el)?.s;
    if (s === undefined) return [];
    const front = part(el, "front");
    const back = part(el, "back");
    const ms = 600;
    const out: Array<Animation> = [];
    if (s.reveal === "flip") {
      el.style.perspective = "2400px";
      const f = open ? "rotateY(-180deg)" : "rotateY(0deg)";
      const b = open ? "rotateY(0deg)" : "rotateY(180deg)";
      if (animate && front instanceof HTMLElement && back instanceof HTMLElement) {
        out.push(
          play(
            front,
            [{ transform: front.style.transform || "rotateY(0deg)" }, { transform: f }],
            ms,
          ),
        );
        out.push(
          play(
            back,
            [{ transform: back.style.transform || "rotateY(180deg)" }, { transform: b }],
            ms,
          ),
        );
      }
      setStyle(front, { transform: f });
      setStyle(back, { transform: b });
    } else if (s.reveal === "cover") {
      el.style.overflow = "hidden";
      const away = { translate: "0 -100%", opacity: "0" };
      const home = { translate: "0 0", opacity: "1" };
      if (animate && front !== null)
        out.push(play(front, [open ? home : away, open ? away : home], ms));
      setStyle(front, open ? away : home);
    } else {
      const blur = open ? "blur(0px)" : "blur(24px)";
      if (animate && back !== null) {
        out.push(
          play(back, [{ filter: open ? "blur(24px)" : "blur(0px)" }, { filter: blur }], 700),
        );
      }
      setStyle(back, { filter: blur });
    }
    return out;
  };

  const counting = new Map<HTMLElement, number>();
  const countTo = (el: HTMLElement, s: Settings, animate: boolean) => {
    const ms = time(s.ms);
    if (!animate || ms === 0) {
      el.textContent = kit.countText(s, s.to);
      return;
    }
    const mine = (counting.get(el) ?? 0) + 1;
    counting.set(el, mine);
    const start = performance.now();
    const tick = (now: number) => {
      if (counting.get(el) !== mine) return;
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - t) ** 3;
      el.textContent = kit.countText(s, s.from + (s.to - s.from) * eased);
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const redraw = (el: HTMLElement, s: Settings, at: number | null) => {
    const focused = document.activeElement;
    const which =
      focused instanceof Element && el.contains(focused)
        ? parts(el, focused.getAttribute("data-tj-part") ?? "").indexOf(focused)
        : -1;
    const name = focused instanceof Element ? focused.getAttribute("data-tj-part") : null;
    el.innerHTML = kit.inner(s, at);
    if (which >= 0 && name !== null) {
      const again = parts(el, name)[which];
      if (again instanceof HTMLElement) again.focus({ preventScroll: true });
    }
  };

  const index = (value: string | undefined, most: number) => {
    const n = value === undefined ? NaN : Number(value);
    return Number.isInteger(n) && n >= 0 && n <= most ? n : null;
  };
  const pointIn = (value: string | undefined): Point | null => {
    const [x, y, ...rest] = (value ?? "").split(",");
    const nx = Number(x);
    const ny = Number(y);
    return rest.length === 0 &&
      Number.isFinite(nx) &&
      Number.isFinite(ny) &&
      Math.abs(nx) <= 4000 &&
      Math.abs(ny) <= 4000
      ? { x: Math.round(nx), y: Math.round(ny) }
      : null;
  };

  const renderPiece = (piece: (typeof pieces)[number], animate: boolean): Array<Animation> => {
    const value = piece.id === null ? undefined : state.get(piece.id);
    const { el, s } = piece;
    if (s.kind === "reveal") {
      const open = value !== undefined;
      if (open === el.hasAttribute("data-tj-on") && el.hasAttribute("data-tj-ready")) return [];
      el.setAttribute("data-tj-ready", "");
      if (open) el.setAttribute("data-tj-on", "");
      else el.removeAttribute("data-tj-on");
      return flipped(el, open, animate);
    }
    if (s.kind === "compare") {
      const at = index(value, 100) ?? s.at;
      setStyle(part(el, "after"), { "clip-path": "inset(0 0 0 " + at + "%)" });
      setStyle(part(el, "handle"), { left: at + "%" });
      return [];
    }
    if (s.kind === "count") {
      const run = value ?? "";
      if (el.dataset.tjRun === run) return [];
      el.dataset.tjRun = run;
      if (run === "") el.textContent = kit.countText(s, END ? s.to : s.from);
      else countTo(el, s, animate);
      return [];
    }
    if (s.kind === "tabs" || s.kind === "hotspots") {
      const most = s.kind === "tabs" ? s.tabs.length - 1 : s.spots.length - 1;
      const at = index(value, most);
      const key = at === null ? "" : String(at);
      if (el.dataset.tjAt === key) return [];
      el.dataset.tjAt = key;
      redraw(el, s, at);
      const shownPart =
        at === null ? null : (parts(el, s.kind === "tabs" ? "panel" : "note")[at] ?? null);
      return animate && shownPart !== null
        ? [play(shownPart, [{ opacity: 0 }, { opacity: 1 }], 240)]
        : [];
    }
    if (s.kind === "drag") {
      const at = pointIn(value) ?? { x: 0, y: 0 };
      const to = at.x === 0 && at.y === 0 ? "" : at.x + "px " + at.y + "px";
      const out: Array<Animation> = [];
      if (animate && el.style.translate !== to) {
        out.push(
          play(el, [{ translate: el.style.translate || "0 0" }, { translate: to || "0 0" }], 240),
        );
      }
      el.style.translate = to;
      return out;
    }
    return [];
  };

  const BUILD: Record<string, Keyframe> = {
    fade: {},
    rise: { translate: "0 48px" },
    drop: { translate: "0 -48px" },
    left: { translate: "-96px 0" },
    right: { translate: "96px 0" },
    zoom: { scale: "0.85" },
    wipe: { clipPath: "inset(0 100% 0 0)" },
    type: { clipPath: "inset(0 100% 0 0)" },
  };
  const AWAY: Record<string, Keyframe> = {
    fade: {},
    rise: { translate: "0 -48px" },
    drop: { translate: "0 48px" },
    left: { translate: "-96px 0" },
    right: { translate: "96px 0" },
    zoom: { scale: "0.85" },
  };
  const EMPHASIS: Record<string, Array<Keyframe>> = {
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

  /**
   * An element's action state, from its stored form: `v1-rise|m10,0,1,0|f#ffffff|tab12|e2-pulse|p1`
   * (`p` a video playing, or stopped).
   */
  type Acted = {
    visible: { on: boolean; effect: string } | null;
    move: { x: number; y: number; scale: number; rotate: number } | null;
    fill: string | null;
    text: string | null;
    emph: { n: number; effect: string } | null;
    video: boolean | null;
  };
  const actedOf = (value: string | undefined): Acted => {
    const acted: Acted = {
      visible: null,
      move: null,
      fill: null,
      text: null,
      emph: null,
      video: null,
    };
    for (const field of (value ?? "").split("|")) {
      const rest = field.slice(1);
      if (field[0] === "v") {
        const [on, effect = "fade"] = rest.split("-");
        if (on === "0" || on === "1") acted.visible = { on: on === "1", effect };
      } else if (field[0] === "m") {
        const [x, y, scale, rotate] = rest.split(",").map(Number);
        if ([x, y, scale, rotate].every((n) => Number.isFinite(n))) {
          acted.move = {
            x: Math.max(-4000, Math.min(4000, x!)),
            y: Math.max(-4000, Math.min(4000, y!)),
            scale: Math.max(0.1, Math.min(5, scale!)),
            rotate: Math.max(-360, Math.min(360, rotate!)),
          };
        }
      } else if (field[0] === "p") {
        if (rest === "0" || rest === "1") acted.video = rest === "1";
      } else if (field[0] === "f") acted.fill = kit.colour(rest);
      else if (field[0] === "t") acted.text = kit.idOf(rest);
      else if (field[0] === "e") {
        const [n, effect = "pulse"] = rest.split("-");
        const count = Number(n);
        if (Number.isInteger(count) && EMPHASIS[effect] !== undefined)
          acted.emph = { n: count, effect };
      }
    }
    return acted;
  };
  const actedText = (acted: Acted) =>
    [
      acted.visible === null
        ? ""
        : "v" + (acted.visible.on ? "1" : "0") + "-" + acted.visible.effect,
      acted.move === null
        ? ""
        : "m" + [acted.move.x, acted.move.y, acted.move.scale, acted.move.rotate].join(","),
      acted.fill === null ? "" : "f" + acted.fill,
      acted.text === null ? "" : "t" + acted.text,
      acted.emph === null ? "" : "e" + acted.emph.n + "-" + acted.emph.effect,
      acted.video === null ? "" : acted.video ? "p1" : "p0",
    ]
      .filter((field) => field !== "")
      .join("|");

  // A build, exit or emphasis moves the element from where it is, moved or not: its moves are
  // added to the element's own, and only its look (opacity, clip) replaces.
  const effectOn = (el: Element, frames: Array<Keyframe>, fill: FillMode) => {
    const moving = (name: string) => name === "translate" || name === "scale";
    const pick = (keep: (name: string) => boolean) =>
      frames.map((frame) =>
        Object.fromEntries(
          Object.entries(frame).filter(([name]) => name === "offset" || keep(name)),
        ),
      );
    const looks = pick((name) => !moving(name));
    const moves = pick(moving);
    const any = (list: Array<Keyframe>) =>
      list.some((frame) => Object.keys(frame).some((name) => name !== "offset"));
    const out: Array<Animation> = [];
    if (any(looks)) out.push(play(el, looks, config.ms, fill));
    if (any(moves)) {
      const still = { translate: "0px 0px", scale: "1" };
      out.push(
        play(
          el,
          moves.map((frame) => ({ ...still, ...frame })),
          config.ms,
          fill,
          "accumulate",
        ),
      );
    }
    return out;
  };
  const leaving = new Map<Element, Array<Animation>>();
  // A video plays in Present, outside the slide: Present is told to start or stop it, while
  // the slide is shown, and again each time it is shown.
  const tellVideo = (el: Element, play: boolean) => {
    const id = kit.idOf(el.getAttribute("data-tj-id"));
    const video = el.hasAttribute("data-tj-video") || el.querySelector("[data-tj-video]") !== null;
    if (shown && id !== null && video) tell({ type: "video", id, play });
  };
  const lastActed = new Map<string, Acted>();
  const renderActed = (id: string, animate: boolean): Array<Animation> => {
    const el = byId.get(id);
    if (el === undefined) return [];
    const acted = actedOf(state.get("~" + id));
    const before = lastActed.get(id) ?? actedOf(undefined);
    lastActed.set(id, acted);
    const out: Array<Animation> = [];
    const visible = acted.visible?.on ?? !shownLater.has(id);
    const going = leaving.get(el);
    const wasVisible = !el.hasAttribute("data-tj-veil") && going === undefined;
    if (visible !== wasVisible) {
      const effect = acted.visible?.effect ?? "fade";
      if (going !== undefined) {
        leaving.delete(el);
        for (const one of going) one.cancel();
      }
      if (visible) {
        el.removeAttribute("data-tj-veil");
        if (animate) out.push(...effectOn(el, [{ opacity: 0, ...BUILD[effect] }, {}], "backwards"));
      } else if (animate) {
        const away = effectOn(el, [{}, { opacity: 0, ...AWAY[effect] }], "forwards");
        leaving.set(el, away);
        void settled(away).then(() => {
          if (leaving.get(el) !== away) return;
          leaving.delete(el);
          el.setAttribute("data-tj-veil", "");
          for (const one of away) one.cancel();
        });
        out.push(...away);
      } else el.setAttribute("data-tj-veil", "");
    }
    const move = acted.move ?? { x: 0, y: 0, scale: 1, rotate: 0 };
    const was = before.move ?? { x: 0, y: 0, scale: 1, rotate: 0 };
    const placed = (m: typeof move) => ({
      translate: m.x + "px " + m.y + "px",
      scale: String(m.scale),
      rotate: m.rotate + "deg",
    });
    if (JSON.stringify(move) !== JSON.stringify(was) && animate) {
      out.push(play(el, [placed(was), placed(move)], 600));
    }
    const original = resting.get(el);
    if (acted.move === null) {
      for (const name of ["translate", "scale", "rotate"]) {
        if (el instanceof HTMLElement || el instanceof SVGElement) el.style.removeProperty(name);
      }
    } else setStyle(el, placed(move));
    if (acted.fill !== before.fill) {
      if (acted.fill === null && el instanceof HTMLElement) el.style.removeProperty("background");
      else if (acted.fill !== null) {
        const from = getComputedStyle(el).backgroundColor;
        setStyle(el, { background: kit.colourCss(acted.fill) });
        if (animate) {
          out.push(
            play(
              el,
              [
                { backgroundColor: from },
                { backgroundColor: getComputedStyle(el).backgroundColor },
              ],
              config.ms,
            ),
          );
        }
      }
    }
    if (acted.text !== before.text && original !== undefined) {
      const source = acted.text === null ? null : byId.get(acted.text);
      const words =
        source === null || source === undefined
          ? null
          : kit.text(source.getAttribute("data-tj-text"), 160);
      if (words === null) el.innerHTML = original.html;
      else el.textContent = words;
    }
    if (acted.video !== null && acted.video !== before.video) tellVideo(el, acted.video);
    if (acted.emph !== null && acted.emph.n !== before.emph?.n && animate) {
      out.push(...effectOn(el, EMPHASIS[acted.emph.effect] ?? [], "none"));
    }
    return out;
  };

  const actedIds = () =>
    new Set([
      ...shownLater,
      ...Array.from(state.keys()).flatMap((key) => (key.startsWith("~") ? [key.slice(1)] : [])),
      ...lastActed.keys(),
    ]);
  const render = (animate: boolean) => {
    const out: Array<Animation> = [];
    for (const piece of pieces) out.push(...renderPiece(piece, animate));
    renderConnect(animate);
    for (const id of actedIds()) out.push(...renderActed(id, animate));
    return out;
  };
  // What this page said its pieces show lately: Present telling one back is not news.
  const reported: Array<Map<string, string>> = [];
  const report = () => {
    if (END) return;
    reported.push(new Map(state));
    if (reported.length > 16) reported.shift();
    say({ type: "state", state: Array.from(state) });
  };
  const put = (key: string, value: string | null) => {
    if (value === null) state.delete(key);
    else if (kit.STATE_KEY.test(key) && kit.STATE_VALUE.test(value)) state.set(key, value);
  };

  // Runs one trigger's actions: each group after the one before has finished.
  const runAction = (action: Action, from: Element): Promise<void> => {
    if (action.do === "next") {
      tell({ type: "next" });
      return Promise.resolve();
    }
    if (action.do === "slide") {
      tell({ type: "slide", number: action.number });
      return Promise.resolve();
    }
    if (action.do === "link") {
      const href = kit.link(from.getAttribute("data-tj-href"));
      if (href !== null) tell({ type: "link", href });
      return Promise.resolve();
    }
    if (!byId.has(action.id)) return Promise.resolve();
    const acted = actedOf(state.get("~" + action.id));
    if (action.do === "show" || action.do === "hide") {
      acted.visible = { on: action.do === "show", effect: action.effect };
    } else if (action.do === "move") {
      acted.move = { x: action.x, y: action.y, scale: action.scale, rotate: action.rotate };
    } else if (action.do === "fill") acted.fill = action.colour;
    else if (action.do === "text") acted.text = kit.idOf(from.getAttribute("data-tj-id"));
    else if (action.do === "play" || action.do === "pause") acted.video = action.do === "play";
    else if (action.do === "emph") {
      acted.emph = { n: ((acted.emph?.n ?? 0) + 1) % 10, effect: action.effect };
    }
    const text = actedText(acted);
    put("~" + action.id, text === "" ? null : text);
    return settled(renderActed(action.id, true));
  };
  const run = async (entry: (typeof triggers)[number]) => {
    const mine = round;
    for (const group of entry.t.groups) {
      const away = (action: Action) =>
        action.do === "next" || action.do === "slide" || action.do === "link";
      const local = group.filter((action) => !away(action));
      const moves = group.filter(away);
      await Promise.all(local.map((action) => runAction(action, entry.el)));
      report();
      if (mine !== round) return;
      for (const action of moves)
        if (interactive && config.mode === "present") await runAction(action, entry.el);
    }
    if (entry.id === null) return;
    for (const next of triggers) {
      const on = next.t.on;
      if (typeof on === "object" && on.after === entry.id && mine === round) void run(next);
    }
  };

  // A count runs once a presentation, the first time it is shown; one set to count again runs
  // each time its slide appears (`again`).
  const startCounts = (again: boolean) => {
    for (const piece of pieces) {
      if (piece.s.kind !== "count" || piece.s.onClick || piece.id === null) continue;
      const had = state.get(piece.id);
      if (had !== undefined && !(again && piece.s.again)) continue;
      if (piece.el.closest("[data-tj-build]:not([data-tj-shown])") !== null) {
        if (had !== undefined) put(piece.id, null);
      } else put(piece.id, had === undefined ? "1" : String((Number(had) % 9) + 1));
      renderPiece(piece, true);
      report();
    }
  };
  const appear = () => {
    for (const entry of triggers) if (entry.t.on === "appear") void run(entry);
    startCounts(true);
  };
  // A count that waits for its build to play starts once it is shown.
  const watched = pieces.filter(
    (piece) => piece.s.kind === "count" && piece.el.closest("[data-tj-build]") !== null,
  );
  if (watched.length > 0 && !END) {
    new MutationObserver(() => {
      if (shown) startCounts(false);
    }).observe(section, { attributes: true, subtree: true, attributeFilter: ["data-tj-shown"] });
  }

  const reset = () => {
    round += 1;
    leaving.clear();
    for (const animation of Array.from(running)) animation.cancel();
    running.clear();
    counting.clear();
    state.clear();
    for (const el of Array.from(section.querySelectorAll("[data-tj-near]")))
      el.removeAttribute("data-tj-near");
    render(false);
  };

  if (END) {
    for (const piece of pieces)
      if (piece.s.kind === "reveal" && piece.id !== null) put(piece.id, "1");
    const tiles = pieces.filter((piece) => piece.s.kind === "connect" && piece.id !== null);
    if (tiles.length === 2) put(tiles[0]!.id!, tiles[1]!.id!);
    render(false);
    return;
  }

  for (const piece of pieces) {
    const { el, s } = piece;
    if (s.kind === "reveal" || (s.kind === "count" && s.onClick))
      el.setAttribute("data-tj-press", "");
    if (s.kind === "compare" || s.kind === "drag") el.setAttribute("data-tj-grab", "");
    if (s.kind === "connect") part(el, "port")?.setAttribute("data-tj-grab", "");
  }
  for (const entry of triggers) {
    if (entry.t.on === "click") entry.el.setAttribute("data-tj-press", "");
    if (entry.t.on === "hover") {
      entry.el.addEventListener("pointerenter", () => {
        if (interactive && shown) void run(entry);
      });
    }
  }
  render(false);
  live();

  // Pointer gestures: drawing a line from a port, a compare handle, a piece dragged.
  type Gesture =
    | {
        kind: "wire";
        from: (typeof pieces)[number];
        path: SVGPathElement;
        near: (typeof pieces)[number] | null;
      }
    | { kind: "compare"; piece: (typeof pieces)[number] }
    | { kind: "drag"; piece: (typeof pieces)[number]; start: Point; at: Point };
  let gesture: Gesture | null = null;
  // The click that ends a drag on a piece is the piece's, not a click to move on.
  let swallow = false;
  // A finger is wider than a dot drawn small: each handle answers anywhere in a box of `REACH`
  // screen pixels around its middle, however small the slide is shown, and is drawn no bigger.
  const REACH = 44;
  const nearest = (handles: Array<Element | null>, x: number, y: number): Element | null => {
    let best: Element | null = null;
    let bestDistance = Infinity;
    for (const handle of handles) {
      if (handle === null) continue;
      const box = handle.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      const dx = Math.abs(x - (box.left + box.width / 2));
      const dy = Math.abs(y - (box.top + box.height / 2));
      if (dx > Math.max(box.width, REACH) / 2 || dy > Math.max(box.height, REACH) / 2) continue;
      if (Math.hypot(dx, dy) < bestDistance) {
        best = handle;
        bestDistance = Math.hypot(dx, dy);
      }
    }
    return best;
  };
  const grabHandles = () =>
    pieces.flatMap(({ el, s }) =>
      s.kind === "connect"
        ? [part(el, "port")]
        : s.kind === "compare"
          ? [part(el, "handle"), el]
          : s.kind === "drag"
            ? [el]
            : [],
    );
  const pressHandles = () => [
    ...pieces.flatMap(({ el, s }) =>
      s.kind === "reveal" || (s.kind === "count" && s.onClick)
        ? [el]
        : s.kind === "tabs"
          ? parts(el, "tab")
          : s.kind === "hotspots"
            ? parts(el, "dot")
            : [],
    ),
    ...triggers.flatMap((entry) => (entry.t.on === "click" ? [entry.el] : [])),
  ];
  const nearTile = (from: (typeof pieces)[number], at: Point) => {
    let best: (typeof pieces)[number] | null = null;
    let bestDistance = Infinity;
    for (const piece of pieces) {
      if (piece.s.kind !== "connect" || piece === from || piece.id === null) continue;
      const port = middleOf(portOf(piece.el));
      const box = (part(piece.el, "box") ?? piece.el).getBoundingClientRect();
      const a = toSection(box.left, box.top);
      const b = toSection(box.right, box.bottom);
      const inside = at.x >= a.x && at.x <= b.x && at.y >= a.y && at.y <= b.y;
      const distance = Math.hypot(at.x - port.x, at.y - port.y);
      if ((inside || distance < 110) && distance < bestDistance) {
        best = piece;
        bestDistance = distance;
      }
    }
    return best;
  };
  const compareAt = (piece: (typeof pieces)[number], clientX: number) => {
    const box = piece.el.getBoundingClientRect();
    const at = box.width > 0 ? ((clientX - box.left) / box.width) * 100 : 50;
    if (piece.id !== null) put(piece.id, String(Math.round(Math.max(0, Math.min(100, at)))));
    renderPiece(piece, false);
    report();
  };

  section.addEventListener(
    "pointerdown",
    (event) => {
      swallow = false;
      if (!interactive || !shown || event.button !== 0 || gesture !== null) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target === null) return;
      const holder =
        target.closest("[data-tj-grab]") ?? nearest(grabHandles(), event.clientX, event.clientY);
      if (holder === null) return;
      const piece = pieces.find((one) => one.el === holder || one.el.contains(holder));
      if (piece === undefined) return;
      if (piece.s.kind === "connect" && piece.id !== null) {
        if (state.has(piece.id)) {
          put(piece.id, null);
          render(true);
          report();
        }
        const path = wireOf(piece.s);
        section.append(wireLayer);
        wireLayer.append(path);
        gesture = { kind: "wire", from: piece, path, near: null };
      } else if (piece.s.kind === "compare") {
        gesture = { kind: "compare", piece };
        compareAt(piece, event.clientX);
      } else if (piece.s.kind === "drag") {
        const at = pointIn(piece.id === null ? undefined : state.get(piece.id)) ?? { x: 0, y: 0 };
        gesture = { kind: "drag", piece, start: toSection(event.clientX, event.clientY), at };
      } else return;
      event.preventDefault();
      try {
        holder.setPointerCapture(event.pointerId);
      } catch {}
    },
    true,
  );
  window.addEventListener("pointermove", (event) => {
    const now = gesture;
    if (now === null) return;
    if (now.kind === "wire") {
      const at = toSection(event.clientX, event.clientY);
      const near = nearTile(now.from, at);
      if (near !== now.near) {
        if (now.near !== null) portOf(now.near.el).removeAttribute("data-tj-near");
        if (near !== null) portOf(near.el).setAttribute("data-tj-near", "");
        now.near = near;
      }
      const end = near === null ? at : middleOf(portOf(near.el));
      now.path.setAttribute(
        "d",
        pathFor(now.from.s, middleOf(portOf(now.from.el)), end, near?.s.port ?? null),
      );
    } else if (now.kind === "compare") compareAt(now.piece, event.clientX);
    else {
      const at = toSection(event.clientX, event.clientY);
      const x = Math.round(now.at.x + at.x - now.start.x);
      const y = Math.round(now.at.y + at.y - now.start.y);
      if (now.piece.id !== null) put(now.piece.id, x + "," + y);
      renderPiece(now.piece, false);
      report();
    }
  });
  const ended = (event: PointerEvent) => {
    const now = gesture;
    if (now === null) return;
    gesture = null;
    swallow = true;
    if (now.kind === "wire") {
      now.path.remove();
      for (const el of Array.from(section.querySelectorAll("[data-tj-near]")))
        el.removeAttribute("data-tj-near");
      const near =
        event.type === "pointerup"
          ? nearTile(now.from, toSection(event.clientX, event.clientY))
          : null;
      if (
        near !== null &&
        now.from.id !== null &&
        near.id !== null &&
        state.get(near.id) !== now.from.id
      ) {
        put(now.from.id, near.id);
        const mine = round;
        settled(render(true)).then(() => {
          if (mine === round && now.from.s.next && interactive && config.mode === "present")
            tell({ type: "next" });
        });
        report();
      } else render(false);
    } else if (now.kind === "drag" && zones.length > 0 && now.piece.id !== null) {
      const middle = middleOf(now.piece.el);
      const zone = zones.find((one) => {
        const box = one.getBoundingClientRect();
        const a = toSection(box.left, box.top);
        const b = toSection(box.right, box.bottom);
        return middle.x >= a.x && middle.x <= b.x && middle.y >= a.y && middle.y <= b.y;
      });
      if (zone !== undefined) {
        const at = pointIn(state.get(now.piece.id)) ?? { x: 0, y: 0 };
        const to = middleOf(zone);
        put(
          now.piece.id,
          Math.round(at.x + to.x - middle.x) + "," + Math.round(at.y + to.y - middle.y),
        );
        renderPiece(now.piece, true);
        report();
      }
    }
  };
  window.addEventListener("pointerup", ended);
  window.addEventListener("pointercancel", ended);

  // A click on something interactive does it, and is never taken as a click to move on, for
  // anyone: someone following is only told the presenter has it.
  document.addEventListener("click", (event) => {
    const dragged = swallow;
    swallow = false;
    if (dragged) {
      event.preventDefault();
      return;
    }
    const clicked = event.target instanceof Element ? event.target : null;
    if (clicked === null || !section.contains(clicked)) return;
    const target =
      clicked.closest('[data-tj-press],[data-tj-part="tab"],[data-tj-part="dot"]') === null
        ? (nearest(pressHandles(), event.clientX, event.clientY) ?? clicked)
        : clicked;
    const piece = pieces.find((one) => one.el.contains(target));
    const entry = triggers.find((one) => one.t.on === "click" && one.el.contains(target));
    if (piece === undefined && entry === undefined) return;
    event.preventDefault();
    if (!shown) return;
    if (!interactive) {
      tell({ type: "held" });
      return;
    }
    let handled = false;
    if (piece !== undefined && piece.id !== null) {
      const id = piece.id;
      const s = piece.s;
      if (s.kind === "reveal") {
        put(id, state.has(id) ? null : "1");
        handled = true;
      } else if (s.kind === "tabs") {
        const tab = target.closest('[data-tj-part="tab"]');
        const at = tab === null ? -1 : parts(piece.el, "tab").indexOf(tab);
        if (at >= 0) {
          put(id, String(at));
          handled = true;
        }
      } else if (s.kind === "hotspots") {
        const dot = target.closest('[data-tj-part="dot"]');
        const at = dot === null ? -1 : parts(piece.el, "dot").indexOf(dot);
        if (at >= 0) {
          put(id, state.get(id) === String(at) ? null : String(at));
          handled = true;
        } else if (target.closest('[data-tj-part="note"]') !== null) {
          put(id, null);
          handled = true;
        }
      } else if (s.kind === "count" && s.onClick) {
        put(id, String(((Number(state.get(id)) || 0) % 9) + 1));
        handled = true;
      } else if (s.kind === "compare" || s.kind === "drag" || s.kind === "connect") {
        handled = true;
      }
      if (handled) {
        renderPiece(piece, true);
        report();
      }
    }
    if (entry !== undefined) void run(entry);
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const said = data as Readonly<Record<string, unknown>>;
    if (said.source !== config.source) return;
    if (said.type === "shown") {
      const on = said.on === true;
      if (on === shown) return;
      shown = on;
      live();
      // Within a presentation a slide left keeps its pieces as they were, to come back to.
      if (!on) return;
      for (const [id, acted] of lastActed) {
        const el = byId.get(id);
        if (el !== undefined && acted.video !== null) tellVideo(el, acted.video);
      }
      appear();
    } else if (said.type === "state") {
      if (typeof said.interactive === "boolean") interactive = said.interactive;
      live();
      const pairs = said.state === null ? [] : kit.stateOf(said.state);
      if (pairs === null) return;
      const next = new Map(pairs);
      const sameAs = (one: Map<string, string>) =>
        next.size === one.size && pairs.every(([key, value]) => one.get(key) === value);
      if (sameAs(state)) return;
      // Pieces used here show what was done here; what Present tells back of it is older.
      if (interactive && reported.some(sameAs)) return;
      if (next.size === 0) {
        reset();
        return;
      }
      state.clear();
      for (const [key, value] of pairs) state.set(key, value);
      render(shown);
    } else if (said.type === "run") {
      const id = kit.idOf(said.id);
      const entry = triggers.find((one) => one.id === id);
      if (entry !== undefined) void run(entry);
    } else if (said.type === "reset") reset();
  });
  if (shown) appear();
}

/**
 * Our interactive script, as an expression the motion script's page runs beside its own, for
 * Present (`present`), the editor's preview (`preview`) or a download (`end`, the most telling
 * state, nothing to press).
 */
export function slidePlayScript(mode: SlidePlayMode, timeScale: number): string {
  const config: SlidePlayPageConfig = {
    source: SLIDE_PLAY_MESSAGE,
    present: SLIDE_PRESENT_SOURCE,
    mode,
    ms: SLIDE_MOTION_DEFAULTS.ms,
    scale: Math.max(0, Math.min(10, timeScale)),
    easing: SLIDE_EASINGS[SLIDE_MOTION_DEFAULTS.ease],
    waitShown: mode === "present",
  };
  return `try{(${slidePlayPage.toString()})((${roomSlidePlayKit.toString()})(),(${slideConnectorKit.toString()})(),${JSON.stringify(config)})}catch(error){}`;
}
