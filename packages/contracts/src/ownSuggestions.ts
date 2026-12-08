import * as Schema from "effect/Schema";

import { IsoDateTime, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** How much of a person's own writing one suggesting run reads, newest first. */
export const OWN_SUGGESTION_INPUT_MAX_CHARS = 12_000;
export const OWN_SUGGESTION_INPUT_MAX_ITEMS = 200;
export const OWN_SUGGESTION_ITEM_MAX_CHARS = 2_000;
export const OWN_SUGGESTION_MAX = 5;
export const OWN_SUGGESTION_TEXT_MAX_CHARS = 200;
export const OWN_SUGGESTION_WHY_MAX_CHARS = 200;
/** How many suggestions a person already added or dismissed go with a run, so none repeats. */
export const OWN_SUGGESTION_HANDLED_MAX = 40;

const ItemId = TrimmedNonEmptyString.check(Schema.isMaxLength(140));

/**
 * One piece of a person's own writing, as their own computer's suggesting run reads it. Only what
 * that person wrote by hand goes in one: see `ownSuggestionItems`.
 */
export const OwnSuggestionItem = Schema.Struct({
  id: ItemId,
  kind: Schema.Literals(["note", "task", "section", "comment", "reply"]),
  text: Schema.String.check(Schema.isMaxLength(OWN_SUGGESTION_ITEM_MAX_CHARS)),
  /** A task this person ticked themselves. */
  done: Schema.optional(Schema.Literal(true)),
});
export type OwnSuggestionItem = typeof OwnSuggestionItem.Type;

export const OwnSuggestionKind = Schema.Literals(["task", "note", "question"]);
export type OwnSuggestionKind = typeof OwnSuggestionKind.Type;

/** Something a person's own agent suggests they do. Shown to them alone; it changes nothing. */
export const OwnSuggestion = Schema.Struct({
  id: TrimmedNonEmptyString.check(Schema.isMaxLength(64)),
  kind: OwnSuggestionKind,
  text: TrimmedNonEmptyString.check(Schema.isMaxLength(OWN_SUGGESTION_TEXT_MAX_CHARS)),
  why: Schema.String.check(Schema.isMaxLength(OWN_SUGGESTION_WHY_MAX_CHARS)),
  /** The person's own items it is about, each one the run was given. */
  about: Schema.Array(ItemId).check(Schema.isMaxLength(8)),
});
export type OwnSuggestion = typeof OwnSuggestion.Type;

/** The thread on this computer that the person's agent on a board runs from. */
export const OwnSuggestionsWatchInput = Schema.Struct({ threadId: ThreadId });
export type OwnSuggestionsWatchInput = typeof OwnSuggestionsWatchInput.Type;

/**
 * The person changed their own writing on the board. Sent by their own browser, for their own
 * edits only, with nothing in it but what they wrote.
 */
export const OwnSuggestionsObserveInput = Schema.Struct({
  threadId: ThreadId,
  items: Schema.Array(OwnSuggestionItem).check(Schema.isMaxLength(OWN_SUGGESTION_INPUT_MAX_ITEMS)),
  /** The texts of suggestions this person already added or dismissed. */
  handled: Schema.Array(
    Schema.String.check(Schema.isMaxLength(OWN_SUGGESTION_TEXT_MAX_CHARS)),
  ).check(Schema.isMaxLength(OWN_SUGGESTION_HANDLED_MAX)),
});
export type OwnSuggestionsObserveInput = typeof OwnSuggestionsObserveInput.Type;

/**
 * What a watch says, whole each time, so a reader that keeps only the newest misses nothing.
 */
export const OwnSuggestionsEvent = Schema.Struct({
  /**
   * `watching`: on, nothing running. `thinking`: a run is on its way. `limit`: this hour's runs
   * are used up. `unavailable`: the thread is gone, or its agent kind cannot run with tools off.
   */
  status: Schema.Literals(["watching", "thinking", "limit", "unavailable"]),
  /** With `limit`: when the next run may start. */
  until: Schema.optional(IsoDateTime),
  /** The newest run made nothing that could be shown. */
  failed: Schema.optional(Schema.Literal(true)),
  /** What the newest finished run suggested, which may be nothing, and when it finished. */
  suggested: Schema.optional(
    Schema.Struct({
      at: IsoDateTime,
      suggestions: Schema.Array(OwnSuggestion).check(Schema.isMaxLength(OWN_SUGGESTION_MAX)),
    }),
  ),
});
export type OwnSuggestionsEvent = typeof OwnSuggestionsEvent.Type;
