import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { newBoardSlide } from "../boardSlide.logic";
import { SlideEditor, type SlideEditorProps } from "./SlideEditor";

// One title over most of the slide (one over all of it would be the slide's background), so a
// click in the middle selects it. No web fonts: a stylesheet still loading would hold back the
// frame's script.
const FILLED = newBoardSlide()
  .replace(/<link rel="stylesheet"[^>]*>/, "")
  .replace(
    /<h1 style="[^"]*">Title<\/h1>/,
    '<h1 style="position:absolute;left:160px;top:90px;width:1600px;height:900px;margin:0;font:400 120px/1.2 Arial,sans-serif">Big title</h1>',
  );

const deck = [
  { id: "one", body: FILLED, removable: true },
  { id: "two", body: newBoardSlide(), removable: true },
];

/** The editor is a desktop screen: the test page is a laptop's size until disposed. */
const desktop = async () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1440, 900);
  return { [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height) };
};

const editor = (props: Partial<SlideEditorProps>) => (
  <SlideEditor
    slides={deck}
    slideId="one"
    title="Launch deck"
    onOpen={vi.fn()}
    onWrite={vi.fn()}
    onAdd={vi.fn()}
    onRemove={vi.fn()}
    onMove={vi.fn()}
    onPresent={vi.fn()}
    onClose={vi.fn()}
    {...props}
  />
);

describe("SlideEditor", () => {
  it("saves the slide with a toolbar change made to what was clicked", async () => {
    const onWrite = vi.fn();
    const onClose = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, onClose }));
    const frame = page.getByTitle("Slide", { exact: true }).last();
    await expect.element(page.getByRole("heading", { name: "Launch deck" })).toBeVisible();
    // The frame's script hears the click once it has loaded.
    await vi.waitFor(async () => {
      await userEvent.click(frame);
      await expect.element(page.getByRole("button", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.click(page.getByRole("button", { name: "Text weight" }));
    await userEvent.click(page.getByRole("menuitemradio", { name: "Bold", exact: true }));
    await vi.waitFor(() =>
      expect(page.getByRole("button", { name: "Text weight" }).element().textContent).toBe("Bold"),
    );
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onWrite).toHaveBeenCalledOnce();
    const [slideId, body] = onWrite.mock.calls[0] ?? [];
    expect(slideId).toBe("one");
    const saved = new DOMParser().parseFromString(String(body), "text/html");
    const title = saved.querySelector<HTMLElement>("section > h1");
    expect(title?.textContent).toBe("Big title");
    expect(title?.style.fontWeight).toBe("700");
    expect(saved.querySelector('meta[name="tinkjam"]')).not.toBeNull();
    expect(String(body)).not.toContain("data-tj-");
    expect(String(body)).not.toContain("contenteditable");
  });

  it("treats a shape over the whole slide as its background, and styles all of a note's lines", async () => {
    // A note in the middle with a name line under it, over a frame that covers nearly all of it.
    const layered = newBoardSlide()
      .replace(/<link rel="stylesheet"[^>]*>/, "")
      .replace(
        /<h1 [\s\S]*<\/p>/,
        '<div style="position:absolute;left:32px;top:32px;width:1856px;height:1016px;background:#eeeeee"></div>' +
          '<div style="position:absolute;left:660px;top:340px;width:600px;height:400px;background:#ffe58a;font:400 40px Arial,sans-serif"><p style="margin:0">Note</p><p style="margin:0;font-size:20px">Priya</p></div>',
      );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: layered, removable: true }] }),
    );
    const frame = page.getByTitle("Slide", { exact: true }).last();
    await vi.waitFor(async () => {
      await userEvent.click(frame);
      await expect.element(page.getByRole("button", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.click(frame, { position: { x: 40, y: 40 } });
    await expect.element(page.getByText("Background", { exact: true })).toBeVisible();
    await userEvent.click(frame);
    const size = page.getByRole("spinbutton", { name: "Text size" });
    await userEvent.fill(size, "60");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    const saved = new DOMParser().parseFromString(
      String(onWrite.mock.calls.at(-1)?.[1]),
      "text/html",
    );
    const lines = [...saved.querySelectorAll<HTMLElement>("section > div > p")];
    expect(lines.map((line) => line.style.fontSize)).toEqual(["60px", "30px"]);
  });

  it("adds a new slide after the open one and opens it when the board has it", async () => {
    const onAdd = vi.fn();
    const onOpen = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onAdd, onOpen }));
    await userEvent.click(page.getByRole("button", { name: "New slide" }));
    expect(onAdd).toHaveBeenCalledWith("one", newBoardSlide());
    await screen.rerender(
      editor({
        onAdd,
        onOpen,
        slides: [...deck, { id: "three", body: newBoardSlide(), removable: true }],
      }),
    );
    expect(onOpen).toHaveBeenCalledWith("three");
  });
});
