import { GuestId, ROOM_BOARD_NOTE_MAX_LENGTH, type RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_CLIP_MAX_LENGTH,
  type BoardCopy,
  type BoardRoomLeft,
  boardClipOf,
  boardClipRead,
  boardClipWrite,
  boardCopyOfSelection,
  boardPastePlan,
  boardPasteSaid,
  boardPastedImage,
  rememberBoardCopy,
} from "./boardClipboard";
import { boardBounds, boardPointedSpot } from "./roomBoard.logic";

const maya = GuestId.make("maya");
const sam = GuestId.make("sam");
const slide = (words: string) =>
  `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${words}</title></head><body><section>${words}</section></body></html>`;
const ROOM: BoardRoomLeft = {
  maxCards: 100,
  cards: 50,
  pages: 24,
  slides: 200,
  characters: 1_000_000,
  lines: 100,
};

const notes: ReadonlyArray<RoomBoardNote> = [
  { id: "s", text: "Plan", x: 0, y: 0, section: true, size: { w: 800, h: 600 }, guestId: maya },
  { id: "a", text: "First", x: 40, y: 80, guestId: maya, color: "pink", mentions: [] },
  {
    id: "t",
    text: "Ship",
    x: 300,
    y: 80,
    kind: "task",
    done: true,
    assignee: { guestId: sam },
    editedAt: "2026-12-01T00:00:00.000Z",
  },
  { id: "b", text: "Box", x: 40, y: 300, kind: "thread" },
  { id: "c", text: "Why?", x: 300, y: 300, kind: "comment" },
  { id: "p", text: "", x: 1000, y: 0, kind: "artifact", slide: true },
  { id: "l", text: "Docs", x: 1000, y: 400, kind: "link", url: "https://x.dev" },
  { id: "d", text: "Ship?", x: 0, y: 2000, shape: "diamond", size: { w: 200, h: 200 } },
  { id: "h", text: "Launch", x: 0, y: 2400, textStyle: { size: "large", bold: true } },
];
const edges = [
  {
    id: "e1",
    from: "note:a",
    to: "note:t",
    shape: "elbow" as const,
    pinned: true as const,
    label: "then",
  },
  { id: "e2", from: "note:a", to: "note:b" },
  { id: "e3", from: "note:t", to: "note:l" },
];
const rectOf = (id: string) => {
  const note = notes.find((candidate) => candidate.id === id);
  return note === undefined
    ? null
    : { x: note.x, y: note.y, width: note.size?.w ?? 200, height: note.size?.h ?? 150 };
};
const copyOf = (selected: ReadonlyArray<string>) =>
  boardCopyOfSelection({
    board: { notes, edges },
    selected: notes.filter((note) => selected.includes(note.id)),
    inSection: (section) => (section.id === "s" ? ["a", "t", "b", "c"] : []),
    rectOf,
    pageOf: (note) => (note.id === "p" ? slide("Intro") : undefined),
  });
const PICTURE =
  "https://boards.tinkjam.com/api/boards/pictures/share-one-0000/AAAAAAAAAAAAAAAAAAAAAA";
let next = 0;
const newId = () => `new-${(next += 1)}`;

describe("copying a selection", () => {
  it("takes a section with what is in it, and the lines between what it took", () => {
    const { copy, considered, copied } = copyOf(["s"]);
    expect(copy.cards).toEqual([
      {
        text: "Plan",
        section: true,
        size: { w: 800, h: 600 },
        rect: { x: 0, y: 0, width: 800, height: 600 },
      },
      { text: "First", color: "pink", rect: { x: 40, y: 80, width: 200, height: 150 } },
      { text: "Ship", kind: "task", rect: { x: 300, y: 80, width: 200, height: 150 } },
    ]);
    // The line to the agent box is left out with it, and the line keeps its shape, not its pin.
    expect(copy.lines).toEqual([{ from: 1, to: 2, shape: "elbow", label: "then" }]);
    expect(considered.map(({ id }) => id)).toEqual(["s", "a", "t", "b", "c"]);
    expect(copied.map(({ id }) => id)).toEqual(["s", "a", "t"]);
  });

  it("takes only the cards picked inside a section, and a slide with its page", () => {
    const { copy } = copyOf(["t", "p", "l"]);
    expect(copy.cards.map((card) => card.text)).toEqual(["", "Ship", "Docs"]);
    expect(copy.cards.some((card) => card.section === true)).toBe(false);
    expect(copy.cards[0]).toMatchObject({ kind: "artifact", slide: true, page: slide("Intro") });
    expect(copy.lines).toEqual([{ from: 1, to: 2 }]);
  });
});

describe("pasting a copy", () => {
  it("makes new cards and lines of whoever pastes them, in the places they were copied", () => {
    const { copy } = copyOf(["s", "p"]);
    const plan = boardPastePlan(copy, ROOM, sam, newId, (page) => `${page}<!-- renewed -->`);
    expect(plan.cards.map(({ note }) => note)).toEqual([
      expect.objectContaining({ text: "Plan", section: true, x: 0, y: 0, guestId: sam }),
      expect.objectContaining({ kind: "artifact", slide: true, x: 1000, y: 0, guestId: sam }),
      expect.objectContaining({ text: "First", color: "pink", x: 40, y: 80, guestId: sam }),
      expect.objectContaining({ text: "Ship", kind: "task", x: 300, y: 80, guestId: sam }),
    ]);
    const ids = plan.cards.map(({ note }) => note.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids.some((id) => ["s", "a", "t", "p"].includes(id))).toBe(false);
    // A pasted task starts afresh.
    expect(plan.cards[3]?.note).not.toHaveProperty("done");
    expect(plan.cards[1]?.page).toBe(`${slide("Intro")}<!-- renewed -->`);
    expect(plan.lines).toEqual([
      expect.objectContaining({
        from: `note:${ids[2]}`,
        to: `note:${ids[3]}`,
        shape: "elbow",
        label: "then",
      }),
    ]);
    expect(boardPasteSaid(plan)).toBeNull();
    expect(boardPastePlan(copy, ROOM, null, newId).cards[0]?.note).not.toHaveProperty("guestId");
  });

  it.each([
    {
      name: "cards",
      left: { ...ROOM, cards: 2 },
      landed: ["Plan", "", "First"],
      said: {
        title: "Pasted 3 of 4",
        description: "1 did not fit. The board holds 100 cards at most.",
      },
    },
    {
      name: "cards on a cloud board",
      left: { ...ROOM, maxCards: 130, cards: 2 },
      landed: ["Plan", "", "First"],
      said: {
        title: "Pasted 3 of 4",
        description: "1 did not fit. The board holds 130 cards at most.",
      },
    },
    {
      name: "slides",
      left: { ...ROOM, slides: 0 },
      landed: ["Plan", "First", "Ship"],
      said: {
        title: "Pasted 3 of 4",
        description: "1 did not fit. The board holds 200 slides at most.",
      },
    },
    {
      name: "characters of pages",
      left: { ...ROOM, characters: 10 },
      landed: ["Plan", "First", "Ship"],
      said: {
        title: "Pasted 3 of 4",
        description:
          "1 did not fit. The pages and slides on this board hold as much text as it keeps. Remove some first.",
      },
    },
    {
      name: "lines",
      left: { ...ROOM, lines: 0 },
      landed: ["Plan", "", "First", "Ship"],
      said: {
        title: "Pasted 4",
        description: "1 line was left out. The board holds 100 lines at most.",
      },
    },
  ])("pastes as many as the board has room for, and says so: $name", ({ left, landed, said }) => {
    const plan = boardPastePlan(copyOf(["s", "p"]).copy, left, null, newId);
    expect(plan.cards.map(({ note }) => note.text)).toEqual(landed);
    expect(boardPasteSaid(plan)).toEqual(said);
  });

  it("counts a page against the board's pages, and a line only with both its cards", () => {
    const copy: BoardCopy = {
      cards: [
        {
          text: "Page",
          kind: "artifact",
          page: "# Notes",
          rect: { x: 0, y: 0, width: 300, height: 200 },
        },
        { text: "Note", rect: { x: 400, y: 0, width: 200, height: 150 } },
      ],
      lines: [{ from: 0, to: 1 }],
    };
    const plan = boardPastePlan(copy, { ...ROOM, pages: 0 }, null, newId);
    expect(plan.cards.map(({ note }) => note.text)).toEqual(["Note"]);
    expect(plan.lines).toEqual([]);
    expect(boardPasteSaid(plan)?.description).toBe(
      "1 did not fit. The board holds 24 pages at most.",
    );
  });

  it("lands them at the pointer when it is in view, else in the middle of the view", () => {
    const { copy } = copyOf(["a", "t"]);
    const bounds = boardBounds(copy.cards.map(({ rect }) => rect));
    if (bounds === null) throw new Error("No bounds");
    const size = { w: bounds.width, h: bounds.height };
    const view = { x: 0, y: 0, width: 2000, height: 1200 };
    expect(boardPointedSpot(size, { x: 1200, y: 700 }, view, [])).toEqual({
      x: 1200 - bounds.width / 2,
      y: 700 - bounds.height / 2,
    });
    const middle = boardPointedSpot(size, { x: 5000, y: 5000 }, view, []);
    expect(middle).toEqual({ x: 1000 - bounds.width / 2, y: 600 - bounds.height / 2 });
    // A second paste at the same spot lands beside the first, not on it.
    const first = { ...middle, width: bounds.width, height: bounds.height };
    const second = boardPointedSpot(size, { x: 5000, y: 5000 }, view, [first]);
    expect(second).not.toEqual(middle);
  });
});

describe("the clipboard", () => {
  it("carries a copy through its own form and back, shapes and plain text too", () => {
    const { copy } = copyOf(["s", "p", "l", "d", "h"]);
    expect(copy.cards.slice(-2)).toEqual([
      { text: "Ship?", shape: "diamond", size: { w: 200, h: 200 }, rect: expect.anything() },
      { text: "Launch", textStyle: { size: "large", bold: true }, rect: expect.anything() },
    ]);
    const forms = boardClipWrite(copy);
    expect(forms.text).toBe(
      "Plan\n\nIntro\n\nFirst\n\nShip\n\nDocs\nhttps://x.dev\n\nShip?\n\nLaunch",
    );
    expect(forms.html).toContain("data-tinkjam-board=");
    const read = boardClipRead(forms.custom);
    expect(read).toEqual(copy);
    if (read === null) throw new Error("Nothing read");
    expect(
      boardPastePlan(read, ROOM, sam, newId)
        .cards.slice(-2)
        .map(({ note }) => note),
    ).toEqual([
      expect.objectContaining({ text: "Ship?", shape: "diamond", size: { w: 200, h: 200 } }),
      expect.objectContaining({ text: "Launch", textStyle: { size: "large", bold: true } }),
    ]);
  });

  it("reads a marker as untrusted: other kinds, long text, ids, authors and extra fields go", () => {
    const rect = { x: 0, y: 0, width: 200, height: 150 };
    const page = "<!doctype html><html><body><script>alert(1)</script><p>Hi</p></body></html>";
    const raw = JSON.stringify({
      tinkjam: 1,
      kind: "board",
      cards: [
        { text: "Kept", rect, id: "planted", guestId: "maya", editedBy: "maya", role: "owner" },
        { text: "Box", kind: "thread", rect },
        { text: "Why?", kind: "comment", rect },
        { text: "x".repeat(ROOM_BOARD_NOTE_MAX_LENGTH + 1), rect },
        { text: "No address", kind: "link", rect },
        { text: "Bad address", kind: "link", url: "javascript:alert(1)", rect },
        { text: "Too long a page", kind: "artifact", page: "x".repeat(16_001), rect },
        { text: "Page", kind: "artifact", page, slide: true, rect, artifact: { previous: {} } },
        { text: "Far", rect: { ...rect, x: 1e9 } },
        { text: "Section", section: true, kind: "task", rect },
        { text: "Linked", kind: "link", url: "https://x.dev", framed: true, rect },
        { text: "", kind: "link", url: PICTURE, image: { w: 640, h: 480 }, rect },
        { text: "Bad image", kind: "link", url: PICTURE, image: { w: 0, h: 480 }, rect },
        { text: "Ship?", shape: "diamond", rect },
        { text: "Star", shape: "star", rect },
        { text: "Task", kind: "task", shape: "ellipse", textStyle: { size: "small" }, rect },
        { text: "Title", textStyle: { size: "huge", color: "pink" }, rect },
      ],
      lines: [
        { from: 0, to: 7, shape: "elbow", label: " Next ", id: "planted-line", guestId: "maya" },
        { from: 0, to: 1 },
        { from: 0, to: 0 },
        { from: 7, to: 99 },
        { from: 0, to: 10, shape: "zigzag" },
      ],
    });
    expect(boardClipRead(raw)).toEqual({
      cards: [
        { text: "Kept", rect },
        // A page is kept as it was written, as one typed by hand: the board shows it in a
        // sandboxed frame. Not a slide, it is no slide.
        { text: "Page", kind: "artifact", page, rect },
        { text: "Linked", kind: "link", url: "https://x.dev", framed: true, rect },
        { text: "", kind: "link", url: PICTURE, image: { w: 640, h: 480 }, rect },
        { text: "Ship?", shape: "diamond", rect },
        // A card of another kind is that kind, whatever else it says.
        { text: "Task", kind: "task", rect },
        { text: "Title", textStyle: { size: "huge", color: "pink" }, rect },
      ],
      lines: [{ from: 0, to: 1, shape: "elbow", label: "Next" }],
    });
  });

  it.each([
    { name: "not ours", raw: JSON.stringify({ tinkjam: 2, kind: "board", cards: [] }) },
    { name: "the slide editor's", raw: JSON.stringify({ tinkjam: 1, kind: "slides", items: [] }) },
    { name: "not JSON", raw: "<p>hello</p>" },
    {
      name: "too long",
      raw: `{"tinkjam":1,"kind":"board","cards":[],"x":"${"x".repeat(BOARD_CLIP_MAX_LENGTH)}"}`,
    },
    { name: "no card", raw: JSON.stringify({ tinkjam: 1, kind: "board", cards: [{ text: 1 }] }) },
  ])("reads nothing from a marker that is $name", ({ raw }) => {
    expect(boardClipRead(raw)).toBeNull();
  });

  it("pastes an image as one, unless it came with words, as a spreadsheet's cells do", () => {
    const image = new Blob(["GIF89a"], { type: "image/gif" });
    const data = { custom: "", html: "<img src=x>", text: "", image };
    expect(boardPastedImage(data)).toBe(image);
    expect(boardPastedImage({ ...data, text: " https://x.dev/cat.gif\n" })).toBe(image);
    expect(boardPastedImage({ ...data, text: "Q1\t120\nQ2\t140" })).toBeNull();
    expect(boardPastedImage({ ...data, image: null })).toBeNull();
  });

  it("pastes this browser's copy when the clipboard holds its text, whatever the line endings", () => {
    const { copy } = copyOf(["a", "t"]);
    const forms = rememberBoardCopy(copy);
    expect(boardClipOf({ custom: "", html: "", text: "First\r\n\r\nShip" })).toEqual(copy);
    expect(boardClipOf({ custom: "", html: "", text: forms.text })).toEqual(copy);
    expect(boardClipOf({ custom: "", html: "", text: "Something else" })).toBeNull();
  });

  it("keeps a copy too large for the clipboard in this browser only", () => {
    const big = "x".repeat(45_000);
    const copy: BoardCopy = {
      cards: Array.from({ length: 12 }, (_, index) => ({
        text: `Slide ${index}`,
        kind: "artifact" as const,
        slide: true as const,
        page: slide(`${index}${big}`),
        rect: { x: index * 500, y: 0, width: 480, height: 305 },
      })),
      lines: [],
    };
    const forms = rememberBoardCopy(copy);
    expect(forms.custom).toBe("");
    expect(forms.html).toBe("");
    expect(boardClipOf({ custom: "", html: "", text: forms.text })?.cards).toHaveLength(12);
  });
});
