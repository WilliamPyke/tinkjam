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
  EllipsisIcon,
  MessagesSquareIcon,
  PlayIcon,
  SquareIcon,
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
import { BoardProgressLine, SLIDE_REPLY_SET_ASIDE } from "./RoomBoardArtifact";
import { BOARD_CARD_TOUCH_CLASS } from "./BoardChrome";
import type { BoardAgentOutcome } from "./boardAgents.logic";
import {
  type BoardPeople,
  boardAgentTurnLine,
  boardCardsLine,
  boardHtmlTitle,
  boardPersonName,
  isBoardHtmlArtifact,
} from "./roomBoard.logic";
import { RoomLiveContext, useBoxProgress, useBoxQueued } from "./roomBoardLive";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

type StopBoxAgent = () => Promise<AtomCommandResult<unknown, unknown>> | void;
type ResumeBoxAgent = () => Promise<AtomCommandResult<unknown, unknown>>;

const APPROVAL_FALLBACK = {
  command: "Command approval",
  "file-change": "File change approval",
  "file-read": "File read approval",
  permission: "App permission approval",
  "mcp-elicitation": "App access approval",
} as const;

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
            variant="outline"
            onPointerDown={stopPointer}
            onClick={() => onToArtifact(title)}
          >
            <AppWindowIcon />
            Put in an artifact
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

/**
 * The last few turns of a thread box: who asked what, with which cards, and the reply. While a
 * run is in flight, its prompt and who asked come last, before any reply has.
 */
export function BoxTurns({
  boxId,
  turns,
  setAside,
  people,
  onPageToArtifact,
}: {
  readonly boxId: string;
  readonly turns: ReadonlyArray<RoomBoxTurn>;
  /** The turns, as `guestId\nturnId`, whose reply a restore set aside, for this person. */
  readonly setAside?: ReadonlySet<string> | undefined;
  readonly people: BoardPeople;
  /** Puts the page the last reply wrote in a new artifact; absent when this person cannot. */
  readonly onPageToArtifact?: ((title: string | null) => void) | undefined;
}) {
  const running = useBoxProgress(boxId);
  const queued = useBoxQueued(boxId);
  if (turns.length === 0 && running === undefined) {
    return <p className="text-sm text-muted-foreground">No prompts yet.</p>;
  }
  const asked = [...(running === undefined ? [] : [running]), ...queued].filter(
    (run) => run.prompt !== undefined && run.prompt !== "",
  );
  return (
    <ol className="flex flex-col gap-2.5">
      {turns.map((turn, index) => (
        <li key={turn.id} className="flex flex-col gap-1 text-sm">
          <span className="text-2xs font-medium text-muted-foreground">
            {boardPersonName(people, turn.askedBy ?? turn.guestId)}
            {turn.model === undefined ? "" : ` · ${turn.model}`}
          </span>
          <p className="line-clamp-2 border-s border-board-ring-strong ps-2 [overflow-wrap:anywhere]">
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
        <li key={run.startedAt} className="flex flex-col gap-1 text-sm">
          <span className="text-2xs font-medium text-muted-foreground">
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

/**
 * What a box's agent is doing now: its phase, model and how long it has run, and the start of
 * what it is writing. Reads only its own box's run, so another box's tick does not render it.
 */
export function BoxProgress({
  boxId,
  fallback,
  approval,
  onStop,
  onResume,
  ended,
}: {
  readonly boxId: string;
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
    if (ended === undefined || ended === "ended") return null;
    return (
      <p
        role="status"
        className={cn(
          "flex items-center gap-1.5 text-xs font-medium",
          ended === "failed"
            ? "text-board-danger"
            : ended === "done"
              ? "text-foreground"
              : "text-muted-foreground",
        )}
      >
        {ended === "failed" ? (
          <CircleAlertIcon aria-hidden className="size-3.5" />
        ) : ended === "done" ? (
          <CircleCheckIcon aria-hidden className="size-3.5 text-board-ok" />
        ) : null}
        {ended === "failed" ? "Failed" : ended === "done" ? "Done" : "Stopped"}
      </p>
    );
  }
  const queued = progress.phase === "queued";
  const paused = queued && progress.held === true;
  const preview =
    progress.phase === "writing" && progress.preview !== undefined
      ? roomBoxExcerpt(progress.preview, ROOM_BOX_PROGRESS_PREVIEW_MAX_LENGTH)
      : paused
        ? onResume === undefined
          ? "Waiting to be resumed."
          : "Stopped. Resume to run this prompt, or remove it."
        : "";
  return (
    <div role="status" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1">
        <span
          className={cn(
            "me-auto flex min-w-0 items-center gap-1 truncate text-xs font-medium",
            progress.phase === "approval"
              ? "text-board-wait-text"
              : paused
                ? "text-muted-foreground"
                : "text-foreground",
          )}
        >
          <BoardProgressLine progress={progress} />
        </span>
        {paused && onResume !== undefined ? <BoxResumeButton onResume={onResume} /> : null}
        {onStop === undefined ? null : <BoxStopButton onStop={onStop} queued={queued} />}
      </div>
      {progress.phase === "approval" ? (
        approval
      ) : (
        // Four lines from the start of the run, so the box keeps its size as the reply streams.
        <p
          aria-hidden={preview === "" ? true : undefined}
          className={cn(
            "line-clamp-4 h-[calc(4lh+0.5rem)] rounded-md bg-board-sunken px-2 py-1 text-xs text-muted-foreground whitespace-pre-wrap ring-1 ring-board-hairline ring-inset [overflow-wrap:anywhere]",
            paused && "text-muted-foreground",
          )}
        >
          {preview}
        </p>
      )}
    </div>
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
      variant="outline"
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
              "flex flex-col gap-1 rounded-md px-2 py-1.5 text-xs",
              onResolve === undefined
                ? "border border-board-hairline"
                : "border-s-2 border-primary bg-board-sunken ring-1 ring-board-hairline ring-inset",
            )}
          >
            <span className="text-2xs font-medium text-muted-foreground">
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
              <div className="flex items-center justify-end gap-1">
                <div className="flex min-w-0 flex-1 items-center" onPointerDown={stopPointer}>
                  {model}
                </div>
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
                <Button
                  size="micro"
                  disabled={busy}
                  aria-label={`Send message from ${who}`}
                  onPointerDown={stopPointer}
                  onClick={() => onResolve(message, "send")}
                >
                  Send
                </Button>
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
  const main = options.filter(
    (option) => option.decision === "accept" || option.decision === "decline",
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
          onClick={() => onRespond(option.decision)}
        >
          {option.warning ? <TriangleAlertIcon aria-hidden /> : null}
          <span className="max-w-40 truncate">{option.label}</span>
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
      return <p className="text-2xs text-board-wait-text">Open the conversation to answer it.</p>;
    }
    return (
      <div
        role="group"
        aria-label="Question"
        className="flex flex-col gap-1.5 rounded-md bg-board-wait-soft px-2.5 py-2 text-xs"
        onPointerDown={stopPointer}
      >
        <p className="text-2xs font-medium text-board-wait-text">Waiting for your answer</p>
        <p
          className={cn(
            "whitespace-pre-wrap [overflow-wrap:anywhere]",
            full ? "max-h-40 overflow-y-auto" : "line-clamp-3",
          )}
        >
          {question.question}
        </p>
        {answer === undefined ? (
          <p className="text-2xs text-muted-foreground">
            Answer it in the conversation, from the board.
          </p>
        ) : (
          <div>
            <Button size="xs" variant="wait" onClick={answer}>
              <MessagesSquareIcon />
              Answer in the conversation
            </Button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-label="Approval"
      className="flex flex-col gap-1.5 rounded-md bg-board-wait-soft px-2.5 py-2 text-xs"
      onPointerDown={stopPointer}
    >
      <p className="text-2xs font-medium text-board-wait-text">Waiting for you to approve</p>
      <p
        className={cn(
          "font-mono text-2xs whitespace-pre-wrap [overflow-wrap:anywhere]",
          full ? "max-h-48 overflow-y-auto" : "line-clamp-2",
        )}
      >
        {approval.detail || APPROVAL_FALLBACK[approval.requestKind]}
      </p>
      {approval.responseCapability === "live" ? null : (
        <p className="text-2xs text-board-wait-text">
          The agent stopped. Open the conversation to go on.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <BoxApprovalActions
          options={approval.options}
          disabled={!canRespond || responding || approval.responseCapability !== "live"}
          onRespond={async (decision) => {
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
          }}
        />
      </div>
      {error === null ? null : (
        <p role="alert" className="text-2xs text-board-danger">
          {error}
        </p>
      )}
    </div>
  );
}
