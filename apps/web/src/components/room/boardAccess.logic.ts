import {
  clampManagedRuntimeMode,
  isRuntimeModeAbove,
  type ManagedPolicySummary,
  type RuntimeMode,
} from "@t3tools/contracts";

/**
 * What an agent on a board may do without asking, until its person gives it more: change files,
 * and ask before running a command. Other people's cards reach it when its person presses Send.
 */
const BOARD_AGENT_ACCESS: RuntimeMode = "auto-accept-edits";

/**
 * The access a person's agent starts with on a board it is new to: their own default, never more
 * than a board's, and never more than their computer's policy allows.
 */
export function boardAgentRuntimeMode(
  own: RuntimeMode,
  policy: ManagedPolicySummary | undefined,
): RuntimeMode {
  const mode = isRuntimeModeAbove(own, BOARD_AGENT_ACCESS) ? BOARD_AGENT_ACCESS : own;
  return clampManagedRuntimeMode(policy, mode) ?? "approval-required";
}

/** How the board names each access, for people who do not write code. */
export const BOARD_ACCESS_LABELS: Readonly<
  Record<RuntimeMode, { readonly label: string; readonly description: string }>
> = {
  "approval-required": {
    label: "Asks before every change",
    description: "Asks before it changes a file or runs a command.",
  },
  "auto-accept-edits": {
    label: "Asks before running commands",
    description: "Changes files without asking. Asks before it runs a command.",
  },
  auto: {
    label: "Decides when to ask",
    description: "Does routine steps itself and asks about the rest.",
  },
  "full-access": {
    label: "Full access",
    description: "Runs any command and changes any file on your computer without asking.",
  },
};

/** The same, in the two words a box's head has room for. */
export const BOARD_ACCESS_SHORT: Readonly<Record<RuntimeMode, string>> = {
  "approval-required": "Asks first",
  "auto-accept-edits": "Edits files",
  auto: "Asks sometimes",
  "full-access": "Full access",
};

const BOARD_ACCESS_CHOICES: ReadonlyArray<RuntimeMode> = [
  "approval-required",
  "auto-accept-edits",
  "full-access",
];

/**
 * What a box's access menu offers and shows: the choices its agent can run in and the policy
 * allows, the access it really runs with (the server asks before everything for an agent that
 * cannot run in the one set), and whether the policy stops it running at all until lowered.
 */
export function boardAccessMenu(input: {
  readonly mode: RuntimeMode;
  readonly supported: ReadonlyArray<RuntimeMode> | undefined;
  readonly policy: ManagedPolicySummary | undefined;
}): {
  readonly shown: RuntimeMode;
  readonly choices: ReadonlyArray<RuntimeMode>;
  readonly blocked: boolean;
} {
  const runs = (mode: RuntimeMode) =>
    input.supported === undefined || input.supported.length === 0 || input.supported.includes(mode);
  const ceiling = input.policy?.limits?.maxRuntimeMode;
  return {
    shown: runs(input.mode) ? input.mode : "approval-required",
    choices: BOARD_ACCESS_CHOICES.filter(
      (mode) => runs(mode) && !isRuntimeModeAbove(mode, ceiling),
    ),
    blocked: isRuntimeModeAbove(input.mode, ceiling),
  };
}
