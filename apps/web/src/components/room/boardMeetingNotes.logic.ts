import type { RoomBoard, ScribeLiveNotesResult } from "@t3tools/contracts";

import {
  callRequestRunning,
  callRequestShown,
  callRequestsWaiting,
} from "./boardCallRequests.logic";
import {
  type LiveNotesChanges,
  type LiveNotesRun,
  type LiveNotesStored,
  liveNotesResumed,
} from "./boardLiveNotes.logic";

/** How many times a part is asked for again while the person's agent is busy. */
export const MEETING_NOTES_BUSY_TRIES = 3;
/** How long to wait before asking again while it is busy. */
export const MEETING_NOTES_BUSY_WAIT_MS = 20_000;
// A transcript is a few parts at most; past this, something reads in circles.
const MEETING_NOTES_MAX_PARTS = 100;

/** Why writing a meeting's notes ended. */
export type MeetingNotesEnd =
  | "done"
  | "stopped"
  | "busy"
  | "failed"
  | "offline"
  | "section_gone"
  | "unavailable"
  | "no_meeting";

/**
 * What adding a meeting does: live notes and Add keep one section a call. Live notes still on it
 * finish it; a section they or an earlier Add left carries on where it stopped; one made another
 * way is shown as it is; otherwise a new section reads the transcript from its start.
 */
export function meetingNotesStart(input: {
  readonly stored: LiveNotesStored;
  readonly meetingId: string;
  readonly board: Pick<RoomBoard, "notes">;
}):
  | { readonly kind: "live"; readonly sectionId: string }
  | { readonly kind: "continue"; readonly run: LiveNotesRun }
  | { readonly kind: "there"; readonly sectionId: string }
  | { readonly kind: "new" } {
  const { stored, meetingId, board } = input;
  const sectionThere = (id: string) =>
    board.notes.some((note) => note.id === id && note.section === true);
  const run = stored.run;
  if (run !== null && run.meetingId === meetingId && sectionThere(run.sectionId)) {
    if (run.stopped === null && stored.on) return { kind: "live", sectionId: run.sectionId };
    return { kind: "continue", run: liveNotesResumed(run) };
  }
  const other = board.notes.find((note) => note.section === true && note.meetingId === meetingId);
  return other === undefined ? { kind: "new" } : { kind: "there", sectionId: other.id };
}

/**
 * Whether a new Add takes the place of live notes' record of another call: only of one that ended
 * by itself, with no request from it running, waiting or still shown with its Undo. A Stop, the
 * cap or any other stop stays, or live notes would start that call again.
 */
export function meetingNotesReplaces(run: LiveNotesStored["run"]): boolean {
  if (run === null || run.stopped !== "ended") return false;
  const calls = run.calls;
  return (
    calls === undefined ||
    (callRequestRunning(calls) === undefined &&
      callRequestsWaiting(calls) === 0 &&
      callRequestShown(calls) === undefined)
  );
}

/**
 * The board with what the last part wrote on it: the next part is asked at once, before the
 * board shows those cards, and must still send them as the note-taker's own.
 */
export function meetingNotesBoard(
  board: Pick<RoomBoard, "notes">,
  wrote: Pick<LiveNotesChanges, "puts" | "removes" | "section"> | null,
): Pick<RoomBoard, "notes"> {
  if (wrote === null) return board;
  const put = [...wrote.puts, ...(wrote.section === null ? [] : [wrote.section])];
  const gone = new Set([...wrote.removes, ...put.map((note) => note.id)]);
  return { notes: [...board.notes.filter((note) => !gone.has(note.id)), ...put] };
}

/** What writing a meeting's notes does once a part answered, or its computer did not. */
export function meetingNotesNext(input: {
  readonly answer: ScribeLiveNotesResult["status"] | "offline";
  /** Where that part started, and where the next one starts. */
  readonly from: number;
  readonly next: number;
  /** The section went while it ran, so the notes had nowhere to go. */
  readonly sectionGone: boolean;
  readonly busyTries: number;
  readonly parts: number;
}):
  | { readonly kind: "ask" }
  | { readonly kind: "wait" }
  | { readonly kind: "end"; readonly why: MeetingNotesEnd } {
  const end = (why: MeetingNotesEnd) => ({ kind: "end" as const, why });
  switch (input.answer) {
    case "updated":
      if (input.sectionGone) return end("section_gone");
      // Nothing more was read, or far too much: the transcript is done.
      return input.next <= input.from || input.parts >= MEETING_NOTES_MAX_PARTS
        ? end("done")
        : { kind: "ask" };
    // With every part asked as the last, a quiet one is the end of the transcript.
    case "quiet":
      return end("done");
    case "busy":
      return input.busyTries + 1 >= MEETING_NOTES_BUSY_TRIES ? end("busy") : { kind: "wait" };
    case "failed":
    case "offline":
    case "unavailable":
    case "no_meeting":
      return end(input.answer);
  }
}
