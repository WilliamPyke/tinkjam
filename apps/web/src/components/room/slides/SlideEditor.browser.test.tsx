import { GuestId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { createAgentActivityStore } from "../AgentCursors";
import { newBoardSlide } from "../boardSlide.logic";
import type { LiveEditLink } from "./liveEditing";
import { SLIDE_CLIP_MIME, slideClipWrite } from "./slideClipboard.logic";
import { SLIDE_EDIT_MARGIN, SLIDE_WIDTH } from "./slideEdit.logic";
import { SlideEditor, type SlideEditorProps, type SlideEditorSlide } from "./SlideEditor";
import { SLIDE_RESTORED_SINCE } from "./slideHistory.logic";
import { slideDraftHash, slideDraftKey } from "./slideSave.logic";
import { slideDefaultPage, slideLayoutPage } from "./slideLayouts";
import { slideFurnitureOf, slideGuidesOf } from "./slideFurniture.logic";
import { slideCustomTheme, slideThemeOf } from "./slideTheme.logic";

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

/** The board's undo for the deck's slides: each change is a step, which goes back and forth. */
const boardSteps = () => {
  let made = 0;
  return {
    mark: (change: () => void) => {
      change();
      made += 1;
      return `step-${made}`;
    },
    travel: vi.fn((_mark: string, _direction: "undo" | "redo") => true),
  };
};

/**
 * A board that keeps its deck: it takes saves, adds a slide and opens it, and takes the editor's
 * slide steps back and forth. `seen` hears the deck after each change.
 */
function DeckBoard({
  initial,
  seen,
}: {
  readonly initial: ReadonlyArray<SlideEditorSlide>;
  readonly seen: (slides: ReadonlyArray<SlideEditorSlide>, open: string) => void;
}) {
  const [state, setState] = useState({ slides: initial, open: initial[0]!.id });
  const now = useRef(state);
  const added = useRef(new Map<string, ReadonlyArray<string>>());
  const gone = useRef(new Map<string, { slide: SlideEditorSlide; at: number }>());
  const set = (next: typeof state) => {
    now.current = next;
    setState(next);
    seen(next.slides, next.open);
  };
  const remove = (id: string) => {
    const at = now.current.slides.findIndex((slide) => slide.id === id);
    gone.current.set(id, { slide: now.current.slides[at]!, at });
    set({ ...now.current, slides: now.current.slides.filter((slide) => slide.id !== id) });
  };
  const putBack = (id: string) => {
    const kept = gone.current.get(id)!;
    set({ ...now.current, slides: now.current.slides.toSpliced(kept.at, 0, kept.slide) });
  };
  return (
    <SlideEditor
      slides={state.slides}
      slideId={state.open}
      title="Launch deck"
      onOpen={(id) => set({ ...now.current, open: id })}
      onWrite={(id, body) =>
        set({
          ...now.current,
          slides: now.current.slides.map((slide) => (slide.id === id ? { ...slide, body } : slide)),
        })
      }
      onAdd={(after, body) => {
        const id = `new-${now.current.slides.length}`;
        const at = now.current.slides.findIndex((slide) => slide.id === after) + 1;
        const slide = {
          id,
          body: body.replace(/<link rel="stylesheet"[^>]*>/, ""),
          removable: true,
        };
        set({ slides: now.current.slides.toSpliced(at, 0, slide), open: id });
      }}
      onRemove={vi.fn()}
      onMove={vi.fn()}
      onPresent={vi.fn()}
      onClose={vi.fn()}
      deckSteps={{
        mark: (change) => {
          const before = now.current.slides.map((slide) => slide.id);
          change();
          const mark = `step-${added.current.size + 1}`;
          added.current.set(
            mark,
            now.current.slides.map((slide) => slide.id).filter((id) => !before.includes(id)),
          );
          return mark;
        },
        travel: (mark, direction) => {
          for (const id of added.current.get(mark) ?? []) {
            if (direction === "undo") remove(id);
            else putBack(id);
          }
          return true;
        },
      }}
    />
  );
}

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

/** Adds a shape from the top bar's Shapes menu. */
const addShape = async (name: string) => {
  await userEvent.click(page.getByRole("button", { name: "Shapes", exact: true }));
  const pick = await vi.waitFor(() => {
    const found = document.querySelector(`[data-slide-shapes] [aria-label="${name}"]`);
    expect(found).not.toBeNull();
    return found!;
  });
  await userEvent.click(page.elementLocator(pick));
};

describe("SlideEditor", () => {
  it("asks this person's agent about the part they picked only when they press Send, saved first", async () => {
    const order: Array<string> = [];
    const onWrite = vi.fn(() => {
      order.push("saved");
      return Promise.resolve(true);
    });
    const send = vi.fn(() => {
      order.push("sent");
      return Promise.resolve(true);
    });
    const ask = {
      targets: [{ id: "box-1", label: "My agent" }],
      initialTarget: "box-1",
      renderModel: undefined,
      sectionId: "deck",
      deckNote: null,
      send,
      writing: () => null,
    };
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, ask }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Ask an agent" }));
    await expect
      .element(page.getByRole("button", { name: "This part" }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.click(page.getByRole("button", { name: "Tighten the words" }));
    await expect
      .element(page.getByRole("textbox", { name: "What to ask" }))
      .toHaveValue("Tighten the words on the parts I picked, keeping what matters.");
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Send", exact: true }));
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(send.mock.calls[0]?.slice(0, 3)).toEqual([
      "box-1",
      "Tighten the words on the parts I picked, keeping what matters.",
      { artifactId: "one", slides: ["one"], focus: { parts: ["Big title"] } },
    ]);
    expect(order).toEqual(["saved", "sent"]);
  });

  it("opens on the agent whose conversation was open beside the board, with what was written to it", async () => {
    const send = vi.fn(() => Promise.resolve(true));
    const clearDraft = vi.fn();
    const ask = {
      targets: [
        { id: "box-1", label: "My agent" },
        { id: "box-2", label: "Research" },
      ],
      initialTarget: "box-1",
      renderModel: undefined,
      sectionId: "deck",
      deckNote: null,
      send,
      writing: () => null,
      renderAgent: (boxId: string) => <p>What {boxId} said</p>,
    };
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ ask, agentStart: { boxId: "box-2", draft: "Make it punchier", clearDraft } }),
    );
    await expect
      .element(page.getByRole("tab", { name: "Agent" }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByText("What box-2 said")).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "What to ask" }))
      .toHaveValue("Make it punchier");
    await expect
      .element(page.getByRole("button", { name: "This slide" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Send", exact: true }));
    await vi.waitFor(() => expect(clearDraft).toHaveBeenCalledOnce());
    expect(send.mock.calls[0]?.slice(0, 3)).toEqual([
      "box-2",
      "Make it punchier",
      { artifactId: "one", slides: ["one"] },
    ]);
    // Once sent, the tab stays with that agent, empty for the next ask.
    await expect.element(page.getByRole("textbox", { name: "What to ask" })).toHaveValue("");
    await expect.element(page.getByText("What box-2 said")).toBeVisible();
  });

  it("opens on Design when no conversation was open beside the board", async () => {
    const ask = {
      targets: [{ id: "box-1", label: "My agent" }],
      initialTarget: "box-1",
      renderModel: undefined,
      sectionId: "deck",
      deckNote: null,
      send: vi.fn(() => Promise.resolve(true)),
      writing: () => null,
    };
    await using _viewport = await desktop();
    await using _screen = await render(editor({ ask }));
    await expect
      .element(page.getByRole("tab", { name: "Design" }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByRole("tab", { name: "Agent" })).toBeVisible();
  });

  it("says an agent is writing the slide, and takes an agent's change back in one press", async () => {
    const undo = vi.fn();
    const ask = {
      targets: [{ id: "box-1", label: "My agent" }],
      initialTarget: "box-1",
      renderModel: undefined,
      sectionId: "deck",
      deckNote: null,
      send: vi.fn(() => Promise.resolve(true)),
      writing: (slideId: string) => (slideId === "one" ? "Your agent is writing…" : null),
    };
    const changed = [
      { id: "one", body: FILLED, removable: true },
      {
        id: "two",
        body: FILLED,
        removable: true,
        agent: { who: "Your agent", before: newBoardSlide(), undo },
      },
    ];
    await using _viewport = await desktop();
    await using screen = await render(editor({ ask, slides: changed }));
    await expect
      .element(page.getByText(/^Your agent is writing… If you change this slide/))
      .toBeVisible();
    await screen.rerender(editor({ ask, slides: changed, slideId: "two" }));
    await expect.element(page.getByText("Your agent changed “Big title”.")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Undo agent's change" }));
    expect(undo).toHaveBeenCalledOnce();
  });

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

  it("makes a list of text set to the middle of its box, and keeps it there", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("button", { name: "Text in the middle" }));
    await userEvent.click(page.getByRole("button", { name: "Bullets" }));
    await expect
      .element(page.getByRole("button", { name: "Bullets" }))
      .toHaveAttribute("aria-pressed", "true");
    await done();
    const list = lastSaved(onWrite).querySelector<HTMLElement>("section > ul");
    expect(list?.textContent).toBe("Big title");
    expect(list?.style.justifyContent).toBe("center");
  });

  it("makes a list of the words being typed, and the typing goes on in it", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Saving…")).not.toBeInTheDocument();
    await userEvent.keyboard("First item");
    await userEvent.click(page.getByRole("button", { name: "Bullets" }));
    await expect
      .element(page.getByRole("button", { name: "Bullets" }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard(" and more{Escape}");
    await done();
    const list = lastSaved(onWrite).querySelector<HTMLElement>("section > ul");
    expect(list?.textContent).toBe("First item and more");
  });

  it("keeps the lines typed with Enter after typing ends, and makes each line a bullet", async () => {
    const typeLines = async (bullets: boolean) => {
      const onWrite = vi.fn();
      await using _viewport = await desktop();
      await using _screen = await render(editor({ onWrite }));
      await selectTitle();
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard("Alpha{Enter}Beta{Shift>}{Enter}{/Shift}Gamma{Escape}");
      if (bullets) await userEvent.click(page.getByRole("button", { name: "Bullets" }));
      await done();
      return lastSaved(onWrite);
    };
    const kept = await typeLines(false);
    expect(kept.querySelector("section > h1")?.innerHTML).toBe("Alpha<br>Beta<br>Gamma");
    const listed = await typeLines(true);
    const items = listed.querySelectorAll("section > ul > li");
    expect(Array.from(items, (item) => item.textContent)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("selects a double-clicked word while typing, and links the word at the cursor", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Saving…")).not.toBeInTheDocument();
    await userEvent.dblClick(slideFrame(), { position: onFrame(460, 160) });
    await userEvent.keyboard("deck{Home}{ArrowRight}");
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.fill(
      page.getByRole("textbox", { name: "Link address" }),
      "https://example.com",
    );
    await userEvent.keyboard("{Enter}");
    await done();
    const title = lastSaved(onWrite).querySelector<HTMLElement>("section > h1");
    expect(title?.textContent).toBe("Big deck");
    expect(title?.querySelector("a")?.textContent).toBe("Big");
  });

  it("types over a layout's placeholder whole, and brings back one left empty", async () => {
    const onWrite = vi.fn();
    const plain = slideLayoutPage("title", undefined, "plain").replace(
      /<link rel="stylesheet"[^>]*>/,
      "",
    );
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: plain, removable: true }] }),
    );
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(300, 370) });
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.dblClick(slideFrame(), { position: onFrame(300, 370) });
    await userEvent.keyboard("Our plan");
    await userEvent.dblClick(slideFrame(), { position: onFrame(200, 655) });
    await userEvent.keyboard("Ship it");
    await userEvent.dblClick(slideFrame(), { position: onFrame(160, 142) });
    await userEvent.keyboard("{Backspace}");
    await userEvent.click(slideFrame(), { position: onFrame(1650, 500) });
    await done();
    const saved = lastSaved(onWrite);
    const at = (name: string) => saved.querySelector(`[data-tj-name="${name}"]`);
    expect([at("Title")?.textContent, at("Title")?.getAttribute("data-tj-prompt")]).toEqual([
      "Our plan",
      "Title",
    ]);
    expect(at("Subtitle")?.textContent).toBe("Ship it");
    expect([at("Label")?.textContent, at("Label")?.getAttribute("data-tj-prompt")]).toEqual([
      "Label",
      "Label",
    ]);
  });

  it("brings back the hint of a placeholder that was typed over and then emptied", async () => {
    const onWrite = vi.fn();
    const plain = slideLayoutPage("title-body", undefined, "plain").replace(
      /<link rel="stylesheet"[^>]*>/,
      "",
    );
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: plain, removable: true }] }),
    );
    const title = () => {
      const saved = lastSaved(onWrite).querySelector('[data-tj-name="Title"]');
      return [saved?.textContent, saved?.getAttribute("data-tj-prompt")];
    };
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(400, 215) });
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
    await userEvent.keyboard("Plan");
    await userEvent.click(slideFrame(), { position: onFrame(1650, 800) });
    await done();
    expect(title()).toEqual(["Plan", "Title"]);
    await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
    await userEvent.keyboard("{Control>}a{/Control}{Delete}");
    await userEvent.click(slideFrame(), { position: onFrame(1650, 800) });
    await done();
    expect(title()).toEqual(["Title", "Title"]);

    await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
    await userEvent.keyboard("Plan{Escape}");
    await done();
    expect(title()).toEqual(["Plan", "Title"]);
    await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
    await userEvent.keyboard("{Control>}a{/Control}{Delete}{Escape}");
    await done();
    expect(title()).toEqual(["Title", "Title"]);
  });

  it("has nothing to undo on a slide after a version is restored", async () => {
    const restored = FILLED.replace("Big title", "Old title");
    const at = "2026-11-30T09:00:00.000Z";
    const history = {
      list: async () => ({
        value: { versions: [{ id: "v1", at, name: "Before", by: [], slides: 2 }] },
      }),
      version: async () => ({
        value: { id: "v1", at, slides: [{ id: "one", body: restored }, deck[1]!] },
      }),
      save: async () => ({ problem: "Not here" }),
      restore: async () => ({ value: { changed: 1, added: 0, removed: 0, kept: 0 } }),
      copy: async () => ({ problem: "Not here" }),
      forget: async () => ({ problem: "Not here" }),
    } as unknown as SlideEditorProps["history"];
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite, history }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await expect.element(page.getByRole("button", { name: "Undo" })).toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: "History" }));
    // The History sheet sits under the editor's own layer: clicked where it is, not through it.
    (page.getByRole("button", { name: /^Before/ }).element() as HTMLButtonElement).click();
    await userEvent.click(page.getByRole("button", { name: "Restore this version" }));
    await userEvent.click(page.getByRole("button", { name: "Restore", exact: true }));
    await expect.element(page.getByText(/^Restored\./)).toBeVisible();
    await screen.rerender(
      editor({ onWrite, history, slides: [{ ...deck[0]!, body: restored }, deck[1]!] }),
    );
    await expect.element(page.getByRole("button", { name: "Undo" })).toBeDisabled();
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

  it("ends a text edit when Speaker notes takes focus", async () => {
    const onWrite = vi.fn();
    const plain = slideLayoutPage("title-body", undefined, "plain").replace(
      /<link rel="stylesheet"[^>]*>/,
      "",
    );
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: plain, removable: true }] }),
    );
    const titles = () =>
      onWrite.mock.calls.map(([, page]) => {
        const title = new DOMParser()
          .parseFromString(String(page), "text/html")
          .querySelector('[data-tj-name="Title"]');
        return [title?.textContent, title?.getAttribute("data-tj-prompt")];
      });
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(400, 215) });
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
    await userEvent.keyboard("Plan");
    await userEvent.click(slideFrame(), { position: onFrame(1650, 800) });
    await vi.waitFor(() => expect(titles()).toContainEqual(["Plan", "Title"]));
    await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
    await userEvent.keyboard("{Control>}a{/Control}{Delete}");
    await userEvent.click(page.getByRole("textbox", { name: "Speaker notes" }));
    await vi.waitFor(() => expect(titles()).toContainEqual(["Title", "Title"]));
  });

  it("keeps a text edit and its selection through Text weight's and Text colour's menus", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{End}{Shift>}{Control>}{ArrowLeft}{/Control}{/Shift}");
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    const colour = page.getByRole("button", { name: /^Text colour: / });
    await userEvent.click(colour);
    await userEvent.click(page.getByRole("button", { name: "Blue", exact: true }));
    await userEvent.click(colour);
    await done();
    // Both went on the word still selected, not on the whole title.
    const title = lastSaved(onWrite).querySelector<HTMLElement>("section > h1");
    expect(title?.style.color).toBe("");
    expect(title?.querySelector('[style*="font-weight"]')?.textContent).toBe("title");
    expect(title?.querySelector('[style*="color"]')?.textContent).toBe("title");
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
    // Locked, it can't be moved or resized by typing either.
    await expect.element(page.getByText("Locked. Unlock it to move or resize it.")).toBeVisible();
    await expect.element(page.getByRole("textbox", { name: "X" })).toBeDisabled();
    await expect.element(page.getByRole("textbox", { name: "Width" })).toBeDisabled();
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

  it("turns by the handle above, snapping to 15 degrees with Shift, and snaps a resized edge", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    // The handle sits 28 screen pixels over the title's top middle; the title's middle is (960, 540).
    const top = onFrame(960, 90);
    const toward = onFrame(960 + 400 * Math.cos(-0.75), 540 + 400 * Math.sin(-0.75));
    await userEvent.keyboard("{Shift>}");
    await userEvent.dragAndDrop(slideFrame(), slideFrame(), {
      sourcePosition: { x: top.x, y: top.y - 28 },
      targetPosition: toward,
    });
    await userEvent.keyboard("{/Shift}");
    await expect.element(page.getByRole("textbox", { name: "Rotation" })).toHaveValue("45");
    await userEvent.fill(page.getByRole("textbox", { name: "Rotation" }), "0");
    await userEvent.keyboard("{Enter}");
    // Its right edge, pulled to 4 pixels short of the slide's, snaps to it.
    await userEvent.dragAndDrop(slideFrame(), slideFrame(), {
      sourcePosition: onFrame(1760, 540),
      targetPosition: onFrame(1916, 540),
    });
    await done();
    const title = lastSaved(onWrite).querySelector<HTMLElement>("section > h1");
    expect([title?.style.left, title?.style.width]).toEqual(["160px", "1760px"]);
  });

  it("resizes several selected things together from the selection's corner", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(slideFrame(), { position: onFrame(300, 290), modifiers: ["Shift"] });
    await expect.element(page.getByText("2 selected")).toBeVisible();
    // The two span (128, 90) to (1760, 990): halved, from its top left corner.
    await userEvent.dragAndDrop(slideFrame(), slideFrame(), {
      sourcePosition: onFrame(1760, 990),
      targetPosition: onFrame(944, 540),
    });
    await done();
    const saved = lastSaved(onWrite);
    const title = saved.querySelector<HTMLElement>("section > h1");
    const subtitle = saved.querySelector<HTMLElement>("section > p");
    expect([title?.style.left, title?.style.top, title?.style.width, title?.style.height]).toEqual([
      "144px",
      "90px",
      "800px",
      "450px",
    ]);
    // Text keeps its size, and its box's height still follows the words.
    expect([subtitle?.style.left, subtitle?.style.width, subtitle?.style.height]).toEqual([
      "128px",
      "550px",
      "",
    ]);
    expect(title?.style.fontSize).toBe("120px");
  });

  it("adds a star from Shapes, with a border, a shadow and words typed in it", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await addShape("Star");
    await expect.element(page.getByRole("heading", { name: "Fill", exact: true })).toBeVisible();
    await userEvent.fill(page.getByRole("textbox", { name: "Border width" }), "6");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(page.getByRole("switch", { name: "Shadow" }));
    await expect.element(page.getByRole("textbox", { name: "Border width" })).toHaveValue("6");
    const field = (name: string) =>
      Number((page.getByRole("textbox", { name }).element() as HTMLInputElement).value);
    await userEvent.dblClick(slideFrame(), {
      position: onFrame(field("X") + field("Width") / 2, field("Y") + field("Height") * 0.6),
    });
    await userEvent.keyboard("Go");
    await userEvent.keyboard("{Escape}");
    await done();
    const star = lastSaved(onWrite).querySelector<HTMLElement>('section > [data-tj-shape="star"]');
    expect(star?.querySelector<HTMLElement>(":scope > [data-tj-fill]")?.style.clipPath).toMatch(
      /^polygon\(50% 0%/,
    );
    const outline = star?.querySelector<SVGElement>(":scope > svg[data-tj-outline] > polygon");
    expect([outline?.style.strokeWidth, outline?.getAttribute("vector-effect")]).toEqual([
      "6px",
      "non-scaling-stroke",
    ]);
    expect(star?.style.filter).toContain("drop-shadow");
    expect(star?.style.boxShadow ?? "").toBe("");
    expect(star?.querySelector(":scope > [data-tj-text]")?.textContent).toBe("Go");
  });

  it("puts a locked element between grouped ones back in its place on Ungroup", async () => {
    const locked = FILLED.replace(
      "<p ",
      '<div data-tj-lock="" data-tj-name="Locked" style="position:absolute;left:0px;top:0px;width:80px;height:80px;background:#000"></div><p ',
    );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: locked, removable: true }] }),
    );
    await selectTitle();
    await userEvent.keyboard("{Control>}a{/Control}");
    await expect.element(page.getByText("2 selected")).toBeVisible();
    await userEvent.keyboard("{Control>}g{/Control}");
    await expect.element(page.getByRole("button", { name: "Ungroup" })).toBeVisible();
    await userEvent.keyboard("{Control>}{Shift>}g{/Shift}{/Control}");
    await expect.element(page.getByText("2 selected")).toBeVisible();
    // Ctrl-click and Shift-click in Layers take one out of the selection and put it back.
    const layers = page.getByRole("region", { name: "Layers" });
    await userEvent.click(layers.getByText("Subtitle"), { modifiers: ["Control"] });
    await expect.element(page.getByRole("textbox", { name: "X" })).toHaveValue("160");
    await userEvent.click(layers.getByText("Subtitle"), { modifiers: ["Shift"] });
    await expect.element(page.getByText("2 selected")).toBeVisible();
    await done();
    const section = lastSaved(onWrite).querySelector("section");
    expect([...(section?.children ?? [])].map((el) => el.localName)).toEqual(["h1", "div", "p"]);
    expect(section?.querySelector("[data-tj-under]")).toBeNull();
  });

  it("puts each new thing from the toolbar a step away from the last, not on top of it", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await addShape("Rectangle");
    await expect.element(page.getByRole("heading", { name: "Shape", exact: true })).toBeVisible();
    await addShape("Rectangle");
    await done();
    const placed = [...lastSaved(onWrite).querySelectorAll<HTMLElement>("section > div")].map(
      (el) => [el.style.left, el.style.top],
    );
    expect(placed).toEqual([
      ["720px", "380px"],
      ["752px", "412px"],
    ]);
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

  it("keeps the slide and its main controls in a phone-wide window, the side panel over the slide", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(390, 800);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    await using _screen = await render(editor({}));
    const inside = (rect: DOMRect) => {
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(390);
      expect(rect.width).toBeGreaterThan(0);
    };
    for (const name of ["Back to board", "Present", "Done", "Side panel", "More", "Undo", "Redo"]) {
      await expect.element(page.getByRole("button", { name, exact: true })).toBeVisible();
      inside(page.getByRole("button", { name, exact: true }).element().getBoundingClientRect());
    }
    const slide = slideFrame().element().getBoundingClientRect();
    inside(slide);
    expect(slide.width).toBeGreaterThan(300);
    expect(document.querySelector('aside[aria-label="Slide settings"]')).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Side panel" }));
    const panel = page.getByRole("complementary", { name: "Slide settings" });
    await expect.element(panel).toBeVisible();
    inside(panel.element().getBoundingClientRect());
    // Over the slide, not beside it: the slide keeps its size.
    expect(slideFrame().element().getBoundingClientRect().width).toBe(slide.width);
    inside(page.getByRole("region", { name: "Speaker notes" }).element().getBoundingClientRect());
  });

  it("gives the slide most of a tablet-wide window, and keeps the top bar from overlapping", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    for (const width of [768, 820, 900, 1024, 1100]) {
      await page.viewport(width, 1024);
      await using _screen = await render(
        editor({
          onExport: vi.fn(),
          history: {} as SlideEditorProps["history"],
          title: "Quarterly product review",
        }),
      );
      await expect
        .element(page.getByRole("button", { name: "Side panel" }))
        .toHaveAttribute("aria-pressed", "false");
      await vi.waitFor(() =>
        expect(slideFrame().element().getBoundingClientRect().width, `${width}`).toBeGreaterThan(
          width / 2,
        ),
      );
      const header = document.querySelector("[data-slide-editor] header")!;
      const shown = [...header.querySelectorAll<HTMLElement>("button, [role='status']")]
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const clip = el.parentElement!.closest("[data-slide-tools]")?.getBoundingClientRect();
          const left = Math.max(rect.left, clip?.left ?? -Infinity);
          const right = Math.min(rect.right, clip?.right ?? Infinity);
          return {
            name: el.ariaLabel ?? el.textContent,
            left,
            right,
            top: rect.top,
            bottom: rect.bottom,
          };
        })
        .filter((each) => each.right - each.left > 1 && each.bottom - each.top > 1);
      // Below 1280px wide "Saved" is a mark, the same width as "Saving…".
      const saved = header.querySelector("[data-slide-saved]")!;
      const room = saved.parentElement!.getBoundingClientRect();
      expect(saved.getBoundingClientRect().right, `${width}: saved`).toBeLessThanOrEqual(
        room.right,
      );
      expect(saved.getBoundingClientRect().width).toBeLessThan(24);
      for (const a of shown) {
        expect(a.right, `${width}: ${a.name}`).toBeLessThanOrEqual(width);
        for (const b of shown) {
          if (a === b) continue;
          const over =
            a.left < b.right - 0.5 &&
            a.right > b.left + 0.5 &&
            a.top < b.bottom &&
            a.bottom > b.top;
          expect(over, `${width}: ${a.name} on ${b.name}`).toBe(false);
        }
      }
    }
  });

  it("puts the tools that do not fit the top bar in More, in order, and overlaps nothing", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    const tools = [
      "Text",
      "Note",
      "Shapes",
      "Line",
      "Arrow",
      "Image",
      "Table",
      "Chart",
      "Interactive",
      "Icon",
      "Video",
    ];
    const long = "Quarterly product review for the leadership offsite, second draft with notes";
    for (const [width, title] of [1440, 1280, 1100, 900, 800].flatMap((each) =>
      ["Pitch", long].map((name) => [each, name] as const),
    )) {
      await page.viewport(width, 900);
      await using _screen = await render(
        editor({
          onExport: vi.fn(),
          history: {} as SlideEditorProps["history"],
          title,
        }),
      );
      const header = document.querySelector<HTMLElement>("[data-slide-editor] header")!;
      const strip = header.querySelector<HTMLElement>("[data-slide-tools]")!;
      await vi.waitFor(() => expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth));
      const box = strip.getBoundingClientRect();
      const inStrip = tools.filter(
        (name) => strip.querySelector(`[aria-label="${name}"]`) !== null,
      );
      for (const name of inStrip) {
        const rect = strip.querySelector(`[aria-label="${name}"]`)!.getBoundingClientRect();
        expect(rect.left, `${width}: ${name}`).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(rect.right, `${width}: ${name}`).toBeLessThanOrEqual(box.right + 0.5);
      }
      // Kept in order: those in the bar come first.
      expect(inStrip, `${width}`).toEqual(tools.slice(0, inStrip.length));
      if (inStrip.length < tools.length) {
        await userEvent.click(page.getByRole("button", { name: "More tools" }));
        const more = document.querySelector("[data-slide-tools-overflow]")!;
        for (const name of tools.slice(inStrip.length)) {
          expect(more.querySelector(`[aria-label="${name}"]`), `${width}: ${name}`).not.toBeNull();
        }
        await userEvent.keyboard("{Escape}");
        await vi.waitFor(() =>
          expect(document.querySelector("[data-slide-tools-overflow]")).toBeNull(),
        );
      }
      // The title gives way, down to a little, before tools go into More.
      if (width >= 1440) expect(inStrip, `${width} ${title}`).toEqual(tools);
      if (width >= 1100 && title === "Pitch") {
        expect(inStrip, `${width} ${title}`).toEqual(expect.arrayContaining(tools.slice(0, 7)));
      }
      expect(inStrip.length, `${width}`).toBeGreaterThan(0);
      for (const name of ["Back to board", "Present", "Done", "Download"]) {
        await expect.element(page.getByRole("button", { name, exact: true })).toBeVisible();
      }
      const heading = header.querySelector("h2")!;
      expect(
        heading.scrollWidth <= heading.clientWidth || heading.getBoundingClientRect().width > 40,
        `${width} ${title}`,
      ).toBe(true);
      const shown = [...header.querySelectorAll<HTMLElement>("button, h2, [role='status']")]
        .map((el) => ({ name: el.ariaLabel ?? el.textContent, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 1 && rect.height > 1);
      for (const a of shown) {
        expect(a.rect.right, `${width}: ${a.name}`).toBeLessThanOrEqual(width);
        for (const b of shown) {
          if (a === b) continue;
          const over =
            a.rect.left < b.rect.right - 0.5 &&
            a.rect.right > b.rect.left + 0.5 &&
            a.rect.top < b.rect.bottom &&
            a.rect.bottom > b.rect.top;
          expect(over, `${width}: ${a.name} on ${b.name}`).toBe(false);
        }
      }
    }
  });

  it.each([
    "Pitch",
    "Quarterly product review for the leadership offsite, second draft with notes",
  ])(
    "keeps every control in the top bar apart and in the window at every width: %s",
    async (title) => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      await using _viewport = {
        [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
      };
      {
        await page.viewport(1600, 900);
        await using _screen = await render(
          editor({
            onExport: vi.fn(),
            history: {} as SlideEditorProps["history"],
            polls: true,
            title,
          }),
        );
        const header = document.querySelector<HTMLElement>("[data-slide-editor] header")!;
        for (let width = 760; width <= 1600; width += 20) {
          await page.viewport(width, 900);
          await vi.waitFor(() => {
            const strip = header.querySelector<HTMLElement>("[data-slide-tools]")!;
            const box = strip.getBoundingClientRect();
            const shown = [...header.querySelectorAll<HTMLElement>("button, h2, [role='status']")]
              .map((el) => ({
                name: `${width} ${title.length}: ${el.ariaLabel ?? el.textContent}`,
                rect: el.getBoundingClientRect(),
                inStrip: strip.contains(el),
              }))
              .filter(({ rect }) => rect.width > 1 && rect.height > 1);
            for (const a of shown) {
              expect(a.rect.left, a.name).toBeGreaterThanOrEqual(0);
              expect(a.rect.right, a.name).toBeLessThanOrEqual(width);
              if (a.inStrip) {
                expect(a.rect.left, a.name).toBeGreaterThanOrEqual(box.left - 0.5);
                expect(a.rect.right, a.name).toBeLessThanOrEqual(box.right + 0.5);
              }
              for (const b of shown) {
                if (a === b) continue;
                const over =
                  a.rect.left < b.rect.right - 0.5 &&
                  a.rect.right > b.rect.left + 0.5 &&
                  a.rect.top < b.rect.bottom - 0.5 &&
                  a.rect.bottom > b.rect.top + 0.5;
                expect(over, `${a.name} on ${b.name}`).toBe(false);
              }
            }
            const heading = header.querySelector("h2");
            const headingBox = heading?.getBoundingClientRect();
            expect(
              heading === null ||
                headingBox!.width === 0 ||
                heading.scrollWidth <= heading.clientWidth ||
                headingBox!.width >= 96,
              `${width} ${title.length}: title ${headingBox?.width}`,
            ).toBe(true);
            if (heading !== null && headingBox!.width === 0) {
              expect(getComputedStyle(heading).display, `${width}: title`).toBe("none");
            }
          });
        }
        // The title shows the whole name on hover, cut short or not.
        await page.viewport(1280, 900);
        await userEvent.hover(page.getByRole("heading", { name: title }));
        await vi.waitFor(() =>
          expect(document.querySelector('[data-slot="tooltip-popup"]')?.textContent).toBe(title),
        );
      }
    },
  );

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
    // The title leaves no clear room, so it went in at half size, and the new picture took its place.
    expect([images[0]?.style.width, images[0]?.style.height]).toEqual(["200px", "150px"]);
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
    expect(onAdd).toHaveBeenCalledWith("one", slideLayoutPage("two-columns", "night", "plain"));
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

  it("fills a shape with a gradient, and gives every slide a picture background as one step", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await addShape("Rectangle");
    await userEvent.click(page.getByRole("button", { name: "Linear", exact: true }));
    await expect.element(page.getByRole("textbox", { name: "Fill angle" })).toHaveValue("180");
    await userEvent.fill(page.getByRole("textbox", { name: "Fill angle" }), "45");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(page.getByRole("button", { name: "Radial", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Linear", exact: true }));
    await expect.element(page.getByRole("textbox", { name: "Fill angle" })).toHaveValue("45");
    await userEvent.click(slideFrame(), { position: onFrame(1900, 1060) });
    await expect.element(page.getByText("Skip this slide when presenting")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Add a picture" }));
    await userEvent.fill(
      page.getByRole("textbox", { name: "Background picture address" }),
      "https://pictures.example/a.png",
    );
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(page.getByRole("textbox", { name: "Darken the picture" }), "40");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(page.getByRole("button", { name: "Fit", exact: true }));
    await expect
      .element(page.getByRole("button", { name: "Fit", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.click(page.getByRole("button", { name: "Apply to all slides" }));
    const backgroundOf = (body: unknown) =>
      new DOMParser().parseFromString(String(body), "text/html").querySelector("section")?.style;
    const written = () =>
      onWrite.mock.calls.filter(([id]) => id === "two").map(([, body]) => backgroundOf(body));
    expect(written().at(-1)?.backgroundImage).toBe(
      'linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.4)), url("https://pictures.example/a.png")',
    );
    expect(written().at(-1)?.backgroundSize).toBe("auto, contain");
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    expect(written().at(-1)?.backgroundImage).toBe("");
    await done();
    const shape = lastSaved(onWrite).querySelector<HTMLElement>("section > div");
    // From its own colour to a lighter shade of it, at the angle kept through Radial and back.
    expect(shape?.style.backgroundImage).toBe(
      "linear-gradient(45deg, rgb(191, 223, 255) 0%, rgb(210, 233, 255) 100%)",
    );
  });

  it("makes a guide for the deck by dragging from a ruler, and moving snaps to it", async () => {
    const onWrite = vi.fn();
    const alone = FILLED.replace(/<p [^>]*>[^<]*<\/p>/, "");
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({
        onWrite,
        slides: [
          { id: "one", body: alone, removable: true },
          { id: "two", body: newBoardSlide(), removable: true },
        ],
      }),
    );
    await userEvent.click(page.getByRole("button", { name: "View", exact: true }));
    await userEvent.click(page.getByRole("switch", { name: "Rulers and guides Shift+R" }));
    await userEvent.keyboard("{Escape}");
    const ruler = document.querySelector<HTMLElement>('[data-slide-ruler="top"]');
    expect(ruler).not.toBeNull();
    const across = onFrame(960, 300);
    await userEvent.dragAndDrop(page.elementLocator(ruler!), slideFrame(), {
      sourcePosition: { x: 400, y: 10 },
      targetPosition: across,
    });
    const guidesOf = (id: string) =>
      onWrite.mock.calls
        .filter(([written]) => written === id)
        .map(([, body]) => slideGuidesOf(String(body)))
        .at(-1);
    expect(guidesOf("two")).toEqual({ xs: [], ys: [300] });
    // One step for the deck: Undo takes it off every slide, Redo puts it back.
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    expect(guidesOf("two")).toEqual({ xs: [], ys: [] });
    await userEvent.click(page.getByRole("button", { name: "Redo" }));
    expect(guidesOf("two")).toEqual({ xs: [], ys: [300] });
    // The title's top, dragged to 4 pixels above the guide, snaps onto it.
    await selectTitle();
    await userEvent.dragAndDrop(slideFrame(), slideFrame(), {
      sourcePosition: onFrame(960, 540),
      targetPosition: onFrame(960, 746),
    });
    await expect.element(page.getByRole("textbox", { name: "Y" })).toHaveValue("300");
  });

  it("keeps this person's rulers, grid and margins after a reload", async () => {
    // An earlier test may have turned the rulers on, and this computer remembers it.
    window.localStorage.removeItem("tinkjam:slide-view");
    using _forget = {
      [Symbol.dispose]: () => window.localStorage.removeItem("tinkjam:slide-view"),
    };
    await using _viewport = await desktop();
    {
      await using _first = await render(editor({}));
      await userEvent.click(page.getByRole("button", { name: "View", exact: true }));
      await userEvent.click(page.getByRole("switch", { name: "Rulers and guides Shift+R" }));
      await userEvent.click(page.getByRole("button", { name: "Grid of 40" }));
      await userEvent.click(page.getByRole("switch", { name: "Safe margins" }));
      await userEvent.keyboard("{Escape}");
    }
    await using _again = await render(editor({}));
    expect(document.querySelector('[data-slide-ruler="top"]')).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "View", exact: true }));
    await expect
      .element(page.getByRole("switch", { name: "Rulers and guides Shift+R" }))
      .toBeChecked();
    await expect.element(page.getByRole("switch", { name: "Safe margins" })).toBeChecked();
    await expect
      .element(page.getByRole("button", { name: "Grid of 40" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("undoes a whole sitting of theme customising as one step", async () => {
    const onWrite = vi.fn();
    const themed = [
      { id: "one", body: slideLayoutPage("title", "clean"), removable: true },
      { id: "two", body: slideLayoutPage("quote", "paper"), removable: true },
    ];
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, slides: themed }));
    await userEvent.click(page.getByRole("button", { name: "Theme: Clean" }));
    await userEvent.click(page.getByRole("button", { name: "Customise colours and fonts" }));
    for (const font of ["Lora", "Inter"]) {
      await userEvent.click(page.getByRole("combobox", { name: "Heading font" }));
      await userEvent.click(page.getByRole("option", { name: font }));
    }
    const lastTheme = () =>
      slideCustomTheme(
        slideThemeOf(String(onWrite.mock.calls.findLast(([id]) => id === "two")?.[1])),
      );
    expect(lastTheme()?.heading).toBe("Inter");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    expect(slideThemeOf(String(onWrite.mock.calls.at(-1)?.[1]))).toBe("paper");
  });

  it("turns slide numbers on for the deck and changes a slide's layout, keeping its words", async () => {
    const onWrite = vi.fn();
    const themed = [
      { id: "one", body: slideLayoutPage("title", "clean"), removable: true },
      { id: "two", body: slideLayoutPage("quote", "clean"), removable: true },
    ];
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, slides: themed }));
    await userEvent.click(page.getByRole("switch", { name: "Slide numbers" }));
    expect(slideFurnitureOf(String(onWrite.mock.calls.at(-1)?.[1])).numbers).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Change layout" }));
    await userEvent.click(
      page.getByRole("dialog", { name: "Layout" }).getByRole("button", { name: "Section break" }),
    );
    await done();
    const saved = lastSaved(onWrite);
    expect(saved.querySelector('[data-tj-name="Title"]')?.textContent).toBe(
      "New onboarding, six weeks in",
    );
    expect(saved.querySelector('[data-tj-name="Panel"]')).not.toBeNull();
    // The title took the slide's words, keeping its hint for when it is emptied; the parts that
    // took none stay placeholders.
    expect(saved.querySelector('[data-tj-name="Title"]')?.getAttribute("data-tj-prompt")).toBe(
      "Section title",
    );
    expect(saved.querySelector('[data-tj-name="Number"]')?.getAttribute("data-tj-prompt")).toBe(
      "01",
    );
    expect(saved.querySelector("style[data-tj-furniture][data-tj-numbers]")).not.toBeNull();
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

  it("keeps both people's changes to one element, and says when both changed the same thing", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await expect.element(page.getByText("Saving…")).toBeVisible();
    const moved = FILLED.replace("left:160px", "left:200px");
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: moved, removable: true }] }),
    );
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    const lighter = moved.replace("font:400", "font:300");
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: lighter, removable: true }] }),
    );
    await expect
      .element(page.getByText("Someone else also changed this. Your change was kept."))
      .toBeVisible();
    await done();
    const title = lastSaved(onWrite).querySelector<HTMLElement>("section > h1");
    expect([title?.style.left, title?.style.fontWeight]).toEqual(["200px", "700"]);
  });

  it("attaches a line's end to a side, and it follows when someone else moves that element", async () => {
    const joined = newBoardSlide()
      .replace(/<link rel="stylesheet"[^>]*>/, "")
      .replace(
        /<section([^>]*)>[\s\S]*<\/section>/,
        '<section$1><div data-tj-id="boxa1b2" style="position:absolute;left:600px;top:400px;width:400px;height:200px;background:#bfdfff"></div><svg data-tj-line="" width="528" height="48" viewBox="0 0 528 48" style="position:absolute;left:0px;top:476px;width:528px;height:48px;overflow:visible"><line x1="24" y1="24" x2="504" y2="24" stroke="transparent" stroke-width="24"/><line x1="24" y1="24" x2="504" y2="24" stroke="#17141c" stroke-width="6" stroke-linecap="round"/></svg></section>',
      );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: joined, removable: true }] }),
    );
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(250, 500) });
      await expect.element(page.getByRole("textbox", { name: "Line width" })).toBeVisible();
    });
    // Dropped near the middle of the box's left side, the end snaps there and holds on.
    await userEvent.dragAndDrop(slideFrame(), slideFrame(), {
      sourcePosition: onFrame(504, 500),
      targetPosition: onFrame(590, 508),
    });
    await expect.element(page.getByText("Saving…")).toBeVisible();
    const moved = joined.replace("left:600px", "left:800px");
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: moved, removable: true }] }),
    );
    await done();
    const saved = lastSaved(onWrite);
    const box = saved.querySelector<HTMLElement>("section > div");
    const line = saved.querySelector<SVGSVGElement>("section > svg");
    expect(box?.style.left).toBe("800px");
    expect(line?.getAttribute("data-tj-to")).toBe("boxa1b2:left");
    const [, , bx = 0, by = 0] = (line?.getAttribute("data-tj-ends") ?? "").split(" ").map(Number);
    expect(parseFloat(line?.style.left ?? "") + bx).toBeCloseTo(800, 0);
    expect(parseFloat(line?.style.top ?? "") + by).toBeCloseTo(500, 0);
  });

  it("bends a line at right angles, with a dot at its end, dashes and words on it", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("button", { name: "Line", exact: true }));
    await expect.element(page.getByRole("textbox", { name: "Line width" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Elbow", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "End: Dot" }));
    await userEvent.click(page.getByRole("button", { name: "Dashed", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Line label" }), "Next");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(page.getByRole("button", { name: "End: Dot" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(page.getByText("Elbow line")).toBeVisible();
    await done();
    const line = lastSaved(onWrite).querySelector<SVGSVGElement>("section > svg[data-tj-line]");
    expect([
      line?.getAttribute("data-tj-route"),
      line?.getAttribute("data-tj-head-b"),
      line?.getAttribute("data-tj-dash"),
      line?.querySelector("[data-tj-label]")?.textContent,
    ]).toEqual(["elbow", "dot", "dashed", "Next"]);
    expect(line?.querySelector<SVGElement>("[data-tj-stroke]")?.style.strokeDasharray).toBe(
      "18, 12",
    );
  });

  it("keeps the words being typed when someone else's change to the slide arrives", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Saving…")).not.toBeInTheDocument();
    await userEvent.keyboard("Ours");
    const theirs = FILLED.replace(">Subtitle<", ">Their subtitle<").replace(
      "left:160px",
      "left:200px",
    );
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: theirs, removable: true }] }),
    );
    await userEvent.keyboard(" too{Escape}");
    await done();
    const saved = lastSaved(onWrite);
    const title = saved.querySelector<HTMLElement>("section > h1");
    expect([title?.textContent, title?.style.left]).toEqual(["Ours too", "200px"]);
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
  it("shows a restored version that is the slide before this person's last change, and saves nothing over it", async () => {
    const at = "2026-11-30T09:00:00.000Z";
    const onWrite = vi.fn();
    const versionOf = () => String(onWrite.mock.calls[0]?.[1]);
    const showing = (body: string) => [{ id: "one", body, removable: true }, deck[1]!];
    let restore = async () => {};
    const history = {
      list: async () => ({
        value: { versions: [{ id: "v1", at, name: "Wide", by: [], slides: 2 }] },
      }),
      version: async () => ({
        value: { id: "v1", at, slides: [{ id: "one", body: versionOf() }, deck[1]!] },
      }),
      save: async () => ({ problem: "Not here" }),
      // The board brings the restored deck before the restore's own answer.
      restore: async () => {
        await restore();
        return { value: { changed: 1, added: 0, removed: 0, kept: 0 } };
      },
      copy: async () => ({ problem: "Not here" }),
      forget: async () => ({ problem: "Not here" }),
    } as unknown as SlideEditorProps["history"];
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite, history }));
    restore = () => screen.rerender(editor({ onWrite, history, slides: showing(versionOf()) }));
    const x = page.getByRole("textbox", { name: "X" });
    const moveTo = async (value: string) => {
      await userEvent.fill(x, value);
      await userEvent.keyboard("{Enter}");
      await expect.element(x).toHaveValue(value);
      await done();
      const saved = String(onWrite.mock.calls.at(-1)?.[1]);
      await screen.rerender(editor({ onWrite, history, slides: showing(saved) }));
    };
    await selectTitle();
    await moveTo("700");
    await moveTo("300");
    const writes = onWrite.mock.calls.length;
    await userEvent.click(page.getByRole("button", { name: "History" }));
    (page.getByRole("button", { name: /^Wide/ }).element() as HTMLButtonElement).click();
    await userEvent.click(page.getByRole("button", { name: "Restore this version" }));
    await userEvent.click(page.getByRole("button", { name: "Restore", exact: true }));
    await expect.element(page.getByText(/^Restored\./)).toBeVisible();
    await selectTitle();
    await expect.element(x).toHaveValue("700");
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    await done();
    expect(onWrite.mock.calls.length).toBe(writes);
  });

  it("says Saving while typed words wait, sends them as the page is hidden, and says Saved once taken", async () => {
    let answer = (_taken: boolean) => {};
    const onWrite = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    await userEvent.keyboard("More");
    await expect.element(page.getByText("Saving…")).toBeInTheDocument();
    {
      using _hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.waitFor(() => expect(onWrite).toHaveBeenCalledOnce());
    }
    expect(lastSaved(onWrite).querySelector("section > h1")?.textContent).toBe("More");
    await expect.element(page.getByText("Saving…")).toBeInTheDocument();
    answer(true);
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
  });

  it("says Not saved when the board does not take a save, and Retry sends the page again", async () => {
    const onWrite = vi.fn((_slideId: string, _body: string) => Promise.resolve(false));
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("Kept");
    await vi.waitFor(() =>
      expect(lastSaved(onWrite).querySelector("section > h1")?.textContent).toBe("Kept"),
    );
    await expect.element(page.getByText("Not saved", { exact: true })).toBeInTheDocument();
    await expect.element(page.getByText("Saved", { exact: true })).not.toBeInTheDocument();
    const failed = String(onWrite.mock.calls.at(-1)?.[1]);
    onWrite.mockImplementation(() => Promise.resolve(true));
    await userEvent.click(page.getByRole("button", { name: "Retry" }));
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    expect(String(onWrite.mock.calls.at(-1)?.[1])).toBe(failed);
    await expect.element(page.getByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("saves the words being typed while typing goes on, without leaving the box", async () => {
    const onWrite = vi.fn((_slideId: string, _body: string) => Promise.resolve(true));
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("Still typing");
    await vi.waitFor(() =>
      expect(lastSaved(onWrite).querySelector("section > h1")?.textContent).toBe("Still typing"),
    );
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    expect(String(onWrite.mock.calls.at(-1)?.[1])).not.toContain("contenteditable");
  });

  it("offers back words this browser kept that the board never took, and keeps them on Restore", async () => {
    const onWrite = vi.fn(() => Promise.resolve(true));
    const key = slideDraftKey("board-1", "one");
    const typed = FILLED.replace("Big title", "Typed before the browser closed");
    // Kept "later" than the test runs, so it is never too old to offer.
    const at = Date.parse("2999-01-01T00:00:00.000Z");
    localStorage.setItem(
      key,
      JSON.stringify({ body: typed, from: [slideDraftHash(FILLED)], restored: 0, at }),
    );
    using _draft = { [Symbol.dispose]: () => localStorage.removeItem(key) };
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, draftsFor: "board-1" }));
    await expect
      .element(page.getByText("You had changes on this slide that were not saved. Restore them?"))
      .toBeVisible();
    expect(onWrite).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Restore", exact: true }));
    await vi.waitFor(() =>
      expect(lastSaved(onWrite).querySelector("section > h1")?.textContent).toBe(
        "Typed before the browser closed",
      ),
    );
    await vi.waitFor(() => expect(localStorage.getItem(key)).toBeNull());
  });

  it("takes someone else's change to what this person changed once this person's is saved", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    const x = page.getByRole("textbox", { name: "X" });
    await selectTitle();
    await userEvent.fill(x, "300");
    await userEvent.keyboard("{Enter}");
    await done();
    const mine = String(onWrite.mock.calls.at(-1)?.[1]);
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: mine, removable: true }] }),
    );
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    const writes = onWrite.mock.calls.length;
    // They put it back where it was.
    await screen.rerender(
      editor({ onWrite, slides: [{ id: "one", body: FILLED, removable: true }] }),
    );
    await expect.element(x).toHaveValue("160");
    await done();
    expect(onWrite.mock.calls.length).toBe(writes);
  });

  it("gives way to a restore someone else made: unsaved changes go, and the next save follows it", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await expect.element(page.getByText("Saving…")).toBeVisible();
    const restored = { n: 1, by: "Ada" };
    const old = FILLED.replace(">Subtitle<", ">Old subtitle<");
    await screen.rerender(
      editor({
        onWrite,
        slides: [
          { ...deck[0]!, body: old, restored },
          { ...deck[1]!, restored },
        ],
      }),
    );
    await expect
      .element(
        page.getByText(
          "Ada restored an earlier version of this deck. Your last changes were not kept.",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(onWrite).not.toHaveBeenCalled();
    await selectTitle();
    const x = page.getByRole("textbox", { name: "X" });
    await userEvent.fill(x, "300");
    await userEvent.keyboard("{Enter}");
    await done();
    expect(onWrite).toHaveBeenCalledOnce();
    expect(onWrite).toHaveBeenCalledWith("one", expect.any(String), 1);
    const saved = lastSaved(onWrite);
    const title = saved.querySelector<HTMLElement>("section > h1");
    expect(title?.style.left).toBe("300px");
    expect(title?.style.fontWeight).not.toBe("700");
    expect(saved.querySelector("section > p")?.textContent).toBe("Old subtitle");
  });

  it("ends the typing when a restore comes, and keeps none of the words", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Saving…")).not.toBeInTheDocument();
    await userEvent.keyboard("Ours");
    await expect.element(page.getByText("Saving…")).toBeVisible();
    const restored = { n: 1, by: "Ada" };
    await screen.rerender(
      editor({
        onWrite,
        slides: [
          { ...deck[0]!, restored },
          { ...deck[1]!, restored },
        ],
      }),
    );
    await expect
      .element(
        page.getByText(
          "Ada restored an earlier version of this deck. Your last changes were not kept.",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    await selectTitle();
    expect(onWrite).not.toHaveBeenCalled();
  });

  it("says a save the board refused as made before a restore was not kept, and does not send it again", async () => {
    const onWrite = vi.fn(async () => SLIDE_RESTORED_SINCE);
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await done();
    await expect
      .element(
        page.getByText(
          "This deck was restored to an earlier version. Your last changes were not kept.",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText("Saved", { exact: true })).toBeInTheDocument();
    expect(onWrite).toHaveBeenCalledOnce();
  });

  it("restores only once the board answered this person's last save", async () => {
    let answer = (_taken: boolean) => {};
    const onWrite = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    const at = "2026-11-30T09:00:00.000Z";
    const restore = vi.fn(async () => ({ value: { changed: 1, added: 0, removed: 0, kept: 0 } }));
    const history = {
      list: async () => ({
        value: { versions: [{ id: "v1", at, name: "Before", by: [], slides: 2 }] },
      }),
      version: async () => ({
        value: {
          id: "v1",
          at,
          slides: [{ id: "one", body: FILLED.replace("Big title", "Old title") }, deck[1]!],
        },
      }),
      save: async () => ({ problem: "Not here" }),
      restore,
      copy: async () => ({ problem: "Not here" }),
      forget: async () => ({ problem: "Not here" }),
    } as unknown as SlideEditorProps["history"];
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, history }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "History" }));
    expect(onWrite).toHaveBeenCalledOnce();
    (page.getByRole("button", { name: /^Before/ }).element() as HTMLButtonElement).click();
    await userEvent.click(page.getByRole("button", { name: "Restore this version" }));
    await userEvent.click(page.getByRole("button", { name: "Restore", exact: true }));
    expect(restore).not.toHaveBeenCalled();
    answer(true);
    await expect.element(page.getByText(/^Restored\./)).toBeVisible();
    expect(restore).toHaveBeenCalledOnce();
  });

  it("opens the nearest slide left when the open one is gone", async () => {
    const onOpen = vi.fn();
    const three = [...deck, { id: "three", body: newBoardSlide(), removable: true }];
    await using _viewport = await desktop();
    await using screen = await render(editor({ onOpen, slides: three, slideId: "two" }));
    await screen.rerender(editor({ onOpen, slides: [three[0]!, three[2]!], slideId: "two" }));
    expect(onOpen).toHaveBeenCalledWith("three");
  });

  it("fits every part of the side panel in its width, and keeps a table's controls above Layers", async () => {
    await using _viewport = await desktop();
    const crowded = FILLED.replace(
      "</section>",
      `${Array.from(
        { length: 10 },
        (_, index) =>
          `<p style="position:absolute;left:${40 + index * 180}px;top:1010px;width:160px;margin:0;font:400 20px Arial,sans-serif">Part ${index + 1}</p>`,
      ).join("")}</section>`,
    );
    await using _screen = await render(
      editor({ slides: [{ id: "one", body: crowded, removable: true }] }),
    );
    // Each part stays inside its section's padding: a scrollbar that takes room, as on Windows,
    // would otherwise cut it off.
    const outside = (what: string) => {
      const panel = document.querySelector<HTMLElement>("#slide-tab-panel")!;
      const out = [...panel.querySelectorAll<HTMLElement>("section *")]
        .filter(
          (el) => el.getClientRects().length > 0 && el.closest("[aria-hidden='true']") === null,
        )
        .filter((el) => {
          const section = el.closest("section")!;
          const style = getComputedStyle(section);
          const box = section.getBoundingClientRect();
          const rect = el.getBoundingClientRect();
          return (
            rect.width > 0 &&
            (rect.right > box.right - parseFloat(style.paddingRight) + 0.5 ||
              rect.left < box.left + parseFloat(style.paddingLeft) - 0.5)
          );
        })
        .map((el) => `${what}: ${el.getAttribute("aria-label") ?? el.textContent?.slice(0, 30)}`);
      expect(out).toEqual([]);
    };
    await expect.element(page.getByText("On every slide")).toBeVisible();
    outside("slide");
    await selectTitle();
    outside("text");
    for (const [tool, add, what] of [
      ["Table", "Add table", "table"],
      ["Chart", "Bar chart", "chart"],
    ] as const) {
      await userEvent.click(page.getByRole("button", { name: tool, exact: true }));
      await userEvent.click(
        page.getByRole(what === "table" ? "button" : "menuitem", { name: add }),
      );
      await expect
        .element(
          what === "table" ? page.getByText("Header row") : page.getByLabelText("Chart type"),
        )
        .toBeVisible();
      outside(what);
      if (what === "table") {
        const panel = document.querySelector("#slide-tab-panel")!.getBoundingClientRect();
        const align = page.getByRole("button", { name: "Align column left" }).element();
        expect(align.getBoundingClientRect().bottom).toBeLessThanOrEqual(panel.bottom);
        const layers = page.getByRole("region", { name: "Layers" }).element();
        expect(layers.getBoundingClientRect().height).toBeGreaterThan(36);
      }
    }
    await addShape("Rectangle");
    await expect.element(page.getByRole("heading", { name: "Fill", exact: true })).toBeVisible();
    outside("shape");
    await userEvent.click(page.getByRole("button", { name: "Radial", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Add a stop to fill" }));
    await expect.element(page.getByRole("button", { name: /^Fill stop 3 of 3/ })).toBeVisible();
    outside("gradient");
    await userEvent.click(page.getByRole("button", { name: "Line", exact: true }));
    await expect.element(page.getByRole("textbox", { name: "Line label" })).toBeVisible();
    outside("line");
  });

  it("adds a table, types into its cells with Tab between them, and grows it from the panel", async () => {
    const small = newBoardSlide()
      .replace(/<link rel="stylesheet"[^>]*>/, "")
      .replace(
        /<section([^>]*)>[\s\S]*<\/section>/,
        '<section$1><h1 style="position:absolute;left:100px;top:60px;width:400px;margin:0;font:400 60px Arial,sans-serif">Costs</h1></section>',
      );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: small, removable: true }] }),
    );
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(200, 90) });
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.click(page.getByRole("button", { name: "Table", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Add table" }));
    await expect.element(page.getByText("Header row")).toBeVisible();
    // A 3 by 3 table is 900 by 200, placed in the middle of the clear room under the title: its
    // first cell is near (660, 520).
    await userEvent.click(slideFrame(), { position: onFrame(660, 520) });
    await expect.element(page.getByText(/Type to replace the cell/)).toBeVisible();
    await userEvent.keyboard("Plan{Tab}Cost{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Row below" }));
    await expect.element(page.getByText(/^4 × 3\./)).toBeVisible();
    await done();
    const saved = lastSaved(onWrite);
    const table = saved.querySelector("section > table.tj-tb");
    expect(Array.from(table?.querySelectorAll("thead th") ?? [], (th) => th.textContent)).toEqual([
      "Plan",
      "Cost",
      "Column 3",
    ]);
    expect(table?.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(table?.querySelector("style")?.textContent).toContain("color-mix(in srgb,var(--tj-ink)");
    expect(String(onWrite.mock.calls.at(-1)?.[1])).not.toContain("contenteditable");
  });
  it("adds a set of interactive pieces together, clear of what is on the slide", async () => {
    const titled = newBoardSlide()
      .replace(/<link rel="stylesheet"[^>]*>/, "")
      .replace(
        /<section([^>]*)>[\s\S]*<\/section>/,
        '<section$1><h1 style="position:absolute;left:100px;top:60px;width:1720px;height:400px;margin:0;font:400 120px Arial,sans-serif">Our pitch</h1></section>',
      );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: titled, removable: true }] }),
    );
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(200, 120) });
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.click(page.getByRole("button", { name: "Interactive", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Connect", exact: true }));
    await expect.element(page.getByText("2 selected")).toBeVisible();
    await done();
    const tiles = Array.from(
      lastSaved(onWrite).querySelectorAll<HTMLElement>('section > [data-tj-play="connect"]'),
    ).map((tile) => ({ left: parseFloat(tile.style.left), top: parseFloat(tile.style.top) }));
    expect(tiles).toHaveLength(2);
    // Below the title, and still side by side as they were made.
    expect(tiles[0]!.top).toBeGreaterThanOrEqual(460);
    expect(tiles[1]!.top).toBe(tiles[0]!.top);
    expect(tiles[1]!.left - tiles[0]!.left).toBe(720);
  });
  it("adds a chart and redraws it from the panel's data", async () => {
    const small = newBoardSlide()
      .replace(/<link rel="stylesheet"[^>]*>/, "")
      .replace(
        /<section([^>]*)>[\s\S]*<\/section>/,
        '<section$1><h1 style="position:absolute;left:100px;top:60px;width:400px;margin:0;font:400 60px Arial,sans-serif">Costs</h1></section>',
      );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onWrite, slides: [{ id: "one", body: small, removable: true }] }),
    );
    await vi.waitFor(async () => {
      await userEvent.click(slideFrame(), { position: onFrame(200, 90) });
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.click(page.getByRole("button", { name: "Chart", exact: true }));
    await userEvent.click(page.getByRole("menuitem", { name: "Bar chart" }));
    await expect.element(page.getByRole("textbox", { name: "Chart title" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Line chart" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Chart title" }), "Signups");
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(page.getByRole("textbox", { name: "Row 1, series 1" }), "1,500");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(page.getByRole("textbox", { name: "Row 1, series 1" }))
      .toHaveValue("1500");
    await done();
    const chart = lastSaved(onWrite).querySelector("section > [data-tj-chart]");
    const data = JSON.parse(chart?.getAttribute("data-tj-chart") ?? "{}");
    expect(data).toMatchObject({ type: "line", title: "Signups" });
    expect(data.series[0].values[0]).toBe(1500);
    expect(chart?.querySelector("svg")?.getAttribute("aria-label")).toBe("Signups");
    expect(chart?.querySelectorAll("svg circle")).toHaveLength(8);
  });
  it("adds a poll where presenting goes to the others, and edits its question and options", async () => {
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    {
      await using _screen = await render(editor({}));
      await selectTitle();
      expect(page.getByRole("button", { name: "Poll", exact: true }).query()).toBeNull();
    }
    await using _screen = await render(editor({ onWrite, polls: true }));
    await selectTitle();
    await userEvent.click(page.getByRole("button", { name: "Poll", exact: true }));
    await expect.element(page.getByRole("textbox", { name: "Poll question" })).toBeVisible();
    await userEvent.fill(page.getByRole("textbox", { name: "Poll question" }), "Lunch?");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(page.getByRole("button", { name: "Remove option 3" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Option 1" }), "Pizza");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("textbox", { name: "Option 1" })).toHaveValue("Pizza");
    await userEvent.click(page.getByRole("button", { name: "Duplicate", exact: true }));
    await done();
    const both = [...lastSaved(onWrite).querySelectorAll("section > [data-tj-poll]")];
    expect(both).toHaveLength(2);
    // The copy runs as a poll of its own in Present.
    const ids = both.map((one) => JSON.parse(one.getAttribute("data-tj-poll") ?? "{}").id);
    expect(new Set(ids).size).toBe(2);
    const poll = both[0];
    expect(JSON.parse(poll?.getAttribute("data-tj-poll") ?? "{}")).toMatchObject({
      question: "Lunch?",
      options: ["Pizza", "Option B"],
    });
    expect(poll?.querySelectorAll("li")).toHaveLength(2);
    expect(poll?.textContent).toContain("Lunch?");
  });
});

describe("SlideEditor with others in the deck", () => {
  const ada = GuestId.make("ada");
  const link = (send: LiveEditLink["send"]): LiveEditLink => {
    const editing = [
      {
        guestId: ada,
        deckId: "deck",
        slideId: "one",
        selected: [0],
        box: { x: 160, y: 90, width: 1600, height: 900 },
        typing: true as const,
        pointer: { x: 0.5, y: 0.5 },
      },
      {
        guestId: GuestId.make("me"),
        deckId: "deck",
        slideId: "one",
        selected: [0],
        box: { x: 160, y: 90, width: 1600, height: 900 },
        pointer: { x: 0.5, y: 0.5 },
      },
    ];
    const editors = {
      deckId: "deck",
      editors: editing.map(({ guestId, slideId }) => ({
        guestId,
        slideId,
        typing: guestId === ada,
      })),
    };
    return {
      me: GuestId.make("me"),
      nameOf: (guestId) => (guestId === ada ? "Ada" : "Me"),
      colorOf: () => "var(--person-2)",
      stream: Atom.make<string | null>("page"),
      editing: Atom.make<Atom.Type<LiveEditLink["editing"]>>({ deckId: "deck", editing }),
      editors: Atom.make<Atom.Type<LiveEditLink["editors"]>>(editors),
      editorsNow: () => editors,
      send,
    };
  };

  it("shows who else is in the deck and where, and tells the others where this page is", async () => {
    const send = vi.fn<LiveEditLink["send"]>();
    const onOpen = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(
      editor({ onOpen, slideId: "two", live: { link: link(send), deckId: "deck" } }),
    );
    expect(send).toHaveBeenCalledWith({ stream: "page", at: { deckId: "deck", slideId: "two" } });
    await expect
      .element(page.getByRole("navigation", { name: "Slides" }).getByText("A", { exact: true }))
      .toBeVisible();
    expect(
      document.querySelector('[data-slide-thumb="one"] [data-slide-thumb-people]')?.textContent,
    ).toBe("A");
    await userEvent.click(page.getByRole("button", { name: "Go to Ada on slide 1" }));
    expect(onOpen).toHaveBeenCalledWith("one");
  });

  it("outlines what someone else selected on the open slide, and says they are typing", async () => {
    const send = vi.fn<LiveEditLink["send"]>();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ live: { link: link(send), deckId: "deck" } }));
    await expect.element(page.getByText("Ada is typing")).toBeVisible();
    const presence = document.querySelector("[data-slide-presence]");
    expect(presence?.textContent?.match(/Ada/g)).toHaveLength(1);
    expect(presence?.textContent).not.toContain("Me");
    expect(document.querySelector('[data-slide-presence-box="me"]')).toBeNull();
    await selectTitle();
    await vi.waitFor(() =>
      expect(send).toHaveBeenLastCalledWith(
        expect.objectContaining({
          at: expect.objectContaining({ slideId: "one", selected: [0] }),
        }),
      ),
    );
  });

  it("pastes rich text from another app as a text box in the slide's style, with nothing that runs", async () => {
    const onWrite = vi.fn();
    await using _desktop = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await selectTitle();
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<p style="color:red" onclick="steal()">Pasted <b>words</b><script>steal()</script></p>',
    );
    data.setData("text/plain", "Pasted words");
    document
      .querySelector("[data-slide-canvas]")
      ?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
    await expect.element(page.getByText("Saving…")).toBeVisible();
    await done();
    const saved = lastSaved(onWrite);
    expect(saved.querySelector("section > p:last-of-type")?.innerHTML).toBe(
      'Pasted <span style="font-weight:700">words</span>',
    );
    expect(saved.querySelector("section script, [onclick]")).toBeNull();
  });
});

describe("SlideEditor rail", () => {
  it("loads only the thumbnails near the rail's scrolled view, the open slide's always", async () => {
    await using _desktop = await desktop();
    const slides = Array.from({ length: 200 }, (_, index) => ({
      id: `s${index}`,
      body: newBoardSlide(`Slide ${index + 1}`),
      removable: true,
    }));
    await using _screen = await render(editor({ slides, slideId: "s150" }));
    const rail = page.getByRole("navigation", { name: "Slides" }).element();
    const thumb = (id: string) => rail.querySelector(`[data-slide-thumb="${id}"]`);
    await vi.waitFor(() => expect(thumb("s150")?.querySelector("iframe")).not.toBeNull());
    await vi.waitFor(() => expect(thumb("s146")?.querySelector("iframe")).not.toBeNull());
    expect(thumb("s0")?.querySelector("iframe")).toBeNull();
    expect(thumb("s0")?.querySelector("[data-frame-stand-in]")).not.toBeNull();
    expect(rail.querySelectorAll("iframe").length).toBeLessThan(30);
  });

  it("undoes and redoes a new slide in order with an edit to the open slide", async () => {
    const deckSteps = boardSteps();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ deckSteps }));
    await selectTitle();
    await userEvent.click(page.getByRole("combobox", { name: "Text weight" }));
    await userEvent.click(page.getByRole("option", { name: "Bold", exact: true }));
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await expect.element(undo).toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: "New slide", exact: true }));
    await userEvent.click(undo);
    expect(deckSteps.travel).toHaveBeenLastCalledWith("step-1", "undo");
    await userEvent.click(undo);
    expect(deckSteps.travel).toHaveBeenCalledOnce();
    await expect.element(undo).toBeDisabled();
    // Redo does again what was undone last first: the edit, then the new slide.
    await userEvent.click(redo);
    expect(deckSteps.travel).toHaveBeenCalledOnce();
    await userEvent.click(redo);
    expect(deckSteps.travel).toHaveBeenLastCalledWith("step-1", "redo");
    await expect.element(redo).toBeDisabled();
  });

  it("redoes in reverse what Undo took back across a new slide and edits on two slides", async () => {
    let deck: ReadonlyArray<SlideEditorSlide> = [];
    let open = "";
    const titles = () =>
      deck.map(
        (slide) =>
          new DOMParser()
            .parseFromString(slide.body, "text/html")
            .querySelector('[data-tj-name="Title"]')?.textContent,
      );
    const plain = slideLayoutPage("title-body", undefined, "plain").replace(
      /<link rel="stylesheet"[^>]*>/,
      "",
    );
    const retitle = async (words: string) => {
      await vi.waitFor(async () => {
        await userEvent.click(slideFrame(), { position: onFrame(400, 215) });
        await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
      });
      await userEvent.dblClick(slideFrame(), { position: onFrame(400, 215) });
      await userEvent.keyboard(words);
      await userEvent.click(slideFrame(), { position: onFrame(1650, 800) });
    };
    await using _viewport = await desktop();
    await using _screen = await render(
      <DeckBoard
        initial={[{ id: "one", body: plain, removable: true }]}
        seen={(slides, opened) => {
          deck = slides;
          open = opened;
        }}
      />,
    );
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await retitle("Mix A");
    await userEvent.click(page.getByRole("button", { name: "New slide", exact: true }));
    await vi.waitFor(() => expect(open).toBe("new-1"));
    await retitle("Mix B");
    await done();
    expect(titles()).toEqual(["Mix A", "Mix B"]);

    // The edit, then the slide: Redo brings the slide back, then its edit.
    await userEvent.click(undo);
    await userEvent.click(undo);
    await vi.waitFor(() => expect(deck.map((slide) => slide.id)).toEqual(["one"]));
    await userEvent.click(redo);
    await vi.waitFor(() => expect(titles()).toEqual(["Mix A", "Title"]));
    await userEvent.click(redo);
    await done();
    expect(titles()).toEqual(["Mix A", "Mix B"]);
    await expect.element(redo).toBeDisabled();

    await userEvent.click(undo);
    await userEvent.click(undo);
    await userEvent.click(undo);
    await done();
    expect(titles()).toEqual(["Title"]);
    await expect.element(undo).toBeDisabled();
    await userEvent.click(redo);
    await userEvent.click(redo);
    await userEvent.click(redo);
    await done();
    expect([titles(), open]).toEqual([["Mix A", "Mix B"], "new-1"]);
    await expect.element(redo).toBeDisabled();
  });

  it("picks slides with Shift-click and deletes them as one step Undo brings back, then duplicates them", async () => {
    const slides = [...deck, { id: "three", body: newBoardSlide("Three"), removable: true }];
    const onRemove = vi.fn();
    const onAddSlides = vi.fn((_after: string, _pages: ReadonlyArray<string>) => ({
      added: ["n1", "n2"],
      why: null,
    }));
    const deckSteps = boardSteps();
    await using _desktop = await desktop();
    await using _screen = await render(editor({ slides, onRemove, onAddSlides, deckSteps }));
    await userEvent.click(page.getByRole("button", { name: "Slide 2", exact: true }), {
      modifiers: ["Shift"],
    });
    await userEvent.click(page.getByRole("button", { name: "Slide 1 actions" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Delete 2 slides" }));
    const asked = page.getByRole("alertdialog", { name: "Delete 2 slides?" });
    await userEvent.click(asked.getByRole("button", { name: "Delete" }));
    expect(onRemove).toHaveBeenCalledWith(["one", "two"]);
    await userEvent.click(page.getByRole("button", { name: "Undo", exact: true }));
    expect(deckSteps.travel).toHaveBeenLastCalledWith("step-1", "undo");
    await userEvent.click(page.getByRole("button", { name: "Redo", exact: true }));
    expect(deckSteps.travel).toHaveBeenLastCalledWith("step-1", "redo");
    expect(onRemove).toHaveBeenCalledOnce();
    await userEvent.click(page.getByRole("button", { name: "Slide 1 actions" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Duplicate 2 slides" }));
    expect(onAddSlides).toHaveBeenCalledWith("two", [FILLED, deck[1]!.body]);
  });

  it("pastes slides copied from another deck after the open one, in this deck's theme, and says what did not fit", async () => {
    const onAddSlides = vi.fn((_after: string, _pages: ReadonlyArray<string>) => ({
      added: ["p1"],
      why: "The board holds 200 slides at most.",
    }));
    const themed = [
      { id: "one", body: slideLayoutPage("title", "night"), removable: true },
      ...deck.slice(1),
    ];
    await using _desktop = await desktop();
    await using _screen = await render(editor({ slides: themed, onAddSlides }));
    const own = newBoardSlide("Own");
    const copied = slideClipWrite({
      kind: "slides",
      items: [slideLayoutPage("quote", "paper"), own],
    });
    const data = new DataTransfer();
    data.setData(SLIDE_CLIP_MIME, copied.custom);
    data.setData("text/html", copied.html);
    data.setData("text/plain", copied.text);
    page
      .getByRole("navigation", { name: "Slides" })
      .element()
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
    await vi.waitFor(() => expect(onAddSlides).toHaveBeenCalledOnce());
    const [after, pages] = onAddSlides.mock.calls[0]!;
    expect(after).toBe("one");
    expect(slideThemeOf(pages[0] ?? "")).toBe("night");
    // A slide made by hand keeps its own look.
    expect(pages[1]).toBe(own);
    await expect
      .element(
        page.getByText("Pasted 1 slide. 1 slide did not fit. The board holds 200 slides at most."),
      )
      .toBeVisible();
  });

  it("shows the deck in the slide sorter, where Ctrl+A picks every slide to skip together", async () => {
    const onWrite = vi.fn();
    await using _desktop = await desktop();
    await using _screen = await render(editor({ onWrite }));
    await userEvent.click(page.getByRole("button", { name: "All slides" }));
    const sorter = page.getByRole("region", { name: "All slides" });
    await expect
      .element(sorter.getByRole("button", { name: "Slide 1", exact: true }))
      .toHaveFocus();
    await userEvent.keyboard("{Control>}a{/Control}");
    await expect.element(sorter.getByText("2 of 2 selected")).toBeVisible();
    await userEvent.click(sorter.getByRole("button", { name: "Skip when presenting" }));
    expect(onWrite).toHaveBeenCalledWith("two", expect.stringContaining("data-tj-skip"), 0);
    await userEvent.click(sorter.getByRole("button", { name: "Back to slide" }));
    await expect.element(sorter).not.toBeInTheDocument();
    await done();
    expect(lastSaved(onWrite).querySelector("section")?.hasAttribute("data-tj-skip")).toBe(true);
  });

  it("crops an image without losing the picture, describes it, rounds it, and resets the crop", async () => {
    // A 2:1 picture filling a box wider than tall shows the middle of it.
    const picture = `data:image/svg+xml,${encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100'><rect width='200' height='100' fill='#2f5bea'/></svg>",
    )}`;
    const body = FILLED.replace(
      /<h1 style="[^"]*">Big title<\/h1>/,
      `<img src="${picture}" alt="" style="position:absolute;left:160px;top:90px;width:1600px;height:900px;margin:0;object-fit:cover">`,
    );
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    const crop = page.getByRole("button", { name: "Crop", exact: true });
    const pick = () =>
      vi.waitFor(async () => {
        await userEvent.click(slideFrame());
        await expect.element(crop).toBeVisible();
      });
    {
      await using _screen = await render(
        editor({ slides: [{ id: "one", body, removable: true }], onWrite }),
      );
      await pick();
      await userEvent.click(crop);
      const zoom = page.getByRole("slider", { name: "Zoom" });
      await expect.element(zoom).toBeVisible();
      await userEvent.click(zoom);
      // Enter keeps the crop and Escape drops it, from the Zoom slider too.
      await expect.element(zoom).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      const reset = page.getByRole("button", { name: "Reset crop" });
      await expect.element(reset).toBeVisible();
      await userEvent.click(crop);
      await userEvent.click(zoom);
      await userEvent.keyboard("{Escape}");
      await expect.element(reset).toBeVisible();
      // Undo and Redo keep the picture selected, with its crop settings, though it changed shape.
      await userEvent.click(page.getByRole("button", { name: "Undo" }));
      await expect.element(crop).toBeVisible();
      await expect.element(reset).not.toBeInTheDocument();
      await userEvent.click(page.getByRole("button", { name: "Redo" }));
      await expect.element(reset).toBeVisible();
      await userEvent.fill(
        page.getByRole("textbox", { name: "Describe this image" }),
        "Our team at the launch",
      );
      await userEvent.keyboard("{Enter}");
      await userEvent.click(page.getByRole("button", { name: "Circle", exact: true }));
      await expect
        .element(page.getByRole("button", { name: "Circle", exact: true }))
        .toHaveAttribute("aria-pressed", "true");
      await done();
    }
    const cropped = lastSaved(onWrite).querySelector<HTMLElement>("section > div[data-tj-crop]");
    const [x = 0, , w = 1, h = 1] = (cropped?.getAttribute("data-tj-crop") ?? "")
      .split(" ")
      .map(Number);
    // Zoomed in from the middle it showed: less of the picture, about the same middle.
    expect(w).toBeLessThan(0.88);
    expect(h).toBeLessThan(1);
    expect(x + w / 2).toBeCloseTo(0.5, 1);
    const inside = cropped?.querySelector("img");
    expect(inside?.getAttribute("src")).toBe(picture);
    expect(inside?.getAttribute("alt")).toBe("Our team at the launch");
    expect(inside?.style.width.endsWith("%")).toBe(true);
    expect(cropped?.style.borderRadius).toBe("50%");
    expect(cropped?.style.width).toBe(cropped?.style.height);

    const saved = String(onWrite.mock.calls.at(-1)?.[1]);
    {
      await using _screen = await render(
        editor({ slides: [{ id: "one", body: saved, removable: true }], onWrite }),
      );
      await pick();
      await userEvent.click(page.getByRole("button", { name: "Reset crop" }));
      await expect
        .element(page.getByRole("button", { name: "Reset crop" }))
        .not.toBeInTheDocument();
      await done();
    }
    const plain = lastSaved(onWrite).querySelector<HTMLImageElement>("section > img");
    expect(lastSaved(onWrite).querySelector("[data-tj-crop]")).toBeNull();
    expect(plain?.getAttribute("alt")).toBe("Our team at the launch");
    expect(plain?.getAttribute("src")).toBe(picture);
  });

  it("adds an icon from the picker and a video from its link, with the video's settings", async () => {
    const onWrite = vi.fn();
    const still = await new Promise<Blob>((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      canvas.toBlob((blob) => resolve(blob!), "image/jpeg");
    });
    using fetched = vi.spyOn(window, "fetch").mockImplementation(async () => new Response(still));
    const kept = "https://boards.example.com/api/boards/pictures/share-one/still";
    const uploadPicture = vi.fn().mockResolvedValue({ src: kept });
    await using _viewport = await desktop();
    await using _screen = await render(editor({ onWrite, uploadPicture }));
    await userEvent.click(page.getByRole("button", { name: "Icon", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Search icons" }), "launch");
    await userEvent.click(page.getByRole("button", { name: "rocket", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Video", exact: true }));
    await userEvent.fill(
      page.getByRole("textbox", { name: "Video link" }),
      "https://youtu.be/dQw4w9WgXcQ",
    );
    await userEvent.click(page.getByRole("button", { name: "Add", exact: true }));
    await userEvent.click(page.getByRole("switch", { name: "Play when the slide appears" }));
    await done();
    const saved = lastSaved(onWrite);
    const icon = saved.querySelector("section > svg[data-tj-icon='rocket']");
    expect(icon?.getAttribute("stroke")).toBe("currentColor");
    expect(icon?.querySelector("path")).not.toBeNull();
    const video = saved.querySelector("section > [data-tj-video]");
    expect(video?.getAttribute("data-tj-video")).toBe("youtube:dQw4w9WgXcQ");
    expect(video?.hasAttribute("data-tj-autoplay")).toBe(true);
    expect(saved.querySelector("iframe")).toBeNull();
    // Its still was read from YouTube once, as it was added, and is the board's own image now.
    expect(fetched).toHaveBeenCalledWith(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      expect.objectContaining({ credentials: "omit" }),
    );
    expect(uploadPicture).toHaveBeenCalledTimes(1);
    expect(video?.querySelector("img")?.getAttribute("src")).toBe(kept);
  });
});

describe("SlideEditor agents at work", () => {
  it("shows an agent's reply landing on the open slide without touching the slide", async () => {
    const agents = createAgentActivityStore();
    agents.setWho((boxId) => ({
      boxId,
      key: `agent-box:${boxId}`,
      name: "Maya's Claude",
      color: "var(--person-1)",
      icon: null,
    }));
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(editor({ agents, onWrite }));
    await expect.element(page.getByRole("heading", { name: "Launch deck" })).toBeVisible();
    const after = FILLED.replace(
      "</h1>",
      '</h1>\n<p style="position:absolute;left:200px;top:900px;width:600px;margin:0">Added</p>',
    );
    agents.push([
      { boxId: "box", kind: "filled", ref: "note:one", pages: { before: FILLED, after } },
    ]);
    await expect.element(page.getByRole("button", { name: "Follow Maya's Claude" })).toBeVisible();
    await vi.waitFor(() => {
      expect(document.querySelector("[data-slide-agent-cursor]")?.textContent).toBe(
        "Maya's Claude",
      );
      expect(document.querySelector("[data-slide-agent-highlight]")).not.toBeNull();
    });
    expect(document.querySelector('[data-slide-thumb-agent="box"]')).not.toBeNull();
    expect(onWrite).not.toHaveBeenCalled();
  });
});
