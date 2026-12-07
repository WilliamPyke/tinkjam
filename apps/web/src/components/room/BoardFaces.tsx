import { isAccountPictureUrl } from "@t3tools/contracts";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { AccountPicture } from "../AccountPicture";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { AgentMark } from "./AgentCursors";

/**
 * A person on the board: their account's picture, or their initial in their colour when they have
 * none or it does not load. The initial shows until the picture has loaded, and never through it.
 * Size it with `className`, as `PersonDot`.
 */
export function PersonFace({
  name,
  color,
  imageUrl,
  className,
}: {
  readonly name: string;
  readonly color: string;
  readonly imageUrl?: string | undefined;
  readonly className?: string | undefined;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  // A board on someone's computer passes its members' pictures on: only account pictures, or
  // inline ones that fetch nothing, show.
  const picture =
    imageUrl === undefined ||
    imageUrl === failed ||
    !(isAccountPictureUrl(imageUrl) || imageUrl.startsWith("data:image/"))
      ? undefined
      : imageUrl;
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full leading-none font-semibold text-white",
        className,
      )}
      // A loaded picture stands alone: their colour would fringe its edge.
      style={picture !== undefined && shown === picture ? undefined : { backgroundColor: color }}
      data-person-face
    >
      {picture !== undefined && shown === picture
        ? null
        : (Array.from(name.trim())[0]?.toUpperCase() ?? "?")}
      {picture === undefined ? null : (
        <AccountPicture
          src={picture}
          className="absolute inset-0 size-full"
          onLoad={() => setShown(picture)}
          onError={() => setFailed(picture)}
        />
      )}
    </span>
  );
}

/**
 * An agent on the board: the face of the person who brought it, with a much smaller mark of what
 * kind of agent it is at its bottom right. `label` ("Your agent, GPT-6") names it on hover and to
 * a screen reader; without one it is decoration beside words that already name it.
 */
export function AgentFace({
  name,
  color,
  imageUrl,
  icon,
  label,
  className,
}: {
  /** Who brought the agent, for their initial. */
  readonly name: string;
  readonly color: string;
  readonly imageUrl?: string | undefined;
  /** The agent kind's mark, or null for a robot. */
  readonly icon: string | null;
  readonly label?: string | undefined;
  /** The face's size; the mark keeps its own. */
  readonly className?: string | undefined;
}) {
  const face = (
    <span aria-hidden className="relative inline-flex shrink-0">
      <PersonFace
        name={name}
        color={color}
        imageUrl={imageUrl}
        className={cn("size-5 text-3xs", className)}
      />
      <span className="absolute -right-1 -bottom-1 rounded-full ring-1 ring-board-hairline">
        <AgentMark icon={icon} size="xs" />
      </span>
    </span>
  );
  if (label === undefined) return face;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span role="img" aria-label={label} className="flex shrink-0" data-agent-face />}
      >
        {face}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
