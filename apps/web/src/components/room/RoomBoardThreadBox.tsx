import { useAtomValue } from "@effect/atom-react";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  ROOM_BOX_PROGRESS_PREVIEW_MAX_LENGTH,
  type RoomBoard,
  type RoomBoardAgentTurn,
  type RoomBoxTurn,
  type ScopedThreadRef,
  type ThreadGuestMessage,
} from "@t3tools/contracts";
import { shouldPreserveAssistantLineBreaks } from "@t3tools/shared/assistantLineBreaks";
import { roomBoxExcerpt } from "@t3tools/shared/roomBoard";
import { AppWindowIcon, MessagesSquareIcon, SquareIcon, XIcon } from "lucide-react";
import {
  createContext,
  type MouseEvent,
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
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { ComposerPendingApprovalActions } from "../chat/ComposerPendingApprovalActions";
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
      className="text-ui-md/normal board-far:text-(length:--board-far-text)/snug"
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
          className="max-h-40 overflow-auto rounded-md bg-foreground/4 px-2 py-1 font-mono text-2xs whitespace-pre-wrap [overflow-wrap:anywhere]"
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
  box,
  onPageToArtifact,
}: {
  readonly boxId: string;
  /** Whose box it is: their own requests are not said to be theirs again. */
  readonly box?: { readonly guestId?: string | undefined } | undefined;
  readonly turns: ReadonlyArray<RoomBoxTurn>;
  /** The turns, as `guestId\nturnId`, whose reply a restore set aside, for this person. */
  readonly setAside?: ReadonlySet<string> | undefined;
  readonly people: BoardPeople;
  /** Puts the page the last reply wrote in a new artifact; absent when this person cannot. */
  readonly onPageToArtifact?: ((title: string | null) => void) | undefined;
}) {
  const running = useBoxProgress(boxId);
  const queued = useBoxQueued(boxId);
  const asked = [...(running === undefined ? [] : [running]), ...queued].filter(
    (run) => run.prompt !== undefined && run.prompt !== "",
  );
  if (turns.length === 0 && asked.length === 0) return null;
  // Said only of a request that is not the box's own person's, and never of the reader's own.
  const asker = (guestId: string | undefined) => {
    const who = boardPersonName(people, guestId);
    return who === "You" || (box !== undefined && (guestId ?? null) === (box.guestId ?? null))
      ? null
      : who;
  };
  return (
    <ol className="flex flex-col gap-3 text-ui-md/normal board-far:text-(length:--board-far-text) board-far:leading-snug">
      {turns.map((turn, index) => (
        <li key={turn.id} className="flex flex-col gap-1.5 board-far:not-last:hidden" data-box-turn>
          <BoxRequest who={asker(turn.askedBy ?? turn.guestId)} text={turn.prompt} />
          {turn.cards === undefined || turn.cards.length === 0 ? null : (
            <p className="truncate text-xs text-muted-foreground board-far:hidden">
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
            <p className="text-2xs text-warning-foreground">{SLIDE_REPLY_SET_ASIDE}</p>
          ) : null}
        </li>
      ))}
      {asked.map((run) => (
        <li
          key={run.startedAt}
          className="flex flex-col gap-1.5 board-far:not-last:hidden"
          data-box-turn
        >
          <BoxRequest
            who={asker(run.askedBy ?? run.guestId)}
            waiting={run.phase !== "queued" ? undefined : run.held === true ? "Paused" : "Queued"}
            text={run.prompt ?? ""}
          />
        </li>
      ))}
    </ol>
  );
}

/** What was asked of a box, once, in the quiet tone above its reply. */
function BoxRequest({
  who,
  waiting,
  text,
}: {
  /** Who asked, where that is neither the reader nor the box's own person. */
  readonly who: string | null;
  /** "Queued" or "Paused", for a request not yet run. */
  readonly waiting?: string | undefined;
  readonly text: string;
}) {
  const lead = [waiting, who === null ? undefined : `${who} asked`].filter(
    (part) => part !== undefined,
  );
  return (
    <p
      className="line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere] board-far:not-last:hidden board-far:text-(length:--board-far-text)"
      data-box-request
    >
      {lead.length === 0 ? null : <span className="font-medium">{lead.join(" · ")}: </span>}
      {text}
    </p>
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
      className={cn(
        "flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground",
        BOARD_CARD_TOUCH_CLASS,
      )}
    >
      <p className="min-w-0 [overflow-wrap:anywhere]">
        {undone ? `Undone: ${line.charAt(0).toLowerCase()}${line.slice(1)}` : line}
      </p>
      {undone ? null : (
        <BoxTextLink label="Show on board" onClick={onShow}>
          Show
        </BoxTextLink>
      )}
      {onUndo === undefined ? null : (
        <BoxTextLink onClick={() => onUndo(!undone)}>{undone ? "Redo" : "Undo"}</BoxTextLink>
      )}
    </div>
  );
}

/** An action in a box's quiet lines: accent words at the line's own size, no button around them. */
function BoxTextLink({
  label,
  busy = false,
  onClick,
  children,
}: {
  /** Its full name, where its word alone is short for it. */
  readonly label?: string | undefined;
  readonly busy?: boolean;
  readonly onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={busy}
      className="relative shrink-0 cursor-pointer rounded-sm font-semibold text-accent-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-64 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
      onPointerDown={stopPointer}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * A box's edge while its agent runs: the accent while it works, the warning tone while it waits on
 * someone's approval. Only what the run reports; a box at rest keeps its plain edge. Reads one word
 * from the live store, so a run's tick renders nothing here until its state changes.
 */
export function BoxStateEdge({
  boxId,
  halo = false,
}: {
  readonly boxId: string;
  /** On an agent box: the accent's tint round the edge while it works, and nothing else. */
  readonly halo?: boolean;
}) {
  const store = use(RoomLiveContext);
  const state = useSyncExternalStore(store.subscribe, () => {
    const progress = store.box(boxId);
    return progress === undefined ? null : progress.phase === "approval" ? "needs-you" : "working";
  });
  if (state === null) return null;
  return (
    <span
      aria-hidden
      data-box-state={state}
      className={cn(
        "pointer-events-none absolute -inset-px z-0 rounded-[inherit] border",
        state === "working" ? "border-primary" : "border-warning",
        halo && state === "working" && "ring-3 ring-accent-tint",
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
  headed = false,
  stopInField = false,
}: {
  /** Its card's header says the state, so it is not said again here. */
  readonly headed?: boolean;
  /** The field below turns its Send into Stop while the agent works, so none shows here. */
  readonly stopInField?: boolean;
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
    // A run that ended well leaves its reply; only one that did not is said.
    if (ended !== "failed" && ended !== "stopped") return null;
    return (
      <p
        role="status"
        data-box-ended={ended}
        className={cn(
          "text-xs",
          ended === "failed" ? "text-error-foreground" : "text-muted-foreground",
        )}
      >
        {ended === "failed" ? "Failed" : "Stopped"}
      </p>
    );
  }
  const queued = progress.phase === "queued";
  const paused = queued && progress.held === true;
  const preview =
    progress.phase === "writing" && progress.preview !== undefined
      ? roomBoxExcerpt(progress.preview, ROOM_BOX_PROGRESS_PREVIEW_MAX_LENGTH)
      : "";
  const waits = paused
    ? onResume === undefined
      ? "Waiting to be resumed."
      : "Stopped. Resume to run this prompt, or remove it."
    : "";
  // A request still waiting is taken out here; a run in flight is stopped from the field.
  const stop = onStop !== undefined && (queued || !stopInField);
  const resume = paused && onResume !== undefined;
  const state = !headed;
  if (
    !state &&
    !stop &&
    !resume &&
    waits === "" &&
    preview === "" &&
    progress.phase !== "approval"
  ) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5" data-box-progress>
      {preview === "" ? null : (
        // The reply so far, in the reply's own place: no block stands in before its first words.
        <p className="line-clamp-4 text-ui-md whitespace-pre-wrap [overflow-wrap:anywhere] board-far:text-(length:--board-far-text)">
          {preview}
        </p>
      )}
      {state || stop || resume || waits !== "" ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {state ? (
            <span
              role="status"
              className={cn(
                "font-medium tabular-nums",
                queued
                  ? ""
                  : progress.phase === "approval"
                    ? "text-warning-foreground"
                    : "text-accent-text",
              )}
            >
              <BoardProgressLine progress={progress} />
            </span>
          ) : null}
          {waits === "" ? null : <span>{waits}</span>}
          {resume && onResume !== undefined ? <BoxResumeLink onResume={onResume} /> : null}
          {stop && onStop !== undefined ? <BoxStopLink onStop={onStop} queued={queued} /> : null}
        </div>
      ) : null}
      {progress.phase === "approval" ? approval : null}
    </div>
  );
}

/** Runs a box's agent's stop, or takes a waiting request out, and says so when it could not. */
export function useBoxStop(onStop: StopBoxAgent | undefined, queued: boolean) {
  const [stopping, setStopping] = useState(false);
  const stop = async () => {
    if (stopping || onStop === undefined) return;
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
  };
  return { stopping, stop };
}

function BoxStopLink({
  onStop,
  queued,
}: {
  readonly onStop: StopBoxAgent;
  readonly queued: boolean;
}) {
  const { stopping, stop } = useBoxStop(onStop, queued);
  return (
    <BoxTextLink
      label={queued ? "Remove this prompt" : "Stop the agent"}
      busy={stopping}
      onClick={(event) => {
        event.stopPropagation();
        void stop();
      }}
    >
      {queued ? "Remove" : "Stop"}
    </BoxTextLink>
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
function BoxResumeLink({ onResume }: { readonly onResume: ResumeBoxAgent }) {
  const [resuming, setResuming] = useState(false);
  return (
    <BoxTextLink
      busy={resuming}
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
      Resume
    </BoxTextLink>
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
            className="flex flex-col gap-1.5 rounded-xl bg-panel px-2.5 py-2 text-sm"
          >
            <p className="line-clamp-4 whitespace-pre-wrap [overflow-wrap:anywhere]">
              <span className="font-medium text-muted-foreground">
                {who === "You" ? "You asked" : `${who} asked`}
                {artifact === null ? "" : ` · rewrites "${artifact}"`}
                {": "}
              </span>
              {message.text || "Sent files"}
            </p>
            {onResolve === undefined ? (
              <p className="text-xs text-muted-foreground">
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
  onOpen,
  onAnswer,
  full = false,
}: {
  readonly threadRef: ScopedThreadRef;
  /** Opens the box's conversation, when the box has no button of its own for it. */
  readonly onOpen?: (() => void) | undefined;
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
  const open =
    onOpen === undefined ? null : (
      <Button size="micro" variant="ghost-muted" onPointerDown={stopPointer} onClick={onOpen}>
        Open chat
      </Button>
    );
  if (approval === undefined) {
    if (question === undefined) {
      if (requests == null) return open;
      // The agent waits on something only its conversation can answer, such as a link it asks for.
      return (
        <div className="flex flex-wrap items-center gap-1 text-2xs text-warning-foreground">
          <span>Open the chat to answer.</span>
          {open}
        </div>
      );
    }
    return (
      <div
        role="group"
        aria-label="Question"
        className="flex flex-col gap-1 rounded-xl border border-warning/30 bg-warning/8 px-2.5 py-2 text-xs"
        onPointerDown={stopPointer}
      >
        <p className="text-2xs font-medium text-warning-foreground">Your agent asks</p>
        <p
          className={cn(
            "whitespace-pre-wrap [overflow-wrap:anywhere]",
            full ? "max-h-40 overflow-y-auto" : "line-clamp-3",
          )}
        >
          {question.question}
        </p>
        {answer === undefined ? (
          <p className="text-2xs text-muted-foreground">Open the chat to answer.</p>
        ) : (
          <div>
            <Button size="micro" variant="ghost-muted" onClick={answer}>
              <MessagesSquareIcon />
              Answer in chat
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
      className="flex flex-col gap-1.5 rounded-xl border border-warning/30 bg-warning/8 px-2.5 py-2 text-xs"
      onPointerDown={stopPointer}
    >
      <p
        className={cn(
          "font-mono text-2xs whitespace-pre-wrap [overflow-wrap:anywhere]",
          full ? "max-h-48 overflow-y-auto" : "line-clamp-2",
        )}
      >
        {approval.detail || APPROVAL_FALLBACK[approval.requestKind]}
      </p>
      {approval.responseCapability === "live" ? null : (
        <p className="text-2xs text-warning-foreground">Stopped. Open the chat to answer.</p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <ComposerPendingApprovalActions
          requestId={approval.requestId}
          isResponding={responding}
          canRespond={approval.responseCapability === "live"}
          disabled={!canRespond}
          options={approval.options}
          onRespondToApproval={async (requestId, decision) => {
            if (!canRespond || responding) return;
            setResponding(true);
            setError(null);
            const result = await respond({
              environmentId: threadRef.environmentId,
              input: { threadId: threadRef.threadId, requestId, decision },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              setError("Could not send your answer. Try again.");
            }
            setResponding(false);
            return result;
          }}
        />
        {open}
      </div>
      {error === null ? null : (
        <p role="alert" className="text-2xs text-error-foreground">
          {error}
        </p>
      )}
    </div>
  );
}
