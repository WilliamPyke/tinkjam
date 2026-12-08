import { isGuestEnvironment } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

type WaitingCandidate = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "boardBoxThreadIds"
  | "archivedAt"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
>;

/** What a stopped agent needs: a yes or no to something it wants to do, or an answer. */
export type AgentWait = "approval" | "answer";

export function agentWaitOf(thread: WaitingCandidate): AgentWait | null {
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") return "approval";
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") return "answer";
  return null;
}

/**
 * The person's own agents that stopped to ask them something, on their own computers. Agents on
 * a board someone else shared wait for that person, not this one.
 */
export function waitingAgents<T extends WaitingCandidate>(threads: readonly T[]): T[] {
  return threads.filter(
    (thread) =>
      !isGuestEnvironment(thread.environmentId) &&
      thread.archivedAt === null &&
      agentWaitOf(thread) !== null,
  );
}

/** A board on one of the person's computers, as the home and the sidebar name it. */
export const ownBoardKey = (environmentId: string, threadId: string) =>
  `${environmentId}:${threadId}`;

/**
 * The person's own boards where one of their agents waits for them: the board's own agent, or
 * one in an agent box on it.
 */
export function boardsWithWaitingAgents(threads: readonly WaitingCandidate[]): Set<string> {
  const waiting = new Set(
    waitingAgents(threads).map((thread) => ownBoardKey(thread.environmentId, thread.id)),
  );
  const boards = new Set<string>();
  for (const thread of threads) {
    const own = ownBoardKey(thread.environmentId, thread.id);
    const boxes = thread.boardBoxThreadIds ?? [];
    if (
      (waiting.has(own) && boxes.length > 0) ||
      boxes.some((box) => waiting.has(ownBoardKey(thread.environmentId, box)))
    ) {
      boards.add(own);
    }
  }
  return boards;
}
