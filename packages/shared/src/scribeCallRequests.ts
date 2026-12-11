import {
  type ProviderDriverKind,
  SCRIBE_CALL_REQUEST_ASK_MAX_CHARS,
  SCRIBE_CALL_REQUEST_QUOTE_MAX_CHARS,
  SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX,
  type ScribeCallRequest,
  type ServerProvider,
} from "@t3tools/contracts";

import { compareSemverVersions, parseSemver } from "./semver.ts";

/**
 * The agent kinds requests from a call run on: the ones whose turns can be kept to Tinkjam's
 * board tools (see `ClaudeAdapterV2`). Codex is not one: its app-server is shared by threads and
 * loads the person's own MCP servers and shell, which a turn cannot reliably turn off.
 */
const CALL_REQUEST_DRIVERS: ReadonlySet<string> = new Set(["claudeAgent"]);

/**
 * The oldest Claude Code that sends a prompt as written (`verbatimPrompts`). An older one ignores
 * the option and would read `@path` in what someone said as a file to put in the prompt.
 */
const CALL_REQUEST_MIN_CLAUDE_VERSION = "2.1.248";

/** What the person is told when their agent cannot do requests from a call. */
export const CALL_REQUESTS_UNAVAILABLE =
  "Acting on requests in the call needs a Claude agent, on Claude Code 2.1.248 or newer.";

/**
 * Whether an agent can do requests from a call: a kind kept to the board's tools, on a version
 * known to send prompts as written. An unknown version cannot.
 */
export const callRequestsOffered = (
  driver: ProviderDriverKind | string | undefined,
  version: string | null | undefined,
): boolean =>
  driver !== undefined &&
  CALL_REQUEST_DRIVERS.has(driver) &&
  version != null &&
  parseSemver(version) !== null &&
  compareSemverVersions(version, CALL_REQUEST_MIN_CLAUDE_VERSION) >= 0;

/** The same, for an agent as its computer describes it: the version of the CLI it runs. */
export const callRequestsOfferedBy = (
  provider: Pick<ServerProvider, "driver" | "version" | "installedVersion"> | undefined,
): boolean =>
  provider !== undefined &&
  callRequestsOffered(provider.driver, provider.installedVersion ?? provider.version);

// A transcript line as Scribe writes it: `[00:00:23] **Speaker:** text`.
const SPEAKER_LINE = /^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*\*\*([^*\n]+):\*\*(.*)$/;

const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const clip = (text: string, max: number) =>
  text.length <= max
    ? text
    : `${text
        .slice(0, max - 1)
        .replace(/[\uD800-\uDBFF]$/, "")
        .trimEnd()}…`;

// Words alone, so a quote with other punctuation or case still matches the line it came from.
const wordsOf = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

interface SpokenLine {
  /** Where the line starts in the transcript, in bytes. */
  readonly at: number;
  readonly time: string;
  readonly speaker: string;
  /** What the line says, as the transcript has it. */
  readonly said: string;
  readonly words: string;
}

/** Each speaker's line of what was read, with where it starts in the transcript. */
function spokenLines(text: string, at: number): ReadonlyArray<SpokenLine> {
  const encoder = new TextEncoder();
  const lines: Array<SpokenLine> = [];
  let offset = at;
  for (const line of text.split("\n")) {
    const match = SPEAKER_LINE.exec(line.replace(/\r$/, ""));
    if (match !== null) {
      lines.push({
        at: offset,
        time: match[1] ?? "",
        speaker: oneLine(match[2] ?? ""),
        said: oneLine(match[3] ?? ""),
        words: wordsOf(match[3] ?? ""),
      });
    }
    offset += encoder.encode(line).length + 1;
  }
  return lines;
}

/**
 * The requests a live notes run found, kept to what the transcript bears out: each quote must be
 * words of one line of what was read, and who said it, where, and the words kept are that line's,
 * never the run's. One line gives at most one request. Oldest first; none when the reply has none.
 */
export function callRequestsOfReply(
  reply: unknown,
  read: {
    readonly text: string;
    /** Where `text` starts in the transcript, in bytes. */
    readonly at: number;
  },
): ReadonlyArray<ScribeCallRequest> {
  const requests = fieldOf(reply, "requests");
  if (!Array.isArray(requests)) return [];
  const lines = spokenLines(read.text, read.at);
  const found = new Map<number, ScribeCallRequest>();
  for (const request of requests) {
    const quote = fieldOf(request, "quote");
    const ask = fieldOf(request, "ask");
    if (typeof quote !== "string" || typeof ask !== "string") continue;
    const words = wordsOf(quote);
    const said = oneLine(ask);
    // A word or two matches too much to say who asked.
    if (words.trim().split(" ").length < 3 || said === "") continue;
    const line = lines.find((candidate) => candidate.words.includes(words));
    if (line === undefined || found.has(line.at)) continue;
    found.set(line.at, {
      at: line.at,
      time: line.time,
      speaker: clip(line.speaker, 100),
      quote: clip(line.said, SCRIBE_CALL_REQUEST_QUOTE_MAX_CHARS),
      ask: clip(said, SCRIBE_CALL_REQUEST_ASK_MAX_CHARS),
    });
  }
  return [...found.values()]
    .sort((left, right) => left.at - right.at)
    .slice(0, SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX);
}

/**
 * The prompt a request from a call runs with on the person's own box: who asked, their words,
 * and what to do. The box's agent has the board's tools alone, and reads the board itself.
 */
// Lookalikes for what Claude Code reads in a prompt: `@path` anywhere, and `/command`, `$skill`
// or `!shell` at the start of a line or inline as `!`.
const defanged = (text: string) =>
  text
    // One line each: a break would let a `/` or `$` start a line of its own.
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/@/g, "＠")
    .replace(/!`/g, "！`")
    .replace(/^\s*\//, "／")
    .replace(/^\s*\$/, "＄")
    .replace(/^\s*!/, "！");

export function callRequestPrompt(request: Pick<ScribeCallRequest, "speaker" | "quote" | "ask">) {
  // Fixed words come first: nothing someone said, or a run wrote, ever starts the prompt.
  return [
    "A request from the call I am taking notes from.",
    `Asked by: ${defanged(request.speaker)}`,
    `Their words: "${defanged(request.quote)}"`,
    `To do on this board: ${defanged(request.ask)}`,
    "",
    "I want this done. Read the board first, and change only what this asks for. Your tools are the board's alone. If it cannot be done on the board, say so in one line.",
  ].join("\n");
}
