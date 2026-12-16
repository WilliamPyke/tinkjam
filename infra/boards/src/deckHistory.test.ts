// @effect-diagnostics globalDate:off - Versions are kept with plain ISO times, as the board host keeps them.
import {
  CLOUD_DECK_COPY_ROUTE,
  CLOUD_DECK_HISTORY_ROUTE,
  CLOUD_DECK_NAMED_VERSIONS_MAX,
  CLOUD_DECK_RESTORE_ROUTE,
  CLOUD_DECK_SAVE_ROUTE,
  CLOUD_DECK_VERSION_ROUTE,
  GuestId,
  GuestShareId,
  GuestStreamEvent,
  ROOM_LOOSE_DECK,
  ROOM_SLIDE_RESTORED_STATUS,
  ThreadId,
  type CloudDeckHistory,
  type CloudDeckRestoreResult,
  type RoomBoard,
  type RoomBoardChange,
} from "@t3tools/contracts";
import { EMPTY_ROOM_BOARD } from "@t3tools/shared/roomBoard";
import {
  BOARD_SLIDE_CARD_SIZE,
  boardSectionDeck,
  boardSlideBody,
} from "@t3tools/shared/roomSlides";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { checkAccess } from "./access.ts";
import {
  DECK_HISTORY_STEP_MS,
  DECK_RECENT_VERSIONS,
  DeckHistory,
  decksTouched,
  historyFull,
  keptVersions,
  nextToDrop,
  pagesWith,
  pagesWithout,
  type DeckHistoryIndex,
  type DeckVersionEntry,
  type HistoryStorage,
} from "./deckHistory.ts";
import { deckHistoryRoute, type DeckHistoryHost } from "./deckHistoryRoutes.ts";
import { copyDeck, restoreDeck } from "./deckRestore.ts";
import {
  changeBoard,
  createRoom,
  joinRoom,
  openingEvents,
  sseFrame,
  type CloudRoom,
} from "./room.ts";

const NOW = "2026-12-01T10:00:00.000Z";
const T0 = Date.parse(NOW);
const MINUTE = 60_000;
const maker = GuestId.make("guest-maker");
const grace = GuestId.make("guest-grace");

const page = (title: string) =>
  `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${title}</title></head><body><section><h1>${title}</h1></section></body></html>`;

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

const historyOn = (storage = new MemoryStorage()) => {
  let next = 0;
  return { storage, history: new DeckHistory(storage, () => `v${++next}`) };
};

const apply = (room: CloudRoom, author: GuestId, changes: ReadonlyArray<RoomBoardChange>) =>
  changes.reduce(
    (current, change) => Result.getOrThrow(changeBoard(current, author, change, NOW)),
    room,
  );

const slideAt = (id: string, index: number): ReadonlyArray<RoomBoardChange> => [
  {
    type: "note.put",
    noteId: id,
    text: "",
    x: 40 + index * (BOARD_SLIDE_CARD_SIZE.w + 24),
    y: 80,
    kind: "artifact",
    slide: true,
    size: BOARD_SLIDE_CARD_SIZE,
  },
  { type: "artifact.write", noteId: id, body: page(id.toUpperCase()) },
];

/** A board with Ada (the maker) and Grace, and a deck "plan" of slides a, b, c by Ada. */
const deckRoom = (): CloudRoom => {
  const made = createRoom({
    shareId: GuestShareId.make("share-one-0000"),
    threadId: ThreadId.make("board-share-one-0000"),
    title: undefined,
    inviteHash: "invite-hash",
    maker: { id: maker, name: "Ada", sessionHash: "maker-session" },
    now: NOW,
  });
  const joined = Result.getOrThrow(
    joinRoom(made, {
      id: grace,
      name: "Grace",
      sessionHash: "grace-session",
      inviteHash: "invite-hash",
      now: NOW,
    }),
  );
  return apply(joined, maker, [
    {
      type: "note.put",
      noteId: "plan",
      text: "Plan",
      x: 0,
      y: 0,
      size: { w: 3200, h: 1200 },
      section: true,
    },
    ...slideAt("a", 0),
    ...slideAt("b", 1),
    ...slideAt("c", 2),
  ]);
};

const decodeEvent = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.toCodecJson(GuestStreamEvent)),
);

const boardOf = (room: CloudRoom): RoomBoard => room.board ?? EMPTY_ROOM_BOARD;
const order = (room: CloudRoom) =>
  boardSectionDeck(boardOf(room), "plan")?.slides.map((slide) => slide.id) ?? [];
const bodyOf = (room: CloudRoom, id: string) => {
  const note = boardOf(room).notes.find((candidate) => candidate.id === id);
  return note === undefined ? undefined : boardSlideBody(boardOf(room), note);
};
const write = (id: string, title: string): RoomBoardChange => ({
  type: "artifact.write",
  noteId: id,
  body: page(title),
});

const written = (id: string, title: string, against: number): RoomBoardChange => ({
  type: "artifact.write",
  noteId: id,
  body: page(title),
  against,
});

const entry = (id: string, at: string, name?: string): DeckVersionEntry => ({
  id,
  at,
  by: [],
  slides: 1,
  sign: id,
  ...(name === undefined ? {} : { name }),
});

describe("deck history", () => {
  it("counts changes to slides and sections, and nothing else", () => {
    const room = deckRoom();
    const written = apply(room, maker, [write("b", "B two")]);
    expect(decksTouched(boardOf(room), boardOf(written))).toEqual(["plan"]);
    const noted = apply(room, maker, [
      { type: "note.put", noteId: "n", text: "A note", x: 5000, y: 5000 },
    ]);
    expect(decksTouched(boardOf(room), boardOf(noted))).toEqual([]);
    const loose = apply(
      room,
      maker,
      slideAt("z", 12).map((change) => ({ ...change })),
    );
    expect(decksTouched(boardOf(room), boardOf(loose))).toContain(ROOM_LOOSE_DECK);
  });

  it("keeps a deck as it was before its first change, then once its changes wait a step", async () => {
    const { history } = historyOn();
    const room = deckRoom();
    const one = apply(room, maker, [write("a", "A two")]);
    await history.changed(boardOf(room), boardOf(one), "Ada", T0);
    let list = await history.list("plan");
    expect(list.versions).toHaveLength(1);
    expect(list.versions[0]).toMatchObject({ by: [], slides: 3 });

    const two = apply(one, grace, [write("b", "B two")]);
    await history.changed(boardOf(one), boardOf(two), "Grace", T0 + 5 * MINUTE);
    expect((await history.list("plan")).versions).toHaveLength(1);

    const three = apply(two, maker, [write("c", "C two")]);
    await history.changed(boardOf(two), boardOf(three), "Ada", T0 + DECK_HISTORY_STEP_MS);
    list = await history.list("plan");
    expect(list.versions).toHaveLength(2);
    expect(list.versions[0]?.by).toEqual(["Ada", "Grace"]);
    expect(await history.nextDue()).toBeNull();
  });

  it("keeps waiting changes when everyone leaves, and nothing when the deck is unchanged", async () => {
    const { history } = historyOn();
    const room = deckRoom();
    const one = apply(room, grace, [write("a", "A two")]);
    await history.changed(boardOf(room), boardOf(one), "Grace", T0);
    expect(await history.nextDue()).toBe(T0 + DECK_HISTORY_STEP_MS);
    await history.settle(boardOf(one), T0 + MINUTE);
    expect((await history.list("plan")).versions.map((version) => version.by)).toEqual([
      ["Grace"],
      [],
    ]);
    // Changed and changed back: nothing new to keep.
    const away = apply(one, grace, [write("a", "A three")]);
    const back = apply(away, grace, [write("a", "A two")]);
    await history.changed(boardOf(one), boardOf(away), "Grace", T0 + 2 * MINUTE);
    await history.changed(boardOf(away), boardOf(back), "Grace", T0 + 3 * MINUTE);
    await history.settle(boardOf(back), T0 + 4 * MINUTE);
    expect((await history.list("plan")).versions).toHaveLength(2);
  });

  it("keeps each slide's page once, however many versions show it", async () => {
    const { history, storage } = historyOn();
    let room = deckRoom();
    await history.keep("plan", deckSlidesOf(room), { by: [] }, T0);
    for (let step = 1; step <= 5; step++) {
      room = apply(room, maker, [write("a", `A ${step}`)]);
      await history.keep("plan", deckSlidesOf(room), { by: ["Ada"] }, T0 + step * MINUTE);
    }
    expect((await history.list("plan")).versions).toHaveLength(6);
    // b and c once each, and six pages of a.
    expect(storage.keys("history:page:")).toHaveLength(8);
    const pages = storage.values.get("history:pages") as Record<string, { refs: number }>;
    expect(
      Object.values(pages)
        .map((one) => one.refs)
        .toSorted((x, y) => y - x)[0],
    ).toBe(6);
    const first = (await history.list("plan")).versions.at(-1)!;
    const read = await history.version("plan", first.id);
    expect(read?.slides.map((slide) => slide.id)).toEqual(["a", "b", "c"]);
    expect(read?.slides[0]?.body).toBe(page("A"));
  });

  it("thins automatic versions to the newest few and one a day for a month, keeping named ones", () => {
    const day = 86_400_000;
    const versions = Array.from({ length: 60 }, (_, index) =>
      entry(`v${index}`, new Date(T0 - (59 - index) * day * 0.75).toISOString()),
    );
    versions[3] = { ...versions[3]!, name: "Before the board review" };
    const kept = keptVersions(versions, T0);
    const ids = new Set(kept.map((version) => version.id));
    expect(ids.has("v3")).toBe(true);
    for (const version of versions.slice(-DECK_RECENT_VERSIONS))
      expect(ids.has(version.id)).toBe(true);
    const older = kept.filter(
      (version) =>
        version.name === undefined && !versions.slice(-DECK_RECENT_VERSIONS).includes(version),
    );
    expect(older.length).toBeGreaterThan(0);
    for (const version of older) expect(T0 - Date.parse(version.at)).toBeLessThanOrEqual(30 * day);
    const days = older.map((version) => version.at.slice(0, 10));
    expect(new Set(days).size).toBe(days.length);
  });

  it("lets the oldest automatic versions go first when a board's history is full", () => {
    const decks = new Map<string, DeckHistoryIndex>([
      [
        "plan",
        {
          versions: [
            entry("named", "2026-01-01T00:00:00.000Z", "Kept"),
            entry("p2", "2026-03-01T00:00:00.000Z"),
          ],
        },
      ],
      [
        "other",
        {
          versions: [
            entry("o1", "2026-02-01T00:00:00.000Z"),
            entry("new", "2026-01-15T00:00:00.000Z"),
          ],
        },
      ],
    ]);
    expect(nextToDrop(decks, "new")?.version.id).toBe("o1");
    const onlyNamed = new Map<string, DeckHistoryIndex>([
      [
        "plan",
        {
          versions: [
            entry("named", "2026-01-01T00:00:00.000Z", "Kept"),
            entry("new", "2026-03-01T00:00:00.000Z"),
          ],
        },
      ],
    ]);
    expect(nextToDrop(onlyNamed, "new")?.version.id).toBe("named");
    expect(historyFull(pagesWith({}, [{ hash: "x", size: 20_000_001 }]))).toBe(true);
    const shared = pagesWith(pagesWith({}, [{ hash: "x", size: 5 }]), [{ hash: "x", size: 5 }]);
    expect(pagesWithout(shared, ["x"]).gone).toEqual([]);
    expect(pagesWithout(pagesWithout(shared, ["x"]).pages, ["x"]).gone).toEqual(["x"]);
  });

  it("names versions up to the cap, and deletes only named ones", async () => {
    const { history } = historyOn();
    let room = deckRoom();
    const first = Result.getOrThrow(await history.save(boardOf(room), "plan", "Start", T0));
    expect(first.name).toBe("Start");
    const auto = await history.keep(
      "plan",
      deckSlidesOf(apply(room, maker, [write("a", "A auto")])),
      { by: ["Ada"] },
      T0 + MINUTE,
    );
    expect(Result.isFailure(await history.forget("plan", auto.id))).toBe(true);
    for (let step = 1; step < CLOUD_DECK_NAMED_VERSIONS_MAX; step++) {
      room = apply(room, maker, [write("b", `B ${step}`)]);
      Result.getOrThrow(
        await history.save(boardOf(room), "plan", `Step ${step}`, T0 + step * MINUTE),
      );
    }
    expect(
      Result.isFailure(await history.save(boardOf(room), "plan", "One more", T0 + 99 * MINUTE)),
    ).toBe(true);
    Result.getOrThrow(await history.forget("plan", first.id));
    expect(
      Result.isSuccess(await history.save(boardOf(room), "plan", "One more", T0 + 99 * MINUTE)),
    ).toBe(true);
  });

  it("is only for people who can change the board", () => {
    for (const route of [
      CLOUD_DECK_HISTORY_ROUTE,
      CLOUD_DECK_VERSION_ROUTE,
      CLOUD_DECK_SAVE_ROUTE,
      CLOUD_DECK_RESTORE_ROUTE,
      CLOUD_DECK_COPY_ROUTE,
    ]) {
      expect(checkAccess("edit", route)).toBeNull();
      expect(checkAccess("view", route)?.reason).toBe("view_only");
      expect(checkAccess("link", route)?.reason).toBe("view_only");
    }
  });

  it("restores a deck as board changes: pages back, deleted slides back, new ones gone", () => {
    const start = deckRoom();
    const version = deckSlidesOf(start);
    const changed = apply(
      apply(start, maker, [
        write("a", "A edited"),
        { type: "note.remove", noteId: "b" },
        ...slideAt("mine", 3),
      ]),
      grace,
      slideAt("hers", 4),
    );
    expect(order(changed)).toEqual(["a", "c", "mine", "hers"]);
    const restored = Result.getOrThrow(
      restoreDeck(changed, maker, "plan", version, NOW, () => "x"),
    );
    expect(order(restored.room)).toEqual(["a", "b", "c", "hers"]);
    expect(restored.result).toEqual({ changed: 1, added: 1, removed: 1, kept: 1 });
    expect(bodyOf(restored.room, "a")).toBe(page("A"));
    expect(bodyOf(restored.room, "b")).toBe(page("B"));
    expect(bodyOf(restored.room, "mine")).toBeUndefined();
  });

  it("restores the version's order, and leaves the board as it is when the restore cannot fit", () => {
    const start = deckRoom();
    const version = deckSlidesOf(start);
    const swapped = Result.getOrThrow(
      restoreDeck(start, maker, "plan", [version[2]!, version[0]!, version[1]!], NOW, () => "x"),
    );
    expect(order(swapped.room)).toEqual(["c", "a", "b"]);
    const back = Result.getOrThrow(
      restoreDeck(swapped.room, maker, "plan", version, NOW, () => "x"),
    );
    expect(order(back.room)).toEqual(["a", "b", "c"]);
    const gone = restoreDeck(start, maker, "nowhere", version, NOW, () => "x");
    expect(Result.isFailure(gone)).toBe(true);
  });

  it("stamps each restore on its slides, and refuses a page made before the latest", () => {
    const start = deckRoom();
    const version = deckSlidesOf(start);
    const edited = apply(start, maker, [write("a", "A edited"), ...slideAt("mine", 3)]);
    const first = Result.getOrThrow(restoreDeck(edited, maker, "plan", version, NOW, () => "x"));
    const stamps = (room: CloudRoom) =>
      Object.fromEntries(boardOf(room).notes.map((note) => [note.id, note.restored ?? null]));
    expect(stamps(first.room)).toEqual({
      plan: null,
      a: { n: 1, guestId: maker },
      b: { n: 1, guestId: maker },
      c: { n: 1, guestId: maker },
    });
    // Grace's save, made before the restore, never lands on it; one made after it does.
    const stale = changeBoard(first.room, grace, write("a", "A stale"), NOW);
    expect(Result.isFailure(stale) && stale.failure).toMatchObject({
      status: ROOM_SLIDE_RESTORED_STATUS,
      reason: "restored",
    });
    const fresh = Result.getOrThrow(
      changeBoard(first.room, grace, written("a", "A after", 1), NOW),
    );
    expect(bodyOf(fresh, "a")).toBe(page("A after"));
    expect(stamps(fresh).a).toEqual({ n: 1, guestId: maker });
    // Restoring again, even to how the deck is, is a later restore: Grace's last save is behind it.
    const second = Result.getOrThrow(restoreDeck(fresh, grace, "plan", version, NOW, () => "x"));
    expect(second.changed).toBe(true);
    const same = Result.getOrThrow(
      restoreDeck(second.room, grace, "plan", version, NOW, () => "x"),
    );
    expect(same.changed).toBe(false);
    expect(stamps(same.room).a).toEqual({ n: 3, guestId: grace });
    expect(Result.isFailure(changeBoard(same.room, maker, written("a", "A", 2), NOW))).toBe(true);
    // Someone who opens the board later gets the stamps with it.
    const [view] = openingEvents(same.room, same.room.guests[1]!, { online: [], viewing: 1 }).map(
      (event) =>
        decodeEvent(
          sseFrame(event)
            .replace(/^data: /, "")
            .trimEnd(),
        ),
    );
    expect(
      view?.type === "view" && view.view.board?.notes.find((note) => note.id === "a")?.restored,
    ).toEqual({ n: 3, guestId: grace });
    // A copy is a new deck, not a restore: nothing is stamped.
    let next = 0;
    const copied = Result.getOrThrow(
      copyDeck(same.room, grace, "plan", version, NOW, () => `copy-${next++}`),
    );
    const copies = boardOf(copied.room).notes.filter((note) => note.id.startsWith("copy-"));
    expect(copies.length).toBe(4);
    expect(copies.every((note) => note.restored === undefined)).toBe(true);
    expect(stamps(copied.room).a).toEqual({ n: 3, guestId: grace });
  });

  it("takes a page that does not say what it was made from only on a slide never restored", () => {
    const start = deckRoom();
    const restored = Result.getOrThrow(
      restoreDeck(start, maker, "plan", deckSlidesOf(start).slice(0, 2), NOW, () => "x"),
    );
    const older = apply(restored.room, grace, slideAt("new", 3));
    expect(bodyOf(older, "new")).toBe(page("NEW"));
    expect(Result.isFailure(changeBoard(older, grace, write("a", "A old page"), NOW))).toBe(true);
  });

  it("copies a version beside the deck as a section of its own", () => {
    const start = deckRoom();
    let next = 0;
    const copied = Result.getOrThrow(
      copyDeck(start, grace, "plan", deckSlidesOf(start), NOW, () => `copy-${next++}`),
    );
    const section = boardOf(copied.room).notes.find((note) => note.id === "copy-0");
    expect(section).toMatchObject({ section: true, text: "Plan (copy)" });
    expect(section!.x).toBeGreaterThanOrEqual(3200);
    expect(
      boardSectionDeck(boardOf(copied.room), "copy-0")?.slides.map((slide) =>
        bodyOf(copied.room, slide.id),
      ),
    ).toEqual([page("A"), page("B"), page("C")]);
    expect(copied.slideId).toBe("copy-1");
    expect(order(copied.room)).toEqual(["a", "b", "c"]);
  });

  it("keeps the deck before a restore and the restore itself, so a restore can be undone", async () => {
    const { history } = historyOn();
    let room = deckRoom();
    const first = await history.keep("plan", deckSlidesOf(room), { by: [] }, T0);
    const before = room;
    room = apply(room, maker, [write("a", "A edited")]);
    await history.changed(boardOf(before), boardOf(room), "Ada", T0 + MINUTE);
    const host: DeckHistoryHost = {
      history,
      guest: { id: maker, name: "Ada", joinedAt: NOW, sessionHash: "maker-session" },
      room: () => room,
      allow: () => true,
      saveChange: async (_before, next) => {
        room = next;
      },
      newId: () => "new-id",
      now: () => T0 + 2 * MINUTE,
      answer: (body) => Response.json(body),
      refuse: (failure) => Response.json(failure, { status: failure.status }),
    };
    const response = await deckHistoryRoute(
      new Request(`https://boards${CLOUD_DECK_RESTORE_ROUTE}`, {
        method: "POST",
        body: JSON.stringify({ deck: "plan", version: first.id }),
      }),
      new URL(`https://boards${CLOUD_DECK_RESTORE_ROUTE}`),
      host,
    );
    expect((await response.json()) as CloudDeckRestoreResult).toEqual({
      changed: 1,
      added: 0,
      removed: 0,
      kept: 0,
    });
    expect(bodyOf(room, "a")).toBe(page("A"));
    const list: CloudDeckHistory = await history.list("plan");
    expect(list.versions.map((version) => version.restoredFrom ?? null)).toEqual([
      first.at,
      null,
      null,
    ]);
    expect(list.versions[1]?.by).toEqual(["Ada"]);
    const edited = await history.version("plan", list.versions[1]!.id);
    expect(edited?.slides[0]?.body).toBe(page("A edited"));
  });

  it("restores a named version that is how the deck was before its last change", async () => {
    const { history } = historyOn();
    let room = deckRoom();
    let at = T0;
    const change = async (title: string) => {
      const before = room;
      room = apply(room, maker, [write("a", title)]);
      at += MINUTE;
      await history.changed(boardOf(before), boardOf(room), "Ada", at);
    };
    const host: DeckHistoryHost = {
      history,
      guest: { id: maker, name: "Ada", joinedAt: NOW, sessionHash: "maker-session" },
      room: () => room,
      allow: () => true,
      saveChange: async (_before, next) => {
        room = next;
      },
      newId: () => "new-id",
      now: () => at,
      answer: (body) => Response.json(body),
      refuse: (failure) => Response.json(failure, { status: failure.status }),
    };
    const ask = (route: string, body: unknown) =>
      deckHistoryRoute(
        new Request(`https://boards${route}`, { method: "POST", body: JSON.stringify(body) }),
        new URL(`https://boards${route}`),
        host,
      );
    await change("A at 700");
    const saved = (await (
      await ask(CLOUD_DECK_SAVE_ROUTE, { deck: "plan", name: "Wide" })
    ).json()) as CloudDeckHistory;
    const named = saved.versions.find((version) => version.name === "Wide");
    await change("A at 300");
    const response = await ask(CLOUD_DECK_RESTORE_ROUTE, { deck: "plan", version: named?.id });
    expect(((await response.json()) as CloudDeckRestoreResult).changed).toBe(1);
    expect(bodyOf(room, "a")).toBe(page("A at 700"));
  });
});

function deckSlidesOf(room: CloudRoom) {
  return (boardSectionDeck(boardOf(room), "plan")?.slides ?? []).map((slide) => ({
    id: slide.id,
    body: bodyOf(room, slide.id) ?? "",
  }));
}
