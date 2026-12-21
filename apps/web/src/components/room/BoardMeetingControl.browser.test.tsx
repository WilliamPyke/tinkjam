import {
  EnvironmentId,
  GuestId,
  type RoomBoardChange,
  type RoomBoardMeeting,
  type ScribeRecordResult,
  type ScribeSession,
} from "@t3tools/contracts";
import type { ScribeMeetingNote } from "@t3tools/shared/scribeNote";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { BoardMeetingControl } from "./BoardMeetingControl";
import { type BoardMeetingLinkHost, useBoardMeetings } from "./BoardMeetings";
import type { BoardMeetingBadge } from "./boardMeetings.logic";

import "../../index.css";

const mocks = vi.hoisted(() => ({
  session: null as unknown,
  asked: [] as Array<{ readonly command: unknown; readonly input: unknown }>,
  record: (): Promise<unknown> => Promise.resolve({ status: "recording" }),
  toasts: [] as Array<{ readonly title?: unknown; readonly description?: unknown }>,
  commands: {
    record: { name: "record" },
    stopRecording: { name: "stopRecording" },
    readSharedNote: { name: "readSharedNote" },
  },
  listing: { found: true, meetings: [] } as unknown,
  sharedNote: null as unknown,
}));

vi.mock("@effect/atom-react", async (importOriginal) => {
  const { AsyncResult } = await import("effect/reactivity");
  return {
    ...(await importOriginal<typeof import("@effect/atom-react")>()),
    // The person's computer: what Scribe does now.
    useAtomValue: () => AsyncResult.success(mocks.session),
  };
});
const ownComputer = {
  environmentId: "own",
  label: "Studio Mac",
  connection: { phase: "connected" },
  serverConfig: {
    environment: {
      capabilities: { scribeMeetings: true, scribeSessionWatch: true, scribeRecord: true },
    },
    settings: {},
  },
};
vi.mock("~/state/environments", () => ({
  useEnvironments: () => ({ environments: [ownComputer] }),
  useEnvironment: () => ownComputer,
}));
vi.mock("~/state/scribe", () => ({
  scribeEnvironment: {
    session: () => ({}),
    listMeetings: {},
    readMeeting: {},
    readSharedNote: mocks.commands.readSharedNote,
    updateLiveNotes: {},
    record: mocks.commands.record,
    stopRecording: mocks.commands.stopRecording,
  },
}));
vi.mock("~/state/use-atom-command", () => ({
  useAtomCommand:
    (command: unknown) =>
    async ({ input }: { readonly input: unknown }) => {
      mocks.asked.push({ command, input });
      if (command === mocks.commands.record) {
        return { _tag: "Success", value: await mocks.record() };
      }
      if (command === mocks.commands.stopRecording) {
        return { _tag: "Success", value: { status: "stopped" } };
      }
      if (command === mocks.commands.readSharedNote) {
        return { _tag: "Success", value: mocks.sharedNote };
      }
      return { _tag: "Success", value: mocks.listing };
    },
}));
vi.mock("./AgentWaiting", () => ({ useWaitingBarAgents: () => [] }));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ui/toast")>()),
  toastManager: {
    add: (toast: { readonly title?: unknown; readonly description?: unknown }) => {
      mocks.toasts.push(toast);
      return "toast";
    },
  },
}));

const idle: ScribeSession = { found: true, recording: false, meeting: null };
const recording: ScribeSession = {
  found: true,
  recording: true,
  meeting: {
    meetingId: "m1",
    title: "Pricing sync",
    date: "2026-12-11",
    started: "",
    participants: [],
    enhanced: false,
    finished: false,
  },
};

const setup = (session: ScribeSession) => {
  mocks.session = session;
  mocks.asked.length = 0;
  mocks.toasts.length = 0;
  mocks.record = () => Promise.resolve({ status: "recording" });
  mocks.listing = { found: true, meetings: [] };
  mocks.sharedNote = null;
  localStorage.clear();
};
const asked = (command: unknown) =>
  mocks.asked.filter((one) => one.command === command).map((one) => one.input);

/** The board's meeting for one person on their own computer, with its header control. */
function Meetings({
  link,
  onAdd = () => {},
}: {
  readonly link?: BoardMeetingLinkHost | undefined;
  readonly onAdd?: (note: ScribeMeetingNote) => void;
}) {
  const meetings = useBoardMeetings({
    source: { computerId: EnvironmentId.make("own"), canAsk: false, boardMeeting: true },
    boardKey: "board",
    onAdd,
    onAsk: undefined,
    link,
  });
  return (
    <>
      {meetings.control}
      {meetings.notice}
      {meetings.dialog}
    </>
  );
}

const mine = (
  fields: Partial<Extract<BoardMeetingBadge, { kind: "mine" }>> = {},
): BoardMeetingBadge => ({
  kind: "mine",
  title: "Pricing sync",
  recording: true,
  notes: true,
  acting: false,
  ...fields,
});

it("says the board's meeting in one button named by its whole sentence, and opens Meetings", async () => {
  const onOpen = vi.fn();
  await using screen = await render(
    <BoardMeetingControl badge={{ kind: "none" }} onOpen={onOpen} />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Link a meeting" }));
  expect(onOpen).toHaveBeenCalledOnce();

  await screen.rerender(
    <BoardMeetingControl badge={{ kind: "recording", title: "Pricing sync" }} onOpen={onOpen} />,
  );
  await expect
    .element(
      screen.getByRole("button", { name: 'Scribe is recording "Pricing sync". Link it here' }),
    )
    .toBeVisible();

  await screen.rerender(<BoardMeetingControl badge={mine()} onOpen={onOpen} />);
  await expect
    .element(screen.getByRole("button", { name: 'Taking notes from "Pricing sync"' }))
    .toBeVisible();

  await screen.rerender(<BoardMeetingControl badge={mine({ acting: true })} onOpen={onOpen} />);
  await expect
    .element(
      screen.getByRole("button", {
        name: 'Taking notes from "Pricing sync" · Acting on requests',
      }),
    )
    .toBeVisible();

  await screen.rerender(
    <BoardMeetingControl badge={mine({ recording: false, notes: false })} onOpen={onOpen} />,
  );
  await expect
    .element(screen.getByRole("button", { name: 'Linked: "Pricing sync"' }))
    .toBeVisible();

  await screen.rerender(
    <BoardMeetingControl
      badge={{
        kind: "other",
        name: "Sam",
        title: "Pricing",
        face: { color: "var(--person-2)" },
        acting: false,
      }}
      onOpen={onOpen}
    />,
  );
  await expect
    .element(screen.getByRole("button", { name: 'Sam is taking notes from "Pricing"' }))
    .toBeVisible();
  expect(screen.container.querySelector("[data-person-face]")).not.toBeNull();

  // Words said in the call may change the board: everyone is told.
  await screen.rerender(
    <BoardMeetingControl
      badge={{ kind: "other", name: "Sam", title: "Pricing", acting: true }}
      onOpen={onOpen}
    />,
  );
  await expect
    .element(
      screen.getByRole("button", {
        name: 'Sam is taking notes from "Pricing" · Acting on requests',
      }),
    )
    .toBeVisible();
  expect(screen.container.querySelectorAll("svg")).toHaveLength(2);
});

it("says who takes notes to someone with no meetings of their own, and nothing else", async () => {
  await using screen = await render(
    <BoardMeetingControl
      badge={{ kind: "other", name: "Sam", title: "Pricing", acting: false }}
      onOpen={undefined}
    />,
  );
  await expect
    .element(screen.getByRole("img", { name: 'Sam is taking notes from "Pricing"' }))
    .toBeVisible();
  expect(screen.container.querySelector("button")).toBeNull();
  await screen.rerender(<BoardMeetingControl badge={{ kind: "none" }} onOpen={undefined} />);
  expect(screen.container.querySelector("[data-meeting-badge]")).toBeNull();
});

it("records with Scribe on the person's own press, once they confirm, and stops at once", async () => {
  setup(idle);
  await using screen = await render(<Meetings />);
  await userEvent.click(screen.getByRole("button", { name: "Link a meeting" }));
  await userEvent.click(page.getByRole("button", { name: "Record with Scribe" }));
  await expect.element(page.getByText("Record this call with Scribe?")).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Scribe starts recording on Studio Mac. Tell the people in the call that you're recording.",
      ),
    )
    .toBeVisible();
  // Nothing is asked of the computer until they press Record.
  expect(asked(mocks.commands.record)).toEqual([]);
  await userEvent.click(page.getByRole("button", { name: "Cancel" }));
  expect(asked(mocks.commands.record)).toEqual([]);

  // Scribe takes a while; the button says so, and claims nothing until it answers.
  let answer: (result: ScribeRecordResult) => void = () => {};
  mocks.record = () =>
    new Promise((resolve) => {
      answer = resolve;
    });
  await userEvent.click(page.getByRole("button", { name: "Record with Scribe" }));
  await userEvent.click(page.getByRole("checkbox"));
  await userEvent.click(page.getByRole("button", { name: "Record", exact: true }));
  await expect.element(page.getByRole("button", { name: "Starting…" })).toBeDisabled();
  expect(asked(mocks.commands.record)).toEqual([{ inPerson: true }]);
  answer({ status: "did_not_start" });
  await expect.element(page.getByRole("button", { name: "Record with Scribe" })).toBeEnabled();
  expect(mocks.toasts).toEqual([
    expect.objectContaining({ title: "Scribe didn't start recording." }),
  ]);

  // Scribe records: Stop needs no confirm.
  mocks.session = recording;
  await screen.rerender(<Meetings />);
  await userEvent.click(page.getByRole("button", { name: "Stop recording" }));
  await expect.element(page.getByRole("button", { name: "Stop recording" })).toBeEnabled();
  expect(asked(mocks.commands.stopRecording)).toEqual([{}]);
  expect(mocks.toasts).toHaveLength(1);
});

it("tells everyone when the note-taker's agent acts on requests, and says the note-taker's own state once", async () => {
  setup(idle);
  // A fixed clock: Sam's page said live notes run a moment ago.
  const now = "2026-12-11T10:00:00.000Z";
  using _now = vi.spyOn(Date, "now").mockReturnValue(Date.parse(now) + 1_000);
  const sams: RoomBoardMeeting = {
    meetingId: "s9",
    title: "Pricing",
    guestId: GuestId.make("sam"),
    at: now,
    live: { at: now, notes: true, acting: true },
  };
  const sent: Array<RoomBoardChange> = [];
  const host = (meeting: RoomBoardMeeting): BoardMeetingLinkHost => ({
    meeting,
    viewer: null,
    nameOf: (guestId) => (guestId === undefined ? "Ada" : "Sam"),
    send: async (change) => {
      sent.push(change);
      // An older board's keeper refuses it.
      return change.type !== "board.meeting.live";
    },
  });
  await using screen = await render(<Meetings link={host(sams)} />);
  await userEvent.click(
    screen.getByRole("button", { name: 'Sam is taking notes from "Pricing" · Acting on requests' }),
  );
  await expect
    .element(page.getByText("Sam's agent acts on requests made in the call."))
    .toBeVisible();
  expect(sent).toEqual([]);

  // The viewer's own link, with live notes not running: the board hears so, on its own.
  await screen.rerender(
    <Meetings link={host({ meetingId: "m1", title: "Pricing sync", at: now })} />,
  );
  await vi.waitFor(() =>
    expect(sent).toEqual([{ type: "board.meeting.live", live: { notes: false, acting: false } }]),
  );
});

it("puts a note shared in Scribe on the board as what people typed, with no meeting to ask about", async () => {
  setup(idle);
  const shared = { noteId: "2026-12-11-pricing", title: "Pricing", date: "2026-12-11" };
  mocks.listing = { found: true, meetings: [], shared: [{ ...shared, participants: ["Rosa"] }] };
  mocks.sharedNote = {
    note: { ...shared, participants: ["Rosa"] },
    text: "---\ntype: meeting\n---\n\n- Annual plan first\n",
    enhanced: false,
  };
  const onAdd = vi.fn();
  await using screen = await render(<Meetings onAdd={onAdd} />);
  await userEvent.click(screen.getByRole("button", { name: "Link a meeting" }));
  await expect.element(page.getByText("11 Dec 2026 · Rosa")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Add Pricing to the board" }));
  await vi.waitFor(() =>
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        meetingId: "",
        title: "Pricing",
        date: "2026-12-11",
        topics: [{ title: "Notes", points: ["Annual plan first"] }],
      }),
    ),
  );
  expect(asked(mocks.commands.readSharedNote)).toEqual([{ noteId: "2026-12-11-pricing" }]);
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});
