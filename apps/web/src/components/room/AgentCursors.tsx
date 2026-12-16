import type { RoomBoard, RoomBoardViewport } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { BotIcon, MousePointer2Icon } from "lucide-react";
import { use, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { artAgentFor, artAgentIconIsInk } from "../brand/agentArt";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  type AgentStep,
  agentStepAfter,
  agentStepSlots,
  boardAgentCursorName,
  boardAgentDriver,
  boardAgentKey,
  boardAgentKeyBox,
  boardAgentSteps,
} from "./agentActivity.logic";
import { type BoardPeople, type BoardThreadBox, boardCursorColor } from "./roomBoard.logic";
import { RoomLiveContext, type RoomLiveStore } from "./roomBoardLive";

/** How long an agent's cursor stays at each thing it changed before going to the next. */
export const AGENT_STEP_MS = 900;
/** How long its cursor stays after its last change before it rests on its box or fades. */
export const AGENT_LINGER_MS = 3_000;
const AGENT_FADE_MS = 300;
const AGENT_GLIDE_MS = 450;
/** A new cursor's wait on its box, so it is drawn there before it glides off. */
const AGENT_ENTER_MS = 60;
/**
 * Card animations waiting or running at once at most, across every agent; past it, changes just
 * show. Enough for the most cards one agent call arranges, each a short one-off.
 */
export const AGENT_EFFECTS_MAX = 60;
/** How long a slide an agent changed shows that in the slide editor. */
const AGENT_SLIDE_MARK_MS = 6_000;

const AgentsAtWorkChoice = Schema.NullOr(Schema.Boolean);

/** Whether this browser shows agents at work on boards: on unless this person turned it off. */
export function useAgentsAtWork(): readonly [boolean, () => void] {
  const [choice, setChoice] = useLocalStorage(
    "t3code.roomBoardAgentsAtWork",
    null,
    AgentsAtWorkChoice,
  );
  const shown = choice ?? true;
  return [shown, () => setChoice(!shown)];
}

/** Who an agent is, as its cursor shows it. */
export interface AgentWho {
  readonly boxId: string;
  /** Its follow key, beside people's. */
  readonly key: string;
  readonly name: string;
  readonly color: string;
  /** Its kind's logo, where there is art for it. */
  readonly icon: string | null;
}

export interface AgentCursor {
  readonly boxId: string;
  /** Where it points, in board pixels. */
  readonly x: number;
  readonly y: number;
  /** Resting on its own box while its agent works. */
  readonly resting: boolean;
  readonly leaving: boolean;
}

/** An agent's reply that rewrote a slide or page, for the slide editor. */
export interface AgentFill {
  readonly boxId: string;
  readonly noteId: string;
  readonly before: string | undefined;
  readonly after: string;
  readonly n: number;
}

interface Planned {
  readonly step: AgentStep;
  readonly at: number;
  /** Whether the agent's cursor goes there: in a burst it goes to a few of its changes. */
  readonly visit: boolean;
  readonly animations: Array<Animation>;
}

interface Agent {
  readonly boxId: string;
  planned: ReadonlyArray<Planned>;
  lastAt: number | null;
  cursor: AgentCursor;
  timer: ReturnType<typeof setTimeout> | null;
}

const NO_CURSORS: ReadonlyArray<AgentCursor> = [];
const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** Where an item sits on the board, in board pixels, as it is drawn. */
function drawnBox(plane: HTMLElement, ref: string) {
  const element = plane.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(ref)}"]`);
  if (element === null) return null;
  return {
    element,
    x: element.offsetLeft,
    y: element.offsetTop,
    width: element.offsetWidth,
    height: element.offsetHeight,
  };
}

const boxRefs = (boxId: string) => [`note:${boxId}`, `card:${boxId}`];

function inSight(plane: HTMLElement, element: Element): boolean {
  const area = plane.parentElement?.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  if (area === undefined) return false;
  return (
    rect.right > area.left &&
    rect.left < area.right &&
    rect.bottom > area.top &&
    rect.top < area.bottom
  );
}

/**
 * Agents at work on one board: each agent's cursor going from one thing it changed to the next,
 * and the brief animations on those things. Kept outside React, so a change animates without the
 * board rendering; only the cursors' layer renders, when a cursor moves.
 */
export interface AgentActivityStore {
  readonly push: (steps: ReadonlyArray<AgentStep>) => void;
  readonly setWorking: (boxIds: ReadonlySet<string>) => void;
  /** A box whose agent works outside a turn, as this person's does taking live notes, or null. */
  readonly setAlsoWorking: (boxId: string | null) => void;
  /** A box whose cursor and step effects this page leaves out: its person's voice shows them. */
  readonly setQuiet: (boxId: string | null) => void;
  readonly setEnabled: (on: boolean) => void;
  readonly setWho: (who: (boxId: string) => AgentWho | null) => void;
  readonly who: (boxId: string) => AgentWho | null;
  /** The board plane, where the cards are and where the effects are drawn over them. */
  readonly attach: (plane: HTMLElement | null, overlay: HTMLElement | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly cursors: () => ReadonlyArray<AgentCursor>;
  /** Hears an agent's cursor arrive somewhere, for following it. */
  readonly onVisit: (listener: ((boxId: string, x: number, y: number) => void) | null) => void;
  readonly subscribeFills: (listener: () => void) => () => void;
  /** The pages agents rewrote lately, newest last. */
  readonly fills: () => ReadonlyArray<AgentFill>;
  /** Sets down a note this person just added, once it is drawn. */
  readonly setDown: (noteId: string) => void;
  readonly close: () => void;
}

export function createAgentActivityStore(): AgentActivityStore {
  const listeners = new Set<() => void>();
  const fillListeners = new Set<() => void>();
  const agents = new Map<string, Agent>();
  const running = new Set<Animation>();
  let plane: HTMLElement | null = null;
  let overlay: HTMLElement | null = null;
  let enabled = true;
  let working: ReadonlySet<string> = new Set();
  let reported: ReadonlySet<string> = working;
  let also: string | null = null;
  let quiet: string | null = null;
  let who: (boxId: string) => AgentWho | null = () => null;
  let visit: ((boxId: string, x: number, y: number) => void) | null = null;
  let cursors = NO_CURSORS;
  let fills: ReadonlyArray<AgentFill> = [];
  let fillCount = 0;
  let fillTimer: ReturnType<typeof setTimeout> | null = null;
  // What an effect drew over the board, taken away with it.
  const drawn = new WeakMap<Animation, Element>();

  /** Takes a change's effect back at once: an animation says it was cancelled a frame later. */
  const cancel = (planned: Planned) => {
    for (const animation of planned.animations) {
      running.delete(animation);
      drawn.get(animation)?.remove();
      animation.cancel();
    }
  };

  const notify = () => {
    const next = [...agents.values()].map((agent) => agent.cursor);
    cursors = next.length === 0 ? NO_CURSORS : next;
    for (const listener of listeners) listener();
  };

  const track = (animation: Animation | null, into?: Array<Animation>) => {
    if (animation === null) return;
    running.add(animation);
    into?.push(animation);
    const done = () => running.delete(animation);
    animation.addEventListener("finish", done);
    animation.addEventListener("cancel", done);
  };

  const overlayFor = (box: { x: number; y: number; width: number; height: number }) => {
    if (overlay === null) return null;
    const element = document.createElement("div");
    element.className = "pointer-events-none absolute";
    element.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`;
    overlay.append(element);
    return element;
  };

  const once = (
    element: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
    into: Array<Animation>,
    removes?: Element,
  ) => {
    if (typeof element.animate !== "function") {
      removes?.remove();
      return;
    }
    const animation = element.animate(keyframes, { ...options, fill: "backwards" });
    track(animation, into);
    if (removes !== undefined) {
      drawn.set(animation, removes);
      const remove = () => removes.remove();
      animation.addEventListener("finish", remove);
      animation.addEventListener("cancel", remove);
    }
  };

  const ring = (
    box: { x: number; y: number; width: number; height: number },
    color: string,
    delay: number,
    into: Array<Animation>,
  ) => {
    const element = overlayFor({
      x: box.x - 4,
      y: box.y - 4,
      width: box.width + 8,
      height: box.height + 8,
    });
    if (element === null) return;
    element.className = "pointer-events-none absolute rounded-xl border-2";
    element.style.borderColor = color;
    element.dataset.agentEffect = "highlight";
    once(
      element,
      [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }],
      { duration: 1_400, delay, easing: "ease-out" },
      into,
      element,
    );
  };

  /** Plays a step's effect when its cursor gets there, `delay` from now, if it may play at all. */
  const effect = (planned: Planned, delay: number) => {
    const { step } = planned;
    if (plane === null || document.hidden) return;
    if (running.size + (step.kind === "line" ? 2 : 1) > AGENT_EFFECTS_MAX) return;
    const color = who(step.boxId)?.color ?? "var(--color-primary)";
    const still = reducedMotion();
    const into = planned.animations;
    if (step.kind === "line") {
      const group = plane.querySelector(`[data-line-id="${CSS.escape(step.ref)}"]`);
      const from = step.ends === undefined ? null : drawnBox(plane, step.ends.from);
      const to = step.ends === undefined ? null : drawnBox(plane, step.ends.to);
      if (group === null || from === null || to === null) return;
      if (!inSight(plane, from.element) && !inSight(plane, to.element)) return;
      if (still) return;
      once(
        group,
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 400, delay, easing: "ease-out" },
        into,
      );
      const dot = overlayFor({
        x: from.x + from.width / 2 - 5,
        y: from.y + from.height / 2 - 5,
        width: 10,
        height: 10,
      });
      if (dot === null) return;
      dot.className = "pointer-events-none absolute rounded-full";
      dot.style.backgroundColor = color;
      dot.dataset.agentEffect = "line";
      const dx = to.x + to.width / 2 - (from.x + from.width / 2);
      const dy = to.y + to.height / 2 - (from.y + from.height / 2);
      once(
        dot,
        [
          { transform: "translate(0, 0)", opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px)`, opacity: 1, offset: 0.85 },
          { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 },
        ],
        { duration: 420, delay, easing: "ease-in-out" },
        into,
        dot,
      );
      return;
    }
    const box = drawnBox(plane, step.ref);
    if (box === null || !inSight(plane, box.element)) return;
    if (still || step.kind === "changed" || step.kind === "answered") {
      ring(box, color, delay, into);
      return;
    }
    if (step.kind === "added") {
      once(
        box.element,
        [
          { opacity: 0, scale: 0.92 },
          { opacity: 1, scale: 1 },
        ],
        { duration: 240, delay, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
        into,
      );
      return;
    }
    if (step.kind === "moved" && step.from !== undefined) {
      const dx = step.from.x - box.x;
      const dy = step.from.y - box.y;
      once(
        box.element,
        [{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }],
        { duration: 380, delay, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
        into,
      );
      return;
    }
    if (step.kind === "filled") {
      const clip = overlayFor(box);
      if (clip === null) return;
      clip.className = "pointer-events-none absolute overflow-hidden rounded-xl";
      clip.dataset.agentEffect = "wash";
      const wash = document.createElement("div");
      wash.className = "absolute inset-0 border-l-4 bg-card";
      wash.style.borderColor = color;
      clip.append(wash);
      once(
        wash,
        [
          { transform: "translateX(0)", opacity: 1 },
          { transform: "translateX(100%)", opacity: 0.6 },
        ],
        { duration: 520, delay, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
        into,
        clip,
      );
    }
  };

  const pointOf = (agent: Agent, step: AgentStep | null): { x: number; y: number } | null => {
    if (plane === null) return null;
    if (step === null) {
      for (const ref of boxRefs(agent.boxId)) {
        const box = drawnBox(plane, ref);
        if (box !== null) return { x: box.x + Math.max(24, box.width - 56), y: box.y + 20 };
      }
      return null;
    }
    if (step.kind === "line" && step.ends !== undefined) {
      const from = drawnBox(plane, step.ends.from);
      const to = drawnBox(plane, step.ends.to);
      if (from === null || to === null) return null;
      return {
        x: (from.x + from.width / 2 + to.x + to.width / 2) / 2,
        y: (from.y + from.height / 2 + to.y + to.height / 2) / 2,
      };
    }
    const box = drawnBox(plane, step.ref);
    return box === null ? null : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  const schedule = (agent: Agent, at: number, run: () => void) => {
    if (agent.timer !== null) clearTimeout(agent.timer);
    agent.timer = setTimeout(
      () => {
        agent.timer = null;
        run();
      },
      Math.max(0, at - Date.now()),
    );
  };

  const remove = (agent: Agent) => {
    if (agent.timer !== null) clearTimeout(agent.timer);
    for (const planned of agent.planned) cancel(planned);
    agents.delete(agent.boxId);
  };

  const leave = (agent: Agent) => {
    agent.cursor = { ...agent.cursor, leaving: true };
    schedule(agent, Date.now() + AGENT_FADE_MS, () => {
      remove(agent);
      notify();
    });
  };

  const idle = (agent: Agent) => {
    if (working.has(agent.boxId)) {
      const point = pointOf(agent, null);
      agent.cursor = {
        ...agent.cursor,
        ...(point === null ? {} : point),
        resting: true,
        leaving: false,
      };
    } else leave(agent);
    notify();
  };

  const advance = (agent: Agent) => {
    const index = agent.planned.findIndex((planned) => planned.visit);
    const next = agent.planned[index];
    if (next === undefined) {
      agent.planned = [];
      idle(agent);
      return;
    }
    // The changes before it played on their own as the cursor came here.
    agent.planned = agent.planned.slice(index + 1);
    agent.lastAt = next.at;
    const point = pointOf(agent, next.step);
    if (point !== null) {
      agent.cursor = { ...agent.cursor, ...point, resting: false, leaving: false };
      visit?.(agent.boxId, point.x, point.y);
    }
    const following = agent.planned.find((planned) => planned.visit);
    if (following === undefined) schedule(agent, Date.now() + AGENT_LINGER_MS, () => idle(agent));
    else schedule(agent, following.at, () => advance(agent));
    notify();
  };

  const agentFor = (boxId: string): Agent | null => {
    const known = agents.get(boxId);
    if (known !== undefined) return known;
    const agent: Agent = {
      boxId,
      planned: [],
      lastAt: null,
      cursor: { boxId, x: 0, y: 0, resting: false, leaving: false },
      timer: null,
    };
    const start = pointOf(agent, null);
    if (start === null) return null;
    agent.cursor = { ...agent.cursor, ...start };
    agents.set(boxId, agent);
    return agent;
  };

  const pushFills = (steps: ReadonlyArray<AgentStep>) => {
    const fresh = steps.flatMap((step) =>
      step.kind === "filled" && step.pages !== undefined && step.ref.startsWith("note:")
        ? [
            {
              boxId: step.boxId,
              noteId: step.ref.slice("note:".length),
              before: step.pages.before,
              after: step.pages.after,
              n: (fillCount += 1),
            },
          ]
        : [],
    );
    if (fresh.length === 0) return;
    fills = [...fills, ...fresh].slice(-20);
    for (const listener of fillListeners) listener();
    if (fillTimer !== null) clearTimeout(fillTimer);
    fillTimer = setTimeout(() => {
      fillTimer = null;
      fills = [];
      for (const listener of fillListeners) listener();
    }, AGENT_SLIDE_MARK_MS);
  };

  /** Shows a resting cursor on each box whose agent works, and lets the others' go. */
  const applyWorking = () => {
    const next = also === null || reported.has(also) ? reported : new Set([...reported, also]);
    working = next;
    if (!enabled) return;
    let changed = false;
    for (const boxId of next) {
      if (agents.has(boxId) || who(boxId) === null || boxId === quiet) continue;
      const agent = agentFor(boxId);
      if (agent === null) continue;
      agent.cursor = { ...agent.cursor, resting: true };
      changed = true;
    }
    for (const agent of agents.values()) {
      if (!agent.cursor.resting || agent.planned.length > 0) continue;
      if (next.has(agent.boxId) && agent.cursor.leaving) {
        if (agent.timer !== null) clearTimeout(agent.timer);
        agent.timer = null;
        agent.cursor = { ...agent.cursor, leaving: false };
        changed = true;
      } else if (!next.has(agent.boxId) && !agent.cursor.leaving) {
        leave(agent);
        changed = true;
      }
    }
    if (changed) notify();
  };

  return {
    push: (steps) => {
      if (!enabled || steps.length === 0) return;
      pushFills(steps);
      const now = Date.now();
      const byBox = new Map<string, Array<AgentStep>>();
      for (const step of steps) byBox.set(step.boxId, [...(byBox.get(step.boxId) ?? []), step]);
      for (const [boxId, boxSteps] of byBox) {
        if (who(boxId) === null || boxId === quiet) continue;
        const known = agents.has(boxId);
        const agent = agentFor(boxId);
        if (agent === null) continue;
        // A hidden tab draws nothing, so its cursor goes straight to the last change.
        const fresh = document.hidden ? boxSteps.slice(-1) : [...boxSteps];
        // What still waits to play; the cursor's next stop may be a moment late.
        const queue = agent.planned
          .filter((planned) => planned.at > now || planned.visit)
          .map((planned): { step: AgentStep; was: Planned | null; at: number | null } => {
            const again = fresh.findIndex((step) => step.ref === planned.step.ref);
            const later = again === -1 ? undefined : fresh.splice(again, 1)[0];
            const step = later === undefined ? planned.step : agentStepAfter(planned.step, later);
            if (step === planned.step) return { step, was: planned, at: planned.at };
            cancel(planned);
            return { step, was: null, at: planned.at };
          });
        for (const step of fresh) queue.push({ step, was: null, at: null });
        // A new cursor is drawn on its box first, so it glides from there to the first change.
        const start =
          queue[0]?.at ??
          Math.max(now, (agent.lastAt ?? now - AGENT_STEP_MS) + AGENT_STEP_MS) +
            (known ? 0 : AGENT_ENTER_MS);
        const slots = agentStepSlots(queue.length, start, AGENT_STEP_MS);
        agent.planned = queue.flatMap(({ step, was }, index) => {
          const slot = slots[index];
          if (slot === undefined) return [];
          if (was !== null && was.at === slot.at) return [{ ...was, visit: slot.visit }];
          // A burst plays sooner than a step apart, so what waited plays again at its new time.
          if (was !== null) cancel(was);
          const timed: Planned = { step, ...slot, animations: [] };
          effect(timed, slot.at - now);
          return [timed];
        });
        agent.cursor = { ...agent.cursor, leaving: false };
        const next = agent.planned.find((planned) => planned.visit);
        if (next !== undefined) schedule(agent, next.at, () => advance(agent));
      }
      notify();
    },
    setWorking: (next) => {
      reported = next;
      applyWorking();
    },
    setAlsoWorking: (boxId) => {
      if (boxId === also) return;
      also = boxId;
      applyWorking();
    },
    setQuiet: (boxId) => {
      if (boxId === quiet) return;
      quiet = boxId;
      const agent = boxId === null ? undefined : agents.get(boxId);
      if (agent === undefined) return applyWorking();
      remove(agent);
      notify();
    },
    setEnabled: (on) => {
      if (on === enabled) return;
      enabled = on;
      if (on) {
        applyWorking();
        return;
      }
      for (const agent of agents.values()) remove(agent);
      notify();
    },
    setWho: (next) => {
      who = next;
    },
    who: (boxId) => who(boxId),
    attach: (nextPlane, nextOverlay) => {
      plane = nextPlane;
      overlay = nextOverlay;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    cursors: () => cursors,
    onVisit: (listener) => {
      visit = listener;
    },
    subscribeFills: (listener) => {
      fillListeners.add(listener);
      return () => fillListeners.delete(listener);
    },
    fills: () => fills,
    setDown: (noteId) => {
      if (reducedMotion() || document.hidden) return;
      const find = (tries: number) => {
        const element = plane?.querySelector(`[data-board-item="note:${CSS.escape(noteId)}"]`);
        if ((element === null || element === undefined) && tries > 0) {
          requestAnimationFrame(() => find(tries - 1));
          return;
        }
        if (element === null || element === undefined || typeof element.animate !== "function") {
          return;
        }
        track(
          element.animate(
            [
              { opacity: 0, scale: 0.92 },
              { opacity: 1, scale: 1 },
            ],
            { duration: 200, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "backwards" },
          ),
        );
      };
      find(2);
    },
    close: () => {
      for (const agent of agents.values()) remove(agent);
      for (const animation of running) animation.cancel();
      if (fillTimer !== null) clearTimeout(fillTimer);
      notify();
    },
  };
}

/**
 * Who each box's agent is, for the cursors and the slide editor: whose, what kind, and in their
 * colour. A box no longer on the board has none.
 */
function agentWhoOf(
  board: RoomBoard | null,
  boxes: ReadonlyArray<BoardThreadBox>,
  people: BoardPeople,
  guests: ReadonlyArray<{ readonly id: string }>,
  live: RoomLiveStore,
) {
  return (boxId: string): AgentWho | null => {
    const box = boxes.find((candidate) => candidate.id === boxId);
    if (box === undefined || board === null) return null;
    const note = board.notes.find((candidate) => candidate.id === boxId);
    const model = boxId === "thread" && note === undefined ? board.roomBoxModel : note?.boxModel;
    const lastTurn = board.agentTurns?.findLast((turn) => turn.boxId === boxId);
    const driver = boardAgentDriver([
      model?.selection.instanceId,
      model?.name,
      live.box(boxId)?.model,
      note?.thread?.turns.at(-1)?.model,
      lastTurn?.model,
    ]);
    return {
      boxId,
      key: boardAgentKey(boxId),
      name: boardAgentCursorName(box, boxes, people, driver),
      color: boardCursorColor(guests, box.guestId),
      icon: driver === null ? null : (artAgentFor(driver)?.icon ?? null),
    };
  };
}

const WORKING_PHASES = new Set(["thinking", "tool", "writing", "approval"]);

/**
 * Agents at work on the board this component draws: fed the board each time it changes, and each
 * box's working state from the board's live store. `board` is null until the board has come, so
 * what it opens with plays nothing.
 */
export function useAgentActivity({
  board,
  boxes,
  people,
  guests,
  enabled,
}: {
  readonly board: RoomBoard | null;
  readonly boxes: ReadonlyArray<BoardThreadBox>;
  readonly people: BoardPeople;
  readonly guests: ReadonlyArray<{ readonly id: string }>;
  readonly enabled: boolean;
}) {
  const [store] = useState(createAgentActivityStore);
  const live = use(RoomLiveContext);
  const whoOf = agentWhoOf(board, boxes, people, guests, live);
  store.setWho(whoOf);
  store.setEnabled(enabled);
  const seen = useRef<RoomBoard | null>(null);
  // Steps this browser's own writes stand for, played once the board has drawn them.
  const drawnNext = useRef<ReadonlyArray<AgentStep>>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands what agents changed to the activity store, which animates it on its own timers outside React
  useEffect(() => {
    const before = seen.current;
    const own = drawnNext.current;
    seen.current = board;
    drawnNext.current = [];
    if (before === null || board === null) return;
    store.push([...boardAgentSteps(before, board), ...own]);
  }, [store, board]);
  const boxIds = boxes.map((box) => box.id).join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the activity store which boxes' agents work now, from the board's live store
  useEffect(() => {
    const ids = boxIds === "" ? [] : boxIds.split("\n");
    const update = () =>
      store.setWorking(
        new Set(
          ids.filter((id) => {
            const progress = live.box(id);
            return progress !== undefined && WORKING_PHASES.has(progress.phase);
          }),
        ),
      );
    update();
    return live.subscribe(update);
  }, [store, live, boxIds]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the activity store's timers and animations when the board closes
  useEffect(() => () => store.close(), [store]);
  return {
    store,
    /**
     * Plays steps of an agent whose writes reach the board as this person's own, as live notes'
     * do, once the board change they come with is drawn.
     */
    pushOnDraw: (steps: ReadonlyArray<AgentStep>) => {
      drawnNext.current = [...drawnNext.current, ...steps];
    },
    /** What a followed agent is called, or null for a person's key. */
    nameOf: (key: string) => {
      const boxId = boardAgentKeyBox(key);
      return boxId === null ? null : (whoOf(boxId)?.name ?? "Agent");
    },
    /** Whether an agent key names a box still on the board. */
    present: (key: string) => {
      const boxId = boardAgentKeyBox(key);
      return boxId !== null && whoOf(boxId) !== null;
    },
  };
}

export type AgentActivity = ReturnType<typeof useAgentActivity>;

/**
 * The agents' cursors and the effects of their changes, in board space. Pressing an agent's name
 * follows what it changes, as following a person does.
 */
export function AgentCursorsLayer({
  activity,
  following,
  onFollow,
  onView,
  onGone,
  zoom,
}: {
  readonly activity: AgentActivity;
  readonly following: string | null;
  readonly onFollow: (key: string) => void;
  readonly onView: (viewport: RoomBoardViewport) => void;
  /** The followed agent's box is no longer on the board. */
  readonly onGone: () => void;
  readonly zoom: number;
}) {
  const { store } = activity;
  const followedGone =
    following !== null && boardAgentKeyBox(following) !== null && !activity.present(following);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops following an agent whose box someone took off the board
  useEffect(() => {
    if (followedGone) onGone();
  }, [followedGone, onGone]);
  const overlayRef = useRef<HTMLDivElement>(null);
  const cursors = useSyncExternalStore(store.subscribe, store.cursors, store.cursors);
  const visit = useStableCallback((boxId: string, x: number, y: number) => {
    if (following === boardAgentKey(boxId)) onView({ x, y, zoom });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- gives the activity store the board plane it reads cards from and draws effects into, and hears its cursors arrive
  useEffect(() => {
    const overlay = overlayRef.current;
    store.attach(overlay?.parentElement ?? null, overlay);
    store.onVisit(visit);
    return () => {
      store.attach(null, null);
      store.onVisit(null);
    };
  }, [store, visit]);
  const still = reducedMotion();
  return (
    <>
      <div ref={overlayRef} aria-hidden className="pointer-events-none absolute top-0 left-0" />
      {cursors.map((cursor) => {
        const agent = store.who(cursor.boxId);
        if (agent === null) return null;
        const followed = following === agent.key;
        return (
          <div
            key={cursor.boxId}
            data-agent-cursor={cursor.boxId}
            className="pointer-events-none absolute top-0 left-0 flex items-start"
            style={{
              transform: `translate(${cursor.x}px, ${cursor.y}px)`,
              opacity: cursor.leaving ? 0 : 1,
              color: agent.color,
              transition: still
                ? undefined
                : `transform ${AGENT_GLIDE_MS}ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity ${AGENT_FADE_MS}ms ease-out`,
            }}
          >
            <MousePointer2Icon
              aria-hidden
              strokeWidth={1.5}
              className="size-4.5 shrink-0 fill-current stroke-white drop-shadow-sm"
            />
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={followed}
                    aria-label={followed ? `Stop following ${agent.name}` : `Follow ${agent.name}`}
                    className="pointer-events-auto -ms-0.5 mt-3.5 flex max-w-52 cursor-pointer items-center gap-1 rounded-full py-0.5 ps-0.5 pe-2.5 text-2xs leading-4 font-semibold text-white shadow-paint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                    style={{ backgroundColor: agent.color }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => onFollow(agent.key)}
                  />
                }
              >
                <AgentMark icon={agent.icon} />
                <span className="truncate">{agent.name}</span>
                {cursor.resting ? (
                  <span className="shrink-0 font-normal opacity-85">· working</span>
                ) : null}
              </TooltipTrigger>
              <TooltipPopup side="bottom">{followed ? "Stop following" : "Follow"}</TooltipPopup>
            </Tooltip>
          </div>
        );
      })}
    </>
  );
}

/** The small mark that says a cursor or avatar is an agent's: its kind's logo, or a robot. */
export function AgentMark({
  icon,
  size = "sm",
}: {
  readonly icon: string | null;
  readonly size?: "sm" | "xs";
}) {
  const box = size === "sm" ? "size-4" : "size-3";
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-card text-card-foreground",
        box,
      )}
      data-agent-mark
    >
      {icon === null ? (
        <BotIcon className={size === "sm" ? "size-3" : "size-2.5"} strokeWidth={2} />
      ) : (
        <img
          src={icon}
          alt=""
          className={cn(
            size === "sm" ? "size-3" : "size-2.5",
            artAgentIconIsInk(icon) && "dark:invert",
          )}
        />
      )}
    </span>
  );
}

/** The board's switch for agents at work, beside its other view switches. */
export function AgentsAtWorkButton({
  shown,
  onToggle,
}: {
  readonly shown: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-xs"
            variant={shown ? "secondary" : "ghost"}
            aria-label="Show agents at work"
            aria-pressed={shown}
            onClick={onToggle}
          />
        }
      >
        <BotIcon />
      </TooltipTrigger>
      <TooltipPopup side="top">
        {shown ? "Hide agents at work" : "Show agents at work"}
      </TooltipPopup>
    </Tooltip>
  );
}
