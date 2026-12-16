import { SCRIBE_CALL_REQUESTS_PER_CALL_MAX, type ScribeCallRequest } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

/** How many requests one call may run on the person's agent, at most. */
export const CALL_REQUESTS_PER_CALL_MAX = SCRIBE_CALL_REQUESTS_PER_CALL_MAX;
/** How many requests wait behind the one running, at most; more are left out. */
export const CALL_REQUESTS_WAITING_MAX = 3;
/** How many requests one call keeps, skipped ones too, so a long call's record stays small. */
const CALL_REQUESTS_HEARD_MAX = 3 * CALL_REQUESTS_PER_CALL_MAX;
/**
 * How long a request's turn may take to show on its box. A box idle after this, which never
 * showed it running, finished it already or never started it.
 */
export const CALL_REQUEST_START_GRACE_MS = 20_000;
/** What the person's box for requests from the call is called on the board. */
export const CALL_REQUESTS_BOX_TITLE = "Requests from the call";

const CALL_REQUEST_STATES = ["waiting", "running", "done", "stopped", "failed", "skipped"] as const;
type CallRequestState = (typeof CALL_REQUEST_STATES)[number];

const CallRequestEntry = Schema.Struct({
  at: Schema.Number,
  time: Schema.optional(Schema.String),
  speaker: Schema.String,
  quote: Schema.String,
  ask: Schema.String,
  state: Schema.Literals(CALL_REQUEST_STATES),
  startedAt: Schema.optional(Schema.Number),
  endedAt: Schema.optional(Schema.Number),
});
export type CallRequestEntry = typeof CallRequestEntry.Type;

/**
 * The requests heard in one call on one board, as the browser that runs live notes keeps them:
 * each once, so a later update that reads the same words again adds none.
 */
export const CallRequestsStored = Schema.Struct({
  /** The person's box that runs them, once there is one. */
  boxId: Schema.NullOr(Schema.String),
  list: Schema.Array(CallRequestEntry),
  /** The finished request the person put away, which the bar no longer shows. */
  hidden: Schema.optional(Schema.Number),
});
export type CallRequestsStored = typeof CallRequestsStored.Type;

export const NO_CALL_REQUESTS: CallRequestsStored = { boxId: null, list: [] };

// How far a line moves when Scribe writes the transcript again, older computers' frontmatter too.
const MOVED_AT_MOST = 4096;

/**
 * Whether two requests are one. Scribe writes the transcript again when a call ends, which moves
 * its lines and may correct who said them or their words. With times: the same time of the call,
 * and the same person or words. Without: the same place, or the same person's words nearby.
 */
type Said = Pick<ScribeCallRequest, "at" | "time" | "speaker" | "quote">;
const sameRequest = (left: Said, right: Said) =>
  left.time !== undefined && right.time !== undefined
    ? left.time === right.time && (left.speaker === right.speaker || left.quote === right.quote)
    : left.at === right.at ||
      (left.speaker === right.speaker &&
        left.quote === right.quote &&
        Math.abs(left.at - right.at) <= MOVED_AT_MOST);

/** A request the agent ran, or will: one skipped, or that failed before it started, is not. */
const taken = (entry: CallRequestEntry) =>
  entry.state === "waiting" || entry.startedAt !== undefined;

/** How many requests of the call the person's agent acted on. */
export const callRequestsActed = (calls: CallRequestsStored): number =>
  calls.list.filter((entry) => entry.startedAt !== undefined).length;

/**
 * Requests an update heard, added to the call's list: one already there is not added again, one
 * past the call's cap is not added at all, and one with too many waiting is kept as skipped, so
 * it is never run later either.
 */
export function callRequestsHeard(
  calls: CallRequestsStored,
  heard: ReadonlyArray<ScribeCallRequest>,
): CallRequestsStored {
  const list = [...calls.list];
  for (const request of heard) {
    if (
      list.some((entry) => sameRequest(entry, request)) ||
      list.filter(taken).length >= CALL_REQUESTS_PER_CALL_MAX ||
      list.length >= CALL_REQUESTS_HEARD_MAX
    )
      continue;
    const waiting = list.filter((entry) => entry.state === "waiting").length;
    list.push({
      at: request.at,
      ...(request.time === undefined ? {} : { time: request.time }),
      speaker: request.speaker,
      quote: request.quote,
      ask: request.ask,
      state: waiting >= CALL_REQUESTS_WAITING_MAX ? "skipped" : "waiting",
    });
  }
  return list.length === calls.list.length ? calls : { ...calls, list };
}

/** The call's cap is reached: nothing more it hears is run. */
export const callRequestsCapped = (calls: CallRequestsStored): boolean =>
  calls.list.filter(taken).length >= CALL_REQUESTS_PER_CALL_MAX;

export const callRequestRunning = (calls: CallRequestsStored): CallRequestEntry | undefined =>
  calls.list.find((entry) => entry.state === "running");

/** The request to run next: none while one runs, one at a time. */
export const callRequestNext = (calls: CallRequestsStored): CallRequestEntry | undefined =>
  callRequestRunning(calls) === undefined
    ? calls.list.find((entry) => entry.state === "waiting")
    : undefined;

const withEntry = (
  calls: CallRequestsStored,
  at: number,
  change: (entry: CallRequestEntry) => CallRequestEntry,
): CallRequestsStored => ({
  ...calls,
  list: calls.list.map((entry) => (entry.at === at ? change(entry) : entry)),
});

export const callRequestStarted = (
  calls: CallRequestsStored,
  at: number,
  boxId: string,
  now: number,
): CallRequestsStored => ({
  ...withEntry(calls, at, (entry) => ({ ...entry, state: "running", startedAt: now })),
  boxId,
});

export const callRequestEnded = (
  calls: CallRequestsStored,
  at: number,
  state: Extract<CallRequestState, "done" | "stopped" | "failed">,
  now: number,
): CallRequestsStored => withEntry(calls, at, (entry) => ({ ...entry, state, endedAt: now }));

/** Every request still waiting is left out: the person turned acting off, or stopped the call. */
export const callRequestsDropped = (calls: CallRequestsStored): CallRequestsStored =>
  calls.list.some((entry) => entry.state === "waiting")
    ? {
        ...calls,
        list: calls.list.map((entry) =>
          entry.state === "waiting" ? { ...entry, state: "skipped" as const } : entry,
        ),
      }
    : calls;

/**
 * Whether the running request's turn is over: its box is idle, and either showed it running
 * before or had long enough to.
 */
export function callRequestOver(input: {
  readonly entry: CallRequestEntry;
  readonly boxRunning: boolean;
  readonly seenRunning: boolean;
  readonly now: number;
}): boolean {
  if (input.boxRunning) return false;
  return (
    input.seenRunning || input.now - (input.entry.startedAt ?? 0) >= CALL_REQUEST_START_GRACE_MS
  );
}

/** What the bar shows: the running request, else the last one that finished and is not put away. */
export function callRequestShown(calls: CallRequestsStored): CallRequestEntry | undefined {
  const running = callRequestRunning(calls);
  if (running !== undefined) return running;
  const finished = calls.list.findLast(
    (entry) => entry.state === "done" || entry.state === "stopped" || entry.state === "failed",
  );
  return finished === undefined || finished.at === calls.hidden ? undefined : finished;
}

export const callRequestsWaiting = (calls: CallRequestsStored): number =>
  calls.list.filter((entry) => entry.state === "waiting").length;
