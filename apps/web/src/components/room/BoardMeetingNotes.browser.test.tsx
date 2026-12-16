import {
  EnvironmentId,
  type RoomBoardNote,
  type ScribeLiveNotesInput,
  type ScribeLiveNotesResult,
  ThreadId,
} from "@t3tools/contracts";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { useBoardMeetingNotes } from "./BoardMeetingNotes";
import { liveNotesStoreKey } from "./boardLiveNotes.logic";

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
// The person's computer: each part is what it was asked, answered at once.
vi.mock("~/state/use-atom-command", () => ({
  useAtomCommand:
    () =>
    async ({ input }: { readonly input: unknown }) => {
      mocks.asked.push(input);
      return { _tag: "Success", value: mocks.answer(input) };
    },
}));

const meetingId = "0192f3a1-0000-7000-8000-000000000001";
const theirs: RoomBoardNote = { id: "theirs", text: "Ada's private plan", x: 3000, y: 3000 };

const setup = (answer: (input: ScribeLiveNotesInput) => ScribeLiveNotesResult) => {
  mocks.asked.length = 0;
  mocks.answer = (input) => answer(input as ScribeLiveNotesInput);
  localStorage.clear();
};

/** A whole transcript in two parts, then nothing left. */
const twoParts = (input: ScribeLiveNotesInput): ScribeLiveNotesResult =>
  input.from === 0
    ? { status: "updated", next: 60_000, notes: [{ kind: "decision", text: "Keep the free plan" }] }
    : input.from === 60_000
      ? {
          status: "updated",
          next: 61_000,
          notes: [
            { id: "c1", kind: "decision", text: "Keep the free plan" },
            { kind: "task", text: "Rosa sends the price list" },
          ],
        }
      : { status: "quiet", next: input.from };

/** A board of one person, kept in memory, with a button that adds the meeting. */
function Board({
  start,
  otherwise = () => {},
}: {
  readonly start: ReadonlyArray<RoomBoardNote>;
  readonly otherwise?: () => void;
}) {
  const [notes, setNotes] = useState<ReadonlyArray<RoomBoardNote>>(start);
  const notesTaker = useBoardMeetingNotes({
    computerId: EnvironmentId.make("own"),
    agentThreadId: ThreadId.make("thread:room"),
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
  });
  return (
    <>
      {notesTaker.notice}
      <button
        type="button"
        onClick={() => notesTaker.add({ meetingId, title: "Pricing sync" }, otherwise)}
      >
        Add
      </button>
      <ul aria-label="Board">
        {notes.map((note) => (
          <li key={note.id} data-section={note.section === true ? "" : undefined}>
            {note.text}
          </li>
        ))}
      </ul>
    </>
  );
}

it("writes a meeting's notes from its whole transcript, and adding it again writes no second section", async () => {
  setup(twoParts);
  // Live notes of an earlier call, over: this meeting's notes are kept in their place.
  localStorage.setItem(
    liveNotesStoreKey("board"),
    JSON.stringify({
      on: false,
      run: {
        meetingId: "0192f3a1-0000-7000-8000-000000000002",
        title: "Standup",
        sectionId: "earlier",
        startedAt: 1,
        from: 500,
        askedAt: 1,
        updatedAt: 1,
        written: {},
        finalTries: 1,
        stopped: "ended",
      },
    }),
  );
  await using screen = await render(<Board start={[theirs]} />);
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  const board = screen.getByRole("list", { name: "Board" });
  await expect.element(board.getByText("Notes: Pricing sync")).toBeVisible();
  await expect.element(board.getByText("Rosa sends the price list")).toBeVisible();
  await vi.waitFor(() => expect(mocks.asked).toHaveLength(3));
  // Part by part to the end, each as the last; only the cards it wrote go back to the agent.
  expect(mocks.asked).toEqual([
    { threadId: "thread:room", meetingId, from: 0, final: true, notes: [] },
    {
      threadId: "thread:room",
      meetingId,
      from: 60_000,
      final: true,
      notes: [{ id: "c1", kind: "decision", text: "Keep the free plan" }],
    },
    expect.objectContaining({ from: 61_000 }),
  ]);
  expect(JSON.stringify(mocks.asked)).not.toContain("Ada");

  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  // It reads on from where it stopped, finds nothing new, and keeps the one section.
  await vi.waitFor(() => expect(mocks.asked).toHaveLength(4));
  expect(mocks.asked[3]).toMatchObject({ from: 61_000 });
  expect(document.querySelectorAll("[data-section]")).toHaveLength(1);
});

it("keeps live notes' record of a call stopped by hand, or with a request from it still to do", async () => {
  const other = "0192f3a1-0000-7000-8000-000000000002";
  const request = { at: 5, speaker: "Rosa", quote: "Put the risks on a card.", ask: "Risks" };
  const earlier = {
    meetingId: other,
    title: "Standup",
    sectionId: "earlier",
    startedAt: 1,
    from: 500,
    askedAt: 1,
    updatedAt: 1,
    written: {},
    finalTries: 1,
  };
  for (const run of [
    { ...earlier, stopped: "stopped" },
    { ...earlier, stopped: "cap" },
    {
      ...earlier,
      stopped: "ended",
      calls: { boxId: "box", list: [{ ...request, state: "running", startedAt: 1 }] },
    },
    {
      ...earlier,
      stopped: "ended",
      calls: { boxId: "box", list: [{ ...request, state: "waiting" }] },
    },
  ]) {
    setup(twoParts);
    localStorage.setItem(liveNotesStoreKey("board"), JSON.stringify({ on: true, run }));
    await using screen = await render(<Board start={[theirs]} />);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await vi.waitFor(() => expect(mocks.asked).toHaveLength(3));
    await expect
      .element(screen.getByRole("list", { name: "Board" }).getByText("Rosa sends the price list"))
      .toBeVisible();
    expect(JSON.parse(localStorage.getItem(liveNotesStoreKey("board")) ?? "null")).toEqual({
      on: true,
      run,
    });
  }
});

it("carries on from where live notes stopped, with the cards they wrote", async () => {
  setup(twoParts);
  localStorage.setItem(
    liveNotesStoreKey("board"),
    JSON.stringify({
      on: true,
      run: {
        meetingId,
        title: "Pricing sync",
        sectionId: "live",
        startedAt: 1,
        from: 60_000,
        askedAt: 1,
        updatedAt: 1,
        written: { kept: { kind: "decision", text: "Keep the free plan" } },
        finalTries: 0,
        stopped: "stopped",
      },
    }),
  );
  await using screen = await render(
    <Board
      start={[
        theirs,
        { id: "live", text: "Notes: Pricing sync", x: 0, y: 0, section: true, meetingId },
        { id: "kept", text: "Keep the free plan", x: 32, y: 72, color: "green" },
      ]}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  const board = screen.getByRole("list", { name: "Board" });
  await expect.element(board.getByText("Rosa sends the price list")).toBeVisible();
  expect(mocks.asked[0]).toMatchObject({
    from: 60_000,
    notes: [{ id: "c1", kind: "decision", text: "Keep the free plan" }],
  });
  expect(document.querySelectorAll("[data-section]")).toHaveLength(1);
});

it("says the agent is busy only while it waits for it, and Stop takes back the empty section", async () => {
  setup(() => ({ status: "busy", next: 0 }));
  await using screen = await render(<Board start={[theirs]} />);
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  const notice = screen.getByRole("status");
  await expect
    .element(notice)
    .toHaveTextContent(
      'Writing notes from "Pricing sync"…Your agent is busy. Trying again shortly.',
    );
  expect(document.querySelectorAll("[data-section]")).toHaveLength(1);

  await userEvent.click(screen.getByRole("button", { name: "Stop" }));
  await expect.element(notice).not.toBeInTheDocument();
  expect(document.querySelectorAll("[data-section]")).toHaveLength(0);
});

it("puts the meeting's note down instead when the agent cannot write notes", async () => {
  setup(() => ({ status: "unavailable", next: 0 }));
  const otherwise = vi.fn();
  await using screen = await render(<Board start={[theirs]} otherwise={otherwise} />);
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await vi.waitFor(() => expect(otherwise).toHaveBeenCalledOnce());
  // The section it made for the notes goes again.
  expect(document.querySelectorAll("[data-section]")).toHaveLength(0);
  expect(localStorage.getItem(liveNotesStoreKey("board"))).not.toContain(meetingId);
});
