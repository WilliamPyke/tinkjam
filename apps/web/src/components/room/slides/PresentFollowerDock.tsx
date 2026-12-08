import type { RoomPoll, RoomQuestion } from "@t3tools/contracts";
import { ListChecksIcon, MessageCircleQuestionIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { PresentPollsVote } from "./PresentPoll";
import { PresentQuestionCard, PresentQuestionsAsk } from "./PresentQuestions";
import type { SlidePoll } from "./slidePoll.logic";
import { PRESENT_BUTTON } from "./presentChrome";

/**
 * Present for someone following: the slide, and beside it (below on an upright phone, at the side on
 * anything wider than tall) their dock, so neither covers the other. Room is kept for the line at the top and
 * the controls at the bottom. Without a dock, or while it shows only its buttons, the slide has
 * the whole screen and the buttons lie over its corner.
 */
export function PresentFollowerLayout({
  stage,
  dock,
}: {
  readonly stage: ReactNode;
  readonly dock: ReactNode;
}) {
  return (
    <div
      className={
        dock === null
          ? "pointer-events-none absolute inset-0 flex flex-col"
          : "pointer-events-none absolute inset-0 flex flex-col has-[[data-dock-open]]:gap-2 has-[[data-dock-open]]:pt-16 has-[[data-dock-open]]:pb-20 landscape:has-[[data-dock-open]]:flex-row landscape:has-[[data-dock-open]]:gap-4 landscape:has-[[data-dock-open]]:pr-4 max-lg:landscape:has-[[data-dock-open]]:pt-2 max-lg:landscape:has-[[data-dock-open]]:pb-2"
      }
    >
      <div className="pointer-events-auto relative min-h-0 min-w-0 flex-1">{stage}</div>
      {dock}
    </div>
  );
}

/**
 * The follower's own controls in one column: the question the presenter put on screen, then the
 * poll or their questions (one at a time), then the buttons to switch. Each part is opaque.
 */
export function PresentFollowerDock({
  polls,
  onVote,
  onScreen,
  questions,
  nameOf,
  questionsOpen,
  onQuestionsOpen,
  onAsk,
  onUpvote,
}: {
  readonly polls: ReadonlyArray<{ readonly poll: SlidePoll; readonly state: RoomPoll }>;
  readonly onVote: (state: RoomPoll, option: number) => Promise<boolean | null>;
  readonly onScreen: { readonly question: RoomQuestion; readonly name: string } | null;
  readonly questions: ReadonlyArray<RoomQuestion>;
  readonly nameOf: (question: RoomQuestion) => string;
  readonly questionsOpen: boolean;
  readonly onQuestionsOpen: (open: boolean) => void;
  readonly onAsk: (text: string) => Promise<boolean>;
  readonly onUpvote: (questionId: string, on: boolean) => Promise<boolean | null>;
}) {
  // Hidden for the polls it was hidden on; new ones on the next slide show again.
  const [pollHidden, setPollHidden] = useState<string | null>(null);
  const pollKey = polls.map(({ poll }) => poll.id).join("|");
  const pollShown = polls.length > 0 && pollHidden !== pollKey && !questionsOpen;
  const pollButton = polls.length > 0 && !pollShown;
  const open = onScreen !== null || pollShown || questionsOpen;
  return (
    <div
      className={
        open
          ? "pointer-events-none relative z-20 flex max-h-[62%] shrink-0 flex-col items-center gap-2 px-3 landscape:max-h-none landscape:w-[min(22rem,45%)] landscape:justify-end landscape:px-0"
          : "pointer-events-none absolute inset-x-0 bottom-20 z-20 flex flex-col items-center px-3 lg:landscape:right-4 lg:landscape:left-auto lg:landscape:px-0"
      }
      data-present-follower-dock
      data-dock-open={open ? "" : undefined}
    >
      <div className="pointer-events-auto flex min-h-0 w-full max-w-md flex-col gap-2">
        {onScreen === null ? null : (
          <PresentQuestionCard question={onScreen.question} name={onScreen.name} />
        )}
        {pollShown ? (
          <PresentPollsVote polls={polls} onVote={onVote} onHide={() => setPollHidden(pollKey)} />
        ) : null}
        {questionsOpen ? (
          <PresentQuestionsAsk
            questions={questions}
            nameOf={nameOf}
            onAsk={onAsk}
            onUpvote={onUpvote}
            onClose={() => onQuestionsOpen(false)}
          />
        ) : null}
        {pollButton || !questionsOpen ? (
          <div className="flex shrink-0 justify-center gap-2">
            {pollButton ? (
              <button
                type="button"
                className={PRESENT_BUTTON}
                onClick={() => {
                  setPollHidden(null);
                  onQuestionsOpen(false);
                }}
              >
                <ListChecksIcon />
                Poll
              </button>
            ) : null}
            {questionsOpen ? null : (
              <button
                type="button"
                className={PRESENT_BUTTON}
                onClick={() => onQuestionsOpen(true)}
              >
                <MessageCircleQuestionIcon />
                {questions.length === 0 ? "Ask a question" : `Questions (${questions.length})`}
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
