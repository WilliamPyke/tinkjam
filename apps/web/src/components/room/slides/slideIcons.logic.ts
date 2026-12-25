/** One shape of an icon's drawing, as lucide keeps it: a tag and its attributes. */
export type SlideIconNode = readonly [string, Readonly<Record<string, string>>];

/** An icon the Icon tool offers: its name, words to find it by, and its drawing. */
export type SlideIconData = readonly [
  name: string,
  words: string,
  nodes: ReadonlyArray<SlideIconNode>,
];

const SHAPES = new Set(["path", "circle", "rect", "line", "polyline", "polygon", "ellipse"]);
const GEOMETRY = new Set([
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "width",
  "height",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "fill",
]);
const VALUE = /^[A-Za-z0-9 .,-]{0,2000}$/;
const NAME = /^[a-z0-9-]{1,40}$/;

/** An icon's shapes kept to plain geometry: no other tag, attribute or value gets through. */
export function slideIconShapes(
  nodes: ReadonlyArray<SlideIconNode>,
): Array<readonly [string, Record<string, string>]> {
  return nodes.flatMap(([tag, attributes]) => {
    if (!SHAPES.has(tag)) return [];
    const kept: Record<string, string> = {};
    for (const [name, value] of Object.entries(attributes)) {
      if (!GEOMETRY.has(name) || !VALUE.test(value)) continue;
      if (name === "fill" && value !== "none" && value !== "currentColor") continue;
      kept[name] = value;
    }
    return [[tag, kept] as const];
  });
}

/**
 * A new icon for a slide: inline SVG drawn in `currentColor`, so it takes the slide's text colour
 * until it is given its own, and scales cleanly. The frame places it. Null for a name that is not
 * an icon's.
 */
export function slideIconHtml(name: string, nodes: ReadonlyArray<SlideIconNode>): string | null {
  if (!NAME.test(name)) return null;
  const shapes = slideIconShapes(nodes)
    .map(
      ([tag, attributes]) =>
        `<${tag}${Object.entries(attributes)
          .map(([key, value]) => ` ${key}="${value}"`)
          .join("")}/>`,
    )
    .join("");
  if (shapes === "") return null;
  return `<svg data-tj-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="position:absolute;left:0px;top:0px;width:160px;height:160px;margin:0">${shapes}</svg>`;
}

/**
 * The icons that match what someone typed, best first: each word must start a part of the icon's
 * name or one of its words, or appear in its name. All of them, in order, for nothing typed.
 */
export function slideIconSearch(
  icons: ReadonlyArray<SlideIconData>,
  query: string,
): Array<SlideIconData> {
  const terms = query
    .toLowerCase()
    .split(/[\s,-]+/)
    .filter((term) => term !== "");
  if (terms.length === 0) return [...icons];
  const scored: Array<{ icon: SlideIconData; score: number; at: number }> = [];
  icons.forEach((icon, at) => {
    const [name, words] = icon;
    const parts = name.split("-");
    const keys = words.split(" ");
    let score = 0;
    for (const term of terms) {
      const best = parts.includes(term)
        ? 4
        : parts.some((part) => part.startsWith(term))
          ? 3
          : keys.includes(term)
            ? 2.5
            : name.includes(term)
              ? 2
              : keys.some((key) => key.startsWith(term))
                ? 1
                : 0;
      if (best === 0) return;
      score += best;
    }
    scored.push({ icon, score: score + (name === terms.join("-") ? 10 : 0), at });
  });
  return scored.toSorted((a, b) => b.score - a.score || a.at - b.at).map((one) => one.icon);
}
