import { isGuestEnvironment } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

type WaitingCandidate = Pick<
  EnvironmentThreadShell,
  | "environmentId"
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
