import { describe, expect, it } from "vite-plus/test";

import { pictureBackdropFor } from "./pictureBackdrop";

const pixels = (...rgba: ReadonlyArray<readonly [number, number, number, number]>) => rgba.flat();
const repeat = (pixel: readonly [number, number, number, number], count: number) =>
  Array.from({ length: count }, () => pixel);

describe("pictureBackdropFor", () => {
  it.each([
    ["an opaque pale picture", pixels(...repeat([250, 250, 250, 255], 8)), "light"],
    [
      "a dark mark on a see-through ground",
      pixels(...repeat([0, 0, 0, 0], 6), ...repeat([20, 20, 30, 255], 2)),
      "light",
    ],
    [
      "a white mark on a see-through ground",
      pixels(...repeat([0, 0, 0, 0], 6), ...repeat([255, 255, 255, 255], 2)),
      "dark",
    ],
    // See-through pixels carry no colour of their own: black at alpha 0 must not darken the mean.
    [
      "a pale mark with faint edges",
      pixels(...repeat([0, 0, 0, 0], 4), [240, 240, 200, 40], ...repeat([250, 240, 210, 255], 3)),
      "dark",
    ],
    ["a fully see-through picture", pixels(...repeat([0, 0, 0, 0], 8)), "light"],
    ["no pixels", [], "light"],
  ] as const)("puts %s on %s", (_name, rgba, backdrop) => {
    expect(pictureBackdropFor(rgba)).toBe(backdrop);
  });
});
