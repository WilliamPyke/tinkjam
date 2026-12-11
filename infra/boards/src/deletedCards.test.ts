// @effect-diagnostics globalDate:off - Deleted cards are kept with plain ISO times, as the board host keeps them.
import {
  CLOUD_BOARD_PICTURES_ROUTE,
  CLOUD_DELETED_CARDS_DAYS,
  CLOUD_DELETED_CARDS_MAX,
  CLOUD_DELETED_CARDS_ROUTE,
  CLOUD_DELETED_RESTORE_ROUTE,
  CLOUD_DELETED_UNDO_ROUTE,
  GUEST_BOARD_ROUTE,
  GuestId,
  GuestShareId,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  ThreadId,
  type CloudDeletedCards,
  type CloudDeletedRestoreResult,
  type CloudDeletedUndoResult,
  type RoomBoard,
  type RoomBoardChange,
  type RoomBoardNote,
} from "@t3tools/contracts";
import { EMPTY_ROOM_BOARD } from "@t3tools/shared/roomBoard";
import * as Result from "effect/Result";
import { describe, expect, it, vi } from "vite-plus/test";

import { checkAccess } from "./access.ts";
import type { HistoryStorage } from "./deckHistory.ts";
import { DELETED_GROUP_WINDOW_MS, DeletedCards } from "./deletedCards.ts";
import { deletedCardsRoute } from "./deletedCardsRoutes.ts";
import { BOARD_PICTURES_MAX_COUNT } from "./pictures.ts";
import { changeBoard, createRoom, joinRoom, type CloudGuest, type CloudRoom } from "./room.ts";
import { hashSecret, makeSecret } from "./secrets.ts";
import { BoardRoom } from "./worker.ts";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    readonly ctx: unknown;
    readonly env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

const NOW = "2026-12-01T10:00:00.000Z";
const T0 = Date.parse(NOW);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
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
        .toSorted(([left], [right]) => (left < right ? -1 : 1))
        .map(([key, value]) => [key, structuredClone(value) as T]),
    );
  }
  keys(prefix: string) {
    return [...this.values.keys()].filter((key) => key.startsWith(prefix));
  }
}

const note = (noteId: string, x: number, extra: Partial<RoomBoardNote> = {}): RoomBoardChange =>
  ({ type: "note.put", noteId, text: `Card ${noteId}`, x, y: 40, ...extra }) as RoomBoardChange;
const line = (edgeId: string, from: string, to: string): RoomBoardChange => ({
  type: "edge.put",
  edgeId,
  from: `note:${from}`,
  to: `note:${to}`,
});

const boardOf = (room: CloudRoom): RoomBoard => room.board ?? EMPTY_ROOM_BOARD;

const guestOf = (id: GuestId): CloudGuest => ({
  id,
  name: id === ada ? "Ada" : "Grace",
  joinedAt: NOW,
  sessionHash: `${id}-session`,
});

/**
 * A board with Ada (its maker) and Grace, kept as the board's object keeps it: each change saved,
 * and the cards it took off kept beside the board. `at` is the clock.
 */
function boardOn() {
  const storage = new MemoryStorage();
  let next = 0;
  const deleted = new DeletedCards(storage, () => `id${++next}`);
  const made = createRoom({
    shareId: GuestShareId.make("share-deleted-00"),
    threadId: ThreadId.make("board-share-deleted-00"),
    title: undefined,
    inviteHash: "invite-hash",
    maker: { id: ada, name: "Ada", sessionHash: "ada-session" },
    now: NOW,
  });
  const state = {
    at: T0,
    room: Result.getOrThrow(
      joinRoom(made, {
        id: grace,
        name: "Grace",
        sessionHash: "grace-session",
        inviteHash: "invite-hash",
        now: NOW,
      }),
    ),
  };
  const save = async (before: CloudRoom, after: CloudRoom, by: GuestId) => {
    state.room = after;
    await deleted.record(boardOf(before), boardOf(after), guestOf(by), state.at);
  };
  /** Changes by `by`, each saved as the board's object saves a page's change. */
  const change = async (by: GuestId, ...changes: ReadonlyArray<RoomBoardChange>) => {
    for (const one of changes) {
      const before = state.room;
      await save(
        before,
        Result.getOrThrow(changeBoard(before, by, one, new Date(state.at).toISOString())),
        by,
      );
    }
  };
  const ask = async <A>(by: GuestId, route: string, body?: unknown) => {
    const response = await deletedCardsRoute(
      new Request(`https://boards${route}`, {
        method: body === undefined ? "GET" : "POST",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      new URL(`https://boards${route}`),
      {
        deleted,
        guest: guestOf(by),
        room: () => state.room,
        allow: () => true,
        saveChange: (before, after) => save(before, after, by),
        now: () => state.at,
        answer: (answer) => Response.json(answer),
        refuse: (failure) => Response.json(failure, { status: failure.status }),
      },
    );
    return { status: response.status, body: (await response.json()) as A };
  };
  const list = async (by: GuestId = ada) =>
    (await ask<CloudDeletedCards>(by, CLOUD_DELETED_CARDS_ROUTE)).body.groups;
  const card = (id: string) => boardOf(state.room).notes.find((one) => one.id === id);
  const lines = () => (boardOf(state.room).edges ?? []).map((edge) => edge.id).toSorted();
  return { storage, deleted, state, change, ask, list, card, lines };
}

describe("cards deleted from a cloud board", () => {
  it("keeps each deleted card whole beside the board, with who deleted it and when", async () => {
    const { storage, state, change, list } = boardOn();
    await change(ada, note("a", 100), note("b", 400, { kind: "task" } as Partial<RoomBoardNote>));
    await change(grace, { type: "note.react", noteId: "a", emoji: "👍" });
    state.at += 1000;
    await change(ada, { type: "note.remove", noteId: "a" }, { type: "note.remove", noteId: "b" });

    expect(boardOf(state.room).notes).toEqual([]);
    // Not in the board, which every open page is sent whole.
    expect(JSON.stringify(boardOf(state.room))).not.toContain("Card a");
    expect(await list()).toEqual([
      {
        id: "id1",
        at: new Date(T0 + 1000).toISOString(),
        by: "Ada",
        byId: ada,
        cards: [
          { id: "a", kind: "note", label: "Card a" },
          { id: "b", kind: "task", label: "Card b" },
        ],
      },
    ]);
    const kept = storage.values.get("deleted:card:id1:a") as { note: RoomBoardNote };
    expect(kept.note).toMatchObject({ id: "a", text: "Card a", x: 100, guestId: ada });
    expect(kept.note.reactions).toEqual([{ emoji: "👍", guestId: grace }]);
  });

  it("groups one person's deletes close together, and starts another after a pause or for someone else", async () => {
    const { state, change, list } = boardOn();
    await change(ada, note("a", 0), note("b", 300), note("c", 600));
    await change(grace, note("g", 900));
    await change(ada, { type: "note.remove", noteId: "a" });
    state.at += DELETED_GROUP_WINDOW_MS / 2;
    await change(ada, { type: "note.remove", noteId: "b" });
    await change(grace, { type: "note.remove", noteId: "g" });
    state.at += DELETED_GROUP_WINDOW_MS * 2;
    await change(ada, { type: "note.remove", noteId: "c" });
    const groups = await list();
    expect(groups.map((group) => [group.by, group.cards.map((one) => one.id)])).toEqual([
      ["Ada", ["c"]],
      ["Grace", ["g"]],
      ["Ada", ["a", "b"]],
    ]);
  });

  it("restores a group where it was, with its reactions and the lines whose ends are both back", async () => {
    const { state, change, ask, list, card, lines } = boardOn();
    await change(ada, note("a", 100), note("b", 400), note("c", 700));
    await change(ada, line("ab", "a", "b"), line("ac", "a", "c"), line("bc", "b", "c"));
    await change(grace, { type: "note.react", noteId: "a", emoji: "🎉" });
    // As a page deletes: the lines undo can draw again first, then the cards.
    await change(
      ada,
      { type: "edge.remove", edgeId: "ab" },
      { type: "edge.remove", edgeId: "ac" },
      { type: "edge.remove", edgeId: "bc" },
      { type: "note.remove", noteId: "a" },
      { type: "note.remove", noteId: "b" },
    );
    state.at += 2 * DELETED_GROUP_WINDOW_MS;
    await change(ada, { type: "note.remove", noteId: "c" });
    expect(lines()).toEqual([]);
    const [newer, older] = await list();

    const restored = await ask<CloudDeletedRestoreResult>(grace, CLOUD_DELETED_RESTORE_ROUTE, {
      group: older?.id,
    });
    expect(restored.body).toMatchObject({ cards: ["a", "b"], full: 0, lines: 1 });
    expect(card("a")).toMatchObject({ x: 100, y: 40, text: "Card a", guestId: ada });
    // Still Ada's cards, with Grace's reaction from the board's own record.
    expect(card("a")?.reactions).toEqual([{ emoji: "🎉", guestId: grace }]);
    expect(card("b")?.guestId).toBe(ada);
    // The line to c waits: c is still deleted.
    expect(lines()).toEqual(["ab"]);
    expect((await list()).map((group) => group.id)).toEqual([newer?.id]);

    // The lines to c went with a and b, and come back with c.
    await ask(grace, CLOUD_DELETED_RESTORE_ROUTE, { group: newer?.id });
    expect(lines()).toEqual(["ab", "ac", "bc"]);
    expect(await list()).toEqual([]);
  });

  it("restores one card of a group, leaving the rest listed, and passes over one already back", async () => {
    const { change, ask, list, card } = boardOn();
    await change(ada, note("a", 0), note("b", 300), note("c", 600));
    await change(
      ada,
      { type: "note.remove", noteId: "a" },
      { type: "note.remove", noteId: "b" },
      { type: "note.remove", noteId: "c" },
    );
    const [group] = await list();
    const one = await ask<CloudDeletedRestoreResult>(ada, CLOUD_DELETED_RESTORE_ROUTE, {
      group: group?.id,
      cards: ["b"],
    });
    expect(one.body.cards).toEqual(["b"]);
    // An undo in Ada's page brings c back meanwhile.
    await change(ada, note("c", 600));
    expect((await list())[0]?.cards.map((each) => each.id)).toEqual(["a"]);
    const rest = await ask<CloudDeletedRestoreResult>(ada, CLOUD_DELETED_RESTORE_ROUTE, {
      group: group?.id,
    });
    expect(rest.body.cards).toEqual(["a"]);
    expect(card("c")?.x).toBe(600);
    expect(await list()).toEqual([]);
  });

  it("restores as many as the board has room for, and says how many did not fit", async () => {
    const { state, change, ask, list } = boardOn();
    await change(ada, note("a", 0), note("b", 300), note("c", 600));
    await change(
      ada,
      { type: "note.remove", noteId: "a" },
      { type: "note.remove", noteId: "b" },
      { type: "note.remove", noteId: "c" },
    );
    const fill = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `fill-${index}`,
        text: "Fill",
        x: index * 10,
        y: 900,
        guestId: grace,
      }));
    state.room = {
      ...state.room,
      board: { ...boardOf(state.room), notes: fill(ROOM_CLOUD_BOARD_MAX_NOTES - 1) },
    };
    const [group] = await list();
    const some = await ask<CloudDeletedRestoreResult>(ada, CLOUD_DELETED_RESTORE_ROUTE, {
      group: group?.id,
    });
    expect(some.body).toMatchObject({ cards: ["a"], full: 2 });
    expect((await list())[0]?.cards.map((each) => each.id)).toEqual(["b", "c"]);
    const none = await ask<{ message: string }>(ada, CLOUD_DELETED_RESTORE_ROUTE, {
      group: group?.id,
    });
    expect(none.status).toBe(409);
    expect((await list())[0]?.cards).toHaveLength(2);
  });

  it(`lets go of cards after ${CLOUD_DELETED_CARDS_DAYS} days, and the oldest past the cap`, async () => {
    const { storage, deleted, state, change, list } = boardOn();
    await change(ada, note("old", 0));
    await change(ada, { type: "note.remove", noteId: "old" });
    state.at += CLOUD_DELETED_CARDS_DAYS * DAY + MINUTE;
    expect(await list()).toEqual([]);

    // More cards than the cap, deleted in three goes.
    const many = (round: number, count: number): RoomBoard => ({
      ...EMPTY_ROOM_BOARD,
      notes: Array.from({ length: count }, (_, index) => ({
        id: `r${round}-${index}`,
        text: "Card",
        x: 0,
        y: 0,
        guestId: ada,
      })),
    });
    for (const round of [0, 1, 2]) {
      state.at += 2 * DELETED_GROUP_WINDOW_MS;
      await deleted.record(many(round, 200), EMPTY_ROOM_BOARD, guestOf(ada), state.at);
    }
    const groups = await list();
    expect(groups.flatMap((group) => group.cards)).toHaveLength(CLOUD_DELETED_CARDS_MAX);
    expect(groups.map((group) => group.cards.length)).toEqual([200, 200, 100]);
    expect(storage.keys("deleted:card:")).toHaveLength(CLOUD_DELETED_CARDS_MAX);
    // The card past 30 days went from storage too, at the next delete.
    expect(storage.keys("deleted:card:id1:")).toEqual([]);
  });

  it("is only for people who can change the board", () => {
    for (const route of [
      CLOUD_DELETED_CARDS_ROUTE,
      CLOUD_DELETED_RESTORE_ROUTE,
      CLOUD_DELETED_UNDO_ROUTE,
    ]) {
      expect(checkAccess("edit", route)).toBeNull();
      expect(checkAccess("view", route)?.reason).toBe("view_only");
      expect(checkAccess("link", route)?.reason).toBe("view_only");
    }
  });

  it("brings back reactions only from its own record, whatever a page sends", async () => {
    const { change, ask, list, card } = boardOn();
    await change(ada, note("a", 0));
    await change(grace, { type: "note.react", noteId: "a", emoji: "👍" });
    await change(ada, { type: "note.remove", noteId: "a" });
    const [group] = await list();
    await ask(grace, CLOUD_DELETED_RESTORE_ROUTE, {
      group: group?.id,
      cards: ["a"],
      reactions: [{ emoji: "❤️", guestId: grace }],
      note: { id: "a", text: "Forged", x: 0, y: 0, reactions: [{ emoji: "❤️" }] },
    });
    expect(card("a")?.text).toBe("Card a");
    expect(card("a")?.reactions).toEqual([{ emoji: "👍", guestId: grace }]);
  });

  it("lets whoever restored undo it, leaving cards changed since, and restore them again", async () => {
    const { state, change, ask, list, card } = boardOn();
    await change(ada, note("a", 0), note("b", 300), line("ab", "a", "b"));
    await change(
      ada,
      { type: "edge.remove", edgeId: "ab" },
      { type: "note.remove", noteId: "a" },
      { type: "note.remove", noteId: "b" },
    );
    const [group] = await list();
    state.at += 2 * DELETED_GROUP_WINDOW_MS;
    const restored = await ask<CloudDeletedRestoreResult>(grace, CLOUD_DELETED_RESTORE_ROUTE, {
      group: group?.id,
    });
    const restore = restored.body.restore;

    // Only Grace undoes her restore.
    const notHers = await ask(ada, CLOUD_DELETED_UNDO_ROUTE, { restore });
    expect(notHers.status).toBe(409);

    // Moving a card is no change to it; Ada's new words are.
    await change(ada, { type: "notes.move", moves: [{ noteId: "a", x: 90, y: 90 }] });
    await change(ada, note("b", 300, { text: "Card b, edited" }));
    const undone = await ask<CloudDeletedUndoResult>(grace, CLOUD_DELETED_UNDO_ROUTE, { restore });
    expect(undone.body).toMatchObject({ cards: ["a"], kept: 1 });
    expect(card("a")).toBeUndefined();
    expect(card("b")?.text).toBe("Card b, edited");
    const [again] = await list();
    expect(again).toMatchObject({ id: undone.body.group, by: "Grace" });

    // Redo restores the same cards from where Undo kept them.
    const redone = await ask<CloudDeletedRestoreResult>(grace, CLOUD_DELETED_RESTORE_ROUTE, {
      group: undone.body.group,
      cards: undone.body.cards,
    });
    expect(redone.body.cards).toEqual(["a"]);
    expect(card("a")?.guestId).toBe(ada);
    // A restore is undone once.
    expect((await ask(grace, CLOUD_DELETED_UNDO_ROUTE, { restore })).status).toBe(409);
  });

  it("keeps no agent box, and nothing of a board change that deleted no card", async () => {
    const { storage, change, list } = boardOn();
    await change(ada, note("a", 0), note("b", 300), line("ab", "a", "b"));
    await change(ada, { type: "edge.remove", edgeId: "ab" }, note("a", 50));
    expect(await list()).toEqual([]);
    expect(storage.keys("deleted:")).toEqual([]);
  });
});

describe("Recently deleted on the board's object", () => {
  it("keeps what a page deletes, and restores it for someone who can edit, not a viewer", async () => {
    const share = "share-deleted-01";
    const adaToken = makeSecret(share);
    const linToken = makeSecret(share);
    const made = createRoom({
      shareId: GuestShareId.make(share),
      threadId: ThreadId.make(`board-${share}`),
      title: undefined,
      inviteHash: "invite-hash",
      maker: { id: ada, name: "Ada", sessionHash: await hashSecret(adaToken) },
      now: NOW,
    });
    const joined = Result.getOrThrow(
      joinRoom(made, {
        id: GuestId.make("guest-lin"),
        name: "Lin",
        sessionHash: await hashSecret(linToken),
        inviteHash: "invite-hash",
        now: NOW,
      }),
    );
    const room: CloudRoom = {
      ...joined,
      guests: joined.guests.map((guest) =>
        guest.id === "guest-lin" ? { ...guest, role: "viewer" as const } : guest,
      ),
    };
    const storage = new MemoryStorage();
    await storage.put({ room });
    let ready: Promise<unknown> = Promise.resolve();
    const board = new BoardRoom(
      {
        storage: Object.assign(storage, {
          getAlarm: async () => null,
          setAlarm: async () => undefined,
        }),
        blockConcurrencyWhile: (load: () => Promise<unknown>) => (ready = load()),
      } as never,
      {} as never,
    );
    await ready;
    const send = (token: string, path: string, body?: unknown) =>
      board.fetch(
        new Request(`https://boards${path}?share=${share}`, {
          method: body === undefined ? "GET" : "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    expect((await send(adaToken, GUEST_BOARD_ROUTE, note("a", 120))).status).toBe(204);
    await send(adaToken, GUEST_BOARD_ROUTE, { type: "note.remove", noteId: "a" });

    expect((await send(linToken, CLOUD_DELETED_CARDS_ROUTE)).status).toBe(403);
    const listed = (await (
      await send(adaToken, CLOUD_DELETED_CARDS_ROUTE)
    ).json()) as CloudDeletedCards;
    expect(listed.groups[0]?.cards).toEqual([{ id: "a", kind: "note", label: "Card a" }]);
    const group = listed.groups[0]?.id;
    expect((await send(linToken, CLOUD_DELETED_RESTORE_ROUTE, { group })).status).toBe(403);
    const restored = await send(adaToken, CLOUD_DELETED_RESTORE_ROUTE, { group });
    expect(((await restored.json()) as CloudDeletedRestoreResult).cards).toEqual(["a"]);
    // Back on the board, so no longer listed, nor kept beside it.
    const after = (await (
      await send(adaToken, CLOUD_DELETED_CARDS_ROUTE)
    ).json()) as CloudDeletedCards;
    expect(after.groups).toEqual([]);
    expect(storage.keys("deleted:card:")).toEqual([]);
  });

  it("keeps the images of cards it keeps when an upload makes room", async () => {
    const share = "share-deleted-02";
    const adaToken = makeSecret(share);
    const room = createRoom({
      shareId: GuestShareId.make(share),
      threadId: ThreadId.make(`board-${share}`),
      title: undefined,
      inviteHash: "invite-hash",
      maker: { id: ada, name: "Ada", sessionHash: await hashSecret(adaToken) },
      now: NOW,
    });
    const pictureId = (index: number) => String(index).padStart(22, "p");
    const address = (index: number) =>
      `https://boards${CLOUD_BOARD_PICTURES_ROUTE}/${share}/${pictureId(index)}`;
    // As many images as a board holds; the first two are on cards, the rest on nothing.
    const index = Object.fromEntries(
      Array.from({ length: BOARD_PICTURES_MAX_COUNT }, (_, at) => [
        pictureId(at),
        { type: "image/png", size: 16, chunks: 0, at: NOW },
      ]),
    );
    const storage = new MemoryStorage();
    await storage.put({ room, pictures: index });
    let ready: Promise<unknown> = Promise.resolve();
    const board = new BoardRoom(
      {
        storage: Object.assign(storage, {
          getAlarm: async () => null,
          setAlarm: async () => undefined,
        }),
        blockConcurrencyWhile: (load: () => Promise<unknown>) => (ready = load()),
      } as never,
      {} as never,
    );
    await ready;
    const send = (path: string, body: BodyInit) =>
      board.fetch(
        new Request(`https://boards${path}?share=${share}`, {
          method: "POST",
          headers: { authorization: `Bearer ${adaToken}`, "content-type": "application/json" },
          body,
        }),
      );
    for (const [id, at] of [
      ["a", 0],
      ["b", 1],
    ] as const) {
      const added = await send(
        GUEST_BOARD_ROUTE,
        JSON.stringify(note(id, 120 * at, { text: `See ${address(at)}` })),
      );
      expect(added.status).toBe(204);
    }
    await send(GUEST_BOARD_ROUTE, JSON.stringify({ type: "note.remove", noteId: "a" }));

    const png = new Uint8Array(16);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect((await send(CLOUD_BOARD_PICTURES_ROUTE, png)).status).toBe(200);
    const kept = (storage.values.get("pictures") ?? {}) as Record<string, unknown>;
    // The card in Recently deleted can come back with its image; only unnamed ones made room.
    expect(kept[pictureId(0)]).toBeDefined();
    expect(kept[pictureId(1)]).toBeDefined();
    expect(kept[pictureId(2)]).toBeUndefined();
    expect(Object.keys(kept)).toHaveLength(3);
  });
});
