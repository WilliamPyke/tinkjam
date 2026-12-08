import type { RoomPoll, RoomQuestion } from "@t3tools/contracts";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Switch } from "../../ui/switch";
import { slidePageWithResults } from "./slidePoll.logic";

/** Each slide's page with the polls' final counts kept on it, for the slides that had votes. */
export function presentKeptResults(
  slides: ReadonlyArray<{ readonly id: string; readonly body: string }>,
  polls: ReadonlyArray<RoomPoll>,
): ReadonlyArray<{ readonly slideId: string; readonly body: string }> {
  return slides.flatMap((slide) => {
    const counts = new Map(
      polls.flatMap((poll) =>
        poll.slideId === slide.id && poll.counts !== undefined && poll.votes > 0
          ? [[poll.pollId, poll.counts] as const]
          : [],
      ),
    );
    if (counts.size === 0) return [];
    const body = slidePageWithResults(slide.body, counts);
    return body === null ? [] : [{ slideId: slide.id, body }];
  });
}

/** The questions as plain text, most upvoted first, each with who asked and its upvotes. */
export const presentQuestionsText = (
  title: string,
  questions: ReadonlyArray<RoomQuestion>,
  nameOf: (question: RoomQuestion) => string,
  on: Date,
) =>
  [
    `Questions from ${title}, ${on.toLocaleDateString(undefined, { dateStyle: "long" })}`,
    "",
    ...questions.map(
      (question, at) =>
        `${at + 1}. ${question.text} (${nameOf(question)}, ${
          question.votes === 1 ? "1 upvote" : `${question.votes} upvotes`
        }${question.answered === true ? ", answered" : ""})`,
    ),
  ].join("\n");

/**
 * Ending a presentation the audience voted or asked in: whether to keep the polls' results on the
 * slides, and the questions to copy, before they are gone.
 */
export function PresentEndSheet({
  votes,
  questions,
  onCopy,
  onEnd,
  onCancel,
}: {
  /** How many polls had votes. */
  readonly votes: number;
  readonly questions: number;
  readonly onCopy: () => Promise<boolean>;
  readonly onEnd: (keep: boolean) => void;
  readonly onCancel: () => void;
}) {
  const [keep, setKeep] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div
      className="absolute inset-0 z-30 grid place-items-center bg-present/70 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        role="dialog"
        aria-label="End the presentation"
        className="flex w-[min(400px,calc(100vw-32px))] flex-col gap-4 rounded-xl bg-popover p-5 text-popover-foreground shadow-board ring-1 ring-board-hairline"
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-medium">End the presentation?</h2>
          <p className="text-sm text-muted-foreground">
            Votes and questions are gone once it ends.
          </p>
        </div>
        {votes === 0 ? null : (
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={keep} onCheckedChange={setKeep} />
            Keep the results on the slide
          </label>
        )}
        {questions === 0 ? null : (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void onCopy().then(setCopied)}>
              <CopyIcon />
              Copy questions
            </Button>
            <span className="text-xs text-muted-foreground" role="status">
              {copied === null
                ? questions === 1
                  ? "1 question"
                  : `${questions} questions`
                : copied
                  ? "Copied"
                  : "Could not copy"}
            </span>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Keep presenting
          </Button>
          <Button size="sm" onClick={() => onEnd(keep)}>
            End presentation
          </Button>
        </div>
      </section>
    </div>
  );
}
