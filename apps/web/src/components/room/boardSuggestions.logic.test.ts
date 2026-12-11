import type { OwnSuggestion } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_SUGGESTIONS_TRAY,
  type SuggestionsTray,
  suggestionCard,
  suggestionsStatus,
  trayCleared,
  trayTurned,
  trayWithRun,
  trayWithout,
} from "./boardSuggestions.logic";

const suggestion = (id: string, text: string, kind: OwnSuggestion["kind"] = "task") =>
  ({ id, kind, text, why: "", about: [] }) satisfies OwnSuggestion;
const on: SuggestionsTray = { ...EMPTY_SUGGESTIONS_TRAY, on: true };
const run = (at: string, ...suggestions: ReadonlyArray<OwnSuggestion>) => ({ at, suggestions });
const texts = (tray: SuggestionsTray) => tray.items.map((item) => item.text);

describe("a person's suggestions tray", () => {
  it("takes in a run once, newest first, and nothing while it is off", () => {
    const first = trayWithRun(on, run("t1", suggestion("a", "Book the venue")));
    expect(texts(first)).toEqual(["Book the venue"]);
    expect(trayWithRun(first, run("t1", suggestion("b", "Never shown")))).toBe(first);
    expect(texts(trayWithRun(first, run("t2", suggestion("b", "Email the caterer"))))).toEqual([
      "Email the caterer",
      "Book the venue",
    ]);
    expect(trayWithRun(EMPTY_SUGGESTIONS_TRAY, run("t1", suggestion("a", "Book the venue")))).toBe(
      EMPTY_SUGGESTIONS_TRAY,
    );
  });

  it("never repeats what is waiting, was added or was dismissed", () => {
    const waiting = trayWithRun(
      on,
      run("t1", suggestion("a", "Book the venue"), suggestion("b", "Email the caterer")),
    );
    const added = trayWithout(waiting, "a");
    expect(texts(added)).toEqual(["Email the caterer"]);
    const again = trayWithRun(
      added,
      run(
        "t2",
        suggestion("a2", "book the venue."),
        suggestion("b2", "Email the caterer"),
        suggestion("c", "Pick a date"),
        suggestion("c2", "Pick a date!"),
      ),
    );
    expect(texts(again)).toEqual(["Pick a date", "Email the caterer"]);
  });

  it("remembers what was cleared, and what was handled before it was turned off", () => {
    const waiting = trayWithRun(
      on,
      run("t1", suggestion("a", "Book the venue"), suggestion("b", "Email the caterer")),
    );
    const cleared = trayCleared(trayWithout(waiting, "a"));
    expect(cleared.items).toEqual([]);
    const off = trayTurned(trayWithRun(cleared, run("t2", suggestion("c", "Pick a date"))), false);
    expect(off).toMatchObject({ on: false, items: [] });
    const back = trayWithRun(
      trayTurned(off, true),
      run("t3", suggestion("a3", "Book the venue"), suggestion("b3", "Email the caterer")),
    );
    expect(back.items).toEqual([]);
  });

  it("adds a task as a task, and a note or a question as a note", () => {
    expect(suggestionCard(suggestion("a", "Book the venue"))).toEqual({
      kind: "task",
      text: "Book the venue",
    });
    expect(suggestionCard(suggestion("a", "Who signs off?", "question"))).toEqual({
      text: "Who signs off?",
    });
    expect(suggestionCard(suggestion("a", "Budget is 4k", "note"))).toEqual({
      text: "Budget is 4k",
    });
  });

  it.each([
    { connected: false, event: { status: "thinking" as const }, kind: "offline" },
    { connected: true, event: null, kind: "watching" },
    { connected: true, event: { status: "unavailable" as const }, kind: "unavailable" },
    { connected: true, event: { status: "thinking" as const }, kind: "thinking" },
    { connected: true, event: { status: "limit" as const, until: "t" }, kind: "limit" },
    {
      connected: true,
      event: { status: "watching" as const, failed: true as const },
      kind: "failed",
    },
    {
      connected: true,
      event: { status: "watching" as const, suggested: run("t1") },
      kind: "nothing",
    },
  ])("says $kind", ({ connected, event, kind }) => {
    expect(suggestionsStatus(connected, event).kind).toBe(kind);
  });
});
