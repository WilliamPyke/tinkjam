import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { Link, useRouter } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronUpIcon, MessageSquareIcon, SquarePenIcon } from "lucide-react";
import { memo, useState } from "react";

import { useBoardAccount } from "~/guest/boardAccount";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useGuestOnly, useHasComputer } from "~/state/environments";
import { buildThreadRouteParams } from "~/threadRoutes";

import { openConnectComputer } from "../ConnectComputerDialog";
import { Button } from "../ui/button";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SidebarLabel } from "./BoardsSection";
import { startNewChat } from "./newChat";
import { hasUnlistedChats, privateChats } from "./privateChats.logic";

// A short list keeps the boards in view; the rest open in place.
const RECENT_CHATS = 8;

const quietRowClassName =
  "flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/**
 * Simple's private chats with the person's own agent, below the boards: the newest few, the rest
 * on request, and a new one. Without a computer, the way to connect one. Guests see nothing.
 */
export const ChatsSection = memo(function ChatsSection({
  threads,
  delegatedUnderParent,
  activeThreadKey,
}: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly activeThreadKey: string | null;
}) {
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
          Connect your computer to chat with your agent
        </button>
      </div>
    );
  }

  const newChat = () => {
    closeMobile();
    void startNewChat(router, handleNewThread);
  };
  const chats = privateChats(threads, delegatedUnderParent);
  const keyOf = (chat: EnvironmentThreadShell) =>
    scopedThreadKey(scopeThreadRef(chat.environmentId, chat.id));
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
              <SquarePenIcon />
            </TooltipTrigger>
            <TooltipPopup side="right">New chat</TooltipPopup>
          </Tooltip>
        }
      >
        Chats
      </SidebarLabel>
      <SidebarMenu data-sidebar-chat-list>
        {chats.length === 0 ? (
          <SidebarMenuItem>
            <SidebarMenuButton size="nav" variant="nav" onClick={newChat}>
              <SquarePenIcon aria-hidden />
              <span className="min-w-0 truncate">New chat</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ) : null}
        {shown.map((chat) => {
          const key = keyOf(chat);
          const active = key === activeThreadKey;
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
                <MessageSquareIcon aria-hidden />
                {/* The engine names an untitled one "New thread"; here it is a chat. */}
                <span className="min-w-0 truncate">
                  {chat.title === "New thread" ? "New chat" : chat.title}
                </span>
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
                <ChevronUpIcon aria-hidden className="size-4 shrink-0" />
              ) : (
                <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
              )}
              {expanded ? "Show fewer" : `Show ${hiddenCount} more`}
            </button>
          </SidebarMenuItem>
        ) : null}
      </SidebarMenu>
      {hasUnlistedChats(threads) ? (
        <p
          className="px-2.5 py-1.5 text-xs text-pretty text-sidebar-muted-foreground"
          data-sidebar-chats-update
        >
          Update Tinkjam Sync on your computer to list all your chats here.
        </p>
      ) : null}
    </div>
  );
});
