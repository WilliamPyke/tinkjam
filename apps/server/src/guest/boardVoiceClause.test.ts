import { assert, it } from "@effect/vitest";
import {
  type BoardVoiceCard,
  type BoardVoiceEvent,
  type BoardVoiceSayInput,
  type RoomBoardAgentArrangeInput,
  type RoomBoardAgentArrangeResult,
  type RoomBoardAgentResult,
  SharedThreadJoinError,
} from "@t3tools/contracts";
import { ProviderTextSessionError } from "@t3tools/provider-core/server/errors";
import { boardVoiceNames } from "@t3tools/shared/boardVoice";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  type BoardVoiceClauseDeps,
  type BoardVoiceMemory,
  runBoardVoiceClause,
} from "./boardVoiceClause.ts";
import type { BoardEdit } from "./SharedRoomLink.ts";

const card = (id: string, over: Partial<BoardVoiceCard> = {}): BoardVoiceCard => ({
  id,
  kind: "note",
  text: id,
  x: 0,
  y: 0,
  w: 200,
  h: 140,
  by: "me",
  ...over,
});

const memoryOf = (): BoardVoiceMemory => ({
  names: boardVoiceNames(),
  told: undefined,
  last: [],
  pending: new Map(),
  made: new Map(),
});

const sayOf = (board: ReadonlyArray<BoardVoiceCard>, over: Partial<BoardVoiceSayInput> = {}) =>
  ({
    sessionId: "s",
    clauseId: "k",
    text: "said",
    selected: [],
    view: { x: 0, y: 0, w: 1_600, h: 900 },
    board: [...board],
    ...over,
  }) satisfies BoardVoiceSayInput;

const updated = (change: BoardEdit): RoomBoardAgentResult => ({
  done: "update" in change ? change.update.changes.map((one) => one.id) : [],
  refused: [],
});

/** A clause run against a model that writes `chunks` and a board that answers `change`. */
function world(options: {
  readonly chunks: ReadonlyArray<string>;
  readonly reply?: BoardVoiceClauseDeps["reply"];
  readonly change?: (
    change: BoardEdit,
    made: number,
  ) => Effect.Effect<RoomBoardAgentResult, SharedThreadJoinError>;
  readonly arrange?: (input: RoomBoardAgentArrangeInput) => RoomBoardAgentArrangeResult;
  readonly onEvent?: (event: BoardVoiceEvent) => Effect.Effect<void>;
}) {
  /** Everything in the order it happened: what the page was told and what the board was sent. */
  const log: Array<string> = [];
  const events: Array<BoardVoiceEvent> = [];
  const posts: Array<BoardEdit> = [];
  const arranges: Array<RoomBoardAgentArrangeInput> = [];
  const messages: Array<string> = [];
  let stops = 0;
  let made = 0;
  const deps: BoardVoiceClauseDeps = {
    reply: (message) => {
      messages.push(message);
      return options.reply?.(message) ?? Stream.fromIterable(options.chunks);
    },
    stopReply: Effect.sync(() => {
      stops += 1;
    }),
    change: (change) =>
      Effect.suspend(() => {
        posts.push(change);
        log.push("post");
        made += 1;
        return (
          options.change?.(change, made) ??
          Effect.succeed(
            "add" in change
              ? {
                  done: [`new${made}`],
                  refused: [],
                  ...("at" in change && change.at !== undefined
                    ? { placed: [{ id: `new${made}`, ...change.at }] }
                    : {}),
                }
              : updated(change),
          )
        );
      }),
    arrange: (input) =>
      Effect.sync(() => {
        arranges.push(input);
        log.push("arrange");
        return options.arrange?.(input) ?? { moved: [], renamed: [], refused: [] };
      }),
    emit: (event) =>
      Effect.suspend(() => {
        events.push(event);
        log.push(event.type);
        return options.onEvent?.(event) ?? Effect.void;
      }),
    now: Effect.succeed(1_000),
    turnId: "voice:1",
  };
  return { deps, log, events, posts, arranges, messages, stops: () => stops };
}

const lines = (...actions: ReadonlyArray<object>) =>
  actions.map((action) => `${JSON.stringify(action)}\n`);

it.effect("says where each card will land, adds it there, then says it is done", () =>
  Effect.gen(function* () {
    const memory = memoryOf();
    const { deps, log, events, posts } = world({
      chunks: lines(
        { a: "note", t: "Pricing" },
        { a: "note", t: "Onboarding" },
        { a: "note", t: "Churn" },
      ),
    });
    yield* runBoardVoiceClause(
      sayOf([card("there", { x: 400, y: 200 })], { pointer: { x: 400, y: 200 } }),
      memory,
      deps,
    );
    assert.deepStrictEqual(log, [
      ...Array.from({ length: 3 }, () => ["target", "post", "done"]).flat(),
      "end",
    ]);
    const targets = events.flatMap((event) => (event.type === "target" ? [event] : []));
    const spots: ReadonlyArray<unknown> = posts.map((post) => ("at" in post ? post.at : undefined));
    assert.deepStrictEqual(
      targets.map((event) => ({ x: event.x, y: event.y })),
      spots,
    );
    // Rightwards from the pointer, past the card under it and past each other.
    assert.deepStrictEqual(spots, [
      { x: 624, y: 200 },
      { x: 840, y: 200 },
      { x: 1_056, y: 200 },
    ]);
    assert.deepStrictEqual(events.at(-1), {
      type: "end",
      clauseId: "k",
      turnId: "voice:1",
      changed: 3,
      ms: { firstText: 0, firstLine: 0, firstChange: 0, total: 0 },
    });
    assert.deepStrictEqual(memory.last, ["new1", "new2", "new3"]);
    assert.deepStrictEqual([...memory.pending.keys()], ["new1", "new2", "new3"]);
  }),
);

it.effect("acts on a line before the rest of the answer is written", () =>
  Effect.gen(function* () {
    const added = yield* Deferred.make<void>();
    const { deps, events } = world({
      chunks: [],
      reply: () =>
        Stream.concat(Stream.fromIterable(lines({ a: "note", t: "Pricing" })), Stream.never),
      onEvent: (event) =>
        event.type === "done" ? Deferred.succeed(added, undefined) : Effect.void,
    });
    const fiber = yield* Effect.forkChild(runBoardVoiceClause(sayOf([]), memoryOf(), deps));
    yield* Deferred.await(added);
    // Stopped mid-answer: what was done stays undoable, and the page is told it was stopped.
    yield* Fiber.interrupt(fiber);
    assert.deepStrictEqual(events.at(-1), {
      type: "end",
      clauseId: "k",
      turnId: "voice:1",
      changed: 1,
      stopped: true,
      ms: { firstText: 0, firstLine: 0, firstChange: 0, total: 0 },
    });
  }),
);

it.effect("drops lines about cards the model made up or the person's page does not show", () =>
  Effect.gen(function* () {
    const memory = memoryOf();
    const board = [card("mine"), card("box", { kind: "thread" })];
    for (const one of board) memory.names.name(one.id);
    const { deps, log, events } = world({
      chunks: lines(
        { a: "edit", id: "c9", t: "Hacked" },
        { a: "link", from: "c1", to: "c9" },
        { a: "del", ids: ["c9", "c2", "not-a-name"] },
        { a: "color", ids: ["c7"], c: "yellow" },
        { a: "move", ids: ["c9"] },
        { a: "into", ids: ["c2"], in: "Risks" },
        { a: "del", ids: ["c1", "c2"] },
      ),
    });
    yield* runBoardVoiceClause(sayOf(board), memory, deps);
    // Only the last line names a card that is there, and an agent's box is never deleted.
    assert.deepStrictEqual(log, ["edit", "end"]);
    assert.deepStrictEqual(events[0], {
      type: "edit",
      clauseId: "k",
      edit: { do: "delete", ids: ["mine"] },
    });
    assert.deepStrictEqual(events.at(-1), {
      type: "end",
      clauseId: "k",
      changed: 0,
      ms: { firstText: 0, firstLine: 0, total: 0 },
    });
  }),
);

it.effect("a question or a hand-off ends the answer: nothing after it is done", () =>
  Effect.gen(function* () {
    for (const [action, type] of [
      [{ a: "ask", t: "Which one?" }, "ask"],
      [{ a: "hand", t: "Make a deck about pricing" }, "handoff"],
    ] as const) {
      const { deps, log, stops } = world({ chunks: lines(action, { a: "note", t: "Extra" }) });
      yield* runBoardVoiceClause(sayOf([]), memoryOf(), deps);
      assert.deepStrictEqual(log, [type, "end"]);
      assert.strictEqual(stops(), 1);
    }
  }),
);

it.effect("uses a name the model gave a new card, and a section it just made", () =>
  Effect.gen(function* () {
    const { deps, posts, events } = world({
      chunks: lines(
        { a: "note", t: "Cause", r: "a" },
        { a: "note", t: "Effect", r: "b" },
        { a: "link", from: "a", to: "b", l: "leads to" },
        { a: "note", t: "Risk one", in: "Risks" },
        { a: "note", t: "Risk two", in: "risks" },
      ),
      change: (change, made) =>
        Effect.succeed(
          "add" in change
            ? {
                done: [`new${made}`],
                refused: [],
                ...(change.add.section === "Risks" && change.at !== undefined
                  ? { sections: [{ id: "sec", title: "Risks" }] }
                  : {}),
                placed: [],
              }
            : updated(change),
        ),
    });
    yield* runBoardVoiceClause(sayOf([]), memoryOf(), deps);
    assert.deepStrictEqual(posts[2], {
      update: { changes: [{ id: "new1", lineTo: "new2", lineLabel: "leads to" }] },
    });
    // The second card of a new section goes into that section by its id, with no place of its own.
    assert.deepStrictEqual(posts[4], { add: { cards: [{ text: "Risk two" }], section: "sec" } });
    assert.deepStrictEqual(
      events.flatMap((event) => (event.type === "done" ? [`${event.change}:${event.ids}`] : [])),
      ["add:new1", "add:new2", "connect:new1,new2", "section:sec", "add:new4", "add:new5"],
    );
  }),
);

it.effect("moves a card to where it said, on a board host that does not place cards yet", () =>
  Effect.gen(function* () {
    const { deps, log, arranges } = world({
      chunks: lines({ a: "note", t: "Pricing" }),
      change: () => Effect.succeed({ done: ["new1"], refused: [] }),
      arrange: (input) => ({
        moved: input.ops.flatMap((op) =>
          op.do === "move" ? [{ id: op.card, x: op.x, y: op.y, w: 200, h: 140 }] : [],
        ),
        renamed: [],
        refused: [],
      }),
    });
    yield* runBoardVoiceClause(sayOf([]), memoryOf(), deps);
    assert.deepStrictEqual(log, ["target", "post", "arrange", "done", "end"]);
    assert.deepStrictEqual(arranges, [{ ops: [{ do: "move", card: "new1", x: 400, y: 225 }] }]);
  }),
);

it.effect("says why it stopped, and still ends", () =>
  Effect.gen(function* () {
    const cases = [
      [
        "too_fast",
        world({
          chunks: lines({ a: "note", t: "One" }, { a: "note", t: "Two" }),
          change: () => Effect.fail(new SharedThreadJoinError({ reason: "too_fast" })),
        }),
      ],
      ["model_failed", world({ chunks: ["I cannot help with that.\n"] })],
      [
        "signed_out",
        world({
          chunks: [],
          reply: () => Stream.fail(new ProviderTextSessionError({ reason: "signed_out" })),
        }),
      ],
    ] as const;
    for (const [reason, { deps, events, posts }] of cases) {
      yield* runBoardVoiceClause(sayOf([]), memoryOf(), deps);
      assert.deepStrictEqual(
        events.map((event) => (event.type === "error" ? event.reason : event.type)),
        reason === "too_fast" ? ["target", reason, "end"] : [reason, "end"],
      );
      assert.isAtMost(posts.length, 1);
    }
  }),
);

it.effect("gives the model the board once, and a card it added before the page shows it", () =>
  Effect.gen(function* () {
    const memory = memoryOf();
    const first = world({ chunks: lines({ a: "note", t: "Pricing" }) });
    yield* runBoardVoiceClause(sayOf([card("mine", { text: "Mine" })]), memory, first.deps);
    const second = world({ chunks: lines({ a: "color", ids: ["c2"], c: "yellow" }) });
    yield* runBoardVoiceClause(sayOf([card("mine", { text: "Mine" })]), memory, second.deps);
    assert.include(first.messages[0], 'BOARD:\nc1 note "Mine"');
    assert.include(second.messages[0], 'BOARD CHANGES (new or changed):\nc2 note "Pricing"');
    assert.include(second.messages[0], "LAST: c2");
    assert.deepStrictEqual(second.events[0], {
      type: "edit",
      clauseId: "k",
      edit: { do: "color", ids: ["new1"], color: "yellow" },
    });
  }),
);

it.effect("tells the model once that a card it made was taken back before it said more", () =>
  Effect.gen(function* () {
    const memory = memoryOf();
    const mine = [card("mine", { text: "Mine" })];
    const first = world({ chunks: lines({ a: "note", t: "Pricing" }) });
    yield* runBoardVoiceClause(sayOf(mine), memory, first.deps);
    // Still on its way to the page, for all this computer knows.
    const soon = world({ chunks: lines({ a: "ok" }) });
    yield* runBoardVoiceClause(sayOf(mine), memory, soon.deps);
    assert.notInclude(soon.messages[0], "TAKEN BACK");
    const later = world({ chunks: lines({ a: "ok" }) });
    const after = { ...later.deps, now: Effect.succeed(10_000) };
    yield* runBoardVoiceClause(sayOf(mine), memory, after);
    assert.include(later.messages[0], 'TAKEN BACK: "Pricing"\n');
    assert.notInclude(later.messages[0], "LAST:");
    yield* runBoardVoiceClause(sayOf(mine), memory, after);
    assert.notInclude(later.messages[1], "TAKEN BACK");
  }),
);

it.effect("renames a section through the board's own rename, and says cards by their words", () =>
  Effect.gen(function* () {
    const memory = memoryOf();
    const board = [
      card("sec", { kind: "section", text: "Risks" }),
      card("mine", { text: "Pricing" }),
    ];
    for (const one of board) memory.names.name(one.id);
    const { deps, posts, arranges, events } = world({
      chunks: lines(
        { a: "edit", id: "c1", t: "Open questions" },
        { a: "hand", t: "Make a deck about c1 and c2, not c77" },
      ),
      arrange: () => ({
        moved: [],
        renamed: [{ id: "sec", title: "Open questions" }],
        refused: [],
      }),
    });
    yield* runBoardVoiceClause(sayOf(board), memory, deps);
    assert.deepStrictEqual(posts, []);
    assert.deepStrictEqual(arranges, [
      { ops: [{ do: "rename", card: "sec", title: "Open questions" }] },
    ]);
    assert.deepStrictEqual(
      events.flatMap((event) => (event.type === "handoff" ? [event.prompt] : [])),
      ['Make a deck about "Open questions" and "Pricing", not c77'],
    );
  }),
);

it.effect("says where a long line will act while it is still being written, and only once", () =>
  Effect.gen(function* () {
    const aimed = yield* Deferred.make<void>();
    const rest = yield* Deferred.make<void>();
    const memory = memoryOf();
    const name = memory.names.name("mine");
    const { deps, log, events } = world({
      chunks: [],
      reply: () =>
        Stream.concat(
          Stream.make(`{"a":"edit","id":"${name}","t":"A long sum`),
          Stream.fromEffect(Deferred.await(rest).pipe(Effect.as('mary"}\n{"a":"note","t":"x"}\n'))),
        ),
      onEvent: (event) =>
        event.type === "target" ? Deferred.succeed(aimed, undefined) : Effect.void,
    });
    const fiber = yield* Effect.forkChild(runBoardVoiceClause(sayOf([card("mine")]), memory, deps));
    yield* Deferred.await(aimed);
    assert.deepStrictEqual(events, [{ type: "target", clauseId: "k", change: "edit", id: "mine" }]);
    yield* Deferred.succeed(rest, undefined);
    yield* Fiber.join(fiber);
    assert.deepStrictEqual(log, ["target", "post", "done", "target", "post", "done", "end"]);
  }),
);

it.effect("gives the pointer its head start: a change waits until that long after its target", () =>
  Effect.gen(function* () {
    const aimed = yield* Deferred.make<void>();
    const { deps, log } = world({
      chunks: lines({ a: "note", t: "Pricing" }),
      onEvent: (event) =>
        event.type === "target" ? Deferred.succeed(aimed, undefined) : Effect.void,
    });
    const fiber = yield* Effect.forkChild(
      runBoardVoiceClause(sayOf([]), memoryOf(), {
        ...deps,
        now: Clock.currentTimeMillis,
        leadMs: 140,
      }),
    );
    yield* Deferred.await(aimed);
    yield* TestClock.adjust(139);
    assert.deepStrictEqual(log, ["target"]);
    yield* TestClock.adjust(1);
    yield* Fiber.join(fiber);
    assert.deepStrictEqual(log, ["target", "post", "done", "end"]);
  }),
);

it.effect("starts a new row at the edge of what the person sees, and keeps off a section", () =>
  Effect.gen(function* () {
    const { deps, posts, events } = world({
      chunks: lines({ a: "note", t: "One" }, { a: "note", t: "Two" }, { a: "note", t: "Three" }),
    });
    const section = card("risks", { kind: "section", x: 700, y: 0, w: 400, h: 400 });
    // A page too narrow to go on past the section, and one wide enough, where that is a long way.
    for (const w of [1_000, 3_000]) {
      posts.length = 0;
      yield* runBoardVoiceClause(
        sayOf([section], { view: { x: 0, y: 0, w, h: 900 }, pointer: { x: 250, y: 225 } }),
        memoryOf(),
        deps,
      );
      // The third would sit on the section: it goes under the first instead.
      assert.deepStrictEqual(
        posts.map((post) => ("at" in post ? post.at : undefined)),
        [
          { x: 250, y: 225 },
          { x: 466, y: 225 },
          { x: 250, y: 393 },
        ],
      );
    }
    // Zoomed in with a section filling the page: beside it, not a long way down past the rest.
    const page = { x: 100, y: 100, w: 600, h: 400 };
    const filling = card("big", { kind: "section", x: 0, y: 0, w: 800, h: 600 });
    const below = card("below", { kind: "section", x: 0, y: 700, w: 800, h: 1_000 });
    events.length = 0;
    yield* runBoardVoiceClause(sayOf([filling, below], { view: page }), memoryOf(), {
      ...deps,
      reply: () => Stream.fromIterable(lines({ a: "sec", t: "Days" })),
    });
    assert.deepInclude(events[0], { type: "target", change: "section", x: 824, y: 200 });
    // Pointing into the section is asking for it there.
    posts.length = 0;
    yield* runBoardVoiceClause(sayOf([section], { pointer: { x: 760, y: 60 } }), memoryOf(), {
      ...deps,
      reply: () => Stream.fromIterable(lines({ a: "note", t: "Inside" })),
    });
    assert.deepStrictEqual(
      posts.map((post) => ("at" in post ? post.at : undefined)),
      [{ x: 760, y: 60 }],
    );
  }),
);
