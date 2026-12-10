export type SlideShapeKind =
  | "rounded"
  | "triangle"
  | "right-triangle"
  | "diamond"
  | "pentagon"
  | "hexagon"
  | "star"
  | "arrow-right"
  | "arrow-left"
  | "arrow-up"
  | "arrow-down"
  | "arrow-both"
  | "speech"
  | "callout"
  | "chevron"
  | "plus"
  | "cross";

/**
 * Drawn shapes: a box (`data-tj-shape`) holding a fill cut by a percent `clip-path` (any CSS
 * background), an SVG outline only once bordered (a border cannot follow a clip-path), and a text
 * box in percent; a shadow is a `drop-shadow` filter, which the cut would hide on a box shadow.
 * Stringified into the slide editor's frame, so it uses nothing outside itself.
 */
export function slideShapeKit() {
  const ATTR = "data-tj-shape";
  const FILL = "data-tj-fill";
  const OUTLINE = "data-tj-outline";
  const TEXT = "data-tj-text";
  const SHADOW =
    "drop-shadow(0 2px 3px rgba(0,0,0,0.08)) drop-shadow(0 10px 12px rgba(0,0,0,0.16))";
  type Def = {
    readonly name: string;
    readonly points: ReadonlyArray<readonly [number, number]>;
    /** The part text goes in: top, right, bottom and left, in percent of the box. */
    readonly text: readonly [number, number, number, number];
    readonly size: readonly [number, number];
  };
  const round = (value: number) => Math.round(value * 10) / 10;
  /** A five-pointed star stretched to fill its box. */
  const star = (): Array<[number, number]> => {
    const raw: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const turn = ((-90 + i * 36) * Math.PI) / 180;
      const r = i % 2 === 0 ? 1 : 0.382;
      raw.push([r * Math.cos(turn), r * Math.sin(turn)]);
    }
    const xs = raw.map(([x]) => x);
    const ys = raw.map(([, y]) => y);
    const [left, right, top, bottom] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    return raw.map(([x, y]) => [
      round(((x - left) / (right - left)) * 100),
      round(((y - top) / (bottom - top)) * 100),
    ]);
  };
  /** A box from 0 to `bottom` with rounded corners, and a tail from `tail` down to 100. */
  const bubble = (
    bottom: number,
    radius: number,
    tail: ReadonlyArray<readonly [number, number]>,
  ) => {
    const out: Array<[number, number]> = [];
    const corner = (cx: number, cy: number, from: number) => {
      for (let step = 0; step <= 4; step++) {
        const turn = ((from + step * 22.5) * Math.PI) / 180;
        out.push([round(cx + radius * Math.cos(turn)), round(cy + radius * 1.4 * Math.sin(turn))]);
      }
    };
    if (radius === 0) out.push([0, 0], [100, 0], [100, bottom]);
    else {
      corner(radius, radius * 1.4, 180);
      corner(100 - radius, radius * 1.4, 270);
      corner(100 - radius, bottom - radius * 1.4, 0);
    }
    out.push(...tail.map(([x, y]) => [x, y] as [number, number]));
    if (radius === 0) out.push([0, bottom]);
    else corner(radius, bottom - radius * 1.4, 90);
    return out;
  };
  const SHAPES: Readonly<Record<Exclude<SlideShapeKind, "rounded">, Def>> = {
    triangle: {
      name: "Triangle",
      points: [
        [50, 0],
        [100, 100],
        [0, 100],
      ],
      text: [45, 22, 6, 22],
      size: [400, 360],
    },
    "right-triangle": {
      name: "Right triangle",
      points: [
        [0, 0],
        [100, 100],
        [0, 100],
      ],
      text: [45, 45, 6, 6],
      size: [400, 360],
    },
    diamond: {
      name: "Diamond",
      points: [
        [50, 0],
        [100, 50],
        [50, 100],
        [0, 50],
      ],
      text: [25, 25, 25, 25],
      size: [400, 400],
    },
    pentagon: {
      name: "Pentagon",
      points: [
        [50, 0],
        [100, 38],
        [81, 100],
        [19, 100],
        [0, 38],
      ],
      text: [30, 20, 8, 20],
      size: [400, 380],
    },
    hexagon: {
      name: "Hexagon",
      points: [
        [25, 0],
        [75, 0],
        [100, 50],
        [75, 100],
        [25, 100],
        [0, 50],
      ],
      text: [8, 20, 8, 20],
      size: [420, 360],
    },
    star: { name: "Star", points: star(), text: [36, 32, 26, 32], size: [400, 380] },
    "arrow-right": {
      name: "Right arrow",
      points: [
        [0, 25],
        [62, 25],
        [62, 0],
        [100, 50],
        [62, 100],
        [62, 75],
        [0, 75],
      ],
      text: [25, 32, 25, 4],
      size: [480, 280],
    },
    "arrow-left": {
      name: "Left arrow",
      points: [
        [100, 25],
        [38, 25],
        [38, 0],
        [0, 50],
        [38, 100],
        [38, 75],
        [100, 75],
      ],
      text: [25, 4, 25, 32],
      size: [480, 280],
    },
    "arrow-up": {
      name: "Up arrow",
      points: [
        [25, 100],
        [25, 38],
        [0, 38],
        [50, 0],
        [100, 38],
        [75, 38],
        [75, 100],
      ],
      text: [38, 25, 4, 25],
      size: [280, 440],
    },
    "arrow-down": {
      name: "Down arrow",
      points: [
        [25, 0],
        [25, 62],
        [0, 62],
        [50, 100],
        [100, 62],
        [75, 62],
        [75, 0],
      ],
      text: [4, 25, 38, 25],
      size: [280, 440],
    },
    "arrow-both": {
      name: "Double arrow",
      points: [
        [0, 50],
        [24, 0],
        [24, 25],
        [76, 25],
        [76, 0],
        [100, 50],
        [76, 100],
        [76, 75],
        [24, 75],
        [24, 100],
      ],
      text: [25, 22, 25, 22],
      size: [520, 260],
    },
    speech: {
      name: "Speech bubble",
      points: bubble(78, 10, [
        [40, 78],
        [16, 100],
        [22, 78],
      ]),
      text: [6, 8, 28, 8],
      size: [480, 340],
    },
    callout: {
      name: "Callout",
      points: bubble(78, 0, [
        [58, 78],
        [50, 100],
        [42, 78],
      ]),
      text: [6, 6, 28, 6],
      size: [480, 340],
    },
    chevron: {
      name: "Chevron",
      points: [
        [0, 0],
        [72, 0],
        [100, 50],
        [72, 100],
        [0, 100],
        [28, 50],
      ],
      text: [12, 30, 12, 30],
      size: [440, 280],
    },
    plus: {
      name: "Plus",
      points: [
        [35, 0],
        [65, 0],
        [65, 35],
        [100, 35],
        [100, 65],
        [65, 65],
        [65, 100],
        [35, 100],
        [35, 65],
        [0, 65],
        [0, 35],
        [35, 35],
      ],
      text: [35, 6, 35, 6],
      size: [360, 360],
    },
    cross: {
      name: "Cross",
      points: [
        [0, 15],
        [15, 0],
        [50, 35],
        [85, 0],
        [100, 15],
        [65, 50],
        [100, 85],
        [85, 100],
        [50, 65],
        [15, 100],
        [0, 85],
        [35, 50],
      ],
      text: [35, 35, 35, 35],
      size: [360, 360],
    },
  };
  /** Box shapes carry only their name; drawn ones also their fill layer. */
  const NAMES: Readonly<Record<string, string>> = {
    rectangle: "Rectangle",
    ellipse: "Ellipse",
    rounded: "Rounded rectangle",
    ...Object.fromEntries(Object.entries(SHAPES).map(([kind, def]) => [kind, def.name])),
  };
  const defOf = (kind: string | null): Def | null =>
    kind !== null && Object.hasOwn(SHAPES, kind) ? SHAPES[kind as keyof typeof SHAPES] : null;

  /** The shape's polygon as a `clip-path`. */
  const clipOf = (kind: string) => {
    const def = defOf(kind);
    return def === null
      ? ""
      : "polygon(" + def.points.map(([x, y]) => x + "% " + y + "%").join(",") + ")";
  };
  /** The shape's polygon in a 100 by 100 box, and the part its text goes in, for the board. */
  const polygonOf = (kind: string) => defOf(kind)?.points ?? null;
  const textInsetOf = (kind: string) => defOf(kind)?.text ?? null;
  /** The shape's polygon as SVG points, in a 100 by 100 box. */
  const pointsOf = (kind: string) =>
    defOf(kind)
      ?.points.map(([x, y]) => x + "," + y)
      .join(" ") ?? "";

  /** A new shape, with inline styles only; the frame puts it in the middle. */
  const html = (kind: SlideShapeKind, themed: boolean): string => {
    const fill = themed ? "var(--tj-note-3)" : "#bfdfff";
    if (kind === "rounded") {
      return `<div ${ATTR}="rounded" style="position:absolute;left:0px;top:0px;width:480px;height:320px;margin:0;border-radius:80px;background:${fill}"></div>`;
    }
    const def = SHAPES[kind];
    return `<div ${ATTR}="${kind}" style="position:absolute;left:0px;top:0px;width:${def.size[0]}px;height:${def.size[1]}px;margin:0"><div ${FILL}="" style="position:absolute;left:0px;top:0px;width:100%;height:100%;clip-path:${clipOf(kind)};background:${fill}"></div></div>`;
  };

  const nameOf = (el: Element): string | null => {
    const kind = el.getAttribute(ATTR);
    return kind !== null && Object.hasOwn(NAMES, kind) ? (NAMES[kind] ?? null) : null;
  };
  /** What carries a drawn shape's fill, or null for anything else. */
  const paintOf = (el: Element): HTMLElement | null => (isDrawn(el) ? fillOf(el) : null);
  /** Whether `el` is a drawn shape: its kind known and its fill layer there. */
  const isDrawn = (el: Element) => defOf(el.getAttribute(ATTR)) !== null && fillOf(el) !== null;
  const fillOf = (el: Element): HTMLElement | null => {
    const found = el.querySelector(":scope > [" + FILL + "]");
    return found instanceof HTMLElement ? found : null;
  };
  const outlineOf = (el: Element): SVGPolygonElement | null => {
    const found = el.querySelector(":scope > svg[" + OUTLINE + "] > polygon");
    return found instanceof SVGPolygonElement ? found : null;
  };
  /** The drawn shape's text box; made, empty, when `make` and it has none; else null. */
  const textBox = (el: Element, make: boolean): HTMLElement | null => {
    if (!isDrawn(el)) return null;
    const found = el.querySelector(":scope > [" + TEXT + "]");
    if (found instanceof HTMLElement) return found;
    const def = defOf(el.getAttribute(ATTR));
    if (!make || def === null) return null;
    const [t, r, b, l] = def.text;
    const box = document.createElement("div");
    box.setAttribute(TEXT, "");
    box.style.cssText =
      "position:absolute;left:" +
      l +
      "%;top:" +
      t +
      "%;right:" +
      r +
      "%;bottom:" +
      b +
      "%;display:flex;flex-direction:column;justify-content:center;text-align:center";
    el.appendChild(box);
    return box;
  };
  /** Takes away a text box left with no words. */
  const tidy = (el: Element) => {
    const box = el.querySelector(":scope > [" + TEXT + "]");
    if (box !== null && (box.textContent ?? "").trim() === "") box.remove();
  };

  /** A drawn shape's border, as the Design panel shows it. */
  const borderOf = (el: Element, hex: (value: string) => string) => {
    const line = outlineOf(el);
    if (line === null) return { color: "", width: 0 };
    const style = getComputedStyle(line);
    return { color: hex(style.stroke), width: Math.round(parseFloat(style.strokeWidth) || 0) };
  };
  const setBorder = (el: Element, width: number, color: string) => {
    let line = outlineOf(el);
    if (width <= 0) {
      line?.parentElement?.remove();
      return;
    }
    if (line === null) {
      const SVG = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(SVG, "svg");
      svg.setAttribute(OUTLINE, "");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute(
        "style",
        "position:absolute;left:0px;top:0px;width:100%;height:100%;overflow:visible;pointer-events:none",
      );
      line = document.createElementNS(SVG, "polygon");
      line.setAttribute("points", pointsOf(el.getAttribute(ATTR) ?? ""));
      line.setAttribute("fill", "none");
      line.setAttribute("vector-effect", "non-scaling-stroke");
      line.setAttribute("stroke-linejoin", "round");
      svg.appendChild(line);
      fillOf(el)?.after(svg);
    }
    line.style.stroke = color;
    line.style.strokeWidth = Math.round(width) + "px";
  };

  /** What the Design panel shows for a drawn shape, in place of a box's own; null for others. */
  const report = (el: Element, hex: (value: string) => string) => {
    const fill = isDrawn(el) ? fillOf(el) : null;
    if (fill === null) return null;
    return {
      fill: hex(getComputedStyle(fill).backgroundColor),
      border: borderOf(el, hex),
      shadow: getComputedStyle(el).filter.includes("drop-shadow"),
      radius: null,
    };
  };
  /**
   * The Design panel's fill, border and shadow on a drawn shape; false for anything else, which
   * the frame styles as a box.
   */
  const restyle = (
    el: Element,
    change: {
      readonly fill?: string | undefined;
      readonly borderWidth?: number | undefined;
      readonly borderColor?: string | undefined;
      readonly shadow?: boolean | undefined;
      readonly gradient?: string | undefined;
    },
    hex: (value: string) => string,
  ): boolean => {
    const fill = isDrawn(el) ? fillOf(el) : null;
    if (fill === null || !(el instanceof HTMLElement)) return false;
    if (typeof change.fill === "string") fill.style.background = change.fill;
    if (typeof change.gradient === "string") {
      fill.style.removeProperty("background");
      fill.style.backgroundImage = change.gradient;
    }
    if (typeof change.borderWidth === "number" || typeof change.borderColor === "string") {
      const now = borderOf(el, hex);
      setBorder(
        el,
        typeof change.borderWidth === "number" ? change.borderWidth : now.width > 0 ? now.width : 4,
        typeof change.borderColor === "string" ? change.borderColor : now.color || "#17141c",
      );
    }
    if (typeof change.shadow === "boolean") {
      if (change.shadow) el.style.filter = SHADOW;
      else el.style.removeProperty("filter");
    }
    return true;
  };

  return {
    ATTR,
    KINDS: ["rounded", ...Object.keys(SHAPES)] as ReadonlyArray<SlideShapeKind>,
    NAMES,
    clipOf,
    pointsOf,
    polygonOf,
    textInsetOf,
    html,
    nameOf,
    isDrawn,
    paintOf,
    textBox,
    tidy,
    report,
    restyle,
  };
}

export type SlideShapeKit = ReturnType<typeof slideShapeKit>;
