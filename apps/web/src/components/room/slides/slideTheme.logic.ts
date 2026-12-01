import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";

type ThemeVariable =
  | "--tj-bg"
  | "--tj-paper"
  | "--tj-ink"
  | "--tj-muted"
  | "--tj-accent"
  | "--tj-accent-ink"
  | "--tj-surface"
  | "--tj-line"
  | "--tj-heading"
  | "--tj-body"
  | "--tj-heading-weight"
  | "--tj-tracking"
  | "--tj-radius"
  | "--tj-note-1"
  | "--tj-note-2"
  | "--tj-note-3"
  | "--tj-note-4"
  | "--tj-note-ink";

export interface SlideTheme {
  readonly id: string;
  readonly name: string;
  /** Google Fonts `css2` family specs, such as `Outfit:wght@400..700`. */
  readonly fonts: readonly string[];
  readonly variables: Readonly<Record<ThemeVariable, string>>;
}

const SANS = "Arial,sans-serif";
const SERIF = "Georgia,serif";
const BOARD_PAINTS = {
  "--tj-note-1": "#ffe58a",
  "--tj-note-2": "#bfebc9",
  "--tj-note-3": "#bfdfff",
  "--tj-note-4": "#ffc9e0",
  "--tj-note-ink": "#1f1d1a",
} as const;

export const SLIDE_THEMES: readonly SlideTheme[] = [
  {
    id: "clean",
    name: "Clean",
    fonts: ["Outfit:wght@400..700", "Instrument Sans:wght@400..700"],
    variables: {
      "--tj-bg": "#ffffff",
      "--tj-paper": "#ffffff",
      "--tj-ink": "#17141c",
      "--tj-muted": "#57525e",
      "--tj-accent": "#2f5bea",
      "--tj-accent-ink": "#ffffff",
      "--tj-surface": "#f4f3f0",
      "--tj-line": "#e6e3de",
      "--tj-heading": `"Outfit",${SANS}`,
      "--tj-body": `"Instrument Sans",${SANS}`,
      "--tj-heading-weight": "600",
      "--tj-tracking": "-0.025em",
      "--tj-radius": "24px",
      ...BOARD_PAINTS,
    },
  },
  {
    id: "paper",
    name: "Board paper",
    fonts: ["Outfit:wght@400..700", "Instrument Sans:wght@400..700"],
    variables: {
      "--tj-bg": "#f7f5ef",
      "--tj-paper": "radial-gradient(circle,#cdc6b5 2.5px,transparent 3px) 0 0/40px 40px,#f7f5ef",
      "--tj-ink": "#1f1d1a",
      "--tj-muted": "#5c574e",
      "--tj-accent": "#2f5bea",
      "--tj-accent-ink": "#ffffff",
      "--tj-surface": "#ffffff",
      "--tj-line": "#e1dccf",
      "--tj-heading": `"Outfit",${SANS}`,
      "--tj-body": `"Instrument Sans",${SANS}`,
      "--tj-heading-weight": "600",
      "--tj-tracking": "-0.025em",
      "--tj-radius": "20px",
      ...BOARD_PAINTS,
    },
  },
  {
    id: "night",
    name: "Night",
    fonts: ["Outfit:wght@400..700", "Instrument Sans:wght@400..700"],
    variables: {
      "--tj-bg": "#121016",
      "--tj-paper": "#121016",
      "--tj-ink": "#f6f3ee",
      "--tj-muted": "#b4aebb",
      "--tj-accent": "#7d9cff",
      "--tj-accent-ink": "#0d0b12",
      "--tj-surface": "#1e1b24",
      "--tj-line": "#2f2b36",
      "--tj-heading": `"Outfit",${SANS}`,
      "--tj-body": `"Instrument Sans",${SANS}`,
      "--tj-heading-weight": "600",
      "--tj-tracking": "-0.025em",
      "--tj-radius": "24px",
      "--tj-note-1": "#f3d677",
      "--tj-note-2": "#a9dfb6",
      "--tj-note-3": "#a9cdf5",
      "--tj-note-4": "#f4b7d0",
      "--tj-note-ink": "#1f1d1a",
    },
  },
  {
    id: "cobalt",
    name: "Cobalt",
    fonts: ["Outfit:wght@400..700", "Instrument Sans:wght@400..700"],
    variables: {
      "--tj-bg": "#2349d6",
      "--tj-paper": "#2349d6",
      "--tj-ink": "#ffffff",
      "--tj-muted": "#d9e2ff",
      "--tj-accent": "#ffd84d",
      "--tj-accent-ink": "#1a1830",
      "--tj-surface": "#1b3cba",
      "--tj-line": "#4a6be2",
      "--tj-heading": `"Outfit",${SANS}`,
      "--tj-body": `"Instrument Sans",${SANS}`,
      "--tj-heading-weight": "600",
      "--tj-tracking": "-0.025em",
      "--tj-radius": "24px",
      ...BOARD_PAINTS,
    },
  },
  {
    id: "editorial",
    name: "Editorial",
    fonts: ["Fraunces:wght@400..700", "Newsreader:wght@400..600"],
    variables: {
      "--tj-bg": "#f5f0e8",
      "--tj-paper": "#f5f0e8",
      "--tj-ink": "#1c1917",
      "--tj-muted": "#57514a",
      "--tj-accent": "#b42318",
      "--tj-accent-ink": "#ffffff",
      "--tj-surface": "#ebe3d6",
      "--tj-line": "#d8cebd",
      "--tj-heading": `"Fraunces",${SERIF}`,
      "--tj-body": `"Newsreader",${SERIF}`,
      "--tj-heading-weight": "500",
      "--tj-tracking": "-0.02em",
      "--tj-radius": "6px",
      "--tj-note-1": "#f6dc8c",
      "--tj-note-2": "#cfe3c3",
      "--tj-note-3": "#cbdcec",
      "--tj-note-4": "#f2cbc4",
      "--tj-note-ink": "#1c1917",
    },
  },
  {
    id: "pastel",
    name: "Pastel",
    fonts: ["Bricolage Grotesque:wght@400..700", "DM Sans:wght@400..700"],
    variables: {
      "--tj-bg": "#fbf8ff",
      "--tj-paper": "#fbf8ff",
      "--tj-ink": "#241b3a",
      "--tj-muted": "#5d5472",
      "--tj-accent": "#6d4aff",
      "--tj-accent-ink": "#ffffff",
      "--tj-surface": "#f0e9ff",
      "--tj-line": "#e2d9f5",
      "--tj-heading": `"Bricolage Grotesque",${SANS}`,
      "--tj-body": `"DM Sans",${SANS}`,
      "--tj-heading-weight": "650",
      "--tj-tracking": "-0.03em",
      "--tj-radius": "36px",
      "--tj-note-1": "#ffe3a3",
      "--tj-note-2": "#c6efd6",
      "--tj-note-3": "#cfe2ff",
      "--tj-note-4": "#ffd3e6",
      "--tj-note-ink": "#241b3a",
    },
  },
  {
    id: "mono",
    name: "Mono",
    fonts: ["Space Grotesk:wght@400..700", "JetBrains Mono:wght@400..700"],
    variables: {
      "--tj-bg": "#f4f4f1",
      "--tj-paper": "#f4f4f1",
      "--tj-ink": "#0b0b0b",
      "--tj-muted": "#4a4a47",
      "--tj-accent": "#e5480f",
      "--tj-accent-ink": "#0b0b0b",
      "--tj-surface": "#e7e7e2",
      "--tj-line": "#0b0b0b",
      "--tj-heading": `"Space Grotesk",${SANS}`,
      "--tj-body": `"JetBrains Mono",ui-monospace,monospace`,
      "--tj-heading-weight": "600",
      "--tj-tracking": "-0.035em",
      "--tj-radius": "0px",
      "--tj-note-1": "#ffd84d",
      "--tj-note-2": "#d3f0c2",
      "--tj-note-3": "#cddfff",
      "--tj-note-4": "#ffcfbf",
      "--tj-note-ink": "#0b0b0b",
    },
  },
  {
    id: "sand",
    name: "Sand",
    fonts: ["Instrument Serif:ital@0;1", "Inter:wght@400..700"],
    variables: {
      "--tj-bg": "#efe6d6",
      "--tj-paper": "#efe6d6",
      "--tj-ink": "#2a2017",
      "--tj-muted": "#5e5244",
      "--tj-accent": "#b4441b",
      "--tj-accent-ink": "#ffffff",
      "--tj-surface": "#e5d8c2",
      "--tj-line": "#d5c6ad",
      "--tj-heading": `"Instrument Serif",${SERIF}`,
      "--tj-body": `"Inter",${SANS}`,
      "--tj-heading-weight": "400",
      "--tj-tracking": "-0.01em",
      "--tj-radius": "16px",
      "--tj-note-1": "#f7d98b",
      "--tj-note-2": "#cfe0bd",
      "--tj-note-3": "#c9dbe6",
      "--tj-note-4": "#f3c6b4",
      "--tj-note-ink": "#2a2017",
    },
  },
  {
    id: "forest",
    name: "Forest",
    fonts: ["Manrope:wght@400..800"],
    variables: {
      "--tj-bg": "#10261f",
      "--tj-paper": "#10261f",
      "--tj-ink": "#eef3ea",
      "--tj-muted": "#a9bcb1",
      "--tj-accent": "#c6f16d",
      "--tj-accent-ink": "#10261f",
      "--tj-surface": "#183429",
      "--tj-line": "#28483b",
      "--tj-heading": `"Manrope",${SANS}`,
      "--tj-body": `"Manrope",${SANS}`,
      "--tj-heading-weight": "700",
      "--tj-tracking": "-0.035em",
      "--tj-radius": "20px",
      "--tj-note-1": "#f1df86",
      "--tj-note-2": "#c6f16d",
      "--tj-note-3": "#b9dcd0",
      "--tj-note-4": "#f3c3b0",
      "--tj-note-ink": "#10261f",
    },
  },
];

const DEFAULT_THEME = SLIDE_THEMES[0]!;

interface SlideFont {
  readonly family: string;
  /** Google Fonts `css2` family spec. */
  readonly spec: string;
  readonly fallback: string;
  /** The heading weight and letter spacing that suit it. */
  readonly weight: string;
  readonly tracking: string;
}

const MONO = "ui-monospace,monospace";
const font = (
  family: string,
  axes: string,
  fallback: string,
  weight = "600",
  tracking = "-0.025em",
) => ({ family, spec: `${family}:${axes}`, fallback, weight, tracking }) satisfies SlideFont;

/** The fonts a custom theme can use: a short list that covers plain, friendly, serious and technical. */
export const SLIDE_FONTS: readonly SlideFont[] = [
  font("Inter", "wght@400..700", SANS),
  font("Instrument Sans", "wght@400..700", SANS),
  font("DM Sans", "wght@400..700", SANS),
  font("Manrope", "wght@400..800", SANS, "700", "-0.035em"),
  font("Outfit", "wght@400..700", SANS),
  font("Work Sans", "wght@400..700", SANS),
  font("IBM Plex Sans", "wght@400;600;700", SANS, "600", "-0.015em"),
  font("Space Grotesk", "wght@400..700", SANS, "600", "-0.035em"),
  font("Bricolage Grotesque", "wght@400..700", SANS, "650", "-0.03em"),
  font("Fraunces", "wght@400..700", SERIF, "500", "-0.02em"),
  font("Newsreader", "wght@400..600", SERIF, "500", "-0.02em"),
  font("Instrument Serif", "ital@0;1", SERIF, "400", "-0.01em"),
  font("Playfair Display", "wght@400..700", SERIF, "600", "-0.015em"),
  font("Lora", "wght@400..700", SERIF, "600", "-0.015em"),
  font("JetBrains Mono", "wght@400..700", MONO, "600", "-0.035em"),
];

const fontOf = (family: string | undefined) => SLIDE_FONTS.find((each) => each.family === family);

/** What a person picks when customising a theme; the rest of the theme is worked out from these. */
export interface SlideCustomTheme {
  /** The built-in theme it started from, for its shapes, notes and "Reset". */
  readonly base: string;
  readonly background: string;
  readonly text: string;
  readonly accent: string;
  readonly surface: string;
  readonly heading: string;
  readonly body: string;
}

const CUSTOM = "custom";
const HEX = /^#[0-9a-f]{6}$/;

const rgbOf = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** `a` moved `amount` (0 to 1) of the way towards `b`. */
const mixed = (a: string, b: string, amount: number) => {
  const from = rgbOf(a);
  const to = rgbOf(b);
  return hexOf(from.map((channel, index) => channel + (to[index]! - channel) * amount));
};

const luminance = (hex: string) => {
  const [r, g, b] = rgbOf(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

/** The WCAG contrast ratio of two `#rrggbb` colours, from 1 to 21. */
export const slideContrast = (a: string, b: string): number => {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
};

/** Text that reads on `background`: the theme's own text or background colour, else black or white. */
const inkOn = (background: string, choices: readonly string[]) => {
  const best = (colors: readonly string[]) =>
    colors.reduce((a, b) => (slideContrast(b, background) > slideContrast(a, background) ? b : a));
  const own = best(choices);
  return slideContrast(own, background) >= 4.5 ? own : best(["#ffffff", "#000000"]);
};

/** Muted text: as far towards the background as it can go and still read on both backgrounds. */
const mutedOf = (text: string, background: string, surface: string) => {
  for (const amount of [0.34, 0.28, 0.22, 0.16, 0.1, 0.05]) {
    const muted = mixed(text, background, amount);
    if (slideContrast(muted, background) >= 4.6 && slideContrast(muted, surface) >= 4.6)
      return muted;
  }
  return text;
};

const cleanHex = (value: string) => {
  const hex = value.trim().toLowerCase();
  const long = /^#[0-9a-f]{3}$/.test(hex) ? `#${hex.slice(1).replace(/./g, "$&$&")}` : hex;
  return HEX.test(long) ? long : null;
};

/** The id a custom theme is stored and passed around by. */
export const slideCustomThemeId = (custom: SlideCustomTheme): string => {
  const base = SLIDE_THEMES.find((theme) => theme.id === custom.base) ?? DEFAULT_THEME;
  const start = slideCustomStart(base.id);
  if (
    start !== null &&
    (["background", "text", "accent", "surface", "heading", "body"] as const).every(
      (field) => start[field] === custom[field],
    )
  ) {
    return base.id;
  }
  return [
    CUSTOM,
    base.id,
    custom.background,
    custom.text,
    custom.accent,
    custom.surface,
    custom.heading,
    custom.body,
  ].join(":");
};

/** The choices behind a custom theme's id; null for a built-in theme or anything unreadable. */
export const slideCustomTheme = (themeId: string | undefined): SlideCustomTheme | null => {
  const parts = themeId?.split(":");
  if (parts?.length !== 8 || parts[0] !== CUSTOM) return null;
  const [, base, ...rest] = parts;
  const colors = rest.slice(0, 4).map((each) => cleanHex(each!));
  const [heading, body] = rest.slice(4);
  if (
    !SLIDE_THEMES.some((theme) => theme.id === base) ||
    colors.some((color) => color === null) ||
    fontOf(heading) === undefined ||
    fontOf(body) === undefined
  ) {
    return null;
  }
  const [background, text, accent, surface] = colors as string[];
  return {
    base: base!,
    background: background!,
    text: text!,
    accent: accent!,
    surface: surface!,
    heading: heading!,
    body: body!,
  };
};

const familyOf = (stack: string) => /^"([^"]+)"/.exec(stack)?.[1];

/** Where customising starts from: the theme's own choices. */
export const slideCustomStart = (themeId: string | undefined): SlideCustomTheme | null => {
  const custom = slideCustomTheme(themeId);
  if (custom !== null) return custom;
  const theme = SLIDE_THEMES.find((each) => each.id === themeId);
  if (theme === undefined) return null;
  const v = theme.variables;
  return {
    base: theme.id,
    background: v["--tj-bg"],
    text: v["--tj-ink"],
    accent: v["--tj-accent"],
    surface: v["--tj-surface"],
    heading: familyOf(v["--tj-heading"]) ?? "Outfit",
    body: familyOf(v["--tj-body"]) ?? "Instrument Sans",
  };
};

const customTheme = (themeId: string, custom: SlideCustomTheme): SlideTheme => {
  const base = SLIDE_THEMES.find((theme) => theme.id === custom.base) ?? DEFAULT_THEME;
  const v = base.variables;
  const heading = fontOf(custom.heading)!;
  const body = fontOf(custom.body)!;
  const sameHeading = familyOf(v["--tj-heading"]) === heading.family;
  const { background, text, accent, surface } = custom;
  return {
    id: themeId,
    name: "Custom",
    fonts: [...new Set([heading.spec, body.spec])],
    variables: {
      ...v,
      "--tj-bg": background,
      "--tj-paper": background === v["--tj-bg"] ? v["--tj-paper"] : background,
      "--tj-ink": text,
      "--tj-muted": mutedOf(text, background, surface),
      "--tj-accent": accent,
      "--tj-accent-ink": inkOn(accent, [text, background]),
      "--tj-surface": surface,
      "--tj-line": mixed(background, text, 0.14),
      "--tj-heading": `"${heading.family}",${heading.fallback}`,
      "--tj-body": `"${body.family}",${body.fallback}`,
      "--tj-heading-weight": sameHeading ? v["--tj-heading-weight"] : heading.weight,
      "--tj-tracking": sameHeading ? v["--tj-tracking"] : heading.tracking,
    },
  };
};

/** What to tell someone about colours that will be hard to read, in plain words. */
export const slideCustomWarnings = (custom: SlideCustomTheme): string[] => [
  ...(slideContrast(custom.text, custom.background) < 4.5
    ? ["Text will be hard to read on this background."]
    : []),
  ...(slideContrast(custom.text, custom.surface) < 4.5
    ? ["Text will be hard to read on panels."]
    : []),
  ...(slideContrast(custom.accent, custom.background) < 3
    ? ["The accent colour will be hard to see on this background."]
    : []),
];

const knownTheme = (themeId: string | undefined): SlideTheme | undefined => {
  const builtIn = SLIDE_THEMES.find((theme) => theme.id === themeId);
  if (builtIn !== undefined || themeId === undefined) return builtIn;
  const custom = slideCustomTheme(themeId);
  return custom === null ? undefined : customTheme(themeId, custom);
};

/** The theme with this id, built-in or custom, when it is one. */
export const slideThemeFor = knownTheme;

/** The theme with this id, or the default one. */
const slideThemeById = (themeId: string | undefined): SlideTheme =>
  knownTheme(themeId) ?? DEFAULT_THEME;

const fontsLink = (theme: SlideTheme): string =>
  `<link rel="stylesheet" data-tj-fonts href="https://fonts.googleapis.com/css2?${theme.fonts
    .map((font) => `family=${font.replaceAll(" ", "+")}`)
    .join("&")}&display=swap">`;

const themeBlock = (theme: SlideTheme): string =>
  `<style data-tj-theme="${theme.id}">:root{${Object.entries(theme.variables)
    .map(([name, value]) => `${name}:${value}`)
    .join(";")}}</style>`;

/** The fonts link and the theme block a slide's head carries for this theme. */
export const slideThemeHead = (themeId: string | undefined): string => {
  const theme = slideThemeById(themeId);
  return `${fontsLink(theme)}\n${themeBlock(theme)}`;
};

const parse = (body: string): Document => new DOMParser().parseFromString(body, "text/html");

const themeElement = (doc: Document): Element | null => doc.querySelector("style[data-tj-theme]");

/** The id of the slide's theme, when it carries one of ours. */
export const slideThemeOf = (body: string): string | undefined =>
  knownTheme(themeElement(parse(body))?.getAttribute("data-tj-theme") ?? undefined)?.id;

/** A deck's theme: the theme of its first slide that carries one. */
export const slideDeckTheme = (bodies: Iterable<string>): string | undefined => {
  for (const body of bodies) {
    if (!body.includes("data-tj-theme")) continue;
    const themeId = slideThemeOf(body);
    if (themeId !== undefined) return themeId;
  }
  return undefined;
};

const THEME_COLORS = [
  ["Text", "--tj-ink"],
  ["Muted text", "--tj-muted"],
  ["Accent", "--tj-accent"],
  ["Background", "--tj-paper"],
  ["Surface", "--tj-surface"],
  ["Line", "--tj-line"],
  ["Note 1", "--tj-note-1"],
  ["Note 2", "--tj-note-2"],
  ["Note 3", "--tj-note-3"],
  ["Note 4", "--tj-note-4"],
] as const satisfies ReadonlyArray<readonly [string, ThemeVariable]>;

/** A theme's colours for a colour picker: the name, the value to write, and how it looks now. */
export const slideThemeColors = (
  themeId: string,
): ReadonlyArray<{ readonly name: string; readonly value: string; readonly hex: string }> => {
  const theme = knownTheme(themeId);
  if (!theme) return [];
  return THEME_COLORS.map(([name, variable]) => ({
    name,
    value: `var(${variable})`,
    hex: theme.variables[variable].toLowerCase(),
  }));
};

const USES_THEME = "var(--tj-";

/** Whether swapping the theme changes how this slide looks; a hand-made slide keeps its own. */
export const slideThemeApplies = (body: string): boolean => {
  const doc = parse(body);
  const section = doc.body.querySelector("section");
  if (!section) return false;
  const styled = [section, ...section.querySelectorAll("[style]")].some((element) =>
    element.getAttribute("style")?.includes(USES_THEME),
  );
  return (
    styled ||
    [...doc.querySelectorAll("style:not([data-tj-theme])")].some((style) =>
      style.textContent?.includes(USES_THEME),
    )
  );
};

interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * Finds our theme, fonts and furniture blocks and where the head ends, in the page's own text. Comments
 * and the text inside scripts, styles and titles are stepped over, so a look-alike there is kept.
 */
export const headSpans = (body: string) => {
  const themes: Span[] = [];
  const fonts: Span[] = [];
  const furniture: Span[] = [];
  let headEnd = -1;
  const tokens =
    /<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<link\b[^>]*>|<\/head\s*>|<body\b/gi;
  for (const match of body.matchAll(tokens)) {
    const text = match[0];
    const span = { start: match.index, end: match.index + text.length };
    const opening = text.slice(0, text.indexOf(">") + 1);
    if (/^<\/head|^<body/i.test(text)) {
      headEnd = match.index;
      break;
    }
    if (/^<style\b/i.test(text) && /\sdata-tj-theme\b/i.test(opening)) themes.push(span);
    else if (/^<style\b/i.test(text) && /\sdata-tj-furniture\b/i.test(opening)) {
      furniture.push(span);
    } else if (/^<link\b/i.test(text) && /\sdata-tj-fonts\b/i.test(opening)) fonts.push(span);
  }
  return { themes, fonts, furniture, headEnd };
};

export const splice = (
  body: string,
  edits: readonly (Span & { readonly text: string })[],
): string =>
  [...edits]
    .toSorted((a, b) => b.start - a.start)
    .reduce((page, edit) => page.slice(0, edit.start) + edit.text + page.slice(edit.end), body);

/**
 * The slide in another theme: its theme block and fonts link are replaced, or added to the head,
 * and every other character stays as it was.
 */
export const slideWithTheme = (body: string, themeId: string): string | { tooLong: true } => {
  const theme = knownTheme(themeId);
  if (!theme) return body;
  const { themes, fonts, headEnd } = headSpans(body);
  const [theme0, ...extraThemes] = themes;
  const [fonts0, ...extraFonts] = fonts;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(body);
  const at = headEnd >= 0 ? headEnd : (doctype?.[0].length ?? 0);
  const placed = `${fonts0 ? "" : `${fontsLink(theme)}\n`}${themeBlock(theme)}`;
  const page = splice(body, [
    ...[...extraThemes, ...extraFonts].map((span) => ({ ...span, text: "" })),
    ...(fonts0 ? [{ ...fonts0, text: fontsLink(theme) }] : []),
    theme0 ? { ...theme0, text: placed } : { start: at, end: at, text: `${placed}\n` },
  ]);
  const check = parse(page);
  if (
    check.head.querySelectorAll(`style[data-tj-theme="${theme.id}"]`).length !== 1 ||
    check.querySelectorAll("style[data-tj-theme]").length !== 1
  ) {
    return body;
  }
  return page.length > ROOM_SLIDE_MAX_LENGTH ? { tooLong: true } : page;
};
