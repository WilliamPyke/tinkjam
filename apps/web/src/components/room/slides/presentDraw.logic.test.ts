import { ROOM_PRESENT_DRAW_LIMITS, type RoomStroke } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  DRAW_EVERY_MS,
  type DrawSend,
  drawSender,
  strokeAt,
  strokeWith,
} from "./presentDraw.logic";

const line = (id: string, points: ReadonlyArray<number>): RoomStroke => ({
  id,
  ink: "red",
  pen: "thin",
  points,
});

describe("presentDraw", () => {
  it("sends one request at a time, in order, joining points that wait", async () => {
    vi.useFakeTimers();
    try {
      await sendsInOrder();
    } finally {
      vi.useRealTimers();
    }
  });

  async function sendsInOrder() {
    const sent: Array<DrawSend> = [];
    const answers: Array<() => void> = [];
    const send = drawSender(
      (request) =>
        new Promise<void>((resolve) => {
          sent.push(request);
          answers.push(resolve);
        }),
    );
    const draw = (points: ReadonlyArray<number>) =>
      send({ type: "draw", slideId: "s1", strokeId: "a", ink: "red", pen: "thin", points });
    draw([1, 1]);
    draw([2, 2]);
    draw([3, 3]);
    send({ type: "erase", slideId: "s1", strokeId: "a" });
    expect(sent).toHaveLength(1);
    answers.shift()?.();
    await vi.advanceTimersByTimeAsync(DRAW_EVERY_MS);
    expect(sent.map((one) => (one.type === "draw" ? one.points : "erase"))).toEqual([
      [1, 1],
      [2, 2, 3, 3],
    ]);
    answers.shift()?.();
    await vi.advanceTimersByTimeAsync(DRAW_EVERY_MS);
    expect(sent.at(-1)).toEqual({ type: "erase", slideId: "s1", strokeId: "a" });
  }

  it("holds what the pen does until the board takes the page as presenter", () => {
    const sent: Array<DrawSend> = [];
    let ready = false;
    const send = drawSender(
      async (request) => {
        sent.push(request);
      },
      () => ready,
    );
    send({ type: "erase", slideId: "s1", strokeId: null });
    expect(sent).toEqual([]);
    ready = true;
    send.resume();
    expect(sent).toEqual([{ type: "erase", slideId: "s1", strokeId: null }]);
  });

  it("keeps points apart, and stops a stroke where it is full", () => {
    expect(strokeWith([10, 10], 11, 11)).toEqual([10, 10]);
    expect(strokeWith([10, 10], 20, 10)).toEqual([10, 10, 20, 10]);
    const full = Array.from({ length: ROOM_PRESENT_DRAW_LIMITS.pointsPerStroke * 2 }, () => 0);
    expect(strokeWith(full, 500, 500)).toBe(full);
  });

  it("finds the stroke under the eraser, the latest first", () => {
    const strokes = [line("under", [0, 100, 400, 100]), line("over", [200, 0, 200, 300])];
    expect(strokeAt(strokes, 200, 100)?.id).toBe("over");
    expect(strokeAt(strokes, 50, 105)?.id).toBe("under");
    expect(strokeAt(strokes, 600, 600)).toBeNull();
  });
});
