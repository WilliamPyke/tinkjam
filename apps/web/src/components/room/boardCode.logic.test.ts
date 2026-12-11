import { describe, expect, it } from "vite-plus/test";

import type { RoomBoardNote } from "@t3tools/contracts";

import type { BoardAgentStatus } from "./boardAgents.logic";
import {
  type BoardCodeRow,
  boardCodeArtifactMaxWidth,
  boardCodeArtifactShown,
  boardCodeArtifacts,
  boardCodeDeckMarks,
  boardCodeGroups,
  boardCodeLayout,
  boardCodeListFolded,
  boardCodeOffer,
  boardCodeRewritesLine,
  boardCodeShown,
  boardCodeStateLine,
  boardCodeStatus,
  boardCodeSuggestionsRow,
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

  it("puts the suggestions count on the viewer's agent that makes them, else their first", () => {
    const mine = boardCodeGroups([
      row("theirs", { whose: "Sam", person: "sam" }),
      row("new", { own: true, activity: 9 }),
      row("reads", { own: true, activity: 1 }),
    ]);
    const keyOf = (id: string) => `key-${id}`;
    expect(boardCodeSuggestionsRow(mine, keyOf, "key-reads")).toBe("reads");
    expect(boardCodeSuggestionsRow(mine, keyOf, "key-elsewhere")).toBe("new");
    expect(boardCodeSuggestionsRow(mine, keyOf, "key-theirs")).toBe("new");
    expect(
      boardCodeSuggestionsRow(boardCodeGroups([row("theirs", {})]), keyOf, undefined),
    ).toBeUndefined();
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

describe("an agent's artifacts in Code", () => {
  const artifact = (id: string, updatedAt?: string): RoomBoardNote => ({
    id,
    text: ` ${id} `,
    x: 0,
    y: 0,
    kind: "artifact",
    ...(updatedAt === undefined ? {} : { artifact: { body: "Words", turnId: "t", updatedAt } }),
  });
  const note: RoomBoardNote = { id: "note", text: "A note", x: 0, y: 0 };
  const breakdown = artifact("Breakdown", "2026-12-08T10:00:00.000Z");
  const web = artifact("Web", "2026-12-08T12:00:00.000Z");
  const mobile = artifact("Mobile");

  it("lists those its replies can rewrite, then those that go with its prompts, each once", () => {
    const listed = boardCodeArtifacts({
      rewritable: [breakdown, mobile],
      // A view of Breakdown goes as Breakdown; a note is no artifact; one that left the board is none.
      carried: [web, breakdown, note, undefined, web],
    });
    expect(listed.map((one) => [one.id, one.title, one.rewritable])).toEqual([
      ["Breakdown", "Breakdown", true],
      ["Mobile", "Mobile", true],
      ["Web", "Web", false],
    ]);
    expect(listed.map((one) => one.changedAt > 0)).toEqual([true, false, true]);
    expect(boardCodeArtifacts({ rewritable: [], carried: [note] })).toEqual([]);
  });

  const listed = boardCodeArtifacts({ rewritable: [breakdown, mobile], carried: [web] });
  it.each<[string, string | undefined, string | null, string]>([
    ["the one its replies rewrite", undefined, "Mobile", "Mobile"],
    ["the one changed last when its replies rewrite none", undefined, null, "Web"],
    ["the one this person picked", "Breakdown", "Mobile", "Breakdown"],
    ["the one its replies rewrite once the one picked is gone", "Gone", "Mobile", "Mobile"],
  ])("shows %s", (_name, picked, rewrites, shown) => {
    expect(boardCodeArtifactShown(listed, picked, rewrites)?.id).toBe(shown);
  });

  it("shows none for an agent connected to none", () => {
    expect(boardCodeArtifactShown([], "Breakdown", "Breakdown")).toBeUndefined();
  });

  const pitch = { sectionId: "pitch", title: " Pitch ", slides: ["s1", "s2", "s3", "s4"] };
  const deckOf = (noteId: string) =>
    pitch.slides.includes(noteId)
      ? pitch
      : noteId === "lone"
        ? { sectionId: undefined, title: "Slides", slides: ["lone"] }
        : undefined;
  const decked = boardCodeArtifacts({
    rewritable: [artifact("s3", "2026-12-08T09:00:00.000Z"), breakdown],
    carried: [artifact("s1", "2026-12-08T11:00:00.000Z"), artifact("lone"), artifact("s3")],
    deckOf,
    // As the board names its artifacts: a slide alone in its deck by its place.
    nameOf: (note) => (note.id === "lone" ? "Slide 1" : note.text.trim()),
  });

  it("lists the slides of one deck as the deck, once, and a slide alone in its deck as a slide", () => {
    expect(decked.map((one) => [one.id, one.title, one.rewritable])).toEqual([
      ["deck:pitch", "Pitch", true],
      ["Breakdown", "Breakdown", true],
      ["lone", "Slide 1", false],
    ]);
    // Every slide in the deck's order, and those the agent is connected to in that order too.
    expect(decked[0]?.deck).toEqual({ slides: pitch.slides, connected: ["s1", "s3"] });
    expect(decked[0]?.changedAt).toBe(Date.parse("2026-12-08T11:00:00.000Z"));
    expect(decked[2]?.deck).toBeUndefined();
  });

  it.each<[string, string | undefined, string | null, string]>([
    ["the deck whose slide its replies rewrite", undefined, "s3", "deck:pitch"],
    ["the deck picked", "deck:pitch", "Breakdown", "deck:pitch"],
    ["the deck of a slide picked from its prompt", "s1", "Breakdown", "deck:pitch"],
    ["another artifact over the deck when picked", "Breakdown", "s3", "Breakdown"],
  ])("shows %s", (_name, picked, rewrites, shown) => {
    expect(boardCodeArtifactShown(decked, picked, rewrites)?.id).toBe(shown);
  });

  it.each<[string | null, string | null]>([
    ["Breakdown", 'Replies rewrite "Breakdown"'],
    ["s3", 'Replies rewrite slide 3 of "Pitch"'],
    // A slide it is not connected to, and nothing at all.
    ["s2", null],
    [null, null],
  ])("says what replies rewrite when it is %s", (rewrites, line) => {
    expect(boardCodeRewritesLine(decked, rewrites)).toBe(line);
  });

  it.each<
    [string, ReadonlyArray<string>, ReadonlyArray<[string, number]>, ReadonlyArray<string>, string]
  >([
    [
      "the slides it is connected to, when only some",
      ["s2", "s4"],
      [["s1", 9]],
      ["s2", "s4"],
      "s2",
    ],
    [
      "those it changed last, when connected to all",
      pitch.slides,
      [
        ["s4", 5],
        ["s2", 5],
        ["s1", 2],
      ],
      ["s2", "s4"],
      "s2",
    ],
    ["none when it changed none, opening on the first", pitch.slides, [], [], "s1"],
    [
      "none when it changed every slide at once",
      pitch.slides,
      pitch.slides.map((id) => [id, 5]),
      [],
      "s1",
    ],
  ])("rings %s", (_name, connected, changed, marked, open) => {
    expect(
      boardCodeDeckMarks(
        { slides: pitch.slides, connected },
        changed.map(([id, at]) => ({ id, at })),
      ),
    ).toEqual({ marked, open });
  });
});

describe("the Code view's columns", () => {
  it("folds the list where the view is narrow, unless the person chose, and never when alone", () => {
    const cases: ReadonlyArray<readonly [number, boolean | null, boolean]> = [
      [400, null, false],
      [400, true, false],
      [900, null, true],
      [900, false, false],
      [1400, null, false],
      [1400, true, true],
    ];
    for (const [width, choice, folded] of cases) {
      expect(boardCodeListFolded(boardCodeLayout(width), choice)).toBe(folded);
    }
  });

  it("lets the artifact grow until the conversation is at its narrowest", () => {
    expect([1000.6, 700, 500].map(boardCodeArtifactMaxWidth)).toEqual([680, 380, 320]);
  });
});
