import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react";
import type { ReactNode } from "react";

import { TINKJAM_AGENT_PROMPT } from "~/branding";
import { isElectron } from "~/env";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import {
  SYNC_COMMANDS,
  SYNC_INSTALLS,
  SYNC_OS_NAMES,
  SYNC_OSES,
  type SyncOs,
  detectSyncOs,
} from "~/syncDownloads";

import { splitLinkClassName } from "../brand/SplitScreen";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import {
  SYNC_AGENT_HINT,
  SYNC_AGENT_HINT_ELSEWHERE,
  SYNC_APPROVAL,
  SYNC_APPROVAL_ELSEWHERE,
  SYNC_COMMAND_HINT,
  SYNC_DOWNLOAD_HINT,
  SYNC_FOR_ANOTHER_COMPUTER,
} from "./syncSteps";
import { ThisComputerSetting } from "./ThisComputer";

/** Whether Tinkjam Sync is being got for a computer other than the one this page is open on. */
const forAnotherComputer = (os: SyncOs) => isElectron || os !== detectSyncOs();

/**
 * The ways to get Tinkjam Sync on the chosen computer, as equals: the download where a browser
 * download opens, one command for a terminal, and a prompt for the person's own coding agent.
 * In the desktop app they are for another computer: this one is shown first, already in use.
 */
export function SyncWays({
  os,
  onChoose,
}: {
  readonly os: SyncOs;
  readonly onChoose: (os: SyncOs) => void;
}) {
  const install = SYNC_INSTALLS[os];
  const files = install.method === "file" ? install.files : [];
  const [download, ...otherFiles] = files;
  return (
    <div className="flex flex-col gap-3" data-sync-ways>
      {isElectron ? (
        <>
          <ThisComputerSetting />
          <p className="text-sm text-foreground" data-sync-another-computer>
            {SYNC_FOR_ANOTHER_COMPUTER}
          </p>
        </>
      ) : null}
      <p className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm text-muted-foreground">
        <span>
          For <span className="font-medium text-foreground">{SYNC_OS_NAMES[os]}</span>
        </span>
        {SYNC_OSES.filter((other) => other !== os).map((other) => (
          <button
            key={other}
            type="button"
            className={cn(splitLinkClassName, "inline-flex min-h-8 items-center")}
            onClick={() => onChoose(other)}
          >
            Get it for {SYNC_OS_NAMES[other]}
          </button>
        ))}
      </p>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {download === undefined ? null : (
          <Way title="Download the app" hint={SYNC_DOWNLOAD_HINT[os]} way="download">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
              <Button render={<a href={download.href} download />} data-sync-download>
                <DownloadIcon aria-hidden />
                Download for {SYNC_OS_NAMES[os]}
              </Button>
              {otherFiles.map((file) => (
                <a
                  key={file.href}
                  href={file.href}
                  download
                  className={cn(splitLinkClassName, "inline-flex min-h-8 items-center text-sm")}
                >
                  {file.kind}
                </a>
              ))}
            </div>
          </Way>
        )}
        <Way title="Run one command" hint={SYNC_COMMAND_HINT[os]} way="command">
          <CopyBox text={SYNC_COMMANDS[os]} what="the install command" mono />
        </Way>
        <Way
          title="Ask your coding agent"
          hint={forAnotherComputer(os) ? SYNC_AGENT_HINT_ELSEWHERE : SYNC_AGENT_HINT}
          way="agent"
        >
          <CopyBox text={TINKJAM_AGENT_PROMPT} what="the prompt" />
        </Way>
      </ul>
      <p className="text-sm text-muted-foreground">
        {forAnotherComputer(os) ? SYNC_APPROVAL_ELSEWHERE : SYNC_APPROVAL}
      </p>
    </div>
  );
}

function Way({
  title,
  hint,
  way,
  children,
}: {
  readonly title: string;
  readonly hint: string;
  readonly way: string;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2.5 py-4" data-sync-way={way}>
      <div className="flex flex-col gap-1">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="text-ui-sm text-muted-foreground">{hint}</p>
      </div>
      {children}
    </li>
  );
}

/** Text to paste somewhere else, whole and selectable, with the button that copies it. */
function CopyBox({
  text,
  what,
  mono = false,
}: {
  readonly text: string;
  /** What it is, in the message when the browser refuses to copy. */
  readonly what: string;
  readonly mono?: boolean;
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    timeout: 2000,
    target: "command",
    onError: () =>
      toastManager.add({
        type: "error",
        title: `Could not copy ${what}`,
        description: "Your browser did not allow it. Select the text and copy it yourself.",
      }),
  });
  return (
    <div className="flex flex-wrap items-start gap-2">
      <p
        className={cn(
          "min-w-48 flex-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-ui-sm wrap-anywhere text-foreground select-all",
          mono && "font-mono",
        )}
        data-sync-copy-text
      >
        {text}
      </p>
      {/* Two of these sit in one list: the name says which text each one copies. */}
      <Button
        aria-label={`${isCopied ? "Copied" : "Copy"} ${what}`}
        onClick={() => copyToClipboard(text, undefined)}
        data-sync-copy
      >
        {isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        <CopyLabel copied={isCopied}>Copy</CopyLabel>
      </Button>
    </div>
  );
}

/**
 * The page is looking for the computer, so nobody reloads it after approving it. The dot is
 * the app's stepped status pulse, and it holds still under reduced motion.
 */
export function WaitingForSync({ os }: { readonly os: SyncOs }) {
  return (
    <p
      role="status"
      className="flex items-center gap-2.5 text-sm text-muted-foreground"
      data-waiting-for-computer
    >
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full bg-primary motion-safe:animate-status-pulse"
      />
      {isElectron
        ? "Waiting for Tinkjam Sync on the other computer"
        : forAnotherComputer(os)
          ? "Waiting for Tinkjam Sync on that computer"
          : "Waiting for Tinkjam Sync on this computer"}
    </p>
  );
}

/** Two labels in one cell, so the button is as wide copied as not. */
export function CopyLabel({
  copied,
  children,
}: {
  readonly copied: boolean;
  readonly children: string;
}) {
  return (
    <span className="grid">
      <span className={cn("col-start-1 row-start-1", copied && "invisible")}>{children}</span>
      <span className={cn("col-start-1 row-start-1", !copied && "invisible")}>Copied</span>
    </span>
  );
}
