/** The part of a picture a cropped image shows, each from 0 to 1 of the whole picture. */
export interface SlideCrop {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A rectangle in slide pixels. */
export interface SlideRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type SlideCropFit = "cover" | "contain";

/**
 * Cropped images: a box (`data-tj-crop` holds the crop) with the whole picture inside it, placed
 * and sized in percent of the box, so the original stays whole and the crop can change later.
 * Stringified into the slide editor's frame, so it uses nothing outside itself.
 */
export function slideCropKit() {
  const ATTR = "data-tj-crop";
  const LEAST = 0.01;
  const round = (value: number, places: number) => {
    const unit = 10 ** places;
    return Math.round(value * unit) / unit;
  };

  /** A stored crop, checked; null for anything that is not one. */
  const parse = (value: string | null): SlideCrop | null => {
    if (value === null || value.length > 80) return null;
    const parts = value.trim().split(/\s+/).map(Number);
    if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
    const [x = 0, y = 0, w = 0, h = 0] = parts;
    if (x < 0 || y < 0 || w < LEAST || h < LEAST || x + w > 1.001 || y + h > 1.001) return null;
    return { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
  };
  const attr = (crop: SlideCrop) =>
    [crop.x, crop.y, crop.w, crop.h].map((value) => String(round(value, 4))).join(" ");
  const whole = (crop: SlideCrop) =>
    crop.x < 0.0005 && crop.y < 0.0005 && crop.w > 0.9995 && crop.h > 0.9995;

  /**
   * Where the whole picture lies inside a box of `box` size showing `crop` of it, in the box's own
   * pixels: the cropped part filling the box (`cover`) or fitting inside it (`contain`), centred.
   * `aspect` is the picture's width over its height.
   */
  const pictureIn = (
    aspect: number,
    crop: SlideCrop,
    box: { readonly w: number; readonly h: number },
    fit: SlideCropFit,
  ): SlideRect => {
    const partW = crop.w * aspect;
    const partH = crop.h;
    const scale =
      fit === "contain"
        ? Math.min(box.w / partW, box.h / partH)
        : Math.max(box.w / partW, box.h / partH);
    const w = aspect * scale;
    const h = scale;
    return {
      x: (box.w - partW * scale) / 2 - crop.x * w,
      y: (box.h - partH * scale) / 2 - crop.y * h,
      w,
      h,
    };
  };
  /** The picture's place as the inline style of the image inside the box, in percent of it. */
  const imageStyle = (picture: SlideRect, box: { readonly w: number; readonly h: number }) => ({
    left: round((picture.x / box.w) * 100, 3) + "%",
    top: round((picture.y / box.h) * 100, 3) + "%",
    width: round((picture.w / box.w) * 100, 3) + "%",
    height: round((picture.h / box.h) * 100, 3) + "%",
  });

  /** The crop a frame shows of a picture lying at `picture`, both on the slide. */
  const cropOf = (frame: SlideRect, picture: SlideRect): SlideCrop => {
    const x = Math.min(1 - LEAST, Math.max(0, (frame.x - picture.x) / picture.w));
    const y = Math.min(1 - LEAST, Math.max(0, (frame.y - picture.y) / picture.h));
    return {
      x,
      y,
      w: Math.min(1 - x, Math.max(LEAST, frame.w / picture.w)),
      h: Math.min(1 - y, Math.max(LEAST, frame.h / picture.h)),
    };
  };

  /**
   * The crop an uncropped image shows now: with `cover`, the part `object-position` (each 0 to 100)
   * keeps; with `contain`, all of it.
   */
  const shownNow = (
    aspect: number,
    box: { readonly w: number; readonly h: number },
    fit: SlideCropFit,
    position: { readonly x: number; readonly y: number },
  ): SlideCrop => {
    if (fit === "contain") return { x: 0, y: 0, w: 1, h: 1 };
    const scale = Math.max(box.w / aspect, box.h);
    const w = aspect * scale;
    const h = scale;
    const cropW = Math.min(1, box.w / w);
    const cropH = Math.min(1, box.h / h);
    return {
      x: (1 - cropW) * (position.x / 100),
      y: (1 - cropH) * (position.y / 100),
      w: cropW,
      h: cropH,
    };
  };

  /** The picture moved, and grown about its middle, as little as it takes to cover the frame. */
  const covering = (frame: SlideRect, picture: SlideRect): SlideRect => {
    const grow = Math.max(1, frame.w / picture.w, frame.h / picture.h);
    const w = picture.w * grow;
    const h = picture.h * grow;
    const x = picture.x + picture.w / 2 - w / 2;
    const y = picture.y + picture.h / 2 - h / 2;
    return {
      x: Math.min(frame.x, Math.max(frame.x + frame.w - w, x)),
      y: Math.min(frame.y, Math.max(frame.y + frame.h - h, y)),
      w,
      h,
    };
  };

  /**
   * A frame dragged by `handle` (n, ne, e, se, s, sw, w, nw) by `dx`, `dy` from `start`: each moved
   * edge kept on the picture, and the frame at least `least` across.
   */
  const framed = (
    start: SlideRect,
    picture: SlideRect,
    handle: string,
    dx: number,
    dy: number,
    least: number,
  ): SlideRect => {
    let l = start.x;
    let t = start.y;
    let r = start.x + start.w;
    let b = start.y + start.h;
    if (handle.includes("w")) l = Math.max(picture.x, Math.min(r - least, l + dx));
    if (handle.includes("e")) r = Math.min(picture.x + picture.w, Math.max(l + least, r + dx));
    if (handle.includes("n")) t = Math.max(picture.y, Math.min(b - least, t + dy));
    if (handle.includes("s")) b = Math.min(picture.y + picture.h, Math.max(t + least, b + dy));
    return { x: l, y: t, w: r - l, h: b - t };
  };

  /** How far in the picture is: 1 when it just covers the frame. */
  const zoomOf = (frame: SlideRect, picture: SlideRect) =>
    Math.min(picture.w / frame.w, picture.h / frame.h);
  /** The picture at `zoom`, grown or shrunk about the frame's middle, still covering it. */
  const zoomed = (frame: SlideRect, picture: SlideRect, zoom: number): SlideRect => {
    const by = Math.max(1, zoom) / zoomOf(frame, picture);
    const cx = frame.x + frame.w / 2;
    const cy = frame.y + frame.h / 2;
    return covering(frame, {
      x: cx - (cx - picture.x) * by,
      y: cy - (cy - picture.y) * by,
      w: picture.w * by,
      h: picture.h * by,
    });
  };
  /** The largest square in the middle of a frame, for a circle. */
  const squareIn = (frame: SlideRect): SlideRect => {
    const side = Math.min(frame.w, frame.h);
    return {
      x: frame.x + (frame.w - side) / 2,
      y: frame.y + (frame.h - side) / 2,
      w: side,
      h: side,
    };
  };

  return {
    ATTR,
    parse,
    attr,
    whole,
    pictureIn,
    imageStyle,
    cropOf,
    shownNow,
    covering,
    framed,
    zoomOf,
    zoomed,
    squareIn,
  };
}

export type SlideCropKit = ReturnType<typeof slideCropKit>;
