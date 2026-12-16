import { MessageSquareQuoteIcon, MicIcon, NotebookPenIcon, UserRoundIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PersonFace } from "./BoardFaces";
import type { BoardMeetingBadge } from "./boardMeetings.logic";

const quoted = (title: string) => (title.trim() === "" ? "a call" : `"${title.trim()}"`);

const RecordingDot = () => <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />;

/** What the control shows for a badge: its icons, its short label, and the full sentence. */
function meetingWords(badge: BoardMeetingBadge): {
  readonly icon: ReactNode;
  readonly label: string;
  readonly said: string;
} {
  switch (badge.kind) {
    case "none":
      return { icon: <MicIcon aria-hidden />, label: "Link a meeting", said: "Link a meeting" };
    case "recording":
      return {
        icon: <RecordingDot />,
        label: "Recording",
        said: `Scribe is recording ${quoted(badge.title)}. Link it here`,
      };
    case "other":
      return {
        icon: (
          <>
            {badge.face === undefined ? (
              <UserRoundIcon aria-hidden />
            ) : (
              <PersonFace
                name={badge.name}
                color={badge.face.color}
                imageUrl={badge.face.imageUrl}
                className="size-4 text-3xs"
              />
            )}
            {badge.acting ? <MessageSquareQuoteIcon aria-hidden /> : null}
          </>
        ),
        label: `${badge.name} is taking notes`,
        said: `${badge.name} is taking notes from ${quoted(badge.title)}${badge.acting ? " · Acting on requests" : ""}`,
      };
    case "mine":
      if (badge.notes) {
        return {
          icon: (
            <>
              <RecordingDot />
              <NotebookPenIcon aria-hidden />
              {badge.acting ? <MessageSquareQuoteIcon aria-hidden /> : null}
            </>
          ),
          label: "Taking notes",
          said: `Taking notes from ${quoted(badge.title)}${badge.acting ? " · Acting on requests" : ""}`,
        };
      }
      return badge.recording
        ? {
            icon: <RecordingDot />,
            label: "Recording",
            said: `Recording ${quoted(badge.title)}, linked here`,
          }
        : {
            icon: <NotebookPenIcon aria-hidden />,
            label: badge.title,
            said: `Linked: ${quoted(badge.title)}`,
          };
  }
}

/** Says the board's meeting in its header, and opens the Meetings panel where the viewer has one. */
export function BoardMeetingControl({
  badge,
  onOpen,
}: {
  readonly badge: BoardMeetingBadge;
  /** Absent where the viewer has no meetings to show: the header only says who takes notes. */
  readonly onOpen: (() => void) | undefined;
}) {
  if (onOpen === undefined && badge.kind !== "other") return null;
  const { icon, label, said } = meetingWords(badge);
  // Icons alone where the board is narrow; the tooltip always has the whole sentence.
  const words = <span className="hidden max-w-48 truncate @3xl/board:block">{label}</span>;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          onOpen === undefined ? (
            // Someone with no meetings of their own sees who takes notes, as the button shows it.
            <span
              role="img"
              aria-label={said}
              className="flex h-8 min-w-0 items-center gap-1.5 px-3 text-base font-medium text-foreground sm:h-7 sm:text-sm [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-(--contrast-muted-foreground)"
              data-meeting-badge={badge.kind}
            />
          ) : (
            <Button
              size="sm"
              variant="ghost"
              aria-label={said}
              data-meeting-badge={badge.kind}
              onClick={onOpen}
            />
          )
        }
      >
        {icon}
        {words}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{said}</TooltipPopup>
    </Tooltip>
  );
}
