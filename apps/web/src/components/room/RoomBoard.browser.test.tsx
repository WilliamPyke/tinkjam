import {
  GuestId,
  ROOM_BOARD_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_NOTES,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  ROOM_BOARD_MAX_REACTIONS,
  type RoomBoardChange,
  type RoomBoardEdge,
  type RoomBoardNote,
  type RoomCursor,
  type ThreadGuest,
} from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";

import { act, fakeTimers, render } from "../../../test/render";
import "../../index.css";
import { openCommandPalette } from "../../commandPaletteBus";
import { useCommandPaletteStore } from "../../commandPaletteStore";
// The host loads the palette on first open; loading it up front keeps that off each test's clock.
import "../CommandPalette";
import { CommandPalette } from "../CommandPaletteHost";
import { AppAtomRegistryProvider } from "../../rpc/atomRegistry";
import { readRoomBoardCardDraft } from "../chat/roomTaskDraft";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";

import { AGENT_EFFECTS_MAX, AGENT_LINGER_MS, AGENT_STEP_MS } from "./AgentCursors";
import { AGENT_STEPS_MAX } from "./agentActivity.logic";
import { BOARD_SLIDE_CARD_SIZE, newBoardSlide } from "./boardSlide.logic";
import type { BoardWorkshopLink, BoardWorkshopState } from "./boardWorkshop.logic";
import { RoomBoard, RoomCursors } from "./RoomBoard";
import { slideLayoutPage } from "./slides/slideLayouts";
import { textBox, xfrm, zipOf } from "./slides/slideImportTestDeck";
import type { BoardPresence } from "./roomBoard.logic";
import { RoomLiveContext, createRoomLiveStore } from "./roomBoardLive";
import { rememberRoomBoardView } from "./roomBoardNavigation";

function visit(path: string): Disposable {
  const previous = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", path);
  return {
    [Symbol.dispose]: () => window.history.replaceState(window.history.state, "", previous),
  };
}

function sizedContainer(width = 1000, height = 700) {
  const container = document.createElement("div");
  container.style.cssText = `display:flex;flex-direction:column;width:${width}px;height:${height}px`;
  return container;
}

function renderBoard(
  notes: ReadonlyArray<RoomBoardNote>,
  viewKey?: string,
  {
    messages = [],
    onCursor,
    onUseNote,
    onTakeTask,
    onOpenConversation,
    onPromptBox,
    renderConversation,
    boxThreadKey,
    bringAgent,
    edges = [],
    takes = async () => true,
    withCommandMenu = false,
    containerSize,
    cards,
    cloud,
    guests,
    uploadPicture,
    deletedCards,
    conversationStart,
    stopBox,
  }: {
    readonly stopBox?: ComponentProps<typeof RoomBoard>["stopBox"];
    readonly conversationStart?: ComponentProps<typeof RoomBoard>["conversationStart"];
    /** Cards deleted lately, as a cloud board keeps them; absent, as on someone's computer. */
    readonly deletedCards?: ComponentProps<typeof RoomBoard>["deletedCards"];
    /** Keeps an image with the board, as a cloud board does; absent, as on someone's computer. */
    readonly uploadPicture?: ComponentProps<typeof RoomBoard>["uploadSlidePicture"];
    /** Renders the app's command menu around the board, as the app does. */
    readonly withCommandMenu?: boolean;
    readonly containerSize?: { readonly width: number; readonly height: number };
    readonly cards?: ComponentProps<typeof RoomBoard>["cards"];
    readonly cloud?: ComponentProps<typeof RoomBoard>["cloud"];
    readonly guests?: ReadonlyArray<ThreadGuest>;
    readonly messages?: ComponentProps<typeof RoomBoard>["messages"];
    readonly onCursor?: ComponentProps<typeof RoomBoard>["onCursor"];
    readonly onUseNote?: ComponentProps<typeof RoomBoard>["onUseNote"];
    readonly onTakeTask?: ComponentProps<typeof RoomBoard>["onTakeTask"];
    readonly onOpenConversation?: ComponentProps<typeof RoomBoard>["onOpenConversation"];
    readonly onPromptBox?: ComponentProps<typeof RoomBoard>["onPromptBox"];
    readonly renderConversation?: ComponentProps<typeof RoomBoard>["renderConversation"];
    readonly boxThreadKey?: ComponentProps<typeof RoomBoard>["boxThreadKey"];
    readonly bringAgent?: ComponentProps<typeof RoomBoard>["bringAgent"];
    readonly edges?: ReadonlyArray<RoomBoardEdge>;
    /** What the room says to each change; it takes every one by default. */
    readonly takes?: (change: RoomBoardChange) => Promise<boolean>;
  } = {},
) {
  const onChange = vi.fn(takes);
  // Its own live store, as a room has: what one board leaves there must not reach the next test's.
  const live = createRoomLiveStore();
  // The first-run guide floats over the bottom right corner, where these tests click the board.
  localStorage.setItem(
    "t3code:board-guide:v2",
    JSON.stringify({ owner: null, hidden: true, collapsed: false, done: [] }),
  );
  // A fresh element each time, as a rerender needs: the room as someone else changed its lines.
  const withEdges = (lines: ReadonlyArray<RoomBoardEdge>) => (
    <RoomLiveContext value={live}>
      <RoomBoard
        title="Launch"
        room={{
          messages: [],
          ...(guests === undefined ? {} : { guests }),
          board: { positions: {}, notes: [...notes], edges: [...lines] },
        }}
        viewKey={viewKey}
        cloud={cloud}
        online={[]}
        messages={messages}
        viewer={null}
        ownerName={undefined}
        cursorLayer={null}
        onOpenThread={() => {}}
        onOpenReply={() => {}}
        onChange={(change) => onChange(change)}
        onCursor={onCursor}
        onUseNote={onUseNote}
        onTakeTask={onTakeTask}
        onOpenConversation={onOpenConversation}
        onPromptBox={onPromptBox}
        renderConversation={renderConversation}
        boxThreadKey={boxThreadKey}
        bringAgent={bringAgent}
        {...(cards === undefined ? {} : { cards })}
        {...(uploadPicture === undefined ? {} : { uploadSlidePicture: uploadPicture })}
        {...(deletedCards === undefined ? {} : { deletedCards })}
        {...(conversationStart === undefined ? {} : { conversationStart })}
        {...(stopBox === undefined ? {} : { stopBox })}
      />
    </RoomLiveContext>
  );
  const element = withEdges(edges);
  const screen = render(withCommandMenu ? <CommandPalette>{element}</CommandPalette> : element, {
    container: sizedContainer(containerSize?.width, containerSize?.height),
  });
  return { screen, onChange, withEdges, live };
}

/** A frame as big as the board, so the mouse reaches every card on it; put back when disposed. */
async function boardSizedViewport(width = 1100, height = 800) {
  const was = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(width, height);
  return { [Symbol.asyncDispose]: () => page.viewport(was.width, was.height) };
}

/** Reduced motion for a test of where things are, not of how they move; put back when disposed. */
const stillMotion = () => matchingMedia("(prefers-reduced-motion: reduce)");

/** A media query that matches, as on a device it describes; put back when disposed. */
function matchingMedia(matched: string): Disposable {
  const before = window.matchMedia;
  window.matchMedia = ((query: string) => {
    if (query !== matched) return before(query);
    return {
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
  return {
    [Symbol.dispose]: () => {
      window.matchMedia = before;
    },
  };
}

/** Points at a note, as a person does before using the actions that float above it. */
async function hoverNote(container: HTMLElement, id: string) {
  const note = container.querySelector(`[data-board-item="note:${id}"]`);
  if (note === null) throw new Error(`The board did not draw note ${id}`);
  await userEvent.hover(note);
}

/** The middle of an element, in the test frame's pixels. */
function middleOf(element: Element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

describe("RoomBoard comments", () => {
  it("puts the caret in a new comment, and joins it to the thread box it is dropped on", async () => {
    const board = renderBoard([{ id: "box", text: "Review", x: 500, y: 0, kind: "thread" }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Comment", exact: true }));
    await expect.element(screen.getByText(/card or the board to comment/)).toBeVisible();
    const box = screen.container.querySelector('[data-board-item="note:box"]');
    const layer = screen.container.querySelector<HTMLElement>("[data-board-overlay][aria-hidden]");
    if (box === null || layer === null) throw new Error("The board did not draw the box");
    const over = box.getBoundingClientRect();
    const under = layer.getBoundingClientRect();
    await userEvent.click(layer, {
      position: {
        x: over.left + over.width / 2 - under.left,
        y: over.top + over.height / 2 - under.top,
      },
    });
    await expect.element(screen.getByText(/card or the board to comment/)).not.toBeInTheDocument();
    const field = screen.getByRole("textbox", { name: "Comment", exact: true });
    await expect.element(field).toHaveFocus();

    await userEvent.keyboard("Ship it?{Enter}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    const [put, line] = onChange.mock.calls.map(([change]) => change);
    expect(put).toMatchObject({ type: "note.put", text: "Ship it?", kind: "comment" });
    expect(line).toMatchObject({
      type: "edge.put",
      from: `note:${put?.type === "note.put" ? put.noteId : ""}`,
      to: "note:box",
    });
  });

  it("asks once before deleting a comment thread", async () => {
    const board = renderBoard([
      { id: "pin", text: "Can we ship this?", x: 0, y: 0, kind: "comment" },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Comment from You" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    await expect
      .element(screen.getByRole("button", { name: "Confirm delete comment" }))
      .toBeVisible();
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Confirm delete comment" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: "pin" }),
    );
  });

  it("says when a comment is resolved, with Undo", async () => {
    const add = vi.spyOn(toastManager, "add");
    const board = renderBoard([
      { id: "pin", text: "Can we ship this?", x: 0, y: 0, kind: "comment" },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Comment from You" }));
    await userEvent.click(screen.getByRole("button", { name: "Resolve" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        type: "comment.resolve",
        noteId: "pin",
        resolved: true,
      }),
    );
    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "success",
          title: "Comment resolved",
          actionProps: expect.objectContaining({ children: "Undo" }),
        }),
      ),
    );
    const toast = add.mock.calls
      .map(([options]) => options)
      .find((options) => options.title === "Comment resolved");
    const undo = (toast?.actionProps as { readonly onClick?: () => void } | undefined)?.onClick;
    expect(undo).toBeDefined();
    undo?.();
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        type: "comment.resolve",
        noteId: "pin",
        resolved: false,
      }),
    );
  });

  it("comments by keyboard: Enter on a card with the Comment tool, or on the board itself", async () => {
    const board = renderBoard([{ id: "box", text: "Review", x: 500, y: 0, kind: "thread" }]);
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const comment = screen.getByRole("button", { name: "Comment", exact: true });
    const hint = screen.getByRole("status").filter({ hasText: /card or the board to comment/ });
    const field = screen.getByRole("textbox", { name: "Comment", exact: true });
    const inBox = screen.container.querySelector<HTMLElement>(
      '[data-board-item="note:box"] button:not([data-board-link])',
    );
    if (!(surface instanceof HTMLElement) || inBox === null) throw new Error("No board or box");

    await userEvent.click(comment);
    await expect.element(hint).toBeVisible();
    inBox.focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(hint).not.toBeInTheDocument();
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("On the card{Enter}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange.mock.calls[1]?.[0]).toMatchObject({ type: "edge.put", to: "note:box" });

    await userEvent.click(comment);
    surface.focus();
    await userEvent.keyboard(" ");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("On the board{Enter}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(3));
    expect(onChange.mock.calls[2]?.[0]).toMatchObject({ type: "note.put", text: "On the board" });
  });
});

describe("RoomBoard catch-up", () => {
  it("counts a first visit to an empty board when someone returns to changes", async () => {
    const viewKey = "catchup-test:empty-first";
    {
      const first = renderBoard([], viewKey);
      await using screen = await first.screen;
      await expect
        .element(screen.getByRole("application", { name: "Board", exact: true }))
        .toBeVisible();
    }

    const sam = GuestId.make("sam");
    const at = "2026-01-01T10:00:00.000Z";
    const second = renderBoard(
      [
        {
          id: "away",
          text: "While you were away",
          x: 0,
          y: 0,
          guestId: sam,
          createdAt: at,
          changed: { at, guestId: sam },
        },
      ],
      viewKey,
    );
    await using screen = await second.screen;
    await expect.element(screen.getByText(/since you were here/)).toBeVisible();
  });
});

describe("RoomBoard view", () => {
  it("reopens where it was left, and fits the cards when that view shows none", async () => {
    const notes = [{ id: "a", text: "First", x: 0, y: 0 }];
    rememberRoomBoardView("view-test:kept", { x: 0, y: 0, zoom: 0.5 });
    rememberRoomBoardView("view-test:away", { x: -90_000, y: -90_000, zoom: 0.5 });
    {
      await using screen = await renderBoard(notes, "view-test:kept").screen;
      await expect.element(screen.getByText("50%", { exact: true })).toBeVisible();
    }
    await using screen = await renderBoard(notes, "view-test:away").screen;
    await expect.element(screen.getByText("50%", { exact: true })).not.toBeInTheDocument();
  });

  it("keeps every card the same size on the board when its words grow zoomed out", async () => {
    const notes: ReadonlyArray<RoomBoardNote> = [
      { id: "note", text: "Halve the drop-off", x: 0, y: 0 },
      { id: "task", text: "Write the copy", x: 240, y: 0, kind: "task" },
      { id: "sized", text: "Decided", x: 480, y: 0, size: { w: 240, h: 200 } },
    ];
    const sizesAt = async (zoom: number) => {
      rememberRoomBoardView(`view-test:size-${zoom}`, { x: 80, y: 120, zoom });
      await using screen = await renderBoard(notes, `view-test:size-${zoom}`).screen;
      await expect.element(screen.getByText(`${zoom * 100}%`, { exact: true })).toBeVisible();
      return notes.map(({ id }) => {
        const card = screen.container.querySelector<HTMLElement>(`[data-board-item="note:${id}"]`);
        return [id, card?.offsetWidth, card?.offsetHeight];
      });
    };
    expect(await sizesAt(0.4)).toEqual(await sizesAt(1));
  });

  it("fits again when the board widens as it opens, as when the app's sidebar folds", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }], undefined, {
      containerSize: { width: 700, height: 500 },
    });
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const card = screen.container.querySelector('[data-board-item="note:a"]');
    if (card === null) throw new Error("The board did not draw the note");
    // The fit centres the cards in what the floating chrome leaves, the same at either width.
    const offCentre = () => middleOf(card).x - middleOf(surface).x;
    await vi.waitFor(() => expect(card.getBoundingClientRect().width).toBeGreaterThan(0));
    const fitted = offCentre();

    screen.container.style.width = "1100px";
    await vi.waitFor(() => expect(surface.clientWidth).toBeGreaterThan(1000));
    await vi.waitFor(() => expect(Math.abs(offCentre() - fitted)).toBeLessThan(2));
  });

  it("fits above the minimap on open and when fitting again with Shift+1", async () => {
    localStorage.setItem("t3code.roomBoardMinimap", "true");
    using _stored = {
      [Symbol.dispose]: () => localStorage.removeItem("t3code.roomBoardMinimap"),
    };
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "top", text: "First", x: 0, y: 0 },
      // Short enough to open whole, tall enough to reach the minimap unless the fit clears it.
      { id: "bottom", text: "Last", x: 0, y: 260 },
    ]);
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const minimap = screen.getByRole("img", { name: /^Minimap/ });
    const bottom = screen.container.querySelector('[data-board-item="note:bottom"]');
    if (bottom === null) throw new Error("The board did not draw the last note");
    const overlap = () =>
      bottom.getBoundingClientRect().bottom - minimap.element().getBoundingClientRect().top;
    await vi.waitFor(() => expect(overlap()).toBeLessThanOrEqual(0));
    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    await userEvent.click(zoomIn);
    await userEvent.click(zoomIn);
    await vi.waitFor(() => expect(overlap()).toBeGreaterThan(0));
    expect(surface.element()).toBe(document.activeElement);
    await userEvent.keyboard("{Shift>}1{/Shift}");
    await vi.waitFor(() => expect(overlap()).toBeLessThanOrEqual(0));
  });

  it("pans a card into view when keyboard focus reaches it", async () => {
    await using _viewport = await boardSizedViewport();
    rememberRoomBoardView("view-test:keyboard-focus", { x: 0, y: 0, zoom: 1 });
    const board = renderBoard(
      [
        { id: "near", text: "Near", x: 0, y: 0 },
        { id: "far", text: "Far", x: 1800, y: 0 },
      ],
      "view-test:keyboard-focus",
      { cards: [] },
    );
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const far = screen.container.querySelector<HTMLElement>('[data-board-item="note:far"]');
    if (!(surface instanceof HTMLElement) || far === null) throw new Error("No board or far note");
    await vi.waitFor(() => expect(far.getBoundingClientRect().width).toBeGreaterThan(0));
    expect(far.getBoundingClientRect().left).toBeGreaterThan(surface.getBoundingClientRect().right);

    surface.focus();
    for (let count = 0; count < 60 && !far.contains(document.activeElement); count += 1) {
      await userEvent.tab();
    }
    expect(far.contains(document.activeElement)).toBe(true);
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement)) throw new Error("No focus in the far note");
    await vi.waitFor(() => {
      const drawn = focused.getBoundingClientRect();
      const area = surface.getBoundingClientRect();
      expect(drawn.left).toBeGreaterThanOrEqual(area.left);
      expect(drawn.right).toBeLessThanOrEqual(area.right);
      expect(drawn.top).toBeGreaterThanOrEqual(area.top);
      expect(drawn.bottom).toBeLessThanOrEqual(area.bottom);
    });
  });

  it("moves around with a middle-button drag from anywhere, moving no card", async () => {
    await using _viewport = await boardSizedViewport();
    rememberRoomBoardView("view-test:middle-drag", { x: 0, y: 0, zoom: 1 });
    const board = renderBoard(
      [{ id: "near", text: "Near", x: 40, y: 40 }],
      "view-test:middle-drag",
      { cards: [] },
    );
    await using screen = await board.screen;
    const near = screen.container.querySelector<HTMLElement>('[data-board-item="note:near"]');
    if (near === null) throw new Error("No note");
    await vi.waitFor(() => expect(near.getBoundingClientRect().width).toBeGreaterThan(0));
    const before = near.getBoundingClientRect();
    const at = { clientX: before.left + 20, clientY: before.top + 20 };
    const press = {
      bubbles: true,
      cancelable: true,
      button: 1,
      pointerId: 7,
      pointerType: "mouse",
    };
    near.dispatchEvent(new PointerEvent("pointerdown", { ...press, ...at }));
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        ...press,
        clientX: at.clientX + 90,
        clientY: at.clientY + 30,
      }),
    );
    window.dispatchEvent(new PointerEvent("pointerup", press));
    await vi.waitFor(() => {
      expect(Math.round(near.getBoundingClientRect().left - before.left)).toBe(90);
      expect(Math.round(near.getBoundingClientRect().top - before.top)).toBe(30);
    });
    expect(board.onChange).not.toHaveBeenCalled();
  });

  it("moves with the wheel at once, and a key right after finds the board where it now is", async () => {
    await using _viewport = await boardSizedViewport();
    rememberRoomBoardView("view-test:wheel-settle", { x: 0, y: 0, zoom: 1 });
    const board = renderBoard(
      [{ id: "near", text: "Near", x: 40, y: 40 }],
      "view-test:wheel-settle",
      { cards: [] },
    );
    await using screen = await board.screen;
    const near = screen.container.querySelector<HTMLElement>('[data-board-item="note:near"]');
    if (near === null) throw new Error("No note");
    await vi.waitFor(() => expect(near.getBoundingClientRect().width).toBeGreaterThan(0));
    const before = near.getBoundingClientRect();
    const wheel = (init: WheelEventInit) =>
      near.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX: before.left,
          clientY: before.top,
          ...init,
        }),
      );
    wheel({ deltaX: -60, deltaY: -20 });
    expect(Math.round(near.getBoundingClientRect().left - before.left)).toBe(60);
    expect(Math.round(near.getBoundingClientRect().top - before.top)).toBe(20);
    wheel({ deltaY: -200, ctrlKey: true });
    expect(screen.container.textContent).toContain("100%");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    expect(screen.container.textContent).not.toContain("100%");
  });

  it("exposes the view switch as radios with the checked view as its tab stop after a reload", async () => {
    using _page = visit(`${window.location.pathname}?view=plan`);
    const board = renderBoard([]);
    await using screen = await board.screen;
    const switcher = screen.getByRole("radiogroup", { name: "View" });
    const boardView = switcher.getByRole("radio", { name: "Board" });
    const plan = switcher.getByRole("radio", { name: "Plan" });
    const list = switcher.getByRole("radio", { name: "List" });
    await expect.element(plan).toHaveAttribute("aria-checked", "true");
    await expect.element(plan).not.toHaveAttribute("aria-pressed");
    expect(boardView.element().tabIndex).toBe(-1);
    expect(plan.element().tabIndex).toBe(0);
    expect(list.element().tabIndex).toBe(-1);

    plan.element().focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(list).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(list).toHaveAttribute("aria-checked", "true");
    expect(plan.element().tabIndex).toBe(-1);
    expect(list.element().tabIndex).toBe(0);
  });

  it("starts a box's conversation from the panel beside the board, before it has one", async () => {
    const onPromptBox = vi.fn(async () => true);
    const slot = document.createElement("div");
    document.body.append(slot);
    using _slot = { [Symbol.dispose]: () => slot.remove() };
    const board = renderBoard(
      [{ id: "mine", text: "Review", x: 0, y: 0, kind: "thread" }],
      undefined,
      {
        onPromptBox,
        conversationStart: { boxId: "mine", slot },
      },
    );
    await using _screen = await board.screen;
    const field = page.elementLocator(slot).getByRole("textbox", { name: "Prompt Review" });
    await expect.element(field).toHaveFocus();
    await userEvent.type(field, "Sum up the launch{Enter}");
    expect(onPromptBox).toHaveBeenCalledWith(
      "mine",
      expect.objectContaining({ text: "Sum up the launch" }),
    );
  });

  it("lists the agents in Chats, this person's first, and takes no words for someone else's", async () => {
    using _page = visit(`${window.location.pathname}?view=code`);
    // Wide enough that the list shows each agent's name and state, not folded to faces.
    await using _viewport = await boardSizedViewport(1400, 800);
    const sam = GuestId.make("sam");
    const at = "2026-12-08T10:00:00.000Z";
    const onPromptBox = vi.fn(async () => true);
    const board = renderBoard(
      [
        {
          id: "theirs",
          text: "Research",
          x: 0,
          y: 0,
          kind: "thread",
          guestId: sam,
          thread: {
            turns: [
              { id: "t1", prompt: "Find three rivals", reply: "Here they are.", at, guestId: sam },
            ],
          },
        },
        { id: "mine", text: "Review", x: 600, y: 0, kind: "thread" },
      ],
      undefined,
      {
        guests: [{ id: sam, name: "Sam", joinedAt: at }],
        onPromptBox,
        renderConversation: (boxId) => (boxId === "mine" ? <p>The Review conversation</p> : null),
        containerSize: { width: 1400, height: 800 },
      },
    );
    await using screen = await board.screen;
    const agents = screen.getByRole("navigation", { name: "Agents on this board" });
    await expect.element(agents.getByRole("heading", { name: "Sam" })).toBeInTheDocument();
    const rows = [...agents.element().querySelectorAll("[data-code-agent]")];
    expect(rows.map((row) => row.getAttribute("data-code-agent")).at(-1)).toBe("theirs");
    expect(rows.map((row) => row.getAttribute("data-code-agent"))).toContain("mine");

    await userEvent.click(agents.getByRole("button", { name: /Review/ }));
    await expect.element(screen.getByText("The Review conversation")).toBeInTheDocument();

    // A run that starts while Code is open shows on its row at once.
    const research = agents.getByRole("button", { name: /Research/ });
    await expect.element(research.getByText("Done")).toBeInTheDocument();
    await act(() =>
      board.live.setBoxes([{ boxId: "theirs", guestId: sam, phase: "thinking", startedAt: at }]),
    );
    await expect.element(research.getByText("Working")).toBeInTheDocument();

    await userEvent.click(agents.getByRole("button", { name: /Research/ }));
    const theirs = screen.getByRole("region", { name: "Research" });
    await expect.element(theirs.getByText("Find three rivals")).toBeInTheDocument();
    await expect.element(theirs.getByText(/Only Sam can send it work/)).toBeInTheDocument();
    // Nothing to write in and nothing to send: only its own person prompts it.
    expect(
      theirs.element().querySelector('textarea, input, [contenteditable="true"], [role="textbox"]'),
    ).toBeNull();
    expect(onPromptBox).not.toHaveBeenCalled();

    await userEvent.click(theirs.getByRole("button", { name: "Go to it on the board" }));
    await expect
      .element(
        screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Board" }),
      )
      .toHaveAttribute("aria-checked", "true");
  });

  it("shows the artifact an agent is connected to beside it in Chats, and another when picked", async () => {
    using _page = visit(`${window.location.pathname}?view=code`);
    await using _viewport = await boardSizedViewport(1400, 800);
    const sam = GuestId.make("sam");
    const at = "2026-12-08T10:00:00.000Z";
    const written = (id: string, text: string, x: number): RoomBoardNote => ({
      id,
      text,
      x,
      y: 400,
      kind: "artifact",
      artifact: { body: `The ${text} words`, turnId: "t", updatedAt: at },
    });
    const board = renderBoard(
      [
        { id: "mine", text: "Review", x: 0, y: 0, kind: "thread" },
        { id: "theirs", text: "Research", x: 600, y: 0, kind: "thread", guestId: sam },
        { id: "alone", text: "Idle", x: 1200, y: 0, kind: "thread" },
        written("web", "Web Landing", 0),
        written("mobile", "Mobile Landing", 600),
      ],
      undefined,
      {
        guests: [{ id: sam, name: "Sam", joinedAt: at }],
        onPromptBox: vi.fn(async () => true),
        renderConversation: () => <p>A conversation</p>,
        // Wide enough that the pane names its artifacts side by side.
        containerSize: { width: 1400, height: 800 },
        edges: [
          { id: "e1", from: "note:mine", to: "note:web" },
          { id: "e2", from: "note:mine", to: "note:mobile" },
          { id: "e3", from: "note:theirs", to: "note:mobile" },
        ],
      },
    );
    await using screen = await board.screen;
    const agents = screen.getByRole("navigation", { name: "Agents on this board" });
    await userEvent.click(agents.getByRole("button", { name: /Review/ }));
    const pane = screen.getByRole("complementary", { name: "Page" });
    // The one its replies rewrite, as its card shows it, and said in words.
    await expect.element(pane.getByText("The Web Landing words")).toBeInTheDocument();
    await expect.element(pane.getByText('Replies rewrite "Web Landing"')).toBeInTheDocument();
    // No board pans under it here: it is in use at once, under no cover.
    expect(pane.element().querySelector("[data-board-embed-cover]")).toBeNull();

    await userEvent.click(pane.getByRole("button", { name: "Mobile Landing" }));
    await expect.element(pane.getByText("The Mobile Landing words")).toBeInTheDocument();
    await expect.element(pane.getByText('Replies rewrite "Mobile Landing"')).toBeInTheDocument();
    expect(pane.element().textContent).not.toContain("The Web Landing words");

    // Someone else's agent: its artifact to look at, and nothing said or set about its replies.
    await userEvent.click(agents.getByRole("button", { name: /Research/ }));
    await expect.element(pane.getByText("The Mobile Landing words")).toBeInTheDocument();
    expect(pane.element().querySelector("[data-code-artifact-line]")).toBeNull();
    expect(pane.element().querySelector("[data-artifact-toolbar]")).toBeNull();

    // An agent connected to none has no pane.
    await userEvent.click(agents.getByRole("button", { name: /Idle/ }));
    await expect.element(pane).not.toBeInTheDocument();
    expect(board.onChange).not.toHaveBeenCalled();
  });

  it("shows a deck an agent is connected to as one artifact in Chats, all its slides in a column", async () => {
    using _page = visit(`${window.location.pathname}?view=code`);
    await using _viewport = await boardSizedViewport(1400, 800);
    const sam = GuestId.make("sam");
    const at = "2026-12-08T10:00:00.000Z";
    const slide = (id: string, title: string, index: number, script = ""): RoomBoardNote => ({
      id,
      text: "",
      x: 32 + index * (BOARD_SLIDE_CARD_SIZE.w + 24),
      y: 500,
      kind: "artifact",
      size: BOARD_SLIDE_CARD_SIZE,
      artifact: {
        body: newBoardSlide(title).replace("</body>", `${script}</body>`),
        turnId: "t",
        updatedAt: at,
      },
    });
    // The slide clicks its own heading once it is told it is marked up, as a person would.
    const clicksItsHeading = `<script>let clicked = false; addEventListener("message", (event) => { if (clicked || !event.data || event.data.type !== "mode" || !event.data.on) return; clicked = true; setTimeout(() => document.querySelector("h1").click()); });</script>`;
    const board = renderBoard(
      [
        { id: "mine", text: "Review", x: 0, y: 0, kind: "thread" },
        { id: "theirs", text: "Research", x: 600, y: 0, kind: "thread", guestId: sam },
        {
          id: "deck",
          text: "Pitch",
          x: 0,
          y: 440,
          section: true,
          size: { w: 4 * (BOARD_SLIDE_CARD_SIZE.w + 24) + 64, h: BOARD_SLIDE_CARD_SIZE.h + 120 },
        },
        slide("a", "Launch", 0),
        slide("b", "Plan", 1, clicksItsHeading),
        slide("c", "Costs", 2),
        slide("d", "Thanks", 3),
      ],
      undefined,
      {
        guests: [{ id: sam, name: "Sam", joinedAt: at }],
        onPromptBox: vi.fn(async () => true),
        renderConversation: () => <p>A conversation</p>,
        containerSize: { width: 1400, height: 800 },
        edges: [
          { id: "e1", from: "note:mine", to: "note:c" },
          { id: "e2", from: "note:mine", to: "note:b" },
          { id: "e3", from: "note:deck", to: "note:theirs" },
        ],
      },
    );
    await using screen = await board.screen;
    const agents = screen.getByRole("navigation", { name: "Agents on this board" });
    await userEvent.click(agents.getByRole("button", { name: /Review/ }));
    const pane = screen.getByRole("complementary", { name: "Page" });
    const slides = () =>
      [...pane.element().querySelectorAll("[data-code-slide]")].map((row) =>
        row.getAttribute("data-code-slide"),
      );
    const ringed = () =>
      [...pane.element().querySelectorAll("[data-code-slide-marked]")].map((row) =>
        row.getAttribute("data-code-slide"),
      );
    // Two slides of one deck are the deck, named once, with every slide of it in order.
    await expect.element(pane.getByRole("heading", { name: "Pitch" })).toBeInTheDocument();
    expect(pane.element().querySelector('[aria-label="Page shown"]')).toBeNull();
    await expect
      .element(pane.getByRole("navigation", { name: "Go to a slide" }).getByRole("button").nth(3))
      .toHaveAccessibleName("Slide 4");
    expect(slides()).toEqual(["a", "b", "c", "d"]);
    expect(ringed()).toEqual(["b", "c"]);
    await expect.element(pane.getByText('Replies rewrite slide 3 of "Pitch"')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(pane.element().querySelectorAll("iframe[title^='Slide']").length).toBeGreaterThan(1),
    );

    // A slide's own Edit, in sight without pointing at the slide, opens the slide editor on it.
    const editFourth = pane.getByRole("button", { name: "Edit slide 4" });
    await expect.element(editFourth).toBeVisible();
    await userEvent.click(editFourth);
    await vi.waitFor(() => expect(document.querySelector("[data-slide-editor]")).not.toBeNull());
    await userEvent.click(page.getByRole("button", { name: "Back to board" }));
    await vi.waitFor(() => expect(document.querySelector("[data-slide-editor]")).toBeNull());

    // Mark up on a slide: one slide at a time, each mark a note joined to that slide.
    const markUp = pane.getByRole("button", { name: "Mark up" });
    await userEvent.click(markUp.nth(0));
    await userEvent.click(markUp.nth(0));
    const done = pane.getByRole("button", { name: "Done marking" });
    await expect.element(done).toHaveAttribute("aria-pressed", "true");
    expect(done.elements()).toHaveLength(1);
    expect(done.element().closest("[data-code-slide]")?.getAttribute("data-code-slide")).toBe("b");
    const field = pane.getByLabelText("What should change here?");
    await userEvent.type(field, "Bigger{Enter}");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "edge.put", to: "note:b" }),
      ),
    );
    expect(board.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ type: "note.put", text: expect.stringContaining("Bigger") }),
    );
    await userEvent.click(done);
    await expect.element(done).not.toBeInTheDocument();
    const marked = board.onChange.mock.calls.length;

    // Someone else's agent, connected to the whole deck: to look at, with nothing to change.
    await userEvent.click(agents.getByRole("button", { name: /Research/ }));
    await vi.waitFor(() => expect(slides()).toEqual(["a", "b", "c", "d"]));
    expect(ringed()).toEqual([]);
    expect(pane.element().querySelector("[data-code-slide-edit]")).toBeNull();
    expect(pane.element().querySelector("[data-artifact-mark]")).toBeNull();
    expect(pane.element().querySelector("[data-code-artifact-line]")).toBeNull();
    await expect.element(pane.getByRole("button", { name: "Present" })).toBeInTheDocument();
    expect(board.onChange).toHaveBeenCalledTimes(marked);
  });

  it("opens a page in Chats on a double-click, waiting in the prompt of the agent that rewrites it", async () => {
    // Opening Chats puts it in the address: put back after.
    using _page = visit(window.location.pathname);
    await using _viewport = await boardSizedViewport(1400, 800);
    const at = "2026-12-08T10:00:00.000Z";
    const written = (id: string, text: string, x: number): RoomBoardNote => ({
      id,
      text,
      x,
      y: 400,
      kind: "artifact",
      artifact: { body: `The ${text} words`, turnId: "t", updatedAt: at },
    });
    const onPromptBox = vi.fn(async () => true);
    const board = renderBoard(
      [
        { id: "mine", text: "Review", x: 0, y: 0, kind: "thread" },
        // Used last, so a page no agent works on opens beside it.
        {
          id: "recent",
          text: "Idle",
          x: 600,
          y: 0,
          kind: "thread",
          thread: { turns: [{ id: "t2", prompt: "Hello", reply: "Hi", at }] },
        },
        written("web", "Web Landing", 0),
        written("mobile", "Mobile Landing", 600),
      ],
      undefined,
      {
        onPromptBox,
        renderConversation: (boxId) => <p>{`The ${boxId} conversation`}</p>,
        boxThreadKey: (boxId) => `thread-${boxId}`,
        containerSize: { width: 1400, height: 800 },
        edges: [{ id: "e1", from: "note:mine", to: "note:web" }],
      },
    );
    await using screen = await board.screen;
    const views = screen.getByRole("radiogroup", { name: "View" });
    const cardOf = (id: string) => {
      const card = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (card === null) throw new Error(`The board did not draw ${id}`);
      return card;
    };
    await userEvent.dblClick(cardOf("web"));
    await expect
      .element(views.getByRole("radio", { name: "Chats" }))
      .toHaveAttribute("aria-checked", "true");
    await expect.element(screen.getByText("The mine conversation")).toBeInTheDocument();
    const pane = screen.getByRole("complementary", { name: "Page" });
    await expect.element(pane.getByText("The Web Landing words")).toBeInTheDocument();
    const waiting = readRoomBoardCardDraft("thread-mine");
    expect(waiting).toMatchObject({ title: "Web Landing", slide: false, focus: true });
    // Nothing goes until they press Send, and then as the board's Ask on that page does.
    expect(onPromptBox).not.toHaveBeenCalled();
    expect(board.onChange).not.toHaveBeenCalled();
    await act(async () => {
      expect(await waiting?.send("Make it shorter")).toBe(true);
    });
    expect(onPromptBox).toHaveBeenCalledWith(
      "mine",
      expect.objectContaining({ text: "Make it shorter", cards: [], artifactId: "web" }),
    );

    // A page no agent works on: beside the agent used last, its line drawn only once it goes.
    await userEvent.click(views.getByRole("radio", { name: "Board" }));
    await userEvent.dblClick(cardOf("mobile"));
    await expect.element(screen.getByText("The recent conversation")).toBeInTheDocument();
    await expect.element(pane.getByText("The Mobile Landing words")).toBeInTheDocument();
    expect(readRoomBoardCardDraft("thread-mine")).toBeUndefined();
    const next = readRoomBoardCardDraft("thread-recent");
    expect(next).toMatchObject({ title: "Mobile Landing", slide: false });
    expect(board.onChange).not.toHaveBeenCalled();
    await act(async () => {
      expect(await next?.send("Write it")).toBe(true);
    });
    expect(onPromptBox).toHaveBeenLastCalledWith(
      "recent",
      expect.objectContaining({ text: "Write it", cards: [], artifactId: "mobile" }),
    );
    expect(board.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ type: "edge.put", from: "note:recent", to: "note:mobile" }),
    );
  });

  it("opens a slide in Chats as its deck from its double-click or its menu, not the slide editor", async () => {
    // Opening Chats puts it in the address: put back after.
    using _page = visit(window.location.pathname);
    await using _viewport = await boardSizedViewport(1400, 800);
    const at = "2026-12-08T10:00:00.000Z";
    const slide = (id: string, title: string, index: number): RoomBoardNote => ({
      id,
      text: "",
      x: 32 + index * (BOARD_SLIDE_CARD_SIZE.w + 24),
      y: 500,
      kind: "artifact",
      size: BOARD_SLIDE_CARD_SIZE,
      artifact: { body: newBoardSlide(title), turnId: "t", updatedAt: at },
    });
    const onPromptBox = vi.fn(async () => true);
    const board = renderBoard(
      [
        { id: "mine", text: "Review", x: 0, y: 0, kind: "thread" },
        {
          id: "deck",
          text: "Pitch",
          x: 0,
          y: 440,
          section: true,
          size: { w: 3 * (BOARD_SLIDE_CARD_SIZE.w + 24) + 64, h: BOARD_SLIDE_CARD_SIZE.h + 120 },
        },
        slide("a", "Launch", 0),
        slide("b", "Plan", 1),
        slide("c", "Costs", 2),
      ],
      undefined,
      {
        onPromptBox,
        renderConversation: () => <p>A conversation</p>,
        boxThreadKey: (boxId) => `thread-${boxId}`,
        containerSize: { width: 1400, height: 800 },
        edges: [{ id: "e1", from: "note:mine", to: "note:a" }],
      },
    );
    await using screen = await board.screen;
    const third = screen.getByRole("group", { name: "Slide 3", exact: true });
    await userEvent.dblClick(third);
    const pane = screen.getByRole("complementary", { name: "Page" });
    await expect.element(pane.getByRole("heading", { name: "Pitch" })).toBeInTheDocument();
    expect(
      [...pane.element().querySelectorAll("[data-code-slide]")].map((row) =>
        row.getAttribute("data-code-slide"),
      ),
    ).toEqual(["a", "b", "c"]);
    expect(document.querySelector("[data-slide-editor]")).toBeNull();
    expect(readRoomBoardCardDraft("thread-mine")).toMatchObject({ slide: true });
    await act(async () => {
      expect(await readRoomBoardCardDraft("thread-mine")?.send("Cut the costs")).toBe(true);
    });
    expect(onPromptBox).toHaveBeenCalledWith(
      "mine",
      expect.objectContaining({ text: "Cut the costs", artifactId: "c" }),
    );

    // Its menu opens it the same way, and still offers the slide editor.
    const views = screen.getByRole("radiogroup", { name: "View" });
    await userEvent.click(views.getByRole("radio", { name: "Board" }));
    await userEvent.click(screen.getByRole("group", { name: "Slide 2", exact: true }), {
      button: "right",
    });
    await expect.element(page.getByRole("menuitem", { name: "Edit slide" })).toBeInTheDocument();
    await userEvent.click(page.getByRole("menuitem", { name: "Open in Chats" }));
    await expect
      .element(views.getByRole("radio", { name: "Chats" }))
      .toHaveAttribute("aria-checked", "true");
    await expect.element(pane.getByRole("heading", { name: "Pitch" })).toBeInTheDocument();
  });

  it("brings this person's agent first when they have none on the board, and opens nothing", async () => {
    // Opening Chats puts it in the address: put back after.
    using _page = visit(window.location.pathname);
    await using _viewport = await boardSizedViewport(1400, 800);
    const bringAgent = vi.fn();
    const board = renderBoard(
      [
        {
          id: "web",
          text: "Web Landing",
          x: 0,
          y: 400,
          kind: "artifact",
          artifact: { body: "The words", turnId: "t", updatedAt: "2026-12-08T10:00:00.000Z" },
        },
      ],
      undefined,
      { onPromptBox: vi.fn(async () => true), bringAgent, boxThreadKey: (boxId) => boxId },
    );
    await using screen = await board.screen;
    const card = screen.container.querySelector('[data-board-item="note:web"]');
    if (card === null) throw new Error("The board did not draw the page");
    await userEvent.dblClick(card);
    expect(bringAgent).toHaveBeenCalledTimes(1);
    await expect
      .element(
        screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Board" }),
      )
      .toHaveAttribute("aria-checked", "true");
  });
});

describe("RoomBoard sections", () => {
  it("places the default section clear of a note under the click", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "a", text: "First", x: 600, y: 500 }]);
    await using screen = await board.screen;
    const note = screen.container.querySelector('[data-board-item="note:a"]');
    if (note === null) throw new Error("The board did not draw the note");
    const at = middleOf(note);
    await userEvent.click(screen.getByRole("button", { name: "Section", exact: true }));
    await commands.mouse([
      { type: "down", ...at },
      { type: "up", ...at },
    ]);
    await vi.waitFor(() => expect(board.onChange).toHaveBeenCalledTimes(1));
    expect(board.onChange.mock.calls[0]?.[0]).toMatchObject({
      type: "note.put",
      section: true,
      size: { w: 640, h: 420 },
    });
    const section = screen.getByRole("group", { name: "Section", exact: true }).element();
    const placed = section.getBoundingClientRect();
    const occupied = note.getBoundingClientRect();
    expect(
      placed.left < occupied.right &&
        placed.right > occupied.left &&
        placed.top < occupied.bottom &&
        placed.bottom > occupied.top,
    ).toBe(false);
  });

  it("draws a section at the size of a drag from bottom right to top left", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([]);
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board" }).element();
    const bounds = surface.getBoundingClientRect();
    const from = { x: bounds.left + 640, y: bounds.top + 470 };
    const to = { x: bounds.left + 260, y: bounds.top + 210 };
    await userEvent.click(screen.getByRole("button", { name: "Section", exact: true }));
    await commands.mouse([
      { type: "down", ...from },
      { type: "move", ...to },
    ]);
    const layer = screen.container.querySelector('[data-board-place="section"]');
    try {
      expect(layer?.firstElementChild?.getBoundingClientRect()).toMatchObject({
        width: 380,
        height: 260,
      });
      expect(board.onChange).not.toHaveBeenCalled();
    } finally {
      await commands.mouse([{ type: "up", ...to }]);
    }
    await vi.waitFor(() => expect(board.onChange).toHaveBeenCalledTimes(1));
    expect(board.onChange.mock.calls[0]?.[0]).toMatchObject({
      type: "note.put",
      section: true,
      size: { w: 380, h: 260 },
    });
    await expect.element(screen.getByRole("textbox", { name: "Section title" })).toHaveFocus();
  });

  it("carries the cards over a section when its title bar is dragged, and no others", async () => {
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 0, y: 0, section: true, size: { w: 500, h: 400 } },
      { id: "inside", text: "In", x: 60, y: 100 },
      { id: "outside", text: "Out", x: 700, y: 100 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const bar = screen.container.querySelector('[data-board-item="note:frame"] > div');
    if (bar === null) throw new Error("The board did not draw the section");
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.dragAndDrop(bar, surface, {
      sourcePosition: { x: 400, y: 10 },
      targetPosition: { x: 600, y: 500 },
    });
    await vi.waitFor(() => {
      const moved = onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.put" ? [change.noteId] : [],
      );
      expect(moved.toSorted()).toEqual(["frame", "inside"]);
    });
  });

  it("keeps a locked section where it is, out of Select all, until it is unlocked", async () => {
    const board = renderBoard([
      {
        id: "frame",
        text: "Plan",
        x: 0,
        y: 0,
        section: true,
        size: { w: 500, h: 400 },
        locked: true,
      },
      { id: "inside", text: "In", x: 60, y: 100 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const bar = screen.container.querySelector('[data-board-item="note:frame"] > div');
    if (bar === null) throw new Error("The board did not draw the section");
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.dragAndDrop(bar, surface, {
      sourcePosition: { x: 400, y: 10 },
      targetPosition: { x: 600, y: 500 },
    });
    await userEvent.click(surface, { position: { x: 700, y: 20 } });
    await userEvent.keyboard("{Control>}a{/Control}{Delete}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: "inside" }),
    );
    const touched = onChange.mock.calls.filter(
      ([change]) => "noteId" in change && change.noteId === "frame",
    );
    expect(touched).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Unlock Section: Plan" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "frame", locked: false }),
      ),
    );
  });

  it("moves by its edge and, once selected, by its inside, which draws the selection box until then", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 0, y: 0, section: true, size: { w: 500, h: 400 } },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const section = screen.container.querySelector('[data-board-item="note:frame"]');
    if (section === null) throw new Error("The board did not draw the section");
    const drag = async (from: { x: number; y: number }) => {
      await commands.mouse([
        { type: "down", ...from },
        { type: "move", x: from.x + 40, y: from.y + 30 },
        { type: "up", x: from.x + 40, y: from.y + 30 },
      ]);
    };
    const moves = () => onChange.mock.calls.filter(([change]) => change.type === "note.put").length;
    const inside = () => {
      const rect = section.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height * 0.75 };
    };
    // Not selected: the inside is the board's, so the drag draws the selection box there and the
    // section neither moves nor pans with it.
    const before = section.getBoundingClientRect().left;
    await drag(inside());
    expect(section.getBoundingClientRect().left).toBeCloseTo(before, 0);
    expect(moves()).toBe(0);

    const rect = section.getBoundingClientRect();
    // Off its middle, where the dot a line is drawn from shows.
    await drag({ x: rect.left + 1, y: rect.top + rect.height / 4 });
    await vi.waitFor(() => expect(moves()).toBe(1));
    // The drag selected it: now its inside moves it too.
    await drag(inside());
    await vi.waitFor(() => expect(moves()).toBe(2));
  });

  it("asks whether a deleted section's cards go with it, and keeps them unless told", async () => {
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 0, y: 0, section: true, size: { w: 500, h: 400 } },
      { id: "inside", text: "In", x: 60, y: 100 },
      { id: "empty", text: "Later", x: 0, y: 600, section: true, size: { w: 300, h: 200 } },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const removed = () =>
      onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.remove" ? [change.noteId] : [],
      );
    const remove = (id: string) => {
      const button = screen.container.querySelector<HTMLElement>(
        `[data-board-item="note:${id}"] button[aria-label^="Delete Section"]`,
      );
      if (button === null) throw new Error(`Section ${id} has no delete button`);
      button.click();
    };
    // An empty section goes with no question.
    remove("empty");
    await vi.waitFor(() => expect(removed()).toEqual(["empty"]));

    remove("frame");
    await expect
      .element(page.getByRole("button", { name: "Delete section and 1 card" }))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Delete section only" }));
    await vi.waitFor(() => expect(removed()).toEqual(["empty", "frame"]));
  });

  it("takes Ctrl+Z as soon as the delete-section dialog closes", async () => {
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 0, y: 0, section: true, size: { w: 500, h: 400 } },
      { id: "inside", text: "In", x: 60, y: 100 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const remove = screen.container.querySelector<HTMLElement>(
      '[data-board-item="note:frame"] button[aria-label^="Delete Section"]',
    );
    if (remove === null) throw new Error("Section frame has no delete button");
    remove.click();
    await userEvent.click(page.getByRole("button", { name: "Delete section only" }));
    await vi.waitFor(() =>
      expect(
        onChange.mock.calls.some(
          ([change]) => change.type === "note.remove" && change.noteId === "frame",
        ),
      ).toBe(true),
    );
    onChange.mockClear();
    await vi.waitFor(() => expect(document.querySelector("[role=alertdialog]")).toBeNull());
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(
        onChange.mock.calls.some(
          ([change]) => change.type === "note.put" && change.noteId === "frame",
        ),
      ).toBe(true),
    );
  });

  it("puts a title back on Escape, sending nothing, and saves it on Enter", async () => {
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 0, y: 500, section: true, size: { w: 500, h: 300 } },
      { id: "box", text: "Review", x: 600, y: 500, kind: "thread" },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    for (const name of ["Section title", "Agent box name"]) {
      const field = screen.getByRole("textbox", { name, exact: true });
      // A section's title is a field of its own; a card's title, like its text, takes a double-click.
      if (name === "Section title") await userEvent.click(field);
      else await userEvent.dblClick(field);
      await expect.element(field).toHaveFocus();
      await userEvent.keyboard(" draft{Escape}");
      await expect.element(field).not.toHaveFocus();
      await expect.element(field).toHaveValue(name === "Section title" ? "Plan" : "Review");
    }
    expect(onChange).not.toHaveBeenCalled();

    const title = screen.getByRole("textbox", { name: "Section title", exact: true });
    await userEvent.click(title);
    await userEvent.keyboard("{Control>}a{/Control}Plan B{Enter}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "frame", text: "Plan B" }),
      ),
    );
  });

  it("puts a new section's title in typing when cards are grouped, and saves its name on Enter", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 100, y: 100 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    const header = screen.container.querySelector('[data-board-item="note:a"] > div');
    if (header === null) throw new Error("The board did not draw the note");
    await userEvent.click(header);
    await userEvent.click(screen.getByRole("button", { name: "Group in a section" }));
    await vi.waitFor(() =>
      expect(
        onChange.mock.calls.some(
          ([change]) => change.type === "note.put" && change.section === true,
        ),
      ).toBe(true),
    );

    const title = screen.getByRole("textbox", { name: "Section title", exact: true });
    await expect.element(title).toHaveFocus();
    await userEvent.keyboard("Launch prep{Enter}");
    await vi.waitFor(() =>
      expect(
        onChange.mock.calls.some(
          ([change]) => change.type === "note.put" && change.text === "Launch prep",
        ),
      ).toBe(true),
    );
    await expect.element(title).toHaveValue("Launch prep");
  });

  it("opens a thread box's conversation on a double-click, but types in its title there", async () => {
    const onOpenConversation = vi.fn();
    const board = renderBoard(
      [{ id: "box", text: "Review", x: 0, y: 0, kind: "thread" }],
      undefined,
      {
        onOpenConversation,
      },
    );
    await using screen = await board.screen;
    const title = screen.getByRole("textbox", { name: "Agent box name", exact: true });
    await userEvent.dblClick(title);
    await expect.element(title).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onOpenConversation).not.toHaveBeenCalled();

    const box = screen.container.querySelector<HTMLElement>('[data-board-item="note:box"]');
    if (box === null) throw new Error("The board did not draw the box");
    await userEvent.dblClick(box, { position: { x: box.offsetWidth / 2, y: 16 } });
    expect(onOpenConversation).toHaveBeenCalledWith("box");
  });

  it("grows a section from its own size when its corner is dragged", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 0, y: 0, section: true, size: { w: 640, h: 420 } },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const section = screen.container.querySelector('[data-board-item="note:frame"]');
    if (section === null) throw new Error("The board did not draw the section");
    const zoom = section.getBoundingClientRect().width / 640;
    const corner = middleOf(
      section.querySelectorAll("div[data-board-grip]:not([data-board-frame-edge])")[1]!,
    );
    // Ctrl held: the edges go where the pointer puts them, not to the thread card's.
    await commands.mouse([
      { type: "down", ...corner },
      { type: "keydown", key: "Control" },
      { type: "move", x: corner.x + 100, y: corner.y + 60 },
      { type: "up", x: corner.x + 100, y: corner.y + 60 },
      { type: "keyup", key: "Control" },
    ]);
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "frame" }),
      ),
    );
    const put = onChange.mock.lastCall?.[0];
    if (put?.type !== "note.put") throw new Error("The section's size was not sent");
    expect(put.size?.w).toBeCloseTo(640 + 100 / zoom, -1);
    expect(put.size?.h).toBeCloseTo(420 + 60 / zoom, -1);

    // Its top-left corner moves its origin and resizes it in one change, so one step to undo.
    const sent = onChange.mock.calls.length;
    const grip = section
      .querySelectorAll("div[data-board-grip]:not([data-board-frame-edge])")[2]!
      .getBoundingClientRect();
    // The part of the corner left of the title that sits above it.
    const topLeft = { x: grip.left + 2, y: grip.bottom - 2 };
    await commands.mouse([
      { type: "down", ...topLeft },
      { type: "keydown", key: "Control" },
      { type: "move", x: topLeft.x - 50, y: topLeft.y - 30 },
      { type: "up", x: topLeft.x - 50, y: topLeft.y - 30 },
      { type: "keyup", key: "Control" },
    ]);
    await vi.waitFor(() => expect(onChange.mock.calls.length).toBe(sent + 1));
    const moved = onChange.mock.lastCall?.[0];
    if (moved?.type !== "note.put") throw new Error("The section's resize was not sent");
    expect(moved.x).toBeCloseTo(-50 / zoom, -1);
    expect(moved.y).toBeCloseTo(-30 / zoom, -1);
    expect(moved.size?.w).toBeCloseTo((put.size?.w ?? 0) + 50 / zoom, -1);
    expect(moved.size?.h).toBeCloseTo((put.size?.h ?? 0) + 30 / zoom, -1);
  });
});

describe("RoomBoard selection", () => {
  it("duplicates the selection with Ctrl+D, right of the originals and level with them", async () => {
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 400 },
      { id: "b", text: "Second", x: 300, y: 400 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.click(surface, { position: { x: 900, y: 600 } });
    await userEvent.keyboard("{Shift>}");
    for (const id of ["a", "b"]) {
      const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (header === null) throw new Error(`The board did not draw note ${id}`);
      await userEvent.click(header);
    }
    await userEvent.keyboard("{/Shift}{Control>}d{/Control}");
    await vi.waitFor(() => {
      const added = onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.put" ? [change] : [],
      );
      expect(added.map((change) => change.text).toSorted()).toEqual(["First", "Second"]);
      for (const change of added) expect(["a", "b"]).not.toContain(change.noteId);
      // The copies keep their arrangement and land right of the group, level with its top.
      const card = (id: string) => {
        const element = screen.container.querySelector<HTMLElement>(
          `[data-board-item="note:${id}"]`,
        );
        if (element === null) throw new Error(`The board did not draw note ${id}`);
        return element;
      };
      const a = card("a");
      const b = card("b");
      const right = Math.max(a.offsetLeft + a.offsetWidth, b.offsetLeft + b.offsetWidth);
      expect(added.map(({ x, y }) => ({ x, y })).toSorted((p, q) => p.x - q.x)).toEqual([
        { x: right + 24, y: a.offsetTop },
        { x: right + 24 + (b.offsetLeft - a.offsetLeft), y: b.offsetTop },
      ]);
    });
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");
  });

  it("votes for every selected note from the selection bar", async () => {
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 400 },
      { id: "b", text: "Second", x: 300, y: 400 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.keyboard("{Shift>}");
    for (const id of ["a", "b"]) {
      const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (header === null) throw new Error(`The board did not draw note ${id}`);
      await userEvent.click(header);
    }
    await userEvent.keyboard("{/Shift}");
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");
    const bar = screen.container.querySelector<HTMLElement>("[data-selection-bar]");
    const vote = [...(bar?.querySelectorAll("button") ?? [])].find(
      (button) => button.textContent?.trim() === "+1",
    );
    if (vote === undefined) throw new Error("The selection bar has no +1 action");
    await userEvent.click(vote);
    await vi.waitFor(() => {
      const votes = onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.react" && change.emoji === "👍" ? [change.noteId] : [],
      );
      expect(votes.toSorted()).toEqual(["a", "b"]);
    });
  });

  it("keeps the selection bar off the title of the section the selected notes sit in", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "frame", text: "Goals", x: 0, y: 200, section: true, size: { w: 700, h: 260 } },
      { id: "a", text: "First", x: 24, y: 264 },
      { id: "b", text: "Second", x: 240, y: 264 },
    ]);
    await using screen = await board.screen;
    await userEvent.keyboard("{Shift>}");
    for (const id of ["a", "b"]) {
      const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (header === null) throw new Error(`The board did not draw note ${id}`);
      await userEvent.click(header);
    }
    await userEvent.keyboard("{/Shift}");
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");
    const bar = screen.container.querySelector<HTMLElement>("[data-selection-bar]")!;
    const title = screen.getByRole("textbox", { name: "Section title" }).element();
    await vi.waitFor(() => {
      const drawn = bar.getBoundingClientRect();
      const named = title.getBoundingClientRect();
      const overlaps =
        drawn.left < named.right &&
        drawn.right > named.left &&
        drawn.top < named.bottom &&
        drawn.bottom > named.top;
      expect(overlaps).toBe(false);
    });
  });

  it("colours every selected note at once from the selection bar", async () => {
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "b", text: "Second", x: 300, y: 0, color: "blue" },
      { id: "t", text: "Task", x: 600, y: 0, kind: "task" },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 900, y: 600 },
    });
    await userEvent.keyboard("{Shift>}");
    for (const id of ["a", "b", "t"]) {
      const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (header === null) throw new Error(`The board did not draw note ${id}`);
      await userEvent.click(header);
    }
    await userEvent.keyboard("{/Shift}");
    const picker = screen.container.querySelector<HTMLElement>(
      '[data-board-overlay] button[aria-label^="Colour"]',
    );
    if (picker === null) throw new Error("The selection bar has no colour control");
    await userEvent.click(picker);
    await userEvent.click(page.getByRole("menuitemradio", { name: "Green" }));
    await vi.waitFor(() => {
      const coloured = onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.put" && change.color === "green" ? [change.noteId] : [],
      );
      expect(coloured.toSorted()).toEqual(["a", "b"]);
    });
  });

  it("tidies the selection in one cloud change and groups it in a section without moving it", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 600, y: 500 },
        { id: "b", text: "Second", x: 900, y: 520 },
        { id: "c", text: "Third", x: 620, y: 700 },
      ],
      undefined,
      { cloud: { agents: true } },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.keyboard("{Shift>}");
    for (const id of ["a", "b", "c"]) {
      const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (header === null) throw new Error(`The board did not draw note ${id}`);
      await userEvent.click(header);
    }
    await userEvent.keyboard("{/Shift}");
    await userEvent.click(screen.getByRole("button", { name: "Tidy" }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const tidy = onChange.mock.calls[0]?.[0];
    if (tidy?.type !== "notes.move") throw new Error("Tidy did not batch its moves");
    expect(tidy.moves).toHaveLength(3);
    expect(Math.min(...tidy.moves.map((change) => change.x))).toBe(600);
    expect(Math.min(...tidy.moves.map((change) => change.y))).toBe(500);

    // Past the first three actions, the rest wait in the bar's menu.
    await userEvent.click(screen.getByRole("button", { name: "More for the selection" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Group in a section" }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange.mock.calls[1]?.[0]).toMatchObject({
      type: "note.put",
      section: true,
      x: 568,
      y: 428,
    });
  });

  it("makes the selected notes tasks on a cloud board, and undoes it in one step", async () => {
    const notes: ReadonlyArray<RoomBoardNote> = [
      { id: "a", text: "First", x: 0, y: 0, color: "pink" },
      { id: "b", text: "Second", x: 300, y: 0 },
      { id: "s", text: "", x: 600, y: 0, shape: "ellipse" },
    ];
    const select = async (container: HTMLElement) => {
      await userEvent.keyboard("{Shift>}");
      for (const id of ["a", "b", "s"]) {
        const header = container.querySelector(`[data-board-item="note:${id}"] > div`);
        if (header === null) throw new Error(`The board did not draw note ${id}`);
        await userEvent.click(header);
      }
      await userEvent.keyboard("{/Shift}");
    };
    {
      // A computer's older Tinkjam Sync would keep them notes, so it is not offered there.
      const board = renderBoard(notes);
      await using screen = await board.screen;
      await select(screen.container);
      await expect.element(screen.getByRole("status")).toHaveTextContent("3 selected");
      await expect
        .element(screen.getByRole("button", { name: "Make tasks" }))
        .not.toBeInTheDocument();
    }
    const board = renderBoard(notes, undefined, { cloud: { agents: true } });
    const { onChange } = board;
    await using screen = await board.screen;
    await select(screen.container);
    await userEvent.click(screen.getByRole("button", { name: "Make tasks" }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange.mock.calls.map(([change]) => change)).toEqual([
      expect.objectContaining({ noteId: "a", text: "First", kind: "task", changesKind: true }),
      expect.objectContaining({ noteId: "b", text: "Second", kind: "task", changesKind: true }),
    ]);
    // Only plain notes become tasks; once they are, there is nothing left to make one.
    await expect
      .element(screen.getByRole("button", { name: "Make tasks" }))
      .not.toBeInTheDocument();

    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(4));
    const undone = onChange.mock.calls.slice(2).map(([change]) => change);
    expect(undone).toEqual([
      expect.objectContaining({ noteId: "b", changesKind: true }),
      expect.objectContaining({ noteId: "a", changesKind: true, color: "pink" }),
    ]);
    expect(undone.every((change) => change.type === "note.put" && change.kind === undefined)).toBe(
      true,
    );
  });

  it("leaves the cards and neighbours in place when Tidy cannot fit inside a locked section", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      {
        id: "frame",
        text: "Plan",
        x: 0,
        y: 0,
        section: true,
        size: { w: 330, h: 300 },
        locked: true,
      },
      { id: "a", text: "First", x: 20, y: 65 },
      { id: "b", text: "Second", x: 65, y: 110 },
      { id: "below", text: "Outside", x: 30, y: 305 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    using add = vi.spyOn(toastManager, "add");
    const header = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    await userEvent.click(header("a"));
    await userEvent.click(header("b"), { modifiers: ["Shift"] });
    await userEvent.click(screen.getByRole("button", { name: "Tidy" }));
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "This section is locked",
        description: "Unlock it to make room.",
      }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(["cloud", "computer"] as const)(
    "lines the selection up from its menu or a key, each as one step to undo on a %s board",
    async (host) => {
      await using _viewport = await boardSizedViewport();
      const board = renderBoard(
        [
          { id: "a", text: "First", x: 600, y: 500 },
          { id: "b", text: "Second", x: 900, y: 520 },
          { id: "c", text: "Third", x: 620, y: 700 },
        ],
        undefined,
        host === "cloud" ? { cloud: { agents: true } } : {},
      );
      const { onChange } = board;
      await using screen = await board.screen;
      await userEvent.keyboard("{Shift>}");
      for (const id of ["a", "b", "c"]) {
        const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
        if (header === null) throw new Error(`The board did not draw note ${id}`);
        await userEvent.click(header);
      }
      await userEvent.keyboard("{/Shift}");
      const moved = () =>
        onChange.mock.calls.flatMap(([change]) =>
          change.type === "notes.move"
            ? change.moves.map(({ noteId, x, y }) => ({ id: noteId, x, y }))
            : change.type === "note.put"
              ? [{ id: change.noteId, x: change.x, y: change.y }]
              : [],
        );
      await userEvent.click(screen.getByRole("button", { name: "Align", exact: true }));
      await userEvent.click(page.getByRole("menuitem", { name: "Align left" }));
      await vi.waitFor(() => expect(moved()).toHaveLength(2));
      expect(moved().toSorted((one, two) => one.id.localeCompare(two.id))).toEqual([
        { id: "b", x: 600, y: 520 },
        { id: "c", x: 600, y: 700 },
      ]);

      await userEvent.keyboard("{Control>}z{/Control}");
      await vi.waitFor(() => expect(moved()).toHaveLength(4));
      expect(
        moved()
          .slice(2)
          .toSorted((one, two) => one.id.localeCompare(two.id)),
      ).toEqual([
        { id: "b", x: 900, y: 520 },
        { id: "c", x: 620, y: 700 },
      ]);

      // Alt+W lines them up along the top, as in FigJam.
      await userEvent.keyboard("{Alt>}w{/Alt}");
      await vi.waitFor(() => expect(moved()).toHaveLength(6));
      expect(
        moved()
          .slice(4)
          .toSorted((one, two) => one.id.localeCompare(two.id)),
      ).toEqual([
        { id: "b", x: 900, y: 500 },
        { id: "c", x: 620, y: 500 },
      ]);
      expect(onChange.mock.calls.map(([change]) => change.type)).toEqual(
        host === "cloud"
          ? Array.from({ length: 3 }, () => "notes.move")
          : Array.from({ length: 6 }, () => "note.put"),
      );
    },
  );

  it("selects with a drag box on the empty board, replacing the selection unless Shift is held", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "a", text: "First", x: 100, y: 100 },
      { id: "b", text: "Second", x: 400, y: 100 },
      { id: "c", text: "Third", x: 100, y: 420 },
    ]);
    await using screen = await board.screen;
    const item = (id: string) => {
      const element = screen.container.querySelector<HTMLElement>(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    const selected = (id: string) => item(id).hasAttribute("data-board-selected");
    const dragBox = async (ids: ReadonlyArray<string>, shift = false) => {
      const rects = ids.map((id) => item(id).getBoundingClientRect());
      const from = {
        x: Math.min(...rects.map((rect) => rect.left)) - 24,
        y: Math.min(...rects.map((rect) => rect.top)) - 24,
      };
      const to = {
        x: Math.max(...rects.map((rect) => rect.right)) + 24,
        y: Math.max(...rects.map((rect) => rect.bottom)) + 24,
      };
      await commands.mouse([
        { type: "down", ...from },
        ...(shift ? [{ type: "keydown" as const, key: "Shift" }] : []),
        { type: "move", ...to },
        { type: "up", ...to },
        ...(shift ? [{ type: "keyup" as const, key: "Shift" }] : []),
      ]);
    };

    await dragBox(["a", "b"]);
    await vi.waitFor(() => {
      expect(selected("a")).toBe(true);
      expect(selected("b")).toBe(true);
      expect(selected("c")).toBe(false);
    });

    await dragBox(["c"]);
    await vi.waitFor(() => {
      expect(selected("a")).toBe(false);
      expect(selected("b")).toBe(false);
      expect(selected("c")).toBe(true);
    });

    await dragBox(["a", "b"], true);
    await vi.waitFor(() => {
      expect(selected("a")).toBe(true);
      expect(selected("b")).toBe(true);
      expect(selected("c")).toBe(true);
    });
  });

  it("selects with one finger in Select, pans in Hand, and pinches in either tool", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "a", text: "First", x: 100, y: 100 },
      { id: "b", text: "Second", x: 400, y: 100 },
    ]);
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board" }).element();
    const item = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    const a = item("a");
    const b = item("b");
    const first = a.getBoundingClientRect();
    const last = b.getBoundingClientRect();
    const finger = (type: string, pointerId: number, clientX: number, clientY: number) =>
      surface.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: "touch",
          bubbles: true,
          isPrimary: pointerId === 2,
          buttons: type === "pointerup" ? 0 : 1,
          clientX,
          clientY,
        }),
      );
    const drag = () => {
      const from = { clientX: first.left - 20, clientY: first.top - 20 };
      const to = { clientX: last.right + 20, clientY: last.bottom + 20 };
      finger("pointerdown", 2, from.clientX, from.clientY);
      finger("pointermove", 2, to.clientX, to.clientY);
      finger("pointerup", 2, to.clientX, to.clientY);
    };
    const pinch = async () => {
      const width = a.getBoundingClientRect().width;
      const { left, top } = surface.getBoundingClientRect();
      finger("pointerdown", 2, left + 150, top + 150);
      finger("pointermove", 2, left + 80, top + 80);
      finger("pointerdown", 3, left + 250, top + 250);
      finger("pointermove", 3, left + 310, top + 310);
      finger("pointerup", 3, left + 310, top + 310);
      finger("pointerup", 2, left + 80, top + 80);
      await vi.waitFor(() => expect(a.getBoundingClientRect().width).toBeGreaterThan(width));
      expect(a.hasAttribute("data-board-selected")).toBe(true);
      expect(b.hasAttribute("data-board-selected")).toBe(true);
    };
    await userEvent.keyboard("v");
    drag();
    await vi.waitFor(() => {
      expect(a.hasAttribute("data-board-selected")).toBe(true);
      expect(b.hasAttribute("data-board-selected")).toBe(true);
    });
    expect(a.getBoundingClientRect().left).toBeCloseTo(first.left);

    await userEvent.keyboard("h");
    drag();
    await vi.waitFor(() => expect(a.getBoundingClientRect().left).toBeGreaterThan(first.left));
    await pinch();
    await userEvent.keyboard("v");
    await pinch();
  });

  it("selects with Shift-clicks without selecting the page's text, and drags the group", async () => {
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "b", text: "Second", x: 300, y: 0 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const header = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.click(surface, { position: { x: 900, y: 600 } });
    await userEvent.keyboard("{Shift>}");
    await userEvent.click(header("a"));
    await userEvent.click(header("b"));
    await userEvent.keyboard("{/Shift}");
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");
    expect(window.getSelection()?.toString()).toBe("");

    await userEvent.dragAndDrop(header("a"), surface, {
      sourcePosition: { x: 20, y: 6 },
      targetPosition: { x: 600, y: 500 },
    });
    await vi.waitFor(() => {
      const moved = onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.put" ? [change] : [],
      );
      expect(moved.map((change) => change.noteId).toSorted()).toEqual(["a", "b"]);
      for (const change of moved) expect(change.y).toBeGreaterThan(100);
    });
  });
});

describe("RoomBoard clicks", () => {
  const notes: ReadonlyArray<RoomBoardNote> = [
    { id: "a", text: "First", x: 0, y: 0 },
    { id: "b", text: "Second", x: 300, y: 0 },
    { id: "c", text: "Third", x: 0, y: 300 },
  ];
  const headerIn = (container: HTMLElement, id: string) => {
    const element = container.querySelector(`[data-board-item="note:${id}"] > div`);
    if (element === null) throw new Error(`The board did not draw note ${id}`);
    return element;
  };
  const selectWithShift = async (container: HTMLElement, ids: ReadonlyArray<string>) => {
    await userEvent.keyboard("{Shift>}");
    for (const id of ids) await userEvent.click(headerIn(container, id));
    await userEvent.keyboard("{/Shift}");
  };

  it("selects a card alone with a plain click, and lets go of it on a click on the empty board", async () => {
    const board = renderBoard(notes);
    await using screen = await board.screen;
    await selectWithShift(screen.container, ["a", "b"]);
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");

    await userEvent.click(headerIn(screen.container, "c"));
    await expect.element(screen.getByRole("status")).toHaveTextContent("1 selected");
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 900, y: 600 },
    });
    await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
  });

  it("keeps the selection with a Shift-click on the empty board", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(notes);
    await using screen = await board.screen;
    await selectWithShift(screen.container, ["a", "b"]);
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");

    await commands.mouse([
      { type: "down", x: 900, y: 600 },
      { type: "keydown", key: "Shift" },
      { type: "up", x: 900, y: 600 },
      { type: "keyup", key: "Shift" },
    ]);
    expect(screen.container.querySelector('[role="status"]')?.textContent).toBe("2 selected");
  });

  it("adds a card to the selection with Ctrl-click, and keeps a selected note out of its text on a click", async () => {
    const board = renderBoard(notes);
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    await userEvent.keyboard("{Control>}");
    await userEvent.click(headerIn(screen.container, "b"));
    await userEvent.keyboard("{/Control}");
    await expect.element(screen.getByRole("status")).toHaveTextContent("2 selected");

    // A second click on a note selected alone leaves it selected, so Delete takes the note.
    const text = () => {
      const field = screen.container.querySelector<HTMLTextAreaElement>(
        '[data-board-item="note:c"] textarea',
      );
      if (field === null) throw new Error("The board did not draw note c's text");
      return field;
    };
    await userEvent.click(text());
    await userEvent.click(text());
    await expect.element(text()).not.toHaveFocus();
    await userEvent.dblClick(text());
    await expect.element(text()).toHaveFocus();
  });

  it("moves a selection in one change on a cloud board, and in one a card on a computer", async () => {
    const movesOf = (change: RoomBoardChange | undefined) =>
      change?.type === "notes.move"
        ? change.moves.toSorted((l, r) => l.noteId.localeCompare(r.noteId))
        : [];
    {
      // The board host counts changes: a whole board moved at once stays one.
      const board = renderBoard(notes, undefined, { cloud: { agents: true } });
      const { onChange } = board;
      await using screen = await board.screen;
      await selectWithShift(screen.container, ["a", "b"]);
      await userEvent.keyboard("{ArrowRight}");
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      expect(movesOf(onChange.mock.calls[0]?.[0])).toEqual([
        { noteId: "a", x: 4, y: 0 },
        { noteId: "b", x: 304, y: 0 },
      ]);
      await userEvent.keyboard("{Control>}z{/Control}");
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
      expect(movesOf(onChange.mock.calls[1]?.[0])).toEqual([
        { noteId: "a", x: 0, y: 0 },
        { noteId: "b", x: 300, y: 0 },
      ]);
    }
    // A computer's Tinkjam Sync may predate the one change, so it takes each.
    const board = renderBoard(notes);
    const { onChange } = board;
    await using screen = await board.screen;
    await selectWithShift(screen.container, ["a", "b"]);
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange.mock.calls.map(([change]) => change.type)).toEqual(["note.put", "note.put"]);
  });

  it("drags a card from outside the selection alone, and makes it the selection", async () => {
    const board = renderBoard(notes);
    const { onChange } = board;
    await using screen = await board.screen;
    await selectWithShift(screen.container, ["a", "b"]);
    await userEvent.dragAndDrop(
      headerIn(screen.container, "c"),
      screen.getByRole("application", { name: "Board", exact: true }),
      { sourcePosition: { x: 20, y: 6 }, targetPosition: { x: 700, y: 500 } },
    );
    await vi.waitFor(() => {
      const moved = onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.put" ? [change.noteId] : [],
      );
      expect(moved).toEqual(["c"]);
    });
    await expect.element(screen.getByRole("status")).toHaveTextContent("1 selected");
  });

  it("deletes a note a click selected with Delete at once, and Ctrl+Z brings it back", async () => {
    const board = renderBoard(notes);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "b"));
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: "b" }),
    );
    expect(screen.container.querySelector('[data-board-item="note:b"]')).toBeNull();
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "b", text: "Second", x: 300, y: 0 }),
      ),
    );
    await vi.waitFor(() =>
      expect(
        screen.container.querySelector<HTMLTextAreaElement>('[data-board-item="note:b"] textarea')
          ?.value,
      ).toBe("Second"),
    );
  });

  it("takes Undo off the Deleted toast once a newer edit means it would not bring the note back", async () => {
    using add = vi.spyOn(toastManager, "add");
    using update = vi.spyOn(toastManager, "update");
    const board = renderBoard(notes);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "b"));
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: "b" }),
    );
    const at = add.mock.calls.findIndex(([options]) => options.title === "Deleted");
    const toast = add.mock.results[at]?.value;
    expect(toast).toBeDefined();
    expect(update).not.toHaveBeenCalledWith(toast, expect.anything());
    await userEvent.click(headerIn(screen.container, "a"));
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "a" }),
      ),
    );
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(toast, { actionProps: undefined }));
  });
});

describe("RoomBoard undo", () => {
  it("brings back the lines between notes deleted together, once the room has both notes", async () => {
    // A room that takes a line only between notes it has, and is slow to take note a back.
    const there = new Set(["a", "b"]);
    let releaseA: () => void = () => {};
    const aTaken = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    const takes = async (change: RoomBoardChange) => {
      if (change.type === "note.remove") there.delete(change.noteId);
      if (change.type === "note.put" && change.noteId === "a" && !there.has("a")) {
        await aTaken;
        there.add("a");
        return true;
      }
      if (change.type === "note.put") there.add(change.noteId);
      if (change.type === "edge.put") {
        return [change.from, change.to].every((ref) => there.has(ref.replace("note:", "")));
      }
      return true;
    };
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: 0 },
        { id: "b", text: "Second", x: 300, y: 0 },
      ],
      undefined,
      { edges: [{ id: "e", from: "note:a", to: "note:b" }], takes },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 900, y: 600 },
    });
    await userEvent.keyboard("{Control>}a{/Control}");
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() => expect(there.size).toBe(0));
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(there.has("b")).toBe(true));
    releaseA();
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        type: "edge.put",
        edgeId: "e",
        from: "note:a",
        to: "note:b",
      }),
    );
    // Sent once, after both notes: never early, when the room would have refused it.
    const lines = onChange.mock.calls.flatMap(([change], index) =>
      change.type === "edge.put" ? [onChange.mock.results[index]?.value] : [],
    );
    expect(lines).toHaveLength(1);
    await expect(lines[0]).resolves.toBe(true);
  });
});

describe("RoomBoard done tasks", () => {
  it("takes a ticked task's line to the agent off with the tick, and one Undo puts both back", async () => {
    const board = renderBoard(
      [{ id: "t", text: "Ship", x: 500, y: 300, kind: "task" }],
      undefined,
      { edges: [{ id: "line", from: "note:t", to: "card:thread" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("checkbox", { name: "Done: Ship" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "edge.remove", edgeId: "line" }),
    );
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ type: "note.put", noteId: "t", done: true }),
    );
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 900, y: 600 },
    });
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        type: "edge.put",
        edgeId: "line",
        from: "note:t",
        to: "card:thread",
      }),
    );
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "note.put", noteId: "t", done: false }),
    );
  });
});

describe("RoomBoard drags", () => {
  const itemIn = (container: HTMLElement, ref: string) => {
    const element = container.querySelector<HTMLElement>(`[data-board-item="${ref}"]`);
    if (element === null) throw new Error(`The board did not draw ${ref}`);
    return element;
  };
  // A spot on a note's header clear of its buttons.
  const gripOf = (container: HTMLElement, id: string) => {
    const header = itemIn(container, `note:${id}`).firstElementChild;
    if (header === null) throw new Error(`Note ${id} has no header`);
    const rect = header.getBoundingClientRect();
    return { x: rect.left + 20, y: rect.top + rect.height / 2 };
  };

  it("moves the thread's card from its text, and takes a drag on the selection bar, selecting no text", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "a", text: "First", x: 600, y: 300 }], undefined, {
      messages: [
        { id: "m1", author: "Ann", text: "A reply long enough to select across the board" },
      ],
    });
    const { onChange } = board;
    await using screen = await board.screen;
    const from = middleOf(screen.getByText("A reply long enough", { exact: false }).element());
    const to = { x: from.x + 150, y: from.y + 120 };
    await commands.mouse([
      { type: "down", ...from },
      { type: "move", ...to },
      { type: "up", ...to },
    ]);
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "card.move", cardId: "thread" }),
      ),
    );
    expect(window.getSelection()?.toString()).toBe("");

    await userEvent.click(itemIn(screen.container, "note:a").firstElementChild!);
    const bar = middleOf(screen.getByRole("status").element());
    await commands.mouse([
      { type: "down", ...bar },
      { type: "move", x: bar.x - 300, y: bar.y + 300 },
      { type: "up", x: bar.x - 300, y: bar.y + 300 },
    ]);
    expect(window.getSelection()?.toString()).toBe("");
  });

  // A text field scrolls on its own, so the board's touch-action stops at it and the browser would
  // take a finger's drag partway through to scroll the text.
  it("keeps a finger's drag on a note's text the board's until the text is being written", async () => {
    await using screen = await renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]).screen;
    const text = itemIn(screen.container, "note:a").querySelector("textarea")!;
    expect(getComputedStyle(text).touchAction).toBe("none");
    text.focus();
    expect(getComputedStyle(text).touchAction).toBe("auto");
  });

  it("puts a card back when Escape is pressed mid-drag, sending nothing and ending others' view of it", async () => {
    await using _viewport = await boardSizedViewport();
    const onCursor = vi.fn();
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }], undefined, { onCursor });
    const { onChange } = board;
    await using screen = await board.screen;
    const from = gripOf(screen.container, "a");
    await commands.mouse([
      { type: "down", ...from },
      { type: "move", x: from.x + 200, y: from.y + 150 },
      { type: "move", x: from.x + 220, y: from.y + 160 },
    ]);
    await vi.waitFor(() =>
      expect(onCursor).toHaveBeenCalledWith(expect.objectContaining({ drag: expect.anything() })),
    );
    await commands.mouse([
      { type: "key", key: "Escape" },
      { type: "move", x: from.x + 260, y: from.y + 200 },
      { type: "up", x: from.x + 260, y: from.y + 200 },
    ]);
    await vi.waitFor(() => expect(onCursor.mock.lastCall?.[0]?.drag).toBeUndefined());
    expect(onCursor.mock.calls.some(([presence]) => presence?.drag?.done === true)).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    const note = itemIn(screen.container, "note:a");
    expect([note.style.left, note.style.top]).toEqual(["0px", "0px"]);
  });

  it("drops a resize and a line being drawn when Escape is pressed", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "b", text: "Second", x: 400, y: 0 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const note = itemIn(screen.container, "note:a");
    const corner = middleOf(
      note.querySelectorAll("div[data-board-grip]:not([data-board-frame-edge])")[1]!,
    );
    await commands.mouse([
      { type: "down", ...corner },
      { type: "move", x: corner.x + 120, y: corner.y + 90 },
      { type: "key", key: "Escape" },
      { type: "up", x: corner.x + 140, y: corner.y + 100 },
    ]);
    expect(note.style.width).toBe("");

    // A side's grip takes presses once its card is hovered.
    const grip = middleOf(note.querySelector("button[data-board-link]")!);
    const other = middleOf(itemIn(screen.container, "note:b"));
    await commands.mouse([
      { type: "move", ...middleOf(note) },
      { type: "move", ...grip },
      { type: "down", ...grip },
      { type: "move", ...other },
      { type: "key", key: "Escape" },
      { type: "up", ...other },
    ]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says what dropping a note on the thread's card does, and moves a note there that it would do nothing for", async () => {
    await using _viewport = await boardSizedViewport();
    const onUseNote = vi.fn();
    const board = renderBoard(
      [
        { id: "a", text: "Ship it", x: 600, y: 0 },
        { id: "e", text: "", x: 600, y: 300 },
      ],
      undefined,
      { onUseNote },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const thread = itemIn(screen.container, "card:thread");
    const over = middleOf(thread);
    await commands.mouse([
      { type: "down", ...gripOf(screen.container, "a") },
      { type: "move", ...over },
    ]);
    await vi.waitFor(() => expect(thread.textContent).toContain("Use as message"));
    await commands.mouse([{ type: "up", ...over }]);
    await vi.waitFor(() => expect(onUseNote).toHaveBeenCalledWith("Ship it"));
    expect(onChange).not.toHaveBeenCalled();

    await commands.mouse([
      { type: "down", ...gripOf(screen.container, "e") },
      { type: "move", ...over },
    ]);
    expect(thread.textContent).not.toContain("Use as message");
    await commands.mouse([{ type: "up", ...over }]);
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "e" }),
      ),
    );
  });
});

describe("RoomBoard selection bar", () => {
  it("sits just above the selected card, and steps away while it is dragged", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "b", text: "Second", x: 400, y: 400 },
    ]);
    await using screen = await board.screen;
    const note = screen.container.querySelector('[data-board-item="note:b"]');
    if (note === null || note.firstElementChild === null) throw new Error("No note b");
    // Its start: the header's middle holds the note's hover buttons at this board's fit zoom.
    await userEvent.click(note.firstElementChild, { position: { x: 24, y: 11 } });
    const status = screen.getByRole("status");
    await expect.element(status).toHaveTextContent("1 selected");
    const bar = status.element().closest<HTMLElement>("[data-board-overlay]");
    if (bar === null) throw new Error("The status is not on the selection bar");
    const card = note.getBoundingClientRect();
    const placed = bar.getBoundingClientRect();
    expect(placed.bottom).toBeLessThanOrEqual(card.top);
    expect(card.top - placed.bottom).toBeLessThan(16);
    expect(placed.left < card.right && card.left < placed.right).toBe(true);

    const header = note.firstElementChild.getBoundingClientRect();
    const from = { x: header.left + 20, y: header.top + header.height / 2 };
    await commands.mouse([
      { type: "down", ...from },
      { type: "move", x: from.x - 100, y: from.y - 100 },
    ]);
    await expect.element(bar).not.toBeVisible();
    await commands.mouse([{ type: "up", x: from.x - 100, y: from.y - 100 }]);
    await expect.element(bar).toBeVisible();
  });

  it("keeps focus on the board after clearing or deleting the selection", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 400 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const header = () => {
      const element = screen.container.querySelector('[data-board-item="note:a"] > div');
      if (element === null) throw new Error("The board did not draw note a");
      return element;
    };

    await userEvent.click(header());
    const clear = screen.getByRole("button", { name: "Clear selection", exact: true });
    clear.element().focus();
    await expect.element(clear).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
    await expect.element(surface).toHaveFocus();

    await userEvent.click(header());
    const remove = screen.getByRole("button", { name: "Delete 1", exact: true });
    remove.element().focus();
    await expect.element(remove).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: "a" }),
    );
    await expect.element(surface).toHaveFocus();
  });
});

describe("RoomBoard keys and pointer", () => {
  const headerIn = (container: HTMLElement, id: string) => {
    const element = container.querySelector(`[data-board-item="note:${id}"] > div`);
    if (element === null) throw new Error(`The board did not draw note ${id}`);
    return element;
  };
  const puts = (onChange: { mock: { calls: Array<[RoomBoardChange]> } }) =>
    onChange.mock.calls.flatMap(([change]) => (change.type === "note.put" ? [change] : []));

  it("nudges the selection with the arrow keys, sends it once they stop, and undoes it in one step", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Shift>}{ArrowDown}{/Shift}");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    // A move keeps the words the room has, whatever this page shows.
    expect(puts(onChange)[0]).toMatchObject({ noteId: "a", x: 8, y: 40, keeps: "text" });

    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(2));
    expect(puts(onChange)[1]).toMatchObject({ noteId: "a", x: 0, y: 0 });
  });

  it("undoes and redoes a nudge before it settles", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    const item = () => {
      const element = screen.container.querySelector<HTMLElement>('[data-board-item="note:a"]');
      if (element === null) throw new Error("The board did not draw the note");
      return element;
    };
    const restingX = item().getBoundingClientRect().left;
    // The nudge is still settling when Ctrl+Z lands: undo must take the nudge back at once.
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Control>}z{/Control}");
    await vi.waitFor(() => expect(item().getBoundingClientRect().left).toBeCloseTo(restingX, 0));
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await vi.waitFor(() => expect(puts(onChange).map((change) => change.x)).toEqual([8, 0, 8]));
    expect(item().getBoundingClientRect().left).toBeGreaterThan(restingX);
  });

  it("checks words typed into a note still settling from a nudge, as all typing is", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    await userEvent.keyboard("{ArrowRight}{Enter}X");
    await vi.waitFor(() =>
      expect(puts(onChange).some((change) => change.text === "FirstX")).toBe(true),
    );
    for (const change of puts(onChange).filter((one) => one.text !== "First")) {
      expect(change).toMatchObject({ textWas: "First" });
    }
  });

  it("puts a title back on Escape over the words saved as it was typed, not over anyone's since", async () => {
    const board = renderBoard([{ id: "box", text: "Review", x: 0, y: 0, kind: "thread" }]);
    const { onChange } = board;
    await using screen = await board.screen;
    const title = screen.getByRole("textbox", { name: "Agent box name", exact: true });
    await userEvent.dblClick(title);
    await userEvent.keyboard("{Control>}{End}{/Control} v2");
    await vi.waitFor(() => expect(puts(onChange).at(-1)).toMatchObject({ text: "Review v2" }));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() =>
      expect(puts(onChange).at(-1)).toMatchObject({ text: "Review", textWas: "Review v2" }),
    );
  });

  it("forgets where a nudge held a card once the board closes before it settles", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    {
      await using screen = await board.screen;
      await userEvent.click(headerIn(screen.container, "a"));
      await userEvent.keyboard("{ArrowRight}{ArrowRight}");
      await vi.waitFor(() => expect(board.live.lineEnd("note:a")).toMatchObject({ x: 8 }));
    }
    // Left there, it would hold the lines on that card where the nudge left them.
    expect(board.live.lineEnd("note:a")).toBeUndefined();
  });

  it("says nothing of resolved comments until one is resolved, and then counts it once", async () => {
    const comment = { id: "c", text: "Hm", x: 300, y: 300, kind: "comment" as const };
    {
      await using screen = await renderBoard([comment]).screen;
      expect(screen.container.textContent).not.toMatch(/Resolved|\(8+\)/);
    }
    await using screen = await renderBoard([{ ...comment, resolved: true }]).screen;
    expect(screen.container.textContent).not.toMatch(/\(8+\)/);
    expect(screen.container.textContent?.match(/Show resolved \(1\)/g) ?? []).toHaveLength(1);
  });

  it("adds a note where the empty board is double-clicked, ready to write in", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.dblClick(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 300, y: 500 },
    });
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    const [added] = puts(onChange);
    expect(added).toMatchObject({ text: "" });
    expect(added?.y).toBeGreaterThan(100);
    await expect
      .element(screen.getByRole("textbox", { name: "Note", exact: true }).last())
      .toHaveFocus();
  });

  it("saves a note's text once typing pauses, while it is still being written, and undoes the writing in one step", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    const field = screen.getByRole("textbox", { name: "Note", exact: true });
    await userEvent.dblClick(field);
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("{End} draft");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    expect(puts(onChange)[0]).toMatchObject({ noteId: "a", text: "First draft" });
    await expect.element(field).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(2));
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(3));
    expect(puts(onChange)[2]).toMatchObject({ noteId: "a", text: "First" });
  });

  it("takes a new note never written in off the board on Escape, keeping it left any other way", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const removes = () =>
      onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.remove" ? [change.noteId] : [],
      );
    const drawn = (id: string) => screen.container.querySelector(`[data-board-item="note:${id}"]`);
    const field = () => screen.getByRole("textbox", { name: "Note", exact: true }).last();

    // A note just added, never written in, goes on Escape.
    await userEvent.dblClick(surface, { position: { x: 700, y: 600 } });
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    const added = puts(onChange)[0]!.noteId;
    await expect.element(field()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(removes()).toEqual([added]));
    await vi.waitFor(() => expect(drawn(added)).toBeNull());

    // Its text left any other way, it stays.
    await userEvent.dblClick(surface, { position: { x: 700, y: 600 } });
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(2));
    const kept = puts(onChange)[1]!.noteId;
    await expect.element(field()).toHaveFocus();
    const at = middleOf(headerIn(screen.container, kept));
    await commands.mouse([
      { type: "down", x: at.x, y: at.y },
      { type: "up", x: at.x, y: at.y },
    ]);
    await vi.waitFor(() => expect(drawn(kept)).not.toBeNull());
    expect(removes()).toEqual([added]);

    // Written in, then emptied, Escape still leaves it.
    await userEvent.dblClick(surface, { position: { x: 500, y: 600 } });
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(3));
    const emptied = puts(onChange)[2]!.noteId;
    await expect.element(field()).toHaveFocus();
    await userEvent.keyboard("draft{Control>}a{/Control}{Backspace}{Escape}");
    await vi.waitFor(() => expect(drawn(emptied)).not.toBeNull());
    expect(removes()).toEqual([added]);
  });

  it("shows a long note's first lines again once its text is left, by Escape or a click away", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      [{ id: "a", text: "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight", x: 0, y: 0 }],
      "scroll-note:test",
    );
    await using screen = await board.screen;
    const field = screen.getByRole("textbox", { name: "Note", exact: true });
    const area = () => field.element() as HTMLTextAreaElement;
    const scrolled = () => {
      if (area().scrollHeight <= area().clientHeight) {
        throw new Error("The note's text does not scroll");
      }
      area().scrollTop = area().scrollHeight;
    };

    await userEvent.dblClick(field);
    await expect.element(field).toHaveFocus();
    scrolled();
    await userEvent.keyboard("{Escape}");
    expect(area().scrollTop).toBe(0);

    await userEvent.dblClick(field);
    await expect.element(field).toHaveFocus();
    scrolled();
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 100, y: 100 },
    });
    await vi.waitFor(() => expect(area().scrollTop).toBe(0));
  });

  it("restores deleted cards from Recently deleted, and undoes the restore", async () => {
    const restore = vi.fn(async (_group: string, cards?: ReadonlyArray<string>) => ({
      value: { restore: "restore-1", cards: cards ?? ["a", "b"], full: 0, lines: 0 },
    }));
    const undo = vi.fn(async () => ({ value: { group: "group-2", cards: ["a", "b"], kept: 0 } }));
    const deletedCards = {
      list: async () => ({
        value: {
          groups: [
            {
              id: "group-1",
              at: "2026-12-01T10:00:00.000Z",
              by: "Sam",
              byId: GuestId.make("guest-sam"),
              cards: [
                { id: "a", kind: "note" as const, label: "Launch brief" },
                { id: "b", kind: "slide" as const, label: "" },
              ],
            },
          ],
        },
      }),
      restore,
      undo,
    };
    using _now = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-01T10:05:00.000Z"));
    const board = renderBoard([], undefined, { deletedCards });
    await using screen = await board.screen;
    using add = vi.spyOn(toastManager, "add");
    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Recently deleted…" }));
    const group = page.getByRole("region", { name: "Sam deleted 2 cards" });
    await expect.element(group).toBeVisible();
    await expect.element(group.getByText("5 minutes ago")).toBeVisible();
    await expect.element(group.getByText("Untitled slide")).toBeVisible();

    await userEvent.click(group.getByRole("button", { name: "Restore Launch brief" }));
    expect(restore).toHaveBeenCalledWith("group-1", ["a"]);
    await expect.element(group).not.toBeInTheDocument();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ title: "Restored 1 card" }));

    // Undo takes the restore back on the board host, and Redo restores the same cards again.
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(undo).toHaveBeenCalledWith("restore-1"));
    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ title: "Deleted 2 cards again" })),
    );
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await vi.waitFor(() => expect(restore).toHaveBeenLastCalledWith("group-2", ["a", "b"]));
  });

  it("has no Recently deleted where the board keeps no deleted cards", async () => {
    const board = renderBoard([]);
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    await expect.element(page.getByRole("menuitem", { name: "Getting started" })).toBeVisible();
    await expect
      .element(page.getByRole("menuitem", { name: "Recently deleted…" }))
      .not.toBeInTheDocument();
  });

  it("brings the hidden first-run guide back from the board menu, and ticks a step once the board takes the note", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    await using screen = await board.screen;
    const guide = screen.getByRole("region", { name: "Getting started" });
    await expect.element(guide).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Getting started" }));
    await expect.element(guide).toBeVisible();
    const noteStep = () => screen.container.querySelector('[data-board-guide-step="note"]');
    expect(noteStep()?.hasAttribute("data-done")).toBe(false);

    // The step only picks the Note tool; the note the board then takes is what ticks it.
    await userEvent.click(screen.getByRole("button", { name: "Add a note" }));
    expect(noteStep()?.hasAttribute("data-done")).toBe(false);
    const layer = screen.container.querySelector<HTMLElement>('[data-board-place="note"]');
    if (layer === null) throw new Error("The guide's step did not pick the Note tool");
    await userEvent.click(layer, { position: { x: 300, y: 250 } });
    await vi.waitFor(() => expect(noteStep()?.hasAttribute("data-done")).toBe(true));

    await userEvent.click(screen.getByRole("button", { name: "Hide getting started" }));
    await expect.element(guide).not.toBeInTheDocument();
  });

  it("keeps a note tapped onto a phone's board where the finger put it", async () => {
    await using _viewport = await boardSizedViewport(390, 844);
    using _touch = matchingMedia("(pointer: coarse)");
    const board = renderBoard([], undefined, { containerSize: { width: 390, height: 780 } });
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Note", exact: true }));
    const layer = screen.container.querySelector<HTMLElement>('[data-board-place="note"]');
    if (layer === null) throw new Error("The Note tool did not wait for a click");
    const box = layer.getBoundingClientRect();
    await userEvent.click(layer, { position: { x: 200, y: 520 } });
    await vi.waitFor(() => expect(puts(board.onChange)).toHaveLength(1));
    const card = screen.container.querySelector("[data-board-item^='note:']");
    if (card === null) throw new Error("The board did not draw the note");
    // Where the finger was is still on the note, so a drag from there takes it.
    const drawn = card.getBoundingClientRect();
    expect(box.top + 520).toBeGreaterThan(drawn.top);
    expect(box.top + 520).toBeLessThan(drawn.bottom);
  });

  it("moves a note written in on a phone clear of the selection bar and the zoom controls", async () => {
    await using _viewport = await boardSizedViewport(390, 844);
    using _touch = matchingMedia("(pointer: coarse)");
    rememberRoomBoardView("type-test:low", { x: 0, y: 0, zoom: 1 });
    const board = renderBoard([{ id: "a", text: "Low", x: 100, y: 520 }], "type-test:low", {
      containerSize: { width: 390, height: 780 },
    });
    await using screen = await board.screen;
    const note = screen.container.querySelector<HTMLElement>(`[data-board-item="note:a"]`);
    if (note === null) throw new Error("The board did not draw the note");
    // Near its top: its lower part starts under the zoom controls.
    await userEvent.click(note, { position: { x: 150, y: 24 } });
    const bar = screen.container.querySelector("[data-selection-bar][data-selection-docked]");
    if (bar === null) throw new Error("The selection bar did not dock");
    note.querySelector("textarea")!.focus();
    const chrome = [bar, ...screen.container.querySelectorAll('[data-board-chrome="bottom"]')];
    await vi.waitFor(() => {
      const drawn = note.getBoundingClientRect();
      for (const element of chrome) {
        expect(drawn.bottom).toBeLessThanOrEqual(element.getBoundingClientRect().top);
      }
    });
  });

  it("adds the Note tool's note centred where the board is clicked next, at any zoom, ready to write in", async () => {
    await using _viewport = await boardSizedViewport();
    rememberRoomBoardView("place-test:zoomed", { x: 300, y: 120, zoom: 0.5 });
    for (const viewKey of [undefined, "place-test:zoomed"]) {
      const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }], viewKey);
      const { onChange } = board;
      await using screen = await board.screen;
      const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
      const drawnAt = (noteId: string) => {
        const card = screen.container.querySelector(`[data-board-item="note:${noteId}"]`);
        if (card === null) throw new Error(`The board did not draw note ${noteId}`);
        return card.getBoundingClientRect();
      };
      const expectUnder = (rect: DOMRect, point: { x: number; y: number }) => {
        expect(point.x).toBeGreaterThan(rect.left);
        expect(point.x).toBeLessThan(rect.right);
        expect(point.y).toBeGreaterThan(rect.top);
        expect(point.y).toBeLessThan(rect.bottom);
      };

      // Picking the tool adds nothing; the next click adds the note there.
      await userEvent.click(headerIn(screen.container, "a"));
      await expect.element(screen.getByRole("status")).toHaveTextContent("1 selected");
      await userEvent.click(screen.getByRole("button", { name: "Note", exact: true }));
      expect(onChange).not.toHaveBeenCalled();
      const layer = screen.container.querySelector<HTMLElement>('[data-board-place="note"]');
      if (layer === null) throw new Error("The Note tool did not wait for a click");
      const box = layer.getBoundingClientRect();
      const clicked = { x: box.left + 600, y: box.top + 250 };
      await userEvent.click(layer, { position: { x: 600, y: 250 } });
      await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
      const placed = puts(onChange)[0]!.noteId;
      expectUnder(drawnAt(placed), clicked);
      const field = screen.getByRole("textbox", { name: "Note", exact: true }).last();
      await expect.element(field).toHaveFocus();
      // The note selected before lets go: the keys are the new note's.
      await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
      await userEvent.keyboard("Ship it now");
      await expect.element(field).toHaveValue("Ship it now");
      expect(new Set(puts(onChange).map((change) => change.noteId)).size).toBe(1);

      // Escape puts a picked tool down.
      await userEvent.click(screen.getByRole("button", { name: "Task", exact: true }));
      await userEvent.keyboard("{Escape}");
      await vi.waitFor(() =>
        expect(screen.container.querySelector("[data-board-place]")).toBeNull(),
      );

      // N adds a note under the pointer at once.
      const pointed = surface.getBoundingClientRect();
      await userEvent.click(surface, { position: { x: 150, y: 500 } });
      await userEvent.keyboard("n");
      await vi.waitFor(() =>
        expect(puts(onChange).find((change) => change.noteId !== placed)).toBeDefined(),
      );
      const keyed = puts(onChange).find((change) => change.noteId !== placed)!.noteId;
      expectUnder(drawnAt(keyed), { x: pointed.left + 150, y: pointed.top + 500 });
      // N again with the pointer still puts the next note beside that one, not over it.
      await userEvent.keyboard("First{Escape}n");
      const again = () =>
        puts(onChange).find((change) => change.noteId !== placed && change.noteId !== keyed);
      await vi.waitFor(() => expect(again()).toBeDefined());
      const first = drawnAt(keyed);
      const second = drawnAt(again()!.noteId);
      expect(
        second.left >= first.right ||
          second.right <= first.left ||
          second.top >= first.bottom ||
          second.bottom <= first.top,
      ).toBe(true);
      await userEvent.keyboard("{Escape}");

      // The Task tool's task lands under the click as well, with the caret in it.
      await userEvent.click(screen.getByRole("button", { name: "Task", exact: true }));
      const taskLayer = screen.container.querySelector<HTMLElement>('[data-board-place="task"]');
      if (taskLayer === null) throw new Error("The Task tool did not wait for a click");
      const taskBox = taskLayer.getBoundingClientRect();
      await userEvent.click(taskLayer, { position: { x: 420, y: 330 } });
      await vi.waitFor(() =>
        expect(puts(onChange).find((change) => change.kind === "task")).toBeDefined(),
      );
      expectUnder(drawnAt(puts(onChange).find((change) => change.kind === "task")!.noteId), {
        x: taskBox.left + 420,
        y: taskBox.top + 330,
      });
      await expect
        .element(screen.getByRole("textbox", { name: "Task", exact: true }).last())
        .toHaveFocus();

      // A tap at the surface's very edge lands the card inside the view, under no chrome.
      await userEvent.click(screen.getByRole("button", { name: "Note", exact: true }));
      const edgeLayer = screen.container.querySelector<HTMLElement>('[data-board-place="note"]');
      if (edgeLayer === null) throw new Error("The Note tool did not wait for a click");
      const edgeBox = edgeLayer.getBoundingClientRect();
      const had = new Set(puts(onChange).map((change) => change.noteId));
      await userEvent.click(edgeLayer, { position: { x: 300, y: 2 } });
      await vi.waitFor(() =>
        expect(puts(onChange).some((change) => !had.has(change.noteId))).toBe(true),
      );
      const edged = drawnAt(puts(onChange).find((change) => !had.has(change.noteId))!.noteId);
      expect(edged.top).toBeGreaterThanOrEqual(edgeBox.top);
      expect(edged.bottom).toBeLessThanOrEqual(edgeBox.bottom);
    }
  });

  it("offers shapes and plain text where the board keeps them: a shape clicked or drawn and typed in, and text", async () => {
    await using _viewport = await boardSizedViewport();
    {
      // A board on a computer whose Sync predates them offers neither.
      await using older = await renderBoard([]).screen;
      await expect.element(older.getByRole("button", { name: "Note", exact: true })).toBeVisible();
      expect(older.container.querySelector('[data-board-tool="shape"]')).toBeNull();
      expect(older.container.querySelector('button[aria-label="Text"]')).toBeNull();
      // A computer can read code and pull requests for the board; a cloud board cannot.
      await expect.element(older.getByRole("button", { name: "Code", exact: true })).toBeVisible();
      await expect
        .element(older.getByRole("button", { name: "GitHub pull request" }))
        .toBeVisible();
    }
    const board = renderBoard([], undefined, { cloud: { agents: false } });
    const { onChange } = board;
    await using screen = await board.screen;
    await expect.element(screen.getByRole("button", { name: "Shape", exact: true })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Code", exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: "GitHub pull request" }))
      .not.toBeInTheDocument();
    const layerOf = () => {
      const layer = screen.container.querySelector<HTMLElement>('[data-board-place="shape"]');
      if (layer === null) throw new Error("The Shape tool did not wait for the board");
      return layer;
    };

    // A click places the shape picked at its size, ready to write in.
    await userEvent.click(screen.getByRole("button", { name: "Shape", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Diamond", exact: true }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(layerOf(), { position: { x: 500, y: 300 } });
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    expect(puts(onChange)[0]).toMatchObject({ shape: "diamond", size: { w: 200, h: 200 } });
    await expect.element(screen.getByRole("textbox", { name: "Shape text" })).toHaveFocus();
    await userEvent.keyboard("Ship?");
    await expect.element(screen.getByRole("group", { name: "Diamond: Ship?" })).toBeVisible();
    await userEvent.keyboard("{Escape}");

    // A drag draws one as big as the drag.
    await userEvent.click(screen.getByRole("button", { name: "Shape", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Ellipse", exact: true }));
    const box = layerOf().getBoundingClientRect();
    const from = { x: box.left + 120, y: box.top + 420 };
    const to = { x: from.x + 300, y: from.y + 160 };
    await commands.mouse([
      { type: "down", ...from },
      { type: "move", ...to },
      { type: "up", ...to },
    ]);
    await vi.waitFor(() =>
      expect(puts(onChange).find((change) => change.shape === "ellipse")).toBeDefined(),
    );
    const drawn = puts(onChange).find((change) => change.shape === "ellipse")?.size;
    expect((drawn?.w ?? 0) / (drawn?.h ?? 1)).toBeCloseTo(300 / 160, 1);
    await userEvent.keyboard("{Escape}");

    // Shift+T adds plain text under the pointer, ready to write in.
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    await userEvent.click(surface, { position: { x: 700, y: 120 } });
    await userEvent.keyboard("{Shift>}T{/Shift}");
    await expect.element(screen.getByRole("textbox", { name: "Text", exact: true })).toHaveFocus();
    await userEvent.keyboard("Launch plan");
    await expect.element(screen.getByRole("group", { name: "Text: Launch plan" })).toBeVisible();
    expect(puts(onChange).find((change) => change.textStyle !== undefined)).toMatchObject({
      textStyle: { size: "medium" },
    });
  });

  it("adds a rectangle and plain text from More on a narrow board in dark mode", async () => {
    await using _viewport = await boardSizedViewport(390, 800);
    const root = document.documentElement;
    const wasDark = root.classList.contains("dark");
    root.classList.add("dark");
    using _theme = { [Symbol.dispose]: () => root.classList.toggle("dark", wasDark) };
    const board = renderBoard([], undefined, {
      cloud: { agents: false },
      containerSize: { width: 390, height: 700 },
    });
    await using screen = await board.screen;
    const more = screen.getByRole("button", { name: "More tools" });

    await userEvent.click(more);
    await expect.element(page.getByRole("menuitem", { name: "Link" })).toBeVisible();
    // Off the phone's bar, so it fits; still a tap away here.
    await expect.element(page.getByRole("menuitem", { name: "Page" })).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Slides" })).toBeVisible();
    await expect
      .element(page.getByRole("menuitem", { name: "Code window" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("menuitem", { name: "GitHub pull request" }))
      .not.toBeInTheDocument();
    await userEvent.click(page.getByRole("menuitem", { name: "Shape", exact: true }));
    await expect.element(screen.getByRole("textbox", { name: "Shape text" })).toHaveFocus();
    expect(puts(board.onChange)[0]).toMatchObject({ shape: "rectangle" });
    await userEvent.keyboard("{Escape}");
    await userEvent.click(more);
    await userEvent.click(page.getByRole("menuitem", { name: "Text", exact: true }));
    await expect.element(screen.getByRole("textbox", { name: "Text", exact: true })).toHaveFocus();
    expect(puts(board.onChange)[1]).toMatchObject({ textStyle: { size: "medium" } });
  });

  it("lets go of a selection when the view changes, sets a priority from the Plan's bar beside its filters, and opens the shortcuts there with ?", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "t", text: "Ship", x: 300, y: 300, kind: "task" },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const view = (name: string) =>
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name });
    await userEvent.click(headerIn(screen.container, "a"));
    await expect.element(screen.getByText("1 selected")).toBeInTheDocument();

    await userEvent.click(view("Plan"));
    await expect.element(screen.getByText("1 selected")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Task: Ship" }));
    await expect.element(screen.getByText("1 selected")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Hide done" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Priority", exact: true }));
    await userEvent.click(page.getByRole("menuitem", { name: "High" }));
    await vi.waitFor(() =>
      expect(puts(onChange).at(-1)).toMatchObject({ noteId: "t", priority: "high" }),
    );

    await userEvent.click(view("List"));
    await expect.element(screen.getByText("1 selected")).not.toBeInTheDocument();
    await userEvent.keyboard("?");
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect.element(shortcuts).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(view("List")).toHaveFocus();
    await userEvent.click(view("Board"));
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.click(surface, { position: { x: 900, y: 600 } });
    await userEvent.keyboard("?");
    await expect.element(shortcuts).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(surface).toHaveFocus();
  });

  it("keeps focus on a task moved from its actions menu in the Plan", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "t", text: "Ship", x: 300, y: 300, kind: "task" }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Plan" }),
    );
    const actions = screen.getByRole("button", { name: "Actions for Ship" });
    actions.element().focus();
    await userEvent.keyboard("{Enter}");
    const doing = page.getByRole("menuitem", { name: "In progress" });
    await expect.element(doing).toBeVisible();
    doing.element().focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(puts(onChange).at(-1)).toMatchObject({ noteId: "t", status: "doing" }),
    );
    await expect.element(actions).toHaveFocus();
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Board" }),
    );
  });

  it("opens a focused Plan task's details with Enter, while Space selects it", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "t", text: "Ship", x: 300, y: 300, kind: "task" }]);
    await using screen = await board.screen;
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Plan" }),
    );
    const task = screen.getByRole("button", { name: "Task: Ship" });
    task.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("dialog", { name: "Task" })).toBeVisible();
    await userEvent.keyboard("{Escape}");

    task.element().focus();
    await userEvent.keyboard(" ");
    await expect.element(page.getByRole("dialog", { name: "Task" })).not.toBeInTheDocument();
    await expect.element(screen.getByText("1 selected")).toBeVisible();
  });

  it("fits a tall task menu and an empty priority cell into a short phone viewport", async () => {
    await using _viewport = await boardSizedViewport(390, 380);
    const longTitle = "Decide the launch story and every step the team still owes";
    const board = renderBoard(
      [
        {
          id: "long",
          text: longTitle,
          x: 300,
          y: 300,
          kind: "task",
          assignee: {},
          due: "2099-01-15",
        },
        { id: "second", text: "Second", x: 300, y: 300, kind: "task" },
      ],
      undefined,
      { containerSize: { width: 390, height: 380 } },
    );
    await using screen = await board.screen;
    const view = (name: string) =>
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name });
    await userEvent.click(view("Plan"));
    await userEvent.click(screen.getByRole("button", { name: "Actions for Second" }));
    await expect.element(page.getByRole("menu")).toBeVisible();
    const popup = document.querySelector<HTMLElement>("[data-slot=menu-popup]");
    if (popup === null) throw new Error("The task menu did not open");
    const popupStyle = getComputedStyle(popup);
    expect(popupStyle.overflowY).toBe("auto");
    expect(popup.scrollHeight).toBeGreaterThan(popup.clientHeight);
    expect(Number.parseFloat(popupStyle.maxHeight)).toBeLessThanOrEqual(window.innerHeight);
    expect(popup.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(view("List"));

    const title = screen.getByRole("list", { name: "Tasks" }).getByText(longTitle).element();
    const row = title.closest("li");
    const priority = row?.querySelector("[data-plan-priority]");
    if (row === null || priority === null || priority === undefined) {
      throw new Error("The list row did not draw its priority cell");
    }
    expect(priority.getBoundingClientRect().width).toBe(0);

    const rows = screen.getByRole("list", { name: "Tasks" });
    await expect.element(rows.getByText("You").first()).toBeVisible();
    await expect.element(rows.getByText(/2099/).first()).toBeVisible();
  });

  it("closes a Plan column's sort menu after a sort is chosen", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "t", text: "Ship", x: 300, y: 300, kind: "task" }]);
    await using screen = await board.screen;
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Plan" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Sort To do" }));
    const priority = page.getByRole("menuitemradio", { name: "Priority" });
    await expect.element(priority).toBeVisible();
    await userEvent.click(priority);
    await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Board" }),
    );
  });

  it("leaves a whitespace-only task field empty and focused without adding it", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "t", text: "Ship", x: 300, y: 300, kind: "task" }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Plan" }),
    );
    await userEvent.click(
      screen.getByRole("region", { name: "To do" }).getByRole("button", { name: "Add a task" }),
    );
    const field = screen.getByRole("textbox", { name: "New task in To do" });
    await userEvent.type(field, "   {Enter}");
    await expect.element(field).toHaveValue("");
    await expect.element(field).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Board" }),
    );
  });

  it("offers to clear filters where a filtered List has no tasks", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "a", text: "Alpha", x: 300, y: 300, kind: "task" },
      { id: "b", text: "Beta", x: 300, y: 300, kind: "task" },
    ]);
    await using screen = await board.screen;
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "List" }),
    );
    await userEvent.type(screen.getByRole("searchbox", { name: "Search tasks" }), "missing");
    await expect.element(screen.getByText("No task matches these filters.")).toBeVisible();
    const clear = screen.getByRole("button", { name: "Clear filters" }).last();
    await userEvent.click(clear);
    await expect.element(screen.getByRole("searchbox", { name: "Search tasks" })).toHaveValue("");
    await expect.element(screen.getByRole("button", { name: "Task: Alpha" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Task: Beta" })).toBeVisible();
  });

  it("turns a vertical wheel sideways where Plan columns overflow, but not in a task list that can scroll", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      Array.from({ length: 14 }, (_, index) => ({
        id: `t${index}`,
        text: `Ship ${index}`,
        x: 300,
        y: 300,
        kind: "task" as const,
      })),
    );
    await using screen = await board.screen;
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Plan" }),
    );
    screen.container.style.width = "620px";
    const column = screen.getByRole("region", { name: "To do" }).element();
    const scroller = column.parentElement;
    const header = column.querySelector("header");
    const list = column.querySelector("[data-plan-list]");
    if (!(scroller instanceof HTMLElement) || header === null || !(list instanceof HTMLElement)) {
      throw new Error("The Plan did not draw its columns");
    }
    await vi.waitFor(() => expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth));
    const wheelAt = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const event = new WheelEvent("wheel", {
        deltaY: 120,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);
      return event;
    };
    wheelAt(header);
    expect(scroller.scrollLeft).toBeGreaterThan(0);

    await vi.waitFor(() => expect(list.scrollHeight).toBeGreaterThan(list.clientHeight));
    const sideways = scroller.scrollLeft;
    const scrollingList = wheelAt(list);
    expect(scrollingList.defaultPrevented).toBe(false);
    expect(scroller.scrollLeft).toBe(sideways);

    list.scrollTop = list.scrollHeight;
    wheelAt(list);
    expect(scroller.scrollLeft).toBeGreaterThan(sideways);
    await userEvent.click(
      screen.getByRole("radiogroup", { name: "View" }).getByRole("radio", { name: "Board" }),
    );
  });

  it("puts a note added from the toolbar by key into the section last clicked, and a Section where clicked, clear of other sections", async () => {
    const board = renderBoard([
      // Below the thread's own card and the places kept for guests' cards.
      { id: "frame", text: "Plan", x: 500, y: 500, section: true, size: { w: 640, h: 420 } },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "frame"), { position: { x: 300, y: 10 } });
    screen.getByRole("button", { name: "Note", exact: true }).element().focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    const note = puts(onChange)[0]!;
    expect(note.x).toBeGreaterThanOrEqual(500);
    expect(note.y).toBeGreaterThanOrEqual(540);
    expect(note.x + 192).toBeLessThanOrEqual(1_140);
    expect(note.y).toBeLessThanOrEqual(920);
    // The section stays selected through the first note, so the next lands in it too.
    await userEvent.keyboard("First");
    screen.getByRole("button", { name: "Note", exact: true }).element().focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(new Set(puts(onChange).map((change) => change.noteId)).size).toBe(2),
    );
    const next = puts(onChange).findLast((change) => change.noteId !== note.noteId)!;
    expect(next.x).toBeGreaterThanOrEqual(500);
    expect(next.y).toBeGreaterThanOrEqual(540);
    expect(next.x + 192).toBeLessThanOrEqual(1_140);
    expect(next.y).toBeLessThanOrEqual(920);

    await userEvent.click(screen.getByRole("button", { name: "Section", exact: true }));
    const layer = screen.container.querySelector<HTMLElement>('[data-board-place="section"]');
    if (layer === null) throw new Error("The Section tool did not wait for a click");
    const frame = screen.container.querySelector('[data-board-item="note:frame"]');
    if (frame === null) throw new Error("The board did not draw the section");
    const over = middleOf(frame);
    const under = layer.getBoundingClientRect();
    await userEvent.click(layer, { position: { x: over.x - under.left, y: over.y - under.top } });
    await expect
      .element(screen.getByRole("textbox", { name: "Section title" }).last())
      .toHaveFocus();
    const added = puts(onChange).at(-1)!;
    const size = added.size ?? { w: 0, h: 0 };
    // Its title would sit against the other's, and its frame over the other's cards.
    expect(
      added.x < 500 + 640 &&
        added.x + size.w > 500 &&
        added.y < 500 + 420 &&
        added.y + size.h > 500,
    ).toBe(false);
  });

  it("gives the board its keys back after a toolbar button is clicked", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    expect(puts(onChange)[0]).toMatchObject({ noteId: "a", x: 4 });
  });

  it("rings the whole board when Tab brings the focus to it, not when a key hands it back", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const ringed = () => surface.hasAttribute("data-board-tabbed");
    surface.focus();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement).not.toBe(surface);
    await userEvent.keyboard("{Tab}");
    await vi.waitFor(() => expect(ringed()).toBe(true));
    expect(document.activeElement).toBe(surface);

    // A new note written and left with Escape gives the board the keys back, without the ring.
    await userEvent.keyboard("n");
    await expect
      .element(screen.getByRole("textbox", { name: "Note", exact: true }).last())
      .toHaveFocus();
    expect(ringed()).toBe(false);
    await userEvent.keyboard("Second{Escape}");
    await vi.waitFor(() => expect(surface.contains(document.activeElement)).toBe(true));
    expect(ringed()).toBe(false);
  });

  it("pastes copies of the copied cards, and a note of text copied elsewhere", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0, color: "blue" }]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const clipboard = new DataTransfer();
    surface.dispatchEvent(
      new ClipboardEvent("copy", { clipboardData: clipboard, bubbles: true, cancelable: true }),
    );
    expect(clipboard.getData("text/plain")).toBe("First");
    surface.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(1));
    expect(puts(onChange)[0]).toMatchObject({ text: "First", color: "blue" });
    expect(puts(onChange)[0]?.noteId).not.toBe("a");

    const elsewhere = new DataTransfer();
    elsewhere.setData("text/plain", "From another app");
    surface.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: elsewhere, bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(puts(onChange)).toHaveLength(2));
    expect(puts(onChange)[1]).toMatchObject({ text: "From another app" });
  });

  it("selects every card and section with Ctrl+A, and moves each once", async () => {
    const board = renderBoard([
      { id: "frame", text: "Plan", x: 600, y: 0, section: true, size: { w: 400, h: 300 } },
      { id: "a", text: "First", x: 640, y: 60 },
      { id: "b", text: "Second", x: 0, y: 400 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 900, y: 600 },
    });
    await userEvent.keyboard("{Control>}a{/Control}");
    // The section, the two notes and the thread's own card.
    await expect.element(screen.getByRole("status")).toHaveTextContent("4 selected");
    await userEvent.keyboard("{ArrowRight}");
    const puts = () =>
      onChange.mock.calls.flatMap(([change]) => (change.type === "note.put" ? [change] : []));
    await vi.waitFor(() =>
      expect(
        puts()
          .map((put) => put.noteId)
          .sort(),
      ).toEqual(["a", "b", "frame"]),
    );
    expect(puts()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ noteId: "frame", x: 604 }),
        expect.objectContaining({ noteId: "a", x: 644 }),
      ]),
    );
  });

  it("keeps a card's resize grips on its edges and corners, so a press just beside it is the board's", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    await using screen = await board.screen;
    const note = screen.container.querySelector('[data-board-item="note:a"]');
    if (note === null) throw new Error("The board did not draw the note");
    const rect = note.getBoundingClientRect();
    const grip = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest("[data-board-grip]") ?? null;
    expect(grip(rect.right - 3, rect.bottom - 3)).not.toBeNull();
    expect(grip(rect.right + 8, rect.bottom + 8)).toBeNull();
    expect(grip(rect.left - 8, rect.bottom + 8)).toBeNull();
    // Every side and the top corners too, clear of the line grip in a side's middle.
    const quarter = rect.top + rect.height / 4;
    expect(grip(rect.left + 2, rect.top + 2)).not.toBeNull();
    expect(grip(rect.right - 2, quarter)).not.toBeNull();
    expect(grip(rect.left + 2, quarter)).not.toBeNull();
    expect(grip(rect.left + rect.width / 4, rect.top + 2)).not.toBeNull();
    expect(grip(rect.left + rect.width / 4, rect.bottom - 2)).not.toBeNull();
    expect(grip(rect.right + 6, quarter)).toBeNull();
    expect(grip(rect.right - 10, quarter)).toBeNull();
  });

  it("folds a small card's header buttons into one menu", async () => {
    rememberRoomBoardView("compact-test", { x: 0, y: 0, zoom: 0.6 });
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }], "compact-test", {
      onUseNote: () => {},
    });
    await using screen = await board.screen;
    // The board's own agent box keeps its one menu at every size.
    await expect.element(screen.getByRole("button", { name: /^Actions for Note/ })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Use as message" }))
      .not.toBeInTheDocument();
  });
});

describe("RoomBoard faces", () => {
  it("shows an agent's task as the face of whoever brought it, with its kind's mark", async () => {
    const sam = GuestId.make("sam");
    const lee = GuestId.make("lee");
    const joinedAt = "2026-12-01T10:00:00.000Z";
    const picture = `data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="teal"/></svg>',
    )}`;
    const board = renderBoard(
      [
        {
          id: "t",
          text: "Task 1",
          x: 0,
          y: 0,
          kind: "task",
          guestId: sam,
          agent: { boxId: "b", model: "GPT-6-Astra" },
          assignee: { guestId: sam },
        },
        { id: "u", text: "Task 2", x: 300, y: 0, kind: "task", assignee: { guestId: lee } },
      ],
      undefined,
      {
        guests: [
          { id: sam, name: "Sam", joinedAt, imageUrl: picture },
          // A picture that does not load leaves their initial.
          { id: lee, name: "Lee", joinedAt, imageUrl: "data:image/png;base64,AAAA" },
        ],
      },
    );
    await using screen = await board.screen;
    const face = screen.getByRole("img", { name: "Sam's agent, GPT-6-Astra" });
    await expect.element(face).toBeVisible();
    // The words are in its name and on hover, not a line on the card.
    await expect.element(screen.getByText("Sam's agent · GPT-6-Astra")).not.toBeInTheDocument();
    const faceElement = face.element();
    expect(faceElement.querySelector("[data-person-face] img")?.getAttribute("src")).toBe(picture);
    // Imported here: a top-level import of the marks made the 200-slide test below stall.
    const { artAgentFor } = await import("../brand/agentArt");
    expect(faceElement.querySelector("[data-agent-mark] img")?.getAttribute("src")).toBe(
      artAgentFor("codex")?.icon,
    );
    // Who a task is for shows their picture too, and their initial where it does not load.
    const forSam = screen.getByRole("img", { name: "For Sam" }).element();
    expect(forSam.querySelector("img")?.getAttribute("src")).toBe(picture);
    const forLee = screen.getByRole("img", { name: "For Lee" });
    await vi.waitFor(() => expect(forLee.element().querySelector("img")).toBeNull());
    await expect.element(forLee).toHaveTextContent("L");
  });
});

describe("RoomBoard controls", () => {
  it("offers to take a task to the owner's agent only when it is not someone else's", async () => {
    const board = renderBoard(
      [
        { id: "open", text: "Fix login", x: 0, y: 0, kind: "task" },
        { id: "mine", text: "Ship it", x: 300, y: 0, kind: "task", assignee: {} },
        {
          id: "theirs",
          text: "Write docs",
          x: 600,
          y: 0,
          kind: "task",
          assignee: { guestId: GuestId.make("sam") },
        },
      ],
      undefined,
      { onTakeTask: () => {} },
    );
    await using screen = await board.screen;
    // A task's actions are in its menu, not buttons on the card a click could land on.
    await expect
      .element(screen.getByRole("button", { name: "Take it to my agent" }))
      .not.toBeInTheDocument();
    const offered = async (id: string) => {
      const trigger = screen.container.querySelector(
        `[data-board-item="note:${id}"] [aria-label^="Actions for "]`,
      );
      if (!(trigger instanceof HTMLElement)) throw new Error(`No menu on task ${id}`);
      await userEvent.click(trigger);
      await expect.element(page.getByRole("menuitem", { name: "Delete card" })).toBeVisible();
      const take = page.getByRole("menuitem", { name: "Take it to my agent" }).query() !== null;
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
      return take;
    };
    expect([await offered("open"), await offered("mine"), await offered("theirs")]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("offers a pull request only on this person's own agent card, and a teammate's changes to see", async () => {
    const sam = GuestId.make("sam");
    const alex = GuestId.make("alex");
    const joinedAt = "2026-11-09T10:00:00.000Z";
    const turn = (guestId: GuestId, changesUrl?: string) => ({
      id: `run:${guestId}`,
      guestId,
      prompt: "",
      reply: "Done.",
      postedAt: joinedAt,
      code: {
        branch: `${guestId}/login`,
        synced: true,
        ahead: 0,
        behind: 0,
        ...(changesUrl === undefined ? {} : { changesUrl }),
      },
    });
    const changesUrl = "https://github.com/acme/app/compare/alex/login";
    const onOpenPullRequest = vi.fn();
    await using screen = await render(
      <RoomLiveContext value={createRoomLiveStore()}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            guests: [
              { id: sam, name: "Sam", joinedAt },
              { id: alex, name: "Alex", joinedAt },
            ],
            turns: [turn(sam), turn(alex, changesUrl)],
            board: { positions: {}, notes: [], edges: [] },
          }}
          cloud={{ agents: true }}
          online={[]}
          messages={[]}
          viewer={sam}
          ownerName={undefined}
          cursorLayer={null}
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={undefined}
          onUseNote={undefined}
          onOpenPullRequest={onOpenPullRequest}
        />
      </RoomLiveContext>,
      { container: sizedContainer() },
    );
    const cardOf = (text: string) =>
      screen.getByText(text).element().closest("[data-board-item]")?.textContent ?? "";
    await expect.element(screen.getByText("Alex's agent")).toBeVisible();
    expect(cardOf("Open pull request")).toContain("Your agent");
    expect(cardOf("See changes")).toContain("Alex's agent");
    const link = screen.getByText("See changes").element().closest("a");
    expect([link?.getAttribute("href"), link?.target]).toEqual([changesUrl, "_blank"]);
    await userEvent.click(screen.getByText("Open pull request"));
    expect(onOpenPullRequest).toHaveBeenCalledOnce();
  });

  it("says why Page is off on a board that holds all the pages it can", async () => {
    const board = renderBoard(
      Array.from({ length: ROOM_BOARD_MAX_ARTIFACTS }, (_, index) => ({
        id: `art${index}`,
        text: "",
        x: index * 400,
        y: 0,
        kind: "artifact" as const,
      })),
    );
    await using screen = await board.screen;
    const artifact = screen.getByRole("button", { name: "Page", exact: true });
    await expect.element(artifact).toBeDisabled();
    await userEvent.hover(artifact.element().parentElement!);
    await expect
      .element(
        page.getByText(
          `The board holds ${ROOM_BOARD_MAX_ARTIFACTS} pages at most. Delete one to add another.`,
        ),
      )
      .toBeVisible();
  });
});

describe("RoomBoard slides", () => {
  const slide = (id: string, title: string, x: number): RoomBoardNote => ({
    id,
    text: "",
    x,
    y: 100,
    kind: "artifact",
    size: BOARD_SLIDE_CARD_SIZE,
    artifact: { body: newBoardSlide(title), turnId: "t", updatedAt: "2026-11-30T00:00:00.000Z" },
  });

  it("shows slides as numbered tiles that open in the editor, which adds the next slide after the open one, and undoes and redoes adding it", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_100, h: 420 } },
      slide("b", "Who it is for", 540),
      slide("a", "Launch", 32),
    ]);
    await using screen = await board.screen;
    const first = screen.getByRole("group", { name: "Slide 1", exact: true });
    await expect.element(first.getByText("Launch")).toBeVisible();
    await expect
      .element(
        screen.getByRole("group", { name: "Slide 2", exact: true }).getByText("Who it is for"),
      )
      .toBeVisible();
    await userEvent.click(first);
    await userEvent.click(first.getByRole("button", { name: "Edit", exact: true }));
    await expect.element(page.getByRole("heading", { name: "Pitch" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "New slide" }));
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "artifact.write",
          body: expect.stringContaining('content="slide"'),
        }),
      ),
    );
    const puts = board.onChange.mock.calls
      .map(([change]) => change)
      .filter((change) => change.type === "note.put");
    // The new slide takes the second place; the second moves on to a new row, the section
    // growing to hold it.
    expect(
      puts.find((change) => change.kind === "artifact" && change.noteId !== "b"),
    ).toMatchObject({
      x: 540,
      y: 100,
    });
    expect(puts.find((change) => change.noteId === "b")).toMatchObject({
      x: 32,
      y: 100 + BOARD_SLIDE_CARD_SIZE.h + 24,
    });
    expect(puts.find((change) => change.noteId === "deck")).toMatchObject({
      size: { w: 1_100, h: 100 + BOARD_SLIDE_CARD_SIZE.h * 2 + 24 + 32 - 40 },
    });

    // The editor's Undo takes the board's step back; its Redo puts the slide back with its page.
    const added = puts.find((change) => change.kind === "artifact" && change.noteId !== "b");
    await userEvent.click(page.getByRole("button", { name: "Undo", exact: true }));
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: added?.noteId }),
    );
    await userEvent.click(page.getByRole("button", { name: "Redo", exact: true }));
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: "artifact.write", noteId: added?.noteId }),
      ),
    );
  });

  it("leaves the board where it was while a slide is added in the editor", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_100, h: 420 } },
      slide("a", "Launch", 32),
      slide("b", "Who it is for", 540),
    ]);
    await using screen = await board.screen;
    const firstAt = () => {
      const rect = screen.container
        .querySelector('[data-board-item="note:a"]')!
        .getBoundingClientRect();
      return [Math.round(rect.x), Math.round(rect.y)];
    };
    const second = screen.getByRole("group", { name: "Slide 2", exact: true });
    await userEvent.click(second);
    await userEvent.click(second.getByRole("button", { name: "Edit", exact: true }));
    await expect.element(page.getByRole("heading", { name: "Pitch" })).toBeVisible();
    const before = firstAt();
    // The third slide starts a row below the view: the board does not move to it unseen.
    await userEvent.click(page.getByRole("button", { name: "New slide" }));
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", kind: "artifact", x: 32 }),
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.element(page.getByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(firstAt()).toEqual(before);
  });

  it("closes a deck gap when a slide card is deleted on the board, one undo bringing it back", async () => {
    await using _viewport = await boardSizedViewport(1_600, 800);
    const body = slideLayoutPage("title-body", "night");
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_600, h: 420 } },
      slide("a", "Launch", 32),
      {
        ...slide("b", "Who it is for", 540),
        artifact: { body, turnId: "t", updatedAt: "2026-11-30T00:00:00.000Z" },
      },
      slide("c", "Plan", 1_048),
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const card = screen.container.querySelector('[data-board-item="note:b"] > div');
    if (card === null) throw new Error("The board did not draw slide b");
    await userEvent.click(card);
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.remove", noteId: "b" }),
    );
    expect(onChange.mock.calls.map(([change]) => change)).toEqual([
      { type: "note.remove", noteId: "b" },
      expect.objectContaining({ type: "note.put", noteId: "c", x: 540, y: 100 }),
    ]);

    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ type: "artifact.write" })),
    );
    expect(onChange.mock.calls.slice(2).map(([change]) => change)).toEqual([
      expect.objectContaining({ type: "note.put", noteId: "c", x: 1_048, y: 100 }),
      expect.objectContaining({ type: "note.put", noteId: "b", x: 540, y: 100 }),
      expect.objectContaining({ type: "artifact.write", noteId: "b", body }),
    ]);

    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(7));
    expect(onChange.mock.calls.at(-2)?.[0]).toEqual({ type: "note.remove", noteId: "b" });
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toEqual(
        expect.objectContaining({ type: "artifact.write", noteId: "b", body }),
      ),
    );
  });

  it("leaves a paste or copy in the slide editor to the editor, not the board behind it", async () => {
    await using _viewport = await boardSizedViewport(1_600, 900);
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_600, h: 420 } },
      slide("a", "Launch", 32),
      slide("b", "Plan", 540),
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const second = screen.getByRole("group", { name: "Slide 2", exact: true });
    await userEvent.click(second);
    await userEvent.click(second.getByRole("button", { name: "Edit", exact: true }));
    const doneButton = page.getByRole("button", { name: "Done" });
    await expect.element(doneButton).toBeVisible();
    const inEditor = doneButton.element();
    const copied = new DataTransfer();
    inEditor.dispatchEvent(
      new ClipboardEvent("copy", { clipboardData: copied, bubbles: true, cancelable: true }),
    );
    expect(copied.getData("text/plain")).toBe("");
    const words = new DataTransfer();
    words.setData("text/plain", "Words from the slide");
    inEditor.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: words, bubbles: true, cancelable: true }),
    );
    await userEvent.click(doneButton);
    await expect.element(doneButton).not.toBeInTheDocument();

    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    // The board takes the keys, not the button that opened the editor.
    await vi.waitFor(() => expect(document.activeElement).toBe(surface));
    const later = new DataTransfer();
    later.setData("text/plain", "On the board");
    surface.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: later, bubbles: true, cancelable: true }),
    );
    const notes = () =>
      onChange.mock.calls.flatMap(([change]) =>
        change.type === "note.put" && change.kind === undefined ? [change.text] : [],
      );
    await vi.waitFor(() => expect(notes()).toHaveLength(1));
    expect(notes()).toEqual(["On the board"]);
  });

  it("brings a PowerPoint file dropped on the board in as a new section of slides, one undo taking it all back", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([]);
    const { onChange } = board;
    await using screen = await board.screen;
    const words = (text: string) =>
      textBox(
        2,
        "Words",
        xfrm(0, 0, 6_096_000, 1_000_000),
        `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`,
      );
    const zip = zipOf([{ tree: words("Hello") }, { tree: words("Goodbye") }]);
    const data = new DataTransfer();
    data.items.add(new File([await zip.generateAsync({ type: "blob" })], "Q4 plan.pptx"));
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    for (const type of ["dragover", "drop"]) {
      surface.dispatchEvent(
        new DragEvent(type, {
          dataTransfer: data,
          bubbles: true,
          cancelable: true,
          clientX: 400,
          clientY: 300,
        }),
      );
    }
    await expect
      .element(
        page
          .getByRole("region", { name: "Bring in a deck" })
          .getByText("Added 2 slides from Q4 plan"),
      )
      .toBeVisible();
    const changes = onChange.mock.calls.map(([change]) => change);
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "note.put", section: true, text: "Q4 plan" }),
        expect.objectContaining({ type: "artifact.write", body: expect.stringContaining("Hello") }),
        expect.objectContaining({
          type: "artifact.write",
          body: expect.stringContaining("Goodbye"),
        }),
      ]),
    );
    const added = changes.flatMap((change) => (change.type === "note.put" ? [change.noteId] : []));
    expect(added).toHaveLength(3);

    surface.focus();
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(
        onChange.mock.calls.flatMap(([change]) =>
          change.type === "note.remove" ? [change.noteId] : [],
        ),
      ).toEqual(expect.arrayContaining(added)),
    );

    const undone = onChange.mock.calls.length;
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await vi.waitFor(() => {
      const redone = onChange.mock.calls.slice(undone).map(([change]) => change);
      expect(redone).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: "note.put", section: true, text: "Q4 plan" }),
          expect.objectContaining({
            type: "artifact.write",
            body: expect.stringContaining("Hello"),
          }),
          expect.objectContaining({
            type: "artifact.write",
            body: expect.stringContaining("Goodbye"),
          }),
        ]),
      );
      expect(
        redone.filter((change) => change.type === "note.put" && change.slide === true),
      ).toHaveLength(2);
    });
  });

  it("opens the layout picker beside Add slide, adding the pick at the end in the deck's theme", async () => {
    await using _viewport = await boardSizedViewport(1_600, 900);
    const themed = (id: string, title: string, x: number): RoomBoardNote => ({
      ...slide(id, title, x),
      artifact: {
        body: slideLayoutPage("title", "night"),
        turnId: "t",
        updatedAt: "2026-11-30T00:00:00.000Z",
      },
    });
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_600, h: 420 } },
      themed("a", "Launch", 32),
      themed("b", "Who it is for", 540),
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const card = screen.container.querySelector('[data-board-item="note:b"]');
    if (!(card instanceof HTMLElement)) throw new Error("The board did not draw slide b");
    await userEvent.hover(card);
    const arrow = card.querySelector('[aria-label="New slide from a layout"]');
    if (!(arrow instanceof HTMLElement))
      throw new Error("The board did not draw the layouts arrow");
    await userEvent.click(arrow);
    await expect.element(page.getByRole("dialog", { name: "New slide" })).toBeVisible();

    await userEvent.click(page.getByRole("button", { name: "Blank" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "artifact.write",
          body: slideLayoutPage("blank", "night", "plain"),
        }),
      ),
    );
    const added = onChange.mock.calls
      .map(([change]) => change)
      .find((change) => change.type === "note.put" && change.kind === "artifact");
    expect(added).toMatchObject({ x: 1_044, y: 100 });
  });

  it("loads only the slides near the view of a 200-slide board, and at most 40 zoomed out", async () => {
    await using _viewport = await boardSizedViewport();
    const slides = Array.from({ length: 200 }, (_, index) => ({
      ...slide(`s${index}`, `Slide ${index + 1}`, (index % 20) * (BOARD_SLIDE_CARD_SIZE.w + 24)),
      y: Math.floor(index / 20) * (BOARD_SLIDE_CARD_SIZE.h + 24),
    }));
    const liveAt = async (zoom: number, live: number) => {
      const key = `slides-test:zoom-${zoom}`;
      rememberRoomBoardView(key, { x: 0, y: 0, zoom });
      await using screen = await renderBoard(slides, key).screen;
      const frames = () => screen.container.querySelectorAll("iframe[title^='Slide']").length;
      const standIns = () =>
        screen.container.querySelectorAll("[role='img'][aria-label^='Slide']").length;
      await vi.waitFor(() => expect(frames() + standIns()).toBe(200));
      // They start a few at a time, and every card is one or the other throughout.
      await vi.waitFor(() => expect(frames()).toBe(live));
      expect(frames() + standIns()).toBe(200);
    };
    // Within one screen of the view at full size: the first 4 columns of 5 rows.
    await liveAt(1, 20);
    await liveAt(0.5, 40);
    await liveAt(0.2, 40);
  });
});

describe("RoomBoard presenting slides", () => {
  const slide = (id: string, title: string, x: number): RoomBoardNote => ({
    id,
    text: "",
    x,
    y: 100,
    kind: "artifact",
    size: BOARD_SLIDE_CARD_SIZE,
    artifact: { body: newBoardSlide(title), turnId: "t", updatedAt: "2026-11-30T00:00:00.000Z" },
  });

  it("opens Present at the slide a link names, and leaving shows the board with the link gone", async () => {
    using _address = visit("/?present=b");
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_100, h: 420 } },
      slide("a", "Launch", 32),
      slide("b", "Who it is for", 540),
    ]);
    await using _screen = await board.screen;
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await expect.element(view.getByText(/^2 \/ 2/)).toBeInTheDocument();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(view.getByText(/^1 \/ 2/)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(view).not.toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("gives Present from the slide editor the keys, not what opened the editor", async () => {
    await using _viewport = await boardSizedViewport(1_600, 900);
    // A real click may take the test page full screen.
    using _windowed = vi.spyOn(document, "fullscreenEnabled", "get").mockReturnValue(false);
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_600, h: 420 } },
      slide("a", "Launch", 32),
      slide("b", "Who it is for", 540),
    ]);
    await using screen = await board.screen;
    const first = screen.getByRole("group", { name: "Slide 1", exact: true });
    await userEvent.click(first);
    await userEvent.click(first.getByRole("button", { name: "Edit", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Present", exact: true }));
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await expect.element(view).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(view).not.toBeInTheDocument();
  });
});

describe("RoomBoard notes and agents", () => {
  it("says which notes an agent is done with, and arms one to go again only when asked", async () => {
    const at = "2026-11-13T10:00:00.000Z";
    const board = renderBoard(
      [
        { id: "fix", text: "Bigger title", x: 0, y: 0 },
        { id: "new", text: "Dark mode", x: 260, y: 0 },
      ],
      undefined,
      {
        edges: [
          { id: "fix>thread", from: "note:fix", to: "card:thread", sentAt: at, doneAt: at },
          { id: "new>thread", from: "note:new", to: "card:thread" },
        ],
      },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const standing = (id: string) =>
      screen.container
        .querySelector(`[data-board-item="note:${id}"] [data-note-agent]`)
        ?.getAttribute("data-note-agent");
    await vi.waitFor(() => expect(standing("fix")).toBe("done"));
    expect(standing("new")).toBe("going");
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Not fixed, send again" }));
    await vi.waitFor(() =>
      expect(onChange.mock.calls).toEqual([[{ type: "edge.resend", edgeId: "fix>thread" }]]),
    );
  });
});

describe("RoomBoard ask for a page", () => {
  it("adds an empty page beside the notes and writes the prompt in, sending nothing", async () => {
    await using _viewport = await boardSizedViewport();
    const onPromptBox = vi.fn(async () => true);
    const board = renderBoard(
      [
        { id: "a", text: "Idea one", x: 0, y: 0 },
        { id: "b", text: "Idea two", x: 260, y: 0 },
        { id: "box", text: "Review", x: 700, y: 0, kind: "thread" },
      ],
      undefined,
      { onPromptBox },
    );
    await using screen = await board.screen;
    await userEvent.keyboard("{Shift>}");
    for (const id of ["a", "b"]) {
      const header = screen.container.querySelector(`[data-board-item="note:${id}"] > div`);
      if (header === null) throw new Error(`The board did not draw note ${id}`);
      await userEvent.click(header);
    }
    await userEvent.keyboard("{/Shift}");
    await userEvent.keyboard("{Alt>}a{/Alt}");
    await userEvent.click(page.getByRole("button", { name: "Write a page from these" }));
    await expect
      .element(page.getByRole("textbox", { name: "What to ask" }))
      .toHaveValue("Write this page from the cards I sent.");
    expect(board.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ type: "note.put", kind: "artifact" }),
    );
    expect(onPromptBox).not.toHaveBeenCalled();
  });
});

describe("RoomBoard lines", () => {
  it("selects a line between two cards that sit close together", async () => {
    const board = render(
      // Its own live store, as a room has.
      <RoomLiveContext value={createRoomLiveStore()}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            board: {
              positions: {},
              // Clear of the room thread's card, whose spot the notes' height reaches from y 0.
              notes: [
                { id: "a", text: "First", x: 0, y: -200 },
                { id: "b", text: "Second", x: 212, y: -200 },
              ],
              edges: [{ id: "line", from: "note:a", to: "note:b" }],
            },
          }}
          online={[]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={null}
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={undefined}
          onUseNote={undefined}
        />
      </RoomLiveContext>,
      { container: sizedContainer() },
    );
    await using screen = await board;
    const rectOf = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element.getBoundingClientRect();
    };
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    const a = rectOf("a");
    await userEvent.click(surface, {
      position: {
        x: (a.right + rectOf("b").left) / 2 - under.left,
        y: (a.top + a.bottom) / 2 - under.top,
      },
    });
    await expect.element(screen.getByRole("button", { name: "Delete line" })).toBeVisible();
  });

  it("draws a line by keyboard: Enter or Space on cards with the Line tool, or Enter on a card's grip", async () => {
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: -200 },
      { id: "b", text: "Second", x: 300, y: -200 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const controlIn = (id: string, selector: string) => {
      const element = screen.container.querySelector<HTMLElement>(
        `[data-board-item="note:${id}"] ${selector}`,
      );
      if (element === null) throw new Error(`Note ${id} has no ${selector}`);
      return element;
    };
    const lines = () =>
      onChange.mock.calls.flatMap(([change]) => (change.type === "edge.put" ? [change] : []));
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    if (!(surface instanceof HTMLElement)) throw new Error("No board");
    const second = screen.getByText(/the card it points to/);

    surface.focus();
    await userEvent.keyboard("l");
    await expect.element(screen.getByText(/the line starts from/)).toBeVisible();
    controlIn("a", "button:not([data-board-link])").focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(second).toBeVisible();
    controlIn("b", "button:not([data-board-link])").focus();
    await userEvent.keyboard(" ");
    await vi.waitFor(() => expect(lines()).toHaveLength(1));
    expect(lines()[0]).toMatchObject({ from: "note:a", to: "note:b" });
    await expect.element(second).not.toBeInTheDocument();

    controlIn("b", "[data-board-link]").focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(second).toBeVisible();
    controlIn("a", "[data-board-link]").focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(lines()).toHaveLength(2));
    expect(lines()[1]).toMatchObject({ from: "note:b", to: "note:a" });
    expect(onChange.mock.calls.every(([change]) => change.type === "edge.put")).toBe(true);
  });

  it("draws a line by dragging from one card to another with the Line tool", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: -500, size: { w: 192, h: 144 } },
      { id: "b", text: "Second", x: 400, y: -500, size: { w: 192, h: 144 } },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    const middle = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      const rect = element.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    let before = "";
    await vi.waitFor(() => {
      const now = JSON.stringify(
        screen.container
          .querySelector(`[data-board-item="note:a"]`)
          ?.getBoundingClientRect()
          .toJSON(),
      );
      const stable = now === before;
      before = now;
      expect(stable).toBe(true);
    });
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    if (!(surface instanceof HTMLElement)) throw new Error("No board");
    surface.focus();
    await userEvent.keyboard("l");
    await expect.element(screen.getByText(/the line starts from/)).toBeVisible();
    const from = middle("a");
    const to = middle("b");
    await commands.mouse([
      { type: "down", ...from },
      { type: "move", x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
      { type: "move", ...to },
      { type: "up", ...to },
    ]);
    await vi.waitFor(() =>
      expect(onChange.mock.calls.map(([change]) => change)).toEqual([
        expect.objectContaining({ type: "edge.put", from: "note:a", to: "note:b" }),
      ]),
    );
    await expect.element(screen.getByText(/the line starts from/)).not.toBeInTheDocument();

    surface.focus();
    await userEvent.keyboard("l");
    const under = surface.getBoundingClientRect();
    const pick = (at: { readonly x: number; readonly y: number }) => ({
      x: at.x - under.left,
      y: at.y - under.top,
    });
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: pick(to),
    });
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: pick(from),
    });
    await vi.waitFor(() =>
      expect(onChange.mock.calls.map(([change]) => change)).toEqual([
        expect.objectContaining({ type: "edge.put", from: "note:a", to: "note:b" }),
        expect.objectContaining({ type: "edge.put", from: "note:b", to: "note:a" }),
      ]),
    );
  });

  it("keeps focus on the board after closing or deleting a line from its menu", async () => {
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: -200 },
        { id: "b", text: "Second", x: 212, y: -200 },
      ],
      undefined,
      { edges: [{ id: "line", from: "note:a", to: "note:b" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const clickLine = async () => {
      const rectOf = (id: string) => {
        const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
        if (element === null) throw new Error(`The board did not draw note ${id}`);
        return element.getBoundingClientRect();
      };
      const under = surface.element().getBoundingClientRect();
      const a = rectOf("a");
      await userEvent.click(surface, {
        position: {
          x: (a.right + rectOf("b").left) / 2 - under.left,
          y: (a.top + a.bottom) / 2 - under.top,
        },
      });
    };

    const toolbar = screen.getByRole("toolbar", { name: "Line" });
    await clickLine();
    await expect.element(toolbar).toHaveFocus();
    // The toolbar takes the keys, but no button in it is focused, so no tooltip shows.
    await expect.element(screen.getByText("Delete line")).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("button", { name: "Delete line" }))
      .not.toBeInTheDocument();
    await expect.element(surface).toHaveFocus();

    await clickLine();
    await expect.element(toolbar).toHaveFocus();
    await userEvent.keyboard("{Tab}");
    await expect.element(screen.getByRole("button", { name: "Curved" })).toHaveFocus();
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "edge.remove", edgeId: "line" }),
    );
    await expect.element(surface).toHaveFocus();
  });

  it("writes a line's label from its toolbar or a double-click: Enter keeps it, Escape does not", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: -200 },
        { id: "b", text: "Second", x: 420, y: -200 },
      ],
      undefined,
      { edges: [{ id: "line", from: "note:a", to: "note:b" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const rectOf = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element.getBoundingClientRect();
    };
    const under = surface.element().getBoundingClientRect();
    const a = rectOf("a");
    await userEvent.click(surface, {
      position: {
        x: (a.right + rectOf("b").left) / 2 - under.left,
        y: (a.top + a.bottom) / 2 - under.top,
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Add label" }));
    const field = screen.getByRole("textbox", { name: "Line label" });
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("Then{Enter}");
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "edge.label", edgeId: "line", label: "Then" }),
    );
    const label = screen.getByText("Then", { exact: true });
    await expect.element(label).toBeVisible();
    // The line stays selected, its controls taking the keys again.
    await expect.element(screen.getByRole("toolbar", { name: "Line" })).toHaveFocus();

    // A double-click on the label itself, as it is drawn over the line, edits it.
    const pill = label.element().getBoundingClientRect();
    const spot = { x: pill.left + pill.width / 2, y: pill.top + pill.height / 2 };
    expect(document.elementFromPoint(spot.x, spot.y)).toBe(label.element());
    await userEvent.dblClick(surface, {
      position: { x: spot.x - under.left, y: spot.y - under.top },
    });
    await expect.element(screen.getByRole("textbox", { name: "Line label" })).toHaveValue("Then");
    await userEvent.keyboard(" later{Escape}");
    await expect
      .element(screen.getByRole("textbox", { name: "Line label" }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByText("Then", { exact: true })).toBeVisible();
    expect(onChange.mock.calls.filter(([change]) => change.type === "edge.label")).toHaveLength(1);
  });

  it("selects the lines between the cards a drag box picks, and a line with Shift, and deletes them", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 100, y: 100 },
        { id: "b", text: "Second", x: 400, y: 100 },
        { id: "c", text: "Third", x: 100, y: 420 },
      ],
      undefined,
      {
        edges: [
          { id: "ab", from: "note:a", to: "note:b" },
          { id: "bc", from: "note:b", to: "note:c" },
        ],
      },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const rectOf = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element.getBoundingClientRect();
    };
    const stroke = (id: string) =>
      screen.container
        .querySelector(`g[data-line-id="${id}"] path[marker-end]`)
        ?.getAttribute("stroke");
    const a = rectOf("a");
    const b = rectOf("b");
    await commands.mouse([
      { type: "down", x: a.left - 24, y: a.top - 24 },
      { type: "move", x: b.right + 24, y: b.bottom + 24 },
      { type: "up", x: b.right + 24, y: b.bottom + 24 },
    ]);
    await vi.waitFor(() => {
      expect(stroke("ab")).toBe("var(--color-primary)");
      expect(stroke("bc")).not.toBe("var(--color-primary)");
    });
    // Shift and a click on a line adds it, keeping the cards and the line already picked.
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    const bc = screen.container.querySelector<SVGPathElement>('path[data-board-edge="bc"]');
    const matrix = bc?.getScreenCTM();
    if (bc === null || matrix === null || matrix === undefined) {
      throw new Error("The board did not draw the line");
    }
    const middle = bc.getPointAtLength(bc.getTotalLength() / 2).matrixTransform(matrix);
    await userEvent.click(surface, {
      position: { x: middle.x - under.left, y: middle.y - under.top },
      modifiers: ["Shift"],
    });
    await vi.waitFor(() => expect(stroke("bc")).toBe("var(--color-primary)"));
    expect(stroke("ab")).toBe("var(--color-primary)");
    await expect.element(screen.getByRole("status")).toHaveTextContent("5 selected");
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() => {
      const sent = onChange.mock.calls.map(([change]) =>
        change.type === "edge.remove"
          ? `line ${change.edgeId}`
          : change.type === "note.remove"
            ? `note ${change.noteId}`
            : change.type,
      );
      expect(sent.toSorted()).toEqual(["line ab", "line bc", "note a", "note b"]);
    });
  });

  it("deletes the selected cards and lines only once confirmed", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      [
        {
          id: "a",
          text: "First",
          x: 100,
          y: 100,
          kind: "artifact",
          artifact: { body: "# First", turnId: "t", updatedAt: "" },
        },
        { id: "b", text: "Second", x: 100, y: 540 },
        { id: "c", text: "Third", x: 650, y: 540 },
      ],
      undefined,
      { edges: [{ id: "bc", from: "note:b", to: "note:c" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const header = screen.container.querySelector('[data-board-item="note:a"] > div');
    const line = screen.container.querySelector<SVGPathElement>('path[data-board-edge="bc"]');
    const matrix = line?.getScreenCTM();
    if (header === null || line === null || matrix == null)
      throw new Error("The board did not draw the card and line");
    await userEvent.click(header);
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    const middle = line.getPointAtLength(line.getTotalLength() / 2).matrixTransform(matrix);
    await userEvent.click(surface, {
      position: { x: middle.x - under.left, y: middle.y - under.top },
      modifiers: ["Shift"],
    });
    await userEvent.keyboard("{Delete}");
    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect.element(dialog).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.keyboard("{Delete}");
    await userEvent.click(dialog.getByRole("button", { name: "Delete", exact: true }));
    await vi.waitFor(() =>
      expect(onChange.mock.calls.flat()).toEqual([
        { type: "edge.remove", edgeId: "bc" },
        { type: "note.remove", noteId: "a" },
      ]),
    );
  });

  it("lets go of the earlier selection when the Page or Link tool adds a card", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    await using screen = await board.screen;
    const first = screen.container.querySelector('[data-board-item="note:a"] > div')!;
    await userEvent.click(first);
    await expect.element(screen.getByText("1 selected")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Page", exact: true }));
    await expect.element(screen.getByText("1 selected")).not.toBeInTheDocument();

    await userEvent.click(first);
    await expect.element(screen.getByText("1 selected")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await userEvent.keyboard("https://example.com{Enter}");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", kind: "link" }),
      ),
    );
    await expect.element(screen.getByText("1 selected")).not.toBeInTheDocument();
  });

  it("focuses the link field when it opens, and Escape closes it back to the board", async () => {
    const board = renderBoard([{ id: "a", text: "First", x: 0, y: 0 }]);
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    const field = screen.getByRole("textbox", { name: "Link" });
    await expect.element(field).toBeVisible();
    await vi.waitFor(() => {
      if (document.activeElement !== field.element()) {
        throw new Error("the link field is not focused");
      }
    });
    await userEvent.keyboard("{Escape}");
    await expect.element(field).not.toBeInTheDocument();
    await vi.waitFor(() => {
      const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
      if (document.activeElement !== surface) throw new Error("the board is not focused");
    });
  });

  it("types a link into the open link bar after a click on the board, never into shortcuts", async () => {
    const board = renderBoard([]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    const field = screen.getByRole("textbox", { name: "Link" });
    await expect.element(field).toHaveFocus();
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.click(surface, { position: { x: 300, y: 300 } });
    await expect.element(field).toBeVisible();
    await userEvent.keyboard("https://example.com{Enter}");
    await vi.waitFor(() =>
      expect(onChange.mock.calls.map(([change]) => change)).toEqual([
        expect.objectContaining({ type: "note.put", kind: "link", url: "https://example.com" }),
      ]),
    );
    expect(screen.container.textContent).not.toContain("Hand tool");
  });

  it("closes the link bar with a second click on the empty board", async () => {
    const board = renderBoard([]);
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    const field = screen.getByRole("textbox", { name: "Link" });
    await expect.element(field).toHaveFocus();
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.click(surface, { position: { x: 300, y: 300 } });
    await expect.element(field).toBeVisible();
    await userEvent.click(surface, { position: { x: 300, y: 300 } });
    await expect.element(field).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Note" })).toBeVisible();
  });

  it("selects a line 6px off the line, where a card's grip band covers it", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const board = render(
      // Its own live store, as a room has.
      <RoomLiveContext value={createRoomLiveStore()}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            board: {
              positions: {},
              notes: [
                { id: "a", text: "First", x: 0, y: 0, size: { w: 192, h: 144 } },
                { id: "b", text: "Second", x: 300, y: 0, size: { w: 192, h: 144 } },
              ],
              edges: [{ id: "line", from: "note:a", to: "note:b" }],
            },
          }}
          online={[]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={null}
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={undefined}
          onUseNote={undefined}
        />
      </RoomLiveContext>,
      { container: sizedContainer() },
    );
    await using screen = await board;
    const rectOf = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element.getBoundingClientRect();
    };
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    // The board refits as its surface settles; compare successive layouts rather than waiting
    // a fixed time, so the press uses the card's final position.
    let before = "";
    await vi.waitFor(
      () => {
        const now = JSON.stringify(rectOf("a").toJSON());
        const stable = now === before;
        before = now;
        expect(stable).toBe(true);
      },
      { timeout: 5000 },
    );
    const a = rectOf("a");
    const x = a.right + 1;
    const y = (a.top + a.bottom) / 2 + 6;
    // The card's east grip band reaches a couple of px past its edge, over the line's
    // hit path; 6px off the line the press is the line's, never a resize's.
    await userEvent.click(surface, {
      position: {
        x: x - under.left,
        y: y - under.top,
      },
    });
    await expect.element(screen.getByRole("button", { name: "Delete line" })).toBeVisible();
  });

  it("moves a selected line's end to another card by dragging it, as one step to undo", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const board = renderBoard(
      [
        // Clear of the room thread's card, which sits from y 0.
        { id: "a", text: "First", x: 0, y: -500, size: { w: 192, h: 144 } },
        { id: "b", text: "Second", x: 400, y: -500, size: { w: 192, h: 144 } },
        { id: "c", text: "Third", x: 400, y: -250, size: { w: 192, h: 144 } },
      ],
      undefined,
      { edges: [{ id: "line", from: "note:a", to: "note:b", shape: "elbow" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const middle = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    const card = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    // The board refits as its surface settles; press once the cards have stopped moving.
    let before = "";
    await vi.waitFor(() => {
      const now = JSON.stringify(card("a").getBoundingClientRect().toJSON());
      const stable = now === before;
      before = now;
      expect(stable).toBe(true);
    });
    const a = card("a").getBoundingClientRect();
    const b = card("b").getBoundingClientRect();
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    const onLine = {
      x: (a.right + b.left) / 2 - under.left,
      y: (a.top + a.bottom) / 2 - under.top,
    };
    await userEvent.click(surface, { position: onLine });
    await expect.element(screen.getByRole("button", { name: "Delete line" })).toBeVisible();
    // As in FigJam, a click on the selected line keeps it selected.
    await userEvent.click(surface, { position: onLine });
    await expect.element(screen.getByRole("button", { name: "Delete line" })).toBeVisible();
    const handle = document.querySelector('[data-board-line-end="to"]');
    if (handle === null) throw new Error("The selected line shows no handle on its end");
    const grab = middle(handle);
    const drop = middle(card("c"));
    await commands.mouse([
      { type: "down", ...grab },
      { type: "move", x: (grab.x + drop.x) / 2, y: (grab.y + drop.y) / 2 },
      { type: "move", ...drop },
      { type: "up", ...drop },
    ]);
    await vi.waitFor(() =>
      expect(onChange.mock.calls.map(([change]) => change)).toEqual([
        { type: "edge.remove", edgeId: "line" },
        expect.objectContaining({ type: "edge.put", from: "note:a", to: "note:c", shape: "elbow" }),
      ]),
    );
    await expect.element(screen.getByRole("button", { name: "Delete line" })).toBeVisible();

    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(4));
    expect(onChange.mock.calls.slice(2).map(([change]) => change)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "edge.put", edgeId: "line", from: "note:a", to: "note:b" }),
        expect.objectContaining({ type: "edge.remove" }),
      ]),
    );
  });

  it("moves a selected line's end by keyboard: Enter on its handle, then on a card", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: -500, size: { w: 192, h: 144 } },
        { id: "b", text: "Second", x: 400, y: -500, size: { w: 192, h: 144 } },
        { id: "c", text: "Third", x: 400, y: -250, size: { w: 192, h: 144 } },
      ],
      undefined,
      { edges: [{ id: "line", from: "note:a", to: "note:b" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const card = (id: string) => {
      const element = screen.container.querySelector<HTMLElement>(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    let before = "";
    await vi.waitFor(() => {
      const now = JSON.stringify(card("a").getBoundingClientRect().toJSON());
      const stable = now === before;
      before = now;
      expect(stable).toBe(true);
    });
    const a = card("a").getBoundingClientRect();
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    await userEvent.click(surface, {
      position: {
        x: (a.right + card("b").getBoundingClientRect().left) / 2 - under.left,
        y: (a.top + a.bottom) / 2 - under.top,
      },
    });
    await expect.element(screen.getByRole("toolbar", { name: "Line" })).toHaveFocus();
    await userEvent.keyboard("{Tab}{Tab}{Tab}{Tab}{Tab}");
    await expect
      .element(screen.getByRole("button", { name: "Move the line's start" }))
      .toHaveFocus();
    await userEvent.keyboard("{Tab}");
    await expect.element(screen.getByRole("button", { name: "Move the line's end" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByText(/the card it points to/)).toBeVisible();
    card("c").querySelector<HTMLElement>("button:not([data-board-link])")?.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(onChange.mock.calls.map(([change]) => change)).toEqual([
        { type: "edge.remove", edgeId: "line" },
        expect.objectContaining({ type: "edge.put", from: "note:a", to: "note:c" }),
      ]),
    );
    await expect.element(screen.getByRole("toolbar", { name: "Line" })).toHaveFocus();
  });

  it("flips a selected line as a new line, as one step to undo", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const sentAt = "2026-11-01T00:00:00.000Z";
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: -500, size: { w: 192, h: 144 } },
        { id: "b", text: "Second", x: 400, y: -500, size: { w: 192, h: 144 } },
      ],
      undefined,
      {
        edges: [{ id: "line", from: "note:a", to: "note:b", shape: "elbow", sentAt, pinned: true }],
      },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const card = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element.getBoundingClientRect();
    };
    let before = "";
    await vi.waitFor(() => {
      const now = JSON.stringify(card("a").toJSON());
      const stable = now === before;
      before = now;
      expect(stable).toBe(true);
    });
    const a = card("a");
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    await userEvent.click(surface, {
      position: {
        x: (a.right + card("b").left) / 2 - under.left,
        y: (a.top + a.bottom) / 2 - under.top,
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Flip line" }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    const [removed, put] = onChange.mock.calls.map(([change]) => change);
    expect(removed).toEqual({ type: "edge.remove", edgeId: "line" });
    expect(put).toMatchObject({ type: "edge.put", from: "note:b", to: "note:a", shape: "elbow" });
    expect(put).not.toHaveProperty("sentAt");
    expect(put).not.toHaveProperty("pinned");
    await expect.element(screen.getByRole("button", { name: "Flip line" })).toBeVisible();

    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(4));
    expect(onChange.mock.calls.slice(2).map(([change]) => change)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "edge.put", edgeId: "line", from: "note:a", to: "note:b" }),
        expect.objectContaining({ type: "edge.remove" }),
      ]),
    );
  });

  it("draws nothing where a line's end is dropped once someone deleted the line", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: -500, size: { w: 192, h: 144 } },
        { id: "b", text: "Second", x: 400, y: -500, size: { w: 192, h: 144 } },
        { id: "c", text: "Third", x: 400, y: -250, size: { w: 192, h: 144 } },
      ],
      undefined,
      { edges: [{ id: "line", from: "note:a", to: "note:b" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const card = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element;
    };
    const middle = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    let before = "";
    await vi.waitFor(() => {
      const now = JSON.stringify(card("a").getBoundingClientRect().toJSON());
      const stable = now === before;
      before = now;
      expect(stable).toBe(true);
    });
    const a = card("a").getBoundingClientRect();
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    await userEvent.click(surface, {
      position: {
        x: (a.right + card("b").getBoundingClientRect().left) / 2 - under.left,
        y: (a.top + a.bottom) / 2 - under.top,
      },
    });
    const handle = document.querySelector('[data-board-line-end="to"]');
    if (handle === null) throw new Error("The selected line shows no handle on its end");
    const grab = middle(handle);
    const drop = middle(card("c"));
    await commands.mouse([
      { type: "down", ...grab },
      { type: "move", x: (grab.x + drop.x) / 2, y: (grab.y + drop.y) / 2 },
    ]);
    await screen.rerender(board.withEdges([]));
    await commands.mouse([
      { type: "move", ...drop },
      { type: "up", ...drop },
    ]);
    await expect
      .element(screen.getByRole("button", { name: "Delete line" }))
      .not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("puts a moved line back where it was when the room refuses its new end", async () => {
    await using _viewport = await boardSizedViewport();
    using _motion = stillMotion();
    const board = renderBoard(
      [
        { id: "a", text: "First", x: 0, y: -500, size: { w: 192, h: 144 } },
        { id: "b", text: "Second", x: 400, y: -500, size: { w: 192, h: 144 } },
      ],
      undefined,
      {
        edges: [{ id: "line", from: "note:a", to: "note:b", shape: "elbow" }],
        // Someone else's change got there first: the room takes the old line off, not the new one.
        takes: async (change) => !(change.type === "edge.put" && change.edgeId !== "line"),
      },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    const card = (id: string) => {
      const element = screen.container.querySelector(`[data-board-item="note:${id}"]`);
      if (element === null) throw new Error(`The board did not draw note ${id}`);
      return element.getBoundingClientRect();
    };
    let before = "";
    await vi.waitFor(() => {
      const now = JSON.stringify(card("a").toJSON());
      const stable = now === before;
      before = now;
      expect(stable).toBe(true);
    });
    const a = card("a");
    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const under = surface.element().getBoundingClientRect();
    await userEvent.click(surface, {
      position: {
        x: (a.right + card("b").left) / 2 - under.left,
        y: (a.top + a.bottom) / 2 - under.top,
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Flip line" }));
    await vi.waitFor(() =>
      expect(onChange.mock.calls.map(([change]) => change)).toEqual([
        { type: "edge.remove", edgeId: "line" },
        expect.objectContaining({ type: "edge.put", from: "note:b", to: "note:a" }),
        { type: "edge.put", edgeId: "line", from: "note:a", to: "note:b", shape: "elbow" },
      ]),
    );
    await expect.element(screen.getByRole("button", { name: "Flip line" })).toBeVisible();
    expect(document.querySelectorAll("[data-board-line-end]")).toHaveLength(2);
  });
});

describe("RoomBoard link cards", () => {
  it("shows a new link card's buttons inside the card", async () => {
    await using _viewport = await boardSizedViewport();
    // As someone with no agent on the board yet sees it: the longest row of buttons.
    const board = renderBoard(
      [{ id: "site", text: "", x: 80, y: 80, kind: "link", url: "https://example.com/" }],
      undefined,
      { onPromptBox: vi.fn(async () => true), bringAgent: vi.fn(), boxThreadKey: (boxId) => boxId },
    );
    await using screen = await board.screen;
    await expect.element(screen.getByRole("link", { name: "Open" })).toBeVisible();
    const card = screen.container.querySelector('[data-board-item="note:site"]');
    if (card === null) throw new Error("The board did not draw the link card");
    const labelled = [...card.querySelectorAll("a, button")].filter(
      (control) => control.textContent.trim() !== "",
    );
    expect(labelled.length).toBeGreaterThan(0);
    for (const control of labelled) {
      expect(control.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        card.getBoundingClientRect().bottom,
      );
    }
  });

  it("zooms in to a shown page's card when its cover is clicked from far out", async () => {
    await using _viewport = await boardSizedViewport();
    rememberRoomBoardView("embed-test:far", { x: 0, y: 0, zoom: 0.3 });
    const board = renderBoard(
      [
        {
          id: "page",
          text: "",
          x: 900,
          y: 600,
          kind: "link",
          url: "https://example.com/",
          framed: true,
        },
      ],
      "embed-test:far",
    );
    await using screen = await board.screen;
    const cover = screen.getByText("Zoom in to show example.com");
    await expect.element(cover).toBeVisible();
    await userEvent.click(cover);
    await expect.element(screen.getByText("40%")).toBeVisible();
    const card = screen.container.querySelector('[data-board-item="note:page"]');
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    if (card === null) throw new Error("The board did not draw the link card");
    const drawn = card.getBoundingClientRect();
    const area = surface.getBoundingClientRect();
    expect(drawn.left).toBeGreaterThanOrEqual(area.left);
    expect(drawn.right).toBeLessThanOrEqual(area.right);
    expect(drawn.top).toBeGreaterThanOrEqual(area.top);
    expect(drawn.bottom).toBeLessThanOrEqual(area.bottom);
  });

  it("zooms in to an artifact when its cover is clicked from far out", async () => {
    await using _viewport = await boardSizedViewport();
    rememberRoomBoardView("artifact-test:far", { x: 0, y: 0, zoom: 0.3 });
    const board = renderBoard(
      [
        {
          id: "deck",
          text: "",
          x: 900,
          y: 600,
          kind: "artifact",
          artifact: {
            body: "<!doctype html><html><body><h1>Seed deck</h1></body></html>",
            turnId: "turn-1",
            updatedAt: "2026-11-12T10:00:00.000Z",
          },
        },
      ],
      "artifact-test:far",
    );
    await using screen = await board.screen;
    const cover = screen.getByText("Click to interact");
    await expect.element(cover).toBeVisible();
    await userEvent.click(cover);
    await expect.element(screen.getByText("40%")).toBeVisible();
    const card = screen.container.querySelector('[data-board-item="note:deck"]');
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    if (card === null) throw new Error("The board did not draw the artifact");
    const drawn = card.getBoundingClientRect();
    const area = surface.getBoundingClientRect();
    expect(drawn.left).toBeGreaterThanOrEqual(area.left);
    expect(drawn.right).toBeLessThanOrEqual(area.right);
    expect(drawn.top).toBeGreaterThanOrEqual(area.top);
    expect(drawn.bottom).toBeLessThanOrEqual(area.bottom);
    const rail = [...document.querySelectorAll<HTMLElement>('[data-board-chrome="rail"]')].find(
      (element) => element.offsetHeight > element.offsetWidth,
    );
    const left = rail?.getBoundingClientRect().right ?? area.left;
    const top = Math.max(
      area.top,
      ...[...document.querySelectorAll<HTMLElement>('[data-board-chrome="top"]')].map(
        (element) => element.getBoundingClientRect().bottom,
      ),
    );
    const bottom = Math.min(
      area.bottom,
      ...[...document.querySelectorAll<HTMLElement>('[data-board-chrome="bottom"]')].map(
        (element) => element.getBoundingClientRect().top,
      ),
    );
    const centre = middleOf(card);
    expect(Math.abs(centre.x - (left + area.right) / 2)).toBeLessThan(2);
    expect(Math.abs(centre.y - (top + bottom) / 2)).toBeLessThan(2);
  });

  it("opens an artifact's page from the keyboard", async () => {
    const board = renderBoard([
      {
        id: "deck",
        text: "",
        x: 0,
        y: 0,
        kind: "artifact",
        artifact: {
          body: "<!doctype html><html><body><h1>Seed deck</h1></body></html>",
          turnId: "turn-1",
          updatedAt: "2026-11-12T10:00:00.000Z",
        },
      },
    ]);
    await using screen = await board.screen;
    const cover = screen.getByRole("button", { name: "Click to interact" });
    cover.element().focus();
    await expect.element(cover).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(cover).not.toBeInTheDocument();
    expect(screen.container.querySelector("[data-board-embed-cover]")).toBeNull();
  });
});

describe("RoomBoard live drags", () => {
  it("moves a card as someone else drags it, and keeps it where it landed", async () => {
    // Its own store, as a room has: the landing it holds must not reach later tests' boards.
    const live = createRoomLiveStore();
    const board = (x: number, drag: RoomCursor["drag"]) => (
      <RoomLiveContext value={live}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            board: { positions: {}, notes: [{ id: "a", text: "Hi", x, y: 0 }] },
          }}
          online={[]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={
            <RoomCursors
              cursors={drag === undefined ? [] : [{ x: 1, y: 1, drag }]}
              views={undefined}
              guests={[]}
              ownerName="Ann"
            />
          }
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={undefined}
          onUseNote={undefined}
        />
      </RoomLiveContext>
    );
    const items = [{ ref: "note:a", x: 300, y: 0 }];
    await using screen = await render(board(0, { items }), { container: sizedContainer() });
    const note = () => screen.container.querySelector<HTMLElement>('[data-board-item="note:a"]');
    await vi.waitFor(() => expect(note()?.style.transform).toBe("translate(300px, 0px)"));

    // Let go: it stays where it landed after the drag is over, until the board has it there.
    await screen.rerender(board(0, { items, done: true }));
    await screen.rerender(board(0, undefined));
    expect(note()?.style.transform).toBe("translate(300px, 0px)");
    await screen.rerender(board(300, undefined));
    await vi.waitFor(() => expect(note()?.style.transform).toBe(""));
    await vi.waitFor(() => expect(note()?.style.top).toBe("0px"));
    expect(note()?.style.left).toBe("300px");
  });
});

describe("RoomBoard writing together", () => {
  const noteBoard = (
    note: RoomBoardNote,
    sent: Array<RoomBoardChange>,
    live: ReturnType<typeof createRoomLiveStore>,
    cursors: ComponentProps<typeof RoomCursors>["cursors"] = [],
  ) => (
    <RoomLiveContext value={live}>
      <RoomBoard
        title="Launch"
        room={{ messages: [], board: { positions: {}, notes: [note] } }}
        online={[]}
        messages={[]}
        viewer={null}
        ownerName={undefined}
        cursorLayer={
          <RoomCursors
            cursors={cursors}
            views={undefined}
            guests={[
              { id: GuestId.make("ada"), name: "Ada", joinedAt: "2026-12-01T10:00:00.000Z" },
              { id: GuestId.make("cal"), name: "Cal", joinedAt: "2026-12-01T10:00:00.000Z" },
            ]}
            ownerName="Ann"
          />
        }
        onOpenThread={() => {}}
        onOpenReply={() => {}}
        onChange={async (change) => {
          sent.push(change);
          return true;
        }}
        onCursor={() => {}}
        onUseNote={undefined}
      />
    </RoomLiveContext>
  );

  it("keeps typing in a note someone else moves and recolours, and puts neither back", async () => {
    const live = createRoomLiveStore();
    const sent: Array<RoomBoardChange> = [];
    const gamma = { id: "a", text: "Gamma", x: 0, y: 0 };
    await using screen = await render(noteBoard(gamma, sent, live), {
      container: sizedContainer(),
    });
    const field = screen.getByRole("textbox", { name: "Note", exact: true });
    await userEvent.dblClick(field);
    await userEvent.keyboard("{Control>}{End}{/Control} T-start");
    await vi.waitFor(() => expect(sent.at(-1)).toMatchObject({ text: "Gamma T-start" }));
    // Someone else drags it and paints it pink, over the words saved so far.
    await screen.rerender(
      noteBoard({ ...gamma, text: "Gamma T-start", x: 130, color: "pink" }, sent, live),
    );
    const card = () => screen.container.querySelector<HTMLElement>('[data-board-item="note:a"]');
    await vi.waitFor(() => expect(card()?.style.left).toBe("130px"));
    expect(card()?.className).toContain("bg-paint-pink");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard(" after-move");
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 700, y: 600 },
    });
    await vi.waitFor(() => expect(sent.at(-1)).toMatchObject({ text: "Gamma T-start after-move" }));
    expect(card()?.style.left).toBe("130px");
    expect(screen.container.querySelector("[data-board-refused-text]")).toBeNull();
    // Each save keeps the rest as the room has it, so none puts the note back or unpaints it.
    for (const change of sent)
      expect(change).toMatchObject({ keeps: "rest", textWas: expect.any(String) });
    // Undo takes back only the words, leaving the note where they put it, in their colour.
    const typed = sent.length;
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(sent).toHaveLength(typed + 1));
    expect(sent.at(-1)).toMatchObject({ text: "Gamma", x: 130, color: "pink", keeps: "rest" });
    expect(card()?.style.left).toBe("130px");
  });

  it("names everyone typing in a note, one whose text is too long to send among them", async () => {
    const live = createRoomLiveStore();
    const typing = (guestId: string, item: { ref: string; text?: string }) => ({
      guestId: GuestId.make(guestId),
      x: 1,
      y: 1,
      drag: { items: [item] },
    });
    await using screen = await render(
      noteBoard({ id: "a", text: "Hello", x: 0, y: 0 }, [], live, [
        typing("ada", { ref: "note:a", text: "Hello A" }),
        typing("cal", { ref: "note:a" }),
      ]),
      { container: sizedContainer() },
    );
    await expect.element(screen.getByText("Ada and Cal are typing")).toBeVisible();
  });

  it("names who else types in a note, and keeps this person's words when theirs reached the board first", async () => {
    const live = createRoomLiveStore();
    const ada = GuestId.make("ada");
    const sent: Array<RoomBoardChange> = [];
    const onCursor = vi.fn((_presence: BoardPresence) => {});
    const board = (text: string, typing?: string) => (
      <RoomLiveContext value={live}>
        <RoomBoard
          title="Launch"
          room={{ messages: [], board: { positions: {}, notes: [{ id: "a", text, x: 0, y: 0 }] } }}
          online={[]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={
            <RoomCursors
              cursors={
                typing === undefined
                  ? []
                  : [
                      {
                        guestId: ada,
                        x: 1,
                        y: 1,
                        drag: { items: [{ ref: "note:a", text: typing }] },
                      },
                    ]
              }
              views={undefined}
              guests={[{ id: ada, name: "Ada", joinedAt: "2026-12-01T10:00:00.000Z" }]}
              ownerName="Ann"
            />
          }
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async (change, _retry, restored) => {
            sent.push(change);
            // Ada's words reached the board first: text typed over what it said before is refused.
            if (change.type === "note.put" && change.textWas === "Hello") {
              restored?.();
              return false;
            }
            return true;
          }}
          onCursor={onCursor}
          onUseNote={undefined}
        />
      </RoomLiveContext>
    );
    await using screen = await render(board("Hello", "A1"), { container: sizedContainer() });
    await expect.element(screen.getByText("Ada is typing")).toBeVisible();

    const field = screen.getByRole("textbox", { name: "Note", exact: true });
    await userEvent.dblClick(field);
    await userEvent.keyboard("{Control>}a{/Control}C1C2");
    // Refused, it stays on the note as typed, and nobody else sees it as if it were there.
    const alert = screen.getByRole("alert");
    await expect
      .element(alert.getByText("Ada changed this note while you were typing."))
      .toBeVisible();
    await expect.element(field).toHaveValue("C1C2");
    await userEvent.keyboard("C3");
    const typed = () =>
      onCursor.mock.calls.flatMap(([presence]) =>
        (presence.drag?.items ?? []).flatMap((item) => item.text ?? []),
      );
    await vi.waitFor(() => expect(onCursor.mock.lastCall?.[0].drag?.items ?? []).toEqual([]));
    expect(typed()).not.toContain("C1C2C3");

    // Left, the note shows what the board says, and their words wait under it.
    await screen.rerender(board("A1A2", "A1A2"));
    await userEvent.click(screen.getByRole("application", { name: "Board", exact: true }), {
      position: { x: 700, y: 600 },
    });
    await expect.element(field).toHaveValue("A1A2");
    await expect.element(alert.getByText("You wrote: C1C2C3")).toBeVisible();
    const tried = sent.length;
    await screen.rerender(board("A1A2"));
    await expect.element(screen.getByText("Ada is typing")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    await vi.waitFor(() => expect(sent).toHaveLength(tried + 1));
    expect(sent.at(-1)).toMatchObject({ type: "note.put", text: "C1C2C3", textWas: "A1A2" });
    await expect.element(alert).not.toBeInTheDocument();
  });
});

describe("RoomBoard bring everyone here", () => {
  it("asks before going to the view of someone who brought everyone, and Escape stops following", async () => {
    const live = createRoomLiveStore();
    const ada = GuestId.make("ada");
    const guests = [{ id: ada, name: "Ada", joinedAt: "2026-12-01T10:00:00.000Z" }];
    const board = (summons: ReadonlyArray<{ guestId: GuestId; at: number }>) => (
      <RoomLiveContext value={live}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            guests,
            board: { positions: {}, notes: [{ id: "a", text: "Hi", x: 0, y: 0 }] },
          }}
          cloud={{ agents: false }}
          online={[ada]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={
            <RoomCursors
              cursors={[{ guestId: ada, x: 2000, y: 1500 }]}
              views={[{ guestId: ada, x: 2000, y: 1500, zoom: 1 }]}
              summons={summons}
              guests={guests}
              ownerName="Ann"
            />
          }
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={() => {}}
          onUseNote={undefined}
        />
      </RoomLiveContext>
    );
    await using screen = await render(board([{ guestId: ada, at: 1 }]), {
      container: sizedContainer(),
    });
    const ask = screen.getByText("Ada wants to show you something");
    await expect.element(ask).toBeVisible();
    // Nothing moves until they choose: dismissed, the same ask does not come back.
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await expect.element(ask).not.toBeInTheDocument();
    await screen.rerender(board([{ guestId: ada, at: 1 }]));
    await expect.element(ask).not.toBeInTheDocument();

    await screen.rerender(board([{ guestId: ada, at: 2 }]));
    await userEvent.click(screen.getByRole("button", { name: "Go to Ada's view" }));
    await expect.element(ask).not.toBeInTheDocument();
    const stop = screen.getByRole("button", { name: "Stop following", exact: true });
    await expect.element(stop).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(stop).not.toBeInTheDocument();
  });
});

describe("RoomBoard live lines", () => {
  it("bends a line to follow a card someone else is dragging", async () => {
    const live = createRoomLiveStore();
    const board = (drag: RoomCursor["drag"]) => (
      <RoomLiveContext value={live}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            board: {
              positions: {},
              notes: [
                { id: "a", text: "First", x: 0, y: 0 },
                { id: "b", text: "Second", x: 400, y: 0 },
              ],
              edges: [{ id: "line", from: "note:a", to: "note:b" }],
            },
          }}
          online={[]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={
            <RoomCursors
              cursors={drag === undefined ? [] : [{ x: 1, y: 1, drag }]}
              views={undefined}
              guests={[]}
              ownerName="Ann"
            />
          }
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={undefined}
          onUseNote={undefined}
        />
      </RoomLiveContext>
    );
    await using screen = await render(board(undefined), { container: sizedContainer() });
    const line = () =>
      screen.container.querySelector('[data-board-edge="line"]')?.getAttribute("d") ?? "";
    const still = line();
    expect(still).not.toBe("");
    await screen.rerender(board({ items: [{ ref: "note:b", x: 400, y: 300 }] }));
    await vi.waitFor(() => expect(line()).not.toBe(still));
  });

  it("keeps a line still when its cards grow without moving", async () => {
    const live = createRoomLiveStore();
    const board = (h: number) => (
      <RoomLiveContext value={live}>
        <RoomBoard
          title="Launch"
          room={{
            messages: [],
            board: {
              positions: {},
              notes: [
                { id: "a", text: "First", x: 0, y: -400, size: { w: 192, h } },
                { id: "b", text: "Second", x: 400, y: -400, size: { w: 192, h } },
              ],
              edges: [{ id: "line", from: "note:a", to: "note:b" }],
            },
          }}
          online={[]}
          messages={[]}
          viewer={null}
          ownerName={undefined}
          cursorLayer={null}
          onOpenThread={() => {}}
          onOpenReply={() => {}}
          onChange={async () => true}
          onCursor={undefined}
          onUseNote={undefined}
        />
      </RoomLiveContext>
    );
    await using screen = await render(board(144), { container: sizedContainer() });
    // A level line between level cards, unless it is swinging: then its bend points leave the level.
    const heights = () =>
      (screen.container.querySelector('[data-board-edge="line"]')?.getAttribute("d") ?? "")
        .split(/[MC,]/)
        .flatMap((point) => {
          const y = point.trim().split(" ")[1];
          return y === undefined ? [] : [Number(y)];
        });
    await vi.waitFor(() => expect(heights()).toHaveLength(4));
    await screen.rerender(board(320));
    const level = heights();
    expect(level).toHaveLength(4);
    expect(new Set(level).size).toBe(1);
  });
});

describe("RoomBoard note colour", () => {
  it("gives a new note the colour last picked on this device, after a reload", async () => {
    using _stored = {
      [Symbol.dispose]: () => localStorage.removeItem("t3code.roomBoardNoteColor"),
    };
    const first = renderBoard([{ id: "idea", text: "Idea", x: 0, y: 0 }]);
    {
      await using screen = await first.screen;
      await hoverNote(screen.container, "idea");
      await userEvent.click(screen.getByRole("button", { name: "Colour: Yellow" }));
      await userEvent.click(page.getByRole("menuitemradio", { name: "Blue" }));
    }
    const board = renderBoard([]);
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Note", exact: true }));
    const layer = screen.container.querySelector<HTMLElement>('[data-board-place="note"]');
    if (layer === null) throw new Error("The Note tool did not wait for a click");
    await userEvent.click(layer, { position: { x: 400, y: 300 } });
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", color: "blue" }),
      ),
    );
  });
});

describe("RoomBoard command menu", () => {
  it("runs a board command on Enter and closes on Escape, though a new card had the caret", async () => {
    useCommandPaletteStore.setState(useCommandPaletteStore.getInitialState(), true);
    const board = renderBoard([], undefined, { withCommandMenu: true });
    const { onChange } = board;
    await using screen = await board.screen;
    const menu = page.getByTestId("command-palette");
    const input = page.getByPlaceholder("Search commands, projects, and threads...");

    await userEvent.click(screen.getByRole("button", { name: "Note", exact: true }));
    const layer = screen.container.querySelector<HTMLElement>('[data-board-place="note"]');
    if (layer === null) throw new Error("The Note tool did not wait for a click");
    await userEvent.click(layer, { position: { x: 400, y: 300 } });
    // Opened while the new note still holds the caret.
    openCommandPalette({});
    await expect.element(input).toHaveFocus();
    await userEvent.keyboard("Add task");
    await expect.element(input).toHaveValue("Add task");
    await userEvent.keyboard("{Enter}");
    await expect.element(menu).not.toBeInTheDocument();
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", kind: "task" }),
      ),
    );

    openCommandPalette({});
    await expect.element(input).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
  });

  it("adds a template from either board menu and undoes the added cards together", async () => {
    useCommandPaletteStore.setState(useCommandPaletteStore.getInitialState(), true);
    const board = renderBoard([], undefined, { withCommandMenu: true, cloud: { agents: false } });
    await using screen = await board.screen;
    const picker = page.getByRole("dialog", { name: "Add from template" });

    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    const addTemplate = page.getByRole("menuitem", { name: "Add from template…" });
    await expect.element(addTemplate).toBeVisible();
    await userEvent.click(addTemplate);
    await expect.element(picker).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(picker).not.toBeInTheDocument();

    const surface = screen.getByRole("application", { name: "Board", exact: true });
    const changes = (type: string) =>
      board.onChange.mock.calls.filter(([change]) => change.type === type);
    const addAndUndo = async (added: number) => {
      await expect.element(picker).toBeVisible();
      await userEvent.click(picker.getByRole("button", { name: "Brainstorm" }));
      // Undo goes to the board at once, wherever the picker was opened from.
      expect(document.activeElement).toBe(surface.element());
      await userEvent.keyboard("{Control>}z{/Control}");
      await vi.waitFor(() => expect(changes("note.put")).toHaveLength(added));
      await vi.waitFor(() => expect(changes("note.remove")).toHaveLength(added));
    };
    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Add from template…" }));
    await addAndUndo(5);

    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Command menu", exact: false }));
    const search = page.getByPlaceholder("Search commands, projects, and threads...");
    await expect.element(search).toHaveFocus();
    await userEvent.keyboard("Add from template{Enter}");
    await addAndUndo(10);
  });

  it("shows a template wider than the view whole, in the middle of it", async () => {
    const board = renderBoard([], undefined, { cloud: { agents: false } });
    await using screen = await board.screen;
    await userEvent.click(screen.getByRole("button", { name: "Board menu for Launch" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Add from template…" }));
    await userEvent.click(page.getByRole("button", { name: "2×2 priorities" }));
    await vi.waitFor(() =>
      expect(board.onChange.mock.calls.filter(([c]) => c.type === "note.put")).not.toHaveLength(0),
    );
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    await vi.waitFor(() => {
      const view = surface.getBoundingClientRect();
      const cards = [...surface.querySelectorAll("[data-board-item]")].map((card) =>
        card.getBoundingClientRect(),
      );
      const left = Math.min(...cards.map((card) => card.left));
      const right = Math.max(...cards.map((card) => card.right));
      expect(left).toBeGreaterThanOrEqual(view.left);
      expect(right).toBeLessThanOrEqual(view.right);
      // Centred in what the tool rail leaves clear, so within a rail's width of the middle.
      expect(Math.abs((left + right) / 2 - (view.left + view.right) / 2)).toBeLessThan(40);
    });
  });

  it("finds a card off screen with Ctrl+F, and picking it selects it in view", async () => {
    useCommandPaletteStore.setState(useCommandPaletteStore.getInitialState(), true);
    const board = renderBoard(
      [
        { id: "near", text: "Near", x: 0, y: 0 },
        { id: "far", text: "Faraway plan", x: 6000, y: 4000 },
      ],
      undefined,
      { withCommandMenu: true },
    );
    await using screen = await board.screen;
    const input = page.getByPlaceholder("Search commands, projects, and threads...");
    const far = () => {
      const element = screen.container.querySelector<HTMLElement>('[data-board-item="note:far"]');
      if (element === null) throw new Error("The board did not draw the far note");
      return element.getBoundingClientRect();
    };
    const area = screen.getByRole("application", { name: "Board", exact: true });
    await userEvent.click(area, { position: { x: 700, y: 600 } });
    await userEvent.keyboard("{Control>}f{/Control}");
    await expect.element(input).toHaveFocus();
    await userEvent.keyboard("Faraway");
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByText("1 selected")).toBeVisible();
    const shown = area.element().getBoundingClientRect();
    await vi.waitFor(() => {
      expect(far().left).toBeGreaterThanOrEqual(shown.left);
      expect(far().right).toBeLessThanOrEqual(shown.right);
    });
  });
});

describe("RoomBoard card menus", () => {
  it("leads the board's own menu with an agent box, and adds a comment where it was opened", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([]);
    await using screen = await board.screen;
    const area = screen.getByRole("application", { name: "Board", exact: true });
    // The Menu key opens it too.
    area.element().focus();
    await userEvent.keyboard("{ContextMenu}");
    await expect.element(page.getByRole("menuitem").first()).toHaveTextContent("Add agent box");
    await expect.element(page.getByRole("menuitem", { name: "Add comment" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();

    // A spot of open board, clear of the cards a board always has.
    const bounds = area.element().getBoundingClientRect();
    const at = [0.3, 0.5, 0.7]
      .flatMap((fx) =>
        [0.3, 0.5, 0.7].map((fy) => ({ x: bounds.width * fx, y: bounds.height * fy })),
      )
      .find(
        ({ x, y }) => document.elementFromPoint(bounds.left + x, bounds.top + y) === area.element(),
      );
    if (at === undefined) throw new Error("The board has no open spot");
    await area.click({ button: "right", position: at });
    await expect.element(page.getByRole("menuitem").first()).toHaveTextContent("Add agent box");
    await page.getByRole("menuitem", { name: "Add comment" }).click();
    const field = screen.getByRole("textbox", { name: "Comment", exact: true });
    await expect.element(field).toHaveFocus();
    // Its pin is where the menu opened.
    const pin = screen.container.querySelector("[data-board-pin]");
    if (pin === null) throw new Error("The board did not draw the comment");
    const drawn = pin.getBoundingClientRect();
    expect(Math.abs(drawn.left + drawn.width / 2 - bounds.left - at.x)).toBeLessThan(2);
    expect(Math.abs(drawn.top + drawn.height / 2 - bounds.top - at.y)).toBeLessThan(2);
    await userEvent.keyboard("Here?{Enter}");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", kind: "comment", text: "Here?" }),
      ),
    );
  });

  it("undoes making a task from the right-click menu without undoing earlier typing", async () => {
    const board = renderBoard(
      [
        { id: "first", text: "", x: 0, y: 0 },
        { id: "idea", text: "Second idea", x: 300, y: 0 },
      ],
      undefined,
      { cloud: { agents: true } },
    );
    await using screen = await board.screen;
    const first = screen.getByRole("textbox", { name: "Note", exact: true }).first();
    await userEvent.dblClick(first);
    await userEvent.keyboard("Onboarding emails");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ noteId: "first", text: "Onboarding emails" }),
      ),
    );

    const card = screen.getByRole("group", { name: /^Note by .+: Second idea$/ });
    await card.click({ button: "right", position: { x: 12, y: 12 } });
    const makeTask = page.getByRole("menuitem", { name: "Make it a task" });
    await expect.element(makeTask).toBeVisible();
    const menu = page.getByRole("menu").element();
    // Reproduce the browser giving focus back to the editor while the menu closes.
    const closing = menu.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1_000 });
    closing.pause();
    try {
      await makeTask.click();
      expect(screen.getByRole("textbox", { name: "Task", exact: true }).element()).toBeVisible();
      await expect.element(page.elementLocator(menu)).toHaveAttribute("data-closed");
      first.element().focus();
      closing.finish();
      await expect.element(page.elementLocator(menu)).not.toBeInTheDocument();
      await commands.mouse([{ type: "key", key: "Control+z" }]);
    } finally {
      closing.cancel();
    }
    await expect
      .element(screen.getByRole("textbox", { name: "Task", exact: true }))
      .not.toBeInTheDocument();
    await expect.element(first).toHaveValue("Onboarding emails");

    await card.click({ button: "right", position: { x: 12, y: 12 } });
    await page.getByRole("menuitem", { name: "Delete note", exact: true }).click();
    await expect.element(card).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("application", { name: "Board", exact: true }))
      .toHaveFocus();
    await commands.mouse([{ type: "key", key: "Control+z" }]);
    await expect.element(card).toBeVisible();
  });

  it("takes a click on a note's colour and on a reaction", async () => {
    const board = renderBoard([{ id: "idea", text: "Idea", x: 0, y: 0 }]);
    const { onChange } = board;
    await using screen = await board.screen;

    await hoverNote(screen.container, "idea");
    await userEvent.click(screen.getByRole("button", { name: "Colour: Yellow" }));
    await userEvent.click(page.getByRole("menuitemradio", { name: "Green" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "idea", color: "green" }),
      ),
    );
    await expect
      .element(page.getByRole("menuitemradio", { name: "Green" }))
      .not.toBeInTheDocument();

    await hoverNote(screen.container, "idea");
    await userEvent.click(screen.getByRole("button", { name: "Add reaction" }));
    await userEvent.click(page.getByRole("menuitem", { name: "React 👍" }));
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ type: "note.react", noteId: "idea", emoji: "👍" }),
    );
  });

  it("says why a reaction does not land on a full card", async () => {
    const add = vi.spyOn(toastManager, "add");
    const board = renderBoard(
      [
        {
          id: "idea",
          text: "Idea",
          x: 0,
          y: 0,
          reactions: Array.from(
            { length: ROOM_BOARD_MAX_REACTIONS },
            () => ({ emoji: "👀" }) as const,
          ),
        },
      ],
      undefined,
      { takes: async (change) => change.type !== "note.react" },
    );
    await using screen = await board.screen;
    await hoverNote(screen.container, "idea");
    await userEvent.click(screen.getByRole("button", { name: "Add reaction" }));
    await userEvent.click(page.getByRole("menuitem", { name: "React 👍" }));
    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "info",
          title: "No more reactions fit",
          description: "Take one off this card before adding another.",
        }),
      ),
    );
  });
});

describe("RoomBoard header", () => {
  // A cloud board's header as a guest sees it below 62rem, where its sharing is the people's faces
  // and Share. The meeting control is drawn here too, as the board draws it, beside them.
  const cloudHeader = (width: number) => {
    const workshop: BoardWorkshopLink = {
      state: Atom.make<BoardWorkshopState | null>(null).pipe(Atom.keepAlive),
      send: async () => null,
      me: "bea",
      canEdit: true,
      manages: false,
      nameOf: (guestId) => guestId,
    };
    const face = <span className="size-6 rounded-full bg-muted ring-2 ring-background" />;
    return render(
      <AppAtomRegistryProvider>
        <RoomLiveContext value={createRoomLiveStore()}>
          <RoomBoard
            title="Launch plan for the spring campaign"
            backLabel={null}
            cloud={{ agents: true }}
            workshop={workshop}
            suggestions={{
              on: false,
              setOn: () => {},
              status: { kind: "nothing" },
              items: [],
              threadKey: undefined,
              done: () => {},
              clear: () => {},
            }}
            sharingFolds
            sharing={
              <>
                <Button size="sm" variant="ghost" aria-label="Link a meeting to this board">
                  <span className="sr-only @3xl/board:not-sr-only">Link a meeting</span>
                </Button>
                <span className="flex -space-x-1.5">
                  {face}
                  {face}
                  {face}
                </span>
                <Button size="sm">
                  <span className="@max-xl/board:hidden">Share</span>
                </Button>
              </>
            }
            room={{ messages: [], board: { positions: {}, notes: [], edges: [] } }}
            online={[]}
            messages={[]}
            viewer={GuestId.make("bea")}
            ownerName={undefined}
            cursorLayer={null}
            onOpenThread={() => {}}
            onOpenReply={() => {}}
            onChange={vi.fn()}
            onCursor={undefined}
            onUseNote={undefined}
          />
        </RoomLiveContext>
      </AppAtomRegistryProvider>,
      { container: sizedContainer(width, 600) },
    );
  };

  // Down to 656px the views share the title's row; narrower, they take a row of their own.
  it.each([
    [800, true],
    [656, true],
    [640, false],
  ])(
    "lays the header out at %ipx with nothing cut off, the views on the title's row: %s",
    async (width, oneRow) => {
      await using _viewport = await boardSizedViewport();
      await using screen = await cloudHeader(width);
      const views = screen.getByRole("radiogroup", { name: "View" });
      await expect.element(views).toBeVisible();
      const header = screen.container.querySelector<HTMLElement>('[data-board-chrome="top"]');
      const title = screen.container.querySelector<HTMLElement>("header h1");
      if (header === null || title === null) throw new Error("The board drew no header");
      const drawn = (element: Element) => element.getBoundingClientRect();
      const middle = (element: Element) => drawn(element).top + drawn(element).height / 2;
      if (oneRow) {
        expect(Math.abs(middle(views.element()) - middle(title))).toBeLessThanOrEqual(1);
        expect(drawn(header).height).toBeLessThanOrEqual(56);
      } else {
        expect(drawn(views.element()).top).toBeGreaterThanOrEqual(drawn(title).bottom);
      }
      // A long title may trail off; no control may be pushed out of the group that holds it.
      for (const element of [header, ...header.querySelectorAll<HTMLElement>("*")]) {
        if (element.querySelector("button") === null) continue;
        expect(element.scrollWidth, element.outerHTML.slice(0, 120)).toBeLessThanOrEqual(
          element.clientWidth,
        );
      }
    },
  );
});

describe("RoomBoard guide", () => {
  const guideBoard = (sharing: ComponentProps<typeof RoomBoard>["sharing"]) => {
    localStorage.setItem(
      "t3code:board-guide:v2",
      JSON.stringify({ owner: null, hidden: false, collapsed: false, done: [] }),
    );
    return render(
      <RoomBoard
        title="Launch"
        room={{ messages: [], board: { positions: {}, notes: [], edges: [] } }}
        online={[]}
        messages={[]}
        viewer={null}
        ownerName={undefined}
        cursorLayer={null}
        onOpenThread={() => {}}
        onOpenReply={() => {}}
        onChange={vi.fn()}
        onCursor={undefined}
        onUseNote={undefined}
        sharing={sharing}
      />,
      { container: sizedContainer() },
    );
  };

  it("clicks the board's invite control when the guide's invite step is pressed", async () => {
    await using _viewport = await boardSizedViewport();
    const onInviteClick = vi.fn();
    await using screen = await guideBoard(
      <button type="button" data-cloud-board-invite onClick={onInviteClick}>
        Copy invite link
      </button>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Invite a teammate" }));
    expect(onInviteClick).toHaveBeenCalled();
  });

  it("says so when there is no invite control to press", async () => {
    await using _viewport = await boardSizedViewport();
    const add = vi.spyOn(toastManager, "add");
    await using screen = await guideBoard(<span>Not shared</span>);
    await userEvent.click(screen.getByRole("button", { name: "Invite a teammate" }));
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ type: "info", title: "You cannot invite anyone to this board" }),
    );
  });
});

describe("RoomBoard copy and paste", () => {
  const headerIn = (container: HTMLElement, id: string) => {
    const element = container.querySelector(`[data-board-item="note:${id}"] > div`);
    if (element === null) throw new Error(`The board did not draw note ${id}`);
    return element;
  };
  const sent = <Type extends RoomBoardChange["type"]>(
    onChange: { mock: { calls: Array<[RoomBoardChange]> } },
    type: Type,
  ) =>
    onChange.mock.calls.flatMap(([change]) =>
      change.type === type ? [change as Extract<RoomBoardChange, { type: Type }>] : [],
    );
  const clip = (surface: Element, type: "copy" | "cut" | "paste", data: DataTransfer) =>
    surface.dispatchEvent(
      new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true }),
    );
  const slide = (id: string, title: string, x: number): RoomBoardNote => ({
    id,
    text: "",
    x,
    y: 100,
    kind: "artifact",
    size: BOARD_SLIDE_CARD_SIZE,
    artifact: { body: newBoardSlide(title), turnId: "t", updatedAt: "2026-11-30T00:00:00.000Z" },
  });

  it("copies a section with its notes and their line, and pastes them in another browser", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard(
      [
        { id: "frame", text: "Plan", x: 0, y: 0, section: true, size: { w: 500, h: 400 } },
        { id: "a", text: "In", x: 40, y: 80 },
        { id: "b", text: "Also in", x: 280, y: 80 },
        { id: "out", text: "Out", x: 700, y: 100 },
      ],
      undefined,
      { edges: [{ id: "e", from: "note:a", to: "note:b", shape: "elbow" }] },
    );
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "frame"), { position: { x: 400, y: 10 } });
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const copied = new DataTransfer();
    clip(surface, "copy", copied);
    expect(copied.getData("text/plain")).toBe("Plan\n\nIn\n\nAlso in");
    // Another browser gets only the HTML form, with none of this one's own copy behind it.
    const elsewhere = new DataTransfer();
    elsewhere.setData("text/html", copied.getData("text/html"));
    elsewhere.setData("text/plain", "Plan In Also in");
    clip(surface, "paste", elsewhere);
    await vi.waitFor(() => expect(sent(onChange, "edge.put")).toHaveLength(1));
    const [section, a, b, ...rest] = sent(onChange, "note.put");
    expect(rest).toEqual([]);
    expect(section).toMatchObject({ text: "Plan", section: true, size: { w: 500, h: 400 } });
    expect([a?.text, b?.text]).toEqual(["In", "Also in"]);
    if (section === undefined || a === undefined || b === undefined) return;
    // Each keeps its place in the section, so it is in the new one.
    expect([a.x - section.x, a.y - section.y, b.x - section.x, b.y - section.y]).toEqual([
      40, 80, 280, 80,
    ]);
    expect(sent(onChange, "edge.put")[0]).toMatchObject({
      from: `note:${a.noteId}`,
      to: `note:${b.noteId}`,
      shape: "elbow",
    });
    await expect.element(screen.getByRole("status")).toHaveTextContent("3 selected");
  });

  const PICTURE =
    "https://boards.tinkjam.com/api/boards/pictures/share-one-0000/AAAAAAAAAAAAAAAAAAAAAA";
  // One pixel, as a GIF: kept exactly as it is, so a GIF keeps moving.
  const GIF = Uint8Array.from(
    atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
    (char) => char.charCodeAt(0),
  );
  const pngOf = (width: number, height: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob === null ? reject(new Error("no PNG")) : resolve(blob))),
    );
  };
  const imagePaste = (image: Blob, text = "") => {
    const data = new DataTransfer();
    data.items.add(new File([image], "pasted", { type: image.type }));
    if (text !== "") data.setData("text/plain", text);
    return data;
  };

  it("pastes an image as a card of its own shape, kept with the board, a GIF as it is", async () => {
    await using _viewport = await boardSizedViewport();
    const upload = vi.fn(async (_image: Blob) => ({ src: PICTURE }));
    const board = renderBoard([], undefined, { uploadPicture: upload });
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    clip(surface, "paste", imagePaste(await pngOf(300, 150)));
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(1));
    expect(sent(onChange, "note.put")[0]).toMatchObject({
      kind: "link",
      url: PICTURE,
      image: { w: 300, h: 150 },
      size: { w: 300, h: 150 },
    });
    await expect.element(screen.getByRole("group", { name: "Image by You" })).toBeVisible();
    await expect.element(screen.getByRole("img", { name: "Image by You" })).toBeInTheDocument();
    const gif = new Blob([GIF], { type: "image/gif" });
    clip(surface, "paste", imagePaste(gif));
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(2));
    const kept = upload.mock.calls[1]?.[0];
    expect(kept?.type).toBe("image/gif");
    expect(new Uint8Array((await kept?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(GIF);
    expect(sent(onChange, "note.put")[1]).toMatchObject({ image: { w: 1, h: 1 } });
    // A spreadsheet's cells come with a picture of them: they paste as their words.
    clip(surface, "paste", imagePaste(gif, "Q1\t120"));
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(3));
    expect(sent(onChange, "note.put")[2]).toMatchObject({ text: "Q1\t120" });
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("says a board on someone's computer cannot keep a pasted image", async () => {
    using add = vi.spyOn(toastManager, "add");
    const board = renderBoard([]);
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    clip(surface, "paste", imagePaste(new Blob([GIF], { type: "image/gif" })));
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Image not added",
        description: "This board cannot keep pictures because it runs on someone's computer.",
      }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds every image dropped together, in a row, and says how many did not fit", async () => {
    await using _viewport = await boardSizedViewport();
    const upload = vi.fn(async (_image: Blob) => ({ src: PICTURE }));
    const shots = async () => {
      const data = new DataTransfer();
      for (const [index, [w, h]] of [
        [300, 150],
        [200, 200],
        [150, 300],
      ].entries()) {
        data.items.add(new File([await pngOf(w!, h!)], `Shot ${index + 1}`, { type: "image/png" }));
      }
      return data;
    };
    const drop = (surface: Element, data: DataTransfer) => {
      for (const type of ["dragover", "drop"]) {
        surface.dispatchEvent(
          new DragEvent(type, {
            dataTransfer: data,
            bubbles: true,
            cancelable: true,
            clientX: 300,
            clientY: 300,
          }),
        );
      }
    };
    {
      const board = renderBoard([{ id: "a", text: "In the way", x: 560, y: 200 }], undefined, {
        uploadPicture: upload,
      });
      const { onChange } = board;
      await using screen = await board.screen;
      drop(
        screen.getByRole("application", { name: "Board", exact: true }).element(),
        await shots(),
      );
      await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(3));
      const put = sent(onChange, "note.put");
      expect(put.map(({ text }) => text)).toEqual(["Shot 1", "Shot 2", "Shot 3"]);
      const rects = put.map(({ x, y, size }) => ({ x, y, w: size?.w ?? 0, h: size?.h ?? 0 }));
      // Left to right, top edges level, none over another or over the note.
      expect(new Set(rects.map(({ y }) => y)).size).toBe(1);
      const placed = [{ x: 560, y: 200, w: 192, h: 144 }, ...rects];
      for (const [index, rect] of placed.entries()) {
        for (const other of placed.slice(index + 1)) {
          expect(
            rect.x < other.x + other.w &&
              other.x < rect.x + rect.w &&
              rect.y < other.y + other.h &&
              other.y < rect.y + rect.h,
          ).toBe(false);
        }
      }
      expect(rects[1]!.x).toBeGreaterThan(rects[0]!.x + rects[0]!.w);
      expect(rects[2]!.x).toBeGreaterThan(rects[1]!.x + rects[1]!.w);
      await expect.element(screen.getByRole("status")).toHaveTextContent("3 selected");
    }
    for (const cloud of [undefined, { agents: true }]) {
      const maxCards = cloud === undefined ? ROOM_BOARD_MAX_NOTES : ROOM_CLOUD_BOARD_MAX_NOTES;
      const nearlyFull = Array.from({ length: maxCards - 2 }, (_, at) => ({
        id: `n${at}`,
        text: "",
        x: (at % 10) * 220,
        y: 2_000 + Math.floor(at / 10) * 180,
      }));
      const board = renderBoard(nearlyFull, undefined, { uploadPicture: upload, cloud });
      const { onChange } = board;
      await using screen = await board.screen;
      using add = vi.spyOn(toastManager, "add");
      drop(
        screen.getByRole("application", { name: "Board", exact: true }).element(),
        await shots(),
      );
      await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(2));
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({ title: "1 image did not fit: the board is full" }),
      );
    }
  });

  it("makes a dropped or pasted Scribe meeting note one section of its decisions and tasks, one undo taking it all back", async () => {
    await using _viewport = await boardSizedViewport();
    using add = vi.spyOn(toastManager, "add");
    const rosa = GuestId.make("rosa");
    const board = renderBoard([], undefined, {
      guests: [{ id: rosa, name: "Rosa Diaz", joinedAt: "2026-12-08T00:00:00.000Z" }],
    });
    const { onChange } = board;
    await using screen = await board.screen;
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const note = [
      "---",
      "type: meeting-note",
      'title: "Pricing sync"',
      "date: 2026-08-12",
      "---",
      "**Decisions**",
      "- Keep the free plan",
      "**Action items**",
      "- [x] Rosa: send the price list [00:12:34]",
      "- [ ] Marc: book the follow-up",
      "",
      "---",
      "",
      "What the person typed, which stays in Scribe.",
    ].join("\n");
    const data = new DataTransfer();
    data.items.add(new File([note], "enhanced.md", { type: "text/markdown" }));
    for (const type of ["dragover", "drop"]) {
      surface.dispatchEvent(
        new DragEvent(type, {
          dataTransfer: data,
          bubbles: true,
          cancelable: true,
          clientX: 400,
          clientY: 300,
        }),
      );
    }
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(4));
    const puts = sent(onChange, "note.put");
    expect(puts.map((put) => [put.text, put.section, put.kind, put.done, put.assignee])).toEqual([
      ["Pricing sync, 12 Aug 2026", true, undefined, undefined, undefined],
      ["Keep the free plan", undefined, undefined, undefined, undefined],
      ["send the price list", undefined, "task", true, { guestId: rosa }],
      ["Marc: book the follow-up", undefined, "task", false, null],
    ]);
    expect(JSON.stringify(onChange.mock.calls)).not.toContain("stays in Scribe");
    expect(add).toHaveBeenCalledWith({
      type: "success",
      title: "Added 1 decision and 2 tasks from Pricing sync",
    });
    await expect.element(screen.getByRole("status")).toHaveTextContent("4 selected");

    surface.focus();
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(
        sent(onChange, "note.remove")
          .map((remove) => remove.noteId)
          .toSorted(),
      ).toEqual(puts.map((put) => put.noteId).toSorted()),
    );

    // Pasted as text, the same note comes in the same way; a transcript stays the text it is.
    const pasted = new DataTransfer();
    pasted.setData("text/plain", note);
    clip(surface, "paste", pasted);
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(8));
    const transcript = new DataTransfer();
    transcript.setData("text/plain", "---\ntype: transcript\n---\n**Decisions**\n- none");
    clip(surface, "paste", transcript);
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(9));
    expect(sent(onChange, "note.put")[8]?.text).toContain("type: transcript");
  });

  it("pastes a copied deck as a deck in the same order, and one undo takes all of it back", async () => {
    await using _viewport = await boardSizedViewport();
    const board = renderBoard([
      { id: "deck", text: "Pitch", x: 0, y: 40, section: true, size: { w: 1_100, h: 420 } },
      slide("b", "Who it is for", 540),
      slide("a", "Launch", 32),
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "deck"), { position: { x: 600, y: 10 } });
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const copied = new DataTransfer();
    clip(surface, "copy", copied);
    clip(surface, "paste", copied);
    await vi.waitFor(() => expect(sent(onChange, "artifact.write")).toHaveLength(2));
    const puts = sent(onChange, "note.put");
    expect(puts.map((put) => [put.text, put.section, put.kind, put.slide])).toEqual([
      ["Pitch", true, undefined, undefined],
      ["", undefined, "artifact", true],
      ["", undefined, "artifact", true],
    ]);
    const [, first, second] = puts;
    expect((first?.x ?? 0) < (second?.x ?? 0)).toBe(true);
    const writes = sent(onChange, "artifact.write");
    expect(writes.map((write) => write.noteId)).toEqual([first?.noteId, second?.noteId]);
    expect(writes[0]?.body).toContain("Launch");
    expect(writes[1]?.body).toContain("Who it is for");

    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(
        sent(onChange, "note.remove")
          .map((remove) => remove.noteId)
          .toSorted(),
      ).toEqual(puts.map((put) => put.noteId).toSorted()),
    );
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await vi.waitFor(() => expect(sent(onChange, "artifact.write")).toHaveLength(4));
    expect(sent(onChange, "artifact.write")[2]?.body).toContain("Launch");
  });

  it("cuts with Ctrl+X: copies, deletes, and one undo puts the cards back", async () => {
    const board = renderBoard([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "b", text: "Second", x: 300, y: 0 },
    ]);
    const { onChange } = board;
    await using screen = await board.screen;
    await userEvent.click(headerIn(screen.container, "a"));
    await userEvent.click(headerIn(screen.container, "b"), { modifiers: ["Shift"] });
    const surface = screen.getByRole("application", { name: "Board", exact: true }).element();
    const cut = new DataTransfer();
    clip(surface, "cut", cut);
    expect(cut.getData("text/plain")).toBe("First\n\nSecond");
    await vi.waitFor(() =>
      expect(
        sent(onChange, "note.remove")
          .map(({ noteId }) => noteId)
          .toSorted(),
      ).toEqual(["a", "b"]),
    );
    await userEvent.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() =>
      expect(
        sent(onChange, "note.put")
          .map(({ noteId }) => noteId)
          .toSorted(),
      ).toEqual(["a", "b"]),
    );
    clip(surface, "paste", cut);
    await vi.waitFor(() => expect(sent(onChange, "note.put")).toHaveLength(4));
    expect(
      sent(onChange, "note.put")
        .slice(2)
        .map(({ text }) => text),
    ).toEqual(["First", "Second"]);
  });
});

describe("RoomBoard agents at work", () => {
  const maya = GuestId.make("maya");
  const box: RoomBoardNote = {
    id: "box",
    text: "Pricing",
    x: 0,
    y: 0,
    kind: "thread",
    guestId: maya,
  };
  const turnAt = "2026-12-01T10:00:00.000Z";
  /** The board as Maya's agent left it `at` a time, having added these cards in one go. */
  const agentBoard = (added: ReadonlyArray<RoomBoardNote>, at = turnAt) => (
    <RoomBoard
      title="Launch"
      room={{
        messages: [],
        guests: [{ id: maya, name: "Maya", joinedAt: turnAt }],
        board: {
          positions: {},
          notes: [box, ...added],
          ...(added.length === 0
            ? {}
            : {
                agentTurns: [
                  {
                    id: "run",
                    boxId: "box",
                    guestId: maya,
                    model: "Claude Sonnet 4.5",
                    at,
                    cards: added.map((note) => ({
                      id: note.id,
                      after: { text: note.text, x: note.x, y: note.y },
                    })),
                  },
                ],
              }),
        },
      }}
      online={[]}
      messages={[]}
      viewer={null}
      ownerName={undefined}
      cursorLayer={null}
      onOpenThread={() => {}}
      onOpenReply={() => {}}
      onChange={async () => true}
      onCursor={undefined}
      onUseNote={undefined}
    />
  );
  const cardsAdded = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: `idea-${index}`,
      text: `Idea ${index}`,
      x: 400 + (index % 10) * 220,
      y: Math.floor(index / 10) * 160,
    }));
  const setup = () => {
    localStorage.removeItem("t3code.roomBoardAgentsAtWork");
    localStorage.setItem(
      "t3code:board-guide:v2",
      JSON.stringify({ owner: null, hidden: true, collapsed: false, done: [] }),
    );
  };
  const cardOf = (id: string) => document.querySelector(`[data-board-item="note:${id}"]`)!;
  const finishAnimations = () => {
    for (const animation of document.getAnimations()) animation.finish();
  };

  it("shows the agent's cursor at a card it added, sets the card down once, then rests", async () => {
    setup();
    await using screen = await render(agentBoard([]), { container: sizedContainer() });
    const [idea] = cardsAdded(1);
    await screen.rerender(agentBoard([idea!]));
    await expect
      .element(screen.getByRole("button", { name: "Follow Maya's Claude" }))
      .toBeInTheDocument();
    const card = cardOf("idea-0");
    expect(card.getAnimations()).toHaveLength(1);
    // An animation that never ends cannot be finished: this throws for one.
    finishAnimations();
    expect(card.getAnimations()).toHaveLength(0);
    expect(document.getAnimations()).toHaveLength(0);
    expect(screen.container.querySelector('[data-agent-cursor="box"]')).not.toBeNull();
  });

  it("sets down every card of a burst in sight, in order and soon, and leaves nothing animating once it settles", async () => {
    setup();
    await using screen = await render(agentBoard([]), { container: sizedContainer() });
    using _clock = fakeTimers();
    // As an agent that does all its board work in one script leaves the board.
    const burst = cardsAdded(50);
    await screen.rerender(agentBoard(burst));
    await expect
      .element(screen.getByRole("button", { name: "Follow Maya's Claude" }))
      .toBeInTheDocument();
    const waits = burst.flatMap(({ id }) =>
      cardOf(id)
        .getAnimations()
        .map((animation) => Number(animation.effect?.getTiming().delay)),
    );
    // More cards than the cursor goes to, each after the one before, none long after the burst.
    expect(waits.length).toBeGreaterThan(AGENT_STEPS_MAX);
    expect(waits).toEqual(waits.toSorted((a, b) => a - b));
    expect(new Set(waits).size).toBe(waits.length);
    expect(waits.at(-1)).toBeLessThanOrEqual(AGENT_STEPS_MAX * AGENT_STEP_MS);
    // The same script arranges them a moment later: each still appears once, where it ended.
    const arranged = burst.map((note) => ({ ...note, y: note.y + 40 }));
    await screen.rerender(agentBoard(arranged, "2026-12-01T10:00:00.200Z"));
    expect(burst.flatMap(({ id }) => cardOf(id).getAnimations())).toHaveLength(waits.length);
    // The cursor's own glide may run beside the cards' animations.
    expect(document.getAnimations().length).toBeLessThanOrEqual(AGENT_EFFECTS_MAX + 1);
    for (let step = 0; step < AGENT_STEPS_MAX + 1; step += 1) {
      vi.advanceTimersByTime(AGENT_STEP_MS);
      expect(document.getAnimations().length).toBeLessThanOrEqual(AGENT_EFFECTS_MAX + 1);
      finishAnimations();
    }
    vi.advanceTimersByTime(AGENT_LINGER_MS);
    finishAnimations();
    vi.advanceTimersByTime(AGENT_LINGER_MS);
    await vi.waitFor(() =>
      expect(screen.container.querySelector("[data-agent-cursor]")).toBeNull(),
    );
    expect(document.getAnimations()).toHaveLength(0);
  });

  it("follows an agent from its cursor, and Escape stops following", async () => {
    setup();
    await using screen = await render(agentBoard([]), { container: sizedContainer() });
    await screen.rerender(agentBoard(cardsAdded(1)));
    await userEvent.click(screen.getByRole("button", { name: "Follow Maya's Claude" }));
    const stop = screen.getByRole("button", { name: "Stop following", exact: true });
    await expect.element(stop).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(stop).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: "Follow Maya's Claude" }))
      .toHaveAttribute("aria-pressed", "false");
  });

  it("only outlines what an agent added when motion is reduced", async () => {
    setup();
    using _still = stillMotion();
    await using screen = await render(agentBoard([]), { container: sizedContainer() });
    await screen.rerender(agentBoard(cardsAdded(1)));
    await expect
      .element(screen.getByRole("button", { name: "Follow Maya's Claude" }))
      .toBeInTheDocument();
    expect(cardOf("idea-0").getAnimations()).toHaveLength(0);
    expect(screen.container.querySelector('[data-agent-effect="highlight"]')).not.toBeNull();
  });

  it("shows agents' changes as before when this person turns agents at work off", async () => {
    setup();
    await using screen = await render(agentBoard([]), { container: sizedContainer() });
    const toggle = screen.getByRole("button", { name: "Show agents at work" });
    await expect.element(toggle).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(toggle);
    await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
    await screen.rerender(agentBoard(cardsAdded(1)));
    await expect.element(screen.getByText("Maya's agent worked here")).toBeInTheDocument();
    expect(screen.container.querySelector("[data-agent-cursor]")).toBeNull();
    expect(cardOf("idea-0").getAnimations()).toHaveLength(0);
    expect(localStorage.getItem("t3code.roomBoardAgentsAtWork")).toBe("false");
  });
});

describe("RoomBoard agent box", () => {
  const at = "2026-12-08T10:00:00.000Z";
  const asked = "Make a slide deck about the pricing risks on this board";
  /** A box nobody named: it carries its chat's title, the start of what was first asked. */
  const unnamed: RoomBoardNote = {
    id: "box",
    text: "Make a slide deck about the pricing risks on…",
    x: 0,
    y: 0,
    kind: "thread",
    thread: {
      turns: [
        { id: "t1", prompt: asked, reply: "Made six slides.", at, model: "Claude Haiku 5.5" },
      ],
    },
  };
  const cardOf = (container: HTMLElement) => {
    const card = container.querySelector<HTMLElement>('[data-board-item="note:box"]');
    if (card === null) throw new Error("The board did not draw the box");
    return page.elementLocator(card);
  };

  it("shows what was asked once, under the agent's name, until a person names the box", async () => {
    const board = renderBoard([unnamed], undefined, { onPromptBox: async () => true });
    await using screen = await board.screen;
    const card = cardOf(screen.container);
    await expect.element(card.getByText("Made six slides.")).toBeInTheDocument();
    expect(card.element().textContent?.split("Make a slide deck").length).toBe(2);
    expect(card.element().querySelector("[data-box-header]")?.textContent).toBe("Claudeyours");
    await expect
      .element(card.getByRole("textbox", { name: "Agent box name" }))
      .not.toBeInTheDocument();

    await userEvent.click(card.getByRole("button", { name: /^Actions for / }));
    await userEvent.click(page.getByRole("menuitem", { name: "Rename" }));
    const name = card.getByRole("textbox", { name: "Agent box name" });
    await expect.element(name).toHaveFocus();
    await userEvent.keyboard("Pricing{Enter}");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", noteId: "box", text: "Pricing" }),
      ),
    );
  });

  it("turns Send into Stop while the agent works, and stops it", async () => {
    const stop = vi.fn(async () => AsyncResult.success(undefined));
    const board = renderBoard([unnamed], undefined, {
      onPromptBox: async () => true,
      stopBox: (boxId) => (boxId === "box" ? stop : undefined),
    });
    await using screen = await board.screen;
    const card = cardOf(screen.container);
    await expect.element(card.getByRole("button", { name: "Send" })).toBeDisabled();
    await act(() => board.live.setBoxes([{ boxId: "box", phase: "thinking", startedAt: at }]));
    await expect.element(card.getByRole("button", { name: "Send" })).not.toBeInTheDocument();
    await expect.element(card.getByText(/^Thinking · /)).toBeInTheDocument();
    await userEvent.click(card.getByRole("button", { name: "Stop the agent" }));
    expect(stop).toHaveBeenCalledTimes(1);

    await act(() => board.live.setBoxes([]));
    await expect.element(card.getByRole("button", { name: "Send" })).toBeInTheDocument();
  });

  it("keeps what the box offers in its one menu", async () => {
    const onOpenConversation = vi.fn();
    const board = renderBoard([{ ...unnamed, text: "Pricing" }], undefined, {
      onPromptBox: async () => true,
      onOpenConversation,
    });
    await using screen = await board.screen;
    const card = cardOf(screen.container);
    const choose = async (name: string) => {
      await userEvent.click(card.getByRole("button", { name: /^Actions for / }));
      await userEvent.click(page.getByRole("menuitem", { name, exact: true }));
    };
    await choose("Open chat");
    expect(onOpenConversation).toHaveBeenCalledWith("box");

    await choose("Delete card");
    await expect.element(page.getByText("Delete this agent box?")).toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));

    await choose("New page");
    await vi.waitFor(() =>
      expect(board.onChange).toHaveBeenCalledWith(
        expect.objectContaining({ type: "note.put", kind: "artifact" }),
      ),
    );
  });
});
