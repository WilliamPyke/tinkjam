import {
  GuestId,
  type GuestWorkshopRequest,
  type RoomBoard as RoomBoardData,
  type RoomVoteScope,
  type RoomVoteSession,
  type RoomWorkshopEvent,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useRef } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "../../index.css";

import { act, fakeTimers, render, stubGlobal } from "../../../test/render";
import { randomUUID } from "../../lib/utils";
import { AppAtomRegistryProvider, appAtomRegistry } from "../../rpc/atomRegistry";
import { BoardVoteBanner, BoardVoteLayer, BoardWorkshopTools } from "./BoardWorkshop";
import type { BoardWorkshopLink, BoardWorkshopState } from "./boardWorkshop.logic";
import { RoomBoard } from "./RoomBoard";
import { RoomLiveContext, createRoomLiveStore } from "./roomBoardLive";

// As in a hidden tab, where the browser reports no resize until the tab shows again.
vi.mock("~/lib/observeResize", () => ({ observeResize: () => () => undefined }));

// Later than the page's own clock when it mounted, so the timer counts from when it was heard.
const NOW = Date.parse("2030-01-01T09:00:00.000Z");
const ada = GuestId.make("ada");
const bea = GuestId.make("bea");

function fakeLink(me: GuestId = bea) {
  const state = Atom.make<BoardWorkshopState | null>(null).pipe(Atom.keepAlive);
  const sent: Array<GuestWorkshopRequest> = [];
  const link: BoardWorkshopLink = {
    state,
    send: async (request) => {
      sent.push(request);
      return null;
    },
    me,
    canEdit: true,
    manages: false,
    nameOf: (guestId) => guestId,
  };
  /** What the board host sends this page. */
  const hear = (event: Omit<RoomWorkshopEvent, "type">) =>
    act(() => appAtomRegistry.set(state, { event: { type: "workshop", ...event }, at: NOW }));
  return { link, sent, hear };
}

it("starts a timer for everyone, counts it down and says when time is up", async () => {
  const { link, sent, hear } = fakeLink();
  const oscillators: Array<number> = [];
  using _audio = stubGlobal(
    "AudioContext",
    class {
      readonly state = "running";
      readonly currentTime = 0;
      readonly destination = {};
      createOscillator() {
        oscillators.push(1);
        return {
          type: "",
          frequency: { value: 0 },
          connect: (next: unknown) => next,
          start() {},
          stop() {},
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect: (next: unknown) => next,
        };
      }
    },
  );
  await using screen = await render(
    <AppAtomRegistryProvider>
      {/* As wide as a board with room for "Timer" and "Dot vote" side by side. */}
      <div className="@container/board" style={{ width: 1100 }}>
        <BoardWorkshopTools link={link} selectedNotes={[]} />
      </div>
    </AppAtomRegistryProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Timer" }));
  await userEvent.click(page.getByRole("button", { name: "3 min" }));
  expect(sent).toEqual([{ type: "timer.start", minutes: 3 }]);

  using _timers = fakeTimers();
  vi.setSystemTime(NOW);
  await hear({
    timer: { id: "t1", remainingMs: 180_000, running: true, durationMs: 180_000, startedBy: bea },
    vote: null,
  });
  await expect.element(screen.getByRole("button", { name: "Timer, 3:00" })).toBeVisible();
  // Renders between ticks, as typing on the board makes, leave the tick on time.
  for (let step = 0; step < 3; step++) {
    await act(() => vi.advanceTimersByTime(400));
    await screen.rerender(
      <AppAtomRegistryProvider>
        <div className="@container/board" style={{ width: 1100 }}>
          <BoardWorkshopTools link={link} selectedNotes={[]} />
        </div>
      </AppAtomRegistryProvider>,
    );
  }
  await expect.element(screen.getByRole("button", { name: "Timer, 2:59" })).toBeVisible();
  expect(oscillators).toHaveLength(0);

  // Each tick arms the next once React rendered it: jump the clock, then let the waiting tick run.
  vi.setSystemTime(NOW + 180_000);
  await act(() => vi.advanceTimersByTime(1_000));
  await expect.element(screen.getByRole("button", { name: "Timer, Time's up" })).toBeVisible();
  await expect.element(screen.getByRole("status")).toHaveTextContent("Time's up");
  expect(oscillators).toHaveLength(2);
});

const BOARD: RoomBoardData = {
  positions: {},
  notes: [
    { id: "one", text: "Idea one", x: 0, y: 0, size: { w: 200, h: 120 } },
    { id: "two", text: "Idea two", x: 260, y: 0, size: { w: 200, h: 120 } },
  ],
};

/** The board's cards as the board draws them, with the vote over them and its banner. */
function VotingBoard({
  link,
  onSortByVotes,
}: {
  readonly link: BoardWorkshopLink;
  readonly onSortByVotes?: (scope: RoomVoteScope) => void;
}) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  return (
    <AppAtomRegistryProvider>
      <div ref={surfaceRef} style={{ position: "relative", width: 600, height: 300 }}>
        <div style={{ position: "absolute", left: 0, top: 40 }}>
          {BOARD.notes.map((note) => (
            <div
              key={note.id}
              data-board-item={`note:${note.id}`}
              style={{ position: "absolute", left: note.x, top: note.y, width: 200, height: 120 }}
            >
              {note.text}
            </div>
          ))}
          <BoardVoteLayer link={link} board={BOARD} surfaceRef={surfaceRef} closed={null} />
        </div>
      </div>
      <BoardVoteBanner
        link={link}
        board={BOARD}
        closed={null}
        onClose={() => undefined}
        onSortByVotes={onSortByVotes}
      />
    </AppAtomRegistryProvider>
  );
}

const openVote = (mine: RoomVoteSession["mine"]): RoomVoteSession => ({
  id: "v1",
  prompt: "Which ideas should we build first?",
  perPerson: 2,
  scope: { kind: "board" },
  startedBy: ada,
  status: "open",
  mine,
  voters: mine.length === 0 ? 0 : 1,
});

it("casts this person's votes on cards, shows only their own, and reveals everyone's at the end", async () => {
  const { link, sent, hear } = fakeLink();
  const onSortByVotes = vi.fn();
  await using screen = await render(<VotingBoard link={link} onSortByVotes={onSortByVotes} />);
  await hear({ timer: null, vote: openVote([]) });
  await expect.element(screen.getByText("Which ideas should we build first?")).toBeVisible();
  await expect.element(screen.getByText("You have 2 votes left", { exact: false })).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Vote for “Idea one”" }));
  expect(sent).toEqual([{ type: "vote.add", noteId: "one" }]);
  await hear({ timer: null, vote: openVote([{ noteId: "one", votes: 1 }]) });
  await userEvent.click(
    screen.getByRole("button", { name: "Vote for “Idea one”, 1 of your votes" }),
  );
  await hear({ timer: null, vote: openVote([{ noteId: "one", votes: 2 }]) });
  await expect.element(screen.getByText("You used all your votes", { exact: false })).toBeVisible();

  // With none left, a card takes no vote until one is taken back.
  await userEvent.click(screen.getByRole("button", { name: "Vote for “Idea two”" }));
  expect(sent).toHaveLength(2);
  await userEvent.click(screen.getByRole("button", { name: "Take a vote back from “Idea one”" }));
  await userEvent.click(
    screen.getByRole("button", { name: "Vote for “Idea one”, 2 of your votes" }),
    {
      button: "right",
    },
  );
  expect(sent.slice(2)).toEqual([
    { type: "vote.remove", noteId: "one" },
    { type: "vote.remove", noteId: "one" },
  ]);
  // Nobody's counts show while it is on.
  expect(screen.container.querySelector("[data-board-vote-result]")).toBeNull();

  await hear({
    timer: null,
    vote: {
      ...openVote([{ noteId: "one", votes: 2 }]),
      status: "revealed",
      voters: 3,
      results: [
        { noteId: "two", votes: 4 },
        { noteId: "one", votes: 3 },
      ],
    },
  });
  await expect.element(screen.getByText("7 votes. Most: “Idea two” with 4")).toBeVisible();
  expect(
    [...screen.container.querySelectorAll("[data-board-vote-result]")].map(
      (badge) => badge.textContent,
    ),
  ).toEqual(["4 votes", "3 votes"]);
  expect(screen.container.querySelector("[data-board-vote-card]")).toBeNull();
  // A board without sections sorts its cards most-voted first.
  await userEvent.click(screen.getByRole("button", { name: "Sort by votes" }));
  expect(onSortByVotes).toHaveBeenCalledWith({ kind: "board" });
});

it("offers to sort each section by votes after a whole-board vote on a board with sections", async () => {
  const { link, hear } = fakeLink();
  const onSortByVotes = vi.fn();
  const sectioned: RoomBoardData = {
    ...BOARD,
    notes: [{ id: "ideas", text: "Ideas", x: 0, y: 0, section: true }, ...BOARD.notes],
  };
  await using screen = await render(
    <AppAtomRegistryProvider>
      <BoardVoteBanner
        link={link}
        board={sectioned}
        closed={null}
        onClose={() => undefined}
        onSortByVotes={onSortByVotes}
      />
    </AppAtomRegistryProvider>,
  );
  await hear({
    timer: null,
    vote: { ...openVote([]), status: "revealed", results: [{ noteId: "two", votes: 2 }] },
  });
  await userEvent.click(screen.getByRole("button", { name: "Sort each section by votes" }));
  expect(onSortByVotes).toHaveBeenCalledWith({ kind: "board" });
});

it("keeps closed results hidden when a voter reopens the board and shows the next vote", async () => {
  const { link, sent, hear } = fakeLink();
  const shareId = randomUUID();
  const mount = () => {
    const container = document.createElement("div");
    container.style.cssText = "display:flex;flex-direction:column;width:900px;height:600px";
    return render(
      <AppAtomRegistryProvider>
        <RoomLiveContext value={createRoomLiveStore()}>
          <RoomBoard
            title="Ideas"
            shareId={shareId}
            cloud={{ agents: true }}
            workshop={link}
            room={{ messages: [], board: BOARD }}
            online={[]}
            messages={[]}
            viewer={bea}
            ownerName={undefined}
            cursorLayer={null}
            onOpenThread={() => undefined}
            onOpenReply={() => undefined}
            onChange={async () => true}
            onCursor={undefined}
            onUseNote={undefined}
          />
        </RoomLiveContext>
      </AppAtomRegistryProvider>,
      { container },
    );
  };
  const vote = {
    ...openVote([]),
    status: "revealed",
    results: [{ noteId: "two", votes: 2 }],
  } satisfies RoomVoteSession;
  await hear({ timer: null, vote });
  {
    await using screen = await mount();
    const results = screen.getByText("Results: Which ideas should we build first?", {
      exact: true,
    });
    await screen.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(results).not.toBeInTheDocument();
    expect(sent).toEqual([]);
  }
  await using reopened = await mount();
  const results = reopened.getByText("Results: Which ideas should we build first?", {
    exact: true,
  });
  await expect.element(results).not.toBeInTheDocument();
  await hear({ timer: null, vote: { ...vote, id: "v2" } });
  await expect.element(results).toBeVisible();
});
