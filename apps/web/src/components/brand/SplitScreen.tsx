import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { TinkjamWordmark } from "../TinkjamLogo";

/**
 * A full page in two halves: the task on the left and a picture of a board on the right, both in
 * the person's theme. Below 900px the halves stack, the task first.
 */
export function SplitScreen({
  art,
  corner,
  footer,
  children,
}: {
  readonly art: ReactNode;
  /** Top right of the page, such as a way to close it. */
  readonly corner?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="relative grid min-h-dvh grid-cols-1 bg-sidebar text-foreground min-[900px]:h-dvh min-[900px]:grid-cols-[minmax(0,13fr)_minmax(0,23fr)]">
      {corner ? <div className="absolute end-4 top-6 z-20 sm:end-10 sm:top-8">{corner}</div> : null}
      <main className="flex min-w-0 flex-col px-4 pt-6 pb-6 sm:px-10 sm:pt-8 min-[900px]:min-h-0 min-[900px]:overflow-y-auto min-[900px]:border-e min-[900px]:border-rule xl:px-19">
        <div className="flex items-center justify-between gap-3">
          <TinkjamWordmark
            className="inline-flex items-center gap-2"
            markClassName="size-6 shrink-0"
            wordClassName="text-wordmark-sm"
          />
        </div>
        <div className="flex flex-1 items-center justify-center py-10 min-[900px]:justify-start min-[900px]:py-12">
          <div className="w-full max-w-92">{children}</div>
        </div>
        {footer ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-2xs text-faint">
            {footer}
          </div>
        ) : null}
      </main>
      {art}
    </div>
  );
}

// Read once: a page open over New Year keeps the year it opened with.
const YEAR = new Date().getFullYear();

export const Copyright = () => <span>© {YEAR} Tinkjam</span>;

/** The page's heading: 28px, the largest text in the app. */
export function SplitHeading({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <h1
      className={cn(
        "font-heading text-title font-medium tracking-title text-balance text-foreground",
        className,
      )}
    >
      {children}
    </h1>
  );
}

/** A link styled as the designs' underlined accent text, finger-sized to tap on a touch screen. */
export const splitLinkClassName =
  "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-2.5 rounded-sm font-medium text-update-foreground underline underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
