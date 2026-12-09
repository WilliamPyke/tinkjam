import type { ScribeMeeting, ScribeSession } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_CALL_WAIT_MS,
  type BoardCallWatch,
  NO_CALL_WATCH,
  boardCallOffered,
  boardCallWatch,
  boardMeetingBlocked,
  boardMeetingLine,
  boardSectionMeetingOf,
} from "./boardMeetings.logic";

const meeting = (fields: Partial<ScribeMeeting> = {}): ScribeMeeting => ({
  meetingId: "m1",
  title: "Pricing sync",
  date: "2026-08-12",
  started: "2026-08-12T14:30:00-04:00",
  participants: [],
  enhanced: false,
  finished: false,
  ...fields,
});
const recording = (of: ScribeMeeting | null = meeting()): ScribeSession => ({
  found: true,
  recording: true,
  meeting: of,
});
const idle = (of: ScribeMeeting | null): ScribeSession => ({
  found: true,
  recording: false,
  meeting: of,
});
const NONE: ReadonlySet<string> = new Set();

/** What a page offers as it sees each state in turn, a minute apart. */
const watched = (
  states: ReadonlyArray<ScribeSession>,
  offered: ReadonlySet<string> = NONE,
  from: BoardCallWatch = NO_CALL_WATCH,
) => {
  let watch = from;
  return states.map((state, index) => {
    const step = boardCallWatch(watch, state, index * 60_000, offered);
    watch = step.watch;
    return step.offer?.title ?? null;
  });
};

describe("boardCallWatch", () => {
  const done = meeting({ finished: true });
  const enhanced = meeting({ finished: true, enhanced: true });

  it("offers a call it saw end, once its enhanced note is there", () => {
    expect(watched([recording(), idle(done), idle(done), idle(enhanced), idle(enhanced)])).toEqual([
      null,
      null,
      null,
      "Pricing sync",
      null,
    ]);
    // Enhanced by the time it is seen to have ended.
    expect(watched([recording(), idle(enhanced)])).toEqual([null, "Pricing sync"]);
  });

  it("offers nothing for a call that was over when the page opened", () => {
    expect(watched([idle(enhanced), idle(enhanced)])).toEqual([null, null]);
    expect(watched([{ found: false, recording: false, meeting: null }])).toEqual([null]);
  });

  it("offers nothing while the call records, or once it is picked back up", () => {
    expect(watched([recording(), recording(enhanced), recording()])).toEqual([null, null, null]);
    expect(watched([recording(), idle(done), recording(), idle(done), idle(enhanced)])).toEqual([
      null,
      null,
      null,
      null,
      "Pricing sync",
    ]);
  });

  it("offers a call once per browser", () => {
    expect(watched([recording(), idle(enhanced)], new Set(["m1"]))).toEqual([null, null]);
  });

  it("takes the call's name from where Scribe says it ended, when its files named none at first", () => {
    expect(watched([recording(null), idle(meeting({ title: "Renamed", enhanced: true }))])).toEqual(
      [null, "Renamed"],
    );
  });

  it("offers nothing for another call's note, a dictation, or a note that comes too late", () => {
    const other = meeting({ meetingId: "m2", title: "Standup", enhanced: true, finished: true });
    // Another call was the last to end: not the one that was seen recording.
    expect(watched([recording(), idle(other)])).toEqual([null, null]);
    // The call ended, then something that is no call went on.
    expect(watched([recording(), idle(done), idle(null), idle(other), idle(enhanced)])).toEqual([
      null,
      null,
      null,
      null,
      "Pricing sync",
    ]);
    const late = boardCallWatch(
      { recording: null, ended: { meetingId: "m1", title: "Pricing sync", at: 0 } },
      idle(enhanced),
      BOARD_CALL_WAIT_MS + 1,
      NONE,
    );
    expect(late).toEqual({ watch: NO_CALL_WATCH, offer: null });
  });
});

describe("boardMeetingLine", () => {
  it.each([
    [{ date: "2026-08-12", participants: [] }, "12 Aug 2026"],
    [{ date: "", participants: ["Rosa"] }, "Rosa"],
    [{ date: "2026-01-02", participants: ["Rosa", "Marc"] }, "2 Jan 2026 · Rosa and Marc"],
    [
      { date: "2026-12-31", participants: ["Rosa", "Marc", "Jane", "Bo"] },
      "31 Dec 2026 · Rosa, Marc and 2 more",
    ],
    [{ date: "not a day", participants: [] }, ""],
  ])("says %j as %s", (input, line) => {
    expect(boardMeetingLine(input)).toBe(line);
  });
});

describe("boardMeetingBlocked", () => {
  it("lets only an enhanced meeting onto the board, and says what to do otherwise", () => {
    expect(boardMeetingBlocked({ enhanced: true, finished: true })).toBeNull();
    expect(boardMeetingBlocked({ enhanced: false, finished: true })).toBe(
      "Enhance it in Scribe first",
    );
    expect(boardMeetingBlocked({ enhanced: false, finished: false })).toMatch(/^Still recording/);
  });
});

describe("what this browser remembers", () => {
  it("finds a section's meeting on the board first, and in this browser for an older section", () => {
    const remembered = { meetingId: "m1", title: "Pricing sync" };
    const kept = { text: "Standup, 12 Aug 2026", meetingId: "m2" };
    expect(boardSectionMeetingOf(kept, remembered)).toEqual({
      meetingId: "m2",
      title: "Standup, 12 Aug 2026",
    });
    expect(boardSectionMeetingOf({ ...kept, text: " " }, undefined)?.title).toBe("Meeting");
    expect(boardSectionMeetingOf({ text: "Older" }, remembered)).toEqual(remembered);
    expect(boardSectionMeetingOf({ text: "Hand-made" }, undefined)).toBeNull();
  });

  it("keeps the calls it offered, newest last", () => {
    expect(boardCallOffered(["a", "b"], "a")).toEqual(["b", "a"]);
    const many = Array.from({ length: 250 }, (_, index) => `m${index}`).reduce(
      (kept: ReadonlyArray<string>, id) => boardCallOffered(kept, id),
      [],
    );
    expect(many).toHaveLength(200);
    expect(many.at(-1)).toBe("m249");
  });
});
