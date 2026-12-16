import type { ManagedPolicySummary, RuntimeMode } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { boardAccessMenu, boardAgentRuntimeMode } from "./boardAccess.logic";

const policy = (maxRuntimeMode: RuntimeMode): ManagedPolicySummary => ({
  organization: "Acme",
  lockedSettings: [],
  limits: { maxRuntimeMode },
});

describe("boardAgentRuntimeMode", () => {
  it.each<[string, RuntimeMode, ManagedPolicySummary | undefined, RuntimeMode]>([
    [
      "asks before commands where the person's default is full access",
      "full-access",
      undefined,
      "auto-accept-edits",
    ],
    ["asks before commands where it is auto", "auto", undefined, "auto-accept-edits"],
    ["keeps a default that asks for more", "approval-required", undefined, "approval-required"],
    [
      "stays within the computer's policy",
      "full-access",
      policy("approval-required"),
      "approval-required",
    ],
    [
      "is not raised by a looser policy",
      "approval-required",
      policy("full-access"),
      "approval-required",
    ],
  ])("%s", (_, own, managed, expected) => {
    expect(boardAgentRuntimeMode(own, managed)).toBe(expected);
  });
});

describe("boardAccessMenu", () => {
  it("offers the three choices to an agent that runs in every mode", () => {
    expect(
      boardAccessMenu({ mode: "full-access", supported: undefined, policy: undefined }),
    ).toEqual({
      shown: "full-access",
      choices: ["approval-required", "auto-accept-edits", "full-access"],
      blocked: false,
    });
  });

  it("shows asking before everything for an agent that cannot run in the mode set", () => {
    expect(
      boardAccessMenu({
        mode: "auto-accept-edits",
        supported: ["approval-required", "full-access"],
        policy: undefined,
      }),
    ).toEqual({
      shown: "approval-required",
      choices: ["approval-required", "full-access"],
      blocked: false,
    });
  });

  it("offers nothing above the computer's policy, and says when the mode set is above it", () => {
    expect(
      boardAccessMenu({
        mode: "full-access",
        supported: undefined,
        policy: policy("auto-accept-edits"),
      }),
    ).toEqual({
      shown: "full-access",
      choices: ["approval-required", "auto-accept-edits"],
      blocked: true,
    });
  });
});
