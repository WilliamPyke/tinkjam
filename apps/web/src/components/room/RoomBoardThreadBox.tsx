import { useAtomValue } from "@effect/atom-react";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type ProviderApprovalDecision,
  type ProviderApprovalOption,
  ROOM_BOX_PROGRESS_PREVIEW_MAX_LENGTH,
  type RoomBoard,
  type RoomBoardAgentTurn,
  type RoomBoxTurn,
  type ScopedThreadRef,
  type ThreadGuestMessage,
} from "@t3tools/contracts";
import { shouldPreserveAssistantLineBreaks } from "@t3tools/shared/assistantLineBreaks";
import { roomBoxExcerpt } from "@t3tools/shared/roomBoard";
import {
  AppWindowIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  EllipsisIcon,
  HandIcon,
  LockIcon,
  type LucideIcon,
  MessagesSquareIcon,
  PauseIcon,
  PenLineIcon,
  PlayIcon,
  ShieldIcon,
  SparkleIcon,
  SquareIcon,
  TerminalIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import {
  createContext,
  type PointerEvent,
  type ReactNode,
  use,
  useState,
  useSyncExternalStore,
} from "react";

import { cn } from "~/lib/utils";
import { useEnvironmentScope } from "~/state/session";
import { environmentThreadDetails, threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

import { LazyChatMarkdown } from "../LazyChatMarkdown";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { guestMessageArtifactTitle } from "../chat/roomBoardPrompt";
import { SLIDE_REPLY_SET_ASIDE } from "./RoomBoardArtifact";
import { BOARD_ACCESS_LABELS, BOARD_ACCESS_SHORT } from "./boardAccess.logic";
import { BOARD_CARD_TOUCH_CLASS } from "./BoardChrome";
import { PersonFace } from "./BoardFaces";
import type { BoardAgentOutcome } from "./boardAgents.logic";
import {
  type BoardPeople,
  boardAgentTurnLine,
  boardCardsLine,
  boardCursorColor,
  boardHtmlTitle,
  boardPersonName,
  boardPersonOwnName,
  boardPersonPicture,
  boardProgressPhase,
  formatBoardElapsed,
  isBoardHtmlArtifact,
} from "./roomBoard.logic";
import {
  type BoxStep,
  RoomLiveContext,
  useBoardNow,
  useBoxAccess,
  useBoxProgress,
  useBoxQueued,
  useBoxSteps,
} from "./roomBoardLive";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

type StopBoxAgent = () => Promise<AtomCommandResult<unknown, unknown>> | void;
type ResumeBoxAgent = () => Promise<AtomCommandResult<unknown, unknown>>;

/** What an approval is for, in a few plain words, above the request itself. */
const APPROVAL_TITLES = {
  command: "Run a command",
  "file-change": "Change files",
  "file-read": "Read a file",
  permission: "Use an app's permission",
  "mcp-elicitation": "Use an app",
} as const;

/** A key that answers, shown in its button. A finger has no keys, so it sees none. */
const KeyHint = ({ children }: { readonly children: string }) => (
  <kbd
    aria-hidden
    className="-me-0.5 ms-0.5 grid h-4 min-w-4 place-items-center rounded-sm border border-current/35 px-0.5 font-mono text-3xs leading-none font-normal opacity-80 pointer-coarse:hidden"
  >
    {children}
  </kbd>
);

/** An agent's reply on a box, as markdown from someone's machine, so without raw HTML. */
export function BoxMarkdown({ text }: { readonly text: string }) {
  return (
    <LazyChatMarkdown
      text={text}
      cwd={undefined}
      lineBreaks={shouldPreserveAssistantLineBreaks(text)}
      parseRawHtml={false}
    />
  );
}

/**
 * A box's reply: as written, or, when it is a whole HTML page, what the page is called, with its
 * source a press away and, for the last reply, a way to put the page in an artifact window.
 */
function BoxReply({
  reply,
  onToArtifact,
}: {
  readonly reply: string;
  readonly onToArtifact: ((title: string | null) => void) | undefined;
}) {
  const [source, setSource] = useState(false);
  if (!isBoardHtmlArtifact(reply)) {
    return <BoxMarkdown text={reply} />;
  }
  const title = boardHtmlTitle(reply);
  return (
    <div className="flex flex-col gap-1">
      <p className="truncate">Wrote an HTML page{title === null ? "" : ` · ${title}`}</p>
      <div className="flex flex-wrap gap-1">
        {onToArtifact === undefined ? null : (
          <Button
            size="micro"
            variant="ghost-muted"
            onPointerDown={stopPointer}
            onClick={() => onToArtifact(title)}
          >
            <AppWindowIcon />
            Put in a page
          </Button>
        )}
        <Button
          size="micro"
          variant="ghost-muted"
          aria-expanded={source}
          onPointerDown={stopPointer}
          onClick={() => setSource((shown) => !shown)}
        >
          {source ? "Hide source" : "Show source"}
        </Button>
      </div>
      {source ? (
        <pre
          data-board-scroll
          className="max-h-40 overflow-auto rounded-md bg-board-sunken px-2 py-1 font-mono text-2xs whitespace-pre-wrap ring-1 ring-board-hairline ring-inset [overflow-wrap:anywhere]"
        >
          {reply}
        </pre>
      ) : null}
    </div>
  );
}

/** When a turn was asked, as a clock reads it: "14:02". */
const turnClock = (at: string) =>
  new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Who wrote a line of a conversation, with their face and, once known, when. */
function TurnHead({
  people,
  guestId,
  at,
  meta,
}: {
  readonly people: BoardPeople;
  readonly guestId: string | undefined;
  readonly at?: string | undefined;
  readonly meta?: string | undefined;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <PersonFace
        name={boardPersonOwnName(people, guestId)}
        color={boardCursorColor(people.guests, guestId)}
        imageUrl={boardPersonPicture(people, guestId)}
        className="size-5 text-3xs"
      />
      <span className="truncate font-medium">{boardPersonName(people, guestId)}</span>
      {at === undefined ? null : (
        <span className="shrink-0 font-mono text-3xs text-faint">{turnClock(at)}</span>
      )}
      {meta === undefined ? null : <span className="shrink-0 text-2xs text-faint">{meta}</span>}
    </span>
  );
}

/**
 * The last few turns of a thread box: who asked what, with which cards, and the reply. While a
 * run is in flight, its prompt and who asked come last, before any reply has. In a panel
 * (`conversation`) each prompt is whole, under its asker's face, and each reply under its agent.
 */
export function BoxTurns({
  boxId,
  turns,
  setAside,
  people,
  onPageToArtifact,
  conversation = false,
}: {
  readonly boxId: string;
  readonly turns: ReadonlyArray<RoomBoxTurn>;
  /** The turns, as `guestId\nturnId`, whose reply a restore set aside, for this person. */
  readonly setAside?: ReadonlySet<string> | undefined;
  readonly people: BoardPeople;
  /** Puts the page the last reply wrote in a new artifact; absent when this person cannot. */
  readonly onPageToArtifact?: ((title: string | null) => void) | undefined;
  readonly conversation?: boolean;
}) {
  const running = useBoxProgress(boxId);
  const queued = useBoxQueued(boxId);
  // A box nobody has asked yet shows only that it is ready, below.
  if (turns.length === 0 && running === undefined) return null;
  const asked = [...(running === undefined ? [] : [running]), ...queued].filter(
    (run) => run.prompt !== undefined && run.prompt !== "",
  );
  if (conversation) {
    const prompt =
      "rounded-lg px-3 py-2 whitespace-pre-wrap ring-1 ring-inset [overflow-wrap:anywhere]";
    return (
      <ol className="flex flex-col gap-4 text-ui-sm">
        {turns.map((turn, index) => (
          <li key={turn.id} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <TurnHead people={people} guestId={turn.askedBy ?? turn.guestId} at={turn.at} />
              <p className={cn(prompt, "ring-board-hairline")}>{turn.prompt}</p>
              {turn.cards === undefined || turn.cards.length === 0 ? null : (
                <p className="truncate text-2xs text-muted-foreground">
                  With {boardCardsLine(turn.cards, people)}
                </p>
              )}
            </div>
            {turn.reply === "" ? null : (
              <div className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2 font-medium">
                  <SparkleIcon aria-hidden className="size-3.5 text-primary" />
                  {turn.model ?? "Agent"}
                </span>
                <div className="leading-relaxed">
                  <BoxReply
                    reply={turn.reply}
                    onToArtifact={index === turns.length - 1 ? onPageToArtifact : undefined}
                  />
                </div>
              </div>
            )}
            {setAside?.has(`${turn.guestId ?? ""}\n${turn.id}`) === true ? (
              <p className="text-2xs text-muted-foreground">{SLIDE_REPLY_SET_ASIDE}</p>
            ) : null}
          </li>
        ))}
        {asked.map((run) => (
          <li key={run.startedAt} className="flex flex-col gap-1.5">
            <TurnHead
              people={people}
              guestId={run.askedBy ?? run.guestId}
              meta={run.phase === "queued" ? (run.held === true ? "Paused" : "Queued") : undefined}
            />
            <p
              className={cn(
                prompt,
                run.phase === "queued"
                  ? "text-muted-foreground ring-board-hairline"
                  : "ring-board-ring-strong",
              )}
            >
              {run.prompt}
            </p>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ol className="flex flex-col gap-2.5">
      {turns.map((turn, index) => (
        <li key={turn.id} className="flex flex-col gap-1 text-ui-sm">
          <span className="text-2xs text-faint">
            {boardPersonName(people, turn.askedBy ?? turn.guestId)}
            {turn.model === undefined ? "" : ` · ${turn.model}`}
          </span>
          <p className="line-clamp-2 border-s border-board-ring-strong ps-2 text-muted-foreground [overflow-wrap:anywhere]">
            {turn.prompt}
          </p>
          {turn.cards === undefined || turn.cards.length === 0 ? null : (
            <p className="truncate text-2xs text-muted-foreground">
              With {boardCardsLine(turn.cards, people)}
            </p>
          )}
          {turn.reply === "" ? null : (
            <BoxReply
              reply={turn.reply}
              onToArtifact={index === turns.length - 1 ? onPageToArtifact : undefined}
            />
          )}
          {setAside?.has(`${turn.guestId ?? ""}\n${turn.id}`) === true ? (
            <p className="text-2xs text-muted-foreground">{SLIDE_REPLY_SET_ASIDE}</p>
          ) : null}
        </li>
      ))}
      {asked.map((run) => (
        <li key={run.startedAt} className="flex flex-col gap-1 text-ui-sm">
          <span className="text-2xs text-faint">
            {boardPersonName(people, run.askedBy ?? run.guestId)}
            {run.phase === "queued" ? (run.held === true ? " · Paused" : " · Queued") : ""}
          </span>
          <p
            className={cn(
              "line-clamp-2 border-s ps-2 [overflow-wrap:anywhere]",
              run.phase === "queued"
                ? "border-board-hairline text-muted-foreground"
                : "border-primary/60",
            )}
          >
            {run.prompt}
          </p>
        </li>
      ))}
    </ol>
  );
}

/**
 * What a box's agent last did to the board, for everyone to see, with a way to find those cards
 * and, for the owner and whoever asked for it, to take it all back or do it again.
 */
export function BoxBoardWork({
  turn,
  onShow,
  onUndo,
}: {
  readonly turn: RoomBoardAgentTurn;
  readonly onShow: () => void;
  /** Absent for whoever may not undo it. */
  readonly onUndo: ((undone: boolean) => void) | undefined;
}) {
  const line = boardAgentTurnLine(turn);
  if (line === "") return null;
  const undone = turn.undone === true;
  return (
    <div
      role="group"
      aria-label="What the agent did on the board"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-muted-foreground"
    >
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {undone ? `Undone: ${line.charAt(0).toLowerCase()}${line.slice(1)}` : line}
      </p>
      <div className={cn("flex gap-1", BOARD_CARD_TOUCH_CLASS)}>
        {undone ? null : (
          <Button
            size="micro-touch"
            variant="ghost-muted"
            onPointerDown={stopPointer}
            onClick={onShow}
          >
            Show on board
          </Button>
        )}
        {onUndo === undefined ? null : (
          <Button
            size="micro-touch"
            variant="ghost-muted"
            onPointerDown={stopPointer}
            onClick={() => onUndo(!undone)}
          >
            {undone ? "Redo" : "Undo"}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * A box's edge while its agent runs: a cobalt line along the top while it works, a yellow ring
 * while it waits on someone's approval. Only what the run reports; a box at rest keeps its plain
 * edge. Reads one word from the live store, so a run's tick renders nothing until its state changes.
 */
export function BoxStateEdge({ boxId }: { readonly boxId: string }) {
  const store = use(RoomLiveContext);
  const state = useSyncExternalStore(store.subscribe, () => {
    const progress = store.box(boxId);
    // A prompt still in the queue is neither: its box stays at rest until the run starts.
    if (progress === undefined || progress.phase === "queued") return null;
    return progress.phase === "approval" ? "needs-you" : "working";
  });
  if (state === null) return null;
  return (
    <span
      aria-hidden
      data-box-state={state}
      className={cn(
        "pointer-events-none absolute -inset-px z-0 rounded-[inherit]",
        state === "working"
          ? "bg-linear-to-r from-primary via-primary/70 to-primary/10 [mask:linear-gradient(#000,#000)_top/100%_2px_no-repeat]"
          : "border border-board-wait ring-3 ring-board-wait-soft",
      )}
    />
  );
}

const STEP_ICONS: Readonly<Record<BoxStep["phase"], LucideIcon>> = {
  thinking: SparkleIcon,
  tool: TerminalIcon,
  writing: PenLineIcon,
  approval: HandIcon,
};

/** A step's length as a stopwatch reads: "0:12", "6:40". */
const stepClock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** How long a run has gone, on the board's shared clock: only this renders on a tick. */
function BoxElapsed({ since }: { readonly since: string }) {
  const now = useBoardNow();
  return <>{formatBoardElapsed(now - Date.parse(since))}</>;
}

/**
 * What a box's run did before what it does now, as this page saw it: each step's mark, its few
 * words, and how long it took. Nothing for a run that has only just begun.
 */
function BoxSteps({ boxId }: { readonly boxId: string }) {
  const steps = useBoxSteps(boxId);
  if (steps.length < 2) return null;
  return (
    <ol aria-label="What it did so far" className="flex flex-col">
      {steps.slice(0, -1).map((step, index) => {
        const Icon = STEP_ICONS[step.phase];
        const next = steps[index + 1];
        return (
          <li key={step.at} className="flex h-5.5 items-center gap-2 text-xs text-muted-foreground">
            <span className="flex w-4.5 shrink-0 justify-center text-faint">
              <Icon aria-hidden className="size-3" />
            </span>
            <span className="min-w-0 flex-1 truncate">{boardProgressPhase(step)}</span>
            {next === undefined ? null : (
              <span className="shrink-0 font-mono text-3xs text-faint">
                {stepClock(next.at - step.at)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** A box's one line of state: a mark, the words, and a time or count in mono at its end. */
function BoxStateLine({
  icon: Icon,
  tone = "plain",
  meta,
  children,
  ...props
}: {
  readonly icon?: LucideIcon | undefined;
  readonly tone?: "plain" | "quiet" | "working" | "wait" | "ok" | "danger";
  /** What stands at the line's end, in mono. */
  readonly meta?: ReactNode;
  readonly children: ReactNode;
  readonly role?: "status";
}) {
  return (
    <p
      {...props}
      className={cn(
        "flex min-w-0 items-center gap-2 text-ui-sm leading-snug font-medium",
        tone === "quiet" ? "font-normal text-muted-foreground" : "text-foreground",
        tone === "wait" && "text-board-wait-text",
      )}
    >
      {Icon === undefined ? null : (
        <span
          className={cn(
            "flex w-4.5 shrink-0 justify-center",
            tone === "working" && "text-primary",
            tone === "ok" && "text-board-ok",
            tone === "danger" && "text-board-danger",
            tone === "quiet" && "text-faint",
          )}
        >
          <Icon aria-hidden className="size-3.5" />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {meta == null ? null : (
        <span className="shrink-0 font-mono text-3xs font-normal text-faint">{meta}</span>
      )}
    </p>
  );
}

/**
 * What a box's agent is doing now: one line for its state with how long it has run, the steps
 * before it, and the start of what it is writing. At rest it says it is ready, or how its last
 * run ended. Reads only its own box's run, so another box's tick does not render it.
 */
export function BoxProgress({
  boxId,
  fallback,
  approval,
  onStop,
  onResume,
  ended,
  ready = false,
  framed = false,
}: {
  readonly boxId: string;
  /** In a panel: a run sits in its own card, edged as its box is while it works or waits. */
  readonly framed?: boolean;
  /** Says "Ready" while nothing runs and no run has ended: an agent box's, not a chat's card. */
  readonly ready?: boolean;
  /** What shows when the server reports no runs for boxes, or none for this one. */
  readonly fallback?: ReactNode;
  /** Mounted only while the run waits on approval, so it reads the box's requests only then. */
  readonly approval?: ReactNode;
  /** Absent where this person may not stop the box's agent. */
  readonly onStop?: StopBoxAgent | undefined;
  /** Runs a queue a Stop paused. Absent where this person may not. */
  readonly onResume?: ResumeBoxAgent | undefined;
  /** How its last run ended, shown where the working status was until the next run. */
  readonly ended?: BoardAgentOutcome | undefined;
}) {
  const progress = useBoxProgress(boxId);
  if (progress === undefined) {
    if (fallback != null) return fallback;
    if (ended === undefined || ended === "ended") {
      return ready ? <BoxStateLine tone="quiet">Ready</BoxStateLine> : null;
    }
    return (
      <BoxStateLine
        role="status"
        icon={
          ended === "failed" ? CircleAlertIcon : ended === "done" ? CircleCheckIcon : SquareIcon
        }
        tone={ended === "failed" ? "danger" : ended === "done" ? "ok" : "quiet"}
      >
        {ended === "failed" ? "Failed" : ended === "done" ? "Done" : "Stopped"}
      </BoxStateLine>
    );
  }
  const queued = progress.phase === "queued";
  const paused = queued && progress.held === true;
  const waits = progress.phase === "approval";
  const preview =
    progress.phase === "writing" && progress.preview !== undefined
      ? roomBoxExcerpt(progress.preview, ROOM_BOX_PROGRESS_PREVIEW_MAX_LENGTH)
      : paused
        ? onResume === undefined
          ? "Waiting to be resumed."
          : "Stopped. Resume to run this prompt, or remove it."
        : "";
  const line = (
    <div className="flex min-w-0 items-center gap-1">
      <div className="min-w-0 flex-1">
        <BoxStateLine
          icon={paused ? PauseIcon : queued ? ClockIcon : STEP_ICONS[progress.phase]}
          tone={waits ? "wait" : queued ? "quiet" : "working"}
          meta={paused ? undefined : <BoxElapsed since={progress.startedAt} />}
        >
          {paused ? "Paused" : boardProgressPhase(progress)}
        </BoxStateLine>
      </div>
      {paused && onResume !== undefined ? <BoxResumeButton onResume={onResume} /> : null}
      {onStop === undefined ? null : <BoxStopButton onStop={onStop} queued={queued} />}
    </div>
  );
  if (waits) {
    // The one yellow on a box: its agent waits for a person. Whose it is gets the request below.
    return (
      <div
        role="status"
        className={cn(
          "relative flex flex-col gap-1.5 rounded-md bg-board-wait-soft p-2.5",
          framed && "rounded-lg p-3",
        )}
      >
        {framed ? <BoxStateEdge boxId={boxId} /> : null}
        {line}
        {approval}
      </div>
    );
  }
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col gap-1",
        framed && "relative rounded-lg p-3 ring-1 ring-board-hairline ring-inset",
      )}
    >
      {framed && !queued ? <BoxStateEdge boxId={boxId} /> : null}
      {line}
      {queued ? null : <BoxSteps boxId={boxId} />}
      {preview === "" ? null : (
        <p className="line-clamp-3 ps-6.5 text-ui-sm leading-snug whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
          {preview}
        </p>
      )}
    </div>
  );
}

/**
 * What a box's agent may do without asking, in two words on its head, once a run of it has said.
 * Full access is the only one in red: that agent changes files and runs commands unasked.
 */
export function BoxAccessChip({ boxId }: { readonly boxId: string }) {
  const access = useBoxAccess(boxId);
  if (access === undefined) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-box-access={access}
            className={cn(
              "flex h-5 shrink-0 items-center gap-1 rounded-sm ps-1.25 pe-1.75 text-2xs whitespace-nowrap ring-1 ring-board-hairline ring-inset",
              access === "full-access" ? "text-board-danger" : "text-muted-foreground",
            )}
          />
        }
      >
        <ShieldIcon aria-hidden className="size-3" />
        {BOARD_ACCESS_SHORT[access]}
      </TooltipTrigger>
      <TooltipPopup side="top">{BOARD_ACCESS_LABELS[access].description}</TooltipPopup>
    </Tooltip>
  );
}

/** The model a box's agent runs on, in mono under its name: the run's own while it runs. */
export function BoxModelLine({
  boxId,
  model,
  note,
}: {
  readonly boxId: string;
  readonly model: string | undefined;
  /** Why it cannot run now. */
  readonly note: string | undefined;
}) {
  const live = useBoxProgress(boxId)?.model;
  const parts = [live ?? model, note].filter((part) => part !== undefined && part !== "");
  if (parts.length === 0) return null;
  return (
    <span className="truncate font-mono text-3xs leading-tight text-faint">
      {parts.join(" · ")}
    </span>
  );
}

/**
 * Stops a box's agent: quiet beside its working status, or on its row in the Agents panel. While
 * the run shown still waits its turn, it takes that prompt out of the queue instead.
 */
export function BoxStopButton({
  onStop,
  queued = false,
}: {
  readonly onStop: StopBoxAgent;
  readonly queued?: boolean;
}) {
  const [stopping, setStopping] = useState(false);
  return (
    <Button
      size="micro"
      variant="ghost-muted"
      aria-label={queued ? "Remove this prompt" : "Stop the agent"}
      aria-busy={stopping}
      disabled={stopping}
      onPointerDown={stopPointer}
      onClick={async (event) => {
        event.stopPropagation();
        if (stopping) return;
        setStopping(true);
        const result = await onStop();
        setStopping(false);
        if (result !== undefined && result._tag === "Failure") {
          toastManager.add({
            type: "error",
            title: queued ? "Could not remove the prompt" : "Could not stop the agent",
            description: "Try again.",
          });
        }
      }}
    >
      {stopping ? (
        <Spinner aria-hidden />
      ) : queued ? (
        <XIcon aria-hidden />
      ) : (
        <SquareIcon aria-hidden className="fill-current" />
      )}
      {queued ? "Remove" : "Stop"}
    </Button>
  );
}

/** Runs the prompts a Stop left waiting in a box's queue. */
function BoxResumeButton({ onResume }: { readonly onResume: ResumeBoxAgent }) {
  const [resuming, setResuming] = useState(false);
  return (
    <Button
      size="micro"
      variant="ghost-muted"
      aria-busy={resuming}
      disabled={resuming}
      onPointerDown={stopPointer}
      onClick={async (event) => {
        event.stopPropagation();
        if (resuming) return;
        setResuming(true);
        const result = await onResume();
        setResuming(false);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          toastManager.add({ type: "error", title: "Could not resume", description: "Try again." });
        }
      }}
    >
      {resuming ? <Spinner aria-hidden /> : <PlayIcon aria-hidden />}
      Resume
    </Button>
  );
}

/**
 * The guests' requests for a box that wait for the owner: who asked, what, and the artifact the
 * reply would rewrite. The owner sends or dismisses each; everyone else sees it waiting.
 */
export function BoxRequests({
  requests,
  board,
  people,
  onResolve,
  resolving,
  model,
}: {
  readonly requests: ReadonlyArray<ThreadGuestMessage>;
  readonly board: RoomBoard;
  readonly people: BoardPeople;
  /** The owner's way to send or dismiss one. Absent for guests. */
  readonly onResolve:
    | ((message: ThreadGuestMessage, decision: "send" | "dismiss") => void)
    | undefined;
  readonly resolving: ReadonlySet<string>;
  /** Which model the owner's Send runs it on, and the way to change it. */
  readonly model?: ReactNode;
}) {
  if (requests.length === 0) return null;
  return (
    <ol className="flex flex-col gap-1.5" aria-label="Waiting for the owner">
      {requests.map((message) => {
        const who = boardPersonName(people, message.guestId);
        const artifact = guestMessageArtifactTitle(board, message);
        const busy = resolving.has(message.id);
        return (
          <li
            key={message.id}
            className={cn(
              "flex flex-col gap-1.5 rounded-md p-2.5 text-ui-sm",
              onResolve === undefined
                ? "ring-1 ring-board-hairline ring-inset"
                : "border-s-2 border-primary bg-card ring-1 ring-board-ring-strong ring-inset",
            )}
          >
            <span className="text-2xs text-muted-foreground">
              {who === "You" ? "You asked" : `${who} asked`}
              {artifact === null ? "" : ` · rewrites "${artifact}"`}
            </span>
            <p className="line-clamp-4 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {message.text || "Sent files"}
            </p>
            {onResolve === undefined ? (
              <p className="text-2xs text-muted-foreground">
                Waiting for {people.ownerName ?? "the owner"} to press Send
              </p>
            ) : (
              // Send first, as the one thing that puts these words before the agent.
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="micro"
                  disabled={busy}
                  aria-label={`Send message from ${who}`}
                  onPointerDown={stopPointer}
                  onClick={() => onResolve(message, "send")}
                >
                  Send
                </Button>
                <Button
                  size="micro"
                  variant="ghost-muted"
                  disabled={busy}
                  aria-label={`Dismiss message from ${who}`}
                  onPointerDown={stopPointer}
                  onClick={() => onResolve(message, "dismiss")}
                >
                  Dismiss
                </Button>
                <span className="flex min-w-0 items-center gap-1 font-mono text-3xs text-faint">
                  <LockIcon aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">Your agent has not seen this</span>
                </span>
                <div className="ms-auto flex min-w-0 items-center" onPointerDown={stopPointer}>
                  {model}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const APPROVAL_OPTIONS: ReadonlyArray<ProviderApprovalOption> = [
  { decision: "cancel", label: "Cancel" },
  { decision: "decline", label: "Decline" },
  { decision: "acceptForSession", label: "Always allow this session" },
  { decision: "accept", label: "Approve" },
];

/**
 * A box's answers to its agent's approval: Approve in the one yellow, Decline beside it, and the
 * rest in a menu. An answer that carries a warning says it.
 */
function BoxApprovalActions({
  options = APPROVAL_OPTIONS,
  disabled,
  onRespond,
}: {
  readonly options?: ReadonlyArray<ProviderApprovalOption> | undefined;
  readonly disabled: boolean;
  readonly onRespond: (decision: ProviderApprovalDecision) => void;
}) {
  // Approve first, then Decline, whichever way the agent listed them.
  const main = (["accept", "decline"] as const).flatMap((decision) =>
    options.filter((option) => option.decision === decision),
  );
  const more = options.filter(
    (option) => option.decision !== "accept" && option.decision !== "decline",
  );
  return (
    <>
      {main.map((option) => (
        <Button
          key={option.decision}
          size="xs"
          variant={option.decision === "accept" ? "wait" : "outline"}
          disabled={disabled}
          title={option.warning}
          aria-description={option.warning}
          aria-keyshortcuts={option.decision === "accept" ? "A" : "D"}
          onClick={() => onRespond(option.decision)}
        >
          {option.warning ? <TriangleAlertIcon aria-hidden /> : null}
          <span className="max-w-40 truncate">{option.label}</span>
          <KeyHint>{option.decision === "accept" ? "A" : "D"}</KeyHint>
        </Button>
      ))}
      {more.length === 0 ? null : (
        <Menu>
          <MenuTrigger
            disabled={disabled}
            render={<Button size="icon-xs" variant="outline" aria-label="More answers" />}
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup side="top" align="end" width="content">
            {more.map((option) => (
              <MenuItem
                key={option.decision}
                disabled={disabled}
                title={option.warning}
                aria-description={option.warning}
                onClick={() => onRespond(option.decision)}
              >
                {option.warning ? <TriangleAlertIcon aria-hidden /> : null}
                <span className="min-w-0 whitespace-normal wrap-break-word">{option.label}</span>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      )}
    </>
  );
}

/**
 * Where a question is answered instead of the box's own way: the slide editor's Agent tab leaves
 * the editor for the conversation, since the board's panel is hidden behind it.
 */
export const BoxAnswerContext = createContext<(() => void) | null>(null);

/**
 * The first approval a box's run waits on, for the person whose agent it is: what it asks, cut to
 * a couple of lines, and the thread page's own answers. A question shows here and is answered in
 * the conversation.
 */
export function BoxApproval({
  threadRef,
  onAnswer,
  full = false,
}: {
  readonly threadRef: ScopedThreadRef;
  /** Opens the box's conversation to answer its agent's question; absent where it cannot. */
  readonly onAnswer: (() => void) | undefined;
  /** Shows what it asks in full, as where it is answered away from its box. */
  readonly full?: boolean;
}) {
  const requests = useAtomValue(environmentThreadDetails.pendingRequestsAtom(threadRef));
  const approval = requests?.approvals[0];
  const question = requests?.userInputs[0]?.questions[0];
  const canRespond = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToApproval, { reportFailure: false });
  const answerHere = use(BoxAnswerContext);
  const answer = answerHere ?? onAnswer;
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (approval === undefined) {
    if (question === undefined) {
      if (requests == null) return null;
      // The agent waits on something only its conversation can answer, such as a link it asks for.
      return <p className="text-2xs text-board-wait-text">Open the chat to answer it.</p>;
    }
    return (
      <div
        role="group"
        aria-label="Question"
        className={cn("flex flex-col gap-1.5", full && "rounded-md bg-board-wait-soft p-2.5")}
        onPointerDown={stopPointer}
      >
        <p
          className={cn(
            "text-ui-sm leading-snug font-medium whitespace-pre-wrap [overflow-wrap:anywhere]",
            full ? "max-h-40 overflow-y-auto" : "line-clamp-3",
          )}
        >
          {question.question}
        </p>
        {answer === undefined ? (
          <p className="text-2xs text-muted-foreground">Answer it in the chat, from the board.</p>
        ) : (
          <div className="pt-0.5">
            <Button size="xs" variant="wait" onClick={answer}>
              <MessagesSquareIcon />
              Answer in the chat
            </Button>
          </div>
        )}
      </div>
    );
  }
  const live = canRespond && !responding && approval.responseCapability === "live";
  const respondWith = async (decision: ProviderApprovalDecision) => {
    if (!canRespond || responding) return;
    setResponding(true);
    setError(null);
    const result = await respond({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, requestId: approval.requestId, decision },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      setError("Could not send your answer. Try again.");
    }
    setResponding(false);
  };
  return (
    <BoxApprovalRequest
      kind={approval.requestKind}
      detail={approval.detail}
      options={approval.options}
      stopped={approval.responseCapability !== "live"}
      live={live}
      full={full}
      error={error}
      onRespond={(decision) => void respondWith(decision)}
      onOpen={answer}
    />
  );
}

/**
 * One approval a box's agent waits on: what it is for, the request itself in mono, and the
 * answers. A and D answer it only while the keyboard is on the request, never from the board.
 */
function BoxApprovalRequest({
  kind,
  detail,
  options,
  stopped,
  live,
  full,
  error,
  onRespond,
  onOpen,
}: {
  readonly kind: keyof typeof APPROVAL_TITLES;
  readonly detail: string | undefined;
  readonly options: ReadonlyArray<ProviderApprovalOption> | undefined;
  /** Its agent stopped: only its chat can go on. */
  readonly stopped: boolean;
  /** Whether an answer can be sent now. */
  readonly live: boolean;
  readonly full: boolean;
  readonly error: string | null;
  readonly onRespond: (decision: ProviderApprovalDecision) => void;
  /** Opens the chat, where what it wants to change can be read. */
  readonly onOpen: (() => void) | undefined;
}) {
  const offers = (decision: ProviderApprovalDecision) =>
    (options ?? APPROVAL_OPTIONS).some((option) => option.decision === decision);
  return (
    <div
      role="group"
      aria-label="Approval"
      tabIndex={0}
      className={cn(
        "flex flex-col gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-board-wait focus-visible:ring-inset",
        full && "rounded-md bg-board-wait-soft p-2.5",
      )}
      onPointerDown={stopPointer}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget && !(event.target instanceof HTMLButtonElement)) {
          return;
        }
        if (!live || event.ctrlKey || event.metaKey || event.altKey) return;
        const decision =
          event.key === "a" || event.key === "A"
            ? "accept"
            : event.key === "d" || event.key === "D"
              ? "decline"
              : null;
        if (decision === null || !offers(decision)) return;
        event.preventDefault();
        event.stopPropagation();
        onRespond(decision);
      }}
    >
      <p className="text-ui-sm leading-snug font-medium">{APPROVAL_TITLES[kind]}</p>
      {detail ? (
        <p
          className={cn(
            "font-mono text-3xs leading-snug whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]",
            full ? "max-h-48 overflow-y-auto" : "line-clamp-2",
          )}
        >
          {detail}
        </p>
      ) : null}
      {stopped ? (
        <p className="text-2xs text-board-wait-text">The agent stopped. Open the chat to go on.</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
        <BoxApprovalActions options={options} disabled={!live} onRespond={onRespond} />
        {onOpen === undefined ? null : (
          <button
            type="button"
            className="ms-auto rounded-sm text-2xs text-muted-foreground underline decoration-board-ring-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={onOpen}
          >
            {kind === "file-change" ? "View changes" : "Open the chat"}
          </button>
        )}
      </div>
      {error === null ? null : (
        <p role="alert" className="text-2xs text-board-danger">
          {error}
        </p>
      )}
    </div>
  );
}
