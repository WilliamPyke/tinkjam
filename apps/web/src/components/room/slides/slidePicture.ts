import { CLOUD_BOARD_PICTURE_MAX_BYTES, CLOUD_BOARD_PICTURE_TYPES } from "@t3tools/contracts";

/** Keeps an image with the board: its address, or what went wrong in plain words. */
export type SlidePictureUpload = (
  image: Blob,
) => Promise<{ readonly src: string } | { readonly problem: string }>;

/** The longest side an image is kept at: sharp across a whole slide, even on a large screen. */
export const SLIDE_PICTURE_MAX_SIDE = 2560;
/** A file this small and no larger than the side above is kept exactly as it is. */
const KEPT_AS_IS_BYTES = 1.5 * 1024 * 1024;
/** Past this, a file is not opened at all. */
const OPENED_MAX_BYTES = 50 * 1024 * 1024;

export const PICTURE_UNREADABLE =
  "Tinkjam could not open this image. Use a PNG, JPEG, GIF, WebP or SVG file.";
const PICTURE_TOO_BIG = "This image is too big. Use one under 5 MB.";
const MOVING_TOO_BIG = "This GIF is too big. Use one under 5 MB.";
/** Kinds of image that can move, which redrawing would turn into a still. */
const MOVING_TYPES = ["image/gif", "image/webp"];
export const PICTURE_ADDRESS_ONLY =
  "Images can only be added by address on this board. Use Image, then paste the address.";

/** The size to keep an image at: its own, or smaller with the same shape so it fits `max`. */
export function slidePictureSize(
  width: number,
  height: number,
  max = SLIDE_PICTURE_MAX_SIDE,
): { readonly width: number; readonly height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const ratio = max / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/** The images among files someone dropped or pasted, in their order. */
export function pictureFilesOf(data: DataTransfer | null): ReadonlyArray<File> {
  if (data === null) return [];
  const files = Array.from(data.files).filter((file) => file.type.startsWith("image/"));
  if (files.length > 0) return files;
  return Array.from(data.items).flatMap((item) => {
    const file = item.kind === "file" && item.type.startsWith("image/") ? item.getAsFile() : null;
    return file === null ? [] : [file];
  });
}

/** The first image among files someone dropped or pasted, or null. */
export const pictureFileOf = (data: DataTransfer | null): File | null =>
  pictureFilesOf(data)[0] ?? null;

/** Whether what is being dragged has files in it. */
export const draggingFiles = (data: DataTransfer | null) =>
  data !== null && Array.from(data.types).includes("Files");

function openImage(file: Blob): Promise<HTMLImageElement | null> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  return new Promise<HTMLImageElement | null>((resolve) => {
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => resolve(null));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, type, quality);
    } catch {
      // A browser that will not let an SVG's drawing be read.
      resolve(null);
    }
  });

/**
 * An image file made ready to keep, with its shape: large photos made smaller, and SVG, which could
 * carry script, drawn into a PNG, so only plain pictures ever reach the board. With `keepMotion`,
 * a GIF or WebP is kept as it is, at its own size, or refused when too big, never made a still.
 */
export async function prepareSlidePicture(
  file: Blob,
  keepMotion = false,
): Promise<
  | { readonly image: Blob; readonly width: number; readonly height: number }
  | { readonly problem: string }
> {
  if (file.size > OPENED_MAX_BYTES) return { problem: PICTURE_TOO_BIG };
  const opened = await openImage(file);
  if (opened === null) return { problem: PICTURE_UNREADABLE };
  const svg = file.type === "image/svg+xml";
  const natural = {
    width: opened.naturalWidth || (svg ? 1200 : 0),
    height: opened.naturalHeight || (svg ? 900 : 0),
  };
  if (natural.width === 0 || natural.height === 0) return { problem: PICTURE_UNREADABLE };
  if (keepMotion && MOVING_TYPES.includes(file.type)) {
    return file.size <= CLOUD_BOARD_PICTURE_MAX_BYTES
      ? { image: file, ...natural }
      : { problem: file.type === "image/gif" ? MOVING_TOO_BIG : PICTURE_TOO_BIG };
  }
  const size = slidePictureSize(natural.width, natural.height);
  if (
    CLOUD_BOARD_PICTURE_TYPES.includes(file.type) &&
    size.width === natural.width &&
    (file.size <= KEPT_AS_IS_BYTES ||
      (file.type === "image/gif" && file.size <= CLOUD_BOARD_PICTURE_MAX_BYTES))
  ) {
    return { image: file, ...size };
  }
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (context === null) return { problem: PICTURE_UNREADABLE };
  const draw = (backdrop: boolean) => {
    context.clearRect(0, 0, size.width, size.height);
    if (backdrop) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, size.width, size.height);
    }
    context.drawImage(opened, 0, 0, size.width, size.height);
  };
  draw(file.type === "image/jpeg");
  let image =
    file.type === "image/jpeg"
      ? await encode(canvas, "image/jpeg", 0.86)
      : await encode(canvas, "image/webp", 0.88);
  // Safari writes no WebP: it answers with a PNG, which keeps transparency too.
  if (image !== null && image.size > CLOUD_BOARD_PICTURE_MAX_BYTES) {
    draw(true);
    image = await encode(canvas, "image/jpeg", 0.82);
  }
  if (image === null) return { problem: PICTURE_UNREADABLE };
  if (image.size > CLOUD_BOARD_PICTURE_MAX_BYTES) return { problem: PICTURE_TOO_BIG };
  return { image, ...size };
}
