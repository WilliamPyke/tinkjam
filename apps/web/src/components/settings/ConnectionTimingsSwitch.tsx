import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";

import { useEnvironments } from "../../state/environments";
import { useManagedPolicy } from "../../state/managedPolicy";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Switch } from "../ui/switch";

/**
 * Whether a connected computer sends connection timings, and the switch to stop them. Shown only
 * once the computer is connected here and runs a version that knows the setting.
 */
export function ConnectionTimingsSwitch({
  environmentId,
  computerName,
}: {
  readonly environmentId: EnvironmentId;
  readonly computerName: string;
}) {
  const environment = useEnvironments().environments.find(
    (candidate) => candidate.environmentId === environmentId,
  );
  const policy = useManagedPolicy(environmentId);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: true });
  const [saving, setSaving] = useState(false);
  const config = environment?.connection.phase === "connected" ? environment.serverConfig : null;
  const enabled = config?.settings.relayTracingEnabled ?? false;
  const canChange = useAtomValue(
    serverEnvironment.updateSettings.permissionAtom(environmentId, {
      patch: { relayTracingEnabled: !enabled },
    }),
  );
  const available = config?.observability.relayTracingAvailable;
  if (config == null || available === undefined) return null;

  const policyOff = policy?.limits?.telemetry === false;
  const note = policyOff
    ? `Managed by ${policy.organization}.`
    : !available
      ? "This computer is set up not to send them."
      : !canChange
        ? "Only the computer's owner can change this."
        : null;

  return (
    <label className="flex w-full items-center gap-4 ps-12" data-connection-timings>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">Send connection timings</span>
        <span className="text-xs text-pretty text-muted-foreground">
          How long connections between this computer and Tinkjam take, to find faults. Nothing from
          your boards or agent conversations is sent.
          {note === null ? null : ` ${note}`}
        </span>
      </span>
      <Switch
        aria-label={`Send connection timings from ${computerName}`}
        checked={enabled && available && !policyOff}
        disabled={note !== null || saving}
        onCheckedChange={async (checked) => {
          setSaving(true);
          await updateSettings({
            environmentId,
            input: { patch: { relayTracingEnabled: checked } },
          });
          setSaving(false);
        }}
      />
    </label>
  );
}
