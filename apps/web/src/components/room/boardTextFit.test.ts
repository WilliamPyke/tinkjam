import { describe, expect, it } from "vite-plus/test";

import { firstFittingSize } from "./boardTextFit";

describe("firstFittingSize", () => {
  it("finds the largest size that fits, looking once when the first does", () => {
    for (let from = 0; from < 5; from++) {
      const looked: Array<number> = [];
      const fit = firstFittingSize(5, (index) => {
        looked.push(index);
        return index >= from;
      });
      expect(fit).toEqual({ index: from, fits: true });
      expect(looked.length).toBeLessThanOrEqual(from === 0 ? 1 : 4);
    }
  });

  it("gives the smallest size when none fits", () => {
    expect(firstFittingSize(5, () => false)).toEqual({ index: 4, fits: false });
    expect(firstFittingSize(1, () => false)).toEqual({ index: 0, fits: false });
  });
});
