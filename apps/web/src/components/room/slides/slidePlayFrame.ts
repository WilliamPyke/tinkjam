import type { RoomSlidePlayKit } from "@t3tools/shared/roomSlidePlay";

/** What the slide editor's frame lends the interactive pieces. */
export interface SlidePlayHost {
  readonly section: () => HTMLElement;
  readonly selected: () => ReadonlyArray<Element>;
  readonly items: () => ReadonlyArray<Element>;
  readonly commit: () => void;
  readonly report: () => void;
  readonly draw: () => void;
  readonly color: () => string;
  readonly ink: () => string;
  readonly say: (message: Record<string, unknown>) => void;
}

/**
 * Interactive pieces in the slide editor's frame: marks on what does something while presenting,
 * pieces redrawn from the Design panel, and the ghost for "move it here". Stringified into the
 * frame with `slideEditPage`, so it uses nothing outside itself and its arguments.
 */
export function slidePlayFrame(host: SlidePlayHost, kit: RoomSlidePlayKit) {
  const PIECE_ATTRIBUTES = [
    "data-tj-play",
    "data-tj-label",
    "data-tj-src",
    "data-tj-src-after",
    "data-tj-before",
    "data-tj-after",
    "data-tj-chip",
    "data-tj-chip-after",
    "data-tj-port",
    "data-tj-wire",
    "data-tj-wire-dash",
    "data-tj-next",
    "data-tj-reveal",
    "data-tj-front",
    "data-tj-back",
    "data-tj-at",
    "data-tj-count-from",
    "data-tj-count-to",
    "data-tj-count-ms",
    "data-tj-count-on",
    "data-tj-count-again",
    "data-tj-prefix",
    "data-tj-suffix",
    "data-tj-places",
    "data-tj-tabs",
    "data-tj-open",
    "data-tj-spots",
  ];
  const MARK =
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9l5 12 1.8-5.2L21 14Z"/><path d="M7.2 2.2 8 5.1M5.1 8 2.2 7.2M14 4.1 12 6.2M6.2 12l-2.1 2"/></svg>';
  const isPiece = (el: Element) => {
    const kind = kit.kindOf(el.getAttribute("data-tj-play"));
    return kind !== null && kind !== "drag";
  };
  const interactive = (el: Element) =>
    el.hasAttribute("data-tj-play") ||
    el.hasAttribute("data-tj-do") ||
    el.hasAttribute("data-tj-zone");
  const sole = () => {
    const list = host.selected();
    return list.length === 1 ? (list[0] ?? null) : null;
  };
  let ghost: {
    el: Element;
    x: number;
    y: number;
    drag: { startX: number; startY: number; x: number; y: number } | null;
  } | null = null;
  const ratio = () => {
    const section = host.section();
    const box = section.getBoundingClientRect();
    return section.offsetWidth > 0 ? box.width / section.offsetWidth : 1;
  };
  const ghostBox = () => {
    if (ghost === null) return null;
    const box = ghost.el.getBoundingClientRect();
    const k = ratio();
    return {
      left: box.left + ghost.x * k,
      top: box.top + ghost.y * k,
      width: box.width,
      height: box.height,
    };
  };
  const endGhost = (keep: boolean) => {
    const was = ghost;
    ghost = null;
    if (was !== null) host.say({ type: "ghost", x: was.x, y: was.y, kept: keep });
    host.draw();
  };

  return {
    /** `kindOf`: an interactive piece, else null. */
    kind(el: Element): string | null {
      return isPiece(el) ? "play" : null;
    },
    /** `report`: a selected piece's settings, as its attributes. */
    report(): Record<string, unknown> {
      const one = sole();
      if (one === null || !isPiece(one)) return { play: null };
      const attrs: Record<string, string> = {};
      for (const name of PIECE_ATTRIBUTES) {
        const value = one.getAttribute(name);
        if (value !== null) attrs[name] = value.slice(0, 8000);
      }
      return { play: attrs };
    },
    /** A change from the panel: the piece's attributes and what it draws, or the ghost asked for. */
    message(said: Readonly<Record<string, unknown>>) {
      if (said.type === "play-ghost") {
        const index = typeof said.index === "number" ? said.index : -1;
        const el = host.section().children[index];
        const number = (value: unknown) =>
          typeof value === "number" && Number.isFinite(value)
            ? Math.max(-4000, Math.min(4000, value))
            : 0;
        ghost = el === undefined ? null : { el, x: number(said.x), y: number(said.y), drag: null };
        host.draw();
        return;
      }
      const one = sole();
      if (one === null || !isPiece(one)) return;
      const attrs = said.attrs;
      if (typeof attrs !== "object" || attrs === null || typeof said.html !== "string") return;
      for (const [name, given] of Object.entries(attrs as Record<string, unknown>)) {
        if (!PIECE_ATTRIBUTES.includes(name) || name === "data-tj-play") continue;
        const picture = name === "data-tj-src" || name === "data-tj-src-after";
        const value = picture && given !== null ? kit.picture(given) : given;
        if (value === null) one.removeAttribute(name);
        else if (typeof value === "string") one.setAttribute(name, value);
      }
      // Drawn apart first, so a picture at an address a slide may not load is never asked for.
      const drawn = document.createElement("template");
      drawn.innerHTML = said.html;
      for (const img of Array.from(drawn.content.querySelectorAll("img"))) {
        if (kit.picture(img.getAttribute("src")) === null) img.remove();
      }
      one.replaceChildren(drawn.content);
      host.commit();
      host.report();
    },
    draw(layer: (css: string) => HTMLDivElement, px: number) {
      for (const el of host.items()) {
        if (!interactive(el)) continue;
        const box = el.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        const size = 20 * px;
        const mark = layer(
          "display:grid;place-items:center;border-radius:999px;box-sizing:border-box",
        );
        mark.innerHTML = MARK;
        mark.style.left = box.right - size * 0.6 + "px";
        mark.style.top = box.top - size * 0.4 + "px";
        mark.style.width = size + "px";
        mark.style.height = size + "px";
        mark.style.padding = 4 * px + "px";
        mark.style.background = host.color();
        mark.style.color = host.ink();
        mark.style.boxShadow = "0 0 0 " + 2 * px + "px #fff";
      }
      const at = ghostBox();
      if (at === null) return;
      const box = layer("box-sizing:border-box;border-radius:6px;cursor:grab");
      box.style.left = at.left + "px";
      box.style.top = at.top + "px";
      box.style.width = at.width + "px";
      box.style.height = at.height + "px";
      box.style.border = 2 * px + "px dashed " + host.color();
    },
    /** `pointerdown`, main button: true when it took the ghost. */
    down(event: PointerEvent): boolean {
      if (ghost === null) return false;
      const at = ghostBox();
      if (
        at !== null &&
        event.clientX >= at.left &&
        event.clientX <= at.left + at.width &&
        event.clientY >= at.top &&
        event.clientY <= at.top + at.height
      ) {
        ghost.drag = { startX: event.clientX, startY: event.clientY, x: ghost.x, y: ghost.y };
        return true;
      }
      endGhost(false);
      return false;
    },
    move(event: PointerEvent): boolean {
      const drag = ghost?.drag;
      if (ghost === null || drag === undefined || drag === null) return false;
      const k = ratio() || 1;
      ghost.x = Math.round(drag.x + (event.clientX - drag.startX) / k);
      ghost.y = Math.round(drag.y + (event.clientY - drag.startY) / k);
      host.draw();
      return true;
    },
    up(): boolean {
      if (ghost?.drag === undefined || ghost.drag === null) return false;
      endGhost(true);
      return true;
    },
  };
}
