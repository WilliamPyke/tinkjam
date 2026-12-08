import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { CloudInboxItem } from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { HandIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { useBoardAccount } from "~/guest/boardAccount";
import {
  answerEditAccess,
  loadInbox,
  markInboxRead,
  openInboxBoard,
  useInbox,
  useInboxLoadFailed,
} from "~/guest/inbox";
import { setWorkspaceScope } from "~/guest/workspaces";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { shownChatTitle } from "~/shellMode.logic";
import { useQuietThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";

import { formatRecentTimestamp } from "../../timestampFormat";
import { PageTopBar } from "../PageTopBar";
import { Avatar } from "../ui/avatar";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { inboxItemHeadline, requestStatus } from "./InboxBell";
import { BOARD_PERSON_COLORS } from "../room/roomBoard.logic";
import { agentWaitOf, waitingAgents } from "./waitingAgents.logic";

const FILTERS = ["all", "needs-you", "mentions"] as const;
type InboxFilter = (typeof FILTERS)[number];
const FILTER_LABELS: Readonly<Record<InboxFilter, string>> = {
  all: "All",
  "needs-you": "Needs you",
  mentions: "Mentions",
};

/** A request someone still waits on this person to answer. */
const needsAnswer = (item: CloudInboxItem) =>
  item.kind === "access-request" && requestStatus(item) === null;

const personColor = (name: string) => {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return BOARD_PERSON_COLORS[hash % BOARD_PERSON_COLORS.length]!;
};

/**
 * The inbox as a page: first what waits on this person (their own agents that stopped to ask,
 * and requests to edit), then everything else, newest first.
 */
export function InboxPage() {
  const account = useBoardAccount();
  const signedIn = account.status === "signed-in";
  const inbox = useInbox();
  const loadFailed = useInboxLoadFailed();
  const waiting = waitingAgents(useQuietThreadShells());
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [answering, setAnswering] = useState<string | null>(null);
  const navigate = useNavigate();
  const nowMs = Date.parse(`${useNowMinute()}:00.000Z`);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the inbox from the board host each time the page opens
  useEffect(() => {
    if (signedIn) void loadInbox();
  }, [signedIn]);

  const items = signedIn ? (inbox?.items ?? []) : [];
  const asking = items.filter(needsAnswer);
  const earlier = items.filter(
    (item) => !needsAnswer(item) && (filter !== "mentions" || item.kind === "mention"),
  );
  const needsYou = waiting.length + asking.length;
  const unread = signedIn ? (inbox?.unread ?? 0) : 0;
  const showNeeds = filter !== "mentions" && needsYou > 0;
  const showEarlier = filter !== "needs-you" && earlier.length > 0;

  const openItem = async (item: CloudInboxItem) => {
    if (item.read !== true) void markInboxRead([item.id]);
    if (item.shareId === undefined) {
      if (item.workspaceId !== undefined) setWorkspaceScope(item.workspaceId);
      void navigate({ to: "/" });
      return;
    }
    const target = await openInboxBoard({
      shareId: item.shareId,
      workspaceId: item.workspaceId,
      noteId: item.noteId,
      task: item.task === true,
    });
    if (typeof target === "string") {
      toastManager.add({ type: "error", title: "Could not open the board", description: target });
      return;
    }
    void navigate(target);
  };
  const answer = async (item: CloudInboxItem, approve: boolean) => {
    setAnswering(item.id);
    const failed = await answerEditAccess(item, approve);
    setAnswering(null);
    if (failed !== null) {
      toastManager.add({ type: "error", title: "Could not answer", description: failed });
    }
  };
  const itemRow = (item: CloudInboxItem) => (
    <InboxItemRow
      key={item.id}
      item={item}
      nowMs={nowMs}
      onOpen={() => void openItem(item)}
      actions={
        item.kind !== "access-request" ? null : requestStatus(item) === null ? (
          <>
            <Button
              size="xs"
              variant="outline"
              disabled={answering === item.id}
              onClick={() => void answer(item, true)}
            >
              Approve
            </Button>
            <Button
              size="xs"
              variant="outline"
              disabled={answering === item.id}
              onClick={() => void answer(item, false)}
            >
              Decline
            </Button>
          </>
        ) : (
          <span className="text-2xs text-quiet">{requestStatus(item)}</span>
        )
      }
    />
  );

  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, "Inbox")}
      role="main"
      className="flex h-dvh min-h-0 flex-col overflow-hidden"
      data-inbox-page
    >
      <PageTopBar
        title="Inbox"
        meta={
          needsYou > 0
            ? `${needsYou} ${needsYou === 1 ? "needs" : "need"} you`
            : unread > 0
              ? `${unread} unread`
              : "Nothing new"
        }
      >
        <ToggleGroup
          aria-label="Show"
          value={[filter]}
          onValueChange={(value) => {
            const next = FILTERS.find((candidate) => candidate === value[0]);
            if (next !== undefined) setFilter(next);
          }}
        >
          {FILTERS.map((option) => (
            <Toggle key={option} value={option} data-inbox-filter={option}>
              {FILTER_LABELS[option]}
            </Toggle>
          ))}
        </ToggleGroup>
        {unread === 0 ? null : (
          <Button size="xs" variant="ghost" onClick={() => void markInboxRead("all")}>
            Mark all read
          </Button>
        )}
      </PageTopBar>
      <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-y-none">
        <div className="mx-auto flex w-full max-w-190 flex-col gap-5 px-4 pt-5 pb-10">
          {showNeeds ? (
            <InboxGroup title="Needs you" count={needsYou}>
              {waiting.map((thread) => (
                <WaitingAgentRow
                  key={scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))}
                  thread={thread}
                />
              ))}
              {asking.map(itemRow)}
            </InboxGroup>
          ) : null}
          {showEarlier ? (
            <InboxGroup
              title={showNeeds ? "Earlier" : filter === "mentions" ? "Mentions" : "Inbox"}
            >
              {earlier.map(itemRow)}
            </InboxGroup>
          ) : null}
          {showNeeds || showEarlier ? null : (
            <p className="py-16 text-center text-ui-sm text-quiet text-pretty" data-inbox-empty>
              {!signedIn
                ? "Sign in to see mentions, tasks and replies from your boards here."
                : inbox === null
                  ? loadFailed
                    ? "Your inbox could not be read."
                    : "Loading your inbox"
                  : filter === "needs-you"
                    ? "Nothing waits for you."
                    : filter === "mentions"
                      ? "Nobody has mentioned you yet."
                      : "Nothing yet. When someone mentions you, gives you a task or replies to you, it shows here. So does an agent of yours that stops to ask you something."}
            </p>
          )}
          {signedIn && inbox === null && loadFailed ? (
            <div className="flex justify-center">
              <Button size="sm" variant="outline" onClick={() => void loadInbox()}>
                Try again
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </SidebarInset>
  );
}

function InboxGroup({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count?: number;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-baseline gap-2 px-2.5 text-xs font-medium text-body">
        {title}
        {count === undefined ? null : (
          <span className="font-mono text-2xs font-normal text-faint">{count}</span>
        )}
      </h2>
      <ul
        className="flex flex-col divide-y divide-rule overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-rule"
        data-inbox-list
      >
        {children}
      </ul>
    </section>
  );
}

function InboxItemRow({
  item,
  nowMs,
  onOpen,
  actions,
}: {
  readonly item: CloudInboxItem;
  readonly nowMs: number;
  readonly onOpen: () => void;
  readonly actions: ReactNode;
}) {
  const unread = item.read !== true;
  return (
    <li className="relative flex gap-2.5 px-4 py-3" data-inbox-item={item.kind}>
      <Avatar name={item.by} color={personColor(item.by)} size="sm" className="mt-px" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <button
          type="button"
          className="flex min-w-0 flex-col gap-1 rounded-md text-start outline-none after:absolute after:inset-0 hover:[&_[data-inbox-headline]]:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={onOpen}
        >
          <span className="flex min-w-0 items-baseline gap-2">
            <span
              className={cn(
                "min-w-0 truncate text-ui-sm",
                unread ? "font-medium text-foreground" : "text-body",
              )}
              data-inbox-headline
            >
              {inboxItemHeadline(item)}
            </span>
            <span className="min-w-0 shrink-[3] truncate font-mono text-2xs text-faint">
              {item.title}
            </span>
            {unread ? (
              <span className="shrink-0 text-2xs font-medium text-accent-text">New</span>
            ) : null}
            <time dateTime={item.at} className="ms-auto shrink-0 font-mono text-2xs text-faint">
              {formatRecentTimestamp(item.at, "locale", nowMs)}
            </time>
          </span>
          {item.excerpt === undefined ? null : (
            <span className="line-clamp-2 text-ui-sm text-body">{item.excerpt}</span>
          )}
        </button>
        {actions === null ? null : (
          <span className="relative z-[1] flex items-center gap-1.5">{actions}</span>
        )}
      </div>
    </li>
  );
}

/** One of the person's own agents that stopped to ask: says what it waits for, and opens it. */
function WaitingAgentRow({ thread }: { readonly thread: EnvironmentThreadShell }) {
  const approval = agentWaitOf(thread) === "approval";
  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-inbox-waiting-agent>
      <p className="flex min-w-0 items-baseline gap-2">
        <span className="min-w-0 truncate text-ui-sm font-medium text-foreground">
          Your agent waits for you
        </span>
        <span className="min-w-0 truncate font-mono text-2xs text-faint">
          {shownChatTitle(thread.title, "simple")}
        </span>
      </p>
      <div className="flex min-w-0 items-center gap-2.5 rounded-lg bg-wait-soft px-3 py-2">
        <HandIcon aria-hidden className="size-3.5 shrink-0 text-wait-foreground" />
        <p className="min-w-0 flex-1 truncate text-xs font-medium text-wait-foreground">
          {approval ? "Waiting for you to approve" : "Waiting for your answer"}
        </p>
        <Button
          size="xs"
          variant="wait"
          render={
            <Link
              to="/$environmentId/$threadId"
              params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
            />
          }
        >
          {approval ? "Review" : "Answer"}
        </Button>
      </div>
    </li>
  );
}
