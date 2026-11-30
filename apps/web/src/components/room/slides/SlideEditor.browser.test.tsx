import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { newSlideBody } from "./slideEdit.logic";
import { SlideEditor, type SlideEditorProps } from "./SlideEditor";

// One title that fills the whole slide, so a click anywhere on the slide selects it. No web
// fonts: a stylesheet still loading would hold back the frame's script.
const FILLED = newSlideBody()
  .replace(/<link rel="stylesheet"[^>]*>/, "")
  .replace(
    /<h1 style="[^"]*">Title<\/h1>/,
    '<h1 style="position:absolute;left:0px;top:0px;width:1920px;height:1080px;margin:0;font:400 120px/1.2 Arial,sans-serif">Big title</h1>',
  );

const deck = [
  { id: "one", body: FILLED },
  { id: "two", body: newSlideBody() },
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

  it("adds a new slide after the open one and opens it when the board has it", async () => {
    const onAdd = vi.fn();
    const onOpen = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onAdd, onOpen }));
    await userEvent.click(page.getByRole("button", { name: "New slide" }));
    expect(onAdd).toHaveBeenCalledWith("one", newSlideBody());
    await screen.rerender(
      editor({ onAdd, onOpen, slides: [...deck, { id: "three", body: newSlideBody() }] }),
    );
    expect(onOpen).toHaveBeenCalledWith("three");
  });
});
