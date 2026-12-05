import type {
  EnvironmentId,
  OrchestrationV2ThreadShell,
  ProviderRequestKind,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

/** What an agent waits on its person for. */
export type AgentWant = ProviderRequestKind | "question";

/** One of this person's own agents, stopped until they answer it. */
export interface WaitingAgent {
  /** The thread's scoped key, as `threadKey` makes it. */
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly wants: AgentWant;
  /** The request it waits on, so a new one reads as new. */
  readonly requestId: string;
  readonly since: string;
}

const WANTS: Record<AgentWant, string> = {
  command: "wants to run a command",
  "file-change": "wants to change files",
  "file-read": "wants to read a file",
  permission: "wants your permission",
  "mcp-elicitation": "wants some details from you",
  question: "asks you a question",
};

/** "wants to run a command": what the agent waits for, after its name. */
export const agentWantText = (wants: AgentWant): string => WANTS[wants];

/**
 * The agents a person must answer before they go on, oldest first, from the thread lists their
 * own computers already send. A question the agent keeps working past does not stop it, so it is
 * left out; so are archived threads and sign-in refreshes, which the app asks for on its own.
 */
export function waitingAgentsOf(
  environments: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly threads: ReadonlyArray<
      Pick<OrchestrationV2ThreadShell, "id" | "title" | "archivedAt" | "pendingRuntimeRequest">
    >;
  }>,
  keyOf: (environmentId: EnvironmentId, threadId: ThreadId) => string,
): ReadonlyArray<WaitingAgent> {
  const waiting: Array<WaitingAgent & { readonly at: number }> = [];
  for (const { environmentId, threads } of environments) {
    for (const thread of threads) {
      const request = thread.pendingRuntimeRequest;
      if (request === null || thread.archivedAt !== null) continue;
      const wants: AgentWant | null =
        request.kind === "user_input"
          ? request.blocking === false
            ? null
            : "question"
          : request.kind === "auth_refresh" || request.kind === "dynamic_tool_call"
            ? null
            : request.kind;
      if (wants === null) continue;
      waiting.push({
        key: keyOf(environmentId, thread.id),
        environmentId,
        threadId: thread.id,
        title: thread.title.trim() || "Your agent",
        wants,
        requestId: request.id,
        since: DateTime.formatIso(request.createdAt),
        at: DateTime.toEpochMillis(request.createdAt),
      });
    }
  }
  return waiting.toSorted((a, b) => a.at - b.at).map(({ at: _at, ...agent }) => agent);
}

/** The same agents waiting on the same requests, so a list that did not change keeps its identity. */
export const sameWaitingAgents = (
  a: ReadonlyArray<WaitingAgent>,
  b: ReadonlyArray<WaitingAgent>,
): boolean =>
  a.length === b.length &&
  a.every(
    (agent, index) =>
      agent.key === b[index]!.key &&
      agent.requestId === b[index]!.requestId &&
      agent.wants === b[index]!.wants &&
      agent.title === b[index]!.title,
  );

/** What the browser tab says before the page's name while agents wait: "Needs you (2)". */
export const waitingTitle = (count: number): string | null =>
  count === 0 ? null : count === 1 ? "Needs you" : `Needs you (${count})`;

/**
 * The requests that are new since `seen`: each is announced once, by the agent's key and the
 * request, so an answered one that comes back as a new request is announced again.
 */
export function newlyWaiting(
  seen: ReadonlySet<string>,
  waiting: ReadonlyArray<WaitingAgent>,
): { readonly fresh: ReadonlyArray<WaitingAgent>; readonly seen: ReadonlySet<string> } {
  const now = new Set(waiting.map((agent) => `${agent.key}\n${agent.requestId}`));
  return {
    fresh: waiting.filter((agent) => !seen.has(`${agent.key}\n${agent.requestId}`)),
    seen: now,
  };
}

/**
 * The board a waiting agent is on, among its computer's threads: the thread itself when it keeps a
 * board, else the board whose boxes list it. Null when no board on that computer has it.
 */
export function waitingAgentBoard(
  threads: ReadonlyArray<
    Pick<
      OrchestrationV2ThreadShell,
      "id" | "archivedAt" | "guestShared" | "hasRoomBoard" | "boardBoxThreadIds"
    >
  >,
  threadId: ThreadId,
): ThreadId | null {
  const own = threads.find((thread) => thread.id === threadId);
  if (own !== undefined && (own.guestShared === true || own.hasRoomBoard === true)) return own.id;
  return (
    threads.find(
      (thread) => thread.archivedAt === null && thread.boardBoxThreadIds?.includes(threadId),
    )?.id ?? null
  );
}
