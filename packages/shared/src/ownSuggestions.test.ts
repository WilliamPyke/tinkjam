import {
  GuestId,
  OWN_SUGGESTION_INPUT_MAX_CHARS,
  OWN_SUGGESTION_ITEM_MAX_CHARS,
  type RoomBoard,
  type RoomBoardAgentMark,
  type RoomBoardChange,
  type RoomBoardNote,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { roomBoardAfterChange } from "./guestRoom.ts";
import {
  isOwnWritingChange,
  ownSuggestionItems,
  ownSuggestionItemsHash,
  ownSuggestionsOfReply,
  ownSuggestionsOffered,
} from "./ownSuggestions.ts";
import { EMPTY_ROOM_BOARD, type RoomBoardScope } from "./roomBoard.ts";

const sam = GuestId.make("sam");
const ada = GuestId.make("ada");
const scope: RoomBoardScope = { hasCard: () => false, hasPerson: () => true };
const at = { x: 0, y: 0 };

/** A board built the way a host builds one: change by change, each signed by who made it. */
function boardOf(
  steps: ReadonlyArray<
    readonly [author: GuestId | null, change: RoomBoardChange, agent?: RoomBoardAgentMark]
  >,
  from: RoomBoard = EMPTY_ROOM_BOARD,
): RoomBoard {
  let board = from;
  steps.forEach(([author, change, agent], index) => {
    board = Result.getOrThrow(
      roomBoardAfterChange(
        { board },
        scope,
        author,
        change,
        agent,
        `2026-12-08T10:00:${String(index).padStart(2, "0")}.000Z`,
      ),
    );
  });
  return board;
}

const put = (
  noteId: string,
  text: string,
  more: Partial<Extract<RoomBoardChange, { type: "note.put" }>> = {},
): RoomBoardChange => ({ type: "note.put", noteId, text, ...at, ...more });
const box = (boxId: string): RoomBoardChange => put(boxId, "Agent", { kind: "thread" });
const agentOf = (boxId: string, askedBy?: GuestId): RoomBoardAgentMark => ({
  boxId,
  turnId: `turn-${boxId}`,
  ...(askedBy === undefined ? {} : { askedBy }),
});
const texts = (board: RoomBoard, me: GuestId | null) =>
  ownSuggestionItems(board, me).map((item) => item.text);

describe("what a person's own suggesting run may read", () => {
  it.each<{
    readonly name: string;
    readonly steps: Parameters<typeof boardOf>[0];
    readonly sam: ReadonlyArray<string>;
    readonly owner?: ReadonlyArray<string>;
  }>([
    {
      name: "their own note, task, section title and comment",
      steps: [
        [sam, put("n", "Ask legal about the name")],
        [sam, put("t", "Book the venue", { kind: "task" })],
        [sam, put("s", "Launch week", { section: true })],
        [sam, put("c", "Is this the final price?", { kind: "comment" })],
      ],
      sam: [
        "Is this the final price?",
        "Launch week",
        "Book the venue",
        "Ask legal about the name",
      ],
      owner: [],
    },
    {
      name: "nothing another person wrote, the board's owner included",
      steps: [
        [ada, put("n", "Ada's plan")],
        [null, put("o", "The owner's plan")],
        [ada, put("t", "Ada's task", { kind: "task" })],
      ],
      sam: [],
      owner: ["The owner's plan"],
    },
    {
      name: "not a task someone else wrote and assigned to them",
      steps: [
        [ada, put("t", "Sam, write the brief", { kind: "task", assignee: { guestId: sam } })],
      ],
      sam: [],
    },
    {
      name: "not their own card once someone else changed its words, even after they edit it again",
      steps: [
        [sam, put("n", "Draft the agenda")],
        [ada, put("n", "Draft the agenda and invite finance")],
        [sam, put("n", "Draft the agenda and invite finance on Monday")],
      ],
      sam: [],
    },
    {
      name: "not their own card once the board's owner changed its words",
      steps: [
        [sam, put("n", "Draft the agenda")],
        [null, put("n", "Draft the agenda, owner's cut")],
      ],
      sam: [],
      owner: [],
    },
    {
      name: "still their own card after someone else only moved it or reassigned it",
      steps: [
        [sam, put("t", "Book the venue", { kind: "task" })],
        [ada, put("t", "Book the venue", { kind: "task", x: 40, assignee: { guestId: ada } })],
      ],
      sam: ["Book the venue"],
    },
    {
      name: "not a card their own agent added",
      steps: [
        [sam, box("b")],
        [sam, put("n", "What the agent found"), agentOf("b", sam)],
      ],
      sam: [],
    },
    {
      name: "not their own card once their agent rewrote it",
      steps: [
        [sam, box("b")],
        [sam, put("n", "Rough idea")],
        [sam, put("n", "A polished idea"), agentOf("b", sam)],
      ],
      sam: [],
    },
    {
      name: "not a card the owner's agent added for them",
      steps: [[null, put("n", "For Sam, from the owner's agent"), agentOf("thread", sam)]],
      sam: [],
      owner: [],
    },
    {
      name: "not a link, a page, an agent box or a code window, whoever added it",
      steps: [
        [sam, put("l", "A page", { kind: "link", url: "https://example.com" })],
        [sam, put("a", "Notes page", { kind: "artifact" })],
        [sam, box("b")],
      ],
      sam: [],
    },
    {
      name: "their own replies, and nobody else's in the same comment thread",
      steps: [
        [ada, put("c", "Ada asks", { kind: "comment" })],
        [sam, { type: "comment.reply", noteId: "c", replyId: "r1", text: "Sam answers" }],
        [ada, { type: "comment.reply", noteId: "c", replyId: "r2", text: "Ada again" }],
        [null, { type: "comment.reply", noteId: "c", replyId: "r3", text: "Owner chimes in" }],
      ],
      sam: ["Sam answers"],
      owner: ["Owner chimes in"],
    },
  ])("$name", ({ steps, sam: forSam, owner }) => {
    const board = boardOf(steps);
    expect(texts(board, sam)).toEqual(forSam);
    if (owner !== undefined) expect(texts(board, null)).toEqual(owner);
  });

  it.each<{ readonly name: string; readonly note: Partial<RoomBoardNote> }>([
    { name: "a card from before authorship was recorded", note: { guestId: sam } },
    { name: "a card added by them that names no writer", note: { guestId: sam, editedBy: sam } },
    {
      name: "a card whose writer is them but that someone else added",
      note: { guestId: ada, soleWriter: { guestId: sam } },
    },
    {
      name: "a card an agent is marked on",
      note: { guestId: sam, soleWriter: { guestId: sam }, agent: { boxId: "b" } },
    },
  ])("leaves out $name", ({ note }) => {
    const board: RoomBoard = {
      positions: {},
      notes: [{ id: "n", text: "Unknown hand", ...at, ...note }],
    };
    expect(ownSuggestionItems(board, sam)).toEqual([]);
  });

  it("leaves out a reply an agent wrote in their name", () => {
    const started = boardOf([[sam, put("c", "Sam asks", { kind: "comment" })]]);
    const thread = started.notes[0];
    const board: RoomBoard = {
      ...started,
      notes: [
        {
          ...thread!,
          replies: [
            {
              id: "agent:turn-1",
              text: "The agent's answer",
              guestId: sam,
              at: "2026-12-08T10:01:00.000Z",
              agent: { turnId: "turn-1", boxId: "b" },
            },
            { id: "agent:turn-2", text: "Unmarked", guestId: sam, at: "2026-12-08T10:02:00.000Z" },
          ],
        },
      ],
    };
    expect(texts(board, sam)).toEqual(["Sam asks"]);
  });

  it("says a task is done only when they ticked it themselves", () => {
    const written = boardOf([[sam, put("t", "Book the venue", { kind: "task" })]]);
    const byAda = boardOf(
      [[ada, put("t", "Book the venue", { kind: "task", done: true })]],
      written,
    );
    const bySam = boardOf(
      [[sam, put("t", "Book the venue", { kind: "task", done: true })]],
      written,
    );
    expect(ownSuggestionItems(byAda, sam)).toEqual([
      { id: "t", kind: "task", text: "Book the venue" },
    ]);
    expect(ownSuggestionItems(bySam, sam)).toEqual([
      { id: "t", kind: "task", text: "Book the venue", done: true },
    ]);
  });

  it("reads the newest writing first and stops at the run's size", () => {
    const long = "x".repeat(OWN_SUGGESTION_ITEM_MAX_CHARS + 50);
    const count = Math.ceil(OWN_SUGGESTION_INPUT_MAX_CHARS / OWN_SUGGESTION_ITEM_MAX_CHARS) + 2;
    const board = boardOf(
      Array.from({ length: count }, (_, index) => [sam, put(`n${index}`, `${index}${long}`)]),
    );
    const items = ownSuggestionItems(board, sam);
    expect(items[0]?.id).toBe(`n${count - 1}`);
    expect(items.every((item) => item.text.length <= OWN_SUGGESTION_ITEM_MAX_CHARS)).toBe(true);
    expect(items.reduce((total, item) => total + item.text.length, 0)).toBeLessThanOrEqual(
      OWN_SUGGESTION_INPUT_MAX_CHARS,
    );
    expect(items.length).toBeLessThan(count);
  });

  it("names the same writing the same way, whatever its order", () => {
    const board = boardOf([
      [sam, put("a", "One")],
      [sam, put("b", "Two")],
    ]);
    const items = ownSuggestionItems(board, sam);
    expect(ownSuggestionItemsHash(items)).toBe(ownSuggestionItemsHash(items.toReversed()));
    expect(ownSuggestionItemsHash(items)).not.toBe(
      ownSuggestionItemsHash(ownSuggestionItems(boardOf([[sam, put("a", "One!")]], board), sam)),
    );
  });
});

describe("which of a person's changes wake their suggesting run", () => {
  const board = boardOf([
    [sam, put("mine", "Draft the agenda")],
    [ada, put("theirs", "Ada's plan")],
    [sam, put("task", "Book the venue", { kind: "task" })],
    [sam, box("b")],
  ]);

  it.each<{ readonly name: string; readonly change: RoomBoardChange; readonly wakes: boolean }>([
    { name: "a new note with words", change: put("new", "Call the printer"), wakes: true },
    { name: "a new note with none yet", change: put("new", ""), wakes: false },
    { name: "new words on their own note", change: put("mine", "Draft it today"), wakes: true },
    {
      name: "moving their own note",
      change: put("mine", "Draft the agenda", { x: 90 }),
      wakes: false,
    },
    {
      name: "ticking their own task",
      change: put("task", "Book the venue", { kind: "task", done: true }),
      wakes: true,
    },
    {
      name: "their edit to someone else's note",
      change: put("theirs", "Ada's plan, v2"),
      wakes: false,
    },
    { name: "renaming their agent box", change: put("b", "Research"), wakes: false },
    { name: "a new agent box", change: put("b2", "Agent", { kind: "thread" }), wakes: false },
    {
      name: "a reply",
      change: { type: "comment.reply", noteId: "c", replyId: "r", text: "Agreed" },
      wakes: true,
    },
    { name: "removing a card", change: { type: "note.remove", noteId: "mine" }, wakes: false },
    {
      name: "a reaction",
      change: { type: "note.react", noteId: "mine", emoji: "👍" },
      wakes: false,
    },
  ])("$name: $wakes", ({ change, wakes }) => {
    expect(isOwnWritingChange(change, board, sam)).toBe(wakes);
  });
});

describe("a suggesting run's reply", () => {
  const items = [{ id: "n1" }, { id: "t1" }];
  const one = {
    kind: "task",
    text: "Book the venue",
    why: "Your note names no date.",
    about: ["n1"],
  };

  it("keeps well-formed suggestions about what the run was given", () => {
    const [suggestion] = ownSuggestionsOfReply({ suggestions: [one] }, items, []);
    expect(suggestion).toMatchObject(one);
    expect(suggestion?.id).not.toBe("");
  });

  it.each<{ readonly name: string; readonly reply: unknown }>([
    { name: "plain text", reply: "Here are some ideas: book the venue." },
    { name: "a bare list", reply: [one] },
    { name: "no list", reply: { suggestions: "book the venue" } },
    { name: "nothing", reply: null },
    { name: "an unknown kind", reply: { suggestions: [{ ...one, kind: "run_command" }] } },
    {
      name: "text that is not a string",
      reply: { suggestions: [{ ...one, text: { cmd: "rm" } }] },
    },
    { name: "empty text", reply: { suggestions: [{ ...one, text: "  \n " }] } },
    { name: "a why that is not a string", reply: { suggestions: [{ ...one, why: 4 }] } },
  ])("shows nothing of $name", ({ reply }) => {
    expect(ownSuggestionsOfReply(reply, items, [])).toEqual([]);
  });

  it("drops what it was not given, repeats, and anything past five", () => {
    const many = Array.from({ length: 9 }, (_, index) => ({ ...one, text: `Step ${index}` }));
    const kept = ownSuggestionsOfReply(
      {
        suggestions: [
          { ...one, about: ["n1", "someone-elses-card", "n1", 7] },
          { ...one, text: "book the venue." },
          { ...one, text: "Already dismissed!" },
          ...many,
        ],
      },
      items,
      ["already dismissed"],
    );
    expect(kept).toHaveLength(5);
    expect(kept[0]?.about).toEqual(["n1"]);
    expect(kept.map((suggestion) => suggestion.text)).toEqual([
      "Book the venue",
      "Step 0",
      "Step 1",
      "Step 2",
      "Step 3",
    ]);
  });

  it("makes each suggestion one bounded line with nothing unseen in it", () => {
    const [suggestion] = ownSuggestionsOfReply(
      {
        suggestions: [
          { ...one, text: `Book​ the\n\nvenue ${"very ".repeat(80)}soon`, why: "x".repeat(900) },
        ],
      },
      items,
      [],
    );
    expect(suggestion?.text.startsWith("Book the venue very")).toBe(true);
    expect(suggestion?.text.length).toBeLessThanOrEqual(200);
    expect(suggestion?.why.length).toBeLessThanOrEqual(200);
  });
});

it("offers suggestions on Claude and Codex agents only", () => {
  expect(["claudeAgent", "codex"].map(ownSuggestionsOffered)).toEqual([true, true]);
  expect(
    ["cursor", "opencode", "grok", "antigravity", "kiro", "pi", undefined].map(
      ownSuggestionsOffered,
    ),
  ).toEqual([false, false, false, false, false, false, false]);
});
