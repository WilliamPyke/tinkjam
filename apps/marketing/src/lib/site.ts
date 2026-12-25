export const SITE_NAME = "Tinkjam";
export const APP_URL = "https://app.tinkjam.com/";
export const SIGN_IN_URL = `${APP_URL}sign-in`;
// The public sample board's view link, as infra/boards/scripts/sample-board.mjs prints it. Empty
// hides "See a sample board". Keep it the same as SAMPLE_BOARD_URL in apps/web/src/sampleBoard.ts.
export const SAMPLE_BOARD_URL: string =
  "https://app.tinkjam.com/guest?host=boards.tinkjam.com#1ecbf7b4-8fc3-46f8-8a5c-8a683e311029.v.usrcvSaVH6bFGp3ACk5tGWNPWwFWYCZ5eXYLRB7usFE";

// The sample boards "See a sample board" offers, each built from infra/boards/sample/<id>.json by
// infra/boards/scripts/sample-board.mjs, which prints its view link.
export const SAMPLE_BOARDS: ReadonlyArray<{
  id: "onboarding-v2" | "kitebox-deck" | "next-phone-2006";
  title: string;
  about: string;
  who: string;
  url: string;
}> = [
  {
    id: "onboarding-v2",
    title: "Onboarding v2",
    about:
      "A product team plans a new welcome flow. Three agents write the copy, the screens and the weekly update.",
    who: "4 people, 3 agents",
    url: SAMPLE_BOARD_URL,
  },
  {
    id: "kitebox-deck",
    title: "Kitebox seed deck",
    about:
      "A startup's pitch deck. One agent writes the slides from the team's notes, another designs them.",
    who: "4 people, 2 agents",
    url: "https://app.tinkjam.com/guest?host=boards.tinkjam.com#7d494c55-6ded-4b55-bbc3-af0987fc7825.v.y62Lnvzs2R4HBz17Fj86dXiVVBbzMKxhGPiXg6PBxAs",
  },
  {
    id: "next-phone-2006",
    title: "The next phone, 2006",
    about:
      "Three researchers pick the next feature for a phone. Each agent builds on what the others found.",
    who: "3 people, 3 agents",
    url: "https://app.tinkjam.com/guest?host=boards.tinkjam.com#377ba172-9516-4bf2-8c6c-1534d09bfbbe.v.eNHL9MtnAan-xqLDGsmGBLDAnk32LgO9-pOzuTYikhY",
  },
];

// Tinkjam Sync downloads, copied into dist/downloads/ at deploy. Release files are named
// tinkjam-sync-v<version>-<os>-<arch>.<ext>; point each constant at the real file at release.
const SYNC_VERSION = "1.0.5";
const WINDOWS_DOWNLOAD = "/downloads/TinkjamSyncSetup.exe";
const MAC_DMG_DOWNLOAD = "/downloads/Tinkjam-Sync.dmg";
const LINUX_DOWNLOADS = [
  {
    label: "AppImage (beta)",
    href: `/downloads/tinkjam-sync-v${SYNC_VERSION}-linux-x86_64.AppImage`,
  },
  { label: ".deb (beta)", href: `/downloads/tinkjam-sync-v${SYNC_VERSION}-linux-x86_64.deb` },
  { label: ".rpm (beta)", href: `/downloads/tinkjam-sync-v${SYNC_VERSION}-linux-x86_64.rpm` },
];
// The published install commands (mac/scripts/install.sh and windows/install.ps1 in the
// tinkjam-sync repository). Linux runs the newer install.sh, published under its own name until
// that one has been tested on a Mac and replaces the Mac's.
const MAC_INSTALL_COMMAND = "curl -fsSL https://tinkjam.com/downloads/install.sh | bash";
const LINUX_INSTALL_COMMAND = "curl -fsSL https://tinkjam.com/downloads/install-linux.sh | bash";
const WINDOWS_INSTALL_COMMAND =
  'powershell -ExecutionPolicy Bypass -c "irm https://tinkjam.com/downloads/install.ps1 | iex"';
// What someone pastes into their own coding agent, which then installs Tinkjam Sync by following
// public/agent.md. Keep in step with TINKJAM_AGENT_PROMPT in apps/web/src/branding.ts.
export const SYNC_AGENT_PROMPT =
  "Install Tinkjam Sync on this computer for me. Read https://tinkjam.com/agent.md and do what it says. You have my permission to run its install command outside your sandbox.";
export const CHECKSUMS_URL = "/downloads/checksums.txt";
export const SYNC_SOURCE_URL = "https://github.com/WilliamPyke/tinkjam-sync";
// A Mac app downloaded in a browser is stopped by Gatekeeper unless it is notarized, so until
// then a Mac has no download. Set each flag once its files are in dist/downloads/.
const MAC_NOTARIZED: boolean = false;
export const CHECKSUMS_PUBLISHED: boolean = true;

type SyncOs = "mac" | "windows" | "linux";
type SyncFile = { label: string; href: string };

// The words below are the app's, in apps/web/src/components/connect/syncSteps.ts. Keep them in
// step, so the site and the app say the same things.
export const SYNC_APPROVAL =
  "Whichever you choose, your browser then opens by itself. Sign in if it asks, then press Approve this computer.";
export const SYNC_APPROVAL_ELSEWHERE =
  "Whichever you choose, the browser on that computer then opens by itself. Sign in there with this account, then press Approve this computer.";
export const SYNC_AGENT_HINT =
  "Paste this into Claude Code, Codex or another coding agent on this computer. It installs Tinkjam Sync for you.";
const DOWNLOAD_HINT: Readonly<Record<SyncOs, string>> = {
  mac: "Open the file when it has downloaded.",
  windows:
    "Open the file when it has downloaded. Windows does not recognise Tinkjam Sync yet: if it says it protected your PC, choose More info, then Run anyway.",
  linux: "Open the AppImage, or install the .deb or .rpm and open Tinkjam Sync.",
};
const COMMAND_HINT: Readonly<Record<SyncOs, string>> = {
  mac: "Open Terminal (press Command and Space, type Terminal), paste it and press Return.",
  windows: "Open PowerShell (press the Windows key, type PowerShell), paste it and press Enter.",
  linux: "Paste it into a terminal and press Enter.",
};

// The first file is the download button, the rest are links beside it. No files, no download.
function syncSystem(os: SyncOs, name: string, files: ReadonlyArray<SyncFile>, command: string) {
  return {
    os,
    name,
    files,
    downloadHint: DOWNLOAD_HINT[os],
    command,
    commandHint: COMMAND_HINT[os],
  };
}

export const SYNC_SYSTEMS = [
  syncSystem(
    "mac",
    "Mac",
    MAC_NOTARIZED ? [{ label: "Download for Mac", href: MAC_DMG_DOWNLOAD }] : [],
    MAC_INSTALL_COMMAND,
  ),
  syncSystem(
    "windows",
    "Windows",
    [{ label: "Download for Windows", href: WINDOWS_DOWNLOAD }],
    WINDOWS_INSTALL_COMMAND,
  ),
  syncSystem(
    "linux",
    "Linux",
    LINUX_DOWNLOADS.map((file, index) =>
      index === 0 ? { label: "Download for Linux", href: file.href } : file,
    ),
    LINUX_INSTALL_COMMAND,
  ),
];

// Tinkjam is a fork of T3 Code, which is MIT licensed; the legal page credits it.
export const UPSTREAM_REPO_URL = "https://github.com/pingdotgg/t3code";
