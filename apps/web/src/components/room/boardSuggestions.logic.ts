import {
  OWN_SUGGESTION_HANDLED_MAX,
  OwnSuggestion,
  type OwnSuggestionsEvent,
  type RoomBoardNote,
} from "@t3tools/contracts";
import { ownSuggestionKey } from "@t3tools/shared/ownSuggestions";
import * as Schema from "effect/Schema";

/** The most suggestions the tray holds; older ones fall off as new ones come. */
const TRAY_MAX = 12;

/**
 * One person's suggestions for one board, kept in their browser and nowhere else: whether they
 * turned suggesting on, what is waiting for them, and what they already added or dismissed.
 */
export const SuggestionsTray = Schema.Struct({
  on: Schema.Boolean,
  /** Newest first. */
  items: Schema.Array(OwnSuggestion),
  /** The words of what they added or dismissed, oldest first, so none is suggested again. */
  handled: Schema.Array(Schema.String),
  /** When the newest run taken in finished, so the same run is taken in once. */
  seenAt: Schema.optional(Schema.String),
});
export type SuggestionsTray = typeof SuggestionsTray.Type;

export const EMPTY_SUGGESTIONS_TRAY: SuggestionsTray = { on: false, items: [], handled: [] };

/** Where a person's tray for a board is kept in their browser. */
export const suggestionsTrayKey = (shareId: string, viewer: string | null) =>
  `tinkjam:suggestions:v1:${shareId}:${viewer ?? "owner"}`;

/** The tray with what a run suggested, less anything already there, added or dismissed. */
export function trayWithRun(
  tray: SuggestionsTray,
  suggested: NonNullable<OwnSuggestionsEvent["suggested"]>,
): SuggestionsTray {
  if (!tray.on || suggested.at === tray.seenAt) return tray;
  const known = new Set([
    ...tray.handled.map(ownSuggestionKey),
    ...tray.items.map((item) => ownSuggestionKey(item.text)),
  ]);
  const fresh = suggested.suggestions.filter((suggestion) => {
    const key = ownSuggestionKey(suggestion.text);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
  return { ...tray, items: [...fresh, ...tray.items].slice(0, TRAY_MAX), seenAt: suggested.at };
}

const handledWith = (tray: SuggestionsTray, texts: ReadonlyArray<string>) =>
  [...tray.handled, ...texts].slice(-OWN_SUGGESTION_HANDLED_MAX);

/** The tray once one suggestion is added to the board or dismissed: gone, and not suggested again. */
export function trayWithout(tray: SuggestionsTray, id: string): SuggestionsTray {
  const gone = tray.items.find((item) => item.id === id);
  if (gone === undefined) return tray;
  return {
    ...tray,
    items: tray.items.filter((item) => item !== gone),
    handled: handledWith(tray, [gone.text]),
  };
}

/** The tray with everything waiting dismissed. */
export const trayCleared = (tray: SuggestionsTray): SuggestionsTray => ({
  ...tray,
  items: [],
  handled: handledWith(
    tray,
    tray.items.map((item) => item.text),
  ),
});

/** Off keeps what was added or dismissed, so turning it on again repeats nothing. */
export const trayTurned = (tray: SuggestionsTray, on: boolean): SuggestionsTray =>
  on ? { ...tray, on } : { ...tray, on, items: [] };

/** The card a suggestion becomes on the board: a task, or a note that says what to settle. */
export const suggestionCard = (
  suggestion: Pick<OwnSuggestion, "kind" | "text">,
): Pick<RoomBoardNote, "kind" | "text"> => ({
  text: suggestion.text,
  ...(suggestion.kind === "task" ? { kind: "task" as const } : {}),
});

export const SUGGESTION_KIND_LABELS: Readonly<Record<OwnSuggestion["kind"], string>> = {
  task: "Task",
  note: "Note",
  question: "Question",
};

/** What the person's computer says of their suggestions now. */
export type SuggestionsStatus =
  | { readonly kind: "offline" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "thinking" }
  | { readonly kind: "limit"; readonly until: string }
  | { readonly kind: "failed" }
  | { readonly kind: "nothing" }
  | { readonly kind: "watching" };

/**
 * `connected` is false when their computer is not reached; `event` is the newest word from it.
 */
export function suggestionsStatus(
  connected: boolean,
  event: OwnSuggestionsEvent | null,
): SuggestionsStatus {
  if (!connected) return { kind: "offline" };
  if (event === null) return { kind: "watching" };
  if (event.status === "unavailable") return { kind: "unavailable" };
  if (event.status === "thinking") return { kind: "thinking" };
  if (event.status === "limit" && event.until !== undefined) {
    return { kind: "limit", until: event.until };
  }
  if (event.failed === true) return { kind: "failed" };
  return event.suggested?.suggestions.length === 0 ? { kind: "nothing" } : { kind: "watching" };
}

/** One line for the tray: what is happening, in the person's words. */
export function suggestionsStatusLine(
  status: SuggestionsStatus,
  waiting: number,
  clock: (iso: string) => string,
): string {
  switch (status.kind) {
    case "offline":
      return "Your computer is not connected, so nothing new is suggested. It starts again when Tinkjam Sync is running.";
    case "unavailable":
      return "Your agent on this board cannot make suggestions. Claude and Codex agents can.";
    case "thinking":
      return "Reading what you wrote…";
    case "limit":
      return `That is all for this hour. The next suggestions can start at ${clock(status.until)}.`;
    case "failed":
      return "The last try made nothing to show. It tries again after your next edit.";
    case "nothing":
      return waiting === 0 ? "Nothing to suggest from what you wrote." : "";
    case "watching":
      return waiting === 0 ? "Suggestions show here about a minute after you stop writing." : "";
  }
}
