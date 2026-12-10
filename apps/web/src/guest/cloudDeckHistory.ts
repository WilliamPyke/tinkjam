import { guestShareRequest } from "@t3tools/client-runtime/rpc";
import {
  CLOUD_DECK_COPY_ROUTE,
  CLOUD_DECK_FORGET_ROUTE,
  CLOUD_DECK_HISTORY_DECK_PARAM,
  CLOUD_DECK_HISTORY_ROUTE,
  CLOUD_DECK_HISTORY_VERSION_PARAM,
  CLOUD_DECK_RESTORE_ROUTE,
  CLOUD_DECK_SAVE_ROUTE,
  CLOUD_DECK_VERSION_ROUTE,
  CloudDeckCopyResult,
  CloudDeckHistory,
  CloudDeckRestoreResult,
  CloudDeckVersionSlides,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type {
  SlideDeckHistory,
  SlideHistoryAnswer,
} from "../components/room/slides/slideHistory.logic";
import { type JoinedGuestShare, guestShareEndpointOf } from "./guestShares";
import { decodeRefusalBody } from "./linkRefusal.logic";

const UNREACHABLE = "Could not reach Tinkjam. Try again.";
const VIEW_ONLY = "You can look at this board, but not change it.";
const TOO_FAST = "Too many requests at once. Try again in a minute.";

/** A request of the board host for someone who can change the board, answered or with why not. */
export async function askCloudBoard<A, E>(
  share: JoinedGuestShare,
  route: string,
  schema: Schema.Codec<A, E>,
  options: { readonly params?: Record<string, string>; readonly body?: unknown },
): Promise<SlideHistoryAnswer<A>> {
  try {
    const response = await guestShareRequest(guestShareEndpointOf(share), route, {
      ...(options.params === undefined ? {} : { params: options.params }),
      ...(options.body === undefined
        ? {}
        : {
            init: {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(options.body),
            },
          }),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const decoded = Schema.decodeUnknownOption(schema)(answer);
      if (Option.isSome(decoded)) return { value: decoded.value };
    }
    if (response.status === 403) return { problem: VIEW_ONLY };
    if (response.status === 429) return { problem: TOO_FAST };
    const message = Option.getOrNull(decodeRefusalBody(answer))?.message;
    return { problem: message ?? "Tinkjam could not do that. Try again." };
  } catch {
    return { problem: UNREACHABLE };
  }
}

/** One deck's saved versions on a cloud board, read and changed through the board host. */
export function cloudDeckHistory(share: JoinedGuestShare, deck: string): SlideDeckHistory {
  const named = (version: string) => ({ deck, version });
  return {
    list: () =>
      askCloudBoard(share, CLOUD_DECK_HISTORY_ROUTE, CloudDeckHistory, {
        params: { [CLOUD_DECK_HISTORY_DECK_PARAM]: deck },
      }),
    version: (version) =>
      askCloudBoard(share, CLOUD_DECK_VERSION_ROUTE, CloudDeckVersionSlides, {
        params: {
          [CLOUD_DECK_HISTORY_DECK_PARAM]: deck,
          [CLOUD_DECK_HISTORY_VERSION_PARAM]: version,
        },
      }),
    save: (name) =>
      askCloudBoard(share, CLOUD_DECK_SAVE_ROUTE, CloudDeckHistory, { body: { deck, name } }),
    restore: (version) =>
      askCloudBoard(share, CLOUD_DECK_RESTORE_ROUTE, CloudDeckRestoreResult, {
        body: named(version),
      }),
    copy: (version) =>
      askCloudBoard(share, CLOUD_DECK_COPY_ROUTE, CloudDeckCopyResult, { body: named(version) }),
    forget: (version) =>
      askCloudBoard(share, CLOUD_DECK_FORGET_ROUTE, CloudDeckHistory, { body: named(version) }),
  };
}
