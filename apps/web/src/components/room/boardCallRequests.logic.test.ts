import { describe, expect, it } from "vite-plus/test";

import {
  CALL_REQUEST_START_GRACE_MS,
  CALL_REQUESTS_PER_CALL_MAX,
  CALL_REQUESTS_WAITING_MAX,
  NO_CALL_REQUESTS,
  callRequestEnded,
  callRequestNext,
  callRequestOver,
  callRequestShown,
  callRequestStarted,
  callRequestsActed,
  callRequestsCapped,
  callRequestsDropped,
  callRequestsHeard,
} from "./boardCallRequests.logic";

const heard = (at: number) => ({
  at,
  speaker: "Rosa",
  quote: `put card ${at} on the board`,
  ask: `Card ${at}`,
});

describe("callRequestsHeard", () => {
  it("adds each request once, by where it was said, across updates that read it again", () => {
    const once = callRequestsHeard(NO_CALL_REQUESTS, [heard(10), heard(20)]);
    const again = callRequestsHeard(once, [heard(20), heard(30)]);
    expect(again.list.map((entry) => [entry.at, entry.state])).toEqual([
      [10, "waiting"],
      [20, "waiting"],
      [30, "waiting"],
    ]);
    // Nothing new: the same list, so nothing is written.
    expect(callRequestsHeard(again, [heard(10)])).toBe(again);
  });

  it("knows a request read again elsewhere in a transcript Scribe wrote again", () => {
    const untimed = { at: 10, speaker: "Rosa", quote: "Put the risks on a card.", ask: "Risks" };
    const said = { ...untimed, time: "00:03:00" };
    const once = callRequestsHeard(NO_CALL_REQUESTS, [said]);
    // Moved, and its words corrected: the same line, by when and who.
    expect(
      callRequestsHeard(once, [{ ...said, at: 140, quote: "Put the risks on a card, please." }]),
    ).toBe(once);
    // Its speaker named at the end of the call: the same line, by when and what was said.
    expect(callRequestsHeard(once, [{ ...said, at: 140, speaker: "Speaker 2" }])).toBe(once);
    // From a computer that does not say when: the same words from the same person, nearby.
    expect(callRequestsHeard(once, [{ ...untimed, at: 140 }])).toBe(once);
    // The same words said again later are asked again.
    const later = callRequestsHeard(once, [{ ...said, at: 300, time: "00:09:00" }]);
    expect(later.list.map((entry) => entry.at)).toEqual([10, 300]);
    const untimedOnce = callRequestsHeard(NO_CALL_REQUESTS, [untimed]);
    const untimedLater = callRequestsHeard(untimedOnce, [{ ...untimed, at: 20_000 }]);
    expect(untimedLater.list.map((entry) => entry.at)).toEqual([10, 20_000]);
    // Another line where this one was, after the transcript was written again.
    const moved = callRequestsHeard(once, [
      { ...said, time: "00:04:00", quote: "Make slides of the plan." },
    ]);
    expect(moved.list.map((entry) => entry.time)).toEqual(["00:03:00", "00:04:00"]);
  });

  it("keeps a few waiting and skips the rest for good", () => {
    const many = Array.from({ length: CALL_REQUESTS_WAITING_MAX + 2 }, (_, index) => heard(index));
    const calls = callRequestsHeard(NO_CALL_REQUESTS, many);
    expect(calls.list.filter((entry) => entry.state === "waiting")).toHaveLength(
      CALL_REQUESTS_WAITING_MAX,
    );
    expect(calls.list.filter((entry) => entry.state === "skipped")).toHaveLength(2);
    // A skipped one heard again stays skipped.
    expect(callRequestsHeard(calls, [heard(CALL_REQUESTS_WAITING_MAX)])).toBe(calls);
  });

  it("counts toward the cap, and as acted on, only the requests it ran", () => {
    let calls = callRequestsHeard(
      NO_CALL_REQUESTS,
      Array.from({ length: CALL_REQUESTS_WAITING_MAX + 4 }, (_, index) => heard(index)),
    );
    calls = callRequestStarted(calls, 0, "box", 1);
    calls = callRequestEnded(calls, 0, "done", 2);
    expect(callRequestsActed(calls)).toBe(1);
    // Those skipped while others waited take no place of the call's twenty.
    expect(callRequestsCapped(calls)).toBe(false);
    for (let at = 100; !callRequestsCapped(calls); at += 1) {
      const next = callRequestNext(calls) ?? heard(at);
      calls = callRequestsHeard(calls, [next]);
      calls = callRequestEnded(callRequestStarted(calls, next.at, "box", 3), next.at, "done", 4);
    }
    expect(callRequestsActed(calls)).toBe(CALL_REQUESTS_PER_CALL_MAX);
    expect(callRequestsHeard(calls, [heard(9_999)])).toBe(calls);
  });
});

describe("running requests", () => {
  it("runs one at a time, in the order they were said", () => {
    let calls = callRequestsHeard(NO_CALL_REQUESTS, [heard(10), heard(20)]);
    expect(callRequestNext(calls)?.at).toBe(10);
    calls = callRequestStarted(calls, 10, "box", 1_000);
    expect(calls.boxId).toBe("box");
    expect(callRequestNext(calls)).toBeUndefined();
    expect(callRequestShown(calls)?.at).toBe(10);
    calls = callRequestEnded(calls, 10, "done", 2_000);
    expect(callRequestNext(calls)?.at).toBe(20);
    // The one that finished shows, with its Undo, until the next starts or it is put away.
    expect(callRequestShown(calls)).toMatchObject({ at: 10, state: "done" });
    expect(callRequestShown({ ...calls, hidden: 10 })).toBeUndefined();
  });

  it("drops what waits once acting is off, and never runs it later", () => {
    const calls = callRequestStarted(
      callRequestsHeard(NO_CALL_REQUESTS, [heard(10), heard(20)]),
      10,
      "box",
      0,
    );
    const dropped = callRequestsDropped(calls);
    expect(dropped.list.map((entry) => entry.state)).toEqual(["running", "skipped"]);
    expect(callRequestNext(callRequestEnded(dropped, 10, "stopped", 1))).toBeUndefined();
    expect(callRequestsDropped(dropped)).toBe(dropped);
  });

  it("ends a request once its box is idle after running, or never ran it in time", () => {
    const entry = { ...heard(10), state: "running" as const, startedAt: 1_000 };
    const idle = { entry, boxRunning: false, seenRunning: false };
    expect(callRequestOver({ ...idle, boxRunning: true, seenRunning: true, now: 1_500 })).toBe(
      false,
    );
    expect(callRequestOver({ ...idle, seenRunning: true, now: 1_500 })).toBe(true);
    expect(callRequestOver({ ...idle, now: 1_500 })).toBe(false);
    expect(callRequestOver({ ...idle, now: 1_000 + CALL_REQUEST_START_GRACE_MS })).toBe(true);
  });
});
