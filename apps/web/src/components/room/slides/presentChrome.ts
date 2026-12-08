/** A tool on the stage's bars: an icon, tinted while it is the one in use. */
export const PRESENT_TOOL =
  "relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-present-ink-2 outline-none hover:bg-present-hover hover:text-present-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-primary/30 aria-pressed:text-present-ink [&_svg]:size-4 [&_svg]:shrink-0";

/** A named action on the stage: outlined, as the frame's End. */
export const PRESENT_BUTTON =
  "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap text-present-ink ring-1 ring-present-ring-strong outline-none ring-inset hover:bg-present-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-present-hover [&_svg]:size-3.5 [&_svg]:shrink-0";

/** A bar or card that floats on the stage. */
export const PRESENT_FLOAT = "bg-present-raised text-present-ink-2 ring-1 ring-present-ring-strong";
