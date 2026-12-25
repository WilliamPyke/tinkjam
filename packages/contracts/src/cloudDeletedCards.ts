import * as Schema from "effect/Schema";

import { GuestId, IsoDateTime, NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { CLOUD_BOARD_ROUTE } from "./guestShare.ts";

/**
 * Cards deleted from a cloud board, kept by the board host beside the board, never in it, for
 * `CLOUD_DELETED_CARDS_DAYS`. Session routes (`?share=`) for people who can change the board.
 * `GET` lists them as `CloudDeletedCards`.
 */
export const CLOUD_DELETED_CARDS_ROUTE = `${CLOUD_BOARD_ROUTE}/deleted`;
/**
 * `POST` a `CloudDeletedRestoreRequest`: puts cards back where they were, with their lines, as a
 * board change by the caller. Answered as `CloudDeletedRestoreResult`.
 */
export const CLOUD_DELETED_RESTORE_ROUTE = `${CLOUD_DELETED_CARDS_ROUTE}/restore`;
/**
 * `POST` a `CloudDeletedUndoRequest`: the caller takes back their own restore, deleting the cards
 * it put back that nobody changed since. Answered as `CloudDeletedUndoResult`.
 */
export const CLOUD_DELETED_UNDO_ROUTE = `${CLOUD_DELETED_CARDS_ROUTE}/undo`;

export const CLOUD_DELETED_CARDS_DAYS = 30;
/** The deleted cards one board keeps, newest first; the oldest go past it. */
export const CLOUD_DELETED_CARDS_MAX = 500;

const CloudDeletedId = TrimmedNonEmptyString.check(Schema.isMaxLength(64));

/** What kind of card it was, as the list names it. */
export const CloudDeletedCardKind = Schema.Literals([
  "note",
  "task",
  "link",
  "image",
  "page",
  "slide",
  "comment",
  "section",
  "shape",
  "text",
]);
export type CloudDeletedCardKind = typeof CloudDeletedCardKind.Type;

export const CloudDeletedCard = Schema.Struct({
  id: CloudDeletedId,
  kind: CloudDeletedCardKind,
  /** Its first words, or its address; empty when it had none. */
  label: Schema.String,
});
export type CloudDeletedCard = typeof CloudDeletedCard.Type;

/** Cards one person deleted together. */
export const CloudDeletedGroup = Schema.Struct({
  id: CloudDeletedId,
  at: IsoDateTime,
  /** Their name as it was then. */
  by: Schema.String,
  byId: GuestId,
  cards: Schema.Array(CloudDeletedCard),
});
export type CloudDeletedGroup = typeof CloudDeletedGroup.Type;

/** Newest first, without cards that are on the board again. */
export const CloudDeletedCards = Schema.Struct({ groups: Schema.Array(CloudDeletedGroup) });
export type CloudDeletedCards = typeof CloudDeletedCards.Type;

export const CloudDeletedRestoreRequest = Schema.Struct({
  group: CloudDeletedId,
  /** Absent: the whole group. */
  cards: Schema.optional(
    Schema.Array(CloudDeletedId).check(Schema.isMaxLength(CLOUD_DELETED_CARDS_MAX)),
  ),
});
export type CloudDeletedRestoreRequest = typeof CloudDeletedRestoreRequest.Type;

export const CloudDeletedRestoreResult = Schema.Struct({
  /** Names this restore, for its Undo. */
  restore: CloudDeletedId,
  /** The cards put back. */
  cards: Schema.Array(CloudDeletedId),
  /** Cards the board had no room for, still kept here. */
  full: NonNegativeInt,
  lines: NonNegativeInt,
});
export type CloudDeletedRestoreResult = typeof CloudDeletedRestoreResult.Type;

export const CloudDeletedUndoRequest = Schema.Struct({ restore: CloudDeletedId });
export type CloudDeletedUndoRequest = typeof CloudDeletedUndoRequest.Type;

export const CloudDeletedUndoResult = Schema.Struct({
  /** Where the cards taken off are kept now, to restore them again; null when none went. */
  group: Schema.NullOr(CloudDeletedId),
  cards: Schema.Array(CloudDeletedId),
  /** Cards someone changed since the restore, left on the board. */
  kept: NonNegativeInt,
});
export type CloudDeletedUndoResult = typeof CloudDeletedUndoResult.Type;
