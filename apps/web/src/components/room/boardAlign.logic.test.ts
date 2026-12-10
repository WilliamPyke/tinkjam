import { describe, expect, it } from "vite-plus/test";

import { boardArrange, boardArrangeKey } from "./boardAlign.logic";

const item = (ref: string, x: number, y: number, width = 100, height = 100) => ({
  ref,
  rect: { x, y, width, height },
});

describe("boardArrange", () => {
  const three = [item("a", 0, 0, 100, 50), item("b", 220, 40, 60, 80), item("c", 130, 300, 40, 40)];

  it.each([
    [
      "left",
      [
        { ref: "b", dx: -220, dy: 0 },
        { ref: "c", dx: -130, dy: 0 },
      ],
    ],
    [
      "right",
      [
        { ref: "a", dx: 180, dy: 0 },
        { ref: "c", dx: 110, dy: 0 },
      ],
    ],
    [
      "centre",
      [
        { ref: "a", dx: 90, dy: 0 },
        { ref: "b", dx: -110, dy: 0 },
        { ref: "c", dx: -10, dy: 0 },
      ],
    ],
    [
      "top",
      [
        { ref: "b", dx: 0, dy: -40 },
        { ref: "c", dx: 0, dy: -300 },
      ],
    ],
    [
      "bottom",
      [
        { ref: "a", dx: 0, dy: 290 },
        { ref: "b", dx: 0, dy: 220 },
      ],
    ],
    [
      "middle",
      [
        { ref: "a", dx: 0, dy: 145 },
        { ref: "b", dx: 0, dy: 90 },
        { ref: "c", dx: 0, dy: -150 },
      ],
    ],
  ] as const)("lines the items up by their %s, leaving what is already there", (how, shifts) => {
    expect(boardArrange(three, how)).toEqual(shifts);
  });

  it("spaces items out across with even gaps, the first and last staying put", () => {
    // From 0 to 280, 200 wide in all: two gaps of 40.
    expect(boardArrange(three, "across")).toEqual([{ ref: "c", dx: 10, dy: 0 }]);
    // From 0 to 340, 170 tall in all: two gaps of 85.
    expect(boardArrange(three, "down")).toEqual([{ ref: "b", dx: 0, dy: 95 }]);
  });

  it("keeps the order they started in when spacing out, and rounds to whole pixels", () => {
    const row = [item("z", 300, 0, 10), item("x", 0, 0, 10), item("y", 10, 0, 10)];
    // Gaps of 140 between x at 0, y and z at 300.
    expect(boardArrange(row, "across")).toEqual([{ ref: "y", dx: 140, dy: 0 }]);
    const uneven = [
      item("a", 0, 0, 10),
      item("b", 1, 0, 10),
      item("c", 2, 0, 10),
      item("d", 101, 0),
    ];
    // 201 wide with 130 of items: gaps of 23.67, rounded per item.
    expect(boardArrange(uneven, "across")).toEqual([
      { ref: "b", dx: 33, dy: 0 },
      { ref: "c", dx: 65, dy: 0 },
    ]);
  });

  it("does nothing with too few items", () => {
    expect(boardArrange([item("a", 0, 0)], "left")).toEqual([]);
    expect(boardArrange([item("a", 0, 0), item("b", 500, 90)], "across")).toEqual([]);
  });
});

describe("boardArrangeKey", () => {
  const key = (code: string, mods: { shift?: boolean; ctrl?: boolean } = {}) => ({
    code,
    altKey: true,
    ctrlKey: mods.ctrl === true,
    metaKey: false,
    shiftKey: mods.shift === true,
  });

  it("takes FigJam's Alt keys, leaving Alt+A and Alt+V to Ask and Vote", () => {
    expect(boardArrangeKey(key("KeyD"))).toBe("right");
    expect(boardArrangeKey(key("KeyH"))).toBe("centre");
    expect(boardArrangeKey(key("KeyH", { shift: true }))).toBe("across");
    expect(boardArrangeKey(key("KeyV", { shift: true }))).toBe("down");
    expect(boardArrangeKey(key("KeyA"))).toBeNull();
    expect(boardArrangeKey(key("KeyV"))).toBeNull();
    expect(boardArrangeKey(key("KeyD", { ctrl: true }))).toBeNull();
    expect(boardArrangeKey({ ...key("KeyD"), altKey: false })).toBeNull();
  });
});
