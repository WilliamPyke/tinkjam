import type { SlideCropKit, SlideRect } from "./slideCrop.logic";

type Point = { x: number; y: number };
type Frame = {
  x: number;
  y: number;
  w: number;
  h: number;
  m: Array<number>;
  ox: number;
  oy: number;
};

/** What the slide editor's frame lends the media tools. */
export interface SlideMediaHost {
  readonly selected: () => ReadonlyArray<Element>;
  readonly select: (els: ReadonlyArray<Element>) => void;
  readonly kindOf: (el: Element) => string;
  readonly isLocked: (el: Element) => boolean;
  readonly pin: (el: Element) => { left: number; top: number };
  readonly frameOf: (el: Element) => Frame;
  readonly point: (f: Frame, x: number, y: number) => Point;
  readonly origin: () => Point;
  readonly toSlide: (event: { clientX: number; clientY: number }) => Point;
  readonly commit: () => void;
  readonly report: () => void;
  readonly draw: () => void;
  readonly scale: () => number;
  readonly color: () => string;
  readonly setCursor: (cursor: string) => void;
}

/**
 * Images, icons and videos inside the slide editor's frame: cropping (a mode with its own frame
 * and picture to drag), the picture's shape, descriptions for screen readers and a video's
 * settings. Stringified into the frame with `slideEditPage`, so it uses nothing outside itself and
 * its arguments; that page calls these hooks at the points named.
 */
export function slideMediaFrame(host: SlideMediaHost, crops: SlideCropKit) {
  const VIDEO = "data-tj-video";
  const AUTOPLAY = "data-tj-autoplay";
  const ICON = "data-tj-icon";
  const ON_IMAGE = /^(src|alt|srcset|sizes|loading|decoding|crossorigin|referrerpolicy)$/i;
  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const LEAST = 16;
  const ZOOM_MOST = 5;
  const ROUNDED = "32px";
  let cropping: {
    el: HTMLElement;
    img: HTMLImageElement;
    before: Element;
    aspect: number;
    frame: SlideRect;
    picture: SlideRect;
  } | null = null;
  let drag: {
    handle: string | null;
    start: Point;
    frame: SlideRect;
    picture: SlideRect;
    inverse: Array<number>;
  } | null = null;

  const only = () => {
    const list = host.selected();
    return list.length === 1 ? (list[0] ?? null) : null;
  };
  const imageIn = (el: Element): HTMLImageElement | null =>
    el instanceof HTMLImageElement
      ? el
      : el.children.length === 1 && el.firstElementChild instanceof HTMLImageElement
        ? el.firstElementChild
        : null;
  const isWrapper = (el: Element): el is HTMLElement =>
    el instanceof HTMLElement && el.hasAttribute(crops.ATTR) && imageIn(el) !== null;
  const isCropped = (el: Element) =>
    isWrapper(el) && crops.parse(el.getAttribute(crops.ATTR)) !== null;
  const croppable = (el: Element) =>
    host.kindOf(el) === "image" && (el instanceof HTMLImageElement || isWrapper(el));
  const fitOf = (img: HTMLImageElement) =>
    getComputedStyle(img).objectFit === "contain" ? "contain" : "cover";
  const aspectOf = (img: HTMLImageElement): number | null => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) return img.naturalWidth / img.naturalHeight;
    return img.offsetWidth > 0 && img.offsetHeight > 0 ? img.offsetWidth / img.offsetHeight : null;
  };
  const r = (value: number) => Math.round(value);

  /** Lays the picture out in a cropped box again, for the box's size now and its fit. */
  const relayout = (el: Element) => {
    if (!isWrapper(el)) return;
    const img = imageIn(el);
    const crop = crops.parse(el.getAttribute(crops.ATTR));
    const aspect = img === null ? null : aspectOf(img);
    if (img === null || crop === null || aspect === null) return;
    const box = { w: el.clientWidth, h: el.clientHeight };
    if (box.w <= 0 || box.h <= 0) return;
    Object.assign(img.style, crops.imageStyle(crops.pictureIn(aspect, crop, box, fitOf(img)), box));
  };

  /** A plain image as a box with the picture inside, showing what it showed. Not committed. */
  const wrap = (img: HTMLImageElement): HTMLElement | null => {
    const aspect = aspectOf(img);
    if (aspect === null) return null;
    host.pin(img);
    const computed = getComputedStyle(img);
    const fit = computed.objectFit === "contain" ? "contain" : "cover";
    const [px = "50%", py = "50%"] = computed.objectPosition.split(" ");
    const percent = (value: string) => (value.endsWith("%") ? parseFloat(value) || 0 : 50);
    const crop = crops.shownNow(aspect, { w: img.clientWidth, h: img.clientHeight }, fit, {
      x: percent(px),
      y: percent(py),
    });
    const box = document.createElement("div");
    for (const name of img.getAttributeNames()) {
      if (ON_IMAGE.test(name)) continue;
      box.setAttribute(name, img.getAttribute(name) ?? "");
      img.removeAttribute(name);
    }
    box.style.removeProperty("object-fit");
    box.style.removeProperty("object-position");
    box.style.overflow = "hidden";
    if (box.style.position === "") box.style.position = "absolute";
    img.setAttribute(
      "style",
      "position:absolute;margin:0;max-width:none;max-height:none;object-fit:" + fit,
    );
    img.replaceWith(box);
    box.appendChild(img);
    box.setAttribute(crops.ATTR, crops.attr(crop));
    relayout(box);
    return box;
  };

  /** A cropped box as a plain image again, the whole picture at the box's width. Not committed. */
  const unwrap = (box: HTMLElement): HTMLImageElement | null => {
    const img = imageIn(box);
    if (img === null || img === box) return null;
    const aspect = aspectOf(img);
    const width = box.clientWidth;
    const fit = fitOf(img);
    img.removeAttribute("style");
    for (const name of box.getAttributeNames()) {
      if (name === crops.ATTR) continue;
      img.setAttribute(name, box.getAttribute(name) ?? "");
    }
    img.style.removeProperty("overflow");
    img.style.objectFit = fit;
    if (aspect !== null && width > 0) {
      const extra = box.offsetHeight - box.clientHeight;
      img.style.height =
        r(width / aspect + (getComputedStyle(box).boxSizing === "border-box" ? extra : 0)) + "px";
    }
    box.replaceWith(img);
    return img;
  };

  /** A cropped box's padding box on the slide (in its parent's pixels) and its picture's place. */
  const stateOf = (box: HTMLElement, img: HTMLImageElement, aspect: number) => {
    const at = host.pin(box);
    const frame = { x: at.left + box.clientLeft, y: at.top + box.clientTop };
    const size = { w: box.clientWidth, h: box.clientHeight };
    const crop = crops.parse(box.getAttribute(crops.ATTR)) ?? { x: 0, y: 0, w: 1, h: 1 };
    const inside = crops.pictureIn(aspect, crop, size, fitOf(img));
    return {
      frame: { ...frame, ...size },
      picture: { x: frame.x + inside.x, y: frame.y + inside.y, w: inside.w, h: inside.h },
    };
  };
  /** Puts a box at `frame` and its picture at `picture`. */
  const place = (box: HTMLElement, img: HTMLImageElement, frame: SlideRect, picture: SlideRect) => {
    const style = box.style;
    const outer = getComputedStyle(box).boxSizing === "border-box";
    style.left = r(frame.x - box.clientLeft) + "px";
    style.top = r(frame.y - box.clientTop) + "px";
    style.width = r(frame.w + (outer ? box.offsetWidth - box.clientWidth : 0)) + "px";
    style.height = r(frame.h + (outer ? box.offsetHeight - box.clientHeight : 0)) + "px";
    Object.assign(
      img.style,
      crops.imageStyle(
        { x: picture.x - frame.x, y: picture.y - frame.y, w: picture.w, h: picture.h },
        frame,
      ),
    );
  };
  const rounded = (rect: SlideRect): SlideRect => ({
    x: r(rect.x),
    y: r(rect.y),
    w: Math.max(1, r(rect.w)),
    h: Math.max(1, r(rect.h)),
  });

  const start = (target: Element | null = only()) => {
    if (cropping !== null || target === null || host.isLocked(target) || !croppable(target)) {
      return false;
    }
    const before = target.cloneNode(true);
    if (!(before instanceof Element)) return false;
    const box =
      target instanceof HTMLImageElement ? wrap(target) : isWrapper(target) ? target : null;
    const img = box === null ? null : imageIn(box);
    const aspect = img === null ? null : aspectOf(img);
    if (box === null || img === null || aspect === null) return false;
    const state = stateOf(box, img, aspect);
    img.style.objectFit = "cover";
    const now = {
      el: box,
      img,
      before,
      aspect,
      frame: state.frame,
      picture: crops.covering(state.frame, state.picture),
    };
    cropping = now;
    place(box, img, now.frame, now.picture);
    host.select([box]);
    return true;
  };
  /** Keeps the crop as it stands in the box's markup, out of crop mode. */
  const settle = () => {
    const now = cropping;
    cropping = null;
    drag = null;
    if (now === null || !now.el.isConnected) return false;
    now.el.setAttribute(crops.ATTR, crops.attr(crops.cropOf(now.frame, now.picture)));
    relayout(now.el);
    return true;
  };
  const done = () => {
    if (settle()) host.commit();
  };
  const cancel = () => {
    const now = cropping;
    cropping = null;
    drag = null;
    if (now === null) return;
    if (now.el.isConnected) {
      now.el.replaceWith(now.before);
      host.select([now.before]);
    } else {
      host.report();
      host.draw();
    }
  };
  const reset = () => {
    if (cropping !== null) cancel();
    const target = only();
    if (target === null || !isWrapper(target) || host.isLocked(target)) return;
    const img = unwrap(target);
    if (img === null) return;
    host.select([img]);
    host.commit();
  };
  const zoom = (to: number) => {
    if (cropping === null) return;
    cropping.picture = crops.zoomed(cropping.frame, cropping.picture, Math.min(ZOOM_MOST, to));
    place(cropping.el, cropping.img, cropping.frame, cropping.picture);
    host.report();
    host.draw();
  };
  const shape = (to: string) => {
    const target = cropping?.el ?? only();
    if (target === null || host.isLocked(target) || host.kindOf(target) !== "image") return;
    if (to === "circle" && croppable(target)) {
      const box =
        cropping?.el ??
        (target instanceof HTMLImageElement ? wrap(target) : isWrapper(target) ? target : null);
      const img = box === null ? null : imageIn(box);
      const aspect = img === null ? null : aspectOf(img);
      if (box !== null && img !== null && aspect !== null) {
        const state = cropping ?? stateOf(box, img, aspect);
        const frame = rounded(crops.squareIn(state.frame));
        if (cropping !== null) cropping.frame = frame;
        else box.setAttribute(crops.ATTR, crops.attr(crops.cropOf(frame, state.picture)));
        place(box, img, frame, cropping?.picture ?? state.picture);
        box.style.borderRadius = "50%";
        if (cropping === null) host.select([box]);
      }
    } else if (target instanceof HTMLElement) {
      target.style.borderRadius = to === "rounded" ? ROUNDED : to === "circle" ? "50%" : "";
      const img = imageIn(target);
      if (img !== null && img !== target) img.style.removeProperty("border-radius");
    }
    if (cropping === null) host.commit();
    else {
      host.report();
      host.draw();
    }
  };
  const describe = (text: string) => {
    const target = only();
    if (target === null) return;
    const kind = host.kindOf(target);
    if (kind === "image") {
      imageIn(target)?.setAttribute("alt", text);
    } else if (kind === "icon") {
      if (text === "") {
        target.removeAttribute("role");
        target.removeAttribute("aria-label");
        target.setAttribute("aria-hidden", "true");
      } else {
        target.setAttribute("role", "img");
        target.setAttribute("aria-label", text);
        target.removeAttribute("aria-hidden");
      }
    } else if (kind === "video") {
      target.setAttribute("role", "img");
      target.setAttribute("aria-label", text === "" ? "Video" : text);
    } else return;
    host.commit();
  };

  /** A change from the Design panel this part makes; true when it was one. */
  const style = (change: Readonly<Record<string, unknown>>): boolean => {
    const { crop, cropZoom, shape: to, alt, autoplay } = change;
    if (crop === "start") start();
    else if (crop === "done") done();
    else if (crop === "cancel") cancel();
    else if (crop === "reset") reset();
    else if (typeof cropZoom === "number" && Number.isFinite(cropZoom)) zoom(cropZoom);
    else if (to === "rectangle" || to === "rounded" || to === "circle") shape(to);
    else if (typeof alt === "string" && alt.length <= 1000) {
      describe(alt.replace(/[\p{Cc}]+/gu, " ").trim());
    } else if (typeof autoplay === "boolean") {
      const target = only();
      if (target === null || !target.hasAttribute(VIDEO)) return true;
      if (autoplay) target.setAttribute(AUTOPLAY, "");
      else target.removeAttribute(AUTOPLAY);
      host.commit();
    } else return false;
    return true;
  };

  /** What the Design panel shows about the selected image, icon or video. */
  const report = () => {
    if (cropping !== null && (!cropping.el.isConnected || only() !== cropping.el)) {
      // Something else was picked mid-crop: the crop stands, saved once this report is out.
      if (settle()) window.setTimeout(() => host.commit(), 0);
    }
    const one = only();
    const kind = one === null ? null : host.kindOf(one);
    if (one === null || (kind !== "image" && kind !== "icon" && kind !== "video")) {
      return { media: null };
    }
    const radius = getComputedStyle(one).borderTopLeftRadius;
    return {
      media: {
        alt:
          kind === "image"
            ? (imageIn(one)?.getAttribute("alt") ?? "")
            : kind === "icon"
              ? (one.getAttribute("aria-label") ?? "")
              : (one.getAttribute("aria-label") ?? "").replace(/^Video$/, ""),
        crop:
          kind !== "image"
            ? null
            : {
                can: croppable(one) && !host.isLocked(one),
                cropped: isCropped(one),
                cropping: cropping !== null,
                zoom:
                  cropping === null
                    ? 1
                    : Math.round(crops.zoomOf(cropping.frame, cropping.picture) * 100) / 100,
              },
        shape:
          kind === "video" || kind === "image"
            ? radius.includes("%") && parseFloat(radius) >= 50
              ? "circle"
              : parseFloat(radius) > 0
                ? "rounded"
                : "rectangle"
            : null,
        video:
          kind === "video"
            ? {
                address: (one.getAttribute(VIDEO) ?? "").slice(0, 2100),
                autoplay: one.hasAttribute(AUTOPLAY),
              }
            : null,
        icon: kind === "icon" ? (one.getAttribute(ICON) ?? "").slice(0, 60) : null,
      },
    };
  };

  const inverseOf = (m: Array<number>) => {
    const [a = 1, b = 0, c = 0, d = 1] = m;
    const det = a * d - b * c || 1;
    return [d / det, -b / det, -c / det, a / det];
  };
  /** The frame and picture in the box's own (unrotated) pixels, from its border box's corner. */
  const local = () => {
    if (cropping === null) return null;
    const { el, frame, picture } = cropping;
    const shift = { x: el.clientLeft - frame.x, y: el.clientTop - frame.y };
    return {
      frame: { x: el.clientLeft, y: el.clientTop, w: frame.w, h: frame.h },
      picture: { x: picture.x + shift.x, y: picture.y + shift.y, w: picture.w, h: picture.h },
    };
  };
  const handleSpot = (rect: SlideRect, handle: string) => ({
    x: rect.x + (handle.includes("w") ? 0 : handle.includes("e") ? rect.w : rect.w / 2),
    y: rect.y + (handle.includes("n") ? 0 : handle.includes("s") ? rect.h : rect.h / 2),
  });
  const aim = (event: { clientX: number; clientY: number }) => {
    const inside = local();
    if (cropping === null || inside === null) return null;
    const f = host.frameOf(cropping.el);
    const at = host.toSlide(event);
    const reach = 8 / host.scale();
    const handle = HANDLES.find((one) => {
      const spot = handleSpot(inside.frame, one);
      const seen = host.point(f, spot.x, spot.y);
      return Math.abs(seen.x - at.x) <= reach && Math.abs(seen.y - at.y) <= reach;
    });
    if (handle !== undefined) return { handle, at, f };
    const [ia = 1, ib = 0, ic = 0, id = 1] = inverseOf(f.m);
    const [, , , , e = 0, g = 0] = f.m;
    const dx = at.x - f.x - f.ox - e;
    const dy = at.y - f.y - f.oy - g;
    const lx = ia * dx + ic * dy + f.ox;
    const ly = ib * dx + id * dy + f.oy;
    const p = inside.picture;
    const over = lx >= p.x && lx <= p.x + p.w && ly >= p.y && ly <= p.y + p.h;
    return over ? { handle: null, at, f } : null;
  };
  const cursorOf = (handle: string | null) =>
    handle === null
      ? "move"
      : handle === "n" || handle === "s"
        ? "ns-resize"
        : handle === "e" || handle === "w"
          ? "ew-resize"
          : handle === "nw" || handle === "se"
            ? "nwse-resize"
            : "nesw-resize";

  /** A press on the slide: crop mode takes it; a press off the picture keeps the crop. */
  const down = (event: PointerEvent) => {
    if (cropping === null) return false;
    const hit = aim(event);
    if (hit === null) {
      done();
      return false;
    }
    drag = {
      handle: hit.handle,
      start: hit.at,
      frame: cropping.frame,
      picture: cropping.picture,
      inverse: inverseOf(hit.f.m),
    };
    document.documentElement.setPointerCapture(event.pointerId);
    return true;
  };
  const move = (event: PointerEvent) => {
    if (cropping === null) return false;
    if (drag === null) {
      const hit = aim(event);
      host.setCursor(hit === null ? "default" : cursorOf(hit.handle));
      return true;
    }
    const at = host.toSlide(event);
    const [ia = 1, ib = 0, ic = 0, id = 1] = drag.inverse;
    const dx = ia * (at.x - drag.start.x) + ic * (at.y - drag.start.y);
    const dy = ib * (at.x - drag.start.x) + id * (at.y - drag.start.y);
    if (drag.handle === null) {
      const p = drag.picture;
      cropping.picture = crops.covering(cropping.frame, { ...p, x: p.x + dx, y: p.y + dy });
    } else {
      cropping.frame = rounded(
        crops.framed(drag.frame, drag.picture, drag.handle, dx, dy, LEAST / host.scale()),
      );
    }
    place(cropping.el, cropping.img, cropping.frame, cropping.picture);
    host.draw();
    return true;
  };
  const up = () => {
    if (drag === null) return false;
    drag = null;
    host.report();
    host.draw();
    return true;
  };
  /** A key while cropping: Enter keeps the crop, Escape drops it, arrows move the picture. */
  const key = (name: string, shift: boolean, mod: boolean) => {
    if (cropping === null) return false;
    if (name === "Enter") done();
    else if (name === "Escape") cancel();
    else if (!mod && name.startsWith("Arrow")) {
      const step = shift ? 10 : 1;
      const p = cropping.picture;
      const dx = name === "ArrowLeft" ? -step : name === "ArrowRight" ? step : 0;
      const dy = name === "ArrowUp" ? -step : name === "ArrowDown" ? step : 0;
      cropping.picture = crops.covering(cropping.frame, { ...p, x: p.x + dx, y: p.y + dy });
      place(cropping.el, cropping.img, cropping.frame, cropping.picture);
      host.draw();
    } else return name === "Delete" || name === "Backspace" || name === "Tab";
    return true;
  };
  /** A double-click on an image starts cropping it. */
  const dblclick = (el: Element) => {
    if (cropping !== null) return true;
    const kind = host.kindOf(el);
    if (kind === "video" || kind === "icon") {
      host.select([el]);
      return true;
    }
    if (!croppable(el) || host.isLocked(el)) return false;
    return start(el);
  };
  /** Crop mode's own drawing in place of the usual outline and handles; false when not cropping. */
  const draw = (layer: (css: string) => HTMLElement, px: number) => {
    const inside = local();
    if (cropping === null || inside === null || !cropping.el.isConnected) return false;
    const f = host.frameOf(cropping.el);
    const o = host.origin();
    const color = host.color();
    const holder = layer("overflow:visible");
    holder.style.left = o.x + f.x + "px";
    holder.style.top = o.y + f.y + "px";
    holder.style.width = f.w + "px";
    holder.style.height = f.h + "px";
    holder.style.transformOrigin = f.ox + "px " + f.oy + "px";
    holder.style.transform = "matrix(" + f.m.join(",") + ")";
    const part = (rect: SlideRect, css: string, tag = "div") => {
      const el = document.createElement(tag);
      el.style.cssText = "position:absolute;box-sizing:border-box;margin:0;" + css;
      el.style.left = rect.x + "px";
      el.style.top = rect.y + "px";
      el.style.width = rect.w + "px";
      el.style.height = rect.h + "px";
      holder.appendChild(el);
      return el;
    };
    const ghost = part(inside.picture, "opacity:.4;max-width:none;object-fit:fill", "img");
    ghost.setAttribute("src", cropping.img.currentSrc || cropping.img.src);
    ghost.setAttribute("alt", "");
    part(inside.picture, "border:" + px + "px dashed " + color);
    part(inside.frame, "border:" + 1.5 * px + "px solid " + color);
    const size = 10 * px;
    for (const handle of HANDLES) {
      const spot = handleSpot(inside.frame, handle);
      part(
        { x: spot.x - size / 2, y: spot.y - size / 2, w: size, h: size },
        "background:#fff;border:" + px + "px solid " + color,
      );
    }
    return true;
  };
  /** The section was swapped for another version: crop mode ends without keeping anything. */
  const replaced = () => {
    cropping = null;
    drag = null;
  };

  return {
    isCropped,
    relayout,
    style,
    report,
    down,
    move,
    up,
    key,
    dblclick,
    draw,
    replaced,
    cropping: () => cropping !== null,
  };
}
