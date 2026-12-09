// Eval-only helper: it runs the signed-in `claude` and `codex` CLIs, so a run spends the
// person's subscription instead of an API key.
// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

/** How an eval reaches a model: the API with a key, or a signed-in CLI. */
export const VIAS = ["api", "claude-cli", "codex-cli"] as const;
export type Via = (typeof VIAS)[number];

export type CliUsage = {
  readonly input: number;
  readonly output: number;
  readonly cacheWrite: number;
  readonly cacheRead: number;
};
export type CliReply = {
  /** The reply's text: the structured output as JSON when a schema was given. */
  readonly text: string;
  readonly structured?: unknown;
  readonly usage: CliUsage;
  /** With `firstMessage`: the blocks of the model's first message, tool calls included. */
  readonly content?: ReadonlyArray<Readonly<Record<string, unknown>>>;
};

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown) => (typeof value === "number" ? value : 0);

// Each CLI starts a process of a few hundred MB, and other agents share this machine.
const limit = Math.max(1, Number(process.env.EVAL_CLI_CONCURRENCY ?? 4) || 4);
let running = 0;
const waiting: Array<() => void> = [];
// Other work shares this machine: a CLI starts only while this much memory is free after it.
const minFree = Number(process.env.EVAL_MIN_FREE_MB ?? 3_500) * 2 ** 20;
const withSlot = async <A>(run: () => Promise<A>): Promise<A> => {
  if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  while (NodeOS.freemem() < minFree) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  try {
    return await run();
  } finally {
    running--;
    waiting.shift()?.();
  }
};

const withTempDir = async <A>(run: (dir: string) => Promise<A>): Promise<A> => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "tinkjam-eval-"));
  try {
    return await run(dir);
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
};

type Run = { readonly stdout: string; readonly stderr: string; readonly code: number | null };
const run = (
  command: string,
  args: ReadonlyArray<string>,
  options: { readonly cwd: string; readonly stdin?: string; readonly timeoutMs: number },
) =>
  new Promise<Run>((resolve, reject) => {
    const child = NodeChildProcess.spawn(command, args, {
      cwd: options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    // Only the child this call started: never a process found by name.
    const timer = setTimeout(() => child.kill(), options.timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code });
    });
    child.stdin.end(options.stdin ?? "");
  });

// A failing CLI may print its config; keep only the last lines, without anything token-shaped.
const tail = (text: string) =>
  text
    .split("\n")
    .slice(-6)
    .join("\n")
    .replace(/(bearer\s+|token["'=:\s]+|key["'=:\s]+)\S+/gi, "$1[redacted]")
    .slice(-600);

// A busy or rate-limited CLI usually works a minute later.
const retrying = async <A>(attempt: () => Promise<A>, times = 4): Promise<A> => {
  for (let n = 0; ; n++) {
    try {
      return await attempt();
    } catch (error) {
      if (n >= times) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(60_000, 5_000 * 2 ** n)));
    }
  }
};

export type ClaudeCliRequest = {
  readonly model: string;
  readonly prompt: string;
  /** Replaces Claude Code's own system prompt. */
  readonly systemPrompt?: string;
  readonly jsonSchema?: unknown;
  readonly effort?: string;
  /**
   * Leaves out the person's own CLAUDE.md, skills, plugins and MCP servers. Off by default, as
   * the app's own one-shot runs keep them.
   */
  readonly isolated?: boolean;
  /**
   * Stops after the model's first message and returns its blocks. A model may call a tool the
   * session does not have; the call is returned as it made it, never run.
   */
  readonly firstMessage?: boolean;
  readonly timeoutMs?: number;
};

const usageOf = (usage: unknown): CliUsage => {
  const value = isRecord(usage) ? usage : {};
  return {
    input: count(value.input_tokens),
    output: count(value.output_tokens),
    cacheWrite: count(value.cache_creation_input_tokens),
    cacheRead: count(value.cache_read_input_tokens),
  };
};

/** The first message's blocks from `stream-json` output, which ends at the first tool result. */
const firstMessageOf = (stdout: string): CliReply => {
  const events = stdout.split("\n").flatMap((line) => {
    const event = parseJson(line);
    return isRecord(event) ? [event] : [];
  });
  const firstResult = events.findIndex((event) => event.type === "user");
  const content = events
    .slice(0, firstResult === -1 ? undefined : firstResult)
    .flatMap((event) =>
      event.type === "assistant" && isRecord(event.message) && Array.isArray(event.message.content)
        ? event.message.content.filter(isRecord)
        : [],
    );
  const result = events.find((event) => event.type === "result");
  if (result === undefined || (result.is_error === true && result.subtype !== "error_max_turns")) {
    throw new Error(`claude returned no first message: ${tail(stdout)}`);
  }
  const structured = content.find(
    (block) => block.type === "tool_use" && block.name === "StructuredOutput",
  )?.input;
  return {
    text: content.flatMap((block) => (block.type === "text" ? [String(block.text)] : [])).join(""),
    ...(structured === undefined ? {} : { structured }),
    usage: usageOf(result.usage),
    content,
  };
};

/**
 * One `claude -p` run in an empty temporary directory with every tool off, as the app starts a
 * suggesting or title run (`ClaudeTextGeneration.ts`).
 */
export const askClaudeCli = (request: ClaudeCliRequest): Promise<CliReply> =>
  withSlot(() =>
    retrying(() =>
      withTempDir(async (dir) => {
        const systemFile = NodePath.join(dir, "system.md");
        if (request.systemPrompt !== undefined)
          NodeFS.writeFileSync(systemFile, request.systemPrompt);
        const args = [
          "-p",
          "--output-format",
          ...(request.firstMessage ? ["stream-json", "--verbose", "--max-turns", "1"] : ["json"]),
          ...(request.jsonSchema === undefined
            ? []
            : ["--json-schema", JSON.stringify(request.jsonSchema)]),
          "--model",
          request.model,
          ...(request.effort ? ["--effort", request.effort] : []),
          "--settings",
          JSON.stringify({ disableAllHooks: true }),
          "--tools",
          "",
          "--disable-slash-commands",
          "--no-session-persistence",
          "--strict-mcp-config",
          "--permission-mode",
          "dontAsk",
          ...(request.systemPrompt === undefined ? [] : ["--system-prompt-file", systemFile]),
          ...(request.isolated ? ["--safe-mode"] : []),
        ];
        const result = await run(process.env.CLAUDE_BIN ?? "claude", args, {
          cwd: dir,
          stdin: request.prompt,
          timeoutMs: request.timeoutMs ?? 300_000,
        });
        if (request.firstMessage) return firstMessageOf(result.stdout);
        const envelope = parseJson(result.stdout.trim());
        if (!isRecord(envelope) || envelope.is_error === true || result.code !== 0) {
          const detail = isRecord(envelope) ? String(envelope.result ?? envelope.subtype) : "";
          throw new Error(
            `claude exited ${result.code}: ${tail(detail || result.stderr || result.stdout)}`,
          );
        }
        const structured = envelope.structured_output;
        if (request.jsonSchema !== undefined && structured === undefined) {
          throw new Error(`claude returned no structured output: ${tail(String(envelope.result))}`);
        }
        return {
          text:
            structured === undefined ? String(envelope.result ?? "") : JSON.stringify(structured),
          ...(structured === undefined ? {} : { structured }),
          usage: usageOf(envelope.usage),
        };
      }),
    ),
  );

// npm's Windows shim is a .cmd that needs a shell; run its script with this Node instead.
const codexCommand = (): { readonly command: string; readonly prefix: ReadonlyArray<string> } => {
  if (process.env.CODEX_BIN) return { command: process.env.CODEX_BIN, prefix: [] };
  const script = NodePath.join(
    process.env.APPDATA ?? "",
    "npm/node_modules/@openai/codex/bin/codex.js",
  );
  return process.env.APPDATA && NodeFS.existsSync(script)
    ? { command: process.execPath, prefix: [script] }
    : { command: "codex", prefix: [] };
};

const NO_PLUGIN_ARGS = ["--config", "features.plugins=false", "--config", "features.apps=false"];

// A user's MCP server could act on the prompt, so every enabled one is turned off, as the app does.
let mcpOff: Promise<ReadonlyArray<string>> | undefined;
const codexMcpServersOff = () =>
  (mcpOff ??= withTempDir(async (dir) => {
    const { command, prefix } = codexCommand();
    // The listing holds servers' headers and tokens: read the names, never print it.
    const listed = parseJson(
      (
        await run(command, [...prefix, ...NO_PLUGIN_ARGS, "mcp", "list", "--json"], {
          cwd: dir,
          timeoutMs: 30_000,
        })
      ).stdout,
    );
    const names = (Array.isArray(listed) ? listed : []).flatMap((server: unknown) =>
      isRecord(server) && server.enabled === true && typeof server.name === "string"
        ? [server.name]
        : [],
    );
    return names.length === 0
      ? []
      : [
          "--config",
          `mcp_servers={${names.map((name) => `${JSON.stringify(name)}={enabled=false}`).join(",")}}`,
        ];
  }));

export type CodexCliRequest = {
  readonly model: string;
  readonly prompt: string;
  readonly outputSchema?: unknown;
  readonly effort?: string;
  /** Replaces Codex's own base instructions. */
  readonly instructions?: string;
  /** Added to Codex's developer instructions. */
  readonly developerInstructions?: string;
  readonly timeoutMs?: number;
};

/**
 * One `codex exec` run in an empty temporary directory, read-only, with plugins, apps, MCP
 * servers, the shell, the browser and computer use off, as the app starts a suggesting run
 * (`CodexTextGeneration.ts`).
 */
export const askCodexCli = (request: CodexCliRequest): Promise<CliReply> =>
  withSlot(async () => {
    const mcpServersOff = await codexMcpServersOff();
    return retrying(() =>
      withTempDir(async (dir) => {
        const schemaFile = NodePath.join(dir, "schema.json");
        const outputFile = NodePath.join(dir, "output.txt");
        const instructionsFile = NodePath.join(dir, "instructions.md");
        if (request.outputSchema !== undefined)
          NodeFS.writeFileSync(schemaFile, JSON.stringify(request.outputSchema));
        if (request.instructions !== undefined)
          NodeFS.writeFileSync(instructionsFile, request.instructions);
        const { command, prefix } = codexCommand();
        const args = [
          ...prefix,
          "exec",
          ...NO_PLUGIN_ARGS,
          ...mcpServersOff,
          "--config",
          "features.shell_tool=false",
          "--config",
          "features.browser_use=false",
          "--config",
          "features.computer_use=false",
          "--ephemeral",
          "--skip-git-repo-check",
          "-s",
          "read-only",
          "--model",
          request.model,
          "--config",
          `model_reasoning_effort="${request.effort ?? "low"}"`,
          ...(request.instructions === undefined
            ? []
            : ["--config", `model_instructions_file=${JSON.stringify(instructionsFile)}`]),
          ...(request.developerInstructions === undefined
            ? []
            : [
                "--config",
                `developer_instructions=${JSON.stringify(request.developerInstructions)}`,
              ]),
          ...(request.outputSchema === undefined ? [] : ["--output-schema", schemaFile]),
          "--output-last-message",
          outputFile,
          "--json",
          "-",
        ];
        const result = await run(command, args, {
          cwd: dir,
          stdin: request.prompt,
          timeoutMs: request.timeoutMs ?? 300_000,
        });
        const events = result.stdout.split("\n").flatMap((line) => {
          const event = parseJson(line);
          return isRecord(event) ? [event] : [];
        });
        const failed = events.find(
          (event) => event.type === "turn.failed" || event.type === "error",
        );
        const completed = events.findLast((event) => event.type === "turn.completed");
        if (result.code !== 0 || failed !== undefined || completed === undefined) {
          const detail = failed === undefined ? result.stderr : JSON.stringify(failed);
          throw new Error(`codex exited ${result.code}: ${tail(detail)}`);
        }
        const text = NodeFS.existsSync(outputFile) ? NodeFS.readFileSync(outputFile, "utf8") : "";
        const usage = isRecord(completed.usage) ? completed.usage : {};
        const cached = count(usage.cached_input_tokens);
        const structured = request.outputSchema === undefined ? undefined : parseJson(text);
        return {
          text,
          ...(structured === undefined ? {} : { structured }),
          usage: {
            input: count(usage.input_tokens) - cached,
            output: count(usage.output_tokens),
            cacheWrite: count(usage.cache_write_input_tokens),
            cacheRead: cached,
          },
        };
      }),
    );
  });
