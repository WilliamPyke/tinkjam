import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";

export interface ChatFileChange {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}

/**
 * Every file the chat's agent changed, newest change first, with the lines it added and removed
 * across the whole chat. `count` can be more than `files` when a step listed only some of its files.
 */
export function chatFilesChanged(
  summaries: ReadonlyArray<
    Pick<ThreadCheckpointSummary, "files" | "status"> &
      Partial<Pick<ThreadCheckpointSummary, "filesTotal">>
  >,
): { readonly files: ReadonlyArray<ChatFileChange>; readonly count: number } {
  const byPath = new Map<string, ChatFileChange>();
  let unlisted = 0;
  for (let index = summaries.length - 1; index >= 0; index--) {
    const summary = summaries[index]!;
    if (summary.status !== "ready") continue;
    for (const file of summary.files) {
      const seen = byPath.get(file.path);
      byPath.set(file.path, {
        path: file.path,
        additions: (seen?.additions ?? 0) + file.additions,
        deletions: (seen?.deletions ?? 0) + file.deletions,
      });
    }
    unlisted += Math.max(0, (summary.filesTotal?.count ?? 0) - summary.files.length);
  }
  const files = [...byPath.values()];
  return { files, count: files.length + unlisted };
}

/** A file's name with the folder it sits in, which is as much as the panel's width holds. */
export function shortFilePath(path: string): string {
  const parts = path.split(/[\\/]/).filter((part) => part !== "");
  return parts.slice(-2).join("/");
}

interface BoardCandidate {
  readonly environmentId: string;
  readonly id: string;
  readonly title: string;
  readonly boardBoxThreadIds?: ReadonlyArray<string> | undefined;
}

/** The person's own boards that hold this chat in an agent box. */
export function boardsHoldingChat<T extends BoardCandidate>(
  chat: { readonly environmentId: string; readonly threadId: string },
  threads: ReadonlyArray<T>,
): ReadonlyArray<T> {
  return threads.filter(
    (thread) =>
      thread.environmentId === chat.environmentId &&
      thread.id !== chat.threadId &&
      (thread.boardBoxThreadIds ?? []).includes(chat.threadId),
  );
}
