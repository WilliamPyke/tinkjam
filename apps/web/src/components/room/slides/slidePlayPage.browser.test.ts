import { describe, expect, it, vi } from "vite-plus/test";

import { roomSlidePlayFilled } from "@t3tools/shared/roomSlidePlay";

import { boardSlidePage } from "../boardSlide.logic";
import { slidePageWithMotion } from "./slideMotionPage";
import { type SlidePresentFrameMessage, slidePresentMessage } from "./slidePresent.logic";
import {
  slidePlayCommand,
  type SlidePlayCommand,
  slidePlayMessage,
  slidePlaySame,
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
  /** What the page told Present. */
  readonly presents: Array<SlidePresentFrameMessage>;
  readonly tell: (command: SlidePlayCommand) => void;
  readonly el: (selector: string) => HTMLElement;
  /** Presses at the middle of `from` and lets go at the middle of `to`, as a pointer would. */
  readonly drag: (from: Element, to: Element | { x: number; y: number }) => void;
}

// Same origin only so the test can read the slide; Present's frames have no such access.
async function openSlide(
  children: string,
  options: {
    readonly timeScale?: number;
    /** Tells the page each state it reports, as Present does once it has kept it. */
    readonly echo?: boolean;
    /** Shows the slide fitted to a frame this wide, as Present does on a small screen. */
    readonly width?: number;
    /** As a download draws it: nothing to press. */
    readonly end?: boolean;
  } = {},
): Promise<OpenSlide> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  const width = options.width;
  frame.style.cssText =
    width === undefined
      ? "width:1920px;height:1080px;border:0"
      : `width:${width}px;height:${Math.ceil((width * 1080) / 1920)}px;border:0`;
  frame.srcdoc = slidePageWithMotion(
    width === undefined ? slide(children) : boardSlidePage(slide(children), "black"),
    { timeScale: options.timeScale ?? 0, play: options.end === true ? "end" : "preview" },
  );
  const states: Array<SlidePlayState> = [];
  const presents: Array<SlidePresentFrameMessage> = [];
  let told: SlidePlayState = [];
  const listen = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow) return;
    const present = slidePresentMessage(event.data);
    if (present !== null) presents.push(present);
    const message = slidePlayMessage(event.data);
    if (message === null) return;
    states.push(message.state);
    if (options.echo === true && !slidePlaySame(told, message.state)) {
      told = message.state;
      frame.contentWindow?.postMessage(
        slidePlayCommand({ type: "state", state: message.state, interactive: true }),
        "*",
      );
    }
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
    presents,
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
    // Left and shown again within a presentation, it is as it was left.
    page.tell({ type: "shown", on: false });
    page.tell({ type: "shown", on: true });
    page.tell({ type: "state", state: [["card01", "1"]], interactive: true });
    // A presentation starting again has it at rest.
    page.tell({ type: "state", state: [], interactive: true });
    await vi.waitFor(() => expect(card.hasAttribute("data-tj-on")).toBe(false));
    expect(front.style.transform).toBe("rotateY(0deg)");
    expect(page.states.at(-1)).toEqual([["card01", "1"]]);
  });

  it("keeps every piece as it was left when its slide comes back, and counts again only when asked", async () => {
    await using page = await openSlide(
      roomSlidePlayFilled(
        `<div data-tj-play="tabs" data-tj-id="tabs01" data-tj-tabs='[{"label":"Fast","text":"Ship it"},{"label":"Safe","text":"Test it"}]' style="left:100px;top:100px;width:1200px"></div>
<p data-tj-play="count" data-tj-id="once01" class="tj-n" data-tj-count-to="1200" style="left:100px;top:600px"></p>
<p data-tj-play="count" data-tj-id="again1" class="tj-n" data-tj-count-to="80" data-tj-count-again style="left:100px;top:800px"></p>`,
      ),
    );
    await vi.waitFor(() =>
      expect(new Map(page.states.at(-1))).toEqual(
        new Map([
          ["once01", "1"],
          ["again1", "1"],
        ]),
      ),
    );
    page.doc.querySelectorAll<HTMLElement>('[data-tj-part="tab"]')[1]!.click();
    page.tell({ type: "shown", on: false });
    page.tell({ type: "shown", on: true });
    await vi.waitFor(() =>
      expect(new Map(page.states.at(-1))).toEqual(
        new Map([
          ["once01", "1"],
          ["again1", "2"],
          ["tabs01", "1"],
        ]),
      ),
    );
    expect(
      Array.from(page.doc.querySelectorAll<HTMLElement>('[data-tj-part="panel"]')).map(
        (panel) => panel.style.display !== "none",
      ),
    ).toEqual([false, true]);
    expect(page.el('[data-tj-id="once01"]').textContent).toBe("1,200");
  });

  it("does nothing for someone following but say the presenter has it, and never moves on", async () => {
    await using page = await openSlide(
      roomSlidePlayFilled(
        '<div data-tj-play="reveal" data-tj-id="card01" data-tj-front="Guess" data-tj-back="42" style="left:100px;top:100px;width:600px;height:400px"></div><button data-tj-id="go0001" data-tj-do="next" style="left:900px;top:100px">Go</button>',
      ),
    );
    page.tell({ type: "state", state: [], interactive: false });
    const click = (el: Element) =>
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(page.doc.querySelector("section[data-tj-live]")).toBeNull());
    expect(click(page.el('[data-tj-part="front"]'))).toBe(false);
    expect(click(page.el('[data-tj-id="go0001"]'))).toBe(false);
    await vi.waitFor(() => expect(page.presents).toEqual([{ type: "held" }, { type: "held" }]));
    expect(page.el('[data-tj-id="card01"]').hasAttribute("data-tj-on")).toBe(false);
    expect(page.states).toEqual([]);
  });

  it("draws a download with each piece's one answer, and the rest as they start", async () => {
    const tile = (id: string, left: number) =>
      `<div data-tj-play="connect" data-tj-id="${id}" data-tj-label="T" data-tj-after="Joined" style="left:${left}px;top:40px;width:300px"></div>`;
    const pieces = `<div data-tj-play="reveal" data-tj-id="card01" data-tj-front="Guess" data-tj-back="42" style="left:40px;top:500px;width:300px;height:200px"></div>
<div data-tj-play="reveal" data-tj-id="blur01" data-tj-reveal="blur" data-tj-back="Pic" style="left:400px;top:500px;width:300px;height:200px"></div>
<div data-tj-play="drag" data-tj-id="drag01" style="left:800px;top:500px;width:200px;height:100px">Idea</div>
<div data-tj-zone data-tj-id="zone01" style="left:800px;top:700px;width:400px;height:300px">Now</div>
<p data-tj-play="count" data-tj-id="nums01" class="tj-n" data-tj-count-to="1200" data-tj-count-on="click" style="left:1300px;top:500px"></p>
<div data-tj-play="hotspots" data-tj-id="spot01" data-tj-spots='[{"x":20,"y":30,"text":"One"}]' style="left:1300px;top:700px;width:400px;height:300px"></div>`;
    {
      await using page = await openSlide(
        roomSlidePlayFilled(`${tile("tile01", 40)}${tile("tile02", 700)}${pieces}`),
        { end: true },
      );
      expect(page.el('[data-tj-id="tile02"]').hasAttribute("data-tj-on")).toBe(true);
      expect(page.doc.querySelectorAll("svg path[d]")).toHaveLength(1);
      expect(page.el('[data-tj-id="card01"] [data-tj-part="front"]').style.transform).toBe(
        "rotateY(-180deg)",
      );
      expect(page.el('[data-tj-id="blur01"] [data-tj-part="back"]').style.filter).toBe("blur(0px)");
      expect(page.el('[data-tj-id="drag01"]').style.translate).toBe("");
      expect(page.el('[data-tj-id="nums01"]').textContent).toBe("1,200");
      expect(page.el('[data-tj-id="spot01"] [data-tj-part="note"]').style.display).toBe("none");
      expect(page.states).toEqual([]);
    }
    // Three tiles have no one answer: none is drawn joined.
    await using page = await openSlide(
      roomSlidePlayFilled(`${tile("tile01", 40)}${tile("tile02", 700)}${tile("tile03", 1300)}`),
      { end: true },
    );
    expect(page.doc.querySelectorAll("[data-tj-on]")).toHaveLength(0);
    expect(page.doc.querySelectorAll("svg path[d]")).toHaveLength(0);
  });

  it("takes a finger near a small handle on a phone, without drawing it bigger", async () => {
    await using page = await openSlide(
      roomSlidePlayFilled(`${TILES}
<div data-tj-play="hotspots" data-tj-id="spot01" data-tj-spots='[{"x":20,"y":30,"text":"One"},{"x":80,"y":70,"text":"Two"}]' style="left:300px;top:700px;width:600px;height:300px"></div>
<div data-tj-play="tabs" data-tj-id="tabs01" data-tj-tabs='[{"label":"A","text":"Ship it"},{"label":"B","text":"Test it"}]' style="left:1000px;top:700px;width:800px"></div>
<div data-tj-play="compare" data-tj-id="pics01" style="left:100px;top:60px;width:500px;height:240px"></div>
<div data-tj-play="reveal" data-tj-id="card01" data-tj-front="Guess" data-tj-back="42" style="left:1300px;top:60px;width:240px;height:200px"></div>
<div data-tj-play="drag" data-tj-id="drag01" style="left:1650px;top:60px;width:160px;height:120px;background:#fc0">Idea</div>`),
      { width: 360 },
    );
    const view = page.doc.defaultView!;
    const touch = (type: string, at: { x: number; y: number }, target?: Element) =>
      (target ?? page.doc.elementFromPoint(at.x, at.y) ?? page.doc.body).dispatchEvent(
        new view.PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerId: 7,
          pointerType: "touch",
          clientX: at.x,
          clientY: at.y,
        }),
      );
    const off = (el: Element, dx: number, dy: number) => {
      const box = el.getBoundingClientRect();
      return { x: box.left + box.width / 2 + dx, y: box.top + box.height / 2 + dy };
    };
    const tap = (el: Element, dx: number, dy: number) => {
      const at = off(el, dx, dy);
      const under = page.doc.elementFromPoint(at.x, at.y)!;
      touch("pointerdown", at, under);
      touch("pointerup", at, under);
      under.dispatchEvent(
        new view.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: at.x,
          clientY: at.y,
        }),
      );
    };
    const pull = (el: Element, dx: number, dy: number, to: { x: number; y: number }) => {
      const at = off(el, dx, dy);
      touch("pointerdown", at);
      touch("pointermove", to, view as unknown as Element);
      touch("pointerup", to, view as unknown as Element);
    };
    const state = () => new Map(page.states.at(-1));
    const port = page.el('[data-tj-id="tile01"] [data-tj-part="port"]');
    // Drawn as it always is: a dot of a few pixels at this size.
    expect(port.getBoundingClientRect().width).toBeLessThan(12);
    pull(port, 15, 0, off(page.el('[data-tj-id="tile02"] [data-tj-part="port"]'), 0, 0));
    await vi.waitFor(() => expect(state().get("tile01")).toBe("tile02"));
    tap(page.doc.querySelectorAll('[data-tj-part="dot"]')[1]!, 0, 15);
    await vi.waitFor(() => expect(state().get("spot01")).toBe("1"));
    tap(page.doc.querySelectorAll('[data-tj-part="tab"]')[1]!, 0, 15);
    await vi.waitFor(() => expect(state().get("tabs01")).toBe("1"));
    tap(page.el('[data-tj-id="card01"]'), 15, 0);
    await vi.waitFor(() => expect(state().get("card01")).toBe("1"));
    const handle = page.el('[data-tj-id="pics01"] [data-tj-part="handle"]');
    pull(handle, 0, -15, off(page.el('[data-tj-id="pics01"]'), -20, 0));
    await vi.waitFor(() => expect(Number(state().get("pics01"))).toBeLessThan(40));
    pull(page.el('[data-tj-id="drag01"]'), 15, 15, { x: 200, y: 150 });
    await vi.waitFor(() => expect(state().get("drag01")).toMatch(/^-?\d+,-?\d+$/));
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

const ACTIONS = {
  show: "show # rise",
  hide: "hide # left",
  emph: "emph # shake",
  move: "move # 120 -40 1 0",
  size: "move # 0 0 1.5 0",
  turn: "move # 0 0 1 30",
  fill: "fill # accent",
  words: "text #",
} as const;
type ActionName = keyof typeof ACTIONS;
const NAMES = Object.keys(ACTIONS) as Array<ActionName>;
const PLACES: Partial<Record<ActionName, string>> = {
  move: "translate:120px -40px",
  size: "scale:1.5",
  turn: "rotate:30deg",
};

/** Every pair of actions on one element, each pair on its own element and its own button. */
function pairsSlide(together: boolean) {
  const pairs = NAMES.flatMap((a) => NAMES.map((b) => [a, b] as const));
  const html = pairs
    .map(([a, b], at) => {
      const id = `t${String(at).padStart(3, "0")}`;
      const left = 20 + (at % 8) * 236;
      const top = 20 + Math.floor(at / 8) * 130;
      const does = [ACTIONS[a], ACTIONS[b]].map((one) => one.replace("#", id));
      return (
        `<button data-tj-id="b${id}" data-tj-do="${does.join(together ? ", " : "; ")}" data-tj-text="New" style="left:${left}px;top:${top}px;width:40px;height:40px">Go</button>` +
        `<p data-tj-id="${id}" style="left:${left + 60}px;top:${top}px;width:120px;height:60px;background:rgb(1, 2, 3)">Old</p>` +
        `<p data-tj-ref="${id}" style="left:${left + 60}px;top:${top}px;width:120px;height:60px;visibility:hidden;${[
          a,
          b,
        ]
          .flatMap((one) => (PLACES[one] === undefined ? [] : [one]))
          .slice(-1)
          .map((one) => PLACES[one])
          .join("")}"></p>`
      );
    })
    .join("\n");
  return { pairs, html };
}

describe("slidePlayPage actions on one element", () => {
  it.each([
    { together: false, echo: false },
    { together: true, echo: false },
    { together: false, echo: true },
    { together: true, echo: true },
  ])(
    "ends every pair where it should, on the first click and the next (together: $together, told back what it said: $echo)",
    async ({ together, echo }) => {
      const { pairs, html } = pairsSlide(together);
      await using page = await openSlide(html, { timeScale: 0.1, echo });
      const view = page.doc.defaultView!;
      const groups = together ? 1 : 2;
      const failed: Array<string> = [];
      for (const [at, [a, b]] of pairs.entries()) {
        const id = `t${String(at).padStart(3, "0")}`;
        const el = page.el(`[data-tj-id="${id}"]`);
        const want = page.el(`[data-tj-ref="${id}"]`).getBoundingClientRect();
        const last = [a, b].filter((one) => one === "show" || one === "hide").at(-1);
        for (const click of [1, 2]) {
          const before = page.states.length;
          page.el(`[data-tj-id="b${id}"]`).click();
          await vi.waitFor(() => {
            expect(page.states.length).toBeGreaterThanOrEqual(before + groups);
            expect(page.doc.getAnimations()).toHaveLength(0);
          });
          const box = el.getBoundingClientRect();
          const style = view.getComputedStyle(el);
          const wrong = [
            !el.hasAttribute("data-tj-veil") && style.opacity === "1"
              ? last !== "hide"
              : last === "hide",
            [box.left - want.left, box.top - want.top, box.width - want.width].every(
              (gap) => Math.abs(gap) < 0.5,
            ),
            style.backgroundColor ===
              (a === "fill" || b === "fill" ? "rgb(47, 91, 234)" : "rgb(1, 2, 3)"),
            el.textContent === (a === "words" || b === "words" ? "New" : "Old"),
          ].flatMap((ok, place) => (ok ? [] : [["shown", "placed", "fill", "words"][place]]));
          if (wrong.length > 0) failed.push(`${a}, ${b} click ${click}: ${wrong.join(" ")}`);
        }
      }
      expect(failed).toEqual([]);
    },
  );
});
