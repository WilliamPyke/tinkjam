import type * as React from "react";

import { cn } from "~/lib/utils";

// Touch screens without hover have no keyboard, so the hint means nothing there.
const HIDE_ON_TOUCH = "[@media(hover:none)_and_(pointer:coarse)]:hidden";

function Kbd({
  className,
  variant = "default",
  alwaysShow = false,
  ...props
}: React.ComponentProps<"kbd"> & {
  /** Keep the key on touch screens; for a sheet that exists to list shortcuts. */
  alwaysShow?: boolean;
  /** `outline` draws a physical key, so the hint stays distinct inside surrounding text. */
  variant?: "default" | "outline";
}) {
  return (
    <kbd
      className={cn(
        "pointer-events-none inline-flex h-4.5 select-none items-center justify-center gap-1 rounded-sm font-sans text-faint text-2xs [&_svg:not([class*='size-'])]:size-3",
        // Default is plain text: a shortcut is a neutral mark, not a chip.
        variant === "outline" ? "min-w-4.5 border border-input px-1.5" : "",
        !alwaysShow && HIDE_ON_TOUCH,
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

function KbdGroup({
  className,
  alwaysShow = false,
  ...props
}: React.ComponentProps<"kbd"> & { alwaysShow?: boolean }) {
  return (
    <kbd
      className={cn("inline-flex items-center gap-1", !alwaysShow && HIDE_ON_TOUCH, className)}
      data-slot="kbd-group"
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
