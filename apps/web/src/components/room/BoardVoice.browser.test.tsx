import type { RoomBoardChange, RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import "../../index.css";

import { RoomBoard } from "./RoomBoard";
import { RoomLiveContext, createRoomLiveStore } from "./roomBoardLive";

function renderBoard(notes: ReadonlyArray<RoomBoardNote>, width = 1000) {
  const onChange = vi.fn(async (_change: RoomBoardChange) => true);
  const live = createRoomLiveStore();
  // The first-run guide floats over the board's corner.
  localStorage.setItem(
    "t3code:board-guide:v2",
    JSON.stringify({ owner: null, hidden: true, collapsed: false, done: [] }),
  );
  const container = document.createElement("div");
  container.style.cssText = `display:flex;flex-direction:column;width:${width}px;height:700px`;
  const screen = render(
    <RoomLiveContext value={live}>
      <RoomBoard
        title="Launch"
        room={{ messages: [], board: { positions: {}, notes: [...notes], edges: [] } }}
        online={[]}
        messages={[]}
        viewer={null}
        ownerName={undefined}
        cursorLayer={null}
        onOpenThread={() => {}}
        onOpenReply={() => {}}
        onChange={(change) => onChange(change)}
        onCursor={undefined}
        onUseNote={undefined}
        // No computer of theirs is connected: the board's own commands still work, typed.
        voice={{ computerId: null, link: null }}
      />
    </RoomLiveContext>,
    { container },
  );
  return { screen, onChange };
}

describe("Talk to the board", () => {
  it("runs a typed sentence as the board's own command, and Undo takes it back", async () => {
    const was = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1100, 800);
    await using _viewport = { [Symbol.asyncDispose]: () => page.viewport(was.width, was.height) };
    const board = renderBoard([{ id: "a", text: "First", x: 200, y: 200 }]);
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Talk to the board", exact: true }));
    const strip = screen.getByRole("region", { name: "Talk to the board" });
    await expect.element(strip.getByText("Not listening")).toBeInTheDocument();
    await expect
      .element(strip.getByText(/No computer of yours is connected, so the board cannot listen/))
      .toBeInTheDocument();

    const field = strip.getByRole("textbox", { name: "Type what you would say" });
    await userEvent.type(field, "please add a note: pricing is too high{Enter}");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: "note.put", text: "Pricing is too high" }),
      ),
    );
    await expect.element(strip.getByText("Added a note.")).toBeInTheDocument();
    await expect.element(screen.getByText("Pricing is too high")).toBeInTheDocument();

    await userEvent.click(strip.getByRole("button", { name: "Undo" }));
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: "note.remove" }),
      ),
    );

    // A sentence that is no simple command says why nothing happened, with no agent to take it.
    await userEvent.type(field, "summarise this board{Enter}");
    await expect.element(strip.getByText(/I can only do simple things here/)).toBeInTheDocument();

    await userEvent.type(field, "select all{Enter}");
    await expect.element(strip.getByText("Selected everything.")).toBeInTheDocument();
    await userEvent.type(field, "delete that{Enter}");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: "note.remove", noteId: "a" }),
      ),
    );
  });

  it.each([1000, 700])(
    "leaves the open Getting started card and the tool rail uncovered on a %ipx board",
    async (width) => {
      const was = { width: window.innerWidth, height: window.innerHeight };
      await page.viewport(1100, 800);
      await using _viewport = { [Symbol.asyncDispose]: () => page.viewport(was.width, was.height) };
      const board = renderBoard([], width);
      await using screen = await board.screen;
      await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Getting started" }));
      const guide = screen.getByRole("region", { name: "Getting started" });
      await expect.element(guide).toBeVisible();
      const tool = screen.getByRole("button", { name: "Talk to the board", exact: true });
      await userEvent.click(tool);
      const strip = screen.getByRole("region", { name: "Talk to the board" });
      await expect.element(strip).toBeVisible();
      const over = strip.element().getBoundingClientRect();
      const apart = (under: DOMRect) =>
        over.right <= under.left ||
        under.right <= over.left ||
        over.bottom <= under.top ||
        under.bottom <= over.top;
      expect(apart(guide.element().getBoundingClientRect())).toBe(true);
      expect(apart(tool.element().getBoundingClientRect())).toBe(true);
      expect(over.width).toBeGreaterThan(300);
    },
  );
});
