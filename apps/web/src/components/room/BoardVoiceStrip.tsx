import {
  CheckIcon,
  CircleDashedIcon,
  CornerDownRightIcon,
  KeyboardIcon,
  MessageCircleQuestionIcon,
  MicOffIcon,
  SquareIcon,
  TriangleAlertIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { type ComponentProps, type ReactNode, useRef, useState, useSyncExternalStore } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardFloat } from "./BoardChrome";
import { BoardVoiceMeter, BoardVoiceProgress } from "./BoardVoiceMeter";
import {
  type BoardVoiceSnapshot,
  type BoardVoiceStore,
  type VoiceTiming,
  NO_COMPUTER_NOTE,
} from "./boardVoiceSession";

const TIMINGS_KEY = "tinkjam.voiceTimings";

/** The timings readout shows with `?voiceTimings` in the address or this key set to 1. */
function timingsAsked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      new URLSearchParams(window.location.search).has("voiceTimings") ||
      window.localStorage.getItem(TIMINGS_KEY) === "1"
    );
  } catch {
    return false;
  }
}

const STATUS: Readonly<Record<BoardVoiceSnapshot["listening"], string>> = {
  on: "Listening",
  starting: "Starting",
  off: "Not listening",
};

const LISTENING_HELP = 'Listening. Say what you want, like "add a note" or "zoom in".';
const BROWSER_NOTE = "Your browser's maker turns your speech into text.";

/**
 * Talking to the board, as a dark capsule over its tools: the microphone's level and one line at
 * rest. Words, the request they become and what it did open above that line, and only then.
 */
export function BoardVoiceStrip({
  store,
  computerName,
  onAllow,
  onBoard,
}: {
  readonly store: BoardVoiceStore;
  readonly computerName: string | null;
  readonly onAllow: (() => void) | undefined;
  readonly onBoard: () => void;
}) {
  const snapshot = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const besideTools = useClientSettings((settings) => settings.boardDock !== "bottom");
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const typeButton = useRef<HTMLButtonElement>(null);
  // Stop and Undo leave the strip once pressed: the keyboard goes to its field, not to nothing.
  const keepFocus = () => (field.current ?? typeButton.current)?.focus({ preventScroll: true });

  const { heard, download, line, asked, gathering, problem, needsConsent } = snapshot;
  const listening = snapshot.listening === "on";
  const off = snapshot.listening === "off";
  const words = heard.settled !== "" || heard.tentative !== "";
  const working = snapshot.running !== null || snapshot.waiting !== null;
  const requested = asked !== null || gathering !== null;
  // A change can land with no words about it: Undo is offered all the same.
  const undoOnly = !working && line === null && snapshot.canUndo && !requested;
  const reported = working || line !== null || undoOnly;
  // Nothing can be heard, so typing is the way in and needs no button.
  const typeOnly = off && !needsConsent && download === null && problem !== null;
  const typeShown = typing || typeOnly;
  const message = words
    ? null
    : needsConsent
      ? `To listen, your voice goes to your own computer${computerName === null ? "" : ` (${computerName})`}, which turns it into text. It is not kept.`
      : download !== null
        ? download.failed
          ? "The download did not finish. Check your computer's connection, then try again."
          : download.percent === null
            ? `To listen, your computer needs a speech model first (${download.name}, ${download.megabytes} MB). It downloads once.`
            : `Downloading the speech model to your computer: ${download.percent}%`
        : problem;
  // Until something was said or typed, the capsule says what can be.
  const fresh = snapshot.timings.length === 0 && !requested && !reported;
  const modelNote =
    snapshot.modelNote === NO_COMPUTER_NOTE && problem !== null ? null : snapshot.modelNote;
  const note = words
    ? null
    : listening && snapshot.browserSpeech
      ? [BROWSER_NOTE, fresh ? modelNote : null].filter(Boolean).join(" ")
      : fresh || line?.tone === "problem"
        ? modelNote
        : null;
  const hinting = fresh && listening && !snapshot.speaking && !words;
  const open = words || message !== null || requested || reported;

  const stop = (
    <VoiceButton
      onClick={() => {
        store.stop();
        keepFocus();
      }}
    >
      <SquareIcon className="fill-current" />
      Stop
    </VoiceButton>
  );
  const undo = (
    <VoiceButton
      onClick={() => {
        store.undo();
        keepFocus();
      }}
    >
      <Undo2Icon />
      Undo
    </VoiceButton>
  );
  return (
    <div
      data-board-voice
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-32 z-40 flex flex-col items-center gap-2 px-3 @6xl/board:bottom-16",
        // Tools down the left: its left end would cover them, so it starts beside them.
        besideTools && "@xl/board:@max-3xl/board:ps-18",
        // On a phone a selection's bar docks where the strip sits: above it.
        "@max-xl/board:group-data-[selection-docked]/room:-translate-y-14",
        // The open Getting started card takes the bottom right corner: above it on a narrow
        // board, beside it and still above the minimap on a wider one.
        "@max-3xl/board:group-[:has([data-board-guide=open]):not([data-selection-docked])]/room:-translate-y-40",
        "@3xl/board:@max-6xl/board:group-has-[[data-board-guide=open]]/room:ps-18 @3xl/board:@max-6xl/board:group-has-[[data-board-guide=open]]/room:pe-70",
      )}
    >
      {timingsAsked() ? <VoiceTimings timings={snapshot.timings} /> : null}
      <div
        role="region"
        aria-label="Talk to the board"
        className={cn(
          "board-ink board-voice-ink pointer-events-auto flex max-w-full flex-col overflow-hidden rounded-3xl border border-board-hairline bg-card text-card-foreground shadow-board transition-[width] duration-200 ease-drawer motion-reduce:transition-none",
          open || typeShown || note !== null ? "w-120" : fresh ? "w-108" : "w-84",
          // On a phone it is as wide as the bars below it.
          "@max-md/board:w-full",
        )}
      >
        <span className="sr-only">{STATUS[snapshot.listening]}</span>
        {requested ? (
          <VoiceRow
            data-board-voice-request
            mark={
              asked !== null ? (
                <ElapsedRing seconds={asked.seconds} />
              ) : (
                <CornerDownRightIcon className="text-accent-text" />
              )
            }
            actions={
              <>
                {asked !== null ? (
                  <span className="me-1 text-ui-md font-medium text-accent-text tabular-nums">
                    {elapsed(asked.seconds)}
                  </span>
                ) : null}
                {stop}
              </>
            }
          >
            <p className={cn("wrap-anywhere", asked !== null && "line-clamp-2")}>
              {asked?.text ?? gathering}
            </p>
            {asked === null ? (
              <p className="text-ui-sm text-muted-foreground">Goes to your agent when you pause.</p>
            ) : snapshot.later !== null ? (
              <p className="truncate text-ui-sm text-muted-foreground">Next: {snapshot.later}</p>
            ) : null}
          </VoiceRow>
        ) : null}
        {reported ? (
          <VoiceRow
            data-board-voice-line
            mark={
              line?.tone === "problem" ? (
                <TriangleAlertIcon className="text-danger" />
              ) : working ? (
                <CircleDashedIcon className="text-accent-text" />
              ) : line?.tone === "asked" ? (
                <MessageCircleQuestionIcon className="text-muted-foreground" />
              ) : (
                <CheckIcon className="text-accent-text" />
              )
            }
            actions={
              <>
                {working && !requested ? stop : null}
                {snapshot.landed.length > 0 ? (
                  <VoiceButton onClick={store.show}>Show</VoiceButton>
                ) : null}
                {snapshot.canUndo ? undo : null}
              </>
            }
          >
            {snapshot.running !== null ? (
              <p className="wrap-anywhere">
                <span className="text-muted-foreground">Working on: </span>
                {snapshot.running}
              </p>
            ) : null}
            {snapshot.waiting !== null ? (
              <p className="text-ui-sm wrap-anywhere text-muted-foreground">
                Next: {snapshot.waiting}
              </p>
            ) : null}
            {line !== null ? <p className="wrap-anywhere">{line.text}</p> : null}
            {undoOnly ? <p>Changed the board.</p> : null}
          </VoiceRow>
        ) : null}
        <div
          className={cn(
            "flex items-center gap-3",
            (words || message !== null) && "ps-5 pe-3 pt-3.5 pb-1",
          )}
        >
          {/* Always here, so a screen reader hears each change. The newest lines stay in view. */}
          <div
            aria-live="polite"
            className="flex max-h-30 min-w-0 flex-1 flex-col-reverse overflow-hidden"
          >
            {words ? (
              <p className="text-lg leading-6 font-medium tracking-tight wrap-anywhere">
                {heard.settled}
                {heard.settled !== "" && heard.tentative !== "" ? " " : null}
                <span className="text-foreground/55">{heard.tentative}</span>
              </p>
            ) : message !== null ? (
              <p className="text-ui-md leading-5.5 wrap-anywhere">{message}</p>
            ) : (
              <p className="sr-only">
                {listening ? LISTENING_HELP : "Getting the microphone ready."}
              </p>
            )}
          </div>
          {needsConsent && onAllow !== undefined ? (
            <VoiceButton tone="main" onClick={onAllow}>
              Allow
            </VoiceButton>
          ) : null}
          {download !== null && download.percent === null ? (
            <VoiceButton tone="main" onClick={store.download}>
              {download.failed ? "Try again" : "Download"}
            </VoiceButton>
          ) : null}
          {typeOnly ? <VoiceButton onClick={store.listen}>Try again</VoiceButton> : null}
        </div>
        {snapshot.offerBrowserSpeech && off ? (
          <div className="flex items-center gap-3 ps-5 pe-3 pt-1.5 pb-1">
            <p className="min-w-0 flex-1 text-ui-sm text-muted-foreground">
              Or let this browser listen. Your browser's maker then turns your speech into text.
            </p>
            <VoiceButton onClick={store.chooseBrowserSpeech}>Use my browser</VoiceButton>
          </div>
        ) : null}
        <div className="flex h-12 shrink-0 items-center gap-1 ps-4.5 pe-2 pointer-coarse:h-13">
          {off ? (
            download !== null && download.percent !== null ? (
              <BoardVoiceProgress percent={download.percent} />
            ) : (
              <MicOffIcon aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
            )
          ) : (
            <BoardVoiceMeter
              store={store}
              state={snapshot.listening === "on" ? "on" : "starting"}
              speaking={snapshot.speaking}
              metered={!snapshot.browserSpeech}
              className={typeShown ? "w-16 shrink-0 @max-md/board:w-10" : "flex-1"}
            />
          )}
          {typeShown ? (
            <form
              className="ms-2 flex min-w-0 flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                store.type(draft);
                setDraft("");
              }}
            >
              <input
                ref={field}
                // Opened by its button, it takes the keyboard; there from the start, it waits.
                autoFocus={typing}
                aria-label="Type what you would say"
                placeholder={listening ? "Or type it here" : "Type what you want"}
                autoComplete="off"
                enterKeyHint="send"
                value={draft}
                onChange={(event) => setDraft(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || store.busy()) return;
                  event.stopPropagation();
                  setTyping(false);
                  onBoard();
                }}
                className="h-8 w-full min-w-0 rounded-full bg-foreground/10 px-3.5 text-ui-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-foreground/45 focus-visible:ring-inset pointer-coarse:h-10 pointer-coarse:text-base"
              />
            </form>
          ) : (
            <p
              aria-hidden
              className={cn(
                // As wide for either word, so the level beside it stays put.
                "ms-2.5 me-1 min-w-19 text-ui-sm font-medium whitespace-nowrap",
                off && "min-w-0 flex-1 truncate",
              )}
            >
              {listening ? (
                <>
                  <span className={hinting ? "@max-md/board:hidden" : undefined}>
                    {snapshot.speaking ? "Hearing you" : "Listening"}
                  </span>
                  {hinting ? (
                    <span className="font-normal text-muted-foreground @md/board:ms-2">
                      Say "add a note" or "zoom in"
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="text-muted-foreground">
                  {!off
                    ? "Getting the microphone ready"
                    : download !== null && download.percent !== null
                      ? "Downloading"
                      : "Microphone off"}
                </span>
              )}
            </p>
          )}
          {typeOnly ? null : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <VoiceIconButton
                    ref={typeButton}
                    aria-label="Type instead"
                    aria-pressed={typing}
                    onClick={() => setTyping((shown) => !shown)}
                  />
                }
              >
                <KeyboardIcon />
              </TooltipTrigger>
              <TooltipPopup side="top">
                {typing ? "Close the text field" : "Type instead"}
              </TooltipPopup>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <VoiceIconButton
                  aria-label="Turn the microphone off"
                  onClick={() => {
                    store.off();
                    onBoard();
                  }}
                />
              }
            >
              <XIcon />
            </TooltipTrigger>
            <TooltipPopup side="top">
              {listening ? "Turn the microphone off (M)" : "Close (M)"}
            </TooltipPopup>
          </Tooltip>
        </div>
        {note !== null && note !== "" ? (
          <p className="px-4.5 pb-3 text-xs text-muted-foreground">{note}</p>
        ) : null}
      </div>
    </div>
  );
}

/** One thing the board is doing or did: its mark, its words, and what can be done about it. */
function VoiceRow({
  mark,
  actions,
  children,
  ...props
}: Omit<ComponentProps<"div">, "className"> & {
  readonly mark: ReactNode;
  readonly actions: ReactNode;
}) {
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)] grid-rows-[1fr] border-b border-foreground/12 transition-[grid-template-rows,opacity] duration-200 ease-drawer motion-reduce:transition-none starting:grid-rows-[0fr] starting:opacity-0"
      {...props}
    >
      <div className="flex min-h-0 items-center gap-3 overflow-hidden ps-4.5 pe-3">
        <span aria-hidden className="shrink-0 [&_svg]:size-4.5">
          {mark}
        </span>
        <div aria-live="polite" className="min-w-0 flex-1 py-3 text-ui-md leading-5.5">
          {children}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
      </div>
    </div>
  );
}

/** The capsule's own button, as `Button`'s looks are made for the theme's light surfaces. */
function VoiceButton({
  tone = "quiet",
  ...props
}: Omit<ComponentProps<"button">, "className"> & { readonly tone?: "main" | "quiet" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-ui-sm font-medium whitespace-nowrap outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-foreground/70 focus-visible:ring-inset pointer-coarse:h-10 pointer-coarse:px-3.5 [&_svg]:size-3.5",
        tone === "main"
          ? "bg-primary text-primary-foreground hover:bg-accent-deep"
          : "bg-foreground/12 hover:bg-foreground/20",
      )}
      {...props}
    />
  );
}

function VoiceIconButton(props: Omit<ComponentProps<"button">, "className">) {
  return (
    <button
      type="button"
      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-100 hover:bg-foreground/12 hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/70 focus-visible:ring-inset aria-pressed:bg-foreground/12 aria-pressed:text-foreground pointer-coarse:size-10 [&_svg]:size-4.5"
      {...props}
    />
  );
}

/** A stopwatch's face: once round is a minute. It moves once a second, with the time beside it. */
function ElapsedRing({ seconds }: { readonly seconds: number }) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      className="-rotate-90 stroke-current stroke-2 text-accent-text"
    >
      <circle cx={9} cy={9} r={7.5} className="opacity-30" />
      <circle
        cx={9}
        cy={9}
        r={7.5}
        pathLength={60}
        strokeDasharray={`${seconds % 60} 60`}
        strokeLinecap="butt"
      />
    </svg>
  );
}

const elapsed = (seconds: number) =>
  seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

const ms = (value: number | undefined) => (value === undefined ? "–" : `${Math.round(value)}`);

/** Each clause's times in milliseconds from its last word, newest last; for tuning the feel. */
function VoiceTimings({ timings }: { readonly timings: ReadonlyArray<VoiceTiming> }) {
  if (timings.length === 0) return null;
  return (
    <BoardFloat
      className="pointer-events-auto max-w-full overflow-x-auto p-2"
      data-board-voice-timings
    >
      <table className="font-mono text-2xs tabular-nums [&_td]:px-1.5 [&_th]:px-1.5 [&_th]:text-start [&_th]:font-normal [&_th]:text-muted-foreground">
        <thead>
          <tr>
            <th>said</th>
            <th>how</th>
            <th>sent</th>
            <th>first</th>
            <th>target</th>
            <th>done</th>
            <th>end</th>
            <th>computer: text / line / change / total</th>
          </tr>
        </thead>
        <tbody>
          {timings.map((timing) => (
            <tr key={timing.id}>
              <td className="max-w-40 truncate">{timing.text}</td>
              <td>{timing.path}</td>
              <td>{ms(timing.dispatched)}</td>
              <td>{ms(timing.firstEvent)}</td>
              <td>{ms(timing.firstTarget)}</td>
              <td>{ms(timing.firstDone)}</td>
              <td>{ms(timing.end)}</td>
              <td>
                {timing.computer === undefined
                  ? "–"
                  : `${ms(timing.computer.firstText)} / ${ms(timing.computer.firstLine)} / ${ms(timing.computer.firstChange)} / ${ms(timing.computer.total)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </BoardFloat>
  );
}
