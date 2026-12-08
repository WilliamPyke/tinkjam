import { isGuestEnvironment } from "@t3tools/client-runtime/environment";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChartNoAxesColumnIcon,
  LaptopIcon,
  MegaphoneIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { memo } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";

import { useAtomValue } from "@effect/atom-react";
import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { shortcutLabelForCommand } from "../../keybindings";
import {
  navigateHistory,
  useCanNavigateHistory,
  type HistoryDirection,
} from "../../navigationHistory";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { cn } from "../../lib/utils";
import { useShellMode } from "../../shellMode";
import {
  useEnvironments,
  useHasComputer,
  usePrimaryEnvironment,
  usePullRequestsSupported,
} from "../../state/environments";
import { boardAccountsEnabled } from "../../guest/boardAccount";
import { setWorkspaceScope } from "../../guest/workspaces";
import { BoardsAccount } from "../boards/BoardsAccount";
import { WorkspaceSwitcher } from "../boards/Workspaces";
import { useBeforeFirstBoard } from "../boards/homeFocus";
import { openConnectComputer } from "../ConnectComputerDialog";
import { TinkjamMark, TinkjamWord } from "../TinkjamLogo";
import {
  resolveEnvironmentIdentificationPillLabel,
  resolveSidebarStageBackdropVariant,
  SidebarStageBackdrop,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { sidebarUtilityRows } from "../Sidebar.logic";
import { isSidebarUtilityPage, useNavigateToMainApp } from "./mainAppLocation";
import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";
import { SidebarUpdateArchitectureWarning, SidebarUpdatePill } from "./SidebarUpdatePill";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { useWhatsNewSeen } from "~/whatsNew";
import { observeResize } from "~/lib/observeResize";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
}: {
  isElectron: boolean;
}) {
  const stageLabel = useEnvironmentStageLabel();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const backdropVariant = resolveSidebarStageBackdropVariant(
    stageLabel,
    environmentIdentificationMode,
  );
  const pillLabel =
    environmentIdentificationMode === "pill"
      ? resolveEnvironmentIdentificationPillLabel(stageLabel)
      : null;

  return (
    <div
      className={cn(
        "relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 pr-3",
        isElectron && "drag-region",
      )}
    >
      {backdropVariant ? <SidebarStageBackdrop variant={backdropVariant} /> : null}
      <div className="relative top-[calc(var(--workspace-controls-top)-env(safe-area-inset-top))] z-10 ml-[calc(var(--workspace-controls-left)+1px-env(safe-area-inset-left))] flex shrink-0 items-center md:hidden">
        <SidebarTrigger
          variant={backdropVariant ? "media-navigation" : "ghost"}
          className="relative top-auto translate-y-0"
          aria-label="Toggle main sidebar"
        />
      </div>
      <div className="relative z-10 flex h-8 min-w-0 flex-1 items-center gap-x-2 py-0.5">
        <div className="flex min-w-0 shrink-0 items-center gap-1">
          <SidebarBrand onBackdrop={backdropVariant !== null} />
          {isElectron ? (
            <div className="hidden items-center md:flex">
              <HistoryNavigationButton direction="back" onBackdrop={backdropVariant !== null} />
              <HistoryNavigationButton direction="forward" onBackdrop={backdropVariant !== null} />
            </div>
          ) : null}
        </div>
        {pillLabel ? (
          <div className="ml-1 flex h-7 items-center">
            <Badge data-environment-identification="pill" size="sm" variant="secondary">
              {pillLabel}
            </Badge>
          </div>
        ) : null}
        <div className="ms-auto flex min-w-0 shrink items-center [-webkit-app-region:no-drag]">
          <SidebarWorkspaceSwitcher />
        </div>
      </div>
    </div>
  );
});

/** The brand row's switcher: picking a workspace shows its boards on the home. */
function SidebarWorkspaceSwitcher() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const atHome = useLocation({ select: (location) => location.pathname === "/" });
  return (
    <WorkspaceSwitcher
      onPick={(scope) => {
        setWorkspaceScope(scope);
        if (isMobile) setOpenMobile(false);
        if (!atHome) void navigate({ to: "/" });
      }}
    />
  );
}

export function SidebarBrandWidthProbe({
  isElectron,
  onWidthChange,
}: {
  isElectron: boolean;
  onWidthChange: (width: number) => void;
}) {
  const observeWidth = (probe: HTMLDivElement) => {
    return observeResize(probe, ([entry]) => {
      if (entry) onWidthChange(entry.borderBoxSize[0]?.inlineSize ?? probe.offsetWidth);
    });
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none invisible fixed top-0 left-0 flex w-max border-r border-transparent pr-3"
      ref={observeWidth}
    >
      <div className="ml-[var(--workspace-titlebar-content-left)] flex gap-1">
        <SidebarBrandMark onBackdrop={false} />
        {isElectron ? <div className="w-[calc(2*var(--workspace-titlebar-control-size))]" /> : null}
      </div>
    </div>
  );
}

function HistoryNavigationButton({
  direction,
  onBackdrop,
}: {
  direction: HistoryDirection;
  onBackdrop: boolean;
}) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const enabled = useCanNavigateHistory(direction);
  const label = direction === "back" ? "Go back" : "Go forward";
  const shortcutLabel = shortcutLabelForCommand(
    keybindings,
    direction === "back" ? "navigation.back" : "navigation.forward",
  );
  const Icon = direction === "back" ? ArrowLeftIcon : ArrowRightIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            className={cn(
              "[-webkit-app-region:no-drag]",
              onBackdrop && "relative top-auto translate-y-0",
            )}
            disabled={!enabled}
            onClick={() => navigateHistory(direction)}
            size="icon-sm"
            variant={onBackdrop ? "media-navigation" : "ghost"}
          />
        }
      >
        <Icon className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">
        {label}
        {shortcutLabel ? ` (${shortcutLabel})` : ""}
      </TooltipPopup>
    </Tooltip>
  );
}

function SidebarBrand({ onBackdrop }: { onBackdrop: boolean }) {
  return (
    <Link
      aria-label="Tinkjam home"
      className={cn(
        "relative z-10 flex h-7 w-fit min-w-0 shrink-0 items-center overflow-hidden rounded-md outline-hidden ring-ring focus-visible:ring-2 focus-visible:ring-inset md:ml-[var(--workspace-titlebar-content-left)]",
        onBackdrop ? "text-white" : "text-foreground",
      )}
      to="/"
    >
      <SidebarBrandMark onBackdrop={onBackdrop} />
    </Link>
  );
}

function SidebarBrandMark({ onBackdrop }: { onBackdrop: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.75">
      <TinkjamMark aria-hidden className="size-5 shrink-0" />
      <TinkjamWord
        aria-hidden
        className={cn("text-wordmark-sm", onBackdrop ? "text-white" : "text-foreground")}
      />
    </span>
  );
}

/** A row of the sidebar's foot: an icon, a label, and a dot when there is something new. */
function SidebarFootRow({
  icon,
  label,
  onClick,
  marked = false,
  trailing,
  ...props
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  /** Says New: there is something here this browser has not seen. */
  marked?: boolean;
  trailing?: ReactNode;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="nav"
        variant="nav"
        aria-label={marked ? `${label} (new)` : label}
        onClick={onClick}
        {...props}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {trailing}
        {marked ? (
          <span aria-hidden className="ms-auto shrink-0 font-medium text-2xs text-accent-text">
            New
          </span>
        ) : null}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

const SidebarUtilityMenu = memo(function SidebarUtilityMenu({
  boardsOnly,
}: {
  readonly boardsOnly: boolean;
}) {
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const { isMobile, setOpenMobile } = useSidebar();
  const isOnUtilityPage = useLocation({
    select: (location) => isSidebarUtilityPage(location.pathname),
  });
  const pullRequestsSupported = usePullRequestsSupported();
  const hasComputer = useHasComputer();
  const advanced = useShellMode() === "advanced";
  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const go = (to: "/whats-new" | "/usage") => () => {
    closeMobileSidebar();
    void navigate({ to });
  };
  const whatsNew = useWhatsNewSeen();
  const beforeFirstBoard = useBeforeFirstBoard();
  const utilityRows = sidebarUtilityRows({ advanced, boardsOnly, hasComputer });

  return (
    <SidebarMenu spacing="tight">
      {isOnUtilityPage ? (
        <SidebarFootRow
          icon={<ArrowLeftIcon />}
          label="Back"
          onClick={() => {
            closeMobileSidebar();
            void navigateToMainApp();
          }}
        />
      ) : (
        <>
          {pullRequestsSupported && utilityRows.pullRequests ? (
            <SidebarFootRow
              icon={<PullRequestGlyph.pullRequest />}
              label="Pull requests"
              onClick={() => {
                closeMobileSidebar();
                void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() });
              }}
            />
          ) : null}
          {utilityRows.usage ? (
            <SidebarFootRow icon={<ChartNoAxesColumnIcon />} label="Usage" onClick={go("/usage")} />
          ) : null}
          {/* Simple keeps the foot to three rows: the news shows only while there is some. */}
          {advanced || (whatsNew.unseen && !beforeFirstBoard) ? (
            <SidebarFootRow
              icon={<MegaphoneIcon />}
              label="What's new"
              onClick={go("/whats-new")}
              marked={whatsNew.unseen && !beforeFirstBoard}
              data-sidebar-whats-new
            />
          ) : null}
        </>
      )}
      <div className="flex min-w-0 items-center empty:hidden">
        <SidebarThreadUndoNotice />
        <SidebarUpdatePill />
      </div>
      <SidebarAccountRow onNavigate={closeMobileSidebar} />
    </SidebarMenu>
  );
});

/** Settings, then who is signed in, opening their account menu: the last two rows. */
function SidebarAccountRow({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate();
  const atSettings = useLocation({
    select: (location) => location.pathname.startsWith("/settings"),
  });
  return (
    <>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="nav"
          variant="nav"
          isActive={atSettings}
          aria-current={atSettings ? "page" : undefined}
          onClick={() => {
            onNavigate();
            void navigate({ to: "/settings" });
          }}
          data-sidebar-settings
        >
          <SlidersHorizontalIcon />
          <span className="min-w-0 flex-1 truncate">Settings</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      {boardAccountsEnabled() ? (
        <SidebarMenuItem>
          <BoardsAccount presentation="sidebar" />
        </SidebarMenuItem>
      ) : null}
    </>
  );
}

const computerRowClassName =
  "mb-1.5 flex h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-sidebar-muted-foreground ring-1 ring-inset ring-sidebar-border outline-none transition-colors pointer-coarse:h-10 hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The person's computer and whether Tinkjam Sync on it is reaching this page, said in words;
 * until they have one, the way to connect it.
 */
/** The person's computer as the sidebar says it: its Sync state in a word, and where pressing it goes. */
export function useSidebarComputer() {
  const navigate = useNavigate();
  const hasComputer = useHasComputer();
  const computer = useOwnComputer();
  const shellMode = useShellMode();
  const phase = computer?.connection.phase ?? null;
  const status =
    computer === null
      ? "Connect"
      : phase === "connected"
        ? "Sync on"
        : phase === "connecting" || phase === "reconnecting"
          ? "Connecting"
          : "Sync off";
  return {
    hidden: hasComputer && computer === null,
    known: computer !== null,
    connected: phase === "connected",
    status,
    open: () => {
      if (computer === null) {
        openConnectComputer();
        return;
      }
      void navigate({ to: shellMode === "simple" ? "/settings" : "/settings/connections" });
    },
  };
}

function SidebarConnectComputer() {
  const { isMobile, setOpenMobile } = useSidebar();
  const computer = useSidebarComputer();
  if (computer.hidden) return null;
  return (
    <button
      type="button"
      className={computerRowClassName}
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        computer.open();
      }}
      {...(computer.known
        ? { "data-sidebar-computer": "" }
        : { "data-sidebar-connect-computer": "" })}
    >
      <LaptopIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
      <span className="min-w-0 flex-1 truncate text-start">
        {computer.known ? "This computer" : "No computer yet"}
      </span>
      <span
        className={cn(
          "shrink-0 font-mono text-3xs",
          computer.connected
            ? "text-success-foreground"
            : computer.known
              ? "text-faint"
              : "text-accent-text",
        )}
      >
        {computer.status}
      </span>
    </button>
  );
}

/** The first of the person's own computers here, not a board host someone shared. */
function useOwnComputer() {
  const primary = usePrimaryEnvironment();
  const { environments } = useEnvironments();
  if (primary !== null && !isGuestEnvironment(primary.environmentId)) return primary;
  return environments.find((environment) => !isGuestEnvironment(environment.environmentId)) ?? null;
}

export const SidebarChromeFooter = memo(function SidebarChromeFooter({
  boardsOnly,
}: {
  readonly boardsOnly: boolean;
}) {
  const simple = useShellMode() === "simple";
  return (
    <SidebarFooter>
      {simple ? null : <SidebarProviderUpdatePill />}
      <SidebarUpdateArchitectureWarning />
      <div className="flex flex-col gap-px">
        <SidebarConnectComputer />
        <SidebarUtilityMenu boardsOnly={boardsOnly} />
      </div>
    </SidebarFooter>
  );
});
