import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

/** A surface that floats over the slide's canvas: the tool bar, the zoom control, a notice. */
export const SLIDE_FLOAT =
  "bg-popover text-popover-foreground shadow-board ring-1 ring-board-ring-strong";

const SLIDE_TOOL_CLASS =
  "relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none hover:bg-board-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent data-popup-open:bg-board-hover data-popup-open:text-foreground aria-pressed:bg-primary/12 aria-pressed:text-primary dark:aria-pressed:bg-primary/20 [&_svg]:size-4 max-md:size-8";

/**
 * A tool on the editor's bar under the slide: an icon, named on hover and to screen readers, with
 * the key that picks it in its corner when it has one.
 */
export function SlideToolButton({
  shortcut,
  children,
  className,
  ...props
}: ComponentProps<"button"> & {
  /** The single key that picks it, shown in its corner. */
  readonly shortcut?: string | undefined;
}) {
  return (
    <button
      type="button"
      aria-keyshortcuts={shortcut}
      className={cn(SLIDE_TOOL_CLASS, className)}
      {...props}
    >
      {children}
      {shortcut === undefined ? null : (
        <kbd
          aria-hidden
          className="pointer-events-none absolute end-1 bottom-0.5 font-mono text-3xs leading-3 font-normal opacity-60 pointer-coarse:hidden"
        >
          {shortcut}
        </kbd>
      )}
    </button>
  );
}
