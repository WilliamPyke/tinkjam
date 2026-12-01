import type { GuestPresentRequest } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { presentSender } from "./livePresent";

const presentAt = (step: number): GuestPresentRequest => ({
  type: "present",
  stream: "page",
  deckId: "deck",
  at: { slideId: "a", step },
});

describe("presentSender", () => {
  it("sends only the latest of a burst, answers each, and tells a taken deck apart", async () => {
    vi.useFakeTimers();
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    const posted: Array<GuestPresentRequest> = [];
    const send = presentSender(async (request) => {
      posted.push(request);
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
  });
});
