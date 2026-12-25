import {
  GuestId,
  ROOM_TIMES_UP_MS,
  type RoomTimer,
  type RoomVoteSession,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  boardTimerLeft,
  boardTimerMinutes,
  boardTimerNextTick,
  boardTimerPhase,
  boardVotesLeft,
  formatBoardTimer,
} from "./boardWorkshop.logic";

const timer = (remainingMs: number, running = true): RoomTimer => ({
  id: "t",
  remainingMs,
  running,
  durationMs: 300_000,
  startedBy: GuestId.make("ada"),
});

describe("board timer", () => {
  it("counts down from when the page heard of it, whatever the page's clock says", () => {
    expect(boardTimerLeft(timer(60_000), 5_000_000, 5_010_000)).toBe(50_000);
    expect(boardTimerLeft(timer(60_000, false), 5_000_000, 9_000_000)).toBe(60_000);
  });

  it("runs, shows Time's up for a while once it ran out, then goes", () => {
    expect(boardTimerPhase(timer(1), 1)).toBe("running");
    expect(boardTimerPhase(timer(0), 0)).toBe("up");
    expect(boardTimerPhase(timer(0), -ROOM_TIMES_UP_MS + 1)).toBe("up");
    expect(boardTimerPhase(timer(0), -ROOM_TIMES_UP_MS)).toBeNull();
    expect(boardTimerPhase(timer(-5, false), -5)).toBe("paused");
  });

  it("wakes only when the shown second changes, and never while paused", () => {
    expect(boardTimerNextTick("running", 4_500)).toBe(500);
    expect(boardTimerNextTick("running", 4_000)).toBe(1_000);
    expect(boardTimerNextTick("paused", 4_500)).toBeNull();
    expect(boardTimerNextTick("up", -1_000)).toBe(ROOM_TIMES_UP_MS - 1_000);
  });

  it("reads minutes and seconds, rounded up, and hours past an hour", () => {
    expect(formatBoardTimer(300_000)).toBe("5:00");
    expect(formatBoardTimer(4_001)).toBe("0:05");
    expect(formatBoardTimer(0)).toBe("0:00");
    expect(formatBoardTimer(-3_000)).toBe("0:00");
    expect(formatBoardTimer(3_723_000)).toBe("1:02:03");
  });

  it("takes whole minutes the timer allows", () => {
    expect(boardTimerMinutes(" 15 ")).toBe(15);
    expect(boardTimerMinutes("0")).toBeNull();
    expect(boardTimerMinutes("121")).toBeNull();
    expect(boardTimerMinutes("2.5")).toBeNull();
    expect(boardTimerMinutes("")).toBeNull();
  });
});

describe("votes left", () => {
  const vote: RoomVoteSession = {
    id: "v",
    prompt: "",
    perPerson: 3,
    scope: { kind: "board" },
    startedBy: GuestId.make("ada"),
    status: "open",
    mine: [
      { noteId: "one", votes: 2 },
      { noteId: "gone", votes: 1 },
    ],
    voters: 1,
  };

  it("counts only votes on cards the vote still covers", () => {
    expect(boardVotesLeft(vote, new Set(["one", "gone"]))).toBe(0);
    expect(boardVotesLeft(vote, new Set(["one"]))).toBe(1);
  });
});
