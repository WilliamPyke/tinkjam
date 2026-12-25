import { XIcon } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";

import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import type { ThisComputerOffReason } from "~/cloud/thisComputer.logic";
import { useThisComputer } from "~/cloud/useThisComputer";
import { isElectron } from "~/env";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";

const USE_THIS_COMPUTER = "Use this computer for my boards";

const CONNECTED_DETAIL =
  "Your boards can use the agents on it, such as Claude Code or Codex, from anywhere you are signed in, while Tinkjam is open here.";

const OFF_TITLE: Record<ThisComputerOffReason, string> = {
  "turned-off": "This computer is not connected to your account",
  removed: "This computer was removed from your account",
  "other-account": "This computer is connected to another Tinkjam account",
};

const OFF_DETAIL: Record<ThisComputerOffReason, string> = {
  "turned-off": "Boards you open in a browser or on another device cannot use its agents.",
  removed: "Boards you open in a browser or on another device cannot use its agents.",
  "other-account": "Using it with this account means the other account can no longer reach it.",
};

const inDesktopApp = () => isElectron && hasCloudPublicConfig();

/**
 * In the desktop app, connects this computer to the account once someone is signed in, without
 * asking: installing the app whose point is this is the go-ahead. Shows nothing itself.
 */
export function ThisComputerAutoConnect() {
  return inDesktopApp() ? <AutoConnect /> : null;
}

function AutoConnect() {
  const { view, connect } = useThisComputer();
  const connectNow = useEffectEvent(() => void connect());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- links this computer to the account on Tinkjam's servers once sign-in and the computer's own state allow it
  useEffect(() => {
    if (view.kind === "connect-now") connectNow();
  }, [view.kind]);
  return null;
}

/** On the desktop app's boards home: this computer connecting, just connected, or needing a press. */
export function ThisComputerNotice() {
  return inDesktopApp() ? <Notice /> : null;
}

function Notice() {
  const computer = useThisComputer();
  const { view } = computer;
  const hide = (label: string, onClick: () => void) => (
    <Button size="icon-sm" variant="ghost" aria-label={label} title={label} onClick={onClick}>
      <XIcon />
    </Button>
  );
  const connectButton = (label: string) => (
    <Button size="sm" onClick={() => void computer.connect()}>
      {label}
    </Button>
  );
  if (view.kind === "connecting") {
    return (
      <Alert data-this-computer="connecting">
        <AlertTitle>Connecting this computer to your account…</AlertTitle>
        <AlertDescription>
          This can take a minute the first time. You can keep working.
        </AlertDescription>
      </Alert>
    );
  }
  if (view.kind === "connected" && view.justNow) {
    return (
      <Alert variant="success" data-this-computer="connected">
        <AlertTitle>This computer is connected</AlertTitle>
        <AlertDescription>{`${CONNECTED_DETAIL} To disconnect it, open Settings, then Your computers.`}</AlertDescription>
        <AlertAction>{hide("Hide this", computer.acknowledge)}</AlertAction>
      </Alert>
    );
  }
  if (view.kind === "failed") {
    return (
      <Alert variant="warning" data-this-computer="failed">
        <AlertTitle>Could not connect this computer</AlertTitle>
        <AlertDescription>{view.message}</AlertDescription>
        <AlertAction>
          {connectButton("Try again")}
          {hide("Not now", computer.leaveOff)}
        </AlertAction>
      </Alert>
    );
  }
  if (view.kind === "off" && !computer.turnedOff) {
    return (
      <Alert data-this-computer={view.reason}>
        <AlertTitle>{OFF_TITLE[view.reason]}</AlertTitle>
        <AlertDescription>{OFF_DETAIL[view.reason]}</AlertDescription>
        <AlertAction>
          {connectButton(USE_THIS_COMPUTER)}
          {hide("Not now", computer.leaveOff)}
        </AlertAction>
      </Alert>
    );
  }
  return null;
}

/**
 * Where a person's computers are listed, in the desktop app: how this computer stands with the
 * account, with the way to disconnect it and to connect it again. Nothing anywhere else.
 */
export function ThisComputerSetting() {
  return inDesktopApp() ? <Setting /> : null;
}

function Setting() {
  const computer = useThisComputer();
  const { view } = computer;
  const [disconnecting, setDisconnecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const disconnect = async () => {
    setDisconnecting(true);
    setProblem(await computer.disconnect());
    setDisconnecting(false);
  };
  const connect = () => {
    setProblem(null);
    void computer.connect();
  };
  if (view.kind === "none" || view.kind === "checking" || view.kind === "connect-now") return null;
  let title: string;
  let detail: string;
  let action: ReactNode = null;
  if (view.kind === "connecting") {
    title = "Connecting this computer to your account…";
    detail = "This can take a minute the first time.";
  } else if (view.kind === "connected") {
    title = "This computer is connected to your account";
    detail = CONNECTED_DETAIL;
    action = (
      <Button
        size="sm"
        variant="outline"
        disabled={disconnecting}
        onClick={() => void disconnect()}
        data-disconnect-this-computer
      >
        {disconnecting ? "Disconnecting…" : "Disconnect this computer"}
      </Button>
    );
  } else {
    title = view.kind === "failed" ? "Could not connect this computer" : OFF_TITLE[view.reason];
    detail = view.kind === "failed" ? view.message : OFF_DETAIL[view.reason];
    action = (
      <Button size="sm" onClick={connect} data-connect-this-computer>
        {view.kind === "failed" ? "Try again" : USE_THIS_COMPUTER}
      </Button>
    );
  }
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-panel px-3.5 py-3"
      data-this-computer-setting={view.kind}
    >
      <div className="flex min-w-40 flex-1 flex-col gap-0.5" role="status">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-pretty text-muted-foreground">{detail}</p>
        {problem === null ? null : <p className="text-xs text-destructive">{problem}</p>}
      </div>
      {action}
    </div>
  );
}
