import { describe, expect, it } from "vite-plus/test";

import type { BoardAgentStatus } from "./boardAgents.logic";
import {
  type BoardCodeRow,
  boardCodeGroups,
  boardCodeOffer,
  boardCodeShown,
  boardCodeStateLine,
  boardCodeStatus,
  boardCodeTone,
} from "./boardCode.logic";

const row = (
  id: string,
  fields: Partial<Omit<BoardCodeRow, "id" | "status">> & { readonly kind?: "working" | "done" },
): BoardCodeRow => ({
  id,
  own: false,
  whose: "Owner",
  person: undefined,
  activity: 0,
  ...fields,
  status: { kind: fields.kind ?? "done" },
});

describe("boardCodeGroups", () => {
  it("lists the viewer's own agents first, then each other person's under their name", () => {
    const groups = boardCodeGroups([
      row("sam-1", { whose: "Sam", person: "sam", activity: 5 }),
      row("mine-old", { own: true, whose: "You", person: "me", activity: 1 }),
      row("ana-1", { whose: "Ana", person: "ana" }),
      row("sam-2", { whose: "Sam", person: "sam", activity: 1, kind: "working" }),
      row("mine-new", { own: true, whose: "You", person: "me", activity: 9 }),
    ]);
    expect(groups.map((group) => [group.title, group.rows.map((agent) => agent.id)])).toEqual([
      [null, ["mine-new", "mine-old"]],
      ["Ana", ["ana-1"]],
      ["Sam", ["sam-2", "sam-1"]],
    ]);
  });

  it("keeps two people with the same name apart, and has no group for nobody", () => {
    const groups = boardCodeGroups([
      row("a", { whose: "Sam", person: "sam-1" }),
      row("b", { whose: "Sam", person: "sam-2" }),
    ]);
    expect(groups.map((group) => group.rows.length)).toEqual([1, 1]);
    expect(boardCodeGroups([])).toEqual([]);
  });
});

describe("boardCodeShown", () => {
  const groups = boardCodeGroups([
    row("theirs", { whose: "Sam", person: "sam" }),
    row("mine", { own: true }),
  ]);

  it.each<[string, string | null, boolean, string | undefined]>([
    ["opens on the first agent when none was picked", null, false, "mine"],
    ["opens on the list alone in a narrow window", null, true, undefined],
    ["shows the one picked", "theirs", true, "theirs"],
    ["falls back to the first when the one picked is gone", "gone", false, "mine"],
    ["falls back to the list in a narrow window", "gone", true, undefined],
  ])("%s", (_name, picked, listFirst, shown) => {
    expect(boardCodeShown(groups, picked, listFirst)?.id).toBe(shown);
  });
});

describe("boardCodeStateLine", () => {
  const say = (
    status: BoardAgentStatus,
    fields: Partial<Parameters<typeof boardCodeStateLine>[0]> = {},
  ) =>
    boardCodeStateLine({
      status,
      own: true,
      whose: "Sam",
      sender: "Ana",
      task: undefined,
      work: undefined,
      ...fields,
    });

  it.each<[string, string]>([
    [say({ kind: "needs-you", need: "approval" }), "Waiting for you"],
    [say({ kind: "needs-you", need: "request" }), "Waiting for you to press Send"],
    [say({ kind: "working" }), "Working"],
    [say({ kind: "working" }, { task: "Write the brief" }), "Working on Write the brief"],
    [say({ kind: "queued" }), "Waiting its turn"],
    [say({ kind: "waiting" }), "Waiting for you"],
    [say({ kind: "waiting" }, { own: false }), "Waiting for Sam"],
    [say({ kind: "unsent" }), "Waiting for Ana to press Send"],
    [say({ kind: "failed" }), "Failed"],
    [say({ kind: "offline" }), "Your computer is not connected"],
    [say({ kind: "offline" }, { own: false }), "Computer offline"],
    [say({ kind: "done" }), "Done"],
    [say({ kind: "done" }, { work: "Added 2 tasks" }), "Done · Added 2 tasks"],
    [say({ kind: "idle" }), "Nothing asked yet"],
  ])("says %s", (line, expected) => {
    expect(line).toBe(expected);
  });

  it("says an own agent that waits on its person needs them, whatever the board heard", () => {
    expect(boardCodeStatus({ kind: "done" }, true)).toEqual({
      kind: "needs-you",
      need: "approval",
    });
    expect(boardCodeStatus({ kind: "needs-you", need: "request" }, true)).toEqual({
      kind: "needs-you",
      need: "request",
    });
    expect(boardCodeStatus({ kind: "working" }, false)).toEqual({ kind: "working" });
  });

  it("marks only what needs the viewer as waiting", () => {
    expect(boardCodeTone({ kind: "needs-you", need: "approval" })).toBe("wait");
    expect(boardCodeTone({ kind: "waiting" })).toBe("quiet");
    expect(boardCodeTone({ kind: "working" })).toBe("working");
    expect(boardCodeTone({ kind: "failed" })).toBe("failed");
  });
});

describe("boardCodeOffer", () => {
  const can = {
    viewOnly: false,
    holdsAgents: true,
    canBring: false,
    hasComputer: true,
    away: false,
  };

  it.each<[string, Parameters<typeof boardCodeOffer>[0], ReturnType<typeof boardCodeOffer>]>([
    ["a visitor who can only look", { ...can, viewOnly: true, canAdd: true }, "view-only"],
    [
      "a board that runs no agents",
      { ...can, holdsAgents: false, canAdd: false },
      "no-agents-here",
    ],
    [
      "someone with no computer connected",
      { ...can, canBring: true, hasComputer: false, canAdd: false },
      "connect",
    ],
    ["someone whose agent is not here yet", { ...can, canBring: true, canAdd: false }, "bring"],
    [
      "someone whose computer dropped",
      { ...can, canBring: true, away: true, canAdd: false },
      "away",
    ],
    ["someone whose agent is here", { ...can, canAdd: true }, "add"],
    ["someone who cannot add another", { ...can, canAdd: false }, null],
  ])("offers the right way in to %s", (_name, input, offer) => {
    expect(boardCodeOffer(input)).toBe(offer);
  });
});
