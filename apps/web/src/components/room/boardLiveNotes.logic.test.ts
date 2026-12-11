import { GuestId, type RoomBoardNote, type ScribeSession } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  LIVE_NOTES_EVERY_MS,
  LIVE_NOTES_FINAL_EVERY_MS,
  LIVE_NOTES_FINAL_TRIES,
  LIVE_NOTES_MAX_MS,
  LIVE_NOTES_RETRY_MS,
  type LiveNotesRun,
  liveNotesAgentSteps,
  liveNotesAnswered,
  liveNotesAsking,
  liveNotesChanges,
  liveNotesNext,
  liveNotesOutgoing,
  liveNotesRecording,
  liveNotesSection,
  liveNotesStart,
  liveNotesToStart,
} from "./boardLiveNotes.logic";

const me = GuestId.make("me");
const ada = GuestId.make("ada");
const meetingId = "0192f3a1-0000-7000-8000-000000000001";
const section = {
  ...liveNotesSection({ id: "s", title: "Pricing sync", meetingId, viewer: me, older: false }),
  x: 1000,
  y: 0,
};
const card = (
  id: string,
  text: string,
  at: { x: number; y: number },
  more: Partial<RoomBoardNote> = {},
): RoomBoardNote => ({
  id,
  text,
  ...at,
  guestId: me,
  ...more,
});
const started = liveNotesStart({ meetingId, title: "Pricing sync", sectionId: "s", now: 0 });
const ids = () => {
  let next = 0;
  return () => `new-${(next += 1)}`;
};

describe("liveNotesNext", () => {
  const look = (run: LiveNotesRun, now: number, recording: boolean | undefined = true) =>
    liveNotesNext(run, { now, recording, sectionThere: true });

  it("asks at once, then at most every interval, and never while an update is on its way", () => {
    expect(look(started, 0)).toEqual({ kind: "ask", final: false });
    const asking = liveNotesAsking(started, 0, false);
    expect(look(asking, LIVE_NOTES_EVERY_MS * 5)).toEqual({ kind: "wait" });
    const answered = { ...asking, asking: false };
    expect(look(answered, LIVE_NOTES_EVERY_MS - 1)).toEqual({ kind: "wait" });
    expect(look(answered, LIVE_NOTES_EVERY_MS)).toEqual({ kind: "ask", final: false });
    // Not knowing whether Scribe records yet is not the call ending.
    expect(look(answered, LIVE_NOTES_EVERY_MS, undefined)).toEqual({ kind: "ask", final: false });
  });

  it("tries again soon after an update skipped for little talk or a busy agent", () => {
    const asked = liveNotesAsking(started, 0, false);
    for (const status of ["quiet", "busy"] as const) {
      const skipped = liveNotesAnswered(asked, {
        kind: "answer",
        result: { status, next: 0 },
        changes: null,
        now: 300,
      });
      expect(look(skipped, 300 + LIVE_NOTES_RETRY_MS - 1)).toEqual({ kind: "wait" });
      expect(look(skipped, 300 + LIVE_NOTES_RETRY_MS)).toEqual({ kind: "ask", final: false });
    }
    // One that ran the agent waits the whole interval, a failed one too.
    for (const status of ["updated", "failed"] as const) {
      const ran = liveNotesAnswered(asked, {
        kind: "answer",
        result: { status, next: 0 },
        changes: { puts: [], removes: [], section: null, written: {}, leftOut: 0 },
        now: 300,
      });
      expect(look(ran, 300 + LIVE_NOTES_RETRY_MS)).toEqual({ kind: "wait" });
      expect(look(ran, LIVE_NOTES_EVERY_MS)).toEqual({ kind: "ask", final: false });
    }
  });

  it("makes one last update when the call ends, tries it again a few times, then stops", () => {
    const answered = { ...liveNotesAsking(started, 0, false), asking: false };
    expect(look(answered, 10, false)).toEqual({ kind: "ask", final: true });
    let run = { ...liveNotesAsking(answered, 10, true), asking: false };
    expect(look(run, 20, false)).toEqual({ kind: "wait" });
    // A last update skipped while the agent is busy is tried again a minute later, not soon.
    run = liveNotesAnswered(
      { ...run, asking: true },
      { kind: "answer", result: { status: "busy", next: 0 }, changes: null, now: 20 },
    );
    expect(look(run, 10 + LIVE_NOTES_EVERY_MS, false)).toEqual({ kind: "wait" });
    for (let tries = 1; tries < LIVE_NOTES_FINAL_TRIES; tries += 1) {
      const at = 10 + tries * LIVE_NOTES_FINAL_EVERY_MS;
      expect(look(run, at - 1, false)).toEqual({ kind: "wait" });
      expect(look(run, at, false)).toEqual({ kind: "ask", final: true });
      run = { ...liveNotesAsking(run, at, true), asking: false };
    }
    expect(look(run, LIVE_NOTES_FINAL_EVERY_MS * 10, false)).toEqual({
      kind: "stop",
      why: "ended",
    });
  });

  it("stops when the section is gone, after the hard cap, and never asks once stopped", () => {
    expect(liveNotesNext(started, { now: 0, recording: true, sectionThere: false })).toEqual({
      kind: "stop",
      why: "section_gone",
    });
    expect(look(started, LIVE_NOTES_MAX_MS)).toEqual({ kind: "stop", why: "cap" });
    expect(look({ ...started, stopped: "stopped" }, LIVE_NOTES_EVERY_MS * 2)).toEqual({
      kind: "wait",
    });
  });
});

describe("liveNotesRecording and liveNotesToStart", () => {
  const session = (recording: boolean, id: string | null): ScribeSession => ({
    found: true,
    recording,
    meeting:
      id === null
        ? null
        : {
            meetingId: id,
            title: "",
            date: "",
            started: "",
            participants: [],
            enhanced: false,
            finished: false,
          },
  });

  it("tells a call that ended from one that cannot be told yet", () => {
    expect(liveNotesRecording(null, meetingId)).toBeUndefined();
    expect(liveNotesRecording(session(true, null), meetingId)).toBeUndefined();
    expect(liveNotesRecording(session(true, meetingId), meetingId)).toBe(true);
    expect(liveNotesRecording(session(true, "other"), meetingId)).toBe(false);
    expect(liveNotesRecording(session(false, meetingId), meetingId)).toBe(false);
  });

  it("starts on a call Scribe records unless live notes already ran for it", () => {
    const call = { meetingId, title: "Pricing sync" };
    expect(liveNotesToStart(null, call)).toEqual(call);
    expect(liveNotesToStart(null, null)).toBeNull();
    expect(liveNotesToStart({ meetingId }, call)).toBeNull();
    expect(liveNotesToStart({ meetingId: "older" }, call)).toEqual(call);
  });
});

describe("liveNotesOutgoing", () => {
  it("sends only the words live notes wrote, of cards still theirs in the section", () => {
    const run: LiveNotesRun = {
      ...started,
      written: {
        a: { kind: "decision", text: "Keep the free plan" },
        b: { kind: "task", text: "Marc: write the page" },
        c: { kind: "point", text: "Launch in May" },
        d: { kind: "question", text: "Seats?" },
      },
    };
    const board = {
      notes: [
        section,
        card("a", "Keep the free plan", { x: 1040, y: 80 }),
        // Someone changed it: theirs now.
        card("b", "Marc: write the page by Friday", { x: 1040, y: 260 }, { kind: "task" }),
        // Moved out of the section.
        card("c", "Launch in May", { x: 0, y: 0 }),
        // Someone else's card in the section, and elsewhere on the board.
        card("e", "Ada's private idea", { x: 1300, y: 80 }, { guestId: ada }),
        card("f", "Budget is secret", { x: 0, y: 400 }, { guestId: ada }),
      ],
    };
    const { notes, cardOf } = liveNotesOutgoing(run, board);
    expect(notes).toEqual([{ id: "c1", kind: "decision", text: "Keep the free plan" }]);
    expect(cardOf).toEqual({ c1: "a" });
    expect(JSON.stringify(notes)).not.toMatch(/Ada|Budget|Friday|May/);
  });
});

describe("liveNotesChanges", () => {
  const run: LiveNotesRun = {
    ...started,
    written: {
      a: { kind: "decision", text: "Keep the free plan" },
      b: { kind: "point", text: "Launch in May" },
    },
  };
  const board = {
    notes: [
      section,
      card("a", "Keep the free plan", { x: 1032, y: 72 }, { color: "green" }),
      card("b", "Launch in May", { x: 1032, y: 240 }),
      card("e", "Ada's card", { x: 1250, y: 72 }, { guestId: ada }),
    ],
  };
  const changed = (notes: Parameters<typeof liveNotesChanges>[0]["notes"], cardsLeft = 100) =>
    liveNotesChanges({
      run,
      board,
      notes,
      cardOf: { c1: "a", c2: "b" },
      viewer: me,
      older: false,
      cardsLeft,
      newId: ids(),
    });

  it("edits the cards it kept, adds new ones, removes what it merged, and lays them out in columns", () => {
    const result = changed([
      { id: "c1", kind: "decision", text: "Keep the free plan for everyone" },
      { kind: "task", text: "Marc: write the pricing page" },
      { kind: "question", text: "Charge for seats?" },
    ]);
    expect(result?.removes).toEqual(["b"]);
    const byId = new Map(result?.puts.map((note) => [note.id, note]));
    expect(byId.get("a")).toMatchObject({
      text: "Keep the free plan for everyone",
      color: "green",
    });
    expect(byId.get("new-1")).toMatchObject({ kind: "task", guestId: me });
    expect(byId.get("new-2")).toMatchObject({ text: "Charge for seats?", color: "purple" });
    // A column a kind, left to right, inside the section and around Ada's card.
    const xs = ["a", "new-1", "new-2"].map((id) => byId.get(id)?.x ?? 0);
    expect(xs[0]).toBeLessThan(xs[1] ?? 0);
    expect(xs[1]).toBeLessThan(xs[2] ?? 0);
    expect(result?.puts.some((note) => note.id === "e")).toBe(false);
    for (const note of result?.puts ?? []) {
      expect(note.x).toBeGreaterThanOrEqual(section.x);
      const overAda =
        note.x < 1250 + 192 && 1250 < note.x + 192 && note.y < 72 + 144 && 72 < note.y + 144;
      expect(overAda).toBe(false);
    }
    expect(result?.written).toEqual({
      a: { kind: "decision", text: "Keep the free plan for everyone" },
      "new-1": { kind: "task", text: "Marc: write the pricing page" },
      "new-2": { kind: "question", text: "Charge for seats?" },
    });
    // The agent's cursor goes to what it reworded and added, in layout order; a card it only
    // moved is not one of them.
    const moved = card("m", "Moved only", { x: 1032, y: 400 });
    const puts = [...(result?.puts ?? []), { ...moved, y: 600 }];
    expect(liveNotesAgentSteps("thread", { notes: [...board.notes, moved] }, puts)).toEqual([
      { boxId: "thread", kind: "changed", ref: "note:a" },
      { boxId: "thread", kind: "added", ref: "note:new-1" },
      { boxId: "thread", kind: "added", ref: "note:new-2" },
    ]);
  });

  it("leaves alone a card someone changed while the update ran, and adds no more than fit", () => {
    const edited = {
      notes: board.notes.map((note) => (note.id === "a" ? { ...note, text: "Ada's words" } : note)),
    };
    const result = liveNotesChanges({
      run,
      board: edited,
      notes: [
        { id: "c1", kind: "decision", text: "Keep the free plan for everyone" },
        { kind: "point", text: "One" },
        { kind: "point", text: "Two" },
      ],
      cardOf: { c1: "a", c2: "b" },
      viewer: me,
      older: false,
      cardsLeft: 1,
      newId: ids(),
    });
    expect(result?.puts.some((note) => note.id === "a")).toBe(false);
    expect(result?.removes).toEqual(["b"]);
    expect(result?.puts.filter((note) => note.id.startsWith("new-"))).toHaveLength(1);
    expect(result?.leftOut).toBe(1);
  });

  it("writes nothing when nothing changed, and nothing at all once the section is gone", () => {
    const same = changed([
      { id: "c1", kind: "decision", text: "Keep the free plan" },
      { id: "c2", kind: "point", text: "Launch in May" },
    ]);
    expect(same?.removes).toEqual([]);
    expect(same?.section).toBeNull();
    expect(
      liveNotesChanges({
        run,
        board: { notes: board.notes.filter((note) => note.id !== "s") },
        notes: [],
        cardOf: {},
        viewer: me,
        older: false,
        cardsLeft: 10,
        newId: ids(),
      }),
    ).toBeNull();
  });
});

describe("liveNotesAnswered", () => {
  const asked = liveNotesAsking({ ...started, from: 120 }, 0, false);

  it("moves on through the transcript only as far as an update read", () => {
    const changes = { puts: [], removes: [], section: null, written: {}, leftOut: 0 };
    const updated = liveNotesAnswered(asked, {
      kind: "answer",
      result: { status: "updated", next: 900 },
      changes,
      now: 5,
    });
    expect(updated).toMatchObject({ from: 900, updatedAt: 5, asking: false, problem: null });
    const quiet = liveNotesAnswered(asked, {
      kind: "answer",
      result: { status: "quiet", next: 120 },
      changes: null,
      now: 5,
    });
    expect(quiet).toMatchObject({ from: 120, updatedAt: null, stopped: null });
    expect(liveNotesAnswered(asked, { kind: "offline" })).toMatchObject({
      from: 120,
      problem: "offline",
      asking: false,
    });
  });

  it("says why an update was skipped, and stops for good reasons only", () => {
    const answer = (status: "busy" | "failed" | "unavailable" | "no_meeting") =>
      liveNotesAnswered(asked, {
        kind: "answer",
        result: { status, next: 120 },
        changes: null,
        now: 5,
      });
    expect(answer("busy")).toMatchObject({ problem: "busy", stopped: null });
    expect(answer("failed")).toMatchObject({ problem: "failed", stopped: null });
    expect(answer("unavailable").stopped).toBe("unavailable");
    expect(answer("no_meeting").stopped).toBe("no_meeting");
    // The last update of an ended call that read what was left ends live notes for it.
    const last = liveNotesAsking(started, 0, true);
    expect(
      liveNotesAnswered(last, {
        kind: "answer",
        result: { status: "quiet", next: 0 },
        changes: null,
        now: 5,
      }).stopped,
    ).toBe("ended");
  });
});
