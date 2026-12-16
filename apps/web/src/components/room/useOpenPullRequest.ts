import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useProject, useThreadShell } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { useGitStackedAction, useSourceControlActionRunning } from "~/state/sourceControlActions";
import { vcsEnvironment } from "~/state/vcs";

import { resolveQuickAction } from "../GitActionsControl.logic";
import { toastManager } from "../ui/toast";

const GIT_ACTIONS = ["runStackedAction", "pull", "publishRepository"] as const;

/**
 * Opening a pull request for the folder a thread of the viewer's own works in, on the computer
 * that runs it and with its sign-in. `open` is absent unless that computer would create one now.
 */
export function useOpenPullRequest(threadRef: ScopedThreadRef | null) {
  const thread = useThreadShell(threadRef);
  const project = useProject(
    threadRef === null || thread === null
      ? null
      : scopeProjectRef(threadRef.environmentId, thread.projectId),
  );
  const scope = {
    environmentId: threadRef?.environmentId ?? null,
    cwd: thread?.worktreePath ?? project?.workspaceRoot ?? null,
  };
  const { data } = useEnvironmentQuery(
    scope.environmentId === null || scope.cwd === null
      ? null
      : vcsEnvironment.status({ environmentId: scope.environmentId, input: { cwd: scope.cwd } }),
  );
  const gitStatus = data ?? null;
  const createPullRequest = useGitStackedAction(scope);
  const gitBusy = useSourceControlActionRunning(scope, GIT_ACTIONS);
  const [opening, setOpening] = useState(false);
  const canOpen =
    threadRef !== null &&
    createPullRequest.isAllowed &&
    gitStatus !== null &&
    (opening ||
      resolveQuickAction(gitStatus, gitBusy, gitStatus.isDefaultRef, gitStatus.hasPrimaryRemote)
        .action === "create_pr");
  const open = async (threadId: ScopedThreadRef["threadId"]) => {
    setOpening(true);
    const result = await createPullRequest.run({
      actionId: randomUUID(),
      action: "create_pr",
      threadId,
    });
    setOpening(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add({
        type: "error",
        title: "Could not open the pull request",
        description: "Try again in a moment.",
      });
    }
  };
  return {
    thread,
    gitStatus,
    open: canOpen ? () => void open(threadRef.threadId) : undefined,
    opening,
  };
}
