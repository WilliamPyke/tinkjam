/**
 * Two people's changes to one slide's elements, each element followed through both versions and
 * merged a property at a time (tag, each attribute, each style declaration, content). `keep` wins
 * only where both changed the same thing; the rest of both people's changes stays.
 */

/** Whose change wins where both changed the same thing: this person's, or the one just saved. */
export type SlideKeep = "mine" | "theirs";

export interface SlideElementsMerged {
  readonly elements: ReadonlyArray<string>;
  /** How many things both changed differently, of which only `keep`'s stayed. */
  readonly clashes: number;
}

type Token =
  | { readonly kind: "base"; readonly index: number }
  | { readonly kind: "added"; readonly side: "mine" | "theirs"; readonly html: string };

interface Props {
  readonly tag: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly style: ReadonlyMap<string, string>;
  readonly content: string;
}

const elementOf = (html: string): Element | null => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.firstElementChild;
};

/** A style attribute's declarations in order, split where no quote or bracket holds a `;`. */
function declarationsOf(style: string): Map<string, string> {
  const out = new Map<string, string>();
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  const take = (end: number) => {
    const part = style.slice(start, end);
    const colon = part.indexOf(":");
    if (colon > 0) out.set(part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim());
    start = end + 1;
  };
  for (let index = 0; index < style.length; index += 1) {
    const char = style[index];
    if (quote !== null) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (char === ";" && depth === 0) take(index);
  }
  take(style.length);
  return out;
}

function propsOf(html: string): Props | null {
  const element = elementOf(html);
  if (element === null) return null;
  const attributes = new Map<string, string>();
  for (const name of element.getAttributeNames()) {
    if (name !== "style") attributes.set(name, element.getAttribute(name) ?? "");
  }
  return {
    tag: element.localName,
    attributes,
    style: declarationsOf(element.getAttribute("style") ?? ""),
    content: element.innerHTML,
  };
}

/** How alike two elements are, 0 to 1: the share of their properties that are the same. */
function likeness(left: Props, right: Props): number {
  if (left.tag !== right.tag) return 0;
  let same = 1;
  let all = 1;
  const count = (a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>) => {
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      all += 1;
      if (a.get(name) === b.get(name)) same += 1;
    }
  };
  count(left.attributes, right.attributes);
  count(left.style, right.style);
  all += 2;
  if (left.content === right.content) same += 2;
  return same / all;
}

// Below this, a changed element is taken as a new one and its old self as removed.
const SAME_ELEMENT = 0.5;

/**
 * Which element of `base` each of `side`'s is, or -1 for one it added: the same markup in the
 * same order first, then the same markup moved, then the most alike of the rest.
 */
function matchesOf(base: ReadonlyArray<string>, side: ReadonlyArray<string>): Array<number> {
  const match = side.map(() => -1);
  const taken = base.map(() => false);
  const cols = side.length + 1;
  const common = new Uint16Array((base.length + 1) * cols);
  for (let i = base.length - 1; i >= 0; i -= 1) {
    for (let j = side.length - 1; j >= 0; j -= 1) {
      common[i * cols + j] =
        base[i] === side[j]
          ? (common[(i + 1) * cols + j + 1] ?? 0) + 1
          : Math.max(common[(i + 1) * cols + j] ?? 0, common[i * cols + j + 1] ?? 0);
    }
  }
  for (let i = 0, j = 0; i < base.length && j < side.length;) {
    if (base[i] === side[j]) {
      match[j] = i;
      taken[i] = true;
      i += 1;
      j += 1;
    } else if ((common[(i + 1) * cols + j] ?? 0) >= (common[i * cols + j + 1] ?? 0)) i += 1;
    else j += 1;
  }
  side.forEach((html, j) => {
    if (match[j] !== -1) return;
    const i = base.findIndex((other, index) => !taken[index] && other === html);
    if (i === -1) return;
    match[j] = i;
    taken[i] = true;
  });
  const pairs: Array<{ i: number; j: number; score: number }> = [];
  const baseProps = base.map((html, i) => (taken[i] ? null : propsOf(html)));
  side.forEach((html, j) => {
    if (match[j] !== -1) return;
    const props = propsOf(html);
    if (props === null) return;
    baseProps.forEach((other, i) => {
      if (other === null) return;
      const score = likeness(other, props);
      if (score >= SAME_ELEMENT) pairs.push({ i, j, score });
    });
  });
  pairs.sort((a, b) => b.score - a.score || Math.abs(a.i - a.j) - Math.abs(b.i - b.j));
  for (const { i, j } of pairs) {
    if (taken[i] || match[j] !== -1) continue;
    match[j] = i;
    taken[i] = true;
  }
  // Changed past likeness, but of the same kind and between the same neighbours: the same one.
  side.forEach((html, j) => {
    if (match[j] !== -1) return;
    const before = match.slice(0, j).findLast((index) => index !== -1) ?? -1;
    const after = match.slice(j + 1).find((index) => index !== -1) ?? base.length;
    const tag = propsOf(html)?.tag;
    for (let i = before + 1; i < after; i += 1) {
      if (taken[i] || baseProps[i]?.tag !== tag) continue;
      match[j] = i;
      taken[i] = true;
      return;
    }
  });
  return match;
}

interface Chooser {
  clashes: number;
  readonly keep: SlideKeep;
}

const choose = <Value>(tally: Chooser, base: Value, mine: Value, theirs: Value): Value => {
  if (mine === base || mine === theirs) return theirs;
  if (theirs === base) return mine;
  tally.clashes += 1;
  return tally.keep === "mine" ? mine : theirs;
};

function chosenMap(
  tally: Chooser,
  base: ReadonlyMap<string, string>,
  mine: ReadonlyMap<string, string>,
  theirs: ReadonlyMap<string, string>,
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const name of new Set([...mine.keys(), ...theirs.keys(), ...base.keys()])) {
    const value = choose(tally, base.get(name), mine.get(name), theirs.get(name));
    if (value !== undefined) out.push([name, value]);
  }
  return out;
}

/** One element both people changed, a property at a time. */
function mergedElement(tally: Chooser, base: string, mine: string, theirs: string): string {
  const b = propsOf(base);
  const m = propsOf(mine);
  const t = propsOf(theirs);
  if (b === null || m === null || t === null) return choose(tally, base, mine, theirs);
  const tag = choose(tally, b.tag, m.tag, t.tag);
  const into = elementOf(tag === m.tag ? mine : theirs);
  if (into === null) return choose(tally, base, mine, theirs);
  for (const name of into.getAttributeNames()) into.removeAttribute(name);
  for (const [name, value] of chosenMap(tally, b.attributes, m.attributes, t.attributes)) {
    into.setAttribute(name, value);
  }
  const style = chosenMap(tally, b.style, m.style, t.style);
  if (style.length > 0) {
    into.setAttribute("style", style.map(([name, value]) => `${name}:${value}`).join(";"));
  }
  into.innerHTML = choose(tally, b.content, m.content, t.content);
  return into.outerHTML;
}

const tokensOf = (side: "mine" | "theirs", elements: ReadonlyArray<string>, match: Array<number>) =>
  elements.map((html, j): Token =>
    match[j] === -1 ? { kind: "added", side, html } : { kind: "base", index: match[j] ?? -1 },
  );

const baseOrder = (tokens: ReadonlyArray<Token>) =>
  tokens.flatMap((token) => (token.kind === "base" ? [token.index] : []));

/** Whether `order` puts the elements of `base` it kept in another order than `base` had them. */
const reordered = (order: ReadonlyArray<number>) =>
  order.some((index, at) => at > 0 && index < (order[at - 1] ?? -1));

const sameOrder = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) => {
  const both = left.filter((index) => right.includes(index));
  const others = right.filter((index) => left.includes(index));
  return both.every((index, at) => index === others[at]);
};

const sameToken = (left: Token, right: Token) =>
  left.kind === "base"
    ? right.kind === "base" && right.index === left.index
    : right.kind === "added" && right.side === left.side && right.html === left.html;

/**
 * Puts each of `from`'s tokens that `wanted` says belong and `into` lacks right after the token
 * before it in `from` that `into` has, keeping `from`'s order among them.
 */
function placeInto(
  into: Array<Token>,
  from: ReadonlyArray<Token>,
  wanted: (token: Token) => boolean,
) {
  let at = -1;
  for (const token of from) {
    const found = into.findIndex((other) => sameToken(other, token));
    if (found !== -1) {
      at = found;
      continue;
    }
    if (!wanted(token)) continue;
    into.splice(at + 1, 0, token);
    at += 1;
  }
}

/** Both people's changes to the elements of `base` put together; `keep` wins where they clash. */
export function slideElementsMerged(
  base: ReadonlyArray<string>,
  mine: ReadonlyArray<string>,
  theirs: ReadonlyArray<string>,
  keep: SlideKeep,
): SlideElementsMerged {
  const tally: Chooser = { clashes: 0, keep };
  const mineMatch = matchesOf(base, mine);
  const theirsMatch = matchesOf(base, theirs);
  const mineTokens = tokensOf("mine", mine, mineMatch);
  let theirsTokens = tokensOf("theirs", theirs, theirsMatch);
  // The same element added by both is one element, placed as this person placed it.
  const mineAdded = mineTokens.filter((token) => token.kind === "added");
  theirsTokens = theirsTokens.map((token) => {
    if (token.kind !== "added") return token;
    const at = mineAdded.findIndex((own) => own.kind === "added" && own.html === token.html);
    return at === -1 ? token : (mineAdded.splice(at, 1)[0] ?? token);
  });
  const html = new Map<number, string>();
  base.forEach((was, i) => {
    const m = mineMatch.indexOf(i);
    const t = theirsMatch.indexOf(i);
    const mineNow = m === -1 ? null : (mine[m] ?? null);
    const theirsNow = t === -1 ? null : (theirs[t] ?? null);
    if (mineNow === null && theirsNow === null) return;
    if (mineNow === null || theirsNow === null) {
      const kept = mineNow ?? theirsNow;
      // Removed by one: gone, unless the other changed it, which is a clash.
      if (kept === was || kept === null) return;
      tally.clashes += 1;
      const keeps = keep === "mine" ? mineNow : theirsNow;
      if (keeps !== null) html.set(i, keeps);
      return;
    }
    html.set(
      i,
      mineNow === was || mineNow === theirsNow
        ? theirsNow
        : theirsNow === was
          ? mineNow
          : mergedElement(tally, was, mineNow, theirsNow),
    );
  });
  const mineOrder = baseOrder(mineTokens);
  const theirsOrder = baseOrder(theirsTokens);
  const mineMoved = reordered(mineOrder);
  const theirsMoved = reordered(theirsOrder);
  if (mineMoved && theirsMoved && !sameOrder(mineOrder, theirsOrder)) tally.clashes += 1;
  // Whoever restacked sets the order; the other's added elements go in beside what they followed.
  const leads: ReadonlyArray<Token> =
    mineMoved && (!theirsMoved || keep === "mine" || sameOrder(mineOrder, theirsOrder))
      ? mineTokens
      : theirsMoved
        ? theirsTokens
        : base.map((_, index) => ({ kind: "base", index }));
  const belongs = (token: Token) => token.kind === "added" || html.has(token.index);
  const out = leads.filter(belongs);
  for (const from of [mineTokens, theirsTokens]) if (from !== leads) placeInto(out, from, belongs);
  return {
    elements: out.map((token) =>
      token.kind === "added" ? token.html : (html.get(token.index) ?? ""),
    ),
    clashes: tally.clashes,
  };
}

/** The elements of `after` that are new or changed since `before`, followed as a merge does. */
export function slideElementsChanged(
  before: ReadonlyArray<string>,
  after: ReadonlyArray<string>,
): ReadonlyArray<number> {
  const match = matchesOf(before, after);
  return after.flatMap((html, index) => {
    const was = match[index] ?? -1;
    return was === -1 || before[was] !== html ? [index] : [];
  });
}

/** Whether the content of the slide's element at `index` differs between two versions. */
export function slideElementContentChanged(before: string, after: string, index: number) {
  const contentOf = (body: string) =>
    new DOMParser().parseFromString(body, "text/html").querySelector("body > section")?.children[
      index
    ]?.innerHTML;
  return contentOf(before) !== contentOf(after);
}

/**
 * Says who else changed what this person changed, and whose change stayed: theirs, this person's,
 * or this person's while they still type.
 */
export function slideClashNotice(
  others: ReadonlyArray<string>,
  kept: SlideKeep | "typing",
): string {
  const who = others.length === 1 ? others[0] : "Someone else";
  if (kept === "typing") return `${who} also changed this text. What you type here is kept.`;
  return `${who} also changed this. ${kept === "mine" ? "Your" : "Their"} change was kept.`;
}
