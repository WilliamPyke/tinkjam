import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";

import * as Electron from "electron";

import * as DesktopAssets from "../app/DesktopAssets.ts";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import { makeComponentLogger } from "../app/DesktopObservability.ts";
import * as DesktopState from "../app/DesktopState.ts";
import * as ElectronApp from "../electron/ElectronApp.ts";
import * as DesktopWindow from "../window/DesktopWindow.ts";
import {
  lastWindowClosedAction,
  showsStillRunningNotice,
  STILL_RUNNING_NOTICE_TITLE,
  stillRunningNoticeBody,
} from "./BackgroundPolicy.ts";
import * as StartAtLogin from "./StartAtLogin.ts";

const LINUX_TRAY_ICON_SIZE = 32;

const BackgroundState = Schema.fromJsonString(
  Schema.Struct({
    startAtLoginDefaultApplied: Schema.optionalKey(Schema.Boolean),
    stillRunningNoticeShown: Schema.optionalKey(Schema.Boolean),
  }),
);
type BackgroundState = typeof BackgroundState.Type;
const decodeBackgroundState = Schema.decodeUnknownEffect(BackgroundState);
const encodeBackgroundState = Schema.encodeEffect(BackgroundState);

/** Keeps the app, and so this computer, available to boards after the window is closed. */
export class DesktopBackground extends Context.Service<
  DesktopBackground,
  {
    /** Call once Electron is ready: it owns what happens when the last window closes. */
    readonly start: Effect.Effect<void, never, Scope.Scope>;
  }
>()("@t3tools/desktop/background/DesktopBackground") {}

export class DesktopBackgroundTrayError extends Schema.TaggedError<DesktopBackgroundTrayError>()(
  "DesktopBackgroundTrayError",
  {
    operation: Schema.Literals(["create-tray", "show-notice"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Desktop tray operation "${this.operation}" failed.`;
  }
}

const { logInfo, logWarning } = makeComponentLogger("desktop-background");

/** @public */
export const make = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const assets = yield* DesktopAssets.DesktopAssets;
  const desktopState = yield* DesktopState.DesktopState;
  const desktopWindow = yield* DesktopWindow.DesktopWindow;
  const electronApp = yield* ElectronApp.ElectronApp;
  const fileSystem = yield* FileSystem.FileSystem;
  const runPromise = Effect.runPromiseWith(yield* Effect.context<never>());
  const statePath = environment.path.join(environment.stateDir, "background.json");
  const appName = environment.isDevelopment
    ? environment.displayName
    : environment.branding.baseName;
  const withServices = <A, E>(
    effect: Effect.Effect<A, E, DesktopEnvironment.DesktopEnvironment | FileSystem.FileSystem>,
  ) =>
    effect.pipe(
      Effect.provideService(DesktopEnvironment.DesktopEnvironment, environment),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
    );

  const readState = fileSystem.readFileString(statePath).pipe(
    Effect.flatMap(decodeBackgroundState),
    Effect.orElseSucceed((): BackgroundState => ({})),
  );
  const updateState = Effect.fn("desktop.background.updateState")(
    function* (patch: BackgroundState) {
      const encoded = yield* encodeBackgroundState({ ...(yield* readState), ...patch });
      yield* fileSystem.makeDirectory(environment.stateDir, { recursive: true });
      yield* fileSystem.writeFileString(statePath, encoded);
    },
    Effect.catch((error) => logWarning("could not save background state", { error })),
  );

  const openMain = desktopWindow.activate.pipe(
    Effect.catchCause((cause) => logWarning("could not open the window", { cause })),
  );

  const createTray = Effect.gen(function* () {
    if (environment.platform === "darwin") return Option.none<Electron.Tray>();
    const iconPaths = yield* assets.iconPaths;
    const iconPath = environment.platform === "win32" ? iconPaths.ico : iconPaths.png;
    if (Option.isNone(iconPath)) {
      yield* logWarning("no tray icon found; closing the window will quit");
      return Option.none<Electron.Tray>();
    }
    return yield* Effect.try({
      try: () => {
        const image = Electron.nativeImage.createFromPath(iconPath.value);
        // Windows picks the right size from the .ico; Linux trays draw a PNG as given.
        const tray = new Electron.Tray(
          environment.platform === "win32"
            ? image
            : image.resize({ width: LINUX_TRAY_ICON_SIZE, height: LINUX_TRAY_ICON_SIZE }),
        );
        tray.setToolTip(appName);
        return Option.some(tray);
      },
      catch: (cause) => new DesktopBackgroundTrayError({ operation: "create-tray", cause }),
    }).pipe(
      Effect.catch((error) =>
        logWarning("could not create the tray icon; closing the window will quit", {
          error,
        }).pipe(Effect.as(Option.none<Electron.Tray>())),
      ),
    );
  });

  const showStillRunningNotice = (tray: Electron.Tray) =>
    Effect.try({
      try: () => {
        const content = stillRunningNoticeBody(environment.platform);
        if (environment.platform === "win32") {
          tray.displayBalloon({ title: STILL_RUNNING_NOTICE_TITLE, content });
          return true;
        }
        if (!Electron.Notification.isSupported()) return false;
        new Electron.Notification({ title: STILL_RUNNING_NOTICE_TITLE, body: content }).show();
        return true;
      },
      catch: (cause) => new DesktopBackgroundTrayError({ operation: "show-notice", cause }),
    }).pipe(Effect.orElseSucceed(() => false));

  const start = Effect.gen(function* () {
    const startAtLoginSupported = StartAtLogin.isSupported(environment);
    if (startAtLoginSupported && (yield* readState).startAtLoginDefaultApplied !== true) {
      // Tinkjam Sync starts with the computer unless turned off; the app replaces it.
      yield* withServices(StartAtLogin.set(true)).pipe(
        Effect.catch((error) => logWarning("could not turn on start at sign-in", { error })),
      );
      yield* updateState({ startAtLoginDefaultApplied: true });
    }

    const tray = yield* Effect.acquireRelease(createTray, (created) =>
      Effect.sync(() => {
        if (Option.isSome(created) && !created.value.isDestroyed()) created.value.destroy();
      }),
    );

    if (Option.isSome(tray)) {
      const setMenu = (startAtLogin: boolean) => {
        if (tray.value.isDestroyed()) return;
        tray.value.setContextMenu(
          Electron.Menu.buildFromTemplate([
            { label: `Open ${appName}`, click: () => void runPromise(openMain) },
            ...(startAtLoginSupported
              ? [
                  { type: "separator" as const },
                  {
                    label: StartAtLogin.START_AT_LOGIN_LABEL,
                    type: "checkbox" as const,
                    checked: startAtLogin,
                    click: (item: Electron.MenuItem) =>
                      void runPromise(setStartAtLogin(item.checked)),
                  },
                ]
              : []),
            { type: "separator" },
            { label: "Quit", click: () => void runPromise(electronApp.quit) },
          ]),
        );
      };
      const setStartAtLogin = (enabled: boolean) =>
        withServices(StartAtLogin.set(enabled)).pipe(
          Effect.catch((error) => logWarning("could not change start at sign-in", { error })),
          Effect.andThen(withServices(StartAtLogin.read())),
          Effect.tap((actual) => Effect.sync(() => setMenu(actual))),
        );
      setMenu(yield* withServices(StartAtLogin.read()));
      tray.value.on("click", () => void runPromise(openMain));
    }

    yield* electronApp.on("window-all-closed", () => {
      void runPromise(
        Effect.gen(function* () {
          const quitting = yield* Ref.get(desktopState.quitting);
          const action = lastWindowClosedAction({
            platform: environment.platform,
            quitting,
            hasTray: Option.isSome(tray),
          });
          if (action === "quit") {
            yield* electronApp.quit;
            return;
          }
          if (
            Option.isNone(tray) ||
            !showsStillRunningNotice({
              platform: environment.platform,
              action,
              quitting,
              alreadyShown: (yield* readState).stillRunningNoticeShown === true,
            })
          ) {
            return;
          }
          if (yield* showStillRunningNotice(tray.value)) {
            yield* updateState({ stillRunningNoticeShown: true });
            yield* logInfo("told the person the app keeps running");
          }
        }).pipe(Effect.withSpan("desktop.background.windowAllClosed")),
      );
    });
  }).pipe(Effect.withSpan("desktop.background.start"));

  return DesktopBackground.of({ start });
});

export const layer = Layer.effect(DesktopBackground, make);
