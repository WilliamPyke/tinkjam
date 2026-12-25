import type { ScribeMeeting, ScribeSession } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_CALL_WAIT_MS,
  BOARD_MEETING_LIVE_EVERY_MS,
  BOARD_MEETING_LIVE_FRESH_MS,
  BOARD_NOTE_TAKER_MS,
  type BoardCallWatch,
  type BoardMeetingLinkView,
  NO_CALL_WATCH,
  boardCallOffered,
  boardCallWatch,
  boardLinkPrompt,
  boardMeetingBadge,
  boardMeetingBlocked,
  boardMeetingLine,
  boardMeetingLiveToSend,
  boardMeetingsOrder,
  boardScribeComputerLine,
  boardSectionMeetingOf,
  boardTrustedSession,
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

  it("offers the call linked to the board once its note is there, even one it never saw end", () => {
    const linked = { meetingId: "m1", title: "Linked" };
    const step = (state: ScribeSession, offered: ReadonlySet<string> = NONE) =>
      boardCallWatch(NO_CALL_WATCH, state, 0, offered, linked).offer?.title ?? null;
    expect(step(idle(enhanced))).toBe("Pricing sync");
    expect(step(idle(meeting({ title: "", enhanced: true, finished: true })))).toBe("Linked");
    expect(step(idle(done))).toBeNull();
    expect(step(recording(enhanced))).toBeNull();
    expect(step(idle(enhanced), new Set(["m1"]))).toBeNull();
    expect(step(idle(meeting({ meetingId: "m2", enhanced: true })))).toBeNull();
  });

  it("offers nothing for a call whose notes went on the board live", () => {
    const live = new Set(["m1"]);
    const linked = { meetingId: "m1", title: "Linked" };
    expect(boardCallWatch(NO_CALL_WATCH, idle(enhanced), 0, NONE, linked, live).offer).toBeNull();
    let watch = NO_CALL_WATCH;
    const offers = [recording(), idle(enhanced)].map((state, index) => {
      const step = boardCallWatch(watch, state, index * 60_000, NONE, null, live);
      watch = step.watch;
      return step.offer;
    });
    expect(offers).toEqual([null, null]);
    // Another call is still offered.
    expect(
      boardCallWatch(NO_CALL_WATCH, idle(enhanced), 0, NONE, linked, new Set(["m2"])).offer?.title,
    ).toBe("Pricing sync");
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
    expect(boardMeetingBlocked({ meetingId: "m1", enhanced: true }, null)).toBeNull();
    expect(boardMeetingBlocked({ meetingId: "m1", enhanced: false }, null)).toBe(
      "Waiting for Scribe's notes",
    );
    expect(boardMeetingBlocked({ meetingId: "m1", enhanced: false }, "m1")).toBe("Recording now");
    // Only the session says a call records: an unclosed transcript of another call does not.
    expect(boardMeetingBlocked({ meetingId: "m2", enhanced: false }, "m1")).toBe(
      "Waiting for Scribe's notes",
    );
  });

  it("lists the call recording now first", () => {
    const calls = [meeting({ meetingId: "a" }), meeting({ meetingId: "b" })];
    expect(boardMeetingsOrder(calls, "b").map((call) => call.meetingId)).toEqual(["b", "a"]);
    expect(boardMeetingsOrder(calls, null)).toBe(calls);
  });
});

describe("what a computer's Scribe is said to do", () => {
  const day = 24 * 60 * 60_000;
  const at = Date.parse("2026-11-23T15:00:00Z");

  it("doubts an earlier Sync that says a call from long ago still records", () => {
    const old = recording(meeting({ started: "2026-11-23T14:00:00Z" }));
    expect(boardTrustedSession(old, false, at + 60_000)).toBe(old);
    expect(boardTrustedSession(old, false, at + 30 * day).recording).toBe(false);
    // A Sync that checks Scribe still runs is believed.
    expect(boardTrustedSession(old, true, at + 30 * day)).toBe(old);
    // Known only by its day, it may have begun late on it.
    const dated = recording(meeting({ started: "", date: "2026-11-23" }));
    expect(boardTrustedSession(dated, false, at + 12 * 60 * 60_000).recording).toBe(true);
    expect(boardTrustedSession(dated, false, at + 2 * day).recording).toBe(false);
  });

  it("names the computer in each state, and never says a call records unless it does", () => {
    const line = (computer: Parameters<typeof boardScribeComputerLine>[1]) =>
      boardScribeComputerLine("Studio Mac", computer);
    expect(line({ kind: "offline" })).toBe("Studio Mac is offline.");
    expect(line({ kind: "outdated" })).toBe(
      "Update Tinkjam Sync on Studio Mac to see its meetings.",
    );
    const ready = { kind: "ready" as const, folder: true, since: null };
    expect(line({ ...ready, session: recording(), since: "2:30 PM" })).toBe(
      'Scribe is recording "Pricing sync" on Studio Mac (since 2:30 PM).',
    );
    expect(line({ ...ready, session: recording(null) })).toBe(
      "Scribe is recording a call on Studio Mac.",
    );
    expect(line({ ...ready, session: idle(meeting()) })).toBe(
      "Scribe isn't recording on Studio Mac.",
    );
    expect(line({ ...ready, folder: false, session: idle(null) })).toBe(
      "Scribe isn't on Studio Mac.",
    );
    expect(line({ ...ready, session: null })).toBe("Checking Studio Mac…");
  });
});

describe("linking a meeting to the board", () => {
  const now = Date.parse("2026-12-10T15:00:00Z");
  const call = { meetingId: "m1", title: "Pricing sync" };
  const mine: BoardMeetingLinkView = { ...call, mine: true, name: "Ada", at: now };
  const sams: BoardMeetingLinkView = {
    meetingId: "s9",
    title: "Pricing",
    mine: false,
    name: "Sam",
    at: now,
  };

  it("says the viewer's linked call, who else takes notes, or what Scribe records", () => {
    expect(boardMeetingBadge(mine, [call], now)).toEqual({
      kind: "mine",
      title: "Pricing sync",
      recording: true,
      notes: false,
      acting: false,
    });
    expect(boardMeetingBadge(mine, [], now)).toMatchObject({ kind: "mine", recording: false });
    expect(boardMeetingBadge(sams, [call], now)).toEqual({
      kind: "other",
      name: "Sam",
      title: "Pricing",
      acting: false,
    });
    const face = { color: "var(--person-2)" };
    expect(boardMeetingBadge({ ...sams, face }, [], now)).toMatchObject({ kind: "other", face });
    // Hours later, Sam's link no longer says anyone takes notes.
    expect(boardMeetingBadge(sams, [call], now + BOARD_NOTE_TAKER_MS)).toEqual({
      kind: "recording",
      title: "Pricing sync",
    });
    expect(boardMeetingBadge(null, [], now)).toEqual({ kind: "none" });
  });

  it("says the viewer's agent takes notes, and acts on requests, only while the call records", () => {
    const both = { notes: true, acting: true };
    expect(boardMeetingBadge(mine, [call], now, both)).toMatchObject({ notes: true, acting: true });
    expect(boardMeetingBadge(mine, [call], now, { notes: true, acting: false })).toMatchObject({
      notes: true,
      acting: false,
    });
    expect(boardMeetingBadge(mine, [call], now, { notes: false, acting: true })).toMatchObject({
      notes: false,
      acting: false,
    });
    expect(boardMeetingBadge(mine, [], now, both)).toMatchObject({
      recording: false,
      notes: false,
      acting: false,
    });
  });

  it("believes the note-taker's page while it lately said live notes run, and their old link otherwise", () => {
    const live = (notes: boolean, acting: boolean, at = now) => ({
      ...sams,
      live: { at, notes, acting },
    });
    expect(boardMeetingBadge(live(true, true), [], now)).toEqual({
      kind: "other",
      name: "Sam",
      title: "Pricing",
      acting: true,
    });
    expect(boardMeetingBadge(live(true, false), [], now)).toMatchObject({ acting: false });
    // Lately linked, but Sam's page says live notes do not run, or said nothing for a while.
    expect(boardMeetingBadge(live(false, false), [call], now)).toEqual({
      kind: "recording",
      title: "Pricing sync",
    });
    const quiet = live(true, true, now - BOARD_MEETING_LIVE_FRESH_MS);
    expect(boardMeetingBadge(quiet, [], now)).toEqual({ kind: "none" });
    expect(boardMeetingBadge(live(true, true, now - 1000), [], now)).toMatchObject({
      kind: "other",
    });
    // Either way, the viewer may link their own call.
    const prompt = (link: BoardMeetingLinkView) =>
      boardLinkPrompt({ recording: call, link, asked: NONE, auto: false, now }).kind;
    expect(prompt(live(false, false))).toBe("ask");
    expect(prompt(quiet)).toBe("ask");
    expect(prompt(live(true, false))).toBe("none");
  });

  it("says on the board each change in live notes, and each minute while they run", () => {
    const send = (input: Partial<Parameters<typeof boardMeetingLiveToSend>[0]>) =>
      boardMeetingLiveToSend({
        board: undefined,
        sent: null,
        live: { notes: true, acting: false },
        now,
        ...input,
      });
    const running = { notes: true, acting: false };
    const off = { notes: false, acting: false };
    const sent = (at: number, refused = false) => ({ ...running, at, refused });
    expect(send({})).toEqual(running);
    // A page just opened says again that they run, and says nothing when the board has it.
    expect(send({ board: running })).toEqual(running);
    expect(send({ board: off, live: off })).toBeNull();
    // Linked with nothing said yet: that they do not run, so nobody reads the link as notes.
    expect(send({ live: off })).toEqual(off);
    // Once said, not again within the minute, then again while they run.
    expect(send({ board: running, sent: sent(now - 1) })).toBeNull();
    expect(send({ board: running, sent: sent(now - BOARD_MEETING_LIVE_EVERY_MS) })).toEqual(
      running,
    );
    // Stopped: said at once, and not again while the board has it.
    expect(send({ board: running, sent: sent(now - 1), live: off })).toEqual(off);
    const offSent = { ...off, at: now - BOARD_MEETING_LIVE_EVERY_MS, refused: false };
    expect(send({ board: off, sent: offSent, live: off })).toBeNull();
    expect(send({ board: running, sent: offSent, live: off })).toEqual(off);
    // An older keeper refused it: not again until something changes.
    const refused = sent(now - BOARD_MEETING_LIVE_EVERY_MS * 10, true);
    expect(send({ sent: refused })).toBeNull();
    expect(send({ sent: refused, live: { notes: true, acting: true } })).toEqual({
      notes: true,
      acting: true,
    });
  });

  it("asks once per call, never while someone else takes notes, and links at once where live notes are on", () => {
    const prompt = (input: Partial<Parameters<typeof boardLinkPrompt>[0]>) =>
      boardLinkPrompt({ recording: call, link: null, asked: NONE, auto: false, now, ...input })
        .kind;
    expect(prompt({})).toBe("ask");
    expect(prompt({ auto: true })).toBe("link");
    expect(prompt({ asked: new Set(["m1"]) })).toBe("none");
    expect(prompt({ link: mine })).toBe("none");
    expect(prompt({ link: sams, auto: true })).toBe("none");
    expect(prompt({ link: sams, now: now + BOARD_NOTE_TAKER_MS })).toBe("ask");
    expect(prompt({ link: { ...mine, meetingId: "old" } })).toBe("ask");
    expect(prompt({ recording: null })).toBe("none");
    // A call whose files name none yet waits until they do.
    expect(prompt({ recording: { meetingId: "", title: "" } })).toBe("none");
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
