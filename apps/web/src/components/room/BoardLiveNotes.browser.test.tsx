import {
  EnvironmentId,
  type RoomBoardNote,
  type ScribeLiveNotesInput,
  type ScribeLiveNotesResult,
  type ScribeSession,
  ThreadId,
} from "@t3tools/contracts";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { useBoardLiveNotes } from "./BoardLiveNotes";

import "../../index.css";

const mocks = vi.hoisted(() => ({
  asked: [] as Array<unknown>,
  answer: (_input: unknown): unknown => ({ status: "quiet", next: 0 }),
}));

vi.mock("~/state/environments", () => ({
  useEnvironment: () => ({
    serverConfig: { environment: { capabilities: { scribeLiveNotes: true } } },
  }),
}));
vi.mock("~/state/scribe", () => ({ scribeEnvironment: { updateLiveNotes: {} } }));
// The person's computer: each update is what it was asked, answered at once.
vi.mock("~/state/use-atom-command", () => ({
  useAtomCommand:
    () =>
    async ({ input }: { readonly input: unknown }) => {
      mocks.asked.push(input);
      return { _tag: "Success", value: mocks.answer(input) };
    },
}));

const meetingId = "0192f3a1-0000-7000-8000-000000000001";
const recording: ScribeSession = {
  found: true,
  recording: true,
  meeting: {
    meetingId,
    title: "Pricing sync",
    date: "2026-08-12",
    started: "",
    participants: [],
    enhanced: false,
    finished: false,
  },
};

const setup = (answer: (input: ScribeLiveNotesInput) => ScribeLiveNotesResult) => {
  mocks.asked.length = 0;
  mocks.answer = (input) => answer(input as ScribeLiveNotesInput);
  localStorage.clear();
};

const linked = { meetingId, title: "Pricing sync" };

/** A board of one person, kept in memory, with live notes on it. */
function Board({
  session,
  follow = null,
}: {
  readonly session: ScribeSession | null;
  readonly follow?: { readonly meetingId: string; readonly title: string } | null;
}) {
  const [notes, setNotes] = useState<ReadonlyArray<RoomBoardNote>>([
    { id: "theirs", text: "Ada's private plan", x: 3000, y: 3000 },
  ]);
  const live = useBoardLiveNotes({
    computerId: EnvironmentId.make("own"),
    agentThreadId: ThreadId.make("thread:room"),
    session,
    host: {
      boardKey: "board",
      board: { notes },
      viewer: null,
      older: false,
      cardsLeft: 100,
      write: ({ puts, removes, section }) =>
        setNotes((current) => {
          const written = [...puts, ...(section === null ? [] : [section])];
          const ids = new Set(written.map((note) => note.id));
          return [...current.filter((note) => !ids.has(note.id)), ...written].filter(
            (note) => !removes.includes(note.id),
          );
        }),
      placeSection: () => ({ x: 0, y: 0 }),
      reveal: () => {},
    },
    follow,
  });
  return (
    <>
      {live.notice}
      {live.dialog}
      <ul aria-label="Board">
        {notes.map((note) => (
          <li key={note.id}>{note.text}</li>
        ))}
      </ul>
    </>
  );
}

it("starts once the person links the call they record, and keeps a section while Scribe records", async () => {
  setup(() => ({
    status: "updated",
    next: 640,
    notes: [{ kind: "decision", text: "Keep the free plan" }],
  }));
  // Unlinked, or linked to another call: what Scribe records is no business of this board's.
  await using screen = await render(<Board session={recording} />);
  await screen.rerender(
    <Board session={recording} follow={{ meetingId: "another-call", title: "Standup" }} />,
  );
  expect(mocks.asked).toHaveLength(0);

  await screen.rerender(<Board session={recording} follow={linked} />);
  const board = screen.getByRole("list", { name: "Board" });
  await expect.element(board.getByText("Notes: Pricing sync")).toBeVisible();
  await expect.element(board.getByText("Keep the free plan")).toBeVisible();
  await expect.element(screen.getByText("Your agent is taking live notes")).toBeVisible();
  await expect.element(screen.getByText(/Notes: Pricing sync\. Updated/)).toBeVisible();
  // The first update reads the call from its start, with no card: nothing else on the board goes.
  expect(mocks.asked).toEqual([
    { threadId: "thread:room", meetingId, from: 0, final: false, notes: [] },
  ]);
  expect(JSON.stringify(mocks.asked)).not.toContain("Ada");

  await userEvent.click(screen.getByRole("button", { name: "Stop" }));
  await expect.element(screen.getByText(/Stopped for this call\./)).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Resume" }));
  await expect.element(screen.getByText("Your agent is taking live notes")).toBeVisible();
  // Resuming reads on from where the last update stopped, with the card live notes wrote.
  await vi.waitFor(() => expect(mocks.asked).toHaveLength(2));
  expect(mocks.asked[1]).toMatchObject({
    from: 640,
    notes: [{ id: "c1", kind: "decision", text: "Keep the free plan" }],
  });

  // Unlinked, it says nothing more and asks nothing more.
  await screen.rerender(<Board session={recording} />);
  await expect.element(screen.getByText("Your agent is taking live notes")).not.toBeInTheDocument();
  expect(mocks.asked).toHaveLength(2);
});

it("asks before it is turned on for every call", async () => {
  setup(() => ({ status: "quiet", next: 0 }));
  function Setting() {
    const live = useBoardLiveNotes({
      computerId: EnvironmentId.make("own"),
      agentThreadId: ThreadId.make("thread:room"),
      session: null,
      host: {
        boardKey: "board",
        board: { notes: [] },
        viewer: null,
        older: false,
        cardsLeft: 100,
        write: () => {},
        placeSection: () => ({ x: 0, y: 0 }),
        reveal: () => {},
      },
      follow: null,
    });
    return (
      <>
        <button type="button" onClick={live.turnOn}>
          Turn on
        </button>
        <p>{live.on ? "On" : "Off"}</p>
        {live.dialog}
      </>
    );
  }
  await using screen = await render(<Setting />);
  await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
  await expect
    .element(page.getByText(/Each update runs your agent, on your own plan/))
    .toBeVisible();
  await expect.element(screen.getByText("Off")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Turn on live notes" }));
  await expect.element(screen.getByText("On")).toBeVisible();
});

it("stays on for the board, says so while nothing records, and runs on the call linked next", async () => {
  setup((input) => ({ status: "quiet", next: input.from }));
  localStorage.setItem("t3code:live-notes:v1:board", JSON.stringify({ on: true, run: null }));
  const idle: ScribeSession = { found: true, recording: false, meeting: null };
  await using screen = await render(<Board session={idle} />);
  await expect
    .element(screen.getByText("Your agent takes notes here when Scribe records a call."))
    .toBeVisible();
  expect(mocks.asked).toHaveLength(0);

  // Live notes on for the board link each call by itself, which is what starts them.
  await screen.rerender(<Board session={recording} follow={linked} />);
  await expect
    .element(screen.getByRole("list", { name: "Board" }).getByText("Notes: Pricing sync"))
    .toBeVisible();
  await expect.element(screen.getByText(/No notes yet\./)).toBeVisible();
  expect(mocks.asked).toHaveLength(1);

  // The call ends: one last update reads what is left, then live notes wait for the next call.
  await screen.rerender(<Board session={{ ...recording, recording: false }} follow={linked} />);
  await vi.waitFor(() => expect(mocks.asked).toHaveLength(2));
  expect(mocks.asked[1]).toMatchObject({ final: true });
  await expect.element(screen.getByText(/The call ended, and its notes are done\./)).toBeVisible();
});
