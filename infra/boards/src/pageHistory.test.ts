// @effect-diagnostics globalDate:off - Versions are kept with plain ISO times, as the board host keeps them.
import {
  CLOUD_PAGE_HISTORY_ROUTE,
  CLOUD_PAGE_RESTORE_ROUTE,
  CLOUD_PAGE_VERSION_ROUTE,
  CLOUD_PAGE_VERSIONS_MAX,
  GuestId,
  GuestShareId,
  ROOM_ARTIFACT_MAX_LENGTH,
  ThreadId,
  type CloudPageHistory,
  type CloudPageVersionBody,
  type RoomBoard,
  type RoomBoardChange,
  type RoomBoardNote,
} from "@t3tools/contracts";
import { EMPTY_ROOM_BOARD } from "@t3tools/shared/roomBoard";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { checkAccess } from "./access.ts";
import { copiedBoard } from "./copy.ts";
import type { HistoryStorage } from "./deckHistory.ts";
import { postTurn } from "./machines.ts";
import {
  PAGE_HISTORY_MAX_CHARACTERS,
  PageHistory,
  thinnedVersions,
  type PageHistoryIndex,
  type PageVersionEntry,
} from "./pageHistory.ts";
import { pageHistoryNow, pageHistoryRoute, type PageHistoryHost } from "./pageHistoryRoutes.ts";
import {
  boardShown,
  changeBoard,
  createRoom,
  joinRoom,
  viewFor,
  withRole,
  type CloudGuest,
  type CloudRoom,
} from "./room.ts";

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(ms).toISOString();
const ada = GuestId.make("guest-ada");
const grace = GuestId.make("guest-grace");

class MemoryStorage implements HistoryStorage {
  readonly values = new Map<string, unknown>();
  get<T>(key: string): Promise<T | undefined>;
  get<T>(keys: string[]): Promise<Map<string, T>>;
  async get<T>(key: string | string[]): Promise<T | undefined | Map<string, T>> {
    if (typeof key === "string") return structuredClone(this.values.get(key)) as T | undefined;
    return new Map(
      key.flatMap((one) =>
        this.values.has(one) ? [[one, structuredClone(this.values.get(one)) as T] as const] : [],
      ),
    );
  }
  async put(entries: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(entries))
      this.values.set(key, structuredClone(value));
  }
  async delete(keys: string[]): Promise<number> {
    let count = 0;
    for (const key of keys) if (this.values.delete(key)) count++;
    return count;
  }
  async list<T>(options: { prefix: string }): Promise<Map<string, T>> {
    return new Map(
      [...this.values]
        .filter(([key]) => key.startsWith(options.prefix))
        .map(([key, value]) => [key, structuredClone(value) as T]),
    );
  }
  keys(prefix: string) {
    return [...this.values.keys()].filter((key) => key.startsWith(prefix));
  }
}

/** A board with Ada (its maker) and Grace, and an empty page "doc". */
const pageRoom = (): CloudRoom => {
  const made = createRoom({
    shareId: GuestShareId.make("share-one-0000"),
    threadId: ThreadId.make("board-share-one-0000"),
    title: undefined,
    inviteHash: "invite-hash",
    maker: { id: ada, name: "Ada", sessionHash: "ada-session" },
    now: at(T0),
  });
  const joined = Result.getOrThrow(
    joinRoom(made, {
      id: grace,
      name: "Grace",
      sessionHash: "grace-session",
      inviteHash: "invite-hash",
      now: at(T0),
    }),
  );
  return Result.getOrThrow(
    changeBoard(
      joined,
      ada,
      { type: "note.put", noteId: "doc", text: "Welcome screen", x: 0, y: 0, kind: "artifact" },
      at(T0),
    ),
  );
};

/** A board's object as far as pages go: every change is kept, then told to the history. */
function boardOn(start: CloudRoom, storage = new MemoryStorage()) {
  let next = 0;
  let nowMs = T0;
  const history = new PageHistory(storage, () => `v${++next}`);
  const state = { room: start };
  const save = async (room: CloudRoom, author?: GuestId) => {
    const previous = state.room;
    state.room = room;
    await history.changed(
      previous.board,
      room.board,
      pageHistoryNow(room, nowMs),
      room.guests.find((guest) => guest.id === author)?.name,
    );
  };
  const guestOf = (id: GuestId): CloudGuest => {
    const guest = state.room.guests.find((candidate) => candidate.id === id);
    if (guest === undefined) throw new Error("no such person");
    return guest;
  };
  const hostFor = (id: GuestId): PageHistoryHost => ({
    history,
    guest: guestOf(id),
    room: () => state.room,
    allow: () => true,
    saveChange: (_before, room) => save(room, id),
    now: () => nowMs,
    answer: (body) => Response.json(body),
    refuse: (failure) => Response.json(failure, { status: failure.status }),
  });
  return {
    storage,
    history,
    state,
    save,
    hostFor,
    /** Moves the clock, then makes a change as a browser of any age does. */
    change: async (by: GuestId, change: RoomBoardChange, ms: number) => {
      nowMs = ms;
      await save(Result.getOrThrow(changeBoard(state.room, by, change, at(ms))), by);
    },
    tick: (ms: number) => {
      nowMs = ms;
    },
    list: async (by: GuestId = ada): Promise<CloudPageHistory> => {
      const url = new URL(`https://boards${CLOUD_PAGE_HISTORY_ROUTE}?note=doc`);
      return (await pageHistoryRoute(new Request(url), url, hostFor(by))).json();
    },
    read: async (version: string, by: GuestId = ada) => {
      const url = new URL(`https://boards${CLOUD_PAGE_VERSION_ROUTE}?note=doc&version=${version}`);
      return pageHistoryRoute(new Request(url), url, hostFor(by));
    },
    restore: (version: string, by: GuestId = ada) =>
      pageHistoryRoute(
        new Request(`https://boards${CLOUD_PAGE_RESTORE_ROUTE}`, {
          method: "POST",
          body: JSON.stringify({ note: "doc", version }),
        }),
        new URL(`https://boards${CLOUD_PAGE_RESTORE_ROUTE}`),
        hostFor(by),
      ),
  };
}

const write = (body: string): RoomBoardChange => ({ type: "artifact.write", noteId: "doc", body });
const docOf = (room: CloudRoom) => room.board?.notes.find((note) => note.id === "doc")?.artifact;

const entry = (id: string, ms: number): PageVersionEntry => ({
  id,
  at: at(ms),
  size: 1,
  sign: id,
  meta: { turnId: id, updatedAt: at(ms) },
});

describe("a page's history on a cloud board", () => {
  it("adds a version for an edit by hand, an agent's reply and a restore, and keeps previous as before", async () => {
    const board = boardOn(pageRoom());
    await board.change(ada, write("# One"), T0 + MINUTE);
    await board.change(
      grace,
      { type: "note.put", noteId: "box-grace", text: "My box", x: 400, y: 0, kind: "thread" },
      T0 + MINUTE,
    );
    board.tick(T0 + 2 * MINUTE);
    await board.save(
      Result.getOrThrow(
        postTurn(
          board.state.room,
          grace,
          {
            id: "run-1",
            prompt: "Add one line saying it works on a phone",
            reply: "Done.",
            boxId: "box-grace",
            artifact: { noteId: "doc", body: "# Two" },
          },
          at(T0 + 2 * MINUTE),
        ),
      ),
    );
    await board.change(grace, write("# Three"), T0 + 3 * MINUTE);
    // The app's older button: the page swaps with the version it replaced.
    await board.change(grace, { type: "artifact.restore", noteId: "doc" }, T0 + 4 * MINUTE);
    expect(docOf(board.state.room)).toMatchObject({ body: "# Two", previous: { body: "# Three" } });

    const listed = await board.list();
    expect(
      listed.versions.map(
        ({ at: when, guestId, name, byHand, prompt, restoredFrom, restoredBy }) => ({
          when,
          guestId,
          name,
          byHand,
          prompt,
          restoredFrom,
          restoredBy,
        }),
      ),
    ).toEqual([
      {
        when: at(T0 + 4 * MINUTE),
        guestId: grace,
        name: "Grace",
        byHand: undefined,
        prompt: "Add one line saying it works on a phone",
        restoredFrom: at(T0 + 2 * MINUTE),
        restoredBy: "Grace",
      },
      {
        when: at(T0 + 3 * MINUTE),
        guestId: grace,
        name: "Grace",
        byHand: true,
        prompt: undefined,
        restoredFrom: undefined,
        restoredBy: undefined,
      },
      {
        when: at(T0 + 2 * MINUTE),
        guestId: grace,
        name: "Grace",
        byHand: undefined,
        prompt: "Add one line saying it works on a phone",
        restoredFrom: undefined,
        restoredBy: undefined,
      },
      {
        when: at(T0 + MINUTE),
        guestId: ada,
        name: "Ada",
        byHand: true,
        prompt: undefined,
        restoredFrom: undefined,
        restoredBy: undefined,
      },
    ]);
    // No page text in the list, and none of it in the board the browsers get.
    expect(JSON.stringify(listed)).not.toContain("# ");
    const first = listed.versions.at(-1)!;
    const body: CloudPageVersionBody = await (await board.read(first.id)).json();
    expect(body).toEqual({ id: first.id, body: "# One" });

    // Restoring the oldest adds it as the newest; every version after it stays.
    board.tick(T0 + 5 * MINUTE);
    const after: CloudPageHistory = await (await board.restore(first.id)).json();
    expect(after.versions.map((version) => version.id)).toEqual([
      expect.any(String),
      ...listed.versions.map((version) => version.id),
    ]);
    expect(after.versions[0]).toMatchObject({
      at: at(T0 + 5 * MINUTE),
      restoredFrom: first.at,
      restoredBy: "Ada",
      guestId: ada,
      byHand: true,
    });
    expect(docOf(board.state.room)).toMatchObject({ body: "# One", previous: { body: "# Two" } });
    // The older button still goes back one step from there.
    await board.change(ada, { type: "artifact.restore", noteId: "doc" }, T0 + 6 * MINUTE);
    expect(docOf(board.state.room)).toMatchObject({ body: "# Two", previous: { body: "# One" } });
    expect((await board.list()).versions).toHaveLength(6);
    // Restoring the page as it is now changes nothing.
    const newest = (await board.list()).versions[0]!;
    const same: CloudPageHistory = await (await board.restore(newest.id)).json();
    expect(same.versions).toHaveLength(6);
  });

  it("keeps an agent's turn that writes a page twice as one version", async () => {
    const board = boardOn(pageRoom());
    await board.change(ada, write("# One"), T0 + MINUTE);
    const agent = (body: string, ms: number): CloudRoom => {
      const room = board.state.room;
      const was = room.board ?? EMPTY_ROOM_BOARD;
      return {
        ...room,
        board: {
          ...was,
          notes: was.notes.map((note) => {
            if (note.id !== "doc" || note.artifact === undefined) return note;
            const { previous, ...shown } = note.artifact;
            const kept = shown.turnId === "run-1" ? previous : shown;
            return {
              ...note,
              artifact: {
                body,
                turnId: "run-1",
                boxId: "box-ada",
                guestId: ada,
                updatedAt: at(ms),
                ...(kept === undefined ? {} : { previous: kept }),
              },
            };
          }),
        },
      };
    };
    board.tick(T0 + 2 * MINUTE);
    await board.save(agent("# Draft", T0 + 2 * MINUTE));
    board.tick(T0 + 3 * MINUTE);
    await board.save(agent("# Final", T0 + 3 * MINUTE));
    const listed = await board.list();
    expect(listed.versions.map((version) => version.at)).toEqual([
      at(T0 + 3 * MINUTE),
      at(T0 + MINUTE),
    ]);
    const body: CloudPageVersionBody = await (await board.read(listed.versions[0]!.id)).json();
    expect(body.body).toBe("# Final");
  });

  it("lets someone who can only look read the versions, and never restore one", async () => {
    const board = boardOn(pageRoom());
    await board.change(ada, write("# One"), T0 + MINUTE);
    await board.change(ada, write("# Two"), T0 + 2 * MINUTE);
    board.state.room = Result.getOrThrow(withRole(board.state.room, true, grace, "view", at(T0)));
    expect(checkAccess("view", CLOUD_PAGE_HISTORY_ROUTE)).toBeNull();
    expect(checkAccess("view", CLOUD_PAGE_VERSION_ROUTE)).toBeNull();
    expect(checkAccess("view", CLOUD_PAGE_RESTORE_ROUTE)?.reason).toBe("view_only");
    for (const route of [
      CLOUD_PAGE_HISTORY_ROUTE,
      CLOUD_PAGE_VERSION_ROUTE,
      CLOUD_PAGE_RESTORE_ROUTE,
    ]) {
      expect(checkAccess("link", route)?.reason).toBe("view_only");
    }
    const listed = await board.list(grace);
    expect(listed.versions).toHaveLength(2);
    const oldest = listed.versions[1]!;
    expect((await board.read(oldest.id, grace)).status).toBe(200);
    // Even reached past the access check, the route refuses.
    const refused = await board.restore(oldest.id, grace);
    expect(refused.status).toBe(403);
    expect(docOf(board.state.room)?.body).toBe("# Two");
    expect((await board.list(grace)).versions).toHaveLength(2);
  });

  it("thins past the cap: all of the last day, one an hour for a week, then one a day", () => {
    const now = T0 + 30 * DAY;
    const few = Array.from({ length: CLOUD_PAGE_VERSIONS_MAX }, (_, index) =>
      entry(`f${index}`, T0 + index),
    );
    expect(thinnedVersions(few, now)).toBe(few);
    const versions = [
      // Three on one day long ago, two in one hour four days ago, then a busy last day.
      entry("old-1", now - 20 * DAY),
      entry("old-2", now - 20 * DAY + MINUTE),
      entry("old-3", now - 20 * DAY + 2 * MINUTE),
      entry("hour-1", now - 4 * DAY),
      entry("hour-2", now - 4 * DAY + MINUTE),
      entry("next-hour", now - 4 * DAY + HOUR),
      ...Array.from({ length: 46 }, (_, index) => entry(`today-${index}`, now - HOUR + index)),
    ];
    expect(thinnedVersions(versions, now).map((version) => version.id)).toEqual([
      "old-3",
      "hour-2",
      "next-hour",
      ...Array.from({ length: 46 }, (_, index) => `today-${index}`),
    ]);
    // A day with more than the cap keeps its newest.
    const busy = Array.from({ length: 60 }, (_, index) => entry(`b${index}`, now - HOUR + index));
    const kept = thinnedVersions(busy, now);
    expect(kept).toHaveLength(CLOUD_PAGE_VERSIONS_MAX);
    expect(kept[0]?.id).toBe("b10");
    expect(kept.at(-1)?.id).toBe("b59");
  });

  it("never keeps more than the cap for a page, and lets go of the pages thinned out", async () => {
    const board = boardOn(pageRoom());
    for (let index = 0; index < CLOUD_PAGE_VERSIONS_MAX + 5; index++) {
      await board.change(ada, write(`# Version ${index}`), T0 + (index + 1) * MINUTE);
    }
    expect((await board.list()).versions).toHaveLength(CLOUD_PAGE_VERSIONS_MAX);
    expect(board.storage.keys("pages:body:")).toHaveLength(CLOUD_PAGE_VERSIONS_MAX);
    expect(board.history.count("doc")).toBe(CLOUD_PAGE_VERSIONS_MAX);
  });

  it("keeps its own budget for the whole board, and each page's newest version whatever it costs", async () => {
    const pages = 14;
    const text = (page: number, version: number) =>
      `${page}.${version} `.padEnd(ROOM_ARTIFACT_MAX_LENGTH, "x");
    const note = (page: number, version: number): RoomBoardNote => ({
      id: `page-${page}`,
      text: "",
      x: 0,
      y: 0,
      kind: "artifact",
      artifact: {
        body: text(page, version),
        turnId: `edit:${page}.${version}`,
        updatedAt: at(T0 + version * MINUTE + page),
        byHand: true,
        guestId: ada,
      },
    });
    const boardAt = (version: number, upTo: number): RoomBoard => ({
      positions: {},
      notes: Array.from({ length: pages }, (_, page) =>
        note(page, page <= upTo ? version : version - 1),
      ),
    });
    const storage = new MemoryStorage();
    let next = 0;
    const history = new PageHistory(storage, () => `v${++next}`);
    const room = pageRoom();
    const now = (version: number) => pageHistoryNow(room, T0 + version * MINUTE);
    let before = boardAt(0, pages);
    for (let version = 1; version < CLOUD_PAGE_VERSIONS_MAX; version++) {
      for (let page = 0; page < pages; page++) {
        const after = boardAt(version, page);
        await history.changed(before, after, now(version));
        before = after;
      }
    }
    const indexes = [
      ...(await storage.list<PageHistoryIndex>({ prefix: "pages:index:" })).values(),
    ];
    const kept = indexes.flatMap((index) => index.versions);
    expect(pages * CLOUD_PAGE_VERSIONS_MAX * ROOM_ARTIFACT_MAX_LENGTH).toBeGreaterThan(
      PAGE_HISTORY_MAX_CHARACTERS,
    );
    expect(kept.reduce((size, version) => size + version.size, 0)).toBeLessThanOrEqual(
      PAGE_HISTORY_MAX_CHARACTERS,
    );
    expect(storage.keys("pages:body:")).toHaveLength(kept.length);
    expect(indexes).toHaveLength(pages);
    for (const index of indexes) {
      expect(index.versions.at(-1)?.meta.turnId).toMatch(/\.49$/);
    }
  });

  it("gives a copy of a board no history", async () => {
    const board = boardOn(pageRoom());
    await board.change(ada, write("# One"), T0 + MINUTE);
    await board.change(ada, write("# Two"), T0 + 2 * MINUTE);
    const copy = boardOn({
      ...pageRoom(),
      board: copiedBoard(board.state.room, grace, at(T0 + 3 * MINUTE)),
    });
    expect(copy.storage.values.size).toBe(0);
    expect(docOf(copy.state.room)?.previous).toBeUndefined();
    const listed = await copy.list();
    expect(listed.versions).toHaveLength(1);
    expect(
      boardShown(copy.state.room.board ?? EMPTY_ROOM_BOARD, copy.history).notes.find(
        (note) => note.id === "doc",
      )?.artifact?.versions,
    ).toBe(1);
  });

  it("keeps a deleted page's versions while it is in Recently deleted, and no longer", async () => {
    const board = boardOn(pageRoom());
    await board.change(ada, write("# One"), T0 + MINUTE);
    await board.change(ada, write("# Two"), T0 + 2 * MINUTE);
    await board.change(ada, { type: "note.remove", noteId: "doc" }, T0 + 3 * MINUTE);
    expect(board.history.strays(board.state.room.board)).toBe(true);
    await board.history.tidy(board.state.room.board, new Set(["doc"]));
    expect(board.storage.keys("pages:")).toHaveLength(3);
    await board.history.tidy(board.state.room.board, new Set());
    expect(board.storage.keys("pages:")).toHaveLength(0);
    expect(board.history.count("doc")).toBeUndefined();
  });

  it("loses nothing for a browser that never asks for the history", async () => {
    // Before the history: the board alone, as an older board host kept it.
    const plain = Result.getOrThrow(
      changeBoard(
        Result.getOrThrow(changeBoard(pageRoom(), ada, write("# One"), at(T0 + MINUTE))),
        ada,
        write("# Two"),
        at(T0 + 2 * MINUTE),
      ),
    );
    const older = viewFor(plain, plain.guests[0]!);
    const board = boardOn(plain);
    // What every browser is sent: as before, and for a newer one how many versions there are.
    const shown = viewFor(board.state.room, board.state.room.guests[0]!, false, board.history);
    const page = shown.board?.notes.find((note) => note.id === "doc")?.artifact;
    expect(page).toEqual({
      ...older.board?.notes.find((note) => note.id === "doc")?.artifact,
      versions: 2,
    });
    expect(page?.previous).toMatchObject({ body: "", turnId: `edit:${at(T0 + MINUTE)}` });
    // The older button: one step back, then forward again, with nothing asked of the history.
    await board.change(ada, { type: "artifact.restore", noteId: "doc" }, T0 + 3 * MINUTE);
    expect(docOf(board.state.room)).toMatchObject({ body: "# One", previous: { body: "# Two" } });
    await board.change(ada, { type: "artifact.restore", noteId: "doc" }, T0 + 4 * MINUTE);
    expect(docOf(board.state.room)).toMatchObject({ body: "# Two", previous: { body: "# One" } });
    // Meanwhile the history took what the board had from before it, and every step since.
    const listed = await board.list();
    expect(listed.versions.map((version) => version.restoredFrom ?? null)).toEqual([
      at(T0 + 2 * MINUTE),
      at(T0 + MINUTE),
      null,
      null,
    ]);
    expect(
      viewFor(
        board.state.room,
        board.state.room.guests[0]!,
        false,
        board.history,
      ).board?.notes.find((note) => note.id === "doc")?.artifact?.versions,
    ).toBe(4);
  });
});
