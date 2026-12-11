import { guestShareRequest } from "@t3tools/client-runtime/rpc";
import {
  CLOUD_BOARD_COPIES_ROUTE,
  CLOUD_BOARD_COPY_ROUTE,
  CLOUD_BOARD_LINK_ROUTE,
  CLOUD_BOARD_SHARING_ROUTE,
  CLOUD_BOARD_PEOPLE_REMOVE_ROUTE,
  CLOUD_BOARD_PEOPLE_ROLE_ROUTE,
  CLOUD_BOARD_PICTURE_COPY_MAX,
  CLOUD_BOARD_PICTURE_COPY_ROUTE,
  CLOUD_BOARD_PICTURES_ROUTE,
  CLOUD_BOARD_ROUTE,
  CLOUD_BOARD_TITLE_MAX_LENGTH,
  CLOUD_BOARD_TITLE_ROUTE,
  CLOUD_BOARD_VIEW_ROUTE,
  CloudBoardCreateResult,
  CloudBoardLinkResult,
  CloudBoardPictureCopyResult,
  CloudBoardPictureResult,
  GUEST_BOARD_ROUTE,
  GUEST_HANDOFF_ROUTE,
  GUEST_NAME_MAX_LENGTH,
  GuestHandoff,
  GuestRedeemResult,
  type CloudBoardLinkKind,
  type CloudBoardLinkSharing,
  type CloudBoardRole,
  type GuestShareView,
  type RoomBoardChange,
} from "@t3tools/contracts";
import { buildGuestLink } from "@t3tools/shared/guestLinks";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { isElectron } from "../env";
import { configuredHostedAppUrl, pageLinkOrigin } from "../hostedPairing";
import { toastManager } from "../components/ui/toast";
import {
  SIGN_IN_UNCONFIRMED,
  boardJoinAuth,
  readBoardAccountProfile,
  refreshAccountBoards,
  saveBoardAccountName,
} from "./boardAccount";
import { resolveBoardName } from "./boardAccount.logic";
import {
  readAccountNameSeed,
  readNameSuggestion,
  readSignedOutName,
  rememberSignedOutName,
} from "./browserIdentity";
import { cloudPicturesElsewhere, cloudPicturesMoved } from "./cloudBoardPictures.logic";
import { cloudBoardsHost, cloudBoardsHosts, cloudBoardsOrigin } from "./cloudBoardsHost";
import {
  type JoinedGuestShare,
  guestShareEndpointOf,
  guestShareOrigin,
  guestViewLinkOf,
  isCloudShare,
  rememberGuestShare,
} from "./guestShares";
import {
  decodeRefusalBody,
  linkRefusalMessage,
  linkRefusalNotice,
  refusalSentence,
} from "./linkRefusal.logic";
import { noteWorkspaceBoardTitle, placeNewBoard } from "./workspaces";

const decodeCreated = Schema.decodeUnknownOption(CloudBoardCreateResult);
const decodeHandoff = Schema.decodeUnknownOption(GuestHandoff);
const decodeRedeemed = Schema.decodeUnknownOption(GuestRedeemResult);
const decodeLinkResult = Schema.decodeUnknownOption(CloudBoardLinkResult);
const decodePicture = Schema.decodeUnknownOption(CloudBoardPictureResult);
const decodePictureCopy = Schema.decodeUnknownOption(CloudBoardPictureCopyResult);

/**
 * The name to join a board under without asking: signed in, the account's own; signed out, the
 * one typed here signed out. Null when that person has none yet.
 */
export const knownBoardName = (): string | null => boardName().known;

/**
 * The name a name field starts with: the known one; else, for an account with none, what it
 * typed here signed out before it signed in, or nothing; signed out, this browser's friendly name.
 */
export const suggestedBoardName = (): string => boardName().suggested;

function boardName() {
  const account = readBoardAccountProfile();
  return resolveBoardName({
    account:
      account === null ? null : { name: account.name, seed: readAccountNameSeed(account.userId) },
    signedOutName: readSignedOutName(),
    suggestion: readNameSuggestion(),
  });
}

/**
 * Keeps the name this person typed for boards: signed in, as their account's (on the account
 * when it can keep one); signed out, as this browser's signed-out name.
 */
export function rememberBoardName(name: string) {
  const kept = name.trim().slice(0, GUEST_NAME_MAX_LENGTH).trim();
  if (kept === "") return;
  if (saveBoardAccountName(kept) === null) rememberSignedOutName(kept);
}

/**
 * Makes a board on the cloud host and joins it as `name`. Resolves to what the browser keeps of
 * it, or to a message for the person making it.
 */
export async function createCloudBoard(input: {
  readonly name: string;
  readonly title?: string;
  readonly accountId?: string;
}): Promise<JoinedGuestShare | string> {
  const origin = cloudBoardsOrigin();
  const host = cloudBoardsHost();
  if (origin === null || host === null) return "Could not reach Tinkjam. Try again.";
  try {
    // Signed in, the board is the account's from the start, on every device it signs in on.
    const account = await boardJoinAuth();
    if (
      account === "unconfirmed" ||
      (input.accountId !== undefined && account?.userId !== input.accountId)
    ) {
      return SIGN_IN_UNCONFIRMED;
    }
    const response = await fetch(`${origin}${CLOUD_BOARD_ROUTE}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(account === null ? {} : { authorization: account.authorization }),
      },
      body: JSON.stringify({
        name: account?.name ?? input.name,
        ...(input.title === undefined ? {} : { title: input.title }),
      }),
      credentials: "omit",
    });
    if (response.status === 401) return "Sign in again to make a board.";
    if (response.status === 429) {
      return "A lot of boards were made from here in the last hour. Try again in a little while, or sign in.";
    }
    const created = response.ok
      ? Option.getOrNull(decodeCreated(await response.json().catch(() => null)))
      : null;
    if (account !== null && readBoardAccountProfile()?.userId !== account.userId) {
      return SIGN_IN_UNCONFIRMED;
    }
    if (created === null) return "Could not reach Tinkjam. Try again.";
    if (account !== null) {
      // Made while the home shows a workspace, it is that workspace's board from the start. Not
      // waited for: the person is already on the board by then.
      void placeNewBoard(created.shareId).then((unplaced) => {
        if (unplaced === null) return;
        toastManager.add({
          type: "error",
          title: "The board stayed in My boards",
          description: unplaced,
        });
      });
      void refreshAccountBoards();
    }
    return {
      host,
      shareId: created.shareId,
      threadId: created.threadId,
      token: created.token,
      credential: created.credential,
      title: input.title ?? "Untitled board",
      joinedAt: new Date().toISOString(),
      made: true,
      ...(account === null ? {} : { accountId: account.userId }),
    };
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/**
 * Makes the caller's own copy of a board whose maker allows it, from their session on it or its
 * view link, and keeps it in this browser as a board they made. Resolves to it, or a message.
 */
export async function copyCloudBoard(
  source: JoinedGuestShare,
  title: string,
): Promise<JoinedGuestShare | string> {
  const origin = cloudBoardsOrigin();
  const host = cloudBoardsHost();
  if (origin === null || host === null) return "Could not reach Tinkjam. Try again.";
  try {
    const account = await boardJoinAuth();
    if (account === "unconfirmed") return SIGN_IN_UNCONFIRMED;
    const response = await fetch(`${origin}${CLOUD_BOARD_COPY_ROUTE}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(account === null ? {} : { authorization: account.authorization }),
      },
      // An account with no name yet is offered none to keep, so its copy needs a stand-in.
      body: JSON.stringify({
        name: account?.name ?? (suggestedBoardName() || "Teammate"),
        source: source.token,
      }),
      credentials: "omit",
    });
    if (response.status === 429) return "You made many boards in the last hour. Try again later.";
    if (response.status === 403) return "Whoever made this board has not allowed copies.";
    const created = response.ok
      ? Option.getOrNull(decodeCreated(await response.json().catch(() => null)))
      : null;
    if (account !== null && readBoardAccountProfile()?.userId !== account.userId) {
      return SIGN_IN_UNCONFIRMED;
    }
    if (created === null) return "Could not make the copy. Try again.";
    if (account !== null) void refreshAccountBoards();
    const copy: JoinedGuestShare = {
      host,
      shareId: created.shareId,
      threadId: created.threadId,
      token: created.token,
      credential: created.credential,
      title: `Copy of ${title}`.slice(0, CLOUD_BOARD_TITLE_MAX_LENGTH),
      joinedAt: new Date().toISOString(),
      made: true,
      ...(account === null ? {} : { accountId: account.userId }),
    };
    rememberGuestShare(copy);
    return copy;
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/** Lets anyone who can see the board copy it, or stops that. Resolves to null, or a message. */
export async function setCloudBoardCopies(
  share: JoinedGuestShare,
  on: boolean,
): Promise<string | null> {
  try {
    const response = await guestShareRequest(
      guestShareEndpointOf(share),
      CLOUD_BOARD_COPIES_ROUTE,
      {
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ on }),
        },
      },
    );
    if (response.ok) return null;
    return response.status === 403
      ? "Only the person who made this board can change this."
      : "Tinkjam did not save that change. Try again.";
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/** Renames a cloud board for everyone on it. Resolves to null, or to what went wrong. */
export async function renameCloudBoard(
  share: JoinedGuestShare,
  title: string,
): Promise<string | null> {
  // The host takes no longer name, so a long one is cut rather than refused.
  const kept = title.slice(0, CLOUD_BOARD_TITLE_MAX_LENGTH).trim();
  try {
    const response = await guestShareRequest(guestShareEndpointOf(share), CLOUD_BOARD_TITLE_ROUTE, {
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: kept }),
      },
    });
    if (!response.ok) return "Tinkjam did not save the new name. Try again.";
    if (kept !== "") noteWorkspaceBoardTitle(share.shareId, kept);
    return null;
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/** Deletes a cloud board for everyone on it; only its maker may. Resolves to null, or why not. */
export async function deleteCloudBoard(share: JoinedGuestShare): Promise<string | null> {
  try {
    const response = await guestShareRequest(guestShareEndpointOf(share), CLOUD_BOARD_ROUTE, {
      init: { method: "DELETE" },
    });
    if (response.ok) return null;
    return response.status === 403
      ? "Only the person who made this board can delete it."
      : "Tinkjam did not delete the board. Try again.";
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/**
 * Takes someone off a cloud board: the maker removing a person, or anyone themselves, which is
 * leaving. Resolves to null, or to what went wrong.
 */
export async function removeFromCloudBoard(
  share: JoinedGuestShare,
  guestId: string,
): Promise<string | null> {
  try {
    const response = await guestShareRequest(
      guestShareEndpointOf(share),
      CLOUD_BOARD_PEOPLE_REMOVE_ROUTE,
      {
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ guestId }),
        },
      },
    );
    // Already gone counts as done.
    if (response.ok || response.status === 410) return null;
    return response.status === 403
      ? "Only the person who made this board can remove people."
      : "Tinkjam did not save that change. Try again.";
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/** Keeps an image with a cloud board: its address, or what went wrong in plain words. */
export async function uploadCloudBoardPicture(
  share: JoinedGuestShare,
  image: Blob,
): Promise<{ readonly src: string } | { readonly problem: string }> {
  try {
    const response = await guestShareRequest(
      guestShareEndpointOf(share),
      CLOUD_BOARD_PICTURES_ROUTE,
      {
        init: {
          method: "POST",
          headers: { "content-type": "application/octet-stream" },
          body: image,
        },
      },
    );
    const answer: unknown = await response.json().catch(() => null);
    const kept = response.ok ? Option.getOrNull(decodePicture(answer)) : null;
    if (kept !== null) return { src: kept.src };
    const refusal = Option.getOrNull(decodeRefusalBody(answer));
    if (response.status === 429)
      return { problem: "Too many images at once. Try again in a minute." };
    if (response.status === 403)
      return { problem: "You can look at this board, but not change it." };
    if (response.status === 400 || response.status === 409) {
      return { problem: refusal?.message ?? "Tinkjam could not keep this image." };
    }
    return { problem: "Tinkjam could not keep this image. Try again." };
  } catch {
    return { problem: "Could not reach Tinkjam. Try again." };
  }
}

/**
 * Pages pasted on a cloud board, naming the copies it now keeps of the images they showed from
 * other boards; null when they show none. An image the board did not take keeps its address.
 */
export function copyCloudBoardPictures(
  share: JoinedGuestShare,
  pages: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> | null {
  const hosts = cloudBoardsHosts();
  const elsewhere = cloudPicturesElsewhere(pages, share.shareId, hosts);
  if (elsewhere.size === 0) return null;
  return (async () => {
    let now = pages;
    for (const [from, ids] of elsewhere) {
      for (let at = 0; at < ids.length; at += CLOUD_BOARD_PICTURE_COPY_MAX) {
        try {
          const response = await guestShareRequest(
            guestShareEndpointOf(share),
            CLOUD_BOARD_PICTURE_COPY_ROUTE,
            {
              init: {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  from,
                  ids: ids.slice(at, at + CLOUD_BOARD_PICTURE_COPY_MAX),
                }),
              },
            },
          );
          const kept = response.ok
            ? Option.getOrNull(decodePictureCopy(await response.json().catch(() => null)))
            : null;
          if (kept === null) break;
          now = cloudPicturesMoved(now, from, share.shareId, new Set(kept.ids), hosts);
        } catch {
          break;
        }
      }
    }
    return now;
  })();
}

/** A short-lived token this person's own machine joins a cloud board with, or null. */
export async function cloudBoardHandoff(share: JoinedGuestShare): Promise<string | null> {
  try {
    const response = await guestShareRequest(guestShareEndpointOf(share), GUEST_HANDOFF_ROUTE, {
      init: { method: "POST" },
    });
    if (!response.ok) return null;
    return Option.getOrNull(decodeHandoff(await response.json().catch(() => null)))?.token ?? null;
  } catch {
    return null;
  }
}

/**
 * Lays changes out on a new cloud board, one at a time, as a line waits for the cards it joins.
 * Resolves to whether all were taken.
 */
export async function putOnCloudBoard(
  share: JoinedGuestShare,
  changes: ReadonlyArray<RoomBoardChange>,
): Promise<boolean> {
  const endpoint = guestShareEndpointOf(share);
  for (const change of changes) {
    const taken = await guestShareRequest(endpoint, GUEST_BOARD_ROUTE, {
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(change),
      },
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (!taken) return false;
  }
  return true;
}

/**
 * A link to a cloud board with `credential`, its edit or view link: the usual guest link, opening
 * on this app (the hosted app from the desktop app, whose own pages others cannot open).
 */
export function cloudBoardLink(share: JoinedGuestShare, credential: string): string | null {
  if (!isCloudShare(share)) return null;
  return buildGuestLink({
    host: share.host,
    credential,
    hostedAppUrl: isElectron ? configuredHostedAppUrl() : pageLinkOrigin(),
  });
}

/**
 * The board's view link this person may hand on, while it is on. A host that names no links leaves
 * the view link this browser opened the board with, if it did.
 */
export function boardViewLinkOf(
  share: JoinedGuestShare,
  view: Pick<GuestShareView, "links">,
): string | undefined {
  if (view.links === undefined) return share.viewOnly === true ? guestViewLinkOf(share) : undefined;
  return view.links.view === undefined
    ? undefined
    : (cloudBoardLink(share, view.links.view) ?? undefined);
}

/**
 * Opens a cloud board from its view link: no name and no seat, the link itself is the session.
 * Resolves to what the browser keeps of it, to a message, or to the tag for a failure that can be retried.
 */
export async function openViewLink(input: {
  readonly credential: string;
  readonly host: string;
}): Promise<JoinedGuestShare | string | { readonly temporary: true }> {
  const temporary = { temporary: true as const };
  try {
    const response = await fetch(`${guestShareOrigin(input.host)}${CLOUD_BOARD_VIEW_ROUTE}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: input.credential }),
      credentials: "omit",
    });
    if (
      response.status === 429 ||
      response.status >= 500 ||
      (!response.ok && response.status < 400)
    ) {
      return temporary;
    }
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const refused = Option.getOrNull(decodeRefusalBody(json));
      if (refused !== null && (refused.detail !== undefined || refused.message !== undefined)) {
        return linkRefusalMessage(refused);
      }
      // A host that refuses without saying why turned the link off or replaced it.
      return response.status === 403 || response.status === 410
        ? refusalSentence(linkRefusalNotice("replaced"))
        : temporary;
    }
    const opened = Option.getOrNull(decodeRedeemed(json));
    if (opened === null || opened.threadId === undefined) return temporary;
    return {
      host: input.host,
      shareId: opened.shareId,
      threadId: opened.threadId,
      token: opened.token,
      title: opened.title?.trim() || "Shared board",
      joinedAt: new Date().toISOString(),
      viewOnly: true,
    };
  } catch {
    return temporary;
  }
}

/**
 * Makes one of a cloud board's links anew, which ends the old one, or turns it off. Resolves to
 * the new credential, null once off, or a message.
 */
export async function setCloudBoardLink(
  share: JoinedGuestShare,
  kind: CloudBoardLinkKind,
  on: boolean,
): Promise<{ readonly credential: string | null } | string> {
  try {
    const response = await guestShareRequest(guestShareEndpointOf(share), CLOUD_BOARD_LINK_ROUTE, {
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, on }),
      },
    });
    if (response.status === 403) return "Only the person who made this board can change its links.";
    const result = response.ok
      ? Option.getOrNull(decodeLinkResult(await response.json().catch(() => null)))
      : null;
    return result ?? "Tinkjam did not save that change. Try again.";
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/**
 * Sets who a cloud board's links let in; `renew` also makes both links anew, which ends the old
 * ones. Resolves to null, or what went wrong.
 */
export async function setCloudBoardSharing(
  share: JoinedGuestShare,
  sharing: CloudBoardLinkSharing,
  renew = false,
): Promise<string | null> {
  try {
    const response = await guestShareRequest(
      guestShareEndpointOf(share),
      CLOUD_BOARD_SHARING_ROUTE,
      {
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(renew ? { sharing, renew } : { sharing }),
        },
      },
    );
    if (response.ok) return null;
    if (response.status === 403) return "Only the person who made this board can change its links.";
    return response.status === 404
      ? "Link sharing is not available yet. Try again later."
      : "Tinkjam did not save that change. Try again.";
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}

/** Lets someone on a cloud board edit it, or only look. Resolves to null, or what went wrong. */
export async function setCloudBoardRole(
  share: JoinedGuestShare,
  guestId: string,
  role: CloudBoardRole,
): Promise<string | null> {
  try {
    const response = await guestShareRequest(
      guestShareEndpointOf(share),
      CLOUD_BOARD_PEOPLE_ROLE_ROUTE,
      {
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ guestId, role }),
        },
      },
    );
    if (response.ok) return null;
    return response.status === 403
      ? "Only the person who made this board can change who edits it."
      : "Tinkjam did not save that change. Try again.";
  } catch {
    return "Could not reach Tinkjam. Try again.";
  }
}
