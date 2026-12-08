import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate, useParams } from "@tanstack/react-router";
import { MessageCircleQuestionIcon, ShieldQuestionIcon } from "lucide-react";
import {
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { setDocumentAttention } from "~/documentTitle";
import { useRelativeTimeState } from "~/hooks/useRelativeTimeState";
import { getClientSettings } from "~/hooks/useSettings";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import {
  type AgentPlace,
  setAgentPlaces,
  useAgentPlaces,
  useWaitingAgents,
} from "~/state/agentWaiting";
import { environmentThreadShells } from "~/state/threads";
import { hasDesktopNotifications } from "~/threadNotifications";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import {
  agentWantText,
  newlyWaiting,
  type WaitingAgent,
  waitingAgentBoard,
  waitingTitle,
} from "./agentWaiting.logic";
import { BoxApproval } from "./RoomBoardThreadBox";
import { ROOM_BOARD_ROOM_BOX } from "@t3tools/contracts";
import { RoomLiveContext } from "./roomBoardLive";
import { roomBoardLocation } from "./roomBoardNavigation";

// This person's agents an open board's Code view lists, by thread key: it marks those that wait.
const listedCounts = new Map<string, number>();
let listedInCode: ReadonlySet<string> = new Set();
const listedListeners = new Set<() => void>();
const setAgentListedInCode = (key: string, listed: boolean) => {
  const count = (listedCounts.get(key) ?? 0) + (listed ? 1 : -1);
  if (count > 0) listedCounts.set(key, count);
  else listedCounts.delete(key);
  listedInCode = new Set(listedCounts.keys());
  for (const listener of listedListeners) listener();
};
const subscribeListed = (listener: () => void) => {
  listedListeners.add(listener);
  return () => void listedListeners.delete(listener);
};
const useAgentsListedInCode = (): ReadonlySet<string> =>
  useSyncExternalStore(subscribeListed, () => listedInCode);

/** Mounted for an agent a board's Code view lists: it says there that it waits, so the bar does not. */
export function AgentListedInCode({ threadKey }: { readonly threadKey: string }) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the app-wide bar, outside React, which agents the open Code view lists
  useEffect(() => {
    setAgentListedInCode(threadKey, true);
    return () => setAgentListedInCode(threadKey, false);
  }, [threadKey]);
  return null;
}

/** The open board's own agents, so the bar can name them and go to them. */
export function RegisterAgentPlaces({
  places,
  open,
}: {
  readonly places: ReadonlyArray<{
    readonly key: string;
    readonly boxId: string;
    readonly name: string;
  }>;
  /** Shows a box and its conversation; null while the board cannot, as under the slide editor. */
  readonly open: ((boxId: string) => void) | null;
}) {
  const [board] = useState(() => Symbol("board"));
  const openRef = useRef(open);
  const signature = `${open === null ? "-" : "+"}${places
    .map((place) => `${place.key}\t${place.boxId}\t${place.name}`)
    .join("\n")}`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the latest way to the board for the places registered outside React
  useLayoutEffect(() => {
    openRef.current = open;
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes this board's agents to the app-wide store the bar reads
  useEffect(() => {
    const reachable = signature.startsWith("+");
    setAgentPlaces(
      board,
      new Map(
        places.map((place): [string, AgentPlace] => [
          place.key,
          {
            name: place.name,
            open: reachable ? () => openRef.current?.(place.boxId) : null,
          },
        ]),
      ),
    );
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- `signature` stands for `places` and `open`
  }, [board, signature]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes this board's agents back out of the store when it closes
  useEffect(() => () => setAgentPlaces(board, null), [board]);
  const waiting = useWaitingAgents();
  const live = use(RoomLiveContext);
  const waitingBoxes = JSON.stringify(
    places.flatMap((place) => {
      const agent = waiting.find((candidate) => candidate.key === place.key);
      return agent === undefined ? [] : [{ boxId: place.boxId, since: agent.since }];
    }),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board's live store, which lives outside React, which of this person's boxes wait on them
  useEffect(() => {
    live.setOwnWaiting(JSON.parse(waitingBoxes));
  }, [live, waitingBoxes]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears them from the store when the board closes
  useEffect(() => () => live.setOwnWaiting([]), [live]);
  return null;
}

// The places that can show the bar, newest last: the app, and a full-screen editor over it, which
// keeps everything outside itself from being pressed.
const hosts: Array<string> = [];
const hostListeners = new Set<() => void>();
let topHost: string | null = null;
const publishHosts = () => {
  topHost = hosts.at(-1) ?? null;
  for (const listener of hostListeners) listener();
};
const subscribeHosts = (listener: () => void) => {
  hostListeners.add(listener);
  return () => void hostListeners.delete(listener);
};

function useTopHost(): boolean {
  const id = useId();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes a place in the stack of bar hosts, which lives outside React
  useLayoutEffect(() => {
    hosts.push(id);
    publishHosts();
    return () => {
      hosts.splice(hosts.indexOf(id), 1);
      publishHosts();
    };
  }, [id]);
  return useSyncExternalStore(subscribeHosts, () => topHost === id);
}

// An agent to show once the board it is on has opened and registered it.
let openOnArrival: string | null = null;

/** Goes to a waiting agent: its box on the board open now, its board, or its conversation. */
function useGoToAgent(): (agent: WaitingAgent) => void {
  const places = useAgentPlaces();
  const navigate = useNavigate();
  return (agent) => {
    const place = places.get(agent.key);
    if (place !== undefined) {
      place.open?.();
      return;
    }
    const threads = appAtomRegistry.get(
      environmentThreadShells.environmentThreadsAtom(agent.environmentId),
    );
    const board = waitingAgentBoard(threads, agent.threadId);
    if (board !== null) {
      openOnArrival = board === agent.threadId ? null : agent.key;
      void navigate(
        roomBoardLocation(
          scopeThreadRef(agent.environmentId, board),
          board === agent.threadId ? ROOM_BOARD_ROOM_BOX : undefined,
        ),
      );
      return;
    }
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: agent.environmentId, threadId: agent.threadId },
    });
  };
}

const nameOf = (agent: WaitingAgent, places: ReadonlyMap<string, AgentPlace>) =>
  places.get(agent.key)?.name ?? agent.title;

/**
 * What says, wherever this person is in the app, that their agents wait on them: the tab's title,
 * a notice from their computer while the tab is in the background (once they allowed it), and
 * the board an agent is on, shown once it opens. Mounted once, beside the app.
 */
export function AgentWaitingSignals() {
  const waiting = useWaitingAgents();
  const places = useAgentPlaces();
  const go = useGoToAgent();
  const goRef = useRef(go);
  const seenRef = useRef<ReadonlySet<string> | null>(null);
  // The thread lists arrive after the app opens: what was asked before then is not news.
  const [openedAt] = useState(() => Date.now());
  const shownRef = useRef(new Map<string, Notification>());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the latest navigation for notices clicked later
  useLayoutEffect(() => {
    goRef.current = go;
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the waiting count into document.title, which lives outside React
  useEffect(() => {
    setDocumentAttention(waitingTitle(waiting.length));
  }, [waiting.length]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the tab's title when the app goes away
  useEffect(() => () => setDocumentAttention(null), []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the agent the person asked for once its board registers it
  useEffect(() => {
    if (openOnArrival === null) return;
    const place = places.get(openOnArrival);
    if (place?.open == null) return;
    openOnArrival = null;
    place.open();
  }, [places]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows and closes the computer's own notices, which live outside React
  useEffect(() => {
    const first = seenRef.current === null;
    const { fresh, seen } = newlyWaiting(seenRef.current ?? new Set(), waiting);
    seenRef.current = seen;
    const keys = new Set(waiting.map((agent) => agent.key));
    for (const [key, notice] of shownRef.current) {
      if (keys.has(key)) continue;
      notice.close();
      shownRef.current.delete(key);
    }
    // What already waited when the app opened is on screen; only a new request is announced.
    const news = fresh.filter((agent) => Date.parse(agent.since) >= openedAt);
    if (first || news.length === 0) return;
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    // The app's own notices, when turned on in Settings, already say it.
    if (hasDesktopNotifications(getClientSettings().notificationMode)) return;
    for (const agent of news) {
      try {
        const notice = new Notification(`${nameOf(agent, places)} ${agentWantText(agent.wants)}`, {
          body: "Open Tinkjam to answer it.",
          tag: `tinkjam-waiting:${agent.key}`,
        });
        shownRef.current.get(agent.key)?.close();
        shownRef.current.set(agent.key, notice);
        notice.addEventListener("click", () => {
          notice.close();
          window.focus();
          void window.desktopBridge?.revealWindow().catch(() => undefined);
          goRef.current(agent);
        });
      } catch {
        // Some browsers expose Notification but refuse to show one.
      }
    }
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- `places` only names agents; a new name is no reason to announce again
  }, [waiting]);
  return null;
}

/** How long an agent has waited, in mono: "2m". Changes only when the minute does. */
function WaitingSince({ since }: { readonly since: string }) {
  const relative = useRelativeTimeState(since);
  if (relative.status !== "relative") return null;
  return <span className="shrink-0 font-mono text-2xs text-faint">{relative.value}</span>;
}

const noticesAskable = () =>
  typeof Notification !== "undefined" &&
  Notification.permission === "default" &&
  !hasDesktopNotifications(getClientSettings().notificationMode);

/**
 * A pill that stays while any of this person's agents waits on them: who, and what it wants. Its
 * Review opens each one's request in full, to approve or decline right there, or to go to it.
 * The app shows one, and a full-screen editor its own, since it keeps the app's from being pressed.
 */
/** The waiting agents the bar names: other notices under the top bar sit below it while any do. */
export function useWaitingBarAgents(): ReadonlyArray<WaitingAgent> {
  const waiting = useWaitingAgents();
  const params = useParams({ strict: false });
  const inCode = useAgentsListedInCode();
  // A conversation open in the chat view shows its own request; a board's Code view marks its agents.
  return waiting.filter(
    (agent) =>
      (agent.environmentId !== params.environmentId || agent.threadId !== params.threadId) &&
      !inCode.has(agent.key),
  );
}

export function AgentWaitingBar() {
  const top = useTopHost();
  const places = useAgentPlaces();
  const go = useGoToAgent();
  const [open, setOpen] = useState(false);
  const [askable, setAskable] = useState(noticesAskable);
  const shown = useWaitingBarAgents();
  const first = shown[0];
  const floating = top && first !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- marks the document while the bar floats over the page, so a page with controls under it moves them clear
  useLayoutEffect(() => {
    if (!floating) return;
    document.documentElement.setAttribute("data-agent-waiting-bar", "");
    return () => document.documentElement.removeAttribute("data-agent-waiting-bar");
  }, [floating]);
  if (!top || first === undefined) return null;
  const Icon = first.wants === "question" ? MessageCircleQuestionIcon : ShieldQuestionIcon;
  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 top-13 z-[46] flex justify-center px-4",
        // A narrow window's top bars take two rows; there it is a band across the page.
        "max-md:top-[5.25rem] max-md:px-0",
      )}
      data-agent-waiting
    >
      {/* On a phone the requests open as a sheet from the bottom, over a dimmed page. */}
      {open ? (
        <button
          type="button"
          aria-label="Close"
          tabIndex={-1}
          className="pointer-events-auto fixed inset-0 hidden cursor-default bg-background/70 max-md:block"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <div
        className={cn(
          "pointer-events-auto relative flex w-[min(28rem,100%)] flex-col rounded-lg bg-popover text-popover-foreground shadow-board ring-1 ring-board-wait",
          // The band: square, edge to edge, with the yellow line down its leading edge.
          "max-md:w-full max-md:rounded-none max-md:border-b max-md:border-board-hairline max-md:shadow-none max-md:ring-0 max-md:before:absolute max-md:before:inset-y-0 max-md:before:start-0 max-md:before:w-0.5 max-md:before:bg-wait",
        )}
      >
        <div className="flex min-w-0 items-center gap-2 py-1.5 ps-3 pe-1.5 text-ui-sm">
          <Icon aria-hidden className="size-4 shrink-0 text-wait-foreground" />
          <span className="shrink-0 font-medium text-wait-foreground">Needs you</span>
          <p role="status" className="min-w-0 flex-1 truncate">
            <span className="font-medium">{nameOf(first, places)}</span>{" "}
            {agentWantText(first.wants)}
            {shown.length > 1 ? (
              <span className="text-muted-foreground"> and {shown.length - 1} more</span>
            ) : null}
          </p>
          <WaitingSince since={first.since} />
          <Button
            size="compact"
            variant={open ? "ghost" : "wait"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Close" : "Review"}
          </Button>
        </div>
        {open ? (
          <div
            className={cn(
              "flex max-h-[min(28rem,60dvh)] flex-col gap-3 overflow-y-auto scrollbar-gutter-both border-t border-border px-3 py-2.5",
              "max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[75dvh] max-md:rounded-t-2xl max-md:border-board-hairline max-md:bg-popover max-md:px-4 max-md:pt-2 max-md:pb-5 max-md:shadow-board",
            )}
            data-agent-waiting-sheet
          >
            <span
              aria-hidden
              className="mx-auto hidden h-1 w-9 shrink-0 rounded-full bg-board-ring-strong max-md:block"
            />
            {shown.map((agent) => {
              const place = places.get(agent.key);
              const goable = place === undefined || place.open !== null;
              return (
                <section
                  key={agent.key}
                  aria-label={nameOf(agent, places)}
                  className="flex flex-col gap-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere] max-md:text-ui-sm">
                      <span className="font-medium">{nameOf(agent, places)}</span>{" "}
                      {agentWantText(agent.wants)}
                    </p>
                    {goable ? (
                      <Button size="micro" variant="ghost-muted" onClick={() => go(agent)}>
                        Go to agent
                      </Button>
                    ) : null}
                  </div>
                  <BoxApproval
                    full
                    threadRef={scopeThreadRef(agent.environmentId, agent.threadId)}
                    onAnswer={goable ? () => go(agent) : undefined}
                  />
                </section>
              );
            })}
            {askable ? (
              <div>
                <Button
                  size="micro"
                  variant="ghost-muted"
                  onClick={() =>
                    void Notification.requestPermission().then(() => setAskable(noticesAskable()))
                  }
                >
                  Tell me when this tab is in the background
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
