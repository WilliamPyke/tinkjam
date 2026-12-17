import type { SyncOs } from "~/syncDownloads";

/** What Tinkjam Sync needs on a computer, said before anyone is asked to install it. */
export const SYNC_NEEDS_AGENT =
  "Needs Claude Code or Codex installed and signed in on your computer.";

/** What happens after any of the ways to install, said once under them. */
export const SYNC_APPROVAL =
  "Whichever you choose, your browser then opens by itself. Sign in if it asks, then press Approve this computer.";

/** The same, when the computer being set up is not the one this page is open on. */
export const SYNC_APPROVAL_ELSEWHERE =
  "Whichever you choose, the browser on that computer then opens by itself. Sign in there with this account, then press Approve this computer.";

/** What to do with the downloaded file. */
export const SYNC_DOWNLOAD_HINT: Readonly<Record<SyncOs, string>> = {
  mac: "Open the file when it has downloaded.",
  windows:
    "Open the file when it has downloaded. Windows does not recognise Tinkjam Sync yet: if it says it protected your PC, choose More info, then Run anyway.",
  linux: "Open the AppImage, or install the .deb or .rpm and open Tinkjam Sync.",
};

/** Where the install command goes. */
export const SYNC_COMMAND_HINT: Readonly<Record<SyncOs, string>> = {
  mac: "Open Terminal (press Command and Space, type Terminal), paste it and press Return.",
  windows: "Open PowerShell (press the Windows key, type PowerShell), paste it and press Enter.",
  linux: "Paste it into a terminal and press Enter.",
};

/** In the desktop app, which is already this computer's way in. */
export const SYNC_FOR_ANOTHER_COMPUTER =
  "To use another computer too, get Tinkjam Sync on that one.";

export const SYNC_AGENT_HINT_ELSEWHERE =
  "Paste this into Claude Code, Codex or another coding agent on that computer. It installs Tinkjam Sync for you.";

export const SYNC_AGENT_HINT =
  "Paste this into Claude Code, Codex or another coding agent on this computer. It installs Tinkjam Sync for you.";
