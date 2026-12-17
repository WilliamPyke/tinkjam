import type { BoardVoiceEvent, BoardVoiceSayInput } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { fakeTimers } from "../../../test/render";
import {
  type BoardVoiceHost,
  type BoardVoiceLink,
  type BoardVoiceStore,
  STOP_GIVE_UP_MS,
  createBoardVoice,
} from "./boardVoiceSession";

type Answer = (input: BoardVoiceSayInput) => ReadonlyArray<BoardVoiceEvent>;

const end = (clauseId: string, changed = 0): BoardVoiceEvent => ({
  type: "end",
  clauseId,
  changed,
  ms: { total: 0 },
});
const lost: Answer = ({ clauseId }) => [
  { type: "error", clauseId, reason: "no_session", message: "" },
  end(clauseId),
];
const hello: Answer = ({ clauseId }) => [{ type: "say", clauseId, text: "Hello." }, end(clauseId)];
const added: Answer = ({ clauseId }) => [
  { type: "done", clauseId, change: "add", ids: ["n"] },
  { type: "end", clauseId, turnId: "voice:1", changed: 1, ms: { total: 0 } },
];
const yellow: Answer = ({ clauseId }) => [
  { type: "edit", clauseId, edit: { do: "color", ids: ["a"], color: "yellow" } },
  end(clauseId),
];

/**
 * A board's voice over a computer that answers each start and each sentence from these lists. A
 * start of `unsupported` is a Tinkjam Sync that predates talking to the board, and of null a
 * computer that did not answer; a sentence of `hang` is never answered.
 */
function voice(script: {
  readonly starts: ReadonlyArray<string | null>;
  readonly answers: ReadonlyArray<Answer | "hang">;
}) {
  const board = { depth: 0 };
  const starts = [...script.starts];
  const answers = [...script.answers];
  const sent: Array<string> = [];
  const ended: Array<string> = [];
  const onAsk = vi.fn(async () => true);
  const onStopBox = vi.fn((_boxId: string) => {});
  const onUndo = vi.fn(() => {
    board.depth -= 1;
    return true;
  });
  const onUndoAgent = vi.fn((_turnId?: string) => true);
  const link: BoardVoiceLink = {
    start: async () => {
      const sessionId = starts.shift() ?? null;
      if (sessionId === null || sessionId === "unsupported") return sessionId;
      return { status: "ready", sessionId, speech: false };
    },
    say: async (input, onEvent) => {
      sent.push(`${input.sessionId}: ${input.text}`);
      const answer = answers.shift();
      if (answer === "hang") return new Promise<boolean>(() => {});
      for (const event of answer?.(input) ?? []) onEvent(event);
      return true;
    },
    stop: async () => {},
    end: async (sessionId) => {
      ended.push(sessionId);
    },
  };
  const host = (): BoardVoiceHost => ({
    surfaceRef: { current: null },
    board: { positions: {}, notes: [], edges: [] },
    viewer: null,
    selection: new Set(),
    presenting: false,
    undoDepth: board.depth,
    labelOf: (note) => note.text,
    pointer: () => null,
    seen: () => ({ x: 0, y: 0, width: 1_000, height: 700 }),
    onSelect: () => {},
    onShowCard: () => {},
    onZoomToCard: () => {},
    onFrame: () => {},
    onFit: () => {},
    onZoomToSelection: () => {},
    onZoomBy: () => {},
    onPanBy: () => {},
    onUndo,
    onColor: (ids) => {
      board.depth += 1;
      return ids.length;
    },
    ownBox: "box",
    ownBoxes: ["box"],
    onAsk,
    onStopBox,
    onUndoAgent,
  });
  const store = createBoardVoice({
    host,
    env: () => ({
      link,
      computer: true,
      computerName: "Desk",
      speech: null,
      speechMissing: "consent",
    }),
  });
  store.toggle();
  return {
    store,
    board,
    sent,
    ended,
    onAsk,
    onStopBox,
    onUndo,
    onUndoAgent,
    [Symbol.dispose]: () => store.dispose(),
  };
}

const line = (store: BoardVoiceStore) => store.snapshot().line?.text;

describe("a board's voice and the person's computer", () => {
  it("sends the same words to a fresh session when their computer forgot the old one", async () => {
    using world = voice({ starts: ["one", "two"], answers: [lost, hello] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));
    world.store.type("what is on this board?");
    await vi.waitFor(() => expect(line(world.store)).toBe("Hello."));
    expect(world.sent).toEqual(["one: what is on this board?", "two: what is on this board?"]);
  });

  it("keeps the session when talking is switched off and on again before their computer answered", async () => {
    // Their computer gives the same board and box the same session both times.
    using world = voice({ starts: ["one", "one"], answers: [hello] });
    world.store.toggle();
    world.store.toggle();
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));
    world.store.type("what is on this board?");
    await vi.waitFor(() => expect(line(world.store)).toBe("Hello."));
    expect(world.ended).toEqual([]);
    expect(world.sent).toEqual(["one: what is on this board?"]);
  });

  it("waits for a computer that is away, and never hands its sentence to the agent box", async () => {
    using world = voice({ starts: ["one", null, "two"], answers: [lost, hello] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));
    world.store.type("what is on this board?");
    await vi.waitFor(() =>
      expect(line(world.store)).toBe(
        "Your computer is not answering. Check that Tinkjam Sync is running on it, then say that again.",
      ),
    );
    expect(world.store.snapshot()).toMatchObject({ model: "fast", waiting: null, running: null });
    // It is back: the next sentence warms a new session by itself.
    world.store.type("and now?");
    await vi.waitFor(() => expect(line(world.store)).toBe("Hello."));
    expect(world.sent).toEqual(["one: what is on this board?", "two: and now?"]);
    expect(world.onAsk).not.toHaveBeenCalled();
  });

  it("takes a first start that did not answer as a computer that is away, not an older Tinkjam Sync", async () => {
    using world = voice({ starts: [null, "one"], answers: [hello] });
    await vi.waitFor(() => expect(line(world.store)).toMatch(/^Your computer is not answering/));
    expect(world.store.snapshot()).toMatchObject({ model: "fast", modelNote: null });
    world.store.type("what is on this board?");
    await vi.waitFor(() => expect(line(world.store)).toBe("Hello."));
    expect(world.sent).toEqual(["one: what is on this board?"]);
    expect(world.onAsk).not.toHaveBeenCalled();
  });

  it("sends sentences to the agent box when their Tinkjam Sync is older, and Stop stops that box only after one was sent", async () => {
    using world = voice({ starts: ["unsupported"], answers: [] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("slow"));
    expect(world.store.snapshot().modelNote).toMatch(/older Tinkjam Sync/);
    // Nothing they said went to their agent box yet: whatever it is doing is not theirs to stop here.
    world.store.stop();
    expect(world.onStopBox).not.toHaveBeenCalled();

    world.store.type("what is on this board?");
    await vi.waitFor(() =>
      expect(world.onAsk).toHaveBeenCalledWith("box", "what is on this board?"),
    );
    world.store.stop();
    expect(world.onStopBox).toHaveBeenCalledExactlyOnceWith("box");
    // Stopped: a second Stop has nothing of theirs left to stop.
    world.store.stop();
    expect(world.onStopBox).toHaveBeenCalledTimes(1);
  });

  it("lets go of a stopped sentence their computer never ends, and starts a fresh session for the next", async () => {
    using _timers = fakeTimers();
    using world = voice({ starts: ["one", "two"], answers: ["hang", hello] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));
    world.store.type("what is on this board?");
    await vi.waitFor(() => expect(world.store.snapshot().running).toBe("what is on this board?"));

    world.store.stop();
    vi.advanceTimersByTime(STOP_GIVE_UP_MS - 1);
    expect(world.store.snapshot().running).toBe("what is on this board?");
    vi.advanceTimersByTime(1);
    expect(world.store.snapshot().running).toBeNull();
    expect(line(world.store)).toBe(
      "Stopped here, but your computer did not answer. Check that Tinkjam Sync is running on it.",
    );
    expect(world.ended).toEqual(["one"]);

    world.store.type("and now?");
    await vi.waitFor(() => expect(line(world.store)).toBe("Hello."));
    expect(world.sent).toEqual(["one: what is on this board?", "two: and now?"]);
  });

  it("saying undo takes back what the last sentence had their agent do, not an older edit of their own", async () => {
    using world = voice({ starts: ["one"], answers: [added] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));
    world.board.depth = 1;
    world.store.type("what are the three biggest risks here?");
    await vi.waitFor(() => expect(world.store.snapshot().canUndo).toBe(true));

    world.store.type("undo");
    expect(line(world.store)).toBe("Undone.");
    expect(world.onUndoAgent).toHaveBeenCalledWith("voice:1");
    expect(world.onUndo).not.toHaveBeenCalled();
    // Nothing of that sentence is left: the next undo is the board's own.
    world.store.type("undo");
    expect(world.onUndo).toHaveBeenCalledTimes(1);
  });

  it("Undo takes back a sentence's own edit, but not once the person changed the board after it", async () => {
    using _timers = fakeTimers();
    using world = voice({ starts: ["one"], answers: [yellow, yellow] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));

    world.store.type("make that one yellow");
    await vi.waitFor(() => expect(world.store.snapshot().canUndo).toBe(true));
    expect(line(world.store)).toBe("Made it yellow.");
    vi.advanceTimersByTime(500);
    world.store.undo();
    expect(line(world.store)).toBe("Undone.");
    expect(world.board.depth).toBe(0);

    world.store.type("make that one yellow");
    await vi.waitFor(() => expect(world.store.snapshot().canUndo).toBe(true));
    vi.advanceTimersByTime(500);
    world.board.depth += 1;
    world.store.undo();
    expect(line(world.store)).toBe("You changed the board after that. Use the board's own Undo.");
    expect(world.onUndo).toHaveBeenCalledTimes(1);
  });
});
