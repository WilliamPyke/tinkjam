// @effect-diagnostics globalDate:off - The board host is plain Cloudflare code, outside the Effect runtime.
import {
  CLOUD_DECK_NAMED_VERSIONS_MAX,
  ROOM_LOOSE_DECK,
  type CloudDeckHistory,
  type CloudDeckVersion,
  type CloudDeckVersionSlides,
  type RoomBoard,
  type RoomBoardNote,
} from "@t3tools/contracts";
import {
  boardDeckOf,
  boardDecks,
  boardSectionDeck,
  boardSlideBody,
  type BoardDeck,
} from "@t3tools/shared/roomSlides";
import * as Result from "effect/Result";

import { roomFailure, storageBatches, type RoomFailure } from "./room.ts";

/**
 * Versions of a deck, kept by the board host in the board's own storage beside the board. Never in
 * the board: that is sent to every open page on every change. A version is one deck's slides in
 * order, each slide's page kept once by its hash however many versions show it.
 */

/** A deck's changes wait this long before they are kept as a version, unless everyone leaves first. */
export const DECK_HISTORY_STEP_MS = 10 * 60_000;
/** The newest automatic versions a deck keeps. */
export const DECK_RECENT_VERSIONS = 20;
/** Older automatic versions thin out to the last of each day, for this many days. */
export const DECK_DAILY_VERSIONS_DAYS = 30;
/** The pages one board's history may hold, all decks together; the oldest go first past it. */
export const BOARD_HISTORY_MAX_CHARACTERS = 20_000_000;
export const BOARD_HISTORY_MAX_PAGES = 10_000;
const DAY_MS = 86_400_000;

const NAMED_FULL = `This deck has ${CLOUD_DECK_NAMED_VERSIONS_MAX} named versions. Delete one you no longer need, then try again.`;
const ONLY_NAMED = "Only a named version can be deleted. Others thin out on their own.";
const NO_VERSION = "This version is no longer kept.";

export interface DeckSlide {
  readonly id: string;
  readonly body: string;
}

interface KeptSlide {
  readonly id: string;
  readonly hash: string;
}

export interface DeckVersionEntry {
  readonly id: string;
  readonly at: string;
  readonly name?: string;
  readonly by: ReadonlyArray<string>;
  readonly slides: number;
  readonly restoredFrom?: string;
  /** The version's slides and pages, hashed, to tell when the deck has not changed. */
  readonly sign: string;
}

export interface DeckHistoryIndex {
  /** Oldest first. */
  readonly versions: ReadonlyArray<DeckVersionEntry>;
  /** Changes not kept yet: since when, and the names of who made them. */
  readonly pending?: { readonly since: string; readonly by: ReadonlyArray<string> };
}

/** Each kept page by its hash: its length, and how many versions show it. */
export type PageIndex = Readonly<Record<string, { readonly size: number; readonly refs: number }>>;

/** What the history needs of the board's storage; a Durable Object's storage is one. */
export interface HistoryStorage {
  get<T>(key: string): Promise<T | undefined>;
  get<T>(keys: string[]): Promise<Map<string, T>>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
}

const DECK_PREFIX = "history:deck:";
const PAGES_KEY = "history:pages";
const deckKey = (deckId: string) => `${DECK_PREFIX}${deckId}`;
const versionKey = (deckId: string, versionId: string) => `history:version:${deckId}:${versionId}`;
const pageKey = (hash: string) => `history:page:${hash}`;
const EMPTY: DeckHistoryIndex = { versions: [] };
const iso = (ms: number) => new Date(ms).toISOString();

export const deckIdOf = (deck: Pick<BoardDeck, "sectionId">): string =>
  deck.sectionId ?? ROOM_LOOSE_DECK;

/** The deck `deckId` names on the board; undefined for a section that is gone. */
export function deckOf(board: RoomBoard, deckId: string): BoardDeck | undefined {
  if (deckId !== ROOM_LOOSE_DECK) return boardSectionDeck(board, deckId);
  return (
    boardDecks(board).find((deck) => deck.sectionId === undefined) ?? {
      sectionId: undefined,
      title: "Slides",
      slides: [],
    }
  );
}

/** A deck's slides in order with their pages, as a version keeps them. */
export function deckSlides(board: RoomBoard, deckId: string): ReadonlyArray<DeckSlide> | undefined {
  const deck = deckOf(board, deckId);
  return deck?.slides.map((note) => ({ id: note.id, body: boardSlideBody(board, note) ?? "" }));
}

const slideLike = (board: RoomBoard, note: RoomBoardNote) =>
  note.section === true ||
  (note.kind === "artifact" && (note.slide === true || boardSlideBody(board, note) !== undefined));

/**
 * The decks a change may have changed: those of the slides and sections it added, changed or
 * removed, before and after. Cards other than slides and sections never count.
 */
export function decksTouched(before: RoomBoard, after: RoomBoard): ReadonlyArray<string> {
  if (before === after || before.notes === after.notes) return [];
  const was = new Map(before.notes.map((note) => [note.id, note]));
  const now = new Set(after.notes.map((note) => note.id));
  const touched = new Set<string>();
  let sections = false;
  const mark = (board: RoomBoard, note: RoomBoardNote) => {
    if (note.section === true) {
      touched.add(note.id);
      sections = true;
    } else touched.add(deckIdOf(boardDeckOf(board, note.id)));
  };
  for (const note of after.notes) {
    const old = was.get(note.id);
    if (old === note) continue;
    if (slideLike(after, note)) mark(after, note);
    if (old !== undefined && slideLike(before, old)) mark(before, old);
  }
  for (const old of before.notes) {
    if (!now.has(old.id) && slideLike(before, old)) mark(before, old);
  }
  // A section moved or sized can take slides from among the loose ones, or give them back.
  if (sections) touched.add(ROOM_LOOSE_DECK);
  return [...touched];
}

export async function hashText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * The versions a deck keeps: every named one, its newest automatic ones, and the last automatic
 * one of each day for a month. Oldest first, as given.
 */
export function keptVersions(
  versions: ReadonlyArray<DeckVersionEntry>,
  nowMs: number,
): ReadonlyArray<DeckVersionEntry> {
  const automatic = versions.filter((version) => version.name === undefined);
  const kept = new Set(automatic.slice(-DECK_RECENT_VERSIONS).map((version) => version.id));
  const lastOfDay = new Map<string, string>();
  for (const version of automatic) {
    if (nowMs - Date.parse(version.at) > DECK_DAILY_VERSIONS_DAYS * DAY_MS) continue;
    lastOfDay.set(version.at.slice(0, 10), version.id);
  }
  for (const id of lastOfDay.values()) kept.add(id);
  return versions.filter((version) => version.name !== undefined || kept.has(version.id));
}

/** The pages once a version showing `pages` is kept: each counted once more, new ones added. */
export function pagesWith(
  pages: PageIndex,
  shown: ReadonlyArray<{ readonly hash: string; readonly size: number }>,
): PageIndex {
  const next = { ...pages };
  const seen = new Set<string>();
  for (const { hash, size } of shown) {
    if (seen.has(hash)) continue;
    seen.add(hash);
    next[hash] = { size, refs: (next[hash]?.refs ?? 0) + 1 };
  }
  return next;
}

/** The pages once a version showing `hashes` goes, and those no version shows any more. */
export function pagesWithout(
  pages: PageIndex,
  hashes: ReadonlyArray<string>,
): { readonly pages: PageIndex; readonly gone: ReadonlyArray<string> } {
  const next = { ...pages };
  const gone: Array<string> = [];
  for (const hash of new Set(hashes)) {
    const page = next[hash];
    if (page === undefined) continue;
    if (page.refs > 1) next[hash] = { ...page, refs: page.refs - 1 };
    else {
      delete next[hash];
      gone.push(hash);
    }
  }
  return { pages: next, gone };
}

export function historyFull(pages: PageIndex): boolean {
  let size = 0;
  let count = 0;
  for (const page of Object.values(pages)) {
    size += page.size;
    count += 1;
  }
  return size > BOARD_HISTORY_MAX_CHARACTERS || count > BOARD_HISTORY_MAX_PAGES;
}

/**
 * The version to let go next while the board's history is past its cap: the oldest automatic one
 * of any deck, else the oldest named one; never `keep`, the one just made.
 */
export function nextToDrop(
  decks: ReadonlyMap<string, DeckHistoryIndex>,
  keep: string,
): { readonly deckId: string; readonly version: DeckVersionEntry } | undefined {
  let best: { deckId: string; version: DeckVersionEntry } | undefined;
  const rank = (version: DeckVersionEntry) => (version.name === undefined ? 0 : 1);
  for (const [deckId, index] of decks) {
    for (const version of index.versions) {
      if (version.id === keep) continue;
      if (
        best === undefined ||
        rank(version) < rank(best.version) ||
        (rank(version) === rank(best.version) && version.at < best.version.at)
      ) {
        best = { deckId, version };
      }
    }
  }
  return best;
}

const publicVersion = ({ sign: _sign, ...version }: DeckVersionEntry): CloudDeckVersion => version;

interface KeepOptions {
  readonly by: ReadonlyArray<string>;
  readonly name?: string;
  readonly restoredFrom?: string;
}

/** One board's deck history, over its storage. Each method is one step of the board's object. */
export class DeckHistory {
  private readonly storage: HistoryStorage;
  private readonly newId: () => string;
  /** False once the board is deleted: nothing of it may be kept again. */
  private readonly alive: () => boolean;

  constructor(storage: HistoryStorage, newId: () => string, alive: () => boolean = () => true) {
    this.storage = storage;
    this.newId = newId;
    this.alive = alive;
  }

  private async write(entries: Record<string, unknown>): Promise<void> {
    if (this.alive()) await this.storage.put(entries);
  }

  private async index(deckId: string): Promise<DeckHistoryIndex> {
    return (await this.storage.get<DeckHistoryIndex>(deckKey(deckId))) ?? EMPTY;
  }

  /**
   * Notes a change `by` made from `before` to `after`. A deck with no version yet keeps how it was
   * first; one whose changes have waited a step is kept as it is now.
   */
  async changed(before: RoomBoard, after: RoomBoard, by: string, nowMs: number): Promise<void> {
    for (const deckId of decksTouched(before, after)) {
      let index = await this.index(deckId);
      if (index.versions.length === 0 && index.pending === undefined) {
        const was = deckSlides(before, deckId) ?? [];
        if (was.length > 0) await this.keep(deckId, was, { by: [] }, nowMs);
        index = await this.index(deckId);
      }
      const pending = index.pending ?? { since: iso(nowMs), by: [] };
      const next = pending.by.includes(by) ? pending : { ...pending, by: [...pending.by, by] };
      if (next !== index.pending)
        await this.write({ [deckKey(deckId)]: { ...index, pending: next } });
      if (nowMs - Date.parse(next.since) >= DECK_HISTORY_STEP_MS) {
        await this.keepDeck(after, deckId, nowMs);
      }
    }
  }

  /** The names of everyone the history says changed a deck, kept or waiting. */
  async names(): Promise<ReadonlySet<string>> {
    const decks = await this.storage.list<DeckHistoryIndex>({ prefix: DECK_PREFIX });
    return new Set(
      [...decks.values()].flatMap((index) => [
        ...index.versions.flatMap((version) => version.by),
        ...(index.pending?.by ?? []),
      ]),
    );
  }

  /** Keeps every deck with changes waiting (`due`: only those that waited a step). */
  async settle(board: RoomBoard, nowMs: number, due = false): Promise<void> {
    const decks = await this.storage.list<DeckHistoryIndex>({ prefix: DECK_PREFIX });
    for (const [key, index] of decks) {
      if (index.pending === undefined) continue;
      if (due && nowMs - Date.parse(index.pending.since) < DECK_HISTORY_STEP_MS) continue;
      await this.keepDeck(board, key.slice(DECK_PREFIX.length), nowMs);
    }
  }

  /** When the first waiting change falls due, epoch ms; null when nothing waits. */
  async nextDue(): Promise<number | null> {
    const decks = await this.storage.list<DeckHistoryIndex>({ prefix: DECK_PREFIX });
    let first: number | null = null;
    for (const index of decks.values()) {
      if (index.pending === undefined) continue;
      const at = Date.parse(index.pending.since) + DECK_HISTORY_STEP_MS;
      if (first === null || at < first) first = at;
    }
    return first;
  }

  /** Keeps the deck as it is now when it changed since its newest version. */
  async keepDeck(board: RoomBoard, deckId: string, nowMs: number): Promise<void> {
    const index = await this.index(deckId);
    const slides = deckSlides(board, deckId) ?? [];
    if (slides.length > 0) {
      await this.keep(deckId, slides, { by: index.pending?.by ?? [] }, nowMs);
      return;
    }
    // An empty deck, or a section that is gone: nothing to keep.
    if (index.pending !== undefined) {
      const { pending: _pending, ...rest } = index;
      await this.write({ [deckKey(deckId)]: rest });
    }
  }

  /**
   * Keeps `slides` as the deck's newest version, unless they are its newest version already, and
   * lets go of what the deck and the board no longer keep. The version kept, or the one it equals.
   */
  async keep(
    deckId: string,
    slides: ReadonlyArray<DeckSlide>,
    options: KeepOptions,
    nowMs: number,
  ): Promise<DeckVersionEntry> {
    const hashes = await Promise.all(slides.map((slide) => hashText(slide.body)));
    const kept: ReadonlyArray<KeptSlide> = slides.map((slide, at) => ({
      id: slide.id,
      hash: hashes[at]!,
    }));
    const sign = await hashText(kept.map((slide) => `${slide.id}:${slide.hash}`).join("\n"));
    const index = await this.index(deckId);
    const { pending: _pending, ...settled } = index;
    const last = settled.versions.at(-1);
    if (
      last?.sign === sign &&
      options.restoredFrom === undefined &&
      (options.name === undefined || last.name === undefined)
    ) {
      if (options.name === undefined) {
        if (index.pending !== undefined) await this.write({ [deckKey(deckId)]: settled });
        return last;
      }
      // Naming the deck as its newest version already is: that version gets the name.
      const named = { ...last, name: options.name };
      await this.write({
        [deckKey(deckId)]: { ...settled, versions: [...settled.versions.slice(0, -1), named] },
      });
      return named;
    }
    const entry: DeckVersionEntry = {
      id: this.newId(),
      at: iso(nowMs),
      ...(options.name === undefined ? {} : { name: options.name }),
      by: options.by,
      slides: slides.length,
      ...(options.restoredFrom === undefined ? {} : { restoredFrom: options.restoredFrom }),
      sign,
    };
    let pages = (await this.storage.get<PageIndex>(PAGES_KEY)) ?? {};
    const fresh = new Map<string, string>();
    slides.forEach((slide, at) => {
      const hash = hashes[at]!;
      if (pages[hash] === undefined) fresh.set(pageKey(hash), slide.body);
    });
    pages = pagesWith(
      pages,
      slides.map((slide, at) => ({ hash: hashes[at]!, size: slide.body.length })),
    );
    for (const batch of storageBatches([...fresh])) {
      await this.write(Object.fromEntries(batch));
    }
    const versions = [...settled.versions, entry];
    const keptVersionsNow = keptVersions(versions, nowMs);
    await this.write({
      [versionKey(deckId, entry.id)]: kept,
      [deckKey(deckId)]: { ...settled, versions: keptVersionsNow },
    });
    const dropped = versions.filter((version) => !keptVersionsNow.includes(version));
    pages = await this.drop(deckId, dropped, pages);
    while (historyFull(pages)) {
      const decks = new Map<string, DeckHistoryIndex>();
      for (const [key, each] of await this.storage.list<DeckHistoryIndex>({
        prefix: DECK_PREFIX,
      })) {
        decks.set(key.slice(DECK_PREFIX.length), each);
      }
      const next = nextToDrop(decks, entry.id);
      if (next === undefined) break;
      const from = decks.get(next.deckId) ?? EMPTY;
      await this.write({
        [deckKey(next.deckId)]: {
          ...from,
          versions: from.versions.filter((version) => version.id !== next.version.id),
        },
      });
      pages = await this.drop(next.deckId, [next.version], pages);
    }
    await this.write({ [PAGES_KEY]: pages });
    return entry;
  }

  /** Deletes versions already taken off their deck's list, and pages nothing shows any more. */
  private async drop(
    deckId: string,
    versions: ReadonlyArray<DeckVersionEntry>,
    pages: PageIndex,
  ): Promise<PageIndex> {
    if (versions.length === 0) return pages;
    const keys = versions.map((version) => versionKey(deckId, version.id));
    let next = pages;
    const gone: Array<string> = [];
    for (const batch of storageBatches(keys)) {
      const read = await this.storage.get<ReadonlyArray<KeptSlide>>([...batch]);
      for (const slides of read.values()) {
        const without = pagesWithout(
          next,
          slides.map((slide) => slide.hash),
        );
        next = without.pages;
        gone.push(...without.gone);
      }
    }
    for (const batch of storageBatches([...keys, ...gone.map(pageKey)])) {
      await this.storage.delete([...batch]);
    }
    return next;
  }

  /** The deck's versions, newest first. */
  async list(deckId: string): Promise<CloudDeckHistory> {
    const index = await this.index(deckId);
    return { versions: index.versions.toReversed().map(publicVersion) };
  }

  async entry(deckId: string, versionId: string): Promise<DeckVersionEntry | undefined> {
    return (await this.index(deckId)).versions.find((version) => version.id === versionId);
  }

  /** One version's slides with their pages; null when it is no longer kept. */
  async version(deckId: string, versionId: string): Promise<CloudDeckVersionSlides | null> {
    const entry = await this.entry(deckId, versionId);
    if (entry === undefined) return null;
    const kept = await this.storage.get<ReadonlyArray<KeptSlide>>(versionKey(deckId, versionId));
    if (kept === undefined) return null;
    const bodies = new Map<string, string>();
    const hashes = [...new Set(kept.map((slide) => pageKey(slide.hash)))];
    for (const batch of storageBatches(hashes)) {
      for (const [key, body] of await this.storage.get<string>([...batch])) bodies.set(key, body);
    }
    const slides = kept.map((slide) => ({ id: slide.id, body: bodies.get(pageKey(slide.hash)) }));
    if (slides.some((slide) => slide.body === undefined)) return null;
    return {
      id: entry.id,
      at: entry.at,
      slides: slides.map((slide) => ({ id: slide.id, body: slide.body ?? "" })),
    };
  }

  /** Keeps the deck as it is now under `name`, with the changes waiting kept as theirs. */
  async save(
    board: RoomBoard,
    deckId: string,
    name: string,
    nowMs: number,
  ): Promise<Result.Result<DeckVersionEntry, RoomFailure>> {
    const index = await this.index(deckId);
    const slides = deckSlides(board, deckId) ?? [];
    if (slides.length === 0) {
      return Result.fail(roomFailure("bad_request", "This deck has no slides."));
    }
    const named = index.versions.filter((version) => version.name !== undefined).length;
    if (named >= CLOUD_DECK_NAMED_VERSIONS_MAX)
      return Result.fail(roomFailure("limit", NAMED_FULL));
    return Result.succeed(
      await this.keep(deckId, slides, { by: index.pending?.by ?? [], name }, nowMs),
    );
  }

  /** Deletes a named version. */
  async forget(deckId: string, versionId: string): Promise<Result.Result<void, RoomFailure>> {
    const index = await this.index(deckId);
    const version = index.versions.find((each) => each.id === versionId);
    if (version === undefined) return Result.fail(roomFailure("bad_request", NO_VERSION));
    if (version.name === undefined) return Result.fail(roomFailure("rejected", ONLY_NAMED));
    await this.write({
      [deckKey(deckId)]: {
        ...index,
        versions: index.versions.filter((each) => each.id !== versionId),
      },
    });
    const pages = await this.drop(
      deckId,
      [version],
      (await this.storage.get<PageIndex>(PAGES_KEY)) ?? {},
    );
    await this.write({ [PAGES_KEY]: pages });
    return Result.succeed(undefined);
  }
}
