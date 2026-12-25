import type { PreparedConnection } from "@t3tools/client-runtime/connection";
import {
  downloadEnvironmentSpeechModel,
  getEnvironmentSpeechModels,
  getEnvironmentSpeechStatus,
  selectEnvironmentSpeechModel,
} from "@t3tools/client-runtime/voice-input";
import {
  BOARD_VOICE_BOARD_MAX_CARDS,
  BOARD_VOICE_CARD_TEXT_MAX_LENGTH,
  BOARD_VOICE_TEXT_MAX_LENGTH,
  type BoardVoiceCard,
  type BoardVoiceEvent,
  type BoardVoiceSayInput,
  type BoardVoiceStartResult,
  type GuestId,
  type RoomBoard,
  type RoomBoardNote,
  type RoomBoardNoteColor,
  type SpeechTranscriptionOptions,
} from "@t3tools/contracts";
import { chooseSetupSpeechModel } from "@t3tools/shared/speech";
import type { RefObject } from "react";
import { flushSync } from "react-dom";

import { randomUUID } from "~/lib/utils";
import { preferredSpeechLanguages } from "~/speech/preferredSpeechLanguages";
import { runEnvironmentSpeech } from "~/speech/runEnvironmentSpeech";
import { bindAudioGrant } from "~/speech/voiceConsent";

import { boardNextCard, boardReadingOrder } from "./boardCommands.logic";
import {
  NO_VOICE_CLAUSES,
  type VoiceClause,
  type VoiceClauseState,
  type VoiceHeard,
  voiceHeard,
  voiceLoud,
  voicePending,
  voiceRequestPaused,
  voiceTick,
  voiceWaiting,
} from "./boardVoiceClauses.logic";
import { type VoiceCompanion, createVoiceCompanion } from "./boardVoiceCompanion";
import {
  type VoiceCommand,
  voiceCommand,
  voiceCommandIsViewOnly,
  voiceDictation,
} from "./boardVoiceGrammar.logic";
import {
  type BoardSpeech,
  browserSpeechOffered,
  microphoneProblem,
  openBoardSpeech,
  openBrowserSpeech,
} from "./boardVoiceSpeech";
import { type BoardPoint, type BoardRect, boardAgentTurnLine } from "./roomBoard.logic";

/** The small model on the person's own computer, as the board reaches it. */
export interface BoardVoiceLink {
  /**
   * Warms the model for the person's own agent box. `unsupported`: their computer's Tinkjam Sync
   * is older and cannot do this. Null: their computer did not answer, which a later try may fix.
   */
  readonly start: (boxId: string) => Promise<BoardVoiceStartResult | "unsupported" | null>;
  /** Sends one clause and hears what it does, in order. Resolves once it ended; false: it never ran. */
  readonly say: (
    input: BoardVoiceSayInput,
    onEvent: (event: BoardVoiceEvent) => void,
  ) => Promise<boolean>;
  readonly stop: (sessionId: string) => Promise<void>;
  readonly end: (sessionId: string) => Promise<void>;
}

/** What the board lets a voice do: its own functions, as of its last render. */
export interface BoardVoiceHost {
  readonly surfaceRef: RefObject<HTMLDivElement | null>;
  readonly board: RoomBoard;
  readonly viewer: GuestId | null;
  readonly selection: ReadonlySet<string>;
  readonly presenting: boolean;
  /** How many steps this person's own undo holds. */
  readonly undoDepth: number;
  readonly labelOf: (note: RoomBoardNote) => string;
  /** Where the pointer is on the board, or null while it is off it. */
  readonly pointer: () => BoardPoint | null;
  /** The part of the board on screen. */
  readonly seen: () => BoardRect;
  readonly onSelect: (refs: ReadonlySet<string>) => void;
  readonly onShowCard: (ref: string) => void;
  readonly onZoomToCard: (ref: string) => void;
  readonly onFrame: (refs: ReadonlyArray<string>) => void;
  readonly onFit: () => void;
  readonly onZoomToSelection: () => void;
  readonly onZoomBy: (factor: number) => void;
  readonly onPanBy: (dx: number, dy: number) => void;
  readonly onSelectAll?: (() => void) | undefined;
  readonly onUndo?: (() => boolean) | undefined;
  readonly onRedo?: (() => boolean) | undefined;
  readonly onAdd?:
    | ((kind: "note" | "task", text: string, at: BoardPoint | null) => string | null)
    | undefined;
  /** Writes a note's text as typing does; `onSettle` saves it as leaving the note does. */
  readonly onWrite?: ((noteId: string, text: string) => void) | undefined;
  readonly onSettle?: ((noteId: string) => void) | undefined;
  readonly onAddSection?: ((name: string, at: BoardPoint | null) => string | null) | undefined;
  readonly onConnect?: ((from: string, to: string) => void) | undefined;
  readonly onGroup?: (() => void) | undefined;
  readonly onTidy?: (() => void) | undefined;
  readonly onDuplicate?: (() => void) | undefined;
  readonly onDelete?: (() => void) | undefined;
  readonly onNudge?: ((dx: number, dy: number) => void) | undefined;
  /** Colours the notes among these, and says how many it could. */
  readonly onColor?:
    | ((noteIds: ReadonlyArray<string>, color: RoomBoardNoteColor) => number)
    | undefined;
  /** Turns notes into tasks, for this person with `mine`, and says how many. Absent where the board cannot. */
  readonly onTasks?: ((noteIds: ReadonlyArray<string>, mine: boolean) => number) | undefined;
  /** Moves the view as little as it takes to show this part of the board. */
  readonly onReveal?: ((rect: BoardRect) => void) | undefined;
  /** Whether the agent of this box is at work now. */
  readonly boxWorking?: ((boxId: string) => boolean) | undefined;
  /** How this box's last run ended and when, where the board can read it; null: none ended yet. */
  readonly boxEnd?:
    | ((
        boxId: string,
      ) =>
        | { readonly outcome: "done" | "stopped" | "failed"; readonly at: string }
        | null
        | undefined)
    | undefined;
  /** Presents a deck: the one named, else the selected one, else the board's first. */
  readonly onPresent?: ((id?: string) => boolean) | undefined;
  /** This person's own agent box, or null when they have none on the board. */
  readonly ownBox: string | null;
  readonly ownBoxes: ReadonlyArray<string>;
  readonly onAddOwnBox?: (() => string | null) | undefined;
  /** Sends a prompt to this person's own agent box. Absent: they cannot. */
  readonly onAsk?: ((boxId: string, text: string) => Promise<boolean>) | undefined;
  readonly onStopBox?: ((boxId: string) => void) | undefined;
  /** Takes back one agent turn by its id, or the newest of this person's agent without one. */
  readonly onUndoAgent?: ((turnId?: string) => boolean) | undefined;
  /** Keeps the board's own agent cursor off a box while the voice's pointer shows its work. */
  readonly onQuietAgent?: ((boxId: string | null) => void) | undefined;
}

/** What listening needs from the person's own computer. */
export interface BoardVoiceSpeechOn {
  readonly prepared: PreparedConnection;
  /** The person's own choice to send their voice to this computer, which listening is bound to. */
  readonly grantId: string;
  readonly options: SpeechTranscriptionOptions;
  readonly microphoneId: string;
  readonly language: string;
}

export interface BoardVoiceEnv {
  readonly link: BoardVoiceLink | null;
  /** A computer of this person's is connected to this board. */
  readonly computer: boolean;
  readonly computerName: string | null;
  /** Null with `speechMissing` saying why. */
  readonly speech: BoardVoiceSpeechOn | null;
  readonly speechMissing: "computer" | "unsupported" | "consent" | null;
}

export interface VoiceTiming {
  readonly id: string;
  readonly text: string;
  readonly path: "grammar" | "model" | "agent box";
  /** Milliseconds from the clause's last word. */
  readonly dispatched: number;
  readonly firstEvent?: number;
  readonly firstTarget?: number;
  readonly firstDone?: number;
  readonly end?: number;
  /** What the computer measured, from the clause reaching it. */
  readonly computer?: {
    readonly firstText?: number | undefined;
    readonly firstLine?: number | undefined;
    readonly firstChange?: number | undefined;
    readonly total: number;
  };
}

export interface VoiceLine {
  readonly text: string;
  readonly tone: "said" | "asked" | "did" | "problem";
}

export interface BoardVoiceSnapshot {
  readonly on: boolean;
  readonly listening: "off" | "starting" | "on";
  /** Why it is not listening, in words for the person; typing still works. */
  readonly problem: string | null;
  /** They have to allow their voice to go to their computer first. */
  readonly needsConsent: boolean;
  /** Their browser's own speech recognition can be chosen instead. */
  readonly offerBrowserSpeech: boolean;
  readonly browserSpeech: boolean;
  /** A speech model their computer needs first. */
  readonly download: {
    readonly name: string;
    readonly megabytes: number;
    readonly percent: number | null;
    readonly failed: boolean;
  } | null;
  readonly speaking: boolean;
  readonly heard: VoiceHeard;
  readonly line: VoiceLine | null;
  readonly running: string | null;
  readonly waiting: string | null;
  /** Words for their agent box, gathered while they talk: the one request about to go. */
  readonly gathering: string | null;
  /** The request their agent box works on, which Stop also stops, and for how long. */
  readonly asked: { readonly text: string; readonly seconds: number } | null;
  /** What they said while it worked: one request more, sent when that one ends. */
  readonly later: string | null;
  /** The cards their agent box's last request changed, which Show brings into view. */
  readonly landed: ReadonlyArray<string>;
  readonly canUndo: boolean;
  /** `fast`: the small model. `slow`: their agent box. `none`: simple commands only. */
  readonly model: "starting" | "fast" | "slow" | "none";
  readonly modelNote: string | null;
  readonly timings: ReadonlyArray<VoiceTiming>;
}

const OFF: BoardVoiceSnapshot = {
  on: false,
  listening: "off",
  problem: null,
  needsConsent: false,
  offerBrowserSpeech: false,
  browserSpeech: false,
  download: null,
  speaking: false,
  heard: { settled: "", tentative: "" },
  line: null,
  running: null,
  waiting: null,
  gathering: null,
  asked: null,
  later: null,
  landed: [],
  canUndo: false,
  model: "none",
  modelNote: null,
  timings: [],
};

/** Left out beside the reason the board cannot listen, which says the same. */
export const NO_COMPUTER_NOTE =
  "No computer of yours is connected, so only simple commands work, like add a note or zoom in.";

const TICK_MS = 50;
const QUIET_AFTER_MS = 1_500;
/** How long after a sentence the board has drawn what it did, and its undo steps can be counted. */
const DRAWN_MS = 400;
const TIMINGS_KEPT = 12;
/** How long after Stop a sentence their computer has not ended is let go of here. */
export const STOP_GIVE_UP_MS = 5_000;
const BOX_WATCH_MS = 250;
const STOP_AGAIN_MS = 1_000;
const STOP_WINDOW_MS = 15_000;
/** How long a request waits for any sign of its run, as from a computer that reports none. */
const BOX_SILENT_MS = 20_000;
const NO_REFS: ReadonlyArray<string> = [];
const joined = (before: string | undefined, text: string) =>
  before === undefined || before === ""
    ? text
    : `${before}${/[.!?:;,]$/.test(before) ? "" : "."} ${text}`;
const ERRORS: Readonly<Record<string, string>> = {
  no_session: "Your agent had gone quiet. It is starting again: say that once more.",
  busy: "Still working on the last thing you said.",
  model_failed: "Your agent could not work that out. Say it again, or another way.",
  board_unreachable: "Your computer could not reach the board. Check its connection.",
  room_ended: "Your computer is no longer on this board. Press Bring my agent.",
  too_fast: "That was too many at once. Wait a moment, then say it again.",
};

/** About a note: what is shown of a place before the card that lands there is known. */
const NEW_CARD = { width: 200, height: 150 };

const noteRef = (id: string) => `note:${id}`;
const noteIdOf = (ref: string) => (ref.startsWith("note:") ? ref.slice("note:".length) : null);

/** One request their agent box works on. */
interface BoxRequest {
  readonly boxId: string;
  readonly text: string;
  readonly at: number;
  /** The work this box had done before, so what is new is this request's. */
  readonly turns: ReadonlySet<string>;
  readonly endedAt: string | undefined;
  sentAt: number | null;
  began: boolean;
  idle: number;
  stopped: boolean;
}

export interface BoardVoiceStore {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => BoardVoiceSnapshot;
  /** The microphone's level as it is heard, many times a second, so never in the snapshot. */
  readonly onLevels: (listener: (levels: ReadonlyArray<number>) => void) => () => void;
  readonly companion: VoiceCompanion;
  readonly toggle: () => void;
  readonly off: () => void;
  /** A sentence typed in the strip: the same as saying it. */
  readonly type: (text: string) => void;
  readonly stop: () => void;
  readonly undo: () => void;
  /** Brings the cards their agent box's last request changed into view. */
  readonly show: () => void;
  /** They allowed their voice to go to their computer: tries to listen again. */
  readonly listen: () => void;
  readonly download: () => void;
  readonly chooseBrowserSpeech: () => void;
  /** Whether Esc has something to stop. */
  readonly busy: () => boolean;
  readonly dispose: () => void;
}

/**
 * One board's voice: what was heard becomes clauses, a clause the grammar knows runs at once with
 * the board's own functions, and any other goes to the small model on the person's own computer,
 * whose answers are run as they arrive. Kept outside React, so words arriving several times a
 * second render the strip alone.
 */
export function createBoardVoice(deps: {
  readonly host: () => BoardVoiceHost;
  readonly env: () => BoardVoiceEnv;
}): BoardVoiceStore {
  const listeners = new Set<() => void>();
  const levelListeners = new Set<(levels: ReadonlyArray<number>) => void>();
  const companion = createVoiceCompanion();
  let snapshot = OFF;
  let clauses: VoiceClauseState = NO_VOICE_CLAUSES;
  let speech: BoardSpeech | null = null;
  let ticker: ReturnType<typeof setInterval> | null = null;
  let session: { readonly id: string; readonly boxId: string } | null = null;
  let slowBox: string | null = null;
  let gathered: { readonly text: string; readonly at: number } | null = null;
  // A stop asked for before the run began does nothing there, so it is asked again once it has.
  let stopping: {
    readonly boxId: string;
    readonly until: number;
    at: number;
    seen: boolean;
  } | null = null;
  let asked: BoxRequest | null = null;
  let later: { readonly text: string; readonly at: number; readonly typed: boolean } | null = null;
  let watchedAt = 0;
  let givingUp: ReturnType<typeof setTimeout> | null = null;
  /** Bumped whenever the microphone goes on or off, so late answers of an older go are dropped. */
  let turn = 0;
  let dictating: { readonly id: string; text: string; readonly depth: number } | null = null;
  let running: {
    readonly id: string;
    readonly text: string;
    readonly depth: number;
    readonly lastWordAt: number;
    readonly dispatchedAt: number;
    readonly typed: boolean;
    stopped: boolean;
    /** Their computer no longer had the session: the words go to a fresh one, once. */
    lost: boolean;
    /** It changed the board as this person's own edit. */
    edited: boolean;
  } | null = null;
  let waiting: VoiceClause | null = null;
  let retried: string | null = null;
  /**
   * What Undo takes back: the last sentence that changed the board. `depth` is this person's own
   * undo before it and `after` once the board drew it, so edits they made since are left alone.
   */
  let last: {
    readonly depth: number;
    readonly turnId?: string | undefined;
    readonly at: number;
    after: number | null;
  } | null = null;
  const did = (depth: number, turnId?: string) => {
    last = { depth, turnId, at: Date.now(), after: null };
  };

  const set = (next: Partial<BoardVoiceSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  };
  const say = (text: string, tone: VoiceLine["tone"] = "did") => set({ line: { text, tone } });
  const host = () => deps.host();

  const timing = (entry: VoiceTiming) =>
    set({
      timings: [...snapshot.timings.filter((one) => one.id !== entry.id), entry].slice(
        -TIMINGS_KEPT,
      ),
    });
  const timed = (id: string, change: Partial<VoiceTiming>) => {
    const entry = snapshot.timings.find((one) => one.id === id);
    if (entry !== undefined) timing({ ...entry, ...change });
  };

  const drawn = (): ReadonlyArray<{
    readonly ref: string;
    readonly rect: BoardRect;
    readonly element: HTMLElement;
  }> =>
    [...(host().surfaceRef.current?.querySelectorAll<HTMLElement>("[data-board-item]") ?? [])].map(
      (element) => ({
        ref: element.dataset.boardItem ?? "",
        element,
        rect: {
          x: element.offsetLeft,
          y: element.offsetTop,
          width: element.offsetWidth,
          height: element.offsetHeight,
        },
      }),
    );
  const within = (rect: BoardRect, point: BoardPoint) =>
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height;
  /** The card under the pointer: a card over a section before the section. */
  const pointed = (): string | null => {
    const at = host().pointer();
    if (at === null) return null;
    const under = drawn().filter(
      ({ rect, element }) => within(rect, at) && !element.hasAttribute("data-board-pin"),
    );
    return (
      under.findLast(({ element }) => !element.hasAttribute("data-board-section"))?.ref ??
      under.at(-1)?.ref ??
      null
    );
  };
  /** Makes "this", "these" and "that" the selection: what is selected, else the card pointed at. */
  const aim = (): boolean => {
    if (host().selection.size > 0) return true;
    const ref = pointed();
    if (ref === null) {
      say("Select a card first, or point at one.", "asked");
      return false;
    }
    flushSync(() => host().onSelect(new Set([ref])));
    return true;
  };
  let unquiet: ReturnType<typeof setTimeout> | null = null;
  /**
   * Keeps the board's own cursor for this person's agent off while their voice's pointer shows the
   * same work, and for a moment after: the last change may be drawn after the sentence has ended.
   */
  const quiet = (boxId: string | null, now = false) => {
    if (unquiet !== null) clearTimeout(unquiet);
    unquiet = null;
    if (boxId !== null || now) return host().onQuietAgent?.(boxId);
    unquiet = setTimeout(() => {
      unquiet = null;
      host().onQuietAgent?.(null);
    }, QUIET_AFTER_MS);
  };
  /** Brings where a change is about to land into view, when it is not there already. */
  /** The board moves only when this is off the page or under the strip. */
  const show = (rect: BoardRect) => host().onReveal?.(rect);
  const cards = () =>
    host().board.notes.flatMap((note) =>
      note.kind === "comment" ? [] : [{ ref: noteRef(note.id), label: host().labelOf(note) }],
    );
  const context = () => ({ cards: cards(), presenting: host().presenting });
  const cannot = () => say("You cannot change this board.", "problem");

  const pressKey = (key: string) =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

  /** Runs a command with the board's own functions and says what it did, or why it did not. */
  const run = (command: VoiceCommand, typed: boolean): void => {
    const board = host();
    switch (command.type) {
      case "stop":
        return stop();
      case "zoom":
        board.onZoomBy(command.factor);
        return say(command.factor > 1 ? "Zoomed in." : "Zoomed out.");
      case "fit":
        board.onFit();
        return say("Showing everything.");
      case "pan":
        return board.onPanBy(command.dx, command.dy);
      case "zoom-to": {
        const note = board.board.notes.find((one) => noteRef(one.id) === command.ref);
        flushSync(() => board.onSelect(new Set([command.ref])));
        host().onFrame([command.ref]);
        return say(note === undefined ? "Here it is." : `Showing ${board.labelOf(note)}.`);
      }
      case "zoom-selection":
        if (!aim()) return;
        host().onZoomToSelection();
        return say("Zoomed to it.");
      case "select-all":
        if (board.onSelectAll === undefined) return cannot();
        board.onSelectAll();
        return say("Selected everything.");
      case "clear-selection":
        board.onSelect(new Set());
        return say("Nothing is selected.");
      case "step": {
        const order = boardReadingOrder(
          drawn().filter(
            ({ element }) =>
              !element.hasAttribute("data-board-pin") &&
              !element.hasAttribute("data-board-section"),
          ),
        ).map(({ ref }) => ref);
        const next = boardNextCard(order, board.selection, command.direction);
        if (next === null) return say("There are no cards yet.", "asked");
        return board.onShowCard(next);
      }
      case "undo": {
        const taken = last;
        last = null;
        // What their agent just did for them is not in their own undo: it is taken back as a turn.
        if (taken?.turnId !== undefined && untouchedSince(taken) && takeBack(taken).done) {
          return say("Undone.");
        }
        if (board.onUndo === undefined) return cannot();
        return say(board.onUndo() ? "Undone." : "Nothing to undo.");
      }
      case "redo":
        last = null;
        if (board.onRedo === undefined) return cannot();
        return say(board.onRedo() ? "Done again." : "Nothing to redo.");
      case "undo-agent":
        last = null;
        if (board.onUndoAgent === undefined) return cannot();
        return say(
          board.onUndoAgent()
            ? "Took back what your agent did."
            : "Your agent has done nothing to take back.",
        );
      case "add": {
        if (board.onAdd === undefined) return cannot();
        const id = board.onAdd(command.kind, command.text, board.pointer());
        if (id === null) return say("The board is full. Delete some cards first.", "problem");
        return say(command.kind === "task" ? "Added a task." : "Added a note.");
      }
      case "section": {
        if (board.onAddSection === undefined) return cannot();
        const id = board.onAddSection(command.name, board.pointer());
        if (id === null) return say("The board is full. Delete some cards first.", "problem");
        return say(command.name === "" ? "Added a section." : `Added the section ${command.name}.`);
      }
      case "connect": {
        if (board.onConnect === undefined) return cannot();
        const refs = [...board.selection].filter((ref) => !ref.startsWith("line:"));
        const under = pointed();
        const ends =
          refs.length === 1 && under !== null && under !== refs[0] ? [...refs, under] : refs;
        if (ends.length < 2) return say("Select two or more cards to connect.", "asked");
        // One after the other, each drawn from the board the line before left.
        for (let index = 0; index + 1 < ends.length; index += 1) {
          const from = ends[index];
          const to = ends[index + 1];
          if (from !== undefined && to !== undefined) flushSync(() => host().onConnect?.(from, to));
        }
        return say(ends.length === 2 ? "Connected them." : `Connected ${ends.length} cards.`);
      }
      case "group":
        if (board.onGroup === undefined) return cannot();
        if (!aim()) return;
        host().onGroup?.();
        return say("Put them in a section.");
      case "tidy":
        if (board.onTidy === undefined) return cannot();
        if (!aim()) return;
        host().onTidy?.();
        return say("Tidied.");
      case "duplicate":
        if (board.onDuplicate === undefined) return cannot();
        if (!aim()) return;
        host().onDuplicate?.();
        return say("Duplicated.");
      case "delete":
        if (board.onDelete === undefined) return cannot();
        if (!aim()) return;
        host().onDelete?.();
        return say("Deleted. Say undo to bring it back.");
      case "move":
        if (board.onNudge === undefined) return cannot();
        if (!aim()) return;
        return host().onNudge?.(command.dx, command.dy);
      case "present":
        if (board.onPresent?.() !== true) say("There are no slides to present.", "asked");
        return;
      case "slide":
        if (!board.presenting) return say("No slides are being presented.", "asked");
        pressKey(command.direction === 1 ? "ArrowRight" : "ArrowLeft");
        return;
      case "ask-agent":
        return handOff(command.text, typed);
    }
  };

  const ownBox = (): string | null => {
    const board = host();
    return board.ownBox ?? board.onAddOwnBox?.() ?? null;
  };

  /**
   * Words for the person's own agent box. They are gathered into one request, which goes once the
   * person pauses, or at once when typed. A box at work takes nothing more until it ends, so what
   * is said meanwhile is gathered into the one request after it.
   */
  const handOff = (text: string, typed: boolean) => {
    const board = host();
    const boxId = slowBox ?? session?.boxId ?? ownBox();
    if (board.onAsk === undefined || boxId === null) {
      return say("That needs your agent. Bring your agent to this board first.", "problem");
    }
    slowBox = boxId;
    const at = Date.now();
    if (asked !== null) {
      later = { text: joined(later?.text, text), at, typed: typed || later?.typed === true };
      return set({ later: later.text });
    }
    gathered = { text: joined(gathered?.text, text), at };
    set({ gathering: gathered.text, line: null, landed: NO_REFS });
    if (typed) void sendRequest();
  };

  const turnsOf = (boxId: string) =>
    (host().board.agentTurns ?? []).filter((turn) => turn.boxId === boxId);

  const sendRequest = async () => {
    const request = gathered;
    const boxId = slowBox;
    const ask = host().onAsk;
    if (request === null || boxId === null || ask === undefined || asked !== null) return;
    gathered = null;
    stopping = null;
    const work: BoxRequest = {
      boxId,
      text: request.text,
      at: Date.now(),
      turns: new Set(turnsOf(boxId).map((turn) => turn.id)),
      endedAt: host().boxEnd?.(boxId)?.at,
      sentAt: null,
      began: false,
      idle: 0,
      stopped: false,
    };
    asked = work;
    // Their agent's own cursor on the board shows this work.
    quiet(null, true);
    set({
      gathering: null,
      asked: { text: work.text, seconds: 0 },
      line: null,
      canUndo: false,
      landed: NO_REFS,
    });
    const sent = await ask(boxId, work.text).catch(() => false);
    // Stopped before their computer had it: it is stopped there now.
    if (work.stopped && sent) host().onStopBox?.(boxId);
    if (asked !== work) return;
    if (sent) {
      work.sentAt = Date.now();
      return;
    }
    asked = null;
    later = null;
    set({ asked: null, later: null });
    say(
      "Your agent did not take that. Check that Tinkjam Sync is running on your computer, then say it again.",
      "problem",
    );
  };

  /** Watches the request their agent box works on: how long, and when its run ended. */
  const keepStopping = (now: number) => {
    const stop = stopping;
    if (stop === null) return;
    const working = host().boxWorking?.(stop.boxId) === true;
    if (now > stop.until || (stop.seen && !working)) {
      stopping = null;
      return;
    }
    if (!working || now - stop.at < STOP_AGAIN_MS) return;
    stop.seen = true;
    stop.at = now;
    host().onStopBox?.(stop.boxId);
  };

  const watchBox = (now: number) => {
    const work = asked;
    if (work === null || now - watchedAt < BOX_WATCH_MS) return;
    watchedAt = now;
    const seconds = Math.floor((now - work.at) / 1_000);
    if (snapshot.asked?.seconds !== seconds) set({ asked: { text: work.text, seconds } });
    if (work.sentAt === null) return;
    const board = host();
    if (board.boxWorking?.(work.boxId) === true) {
      work.began = true;
      work.idle = 0;
      return;
    }
    const end = board.boxEnd?.(work.boxId) ?? null;
    const ended = end !== null && end.at !== work.endedAt ? end : null;
    work.idle += 1;
    // Seen at work and now not, twice over: one run can end as the next begins.
    if (ended === null && !(work.began && work.idle > 1) && now - work.sentAt < BOX_SILENT_MS) {
      return;
    }
    asked = null;
    const turn = turnsOf(work.boxId).findLast(
      (candidate) => !work.turns.has(candidate.id) && candidate.undone !== true,
    );
    const changed = turn === undefined ? "" : boardAgentTurnLine(turn);
    // Their own edits made while it worked stay out of this Undo: it takes back the agent's work.
    if (turn !== undefined) did(board.undoDepth, turn.id);
    set({
      asked: null,
      canUndo: turn !== undefined,
      landed: turn === undefined ? NO_REFS : turn.cards.map((card) => noteRef(card.id)),
    });
    if (ended?.outcome === "failed") {
      say("Your agent could not finish that. Open your agent box to see why.", "problem");
    } else if (ended?.outcome === "stopped") say("Stopped.");
    else if (changed !== "") say(`${changed}.`);
    else if (ended === null && !work.began) say("Sent. The reply will be in your agent box.");
    else say("Done. The reply is in your agent box.");
    const next = later;
    if (next === null) return;
    later = null;
    gathered = { text: next.text, at: next.at };
    set({ later: null, gathering: next.text });
    if (next.typed) void sendRequest();
  };

  const sayInput = (sessionId: string, clauseId: string, text: string): BoardVoiceSayInput => {
    const board = host();
    const seen = board.seen();
    const rects = new Map(drawn().map(({ ref, rect }) => [ref, rect]));
    const sections = board.board.notes.flatMap((note) => {
      const rect = rects.get(noteRef(note.id));
      return note.section === true && rect !== undefined ? [{ id: note.id, rect }] : [];
    });
    const own = new Set(board.ownBoxes);
    const middle = { x: seen.x + seen.width / 2, y: seen.y + seen.height / 2 };
    const all = board.board.notes.flatMap(
      (note): Array<BoardVoiceCard & { readonly far: number }> => {
        const rect = rects.get(noteRef(note.id));
        if (rect === undefined || note.kind === "comment" || note.id.length > 64) return [];
        const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        const section =
          note.section === true
            ? undefined
            : sections.find((one) => within(one.rect, centre) && one.id.length <= 64)?.id;
        const mine = (note.guestId ?? null) === board.viewer;
        const kind =
          note.section === true
            ? "section"
            : (note.kind ??
              (note.shape !== undefined
                ? "shape"
                : note.textStyle !== undefined
                  ? "text"
                  : "note"));
        const status =
          note.kind !== "task" ? undefined : note.done === true ? "done" : (note.status ?? "todo");
        return [
          {
            id: note.id,
            kind,
            text: (note.kind === "artifact" ? board.labelOf(note) : note.text).slice(
              0,
              BOARD_VOICE_CARD_TEXT_MAX_LENGTH,
            ),
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
            ...(section === undefined ? {} : { section }),
            // An agent box's own words are its agent's; anything else here is whoever wrote the card.
            by: note.kind === "thread" && own.has(note.id) ? "agent" : mine ? "me" : "other",
            ...(note.color === undefined ? {} : { color: note.color }),
            ...(status === undefined ? {} : { status }),
            far: Math.hypot(centre.x - middle.x, centre.y - middle.y),
          },
        ];
      },
    );
    const kept = all
      .toSorted((left, right) => left.far - right.far)
      .slice(0, BOARD_VOICE_BOARD_MAX_CARDS)
      .map(({ far: _far, ...card }) => card);
    const ids = new Set(kept.map((card) => card.id));
    const at = board.pointer();
    const under = at === null ? null : noteIdOf(pointed() ?? "");
    return {
      sessionId,
      clauseId,
      text: text.slice(0, BOARD_VOICE_TEXT_MAX_LENGTH),
      selected: [...board.selection]
        .flatMap((ref) => noteIdOf(ref) ?? [])
        .filter((id) => ids.has(id))
        .slice(0, 60),
      ...(at === null
        ? {}
        : {
            pointer: {
              x: Math.round(at.x),
              y: Math.round(at.y),
              ...(under !== null && ids.has(under) ? { card: under } : {}),
            },
          }),
      view: {
        x: Math.round(seen.x),
        y: Math.round(seen.y),
        w: Math.round(seen.width),
        h: Math.round(seen.height),
      },
      board: kept,
      lines: (board.board.edges ?? [])
        .flatMap((edge) => {
          const from = noteIdOf(edge.from);
          const to = noteIdOf(edge.to);
          return from !== null && to !== null && ids.has(from) && ids.has(to) ? [{ from, to }] : [];
        })
        .slice(0, 300),
    };
  };

  const heardEvent = (clause: NonNullable<typeof running>, event: BoardVoiceEvent) => {
    if (running !== clause || event.clauseId !== clause.id) return;
    const since = Date.now() - clause.lastWordAt;
    const entry = snapshot.timings.find((one) => one.id === clause.id);
    if (entry?.firstEvent === undefined) timed(clause.id, { firstEvent: since });
    const board = host();
    switch (event.type) {
      case "target": {
        if (entry?.firstTarget === undefined) timed(clause.id, { firstTarget: since });
        if (clause.stopped) return;
        if (event.id !== undefined) {
          const rect = drawn().find(({ ref }) => ref === noteRef(event.id ?? ""))?.rect;
          // A section is shown by where its cards start, not by its middle.
          if (rect !== undefined) show(rect);
          return companion.flyToCard(noteRef(event.id));
        }
        if (event.x !== undefined && event.y !== undefined) {
          show({ x: event.x, y: event.y, ...NEW_CARD });
          companion.flyTo({ x: event.x, y: event.y });
        }
        return;
      }
      case "done":
        if (entry?.firstDone === undefined) timed(clause.id, { firstDone: since });
        companion.landed(event.ids.map(noteRef));
        if (event.refused !== undefined && event.refused.length > 0) {
          say(event.refused[0] ?? "The board did not take that.", "problem");
        }
        return;
      case "view": {
        const view = event.view;
        if (view.do === "fit") return board.onFit();
        if (view.do === "zoom") return board.onFrame(view.ids.map(noteRef));
        if (view.do === "select") return board.onSelect(new Set(view.ids.map(noteRef)));
        if (view.do === "present") {
          if (board.onPresent?.(view.id) !== true) say("There are no slides to present.", "asked");
          return;
        }
        if (board.presenting) pressKey(view.do === "next" ? "ArrowRight" : "ArrowLeft");
        return;
      }
      case "edit": {
        const edit = event.edit;
        const refs = edit.ids.map(noteRef);
        if (clause.stopped) return;
        const first = refs[0];
        if (first !== undefined) companion.flyToCard(first);
        if (edit.do === "color") {
          const count = board.onColor?.(edit.ids, edit.color) ?? 0;
          if (count === 0) return say("Only notes have a colour.", "asked");
          clause.edited = true;
          companion.landed(refs);
          return say(count === 1 ? `Made it ${edit.color}.` : `Made ${count} notes ${edit.color}.`);
        }
        if (edit.do === "tasks") {
          if (board.onTasks === undefined) return cannot();
          const count = board.onTasks(edit.ids, edit.mine === true);
          if (count === 0) return say("Only notes can become tasks.", "asked");
          clause.edited = true;
          companion.landed(refs);
          return say(count === 1 ? "Made it a task." : `Made ${count} tasks.`);
        }
        if (board.onDelete === undefined) return cannot();
        flushSync(() => board.onSelect(new Set(refs)));
        host().onDelete?.();
        clause.edited = true;
        return say(
          refs.length === 1
            ? "Deleted it. Undo brings it back."
            : `Deleted ${refs.length} cards. Undo brings them back.`,
        );
      }
      case "say":
        return say(event.text, "said");
      case "ask":
        return say(event.text, "asked");
      case "handoff":
        return handOff(event.prompt, clause.typed);
      case "error":
        if (event.reason === "no_session") {
          if (retried !== clause.text) {
            clause.lost = true;
            return;
          }
          void warm(turn);
        }
        return say(ERRORS[event.reason] ?? event.message, "problem");
      case "end":
        if (clause.lost) return;
        timed(clause.id, { end: since, computer: event.ms });
        // A sentence that changed nothing leaves Undo on the one before it.
        if (event.changed > 0 || clause.edited) {
          did(clause.depth, event.changed > 0 ? event.turnId : undefined);
        }
        if (event.stopped === true) say("Stopped.");
        else if (snapshot.line === null && event.changed > 0) say("Done.");
        return;
    }
  };

  const dispatch = async (clause: VoiceClause) => {
    const link = deps.env().link;
    const active = session;
    if (link === null || active === null) {
      return say(
        "Your computer is not answering. Check that Tinkjam Sync is running on it.",
        "problem",
      );
    }
    const mine = {
      id: randomUUID(),
      text: clause.text,
      depth: host().undoDepth,
      lastWordAt: clause.lastWordAt,
      dispatchedAt: Date.now(),
      typed: clause.reason === "typed",
      stopped: false,
      lost: false,
      edited: false,
    };
    running = mine;
    timing({
      id: mine.id,
      text: clause.text,
      path: "model",
      dispatched: mine.dispatchedAt - clause.lastWordAt,
    });
    set({ running: clause.text, waiting: null, line: null, canUndo: false, landed: NO_REFS });
    // While their agent box works for them, its own cursor shows that work.
    if (asked === null) quiet(active.boxId);
    const ran = await link
      .say(sayInput(active.id, mine.id, clause.text), (event) => heardEvent(mine, event))
      .catch(() => false);
    if (running !== mine) return;
    running = null;
    if (mine.lost && !mine.stopped) {
      // Closed for being idle, or their computer restarted: the same words, to a fresh session.
      retried = clause.text;
      waiting ??= clause;
      set({ running: null, waiting: waiting.text });
      quiet(null);
      return void warm(turn);
    }
    retried = null;
    companion.rest();
    quiet(null);
    if (!ran && !mine.stopped) {
      say("Your computer did not answer. Check that Tinkjam Sync is running on it.", "problem");
    }
    const next = waiting;
    waiting = null;
    set({ running: null, waiting: null, canUndo: last !== null });
    if (next !== null) void dispatch(next);
  };

  /** One clause: the grammar first, then the model, then the person's agent box. */
  const take = (clause: VoiceClause) => {
    const text = clause.text.trim();
    if (text === "") return;
    const command = voiceCommand(text, context());
    if (command !== null) {
      const depth = host().undoDepth;
      const id = randomUUID();
      set({ line: null, landed: NO_REFS });
      run(command, clause.reason === "typed");
      timing({
        id,
        text,
        path: "grammar",
        dispatched: Date.now() - clause.lastWordAt,
        end: Date.now() - clause.lastWordAt,
      });
      if (
        !voiceCommandIsViewOnly(command) &&
        command.type !== "undo" &&
        command.type !== "redo" &&
        command.type !== "undo-agent" &&
        command.type !== "ask-agent"
      ) {
        did(depth);
        set({ canUndo: true });
      } else set({ canUndo: last !== null });
      return;
    }
    // While a request is being gathered or worked on, what is said next belongs to it.
    if ((asked !== null || gathered !== null) && host().onAsk !== undefined) {
      return handOff(text, clause.reason === "typed");
    }
    if (snapshot.model === "fast") {
      if (running === null && session !== null) return void dispatch(clause);
      waiting = voiceWaiting(waiting, clause);
      set({ waiting: waiting.text });
      // Their computer was away at the last try: this sentence tries it again.
      if (session === null) void warm(turn);
      return;
    }
    if (snapshot.model === "starting") {
      waiting = voiceWaiting(waiting, clause);
      return set({ waiting: waiting.text });
    }
    if (snapshot.model === "slow") {
      timing({
        id: randomUUID(),
        text,
        path: "agent box",
        dispatched: Date.now() - clause.lastWordAt,
      });
      return handOff(text, clause.reason === "typed");
    }
    say("I can only do simple things here, like add a note or zoom in.", "problem");
  };

  /** A note being dictated: the words go into it as they come, until the person pauses. */
  const dictate = () => {
    const pending = voicePending(clauses);
    const words = `${pending.settled} ${pending.tentative}`.trim();
    const board = host();
    const saying = voiceDictation(words);
    if (dictating === null) {
      if (saying === null || board.onAdd === undefined || board.onWrite === undefined) return;
      const depth = board.undoDepth;
      const id = board.onAdd(saying.kind, saying.text, board.pointer());
      if (id === null) return;
      dictating = { id, text: saying.text, depth };
      set({
        line: { text: saying.kind === "task" ? "Writing a task." : "Writing a note.", tone: "did" },
      });
      return;
    }
    if (saying === null) {
      // It turned out to ask for more than its own words: the note goes, and the model takes it.
      const note = dictating;
      dictating = null;
      board.onSettle?.(note.id);
      unwind(note.depth);
      return;
    }
    if (saying.text !== dictating.text) {
      dictating.text = saying.text;
      board.onWrite?.(dictating.id, saying.text);
    }
  };

  const unwind = (depth: number) => {
    for (let step = 0; step < 6 && host().undoDepth > depth; step += 1) {
      const before = host().undoDepth;
      flushSync(() => host().onUndo?.());
      if (host().undoDepth >= before) break;
    }
  };

  const untouchedSince = (taken: NonNullable<typeof last>) =>
    taken.after === null || host().undoDepth === taken.after;
  /** Takes back one sentence: its own edits, unless the person made more since, and its agent turn. */
  const takeBack = (taken: NonNullable<typeof last>) => {
    const untouched = untouchedSince(taken);
    const own = untouched && host().undoDepth > taken.depth;
    if (own) unwind(taken.depth);
    const agent = taken.turnId !== undefined && host().onUndoAgent?.(taken.turnId) === true;
    return { untouched, done: own || agent };
  };

  const emitted = (clause: VoiceClause) => {
    if (dictating !== null) {
      const note = dictating;
      dictating = null;
      host().onSettle?.(note.id);
      timing({ id: randomUUID(), text: clause.text, path: "grammar", dispatched: 0, end: 0 });
      did(note.depth);
      set({ canUndo: true, line: { text: "Added it.", tone: "did" } });
      return;
    }
    take(clause);
  };

  const showHeard = () => {
    const heard = voicePending(clauses);
    if (heard.settled !== snapshot.heard.settled || heard.tentative !== snapshot.heard.tentative) {
      set({ heard });
    }
  };

  const tick = () => {
    const now = Date.now();
    if (last !== null && last.after === null && now - last.at >= DRAWN_MS) {
      last.after = host().undoDepth;
    }
    const result = voiceTick(clauses, now, (text) => {
      if (dictating !== null) return false;
      const command = voiceCommand(text, context());
      return command !== null && voiceCommandIsViewOnly(command);
    });
    clauses = result.state;
    if (result.clause !== null) {
      emitted(result.clause);
      showHeard();
      speech?.rest();
    }
    if (
      gathered !== null &&
      asked === null &&
      running === null &&
      waiting === null &&
      voiceRequestPaused(clauses, gathered.at, now)
    ) {
      void sendRequest();
    }
    keepStopping(now);
    watchBox(now);
  };

  const handlers = (mine: number) => ({
    onHeard: (heard: VoiceHeard, fresh: boolean) => {
      if (mine !== turn) return;
      if (fresh) {
        clauses = { ...NO_VOICE_CLAUSES, loudAt: clauses.loudAt, step: clauses.step };
        showHeard();
        return;
      }
      const ahead = `${heard.settled} ${heard.tentative}`
        .split(/\s+/)
        .filter(Boolean)
        .slice(clauses.taken)
        .join(" ");
      const hold = dictating !== null || voiceDictation(ahead) !== null;
      const result = voiceHeard(clauses, heard, Date.now(), hold);
      clauses = result.state;
      for (const clause of result.clauses) emitted(clause);
      dictate();
      showHeard();
    },
    onVoice: (loud: boolean) => {
      if (mine !== turn) return;
      if (loud) clauses = voiceLoud(clauses, Date.now());
      if (loud !== snapshot.speaking) set({ speaking: loud });
    },
    onLevels: (levels: ReadonlyArray<number>) => {
      if (mine !== turn) return;
      for (const listener of levelListeners) listener(levels);
    },
    onEnded: (problem: string) => {
      if (mine !== turn) return;
      speech = null;
      set({ listening: "off", problem, speaking: false, offerBrowserSpeech: offerBrowser() });
    },
  });

  const offerBrowser = () => browserSpeechOffered() && !snapshot.browserSpeech;

  /** Warms the small model for this person's own agent box, or finds the slower way. */
  const warm = async (mine: number) => {
    const env = deps.env();
    const board = host();
    session = null;
    if (!env.computer) {
      return set({
        model: "none",
        modelNote: NO_COMPUTER_NOTE,
      });
    }
    const boxId = ownBox();
    if (boxId === null) {
      return set({
        model: "none",
        modelNote:
          "Your agent is not on this board, so only simple commands work. Bring your agent to say more.",
      });
    }
    const slow = (note: string) => {
      slowBox = boxId;
      set(
        board.onAsk === undefined
          ? {
              model: "none",
              modelNote: "Only simple commands work here, like add a note or zoom in.",
            }
          : { model: "slow", modelNote: note },
      );
      const next = waiting;
      waiting = null;
      set({ waiting: null });
      if (next !== null) take(next);
    };
    if (env.link === null) {
      return slow(
        "Anything past simple commands goes to your agent as one request when you pause.",
      );
    }
    set({ model: "starting", modelNote: null });
    const started = await env.link.start(boxId).catch(() => null);
    if (mine !== turn) {
      // Switched on again since: their computer gives that go this same session, so it stays.
      if (started !== null && started !== "unsupported" && !snapshot.on) {
        if (started.sessionId !== undefined) void env.link.end(started.sessionId).catch(() => {});
      }
      return;
    }
    if (started === "unsupported") {
      return slow(
        "Your computer runs an older Tinkjam Sync, so anything past simple commands goes to your agent as one request when you pause.",
      );
    }
    if (started === null) {
      // Away, not old: nothing goes to the agent box, and the next sentence tries again.
      waiting = null;
      set({ model: "fast", modelNote: null, waiting: null });
      return say(
        "Your computer is not answering. Check that Tinkjam Sync is running on it, then say that again.",
        "problem",
      );
    }
    if (started.status === "ready" && started.sessionId !== undefined) {
      session = { id: started.sessionId, boxId };
      set({ model: "fast", modelNote: null });
      const next = waiting;
      waiting = null;
      if (next !== null) void dispatch(next);
      return;
    }
    if (started.status === "not_here") {
      return set({
        model: "none",
        modelNote:
          "Your computer is not on this board, so only simple commands work. Press Bring my agent.",
      });
    }
    slow(
      started.reason === "signed_out"
        ? "Your agent is signed out on your computer, so only simple commands are quick. The rest goes to your agent as one request when you pause."
        : "Your agent has no fast model here, so anything past simple commands goes to your agent as one request when you pause.",
    );
  };

  const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1_000_000));

  /** Starts listening, or says plainly what is missing. Typing works either way. */
  const listen = async (mine: number) => {
    const env = deps.env();
    if (speech !== null || mine !== turn) return;
    if (snapshot.browserSpeech) return startBrowserSpeech(mine);
    if (env.speech === null) {
      const missing = env.speechMissing;
      return set({
        listening: "off",
        needsConsent: missing === "consent",
        offerBrowserSpeech: missing !== "consent" && offerBrowser(),
        problem:
          missing === "consent"
            ? null
            : missing === "unsupported"
              ? "Your computer cannot turn speech into text. You can type here instead."
              : "No computer of yours is connected, so the board cannot listen. You can type simple commands here, like add a note or zoom in.",
      });
    }
    if (
      typeof navigator === "undefined" ||
      navigator.mediaDevices?.getUserMedia === undefined ||
      typeof AudioWorkletNode === "undefined"
    ) {
      return set({
        listening: "off",
        problem: "This browser cannot use a microphone here. You can type instead.",
      });
    }
    set({ listening: "starting", problem: null, needsConsent: false, offerBrowserSpeech: false });
    const { prepared } = env.speech;
    try {
      const status = await runEnvironmentSpeech(getEnvironmentSpeechStatus(prepared));
      if (mine !== turn) return;
      if (!status.supported) {
        return set({
          listening: "off",
          problem: "Your computer cannot turn speech into text. You can type here instead.",
          offerBrowserSpeech: offerBrowser(),
        });
      }
      if (status.state === "missing-model") {
        const catalog = await runEnvironmentSpeech(getEnvironmentSpeechModels(prepared));
        if (mine !== turn) return;
        const choice = chooseSetupSpeechModel(catalog.models, {
          selectedModelId: status.modelId,
          intent: env.speech.language,
          preferred: preferredSpeechLanguages(),
        });
        return set({
          listening: "off",
          offerBrowserSpeech: offerBrowser(),
          download:
            choice === null || choice === undefined
              ? null
              : {
                  name: choice.model.name,
                  megabytes: megabytes(choice.model.size),
                  percent: null,
                  failed: false,
                },
          problem:
            choice === null || choice === undefined
              ? "Your computer has no speech model for your language. You can type here instead."
              : null,
        });
      }
      speech = await openBoardSpeech({
        prepared,
        hasConsent: bindAudioGrant(env.speech.grantId),
        options: env.speech.options,
        microphoneId: env.speech.microphoneId,
        handlers: handlers(mine),
      });
      if (mine !== turn) {
        speech.close();
        speech = null;
        return;
      }
      set({ listening: "on", problem: null, download: null });
    } catch (error) {
      if (mine !== turn) return;
      set({
        listening: "off",
        offerBrowserSpeech: offerBrowser(),
        problem:
          error instanceof DOMException
            ? microphoneProblem(error)
            : "Your computer did not answer. Check that Tinkjam Sync is running on it. You can type here instead.",
      });
    }
  };

  const startBrowserSpeech = (mine: number) => {
    const opened = openBrowserSpeech(handlers(mine));
    if (opened === null) {
      return set({ listening: "off", problem: "This browser cannot turn speech into text." });
    }
    speech = opened;
    set({
      listening: "on",
      problem: null,
      needsConsent: false,
      offerBrowserSpeech: false,
      download: null,
    });
  };

  const download = async () => {
    const env = deps.env();
    const mine = turn;
    const wanted = snapshot.download;
    if (env.speech === null || wanted === null || wanted.percent !== null) return;
    const { prepared } = env.speech;
    set({ download: { ...wanted, percent: 0, failed: false } });
    let modelId: string | null = null;
    const poll = setInterval(() => {
      void runEnvironmentSpeech(getEnvironmentSpeechModels(prepared))
        .then(({ models }) => {
          const model = models.find((one) => one.name === wanted.name);
          if (mine !== turn || model === undefined || snapshot.download === null) return;
          const percent = Math.min(
            99,
            Math.round(((model.downloaded ?? 0) / Math.max(1, model.size)) * 100),
          );
          if (snapshot.download.percent !== null && percent > snapshot.download.percent) {
            set({ download: { ...snapshot.download, percent } });
          }
        })
        .catch(() => {});
    }, 1_000);
    try {
      const catalog = await runEnvironmentSpeech(getEnvironmentSpeechModels(prepared));
      modelId = catalog.models.find((one) => one.name === wanted.name)?.id ?? null;
      if (modelId === null) throw new Error("model");
      const { models } = await runEnvironmentSpeech(
        downloadEnvironmentSpeechModel(prepared, modelId),
      );
      if (!models.some((one) => one.id === modelId && one.state === "installed"))
        throw new Error("model");
      const status = await runEnvironmentSpeech(getEnvironmentSpeechStatus(prepared));
      if (status.supported && status.modelId !== modelId) {
        await runEnvironmentSpeech(selectEnvironmentSpeechModel(prepared, modelId));
      }
      clearInterval(poll);
      if (mine !== turn) return;
      set({ download: null });
      void listen(mine);
    } catch {
      clearInterval(poll);
      if (mine === turn) set({ download: { ...wanted, percent: null, failed: true } });
    }
  };

  const stop = () => {
    const env = deps.env();
    waiting = null;
    clauses = { ...clauses, taken: clauses.words.length };
    if (dictating !== null) {
      host().onSettle?.(dictating.id);
      did(dictating.depth);
      dictating = null;
    }
    if (running !== null && session !== null) {
      running.stopped = true;
      void env.link?.stop(session.id).catch(() => {});
      giveUpOn(running);
    }
    const stopped = running !== null || asked !== null;
    const dropped = gathered !== null || later !== null;
    gathered = null;
    later = null;
    // Their agent box is stopped only while it works on something they said here.
    if (asked !== null) {
      asked.stopped = true;
      // Not with their computer yet: it is stopped once it is, so no other run in the box is.
      if (asked.sentAt !== null) host().onStopBox?.(asked.boxId);
      const now = Date.now();
      stopping = { boxId: asked.boxId, until: now + STOP_WINDOW_MS, at: now, seen: false };
      asked = null;
    }
    companion.rest();
    set({
      waiting: null,
      gathering: null,
      asked: null,
      later: null,
      landed: NO_REFS,
      heard: { settled: "", tentative: "" },
      line: { text: dropped && !stopped ? "Not sent." : "Stopped.", tone: "did" },
      canUndo: last !== null,
    });
  };

  /**
   * Lets go of a stopped sentence their computer does not end: the strip stops saying it works on
   * it, and the session goes, so the next sentence starts a fresh one.
   */
  const giveUpOn = (clause: NonNullable<typeof running>) => {
    if (givingUp !== null) clearTimeout(givingUp);
    givingUp = setTimeout(() => {
      givingUp = null;
      if (running !== clause) return;
      const stuck = session;
      running = null;
      session = null;
      if (stuck !== null)
        void deps
          .env()
          .link?.end(stuck.id)
          .catch(() => {});
      quiet(null);
      set({
        running: null,
        canUndo: last !== null,
        line: {
          text: "Stopped here, but your computer did not answer. Check that Tinkjam Sync is running on it.",
          tone: "problem",
        },
      });
      // What they said since Stop was waiting on that sentence: it goes to a fresh session.
      const next = waiting;
      waiting = null;
      if (next !== null) take(next);
    }, STOP_GIVE_UP_MS);
  };

  const off = () => {
    if (!snapshot.on) return;
    turn += 1;
    const env = deps.env();
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
    if (givingUp !== null) clearTimeout(givingUp);
    givingUp = null;
    speech?.close();
    speech = null;
    if (dictating !== null) host().onSettle?.(dictating.id);
    dictating = null;
    if (running !== null && session !== null) void env.link?.stop(session.id).catch(() => {});
    if (session !== null) void env.link?.end(session.id).catch(() => {});
    running = null;
    waiting = null;
    session = null;
    slowBox = null;
    gathered = null;
    asked = null;
    later = null;
    last = null;
    clauses = NO_VOICE_CLAUSES;
    companion.hide();
    quiet(null, true);
    snapshot = { ...OFF, timings: snapshot.timings, browserSpeech: snapshot.browserSpeech };
    for (const listener of listeners) listener();
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => snapshot,
    onLevels: (listener) => {
      levelListeners.add(listener);
      return () => levelListeners.delete(listener);
    },
    companion,
    toggle: () => {
      if (snapshot.on) return off();
      turn += 1;
      const mine = turn;
      set({
        ...OFF,
        on: true,
        timings: snapshot.timings,
        browserSpeech: snapshot.browserSpeech,
        model: "starting",
      });
      ticker = setInterval(tick, TICK_MS);
      void warm(mine);
      void listen(mine);
    },
    off,
    type: (text) => {
      if (!snapshot.on || text.trim() === "") return;
      take({ text: text.trim(), reason: "typed", lastWordAt: Date.now() });
    },
    stop,
    undo: () => {
      const taken = last;
      if (taken === null) return;
      last = null;
      // Their own edits since are not this sentence's: those stay, and the board's Undo has them.
      const { untouched, done } = takeBack(taken);
      set({
        canUndo: false,
        landed: NO_REFS,
        line: done
          ? { text: "Undone.", tone: "did" }
          : untouched
            ? { text: "Could not take that back yet. Try Undo on the board.", tone: "problem" }
            : {
                text: "You changed the board after that. Use the board's own Undo.",
                tone: "asked",
              },
      });
    },
    show: () => {
      if (snapshot.landed.length > 0) host().onFrame(snapshot.landed);
    },
    listen: () => {
      if (snapshot.on && speech === null) void listen(turn);
    },
    download: () => void download(),
    chooseBrowserSpeech: () => {
      if (!snapshot.on || speech !== null) return;
      set({ browserSpeech: true });
      startBrowserSpeech(turn);
    },
    busy: () =>
      running !== null ||
      waiting !== null ||
      dictating !== null ||
      gathered !== null ||
      asked !== null ||
      later !== null,
    dispose: () => {
      off();
      companion.hide();
    },
  };
}
