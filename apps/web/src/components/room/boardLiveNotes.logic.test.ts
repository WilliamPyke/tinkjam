import {
  GuestId,
  type RoomBoardNote,
  SCRIBE_LIVE_NOTES_MAX,
  type ScribeSession,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  LIVE_NOTES_EVERY_MS,
  LIVE_NOTES_FAILS_SHOWN,
  LIVE_NOTES_FINAL_EVERY_MS,
  LIVE_NOTES_FINAL_TRIES,
  LIVE_NOTES_GIVE_UP_MS,
  LIVE_NOTES_MAX_MS,
  LIVE_NOTES_PAUSE_MS,
  LIVE_NOTES_QUIET_MS,
  LIVE_NOTES_READ_FULL,
  LIVE_NOTES_RETRY_MS,
  type LiveNotesRun,
  liveNotesAgentSteps,
  liveNotesAnotherCall,
  liveNotesAnswered,
  liveNotesAsking,
  liveNotesChanges,
  liveNotesEndedEmpty,
  liveNotesHeardMore,
  liveNotesNext,
  liveNotesNoteTaker,
  liveNotesNothingHeard,
  liveNotesOutgoing,
  liveNotesRecording,
  liveNotesSection,
  liveNotesSeen,
  liveNotesStart,
  liveNotesSuperseded,
  liveNotesToStart,
  liveNotesUnavailable,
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

  it("gives up on an update that never answers, asks again, and drops the late answer", () => {
    const asking = liveNotesAsking(started, 0, false);
    expect(look(asking, LIVE_NOTES_GIVE_UP_MS - 1)).toEqual({ kind: "wait" });
    expect(look(asking, LIVE_NOTES_GIVE_UP_MS)).toEqual({ kind: "ask", final: false });
    const again = liveNotesAsking(asking, LIVE_NOTES_GIVE_UP_MS, false);
    expect(again).toMatchObject({ asking: true, failures: 1, problem: "offline" });
    expect(look(again, LIVE_NOTES_GIVE_UP_MS + 1)).toEqual({ kind: "wait" });
    // The first one's answer, should it come after all, is not the section any more.
    expect(liveNotesSuperseded(again, asking)).toBe(true);
    expect(liveNotesSuperseded(again, again)).toBe(false);
    expect(liveNotesSuperseded(asking, asking)).toBe(false);
    // A Resume clears when it was asked: the update on its way still counts.
    expect(liveNotesSuperseded({ askedAt: null }, asking)).toBe(false);
    // Once the call ended, the last update that never answers still ends as unfinished.
    let last: LiveNotesRun = {
      ...liveNotesSeen(started, false, 0),
      pausedAt: -LIVE_NOTES_PAUSE_MS,
    };
    for (let tries = 0; tries < LIVE_NOTES_FINAL_TRIES; tries += 1) {
      const at = tries * LIVE_NOTES_GIVE_UP_MS;
      expect(look(last, at, false)).toEqual({ kind: "ask", final: true });
      last = liveNotesAsking(last, at, true);
    }
    expect(look(last, LIVE_NOTES_FINAL_TRIES * LIVE_NOTES_GIVE_UP_MS, false)).toEqual({
      kind: "stop",
      why: "unfinished",
    });
  });

  it("tries a minute apart once updates keep failing, and as often as before once one works", () => {
    let run = started;
    for (let fails = 1; fails <= LIVE_NOTES_FAILS_SHOWN; fails += 1) {
      const at = fails * LIVE_NOTES_EVERY_MS;
      expect(look(run, at)).toEqual({ kind: "ask", final: false });
      run = liveNotesAnswered(
        liveNotesAsking(run, at, false),
        fails % 2 === 0
          ? { kind: "offline" }
          : { kind: "answer", result: { status: "failed", next: 0 }, changes: null, now: at },
      );
      expect(run.failures).toBe(fails);
    }
    const failedAt = LIVE_NOTES_FAILS_SHOWN * LIVE_NOTES_EVERY_MS;
    expect(look(run, failedAt + LIVE_NOTES_EVERY_MS)).toEqual({ kind: "wait" });
    expect(look(run, failedAt + LIVE_NOTES_FINAL_EVERY_MS)).toEqual({ kind: "ask", final: false });
    // A busy agent or too little talk is no failure, and one that works clears them.
    for (const status of ["updated", "quiet", "busy"] as const) {
      const worked = liveNotesAnswered(liveNotesAsking(run, failedAt, false), {
        kind: "answer",
        result: { status, next: 0 },
        changes: { puts: [], removes: [], section: null, written: {}, leftOut: 0 },
        now: failedAt,
      });
      expect(worked.failures).toBe(0);
    }
  });

  it("makes the last update of a call at once when Scribe records another, before that one's notes start", () => {
    const next = { meetingId: "next-call", title: "Standup" };
    // Mid-call, with transcript still unread: the new call waits for this run.
    const run = { ...liveNotesAsking(started, 0, false), asking: false, from: 900 };
    expect(liveNotesAnotherCall(run, next)).toBe(true);
    expect(liveNotesToStart(run, next)).toBeNull();
    const seen = liveNotesSeen(run, false, 1_000);
    const another = { now: 1_000, recording: false, sectionThere: true, another: true };
    // No wait for a pause to count as the end, nor for the interval.
    expect(liveNotesNext(seen, another)).toEqual({ kind: "ask", final: true });
    const asked = liveNotesAsking(seen, 1_000, true);
    expect(liveNotesNext(asked, another)).toEqual({ kind: "wait" });
    expect(liveNotesToStart(asked, next)).toBeNull();
    const done = liveNotesAnswered(asked, {
      kind: "answer",
      result: { status: "updated", next: 1_400 },
      changes: { puts: [], removes: [], section: null, written: {}, leftOut: 0 },
      now: 2_000,
    });
    expect(done.stopped).toBe("ended");
    expect(liveNotesAnotherCall(done, next)).toBe(false);
    expect(liveNotesToStart(done, next)).toEqual(next);
    // One that did not work is not tried for a minute while the new call goes without notes.
    const busy = liveNotesAnswered(asked, {
      kind: "answer",
      result: { status: "busy", next: 900 },
      changes: null,
      now: 2_000,
    });
    expect(liveNotesNext(busy, { ...another, now: 2_000 })).toEqual({
      kind: "stop",
      why: "unfinished",
    });
    // A long backlog is read to its end, part by part.
    const part = liveNotesAnswered(asked, {
      kind: "answer",
      result: { status: "updated", next: 900 + LIVE_NOTES_READ_FULL },
      changes: { puts: [], removes: [], section: null, written: {}, leftOut: 0 },
      now: 2_000,
    });
    expect(liveNotesNext(part, { ...another, now: 2_000 })).toEqual({ kind: "ask", final: true });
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

  it("looks again as soon as Scribe hears more, still at most once each interval", () => {
    const answered = liveNotesAnswered(liveNotesAsking(started, 0, false), {
      kind: "answer",
      result: { status: "updated", next: 640 },
      changes: { puts: [], removes: [], section: null, written: {}, leftOut: 0 },
      now: 0,
    });
    expect(liveNotesHeardMore(answered, 640)).toBe(false);
    expect(liveNotesHeardMore(answered, undefined)).toBe(false);
    expect(liveNotesHeardMore(null, 900)).toBe(false);
    expect(liveNotesHeardMore(answered, 641)).toBe(true);
    // A look that more was heard is still kept to the interval.
    expect(look(answered, LIVE_NOTES_EVERY_MS - 1)).toEqual({ kind: "wait" });
    expect(look(answered, LIVE_NOTES_EVERY_MS)).toEqual({ kind: "ask", final: false });
  });

  it("makes one last update once the call ended, tries it again a few times, then stops unfinished", () => {
    const asked = { ...liveNotesAsking(started, 0, false), asking: false };
    // A short pause in Scribe is not the end of the call: updates go on as they were.
    const paused = liveNotesSeen(asked, false, 10 - LIVE_NOTES_PAUSE_MS);
    expect(paused.pausedAt).toBe(10 - LIVE_NOTES_PAUSE_MS);
    expect(liveNotesSeen(paused, false, 5)).toBe(paused);
    expect(look(paused, 9, false)).toEqual({ kind: "wait" });
    expect(look({ ...paused, pausedAt: 0 }, LIVE_NOTES_EVERY_MS, false)).toEqual({
      kind: "ask",
      final: false,
    });
    const answered = paused;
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
    // Never read to the end: its notes are not done, and the bar does not say they are.
    expect(look(run, LIVE_NOTES_FINAL_EVERY_MS * 10, false)).toEqual({
      kind: "stop",
      why: "unfinished",
    });
  });

  it("goes on when Scribe records the same call again, even after its last update", () => {
    const paused = liveNotesSeen(started, false, 0);
    const back = liveNotesSeen({ ...paused, finalTries: 1 }, true, 50);
    expect(back).toMatchObject({ pausedAt: null, finalTries: 0, stopped: null });
    expect(liveNotesSeen(back, true, 60)).toBe(back);
    for (const why of ["ended", "unfinished"] as const) {
      const reopened = liveNotesSeen({ ...started, stopped: why, finalTries: 2 }, true, 70);
      expect(reopened).toMatchObject({ stopped: null, finalTries: 0, pausedAt: null });
      expect(look(reopened, 70)).toEqual({ kind: "ask", final: false });
    }
    // A Stop holds, and a call that cannot be told yet changes nothing.
    const stopped = { ...started, stopped: "stopped" as const };
    expect(liveNotesSeen(stopped, true, 70)).toBe(stopped);
    expect(liveNotesSeen(paused, undefined, 70)).toBe(paused);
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

  it("gives the note-taker's name on one line, cut to fit", () => {
    expect(liveNotesNoteTaker(undefined)).toBeUndefined();
    expect(liveNotesNoteTaker("  \n ")).toBeUndefined();
    expect(liveNotesNoteTaker(" Bea\nMorgan ")).toBe("Bea Morgan");
    expect(liveNotesNoteTaker("B".repeat(120))).toBe("B".repeat(80));
  });

  it("tells a call that ended from one that cannot be told yet", () => {
    expect(liveNotesRecording(null, meetingId)).toBeUndefined();
    expect(liveNotesRecording(session(true, null), meetingId)).toBeUndefined();
    expect(liveNotesRecording(session(true, meetingId), meetingId)).toBe(true);
    expect(liveNotesRecording(session(true, "other"), meetingId)).toBe(false);
    expect(liveNotesRecording(session(false, meetingId), meetingId)).toBe(false);
  });

  it("carries the read position and requests over to a new section for the same call", () => {
    const calls = { boxId: "box", list: [] };
    const before = { ...started, from: 900, stopped: "section_gone" as const, calls };
    const again = liveNotesStart({
      meetingId,
      title: "Pricing sync",
      sectionId: "s2",
      now: 5,
      previous: before,
    });
    expect(again).toMatchObject({ sectionId: "s2", from: 900, calls, stopped: null, written: {} });
    const other = liveNotesStart({
      meetingId: "another",
      title: "Standup",
      sectionId: "s3",
      now: 5,
      previous: before,
    });
    expect(other.from).toBe(0);
    expect(other.calls).toBeUndefined();
  });

  it("starts on a call Scribe records unless live notes already ran for it", () => {
    const call = { meetingId, title: "Pricing sync" };
    expect(liveNotesToStart(null, call)).toEqual(call);
    expect(liveNotesToStart(null, null)).toBeNull();
    expect(liveNotesToStart({ meetingId, stopped: null }, call)).toBeNull();
    expect(liveNotesToStart({ meetingId, stopped: "stopped" }, call)).toBeNull();
    expect(liveNotesToStart({ meetingId: "older", stopped: "ended" }, call)).toEqual(call);
    expect(liveNotesToStart({ meetingId: "older", stopped: "stopped" }, call)).toEqual(call);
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
        g: { kind: "task", text: "Task g" },
        h: { kind: "task", text: "Task h" },
        i: { kind: "task", text: "Task i" },
        j: { kind: "task", text: "Task j" },
        k: { kind: "point", text: "Point k" },
        l: { kind: "point", text: "Point l" },
      },
    };
    const board = {
      notes: [
        section,
        card("a", "Keep the free plan", { x: 1040, y: 80 }, { color: "green" }),
        // Someone changed it: theirs now.
        card("b", "Marc: write the page by Friday", { x: 1040, y: 260 }, { kind: "task" }),
        // Moved out of the section.
        card("c", "Launch in May", { x: 0, y: 0 }),
        // Someone took it over without changing its words: assigned, started, due, done,
        // recoloured, or named someone in it.
        card("g", "Task g", { x: 1040, y: 440 }, { kind: "task", assignee: { guestId: ada } }),
        card("h", "Task h", { x: 1040, y: 600 }, { kind: "task", status: "doing" }),
        card("i", "Task i", { x: 1300, y: 260 }, { kind: "task", due: "2026-12-12" }),
        card("j", "Task j", { x: 1300, y: 440 }, { kind: "task", done: false }),
        card("k", "Point k", { x: 1300, y: 600 }, { color: "yellow" }),
        card("l", "Point l", { x: 1560, y: 80 }, { mentions: [{ guestId: ada, name: "Ada" }] }),
        // Someone else's card in the section, and elsewhere on the board.
        card("e", "Ada's private idea", { x: 1300, y: 80 }, { guestId: ada }),
        card("f", "Budget is secret", { x: 0, y: 400 }, { guestId: ada }),
      ],
    };
    const { notes, cardOf } = liveNotesOutgoing(run, board);
    expect(notes).toEqual([{ id: "c1", kind: "decision", text: "Keep the free plan" }]);
    expect(cardOf).toEqual({ c1: "a" });
    expect(JSON.stringify(notes)).not.toMatch(/Ada|Budget|Friday|May|Task|Point/);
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

  it("edits the cards it kept, adds new ones, keeps what the update left out, and lays them out in columns", () => {
    const result = changed([
      { id: "c1", kind: "decision", text: "Keep the free plan for everyone" },
      { kind: "task", text: "Marc: write the pricing page" },
      { kind: "question", text: "Charge for seats?" },
    ]);
    // The point it left out stays, still live notes' own: a slip cannot be told from a merge.
    expect(result?.removes).toEqual([]);
    expect(result?.written.b).toEqual({ kind: "point", text: "Launch in May" });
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
      b: { kind: "point", text: "Launch in May" },
      "new-1": { kind: "task", text: "Marc: write the pricing page" },
      "new-2": { kind: "question", text: "Charge for seats?" },
    });
    // Laid out with the rest, so no new card lands on it.
    const kept = byId.get("b") ?? { x: 1032, y: 240 };
    for (const id of ["a", "new-1", "new-2"]) {
      const note = byId.get(id) ?? { x: -1000, y: -1000 };
      const over =
        note.x < kept.x + 192 &&
        kept.x < note.x + 192 &&
        note.y < kept.y + 144 &&
        kept.y < note.y + 144;
      expect(over).toBe(false);
    }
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
    expect(result?.removes).toEqual([]);
    expect(result?.puts.filter((note) => note.id.startsWith("new-"))).toHaveLength(1);
    expect(result?.leftOut).toBe(1);
  });

  it("stops adding at the section's cap rather than drop the cards it wrote first", () => {
    const written = Object.fromEntries(
      Array.from({ length: SCRIBE_LIVE_NOTES_MAX }, (_, index) => [
        `p${index}`,
        { kind: "point" as const, text: `Point ${index}` },
      ]),
    );
    const full = {
      notes: [
        { ...section, size: { w: 1600, h: 1800 } },
        ...Object.entries(written).map(([id, note], index) =>
          card(id, note.text, { x: 1032 + (index % 4) * 200, y: 72 + Math.floor(index / 4) * 160 }),
        ),
      ],
    };
    const result = liveNotesChanges({
      run: { ...run, written },
      board: full,
      notes: [{ kind: "point", text: "One more" }],
      cardOf: {},
      viewer: me,
      older: false,
      cardsLeft: 100,
      newId: ids(),
    });
    expect(result?.removes).toEqual([]);
    expect(Object.keys(result?.written ?? {})).toHaveLength(SCRIBE_LIVE_NOTES_MAX);
    expect(result?.puts.some((note) => note.text === "One more")).toBe(false);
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
    // A last update that read a whole part has more to read: it asks again, not done yet.
    const full = liveNotesAnswered(liveNotesAsking(started, 0, true), {
      kind: "answer",
      result: { status: "updated", next: LIVE_NOTES_READ_FULL },
      changes: { puts: [], removes: [], section: null, written: {}, leftOut: 0 },
      now: 5,
    });
    expect(full).toMatchObject({ stopped: null, finalTries: 0, from: LIVE_NOTES_READ_FULL });
    expect(
      liveNotesNext(
        { ...full, pausedAt: 0 },
        { now: LIVE_NOTES_PAUSE_MS + 6, recording: false, sectionThere: true },
      ),
    ).toEqual({ kind: "ask", final: true });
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

describe("what live notes say when there is nothing to show", () => {
  it("says Scribe has heard nothing only after a while, and not once anything was heard or read", () => {
    expect(liveNotesNothingHeard(started, 0, LIVE_NOTES_QUIET_MS - 1)).toBe(false);
    expect(liveNotesNothingHeard(started, 0, LIVE_NOTES_QUIET_MS)).toBe(true);
    // An earlier Tinkjam Sync does not say how much Scribe heard: nothing read is all there is.
    expect(liveNotesNothingHeard(started, undefined, LIVE_NOTES_QUIET_MS)).toBe(true);
    expect(liveNotesNothingHeard(started, 40, LIVE_NOTES_QUIET_MS)).toBe(false);
    expect(liveNotesNothingHeard({ ...started, from: 40 }, 0, LIVE_NOTES_QUIET_MS)).toBe(false);
    expect(liveNotesNothingHeard({ ...started, stopped: "stopped" }, 0, LIVE_NOTES_QUIET_MS)).toBe(
      false,
    );
  });

  it("tells a call that ended with no transcript from one that had nothing worth a note", () => {
    expect(liveNotesEndedEmpty({ ...started, stopped: "ended" })).toBe(true);
    expect(liveNotesEndedEmpty({ ...started, stopped: "ended", from: 300 })).toBe(false);
    expect(liveNotesEndedEmpty(started)).toBe(false);
    expect(liveNotesEndedEmpty({ ...started, stopped: "stopped" })).toBe(false);
  });

  it("says why live notes cannot be turned on, the first thing to do first", () => {
    const can = {
      computer: "Studio Mac",
      connected: true,
      takesLiveNotes: true,
      agent: true,
      scribe: true,
    };
    expect(liveNotesUnavailable(can)).toBeNull();
    // Not known yet is not missing.
    expect(liveNotesUnavailable({ ...can, scribe: undefined })).toBeNull();
    expect(liveNotesUnavailable({ ...can, connected: false, takesLiveNotes: false })).toBe(
      "Open Tinkjam Sync on Studio Mac to take live notes.",
    );
    expect(liveNotesUnavailable({ ...can, takesLiveNotes: false, agent: false })).toBe(
      "Update Tinkjam Sync on Studio Mac to take live notes.",
    );
    expect(liveNotesUnavailable({ ...can, agent: false, scribe: false })).toBe(
      "Bring your agent to this board to take live notes.",
    );
    expect(liveNotesUnavailable({ ...can, scribe: false })).toBe(
      "Scribe was not found on Studio Mac. Install Scribe there, or set its folder under Recent.",
    );
    expect(liveNotesUnavailable({ ...can, computer: " ", takesLiveNotes: false })).toBe(
      "Update Tinkjam Sync on your computer to take live notes.",
    );
  });
});
