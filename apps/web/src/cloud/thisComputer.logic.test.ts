import type { EnvironmentCloudLinkStateResult } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { resolveThisComputer } from "./thisComputer.logic";

const unlinked: EnvironmentCloudLinkStateResult = {
  linked: false,
  cloudUserId: null,
  relayUrl: null,
  relayIssuer: null,
  publishAgentActivity: false,
  linkableHere: true,
};

const linkedTo = (cloudUserId: string): EnvironmentCloudLinkStateResult => ({
  ...unlinked,
  linked: true,
  cloudUserId,
  managedTunnelActive: true,
});

const base = {
  desktopApp: true,
  cloudConfigured: true,
  accountId: "ana",
  canManage: true,
  link: unlinked,
  turnedOff: false,
  attempt: null,
} satisfies Parameters<typeof resolveThisComputer>[0];

describe("resolveThisComputer", () => {
  it("connects by itself only in the desktop app, signed in, with nothing in the way", () => {
    expect(resolveThisComputer(base)).toEqual({ kind: "connect-now" });
    for (const blocked of [
      { desktopApp: false },
      { cloudConfigured: false },
      { accountId: null },
      { canManage: false },
      { link: { ...unlinked, linkableHere: false } },
    ]) {
      expect(resolveThisComputer({ ...base, ...blocked })).toEqual({ kind: "none" });
    }
    expect(resolveThisComputer({ ...base, link: null })).toEqual({ kind: "checking" });
  });

  it("waits for the button after the person said no, or another account holds the computer", () => {
    expect(resolveThisComputer({ ...base, turnedOff: true })).toEqual({
      kind: "off",
      reason: "turned-off",
    });
    expect(resolveThisComputer({ ...base, link: linkedTo("ben") })).toEqual({
      kind: "off",
      reason: "other-account",
    });
    expect(
      resolveThisComputer({ ...base, link: { ...linkedTo("ana"), linkRevoked: true } }),
    ).toEqual({ kind: "off", reason: "removed" });
  });

  it("shows a computer connected to this account, and says so once when it just happened", () => {
    expect(resolveThisComputer({ ...base, link: linkedTo("ana") })).toEqual({
      kind: "connected",
      justNow: false,
    });
    expect(
      resolveThisComputer({
        ...base,
        link: linkedTo("ana"),
        attempt: { accountId: "ana", status: "connected" },
      }),
    ).toEqual({ kind: "connected", justNow: true });
    // Linked for something else only, with no way in for boards: still to connect.
    expect(
      resolveThisComputer({ ...base, link: { ...linkedTo("ana"), managedTunnelActive: false } }),
    ).toEqual({ kind: "connect-now" });
  });

  it("never tries twice in one run: a try under way, failed or just done holds it back", () => {
    expect(
      resolveThisComputer({ ...base, attempt: { accountId: "ana", status: "running" } }),
    ).toEqual({ kind: "connecting" });
    expect(
      resolveThisComputer({
        ...base,
        attempt: { accountId: "ana", status: "failed", message: "No internet." },
      }),
    ).toEqual({ kind: "failed", message: "No internet." });
    expect(
      resolveThisComputer({ ...base, attempt: { accountId: "ana", status: "connected" } }),
    ).toEqual({ kind: "checking" });
  });

  it("forgets a try made for another account", () => {
    expect(
      resolveThisComputer({
        ...base,
        attempt: { accountId: "ben", status: "failed", message: "No internet." },
      }),
    ).toEqual({ kind: "connect-now" });
  });
});
