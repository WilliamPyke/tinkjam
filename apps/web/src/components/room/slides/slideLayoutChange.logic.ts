import { SLIDE_LAYOUTS } from "./slideLayouts";

type PartKind = "heading" | "text" | "list" | "picture" | "group" | "shape";

const LAYOUT_BLOCK = "style[data-tj-layout]";
const INLINE = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "a",
  "br",
  "span",
  "s",
  "small",
  "sub",
  "sup",
  "code",
  "mark",
]);

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const serialize = (doc: Document) => `<!doctype html>\n${doc.documentElement.outerHTML}`;
const sectionOf = (doc: Document): HTMLElement | null =>
  doc.body.querySelector(":scope > section") ?? doc.querySelector("section");

let layoutNames: ReadonlySet<string> | null = null;
/** Every part name the layouts use, to tell a layout's own shapes from ones a person added. */
const namesInLayouts = () => {
  layoutNames ??= new Set(
    SLIDE_LAYOUTS.flatMap((layout) =>
      [...layout.make(undefined).matchAll(/data-tj-name="([^"]+)"/g)].map((match) => match[1]!),
    ),
  );
  return layoutNames;
};

const kindOf = (el: Element): PartKind => {
  if (el.matches("img, svg, video, picture, .tj-p") || el.querySelector(":scope > img")) {
    return "picture";
  }
  if ((el.textContent ?? "").trim() === "") return "shape";
  if (/^h[1-6]$/.test(el.localName)) return "heading";
  if (el.matches("ul, ol")) return "list";
  const children = [...el.children];
  if (children.length === 1 && children[0]!.matches("ul, ol")) return "list";
  return children.every((child) => INLINE.has(child.localName)) ? "text" : "group";
};

const fits = (slot: PartKind, words: PartKind) =>
  slot === words ||
  ((slot === "text" || slot === "list") && (words === "text" || words === "list"));

/** Whether the slide was made from a layout, so another layout can be put on it. */
export const slideHasLayout = (body: string): boolean =>
  body.includes("data-tj-layout") && parse(body).head.querySelector(LAYOUT_BLOCK) !== null;

/** A paragraph slot given a list becomes a block that can hold one. */
const holding = (slot: Element, words: PartKind): Element => {
  if (words !== "list" || slot.localName !== "p") return slot;
  const block = slot.ownerDocument.createElement("div");
  for (const name of slot.getAttributeNames()) block.setAttribute(name, slot.getAttribute(name)!);
  slot.replaceWith(block);
  return block;
};

/**
 * The slide in another layout (`layoutPage`, a new slide from it): each part of the layout takes
 * the words of the part with its name, or else the next layout part of its kind. The person's own
 * additions, and words with no place, stay as they were; so do the head and the section's marks.
 */
export const slideWithLayout = (body: string, layoutPage: string): string | null => {
  const doc = parse(body);
  const next = parse(layoutPage);
  const block = doc.head.querySelector(LAYOUT_BLOCK);
  const nextBlock = next.head.querySelector(LAYOUT_BLOCK);
  const section = sectionOf(doc);
  const nextSection = sectionOf(next);
  if (block === null || nextBlock === null || section === null || nextSection === null) return null;

  const known = namesInLayouts();
  const partOf = (el: Element) => ({
    el,
    name: el.getAttribute("data-tj-name") ?? "",
    kind: kindOf(el),
    role: el.classList.contains("tj-k") ? "label" : el.classList.contains("tj-n") ? "number" : "",
  });
  const old = [...section.children].map((el) => ({ ...partOf(el), used: false }));
  const slots = [...nextSection.children].map(partOf).filter((slot) => slot.kind !== "shape");
  const takes = (slot: (typeof slots)[number], from: (typeof old)[number]) =>
    !from.used && slot.role === from.role && fits(slot.kind, from.kind);
  const fill = (slot: (typeof slots)[number], from: (typeof old)[number]) => {
    from.used = true;
    if (slot.kind !== "picture") {
      holding(slot.el, from.kind).innerHTML = from.el.innerHTML;
      return;
    }
    if (from.el.matches(".tj-p") && from.el.querySelector("img") === null) return;
    const picture = next.importNode(from.el, true) as HTMLElement;
    const place = (slot.el as HTMLElement).style;
    picture.style.setProperty("position", "absolute");
    for (const property of ["left", "top", "width", "height"]) {
      const value = place.getPropertyValue(property);
      if (value === "") picture.style.removeProperty(property);
      else picture.style.setProperty(property, value);
    }
    slot.el.replaceWith(picture);
  };
  const open = slots.filter((slot) => {
    const same = old.find((each) => each.name === slot.name && takes(slot, each));
    if (same !== undefined) fill(slot, same);
    return same === undefined;
  });
  for (const slot of open) {
    const like =
      old.find((each) => known.has(each.name) && each.kind === slot.kind && takes(slot, each)) ??
      old.find((each) => known.has(each.name) && takes(slot, each));
    if (like !== undefined) fill(slot, like);
  }

  const kept = old.filter(
    (each) =>
      !each.used &&
      !(known.has(each.name) && each.kind === "shape") &&
      !(known.has(each.name) && each.kind === "picture" && each.el.matches(".tj-p")),
  );
  section.replaceChildren(
    ...[...nextSection.childNodes].map((node) => doc.importNode(node, true)),
    ...kept.flatMap((each) => [doc.createTextNode("\n"), each.el]),
    doc.createTextNode("\n"),
  );

  const nextRules = (nextBlock.textContent ?? "").split("\n");
  const extra = (block.textContent ?? "")
    .split("\n")
    .filter((rule) => rule.trim() !== "" && !nextRules.includes(rule));
  block.textContent = [...nextRules, ...extra].join("\n");
  return serialize(doc);
};
