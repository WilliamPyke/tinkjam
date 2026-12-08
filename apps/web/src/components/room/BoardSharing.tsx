import { useAtomValue } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { UserPlusIcon } from "lucide-react";
import { use } from "react";

import { GuestShareIndicator } from "../chat/GuestShareControls";
import { canShareWithGuestAtom } from "../chat/guestShareAvailability";
import { openGuestShareDialog } from "../chat/guestShareDialogState";
import { Button } from "../ui/button";
import { BoardHeaderAgentsContext } from "./boardFollow";

/**
 * Who is in the room and the way to share it, on the owner's board: the same status and dialog
 * the thread page has. Unshared, it says so once.
 */
export function BoardSharing({
  threadRef,
  shared,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly shared: boolean;
}) {
  const canShare = useAtomValue(canShareWithGuestAtom(threadRef.environmentId));
  const agents = use(BoardHeaderAgentsContext);
  return (
    <span className="flex min-w-0 items-center gap-2">
      {agents}
      {shared ? (
        <GuestShareIndicator threadRef={threadRef} onBoard />
      ) : (
        <span className="text-xs text-muted-foreground">Not shared</span>
      )}
      {canShare ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => openGuestShareDialog(threadRef)}
          data-board-share
        >
          <UserPlusIcon />
          Share
        </Button>
      ) : null}
    </span>
  );
}
