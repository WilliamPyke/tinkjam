// @effect-diagnostics globalDate:off - The board host is plain Cloudflare code, outside the Effect runtime.
import {
  CLOUD_PAGE_HISTORY_NOTE_PARAM,
  CLOUD_PAGE_HISTORY_ROUTE,
  CLOUD_PAGE_HISTORY_VERSION_PARAM,
  CLOUD_PAGE_RESTORE_ROUTE,
  CLOUD_PAGE_VERSION_ROUTE,
  CloudPageRestoreRequest,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  type RoomArtifactContent,
} from "@t3tools/contracts";
import {
  EMPTY_ROOM_BOARD,
  roomArtifactChangeWithinLimits,
  roomArtifactSource,
} from "@t3tools/shared/roomBoard";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { pageVersionBody, type PageHistory, type PageHistoryNow } from "./pageHistory.ts";
import {
  canChange,
  isBoardPage,
  roomFailure,
  type CloudGuest,
  type CloudRoom,
  type RoomFailure,
} from "./room.ts";

const decodeRestore = Schema.decodeUnknownOption(Schema.fromJsonString(CloudPageRestoreRequest));

const NOTE_ID_MAX = 64;
const NO_PAGE = "This page is no longer on the board.";
const GONE = "This version is no longer kept.";
/** Per person, per minute: reading the list and versions, and restoring one. */
export const PAGE_HISTORY_READ_LIMIT = 120;
export const PAGE_HISTORY_CHANGE_LIMIT = 20;

export const PAGE_HISTORY_ROUTES: ReadonlySet<string> = new Set([
  CLOUD_PAGE_HISTORY_ROUTE,
  CLOUD_PAGE_VERSION_ROUTE,
  CLOUD_PAGE_RESTORE_ROUTE,
]);

/** What a board's object lends the history routes. */
export interface PageHistoryHost {
  readonly history: PageHistory;
  readonly guest: CloudGuest;
  /** The board as it is now. */
  readonly room: () => CloudRoom;
  /** Whether this person may make another request of this kind now. */
  readonly allow: (kind: "read" | "change") => boolean;
  /** Keeps a change this person made, as any board change is kept, and shows it to everyone. */
  readonly saveChange: (before: CloudRoom, next: CloudRoom) => Promise<void>;
  readonly now: () => number;
  readonly answer: (body: unknown) => Response;
  readonly refuse: (failure: RoomFailure) => Response;
}

export const pageHistoryNow = (room: CloudRoom, nowMs: number): PageHistoryNow => ({
  nowMs,
  nameOf: (guestId) => room.guests.find((guest) => guest.id === guestId)?.name,
});

/**
 * A page's history for someone on the board; `checkAccess` has already turned away view links, and
 * people who can only look from restoring.
 */
export async function pageHistoryRoute(
  request: Request,
  url: URL,
  host: PageHistoryHost,
): Promise<Response> {
  const { history } = host;
  const nowMs = host.now();
  const board = () => host.room().board ?? EMPTY_ROOM_BOARD;
  const now = () => pageHistoryNow(host.room(), nowMs);
  if (url.pathname !== CLOUD_PAGE_RESTORE_ROUTE) {
    const note = url.searchParams.get(CLOUD_PAGE_HISTORY_NOTE_PARAM) ?? "";
    if (note === "" || note.length > NOTE_ID_MAX) return host.refuse(roomFailure("bad_request"));
    if (!host.allow("read")) return host.refuse(roomFailure("too_fast"));
    if (url.pathname === CLOUD_PAGE_HISTORY_ROUTE) {
      const listed = await history.list(board(), note, now());
      return listed === null
        ? host.refuse(roomFailure("bad_request", NO_PAGE))
        : host.answer(listed);
    }
    const versionId = url.searchParams.get(CLOUD_PAGE_HISTORY_VERSION_PARAM) ?? "";
    const version = await history.version(board(), note, versionId, now());
    return version === null
      ? host.refuse(roomFailure("bad_request", GONE))
      : host.answer(pageVersionBody(version));
  }
  if (!canChange(host.guest)) return host.refuse(roomFailure("view_only"));
  if (!host.allow("change")) return host.refuse(roomFailure("too_fast"));
  const body = decodeRestore(await request.text());
  if (Option.isNone(body)) return host.refuse(roomFailure("bad_request"));
  const version = await history.version(board(), body.value.note, body.value.version, now());
  const before = host.room();
  const source = roomArtifactSource(before.board, body.value.note);
  if (!isBoardPage(source)) return host.refuse(roomFailure("bad_request", NO_PAGE));
  if (version === null) return host.refuse(roomFailure("bad_request", GONE));
  if (!version.newest) {
    const { previous: _previous, versions: _versions, ...shown } = source.artifact;
    const artifact: RoomArtifactContent = {
      ...version.entry.meta,
      body: version.body,
      previous: shown,
    };
    const was = before.board ?? EMPTY_ROOM_BOARD;
    const restored = roomArtifactChangeWithinLimits(
      was,
      {
        ...was,
        notes: was.notes.map((note) => (note === source ? { ...source, artifact } : note)),
      },
      source.id,
      ROOM_CLOUD_BOARD_MAX_NOTES,
    );
    if (Result.isFailure(restored)) return host.refuse(roomFailure("rejected", restored.failure));
    await history.whileRestoring(source.id, { from: version.entry.at, by: host.guest.name }, () =>
      host.saveChange(before, {
        ...before,
        board: restored.success,
        updatedAt: new Date(nowMs).toISOString(),
      }),
    );
  }
  const listed = await history.list(board(), body.value.note, now());
  return listed === null ? host.refuse(roomFailure("bad_request", NO_PAGE)) : host.answer(listed);
}
