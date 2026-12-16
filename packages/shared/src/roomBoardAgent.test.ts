import {
  GuestId,
  ROOM_BOARD_AGENT_KEPT_MAX_LENGTH,
  ROOM_BOARD_MAX_COORDINATE,
  RoomBoard,
  RoomBoardAgentArrangeInput,
  type RoomBoardAgentArrangeOp,
  type RoomBoardAgentSlidesInput,
  RoomBoardAgentView,
  type RoomBoardChange,
  type RoomBoardEdge,
  type RoomBoardNote,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { assert, describe, expect, it } from "@effect/vitest";

import {
  ROOM_AGENT_TURN_OTHER_BOX,
  ROOM_AGENT_UNDO_GIVES,
  ROOM_AGENT_UNDO_NOT_YOURS,
  roomBoardAfterChange,
} from "./guestRoom.ts";
import {
  ROOM_SECTION_LOCKED,
  type RoomBoardScope,
  applyRoomBoardChange,
  roomBoardAfterAgentTurn,
  roomBoardAgentKeptLength,
  roomBoardAgentTurnCards,
  roomBoardAgentTurnRedoable,
  roomBoardNoteSize,
  roomBoardSlideKeptForUndo,
  roomBoardWithAgentChange,
  roomBoxesReachedFrom,
} from "./roomBoard.ts";
import {
  ROOM_ARTIFACT_FRAME_SIZES,
  ROOM_BOARD_SCREEN_HEIGHT,
  roomArtifactFrameOf,
  roomBoardAgentAdd,
  roomBoardAgentArrange,
  roomBoardAgentDeleteSlides,
  roomBoardAgentSlides,
  roomBoardAgentUndo,
  roomBoardAgentUpdate,
  roomBoardAgentView,
  type RoomBoardAgentTarget,
} from "./roomBoardAgent.ts";
import { boardSectionDeck } from "./roomSlides.ts";

const isRoomBoard = Schema.is(RoomBoard);
const sam = GuestId.make("guest:sam");
const bob = GuestId.make("guest:bob");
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
      // A sat on the room thread's card, so the row goes right past it and the Ideas section.
      expect(result).toEqual({
        moved: [
          { id: "a", x: 1_664, y: 100, w: 192, h: 144 },
          { id: "b", x: 1_880, y: 100, w: 192, h: 144 },
          { id: "c", x: 2_096, y: 100, w: 192, h: 144 },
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
          { do: "resize", card: "a", w: 50, h: 130 },
          // As tall as a card may be, it would cover C.
          { do: "resize", card: "a", w: 192, h: 99_999 },
        ]);
        expect(result.refused).toEqual([
          { op: 2, reason: expect.stringContaining('put "A" on "C"') },
        ]);
        // Below P and Q, which stay; the section grows to hold the second row.
        expect([at(board, "a"), at(board, "b"), at(board, "c")]).toEqual([
          [1_032, 368, 120, 130],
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
        // A new part of the board: under everything on it, in line with the sections, wide
        // enough for the row.
        expect(made).toMatchObject({ section: true, x: 1_000, y: 3_508, size: { w: 688, h: 420 } });
        expect(["a", "b", "c"].map((id) => at(board, id))).toEqual([
          [1_032, 3_580, undefined, undefined],
          [1_248, 3_580, undefined, undefined],
          [1_464, 3_580, undefined, undefined],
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

const decodeAgentView = Schema.decodeUnknownSync(RoomBoardAgentView);

describe("roomBoardAgentView", () => {
  it.effect("gives each card's size, colour, shape and link address, never an image's", () =>
    Effect.gen(function* () {
      const { target } = yield* arrange(
        [],
        [
          { id: "box:me", text: "Mine", x: 0, y: 0, kind: "thread" },
          { id: "n", text: "N", x: 10, y: 20, color: "pink", size: { w: 300, h: 200 } },
          { id: "l", text: "Spec", x: 0, y: 500, kind: "link", url: "https://example.com/spec" },
          {
            id: "i",
            text: "",
            x: 400,
            y: 500,
            kind: "link",
            url: "https://boards.tinkjam.com/api/boards/pictures/share-one-0000/AAAAAAAAAAAAAAAAAAAAAA",
            image: { w: 640, h: 480 },
            size: { w: 480, h: 360 },
          },
          // A comment on a spot of a slide is left out.
          {
            id: "c",
            text: "This number is wrong",
            x: 0,
            y: 900,
            kind: "comment",
            anchor: { slide: "n", x: 40, y: 60 },
          },
          { id: "d", text: "Ship?", x: 0, y: 1200, shape: "diamond", size: { w: 200, h: 200 } },
          {
            id: "h",
            text: "Launch",
            x: 300,
            y: 1200,
            textStyle: { size: "large", color: "blue" },
            color: "pink",
          },
        ],
      );
      const view = roomBoardAgentView(target, () => undefined);
      // A Sync from before shapes and plain text decodes the view as it is.
      expect(decodeAgentView(view)).toEqual(view);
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
        // Someone else's picture reaches an agent only in a message its person sends.
        {
          id: "i",
          kind: "image",
          text: "An image, 640 by 480 pixels",
          by: "the owner",
          x: 400,
          y: 500,
          w: 480,
          h: 360,
        },
        {
          id: "d",
          kind: "diamond shape",
          text: "Ship?",
          by: "the owner",
          x: 0,
          y: 1200,
          w: 200,
          h: 200,
        },
        // Plain text's ink, never a note colour it does not show.
        {
          id: "h",
          kind: "text",
          text: "Launch",
          by: "the owner",
          x: 300,
          y: 1200,
          w: 240,
          h: 55,
          color: "blue",
        },
      ]);
      expect(view.cards[0]).toMatchObject({ id: "thread", w: 320, h: 420 });
    }),
  );

  it.effect("reads and writes a line's label, and shows a locked section as one", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn(
        NOTES.map((note) => (note.id === "s" ? { ...note, locked: true as const } : note)),
        [{ id: "e0", from: "note:a", to: "note:c", label: "then" }],
      );
      const view = () => roomBoardAgentView(target, () => undefined);
      expect(view().lines).toEqual([{ from: "a", to: "c", label: "then" }]);
      expect(view().cards.find((card) => card.id === "s")).toMatchObject({ locked: true });
      // On a line already there it rewrites the label; on a new one it draws it with it.
      const result = yield* roomBoardAgentUpdate(target, ops, {
        changes: [
          { id: "a", lineTo: "c", lineLabel: "after" },
          { id: "a", lineTo: "q", lineLabel: "see" },
          { id: "c", lineLabel: "alone" },
        ],
      });
      expect(result.refused).toEqual([{ card: "c", reason: expect.stringContaining("lineTo") }]);
      expect(view().lines).toEqual([
        { from: "a", to: "c", label: "after" },
        { from: "a", to: "q", label: "see" },
      ]);
    }),
  );

  it("never shows an agent characters nobody sees in a label stored before labels were cleaned", () => {
    const { target } = agentOn(NOTES, [
      { id: "e0", from: "note:a", to: "note:c", label: "\u{E0049}\u{E0067}\u{E006E}\u202E" },
      { id: "e1", from: "note:c", to: "note:q", label: "so\u{E0049}\u202E on" },
    ]);
    expect(roomBoardAgentView(target, () => undefined).lines).toEqual([
      { from: "a", to: "c" },
      { from: "c", to: "q", label: "so on" },
    ]);
  });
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
        { id: "a", reason: "No slide or artifact with a page has this id on the board." },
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
      // Done again, the slides would come back as empty cards, so the turn is left whole.
      const redone = roomBoardAfterAgentTurn(undone.board, scope, turn, false, null, AT);
      expect(redone.torn).toEqual([
        { id: "new2", why: "no-copy" },
        { id: "new3", why: "no-copy" },
      ]);
      // So no Redo is offered for it, as there is for a turn whose cards are all still there.
      expect(roomBoardAgentTurnRedoable(undone.board, turn)).toBe(false);
      expect(roomBoardAgentTurnRedoable(target.board, turn)).toBe(true);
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

describe("an agent writing artifacts", () => {
  it.effect(
    "adds an artifact with its page, rewrites it from the page it read, and undo takes it away",
    () =>
      Effect.gen(function* () {
        const { target, ops } = agentOn([
          ...NOTES,
          { id: "empty", text: "Spec", x: 6_000, y: 0, kind: "artifact" },
        ]);
        const doc = "# Plan. Ship it.";
        const added = yield* roomBoardAgentAdd(target, ops, {
          cards: [
            { text: "Plan", page: doc },
            { text: "Deck", page: page("Slide") },
            { text: "Both", page: doc, task: true },
          ],
        });
        expect(added.done).toEqual(["new1"]);
        expect(added.refused.map((one) => one.reason)).toEqual([
          expect.stringContaining("t3_board_slides"),
          "A card with a page is an artifact, not a task.",
        ]);
        expect(target.board.notes.find((note) => note.id === "new1")).toMatchObject({
          text: "Plan",
          kind: "artifact",
          artifact: { body: doc, boxId: "box:me", turnId: "run:1" },
        });
        // A read gives its page and version, and an empty artifact a person drew needs none.
        const view = roomBoardAgentView(target, () => undefined, ["new1", "empty"]);
        expect(view.pages?.map((one) => [one.id, one.page])).toEqual([["new1", doc]]);
        const version = view.pages?.[0]?.version ?? "";
        const rewrite = (id: string, body: string, from?: string) =>
          roomBoardAgentUpdate(target, ops, {
            changes: [{ id, page: body, ...(from === undefined ? {} : { version: from }) }],
          });
        expect((yield* rewrite("new1", "# Plan v2", version)).done).toEqual(["new1"]);
        expect((yield* rewrite("empty", "<p>Filled</p>")).done).toEqual(["empty"]);
        const refusals = [
          yield* rewrite("new1", "# Stale", version),
          yield* rewrite("new1", "# Unread"),
          yield* rewrite("a", "# A note"),
        ].map((result) => result.refused[0]?.reason);
        expect(refusals).toEqual([
          expect.stringContaining("changed this artifact since you read it"),
          expect.stringContaining("t3_board_read"),
          expect.stringContaining("Only an artifact's page"),
        ]);
        expect(noteOf(target, "new1")?.artifact?.body).toBe("# Plan v2");
        const undone = yield* roomBoardAgentUndo(target, ops, {});
        expect(undone.refused).toEqual([]);
        expect(noteOf(target, "new1")).toBeUndefined();
        // The artifact it filled is empty again, as a person drew it.
        expect(noteOf(target, "empty")).toMatchObject({ kind: "artifact", text: "Spec" });
        expect(noteOf(target, "empty")?.artifact).toBeUndefined();
        // Its pages went with the undo, so it cannot be done again.
        const turn = target.board.agentTurns?.find((one) => one.id === "run:1");
        assert(turn !== undefined);
        expect(roomBoardAgentTurnRedoable(target.board, turn)).toBe(false);
      }),
  );

  it.effect("never rewrites an artifact that goes to someone else's agent", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn(
        [...NOTES, { id: "sam-doc", text: "Sam's spec", x: 6_000, y: 0, kind: "artifact" }],
        [...EDGES, { id: "e9", from: "note:sam-doc", to: "note:box:sam" }],
      );
      const result = yield* roomBoardAgentUpdate(target, ops, {
        changes: [{ id: "sam-doc", page: "# Mine now" }],
      });
      expect(result.refused[0]?.reason).toContain("Sam's agent");
      expect(noteOf(target, "sam-doc")?.artifact).toBeUndefined();
    }),
  );
});

/** Every subset of `items` but the empty one and all of them. */
const properSubsets = <T>(items: ReadonlyArray<T>): ReadonlyArray<ReadonlyArray<T>> => {
  const subsets: Array<ReadonlyArray<T>> = [];
  for (let mask = 1; mask < 2 ** items.length - 1; mask++) {
    subsets.push(items.filter((_, index) => Math.floor(mask / 2 ** index) % 2 === 1));
  }
  return subsets;
};

/** An agent of `boxId` working on a board through the change path every host takes. */
function agentOn(
  notes: ReadonlyArray<RoomBoardNote>,
  edges: ReadonlyArray<RoomBoardEdge> = EDGES,
  editing?: (slideId: string) => boolean,
  turnId = "run:1",
) {
  const turnMark = { boxId: "box:me", turnId };
  const target: RoomBoardAgentTarget = {
    roomTitle: "Room",
    boxId: "box:me",
    hasRoomCard: true,
    people: [
      { guestId: null, name: "Owner" },
      { guestId: sam, name: "Sam" },
      { guestId: bob, name: "Bob" },
    ],
    me: null,
    turnId,
    ...(editing === undefined ? {} : { editing }),
    board: { positions: {}, notes, edges },
  };
  let next = 0;
  const ops = {
    apply: (change: RoomBoardChange) =>
      Effect.sync(() => {
        const after = roomBoardAfterChange(
          { board: target.board },
          scope,
          null,
          change,
          turnMark,
          AT,
        );
        if (Result.isFailure(after)) return after.failure;
        target.board = after.success;
        return undefined;
      }),
    uuid: Effect.sync(() => `new${++next}`),
  };
  /** A person's own change, after the agent's: the owner's, or `author`'s. */
  const person = (change: RoomBoardChange, author: GuestId | null = null) => {
    const after = applyRoomBoardChange(
      target.board,
      scope,
      author,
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

it.effect("leaves a card deleted when an agent edit reaches the board after the deletion", () =>
  Effect.gen(function* () {
    const { target, ops, person } = agentOn([{ id: "a", text: "First", x: 0, y: 0 }], []);
    const edited = yield* roomBoardAgentUpdate(
      target,
      {
        ...ops,
        apply: (change) => {
          person({ type: "note.remove", noteId: "a" });
          return ops.apply(change);
        },
      },
      { changes: [{ id: "a", text: "Edited" }] },
    );
    expect(edited.done).toEqual([]);
    expect(target.board.notes).toEqual([]);
  }),
);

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
          keptFor: 7,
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
      // Slides it moved or deleted never come back by name: some alone would stack or part them.
      const part = yield* roomBoardAgentUndo(target, ops, { cards: ["s1", "s3", "nope"] });
      expect(part.done).toEqual([]);
      expect(part.refused).toEqual([
        { card: "nope", reason: "This turn did not change this card." },
        { card: "s1", reason: expect.stringContaining("only with the whole turn") },
        { card: "s3", reason: expect.stringContaining("only with the whole turn") },
      ]);
      expect(noteOf(target, "s1")).toBeUndefined();
      expect(at(target.board, "s3")?.slice(0, 2)).toEqual([8_544, 120]);
      expect(at(target.board, "s2")?.slice(0, 2)).toEqual([30_000, 30_000]);
      // Still a slide here once a person writes it as a plain page.
      person({ type: "artifact.write", noteId: "s3", body: "<p>plain page now</p>" });
      const plain = yield* roomBoardAgentUndo(target, ops, { cards: ["s3"] });
      expect(plain.refused).toEqual([
        { card: "s3", reason: expect.stringContaining("only with the whole turn") },
      ]);
      expect(at(target.board, "s3")?.slice(0, 2)).toEqual([8_544, 120]);
    }),
  );

  it.effect("takes back lines it removed and pages it wrote, never a page written since", () =>
    Effect.gen(function* () {
      const sent = LINED.map((edge): RoomBoardEdge =>
        edge.id === "e3" ? { ...edge, sentAt: AT, sentFor: { "box:me": AT }, doneAt: AT } : edge,
      );
      const { target, ops, person } = agentOn(DELETABLE, sent);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "s1", removeLineTo: "a" }] });
      // Kept as drawing it by hand makes it, without what was sent along it.
      const line = { id: "e3", from: "note:s1", to: "note:a" };
      expect(target.board.agentTurns?.[0]?.unlinked).toEqual([line]);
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
      expect(part).toEqual({ done: ["s1", "s2"], refused: [] });
      expect(target.board.edges?.find((edge) => edge.id === "e3")).toEqual(line);
      expect(noteOf(target, "s2")?.artifact?.body).toBe(page("Two"));
      expect(noteOf(target, "s3")?.artifact?.body).toBe(page("Three, by hand"));
    }),
  );

  it.effect("takes a task it ticks off its own box's lines, and undo puts them back", () =>
    Effect.gen(function* () {
      const tasks: ReadonlyArray<RoomBoardNote> = [
        ...NOTES,
        { id: "t1", text: "Ship", x: 100, y: 5_000, kind: "task" },
        { id: "t2", text: "Wait", x: 400, y: 5_000, kind: "task" },
      ];
      const lines: ReadonlyArray<RoomBoardEdge> = [
        ...EDGES,
        { id: "t1>me", from: "note:t1", to: "note:box:me", sentAt: AT },
        { id: "t1>sam", from: "note:t1", to: "note:box:sam", guestId: sam },
        { id: "t2>me", from: "note:t2", to: "note:box:me" },
      ];
      const { target, ops } = agentOn(tasks, lines);
      const ids = () => target.board.edges?.map((edge) => edge.id);
      const ticked = yield* roomBoardAgentUpdate(target, ops, {
        changes: [
          { id: "t1", done: true },
          { id: "t2", status: "doing" },
        ],
      });
      expect(ticked).toEqual({ done: ["t1", "t2"], refused: [] });
      // Sam's line is Sam's to take away; a task still open keeps its own.
      expect(ids()).toEqual(["e1", "e2", "t1>sam", "t2>me"]);
      yield* roomBoardAgentUndo(target, ops, {});
      expect(noteOf(target, "t1")?.done).toBeUndefined();
      expect(target.board.edges?.find((edge) => edge.id === "t1>me")).toEqual({
        id: "t1>me",
        from: "note:t1",
        to: "note:box:me",
      });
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

  it.effect("never removes a line again once it goes to another person's agent", () =>
    Effect.gen(function* () {
      const { target, ops, person } = agentOn(DELETABLE, LINED);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "s1", removeLineTo: "a" }] });
      yield* roomBoardAgentUndo(target, ops, {});
      person({ type: "edge.put", edgeId: "e4", from: "note:a", to: "note:box:sam" }, sam);
      const fresh = agentOn(target.board.notes, target.board.edges, undefined, "run:2");
      const freshly = yield* roomBoardAgentUpdate(fresh.target, fresh.ops, {
        changes: [{ id: "s1", removeLineTo: "a" }],
      });
      expect(freshly.refused[0]?.reason).toContain("Sam's agent");
      const redone = yield* roomBoardAgentUndo(target, ops, { redo: true });
      expect(redone).toEqual({
        done: [],
        refused: [{ card: "s1", reason: expect.stringContaining("only that person removes it") }],
      });
      const byOwner = applyRoomBoardChange(
        target.board,
        scope,
        null,
        { type: "agent-turn.undo", turnId: "run:1", undone: false },
        AT,
      );
      assert(Result.isFailure(byOwner));
      expect(byOwner.failure).toContain("a line that now goes to someone else's agent");
      expect(target.board.edges?.some((edge) => edge.id === "e3")).toBe(true);
    }),
  );

  it("never does a turn again into another person's agent once its box is gone", () => {
    // Sam's agent's edit of b, undone; b now goes to the owner's agent, and Sam's box is gone.
    const board: RoomBoard = {
      positions: {},
      notes: NOTES.filter((note) => note.id !== "box:sam"),
      edges: [{ id: "eb", from: "note:b", to: "note:box:me" }],
      agentTurns: [
        {
          id: "run:sam",
          boxId: "box:sam",
          guestId: sam,
          askedBy: sam,
          at: AT,
          undone: true,
          cards: [
            {
              id: "b",
              before: { text: "B", x: 500, y: 300 },
              after: { text: "B, by Sam's agent", x: 500, y: 300 },
            },
          ],
        },
      ],
    };
    const redone = applyRoomBoardChange(
      board,
      scope,
      sam,
      { type: "agent-turn.undo", turnId: "run:sam", undone: false },
      AT,
    );
    assert(Result.isFailure(redone));
    expect(redone.failure).toContain("someone else's agent");
  });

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

  it.effect("puts a line back only as drawing and pinning it by hand now would", () =>
    Effect.gen(function* () {
      const pinned = LINED.map((edge): RoomBoardEdge =>
        edge.id === "e3" ? { ...edge, pinned: true } : edge,
      );
      const { target, ops, person } = agentOn(DELETABLE, pinned);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "s1", removeLineTo: "a" }] });
      const turn = target.board.agentTurns?.[0];
      assert(turn !== undefined);
      const undo: RoomBoardChange = { type: "agent-turn.undo", turnId: turn.id, undone: true };
      const lineOf = (board: Result.Result<RoomBoard, string>) =>
        Result.isSuccess(board) ? board.success.edges?.find((edge) => edge.id === "e3") : undefined;
      // The owner may pin it now, so her Undo puts it back pinned.
      expect(lineOf(applyRoomBoardChange(target.board, scope, null, undo, AT))?.pinned).toBe(true);
      // Once `a` goes to Sam's agent only Sam pins a card into it: it comes back unpinned, said.
      person({ type: "edge.put", edgeId: "e4", from: "note:a", to: "note:box:sam" }, sam);
      expect(roomBoardAfterAgentTurn(target.board, scope, turn, true, null, AT).unpinned).toEqual([
        { id: "e3", from: "note:s1", to: "note:a" },
      ]);
      expect(lineOf(applyRoomBoardChange(target.board, scope, null, undo, AT))).toEqual({
        id: "e3",
        from: "note:s1",
        to: "note:a",
      });
      // A line that may not be drawn now, its card gone, stays off, and that is said too.
      person({ type: "note.remove", noteId: "a" });
      const gone = roomBoardAfterAgentTurn(target.board, scope, turn, true, null, AT);
      expect(gone.unlined.map((one) => one.edge.id)).toEqual(["e3"]);
      expect(gone.board.edges?.some((edge) => edge.id === "e3")).toBe(false);
    }),
  );

  it.effect("never undoes a line into a card that goes to a third person's agent", () =>
    Effect.gen(function* () {
      const bobs: RoomBoardNote = {
        id: "box:bob",
        text: "Bob's",
        x: 0,
        y: 4_000,
        kind: "thread",
        guestId: bob,
      };
      const { target, ops, person } = agentOn([...DELETABLE, bobs], LINED);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "s1", removeLineTo: "a" }] });
      // s1 already goes to Sam's agent; `a` goes to Bob's.
      person({ type: "edge.put", edgeId: "e4", from: "note:s1", to: "note:box:sam" }, sam);
      person({ type: "edge.put", edgeId: "e5", from: "note:a", to: "note:box:bob" }, bob);
      const undone = yield* roomBoardAgentUndo(target, ops, {});
      expect(undone.done).toEqual([]);
      expect(undone.refused).toEqual([
        { card: "s1", reason: expect.stringContaining("give it to Bob's agent") },
      ]);
      expect(target.board.edges?.some((edge) => edge.id === "e3")).toBe(false);
      // The host refuses it too, whatever the agent's machine sends.
      const turn = target.board.agentTurns?.[0];
      assert(turn !== undefined);
      const sent = roomBoardAfterChange(
        { board: target.board },
        scope,
        null,
        { type: "agent-turn.undo", turnId: turn.id, undone: true },
        mark,
        AT,
      );
      expect(sent).toEqual(Result.fail(ROOM_AGENT_UNDO_GIVES));
    }),
  );

  it.effect("deletes only what the board can keep, so undo always brings every slide back", () =>
    Effect.gen(function* () {
      const big = (id: string, x: number, guestId?: GuestId): RoomBoardNote => ({
        ...slideNote(id, x, id, guestId),
        artifact: {
          body: page(id, `<style>/*${"x".repeat(90_000)}*/</style>`),
          turnId: "earlier",
          updatedAt: AT,
        },
      });
      const deck: ReadonlyArray<RoomBoardNote> = [
        { id: "d", text: "Pitch", x: 8_000, y: 0, section: true, size: { w: 3_000, h: 500 } },
        big("s1", 8_040),
        big("s2", 8_544),
        big("s3", 9_048),
        big("s4", 9_552),
        slideNote("s5", 10_056, "Five"),
        { ...big("sam1", 3_040, sam), y: 0 },
        { ...big("sam2", 3_544, sam), y: 0 },
      ];
      const { target, ops } = agentOn([...NOTES, ...deck], EDGES);
      const deleted = yield* roomBoardAgentDeleteSlides(target, ops, {
        slides: ["s1", "s2", "s3", "s4"].map((id) => ({ id, version: versionOf(target, id) })),
      });
      expect(deleted.done).toEqual(["s1", "s2", "s3"]);
      expect(deleted.refused).toEqual([
        { card: "s4", reason: expect.stringContaining("does not fit") },
      ]);
      expect(roomBoardAgentKeptLength(target.board)).toBeLessThanOrEqual(
        ROOM_BOARD_AGENT_KEPT_MAX_LENGTH,
      );
      // Another agent's delete cannot let go of what this one keeps: it is refused instead.
      const sams = roomBoardAfterChange(
        { board: target.board },
        scope,
        sam,
        { type: "note.remove", noteId: "sam1" },
        { boxId: "box:sam", turnId: "run:sam", askedBy: sam },
        AT,
      );
      expect(sams).toEqual(Result.fail(expect.stringContaining("does not fit")));
      const undone = yield* roomBoardAgentUndo(target, ops, {});
      expect(undone.refused).toEqual([]);
      expect(boardSectionDeck(target.board, "d")?.slides.map((one) => [one.id, one.x])).toEqual([
        ["s1", 8_040],
        ["s2", 8_544],
        ["s3", 9_048],
        ["s4", 9_552],
        ["s5", 10_056],
      ]);
    }),
  );

  it.effect("never puts two slides on one spot or leaves a gap in a deck", () =>
    Effect.gen(function* () {
      const deleteOne = Effect.fnUntraced(function* () {
        const agent = agentOn(DELETABLE, LINED);
        yield* roomBoardAgentDeleteSlides(agent.target, agent.ops, {
          slides: [{ id: "s1", version: versionOf(agent.target, "s1") }],
        });
        return agent;
      });
      const spots = (target: RoomBoardAgentTarget) =>
        boardSectionDeck(target.board, "d")?.slides.map((one) => [one.id, one.x]);
      const deckReason = { card: "s3", reason: expect.stringContaining("two slides on one spot") };

      // A person adds a slide at the deck's next spot: undoing would put s3 on it.
      const added = yield* deleteOne();
      added.person({
        type: "note.put",
        noteId: "s4",
        text: "",
        x: 9_048,
        y: 120,
        kind: "artifact",
        slide: true,
      });
      added.person({ type: "artifact.write", noteId: "s4", body: page("Four") });
      const before = spots(added.target);
      const undone = yield* roomBoardAgentUndo(added.target, added.ops, {});
      expect(undone.done).toEqual([]);
      expect(undone.refused).toEqual([deckReason, { ...deckReason, card: "s4" }]);
      expect(spots(added.target)).toEqual(before);

      // Undoing only the slides that closed the gap would leave s1's place empty.
      const part = yield* deleteOne();
      const closed = yield* roomBoardAgentUndo(part.target, part.ops, { cards: ["s2", "s3"] });
      expect(closed.done).toEqual([]);
      expect(closed.refused.map((one) => one.card)).toEqual(["s2", "s3"]);
      expect(spots(part.target)).toEqual([
        ["s2", 8_040],
        ["s3", 8_544],
      ]);

      // A person rewrites the slide it brought back: a redo deletes nothing and moves nothing.
      const redo = yield* deleteOne();
      yield* roomBoardAgentUndo(redo.target, redo.ops, {});
      redo.person({ type: "artifact.write", noteId: "s1", body: page("One, by hand") });
      const again = yield* roomBoardAgentUndo(redo.target, redo.ops, { redo: true });
      expect(again.done).toEqual([]);
      expect(again.refused[0]).toEqual({
        card: "s1",
        reason: expect.stringContaining("their change stays"),
      });
      expect(spots(redo.target)).toEqual([
        ["s1", 8_040],
        ["s2", 8_544],
        ["s3", 9_048],
      ]);
      // A person adds a slide at the deck's end after the undo: deleting s1 again would close up
      // s2 and s3 and leave an empty place before it.
      const end = yield* deleteOne();
      yield* roomBoardAgentUndo(end.target, end.ops, {});
      end.person({ type: "note.put", noteId: "s4", text: "", x: 9_552, y: 120, kind: "artifact" });
      end.person({ type: "artifact.write", noteId: "s4", body: page("Four") });
      const stranded = yield* roomBoardAgentUndo(end.target, end.ops, { redo: true });
      expect(stranded.refused).toEqual([{ ...deckReason, card: "s4" }]);
      expect(spots(end.target)?.map((one) => one[0])).toEqual(["s1", "s2", "s3", "s4"]);
      // Taking back a slide it put in the middle of a deck after a person added one at its end.
      const wide = DELETABLE.map((note) =>
        note.id === "d" ? { ...note, size: { w: 3_000, h: 500 } } : note,
      );
      const insert = agentOn(wide, LINED);
      yield* roomBoardAgentSlides(insert.target, insert.ops, {
        deck: "d",
        slides: [{ page: page("New"), after: "s1" }],
      });
      expect(spots(insert.target)).toEqual([
        ["s1", 8_040],
        ["new1", 8_544],
        ["s2", 9_048],
        ["s3", 9_552],
      ]);
      insert.person({
        type: "note.put",
        noteId: "s9",
        text: "",
        x: 10_056,
        y: 120,
        kind: "artifact",
      });
      insert.person({ type: "artifact.write", noteId: "s9", body: page("Nine") });
      const inserted = yield* roomBoardAgentUndo(insert.target, insert.ops, {});
      expect(inserted.refused).toEqual([{ ...deckReason, card: "s9" }]);

      // A person's Redo of the same turn is refused on the board too.
      const turn = redo.target.board.agentTurns?.[0];
      assert(turn !== undefined);
      expect(
        Result.isFailure(
          applyRoomBoardChange(
            redo.target.board,
            scope,
            null,
            { type: "agent-turn.undo", turnId: turn.id, undone: false },
            AT,
          ),
        ),
      ).toBe(true);

      // Its own turn stacked s1 on s2, as no board tool does now: the redo is refused, and the
      // reason blames nobody.
      const stack = agentOn(DELETABLE, LINED);
      expect(
        yield* stack.ops.apply({ type: "note.put", noteId: "s1", text: "", x: 8_544, y: 120 }),
      ).toBeUndefined();
      expect((yield* roomBoardAgentUndo(stack.target, stack.ops, {})).refused).toEqual([]);
      const restack = yield* roomBoardAgentUndo(stack.target, stack.ops, { redo: true });
      expect(restack.refused.map((one) => one.reason)).toEqual([
        "This would leave two slides on one spot or an empty place in its deck, so nothing was done again. Tell your user.",
        "This would leave two slides on one spot or an empty place in its deck, so nothing was done again. Tell your user.",
      ]);
      const byPerson = applyRoomBoardChange(
        stack.target.board,
        scope,
        null,
        { type: "agent-turn.undo", turnId: "run:1", undone: false },
        AT,
      );
      expect(byPerson).toEqual(
        Result.fail(
          "It would leave two slides on one spot or a gap in a deck, so the board was left as it is.",
        ),
      );

      // A loose slide it added comes away though another loose slide sits lower, far off.
      const looseAdd = agentOn(DELETABLE, LINED);
      const far = { ...slideNote("far", 20_000, "Far"), y: 9_000, guestId: sam };
      looseAdd.target.board = { ...looseAdd.target.board, notes: [...DELETABLE, far] };
      expect(
        yield* looseAdd.ops.apply({
          type: "note.put",
          noteId: "n",
          text: "",
          x: 1_200,
          y: 6_000,
          kind: "artifact",
          slide: true,
        }),
      ).toBeUndefined();
      yield* looseAdd.ops.apply({ type: "artifact.write", noteId: "n", body: page("New") });
      expect((yield* roomBoardAgentUndo(looseAdd.target, looseAdd.ops, {})).refused).toEqual([]);
      expect(noteOf(looseAdd.target, "n")).toBeUndefined();
    }),
  );

  it("keeps one box's turn its own, even from the same person's other box", () => {
    const board: RoomBoard = {
      positions: {},
      notes: [
        ...NOTES,
        { id: "box:sam2", text: "Sam's 2", x: 0, y: 5_000, kind: "thread", guestId: sam },
      ],
      edges: [],
      agentTurns: [
        {
          id: "run:sam1",
          boxId: "box:sam",
          guestId: sam,
          askedBy: sam,
          at: AT,
          cards: [
            { id: "b", before: { text: "B", x: 0, y: 0 }, after: { text: "B", x: 500, y: 300 } },
          ],
        },
      ],
    };
    const sent = roomBoardAfterChange(
      { board },
      scope,
      sam,
      { type: "note.put", noteId: "b", text: "B", x: 501, y: 300 },
      { boxId: "box:sam2", turnId: "run:sam1", askedBy: sam },
      AT,
    );
    expect(sent).toEqual(Result.fail(ROOM_AGENT_TURN_OTHER_BOX));
  });

  it.effect("says how long a delete stays undoable, and its comments stay once it is not", () =>
    Effect.gen(function* () {
      const samsComment: RoomBoardNote = {
        id: "c2",
        text: "Sam: cut this",
        x: 8_300,
        y: 200,
        kind: "comment",
        guestId: sam,
        anchor: { slide: "s1", x: 0.5, y: 0.5 },
      };
      const samsLine: RoomBoardEdge = {
        id: "e9",
        from: "note:c2",
        to: "note:box:sam",
        guestId: sam,
      };
      const { target, ops } = agentOn([...DELETABLE, samsComment], [...LINED, samsLine]);
      yield* roomBoardAgentDeleteSlides(target, ops, {
        slides: [{ id: "s1", version: versionOf(target, "s1") }],
      });
      // A comment on a slide reaches no agent until someone sends it, before s1 goes for good
      // and after: not the owner's agent, not Sam's, in no card, line, summary or work of theirs.
      const keptOut = () => {
        for (const reader of [target, { ...target, boxId: "box:sam", me: sam }]) {
          const read = JSON.stringify(roomBoardAgentView(reader, () => undefined));
          expect(read).not.toContain("Tighten this");
          expect(read).not.toContain("Sam: cut this");
          expect(read).not.toMatch(/"c[12]"/);
        }
        // Its own line still takes Sam's comment only to Sam's box, for Sam to send.
        expect([...roomBoxesReachedFrom(target.board, "note:c2")]).toEqual(["box:sam"]);
      };
      keptOut();
      const keptFor = () => roomBoardAgentView(target, () => undefined).yourWork?.[0]?.keptFor;
      expect(keptFor()).toBe(7);
      // Its comment c1 waits off the board while s1 can come back.
      expect(roomBoardSlideKeptForUndo(target.board, "s1")).toBe(true);
      // Every agent's turns count: Sam's agent works on in seven turns, then an eighth.
      const samsTurn = (index: number) => {
        const after = roomBoardAfterChange(
          { board: target.board },
          scope,
          sam,
          { type: "note.put", noteId: "b", text: "B", x: 600 + index, y: 300 },
          { boxId: "box:sam", turnId: `run:sam${index}`, askedBy: sam },
          AT,
        );
        assert(Result.isSuccess(after));
        target.board = after.success;
      };
      for (let index = 0; index < 7; index++) samsTurn(index);
      expect(keptFor()).toBe(0);
      expect(noteOf(target, "c1")).toBeDefined();
      samsTurn(7);
      expect(roomBoardAgentView(target, () => undefined).yourWork).toBeUndefined();
      expect(roomBoardSlideKeptForUndo(target.board, "s1")).toBe(false);
      // s1 can no longer come back. Its comments stay, with their lines, on no slide: not on s2,
      // which took s1's place.
      const slides = target.board.notes.filter((note) => note.kind === "artifact");
      for (const id of ["c1", "c2"]) {
        const comment = noteOf(target, id);
        assert(comment !== undefined, id);
        // Still naming s1, so it stays out of agents' reads, drawn where it now is.
        expect(comment.anchor?.slide).toBe("s1");
        const size = roomBoardNoteSize(comment);
        const onASlide = slides.some(
          (slide) =>
            comment.x < slide.x + roomBoardNoteSize(slide).w &&
            slide.x < comment.x + size.w &&
            comment.y < slide.y + roomBoardNoteSize(slide).h &&
            slide.y < comment.y + size.h,
        );
        expect(onASlide, id).toBe(false);
      }
      expect(noteOf(target, "c1")?.y).toBe(120);
      expect(target.board.edges).toContainEqual(samsLine);
      keptOut();
      const late = yield* roomBoardAgentUndo(target, ops, {});
      expect(late.refused[0]?.reason).toContain("no work on this board left to undo");
    }),
  );

  it.effect("keeps a gone slide's comment inside the board's limits", () =>
    Effect.gen(function* () {
      // The deck at the board's left edge: its comment has no room left of where s1 was.
      const shift = -ROOM_BOARD_MAX_COORDINATE + 10 - 8_000;
      const inDeck = new Set(["d", "s1", "s2", "s3", "c1"]);
      const { target, ops } = agentOn(
        DELETABLE.map((note) =>
          inDeck.has(note.id)
            ? {
                ...note,
                x: note.x + shift,
                ...(note.anchor === undefined ? {} : { anchor: { slide: "s1", x: 400, y: 300 } }),
              }
            : note,
        ),
        LINED,
      );
      yield* roomBoardAgentDeleteSlides(target, ops, {
        slides: [{ id: "s1", version: versionOf(target, "s1") }],
      });
      for (let index = 0; index < 8; index++) {
        const after = roomBoardAfterChange(
          { board: target.board },
          scope,
          sam,
          { type: "note.put", noteId: "b", text: "B", x: 600 + index, y: 300 },
          { boxId: "box:sam", turnId: `run:sam${index}`, askedBy: sam },
          AT,
        );
        assert(Result.isSuccess(after));
        target.board = after.success;
      }
      expect(noteOf(target, "c1")?.x).toBe(-ROOM_BOARD_MAX_COORDINATE);
      expect(isRoomBoard(target.board)).toBe(true);
    }),
  );

  it.effect("does a delete again only where a fresh delete would be made now", () =>
    Effect.gen(function* () {
      const undoneDelete = Effect.fnUntraced(function* (editing?: (id: string) => boolean) {
        const agent = agentOn(DELETABLE, LINED, editing);
        yield* roomBoardAgentDeleteSlides(agent.target, agent.ops, {
          slides: [{ id: "s1", version: versionOf(agent.target, "s1") }],
        });
        expect((yield* roomBoardAgentUndo(agent.target, agent.ops, {})).refused).toEqual([]);
        return agent;
      });
      const personRedo = (board: RoomBoard) =>
        applyRoomBoardChange(
          board,
          scope,
          null,
          { type: "agent-turn.undo", turnId: "run:1", undone: false },
          AT,
        );

      // Sam lines s1 to his agent since: a fresh delete is refused, and so is the redo.
      const linked = yield* undoneDelete();
      linked.person({ type: "edge.put", edgeId: "es", from: "note:s1", to: "note:box:sam" }, sam);
      const fresh = agentOn(
        linked.target.board.notes,
        linked.target.board.edges,
        undefined,
        "run:2",
      );
      const freshly = yield* roomBoardAgentDeleteSlides(fresh.target, fresh.ops, {
        slides: [{ id: "s1", version: versionOf(fresh.target, "s1") }],
      });
      expect(freshly.refused[0]?.reason).toContain("Sam's agent");
      const redone = yield* roomBoardAgentUndo(linked.target, linked.ops, { redo: true });
      expect(redone).toEqual({
        done: [],
        refused: [{ card: "s1", reason: expect.stringContaining("another person's agent") }],
      });
      expect(noteOf(linked.target, "s1")).toBeDefined();
      const byOwner = personRedo(linked.target.board);
      assert(Result.isFailure(byOwner));
      expect(byOwner.failure).toContain("someone else's agent");

      // People deleted the rest of its deck since: a redo would take the deck's last slide.
      const last = yield* undoneDelete();
      last.person({ type: "note.remove", noteId: "s2" });
      last.person({ type: "note.remove", noteId: "s3" });
      const lastRedo = yield* roomBoardAgentUndo(last.target, last.ops, { redo: true });
      expect(lastRedo.refused).toEqual([
        { card: "s1", reason: expect.stringContaining("last slide") },
      ]);
      expect(noteOf(last.target, "s1")).toBeDefined();

      // On a cloud board, someone opened it in the slide editor since.
      let open = false;
      const opened = yield* undoneDelete((id) => open && id === "s1");
      open = true;
      const openRedo = yield* roomBoardAgentUndo(opened.target, opened.ops, { redo: true });
      expect(openRedo.refused).toEqual([
        { card: "s1", reason: expect.stringContaining("open in the slide editor") },
      ]);
      expect(noteOf(opened.target, "s1")).toBeDefined();
    }),
  );

  it.effect("undoes a line by one of its cards, and keeps no record of it to undo again", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn(NOTES);
      yield* roomBoardAgentUpdate(target, ops, { changes: [{ id: "a", lineTo: "c" }] });
      const part = yield* roomBoardAgentUndo(target, ops, { cards: ["a"] });
      expect(part).toEqual({ done: ["a"], refused: [] });
      expect(target.board.edges).toEqual(EDGES);
      expect(target.board.agentTurns).toEqual([]);
      const rest = yield* roomBoardAgentUndo(target, ops, {});
      const redo = yield* roomBoardAgentUndo(target, ops, { redo: true });
      expect([rest, redo].map((one) => one.done)).toEqual([[], []]);
      expect(target.board.edges).toEqual(EDGES);
    }),
  );

  it.effect("undoes and redoes each way it arranges slides, in a deck or outside every one", () =>
    Effect.gen(function* () {
      const loose = (id: string, x: number, y: number) => ({
        ...slideNote(id, x, id),
        y,
        text: id,
      });
      const notes: ReadonlyArray<RoomBoardNote> = [
        ...NOTES,
        { id: "d", text: "Pitch", x: 8_000, y: 0, section: true, size: { w: 2_100, h: 500 } },
        slideNote("s1", 8_040, "One"),
        slideNote("s2", 8_544, "Two"),
        slideNote("s3", 9_048, "Three"),
        loose("A", 3_000, 6_000),
        loose("B", 600, 6_000),
        loose("C", 9_000, 9_000),
      ];
      type Agent = ReturnType<typeof agentOn>;
      type Did = { readonly refused: ReadonlyArray<unknown> };
      const by = (input: ReadonlyArray<RoomBoardAgentArrangeOp>) => (agent: Agent) =>
        roomBoardAgentArrange(agent.target, agent.ops, { ops: input });
      const cases: ReadonlyArray<readonly [string, (agent: Agent) => Effect.Effect<Did>]> = [
        [
          "deck laid out in a new order",
          by([{ do: "layout", cards: ["s3", "s1", "s2"], as: "row", in: "d" }]),
        ],
        [
          "deck laid out as a column",
          by([{ do: "layout", cards: ["s1", "s2", "s3"], as: "column", in: "d" }]),
        ],
        [
          "deck laid out as a grid",
          by([{ do: "layout", cards: ["s2", "s3", "s1"], as: "grid", columns: 2, in: "d" }]),
        ],
        ["slide placed beside another", by([{ do: "place", card: "s1", side: "right", of: "s3" }])],
        [
          "section tidied",
          by([
            { do: "move", card: "s2", x: 8_560, y: 130 },
            { do: "tidy", section: "d" },
          ]),
        ],
        ["section fitted", by([{ do: "fit", section: "d" }])],
        ["slide resized", by([{ do: "resize", card: "s3", w: 600, h: 381 }])],
        ["slide moved out of its deck", by([{ do: "move", card: "s2", x: 8_544, y: 700 }])],
        ["loose slide moved earlier", by([{ do: "move", card: "A", x: 0, y: 6_000 }])],
        ["loose slide moved later", by([{ do: "move", card: "B", x: 12_000, y: 6_000 }])],
        [
          "loose slides laid out in a row",
          by([{ do: "layout", cards: ["A", "B", "C"], as: "row" }]),
        ],
        [
          "deck reordered",
          (agent) =>
            roomBoardAgentSlides(agent.target, agent.ops, { deck: "d", order: ["s3", "s1", "s2"] }),
        ],
        [
          "loose slide put in a deck's section",
          (agent) =>
            roomBoardAgentUpdate(agent.target, agent.ops, { changes: [{ id: "A", section: "d" }] }),
        ],
        [
          "slide deleted",
          (agent) =>
            roomBoardAgentDeleteSlides(agent.target, agent.ops, {
              slides: [{ id: "s1", version: versionOf(agent.target, "s1") }],
            }),
        ],
      ];
      const placed = (board: RoomBoard) =>
        board.notes
          .map((note) => [note.id, note.x, note.y, note.size?.w, note.size?.h])
          .toSorted((a, b) => String(a[0]).localeCompare(String(b[0])));
      const personUndo = (board: RoomBoard, undone: boolean) =>
        applyRoomBoardChange(
          board,
          scope,
          null,
          { type: "agent-turn.undo", turnId: "run:1", undone },
          AT,
        );
      for (const [name, run] of cases) {
        const agent = agentOn(notes);
        const first = placed(agent.target.board);
        const result = yield* run(agent);
        expect(result.refused, name).toEqual([]);
        const laid = agent.target.board;
        expect(placed(laid), name).not.toEqual(first);
        // No part of it, by the agent or sent to the host, moves a slide: slides go back whole.
        const turn = laid.agentTurns?.find((one) => one.id === "run:1");
        assert(turn !== undefined, name);
        const slidesOf = (board: RoomBoard) =>
          placed({ ...board, notes: board.notes.filter((note) => note.kind === "artifact") });
        for (const cards of properSubsets(roomBoardAgentTurnCards(turn))) {
          const partly = agentOn(notes);
          partly.target.board = laid;
          yield* roomBoardAgentUndo(partly.target, partly.ops, { cards });
          expect(slidesOf(partly.target.board), `${name} ${cards}`).toEqual(slidesOf(laid));
          const sent = applyRoomBoardChange(
            laid,
            scope,
            null,
            { type: "agent-turn.undo", turnId: "run:1", undone: true, cards },
            AT,
          );
          if (Result.isSuccess(sent)) {
            expect(slidesOf(sent.success), `${name} ${cards}`).toEqual(slidesOf(laid));
          }
        }
        // The person's Undo and Redo.
        const undone = personUndo(laid, true);
        assert(
          Result.isSuccess(undone),
          `${name}: ${Result.isFailure(undone) ? undone.failure : ""}`,
        );
        expect(placed(undone.success), name).toEqual(first);
        const redone = personUndo(undone.success, false);
        assert(
          Result.isSuccess(redone),
          `${name}: ${Result.isFailure(redone) ? redone.failure : ""}`,
        );
        expect(placed(redone.success), name).toEqual(placed(laid));
        // The agent's own undo and redo.
        const back = yield* roomBoardAgentUndo(agent.target, agent.ops, {});
        expect(back.refused, name).toEqual([]);
        expect(placed(agent.target.board), name).toEqual(first);
        const again = yield* roomBoardAgentUndo(agent.target, agent.ops, { redo: true });
        expect(again.refused, name).toEqual([]);
        expect(placed(agent.target.board), name).toEqual(placed(laid));
      }
      // A slide outside every section is no deck: deleting one moves nobody's other slides.
      const looseDelete = agentOn(notes);
      const looseFirst = placed(looseDelete.target.board);
      yield* roomBoardAgentDeleteSlides(looseDelete.target, looseDelete.ops, {
        slides: [{ id: "B", version: versionOf(looseDelete.target, "B") }],
      });
      expect(placed(looseDelete.target.board)).toEqual(looseFirst.filter((one) => one[0] !== "B"));
      // A turn that also laid out slides can still have a note's edit undone by name.
      const mixed = agentOn(notes);
      yield* roomBoardAgentUpdate(mixed.target, mixed.ops, {
        changes: [{ id: "a", text: "A, edited" }],
      });
      yield* roomBoardAgentArrange(mixed.target, mixed.ops, {
        ops: [{ do: "layout", cards: ["s3", "s1", "s2"], as: "row", in: "d" }],
      });
      const mixedLaid = placed(mixed.target.board);
      const noteOnly = yield* roomBoardAgentUndo(mixed.target, mixed.ops, { cards: ["a"] });
      expect(noteOnly).toEqual({ done: ["a"], refused: [] });
      expect(noteOf(mixed.target, "a")?.text).toBe("A");
      expect(placed(mixed.target.board)).toEqual(mixedLaid);
      expect(
        applyRoomBoardChange(
          mixed.target.board,
          scope,
          null,
          { type: "agent-turn.undo", turnId: "run:1", undone: true, cards: ["nope"] },
          AT,
        ),
      ).toEqual(Result.fail("This turn did not change any of these cards."));
    }),
  );

  it.effect("never brings back a page version that was undone, by the agent or a person", () =>
    Effect.gen(function* () {
      const written = (body: string): RoomBoardNote => ({
        id: "pg",
        text: "Plan",
        x: 0,
        y: 0,
        kind: "artifact",
        artifact: { body, turnId: "hand", updatedAt: AT, byHand: true },
      });
      const first = agentOn([...NOTES, written("<p>V0 by hand</p>")], EDGES, undefined, "run:t1");
      expect(
        yield* first.ops.apply({ type: "artifact.write", noteId: "pg", body: "<p>V1</p>" }),
      ).toBe(undefined);
      const second = agentOn(NOTES, EDGES, undefined, "run:t2");
      second.target.board = first.target.board;
      yield* second.ops.apply({ type: "artifact.write", noteId: "pg", body: "<p>V2</p>" });
      const afterBoth = second.target.board;
      const body = () => second.target.board.notes.find((note) => note.id === "pg")?.artifact?.body;
      const later = yield* roomBoardAgentUndo(second.target, second.ops, { turn: "run:t2" });
      expect(later).toEqual({ done: ["pg"], refused: [] });
      expect(body()).toBe("<p>V1</p>");
      // V0 is no longer kept, and V2 was just undone: nothing is undone, and that is said.
      const earlier = yield* roomBoardAgentUndo(second.target, second.ops, { turn: "run:t1" });
      expect(earlier).toEqual({
        done: [],
        refused: [{ card: "pg", reason: expect.stringContaining("no longer keeps this page") }],
      });
      expect(body()).toBe("<p>V1</p>");
      expect(second.target.board.agentTurns?.find((turn) => turn.id === "run:t1")?.undone).toBe(
        undefined,
      );
      // A person's Undo of the two turns in turn does the same.
      const undo = (board: RoomBoard, turnId: string) =>
        applyRoomBoardChange(
          board,
          scope,
          null,
          { type: "agent-turn.undo", turnId, undone: true },
          AT,
        );
      const one = undo(afterBoth, "run:t2");
      assert(Result.isSuccess(one));
      expect(undo(one.success, "run:t1")).toEqual(
        Result.fail(
          "The board no longer keeps the page as it was before, so the board was left as it is.",
        ),
      );
    }),
  );

  it.effect("frees an undone delete's kept slides, and says when the space frees up", () =>
    Effect.gen(function* () {
      const big = (id: string, x: number): RoomBoardNote => ({
        ...slideNote(id, x, id, sam),
        artifact: {
          body: page(id, `<style>/*${"x".repeat(95_000)}*/</style>`),
          turnId: "earlier",
          updatedAt: AT,
        },
      });
      const owners: RoomBoardNote = {
        ...slideNote("o1", 40, "Mine"),
        y: 6_120,
        artifact: {
          body: page("Mine", `<style>/*${"y".repeat(20_000)}*/</style>`),
          turnId: "earlier",
          updatedAt: AT,
        },
      };
      const notes: ReadonlyArray<RoomBoardNote> = [
        ...NOTES,
        {
          id: "d",
          text: "Sam's",
          x: 8_000,
          y: 0,
          section: true,
          size: { w: 3_000, h: 500 },
          guestId: sam,
        },
        big("s1", 8_040),
        big("s2", 8_544),
        big("s3", 9_048),
        big("s4", 9_552),
        { id: "e", text: "Mine", x: 0, y: 6_000, section: true, size: { w: 2_100, h: 500 } },
        owners,
        { ...slideNote("o2", 544, "Two"), y: 6_120 },
      ];
      const sams = { boxId: "box:sam", turnId: "run:sam", askedBy: sam };
      const asSam = (board: RoomBoard, change: RoomBoardChange) => {
        const after = roomBoardAfterChange({ board }, scope, sam, change, sams, AT);
        assert(Result.isSuccess(after), Result.isFailure(after) ? after.failure : "");
        return after.success;
      };
      let board: RoomBoard = { positions: {}, notes, edges: EDGES };
      for (const id of ["s1", "s2", "s3"])
        board = asSam(board, { type: "note.remove", noteId: id });
      expect(roomBoardAgentKeptLength(board)).toBeGreaterThan(285_000);
      const owner = agentOn(notes);
      owner.target.board = board;
      const full = yield* roomBoardAgentDeleteSlides(owner.target, owner.ops, {
        slides: [{ id: "o1", version: versionOf(owner.target, "o1") }],
      });
      expect(full.refused).toEqual([
        {
          card: "o1",
          reason: expect.stringContaining("Space frees up when one of those turns is undone"),
        },
      ]);
      // Sam's agent undoes its deletes: its slides are back, so the board keeps no copy of them.
      board = asSam(owner.target.board, {
        type: "agent-turn.undo",
        turnId: "run:sam",
        undone: true,
      });
      expect(roomBoardAgentKeptLength(board)).toBeLessThan(1_000);
      owner.target.board = board;
      const fits = yield* roomBoardAgentDeleteSlides(owner.target, owner.ops, {
        slides: [{ id: "o1", version: versionOf(owner.target, "o1") }],
      });
      expect(fits).toEqual({ done: ["o1"], refused: [] });
      // Sam's Redo would now pass what the board keeps: it is refused whole, and says why.
      const redo: RoomBoardChange = { type: "agent-turn.undo", turnId: "run:sam", undone: false };
      expect(
        roomBoardAfterChange({ board: owner.target.board }, scope, sam, redo, sams, AT),
      ).toEqual(Result.fail(expect.stringContaining("no space left to keep deleted slides")));
    }),
  );
});

/**
 * Pairs of cards on the board that cover each other: a card may only sit wholly inside a section,
 * and not one that grew over it where it stood on `before`. People's cards and the room thread's
 * card are not notes, and the tests' boards have none.
 */
function covering(board: RoomBoard, before?: RoomBoard): ReadonlyArray<string> {
  const cards = board.notes.filter((note) => note.pinnedTo === undefined);
  const rect = (note: RoomBoardNote) => ({ x: note.x, y: note.y, ...roomBoardNoteSize(note) });
  const meets = (a: RoomBoardNote, b: RoomBoardNote) => {
    const one = rect(a);
    const two = rect(b);
    return (
      one.x < two.x + two.w &&
      two.x < one.x + one.w &&
      one.y < two.y + two.h &&
      two.y < one.y + one.h
    );
  };
  const was = (note: RoomBoardNote) => before?.notes.find((old) => old.id === note.id);
  const inside = (card: RoomBoardNote, section: RoomBoardNote) => {
    const a = rect(card);
    const b = rect(section);
    const within = a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    const stood = was(card);
    const grown = was(section);
    const swallowed =
      stood !== undefined &&
      grown !== undefined &&
      stood.x === card.x &&
      stood.y === card.y &&
      !meets(stood, grown);
    return within && !swallowed;
  };
  const pairs: Array<string> = [];
  for (const [index, one] of cards.entries()) {
    for (const other of cards.slice(index + 1)) {
      if (!meets(one, other)) continue;
      if (one.section === true && other.section !== true && inside(other, one)) continue;
      if (other.section === true && one.section !== true && inside(one, other)) continue;
      pairs.push(`${one.id}/${other.id}`);
    }
  }
  return pairs;
}

describe("an agent never puts a card on another", () => {
  const box: RoomBoardNote = { id: "box:me", text: "Mine", x: 0, y: 0, kind: "thread" };
  const full: ReadonlyArray<RoomBoardNote> = [
    box,
    { id: "s", text: "Ideas", x: 1_000, y: 0, section: true },
    ...[0, 1, 2, 3].map((index) => ({
      id: `n${index}`,
      text: `N${index}`,
      x: 1_024 + (index % 2) * 216,
      y: 56 + Math.floor(index / 2) * 168,
    })),
  ];

  it.effect("grows a section only where no card is: a full one boxed in refuses the card", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn([
        ...full,
        { id: "below", text: "Below", x: 1_000, y: 440 },
        { id: "right", text: "Right", x: 1_660, y: 0 },
      ]);
      const board = target.board;
      const result = yield* roomBoardAgentAdd(target, ops, {
        cards: [{ text: "One more" }],
        section: "Ideas",
      });
      expect(covering(target.board, board)).toEqual([]);
      expect(result.refused.map((one) => one.reason)).toEqual([
        expect.stringContaining('Section "Ideas"'),
      ]);
    }),
  );

  it.effect("adds at a place it is told, past what is there, and says where each card landed", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn([box, { id: "there", text: "There", x: 3_000, y: 2_000 }]);
      const added = yield* roomBoardAgentAdd(
        target,
        ops,
        { cards: [{ text: "One" }, { text: "Two" }] },
        { x: 3_000, y: 2_000 },
      );
      expect(covering(target.board)).toEqual([]);
      expect(added.placed?.map((placed) => placed.id)).toEqual(added.done);
      for (const placed of added.placed ?? []) {
        expect(placed.y).toBe(2_000);
        expect(placed.x).toBeGreaterThan(3_000);
        expect(target.board.notes.find((note) => note.id === placed.id)).toMatchObject({
          x: placed.x,
          y: placed.y,
        });
      }
      const inSection = yield* roomBoardAgentAdd(
        target,
        ops,
        { cards: [{ text: "Three" }], section: "Risks" },
        { x: 6_000, y: 4_000 },
      );
      const section = inSection.sections?.[0];
      expect(inSection.placed).toContainEqual({ id: section?.id, x: 6_000, y: 4_000 });
      expect(covering(target.board)).toEqual([]);
    }),
  );

  it.effect("never grows or moves a locked section: it says so, and the person unlocks it", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn(
        full.map((note) => (note.id === "s" ? { ...note, locked: true as const } : note)),
      );
      const added = yield* roomBoardAgentAdd(target, ops, {
        cards: [{ text: "One more" }],
        section: "Ideas",
      });
      expect(added.refused.map((one) => one.reason)).toEqual([ROOM_SECTION_LOCKED]);
      const moved = yield* roomBoardAgentArrange(target, ops, {
        ops: [{ do: "move", card: "s", x: 0, y: 2_000 }],
      });
      expect(JSON.stringify(moved)).toContain(ROOM_SECTION_LOCKED);
      expect(target.board.notes.find((note) => note.id === "s")).toMatchObject({ x: 1_000, y: 0 });
    }),
  );

  it.effect("lays cards out past what is in the way, never on it", () =>
    Effect.gen(function* () {
      const { board, result } = yield* arrange(
        [{ do: "layout", cards: ["a", "c"], as: "row" }],
        [...NOTES, { id: "d", text: "D", x: 330, y: 100 }],
      );
      expect(result.refused).toEqual([]);
      expect(covering(board)).toEqual([]);
    }),
  );

  it.effect("refuses a move or a resize onto another card", () =>
    Effect.gen(function* () {
      const { board, result } = yield* arrange([
        { do: "move", card: "a", x: 1_350, y: 250 },
        { do: "move", card: "c", x: 450, y: 250 },
        { do: "resize", card: "a", w: 1_000, h: 1_000 },
      ]);
      expect(covering(board)).toEqual([]);
      expect(result.refused.map((one) => one.op)).toEqual([0, 1, 2]);
      expect(result.refused[0]?.reason).toContain('"P"');
    }),
  );

  it.effect("places a card beside another, never half on a section", () =>
    Effect.gen(function* () {
      const { board, result } = yield* arrange(
        [{ do: "place", card: "c", side: "right", of: "a" }],
        [
          ...NOTES,
          { id: "near", text: "Near", x: 500, y: 0, section: true, size: { w: 300, h: 300 } },
        ],
      );
      expect(result.refused).toEqual([]);
      expect(covering(board)).toEqual([]);
    }),
  );

  it.effect("never grows a deck's section over a card", () =>
    Effect.gen(function* () {
      const notes: ReadonlyArray<RoomBoardNote> = [
        ...DECK.filter((note) => note.id !== "sam1").map((note) =>
          note.id === "d" ? { ...note, size: { w: 1_592, h: 500 } } : note,
        ),
        { id: "under", text: "Under", x: 8_000, y: 520 },
        { id: "beside", text: "Beside", x: 9_620, y: 0 },
      ];
      const { result, target } = yield* slides(
        { deck: "Pitch", slides: [{ page: page("Four") }] },
        notes,
      );
      expect(covering(target.board, { positions: {}, notes })).toEqual([]);
      expect(result.refused.map((one) => one.reason)).toEqual([
        expect.stringContaining('Section "Pitch"'),
      ]);
    }),
  );
});

describe("an agent laying out the board a screen tall, left to right", () => {
  // Clear of the room thread's card, which the board draws at 80, 72.
  const box: RoomBoardNote = { id: "box:me", text: "Mine", x: 0, y: 600, kind: "thread" };
  const rectOf = (target: RoomBoardAgentTarget, id: string) => {
    const note = noteOf(target, id);
    assert(note !== undefined, id);
    return { x: note.x, y: note.y, ...roomBoardNoteSize(note) };
  };
  const span = (target: RoomBoardAgentTarget, ids: ReadonlyArray<string>) => {
    const rects = ids.map((id) => rectOf(target, id));
    const top = Math.min(...rects.map((rect) => rect.y));
    const left = Math.min(...rects.map((rect) => rect.x));
    return {
      left,
      top,
      w: Math.max(...rects.map((rect) => rect.x + rect.w)) - left,
      h: Math.max(...rects.map((rect) => rect.y + rect.h)) - top,
    };
  };
  const notes = (count: number, from = 1) =>
    Array.from({ length: count }, (_, index) => ({ text: `Idea ${from + index}` }));

  it.effect("covers no card on a crowded board, whatever it adds or lays out", () =>
    Effect.gen(function* () {
      // Cards scattered right of and below the box at odd places, a section and an artifact.
      const crowd: ReadonlyArray<RoomBoardNote> = [
        box,
        ...Array.from({ length: 18 }, (_, index) => ({
          id: `x${index}`,
          text: `X${index}`,
          x: 400 + (index % 6) * 260 + (index % 4) * 17,
          y: 600 + Math.floor(index / 6) * 190 + (index % 3) * 11,
        })),
        { id: "s", text: "Plan", x: 0, y: 1_300, section: true },
        { id: "doc", text: "Spec", x: 700, y: 1_300, kind: "artifact" },
      ];
      const { target, ops } = agentOn(crowd);
      const before = target.board;
      expect(covering(before)).toEqual([]);
      const added = yield* roomBoardAgentAdd(target, ops, { cards: notes(12) });
      const tasks = yield* roomBoardAgentAdd(target, ops, {
        cards: notes(6, 20).map((card) => ({ ...card, task: true })),
      });
      const pages = yield* roomBoardAgentAdd(target, ops, {
        cards: [
          { text: "App", page: "<h1>App</h1>", frame: "mobile" },
          { text: "Site", page: "<h1>Site</h1>", frame: "web" },
        ],
      });
      const planned = yield* roomBoardAgentAdd(target, ops, {
        cards: notes(9, 30),
        section: "Plan",
      });
      const risks = yield* roomBoardAgentAdd(target, ops, {
        cards: notes(5, 40),
        section: "Risks",
      });
      const arranged = yield* roomBoardAgentArrange(target, ops, {
        ops: [
          { do: "layout", cards: ["x0", "x1", "x2", "x3", "x4", "x5"], as: "grid" },
          { do: "tidy", section: "Plan" },
          { do: "place", card: "doc", side: "right", of: "x7" },
        ],
      });
      expect([added, tasks, pages, planned, risks].flatMap((result) => result.refused)).toEqual([]);
      expect(arranged.refused).toEqual([]);
      expect(covering(target.board, before)).toEqual([]);
    }),
  );

  it.effect("adds a group of twelve within one screen tall, and the next group to its right", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn([box]);
      const first = yield* roomBoardAgentAdd(target, ops, { cards: notes(12) });
      const group = span(target, first.done);
      expect(first.done).toHaveLength(12);
      expect(group.h).toBeLessThanOrEqual(ROOM_BOARD_SCREEN_HEIGHT);
      expect(group.w).toBeGreaterThan(group.h);
      // Beside the box, in line with its top.
      expect({ left: group.left, top: group.top }).toEqual({ left: 388, top: 600 });
      // Real sizes: tasks and notes of a group sit in rows as tall as their own cards.
      const twenty = yield* roomBoardAgentAdd(target, ops, {
        cards: notes(20, 20).map((card) => ({ ...card, task: true })),
      });
      const more = span(target, twenty.done);
      expect(more.h).toBeLessThanOrEqual(ROOM_BOARD_SCREEN_HEIGHT);
      expect(more.top).toBe(600);
      expect(more.left).toBeGreaterThan(group.left + group.w);
      expect(covering(target.board)).toEqual([]);
    }),
  );

  it.effect("fills a section wider to the right before it grows taller", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn([box]);
      const first = yield* roomBoardAgentAdd(target, ops, { cards: notes(4), section: "Ideas" });
      const [made] = first.sections ?? [];
      assert(made !== undefined);
      // Made wide enough for its first four in a row, and as tall as a new section.
      expect(rectOf(target, made.id)).toEqual({ x: 388, y: 600, w: 888, h: 420 });
      const more = yield* roomBoardAgentAdd(target, ops, { cards: notes(5, 5), section: "Ideas" });
      expect(more.refused).toEqual([]);
      // Four fill its second row; the fifth widens it rather than starting a third row.
      const section = rectOf(target, made.id);
      expect(section).toEqual({ x: 388, y: 600, w: 1_104, h: 420 });
      const cards = span(target, [...first.done, ...more.done]);
      expect(cards.top + cards.h).toBeLessThanOrEqual(section.y + section.h);
      expect(cards.left + cards.w).toBeLessThanOrEqual(section.x + section.w);
      expect(covering(target.board)).toEqual([]);
    }),
  );

  it.effect("starts a new section on a new screen row, under the board's parts", () =>
    Effect.gen(function* () {
      const { target, ops } = agentOn([
        box,
        { id: "s", text: "Goals", x: 400, y: 0, section: true },
        { id: "n", text: "Low", x: 1_200, y: 500 },
      ]);
      const result = yield* roomBoardAgentAdd(target, ops, { cards: notes(2), section: "Risks" });
      const [made] = result.sections ?? [];
      assert(made !== undefined);
      // In line with the section above, under the lowest card: the box, 460 tall.
      expect(rectOf(target, made.id)).toMatchObject({ x: 400, y: 1_108 });
      // A card added to the section above goes into it, not below.
      const goal = yield* roomBoardAgentAdd(target, ops, { cards: notes(1), section: "Goals" });
      expect(rectOf(target, goal.done[0] ?? "")).toMatchObject({ y: 56 });
      expect(covering(target.board)).toEqual([]);
    }),
  );

  it.effect("sizes an artifact for what its page is laid out for, and resizes it on request", () =>
    Effect.gen(function* () {
      const phone = `<html><head><meta name="viewport" content="width=390, initial-scale=1"></head><body>Hi</body></html>`;
      const desktop = `<html><head><meta content="width=1280" name="viewport"></head></html>`;
      expect(
        [phone, desktop, `<meta name="viewport" content="width=device-width">`, "# Doc"].map(
          roomArtifactFrameOf,
        ),
      ).toEqual(["mobile", "web", "adaptive", "adaptive"]);
      const { target, ops } = agentOn([box, { id: "n", text: "Note", x: 0, y: 1_200 }]);
      const result = yield* roomBoardAgentAdd(target, ops, {
        cards: [
          { text: "App", page: "<h1>App</h1>", frame: "mobile" },
          { text: "Site", page: "<h1>Site</h1>", frame: "web" },
          { text: "Doc", page: "# Doc" },
          { text: "Phone", page: phone },
        ],
      });
      expect(result.refused).toEqual([]);
      const sizes = result.done.map((id) => {
        const { w, h } = rectOf(target, id);
        return { w, h };
      });
      expect(sizes).toEqual([
        ROOM_ARTIFACT_FRAME_SIZES.mobile,
        ROOM_ARTIFACT_FRAME_SIZES.web,
        ROOM_ARTIFACT_FRAME_SIZES.adaptive,
        ROOM_ARTIFACT_FRAME_SIZES.mobile,
      ]);
      // A phone frame at least a phone's width of page inside its borders, and a web frame a
      // desktop's beside a scrollbar; none taller than a screen. All in one row.
      expect(ROOM_ARTIFACT_FRAME_SIZES.mobile.w - 2).toBeGreaterThanOrEqual(390);
      expect(ROOM_ARTIFACT_FRAME_SIZES.web.w - 2 - 17).toBeGreaterThanOrEqual(1_024);
      expect(span(target, result.done).h).toBeLessThanOrEqual(ROOM_BOARD_SCREEN_HEIGHT);

      const doc = result.done[2] ?? "";
      const update = yield* roomBoardAgentUpdate(target, ops, {
        changes: [
          { id: doc, frame: "web" },
          { id: "n", frame: "web" },
        ],
      });
      expect(update.refused).toEqual([{ card: "n", reason: expect.stringContaining("artifact") }]);
      expect(rectOf(target, doc)).toMatchObject(ROOM_ARTIFACT_FRAME_SIZES.web);
      // Wider than a new section: it grows to hold it, the page at its left.
      const site = yield* roomBoardAgentAdd(target, ops, {
        cards: [{ text: "Home", page: "<h1>Home</h1>", frame: "web" }],
        section: "Pages",
      });
      expect(site.refused).toEqual([]);
      const [pages] = site.sections ?? [];
      assert(pages !== undefined);
      expect(rectOf(target, site.done[0] ?? "").x).toBe(rectOf(target, pages.id).x + 24);
      // Made a phone in a section, then a web page: the section grows to keep it inside.
      const screens = yield* roomBoardAgentAdd(target, ops, {
        cards: [{ text: "Sign in", page: "<h1>Sign in</h1>", frame: "mobile" }],
        section: "Screens",
      });
      const signIn = screens.done[0] ?? "";
      const widened = yield* roomBoardAgentUpdate(target, ops, {
        changes: [{ id: signIn, frame: "web" }],
      });
      expect(widened.refused).toEqual([]);
      const card = rectOf(target, signIn);
      const around = rectOf(target, screens.sections?.[0]?.id ?? "");
      expect(card.w).toBe(ROOM_ARTIFACT_FRAME_SIZES.web.w);
      expect(card.x + card.w).toBeLessThanOrEqual(around.x + around.w);
      expect(card.y + card.h).toBeLessThanOrEqual(around.y + around.h);
      expect(covering(target.board)).toEqual([]);
    }),
  );

  it.effect("grows a new deck to the right, one row of slides", () =>
    Effect.gen(function* () {
      const { result, target } = yield* slides(
        {
          deck: "Launch",
          slides: [{ page: page("One") }, { page: page("Two") }, { page: page("Three") }],
        },
        DECK.filter((note) => note.id !== "sam1"),
      );
      expect(result.refused).toEqual([]);
      const rows = new Set(result.done.map((id) => noteOf(target, id)?.y));
      expect(rows.size).toBe(1);
      const [made] = result.sections ?? [];
      assert(made !== undefined);
      expect(noteOf(target, made.id)?.size?.h ?? 420).toBeLessThanOrEqual(ROOM_BOARD_SCREEN_HEIGHT);
      expect(covering(target.board)).toEqual([]);
    }),
  );
});
