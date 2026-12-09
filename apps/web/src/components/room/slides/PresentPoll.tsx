import type { RoomPoll } from "@t3tools/contracts";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import type { PresentAudience } from "../../../guest/presentAudience";
import { type SlidePoll, slidePollsOf } from "./slidePoll.logic";
import type { PresentAnswer } from "./slidePresent.logic";
import { PRESENT_BUTTON, PRESENT_TOOL } from "./presentChrome";

const LETTERS = "ABCDEF";

/** Polls in a presentation the board passes on: opened by the presenter, voted on by the others. */
export interface PresentPollLink {
  readonly audience?: PresentAudience | undefined;
  /** The presenter opens a poll, or shows its results or closes voting. */
  readonly poll?:
    | ((poll: {
        readonly slideId: string;
        readonly pollId: string;
        readonly options: number;
        readonly shown: boolean;
        readonly closed: boolean;
      }) => Promise<PresentAnswer>)
    | undefined;
  /** Whether the board took the vote; "replaced" when a later choice went instead. */
  readonly vote?:
    | ((slideId: string, pollId: string, option: number) => Promise<PresentAnswer | "replaced">)
    | undefined;
}

const read = { body: "", polls: [] as ReadonlyArray<SlidePoll> };
/** The polls on a slide's page; the page shown is read once, not on every render. */
export function presentPollsOf(body: string | undefined): ReadonlyArray<SlidePoll> {
  if (body === undefined) return [];
  if (read.body !== body) {
    read.body = body;
    read.polls = slidePollsOf(body);
  }
  return read.polls;
}

/** The polls on the slide shown, each with what the board says of it; unknown ones are left out. */
export function presentPollsWith(
  polls: ReadonlyArray<SlidePoll>,
  states: ReadonlyArray<RoomPoll>,
  slideId: string,
) {
  return polls.flatMap((poll) => {
    const state = states.find((one) => one.slideId === slideId && one.pollId === poll.id);
    return state === undefined ? [] : [{ poll, state }];
  });
}

/**
 * Opens each poll on the slide the presenter shows on the board host, once each time the board
 * takes this page as presenter, so the people following can vote. A poll whose options changed
 * opens again with the new count; one the board refused opens again when the slide comes back.
 */
export function usePresentPollsOpen(
  link: PresentPollLink | undefined,
  /** Whether the board took this page as presenter: a poll sent before then is refused. */
  presenting: boolean,
  slideId: string | null,
  polls: ReadonlyArray<SlidePoll>,
  /** The board says this page does not present: it presents again, which opens them again. */
  onNotPresenting: () => void,
) {
  const sent = useRef(new Set<string>());
  const [round, setRound] = useState({ presenting, count: 0 });
  if (round.presenting !== presenting) {
    setRound({ presenting, count: round.count + (presenting ? 1 : 0) });
  }
  const known = link?.audience?.polls ?? [];
  const wanted =
    !presenting || slideId === null
      ? []
      : polls.filter((poll) => {
          const state = known.find((one) => one.slideId === slideId && one.pollId === poll.id);
          return state === undefined || state.options !== poll.options.length;
        });
  const sentKey = (poll: SlidePoll) =>
    `${round.count}:${slideId}:${poll.id}:${poll.options.length}`;
  const open = useStableCallback(() => {
    for (const poll of wanted) {
      const key = sentKey(poll);
      if (slideId === null || sent.current.has(key)) continue;
      sent.current.add(key);
      const state = known.find((one) => one.slideId === slideId && one.pollId === poll.id);
      void link
        ?.poll?.({
          slideId,
          pollId: poll.id,
          options: poll.options.length,
          shown: state?.shown ?? false,
          closed: state?.closed ?? false,
        })
        .then((answer) => {
          if (answer === "ok") return;
          sent.current.delete(key);
          if (answer === "not_presenting") onNotPresenting();
        });
    }
  });
  const key = wanted.map(sentKey).join("|");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board host the polls on the slide shown, for the people following to vote on
  useEffect(() => {
    if (key !== "") open();
  }, [key, open]);
}

/** One poll's options as bars: each option's share, filled as votes come. */
function PollBars({
  poll,
  state,
  voting,
  onVote,
}: {
  readonly poll: SlidePoll;
  readonly state: RoomPoll;
  readonly voting: boolean;
  readonly onVote?: (option: number) => void;
}) {
  const counts = state.counts;
  const total = counts?.reduce((sum, count) => sum + count, 0) ?? 0;
  const most = Math.max(0, ...(counts ?? []));
  return (
    <ol className="flex flex-col gap-2" aria-label={poll.question || "Poll"}>
      {poll.options.map((option, at) => {
        const count = counts?.[at];
        const share = count === undefined || total === 0 ? 0 : Math.round((count / total) * 100);
        const mine = state.mine === at;
        const leads = count !== undefined && count > 0 && count === most;
        const content = (
          <>
            {count === undefined ? null : (
              <span
                aria-hidden
                className={cn(
                  "absolute inset-y-0 left-0 transition-[width] duration-300",
                  leads ? "bg-primary/30" : "bg-present-hover",
                )}
                style={{ width: `${share}%` }}
              />
            )}
            <span className="relative font-mono text-2xs text-present-ink-3">{LETTERS[at]}</span>
            <span
              className={cn("relative min-w-0 flex-1 truncate text-left", leads && "font-medium")}
            >
              {option}
            </span>
            {count === undefined ? null : (
              <span className="relative font-mono text-2xs text-present-ink-2 tabular-nums">
                {share}% · {count}
              </span>
            )}
          </>
        );
        return (
          // oxlint-disable-next-line react/no-array-index-key -- options are places in the poll
          <li key={at}>
            {onVote === undefined ? (
              <div className="relative flex min-h-8.5 items-center gap-2 overflow-hidden rounded-md px-2.5 py-1.5 text-xs ring-1 ring-present-ring ring-inset">
                {content}
              </div>
            ) : (
              <button
                type="button"
                aria-pressed={mine}
                disabled={!voting}
                className={cn(
                  "relative flex min-h-12 w-full items-center gap-2 overflow-hidden rounded-lg px-3 py-2 text-base ring-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default",
                  mine
                    ? "bg-primary/25 ring-primary"
                    : "ring-present-ring-strong enabled:hover:bg-present-hover",
                )}
                onClick={() => onVote(at)}
                data-present-poll-option={at}
              >
                {content}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const votesText = (votes: number) => (votes === 1 ? "1 vote" : `${votes} votes`);

/** The presenter's view of the polls on the slide shown: the bars filling, and what they control. */
export function PresentPollsHost({
  polls,
  onPoll,
  className,
  docked = false,
}: {
  readonly polls: ReadonlyArray<{ readonly poll: SlidePoll; readonly state: RoomPoll }>;
  readonly onPoll: (state: RoomPoll, change: { shown?: boolean; closed?: boolean }) => void;
  readonly className?: string;
  /** A section of the panel docked beside the slide, which draws the card. */
  readonly docked?: boolean;
}) {
  if (polls.length === 0) return null;
  return (
    <div className={cn("flex flex-col gap-3", className)} data-present-poll-host>
      {polls.map(({ poll, state }) => (
        <section
          key={poll.id}
          aria-label={`Poll: ${poll.question || "Poll"}`}
          className={cn(
            "flex flex-col gap-2 p-4 text-present-ink",
            !docked && "rounded-xl bg-present-ground ring-1 ring-present-ring-strong",
          )}
        >
          <header className="mb-1 flex items-center gap-2">
            <h2 className="min-w-0 flex-1 truncate text-sm font-medium">
              {poll.question || "Poll"}
            </h2>
            <span
              className={cn(
                "shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-2xs",
                state.closed
                  ? "text-present-ink-3 ring-1 ring-present-ring-strong ring-inset"
                  : "bg-primary/30 text-present-ink",
              )}
            >
              {state.closed ? "Closed" : "Open"}
            </span>
          </header>
          <PollBars poll={poll} state={state} voting={false} />
          <p className="font-mono text-2xs text-present-ink-3 tabular-nums" role="status">
            {votesText(state.votes)}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <button
              type="button"
              className={PRESENT_BUTTON}
              aria-pressed={state.shown}
              onClick={() => onPoll(state, { shown: !state.shown })}
            >
              {state.shown ? "Hide results" : "Show results"}
            </button>
            <button
              type="button"
              className={PRESENT_BUTTON}
              onClick={() => onPoll(state, { closed: !state.closed })}
            >
              {state.closed ? "Open voting" : "Close voting"}
            </button>
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * The polls on the slide the presenter shows, for someone following: large options to tap, one
 * vote that can change while voting is open, and the results once the presenter shows them. Laid
 * out by the follower's dock, which holds it.
 */
export function PresentPollsVote({
  polls,
  onVote,
  onHide,
}: {
  readonly polls: ReadonlyArray<{ readonly poll: SlidePoll; readonly state: RoomPoll }>;
  /** Whether the board took the vote; null when a later choice went in its place. */
  readonly onVote: (state: RoomPoll, option: number) => Promise<boolean | null>;
  readonly onHide: () => void;
}) {
  // A choice shows at once as sending, until the board takes it; it goes back if it did not.
  const [picked, setPicked] = useState<
    ReadonlyMap<string, { readonly option: number; readonly is: "sending" | "taken" | "failed" }>
  >(new Map());
  const vote = (state: RoomPoll, option: number) => {
    setPicked((now) => new Map(now).set(state.pollId, { option, is: "sending" }));
    void onVote(state, option).then((taken) => {
      if (taken === null) return;
      setPicked((now) => {
        const mine = now.get(state.pollId);
        if (mine === undefined || mine.option !== option || mine.is !== "sending") return now;
        return new Map(now).set(state.pollId, { option, is: taken ? "taken" : "failed" });
      });
    });
  };
  if (polls.length === 0) return null;
  return (
    <div className="flex min-h-0 w-full flex-col" data-present-poll-vote>
      <div className="flex min-h-0 w-full flex-col gap-3 overflow-y-auto rounded-xl bg-present-ground p-3 text-present-ink shadow-lg ring-1 ring-present-ring-strong">
        {polls.map(({ poll, state: told }) => {
          const choice = picked.get(poll.id);
          const state =
            choice === undefined || choice.is === "failed" || told.closed
              ? told
              : { ...told, mine: choice.option };
          return (
            <section
              key={poll.id}
              aria-label={`Poll: ${poll.question || "Poll"}`}
              className="flex flex-col gap-2"
            >
              <header className="flex items-start gap-2">
                <h2 className="min-w-0 flex-1 text-base font-medium">{poll.question || "Poll"}</h2>
                <button
                  type="button"
                  className={PRESENT_TOOL}
                  aria-label="Hide poll"
                  onClick={onHide}
                >
                  <ChevronDownIcon />
                </button>
              </header>
              <PollBars
                poll={poll}
                state={state}
                voting={!state.closed}
                onVote={(option) => vote(state, option)}
              />
              <p className="text-xs text-present-ink-2" role="status">
                {state.closed
                  ? "Voting is closed."
                  : choice?.is === "sending"
                    ? "Sending your vote…"
                    : choice?.is === "failed"
                      ? "Your vote did not go through. Tap an option to try again."
                      : state.mine === undefined
                        ? "Tap an option to vote."
                        : "You voted. Tap another option to change your vote."}
              </p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
