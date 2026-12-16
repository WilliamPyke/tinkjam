export const BACKGROUND_LAUNCH_ARGUMENT = "--background";

export const STILL_RUNNING_NOTICE_TITLE = "Tinkjam is still running";

export function lastWindowClosedAction(input: {
  readonly platform: NodeJS.Platform;
  readonly quitting: boolean;
  readonly hasTray: boolean;
}): "quit" | "stay" {
  if (input.quitting || input.platform === "darwin") return "stay";
  // Without a tray icon there would be no way back to the app, or to Quit.
  return input.hasTray ? "stay" : "quit";
}

export function showsStillRunningNotice(input: {
  readonly platform: NodeJS.Platform;
  readonly action: "quit" | "stay";
  readonly quitting: boolean;
  readonly alreadyShown: boolean;
}): boolean {
  // On a Mac a closed window with the app still in the Dock is what people expect.
  return (
    input.platform !== "darwin" && input.action === "stay" && !input.quitting && !input.alreadyShown
  );
}

export function stillRunningNoticeBody(platform: NodeJS.Platform): string {
  return platform === "win32"
    ? "Your boards can still use this computer. To close Tinkjam fully, right-click its icon by the clock and choose Quit."
    : "Your boards can still use this computer. To close Tinkjam fully, choose Quit from its icon, or open it and press Ctrl+Q.";
}

export function isBackgroundLaunch(input: {
  readonly platform: NodeJS.Platform;
  readonly isPackaged: boolean;
  readonly args: ReadonlyArray<string>;
  readonly openedAtLogin: boolean;
}): boolean {
  if (!input.isPackaged) return false;
  // macOS login items cannot carry arguments; the system reports the login launch instead.
  if (input.platform === "darwin") return input.openedAtLogin;
  return input.args.includes(BACKGROUND_LAUNCH_ARGUMENT);
}

function quoteDesktopEntryArgument(value: string): string {
  return `"${value.replace(/[\\"`$]/g, (character) => `\\${character}`).replaceAll("%", "%%")}"`;
}

export function linuxAutostartEntry(input: {
  readonly name: string;
  readonly executablePath: string;
}): string {
  return [
    "[Desktop Entry]",
    "Type=Application",
    `Name=${input.name}`,
    `Exec=${quoteDesktopEntryArgument(input.executablePath)} ${BACKGROUND_LAUNCH_ARGUMENT}`,
    "Terminal=false",
    "X-GNOME-Autostart-enabled=true",
    "",
  ].join("\n");
}
