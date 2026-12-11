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
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded px-1 font-medium font-sans text-muted-foreground text-xs [&_svg:not([class*='size-'])]:size-3",
        variant === "outline"
          ? "border border-b-2 border-foreground/15 px-1.5"
          : "bg-foreground/[0.07]",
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
