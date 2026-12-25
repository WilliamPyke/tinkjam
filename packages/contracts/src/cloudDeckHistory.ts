import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { CLOUD_BOARD_ROUTE, ROOM_BOARD_MAX_SLIDES } from "./guestShare.ts";

/**
 * A deck's saved versions on a cloud board, kept beside the board, never in it. Session routes
 * (`?share=`) for people who can change the board. `GET ?deck=` (`ROOM_LOOSE_DECK` or a section's
 * id) lists them newest first.
 */
export const CLOUD_DECK_HISTORY_ROUTE = `${CLOUD_BOARD_ROUTE}/history`;
/** `GET ?deck=&version=`: one version's slides, as `CloudDeckVersionSlides`. */
export const CLOUD_DECK_VERSION_ROUTE = `${CLOUD_DECK_HISTORY_ROUTE}/version`;
/** `POST` a `CloudDeckSaveRequest`: keeps the deck as it is now under a name. */
export const CLOUD_DECK_SAVE_ROUTE = `${CLOUD_DECK_HISTORY_ROUTE}/save`;
/**
 * `POST` a `CloudDeckVersionRequest`: makes the deck that version again, as ordinary board changes
 * by the caller, answered as `CloudDeckRestoreResult`. The deck as it was is kept as a version
 * first, so restoring can itself be undone.
 */
export const CLOUD_DECK_RESTORE_ROUTE = `${CLOUD_DECK_HISTORY_ROUTE}/restore`;
/** `POST` a `CloudDeckVersionRequest`: puts that version beside the deck as a new section. */
export const CLOUD_DECK_COPY_ROUTE = `${CLOUD_DECK_HISTORY_ROUTE}/copy`;
/** `POST` a `CloudDeckVersionRequest`: deletes a named version. Automatic ones thin out alone. */
export const CLOUD_DECK_FORGET_ROUTE = `${CLOUD_DECK_HISTORY_ROUTE}/delete`;
export const CLOUD_DECK_HISTORY_DECK_PARAM = "deck";
export const CLOUD_DECK_HISTORY_VERSION_PARAM = "version";

const CLOUD_DECK_VERSION_NAME_MAX_LENGTH = 80;
/** Named versions one deck keeps. */
export const CLOUD_DECK_NAMED_VERSIONS_MAX = 20;

const CloudDeckId = TrimmedNonEmptyString.check(Schema.isMaxLength(64));
const CloudDeckVersionId = TrimmedNonEmptyString.check(Schema.isMaxLength(64));

export const CloudDeckVersion = Schema.Struct({
  id: CloudDeckVersionId,
  at: IsoDateTime,
  /** Absent for a version kept automatically. */
  name: Schema.optional(TrimmedNonEmptyString),
  /** The names of who changed the deck since the version before, as they were then. */
  by: Schema.Array(Schema.String),
  slides: NonNegativeInt,
  /** When the version this one restored was kept. */
  restoredFrom: Schema.optional(IsoDateTime),
});
export type CloudDeckVersion = typeof CloudDeckVersion.Type;

export const CloudDeckHistory = Schema.Struct({ versions: Schema.Array(CloudDeckVersion) });
export type CloudDeckHistory = typeof CloudDeckHistory.Type;

export const CloudDeckVersionSlides = Schema.Struct({
  id: CloudDeckVersionId,
  at: IsoDateTime,
  slides: Schema.Array(Schema.Struct({ id: Schema.String, body: Schema.String })).check(
    Schema.isMaxLength(ROOM_BOARD_MAX_SLIDES),
  ),
});
export type CloudDeckVersionSlides = typeof CloudDeckVersionSlides.Type;

export const CloudDeckSaveRequest = Schema.Struct({
  deck: CloudDeckId,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(CLOUD_DECK_VERSION_NAME_MAX_LENGTH)),
});
export type CloudDeckSaveRequest = typeof CloudDeckSaveRequest.Type;

export const CloudDeckVersionRequest = Schema.Struct({
  deck: CloudDeckId,
  version: CloudDeckVersionId,
});
export type CloudDeckVersionRequest = typeof CloudDeckVersionRequest.Type;

/** What a restore did: slides whose page changed, came back, were deleted, or stayed. */
export const CloudDeckRestoreResult = Schema.Struct({
  changed: NonNegativeInt,
  added: NonNegativeInt,
  removed: NonNegativeInt,
  /** Slides added since by someone else, which only they can delete: kept after the rest. */
  kept: NonNegativeInt,
});
export type CloudDeckRestoreResult = typeof CloudDeckRestoreResult.Type;

/** The first slide of the copy, to open it. */
export const CloudDeckCopyResult = Schema.Struct({ slideId: TrimmedNonEmptyString });
export type CloudDeckCopyResult = typeof CloudDeckCopyResult.Type;
