// Scribe's app must outlive this server, so it is started with Node directly: the spawner ends
// what it started with its scope.
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

/** What this server needs of the system to start Scribe's own app. Tests give a fake. */
export interface ScribeApp {
  /** The default value of a registry key, on Windows; null when it has none or cannot be read. */
  readonly registryDefault: (key: string) => Effect.Effect<string | null>;
  /** Starts `exe` with `args` on its own, never through a shell; false when it did not start. */
  readonly launch: (exe: string, args: ReadonlyArray<string>) => Effect.Effect<boolean>;
}

const REG_TIMEOUT_MS = 3_000;

/** The value in what `reg query <key> /ve` prints. Its `(Default)` label is in the system's language. */
export const registryDefaultOf = (printed: string): string | null => {
  for (const line of printed.split(/\r?\n/)) {
    const value = /\sREG_(?:EXPAND_)?SZ\s+(.*\S)\s*$/.exec(line)?.[1];
    if (value !== undefined) return value;
  }
  return null;
};

/** The program a `shell\open\command` value runs, with `%NAME%` taken from `env`. */
export const programOfOpenCommand = (
  command: string,
  env: Readonly<Record<string, string | undefined>>,
): string | null => {
  const text = command.trim();
  const program = text.startsWith('"')
    ? /^"([^"]+)"/.exec(text)?.[1]
    : (/^(.*?\.exe)(?=\s|$)/i.exec(text)?.[1] ?? text.split(/\s/)[0]);
  if (program === undefined || program === "") return null;
  const expanded = program.replace(/%([^%]+)%/g, (whole, name: string) => {
    const key = Object.keys(env).find((one) => one.toLowerCase() === name.toLowerCase());
    return key === undefined ? whole : (env[key] ?? whole);
  });
  return expanded.includes("%") ? null : expanded;
};

export const nodeScribeApp: ScribeApp = {
  registryDefault: (key) =>
    Effect.callback<string | null>((resume) => {
      // The system's own reg.exe, by its full path: never one found first on PATH.
      // @effect-diagnostics-next-line processEnvInEffect:off
      const reg = NodePath.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe");
      NodeChildProcess.execFile(
        reg,
        ["query", key, "/ve"],
        { timeout: REG_TIMEOUT_MS, windowsHide: true, encoding: "utf8", shell: false },
        (error, stdout) =>
          resume(Effect.succeed(error === null ? registryDefaultOf(stdout) : null)),
      );
    }),
  launch: (exe, args) =>
    Effect.callback<boolean>((resume) => {
      let answered = false;
      const answer = (started: boolean) => {
        if (answered) return;
        answered = true;
        resume(Effect.succeed(started));
      };
      try {
        const child = NodeChildProcess.spawn(exe, [...args], {
          detached: true,
          shell: false,
          stdio: "ignore",
          // As when a `scribe:` link opens it: hidden, a first launch could keep its window hidden.
          windowsHide: false,
        });
        child.once("error", () => answer(false));
        child.once("spawn", () => {
          child.unref();
          answer(true);
        });
      } catch {
        answer(false);
      }
    }),
};
