import type {
  BoardVoiceEvent,
  BoardVoiceSayInput,
  BoardVoiceSessionInput,
  BoardVoiceStartInput,
  BoardVoiceStartResult,
  ThreadId,
} from "@t3tools/contracts";
import type { ProviderTextSession } from "@t3tools/provider-core/server/driver";
import { ProviderTextSessionError } from "@t3tools/provider-core/server/errors";
import {
  BOARD_VOICE_SYSTEM_PROMPT,
  BOARD_VOICE_WARM_UP,
  boardVoiceNames,
} from "@t3tools/shared/boardVoice";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { callRequestsOfferedBy } from "@t3tools/shared/scribeCallRequests";
import { defaultTextGenerationModel } from "@t3tools/shared/serverSettings";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import { isSpeechPlatformSupported } from "../speech/platform.ts";
import { type BoardVoiceMemory, boardVoiceError, runBoardVoiceClause } from "./boardVoiceClause.ts";
import * as SharedRoomLink from "./SharedRoomLink.ts";

/** A session nobody has spoken to for this long closes, and its model process with it. */
const IDLE_MS = 5 * 60_000;
/** The head start the page's pointer gets on each change: about one glide of it. */
const TARGET_LEAD_MS = 140;
/** Clauses one model conversation takes before a fresh one replaces it, so it stays quick. */
const CONVERSATION_MAX_CLAUSES = 40;
/**
 * How long a model may say nothing, warming up or in the middle of an answer, before its sentence
 * is given up on. Nothing else ends a sentence whose model went quiet but the person's Stop.
 */
const SILENT_MS = 3 * 60_000;

interface Conversation {
  readonly scope: Scope.Closeable;
  readonly ready: Deferred.Deferred<ProviderTextSession, ProviderTextSessionError>;
  readonly memory: BoardVoiceMemory;
  clauses: number;
}

interface Session {
  readonly id: string;
  readonly key: string;
  readonly roomThreadId: ThreadId;
  readonly boxId: string;
  readonly model: string;
  readonly modelName: string;
  readonly scope: Scope.Closeable;
  readonly open: (
    systemPrompt: string,
  ) => Effect.Effect<ProviderTextSession, ProviderTextSessionError, Scope.Scope>;
  readonly oneAtATime: Semaphore.Semaphore;
  conversation: Conversation;
  running: Fiber.Fiber<void> | undefined;
  usedAt: number;
}

/**
 * Talking to a board. A person's own words, said or typed on their own page, are acted on by the
 * small model of their own agent, kept warm on this computer for as long as their microphone is
 * on. It has no tools: it writes lines, and each is done here as that person's own box on the
 * board, through the room token this computer holds, so the board's owner checks every change.
 */
export class BoardVoice extends Context.Service<
  BoardVoice,
  {
    /** Warms a small model for the person's own box on a room joined here. */
    readonly start: (input: BoardVoiceStartInput) => Effect.Effect<BoardVoiceStartResult>;
    /** Acts on one clause. The events end with `end`; ending the stream early stops the clause. */
    readonly say: (input: BoardVoiceSayInput) => Stream.Stream<BoardVoiceEvent>;
    /** Stops the clause running now. */
    readonly stop: (input: BoardVoiceSessionInput) => Effect.Effect<void>;
    /** Closes the session and its model. */
    readonly end: (input: BoardVoiceSessionInput) => Effect.Effect<void>;
  }
>()("t3/guest/BoardVoice") {}

const make = Effect.gen(function* () {
  const links = yield* SharedRoomLink.SharedRoomLink;
  const instances = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const random = yield* SecureRandom.SecureRandom;
  const platform = yield* HostProcess.Platform;
  const architecture = yield* HostProcess.Architecture;
  const libc = platform === "linux" ? yield* HostProcess.LinuxLibc : undefined;
  const speech = isSpeechPlatformSupported(platform, architecture, libc);
  const serviceScope = yield* Effect.scope;
  const sessions = new Map<string, Session>();
  const starting = yield* Semaphore.make(1);
  const uuid = random.uuidV4().pipe(Effect.orDie);

  const close = (session: Session) =>
    Effect.suspend(() => {
      if (sessions.get(session.id) === session) sessions.delete(session.id);
      return Scope.close(session.scope, Exit.void);
    });

  const closeWhenIdle = (session: Session): Effect.Effect<void> =>
    Effect.sleep(Duration.millis(IDLE_MS / 5)).pipe(
      Effect.andThen(Clock.currentTimeMillis),
      Effect.flatMap((at) =>
        sessions.get(session.id) !== session
          ? Effect.void
          : session.running === undefined && at - session.usedAt >= IDLE_MS
            ? close(session)
            : closeWhenIdle(session),
      ),
    );

  /** A model conversation, warming from now: the first clause waits for it, later ones do not. */
  const converse = Effect.fn("BoardVoice.converse")(function* (
    parent: Scope.Scope,
    open: Session["open"],
  ) {
    const scope = yield* Scope.fork(parent);
    const ready = yield* Deferred.make<ProviderTextSession, ProviderTextSessionError>();
    yield* open(BOARD_VOICE_SYSTEM_PROMPT).pipe(
      Scope.provide(scope),
      // The first answer pays for the process starting and the instructions being read.
      Effect.tap((text) => Stream.runDrain(text.send(BOARD_VOICE_WARM_UP))),
      Effect.exit,
      Effect.flatMap((exit) => Deferred.done(ready, exit)),
      Effect.forkIn(scope),
    );
    return {
      scope,
      ready,
      memory: {
        names: boardVoiceNames(),
        told: undefined,
        last: [],
        pending: new Map(),
        made: new Map(),
      },
      clauses: 0,
    } satisfies Conversation;
  });

  const start = Effect.fn("BoardVoice.start")(function* (input: BoardVoiceStartInput) {
    const promptOnly = (reason: NonNullable<BoardVoiceStartResult["reason"]>) =>
      ({ status: "prompt_only", reason, speech }) satisfies BoardVoiceStartResult;
    const box = yield* links.boxAgent(input.host, input.shareId, input.boxId);
    if (box === null) return { status: "not_here", speech } satisfies BoardVoiceStartResult;
    const selection = input.modelSelection ?? box.modelSelection;
    const instance = yield* instances.getInstance(selection.instanceId);
    const open = instance?.openTextSession;
    if (instance === undefined || open === undefined) return promptOnly("not_claude");
    const snapshot = yield* instance.snapshot.getSnapshot;
    // The same agents that can be kept to the board's tools send a prompt exactly as it was said.
    if (!callRequestsOfferedBy({ ...snapshot, driver: instance.driverKind })) {
      return promptOnly("not_claude");
    }
    if (snapshot.auth.status === "unauthenticated") return promptOnly("signed_out");
    const model = defaultTextGenerationModel(instance.driverKind);
    const known = snapshot.models.find((candidate) => candidate.slug === model);
    if (known === undefined) return promptOnly("no_fast_model");
    const key = [input.host.toLowerCase(), input.shareId, input.boxId, model].join("\n");
    return yield* starting.withPermits(1)(
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const existing = [...sessions.values()].find((session) => session.key === key);
        if (existing !== undefined) {
          existing.usedAt = now;
          return {
            status: "ready",
            sessionId: existing.id,
            model: existing.modelName,
            speech,
          } satisfies BoardVoiceStartResult;
        }
        const scope = yield* Scope.fork(serviceScope);
        const openModel: Session["open"] = (systemPrompt) => open({ model, systemPrompt });
        const session: Session = {
          id: yield* uuid,
          key,
          roomThreadId: box.threadId,
          boxId: input.boxId,
          model,
          modelName: known.shortName ?? known.name,
          scope,
          open: openModel,
          oneAtATime: yield* Semaphore.make(1),
          conversation: yield* converse(scope, openModel),
          running: undefined,
          usedAt: now,
        };
        sessions.set(session.id, session);
        // Outside the session's own scope, which it closes.
        yield* Effect.forkIn(closeWhenIdle(session), serviceScope);
        return {
          status: "ready",
          sessionId: session.id,
          model: session.modelName,
          speech,
        } satisfies BoardVoiceStartResult;
      }),
    );
  });

  const clause = Effect.fn("BoardVoice.clause")(function* (
    session: Session,
    input: BoardVoiceSayInput,
    emit: (event: BoardVoiceEvent) => Effect.Effect<void>,
  ) {
    const conversation = session.conversation;
    const warmed = yield* Deferred.await(conversation.ready).pipe(
      Effect.result,
      Effect.timeoutOption(Duration.millis(SILENT_MS)),
    );
    const text = Option.getOrElse(warmed, () =>
      Result.fail(new ProviderTextSessionError({ reason: "failed" })),
    );
    if (Result.isFailure(text)) {
      // A model that would not start is tried again by the next start.
      yield* close(session);
      yield* emit(
        boardVoiceError(
          input.clauseId,
          text.failure.reason === "signed_out" ? "signed_out" : "model_failed",
        ),
      );
      yield* emit({ type: "end", clauseId: input.clauseId, changed: 0, ms: { total: 0 } });
      return;
    }
    const turnId = `voice:${yield* uuid}`;
    const request = { turnId, model: session.modelName };
    conversation.clauses += 1;
    let failed = false;
    yield* runBoardVoiceClause(input, conversation.memory, {
      reply: (message) =>
        text.success.send(message).pipe(
          Stream.timeoutOrElse({
            duration: Duration.millis(SILENT_MS),
            orElse: () => Stream.fail(new ProviderTextSessionError({ reason: "failed" })),
          }),
          Stream.tapError(() =>
            Effect.sync(() => {
              failed = true;
            }),
          ),
        ),
      stopReply: text.success.interrupt,
      change: (change) =>
        links.changeBoard(session.roomThreadId, { ...request, change }, session.boxId),
      arrange: (arrange) =>
        links.arrangeBoard(
          session.roomThreadId,
          { ...request, change: { arrange } },
          session.boxId,
        ),
      emit,
      now: Clock.currentTimeMillis,
      turnId,
      leadMs: TARGET_LEAD_MS,
    });
    // A model whose answer failed may have gone for good: the next sentence gets a fresh one.
    if (
      (failed || conversation.clauses >= CONVERSATION_MAX_CLAUSES) &&
      session.conversation === conversation &&
      sessions.get(session.id) === session
    ) {
      session.conversation = yield* converse(session.scope, session.open);
      yield* Scope.close(conversation.scope, Exit.void);
    }
  });

  const say = (input: BoardVoiceSayInput): Stream.Stream<BoardVoiceEvent> =>
    Stream.callback<BoardVoiceEvent>((queue) => {
      const emit = (event: BoardVoiceEvent) => Queue.offer(queue, event).pipe(Effect.asVoid);
      const session = sessions.get(input.sessionId);
      if (session === undefined) {
        return emit(boardVoiceError(input.clauseId, "no_session")).pipe(
          Effect.andThen(
            emit({ type: "end", clauseId: input.clauseId, changed: 0, ms: { total: 0 } }),
          ),
          Effect.andThen(Queue.end(queue)),
        );
      }
      // Tied to the stream: a page that goes away stops what its clause was doing.
      return session.oneAtATime
        .withPermits(1)(
          Effect.gen(function* () {
            session.usedAt = yield* Clock.currentTimeMillis;
            const fiber = yield* Effect.forkChild(clause(session, input, emit));
            session.running = fiber;
            // Also when the page went away mid-sentence, or the session would never count as idle.
            yield* Fiber.await(fiber).pipe(
              Effect.ensuring(
                Effect.map(Clock.currentTimeMillis, (now) => {
                  session.running = undefined;
                  session.usedAt = now;
                }),
              ),
            );
          }),
        )
        .pipe(Effect.ensuring(Queue.end(queue)), Effect.forkScoped);
    });

  const stop = Effect.fn("BoardVoice.stop")(function* (input: BoardVoiceSessionInput) {
    const running = sessions.get(input.sessionId)?.running;
    if (running !== undefined) yield* Fiber.interrupt(running);
  });

  const end = Effect.fn("BoardVoice.end")(function* (input: BoardVoiceSessionInput) {
    const session = sessions.get(input.sessionId);
    if (session !== undefined) yield* close(session);
  });

  return BoardVoice.of({ start, say, stop, end });
});

export const layer = Layer.effect(BoardVoice, make);
