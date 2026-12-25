import { describe, expect, it } from "vite-plus/test";

import {
  slideRestoreNothing,
  slideRestorePlan,
  slideRestoreSentences,
  slideVersionLine,
  slideVersionWhen,
} from "./slideHistory.logic";

describe("slide history", () => {
  it("says when a version was kept in the viewer's own days", () => {
    const now = new Date(2026, 11, 1, 18, 30);
    expect(slideVersionWhen(new Date(2026, 11, 1, 14, 5).toISOString(), now)).toBe("Today 14:05");
    expect(slideVersionWhen(new Date(2026, 10, 30, 9, 2).toISOString(), now)).toBe(
      "Yesterday 09:02",
    );
    expect(slideVersionWhen(new Date(2026, 10, 27, 9, 2).toISOString(), now)).toBe(
      "Fri 27 Nov 09:02",
    );
    expect(slideVersionWhen(new Date(2026, 9, 3, 9, 2).toISOString(), now)).toBe("3 Oct 09:02");
    expect(slideVersionWhen(new Date(2025, 9, 3, 9, 2).toISOString(), now)).toBe(
      "3 Oct 2025 09:02",
    );
    expect(
      slideVersionLine(
        {
          id: "v",
          at: new Date(2026, 11, 1, 14, 5).toISOString(),
          by: ["Ada", "Ben", "Ada"],
          slides: 3,
        },
        now,
      ),
    ).toBe("Today 14:05 · Ada, Ben");
  });

  it("counts a restore as the board host makes it", () => {
    const plan = slideRestorePlan(
      [
        { id: "a", body: "A edited", removable: true },
        { id: "c", body: "C", removable: true },
        { id: "mine", body: "M", removable: true },
        { id: "hers", body: "H", removable: false },
      ],
      [
        { id: "a", body: "A" },
        { id: "b", body: "B" },
        { id: "c", body: "C" },
      ],
    );
    expect(plan).toEqual({ changed: 1, added: 1, removed: 1, kept: 1, reordered: false });
    expect(slideRestoreSentences(plan)).toHaveLength(4);
    const same = slideRestorePlan(
      [{ id: "a", body: "A", removable: true }],
      [{ id: "a", body: "A" }],
    );
    expect(slideRestoreNothing(same)).toBe(true);
    const swapped = slideRestorePlan(
      [
        { id: "b", body: "B", removable: true },
        { id: "a", body: "A", removable: true },
      ],
      [
        { id: "a", body: "A" },
        { id: "b", body: "B" },
      ],
    );
    expect(swapped.reordered).toBe(true);
    expect(slideRestoreNothing(swapped)).toBe(false);
  });
});
