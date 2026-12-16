import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  type OwnSuggestionItem,
  type OwnSuggestionsEvent,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import type { SuggestionsGenerationInput } from "@t3tools/provider-core/server/textGeneration";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as OwnSuggestions from "./OwnSuggestions.ts";

const threadId = ThreadId.make("thread:room");
const boxThreadId = ThreadId.make("thread:box");
const note = (id: string, text: string): OwnSuggestionItem => ({ id, kind: "note", text });
const reply = {
  suggestions: [{ kind: "task", text: "Book the venue", why: "No date yet.", about: ["n1"] }],
};

/** One person's computer: their thread on a board, its agent, and what a run is handed. */
const world = Effect.fn("world")(function* (
  options: {
    readonly driver?: string;
    readonly generate?: (input: SuggestionsGenerationInput) => Effect.Effect<unknown>;
  } = {},
) {
  const calls: Array<SuggestionsGenerationInput> = [];
  const state = { busy: false, waitsOnPerson: false };
  const busyAsked = yield* Queue.unbounded<ThreadId>();
  const generate =
    options.generate ?? ((_input: SuggestionsGenerationInput) => Effect.succeed(reply));
  const layer = OwnSuggestions.layer.pipe(
    Layer.provide(
      Layer.mock(Orchestrator.OrchestratorV2)({
        getThreadRecords: () =>
          Effect.succeed({
            thread: {
              deletedAt: null,
              modelSelection: { instanceId: ProviderInstanceId.make("mine"), model: "big-model" },
              roomLink: { boxes: { box: boxThreadId } },
            },
          } as never),
        getThreadShell: (id) =>
          Queue.offer(busyAsked, id).pipe(
            Effect.as({
              // The room thread is idle; the person's agent box is what works or waits.
              activeRunId: id === boxThreadId && state.busy ? "run:1" : null,
              pendingRuntimeRequest: id === boxThreadId && state.waitsOnPerson ? {} : null,
            } as never),
          ),
      }),
    ),
    Layer.provide(
      Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
        getInstance: () =>
          Effect.succeed({
            driverKind: ProviderDriverKind.make(options.driver ?? "claudeAgent"),
            textGeneration: {
              generateSuggestions: (input: SuggestionsGenerationInput) => {
                calls.push(input);
                return generate(input);
              },
            },
          } as never),
      }),
    ),
    Layer.provide(
      ServerConfig.ServerConfig.layerTest(process.cwd(), { prefix: "t3code-own-suggestions-" }),
    ),
    Layer.provide(NodeServices.layer),
  );
  return { calls, state, busyAsked, layer };
});

/** Opens the person's switch: what the watch says, as it says it. */
const watching = Effect.fn("watching")(function* () {
  const suggestions = yield* OwnSuggestions.OwnSuggestions;
  const events = yield* Queue.unbounded<OwnSuggestionsEvent>();
  const fiber = yield* Stream.runForEach(suggestions.watch(threadId), (event) =>
    Queue.offer(events, event),
  ).pipe(Effect.forkScoped);
  assert.deepEqual(yield* Queue.take(events), { status: "watching" });
  const wrote = (...items: ReadonlyArray<OwnSuggestionItem>) =>
    suggestions.observe({ threadId, source: "board", items, handled: [] });
  /** One whole run, as the watch tells it: what it suggested. */
  const ran = Effect.gen(function* () {
    assert.equal((yield* Queue.take(events)).status, "thinking");
    const done = yield* Queue.take(events);
    assert.equal(done.status, "watching");
    return done.suggested?.suggestions;
  });
  return { suggestions, events, fiber, wrote, ran };
});

it.effect("reads a burst of the person's edits once, after they leave it alone", () =>
  Effect.gen(function* () {
    const { calls, layer } = yield* world();
    yield* Effect.gen(function* () {
      const { wrote, ran } = yield* watching();
      yield* wrote(note("n1", "Launch par"));
      yield* TestClock.adjust("30 seconds");
      yield* wrote(note("n1", "Launch party in May"));
      yield* TestClock.adjust("30 seconds");
      // A minute after the first edit, but only half of one after the last.
      assert.lengthOf(calls, 0);
      yield* TestClock.adjust("20 seconds");
      const suggested = yield* ran;
      assert.lengthOf(calls, 1);
      assert.deepEqual(calls[0]?.items, [note("n1", "Launch party in May")]);
      // The agent kind's small model, on the person's own agent, in a folder with nothing in it.
      assert.deepEqual(calls[0]?.modelSelection, {
        instanceId: ProviderInstanceId.make("mine"),
        model: "claude-haiku-5-5",
      });
      assert.include(calls[0]?.cwd, "tinkjam-suggest-");
      assert.deepEqual(
        suggested?.map(({ id: _id, ...rest }) => rest),
        [{ kind: "task", text: "Book the venue", why: "No date yet.", about: ["n1"] }],
      );
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("never reads the same writing twice, and reads it again once it changes", () =>
  Effect.gen(function* () {
    const { calls, layer } = yield* world();
    yield* Effect.gen(function* () {
      const { wrote, ran } = yield* watching();
      yield* wrote(note("n1", "Launch party in May"));
      yield* TestClock.adjust("50 seconds");
      yield* ran;
      yield* wrote(note("n1", "Launch party in May"));
      yield* TestClock.adjust("50 seconds");
      yield* wrote(note("n1", "Launch party in June"));
      yield* TestClock.adjust("50 seconds");
      yield* ran;
      assert.deepEqual(
        calls.map((call) => call.items[0]?.text),
        ["Launch party in May", "Launch party in June"],
      );
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("waits while the person's agent works for them or waits on them", () =>
  Effect.gen(function* () {
    const { calls, state, busyAsked, layer } = yield* world();
    yield* Effect.gen(function* () {
      const { wrote, ran } = yield* watching();
      for (const held of ["busy", "waitsOnPerson"] as const) {
        state[held] = true;
        yield* wrote(note("n1", `Launch party, ${held}`));
        yield* TestClock.adjust("50 seconds");
        // Both the board's own thread and the person's agent box were looked at.
        assert.deepEqual(yield* Queue.take(busyAsked), threadId);
        assert.deepEqual(yield* Queue.take(busyAsked), boxThreadId);
        assert.lengthOf(calls, 0);
        state[held] = false;
      }
      // Their next edit is read: nothing was dropped for good.
      yield* wrote(note("n1", "Launch party, free"));
      yield* TestClock.adjust("50 seconds");
      yield* ran;
      assert.deepEqual(
        calls.map((call) => call.items[0]?.text),
        ["Launch party, free"],
      );
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("starts at most six runs an hour and says when the next may start", () =>
  Effect.gen(function* () {
    const { calls, layer } = yield* world();
    yield* Effect.gen(function* () {
      const { wrote, ran, events } = yield* watching();
      for (let run = 1; run <= OwnSuggestions.OWN_SUGGESTIONS_RUNS_PER_HOUR; run++) {
        yield* wrote(note("n1", `Draft ${run}`));
        yield* TestClock.adjust("50 seconds");
        yield* ran;
      }
      yield* wrote(note("n1", "Draft 7"));
      yield* TestClock.adjust("50 seconds");
      // The first run started 50 seconds in, so the hour it counts in ends an hour after that.
      const limited = yield* Queue.take(events);
      assert.equal(limited.status, "limit");
      assert.equal(limited.until, "1970-01-01T01:00:50.000Z");
      assert.lengthOf(calls, 6);
      yield* TestClock.adjust("1 hour");
      yield* wrote(note("n1", "Draft 8"));
      yield* TestClock.adjust("50 seconds");
      yield* ran;
      assert.equal(calls.at(-1)?.items[0]?.text, "Draft 8");
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("does nothing once the switch is off, and stops a run on its way", () =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const stopped = yield* Deferred.make<void>();
    const { calls, layer } = yield* world({
      generate: () =>
        Deferred.succeed(started, undefined).pipe(
          Effect.andThen(Effect.never),
          Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
        ),
    });
    yield* Effect.gen(function* () {
      const { wrote, fiber, suggestions } = yield* watching();
      yield* wrote(note("n1", "Launch party in May"));
      yield* TestClock.adjust("50 seconds");
      yield* Deferred.await(started);
      yield* Fiber.interrupt(fiber);
      yield* Deferred.await(stopped);
      // Nobody watches now: their writing is not kept and no wait starts.
      yield* suggestions.observe({
        threadId,
        source: "board",
        items: [note("n1", "Launch party in June")],
      });
      yield* TestClock.adjust("2 minutes");
      assert.lengthOf(calls, 1);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("reads a second source of the person's own writing alongside the board", () =>
  Effect.gen(function* () {
    const { calls, layer } = yield* world();
    yield* Effect.gen(function* () {
      const { wrote, ran, suggestions } = yield* watching();
      yield* wrote(note("n1", "Launch party in May"));
      yield* suggestions.observe({
        threadId,
        source: "meetings",
        items: [note("m1", "I said I would call the caterer")],
      });
      yield* TestClock.adjust("50 seconds");
      yield* ran;
      assert.deepEqual(
        calls[0]?.items.map((item) => item.id),
        ["n1", "m1"],
      );
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("shows nothing of a reply that is not suggestions, and keeps watching", () =>
  Effect.gen(function* () {
    const { layer } = yield* world({
      generate: () => Effect.succeed({ suggestions: [{ kind: "shell", text: "rm -rf /" }] }),
    });
    yield* Effect.gen(function* () {
      const { wrote, ran } = yield* watching();
      yield* wrote(note("n1", "Launch party in May"));
      yield* TestClock.adjust("50 seconds");
      assert.deepEqual(yield* ran, []);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("is not offered on an agent kind that cannot run with every tool off", () =>
  Effect.gen(function* () {
    const { calls, layer } = yield* world({ driver: "cursor" });
    yield* Effect.gen(function* () {
      const suggestions = yield* OwnSuggestions.OwnSuggestions;
      const events = yield* Queue.unbounded<OwnSuggestionsEvent>();
      yield* Stream.runForEach(suggestions.watch(threadId), (event) =>
        Queue.offer(events, event),
      ).pipe(Effect.forkScoped);
      assert.deepEqual(yield* Queue.take(events), { status: "unavailable" });
      yield* suggestions.observe({ threadId, source: "board", items: [note("n1", "Plan")] });
      yield* TestClock.adjust("50 seconds");
      assert.deepEqual(yield* Queue.take(events), { status: "unavailable" });
      assert.lengthOf(calls, 0);
    }).pipe(Effect.provide(layer));
  }),
);
