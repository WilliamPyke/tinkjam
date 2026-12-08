import { useAtomValue } from "@effect/atom-react";
import { isGuestEnvironment, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LayoutGridIcon, PlusIcon, SearchIcon } from "lucide-react";

import { openCommandPalette } from "~/commandPaletteBus";
import { sharedThreadLocationOf } from "~/guest/boardAddress";
import { guestShareLocation } from "~/guest/guestShares";
import { openListedBoard, useWorkspaceScope } from "~/guest/workspaces";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { boardPaint, boardsInScope, sortHomeBoards } from "../boards/boardsHome.logic";
import { useListedBoards } from "../boards/homeFocus";
import { InboxBell } from "../boards/InboxBell";
import { MyTasks } from "../boards/MyTasks";
import { useNewBoardWaiting, useStartNewBoard } from "../boards/newBoard";
import { JoinedBoardMenu } from "../boards/removeJoinedBoard";
import { roomBoardLocation } from "../room/roomBoardNavigation";
import { paintSwatchClassName } from "../room/RoomNoteColor";
import { Button } from "../ui/button";
import { Kbd, KbdGroup } from "../ui/kbd";
import { Spinner } from "../ui/spinner";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardOutline, BoardOutlineToggle, useExpandedBoards } from "./BoardOutline";

// Kept short: the section sits above the chats, which keep the rest of the height.
const RECENT_BOARDS = 5;

/** A quiet label over a group of rows, with an optional action at its end. */
export function SidebarLabel({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="mt-3.5 flex h-6.5 items-center justify-between ps-2 pe-0.5">
      <p className="text-xs font-medium text-faint">{children}</p>
      {action}
    </div>
  );
}

/** The link that opens a listed board: its own address, or a session first for one only the account lists. */
type RecentBoard = ReturnType<typeof useRecentBoards>[number];

export function boardLinkElement(board: RecentBoard, navigate: ReturnType<typeof useNavigate>) {
  if (board.kind === "own") {
    return (
      <Link
        {...roomBoardLocation(
          scopeThreadRef(EnvironmentId.make(board.environmentId), ThreadId.make(board.threadId)),
        )}
      />
    );
  }
  return (
    <Link
      {...sharedThreadLocationOf(board, board.cloud)}
      {...(board.remote
        ? {
            // Only the account lists it: a session here first, as the same person.
            onClick: (event) => {
              event.preventDefault();
              void openListedBoard(board).then((opened) => {
                if (typeof opened === "string") {
                  toastManager.add({ type: "error", title: opened });
                  return;
                }
                void navigate(guestShareLocation(opened));
              });
            },
          }
        : {})}
    />
  );
}

/** The key of the board the address shows, if it shows one. */
export function useOpenBoardId() {
  return useParams({
    strict: false,
    select: (params) =>
      params.roomThreadId ??
      (isGuestEnvironment(params.environmentId) ? params.threadId : null) ??
      null,
  });
}

/** The boards most recently open in the workspace the brand row's switcher shows. */
export function useRecentBoards() {
  const boards = useListedBoards();
  const scope = useWorkspaceScope();
  return sortHomeBoards(boardsInScope(boards, scope), "recent")
    .slice(0, RECENT_BOARDS)
    .filter((board) => board.kind !== "team");
}

/** The keys of a shortcut, each on its own key cap: "Ctrl+K" is Ctrl and K. */
const shortcutKeys = (label: string) => label.split("+").filter((key) => key !== "");

/**
 * The way around the boards: search, the boards home, tasks and the inbox, the boards most
 * recently open in the workspace the brand row's switcher shows, and a new one.
 */
export function BoardsSection({ canStart }: { readonly canStart: boolean }) {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const startNewBoard = useStartNewBoard();
  const waiting = useNewBoardWaiting();
  const expandedBoards = useExpandedBoards();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const searchShortcut = shortcutLabelForCommand(keybindings, "commandPalette.toggle");
  const atHome = useLocation({ select: (location) => location.pathname === "/" });
  const openBoard = useOpenBoardId();
  // The brand row's workspace decides which boards these are.
  const recent = useRecentBoards();
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  return (
    <div aria-label="Boards" role="group" className="flex flex-col pb-1" data-sidebar-boards>
      <button
        type="button"
        className="mb-2 flex h-7.5 w-full items-center gap-1.5 rounded-md bg-sunken ps-2 pe-1.5 text-ui-sm text-faint ring-1 ring-inset ring-sidebar-border outline-none transition-colors pointer-coarse:h-10 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={() => {
          closeMobile();
          openCommandPalette();
        }}
        data-sidebar-search
      >
        <SearchIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-start">Search</span>
        {searchShortcut === null ? null : (
          <KbdGroup className="pointer-coarse:hidden">
            {shortcutKeys(searchShortcut).map((key) => (
              <Kbd key={key}>{key}</Kbd>
            ))}
          </KbdGroup>
        )}
      </button>
      <SidebarMenu spacing="tight">
        <SidebarMenuItem>
          <SidebarMenuButton
            size="nav"
            variant="nav"
            isActive={atHome}
            aria-current={atHome ? "page" : undefined}
            render={<Link to="/" />}
            onClick={closeMobile}
            data-sidebar-all-boards
          >
            <LayoutGridIcon aria-hidden />
            <span className="min-w-0 truncate">Boards</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <InboxBell presentation="sidebar" />
        <MyTasks presentation="sidebar" />
      </SidebarMenu>
      {recent.length === 0 && !canStart ? null : (
        <SidebarLabel
          action={
            canStart ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label="New board"
                      disabled={waiting}
                      aria-busy={waiting || undefined}
                      onClick={() => void startNewBoard()}
                      data-sidebar-new-board
                    />
                  }
                >
                  {waiting ? <Spinner aria-hidden /> : <PlusIcon />}
                </TooltipTrigger>
                <TooltipPopup side="right">New board</TooltipPopup>
              </Tooltip>
            ) : undefined
          }
        >
          Boards
        </SidebarLabel>
      )}
      {recent.length === 0 && canStart ? (
        <p className="flex h-7 items-center px-2 text-ui-sm text-faint" data-sidebar-no-boards>
          No boards yet
        </p>
      ) : null}
      <SidebarMenu spacing="tight" data-sidebar-recent>
        {recent.map((board) => (
          <SidebarMenuItem
            key={board.key}
            data-expanded={expandedBoards.includes(board.key) ? "" : undefined}
          >
            <SidebarMenuButton
              size="nav"
              variant="nav"
              isActive={openBoard === board.threadId}
              aria-current={openBoard === board.threadId ? "page" : undefined}
              onClick={closeMobile}
              render={boardLinkElement(board, navigate)}
            >
              {/* The outline's chevron takes the board's mark's place whenever it shows. */}
              <span
                aria-hidden
                className="grid size-4 shrink-0 place-items-center group-hover/menu-item:invisible group-focus-within/menu-item:invisible group-data-[expanded]/menu-item:invisible pointer-coarse:invisible"
              >
                <span
                  className={cn(
                    "size-2.25 rounded-xs ring-1 ring-inset ring-board-ring-strong",
                    paintSwatchClassName(
                      boardPaint(board.kind === "joined" ? board : { key: board.key }),
                    ),
                  )}
                />
              </span>
              <span className="min-w-0 truncate">{board.title}</span>
            </SidebarMenuButton>
            {/* Over the mark, in the row itself: the item grows once its outline is open. */}
            <div className="absolute start-[calc(var(--sidebar-row-content-inset)-2px)] top-0 flex h-7 items-center opacity-0 group-hover/menu-item:opacity-100 group-focus-within/menu-item:opacity-100 group-data-[expanded]/menu-item:opacity-100 pointer-coarse:h-10 pointer-coarse:opacity-100">
              <BoardOutlineToggle board={board} expanded={expandedBoards.includes(board.key)} />
            </div>
            {board.kind === "joined" ? (
              <div className="absolute end-1 top-0 flex h-7 items-center opacity-0 group-hover/menu-item:opacity-100 has-[[data-popup-open]]:opacity-100 focus-within:opacity-100 pointer-coarse:h-10">
                <JoinedBoardMenu board={board} size="icon-micro" variant="ghost-muted" />
              </div>
            ) : null}
            {expandedBoards.includes(board.key) ? (
              <BoardOutline board={board} open={openBoard === board.threadId} />
            ) : null}
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </div>
  );
}
