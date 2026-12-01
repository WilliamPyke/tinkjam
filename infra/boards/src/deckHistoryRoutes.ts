// @effect-diagnostics globalDate:off - The board host is plain Cloudflare code, outside the Effect runtime.
import {
  CLOUD_DECK_COPY_ROUTE,
  CLOUD_DECK_FORGET_ROUTE,
  CLOUD_DECK_HISTORY_DECK_PARAM,
  CLOUD_DECK_HISTORY_ROUTE,
  CLOUD_DECK_HISTORY_VERSION_PARAM,
  CLOUD_DECK_RESTORE_ROUTE,
  CLOUD_DECK_SAVE_ROUTE,
  CLOUD_DECK_VERSION_ROUTE,
  CloudDeckSaveRequest,
  CloudDeckVersionRequest,
  type CloudDeckCopyResult,
} from "@t3tools/contracts";
import { EMPTY_ROOM_BOARD } from "@t3tools/shared/roomBoard";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { deckSlides, type DeckHistory } from "./deckHistory.ts";
import { copyDeck, restoreDeck } from "./deckRestore.ts";
import { roomFailure, type CloudGuest, type CloudRoom, type RoomFailure } from "./room.ts";

const decodeSave = Schema.decodeUnknownOption(Schema.fromJsonString(CloudDeckSaveRequest));
const decodeVersion = Schema.decodeUnknownOption(Schema.fromJsonString(CloudDeckVersionRequest));

const DECK_ID_MAX = 64;
const GONE = "This version is no longer kept.";
/** Per person, per minute: reading the list and versions, and changing the deck from them. */
export const DECK_HISTORY_READ_LIMIT = 60;
export const DECK_HISTORY_CHANGE_LIMIT = 20;

export const DECK_HISTORY_ROUTES: ReadonlySet<string> = new Set([
  CLOUD_DECK_HISTORY_ROUTE,
  CLOUD_DECK_VERSION_ROUTE,
  CLOUD_DECK_SAVE_ROUTE,
  CLOUD_DECK_RESTORE_ROUTE,
  CLOUD_DECK_COPY_ROUTE,
  CLOUD_DECK_FORGET_ROUTE,
]);

/** What a board's object lends the history routes. */
export interface DeckHistoryHost {
  readonly history: DeckHistory;
  readonly guest: CloudGuest;
  /** The board as it is now. */
  readonly room: () => CloudRoom;
  /** Whether this person may make another request of this kind now. */
  readonly allow: (kind: "read" | "change") => boolean;
  /** Keeps a change this person made, as any board change is kept, and shows it to everyone. */
  readonly saveChange: (before: CloudRoom, next: CloudRoom) => Promise<void>;
  readonly newId: () => string;
  readonly now: () => number;
  readonly answer: (body: unknown) => Response;
  readonly refuse: (failure: RoomFailure) => Response;
}

const deckParam = (url: URL) => {
  const deck = url.searchParams.get(CLOUD_DECK_HISTORY_DECK_PARAM);
  return deck === null || deck === "" || deck.length > DECK_ID_MAX ? null : deck;
};

/**
 * A deck's history for someone who can change the board; `checkAccess` has already turned away
 * view-only people and view links.
 */
export async function deckHistoryRoute(
  request: Request,
  url: URL,
  host: DeckHistoryHost,
): Promise<Response> {
  const { history } = host;
  const nowMs = host.now();
  const board = () => host.room().board ?? EMPTY_ROOM_BOARD;
  if (url.pathname === CLOUD_DECK_HISTORY_ROUTE || url.pathname === CLOUD_DECK_VERSION_ROUTE) {
    const deck = deckParam(url);
    if (deck === null) return host.refuse(roomFailure("bad_request"));
    if (!host.allow("read")) return host.refuse(roomFailure("too_fast"));
    if (url.pathname === CLOUD_DECK_HISTORY_ROUTE) return host.answer(await history.list(deck));
    const versionId = url.searchParams.get(CLOUD_DECK_HISTORY_VERSION_PARAM) ?? "";
    const version = await history.version(deck, versionId);
    return version === null ? host.refuse(roomFailure("bad_request", GONE)) : host.answer(version);
  }
  if (!host.allow("change")) return host.refuse(roomFailure("too_fast"));
  const text = await request.text();
  if (url.pathname === CLOUD_DECK_SAVE_ROUTE) {
    const body = decodeSave(text);
    if (Option.isNone(body)) return host.refuse(roomFailure("bad_request"));
    const saved = await history.save(board(), body.value.deck, body.value.name, nowMs);
    return Result.isFailure(saved)
      ? host.refuse(saved.failure)
      : host.answer(await history.list(body.value.deck));
  }
  const body = decodeVersion(text);
  if (Option.isNone(body)) return host.refuse(roomFailure("bad_request"));
  const { deck, version: versionId } = body.value;
  if (url.pathname === CLOUD_DECK_FORGET_ROUTE) {
    const forgot = await history.forget(deck, versionId);
    return Result.isFailure(forgot)
      ? host.refuse(forgot.failure)
      : host.answer(await history.list(deck));
  }
  const version = await history.version(deck, versionId);
  if (version === null) return host.refuse(roomFailure("bad_request", GONE));
  const at = new Date(nowMs).toISOString();
  if (url.pathname === CLOUD_DECK_COPY_ROUTE) {
    const before = host.room();
    const copied = copyDeck(before, host.guest.id, deck, version.slides, at, host.newId);
    if (Result.isFailure(copied)) return host.refuse(copied.failure);
    await host.saveChange(before, copied.success.room);
    const result: CloudDeckCopyResult = { slideId: copied.success.slideId };
    return host.answer(result);
  }
  if (url.pathname !== CLOUD_DECK_RESTORE_ROUTE) return host.refuse(roomFailure("unavailable"));
  // The deck as it is now is kept first, so restoring can be undone by restoring that.
  await history.keepDeck(board(), deck, nowMs);
  const before = host.room();
  const restored = restoreDeck(before, host.guest.id, deck, version.slides, at, host.newId);
  if (Result.isFailure(restored)) return host.refuse(restored.failure);
  const next = restored.success.room;
  if (next !== before) {
    await host.saveChange(before, next);
    const slides = deckSlides(host.room().board ?? EMPTY_ROOM_BOARD, deck) ?? [];
    if (slides.length > 0) {
      await history.keep(deck, slides, { by: [host.guest.name], restoredFrom: version.at }, nowMs);
    }
  }
  return host.answer(restored.success.result);
}
