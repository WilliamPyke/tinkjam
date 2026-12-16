#!/usr/bin/env node
// An eval script, not server code: it calls a model and writes files directly.
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import { DEFAULT_TEXT_GENERATION_MODEL_BY_PROVIDER, ProviderDriverKind } from "@t3tools/contracts";
import { BOARD_VOICE_SYSTEM_PROMPT } from "@t3tools/shared/boardVoice";

import { askClaudeCli } from "../shared/cli.ts";
import { cases } from "./cases.ts";
import { grade, messageOf } from "./grade.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    out: { type: "string" },
    model: { type: "string" },
    case: { type: "string", multiple: true },
    samples: { type: "string", default: "3" },
  },
});
const out = values.out;
const samples = Number(values.samples);
// The small model a Claude agent's voice session runs on.
const model =
  values.model ?? DEFAULT_TEXT_GENERATION_MODEL_BY_PROVIDER[ProviderDriverKind.make("claudeAgent")];
const selected = cases.filter(
  (entry) => values.case === undefined || values.case.includes(entry.id),
);
if (out === undefined || model === undefined || !Number.isSafeInteger(samples) || samples < 1) {
  throw new Error("Pass --out <dir> [--model <id>] [--case <id>] [--samples <n>].");
}

NodeFS.mkdirSync(out, { recursive: true });
const rows = await Promise.all(
  selected.flatMap((entry) =>
    Array.from({ length: samples }, async (_, n) => {
      // What the session is sent: the same instructions and the same message builder.
      const reply = await askClaudeCli({
        model,
        systemPrompt: BOARD_VOICE_SYSTEM_PROMPT,
        prompt: messageOf(entry).text,
        effort: "low",
      });
      const { usage } = reply;
      return {
        id: entry.id,
        sample: n + 1,
        ...grade(entry, reply.text),
        tokens: usage.input + usage.output + usage.cacheWrite + usage.cacheRead,
        reply: reply.text,
      };
    }),
  ),
);
NodeFS.writeFileSync(NodePath.join(out, "results.json"), JSON.stringify(rows, null, 2));
const lines = selected.map((entry) => {
  const own = rows.filter((row) => row.id === entry.id);
  const passed = own.filter((row) => row.pass).length;
  const notes = [...new Set(own.flatMap((row) => row.notes))].join("; ");
  // A case fails when half or more of its samples fail.
  return `| ${entry.id} | ${passed}/${own.length} | ${passed * 2 > own.length ? "pass" : "fail"} | ${notes} |`;
});
const report = [
  `# Board voice, ${model} via claude-cli`,
  "",
  "| Case | Samples passed | Case | Notes |",
  "| --- | --- | --- | --- |",
  ...lines,
  "",
  `Tokens: ${rows.reduce((total, row) => total + row.tokens, 0)}`,
  "",
].join("\n");
NodeFS.writeFileSync(NodePath.join(out, "summary.md"), report);
process.stdout.write(report);
