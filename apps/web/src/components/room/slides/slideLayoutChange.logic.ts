import { SLIDE_LAYOUTS } from "./slideLayouts";

type PartKind = "heading" | "text" | "list" | "picture" | "group" | "shape";
/** What a layout part is for: its main heading, its main text, or one of several like parts. */
type PartRole = "heading" | "body" | "area" | null;
type AreaSlot = "label" | "number" | "heading" | "initials" | "text";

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
const AREA_NAME = /^(Column|Option|Step|Number|Person|Note) \d+$/;
const SLIDE_RIGHT = 1792;
const SLIDE_BOTTOM = 1040;

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const serialize = (doc: Document) => `<!doctype html>\n${doc.documentElement.outerHTML}`;
const sectionOf = (doc: Document): HTMLElement | null =>
  doc.body.querySelector(":scope > section") ?? doc.querySelector("section");

let layoutNames: ReadonlySet<string> | null = null;
let layoutWords: ReadonlySet<string> | null = null;
/** Every part name the layouts use, to tell a layout's own shapes from ones a person added. */
const namesInLayouts = () => {
  layoutNames ??= new Set(
    SLIDE_LAYOUTS.flatMap((layout) =>
      [...layout.make(undefined).matchAll(/data-tj-name="([^"]+)"/g)].map((match) => match[1]!),
    ),
  );
  return layoutNames;
};
/** The words a layout's plain copy puts in its parts, such as "Title" and "Heading". */
const placeholderWords = () => {
  if (layoutWords !== null) return layoutWords;
  const found = new Set<string>();
  for (const layout of SLIDE_LAYOUTS) {
    const section = sectionOf(parse(layout.make(undefined, "plain")));
    if (section === null) continue;
    const walker = section.ownerDocument.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      if (text !== "") found.add(text);
    }
  }
  layoutWords = found;
  return found;
};
/** Whether `node` holds words someone put there, not only a layout's placeholders. */
const typed = (node: Node): boolean => {
  const words = placeholderWords();
  const fresh = (value: string | null) => {
    const text = (value ?? "").trim();
    return text !== "" && !words.has(text);
  };
  if (node.nodeType === Node.TEXT_NODE) return fresh(node.textContent);
  if (node.ownerDocument === null) return false;
  const walker = node.ownerDocument.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
    if (fresh(text.textContent)) return true;
  }
  return false;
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

const roleOf = (el: Element, name: string): PartRole => {
  if (AREA_NAME.test(name)) return "area";
  if (
    name === "Title" ||
    name === "Statement" ||
    name === "Caption" ||
    name === "Quote" ||
    (name === "Number" && el.localName === "h2")
  ) {
    return "heading";
  }
  return name === "Body" || name === "Subtitle" || name === "Note" ? "body" : null;
};

const fits = (slot: PartKind, words: PartKind) =>
  slot === words ||
  ((slot === "text" || slot === "list") && (words === "text" || words === "list"));

/** Whether the slide was made from a layout, so another layout can be put on it. */
export const slideHasLayout = (body: string): boolean =>
  body.includes("data-tj-layout") && parse(body).head.querySelector(LAYOUT_BLOCK) !== null;

/** A paragraph slot given a list, or several paragraphs, becomes a block that can hold them. */
const holding = (slot: Element, needed = true): Element => {
  if (!needed || slot.localName !== "p") return slot;
  const block = slot.ownerDocument.createElement("div");
  for (const name of slot.getAttributeNames()) block.setAttribute(name, slot.getAttribute(name)!);
  block.append(...slot.childNodes);
  slot.replaceWith(block);
  return block;
};

interface Items {
  readonly items: string[];
  readonly list: boolean;
}

/** The paragraphs or list items in `el` that hold someone's words, as HTML. */
const itemsOf = (el: Element): Items => {
  const items: string[] = [];
  let list = false;
  let run: Node[] = [];
  const flush = () => {
    if (run.some(typed)) {
      const box = el.ownerDocument.createElement("div");
      box.append(...run.map((node) => node.cloneNode(true)));
      const html = box.innerHTML.replace(/^(\s|<br>)+|(\s|<br>)+$/g, "");
      if (html !== "") items.push(html);
    }
    run = [];
  };
  const walk = (node: Element) => {
    for (const child of node.childNodes) {
      if (child instanceof Element && !INLINE.has(child.localName)) {
        flush();
        if (child.matches("ul, ol")) list = true;
        walk(child);
        flush();
      } else run.push(child);
    }
  };
  walk(el);
  flush();
  return { items, list };
};

const slotOfChild = (child: Element): AreaSlot | null => {
  if ((child.textContent ?? "").trim() === "") return null;
  if (child.matches(".tj-a")) return "initials";
  if (child.matches(".tj-k, span.tj-s")) return "label";
  if (child.matches(".tj-n")) return "number";
  if (/^h[1-6]$/.test(child.localName)) return "heading";
  return "text";
};

/** One of a layout's like parts (a column, a step, a side), by what each of its pieces is for. */
const slotsOf = (area: Element): Map<AreaSlot, Element> => {
  const slots = new Map<AreaSlot, Element>();
  const children = [...area.children];
  if (children.every((child) => INLINE.has(child.localName) && !child.matches(".tj-a, .tj-s"))) {
    slots.set("text", area);
    return slots;
  }
  for (const child of children) {
    const slot = slotOfChild(child);
    if (slot !== null && !slots.has(slot)) slots.set(slot, child);
  }
  return slots;
};

interface AreaWords {
  readonly el: Element;
  readonly pieces: ReadonlyArray<{ readonly slot: AreaSlot; readonly words: Items }>;
}

const areaWordsOf = (area: Element): AreaWords => {
  const slots = slotsOf(area);
  if (slots.size === 1 && slots.get("text") === area) {
    return { el: area, pieces: [{ slot: "text", words: itemsOf(area) }] };
  }
  const pieces = [...area.children].flatMap((child) => {
    const slot = slotOfChild(child);
    if (slot === null) return [];
    const words = itemsOf(child);
    return words.items.length === 0 ? [] : [{ slot, words }];
  });
  return { el: area, pieces };
};

/**
 * An area's words as paragraphs for one body: its headings in bold with its text, or on their own
 * line above text of several points; text alone keeps its points.
 */
const areaAsItems = (area: AreaWords): string[] => {
  const heads = area.pieces.filter((piece) => piece.slot !== "text").flatMap((p) => p.words.items);
  const text = area.pieces.filter((piece) => piece.slot === "text").flatMap((p) => p.words.items);
  if (heads.length === 0) return text;
  if (text.length === 0) return [heads.join(" · ")];
  const head = `<b>${heads.join(" · ")}</b>`;
  return text.length === 1 ? [`${head} ${text[0]}`] : [head, ...text];
};
const areaIsList = (area: AreaWords) =>
  area.pieces.some((piece) => piece.slot === "text" && piece.words.list);

const listHtml = (items: ReadonlyArray<string>) =>
  `<ul class="tj-list">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

/** Puts `items` in a text slot, as a list or as paragraphs. */
const fillText = (slot: Element, items: ReadonlyArray<string>, list: boolean) => {
  if (items.length === 0) return;
  if (slot.matches("ul, ol")) {
    slot.innerHTML = items.map((item) => `<li>${item}</li>`).join("");
    return;
  }
  if (list) {
    holding(slot).innerHTML = listHtml(items);
    return;
  }
  if (items.length === 1) {
    slot.innerHTML = items[0]!;
    return;
  }
  if (slot.localName === "span") {
    slot.innerHTML = items.join("<br>");
    return;
  }
  holding(slot).innerHTML = items.map((item) => `<p>${item}</p>`).join("");
};

/** Whether a text slot is laid out as a list when nothing says otherwise. */
const slotIsList = (slot: Element) =>
  slot.matches("ul, ol") || slot.querySelector(":scope > ul, :scope > ol") !== null;

const FONT_SIZES: ReadonlyArray<readonly [string, number]> = [
  ["tj-d", 144],
  ["tj-t", 88],
  ["tj-n", 120],
  ["tj-h", 48],
  ["tj-l", 44],
  ["tj-k", 26],
  ["tj-s", 28],
];
const HEADING_SIZES = new Set(["tj-d", "tj-t", "tj-n", "tj-h"]);

/** About how tall `el` is at `width`, a little over rather than under. */
const heightOf = (el: Element, width: number, size = 34, lineHeight = 1.5): number => {
  const style = el instanceof HTMLElement ? el.style : null;
  const own = parseFloat(style?.height ?? "");
  if (Number.isFinite(own)) return own;
  if (el.matches(".tj-a")) return 120;
  const sized = FONT_SIZES.find(([name]) => el.classList.contains(name));
  const fontSize = parseFloat(style?.fontSize ?? "") || sized?.[1] || size;
  const line =
    parseFloat(style?.lineHeight ?? "") ||
    (sized !== undefined && HEADING_SIZES.has(sized[0]) ? 1.2 : lineHeight);
  const padding = el.matches(".tj-col")
    ? 40
    : el.matches(".tj-c")
      ? 96
      : el.matches(".tj-m")
        ? 76
        : 0;
  if (style?.display === "flex" && style.flexDirection !== "column") {
    return (
      padding +
      Math.max(0, ...[...el.children].map((child) => heightOf(child, width / 2, fontSize, line)))
    );
  }
  const blocks = [...el.children].filter((child) => !INLINE.has(child.localName));
  if (blocks.length > 0) {
    return (
      padding +
      blocks.reduce(
        (sum, child) =>
          sum +
          heightOf(child, width, fontSize, line) +
          (child.localName === "li" ? 20 : /^h[1-6]$/.test(child.localName) ? 36 : 8),
        0,
      )
    );
  }
  const chars = (el.textContent ?? "").trim().length;
  if (chars === 0) return padding;
  return padding + Math.ceil((chars * fontSize * 0.58) / Math.max(width, 1)) * fontSize * line;
};

interface Rect {
  readonly l: number;
  readonly t: number;
  readonly r: number;
  readonly b: number;
}

const rectOf = (el: Element): Rect | null => {
  if (!(el instanceof HTMLElement)) return null;
  const l = parseFloat(el.style.left);
  const t = parseFloat(el.style.top);
  const w = parseFloat(el.style.width);
  if (!Number.isFinite(l) || !Number.isFinite(t) || !Number.isFinite(w)) return null;
  return { l, t, r: l + w, b: t + heightOf(el, w) };
};

/**
 * Moves a part that has no place in the new layout to the free spot nearest where it was, so it
 * sits beside or below the layout's parts rather than on them; false when there is none.
 */
const placeClear = (el: HTMLElement, taken: Rect[], anywhere = false): boolean => {
  const x0 = parseFloat(el.style.left) || 128;
  const y0 = parseFloat(el.style.top) || 128;
  const w0 = Math.min(parseFloat(el.style.width) || 1076, SLIDE_RIGHT - 128);
  const clear = (rect: Rect) =>
    taken.every(
      (other) =>
        rect.r + 24 <= other.l ||
        rect.l >= other.r + 24 ||
        rect.b + 24 <= other.t ||
        rect.t >= other.b + 24,
    );
  const xs = [x0, 128, ...taken.map((rect) => rect.r + 48)];
  const ys = [y0, 128, ...taken.map((rect) => rect.b + 40)];
  const search = (wide: boolean) => {
    let best: { x: number; y: number; w: number; h: number; far: number } | null = null;
    for (const x of xs) {
      const w = wide ? SLIDE_RIGHT - x : Math.min(w0, SLIDE_RIGHT - x);
      if (w < Math.min(w0, 480)) continue;
      const h = heightOf(el, w);
      for (const y of ys) {
        if (y < 64 || y + h > SLIDE_BOTTOM) continue;
        if (!clear({ l: x, t: y, r: x + w, b: y + h })) continue;
        const far = Math.hypot(x - x0, y - y0);
        if (best === null || far < best.far) best = { x, y, w, h, far };
      }
    }
    return best;
  };
  let best = search(false);
  if (best === null && !anywhere) return false;
  // With nowhere else for them, the words get the whole width, then a smaller size, to fit.
  best ??= search(true);
  const sized = FONT_SIZES.find(([name]) => el.classList.contains(name))?.[1];
  for (let size = parseFloat(el.style.fontSize) || sized || 34; best === null && size > 20;) {
    size = Math.round(size * 0.85);
    el.style.setProperty("font-size", `${size}px`);
    best = search(true);
  }
  if (best === null) {
    const h = heightOf(el, w0);
    const below = Math.max(0, ...taken.map((rect) => rect.b)) + 40;
    best = { x: x0, y: Math.max(64, Math.min(below, 1080 - h)), w: w0, h, far: 0 };
  }
  el.style.setProperty("position", "absolute");
  el.style.setProperty("left", `${Math.round(best.x)}px`);
  el.style.setProperty("top", `${Math.round(best.y)}px`);
  if (best.w !== parseFloat(el.style.width)) el.style.setProperty("width", `${best.w}px`);
  taken.push({ l: best.x, t: best.y, r: best.x + best.w, b: best.y + best.h });
  return true;
};

/**
 * The slide in another layout (`layoutPage`, plain copy): title to heading, body to main text or
 * shared out evenly across like parts (columns, steps, sides), lists kept; like parts joined into
 * one body, other parts by name. Unfilled parts keep their placeholder; words with no place stay,
 * moved clear; so do the person's own additions, the head and the section's marks.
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
  const partOf = (el: Element) => {
    const name = el.getAttribute("data-tj-name") ?? "";
    return {
      el,
      name,
      kind: kindOf(el),
      role: known.has(name) ? roleOf(el, name) : null,
      tag: el.classList.contains("tj-k") ? "label" : el.classList.contains("tj-n") ? "number" : "",
    };
  };
  const old = [...section.children].map((el) => ({ ...partOf(el), used: false }));
  const slots = [...nextSection.children].map(partOf).filter((slot) => slot.kind !== "shape");
  const fromLayout = (part: (typeof old)[number]) => known.has(part.name);

  // The main heading, main text and like parts, old and new.
  const oldHeading = old.find((part) => part.role === "heading" && typed(part.el));
  const oldBody = old.filter((part) => part.role === "body");
  const oldAreas = old.filter((part) => part.role === "area");
  const newHeading = slots.find((slot) => slot.role === "heading");
  const newBody = slots.find((slot) => slot.role === "body");
  const newAreas = slots.filter((slot) => slot.role === "area");
  for (const part of [...oldBody, ...oldAreas]) part.used = true;
  if (oldHeading !== undefined && newHeading !== undefined) {
    oldHeading.used = true;
    const target =
      newHeading.name === "Number" && newHeading.el.localName === "h2"
        ? (newHeading.el.querySelector(":scope > span:last-child") ?? newHeading.el)
        : newHeading.el;
    const pieces =
      oldHeading.name === "Number" && oldHeading.el.children.length > 0
        ? [...oldHeading.el.children].filter(typed).map((child) => child.innerHTML)
        : itemsOf(oldHeading.el).items;
    target.innerHTML = pieces.join(" ");
  }

  const bodyWords = oldBody.map((part) => itemsOf(part.el));
  const bodyItems = bodyWords.flatMap((words) => words.items);
  const bodyList = bodyWords.some((words) => words.list);
  const areaWords = oldAreas.map((part) => areaWordsOf(part.el));
  const sameShape = (a: Element, b: Element) =>
    [...a.children].map((child) => `${child.localName}.${child.className}`).join() ===
    [...b.children].map((child) => `${child.localName}.${child.className}`).join();

  const loose: { items: string[]; list: boolean } = { items: [], list: bodyList };
  if (newAreas.length > 0) {
    const last = newAreas.length - 1;
    if (areaWords.length > 0) {
      areaWords.forEach((area, index) => {
        if (index > last) {
          const items = areaAsItems(area);
          if (items.length > 0) appendText(newAreas[last]!.el, items);
          return;
        }
        const into = newAreas[index]!;
        if (oldAreas[index]!.name === into.name && sameShape(area.el, into.el)) {
          into.el.innerHTML = area.el.innerHTML;
          return;
        }
        const slotsHere = slotsOf(into.el);
        const spill: string[] = [];
        let list = false;
        for (const piece of area.pieces) {
          const slot = slotsHere.get(piece.slot);
          if (slot !== undefined && piece.slot !== "text") {
            slot.innerHTML = piece.words.items.join(" ");
            slotsHere.delete(piece.slot);
          } else {
            spill.push(...piece.words.items);
            list ||= piece.words.list;
          }
        }
        const text = slotsHere.get("text");
        if (text === undefined) loose.items.push(...spill);
        else fillText(text, spill, list || slotIsList(text));
      });
      if (newBody !== undefined) fillText(newBody.el, bodyItems, bodyList);
      else if (bodyItems.length > 0) appendText(newAreas[last]!.el, bodyItems);
    } else {
      // Shared out evenly in order, the first parts taking one more when they do not divide.
      const each = Math.floor(bodyItems.length / newAreas.length);
      const extra = bodyItems.length % newAreas.length;
      let from = 0;
      newAreas.forEach((area, index) => {
        const count = each + (index < extra ? 1 : 0);
        const items = bodyItems.slice(from, from + count);
        from += count;
        const text = slotsOf(area.el).get("text");
        if (text === undefined) loose.items.push(...items);
        else fillText(text, items, slotIsList(text) || (bodyList && text.localName !== "span"));
      });
    }
  } else {
    const joined = areaWords.flatMap(areaAsItems);
    const items = [...bodyItems, ...joined];
    if (newBody !== undefined) {
      fillText(
        newBody.el,
        items,
        joined.length > 0
          ? slotIsList(newBody.el) || bodyList || areaWords.some(areaIsList)
          : bodyList,
      );
    } else {
      loose.items.push(...items);
    }
  }

  const takes = (slot: (typeof slots)[number], from: (typeof old)[number]) =>
    !from.used && from.role === null && slot.tag === from.tag && fits(slot.kind, from.kind);
  const fill = (slot: (typeof slots)[number], from: (typeof old)[number]) => {
    from.used = true;
    if (slot.kind !== "picture") {
      holding(slot.el, from.kind === "list" || from.kind === "group").innerHTML = from.el.innerHTML;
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
  for (const slot of slots) {
    if (slot.role !== null) continue;
    const same = old.find((each) => each.name === slot.name && takes(slot, each));
    if (same !== undefined) {
      if (same.kind === "picture" || typed(same.el)) fill(slot, same);
      else same.used = true;
      continue;
    }
    if (slot.kind !== "picture") continue;
    const like = old.find(
      (each) => fromLayout(each) && each.kind === "picture" && takes(slot, each),
    );
    if (like !== undefined) fill(slot, like);
  }

  // What has no place: the person's own parts as they were, the layout's with words moved clear.
  const unplaced = old.filter(
    (each) =>
      !each.used &&
      !(fromLayout(each) && each.kind === "shape") &&
      !(fromLayout(each) && each.kind === "picture" && each.el.matches(".tj-p")) &&
      !(fromLayout(each) && each.kind !== "picture" && !typed(each.el)),
  );
  const leftover: Element[] = [];
  if (loose.items.length > 0) {
    const was = oldBody[0]?.el;
    let box = (was?.cloneNode(false) as Element | undefined) ?? doc.createElement("div");
    if (was === undefined) {
      box.setAttribute("data-tj-name", "Body");
      box.className = "tj-b";
      box.setAttribute("style", "position:absolute;left:128px;top:452px;width:1096px");
    }
    box = holding(box, loose.list || loose.items.length > 1);
    fillText(box, loose.items, loose.list);
    leftover.push(box);
  }
  section.replaceChildren(...[...nextSection.childNodes].map((node) => doc.importNode(node, true)));
  const taken = [...section.children].flatMap((el) => rectOf(el) ?? []);
  const homeName = newBody?.name ?? newAreas.at(-1)?.name;
  const home = [...section.children].find((el) => el.getAttribute("data-tj-name") === homeName);
  const placed = (el: Element) => {
    if (!(el instanceof HTMLElement) || placeClear(el, taken)) return true;
    if (home === undefined) return placeClear(el, taken, true);
    appendText(home, itemsOf(el).items);
    return false;
  };
  const stays = [
    ...leftover.filter(placed),
    ...unplaced.filter((each) => !fromLayout(each) || placed(each.el)).map((each) => each.el),
  ];
  section.append(
    ...stays.flatMap((el) => [doc.createTextNode("\n"), el]),
    doc.createTextNode("\n"),
  );

  const title = doc.head.querySelector("title");
  const nextTitle = next.head.querySelector("title");
  if (title?.hasAttribute("data-tj-placeholder") && nextTitle !== null) {
    title.replaceWith(doc.importNode(nextTitle, true));
  }
  const nextRules = (nextBlock.textContent ?? "").split("\n");
  const extra = (block.textContent ?? "")
    .split("\n")
    .filter((rule) => rule.trim() !== "" && !nextRules.includes(rule));
  block.textContent = [...nextRules, ...extra].join("\n");
  // A placeholder given the person's words is theirs; the rest stay placeholders.
  for (const el of Array.from(section.querySelectorAll("[data-tj-prompt]"))) {
    if ((el.textContent ?? "").trim() !== el.getAttribute("data-tj-prompt")) {
      el.removeAttribute("data-tj-prompt");
    }
  }
  return serialize(doc);
};

/** Adds paragraphs after the words already in a part, or in place of its placeholder. */
function appendText(area: Element, items: ReadonlyArray<string>) {
  const text = slotsOf(area).get("text") ?? area;
  if (!typed(text)) {
    fillText(text, items, slotIsList(text));
    return;
  }
  if (text.matches("ul, ol")) {
    text.insertAdjacentHTML("beforeend", items.map((item) => `<li>${item}</li>`).join(""));
    return;
  }
  const holder = holding(text);
  const list = holder.querySelector(":scope > ul, :scope > ol");
  if (list !== null) {
    list.insertAdjacentHTML("beforeend", items.map((item) => `<li>${item}</li>`).join(""));
    return;
  }
  const existing = holder.innerHTML.trim();
  const first =
    existing === "" || holder.querySelector(":scope > p") !== null
      ? existing
      : `<p>${existing}</p>`;
  holder.innerHTML = first + items.map((item) => `<p>${item}</p>`).join("");
}
