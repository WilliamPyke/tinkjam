import type { BoardVoiceEvent, BoardVoiceSayInput, RoomBoardAgentTurn } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { fakeTimers, stubGlobal } from "../../../test/render";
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
  const board = {
    depth: 0,
    working: false,
    turns: [] as Array<RoomBoardAgentTurn>,
    end: null as { outcome: "done" | "stopped" | "failed"; at: string } | null,
  };
  // Everything that would select a card or move the view.
  const moved = vi.fn();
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
    board: { positions: {}, notes: [], edges: [], agentTurns: board.turns },
    viewer: null,
    selection: new Set(),
    presenting: false,
    undoDepth: board.depth,
    labelOf: (note) => note.text,
    pointer: () => null,
    seen: () => ({ x: 0, y: 0, width: 1_000, height: 700 }),
    onSelect: moved,
    onShowCard: moved,
    onZoomToCard: moved,
    onFrame: moved,
    onFit: moved,
    onZoomToSelection: moved,
    onZoomBy: moved,
    onPanBy: moved,
    onReveal: moved,
    boxWorking: () => board.working,
    boxEnd: () => board.end,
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
    moved,
    [Symbol.dispose]: () => store.dispose(),
  };
}

const line = (store: BoardVoiceStore) => store.snapshot().line?.text;

/**
 * The browser's own speech recognition, which the test speaks through: each sentence said is a
 * final result, as the browser gives one.
 */
function browserSpeech() {
  const heard: Array<string> = [];
  let result: ((event: { resultIndex: number; results: ArrayLike<unknown> }) => void) | null = null;
  class Recognition {
    set onresult(handler: typeof result) {
      result = handler;
    }
    start() {}
    abort() {}
  }
  const stub = stubGlobal("SpeechRecognition", Recognition);
  return {
    say: (sentence: string) => {
      heard.push(sentence);
      result?.({
        resultIndex: 0,
        results: heard.map((transcript) => ({ isFinal: true, 0: { transcript } })),
      });
    },
    [Symbol.dispose]: () => stub[Symbol.dispose](),
  };
}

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
    await vi.waitFor(() => expect(world.onAsk).toHaveResolvedTimes(1));
    world.store.stop();
    expect(world.onStopBox).toHaveBeenCalledExactlyOnceWith("box");
    // Stopped: a second Stop has nothing of theirs left to stop.
    world.store.stop();
    expect(world.onStopBox).toHaveBeenCalledTimes(1);
  });

  it("asks the box to stop again when its run only began after Stop was pressed", async () => {
    using _timers = fakeTimers();
    using world = voice({ starts: ["unsupported"], answers: [] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("slow"));
    world.store.type("write a poem");
    await vi.waitFor(() => expect(world.onAsk).toHaveResolvedTimes(1));
    world.store.stop();
    expect(world.onStopBox).toHaveBeenCalledTimes(1);

    world.board.working = true;
    vi.advanceTimersByTime(1_200);
    expect(world.onStopBox).toHaveBeenCalledTimes(2);
    world.board.working = false;
    vi.advanceTimersByTime(300);
    // Stopped now: a run the person starts in the box afterwards is theirs to keep.
    world.board.working = true;
    vi.advanceTimersByTime(5_000);
    expect(world.onStopBox).toHaveBeenCalledTimes(2);
  });

  it("adds what is said next to the request their agent works on, not to the quick model", async () => {
    using _timers = fakeTimers();
    using world = voice({
      starts: ["s1"],
      answers: [
        ({ clauseId }) => [
          { type: "handoff", clauseId, prompt: "Make a deck about pricing" },
          end(clauseId),
        ],
      ],
    });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("fast"));
    world.store.type("make a deck about pricing");
    await vi.waitFor(() => expect(world.onAsk).toHaveResolvedTimes(1));
    world.board.working = true;

    world.store.type("mention churn in it");
    vi.advanceTimersByTime(1_000);
    expect(world.sent).toHaveLength(1);
    expect(world.onAsk).toHaveBeenCalledTimes(1);
    expect(world.store.snapshot().later).toBe("mention churn in it");
  });

  it("sends three sentences said in a row to the agent box as one request, once they pause", async () => {
    using _timers = fakeTimers();
    using speech = browserSpeech();
    using world = voice({ starts: ["unsupported"], answers: [] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("slow"));
    world.store.chooseBrowserSpeech();

    speech.say("Make a deck about pricing");
    vi.advanceTimersByTime(1_200);
    speech.say("Use the churn numbers");
    vi.advanceTimersByTime(1_200);
    speech.say("Keep it short");
    vi.advanceTimersByTime(1_900);
    expect(world.onAsk).not.toHaveBeenCalled();
    expect(world.store.snapshot().gathering).toBe(
      "Make a deck about pricing. Use the churn numbers. Keep it short.",
    );

    vi.advanceTimersByTime(200);
    expect(world.onAsk).toHaveBeenCalledExactlyOnceWith(
      "box",
      "Make a deck about pricing. Use the churn numbers. Keep it short.",
    );
    expect(world.store.snapshot()).toMatchObject({
      gathering: null,
      asked: { text: "Make a deck about pricing. Use the churn numbers. Keep it short." },
    });
    // The box is where it was: nothing was selected, and the view did not move.
    expect(world.moved).not.toHaveBeenCalled();
  });

  it("sends nothing when Stop comes before the pause", async () => {
    using _timers = fakeTimers();
    using speech = browserSpeech();
    using world = voice({ starts: ["unsupported"], answers: [] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("slow"));
    world.store.chooseBrowserSpeech();

    speech.say("Make a deck about pricing");
    vi.advanceTimersByTime(1_000);
    expect(world.store.busy()).toBe(true);
    world.store.stop();
    vi.advanceTimersByTime(10_000);
    expect(world.onAsk).not.toHaveBeenCalled();
    expect(world.onStopBox).not.toHaveBeenCalled();
    expect(world.store.snapshot()).toMatchObject({ gathering: null, asked: null });
    expect(line(world.store)).toBe("Not sent.");
  });

  it("keeps what is said while the agent box works for one request after it, and says what the work changed", async () => {
    using _timers = fakeTimers();
    using world = voice({ starts: ["unsupported"], answers: [] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("slow"));
    world.store.type("make a deck about pricing");
    await vi.waitFor(() => expect(world.onAsk).toHaveResolvedTimes(1));
    world.board.working = true;
    vi.advanceTimersByTime(1_000);

    world.store.type("use the churn numbers");
    world.store.type("keep it short");
    vi.advanceTimersByTime(5_000);
    expect(world.onAsk).toHaveBeenCalledTimes(1);
    expect(world.store.snapshot()).toMatchObject({
      asked: { text: "make a deck about pricing" },
      later: "use the churn numbers. keep it short",
    });
    expect(world.store.snapshot().asked?.seconds).toBeGreaterThanOrEqual(5);

    world.board.turns.push({
      id: "run:1",
      boxId: "box",
      at: "2026-12-21T10:00:00.000Z",
      cards: [{ id: "n", after: { text: "Pricing", x: 0, y: 0 } }],
    });
    world.board.working = false;
    world.board.end = { outcome: "done", at: "2026-12-21T10:00:01.000Z" };
    vi.advanceTimersByTime(300);
    expect(world.onAsk).toHaveBeenCalledTimes(2);
    expect(world.onAsk).toHaveBeenLastCalledWith("box", "use the churn numbers. keep it short");
    expect(world.store.snapshot()).toMatchObject({
      asked: { text: "use the churn numbers. keep it short" },
      later: null,
    });

    // The second request changed nothing on the board: its reply is in the box.
    await vi.waitFor(() => expect(world.onAsk).toHaveResolvedTimes(2));
    world.board.end = { outcome: "done", at: "2026-12-21T10:00:09.000Z" };
    vi.advanceTimersByTime(300);
    expect(world.store.snapshot()).toMatchObject({ asked: null, canUndo: false });
    expect(line(world.store)).toBe("Done. The reply is in your agent box.");
    expect(world.moved).not.toHaveBeenCalled();
  });

  it("says what the agent box's work added, and Undo takes that work back", async () => {
    using _timers = fakeTimers();
    using world = voice({ starts: ["unsupported"], answers: [] });
    await vi.waitFor(() => expect(world.store.snapshot().model).toBe("slow"));
    world.store.type("what are the three biggest risks here?");
    await vi.waitFor(() => expect(world.onAsk).toHaveResolvedTimes(1));
    world.board.working = true;
    vi.advanceTimersByTime(300);
    world.board.turns.push({
      id: "run:1",
      boxId: "box",
      at: "2026-12-21T10:00:00.000Z",
      cards: [{ id: "n", after: { text: "Pricing", x: 0, y: 0 } }],
    });
    world.board.working = false;
    vi.advanceTimersByTime(600);
    expect(line(world.store)).toBe("Added 1 note.");
    expect(world.store.snapshot()).toMatchObject({ asked: null, landed: ["note:n"] });

    world.store.undo();
    expect(world.onUndoAgent).toHaveBeenCalledWith("run:1");
    expect(world.onUndo).not.toHaveBeenCalled();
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
