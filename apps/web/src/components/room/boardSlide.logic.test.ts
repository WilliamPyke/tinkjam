import type { RoomBoard, RoomBoardNote } from "@t3tools/contracts";
import {
  ROOM_SLIDE_FORMAT,
  ROOM_SLIDE_LAYOUT_CSS,
  ROOM_SLIDE_THEME_HEAD,
} from "@t3tools/shared/roomSlideFormat";
import { roomSlidePlayKit } from "@t3tools/shared/roomSlidePlay";
import { roomSlideTableKit } from "@t3tools/shared/roomSlideTable";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_SLIDE_CARD_SIZE,
  boardDeckDropIndex,
  boardDeckGapMoves,
  boardDeckMoves,
  boardDeckOf,
  boardDeckOrderMoves,
  boardDeckShrink,
  boardDeckSpot,
  boardDeckSpots,
  boardSlideCardSize,
  boardSlidesThatFit,
  boardSlidePage,
  boardSlideTitle,
  isBoardSlide,
  newBoardSlide,
  slideWithLateStylesheets,
  slideWithoutFrames,
} from "./boardSlide.logic";
import { SLIDE_LAYOUTS, slideLayoutPage } from "./slides/slideLayouts";
import { slideConnectorKit } from "./slides/slideConnector.logic";
import {
  SLIDE_BUILDS,
  SLIDE_EMPHASES,
  SLIDE_EXITS,
  SLIDE_TRANSITIONS,
} from "./slides/slideMotion.logic";
import { slideShapeKit } from "./slides/slideShapes.logic";
import { slideThemeHead } from "./slides/slideTheme.logic";

const SLIDE = BOARD_SLIDE_CARD_SIZE;

const slide = (id: string, x: number, y: number, size = SLIDE): RoomBoardNote => ({
  id,
  text: "",
  x,
  y,
  kind: "artifact",
  size,
  artifact: { body: newBoardSlide(id), turnId: "t", updatedAt: "2026-11-30T00:00:00.000Z" },
});
const section = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  text = "",
): RoomBoardNote => ({
  id,
  text,
  x,
  y,
  section: true,
  size: { w, h },
});
const boardOf = (...notes: ReadonlyArray<RoomBoardNote>): RoomBoard => ({ positions: {}, notes });
const ids = (notes: ReadonlyArray<RoomBoardNote>) => notes.map((note) => note.id);

describe("isBoardSlide", () => {
  it("knows a slide by the marker in its head, however its attributes are written", () => {
    expect(isBoardSlide(newBoardSlide())).toBe(true);
    for (const meta of [
      `<meta content="slide" name="tinkjam">`,
      `<META NAME='Tinkjam' CONTENT='Slide'>`,
      `<meta name=tinkjam content=slide />`,
    ]) {
      expect(isBoardSlide(`<!doctype html><html><head>${meta}</head><body></body></html>`)).toBe(
        true,
      );
    }
  });

  it("leaves other pages and text alone", () => {
    expect(isBoardSlide('# Plan\n<meta name="tinkjam" content="slide">')).toBe(false);
    expect(
      isBoardSlide(`<!doctype html><html><head><meta name="tinkjam" content="page"></head>`),
    ).toBe(false);
    expect(
      isBoardSlide(
        `<!doctype html><html><head></head><body><meta name="tinkjam" content="slide"></body>`,
      ),
    ).toBe(false);
    expect(isBoardSlide(`<!doctype html><meta name="tinkjamx" content="slide">`)).toBe(false);
  });
});

describe("a slide's page and name", () => {
  it("puts our fit after the stored page, never in it", () => {
    const body = newBoardSlide("Launch");
    const page = boardSlidePage(body);
    expect(page.startsWith(slideWithoutFrames(slideWithLateStylesheets(body)))).toBe(true);
    // The policy that stops a slide loading other pages comes before anything it could bind.
    const policy = page.indexOf("frame-src 'none'");
    expect(policy).toBeGreaterThan(-1);
    expect(policy).toBeLessThan(page.indexOf("<meta charset"));
    const bare = slideWithoutFrames("<section><iframe src=x></iframe></section>");
    expect(bare.indexOf("frame-src")).toBeLessThan(bare.indexOf("<iframe"));
    expect(page).toContain("scale(");
    expect(boardSlidePage(body, "black")).toContain('"black":true');
  });

  it("names a slide by a name typed for it, else its first heading, else its title", () => {
    expect(boardSlideTitle(newBoardSlide("Who it is for"))).toBe("Who it is for");
    expect(
      boardSlideTitle(
        `<!doctype html><html><head><title>Fallback</title></head><body><section><h2>Price &amp; <b>plans</b></h2></section>`,
      ),
    ).toBe("Price & plans");
    expect(
      boardSlideTitle(`<!doctype html><html><head><title>Only this</title></head><body></body>`),
    ).toBe("Only this");
    expect(boardSlideTitle(`<!doctype html><html><body><section></section>`)).toBe("");
    expect(
      boardSlideTitle(
        `<!doctype html><html><head><title data-tj-named="">The ask</title></head><body><section><h1>Launch</h1></section>`,
      ),
    ).toBe("The ask");
    expect(boardSlideTitle(slideLayoutPage("big-number"))).toBe(
      "68% of new teams finish setup on their first day",
    );
  });

  it("names a new slide by its layout until someone types its heading", () => {
    for (const layout of SLIDE_LAYOUTS) {
      expect(boardSlideTitle(layout.make(undefined, "plain")), layout.id).toBe(layout.name);
    }
    const typed = slideLayoutPage("big-number", undefined, "plain").replace(">00%<", ">72%<");
    expect(boardSlideTitle(typed)).toBe("72% What the number counts");
    const titled = slideLayoutPage("title-body", undefined, "plain").replace(
      ">Title</h1>",
      ">Our own title</h1>",
    );
    expect(boardSlideTitle(titled)).toBe("Our own title");
  });

  it("writes the title it is given as text", () => {
    expect(newBoardSlide("<b>A</b> & B")).toContain("&lt;b&gt;A&lt;/b&gt; &amp; B");
  });

  it("keeps a slide card's page 16:9 at any width", () => {
    expect(SLIDE.w).toBe(480);
    for (const width of [300, 480, 777, 1600]) {
      const { w, h } = boardSlideCardSize(width);
      expect(Math.abs((h - 35) / (w - 2) - 9 / 16)).toBeLessThan(0.01);
    }
  });
});

describe("boardDeckOf", () => {
  it("reads a section's slides in rows, top to bottom and left to right", () => {
    const board = boardOf(
      section("s", 0, 0, 2_000, 1_000, "Pitch"),
      slide("c", 20, 400),
      // A little lower than the first in its row, still in it.
      slide("b", 600, 60),
      slide("a", 40, 40),
      slide("d", 600, 400),
    );
    const deck = boardDeckOf(board, "d");
    expect(deck.sectionId).toBe("s");
    expect(deck.title).toBe("Pitch");
    expect(ids(deck.slides)).toEqual(["a", "b", "c", "d"]);
  });

  it("starts a new row once a card's middle is more than half the shorter card below", () => {
    const short = { w: 480, h: 100 };
    const board = boardOf(slide("a", 0, 0), slide("b", 500, 250, short), slide("c", 1000, 0));
    expect(ids(boardDeckOf(board, "a").slides)).toEqual(["a", "c", "b"]);
  });

  it("keeps a nested section's slides to that section", () => {
    const board = boardOf(
      section("outer", 0, 0, 3_000, 2_000, "Outer"),
      section("inner", 1_000, 1_000, 1_200, 600, "Inner"),
      slide("o1", 40, 40),
      slide("i1", 1_040, 1_080),
      slide("o2", 600, 40),
      slide("i2", 1_600, 1_080),
    );
    expect(ids(boardDeckOf(board, "o2").slides)).toEqual(["o1", "o2"]);
    const inner = boardDeckOf(board, "i1");
    expect(inner.title).toBe("Inner");
    expect(ids(inner.slides)).toEqual(["i1", "i2"]);
  });

  it("gathers the slides outside every section as one deck, without other cards", () => {
    const page: RoomBoardNote = {
      ...slide("page", 0, 0),
      artifact: {
        body: "<!doctype html><html><body>Plan</body></html>",
        turnId: "t",
        updatedAt: "x",
      },
    };
    const board = boardOf(
      section("s", 5_000, 0, 1_000, 1_000),
      slide("in", 5_040, 40),
      slide("two", 600, 0),
      slide("one", 0, 400),
      page,
    );
    const deck = boardDeckOf(board, "two");
    expect(deck.sectionId).toBeUndefined();
    expect(deck.title).toBe("Slides");
    expect(ids(deck.slides)).toEqual(["two", "one"]);
  });
});

describe("boardDeckSpot", () => {
  const gap = 24;
  const step = { x: SLIDE.w + gap, y: SLIDE.h + gap };

  it("puts a new slide right after the last one when that is clear", () => {
    const board = boardOf(section("s", 0, 0, 2_200, 500), slide("a", 32, 72));
    const deck = boardDeckOf(board, "a");
    expect(boardDeckSpot(board, deck, "a")).toEqual({
      x: 32 + step.x,
      y: 72,
      size: SLIDE,
      moves: [],
    });
  });

  it("puts a new slide next in the deck, each later slide moving along one place", () => {
    const width = 32 * 2 + SLIDE.w * 3 + gap * 2;
    const board = boardOf(
      section("s", 0, 0, width, 72 + SLIDE.h * 2 + gap + 32),
      slide("a", 32, 72),
      slide("b", 32 + step.x, 72),
      slide("c", 32 + step.x * 2, 72),
      slide("d", 32, 72 + step.y),
    );
    const deck = boardDeckOf(board, "a");
    expect(boardDeckSpot(board, deck, "a")).toEqual({
      x: 32 + step.x,
      y: 72,
      size: SLIDE,
      moves: [
        { noteId: "b", x: 32 + step.x * 2, y: 72 },
        { noteId: "c", x: 32, y: 72 + step.y },
        { noteId: "d", x: 32 + step.x, y: 72 + step.y },
      ],
    });
  });

  it("wraps the last slide to a new row, growing the section to hold it", () => {
    const width = 32 * 2 + SLIDE.w * 2 + gap;
    const board = boardOf(
      section("s", 0, 0, width, 72 + SLIDE.h + 32),
      slide("a", 32, 72),
      slide("b", 32 + step.x, 72),
    );
    const deck = boardDeckOf(board, "b");
    const atEnd = boardDeckSpot(board, deck, "b");
    expect(atEnd).toMatchObject({ x: 32, y: 72 + step.y, size: SLIDE, moves: [] });
    expect(atEnd.grow).toEqual({
      sectionId: "s",
      size: { w: width, h: 72 + SLIDE.h * 2 + gap + 32 },
    });
    const inMiddle = boardDeckSpot(board, deck, "a");
    expect(inMiddle).toMatchObject({
      x: 32 + step.x,
      y: 72,
      moves: [{ noteId: "b", x: 32, y: 72 + step.y }],
    });
    expect(inMiddle.grow).toEqual(atEnd.grow);
  });

  it("takes the next clear spot past a card in the deck's way", () => {
    const board = boardOf(slide("a", 0, 0), {
      id: "note",
      text: "Hi",
      x: step.x + 10,
      y: 10,
      size: { w: 200, h: 200 },
    });
    const spot = boardDeckSpot(board, boardDeckOf(board, "a"), "a");
    expect(spot).toEqual({ x: step.x * 2, y: 0, size: SLIDE, moves: [] });
  });

  it("places several slides added together one after another, the later slides moving along", () => {
    const width = 32 * 2 + SLIDE.w * 2 + gap;
    const board = boardOf(
      section("s", 0, 0, width, 72 + SLIDE.h + 32),
      slide("a", 32, 72),
      slide("b", 32 + step.x, 72),
    );
    const placed = boardDeckSpots(board, boardDeckOf(board, "a"), "a", ["n1", "n2"]);
    expect(placed.spots).toEqual([
      { id: "n1", x: 32 + step.x, y: 72, size: SLIDE },
      { id: "n2", x: 32, y: 72 + step.y, size: SLIDE },
    ]);
    expect(placed.moves).toEqual([{ noteId: "b", x: 32 + step.x, y: 72 + step.y }]);
    expect(placed.grow).toEqual({
      sectionId: "s",
      size: { w: width, h: 72 + SLIDE.h * 2 + gap + 32 },
    });
    expect(boardDeckSpots(board, boardDeckOf(board, "a"), "a", [])).toEqual({
      spots: [],
      moves: [],
    });
  });
});

describe("boardSlidesThatFit", () => {
  it("counts the slides from the first that the board has places and room for, and says which ran out", () => {
    expect(boardSlidesThatFit([10, 10, 10], 5, 100)).toEqual({ count: 3, full: null });
    expect(boardSlidesThatFit([10, 10, 10], 2, 100)).toEqual({ count: 2, full: "slides" });
    expect(boardSlidesThatFit([10, 50, 10], 5, 40)).toEqual({ count: 1, full: "room" });
    expect(boardSlidesThatFit([10], 0, 100)).toEqual({ count: 0, full: "slides" });
  });
});

describe("boardDeckGapMoves", () => {
  it("closes the gap a slide leaves, each later slide taking the place before it", () => {
    const deck = boardDeckOf(
      boardOf(slide("a", 0, 0), slide("b", 500, 0), slide("c", 1_000, 0), slide("d", 0, 400)),
      "a",
    );
    expect(boardDeckGapMoves(deck, "b")).toEqual([
      { noteId: "c", x: 500, y: 0 },
      { noteId: "d", x: 1_000, y: 0 },
    ]);
    expect(boardDeckGapMoves(deck, "d")).toEqual([]);
    expect(boardDeckGapMoves(deck, "zzz")).toEqual([]);

    const several = boardDeckOf(
      boardOf(
        slide("a", 0, 0),
        slide("b", 500, 0),
        slide("c", 1_000, 0),
        slide("d", 1_500, 0),
        slide("e", 2_000, 0),
      ),
      "a",
    );
    expect(boardDeckGapMoves(several, ["b", "d"])).toEqual([
      { noteId: "c", x: 500, y: 0 },
      { noteId: "e", x: 1_000, y: 0 },
    ]);
  });
});

describe("boardDeckShrink", () => {
  it("takes away a row the deleted slide leaves empty, keeping any room below it", () => {
    const rowY = 72 + SLIDE.h + 24;
    const height = rowY + SLIDE.h + 32 + 100;
    const board = boardOf(
      section("s", 0, 0, 2_000, height),
      slide("a", 32, 72),
      slide("b", 32 + SLIDE.w + 24, 72),
      slide("c", 32, rowY),
    );
    const deck = boardDeckOf(board, "a");
    expect(boardDeckShrink(board, deck, "a")).toEqual({
      sectionId: "s",
      size: { w: 2_000, h: height - (SLIDE.h + 24) },
    });
    expect(boardDeckShrink(board, deck, "c")).toEqual(boardDeckShrink(board, deck, "a"));
    expect(boardDeckShrink(board, deck, ["a", "c"])).toEqual(boardDeckShrink(board, deck, "a"));
    const withNote = boardOf(...board.notes, {
      id: "note",
      text: "Keep me",
      x: 900,
      y: rowY,
      size: { w: 200, h: SLIDE.h },
    });
    expect(boardDeckShrink(withNote, boardDeckOf(withNote, "a"), "c")).toBeUndefined();
    expect(boardDeckShrink(board, boardDeckOf(board, "a"), "zzz")).toBeUndefined();
  });
});

describe("boardDeckMoves", () => {
  const grid = boardOf(
    slide("a", 0, 0),
    slide("b", 500, 0),
    slide("c", 1_000, 0),
    slide("d", 0, 400),
  );
  const deck = boardDeckOf(grid, "a");

  it("trades places so only the order changes", () => {
    expect(boardDeckMoves(deck, "d", 1)).toEqual([
      { noteId: "d", x: 500, y: 0 },
      { noteId: "b", x: 1_000, y: 0 },
      { noteId: "c", x: 0, y: 400 },
    ]);
    expect(boardDeckMoves(deck, "a", 3)).toEqual([
      { noteId: "b", x: 0, y: 0 },
      { noteId: "c", x: 500, y: 0 },
      { noteId: "d", x: 1_000, y: 0 },
      { noteId: "a", x: 0, y: 400 },
    ]);
  });

  it("reads a slide dropped on another as taking that one's place, and one dropped clear as none", () => {
    expect(boardDeckDropIndex(deck, "a", { x: 1_020, y: 10 })).toBe(2);
    expect(boardDeckDropIndex(deck, "c", { x: 10, y: 380 })).toBe(3);
    expect(boardDeckDropIndex(deck, "a", { x: 3_000, y: 0 })).toBeNull();
    expect(boardDeckDropIndex(deck, "a", { x: 0, y: 0 })).toBeNull();
  });

  it("moves nothing for the place it has, a place past the end, or a card not in the deck", () => {
    expect(boardDeckMoves(deck, "b", 1)).toEqual([]);
    expect(boardDeckMoves(deck, "d", 99)).toEqual([]);
    expect(boardDeckMoves(deck, "zzz", 0)).toEqual([]);
  });

  it("puts several slides in a new order in the places they hold, leaving the rest where they are", () => {
    expect(boardDeckOrderMoves(deck, ["c", "a", "b", "d"])).toEqual([
      { noteId: "c", x: 0, y: 0 },
      { noteId: "a", x: 500, y: 0 },
      { noteId: "b", x: 1_000, y: 0 },
    ]);
    // A slide someone added since, which the order leaves out, keeps its place.
    expect(boardDeckOrderMoves(deck, ["d", "a", "c"])).toEqual([
      { noteId: "d", x: 0, y: 0 },
      { noteId: "a", x: 1_000, y: 0 },
      { noteId: "c", x: 0, y: 400 },
    ]);
    expect(boardDeckOrderMoves(deck, ["a", "b", "zzz", "c", "d"])).toEqual([]);
  });
});

describe("the slide format agents are given", () => {
  it("carries the default theme and the layout styles the editor's layouts write", () => {
    expect(ROOM_SLIDE_THEME_HEAD).toBe(slideThemeHead("clean"));
    const title = SLIDE_LAYOUTS.find((layout) => layout.id === "title")?.make("clean") ?? "";
    expect(title).toContain(`<style data-tj-layout>\n${ROOM_SLIDE_LAYOUT_CSS}\n</style>`);
  });

  it("names only classes, theme colours, builds and transitions the editor has", () => {
    const styles = ROOM_SLIDE_LAYOUT_CSS + roomSlideTableKit().css;
    for (const name of ROOM_SLIDE_FORMAT.match(/(?<![\w-])tj-[a-z]+/g) ?? []) {
      expect(styles, name).toMatch(new RegExp(`\\.${name}\\b`));
    }
    for (const name of ROOM_SLIDE_FORMAT.match(/--tj-[a-z0-9-]+/g) ?? []) {
      expect(ROOM_SLIDE_THEME_HEAD, name).toContain(`${name}:`);
    }
    const listed = (attr: string) => {
      const found = new RegExp(`${attr}="([a-z-]+)" \\(or ([a-z, -]+)\\)`).exec(ROOM_SLIDE_FORMAT);
      return [found?.[1] ?? "", ...(found?.[2]?.split(", ") ?? [])];
    };
    const values = (list: ReadonlyArray<{ readonly value: string }>) =>
      list.map((one) => one.value);
    const shapes = Object.keys(slideShapeKit().NAMES);
    const plays: ReadonlyArray<string> = roomSlidePlayKit().KINDS;
    for (const [attr, known] of [
      ["data-tj-build", values(SLIDE_BUILDS)],
      ["data-tj-emph", values(SLIDE_EMPHASES)],
      ["data-tj-exit", values(SLIDE_EXITS)],
      ["data-tj-transition", values(SLIDE_TRANSITIONS)],
      ["data-tj-shape", shapes],
    ] as const) {
      expect(listed(attr), attr).not.toEqual([""]);
      expect(
        listed(attr).filter((one) => !known.includes(one)),
        attr,
      ).toEqual([]);
    }
    const lines = slideConnectorKit();
    const words = (pattern: RegExp) => pattern.exec(ROOM_SLIDE_FORMAT)?.[1]?.split(/, | or /) ?? [];
    expect(words(/sides ([a-z, ]+);/)).toEqual([...lines.SIDES]);
    expect(words(/route ([a-z, ]+?);/)).toEqual([...lines.ROUTES]);
    const heads: ReadonlyArray<string> = lines.HEADS;
    expect(words(/-b ([a-z, ]+?);/).filter((one) => !heads.includes(one))).toEqual([]);
    for (const [, kind] of ROOM_SLIDE_FORMAT.matchAll(/data-tj-play="([a-z]+)"/g)) {
      expect(plays, kind).toContain(kind);
    }
    for (const [, kind] of ROOM_SLIDE_FORMAT.matchAll(/data-tj-dash="([a-z]+)"/g)) {
      expect(lines.DASHES, kind).toContain(kind);
    }
  });

  it("names only attributes the slide editor, Present or the board reads", () => {
    const code = Object.values(
      import.meta.glob(
        [
          "./slides/*.{ts,tsx}",
          "!./slides/*.test.{ts,tsx}",
          "../../../../../packages/shared/src/roomSlide*.ts",
          "!../../../../../packages/shared/src/roomSlideFormat.ts",
          "!../../../../../packages/shared/src/*.test.ts",
        ],
        { query: "?raw", import: "default", eager: true },
      ),
    ).join(" ");
    const named = new Set(ROOM_SLIDE_FORMAT.match(/data-tj-[a-z]+(?:-[a-z]+)*/g) ?? []);
    expect(named.size).toBeGreaterThan(40);
    expect([...named].filter((name) => !code.includes(name))).toEqual([]);
  });
});

describe("slideWithLateStylesheets", () => {
  it("asks for a font sheet from another site without holding the slide back", () => {
    const fonts =
      '<link rel="stylesheet" data-tj-fonts href="https://fonts.googleapis.com/css2?family=Outfit">';
    const own = '<link rel="stylesheet" href="https://example.com/a.css" media="screen">';
    const page = `<!doctype html><html><head>${fonts}${own}<link rel="icon" href="https://example.com/i.png"></head><body><section><link rel="stylesheet" href="https://example.com/b.css"></section></body></html>`;
    const late = slideWithLateStylesheets(page);
    expect(late).toContain(`${fonts.slice(0, -1)} media="print" onload="this.media='all'">`);
    expect(late).toContain(own);
    expect(late).toContain('<link rel="icon" href="https://example.com/i.png">');
    expect(late).toContain(
      '<section><link rel="stylesheet" href="https://example.com/b.css"></section>',
    );
    expect(boardSlidePage(page)).toContain('media="print"');
    expect(boardSlidePage(page, "black", "first")).not.toContain('media="print"');
  });
});
