import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  type BoardVoiceEvent,
  type BoardVoiceSayInput,
  GuestShareId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import type { ProviderInstance, ProviderTextSession } from "@t3tools/provider-core/server/driver";
import { ProviderTextSessionError } from "@t3tools/provider-core/server/errors";
import { defaultTextGenerationModel } from "@t3tools/shared/serverSettings";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as BoardVoice from "./BoardVoice.ts";
import * as SharedRoomLink from "./SharedRoomLink.ts";

const driver = ProviderDriverKind.make("claudeAgent");
const instanceId = ProviderInstanceId.make("claude");
const model = defaultTextGenerationModel(driver);
const startInput = { host: "board.test", shareId: GuestShareId.make("share"), boxId: "box" };
const spoken = (text: string) => `${JSON.stringify({ a: "say", t: text })}\n`;
const said = (message: string) => /SAID: (.*)$/.exec(message)?.[1] ?? "";

const sayInput = (sessionId: string, text: string): BoardVoiceSayInput => ({
  sessionId,
  clauseId: text,
  text,
  selected: [],
  view: { x: 0, y: 0, w: 1_600, h: 900 },
  board: [],
});

/** The service over one signed-in agent whose model answers each sentence with `reply`. */
function world(
  reply: (sentence: string) => ReturnType<ProviderTextSession["send"]>,
  warmUp: ReturnType<ProviderTextSession["send"]> = Stream.empty,
) {
  const log: Array<string> = [];
  const session: ProviderTextSession = {
    send: (message) => {
      const sentence = said(message);
      if (sentence === "" || sentence.startsWith("(nothing yet")) return warmUp;
      log.push(`model reads ${sentence}`);
      return reply(sentence);
    },
    interrupt: Effect.void,
  };
  const instance = {
    instanceId,
    driverKind: driver,
    continuationIdentity: { driverKind: driver, continuationKey: "claude:test" },
    displayName: "Claude",
    enabled: true,
    snapshot: {
      getSnapshot: Effect.succeed({
        version: "9.0.0",
        auth: { status: "authenticated" },
        models: [{ slug: model, name: "Small" }],
      }),
    } as unknown as ProviderInstance["snapshot"],
    orchestrationAdapter: {} as ProviderInstance["orchestrationAdapter"],
    textGeneration: {} as ProviderInstance["textGeneration"],
    openTextSession: () =>
      Effect.acquireRelease(Effect.succeed(session), () =>
        Effect.sync(() => {
          log.push("model closed");
        }),
      ),
  } satisfies ProviderInstance;
  const layer = BoardVoice.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(SharedRoomLink.SharedRoomLink)({
          boxAgent: () =>
            Effect.succeed({
              threadId: ThreadId.make("room"),
              modelSelection: { instanceId, model },
            }),
          changeBoard: (_thread, { change }) =>
            Effect.sync(() => {
              log.push("board changed");
              return {
                done: ["new"],
                refused: [],
                ...("add" in change && change.at !== undefined
                  ? { placed: [{ id: "new", ...change.at }] }
                  : {}),
              };
            }),
        }),
        Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
          getInstance: () => Effect.succeed(instance),
        }),
        NodeCrypto.layer,
      ),
    ),
  );
  /** Says one sentence, noting its events in the log as they come. */
  const say = (voice: BoardVoice.BoardVoice["Service"], sessionId: string, text: string) =>
    voice.say(sayInput(sessionId, text)).pipe(
      Stream.runForEach((event: BoardVoiceEvent) =>
        Effect.sync(() => {
          log.push(
            `${text}: ${event.type}${event.type === "end" && event.stopped === true ? " stopped" : ""}${event.type === "error" ? ` ${event.reason}` : ""}`,
          );
        }),
      ),
    );
  return { log, layer, say };
}

const started = Effect.gen(function* () {
  const voice = yield* BoardVoice.BoardVoice;
  const result = yield* voice.start(startInput);
  assert.strictEqual(result.status, "ready");
  return { voice, sessionId: result.sessionId ?? "" };
});

it.effect("acts on one sentence at a time: the next waits for the one running to end", () =>
  Effect.gen(function* () {
    const reading = yield* Deferred.make<void>();
    const finish = yield* Deferred.make<void>();
    const { log, layer, say } = world((sentence) =>
      sentence === "first"
        ? Stream.fromEffect(
            Deferred.succeed(reading, undefined).pipe(
              Effect.andThen(Deferred.await(finish)),
              Effect.as(spoken("one")),
            ),
          )
        : Stream.make(spoken("two")),
    );
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      const first = yield* Effect.forkChild(say(voice, sessionId, "first"));
      yield* Deferred.await(reading);
      const second = yield* Effect.forkChild(say(voice, sessionId, "second"));
      yield* Deferred.succeed(finish, undefined);
      yield* Fiber.join(first);
      yield* Fiber.join(second);
    }).pipe(Effect.provide(layer));
    assert.deepStrictEqual(log.slice(0, 6), [
      "model reads first",
      "first: say",
      "first: end",
      "model reads second",
      "second: say",
      "second: end",
    ]);
  }),
);

it.effect("Stop ends the sentence running now, keeps what it did, and takes the next one", () =>
  Effect.gen(function* () {
    const aimed = yield* Deferred.make<void>();
    const added = yield* Deferred.make<void>();
    const { log, layer, say } = world((sentence) =>
      sentence === "long"
        ? Stream.concat(Stream.make(`${JSON.stringify({ a: "note", t: "One" })}\n`), Stream.never)
        : Stream.make(spoken("after")),
    );
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      const long = yield* Effect.forkChild(
        voice.say(sayInput(sessionId, "long")).pipe(
          Stream.runForEach((event) =>
            Effect.suspend(() => {
              log.push(
                `long: ${event.type}${event.type === "end" && event.stopped === true ? " stopped" : ""}`,
              );
              return event.type === "target"
                ? Deferred.succeed(aimed, undefined)
                : event.type === "done"
                  ? Deferred.succeed(added, undefined)
                  : Effect.void;
            }),
          ),
        ),
      );
      // The change waits for the pointer's head start.
      yield* Deferred.await(aimed);
      yield* TestClock.adjust(Duration.seconds(1));
      yield* Deferred.await(added);
      yield* voice.stop({ sessionId });
      yield* Fiber.join(long);
      yield* say(voice, sessionId, "next");
    }).pipe(Effect.provide(layer));
    assert.deepStrictEqual(log.slice(0, 8), [
      "model reads long",
      "long: target",
      "board changed",
      "long: done",
      "long: end stopped",
      "model reads next",
      "next: say",
      "next: end",
    ]);
  }),
);

it.effect("closes a session five minutes after it was last spoken to, and its model with it", () =>
  Effect.gen(function* () {
    const { log, layer, say } = world(() => Stream.make(spoken("yes")));
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      yield* TestClock.adjust(Duration.minutes(4));
      yield* say(voice, sessionId, "still there");
      // Four minutes after that sentence, eight after the start: spoken to, so kept.
      yield* TestClock.adjust(Duration.minutes(4));
      assert.deepStrictEqual(log, [
        "model reads still there",
        "still there: say",
        "still there: end",
      ]);
      yield* TestClock.adjust(Duration.minutes(2));
      yield* say(voice, sessionId, "gone");
      assert.deepStrictEqual(log.slice(3), ["model closed", "gone: error no_session", "gone: end"]);
      // Switching on again warms a new one.
      const again = yield* voice.start(startInput);
      assert.strictEqual(again.status, "ready");
      assert.notStrictEqual(again.sessionId, sessionId);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("closes a session whose page went away in the middle of a sentence", () =>
  Effect.gen(function* () {
    const reading = yield* Deferred.make<void>();
    const { log, layer, say } = world(() =>
      Stream.fromEffect(Deferred.succeed(reading, undefined)).pipe(
        Stream.flatMap(() => Stream.never),
      ),
    );
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      const long = yield* Effect.forkChild(say(voice, sessionId, "long"));
      yield* Deferred.await(reading);
      yield* Fiber.interrupt(long);
      yield* TestClock.adjust(Duration.minutes(6));
      assert.deepStrictEqual(log, ["model reads long", "model closed"]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("gives the next sentence a fresh model when the model's answer failed", () =>
  Effect.gen(function* () {
    const { log, layer, say } = world((sentence) =>
      sentence === "broken"
        ? Stream.fail(new ProviderTextSessionError({ reason: "closed" }))
        : Stream.make(spoken("yes")),
    );
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      yield* say(voice, sessionId, "broken");
      yield* say(voice, sessionId, "again");
      // The model that failed was closed, and the same session answered with another.
      assert.deepStrictEqual(
        log.filter((entry) => entry !== "model closed"),
        [
          "model reads broken",
          "broken: error model_failed",
          "broken: end",
          "model reads again",
          "again: say",
          "again: end",
        ],
      );
      assert.strictEqual(log.filter((entry) => entry === "model closed").length, 1);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("gives up on a sentence whose model says nothing for three minutes", () =>
  Effect.gen(function* () {
    const reading = yield* Deferred.make<void>();
    const { log, layer, say } = world((sentence) =>
      sentence === "silent"
        ? Stream.fromEffect(Deferred.succeed(reading, undefined)).pipe(
            Stream.flatMap(() => Stream.never),
          )
        : Stream.make(spoken("yes")),
    );
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      const silent = yield* Effect.forkChild(say(voice, sessionId, "silent"));
      yield* Deferred.await(reading);
      yield* TestClock.adjust(Duration.minutes(2));
      assert.deepStrictEqual(log, ["model reads silent"]);
      yield* TestClock.adjust(Duration.minutes(1));
      yield* Fiber.join(silent);
      // Not a Stop: the person is told, and the next sentence is answered by a fresh model.
      yield* say(voice, sessionId, "next");
      assert.deepStrictEqual(
        log.filter((entry) => entry !== "model closed"),
        [
          "model reads silent",
          "silent: error model_failed",
          "silent: end",
          "model reads next",
          "next: say",
          "next: end",
        ],
      );
      assert.strictEqual(log.filter((entry) => entry === "model closed").length, 1);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("gives up on a sentence whose model never finishes starting", () =>
  Effect.gen(function* () {
    const { log, layer, say } = world(() => Stream.make(spoken("yes")), Stream.never);
    yield* Effect.gen(function* () {
      const { voice, sessionId } = yield* started;
      const first = yield* Effect.forkChild(say(voice, sessionId, "first"));
      // The sentence may start waiting on either side of the first three minutes.
      yield* TestClock.adjust(Duration.minutes(3));
      yield* TestClock.adjust(Duration.minutes(3));
      yield* Fiber.join(first);
      assert.deepStrictEqual(log, ["model closed", "first: error model_failed", "first: end"]);
      // Switching on again warms a new one.
      const again = yield* voice.start(startInput);
      assert.notStrictEqual(again.sessionId, sessionId);
    }).pipe(Effect.provide(layer));
  }),
);
