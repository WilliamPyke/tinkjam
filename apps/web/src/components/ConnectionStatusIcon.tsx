import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, CircleOffIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export type ConnectionTone = "ok" | "pending" | "error" | "off";

export function connectionPhaseTone(phase: EnvironmentConnectionPhase): ConnectionTone {
  switch (phase) {
    case "connected":
      return "ok";
    case "connecting":
    case "reconnecting":
      return "pending";
    case "error":
      return "error";
    default:
      return "off";
  }
}

const TONE_ICON = {
  ok: [CircleCheckIcon, "text-success"],
  pending: [CircleDashedIcon, "text-warning"],
  error: [CircleAlertIcon, "text-destructive"],
  off: [CircleOffIcon, "text-muted-foreground/60"],
} as const;

/** A connection's state as an icon, with what it means on hover when there is more to say. */
export function ConnectionStatusIcon({
  tooltipText,
  tone,
}: {
  tooltipText?: string | null;
  tone: ConnectionTone;
}) {
  const [Icon, colorClassName] = TONE_ICON[tone];
  const icon = <Icon aria-hidden className={cn("size-3.5 shrink-0", colorClassName)} />;

  if (!tooltipText) return icon;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={tooltipText}
            className="flex shrink-0 cursor-help items-center justify-center rounded-full outline-hidden"
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipPopup side="top" className="whitespace-pre-wrap">
        {tooltipText}
      </TooltipPopup>
    </Tooltip>
  );
}
