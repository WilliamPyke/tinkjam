import type { GuestSignInFailure } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { LayoutGridIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";

/**
 * A board that did not open, said in the middle of the page: what happened, what to do about it,
 * and one quiet line under the buttons when there is something to reassure about.
 */
export function GuestNotice({
  title,
  detail,
  note,
  canvas = false,
  children,
}: {
  readonly title: string;
  readonly detail?: string;
  /** Under the buttons, in mono: "Nothing on it was changed". */
  readonly note?: string;
  /** Fills its page with the board's dotted canvas, where the page has no backdrop of its own. */
  readonly canvas?: boolean;
  readonly children?: ReactNode;
}) {
  const notice = (
    <div
      className="m-auto flex w-full max-w-sm flex-col items-center gap-2 px-6 py-7 text-center text-foreground"
      data-guest-notice
    >
      <span
        aria-hidden
        className="mb-2 grid size-9.5 place-items-center rounded-lg bg-card text-quiet ring-1 ring-inset ring-board-ring-strong"
      >
        <LayoutGridIcon className="size-4" />
      </span>
      <h1 className="text-sm leading-tight font-medium text-balance">{title}</h1>
      {detail ? <p className="text-ui-sm text-pretty text-quiet">{detail}</p> : null}
      {children ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">{children}</div>
      ) : null}
      {note ? <p className="mt-4 font-mono text-2xs text-faint">{note}</p> : null}
    </div>
  );
  if (!canvas) return notice;
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-board-canvas brand-art-canvas">
      {notice}
    </div>
  );
}

/** The way out a full-page notice gives someone whose link opened nothing: the app's home. */
export function GoToTinkjam() {
  return <Button render={<Link to="/" replace />}>Go to Tinkjam</Button>;
}

// Why the GitHub sign-in a share's guest just came back from did not finish. Shown once.
const signInFailures = new Map<string, GuestSignInFailure>();
export function noteGuestSignInFailure(shareId: string, failure: GuestSignInFailure) {
  signInFailures.set(shareId, failure);
}

export function takeGuestSignInFailure(shareId: string): GuestSignInFailure | undefined {
  const failure = signInFailures.get(shareId);
  signInFailures.delete(shareId);
  return failure;
}
