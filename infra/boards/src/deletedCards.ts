// @effect-diagnostics globalDate:off - The board host is plain Cloudflare code, outside the Effect runtime.
import {
  CLOUD_DELETED_CARDS_DAYS,
  CLOUD_DELETED_CARDS_MAX,
  type CloudDeletedCard,
  type CloudDeletedCardKind,
  type CloudDeletedCards,
  type GuestId,
  isRoomSlidePage,
  type RoomArtifactContent,
  type RoomBoard,
  type RoomBoardEdge,
  type RoomBoardNote,
  roomBoardNoteRef,
} from "@t3tools/contracts";
import { roomArtifactSource } from "@t3tools/shared/roomBoard";

import type { HistoryStorage } from "./deckHistory.ts";
import { picturesIn } from "./pictures.ts";
import { storageBatches } from "./room.ts";

/**
 * Cards deleted from a board, kept by the board host in the board's own storage beside the board,
 * as deck versions are: never in the board, which is sent whole to every open page on each change.
 * Each card is kept whole under its own key; its group (who deleted it, when, its lines and a
 * preview of each card) under another, which is all the list reads.
 */

/** The characters of the deleted cards one board keeps, all together; the oldest go first. */
export const DELETED_CARDS_MAX_CHARACTERS = 20_000_000;
/** Cards one person deletes this close together are one group. */
export const DELETED_GROUP_WINDOW_MS = 60_000;
/** The restores a board remembers for their Undo, and for how long. */
export const RESTORES_KEPT = 20;
export const RESTORE_UNDO_MS = 24 * 60 * 60_000;
const KEPT_MS = CLOUD_DELETED_CARDS_DAYS * 24 * 60 * 60_000;
const LABEL_MAX = 80;

// A thread box, code window or pull request window belongs to someone's agent on their computer,
// which wrote what it shows: it is not kept.
const KEPT_KINDS: ReadonlySet<RoomBoardNote["kind"]> = new Set([
  undefined,
  "task",
  "link",
  "artifact",
  "comment",
]);

interface GroupCard extends CloudDeletedCard {
  /** The characters its record takes. */
  readonly size: number;
}

export interface DeletedGroupEntry {
  readonly id: string;
  readonly at: string;
  /** When a card last joined it, epoch ms. */
  readonly last: number;
  readonly by: string;
  readonly byId: GuestId;
  readonly cards: ReadonlyArray<GroupCard>;
  /** The lines that went with its cards. */
  readonly lines: ReadonlyArray<RoomBoardEdge>;
}

export interface DeletedCardRecord {
  readonly note: RoomBoardNote;
  /** What a live view showed of the card it followed, for when that card is gone. */
  readonly shown?: RoomArtifactContent;
}

interface RestoreEntry {
  readonly id: string;
  readonly by: GuestId;
  readonly cards: ReadonlyArray<{ readonly id: string; readonly sign: string }>;
}

const GROUP_PREFIX = "deleted:group:";
const RESTORE_PREFIX = "deleted:restore:";
// Zero-padded epoch ms, so keys list oldest first.
const stamp = (ms: number) => String(Math.max(0, Math.floor(ms))).padStart(15, "0");
const groupKey = (atMs: number, id: string) => `${GROUP_PREFIX}${stamp(atMs)}:${id}`;
const cardKey = (groupId: string, cardId: string) => `deleted:card:${groupId}:${cardId}`;
const restoreKey = (atMs: number, id: string) => `${RESTORE_PREFIX}${stamp(atMs)}:${id}`;

export function deletedKindOf(board: RoomBoard, note: RoomBoardNote): CloudDeletedCardKind {
  if (note.section === true) return "section";
  if (note.shape !== undefined) return "shape";
  if (note.textStyle !== undefined) return "text";
  if (note.image !== undefined) return "image";
  switch (note.kind) {
    case "task":
    case "link":
    case "comment":
      return note.kind;
    case "artifact":
      return note.slide === true ||
        isRoomSlidePage(roomArtifactSource(board, note.id)?.artifact?.body ?? "")
        ? "slide"
        : "page";
    default:
      return "note";
  }
}

function labelOf(note: RoomBoardNote): string {
  const line =
    note.text
      .split("\n")
      .map((part) => part.trim())
      .find((part) => part !== "") ?? (note.image === undefined ? (note.url ?? "") : "");
  return line.length > LABEL_MAX ? `${line.slice(0, LABEL_MAX - 1)}…` : line;
}

const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .toSorted(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

/** What a card says and holds, wherever it sits: a restore's Undo takes back only what is unchanged. */
export const cardSign = ({ x: _x, y: _y, ...rest }: RoomBoardNote): string => stableJson(rest);

/** One board's deleted cards, over its storage. Each method is one step of the board's object. */
export class DeletedCards {
  private readonly storage: HistoryStorage;
  private readonly newId: () => string;
  private readonly alive: () => boolean;
  /** Lines each person took off lately, which a delete of their cards sends first. In memory. */
  private readonly recentLines = new Map<
    string,
    { at: number; edges: ReadonlyArray<RoomBoardEdge> }
  >();

  constructor(storage: HistoryStorage, newId: () => string, alive: () => boolean = () => true) {
    this.storage = storage;
    this.newId = newId;
    this.alive = alive;
  }

  private async write(entries: Record<string, unknown>): Promise<void> {
    if (this.alive()) await this.storage.put(entries);
  }

  private async groups(): Promise<Map<string, DeletedGroupEntry>> {
    return this.storage.list<DeletedGroupEntry>({ prefix: GROUP_PREFIX });
  }

  /**
   * Keeps the cards a change by `person` took off the board, with the lines that went with them.
   * The group they joined, or null when the change took off none.
   */
  async record(
    before: RoomBoard,
    after: RoomBoard,
    person: { readonly id: GuestId; readonly name: string },
    nowMs: number,
  ): Promise<string | null> {
    if (before.notes === after.notes && before.edges === after.edges) return null;
    const still = new Set(after.notes.map((note) => note.id));
    const gone = before.notes.filter((note) => !still.has(note.id) && KEPT_KINDS.has(note.kind));
    const edgesNow = new Set((after.edges ?? []).map((edge) => edge.id));
    const linesGone = (before.edges ?? []).filter((edge) => !edgesNow.has(edge.id));
    const recent = this.recentLines.get(person.id);
    const fresh = recent !== undefined && nowMs - recent.at < DELETED_GROUP_WINDOW_MS;
    const earlier = fresh ? recent.edges : [];
    if (gone.length === 0) {
      if (linesGone.length > 0) {
        this.recentLines.set(person.id, { at: nowMs, edges: [...earlier, ...linesGone] });
      }
      return null;
    }
    const refs = new Set(gone.map((note) => roomBoardNoteRef(note.id)));
    const lines = [...earlier, ...linesGone].filter(
      (edge) => refs.has(edge.from) || refs.has(edge.to),
    );
    const records = gone.map((note): DeletedCardRecord => {
      const shown =
        note.viewOf === undefined ? undefined : roomArtifactSource(before, note.id)?.artifact;
      return shown === undefined ? { note } : { note, shown };
    });
    const all = await this.groups();
    const newest = [...all].at(-1);
    const joins =
      newest !== undefined &&
      newest[1].byId === person.id &&
      nowMs - newest[1].last < DELETED_GROUP_WINDOW_MS &&
      nowMs - newest[1].last >= 0
        ? newest
        : undefined;
    const id = joins?.[1].id ?? this.newId();
    const key = joins?.[0] ?? groupKey(nowMs, id);
    const kept = joins?.[1];
    const cards: ReadonlyArray<GroupCard> = [
      // A card deleted again, after an undo put it back, is kept once, as it went last.
      ...(kept?.cards.filter((card) => !refs.has(roomBoardNoteRef(card.id))) ?? []),
      ...records.map((record) => ({
        id: record.note.id,
        kind: deletedKindOf(before, record.note),
        label: labelOf(record.note),
        size: JSON.stringify(record).length,
      })),
    ];
    const lineIds = new Set(lines.map((edge) => edge.id));
    const group: DeletedGroupEntry = {
      id,
      at: kept?.at ?? new Date(nowMs).toISOString(),
      last: nowMs,
      by: kept?.by ?? person.name,
      byId: person.id,
      cards,
      lines: [...(kept?.lines.filter((edge) => !lineIds.has(edge.id)) ?? []), ...lines],
    };
    for (const batch of storageBatches(records)) {
      await this.write(
        Object.fromEntries(batch.map((record) => [cardKey(id, record.note.id), record])),
      );
    }
    await this.write({ [key]: group });
    await this.prune(nowMs);
    return id;
  }

  /** Lets go of groups past `CLOUD_DELETED_CARDS_DAYS`, then the oldest cards past the caps. */
  private async prune(nowMs: number): Promise<void> {
    const all = [...(await this.groups())].toReversed();
    let count = 0;
    let size = 0;
    const writes: Record<string, unknown> = {};
    const drops: Array<string> = [];
    for (const [key, group] of all) {
      const old = nowMs - Date.parse(group.at) > KEPT_MS;
      const keep = old
        ? []
        : group.cards.filter((card) => {
            if (count >= CLOUD_DELETED_CARDS_MAX || size + card.size > DELETED_CARDS_MAX_CHARACTERS)
              return false;
            count++;
            size += card.size;
            return true;
          });
      if (keep.length === group.cards.length) continue;
      const kept = new Set(keep.map((card) => card.id));
      drops.push(
        ...group.cards
          .filter((card) => !kept.has(card.id))
          .map((card) => cardKey(group.id, card.id)),
      );
      if (keep.length === 0) drops.push(key);
      else writes[key] = { ...group, cards: keep };
    }
    if (Object.keys(writes).length > 0) await this.write(writes);
    for (const batch of storageBatches(drops)) await this.storage.delete([...batch]);
  }

  /** The cards kept, newest group first, leaving out those that are on `board` again. */
  async list(board: RoomBoard, nowMs: number): Promise<CloudDeletedCards> {
    const on = new Set(board.notes.map((note) => note.id));
    const groups = [...(await this.groups()).values()]
      .filter((group) => nowMs - Date.parse(group.at) <= KEPT_MS)
      .toReversed()
      .flatMap((group) => {
        const cards = group.cards
          .filter((card) => !on.has(card.id))
          .map(({ id, kind, label }) => ({ id, kind, label }));
        return cards.length === 0
          ? []
          : [{ id: group.id, at: group.at, by: group.by, byId: group.byId, cards }];
      });
    return { groups };
  }

  private async groupEntry(
    groupId: string,
  ): Promise<readonly [string, DeletedGroupEntry] | undefined> {
    return [...(await this.groups())].find(([, group]) => group.id === groupId);
  }

  /** A group's cards as kept, those of `cardIds` only when given; undefined once it is gone. */
  async cardsOf(
    groupId: string,
    cardIds: ReadonlyArray<string> | undefined,
    nowMs: number,
  ): Promise<
    | { readonly group: DeletedGroupEntry; readonly records: ReadonlyArray<DeletedCardRecord> }
    | undefined
  > {
    const found = await this.groupEntry(groupId);
    if (found === undefined || nowMs - Date.parse(found[1].at) > KEPT_MS) return undefined;
    const group = found[1];
    const wanted = cardIds === undefined ? undefined : new Set(cardIds);
    const keys = group.cards
      .filter((card) => wanted === undefined || wanted.has(card.id))
      .map((card) => cardKey(group.id, card.id));
    const records: Array<DeletedCardRecord> = [];
    for (const batch of storageBatches(keys)) {
      const read = await this.storage.get<DeletedCardRecord>([...batch]);
      for (const key of batch) {
        const record = read.get(key);
        if (record !== undefined) records.push(record);
      }
    }
    return { group, records };
  }

  /** This board's images that the cards kept name, so making room for a new one keeps them. */
  async pictures(shareId: string, nowMs: number): Promise<ReadonlySet<string>> {
    const keys = [...(await this.groups()).values()]
      .filter((group) => nowMs - Date.parse(group.at) <= KEPT_MS)
      .flatMap((group) => group.cards.map((card) => cardKey(group.id, card.id)));
    const named = new Set<string>();
    for (const batch of storageBatches(keys)) {
      const read = await this.storage.get<DeletedCardRecord>([...batch]);
      for (const id of picturesIn([...read.values()], shareId)) named.add(id);
    }
    return named;
  }

  /** The ids of every card kept. */
  async ids(): Promise<ReadonlySet<string>> {
    return new Set(
      [...(await this.groups()).values()].flatMap((group) => group.cards.map((card) => card.id)),
    );
  }

  /** Lets go of cards of a group, as they are on the board again. */
  async forget(groupId: string, cardIds: ReadonlyArray<string>): Promise<void> {
    const found = await this.groupEntry(groupId);
    if (found === undefined) return;
    const [key, group] = found;
    const going = new Set(cardIds);
    const cards = group.cards.filter((card) => !going.has(card.id));
    if (cards.length === 0) await this.storage.delete([key]);
    else await this.write({ [key]: { ...group, cards } });
    for (const batch of storageBatches(cardIds.map((id) => cardKey(groupId, id)))) {
      await this.storage.delete([...batch]);
    }
  }

  /**
   * Gives lines that could not come back with their cards, as their other card is still deleted,
   * to the groups keeping that card, so they come back with it.
   */
  async handOver(lines: ReadonlyArray<RoomBoardEdge>, from: string): Promise<void> {
    if (lines.length === 0) return;
    const writes: Record<string, DeletedGroupEntry> = {};
    for (const [key, group] of await this.groups()) {
      if (group.id === from) continue;
      const refs = new Set(group.cards.map((card) => roomBoardNoteRef(card.id)));
      const has = new Set(group.lines.map((edge) => edge.id));
      const joining = lines.filter(
        (edge) => !has.has(edge.id) && (refs.has(edge.from) || refs.has(edge.to)),
      );
      if (joining.length > 0) writes[key] = { ...group, lines: [...group.lines, ...joining] };
    }
    if (Object.keys(writes).length > 0) await this.write(writes);
  }

  /** The newest group keeping `cardId`. */
  async groupWith(cardId: string): Promise<string | null> {
    const found = [...(await this.groups()).values()]
      .toReversed()
      .find((group) => group.cards.some((card) => card.id === cardId));
    return found?.id ?? null;
  }

  /** Remembers a restore for its Undo: who made it, and each card as it put it back. */
  async keepRestore(
    by: GuestId,
    notes: ReadonlyArray<RoomBoardNote>,
    nowMs: number,
  ): Promise<string> {
    const id = this.newId();
    const entry: RestoreEntry = {
      id,
      by,
      cards: notes.map((note) => ({ id: note.id, sign: cardSign(note) })),
    };
    await this.write({ [restoreKey(nowMs, id)]: entry });
    const all = [...(await this.storage.list<RestoreEntry>({ prefix: RESTORE_PREFIX }))];
    const cutoff = stamp(nowMs - RESTORE_UNDO_MS);
    const drops = all
      .filter(
        ([key], index) =>
          index < all.length - RESTORES_KEPT || key.slice(RESTORE_PREFIX.length) < cutoff,
      )
      .map(([key]) => key);
    for (const batch of storageBatches(drops)) await this.storage.delete([...batch]);
    return id;
  }

  async restoreOf(
    id: string,
    nowMs: number,
  ): Promise<{ readonly key: string; readonly entry: RestoreEntry } | undefined> {
    const all = await this.storage.list<RestoreEntry>({ prefix: RESTORE_PREFIX });
    const cutoff = stamp(nowMs - RESTORE_UNDO_MS);
    for (const [key, entry] of all) {
      if (entry.id === id && key.slice(RESTORE_PREFIX.length) >= cutoff) return { key, entry };
    }
    return undefined;
  }

  async forgetRestore(key: string): Promise<void> {
    await this.storage.delete([key]);
  }
}
