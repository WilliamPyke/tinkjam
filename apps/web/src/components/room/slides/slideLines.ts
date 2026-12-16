/**
 * Typed lines arrive as newlines, which show only while typing; each becomes a line break. A
 * newline at the edge of a part's words, beside a break or block, or before indenting spaces is
 * the page's own layout and stays. Stringified into slide frames. Returns how many it changed.
 */
export function slideTypedLines(root: Element): number {
  const inline =
    /^(A|ABBR|B|BDI|BDO|CITE|DATA|DFN|EM|FONT|I|KBD|MARK|Q|S|SAMP|SMALL|SPAN|STRIKE|STRONG|SUB|SUP|TIME|U|VAR)$/;
  const skipped = "svg, style, script, template, pre, textarea, code, noscript";
  root.normalize();
  const doc = root.ownerDocument;
  const contextOf = (node: Node): Node => {
    let el = node.parentElement;
    while (el !== null && el !== root && inline.test(el.tagName)) el = el.parentElement;
    return el ?? root;
  };
  const breaks = (node: Node | null) =>
    node instanceof Element && (node.tagName === "BR" || !inline.test(node.tagName));
  const groups = new Map<Node, Array<Text>>();
  const walker = doc.createTreeWalker(root, 4);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (!(node instanceof Text) || node.parentElement?.closest(skipped) != null) continue;
    const context = contextOf(node);
    const group = groups.get(context);
    if (group === undefined) groups.set(context, [node]);
    else group.push(node);
  }
  let changed = 0;
  for (const texts of groups.values()) {
    const words = texts.map((text) => /\S/.test(text.data));
    texts.forEach((text, index) => {
      const data = text.data;
      if (!data.includes("\n") || !words[index]) return;
      const before = words.slice(0, index).some(Boolean);
      const after = words.slice(index + 1).some(Boolean);
      const cuts: Array<number> = [];
      for (let at = data.indexOf("\n"); at !== -1; at = data.indexOf("\n", at + 1)) {
        const next = data[at + 1];
        if (next === " " || next === "\t") continue;
        const head = data.slice(0, at);
        const tail = data.slice(at + 1);
        const headWords = /\S/.test(head);
        const tailWords = /\S/.test(tail);
        if (!(headWords || before) || !(tailWords || after)) continue;
        if (!headWords && breaks(text.previousSibling)) continue;
        if (!tailWords && breaks(text.nextSibling)) continue;
        cuts.push(at);
      }
      if (cuts.length === 0) return;
      const parts: Array<Node> = [];
      let from = 0;
      for (const at of cuts) {
        if (at > from) parts.push(doc.createTextNode(data.slice(from, at)));
        parts.push(doc.createElement("br"));
        from = at + 1;
      }
      if (from < data.length) parts.push(doc.createTextNode(data.slice(from)));
      text.replaceWith(...parts);
      changed += cuts.length;
    });
  }
  return changed;
}

/**
 * A layout's placeholder ("Title", "Heading") that nobody typed over shows only in the editor and
 * its thumbnails (`hint`, faded): hidden, keeping its room, everywhere else. Stringified into slide
 * frames.
 */
export function slidePromptsHidden(root: Element, hint = false): void {
  for (const el of Array.from(root.querySelectorAll("[data-tj-prompt]"))) {
    if (
      el instanceof HTMLElement &&
      (el.textContent ?? "").trim() === el.getAttribute("data-tj-prompt")
    ) {
      if (hint) el.style.setProperty("opacity", ".45");
      else el.style.setProperty("visibility", "hidden", "important");
    }
  }
}

/**
 * Marks a layout's placeholder words in a slide saved before placeholders were marked: in a slide
 * from a layout with none marked, a part's text that is exactly one of `words` (part name, word).
 * Stringified into slide frames.
 */
export function slidePromptsFound(
  root: Element,
  words: ReadonlyArray<readonly [string, string]>,
): void {
  if (
    root.ownerDocument.querySelector("style[data-tj-layout]") === null ||
    root.querySelector("[data-tj-prompt]") !== null
  ) {
    return;
  }
  for (const part of Array.from(root.children)) {
    const name = part.getAttribute("data-tj-name");
    for (const el of [part, ...Array.from(part.querySelectorAll("*"))]) {
      const text = (el.textContent ?? "").trim();
      if (el.children.length === 0 && words.some(([n, w]) => n === name && w === text)) {
        el.setAttribute("data-tj-prompt", text);
      }
    }
  }
}
