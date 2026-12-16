import {
  query,
  type Options as ClaudeQueryOptions,
  type SDKMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import type { ClaudeSettings, ProviderInstanceId } from "@t3tools/contracts";
import type { ProviderTextSession } from "@t3tools/provider-core/server/driver";
import { ProviderTextSessionError } from "@t3tools/provider-core/server/errors";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import {
  type ClaudeModelCatalog,
  resolveClaudeCatalogApiModelId,
  resolveClaudeModelSlug,
  scopeClaudeModelCatalog,
} from "../provider/ClaudeModelCatalog.ts";
import { resolveClaudeSdkExecutablePath } from "../provider/Drivers/ClaudeExecutable.ts";
import { makeClaudeEnvironment } from "../provider/Drivers/ClaudeHome.ts";

// Nothing but the reply: no connector, tool search or Chrome tools reach the model.
const TEXT_ONLY_ENVIRONMENT = {
  ENABLE_TOOL_SEARCH: "false",
  ENABLE_CLAUDEAI_MCP_SERVERS: "false",
} as const;

const isTextSessionError = Schema.is(ProviderTextSessionError);

const SIGNED_OUT = /\/login|not logged in|invalid api key|authentication/i;

const userMessage = (text: string): SDKUserMessage => ({
  type: "user",
  message: { role: "user", content: text },
  parent_tool_use_id: null,
  session_id: "",
});

/** A queue the SDK reads its prompts from for as long as the session is open. */
function promptQueue() {
  const waiting: Array<SDKUserMessage> = [];
  let wake: ((step: IteratorResult<SDKUserMessage>) => void) | undefined;
  let closed = false;
  const iterator: AsyncIterator<SDKUserMessage> = {
    next: () => {
      const message = waiting.shift();
      if (message !== undefined) return Promise.resolve({ value: message, done: false });
      if (closed) return Promise.resolve({ value: undefined, done: true });
      return new Promise((resolve) => (wake = resolve));
    },
  };
  return {
    prompts: { [Symbol.asyncIterator]: () => iterator } satisfies AsyncIterable<SDKUserMessage>,
    offer(message: SDKUserMessage) {
      if (wake === undefined) waiting.push(message);
      else {
        const resolve = wake;
        wake = undefined;
        resolve({ value: message, done: false });
      }
    },
    close() {
      closed = true;
      wake?.({ value: undefined, done: true });
      wake = undefined;
    },
  };
}

const textOf = (message: SDKMessage): string | undefined =>
  message.type === "stream_event" &&
  message.event.type === "content_block_delta" &&
  message.event.delta.type === "text_delta"
    ? message.event.delta.text
    : undefined;

/**
 * Opens sessions that keep one Claude Code process running with every tool off, so a reply
 * starts as fast as the model does. The person's own sign-in is used and nothing of theirs is
 * loaded: no settings file, skill, plugin, hook or MCP server, and the prompt goes as written.
 */
export const makeClaudeTextSessions = Effect.fn("makeClaudeTextSessions")(function* (
  instanceId: ProviderInstanceId,
  claudeSettings: ClaudeSettings,
  environment: NodeJS.ProcessEnv | undefined,
  modelCatalog: Effect.Effect<ClaudeModelCatalog>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const claudeEnvironment = yield* makeClaudeEnvironment(claudeSettings, environment);
  const binaryPath = claudeSettings.binaryPath
    ? yield* resolveClaudeSdkExecutablePath(claudeSettings.binaryPath, claudeEnvironment)
    : undefined;

  return Effect.fn("ClaudeTextSessions.open")(function* (input: {
    readonly model: string;
    readonly systemPrompt: string;
  }) {
    const catalog = scopeClaudeModelCatalog(yield* modelCatalog, claudeSettings.customModels);
    // An empty folder: the session is given its prompts, and nothing of this computer's.
    const cwd = yield* fileSystem
      .makeTempDirectory({ prefix: "tinkjam-text-session-" })
      .pipe(Effect.mapError((cause) => new ProviderTextSessionError({ reason: "failed", cause })));
    // Windows keeps the folder busy until the process is gone, a moment after it is closed.
    yield* Effect.addFinalizer(() =>
      fileSystem
        .remove(cwd, { recursive: true })
        .pipe(
          Effect.retry({ times: 5, schedule: Schedule.spaced("1 second") }),
          Effect.ignore,
          Effect.forkDetach,
        ),
    );
    const options: ClaudeQueryOptions = {
      model: resolveClaudeCatalogApiModelId(catalog, {
        instanceId,
        model: resolveClaudeModelSlug(catalog, input.model),
      }),
      cwd,
      ...(binaryPath === undefined ? {} : { pathToClaudeCodeExecutable: binaryPath }),
      systemPrompt: input.systemPrompt,
      tools: [],
      disallowedTools: ["mcp__*"],
      mcpServers: {},
      strictMcpConfig: true,
      settingSources: [],
      skills: [],
      verbatimPrompts: true,
      includePartialMessages: true,
      persistSession: false,
      permissionMode: "dontAsk",
      canUseTool: () =>
        Promise.resolve({ behavior: "deny", message: "This session has no tools." }),
      thinking: { type: "disabled" },
      // A reply is a few short lines: thinking first would be most of the wait.
      effort: "low",
      settings: { disableAllHooks: true, env: TEXT_ONLY_ENVIRONMENT },
      extraArgs: { "no-chrome": null, "disable-slash-commands": null },
      env: { ...claudeEnvironment, ...TEXT_ONLY_ENVIRONMENT },
    };
    const queue = promptQueue();
    const running = yield* Effect.acquireRelease(
      Effect.try({
        try: () => query({ prompt: queue.prompts, options }),
        catch: (cause) => new ProviderTextSessionError({ reason: "failed", cause }),
      }),
      (opened) =>
        Effect.sync(() => {
          queue.close();
          opened.close();
        }),
    );

    let sent = 0;
    let answered = 0;
    // One read of the process at a time, shared by a reply and the one stopped before it.
    let reading: Promise<IteratorResult<SDKMessage, void>> | undefined;
    const read = () =>
      (reading ??= running.next().finally(() => {
        reading = undefined;
      }));
    const stop = () => {
      if (answered < sent) void running.interrupt().catch(() => undefined);
    };

    const reply = (text: string): AsyncIterable<string> => ({
      [Symbol.asyncIterator]: () => {
        sent += 1;
        const turn = sent;
        let over = false;
        queue.offer(userMessage(text));
        return {
          next: async (): Promise<IteratorResult<string, undefined>> => {
            while (!over) {
              const step = await read();
              if (over) break;
              if (step.done === true) {
                over = true;
                throw new ProviderTextSessionError({ reason: "closed" });
              }
              const message = step.value;
              if (message.type === "result") {
                answered += 1;
                if (answered < turn) continue;
                over = true;
                if (message.is_error && message.subtype === "success") {
                  // The CLI reports a failed request as a result whose text is the failure.
                  throw new ProviderTextSessionError({
                    reason: SIGNED_OUT.test(message.result) ? "signed_out" : "failed",
                  });
                }
                break;
              }
              // What is left of a reply that was stopped.
              if (answered !== turn - 1) continue;
              const delta = textOf(message);
              if (delta !== undefined && delta !== "") return { value: delta, done: false };
            }
            return { value: undefined, done: true };
          },
          // Never waits for the process: a read in flight is left for the next reply to share.
          return: (): Promise<IteratorResult<string, undefined>> => {
            if (!over) {
              over = true;
              stop();
            }
            return Promise.resolve({ value: undefined, done: true });
          },
        };
      },
    });

    return {
      send: (text) =>
        Stream.fromAsyncIterable(reply(text), (cause) =>
          isTextSessionError(cause)
            ? cause
            : new ProviderTextSessionError({ reason: "failed", cause }),
        ),
      interrupt: Effect.sync(stop),
    } satisfies ProviderTextSession;
  });
});
