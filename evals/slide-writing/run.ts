#!/usr/bin/env node
// An eval script, not server code: it calls a model and writes files directly.
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import {
  formatComposerContextReference,
  projectComposerContextForProvider,
} from "@t3tools/shared/composerContextReferences";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

import { askClaudeCli, askCodexCli, VIAS } from "../shared/cli.ts";
import { cases, type SlideCase } from "./cases.ts";
import { grade } from "./grade.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    out: { type: "string" },
    model: { type: "string" },
    via: { type: "string", default: "api" },
    case: { type: "string", multiple: true },
    samples: { type: "string", default: "2" },
  },
});
const out = values.out;
const key = process.env.ANTHROPIC_API_KEY;
const samples = Number(values.samples);
const via = VIAS.find((one) => one === values.via);
// The cheapest model of each kind.
const model = values.model ?? (via === "codex-cli" ? "gpt-6-luna" : "claude-haiku-5-5");
const selected = cases.filter(
  (entry) => values.case === undefined || values.case.includes(entry.id),
);
if (
  out === undefined ||
  via === undefined ||
  (via === "api" && key === undefined) ||
  !Number.isSafeInteger(samples) ||
  samples < 1
) {
  throw new Error(
    "Pass --out <dir> [--via api|claude-cli|codex-cli] [--model <id>] [--case <id>] [--samples <n>]. --via api needs ANTHROPIC_API_KEY in the repo root .env.",
  );
}

/** The user's message as the agent reads it: their words, then the artifact or deck it is about. */
const promptOf = (entry: SlideCase) =>
  projectComposerContextForProvider({
    text: `${entry.message}\n\n${formatComposerContextReference(entry.record)}`,
    records: [entry.record],
  });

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

const askApi = Effect.fn("evaluateSlideWriting.askApi")(function* (prompt: string) {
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
      max_tokens: 32_000,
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

// One prompt in, one reply out, every tool off. The API run has no system prompt; a CLI adds its own.
const ask = (prompt: string) =>
  via === "api"
    ? askApi(prompt)
    : Effect.promise(() =>
        via === "claude-cli"
          ? askClaudeCli({ model, prompt, isolated: true })
          : askCodexCli({ model, prompt, effort: "medium" }),
      ).pipe(
        Effect.map(({ text, usage }) => ({
          text,
          tokens: usage.input + usage.output + usage.cacheWrite + usage.cacheRead,
        })),
      );

const summary = await Effect.runPromise(
  Effect.gen(function* () {
    NodeFS.mkdirSync(out, { recursive: true });
    const rows = yield* Effect.forEach(
      selected.flatMap((entry) => Array.from({ length: samples }, (_, n) => ({ entry, n }))),
      ({ entry, n }) =>
        Effect.map(ask(promptOf(entry)), ({ text, tokens }) => {
          const graded = grade(entry.expect, text, entry.record.current);
          return { id: entry.id, sample: n + 1, ...graded, tokens, reply: text };
        }),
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
      `# Slide writing, ${model} via ${via}`,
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
