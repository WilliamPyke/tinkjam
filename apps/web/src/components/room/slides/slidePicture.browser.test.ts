import { describe, expect, it } from "vite-plus/test";

import {
  PICTURE_UNREADABLE,
  SLIDE_PICTURE_MAX_SIDE,
  prepareSlidePicture,
  slidePictureSize,
} from "./slidePicture";

const canvasImage = (width: number, height: number, type: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  // Noise, so the encoded file is about as large as a photo's.
  const pixels = context.createImageData(width, height);
  for (let at = 0; at < pixels.data.length; at += 1) pixels.data[at] = (at * 2654435761) % 256;
  context.putImageData(pixels, 0, 0);
  return new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), type, 0.95));
};

describe("slidePictureSize", () => {
  it("keeps a small image's size and brings a large one's longest side down, keeping its shape", () => {
    expect(slidePictureSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(slidePictureSize(4032, 3024)).toEqual({ width: SLIDE_PICTURE_MAX_SIDE, height: 1920 });
    expect(slidePictureSize(1000, 8000)).toEqual({ width: 320, height: SLIDE_PICTURE_MAX_SIDE });
  });
});

describe("prepareSlidePicture", () => {
  it("keeps a small image exactly as it is", async () => {
    const image = await canvasImage(40, 30, "image/png");
    expect(await prepareSlidePicture(image)).toEqual({ image, width: 40, height: 30 });
  });

  it("makes a large photo smaller rather than refusing it", async () => {
    const photo = await canvasImage(4000, 3000, "image/jpeg");
    const ready = await prepareSlidePicture(photo);
    expect(ready).toMatchObject({ width: SLIDE_PICTURE_MAX_SIDE, height: 1920 });
    expect("image" in ready && ready.image.type).toBe("image/jpeg");
    expect("image" in ready && ready.image.size).toBeLessThan(photo.size);
  });

  it("keeps an image that can move as it is, at its own size, when asked to keep motion", async () => {
    const large = await canvasImage(3000, 1500, "image/webp");
    expect(await prepareSlidePicture(large, true)).toEqual({
      image: large,
      width: 3000,
      height: 1500,
    });
    expect(await prepareSlidePicture(large)).toMatchObject({ width: SLIDE_PICTURE_MAX_SIDE });
  });

  it("draws an SVG into a plain image, so its markup never reaches the board", async () => {
    const svg = new Blob(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><script>alert(1)</script><rect width="200" height="100" fill="red"/></svg>',
      ],
      { type: "image/svg+xml" },
    );
    const ready = await prepareSlidePicture(svg);
    expect(ready).toMatchObject({ width: 200, height: 100 });
    expect("image" in ready && ready.image.type).not.toBe("image/svg+xml");
  });

  it("says so in plain words when the file is no image it can open", async () => {
    const text = new Blob(["hello"], { type: "image/png" });
    expect(await prepareSlidePicture(text)).toEqual({ problem: PICTURE_UNREADABLE });
  });
});
