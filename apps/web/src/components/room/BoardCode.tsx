import {
  ArrowLeftIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleStopIcon,
  ClockIcon,
  DownloadIcon,
  HourglassIcon,
  LightbulbIcon,
  LocateFixedIcon,
  type LucideIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PanelRightOpenIcon,
  PlayIcon,
  PlusIcon,
  TriangleAlertIcon,
  UnplugIcon,
} from "lucide-react";
import * as Schema from "effect/Schema";
import { type CSSProperties, type ReactNode, useState } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useRelativeTimeState } from "~/hooks/useRelativeTimeState";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";
import { useWaitingAgents } from "~/state/agentWaiting";
import { cn } from "~/lib/utils";

import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { boardAgentIcon } from "./agentActivity.logic";
import { type BoardAgentEntry, useAgentRuns } from "./BoardAgents";
import { type BoardAgentStatus, boardAgentStatus } from "./boardAgents.logic";
import {
  type BoardCodeArtifact,
  type BoardCodeOffer,
  type BoardCodeTone,
  boardCodeArtifactName,
  boardCodeArtifactShown,
  boardCodeGroups,
  boardCodeLayout,
  boardCodeListFolded,
  boardCodeRewritesLine,
  boardCodeShown,
  boardCodeStateLine,
  boardCodeStatus,
  boardCodeSuggestionsRow,
  boardCodeTone,
} from "./boardCode.logic";
import { BoardCodeArtifactPane, useBoardCodeArtifactHidden } from "./BoardCodeArtifact";
import { AgentFace } from "./BoardFaces";

const STATE_ICONS: Readonly<Record<BoardAgentStatus["kind"], LucideIcon>> = {
  "needs-you": HourglassIcon,
  working: PlayIcon,
  queued: ClockIcon,
  paused: CircleStopIcon,
  waiting: HourglassIcon,
  unsent: HourglassIcon,
  failed: TriangleAlertIcon,
  stopped: CircleStopIcon,
  ended: CircleDashedIcon,
  done: CircleCheckIcon,
  idle: CircleDashedIcon,
  offline: UnplugIcon,
};

const TONE_TEXT: Readonly<Record<BoardCodeTone, string>> = {
  wait: "text-warning-foreground",
  working: "text-primary",
  failed: "text-error-foreground",
  quiet: "text-muted-foreground",
};

/** What an agent is doing, as an icon and words in the state's tone. */
function StateLine({
  status,
  line,
  className,
}: {
  readonly status: BoardAgentStatus;
  readonly line: string;
  readonly className?: string;
}) {
  const Icon = STATE_ICONS[status.kind];
  if (status.kind === "needs-you") {
    return (
      <span className={cn("flex min-w-0", className)}>
        <Badge variant="needs-you" size="status">
          <Icon aria-hidden />
          <span className="truncate">{line}</span>
        </Badge>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1 text-xs",
        TONE_TEXT[boardCodeTone(status)],
        className,
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{line}</span>
    </span>
  );
}

/** What an agent is doing, as its icon alone, for the folded list. */
function StateMark({ status }: { readonly status: BoardAgentStatus }) {
  const Icon = STATE_ICONS[status.kind];
  return <Icon aria-hidden className={cn("size-3 shrink-0", TONE_TEXT[boardCodeTone(status)])} />;
}

/** How many of this person's own suggestions wait in their tray, on their agent's row; opens it. */
function SuggestionsCount({
  waiting,
  folded,
  onOpen,
}: {
  readonly waiting: number;
  readonly folded: boolean;
  readonly onOpen: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="micro"
            variant="outline"
            aria-label={`${waiting} suggestion${waiting === 1 ? "" : "s"} waiting`}
            className={cn("absolute", folded ? "top-0 end-0" : "end-2 bottom-2")}
            onClick={onOpen}
            data-code-suggestions
          />
        }
      >
        {folded ? null : <LightbulbIcon />}
        {waiting}
      </TooltipTrigger>
      <TooltipPopup side={folded ? "right" : "bottom"}>Suggestions, only you see them</TooltipPopup>
    </Tooltip>
  );
}

const LIST_DEFAULT_WIDTH = 288;

const FoldChoice = Schema.NullOr(Schema.Boolean);

/** Whether this person folded the agents list, kept in this browser; null until they choose. */
const useBoardCodeListFoldChoice = () =>
  useLocalStorage("tinkjam:code-agents-folded:v1", null, FoldChoice);

/** "5 min ago": when an agent last did something, counting up while the view is open. */
function LastActive({ at }: { readonly at: number }) {
  const relative = useRelativeTimeState(at === 0 ? null : new Date(at).toISOString());
  if (relative.status !== "relative") return null;
  return (
    <span className="shrink-0 text-2xs text-muted-foreground">
      {relative.suffix === null ? relative.value : `${relative.value} ${relative.suffix}`}
    </span>
  );
}

const OFFERS: Readonly<
  Record<
    BoardCodeOffer,
    { readonly text: string; readonly action: string | null; readonly icon: LucideIcon | null }
  >
> = {
  "view-only": {
    text: "You are viewing this board. Ask for edit access to work with agents here.",
    action: null,
    icon: null,
  },
  "no-agents-here": {
    text: "This board cannot run agents. Make a board on your computer to use them.",
    action: null,
    icon: null,
  },
  connect: {
    text: "Your computer is not connected. Agents run on your own computer, through Tinkjam Sync.",
    action: "Get Tinkjam Sync",
    icon: DownloadIcon,
  },
  away: {
    text: "Your computer is not connected. Wake it, or open Tinkjam Sync on it. Your agent comes back by itself.",
    action: "Connect a computer",
    icon: UnplugIcon,
  },
  bring: {
    text: "Your agent is not on this board yet.",
    action: "Bring my agent",
    icon: PlusIcon,
  },
  add: { text: "", action: "Add an agent", icon: PlusIcon },
};

/** The way to get an agent of your own on this board, or why there is none. */
function Offer({
  offer,
  onAct,
  centered = false,
  folded = false,
}: {
  readonly offer: BoardCodeOffer;
  readonly onAct: (() => void) | undefined;
  readonly centered?: boolean;
  /** In the folded list: the action as its icon, and no words. */
  readonly folded?: boolean;
}) {
  const { text, action, icon: Icon } = OFFERS[offer];
  if (folded) {
    if (action === null || onAct === undefined || Icon === null) return null;
    return (
      <Tooltip>
        <TooltipTrigger
          render={<Button size="icon-sm" variant="outline" aria-label={action} onClick={onAct} />}
        >
          <Icon />
        </TooltipTrigger>
        <TooltipPopup side="right">{action}</TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <div className={cn("flex flex-col gap-2", centered && "items-center text-center")}>
      {text === "" ? null : <p className="text-ui-sm text-muted-foreground">{text}</p>}
      {action === null || onAct === undefined ? null : (
        <div>
          <Button size="sm" variant={centered ? "default" : "outline"} onClick={onAct}>
            {Icon === null ? null : <Icon />}
            {action}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The board's agents as a place to work with them: a column listing every agent on the board, the
 * viewer's own first, and the one picked beside it. A narrow window shows the list, then the agent
 * picked, with a way back. An agent connected to an artifact has it beside its conversation. What
 * an agent and an artifact show is the host's: this lays it out.
 */
export function BoardCode({
  entries,
  viewer,
  picked,
  onPick,
  offer,
  onOffer,
  onShowOnBoard,
  renderAgent,
  threadKeyOf,
  suggestions,
  artifactsOf,
  artifactPicks,
  onPickArtifact,
  renderArtifact,
  onShowArtifactOnBoard,
}: {
  readonly entries: ReadonlyArray<BoardAgentEntry>;
  readonly viewer: string | null;
  /** The agent this person picked, by its box. Null until they pick one. */
  readonly picked: string | null;
  readonly onPick: (boxId: string | null) => void;
  readonly offer: BoardCodeOffer | null;
  /** What the offer's button does; absent where it has none to do. */
  readonly onOffer: (() => void) | undefined;
  /** Switches to the board and centres the agent's box. */
  readonly onShowOnBoard: (boxId: string) => void;
  /** The picked agent's conversation, or what the board shows everyone of it. */
  readonly renderAgent: (entry: BoardAgentEntry) => ReactNode;
  /** The conversation behind one of the viewer's own agents, by its key, where this client has it. */
  readonly threadKeyOf: ((boxId: string) => string | undefined) | undefined;
  /** How many of this person's own suggestions wait in their tray, and how to open it. */
  readonly suggestions?:
    | {
        readonly waiting: number;
        readonly threadKey: string | undefined;
        readonly onOpen: () => void;
      }
    | undefined;
  /** The artifacts an agent is connected to, and the one its replies rewrite, if any. */
  readonly artifactsOf: (entry: BoardAgentEntry) => {
    readonly artifacts: ReadonlyArray<BoardCodeArtifact>;
    readonly rewrites: string | null;
  };
  /** The artifact this person picked to see beside each agent, by its box. */
  readonly artifactPicks: Readonly<Record<string, string>>;
  readonly onPickArtifact: (entry: BoardAgentEntry, artifact: BoardCodeArtifact) => void;
  /**
   * An artifact as its card shows it, a deck as all its slides, and whether it has actions of its
   * own floating over it.
   */
  readonly renderArtifact: (
    entry: BoardAgentEntry,
    artifact: BoardCodeArtifact,
  ) => { readonly node: ReactNode; readonly tools: boolean } | null;
  /** Switches to the board and centres the artifact's card, or the deck's slide in view. */
  readonly onShowArtifactOnBoard: (artifact: BoardCodeArtifact) => void;
}) {
  const runOf = useAgentRuns(entries);
  const listFirst = useMediaQuery("max-sm");
  // Only the layout is kept, so resizing the window redraws this when it crosses a step.
  const [layout, setLayout] = useState<ReturnType<typeof boardCodeLayout>>("wide");
  const observeView = (view: HTMLElement | null) => {
    if (view === null) return;
    const measure = () => setLayout(boardCodeLayout(view.clientWidth));
    measure();
    return observeResize(view, measure);
  };
  const [foldChoice, setFoldChoice] = useBoardCodeListFoldChoice();
  const folded = boardCodeListFolded(layout, foldChoice);
  const {
    width: listWidth,
    setWidth: setListWidth,
    handlers: listHandlers,
  } = useResizableWidth({
    storageKey: "tinkjam:code-agents-width:v1",
    defaultWidth: LIST_DEFAULT_WIDTH,
    minWidth: 208,
    maxWidth: 440,
    edge: "right",
  });
  // From this person's own computers: which of their agents are stopped until they answer.
  const waiting = useWaitingAgents();
  const groups = boardCodeGroups(
    entries.map((entry) => {
      const run = runOf(entry);
      const key = entry.own ? threadKeyOf?.(entry.id) : undefined;
      return {
        entry,
        run,
        id: entry.id,
        own: entry.own,
        whose: entry.whose,
        person: entry.person,
        activity: Math.max(entry.activity, run === undefined ? 0 : Date.parse(run.startedAt) || 0),
        status: boardCodeStatus(
          boardAgentStatus({
            run,
            requests: entry.requests.length,
            canResolve: entry.canResolve,
            ended: entry.end?.outcome,
            answered: entry.answered,
            offline: entry.offline,
            viewer,
          }),
          key !== undefined && waiting.some((agent) => agent.key === key),
        ),
      };
    }),
  );
  const lineOf = (row: (typeof groups)[number]["rows"][number]) =>
    boardCodeStateLine({
      status: row.status,
      own: row.own,
      whose: row.whose,
      sender: row.entry.sender,
      task: row.run === undefined ? undefined : row.entry.tasks[0]?.text,
      work: row.entry.work,
    });
  const shown = boardCodeShown(groups, picked, listFirst);
  const suggestingRow =
    suggestions === undefined
      ? undefined
      : boardCodeSuggestionsRow(groups, (id) => threadKeyOf?.(id), suggestions.threadKey);
  // A narrow window shows one of the two: the agent once one is picked, else the list.
  const opened = picked !== null && shown !== undefined;
  const [artifactHidden, setArtifactHidden] = useBoardCodeArtifactHidden();
  // In a narrow window: the agent whose artifact is open in place of its conversation.
  const [artifactOpenFor, setArtifactOpenFor] = useState<string | null>(null);
  const connected = shown === undefined ? undefined : artifactsOf(shown.entry);
  const artifact =
    shown === undefined || connected === undefined
      ? undefined
      : boardCodeArtifactShown(connected.artifacts, artifactPicks[shown.id], connected.rewrites);
  const artifactFull = artifact !== undefined && artifactOpenFor === shown?.id;
  // Only the artifact in view is drawn: none behind a hidden pane, or under a phone's conversation.
  const drawn =
    shown === undefined ||
    artifact === undefined ||
    !(artifactFull || (!listFirst && !artifactHidden))
      ? null
      : renderArtifact(shown.entry, artifact);

  if (entries.length === 0) {
    return (
      <div
        data-board-code
        className="relative z-10 grid min-h-0 flex-1 place-items-center overflow-y-auto p-6 scrollbar-gutter-both"
      >
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <h2 className="text-ui-md font-semibold text-foreground">No agents on this board yet</h2>
          {offer === null ? null : <Offer offer={offer} onAct={onOffer} centered />}
        </div>
      </div>
    );
  }

  return (
    <div ref={observeView} data-board-code className="relative z-10 flex min-h-0 flex-1">
      <nav
        aria-label="Agents on this board"
        data-code-agents-folded={folded ? "" : undefined}
        className={cn(
          "relative flex min-h-0 shrink-0 flex-col border-e border-board-hairline @max-xl/board:w-full! @max-xl/board:max-w-none @max-xl/board:border-e-0",
          folded ? "w-14" : "max-w-[40%]",
          opened && "@max-xl/board:hidden",
        )}
        style={
          folded
            ? undefined
            : ({
                [RESIZABLE_WIDTH_PROPERTY]: `${listWidth}px`,
                width: `var(${RESIZABLE_WIDTH_PROPERTY})`,
              } as CSSProperties)
        }
      >
        {folded ? null : (
          <RightPanelResizeHandle
            handlers={listHandlers}
            label="Resize the agents list"
            className="left-auto -right-1 @max-xl/board:hidden"
            onDoubleClick={() => setListWidth(LIST_DEFAULT_WIDTH)}
          />
        )}
        <div
          className={cn(
            "flex h-12 shrink-0 items-center border-b border-board-hairline @max-xl/board:hidden",
            folded ? "justify-center" : "gap-2 ps-4 pe-2",
          )}
        >
          {folded ? null : (
            <h2 className="min-w-0 flex-1 truncate text-ui-sm font-semibold text-foreground">
              Agents
            </h2>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={folded ? "Unfold the list" : "Fold the list"}
                  aria-expanded={!folded}
                  onClick={() => setFoldChoice(!folded)}
                />
              }
            >
              {folded ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
            </TooltipTrigger>
            <TooltipPopup side={folded ? "right" : "bottom"}>
              {folded ? "Unfold the list" : "Fold the list"}
            </TooltipPopup>
          </Tooltip>
        </div>
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto",
            folded ? "px-1.5 py-2" : "p-2",
          )}
        >
          {groups.map((group, index) => (
            <section key={group.rows[0]?.id} className="flex w-full flex-col gap-0.5">
              <h2
                className={cn(
                  "px-2 pt-1 text-2xs font-semibold text-muted-foreground",
                  folded && "sr-only",
                )}
              >
                {group.title === null ? "Your agents" : group.title}
              </h2>
              {folded && index > 0 ? (
                <span aria-hidden className="mx-2 mb-2 border-t border-board-hairline" />
              ) : null}
              <ul className="flex flex-col gap-0.5">
                {group.rows.map((row) => {
                  const current = shown?.id === row.id;
                  const model = row.run?.model ?? row.entry.model;
                  const rowClass = cn(
                    "flex w-full min-w-0 rounded-lg text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    folded
                      ? "flex-col items-center gap-1 px-1 py-1.5"
                      : "items-start gap-2.5 px-2 py-2",
                    current && "bg-accent",
                    row.status.kind === "needs-you" && "ring-1 ring-warning/50 ring-inset",
                  );
                  const face = (
                    <AgentFace
                      name={row.entry.personName}
                      color={row.entry.color}
                      imageUrl={row.entry.picture}
                      icon={boardAgentIcon([model])}
                      className="size-6 text-2xs"
                    />
                  );
                  const count =
                    suggestions === undefined || suggestingRow !== row.id ? null : (
                      <SuggestionsCount
                        waiting={suggestions.waiting}
                        folded={folded}
                        onOpen={suggestions.onOpen}
                      />
                    );
                  if (folded) {
                    return (
                      <li key={row.id} className="relative">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                aria-current={current ? "true" : undefined}
                                aria-label={`${row.entry.name}: ${lineOf(row)}`}
                                data-code-agent={row.id}
                                className={rowClass}
                                onClick={() => onPick(row.id)}
                              />
                            }
                          >
                            {face}
                            <StateMark status={row.status} />
                          </TooltipTrigger>
                          <TooltipPopup side="right">
                            <span className="flex flex-col">
                              <span className="font-medium">{row.entry.name}</span>
                              <span>{lineOf(row)}</span>
                            </span>
                          </TooltipPopup>
                        </Tooltip>
                        {count}
                      </li>
                    );
                  }
                  return (
                    <li key={row.id} className="relative">
                      <button
                        type="button"
                        aria-current={current ? "true" : undefined}
                        data-code-agent={row.id}
                        className={cn(rowClass, count !== null && "pe-12")}
                        onClick={() => onPick(row.id)}
                      >
                        <span className="pt-0.5">{face}</span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex min-w-0 items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-ui-sm font-medium text-foreground">
                              {row.entry.name}
                            </span>
                            <LastActive at={row.activity} />
                          </span>
                          {model === undefined || model === "" ? null : (
                            <span className="truncate text-xs text-muted-foreground">{model}</span>
                          )}
                          <StateLine status={row.status} line={lineOf(row)} />
                        </span>
                      </button>
                      {count}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {offer === null ? null : (
          <div
            className={cn(
              "shrink-0 border-t border-board-hairline",
              folded ? "flex justify-center py-2 empty:hidden" : "p-3",
            )}
          >
            <Offer offer={offer} onAct={onOffer} folded={folded} />
          </div>
        )}
      </nav>
      <section
        aria-label={shown === undefined ? "Agent" : shown.entry.name}
        className={cn("flex min-h-0 min-w-0 flex-1", !opened && "@max-xl/board:hidden")}
      >
        {shown === undefined ? null : (
          <>
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col",
                artifactFull && "@max-xl/board:hidden",
              )}
            >
              {/* As tall as the list's top and the artifact's header: one row across the view. */}
              <header className="flex h-12 shrink-0 items-center gap-2 border-b border-board-hairline px-3">
                <span className="hidden @max-xl/board:flex">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Back to the agents"
                    onClick={() => onPick(null)}
                  >
                    <ArrowLeftIcon />
                  </Button>
                </span>
                <AgentFace
                  name={shown.entry.personName}
                  color={shown.entry.color}
                  imageUrl={shown.entry.picture}
                  icon={boardAgentIcon([shown.run?.model ?? shown.entry.model])}
                  className="size-6 text-2xs"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <h2 className="truncate text-ui-sm font-semibold text-foreground">
                    {shown.entry.name}
                  </h2>
                  <p className="truncate text-xs text-muted-foreground">
                    {[
                      shown.own ? "Your agent" : `${shown.whose}'s agent`,
                      shown.run?.model ?? shown.entry.model,
                    ]
                      .filter((part) => part !== undefined && part !== "")
                      .join(" · ")}
                  </p>
                </div>
                {/* The open list says what each agent is doing; a folded one shows only a mark. */}
                {folded ? (
                  <StateLine
                    status={shown.status}
                    line={lineOf(shown)}
                    className="max-w-[40%] @max-xl/board:hidden"
                  />
                ) : null}
                {artifact === undefined ? null : (
                  <span className={artifactHidden ? "flex" : "hidden @max-xl/board:flex"}>
                    <Button
                      size="xs"
                      variant="ghost"
                      data-code-artifact-show
                      onClick={() => {
                        setArtifactHidden(false);
                        setArtifactOpenFor(shown.id);
                      }}
                    >
                      <PanelRightOpenIcon />
                      <span className="max-w-40 truncate @max-xl/board:max-w-28">
                        Show {boardCodeArtifactName(artifact)}
                      </span>
                    </Button>
                  </span>
                )}
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Go to it on the board"
                        onClick={() => onShowOnBoard(shown.id)}
                      />
                    }
                  >
                    <LocateFixedIcon />
                  </TooltipTrigger>
                  <TooltipPopup side="bottom">Go to it on the board</TooltipPopup>
                </Tooltip>
              </header>
              <div className="flex min-h-0 flex-1 flex-col">{renderAgent(shown.entry)}</div>
            </div>
            {artifact === undefined || connected === undefined || drawn === null ? null : (
              <BoardCodeArtifactPane
                artifacts={connected.artifacts}
                shown={artifact}
                onPick={(next) => onPickArtifact(shown.entry, next)}
                line={
                  shown.own ? boardCodeRewritesLine(connected.artifacts, connected.rewrites) : null
                }
                tools={drawn.tools}
                full={artifactFull}
                onBack={() => setArtifactOpenFor(null)}
                onShowOnBoard={() => onShowArtifactOnBoard(artifact)}
                onHide={() => {
                  setArtifactHidden(true);
                  setArtifactOpenFor(null);
                }}
              >
                {drawn.node}
              </BoardCodeArtifactPane>
            )}
          </>
        )}
      </section>
    </div>
  );
}
