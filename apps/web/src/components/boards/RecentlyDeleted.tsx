import type { CloudBoardAccountBoard } from "@t3tools/contracts";
import { RotateCcwIcon } from "lucide-react";
import { useState } from "react";

import { settleTrashedBoard } from "~/guest/boardAccount";
import { ensureLocalApi } from "~/localApi";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { type TrashedBoard, trashedBoardsShown } from "./boardsHome.logic";

/**
 * Boards the signed-in account made and deleted, each kept for a while to restore. Only shows
 * while there is one.
 */
export function RecentlyDeleted(props: {
  readonly boards: ReadonlyArray<CloudBoardAccountBoard>;
  readonly nowMs: number;
}) {
  const trashed = trashedBoardsShown(props.boards, props.nowMs);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  if (trashed.length === 0) return null;
  const settle = async (board: TrashedBoard, action: "restore" | "delete") => {
    if (action === "delete") {
      const confirmed = await ensureLocalApi().dialogs.confirm(
        [
          `Delete "${board.title}" forever?`,
          "It is deleted for everyone on it, with everything on it. This cannot be undone.",
        ].join("\n"),
        { variant: "destructive", confirmLabel: "Delete forever" },
      );
      if (!confirmed) return;
    }
    setPending((current) => new Set(current).add(board.shareId));
    const failed = await settleTrashedBoard(board.shareId, action);
    setPending((current) => {
      const next = new Set(current);
      next.delete(board.shareId);
      return next;
    });
    if (failed === null) {
      toastManager.add({
        type: "success",
        title: action === "restore" ? "Board restored" : "Board deleted",
      });
      return;
    }
    toastManager.add({
      type: "error",
      title: action === "restore" ? "Could not restore the board" : "Could not delete the board",
      description: failed,
    });
  };
  return (
    <section className="flex flex-col gap-2" aria-label="Recently deleted" data-boards-trash>
      <h2 className="text-ui-sm font-medium text-muted-foreground">Recently deleted</h2>
      <ul className="flex flex-col gap-1">
        {trashed.map((board) => {
          const busy = pending.has(board.shareId);
          return (
            <li key={board.shareId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 truncate text-ui-sm text-foreground">{board.title}</span>
              <span className="text-xs text-muted-foreground">
                {board.daysLeft === 1 ? "1 day left" : `${board.daysLeft} days left`}
              </span>
              <span className="ms-auto flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void settle(board, "restore")}
                  data-trash-restore
                >
                  <RotateCcwIcon />
                  Restore
                </Button>
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => void settle(board, "delete")}
                  data-trash-delete
                >
                  Delete forever
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
