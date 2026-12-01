import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { GuestId, type RoomPresenting } from "@t3tools/contracts";

import { SlidePresent, type SlidePresentLive } from "./SlidePresent";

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
  calls: Pick<SlidePresentLive, "present" | "following">,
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
    react: () => {},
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

  it("presents to the others, and follows instead when someone else holds the deck", async () => {
    const calls = { present: vi.fn(async () => "ok" as const), following: vi.fn() };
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

    // Bea took the deck over: this page follows her and says so.
    await screen.rerender(at({ ...ada("a"), guestId: GuestId.make("bea") }));
    await expect.element(view.getByText("Bea took over presenting")).toBeInTheDocument();
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    expect(calls.following).toHaveBeenCalledWith(true);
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
