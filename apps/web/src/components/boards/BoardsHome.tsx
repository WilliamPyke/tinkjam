import { useAtomValue } from "@effect/atom-react";
import {
  EnvironmentId,
  ROOM_BOARD_SUMMARY_MAX_BOARDS,
  ThreadId,
  type CloudWorkspace,
  type RoomBoardSummary,
  type RoomBoardSummaryShape,
} from "@t3tools/contracts";
import { decodeBoardPreview } from "@t3tools/shared/boardPreview";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import {
  BotIcon,
  ChevronDownIcon,
  HandIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import { type MouseEvent, useEffect, useId, useLayoutEffect, useState } from "react";

import { isElectron } from "~/env";
import {
  accountTrashAtom,
  type BoardAccountState,
  boardAccountsEnabled,
  refreshAccountBoards,
  useBoardAccount,
} from "~/guest/boardAccount";
import { cloudBoardsOrigin } from "~/guest/cloudBoardsHost";
import { useInboxCount } from "~/guest/inbox";
import { guestSharesAtom, isCloudShare } from "~/guest/guestShares";
import {
  type WorkspaceScope,
  refreshWorkspaceList,
  setWorkspaceScope,
  useWorkspaceScope,
  useWorkspaces,
} from "~/guest/workspaces";
import { getLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import { useNowMinute } from "~/hooks/useNowMinute";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { sampleBoardHref } from "~/sampleBoard";
import { useAllEnvironmentShellsBootstrapped, useQuietThreadShells } from "~/state/entities";
import { useHasComputer } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { readTeamBoard } from "~/teams/teams";

import { BOARD_PERSON_COLORS } from "../room/roomBoard.logic";
import { returnsFromBoardSignUp } from "../clerk/authRedirect";
import { AvatarStack } from "../ui/avatar";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import { openConnectComputer } from "../ConnectComputerDialog";
import { PageTopBar } from "../PageTopBar";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { Group, GroupSeparator } from "../ui/group";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { SidebarInset } from "../ui/sidebar";
import { Spinner } from "../ui/spinner";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardsWelcome, StartBoardForm } from "./BoardsWelcome";
import { HomeCard } from "./HomeCard";
import { boardsWithWaitingAgents, ownBoardKey } from "./waitingAgents.logic";
import { FirstRun } from "./FirstRun";
import { ConnectComputerNudge } from "./ConnectComputerNudge";
import { RecentlyDeleted } from "./RecentlyDeleted";
import { ViewedBoards } from "./ViewedBoards";
import { SignInNudge } from "./SignInNudge";
import { BoardThumbnail } from "./BoardThumbnail";
import {
  HOME_BOARD_SORTS,
  HOME_RECENT_AFTER,
  HOME_RECENT_COUNT,
  type HomeBoard,
  type HomeBoardSort,
  boardPaint,
  boardTimeLabel,
  boardsInScope,
  homeContent,
  listHomeBoards,
  shouldStartFirstBoard,
  sortHomeBoards,
  teamBoardShapes,
} from "./boardsHome.logic";
import { homeBoardLocation, openHomeBoard, useHomeBoardSources } from "./homeBoards";
import { noteHomeShown, useFirstRunFocusOffered } from "./homeFocus";
import { BLANK_BOARD_TEMPLATE, boardTemplateShapes, boardTemplateSummary } from "./boardTemplates";
import {
  openBoardTemplates,
  useNewBoardWaiting,
  useOfferedTemplates,
  useStartNewBoard,
} from "./newBoard";
import { JoinedBoardMenu } from "./removeJoinedBoard";
import { NewWorkspaceCard, WorkspaceInvite, WorkspacePeople } from "./Workspaces";

const NO_THREAD_IDS: ReadonlyArray<ThreadId> = [];

// Per browser: how the home orders boards.
const SORT_KEY = "t3code:boards-sort:v1";
const SortSchema = Schema.Literals(HOME_BOARD_SORTS);
const readSort = (): HomeBoardSort => {
  try {
    return getLocalStorageItem(SORT_KEY, SortSchema) ?? "recent";
  } catch {
    return "recent";
  }
};
const SORT_LABELS: Readonly<Record<HomeBoardSort, string>> = {
  recent: "Recently opened",
  name: "Name",
  created: "Newest first",
};

// Past this, a sign-in or a list of boards that has not answered no longer holds the welcome back.
const ACCOUNT_WAIT_MS = 8_000;

/** Whether sign-in said who this is and, signed in, their boards arrived, or it took too long. */
function useAccountSettled(account: BoardAccountState): boolean {
  const [waitedOut, setWaitedOut] = useState(false);
  const waiting =
    account.status === "loading" || (account.status === "signed-in" && !account.listed);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- caps how long a sign-in or board list that never answers holds the home on placeholders
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaitedOut(true), ACCOUNT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return !waiting || waitedOut;
}

/** Every board the user has, most recently opened first, and the way to start one. */
export function BoardsHome() {
  const sources = useHomeBoardSources();
  const joined = useAtomValue(guestSharesAtom);
  const account = useBoardAccount();
  const trashed = useAtomValue(accountTrashAtom);
  const accountSettled = useAccountSettled(account);
  const [sort, setSort] = useState(readSort);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the account's boards and workspaces again from the board service each time the home opens
  useEffect(() => {
    void refreshAccountBoards();
    refreshWorkspaceList();
  }, []);
  // Null signed out and without accounts: then nothing about workspaces shows.
  const workspaces = useWorkspaces();
  const scope = useWorkspaceScope();
  const workspace = workspaces?.find((candidate) => candidate.id === scope) ?? null;
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const hasComputer = useHasComputer();
  const startNewBoard = useStartNewBoard();
  const waiting = useNewBoardWaiting();
  const [query, setQuery] = useState("");
  const { projectName } = sources;
  const all = listHomeBoards(sources);
  // A search looks through every board, whichever workspace is shown.
  const searching = query.trim() !== "";
  const inScope = boardsInScope(all, scope);
  const shown = sortHomeBoards(searching ? listHomeBoards({ ...sources, query }) : inScope, sort);
  const recent =
    !searching && inScope.length > HOME_RECENT_AFTER
      ? sortHomeBoards(inScope, "recent").slice(0, HOME_RECENT_COUNT)
      : [];
  const showWorkspace = searching || scope === "all";
  const [welcomed, setWelcomed] = useState(false);
  // The home is only drawn at "/": any other address is a page still loading.
  const leaving = useLocation({ select: (location) => location.pathname !== "/" });
  const fromSignUp = useLocation({
    select: (location) => location.pathname === "/" && returnsFromBoardSignUp(location.searchStr),
  });
  const content = homeContent({
    // A board only looked at from a view link (the sample) leaves the welcome in place. One in
    // Recently deleted does not: that is where it is restored from.
    boards: all.length + trashed.length,
    workspaces: workspaces?.length ?? 0,
    machinesLoaded: bootstrapped,
    accountLoaded: accountSettled,
    welcomed,
    leaving,
    // Its list failed, or never answered: an account that may have boards is never a new one.
    accountFailed: account.status === "signed-in" && (!account.listed || account.listFailed),
  });
  if (content === "welcome" && !welcomed) setWelcomed(true);
  // Before paint, so the sidebar the app shell holds back arrives in the frame the boards do.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the app shell, which draws the sidebar around this page, whether the home has boards to list
  useLayoutEffect(() => noteHomeShown(content), [content]);
  const alone = useFirstRunFocusOffered() && content !== "boards";
  const startFirstBoard = shouldStartFirstBoard({
    fromSignUp: fromSignUp && alone,
    signedIn: account.status === "signed-in",
    accountBoardsRead: account.status === "signed-in" && account.listed && !account.listFailed,
    machinesLoaded: bootstrapped,
    boards: all.length,
    workspaces: workspaces?.length ?? null,
    hasComputer,
  });
  // One summary request per machine, for its most recent boards; every tile there shares it.
  const threadIdsByEnvironment = new Map<string, Array<ThreadId>>();
  for (const board of all) {
    if (board.kind !== "own") continue;
    const ids = threadIdsByEnvironment.get(board.environmentId) ?? [];
    if (ids.length < ROOM_BOARD_SUMMARY_MAX_BOARDS) ids.push(ThreadId.make(board.threadId));
    threadIdsByEnvironment.set(board.environmentId, ids);
  }
  for (const ids of threadIdsByEnvironment.values()) ids.sort();
  const nowMinute = useNowMinute();
  const nowMs = Date.parse(`${nowMinute}:00.000Z`);
  const contentArea = workspaceAreaProps("home", 1, "Boards");
  const boardsHeadingId = useId();
  const waitingBoards = boardsWithWaitingAgents(useQuietThreadShells());
  const scopeName = workspace?.name ?? (scope === "personal" ? "Just me" : null);
  const tileOf = (board: HomeBoard) => (
    <BoardTile
      key={board.key}
      board={board}
      projectName={
        board.kind === "own" ? projectName(board.environmentId, board.projectId) : undefined
      }
      summaryThreadIds={
        board.kind === "own"
          ? (threadIdsByEnvironment.get(board.environmentId) ?? NO_THREAD_IDS)
          : NO_THREAD_IDS
      }
      showWorkspace={showWorkspace}
      waiting={
        board.kind === "own" && waitingBoards.has(ownBoardKey(board.environmentId, board.threadId))
      }
      nowMs={nowMs}
    />
  );
  // The first run and the welcome alone on the page keep the whole window, without a top bar.
  const paged = content !== "welcome" || !alone;

  if (!paged) {
    return (
      <SidebarInset
        {...contentArea}
        role="main"
        className="h-dvh min-h-0 overflow-y-auto overscroll-y-none"
        data-boards-home
      >
        {isElectron ? <WorkspacePageHeader electron /> : null}
        {startFirstBoard ? <FirstRun /> : <BoardsWelcome />}
      </SidebarInset>
    );
  }

  return (
    <SidebarInset
      {...contentArea}
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden"
      data-boards-home
    >
      <PageTopBar
        title="Boards"
        meta={
          content === "boards"
            ? `${inScope.length} ${inScope.length === 1 ? "board" : "boards"}`
            : content === "welcome"
              ? "No boards yet"
              : undefined
        }
      >
        {workspace === null || content !== "boards" ? null : (
          <WorkspacePeople workspace={workspace} />
        )}
        {content === "unavailable" ? null : (
          <Group aria-label="New board">
            <Button
              size="ui-sm"
              variant={content === "welcome" ? "outline" : "default"}
              disabled={waiting}
              aria-busy={waiting || undefined}
              onClick={() => void startNewBoard()}
              data-new-board
            >
              {waiting ? <Spinner aria-hidden /> : null}
              New board
            </Button>
            <GroupSeparator />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="ui-sm"
                    variant={content === "welcome" ? "outline" : "default"}
                    aria-label="New board from a template"
                    onClick={openBoardTemplates}
                    data-new-board-template
                  />
                }
              >
                <ChevronDownIcon />
              </TooltipTrigger>
              <TooltipPopup side="bottom">New board from a template</TooltipPopup>
            </Tooltip>
          </Group>
        )}
      </PageTopBar>
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-y-none">
        {content === "welcome" ? (
          <BoardsHomeEmpty scopeName={scopeName} />
        ) : content === "unavailable" ? (
          <BoardsUnavailable />
        ) : content === "loading" ? (
          <BoardsHomeSkeleton />
        ) : (
          <div
            className="@container flex w-full flex-col gap-7 px-4 pt-5 pb-10 sm:px-6 sm:pt-7 lg:px-10"
            data-boards-home-content
          >
            <SignInNudge cloudBoards={joined.some(isCloudShare)} />
            <ConnectComputerNudge />
            {workspace !== null &&
            !searching &&
            (workspace.members.length === 1 || shown.length === 0) ? (
              <WorkspaceInvite workspace={workspace} />
            ) : null}
            {/* Under the boards on a phone, where the boards come first. */}
            {searching ? null : (
              <div className="order-last @lg:order-none">
                <TemplateRow />
              </div>
            )}
            <section className="flex flex-col gap-3" aria-labelledby={boardsHeadingId}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2
                  id={boardsHeadingId}
                  className="flex items-baseline gap-2 text-ui-sm font-medium text-foreground"
                >
                  {searching ? "Search results" : sort === "recent" ? "Recent" : "Boards"}
                  {searching || scopeName === null ? null : (
                    <span
                      className="font-mono text-2xs font-normal text-faint"
                      data-boards-home-crumb
                    >
                      in {scopeName}
                    </span>
                  )}
                </h2>
                <div className="ms-auto flex w-full items-center gap-2 sm:w-auto">
                  {all.length > 0 ? (
                    <InputGroup className="min-w-0 flex-1 sm:w-52 sm:flex-none">
                      <InputGroupAddon>
                        <SearchIcon aria-hidden />
                      </InputGroupAddon>
                      <InputGroupInput
                        type="search"
                        value={query}
                        placeholder="Search boards"
                        aria-label="Search boards"
                        onChange={(event) => setQuery(event.currentTarget.value)}
                        data-boards-search
                      />
                    </InputGroup>
                  ) : null}
                  {all.length > 1 ? (
                    <Menu>
                      <MenuTrigger
                        render={<Button variant="ghost-muted" size="sm" />}
                        data-boards-sort
                      >
                        {SORT_LABELS[sort]}
                        <ChevronDownIcon />
                      </MenuTrigger>
                      <MenuPopup align="end">
                        <MenuRadioGroup
                          value={sort}
                          onValueChange={(value) => {
                            const next = HOME_BOARD_SORTS.find((candidate) => candidate === value);
                            if (next === undefined) return;
                            setSort(next);
                            try {
                              setLocalStorageItem(SORT_KEY, next, SortSchema);
                            } catch {
                              // Blocked storage only forgets the order next time.
                            }
                          }}
                        >
                          {HOME_BOARD_SORTS.map((option) => (
                            <MenuRadioItem key={option} value={option} closeOnClick>
                              {SORT_LABELS[option]}
                            </MenuRadioItem>
                          ))}
                        </MenuRadioGroup>
                      </MenuPopup>
                    </Menu>
                  ) : null}
                </div>
              </div>
              {shown.length === 0 && searching ? (
                <p className="text-ui-sm text-muted-foreground" data-boards-no-match>
                  No boards match "{query.trim()}". Try another word.
                </p>
              ) : (
                <ul className={BOARD_GRID_CLASS} data-boards-grid>
                  {shown.map(tileOf)}
                  {!searching ? (
                    <li className="hidden @lg:block">
                      <button
                        type="button"
                        disabled={waiting}
                        aria-busy={waiting || undefined}
                        className="flex h-full min-h-48 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-rule text-ui-sm font-medium text-body outline-none transition-colors hover:border-input hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        onClick={() => void startNewBoard()}
                      >
                        <span
                          aria-hidden
                          className="grid size-8 place-items-center rounded-md bg-card ring-1 ring-inset ring-rule"
                        >
                          {waiting ? <Spinner aria-hidden /> : <PlusIcon className="size-3.5" />}
                        </span>
                        New board
                      </button>
                    </li>
                  ) : null}
                </ul>
              )}
            </section>
            {recent.length > 0 ? (
              <section className="flex flex-col gap-3" aria-label="Recent" data-boards-recent>
                <h2 className="text-ui-sm font-medium text-foreground">Recently opened</h2>
                <ul className={BOARD_GRID_CLASS}>{recent.map(tileOf)}</ul>
              </section>
            ) : null}
            {searching || workspaces === null ? null : (
              <WorkspaceCards workspaces={workspaces} scope={scope} boards={all} />
            )}
            {searching ? null : <ViewedBoards />}
            {searching ? null : <RecentlyDeleted boards={trashed} nowMs={nowMs} />}
          </div>
        )}
      </div>
    </SidebarInset>
  );
}

const BOARD_GRID_CLASS = "grid grid-cols-2 gap-3 @lg:gap-4.5 @3xl:grid-cols-3 @5xl:grid-cols-4";

/** The workspaces as cards under the boards: each shows its boards when picked. */
function WorkspaceCards({
  workspaces,
  scope,
  boards,
}: {
  readonly workspaces: ReadonlyArray<CloudWorkspace>;
  readonly scope: WorkspaceScope;
  readonly boards: ReadonlyArray<HomeBoard>;
}) {
  const boardCount = (of: WorkspaceScope) => {
    const count = boardsInScope(boards, of).length;
    return `${count} ${count === 1 ? "board" : "boards"}`;
  };
  return (
    <section className="flex flex-col gap-3" aria-labelledby={WORKSPACES_HEADING}>
      <h2 id={WORKSPACES_HEADING} className="text-ui-sm font-medium text-foreground">
        Workspaces
      </h2>
      <ul
        className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @lg:gap-4.5 @3xl:grid-cols-3 @5xl:grid-cols-4"
        data-home-workspaces
      >
        {workspaces.map((workspace) => (
          <li key={workspace.id}>
            <HomeCard
              icon={<UsersIcon />}
              name={workspace.name}
              meta={`${boardCount(workspace.id)}, ${workspace.members.length} ${
                workspace.members.length === 1 ? "person" : "people"
              }`}
              selected={scope === workspace.id}
              aria-pressed={scope === workspace.id}
              onClick={() => setWorkspaceScope(workspace.id)}
              data-home-workspace={workspace.id}
            />
          </li>
        ))}
        <li>
          <HomeCard
            icon={<LockIcon />}
            name="Just me"
            meta={boardCount("personal")}
            selected={scope === "personal"}
            aria-pressed={scope === "personal"}
            onClick={() => setWorkspaceScope("personal")}
            data-home-workspace="personal"
          />
        </li>
        <li>
          <NewWorkspaceCard />
        </li>
      </ul>
    </section>
  );
}

const WORKSPACES_HEADING = "boards-home-workspaces";

/**
 * The home before a first board, beside the sidebar: start one here, bring an agent, and where
 * the boards will show.
 */
function BoardsHomeEmpty({ scopeName }: { readonly scopeName: string | null }) {
  const account = useBoardAccount();
  const hasComputer = useHasComputer();
  const sample = cloudBoardsOrigin() !== null ? sampleBoardHref() : null;
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  return (
    <div
      className="@container flex w-full flex-col gap-7 px-4 pt-5 pb-10 sm:px-6 sm:pt-10 lg:px-10"
      data-boards-welcome
    >
      <div className="grid grid-cols-1 gap-4.5 @4xl:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <StartBoardForm
          className="flex min-w-0 flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-inset ring-rule sm:p-6"
          heading={
            <h2 className="font-heading text-lg font-medium tracking-tight text-foreground">
              Start your first board
            </h2>
          }
        >
          {sample === null && account.status !== "signed-out" ? null : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3.5">
              {sample === null ? null : (
                <InlineButton tone="accent" render={<a href={sample} />} data-welcome-sample-board>
                  Look around a sample board
                </InlineButton>
              )}
              {boardAccountsEnabled() && account.status === "signed-out" ? (
                <InlineButton tone="accent" onClick={openAuthPrompt} data-welcome-sign-in>
                  Sign in
                </InlineButton>
              ) : null}
            </div>
          )}
        </StartBoardForm>
        {hasComputer ? null : (
          <section
            className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 ring-1 ring-inset ring-rule sm:p-6"
            data-home-bring-agent
          >
            <span
              aria-hidden
              className="grid size-8 place-items-center rounded-md bg-sunken text-body ring-1 ring-inset ring-rule"
            >
              <BotIcon className="size-3.5" />
            </span>
            <h2 className="font-heading text-base font-medium tracking-tight text-foreground">
              Bring your agent
            </h2>
            <p className="text-ui-sm text-body text-pretty">
              Tinkjam Sync is a small app for your computer. It lets Claude, Codex or another agent
              you already use work on your boards.
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 pt-3">
              <Button size="ui-sm" variant="outline" onClick={openConnectComputer}>
                Get Tinkjam Sync
              </Button>
              <p className="text-xs text-faint">A board works without one.</p>
            </div>
          </section>
        )}
      </div>
      <section className="flex flex-col gap-3" aria-label="Recent">
        <h2 className="flex items-baseline gap-2 text-ui-sm font-medium text-foreground">
          Recent
          {scopeName === null ? null : (
            <span className="font-mono text-2xs font-normal text-faint">in {scopeName}</span>
          )}
        </h2>
        <ul aria-hidden className={BOARD_GRID_CLASS}>
          {SKELETON_TILES.map((key, index) => (
            <li
              key={key}
              className={cn(
                "flex min-h-36 items-end rounded-xl border border-rule p-3.5 @lg:min-h-46",
                index === 1 && "opacity-70",
                index === 2 && "hidden opacity-45 @3xl:flex",
                index === 3 && "hidden opacity-25 @5xl:flex",
              )}
            >
              {index === 0 ? (
                <span className="text-xs text-faint">Your boards show here, newest first.</span>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="sr-only">Your boards show here, newest first.</p>
      </section>
      <p className="flex items-center gap-2.5 text-ui-sm text-body">
        <UsersIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
        Got an invite link from a teammate? Open it and their board shows here.
      </p>
    </div>
  );
}

const readBoardsAgain = () => {
  refreshWorkspaceList();
  return refreshAccountBoards();
};

/** The account's boards could not be read: reads them again on request, or when the page is back. */
function BoardsUnavailable() {
  const [retrying, setRetrying] = useState(false);
  const retry = () => {
    if (retrying) return;
    setRetrying(true);
    void readBoardsAgain().then(() => setRetrying(false));
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the boards again when the connection or the tab comes back
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void readBoardsAgain();
    };
    const onOnline = () => void readBoardsAgain();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, []);
  return (
    <Empty data-boards-unavailable>
      <EmptyHeader>
        <EmptyTitle>Your boards could not be loaded</EmptyTitle>
        <EmptyDescription>Try again in a moment.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button disabled={retrying} aria-busy={retrying || undefined} onClick={retry}>
          {retrying ? <Spinner aria-hidden /> : null}
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}

/** Where the home's content goes while the boards load: its shape, still, without a shimmer. */
function BoardsHomeSkeleton() {
  return (
    <div
      className="@container flex w-full flex-col gap-7 px-4 pt-5 pb-10 sm:px-6 sm:pt-7 lg:px-10"
      aria-busy
      aria-label="Loading your boards"
      role="status"
      data-boards-home-skeleton
    >
      <span className="h-4 w-24 rounded-sm bg-panel" />
      <ul className={BOARD_GRID_CLASS}>
        {SKELETON_TILES.map((key) => (
          <li key={key} className="flex flex-col overflow-hidden rounded-xl border border-rule">
            <span className="aspect-[16/10] w-full bg-panel" />
            <span className="flex flex-col gap-2 px-3.5 py-3">
              <span className="h-3.5 w-2/3 rounded-full bg-panel" />
              <span className="h-3 w-1/2 rounded-full bg-panel" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SKELETON_TILES = ["a", "b", "c", "d"];

/** The first few templates New board offers, one click to a board from each, and the rest. */
function TemplateRow() {
  const { templates, place } = useOfferedTemplates();
  const startNewBoard = useStartNewBoard();
  const waiting = useNewBoardWaiting();
  const offered = templates.filter((template) => template.id !== BLANK_BOARD_TEMPLATE.id);
  return (
    <section className="flex flex-col gap-3" aria-labelledby={TEMPLATES_HEADING}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={TEMPLATES_HEADING} className="text-ui-sm font-medium text-foreground">
          Start from
        </h2>
        <InlineButton tone="accent" onClick={openBoardTemplates} data-all-templates>
          All {templates.length} templates
        </InlineButton>
      </div>
      <ul
        className="grid grid-cols-1 gap-2.5 @lg:grid-cols-2 @lg:gap-4.5 @3xl:grid-cols-3 @5xl:grid-cols-4"
        data-home-templates
      >
        {offered.slice(0, 4).map((template, index) => (
          <li
            key={template.id}
            className={cn(
              index >= 3 && "@lg:hidden @5xl:block",
              index === 2 && "@lg:hidden @3xl:block",
            )}
          >
            <HomeCard
              preview={
                <BoardThumbnail
                  shapes={boardTemplateShapes(template, place === "cloud")}
                  ratio="tile"
                />
              }
              name={template.name}
              meta={boardTemplateSummary(template)}
              disabled={waiting}
              onClick={() => void startNewBoard(template, place)}
              data-home-template={template.id}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

const TEMPLATES_HEADING = "boards-home-templates";

function BoardTile({
  board,
  projectName,
  summaryThreadIds,
  showWorkspace,
  waiting,
  nowMs,
}: {
  readonly board: HomeBoard;
  readonly projectName: string | undefined;
  /** The threads its machine's summary request names, the same list for every tile there. */
  readonly summaryThreadIds: ReadonlyArray<ThreadId>;
  /** Boards from several workspaces are shown, so each says which it is in. */
  readonly showWorkspace: boolean;
  /** One of the person's own agents on this board stopped to ask them something. */
  readonly waiting: boolean;
  readonly nowMs: number;
}) {
  const summary = useBoardSummary(board, summaryThreadIds);
  const teamShapes = useTeamBoardShapes(board.kind === "team" ? board.teamId : null);
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  // A board only the account lists gets a session here first, as the same person on it.
  const openRemote = async () => {
    if (opening) return;
    setOpening(true);
    const opened = await openHomeBoard(board);
    setOpening(false);
    if (typeof opened === "string") {
      toastManager.add({ type: "error", title: opened });
      return;
    }
    void navigate(opened);
  };
  const relation =
    board.kind === "own"
      ? projectName
      : board.kind === "joined"
        ? board.cloud
          ? board.maker
            ? "Made by you"
            : "Shared with you"
          : board.owner === null
            ? "Shared with you"
            : `Shared by ${board.owner}`
        : "Team";
  const subtitle = [board.kind === "joined" && showWorkspace ? board.workspaceName : null, relation]
    .filter((part): part is string => part !== null && part !== undefined && part !== "")
    .join(" · ");
  const activity = board.openedAt === null ? null : boardTimeLabel(board.openedAt, nowMs);
  const shapes =
    board.kind === "own"
      ? summary?.shapes
      : board.kind === "team"
        ? teamShapes
        : decodeBoardPreview(board.preview);
  const live = summary !== null && summary.shared && summary.online > 0;
  const unread =
    useInboxCount()?.boards.includes(board.kind === "joined" ? board.shareId : "") === true;
  return (
    <li
      className="relative"
      data-board-tile
      data-board-kind={board.kind}
      data-board-live={live || undefined}
    >
      <Link
        {...homeBoardLocation(board)}
        {...(board.kind === "joined" && board.remote
          ? {
              onClick: (event: MouseEvent) => {
                event.preventDefault();
                void openRemote();
              },
              "aria-busy": opening || undefined,
            }
          : {})}
        className="flex h-full flex-col overflow-hidden rounded-xl border border-rule bg-card outline-none transition-[border-color,box-shadow] hover:border-input hover:shadow-float focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <div className="relative border-b border-rule">
          <BoardThumbnail
            shapes={shapes}
            scaled={board.kind !== "own" && board.kind !== "team"}
            paint={boardPaint(board.kind === "joined" ? board : { key: board.key })}
            seed={board.key}
            ratio="tile"
          />
          {waiting ? (
            <span
              className="absolute start-2 top-2 flex items-center gap-1 rounded-sm bg-wait px-1.5 py-0.5 font-mono text-3xs font-medium text-wait-ink"
              data-board-waiting
            >
              <HandIcon aria-hidden className="size-3" />
              Waits for you
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 @lg:px-3.5 @lg:py-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-2 pe-6">
              <h3
                className="min-w-0 flex-1 truncate text-ui-sm font-medium text-foreground"
                data-board-name
              >
                {board.title}
              </h3>
              {unread ? (
                <span
                  className="shrink-0 font-medium text-2xs text-accent-text"
                  role="img"
                  aria-label="Something new for you"
                  data-board-unread
                >
                  New
                </span>
              ) : null}
              {live ? (
                <Badge variant="live" size="status" data-board-live-mark>
                  Live
                </Badge>
              ) : null}
            </div>
            <p className="min-w-0 truncate font-mono text-2xs text-faint">
              {subtitle === "" ? null : <span data-board-relation>{subtitle}</span>}
              {subtitle !== "" && activity !== null ? " · " : null}
              {activity === null ? null : <span data-board-activity>{activity}</span>}
            </p>
          </div>
          {summary === null || summary.people.length === 0 ? null : (
            <AvatarStack
              className="hidden shrink-0 @lg:flex"
              label="People on this board"
              size="sm"
              max={4}
              people={summary.people.map((name, index) => ({
                key: `${name}:${index}`,
                name,
                color: BOARD_PERSON_COLORS[index % BOARD_PERSON_COLORS.length]!,
              }))}
            />
          )}
        </div>
      </Link>
      {board.kind === "joined" ? (
        <div className="absolute end-1.5 bottom-2">
          <JoinedBoardMenu board={board} />
        </div>
      ) : null}
    </li>
  );
}

/** The summary of an own board, from its machine's one request; null for other boards or before it arrives. */
function useBoardSummary(
  board: HomeBoard,
  threadIds: ReadonlyArray<ThreadId>,
): RoomBoardSummary | null {
  const { data } = useEnvironmentQuery(
    board.kind !== "own" || threadIds.length === 0
      ? null
      : serverEnvironment.roomBoardSummaries({
          environmentId: EnvironmentId.make(board.environmentId),
          input: { threadIds },
        }),
  );
  if (board.kind !== "own") return null;
  return data?.boards.find((summary) => summary.threadId === board.threadId) ?? null;
}

/** A team board's cards, read once from Tinkjam Connect as the board itself reads them. */
function useTeamBoardShapes(
  teamId: string | null,
): ReadonlyArray<RoomBoardSummaryShape> | undefined {
  const [read, setRead] = useState<{
    readonly teamId: string;
    readonly shapes: ReadonlyArray<RoomBoardSummaryShape>;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the team's board from Tinkjam Connect once for its tile
  useEffect(() => {
    if (teamId === null) return;
    let stopped = false;
    void readTeamBoard(teamId, null).then((result) => {
      if (stopped || !result.ok || result.value.board === null) return;
      setRead({ teamId, shapes: teamBoardShapes(result.value.board) });
    });
    return () => {
      stopped = true;
    };
  }, [teamId]);
  return read !== null && read.teamId === teamId ? read.shapes : undefined;
}
