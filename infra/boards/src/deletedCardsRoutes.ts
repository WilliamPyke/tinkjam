// @effect-diagnostics globalDate:off - The board host is plain Cloudflare code, outside the Effect runtime.
import {
  CLOUD_DELETED_CARDS_ROUTE,
  CLOUD_DELETED_RESTORE_ROUTE,
  CLOUD_DELETED_UNDO_ROUTE,
  CloudDeletedRestoreRequest,
  CloudDeletedUndoRequest,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  type CloudDeletedRestoreResult,
  type CloudDeletedUndoResult,
  type RoomBoard,
  type RoomBoardNote,
} from "@t3tools/contracts";
import {
  applyRoomBoardChange,
  EMPTY_ROOM_BOARD,
  roomBoardWithCardsBack,
} from "@t3tools/shared/roomBoard";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { cardSign, type DeletedCardRecord, type DeletedCards } from "./deletedCards.ts";
import {
  roomFailure,
  roomScope,
  type CloudGuest,
  type CloudRoom,
  type RoomFailure,
} from "./room.ts";

const decodeRestore = Schema.decodeUnknownOption(Schema.fromJsonString(CloudDeletedRestoreRequest));
const decodeUndo = Schema.decodeUnknownOption(Schema.fromJsonString(CloudDeletedUndoRequest));

const GONE = "These cards are no longer kept.";
const NO_UNDO = "This restore can no longer be undone.";
const NONE_FIT = "This board has as many cards as it holds. Delete some first, then try again.";
/** Per person, per minute: reading the list, and restoring from it or undoing that. */
export const DELETED_READ_LIMIT = 60;
export const DELETED_CHANGE_LIMIT = 20;

export const DELETED_CARDS_ROUTES: ReadonlySet<string> = new Set([
  CLOUD_DELETED_CARDS_ROUTE,
  CLOUD_DELETED_RESTORE_ROUTE,
  CLOUD_DELETED_UNDO_ROUTE,
]);

/** What a board's object lends the deleted cards' routes. */
export interface DeletedCardsHost {
  readonly deleted: DeletedCards;
  readonly guest: CloudGuest;
  /** The board as it is now. */
  readonly room: () => CloudRoom;
  readonly allow: (kind: "read" | "change") => boolean;
  /** Keeps a change this person made, as any board change is kept, and shows it to everyone. */
  readonly saveChange: (before: CloudRoom, next: CloudRoom) => Promise<void>;
  readonly now: () => number;
  readonly answer: (body: unknown) => Response;
  readonly refuse: (failure: RoomFailure) => Response;
}

/**
 * Cards as they go back: a live view of a card that is not coming back with it, nor on the board,
 * shows what it showed when it was deleted, as its own.
 */
function cardsToPutBack(
  board: RoomBoard,
  records: ReadonlyArray<DeletedCardRecord>,
): ReadonlyArray<RoomBoardNote> {
  const there = new Set([
    ...board.notes.map((note) => note.id),
    ...records.map((record) => record.note.id),
  ]);
  return records.map(({ note, shown }) => {
    if (note.viewOf === undefined || there.has(note.viewOf)) return note;
    const { viewOf: _viewOf, ...own } = note;
    return shown === undefined ? own : { ...own, artifact: shown };
  });
}

/**
 * The board's deleted cards for someone who can change the board; `checkAccess` has already
 * turned away view-only people and view links.
 */
export async function deletedCardsRoute(
  request: Request,
  url: URL,
  host: DeletedCardsHost,
): Promise<Response> {
  const { deleted, guest } = host;
  const nowMs = host.now();
  if (url.pathname === CLOUD_DELETED_CARDS_ROUTE) {
    if (!host.allow("read")) return host.refuse(roomFailure("too_fast"));
    return host.answer(await deleted.list(host.room().board ?? EMPTY_ROOM_BOARD, nowMs));
  }
  if (!host.allow("change")) return host.refuse(roomFailure("too_fast"));
  const text = await request.text();
  const at = new Date(nowMs).toISOString();
  if (url.pathname === CLOUD_DELETED_RESTORE_ROUTE) {
    const body = decodeRestore(text);
    if (Option.isNone(body)) return host.refuse(roomFailure("bad_request"));
    const kept = await deleted.cardsOf(body.value.group, body.value.cards, nowMs);
    if (kept === undefined) return host.refuse(roomFailure("bad_request", GONE));
    const before = host.room();
    const board = before.board ?? EMPTY_ROOM_BOARD;
    const onBoard = kept.records.filter((record) =>
      board.notes.some((note) => note.id === record.note.id),
    );
    const back = roomBoardWithCardsBack(
      board,
      roomScope(before),
      guest.id,
      cardsToPutBack(board, kept.records),
      kept.group.lines,
      ROOM_CLOUD_BOARD_MAX_NOTES,
    );
    if (back.back.length === 0 && back.full > 0) {
      return host.refuse(roomFailure("board_full", NONE_FIT));
    }
    if (back.back.length > 0) {
      await host.saveChange(before, { ...before, board: back.board, updatedAt: at });
    }
    await deleted.forget(kept.group.id, [...back.back, ...onBoard.map((record) => record.note.id)]);
    const drawn = new Set((back.board.edges ?? []).map((edge) => edge.id));
    await deleted.handOver(
      kept.group.lines.filter((edge) => !drawn.has(edge.id)),
      kept.group.id,
    );
    const restored = new Set(back.back);
    const restore = await deleted.keepRestore(
      guest.id,
      back.board.notes.filter((note) => restored.has(note.id)),
      nowMs,
    );
    const result: CloudDeletedRestoreResult = {
      restore,
      cards: back.back,
      full: back.full,
      lines: back.lines,
    };
    return host.answer(result);
  }
  if (url.pathname !== CLOUD_DELETED_UNDO_ROUTE) return host.refuse(roomFailure("unavailable"));
  const body = decodeUndo(text);
  if (Option.isNone(body)) return host.refuse(roomFailure("bad_request"));
  const found = await deleted.restoreOf(body.value.restore, nowMs);
  // Only whoever restored takes it back: Undo is theirs, as any change's is.
  if (found === undefined || found.entry.by !== guest.id) {
    return host.refuse(roomFailure("rejected", NO_UNDO));
  }
  const before = host.room();
  let board = before.board ?? EMPTY_ROOM_BOARD;
  const scope = roomScope(before);
  const going: Array<string> = [];
  let kept = 0;
  for (const card of found.entry.cards) {
    const note = board.notes.find((candidate) => candidate.id === card.id);
    if (note === undefined) continue;
    if (cardSign(note) !== card.sign) {
      kept++;
      continue;
    }
    // As the board's owner would: these are cards this person put back, so deleting them again
    // is theirs to do whoever added them, and loses nothing, as they are kept here once more.
    const next = applyRoomBoardChange(
      board,
      scope,
      null,
      { type: "note.remove", noteId: card.id },
      at,
    );
    if (Result.isFailure(next)) kept++;
    else {
      board = next.success;
      going.push(card.id);
    }
  }
  if (going.length > 0) {
    await host.saveChange(before, { ...before, board, updatedAt: at });
  }
  await deleted.forgetRestore(found.key);
  const first = going[0];
  const result: CloudDeletedUndoResult = {
    group: first === undefined ? null : await deleted.groupWith(first),
    cards: going,
    kept,
  };
  return host.answer(result);
}
