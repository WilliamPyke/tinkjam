// @effect-diagnostics globalDate:off - The board host is plain Cloudflare code, outside the Effect runtime.
import {
  CLOUD_PAGE_VERSIONS_MAX,
  type CloudPageHistory,
  type CloudPageVersion,
  type CloudPageVersionBody,
  type RoomArtifactContent,
  type RoomBoard,
} from "@t3tools/contracts";
import { roomArtifactSource } from "@t3tools/shared/roomBoard";

import { hashText, type HistoryStorage } from "./deckHistory.ts";
import { isBoardPage, storageBatches, type PageVersionCounts } from "./room.ts";

/**
 * Versions of a page, kept by the board host in the board's own storage beside the board. Never in
 * the board: that is sent to every open page on every change. Each version is a row of its own,
 * and a page's list of them holds no page text. A slide has no history here: its deck keeps it.
 */

/**
 * The characters one board's page history may hold, all pages together, apart from what the board
 * itself and its decks' history may hold. Past it the oldest versions go, never a page's newest.
 */
export const PAGE_HISTORY_MAX_CHARACTERS = 10_000_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

const INDEX_PREFIX = "pages:index:";
const indexKey = (noteId: string) => `${INDEX_PREFIX}${noteId}`;
const bodyKey = (noteId: string, versionId: string) => `pages:body:${noteId}:${versionId}`;
const iso = (ms: number) => new Date(ms).toISOString();

/** What a version says of itself besides its page, as the board's artifact carries it. */
export type PageVersionMeta = Omit<RoomArtifactContent, "body" | "previous" | "versions">;

export interface PageVersionEntry {
  readonly id: string;
  readonly at: string;
  readonly size: number;
  /** The page and the change that wrote it, hashed, to tell when the page has not changed. */
  readonly sign: string;
  readonly meta: PageVersionMeta;
  readonly name?: string;
  readonly restoredFrom?: string;
  readonly restoredBy?: string;
}

export interface PageHistoryIndex {
  /** Oldest first. */
  readonly versions: ReadonlyArray<PageVersionEntry>;
}

const EMPTY: PageHistoryIndex = { versions: [] };

const metaOf = (content: RoomArtifactContent): PageVersionMeta => {
  const { body: _body, previous: _previous, versions: _versions, ...meta } = content;
  return meta;
};

const signOf = (content: Pick<RoomArtifactContent, "body" | "turnId" | "updatedAt">) =>
  hashText(`${content.turnId}\n${content.updatedAt}\n${content.body}`);

const sameContent = (
  one: Pick<RoomArtifactContent, "body" | "turnId" | "updatedAt">,
  other: Pick<RoomArtifactContent, "body" | "turnId" | "updatedAt">,
) => one.body === other.body && one.turnId === other.turnId && one.updatedAt === other.updatedAt;

/** An agent's turn that writes a page more than once is one version, as it is one `previous`. */
const sameTurn = (last: PageVersionEntry, next: RoomArtifactContent) =>
  last.restoredFrom === undefined &&
  last.meta.byHand !== true &&
  next.byHand !== true &&
  last.meta.turnId === next.turnId &&
  last.meta.boxId === next.boxId &&
  last.meta.guestId === next.guestId;

/** The pages whose content a change wrote, by their cards' ids. */
export function pagesTouched(
  before: RoomBoard | undefined,
  after: RoomBoard | undefined,
): ReadonlyArray<string> {
  if (after === undefined || before === after || before?.notes === after.notes) return [];
  const was = new Map((before?.notes ?? []).map((note) => [note.id, note.artifact]));
  return after.notes.flatMap((note) => {
    if (!isBoardPage(note)) return [];
    const old = was.get(note.id);
    return old === note.artifact || (old !== undefined && sameContent(old, note.artifact))
      ? []
      : [note.id];
  });
}

/**
 * The versions a page keeps once it has more than `CLOUD_PAGE_VERSIONS_MAX`: every one of the last
 * 24 hours, the last of each hour for a week, the last of each day before that, and always the
 * newest. Still too many: the oldest go. Oldest first, as given.
 */
export function thinnedVersions(
  versions: ReadonlyArray<PageVersionEntry>,
  nowMs: number,
): ReadonlyArray<PageVersionEntry> {
  if (versions.length <= CLOUD_PAGE_VERSIONS_MAX) return versions;
  const last = new Map<string, string>();
  for (const version of versions) {
    const age = nowMs - Date.parse(version.at);
    if (age <= DAY_MS) last.set(version.id, version.id);
    else last.set(version.at.slice(0, age <= WEEK_MS ? 13 : 10), version.id);
  }
  const kept = new Set(last.values());
  const newest = versions.at(-1);
  if (newest !== undefined) kept.add(newest.id);
  return versions.filter((version) => kept.has(version.id)).slice(-CLOUD_PAGE_VERSIONS_MAX);
}

const publicVersion = (entry: PageVersionEntry): CloudPageVersion => ({
  id: entry.id,
  at: entry.at,
  ...(entry.meta.guestId === undefined ? {} : { guestId: entry.meta.guestId }),
  ...(entry.name === undefined ? {} : { name: entry.name }),
  ...(entry.meta.askedBy === undefined ? {} : { askedBy: entry.meta.askedBy }),
  ...(entry.meta.byHand === true ? { byHand: true as const } : {}),
  ...(entry.meta.prompt === undefined ? {} : { prompt: entry.meta.prompt }),
  ...(entry.meta.model === undefined ? {} : { model: entry.meta.model }),
  ...(entry.restoredFrom === undefined ? {} : { restoredFrom: entry.restoredFrom }),
  ...(entry.restoredBy === undefined ? {} : { restoredBy: entry.restoredBy }),
});

export interface PageHistoryNow {
  readonly nowMs: number;
  /** A person's name on the board now. */
  readonly nameOf: (guestId: string | undefined) => string | undefined;
}

interface Restored {
  /** When the version put back became the page; absent: found among the page's versions. */
  readonly from?: string;
  readonly by?: string;
}

/** One board's page history, over its storage. Each method is one step of the board's object. */
export class PageHistory implements PageVersionCounts {
  private readonly storage: HistoryStorage;
  private readonly newId: () => string;
  /** False once the board is deleted: nothing of it may be kept again. */
  private readonly alive: () => boolean;
  private readonly counts = new Map<string, number>();
  rev = 0;
  /** A restore from the history on its way to the board, so its version says what it is. */
  private restoring: (Restored & { readonly noteId: string }) | null = null;

  constructor(storage: HistoryStorage, newId: () => string, alive: () => boolean = () => true) {
    this.storage = storage;
    this.newId = newId;
    this.alive = alive;
  }

  readonly count = (noteId: string): number | undefined => this.counts.get(noteId);

  /** Reads how many versions each page keeps, once as the board's object wakes. */
  async load(): Promise<void> {
    for (const [key, index] of await this.indexes()) this.counts.set(key, index.versions.length);
    this.rev++;
  }

  private async indexes(): Promise<Map<string, PageHistoryIndex>> {
    const read = await this.storage.list<PageHistoryIndex>({ prefix: INDEX_PREFIX });
    return new Map([...read].map(([key, index]) => [key.slice(INDEX_PREFIX.length), index]));
  }

  private async index(noteId: string): Promise<PageHistoryIndex> {
    return (await this.storage.get<PageHistoryIndex>(indexKey(noteId))) ?? EMPTY;
  }

  /** Keeps a page's list and new pages as one write, then lets go of the pages `gone`. */
  private async write(
    noteId: string,
    versions: ReadonlyArray<PageVersionEntry>,
    bodies: Record<string, string>,
    gone: ReadonlyArray<PageVersionEntry>,
  ): Promise<void> {
    if (!this.alive()) return;
    await this.storage.put({ ...bodies, [indexKey(noteId)]: { versions } });
    for (const batch of storageBatches(gone.map((version) => bodyKey(noteId, version.id)))) {
      await this.storage.delete([...batch]);
    }
    if (this.counts.get(noteId) !== versions.length) {
      this.counts.set(noteId, versions.length);
      this.rev++;
    }
  }

  /**
   * Makes `content` the page's newest version unless it is already. A page the history has not
   * seen starts from `first`: the version it replaced, then itself.
   */
  private async take(
    noteId: string,
    content: RoomArtifactContent,
    now: PageHistoryNow,
    first: RoomArtifactContent = content,
    restored?: Restored,
  ): Promise<void> {
    const index = await this.index(noteId);
    const versions = [...index.versions];
    const bodies: Record<string, string> = {};
    const add = async (
      page: Pick<RoomArtifactContent, "body" | "turnId" | "updatedAt">,
      meta: PageVersionMeta,
      at: string,
      extra: Restored = {},
    ) => {
      const id = this.newId();
      const name = now.nameOf(meta.guestId);
      versions.push({
        id,
        at,
        size: page.body.length,
        sign: await signOf(page),
        meta,
        ...(name === undefined ? {} : { name }),
        ...(extra.from === undefined ? {} : { restoredFrom: extra.from }),
        ...(extra.by === undefined ? {} : { restoredBy: extra.by }),
      });
      bodies[bodyKey(noteId, id)] = page.body;
    };
    if (versions.length === 0) {
      const earlier = first.previous;
      if (earlier !== undefined && earlier.body !== "") {
        await add(earlier, metaOf(earlier), earlier.updatedAt);
      }
      await add(first, metaOf(first), first.updatedAt);
    }
    const sign = await signOf(content);
    const last = versions.at(-1);
    if (last !== undefined && last.sign !== sign) {
      if (restored === undefined && sameTurn(last, content)) {
        versions[versions.length - 1] = {
          ...last,
          at: iso(now.nowMs),
          size: content.body.length,
          sign,
          meta: metaOf(content),
        };
        bodies[bodyKey(noteId, last.id)] = content.body;
      } else if (restored === undefined) {
        await add(content, metaOf(content), iso(now.nowMs));
      } else {
        const from = restored.from ?? versions.findLast((version) => version.sign === sign)?.at;
        await add(content, metaOf(content), iso(now.nowMs), {
          from: from ?? content.updatedAt,
          ...(restored.by === undefined ? {} : { by: restored.by }),
        });
      }
    }
    if (Object.keys(bodies).length === 0) return;
    const kept = thinnedVersions(versions, now.nowMs);
    const gone = versions.filter((version) => !kept.includes(version));
    for (const version of gone) delete bodies[bodyKey(noteId, version.id)];
    await this.write(noteId, kept, bodies, gone);
  }

  /**
   * Keeps what a change wrote into pages, from `before` to `after`: each page written gets a new
   * version, by `by` when it is one of them swapping a page with the version it replaced.
   */
  async changed(
    before: RoomBoard | undefined,
    after: RoomBoard | undefined,
    now: PageHistoryNow,
    by?: string,
  ): Promise<void> {
    const touched = pagesTouched(before, after);
    if (touched.length === 0 || !this.alive()) return;
    for (const noteId of touched) {
      const content = after?.notes.find((note) => note.id === noteId)?.artifact;
      if (content === undefined) continue;
      const old = before?.notes.find((note) => note.id === noteId);
      const was = isBoardPage(old) ? old.artifact : undefined;
      const restoring = this.restoring?.noteId === noteId ? this.restoring : null;
      const swapped = was?.previous !== undefined && sameContent(was.previous, content);
      await this.take(
        noteId,
        content,
        now,
        was,
        restoring !== null ? restoring : swapped ? (by === undefined ? {} : { by }) : undefined,
      );
    }
    await this.fit();
  }

  /** While a restore from the history is kept as a board change, its version says so. */
  async whileRestoring<A>(
    noteId: string,
    restored: { readonly from: string; readonly by: string },
    run: () => Promise<A>,
  ): Promise<A> {
    this.restoring = { noteId, ...restored };
    try {
      return await run();
    } finally {
      this.restoring = null;
    }
  }

  /** Lets go of the oldest versions while the board's history is past its budget. */
  private async fit(): Promise<void> {
    const all = await this.indexes();
    let size = 0;
    for (const index of all.values()) for (const version of index.versions) size += version.size;
    const changed = new Map<string, Array<PageVersionEntry>>();
    while (size > PAGE_HISTORY_MAX_CHARACTERS) {
      let oldest: { noteId: string; version: PageVersionEntry } | undefined;
      for (const [noteId, index] of all) {
        // Never a page's newest: that is the page as it is now.
        for (const version of index.versions.slice(0, -1)) {
          if (oldest === undefined || version.at < oldest.version.at) oldest = { noteId, version };
        }
      }
      if (oldest === undefined) break;
      const { noteId, version } = oldest;
      const left = (all.get(noteId)?.versions ?? []).filter((each) => each.id !== version.id);
      all.set(noteId, { versions: left });
      changed.set(noteId, [...(changed.get(noteId) ?? []), version]);
      size -= version.size;
    }
    for (const [noteId, gone] of changed) {
      await this.write(noteId, all.get(noteId)?.versions ?? [], {}, gone);
    }
  }

  /** Whether the history keeps a page that is not on the board. */
  strays(board: RoomBoard | undefined): boolean {
    const here = new Set(board?.notes.map((note) => note.id));
    return [...this.counts.keys()].some((noteId) => !here.has(noteId));
  }

  /**
   * Lets go of the history of every page that is gone for good: neither on the board nor among the
   * cards deleted lately (`deleted`).
   */
  async tidy(board: RoomBoard | undefined, deleted: ReadonlySet<string>): Promise<void> {
    const here = new Set(board?.notes.map((note) => note.id));
    for (const [noteId, index] of await this.indexes()) {
      if (here.has(noteId) || deleted.has(noteId)) continue;
      const keys = [indexKey(noteId), ...index.versions.map((each) => bodyKey(noteId, each.id))];
      for (const batch of storageBatches(keys)) await this.storage.delete([...batch]);
      if (this.counts.delete(noteId)) this.rev++;
    }
  }

  /** The page a card shows, and its history's versions oldest first, kept up to the page now. */
  private async kept(board: RoomBoard, noteId: string, now: PageHistoryNow) {
    const source = roomArtifactSource(board, noteId);
    if (!isBoardPage(source)) return null;
    await this.take(source.id, source.artifact, now);
    return { source, versions: (await this.index(source.id)).versions };
  }

  /** A page's versions, newest first; null for a card that is no page. */
  async list(
    board: RoomBoard,
    noteId: string,
    now: PageHistoryNow,
  ): Promise<CloudPageHistory | null> {
    const kept = await this.kept(board, noteId, now);
    return kept === null ? null : { versions: kept.versions.toReversed().map(publicVersion) };
  }

  /** One version as the history keeps it, with its page; null when it is no longer kept. */
  async version(
    board: RoomBoard,
    noteId: string,
    versionId: string,
    now: PageHistoryNow,
  ): Promise<{
    readonly entry: PageVersionEntry;
    readonly body: string;
    readonly newest: boolean;
  } | null> {
    const kept = await this.kept(board, noteId, now);
    const entry = kept?.versions.find((version) => version.id === versionId);
    if (kept === null || entry === undefined) return null;
    const body = await this.storage.get<string>(bodyKey(kept.source.id, versionId));
    if (body === undefined) return null;
    return { entry, body, newest: kept.versions.at(-1)?.id === versionId };
  }
}

export const pageVersionBody = (version: {
  readonly entry: PageVersionEntry;
  readonly body: string;
}): CloudPageVersionBody => ({ id: version.entry.id, body: version.body });
