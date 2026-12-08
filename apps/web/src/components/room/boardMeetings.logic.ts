import type { ScribeMeeting, ScribeSession } from "@t3tools/contracts";

/** A meeting from the person's own Scribe, as a prompt carries it: its id and what to call it. */
export interface BoardPromptMeeting {
  readonly meetingId: string;
  readonly title: string;
}

/** How long an ended call is waited on for its enhanced note before the offer is dropped. */
export const BOARD_CALL_WAIT_MS = 10 * 60_000;

/** What a board page has seen of Scribe on the person's computer since it opened. */
export interface BoardCallWatch {
  /** A meeting is being recorded: its id, or "" while its files name none yet. Null: none is. */
  readonly recording: string | null;
  /** A call that ended while this page watched, and has no enhanced note yet. */
  readonly ended: (BoardPromptMeeting & { readonly at: number }) | null;
}

export const NO_CALL_WATCH: BoardCallWatch = { recording: null, ended: null };

/**
 * Takes one more look at what Scribe is doing. `offer` is a call to put on the board: one this
 * page saw being recorded, that then ended, once its enhanced note is there, and only if this
 * browser never offered it before. A call that was already over when the page opened, a
 * dictation, and a call still being recorded offer nothing.
 */
export function boardCallWatch(
  watch: BoardCallWatch,
  session: ScribeSession,
  now: number,
  offered: ReadonlySet<string>,
): { readonly watch: BoardCallWatch; readonly offer: BoardPromptMeeting | null } {
  const meeting = session.meeting;
  if (session.recording) {
    // A call picked back up is not over.
    const resumed = watch.ended !== null && watch.ended.meetingId === meeting?.meetingId;
    return {
      watch: { recording: meeting?.meetingId ?? "", ended: resumed ? null : watch.ended },
      offer: null,
    };
  }
  const justEnded =
    watch.recording !== null &&
    meeting !== null &&
    (watch.recording === "" || watch.recording === meeting.meetingId)
      ? { meetingId: meeting.meetingId, title: meeting.title, at: now }
      : null;
  const ended = justEnded ?? watch.ended;
  if (ended === null || now - ended.at > BOARD_CALL_WAIT_MS || offered.has(ended.meetingId)) {
    return { watch: NO_CALL_WATCH, offer: null };
  }
  // Only what Scribe says of that same call counts: another one's note is not this one's.
  if (meeting?.meetingId !== ended.meetingId || !meeting.enhanced) {
    return { watch: { recording: null, ended }, offer: null };
  }
  return {
    watch: NO_CALL_WATCH,
    offer: { meetingId: ended.meetingId, title: meeting.title || ended.title },
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A meeting's day and who was in it, as its row says: "12 Aug 2026 · Rosa, Marc and 2 more". */
export function boardMeetingLine(meeting: Pick<ScribeMeeting, "date" | "participants">): string {
  const [year, month, day] = meeting.date.split("-").map(Number);
  const named = MONTHS[(month ?? 0) - 1];
  const when =
    year === undefined || day === undefined || named === undefined
      ? null
      : `${day} ${named} ${year}`;
  const [first, second, ...rest] = meeting.participants;
  const who =
    first === undefined
      ? null
      : second === undefined
        ? first
        : rest.length === 0
          ? `${first} and ${second}`
          : `${first}, ${second} and ${rest.length} more`;
  return [when, who].filter((part) => part !== null).join(" · ");
}

/** Why a meeting cannot go on the board yet, or null when it can. */
export const boardMeetingBlocked = (
  meeting: Pick<ScribeMeeting, "enhanced" | "finished">,
): string | null =>
  meeting.enhanced
    ? null
    : meeting.finished
      ? "Enhance it in Scribe first"
      : "Still recording. Enhance it in Scribe when the call ends.";

// Per browser: which meeting each section came from, by board, and the calls already offered.
const SECTIONS_PER_BOARD = 200;
const OFFERED_KEPT = 200;

export type BoardMeetingMemory = Readonly<
  Record<string, Readonly<Record<string, BoardPromptMeeting>>>
>;

/** `memory` with the section a meeting was put down as; the oldest go once a board has many. */
export function boardMeetingRemembered(
  memory: BoardMeetingMemory,
  boardKey: string,
  sectionId: string,
  meeting: BoardPromptMeeting,
): BoardMeetingMemory {
  const kept = Object.entries(memory[boardKey] ?? {})
    .filter(([id]) => id !== sectionId)
    .slice(-(SECTIONS_PER_BOARD - 1));
  return {
    ...memory,
    [boardKey]: Object.fromEntries([
      ...kept,
      [sectionId, { meetingId: meeting.meetingId, title: meeting.title }],
    ]),
  };
}

/** The calls already offered, with one more; the oldest go first. */
export const boardCallOffered = (
  offered: ReadonlyArray<string>,
  meetingId: string,
): ReadonlyArray<string> =>
  [...offered.filter((id) => id !== meetingId), meetingId].slice(-OFFERED_KEPT);
