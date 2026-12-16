import {
  isBoardOnlyThread,
  type ScribeLiveNotesInput,
  type ScribeLiveNotesResult,
  type ThreadId,
} from "@t3tools/contracts";
import type {
  LiveNotesGenerationInput,
  LiveNotesGenerationResult,
} from "@t3tools/provider-core/server/textGeneration";
import { ownSuggestionsOffered } from "@t3tools/shared/ownSuggestions";
import { callRequestsOfReply, callRequestsOfferedBy } from "@t3tools/shared/scribeCallRequests";
import { liveNotesDue, liveNotesOfReply } from "@t3tools/shared/scribeLiveNotes";
import { defaultTextGenerationModel } from "@t3tools/shared/serverSettings";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import { threadRoomOf } from "../orchestration-v2/GuestShareDecider.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import { DEV_REPLAY_INSTANCE_ID } from "../provider/ProviderInstanceRegistryHydration.ts";
import * as ScribeMeetings from "./ScribeMeetings.ts";

/**
 * Live notes: the person's own agent keeps a section of their board from a call Scribe records
 * here. Their browser asks for each update with only the cards live notes wrote; the run gets
 * those and the transcript, with every tool off, so it reads no more of the board.
 */
export class ScribeLiveNotes extends Context.Service<
  ScribeLiveNotes,
  {
    /**
     * One update. Skipped, saying why, when too little was said since the last one, when the
     * person's agent works for them or is already updating, or when it cannot run with tools off.
     */
    readonly update: (input: ScribeLiveNotesInput) => Effect.Effect<ScribeLiveNotesResult>;
  }
>()("t3/scribe/ScribeLiveNotes") {}

/**
 * What the free `Replay (dev)` agent of a dev server writes: the cards it was given and one more
 * from the newest line, so the whole flow can be tried without asking, or paying for, a model.
 */
const devReplayLiveNotes = (input: LiveNotesGenerationInput) =>
  Effect.succeed<LiveNotesGenerationResult>({
    notes: [
      ...input.notes.map((note) => ({ id: note.id, kind: note.kind, text: note.text })),
      {
        id: "",
        kind: "point",
        text: (input.transcript.trim().split("\n").at(-1) ?? "").slice(0, 120),
      },
    ],
  });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const instances = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const fileSystem = yield* FileSystem.FileSystem;
  const scribe = yield* ScribeMeetings.ScribeMeetings;
  // One update at a time for each person's agent: a second one waits for the next tick.
  const updating = new Set<ThreadId>();

  /** The person's own agent, when its kind runs with every tool off, as suggestions need too. */
  const agentOf = Effect.fn("ScribeLiveNotes.agentOf")(function* (threadId: ThreadId) {
    const { thread } = yield* orchestrator.getThreadRecords(threadId, []);
    if (thread.deletedAt !== null) return undefined;
    const instance = yield* instances.getInstance(thread.modelSelection.instanceId);
    if (instance === undefined) return undefined;
    const replays =
      config.devUrl !== undefined && thread.modelSelection.instanceId === DEV_REPLAY_INSTANCE_ID;
    const generate = replays
      ? devReplayLiveNotes
      : ownSuggestionsOffered(instance.driverKind)
        ? instance.textGeneration.generateLiveNotes
        : undefined;
    if (generate === undefined) return undefined;
    const snapshot = yield* instance.snapshot.getSnapshot;
    return {
      generate,
      // Requests are found only for an agent that can then act on them with board tools alone.
      findsRequests: callRequestsOfferedBy({ ...snapshot, driver: instance.driverKind }),
      // The agent kind's small model: notes need no more, and it spares the person's plan.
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

  /**
   * Whether any of the person's agents on the board works for them now, or waits on them. The box
   * acting on requests from the call is left out: it runs on the board's tools alone, and notes go
   * on beside it.
   */
  const busy = (threads: ReadonlyArray<ThreadId>) =>
    Effect.forEach(threads, (threadId) =>
      Effect.gen(function* () {
        const { thread } = yield* orchestrator.getThreadRecords(threadId, []);
        if (isBoardOnlyThread(thread)) return false;
        const shell = yield* orchestrator.getThreadShell(threadId);
        return shell?.activeRunId != null || shell?.pendingRuntimeRequest != null;
      }).pipe(Effect.orElseSucceed(() => false)),
    ).pipe(Effect.map((states) => states.includes(true)));

  const update = Effect.fn("ScribeLiveNotes.update")(function* (input: ScribeLiveNotesInput) {
    const skipped = (status: ScribeLiveNotesResult["status"], next = input.from) => ({
      status,
      next,
    });
    const agent = yield* agentOf(input.threadId).pipe(Effect.orElseSucceed(() => undefined));
    if (agent === undefined) return skipped("unavailable");
    if (updating.has(input.threadId)) return skipped("busy");
    updating.add(input.threadId);
    return yield* Effect.gen(function* () {
      if (yield* busy(agent.threads)) return skipped("busy");
      const part = yield* scribe.transcript(input.meetingId, input.from, input.final).pipe(
        Effect.catchTags({
          ScribeTranscriptUnreadable: () => Effect.succeed("failed" as const),
        }),
      );
      // A failed update is tried again, the last one of a call too.
      if (part === "failed") return skipped("failed");
      if (part === null) return skipped("no_meeting");
      // Nothing is read on: what was said waits for the next update.
      if (!liveNotesDue(part.text, input.final)) return skipped("quiet", part.from);
      // An empty folder: the run is given the transcript and the cards, and nothing of this computer's.
      const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "tinkjam-live-notes-" });
      const requests = input.requests === true && agent.findsRequests;
      const noteTaker = input.noteTaker?.trim() ?? "";
      const reply = yield* agent.generate({
        cwd,
        title: part.meeting.title,
        notes: input.notes,
        transcript: part.text,
        // A long call's backlog comes in parts: only the one that reaches the end is the last.
        final: input.final && part.atEnd,
        ...(requests ? { requests: true } : {}),
        participants: part.meeting.participants,
        ...(noteTaker === "" ? {} : { noteTaker }),
        modelSelection: agent.modelSelection,
      });
      const notes = liveNotesOfReply(reply, new Set(input.notes.map((note) => note.id)));
      if (notes === null) return skipped("failed");
      return {
        status: "updated" as const,
        next: part.next,
        notes,
        ...(requests
          ? { requests: callRequestsOfReply(reply, { text: part.text, at: part.from }) }
          : {}),
      };
    }).pipe(
      Effect.scoped,
      Effect.catch((cause) =>
        Effect.logWarning("A live notes run wrote nothing usable", { cause }).pipe(
          Effect.as(skipped("failed")),
        ),
      ),
      Effect.ensuring(Effect.sync(() => updating.delete(input.threadId))),
    );
  });

  return ScribeLiveNotes.of({ update });
});

export const layer = Layer.effect(ScribeLiveNotes, make);
