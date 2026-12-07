/** What sits behind a picture's see-through areas: white, or ink for a picture too pale for white. */
export type PictureBackdrop = "light" | "dark";

const SAMPLE_SIZE = 24;
/** Alpha below this counts as see-through; anti-aliased edges stay above it. */
const SEE_THROUGH_ALPHA = 128;
/** A picture with less see-through than this is treated as opaque. */
const SEE_THROUGH_SHARE = 0.02;
/** Mean luminance above which the picture's own pixels would wash out on white. */
const PALE_LUMINANCE = 0.7;

/** The backdrop for a picture's RGBA pixels: ink only when it is see-through and pale. */
export function pictureBackdropFor(rgba: ArrayLike<number>): PictureBackdrop {
  let seeThrough = 0;
  let weight = 0;
  let luminance = 0;
  const pixels = rgba.length / 4;
  for (let index = 0; index < rgba.length; index += 4) {
    const alpha = rgba[index + 3]! / 255;
    if (rgba[index + 3]! < SEE_THROUGH_ALPHA) seeThrough += 1;
    weight += alpha;
    luminance +=
      (alpha * (0.2126 * rgba[index]! + 0.7152 * rgba[index + 1]! + 0.0722 * rgba[index + 2]!)) /
      255;
  }
  if (pixels === 0 || weight === 0 || seeThrough / pixels < SEE_THROUGH_SHARE) return "light";
  return luminance / weight > PALE_LUMINANCE ? "dark" : "light";
}

const backdrops = new Map<string, PictureBackdrop>();
const sampling = new Set<string>();
const listeners = new Set<() => void>();

export const subscribePictureBackdrops = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The backdrop found for `url`, or white until `samplePictureBackdrop` has read it. */
export const pictureBackdrop = (url: string): PictureBackdrop => backdrops.get(url) ?? "light";

/**
 * Reads `url`'s pixels once to choose its backdrop. Call it after the picture has loaded, so the
 * second request comes from the browser's cache. A host that forbids reading pixels keeps white.
 */
export function samplePictureBackdrop(url: string): void {
  if (backdrops.has(url) || sampling.has(url)) return;
  sampling.add(url);
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.referrerPolicy = "no-referrer";
  const settle = (backdrop: PictureBackdrop) => {
    sampling.delete(url);
    backdrops.set(url, backdrop);
    if (backdrop !== "light") for (const listener of listeners) listener();
  };
  image.addEventListener("error", () => settle("light"));
  image.addEventListener("load", () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = SAMPLE_SIZE;
      canvas.height = SAMPLE_SIZE;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (context === null) return settle("light");
      context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      settle(pictureBackdropFor(context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data));
    } catch {
      settle("light");
    }
  });
  image.src = url;
}
