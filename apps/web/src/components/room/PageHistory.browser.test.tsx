import type { CloudPageVersion } from "@t3tools/contracts";
import { GuestId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page as browser, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import "../../index.css";

import { type BoardPageHistory, BoardPageHistoryContext } from "./pageHistory.logic";
import { RoomArtifactLive } from "./RoomBoardArtifact";

const NOW = Date.parse("2026-12-21T18:00:00.000Z");
const jonas = GuestId.make("guest-jonas");
const ana = GuestId.make("guest-ana");
const people = {
  guests: [
    { id: jonas, name: "Jonas" },
    { id: ana, name: "Ana" },
  ],
  viewer: ana,
};

const versions: ReadonlyArray<CloudPageVersion> = [
  { id: "v3", at: "2026-12-21T15:20:00.000Z", guestId: ana, byHand: true },
  {
    id: "v2",
    at: "2026-12-21T14:02:00.000Z",
    guestId: jonas,
    prompt: "Add one line saying it works on a phone",
  },
  { id: "v1", at: "2026-12-15T12:00:00.000Z", guestId: jonas, prompt: "Write a welcome screen" },
];
const bodies: Readonly<Record<string, string>> = {
  v3: "Third wording of the welcome",
  v2: "Works on a phone too.",
  v1: "First wording of the welcome",
};

// With a mouse, a page's bar shows while the pointer is over its card.
const cardOf = (container: Element) => {
  const card = container.querySelector("[data-board-selected]");
  if (card === null) throw new Error("The card was not drawn");
  return card;
};

async function wideWindow() {
  const before = { width: window.innerWidth, height: window.innerHeight };
  await browser.viewport(1280, 800);
  return { [Symbol.asyncDispose]: () => browser.viewport(before.width, before.height) };
}

function setup(canRestore = true) {
  const history = {
    canRestore,
    list: vi.fn<BoardPageHistory["list"]>(async () => ({ value: { versions } })),
    version: vi.fn<BoardPageHistory["version"]>(async (_note, id) => ({
      value: { id, body: bodies[id] ?? "" },
    })),
    restore: vi.fn<BoardPageHistory["restore"]>(async () => ({ value: { versions } })),
  };
  const onWrite = vi.fn().mockResolvedValue(true);
  const onRestore = vi.fn().mockResolvedValue(true);
  const card = (
    <BoardPageHistoryContext value={history}>
      <div data-board-selected="" className="group/item relative mt-24 flex h-80 w-96 flex-col">
        <RoomArtifactLive
          noteId="welcome"
          title="Welcome screen"
          artifact={{
            body: bodies.v3 ?? "",
            turnId: "edit:1",
            updatedAt: "2026-12-21T15:20:00.000Z",
            guestId: ana,
            byHand: true,
            previous: { body: "", turnId: "run-2", updatedAt: "2026-12-21T14:02:00.000Z" },
            versions: 3,
          }}
          author="Written by you"
          writingFallback={null}
          boxName={() => "Agent"}
          onRestore={onRestore}
          onWrite={onWrite}
          people={people}
        />
      </div>
    </BoardPageHistoryContext>
  );
  return { history, onWrite, onRestore, card };
}

describe("a page's history", () => {
  it("steps through versions without writing, restores once, and gives focus back on Escape", async () => {
    const { history, onWrite, onRestore, card } = setup();
    using _now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    await using screen = await render(card);
    // History takes the place of the one step back.
    await expect
      .element(screen.getByRole("button", { name: "Restore previous" }))
      .not.toBeInTheDocument();
    const open = screen.getByRole("button", { name: "History", exact: true });
    await userEvent.hover(cardOf(screen.container));
    await userEvent.click(open);
    const dialog = browser.getByRole("dialog", { name: "History of Welcome screen" });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByText("Welcome screen · version 3 of 3")).toBeVisible();
    await expect.element(dialog.getByText("Third wording of the welcome")).toBeVisible();
    expect(history.list).toHaveBeenCalledExactlyOnceWith("welcome");
    expect(history.version.mock.calls).toEqual([["welcome", "v3"]]);
    // The page as it is now is nothing to restore.
    await expect
      .element(dialog.getByRole("button", { name: "Restore this version" }))
      .toBeDisabled();

    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(dialog.getByText("Works on a phone too.")).toBeVisible();
    await expect.element(dialog.getByText("Welcome screen · version 2 of 3")).toBeVisible();
    await expect.element(dialog.getByText(/· Jonas's agent$/)).toBeVisible();
    await expect.element(dialog.getByText("Add one line saying it works on a phone")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Previous version" }));
    await expect.element(dialog.getByText("First wording of the welcome")).toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Previous version" }))
      .toHaveAttribute("aria-disabled", "true");
    // The oldest: stepping further does nothing, and the keys still work from the same button.
    await userEvent.keyboard("{ArrowLeft}");
    // Back to one already read: it is not fetched again.
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(dialog.getByText("Works on a phone too.")).toBeVisible();
    expect(history.version.mock.calls).toEqual([
      ["welcome", "v3"],
      ["welcome", "v2"],
      ["welcome", "v1"],
    ]);
    expect(history.restore).not.toHaveBeenCalled();
    expect(onWrite).not.toHaveBeenCalled();
    expect(onRestore).not.toHaveBeenCalled();

    await userEvent.click(dialog.getByRole("button", { name: "Restore this version" }));
    await expect.element(dialog).not.toBeInTheDocument();
    expect(history.restore).toHaveBeenCalledExactlyOnceWith("welcome", "v2");
    expect(onRestore).not.toHaveBeenCalled();

    await userEvent.hover(cardOf(screen.container));
    await userEvent.click(open);
    await expect.element(dialog).toBeVisible();
    // The pointer is off the card by the time it closes, as it is after pressing Close.
    await userEvent.hover(dialog.getByRole("button", { name: "Close" }));
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(open).toHaveFocus();
    expect(history.restore).toHaveBeenCalledTimes(1);
  });

  it("shows someone who can only look the versions, with no way to restore", async () => {
    const { card } = setup(false);
    using _now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    // Wide enough for the list of versions beside the page.
    await using _wide = await wideWindow();
    await using screen = await render(card);
    await userEvent.hover(cardOf(screen.container));
    await userEvent.click(screen.getByRole("button", { name: "History", exact: true }));
    const dialog = browser.getByRole("dialog", { name: "History of Welcome screen" });
    await expect.element(dialog.getByText("Third wording of the welcome")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: /^Tuesday/ }));
    await expect.element(dialog.getByText("First wording of the welcome")).toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Restore this version" }))
      .not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Close" }));
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("keeps the one step back where the board keeps no history", async () => {
    const { onRestore } = setup();
    await using screen = await render(
      <div data-board-selected="" className="group/item relative mt-24 flex h-80 w-96 flex-col">
        <RoomArtifactLive
          noteId="welcome"
          artifact={{
            body: "Third wording",
            turnId: "edit:1",
            updatedAt: "2026-12-21T15:20:00.000Z",
            previous: { body: "", turnId: "run-2", updatedAt: "2026-12-21T14:02:00.000Z" },
          }}
          author="Written by you"
          writingFallback={null}
          boxName={() => "Agent"}
          onRestore={onRestore}
          people={people}
        />
      </div>,
    );
    await expect
      .element(screen.getByRole("button", { name: "History", exact: true }))
      .not.toBeInTheDocument();
    await userEvent.hover(cardOf(screen.container));
    await userEvent.click(screen.getByRole("button", { name: "Restore previous" }));
    expect(onRestore).toHaveBeenCalledTimes(1);
  });
});
