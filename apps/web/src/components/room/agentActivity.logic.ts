import {
  ROOM_BOARD_ROOM_BOX,
  type RoomBoard,
  type RoomBoardNote,
  roomBoardCardRef,
  roomBoardNoteRef,
} from "@t3tools/contracts";

import { artAgentFor } from "../brand/agentArt";
import { type BoardPeople, boardPersonName, type BoardThreadBox } from "./roomBoard.logic";

/**
 * What agents did to the board between two versions of it, read from what every viewer receives:
 * the board's agent turns, the artifacts and slides their replies filled, and their answers.
 */
export type AgentStepKind = "added" | "changed" | "moved" | "filled" | "line" | "answered";

export interface AgentStep {
  /** The thread box whose agent did it: `ROOM_BOARD_ROOM_BOX` for the room thread. */
  readonly boxId: string;
  readonly kind: AgentStepKind;
  /** Where it happened: a card's board ref (`note:<id>`, `card:<id>`), or a line's id. */
  readonly ref: string;
  /** For `moved`: where the card was. */
  readonly from?: { readonly x: number; readonly y: number };
  /** For `line`: the refs of the cards it joins. */
  readonly ends?: { readonly from: string; readonly to: string };
  /** For `filled`: the page before and after, when the card had one before. */
  readonly pages?: { readonly before: string | undefined; readonly after: string };
}

/** The changes one agent's cursor visits in a row at most; a longer run keeps its first and last. */
export const AGENT_STEPS_MAX = 5;

const NO_STEPS: ReadonlyArray<AgentStep> = [];

const timeOf = (iso: string | undefined) => (iso === undefined ? 0 : Date.parse(iso) || 0);

/** The newest time the board itself records: anything stamped later than this is new work. */
function boardClock(board: RoomBoard): number {
  let latest = 0;
  const see = (iso: string | undefined) => {
    const at = timeOf(iso);
    if (at > latest) latest = at;
  };
  for (const turn of board.agentTurns ?? []) see(turn.at);
  for (const note of board.notes) {
    see(note.artifact?.updatedAt);
    see(note.artifact?.previous?.updatedAt);
    see(note.changed?.at);
    see(note.editedAt);
    see(note.createdAt);
  }
  return latest;
}

const refOf = (board: RoomBoard, id: string): string | null =>
  board.notes.some((note) => note.id === id)
    ? roomBoardNoteRef(id)
    : board.positions[id] !== undefined
      ? roomBoardCardRef(id)
      : null;

const placeOf = (board: RoomBoard, id: string): { x: number; y: number } | undefined => {
  const note = board.notes.find((candidate) => candidate.id === id);
  if (note !== undefined) return { x: note.x, y: note.y };
  return board.positions[id];
};

function turnSteps(before: RoomBoard, after: RoomBoard): Array<AgentStep> {
  const steps: Array<AgentStep> = [];
  const beforeEdges = new Set((before.edges ?? []).map((edge) => edge.id));
  const afterEdges = new Set((after.edges ?? []).map((edge) => edge.id));
  for (const turn of after.agentTurns ?? []) {
    if (turn.undone === true) continue;
    const previous = before.agentTurns?.find((candidate) => candidate.id === turn.id);
    if (previous !== undefined && (previous.at === turn.at || previous.undone === true)) continue;
    for (const card of turn.cards) {
      const was = previous?.cards.find((candidate) => candidate.id === card.id);
      if (was !== undefined && JSON.stringify(was.after) === JSON.stringify(card.after)) continue;
      const ref = refOf(after, card.id);
      if (ref === null) continue;
      const from = placeOf(before, card.id);
      const to = placeOf(after, card.id);
      if (from === undefined) {
        steps.push({ boxId: turn.boxId, kind: "added", ref });
        continue;
      }
      const moved = to !== undefined && (from.x !== to.x || from.y !== to.y);
      steps.push(
        moved
          ? { boxId: turn.boxId, kind: "moved", ref, from }
          : { boxId: turn.boxId, kind: "changed", ref },
      );
    }
    for (const edge of turn.edges ?? []) {
      if (beforeEdges.has(edge.id) || !afterEdges.has(edge.id)) continue;
      if (previous?.edges?.some((candidate) => candidate.id === edge.id) === true) continue;
      steps.push({
        boxId: turn.boxId,
        kind: "line",
        ref: edge.id,
        ends: { from: edge.from, to: edge.to },
      });
    }
  }
  return steps;
}

function fillStep(
  was: RoomBoardNote | undefined,
  note: RoomBoardNote,
  clock: number,
): AgentStep | null {
  const artifact = note.artifact;
  if (artifact === undefined || artifact.byHand === true || artifact.boxId === undefined) {
    return null;
  }
  const ref = roomBoardNoteRef(note.id);
  // A card new to the board brings a page an agent wrote now; a copy or paste brings an old one.
  if (was === undefined) {
    return timeOf(artifact.updatedAt) > clock
      ? { boxId: artifact.boxId, kind: "added", ref }
      : null;
  }
  const before = was.artifact;
  if (before !== undefined) {
    if (before.turnId === artifact.turnId && before.updatedAt === artifact.updatedAt) return null;
    // Restore previous and Back to latest swap the two versions the card keeps.
    const previous = before.previous;
    if (previous?.turnId === artifact.turnId && previous.updatedAt === artifact.updatedAt) {
      return null;
    }
  }
  return {
    boxId: artifact.boxId,
    kind: "filled",
    ref,
    pages: { before: before?.body, after: artifact.body },
  };
}

function answerSteps(was: RoomBoardNote | undefined, note: RoomBoardNote): Array<AgentStep> {
  const ref = roomBoardNoteRef(note.id);
  const steps: Array<AgentStep> = [];
  const answer = note.answer;
  if (answer?.boxId !== undefined && was !== undefined && was.answer?.turnId !== answer.turnId) {
    steps.push({ boxId: answer.boxId, kind: "answered", ref });
  }
  if (was === undefined) return steps;
  const seen = new Set((was.replies ?? []).map((reply) => reply.id));
  for (const reply of note.replies ?? []) {
    if (reply.agent === undefined || seen.has(reply.id)) continue;
    steps.push({ boxId: reply.agent.boxId, kind: "answered", ref });
    break;
  }
  return steps;
}

/**
 * What each agent did between two boards, in the order it did it, one agent after another as each
 * first appears. A card an agent turn names comes from that turn; pages and answers from the cards.
 */
export function boardAgentSteps(before: RoomBoard, after: RoomBoard): ReadonlyArray<AgentStep> {
  if (before === after) return NO_STEPS;
  const steps = turnSteps(before, after);
  const clock = boardClock(before);
  const beforeNotes = new Map(before.notes.map((note) => [note.id, note]));
  for (const note of after.notes) {
    const was = beforeNotes.get(note.id);
    if (was === note) continue;
    const fill = fillStep(was, note, clock);
    if (fill !== null) steps.push(fill);
    steps.push(...answerSteps(was, note));
  }
  if (steps.length === 0) return NO_STEPS;
  const seen = new Set<string>();
  const unique = steps.filter((step) => {
    const key = `${step.boxId}\n${step.ref}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const boxes = [...new Set(unique.map((step) => step.boxId))];
  return boxes.flatMap((boxId) => unique.filter((step) => step.boxId === boxId));
}

/**
 * One agent's queue with `fresh` changes behind it, at most `max` long: a longer run keeps its
 * first `max - 1` and its last, so a burst never replays for long and still ends where it ended.
 */
export function agentStepsQueued<Step>(
  queued: ReadonlyArray<Step>,
  fresh: ReadonlyArray<Step>,
  max = AGENT_STEPS_MAX,
): ReadonlyArray<Step> {
  const all = [...queued, ...fresh];
  if (all.length <= max) return all;
  const last = all.at(-1);
  return last === undefined ? all.slice(0, max) : [...all.slice(0, max - 1), last];
}

/**
 * When each of `count` changes waiting on one agent plays, from `start`, and which of them its
 * cursor goes to. Up to `max` play a step apart, the cursor at each. More share the time `max`
 * would take, so a burst shows every change in order and never replays for long; the cursor goes
 * to `max` of them, the first and the last among them.
 */
export function agentStepSlots(
  count: number,
  start: number,
  stepMs: number,
  max = AGENT_STEPS_MAX,
): ReadonlyArray<{ readonly at: number; readonly visit: boolean }> {
  if (count <= max) {
    return Array.from({ length: count }, (_, index) => ({
      at: start + index * stepMs,
      visit: true,
    }));
  }
  const visited = new Set(
    Array.from({ length: max }, (_, index) => Math.round((index * (count - 1)) / (max - 1))),
  );
  const span = (max - 1) * stepMs;
  return Array.from({ length: count }, (_, index) => ({
    at: start + Math.round((index * span) / (count - 1)),
    visit: visited.has(index),
  }));
}

/**
 * One change standing for two to the same thing, the `earlier` still waiting to play when the
 * `later` came: a card not yet shown appears where it ended, and one moved twice moves once.
 */
export function agentStepAfter(earlier: AgentStep, later: AgentStep): AgentStep {
  if (earlier.kind === "added") return earlier;
  if (earlier.kind !== "moved" || earlier.from === undefined) return later;
  return later.kind === "moved" ? { ...later, from: earlier.from } : earlier;
}

const AGENT_KINDS: ReadonlyArray<readonly [driver: string, words: RegExp]> = [
  ["claudeAgent", /claude|opus|sonnet|haiku|fable/i],
  ["codex", /codex|gpt|openai/i],
  ["grok", /grok/i],
  ["antigravity", /gemini|antigravity/i],
];

/** Which kind of agent a box runs, from its model's names, or null when they do not say. */
export function boardAgentDriver(names: ReadonlyArray<string | undefined>): string | null {
  for (const name of names) {
    if (name === undefined || name === "") continue;
    if (artAgentFor(name) !== null) return name;
    const found = AGENT_KINDS.find(([, words]) => words.test(name));
    if (found !== undefined) return found[0];
  }
  return null;
}

/** The mark of the kind of agent a box runs, from its model's names, or null for a robot. */
export function boardAgentIcon(names: ReadonlyArray<string | undefined>): string | null {
  const driver = boardAgentDriver(names);
  return driver === null ? null : (artAgentFor(driver)?.icon ?? null);
}

/** The key a followed agent goes by beside people's: never a guest id or "owner". */
export const boardAgentKey = (boxId: string) => `agent-box:${boxId}`;
export const boardAgentKeyBox = (key: string): string | null =>
  key.startsWith("agent-box:") ? key.slice("agent-box:".length) : null;

/**
 * What an agent's cursor says: whose it is and what it is ("Maya's Claude", "Your Codex", "Sam's
 * agent" when its kind is unknown), and which of their boxes when they have more than one.
 */
export function boardAgentCursorName(
  box: BoardThreadBox,
  boxes: ReadonlyArray<BoardThreadBox>,
  people: BoardPeople,
  driver: string | null,
): string {
  const person = boardPersonName(people, box.guestId);
  const whose = person === "You" ? "Your" : `${person}'s`;
  const kind = (driver === null ? null : artAgentFor(driver)?.name) ?? "agent";
  const theirs = boxes.filter((other) => (other.guestId ?? null) === (box.guestId ?? null));
  const title = box.id === ROOM_BOARD_ROOM_BOX ? "" : box.title;
  return theirs.length > 1 && title !== "" ? `${whose} ${kind} · ${title}` : `${whose} ${kind}`;
}

/** Where an element sits on a 1920x1080 slide, from its inline style, or null when unsaid. */
export function slideElementSpot(html: string): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} | null {
  const style =
    /\sstyle\s*=\s*"([^"]*)"/i.exec(html)?.[1] ?? /\sstyle\s*=\s*'([^']*)'/i.exec(html)?.[1];
  if (style === undefined) return null;
  const px = (name: string) => {
    const found = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*(-?[\\d.]+)px`, "i").exec(style);
    return found === null ? undefined : Number(found[1]);
  };
  const x = px("left");
  const y = px("top");
  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, width: px("width") ?? 320, height: px("height") ?? 120 };
}
