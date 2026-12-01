import {
  GuestId,
  ROOM_ARTIFACT_MAX_LENGTH,
  ROOM_BOARD_MAX_ARTIFACTS,
  type RoomArtifactSlide,
  type RoomBoard,
  type RoomBoardNote,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_SLIDE_CARD_SIZE,
  boardDeckOf,
  boardSectionDeck,
  roomBoardWithSlides,
  roomReplySlides,
  roomTurnPostWithin,
} from "./roomSlides.ts";
import { roomAfterGuestTurn, guestTurnFromRequest } from "./guestRoom.ts";

const AT = "2026-12-01T00:00:00.000Z";
const page = (title: string, extra = "") =>
  `<!doctype html>\n<html><head><meta name="tinkjam" content="slide"><title>${title}</title></head><body><section><h1 data-tj-name="Title">${title}</h1>${extra}</section></body></html>`;

const slide = (id: string, x: number, y: number, guestId?: GuestId): RoomBoardNote => ({
  id,
  text: "",
  x,
  y,
  kind: "artifact",
  size: BOARD_SLIDE_CARD_SIZE,
  ...(guestId === undefined ? {} : { guestId }),
  artifact: { body: page(id), turnId: "old", updatedAt: AT },
});
const section = (id: string, x: number, y: number, w: number, h: number): RoomBoardNote => ({
  id,
  text: "Q3 launch",
  x,
  y,
  section: true,
  size: { w, h },
});
const boardOf = (...notes: ReadonlyArray<RoomBoardNote>): RoomBoard => ({ positions: {}, notes });
const fill = { turnId: "turn-1", updatedAt: AT };
const titles = (board: RoomBoard, ids: ReadonlyArray<string>) =>
  ids.map(
    (id) =>
      /<title>([^<]*)<\/title>/.exec(
        board.notes.find((n) => n.id === id)?.artifact?.body ?? "",
      )?.[1],
  );
const reply = (...slides: ReadonlyArray<RoomArtifactSlide>) => ({ slides });

// A deck of three in a section wide enough for three across.
const W = BOARD_SLIDE_CARD_SIZE.w;
const deckBoard = () =>
  boardOf(
    section("deck", 0, 0, 3 * W + 2 * 24 + 64, BOARD_SLIDE_CARD_SIZE.h * 3 + 200),
    slide("a", 32, 72),
    slide("b", 32 + W + 24, 72),
    slide("c", 32 + 2 * (W + 24), 72),
  );
const deckOrder = (board: RoomBoard) =>
  boardDeckOf(board, board.notes.find((n) => n.kind === "artifact")!.id).slides.map((n) => n.id);

describe("roomReplySlides", () => {
  it("takes each html block holding a slide page, in order, with the card its fence names", () => {
    const text = [
      "Here is the deck:",
      "```html slide=a",
      page("One"),
      "```",
      "Some words between.",
      "```html",
      "<!doctype html><html><body>not a slide</body></html>",
      "```",
      "~~~~ HTML slide='b'",
      page("Two"),
      "~~~~",
      "```html",
      page("Three"),
      "```",
    ].join("\n");
    expect(roomReplySlides(text)).toEqual({
      slides: [
        { id: "a", body: page("One") },
        { id: "b", body: page("Two") },
        { body: page("Three") },
      ],
      leftOut: 0,
    });
  });

  it("is a reply that is one slide page, and nothing for a page or markdown", () => {
    expect(roomReplySlides(`  ${page("Only")}\n`).slides).toEqual([{ body: page("Only") }]);
    expect(roomReplySlides("```html\n<!doctype html><html></html>\n```").slides).toEqual([]);
    expect(roomReplySlides("# Plan\n\n- one").slides).toEqual([]);
  });

  it("cuts a slide over the limit and says so, and counts slides past what a board holds", () => {
    const long = page("Long", "x".repeat(ROOM_ARTIFACT_MAX_LENGTH));
    const [cut] = roomReplySlides(`\`\`\`html\n${long}\n\`\`\``).slides;
    expect(cut?.body.length).toBe(ROOM_ARTIFACT_MAX_LENGTH);
    expect(cut?.truncated).toBe(true);
    const many = Array.from(
      { length: ROOM_BOARD_MAX_ARTIFACTS + 2 },
      (_, index) => `\`\`\`html\n${page(`S${index}`)}\n\`\`\``,
    ).join("\n");
    const read = roomReplySlides(many);
    expect(read.slides).toHaveLength(ROOM_BOARD_MAX_ARTIFACTS);
    expect(read.leftOut).toBe(2);
  });
});

describe("roomTurnPostWithin", () => {
  it("drops slides from the end until the post fits, counting them as left out", () => {
    const big = page("Big", "y".repeat(15_000));
    const slides = Array.from({ length: 20 }, () => ({ body: big }));
    const post = roomTurnPostWithin({ id: "t", artifact: { noteId: "n", body: big, slides } });
    const kept = post.artifact?.slides?.length ?? 0;
    expect(kept).toBeLessThan(20);
    expect(post.artifact?.slidesLeftOut).toBe(20 - kept);
    expect(new TextEncoder().encode(JSON.stringify(post)).length).toBeLessThanOrEqual(240 * 1024);
    const small = { id: "t", artifact: { noteId: "n", body: "b", slides: [{ body: page("A") }] } };
    expect(roomTurnPostWithin(small)).toBe(small);
  });
});

describe("roomBoardWithSlides", () => {
  it("fills the slide asked about and puts the others after it in its deck", () => {
    const board = roomBoardWithSlides(
      deckBoard(),
      "a",
      reply({ body: page("A2") }, { body: page("New") }),
      fill,
    );
    const order = deckOrder(board);
    expect(order).toHaveLength(4);
    expect(titles(board, order)).toEqual(["A2", "New", "b", "c"]);
    expect(board.notes.find((n) => n.id === "a")?.artifact?.previous?.body).toBe(page("a"));
  });

  it("puts a slide the reply has before the asked one before it", () => {
    const board = roomBoardWithSlides(
      deckBoard(),
      "b",
      reply({ body: page("Before") }, { id: "b", body: page("B2") }),
      fill,
    );
    expect(titles(board, deckOrder(board))).toEqual(["a", "Before", "B2", "c"]);
  });

  it("rewrites a deck by the ids the reply names, adding and removing slides", () => {
    const board = roomBoardWithSlides(
      deckBoard(),
      "deck",
      reply({ id: "c", body: page("C2") }, { body: page("New") }, { id: "a", body: page("A2") }),
      fill,
    );
    expect(board.notes.some((n) => n.id === "b")).toBe(false);
    const order = boardSectionDeck(board, "deck")!.slides.map((n) => n.id);
    expect(order).toHaveLength(3);
    // Kept slides stay where they are; the new one follows the slide before it in the reply.
    expect(titles(board, order)).toEqual(["A2", "C2", "New"]);
  });

  it("matches a deck by place when the reply names no slide", () => {
    const board = roomBoardWithSlides(
      deckBoard(),
      "deck",
      reply({ body: page("One") }, { body: page("Two") }),
      fill,
    );
    expect(titles(board, ["a", "b"])).toEqual(["One", "Two"]);
    expect(board.notes.some((n) => n.id === "c")).toBe(false);
  });

  it("removes nothing when the reply was cut short, nor a slide this person may not remove", () => {
    const cut = roomBoardWithSlides(
      deckBoard(),
      "deck",
      { slides: [{ id: "a", body: page("A2") }], slidesLeftOut: 2 },
      fill,
    );
    expect(cut.notes.filter((n) => n.kind === "artifact")).toHaveLength(3);
    expect(cut.notes.find((n) => n.id === "a")?.artifact?.slidesLeftOut).toBe(2);
    const guest = GuestId.make("guest-1");
    const theirs = roomBoardWithSlides(
      boardOf(...deckBoard().notes, slide("mine", 32, 400, guest)),
      "deck",
      reply({ id: "a", body: page("A2") }),
      { ...fill, guestId: guest },
    );
    expect(theirs.notes.map((n) => n.id)).toEqual(["deck", "a", "b", "c"]);
  });

  it("turns a loose artifact into a slide with a section around its new deck", () => {
    const artifact: RoomBoardNote = { id: "doc", text: "Launch", x: 400, y: 300, kind: "artifact" };
    const board = roomBoardWithSlides(
      boardOf(artifact),
      "doc",
      reply({ body: page("One") }, { body: page("Two") }, { body: page("Three") }),
      fill,
    );
    const made = board.notes.find((n) => n.section === true);
    expect(made?.text).toBe("Launch");
    const order = boardSectionDeck(board, made!.id)!.slides.map((n) => n.id);
    expect(titles(board, order)).toEqual(["One", "Two", "Three"]);
    expect(board.notes.find((n) => n.id === "doc")?.size).toEqual(BOARD_SLIDE_CARD_SIZE);
  });

  it("counts slides past the board's pages on the first slide written", () => {
    const full = boardOf(
      slide("a", 0, 0),
      ...Array.from({ length: ROOM_BOARD_MAX_ARTIFACTS - 2 }, (_, index) =>
        slide(`other-${index}`, 5000 + index * 600, 5000),
      ),
    );
    const board = roomBoardWithSlides(
      full,
      "a",
      reply({ body: page("A2") }, { body: page("Fits") }, { body: page("No room") }),
      fill,
    );
    expect(board.notes.filter((n) => n.kind === "artifact")).toHaveLength(ROOM_BOARD_MAX_ARTIFACTS);
    expect(board.notes.find((n) => n.id === "a")?.artifact?.slidesLeftOut).toBe(1);
  });

  it("changes nothing for the same turn again", () => {
    const once = roomBoardWithSlides(
      deckBoard(),
      "a",
      reply({ body: page("A2") }, { body: page("New") }),
      fill,
    );
    expect(roomBoardWithSlides(once, "a", reply({ body: page("A3") }), fill)).toBe(once);
  });
});

describe("a guest's posted slides", () => {
  it("are taken again as slide pages and fill the deck on the guest's own turn", () => {
    const guest = GuestId.make("guest-1");
    const room = { guests: [], board: deckBoard() };
    const request = guestTurnFromRequest(room, guest, {
      id: "turn-1",
      prompt: "Shorter",
      reply: "done",
      artifact: {
        noteId: "deck",
        body: page("A2"),
        slides: [
          { id: "a", body: page("A2") },
          { body: "<!doctype html><html><body>not a slide</body></html>" },
        ],
      },
    });
    expect(request?.artifact?.slides).toEqual([{ id: "a", body: page("A2") }]);
    const after = roomAfterGuestTurn(room, guest, request!, AT);
    // The guest added none of the deck's slides, so the ones the reply left out stay.
    expect(titles(after.board!, ["a", "b", "c"])).toEqual(["A2", "b", "c"]);
  });
});
