import { useAtomValue } from "@effect/atom-react";
import { isGuestEnvironment } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  GuestId,
  RoomBoardChange,
  RoomBoardMeeting,
  RoomBoardNote,
  ScribeMeeting,
  ScribeMeetingsListResult,
  ScribeSession,
  ThreadId,
} from "@t3tools/contracts";
import { type ScribeMeetingNote, parseScribeMeetingNote } from "@t3tools/shared/scribeNote";
import * as Schema from "effect/Schema";
import { AsyncResult } from "effect/reactivity";
import { LinkIcon, MicIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { getLocalStorageItem, setLocalStorageItem, useLocalStorage } from "~/hooks/useLocalStorage";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useEnvironments } from "~/state/environments";
import { scribeEnvironment } from "~/state/scribe";
import { useAtomCommand } from "~/state/use-atom-command";

import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { cn } from "~/lib/utils";

import { toastManager } from "../ui/toast";
import { useWaitingBarAgents } from "./AgentWaiting";
import { type BoardLiveNotesHost, useBoardLiveNotes } from "./BoardLiveNotes";
import { useBoardMeetingNotes } from "./BoardMeetingNotes";
import { BoardMeetingControl } from "./BoardMeetingControl";
import { BoardScribeFolder } from "./BoardScribeFolder";
import {
  BOARD_NOTE_TAKER_MS,
  type BoardCallWatch,
  type BoardMeetingLinkView,
  BoardOwnMeetingLink,
  type BoardPromptMeeting,
  type BoardScribeComputer,
  NO_CALL_WATCH,
  boardCallOffered,
  boardCallWatch,
  boardLinkPrompt,
  boardMeetingBadge,
  boardMeetingBlocked,
  boardMeetingLine,
  boardMeetingsOrder,
  boardMeetingsStale,
  boardRecordingOf,
  boardScribeComputerLine,
  boardSectionMeetingOf,
  boardTrustedSession,
} from "./boardMeetings.logic";

/** Where the viewer's meetings come from, and whether one can go with a prompt of theirs. */
export interface BoardMeetingsSource {
  /** The viewer's own computer that is asked for their meetings, or null when none is connected. */
  readonly computerId: EnvironmentId | null;
  /** The viewer's own agent boxes run on their own agent, so a meeting can go with a prompt. */
  readonly canAsk: boolean;
  /** The thread on that computer that the viewer's agent on this board runs from, if it is there. */
  readonly agentThreadId?: ThreadId | undefined;
  /**
   * The board's keeper takes `board.meeting`, so everyone sees who takes notes. Otherwise a link
   * is kept in this browser alone.
   */
  readonly boardMeeting?: boolean | undefined;
  /**
   * The viewer's agent here is of a kind that can be kept to the board's tools, so it can act on
   * requests made in the call.
   */
  readonly callRequests?: boolean | undefined;
}

/** The board's own meeting link, as the board holds it for everyone. */
export interface BoardMeetingLinkHost {
  readonly meeting: RoomBoardMeeting | undefined;
  readonly viewer: GuestId | null;
  /** Someone's own name; undefined is the owner. */
  readonly nameOf: (guestId: GuestId | undefined) => string;
  /** Absent where the viewer cannot change the board. */
  readonly send:
    | ((change: Extract<RoomBoardChange, { type: "board.meeting" }>) => void)
    | undefined;
}

const MEETINGS_HELP =
  "Scribe records your calls and writes up the decisions and tasks. To add them to a board, run Tinkjam Sync on the computer where Scribe runs.";

// Which meeting each section came from, by board, as this browser kept it before boards did.
const SECTIONS_KEY = "t3code:board-meetings:v1";
const OFFERED_KEY = "t3code:scribe-calls-offered:v1";
// The calls this browser asked to link, as `<board> <meeting>`, so each is asked about once.
const ASKED_KEY = "t3code:scribe-calls-asked:v1";
const ownLinkKey = (boardKey: string) => `t3code:board-meeting-link:v1:${boardKey}`;
const PromptMeeting = Schema.Struct({ meetingId: Schema.String, title: Schema.String });
const SectionMeetings = Schema.Record(Schema.String, Schema.Record(Schema.String, PromptMeeting));
const KeptCalls = Schema.Array(Schema.String);

const readSections = (): typeof SectionMeetings.Type => {
  try {
    return getLocalStorageItem(SECTIONS_KEY, SectionMeetings) ?? {};
  } catch {
    return {};
  }
};

/** The meeting a section on this board was made from, or null when none is known. */
export const boardSectionMeeting = (
  section: RoomBoardNote,
  boardKey: string,
): BoardPromptMeeting | null =>
  boardSectionMeetingOf(
    section,
    section.meetingId === undefined ? readSections()[boardKey]?.[section.id] : undefined,
  );

const readOffered = (): ReadonlyArray<string> => {
  try {
    return getLocalStorageItem(OFFERED_KEY, KeptCalls) ?? [];
  } catch {
    return [];
  }
};

const rememberOffered = (meetingId: string) => {
  try {
    setLocalStorageItem(OFFERED_KEY, boardCallOffered(readOffered(), meetingId), KeptCalls);
  } catch {
    // Blocked storage only means the same call may be offered again after a reload.
  }
};

const timeOf = (iso: string): string | null => {
  const at = Date.parse(iso);
  return Number.isNaN(at)
    ? null
    : new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

type Listing =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly result: ScribeMeetingsListResult };

/** One of the viewer's computers, as Meetings lists it. */
interface ScribeComputer {
  readonly environmentId: EnvironmentId;
  readonly name: string;
  readonly connected: boolean;
  /** Its Tinkjam Sync reads Scribe. */
  readonly readsScribe: boolean;
  /** Its Tinkjam Sync checks for itself that a call still records. */
  readonly current: boolean;
}

/** The viewer's own computers, the one their agent here runs on first. */
function useScribeComputers(primary: EnvironmentId | null): ReadonlyArray<ScribeComputer> {
  return useEnvironments()
    .environments.filter(
      (environment) =>
        environment.environmentId === primary || !isGuestEnvironment(environment.environmentId),
    )
    .map((environment) => {
      const capabilities = environment.serverConfig?.environment.capabilities;
      return {
        environmentId: environment.environmentId,
        name: environment.label.trim() || "Your computer",
        connected: environment.connection.phase === "connected",
        readsScribe: capabilities?.scribeMeetings === true,
        current: capabilities?.scribeSessionWatch === true,
      };
    })
    .toSorted((a, b) => Number(b.environmentId === primary) - Number(a.environmentId === primary));
}

/**
 * What one of the viewer's computers says of Scribe, believed as far as its Sync can be; the
 * computer reads Scribe's files only while this is mounted.
 */
function ScribeSessionWatch({
  computerId,
  current,
  linked,
  onOffer,
  onSession,
}: {
  readonly computerId: EnvironmentId;
  readonly current: boolean;
  /** The call the viewer linked here, offered once its note is there even if this page missed its end. */
  readonly linked: BoardPromptMeeting | null;
  readonly onOffer: (computerId: EnvironmentId, meeting: BoardPromptMeeting) => void;
  readonly onSession: (
    computerId: EnvironmentId,
    raw: ScribeSession,
    session: ScribeSession,
    now: number,
  ) => void;
}) {
  const raw = AsyncResult.getOrElse(
    useAtomValue(scribeEnvironment.session({ environmentId: computerId, input: {} })),
    () => null,
  );
  // What the last look left, for the next one; nothing on screen depends on it.
  const watch = useRef<BoardCallWatch>(NO_CALL_WATCH);
  const linkedId = linked?.meetingId ?? null;
  const linkedTitle = linked?.title ?? "";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Scribe runs on the person's computer: each state it reports is one more look, timed and remembered outside React
  useEffect(() => {
    if (raw === null) return;
    const now = Date.now();
    const session = boardTrustedSession(raw, current, now);
    onSession(computerId, raw, session, now);
    const step = boardCallWatch(
      watch.current,
      session,
      now,
      new Set(readOffered()),
      linkedId === null ? null : { meetingId: linkedId, title: linkedTitle },
    );
    watch.current = step.watch;
    if (step.offer === null) return;
    rememberOffered(step.offer.meetingId);
    onOffer(computerId, step.offer);
  }, [raw, current, computerId, linkedId, linkedTitle, onOffer, onSession]);
  return null;
}

const banner =
  "pointer-events-auto flex w-[min(32rem,100%)] min-w-0 items-center gap-2 rounded-lg bg-popover py-1.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border";

/**
 * The viewer's meetings in Scribe on their computers: a picker to add one or hand it to their own
 * agent, a link that makes them a recording's note-taker here (and starts their live notes), and
 * one quiet offer when a call ends. Nothing is added, and nothing reaches an agent, unless they
 * click, or turned live notes on for the board.
 */
export function useBoardMeetings(input: {
  readonly source: BoardMeetingsSource | undefined;
  /** Names the board in this browser's storage. */
  readonly boardKey: string;
  /** Puts a meeting's note on the board, mid-view. */
  readonly onAdd: (note: ScribeMeetingNote) => void;
  /** Attaches a meeting to the next prompt of one of the viewer's own agent boxes. */
  readonly onAsk: ((meeting: BoardPromptMeeting) => void) | undefined;
  /** The board, for live notes from a call being recorded; absent where they cannot run. */
  readonly liveNotes?: BoardLiveNotesHost | undefined;
  /** The board's link for everyone; absent where the board has none, as a box's own cards. */
  readonly link?: BoardMeetingLinkHost | undefined;
}): {
  /**
   * Opens the picker; absent where the board has no meetings to offer, including while the
   * person's computers run a Tinkjam Sync that cannot read Scribe.
   */
  readonly open: (() => void) | undefined;
  readonly dialog: ReactNode;
  readonly notice: ReactNode;
  /**
   * Asks to write a pasted or dropped meeting note's notes with the person's agent; false when it
   * cannot, and `otherwise` puts the note down if they choose that instead.
   */
  readonly offerNotes: ((note: ScribeMeetingNote, otherwise: () => void) => boolean) | undefined;
  /** The board's meeting, for its header. */
  readonly control: ReactNode;
} {
  const { source, boardKey } = input;
  const computerId = source?.computerId ?? null;
  const listMeetings = useAtomCommand(scribeEnvironment.listMeetings, { reportFailure: false });
  const readMeeting = useAtomCommand(scribeEnvironment.readMeeting, { reportFailure: false });
  const computers = useScribeComputers(computerId);
  const [listings, setListings] = useState<Readonly<Record<string, Listing>> | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [offer, setOffer] = useState<(BoardPromptMeeting & { computerId: EnvironmentId }) | null>(
    null,
  );
  const [sessions, setSessions] = useState<
    Readonly<Record<string, { readonly raw: ScribeSession; readonly session: ScribeSession }>>
  >({});
  const [asked, setAsked] = useLocalStorage(ASKED_KEY, [], KeptCalls);
  const [ownLink, setOwnLink] = useLocalStorage(ownLinkKey(boardKey), null, BoardOwnMeetingLink);
  const belowWaiting = useWaitingBarAgents().length > 0;
  // When Scribe last said something, or the board opened: whether someone else's link is still
  // fresh is judged then, so the board does not render again each minute to check.
  const [now, setNow] = useState(() => Date.now());

  const host = input.link;
  // A board that holds a link takes them: an older keeper would have dropped it.
  const shared =
    host !== undefined && (source?.boardMeeting === true || host.meeting !== undefined);
  const boardLink = host?.meeting;
  const link: BoardMeetingLinkView | null = shared
    ? boardLink === undefined
      ? null
      : {
          meetingId: boardLink.meetingId,
          title: boardLink.title,
          mine: (boardLink.guestId ?? null) === host.viewer,
          name: host.nameOf(boardLink.guestId),
          at: Date.parse(boardLink.at),
        }
    : ownLink === null
      ? null
      : { ...ownLink, mine: true, name: "", at: null };
  const follow = link?.mine === true ? { meetingId: link.meetingId, title: link.title } : null;

  const sessionOf = (id: EnvironmentId | null) =>
    id === null ? null : (sessions[id]?.session ?? null);
  const liveNotes = useBoardLiveNotes({
    computerId,
    agentThreadId: source?.canAsk === true ? source.agentThreadId : undefined,
    session: sessionOf(computerId),
    host: input.liveNotes,
    follow,
    callRequests: source?.callRequests === true,
  });
  const meetingNotes = useBoardMeetingNotes({
    computerId,
    agentThreadId: source?.canAsk === true ? source.agentThreadId : undefined,
    host: input.liveNotes,
  });
  const busy = adding !== null || meetingNotes.writing !== null;
  const ready = computers.filter((computer) => computer.connected && computer.readsScribe);
  const askedHere = new Set(
    asked.flatMap((entry) =>
      entry.startsWith(`${boardKey}\n`) ? [entry.slice(boardKey.length + 1)] : [],
    ),
  );
  const recordings = ready.flatMap((computer) => {
    const meeting = boardRecordingOf(sessionOf(computer.environmentId));
    return meeting === null ? [] : [{ computerId: computer.environmentId, meeting }];
  });
  const badge = boardMeetingBadge(
    link,
    recordings.map((one) => one.meeting),
    now,
  );

  const rememberAsked = (meetingId: string) =>
    setAsked((current) => boardCallOffered(current, `${boardKey}\n${meetingId}`));
  const linkMeeting = (meeting: BoardPromptMeeting) => {
    rememberAsked(meeting.meetingId);
    const title = meeting.title.trim().slice(0, 300).trim();
    if (shared) {
      host.send?.({ type: "board.meeting", meeting: { meetingId: meeting.meetingId, title } });
    } else setOwnLink({ meetingId: meeting.meetingId, title });
  };
  const unlink = () => {
    if (shared) host.send?.({ type: "board.meeting", meeting: null });
    else setOwnLink(null);
  };
  // Where live notes are on, a call on the computer that runs the person's agent links itself.
  const autoLinks = (id: EnvironmentId) => liveNotes.available && liveNotes.on && id === computerId;

  const list = (id: EnvironmentId, fresh: boolean) => {
    if (fresh)
      setListings((current) =>
        current === null ? null : { ...current, [id]: { status: "loading" } },
      );
    void listMeetings({ environmentId: id, input: {} }).then((result) =>
      setListings((current) =>
        current === null
          ? null
          : {
              ...current,
              [id]:
                result._tag === "Success"
                  ? { status: "ready", result: result.value }
                  : { status: "failed" },
            },
      ),
    );
  };
  const onSession = useStableCallback(
    (id: EnvironmentId, raw: ScribeSession, session: ScribeSession, at: number) => {
      const before = sessions[id];
      if (before?.raw === raw) return;
      setSessions((current) => ({ ...current, [id]: { raw, session } }));
      setNow(at);
      // An open panel follows what that computer's Scribe does, without being opened again.
      if (
        listings !== null &&
        before !== undefined &&
        boardMeetingsStale(before.session, session)
      ) {
        list(id, false);
      }
      const prompt = boardLinkPrompt({
        recording: boardRecordingOf(session),
        link,
        asked: askedHere,
        auto: autoLinks(id),
        now: at,
      });
      if (prompt.kind !== "link") return;
      linkMeeting(prompt.meeting);
      toastManager.add({
        type: "info",
        title: `Linked ${prompt.meeting.title === "" ? "the call" : `"${prompt.meeting.title}"`} to this board`,
        description: "Live notes are on, so your agent takes notes here while Scribe records.",
      });
    },
  );
  const onOffer = useStableCallback((id: EnvironmentId, meeting: BoardPromptMeeting) =>
    setOffer({ ...meeting, computerId: id }),
  );

  const nobodyElse =
    link === null || link.mine || link.at === null || now - link.at >= BOARD_NOTE_TAKER_MS;
  const control =
    source === undefined || ready.length === 0 ? (
      badge.kind === "other" ? (
        <BoardMeetingControl badge={badge} onOpen={undefined} />
      ) : null
    ) : null;
  if (source === undefined || ready.length === 0) {
    return { open: undefined, dialog: null, notice: null, offerNotes: undefined, control };
  }

  const open = () => {
    setListings(
      Object.fromEntries(ready.map((computer) => [computer.environmentId, { status: "loading" }])),
    );
    for (const computer of ready) list(computer.environmentId, true);
  };
  /** Reads a meeting's enhanced note from the computer and puts it on the board. */
  const addNote = async (from: EnvironmentId, meeting: BoardPromptMeeting): Promise<boolean> => {
    if (adding !== null) return false;
    setAdding(meeting.meetingId);
    const result = await readMeeting({
      environmentId: from,
      input: { meetingId: meeting.meetingId },
    });
    setAdding(null);
    const text = result._tag === "Success" ? result.value.note : null;
    const note = text === null ? null : parseScribeMeetingNote(text);
    if (note === null) {
      toastManager.add({
        type: "error",
        title: `Could not add ${meeting.title || "this meeting"}`,
        description:
          result._tag !== "Success"
            ? "Your computer did not answer. Check that Tinkjam Sync is running on it, then try again."
            : text === null
              ? "Scribe has no enhanced note for it. Enhance it in Scribe first."
              : "Its note in Scribe is not one Tinkjam can read.",
      });
      return false;
    }
    rememberOffered(meeting.meetingId);
    input.onAdd({
      ...note,
      meetingId: meeting.meetingId,
      title: note.title === "" ? meeting.title : note.title,
    });
    return true;
  };
  /** The person's agent writes the meeting's notes where it can; its note goes down otherwise. */
  const add = async (from: EnvironmentId, meeting: BoardPromptMeeting): Promise<boolean> => {
    // The agent reads a transcript only on the computer it runs on; another computer's call goes
    // down as its note.
    if (!meetingNotes.available || from !== computerId) return addNote(from, meeting);
    meetingNotes.add(meeting, () => void addNote(from, meeting));
    return true;
  };

  const row = (computer: ScribeComputer, meeting: ScribeMeeting, recordingId: string | null) => {
    const blocked = boardMeetingBlocked(meeting, recordingId);
    const title = meeting.title === "" ? "Untitled meeting" : meeting.title;
    const line = boardMeetingLine(meeting);
    const linkedHere = link?.mine === true && link.meetingId === meeting.meetingId;
    return (
      <li
        key={meeting.meetingId}
        data-meeting={meeting.meetingId}
        className="flex min-w-0 items-center gap-2 border-b border-border/60 py-2 last:border-b-0"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {line === "" ? null : <p className="truncate text-xs text-muted-foreground">{line}</p>}
        </div>
        {blocked !== null ? (
          <>
            <p className="max-w-40 shrink-0 text-end text-xs text-muted-foreground">
              {linkedHere ? "Linked to this board" : blocked}
            </p>
            {meeting.meetingId === recordingId && !linkedHere ? (
              <Button
                size="compact"
                variant="outline"
                aria-label={`Link ${title} to this board`}
                onClick={() => linkMeeting({ meetingId: meeting.meetingId, title: meeting.title })}
              >
                {nobodyElse ? "Link" : "Take over"}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            {input.onAsk === undefined ||
            !source.canAsk ||
            computer.environmentId !== computerId ? null : (
              <Button
                size="compact"
                variant="ghost"
                aria-label={`Ask your agent about ${title}`}
                onClick={() => {
                  setListings(null);
                  input.onAsk?.({ meetingId: meeting.meetingId, title });
                }}
              >
                Ask your agent
              </Button>
            )}
            <Button
              size="compact"
              variant="outline"
              aria-label={`Add ${title} to the board`}
              disabled={busy}
              onClick={() =>
                void add(computer.environmentId, { meetingId: meeting.meetingId, title }).then(
                  (added) => {
                    if (added) setListings(null);
                  },
                )
              }
            >
              {adding === meeting.meetingId ? "Adding…" : "Add to board"}
            </Button>
          </>
        )}
      </li>
    );
  };

  const stateOf = (computer: ScribeComputer): BoardScribeComputer => {
    if (!computer.connected) return { kind: "offline" };
    if (!computer.readsScribe) return { kind: "outdated" };
    const session = sessionOf(computer.environmentId);
    const listing = listings?.[computer.environmentId];
    const started = session?.startedAt ?? session?.meeting?.started ?? "";
    return {
      kind: "ready",
      session,
      folder: listing?.status === "ready" ? listing.result.found : session?.folder,
      since: session?.recording === true ? timeOf(started) : null,
    };
  };

  const section = (computer: ScribeComputer, many: boolean) => {
    const id = computer.environmentId;
    const listing = listings?.[id];
    const recordingId = boardRecordingOf(sessionOf(id))?.meetingId || null;
    return (
      <section
        key={id}
        className="flex min-w-0 flex-col gap-1"
        data-scribe-computer={computer.name}
      >
        {many ? <h3 className="text-sm font-medium">{computer.name}</h3> : null}
        <p role="status" className="text-sm text-muted-foreground">
          {boardScribeComputerLine(computer.name, stateOf(computer))}
        </p>
        {listing === undefined ? null : listing.status === "loading" ? (
          <p className="text-sm text-muted-foreground">Looking for meetings…</p>
        ) : listing.status === "failed" ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {computer.name} could not list its meetings. Update Tinkjam Sync on it, then try again.
          </p>
        ) : !listing.result.found ? (
          <>
            <p className="text-sm text-muted-foreground">{MEETINGS_HELP}</p>
            <BoardScribeFolder computerId={id} onSaved={() => list(id, true)} />
          </>
        ) : listing.result.meetings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No meetings in Scribe yet. Once Scribe has recorded a call, it shows here.
          </p>
        ) : (
          <ul className="flex flex-col">
            {boardMeetingsOrder(listing.result.meetings, recordingId).map((meeting) =>
              row(computer, meeting, recordingId),
            )}
          </ul>
        )}
      </section>
    );
  };

  const linkedLine =
    link === null
      ? null
      : link.mine
        ? `You're taking notes from "${link.title || "your call"}".`
        : nobodyElse
          ? null
          : `${link.name} is taking notes from "${link.title || "their call"}".`;
  const shown = computers.filter(
    (computer) => computer.connected || computer.environmentId === computerId,
  );
  const only = shown.length === 1 ? shown[0] : undefined;

  const picker =
    listings === null ? null : (
      <Dialog
        open
        onOpenChange={(next) => {
          if (!next && adding === null) setListings(null);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Meetings</DialogTitle>
            <DialogDescription>
              Your recent meetings in Scribe.{" "}
              {meetingNotes.available
                ? "Adding one runs your agent: it reads the call's transcript and writes the notes on this board."
                : "Adding one puts its summary, topics, decisions and tasks on this board."}{" "}
              Linking the call Scribe records makes you its note-taker here.
            </DialogDescription>
          </DialogHeader>
          {linkedLine === null ? null : (
            <div className="flex min-w-0 items-center gap-2 px-6 pb-3" data-meeting-link>
              <LinkIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
              <p className="min-w-0 flex-1 text-sm">{linkedLine}</p>
              {link?.mine === true ? (
                <Button size="compact" variant="outline" onClick={unlink}>
                  Unlink
                </Button>
              ) : null}
            </div>
          )}
          {liveNotes.available ? (
            <div className="flex min-w-0 items-center gap-2 px-6 pb-3" data-live-notes-setting>
              <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                {liveNotes.on
                  ? "Live notes are on: each call Scribe records is linked here, and your agent takes notes."
                  : "Live notes: link each call Scribe records here by itself, and have your agent take notes."}
              </p>
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  if (liveNotes.on) liveNotes.turnOff();
                  else {
                    setListings(null);
                    liveNotes.turnOn();
                  }
                }}
              >
                {liveNotes.on ? "Turn off" : "Turn on"}
              </Button>
            </div>
          ) : null}
          {liveNotes.available && liveNotes.acts.available ? (
            <div className="flex min-w-0 items-center gap-2 px-6 pb-3" data-call-requests-setting>
              <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                {liveNotes.acts.on
                  ? "Your agent acts on requests in the call: anyone in it can ask it to change this board."
                  : "Act on requests in the call: your agent does what people in it ask of this board."}
              </p>
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  if (liveNotes.acts.on) liveNotes.acts.turnOff();
                  else {
                    setListings(null);
                    liveNotes.acts.turnOn();
                  }
                }}
              >
                {liveNotes.acts.on ? "Turn off" : "Turn on"}
              </Button>
            </div>
          ) : liveNotes.available && liveNotes.acts.unavailable !== null ? (
            <p className="px-6 pb-3 text-sm text-muted-foreground" data-call-requests-setting>
              {liveNotes.acts.unavailable}
            </p>
          ) : null}
          <div
            className="flex max-h-[min(28rem,60dvh)] flex-col gap-4 overflow-y-auto px-6 pb-6"
            data-board-meetings
          >
            {shown.map((computer) => section(computer, only === undefined))}
            {only === undefined ? null : (
              <p className="text-xs text-muted-foreground">
                Meetings come from Scribe on {only.name}. To see calls you record on another
                computer, run Tinkjam Sync there too.
              </p>
            )}
          </div>
        </DialogPopup>
      </Dialog>
    );

  // A call one of the viewer's computers records now, that they may link here.
  const prompt = ready
    .map((computer) => ({
      computer,
      step: boardLinkPrompt({
        recording: boardRecordingOf(sessionOf(computer.environmentId)),
        link,
        asked: askedHere,
        auto: autoLinks(computer.environmentId),
        now,
      }),
    }))
    .find((one) => one.step.kind === "ask");
  const asking = prompt === undefined || prompt.step.kind === "none" ? null : prompt;

  const called =
    offer === null ? "" : offer.title === "" ? "Your call" : `Your call "${offer.title}"`;
  const notice = (
    <>
      {ready.map((computer) => (
        <ScribeSessionWatch
          key={computer.environmentId}
          computerId={computer.environmentId}
          current={computer.current}
          linked={follow}
          onOffer={onOffer}
          onSession={onSession}
        />
      ))}
      {offer === null &&
      liveNotes.notice === null &&
      meetingNotes.notice === null &&
      asking === null ? null : (
        <div
          className={cn(
            "pointer-events-none fixed inset-x-0 z-[45] flex flex-col items-center gap-2 px-4",
            // Below the note that an agent waits, while it shows.
            belowWaiting ? "top-[6.75rem] max-md:top-[8.5rem]" : "top-14 max-md:top-[5.25rem]",
          )}
        >
          {liveNotes.notice}
          {meetingNotes.notice}
          {asking === null || asking.step.kind === "none" ? null : (
            <div className={banner} data-link-offer={asking.step.meeting.meetingId}>
              <MicIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
              <div role="status" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <p>
                  Scribe is recording{" "}
                  {asking.step.meeting.title === "" ? "a call" : `"${asking.step.meeting.title}"`}.
                  Link this meeting to this board?
                </p>
                {liveNotes.available && asking.computer.environmentId === computerId ? (
                  <p className="text-xs text-muted-foreground">
                    Your agent takes notes here while it records, on your plan.
                  </p>
                ) : null}
              </div>
              <Button
                size="compact"
                onClick={() => {
                  if (asking.step.kind !== "none") linkMeeting(asking.step.meeting);
                }}
              >
                Link
              </Button>
              <Button
                size="compact"
                variant="ghost"
                onClick={() => {
                  if (asking.step.kind !== "none") rememberAsked(asking.step.meeting.meetingId);
                }}
              >
                Not now
              </Button>
            </div>
          )}
          {offer === null ? null : (
            <div className={banner} data-call-ended={offer.meetingId}>
              <MicIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
              <p role="status" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {called} just ended.{" "}
                {meetingNotes.available
                  ? "Your agent can read its transcript and write the notes here."
                  : "Put its notes on this board?"}
              </p>
              <Button
                size="compact"
                disabled={busy}
                onClick={() =>
                  void add(offer.computerId, offer).then((added) => {
                    if (added) setOffer(null);
                  })
                }
              >
                Add
              </Button>
              <Button size="compact" variant="ghost" onClick={() => setOffer(null)}>
                Not now
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
  const dialog = (
    <>
      {picker}
      {liveNotes.dialog}
      {meetingNotes.dialog}
    </>
  );
  const offerNotes = (note: ScribeMeetingNote, otherwise: () => void) =>
    meetingNotes.offer({ meetingId: note.meetingId, title: note.title }, otherwise);
  return {
    open,
    dialog,
    notice,
    offerNotes,
    control: <BoardMeetingControl badge={badge} onOpen={open} />,
  };
}

/**
 * Asks the computer that will run a prompt whether it has each meeting that goes with it, before
 * anything is sent. Resolves to what to tell the person when it does not, or null when it does.
 * A computer on an earlier Tinkjam Sync cannot answer, and would drop the meeting unsaid.
 */
export function useMeetingsOnComputer(): (
  computerId: EnvironmentId,
  meetings: ReadonlyArray<BoardPromptMeeting>,
) => Promise<string | null> {
  const readMeeting = useAtomCommand(scribeEnvironment.readMeeting, { reportFailure: false });
  return async (computerId, meetings) => {
    for (const meeting of meetings) {
      const result = await readMeeting({
        environmentId: computerId,
        input: { meetingId: meeting.meetingId },
      });
      if (result._tag !== "Success") {
        return "The computer that runs this agent could not look for the meeting. Update Tinkjam Sync on it, then try again.";
      }
      if (result.value.note === null) {
        return `"${meeting.title}" is not in Scribe on the computer that runs this agent, or Scribe has not enhanced it yet. Remove the meeting, or ask an agent on the computer where Scribe runs.`;
      }
    }
    return null;
  };
}
