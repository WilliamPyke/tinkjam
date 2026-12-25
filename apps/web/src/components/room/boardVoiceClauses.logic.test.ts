import { describe, expect, it } from "vite-plus/test";

import {
  NO_VOICE_CLAUSES,
  type VoiceClause,
  type VoiceClauseState,
  voiceHeard,
  voiceLoud,
  voicePending,
  voiceRequestPaused,
  voiceSounding,
  voiceTick,
  voiceWaiting,
} from "./boardVoiceClauses.logic";

type Step =
  | readonly [at: number, "heard", settled: string, tentative: string, hold?: boolean]
  | readonly [at: number, "loud"]
  | readonly [at: number, "tick", eager?: string];

/** Plays what the microphone and speech-to-text did over time; answers each clause with when it went. */
function play(steps: ReadonlyArray<Step>) {
  let state: VoiceClauseState = NO_VOICE_CLAUSES;
  const out: Array<readonly [number, string, VoiceClause["reason"]]> = [];
  for (const step of steps) {
    const [at, kind] = step;
    if (kind === "loud") state = voiceLoud(state, at);
    else if (kind === "heard") {
      const result = voiceHeard(state, { settled: step[2], tentative: step[3] }, at, step[4]);
      state = result.state;
      for (const clause of result.clauses) out.push([at, clause.text, clause.reason]);
    } else {
      const result = voiceTick(state, at, (text) => text === step[2]);
      state = result.state;
      if (result.clause !== null) out.push([at, result.clause.text, result.clause.reason]);
    }
  }
  return { out, pending: voicePending(state) };
}

describe("voice clauses", () => {
  it.each<readonly [string, ReadonlyArray<Step>, ReadonlyArray<readonly [number, string, string]>]>(
    [
      [
        "a settled sentence goes at once",
        [[100, "heard", "Zoom in.", ""]],
        [[100, "Zoom in.", "sentence"]],
      ],
      [
        "two settled sentences go as two clauses, in order",
        [[100, "heard", "Select all. Group these.", "and"]],
        [
          [100, "Select all.", "sentence"],
          [100, "Group these.", "sentence"],
        ],
      ],
      [
        "a sentence end in words that may still change waits",
        [
          [100, "heard", "", "Zoom in."],
          [300, "tick"],
        ],
        [],
      ],
      [
        "words with no sentence end go after the pause, not before",
        [
          [100, "loud"],
          [300, "loud"],
          [500, "heard", "make three notes", "about pricing"],
          [900, "tick"],
          [1000, "tick"],
          [1160, "tick"],
        ],
        [[1160, "make three notes about pricing", "pause"]],
      ],
      [
        "a voice heard again holds the clause until its words come",
        [
          [100, "heard", "", "add a section"],
          [600, "loud"],
          [800, "loud"],
          [1100, "tick"],
          [1200, "heard", "", "add a section here"],
          [1500, "tick"],
          [1860, "tick"],
        ],
        [[1860, "add a section here", "pause"]],
      ],
      [
        "or until a long while passed: it may have been a cough",
        [
          [100, "heard", "", "tidy"],
          [500, "loud"],
          [1200, "tick"],
          [1700, "tick"],
        ],
        [[1700, "tidy", "pause"]],
      ],
      [
        "words that arrive just as the voice stops are not kept waiting",
        [
          [100, "loud"],
          [400, "loud"],
          [700, "loud"],
          [950, "heard", "connect", ""],
          [1000, "loud"],
          [1100, "heard", "connect these", ""],
          [1600, "tick"],
          [1700, "tick"],
        ],
        [[1700, "connect these", "pause"]],
      ],
      [
        "a command is not run on its first word when the next comes late",
        [
          [100, "loud"],
          [257, "heard", "Next", ""],
          [600, "tick", "Next"],
          [627, "heard", "Next slide", ""],
          [800, "tick", "Next"],
          [1150, "tick", "Next"],
        ],
        [[1150, "Next slide", "pause"]],
      ],
      [
        "a pause as long as a comma's does not split what is said",
        [
          [100, "loud"],
          [300, "heard", "turn these into tasks", ""],
          [700, "tick"],
          [750, "loud"],
          [1000, "loud"],
          [1200, "loud"],
          [1300, "tick"],
          [1700, "heard", "turn these into tasks and give them to me", ""],
          [1960, "tick"],
          [2360, "tick"],
        ],
        [[2360, "turn these into tasks and give them to me", "pause"]],
      ],
      [
        "a word that arrives in two steps is not cut in half",
        [
          [100, "loud"],
          [300, "heard", "zoom to", ""],
          [650, "heard", "zoom to pr", ""],
          [810, "tick"],
          [830, "heard", "zoom to pricing", ""],
          [1100, "tick"],
          [1250, "tick"],
        ],
        [[1250, "zoom to pricing", "pause"]],
      ],
      [
        "before the steps are timed, the words wait longer",
        [
          [5000, "loud"],
          [5300, "heard", "undo", ""],
          [5800, "tick"],
          [5960, "tick"],
        ],
        [[5960, "undo", "pause"]],
      ],
      [
        "where speech-to-text takes slow steps, the wait follows them",
        [
          [600, "heard", "make", ""],
          [900, "loud"],
          [1200, "heard", "make a deck", ""],
          [1700, "tick"],
          [1800, "heard", "make a deck about this", ""],
          [2300, "tick"],
          [2600, "tick"],
        ],
        [[2600, "make a deck about this", "pause"]],
      ],
      [
        "in a room that never falls quiet, an exact view command goes sooner",
        [
          [100, "heard", "", "fit everything"],
          [900, "loud"],
          [950, "tick", "fit everything"],
          [1000, "loud"],
          [1050, "tick", "fit everything"],
        ],
        [[1050, "fit everything", "eager"]],
      ],
      [
        "in a room that never falls quiet, words that stood still go anyway",
        [
          [100, "heard", "", "fit everything"],
          [1900, "loud"],
          [2000, "tick"],
          [2100, "loud"],
          [2150, "tick"],
        ],
        [[2150, "fit everything", "pause"]],
      ],
      [
        "what went is not said again when more words follow",
        [
          [100, "heard", "Undo.", ""],
          [400, "heard", "Undo. Now zoom", "out"],
          [1100, "tick"],
        ],
        [
          [100, "Undo.", "sentence"],
          [1100, "Now zoom out", "pause"],
        ],
      ],
      [
        "a held note keeps its sentences until the pause",
        [
          [100, "heard", "Add a note. Pricing is too high.", "We should", true],
          [300, "heard", "Add a note. Pricing is too high. We should fix it.", "", true],
          [1000, "tick"],
        ],
        [[1000, "Add a note. Pricing is too high. We should fix it.", "pause"]],
      ],
      [
        "a number or an abbreviation ends no sentence",
        [
          [100, "heard", "add 3. items e.g. milk", ""],
          [200, "tick"],
        ],
        [],
      ],
      [
        "a new stretch of listening with fewer words starts from where it is",
        [
          [100, "heard", "Zoom in.", ""],
          [200, "heard", "", ""],
          [300, "heard", "Fit everything.", ""],
        ],
        [
          [100, "Zoom in.", "sentence"],
          [300, "Fit everything.", "sentence"],
        ],
      ],
      ["silence says nothing", [[5000, "tick"]], []],
    ],
  )("%s", (_name, steps, clauses) => {
    expect(play(steps).out).toEqual(clauses);
  });

  it("shows what is pending as settled words then words that may change", () => {
    expect(play([[100, "heard", "Zoom in. Then add a", "note about"]]).pending).toEqual({
      settled: "Then add a",
      tentative: "note about",
    });
  });
});

describe("voiceSounding", () => {
  it.each([
    ["a rising level is a voice", 0.3, 0.2, true],
    ["a level that dips a little is still a voice", 0.29, 0.3, true],
    ["the meter falling after the sound stopped is not", 0.24, 0.3, false],
    ["nor is a level under the floor", 0.05, 0.01, false],
  ] as const)("%s", (_name, level, previous, sounding) => {
    expect(voiceSounding(level, previous)).toBe(sounding);
  });
});

describe("voiceWaiting", () => {
  const clause = (text: string): VoiceClause => ({ text, reason: "pause", lastWordAt: 0 });
  it.each([
    ["nothing waits: the new clause does", null, "make them yellow", "make them yellow"],
    [
      "a correction takes the waiting clause's place",
      "make them yellow",
      "no, make them green",
      "no, make them green",
    ],
    [
      "another ask takes its place too",
      "make them yellow",
      "summarise this section",
      "summarise this section",
    ],
    [
      "one that goes on with it waits with it",
      "make three notes",
      "and put them in risks",
      "make three notes and put them in risks",
    ],
    [
      "so does one that adds to it",
      "add a task for Sam",
      "also one for Ana",
      "add a task for Sam also one for Ana",
    ],
  ] as const)("%s", (_name, waiting, next, text) => {
    expect(voiceWaiting(waiting === null ? null : clause(waiting), clause(next)).text).toBe(text);
  });
});

describe("voiceRequestPaused", () => {
  const said = (loudAt: number, pending = ""): VoiceClauseState => ({
    ...NO_VOICE_CLAUSES,
    words: pending === "" ? [] : pending.split(" "),
    loudAt,
  });
  it.each([
    [
      "the voice stopped a second ago: a breath between sentences",
      said(1_000),
      1_900,
      2_000,
      false,
    ],
    ["the voice stopped two seconds ago", said(1_000), 1_900, 3_000, true],
    ["they are speaking again", said(2_900), 1_900, 3_000, false],
    ["words of the next sentence are still to go", said(1_000, "and keep"), 1_900, 3_500, false],
    ["a room that never falls quiet, soon after", said(5_000), 1_900, 5_000, false],
    ["a room that never falls quiet, four seconds on", said(5_900), 1_900, 5_900, true],
  ] as const)("%s", (_name, state, gatheredAt, now, paused) => {
    expect(voiceRequestPaused(state, gatheredAt, now)).toBe(paused);
  });
});
