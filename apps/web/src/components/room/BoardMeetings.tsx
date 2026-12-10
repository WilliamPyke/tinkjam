import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  RoomBoardNote,
  ScribeMeeting,
  ScribeMeetingsListResult,
  ScribeSession,
  ThreadId,
} from "@t3tools/contracts";
import { type ScribeMeetingNote, parseScribeMeetingNote } from "@t3tools/shared/scribeNote";
import * as Schema from "effect/Schema";
import { AsyncResult } from "effect/reactivity";
import { MicIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";
import { useEnvironment } from "~/state/environments";
import { scribeEnvironment } from "~/state/scribe";
import { useAtomCommand } from "~/state/use-atom-command";

import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { cn } from "~/lib/utils";

import { toastManager } from "../ui/toast";
import { useWaitingBarAgents } from "./AgentWaiting";
import { type BoardLiveNotesHost, useBoardLiveNotes } from "./BoardLiveNotes";
import { useBoardMeetingNotes } from "./BoardMeetingNotes";
import { BoardScribeFolder } from "./BoardScribeFolder";
import {
  type BoardCallWatch,
  type BoardPromptMeeting,
  NO_CALL_WATCH,
  boardCallOffered,
  boardCallWatch,
  boardMeetingBlocked,
  boardMeetingLine,
  boardSectionMeetingOf,
} from "./boardMeetings.logic";

/** Where the viewer's meetings come from, and whether one can go with a prompt of theirs. */
export interface BoardMeetingsSource {
  /** The viewer's own computer that is asked for their meetings, or null when none is connected. */
  readonly computerId: EnvironmentId | null;
  /** The viewer's own agent boxes run on their own agent, so a meeting can go with a prompt. */
  readonly canAsk: boolean;
  /** The thread on that computer that the viewer's agent on this board runs from, if it is there. */
  readonly agentThreadId?: ThreadId | undefined;
}

const MEETINGS_HELP =
  "Scribe records your calls and writes up the decisions and tasks. To add them to a board, run Tinkjam Sync on the computer where Scribe runs.";

// Which meeting each section came from, by board, as this browser kept it before boards did.
const SECTIONS_KEY = "t3code:board-meetings:v1";
const OFFERED_KEY = "t3code:scribe-calls-offered:v1";
const PromptMeeting = Schema.Struct({ meetingId: Schema.String, title: Schema.String });
const SectionMeetings = Schema.Record(Schema.String, Schema.Record(Schema.String, PromptMeeting));
const OfferedCalls = Schema.Array(Schema.String);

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
    return getLocalStorageItem(OFFERED_KEY, OfferedCalls) ?? [];
  } catch {
    return [];
  }
};

const rememberOffered = (meetingId: string) => {
  try {
    setLocalStorageItem(OFFERED_KEY, boardCallOffered(readOffered(), meetingId), OfferedCalls);
  } catch {
    // Blocked storage only means the same call may be offered again after a reload.
  }
};

type Listing =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly result: ScribeMeetingsListResult };

/** What the viewer's computer says of Scribe; the computer reads it only while this is mounted. */
function CallEndedWatch({
  computerId,
  onOffer,
  onSession,
}: {
  readonly computerId: EnvironmentId;
  readonly onOffer: (meeting: BoardPromptMeeting) => void;
  readonly onSession: (session: ScribeSession) => void;
}) {
  const session = AsyncResult.getOrElse(
    useAtomValue(scribeEnvironment.session({ environmentId: computerId, input: {} })),
    () => null,
  );
  // What the last look left, for the next one; nothing on screen depends on it.
  const watch = useRef<BoardCallWatch>(NO_CALL_WATCH);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Scribe runs on the person's computer: each state it reports is one more look, timed and remembered outside React
  useEffect(() => {
    if (session === null) return;
    onSession(session);
    const step = boardCallWatch(watch.current, session, Date.now(), new Set(readOffered()));
    watch.current = step.watch;
    if (step.offer === null) return;
    rememberOffered(step.offer.meetingId);
    onOffer(step.offer);
  }, [session, onOffer, onSession]);
  return null;
}

/**
 * The viewer's meetings in Scribe on their own computer: a picker that puts one on the board or
 * hands it to their own agent, and one quiet offer when a call they were on ends. Nothing is
 * added, and nothing reaches an agent, without their click.
 */
export function useBoardMeetings(input: {
  readonly source: BoardMeetingsSource | undefined;
  /** Puts a meeting's note on the board, mid-view. */
  readonly onAdd: (note: ScribeMeetingNote) => void;
  /** Attaches a meeting to the next prompt of one of the viewer's own agent boxes. */
  readonly onAsk: ((meeting: BoardPromptMeeting) => void) | undefined;
  /** The board, for live notes from a call being recorded; absent where they cannot run. */
  readonly liveNotes?: BoardLiveNotesHost | undefined;
}): {
  /**
   * Opens the picker; absent where the board has no meetings to offer, including while the
   * person's computer runs a Tinkjam Sync that cannot read Scribe.
   */
  readonly open: (() => void) | undefined;
  readonly dialog: ReactNode;
  readonly notice: ReactNode;
  /**
   * Asks to write a pasted or dropped meeting note's notes with the person's agent; false when it
   * cannot, and `otherwise` puts the note down if they choose that instead.
   */
  readonly offerNotes: ((note: ScribeMeetingNote, otherwise: () => void) => boolean) | undefined;
} {
  const { source } = input;
  const computerId = source?.computerId ?? null;
  const listMeetings = useAtomCommand(scribeEnvironment.listMeetings, { reportFailure: false });
  const readMeeting = useAtomCommand(scribeEnvironment.readMeeting, { reportFailure: false });
  const [listing, setListing] = useState<Listing | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [offer, setOffer] = useState<BoardPromptMeeting | null>(null);
  const belowWaiting = useWaitingBarAgents().length > 0;
  const readsScribe =
    useEnvironment(computerId)?.serverConfig?.environment.capabilities.scribeMeetings === true;
  const [session, setSession] = useState<ScribeSession | null>(null);
  const liveNotes = useBoardLiveNotes({
    computerId,
    agentThreadId: source?.canAsk === true ? source.agentThreadId : undefined,
    session,
    host: input.liveNotes,
  });
  const meetingNotes = useBoardMeetingNotes({
    computerId,
    agentThreadId: source?.canAsk === true ? source.agentThreadId : undefined,
    host: input.liveNotes,
  });
  if (source === undefined || !readsScribe) {
    return { open: undefined, dialog: null, notice: null, offerNotes: undefined };
  }
  const busy = adding !== null || meetingNotes.writing !== null;

  const open = () => {
    if (computerId === null) return;
    setListing({ status: "loading" });
    void listMeetings({ environmentId: computerId, input: {} }).then((result) =>
      setListing((current) =>
        current === null
          ? null
          : result._tag === "Success"
            ? { status: "ready", result: result.value }
            : { status: "failed" },
      ),
    );
  };
  /** Reads a meeting's enhanced note from the computer and puts it on the board. */
  const addNote = async (meeting: BoardPromptMeeting): Promise<boolean> => {
    if (computerId === null || adding !== null) return false;
    setAdding(meeting.meetingId);
    const result = await readMeeting({
      environmentId: computerId,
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
    input.onAdd({
      ...note,
      meetingId: meeting.meetingId,
      title: note.title === "" ? meeting.title : note.title,
    });
    return true;
  };
  /** The person's agent writes the meeting's notes where it can; its note goes down otherwise. */
  const add = async (meeting: BoardPromptMeeting): Promise<boolean> => {
    if (!meetingNotes.available) return addNote(meeting);
    meetingNotes.add(meeting, () => void addNote(meeting));
    return true;
  };

  const row = (meeting: ScribeMeeting) => {
    const blocked = boardMeetingBlocked(meeting);
    const title = meeting.title === "" ? "Untitled meeting" : meeting.title;
    const line = boardMeetingLine(meeting);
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
        {liveNotes.recording?.meetingId === meeting.meetingId ? (
          <Button
            size="compact"
            variant="outline"
            aria-label={`Take live notes on ${title}`}
            onClick={() => {
              setListing(null);
              liveNotes.turnOn();
            }}
          >
            Take live notes
          </Button>
        ) : blocked !== null ? (
          <p className="max-w-40 shrink-0 text-end text-xs text-muted-foreground">{blocked}</p>
        ) : (
          <>
            {input.onAsk === undefined || !source.canAsk ? null : (
              <Button
                size="compact"
                variant="ghost"
                aria-label={`Ask your agent about ${title}`}
                onClick={() => {
                  setListing(null);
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
                void add({ meetingId: meeting.meetingId, title }).then((added) => {
                  if (added) setListing(null);
                })
              }
            >
              {adding === meeting.meetingId ? "Adding…" : "Add to board"}
            </Button>
          </>
        )}
      </li>
    );
  };

  const picker =
    listing === null ? null : (
      <Dialog
        open
        onOpenChange={(next) => {
          if (!next && adding === null) setListing(null);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Meetings</DialogTitle>
            <DialogDescription>
              Your recent meetings in Scribe on your computer.{" "}
              {meetingNotes.available
                ? "Adding one runs your agent: it reads the call's transcript and writes the notes on this board."
                : "Adding one puts its summary, topics, decisions and tasks on this board."}
            </DialogDescription>
          </DialogHeader>
          {liveNotes.available ? (
            <div className="flex min-w-0 items-center gap-2 px-6 pb-3" data-live-notes-setting>
              <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                {liveNotes.on
                  ? "Live notes are on: your agent takes notes on this board while Scribe records."
                  : "Live notes: your agent can take notes on this board while Scribe records."}
              </p>
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  if (liveNotes.on) liveNotes.turnOff();
                  else {
                    setListing(null);
                    liveNotes.turnOn();
                  }
                }}
              >
                {liveNotes.on ? "Turn off" : "Turn on"}
              </Button>
            </div>
          ) : null}
          <div className="px-6 pb-6" data-board-meetings>
            {listing.status === "loading" ? (
              <p role="status" className="text-sm text-muted-foreground">
                Looking for your meetings…
              </p>
            ) : listing.status === "failed" ? (
              <p role="alert" className="text-sm text-muted-foreground">
                Your computer could not list your meetings. Update Tinkjam Sync on it, then try
                again.
              </p>
            ) : !listing.result.found ? (
              <>
                <p className="text-sm text-muted-foreground">{MEETINGS_HELP}</p>
                {computerId === null ? null : (
                  <BoardScribeFolder computerId={computerId} onSaved={open} />
                )}
              </>
            ) : listing.result.meetings.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No meetings in Scribe yet. Once Scribe has recorded a call, it shows here.
              </p>
            ) : (
              <ul className="flex max-h-[min(24rem,60dvh)] flex-col overflow-y-auto">
                {listing.result.meetings.map(row)}
              </ul>
            )}
          </div>
        </DialogPopup>
      </Dialog>
    );

  const called =
    offer === null ? "" : offer.title === "" ? "Your call" : `Your call "${offer.title}"`;
  const notice = (
    <>
      {computerId === null ? null : (
        <CallEndedWatch computerId={computerId} onOffer={setOffer} onSession={setSession} />
      )}
      {offer === null && liveNotes.notice === null && meetingNotes.notice === null ? null : (
        <div
          className={cn(
            "pointer-events-none fixed inset-x-0 z-[45] flex flex-col items-center gap-2 px-4",
            // Below the note that an agent waits, while it shows.
            belowWaiting ? "top-[6.75rem] max-md:top-[8.5rem]" : "top-14 max-md:top-[5.25rem]",
          )}
        >
          {liveNotes.notice}
          {meetingNotes.notice}
          {offer === null ? null : (
            <div
              className="pointer-events-auto flex w-[min(32rem,100%)] min-w-0 items-center gap-2 rounded-lg bg-popover py-1.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
              data-call-ended={offer.meetingId}
            >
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
                  void add(offer).then((added) => {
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
  return { open, dialog, notice, offerNotes };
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
