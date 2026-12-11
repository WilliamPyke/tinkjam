import type { RoomBoardNote, ScribeMeeting, ScribeSession } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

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
 * One more look at Scribe. `offer` is a call this page saw recording, or the board's linked call,
 * that ended and has its enhanced note, if this browser never offered it. A call over before the
 * page opened, a dictation, one still recording, or one live notes covered (`liveNoted`) is not.
 */
export function boardCallWatch(
  watch: BoardCallWatch,
  session: ScribeSession,
  now: number,
  offered: ReadonlySet<string>,
  linked: BoardPromptMeeting | null = null,
  liveNoted: ReadonlySet<string> = new Set(),
): { readonly watch: BoardCallWatch; readonly offer: BoardPromptMeeting | null } {
  const meeting = session.meeting;
  const done = (meetingId: string) => offered.has(meetingId) || liveNoted.has(meetingId);
  if (
    !session.recording &&
    linked !== null &&
    meeting?.meetingId === linked.meetingId &&
    meeting.enhanced &&
    !done(linked.meetingId)
  ) {
    return {
      watch: NO_CALL_WATCH,
      offer: { meetingId: linked.meetingId, title: meeting.title || linked.title },
    };
  }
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
  if (ended === null || now - ended.at > BOARD_CALL_WAIT_MS || done(ended.meetingId)) {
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

/**
 * Why a meeting cannot go on the board yet, or null when it can. Only the session says a call
 * records now: a transcript Scribe never closed (it quit or crashed) says so for ever.
 */
export const boardMeetingBlocked = (
  meeting: Pick<ScribeMeeting, "meetingId" | "enhanced">,
  recordingId: string | null,
): string | null =>
  meeting.enhanced
    ? null
    : meeting.meetingId === recordingId
      ? "Recording now"
      : "Waiting for Scribe's notes";

/** How long an earlier Tinkjam Sync is believed when it says a call that began this long ago still records. */
const STALE_RECORDING_MS = 12 * 60 * 60_000;
// A call known only by its day may have begun late on it.
const STALE_RECORDING_BY_DAY_MS = 36 * 60 * 60_000;

/**
 * The session as the board believes it. An earlier Tinkjam Sync says a call records for as long
 * as Scribe's session file says so, even once Scribe quit mid-call: a call from long ago that
 * "still records" is taken to have stopped. `current` is a Sync that checks for itself.
 */
export function boardTrustedSession(
  session: ScribeSession,
  current: boolean,
  now: number,
): ScribeSession {
  const meeting = session.meeting;
  if (current || !session.recording || meeting === null) return session;
  const started = Date.parse(meeting.started === "" ? meeting.date : meeting.started);
  const limit = meeting.started === "" ? STALE_RECORDING_BY_DAY_MS : STALE_RECORDING_MS;
  return Number.isNaN(started) || now - started < limit
    ? session
    : { ...session, recording: false };
}

/** The call a trusted session says records now, or null; its id is "" while its files name none. */
export const boardRecordingOf = (session: ScribeSession | null): BoardPromptMeeting | null =>
  session?.recording === true
    ? { meetingId: session.meeting?.meetingId ?? "", title: session.meeting?.title ?? "" }
    : null;

/** Whether an open list of a computer's meetings is out of date once its Scribe says `next`. */
export const boardMeetingsStale = (before: ScribeSession, next: ScribeSession): boolean =>
  before.folderVersion !== next.folderVersion ||
  before.recording !== next.recording ||
  before.meeting?.meetingId !== next.meeting?.meetingId ||
  before.meeting?.enhanced !== next.meeting?.enhanced;

/** Meetings as a computer's list shows them: the one recording now first, then newest first. */
export const boardMeetingsOrder = (
  meetings: ReadonlyArray<ScribeMeeting>,
  recordingId: string | null,
): ReadonlyArray<ScribeMeeting> =>
  recordingId === null
    ? meetings
    : [
        ...meetings.filter((meeting) => meeting.meetingId === recordingId),
        ...meetings.filter((meeting) => meeting.meetingId !== recordingId),
      ];

/** One of the person's computers, as the Meetings panel tells it apart. */
export type BoardScribeComputer =
  | { readonly kind: "offline" }
  /** Its Tinkjam Sync cannot read Scribe. */
  | { readonly kind: "outdated" }
  | {
      readonly kind: "ready";
      /** What its Scribe does, once the computer said; null until then. */
      readonly session: ScribeSession | null;
      /** Whether Scribe's folder is there, once a listing or the session said. */
      readonly folder: boolean | undefined;
      /** When the call it records began, as the viewer's clock reads it. */
      readonly since: string | null;
    };

const quoted = (title: string) => (title.trim() === "" ? "a call" : `"${title.trim()}"`);

/** What the panel says of Scribe on one computer, naming it: true to what that computer said. */
export function boardScribeComputerLine(name: string, computer: BoardScribeComputer): string {
  switch (computer.kind) {
    case "offline":
      return `${name} is offline.`;
    case "outdated":
      return `Update Tinkjam Sync on ${name} to see its meetings.`;
    case "ready": {
      const { session } = computer;
      if (session === null) return `Checking ${name}…`;
      if (session.recording) {
        const since = computer.since === null ? "" : ` (since ${computer.since})`;
        return `Scribe is recording ${quoted(session.meeting?.title ?? "")} on ${name}${since}.`;
      }
      if (computer.folder === false) return `Scribe isn't on ${name}.`;
      return `Scribe isn't recording on ${name}.`;
    }
  }
}

/** A meeting linked in this browser alone, where the board's keeper cannot keep one for everyone. */
export const BoardOwnMeetingLink = Schema.NullOr(
  Schema.Struct({ meetingId: Schema.String, title: Schema.String }),
);

/**
 * How long after someone linked a call the board says they take notes from it, where their page
 * or the board's keeper predates saying whether live notes run.
 */
export const BOARD_NOTE_TAKER_MS = 3 * 60 * 60_000;
/** How long the note-taker's page is believed after it last said live notes run. */
export const BOARD_MEETING_LIVE_FRESH_MS = 3 * 60_000;
/** How often the note-taker's page says again that live notes run. */
export const BOARD_MEETING_LIVE_EVERY_MS = 60_000;

/** Whether live notes run, and the note-taker's agent acts on requests made in the call. */
export interface BoardMeetingLiveState {
  readonly notes: boolean;
  readonly acting: boolean;
}

/** The meeting linked to the board, as this viewer sees it. */
export interface BoardMeetingLinkView extends BoardPromptMeeting {
  /** The viewer takes the notes: it is their recording. */
  readonly mine: boolean;
  /** Who does, when someone else. */
  readonly name: string;
  /** When it was linked; null for a link this browser keeps. */
  readonly at: number | null;
  /** The note-taker's face, where the board knows it. */
  readonly face?: BoardMeetingFace | undefined;
  /** What the note-taker's page last said, by the board's keeper's clock; absent from older ones. */
  readonly live?: (BoardMeetingLiveState & { readonly at: number }) | undefined;
}

export interface BoardMeetingFace {
  readonly color: string;
  readonly imageUrl?: string | undefined;
}

/**
 * Someone else takes the notes, and nobody is asked to link their call: their page lately said
 * live notes run, or, where it never says, they linked a call lately.
 */
export const boardMeetingTakenByOther = (
  link: BoardMeetingLinkView | null,
  now: number,
): link is BoardMeetingLinkView => {
  if (link === null || link.mine) return false;
  if (link.live !== undefined) {
    return link.live.notes && now - link.live.at < BOARD_MEETING_LIVE_FRESH_MS;
  }
  return link.at !== null && now - link.at < BOARD_NOTE_TAKER_MS;
};

/** What the board's header says of its meeting. */
export type BoardMeetingBadge =
  | {
      readonly kind: "mine";
      readonly title: string;
      readonly recording: boolean;
      /** The viewer's agent takes live notes from it now. */
      readonly notes: boolean;
      /** ...and acts on requests made in the call. */
      readonly acting: boolean;
    }
  | {
      readonly kind: "other";
      readonly name: string;
      readonly title: string;
      readonly face?: BoardMeetingFace | undefined;
      /** Their agent acts on requests made in the call: words said in it may change the board. */
      readonly acting: boolean;
    }
  | { readonly kind: "recording"; readonly title: string }
  | { readonly kind: "none" };

/**
 * The header's meeting at a glance: the viewer's linked call, and whether their agent takes notes
 * from it now (`live`); who else takes notes; a call the viewer's Scribe records now; or nothing.
 */
export function boardMeetingBadge(
  link: BoardMeetingLinkView | null,
  recordings: ReadonlyArray<BoardPromptMeeting>,
  now: number,
  live: { readonly notes: boolean; readonly acting: boolean } = { notes: false, acting: false },
): BoardMeetingBadge {
  if (link?.mine === true) {
    const call = recordings.find((meeting) => meeting.meetingId === link.meetingId);
    const notes = call !== undefined && live.notes;
    return {
      kind: "mine",
      title: (call?.title ?? "") || link.title || "Meeting",
      recording: call !== undefined,
      notes,
      acting: notes && live.acting,
    };
  }
  if (boardMeetingTakenByOther(link, now)) {
    const acting = link.live?.acting === true;
    return link.face === undefined
      ? { kind: "other", name: link.name, title: link.title, acting }
      : { kind: "other", name: link.name, title: link.title, face: link.face, acting };
  }
  const first = recordings[0];
  return first === undefined ? { kind: "none" } : { kind: "recording", title: first.title };
}

/** What the note-taker's page last sent of its live notes, by its own clock. */
export interface BoardMeetingLiveSent extends BoardMeetingLiveState {
  readonly at: number;
  /** The board's keeper did not take it: an older one, or the viewer no longer takes notes. */
  readonly refused: boolean;
}

/**
 * What the note-taker's page says of its live notes now, or null for nothing: each change, once,
 * and while they run, again each minute so a page that closed soon reads as gone. One the board's
 * keeper refused is not said again until it changes.
 */
export function boardMeetingLiveToSend(input: {
  /** What the board holds, absent until a page said, or from an older keeper. */
  readonly board: BoardMeetingLiveState | undefined;
  readonly sent: BoardMeetingLiveSent | null;
  readonly live: BoardMeetingLiveState;
  readonly now: number;
}): BoardMeetingLiveState | null {
  const { board, sent, live } = input;
  const same = (a: BoardMeetingLiveState) => a.notes === live.notes && a.acting === live.acting;
  const said = { notes: live.notes, acting: live.acting };
  if (sent !== null && same(sent)) {
    if (sent.refused || input.now - sent.at < BOARD_MEETING_LIVE_EVERY_MS) return null;
    return live.notes || board === undefined || !same(board) ? said : null;
  }
  // A page just opened says nothing the board already says, but that live notes run.
  if (sent === null && board !== undefined && same(board) && !live.notes) return null;
  return said;
}

/**
 * What a call the viewer's Scribe records asks of the board: to link it here (`ask`), or, where
 * they turned live notes on for it, to link it at once (`link`). Nothing while it is linked, while
 * someone else takes notes, or once they were asked about it here.
 */
export function boardLinkPrompt(input: {
  readonly recording: BoardPromptMeeting | null;
  readonly link: BoardMeetingLinkView | null;
  readonly asked: ReadonlySet<string>;
  readonly auto: boolean;
  readonly now: number;
}):
  | { readonly kind: "none" }
  | { readonly kind: "ask" | "link"; readonly meeting: BoardPromptMeeting } {
  const { recording, link } = input;
  if (recording === null || recording.meetingId === "") return { kind: "none" };
  if (link?.mine === true && link.meetingId === recording.meetingId) return { kind: "none" };
  if (boardMeetingTakenByOther(link, input.now) || input.asked.has(recording.meetingId)) {
    return { kind: "none" };
  }
  return { kind: input.auto ? "link" : "ask", meeting: recording };
}

/**
 * The meeting a section came from, called by the section's title: the one the board keeps with
 * it, or for a section made before boards kept it, the one this browser remembered then.
 */
export function boardSectionMeetingOf(
  section: Pick<RoomBoardNote, "meetingId" | "text">,
  remembered: BoardPromptMeeting | undefined,
): BoardPromptMeeting | null {
  if (section.meetingId === undefined) return remembered ?? null;
  const title = section.text.trim();
  return { meetingId: section.meetingId, title: title === "" ? "Meeting" : title };
}

// Per browser: the calls already offered.
const OFFERED_KEPT = 200;

/** The calls already offered, with one more; the oldest go first. */
export const boardCallOffered = (
  offered: ReadonlyArray<string>,
  meetingId: string,
): ReadonlyArray<string> =>
  [...offered.filter((id) => id !== meetingId), meetingId].slice(-OFFERED_KEPT);
