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
import { type BoardCallRequestsHost, useBoardLiveNotes } from "./BoardLiveNotes";

import "../../index.css";

const mocks = vi.hoisted(() => ({
  asked: [] as Array<unknown>,
  answer: (_input: unknown): unknown => ({ status: "quiet", next: 0 }),
}));

vi.mock("~/state/environments", () => ({
  useEnvironment: () => ({
    serverConfig: {
      environment: { capabilities: { scribeLiveNotes: true, scribeCallRequests: true } },
    },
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

/**
 * What the person's box for requests from the call was asked to do, as the board shows it. Its
 * turn can be stopped only once `run` resolved, as the person's computer then names its thread.
 * With `hold`, each run waits for `starting` to be called before its turn begins.
 */
const callBox = (hold = false) => ({
  ran: [] as Array<string>,
  stopped: [] as Array<string>,
  undone: [] as Array<number>,
  started: new Set<string>(),
  hold,
  starting: [] as Array<() => void>,
});

/** A board of one person, kept in memory, with live notes on it. */
function Board({
  session,
  follow = null,
  box,
}: {
  readonly session: ScribeSession | null;
  readonly follow?: { readonly meetingId: string; readonly title: string } | null;
  readonly box?: ReturnType<typeof callBox>;
}) {
  const [notes, setNotes] = useState<ReadonlyArray<RoomBoardNote>>([
    { id: "theirs", text: "Ada's private plan", x: 3000, y: 3000 },
  ]);
  // The box's turn, while one runs.
  const [running, setRunning] = useState<string | null>(null);
  const calls: BoardCallRequestsHost | undefined =
    box === undefined
      ? undefined
      : {
          addBox: () => {
            setNotes((current) => [
              ...current,
              { id: "call-box", kind: "thread", text: "Requests from the call", x: 0, y: 0 },
            ]);
            return "call-box";
          },
          hasBox: (boxId) => notes.some((note) => note.id === boxId),
          run: async (boxId, _meetingId, request) => {
            box.ran.push(`${boxId}: ${request.ask}`);
            if (box.hold) await new Promise<void>((resolve) => box.starting.push(resolve));
            box.started.add(boxId);
            setRunning(request.ask);
            return true;
          },
          running: () => running !== null,
          stop: (boxId) =>
            box.started.has(boxId)
              ? () => {
                  box.stopped.push(boxId);
                  setRunning(null);
                }
              : undefined,
          undo: (_boxId, since) => () => box.undone.push(since),
          show: () => {},
        };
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
      calls,
    },
    follow,
    callRequests: box !== undefined,
  });
  return (
    <>
      {live.notice}
      {live.dialog}
      {running === null ? null : (
        <button type="button" onClick={() => setRunning(null)}>
          Finish {running}
        </button>
      )}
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

it("asks before it is turned on for every call, and before it acts on requests in one", async () => {
  setup(() => ({ status: "quiet", next: 0 }));
  function Setting({ claude }: { readonly claude: boolean }) {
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
        calls: {
          addBox: () => null,
          hasBox: () => false,
          run: async () => false,
          running: () => false,
          stop: () => undefined,
          undo: () => undefined,
          show: () => {},
        },
      },
      follow: null,
      callRequests: claude,
    });
    return (
      <>
        <button type="button" onClick={live.turnOn}>
          Turn on
        </button>
        <p>{live.on ? "On" : "Off"}</p>
        {live.acts.available ? (
          <button type="button" onClick={live.acts.on ? live.acts.turnOff : live.acts.turnOn}>
            {live.acts.on ? "Stop acting" : "Act on requests"}
          </button>
        ) : (
          <p>{live.acts.unavailable}</p>
        )}
        {live.dialog}
      </>
    );
  }
  await using screen = await render(<Setting claude />);
  await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
  await expect
    .element(page.getByText(/Each update runs your agent, on your own plan/))
    .toBeVisible();
  await expect.element(screen.getByText("Off")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Turn on live notes" }));
  await expect.element(screen.getByText("On")).toBeVisible();

  // Off until the person reads who can then use their agent, and turns it on.
  await userEvent.click(screen.getByRole("button", { name: "Act on requests" }));
  await expect
    .element(page.getByText(/Anyone in the call can ask your agent to change this board/))
    .toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Cancel" }));
  await expect.element(screen.getByRole("button", { name: "Act on requests" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Act on requests" }));
  await userEvent.click(page.getByRole("button", { name: "Turn on", exact: true }).last());
  await expect.element(screen.getByRole("button", { name: "Stop acting" })).toBeVisible();
  // Turning live notes on again keeps acting on requests as it was.
  await userEvent.click(screen.getByRole("button", { name: "Turn on" }).first());
  await userEvent.click(page.getByRole("button", { name: "Turn on live notes" }));
  await expect.element(screen.getByRole("button", { name: "Stop acting" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Stop acting" }));
  await expect.element(screen.getByRole("button", { name: "Act on requests" })).toBeVisible();

  // An agent that cannot be kept to the board's tools, or a Claude Code too old to send a
  // prompt as written, is not offered it.
  await screen.rerender(<Setting claude={false} />);
  await expect
    .element(
      screen.getByText(
        "Acting on requests in the call needs a Claude agent, on Claude Code 2.1.248 or newer.",
      ),
    )
    .toBeVisible();
});

it("acts on requests heard in the call one at a time, saying who asked, with Stop and Undo", async () => {
  const asked = {
    status: "updated" as const,
    next: 900,
    notes: [],
    requests: [
      {
        at: 120,
        speaker: "Rosa",
        quote: "make a page comparing the three plans",
        ask: "A page comparing the plans",
      },
      { at: 300, speaker: "Me", quote: "put these on slides", ask: "Slides of the plans" },
    ],
  };
  setup((input) => (input.requests === true ? asked : { status: "quiet", next: input.from }));
  localStorage.setItem(
    "t3code:live-notes:v1:board",
    JSON.stringify({ on: false, act: true, run: null }),
  );
  const box = callBox();
  await using screen = await render(<Board session={recording} follow={linked} box={box} />);
  await expect
    .element(screen.getByText("Your agent is doing a request from the call"))
    .toBeVisible();
  expect(mocks.asked[0]).toMatchObject({ requests: true });
  // Who asked, in their words, and what waits behind it.
  await expect
    .element(screen.getByText('Rosa: "make a page comparing the three plans" 1 more waits.'))
    .toBeVisible();
  // What it runs, the agent's reading of those words, shows beside them.
  await expect
    .element(screen.getByText("Your agent took it as: A page comparing the plans"))
    .toBeVisible();
  expect(box.ran).toEqual(["call-box: A page comparing the plans"]);

  await userEvent.click(screen.getByRole("button", { name: "Stop this request" }));
  expect(box.stopped).toEqual(["call-box"]);
  // The next one starts on the same box once the first stopped.
  await expect.element(screen.getByText('Me: "put these on slides"')).toBeVisible();
  expect(box.ran).toEqual([
    "call-box: A page comparing the plans",
    "call-box: Slides of the plans",
  ]);

  await userEvent.click(screen.getByRole("button", { name: "Finish Slides of the plans" }));
  await expect.element(screen.getByText("Your agent did a request from the call")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(box.undone).toHaveLength(1);
  await expect
    .element(screen.getByText("Your agent did a request from the call"))
    .not.toBeInTheDocument();
  // Each request ran once, however often the call was read.
  expect(box.ran).toHaveLength(2);
});

it("ends the turn a request starts when Stop was pressed while it was still starting", async () => {
  const asked = {
    status: "updated" as const,
    next: 900,
    notes: [],
    requests: [{ at: 120, speaker: "Rosa", quote: "make a page", ask: "A page" }],
  };
  setup((input) => (input.requests === true ? asked : { status: "quiet", next: input.from }));
  localStorage.setItem(
    "t3code:live-notes:v1:board",
    JSON.stringify({ on: false, act: true, run: null }),
  );
  const box = callBox(true);
  await using screen = await render(<Board session={recording} follow={linked} box={box} />);
  await vi.waitFor(() => expect(box.starting).toHaveLength(1));
  await userEvent.click(screen.getByRole("button", { name: "Stop this request" }));
  await expect.element(screen.getByText("Stopped a request from the call")).toBeVisible();
  // Live notes' record goes meanwhile, as a Resume with the section gone does: the Stop holds.
  localStorage.setItem(
    "t3code:live-notes:v1:board",
    JSON.stringify({ on: false, act: true, run: null }),
  );

  box.starting[0]?.();
  await vi.waitFor(() => expect(box.stopped).toEqual(["call-box"]));
  await expect
    .element(screen.getByRole("button", { name: "Finish A page" }))
    .not.toBeInTheDocument();
});

it("keeps no tab to a running request it cannot stop here", async () => {
  setup((input) => ({ status: "quiet", next: input.from }));
  const request = { at: 5, speaker: "Rosa", quote: "make a page", ask: "A page" };
  localStorage.setItem(
    "t3code:live-notes:v1:board",
    JSON.stringify({
      on: false,
      act: true,
      run: {
        meetingId: "an-earlier-call",
        title: "Standup",
        sectionId: "earlier",
        startedAt: 1,
        from: 500,
        askedAt: 1,
        updatedAt: 1,
        written: {},
        finalTries: 1,
        stopped: "ended",
        calls: { boxId: "call-box", list: [{ ...request, state: "running", startedAt: 1 }] },
      },
    }),
  );
  // A tab whose agent cannot do requests shows no Stop for it, so the other tab runs live notes.
  await using screen = await render(
    <>
      <Board session={recording} />
      <Board session={recording} follow={linked} />
    </>,
  );
  await expect.element(screen.getByText(/Notes: Pricing sync\./)).toBeVisible();
  expect(document.body.textContent).not.toContain("They run in another tab of this board.");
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
