/** How long with no voice before what was said is taken as a clause. */
const VOICE_PAUSE_MS = 700;
/**
 * The words must have stood still this long too. Speech-to-text adds them a step at a time, and
 * the last word of a sentence can come 0.8 s after the voice, 0.4 s after the word before it.
 */
const VOICE_SETTLE_MS = 400;
/** The same wait before the steps have been timed, and the most it grows to on a slow computer. */
const VOICE_SETTLE_UNTIMED_MS = 650;
const VOICE_SETTLE_MAX_MS = 1_200;
/** Two changes further apart than this are a pause in the speech, not one step. */
const VOICE_STEP_MAX_MS = 1_000;
/** A voice heard after this much quiet is a new stretch of speech, whose words are still to come. */
const VOICE_BREAK_MS = 350;
/** Words that arrive sooner than this after a stretch began belong to the one before it. */
const VOICE_CATCH_UP_MS = 300;
/** Past this, a clause goes whether or not words came for the last stretch: it may have been a cough. */
const VOICE_CATCH_UP_MAX_MS = 1_200;
/** Words that stood still this long go whatever the microphone hears: a noisy room never falls quiet. */
const VOICE_STALE_MS = 2_000;
/** The same for a view command said exactly, which is cheap to get wrong. */
const VOICE_EAGER_STALE_MS = 900;
/** The level, 0 to 1, above which the microphone is hearing a voice. */
export const VOICE_LEVEL = 0.06;
// Once a sound stops, the meter falls by about a fifth each reading: that fall is not a voice.
const VOICE_FALL = 0.82;

/** Whether a meter reading is a voice still sounding, given the reading before it. */
export const voiceSounding = (level: number, previous: number): boolean =>
  level >= VOICE_LEVEL && level > previous * VOICE_FALL;

/** What speech-to-text has so far: words it will not change, then words it still may. */
export interface VoiceHeard {
  readonly settled: string;
  readonly tentative: string;
}

export interface VoiceClause {
  readonly text: string;
  /** A sentence ended, the person paused, an exact view command was heard, or it was typed. */
  readonly reason: "sentence" | "pause" | "eager" | "typed";
  /** When its last word arrived. */
  readonly lastWordAt: number;
}

export interface VoiceClauseState {
  readonly words: ReadonlyArray<string>;
  /** How many of `words` are settled. */
  readonly settled: number;
  /** How many of `words` already went out in a clause. */
  readonly taken: number;
  readonly changedAt: number;
  /** When the microphone last heard a voice. */
  readonly loudAt: number;
  /** When the stretch of voice that `loudAt` belongs to began. */
  readonly spokeAt: number;
  /** How far apart speech-to-text's steps have been lately, in ms. */
  readonly step: number;
}

export const NO_VOICE_CLAUSES: VoiceClauseState = {
  words: [],
  settled: 0,
  taken: 0,
  changedAt: 0,
  loudAt: 0,
  spokeAt: 0,
  step: 0,
};

const wordsOf = (text: string) => text.split(/\s+/).filter((word) => word !== "");
// "3." and "e.g." end no sentence.
const endsSentence = (word: string) =>
  /[.!?]["')\]]?$/.test(word) &&
  !/^(?:\d+\.|e\.g\.|i\.e\.|etc\.|vs\.|mr\.|mrs\.|ms\.|dr\.)$/i.test(word);

/** The words heard and not yet taken as a clause: settled ones, then the ones that may change. */
export function voicePending(state: VoiceClauseState): VoiceHeard {
  const from = Math.min(state.taken, state.words.length);
  const split = Math.max(from, state.settled);
  return {
    settled: state.words.slice(from, split).join(" "),
    tentative: state.words.slice(split).join(" "),
  };
}

const pendingText = (state: VoiceClauseState) => state.words.slice(state.taken).join(" ");

/**
 * Takes what speech-to-text has now. A sentence that ended in settled words goes out at once,
 * unless `hold` keeps everything for the pause, as a note being dictated does.
 */
export function voiceHeard(
  state: VoiceClauseState,
  heard: VoiceHeard,
  now: number,
  hold = false,
): { readonly state: VoiceClauseState; readonly clauses: ReadonlyArray<VoiceClause> } {
  const settledWords = wordsOf(heard.settled);
  const words = [...settledWords, ...wordsOf(heard.tentative)];
  const changed = words.join(" ") !== state.words.join(" ");
  let taken = Math.min(state.taken, words.length);
  const changedAt = changed ? now : state.changedAt;
  const gap = now - state.changedAt;
  const step =
    changed && state.changedAt > 0 && gap < VOICE_STEP_MAX_MS
      ? state.step === 0
        ? gap
        : state.step + (gap - state.step) * 0.3
      : state.step;
  const clauses: Array<VoiceClause> = [];
  if (!hold) {
    for (let index = taken; index < settledWords.length; index += 1) {
      if (!endsSentence(settledWords[index] ?? "")) continue;
      clauses.push({
        text: words.slice(taken, index + 1).join(" "),
        reason: "sentence",
        lastWordAt: changedAt,
      });
      taken = index + 1;
    }
  }
  return {
    state: {
      ...state,
      words,
      settled: settledWords.length,
      taken,
      changedAt,
      step,
    },
    clauses,
  };
}

/** The microphone heard a voice just now. */
export const voiceLoud = (state: VoiceClauseState, now: number): VoiceClauseState => ({
  ...state,
  loudAt: now,
  spokeAt: now - state.loudAt > VOICE_BREAK_MS ? now : state.spokeAt,
});

/**
 * Called as time passes: what is pending goes out once the person paused and the text caught up
 * with their voice. The pause is counted from the voice, not from the words, which arrive about
 * half a second late. Where the room never falls quiet, `eager` lets an exact command go sooner.
 */
export function voiceTick(
  state: VoiceClauseState,
  now: number,
  eager?: (text: string) => boolean,
): { readonly state: VoiceClauseState; readonly clause: VoiceClause | null } {
  const text = pendingText(state);
  if (text === "") return { state, clause: null };
  const silent = now - state.loudAt;
  const still = now - state.changedAt;
  const caughtUp =
    state.changedAt >= state.spokeAt + VOICE_CATCH_UP_MS || silent >= VOICE_CATCH_UP_MAX_MS;
  const settle =
    state.step === 0
      ? VOICE_SETTLE_UNTIMED_MS
      : Math.min(VOICE_SETTLE_MAX_MS, Math.max(VOICE_SETTLE_MS, state.step * 1.3));
  const paused =
    (caughtUp && silent >= VOICE_PAUSE_MS && still >= settle) || still >= VOICE_STALE_MS;
  const early = !paused && still >= VOICE_EAGER_STALE_MS && eager?.(text) === true;
  if (!paused && !early) return { state, clause: null };
  return {
    state: { ...state, taken: state.words.length },
    clause: { text, reason: paused ? "pause" : "eager", lastWordAt: state.changedAt },
  };
}

// A clause that goes on with the one before it, rather than correcting or replacing it.
const CONTINUES = /^(?:and|also|plus|then|and then|as well as|along with|with|too)\b/i;

/**
 * The one clause that waits behind the running one. A newer clause takes the waiting one's place,
 * so a correction is cheap, unless it goes on with it: then they wait as one.
 */
export function voiceWaiting(waiting: VoiceClause | null, next: VoiceClause): VoiceClause {
  if (waiting === null || !CONTINUES.test(next.text.trim())) return next;
  return { ...next, text: `${waiting.text} ${next.text}`.trim() };
}

/**
 * How long after the voice stops a request gathered for the person's agent is sent. A clause ends
 * on 0.7 s of quiet and its words settle about 0.9 s after the voice, so a breath between two
 * sentences of one thought, 1 to 1.5 s, keeps them together, and the wait this adds is small
 * beside the agent's own time.
 */
const VOICE_REQUEST_PAUSE_MS = 2_000;
/** In a room that never falls quiet: this long since the last sentence joined it, and it goes. */
const VOICE_REQUEST_STALE_MS = 4_000;

/** Whether the person has paused since `gatheredAt`, when the last sentence joined their request. */
export function voiceRequestPaused(
  state: VoiceClauseState,
  gatheredAt: number,
  now: number,
): boolean {
  if (pendingText(state) !== "") return false;
  return now - gatheredAt >= VOICE_REQUEST_STALE_MS || now - state.loudAt >= VOICE_REQUEST_PAUSE_MS;
}
