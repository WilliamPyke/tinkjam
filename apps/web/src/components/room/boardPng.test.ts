import type { RoomBoard, RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { boardPngCardText } from "./boardPng";

const boardOf = (notes: ReadonlyArray<RoomBoardNote>): RoomBoard => ({
  positions: {},
  notes: [...notes],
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
