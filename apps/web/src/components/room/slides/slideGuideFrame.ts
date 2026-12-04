type Point = { x: number; y: number };
type Line = { at: number; lo: number; hi: number };

/** What the slide editor's frame lends the guides. */
export interface SlideGuideHost {
  readonly toSlide: (event: { clientX: number; clientY: number }) => Point;
  readonly origin: () => Point;
  readonly scale: () => number;
  readonly color: () => string;
  readonly ink: () => string;
  readonly setCursor: (cursor: string) => void;
  readonly draw: () => void;
  /** Tells the editor the guides changed, to keep with the deck. */
  readonly changed: (guides: { xs: Array<number>; ys: Array<number> }) => void;
  readonly width: number;
  readonly height: number;
  /** How far the frame shows past the slide's edges. */
  readonly margin: number;
}

/**
 * The deck's guides, a grid and the safe margins over the slide in the editor's frame, as a few
 * still boxes, and the lines they give moving and resizing to snap to. A guide dragged off the
 * slide goes. Stringified into the frame, so it uses nothing outside itself and its arguments.
 */
export function slideGuideFrame(host: SlideGuideHost) {
  const SAFE = 128;
  let xs: Array<number> = [];
  let ys: Array<number> = [];
  let shown = false;
  let grid = 0;
  let margins = false;
  let drag: { axis: "x" | "y"; index: number; at: number } | null = null;

  const W = host.width;
  const H = host.height;
  const numbers = (value: unknown, most: number) =>
    Array.isArray(value)
      ? value
          .filter((n): n is number => typeof n === "number" && Number.isFinite(n))
          .map(Math.round)
          .filter((n) => n >= 0 && n <= most)
          .slice(0, 40)
      : [];

  /** The editor's settings: the deck's guides and what this person shows. */
  const message = (said: Readonly<Record<string, unknown>>) => {
    xs = numbers(said.xs, W);
    ys = numbers(said.ys, H);
    shown = said.shown === true;
    grid = typeof said.grid === "number" && [10, 20, 40, 80].includes(said.grid) ? said.grid : 0;
    margins = said.margins === true;
    host.draw();
  };

  /** Lines to snap to: the guides while shown, and the grid while it is on. */
  const lines = (): { xs: Array<Line>; ys: Array<Line> } => {
    const across: Array<Line> = [];
    const down: Array<Line> = [];
    if (shown) {
      for (const x of xs) across.push({ at: x, lo: 0, hi: H });
      for (const y of ys) down.push({ at: y, lo: 0, hi: W });
    }
    if (grid > 0) {
      for (let x = grid; x < W; x += grid) across.push({ at: x, lo: 0, hi: H });
      for (let y = grid; y < H; y += grid) down.push({ at: y, lo: 0, hi: W });
    }
    return { xs: across, ys: down };
  };

  const near = (at: Point): { axis: "x" | "y"; index: number } | null => {
    if (!shown) return null;
    const reach = 4 / host.scale();
    const x = xs.findIndex((value) => Math.abs(value - at.x) <= reach);
    if (x >= 0) return { axis: "x", index: x };
    const y = ys.findIndex((value) => Math.abs(value - at.y) <= reach);
    return y >= 0 ? { axis: "y", index: y } : null;
  };
  const hover = (at: Point): string | null => {
    const found = near(at);
    return found === null ? null : found.axis === "x" ? "col-resize" : "row-resize";
  };

  const down = (event: PointerEvent): boolean => {
    const found = near(host.toSlide(event));
    if (found === null) return false;
    drag = { ...found, at: (found.axis === "x" ? xs : ys)[found.index] ?? 0 };
    host.setCursor(found.axis === "x" ? "col-resize" : "row-resize");
    document.documentElement.setPointerCapture(event.pointerId);
    host.draw();
    return true;
  };
  const move = (event: PointerEvent): boolean => {
    if (drag === null) return false;
    const at = host.toSlide(event);
    drag.at = Math.round(drag.axis === "x" ? at.x : at.y);
    host.draw();
    return true;
  };
  const up = (): boolean => {
    if (drag === null) return false;
    const { axis, index, at } = drag;
    drag = null;
    host.setCursor("default");
    const list = axis === "x" ? xs.slice() : ys.slice();
    // Dragged off the slide, the guide goes.
    if (at < 0 || at > (axis === "x" ? W : H)) list.splice(index, 1);
    else list[index] = at;
    if (axis === "x") xs = [...new Set(list)].sort((a, b) => a - b);
    else ys = [...new Set(list)].sort((a, b) => a - b);
    host.changed({ xs, ys });
    host.draw();
    return true;
  };

  const draw = (layer: (css: string) => HTMLDivElement, px: number) => {
    const o = host.origin();
    const color = host.color();
    if (grid > 0) {
      const lines = layer("");
      const step = grid + "px";
      const tone = "color-mix(in srgb, " + color + " 16%, transparent)";
      lines.style.left = o.x + "px";
      lines.style.top = o.y + "px";
      lines.style.width = W + "px";
      lines.style.height = H + "px";
      lines.style.backgroundImage =
        "linear-gradient(to right," +
        tone +
        " " +
        px +
        "px,transparent " +
        px +
        "px)," +
        "linear-gradient(to bottom," +
        tone +
        " " +
        px +
        "px,transparent " +
        px +
        "px)";
      lines.style.backgroundSize = step + " " + step;
    }
    if (margins) {
      const safe = layer("");
      safe.style.left = o.x + SAFE + "px";
      safe.style.top = o.y + SAFE + "px";
      safe.style.width = W - SAFE * 2 + "px";
      safe.style.height = H - SAFE * 2 + "px";
      safe.style.border = px + "px dashed " + color;
    }
    if (!shown) return;
    const edge = host.margin;
    const guide = (axis: "x" | "y", at: number, live: boolean) => {
      const line = layer("");
      line.style.background = live ? color : "color-mix(in srgb, " + color + " 60%, transparent)";
      if (axis === "x") {
        line.style.left = o.x + at - px / 2 + "px";
        line.style.top = o.y - edge + "px";
        line.style.width = px + "px";
        line.style.height = H + edge * 2 + "px";
      } else {
        line.style.left = o.x - edge + "px";
        line.style.top = o.y + at - px / 2 + "px";
        line.style.width = W + edge * 2 + "px";
        line.style.height = px + "px";
      }
    };
    xs.forEach((x, index) => {
      if (drag?.axis !== "x" || drag.index !== index) guide("x", x, false);
    });
    ys.forEach((y, index) => {
      if (drag?.axis !== "y" || drag.index !== index) guide("y", y, false);
    });
    if (drag !== null) {
      const off = drag.at < 0 || drag.at > (drag.axis === "x" ? W : H);
      if (!off) guide(drag.axis, drag.at, true);
      const label = layer(
        "white-space:nowrap;font-family:system-ui,sans-serif;font-weight:600;line-height:1.5",
      );
      label.textContent = off ? "Remove" : String(drag.at);
      label.style.left = o.x + (drag.axis === "x" ? drag.at + 6 * px : 6 * px) + "px";
      label.style.top = o.y + (drag.axis === "y" ? drag.at + 6 * px : 6 * px) + "px";
      label.style.fontSize = 11 * px + "px";
      label.style.padding = "0 " + 5 * px + "px";
      label.style.borderRadius = 4 * px + "px";
      label.style.background = color;
      label.style.color = host.ink();
    }
  };

  return { message, lines, hover, down, move, up, draw, busy: () => drag !== null };
}
