// @effect-diagnostics globalDate:off - The board host keeps plain ISO times, outside the Effect runtime.
import {
  CLOUD_BOARD_OUTLINE_ROUTE,
  CLOUD_BOARD_ROUTE,
  CLOUD_BOARD_TRASH_DAYS,
  type CloudBoardAccountBoard,
  GUEST_ROOM_BOARD_ROUTE,
  GUEST_ROOM_UPDATES_ROUTE,
  GuestId,
  GuestShareId,
  ThreadId,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import { describe, expect, it, vi } from "vite-plus/test";

import { STREAM_ROUTE } from "./access.ts";
import { accountListOf } from "./account.ts";
import { createRoom, joinRoom, type CloudRoom } from "./room.ts";
import { hashSecret, makeSecret } from "./secrets.ts";
import { BoardAccount, BoardRoom } from "./worker.ts";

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

const SHARE = "share-trash-000";
const NOW = Date.parse("2026-12-01T10:00:00.000Z");
const DAY_MS = 24 * 60 * 60_000;

/** A Durable Object's storage, alarm included, kept in memory. */
function memoryStorage(entries: Record<string, unknown> = {}) {
  const kept = new Map<string, unknown>(Object.entries(entries));
  let alarm: number | null = null;
  const storage = {
    kept,
    alarm: () => alarm,
    get: async (key: string | ReadonlyArray<string>) =>
      typeof key === "string"
        ? kept.get(key)
        : new Map(key.flatMap((one) => (kept.has(one) ? [[one, kept.get(one)] as const] : []))),
    put: async (key: string | Record<string, unknown>, value?: unknown) => {
      if (typeof key === "string") kept.set(key, value);
      else for (const [one, item] of Object.entries(key)) kept.set(one, item);
    },
    delete: async (key: string | ReadonlyArray<string>) => {
      for (const one of typeof key === "string" ? [key] : key) kept.delete(one);
    },
    deleteAll: async () => kept.clear(),
    list: async ({ prefix }: { readonly prefix: string }) =>
      new Map([...kept].filter(([key]) => key.startsWith(prefix)).toSorted()),
    getAlarm: async () => alarm,
    setAlarm: async (at: number) => {
      alarm = at;
    },
    deleteAlarm: async () => {
      alarm = null;
    },
  };
  return storage;
}

type MemoryStorage = ReturnType<typeof memoryStorage>;

/** Each account's list as a real account object keeps it, over memory storage. */
function accounts() {
  const objects = new Map<string, BoardAccount>();
  const of = (account: string) => {
    let object = objects.get(account);
    if (object === undefined) {
      object = new BoardAccount({ storage: memoryStorage() } as never, {} as never);
      objects.set(account, object);
    }
    return object;
  };
  return { of, namespace: { idFromName: (name: string) => name, get: of } };
}

async function boardFixture() {
  const makerToken = makeSecret(SHARE);
  const guestToken = makeSecret(SHARE);
  const machineToken = makeSecret(SHARE);
  const made = createRoom({
    shareId: GuestShareId.make(SHARE),
    threadId: ThreadId.make(`board-${SHARE}`),
    title: "Launch plan",
    inviteHash: "invite-hash",
    maker: {
      id: GuestId.make("guest-ada"),
      name: "Ada",
      sessionHash: await hashSecret(makerToken),
      accountId: "account-ada",
    },
    now: new Date(NOW - DAY_MS).toISOString(),
  });
  const joined = Result.getOrThrow(
    joinRoom(made, {
      id: GuestId.make("guest-grace"),
      name: "Grace",
      sessionHash: await hashSecret(guestToken),
      inviteHash: "invite-hash",
      now: new Date(NOW - DAY_MS).toISOString(),
    }),
  );
  const room: CloudRoom = {
    ...joined,
    guests: joined.guests.map((guest) =>
      guest.id === "guest-grace" ? { ...guest, accountId: "account-grace" } : guest,
    ),
    // Grace's computer joined, so her agent reads and writes the board through Sync.
    machines: [
      { guestId: GuestId.make("guest-grace"), hash: await hashSecret(machineToken), kind: "room" },
    ],
    updatedAt: new Date(NOW - 1000).toISOString(),
  };
  const lists = accounts();
  for (const [account, guestId, maker] of [
    ["account-ada", "guest-ada", true],
    ["account-grace", "guest-grace", false],
  ] as const) {
    const listed: CloudBoardAccountBoard = {
      shareId: room.shareId,
      threadId: room.threadId,
      title: room.title,
      guestId: GuestId.make(guestId),
      maker,
      addedAt: room.createdAt,
    };
    await lists.of(account).add([listed]);
    await lists.of(account).setTasks(SHARE, [
      {
        shareId: room.shareId,
        threadId: room.threadId,
        title: room.title,
        noteId: "note-1",
        text: "Write the brief",
        status: "todo",
      },
    ]);
  }
  const storage = memoryStorage({ room });
  const env: { ACCOUNTS: unknown; WORKSPACES?: unknown } = { ACCOUNTS: lists.namespace };
  const open = async (kept: MemoryStorage) => {
    let ready: Promise<unknown> = Promise.resolve();
    const board = new BoardRoom(
      {
        storage: kept,
        blockConcurrencyWhile: (load: () => Promise<unknown>) => (ready = load()),
      } as never,
      env as never,
    );
    await ready;
    return board;
  };
  const request = (token: string, path: string, method = "GET") =>
    new Request(`https://boards${path}?share=${SHARE}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
    });
  return {
    makerToken,
    guestToken,
    machineToken,
    storage,
    lists,
    env,
    open,
    request,
    board: await open(storage),
  };
}

const shownTo = async (lists: ReturnType<typeof accounts>, account: string) =>
  accountListOf(await lists.of(account).list());

describe("a cloud board its maker deletes", () => {
  it("waits in the trash, opened by nobody and listed only for its maker to restore", async () => {
    using _now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { makerToken, guestToken, machineToken, storage, lists, open, request, board } =
      await boardFixture();
    const watching = await board.fetch(request(guestToken, STREAM_ROUTE));
    expect(watching.status).toBe(200);

    const refused = await board.fetch(request(guestToken, CLOUD_BOARD_ROUTE, "DELETE"));
    expect(refused.status).toBe(403);
    const deleted = await board.fetch(request(makerToken, CLOUD_BOARD_ROUTE, "DELETE"));
    expect(deleted.status).toBe(204);

    // Whoever had it open is told it ended, as for a board deleted for good.
    expect(await watching.text()).toContain('"type":"ended"');
    for (const token of [makerToken, guestToken]) {
      const outline = await board.fetch(request(token, CLOUD_BOARD_OUTLINE_ROUTE));
      expect(outline.status).toBe(410);
    }
    // A person's computer, their agent included, reads and writes nothing of it. Sync forgets a
    // board that answers it ended, so a computer on it is told to try later, should it come back.
    const agent = await board.fetch(request(machineToken, GUEST_ROOM_BOARD_ROUTE));
    expect(agent.status).toBe(503);
    const stranger = await board.fetch(request("share-trash-000.machine", GUEST_ROOM_BOARD_ROUTE));
    expect(stranger.status).toBe(410);
    expect(await board.openAsAccount("account-ada")).toBeNull();
    expect(await board.outlineFor({ account: "account-grace" })).toBeNull();

    expect(await shownTo(lists, "account-ada")).toMatchObject({
      boards: [],
      trashed: [{ shareId: SHARE, deletedAt: new Date(NOW).toISOString() }],
    });
    expect(await shownTo(lists, "account-grace")).toEqual({ boards: [], trashed: [] });
    expect(await lists.of("account-grace").tasks()).toEqual([]);
    expect(storage.alarm()).toBe(NOW + CLOUD_BOARD_TRASH_DAYS * DAY_MS);

    // Still in the trash once the object starts again.
    const again = await open(storage);
    expect(await again.inTrash()).toBe(true);
    expect(await again.openAsAccount("account-ada")).toBeNull();
  });

  it("comes back for everyone on it when its maker restores it", async () => {
    using now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { makerToken, guestToken, machineToken, storage, lists, request, board } =
      await boardFixture();
    await board.fetch(request(makerToken, CLOUD_BOARD_ROUTE, "DELETE"));
    now.mockReturnValue(NOW + 3 * DAY_MS);
    const agent = () => board.fetch(request(machineToken, GUEST_ROOM_UPDATES_ROUTE));
    expect((await agent()).status).toBe(503);

    expect(await board.restoreAsAccount("account-grace")).toMatchObject({ reason: "not_maker" });
    expect(await board.restoreAsAccount("account-ada")).toBeNull();

    const outline = await board.fetch(request(guestToken, CLOUD_BOARD_OUTLINE_ROUTE));
    expect(outline.status).toBe(200);
    expect((await agent()).status).toBe(200);
    expect(await board.inTrash()).toBe(false);
    for (const account of ["account-ada", "account-grace"]) {
      const shown = await shownTo(lists, account);
      expect(shown.trashed).toEqual([]);
      expect(shown.boards.map((listed) => [listed.shareId, listed.deletedAt])).toEqual([
        [SHARE, undefined],
      ]);
    }
    expect(await lists.of("account-grace").tasks()).toHaveLength(1);
    // The trash's deletion is gone: the board waits on its idle days again.
    expect(storage.alarm()).toBeGreaterThan(NOW + 3 * DAY_MS + CLOUD_BOARD_TRASH_DAYS * DAY_MS);
  });

  it("is deleted for good, with everything kept with it, after its days or at once", async () => {
    using _now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    for (const purge of ["alarm", "now"] as const) {
      const { makerToken, storage, lists, request, board } = await boardFixture();
      await storage.put("pictures", { one: { type: "image/png", size: 1, chunks: 1 } });
      await storage.put("picture:one:0", new Uint8Array([1]));
      await board.fetch(request(makerToken, CLOUD_BOARD_ROUTE, "DELETE"));

      if (purge === "alarm") await board.alarm();
      else {
        expect(await board.purgeAsAccount("account-grace")).toMatchObject({ reason: "not_maker" });
        expect(await board.purgeAsAccount("account-ada")).toBeNull();
      }

      expect([...storage.kept.keys()]).toEqual([]);
      expect(storage.alarm()).toBeNull();
      expect(await board.inTrash()).toBe(false);
      expect(await board.restoreAsAccount("account-ada")).toMatchObject({ reason: "ended" });
      for (const account of ["account-ada", "account-grace"]) {
        expect(await lists.of(account).list()).toEqual([]);
        expect(await lists.of(account).tasks()).toEqual([]);
      }
    }
  });

  it("is deleted for good at once when its maker is signed in nowhere", async () => {
    using _now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    const { makerToken, storage, open, request } = await boardFixture();
    const room = storage.kept.get("room") as CloudRoom;
    await storage.put("room", {
      ...room,
      guests: room.guests.map((guest) => {
        if (guest.id !== "guest-ada") return guest;
        const { accountId: _none, ...rest } = guest;
        return rest;
      }),
    });
    const board = await open(storage);
    await board.fetch(request(makerToken, CLOUD_BOARD_ROUTE, "DELETE"));
    expect([...storage.kept.keys()]).toEqual([]);
    expect(await board.inTrash()).toBe(false);
  });

  it("goes back in its workspace without anyone it took out meanwhile, or in none once it is gone", async () => {
    using _now = vi.spyOn(Date, "now").mockReturnValue(NOW);
    for (const workspace of ["kept", "deleted", "maker removed"] as const) {
      const { makerToken, guestToken, storage, lists, env, open, request } = await boardFixture();
      const room = storage.kept.get("room") as CloudRoom;
      await storage.put("room", {
        ...room,
        workspaceId: "workspace-one",
        guests: room.guests.map((guest) => ({ ...guest, workspaceMemberId: `member-${guest.id}` })),
      });
      const listedIn: Array<string> = [];
      env.WORKSPACES = {
        idFromName: (name: string) => name,
        get: () => ({
          forgetBoard: async (shareId: string) => {
            listedIn.splice(listedIn.indexOf(shareId), 1);
          },
          takeBack: async (_account: string, board: { readonly shareId: string }) => {
            if (workspace === "deleted") return null;
            if (workspace === "maker removed") return { failure: { reason: "not_member" } };
            listedIn.push(board.shareId);
            // Grace was taken out of the workspace while the board was in the trash.
            return { value: ["member-guest-ada"] };
          },
        }),
      };
      listedIn.push(SHARE);
      const board = await open(storage);
      await board.fetch(request(makerToken, CLOUD_BOARD_ROUTE, "DELETE"));
      expect(listedIn).toEqual([]);

      const refused = await board.restoreAsAccount("account-ada");
      if (workspace === "maker removed") {
        expect(refused).toMatchObject({ detail: "removed_from_workspace" });
        expect(await board.inTrash()).toBe(true);
        continue;
      }
      expect(refused).toBeNull();
      const restored = await board.outlineFor({ account: "account-ada" });
      expect(restored).not.toBeNull();
      const kept = await open(storage);
      if (workspace === "deleted") {
        expect(listedIn).toEqual([]);
        expect(await kept.outlineFor({ workspaceId: "workspace-one" })).toBeNull();
        const outline = await board.fetch(request(guestToken, CLOUD_BOARD_OUTLINE_ROUTE));
        expect(outline.status).toBe(200);
      } else {
        expect(listedIn).toEqual([SHARE]);
        expect(await kept.outlineFor({ workspaceId: "workspace-one" })).not.toBeNull();
        const outline = await board.fetch(request(guestToken, CLOUD_BOARD_OUTLINE_ROUTE));
        expect(outline.status).toBe(410);
        expect((await shownTo(lists, "account-grace")).boards).toEqual([]);
      }
    }
  });
});
