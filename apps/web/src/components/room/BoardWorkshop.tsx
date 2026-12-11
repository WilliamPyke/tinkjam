import { useAtomValue } from "@effect/atom-react";
import {
  type GuestWorkshopRequest,
  type RoomBoard,
  type RoomBoardNote,
  ROOM_TIMER_MAX_MINUTES,
  ROOM_TIMER_PRESETS,
  ROOM_VOTE_DEFAULT_PER_PERSON,
  ROOM_VOTE_MAX_PER_PERSON,
  ROOM_VOTE_PROMPT_MAX_LENGTH,
  type RoomTimer,
  type RoomVoteScope,
  type RoomVoteSession,
} from "@t3tools/contracts";
import { roomBoardVotable } from "@t3tools/shared/roomVote";
import * as Schema from "effect/Schema";
import {
  AlarmClockCheckIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SquareIcon,
  TimerIcon,
  Volume2Icon,
  VolumeXIcon,
  VoteIcon,
} from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Radio, RadioGroup } from "../ui/radio-group";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardFloat } from "./BoardChrome";
import { markBoardGuideStep } from "./boardGuideState";
import {
  boardEndsVote,
  boardMyVotesOn,
  boardTimerLeft,
  boardTimerMinutes,
  boardTimerNextTick,
  boardTimerPhase,
  boardVoteCardIds,
  boardVotesLeft,
  boardVotesLeftLabel,
  type BoardWorkshopLink,
  formatBoardTimer,
} from "./boardWorkshop.logic";
import { boardEditKey } from "./roomBoard.logic";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

/** Sends a request, and says so when the board host refused it. */
async function sendOrSay(link: BoardWorkshopLink, request: GuestWorkshopRequest) {
  const failed = await link.send(request);
  if (failed !== null) toastManager.add({ type: "error", title: failed });
  return failed === null;
}

/** A word of a toolbar button, read out but not shown while the board is too narrow for it. */
const ToolWord = ({ children }: { readonly children: ReactNode }) => (
  <span className="sr-only @5xl/board:not-sr-only">{children}</span>
);

let audio: AudioContext | null = null;

/** Two soft notes, made here, so there is nothing to load. */
function playTimesUp() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const start = audio.currentTime + 0.02;
    for (const [index, frequency] of [660, 880].entries()) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = start + index * 0.18;
      tone.type = "sine";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.55);
    }
  } catch {
    // A browser with no sound, or none allowed yet, shows "Time's up" only.
  }
}

/** The timer as it reads now, ticking once a second while it runs and never while paused. */
function useTimerClock(timer: RoomTimer | null, heardAt: number) {
  const [now, setNow] = useState(() => Date.now());
  // A page hears of a timer after its own last tick: it counts from hearing it.
  const at = Math.max(now, heardAt);
  const left = timer === null ? 0 : boardTimerLeft(timer, heardAt, at);
  const phase = timer === null ? null : boardTimerPhase(timer, left);
  const wait = phase === null ? null : boardTimerNextTick(phase, left);
  // Each tick arms the next. Paused, or with no timer, nothing ticks. Other renders leave it be,
  // so a page re-rendering as someone types still ticks on time.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the countdown follows the browser's clock, once a second at most
  useEffect(() => {
    if (wait === null) return;
    const due = Math.min(wait, Math.max(0, at + wait - Date.now()));
    const tick = setTimeout(() => setNow(Date.now()), due);
    return () => clearTimeout(tick);
  }, [wait, at]);
  return { left, phase };
}

const Muted = Schema.Boolean;

/** Shown under a minutes field holding something the timer does not take. */
const MINUTES_HINT = `Whole minutes, 1 to ${ROOM_TIMER_MAX_MINUTES}`;

/**
 * The board's timer and vote in its header: the timer's pill everyone sees while it runs, and for
 * whoever can change the board, the ways to start a timer and a vote. A board too narrow for both
 * words offers the two behind one button.
 */
export function BoardWorkshopTools({
  link,
  selectedNotes,
}: {
  readonly link: BoardWorkshopLink;
  readonly selectedNotes: ReadonlyArray<RoomBoardNote>;
}) {
  const state = useAtomValue(link.state);
  const timer = state?.event.timer ?? null;
  const vote = state?.event.vote ?? null;
  const { left, phase } = useTimerClock(timer, state?.at ?? 0);
  const [muted, setMuted] = useLocalStorage("tinkjam:board-timer-muted:v1", false, Muted);
  // Which timer this page saw running: only that one plays its sound when it runs out.
  const heard = useRef<string | null>(null);
  const said = useRef<HTMLSpanElement | null>(null);
  const timerId = timer?.id ?? null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- plays a sound and tells screen readers once, when a timer this page saw running runs out
  useEffect(() => {
    const live = said.current;
    if (timerId === null || phase === null) {
      if (live !== null) live.textContent = "";
      return;
    }
    if (phase === "running" || phase === "paused") {
      heard.current = timerId;
      if (live !== null) live.textContent = "";
      return;
    }
    if (heard.current !== timerId) return;
    heard.current = null;
    if (live !== null) live.textContent = "Time's up";
    if (!muted) playTimesUp();
  }, [timerId, phase, muted]);
  const timerShown = timer !== null && phase !== null;
  const startsTimer = link.canEdit && !timerShown;
  const startsVote = link.canEdit && (vote === null || vote.status !== "open");
  const both = startsTimer && startsVote;
  return (
    <div className="flex shrink-0 items-center gap-1">
      {/* Kept in one place whatever shows beside it, so a screen reader hears what it is given. */}
      <span ref={said} className="sr-only" role="status" aria-live="assertive" />
      {timerShown ? (
        <TimerPill
          link={link}
          phase={phase}
          left={left}
          muted={muted}
          onMuted={() => setMuted(!muted)}
        />
      ) : null}
      <span className={both ? "hidden @5xl/board:contents" : "contents"}>
        {startsTimer ? <TimerStart link={link} /> : null}
        {startsVote ? <VoteStart link={link} selectedNotes={selectedNotes} /> : null}
      </span>
      {both ? (
        <span className="contents @5xl/board:hidden">
          <TimerAndVoteStart link={link} selectedNotes={selectedNotes} />
        </span>
      ) : null}
    </div>
  );
}

/** The running timer: its time, its controls for whoever can change the board, and its sound. */
function TimerPill({
  link,
  phase,
  left,
  muted,
  onMuted,
}: {
  readonly link: BoardWorkshopLink;
  readonly phase: "running" | "paused" | "up";
  readonly left: number;
  readonly muted: boolean;
  readonly onMuted: () => void;
}) {
  const time = formatBoardTimer(left);
  const shown = phase === "up" ? "Time's up" : phase === "paused" ? `Paused ${time}` : time;
  // A narrow board shows a paused timer by its mark instead of the word.
  const face = (
    <>
      {phase === "paused" ? (
        <PauseIcon className="@5xl/board:hidden" aria-hidden />
      ) : (
        <TimerIcon className="@5xl/board:hidden" aria-hidden />
      )}
      <TimerIcon className="hidden @5xl/board:block" aria-hidden />
      {phase === "up" ? (
        shown
      ) : phase === "paused" ? (
        <span>
          <span className="hidden @5xl/board:inline">Paused </span>
          {time}
        </span>
      ) : (
        time
      )}
    </>
  );
  const sound = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm-pill"
            variant="ghost"
            aria-label="Timer sound"
            aria-pressed={!muted}
            onClick={onMuted}
          />
        }
      >
        {muted ? <VolumeXIcon /> : <Volume2Icon />}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{muted ? "Turn sound on" : "Mute sound"}</TooltipPopup>
    </Tooltip>
  );
  return (
    <div
      className={cn(
        "flex h-7 shrink-0 items-center gap-0.5 rounded-full ps-0.5 pe-0.5 font-mono text-2xs tabular-nums",
        // Only time's up is tinted, in cobalt: in Graphite, yellow only ever means an agent waits
        // for you. A running timer is plain text in the header.
        phase === "up" ? "bg-primary/10 text-primary" : "text-foreground",
        // A phone keeps the sound in the timer's menu, where the pill can open one.
        link.canEdit && "@max-xl/board:pe-1",
      )}
      data-board-timer={phase}
    >
      {link.canEdit ? (
        <Popover>
          <PopoverTrigger
            render={<Button size="xs" variant="ghost" aria-label={`Timer, ${shown}`} />}
          >
            {face}
          </PopoverTrigger>
          <PopoverPopup side="bottom" align="end" sideOffset={8} padding="compact">
            <TimerControls
              link={link}
              running={phase === "running"}
              paused={phase === "paused"}
              muted={muted}
              onMuted={onMuted}
            />
          </PopoverPopup>
        </Popover>
      ) : (
        <span
          className="flex items-center gap-1.5 px-2 [&_svg]:size-3.5 [&_svg]:opacity-80"
          role="timer"
          aria-label={`Timer, ${shown}`}
        >
          {face}
        </span>
      )}
      {link.canEdit ? <span className="contents @max-xl/board:hidden">{sound}</span> : sound}
    </div>
  );
}

function TimerControls({
  link,
  running,
  paused,
  muted,
  onMuted,
}: {
  readonly link: BoardWorkshopLink;
  readonly running: boolean;
  readonly paused: boolean;
  readonly muted: boolean;
  readonly onMuted: () => void;
}) {
  return (
    <div className="flex flex-col gap-1 py-1">
      {running ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void sendOrSay(link, { type: "timer.pause" })}
        >
          <PauseIcon />
          Pause
        </Button>
      ) : null}
      {paused ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void sendOrSay(link, { type: "timer.resume" })}
        >
          <PlayIcon />
          Resume
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={() => void sendOrSay(link, { type: "timer.add" })}>
        <PlusIcon />
        Add 1 minute
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => void sendOrSay(link, { type: "timer.stop" })}
      >
        <SquareIcon />
        Stop timer
      </Button>
      {/* The pill's own sound button is gone on a phone; this is where it went. */}
      <Button size="sm" variant="ghost" className="@xl/board:hidden" onClick={onMuted}>
        {muted ? <Volume2Icon /> : <VolumeXIcon />}
        {muted ? "Turn sound on" : "Mute sound"}
      </Button>
    </div>
  );
}

/** "Timer", which starts one for everyone. */
function TimerStart({ link }: { readonly link: BoardWorkshopLink }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="xs" variant="ghost" data-board-timer-start />}>
        <TimerIcon />
        <ToolWord>Timer</ToolWord>
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end" sideOffset={8} padding="compact">
        <div className="flex w-60 flex-col gap-3 py-2">
          <PopoverTitle>Start a timer for everyone</PopoverTitle>
          <TimerStartForm link={link} onStarted={() => setOpen(false)} />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** A few quick picks, or any number of minutes. */
function TimerStartForm({
  link,
  onStarted,
}: {
  readonly link: BoardWorkshopLink;
  readonly onStarted: () => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const start = async (minutes: number) => {
    if (await sendOrSay(link, { type: "timer.start", minutes })) {
      markBoardGuideStep("workshop");
      setTyped("");
      onStarted();
    }
  };
  const minutes = boardTimerMinutes(typed);
  const wrong = typed.trim() !== "" && minutes === null;
  return (
    <>
      <div className="grid grid-cols-4 gap-1.5">
        {ROOM_TIMER_PRESETS.map((preset) => (
          <Button key={preset} size="sm" variant="secondary" onClick={() => void start(preset)}>
            {preset} min
          </Button>
        ))}
      </div>
      <form
        className="flex flex-col gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (minutes !== null) void start(minutes);
        }}
      >
        <div className="flex items-end gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor={`${id}-minutes`}>Minutes</Label>
            <Input
              id={`${id}-minutes`}
              inputMode="numeric"
              value={typed}
              placeholder="15"
              aria-invalid={wrong}
              aria-describedby={wrong ? `${id}-hint` : undefined}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <Button type="submit" size="sm" disabled={minutes === null}>
            Start
          </Button>
        </div>
        {wrong ? (
          <p id={`${id}-hint`} className="text-xs text-destructive-foreground">
            {MINUTES_HINT}
          </p>
        ) : null}
      </form>
    </>
  );
}

type WorkshopPick = "timer" | "vote";

/** One button for both on a board too narrow for "Timer" and "Dot vote" side by side. */
function TimerAndVoteStart({
  link,
  selectedNotes,
}: {
  readonly link: BoardWorkshopLink;
  readonly selectedNotes: ReadonlyArray<RoomBoardNote>;
}) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<WorkshopPick>("timer");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Timer and dot vote"
                  data-board-workshop-start
                />
              }
            />
          }
        >
          <AlarmClockCheckIcon />
        </TooltipTrigger>
        <TooltipPopup side="bottom">Timer and dot vote</TooltipPopup>
      </Tooltip>
      <PopoverPopup side="bottom" align="end" sideOffset={8} padding="compact">
        <div className="flex w-72 flex-col gap-3 py-2">
          <PopoverTitle className="sr-only">Timer and dot vote</PopoverTitle>
          <ToggleGroup
            aria-label="Start"
            className="w-full"
            value={[pick]}
            onValueChange={(next) => {
              const picked = next[0];
              if (picked === "timer" || picked === "vote") setPick(picked);
            }}
          >
            <Toggle value="timer" className="flex-1">
              <TimerIcon />
              Timer
            </Toggle>
            <Toggle value="vote" className="flex-1">
              <VoteIcon />
              Dot vote
            </Toggle>
          </ToggleGroup>
          {pick === "timer" ? (
            <TimerStartForm link={link} onStarted={() => setOpen(false)} />
          ) : (
            <VoteStartForm
              link={link}
              selectedNotes={selectedNotes}
              onStarted={() => setOpen(false)}
            />
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

type ScopeChoice = "cards" | "section" | "board";
type EndChoice = "me" | "timer" | "minutes";

/** "Dot vote", which starts one. */
function VoteStart({
  link,
  selectedNotes,
}: {
  readonly link: BoardWorkshopLink;
  readonly selectedNotes: ReadonlyArray<RoomBoardNote>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="xs" variant="ghost" data-board-vote-start />}>
        <VoteIcon />
        <ToolWord>Dot vote</ToolWord>
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end" sideOffset={8} padding="compact">
        <div className="flex w-72 flex-col gap-4 py-2">
          <PopoverTitle>Start a dot vote</PopoverTitle>
          <VoteStartForm
            link={link}
            selectedNotes={selectedNotes}
            onStarted={() => setOpen(false)}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** A dot vote's question, votes each, what it covers and when it ends. */
function VoteStartForm({
  link,
  selectedNotes,
  onStarted,
}: {
  readonly link: BoardWorkshopLink;
  readonly selectedNotes: ReadonlyArray<RoomBoardNote>;
  readonly onStarted: () => void;
}) {
  const state = useAtomValue(link.state);
  const id = useId();
  const [prompt, setPrompt] = useState("");
  const [perPerson, setPerPerson] = useState(String(ROOM_VOTE_DEFAULT_PER_PERSON));
  const [scopeChoice, setScopeChoice] = useState<ScopeChoice | null>(null);
  const [endChoice, setEndChoice] = useState<EndChoice>("me");
  const [minutesTyped, setMinutesTyped] = useState("5");
  const chosenCards = selectedNotes.filter(roomBoardVotable);
  const section =
    selectedNotes.length === 1 ? selectedNotes.find((note) => note.section) : undefined;
  const fallback: ScopeChoice =
    chosenCards.length > 0 ? "cards" : section !== undefined ? "section" : "board";
  const scopeShown =
    scopeChoice === "cards" && chosenCards.length === 0
      ? fallback
      : scopeChoice === "section" && section === undefined
        ? fallback
        : (scopeChoice ?? fallback);
  const timerRuns = state?.event.timer !== null && state?.event.timer !== undefined;
  const endShown = endChoice === "timer" && !timerRuns ? "me" : endChoice;
  const votes = Number(perPerson);
  const votesValid = Number.isInteger(votes) && votes >= 1 && votes <= ROOM_VOTE_MAX_PER_PERSON;
  const minutes = boardTimerMinutes(minutesTyped);
  const minutesWrong = endShown === "minutes" && minutes === null;
  const ready = votesValid && !minutesWrong;
  const scope = (): RoomVoteScope =>
    scopeShown === "cards"
      ? { kind: "cards", noteIds: chosenCards.map((note) => note.id) }
      : scopeShown === "section" && section !== undefined
        ? { kind: "section", sectionId: section.id }
        : { kind: "board" };
  const start = async () => {
    if (!ready) return;
    const started = await sendOrSay(link, {
      type: "vote.start",
      prompt: prompt.trim(),
      perPerson: votes,
      scope: scope(),
      ...(endShown === "minutes" && minutes !== null ? { minutes } : {}),
      ...(endShown === "timer" ? { untilTimer: true as const } : {}),
    });
    if (started) {
      markBoardGuideStep("workshop");
      setPrompt("");
      setScopeChoice(null);
      onStarted();
    }
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void start();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-question`}>Question</Label>
        <Input
          id={`${id}-question`}
          value={prompt}
          maxLength={ROOM_VOTE_PROMPT_MAX_LENGTH}
          placeholder="Which ideas should we build first?"
          onChange={(event) => setPrompt(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-votes`}>Votes for each person</Label>
        <Input
          id={`${id}-votes`}
          inputMode="numeric"
          value={perPerson}
          aria-invalid={!votesValid}
          aria-describedby={votesValid ? undefined : `${id}-votes-hint`}
          onChange={(event) => setPerPerson(event.target.value)}
        />
        {votesValid ? null : (
          <p id={`${id}-votes-hint`} className="text-xs text-destructive-foreground">
            A whole number, 1 to {ROOM_VOTE_MAX_PER_PERSON}
          </p>
        )}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-ui-sm font-medium">Vote on</legend>
        <RadioGroup
          value={scopeShown}
          onValueChange={(value) => setScopeChoice(value as ScopeChoice)}
        >
          {chosenCards.length > 0 ? (
            <label className="flex items-center gap-2 text-ui-sm">
              <Radio value="cards" />
              {chosenCards.length === 1
                ? "The selected card"
                : `The ${chosenCards.length} selected cards`}
            </label>
          ) : null}
          {section === undefined ? null : (
            <label className="flex items-center gap-2 text-ui-sm">
              <Radio value="section" />
              The cards in “{section.text.trim() || "Section"}”
            </label>
          )}
          <label className="flex items-center gap-2 text-ui-sm">
            <Radio value="board" />
            Every card on the board
          </label>
        </RadioGroup>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-ui-sm font-medium">Ends</legend>
        <RadioGroup value={endShown} onValueChange={(value) => setEndChoice(value as EndChoice)}>
          <label className="flex items-center gap-2 text-ui-sm">
            <Radio value="me" />
            When I end it
          </label>
          {timerRuns ? (
            <label className="flex items-center gap-2 text-ui-sm">
              <Radio value="timer" />
              When the timer runs out
            </label>
          ) : null}
          <label className="flex items-center gap-2 text-ui-sm">
            <Radio value="minutes" />
            After
            <Input
              inputMode="numeric"
              size="sm"
              className="w-14"
              aria-label="Minutes"
              aria-invalid={minutesWrong}
              aria-describedby={minutesWrong ? `${id}-minutes-hint` : undefined}
              value={minutesTyped}
              onFocus={() => setEndChoice("minutes")}
              onChange={(event) => setMinutesTyped(event.target.value)}
            />
            minutes
          </label>
        </RadioGroup>
        {minutesWrong ? (
          <p id={`${id}-minutes-hint`} className="text-xs text-destructive-foreground">
            {MINUTES_HINT}
          </p>
        ) : null}
      </fieldset>
      <p className="text-xs text-muted-foreground">
        Votes stay hidden until the vote ends. The results then replace the +1s already on these
        cards.
      </p>
      <Button type="submit" size="sm" disabled={!ready}>
        Start vote
      </Button>
    </form>
  );
}

const ClosedVoteId = Schema.NullOr(Schema.String);

export function useBoardVoteDismissal(shareId: string | undefined, voter: string | null) {
  const key = `t3code:board-vote-closed:${shareId ?? ""}:${voter ?? ""}`;
  const [stored, store] = useLocalStorage(key, null, ClosedVoteId);
  const [dismissed, setDismissed] = useState<{ key: string; voteId: string } | null>(null);
  return {
    closed: dismissed?.key === key ? dismissed.voteId : stored,
    close: (voteId: string) => {
      setDismissed({ key, voteId });
      if (shareId !== undefined) store(voteId);
    },
  };
}

/**
 * The vote's banner under the header: its question and this person's votes left while it is on,
 * and its results once it ended, until closed.
 */
export function BoardVoteBanner({
  link,
  board,
  closed,
  onClose,
  onSortByVotes,
}: {
  readonly link: BoardWorkshopLink;
  readonly board: RoomBoard;
  /** The vote whose results this person closed. */
  readonly closed: string | null;
  readonly onClose: (voteId: string) => void;
  /** Lays the vote's cards out most-voted first; absent where this person cannot. */
  readonly onSortByVotes: ((scope: RoomVoteScope) => void) | undefined;
}) {
  const vote = useAtomValue(link.state)?.event.vote ?? null;
  if (vote === null || vote.id === closed) return null;
  const question = vote.prompt === "" ? "Vote on the cards" : vote.prompt;
  const ends = boardEndsVote(vote, link);
  if (vote.status === "open") {
    const left = boardVotesLeft(vote, boardVoteCardIds(board, vote.scope));
    return (
      <BoardFloat
        className="max-w-80 flex-col items-stretch gap-1 px-3 py-2 text-xs"
        data-board-vote="open"
      >
        <p className="text-ui-sm font-semibold">{question}</p>
        <p role="status" className="text-foreground">
          {link.canEdit ? boardVotesLeftLabel(left) : "People who can edit this board are voting"}
          <span className="text-muted-foreground">
            {" · "}
            {vote.voters === 1 ? "1 person voted" : `${vote.voters} people voted`}
          </span>
        </p>
        {link.canEdit ? (
          <p className="text-muted-foreground">
            Click a card to vote. Right-click or Alt-click takes a vote back.
          </p>
        ) : null}
        {vote.untilTimer === true ? (
          <p className="text-muted-foreground">Ends when the timer runs out.</p>
        ) : null}
        {ends ? (
          <div className="mt-1 flex gap-1.5">
            <Button size="xs" onClick={() => void sendOrSay(link, { type: "vote.end" })}>
              End and show results
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void sendOrSay(link, { type: "vote.cancel" })}
            >
              Cancel vote
            </Button>
          </div>
        ) : null}
      </BoardFloat>
    );
  }
  const results = vote.results ?? [];
  const total = results.reduce((sum, count) => sum + count.votes, 0);
  const top = results[0];
  const topCard =
    top === undefined ? undefined : board.notes.find((note) => note.id === top.noteId);
  const close = () => {
    onClose(vote.id);
    // Whoever ran it closes the results for everyone; the votes stay on the cards.
    if (ends) void link.send({ type: "vote.cancel" });
  };
  // A whole board with sections is sorted inside each section: its cards' places mean something.
  const sortable = onSortByVotes !== undefined && total > 0;
  const eachSection =
    vote.scope.kind === "board" && board.notes.some((note) => note.section === true);
  return (
    <BoardFloat
      className="max-w-80 flex-col items-stretch gap-1 px-3 py-2 text-xs"
      data-board-vote="revealed"
    >
      <p className="text-ui-sm font-semibold">Results: {question}</p>
      <p role="status">
        {total === 0
          ? "Nobody voted."
          : `${total} ${total === 1 ? "vote" : "votes"}${
              topCard === undefined || top === undefined
                ? ""
                : `. Most: “${cardName(topCard)}” with ${top.votes}`
            }`}
      </p>
      <div className="mt-1 flex gap-1.5">
        {sortable ? (
          <Button size="xs" variant="outline" onClick={() => onSortByVotes(vote.scope)}>
            {eachSection ? "Sort each section by votes" : "Sort by votes"}
          </Button>
        ) : null}
        <Button size="xs" variant="ghost" onClick={close}>
          Close
        </Button>
      </div>
    </BoardFloat>
  );
}

const cardName = (note: RoomBoardNote) => {
  const line = note.text.trim().split("\n")[0]?.trim() ?? "";
  if (line === "") return "Untitled card";
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
};

interface DrawnRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Where the board drew each of `ids`, in board pixels: measured as soon as the cards it covers or
 * their places change, and again whenever one of them is resized.
 */
function useDrawnRects(
  surfaceRef: RefObject<HTMLElement | null>,
  ids: ReadonlyArray<string>,
  board: RoomBoard,
): ReadonlyMap<string, DrawnRect> {
  const [rects, setRects] = useState<ReadonlyMap<string, DrawnRect>>(new Map());
  const notes = new Map(board.notes.map((note) => [note.id, note]));
  const key = JSON.stringify(
    ids.map((id) => [id, notes.get(id)?.x, notes.get(id)?.y, notes.get(id)?.size]),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a card's drawn size is only the browser's to know
  useEffect(() => {
    const surface = surfaceRef.current;
    const drawn = (JSON.parse(key) as ReadonlyArray<readonly [string]>).flatMap(([id]) => {
      const item = surface?.querySelector<HTMLElement>(
        `[data-board-item="${CSS.escape(boardEditKey({ kind: "note", id }))}"]`,
      );
      return item === null || item === undefined ? [] : [[id, item] as const];
    });
    const measure = () => {
      const next = new Map(
        drawn.map(([id, item]) => [
          id,
          {
            x: item.offsetLeft,
            y: item.offsetTop,
            width: item.offsetWidth,
            height: item.offsetHeight,
          },
        ]),
      );
      setRects((before) =>
        JSON.stringify([...before]) === JSON.stringify([...next]) ? before : next,
      );
    };
    // Now, not on the first resize report: a hidden tab gets none until it shows again.
    measure();
    return observeResize(
      drawn.map(([, item]) => item),
      measure,
    );
  }, [surfaceRef, key]);
  return rects;
}

/**
 * Over the board's cards while a vote is on: each card it covers takes this person's votes, and
 * shows only their own dots. Once it ended, each card shows its votes until the results close.
 */
export function BoardVoteLayer({
  link,
  board,
  surfaceRef,
  closed,
}: {
  readonly link: BoardWorkshopLink;
  readonly board: RoomBoard;
  readonly surfaceRef: RefObject<HTMLElement | null>;
  readonly closed: string | null;
}) {
  const vote = useAtomValue(link.state)?.event.vote ?? null;
  const shown = vote !== null && vote.id !== closed ? vote : null;
  const ids =
    shown === null
      ? []
      : shown.status === "open"
        ? link.canEdit
          ? [...boardVoteCardIds(board, shown.scope)]
          : []
        : (shown.results ?? []).map((count) => count.noteId);
  const rects = useDrawnRects(surfaceRef, ids, board);
  if (shown === null || ids.length === 0) return null;
  const notes = new Map(board.notes.map((note) => [note.id, note]));
  const votesOn = (id: string) => shown.results?.find((count) => count.noteId === id)?.votes ?? 0;
  return (
    // Above the cards' own raised parts (headers, grips), inside the board's plane only.
    <div className="pointer-events-none absolute top-0 left-0 z-30" data-board-vote-layer>
      {ids.map((id) => {
        const rect = rects.get(id);
        const note = notes.get(id);
        if (rect === undefined || note === undefined) return null;
        return shown.status === "open" ? (
          <VoteTarget key={id} link={link} vote={shown} board={board} note={note} rect={rect} />
        ) : (
          <span
            key={id}
            className="absolute flex h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-full bg-primary px-2 text-xs font-semibold text-primary-foreground shadow-board"
            style={{ left: rect.x + rect.width - 20, top: rect.y }}
            data-board-vote-result={id}
          >
            {votesOn(id)}
            <span className="sr-only">{votesOn(id) === 1 ? " vote" : " votes"}</span>
          </span>
        );
      })}
    </div>
  );
}

function VoteTarget({
  link,
  vote,
  board,
  note,
  rect,
}: {
  readonly link: BoardWorkshopLink;
  readonly vote: RoomVoteSession;
  readonly board: RoomBoard;
  readonly note: RoomBoardNote;
  readonly rect: DrawnRect;
}) {
  const mine = boardMyVotesOn(vote, note.id);
  const name = cardName(note);
  const add = () => {
    if (boardVotesLeft(vote, boardVoteCardIds(board, vote.scope)) === 0) {
      toastManager.add({
        type: "info",
        title: "You used all your votes",
        description: "Take one off a card to vote for another.",
      });
      return;
    }
    void sendOrSay(link, { type: "vote.add", noteId: note.id });
  };
  const remove = () => {
    if (mine > 0) void sendOrSay(link, { type: "vote.remove", noteId: note.id });
  };
  return (
    <div
      className="absolute"
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
      data-board-overlay
    >
      <button
        type="button"
        className={cn(
          "pointer-events-auto absolute inset-0 cursor-pointer rounded-lg ring-2 ring-primary/30 ring-offset-2 ring-offset-board-canvas outline-none hover:bg-primary/5 hover:ring-primary focus-visible:ring-primary",
          mine > 0 && "ring-primary/70",
        )}
        aria-label={`Vote for “${name}”${mine > 0 ? `, ${mine} of your votes` : ""}`}
        data-board-vote-card={note.id}
        onPointerDown={stopPointer}
        onClick={(event) => (event.altKey ? remove() : add())}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          remove();
        }}
      />
      {mine > 0 ? (
        <div className="absolute -top-3 right-2 flex items-center gap-1">
          <span className="flex items-center gap-0.5 rounded-full bg-card px-1 py-0.5 shadow-board">
            {Array.from({ length: mine }, (_, index) => (
              <span key={index} className="size-2.5 rounded-full bg-primary" aria-hidden />
            ))}
          </span>
          <Button
            size="icon-micro"
            variant="outline"
            className="pointer-events-auto"
            aria-label={`Take a vote back from “${name}”`}
            onPointerDown={stopPointer}
            onClick={remove}
          >
            <MinusIcon />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
