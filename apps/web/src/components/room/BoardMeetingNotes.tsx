import { type EnvironmentId, ScribeMeetingId, type ThreadId } from "@t3tools/contracts";
import { roomBoardNoteSize } from "@t3tools/shared/roomBoard";
import * as Schema from "effect/Schema";
import { NotebookPenIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";

import { readLocalStorageValue, writeLocalStorageValue } from "~/hooks/useLocalStorage";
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
import { toastManager } from "../ui/toast";
import { BoardNotice } from "./BoardChrome";
import type { BoardLiveNotesHost } from "./BoardLiveNotes";
import {
  LIVE_NOTES_OFF,
  type LiveNotesChanges,
  type LiveNotesRun,
  LiveNotesStored,
  liveNotesAnswered,
  liveNotesAsking,
  liveNotesChanges,
  liveNotesKept,
  liveNotesOutgoing,
  liveNotesSection,
  liveNotesStart,
  liveNotesStoreKey,
} from "./boardLiveNotes.logic";
import type { BoardPromptMeeting } from "./boardMeetings.logic";
import {
  MEETING_NOTES_BUSY_WAIT_MS,
  type MeetingNotesEnd,
  meetingNotesBoard,
  meetingNotesNext,
  meetingNotesReplaces,
  meetingNotesStart,
} from "./boardMeetingNotes.logic";

const isMeetingId = Schema.is(ScribeMeetingId);

/** One meeting's notes being written, in this tab. */
interface Writing {
  readonly meeting: BoardPromptMeeting;
  readonly run: LiveNotesRun;
  /** The section was made by this Add, so it goes again if nothing could be written in it. */
  readonly made: boolean;
  /** What live notes kept before, put back when a section made here goes again. */
  readonly before: LiveNotesStored["run"];
  readonly parts: number;
  readonly busyTries: number;
  readonly waiting: boolean;
  readonly leftOut: number;
  /** Some part of this Add changed the section. */
  readonly wroteHere: boolean;
  /** What the last part wrote, which the board may not show yet when the next is asked. */
  readonly lastWrite: LiveNotesChanges | null;
  /** Puts the meeting's note on the board instead, when its notes cannot be written. */
  readonly otherwise: (() => void) | undefined;
}

const ENDED: Record<Exclude<MeetingNotesEnd, "done">, { title: string; description: string }> = {
  stopped: { title: "Stopped writing notes", description: "Add the meeting again to carry on." },
  busy: {
    title: "Your agent is busy",
    description: "It is working on something else. Add the meeting again once it is done.",
  },
  failed: {
    title: "Your agent could not write the notes",
    description: "Check that it is signed in on your computer, then add the meeting again.",
  },
  offline: {
    title: "Your computer did not answer",
    description: "Check that Tinkjam Sync is running on it, then add the meeting again.",
  },
  section_gone: { title: "Stopped writing notes", description: "Their section was deleted." },
  unavailable: {
    title: "Your agent can't write meeting notes",
    description: "They work with Claude and Codex agents.",
  },
  no_meeting: {
    title: "This call's transcript is not on your computer",
    description: "Add it from the computer where Scribe recorded it.",
  },
};

/** A notice of a meeting over the board: one title line, at most one muted line, its actions. */
export function BoardMeetingNotice({
  icon,
  title,
  line,
  children,
  ...props
}: Omit<ComponentProps<"div">, "title"> & {
  readonly icon: ReactNode;
  readonly title: string;
  readonly line?: string | null | undefined;
}) {
  return (
    <BoardNotice {...props}>
      {icon}
      <div role="status" className="min-w-0 flex-1">
        <p className="truncate font-medium">{title}</p>
        {line == null ? null : <p className="text-xs text-muted-foreground">{line}</p>}
      </div>
      {children}
    </BoardNotice>
  );
}

/**
 * Adding a meeting with the person's own agent: it reads the call's whole transcript on their
 * computer and writes the notes in one section, the way live notes do, sharing their section and
 * record so the two never write a call twice. Each part sends the transcript and the cards this
 * note-taker wrote, and no other card of the board.
 */
export function useBoardMeetingNotes(input: {
  readonly computerId: EnvironmentId | null;
  readonly agentThreadId: ThreadId | undefined;
  readonly host: BoardLiveNotesHost | undefined;
}): {
  /** The person's computer and agent can write a meeting's notes here. */
  readonly available: boolean;
  /** The meeting whose notes are being written, if any. */
  readonly writing: string | null;
  /** Writes a meeting's notes now; `otherwise` puts its note down where they cannot be written. */
  readonly add: (meeting: BoardPromptMeeting, otherwise?: () => void) => void;
  /** Asks first, for a note someone pasted or dropped: false when its notes cannot be written. */
  readonly offer: (meeting: BoardPromptMeeting, otherwise: () => void) => boolean;
  readonly notice: ReactNode;
  readonly dialog: ReactNode;
} {
  const { computerId, agentThreadId, host } = input;
  const key = liveNotesStoreKey(host?.boardKey ?? "");
  const updateLiveNotes = useAtomCommand(scribeEnvironment.updateLiveNotes, {
    reportFailure: false,
  });
  const takesNotes =
    useEnvironment(computerId)?.serverConfig?.environment.capabilities.scribeLiveNotes === true;
  const ready =
    takesNotes && computerId !== null && agentThreadId !== undefined && host !== undefined
      ? { computerId, agentThreadId, host }
      : null;
  const [writing, setWriting] = useState<Writing | null>(null);
  const writingNow = useRef<Writing | null>(null);
  const [asking, setAsking] = useState<{
    readonly meeting: BoardPromptMeeting;
    readonly otherwise: () => void;
  } | null>(null);
  const open = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- leaving the board stops writing in this tab: an answer that comes back after is dropped
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const set = (next: Writing | null) => {
    writingNow.current = next;
    setWriting(next);
  };
  const stored = () => readLocalStorageValue(key, LIVE_NOTES_OFF, LiveNotesStored);
  /**
   * Keeps the run as live notes' record, unless live notes since started on another call. A new
   * Add's `first` keep takes the place of a run that is over and left nothing to do.
   */
  const keep = (run: LiveNotesRun, first = false) => {
    const current = stored().run;
    const replaces = first && meetingNotesReplaces(current);
    if (current !== null && current.startedAt !== run.startedAt && !replaces) return;
    writeLocalStorageValue(
      key,
      (value) => ({ ...value, run: liveNotesKept(run) }),
      LIVE_NOTES_OFF,
      LiveNotesStored,
    );
  };
  const reveal = (sectionId: string) => {
    const section = ready?.host.board.notes.find(
      (note) => note.id === sectionId && note.section === true,
    );
    if (ready === null || section === undefined) return;
    const size = roomBoardNoteSize(section);
    ready.host.reveal({ x: section.x, y: section.y, width: size.w, height: size.h });
  };

  const finish = useStableCallback((done: Writing, why: MeetingNotesEnd) => {
    set(null);
    const title = done.meeting.title === "" ? "the meeting" : done.meeting.title;
    const wrote = Object.keys(done.run.written).length;
    // Nothing written in a section made here: it goes, and the note goes down instead if it can.
    if (done.made && wrote === 0 && ready !== null) {
      ready.host.write({ puts: [], removes: [done.run.sectionId], section: null });
      const current = stored().run;
      if (current !== null && current.startedAt === done.run.startedAt) {
        writeLocalStorageValue(
          key,
          (value) => ({ ...value, run: done.before }),
          LIVE_NOTES_OFF,
          LiveNotesStored,
        );
      }
      if ((why === "unavailable" || why === "no_meeting") && done.otherwise !== undefined) {
        done.otherwise();
        return;
      }
      toastManager.add(
        why === "done"
          ? {
              type: "info",
              title: `No notes from ${title}`,
              description: "Its transcript has nothing to note yet.",
            }
          : { type: "info", ...ENDED[why] },
      );
      return;
    }
    keep({ ...done.run, asking: false, stopped: why === "done" ? "ended" : "stopped" });
    if (why === "done" && !done.wroteHere) {
      reveal(done.run.sectionId);
      toastManager.add({ type: "info", title: `Notes from ${title} are already on this board` });
      return;
    }
    if (why === "done") {
      toastManager.add(
        done.leftOut > 0
          ? {
              type: "info",
              title: `Wrote notes from ${title}`,
              description: "The board is full, so some notes did not fit.",
            }
          : { type: "success", title: `Wrote notes from ${title}` },
      );
      return;
    }
    toastManager.add({ type: "info", ...ENDED[why] });
  });

  /** Asks for the next part; null when the computer or agent went from this board. */
  const askPart = useStableCallback((current: Writing) => {
    if (ready === null) return null;
    const asked = liveNotesAsking(current.run, Date.now(), true);
    const sent = { ...current, run: asked, waiting: false, parts: current.parts + 1 };
    set(sent);
    // Only the words this note-taker wrote, of cards still its own: never another card.
    const board = meetingNotesBoard(ready.host.board, current.lastWrite);
    const { notes, cardOf } = liveNotesOutgoing(asked, board);
    return updateLiveNotes({
      environmentId: ready.computerId,
      input: {
        threadId: ready.agentThreadId,
        meetingId: asked.meetingId,
        from: asked.from,
        // Every part as the last: the run reads to the end of the transcript, and the part that
        // reaches it leaves the section tidy.
        final: true,
        notes: [...notes],
      },
    }).then((result) => ({ sent, cardOf, result }));
  });

  /** Writes what a part brought into the board as it is now, and says what comes next. */
  const answered = useStableCallback(
    (
      sent: Writing,
      cardOf: Readonly<Record<string, string>>,
      result: Awaited<ReturnType<typeof updateLiveNotes>>,
    ) => {
      const value = result._tag === "Success" ? result.value : null;
      const changes =
        ready !== null && value?.status === "updated" && value.notes !== undefined
          ? liveNotesChanges({
              run: sent.run,
              board: meetingNotesBoard(ready.host.board, sent.lastWrite),
              notes: value.notes,
              cardOf,
              viewer: ready.host.viewer,
              older: ready.host.older,
              cardsLeft: ready.host.cardsLeft,
              newId: randomUUID,
            })
          : null;
      if (changes !== null) ready?.host.write(changes);
      const run =
        value === null
          ? { ...sent.run, asking: false }
          : liveNotesAnswered(sent.run, {
              kind: "answer",
              result: value,
              changes,
              now: Date.now(),
            });
      const step = meetingNotesNext({
        answer: value?.status ?? "offline",
        from: sent.run.from,
        next: run.from,
        sectionGone: value?.status === "updated" && changes === null,
        busyTries: sent.busyTries,
        parts: sent.parts,
      });
      const next: Writing = {
        ...sent,
        run: { ...run, stopped: null, problem: null },
        busyTries: value?.status === "busy" ? sent.busyTries + 1 : 0,
        leftOut: sent.leftOut + (changes?.leftOut ?? 0),
        lastWrite: changes,
        wroteHere: sent.wroteHere || changes !== null,
      };
      if (step.kind !== "end") keep({ ...next.run, stopped: "stopped" });
      return { step, next };
    },
  );

  /** Reads the transcript part by part to its end. A Stop, or leaving the board, drops the rest. */
  const write = async (first: Writing) => {
    let current = first;
    for (;;) {
      const asking = askPart(current);
      if (asking === null) return finish(current, "offline");
      const { sent, cardOf, result } = await asking;
      if (!open.current || writingNow.current !== sent) return;
      const { step, next } = answered(sent, cardOf, result);
      if (step.kind === "end") return finish(next, step.why);
      current = next;
      if (step.kind === "ask") continue;
      const waiting = { ...next, waiting: true };
      set(waiting);
      await new Promise((resolve) => window.setTimeout(resolve, MEETING_NOTES_BUSY_WAIT_MS));
      if (!open.current || writingNow.current !== waiting) return;
    }
  };

  const add = (meeting: BoardPromptMeeting, otherwise?: () => void) => {
    if (writingNow.current !== null) return;
    if (ready === null || !isMeetingId(meeting.meetingId)) {
      otherwise?.();
      return;
    }
    const { host } = ready;
    const before = stored();
    const start = meetingNotesStart({
      stored: before,
      meetingId: meeting.meetingId,
      board: host.board,
    });
    const title = meeting.title === "" ? "this meeting" : meeting.title;
    if (start.kind === "live" || start.kind === "there") {
      reveal(start.sectionId);
      toastManager.add({
        type: "info",
        title:
          start.kind === "live"
            ? `Live notes are writing ${title}`
            : `Notes from ${title} are already on this board`,
        description:
          start.kind === "live"
            ? "They finish its notes by themselves."
            : "Delete their section to write them again.",
      });
      return;
    }
    const base = {
      meeting,
      before: before.run,
      parts: 0,
      busyTries: 0,
      waiting: false,
      leftOut: 0,
      lastWrite: null,
      wroteHere: false,
      otherwise,
    };
    if (start.kind === "continue") {
      reveal(start.run.sectionId);
      void write({ ...base, run: start.run, made: false });
      return;
    }
    if (host.cardsLeft < 2) {
      toastManager.add({
        type: "info",
        title: `Nothing was added from ${title}`,
        description: "The board is full. Delete some cards, then try again.",
      });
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
    host.reveal({ ...spot, width: size.w, height: size.h });
    const run = liveNotesStart({
      meetingId: meeting.meetingId,
      title: meeting.title,
      sectionId: section.id,
      now: Date.now(),
    });
    keep({ ...run, stopped: "stopped" }, true);
    void write({ ...base, run, made: true });
  };

  const stop = () => {
    const current = writingNow.current;
    if (current !== null) finish(current, "stopped");
  };

  const notice: ReactNode =
    writing === null ? null : (
      <BoardMeetingNotice
        data-meeting-notes={writing.meeting.meetingId}
        icon={<NotebookPenIcon aria-hidden className="size-4 shrink-0 text-icon-muted" />}
        title={`Writing notes from ${writing.meeting.title === "" ? "the meeting" : `"${writing.meeting.title}"`}…`}
        line={writing.waiting ? "Your agent is busy. Trying again shortly." : null}
      >
        <Button size="compact" variant="ghost" onClick={stop}>
          Stop
        </Button>
      </BoardMeetingNotice>
    );

  const dialog =
    asking === null ? null : (
      <AlertDialog
        open
        onOpenChange={(next) => {
          if (!next) setAsking(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Write notes from{" "}
              {asking.meeting.title === "" ? "this meeting" : `"${asking.meeting.title}"`}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Your agent reads the call's transcript on your computer and writes the notes in one
              section of this board: tasks, decisions, open questions and key points. It runs your
              agent, on your own subscription.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button variant="outline" size="sm" />}
              onClick={asking.otherwise}
            >
              Add Scribe's note
            </AlertDialogClose>
            <Button
              size="sm"
              onClick={() => {
                setAsking(null);
                add(asking.meeting, asking.otherwise);
              }}
            >
              Write notes
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    );

  return {
    available: ready !== null,
    writing: writing?.meeting.meetingId ?? null,
    add,
    offer: (meeting, otherwise) => {
      if (ready === null || !isMeetingId(meeting.meetingId) || writingNow.current !== null) {
        return false;
      }
      setAsking({ meeting, otherwise });
      return true;
    },
    notice,
    dialog,
  };
}
