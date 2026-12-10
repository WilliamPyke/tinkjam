import type {
  EnvironmentId,
  GuestId,
  RoomBoard,
  RoomBoardSize,
  ScribeSession,
  ThreadId,
} from "@t3tools/contracts";
import { roomBoardNoteSize } from "@t3tools/shared/roomBoard";
import { NotebookPenIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { readLocalStorageValue, useLocalStorage } from "~/hooks/useLocalStorage";
import { useStableCallback } from "~/hooks/useStableCallback";
import { randomUUID } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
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
import type { BoardPromptMeeting } from "./boardMeetings.logic";
import {
  LIVE_NOTES_OFF,
  type LiveNotesChanges,
  type LiveNotesProblem,
  type LiveNotesRun,
  type LiveNotesStop,
  LiveNotesStored,
  liveNotesAnswered,
  liveNotesAsking,
  liveNotesChanges,
  liveNotesKept,
  liveNotesNext,
  liveNotesOutgoing,
  liveNotesRecording,
  liveNotesResumed,
  liveNotesSection,
  liveNotesSectionTitle,
  liveNotesStart,
  liveNotesToStart,
} from "./boardLiveNotes.logic";
import type { BoardPoint, BoardRect } from "./roomBoard.logic";

// How often running live notes look again; they ask the agent far less often.
const LOOK_EVERY_MS = 15_000;
const storeKey = (boardKey: string) => `t3code:live-notes:v1:${boardKey}`;

/** What the board gives live notes: its cards as shown, and a way to write their own. */
export interface BoardLiveNotesHost {
  /** Names the board in this browser's storage. */
  readonly boardKey: string;
  readonly board: Pick<RoomBoard, "notes">;
  readonly viewer: GuestId | null;
  /** The board's keeper may run an earlier Tinkjam, which takes shorter text and smaller sections. */
  readonly older: boolean;
  readonly cardsLeft: number;
  /** Writes live notes' changes as this person's, outside their undo. */
  readonly write: (changes: Pick<LiveNotesChanges, "puts" | "removes" | "section">) => void;
  /** Where a new section of this size goes. */
  readonly placeSection: (size: RoomBoardSize) => BoardPoint;
  readonly reveal: (rect: BoardRect) => void;
}

const STOPPED: Record<LiveNotesStop, string> = {
  stopped: "Stopped for this call.",
  ended: "The call ended, and its notes are done.",
  cap: "They stopped after 3 hours.",
  section_gone: "Their section was deleted.",
  unavailable: "Your agent can't take live notes. They work with Claude and Codex agents.",
  no_meeting: "This call is not in Scribe on the computer that runs your agent.",
  no_room: "The board is full, so they could not start.",
};

const PROBLEMS: Record<LiveNotesProblem, string> = {
  busy: "Skipped an update while your agent was busy.",
  failed: "The last update did not work.",
  offline: "Your computer did not answer.",
  full: "The board is full, so some notes did not fit.",
};

const timeOf = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** What the bar says of a run that goes on: true to what it does now, never more. */
function statusOf(run: LiveNotesRun, ending: boolean): string {
  if (run.asking) {
    return ending
      ? "The call ended. Last update…"
      : run.updatedAt === null
        ? "Reading the call…"
        : "Updating…";
  }
  const updated = run.updatedAt === null ? "No notes yet." : `Updated ${timeOf(run.updatedAt)}.`;
  return [updated, run.problem === null ? null : PROBLEMS[run.problem]].filter(Boolean).join(" ");
}

/**
 * Holds a lock named `name` across this browser's tabs while it is not null, so one tab of a
 * board runs live notes. A browser without locks runs them in each tab that asks.
 */
function useTabLock(name: string | null): boolean {
  const [held, setHeld] = useState(false);
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the lock is the browser's, shared with other tabs; held is what it granted this one
  useEffect(() => {
    if (name === null || locks === undefined) return;
    const abort = new AbortController();
    let release: (() => void) | undefined;
    void locks
      .request(
        name,
        { signal: abort.signal },
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
            setHeld(true);
          }),
      )
      .catch(() => undefined);
    return () => {
      abort.abort();
      release?.();
      setHeld(false);
    };
  }, [name, locks]);
  return locks === undefined ? name !== null : held;
}

/**
 * Live notes on a board, once the person turns them on here: their own agent keeps a section up to
 * date from each call Scribe records, until it ends or they stop it. Each update sends the new
 * transcript and the cards live notes wrote that nobody changed since, and no other card.
 */
export function useBoardLiveNotes(input: {
  readonly computerId: EnvironmentId | null;
  /** The thread on that computer that the person's agent on this board runs from. */
  readonly agentThreadId: ThreadId | undefined;
  readonly session: ScribeSession | null;
  readonly host: BoardLiveNotesHost | undefined;
}): {
  /** Live notes can run here: the person's computer and agent can take them. */
  readonly available: boolean;
  readonly on: boolean;
  /** The call Scribe records now, when live notes are off and could start on it. */
  readonly recording: BoardPromptMeeting | null;
  /** Asks the person to turn live notes on; it changes nothing until they confirm. */
  readonly turnOn: () => void;
  readonly turnOff: () => void;
  readonly notice: ReactNode;
  readonly dialog: ReactNode;
} {
  const { computerId, agentThreadId, session, host } = input;
  const key = storeKey(host?.boardKey ?? "");
  const updateLiveNotes = useAtomCommand(scribeEnvironment.updateLiveNotes, {
    reportFailure: false,
  });
  const config = useEnvironment(computerId)?.serverConfig;
  const takesLiveNotes = config?.environment.capabilities.scribeLiveNotes === true;
  const ready =
    takesLiveNotes && computerId !== null && agentThreadId !== undefined && host !== undefined
      ? { computerId, agentThreadId, host }
      : null;
  const [stored, setStored] = useLocalStorage(key, LIVE_NOTES_OFF, LiveNotesStored);
  // An update on its way and how the last one went, in the tab that runs them.
  const [transient, setTransient] = useState<Pick<LiveNotesRun, "asking" | "problem">>({
    asking: false,
    problem: null,
  });
  const transientNow = useRef(transient);
  const [confirming, setConfirming] = useState(false);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const revealNext = useRef(false);
  const open = useRef(true);
  const held = useTabLock(stored.on && ready !== null ? `tinkjam-live-notes:${key}` : null);

  const recordingMeeting =
    session?.recording === true && session.meeting !== null
      ? { meetingId: session.meeting.meetingId, title: session.meeting.title }
      : null;
  const run = stored.run === null ? null : { ...liveNotesResumed(stored.run), ...transient };

  /** The run as storage has it now, which another tab's Stop may have changed. */
  const runNow = (): LiveNotesRun | null => {
    const kept = readLocalStorageValue(key, LIVE_NOTES_OFF, LiveNotesStored).run;
    return kept === null ? null : { ...liveNotesResumed(kept), ...transientNow.current };
  };
  const commit = (next: LiveNotesRun | null) => {
    const now = { asking: next?.asking ?? false, problem: next?.problem ?? null };
    transientNow.current = now;
    setTransient(now);
    setStored((current) => ({ ...current, run: liveNotesKept(next) }));
  };

  const begin = (meeting: BoardPromptMeeting) => {
    if (ready === null) return;
    const { host } = ready;
    const start = { meetingId: meeting.meetingId, title: meeting.title, now: Date.now() };
    if (host.cardsLeft < 1) {
      commit({ ...liveNotesStart({ ...start, sectionId: "" }), stopped: "no_room" });
      return;
    }
    const section = liveNotesSection({
      id: randomUUID(),
      title: meeting.title,
      meetingId: meeting.meetingId,
      viewer: host.viewer,
      older: host.older,
    });
    const size = roomBoardNoteSize(section);
    const spot = host.placeSection(size);
    host.write({ puts: [{ ...section, ...spot }], removes: [], section: null });
    // Shown when the person just turned them on; one that starts by itself leaves the view be.
    if (revealNext.current) host.reveal({ ...spot, width: size.w, height: size.h });
    revealNext.current = false;
    commit(liveNotesStart({ ...start, sectionId: section.id }));
  };

  const answer = useStableCallback(
    (
      asked: LiveNotesRun,
      cardOf: Readonly<Record<string, string>>,
      result: Awaited<ReturnType<typeof updateLiveNotes>>,
    ) => {
      const now = runNow();
      const same = now !== null && now.startedAt === asked.startedAt;
      // Stopped, replaced, or the board was left while it ran: what came back is dropped.
      if (!open.current || now === null || !same || now.stopped !== null) {
        if (same) commit({ ...now, asking: false });
        return;
      }
      if (result._tag !== "Success" || ready === null) {
        commit(liveNotesAnswered(now, { kind: "offline" }));
        return;
      }
      const changes =
        result.value.status === "updated" && result.value.notes !== undefined
          ? liveNotesChanges({
              run: now,
              board: ready.host.board,
              notes: result.value.notes,
              cardOf,
              viewer: ready.host.viewer,
              older: ready.host.older,
              cardsLeft: ready.host.cardsLeft,
              newId: randomUUID,
            })
          : null;
      if (changes !== null) ready.host.write(changes);
      commit(
        liveNotesAnswered(now, { kind: "answer", result: result.value, changes, now: Date.now() }),
      );
    },
  );

  const tick = useStableCallback(() => {
    if (ready === null || !held || !open.current) return;
    if (!readLocalStorageValue(key, LIVE_NOTES_OFF, LiveNotesStored).on) return;
    const now = runNow();
    const fresh = liveNotesToStart(now, recordingMeeting);
    if (fresh !== null) {
      begin(fresh);
      return;
    }
    if (now === null) return;
    const step = liveNotesNext(now, {
      now: Date.now(),
      recording: liveNotesRecording(session, now.meetingId),
      sectionThere: ready.host.board.notes.some(
        (note) => note.id === now.sectionId && note.section === true,
      ),
    });
    if (step.kind === "wait") return;
    if (step.kind === "stop") {
      commit({ ...now, stopped: step.why });
      return;
    }
    const asked = liveNotesAsking(now, Date.now(), step.final);
    commit(asked);
    // Only the words live notes wrote, of cards still theirs: never another card of the board.
    const { notes, cardOf } = liveNotesOutgoing(asked, ready.host.board);
    void updateLiveNotes({
      environmentId: ready.computerId,
      input: {
        threadId: ready.agentThreadId,
        meetingId: asked.meetingId,
        from: asked.from,
        final: step.final,
        notes: [...notes],
      },
    }).then((result) => answer(asked, cardOf, result));
  });

  const looking = held && stored.on && ready !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paces calls to the person's own computer while live notes are on in this tab; the clock is outside React
  useEffect(() => {
    if (!looking) return;
    const timer = window.setInterval(tick, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [looking, tick]);
  // What is looked at once it changes: a call starting or ending, a run starting, a Stop or Resume.
  const lookNow = [
    looking,
    session?.recording,
    session?.meeting?.meetingId,
    stored.run?.startedAt,
    stored.run?.stopped,
    stored.run?.askedAt,
  ].join(":");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Scribe on the person's computer says when a call starts or ends, and storage when they stop or resume one; each is acted on at once
  useEffect(() => {
    if (lookNow.startsWith("true:")) tick();
  }, [lookNow, tick]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- leaving the board stops live notes in this tab: an answer that comes back after is dropped
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const turnOn = () => {
    revealNext.current = true;
    setConfirming(false);
    setStored((current) => {
      const kept = current.run;
      // Turning them on during a call they stopped picks that call up again.
      const resumes =
        kept !== null &&
        kept.stopped === "stopped" &&
        kept.meetingId === recordingMeeting?.meetingId;
      return {
        on: true,
        run: kept !== null && resumes ? { ...kept, stopped: null, askedAt: null } : kept,
      };
    });
  };
  const turnOff = () =>
    setStored((current) => ({
      on: false,
      run:
        current.run !== null && current.run.stopped === null
          ? { ...current.run, stopped: "stopped" }
          : current.run,
    }));
  const stopCall = () =>
    setStored((current) => ({
      ...current,
      run: current.run === null ? null : { ...current.run, stopped: "stopped" },
    }));
  const resumeCall = () =>
    setStored((current) => {
      const kept = current.run;
      const there =
        kept !== null &&
        (host?.board.notes.some((note) => note.id === kept.sectionId && note.section === true) ??
          false);
      // With its section gone, the call starts again in a new one.
      return {
        ...current,
        run:
          kept !== null && there ? { ...kept, stopped: null, askedAt: null, finalTries: 0 } : null,
      };
    });
  const showSection = () => {
    const section = host?.board.notes.find(
      (note) => note.id === run?.sectionId && note.section === true,
    );
    if (host === undefined || section === undefined) return;
    const size = roomBoardNoteSize(section);
    host.reveal({ x: section.x, y: section.y, width: size.w, height: size.h });
  };

  const bar = (body: {
    readonly state: string;
    readonly title: string;
    readonly line: string;
    readonly actions: ReactNode;
  }) => (
    <div
      className="pointer-events-auto flex w-[min(32rem,100%)] min-w-0 items-center gap-2 rounded-lg bg-popover py-1.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
      data-live-notes={body.state}
    >
      <NotebookPenIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
      <div role="status" className="min-w-0 flex-1">
        <p className="truncate font-medium">{body.title}</p>
        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{body.line}</p>
      </div>
      {body.actions}
    </div>
  );
  const turnOffButton = (
    <Button size="compact" variant="ghost" onClick={turnOff}>
      Turn off
    </Button>
  );
  const thisCall = run !== null && run.meetingId === recordingMeeting?.meetingId;
  const ending =
    run !== null && run.stopped === null && liveNotesRecording(session, run.meetingId) === false;
  const offer =
    ready !== null &&
    !stored.on &&
    recordingMeeting !== null &&
    !dismissed.has(recordingMeeting.meetingId)
      ? recordingMeeting
      : null;

  const notice: ReactNode =
    ready === null ? (
      stored.on ? (
        bar({
          state: "unreachable",
          title: "Live notes are on",
          line:
            config == null
              ? "Your computer is not connected, so they are not running."
              : !takesLiveNotes
                ? "Update Tinkjam Sync on your computer to run them."
                : "Your agent is not on this board, so they are not running.",
          actions: turnOffButton,
        })
      ) : null
    ) : !stored.on ? (
      offer === null ? null : (
        <div
          className="pointer-events-auto flex w-[min(32rem,100%)] min-w-0 items-center gap-2 rounded-lg bg-popover py-1.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
          data-live-notes-offer={offer.meetingId}
        >
          <NotebookPenIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
          <p role="status" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            Scribe is recording {offer.title === "" ? "a call" : `"${offer.title}"`}.
          </p>
          <Button size="compact" onClick={() => setConfirming(true)}>
            Take live notes
          </Button>
          <Button
            size="compact"
            variant="ghost"
            onClick={() => setDismissed((current) => new Set(current).add(offer.meetingId))}
          >
            Not now
          </Button>
        </div>
      )
    ) : !held ? (
      bar({
        state: "elsewhere",
        title: "Live notes are on",
        line: "They run in another tab of this board.",
        actions: turnOffButton,
      })
    ) : run !== null && run.stopped === null && (thisCall || ending) ? (
      bar({
        state: "running",
        title: "Your agent is taking live notes",
        line: `${liveNotesSectionTitle(run.title)}. ${statusOf(run, ending)}`,
        actions: (
          <>
            <Button size="compact" variant="ghost" onClick={showSection}>
              Show
            </Button>
            <Button size="compact" variant="outline" onClick={stopCall}>
              Stop
            </Button>
          </>
        ),
      })
    ) : run !== null && run.stopped !== null && thisCall ? (
      bar({
        state: "stopped",
        title: "Live notes are on",
        line: `${liveNotesSectionTitle(run.title)}. ${STOPPED[run.stopped]}`,
        actions: (
          <>
            {run.stopped === "stopped" ? (
              <Button size="compact" variant="outline" onClick={resumeCall}>
                Resume
              </Button>
            ) : null}
            {turnOffButton}
          </>
        ),
      })
    ) : (
      bar({
        state: "waiting",
        title: "Live notes are on",
        line:
          run !== null && run.stopped !== null && run.stopped !== "stopped"
            ? `${liveNotesSectionTitle(run.title)}. ${STOPPED[run.stopped]} They start again when Scribe records.`
            : "Your agent takes notes here when Scribe records a call.",
        actions: turnOffButton,
      })
    );

  const dialog =
    ready === null ? null : (
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Take live notes on this board?</AlertDialogTitle>
            <AlertDialogDescription>
              While Scribe records a call on your computer, your agent reads the transcript about
              once a minute and keeps one section of this board up to date: tasks, decisions, open
              questions and key points. Each update runs your agent, on your own plan.
            </AlertDialogDescription>
            <AlertDialogDescription>
              Only the transcript and the notes it wrote go to your agent, never other cards. It
              starts by itself each time Scribe records, until you turn it off.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button size="sm" onClick={turnOn}>
              Turn on live notes
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    );

  return {
    available: ready !== null,
    on: stored.on,
    recording: ready !== null && !stored.on ? recordingMeeting : null,
    turnOn: () => setConfirming(true),
    turnOff,
    notice,
    dialog,
  };
}
