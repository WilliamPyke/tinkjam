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
  ScribeSharedNote,
  ThreadId,
} from "@t3tools/contracts";
import {
  type ScribeMeetingNote,
  parseScribeMeetingNote,
  parseScribeSharedNote,
} from "@t3tools/shared/scribeNote";
import * as Schema from "effect/Schema";
import { AsyncResult } from "effect/reactivity";
import { LinkIcon, MessageSquareIcon, MicIcon, SquareIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { getLocalStorageItem, setLocalStorageItem, useLocalStorage } from "~/hooks/useLocalStorage";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useEnvironments } from "~/state/environments";
import { scribeEnvironment } from "~/state/scribe";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Dialog, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { Switch } from "../ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "~/lib/utils";

import { toastManager } from "../ui/toast";
import { useWaitingBarAgents } from "./AgentWaiting";
import { type BoardLiveNotesHost, useBoardLiveNotes } from "./BoardLiveNotes";
import { BoardMeetingNotice, useBoardMeetingNotes } from "./BoardMeetingNotes";
import { BoardMeetingControl } from "./BoardMeetingControl";
import { BoardScribeFolder } from "./BoardScribeFolder";
import {
  BOARD_MEETING_LIVE_EVERY_MS,
  BOARD_MEETING_LIVE_FRESH_MS,
  type BoardCallWatch,
  type BoardMeetingFace,
  type BoardMeetingLinkView,
  type BoardMeetingLiveSent,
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
  boardMeetingLiveToSend,
  boardMeetingTakenByOther,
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
  /** Someone's face on the board, for the header's note-taker. */
  readonly faceOf?: ((guestId: GuestId | undefined) => BoardMeetingFace | undefined) | undefined;
  /**
   * Absent where the viewer cannot change the board. Sends one change on its own, outside the
   * viewer's undo, and says whether the board's keeper took it.
   */
  readonly send:
    | ((
        change: Extract<RoomBoardChange, { type: "board.meeting" | "board.meeting.live" }>,
      ) => Promise<boolean>)
    | undefined;
}

const MEETINGS_HELP = "Open Tinkjam Sync on the computer where Scribe records.";
/** What to do when Scribe did not start or stop: the computer was silent, or Scribe was. */
const recordHelp = (computer: string, silent: boolean) =>
  silent
    ? `${computer} did not answer. Check that Tinkjam Sync is running on it.`
    : `Open Scribe on ${computer}, then try again.`;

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
  /** Its Tinkjam Sync starts and stops Scribe recording, on the person's own press. */
  readonly records: boolean;
  /** The Scribe folder saved in its settings, or "" for Scribe's own. */
  readonly folder: string;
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
        records: capabilities?.scribeRecord === true,
        folder: environment.serverConfig?.settings.scribeFolder ?? "",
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
  liveNoted,
  onOffer,
  onSession,
}: {
  readonly computerId: EnvironmentId;
  readonly current: boolean;
  /** The call the viewer linked here, offered once its note is there even if this page missed its end. */
  readonly linked: BoardPromptMeeting | null;
  /** Calls live notes ran for: their notes are on the board already. */
  readonly liveNoted: ReadonlySet<string>;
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
      liveNoted,
    );
    watch.current = step.watch;
    if (step.offer === null) return;
    rememberOffered(step.offer.meetingId);
    onOffer(computerId, step.offer);
  }, [raw, current, computerId, linkedId, linkedTitle, liveNoted, onOffer, onSession]);
  return null;
}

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
  const readSharedNote = useAtomCommand(scribeEnvironment.readSharedNote, {
    reportFailure: false,
  });
  const record = useAtomCommand(scribeEnvironment.record, { reportFailure: false });
  const stopRecording = useAtomCommand(scribeEnvironment.stopRecording, { reportFailure: false });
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
  // Asking to record on the person's own computer: the confirm, then the request on its way.
  const [recordAsk, setRecordAsk] = useState(false);
  const [inPerson, setInPerson] = useState(false);
  const [recordBusy, setRecordBusy] = useState<"record" | "stop" | null>(null);
  // When Scribe last said something, or the board opened: whether someone else's link is still
  // fresh is judged then, so the board does not render again each minute to check.
  const [now, setNow] = useState(() => Date.now());

  const host = input.link;
  // A board that holds a link takes them: an older keeper would have dropped it.
  const shared =
    host !== undefined && (source?.boardMeeting === true || host.meeting !== undefined);
  const boardLink = host?.meeting;
  const face = boardLink === undefined ? undefined : host?.faceOf?.(boardLink.guestId);
  const boardLive = boardLink?.live;
  const link: BoardMeetingLinkView | null = shared
    ? boardLink === undefined
      ? null
      : {
          meetingId: boardLink.meetingId,
          title: boardLink.title,
          mine: (boardLink.guestId ?? null) === host.viewer,
          name: host.nameOf(boardLink.guestId),
          at: Date.parse(boardLink.at),
          ...(face === undefined ? {} : { face }),
          ...(boardLive === undefined
            ? {}
            : {
                live: {
                  at: Date.parse(boardLive.at),
                  notes: boardLive.notes,
                  acting: boardLive.acting,
                },
              }),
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
  // Kept by content, so the watches look again only when it changes.
  const ranForKey = [...liveNotes.ranFor].toSorted().join("\n");
  const ranFor = new Set(ranForKey === "" ? [] : ranForKey.split("\n"));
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
    { notes: liveNotes.running, acting: liveNotes.acting },
  );

  const rememberAsked = (meetingId: string) =>
    setAsked((current) => boardCallOffered(current, `${boardKey}\n${meetingId}`));
  const linkMeeting = (meeting: BoardPromptMeeting) => {
    rememberAsked(meeting.meetingId);
    const title = meeting.title.trim().slice(0, 300).trim();
    if (shared) {
      void host.send?.({
        type: "board.meeting",
        meeting: { meetingId: meeting.meetingId, title },
      });
    } else setOwnLink({ meetingId: meeting.meetingId, title });
  };
  const unlink = () => {
    if (shared) void host.send?.({ type: "board.meeting", meeting: null });
    else setOwnLink(null);
  };

  // The note-taker's page says on the board whether live notes run, so everyone sees it; a page
  // gone quiet reads as stopped. Kept per link, by this page's clock.
  const liveSent = useRef<{ readonly link: string; readonly sent: BoardMeetingLiveSent } | null>(
    null,
  );
  const sendLive = shared && link?.mine === true ? host.send : undefined;
  const sendsLive = sendLive !== undefined && boardLink !== undefined;
  const liveNow = { notes: liveNotes.running, acting: liveNotes.acting };
  const sayLive = useStableCallback(() => {
    if (sendLive === undefined || boardLink === undefined) {
      liveSent.current = null;
      return;
    }
    const linkKey = `${boardLink.meetingId}\n${boardLink.at}`;
    const at = Date.now();
    const said = boardMeetingLiveToSend({
      board: boardLive,
      sent: liveSent.current?.link === linkKey ? liveSent.current.sent : null,
      live: liveNow,
      now: at,
    });
    if (said === null) return;
    const kept = { link: linkKey, sent: { ...said, at, refused: false } };
    liveSent.current = kept;
    // An older keeper, or a note-taker just replaced, refuses it: nothing to tell anyone.
    void sendLive({ type: "board.meeting.live", live: said }).then((taken) => {
      if (!taken && liveSent.current === kept) {
        liveSent.current = { ...kept, sent: { ...kept.sent, refused: true } };
      }
    });
  });
  const liveKey = [
    sendsLive,
    boardLink?.meetingId,
    boardLink?.at,
    boardLive?.at,
    liveNow.notes,
    liveNow.acting,
  ].join(":");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the board's keeper holds what this page says of its live notes, for everyone else
  useEffect(() => {
    if (liveKey.startsWith("true:")) sayLive();
  }, [liveKey, sayLive]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- while live notes run, the board hears again each minute that this page is still here; the clock is outside React
  useEffect(() => {
    if (!sendsLive || !liveNow.notes) return;
    const timer = window.setInterval(sayLive, BOARD_MEETING_LIVE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [sendsLive, liveNow.notes, sayLive]);
  // Someone else's live notes read as stopped once their page has said nothing for a while.
  const otherLiveAt =
    link !== null && !link.mine && link.live?.notes === true ? link.live.at : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the note-taker's page going quiet is only seen by the clock, once, rather than each minute
  useEffect(() => {
    if (otherLiveAt === null) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(0, otherLiveAt + BOARD_MEETING_LIVE_FRESH_MS - Date.now()) + 1_000,
    );
    return () => window.clearTimeout(timer);
  }, [otherLiveAt]);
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
        title: `Linked ${prompt.meeting.title === "" ? "the call" : `"${prompt.meeting.title}"`}`,
      });
    },
  );
  const onOffer = useStableCallback((id: EnvironmentId, meeting: BoardPromptMeeting) =>
    setOffer({ ...meeting, computerId: id }),
  );

  const nobodyElse = !boardMeetingTakenByOther(link, now);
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
              ? "Scribe hasn't written its notes for this call yet."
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
  /**
   * Puts a note shared in Scribe on the board as cards. Other people wrote in it, so it goes
   * down as it is and never to an agent.
   */
  const addShared = async (from: EnvironmentId, shared: ScribeSharedNote): Promise<boolean> => {
    if (busy) return false;
    setAdding(shared.noteId);
    const result = await readSharedNote({ environmentId: from, input: { noteId: shared.noteId } });
    setAdding(null);
    const read = result._tag === "Success" ? result.value : null;
    const text = read?.text ?? null;
    const note =
      text === null
        ? null
        : ((read?.enhanced === true ? parseScribeMeetingNote(text) : null) ??
          parseScribeSharedNote(text));
    if (note === null) {
      toastManager.add({
        type: "error",
        title: `Could not add ${shared.title || "this note"}`,
        description:
          read === null
            ? "Your computer did not answer. Check that Tinkjam Sync is running on it, then try again."
            : read.note === null
              ? "It is no longer shared in Scribe on your computer."
              : "Its note in Scribe is not one Tinkjam can read.",
      });
      return false;
    }
    const written =
      note.summary !== "" ||
      note.decisions.length + note.actionItems.length + note.shoutOuts.length > 0 ||
      note.topics.some((topic) => topic.points.length > 0);
    if (!written) {
      toastManager.add({
        type: "info",
        title: `Nothing to add from ${shared.title || "this note"}`,
        description: "Nothing is written in it yet. Open it in Scribe, then try again.",
      });
      return false;
    }
    input.onAdd({
      ...note,
      meetingId: "",
      title: note.title === "" ? shared.title : note.title,
      date: note.date === "" ? shared.date : note.date,
    });
    return true;
  };
  const sharedRow = (computer: ScribeComputer, shared: ScribeSharedNote) => {
    const title = shared.title === "" ? "Untitled note" : shared.title;
    const line = boardMeetingLine(shared);
    return (
      <li
        key={shared.noteId}
        data-shared-note={shared.noteId}
        className="-mx-2 flex min-h-12 min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-accent"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {line === "" ? null : <p className="truncate text-xs text-muted-foreground">{line}</p>}
        </div>
        <Button
          size="compact"
          variant="ghost"
          aria-label={`Add ${title} to the board`}
          disabled={busy}
          onClick={() =>
            void addShared(computer.environmentId, shared).then((added) => {
              if (added) setListings(null);
            })
          }
        >
          {adding === shared.noteId ? "Adding…" : "Add"}
        </Button>
      </li>
    );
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
    const canAsk =
      input.onAsk !== undefined && source.canAsk && computer.environmentId === computerId;
    return (
      <li
        key={meeting.meetingId}
        data-meeting={meeting.meetingId}
        className="-mx-2 flex min-h-12 min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-accent"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {line === "" ? null : <p className="truncate text-xs text-muted-foreground">{line}</p>}
        </div>
        {blocked !== null && linkedHere ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  role="img"
                  aria-label="Linked to this board"
                  className="flex size-7 shrink-0 items-center justify-center"
                />
              }
            >
              <LinkIcon aria-hidden className="size-4 text-icon-muted" />
            </TooltipTrigger>
            <TooltipPopup side="top">Linked to this board</TooltipPopup>
          </Tooltip>
        ) : blocked !== null ? (
          <p className="shrink-0 text-end text-xs text-muted-foreground">
            {meeting.meetingId === recordingId ? "Recording" : blocked}
          </p>
        ) : (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              size="compact"
              variant="ghost"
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
              {adding === meeting.meetingId ? "Adding…" : "Add"}
            </Button>
            {canAsk ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Ask your agent about ${title}`}
                      onClick={() => {
                        setListings(null);
                        input.onAsk?.({ meetingId: meeting.meetingId, title });
                      }}
                    />
                  }
                >
                  <MessageSquareIcon />
                </TooltipTrigger>
                <TooltipPopup side="top">Ask your agent</TooltipPopup>
              </Tooltip>
            ) : null}
          </div>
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

  const muted = "text-sm text-muted-foreground";
  const section = (computer: ScribeComputer) => {
    const id = computer.environmentId;
    const listing = listings?.[id];
    const recordingId = boardRecordingOf(sessionOf(id))?.meetingId || null;
    const notFound = listing?.status === "ready" && !listing.result.found;
    return (
      <div key={id} className="flex min-w-0 flex-col gap-1" data-scribe-computer={computer.name}>
        <p role="status" className="text-xs text-muted-foreground">
          {!notFound
            ? boardScribeComputerLine(computer.name, stateOf(computer))
            : computer.folder === ""
              ? `Scribe isn't on ${computer.name}.`
              : `No Scribe in ${computer.folder}. Clear it to use Scribe's own.`}
        </p>
        {!computer.connected ? (
          <p className={muted}>{MEETINGS_HELP}</p>
        ) : listing === undefined ? null : listing.status === "loading" ? (
          <p className={muted}>Looking for meetings…</p>
        ) : listing.status === "failed" ? (
          <p role="alert" className={muted}>
            Couldn't list meetings. Update Tinkjam Sync on {computer.name}.
          </p>
        ) : notFound ? (
          <BoardScribeFolder computerId={id} onSaved={() => list(id, true)} />
        ) : listing.result.meetings.length === 0 ? (
          <p className={muted}>No meetings yet. A call Scribe records shows here.</p>
        ) : (
          <ul className="mt-1 flex flex-col">
            {boardMeetingsOrder(listing.result.meetings, recordingId).map((meeting) =>
              row(computer, meeting, recordingId),
            )}
          </ul>
        )}
      </div>
    );
  };

  const shown = computers.filter(
    (computer) => computer.connected || computer.environmentId === computerId,
  );
  const sharedOn = shown.flatMap((computer) => {
    const listing = listings?.[computer.environmentId];
    const notes = listing?.status === "ready" ? (listing.result.shared ?? []) : [];
    return notes.length === 0 ? [] : [{ computer, notes }];
  });
  // A call of the viewer's that the board's link could be.
  const ownCall = recordings.find((one) => one.meeting.meetingId !== "")?.meeting;
  const quote = (title: string, otherwise: string) => (title === "" ? otherwise : `"${title}"`);
  const boardLine =
    link?.mine === true
      ? {
          text: `You're taking notes from ${quote(link.title, "your call")}`,
          action: (
            <Button size="compact" variant="ghost" onClick={unlink}>
              Unlink
            </Button>
          ),
        }
      : link !== null && !nobodyElse
        ? {
            text: `${link.name} is taking notes from ${quote(link.title, "their call")}`,
            action:
              ownCall === undefined ? null : (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button size="compact" variant="ghost" onClick={() => linkMeeting(ownCall)} />
                    }
                  >
                    Take over
                  </TooltipTrigger>
                  <TooltipPopup side="top">
                    {link.name} stops taking notes, and you take them from{" "}
                    {quote(ownCall.title, "your call")}.
                  </TooltipPopup>
                </Tooltip>
              ),
          }
        : ownCall === undefined
          ? null
          : {
              text: `Scribe is recording ${quote(ownCall.title, "a call")}`,
              action: (
                <Button size="compact" variant="ghost" onClick={() => linkMeeting(ownCall)}>
                  Link
                </Button>
              ),
            };
  const setting = (props: {
    readonly label: string;
    readonly description: string;
    readonly checked: boolean;
    readonly disabled?: boolean;
    readonly onChange: (on: boolean) => void;
    readonly "data-live-notes-setting"?: true;
    readonly "data-call-requests-setting"?: true;
  }) => {
    const { label, description, checked, disabled = false, onChange, ...data } = props;
    return (
      <label className="flex min-w-0 items-center justify-between gap-4" {...data}>
        <span className="flex min-w-0 flex-col">
          <span className={cn("text-sm font-medium", disabled && "text-muted-foreground")}>
            {label}
          </span>
          <span className="text-xs text-muted-foreground">{description}</span>
        </span>
        <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
      </label>
    );
  };
  const acting = liveNotes.acts;
  // Says to everyone that words in the call may change the board.
  const actsLine =
    badge.kind === "other" && badge.acting && !nobodyElse
      ? `${badge.name}'s agent acts on requests made in the call.`
      : null;

  // Starting and stopping Scribe on the person's own computer, only on their own press.
  const own = ready.find((computer) => computer.environmentId === computerId);
  const ownSession = sessionOf(computerId);
  const recorderOn = own !== undefined && own.records && ownSession?.found === true ? own : null;
  const stopOn = async (computer: ScribeComputer) => {
    setRecordBusy("stop");
    const result = await stopRecording({ environmentId: computer.environmentId, input: {} });
    setRecordBusy(null);
    const status = result._tag === "Success" ? result.value.status : null;
    if (status === "stopped" || status === "not_recording") return;
    toastManager.add({
      type: "error",
      title:
        status === "no_scribe"
          ? `Scribe isn't on ${computer.name}.`
          : "Scribe didn't stop recording.",
      ...(status === "no_scribe"
        ? {}
        : { description: recordHelp(computer.name, status === null) }),
    });
  };
  const recorder =
    recorderOn === null ? null : recordBusy === "record" ? (
      <Button size="compact" variant="ghost" disabled>
        <MicIcon aria-hidden />
        Starting…
      </Button>
    ) : ownSession?.recording === true ? (
      <Button
        size="compact"
        variant="ghost"
        disabled={recordBusy !== null}
        onClick={() => void stopOn(recorderOn)}
      >
        <SquareIcon aria-hidden />
        {recordBusy === "stop" ? "Stopping…" : "Stop recording"}
      </Button>
    ) : (
      <Button
        size="compact"
        variant="ghost"
        disabled={recordBusy !== null}
        onClick={() => {
          setInPerson(false);
          setRecordAsk(true);
        }}
      >
        <MicIcon aria-hidden />
        Record with Scribe
      </Button>
    );
  const startOn = async (computer: ScribeComputer) => {
    setRecordAsk(false);
    setRecordBusy("record");
    const result = await record({
      environmentId: computer.environmentId,
      input: inPerson ? { inPerson: true } : {},
    });
    setRecordBusy(null);
    const status = result._tag === "Success" ? result.value.status : null;
    // Recording, or already: the session says so, and the link offer follows from it.
    if (status === "recording" || status === "already_recording") return;
    toastManager.add({
      type: "error",
      title:
        status === "no_scribe"
          ? `Scribe isn't on ${computer.name}.`
          : "Scribe didn't start recording.",
      ...(status === "no_scribe"
        ? {}
        : { description: recordHelp(computer.name, status === null) }),
    });
  };
  const recordConfirm =
    recorderOn === null ? null : (
      <AlertDialog open={recordAsk} onOpenChange={setRecordAsk}>
        <AlertDialogPopup data-record-confirm>
          <AlertDialogHeader>
            <AlertDialogTitle>Record this call with Scribe?</AlertDialogTitle>
            <AlertDialogDescription>
              Scribe starts recording on {recorderOn.name}. Tell the people in the call that you're
              recording.
            </AlertDialogDescription>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <Checkbox checked={inPerson} onCheckedChange={setInPerson} />
              In the room, not a call on this computer
            </label>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button size="sm" onClick={() => void startOn(recorderOn)}>
              Record
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    );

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
          </DialogHeader>
          <div
            className="flex max-h-[min(34rem,70dvh)] min-w-0 flex-col gap-6 overflow-y-auto px-6 pb-6"
            data-board-meetings
          >
            {boardLine === null && actsLine === null && recorder === null ? null : (
              <section className="flex min-w-0 flex-col gap-2" data-this-board>
                <h3 className="text-sm font-medium">This board</h3>
                {boardLine === null ? null : (
                  <div className="flex min-w-0 items-center gap-2" data-meeting-link>
                    <p className="min-w-0 flex-1 text-sm">{boardLine.text}</p>
                    {boardLine.action}
                  </div>
                )}
                {actsLine === null ? null : (
                  <p className="text-xs text-muted-foreground" data-acts-line>
                    {actsLine}
                  </p>
                )}
                {recorder === null ? null : <div className="flex">{recorder}</div>}
              </section>
            )}
            {liveNotes.available || liveNotes.unavailable !== null ? (
              <div className="flex min-w-0 flex-col gap-4">
                {setting({
                  label: "Live notes",
                  description:
                    liveNotes.unavailable ?? "Your agent notes each call Scribe records here.",
                  checked: liveNotes.on,
                  // Left on, they can still be turned off.
                  disabled: liveNotes.unavailable !== null && !liveNotes.on,
                  "data-live-notes-setting": true,
                  onChange: (on) => {
                    if (!on) liveNotes.turnOff();
                    else {
                      setListings(null);
                      liveNotes.turnOn();
                    }
                  },
                })}
                {acting.available
                  ? setting({
                      label: "Act on requests in the call",
                      description: "Your agent does what people in the call ask of this board.",
                      checked: acting.on,
                      "data-call-requests-setting": true,
                      onChange: (on) => {
                        if (!on) acting.turnOff();
                        else {
                          setListings(null);
                          acting.turnOn();
                        }
                      },
                    })
                  : acting.unavailable !== null
                    ? setting({
                        label: "Act on requests in the call",
                        description: acting.unavailable,
                        checked: false,
                        disabled: true,
                        "data-call-requests-setting": true,
                        onChange: () => {},
                      })
                    : null}
              </div>
            ) : null}
            <section className="flex min-w-0 flex-col gap-2">
              <h3 className="text-sm font-medium">Recent</h3>
              {shown.map(section)}
            </section>
            {sharedOn.length === 0 ? null : (
              <section className="flex min-w-0 flex-col gap-2" data-shared-notes>
                <div className="flex min-w-0 flex-col">
                  <h3 className="text-sm font-medium">Shared notes</h3>
                  <p className="text-xs text-muted-foreground">
                    Notes you share in Scribe, as they were when you last had them open there.
                  </p>
                </div>
                {sharedOn.map(({ computer, notes }) => (
                  <div key={computer.environmentId} className="flex min-w-0 flex-col">
                    {sharedOn.length === 1 ? null : (
                      <p className="text-xs text-muted-foreground">{computer.name}</p>
                    )}
                    <ul className="flex flex-col">
                      {notes.map((shared) => sharedRow(computer, shared))}
                    </ul>
                  </div>
                ))}
              </section>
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

  const callEnded =
    offer === null || ranFor.has(offer.meetingId) ? null : (
      <BoardMeetingNotice
        data-call-ended={offer.meetingId}
        icon={<MicIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />}
        title={`${quote(offer.title, "Your call")} ended`}
        line={
          meetingNotes.available && offer.computerId === computerId
            ? "Your agent can write its notes here."
            : null
        }
      >
        <Button
          size="compact"
          disabled={busy}
          onClick={() =>
            void add(offer.computerId, offer).then((added) => {
              if (added) setOffer(null);
            })
          }
        >
          {meetingNotes.available && offer.computerId === computerId ? "Write notes" : "Add notes"}
        </Button>
        <Button size="compact" variant="ghost" onClick={() => setOffer(null)}>
          Not now
        </Button>
      </BoardMeetingNotice>
    );
  const linkOffer =
    asking === null || asking.step.kind === "none" ? null : (
      <BoardMeetingNotice
        data-link-offer={asking.step.meeting.meetingId}
        icon={<MicIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />}
        title={`Scribe is recording ${quote(asking.step.meeting.title, "a call")}`}
        line={
          liveNotes.available && asking.computer.environmentId === computerId
            ? "Your agent takes notes here, on your subscription."
            : null
        }
      >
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
      </BoardMeetingNotice>
    );
  // One notice at a time, the most pressing first.
  const shownNotice =
    [liveNotes.requestNotice, callEnded, linkOffer, meetingNotes.notice, liveNotes.notice].find(
      (one) => one != null && one !== false,
    ) ?? null;

  const notice = (
    <>
      {ready.map((computer) => (
        <ScribeSessionWatch
          key={computer.environmentId}
          computerId={computer.environmentId}
          current={computer.current}
          linked={follow}
          liveNoted={ranFor}
          onOffer={onOffer}
          onSession={onSession}
        />
      ))}
      {shownNotice === null ? null : (
        <div
          className={cn(
            "pointer-events-none fixed inset-x-0 z-[45] flex flex-col items-center gap-2 px-4",
            // Below the note that an agent waits, while it shows.
            belowWaiting ? "top-[6.75rem] max-md:top-[8.5rem]" : "top-14 max-md:top-[5.25rem]",
          )}
        >
          {shownNotice}
        </div>
      )}
    </>
  );
  const dialog = (
    <>
      {picker}
      {recordConfirm}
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
        return `"${meeting.title}" isn't in Scribe on the computer this agent runs on, or Scribe hasn't written its notes yet. Take the meeting off your message, or ask an agent that runs on the computer where Scribe records.`;
      }
    }
    return null;
  };
}
