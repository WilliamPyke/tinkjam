import type { RoomBoard, RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  boardWithSlideCommentSpots,
  slideAnchorAt,
  slideAnchorFollowed,
  slideOpenCounts,
  slideSpotNumbers,
  slideThreadsOf,
} from "./slideComments.logic";

const page = (...elements: ReadonlyArray<string>) =>
  `<!doctype html><html><head><meta name="tinkjam" content="slide"><style>section{width:1920px}</style></head><body><section>${elements.join("")}</section></body></html>`;
const title = (left: number, top: number, words = "Revenue up 40%") =>
  `<h1 data-tj-name="Title" style="position:absolute;left:${left}px;top:${top}px;width:900px">${words}</h1>`;
const text = (left: number, top: number, words: string) =>
  `<p style="position:absolute;left:${left}px;top:${top}px;width:400px">${words}</p>`;

describe("a comment's spot on a slide", () => {
  const before = page("<style>h1{margin:0}</style>", title(100, 100), text(100, 600, "Q3"));

  it("follows the element it was placed on as the slide changes, and stays where one went", () => {
    const placed = slideAnchorAt(before, 400, 150, 1);
    expect(placed).toEqual({ x: 400, y: 150, el: { i: 1, key: "Title" } });
    const onText = slideAnchorAt(before, 120, 620, 2);
    expect(onText.el).toEqual({ i: 2, key: "p:Q3" });
    expect(slideAnchorAt(before, 2000, -5, null)).toEqual({ x: 1920, y: 0 });
    const rows: ReadonlyArray<readonly [string, string, typeof placed, typeof placed]> = [
      [
        "moved",
        page("<style>h1{margin:0}</style>", title(300, 50), text(100, 600, "Q3")),
        placed,
        { x: 600, y: 100, el: { i: 1, key: "Title" } },
      ],
      [
        "after an element above it went",
        page(title(150, 100), text(100, 600, "Q3")),
        placed,
        { x: 450, y: 150, el: { i: 0, key: "Title" } },
      ],
      [
        "its words changed where it is",
        page("<style>h1{margin:0}</style>", title(100, 100), text(140, 600, "Q4")),
        onText,
        { x: 160, y: 620, el: { i: 2, key: "p:Q4" } },
      ],
      ["deleted", page("<style>h1{margin:0}</style>", text(100, 600, "Q3")), placed, placed],
      ["unchanged", before, placed, placed],
    ];
    for (const [, after, anchor, expected] of rows) {
      expect(slideAnchorFollowed(anchor, before, after)).toEqual(expected);
    }
    // A spot on no element never moves.
    const loose = { x: 10, y: 10 };
    expect(slideAnchorFollowed(loose, before, page())).toBe(loose);
  });
});

describe("comment threads on a deck's slides", () => {
  const slide = (id: string, x: number): RoomBoardNote => ({
    id,
    text: "",
    x,
    y: 0,
    kind: "artifact",
    slide: true,
    size: { w: 400, h: 258 },
  });
  const comment = (id: string, fields: Partial<RoomBoardNote>): RoomBoardNote => ({
    id,
    text: id,
    x: 0,
    y: 900,
    kind: "comment",
    createdAt: `2026-12-01T00:00:0${id.length}.000Z`,
    ...fields,
  });
  const board: RoomBoard = {
    positions: {},
    notes: [
      slide("one", 0),
      slide("two", 500),
      comment("spot", { anchor: { slide: "one", x: 960, y: 540 } }),
      comment("whole", {}),
      comment("done", {
        anchor: { slide: "one", x: 0, y: 0 },
        resolved: true,
        createdAt: "2026-11-30T00:00:00.000Z",
      }),
      comment("other", { anchor: { slide: "elsewhere", x: 0, y: 0 } }),
      comment("loose", {}),
    ],
    edges: [{ id: "l", from: "note:whole", to: "note:two" }],
  };

  it("finds each slide's threads, at a spot or lined to its card, and counts the open ones", () => {
    const threads = slideThreadsOf(board, ["one", "two"]);
    expect(threads.get("one")?.map((thread) => thread.note.id)).toEqual(["done", "spot"]);
    expect(threads.get("two")?.map((thread) => thread.note.id)).toEqual(["whole"]);
    expect(slideOpenCounts(threads)).toEqual(
      new Map([
        ["one", 1],
        ["two", 1],
      ]),
    );
    // Only open spots are numbered, oldest first; one resolved gives its number to those after it.
    expect(slideSpotNumbers(threads.get("one") ?? [])).toEqual(new Map([["spot", 1]]));
    const later = comment("later", { anchor: { slide: "one", x: 9, y: 9 } });
    const more = slideThreadsOf({ ...board, notes: [...board.notes, later] }, ["one"]);
    expect(slideSpotNumbers(more.get("one") ?? [])).toEqual(
      new Map([
        ["spot", 1],
        ["later", 2],
      ]),
    );
  });

  it("draws a spot's pin at that spot on its slide's card, wherever the card moves", () => {
    const drawn = (from: RoomBoard, id: string) => from.notes.find((note) => note.id === id);
    const spots = boardWithSlideCommentSpots(board);
    // The pin's point on the middle of the slide, under the card's title bar.
    expect(drawn(spots, "spot")).toMatchObject({ x: 200, y: 33 + 113 - 32 });
    expect(drawn(spots, "whole")).toBe(drawn(board, "whole"));
    const moved = boardWithSlideCommentSpots({
      ...board,
      notes: board.notes.map((note) => (note.id === "one" ? { ...note, x: 1000, y: 300 } : note)),
    });
    expect(drawn(moved, "spot")).toMatchObject({ x: 1200, y: 300 + 33 + 113 - 32 });
    // A slide no longer on the board leaves the pin where it was put.
    expect(drawn(spots, "other")).toBe(drawn(board, "other"));
  });
});
