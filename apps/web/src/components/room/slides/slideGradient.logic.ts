import { slideContrast } from "./slideTheme.logic";

/** A colour stop: a `#rrggbb` colour or a theme colour (`var(--tj-…)`), at 0 to 100 percent. */
export interface SlideGradientStop {
  readonly color: string;
  readonly at: number;
}

/** A gradient fill: two or three stops, along `angle` (linear) or out from the middle (radial). */
export interface SlideGradient {
  readonly kind: "linear" | "radial";
  readonly angle: number;
  readonly stops: ReadonlyArray<SlideGradientStop>;
}

/** A picture behind a slide: filling it or fitted inside it, darkened by `dim` percent. */
export interface SlideBackdropImage {
  readonly src: string;
  readonly fit: "cover" | "contain";
  readonly dim: number;
}

/** A slide's own background: a colour or a gradient, with a picture over it or not. */
export interface SlideBackdrop {
  /** `#rrggbb`, a theme colour, or empty for the theme's. */
  readonly color: string;
  readonly gradient: SlideGradient | null;
  readonly image: SlideBackdropImage | null;
}

/**
 * Gradient fills and slide backgrounds as CSS, written as longhands (a shorthand with `var()` in
 * it loses its parts) and read back from what the browser keeps of them. Stringified into the
 * slide editor's frame, so it uses nothing outside itself.
 */
export function slideGradientKit() {
  const DIM_MOST = 90;
  const THEME = /^var\(--tj-[a-z0-9-]{1,24}\)$/;
  const HEX = /^#[0-9a-f]{6}$/;
  const isPaint = (value: unknown): value is string =>
    typeof value === "string" && (HEX.test(value) || THEME.test(value));

  /** Splits at the commas that are not inside brackets. */
  const split = (text: string): Array<string> => {
    const out: Array<string> = [];
    let depth = 0;
    let start = 0;
    for (let at = 0; at < text.length; at++) {
      const char = text[at];
      if (char === "(") depth += 1;
      else if (char === ")") depth -= 1;
      else if (char === "," && depth === 0) {
        out.push(text.slice(start, at).trim());
        start = at + 1;
      }
      if (depth < 0) return [];
    }
    out.push(text.slice(start).trim());
    return out;
  };
  const hexOf = (value: string): string | null => {
    const text = value.trim().toLowerCase();
    if (HEX.test(text) || THEME.test(text)) return text;
    const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
    if (short !== null)
      return (
        "#" +
        short
          .slice(1)
          .map((digit) => digit + digit)
          .join("")
      );
    const rgb =
      /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*(1|1\.0+|100%))?\s*\)$/.exec(
        text,
      );
    if (rgb === null) return null;
    const parts = rgb.slice(1, 4).map(Number);
    if (parts.some((part) => part > 255)) return null;
    return "#" + parts.map((part) => part.toString(16).padStart(2, "0")).join("");
  };
  const round = (value: number) => Math.round(value * 10) / 10;

  /** A gradient checked: two or three stops in order, each a colour the panel offers. */
  const checked = (value: SlideGradient): SlideGradient | null => {
    if (value.kind !== "linear" && value.kind !== "radial") return null;
    if (!Number.isFinite(value.angle) || value.stops.length < 2 || value.stops.length > 3) {
      return null;
    }
    const stops = value.stops.map((stop) => ({
      color: stop.color,
      at: Math.max(0, Math.min(100, round(stop.at))),
    }));
    if (!stops.every((stop) => isPaint(stop.color) && Number.isFinite(stop.at))) return null;
    stops.sort((a, b) => a.at - b.at);
    return { kind: value.kind, angle: ((Math.round(value.angle) % 360) + 360) % 360, stops };
  };

  /** A gradient from untrusted data, checked; null for anything else. */
  const from = (value: unknown): SlideGradient | null => {
    if (typeof value !== "object" || value === null) return null;
    const { kind, angle, stops } = { ...value } as Record<string, unknown>;
    if (!Array.isArray(stops) || stops.length > 3 || typeof angle !== "number") return null;
    const read = stops.map((stop: unknown) => {
      const { color, at }: Record<string, unknown> =
        typeof stop === "object" && stop !== null ? { ...stop } : {};
      return {
        color: typeof color === "string" ? color : "",
        at: typeof at === "number" ? at : NaN,
      };
    });
    return checked({ kind: kind === "radial" ? "radial" : "linear", angle, stops: read });
  };

  const css = (value: SlideGradient): string => {
    const stops = value.stops.map((stop) => stop.color + " " + stop.at + "%").join(",");
    return value.kind === "radial"
      ? "radial-gradient(circle," + stops + ")"
      : "linear-gradient(" + value.angle + "deg," + stops + ")";
  };

  /** A gradient as `css` writes it, or as the browser gives it back; null for anything else. */
  const parse = (text: string | null | undefined): SlideGradient | null => {
    if (typeof text !== "string" || text.length > 600) return null;
    const match = /^\s*(linear|radial)-gradient\((.*)\)\s*$/i.exec(text);
    if (match === null) return null;
    const kind = match[1]?.toLowerCase() === "radial" ? "radial" : "linear";
    const parts = split(match[2] ?? "");
    let angle = 180;
    const first = parts[0] ?? "";
    if (kind === "linear") {
      const degrees = /^(-?[\d.]+)deg$/.exec(first);
      const toward = /^to (top|right|bottom|left)$/.exec(first);
      if (degrees !== null) {
        angle = parseFloat(degrees[1] ?? "180");
        parts.shift();
      } else if (toward !== null) {
        angle = { top: 0, right: 90, bottom: 180, left: 270 }[toward[1] as "top"] ?? 180;
        parts.shift();
      }
    } else if (/^(circle|ellipse)\b/.test(first)) parts.shift();
    const stops: Array<SlideGradientStop> = [];
    parts.forEach((part, index) => {
      const at = /\s(-?[\d.]+)%$/.exec(part);
      const color = hexOf(at === null ? part : part.slice(0, at.index));
      if (color === null) return;
      const place =
        at === null ? (parts.length > 1 ? (index / (parts.length - 1)) * 100 : 0) : Number(at[1]);
      stops.push({ color, at: place });
    });
    if (stops.length !== parts.length) return null;
    return checked({ kind, angle, stops });
  };

  const dimLayer = (dim: number) => {
    const alpha = Math.round(dim) / 100;
    return "linear-gradient(rgba(0,0,0," + alpha + "),rgba(0,0,0," + alpha + "))";
  };
  const DIM =
    /^linear-gradient\(\s*rgba\(\s*0,\s*0,\s*0,\s*([\d.]+)\s*\)\s*,\s*rgba\(\s*0,\s*0,\s*0,\s*\1\s*\)\s*\)$/;
  const URL_LAYER = /^url\(\s*(["']?)(https:\/\/[^"')\s]{1,2040})\1\s*\)$/;

  /** Puts a backdrop on a slide's section, in place of any it had. */
  const writeBackdrop = (style: CSSStyleDeclaration, backdrop: SlideBackdrop) => {
    for (const name of ["background", "background-image", "background-size"]) {
      style.removeProperty(name);
    }
    for (const name of ["background-position", "background-repeat"]) style.removeProperty(name);
    if (isPaint(backdrop.color)) style.backgroundColor = backdrop.color;
    const layers: Array<string> = [];
    const sizes: Array<string> = [];
    const image = backdrop.image;
    if (image !== null && URL_LAYER.test('url("' + image.src + '")')) {
      const dim = Math.max(0, Math.min(DIM_MOST, Math.round(image.dim)));
      if (dim > 0) {
        layers.push(dimLayer(dim));
        sizes.push("auto");
      }
      layers.push('url("' + image.src + '")');
      sizes.push(image.fit === "contain" ? "contain" : "cover");
    }
    const gradient = backdrop.gradient === null ? null : checked(backdrop.gradient);
    if (gradient !== null) {
      layers.push(css(gradient));
      sizes.push("auto");
    }
    if (layers.length === 0) return;
    style.backgroundImage = layers.join(",");
    if (image !== null) {
      style.backgroundSize = sizes.join(",");
      style.backgroundPosition = "center";
      style.backgroundRepeat = "no-repeat";
    }
  };

  /** A section's backdrop, from its own style. */
  const readBackdrop = (style: CSSStyleDeclaration, color: string): SlideBackdrop => {
    const layers = split(style.backgroundImage === "none" ? "" : style.backgroundImage).filter(
      (layer) => layer !== "",
    );
    const sizes = split(style.backgroundSize);
    let image: SlideBackdropImage | null = null;
    let gradient: SlideGradient | null = null;
    layers.forEach((layer, index) => {
      const url = URL_LAYER.exec(layer);
      if (url !== null && image === null) {
        const before = index > 0 ? DIM.exec(layers[index - 1] ?? "") : null;
        image = {
          src: url[2] ?? "",
          fit: (sizes[index] ?? sizes[0] ?? "") === "contain" ? "contain" : "cover",
          dim: before === null ? 0 : Math.round(parseFloat(before[1] ?? "0") * 100),
        };
        return;
      }
      if (index === layers.length - 1) gradient = parse(layer);
    });
    return { color, gradient, image };
  };

  /** A backdrop from untrusted data, checked. */
  const backdropFrom = (value: unknown): SlideBackdrop | null => {
    if (typeof value !== "object" || value === null) return null;
    const { color, gradient, image } = { ...value } as Record<string, unknown>;
    const picture: Record<string, unknown> =
      typeof image === "object" && image !== null ? { ...image } : {};
    const src = picture.src;
    return {
      color: isPaint(color) ? color : "",
      gradient: from(gradient),
      image:
        typeof src === "string" && URL_LAYER.test('url("' + src + '")')
          ? {
              src,
              fit: picture.fit === "contain" ? "contain" : "cover",
              dim:
                typeof picture.dim === "number" && Number.isFinite(picture.dim)
                  ? Math.max(0, Math.min(DIM_MOST, Math.round(picture.dim)))
                  : 0,
            }
          : null,
    };
  };

  return {
    DIM_MOST,
    isPaint,
    css,
    parse,
    checked,
    from,
    writeBackdrop,
    readBackdrop,
    backdropFrom,
  };
}

export type SlideGradientKit = ReturnType<typeof slideGradientKit>;

const COLOUR = /^#[0-9a-f]{6}$/;
// Made to go together: the theme's text reads on both.
const PARTNERS: Readonly<Record<string, string>> = {
  "var(--tj-paper)": "var(--tj-surface)",
  "var(--tj-surface)": "var(--tj-paper)",
};

const lightness = (hex: string) => slideContrast(hex, "#000000");
/** Whether text on `hex` would be dark. */
const isLight = (hex: string) => lightness(hex) > slideContrast(hex, "#ffffff");

const mixed = (hex: string, towards: number, amount: number) =>
  `#${[1, 3, 5]
    .map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16);
      return Math.round(channel + (towards - channel) * amount)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;

/** `hex` further from the text on it: lighter when light, darker when dark, else a little the other way. */
const shadeOf = (hex: string) => {
  const away = mixed(hex, isLight(hex) ? 255 : 0, 0.3);
  return slideContrast(away, hex) >= 1.05 ? away : mixed(hex, isLight(hex) ? 0 : 255, 0.08);
};

/**
 * The gradient a solid fill becomes: its colour first, then a neighbour further from the text on
 * it. A theme colour goes to another theme colour (Background and Surface to each other, any other
 * to the nearest one lighter when it is light, darker when dark), so the gradient follows the
 * theme; a colour of the person's own, or one with no near neighbour, goes to a shade of itself.
 */
export function slideGradientFromSolid(
  kind: SlideGradient["kind"],
  solid: string,
  themed: ReadonlyArray<{ readonly value: string; readonly hex: string }>,
  angle: number,
): SlideGradient {
  const hex = solid.toLowerCase() || themed[0]?.hex || "#bfdfff";
  const own = themed.find((paint) => paint.hex === hex);
  const others = themed.filter((paint) => COLOUR.test(paint.hex) && paint.hex !== hex);
  const light = COLOUR.test(hex) && isLight(hex);
  // Only further from the text on the colour, so that text reads on both ends.
  const near = others
    .filter((paint) => lightness(paint.hex) > lightness(hex) === light)
    .map((paint) => ({ paint, apart: slideContrast(paint.hex, hex) }))
    .filter(({ apart }) => apart >= 1.1)
    .toSorted((a, b) => a.apart - b.apart)[0]?.paint;
  const end =
    own === undefined || !COLOUR.test(hex)
      ? shadeOf(COLOUR.test(hex) ? hex : "#bfdfff")
      : ((others.find((paint) => paint.value === PARTNERS[own.value]) ?? near)?.value ??
        shadeOf(hex));
  return {
    kind,
    angle,
    stops: [
      { color: own?.value ?? hex, at: 0 },
      { color: end, at: 100 },
    ],
  };
}
