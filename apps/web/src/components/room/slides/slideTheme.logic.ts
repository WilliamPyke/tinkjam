import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";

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

const knownTheme = (themeId: string | undefined): SlideTheme | undefined =>
  SLIDE_THEMES.find((theme) => theme.id === themeId);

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
 * Finds our theme blocks, our fonts links and where the head ends, in the page's own text. Comments
 * and the text inside scripts, styles and titles are stepped over, so a look-alike there is kept.
 */
const headSpans = (body: string) => {
  const themes: Span[] = [];
  const fonts: Span[] = [];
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
    else if (/^<link\b/i.test(text) && /\sdata-tj-fonts\b/i.test(opening)) fonts.push(span);
  }
  return { themes, fonts, headEnd };
};

const splice = (body: string, edits: readonly (Span & { readonly text: string })[]): string =>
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
  return page.length > ROOM_ARTIFACT_MAX_LENGTH ? { tooLong: true } : page;
};
