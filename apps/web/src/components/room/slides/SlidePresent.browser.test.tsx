import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { GuestId, type RoomPresenting } from "@t3tools/contracts";

import { SlidePresent, type SlidePresentLive } from "./SlidePresent";
import { slidePlayCommand } from "./slidePlay.logic";
import { slidePresentMessage, slidePresentPage } from "./slidePresent.logic";

/** A slide whose own script tells the test how many of its builds are showing. */
const slide = (title: string, section = "", children = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${title}</title>
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;background:#fff}section>*{position:absolute;margin:0}</style>
</head>
<body>
<section${section}>
<h1 style="left:100px;top:100px">${title}</h1>
${children}
</section>
<script>
const report = () => parent.postMessage({ own: document.title, shown: document.querySelectorAll("[data-tj-build][data-tj-shown]").length }, "*");
new MutationObserver(report).observe(document.querySelector("section"), { attributes: true, subtree: true });
report();
</script>
</body>
</html>`;

const TWO_STEPS =
  '<p data-tj-build="fade" data-tj-step="1" style="left:100px;top:300px">One</p><p data-tj-build="rise" data-tj-step="2" style="left:100px;top:400px">Two</p>';

/** What each slide's page last said: how many of its builds show. */
function listen(): Disposable & { readonly shown: Map<string, number> } {
  const shown = new Map<string, number>();
  const heard = (event: MessageEvent) => {
    const data: unknown = event.data;
    if (typeof data !== "object" || data === null || !("own" in data) || !("shown" in data)) return;
    if (typeof data.own === "string" && typeof data.shown === "number") {
      shown.set(data.own, data.shown);
    }
  };
  window.addEventListener("message", heard);
  return { shown, [Symbol.dispose]: () => window.removeEventListener("message", heard) };
}

/** The slide each stage in `root` shows: the frame that is visible. */
const showing = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>("[data-slide-stage]")].map(
    (stage) =>
      [...stage.querySelectorAll<HTMLIFrameElement>(":scope > iframe[data-slide-frame]")].find(
        (frame) => frame.style.visibility === "visible",
      )?.dataset.slideFrame,
  );

const shownFrame = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLIFrameElement>("iframe[data-slide-frame]")].find(
    (frame) => frame.style.visibility === "visible",
  )!;

/** What the slide shown in `root` tells Present, as its own script would. */
const frameSays = (root: ParentNode, said: Record<string, unknown>) =>
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { source: "tinkjam-present", ...said },
      source: shownFrame(root).contentWindow,
    }),
  );

const controlsShown = () =>
  !page
    .getByRole("toolbar", { name: "Presenting" })
    .element()
    .parentElement!.className.includes("pointer-events-none");

/**
 * Fingers on a page, each `[x, y]` for a tap or `[x, y, toX, toY]` for a stroke, in parts of the
 * page from 0 to 1. All go down, then all lift; one still finger also clicks.
 */
const touch = (frame: HTMLIFrameElement, ...fingers: ReadonlyArray<ReadonlyArray<number>>) => {
  const view = frame.contentWindow!;
  const doc = frame.contentDocument!;
  const at = (x: number, y: number) => ({
    clientX: x * view.innerWidth,
    clientY: y * view.innerHeight,
  });
  const under = (x: number, y: number) => {
    const { clientX, clientY } = at(x, y);
    return doc.elementFromPoint(clientX, clientY) ?? doc.body;
  };
  const downAt = fingers.map(([x = 0, y = 0]) => under(x, y));
  const send = (type: string, id: number, x: number, y: number) =>
    (downAt[id] ?? doc.body).dispatchEvent(
      new PointerEvent(type, {
        pointerType: "touch",
        pointerId: id + 1,
        button: 0,
        bubbles: true,
        ...at(x, y),
      }),
    );
  fingers.forEach(([x = 0, y = 0], id) => send("pointerdown", id, x, y));
  fingers.forEach(([x = 0, y = 0, toX = x, toY = y], id) => send("pointerup", id, toX, toY));
  const [only] = fingers;
  if (fingers.length === 1 && only?.length === 2) {
    under(only[0]!, only[1]!).dispatchEvent(
      new MouseEvent("click", {
        button: 0,
        bubbles: true,
        cancelable: true,
        ...at(only[0]!, only[1]!),
      }),
    );
  }
};

const present = (slides: ReadonlyArray<{ id: string; body: string }>, slideId: string) => {
  const onShow = vi.fn();
  const onClose = vi.fn();
  return {
    onShow,
    onClose,
    screen: render(
      <SlidePresent
        slides={slides}
        slideId={slideId}
        title="Pitch"
        timeScale={0}
        onShow={onShow}
        onClose={onClose}
      />,
    ),
  };
};

const ada = (slideId: string, step = 0): RoomPresenting => ({
  deckId: "deck",
  guestId: GuestId.make("ada"),
  slideId,
  step,
  followers: 1,
});

/** Present on a board that passes presenting on; `show` is where this deck's presenter is. */
function liveWith(
  show: RoomPresenting | null,
  calls: Pick<SlidePresentLive, "present" | "following"> & Partial<SlidePresentLive>,
) {
  return {
    show,
    me: GuestId.make("me"),
    canPresent: true,
    follow: false,
    nameOf: (guestId: GuestId) => (guestId === "ada" ? "Ada" : "Bea"),
    stream: "page",
    reaction: null,
    stop: () => {},
    leave: () => {},
    react: () => 0,
    ...calls,
  } satisfies SlidePresentLive;
}

describe("SlidePresent", () => {
  it("follows the presenter's slide and step, steps away on its own, and comes back", async () => {
    using pages = listen();
    const calls = { present: vi.fn(async () => "ok" as const), following: vi.fn() };
    const slides = [
      { id: "a", body: slide("A", "", TWO_STEPS) },
      { id: "b", body: slide("B", ' data-tj-transition="fade"') },
      { id: "c", body: slide("C") },
    ];
    const at = (show: RoomPresenting | null) => (
      <SlidePresent
        slides={slides}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(show, calls)}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    await using screen = await render(at(ada("a", 1)));
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(1));
    await expect.element(view.getByText("Following Ada")).toBeInTheDocument();
    expect(calls.following).toHaveBeenCalledWith(true);

    await screen.rerender(at(ada("b")));
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));

    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["c"]));
    await expect.element(view.getByText("Ada is on slide 2")).toBeInTheDocument();
    // Away, the presenter moving on leaves this page where it is.
    await screen.rerender(at(ada("a", 2)));
    await expect.element(view.getByText("Ada is on slide 1")).toBeInTheDocument();
    expect(showing(view.element())).toEqual(["c"]);

    await view.getByRole("button", { name: "Back to presenter" }).click();
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(2));

    await screen.rerender(at(null));
    await expect.element(view.getByText("Ada stopped presenting")).toBeInTheDocument();
    expect(showing(view.element())).toEqual(["a"]);
    expect(calls.present).not.toHaveBeenCalled();
  });

  it("waits with the presenter's slide while their connection is down, and follows them again when it is back", async () => {
    const calls = { present: vi.fn(async () => "ok" as const), following: vi.fn() };
    const slides = [
      { id: "a", body: slide("A") },
      { id: "b", body: slide("B") },
      { id: "c", body: slide("C") },
    ];
    const at = (show: RoomPresenting | null) => (
      <SlidePresent
        slides={slides}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(show, calls)}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    await using screen = await render(at(ada("b")));
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    await screen.rerender(at({ ...ada("b"), away: true }));
    await expect
      .element(view.getByText("Ada's connection dropped. Waiting for it to come back…"))
      .toBeInTheDocument();
    await expect.element(view.getByRole("button", { name: "Take over" })).toBeInTheDocument();
    expect(showing(view.element())).toEqual(["b"]);
    // Looking around meanwhile, then the presenter is back on another slide.
    await userEvent.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    await screen.rerender(at(ada("c")));
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["c"]));
    await expect.element(view.getByText("Following Ada")).toBeInTheDocument();

    await screen.rerender(at({ ...ada("c"), away: true }));
    await screen.rerender(at(null));
    await expect.element(view.getByText("Ada stopped presenting")).toBeInTheDocument();
    expect(calls.present).not.toHaveBeenCalled();
  });

  it("hears a finger on a presented slide: a tap, a swipe, and two fingers", async () => {
    const heard: unknown[] = [];
    const hear = (event: MessageEvent) => heard.push(event.data);
    window.addEventListener("message", hear);
    using _hearing = { [Symbol.dispose]: () => window.removeEventListener("message", hear) };
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:0;top:0;width:640px;height:360px;border:0";
    using _frame = { [Symbol.dispose]: () => frame.remove() };
    // A card in the top left, a picture to compare in the top right: theirs to press and drag.
    const pieces =
      '<div data-tj-play="reveal" data-tj-id="card01" style="left:0;top:0;width:400px;height:300px"></div><div data-tj-play="compare" data-tj-id="pics01" style="left:1500px;top:0;width:420px;height:300px"></div>';
    await new Promise<void>((loaded) => {
      frame.addEventListener("load", () => loaded(), { once: true });
      frame.srcdoc = slidePresentPage(slide("A", "", pieces), 0);
      document.body.append(frame);
    });
    frame.contentWindow!.postMessage(slidePlayCommand({ type: "shown", on: true }), "*");
    const section = frame.contentDocument!.querySelector("section")!;
    await vi.waitFor(() => expect(section.hasAttribute("data-tj-live")).toBe(true));
    touch(frame, [0.1, 0.1]);
    touch(frame, [0.95, 0.1, 0.8, 0.12]);
    const said = () =>
      heard
        .map((data) => slidePresentMessage(data))
        .filter((message) => message !== null && message.type !== "move");
    touch(frame, [0.5, 0.95]);
    touch(frame, [0.8, 0.5, 0.2, 0.52]);
    touch(frame, [0.2, 0.5, 0.8, 0.5]);
    touch(frame, [0.4, 0.5], [0.6, 0.5]);
    await vi.waitFor(() =>
      expect(said()).toEqual([
        { type: "click", y: 0.95, touch: true },
        { type: "swipe", forward: true },
        { type: "swipe", forward: false },
        { type: "controls" },
      ]),
    );
    expect(
      frame.contentDocument!.querySelector("[data-tj-id=card01]")!.hasAttribute("data-tj-on"),
    ).toBe(true);
  });

  it("moves through the deck by touch, and shows the controls for a tap at the bottom or two fingers", async () => {
    const slides = [
      { id: "a", body: slide("A") },
      { id: "b", body: slide("B") },
      { id: "c", body: slide("C") },
    ];
    const { screen, onClose } = present(slides, "a");
    await using _screen = await screen;
    const view = page.getByRole("dialog", { name: "Presenting Pitch" }).element();
    await vi.waitFor(() => expect(showing(view)).toEqual(["a"]));
    frameSays(view, { type: "click", y: 0.4, touch: true });
    await vi.waitFor(() => expect(showing(view)).toEqual(["b"]));
    frameSays(view, { type: "swipe", forward: true });
    await vi.waitFor(() => expect(showing(view)).toEqual(["c"]));
    frameSays(view, { type: "swipe", forward: false });
    await vi.waitFor(() => expect(showing(view)).toEqual(["b"]));

    frameSays(view, { type: "move", y: 0.2 });
    await vi.waitFor(() => expect(controlsShown()).toBe(false));
    frameSays(view, { type: "click", y: 0.95, touch: true });
    await vi.waitFor(() => expect(controlsShown()).toBe(true));
    expect(showing(view)).toEqual(["b"]);
    frameSays(view, { type: "move", y: 0.2 });
    await vi.waitFor(() => expect(controlsShown()).toBe(false));
    frameSays(view, { type: "controls" });
    await vi.waitFor(() => expect(controlsShown()).toBe(true));
    expect(showing(view)).toEqual(["b"]);
    await page.getByRole("button", { name: "Stop presenting" }).click();
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a follower's controls for a tap, without leaving the presenter", async () => {
    const calls = { present: vi.fn(async () => "ok" as const), following: vi.fn() };
    await using _screen = await render(
      <SlidePresent
        slides={[
          { id: "a", body: slide("A") },
          { id: "b", body: slide("B") },
        ]}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(ada("a"), calls)}
        onShow={() => {}}
        onClose={() => {}}
      />,
    );
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    frameSays(view.element(), { type: "move", y: 0.2 });
    await vi.waitFor(() => expect(controlsShown()).toBe(false));
    frameSays(view.element(), { type: "click", y: 0.4, touch: true });
    await vi.waitFor(() => expect(controlsShown()).toBe(true));
    expect(showing(view.element())).toEqual(["a"]);
    await expect.element(view.getByText("Following Ada")).toBeInTheDocument();
    await expect.element(view.getByRole("button", { name: /^React / }).first()).toBeEnabled();
  });

  it("presents to the others, and follows instead when someone else holds the deck", async () => {
    const calls = {
      present: vi.fn(async () => "ok" as const),
      following: vi.fn(),
      leave: vi.fn(),
    };
    const slides = [
      { id: "a", body: slide("A") },
      { id: "b", body: slide("B") },
    ];
    const at = (show: RoomPresenting | null) => (
      <SlidePresent
        slides={slides}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(show, calls)}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    await using screen = await render(at(null));
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() =>
      expect(calls.present).toHaveBeenLastCalledWith({ slideId: "a", step: 0 }, null, false),
    );
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() =>
      expect(calls.present).toHaveBeenLastCalledWith({ slideId: "b", step: 0 }, null, false),
    );
    await screen.rerender(at({ ...ada("b"), guestId: GuestId.make("me"), followers: 3 }));
    await expect.element(view.getByText("3 following")).toBeInTheDocument();
    // The page going away (a reload, a closed tab) says so at once, while it presents.
    window.dispatchEvent(new Event("pagehide"));
    expect(calls.leave).toHaveBeenCalledOnce();

    // Bea took the deck over: this page follows her and says so.
    await screen.rerender(at({ ...ada("a"), guestId: GuestId.make("bea") }));
    await expect.element(view.getByText("Bea took over presenting")).toBeInTheDocument();
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    expect(calls.following).toHaveBeenCalledWith(true);
    window.dispatchEvent(new Event("pagehide"));
    expect(calls.leave).toHaveBeenCalledOnce();
  });

  it("takes back this person's own presentation where it was, once their old page is gone", async () => {
    const calls = { present: vi.fn(async () => "ok" as const), following: vi.fn() };
    const slides = [
      { id: "a", body: slide("A") },
      { id: "b", body: slide("B", "", TWO_STEPS) },
    ];
    const left = { ...ada("b", 1), guestId: GuestId.make("me"), away: true as const };
    await using _screen = await render(
      <SlidePresent
        slides={slides}
        slideId="b"
        step={1}
        title="Pitch"
        timeScale={0}
        live={liveWith(left, calls)}
        onShow={() => {}}
        onClose={() => {}}
      />,
    );
    await vi.waitFor(() =>
      expect(calls.present).toHaveBeenLastCalledWith({ slideId: "b", step: 1 }, null, false),
    );
    expect(calls.following).not.toHaveBeenCalled();
  });

  it("plays a slide's steps, then moves to the next slide, which moves on by itself", async () => {
    using pages = listen();
    const shown = present(
      [
        { id: "a", body: slide("A", "", TWO_STEPS) },
        { id: "b", body: slide("B", ' data-tj-transition="push-left" data-tj-advance="0"') },
        { id: "c", body: slide("C") },
      ],
      "a",
    );
    await using _screen = await shown.screen;
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await expect.element(view.getByText(/^1 \/ 3/)).toBeInTheDocument();
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(0));

    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(1));
    await userEvent.keyboard(" ");
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(2));
    expect(shown.onShow).not.toHaveBeenCalled();

    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(shown.onShow.mock.calls).toEqual([["b"], ["c"]]));
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["c"]));
    await expect.element(view.getByText(/^3 \/ 3/)).toBeInTheDocument();
  });

  it("goes back across a slide boundary to the slide before at its end, then undoes its steps", async () => {
    using pages = listen();
    const shown = present(
      [
        { id: "a", body: slide("A", "", TWO_STEPS) },
        { id: "b", body: slide("B", ' data-tj-transition="fade"') },
      ],
      "b",
    );
    await using _screen = await shown.screen;
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    // The slide before waits at its end, so going back shows it with everything built.
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(2));

    await userEvent.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    await expect.element(view.getByText(/^1 \/ 2/)).toBeInTheDocument();
    expect(pages.shown.get("A")).toBe(2);
    await userEvent.keyboard("{Backspace}");
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(1));
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    // A slide left behind going forwards waits at its end again.
    await vi.waitFor(() => expect(pages.shown.get("A")).toBe(2));
  });

  it("leaves out a skipped slide and counts only the slides shown", async () => {
    // A full-screen window can't be resized: this one stays a phone's width.
    if (document.fullscreenElement !== null) await document.exitFullscreen();
    using _windowed = vi.spyOn(document, "fullscreenEnabled", "get").mockReturnValue(false);
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(360, 740);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    const shown = present(
      [
        { id: "a", body: slide("A") },
        { id: "s", body: slide("Skipped", " data-tj-skip") },
        { id: "b", body: slide("B") },
      ],
      "a",
    );
    await using _screen = await shown.screen;
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await expect.element(view.getByText(/^1 \/ 2/)).toBeInTheDocument();
    // Its controls fit a phone-wide window.
    const bar = view.getByRole("toolbar", { name: "Presenting" }).element().getBoundingClientRect();
    expect(bar.left).toBeGreaterThanOrEqual(0);
    expect(bar.right).toBeLessThanOrEqual(360);
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(view.getByText(/^2 \/ 2/)).toBeInTheDocument();
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    expect(shown.onShow.mock.calls).toEqual([["b"]]);
    await userEvent.keyboard("1{Enter}");
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
  });

  it("shows the presenter view in this window when the audience window cannot open", async () => {
    const shown = present(
      [
        { id: "a", body: slide("A") },
        { id: "b", body: slide("B") },
      ],
      "a",
    );
    await using _screen = await shown.screen;
    using _open = vi.spyOn(window, "open").mockReturnValue(null);
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    await userEvent.keyboard("p");
    await expect
      .element(view.getByText("The audience window could not open.", { exact: false }))
      .toBeVisible();
    await userEvent.click(view.getByRole("button", { name: "Next", exact: true }));
    await expect.element(view.getByText(/^Slide 2 of 2/)).toBeInTheDocument();
    await userEvent.click(view.getByRole("button", { name: "Leave presenter view" }));
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    await expect.element(view.getByText(/^2 \/ 2/)).toBeInTheDocument();
  });

  it("keeps the presenter view and the audience window in step", async () => {
    const shown = present(
      [
        {
          id: "a",
          body: slide("A", "", TWO_STEPS).replace(
            "</title>",
            '</title><meta name="tinkjam-notes" content="Open with the story.">',
          ),
        },
        { id: "b", body: slide("B") },
      ],
      "a",
    );
    await using _screen = await shown.screen;
    await vi.waitFor(() =>
      expect(showing(page.getByRole("dialog", { name: "Presenting Pitch" }).element())).toEqual([
        "a",
      ]),
    );
    await userEvent.keyboard("p");
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await expect.element(view.getByText(/^Slide 1 of 2/)).toBeInTheDocument();
    await expect.element(view.getByText("Open with the story.")).toBeVisible();
    const audience = window.open("", "tinkjam-audience");
    if (audience === null) throw new Error("No audience window");
    using _audience = { [Symbol.dispose]: () => audience.close() };
    await vi.waitFor(() => expect(showing(audience.document)).toEqual(["a"]));
    await expect.element(view.getByText("Audience window open", { exact: false })).toBeVisible();

    await userEvent.click(view.getByRole("button", { name: "Next", exact: true }));
    await expect.element(view.getByText("Step 1 of 2", { exact: false })).toBeInTheDocument();
    await userEvent.click(view.getByRole("button", { name: "Next", exact: true }));
    await userEvent.click(view.getByRole("button", { name: "Next", exact: true }));
    await expect.element(view.getByText(/^Slide 2 of 2/)).toBeInTheDocument();
    await vi.waitFor(() => expect(showing(audience.document)).toEqual(["b"]));
    // The presenter's own stage, then the end of the slides where the next one would be.
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    await expect.element(view.getByText("That was the last slide.")).toBeVisible();

    // Keys pressed in the audience window move both.
    audience.document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
    await expect.element(view.getByText(/^Slide 1 of 2/)).toBeInTheDocument();
    await vi.waitFor(() => expect(showing(audience.document)).toEqual(["a"]));

    await userEvent.click(view.getByRole("button", { name: "Stop presenting" }));
    expect(shown.onClose).toHaveBeenCalled();
  });
});
