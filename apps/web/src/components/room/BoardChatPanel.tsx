import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ExternalLinkIcon, MessagesSquareIcon, XIcon } from "lucide-react";
import { lazy, Suspense, type ReactNode } from "react";

import { useDiffPanelStore } from "~/diffPanelStore";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import type { SideChatParentPanel } from "~/lib/sideChatPane";
import { useRightPanelStore } from "~/rightPanelStore";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BOARD_TITLE_BAR_CLASS } from "./BoardChrome";

const ChatView = lazy(() => import("../ChatView"));

/**
 * A conversation on this person's own computer, inside the board page: its own chat, with its
 * composer, approvals, stop and model picker. Beside the board it has a title bar; the Code view
 * names the agent itself. It is the only chat of that conversation mounted while the board is open.
 */
export function BoardConversation({
  environmentId,
  threadId,
  onPopOut,
  header,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** Opens the conversation on its own page, where a diff or a command it names is shown. */
  readonly onPopOut: () => void;
  readonly header?: ReactNode;
}) {
  const threadRef = scopeThreadRef(environmentId, threadId);
  const { copyToClipboard } = useCopyToClipboard({
    target: "command",
    onCopy: () =>
      toastManager.add({
        type: "info",
        title: "Command copied",
        description: "Open the full chat to run it there.",
      }),
  });
  // The board has no diff panel or terminal of its own: a diff opens in the full thread.
  const parentPanel: SideChatParentPanel = {
    openToolDiff: (target) => {
      useDiffPanelStore.getState().selectToolCall(threadRef, target);
      useRightPanelStore.getState().open(threadRef, "diff");
      onPopOut();
    },
    runShellCommand: (command) => copyToClipboard(command, undefined),
  };
  return (
    // Marked as an embedded chat, so the chat's shortcuts answer only while focus is inside it.
    // The chat's marks for each turn, down its side, are noise beside a board.
    <div
      data-side-chat-pane
      className="flex h-full min-h-0 flex-col [&_[data-timeline-minimap]]:hidden"
    >
      {header}
      <Suspense
        fallback={
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Opening the conversation…
          </p>
        }
      >
        <ChatView
          key={scopedThreadKey(threadRef)}
          environmentId={environmentId}
          threadId={threadId}
          routeKind="server"
          embedded={parentPanel}
        />
      </Suspense>
    </div>
  );
}

/** A conversation beside the board, under a bar that names it, pops it out and closes it. */
export function BoardChatPanel({
  environmentId,
  threadId,
  title,
  onClose,
  onPopOut,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly onClose: () => void;
  readonly onPopOut: () => void;
}) {
  return (
    <BoardConversation
      environmentId={environmentId}
      threadId={threadId}
      onPopOut={onPopOut}
      header={
        <div className={cn(BOARD_TITLE_BAR_CLASS, "gap-1 pe-1")}>
          <MessagesSquareIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="ms-1 min-w-0 flex-1 truncate font-semibold">{title}</span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Open the full chat"
                  onClick={onPopOut}
                />
              }
            >
              <ExternalLinkIcon />
            </TooltipTrigger>
            <TooltipPopup side="bottom">Open the full chat</TooltipPopup>
          </Tooltip>
          <Button variant="ghost" size="icon-xs" aria-label="Close conversation" onClick={onClose}>
            <XIcon />
          </Button>
        </div>
      }
    />
  );
}

/**
 * The panel beside the board when it has no conversation to show, saying why. With `startIn`, the
 * board puts the box's prompt box at its foot, where the first message starts the conversation.
 */
export function BoardChatPanelNote({
  title,
  onClose,
  children,
  startIn,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly startIn?: ((slot: HTMLDivElement | null) => void) | undefined;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn(BOARD_TITLE_BAR_CLASS, "gap-1 pe-1")}>
        <MessagesSquareIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="ms-1 min-w-0 flex-1 truncate font-semibold">{title}</span>
        <Button variant="ghost" size="icon-xs" aria-label="Close conversation" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <p className="flex-1 p-4 text-sm text-muted-foreground">{children}</p>
      {startIn === undefined ? null : <div ref={startIn} className="p-3" data-panel-start />}
    </div>
  );
}
