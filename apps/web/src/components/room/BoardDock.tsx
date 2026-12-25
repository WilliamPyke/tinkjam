import type { RoomBoardNoteColor } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { paintSwatchClassName } from "./RoomNoteColor";

/**
 * A tool on the board's dock. It is its own control, not a `Button`: one plain mark, in the brand
 * colour while the tool is picked.
 */
export function BoardDockButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-foreground/80 outline-none transition-colors duration-100",
        "hover:bg-foreground/6 hover:text-foreground data-popup-open:bg-foreground/6 aria-pressed:bg-primary aria-pressed:text-primary-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-40",
        "pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11",
        "[&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:stroke-2",
        className,
      )}
      {...props}
    />
  );
}

/** The Note tool's mark: a plain square of paper in the colour the next note takes. */
export function NoteToolMark({ color }: { readonly color: RoomBoardNoteColor | null }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-5 rounded-xs shadow-paint ring-1 ring-foreground/12",
        paintSwatchClassName(color ?? undefined),
      )}
    />
  );
}

/** One of the header's floating groups: the board's name, its views, its people. */
export function BoardIsland({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "pointer-events-auto flex h-10 items-center rounded-xl border border-board-hairline bg-card px-1.5 text-card-foreground shadow-board",
        className,
      )}
      {...props}
    />
  );
}
