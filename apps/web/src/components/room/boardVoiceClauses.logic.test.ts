import { describe, expect, it } from "vite-plus/test";

import {
  NO_VOICE_CLAUSES,
  type VoiceClause,
  type VoiceClauseState,
  voiceHeard,
  voiceLoud,
  voicePending,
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
          [200, "heard", "make three notes", "about pricing"],
          [400, "heard", "make three notes", "about pricing"],
          [700, "tick"],
          [820, "tick"],
        ],
        [[820, "make three notes about pricing", "pause"]],
      ],
      [
        "a voice still heard holds the clause though the words stopped changing",
        [
          [100, "heard", "", "add a section"],
          [600, "loud"],
          [800, "tick"],
          [900, "heard", "", "add a section"],
          [1300, "tick"],
        ],
        [[1300, "add a section", "pause"]],
      ],
      [
        "the text has to catch up with the voice, or a long while pass",
        [
          [100, "heard", "", "tidy"],
          [500, "loud"],
          [1200, "tick"],
          [2000, "tick"],
        ],
        [[2000, "tidy", "pause"]],
      ],
      [
        "an exact view command goes early",
        [
          [100, "heard", "", "zoom in"],
          [200, "tick", "zoom in"],
          [360, "tick", "zoom in"],
        ],
        [[360, "zoom in", "eager"]],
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
