import type { RoomBoardNote } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { type LiveNotesStored, liveNotesKept, liveNotesStart } from "./boardLiveNotes.logic";
import {
  MEETING_NOTES_BUSY_TRIES,
  meetingNotesBoard,
  meetingNotesNext,
  meetingNotesStart,
} from "./boardMeetingNotes.logic";

const MEETING = "0192f3a1-0000-7000-8000-000000000000";
const section = (id: string, meetingId?: string): RoomBoardNote => ({
  id,
  text: "Notes: Pricing sync",
  x: 0,
  y: 0,
  section: true,
  ...(meetingId === undefined ? {} : { meetingId }),
});
const run = (over: Partial<NonNullable<LiveNotesStored["run"]>> = {}) => ({
  ...liveNotesKept(
    liveNotesStart({ meetingId: MEETING, title: "Pricing sync", sectionId: "s1", now: 1 }),
  )!,
  from: 1_200,
  written: { c: { kind: "point" as const, text: "Ship it" } },
  ...over,
});

describe("meetingNotesStart", () => {
  it.each([
    [
      "carries on where live notes stopped",
      { on: true, run: run({ stopped: "stopped" }) },
      [section("s1", MEETING)],
      { kind: "continue", from: 1_200 },
    ],
    [
      "carries on after live notes ended, which reads nothing new when the call is done",
      { on: false, run: run({ stopped: "ended" }) },
      [section("s1", MEETING)],
      { kind: "continue", from: 1_200 },
    ],
    [
      "carries on a run left going in a browser where live notes are off",
      { on: false, run: run() },
      [section("s1", MEETING)],
      { kind: "continue", from: 1_200 },
    ],
    [
      "leaves a call to live notes still running on it",
      { on: true, run: run() },
      [section("s1", MEETING)],
      { kind: "live", sectionId: "s1" },
    ],
    [
      "shows a section of the call made another way",
      { on: false, run: null },
      [section("old", MEETING)],
      { kind: "there", sectionId: "old" },
    ],
    [
      "starts a new section when live notes' section is gone",
      { on: true, run: run({ stopped: "ended" }) },
      [],
      { kind: "new" },
    ],
    [
      "starts a new section when live notes ran for another call",
      { on: true, run: run({ meetingId: "0192f3a1-0000-7000-8000-000000000001" }) },
      [section("s1", "0192f3a1-0000-7000-8000-000000000001")],
      { kind: "new" },
    ],
  ] as const)("%s", (_name, stored, notes, expected) => {
    const start = meetingNotesStart({ stored, meetingId: MEETING, board: { notes } });
    expect(start.kind === "continue" ? { kind: start.kind, from: start.run.from } : start).toEqual(
      expected,
    );
  });

  it("carries on with the cards live notes wrote, as a run that is not asking", () => {
    const start = meetingNotesStart({
      stored: { on: false, run: run({ stopped: "stopped" }) },
      meetingId: MEETING,
      board: { notes: [section("s1", MEETING)] },
    });
    expect(start).toMatchObject({
      kind: "continue",
      run: { sectionId: "s1", written: { c: { text: "Ship it" } }, asking: false },
    });
  });
});

describe("meetingNotesNext", () => {
  const next = (over: Partial<Parameters<typeof meetingNotesNext>[0]>) =>
    meetingNotesNext({
      answer: "updated",
      from: 0,
      next: 60_000,
      sectionGone: false,
      busyTries: 0,
      parts: 1,
      ...over,
    });

  it("reads on until a part finds nothing left", () => {
    expect(next({})).toEqual({ kind: "ask" });
    expect(next({ answer: "quiet" })).toEqual({ kind: "end", why: "done" });
    // A part that read nothing more never asks again.
    expect(next({ from: 500, next: 500 })).toEqual({ kind: "end", why: "done" });
    expect(next({ parts: 100 })).toEqual({ kind: "end", why: "done" });
    expect(next({ sectionGone: true })).toEqual({ kind: "end", why: "section_gone" });
  });

  it("waits while the agent is busy, then gives up", () => {
    expect(next({ answer: "busy" })).toEqual({ kind: "wait" });
    expect(next({ answer: "busy", busyTries: MEETING_NOTES_BUSY_TRIES - 1 })).toEqual({
      kind: "end",
      why: "busy",
    });
  });

  it.each(["failed", "offline", "unavailable", "no_meeting"] as const)("ends on %s", (answer) => {
    expect(next({ answer })).toEqual({ kind: "end", why: answer });
  });
});

describe("meetingNotesBoard", () => {
  it("shows what the last part wrote before the board does", () => {
    const board = { notes: [section("s1", MEETING), { id: "a", text: "Old", x: 0, y: 0 }] };
    expect(meetingNotesBoard(board, null)).toBe(board);
    const wrote = meetingNotesBoard(board, {
      puts: [{ id: "b", text: "New", x: 0, y: 0 }],
      removes: ["a"],
      section: { ...section("s1", MEETING), size: { w: 900, h: 900 } },
    });
    expect(wrote.notes.map((note) => [note.id, note.size?.w])).toEqual([
      ["b", undefined],
      ["s1", 900],
    ]);
  });
});
