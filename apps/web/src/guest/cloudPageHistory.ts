import {
  CLOUD_PAGE_HISTORY_NOTE_PARAM,
  CLOUD_PAGE_HISTORY_ROUTE,
  CLOUD_PAGE_HISTORY_VERSION_PARAM,
  CLOUD_PAGE_RESTORE_ROUTE,
  CLOUD_PAGE_VERSION_ROUTE,
  CloudPageHistory,
  CloudPageVersionBody,
} from "@t3tools/contracts";

import type { BoardPageHistory } from "../components/room/pageHistory.logic";
import { askCloudBoard } from "./cloudDeckHistory";
import type { JoinedGuestShare } from "./guestShares";

const made = new WeakMap<JoinedGuestShare, Map<boolean, BoardPageHistory>>();

/**
 * The versions of a cloud board's pages, read and restored through the board host. The same
 * object for the same board each time, so the cards that read it do not draw again.
 */
export function cloudPageHistory(share: JoinedGuestShare, canRestore: boolean): BoardPageHistory {
  const known = made.get(share)?.get(canRestore);
  if (known !== undefined) return known;
  const history: BoardPageHistory = {
    canRestore,
    list: (note) =>
      askCloudBoard(share, CLOUD_PAGE_HISTORY_ROUTE, CloudPageHistory, {
        params: { [CLOUD_PAGE_HISTORY_NOTE_PARAM]: note },
      }),
    version: (note, version) =>
      askCloudBoard(share, CLOUD_PAGE_VERSION_ROUTE, CloudPageVersionBody, {
        params: {
          [CLOUD_PAGE_HISTORY_NOTE_PARAM]: note,
          [CLOUD_PAGE_HISTORY_VERSION_PARAM]: version,
        },
      }),
    restore: (note, version) =>
      askCloudBoard(share, CLOUD_PAGE_RESTORE_ROUTE, CloudPageHistory, {
        body: { note, version },
      }),
  };
  made.set(share, new Map(made.get(share)).set(canRestore, history));
  return history;
}
