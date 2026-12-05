import { describe, expect, it } from "vite-plus/test";

import {
  type SlideExportFrameMessage,
  slideExportMessage,
  slideExportPage,
} from "./slideExport.logic";

const slide = (children: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#ff0000}section>*{position:absolute;margin:0}</style>
</head>
<body>
<section>
${children}
</section>
</body>
</html>`;

async function exported(
  body: string,
  mode: "print" | "picture",
): Promise<SlideExportFrameMessage & AsyncDisposable> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.style.cssText = "width:640px;height:360px;border:0";
  frame.srcdoc = slideExportPage(body, mode);
  const message = new Promise<SlideExportFrameMessage>((resolve) => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const said = slideExportMessage(event.data);
      if (said === null) return;
      window.removeEventListener("message", listen);
      resolve(said);
    };
    window.addEventListener("message", listen);
  });
  document.body.append(frame);
  return Object.assign(await message, {
    [Symbol.asyncDispose]: async () => frame.remove(),
  });
}

/** The colour at a point of the slide, in its own 1920x1080 pixels. */
async function colourAt(
  jpeg: Uint8Array<ArrayBuffer>,
  x: number,
  y: number,
): Promise<[number, number, number]> {
  const bitmap = await createImageBitmap(new Blob([jpeg], { type: "image/jpeg" }));
  expect([bitmap.width, bitmap.height]).toEqual([1920, 1080]);
  const canvas = new OffscreenCanvas(1920, 1080);
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const [r = 0, g = 0, b = 0] = context.getImageData(x, y, 1, 1).data;
  return [r, g, b];
}
const near = (colour: [number, number, number], want: [number, number, number]) =>
  colour.every((value, index) => Math.abs(value - want[index]!) < 40);

describe("slideExportPage", () => {
  it("pictures the slide as it looks after its last click", async () => {
    await using said = await exported(
      slide(`<div data-tj-build="fade" data-tj-step="1" style="left:100px;top:100px;width:400px;height:400px;background:#0000ff"></div>
<div data-tj-exit="fade" data-tj-exit-step="2" style="left:1000px;top:100px;width:400px;height:400px;background:#00ff00"></div>
<div data-tj-hide style="left:100px;top:600px;width:400px;height:400px;background:#ffff00"></div>`),
      "picture",
    );
    expect(said.type).toBe("picture");
    if (said.type !== "picture" || said.bytes === null) throw new Error("No picture");
    expect(said.missing).toBe(0);
    expect(near(await colourAt(said.bytes, 300, 300), [0, 0, 255])).toBe(true);
    expect(near(await colourAt(said.bytes, 1200, 300), [255, 0, 0])).toBe(true);
    expect(near(await colourAt(said.bytes, 300, 800), [255, 0, 0])).toBe(true);
    expect(near(await colourAt(said.bytes, 1800, 1000), [255, 0, 0])).toBe(true);
  });

  it("counts a picture it could not fetch and still pictures the slide", async () => {
    await using said = await exported(
      slide(
        `<img src="http://127.0.0.1:9/gone.png" style="left:0;top:0;width:200px;height:200px"><p style="left:400px;top:400px;font:40px sans-serif">Hello</p>`,
      ),
      "picture",
    );
    if (said.type !== "picture" || said.bytes === null) throw new Error("No picture");
    expect(said.missing).toBe(1);
    expect(near(await colourAt(said.bytes, 1000, 900), [255, 0, 0])).toBe(true);
  });

  it("says when it is ready to print", async () => {
    await using said = await exported(slide("<h1>Hi</h1>"), "print");
    expect(said.type).toBe("ready");
  });
});
