import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { SYNC_INSTALLS, SYNC_OS_NAMES, SYNC_OSES, type SyncOs } from "~/syncDownloads";

import { splitLinkClassName } from "../brand/SplitScreen";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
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
  /** Offers the other systems as links; left out where a control beside it already does. */
  readonly onChoose?: (os: SyncOs) => void;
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
        size === "pill" ? "gap-x-4.5" : "gap-x-3.5 text-ui-sm",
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
      {onChoose === undefined && install.method === "file" && install.files[0] !== undefined ? (
        <span className="font-mono text-2xs text-faint">
          {install.files[0].href.slice(install.files[0].href.lastIndexOf("/") + 1)}
        </span>
      ) : null}
      {onChoose === undefined && install.method === "command" ? (
        <code
          className="order-first basis-full rounded-md bg-sunken px-2.5 py-2 font-mono text-xs wrap-anywhere text-body ring-1 ring-inset ring-rule select-all"
          data-sync-command
        >
          {install.command}
        </code>
      ) : null}
      {(onChoose === undefined ? [] : SYNC_OSES.filter((other) => other !== os)).map((other) => (
        <button
          key={other}
          type="button"
          className={cn(splitLinkClassName, "inline-flex min-h-10 items-center")}
          onClick={() => onChoose?.(other)}
        >
          Get it for {SYNC_OS_NAMES[other]}
        </button>
      ))}
    </div>
  );
}

// Windows first, as most people who see this are on it; the order a row of three reads best in.
const SETUP_OSES: ReadonlyArray<SyncOs> = ["windows", "mac", "linux"];

/**
 * Getting Tinkjam Sync inside a dialog: the computer's kind as one control, then the steps
 * numbered, with the download or the command to copy under the first. `children` are steps the
 * caller adds after them.
 */
export function SyncSetup({
  os,
  onChoose,
  children,
}: {
  readonly os: SyncOs;
  readonly onChoose: (os: SyncOs) => void;
  readonly children?: ReactNode;
}) {
  const steps = syncStepCopy(os, SYNC_INSTALLS[os]);
  return (
    <div className="flex flex-col gap-4" data-sync-setup>
      <div className="flex">
        <ToggleGroup
          aria-label="Your computer"
          value={[os]}
          onValueChange={(value) => {
            const next = SYNC_OSES.find((candidate) => candidate === value[0]);
            if (next !== undefined) onChoose(next);
          }}
        >
          {SETUP_OSES.map((option) => (
            <Toggle key={option} value={option} data-sync-os={option}>
              {SYNC_OS_NAMES[option]}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <ol className="flex flex-col gap-4">
        {steps.map((step, index) => (
          <SetupStep key={step.text} number={index + 1} now={index === 0}>
            <p
              className={cn(
                "text-ui-sm font-medium",
                index === 0 ? "text-foreground" : "text-quiet",
              )}
            >
              {step.text}
            </p>
            {step.note === undefined ? null : (
              <p className="text-xs text-pretty text-quiet">{step.note}</p>
            )}
            {index === 0 ? (
              <div className="mt-2">
                <SyncInstallAction os={os} size="default" />
              </div>
            ) : null}
          </SetupStep>
        ))}
        {children}
      </ol>
    </div>
  );
}

/** One numbered step of a setup: the one to do now is ringed in the accent. */
export function SetupStep({
  number,
  now = false,
  children,
}: {
  readonly number: number;
  readonly now?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className={cn(
          "grid size-5.5 shrink-0 place-items-center rounded-full font-mono text-2xs ring-1 ring-inset",
          now ? "text-foreground ring-primary" : "text-faint ring-board-ring-strong",
        )}
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-px text-ui-sm">{children}</div>
    </li>
  );
}

/** The steps for the chosen computer, the first marked as where to start. */
export function SyncSteps({ os }: { readonly os: SyncOs }) {
  const install = SYNC_INSTALLS[os];
  const steps = syncStepCopy(os, install);
  return (
    <ol className="flex flex-col border-b border-border">
      {steps.map((step, index) => (
        <li key={step.text} className="flex gap-3 border-t border-border py-3.5 text-foreground">
          <span
            aria-hidden
            className={cn(
              "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-sm font-mono text-2xs font-medium",
              index === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {index + 1}
          </span>
          <span className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            <span className="text-ui-sm font-medium">{step.text}</span>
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
 * The page is looking for the computer, so nobody reloads it after approving it. The line itself
 * takes the app's stepped status pulse, and it holds still under reduced motion.
 */
export function WaitingForSync() {
  return (
    <p
      role="status"
      className="text-ui-sm text-muted-foreground motion-safe:animate-status-pulse"
      data-waiting-for-computer
    >
      Waiting for Tinkjam Sync on this computer
    </p>
  );
}
