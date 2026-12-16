import {
  CLOUD_DELETED_CARDS_ROUTE,
  type CloudDeletedCards,
  GUEST_BOARD_ROUTE,
  GUEST_BOARD_WORKSHOP_ROUTE,
  GuestId,
  GuestShareId,
  ThreadId,
  GuestStreamEvent,
  type GuestWorkshopRequest,
  type RoomBoard,
  type RoomBoardNote,
  ROOM_TIMES_UP_MS,
  type RoomWorkshopEvent,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expect, it, vi } from "vite-plus/test";

import { checkAccess, STREAM_ROUTE } from "./access.ts";
import { createRoom, joinRoom, roomOfChunks, sseFrame, type CloudRoom } from "./room.ts";
import { hashSecret, makeSecret } from "./secrets.ts";
import { BoardRoom } from "./worker.ts";
import {
  countWorkshopRequest,
  EMPTY_WORKSHOP,
  nextWorkshopDue,
  settleWorkshop,
  WORKSHOP_CONTROL_LIMIT,
  WORKSHOP_VOTE_LIMIT,
  workshopEventFor,
  workshopRequest,
  type RoomWorkshop,
  type WorkshopFrom,
} from "./workshop.ts";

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

const NOW = 1_000_000;
const NOW_ISO = "1970-01-01T00:16:40.000Z";
const ada = GuestId.make("ada");
const bea = GuestId.make("bea");
const cai = GuestId.make("cai");
const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(GuestStreamEvent));

const note = (id: string, x: number, more: Partial<RoomBoardNote> = {}): RoomBoardNote => ({
  id,
  text: id,
  x,
  y: 0,
  ...more,
});
const BOARD: RoomBoard = {
  positions: {},
  notes: [
    note("one", 0, {
      reactions: [
        { emoji: "👍", guestId: cai },
        { emoji: "🎉", guestId: cai },
      ],
    }),
    note("two", 300),
    note("three", 600),
    note("section", 2_000, { section: true, size: { w: 800, h: 600 } }),
    note("inside", 2_100),
    note("shape", 4_000, { shape: "rectangle" }),
  ],
};

let ids = 0;
function request(
  live: RoomWorkshop,
  from: GuestId | WorkshopFrom,
  body: GuestWorkshopRequest,
  now = NOW,
  board = BOARD,
) {
  const by = typeof from === "string" ? { guestId: from, manages: false } : from;
  return Result.flatMap(countWorkshopRequest(live, by.guestId, body.type, now), (counted) =>
    workshopRequest(counted, by, body, { now, board, newId: () => `id-${++ids}` }),
  );
}
const take = (...args: Parameters<typeof request>) => Result.getOrThrow(request(...args));
const refusal = (...args: Parameters<typeof request>) => {
  const result = request(...args);
  if (Result.isSuccess(result)) throw new Error("Expected a refusal");
  return result.failure;
};

const startVote = (
  perPerson = 3,
  more: Partial<GuestWorkshopRequest & { type: "vote.start" }> = {},
) =>
  take(EMPTY_WORKSHOP, ada, {
    type: "vote.start",
    prompt: "  Which ideas should we build first?  ",
    perPerson,
    scope: { kind: "board" },
    ...more,
  }).workshop;

/** What a page of `reader`'s is sent, as it decodes it. */
const seen = (live: RoomWorkshop, reader: GuestId, now = NOW) =>
  decodeEvent(
    sseFrame(workshopEventFor(live, reader, now))
      .slice(6)
      .trim(),
  ) as RoomWorkshopEvent;

describe("timer", () => {
  it("counts down from the host's clock, pauses, resumes, adds a minute and stops", () => {
    const started = take(EMPTY_WORKSHOP, ada, { type: "timer.start", minutes: 5 });
    expect(started.tell).toBe("everyone");
    expect(seen(started.workshop, bea, NOW + 1_000).timer).toMatchObject({
      remainingMs: 5 * 60_000 - 1_000,
      running: true,
      durationMs: 5 * 60_000,
      startedBy: ada,
    });
    const paused = take(started.workshop, bea, { type: "timer.pause" }, NOW + 60_000).workshop;
    // A paused timer shows the same time however late a page opens.
    expect(seen(paused, cai, NOW + 600_000).timer).toMatchObject({
      remainingMs: 4 * 60_000,
      running: false,
    });
    const resumed = take(paused, bea, { type: "timer.resume" }, NOW + 600_000).workshop;
    const added = take(resumed, cai, { type: "timer.add" }, NOW + 600_000).workshop;
    expect(seen(added, ada, NOW + 600_000).timer).toMatchObject({
      remainingMs: 5 * 60_000,
      running: true,
      durationMs: 6 * 60_000,
    });
    const stopped = take(added, ada, { type: "timer.stop" }, NOW + 601_000);
    expect(seen(stopped.workshop, bea).timer).toBeNull();
    // Pausing or stopping nothing changes nothing, and tells nobody.
    expect(take(stopped.workshop, ada, { type: "timer.pause" }).tell).toBe("none");
  });

  it("shows Time's up for a while once it runs out, then goes by itself", () => {
    const started = take(EMPTY_WORKSHOP, ada, { type: "timer.start", minutes: 1 }).workshop;
    const end = NOW + 60_000;
    expect(nextWorkshopDue(started, NOW)).toBe(end);
    expect(seen(started, bea, end + 5_000).timer).toMatchObject({ remainingMs: -5_000 });
    expect(settleWorkshop(started, BOARD, end + 5_000).tell).toBe("none");
    expect(nextWorkshopDue(started, end)).toBe(end + ROOM_TIMES_UP_MS);
    // A page opening after that is told of no timer, so it plays nothing.
    expect(seen(started, bea, end + ROOM_TIMES_UP_MS).timer).toBeNull();
    const gone = settleWorkshop(started, BOARD, end + ROOM_TIMES_UP_MS);
    expect(gone.tell).toBe("everyone");
    expect(gone.workshop.timer).toBeNull();
    expect(nextWorkshopDue(gone.workshop, end + ROOM_TIMES_UP_MS)).toBeNull();
  });

  it("starts a new minute, with its own id, when a minute is added after it ran out", () => {
    const started = take(EMPTY_WORKSHOP, ada, { type: "timer.start", minutes: 1 }).workshop;
    const late = NOW + 70_000;
    const again = take(started, bea, { type: "timer.add" }, late).workshop;
    const timer = seen(again, ada, late).timer;
    expect(timer).toMatchObject({ remainingMs: 60_000, running: true, startedBy: bea });
    expect(timer?.id).not.toBe(seen(started, ada, NOW).timer?.id);
  });

  it("never runs past two hours however many minutes are added", () => {
    let live = take(EMPTY_WORKSHOP, ada, { type: "timer.start", minutes: 120 }).workshop;
    live = take(live, ada, { type: "timer.add" }).workshop;
    expect(seen(live, ada).timer?.remainingMs).toBe(120 * 60_000);
  });

  it("takes a few changes a minute from each person, then refuses until it calms down", () => {
    let live = EMPTY_WORKSHOP;
    for (let index = 0; index < WORKSHOP_CONTROL_LIMIT.count; index++) {
      live = take(live, ada, { type: "timer.start", minutes: 1 }, NOW + index).workshop;
    }
    expect(refusal(live, ada, { type: "timer.add" }, NOW + 100).reason).toBe("too_fast");
    // Someone else is not held back by it, and the person is again a minute later.
    expect(Result.isSuccess(request(live, bea, { type: "timer.add" }, NOW + 100))).toBe(true);
    expect(
      Result.isSuccess(
        request(live, ada, { type: "timer.add" }, NOW + WORKSHOP_CONTROL_LIMIT.windowMs + 1),
      ),
    ).toBe(true);
  });
});

describe("voting session", () => {
  it("starts with its prompt and votes each, and tells everyone", () => {
    const live = startVote();
    expect(seen(live, bea).vote).toMatchObject({
      prompt: "Which ideas should we build first?",
      perPerson: 3,
      scope: { kind: "board" },
      startedBy: ada,
      status: "open",
      mine: [],
      voters: 0,
    });
    expect(
      refusal(live, bea, { type: "vote.start", prompt: "", perPerson: 1, scope: { kind: "board" } })
        .detail,
    ).toBe("vote_open");
  });

  it("lets each person use their votes, several on one card, and no more", () => {
    let live = startVote(3);
    live = take(live, bea, { type: "vote.add", noteId: "one" }).workshop;
    live = take(live, bea, { type: "vote.add", noteId: "one" }).workshop;
    live = take(live, bea, { type: "vote.add", noteId: "two" }).workshop;
    expect(refusal(live, bea, { type: "vote.add", noteId: "three" }).detail).toBe("no_votes_left");
    expect(seen(live, bea).vote?.mine).toEqual([
      { noteId: "one", votes: 2 },
      { noteId: "two", votes: 1 },
    ]);
    // Taking one off frees it for another card.
    live = take(live, bea, { type: "vote.remove", noteId: "one" }).workshop;
    live = take(live, bea, { type: "vote.add", noteId: "three" }).workshop;
    expect(seen(live, bea).vote?.mine).toEqual([
      { noteId: "one", votes: 1 },
      { noteId: "two", votes: 1 },
      { noteId: "three", votes: 1 },
    ]);
    // Taking one off a card without one of yours changes nothing.
    expect(take(live, cai, { type: "vote.remove", noteId: "one" }).tell).toBe("none");
  });

  it("keeps ballots on the host: others are sent only how many voted, never on what", () => {
    let live = startVote(3);
    const first = take(live, bea, { type: "vote.add", noteId: "one" });
    // A first vote changes how many voted, which everyone hears; a second only the voter.
    expect(first.tell).toBe("everyone");
    live = first.workshop;
    const second = take(live, bea, { type: "vote.add", noteId: "two" });
    expect(second.tell).toBe("sender");
    live = second.workshop;
    for (const reader of [ada, cai, GuestId.make("viewer-page")]) {
      const vote = seen(live, reader).vote;
      expect(vote).toMatchObject({ status: "open", mine: [], voters: 1 });
      expect(vote?.results).toBeUndefined();
      expect(JSON.stringify(vote)).not.toContain(bea);
    }
  });

  it("only takes votes on cards it covers: chosen cards, a section's or the board's", () => {
    const chosen = startVote(3, { scope: { kind: "cards", noteIds: ["two"] } });
    expect(refusal(chosen, bea, { type: "vote.add", noteId: "one" }).detail).toBe("not_in_vote");
    expect(Result.isSuccess(request(chosen, bea, { type: "vote.add", noteId: "two" }))).toBe(true);
    const section = startVote(3, { scope: { kind: "section", sectionId: "section" } });
    expect(Result.isSuccess(request(section, bea, { type: "vote.add", noteId: "inside" }))).toBe(
      true,
    );
    expect(refusal(section, bea, { type: "vote.add", noteId: "one" }).detail).toBe("not_in_vote");
    // Shapes, sections and plain text take no votes, even on a vote over the whole board.
    const board = startVote();
    expect(refusal(board, bea, { type: "vote.add", noteId: "shape" }).detail).toBe("not_in_vote");
    expect(refusal(board, bea, { type: "vote.add", noteId: "section" }).detail).toBe("not_in_vote");
    expect(
      refusal(EMPTY_WORKSHOP, ada, {
        type: "vote.start",
        prompt: "",
        perPerson: 3,
        scope: { kind: "cards", noteIds: ["shape"] },
      }).detail,
    ).toBe("no_cards");
  });

  it("gives back votes on a card that was deleted while the vote was on", () => {
    let live = startVote(1);
    live = take(live, bea, { type: "vote.add", noteId: "one" }).workshop;
    const without = { ...BOARD, notes: BOARD.notes.filter((each) => each.id !== "one") };
    live = take(live, bea, { type: "vote.add", noteId: "two" }, NOW, without).workshop;
    expect(seen(live, bea).vote?.mine).toEqual([{ noteId: "two", votes: 1 }]);
  });

  it("reveals everyone's votes at once when its starter ends it, kept on the cards as 👍", () => {
    let live = startVote(3);
    live = take(live, bea, { type: "vote.add", noteId: "two" }).workshop;
    live = take(live, bea, { type: "vote.add", noteId: "two" }).workshop;
    live = take(live, cai, { type: "vote.add", noteId: "one" }).workshop;
    live = take(live, cai, { type: "vote.add", noteId: "two" }).workshop;
    expect(refusal(live, bea, { type: "vote.end" }).detail).toBe("not_starter");
    const ended = take(live, ada, { type: "vote.end" });
    expect(ended.tell).toBe("everyone");
    for (const reader of [ada, bea, GuestId.make("viewer-page")]) {
      expect(seen(ended.workshop, reader).vote).toMatchObject({
        status: "revealed",
        results: [
          { noteId: "two", votes: 3 },
          { noteId: "one", votes: 1 },
        ],
      });
    }
    const notes = ended.revealed?.board.notes ?? [];
    // The vote's 👍 take the place of those the card had; other reactions stay.
    expect(notes.find((each) => each.id === "one")?.reactions).toEqual([
      { emoji: "🎉", guestId: cai },
      { emoji: "👍", guestId: cai },
    ]);
    expect(notes.find((each) => each.id === "two")?.reactions).toEqual([
      { emoji: "👍", guestId: bea },
      { emoji: "👍", guestId: bea },
      { emoji: "👍", guestId: cai },
    ]);
    expect(ended.revealed?.author).toBe(ada);
    // Nobody votes on a vote that ended; a new one can start.
    expect(refusal(ended.workshop, bea, { type: "vote.add", noteId: "one" }).detail).toBe(
      "no_vote",
    );
    expect(
      Result.isSuccess(
        request(ended.workshop, bea, {
          type: "vote.start",
          prompt: "Again",
          perPerson: 1,
          scope: { kind: "board" },
        }),
      ),
    ).toBe(true);
  });

  it("lets someone who manages the board end or cancel another's vote", () => {
    const live = startVote();
    const manager = { guestId: bea, manages: true };
    expect(Result.isSuccess(request(live, manager, { type: "vote.end" }))).toBe(true);
    expect(take(live, manager, { type: "vote.cancel" }).workshop.vote).toBeNull();
    expect(refusal(live, cai, { type: "vote.cancel" }).detail).toBe("not_starter");
  });

  it("cancels with no results kept, on the board or anywhere", () => {
    let live = startVote();
    live = take(live, bea, { type: "vote.add", noteId: "one" }).workshop;
    const cancelled = take(live, ada, { type: "vote.cancel" });
    expect(cancelled.revealed).toBeUndefined();
    expect(seen(cancelled.workshop, bea).vote).toBeNull();
  });

  it("ends with the timer: started with minutes, or with the timer already running", () => {
    const timed = startVote(3, { minutes: 3 });
    expect(seen(timed, bea)).toMatchObject({
      timer: { remainingMs: 3 * 60_000, running: true },
      vote: { untilTimer: true, status: "open" },
    });
    const voted = take(timed, bea, { type: "vote.add", noteId: "three" }).workshop;
    expect(settleWorkshop(voted, BOARD, NOW + 3 * 60_000 - 1).tell).toBe("none");
    const ended = settleWorkshop(voted, BOARD, NOW + 3 * 60_000);
    expect(seen(ended.workshop, cai, NOW + 3 * 60_000).vote).toMatchObject({
      status: "revealed",
      results: [{ noteId: "three", votes: 1 }],
    });
    expect(ended.revealed?.author).toBe(ada);

    expect(
      refusal(EMPTY_WORKSHOP, ada, {
        type: "vote.start",
        prompt: "",
        perPerson: 3,
        scope: { kind: "board" },
        untilTimer: true,
      }).detail,
    ).toBe("no_timer");
    const running = take(EMPTY_WORKSHOP, bea, { type: "timer.start", minutes: 5 }).workshop;
    const linked = take(running, ada, {
      type: "vote.start",
      prompt: "",
      perPerson: 3,
      scope: { kind: "board" },
      untilTimer: true,
    }).workshop;
    expect(seen(linked, ada).timer?.startedBy).toBe(bea);
    // Stopping the timer leaves the vote on until its starter ends it.
    const stopped = take(linked, bea, { type: "timer.stop" }).workshop;
    expect(seen(stopped, ada).vote?.untilTimer).toBeUndefined();
  });

  it("takes quick votes, but not a flood", () => {
    let live = startVote(10);
    for (let index = 0; index < WORKSHOP_VOTE_LIMIT.count; index++) {
      const type = index % 2 === 0 ? "vote.add" : "vote.remove";
      live = take(live, bea, { type, noteId: "one" }, NOW + index).workshop;
    }
    expect(refusal(live, bea, { type: "vote.add", noteId: "one" }, NOW + 50).reason).toBe(
      "too_fast",
    );
  });
});

describe("who may use the timer and votes", () => {
  it("is only someone who can change the board; others only see them", () => {
    expect(checkAccess("edit", GUEST_BOARD_WORKSHOP_ROUTE)).toBeNull();
    expect(checkAccess("view", GUEST_BOARD_WORKSHOP_ROUTE)?.reason).toBe("view_only");
    expect(checkAccess("link", GUEST_BOARD_WORKSHOP_ROUTE)?.reason).toBe("view_only");
  });
});

/** A workspace board on its object: Ada made it, Grace is on it, and the workspace says Grace's role. */
async function workspaceBoard(roleOf: (account: string) => Promise<string | null>) {
  const share = "share-workshop-0";
  const adaToken = makeSecret(share);
  const graceToken = makeSecret(share);
  const made = createRoom({
    shareId: GuestShareId.make(share),
    threadId: ThreadId.make(`board-${share}`),
    title: undefined,
    inviteHash: "invite-hash",
    maker: { id: ada, name: "Ada", sessionHash: await hashSecret(adaToken) },
    now: NOW_ISO,
  });
  const joined = Result.getOrThrow(
    joinRoom(made, {
      id: bea,
      name: "Grace",
      sessionHash: await hashSecret(graceToken),
      inviteHash: "invite-hash",
      now: NOW_ISO,
    }),
  );
  const room: CloudRoom = {
    ...joined,
    workspaceId: "workspace-1",
    guests: joined.guests.map((guest) =>
      guest.id === bea ? { ...guest, accountId: "account-grace" } : guest,
    ),
    board: { positions: {}, notes: [note("one", 0, { text: "Card one" })] },
  };
  const kept = new Map<string, unknown>([["room", room]]);
  const storage = {
    get: async (key: string | ReadonlyArray<string>) =>
      typeof key === "string"
        ? structuredClone(kept.get(key))
        : new Map(key.flatMap((one) => (kept.has(one) ? [[one, kept.get(one)] as const] : []))),
    put: async (key: string | Record<string, unknown>, value?: unknown) => {
      if (typeof key === "string") kept.set(key, structuredClone(value));
      else for (const [one, item] of Object.entries(key)) kept.set(one, structuredClone(item));
    },
    delete: async (key: string | ReadonlyArray<string>) => {
      for (const one of typeof key === "string" ? [key] : key) kept.delete(one);
    },
    list: async ({ prefix }: { readonly prefix: string }) =>
      new Map([...kept].filter(([key]) => key.startsWith(prefix)).toSorted()),
    getAlarm: async () => null,
    setAlarm: async () => undefined,
  };
  const workspace = { roleOf };
  let ready: Promise<unknown> = Promise.resolve();
  const board = new BoardRoom(
    {
      storage,
      blockConcurrencyWhile: (load: () => Promise<unknown>) => (ready = load()),
    } as never,
    { WORKSPACES: { idFromName: (name: string) => name, get: () => workspace } } as never,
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
  // Only someone with the board open takes part in a vote.
  for (const token of [adaToken, graceToken]) {
    expect((await send(token, STREAM_ROUTE)).status).toBe(200);
  }
  const vote = (token: string, body: GuestWorkshopRequest) =>
    send(token, GUEST_BOARD_WORKSHOP_ROUTE, body);
  expect(
    (
      await vote(adaToken, {
        type: "vote.start",
        prompt: "Which first?",
        perPerson: 3,
        scope: { kind: "board" },
      })
    ).status,
  ).toBe(204);
  expect((await vote(adaToken, { type: "vote.add", noteId: "one" })).status).toBe(204);
  /** The board as its object last saved it. */
  const saved = () => {
    const count = kept.get("room:chunks");
    const chunks = Array.from({ length: Number(count) }, (_, index) => kept.get(`room:${index}`));
    return roomOfChunks(chunks.map(String)).board;
  };
  return { adaToken, graceToken, send, vote, saved };
}

describe("the timer and votes on a board's object", () => {
  it("ends another's vote on the board as it is once the workspace says who may", async () => {
    let asked: () => void = () => undefined;
    const lookingUp = new Promise<void>((resolve) => (asked = resolve));
    let answer: (role: string) => void = () => undefined;
    let held: Promise<string | null> | null = null;
    const { adaToken, graceToken, send, vote, saved } = await workspaceBoard(async () => {
      if (held === null) return "owner";
      asked();
      return held;
    });
    held = new Promise<string | null>((resolve) => (answer = resolve));
    const ending = vote(graceToken, { type: "vote.end" });
    await lookingUp;
    // Ada adds a card while the workspace is asked whether Grace owns it.
    const added = await send(adaToken, GUEST_BOARD_ROUTE, {
      type: "note.put",
      noteId: "two",
      text: "Card two",
      x: 300,
      y: 0,
    });
    expect(added.status).toBe(204);
    answer("owner");
    expect((await ending).status).toBe(204);

    // Results on Ada's vote, and Ada's new card kept: not a copy of the board from before it.
    expect(saved()?.notes.map((card) => [card.id, card.reactions?.length ?? 0])).toEqual([
      ["one", 1],
      ["two", 0],
    ]);
    const deleted = (await (
      await send(adaToken, CLOUD_DELETED_CARDS_ROUTE)
    ).json()) as CloudDeletedCards;
    expect(deleted.groups).toEqual([]);
  });

  it("counts every request to end or cancel a vote, refused ones too", async () => {
    let lookups = 0;
    const { graceToken, vote } = await workspaceBoard(async () => {
      lookups++;
      return "member";
    });
    lookups = 0;
    for (let index = 0; index < WORKSHOP_CONTROL_LIMIT.count; index++) {
      const type = index % 2 === 0 ? "vote.end" : "vote.cancel";
      expect((await vote(graceToken, { type })).status).toBe(403);
    }
    expect((await vote(graceToken, { type: "vote.end" })).status).toBe(429);
    expect(lookups).toBe(WORKSHOP_CONTROL_LIMIT.count);
  });
});
