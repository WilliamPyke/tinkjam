import {
  isGuestEnvironment,
  scopeProjectRef,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { isShownUnderParent } from "@t3tools/client-runtime/state/threads";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts";

import { boardBoxThreadKeys } from "../Sidebar.logic";

type ChatCandidate = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "archivedAt"
  | "deletedAt"
  | "lineage"
  | "delegatedFrom"
  | "guestShared"
  | "hasRoomBoard"
  | "roomLinked"
  | "boardBoxThreadIds"
  | "latestUserMessageAt"
  | "latestRun"
  | "updatedAt"
  | "createdAt"
>;

/**
 * The person's own conversations with their agent, newest first: on their own computers, not
 * archived, and not a board, an agent box on a board, a subagent or a task another computer ran.
 * Only computers that say which threads are on a board list any.
 */
export function privateChats<T extends ChatCandidate>(
  threads: readonly T[],
  delegatedUnderParent: ReadonlySet<string>,
): T[] {
  const onBoards = boardBoxThreadKeys(threads);
  return threads
    .filter((thread) => {
      const ref = scopeThreadRef(thread.environmentId, thread.id);
      return (
        !isGuestEnvironment(thread.environmentId) &&
        thread.archivedAt === null &&
        thread.deletedAt === null &&
        thread.delegatedFrom === null &&
        thread.guestShared !== true &&
        thread.hasRoomBoard !== true &&
        // An older computer leaves it unsaid, so its boards' agents would list as chats.
        thread.roomLinked === false &&
        !onBoards.has(scopedThreadKey(ref)) &&
        !isShownUnderParent(ref, thread.lineage, delegatedUnderParent)
      );
    })
    .map((thread) => ({ thread, at: Date.parse(chatActivityAt(thread)) || 0 }))
    .sort((left, right) => right.at - left.at || compareIds(left.thread.id, right.thread.id))
    .map(({ thread }) => thread);
}

export function chatActivityAt(thread: ChatCandidate): string {
  return resolveThreadActivityTimestamp(thread) ?? thread.createdAt;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * When a chat last moved, short enough for the end of its row: "now", "2m" and "1h" within a
 * day, the weekday within a week, then the day and month.
 */
export function chatTimeLabel(isoDate: string, nowMs: number): string {
  const at = Date.parse(isoDate);
  if (Number.isNaN(at)) return "";
  const minutes = Math.floor(Math.max(0, nowMs - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  const date = new Date(at);
  if (minutes < 7 * 24 * 60) return WEEKDAYS[date.getDay()]!;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Where a new chat starts: the open chat's folder, else the newest chat's, else the person's one
 * folder. Null when that leaves a choice to make, or no folder of their own.
 */
export function newChatProjectRef(input: {
  readonly openThread: ScopedThreadRef | null;
  readonly openDraftProject: ScopedProjectRef | null;
  readonly chats: readonly Pick<EnvironmentThreadShell, "environmentId" | "id" | "projectId">[];
  readonly projects: readonly Pick<EnvironmentProject, "environmentId" | "id" | "archivedAt">[];
}): ScopedProjectRef | null {
  const own = input.projects.filter(
    (project) => project.archivedAt == null && !isGuestEnvironment(project.environmentId),
  );
  const usable = (ref: ScopedProjectRef) =>
    own.some(
      (project) => project.environmentId === ref.environmentId && project.id === ref.projectId,
    );
  const openChat =
    input.openThread === null
      ? undefined
      : input.chats.find(
          (chat) =>
            chat.environmentId === input.openThread?.environmentId &&
            chat.id === input.openThread.threadId,
        );
  const candidates = [
    ...(openChat === undefined
      ? []
      : [scopeProjectRef(openChat.environmentId, openChat.projectId)]),
    ...(input.openDraftProject === null ? [] : [input.openDraftProject]),
    ...input.chats.map((chat) => scopeProjectRef(chat.environmentId, chat.projectId)),
  ];
  const chosen = candidates.find(usable);
  if (chosen !== undefined) return chosen;
  const [only] = own;
  return own.length === 1 && only !== undefined
    ? scopeProjectRef(only.environmentId, only.id)
    : null;
}

/** Whether one of the person's computers is too old to say which of its threads are chats. */
export function hasUnlistedChats(
  threads: readonly Pick<EnvironmentThreadShell, "environmentId" | "roomLinked" | "archivedAt">[],
): boolean {
  return threads.some(
    (thread) =>
      !isGuestEnvironment(thread.environmentId) &&
      thread.archivedAt === null &&
      thread.roomLinked === undefined,
  );
}
