export interface SlideExportFrameConfig {
  readonly source: string;
  /** `print` says when the slide is ready; `picture` then draws it and sends the JPEG. */
  readonly mode: "print" | "picture";
  readonly width: number;
  readonly height: number;
  readonly quality: number;
  /** How long the slide's own scripts get after it loads before it counts as ready. */
  readonly settleMs: number;
}

/**
 * Our script in an exported slide's frame, as text: once the page, pictures and fonts are in, it
 * says it is ready to print, or draws the slide (computed styles, pictures and fonts copied in)
 * through an SVG onto a canvas. Pictures another site will not hand over are left out and counted.
 */
export function slideExportFrame(config: SlideExportFrameConfig): void {
  const say = (message: Record<string, unknown>, transfer: Array<Transferable> = []) =>
    window.parent.postMessage(Object.assign({ source: config.source }, message), "*", transfer);
  const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
  const loaded = () =>
    new Promise<void>((resolve) => {
      if (document.readyState === "complete") resolve();
      else window.addEventListener("load", () => resolve(), { once: true });
    });

  let missing = 0;
  const fetched = new Map<string, Promise<string | null>>();
  const absolute = (url: string) => {
    try {
      return new URL(url, document.baseURI).href;
    } catch {
      return url;
    }
  };
  const dataUrlOf = (url: string): Promise<string | null> => {
    if (url.startsWith("data:")) return Promise.resolve(url);
    const href = absolute(url);
    let found = fetched.get(href);
    if (found === undefined) {
      found = fetch(href, { mode: "cors", credentials: "omit" })
        .then((response) => (response.ok ? response.blob() : null))
        .then((blob) =>
          blob === null
            ? null
            : new Promise<string | null>((resolve) => {
                const reader = new FileReader();
                reader.onload = () =>
                  resolve(typeof reader.result === "string" ? reader.result : null);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
              }),
        )
        .catch(() => null);
      fetched.set(href, found);
    }
    return found;
  };
  const URL_IN_CSS = /url\(\s*(["']?)(.*?)\1\s*\)/g;
  /** A CSS value with its addresses swapped for their contents; one that fails becomes `none`. */
  const inlineCss = async (value: string, counts: boolean): Promise<string> => {
    if (!value.includes("url(")) return value;
    let out = "";
    let at = 0;
    for (const match of Array.from(value.matchAll(URL_IN_CSS))) {
      const url = match[2] ?? "";
      out += value.slice(at, match.index);
      at = (match.index ?? 0) + match[0].length;
      if (url === "" || url.startsWith("#")) {
        out += match[0];
        continue;
      }
      const data = await dataUrlOf(url);
      if (data === null && counts) missing += 1;
      out += data === null ? "none" : `url("${data}")`;
    }
    return out + value.slice(at);
  };

  const families = new Set<string>();
  const familiesOf = (value: string) =>
    value
      .split(",")
      .map((name) =>
        name
          .trim()
          .replace(/^["']|["']$/g, "")
          .toLowerCase(),
      )
      .filter((name) => name !== "");

  const blank = document.createElement("iframe");
  blank.setAttribute("aria-hidden", "true");
  blank.style.cssText =
    "position:fixed;left:-10000px;top:0;width:100px;height:100px;border:0;visibility:hidden";
  const defaults = new Map<string, Readonly<Record<string, string>>>();
  /** What the browser gives a bare element of this kind, to leave out of the copy. */
  const defaultsOf = (element: Element): Readonly<Record<string, string>> => {
    const key = `${element.namespaceURI ?? ""} ${element.localName}`;
    const known = defaults.get(key);
    if (known !== undefined) return known;
    const read: Record<string, string> = {};
    const doc = blank.contentDocument;
    if (doc?.body != null) {
      const svg = element instanceof SVGElement;
      const holder = svg
        ? doc.createElementNS("http://www.w3.org/2000/svg", "svg")
        : doc.createElement("div");
      const bare = svg
        ? doc.createElementNS("http://www.w3.org/2000/svg", element.localName)
        : doc.createElement(element.localName);
      holder.append(bare);
      doc.body.append(holder);
      const style = doc.defaultView?.getComputedStyle(bare);
      if (style !== undefined) {
        for (let index = 0; index < style.length; index++) {
          const name = style.item(index);
          read[name] = style.getPropertyValue(name);
        }
      }
      holder.remove();
    }
    defaults.set(key, read);
    return read;
  };
  const skipped = (name: string) =>
    name.startsWith("transition") || name.startsWith("animation") || name === "cursor";

  /** The computed style as text, leaving out what the copy gets anyway. */
  const styleText = async (
    style: CSSStyleDeclaration,
    parent: CSSStyleDeclaration | null,
    bare: Readonly<Record<string, string>>,
  ): Promise<string> => {
    let text = "";
    for (let index = 0; index < style.length; index++) {
      const name = style.item(index);
      if (skipped(name)) continue;
      let value = style.getPropertyValue(name);
      if (parent !== null && value === bare[name] && value === parent.getPropertyValue(name)) {
        continue;
      }
      if (value.includes("url(")) value = await inlineCss(value, true);
      text += `${name}:${value};`;
    }
    return text;
  };

  const pseudoRules: Array<string> = [];
  let pseudoCount = 0;
  const pseudoOf = async (element: Element, copy: Element) => {
    for (const pseudo of ["::before", "::after"]) {
      const style = getComputedStyle(element, pseudo);
      if (style.content === "" || style.content === "none" || style.content === "normal") continue;
      pseudoCount += 1;
      const name = `tj-export-${pseudoCount}`;
      copy.classList.add(name);
      let text = "";
      for (let index = 0; index < style.length; index++) {
        const property = style.item(index);
        if (skipped(property)) continue;
        let value = style.getPropertyValue(property);
        if (value.includes("url(")) value = await inlineCss(value, true);
        text += `${property}:${value};`;
      }
      pseudoRules.push(`.${name}${pseudo}{${text}}`);
    }
  };

  const LEFT_OUT = new Set([
    "script",
    "noscript",
    "style",
    "link",
    "meta",
    "template",
    "title",
    "base",
  ]);
  const placeholder = () => {
    missing += 1;
    return document.createElement("div");
  };
  const pictureOf = (source: CanvasImageSource, width: number, height: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = document.createElement("img");
    image.src = canvas.toDataURL();
    return image;
  };

  const copyOf = async (node: Node, parent: CSSStyleDeclaration | null): Promise<Node | null> => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent ?? "");
    if (!(node instanceof Element) || LEFT_OUT.has(node.localName)) return null;
    const style = getComputedStyle(node);
    if (style.display === "none") return null;
    for (const name of familiesOf(style.fontFamily)) families.add(name);
    let copy: Element;
    if (node instanceof HTMLCanvasElement) {
      try {
        copy = document.createElement("img");
        copy.setAttribute("src", node.toDataURL());
      } catch {
        copy = placeholder();
      }
    } else if (node instanceof HTMLVideoElement) {
      try {
        copy = pictureOf(node, node.videoWidth, node.videoHeight);
      } catch {
        const poster = node.poster === "" ? null : await dataUrlOf(node.poster);
        if (poster === null) copy = placeholder();
        else {
          copy = document.createElement("img");
          copy.setAttribute("src", poster);
        }
      }
    } else if (
      node instanceof HTMLIFrameElement ||
      node.localName === "object" ||
      node.localName === "embed"
    ) {
      copy = placeholder();
    } else {
      copy = node.cloneNode(false) as Element;
      for (const attribute of Array.from(copy.attributes)) {
        if (/^on/i.test(attribute.name)) copy.removeAttribute(attribute.name);
      }
    }
    if (node instanceof HTMLImageElement && copy instanceof HTMLImageElement) {
      copy.removeAttribute("srcset");
      copy.removeAttribute("sizes");
      copy.removeAttribute("loading");
      const source = node.currentSrc || node.src;
      if (source !== "") {
        const data = await dataUrlOf(source);
        if (data === null) {
          missing += 1;
          copy.removeAttribute("src");
        } else copy.setAttribute("src", data);
      }
    } else if (node instanceof SVGImageElement) {
      const href = node.href.baseVal;
      if (href !== "") {
        const data = await dataUrlOf(href);
        if (data === null) missing += 1;
        copy.setAttribute("href", data ?? "");
        copy.removeAttribute("xlink:href");
      }
    } else if (node instanceof HTMLInputElement) {
      copy.setAttribute("value", node.value);
      if (node.checked) copy.setAttribute("checked", "");
      else copy.removeAttribute("checked");
    } else if (node instanceof HTMLTextAreaElement) {
      copy.textContent = node.value;
    } else if (node instanceof HTMLOptionElement) {
      if (node.selected) copy.setAttribute("selected", "");
      else copy.removeAttribute("selected");
    }
    copy.setAttribute("style", await styleText(style, parent, defaultsOf(node)));
    await pseudoOf(node, copy);
    if (!(copy instanceof HTMLTextAreaElement) && copy.localName !== "img") {
      for (const child of Array.from(node.childNodes)) {
        const childCopy = await copyOf(child, style);
        if (childCopy !== null) copy.append(childCopy);
      }
    }
    return copy;
  };

  /** Every `@font-face` the page can reach, with where its addresses are relative to. */
  const fontFaces = async (): Promise<Array<{ readonly css: string; readonly base: string }>> => {
    const faces: Array<{ css: string; base: string }> = [];
    const readText = async (href: string, depth: number): Promise<void> => {
      if (depth > 3) return;
      const text = await fetch(href, { mode: "cors", credentials: "omit" })
        .then((response) => (response.ok ? response.text() : ""))
        .catch(() => "");
      for (const match of Array.from(
        text.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?[^;]*;/g),
      )) {
        await readText(new URL(match[1] ?? "", href).href, depth + 1);
      }
      for (const css of text.match(/@font-face\s*\{[^}]*\}/g) ?? [])
        faces.push({ css, base: href });
    };
    const readRules = async (rules: CSSRuleList, base: string, depth: number): Promise<void> => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSFontFaceRule) faces.push({ css: rule.cssText, base });
        else if (rule instanceof CSSImportRule) {
          if (rule.styleSheet !== null) await readSheet(rule.styleSheet, depth + 1);
        } else if (rule instanceof CSSGroupingRule) await readRules(rule.cssRules, base, depth);
      }
    };
    const readSheet = async (sheet: CSSStyleSheet, depth: number): Promise<void> => {
      if (depth > 3) return;
      let rules: CSSRuleList | null = null;
      try {
        rules = sheet.cssRules;
      } catch {
        rules = null;
      }
      if (rules === null) {
        if (sheet.href !== null) await readText(sheet.href, depth);
      } else await readRules(rules, sheet.href ?? document.baseURI, depth);
    };
    for (const sheet of Array.from(document.styleSheets)) await readSheet(sheet, 0);
    return faces;
  };
  const rangeKey = (range: string) =>
    range
      .split(",")
      .map((part) => {
        const [from = "", to = from] = part.trim().toUpperCase().replace(/^U\+/, "").split("-");
        const low = Number.parseInt(from.replace(/\?/g, "0"), 16);
        const high = Number.parseInt(to.replace(/\?/g, "F"), 16);
        return `${low}-${high}`;
      })
      .sort()
      .join(",");
  /** The faces this slide's text uses, as CSS with their files inside. */
  const fontCss = async (): Promise<string> => {
    const used = new Map<string, Set<string>>();
    document.fonts.forEach((face) => {
      if (face.status !== "loaded") return;
      const family = familiesOf(face.family)[0] ?? "";
      const ranges = used.get(family) ?? new Set<string>();
      ranges.add(rangeKey(face.unicodeRange));
      used.set(family, ranges);
    });
    let css = "";
    for (const face of await fontFaces()) {
      const family = familiesOf(/font-family\s*:\s*([^;}]+)/i.exec(face.css)?.[1] ?? "")[0];
      if (family === undefined || !families.has(family)) continue;
      const range = /unicode-range\s*:\s*([^;}]+)/i.exec(face.css)?.[1] ?? "U+0-10FFFF";
      const ranges = used.get(family);
      if (ranges !== undefined && !ranges.has(rangeKey(range))) continue;
      let out = "";
      let at = 0;
      for (const match of Array.from(face.css.matchAll(URL_IN_CSS))) {
        out += face.css.slice(at, match.index);
        at = (match.index ?? 0) + match[0].length;
        let url = match[2] ?? "";
        try {
          url = new URL(url, face.base).href;
        } catch {
          // Kept as written.
        }
        const data = await dataUrlOf(url);
        out += data === null ? match[0] : `url("${data}")`;
      }
      css += out + face.css.slice(at);
    }
    return css;
  };

  const picture = async (): Promise<ArrayBuffer | null> => {
    const section = document.body?.querySelector(":scope > section");
    if (!(section instanceof HTMLElement)) return null;
    document.body.append(blank);
    let copy: Node | null;
    try {
      copy = await copyOf(section, null);
    } finally {
      blank.remove();
    }
    if (!(copy instanceof HTMLElement)) return null;
    copy.style.setProperty("transform", "none");
    copy.style.setProperty("translate", "none");
    copy.style.setProperty("scale", "none");
    copy.style.setProperty("rotate", "none");
    copy.style.setProperty("position", "relative");
    copy.style.setProperty("left", "0");
    copy.style.setProperty("top", "0");
    copy.style.setProperty("margin", "0");
    const holder = document.createElement("div");
    holder.setAttribute(
      "style",
      `width:${config.width}px;height:${config.height}px;overflow:hidden;position:relative;margin:0;background:${getComputedStyle(document.body).backgroundColor}`,
    );
    const style = document.createElement("style");
    style.textContent = (await fontCss()) + pseudoRules.join("");
    holder.append(style, copy);
    const markup = new XMLSerializer().serializeToString(holder);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${config.width}" height="${config.height}" viewBox="0 0 ${config.width} ${config.height}"><foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`;
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = config.width;
    canvas.height = config.height;
    const context = canvas.getContext("2d");
    if (context === null) return null;
    context.fillStyle = "#000";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", config.quality),
    );
    return blob === null ? null : blob.arrayBuffer();
  };

  const run = async () => {
    for (const image of Array.from(document.images)) {
      if (image.loading === "lazy") image.loading = "eager";
    }
    await loaded();
    // Laying the page out asks for its fonts, even in a frame the browser is not drawing.
    void document.body?.getBoundingClientRect();
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => {})));
    await wait(config.settleMs);
    await document.fonts.ready;
    if (config.mode === "print") {
      say({ type: "ready" });
      return;
    }
    let bytes: ArrayBuffer | null = null;
    try {
      bytes = await picture();
    } catch {
      bytes = null;
    }
    say({ type: "picture", bytes, missing }, bytes === null ? [] : [bytes]);
  };
  run().catch(() =>
    say(config.mode === "print" ? { type: "ready" } : { type: "picture", bytes: null, missing }),
  );
}
