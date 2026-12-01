import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { newBoardSlide } from "../boardSlide.logic";
import { SLIDE_EDIT_MARGIN, SLIDE_WIDTH } from "./slideEdit.logic";
import { SlideEditor, type SlideEditorProps } from "./SlideEditor";
import { slideDefaultPage, slideLayoutPage } from "./slideLayouts";
import { slideThemeOf } from "./slideTheme.logic";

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

const slideFrame = () => page.getByTitle("Slide", { exact: true }).last();

/** Clicks the middle of the slide until its frame has loaded and the title is selected. */
const selectTitle = async () =>
  vi.waitFor(async () => {
    await userEvent.click(slideFrame());
    await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
  });

/** Where a point on the slide is on the frame, which has room around the slide. */
const onFrame = (x: number, y: number) => {
  const width = slideFrame().element().getBoundingClientRect().width;
  const scale = width / (SLIDE_WIDTH + SLIDE_EDIT_MARGIN * 2);
  return { x: (SLIDE_EDIT_MARGIN + x) * scale, y: (SLIDE_EDIT_MARGIN + y) * scale };
};

/** The last page saved, read back. */
const lastSaved = (onWrite: ReturnType<typeof vi.fn>) =>
  new DOMParser().parseFromString(String(onWrite.mock.calls.at(-1)?.[1]), "text/html");

const done = () => userEvent.click(page.getByRole("button", { name: "Done" }));

describe("SlideEditor", () => {
  it("saves the slide with a Design change made to what was clicked", async () => {
    const onWrite = vi.fn();
    const onClose = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, onClose }));
    await expect.element(page.getByRole("heading", { name: "Launch deck" })).toBeVisible();
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await expect
      .element(page.getByRole("combobox", { name: "Text weight" }))
      .toHaveTextContent("Bold");
    await done();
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
    await selectTitle();
    await userEvent.click(slideFrame(), { position: onFrame(40, 40) });
    await expect.element(page.getByText("Skip this slide when presenting")).toBeVisible();
    await userEvent.click(slideFrame());
    const size = page.getByRole("textbox", { name: "Text size" });
    await userEvent.fill(size, "60");
    await userEvent.keyboard("{Enter}");
    await done();
    const lines = [...lastSaved(onWrite).querySelectorAll<HTMLElement>("section > div > p")];
    expect(lines.map((line) => line.style.fontSize)).toEqual(["60px", "30px"]);
  });

  it("moves what is selected to a typed position, and grabs an element from the slide's edge", async () => {
    const edged = FILLED.replace("left:160px;top:90px", "left:-40px;top:90px");
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: edged, removable: true }] }),
    );
    // Its part off the slide's left edge is still there to click.
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(-20, 500) });
      await expect.element(page.getByRole("textbox", { name: "X" })).toHaveValue("-40");
    });
    await userEvent.fill(page.getByRole("textbox", { name: "X" }), "300");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("textbox", { name: "X" })).toHaveValue("300");
    await done();
    expect(lastSaved(onWrite).querySelector<HTMLElement>("section > h1")?.style.left).toBe("300px");
  });

  it("gives what is selected an animation from the Animate tab, and the slide a transition", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("tab", { name: "Animate" }));
    await userEvent.click(page.getByRole("combobox", { name: "Appear" }));
    await userEvent.click(page.getByRole("option", { name: "Rise" }));
    await expect.element(page.getByRole("list", { name: "Animation order" })).toBeVisible();
    await expect.element(page.getByText("Click 1")).toBeVisible();
    await userEvent.click(slideFrame(), { position: onFrame(40, 1060) });
    await userEvent.click(page.getByRole("combobox", { name: "Transition" }));
    await userEvent.click(page.getByRole("option", { name: "Push left" }));
    await done();
    const saved = lastSaved(onWrite);
    const title = saved.querySelector("section > h1");
    expect(title?.getAttribute("data-tj-build")).toBe("rise");
    expect(title?.getAttribute("data-tj-step")).toBe("1");
    expect(saved.querySelector("section")?.getAttribute("data-tj-transition")).toBe("push-left");
  });

  it("locks and hides from Layers, skips the slide, and keeps speaker notes", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    const layers = page.getByRole("region", { name: "Layers" });
    await expect.element(layers.getByText("Big title")).toBeVisible();
    await userEvent.click(layers.getByRole("button", { name: "Lock Big title" }));
    await userEvent.click(layers.getByRole("button", { name: "Hide Subtitle" }));
    await expect.element(layers.getByRole("button", { name: "Show Subtitle" })).toBeVisible();
    await userEvent.click(page.getByRole("switch", { name: "Skip this slide when presenting" }));
    await userEvent.fill(
      page.getByRole("textbox", { name: "Speaker notes" }),
      "Open with the ask.",
    );
    await userEvent.click(layers.getByText("Big title"));
    await done();
    const saved = lastSaved(onWrite);
    expect(saved.querySelector("section > h1")?.hasAttribute("data-tj-lock")).toBe(true);
    const subtitle = saved.querySelector<HTMLElement>("section > p");
    expect(subtitle?.hasAttribute("data-tj-hide")).toBe(true);
    expect(subtitle?.style.visibility).toBe("hidden");
    expect(saved.querySelector("section")?.hasAttribute("data-tj-skip")).toBe(true);
    expect(saved.querySelector('meta[name="tinkjam-notes"]')?.getAttribute("content")).toBe(
      "Open with the ask.",
    );
  });

  it("groups what is selected into one element, and never picks a locked one on the slide", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(slideFrame(), { position: onFrame(300, 290), modifiers: ["Shift"] });
    await expect.element(page.getByText("2 selected")).toBeVisible();
    await userEvent.keyboard("{Control>}g{/Control}");
    await expect.element(page.getByRole("button", { name: "Ungroup" })).toBeVisible();
    // Double-click goes into the group to pick one thing in it; Escape comes back out.
    await userEvent.dblClick(slideFrame(), { position: onFrame(300, 290) });
    await expect
      .element(page.getByRole("heading", { name: "Text", exact: true }).first())
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("heading", { name: "Group", exact: true })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Lock", exact: true }));
    await userEvent.click(slideFrame(), { position: onFrame(40, 1060) });
    await userEvent.click(slideFrame());
    await expect.element(page.getByText("Skip this slide when presenting")).toBeVisible();
    await done();
    const group = lastSaved(onWrite).querySelector<HTMLElement>("section > div[data-tj-group]");
    expect(group?.hasAttribute("data-tj-lock")).toBe(true);
    expect(group?.style.left).toBe("128px");
    const title = group?.querySelector<HTMLElement>(":scope > h1");
    const subtitle = group?.querySelector<HTMLElement>(":scope > p");
    // Each keeps its place on the slide, now measured from the group's corner.
    expect([title?.style.left, title?.style.top]).toEqual(["32px", "0px"]);
    expect([subtitle?.style.left, subtitle?.style.top]).toEqual(["0px", "186px"]);
  });

  it("moves several selected things as one, and gives each the size and opacity typed", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(slideFrame(), { position: onFrame(300, 290), modifiers: ["Shift"] });
    await expect.element(page.getByText("2 selected")).toBeVisible();
    await userEvent.fill(page.getByRole("textbox", { name: "X" }), "100");
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(page.getByRole("textbox", { name: "Width" }), "900");
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(page.getByRole("textbox", { name: "Opacity" }), "50");
    await userEvent.keyboard("{Enter}");
    await done();
    const saved = lastSaved(onWrite);
    const title = saved.querySelector<HTMLElement>("section > h1");
    const subtitle = saved.querySelector<HTMLElement>("section > p");
    expect([title?.style.left, subtitle?.style.left]).toEqual(["132px", "100px"]);
    expect([title?.style.width, subtitle?.style.width]).toEqual(["900px", "900px"]);
    expect([title?.style.opacity, subtitle?.style.opacity]).toEqual(["0.5", "0.5"]);
  });

  it("reorders the deck by dragging a slide in the rail", async () => {
    const onMove = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onMove }));
    await userEvent.dragAndDrop(
      page.getByRole("button", { name: "Slide 1", exact: true }),
      page.getByRole("button", { name: "Slide 2", exact: true }),
      { targetPosition: { x: 40, y: 80 } },
    );
    expect(onMove).toHaveBeenCalledWith("one", 1);
  });

  it("keeps a chosen image file with the board, puts it on the slide, and replaces it in place", async () => {
    const onWrite = vi.fn();
    const first = "https://boards.example.com/api/boards/pictures/share-one/first";
    const second = "https://boards.example.com/api/boards/pictures/share-one/second";
    const uploadPicture = vi
      .fn()
      .mockResolvedValueOnce({ src: first })
      .mockResolvedValueOnce({ src: second });
    const png = await new Promise<Blob>((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      canvas.toBlob((blob) => resolve(blob!), "image/png");
    });
    const file = new File([png], "photo.png", { type: "image/png" });
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, uploadPicture }));
    await selectTitle();
    const chooser = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(page.elementLocator(chooser), file);
    await expect.element(page.getByRole("button", { name: "Replace with a file" })).toBeVisible();
    expect(uploadPicture).toHaveBeenCalledOnce();
    const replacer = document.querySelector<HTMLInputElement>(
      'aside[aria-label="Slide settings"] input[type="file"]',
    )!;
    await userEvent.upload(page.elementLocator(replacer), file);
    await vi.waitFor(() => expect(uploadPicture).toHaveBeenCalledTimes(2));
    await done();
    const images = lastSaved(onWrite).querySelectorAll<HTMLImageElement>("section > img");
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("src")).toBe(second);
    expect([images[0]?.style.width, images[0]?.style.height]).toEqual(["400px", "300px"]);
  });

  it("adds a new slide after the open one and opens it when the board has it", async () => {
    const onAdd = vi.fn();
    const onOpen = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onAdd, onOpen }));
    await userEvent.click(page.getByRole("button", { name: "New slide", exact: true }));
    expect(onAdd).toHaveBeenCalledWith("one", slideDefaultPage(2, undefined));
    await screen.rerender(
      editor({
        onAdd,
        onOpen,
        slides: [...deck, { id: "three", body: newBoardSlide(), removable: true }],
      }),
    );
    expect(onOpen).toHaveBeenCalledWith("three");
  });

  it("adds a slide from a layout in the deck's theme", async () => {
    const onAdd = vi.fn();
    const themed = [
      { id: "one", body: slideLayoutPage("title", "night"), removable: true },
      ...deck.slice(1),
    ];
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onAdd, slides: themed }));
    await userEvent.click(page.getByRole("button", { name: "New slide from a layout" }));
    await userEvent.click(page.getByRole("button", { name: "Two columns" }));
    expect(onAdd).toHaveBeenCalledWith("one", slideLayoutPage("two-columns", "night"));
    await expect.element(page.getByRole("dialog", { name: "New slide" })).not.toBeInTheDocument();
  });

  it("changes the theme of every themed slide as one step that Undo takes back and Redo repeats", async () => {
    const onWrite = vi.fn();
    const themed = [
      { id: "one", body: slideLayoutPage("title", "clean"), removable: true },
      { id: "two", body: slideLayoutPage("quote", "paper"), removable: true },
      { id: "own", body: newBoardSlide(), removable: true },
    ];
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, slides: themed }));
    await userEvent.click(page.getByRole("button", { name: "Theme: Clean" }));
    await expect
      .element(page.getByText("Changes the look of 2 slides. 1 slide keeps its own look."))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Night" }));
    const writes = () =>
      new Map(onWrite.mock.calls.map(([id, body]) => [id, slideThemeOf(String(body))]));
    expect(writes()).toEqual(new Map([["two", "night"]]));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    expect(writes()).toEqual(new Map([["two", "paper"]]));
    await userEvent.click(page.getByRole("button", { name: "Redo" }));
    expect(writes()).toEqual(new Map([["two", "night"]]));
    await done();
    expect(writes()).toEqual(
      new Map([
        ["two", "night"],
        ["one", "night"],
      ]),
    );
    expect(onWrite.mock.calls.some(([id]) => id === "own")).toBe(false);
  });

  it("puts someone else's change to another part of the slide together with unsaved edits", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await expect.element(page.getByText("Saving…")).toBeVisible();
    const theirs = FILLED.replace(">Subtitle<", ">Their subtitle<");
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: theirs, removable: true }] }),
    );
    await done();
    const saved = lastSaved(onWrite);
    expect(saved.querySelector<HTMLElement>("section > h1")?.style.fontWeight).toBe("700");
    expect(saved.querySelector("section > p")?.textContent).toBe("Their subtitle");
  });

  it("keeps its saved change when someone else's, made at the same time, lands after it", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await done();
    const mine = String(onWrite.mock.calls.at(-1)?.[1]);
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: mine, removable: true }] }),
    );
    const theirs = FILLED.replace(">Subtitle<", ">Their subtitle<");
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: theirs, removable: true }] }),
    );
    await expect.element(page.getByText("Saving…")).toBeVisible();
    await done();
    const saved = lastSaved(onWrite);
    expect(saved.querySelector<HTMLElement>("section > h1")?.style.fontWeight).toBe("700");
    expect(saved.querySelector("section > p")?.textContent).toBe("Their subtitle");
  });
});
