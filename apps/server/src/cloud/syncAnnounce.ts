// @effect-diagnostics nodeBuiltinImport:off globalJsonInEffect:off - One small status file, written synchronously.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { EnvironmentConnectReachability } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ConnectReachability from "./ConnectReachability.ts";

/** The latest answer to "can boards reach this computer?", with the pid that answered. */
const SYNC_STATUS_FILE = "sync-status.json";

/** Where Tinkjam Sync is published; its launcher passes it on. */
export const SYNC_URL = Config.String("TINKJAM_SYNC_URL").pipe(
  Config.withDefault("https://trellium.org/sync.tgz"),
);

export const SYNC_CONNECTING_MESSAGE = "Connecting this computer to Tinkjam...";
export const SYNC_CONNECTED_MESSAGE =
  "Connected. You can close the browser tab; this computer stays connected while Tinkjam Sync runs.";
export const SYNC_SLOW_MESSAGE =
  "Still connecting. Tinkjam Sync keeps trying; the next line says what it is waiting on.";

// The server checks on its own only when the tunnel's readiness changes and every few minutes,
// and the first of those usually comes before Cloudflare routes a new tunnel. So this asks
// itself, often, until it answers; then never again.
const CHECK_INTERVAL = Duration.seconds(2);
/** Once connected, how often the status file says whether boards can still reach this computer. */
const KEEP_CHECKING_INTERVAL = Duration.seconds(30);
const SLOW_AFTER = Duration.seconds(90);

/**
 * A reachability answer as the status file keeps it. `kind` says who has to act on an answer that
 * is not "reachable": "retrying" is Sync's own wait, anything else needs the person. The apps
 * read it, so they do not depend on the wording of `fix`.
 */
export type SyncAnswer = EnvironmentConnectReachability & {
  readonly kind?: ConnectReachability.LinkStopped["kind"] | "retrying";
};

export const withKind = (
  result: EnvironmentConnectReachability,
  linkStopped: ConnectReachability.LinkStopped | null,
): SyncAnswer =>
  result.status === "reachable"
    ? result
    : {
        ...result,
        kind: result.cause === "not_linked" && linkStopped ? linkStopped.kind : "retrying",
      };

/**
 * True only for the relay's own "this computer was removed from the account". A request that
 * failed, a 5xx, a 401, a wrong clock and an account at its limit are other kinds or no answer,
 * and Sync keeps running through all of them.
 */
export const removedFromAccount = (answer: SyncAnswer) =>
  answer.status === "unreachable" && answer.cause === "not_linked" && answer.kind === "removed";

/** `t3 sync` provides this, and stops when the account has removed this computer. */
export class SyncStop extends Context.Service<
  SyncStop,
  { readonly removedFromAccount: Effect.Effect<void> }
>()("t3/cloud/syncAnnounce/SyncStop") {}

/**
 * Tells the person once this computer can be reached through its account, which is when their
 * boards can see it. Says so once if that takes long, and nothing more after it connects.
 * With `whenRemoved`, runs it and returns once the account has removed this computer.
 */
export const announceWhenReachable = Effect.fn("sync.announceWhenReachable")(function* (input: {
  readonly check: Effect.Effect<SyncAnswer>;
  readonly say: (line: string) => Effect.Effect<void>;
  /** Keeps each answer where the installer and `--status` can read it. */
  readonly record?: (result: SyncAnswer) => Effect.Effect<void>;
  readonly whenRemoved?: Effect.Effect<void>;
}) {
  yield* input.say(SYNC_CONNECTING_MESSAGE);
  const startedAt = yield* Clock.currentTimeMillis;
  let saidSlow = false;
  let saidCause: string | undefined;
  while (true) {
    const result = yield* input.check;
    if (input.record) yield* input.record(result);
    if (result.status === "reachable") {
      yield* input.say(SYNC_CONNECTED_MESSAGE);
      return "connected" as const;
    }
    if (input.whenRemoved && removedFromAccount(result)) {
      yield* input.whenRemoved;
      return "removed" as const;
    }
    const waited = (yield* Clock.currentTimeMillis) - startedAt;
    if (!saidSlow && waited >= Duration.toMillis(SLOW_AFTER)) {
      saidSlow = true;
      yield* input.say(SYNC_SLOW_MESSAGE);
    }
    // Once it is slow, say what it waits on, and again whenever that changes.
    if (saidSlow && result.cause !== saidCause) {
      saidCause = result.cause;
      yield* input.say(`  Waiting on: ${result.reason} (${result.cause}) ${result.fix}`);
    }
    yield* Effect.sleep(CHECK_INTERVAL);
  }
});

const T3_WORDS = /\bT3\b|`t3 /;

/**
 * The reachability answer in Tinkjam Sync's words. The reasons are shared with T3 Code, and
 * their fixes name T3 Code and `t3` commands, which nobody using Sync has; Sync keeps trying by
 * itself, and installing again is the one thing a person can do.
 */
export const inSyncWords = (
  result: EnvironmentConnectReachability,
): EnvironmentConnectReachability =>
  result.status === "reachable"
    ? result
    : {
        ...result,
        reason: result.reason
          .replaceAll("T3 Connect", "Tinkjam")
          .replaceAll("T3 server", "Tinkjam Sync")
          .replaceAll("T3 Code", "Tinkjam Sync"),
        fix: T3_WORDS.test(result.fix)
          ? "Nothing to do: Tinkjam Sync keeps trying. If it stays like this, quit Tinkjam Sync and open it again."
          : result.fix,
      };

/** Runs only for `t3 sync`; other presentations print their own access details. */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    if (config.startupPresentation !== "sync") return;
    const reachability = yield* ConnectReachability.ConnectReachability;
    const secrets = yield* ServerSecretStore.ServerSecretStore;
    // Without `t3 sync` around it there is nobody to stop, and it reports as it always did.
    const whenRemoved = Option.getOrUndefined(
      yield* Effect.serviceOption(SyncStop),
    )?.removedFromAccount;
    const statusPath = NodePath.join(config.stateDir, SYNC_STATUS_FILE);
    const record = (result: SyncAnswer) =>
      Effect.sync(() => {
        try {
          NodeFS.writeFileSync(statusPath, `${JSON.stringify({ pid: process.pid, ...result })}\n`);
        } catch {
          // The installer then reports that it timed out instead of the state.
        }
      });
    const check = Effect.gen(function* () {
      const result = inSyncWords(yield* reachability.check);
      const linkStopped = yield* ConnectReachability.readLinkStopped.pipe(
        Effect.provideService(ServerSecretStore.ServerSecretStore, secrets),
      );
      return withKind(result, linkStopped);
    });
    // The apps show "Connected" from this file, so it keeps saying what is true after the first yes.
    const keepRecording = Effect.gen(function* () {
      while (true) {
        yield* Effect.sleep(KEEP_CHECKING_INTERVAL);
        const answer = yield* check;
        yield* record(answer);
        if (whenRemoved && removedFromAccount(answer)) return yield* whenRemoved;
      }
    });
    yield* announceWhenReachable({
      check,
      say: Console.log,
      record,
      ...(whenRemoved ? { whenRemoved } : {}),
    }).pipe(
      Effect.flatMap((outcome) => (outcome === "removed" ? Effect.void : keepRecording)),
      Effect.forkScoped,
    );
  }),
);
