import type { EnvironmentCloudLinkStateResult } from "@t3tools/contracts";

import { isManagedTunnelActive } from "./t3ConnectState";

/** The last try at connecting this computer in this run of the app, and whose account it was for. */
export type ThisComputerAttempt =
  | { readonly accountId: string; readonly status: "running" | "connected" }
  | { readonly accountId: string; readonly status: "failed"; readonly message: string };

/** Why this computer stays off the account until the person presses the button. */
export type ThisComputerOffReason = "turned-off" | "removed" | "other-account";

export type ThisComputerView =
  /** Not the desktop app, signed out, or connecting is not possible here: say nothing. */
  | { readonly kind: "none" }
  | { readonly kind: "checking" }
  /** Nothing stands in the way and nobody said no: connect without asking. */
  | { readonly kind: "connect-now" }
  | { readonly kind: "connecting" }
  | { readonly kind: "connected"; readonly justNow: boolean }
  | { readonly kind: "off"; readonly reason: ThisComputerOffReason }
  | { readonly kind: "failed"; readonly message: string };

/**
 * How the desktop app's own computer stands with the signed-in account. It connects by itself
 * only from a clean start: never after the person turned it off or removed it, never over
 * another account's connection, and never twice in one run after a failure.
 */
export function resolveThisComputer(input: {
  readonly desktopApp: boolean;
  readonly cloudConfigured: boolean;
  /** The signed-in account, or null while signed out or not yet known. */
  readonly accountId: string | null;
  readonly canManage: boolean;
  /** Null until this computer has said how it is linked. */
  readonly link: EnvironmentCloudLinkStateResult | null;
  readonly turnedOff: boolean;
  readonly attempt: ThisComputerAttempt | null;
}): ThisComputerView {
  const { accountId, link } = input;
  if (!input.desktopApp || !input.cloudConfigured || accountId === null || !input.canManage) {
    return { kind: "none" };
  }
  const attempt = input.attempt?.accountId === accountId ? input.attempt : null;
  if (attempt?.status === "running") return { kind: "connecting" };
  if (link === null) return { kind: "checking" };
  if (link.linkableHere === false) return { kind: "none" };

  const linked = link.linked && link.linkRevoked !== true;
  if (linked && link.cloudUserId === accountId && isManagedTunnelActive(link, undefined)) {
    return { kind: "connected", justNow: attempt?.status === "connected" };
  }
  if (attempt?.status === "failed") return { kind: "failed", message: attempt.message };
  if (linked && link.cloudUserId !== null && link.cloudUserId !== accountId) {
    return { kind: "off", reason: "other-account" };
  }
  if (link.linkRevoked === true) return { kind: "off", reason: "removed" };
  if (input.turnedOff) return { kind: "off", reason: "turned-off" };
  // The link went through but this computer has not said so yet: wait, do not link again.
  if (attempt?.status === "connected") return { kind: "checking" };
  return { kind: "connect-now" };
}
