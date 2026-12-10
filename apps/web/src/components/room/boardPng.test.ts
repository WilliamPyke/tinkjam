import type { RoomBoard, RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { boardPngCardText, boardPngContents } from "./boardPng";

const boardOf = (notes: ReadonlyArray<RoomBoardNote>): RoomBoard => ({
  positions: {},
  notes: [...notes],
});

it("exports only selected cards and the lines between them", () => {
  const board = {
    ...boardOf([
      { id: "a", text: "First", x: 0, y: 0 },
      { id: "b", text: "Second", x: 200, y: 0 },
      { id: "c", text: "Third", x: 400, y: 0 },
      { id: "p", text: "Comment", x: 100, y: 0, kind: "comment" },
    ]),
    edges: [
      { id: "ab", from: "note:a", to: "note:b" },
      { id: "bc", from: "note:b", to: "note:c" },
      { id: "ap", from: "note:a", to: "note:p" },
    ],
  };
  const contents = boardPngContents(board, new Set(["note:a", "note:b", "note:p"]));
  expect(contents.notes.map((note) => note.id)).toEqual(["a", "b"]);
  expect(contents.edges.map((edge) => edge.id)).toEqual(["ab"]);
  expect(boardPngContents(board, new Set())).toEqual({ notes: [], edges: [] });
  expect(boardPngContents(board).edges.map((edge) => edge.id)).toEqual(["ab", "bc"]);
});

describe("boardPngCardText", () => {
  it("gives an artifact's words as a person reads them, never its markup", () => {
    const page: RoomBoardNote = {
      id: "p",
      text: "Sign in",
      x: 0,
      y: 0,
      kind: "artifact",
      artifact: {
        body: "<!doctype html><html><head><style>h1{color:red}</style></head><body><h1>Welcome back</h1><button>Send code</button></body></html>",
        turnId: "t",
        updatedAt: "",
      },
    };
    const doc: RoomBoardNote = {
      ...page,
      id: "d",
      text: "Plan",
      artifact: { body: "# Plan\nShip it.", turnId: "t", updatedAt: "" },
    };
    const board = boardOf([page, doc]);
    const shown = boardPngCardText(board, page, "");
    expect(shown).toContain("Welcome back");
    expect(shown).toContain("Send code");
    expect(shown).not.toMatch(/<|color:red/);
    expect(boardPngCardText(board, doc, "")).toContain("# Plan\nShip it.");
  });
});
