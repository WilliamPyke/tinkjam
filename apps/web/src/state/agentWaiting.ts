import { useAtomValue } from "@effect/atom-react";
import { isGuestEnvironment } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { Atom } from "effect/reactivity";
import { useSyncExternalStore } from "react";

import {
  sameWaitingAgents,
  type WaitingAgent,
  waitingAgentsOf,
} from "../components/room/agentWaiting.logic";
import { environmentSummaries } from "./presentation";
import { environmentThreadShells } from "./threads";

const NO_WAITING: ReadonlyArray<WaitingAgent> = [];

let previousWaiting = NO_WAITING;
/**
 * This person's own agents that wait on them, from the thread lists their computers already send.
 * A guest's view of someone else's thread is left out: that agent is its owner's to answer.
 */
const waitingAgentsAtom = Atom.make((get) => {
  const next = waitingAgentsOf(
    get(environmentSummaries.environmentIdsAtom)
      .filter((environmentId) => !isGuestEnvironment(environmentId))
      .map((environmentId) => ({
        environmentId,
        threads: get(environmentThreadShells.environmentThreadsAtom(environmentId)),
      })),
    (environmentId, threadId) => threadKey({ environmentId, threadId }),
  );
  if (sameWaitingAgents(previousWaiting, next)) return previousWaiting;
  previousWaiting = next.length === 0 ? NO_WAITING : next;
  return previousWaiting;
}).pipe(Atom.withLabel("waiting-agents"));

export const useWaitingAgents = () => useAtomValue(waitingAgentsAtom);

/** Where an open board shows one of this person's agents: its name there, and the way to it. */
export interface AgentPlace {
  readonly name: string;
  /** Shows the agent's box and opens its conversation; null while the board cannot show it. */
  readonly open: (() => void) | null;
}

// Boards that are open register their agents here, so the bar can name them and go to them.
const placesByBoard = new Map<symbol, ReadonlyMap<string, AgentPlace>>();
let places: ReadonlyMap<string, AgentPlace> = new Map();
const listeners = new Set<() => void>();

function publishPlaces() {
  const merged = new Map<string, AgentPlace>();
  for (const board of placesByBoard.values()) {
    for (const [key, place] of board) merged.set(key, place);
  }
  places = merged;
  for (const listener of listeners) listener();
}

/** An open board's agents by thread key; null when it closes. */
export function setAgentPlaces(board: symbol, next: ReadonlyMap<string, AgentPlace> | null) {
  if (next === null) placesByBoard.delete(board);
  else placesByBoard.set(board, next);
  publishPlaces();
}

const subscribePlaces = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useAgentPlaces = (): ReadonlyMap<string, AgentPlace> =>
  useSyncExternalStore(subscribePlaces, () => places);
