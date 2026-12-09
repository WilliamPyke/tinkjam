import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * A choice on the boards home: an icon in a small tile, or a small `preview` of what it makes, a
 * name, and one mono line about it. A template to start from, a workspace to show, a first board's
 * starting point.
 */
export function HomeCard({
  icon,
  preview,
  name,
  meta,
  selected = false,
  className,
  ...props
}: Omit<ComponentProps<"button">, "children" | "name"> & {
  readonly icon?: ReactNode;
  /** Drawn in place of the icon, in a 16:10 tile. */
  readonly preview?: ReactNode;
  readonly name: string;
  readonly meta?: string | undefined;
  /** The one picked among several: a cobalt ring. */
  readonly selected?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-full w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg bg-card p-2.5 text-start ring-1 ring-inset outline-none transition-[box-shadow,background-color] hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60",
        selected ? "ring-2 ring-primary" : "ring-rule hover:ring-input",
        className,
      )}
      {...props}
    >
      {preview === undefined ? (
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-md bg-sunken text-body ring-1 ring-inset ring-rule [&>svg]:size-3.5"
        >
          {icon}
        </span>
      ) : (
        <span aria-hidden className="w-16 shrink-0 overflow-hidden rounded-md ring-1 ring-rule">
          {preview}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-ui-sm font-medium text-foreground">{name}</span>
        {meta === undefined ? null : (
          <span className="truncate font-mono text-2xs text-faint">{meta}</span>
        )}
      </span>
    </button>
  );
}
