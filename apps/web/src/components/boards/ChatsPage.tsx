import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useAtomValue } from "@effect/atom-react";
import { Link, useRouter } from "@tanstack/react-router";
import { LayoutGridIcon, MessageSquareIcon, MonitorIcon, SquarePenIcon } from "lucide-react";

import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useNowMinute } from "~/hooks/useNowMinute";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { shownChatTitle } from "~/shellMode.logic";
import { useDelegatedUnderParent, useQuietThreadShells } from "~/state/entities";
import { useHasComputer } from "~/state/environments";
import { buildThreadRouteParams } from "~/threadRoutes";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { openConnectComputer } from "../ConnectComputerDialog";
import { PageTopBar } from "../PageTopBar";
import { startNewChat } from "../sidebar/newChat";
import { chatActivityAt, chatTimeLabel, sidebarChats } from "../sidebar/privateChats.logic";
import { sidebarProviderEntriesAtom } from "../Sidebar";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";

/**
 * Every private chat with the person's own agent, newest first, with their agents on boards
 * marked; the sidebar keeps only the newest few. Without a computer, the way to connect one.
 */
export function ChatsPage() {
  const router = useRouter();
  const handleNewThread = useNewThreadHandler();
  const hasComputer = useHasComputer();
  const chats = sidebarChats(useQuietThreadShells(), useDelegatedUnderParent());
  const agents = useAtomValue(sidebarProviderEntriesAtom);
  const nowMs = Date.parse(`${useNowMinute()}:00.000Z`);
  const newChat = () => void startNewChat(router, handleNewThread);

  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, "Chats")}
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden"
      data-chats-page
    >
      <PageTopBar
        title="Chats"
        meta={
          hasComputer && chats.length > 0
            ? `${chats.length} ${chats.length === 1 ? "chat" : "chats"}`
            : "Private, between you and your agent"
        }
      >
        {hasComputer ? (
          <Button size="xs" variant="outline" onClick={newChat}>
            <SquarePenIcon />
            New chat
          </Button>
        ) : null}
      </PageTopBar>
      {!hasComputer ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 pb-20 text-center">
          <span className="grid size-10 place-items-center rounded-lg bg-card text-muted-foreground ring-1 ring-rule ring-inset">
            <MonitorIcon aria-hidden className="size-4" />
          </span>
          <h2 className="text-ui-md font-medium text-foreground text-balance">
            Connect your computer to chat with your agent
          </h2>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={openConnectComputer}>
              Connect a computer
            </Button>
          </div>
        </div>
      ) : (
        <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-y-none">
          <div className="mx-auto flex w-full max-w-190 flex-col gap-5 px-4 pt-5 pb-10">
            {chats.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-16 text-center">
                <p className="text-ui-sm text-quiet" data-chats-empty>
                  No chats yet
                </p>
                <Button size="sm" onClick={newChat}>
                  New chat
                </Button>
              </div>
            ) : (
              <ul
                className="flex flex-col divide-y divide-rule overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-rule"
                data-chats-list
              >
                {chats.map(({ thread: chat, onBoard }) => {
                  const ref = scopeThreadRef(chat.environmentId, chat.id);
                  const agent =
                    agents.get(chat.environmentId)?.get(chat.providerInstanceId) ?? null;
                  return (
                    <li key={scopedThreadKey(ref)}>
                      <Link
                        to="/$environmentId/$threadId"
                        params={buildThreadRouteParams(ref)}
                        className="flex min-w-0 items-center gap-3 px-4 py-3 outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        data-chats-row
                      >
                        <span
                          aria-hidden
                          className="grid size-4 shrink-0 place-items-center text-muted-foreground"
                        >
                          {agent === null ? (
                            <MessageSquareIcon className="size-3.5" />
                          ) : (
                            <ProviderInstanceIcon
                              driverKind={agent.driverKind}
                              displayName={agent.displayName}
                              acpRegistryAgentId={agent.acpRegistryAgentId}
                              acpRegistryIconUrl={agent.acpRegistryIconUrl}
                              showBadge={false}
                              iconClassName="size-3.5"
                            />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-ui-sm text-foreground">
                          {shownChatTitle(chat.title, "simple")}
                        </span>
                        {onBoard ? (
                          <span className="flex shrink-0 items-center gap-1 text-2xs text-faint">
                            <LayoutGridIcon aria-hidden className="size-3" />
                            On a board
                          </span>
                        ) : null}
                        <time
                          dateTime={chatActivityAt(chat)}
                          className="w-10 shrink-0 text-end font-mono text-2xs text-faint"
                        >
                          {chatTimeLabel(chatActivityAt(chat), nowMs)}
                        </time>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </SidebarInset>
  );
}
