/** How long with no new words, and no voice, before what was said is taken as a clause. */
const VOICE_PAUSE_MS = 600;
/** A view command said exactly runs this soon after its last word, before the pause is over. */
const VOICE_EAGER_MS = 250;
/** How long after the voice stops the text is trusted to hold all of it. */
const VOICE_CATCH_UP_MS = 200;
/** Past this, a clause goes whether or not the text caught up with the voice. */
const VOICE_CATCH_UP_MAX_MS = 1_400;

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
  readonly updatedAt: number;
  /** When the microphone last heard a voice. */
  readonly loudAt: number;
}

export const NO_VOICE_CLAUSES: VoiceClauseState = {
  words: [],
  settled: 0,
  taken: 0,
  changedAt: 0,
  updatedAt: 0,
  loudAt: 0,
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
      updatedAt: now,
    },
    clauses,
  };
}

/** The microphone heard a voice just now. */
export const voiceLoud = (state: VoiceClauseState, now: number): VoiceClauseState => ({
  ...state,
  loudAt: now,
});

/**
 * Called as time passes: what is pending goes out once the person paused and the text caught up
 * with their voice, or sooner when `eager` says it is an exact command that is safe to run early.
 */
export function voiceTick(
  state: VoiceClauseState,
  now: number,
  eager?: (text: string) => boolean,
): { readonly state: VoiceClauseState; readonly clause: VoiceClause | null } {
  const text = pendingText(state);
  if (text === "") return { state, clause: null };
  const quietFor = now - Math.max(state.changedAt, state.loudAt);
  const caughtUp =
    state.updatedAt >= state.loudAt + VOICE_CATCH_UP_MS ||
    now - state.loudAt >= VOICE_CATCH_UP_MAX_MS;
  const paused = quietFor >= VOICE_PAUSE_MS && caughtUp;
  const early = !paused && now - state.changedAt >= VOICE_EAGER_MS && eager?.(text) === true;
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
