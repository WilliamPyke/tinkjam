import type { RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { newBoardSlide } from "./boardSlide.logic";
import {
  boardFramesNear,
  liveFramesOf,
  slidePaperColor,
  startedFramesOf,
} from "./liveFrames.logic";

const card = (id: string, x: number, y = 0): RoomBoardNote => ({
  id,
  text: "",
  x,
  y,
  kind: "artifact",
  size: { w: 400, h: 300 },
});

describe("boardFramesNear", () => {
  const view = { x: 0, y: 0, width: 1000, height: 1000 };

  it("keeps cards within one screen of the view, nearest the middle first", () => {
    const notes = [
      card("far", 2_100),
      card("right", 1_500),
      card("middle", 300, 350),
      card("left", -1_300),
      { ...card("note", 300, 350), kind: undefined },
    ];
    expect(boardFramesNear(notes, view, 1)).toEqual(["middle", "right", "left"]);
    expect(boardFramesNear(notes, null, 1)).toEqual([]);
  });

  it("leaves out cards drawn too narrow to read", () => {
    expect(boardFramesNear([card("a", 0)], view, 0.21)).toEqual(["a"]);
    expect(boardFramesNear([card("a", 0)], view, 0.19)).toEqual([]);
  });
});

describe("liveFramesOf", () => {
  it("keeps frames that left lately only while under the cap", () => {
    expect([...liveFramesOf(["a", "b"], ["c", "d"], 3)]).toEqual(["a", "b", "c"]);
    expect([...liveFramesOf(["a", "b", "c"], ["d"], 3)]).toEqual(["a", "b", "c"]);
  });
});

describe("slidePaperColor", () => {
  it("reads a slide's background from its section, its theme, or its section rule", () => {
    expect(slidePaperColor(newBoardSlide("Hi"))).toBe("#ffffff");
    expect(
      slidePaperColor(
        "<style>:root{--tj-paper:radial-gradient(circle,#cdc6b5 2.5px,transparent 3px) 0 0/40px 40px,#f7f5ef}</style><style>section{background:var(--tj-paper)}</style><section></section>",
      ),
    ).toBe("#f7f5ef");
    expect(
      slidePaperColor(
        '<style>section{background:#fff}</style><section style="background: #123456">',
      ),
    ).toBe("#123456");
    expect(slidePaperColor('<section style="background:url(a.png)"></section>')).toBeNull();
  });
});

describe("startedFramesOf", () => {
  it("starts a batch at a time nearest first, drops what no longer runs, and settles", () => {
    const live = new Set(["a", "b", "c", "d"]);
    const first = startedFramesOf(new Set(["z"]), live, 2);
    expect([...first]).toEqual(["a", "b"]);
    const second = startedFramesOf(first, live, 2);
    expect([...second]).toEqual(["a", "b", "c", "d"]);
    expect(startedFramesOf(second, live, 2)).toBe(second);
  });
});
