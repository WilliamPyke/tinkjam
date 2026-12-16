import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react";

import { TINKJAM_AGENT_PROMPT } from "~/branding";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import {
  SYNC_COMMANDS,
  SYNC_INSTALLS,
  SYNC_OS_NAMES,
  SYNC_OSES,
  type SyncOs,
} from "~/syncDownloads";

import { splitLinkClassName } from "../brand/SplitScreen";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { toastManager } from "../ui/toast";
import { syncStepCopy } from "./syncSteps";

/**
 * Tinkjam Sync for the chosen computer as the one button: its download, or its install command to
 * copy where a download would not open. The other systems are links that switch to them.
 */
export function SyncInstallAction({
  os,
  onChoose,
  size = "pill",
}: {
  readonly os: SyncOs;
  readonly onChoose: (os: SyncOs) => void;
  /** `pill` is the full-page call to action; `default` sits inside a dialog's steps. */
  readonly size?: "pill" | "default";
}) {
  const install = SYNC_INSTALLS[os];
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    timeout: 2000,
    target: "command",
    onError: () =>
      toastManager.add({
        type: "error",
        title: "Could not copy the install command",
        description:
          "Your browser did not allow it. Select the command below and copy it yourself.",
      }),
  });
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-y-3",
        size === "pill" ? "gap-x-4.5" : "gap-x-3.5 text-sm",
      )}
      data-sync-downloads
    >
      {install.method === "file" ? (
        install.files.map((file, index) =>
          index === 0 ? (
            <Button
              key={file.href}
              size={size}
              render={<a href={file.href} download />}
              data-sync-download
            >
              <DownloadIcon aria-hidden />
              Download for {SYNC_OS_NAMES[os]}
            </Button>
          ) : (
            <a
              key={file.href}
              href={file.href}
              download
              className={cn(splitLinkClassName, "inline-flex min-h-10 items-center")}
            >
              {file.kind}
            </a>
          ),
        )
      ) : (
        <Button
          size={size}
          onClick={() => copyToClipboard(install.command, undefined)}
          data-sync-copy-command
        >
          {isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          {/* Both labels share one cell, so the button keeps its width when it says Copied. */}
          <span className="grid">
            <span className={cn("col-start-1 row-start-1", isCopied && "invisible")}>
              Copy install command
            </span>
            <span className={cn("col-start-1 row-start-1", !isCopied && "invisible")}>Copied</span>
          </span>
        </Button>
      )}
      {SYNC_OSES.filter((other) => other !== os).map((other) => (
        <button
          key={other}
          type="button"
          className={cn(splitLinkClassName, "inline-flex min-h-10 items-center")}
          onClick={() => onChoose(other)}
        >
          Get it for {SYNC_OS_NAMES[other]}
        </button>
      ))}
    </div>
  );
}

/** The steps for the chosen computer, the first marked as where to start. */
export function SyncSteps({ os }: { readonly os: SyncOs }) {
  const install = SYNC_INSTALLS[os];
  const steps = syncStepCopy(os, install);
  return (
    <ol className="flex flex-col border-b border-border">
      {steps.map((step, index) => (
        <li key={step.text} className="flex gap-3.5 border-t border-border py-4 text-foreground">
          <span
            aria-hidden
            className={cn(
              "inline-flex size-6.5 shrink-0 items-center justify-center rounded-full text-ui-sm font-semibold",
              index === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {index + 1}
          </span>
          <span className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            <span className="font-semibold">{step.text}</span>
            {step.note === undefined ? null : (
              <span className="text-ui-sm text-muted-foreground">{step.note}</span>
            )}
            {index === 0 && install.method === "command" ? (
              <code
                className="font-mono text-ui-sm wrap-anywhere text-muted-foreground select-all"
                data-sync-command
              >
                {install.command}
              </code>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The page is looking for the computer, so nobody reloads it after approving it. The dot is
 * the app's stepped status pulse, and it holds still under reduced motion.
 */
export function WaitingForSync() {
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
      Waiting for Tinkjam Sync on this computer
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

/**
 * The other way to install: the person's coding agent does it. The request is written for that
 * agent, so it is copied whole and only shown to whoever asks to read it.
 */
function AgentRoute() {
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    timeout: 2000,
    target: "command",
    onError: () =>
      toastManager.add({
        type: "error",
        title: "Could not copy the instructions",
        description:
          "Your browser did not allow it. Press Read it, then select the instructions and copy them yourself.",
      }),
  });
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-border py-3"
      data-sync-agent-route
    >
      <p className="min-w-48 flex-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Rather have your coding agent do it?</span>{" "}
        Copy ready-made instructions and paste them into Claude Code, Codex or another coding agent
        on this computer.
      </p>
      <Popover>
        <PopoverTrigger render={<Button size="sm" variant="ghost" />}>Read it</PopoverTrigger>
        <PopoverPopup side="top" align="end" width="md">
          <div className="flex flex-col gap-2">
            <PopoverTitle>What the instructions say</PopoverTitle>
            <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs wrap-anywhere select-all">
              {TINKJAM_AGENT_PROMPT}
            </p>
            <p className="text-xs text-muted-foreground">
              It is written for your agent, not for you. Its last sentence is your permission for
              the agent to run the installer.
            </p>
          </div>
        </PopoverPopup>
      </Popover>
      <Button
        size="sm"
        variant="outline"
        onClick={() => copyToClipboard(TINKJAM_AGENT_PROMPT, undefined)}
        data-sync-agent-copy
      >
        {isCopied ? <CheckIcon /> : <CopyIcon />}
        <CopyLabel copied={isCopied}>Copy instructions</CopyLabel>
      </Button>
    </div>
  );
}

/** The terminal's way in, beside a download: one line that installs Tinkjam Sync and opens it. */
function CommandRoute({ os }: { readonly os: SyncOs }) {
  const command = SYNC_COMMANDS[os];
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    timeout: 2000,
    target: "command",
    onError: () =>
      toastManager.add({
        type: "error",
        title: "Could not copy the install command",
        description: "Your browser did not allow it. Select the command and copy it yourself.",
      }),
  });
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-border py-3"
      data-sync-command-route
    >
      <p className="min-w-48 flex-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Rather use a terminal?</span> One command
        installs Tinkjam Sync and opens it.
        <code className="mt-1.5 block font-mono wrap-anywhere select-all" data-sync-command>
          {command}
        </code>
      </p>
      <Button
        size="sm"
        variant="outline"
        onClick={() => copyToClipboard(command, undefined)}
        data-sync-command-copy
      >
        {isCopied ? <CheckIcon /> : <CopyIcon />}
        <CopyLabel copied={isCopied}>Copy command</CopyLabel>
      </Button>
    </div>
  );
}

/**
 * The ways to install besides the main button: one command in a terminal, where the button is a
 * download, and the person's own coding agent doing it.
 */
export function SyncOtherWays({ os }: { readonly os: SyncOs }) {
  return (
    <div className="flex flex-col" data-sync-other-ways>
      {SYNC_INSTALLS[os].method === "file" ? <CommandRoute os={os} /> : null}
      <AgentRoute />
    </div>
  );
}
