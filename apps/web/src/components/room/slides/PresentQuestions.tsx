import { ROOM_QUESTION_LIMITS, type GuestId, type RoomQuestion } from "@t3tools/contracts";
import { ArrowUpIcon, CheckIcon, MonitorUpIcon, MonitorXIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import type { PresentAnswer } from "./slidePresent.logic";
import { PRESENT_BUTTON, PRESENT_TOOL } from "./presentChrome";

/** Questions in a presentation the board passes on: asked and upvoted by those following. */
export interface PresentQuestionsLink {
  readonly ask?: ((text: string) => Promise<PresentAnswer>) | undefined;
  /** Whether the board took it; "replaced" when a later one for the question went instead. */
  readonly upvote?:
    | ((questionId: string, on: boolean) => Promise<PresentAnswer | "replaced">)
    | undefined;
  readonly moderate?:
    | ((questionId: string, action: "answer" | "dismiss" | "show" | "hide") => void)
    | undefined;
}

/** Who asked: their name on the board, or "Guest" for someone on the view link. */
export const askerName = (question: RoomQuestion, nameOf: (guestId: GuestId) => string) =>
  question.by === null ? "Guest" : nameOf(question.by);

const votesLabel = (votes: number) => (votes === 1 ? "1 upvote" : `${votes} upvotes`);

// Sized by the stage, so the question sits the same over the slide on a phone and a projector.
const ON_SCREEN_BOX = { borderRadius: "1.2cqw", padding: "1.6cqw 2.4cqw" } as const;

/** The question the presenter put on screen, over the slide for everyone, sized to the slide. */
export function PresentQuestionOnScreen({
  question,
  name,
}: {
  readonly question: RoomQuestion | null;
  readonly name: string;
}) {
  if (question === null) return null;
  return (
    <div
      className="pointer-events-none absolute inset-x-[6%] bottom-[9%] z-[4] bg-present-ground text-present-ink shadow-lg ring-1 ring-present-ring-strong"
      style={ON_SCREEN_BOX}
      data-present-question-on-screen
    >
      <p className="text-present-ink-2" style={{ fontSize: "1.5cqw" }}>
        Question from {name}
      </p>
      <p className="leading-snug font-medium" style={{ fontSize: "2.6cqw", marginTop: "0.4cqw" }}>
        {question.text}
      </p>
    </div>
  );
}

/**
 * The question the presenter put on screen, for someone following: in their dock above the poll,
 * not over the slide, where a phone's poll would cover it.
 */
export function PresentQuestionCard({
  question,
  name,
}: {
  readonly question: RoomQuestion;
  readonly name: string;
}) {
  return (
    <section
      aria-label="Question on screen"
      className="w-full shrink-0 rounded-xl bg-present-ground px-3 py-2 text-present-ink shadow-lg ring-1 ring-present-ring-strong"
      data-present-question-on-screen
    >
      <p className="text-xs text-present-ink-2">Question from {name}</p>
      <p className="text-base leading-snug font-medium break-words">{question.text}</p>
    </section>
  );
}

/** The questions as the presenter sees them: most upvoted first, each to answer, dismiss or show. */
export function PresentQuestionsHost({
  questions,
  onScreen,
  nameOf,
  onModerate,
  onClose,
  docked = false,
}: {
  readonly questions: ReadonlyArray<RoomQuestion>;
  readonly onScreen: string | null;
  /** A section of the panel docked beside the slide, which draws the card. */
  readonly docked?: boolean;
  readonly nameOf: (question: RoomQuestion) => string;
  readonly onModerate: (questionId: string, action: "answer" | "dismiss" | "show" | "hide") => void;
  readonly onClose?: () => void;
}) {
  return (
    <section
      aria-label="Questions"
      className={cn(
        "flex min-h-0 flex-col gap-2 text-present-ink",
        docked ? "p-4" : "rounded-xl bg-present-ground p-3 ring-1 ring-present-ring-strong",
      )}
      data-present-questions-host
    >
      <header className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-medium">Questions</h2>
        {onClose === undefined ? null : (
          <button
            type="button"
            className={PRESENT_TOOL}
            aria-label="Close questions"
            onClick={onClose}
          >
            <XIcon />
          </button>
        )}
      </header>
      {questions.length === 0 ? (
        <p className="text-sm text-present-ink-2">
          No questions yet. People following can ask one.
        </p>
      ) : (
        <ol className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {questions.map((question) => {
            const shown = onScreen === question.id;
            return (
              <li
                key={question.id}
                className={cn(
                  "flex flex-col gap-1.5 rounded-lg p-2 ring-1",
                  shown ? "ring-primary" : "ring-present-ring-strong",
                  question.answered === true && "opacity-60",
                )}
              >
                <p className="text-sm break-words">{question.text}</p>
                <p className="text-xs text-present-ink-2">
                  {nameOf(question)} · {votesLabel(question.votes)}
                  {question.answered === true ? " · Answered" : ""}
                </p>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={PRESENT_BUTTON}
                    aria-pressed={shown}
                    onClick={() => onModerate(question.id, shown ? "hide" : "show")}
                  >
                    {shown ? <MonitorXIcon /> : <MonitorUpIcon />}
                    {shown ? "Take off screen" : "Show on screen"}
                  </button>
                  {question.answered === true ? null : (
                    <button
                      type="button"
                      className={PRESENT_BUTTON}
                      onClick={() => onModerate(question.id, "answer")}
                    >
                      <CheckIcon />
                      Answered
                    </button>
                  )}
                  <button
                    type="button"
                    className={PRESENT_BUTTON}
                    onClick={() => onModerate(question.id, "dismiss")}
                  >
                    <XIcon />
                    Dismiss
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/**
 * Questions for someone following: a box to ask one, and everyone's questions to upvote. What
 * they write goes to the presenter's screen only, never to anyone's agent.
 */
export function PresentQuestionsAsk({
  questions,
  nameOf,
  onAsk,
  onUpvote,
  onClose,
}: {
  readonly questions: ReadonlyArray<RoomQuestion>;
  readonly nameOf: (question: RoomQuestion) => string;
  readonly onAsk: (text: string) => Promise<boolean>;
  /** Whether the board took it; null when a later one for the question went in its place. */
  readonly onUpvote: (questionId: string, on: boolean) => Promise<boolean | null>;
  readonly onClose: () => void;
}) {
  const [text, setText] = useState("");
  // An upvote shows at once; it goes back if the board did not take it.
  const [upvoting, setUpvoting] = useState<ReadonlyMap<string, boolean>>(new Map());
  const upvote = (questionId: string, on: boolean) => {
    setUpvoting((now) => new Map(now).set(questionId, on));
    void onUpvote(questionId, on).then((taken) => {
      if (taken !== false) return;
      setUpvoting((now) => {
        if (now.get(questionId) !== on) return now;
        const next = new Map(now);
        next.delete(questionId);
        return next;
      });
    });
  };
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const send = () => {
    const question = text.trim();
    if (question === "" || sending) return;
    setSending(true);
    void onAsk(question).then((taken) => {
      setSending(false);
      if (taken) setText("");
      setSaid(taken ? "Sent to the presenter." : "Could not send it. Try again in a minute.");
    });
  };
  return (
    <div className="flex min-h-0 w-full flex-col" data-present-questions-ask>
      <section
        role="dialog"
        aria-label="Ask a question"
        className="flex min-h-0 w-full flex-col gap-3 rounded-xl bg-present-ground p-3 text-present-ink shadow-lg ring-1 ring-present-ring-strong"
      >
        <header className="flex items-center gap-2">
          <h2 className="flex-1 text-base font-medium">Ask a question</h2>
          <button
            type="button"
            className={PRESENT_TOOL}
            aria-label="Close questions"
            onClick={onClose}
          >
            <XIcon />
          </button>
        </header>
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <textarea
            aria-label="Your question"
            rows={2}
            maxLength={ROOM_QUESTION_LIMITS.textMax}
            value={text}
            placeholder="Your question for the presenter"
            className="min-h-16 w-full resize-none rounded-lg bg-present-hover px-3 py-2 text-base text-present-ink ring-1 ring-present-ring-strong outline-none placeholder:text-present-ink-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
          />
          <div className="flex items-center gap-2">
            <span className="flex-1 text-xs text-present-ink-2" role="status">
              {said ?? `${text.length}/${ROOM_QUESTION_LIMITS.textMax}`}
            </span>
            <Button type="submit" size="sm" disabled={text.trim() === "" || sending}>
              Send
            </Button>
          </div>
        </form>
        {questions.length === 0 ? null : (
          <ol className="flex min-h-0 flex-col gap-2 overflow-y-auto" aria-label="Questions asked">
            {questions.map((question) => {
              const told = question.upvoted === true;
              const upvoted = upvoting.get(question.id) ?? told;
              const votes = question.votes + (upvoted === told ? 0 : upvoted ? 1 : -1);
              return (
                <li
                  key={question.id}
                  className="flex items-start gap-2 rounded-lg p-2 ring-1 ring-present-ring-strong"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm break-words">{question.text}</p>
                    <p className="text-xs text-present-ink-2">
                      {question.asked === true ? "You" : nameOf(question)}
                      {question.answered === true ? " · Answered" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Upvote: ${question.text}`}
                    aria-pressed={upvoted}
                    disabled={question.asked === true}
                    className={cn(
                      "flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center rounded-lg text-xs tabular-nums ring-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-50",
                      upvoted
                        ? "bg-primary/25 ring-primary"
                        : "ring-present-ring-strong enabled:hover:bg-present-hover",
                    )}
                    onClick={() => upvote(question.id, !upvoted)}
                    data-present-upvote
                  >
                    <ArrowUpIcon className="size-4" />
                    {votes}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
