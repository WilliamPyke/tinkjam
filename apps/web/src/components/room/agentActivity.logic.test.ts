import type { RoomBoard, RoomBoardAgentTurn, RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { artAgentFor } from "../brand/agentArt";
import {
  type AgentStep,
  agentStepAfter,
  agentStepSlots,
  agentStepsQueued,
  boardAgentCursorName,
  boardAgentDriver,
  boardAgentIcon,
  boardAgentSteps,
  slideElementSpot,
} from "./agentActivity.logic";

const note = (id: string, fields: Partial<RoomBoardNote> = {}): RoomBoardNote =>
  ({ id, text: id, x: 0, y: 0, ...fields }) as RoomBoardNote;

const board = (notes: ReadonlyArray<RoomBoardNote>, more: Partial<RoomBoard> = {}): RoomBoard => ({
  positions: {},
  notes: [...notes],
  ...more,
});

const turn = (
  id: string,
  boxId: string,
  at: string,
  cards: RoomBoardAgentTurn["cards"],
  edges?: RoomBoardAgentTurn["edges"],
): RoomBoardAgentTurn => ({ id, boxId, at, cards, ...(edges === undefined ? {} : { edges }) });

const state = (text: string, x = 0, y = 0) => ({ text, x, y });

const page = (turnId: string, updatedAt: string, body: string, boxId = "box-a") => ({
  body,
  turnId,
  updatedAt,
  boxId,
});

describe("boardAgentSteps", () => {
  it("tells added, changed and moved cards and drawn lines apart, in the turn's order, per agent", () => {
    const before = board([
      note("box-a", { kind: "thread" }),
      note("old", { x: 10, y: 10 }),
      note("still"),
    ]);
    const after = board(
      [
        note("box-a", { kind: "thread" }),
        note("old", { x: 300, y: 10 }),
        note("still", { text: "edited" }),
        note("new", { x: 50 }),
        note("other"),
      ],
      {
        edges: [{ id: "line-1", from: "note:old", to: "note:new" }],
        agentTurns: [
          turn(
            "t1",
            "box-a",
            "2026-12-01T10:00:00Z",
            [
              { id: "new", after: state("new", 50) },
              { id: "old", before: state("old", 10, 10), after: state("old", 300, 10) },
              { id: "still", before: state("still"), after: state("edited") },
            ],
            [{ id: "line-1", from: "note:old", to: "note:new" }],
          ),
          turn("t2", "box-b", "2026-12-01T10:00:01Z", [{ id: "other", after: state("other") }]),
        ],
      },
    );
    expect(boardAgentSteps(before, after)).toEqual([
      { boxId: "box-a", kind: "added", ref: "note:new" },
      { boxId: "box-a", kind: "moved", ref: "note:old", from: { x: 10, y: 10 } },
      { boxId: "box-a", kind: "changed", ref: "note:still" },
      { boxId: "box-a", kind: "line", ref: "line-1", ends: { from: "note:old", to: "note:new" } },
      { boxId: "box-b", kind: "added", ref: "note:other" },
    ]);
  });

  it("plays only what a turn did since the last board, never an undone turn", () => {
    const first = turn("t1", "box-a", "2026-12-01T10:00:00Z", [{ id: "a", after: state("a") }]);
    const before = board([note("a")], { agentTurns: [first] });
    const again = board([note("a"), note("b")], {
      agentTurns: [
        {
          ...first,
          at: "2026-12-01T10:00:05Z",
          cards: [...first.cards, { id: "b", after: state("b") }],
        },
      ],
    });
    expect(boardAgentSteps(before, again)).toEqual([
      { boxId: "box-a", kind: "added", ref: "note:b" },
    ]);
    const undone = board([], {
      agentTurns: [{ ...first, at: "2026-12-01T10:00:09Z", undone: true }],
    });
    expect(boardAgentSteps(before, undone)).toEqual([]);
    expect(boardAgentSteps(before, board([note("a"), note("x")], { agentTurns: [first] }))).toEqual(
      [],
    );
  });

  it("finds a page an agent's reply filled, and not one a person wrote, restored or pasted", () => {
    const filled = page("run-1", "2026-12-01T10:00:00Z", "<p>one</p>");
    const before = board([note("slide", { kind: "artifact", artifact: filled })]);
    const reply = page("run-2", "2026-12-01T10:05:00Z", "<p>two</p>", "box-b");
    expect(
      boardAgentSteps(
        before,
        board([note("slide", { kind: "artifact", artifact: { ...reply, previous: filled } })]),
      ),
    ).toEqual([
      {
        boxId: "box-b",
        kind: "filled",
        ref: "note:slide",
        pages: { before: "<p>one</p>", after: "<p>two</p>" },
      },
    ]);
    const byHand = { ...reply, byHand: true as const };
    expect(
      boardAgentSteps(before, board([note("slide", { kind: "artifact", artifact: byHand })])),
    ).toEqual([]);
    const swapped = board([
      note("slide", { kind: "artifact", artifact: { ...reply, previous: filled } }),
    ]);
    expect(
      boardAgentSteps(
        swapped,
        board([note("slide", { kind: "artifact", artifact: { ...filled, previous: reply } })]),
      ),
    ).toEqual([]);
    const pasted = note("copy", { kind: "artifact", artifact: filled });
    expect(boardAgentSteps(before, board([...before.notes, pasted]))).toEqual([]);
    const written = note("fresh", { kind: "artifact", artifact: reply });
    expect(boardAgentSteps(before, board([...before.notes, written]))).toEqual([
      { boxId: "box-b", kind: "added", ref: "note:fresh" },
    ]);
  });

  it("finds an agent's answer on a comment thread or a task", () => {
    const comment = note("c", { kind: "comment", replies: [] });
    const task = note("t", { kind: "task" });
    const before = board([comment, task]);
    const after = board([
      {
        ...comment,
        replies: [
          { id: "r1", text: "hi", at: "2026-12-01T10:00:00Z" },
          {
            id: "r2",
            text: "answer",
            at: "2026-12-01T10:00:01Z",
            agent: { turnId: "run", boxId: "box-a" },
          },
        ],
      } as RoomBoardNote,
      { ...task, answer: { excerpt: "done", turnId: "run", boxId: "box-c" } },
    ]);
    expect(boardAgentSteps(before, after)).toEqual([
      { boxId: "box-a", kind: "answered", ref: "note:c" },
      { boxId: "box-c", kind: "answered", ref: "note:t" },
    ]);
  });
});

describe("agentStepsQueued", () => {
  it("keeps a short run whole and a long one to its first few and its last", () => {
    expect(agentStepsQueued([1], [2, 3])).toEqual([1, 2, 3]);
    const burst = Array.from({ length: 50 }, (_, index) => index);
    expect(agentStepsQueued([], burst, 5)).toEqual([0, 1, 2, 3, 49]);
    expect(agentStepsQueued([0, 1, 2], [3, 4, 5, 6], 5)).toEqual([0, 1, 2, 3, 6]);
  });
});

describe("agentStepSlots", () => {
  it("plays a short run a step apart, and a burst in the same time with the cursor at a few", () => {
    expect(agentStepSlots(3, 1_000, 900)).toEqual([
      { at: 1_000, visit: true },
      { at: 1_900, visit: true },
      { at: 2_800, visit: true },
    ]);
    const burst = agentStepSlots(50, 1_000, 900, 5);
    const times = burst.map((slot) => slot.at);
    expect(times).toEqual(times.toSorted((a, b) => a - b));
    expect(new Set(times).size).toBe(50);
    expect([times[0], times.at(-1)]).toEqual([1_000, 1_000 + 4 * 900]);
    expect(burst.flatMap((slot, index) => (slot.visit ? [index] : []))).toEqual([
      0, 12, 25, 37, 49,
    ]);
  });
});

describe("agentStepAfter", () => {
  const moved = (x: number): AgentStep => ({
    boxId: "box-a",
    kind: "moved",
    ref: "note:n",
    from: { x, y: 0 },
  });
  const added: AgentStep = { boxId: "box-a", kind: "added", ref: "note:n" };
  const changed: AgentStep = { boxId: "box-a", kind: "changed", ref: "note:n" };
  it("shows a card changed twice before it played once: added where it ended, moved from where it began", () => {
    expect(agentStepAfter(added, moved(40))).toEqual(added);
    expect(agentStepAfter(moved(0), moved(40))).toEqual(moved(0));
    expect(agentStepAfter(moved(0), changed)).toEqual(moved(0));
    expect(agentStepAfter(changed, moved(40))).toEqual(moved(40));
  });
});

describe("agent names", () => {
  const people = { guests: [{ id: "maya", name: "Maya" }], viewer: null };
  it("says whose agent it is and what kind, and which box when someone has two", () => {
    const box = { id: "b1", guestId: "maya", title: "Pricing" };
    expect(boardAgentCursorName(box, [box], people, "claudeAgent")).toBe("Maya's Claude");
    expect(boardAgentCursorName(box, [box], people, null)).toBe("Maya's agent");
    const second = { id: "b2", guestId: "maya", title: "Launch" };
    expect(boardAgentCursorName(box, [box, second], people, "codex")).toBe(
      "Maya's Codex · Pricing",
    );
    const own = { id: "thread", title: "Room" };
    expect(boardAgentCursorName(own, [own], { ...people, viewer: "maya" }, "grok")).toBe(
      "Owner's Grok",
    );
    expect(boardAgentCursorName(own, [own], people, "grok")).toBe("Your Grok");
  });

  it("reads an agent's kind from its model's names", () => {
    expect(boardAgentDriver([undefined, "Claude Sonnet 4.5"])).toBe("claudeAgent");
    expect(boardAgentDriver(["codex"])).toBe("codex");
    expect(boardAgentDriver(["GPT-5"])).toBe("codex");
    expect(boardAgentDriver(["my-local-model"])).toBeNull();
    // Its mark: the OpenAI one for a GPT model, a robot (null) for one that does not say.
    expect(boardAgentIcon(["GPT-6-Astra"])).toBe(artAgentFor("codex")?.icon);
    expect(boardAgentIcon([undefined, "my-local-model"])).toBeNull();
  });
});

describe("slideElementSpot", () => {
  it("reads where an element sits from its inline style", () => {
    expect(
      slideElementSpot('<h1 style="position:absolute;left:128px;top:160px;width:1500px;margin:0">'),
    ).toEqual({ x: 128, y: 160, width: 1500, height: 120 });
    expect(slideElementSpot("<p>loose</p>")).toBeNull();
  });
});
