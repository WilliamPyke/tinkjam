import { Redo2Icon, Undo2Icon } from "lucide-react";

import { isMacPlatform } from "~/lib/utils";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const onMac = () => typeof navigator !== "undefined" && isMacPlatform(navigator.platform);

/** Undo and redo of this viewer's own board changes, with their shortcuts. */
export function BoardHistoryButtons({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  side = "bottom",
  size = "icon-sm",
}: {
  /** Where their names show: beside the board's tool rail, below the Plan's header. */
  readonly side?: "bottom" | "right" | "top";
  /** The board's rail matches its tools; the Plan's header is denser. */
  readonly size?: "icon" | "icon-sm";
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
}) {
  const mac = onMac();
  const buttons = [
    {
      label: "Undo",
      shortcut: mac ? "⌘Z" : "Ctrl+Z",
      icon: <Undo2Icon />,
      enabled: canUndo,
      run: onUndo,
    },
    {
      label: "Redo",
      shortcut: mac ? "⇧⌘Z" : "Ctrl+Shift+Z",
      icon: <Redo2Icon />,
      enabled: canRedo,
      run: onRedo,
    },
  ];
  return buttons.map(({ label, shortcut, icon, enabled, run }) => (
    <Tooltip key={label}>
      <TooltipTrigger
        delay={200}
        render={
          <Button
            size={size}
            variant="ghost-strong"
            aria-label={label}
            aria-keyshortcuts={
              label === "Undo" ? "Control+Z Meta+Z" : "Control+Shift+Z Meta+Shift+Z Control+Y"
            }
            disabled={!enabled}
            onClick={run}
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipPopup side={side}>
        {label} ({shortcut})
      </TooltipPopup>
    </Tooltip>
  ));
}
