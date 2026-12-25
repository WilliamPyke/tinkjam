import type { RoomBoardNote, RoomSlideAnchor } from "@t3tools/contracts";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { newBoardSlide } from "../boardSlide.logic";
import type { SlideCommentsLink } from "./SlideComments";
import { slideThreadsOf } from "./slideComments.logic";
import { SlideEditor } from "./SlideEditor";

// One title over most of the slide, and no web fonts, which would hold back the frame's script.
const FILLED = newBoardSlide()
  .replace(/<link rel="stylesheet"[^>]*>/, "")
  .replace(
    /<h1 style="[^"]*">Title<\/h1>/,
    '<h1 style="position:absolute;left:160px;top:90px;width:1600px;height:900px;margin:0;font:400 120px/1.2 Arial,sans-serif">Big title</h1>',
  );
const AT = "2026-12-01T09:00:00.000Z";

/** The editor over a board that keeps the comment threads it is sent, as the board's host would. */
function Board({
  onAdd,
  onWrite,
}: {
  readonly onAdd: (spot: Omit<RoomSlideAnchor, "slide">) => void;
  readonly onWrite: (slideId: string, body: string) => void;
}) {
  const [notes, setNotes] = useState<ReadonlyArray<RoomBoardNote>>([]);
  const change = (noteId: string, edit: (note: RoomBoardNote) => RoomBoardNote) =>
    setNotes((all) => all.map((note) => (note.id === noteId ? edit(note) : note)));
  const comments: SlideCommentsLink = {
    people: { guests: [], viewer: null },
    threads: slideThreadsOf({ positions: {}, notes: [...notes] }, ["one"]),
    marks: new Map(),
    add: (noteId, slideId, spot, text) => {
      onAdd(spot);
      setNotes((all) => [
        ...all,
        {
          id: noteId,
          text,
          x: 0,
          y: 0,
          kind: "comment",
          createdAt: AT,
          anchor: { slide: slideId, ...spot },
        },
      ]);
      return Promise.resolve(true);
    },
    reply: (noteId, text) => {
      change(noteId, (note) => ({
        ...note,
        replies: [...(note.replies ?? []), { id: `r${note.replies?.length ?? 0}`, text, at: AT }],
      }));
      return Promise.resolve(true);
    },
    resolve: (noteId, resolved) =>
      change(noteId, ({ resolved: _resolved, ...note }) =>
        resolved ? { ...note, resolved } : note,
      ),
    removeReply: vi.fn(),
    remove: vi.fn(),
  };
  return (
    <SlideEditor
      slides={[{ id: "one", body: FILLED, removable: true }]}
      slideId="one"
      title="Launch deck"
      onOpen={vi.fn()}
      onWrite={onWrite}
      onAdd={vi.fn()}
      onRemove={vi.fn()}
      onMove={vi.fn()}
      onPresent={vi.fn()}
      onClose={vi.fn()}
      comments={comments}
    />
  );
}

const desktop = async () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1440, 900);
  return { [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height) };
};

describe("comments in the slide editor", () => {
  it("places a comment on an element, takes a reply and resolves it, all outside the slide", async () => {
    const onAdd = vi.fn();
    const onWrite = vi.fn();
    await using _viewport = await desktop();
    await using _screen = await render(<Board onAdd={onAdd} onWrite={onWrite} />);
    const frame = page.getByTitle("Slide", { exact: true }).last();
    // Clicked until the slide's frame has loaded and selects the title, which keeps the keyboard.
    await vi.waitFor(async () => {
      await userEvent.click(frame);
      await expect.element(page.getByRole("combobox", { name: "Text weight" })).toBeVisible();
    });
    await userEvent.keyboard("c");
    await expect
      .element(page.getByRole("button", { name: "Comment", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.click(page.getByRole("button", { name: "Click where the comment goes" }));
    await userEvent.type(page.getByRole("textbox", { name: "Comment" }), "This number is wrong");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("button", { name: "Comment 1 from You" })).toBeVisible();
    expect(onAdd).toHaveBeenCalledOnce();
    expect(onAdd.mock.calls[0]?.[0]).toMatchObject({ el: { i: 0, key: "h1:Big title" } });

    await expect.element(page.getByText("This number is wrong").first()).toBeVisible();
    await userEvent.type(page.getByRole("textbox", { name: "Reply" }), "Fixed it");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Fixed it")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Resolve" }));
    await expect.element(page.getByRole("button", { name: "Reopen" })).toBeVisible();

    await userEvent.click(page.getByRole("tab", { name: "Comments" }));
    await expect
      .element(page.getByText("No open comments on this slide.", { exact: false }))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: /^Resolved/ }));
    await expect.element(page.getByRole("button", { name: /This number is wrong/ })).toBeVisible();
    // The pins and threads are drawn over the slide, never written into it.
    expect(onWrite).not.toHaveBeenCalled();
  });
});
