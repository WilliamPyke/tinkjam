import { describe, expect, it, vi } from "vite-plus/test";

import { roomSlidePlayFilled } from "@t3tools/shared/roomSlidePlay";

import { slidePageWithMotion } from "./slideMotionPage";
import {
  slidePlayCommand,
  type SlidePlayCommand,
  slidePlayMessage,
  type SlidePlayState,
} from "./slidePlay.logic";

const slide = (children: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>Play</title>
<style>:root{--tj-accent:#2f5bea;--tj-accent-ink:#fff;--tj-paper:#fff;--tj-surface:#eee;--tj-ink:#111;--tj-muted:#555;--tj-radius:24px}body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden}section>*{position:absolute;margin:0;box-sizing:border-box}</style>
</head>
<body>
<section>
${children}
</section>
</body>
</html>`;

interface OpenSlide extends AsyncDisposable {
  readonly doc: Document;
  readonly states: Array<SlidePlayState>;
  readonly tell: (command: SlidePlayCommand) => void;
  readonly el: (selector: string) => HTMLElement;
  /** Presses at the middle of `from` and lets go at the middle of `to`, as a pointer would. */
  readonly drag: (from: Element, to: Element | { x: number; y: number }) => void;
}

// Same origin only so the test can read the slide; Present's frames have no such access.
async function openSlide(children: string): Promise<OpenSlide> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.style.cssText = "width:1920px;height:1080px;border:0";
  frame.srcdoc = slidePageWithMotion(slide(children), { timeScale: 0, play: "preview" });
  const states: Array<SlidePlayState> = [];
  const listen = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow) return;
    const message = slidePlayMessage(event.data);
    if (message !== null) states.push(message.state);
  };
  window.addEventListener("message", listen);
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  document.body.append(frame);
  await loaded;
  const doc = frame.contentDocument!;
  const view = frame.contentWindow! as Window & typeof globalThis;
  const middle = (el: Element) => {
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  const pointer = (type: string, target: EventTarget, at: { x: number; y: number }) =>
    target.dispatchEvent(
      new view.PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: 1,
        clientX: at.x,
        clientY: at.y,
      }),
    );
  return {
    doc,
    states,
    tell: (command) => view.postMessage(slidePlayCommand(command), "*"),
    el: (selector) => {
      const found = doc.querySelector(selector);
      if (!(found instanceof view.HTMLElement)) throw new Error(`no ${selector}`);
      return found as HTMLElement;
    },
    drag: (from, to) => {
      const start = middle(from);
      const end = "x" in to ? to : middle(to);
      pointer("pointerdown", from, start);
      pointer("pointermove", view, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 });
      pointer("pointermove", view, end);
      pointer("pointerup", view, end);
    },
    [Symbol.asyncDispose]: async () => {
      window.removeEventListener("message", listen);
      frame.remove();
    },
  };
}

const TILES = `<div data-tj-play="connect" data-tj-id="tile01" data-tj-label="Investor" data-tj-before="Drag the dot to us." data-tj-after="Plugged in." style="left:300px;top:400px;width:360px"></div>
<div data-tj-play="connect" data-tj-id="tile02" data-tj-port="left" data-tj-label="Tinkjam" data-tj-chip="Open port" data-tj-chip-after="Connected" data-tj-before="Room for one more." data-tj-after="Welcome." style="left:1200px;top:400px;width:360px"></div>`;

describe("slidePlayPage", () => {
  it("connects two tiles when a line is dragged from one port to the other", async () => {
    await using page = await openSlide(roomSlidePlayFilled(TILES));
    const from = page.el('[data-tj-id="tile01"] [data-tj-part="port"]');
    const to = page.el('[data-tj-id="tile02"] [data-tj-part="port"]');

    page.drag(from, { x: 900, y: 900 });
    expect(page.el('[data-tj-id="tile02"]').hasAttribute("data-tj-on")).toBe(false);
    expect(page.states.every((state) => state.length === 0)).toBe(true);

    page.drag(from, to);
    await vi.waitFor(() => expect(page.states.at(-1)).toEqual([["tile01", "tile02"]]));
    expect(page.el('[data-tj-id="tile02"]').hasAttribute("data-tj-on")).toBe(true);
    expect(page.el('[data-tj-id="tile02"] [data-tj-part="chip"]').textContent).toBe("Connected");
    expect(page.el('[data-tj-id="tile01"] [data-tj-part="says"]').textContent).toBe("Plugged in.");
    expect(page.doc.querySelectorAll("svg path[d]").length).toBe(1);

    // Pulling the line out again unplugs it.
    page.drag(from, { x: 900, y: 900 });
    await vi.waitFor(() => expect(page.states.at(-1)).toEqual([]));
    expect(page.el('[data-tj-id="tile02"] [data-tj-part="chip"]').textContent).toBe("Open port");
  });

  it("shows what another page's presenter connected, and ignores a state it cannot trust", async () => {
    await using page = await openSlide(roomSlidePlayFilled(TILES));
    page.tell({ type: "state", state: [["tile01", "tile02"]], interactive: false });
    await vi.waitFor(() =>
      expect(page.el('[data-tj-id="tile02"]').hasAttribute("data-tj-on")).toBe(true),
    );
    for (const state of [
      [["tile01", "<img src=x onerror=alert(1)>"]],
      [["TILE01", "tile02"]],
      "tile01",
    ]) {
      page.tell({ type: "state", state, interactive: true } as unknown as SlidePlayCommand);
    }
    page.tell({ type: "state", state: [["tile01", "nobody"]], interactive: true });
    await vi.waitFor(() =>
      expect(page.el('[data-tj-id="tile02"]').hasAttribute("data-tj-on")).toBe(false),
    );
    expect(page.doc.querySelector("img[src=x]")).toBeNull();
  });

  it("turns a card over on a click, and the click is the card's", async () => {
    await using page = await openSlide(
      roomSlidePlayFilled(
        '<div data-tj-play="reveal" data-tj-id="card01" data-tj-front="Guess" data-tj-back="42" style="left:100px;top:100px;width:600px;height:400px"></div><p style="left:100px;top:700px">Elsewhere</p>',
      ),
    );
    const card = page.el('[data-tj-id="card01"]');
    const front = page.el('[data-tj-part="front"]');
    expect(front.style.transform).toBe("rotateY(0deg)");
    expect(front.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))).toBe(
      false,
    );
    await vi.waitFor(() => expect(page.states.at(-1)).toEqual([["card01", "1"]]));
    expect(card.hasAttribute("data-tj-on")).toBe(true);
    expect(front.style.transform).toBe("rotateY(-180deg)");
    const elsewhere = page.doc.querySelector("p")!;
    expect(
      elsewhere.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
    ).toBe(true);
    page.tell({ type: "shown", on: false });
    await vi.waitFor(() => expect(card.hasAttribute("data-tj-on")).toBe(false));
    expect(front.style.transform).toBe("rotateY(0deg)");
  });

  it("opens the tab clicked and hides the others", async () => {
    await using page = await openSlide(
      roomSlidePlayFilled(
        `<div data-tj-play="tabs" data-tj-id="tabs01" data-tj-tabs='[{"label":"Fast","text":"Ship it"},{"label":"Safe","text":"Test it"}]' style="left:100px;top:100px;width:1200px"></div>`,
      ),
    );
    const panels = () =>
      Array.from(page.doc.querySelectorAll<HTMLElement>('[data-tj-part="panel"]')).map(
        (panel) => panel.style.display !== "none",
      );
    expect(panels()).toEqual([true, false]);
    page.doc.querySelectorAll<HTMLElement>('[data-tj-part="tab"]')[1]!.click();
    await vi.waitFor(() => expect(page.states.at(-1)).toEqual([["tabs01", "1"]]));
    expect(panels()).toEqual([false, true]);
  });

  it("shows a hidden element and moves another when an element is clicked", async () => {
    await using page = await openSlide(
      `<button data-tj-id="go0001" data-tj-do="show show01 rise, move move01 120 -40 1.5 10; hide gone01, link" data-tj-href="javascript:alert(1)" style="left:100px;top:100px">Go</button>
<p data-tj-id="show01" style="left:400px;top:100px">Hello</p>
<p data-tj-id="move01" style="left:400px;top:300px">Moving</p>
<p data-tj-id="gone01" style="left:400px;top:500px">Bye</p>
<button data-tj-id="nope01" data-tj-do="show nobody, fill move01 url(x)" style="left:100px;top:300px">Nothing</button>`,
    );
    const shown = page.el('[data-tj-id="show01"]');
    const moved = page.el('[data-tj-id="move01"]');
    expect(shown.hasAttribute("data-tj-veil")).toBe(true);
    page.el('[data-tj-id="nope01"]').click();
    page.el('[data-tj-id="go0001"]').click();
    await vi.waitFor(() => expect(page.states.at(-1)?.length).toBe(3));
    expect(page.el('[data-tj-id="gone01"]').hasAttribute("data-tj-veil")).toBe(true);
    expect(shown.hasAttribute("data-tj-veil")).toBe(false);
    expect(moved.style.translate).toBe("120px -40px");
    expect(moved.style.scale).toBe("1.5");
    expect(moved.style.rotate).toBe("10deg");
    expect(moved.style.background).toBe("");
    expect(new Map(page.states.at(-1))).toEqual(
      new Map([
        ["~show01", "v1-rise"],
        ["~move01", "m120,-40,1.5,10"],
        ["~gone01", "v0-fade"],
      ]),
    );
  });
});
