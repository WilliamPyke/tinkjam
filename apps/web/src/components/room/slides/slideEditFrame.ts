/**
 * Our script in the slide editor's frame, turned into text, so it uses nothing outside itself.
 * It selects, moves, resizes and retypes the section's children here at full speed, and posts
 * what is selected and, after each finished change, the section's HTML.
 */
export function slideEditPage(config: {
  readonly source: string;
  readonly htmlMax: number;
  readonly width: number;
  readonly height: number;
}): void {
  const found =
    document.body.querySelector(":scope > section") ?? document.querySelector("section");
  if (!(found instanceof HTMLElement)) return;
  let section: HTMLElement = found;
  type Box = { l: number; t: number; r: number; b: number };
  type Frame = {
    x: number;
    y: number;
    w: number;
    h: number;
    m: Array<number>;
    ox: number;
    oy: number;
  };
  type Gesture =
    | {
        kind: "move";
        start: { x: number; y: number };
        moved: boolean;
        box: Box;
        items: Array<{ el: Element; left: number; top: number }>;
      }
    | {
        kind: "resize";
        el: HTMLElement | SVGElement;
        handle: string;
        start: { x: number; y: number };
        inverse: Array<number>;
        left: number;
        top: number;
        w: number;
        h: number;
        anchor: { x: number; y: number };
        textual: boolean;
        image: boolean;
      }
    | {
        kind: "marquee";
        from: { x: number; y: number };
        to: { x: number; y: number };
        base: Array<Element>;
      };
  let selected: Array<Element> = [];
  let hovered: Element | null = null;
  let editing: {
    root: Element;
    block: HTMLElement;
    before: string | null;
    html: string;
  } | null = null;
  let gesture: Gesture | null = null;
  let guides: Array<{ x?: number; y?: number; from: number; to: number }> = [];
  let scale = 1;
  let color = "#2f5bea";
  let ink = "#ffffff";
  let nudgeTimer = 0;
  const W = config.width;
  const H = config.height;
  const SKIP = /^(TEMPLATE|STYLE|SCRIPT|META|LINK|TITLE|NOSCRIPT|BASE)$/;
  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden";
  // Closed, so the slide's own styles never reach the outlines and handles.
  const root = host.attachShadow({ mode: "closed" });
  const say = (message: Record<string, unknown>) =>
    window.parent.postMessage(Object.assign({ source: config.source }, message), "*");

  const items = () => Array.from(section.children).filter((el) => !SKIP.test(el.tagName));
  const childOf = (node: Node | null): Element | null => {
    let el: Element | null = node instanceof Element ? node : (node?.parentElement ?? null);
    while (el !== null && el.parentElement !== section) el = el.parentElement;
    return el !== null && !SKIP.test(el.tagName) ? el : null;
  };
  const origin = () => {
    const rect = section.getBoundingClientRect();
    return { x: rect.left + section.clientLeft, y: rect.top + section.clientTop };
  };
  const toSlide = (event: { clientX: number; clientY: number }) => {
    const o = origin();
    return { x: event.clientX - o.x, y: event.clientY - o.y };
  };
  /**
   * The element under a point. One covering almost the whole slide is its background: a click
   * there reaches what is under it, or empty space, unless it is already selected or `backdrop`.
   */
  const hitAt = (x: number, y: number, backdrop = false): Element | null => {
    for (const hit of document.elementsFromPoint(x, y)) {
      if (hit === section || !section.contains(hit)) return null;
      // An inline SVG's empty area is not what someone clicked: look under it.
      if (hit instanceof SVGSVGElement && hit.parentElement === section) continue;
      const el = childOf(hit);
      if (el === null) continue;
      if (!backdrop && !selected.includes(el) && isBackdrop(el)) continue;
      return el;
    }
    return null;
  };
  const matrixOf = (transform: string): Array<number> => {
    const values = /\(([^)]*)\)/.exec(transform)?.[1]?.split(",").map(parseFloat) ?? [];
    if (values.length === 6 && values.every(Number.isFinite)) return values;
    if (values.length === 16 && values.every(Number.isFinite)) {
      return [
        values[0] ?? 1,
        values[1] ?? 0,
        values[4] ?? 0,
        values[5] ?? 1,
        values[12] ?? 0,
        values[13] ?? 0,
      ];
    }
    return [1, 0, 0, 1, 0, 0];
  };
  const frameOf = (el: Element): Frame => {
    if (el instanceof HTMLElement && el.offsetParent === section) {
      const style = getComputedStyle(el);
      const [ox, oy] = style.transformOrigin.split(" ").map(parseFloat);
      return {
        x: el.offsetLeft,
        y: el.offsetTop,
        w: el.offsetWidth,
        h: el.offsetHeight,
        m: matrixOf(style.transform),
        ox: ox ?? 0,
        oy: oy ?? 0,
      };
    }
    const o = origin();
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left - o.x,
      y: rect.top - o.y,
      w: rect.width,
      h: rect.height,
      m: [1, 0, 0, 1, 0, 0],
      ox: 0,
      oy: 0,
    };
  };
  const point = (f: Frame, x: number, y: number) => {
    const [a = 1, b = 0, c = 0, d = 1, e = 0, g = 0] = f.m;
    const dx = x - f.ox;
    const dy = y - f.oy;
    return { x: f.x + f.ox + a * dx + c * dy + e, y: f.y + f.oy + b * dx + d * dy + g };
  };
  const handlePoint = (f: Frame, handle: string) =>
    point(
      f,
      handle.includes("w") ? 0 : handle.includes("e") ? f.w : f.w / 2,
      handle.includes("n") ? 0 : handle.includes("s") ? f.h : f.h / 2,
    );
  const boxOf = (el: Element): Box => {
    const f = frameOf(el);
    const corners = [point(f, 0, 0), point(f, f.w, 0), point(f, f.w, f.h), point(f, 0, f.h)];
    return {
      l: Math.min(...corners.map((c) => c.x)),
      t: Math.min(...corners.map((c) => c.y)),
      r: Math.max(...corners.map((c) => c.x)),
      b: Math.max(...corners.map((c) => c.y)),
    };
  };
  const unionOf = (els: ReadonlyArray<Element>): Box | null =>
    els.map(boxOf).reduce<Box | null>(
      (all, box) =>
        all === null
          ? box
          : {
              l: Math.min(all.l, box.l),
              t: Math.min(all.t, box.t),
              r: Math.max(all.r, box.r),
              b: Math.max(all.b, box.b),
            },
      null,
    );
  const isBackdrop = (el: Element) => {
    const box = boxOf(el);
    return box.r - box.l >= W * 0.85 && box.b - box.t >= H * 0.85;
  };
  const hex = (value: string): string => {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
      value,
    );
    if (m === null) return "";
    const alpha =
      m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (alpha === 0) return "";
    return (
      "#" +
      [m[1], m[2], m[3]]
        .map((v) =>
          Math.max(0, Math.min(255, Math.round(parseFloat(v ?? "0"))))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  const hasText = (el: Element) =>
    (el instanceof HTMLElement ? el.innerText : (el.textContent ?? "")).trim() !== "";
  const painted = (style: CSSStyleDeclaration) =>
    hex(style.backgroundColor) !== "" ||
    style.backgroundImage !== "none" ||
    (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none");
  const kindOf = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    if (tag === "img" || tag === "picture" || tag === "video") return "image";
    if (tag === "svg") return "other";
    if (el.children.length === 1 && el.firstElementChild?.tagName === "IMG" && !hasText(el)) {
      return "image";
    }
    if (hasText(el)) return painted(getComputedStyle(el)) ? "note" : "text";
    return el instanceof HTMLElement && painted(getComputedStyle(el)) ? "shape" : "other";
  };
  const blockOf = (node: Node, within: Element): HTMLElement | null => {
    let el: Element | null = node instanceof Element ? node : node.parentElement;
    while (el !== null && el !== within && getComputedStyle(el).display === "inline") {
      el = el.parentElement;
    }
    return el instanceof HTMLElement && within.contains(el) ? el : null;
  };
  const textTarget = (el: Element): HTMLElement | null => {
    if (editing !== null && editing.root === el) return editing.block;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if ((node.textContent ?? "").trim() === "") continue;
      if (node.parentElement?.closest("svg, style, template") != null) continue;
      return blockOf(node, el);
    }
    return null;
  };
  /** The elements in `el` that hold its text themselves, `el` too when it does. */
  const textHolders = (el: Element): Array<HTMLElement> => {
    const holders = new Set<HTMLElement>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if ((node.textContent ?? "").trim() === "") continue;
      const holder = node.parentElement;
      if (holder === null || holder.closest("svg, style, template") !== null) continue;
      if (holder instanceof HTMLElement) holders.add(holder);
    }
    return [...holders];
  };
  /** The text selected while retyping, when some is. */
  const selectedRun = (block: HTMLElement): Range | null => {
    const selection = window.getSelection();
    if (selection === null || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (range.collapsed || !block.contains(range.commonAncestorContainer)) return null;
    return range;
  };
  const sizeOf = (el: Element) =>
    el instanceof HTMLElement
      ? { w: el.offsetWidth, h: el.offsetHeight }
      : { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height };
  const styleOf = (el: Element): CSSStyleDeclaration | null =>
    el instanceof HTMLElement || el instanceof SVGElement ? el.style : null;
  /** Puts an element's position in inline px, so moving and resizing write what they change. */
  const pin = (el: Element): { left: number; top: number } => {
    const style = styleOf(el);
    if (style === null) return { left: 0, top: 0 };
    const computed = getComputedStyle(el);
    if (computed.position === "static") {
      style.position = "relative";
      style.left = "0px";
      style.top = "0px";
      return { left: 0, top: 0 };
    }
    const left = parseFloat(computed.left) || 0;
    const top = parseFloat(computed.top) || 0;
    if (computed.position === "absolute" || computed.position === "fixed") {
      const size = sizeOf(el);
      const width = computed.width;
      const height = computed.height;
      style.left = left + "px";
      style.top = top + "px";
      style.right = "auto";
      style.bottom = "auto";
      const after = sizeOf(el);
      if (Math.abs(after.w - size.w) > 0.5) style.width = width;
      if (Math.abs(after.h - size.h) > 0.5) style.height = height;
      // Kept only where the page's own rules set them, so the style stays plain left and top.
      const pinned = el.getBoundingClientRect();
      style.removeProperty("right");
      style.removeProperty("bottom");
      const free = el.getBoundingClientRect();
      if (
        Math.abs(free.left - pinned.left) > 0.5 ||
        Math.abs(free.top - pinned.top) > 0.5 ||
        Math.abs(free.width - pinned.width) > 0.5 ||
        Math.abs(free.height - pinned.height) > 0.5
      ) {
        style.right = "auto";
        style.bottom = "auto";
      }
    } else {
      style.left = left + "px";
      style.top = top + "px";
    }
    return { left, top };
  };
  const pathOf = (el: Element): Array<number> => {
    const path: Array<number> = [];
    let node: Element | null = el;
    while (node !== null && node !== section) {
      const parent: Element | null = node.parentElement;
      if (parent === null) return [];
      path.unshift(Array.from(parent.children).indexOf(node));
      node = parent;
    }
    return path;
  };
  const serialize = (): string => {
    const copy = section.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return "";
    if (editing !== null) {
      let node: Element | undefined = copy;
      for (const index of pathOf(editing.block)) node = node?.children[index];
      if (node !== undefined) {
        if (editing.before === null) node.removeAttribute("contenteditable");
        else node.setAttribute("contenteditable", editing.before);
      }
    }
    return copy.outerHTML;
  };

  const report = () => {
    const one = selected.length === 1 ? (selected[0] ?? null) : null;
    const kind = one !== null ? kindOf(one) : selected.length > 1 ? "group" : null;
    const box = unionOf(selected);
    const run = editing === null ? null : selectedRun(editing.block);
    const runStart = run?.startContainer ?? null;
    const runHolder =
      runStart === null ? null : runStart instanceof Element ? runStart : runStart.parentElement;
    const target = runHolder ?? (one !== null ? textTarget(one) : null);
    const text = target === null ? null : getComputedStyle(target);
    const own = one instanceof HTMLElement ? getComputedStyle(one) : null;
    const align = text?.textAlign ?? "";
    say({
      type: "selection",
      count: selected.length,
      kind,
      editing: editing !== null,
      box:
        box === null ? null : { x: box.l, y: box.t, width: box.r - box.l, height: box.b - box.t },
      text:
        text === null
          ? null
          : {
              size: parseFloat(text.fontSize),
              weight: Number(text.fontWeight) || 400,
              italic: text.fontStyle !== "normal",
              color: hex(text.color),
              align:
                align === "center"
                  ? "center"
                  : align === "right" || align === "end"
                    ? "right"
                    : "left",
            },
      fill: own !== null && (kind === "note" || kind === "shape") ? hex(own.backgroundColor) : null,
      radius:
        own !== null && kind === "shape" && !own.borderTopLeftRadius.includes("%")
          ? parseFloat(own.borderTopLeftRadius) || 0
          : null,
      background: hex(getComputedStyle(section).backgroundColor),
    });
  };
  const commit = () => {
    const html = serialize();
    if (html.length > config.htmlMax) say({ type: "full" });
    else say({ type: "section", html });
    report();
    draw();
  };
  const select = (els: ReadonlyArray<Element>) => {
    selected = els.slice();
    report();
    draw();
  };

  const draw = () => {
    root.textContent = "";
    const o = origin();
    const px = 1 / scale;
    const layer = (css: string) => {
      const div = document.createElement("div");
      div.style.cssText = "position:fixed;box-sizing:border-box;" + css;
      root.appendChild(div);
      return div;
    };
    const outline = (el: Element, weight: number) => {
      const f = frameOf(el);
      const div = layer("");
      div.style.left = o.x + f.x + "px";
      div.style.top = o.y + f.y + "px";
      div.style.width = f.w + "px";
      div.style.height = f.h + "px";
      div.style.transformOrigin = f.ox + "px " + f.oy + "px";
      div.style.transform = "matrix(" + f.m.join(",") + ")";
      div.style.border = weight * px + "px solid " + color;
    };
    if (
      hovered !== null &&
      gesture === null &&
      !selected.includes(hovered) &&
      hovered.isConnected
    ) {
      outline(hovered, 1.5);
    }
    for (const el of selected) if (el.isConnected) outline(el, editing === null ? 1.5 : 1);
    const box = unionOf(selected.filter((el) => el.isConnected));
    if (box !== null && selected.length > 1) {
      const div = layer("");
      div.style.left = o.x + box.l + "px";
      div.style.top = o.y + box.t + "px";
      div.style.width = box.r - box.l + "px";
      div.style.height = box.b - box.t + "px";
      div.style.border = px + "px solid " + color;
    }
    const one = selected.length === 1 ? selected[0] : undefined;
    if (one !== undefined && one.isConnected && editing === null && gesture?.kind !== "move") {
      const f = frameOf(one);
      const size = 8 * px;
      for (const handle of HANDLES) {
        const at = handlePoint(f, handle);
        const div = layer("background:#fff;border-radius:" + 1.5 * px + "px");
        div.style.left = o.x + at.x - size / 2 + "px";
        div.style.top = o.y + at.y - size / 2 + "px";
        div.style.width = size + "px";
        div.style.height = size + "px";
        div.style.border = px + "px solid " + color;
      }
    }
    if (box !== null && editing === null) {
      const label = layer(
        "white-space:nowrap;transform:translateX(-50%);font-family:system-ui,sans-serif;font-weight:600;line-height:1.5",
      );
      label.textContent = Math.round(box.r - box.l) + " × " + Math.round(box.b - box.t);
      label.style.left = o.x + (box.l + box.r) / 2 + "px";
      label.style.top = o.y + box.b + 8 * px + "px";
      label.style.fontSize = 11 * px + "px";
      label.style.padding = "0 " + 5 * px + "px";
      label.style.borderRadius = 4 * px + "px";
      label.style.background = color;
      label.style.color = ink;
    }
    for (const guide of guides) {
      const line = layer("");
      line.style.background = color;
      if (guide.x !== undefined) {
        line.style.left = o.x + guide.x - px / 2 + "px";
        line.style.top = o.y + guide.from + "px";
        line.style.width = px + "px";
        line.style.height = guide.to - guide.from + "px";
      } else if (guide.y !== undefined) {
        line.style.left = o.x + guide.from + "px";
        line.style.top = o.y + guide.y - px / 2 + "px";
        line.style.width = guide.to - guide.from + "px";
        line.style.height = px + "px";
      }
    }
    if (gesture?.kind === "marquee") {
      const { from, to } = gesture;
      const div = layer("");
      div.style.left = o.x + Math.min(from.x, to.x) + "px";
      div.style.top = o.y + Math.min(from.y, to.y) + "px";
      div.style.width = Math.abs(to.x - from.x) + "px";
      div.style.height = Math.abs(to.y - from.y) + "px";
      div.style.border = px + "px solid " + color;
      div.style.background = "color-mix(in srgb, " + color + " 12%, transparent)";
    }
  };

  const handleAt = (at: { x: number; y: number }): string | null => {
    const one = selected.length === 1 ? selected[0] : undefined;
    if (one === undefined || editing !== null) return null;
    const f = frameOf(one);
    const reach = 7 / scale;
    for (const handle of HANDLES) {
      const p = handlePoint(f, handle);
      if (Math.abs(p.x - at.x) <= reach && Math.abs(p.y - at.y) <= reach) return handle;
    }
    return null;
  };
  const cursorOf = (handle: string) =>
    handle === "n" || handle === "s"
      ? "ns-resize"
      : handle === "e" || handle === "w"
        ? "ew-resize"
        : handle === "nw" || handle === "se"
          ? "nwse-resize"
          : "nesw-resize";
  const setCursor = (cursor: string) => {
    if (document.documentElement.style.cursor !== cursor) {
      document.documentElement.style.cursor = cursor;
    }
  };

  /** Snaps a moving box to the slide's middle and edges and to the other elements' lines. */
  const snap = (box: Box, dx: number, dy: number) => {
    const reach = Math.max(6, 4 / scale);
    type Line = { at: number; lo: number; hi: number };
    const xs: Array<Line> = [0, W / 2, W].map((at) => ({ at, lo: 0, hi: H }));
    const ys: Array<Line> = [0, H / 2, H].map((at) => ({ at, lo: 0, hi: W }));
    for (const el of items()) {
      if (selected.includes(el)) continue;
      const other = boxOf(el);
      for (const at of [other.l, (other.l + other.r) / 2, other.r])
        xs.push({ at, lo: other.t, hi: other.b });
      for (const at of [other.t, (other.t + other.b) / 2, other.b])
        ys.push({ at, lo: other.l, hi: other.r });
    }
    const nearest = (lo: number, hi: number, lines: ReadonlyArray<Line>) => {
      let best: { diff: number; line: Line } | null = null;
      for (const value of [lo, (lo + hi) / 2, hi]) {
        for (const line of lines) {
          const diff = line.at - value;
          if (Math.abs(diff) <= reach && (best === null || Math.abs(diff) < Math.abs(best.diff))) {
            best = { diff, line };
          }
        }
      }
      return best;
    };
    const x = nearest(box.l + dx, box.r + dx, xs);
    const y = nearest(box.t + dy, box.b + dy, ys);
    const sx = dx + (x?.diff ?? 0);
    const sy = dy + (y?.diff ?? 0);
    guides = [];
    if (x !== null) {
      guides.push({
        x: x.line.at,
        from: Math.min(x.line.lo, box.t + sy),
        to: Math.max(x.line.hi, box.b + sy),
      });
    }
    if (y !== null) {
      guides.push({
        y: y.line.at,
        from: Math.min(y.line.lo, box.l + sx),
        to: Math.max(y.line.hi, box.r + sx),
      });
    }
    return { dx: sx, dy: sy };
  };

  const startEditing = (el: Element, block: HTMLElement, at?: { x: number; y: number }) => {
    selected = [el];
    hovered = null;
    editing = {
      root: el,
      block,
      before: block.getAttribute("contenteditable"),
      html: block.innerHTML,
    };
    try {
      block.contentEditable = "plaintext-only";
    } catch {
      block.contentEditable = "true";
    }
    block.focus({ preventScroll: true });
    const selection = window.getSelection();
    let range: Range | null = null;
    if (at !== undefined && typeof document.caretRangeFromPoint === "function") {
      range = document.caretRangeFromPoint(at.x, at.y);
    }
    if (range === null || !block.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(block);
    }
    selection?.removeAllRanges();
    selection?.addRange(range);
    report();
    draw();
  };
  const stopEditing = () => {
    if (editing === null) return;
    const { block, before, html } = editing;
    editing = null;
    if (before === null) block.removeAttribute("contenteditable");
    else block.setAttribute("contenteditable", before);
    block.blur();
    window.getSelection()?.removeAllRanges();
    if (block.innerHTML !== html) commit();
    else {
      report();
      draw();
    }
  };

  const remove = () => {
    if (selected.length === 0) return;
    for (const el of selected) el.remove();
    selected = [];
    commit();
  };
  const duplicate = () => {
    if (selected.length === 0) return;
    const copies = selected.map((el) => {
      const copy = el.cloneNode(true);
      if (!(copy instanceof Element)) return el;
      el.after(copy);
      const at = pin(copy);
      const style = styleOf(copy);
      if (style !== null) {
        style.left = Math.round(at.left + 24) + "px";
        style.top = Math.round(at.top + 24) + "px";
      }
      return copy;
    });
    selected = copies;
    commit();
  };
  const order = (to: string) => {
    if (selected.length === 0) return;
    const visual = (el: Element | null, forward: boolean): Element | null => {
      let next = el;
      while (next !== null && SKIP.test(next.tagName)) {
        next = forward ? next.nextElementSibling : next.previousElementSibling;
      }
      return next;
    };
    const ordered = items().filter((el) => selected.includes(el));
    if (to === "forward") {
      for (const el of ordered.reverse()) {
        const next = visual(el.nextElementSibling, true);
        if (next !== null && !selected.includes(next)) next.after(el);
      }
    } else if (to === "backward") {
      for (const el of ordered) {
        const previous = visual(el.previousElementSibling, false);
        if (previous !== null && !selected.includes(previous)) previous.before(el);
      }
    } else if (to === "front") {
      for (const el of ordered) section.appendChild(el);
    } else if (to === "back") {
      const first = items()[0];
      for (const el of ordered) if (first !== undefined && el !== first) first.before(el);
    }
    commit();
  };
  const nudge = (dx: number, dy: number) => {
    if (selected.length === 0) return;
    for (const el of selected) {
      const at = pin(el);
      const style = styleOf(el);
      if (style === null) continue;
      style.left = Math.round(at.left + dx) + "px";
      style.top = Math.round(at.top + dy) + "px";
    }
    draw();
    window.clearTimeout(nudgeTimer);
    nudgeTimer = window.setTimeout(commit, 400);
  };
  const strip = (el: Element) => {
    for (const script of Array.from(el.querySelectorAll("script"))) script.remove();
    for (const node of [el, ...Array.from(el.querySelectorAll("*"))]) {
      for (const name of node.getAttributeNames()) {
        if (/^on/i.test(name)) node.removeAttribute(name);
      }
    }
  };
  const insert = (html: string, place: string) => {
    stopEditing();
    const template = document.createElement("template");
    template.innerHTML = html;
    const added = Array.from(template.content.children).filter((el) => el.tagName !== "SCRIPT");
    if (added.length === 0) return;
    for (const el of added) {
      strip(el);
      section.appendChild(el);
    }
    for (const el of added) {
      const at = pin(el);
      const style = styleOf(el);
      if (style === null) continue;
      if (place === "centre") {
        const f = frameOf(el);
        style.left = Math.round(at.left + (W - f.w) / 2 - f.x) + "px";
        style.top = Math.round(at.top + (H - f.h) / 2 - f.y) + "px";
      } else {
        style.left = Math.round(at.left + 24) + "px";
        style.top = Math.round(at.top + 24) + "px";
      }
    }
    selected = added;
    commit();
    const only = added.length === 1 ? added[0] : undefined;
    if (
      place === "centre" &&
      only !== undefined &&
      (kindOf(only) === "text" || kindOf(only) === "note")
    ) {
      const block = textTarget(only);
      if (block !== null) startEditing(only, block);
    }
  };
  const replace = (html: string) => {
    const template = document.createElement("template");
    template.innerHTML = html;
    const next = template.content.firstElementChild;
    if (!(next instanceof HTMLElement) || next.tagName !== "SECTION") return;
    strip(next);
    const kept = selected.map((el) => ({
      index: Array.from(section.children).indexOf(el),
      tag: el.tagName,
    }));
    if (editing !== null) {
      editing = null;
      window.getSelection()?.removeAllRanges();
    }
    window.clearTimeout(nudgeTimer);
    section.replaceWith(next);
    section = next;
    hovered = null;
    selected = kept
      .map(({ index }) => section.children[index])
      .filter((el, index): el is Element => el !== undefined && el.tagName === kept[index]?.tag);
    report();
    draw();
  };
  const copy = () => {
    const html = selected.map((el) => el.outerHTML).join("");
    if (html !== "" && html.length <= config.htmlMax) say({ type: "copy", html });
  };

  /** A key pressed in the frame, or in the editor around it; true when it was ours. */
  const key = (name: string, shift: boolean, mod: boolean): boolean => {
    const letter = name.length === 1 ? name.toLowerCase() : name;
    if (mod && letter === "z") say({ type: shift ? "redo" : "undo" });
    else if (mod && letter === "y") say({ type: "redo" });
    else if (mod && letter === "d") duplicate();
    else if (mod && letter === "c") copy();
    else if (mod && letter === "x") {
      copy();
      remove();
    } else if (mod && letter === "v") say({ type: "paste" });
    else if (mod && letter === "a") select(items());
    else if (mod && letter === "]") order(shift ? "front" : "forward");
    else if (mod && letter === "[") order(shift ? "back" : "backward");
    else if (mod) return false;
    else if (name === "Escape") {
      if (selected.length === 0) return false;
      select([]);
    } else if (name === "Delete" || name === "Backspace") remove();
    else if (name === "ArrowLeft") nudge(shift ? -10 : -1, 0);
    else if (name === "ArrowRight") nudge(shift ? 10 : 1, 0);
    else if (name === "ArrowUp") nudge(0, shift ? -10 : -1);
    else if (name === "ArrowDown") nudge(0, shift ? 10 : 1);
    else if (name === "Enter") {
      const one = selected.length === 1 ? selected[0] : undefined;
      const block = one === undefined ? null : textTarget(one);
      if (one === undefined || block === null) return false;
      startEditing(one, block);
    } else return false;
    return true;
  };

  const applyStyle = (change: Readonly<Record<string, unknown>>) => {
    const text = (name: string, test: (value: unknown) => boolean) =>
      test(change[name]) ? change[name] : undefined;
    const isColor = (value: unknown) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
    const isSize = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 2000;
    const background = text("background", isColor);
    if (selected.length === 0) {
      if (typeof background === "string") {
        section.style.backgroundColor = background;
        commit();
      }
      return;
    }
    const size = text("size", isSize);
    const weight = text("weight", (value) => value === 400 || value === 600 || value === 700);
    const italic = text("italic", (value) => typeof value === "boolean");
    const ink = text("color", isColor);
    const align = text(
      "align",
      (value) => value === "left" || value === "center" || value === "right",
    );
    const fill = text("fill", isColor);
    const radius = text(
      "radius",
      (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 2000,
    );
    const restyle = (
      holders: ReadonlyArray<HTMLElement>,
      blocks: ReadonlyArray<HTMLElement>,
      main: HTMLElement | null,
    ) => {
      // A new size scales every line by as much as the main one changes, so a name line stays
      // smaller than its note.
      const from = main === null ? 0 : parseFloat(getComputedStyle(main).fontSize);
      const sizes = holders.map((holder) => parseFloat(getComputedStyle(holder).fontSize));
      holders.forEach((holder, at) => {
        if (typeof size === "number") {
          const own = sizes[at] ?? from;
          const next = from > 0 && own > 0 ? (own * size) / from : size;
          holder.style.fontSize = Math.max(1, Math.round(next)) + "px";
        }
        if (typeof weight === "number") holder.style.fontWeight = String(weight);
        if (typeof italic === "boolean") holder.style.fontStyle = italic ? "italic" : "normal";
        if (typeof ink === "string") holder.style.color = ink;
      });
      if (typeof align === "string") for (const block of blocks) block.style.textAlign = align;
    };
    if (editing !== null) {
      const { block } = editing;
      const run = selectedRun(block);
      if (run !== null && (size ?? weight ?? italic ?? ink) !== undefined) {
        const span = document.createElement("span");
        span.appendChild(run.extractContents());
        run.insertNode(span);
        const range = document.createRange();
        range.selectNodeContents(span);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
        restyle([span, ...textHolders(span).filter((holder) => holder !== span)], [], span);
        if (typeof align === "string") block.style.textAlign = align;
      } else {
        restyle(
          [block, ...textHolders(block).filter((holder) => holder !== block)],
          [block],
          block,
        );
      }
      commit();
      return;
    }
    for (const el of selected) {
      const style = styleOf(el);
      if (style === null) continue;
      const holders = textHolders(el);
      if (holders.length > 0) {
        restyle(
          holders,
          [
            ...new Set(
              holders.map((holder) => blockOf(holder, el)).filter((block) => block !== null),
            ),
          ],
          textTarget(el),
        );
      }
      const kind = kindOf(el);
      if (typeof fill === "string" && (kind === "note" || kind === "shape"))
        style.background = fill;
      if (typeof radius === "number" && kind === "shape")
        style.borderRadius = Math.round(radius) + "px";
    }
    commit();
  };

  window.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target instanceof Node ? event.target : null;
      if (editing !== null && target !== null && editing.block.contains(target)) return;
      event.preventDefault();
      window.focus();
      if (event.button !== 0) return;
      stopEditing();
      const at = toSlide(event);
      const handle = handleAt(at);
      const one = selected[0];
      if (
        handle !== null &&
        one !== undefined &&
        (one instanceof HTMLElement || one instanceof SVGElement)
      ) {
        const kind = kindOf(one);
        const textual = kind === "text" || kind === "note";
        const pinned = pin(one);
        const computed = getComputedStyle(one);
        const f = frameOf(one);
        const [a = 1, b = 0, c = 0, d = 1] = f.m;
        const det = a * d - b * c || 1;
        gesture = {
          kind: "resize",
          el: one,
          handle,
          start: at,
          inverse: [d / det, -b / det, -c / det, a / det],
          left: pinned.left,
          top: pinned.top,
          w: parseFloat(computed.width) || f.w,
          h: parseFloat(computed.height) || f.h,
          anchor: point(
            f,
            handle.includes("e") ? 0 : handle.includes("w") ? f.w : f.w / 2,
            textual ? 0 : handle.includes("s") ? 0 : handle.includes("n") ? f.h : f.h / 2,
          ),
          textual,
          image: kind === "image",
        };
        document.documentElement.setPointerCapture(event.pointerId);
        return;
      }
      const el = hitAt(event.clientX, event.clientY);
      if (el === null) {
        if (!event.shiftKey) selected = [];
        gesture = { kind: "marquee", from: at, to: at, base: selected.slice() };
        document.documentElement.setPointerCapture(event.pointerId);
        report();
        draw();
        return;
      }
      if (event.shiftKey) {
        if (selected.includes(el)) {
          select(selected.filter((other) => other !== el));
          return;
        }
        selected = [...selected, el];
      } else if (!selected.includes(el)) selected = [el];
      report();
      const box = unionOf(selected);
      if (box === null) return;
      gesture = {
        kind: "move",
        start: at,
        moved: false,
        box,
        items: selected.map((item) => ({ el: item, left: 0, top: 0 })),
      };
      document.documentElement.setPointerCapture(event.pointerId);
      draw();
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      const at = toSlide(event);
      if (gesture === null) {
        if (editing !== null) return;
        const handle = handleAt(at);
        setCursor(handle === null ? "default" : cursorOf(handle));
        const over = handle === null ? hitAt(event.clientX, event.clientY) : null;
        if (over !== hovered) {
          hovered = over;
          draw();
        }
        return;
      }
      if (gesture.kind === "move") {
        let dx = at.x - gesture.start.x;
        let dy = at.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) < 3 / scale) return;
          gesture.moved = true;
          for (const item of gesture.items) Object.assign(item, pin(item.el));
          setCursor("move");
        }
        if (event.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        ({ dx, dy } = event.altKey ? { dx, dy } : snap(gesture.box, dx, dy));
        for (const item of gesture.items) {
          const style = styleOf(item.el);
          if (style === null) continue;
          style.left = Math.round(item.left + dx) + "px";
          style.top = Math.round(item.top + dy) + "px";
        }
        draw();
      } else if (gesture.kind === "resize") {
        const g = gesture;
        const dx = at.x - g.start.x;
        const dy = at.y - g.start.y;
        const [ia = 1, ib = 0, ic = 0, id = 1] = g.inverse;
        const lx = ia * dx + ic * dy;
        const ly = ib * dx + id * dy;
        let dw = g.handle.includes("e") ? lx : g.handle.includes("w") ? -lx : 0;
        let dh = g.handle.includes("s") ? ly : g.handle.includes("n") ? -ly : 0;
        if (g.image && g.handle.length === 2) {
          const ratio = g.w / g.h || 1;
          if (Math.abs(dw) >= Math.abs(dh * ratio)) dh = (g.w + dw) / ratio - g.h;
          else dw = (g.h + dh) * ratio - g.w;
        }
        const style = g.el.style;
        style.width = Math.max(8, Math.round(g.w + dw)) + "px";
        if (!g.textual && dh !== 0) style.height = Math.max(8, Math.round(g.h + dh)) + "px";
        style.left = g.left + "px";
        style.top = g.top + "px";
        const f = frameOf(g.el);
        const now = point(
          f,
          g.handle.includes("e") ? 0 : g.handle.includes("w") ? f.w : f.w / 2,
          g.textual ? 0 : g.handle.includes("s") ? 0 : g.handle.includes("n") ? f.h : f.h / 2,
        );
        style.left = Math.round(g.left + g.anchor.x - now.x) + "px";
        style.top = Math.round(g.top + g.anchor.y - now.y) + "px";
        draw();
      } else {
        const marquee = gesture;
        marquee.to = at;
        const l = Math.min(marquee.from.x, at.x);
        const r = Math.max(marquee.from.x, at.x);
        const t = Math.min(marquee.from.y, at.y);
        const b = Math.max(marquee.from.y, at.y);
        const inside = items().filter((el) => {
          const box = boxOf(el);
          if (marquee.base.includes(el)) return false;
          if (isBackdrop(el)) return box.l >= l && box.r <= r && box.t >= t && box.b <= b;
          return box.l < r && box.r > l && box.t < b && box.b > t;
        });
        selected = [...marquee.base, ...inside];
        draw();
      }
    },
    true,
  );
  const finish = () => {
    const done = gesture;
    gesture = null;
    guides = [];
    setCursor("default");
    if (done === null) return;
    if ((done.kind === "move" && done.moved) || done.kind === "resize") commit();
    else {
      report();
      draw();
    }
  };
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointercancel", finish, true);
  window.addEventListener(
    "dblclick",
    (event) => {
      event.preventDefault();
      const el = hitAt(event.clientX, event.clientY) ?? hitAt(event.clientX, event.clientY, true);
      if (el === null) return;
      if (!selected.includes(el)) {
        select([el]);
        if (isBackdrop(el)) return;
      }
      const under = document.elementFromPoint(event.clientX, event.clientY);
      let block = under === null ? null : blockOf(under, el);
      if (block !== null && block.innerText.trim() === "") block = null;
      if (block !== null && block.closest("svg") !== null) block = null;
      block ??= textTarget(el);
      if (block === null) return;
      startEditing(el, block, { x: event.clientX, y: event.clientY });
    },
    true,
  );
  for (const type of ["click", "auxclick", "contextmenu", "submit", "dragstart"]) {
    window.addEventListener(
      type,
      (event) => {
        const target = event.target instanceof Node ? event.target : null;
        if (
          editing !== null &&
          target !== null &&
          editing.block.contains(target) &&
          type === "click"
        )
          return;
        event.preventDefault();
      },
      true,
    );
  }
  window.addEventListener(
    "paste",
    (event) => {
      event.preventDefault();
      if (editing === null) return;
      const text = event.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    },
    true,
  );
  window.addEventListener("input", () => draw(), true);
  document.addEventListener("selectionchange", () => {
    if (editing !== null) report();
  });
  window.addEventListener(
    "keydown",
    (event) => {
      if (editing !== null) {
        if (event.key === "Escape") {
          event.preventDefault();
          stopEditing();
        }
        return;
      }
      if (key(event.key, event.shiftKey, event.ctrlKey || event.metaKey)) event.preventDefault();
    },
    true,
  );
  window.addEventListener("load", () => draw(), true);
  void document.fonts.ready.then(() => {
    draw();
    report();
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null) return;
    const said: Readonly<Record<string, unknown>> = { ...data };
    if (said.source !== config.source) return;
    const html =
      typeof said.html === "string" && said.html.length <= config.htmlMax ? said.html : null;
    if (said.type === "view") {
      if (typeof said.scale === "number" && Number.isFinite(said.scale) && said.scale > 0.01) {
        scale = Math.min(said.scale, 8);
      }
      if (typeof said.color === "string" && said.color.length < 200) color = said.color;
      if (typeof said.ink === "string" && said.ink.length < 200) ink = said.ink;
      draw();
    } else if (said.type === "style" && typeof said.change === "object" && said.change !== null) {
      applyStyle({ ...said.change });
    } else if (said.type === "insert" && html !== null) {
      insert(html, said.place === "centre" ? "centre" : "offset");
    } else if (said.type === "section" && html !== null) {
      replace(html);
    } else if (said.type === "order" && typeof said.to === "string") {
      stopEditing();
      order(said.to);
    } else if (said.type === "key" && typeof said.key === "string" && said.key.length <= 20) {
      if (editing !== null) {
        if (said.key === "Escape") stopEditing();
        return;
      }
      key(said.key, said.shift === true, said.mod === true);
    } else if (said.type === "select" && Array.isArray(said.indexes)) {
      stopEditing();
      const all = items();
      select(
        said.indexes
          .filter((index): index is number => typeof index === "number")
          .map((index) => all[index])
          .filter((el): el is Element => el !== undefined),
      );
    }
  });
  document.documentElement.appendChild(host);
  say({ type: "ready" });
}
