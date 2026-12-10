import { describe, expect, it } from "vite-plus/test";

import { BOARD_FIRST_VIEW_MIN_ZOOM, firstBoardView } from "./boardFirstView.logic";
import { fitBoardOnSurface } from "./roomBoard.logic";

const area = { width: 1440, height: 900 };
const covered = { top: 60, bottom: 70 };
const goals = { x: 0, y: 0, width: 680, height: 460 };
// The sample board: wide, so fitting it all would open it at about 30%.
const sample = [
  goals,
  { x: 720, y: 0, width: 1180, height: 460 },
  { x: 1940, y: 0, width: 980, height: 460 },
  { x: 0, y: 500, width: 1440, height: 520 },
  { x: 3520, y: 0, width: 520, height: 320 },
];

describe("the first view of a board", () => {
  it("fits the whole board when it reads at 70% or more", () => {
    const small = [goals, { x: 720, y: 0, width: 400, height: 300 }];
    expect(firstBoardView({ rects: small, start: null, area, covered, margin: 72 })).toEqual({
      view: fitBoardOnSurface(small, area, covered, 72),
      whole: true,
    });
  });

  it("opens at exactly 100% when the cards fit at full size, though not with Fit's wide margin", () => {
    const fits = [{ x: 0, y: 0, width: 1340, height: 700 }];
    expect(fitBoardOnSurface(fits, area, covered, 72).zoom).toBeLessThan(1);
    const { view, whole } = firstBoardView({ rects: fits, start: null, area, covered, margin: 72 });
    expect(whole).toBe(true);
    expect(view.zoom).toBe(1);
    // Centred across, clear of the header and toolbar.
    expect(view.x).toBe(50);
    expect(view.y).toBeGreaterThanOrEqual(covered.top);
    expect(view.y + 700).toBeLessThanOrEqual(area.height - covered.bottom);
  });

  it("opens a board too big to read whole on its start, readable, from the board's top-left", () => {
    const { view, whole } = firstBoardView({
      rects: sample,
      start: goals,
      area,
      covered: { ...covered, left: 90, right: 300 },
      margin: 72,
    });
    expect(whole).toBe(false);
    expect(view.zoom).toBeGreaterThanOrEqual(BOARD_FIRST_VIEW_MIN_ZOOM);
    // Goals, at the board's top-left, sits at the top-left of the screen, not in the middle, and
    // below the hint that offers the rest, which shows under the header (60 + 12 + 40).
    expect(view.x + goals.x * view.zoom).toBe(102);
    expect(view.y + goals.y * view.zoom).toBe(112);
  });

  it("centres a start in the middle of the board, and shows a start too big from its corner", () => {
    const middle = { x: 1940, y: 0, width: 980, height: 460 };
    const centred = firstBoardView({
      rects: sample,
      start: middle,
      area,
      covered,
      margin: 72,
    }).view;
    const left = centred.x + middle.x * centred.zoom;
    const right = area.width - (left + middle.width * centred.zoom);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);

    const huge = { x: 0, y: 500, width: 2400, height: 520 };
    const corner = firstBoardView({ rects: sample, start: huge, area, covered, margin: 72 });
    expect(corner.view.zoom).toBe(BOARD_FIRST_VIEW_MIN_ZOOM);
    expect(corner.view.x + huge.x * corner.view.zoom).toBe(72);
  });

  it("opens a phone fitted to its cards, the same as Fit all", () => {
    const phone = { width: 390, height: 844 };
    expect(
      firstBoardView({ rects: sample, start: goals, area: phone, covered, margin: 72 }),
    ).toEqual({
      view: fitBoardOnSurface(sample, phone, covered, 72),
      whole: true,
    });
  });

  it("opens a template on a phone on its first section, readable, with the rest to pan to", () => {
    const phone = { width: 390, height: 755 };
    const well = { x: 40, y: 40, width: 480, height: 400 };
    const retro = [
      well,
      { x: 560, y: 40, width: 480, height: 400 },
      { x: 1080, y: 40, width: 480, height: 400 },
    ];
    const { view, whole } = firstBoardView({
      rects: retro,
      start: well,
      area: phone,
      covered: { top: 0, bottom: 60 },
      margin: 72,
      fromTemplate: true,
    });
    expect(whole).toBe(false);
    expect(view.zoom).toBeGreaterThanOrEqual(BOARD_FIRST_VIEW_MIN_ZOOM);
    expect(view.x + well.x * view.zoom).toBeCloseTo(16, 0);
    expect(view.x + (well.x + well.width) * view.zoom).toBeLessThanOrEqual(phone.width - 15);
  });

  it("starts at the first card when the board marks no start", () => {
    const rects = [{ x: 400, y: 900, width: 200, height: 100 }, ...sample.slice(1)];
    const { view } = firstBoardView({ rects, start: null, area, covered, margin: 72 });
    // The top-left card is the one at (720, 0): it shows on screen.
    expect(view.x + 720 * view.zoom).toBeGreaterThanOrEqual(0);
    expect(view.x + 720 * view.zoom).toBeLessThan(area.width);
  });
});
