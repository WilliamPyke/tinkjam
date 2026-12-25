import { AuthOrchestrationOperateScope, type EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { MicIcon, MousePointer2Icon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { useStableCallback } from "~/hooks/useStableCallback";
import { chooseAudioDestination, useAudioChoice } from "~/speech/voiceConsent";
import { useEnvironment } from "~/state/environments";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";

import {
  type BoardVoiceEnv,
  type BoardVoiceHost,
  type BoardVoiceLink,
  type BoardVoiceStore,
  createBoardVoice,
} from "./boardVoiceSession";
import { BoardVoiceStrip } from "./BoardVoiceStrip";
import { isBoardKey } from "./RoomBoardSelection";

/** How a board reaches the person's own computer for their voice. */
export interface BoardVoiceAccess {
  /** Their computer on this board, which turns speech into text; null when none is connected. */
  readonly computerId: EnvironmentId | null;
  /** The small model there; null where the board has no way to it. */
  readonly link: BoardVoiceLink | null;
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
