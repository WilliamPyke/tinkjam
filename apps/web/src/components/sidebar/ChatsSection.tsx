import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  LayoutGridIcon,
  MessageSquareIcon,
  PlusIcon,
} from "lucide-react";
import { memo, useState } from "react";

import { useBoardAccount } from "~/guest/boardAccount";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useNowMinute } from "~/hooks/useNowMinute";
import { useGuestOnly, useHasComputer } from "~/state/environments";
import { shownChatTitle } from "~/shellMode.logic";
import { buildThreadRouteParams } from "~/threadRoutes";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { openConnectComputer } from "../ConnectComputerDialog";
import { Button } from "../ui/button";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SidebarLabel } from "./BoardsSection";
import { startNewChat } from "./newChat";
import { chatActivityAt, chatTimeLabel, sidebarChats } from "./privateChats.logic";
import type { SidebarProviderEntry } from "./SidebarThreadRow";

// A short list keeps the boards in view; the rest open in place.
const RECENT_CHATS = 8;

const quietRowClassName =
  "flex min-h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-ui-sm text-faint outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/**
 * Simple's chats with the person's own agent, below the boards, with their agents on boards marked:
 * the newest few, the rest on request, and a new one. Without a computer, the way to connect one.
 * Guests see nothing.
 */
export const ChatsSection = memo(function ChatsSection({
  threads,
  delegatedUnderParent,
  activeThreadKey,
  providerEntriesByEnvironment,
}: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly activeThreadKey: string | null;
  /** Each computer's agents, so a chat's row wears its agent's mark. */
  readonly providerEntriesByEnvironment: ReadonlyMap<
    string,
    ReadonlyMap<string, SidebarProviderEntry>
  >;
}) {
  const nowMs = Date.parse(`${useNowMinute()}:00.000Z`);
  const router = useRouter();
  const handleNewThread = useNewThreadHandler();
  const { isMobile, setOpenMobile } = useSidebar();
  const guestOnly = useGuestOnly();
  const account = useBoardAccount();
  const hasComputer = useHasComputer();
  const [expanded, setExpanded] = useState(false);
  // Opening any board makes a browser look like a guest's; signed in, it is the person's own.
  if (guestOnly && account.status !== "signed-in") return null;
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  if (!hasComputer) {
    return (
      <div aria-label="Chats" role="group" className="flex flex-col" data-sidebar-chats>
        <SidebarLabel>Chats</SidebarLabel>
        <button
          type="button"
          className={quietRowClassName}
          onClick={() => {
            closeMobile();
            openConnectComputer();
          }}
          data-sidebar-chats-connect
        >
          Connect a computer to chat with your agent
        </button>
      </div>
    );
  }

  const newChat = () => {
    closeMobile();
    void startNewChat(router, handleNewThread);
  };
  const chats = sidebarChats(threads, delegatedUnderParent);
  const keyOf = ({ thread }: { readonly thread: EnvironmentThreadShell }) =>
    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
  const hiddenCount = Math.max(0, chats.length - RECENT_CHATS);
  const shown = expanded
    ? chats
    : chats.filter((chat, index) => index < RECENT_CHATS || keyOf(chat) === activeThreadKey);

  return (
    <div aria-label="Chats" role="group" className="flex flex-col" data-sidebar-chats>
      <SidebarLabel
        action={
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label="New chat"
                  onClick={newChat}
                  data-sidebar-new-chat
                />
              }
            >
              <PlusIcon />
            </TooltipTrigger>
            <TooltipPopup side="right">New chat</TooltipPopup>
          </Tooltip>
        }
      >
        Chats
      </SidebarLabel>
      <SidebarMenu spacing="tight" data-sidebar-chat-list>
        {chats.length === 0 ? (
          <SidebarMenuItem>
            <p className="flex h-7 items-center px-2 text-ui-sm text-faint" data-sidebar-no-chats>
              No chats yet
            </p>
          </SidebarMenuItem>
        ) : null}
        {shown.map((entry) => {
          const chat = entry.thread;
          const key = keyOf(entry);
          const active = key === activeThreadKey;
          const agent =
            providerEntriesByEnvironment.get(chat.environmentId)?.get(chat.providerInstanceId) ??
            null;
          return (
            <SidebarMenuItem key={key}>
              <SidebarMenuButton
                size="nav"
                variant="nav"
                isActive={active}
                aria-current={active ? "page" : undefined}
                onClick={closeMobile}
                render={
                  <Link
                    to="/$environmentId/$threadId"
                    params={buildThreadRouteParams(scopeThreadRef(chat.environmentId, chat.id))}
                  />
                }
                data-sidebar-chat={key}
              >
                {agent === null ? (
                  <MessageSquareIcon aria-hidden />
                ) : (
                  <span aria-hidden className="grid size-4 shrink-0 place-items-center">
                    <ProviderInstanceIcon
                      driverKind={agent.driverKind}
                      displayName={agent.displayName}
                      acpRegistryAgentId={agent.acpRegistryAgentId}
                      acpRegistryIconUrl={agent.acpRegistryIconUrl}
                      showBadge={false}
                      iconClassName="size-3"
                    />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">
                  {shownChatTitle(chat.title, "simple")}
                </span>
                {entry.onBoard ? (
                  <>
                    <LayoutGridIcon aria-hidden className="size-3 shrink-0 text-faint" />
                    <span className="sr-only">, an agent on a board</span>
                  </>
                ) : null}
                <time
                  dateTime={chatActivityAt(chat)}
                  className="ms-auto shrink-0 font-mono text-3xs font-normal text-faint"
                >
                  {chatTimeLabel(chatActivityAt(chat), nowMs)}
                </time>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
        {hiddenCount > 0 ? (
          <SidebarMenuItem>
            <button
              type="button"
              className={quietRowClassName}
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              data-sidebar-chats-more
            >
              {expanded ? (
                <ChevronUpIcon aria-hidden className="size-3.5 shrink-0" />
              ) : (
                <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" />
              )}
              {expanded ? "Show fewer" : `Show ${hiddenCount} more`}
            </button>
          </SidebarMenuItem>
        ) : null}
      </SidebarMenu>
    </div>
  );
});
