import {
  CLOUD_BOARD_COPIES_ROUTE,
  CLOUD_BOARD_LINK_ROUTE,
  CLOUD_BOARD_OUTLINE_ROUTE,
  CLOUD_BOARD_PICTURE_MAX_BYTES,
  CLOUD_BOARD_PICTURES_ROUTE,
  CLOUD_BOARD_PICTURE_COPY_ROUTE,
  CLOUD_BOARD_PEOPLE_REMOVE_ROUTE,
  CLOUD_BOARD_PEOPLE_ROLE_ROUTE,
  CLOUD_BOARD_ROUTE,
  CLOUD_BOARD_SHARING_ROUTE,
  CLOUD_BOARD_TITLE_ROUTE,
  CLOUD_DECK_COPY_ROUTE,
  CLOUD_DECK_FORGET_ROUTE,
  CLOUD_DECK_HISTORY_ROUTE,
  CLOUD_DECK_RESTORE_ROUTE,
  CLOUD_DECK_SAVE_ROUTE,
  CLOUD_DECK_VERSION_ROUTE,
  CLOUD_DELETED_CARDS_ROUTE,
  CLOUD_DELETED_RESTORE_ROUTE,
  CLOUD_DELETED_UNDO_ROUTE,
  CLOUD_PAGE_HISTORY_ROUTE,
  CLOUD_PAGE_RESTORE_ROUTE,
  CLOUD_PAGE_VERSION_ROUTE,
  GUEST_BOARD_CHANGES_ROUTE,
  GUEST_BOARD_CURSOR_ROUTE,
  GUEST_BOARD_EDITING_ROUTE,
  GUEST_BOARD_PRESENT_ROUTE,
  GUEST_BOARD_ROUTE,
  GUEST_BOARD_WORKSHOP_ROUTE,
  GUEST_HANDOFF_ROUTE,
  GUEST_ROUTE_PREFIX,
  ROOM_BOARD_CHANGE_MAX_BYTES,
  ROOM_CURSOR_MAX_BYTES,
} from "@t3tools/contracts";

import { roomFailure, type RoomFailure } from "./room.ts";

export const INVITE_ROUTE = `${GUEST_ROUTE_PREFIX}/invite`;
export const REDEEM_ROUTE = `${GUEST_ROUTE_PREFIX}/redeem`;
export const SESSION_ROUTE = `${GUEST_ROUTE_PREFIX}/session`;
export const STREAM_ROUTE = `${GUEST_ROUTE_PREFIX}/stream`;

// As on a machine's guest routes: a name or a title; a pointer is a few bytes. A board change, which
// may carry a slide, has its own cap.
export const JSON_MAX_BODY_BYTES = 64 * 1024;
const PRESENT_MAX_BODY_BYTES = 512;
// Up to 50 selected elements' indexes.
const EDITING_MAX_BODY_BYTES = 1024;

/** The routes signed by a session on one board (`?share=`), each with its method and body cap. */
export const SESSION_ROUTES: Readonly<Record<string, { method: string; maxBytes: number }>> = {
  [CLOUD_BOARD_ROUTE]: { method: "DELETE", maxBytes: 0 },
  [CLOUD_BOARD_PEOPLE_REMOVE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_BOARD_PEOPLE_ROLE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_BOARD_LINK_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_BOARD_SHARING_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_BOARD_COPIES_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_BOARD_TITLE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [SESSION_ROUTE]: { method: "GET", maxBytes: 0 },
  [STREAM_ROUTE]: { method: "GET", maxBytes: 0 },
  [CLOUD_BOARD_OUTLINE_ROUTE]: { method: "GET", maxBytes: 0 },
  [GUEST_BOARD_ROUTE]: { method: "POST", maxBytes: ROOM_BOARD_CHANGE_MAX_BYTES },
  // A page's changes as it closes, which go as one keepalive request: 64 KiB at most.
  [GUEST_BOARD_CHANGES_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [GUEST_BOARD_CURSOR_ROUTE]: { method: "POST", maxBytes: ROOM_CURSOR_MAX_BYTES },
  [GUEST_BOARD_PRESENT_ROUTE]: { method: "POST", maxBytes: PRESENT_MAX_BODY_BYTES },
  [GUEST_BOARD_EDITING_ROUTE]: { method: "POST", maxBytes: EDITING_MAX_BODY_BYTES },
  // A vote's chosen cards are at most a board's cards' ids.
  [GUEST_BOARD_WORKSHOP_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [GUEST_HANDOFF_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  // An image's own bytes, not JSON: only for someone who can change the board.
  [CLOUD_BOARD_PICTURES_ROUTE]: { method: "POST", maxBytes: CLOUD_BOARD_PICTURE_MAX_BYTES },
  // Another board's images, by id, for slides pasted here: only for someone who can change it.
  [CLOUD_BOARD_PICTURE_COPY_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  // A deck's saved versions: only for someone who can change the board.
  [CLOUD_DECK_HISTORY_ROUTE]: { method: "GET", maxBytes: 0 },
  [CLOUD_DECK_VERSION_ROUTE]: { method: "GET", maxBytes: 0 },
  [CLOUD_DECK_SAVE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_DECK_RESTORE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_DECK_COPY_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_DECK_FORGET_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  // Cards deleted from the board: only for someone who can change it.
  [CLOUD_DELETED_CARDS_ROUTE]: { method: "GET", maxBytes: 0 },
  [CLOUD_DELETED_RESTORE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  [CLOUD_DELETED_UNDO_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
  // A page's versions: anyone on the board reads them, only someone who can change it restores.
  [CLOUD_PAGE_HISTORY_ROUTE]: { method: "GET", maxBytes: 0 },
  [CLOUD_PAGE_VERSION_ROUTE]: { method: "GET", maxBytes: 0 },
  [CLOUD_PAGE_RESTORE_ROUTE]: { method: "POST", maxBytes: JSON_MAX_BODY_BYTES },
};

/**
 * Who a session is on the board: someone who can change it, someone on it who can only look, or
 * someone looking on from the view link, who is nobody on it.
 */
export type BoardAccess = "edit" | "view" | "link";

// Reading the board. Someone on it who can only look may still leave it, and manage it when they
// are an owner of its workspace; those routes check that themselves.
const LOOKING: ReadonlySet<string> = new Set([
  SESSION_ROUTE,
  STREAM_ROUTE,
  CLOUD_BOARD_OUTLINE_ROUTE,
]);
const ON_THE_BOARD: ReadonlySet<string> = new Set([
  CLOUD_BOARD_PEOPLE_REMOVE_ROUTE,
  CLOUD_BOARD_PEOPLE_ROLE_ROUTE,
  CLOUD_BOARD_LINK_ROUTE,
  CLOUD_BOARD_SHARING_ROUTE,
  CLOUD_BOARD_COPIES_ROUTE,
]);
// A page's earlier versions are the board's own, for anyone on it to read. Not for a view link.
const READING_PAGES: ReadonlySet<string> = new Set([
  CLOUD_PAGE_HISTORY_ROUTE,
  CLOUD_PAGE_VERSION_ROUTE,
]);

/** Whether a session with `access` may use a session route at all, or why not. */
export function checkAccess(access: BoardAccess, route: string): RoomFailure | null {
  // Anyone looking may follow a presentation; `presentRequest` says who may present.
  if (access === "edit" || LOOKING.has(route) || route === GUEST_BOARD_PRESENT_ROUTE) return null;
  if (access === "view" && (ON_THE_BOARD.has(route) || READING_PAGES.has(route))) return null;
  return roomFailure("view_only");
}
