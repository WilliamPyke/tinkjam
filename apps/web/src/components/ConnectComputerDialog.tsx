import {
  RelayConnectionRegistration,
  RelayConnectionTarget,
} from "@t3tools/client-runtime/connection";
import type { EnvironmentId } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { BotIcon, LaptopIcon } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { create } from "zustand";

import { environmentCatalog } from "~/connection/catalog";
import { cn } from "~/lib/utils";
import { useEnvironmentProviders } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  SYNC_INSTALLS,
  SYNC_OS_NAMES,
  SYNC_OSES,
  type SyncOs,
  detectSyncOs,
} from "~/syncDownloads";

import { artAgentFor, type ArtAgent } from "./brand/agentArt";
import { ArtCard, ArtConnector, BrandArtPanel, LaptopGlyph } from "./brand/BrandArtPanel";
import { Copyright, SplitHeading, SplitScreen, splitLinkClassName } from "./brand/SplitScreen";
import { useT3ConnectAuthPrompt } from "./clerk/useT3ConnectAuthPrompt";
import { SyncInstallAction, SyncSteps, WaitingForSync } from "./connect/GetSync";
import { syncStepCopy } from "./connect/syncSteps";
import {
  type AgentState,
  type BringAgentComputer,
  agentSignInHint,
  computerAgentStates,
} from "./guest/bringAgent.logic";
import {
  ConnectComputerRoutes,
  CopyAppLink,
  WaitingForComputer,
  onPhoneOrTablet,
} from "./guest/BringAgentDialog";
import { ComputerRow, ComputersLoading, ComputersNotLoaded } from "./guest/ComputerRow";
import { useRemoveComputer, useYourComputers } from "./guest/yourComputers";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Toggle, ToggleGroup } from "./ui/toggle-group";

const DISCOVERY_REFRESH_MS = 4_000;

const useConnectComputerStore = create<{ readonly open: boolean }>(() => ({ open: false }));

/** The one way in to a person's own agents, from the sidebar, Settings and the command menu. */
export function openConnectComputer(): void {
  useConnectComputerStore.setState({ open: true });
}

const closeConnectComputer = () => useConnectComputerStore.setState({ open: false });

/** Connecting a computer, in a dialog over the app: get Tinkjam Sync, then the computer and its agents. */
export function ConnectComputerDialogHost() {
  const open = useConnectComputerStore((state) => state.open);
  return (
    <Dialog open={open} onOpenChange={(next) => useConnectComputerStore.setState({ open: next })}>
      <DialogPopup aria-label="Connect a computer" data-connect-computer>
        {open ? <ConnectComputerDialogBody /> : null}
      </DialogPopup>
    </Dialog>
  );
}

function ConnectComputerDialogBody() {
  const { list, connected, another } = useConnectFlow(false);
  const done = (
    <Button render={<Link to="/" onClick={closeConnectComputer} />}>Go to my boards</Button>
  );
  if (connected !== undefined) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>You're connected</DialogTitle>
          <DialogDescription className="wrap-anywhere" data-computer-connected>
            {connected.name}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <ConnectedAgents computer={connected} />
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={another}>
            Connect another computer
          </Button>
          {done}
        </DialogFooter>
      </>
    );
  }
  return <GetSyncDialog list={list} onSkip={closeConnectComputer} />;
}

/** The numbered circle of a step: the one to do now is ringed in the accent. */
function StepNumber({ index, now }: { readonly index: number; readonly now: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5.5 shrink-0 place-items-center rounded-full font-mono text-2xs ring-1 ring-inset",
        now ? "text-foreground ring-primary" : "text-faint ring-board-ring-strong",
      )}
    >
      {index + 1}
    </span>
  );
}

/** Getting Tinkjam Sync, in the dialog: the computer's kind, the two steps, and what it waits for. */
function GetSyncDialog({
  list,
  onSkip,
}: {
  readonly list: ReturnType<typeof useYourComputers>;
  readonly onSkip: () => void;
}) {
  const [os, setOs] = useState(detectSyncOs);
  const removeComputer = useRemoveComputer();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  const { computers, withAccount, signedIn } = list;
  const steps = os === null ? [] : syncStepCopy(os, SYNC_INSTALLS[os]);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Connect your computer</DialogTitle>
        <DialogDescription>
          Tinkjam Sync is a small app. It lets your own agent work on your boards.
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {os === null ? (
          <div className="flex flex-col gap-3 text-ui-sm" data-sync-other-device>
            <p>
              Agents run on a computer, not on a phone or tablet. Open Tinkjam on your Mac or PC,
              sign in, and connect it from there.
            </p>
            <CopyAppLink />
          </div>
        ) : (
          <>
            <div className="flex">
              <ToggleGroup
                aria-label="Your computer"
                value={[os]}
                onValueChange={(value) => {
                  const next = SYNC_OSES.find((candidate) => candidate === value[0]);
                  if (next !== undefined) setOs(next);
                }}
              >
                {SYNC_DIALOG_OSES.map((option) => (
                  <Toggle key={option} value={option} data-sync-os={option}>
                    {SYNC_OS_NAMES[option]}
                  </Toggle>
                ))}
              </ToggleGroup>
            </div>
            <ol className="flex flex-col gap-4">
              {steps.map((step, index) => (
                <li key={step.text} className="flex gap-3">
                  <StepNumber index={index} now={index === 0} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 pt-px">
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
                  </div>
                </li>
              ))}
            </ol>
            {!withAccount ? (
              <div>
                <Button
                  variant="outline"
                  render={<Link to="/settings/connections" onClick={onSkip} />}
                >
                  Add my computer
                </Button>
              </div>
            ) : !signedIn ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ui-sm text-quiet">
                Sign in here with the same account, so your boards find your computer.
                <Button size="sm" variant="outline" onClick={openAuthPrompt}>
                  Sign in
                </Button>
              </p>
            ) : list.failed ? (
              <ComputersNotLoaded onRetry={list.refresh} />
            ) : list.loading ? (
              <ComputersLoading />
            ) : (
              <div
                role="status"
                className="flex min-h-9.5 items-center gap-2.5 rounded-lg bg-sunken px-3 text-ui-sm text-body ring-1 ring-inset ring-rule"
                data-waiting-for-computer
              >
                <LaptopIcon aria-hidden className="size-3.5 shrink-0 text-quiet" />
                <span className="min-w-0 flex-1">Waiting for Tinkjam Sync on this computer</span>
                <span className="shrink-0 font-mono text-2xs text-faint">Not found yet</span>
              </div>
            )}
          </>
        )}
        {computers.length > 0 ? (
          <section className="flex flex-col gap-2" data-your-computers>
            <h2 className="text-xs font-medium text-quiet">Your computers</h2>
            <ul className="flex flex-col gap-2">
              {computers.map((computer) => (
                <ComputerRow
                  key={computer.environmentId}
                  computer={computer}
                  thisComputer={list.primaryIds.has(computer.environmentId)}
                  onRetry={() => list.retry(computer)}
                  onRemove={
                    list.primaryIds.has(computer.environmentId)
                      ? null
                      : () => removeComputer.remove(computer)
                  }
                  removeQuestion={removeComputer.question(computer.name)}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </DialogPanel>
      <DialogFooter className="sm:items-center sm:justify-between">
        <p className="text-xs text-quiet max-sm:hidden">You can connect it later in Settings.</p>
        <Button variant="ghost" onClick={onSkip} data-connect-skip>
          Skip for now
        </Button>
      </DialogFooter>
    </>
  );
}

// Windows first, as most people who see this are on it; the order a row of three reads best in.
const SYNC_DIALOG_OSES: ReadonlyArray<SyncOs> = ["windows", "mac", "linux"];

/** Opens this browser's connection to each of the person's computers that comes online. */
function useAddComputersComingOnline(computers: ReadonlyArray<BringAgentComputer>) {
  const registerEnvironment = useAtomCommand(environmentCatalog.register, {
    reportFailure: false,
  });
  const added = useRef(new Set<EnvironmentId>());
  const newlyOnline = computers.filter((computer) => computer.status === "online");
  const newlyOnlineKey = newlyOnline.map((computer) => computer.environmentId).join("\n");
  const addNewlyOnline = useEffectEvent(() => {
    for (const computer of newlyOnline) {
      if (added.current.has(computer.environmentId)) continue;
      added.current.add(computer.environmentId);
      void registerEnvironment(
        new RelayConnectionRegistration({
          target: new RelayConnectionTarget({
            environmentId: computer.environmentId,
            label: computer.name,
          }),
        }),
      );
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens this browser's connection to a computer the account says just came online
  useEffect(() => {
    if (newlyOnlineKey !== "") addNewlyOnline();
  }, [newlyOnlineKey]);
}

const NO_COMPUTERS: ReadonlySet<EnvironmentId> = new Set();

const readyIds = (computers: ReadonlyArray<BringAgentComputer>) =>
  new Set(
    computers
      .filter((computer) => computer.status === "ready")
      .map((computer) => computer.environmentId),
  );

interface ConnectComputerFlowProps {
  /** Top right of the page, such as a way to close it. */
  readonly corner: ReactNode;
  /** A line above the heading, such as which step of a first run this is. */
  readonly eyebrow?: string;
  readonly onSkip: () => void;
  /** What to do next once a computer is connected. */
  readonly done: ReactNode;
  /** A computer connected before this opened counts as the one set up. */
  readonly countConnected?: boolean;
}

/** The person's computers while they connect one: the list, and the one that just connected. */
function useConnectFlow(countConnected: boolean) {
  const list = useYourComputers({ active: true, pollEveryMs: DISCOVERY_REFRESH_MS });
  useAddComputersComingOnline(list.computers);
  // The computers already connected when this opened, once the account has said: a computer
  // that connects after that is the one just set up.
  const [before, setBefore] = useState<ReadonlySet<EnvironmentId> | null>(
    countConnected ? NO_COMPUTERS : null,
  );
  if (before === null && !list.loading) setBefore(readyIds(list.computers));
  const connected =
    before === null
      ? undefined
      : list.computers.find(
          (computer) => computer.status === "ready" && !before.has(computer.environmentId),
        );
  return { list, connected, another: () => setBefore(readyIds(list.computers)) };
}

/** Getting Tinkjam Sync, then the computer it connected and its agents, as a full page. */
export function ConnectComputerFlow(props: ConnectComputerFlowProps) {
  const { list, connected, another } = useConnectFlow(props.countConnected === true);
  return connected === undefined ? (
    <GetSyncScreen list={list} flow={props} />
  ) : (
    <ConnectedScreen computer={connected} flow={props} onAnother={another} />
  );
}

function GetSyncScreen({
  list,
  flow,
}: {
  readonly list: ReturnType<typeof useYourComputers>;
  readonly flow: ConnectComputerFlowProps;
}) {
  const [os, setOs] = useState(detectSyncOs);
  const removeComputer = useRemoveComputer();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  const { computers, withAccount, signedIn } = list;
  return (
    <SplitScreen
      corner={flow.corner}
      footer={<Copyright />}
      art={
        <BrandArtPanel headline={{ kind: "bring" }}>
          <ComputerCard name="Your computer" line="Tinkjam Sync not found yet" />
          <ArtConnector tone="waiting" />
          <AgentCard agent={null} chip="Not connected" faded>
            Your agent will show up here, as a box on the board.
          </AgentCard>
        </BrandArtPanel>
      }
    >
      <StepEyebrow>{flow.eyebrow}</StepEyebrow>
      <SplitHeading>Connect your computer</SplitHeading>
      <p className="mt-2 text-ui-sm text-muted-foreground">
        Tinkjam Sync lets your own agent work on the board.
      </p>
      {os === null ? (
        <div className="mt-6 flex flex-col gap-3 text-ui-sm" data-sync-other-device>
          <p>
            Agents run on a computer, not on a phone or tablet. Open Tinkjam on your Mac or PC, sign
            in, and connect it from there.
          </p>
          <CopyAppLink />
        </div>
      ) : (
        <>
          <div className="mt-7">
            <SyncInstallAction os={os} onChoose={setOs} />
          </div>
          <div className="mt-9">
            <SyncSteps os={os} />
          </div>
          <div className="mt-6 flex flex-col gap-3">
            {!withAccount ? (
              <div>
                <Button
                  variant="outline"
                  render={<Link to="/settings/connections" onClick={flow.onSkip} />}
                >
                  Add my computer
                </Button>
              </div>
            ) : !signedIn ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ui-sm text-muted-foreground">
                Sign in here with the same account, so your boards find your computer.
                <Button size="sm" variant="outline" onClick={openAuthPrompt}>
                  Sign in
                </Button>
              </p>
            ) : list.failed ? (
              <ComputersNotLoaded onRetry={list.refresh} />
            ) : list.loading ? (
              <ComputersLoading />
            ) : (
              <WaitingForSync />
            )}
          </div>
        </>
      )}
      <p className="mt-6 text-ui-sm text-muted-foreground">
        <button
          type="button"
          className={cn(splitLinkClassName, "inline-flex min-h-10 items-center")}
          onClick={flow.onSkip}
        >
          Skip for now
        </button>
        . You can connect it later in Settings.
      </p>
      {computers.length > 0 ? (
        <section className="mt-9 flex flex-col gap-2" data-your-computers>
          <h2 className="text-xs font-medium text-muted-foreground">Your computers</h2>
          <ul className="flex flex-col gap-2">
            {computers.map((computer) => (
              <ComputerRow
                key={computer.environmentId}
                computer={computer}
                thisComputer={list.primaryIds.has(computer.environmentId)}
                onRetry={() => list.retry(computer)}
                onRemove={
                  list.primaryIds.has(computer.environmentId)
                    ? null
                    : () => removeComputer.remove(computer)
                }
                removeQuestion={removeComputer.question(computer.name)}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </SplitScreen>
  );
}

const AGENT_STATE_TEXT: Record<AgentState, string> = {
  ready: "Ready",
  checking: "Checking…",
  "signed-out": "Not signed in",
  broken: "Did not start",
  "turned-off": "Turned off",
  "not-installed": "Not installed",
};

function ConnectedScreen({
  computer,
  flow,
  onAnother,
}: {
  readonly computer: BringAgentComputer;
  readonly flow: ConnectComputerFlowProps;
  readonly onAnother: () => void;
}) {
  const providers = useEnvironmentProviders().get(computer.environmentId) ?? [];
  const agents = computerAgentStates(providers);
  const readyArt = agents
    .filter((agent) => agent.state === "ready")
    .map((agent) => artAgentFor(agent.driver))
    .filter((agent): agent is ArtAgent => agent !== null);
  const firstReady = agents.find((agent) => agent.state === "ready");
  return (
    <SplitScreen
      corner={flow.corner}
      footer={<Copyright />}
      art={
        <BrandArtPanel
          headline={readyArt.length > 0 ? { kind: "on", agents: readyArt } : { kind: "bring" }}
        >
          <ComputerCard name={computer.name} line="Connected" connected />
          <ArtConnector tone="connected" />
          {firstReady === undefined ? null : (
            <AgentCard
              agent={artAgentFor(firstReady.driver)}
              name={artAgentFor(firstReady.driver)?.name ?? firstReady.name}
              chip="Ready"
            >
              Send me something from any board and I'll start.
            </AgentCard>
          )}
        </BrandArtPanel>
      }
    >
      <span
        aria-hidden
        className="inline-flex size-9 items-center justify-center rounded-lg bg-success/14 text-success-foreground"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-6"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
      <SplitHeading className="mt-5.5">You're connected</SplitHeading>
      <p className="mt-2 text-ui-sm wrap-anywhere text-muted-foreground" data-computer-connected>
        {computer.name}
      </p>
      <div className="mt-6.5">
        <ConnectedAgents computer={computer} />
      </div>
      <div className="mt-7.5 flex flex-wrap items-center gap-x-4.5 gap-y-3">
        {flow.done}
        <button type="button" className={splitLinkClassName} onClick={onAnother}>
          Connect another computer
        </button>
      </div>
    </SplitScreen>
  );
}

/** The agents on a computer that just connected, each with how it is, and what to do when none is ready. */
function ConnectedAgents({ computer }: { readonly computer: BringAgentComputer }) {
  const providers = useEnvironmentProviders().get(computer.environmentId) ?? [];
  const agents = computerAgentStates(providers);
  const firstReady = agents.find((agent) => agent.state === "ready");
  const signedOutAgent = agents.find((agent) => agent.state === "signed-out");
  return (
    <>
      {providers.length === 0 ? (
        <p role="status" className="text-ui-sm text-muted-foreground">
          {computer.name} is still checking its agents.
        </p>
      ) : (
        <ul className="flex flex-col border-b border-border" data-connected-agents>
          {agents.map((agent) => {
            const art = artAgentFor(agent.driver);
            return (
              <li
                key={agent.driver}
                className="flex items-center gap-3 border-t border-border py-3 text-ui-sm font-medium text-foreground"
                data-agent-state={agent.state}
              >
                {art === null ? (
                  <BotIcon aria-hidden className="size-6.5 text-muted-foreground" />
                ) : (
                  <img src={art.icon} alt="" className="size-6.5" />
                )}
                {art?.name ?? agent.name}
                <span
                  className={
                    agent.state === "ready"
                      ? "ms-auto text-ui-sm font-medium text-success-foreground"
                      : "ms-auto text-ui-sm font-medium text-muted-foreground"
                  }
                >
                  {AGENT_STATE_TEXT[agent.state]}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {firstReady === undefined && signedOutAgent !== undefined ? (
        <p className="mt-4 text-ui-sm text-muted-foreground">
          {agentSignInHint(signedOutAgent.driver, signedOutAgent.name)}
        </p>
      ) : null}
      {providers.length > 0 && agents.every((agent) => agent.state === "not-installed") ? (
        <p className="mt-4 text-ui-sm text-muted-foreground">
          To bring an agent, install{" "}
          <a
            href="https://claude.com/product/claude-code"
            target="_blank"
            rel="noreferrer"
            className={splitLinkClassName}
          >
            Claude Code
          </a>{" "}
          or{" "}
          <a
            href="https://developers.openai.com/codex"
            target="_blank"
            rel="noreferrer"
            className={splitLinkClassName}
          >
            Codex
          </a>{" "}
          on {computer.name}, then sign in with your Claude or ChatGPT account.
        </p>
      ) : null}
    </>
  );
}

/** Which step of a first run a page is, above its heading. */
export function StepEyebrow({ children }: { readonly children: string | undefined }) {
  return children === undefined ? null : (
    <p className="mb-2 text-xs font-medium text-muted-foreground">{children}</p>
  );
}

function ComputerCard({
  name,
  line,
  connected = false,
}: {
  readonly name: string;
  readonly line: string;
  readonly connected?: boolean;
}) {
  return (
    <ArtCard className="bottom-30 left-13 w-57.5 p-4">
      <LaptopGlyph className="h-5 w-6 text-muted-foreground" />
      <div className="mt-3 truncate text-ui-sm font-medium">{name}</div>
      <div className={connected ? "font-medium text-success-foreground" : "text-muted-foreground"}>
        {line}
      </div>
    </ArtCard>
  );
}

function AgentCard({
  agent,
  name = "Your agent",
  chip,
  faded = false,
  children,
}: {
  readonly agent: ArtAgent | null;
  readonly name?: string;
  readonly chip: string;
  readonly faded?: boolean;
  readonly children: string;
}) {
  return (
    <ArtCard className={faded ? "right-12 bottom-28 w-70 opacity-75" : "right-12 bottom-28 w-70"}>
      <div className="flex items-center gap-2 border-b border-rule px-3 py-2 font-medium">
        {agent === null ? null : <img src={agent.icon} alt="" className="size-4" />}
        {name}
        <span
          className={
            faded
              ? "ms-auto font-mono text-2xs text-faint"
              : "ms-auto font-mono text-2xs text-success-foreground"
          }
        >
          {chip}
        </span>
      </div>
      <p className={faded ? "p-3 text-muted-foreground" : "p-3"}>{children}</p>
    </ArtCard>
  );
}

/**
 * How to get Tinkjam Sync, and the person's computers as every list shows them. A computer that
 * comes online while this shows is added to this browser at once, so it is ready on a board.
 */
export function ConnectComputerSteps() {
  const list = useYourComputers({ active: true, pollEveryMs: DISCOVERY_REFRESH_MS });
  const { computers, withAccount, signedIn } = list;
  const removeComputer = useRemoveComputer();
  useAddComputersComingOnline(computers);

  const connected = computers.find((computer) => computer.status === "ready");
  // On a phone nobody is about to press Connect here, so nothing waits for a first computer.
  const waits = withAccount && signedIn && (list.failed || !onPhoneOrTablet());
  return (
    <div className="flex flex-col gap-5">
      {/* Above the steps, so a computer that connects shows where the wait was and moves nothing. */}
      {computers.length === 0 && !waits ? null : (
        <section className="flex flex-col gap-2" data-your-computers>
          <h3 className="text-ui-sm font-medium">Your computers</h3>
          {computers.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {computers.map((computer) => (
                <ComputerRow
                  key={computer.environmentId}
                  computer={computer}
                  thisComputer={list.primaryIds.has(computer.environmentId)}
                  onRetry={() => list.retry(computer)}
                  onRemove={
                    list.primaryIds.has(computer.environmentId)
                      ? null
                      : () => removeComputer.remove(computer)
                  }
                  removeQuestion={removeComputer.question(computer.name)}
                />
              ))}
            </ul>
          ) : list.loading ? (
            <ComputersLoading />
          ) : list.failed ? null : (
            <WaitingForComputer next="Then open a board and press Bring my agent." />
          )}
          {list.failed ? <ComputersNotLoaded onRetry={list.refresh} /> : null}
          {connected === undefined ? null : (
            <p role="status" className="text-ui-sm" data-computer-connected>
              {connected.name} is connected. Open a board and press Bring my agent.
            </p>
          )}
        </section>
      )}
      <ConnectComputerRoutes withAccount={withAccount} signedIn={signedIn} />
    </div>
  );
}
