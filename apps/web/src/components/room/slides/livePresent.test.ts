import { type GuestPresentRequest, ROOM_POLL_LIMITS } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { heldSender, presentSender, reactionLimiter } from "./livePresent";

const presentAt = (step: number): GuestPresentRequest => ({
  type: "present",
  stream: "page",
  deckId: "deck",
  at: { slideId: "a", step },
});

describe("presentSender", () => {
  it("sends only the latest of a burst, answers each, and tells a taken deck and a page not presenting apart", async () => {
    vi.useFakeTimers();
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    const posted: Array<GuestPresentRequest> = [];
    const send = presentSender(async (request) => {
      posted.push(request);
      if (request.type === "poll") {
        return Response.json({ reason: "rejected", detail: "not_presenting" }, { status: 409 });
      }
      if (request.type === "present" && request.at.step === 8) {
        return Response.json({ reason: "rejected", detail: "presenting_ended" }, { status: 409 });
      }
      return request.type === "present" && request.at.step === 9
        ? Response.json({ reason: "rejected", detail: "presenting" }, { status: 409 })
        : new Response(null, { status: 204 });
    });

    expect(await send(presentAt(0))).toBe("ok");
    const second = send(presentAt(1));
    const third = send(presentAt(2));
    // Following does not wait behind a laser's moves.
    expect(await send({ type: "follow", stream: "page", deckId: null })).toBe("ok");
    await vi.runAllTimersAsync();
    expect([await second, await third]).toEqual(["ok", "ok"]);
    expect(
      posted.map((request) => (request.type === "present" ? request.at.step : "follow")),
    ).toEqual([0, "follow", 2]);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(await send(presentAt(9))).toBe("taken");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await send(presentAt(8))).toBe("ended");
    expect(
      await send({
        type: "poll",
        stream: "page",
        deckId: "deck",
        slideId: "a",
        pollId: "p1",
        options: 2,
        shown: false,
        closed: false,
      }),
    ).toBe("not_presenting");
  });
});

describe("reactionLimiter", () => {
  it("takes as many reactions as the board does in a while, and says how long the rest wait", () => {
    const take = reactionLimiter();
    const taken = [0, 100, 200, 300].map((at) => take(at));
    expect(taken.map((turn) => turn.taken)).toEqual([true, true, true, true]);
    // The fourth fills the while: the buttons rest until the first is far enough back.
    expect(taken.at(-1)!.wait).toBeGreaterThan(1_700);
    expect(take(400).taken).toBe(false);
    expect(take(2_500)).toEqual({ taken: true, wait: 0 });
  });
});

describe("heldSender", () => {
  it("sends no more than the board takes, and the latest choice for each poll always goes", async () => {
    vi.useFakeTimers();
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    const sent: Array<string> = [];
    const send = heldSender<"ok">(ROOM_POLL_LIMITS.votes);
    // Ten taps on one poll's options in under a second, then one on another poll.
    const answers = Array.from({ length: 10 }, (_, option) => {
      const answer = send("poll-a", async () => {
        sent.push(`a${option}`);
        return "ok";
      });
      vi.advanceTimersByTime(50);
      return answer;
    });
    const other = send("poll-b", async () => {
      sent.push("b0");
      return "ok";
    });
    await vi.runAllTimersAsync();
    // The first goes at once; the next for that poll waits for its answer, and only the latest
    // waiting goes. Another poll's vote does not wait behind it.
    expect(sent).toEqual(["a0", "b0", "a9"]);
    expect(sent.length).toBeLessThanOrEqual(ROOM_POLL_LIMITS.votes.count);
    expect(await Promise.all(answers)).toEqual(["ok", ...Array(8).fill("replaced"), "ok"]);
    expect(await other).toBe("ok");
  });

  it("waits out the board's while before sending more than it takes", async () => {
    vi.useFakeTimers();
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    const sent: Array<string> = [];
    const send = heldSender<"ok">({ count: 2, windowMs: 1_000 });
    const all = ["a", "b", "c", "d"].map((key) =>
      send(key, async () => {
        sent.push(key);
        return "ok";
      }),
    );
    await vi.advanceTimersByTimeAsync(999);
    expect(sent).toEqual(["a", "b"]);
    await vi.runAllTimersAsync();
    expect(sent).toEqual(["a", "b", "c", "d"]);
    expect(await Promise.all(all)).toEqual(["ok", "ok", "ok", "ok"]);
  });
});
