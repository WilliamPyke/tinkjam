import {
  GuestId,
  RoomBoardAgentArrangeInput,
  type RoomBoard,
  type RoomBoardAgentArrangeOp,
  type RoomBoardAgentSlidesInput,
  type RoomBoardChange,
  type RoomBoardEdge,
  type RoomBoardNote,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { assert, describe, expect, it } from "@effect/vitest";

import { ROOM_AGENT_UNDO_NOT_YOURS, roomBoardAfterChange } from "./guestRoom.ts";
import {
  type RoomBoardScope,
  applyRoomBoardChange,
  roomBoardAfterAgentTurn,
  roomBoardWithAgentChange,
} from "./roomBoard.ts";
import {
  roomBoardAgentArrange,
  roomBoardAgentDeleteSlides,
  roomBoardAgentSlides,
  roomBoardAgentUndo,
  roomBoardAgentUpdate,
  roomBoardAgentView,
  type RoomBoardAgentTarget,
} from "./roomBoardAgent.ts";
import { boardSectionDeck } from "./roomSlides.ts";

const sam = GuestId.make("guest:sam");
const AT = "2026-11-19T10:00:00.000Z";
const scope: RoomBoardScope = { hasCard: () => true, hasPerson: () => true };
const mark = { boxId: "box:me", turnId: "run:1" };

const NOTES: ReadonlyArray<RoomBoardNote> = [
  { id: "box:me", text: "Mine", x: 0, y: 2_000, kind: "thread" },
  { id: "box:sam", text: "Sam's", x: 0, y: 3_000, kind: "thread", guestId: sam },
  { id: "a", text: "A", x: 100, y: 100 },
  { id: "b", text: "B", x: 500, y: 300, guestId: sam },
  { id: "c", text: "C", x: 50, y: 700 },
  { id: "s", text: "Ideas", x: 1_000, y: 0, section: true },
  { id: "p", text: "P", x: 1_300, y: 200 },
  { id: "q", text: "Q", x: 1_100, y: 150 },
  // Sam's section, whose line takes its cards to Sam's agent, and Sam's box's code window.
  { id: "sams", text: "For Sam", x: 3_000, y: 0, section: true, guestId: sam },
  { id: "code:sam", text: "Diff", x: 5_000, y: 0, kind: "code", guestId: sam },
];
const EDGES: ReadonlyArray<RoomBoardEdge> = [
  { id: "e1", from: "note:sams", to: "note:box:sam" },
  { id: "e2", from: "note:box:sam", to: "note:code:sam" },
];

/** One arrange call of the owner's box's agent, on a board that takes changes as a host does. */
function arrange(
  ops: ReadonlyArray<RoomBoardAgentArrangeOp>,
  notes: ReadonlyArray<RoomBoardNote> = NOTES,
) {
  const target: RoomBoardAgentTarget = {
    roomTitle: "Room",
    boxId: "box:me",
    hasRoomCard: true,
    people: [
      { guestId: null, name: "Owner" },
      { guestId: sam, name: "Sam" },
    ],
    me: null,
    board: { positions: {}, notes, edges: EDGES },
  };
  const sent: Array<RoomBoardChange> = [];
  const apply = (change: RoomBoardChange) =>
    Effect.sync(() => {
      sent.push(change);
      const next = applyRoomBoardChange(target.board, scope, null, change, AT);
      if (Result.isFailure(next)) return next.failure;
      target.board = roomBoardWithAgentChange(target.board, next.success, change, mark, AT);
      return undefined;
    });
  return Effect.map(
    roomBoardAgentArrange(target, { apply, uuid: Effect.succeed("id") }, { ops }),
    (result) => ({ result, board: target.board, sent, target }),
  );
}

const at = (board: RoomBoard, id: string) => {
  const note = board.notes.find((candidate) => candidate.id === id);
  return note && [note.x, note.y, note.size?.w, note.size?.h];
};

describe("roomBoardAgentArrange", () => {
  it.effect("lays cards out in a row from the first one, reporting only what moved", () =>
    Effect.gen(function* () {
      const { result, board } = yield* arrange([
        { do: "layout", cards: ["a", "b", "c"], as: "row" },
      ]);
      expect(result).toEqual({
        moved: [
          { id: "b", x: 316, y: 100, w: 192, h: 144 },
          { id: "c", x: 532, y: 100, w: 192, h: 144 },
        ],
        renamed: [],
        refused: [],
      });
      // Sam's card moved, and is still Sam's and unmarked.
      expect(board.notes.find((note) => note.id === "b")).toMatchObject({
        guestId: sam,
        text: "B",
      });
      expect(board.notes.find((note) => note.id === "b")?.agent).toBeUndefined();
    }),
  );

  it.effect(
    "lays cards out in a section under what it holds, growing it, and undo puts all back",
    () =>
      Effect.gen(function* () {
        const { result, board, sent } = yield* arrange([
          { do: "layout", cards: ["a", "b", "c"], as: "grid", columns: 2, in: "ideas" },
          { do: "resize", card: "a", w: 50, h: 99_999 },
        ]);
        expect(result.refused).toEqual([]);
        // Below P and Q, which stay; the section grows to hold the second row.
        expect([at(board, "a"), at(board, "b"), at(board, "c")]).toEqual([
          [1_032, 368, 120, 8_000],
          [1_248, 368, undefined, undefined],
          [1_032, 536, undefined, undefined],
        ]);
        expect(at(board, "s")).toEqual([1_000, 0, 640, 712]);
        expect(at(board, "p")).toEqual([1_300, 200, undefined, undefined]);
        expect(result.moved.map((card) => card.id)).toEqual(["a", "b", "c", "s"]);
        // Only the board changes agents already make: nothing that sends a prompt or starts a turn.
        expect(new Set(sent.map((change) => change.type))).toEqual(new Set(["note.put"]));

        const undone = Result.getOrThrow(
          applyRoomBoardChange(
            board,
            scope,
            null,
            { type: "agent-turn.undo", turnId: "run:1", undone: true },
            AT,
          ),
        );
        expect(["a", "b", "c", "s"].map((id) => at(undone, id))).toEqual([
          [100, 100, undefined, undefined],
          [500, 300, undefined, undefined],
          [50, 700, undefined, undefined],
          [1_000, 0, undefined, undefined],
        ]);
      }),
  );

  it.effect(
    "makes the section a layout names when no section has that title, sized to its cards",
    () =>
      Effect.gen(function* () {
        const { result, board } = yield* arrange([
          { do: "layout", cards: ["a", "b", "c"], as: "row", in: "Themes" },
          // Sam's code window stays, and no section is made for it.
          { do: "layout", cards: ["code:sam"], as: "row", in: "Code" },
        ]);
        expect(result.sections).toEqual([{ id: "id", title: "Themes" }]);
        expect(result.refused.map((refusal) => refusal.op)).toEqual([1]);
        const made = board.notes.find((note) => note.id === "id");
        // Beside the agent's box, wide enough for the row.
        expect(made).toMatchObject({ section: true, x: 388, y: 2_000, size: { w: 688, h: 420 } });
        expect(["a", "b", "c"].map((id) => at(board, id))).toEqual([
          [420, 2_072, undefined, undefined],
          [636, 2_072, undefined, undefined],
          [852, 2_072, undefined, undefined],
        ]);
        expect(board.notes.some((note) => note.text === "Code")).toBe(false);
      }),
  );

  it.effect("grows a section over no card it did not cover: reshapes its grid, else refuses", () =>
    Effect.gen(function* () {
      const cards = ["c1", "c2", "c3", "c4", "c5", "c6"];
      const notes = (...extra: ReadonlyArray<RoomBoardNote>): ReadonlyArray<RoomBoardNote> => [
        { id: "s", text: "Ideas", x: 10_000, y: 0, section: true },
        ...cards.map((id, index) => ({ id, text: id, x: 20_000 + index * 300, y: 0 })),
        ...extra,
      ];
      const grid = (columns?: number): ReadonlyArray<RoomBoardAgentArrangeOp> => [
        { do: "layout", cards, as: "grid", in: "Ideas", ...(columns ? { columns } : {}) },
      ];
      const box: RoomBoardNote = { id: "box:me", text: "Mine", x: 10_000, y: 500, kind: "thread" };
      const right: RoomBoardNote = { id: "r", text: "R", x: 10_650, y: 0 };

      // Room below: two columns, growing down. A card already over its edge does not count.
      const free = yield* arrange(grid(), notes({ id: "o", text: "O", x: 10_500, y: 380 }));
      expect(free.result.refused).toEqual([]);
      expect(at(free.board, "s")).toEqual([10_000, 0, 640, 584]);

      // The agent's box below: three columns, growing sideways instead.
      const wider = yield* arrange(grid(), notes(box));
      expect(wider.result.refused).toEqual([]);
      expect([at(wider.board, "s"), at(wider.board, "c3")]).toEqual([
        [10_000, 0, 688, 420],
        [10_464, 72, undefined, undefined],
      ]);

      // A card to the right of three asked-for columns: two, growing down instead.
      const taller = yield* arrange(grid(3), notes(right));
      expect(taller.result.refused).toEqual([]);
      expect(at(taller.board, "s")).toEqual([10_000, 0, 640, 584]);

      // Boxed in: refused, and nothing moves.
      const boxed = yield* arrange(grid(), notes(box, right));
      expect(boxed.result.refused).toEqual([
        {
          op: 0,
          reason:
            'Section "Ideas" would grow over other cards. Move it somewhere with more room first, or put fewer cards in it.',
        },
      ]);
      expect(boxed.result.moved).toEqual([]);
      // Tidying a section, narrowed again, with its six cards laid out wide.
      const tidied = yield* arrange(
        [{ do: "tidy", section: "Ideas" }],
        [...wider.board.notes, right].map((note) =>
          note.id === "s" ? { ...note, size: { w: 640, h: 420 } } : note,
        ),
      );
      expect(tidied.result.refused.map((refusal) => refusal.reason)).toEqual([
        boxed.result.refused[0]?.reason,
      ]);
    }),
  );

  it.effect("places a card beside another, past whatever is in the way on that side", () =>
    Effect.gen(function* () {
      const blocker: RoomBoardNote = { id: "d", text: "D", x: 330, y: 100 };
      const { result } = yield* arrange(
        [
          { do: "place", card: "c", side: "right", of: "a" },
          { do: "place", card: "b", side: "below", of: "thread" },
        ],
        [...NOTES, blocker],
      );
      expect(result.refused).toEqual([]);
      expect(result.moved).toEqual([
        { id: "b", x: 80, y: 516, w: 192, h: 144 },
        { id: "c", x: 546, y: 100, w: 192, h: 144 },
      ]);
    }),
  );

  it.effect(
    "tidies a section into a grid, fits it to its cards, and carries them when it moves",
    () =>
      Effect.gen(function* () {
        const tidied = yield* arrange([{ do: "tidy", section: "s" }]);
        expect([at(tidied.board, "q"), at(tidied.board, "p")]).toEqual([
          [1_032, 72, undefined, undefined],
          [1_248, 72, undefined, undefined],
        ]);
        const fitted = yield* arrange(
          [
            { do: "fit", section: "Ideas" },
            { do: "move", card: "s", x: 2_000.4, y: 500 },
            { do: "resize", card: "s", w: 30_000, h: 500 },
          ],
          tidied.board.notes,
        );
        expect(fitted.result.refused).toEqual([]);
        expect(fitted.result.moved).toEqual([
          { id: "s", x: 2_000, y: 500, w: 20_000, h: 500 },
          { id: "p", x: 2_248, y: 572, w: 192, h: 144 },
          { id: "q", x: 2_032, y: 572, w: 192, h: 144 },
        ]);
        // Fitted first: its cards plus the padding and the title.
        expect(fitted.sent[0]).toMatchObject({
          noteId: "s",
          x: 1_000,
          y: 0,
          size: { w: 472, h: 248 },
        });
      }),
  );

  it.effect("renames what has a title, and refuses each op apart from the others", () =>
    Effect.gen(function* () {
      const comment: RoomBoardNote = { id: "k", text: "Why?", x: 0, y: 900, kind: "comment" };
      const { result, board } = yield* arrange(
        [
          { do: "rename", card: "s", title: "  Themes " },
          { do: "rename", card: "k", title: "Because" },
          { do: "move", card: "thread", x: 0, y: 0 },
          { do: "move", card: "nope", x: 0, y: 0 },
          { do: "tidy", section: "Nowhere" },
          { do: "move", card: "a", x: 900_000, y: 0 },
          { do: "rename", card: "a", title: "Alpha" },
        ],
        [...NOTES, comment],
      );
      expect(result.renamed).toEqual([
        { id: "s", title: "Themes" },
        { id: "a", title: "Alpha" },
      ]);
      expect(result.moved).toEqual([]);
      expect(result.refused.map((refusal) => refusal.op)).toEqual([1, 2, 3, 4, 5]);
      expect(board.notes.find((note) => note.id === "k")?.text).toBe("Why?");
    }),
  );

  it.effect(
    "leaves another person's box, code window and section, and what goes to their agent",
    () =>
      Effect.gen(function* () {
        const { result, board } = yield* arrange([
          { do: "move", card: "box:sam", x: 0, y: 0 },
          { do: "resize", card: "code:sam", w: 400, h: 400 },
          { do: "rename", card: "box:sam", title: "Mine now" },
          { do: "move", card: "sams", x: 0, y: 0 },
          { do: "resize", card: "sams", w: 900, h: 900 },
          { do: "move", card: "a", x: 3_100, y: 100 },
          { do: "layout", cards: ["a", "c"], as: "row", in: "For Sam" },
          { do: "rename", card: "sams", title: "Not for Sam" },
          // Beside Sam's box is fine: nothing of Sam's moves, and nothing reaches Sam's agent.
          { do: "place", card: "c", side: "right", of: "box:sam" },
          { do: "move", card: "box:me", x: 40, y: 2_000 },
        ]);
        expect(result.refused.map((refusal) => refusal.op)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        for (const refusal of result.refused) expect(refusal.reason).toContain("Sam's");
        expect(result.moved.map((card) => card.id)).toEqual(["box:me", "c"]);
        expect(result.renamed).toEqual([]);
        expect(["box:sam", "code:sam", "sams", "a"].map((id) => at(board, id))).toEqual(
          ["box:sam", "code:sam", "sams", "a"].map((id) => at({ positions: {}, notes: NOTES }, id)),
        );
      }),
  );

  it("takes at most twenty ops in a call", () => {
    const decode = Schema.decodeUnknownOption(RoomBoardAgentArrangeInput);
    const ops = (count: number) => ({
      ops: Array.from({ length: count }, () => ({ do: "tidy", section: "s" })),
    });
    expect(decode(ops(20))._tag).toBe("Some");
    expect(decode(ops(21))._tag).toBe("None");
    expect(decode({ ops: [{ do: "remove", card: "a" }] })._tag).toBe("None");
  });
});

describe("roomBoardAgentView", () => {
  it.effect("gives each card's size, colour and a link's address", () =>
    Effect.gen(function* () {
      const { target } = yield* arrange(
        [],
        [
          { id: "box:me", text: "Mine", x: 0, y: 0, kind: "thread" },
          { id: "n", text: "N", x: 10, y: 20, color: "pink", size: { w: 300, h: 200 } },
          { id: "l", text: "Spec", x: 0, y: 500, kind: "link", url: "https://example.com/spec" },
          // A comment on a spot of a slide is left out.
          {
            id: "c",
            text: "This number is wrong",
            x: 0,
            y: 900,
            kind: "comment",
            anchor: { slide: "n", x: 40, y: 60 },
          },
        ],
      );
      const view = roomBoardAgentView(target, () => undefined);
      expect(view.cards.slice(2)).toEqual([
        {
          id: "n",
          kind: "note",
          text: "N",
          by: "the owner",
          x: 10,
          y: 20,
          w: 300,
          h: 200,
          color: "pink",
        },
        {
          id: "l",
          kind: "link",
          text: "Spec",
          by: "the owner",
          x: 0,
          y: 500,
          w: 192,
          h: 144,
          url: "https://example.com/spec",
        },
      ]);
      expect(view.cards[0]).toMatchObject({ id: "thread", w: 320, h: 420 });
    }),
  );
});

const page = (title: string, extra = "") =>
  `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${title}</title>${extra}</head><body><section><h1>${title}</h1></section></body></html>`;
const slideNote = (id: string, x: number, title: string, guestId?: GuestId): RoomBoardNote => ({
  id,
  text: "",
  x,
  y: 120,
  kind: "artifact",
  slide: true,
  size: { w: 480, h: 305 },
  ...(guestId === undefined ? {} : { guestId }),
  artifact: { body: page(title), turnId: "earlier", updatedAt: AT },
});
// The owner's deck of three, and a deck in Sam's section, which goes to Sam's agent.
const DECK: ReadonlyArray<RoomBoardNote> = [
  ...NOTES,
  { id: "d", text: "Pitch", x: 8_000, y: 0, section: true, size: { w: 2_100, h: 500 } },
  slideNote("s1", 8_040, "One"),
  slideNote("s2", 8_544, "Two", sam),
  slideNote("s3", 9_048, "Three"),
  { ...slideNote("sam1", 3_040, "Sam's"), guestId: sam },
];

/** One slides call of the owner's box's agent, ids handed out in order. */
function slides(input: RoomBoardAgentSlidesInput, notes: ReadonlyArray<RoomBoardNote> = DECK) {
  const target: RoomBoardAgentTarget = {
    roomTitle: "Room",
    boxId: "box:me",
    hasRoomCard: true,
    people: [
      { guestId: null, name: "Owner" },
      { guestId: sam, name: "Sam" },
    ],
    me: null,
    board: { positions: {}, notes, edges: EDGES },
  };
  let next = 0;
  const apply = (change: RoomBoardChange) =>
    Effect.sync(() => {
      const after = applyRoomBoardChange(target.board, scope, null, change, AT);
      if (Result.isFailure(after)) return after.failure;
      target.board = roomBoardWithAgentChange(target.board, after.success, change, mark, AT);
      return undefined;
    });
  const uuid = Effect.sync(() => `new${++next}`);
  return Effect.map(roomBoardAgentSlides(target, { apply, uuid }, input), (result) => ({
    result,
    target,
  }));
}

const versionOf = (target: RoomBoardAgentTarget, id: string) =>
  roomBoardAgentView(target, () => undefined, [id]).pages?.[0]?.version ?? "";
const deckIds = (target: RoomBoardAgentTarget, sectionId: string) =>
  boardSectionDeck(target.board, sectionId)?.slides.map((slide) => slide.id);
const noteOf = (target: RoomBoardAgentTarget, id: string) =>
  target.board.notes.find((note) => note.id === id);

describe("roomBoardAgentSlides", () => {
  it.effect("shows decks and slide pages, as many as one read holds", () =>
    Effect.gen(function* () {
      const big = { ...slideNote("big", 9_552, "Big"), artifact: undefined };
      const { target } = yield* slides({}, [
        ...DECK,
        {
          ...big,
          artifact: { body: page("Big", "x".repeat(60_000)), turnId: "t", updatedAt: AT },
        },
      ]);
      const view = roomBoardAgentView(target, () => undefined, ["s1", "big", "a", "s3"]);
      expect(view.decks).toEqual([
        { id: "d", title: "Pitch", slides: ["s1", "s2", "s3", "big"] },
        { id: "sams", title: "For Sam", slides: ["sam1"] },
      ]);
      expect(view.cards.find((card) => card.id === "s2")).toMatchObject({
        text: "Two",
        slide: true,
      });
      expect(view.pages?.map((one) => one.id)).toEqual(["s1", "s3"]);
      expect(view.pages?.[0]?.page).toBe(page("One"));
      expect(view.unread).toEqual([
        { id: "big", reason: "Left out to keep this answer short: read it in another call." },
        { id: "a", reason: "No slide with this id is on the board." },
      ]);
      // Without `slides`, a read shows no pages.
      expect(roomBoardAgentView(target, () => undefined).pages).toBeUndefined();
    }),
  );

  it.effect("starts a deck of new slides in order, each its agent's, which undo takes away", () =>
    Effect.gen(function* () {
      const { result, target } = yield* slides({
        deck: "Launch",
        slides: [{ page: page("Hello") }, { page: page("Plan") }, { page: "# Not a slide" }],
      });
      expect(result.sections).toEqual([{ id: "new1", title: "Launch" }]);
      expect(result.done).toEqual(["new2", "new3"]);
      expect(result.refused).toEqual([
        { card: "new slide 3", reason: expect.stringContaining("Not a slide page") },
      ]);
      expect(deckIds(target, "new1")).toEqual(["new2", "new3"]);
      // Marked as this box's agent's, as a reply's slide is: the cursor and the editor read these.
      expect(noteOf(target, "new2")).toMatchObject({ agent: mark, slide: true });
      const version = noteOf(target, "new2")?.artifact;
      expect(version).toMatchObject({ body: page("Hello"), boxId: "box:me", turnId: "run:1" });
      expect(version?.byHand).toBeUndefined();
      const turn = target.board.agentTurns?.find((one) => one.id === "run:1");
      assert(turn !== undefined);
      const undone = roomBoardAfterAgentTurn(target.board, scope, turn, true, null, AT);
      // The deck it started goes with its slides.
      expect(undone.board.notes.filter((note) => note.id.startsWith("new"))).toEqual([]);
      // Done again, the slides do not come back as empty cards.
      const redone = roomBoardAfterAgentTurn(undone.board, scope, turn, false, null, AT);
      expect(redone.left).toEqual(["new2", "new3"]);
      expect(redone.board.notes.some((note) => note.id === "new1")).toBe(true);
      expect(redone.board.notes.some((note) => note.id === "new2")).toBe(false);
    }),
  );

  it.effect("rewrites one slide from the page it read, and only that one", () =>
    Effect.gen(function* () {
      const { target } = yield* slides({});
      const read = versionOf(target, "s2");
      const run = (input: RoomBoardAgentSlidesInput) =>
        Effect.map(slides(input, target.board.notes), ({ result, target: next }) => {
          target.board = next.board;
          return result;
        });
      const others = DECK.filter((note) => note.id !== "s2");
      const first = yield* run({ slides: [{ id: "s2", version: read, page: page("Two!") }] });
      expect(first).toEqual({ done: ["s2"], refused: [] });
      for (const note of others) expect(noteOf(target, note.id)).toEqual(note);
      const s2 = noteOf(target, "s2")?.artifact;
      expect(s2).toMatchObject({ body: page("Two!"), boxId: "box:me", turnId: "run:1" });
      // Sam's card keeps Sam's version to go back to.
      expect(s2?.previous?.body).toBe(page("Two"));
      // A second rewrite in the same turn still goes back to the page from before the turn.
      const again = yield* run({
        slides: [{ id: "s2", version: versionOf(target, "s2"), page: page("Two!!") }],
      });
      expect(again.done).toEqual(["s2"]);
      expect(noteOf(target, "s2")?.artifact?.previous?.body).toBe(page("Two"));
      // From a page someone changed since, or with no version, it writes nothing.
      const stale = yield* run({ slides: [{ id: "s2", version: read, page: page("Old") }] });
      const unread = yield* run({ slides: [{ id: "s2", page: page("Old") }] });
      expect([stale.refused[0]?.reason, unread.refused[0]?.reason]).toEqual([
        expect.stringContaining("changed this slide since you read it"),
        expect.stringContaining("t3_board_read"),
      ]);
      expect(noteOf(target, "s2")?.artifact?.body).toBe(page("Two!!"));
      // Too long for a slide: refused, not cut.
      const long = yield* run({
        slides: [
          { id: "s1", version: versionOf(target, "s1"), page: page("L", "y".repeat(100_000)) },
        ],
      });
      expect(long.refused[0]?.reason).toContain("longer than a slide holds");
    }),
  );

  it.effect("adds slides where it says and reorders a deck", () =>
    Effect.gen(function* () {
      const { result, target } = yield* slides({
        deck: "d",
        order: ["s3", "s1", "s2"],
        slides: [
          { after: "s1", page: page("After one") },
          { page: page("Next") },
          { after: "start", page: page("First") },
          { after: "nope", page: page("Lost") },
        ],
      });
      expect(result.refused).toEqual([
        { card: "new slide 4", reason: expect.stringContaining("`after` names no slide") },
      ]);
      expect(deckIds(target, "d")).toEqual(["new3", "s3", "s1", "new1", "new2", "s2"]);
      const bad = yield* slides({ deck: "Pitch", order: ["s1", "s2"] });
      expect(bad.result.refused[0]?.reason).toContain("Its slides now: s1, s2, s3");
      const none = yield* slides({ slides: [{ page: page("Where") }] });
      expect(none.result.refused[0]?.reason).toContain("Name the deck");
    }),
  );

  it.effect("never writes a slide that goes to someone else's agent", () =>
    Effect.gen(function* () {
      const { target } = yield* slides({});
      const { result } = yield* slides({
        deck: "sams",
        slides: [
          { page: page("New") },
          { id: "sam1", version: versionOf(target, "sam1"), page: page("Mine now") },
        ],
      });
      expect(result.done).toEqual([]);
      expect(result.refused.map((one) => one.reason)).toEqual([
        expect.stringContaining("Sam's agent"),
        expect.stringContaining("Sam's agent"),
        expect.stringContaining("Sam's agent"),
      ]);
    }),
  );
});

/** An agent of `boxId` working on a board through the change path every host takes. */
function agentOn(
  notes: ReadonlyArray<RoomBoardNote>,
  edges: ReadonlyArray<RoomBoardEdge> = EDGES,
  editing?: (slideId: string) => boolean,
) {
  const target: RoomBoardAgentTarget = {
    roomTitle: "Room",
    boxId: "box:me",
    hasRoomCard: true,
    people: [
      { guestId: null, name: "Owner" },
      { guestId: sam, name: "Sam" },
    ],
    me: null,
    turnId: "run:1",
    ...(editing === undefined ? {} : { editing }),
    board: { positions: {}, notes, edges },
  };
  let next = 0;
  const ops = {
    apply: (change: RoomBoardChange) =>
      Effect.sync(() => {
        const after = roomBoardAfterChange({ board: target.board }, scope, null, change, mark, AT);
        if (Result.isFailure(after)) return after.failure;
        target.board = after.success;
        return undefined;
      }),
    uuid: Effect.sync(() => `new${++next}`),
  };
  /** A person's own change, after the agent's. */
  const person = (change: RoomBoardChange) => {
    const after = applyRoomBoardChange(
      target.board,
      scope,
      null,
      change,
      "2026-11-19T11:00:00.000Z",
    );
    assert(Result.isSuccess(after));
    target.board = after.success;
  };
  return { target, ops, person };
}

// Slide one has a build animation, a comment on it and a line to a note.
const ANIMATED = page("One", "<style>[data-tj-build]{opacity:0}</style>");
const DELETABLE: ReadonlyArray<RoomBoardNote> = [
  ...DECK.map((note) =>
    note.id === "s1"
      ? { ...note, artifact: { body: ANIMATED, turnId: "earlier", updatedAt: AT } }
      : note,
  ),
  {
    id: "c1",
    text: "Tighten this",
    x: 8_100,
    y: 150,
    kind: "comment",
    anchor: { slide: "s1", x: 0.2, y: 0.3 },
  },
  { id: "solo", text: "Solo", x: 20_000, y: 0, section: true, size: { w: 600, h: 500 } },
  slideNote("only", 20_040, "Only"),
];
const LINED: ReadonlyArray<RoomBoardEdge> = [...EDGES, { id: "e3", from: "note:s1", to: "note:a" }];

describe("an agent deleting slides and undoing its own work", () => {
  it.effect("deletes a slide, closing its deck, and undo puts it back whole", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn(DELETABLE, LINED);
      const before = target.board;
      const s1 = noteOf(target, "s1");
      const deleted = yield* roomBoardAgentDeleteSlides(target, ops, {
        slides: [{ id: "s1", version: versionOf(target, "s1") }],
      });
      expect(deleted).toEqual({ done: ["s1"], refused: [] });
      expect(deckIds(target, "d")).toEqual(["s2", "s3"]);
      expect(at(target.board, "s2")?.[0]).toBe(8_040);
      expect(target.board.edges?.some((edge) => edge.id === "e3")).toBe(false);
      // Its comment waits off the board's slide, kept, for the slide to come back.
      expect(noteOf(target, "c1")).toBeDefined();
      const view = roomBoardAgentView(target, () => undefined);
      expect(view.yourWork).toEqual([
        {
          turn: "run:1",
          at: AT,
          did: "changed or moved 2 cards, deleted 1 slide",
          cards: ["s2", "s3", "s1"],
          now: true,
        },
      ]);
      const undone = yield* roomBoardAgentUndo(target, ops, {});
      expect(undone.refused).toEqual([]);
      expect([...undone.done].toSorted()).toEqual(["s1", "s2", "s3"]);
      expect(deckIds(target, "d")).toEqual(["s1", "s2", "s3"]);
      const back = noteOf(target, "s1");
      expect(back?.artifact?.body).toBe(ANIMATED);
      expect([back?.x, back?.y, back?.size]).toEqual([s1?.x, s1?.y, s1?.size]);
      expect(target.board.edges).toEqual(before.edges);
      // Done again, it goes again; then the person's Undo of the turn brings it back too.
      const redone = yield* roomBoardAgentUndo(target, ops, { redo: true });
      expect(redone.refused).toEqual([]);
      expect(deckIds(target, "d")).toEqual(["s2", "s3"]);
      const turn = target.board.agentTurns?.[0];
      assert(turn !== undefined);
      const byPerson = applyRoomBoardChange(
        target.board,
        scope,
        null,
        { type: "agent-turn.undo", turnId: turn.id, undone: true },
        AT,
      );
      assert(Result.isSuccess(byPerson));
      expect(boardSectionDeck(byPerson.success, "d")?.slides.map((one) => one.id)).toEqual([
        "s1",
        "s2",
        "s3",
      ]);
    }),
  );

  it.effect("refuses a deck's last slide, a stale read, and a slide someone has open", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn(DELETABLE, LINED, (id) => id === "s3");
      const result = yield* roomBoardAgentDeleteSlides(target, ops, {
        slides: [
          { id: "only", version: versionOf(target, "only") },
          { id: "s2", version: "0.stale" },
          { id: "s3", version: versionOf(target, "s3") },
          { id: "sam1", version: versionOf(target, "sam1") },
          { id: "a", version: "0." },
        ],
      });
      expect(result.done).toEqual([]);
      expect(result.refused.map((one) => [one.card, one.reason])).toEqual([
        ["only", expect.stringContaining("deck's last slide")],
        ["s2", expect.stringContaining("changed this slide since you read it")],
        ["s3", expect.stringContaining("open in the slide editor")],
        ["sam1", expect.stringContaining("Sam's agent")],
        ["a", expect.stringContaining("No slide with this id")],
      ]);
      expect(target.board.notes).toEqual(DELETABLE);
    }),
  );

  it.effect("leaves its turn whole when a person changed one of its cards since", () =>
    Effect.gen(function* () {
      const { target, ops, person } = agentOn(DELETABLE, LINED);
      yield* roomBoardAgentDeleteSlides(target, ops, {
        slides: [{ id: "s1", version: versionOf(target, "s1") }],
      });
      person({ type: "note.put", noteId: "s2", text: "", x: 30_000, y: 30_000 });
      const whole = yield* roomBoardAgentUndo(target, ops, {});
      expect(whole.done).toEqual([]);
      expect(whole.refused).toEqual([
        { card: "s2", reason: expect.stringContaining("their change stays") },
      ]);
      expect(noteOf(target, "s1")).toBeUndefined();
      expect(at(target.board, "s2")?.slice(0, 2)).toEqual([30_000, 30_000]);
      // The rest it can take back by name; the person's move stays.
      const part = yield* roomBoardAgentUndo(target, ops, { cards: ["s1", "s3", "nope"] });
      expect(part.refused).toEqual([
        { card: "nope", reason: "This turn did not change this card." },
      ]);
      expect([...part.done].toSorted()).toEqual(["s1", "s3"]);
      expect(at(target.board, "s1")?.slice(0, 2)).toEqual([8_040, 120]);
      expect(at(target.board, "s3")?.slice(0, 2)).toEqual([9_048, 120]);
      expect(at(target.board, "s2")?.slice(0, 2)).toEqual([30_000, 30_000]);
      expect(roomBoardAgentView(target, () => undefined).yourWork?.[0]?.cards).toEqual(["s2"]);
    }),
  );

  it.effect("takes back lines it removed and pages it wrote, never a page written since", () =>
    Effect.gen(function* () {
      const { target, ops, person } = agentOn(DELETABLE, LINED);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "s1", removeLineTo: "a" }] });
      yield* roomBoardAgentSlides(target, ops, {
        slides: [
          { id: "s2", version: versionOf(target, "s2"), page: page("Two!") },
          { id: "s3", version: versionOf(target, "s3"), page: page("Three!") },
        ],
      });
      person({ type: "artifact.write", noteId: "s3", body: page("Three, by hand") });
      const whole = yield* roomBoardAgentUndo(target, ops, {});
      expect(whole.refused.map((one) => one.card)).toEqual(["s3"]);
      const part = yield* roomBoardAgentUndo(target, ops, { cards: ["s1", "s2"] });
      expect(part).toEqual({ done: ["s2", "s1", "a"], refused: [] });
      expect(target.board.edges?.some((edge) => edge.id === "e3")).toBe(true);
      expect(noteOf(target, "s2")?.artifact?.body).toBe(page("Two"));
      expect(noteOf(target, "s3")?.artifact?.body).toBe(page("Three, by hand"));
    }),
  );

  it.effect("never puts back a line that would now give a card to another person's agent", () =>
    Effect.gen(function* () {
      const { target, ops, person } = agentOn(DELETABLE, LINED);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "s1", removeLineTo: "a" }] });
      person({ type: "edge.put", edgeId: "e4", from: "note:a", to: "note:box:sam" });
      const undone = yield* roomBoardAgentUndo(target, ops, {});
      expect(undone.done).toEqual([]);
      expect(undone.refused[0]?.reason).toContain("Sam's agent");
      expect(target.board.edges?.some((edge) => edge.id === "e3")).toBe(false);
    }),
  );

  it.effect("never undoes a person's or another agent's work", () =>
    Effect.gen(function* () {
      const turn = (id: string, boxId: string, guestId?: GuestId) => ({
        id,
        boxId,
        ...(guestId === undefined ? {} : { guestId, askedBy: guestId }),
        at: AT,
        cards: [
          { id: "a", before: { text: "A", x: 0, y: 0 }, after: { text: "A", x: 100, y: 100 } },
        ],
      });
      const { target, ops } = agentOn(NOTES);
      target.board = {
        ...target.board,
        agentTurns: [turn("sams", "box:sam", sam), turn("others", "box:other")],
      };
      const theirs = yield* roomBoardAgentUndo(target, ops, { turn: "sams" });
      const other = yield* roomBoardAgentUndo(target, ops, { turn: "others" });
      const newest = yield* roomBoardAgentUndo(target, ops, {});
      expect([theirs, other].map((one) => one.refused[0]?.reason)).toEqual([
        ROOM_AGENT_UNDO_NOT_YOURS,
        ROOM_AGENT_UNDO_NOT_YOURS,
      ]);
      expect(newest.refused[0]?.reason).toContain("no work on this board left to undo");
      expect(at(target.board, "a")?.slice(0, 2)).toEqual([100, 100]);
      // The host refuses it too, whatever the agent's machine sends.
      const sent = roomBoardAfterChange(
        { board: target.board },
        scope,
        null,
        { type: "agent-turn.undo", turnId: "sams", undone: true },
        mark,
        AT,
      );
      expect(sent).toEqual(Result.fail(ROOM_AGENT_UNDO_NOT_YOURS));
    }),
  );
});
