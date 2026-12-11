import type { GuestEditingRequest } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { editingSender } from "./liveEditing";

const at = (x: number): GuestEditingRequest => ({
  stream: "page",
  at: { deckId: "deck", slideId: "a", pointer: { x, y: 0 } },
});

describe("editingSender", () => {
  it("sends only the latest of a burst of moves, and closing at once and as the page goes", async () => {
    vi.useFakeTimers();
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    const posted: Array<{ x: number | null; closing: boolean }> = [];
    const send = editingSender((request, closing) => {
      posted.push({ x: request.at?.pointer?.x ?? null, closing });
    });

    send(at(0));
    send(at(0.1));
    send(at(0.2));
    await vi.runAllTimersAsync();
    expect(posted).toEqual([
      { x: 0, closing: false },
      { x: 0.2, closing: false },
    ]);

    await vi.advanceTimersByTimeAsync(1_000);
    send(at(0.3));
    send(at(0.4));
    // Closing drops the move still waiting, so the page is never shown back in the deck.
    send({ stream: "page", at: null });
    await vi.runAllTimersAsync();
    expect(posted.slice(2)).toEqual([
      { x: 0.3, closing: false },
      { x: null, closing: true },
    ]);
  });
});
