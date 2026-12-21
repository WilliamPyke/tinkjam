import { AuthOrchestrationOperateScope, type EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import {
  CornerDownRightIcon,
  MicIcon,
  MicOffIcon,
  MousePointer2Icon,
  SquareIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";
import { chooseAudioDestination, useAudioChoice } from "~/speech/voiceConsent";
import { useEnvironment } from "~/state/environments";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardFloat } from "./BoardChrome";
import {
  type BoardVoiceEnv,
  type BoardVoiceHost,
  type BoardVoiceLink,
  type BoardVoiceSnapshot,
  type BoardVoiceStore,
  type VoiceTiming,
  NO_COMPUTER_NOTE,
  createBoardVoice,
} from "./boardVoiceSession";
import { isBoardKey } from "./RoomBoardSelection";

/** How a board reaches the person's own computer for their voice. */
export interface BoardVoiceAccess {
  /** Their computer on this board, which turns speech into text; null when none is connected. */
  readonly computerId: EnvironmentId | null;
  /** The small model there; null where the board has no way to it. */
  readonly link: BoardVoiceLink | null;
}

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

// A key typed in a field, menu or dialog is that widget's.
const OWN_KEYS =
  'input, textarea, select, [contenteditable], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="textbox"]';

/**
 * Talking to the board. The microphone is this person's own, in their own browser, switched on by
 * their own tap, and that tap is their Send for what they say until they tap again: their words
 * only ever reach the board as their own edits, or their own agent on their own computer.
 */
export function useBoardVoice({
  host,
  access,
  shown,
}: {
  readonly host: BoardVoiceHost;
  /** Absent where talking is not offered: someone who can only look. */
  readonly access: BoardVoiceAccess | undefined;
  /** The board, not the Plan or a presentation's editor, is on screen. */
  readonly shown: boolean;
}): {
  readonly offered: boolean;
  readonly on: boolean;
  readonly toggle: () => void;
  readonly strip: ReactNode;
  readonly store: BoardVoiceStore;
} {
  const computerId = access?.computerId ?? null;
  const environment = useEnvironment(computerId);
  const prepared = Option.getOrNull(usePreparedConnection(computerId));
  const allowed = useEnvironmentScope(computerId, AuthOrchestrationOperateScope);
  const supported = environment?.serverConfig?.environment.capabilities.voiceTranscription === true;
  const choice = useAudioChoice();
  const grant = choice === "off" || choice === null ? null : choice;
  const consented =
    grant !== null &&
    grant.destination.kind === "environment" &&
    grant.destination.environmentId === computerId;
  const settings = useClientSettings();
  const reachable = computerId !== null && prepared !== null && allowed;
  const env: BoardVoiceEnv = {
    link: reachable ? (access?.link ?? null) : null,
    computer: reachable,
    computerName: environment?.label ?? null,
    speech:
      reachable && supported && consented
        ? {
            prepared,
            grantId: grant.id,
            microphoneId: settings.voiceMicrophone,
            language: settings.speechLanguage,
            options: {
              speechLanguage: settings.speechLanguage,
              speechTranslateToEnglish: settings.speechTranslateToEnglish,
              speechCustomWords: settings.speechCustomWords,
              speechRemoveFillerWords: settings.speechRemoveFillerWords,
              speechSilenceFiltering: settings.speechSilenceFiltering,
            },
          }
        : null,
    speechMissing: !reachable
      ? "computer"
      : !supported
        ? "unsupported"
        : consented
          ? null
          : "consent",
  };
  const latest = useStableCallback(() => ({ host, env }));
  const [store] = useState(() =>
    createBoardVoice({ host: () => latest().host, env: () => latest().env }),
  );
  // Only what the board itself shows: each word and each step re-renders the strip alone.
  const on = useSyncExternalStore(store.subscribe, () => store.snapshot().on);
  const needsConsent = useSyncExternalStore(store.subscribe, () => store.snapshot().needsConsent);
  const offered = access !== undefined;
  const usable = offered && shown;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes the microphone, the model session and their timers when the board closes
  useEffect(() => () => store.dispose(), [store]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the microphone goes off when the board leaves the screen, so nothing is heard that the person cannot see acted on
  useEffect(() => {
    if (!usable) store.off();
  }, [usable, store]);
  const waitsForConsent = on && needsConsent && consented;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the microphone once the person has allowed their voice to go to their computer, which is kept in local storage
  useEffect(() => {
    if (waitsForConsent) store.listen();
  }, [waitsForConsent, store]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the board's key for the microphone, and Esc stopping what a spoken sentence started before any other meaning of Esc
  useEffect(() => {
    if (!usable) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!store.snapshot().on || !store.busy()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        store.stop();
        return;
      }
      if (event.key.toLowerCase() !== "m" || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target;
      const root = latest().host.surfaceRef.current?.parentElement;
      const fromBoard =
        target === document.body ||
        (target instanceof Element &&
          root?.contains(target) === true &&
          isBoardKey(target) &&
          target.closest(OWN_KEYS) === null);
      if (!fromBoard) return;
      event.preventDefault();
      store.toggle();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [usable, store, latest]);

  return {
    offered,
    on,
    toggle: store.toggle,
    store,
    strip:
      usable && on ? (
        <BoardVoiceStrip
          store={store}
          computerName={env.computerName}
          onAllow={
            computerId === null
              ? undefined
              : () => chooseAudioDestination({ kind: "environment", environmentId: computerId })
          }
          onBoard={() => latest().host.surfaceRef.current?.focus({ preventScroll: true })}
        />
      ) : null,
  };
}

const STATUS: Readonly<Record<BoardVoiceSnapshot["listening"], string>> = {
  on: "Listening",
  starting: "Starting",
  off: "Not listening",
};

function BoardVoiceStrip({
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
  const [draft, setDraft] = useState("");
  const field = useRef<HTMLInputElement>(null);
  // Stop and Undo leave the strip once pressed: the keyboard goes to its field, not to nothing.
  const toField = () => field.current?.focus({ preventScroll: true });
  const listening = snapshot.listening === "on";
  const heard = snapshot.heard.settled !== "" || snapshot.heard.tentative !== "";
  const download = snapshot.download;
  const working = snapshot.running !== null || snapshot.waiting !== null;
  // What goes to their agent box has its own line, which carries Stop while it shows.
  const request = snapshot.asked?.text ?? snapshot.gathering;
  const stop = (
    <Button
      type="button"
      size="compact"
      variant="outline"
      onClick={() => {
        store.stop();
        toField();
      }}
    >
      <SquareIcon />
      Stop
    </Button>
  );
  const note =
    snapshot.modelNote === NO_COMPUTER_NOTE && snapshot.problem !== null
      ? null
      : snapshot.modelNote;
  return (
    <div
      data-board-voice
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-32 z-40 flex flex-col items-center gap-2 px-4 @5xl/board:bottom-16",
        // Its left end would cover the tool rail: it starts beside it.
        "@xl/board:@max-3xl/board:ps-18",
        // On a phone a selection's bar docks where the strip sits: above it.
        "@max-xl/board:group-data-[selection-docked]/room:-translate-y-14",
        // The open Getting started card takes the bottom right corner: above it on a narrow
        // board, beside it and still above the minimap on a wider one.
        "@max-3xl/board:group-[:has([data-board-guide=open]):not([data-selection-docked])]/room:-translate-y-40",
        "@3xl/board:@max-6xl/board:group-has-[[data-board-guide=open]]/room:bottom-32 @3xl/board:@max-6xl/board:group-has-[[data-board-guide=open]]/room:ps-18 @3xl/board:@max-6xl/board:group-has-[[data-board-guide=open]]/room:pe-70",
      )}
    >
      {timingsAsked() ? <VoiceTimings timings={snapshot.timings} /> : null}
      <BoardFloat
        role="region"
        aria-label="Talk to the board"
        className={cn(
          "pointer-events-auto w-[min(36rem,100%)] flex-col items-stretch gap-2 p-2",
          listening && "border-primary",
        )}
      >
        <div className="flex items-start gap-2 ps-1.5 pt-0.5 text-sm">
          <span className="sr-only">{STATUS[snapshot.listening]}</span>
          <p aria-live="polite" className="min-w-0 flex-1 leading-5 wrap-anywhere">
            {heard ? (
              <>
                <span className="text-foreground">{snapshot.heard.settled}</span>
                {snapshot.heard.settled !== "" && snapshot.heard.tentative !== "" ? " " : null}
                <span className="text-muted-foreground">{snapshot.heard.tentative}</span>
              </>
            ) : snapshot.needsConsent ? (
              <span className="text-muted-foreground">
                To listen, your voice goes to your own computer
                {computerName === null ? "" : ` (${computerName})`}, which turns it into text. It is
                not kept.
              </span>
            ) : download !== null ? (
              <span className="text-muted-foreground">
                {download.failed
                  ? "The download did not finish. Check your computer's connection, then try again."
                  : download.percent === null
                    ? `To listen, your computer needs a speech model first (${download.name}, ${download.megabytes} MB). It downloads once.`
                    : `Downloading the speech model to your computer: ${download.percent}%`}
              </span>
            ) : snapshot.problem !== null ? (
              <span className="text-muted-foreground">{snapshot.problem}</span>
            ) : listening ? (
              <span className="text-muted-foreground">
                Listening. Say what you want, like "add a note" or "zoom in".
                {snapshot.browserSpeech ? " Your browser's maker turns your speech into text." : ""}
              </span>
            ) : (
              <span className="text-muted-foreground">Getting the microphone ready.</span>
            )}
          </p>
          {snapshot.needsConsent && onAllow !== undefined ? (
            <Button size="compact" variant="default" onClick={onAllow}>
              Allow
            </Button>
          ) : null}
          {download !== null && download.percent === null ? (
            <Button size="compact" variant="default" onClick={store.download}>
              {download.failed ? "Try again" : "Download"}
            </Button>
          ) : null}
          {snapshot.listening === "off" &&
          !snapshot.needsConsent &&
          download === null &&
          snapshot.problem !== null ? (
            <Button size="compact" variant="outline" onClick={store.listen}>
              Try again
            </Button>
          ) : null}
        </div>
        {snapshot.offerBrowserSpeech && snapshot.listening === "off" ? (
          <div className="flex items-center gap-2 ps-1.5 text-xs text-muted-foreground">
            <p className="min-w-0 flex-1">
              Or let this browser listen. Your browser's maker then turns your speech into text.
            </p>
            <Button size="compact" variant="outline" onClick={store.chooseBrowserSpeech}>
              Use my browser
            </Button>
          </div>
        ) : null}
        {request !== null ? (
          <div className="flex items-center gap-1.5 ps-1.5 text-sm" data-board-voice-request>
            <CornerDownRightIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <div aria-live="polite" className="min-w-0 flex-1 leading-5">
              <p className={cn("wrap-anywhere", snapshot.asked !== null && "line-clamp-2")}>
                {request}
              </p>
              {snapshot.asked === null ? (
                <p className="truncate text-muted-foreground">Goes to your agent when you pause.</p>
              ) : snapshot.later !== null ? (
                <p className="truncate text-muted-foreground">Next: {snapshot.later}</p>
              ) : null}
            </div>
            {snapshot.asked !== null ? (
              <span className="shrink-0 text-primary tabular-nums">
                {elapsed(snapshot.asked.seconds)}
              </span>
            ) : null}
            {stop}
          </div>
        ) : null}
        {working || snapshot.line !== null || (snapshot.canUndo && request === null) ? (
          <div className="flex items-center gap-1.5 ps-1.5 text-sm" data-board-voice-line>
            <CornerDownRightIcon
              aria-hidden
              className={cn(
                "size-4 shrink-0",
                snapshot.line?.tone === "problem" ? "text-destructive" : "text-primary",
              )}
            />
            <p aria-live="polite" className="min-w-0 flex-1 leading-5 wrap-anywhere">
              {snapshot.running !== null ? (
                <span className="text-muted-foreground">Working on: {snapshot.running}</span>
              ) : null}
              {snapshot.waiting !== null ? (
                <span className="text-muted-foreground">
                  {snapshot.running === null ? "" : " "}
                  Next: {snapshot.waiting}
                </span>
              ) : null}
              {snapshot.line !== null ? (
                <span className={snapshot.line.tone === "problem" ? "text-destructive" : ""}>
                  {working ? " " : ""}
                  {snapshot.line.text}
                </span>
              ) : null}
            </p>
            {working && request === null ? stop : null}
            {snapshot.landed.length > 0 ? (
              <Button type="button" size="compact" variant="ghost" onClick={store.show}>
                Show
              </Button>
            ) : null}
            {snapshot.canUndo ? (
              <Button
                type="button"
                size="compact"
                variant="outline"
                onClick={() => {
                  store.undo();
                  toField();
                }}
              >
                <Undo2Icon />
                Undo
              </Button>
            ) : null}
          </div>
        ) : null}
        <form
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            store.type(draft);
            setDraft("");
          }}
        >
          <span
            aria-hidden
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full transition-transform duration-150 [&_svg]:size-3.5",
              listening ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              listening && snapshot.speaking && "scale-115",
            )}
          >
            {snapshot.listening === "off" ? <MicOffIcon /> : <MicIcon />}
          </span>
          <Input
            ref={field}
            size="sm"
            aria-label="Type what you would say"
            placeholder={
              listening ? "Or type it here and press Enter" : "Type what you want and press Enter"
            }
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || store.busy()) return;
              event.stopPropagation();
              onBoard();
            }}
          />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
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
        </form>
        {note !== null ? <p className="ps-1.5 text-xs text-muted-foreground">{note}</p> : null}
      </BoardFloat>
    </div>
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

/** The voice's pointer in board space, placed by its store outside React. */
export function BoardVoiceCompanionLayer({
  store,
  zoom,
}: {
  readonly store: BoardVoiceStore;
  readonly zoom: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { companion } = store;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- gives the companion's store the board plane it reads cards from and the pointer it moves outside React
  useEffect(() => {
    const pointer = ref.current;
    companion.attach(pointer?.parentElement ?? null, pointer);
    return () => companion.attach(null, null);
  }, [companion]);
  return (
    <div
      ref={ref}
      aria-hidden
      data-board-voice-pointer
      className="pointer-events-none absolute top-0 left-0 opacity-0"
    >
      {/* As big on screen however far the board is zoomed. */}
      <div className="flex origin-top-left items-start text-primary" style={{ scale: 1 / zoom }}>
        <MousePointer2Icon
          strokeWidth={1.5}
          className="size-4.5 shrink-0 fill-current stroke-white drop-shadow-sm"
        />
        <span className="-ms-0.5 mt-3.5 flex items-center gap-1 rounded-full bg-primary py-0.5 ps-1.5 pe-2.5 text-2xs leading-4 font-semibold text-primary-foreground shadow-paint">
          <MicIcon className="size-3" />
          Your voice
        </span>
      </div>
    </div>
  );
}
