#!/usr/bin/env node
// An eval script, not server code: it calls a model and writes files directly.
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import {
  DEFAULT_TEXT_GENERATION_MODEL_BY_PROVIDER,
  DEFAULT_TEXT_GENERATION_REASONING_EFFORT,
  ProviderDriverKind,
} from "@t3tools/contracts";
import { buildLiveNotesPrompt } from "@t3tools/provider-core/server/textGenerationPrompts";
import { toJsonSchemaObject } from "@t3tools/provider-core/server/textGenerationUtils";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

import { askClaudeCli, askCodexCli, VIAS, type Via } from "../shared/cli.ts";
import { cases } from "./cases.ts";
import { grade } from "./grade.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    out: { type: "string" },
    model: { type: "string" },
    via: { type: "string", default: "api" },
    case: { type: "string", multiple: true },
    samples: { type: "string", default: "3" },
  },
});
const out = values.out;
const key = process.env.ANTHROPIC_API_KEY;
const samples = Number(values.samples);
const via = VIAS.find((one) => one === values.via);
// The small model each agent kind's live notes run uses.
const model =
  values.model ??
  DEFAULT_TEXT_GENERATION_MODEL_BY_PROVIDER[
    ProviderDriverKind.make(via === "codex-cli" ? "codex" : "claudeAgent")
  ];
const selected = cases.filter(
  (entry) => values.case === undefined || values.case.includes(entry.id),
);
if (
  out === undefined ||
  via === undefined ||
  model === undefined ||
  (via === "api" && key === undefined) ||
  !Number.isSafeInteger(samples) ||
  samples < 1
) {
  throw new Error(
    "Pass --out <dir> [--via api|claude-cli|codex-cli] [--model <id>] [--case <id>] [--samples <n>]. --via api needs ANTHROPIC_API_KEY in the repo root .env.",
  );
}

const decodeReply = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      content: Schema.Array(
        Schema.Struct({ type: Schema.String, text: Schema.optional(Schema.String) }),
      ),
      usage: Schema.Struct({ input_tokens: Schema.Number, output_tokens: Schema.Number }),
    }),
  ),
);
const encodeRows = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

const askApi = Effect.fn("evaluateLiveNotes.askApi")(function* (prompt: string) {
  const client = (yield* HttpClient.HttpClient).pipe(
    HttpClient.retryTransient({
      retryOn: "errors-and-responses",
      schedule: Schedule.exponential("2 seconds"),
      times: 4,
    }),
  );
  const response = yield* HttpClientRequest.post("https://api.anthropic.com/v1/messages").pipe(
    HttpClientRequest.setHeaders({ "x-api-key": key ?? "", "anthropic-version": "2023-06-01" }),
    HttpClientRequest.bodyJson({
      model,
      max_tokens: 2_000,
      messages: [{ role: "user", content: prompt }],
    }),
    Effect.flatMap(client.execute),
  );
  const text = yield* response.text;
  if (response.status !== 200) {
    return yield* Effect.die(new Error(`Model API ${response.status}: ${text}`));
  }
  const reply = decodeReply(text);
  return {
    text: reply.content.flatMap((part) => (part.type === "text" ? [part.text ?? ""] : [])).join(""),
    tokens: reply.usage.input_tokens + reply.usage.output_tokens,
  };
});

// As the app asks: the agent's own structured output, `--json-schema` or `--output-schema`.
const askCli = (via: Exclude<Via, "api">, input: ReturnType<typeof buildLiveNotesPrompt>) =>
  Effect.promise(() => {
    const schema = toJsonSchemaObject(input.outputSchema);
    return via === "claude-cli"
      ? askClaudeCli({ model, prompt: input.prompt, jsonSchema: schema })
      : askCodexCli({
          model,
          prompt: input.prompt,
          outputSchema: schema,
          effort: DEFAULT_TEXT_GENERATION_REASONING_EFFORT,
        });
  }).pipe(
    Effect.map(({ text, usage }) => ({
      text,
      tokens: usage.input + usage.output + usage.cacheWrite + usage.cacheRead,
    })),
  );
const ask = (input: ReturnType<typeof buildLiveNotesPrompt>) =>
  via === "api" ? askApi(input.prompt) : askCli(via, input);

const summary = await Effect.runPromise(
  Effect.gen(function* () {
    NodeFS.mkdirSync(out, { recursive: true });
    const rows = yield* Effect.forEach(
      selected.flatMap((entry) => Array.from({ length: samples }, (_, n) => ({ entry, n }))),
      ({ entry, n }) =>
        // The prompt the app sends: the same builder the live notes run uses.
        Effect.map(
          ask(buildLiveNotesPrompt({ ...entry, requests: entry.expect.requests !== undefined })),
          ({ text, tokens }) => {
            const graded = grade(entry, text);
            return { id: entry.id, sample: n + 1, ...graded, tokens, reply: text };
          },
        ),
      { concurrency: 2 },
    );
    NodeFS.writeFileSync(NodePath.join(out, "results.json"), encodeRows(rows));
    const lines = selected.map((entry) => {
      const own = rows.filter((row) => row.id === entry.id);
      const passed = own.filter((row) => row.pass).length;
      const notes = [...new Set(own.flatMap((row) => row.notes))].join("; ");
      // A case fails when half or more of its samples fail.
      return `| ${entry.id} | ${passed}/${own.length} | ${passed * 2 > own.length ? "pass" : "fail"} | ${notes} |`;
    });
    const report = [
      `# Live notes, ${model} via ${via}`,
      "",
      "| Case | Samples passed | Case | Notes |",
      "| --- | --- | --- | --- |",
      ...lines,
      "",
      `Tokens: ${rows.reduce((total, row) => total + row.tokens, 0)}`,
      "",
    ].join("\n");
    NodeFS.writeFileSync(NodePath.join(out, "summary.md"), report);
    return report;
  }).pipe(Effect.provide(FetchHttpClient.layer)),
);
process.stdout.write(summary);
