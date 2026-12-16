import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";

import * as Electron from "electron";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import {
  BACKGROUND_LAUNCH_ARGUMENT,
  isBackgroundLaunch,
  linuxAutostartEntry,
} from "./BackgroundPolicy.ts";

export const START_AT_LOGIN_LABEL = "Start when I sign in to this computer";

type Environment = DesktopEnvironment.DesktopEnvironment["Service"];

/** A development build would register the bare Electron binary, so only installed apps offer it. */
export const isSupported = (environment: Pick<Environment, "isPackaged" | "platform">): boolean =>
  environment.isPackaged &&
  (environment.platform === "win32" ||
    environment.platform === "darwin" ||
    environment.platform === "linux");

/** Windows and macOS only: Electron has no login item on Linux. */
export function readSystemLoginItem(): boolean {
  return Electron.app.getLoginItemSettings({ args: [BACKGROUND_LAUNCH_ARGUMENT] }).openAtLogin;
}

/** Windows and macOS only: Electron has no login item on Linux. */
export function writeSystemLoginItem(enabled: boolean): void {
  Electron.app.setLoginItemSettings({ openAtLogin: enabled, args: [BACKGROUND_LAUNCH_ARGUMENT] });
}

const linuxAutostartPath = (environment: Environment): string =>
  environment.path.join(
    environment.appDataDirectory,
    "autostart",
    environment.linuxDesktopEntryName,
  );

export const read = Effect.fn("desktop.startAtLogin.read")(function* (): Effect.fn.Return<
  boolean,
  never,
  DesktopEnvironment.DesktopEnvironment | FileSystem.FileSystem
> {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  if (!isSupported(environment)) return false;
  if (environment.platform !== "linux") return readSystemLoginItem();
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .exists(linuxAutostartPath(environment))
    .pipe(Effect.orElseSucceed(() => false));
});

export const set = Effect.fn("desktop.startAtLogin.set")(function* (enabled: boolean) {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  yield* Effect.annotateCurrentSpan({ enabled });
  if (!isSupported(environment)) return;
  if (environment.platform !== "linux") {
    writeSystemLoginItem(enabled);
    return;
  }
  const fileSystem = yield* FileSystem.FileSystem;
  const entryPath = linuxAutostartPath(environment);
  if (!enabled) {
    yield* fileSystem.remove(entryPath, { force: true });
    return;
  }
  // An AppImage runs from a temporary mount; only the AppImage file itself survives a restart.
  const executablePath =
    Option.getOrUndefined(environment.appImagePath) ?? (yield* HostProcess.ExecutablePath);
  yield* fileSystem.makeDirectory(environment.path.dirname(entryPath), { recursive: true });
  yield* fileSystem.writeFileString(
    entryPath,
    linuxAutostartEntry({ name: environment.branding.baseName, executablePath }),
  );
});

/** True when the system started the app at sign-in, so it should not open a window. */
export const launchedInBackground = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  return isBackgroundLaunch({
    platform: environment.platform,
    isPackaged: environment.isPackaged,
    args: yield* HostProcess.Arguments,
    openedAtLogin:
      environment.isPackaged && environment.platform === "darwin"
        ? Electron.app.getLoginItemSettings().wasOpenedAtLogin
        : false,
  });
});
