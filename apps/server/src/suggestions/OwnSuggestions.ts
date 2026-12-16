import {
  OWN_SUGGESTION_HANDLED_MAX,
  OWN_SUGGESTION_INPUT_MAX_CHARS,
  OWN_SUGGESTION_INPUT_MAX_ITEMS,
  type OwnSuggestionItem,
  type OwnSuggestionsEvent,
  type ThreadId,
} from "@t3tools/contracts";
import {
  ownSuggestionItemsHash,
  ownSuggestionsOfReply,
  ownSuggestionsOffered,
} from "@t3tools/shared/ownSuggestions";
import { defaultTextGenerationModel } from "@t3tools/shared/serverSettings";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { threadRoomOf } from "../orchestration-v2/GuestShareDecider.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import { DEV_REPLAY_INSTANCE_ID } from "../provider/ProviderInstanceRegistryHydration.ts";

/** How long a person must leave their writing alone before a run reads it. */
const OWN_SUGGESTIONS_QUIET = Duration.seconds(50);
/** The most runs one person's writing on one board starts in any hour. */
export const OWN_SUGGESTIONS_RUNS_PER_HOUR = 6;
const HOUR_MS = 60 * 60_000;

/**
 * One person's own writing, from one place they write. The board in their browser is the first
 * source; a second one, such as their own meeting notes on this computer, reports the same way
 * under its own `source` name and is read alongside it.
 */
export interface OwnWritingObservation {
  readonly threadId: ThreadId;
  readonly source: string;
  readonly items: ReadonlyArray<OwnSuggestionItem>;
  /** Suggestions the person already added or dismissed. Absent keeps what the last one said. */
  readonly handled?: ReadonlyArray<string> | undefined;
}

interface Watcher {
  readonly changes: PubSub.PubSub<OwnSuggestionsEvent>;
  subscribers: number;
  /** What a stream that opens now is told first. */
  last: OwnSuggestionsEvent;
  readonly sources: Map<string, ReadonlyArray<OwnSuggestionItem>>;
  handled: ReadonlyArray<string>;
  /** The writing the last run read, so the same writing never starts a second one. */
  sent: string | undefined;
  /** When each run of the last hour started. */
  runs: ReadonlyArray<number>;
}

/**
 * Suggests what a person could do next from their own writing, on their own agent, while a
 * stream of `watch` is open for the thread their agent on a board runs from. It only suggests:
 * the run has no tools, and nothing it writes is acted on here.
 */
export class OwnSuggestions extends Context.Service<
  OwnSuggestions,
  {
    /**
     * The suggestions for one thread's person, for as long as the stream is read. Nothing runs
     * for a thread with no open stream, and closing the last one stops a run on its way.
     */
    readonly watch: (threadId: ThreadId) => Stream.Stream<OwnSuggestionsEvent>;
    /**
     * The person's own writing changed. A run reads it once they leave it alone, unless the same
     * writing was read before, their agent is busy or waits on them, or the hour's runs are used.
     * Does nothing for a thread nobody watches.
     */
    readonly observe: (observation: OwnWritingObservation) => Effect.Effect<void>;
  }
>()("t3/suggestions/OwnSuggestions") {}

/**
 * What the free `Replay (dev)` agent of a dev server "suggests": a fixed reply made from the
 * writing it was handed, so the whole flow can be tried without asking, or paying for, a model.
 */
const devReplaySuggestions = (input: { readonly items: ReadonlyArray<OwnSuggestionItem> }) =>
  Effect.succeed({
    suggestions: input.items.slice(0, 2).map((item) => ({
      kind: item.kind === "task" ? "question" : "task",
      text: `Follow up on: ${item.text.replace(/\s+/g, " ").slice(0, 80)}`,
      why: "A fixed reply from the dev replay agent. No model was asked.",
      about: [item.id],
    })),
  });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const instances = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const fileSystem = yield* FileSystem.FileSystem;
  const watchers = new Map<ThreadId, Watcher>();
  // One waiting run and one running run per thread: a newer one of either replaces the older.
  const waits = yield* FiberMap.make<ThreadId>();
  const runs = yield* FiberMap.make<ThreadId>();

  const tell = (watcher: Watcher, event: Omit<OwnSuggestionsEvent, "suggested">) =>
    Effect.suspend(() => {
      const suggested = watcher.last.suggested;
      watcher.last = { ...event, ...(suggested === undefined ? {} : { suggested }) };
      return PubSub.publish(watcher.changes, watcher.last);
    });

  /** The person's own agent, when its kind runs with every tool off. */
  const agentOf = Effect.fn("OwnSuggestions.agentOf")(function* (threadId: ThreadId) {
    const { thread } = yield* orchestrator.getThreadRecords(threadId, []);
    if (thread.deletedAt !== null) return undefined;
    const instance = yield* instances.getInstance(thread.modelSelection.instanceId);
    if (instance === undefined) return undefined;
    const replays =
      config.devUrl !== undefined && thread.modelSelection.instanceId === DEV_REPLAY_INSTANCE_ID;
    const generate = replays
      ? devReplaySuggestions
      : ownSuggestionsOffered(instance.driverKind)
        ? instance.textGeneration.generateSuggestions
        : undefined;
    if (generate === undefined) return undefined;
    return {
      generate,
      // The agent kind's small model: a suggestion needs no more, and it spares the person's plan.
      modelSelection: {
        instanceId: thread.modelSelection.instanceId,
        model: defaultTextGenerationModel(instance.driverKind),
      },
      threads: [
        threadId,
        ...Object.values(threadRoomOf(thread).boardThreads ?? {}),
        ...Object.values(thread.roomLink?.boxes ?? {}),
      ],
    };
  });

  /** Whether any of the person's agents on the board works for them now, or waits on them. */
  const busy = (threads: ReadonlyArray<ThreadId>) =>
    Effect.forEach(threads, (threadId) =>
      orchestrator.getThreadShell(threadId).pipe(
        Effect.map((shell) => shell?.activeRunId != null || shell?.pendingRuntimeRequest != null),
        Effect.orElseSucceed(() => false),
      ),
    ).pipe(Effect.map((states) => states.includes(true)));

  const itemsOf = (watcher: Watcher) => {
    const items: Array<OwnSuggestionItem> = [];
    let chars = 0;
    for (const item of [...watcher.sources.values()].flat()) {
      if (items.length >= OWN_SUGGESTION_INPUT_MAX_ITEMS) break;
      if (chars + item.text.length > OWN_SUGGESTION_INPUT_MAX_CHARS) break;
      chars += item.text.length;
      items.push(item);
    }
    return items;
  };

  const suggest = Effect.fn("OwnSuggestions.suggest")(function* (threadId: ThreadId) {
    const watcher = watchers.get(threadId);
    if (watcher === undefined) return;
    const items = itemsOf(watcher);
    const hash = ownSuggestionItemsHash(items);
    if (items.length === 0 || hash === watcher.sent) return;
    const agent = yield* agentOf(threadId).pipe(Effect.orElseSucceed(() => undefined));
    if (agent === undefined) {
      return yield* tell(watcher, { status: "unavailable" });
    }
    // Their next edit asks again; what they asked their agent for comes first.
    if (yield* busy(agent.threads)) return;
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    const recent = watcher.runs.filter((at) => now - at < HOUR_MS);
    if (recent.length >= OWN_SUGGESTIONS_RUNS_PER_HOUR) {
      const until = DateTime.formatIso(DateTime.makeUnsafe((recent[0] ?? now) + HOUR_MS));
      return yield* tell(watcher, { status: "limit", until });
    }
    watcher.runs = [...recent, now];
    watcher.sent = hash;
    const handled = watcher.handled;
    yield* tell(watcher, { status: "thinking" });
    yield* FiberMap.run(
      runs,
      threadId,
      Effect.gen(function* () {
        // An empty folder: the run is given the person's writing and nothing of this computer's.
        const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "tinkjam-suggest-" });
        const reply = yield* agent.generate({
          cwd,
          items,
          handled,
          modelSelection: agent.modelSelection,
        });
        watcher.last = {
          ...watcher.last,
          suggested: {
            at: DateTime.formatIso(yield* DateTime.now),
            suggestions: [...ownSuggestionsOfReply(reply, items, handled)],
          },
        };
        yield* tell(watcher, { status: "watching" });
      }).pipe(
        Effect.scoped,
        Effect.catch((cause) =>
          Effect.logWarning("A suggesting run made nothing to show", { cause }).pipe(
            Effect.andThen(tell(watcher, { status: "watching", failed: true })),
          ),
        ),
      ),
    );
  });

  const observe: OwnSuggestions["Service"]["observe"] = Effect.fn("OwnSuggestions.observe")(
    function* (observation) {
      const watcher = watchers.get(observation.threadId);
      if (watcher === undefined) return;
      watcher.sources.set(observation.source, observation.items);
      if (observation.handled !== undefined) {
        watcher.handled = observation.handled.slice(-OWN_SUGGESTION_HANDLED_MAX);
      }
      // Each change starts the wait again, so a burst of edits is read once, after it ends.
      yield* FiberMap.run(
        waits,
        observation.threadId,
        Effect.sleep(OWN_SUGGESTIONS_QUIET).pipe(Effect.andThen(suggest(observation.threadId))),
      );
    },
  );

  const open = Effect.fn("OwnSuggestions.open")(function* (threadId: ThreadId) {
    const agent = yield* agentOf(threadId).pipe(Effect.orElseSucceed(() => undefined));
    const existing = watchers.get(threadId);
    const watcher: Watcher = existing ?? {
      changes: yield* PubSub.unbounded<OwnSuggestionsEvent>(),
      subscribers: 0,
      last: { status: "watching" },
      sources: new Map(),
      handled: [],
      sent: undefined,
      runs: [],
    };
    if (agent === undefined) watcher.last = { ...watcher.last, status: "unavailable" };
    watcher.subscribers += 1;
    watchers.set(threadId, watcher);
    return watcher;
  });

  const close = (threadId: ThreadId, watcher: Watcher) =>
    Effect.suspend(() => {
      watcher.subscribers -= 1;
      if (watcher.subscribers > 0) return Effect.void;
      watchers.delete(threadId);
      return FiberMap.remove(waits, threadId).pipe(Effect.andThen(FiberMap.remove(runs, threadId)));
    });

  const watch: OwnSuggestions["Service"]["watch"] = (threadId) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const watcher = yield* Effect.acquireRelease(open(threadId), (opened) =>
          close(threadId, opened),
        );
        const changes = yield* PubSub.subscribe(watcher.changes);
        return Stream.make(watcher.last).pipe(Stream.concat(Stream.fromSubscription(changes)));
      }),
    );

  return OwnSuggestions.of({ watch, observe });
});

export const layer = Layer.effect(OwnSuggestions, make);
