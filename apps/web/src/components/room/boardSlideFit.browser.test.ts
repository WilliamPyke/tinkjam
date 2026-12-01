import { describe, expect, it, vi } from "vite-plus/test";

import { boardSlidePage, newBoardSlide } from "./boardSlide.logic";

// The frame is sandboxed, so the test asks the page itself how its slide is placed.
const REPORT = `<script>window.addEventListener("message", (event) => { if (event.data === "fit?") parent.postMessage({ fit: document.querySelector("section").style.transform }, "*"); });</script>`;

function fitOf(frame: HTMLIFrameElement): Promise<string> {
  return new Promise((resolve) => {
    const heard = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || typeof event.data?.fit !== "string") return;
      window.removeEventListener("message", heard);
      resolve(event.data.fit);
    };
    window.addEventListener("message", heard);
    frame.contentWindow?.postMessage("fit?", "*");
  });
}

describe("a slide's fit in its frame", () => {
  it("never scales the slide to nothing, and fits it once its frame has a size", async () => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;border:0";
    const loaded = new Promise((resolve) =>
      frame.addEventListener("load", resolve, { once: true }),
    );
    frame.srcdoc = boardSlidePage(newBoardSlide("Launch").replace("</body>", `${REPORT}</body>`));
    document.body.append(frame);
    try {
      await loaded;
      expect(await fitOf(frame)).not.toContain("scale(0)");
      frame.style.width = "480px";
      frame.style.height = "270px";
      await vi.waitFor(async () => expect(await fitOf(frame)).toContain("scale(0.25)"));
    } finally {
      frame.remove();
    }
  });
});
