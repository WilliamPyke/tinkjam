import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { AnyRouter } from "@tanstack/react-router";

import { openCommandPalette } from "~/commandPaletteBus";
import { useComposerDraftStore } from "~/composerDraftStore";
import type { NewThreadHandler } from "~/hooks/useHandleNewThread";
import { readDelegatedUnderParent, readProjects, readThreadShells } from "~/state/entities";
import { resolveThreadRouteTarget } from "~/threadRoutes";

import { newChatProjectRef, sidebarChats } from "./privateChats.logic";

/**
 * Simple's New chat, from the sidebar, the command menu and the shortcut alike. Read when pressed,
 * so it costs nothing until then. With no folder to go by, the folder picker asks.
 */
export async function startNewChat(
  router: AnyRouter,
  handleNewThread: NewThreadHandler,
): Promise<void> {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  const draft =
    target?.kind === "draft"
      ? useComposerDraftStore.getState().getDraftSession(target.draftId)
      : null;
  const projectRef = newChatProjectRef({
    openThread: target?.kind === "server" ? target.threadRef : null,
    openDraftProject: draft === null ? null : scopeProjectRef(draft.environmentId, draft.projectId),
    chats: sidebarChats(readThreadShells(), readDelegatedUnderParent()).map(({ thread }) => thread),
    projects: readProjects(),
  });
  if (projectRef === null) {
    openCommandPalette({ open: "new-thread-in" });
    return;
  }
  await handleNewThread(projectRef);
}
