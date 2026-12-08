import {
  type RoomAgentActivity,
  type RoomBoardDrag,
  type RoomBoxProgress,
  RuntimeMode,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { type CSSProperties, createContext, use, useSyncExternalStore } from "react";

const TICK_MS = 1_000;
const NO_RUNNING: ReadonlyArray<RoomAgentActivity> = [];
/** How often the minimap's pointer dots may move: they are a few pixels, so this is plenty. */
const POINTER_STEP_MS = 200;
const NO_POINTERS: ReadonlyArray<BoardPointer> = [];

/** Someone else's pointer, in board pixels and their colour. */
export interface BoardPointer {
  readonly key: string;
  readonly color: string;
  readonly x: number;
  readonly y: number;
}

/** How long a card someone let go is held where it landed while the stored board catches up. */
export const BOARD_DRAG_LANDING_MS = 3_000;

/** A card or note someone else drags or writes in, where it is and what it says now. */
export interface BoardLiveDrag {
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly w?: number | undefined;
  readonly h?: number | undefined;
  readonly text?: string | undefined;
  readonly color: string;
  /** Who drags or writes in it. */
  readonly name?: string;
  /** Everyone writing in it now, first to last. */
  readonly typing?: ReadonlyArray<{ readonly name: string; readonly color: string }>;
  /** Let go: held where it landed until `until`, or until the stored board has it there. */
  readonly landed: boolean;
  readonly until?: number;
  /** This person's own drag, which needs no outline or smoothing. */
  readonly own?: true;
}

/** Where this person drags or sizes a card now, in board pixels, by board ref. */
export interface BoardOwnRect {
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly w?: number | undefined;
  readonly h?: number | undefined;
}

/** Someone on the board and what they drag now, if anything. */
export interface BoardDragger {
  readonly color: string;
  readonly name?: string;
  readonly drag: RoomBoardDrag | undefined;
}

/** Whether a drag item is someone typing in a note: its text, or nothing when that is too long. */
const boardDragItemTyping = (item: RoomBoardDrag["items"][number]) =>
  item.text !== undefined ||
  (item.x === undefined && item.y === undefined && item.w === undefined && item.h === undefined);

/**
 * The cards others drag now, by board ref, from everyone's latest pointers. A drag that ends
 * without landing goes at once; one that landed is held there until its time is up. An entry that
 * did not change keeps its identity, so only the cards that moved render again.
 */
export function mergeBoardDrags(
  previous: ReadonlyMap<string, BoardLiveDrag>,
  draggers: ReadonlyArray<BoardDragger>,
  now: number,
): Map<string, BoardLiveDrag> {
  const next = new Map<string, BoardLiveDrag>();
  const entryOf = (
    { color, name }: BoardDragger,
    { ref: _ref, ...fields }: RoomBoardDrag["items"][number],
    landed: boolean,
  ): BoardLiveDrag => ({ ...fields, color, ...(name === undefined ? {} : { name }), landed });
  const typing = new Map<string, Array<{ readonly name: string; readonly color: string }>>();
  for (const dragger of draggers) {
    const { drag, name, color } = dragger;
    if (drag === undefined || drag.done === true) continue;
    for (const item of drag.items) {
      if (!next.has(item.ref)) next.set(item.ref, entryOf(dragger, item, false));
      if (name !== undefined && boardDragItemTyping(item)) {
        typing.set(item.ref, [...(typing.get(item.ref) ?? []), { name, color }]);
      }
    }
  }
  for (const [ref, names] of typing) {
    const entry = next.get(ref);
    if (entry !== undefined) next.set(ref, { ...entry, typing: names });
  }
  for (const dragger of draggers) {
    const { drag } = dragger;
    if (drag?.done !== true) continue;
    for (const item of drag.items) {
      if (next.has(item.ref)) continue;
      const entry = entryOf(dragger, item, true);
      const before = previous.get(item.ref);
      const until =
        before?.landed === true && sameJson({ ...before, until: undefined }, entry)
          ? (before.until ?? now)
          : now + BOARD_DRAG_LANDING_MS;
      if (until > now) next.set(item.ref, { ...entry, until });
    }
  }
  for (const [ref, entry] of previous) {
    if (!next.has(ref) && entry.landed && (entry.until ?? now) > now) next.set(ref, entry);
  }
  for (const [ref, entry] of next) {
    const before = previous.get(ref);
    if (before !== undefined && sameJson(before, entry)) next.set(ref, before);
  }
  return next;
}

interface StoredRect {
  readonly x: number;
  readonly y: number;
  readonly w?: number | undefined;
  readonly h?: number | undefined;
}

/**
 * Where a card shows while someone else drags it, or null to show it as stored: once nobody drags
 * it, or once it landed where the stored board now has it.
 */
export function boardLiveRect(
  stored: StoredRect,
  live: BoardLiveDrag | undefined,
): (StoredRect & { readonly color: string; readonly own?: true }) | null {
  if (live === undefined) return null;
  const rect = {
    x: live.x ?? stored.x,
    y: live.y ?? stored.y,
    w: live.w ?? stored.w,
    h: live.h ?? stored.h,
  };
  const arrived =
    rect.x === stored.x && rect.y === stored.y && rect.w === stored.w && rect.h === stored.h;
  if (live.landed && arrived) return null;
  return live.own === true
    ? { ...rect, color: live.color, own: true }
    : { ...rect, color: live.color };
}

/**
 * What a note says while someone else writes in it, or null to show it as stored: once nobody
 * does, or once what they finished is what the stored board says.
 */
export function boardLiveText(stored: string, live: BoardLiveDrag | undefined): string | null {
  if (live?.text === undefined) return null;
  return live.landed && live.text === stored ? null : live.text;
}

/**
 * How a card someone else drags is drawn: moved from where it is stored by a short transform
 * that smooths the steps between their posts, and outlined in their colour.
 */
export const boardLiveStyle = (
  stored: { readonly x: number; readonly y: number },
  live: ReturnType<typeof boardLiveRect>,
  scale?: number,
): CSSProperties | undefined =>
  // This person's own drag moves the card itself; see `RoomLiveStore.setOwnDrags`.
  live === null || live.own === true
    ? undefined
    : {
        transform: `translate(${live.x - stored.x}px, ${live.y - stored.y}px)${scale === undefined || scale === 1 ? "" : ` scale(${scale})`}`,
        transition: "transform 100ms linear",
        outline: `2px solid ${live.color}`,
        outlineOffset: 2,
      };

/**
 * What runs on a board now: the guests' own machines (`running`) and each thread box's run
 * (`boxes`, undefined from an older server). Kept outside React so a progress tick or a streaming
 * draft renders only the cards it changes, and one clock ticks for the whole board while anything
 * is in flight.
 */
export interface RoomLiveStore {
  readonly setRunning: (running: ReadonlyArray<RoomAgentActivity>) => void;
  readonly setBoxes: (boxes: ReadonlyArray<RoomBoxProgress> | undefined) => void;
  /**
   * This person's own boxes whose agent waits on them now, as their computer's thread list says.
   * That computer posts a run's phase at most every two seconds and drops the change to waiting
   * when it falls inside that gap, so the run it reports would stay "Thinking".
   */
  readonly setOwnWaiting: (waiting: ReadonlyArray<BoardOwnWaiting>) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly subscribeClock: (listener: () => void) => () => void;
  readonly running: () => ReadonlyArray<RoomAgentActivity>;
  readonly hasProgress: () => boolean;
  /** A box's run in flight, or, when none has started, the first queued behind it. */
  readonly box: (boxId: string) => RoomBoxProgress | undefined;
  /** What a box's run has done so far, as this page saw it, oldest first; its last is what it does now. */
  readonly steps: (boxId: string) => ReadonlyArray<BoxStep>;
  /** What a box's agent may do without asking, as its last run here reported. */
  readonly access: (boxId: string) => RoomBoxProgress["access"];
  /** The prompts queued behind the run a box shows, oldest first. */
  readonly queued: (boxId: string) => ReadonlyArray<RoomBoxProgress>;
  readonly artifact: (artifactId: string) => RoomBoxProgress | undefined;
  readonly comment: (commentId: string) => RoomBoxProgress | undefined;
  readonly now: () => number;
  /** Everyone else's latest pointers' drags, as they arrive. */
  readonly setDraggers: (draggers: ReadonlyArray<BoardDragger>) => void;
  readonly subscribeDrags: (listener: () => void) => () => void;
  readonly drag: (ref: string) => BoardLiveDrag | undefined;
  /**
   * What this person drags or sizes now. A card moved this way is moved on the page by whoever
   * drags it, so it never renders for that; only a size it changes, and the lines on it, do.
   */
  readonly setOwnDrags: (rects: ReadonlyMap<string, BoardOwnRect>) => void;
  /** Where a line's end is now: as this person drags its card, else as someone else does. */
  readonly lineEnd: (ref: string) => BoardLiveDrag | undefined;
  /** Everyone else's pointers; listeners hear of them at most every `POINTER_STEP_MS`. */
  readonly setPointers: (pointers: ReadonlyArray<BoardPointer>) => void;
  readonly subscribePointers: (listener: () => void) => () => void;
  readonly pointers: () => ReadonlyArray<BoardPointer>;
}

const NO_QUEUED: ReadonlyArray<RoomBoxProgress> = [];

/** One of this person's own boxes whose agent waits on them, and since when. */
export interface BoardOwnWaiting {
  readonly boxId: string;
  readonly since: string;
}

/**
 * The runs as the board shows them: a run in flight whose agent waits on this person says so, and
 * a waiting agent whose run was never reported gets one, so its box does not look at rest.
 */
function boardRunsShown(
  reported: ReadonlyArray<RoomBoxProgress>,
  ownWaiting: ReadonlyArray<BoardOwnWaiting>,
): ReadonlyArray<RoomBoxProgress> {
  if (ownWaiting.length === 0) return reported;
  const inFlight = new Set<string>();
  const shown = reported.map((run) => {
    if (run.phase === "queued" || !ownWaiting.some((own) => own.boxId === run.boxId)) return run;
    inFlight.add(run.boxId);
    return run.phase === "approval" ? run : { ...run, phase: "approval" as const };
  });
  return [
    ...shown,
    ...ownWaiting
      .filter((own) => !inFlight.has(own.boxId))
      .map((own): RoomBoxProgress => ({
        boxId: own.boxId,
        phase: "approval",
        startedAt: own.since,
      })),
  ];
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** One thing a box's run did, as this page saw it: its phase, a tool's few words, and when it began. */
export interface BoxStep {
  readonly phase: Exclude<RoomBoxProgress["phase"], "queued">;
  readonly detail: string | undefined;
  readonly at: number;
}

/** The steps of a run a box keeps to show: what it does now and the three before. */
const BOX_STEPS_KEPT = 4;
const NO_STEPS: ReadonlyArray<BoxStep> = [];

/**
 * Where a board's live store keeps what a reload would otherwise forget: what each box's agent
 * may do, as its last run said, and the steps of the run it is on. Only what this page was
 * already told, kept in this tab.
 */
export interface BoardLiveKept {
  readonly read: () => string | null;
  readonly write: (value: string) => void;
}

const KeptLive = Schema.Struct({
  access: Schema.Array(Schema.Tuple([Schema.String, RuntimeMode])),
  steps: Schema.Array(
    Schema.Tuple([
      Schema.String,
      Schema.Struct({
        run: Schema.String,
        steps: Schema.Array(
          Schema.Struct({
            phase: Schema.Literals(["thinking", "tool", "writing", "approval"]),
            detail: Schema.optional(Schema.String),
            at: Schema.Number,
          }),
        ),
      }),
    ]),
  ),
});
const decodeKeptLive = Schema.decodeUnknownOption(KeptLive);

/** This tab's storage for one board's live store, by the board's id. */
export function boardLiveKept(boardId: string): BoardLiveKept {
  const key = `t3code:board-live:${boardId}`;
  return {
    read: () => {
      try {
        return sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        sessionStorage.setItem(key, value);
      } catch {
        // A full or blocked store only means a reload starts empty, as before.
      }
    },
  };
}

export function createRoomLiveStore(kept?: BoardLiveKept): RoomLiveStore {
  const listeners = new Set<() => void>();
  const clockListeners = new Set<() => void>();
  let running = NO_RUNNING;
  let boxes: ReadonlyArray<RoomBoxProgress> | undefined;
  let ownWaiting: ReadonlyArray<BoardOwnWaiting> = [];
  let byBox = new Map<string, RoomBoxProgress>();
  let queuedByBox = new Map<string, ReadonlyArray<RoomBoxProgress>>();
  let byArtifact = new Map<string, RoomBoxProgress>();
  let byComment = new Map<string, RoomBoxProgress>();
  // Each box's run as it went, kept past its end until the box runs again.
  const stepsByBox = new Map<string, { run: string; steps: ReadonlyArray<BoxStep> }>();
  const accessByBox = new Map<string, RoomBoxProgress["access"]>();
  if (kept !== undefined) {
    let stored: unknown = null;
    try {
      stored = JSON.parse(kept.read() ?? "null");
    } catch {
      // Not ours, or cut short: start empty.
    }
    const was = decodeKeptLive(stored);
    if (was._tag === "Some") {
      for (const [boxId, access] of was.value.access) accessByBox.set(boxId, access);
      for (const [boxId, log] of was.value.steps) {
        stepsByBox.set(boxId, {
          run: log.run,
          steps: log.steps.map((step) => ({ ...step, detail: step.detail })),
        });
      }
    }
  }
  let now = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;
  const dragListeners = new Set<() => void>();
  let draggers: ReadonlyArray<BoardDragger> = [];
  let drags: ReadonlyMap<string, BoardLiveDrag> = new Map();
  let landingTimer: ReturnType<typeof setTimeout> | null = null;
  let own: ReadonlyMap<string, BoardLiveDrag> = new Map();
  let ownSizes: ReadonlyMap<string, BoardLiveDrag> = new Map();
  const pointerListeners = new Set<() => void>();
  let pointers = NO_POINTERS;
  let pendingPointers: ReadonlyArray<BoardPointer> | null = null;
  let pointerTimer: ReturnType<typeof setTimeout> | null = null;
  const flushPointers = () => {
    pointerTimer = null;
    if (pendingPointers === null) return;
    const next = pendingPointers;
    pendingPointers = null;
    if (sameJson(next, pointers)) return;
    pointers = next.length === 0 ? NO_POINTERS : next;
    for (const listener of pointerListeners) listener();
    pointerTimer = setTimeout(flushPointers, POINTER_STEP_MS);
  };
  const mergeDrags = () => {
    const at = Date.now();
    const next = mergeBoardDrags(drags, draggers, at);
    const changed = next.size !== drags.size || [...next].some(([ref, e]) => drags.get(ref) !== e);
    drags = next;
    if (landingTimer !== null) clearTimeout(landingTimer);
    landingTimer = null;
    const landings = [...next.values()].flatMap((entry) =>
      entry.until === undefined ? [] : [entry.until],
    );
    if (landings.length > 0) landingTimer = setTimeout(mergeDrags, Math.min(...landings) - at);
    if (changed) for (const listener of dragListeners) listener();
  };
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const runClock = (on: boolean) => {
    if (on && timer === null) {
      now = Date.now();
      timer = setInterval(() => {
        now = Date.now();
        for (const listener of clockListeners) listener();
      }, TICK_MS);
    } else if (!on && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
  const showBoxes = (next: ReadonlyArray<RoomBoxProgress> | undefined) => {
    // An entry that did not change keeps its identity, so only its own card renders again.
    const nextByBox = new Map<string, RoomBoxProgress>();
    const nextQueued = new Map<string, Array<RoomBoxProgress>>();
    for (const entry of boardRunsShown(next ?? [], ownWaiting)) {
      const held = nextByBox.get(entry.boxId);
      // A prompt sent while the box's agent works waits behind it; the run in flight shows.
      if (held !== undefined && (entry.phase === "queued" || held.phase !== "queued")) {
        nextQueued.set(entry.boxId, [...(nextQueued.get(entry.boxId) ?? []), entry]);
        continue;
      }
      if (held !== undefined)
        nextQueued.set(entry.boxId, [held, ...(nextQueued.get(entry.boxId) ?? [])]);
      const previous = byBox.get(entry.boxId);
      nextByBox.set(
        entry.boxId,
        previous !== undefined && sameJson(previous, entry) ? previous : entry,
      );
    }
    const nextQueuedByBox = new Map<string, ReadonlyArray<RoomBoxProgress>>();
    for (const [boxId, entries] of nextQueued) {
      const previous = queuedByBox.get(boxId);
      nextQueuedByBox.set(
        boxId,
        previous !== undefined && sameJson(previous, entries) ? previous : entries,
      );
    }
    const nextByArtifact = new Map<string, RoomBoxProgress>();
    for (const entry of nextByBox.values()) {
      if (entry.artifactId === undefined) continue;
      const held = nextByArtifact.get(entry.artifactId);
      // Several boxes may rewrite one artifact; the one whose draft has come shows.
      if (held === undefined || ((held.draft ?? "") === "" && (entry.draft ?? "") !== "")) {
        nextByArtifact.set(entry.artifactId, entry);
      }
    }
    const nextByComment = new Map<string, RoomBoxProgress>();
    for (const entry of nextByBox.values()) {
      if (entry.commentId !== undefined && !nextByComment.has(entry.commentId)) {
        nextByComment.set(entry.commentId, entry);
      }
    }
    const changed =
      (boxes === undefined) !== (next === undefined) ||
      nextByBox.size !== byBox.size ||
      [...nextByBox].some(([id, entry]) => byBox.get(id) !== entry) ||
      nextQueuedByBox.size !== queuedByBox.size ||
      [...nextQueuedByBox].some(([id, entries]) => queuedByBox.get(id) !== entries);
    let learned = false;
    for (const entry of nextByBox.values()) {
      if (entry.access !== undefined && accessByBox.get(entry.boxId) !== entry.access) {
        accessByBox.set(entry.boxId, entry.access);
        learned = true;
      }
      if (entry.phase === "queued") continue;
      const log = stepsByBox.get(entry.boxId);
      const steps = log?.run === entry.startedAt ? log.steps : NO_STEPS;
      const last = steps.at(-1);
      if (last?.phase === entry.phase && last.detail === entry.detail) continue;
      stepsByBox.set(entry.boxId, {
        run: entry.startedAt,
        steps: [...steps, { phase: entry.phase, detail: entry.detail, at: Date.now() }].slice(
          -BOX_STEPS_KEPT,
        ),
      });
      learned = true;
    }
    // Written only when a box said something new, never on a tick.
    if (learned && kept !== undefined) {
      kept.write(JSON.stringify({ access: [...accessByBox], steps: [...stepsByBox] }));
    }
    boxes = next;
    byBox = nextByBox;
    queuedByBox = nextQueuedByBox;
    byArtifact = nextByArtifact;
    byComment = nextByComment;
    runClock(nextByBox.size > 0);
    if (changed) notify();
  };
  return {
    setRunning: (next) => {
      if (sameJson(next, running)) return;
      running = next.length === 0 ? NO_RUNNING : next;
      notify();
    },
    setBoxes: showBoxes,
    setOwnWaiting: (next) => {
      if (sameJson(next, ownWaiting)) return;
      ownWaiting = next;
      showBoxes(boxes);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeClock: (listener) => {
      clockListeners.add(listener);
      return () => clockListeners.delete(listener);
    },
    running: () => running,
    hasProgress: () => boxes !== undefined,
    box: (boxId) => byBox.get(boxId),
    steps: (boxId) => stepsByBox.get(boxId)?.steps ?? NO_STEPS,
    access: (boxId) => accessByBox.get(boxId),
    queued: (boxId) => queuedByBox.get(boxId) ?? NO_QUEUED,
    artifact: (artifactId) => byArtifact.get(artifactId),
    comment: (commentId) => byComment.get(commentId),
    now: () => now,
    setDraggers: (next) => {
      draggers = next;
      mergeDrags();
    },
    subscribeDrags: (listener) => {
      dragListeners.add(listener);
      return () => dragListeners.delete(listener);
    },
    drag: (ref) => ownSizes.get(ref) ?? drags.get(ref),
    setOwnDrags: (rects) => {
      if (rects.size === 0 && own.size === 0) return;
      const entry = (rect: BoardOwnRect): BoardLiveDrag => ({
        ...rect,
        color: "",
        landed: false,
        own: true,
      });
      own = new Map([...rects].map(([ref, rect]) => [ref, entry(rect)]));
      // A size that did not change keeps its entry, so a moved card does not render again.
      const sizes = new Map<string, BoardLiveDrag>();
      for (const [ref, rect] of rects) {
        if (rect.w === undefined && rect.h === undefined) continue;
        const before = ownSizes.get(ref);
        sizes.set(
          ref,
          before !== undefined && before.w === rect.w && before.h === rect.h
            ? before
            : entry({ w: rect.w, h: rect.h }),
        );
      }
      ownSizes = sizes;
      for (const listener of dragListeners) listener();
    },
    lineEnd: (ref) => own.get(ref) ?? drags.get(ref),
    setPointers: (next) => {
      pendingPointers = next;
      if (pointerTimer === null) flushPointers();
    },
    subscribePointers: (listener) => {
      pointerListeners.add(listener);
      return () => pointerListeners.delete(listener);
    },
    pointers: () => pointers,
  };
}

const IDLE_STORE = createRoomLiveStore();

/** The board's live store; an idle one where no wrapper gives one, as on a team's board. */
export const RoomLiveContext = createContext<RoomLiveStore>(IDLE_STORE);

export function useRoomRunning(): ReadonlyArray<RoomAgentActivity> {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, store.running);
}

/** Whether the server reports thread boxes' runs at all; an older one does not. */
export function useRoomHasProgress(): boolean {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, store.hasProgress);
}

export function useBoxProgress(boxId: string): RoomBoxProgress | undefined {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, () => store.box(boxId));
}

/** What a box's run has done so far; a new array only when it starts something else. */
export function useBoxSteps(boxId: string): ReadonlyArray<BoxStep> {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, () => store.steps(boxId));
}

/** What a box's agent may do without asking, once a run of it here has said. */
export function useBoxAccess(boxId: string): RoomBoxProgress["access"] {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, () => store.access(boxId));
}

export function useArtifactProgress(artifactId: string): RoomBoxProgress | undefined {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, () => store.artifact(artifactId));
}

/** The run an agent answers a comment thread in, while it runs. */
export function useCommentProgress(commentId: string): RoomBoxProgress | undefined {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, () => store.comment(commentId));
}

/** Where someone else drags this card or note now, if anyone does, or how big this person sizes it. */
export function useBoardLiveDrag(ref: string): BoardLiveDrag | undefined {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribeDrags, () => store.drag(ref));
}

/** Where a line's end is now, as anyone, this person included, drags its card. */
export function useBoardLineEnd(ref: string): BoardLiveDrag | undefined {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribeDrags, () => store.lineEnd(ref));
}

/** Everyone else's pointers, for the minimap's dots. */
export function useBoardPointers(): ReadonlyArray<BoardPointer> {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribePointers, store.pointers);
}

/** The board's clock, which ticks once a second only while a run is in flight. */
export function useBoardNow(): number {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribeClock, store.now);
}

/** The prompts waiting behind a box's run; a new array only when they change. */
export function useBoxQueued(boxId: string): ReadonlyArray<RoomBoxProgress> {
  const store = use(RoomLiveContext);
  return useSyncExternalStore(store.subscribe, () => store.queued(boxId));
}
