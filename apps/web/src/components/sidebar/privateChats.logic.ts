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

/** One of the person's conversations with their agent, and whether it is an agent on a board. */
export interface SidebarChat<T> {
  readonly thread: T;
  readonly onBoard: boolean;
}

/**
 * The person's own conversations with their agent, newest first: on their own computers, not
 * archived, and not a board itself, a subagent or a task another computer ran. Their agents on
 * boards are listed too, marked, as an older computer may not say which those are.
 */
export function sidebarChats<T extends ChatCandidate>(
  threads: readonly T[],
  delegatedUnderParent: ReadonlySet<string>,
): SidebarChat<T>[] {
  const onBoards = boardBoxThreadKeys(threads);
  return threads
    .flatMap((thread) => {
      const ref = scopeThreadRef(thread.environmentId, thread.id);
      const listed =
        !isGuestEnvironment(thread.environmentId) &&
        thread.archivedAt === null &&
        thread.deletedAt === null &&
        thread.delegatedFrom === null &&
        thread.guestShared !== true &&
        thread.hasRoomBoard !== true &&
        !isShownUnderParent(ref, thread.lineage, delegatedUnderParent);
      if (!listed) return [];
      const onBoard = thread.roomLinked === true || onBoards.has(scopedThreadKey(ref));
      return [{ thread, onBoard, at: Date.parse(chatActivityAt(thread)) || 0 }];
    })
    .sort((left, right) => right.at - left.at || compareIds(left.thread.id, right.thread.id))
    .map(({ thread, onBoard }) => ({ thread, onBoard }));
}

function chatActivityAt(thread: ChatCandidate): string {
  return resolveThreadActivityTimestamp(thread) ?? thread.createdAt;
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
