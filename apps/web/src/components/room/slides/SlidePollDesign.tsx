import { ROOM_POLL_LIMITS } from "@t3tools/contracts";
import { ListChecksIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { LabelledField, PanelSection, Tip } from "./SlideFields";
import { SlideToolButton } from "./SlideTool";
import {
  SLIDE_POLL_OPTION_MAX,
  SLIDE_POLL_QUESTION_MAX,
  type SlidePoll,
  slidePollBlank,
  slidePollHtml,
  slidePollMarkup,
} from "./slidePoll.logic";

/** Poll: a question and its options, for people following a presentation to vote on. */
export function SlidePollTool({ onInsert }: { readonly onInsert: (html: string) => void }) {
  return (
    <Tip label="Poll" side="top">
      <SlideToolButton
        aria-label="Poll"
        data-slide-insert="poll"
        onClick={() => onInsert(slidePollHtml(slidePollBlank()))}
      >
        <ListChecksIcon />
      </SlideToolButton>
    </Tip>
  );
}

/** What the slide editor's frame needs to change a poll: its data and what it draws. */
export const slidePollChange = (poll: SlidePoll) => ({
  attr: JSON.stringify(poll),
  html: slidePollMarkup(poll),
});

/** The Design tab's part for a selected poll: its question, options and any kept results. */
export function SlidePollDesign({
  poll,
  onPoll,
}: {
  readonly poll: SlidePoll;
  readonly onPoll: (poll: SlidePoll) => void;
}) {
  const [question, setQuestion] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ readonly at: number; readonly text: string } | null>(null);
  const send = (next: SlidePoll) => {
    if (JSON.stringify(next) !== JSON.stringify(poll)) onPoll(next);
  };
  const withOptions = (options: ReadonlyArray<string>): SlidePoll => {
    const { results: _results, ...rest } = poll;
    return { ...rest, options };
  };
  const commitQuestion = () => {
    if (question !== null) send({ ...poll, question: question.trim() });
    setQuestion(null);
  };
  const commitOption = () => {
    if (draft !== null) {
      const text = draft.text.trim() || (poll.options[draft.at] ?? "");
      send({ ...poll, options: poll.options.map((one, at) => (at === draft.at ? text : one)) });
    }
    setDraft(null);
  };
  return (
    <PanelSection title="Poll">
      <LabelledField label="Question">
        <Input
          nativeInput
          size="compact"
          aria-label="Poll question"
          maxLength={SLIDE_POLL_QUESTION_MAX}
          value={question ?? poll.question}
          onChange={(event) => setQuestion(event.target.value)}
          onBlur={commitQuestion}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitQuestion();
            if (event.key === "Escape") setQuestion(null);
          }}
        />
      </LabelledField>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium">Options</span>
        {poll.options.map((option, at) => (
          // oxlint-disable-next-line react/no-array-index-key -- options are places in the list
          <div key={at} className="flex items-center gap-0.5">
            <Input
              nativeInput
              size="compact"
              aria-label={`Option ${at + 1}`}
              maxLength={SLIDE_POLL_OPTION_MAX}
              value={draft?.at === at ? draft.text : option}
              onChange={(event) => setDraft({ at, text: event.target.value })}
              onBlur={commitOption}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitOption();
                if (event.key === "Escape") setDraft(null);
              }}
            />
            {poll.options.length > ROOM_POLL_LIMITS.optionsMin ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove option ${at + 1}`}
                onClick={() => send(withOptions(poll.options.filter((_, other) => other !== at)))}
              >
                <XIcon />
              </Button>
            ) : null}
          </div>
        ))}
        <div className="flex gap-1.5">
          <Button
            size="compact"
            variant="outline"
            disabled={poll.options.length >= ROOM_POLL_LIMITS.optionsMax}
            onClick={() =>
              send(
                withOptions([
                  ...poll.options,
                  `Option ${String.fromCharCode(65 + poll.options.length)}`,
                ]),
              )
            }
          >
            <PlusIcon />
            Option
          </Button>
          {poll.results === undefined ? null : (
            <Button
              size="compact"
              variant="outline"
              onClick={() => send(withOptions(poll.options))}
            >
              Clear results
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {poll.results === undefined
            ? "People following your presentation vote on it."
            : "Shows the results kept from a presentation."}
        </p>
      </div>
    </PanelSection>
  );
}
