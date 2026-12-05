import { describe, expect, it, vi } from "vite-plus/test";

import {
  slideElementMotionSet,
  slideMotionCommand,
  slideMotionMessage,
  slideMotionOf,
  type SlideBox,
  type SlideMotionCommand,
  type SlideMotionPageMessage,
} from "./slideMotion.logic";
import { slidePageWithMotion } from "./slideMotionPage";

const slide = (section: string, children: string, script = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>Steps</title>
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden}section>*{position:absolute;margin:0;box-sizing:border-box}</style>
</head>
<body>
<section${section}>
${children}
</section>
${script}
</body>
</html>`;

const THREE_STEPS = slide(
  ' data-tj-advance="1500"',
  `<h1 data-tj-name="Title" style="left:100px;top:100px;width:800px;height:100px">Title</h1>
<p data-tj-name="One" data-tj-build="rise" data-tj-step="1" style="left:100px;top:300px;width:400px;height:60px">One</p>
<p data-tj-name="Two" data-tj-build="fade" data-tj-step="2" style="left:100px;top:400px;width:400px;height:60px">Two</p>
<p data-tj-name="Three" data-tj-build="type" data-tj-step="2" data-tj-delay="200" style="left:100px;top:500px;width:400px;height:60px">Three</p>
<div data-tj-name="Note" data-tj-emph="pulse" data-tj-emph-step="2" data-tj-exit="fade" data-tj-exit-step="3" style="left:1000px;top:100px;width:300px;height:300px">Note</div>`,
  `<script>
window.addEventListener("message", (event) => { if (event.data === "ping") parent.postMessage({ own: "pong" }, "*"); });
parent.postMessage({ own: "loaded", hidden: getComputedStyle(document.querySelector("[data-tj-build]")).visibility }, "*");
</script>`,
);

interface OpenSlide extends AsyncDisposable {
  readonly heard: Array<SlideMotionPageMessage>;
  readonly own: Array<unknown>;
  readonly send: (command: SlideMotionCommand) => void;
  /** Posts anything to the page, as some other script could. */
  readonly post: (data: unknown) => void;
  /** Sends `command` and resolves with the first `type` message the page posts after it. */
  readonly reply: <Type extends SlideMotionPageMessage["type"]>(
    command: SlideMotionCommand,
    type: Type,
  ) => Promise<Extract<SlideMotionPageMessage, { type: Type }>>;
  readonly names: () => Promise<Array<string>>;
  readonly boxes: () => Promise<ReadonlyArray<SlideBox>>;
}

async function openSlide(body: string, timeScale = 0): Promise<OpenSlide> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.style.cssText = "width:1920px;height:1080px;border:0";
  frame.srcdoc = slidePageWithMotion(body, { timeScale });
  const heard: Array<SlideMotionPageMessage> = [];
  const own: Array<unknown> = [];
  const listen = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow) return;
    const message = slideMotionMessage(event.data);
    if (message !== null) heard.push(message);
    else own.push(event.data);
  };
  window.addEventListener("message", listen);
  document.body.append(frame);
  const post = (data: unknown) => frame.contentWindow?.postMessage(data, "*");
  const send = (command: SlideMotionCommand) => post(slideMotionCommand(command));
  const reply = async <Type extends SlideMotionPageMessage["type"]>(
    command: SlideMotionCommand,
    type: Type,
  ) => {
    const seen = heard.length;
    send(command);
    return vi.waitFor(() => {
      const found = heard
        .slice(seen)
        .find(
          (message): message is Extract<SlideMotionPageMessage, { type: Type }> =>
            message.type === type,
        );
      if (found === undefined) throw new Error(`no ${type} yet`);
      return found;
    });
  };
  const boxes = async () => (await reply({ type: "measure" }, "boxes")).boxes;
  const opened: OpenSlide = {
    heard,
    own,
    send,
    post,
    reply,
    boxes,
    names: async () => (await boxes()).map((box) => box.name),
    [Symbol.asyncDispose]: async () => {
      window.removeEventListener("message", listen);
      frame.remove();
    },
  };
  await vi.waitFor(() => expect(heard.some((message) => message.type === "ready")).toBe(true));
  return opened;
}

describe("slidePageWithMotion", () => {
  it("plays a slide's steps in order through its frame", async () => {
    await using page = await openSlide(THREE_STEPS);
    expect(page.heard[0]).toEqual({ type: "ready", steps: 3, advance: 1500 });
    await vi.waitFor(() => expect(page.own).toContainEqual({ own: "loaded", hidden: "hidden" }));
    expect(await page.names()).toEqual(["Title", "Note"]);

    expect(await page.reply({ type: "step" }, "stepped")).toEqual({
      type: "stepped",
      step: 1,
      steps: 3,
    });
    expect(await page.names()).toEqual(["Title", "One", "Note"]);
    expect(await page.reply({ type: "step" }, "stepped")).toMatchObject({ step: 2 });
    expect(await page.names()).toEqual(["Title", "One", "Two", "Three", "Note"]);
    expect(page.heard.some((message) => message.type === "done")).toBe(false);

    expect(await page.reply({ type: "step" }, "done")).toEqual({ type: "done", advance: 1500 });
    expect(page.heard.at(-2)).toEqual({ type: "stepped", step: 3, steps: 3 });
    expect(await page.names()).toEqual(["Title", "One", "Two", "Three"]);

    expect(await page.reply({ type: "back" }, "stepped")).toMatchObject({ step: 2 });
    expect(await page.names()).toEqual(["Title", "One", "Two", "Three", "Note"]);
    expect(await page.reply({ type: "goto", step: 1 }, "stepped")).toMatchObject({ step: 1 });
    expect(await page.names()).toEqual(["Title", "One", "Note"]);
    expect(await page.reply({ type: "goto", step: 99 }, "stepped")).toMatchObject({ step: 3 });
    expect(await page.names()).toEqual(["Title", "One", "Two", "Three"]);
    expect(await page.reply({ type: "reset" }, "stepped")).toMatchObject({ step: 0 });
    expect(await page.names()).toEqual(["Title", "Note"]);

    page.post("ping");
    await vi.waitFor(() => expect(page.own).toContainEqual({ own: "pong" }));
  });

  it("is done at once on a slide with no steps", async () => {
    await using page = await openSlide(slide("", '<h1 data-tj-name="Only">Hi</h1>'));
    expect(page.heard).toEqual([
      { type: "ready", steps: 0, advance: null },
      { type: "done", advance: null },
    ]);
  });

  it("ignores commands without its tag", async () => {
    await using page = await openSlide(THREE_STEPS);
    page.post({ type: "step" });
    page.post({ source: "tinkjam-mark", type: "step" });
    expect(await page.names()).toEqual(["Title", "Note"]);
    expect(page.heard.map((message) => message.type)).toEqual(["ready", "boxes"]);
  });

  it("hands a named element's box from one slide to the next for Smart move", async () => {
    await using outgoing = await openSlide(
      slide(
        "",
        '<div data-tj-name="Card" style="left:100px;top:100px;width:200px;height:200px;background:rgb(255, 0, 0)"></div>',
      ),
      1,
    );
    await using incoming = await openSlide(
      slide(
        ' data-tj-transition="smart" data-tj-transition-ms="3000"',
        `<div data-tj-name="Card" style="left:1000px;top:500px;width:400px;height:200px;background:rgb(0, 0, 255)"></div>
<p data-tj-name="New" style="left:0;top:0;width:10px;height:10px">New</p>`,
      ),
      1,
    );
    const from = await outgoing.boxes();
    expect(from).toEqual([
      {
        name: "Card",
        x: 100,
        y: 100,
        width: 200,
        height: 200,
        opacity: 1,
        rotate: 0,
        radius: "0px",
        background: "rgb(255, 0, 0)",
        color: "rgb(0, 0, 0)",
      },
    ]);
    incoming.send({ type: "from-boxes", boxes: from });
    incoming.send({ type: "enter" });
    const moving = (await incoming.boxes()).find((box) => box.name === "Card");
    expect(moving?.x).toBeCloseTo(100, 0);
    expect(moving?.y).toBeCloseTo(100, 0);
    expect(moving?.width).toBeCloseTo(200, 0);
    expect(moving?.background).toBe("rgb(255, 0, 0)");
    await incoming.reply({ type: "goto", step: 0 }, "stepped");
    expect((await incoming.boxes()).find((box) => box.name === "Card")).toMatchObject({
      x: 1000,
      y: 500,
      width: 400,
      background: "rgb(0, 0, 255)",
    });

    // Going back, the slide before plays the leaving slide's Smart move into itself.
    outgoing.send({ type: "from-boxes", boxes: await incoming.boxes() });
    outgoing.send({ type: "enter" });
    expect((await outgoing.boxes())[0]?.x).toBe(100);
    outgoing.send({ type: "enter", smart: { ms: 3000, ease: "linear" } });
    expect((await outgoing.boxes())[0]?.x).toBeCloseTo(1000, 0);
  });

  it("types text on in reading order, one line after another", async () => {
    await using typed = await openSlide(
      slide(
        "",
        '<p data-tj-name="Typed" data-tj-build="type" data-tj-step="1" data-tj-ms="9000" style="left:100px;top:100px;width:330px;font:40px/50px Arial">one two three four five six</p>',
        `<script>
window.addEventListener("message", (event) => {
  if (event.data !== "probe") return;
  const animation = document.querySelector("p").getAnimations()[0];
  parent.postMessage({ own: "frames", frames: animation.effect.getKeyframes().map((frame) => [frame.offset, frame.clipPath]) }, "*");
});
</script>`,
      ),
      1,
    );
    await typed.reply({ type: "step" }, "stepped");
    typed.post("probe");
    const said = await vi.waitFor(() => {
      const found = typed.own.find(
        (data): data is { own: "frames"; frames: Array<[number, string]> } =>
          typeof data === "object" && data !== null && "frames" in data,
      );
      if (found === undefined) throw new Error("no frames yet");
      return found;
    });
    // Two lines: each runs from its left edge to its end before the next starts.
    expect(said.frames.map(([offset]) => offset)).toHaveLength(4);
    const ys = said.frames.map(([, clip]) => Number(/150% (-?[\d.]+)px/.exec(clip)?.[1]));
    expect(ys[0]).toBe(ys[1]);
    expect(ys[2]).toBe(ys[3]);
    expect(ys[2]).toBeGreaterThan(ys[0]!);
    expect(said.frames[1]![0]).toBe(said.frames[2]![0]);
  });

  it("turns a tilted element in Smart move from its own box, not the larger one it turns in", async () => {
    await using tilted = await openSlide(
      slide(
        "",
        '<div data-tj-name="Card" style="left:100px;top:100px;width:200px;height:100px;transform:rotate(30deg)"></div>',
      ),
      1,
    );
    const [from] = await tilted.boxes();
    expect(from).toMatchObject({ x: 100, y: 100, width: 200, height: 100, rotate: 30 });
    await using level = await openSlide(
      slide(
        ' data-tj-transition="smart" data-tj-transition-ms="3000"',
        '<div data-tj-name="Card" style="left:600px;top:100px;width:200px;height:100px"></div>',
      ),
      1,
    );
    level.send({ type: "from-boxes", boxes: [from!] });
    level.send({ type: "enter" });
    const moving = (await level.boxes())[0];
    expect(moving?.rotate).toBeCloseTo(30, 0);
    expect(moving?.width).toBeCloseTo(200, 0);
    expect(moving?.x).toBeCloseTo(100, 0);
  });
});

describe("the motion model in a browser", () => {
  it("writes back the browser's reading of a page whose markup it cannot follow", () => {
    const body = slide(
      "",
      '<p data-x="&quot;kept&quot;">a<div>inside</div></p>',
      '<script>const own = "</p><b>" ;</script>',
    );
    expect(slideMotionOf(body).elements.map((element) => element.tag)).toEqual(["p", "div", "p"]);
    const edit = slideElementMotionSet(body, 1, { build: "zoom" });
    if (!edit.ok) throw new Error(edit.reason);
    expect(edit.body.startsWith('<!doctype html>\n<html lang="en"><head>')).toBe(true);
    expect(edit.body).toContain('<meta name="tinkjam" content="slide">');
    expect(edit.body).toContain("<title>Steps</title>");
    expect(edit.body).toContain('<script>const own = "</p><b>" ;</script>');
    expect(edit.body).toContain('<p data-x="&quot;kept&quot;">a</p>');
    expect(slideMotionOf(edit.body).elements[1]).toMatchObject({
      tag: "div",
      build: { effect: "zoom", step: 1 },
    });
  });
});
