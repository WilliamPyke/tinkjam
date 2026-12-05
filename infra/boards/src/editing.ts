import type {
  GuestEditingRequest,
  GuestId,
  RoomEditingAt,
  RoomEditingEvent,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import { roomFailure, type RoomFailure } from "./room.ts";

/**
 * Who has which slide open in the slide editor, what they selected and where their pointer is.
 * Live only, as pointers and presenting are: never kept, and gone with the page. Keyed by stream.
 */
export interface RoomEditors {
  readonly editors: ReadonlyMap<string, { readonly guestId: GuestId; readonly at: RoomEditingAt }>;
  /** When each page's requests were taken lately, by stream. */
  readonly sent: ReadonlyMap<string, ReadonlyArray<number>>;
}

export const EMPTY_EDITORS: RoomEditors = { editors: new Map(), sent: new Map() };

// As often as a pointer, which the page already spaces out.
const EDITING_LIMIT = { count: 20, windowMs: 1_000 };

export interface EditingOutcome {
  readonly editors: RoomEditors;
  /** The decks whose editors are told again. */
  readonly decks: ReadonlyArray<string>;
  /** The page opened this deck just now, and is told who else has it open. */
  readonly joined: string | null;
}

const sameAt = (left: RoomEditingAt | undefined, right: RoomEditingAt | null) =>
  JSON.stringify(left ?? null) === JSON.stringify(right);

/**
 * The open page a request from `guestId` names, or null when the host no longer has it: a page
 * that reopened its stream, whose editor says it left on the old one. That is dropped, not refused.
 */
export function editingPage<
  Page extends { readonly id: string; readonly viewHash: string | null; readonly guestId: GuestId },
>(
  pages: Iterable<Page>,
  stream: string,
  guestId: GuestId,
): Result.Result<Page | null, RoomFailure> {
  for (const page of pages) {
    if (page.id !== stream) continue;
    return page.viewHash === null && page.guestId === guestId
      ? Result.succeed(page)
      : Result.fail(roomFailure("inactive"));
  }
  return Result.succeed(null);
}

/** Applies one request from the page `stream` of `guestId`, or says it came too fast. */
export function editingRequest(
  live: RoomEditors,
  from: { readonly stream: string; readonly guestId: GuestId },
  request: GuestEditingRequest,
  now: number,
): Result.Result<EditingOutcome, RoomFailure> {
  const recent = (live.sent.get(from.stream) ?? []).filter(
    (at) => at > now - EDITING_LIMIT.windowMs,
  );
  if (recent.length >= EDITING_LIMIT.count) return Result.fail(roomFailure("too_fast"));
  const sent = new Map(live.sent).set(from.stream, [...recent, now]);
  const before = live.editors.get(from.stream);
  if (sameAt(before?.at, request.at)) {
    return Result.succeed({ editors: { ...live, sent }, decks: [], joined: null });
  }
  const editors = new Map(live.editors);
  if (request.at === null) editors.delete(from.stream);
  else editors.set(from.stream, { guestId: from.guestId, at: request.at });
  const decks = [...new Set([before?.at.deckId, request.at?.deckId])].filter(
    (deckId): deckId is string => deckId !== undefined,
  );
  const joined =
    request.at !== null && before?.at.deckId !== request.at.deckId ? request.at.deckId : null;
  return Result.succeed({ editors: { editors, sent }, decks, joined });
}

/** The editors without those `gone` says no longer count, and the decks they left. */
function without(
  live: RoomEditors,
  gone: (stream: string, guestId: GuestId) => boolean,
  sent: ReadonlyMap<string, ReadonlyArray<number>> = live.sent,
): { readonly editors: RoomEditors; readonly decks: ReadonlyArray<string> } {
  const editors = new Map(live.editors);
  const decks = new Set<string>();
  for (const [stream, editor] of live.editors) {
    if (!gone(stream, editor.guestId)) continue;
    editors.delete(stream);
    decks.add(editor.at.deckId);
  }
  if (decks.size === 0 && sent === live.sent) return { editors: live, decks: [] };
  return { editors: { editors, sent }, decks: [...decks] };
}

/** The editors once a page closed. */
export function editingWithoutStream(live: RoomEditors, stream: string) {
  if (!live.sent.has(stream)) return without(live, (each) => each === stream);
  const sent = new Map(live.sent);
  sent.delete(stream);
  return without(live, (each) => each === stream, sent);
}

/** The editors once someone may no longer change the board. */
export const editingWithoutPerson = (live: RoomEditors, guestId: GuestId) =>
  without(live, (_, each) => each === guestId);

/** Everyone with `deckId` open in the slide editor. */
export function editingEventFor(live: RoomEditors, deckId: string): RoomEditingEvent {
  const editing = [...live.editors.values()]
    .filter((editor) => editor.at.deckId === deckId)
    .map((editor) => ({ guestId: editor.guestId, ...editor.at }))
    .toSorted((left, right) => left.guestId.localeCompare(right.guestId));
  return { type: "editing", deckId, editing };
}

/** The pages with `deckId` open in the slide editor. */
export function streamsEditing(live: RoomEditors, deckId: string): ReadonlySet<string> {
  const streams = new Set<string>();
  for (const [stream, editor] of live.editors) if (editor.at.deckId === deckId) streams.add(stream);
  return streams;
}
