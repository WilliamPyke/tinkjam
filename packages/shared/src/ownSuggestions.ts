import {
  type GuestId,
  OWN_SUGGESTION_HANDLED_MAX,
  OWN_SUGGESTION_INPUT_MAX_CHARS,
  OWN_SUGGESTION_INPUT_MAX_ITEMS,
  OWN_SUGGESTION_ITEM_MAX_CHARS,
  OWN_SUGGESTION_MAX,
  OWN_SUGGESTION_TEXT_MAX_CHARS,
  OWN_SUGGESTION_WHY_MAX_CHARS,
  type OwnSuggestion,
  type OwnSuggestionItem,
  type OwnSuggestionKind,
  type ProviderDriverKind,
  type RoomBoard,
  type RoomBoardChange,
  type RoomBoardNote,
} from "@t3tools/contracts";

import { sanitizeLinkedPrompt } from "./promptLinks.ts";
import { ROOM_AGENT_REPLY_ID_PREFIX, roomTextHash } from "./roomBoard.ts";

/**
 * The agent kinds a suggesting run is offered on: the ones this app starts with every tool off
 * (see `ClaudeTextGeneration` and `CodexTextGeneration`). Any other kind gets no switch.
 */
const OWN_SUGGESTION_DRIVERS: ReadonlySet<string> = new Set(["claudeAgent", "codex"]);

export const ownSuggestionsOffered = (driver: ProviderDriverKind | string | undefined): boolean =>
  driver !== undefined && OWN_SUGGESTION_DRIVERS.has(driver);

type WatchedNote = Pick<
  RoomBoardNote,
  "id" | "text" | "kind" | "section" | "guestId" | "agent" | "soleWriter"
>;

const watchedKind = (
  note: Pick<RoomBoardNote, "kind" | "section">,
): OwnSuggestionItem["kind"] | undefined =>
  note.section === true
    ? "section"
    : note.kind === undefined
      ? "note"
      : note.kind === "task" || note.kind === "comment"
        ? note.kind
        : undefined;

/**
 * Whether `me` (null for the board's owner) wrote every word of a card's text by hand, as the
 * board's host recorded it. Who added a card, who may remove it and who it is assigned to say
 * nothing about this, so none of them is read: a card with no record is nobody's.
 */
const isOwnWriting = (note: WatchedNote, me: GuestId | null): boolean =>
  note.agent === undefined &&
  note.soleWriter !== undefined &&
  (note.soleWriter.guestId ?? null) === me &&
  (note.guestId ?? null) === me;

const clipped = (text: string) => text.trim().slice(0, OWN_SUGGESTION_ITEM_MAX_CHARS);

/**
 * What a suggesting run for `me` may read of a board: the notes, tasks, section titles and comments
 * that person alone wrote by hand, newest first, within the run's size. Everything else is left
 * out: what anyone else wrote or changed, what any agent wrote, and anything of unknown authorship.
 */
export function ownSuggestionItems(
  board: Pick<RoomBoard, "notes"> | undefined,
  me: GuestId | null,
): ReadonlyArray<OwnSuggestionItem> {
  const found: Array<{ readonly at: string; readonly item: OwnSuggestionItem }> = [];
  for (const note of board?.notes ?? []) {
    const kind = watchedKind(note);
    const text = clipped(note.text);
    if (kind !== undefined && text !== "" && isOwnWriting(note, me)) {
      // A tick counts only when this person made the card's last change themselves.
      const ticked =
        note.done === true && note.changed !== undefined && (note.changed.guestId ?? null) === me;
      found.push({
        at: note.changed?.at ?? "",
        item: { id: note.id, kind, text, ...(ticked ? { done: true as const } : {}) },
      });
    }
    if (note.kind !== "comment") continue;
    for (const reply of note.replies ?? []) {
      const said = clipped(reply.text);
      if (
        said === "" ||
        reply.agent !== undefined ||
        reply.id.startsWith(ROOM_AGENT_REPLY_ID_PREFIX) ||
        (reply.guestId ?? null) !== me
      ) {
        continue;
      }
      found.push({
        at: reply.at,
        item: { id: `${note.id}/${reply.id}`, kind: "reply", text: said },
      });
    }
  }
  const items: Array<OwnSuggestionItem> = [];
  let chars = 0;
  for (const { item } of [...found].sort((left, right) => right.at.localeCompare(left.at))) {
    if (items.length >= OWN_SUGGESTION_INPUT_MAX_ITEMS) break;
    if (chars + item.text.length > OWN_SUGGESTION_INPUT_MAX_CHARS) break;
    chars += item.text.length;
    items.push(item);
  }
  return items;
}

/** Names one state of a person's own writing, so the same writing is never sent twice. */
export const ownSuggestionItemsHash = (items: ReadonlyArray<OwnSuggestionItem>): string =>
  roomTextHash(
    [...items]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((item) => [item.id, item.kind, item.done === true ? "1" : "0", item.text].join("\u0000"))
      .join("\u0001"),
  );

/**
 * Whether a change `me` is making themselves is to their own writing: a card they add with words
 * on it, new words or a tick on a card that is all theirs, or a reply. Only these wake their
 * suggesting run; `board` is the board before the change.
 */
export function isOwnWritingChange(
  change: RoomBoardChange,
  board: Pick<RoomBoard, "notes"> | undefined,
  me: GuestId | null,
): boolean {
  if (change.type === "comment.reply") return change.text.trim() !== "";
  if (change.type !== "note.put") return false;
  const existing = board?.notes.find((note) => note.id === change.noteId);
  if (existing === undefined) {
    return (
      change.text.trim() !== "" &&
      watchedKind({
        kind: change.kind,
        ...(change.section === true ? { section: true as const } : {}),
      }) !== undefined
    );
  }
  if (watchedKind(existing) === undefined || !isOwnWriting(existing, me)) return false;
  return (
    change.text !== existing.text ||
    (change.done !== undefined && change.done !== (existing.done === true))
  );
}

/** How two suggestions are told apart: their words, whatever their case, spacing or full stop. */
export const ownSuggestionKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!?…\s]+$/u, "")
    .trim();

const KINDS: ReadonlySet<string> = new Set<OwnSuggestionKind>(["task", "note", "question"]);

const oneLine = (value: unknown, max: number): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = sanitizeLinkedPrompt(value).text.replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The suggestions in a run's reply that may be shown: at most five, each of a known kind with one
 * line of text, about only items the run was given, and none the person already added or
 * dismissed. A reply of any other shape gives none; nothing of it is ever shown as it came.
 */
export function ownSuggestionsOfReply(
  reply: unknown,
  items: ReadonlyArray<Pick<OwnSuggestionItem, "id">>,
  handled: ReadonlyArray<string>,
): ReadonlyArray<OwnSuggestion> {
  if (!isRecord(reply) || !Array.isArray(reply.suggestions)) return [];
  const given = new Set(items.map((item) => item.id));
  const seen = new Set(handled.slice(-OWN_SUGGESTION_HANDLED_MAX).map(ownSuggestionKey));
  const suggestions: Array<OwnSuggestion> = [];
  for (const raw of reply.suggestions) {
    if (suggestions.length >= OWN_SUGGESTION_MAX) break;
    if (!isRecord(raw) || typeof raw.kind !== "string" || !KINDS.has(raw.kind)) continue;
    const text = oneLine(raw.text, OWN_SUGGESTION_TEXT_MAX_CHARS);
    const why = oneLine(raw.why ?? "", OWN_SUGGESTION_WHY_MAX_CHARS);
    if (text === undefined || text === "" || why === undefined) continue;
    const key = ownSuggestionKey(text);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    const about = Array.isArray(raw.about)
      ? [
          ...new Set(
            raw.about.filter((id): id is string => typeof id === "string" && given.has(id)),
          ),
        ].slice(0, 8)
      : [];
    suggestions.push({
      id: roomTextHash(`${raw.kind}\n${key}`),
      kind: raw.kind as OwnSuggestionKind,
      text,
      why,
      about,
    });
  }
  return suggestions;
}
