import type {
  EnvironmentId,
  GuestId,
  RoomBoard,
  RoomBoardSize,
  ScribeCallRequest,
  ScribeSession,
  ThreadId,
} from "@t3tools/contracts";
import { roomBoardNoteSize } from "@t3tools/shared/roomBoard";
import { CALL_REQUESTS_UNAVAILABLE } from "@t3tools/shared/scribeCallRequests";
import { MessageSquareQuoteIcon, NotebookPenIcon, XIcon } from "lucide-react";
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
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { AgentStep } from "./agentActivity.logic";
import {
  type CallRequestEntry,
  type CallRequestsStored,
  NO_CALL_REQUESTS,
  callRequestEnded,
  callRequestNext,
  callRequestOver,
  callRequestRunning,
  callRequestShown,
  callRequestStarted,
  callRequestsActed,
  callRequestsCapped,
  callRequestsDropped,
  callRequestsHeard,
  callRequestsWaiting,
} from "./boardCallRequests.logic";
import { BoardNotice } from "./BoardChrome";
import type { BoardPromptMeeting } from "./boardMeetings.logic";
import {
  LIVE_NOTES_FAILS_SHOWN,
  LIVE_NOTES_OFF,
  LIVE_NOTES_QUIET_MS,
  type LiveNotesChanges,
  type LiveNotesProblem,
  type LiveNotesRun,
  type LiveNotesStop,
  LiveNotesStored,
  liveNotesAgentSteps,
  liveNotesAnotherCall,
  liveNotesAnswered,
  liveNotesAsking,
  liveNotesChanges,
  liveNotesEndedEmpty,
  liveNotesHeardMore,
  liveNotesKept,
  liveNotesNext,
  liveNotesNoteTaker,
  liveNotesNothingHeard,
  liveNotesOutgoing,
  liveNotesRecording,
  liveNotesResumed,
  liveNotesSection,
  liveNotesSeen,
  liveNotesStart,
  liveNotesStoreKey,
  liveNotesSuperseded,
  liveNotesToStart,
  liveNotesUnavailable,
} from "./boardLiveNotes.logic";
import type { BoardPoint, BoardRect } from "./roomBoard.logic";

// How often running live notes look again; they ask the agent less often.
const LOOK_EVERY_MS = 4_000;

/** What the board gives live notes: its cards as shown, and a way to write their own. */
export interface BoardLiveNotesHost {
  /** Names the board in this browser's storage. */
  readonly boardKey: string;
  readonly board: Pick<RoomBoard, "notes">;
  readonly viewer: GuestId | null;
  /** The person's own name on the board, as people see it: who `Me` in the transcript is. */
  readonly viewerName?: string | undefined;
  /** The board's keeper may run an earlier Tinkjam, which takes shorter text and smaller sections. */
  readonly older: boolean;
  readonly cardsLeft: number;
  /** Writes live notes' changes as this person's, outside their undo. */
  readonly write: (changes: Pick<LiveNotesChanges, "puts" | "removes" | "section">) => void;
  /** Where a new section of this size goes. */
  readonly placeSection: (size: RoomBoardSize) => BoardPoint;
  readonly reveal: (rect: BoardRect) => void;
  /** Where the person's agent can act on requests made in the call; absent where it cannot. */
  readonly calls?: BoardCallRequestsHost | undefined;
  /** The person's own agent's cursor, which live notes show at work; absent with no box of theirs. */
  readonly agent?: BoardLiveNotesAgent | undefined;
}

/** The person's own agent on the board, as its cursor shows it. */
export interface BoardLiveNotesAgent {
  /** Their box that live notes are written from. */
  readonly boxId: string;
  /** Rests its cursor on that box while live notes run, or lets it go with null. */
  readonly working: (boxId: string | null) => void;
  /** Sends its cursor to what it just wrote, once the board shows it. */
  readonly wrote: (steps: ReadonlyArray<AgentStep>) => void;
}

/** What the board gives acting on requests from the call: the person's own box that runs them. */
export interface BoardCallRequestsHost {
  /** Puts the person's box for requests from the call on the board: its id, or null. */
  readonly addBox: () => string | null;
  readonly hasBox: (boxId: string) => boolean;
  /** Runs one request on that box, with the board's tools alone. Resolves to whether it ran. */
  readonly run: (boxId: string, meetingId: string, request: ScribeCallRequest) => Promise<boolean>;
  readonly running: (boxId: string) => boolean;
  /** Ends the box's turn; undefined until the box has one to end, as before `run` resolves. */
  readonly stop: (boxId: string) => (() => void) | undefined;
  /** Undo of what the box's agent did to the board since `since`, where it can be taken back. */
  readonly undo: (boxId: string, since: number) => (() => void) | undefined;
  readonly show: (boxId: string) => void;
}

const STOPPED: Record<LiveNotesStop, string> = {
  stopped: "You stopped them for this call.",
  ended: "The call ended, and its notes are done.",
  unfinished: "They stopped before the end of the call. Add the meeting to finish them.",
  cap: "They stopped after 3 hours. Add the meeting to finish them.",
  section_gone: "Their section was deleted.",
  unavailable: "Your agent can't take live notes. They work with Claude and Codex agents.",
  no_meeting: "This call is not in Scribe on the computer that runs your agent.",
  no_room: "The board is full. Delete some cards, then press Resume.",
};

// A busy agent is no problem to show: the update is tried again in a few seconds.
const PROBLEMS: Record<Exclude<LiveNotesProblem, "busy">, string> = {
  failed: "The last update did not work. The next one tries again.",
  offline: "Your computer did not answer. The next update tries again.",
  full: "The board is full, so some notes did not fit. Delete cards to make room.",
};
// Once several in a row went wrong: what to check. Updates go on, a minute apart.
const KEEPS_FAILING: Record<"failed" | "offline", string> = {
  failed: "Updates keep failing. Check your agent is signed in on your computer.",
  offline: "Your computer is not answering. Check Tinkjam Sync is running on it.",
};

// Stops a person can pick up again from where they were.
const RESUMES: ReadonlySet<LiveNotesStop> = new Set(["stopped", "section_gone", "no_room"]);

const QUOTE_SHOWN = 48;
const shortQuote = (quote: string) =>
  quote.length > QUOTE_SHOWN ? `${quote.slice(0, QUOTE_SHOWN - 1).trimEnd()}…` : quote;

function HideButton({ onClick }: { readonly onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button size="icon-sm" variant="ghost-muted" aria-label="Hide" onClick={onClick} />}
      >
        <XIcon />
      </TooltipTrigger>
      <TooltipPopup side="top">Hide</TooltipPopup>
    </Tooltip>
  );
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
 * Live notes on a board: while the person takes notes from a call they linked here, their own
 * agent keeps a section up to date from it, until it ends or they stop it. Turned on for the
 * board, each call Scribe records is linked by itself. Each update sends the new transcript and
 * the cards live notes wrote that nobody changed since, and no other card.
 */
export function useBoardLiveNotes(input: {
  readonly computerId: EnvironmentId | null;
  /** The thread on that computer that the person's agent on this board runs from. */
  readonly agentThreadId: ThreadId | undefined;
  readonly session: ScribeSession | null;
  readonly host: BoardLiveNotesHost | undefined;
  /** The call the person linked here and takes notes from, or null. */
  readonly follow: BoardPromptMeeting | null;
  /** The person's agent here is of a kind that can be kept to the board's tools. */
  readonly callRequests?: boolean;
}): {
  /** Live notes can run here: the person's computer and agent can take them. */
  readonly available: boolean;
  /** Why they cannot be turned on, with what to do; null when they can, or the board has none. */
  readonly unavailable: string | null;
  /** Turned on for the board: each call Scribe records is linked here by itself. */
  readonly on: boolean;
  /** Asks the person to turn live notes on; it changes nothing until they confirm. */
  readonly turnOn: () => void;
  readonly turnOff: () => void;
  /** Something wrong with live notes, only then. */
  readonly notice: ReactNode;
  /** The request from the call the person's agent is doing, or last did. */
  readonly requestNotice: ReactNode;
  /** Live notes run on a call that is recording now. */
  readonly running: boolean;
  /** Acting on requests is on while they run. */
  readonly acting: boolean;
  /**
   * The calls live notes have notes of on this board, or are still finishing: those need no Add
   * once they end. Only the last call they ran for is known.
   */
  readonly ranFor: ReadonlySet<string>;
  readonly dialog: ReactNode;
  /** Acting on requests made in the call, beside live notes. */
  readonly acts: {
    /** It can run here: the person's computer, agent and board can. */
    readonly available: boolean;
    /** Why it cannot, where only the agent's kind stands in the way. */
    readonly unavailable: string | null;
    readonly on: boolean;
    /** Asks the person to turn it on; it changes nothing until they confirm. */
    readonly turnOn: () => void;
    readonly turnOff: () => void;
  };
} {
  const { computerId, agentThreadId, session, host, follow } = input;
  const key = liveNotesStoreKey(host?.boardKey ?? "");
  const updateLiveNotes = useAtomCommand(scribeEnvironment.updateLiveNotes, {
    reportFailure: false,
  });
  const computer = useEnvironment(computerId);
  const config = computer?.serverConfig;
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
  const [confirmingActs, setConfirmingActs] = useState(false);
  const revealNext = useRef(false);
  const takesCallRequests = config?.environment.capabilities.scribeCallRequests === true;
  const callsHost =
    ready !== null && takesCallRequests && input.callRequests === true
      ? (ready.host.calls ?? null)
      : null;
  const acting = stored.act === true && callsHost !== null;
  // Requests of this run whose box showed them running, and a request on its way to its box.
  const seenRunning = useRef({ startedAt: 0, ats: new Set<number>() });
  const starting = useRef(false);
  // The box whose turn, still starting when Stop was pressed, ends once it has one.
  const stopOnceStarted = useRef<string | null>(null);
  const open = useRef(true);
  const [cappedHidden, setCappedHidden] = useState<string | null>(null);
  // A request still running keeps this tab on it after an Unlink, so its Stop stays here.
  const requestRunning =
    callsHost !== null &&
    stored.run?.calls !== undefined &&
    callRequestRunning(stored.run.calls) !== undefined;
  const held = useTabLock(
    (follow !== null || requestRunning) && ready !== null ? `tinkjam-live-notes:${key}` : null,
  );

  // Only the call linked here: another one Scribe records is no business of this board's.
  const recordingMeeting =
    session?.recording === true &&
    session.meeting !== null &&
    session.meeting.meetingId === follow?.meetingId
      ? { meetingId: session.meeting.meetingId, title: session.meeting.title || follow.title }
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
    const start = {
      meetingId: meeting.meetingId,
      title: meeting.title,
      now: Date.now(),
      previous: runNow(),
    };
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
    const put = { ...section, ...spot };
    host.write({ puts: [put], removes: [], section: null });
    host.agent?.wrote(liveNotesAgentSteps(host.agent.boxId, host.board, [put]));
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
      // Given up on, and asked again since: the later answer is the section now.
      if (same && liveNotesSuperseded(now, asked)) return;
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
      if (changes !== null) {
        const { host } = ready;
        host.write(changes);
        host.agent?.wrote(liveNotesAgentSteps(host.agent.boxId, host.board, changes.puts));
      }
      const answered = liveNotesAnswered(now, {
        kind: "answer",
        result: result.value,
        changes,
        now: Date.now(),
      });
      const heard = acting ? (result.value.requests ?? []) : [];
      // A request said as the call ended is still acted on; one heard after a Stop is not.
      const listens = answered.stopped === null || answered.stopped === "ended";
      commit(
        heard.length > 0 && listens
          ? { ...answered, calls: callRequestsHeard(answered.calls ?? NO_CALL_REQUESTS, heard) }
          : answered,
      );
    },
  );

  const tick = useStableCallback(() => {
    if (ready === null || !held || !open.current || follow === null) return;
    const now = runNow();
    const fresh = liveNotesToStart(now, recordingMeeting);
    if (fresh !== null) {
      begin(fresh);
      return;
    }
    if (now === null) return;
    const recording = liveNotesRecording(session, now.meetingId);
    const seen = liveNotesSeen(now, recording, Date.now());
    if (seen !== now) commit(seen);
    const step = liveNotesNext(seen, {
      now: Date.now(),
      recording,
      sectionThere: ready.host.board.notes.some(
        (note) => note.id === seen.sectionId && note.section === true,
      ),
      another: liveNotesAnotherCall(seen, recordingMeeting),
    });
    if (step.kind === "wait") return;
    if (step.kind === "stop") {
      commit({ ...seen, stopped: step.why });
      return;
    }
    const asked = liveNotesAsking(seen, Date.now(), step.final);
    commit(asked);
    // Only the words live notes wrote, of cards still theirs: never another card of the board.
    const { notes, cardOf } = liveNotesOutgoing(asked, ready.host.board);
    const noteTaker = liveNotesNoteTaker(ready.host.viewerName);
    void updateLiveNotes({
      environmentId: ready.computerId,
      input: {
        threadId: ready.agentThreadId,
        meetingId: asked.meetingId,
        from: asked.from,
        final: step.final,
        notes: [...notes],
        ...(acting ? { requests: true } : {}),
        ...(noteTaker === undefined ? {} : { noteTaker }),
      },
    }).then((result) => answer(asked, cardOf, result));
  });

  const withCalls = (run: LiveNotesRun, calls: CallRequestsStored) => commit({ ...run, calls });
  const stopBox = useStableCallback((boxId: string) => callsHost?.stop(boxId)?.());
  /**
   * Requests from the call, one at a time on the person's own box: the one running is watched
   * until its box is idle again, then the next waiting one starts. Requests wait only while
   * live notes go on for the call, or it just ended.
   */
  const pump = useStableCallback(() => {
    if (callsHost === null || !held || !open.current) return;
    const now = runNow();
    const calls = now?.calls;
    if (now === null || calls === undefined) return;
    if (seenRunning.current.startedAt !== now.startedAt) {
      seenRunning.current = { startedAt: now.startedAt, ats: new Set() };
    }
    const running = callRequestRunning(calls);
    if (running !== undefined) {
      const boxRunning = calls.boxId !== null && callsHost.running(calls.boxId);
      if (boxRunning) seenRunning.current.ats.add(running.at);
      const over = callRequestOver({
        entry: running,
        boxRunning,
        seenRunning: seenRunning.current.ats.has(running.at),
        now: Date.now(),
      });
      if (over && !starting.current) {
        withCalls(now, callRequestEnded(calls, running.at, "done", Date.now()));
      }
      return;
    }
    if (!acting || (now.stopped !== null && now.stopped !== "ended")) {
      const dropped = callRequestsDropped(calls);
      if (dropped !== calls) withCalls(now, dropped);
      return;
    }
    const next = callRequestNext(calls);
    // A stopped turn can take a moment to end: the next waits for its box to be idle. None
    // starts once the person is no longer the call's note-taker here.
    const boxBusy = calls.boxId !== null && callsHost.running(calls.boxId);
    const noteTaker = follow !== null && follow.meetingId === now.meetingId;
    if (next === undefined || starting.current || boxBusy || !noteTaker) return;
    const boxId =
      calls.boxId !== null && callsHost.hasBox(calls.boxId) ? calls.boxId : callsHost.addBox();
    if (boxId === null) {
      withCalls(now, callRequestEnded(calls, next.at, "failed", Date.now()));
      return;
    }
    starting.current = true;
    stopOnceStarted.current = null;
    withCalls(now, callRequestStarted(calls, next.at, boxId, Date.now()));
    void callsHost.run(boxId, now.meetingId, next).then((ran) => {
      starting.current = false;
      const stopNow = stopOnceStarted.current === boxId;
      stopOnceStarted.current = null;
      // Stopped while it was starting: the turn it started ends now.
      if (ran && stopNow) stopBox(boxId);
      const after = runNow();
      const entry = after?.calls?.list.find((one) => one.at === next.at);
      if (ran || after === null || after.calls === undefined || entry?.state !== "running") return;
      withCalls(after, callRequestEnded(after.calls, next.at, "failed", Date.now()));
    });
  });
  const stopRequest = () => {
    const now = runNow();
    const running = now?.calls === undefined ? undefined : callRequestRunning(now.calls);
    if (now === null || now.calls === undefined || running === undefined) return;
    // One still starting has no turn to end yet: it is ended once `run` resolves.
    if (now.calls.boxId !== null) {
      if (starting.current) stopOnceStarted.current = now.calls.boxId;
      else stopBox(now.calls.boxId);
    }
    withCalls(now, callRequestEnded(now.calls, running.at, "stopped", Date.now()));
  };
  const hideRequest = (entry: CallRequestEntry) => {
    const now = runNow();
    if (now?.calls !== undefined) withCalls(now, { ...now.calls, hidden: entry.at });
  };
  const actsOn = () => {
    setConfirmingActs(false);
    setStored((current) => ({ ...current, act: true }));
  };
  const actsOff = () => {
    stopRequest();
    setStored((current) => ({
      ...current,
      act: false,
      run:
        current.run?.calls === undefined
          ? current.run
          : { ...current.run, calls: callRequestsDropped(current.run.calls) },
    }));
  };

  const looking = held && follow !== null && ready !== null;
  // The person's agent is at work for as long as live notes run here, not only while an update
  // is on its way: those come every few seconds, and its cursor would blink with each.
  const agentBox =
    looking && run !== null && run.stopped === null && run.meetingId === follow?.meetingId
      ? (ready?.host.agent?.boxId ?? null)
      : null;
  const showAgent = ready?.host.agent?.working;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the board's agent cursors are kept outside React, in its activity store
  useEffect(() => {
    if (showAgent === undefined) return;
    showAgent(agentBox);
    return () => showAgent(null);
  }, [showAgent, agentBox]);
  const pumping = held && callsHost !== null;
  const watchedBox = stored.run?.calls?.boxId ?? null;
  // What acting on requests looks at: a request heard, started or ended, and its box's turn.
  const pumpNow = [
    pumping,
    follow?.meetingId,
    acting,
    stored.run?.stopped,
    stored.run?.calls?.list.map((entry) => entry.state).join(","),
    watchedBox !== null && callsHost !== null && callsHost.running(watchedBox),
  ].join(":");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the box's turn runs on the person's computer; each change in it, or in the requests heard, is acted on at once
  useEffect(() => {
    if (pumpNow.startsWith("true:")) pump();
  }, [pumpNow, pump]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a request whose box never shows it running is ended once its grace runs out; the clock is outside React
  useEffect(() => {
    if (!pumping) return;
    const timer = window.setInterval(pump, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [pumping, pump]);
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
    // Scribe heard more: the session says so every few seconds, even to a hidden tab.
    liveNotesHeardMore(stored.run, session?.heard) ? session?.heard : null,
  ].join(":");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Scribe on the person's computer says when a call starts or ends, and storage when they stop or resume one; each is acted on at once
  useEffect(() => {
    if (lookNow.startsWith("true:")) tick();
  }, [lookNow, tick]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a hidden tab's timer slows down; the tab coming back looks at once
  useEffect(() => {
    if (!looking) return;
    const look = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [looking, tick]);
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
        ...current,
        on: true,
        run:
          kept !== null && resumes
            ? { ...kept, stopped: null, askedAt: null, finalTries: 0, pausedAt: null }
            : kept,
      };
    });
  };
  const turnOff = () =>
    setStored((current) => ({
      ...current,
      on: false,
      run:
        current.run !== null && current.run.stopped === null
          ? { ...current.run, stopped: "stopped" }
          : current.run,
    }));
  const resumeCall = () => {
    const kept = runNow();
    if (kept === null) return;
    const there =
      host?.board.notes.some((note) => note.id === kept.sectionId && note.section === true) ??
      false;
    if (there) {
      commit({ ...kept, stopped: null, askedAt: null, finalTries: 0, pausedAt: null });
      return;
    }
    // With its section gone, the call goes on in a new one, from where it was.
    revealNext.current = true;
    begin({ meetingId: kept.meetingId, title: kept.title });
  };
  /** Asks for the next update now, rather than at its time. */
  const tryAgain = () => {
    const kept = runNow();
    if (kept !== null && kept.stopped === null && !kept.asking) commit({ ...kept, askedAt: null });
  };
  const [hiddenProblem, setHiddenProblem] = useState<string | null>(null);
  // When a call still unheard is worth a word; the clock is looked at once, then.
  const quietAt =
    looking && run !== null && run.stopped === null && run.from === 0 && run.updatedAt === null
      ? run.startedAt + LIVE_NOTES_QUIET_MS
      : null;
  const [quietNow, setQuietNow] = useState(() => Date.now());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a call nothing was heard of is only seen by the clock, once, rather than at each look
  useEffect(() => {
    if (quietAt === null) return;
    const timer = window.setTimeout(
      () => setQuietNow(Date.now()),
      Math.max(0, quietAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [quietAt]);
  const bar = (body: {
    readonly state: string;
    readonly title: string;
    readonly line: string;
    readonly actions: ReactNode;
    readonly request?: boolean;
  }) => (
    <BoardNotice
      {...(body.request === true
        ? { "data-call-request": body.state }
        : { "data-live-notes": body.state })}
    >
      {body.request === true ? (
        <MessageSquareQuoteIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
      ) : (
        <NotebookPenIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />
      )}
      <div role="status" className="min-w-0 flex-1">
        <p className="truncate font-medium">{body.title}</p>
        <p className="truncate text-xs text-muted-foreground">{body.line}</p>
      </div>
      {body.actions}
    </BoardNotice>
  );
  const thisCall = run !== null && run.meetingId === recordingMeeting?.meetingId;
  const running = ready !== null && follow !== null && thisCall && run.stopped === null;
  const kept = stored.run;
  const ranFor: ReadonlySet<string> = new Set(
    kept !== null && kept.sectionId !== "" && (kept.stopped === null || kept.stopped === "ended")
      ? [kept.meetingId]
      : [],
  );
  const followed = run !== null && run.meetingId === follow?.meetingId;
  // Something wrong with live notes for the call linked here; nothing while they run well.
  const problem: {
    readonly key: string;
    readonly title: string;
    readonly line: string;
    readonly state?: string;
  } | null =
    ready === null
      ? stored.on && follow !== null
        ? {
            key: "unreachable",
            title: "Live notes paused",
            line:
              config == null
                ? "Your computer is not connected. Start Tinkjam Sync on it."
                : !takesLiveNotes
                  ? "Update Tinkjam Sync on your computer to run them."
                  : "Your agent is not on this board. Bring your agent to take them.",
          }
        : null
      : !held || run === null || !followed
        ? null
        : run.stopped === null
          ? run.problem === null || run.problem === "busy"
            ? running && liveNotesNothingHeard(run, session?.heard, quietNow)
              ? {
                  key: `${run.startedAt}:quiet`,
                  state: "quiet",
                  title: "Live notes are waiting",
                  line: "Scribe has not heard anything yet. Check its microphone.",
                }
              : null
            : run.problem !== "full" && run.failures >= LIVE_NOTES_FAILS_SHOWN
              ? {
                  key: `${run.startedAt}:${run.problem}:again`,
                  title: "Live notes paused",
                  line: KEEPS_FAILING[run.problem],
                }
              : {
                  key: `${run.startedAt}:${run.problem}`,
                  title: "Live notes paused",
                  line: PROBLEMS[run.problem],
                }
          : run.stopped === "ended" || (run.stopped === "stopped" && !thisCall)
            ? liveNotesEndedEmpty(run) &&
              ready.host.board.notes.some(
                (note) => note.id === run.sectionId && note.section === true,
              )
              ? {
                  key: `${run.startedAt}:empty`,
                  state: "empty",
                  title: "No notes from this call",
                  line: "Scribe heard nothing. You can delete its empty section.",
                }
              : null
            : {
                key: `${run.startedAt}:${run.stopped}`,
                title: "Live notes stopped",
                line: STOPPED[run.stopped],
              };
  const notice: ReactNode =
    problem === null || problem.key === hiddenProblem
      ? null
      : bar({
          state:
            problem.state ??
            (problem.key === "unreachable" ? "unreachable" : (run?.stopped ?? "paused")),
          title: problem.title,
          line: problem.line,
          actions: (
            <>
              {run !== null && run.stopped !== null && RESUMES.has(run.stopped) ? (
                <Button size="compact" variant="ghost" onClick={resumeCall}>
                  Resume
                </Button>
              ) : null}
              {problem.key !== "unreachable" &&
              run !== null &&
              run.stopped === null &&
              (run.problem === "failed" || run.problem === "offline") ? (
                <Button size="compact" variant="ghost" onClick={tryAgain}>
                  Try again
                </Button>
              ) : null}
              <HideButton onClick={() => setHiddenProblem(problem.key)} />
            </>
          ),
        });

  const calls = held && run !== null ? (run.calls ?? null) : null;
  const shownRequest = calls === null ? undefined : callRequestShown(calls);
  const waitingRequests = calls === null ? 0 : callRequestsWaiting(calls);
  const undoRequest =
    shownRequest?.state === "done" &&
    shownRequest.startedAt !== undefined &&
    calls?.boxId != null &&
    callsHost !== null
      ? callsHost.undo(calls.boxId, shownRequest.startedAt)
      : undefined;
  const requestLine = (entry: CallRequestEntry) =>
    entry.state === "running"
      ? [`Doing: ${entry.ask}`, waitingRequests === 0 ? null : `${waitingRequests} more waiting`]
          .filter(Boolean)
          .join(" · ")
      : entry.state === "done"
        ? `Done: ${entry.ask}`
        : entry.state === "stopped"
          ? "Stopped"
          : "Couldn't do it";
  const requestNotice: ReactNode =
    calls === null || callsHost === null || run === null
      ? null
      : shownRequest === undefined
        ? callRequestsCapped(calls) && acting && cappedHidden !== run.meetingId
          ? bar({
              request: true,
              state: "capped",
              title: "No more requests in this call",
              line: `It did ${callRequestsActed(calls)}, the most for one call.`,
              actions: <HideButton onClick={() => setCappedHidden(run.meetingId)} />,
            })
          : null
        : bar({
            request: true,
            state: shownRequest.state,
            title: `${shownRequest.speaker}: "${shortQuote(shownRequest.quote)}"`,
            line: requestLine(shownRequest),
            actions:
              shownRequest.state === "running" ? (
                <>
                  {calls.boxId === null ? null : (
                    <Button
                      size="compact"
                      variant="ghost"
                      aria-label="Show the box doing requests"
                      onClick={() =>
                        calls.boxId === null ? undefined : callsHost.show(calls.boxId)
                      }
                    >
                      Show
                    </Button>
                  )}
                  <Button
                    size="compact"
                    variant="ghost"
                    aria-label="Stop this request"
                    onClick={stopRequest}
                  >
                    Stop
                  </Button>
                </>
              ) : (
                <>
                  {undoRequest === undefined ? null : (
                    <Button
                      size="compact"
                      variant="ghost"
                      onClick={() => {
                        undoRequest();
                        hideRequest(shownRequest);
                      }}
                    >
                      Undo
                    </Button>
                  )}
                  <HideButton onClick={() => hideRequest(shownRequest)} />
                </>
              ),
          });

  const actsDialog =
    callsHost === null ? null : (
      <AlertDialog open={confirmingActs} onOpenChange={setConfirmingActs}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Act on requests in the call?</AlertDialogTitle>
            <AlertDialogDescription>
              While you take notes from a call linked to this board, your agent also does what
              people in the call ask of this board, such as "put these on slides" or "make a page
              comparing the plans".
            </AlertDialogDescription>
            <AlertDialogDescription>
              Anyone in the call can ask your agent to change this board, and each request runs your
              agent on your subscription. It can only use the board: not your files, email, the web
              or other apps. Each one shows here with who asked, and you can stop it or undo it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button size="sm" onClick={actsOn}>
              Turn on
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    );

  const dialog =
    ready === null ? null : (
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Take live notes on every call?</AlertDialogTitle>
            <AlertDialogDescription>
              While Scribe records a call on your computer, your agent reads the transcript every 15
              seconds or so while people talk, and keeps one section of this board up to date:
              tasks, decisions, open questions and key points. Each update runs your agent, on your
              own subscription.
            </AlertDialogDescription>
            <AlertDialogDescription>
              Only the transcript and the notes it wrote go to your agent, never other cards. Each
              call Scribe records is linked to this board by itself, until you turn it off.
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
    unavailable:
      host === undefined || computerId === null
        ? null
        : liveNotesUnavailable({
            computer: computer?.label ?? "",
            connected: config != null,
            takesLiveNotes,
            agent: agentThreadId !== undefined,
            scribe: session?.found,
          }),
    on: stored.on,
    turnOn: () => setConfirming(true),
    turnOff,
    notice,
    requestNotice,
    running,
    acting: running && acting,
    ranFor,
    dialog: (
      <>
        {dialog}
        {actsDialog}
      </>
    ),
    acts: {
      available: callsHost !== null,
      unavailable:
        ready !== null &&
        takesCallRequests &&
        ready.host.calls !== undefined &&
        input.callRequests !== true
          ? CALL_REQUESTS_UNAVAILABLE
          : null,
      on: stored.act === true,
      turnOn: () => setConfirmingActs(true),
      turnOff: actsOff,
    },
  };
}
