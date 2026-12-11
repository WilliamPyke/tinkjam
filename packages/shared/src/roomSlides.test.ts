import {
  GuestId,
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_NOTES,
  ROOM_BOARD_MAX_SLIDES,
  ROOM_DECK_ASK_MAX_LENGTH,
  ROOM_SLIDE_MAX_LENGTH,
  ROOM_TURN_POST_MAX_BYTES,
  type RoomArtifactSlide,
  type RoomBoard,
  type RoomBoardNote,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_SLIDE_CARD_SIZE,
  boardDeckOf,
  boardSectionDeck,
  roomArtifactNamer,
  roomArtifactRead,
  roomBoardWithSlides,
  roomDeckAsk,
  roomReplySlides,
  roomReplySlidesPosted,
  roomSlidePageHash,
  roomSlideStamps,
  roomTurnPostWithin,
} from "./roomSlides.ts";
import { roomBoardUsage } from "./roomBoard.ts";
import { slideFurnitureOf, slideWithFurniture } from "./roomSlideFurniture.ts";
import {
  roomAfterGuestTurn,
  guestTurnFromRequest,
  roomBoardWithArtifactFilled,
} from "./guestRoom.ts";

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

describe("roomArtifactNamer", () => {
  const written = (id: string, text: string, viewOf?: string): RoomBoardNote => ({
    id,
    text,
    x: 0,
    y: 900,
    kind: "artifact",
    ...(viewOf === undefined
      ? { artifact: { body: "Words", turnId: "old", updatedAt: AT } }
      : { viewOf }),
  });
  // A deck of three, the middle one titled by hand; a slide outside every section; a view of it.
  const board = boardOf(
    ...deckBoard().notes.map((note) => (note.id === "b" ? { ...note, text: " Pricing " } : note)),
    slide("loose", 4_000, 0),
    { ...written("view", "", "loose"), x: 4_000 + W + 24, y: 0, size: BOARD_SLIDE_CARD_SIZE },
    written("brief", "Brief"),
    written("blank", "  "),
    written("briefView", "", "brief"),
    { ...slide("pinned", 0, 2_000), pinnedTo: "brief" },
  );
  const name = roomArtifactNamer(board);
  const byId = (id: string) => board.notes.find((note) => note.id === id)!;

  it.each<[string, string, string]>([
    ["a slide nobody titled by its place in its deck", "a", "Slide 1"],
    ["a slide someone titled by that title", "b", "Pricing"],
    ["a later slide by its place, whatever the ones before are called", "c", "Slide 3"],
    ["a slide outside every section among the others outside", "loose", "Slide 1"],
    ["a live view of a slide, a slide itself where it sits", "view", "Slide 2"],
    ["a titled artifact by its title", "brief", "Brief"],
    ["an artifact nobody titled as untitled", "blank", "Untitled artifact"],
    ["a live view with no title after what it shows", "briefView", "Brief"],
    ["a slide in no deck as a slide", "pinned", "Slide"],
  ])("names %s", (_what, id, said) => {
    expect(name(byId(id))).toBe(said);
  });

  it("says the caller's own words for an untitled artifact that is no slide, never for a slide", () => {
    expect(name(byId("blank"), "an artifact")).toBe("an artifact");
    expect(name(byId("a"), "an artifact")).toBe("Slide 1");
  });
});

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
      "```html after=b",
      page("Three"),
      "```",
      "```html slide=c remove",
      "```",
    ].join("\n");
    expect(roomReplySlides(text)).toEqual({
      slides: [
        { id: "a", body: page("One") },
        { id: "b", body: page("Two") },
        { body: page("Three"), after: "b" },
      ],
      leftOut: 0,
      removed: ["c"],
    });
    // A reply that only removes is not taken as a page of its own.
    expect(roomReplySlides("```html slide=a remove\n```")).toEqual({
      slides: [],
      leftOut: 0,
      removed: ["a"],
    });
  });

  it("is a reply that is one slide page, and nothing for a page or markdown", () => {
    expect(roomReplySlides(`  ${page("Only")}\n`).slides).toEqual([{ body: page("Only") }]);
    expect(roomReplySlides("```html\n<!doctype html><html></html>\n```").slides).toEqual([]);
    expect(roomReplySlides("# Plan\n\n- one").slides).toEqual([]);
  });

  it("cuts a slide over the limit and says so, and counts slides past what a board holds", () => {
    const long = page("Long", "x".repeat(ROOM_SLIDE_MAX_LENGTH));
    const [cut] = roomReplySlides(`\`\`\`html\n${long}\n\`\`\``).slides;
    expect(cut?.body.length).toBe(ROOM_SLIDE_MAX_LENGTH);
    expect(cut?.truncated).toBe(true);
    const many = Array.from(
      { length: ROOM_BOARD_MAX_SLIDES + 2 },
      (_, index) => `\`\`\`html\n${page(`S${index}`)}\n\`\`\``,
    ).join("\n");
    const read = roomReplySlides(many);
    expect(read.slides).toHaveLength(ROOM_BOARD_MAX_SLIDES);
    expect(read.leftOut).toBe(2);
  });
});

describe("roomTurnPostWithin", () => {
  it("drops slides from the end until the post fits, counting them as left out", () => {
    const big = page("Big", "y".repeat(90_000));
    const slides = Array.from({ length: 20 }, () => ({ body: big }));
    const artifact: {
      noteId: string;
      body: string;
      slides: Array<RoomArtifactSlide>;
      slidesLeftOut?: number;
    } = { noteId: "n", body: big, slides };
    const post = roomTurnPostWithin({ id: "t", artifact });
    const kept = post.artifact?.slides?.length ?? 0;
    expect(kept).toBeLessThan(20);
    expect(post.artifact?.slidesLeftOut).toBe(20 - kept);
    expect(kept).toBeGreaterThan(1);
    expect(new TextEncoder().encode(JSON.stringify(post)).length).toBeLessThan(
      ROOM_TURN_POST_MAX_BYTES,
    );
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
      {
        ...reply(
          { id: "c", body: page("C2") },
          { body: page("New") },
          { id: "a", body: page("A2") },
        ),
        slidesShown: ["a", "b", "c"],
      },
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
      { ...reply({ body: page("One") }, { body: page("Two") }), slidesShown: ["a", "b", "c"] },
      fill,
    );
    expect(titles(board, ["a", "b"])).toEqual(["One", "Two"]);
    expect(board.notes.some((n) => n.id === "c")).toBe(false);
  });

  it("leaves the slides the agent was not shown, and keeps deleted a shown slide deleted since", () => {
    // Asked about a, b and c; since then b was deleted and d added.
    const since = boardOf(
      ...deckBoard().notes.filter((n) => n.id !== "b"),
      slide("d", 32, 72 + BOARD_SLIDE_CARD_SIZE.h + 24),
    );
    const board = roomBoardWithSlides(
      since,
      "deck",
      {
        ...reply({ id: "a", body: page("A2") }, { id: "b", body: page("B2") }),
        slidesShown: ["a", "b", "c"],
      },
      fill,
    );
    expect(
      titles(
        board,
        boardSectionDeck(board, "deck")!.slides.map((n) => n.id),
      ),
    ).toEqual(["A2", "d"]);
    expect(board.notes.find((n) => n.id === "d")?.artifact).toEqual(slide("d", 0, 0).artifact);
    // By place: the reply's second slide was b, so it stays deleted and d is not written over.
    const byPlace = roomBoardWithSlides(
      since,
      "deck",
      {
        ...reply({ body: page("One") }, { body: page("Two") }, { body: page("Three") }),
        slidesShown: ["a", "b", "c"],
      },
      fill,
    );
    expect(
      titles(
        byPlace,
        boardSectionDeck(byPlace, "deck")!.slides.map((n) => n.id),
      ),
    ).toEqual(["One", "Three", "d"]);
    // Without the slides it was shown, a reply removes none.
    const unknown = roomBoardWithSlides(since, "deck", reply({ id: "a", body: page("A2") }), fill);
    expect(boardSectionDeck(unknown, "deck")!.slides.map((n) => n.id)).toEqual(["a", "c", "d"]);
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
      { ...reply({ id: "a", body: page("A2") }), slidesShown: ["a", "b", "c", "mine"] },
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

  it("adds slides as slides, apart from the board's cards and pages, up to the slides it holds", () => {
    const filler = (index: number): RoomBoardNote => ({
      id: `card-${index}`,
      text: "",
      x: 9000,
      y: index * 300,
      ...(index < ROOM_BOARD_MAX_ARTIFACTS ? { kind: "artifact" as const } : {}),
    });
    const crowded = boardOf(
      ...deckBoard().notes,
      ...Array.from({ length: ROOM_BOARD_MAX_NOTES - 1 }, (_, index) => filler(index)),
    );
    const added = roomBoardWithSlides(
      crowded,
      "a",
      reply({ body: page("A2") }, { body: page("New") }),
      fill,
    );
    expect(deckOrder(added)).toHaveLength(4);
    expect(added.notes.at(-1)).toMatchObject({ kind: "artifact", slide: true });

    const full = boardOf(
      slide("a", 0, 0),
      ...Array.from({ length: ROOM_BOARD_MAX_SLIDES - 2 }, (_, index) =>
        slide(`other-${index}`, 5000 + index * 600, 5000),
      ),
    );
    const board = roomBoardWithSlides(
      full,
      "a",
      reply({ body: page("A2") }, { body: page("Fits") }, { body: page("No room") }),
      fill,
    );
    expect(roomBoardUsage(board).slides).toBe(ROOM_BOARD_MAX_SLIDES);
    expect(board.notes.find((n) => n.id === "a")?.artifact?.slidesLeftOut).toBe(1);
  });

  it("keeps what the board's pages and slides show within its total", () => {
    const filler = page("Filler", "z".repeat(90_000));
    const heavy = Array.from(
      { length: Math.floor(ROOM_BOARD_MAX_ARTIFACT_TOTAL / filler.length) - 1 },
      (_, index): RoomBoardNote => ({
        ...slide(`heavy-${index}`, 9000 + index * 600, 9000),
        artifact: { body: filler, turnId: "old", updatedAt: AT },
      }),
    );
    const near = boardOf(...deckBoard().notes, ...heavy);
    const left = ROOM_BOARD_MAX_ARTIFACT_TOTAL - roomBoardUsage(near).shown;
    // A new slide goes whole or not at all; the one asked about is cut to the room left.
    const big = page("A2", "w".repeat(left + 10_000));
    const board = roomBoardWithSlides(near, "a", reply({ body: big }, { body: page("New") }), fill);
    expect(roomBoardUsage(board).shown).toBeLessThanOrEqual(ROOM_BOARD_MAX_ARTIFACT_TOTAL);
    expect(board.notes.find((n) => n.id === "a")?.artifact).toMatchObject({
      truncated: true,
      slidesLeftOut: 1,
    });
    expect(deckOrder(board)).toHaveLength(3);
  });

  it("shows a deck's pages that fit and every slide as a line, or the slides the ask is about", () => {
    const whole = roomDeckAsk(deckBoard(), "deck");
    expect(whole?.slides.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(whole?.outline).toEqual([]);
    const long = (id: string) =>
      page(
        id,
        `<p data-tj-prompt="Subtitle">Subtitle</p><p data-tj-prompt="Label">Typed</p>${"l".repeat(ROOM_DECK_ASK_MAX_LENGTH / 2)}`,
      );
    const longDeck: RoomBoard = {
      ...deckBoard(),
      notes: deckBoard().notes.map((n) =>
        n.kind === "artifact"
          ? { ...n, artifact: { body: long(n.id), turnId: "old", updatedAt: AT } }
          : n,
      ),
    };
    const asked = roomDeckAsk(longDeck, "deck");
    expect(asked?.slides.map((s) => s.id)).toEqual(["a"]);
    expect(asked?.outline.map((line) => [line.id, line.name])).toEqual([
      ["a", "a"],
      ["b", "b"],
      ["c", "c"],
    ]);
    // A placeholder nobody filled in is not the slide's words.
    expect(asked?.outline[1]?.words.startsWith("b Typed l")).toBe(true);
    expect(asked?.outline[1]?.words.length).toBe(160);
    // The slides the ask is about, as many as fit; unknown ids are no focus at all.
    expect(roomDeckAsk(longDeck, "deck", ["c", "b"])?.slides.map((s) => s.id)).toEqual(["b"]);
    expect(roomDeckAsk(deckBoard(), "deck", ["c"])?.slides.map((s) => s.id)).toEqual(["c"]);
    expect(roomDeckAsk(deckBoard(), "deck", ["c"])?.outline).toHaveLength(3);
    expect(roomDeckAsk(deckBoard(), "deck", ["gone"])?.outline).toEqual([]);
    const read = roomArtifactRead(deckBoard(), "deck", ["b"]);
    expect(read?.deck?.map((s) => s.id)).toEqual(["b"]);
    expect(read?.slidesRestored?.map((stamp) => stamp.id)).toEqual(["b"]);
    expect(read?.outline).toHaveLength(3);
    // A reply that does not say which slides it was shown removes none.
    const board = roomBoardWithSlides(longDeck, "deck", reply({ id: "a", body: page("A2") }), fill);
    expect(titles(board, ["a"])).toEqual(["A2"]);
    expect(board.notes.filter((n) => n.kind === "artifact")).toHaveLength(3);
  });

  it("changes part of a deck: only the slides a reply of changes names, new ones where it says", () => {
    // Asked about b and c of a, b, c and d; the reply rewrites c, removes b, adds two.
    const board4 = boardOf(...deckBoard().notes, slide("d", 32, 72 + BOARD_SLIDE_CARD_SIZE.h + 24));
    const text = [
      "```html slide=c",
      page("C2"),
      "```",
      "```html slide=b remove",
      "```",
      "```html after=a",
      page("New after a"),
      "```",
      "```html after=start",
      page("First"),
      "```",
      // It was not shown a's page, so it may not rewrite a.
      "```html slide=a",
      page("A2"),
      "```",
    ].join("\n");
    const posted = roomReplySlidesPosted(text, {
      shown: ["b", "c"],
      restored: roomSlideStamps(board4, ["b", "c"]),
      changes: true,
    });
    expect(posted.slidesShown).toEqual(["c", "b"]);
    expect(posted.slidesPartial).toBe(true);
    expect(posted.slidesRestored?.map((stamp) => stamp.id)).toEqual(["b", "c"]);
    const board = roomBoardWithSlides(
      board4,
      "deck",
      { slides: posted.slides ?? [], ...posted },
      fill,
    );
    const order = boardSectionDeck(board, "deck")!.slides.map((n) => n.id);
    expect(titles(board, order)).toEqual(["First", "a", "New after a", "C2", "d"]);
    // A board that predates the partial form reads it as a reply shown only c and b.
    const { slidesPartial: _, ...older } = posted;
    const oldBoard = roomBoardWithSlides(
      board4,
      "deck",
      { slides: older.slides ?? [], ...older },
      fill,
    );
    const oldOrder = boardSectionDeck(oldBoard, "deck")!.slides.map((n) => n.id);
    expect(
      titles(
        oldBoard,
        oldOrder.filter((id) => ["a", "c", "d"].includes(id)),
      ),
    ).toEqual(["a", "C2", "d"]);
    // Only removing still removes; one that changes nothing writes nothing.
    const removing = roomReplySlidesPosted("```html slide=c remove\n```", {
      shown: ["b", "c"],
      changes: true,
    });
    const removed = roomBoardWithSlides(board4, "deck", { slides: [], ...removing }, fill);
    expect(boardSectionDeck(removed, "deck")!.slides.map((n) => n.id)).toEqual(["a", "b", "d"]);
    expect(roomReplySlidesPosted("Nothing to change.", { shown: ["b"], changes: true })).toEqual(
      {},
    );
    // An ask from before the partial form keeps today's meaning: what is left out goes.
    expect(
      roomReplySlidesPosted(`\`\`\`html slide=c\n${page("C2")}\n\`\`\``, { shown: ["b", "c"] }),
    ).toMatchObject({ slidesShown: ["b", "c"] });
  });

  it("gives new and rewritten slides the deck's footer, logo and numbers, unless they carry their own", () => {
    const furniture = { numbers: true, footer: "Acme · Q3", logo: "https://example.com/logo.png" };
    const themed = (title: string) =>
      page(title).replace("</title>", '</title><style data-tj-theme="clean">:root{}</style>');
    const first = slideWithFurniture(themed("a"), furniture) as string;
    const furnished: RoomBoard = {
      ...deckBoard(),
      notes: deckBoard().notes.map((n) =>
        n.id === "a" ? { ...n, artifact: { body: first, turnId: "old", updatedAt: AT } } : n,
      ),
    };
    const own = slideWithFurniture(themed("C2"), { ...furniture, footer: "Mine" }) as string;
    const board = roomBoardWithSlides(
      furnished,
      "deck",
      {
        ...reply(
          { id: "a", body: themed("A2") },
          { id: "b", body: page("B2") },
          { body: themed("New") },
          { id: "c", body: own },
        ),
        slidesShown: ["a", "b", "c"],
      },
      fill,
    );
    const shown = boardSectionDeck(board, "deck")!.slides.map((n) => n.artifact?.body ?? "");
    expect(shown.map((body) => slideFurnitureOf(body))).toEqual([
      furniture,
      furniture,
      furniture,
      { ...furniture, footer: "Mine" },
    ]);
    // Asked about one slide: the slides after it get the deck's too.
    const one = roomBoardWithSlides(
      furnished,
      "b",
      reply({ body: page("B3") }, { body: page("After") }),
      fill,
    );
    expect(
      boardDeckOf(one, "b").slides.map((n) => slideFurnitureOf(n.artifact?.body ?? "")),
    ).toEqual([furniture, furniture, furniture, slideFurnitureOf(page("c"))]);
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
        slidesShown: ["a", "b", "c"],
      },
    });
    expect(request?.artifact?.slides).toEqual([{ id: "a", body: page("A2") }]);
    expect(request?.artifact?.slidesShown).toEqual(["a", "b", "c"]);
    const after = roomAfterGuestTurn(room, guest, request!, AT);
    // The guest added none of the deck's slides, so the ones the reply left out stay.
    expect(titles(after.board!, ["a", "b", "c"])).toEqual(["A2", "b", "c"]);
  });
});

describe("a reply after a restore", () => {
  // Restore number 2 put slides `ids` of the deck back after the agent was shown them at 1.
  const restoredAt = (board: RoomBoard, ids: ReadonlyArray<string>, n = 2): RoomBoard => ({
    ...board,
    notes: board.notes.map((n2) => (ids.includes(n2.id) ? { ...n2, restored: { n } } : n2)),
  });
  const shownAt1 = [
    { id: "a", n: 1 },
    { id: "b", n: 1 },
    { id: "c", n: 1 },
  ];
  const asked = restoredAt(deckBoard(), ["a", "b", "c"], 1);
  const deckReply = {
    ...reply({ id: "a", body: page("A2") }, { id: "b", body: page("B2") }),
    slidesShown: ["a", "b", "c"],
  };

  it("applies when nothing was restored since, and for an older helper with no stamps", () => {
    const applied = roomBoardWithSlides(
      asked,
      "deck",
      { ...deckReply, slidesRestored: shownAt1 },
      fill,
    );
    expect(titles(applied, ["a", "b"])).toEqual(["A2", "B2"]);
    const older = roomBoardWithSlides(restoredAt(asked, ["a"]), "deck", deckReply, fill);
    expect(titles(older, ["a", "b"])).toEqual(["A2", "B2"]);
  });

  it("sets a deck's reply aside whole when any slide it showed was restored since", () => {
    const restored = restoredAt(asked, ["b"]);
    const board = roomBoardWithSlides(
      restored,
      "deck",
      { ...deckReply, slidesRestored: shownAt1 },
      { ...fill, askedBy: GuestId.make("guest-2") },
    );
    expect(titles(board, ["a", "b", "c"])).toEqual(["a", "b", "c"]);
    expect(board.notes.some((n) => n.id === "c")).toBe(true);
    expect(board.notes.find((n) => n.id === "b")?.replySetAside).toEqual({
      turnId: "turn-1",
      askedBy: "guest-2",
      at: AT,
    });
    expect(board.notes.filter((n) => n.replySetAside !== undefined).map((n) => n.id)).toEqual([
      "b",
    ]);
    // The same turn again changes nothing.
    expect(
      roomBoardWithSlides(board, "deck", { ...deckReply, slidesRestored: shownAt1 }, fill),
    ).toBe(board);
  });

  it("judges a slide's ask by that slide alone", () => {
    const others = restoredAt(asked, ["a", "c"]);
    const one = { ...reply({ body: page("B2") }), slidesRestored: [{ id: "b", n: 1 }] };
    expect(titles(roomBoardWithSlides(others, "b", one, fill), ["b"])).toEqual(["B2"]);
    const itself = roomBoardWithSlides(restoredAt(asked, ["b"]), "b", one, fill);
    expect(titles(itself, ["b"])).toEqual(["b"]);
    expect(itself.notes.find((n) => n.id === "b")?.replySetAside?.turnId).toBe("turn-1");
  });

  it("sets aside a single artifact's fill made before its restore", () => {
    const content = { body: page("B2"), turnId: "turn-1", updatedAt: AT };
    const before = [{ id: "b", n: 1 }];
    const kept = roomBoardWithArtifactFilled(restoredAt(asked, ["b"]), "b", content, before);
    expect(titles(kept, ["b"])).toEqual(["b"]);
    expect(kept.notes.find((n) => n.id === "b")?.replySetAside?.turnId).toBe("turn-1");
    expect(titles(roomBoardWithArtifactFilled(asked, "b", content, before), ["b"])).toEqual(["B2"]);
    expect(
      titles(roomBoardWithArtifactFilled(restoredAt(asked, ["b"]), "b", content), ["b"]),
    ).toEqual(["B2"]);
  });

  it("sets a reply aside when a slide it was shown changed since, and only one it touches", () => {
    const shown = roomSlideStamps(deckBoard(), ["a", "b", "c"]);
    // Someone edited b after the ask.
    const edited: RoomBoard = {
      ...deckBoard(),
      notes: deckBoard().notes.map((n) =>
        n.id === "b"
          ? { ...n, artifact: { body: page("b edited"), turnId: "t", updatedAt: AT } }
          : n,
      ),
    };
    const content = { body: page("B2"), turnId: "turn-1", updatedAt: AT };
    const one = roomBoardWithArtifactFilled(edited, "b", content, shown.slice(1, 2));
    expect(titles(one, ["b"])).toEqual(["b edited"]);
    expect(one.notes.find((n) => n.id === "b")?.replySetAside).toEqual({
      turnId: "turn-1",
      at: AT,
    });
    expect(
      titles(roomBoardWithArtifactFilled(edited, "a", content, shown.slice(0, 1)), ["a"]),
    ).toEqual(["B2"]);
    // A reply of changes is judged by the slides it rewrites or removes.
    const changes = (text: string) => {
      const posted = roomReplySlidesPosted(text, {
        shown: ["a", "b", "c"],
        restored: shown,
        changes: true,
      });
      return roomBoardWithSlides(edited, "deck", { slides: posted.slides ?? [], ...posted }, fill);
    };
    expect(
      titles(changes(["```html slide=c", page("C2"), "```"].join("\n")), ["a", "b", "c"]),
    ).toEqual(["a", "b edited", "C2"]);
    const touching = changes("```html slide=b remove\n```");
    expect(touching.notes.some((n) => n.id === "b")).toBe(true);
    expect(touching.notes.find((n) => n.id === "b")?.replySetAside?.turnId).toBe("turn-1");
  });

  it("reads each slide's stamp with the deck, and keeps them through a guest's post", () => {
    expect(roomArtifactRead(asked, "deck")?.slidesRestored).toEqual(
      shownAt1.map((stamp) => ({ ...stamp, h: roomSlidePageHash(page(stamp.id)) })),
    );
    expect(roomArtifactRead(deckBoard(), "a")?.slidesRestored).toEqual([
      { id: "a", n: 0, h: roomSlidePageHash(page("a")) },
    ]);
    const guest = GuestId.make("guest-1");
    const room = { guests: [], board: restoredAt(asked, ["a", "b", "c"]) };
    const request = guestTurnFromRequest(room, guest, {
      id: "turn-1",
      prompt: "Shorter",
      reply: "done",
      artifact: { noteId: "deck", body: page("A2"), ...deckReply, slidesRestored: shownAt1 },
    });
    expect(request?.artifact?.slidesRestored).toEqual(shownAt1);
    const after = roomAfterGuestTurn(room, guest, request!, AT);
    expect(titles(after.board!, ["a", "b"])).toEqual(["a", "b"]);
    expect(after.board!.notes.find((n) => n.id === "a")?.replySetAside?.guestId).toBe(guest);
  });
});
