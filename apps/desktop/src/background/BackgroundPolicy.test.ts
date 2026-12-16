import { assert, describe, it } from "@effect/vitest";

import {
  isBackgroundLaunch,
  lastWindowClosedAction,
  linuxAutostartEntry,
  showsStillRunningNotice,
} from "./BackgroundPolicy.ts";

describe("BackgroundPolicy", () => {
  it("keeps the app running when the last window closes, wherever there is a way back", () => {
    for (const [platform, quitting, hasTray, expected] of [
      ["win32", false, true, "stay"],
      ["linux", false, true, "stay"],
      ["win32", false, false, "quit"],
      ["linux", false, false, "quit"],
      ["darwin", false, false, "stay"],
      // A quit already under way must not be asked for again.
      ["win32", true, false, "stay"],
      ["linux", true, true, "stay"],
    ] as const) {
      assert.equal(
        lastWindowClosedAction({ platform, quitting, hasTray }),
        expected,
        `${platform} quitting=${quitting} tray=${hasTray}`,
      );
    }
  });

  it("tells the person once, and never on a Mac or while quitting", () => {
    const base = {
      platform: "win32",
      action: "stay",
      quitting: false,
      alreadyShown: false,
    } as const;
    assert.isTrue(showsStillRunningNotice(base));
    assert.isTrue(showsStillRunningNotice({ ...base, platform: "linux" }));
    assert.isFalse(showsStillRunningNotice({ ...base, alreadyShown: true }));
    assert.isFalse(showsStillRunningNotice({ ...base, platform: "darwin" }));
    assert.isFalse(showsStillRunningNotice({ ...base, action: "quit" }));
    assert.isFalse(showsStillRunningNotice({ ...base, quitting: true }));
  });

  it("opens no window only for a sign-in launch of the installed app", () => {
    const base = { isPackaged: true, args: ["Tinkjam.exe", "--background"], openedAtLogin: false };
    assert.isTrue(isBackgroundLaunch({ ...base, platform: "win32" }));
    assert.isTrue(isBackgroundLaunch({ ...base, platform: "linux" }));
    assert.isFalse(isBackgroundLaunch({ ...base, platform: "win32", args: ["Tinkjam.exe"] }));
    assert.isFalse(isBackgroundLaunch({ ...base, platform: "win32", isPackaged: false }));
    assert.isFalse(isBackgroundLaunch({ ...base, platform: "darwin" }));
    assert.isTrue(
      isBackgroundLaunch({ ...base, platform: "darwin", args: [], openedAtLogin: true }),
    );
  });

  it("quotes the path in the Linux autostart entry", () => {
    const entry = linuxAutostartEntry({
      name: "Tinkjam",
      executablePath: '/home/a b/$apps/Tinkjam "new" 100%.AppImage',
    });
    assert.include(
      entry,
      'Exec="/home/a b/\\$apps/Tinkjam \\"new\\" 100%%.AppImage" --background\n',
    );
    assert.include(entry, "Name=Tinkjam\n");
  });
});
