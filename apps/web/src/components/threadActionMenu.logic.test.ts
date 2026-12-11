import { describe, expect, it } from "vite-plus/test";

import {
  buildThreadActionMenuItems,
  simpleThreadActionMenuItems,
  type ThreadActionMenuState,
} from "./threadActionMenu.logic";

const baseState: ThreadActionMenuState = {
  canOperate: true,
  branch: null,
  projectFilter: null,
  isPinned: false,
  isSettled: false,
  autoSettleEnabled: true,
  isSnoozed: false,
  canSnoozeNow: true,
  isRegeneratingTitle: false,
  isRunning: false,
  supports: {
    settlement: true,
    autoSettleOptOut: true,
    snooze: true,
    pinning: true,
    titleRegeneration: true,
  },
  snoozePresets: [
    { id: "hour", label: "In 1 hour", whenLabel: "3:00 PM", snoozedUntil: "2026-08-07T15:00:00Z" },
  ],
};

describe("buildThreadActionMenuItems", () => {
  it.each([false, true])(
    "disables both lifecycle directions without permission (reversed: %s)",
    (reversed) => {
      const items = buildThreadActionMenuItems({
        ...baseState,
        canOperate: false,
        isPinned: reversed,
        isSettled: reversed,
        isSnoozed: reversed,
      });
      const expected = reversed
        ? [
            "unpin",
            "unsettle",
            "unsnooze",
            "rename",
            "regenerate-title",
            "auto-settle",
            "archive",
            "delete",
          ]
        : [
            "pin",
            "settle",
            "snooze",
            "rename",
            "regenerate-title",
            "auto-settle",
            "archive",
            "delete",
          ];
      expect(items.filter((item) => item.disabled).map((item) => item.id)).toEqual(expected);
      expect(
        items.find((item) => item.id === "snooze")?.children?.every((child) => child.disabled) ??
          true,
      ).toBe(true);
    },
  );

  it("disables archive and turning into a project while the thread is running", () => {
    const items = buildThreadActionMenuItems({
      ...baseState,
      isRunning: true,
      canTurnIntoProject: true,
    });
    expect(items.find((item) => item.id === "archive")?.disabled).toBe(true);
    expect(items.find((item) => item.id === "turn-into-project")?.disabled).toBe(true);
  });
});

describe("simpleThreadActionMenuItems", () => {
  it("names a chat and leaves out the workbench's items", () => {
    const items = simpleThreadActionMenuItems(
      buildThreadActionMenuItems({
        ...baseState,
        branch: "main",
        canFind: true,
        canTurnIntoProject: true,
      }),
    );
    const labels = items.flatMap((item) => [
      item.label,
      ...(item.children ?? []).map((child) => child.label),
    ]);
    expect(labels.some((label) => /thread|project/i.test(label))).toBe(false);
    expect(labels).toEqual(expect.arrayContaining(["Find in chat", "Rename chat", "Archive chat"]));
    const ids = items.map((item) => item.id);
    for (const id of ["pin", "settle", "snooze", "project-settings", "turn-into-project"]) {
      expect(ids).not.toContain(id);
    }
  });
});
