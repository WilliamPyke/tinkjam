import { useAtomValue } from "@effect/atom-react";
import { isGuestEnvironment } from "@t3tools/client-runtime/environment";
import { Link, useLocation, useNavigate, useParams, useRouter } from "@tanstack/react-router";
import {
  InboxIcon,
  LaptopIcon,
  LayoutGridIcon,
  MessageSquareIcon,
  PanelLeftIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { boardAccountsEnabled, useBoardAccount } from "~/guest/boardAccount";
import { useInboxCount } from "~/guest/inbox";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { useShellMode } from "~/shellMode";
import { useQuietThreadShells } from "~/state/entities";
import { useGuestOnly, useHasComputer } from "~/state/environments";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { boardPaint } from "../boards/boardsHome.logic";
import { BoardsAccount } from "../boards/BoardsAccount";
import { waitingAgents } from "../boards/waitingAgents.logic";
import { openConnectComputer } from "../ConnectComputerDialog";
import { paintSwatchClassName } from "../room/RoomNoteColor";
import { TinkjamMark } from "../TinkjamLogo";
import { useSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { boardLinkElement, useOpenBoardId, useRecentBoards } from "./BoardsSection";
import { startNewChat } from "./newChat";
import { useSidebarComputer } from "./SidebarChrome";

const tileClassName =
  "relative grid h-8 w-8.5 shrink-0 cursor-pointer place-items-center rounded-md text-quiet outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[active=true]:bg-sidebar-row-selected data-[active=true]:text-sidebar-foreground data-[active=true]:ring-1 data-[active=true]:ring-inset data-[active=true]:ring-sidebar-border [&>svg]:size-4";

/** One square of the rail: what it is called shows beside it on hover and to a screen reader. */
function RailTile({
  label,
  hint,
  active = false,
  render,
  children,
  ...props
}: {
  readonly label: string;
  /** What the tooltip says when it is more than the name, such as a shortcut. */
  readonly hint?: string;
  readonly active?: boolean;
  readonly render: ReactElement<ComponentProps<"a"> | ComponentProps<"button">>;
  readonly children: ReactNode;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={cloneElement(render, {
          className: tileClassName,
          "aria-label": label,
          "aria-current": active ? "page" : undefined,
        })}
        data-active={active}
        {...props}
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="right">{hint ?? label}</TooltipPopup>
    </Tooltip>
  );
}

const Rule = () => <hr aria-hidden className="my-2 h-px w-5 shrink-0 border-0 bg-sidebar-border" />;

/**
 * The sidebar folded to a strip of icons on a desktop window: the same places as the open
 * sidebar, each named on hover. The Inbox count is yellow only while an agent waits.
 */
export default function SidebarFoldedRail() {
  const { toggleSidebar } = useSidebar();
  const router = useRouter();
  const navigate = useNavigate();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const pathname = useLocation({ select: (location) => location.pathname });
  const simple = useShellMode() === "simple";
  const signedIn = useBoardAccount().status === "signed-in";
  const guestOnly = useGuestOnly();
  const hasComputer = useHasComputer();
  const handleNewThread = useNewThreadHandler();
  const computer = useSidebarComputer();
  const recent = useRecentBoards();
  const openBoard = useOpenBoardId();
  const atChat = useParams({
    strict: false,
    select: (params) =>
      params.draftId !== undefined ||
      (params.threadId !== undefined &&
        params.roomThreadId === undefined &&
        !isGuestEnvironment(params.environmentId)),
  });
  const waiting = waitingAgents(useQuietThreadShells()).length;
  const unreadCount = useInboxCount()?.unread ?? 0;
  const unread = signedIn ? unreadCount : 0;
  const capped = (value: number) => (value > 99 ? "99+" : String(value));
  const withShortcut = (label: string, command: "sidebar.toggle" | "commandPalette.toggle") => {
    const shortcut = shortcutLabelForCommand(keybindings, command);
    return shortcut === null ? label : `${label} (${shortcut})`;
  };
  const inboxLabel =
    waiting > 0
      ? `Inbox, ${waiting} ${waiting === 1 ? "agent waits" : "agents wait"} for you`
      : unread > 0
        ? `Inbox, ${unread} unread`
        : "Inbox";

  return (
    <nav
      aria-label="Tinkjam"
      className="hidden h-full w-13 shrink-0 flex-col items-center gap-0.5 border-r border-sidebar-border bg-sidebar pt-3 pb-2.5 md:flex"
      data-sidebar-folded-rail
    >
      <Link
        to="/"
        aria-label="Tinkjam home"
        className="mb-2 grid h-8 w-8.5 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <TinkjamMark aria-hidden className="size-5" />
      </Link>
      <RailTile
        label="Open sidebar"
        hint={withShortcut("Open sidebar", "sidebar.toggle")}
        render={<button type="button" onClick={toggleSidebar} />}
        data-rail="open"
      >
        <PanelLeftIcon aria-hidden />
      </RailTile>
      <RailTile
        label="Search"
        hint={withShortcut("Search", "commandPalette.toggle")}
        render={<button type="button" onClick={() => openCommandPalette()} />}
        data-rail="search"
      >
        <SearchIcon aria-hidden />
      </RailTile>
      <RailTile
        label="Boards"
        active={pathname === "/"}
        render={<Link to="/" />}
        data-rail="boards"
      >
        <LayoutGridIcon aria-hidden />
      </RailTile>
      <RailTile
        label={inboxLabel}
        active={pathname === "/inbox"}
        render={<Link to="/inbox" />}
        data-rail="inbox"
      >
        <InboxIcon aria-hidden />
        {waiting > 0 ? (
          <span
            aria-hidden
            className="absolute end-px top-px grid h-3.5 min-w-3.5 place-items-center rounded-sm bg-wait px-0.75 font-mono text-3xs leading-none font-semibold text-wait-ink tabular-nums ring-2 ring-sidebar"
            data-rail-waiting
          >
            {capped(waiting)}
          </span>
        ) : unread > 0 ? (
          <span
            aria-hidden
            className="absolute end-px top-px grid h-3.5 min-w-3.5 place-items-center rounded-sm bg-sunken px-0.75 font-mono text-3xs leading-none text-quiet tabular-nums ring-2 ring-sidebar"
            data-rail-unread
          >
            {capped(unread)}
          </span>
        ) : null}
      </RailTile>
      {recent.length === 0 ? null : (
        <>
          <Rule />
          <div className="flex min-h-0 flex-col items-center gap-0.5 overflow-hidden">
            {recent.map((board) => (
              <RailTile
                key={board.key}
                label={board.title}
                active={openBoard === board.threadId}
                render={boardLinkElement(board, navigate)}
                data-rail="board"
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-2.5 rounded-xs ring-1 ring-inset ring-board-ring-strong",
                    paintSwatchClassName(
                      boardPaint(board.kind === "joined" ? board : { key: board.key }),
                    ),
                  )}
                />
              </RailTile>
            ))}
          </div>
        </>
      )}
      {simple && !(guestOnly && !signedIn) ? (
        <>
          <Rule />
          <RailTile
            label={hasComputer ? "New chat" : "Connect a computer to chat with your agent"}
            active={atChat}
            render={
              <button
                type="button"
                onClick={() => {
                  if (hasComputer) void startNewChat(router, handleNewThread);
                  else openConnectComputer();
                }}
              />
            }
            data-rail="chat"
          >
            <MessageSquareIcon aria-hidden />
          </RailTile>
        </>
      ) : null}
      <div className="mt-auto flex flex-col items-center gap-0.5">
        {computer.hidden ? null : (
          <RailTile
            label={
              computer.known ? `This computer, ${computer.status}` : "No computer yet, connect one"
            }
            render={<button type="button" onClick={computer.open} />}
            data-rail="computer"
          >
            <LaptopIcon
              aria-hidden
              className={
                computer.connected
                  ? "text-success-foreground"
                  : computer.known
                    ? undefined
                    : "text-accent-text"
              }
            />
          </RailTile>
        )}
        <RailTile
          label="Settings"
          active={pathname.startsWith("/settings")}
          render={<Link to="/settings" />}
          data-rail="settings"
        >
          <SlidersHorizontalIcon aria-hidden />
        </RailTile>
        {boardAccountsEnabled() ? <BoardsAccount presentation="rail" /> : null}
      </div>
    </nav>
  );
}
