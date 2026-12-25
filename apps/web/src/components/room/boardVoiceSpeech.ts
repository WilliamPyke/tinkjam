import type { PreparedConnection } from "@t3tools/client-runtime/connection";
import {
  getEnvironmentSpeechStreamUrl,
  openSpeechStream,
} from "@t3tools/client-runtime/voice-input";
import type { SpeechTranscriptionOptions } from "@t3tools/contracts";

import workletUrl from "~/speech/pcmWorklet.ts?worker&url";
import { runEnvironmentSpeech } from "~/speech/runEnvironmentSpeech";

import { VOICE_LEVEL, type VoiceHeard, voiceSounding } from "./boardVoiceClauses.logic";

/** A stretch of listening is handed over to a new one at the next pause once it is this old. */
const SEGMENT_ROLL_MS = 120_000;
/** One recording is five minutes at most on the computer, so a stretch ends before that. */
const SEGMENT_MAX_MS = 270_000;
const FINISH_WAIT_MS = 2_500;
/** 16 kHz samples sent at a time: 80 ms, half of the 160 ms the computer reads speech in. */
const CHUNK_SAMPLES = 1_280;
/** How much sound one reading of the level covers, and that in 16 kHz samples. */
export const VOICE_LEVEL_MS = 40;
const LEVEL_SAMPLES = 640;

export interface BoardSpeechHandlers {
  /** The words of the stretch of listening so far. `fresh`: a new stretch began, from no words. */
  readonly onHeard: (heard: VoiceHeard, fresh: boolean) => void;
  /** The microphone hears a voice, or stopped hearing one. */
  readonly onVoice: (loud: boolean) => void;
  /** How loud each `VOICE_LEVEL_MS` just heard was, 0 to 1, to draw. */
  readonly onLevels?: (levels: ReadonlyArray<number>) => void;
  /** Listening ended by itself, and why, in words for the person. */
  readonly onEnded: (problem: string) => void;
}

export interface BoardSpeech {
  /** Says nothing is waiting to be said, so a long stretch of listening may be handed over now. */
  readonly rest: () => void;
  readonly close: () => void;
}

/** The level of each `VOICE_LEVEL_MS` of 16 kHz sound, on the scale the microphone's meter uses. */
export function voiceLevels(pcm: Float32Array): Array<number> {
  const levels: Array<number> = [];
  for (let from = 0; from < pcm.length; from += LEVEL_SAMPLES) {
    const part = pcm.subarray(from, from + LEVEL_SAMPLES);
    let energy = 0;
    for (const sample of part) energy += sample * sample;
    levels.push(Math.min(1, Math.sqrt(energy / part.length) * 4));
  }
  return levels;
}

export function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Your browser is not allowed to use the microphone. Allow it for this page, then press Try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No microphone was found. Plug one in, then press Try again.";
  }
  if (name === "NotReadableError") {
    return "Another app is using the microphone. Close it, then press Try again.";
  }
  return "The microphone could not start. Press Try again.";
}

type WorkletMessage = Float32Array<ArrayBuffer> | number | "stopped" | "limit";

/**
 * Listens until closed, sending the microphone to the person's own computer to be turned into
 * text as they speak. One microphone and one audio graph for the whole time; the recording on the
 * computer is handed over to a new one at a pause, since it holds five minutes at most.
 */
export async function openBoardSpeech(input: {
  readonly prepared: PreparedConnection;
  readonly hasConsent: () => boolean;
  readonly options: SpeechTranscriptionOptions;
  readonly microphoneId: string;
  readonly handlers: BoardSpeechHandlers;
}): Promise<BoardSpeech> {
  const { handlers } = input;
  const media = await navigator.mediaDevices.getUserMedia({
    audio: input.microphoneId ? { deviceId: { exact: input.microphoneId } } : true,
  });
  const context = new AudioContext();
  let closed = false;
  let loud = false;
  let level = 0;
  let segment: {
    readonly node: AudioWorkletNode;
    readonly abort: AbortController;
    readonly startedAt: number;
    stream: ReturnType<typeof openSpeechStream> | null;
    waiting: Array<Float32Array>;
  } | null = null;

  const release = () => {
    closed = true;
    segment?.node.disconnect();
    segment?.node.port.close();
    segment?.abort.abort();
    segment = null;
    for (const track of media.getTracks()) track.stop();
    void context.close();
  };
  const fail = (problem: string) => {
    if (closed) return;
    release();
    handlers.onEnded(problem);
  };

  const begin = (after: Promise<unknown>) => {
    const node = new AudioWorkletNode(context, "t3-pcm-capture", {
      channelCount: 1,
      processorOptions: { chunkSamples: CHUNK_SAMPLES },
    });
    const abort = new AbortController();
    const mine: NonNullable<typeof segment> = {
      node,
      abort,
      startedAt: Date.now(),
      stream: null,
      waiting: [],
    };
    segment = mine;
    node.port.onmessage = ({ data }: MessageEvent<WorkletMessage>) => {
      if (closed || segment !== mine) return;
      if (data === "limit") return roll();
      if (data === "stopped") return;
      if (typeof data === "number") {
        const sounding = voiceSounding(data, level);
        level = data;
        if (sounding) {
          loud = true;
          handlers.onVoice(true);
        } else if (loud && data < VOICE_LEVEL) {
          loud = false;
          handlers.onVoice(false);
        }
        return;
      }
      handlers.onLevels?.(voiceLevels(data));
      if (mine.stream === null) mine.waiting.push(data);
      else mine.stream.feed(data);
    };
    node.onprocessorerror = () => fail("The microphone stopped working. Press Try again.");
    source.connect(node);
    // The processor emits silence, keeping the graph active without microphone playback.
    node.connect(context.destination);
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- AudioWorklet MessagePorts do not accept a target origin
    node.port.postMessage("start");
    // The computer takes one recording at a time: the one before ends first.
    void after
      .then(() => runEnvironmentSpeech(getEnvironmentSpeechStreamUrl(input.prepared)))
      .then((url) => {
        if (closed || segment !== mine) return;
        mine.stream = openSpeechStream({
          url,
          canSend: input.hasConsent,
          options: { ...input.options, speechLowLatency: true },
          signal: abort.signal,
          onText: (text) => {
            if (closed || segment !== mine) return;
            handlers.onHeard({ settled: text.committed, tentative: text.tentative }, false);
          },
          onError: (error) => {
            if (segment === mine) fail(speechProblem(error.message));
          },
        });
        for (const chunk of mine.waiting) mine.stream.feed(chunk);
        mine.waiting = [];
      })
      .catch(() => {
        if (segment === mine) {
          fail("Your computer did not answer. Check that Tinkjam Sync is running on it.");
        }
      });
  };

  const roll = () => {
    const old = segment;
    if (closed || old === null) return;
    old.node.disconnect();
    old.node.port.close();
    const finished =
      old.stream === null
        ? Promise.resolve()
        : Promise.race([
            old.stream.finish().catch(() => undefined),
            new Promise((resolve) => setTimeout(resolve, FINISH_WAIT_MS)),
          ]).then(() => old.abort.abort());
    handlers.onHeard({ settled: "", tentative: "" }, true);
    begin(finished);
  };

  let source: MediaStreamAudioSourceNode;
  try {
    await context.audioWorklet.addModule(workletUrl);
    source = context.createMediaStreamSource(media);
    for (const track of media.getTracks()) {
      track.addEventListener(
        "ended",
        () => fail("The microphone disconnected. Plug it in, then press Try again."),
        { once: true },
      );
    }
    await context.resume();
    begin(Promise.resolve());
  } catch (error) {
    release();
    throw error;
  }

  const age = () => (segment === null ? 0 : Date.now() - segment.startedAt);
  const limit = setInterval(() => {
    if (closed) return clearInterval(limit);
    if (age() >= SEGMENT_MAX_MS) roll();
  }, 5_000);

  return {
    rest: () => {
      if (!closed && !loud && age() >= SEGMENT_ROLL_MS) roll();
    },
    close: () => {
      clearInterval(limit);
      if (!closed) release();
    },
  };
}

function speechProblem(message: string): string {
  if (/consent/i.test(message)) return "Listening was turned off for this computer.";
  if (/closed|connect|responding/i.test(message)) {
    return "Lost the connection to your computer. Press Try again to listen again.";
  }
  return "Listening stopped. Press Try again.";
}

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        readonly resultIndex: number;
        readonly results: ArrayLike<RecognitionResult>;
      }) => void)
    | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const recognitionClass = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    readonly SpeechRecognition?: new () => Recognition;
    readonly webkitSpeechRecognition?: new () => Recognition;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
};

/** Whether this browser can turn speech into text itself, through its maker's service. */
export const browserSpeechOffered = (): boolean => recognitionClass() !== null;

/**
 * Listens with the browser's own speech recognition, which sends the sound to the browser's
 * maker. Only ever started by the person choosing it.
 */
export function openBrowserSpeech(handlers: BoardSpeechHandlers): BoardSpeech | null {
  const Class = recognitionClass();
  if (Class === null) return null;
  let closed = false;
  let recognition: Recognition | null = null;
  const start = () => {
    const next = new Class();
    recognition = next;
    next.continuous = true;
    next.interimResults = true;
    next.lang = navigator.language || "en-US";
    next.onresult = (event) => {
      if (closed) return;
      // No meter here: a result is the only sign of a voice, so the pause is counted from it.
      handlers.onVoice(true);
      const settled: Array<string> = [];
      const tentative: Array<string> = [];
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result === undefined) continue;
        const said = result[0].transcript.trim();
        if (said === "") continue;
        // Each final result is a sentence the person finished.
        if (result.isFinal) settled.push(/[.!?]$/.test(said) ? said : `${said}.`);
        else tentative.push(said);
      }
      handlers.onHeard({ settled: settled.join(" "), tentative: tentative.join(" ") }, false);
    };
    next.onspeechstart = () => handlers.onVoice(true);
    next.onspeechend = () => handlers.onVoice(false);
    next.onerror = (event) => {
      if (closed || event.error === "no-speech" || event.error === "aborted") return;
      closed = true;
      handlers.onEnded(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Your browser is not allowed to use the microphone. Allow it for this page, then press Try again."
          : "Your browser stopped listening. Press Try again.",
      );
    };
    // The browser ends a recognition after a while of quiet: listening goes on in a new one.
    next.onend = () => {
      if (closed) return;
      handlers.onHeard({ settled: "", tentative: "" }, true);
      start();
    };
    try {
      next.start();
    } catch {
      closed = true;
      handlers.onEnded("Your browser could not start listening. Press Try again.");
    }
  };
  start();
  return {
    rest: () => {},
    close: () => {
      closed = true;
      recognition?.abort();
    },
  };
}
