/**
 * How Tinkjam writes slide elements and whole slides to the clipboard: the exact markup under its
 * own type and in a marked `text/html` form, beside plain HTML and text for other apps. It uses
 * nothing outside itself, so the slide editor's frame runs it too, handed in as text.
 */
export function slideClipKit() {
  const MIME = "application/x-tinkjam-slides";
  const MARK = "data-tinkjam-clip";
  const escapeText = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");
  const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TR|TABLE|SECTION|ARTICLE|HEADER|FOOTER)$/;
  const SKIP = /^(SCRIPT|STYLE|TEMPLATE|TITLE|META|LINK|NOSCRIPT|SVG)$/i;

  /** The lines of text an element shows, each block and line break starting a new one. */
  const linesOf = (root: Node): Array<string> => {
    const lines: Array<string> = [];
    let line = "";
    const end = () => {
      const text = line.replace(/\s+/g, " ").trim();
      if (text !== "") lines.push(text);
      line = "";
    };
    const walk = (node: Node) => {
      if (node.nodeType === 3) {
        line += node.textContent ?? "";
        return;
      }
      if (!(node instanceof Element) || SKIP.test(node.tagName)) return;
      if (node.tagName === "BR") return end();
      if (/^T[DH]$/.test(node.tagName) && node.previousElementSibling !== null) line += " ";
      const block = BLOCK.test(node.tagName);
      if (block) end();
      for (const child of Array.from(node.childNodes)) walk(child);
      if (block) end();
    };
    walk(root);
    end();
    return lines;
  };

  /** Our markers for the page an element came from, which mean nothing on another. */
  const cleaned = (html: string): string => {
    const template = document.createElement("template");
    template.innerHTML = html;
    for (const el of Array.from(template.content.querySelectorAll("template[data-tj-script]"))) {
      el.remove();
    }
    for (const el of Array.from(template.content.querySelectorAll("*"))) {
      el.removeAttribute("data-tj-keep");
      el.removeAttribute("data-tj-script");
      el.removeAttribute("contenteditable");
    }
    return template.innerHTML;
  };

  /** Plain HTML and text of some markup: its lines, and its images by address. */
  const plainOf = (html: string): { html: string; text: string } => {
    const template = document.createElement("template");
    template.innerHTML = html;
    const parts: Array<string> = [];
    const texts: Array<string> = [];
    for (const el of Array.from(template.content.children)) {
      if (SKIP.test(el.tagName)) continue;
      const lines = linesOf(el);
      for (const line of lines) parts.push(`<p>${escapeText(line)}</p>`);
      if (lines.length > 0) texts.push(lines.join("\n"));
      const images = el.tagName === "IMG" ? [el] : Array.from(el.querySelectorAll("img"));
      for (const image of images) {
        const src = image.getAttribute("src") ?? "";
        if (/^https:\/\//i.test(src)) parts.push(`<img src="${escapeAttribute(src)}" alt="">`);
      }
    }
    return { html: parts.join(""), text: texts.join("\n\n") };
  };

  /** A slide page's section, for its plain forms. */
  const sectionOf = (page: string): string =>
    new DOMParser().parseFromString(page, "text/html").querySelector("section")?.innerHTML ?? "";

  /** The three forms to write: ours under `MIME`, then `text/html` and `text/plain`. */
  const write = (clip: {
    readonly kind: "elements" | "slides";
    readonly items: ReadonlyArray<string>;
  }): { custom: string; html: string; text: string } => {
    const items = clip.kind === "elements" ? clip.items.map(cleaned) : [...clip.items];
    const custom = JSON.stringify({ tinkjam: 1, kind: clip.kind, items });
    const plain =
      clip.kind === "elements"
        ? [plainOf(items.join(""))]
        : items.map((page) => plainOf(sectionOf(page)));
    const html = plain
      .map((one) => one.html)
      .filter((one) => one !== "")
      .join("<hr>");
    const text = plain
      .map((one) => one.text)
      .filter((one) => one !== "")
      .join("\n\n");
    return {
      custom,
      html: `<div ${MARK}="${escapeAttribute(custom)}">${html}</div>`,
      text: text === "" ? " " : text,
    };
  };

  return { MIME, MARK, write };
}
