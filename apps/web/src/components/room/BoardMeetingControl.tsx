import { MicIcon, NotebookPenIcon } from "lucide-react";

import { Button } from "../ui/button";
import type { BoardMeetingBadge } from "./boardMeetings.logic";

const quoted = (title: string) => (title.trim() === "" ? "a call" : `"${title.trim()}"`);

/** Says the board's meeting in its header, and opens the Meetings panel where the viewer has one. */
export function BoardMeetingControl({
  badge,
  onOpen,
}: {
  readonly badge: BoardMeetingBadge;
  /** Absent where the viewer has no meetings to show: the header only says who takes notes. */
  readonly onOpen: (() => void) | undefined;
}) {
  const live = badge.kind === "recording" || (badge.kind === "mine" && badge.recording);
  const label =
    badge.kind === "mine"
      ? badge.title
      : badge.kind === "other"
        ? `${badge.name} is taking notes`
        : badge.kind === "recording"
          ? badge.title.trim() === ""
            ? "Recording"
            : `Recording · ${badge.title.trim()}`
          : "Link a meeting";
  const said =
    badge.kind === "mine"
      ? `You're taking notes from ${quoted(badge.title)}${badge.recording ? ", recording now" : ""}`
      : badge.kind === "other"
        ? `${badge.name} is taking notes from ${quoted(badge.title)}`
        : badge.kind === "recording"
          ? `Scribe is recording ${quoted(badge.title)}. Link it to this board`
          : "Link a meeting to this board";
  const icon = live ? (
    <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
  ) : badge.kind === "other" ? (
    <NotebookPenIcon aria-hidden />
  ) : (
    <MicIcon aria-hidden />
  );
  const words = <span className="max-w-48 truncate">{label}</span>;
  if (onOpen === undefined) {
    return badge.kind === "other" ? (
      <p
        className="flex min-w-0 items-center gap-1.5 text-ui-sm text-muted-foreground [&_svg]:size-4"
        data-meeting-badge={badge.kind}
      >
        {icon}
        {words}
      </p>
    ) : null;
  }
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={said}
      data-meeting-badge={badge.kind}
      onClick={onOpen}
    >
      {icon}
      {/* The words go where the board is too narrow for them; the dot and icon stay. */}
      <span className="sr-only @3xl/board:not-sr-only @3xl/board:max-w-48 @3xl/board:truncate">
        {label}
      </span>
    </Button>
  );
}
