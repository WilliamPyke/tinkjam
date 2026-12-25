import {
  AuthRelayReadScope,
  AuthRelayWriteScope,
  managedCapabilityDenial,
} from "@t3tools/contracts";
import { ManagedRelay, cloudAccountIdOf } from "@t3tools/client-runtime/relay";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { useAuth } from "../components/clerk/clerkHooks";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useManagedPolicy } from "../state/managedPolicy";
import { relayEnvironmentDiscovery } from "../state/relay";
import { useEnvironmentScope } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { useCloudLinkState } from "./cloudLinkState";
import { isCloudEnvironmentLinkError } from "./linkEnvironment";
import {
  linkEnvironment as linkEnvironmentAtom,
  unlinkEnvironment as unlinkEnvironmentAtom,
} from "./linkEnvironmentAtoms";
import { refreshManagedTunnelUsage } from "./managedRelayState";
import { hasCloudPublicConfig, resolveRelayClerkTokenOptions } from "./publicConfig";
import { setRelayClientInstallQuiet } from "./relayClientInstallDialog";
import { relayFailureReason } from "./relayFailureReason";
import { type ThisComputerAttempt, resolveThisComputer } from "./thisComputer.logic";

// Accounts whose owner said this computer stays off, so it never connects by itself again.
const TURNED_OFF_KEY = "t3code:this-computer-off:v1";
const TurnedOffSchema = Schema.Struct({ accounts: Schema.Array(Schema.String) });
const NOBODY_TURNED_OFF: typeof TurnedOffSchema.Type = { accounts: [] };

// Shared by every place that shows this computer, so one try is seen everywhere.
const useAttempt = create<{ readonly attempt: ThisComputerAttempt | null }>(() => ({
  attempt: null,
}));

const isManagedRelayClientError = Schema.is(ManagedRelay.ManagedRelayClientError);

function connectFailureMessage(cause: unknown): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "This computer is offline. Connect to the internet, then try again.";
  }
  return relayFailureReason(cause) ?? "Could not connect this computer. Try again.";
}

/**
 * The desktop app's own computer and the signed-in account: how they stand, and the ways to
 * connect and disconnect them. Connecting lets this person's boards reach their own agents here
 * from wherever they are signed in; it changes nothing about who may send to an agent.
 */
export function useThisComputer() {
  // A pending session must not look signed out, or finishing sign-in would look like a new one.
  const auth = useAuth({ treatPendingAsSignedOut: false });
  const accountId =
    auth.isLoaded && auth.isSignedIn && auth.userId
      ? cloudAccountIdOf(auth.userId, auth.sessionClaims)
      : null;
  const cloudConfigured = hasCloudPublicConfig();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const environmentId = isElectron ? primaryEnvironmentId : null;
  const canRead = useEnvironmentScope(environmentId, AuthRelayReadScope);
  const canWrite = useEnvironmentScope(environmentId, AuthRelayWriteScope);
  const allowed = managedCapabilityDenial(useManagedPolicy(environmentId), "connect") === undefined;
  const linkState = useCloudLinkState(environmentId);
  const [turnedOffState, setTurnedOffState] = useLocalStorage(
    TURNED_OFF_KEY,
    NOBODY_TURNED_OFF,
    TurnedOffSchema,
  );
  const attempt = useAttempt((state) => state.attempt);
  const link = useAtomCommand(linkEnvironmentAtom, { reportFailure: false });
  const unlink = useAtomCommand(unlinkEnvironmentAtom, { reportFailure: false });
  const refreshAccountComputers = useAtomCommand(relayEnvironmentDiscovery.refresh, {
    reportFailure: false,
  });

  const turnedOff = accountId !== null && turnedOffState.accounts.includes(accountId);
  const view = resolveThisComputer({
    desktopApp: isElectron,
    cloudConfigured,
    accountId,
    canManage: canRead && canWrite && allowed,
    link: linkState.data,
    turnedOff,
    attempt,
  });

  const setTurnedOff = (account: string, off: boolean) =>
    setTurnedOffState((state) => {
      const others = state.accounts.filter((entry) => entry !== account);
      return { accounts: off ? [...others, account] : others };
    });
  const relayToken = () => settlePromise(() => auth.getToken(resolveRelayClerkTokenOptions()));

  const connect = async () => {
    const target = linkState.target;
    if (accountId === null || target === null) return;
    if (useAttempt.getState().attempt?.status === "running") return;
    useAttempt.setState({ attempt: { accountId, status: "running" } });
    setTurnedOff(accountId, false);
    const fail = (message: string) =>
      useAttempt.setState({ attempt: { accountId, status: "failed", message } });

    const token = await relayToken();
    if (token._tag === "Failure" || !token.value) {
      return fail("Tinkjam could not confirm your sign-in. Sign out and back in, then try again.");
    }
    // Pressing the button, or signing in to this app, is the go-ahead for what linking downloads.
    setRelayClientInstallQuiet(true);
    const result = await link({ target, clerkToken: token.value, mode: "managed" }).finally(() =>
      setRelayClientInstallQuiet(false),
    );
    refreshManagedTunnelUsage();
    linkState.refresh();
    if (result._tag === "Failure") {
      return fail(connectFailureMessage(squashAtomCommandFailure(result)));
    }
    useAttempt.setState({ attempt: { accountId, status: "connected" } });
    void refreshAccountComputers();
  };

  /** Resolves to what went wrong, or null. Either way it no longer connects by itself. */
  const disconnect = async (): Promise<string | null> => {
    const target = linkState.target;
    if (accountId === null || target === null) return null;
    setTurnedOff(accountId, true);
    const token = await relayToken();
    const result = await unlink({
      target,
      clerkToken: token._tag === "Success" ? (token.value ?? null) : null,
    });
    useAttempt.setState({ attempt: null });
    refreshManagedTunnelUsage();
    linkState.refresh();
    void refreshAccountComputers();
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return null;
    const cause = squashAtomCommandFailure(result);
    // Only the account's own delete fails with a relay error, and it runs after the local one.
    return isCloudEnvironmentLinkError(cause) && isManagedRelayClientError(cause.cause)
      ? "Disconnected on this computer, but your account still lists it. Remove it under Your computers."
      : "Could not disconnect this computer. Try again.";
  };

  return {
    view,
    /** The person said no for this account: nothing is offered on the boards home. */
    turnedOff,
    connect,
    disconnect,
    /** Leaves things as they are and stops offering or trying by itself. */
    leaveOff: () => {
      if (accountId === null) return;
      setTurnedOff(accountId, true);
      useAttempt.setState({ attempt: null });
    },
    /** The line saying it just connected has been read. */
    acknowledge: () => useAttempt.setState({ attempt: null }),
  };
}
