import {
  CLOUD_DELETED_CARDS_ROUTE,
  CLOUD_DELETED_RESTORE_ROUTE,
  CLOUD_DELETED_UNDO_ROUTE,
  CloudDeletedCards,
  CloudDeletedRestoreResult,
  CloudDeletedUndoResult,
} from "@t3tools/contracts";

import type { BoardDeletedCards } from "../components/room/boardRecentlyDeleted.logic";
import { askCloudBoard } from "./cloudDeckHistory";
import type { JoinedGuestShare } from "./guestShares";

/** A cloud board's deleted cards, read and restored through the board host. */
export const cloudDeletedCards = (share: JoinedGuestShare): BoardDeletedCards => ({
  list: () => askCloudBoard(share, CLOUD_DELETED_CARDS_ROUTE, CloudDeletedCards, {}),
  restore: (group, cards) =>
    askCloudBoard(share, CLOUD_DELETED_RESTORE_ROUTE, CloudDeletedRestoreResult, {
      body: cards === undefined ? { group } : { group, cards },
    }),
  undo: (restore) =>
    askCloudBoard(share, CLOUD_DELETED_UNDO_ROUTE, CloudDeletedUndoResult, { body: { restore } }),
});
