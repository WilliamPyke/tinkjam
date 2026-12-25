import { useAtomValue } from "@effect/atom-react";
import { guestEnvironmentId, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { type GuestShareEndpoint, guestShareRequest } from "@t3tools/client-runtime/rpc";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { deriveThreadStructureRuntime } from "@t3tools/client-runtime/state/thread-execution";
import { shouldShowLoadEarlierControl } from "@t3tools/client-runtime/state/threads";
import {
  type EnvironmentId,
  GUEST_BOARD_CHANGES_ROUTE,
  GUEST_BOARD_CLIENT_PARAM,
  GUEST_BOARD_CODE_ROUTE,
  GUEST_BOARD_CURSOR_ROUTE,
  GUEST_BOARD_EDITING_ROUTE,
  GUEST_BOARD_PRESENT_ROUTE,
  GUEST_BOARD_PULL_REQUEST_ROUTE,
  GUEST_BOARD_ROUTE,
  GUEST_BOARD_SEQ_PARAM,
  GUEST_HANDOFF_ROUTE,
  GUEST_MESSAGE_MAX_LENGTH,
  GuestId,
  GuestMessageId,
  GuestShareId,
  type GuestShareView,
  type RoomAgentActivity,
  type RoomBoardChange,
  type RoomBoardChangesRequest,
  RoomBoardChangesResult,
  ROOM_CURSOR_MAX_BYTES,
  ROOM_SLIDE_RESTORED_STATUS,
  RoomCodePatch,
  type RoomCodePatchScope,
  type RoomBoardNote,
  type ModelSelection,
  type ScopedThreadRef,
  type ScribeCallRequest,
  type ThreadId,
  type ThreadGuest,
} from "@t3tools/contracts";
import { callRequestsOfferedBy } from "@t3tools/shared/scribeCallRequests";
import { Navigate, useNavigate, useParams } from "@tanstack/react-router";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  endedShareNoticesAtom,
  guestRoomAtom,
  guestRoomAudienceAtom,
  guestRoomBoxesAtom,
  guestRoomCursorsAtom,
  guestRoomSummonsAtom,
  guestRoomWorkshopAtom,
  guestRoomDrawingsAtom,
  guestRoomEditingAtom,
  guestRoomEditorsAtom,
  guestRoomPresentersAtom,
  guestRoomPresentingAtom,
  guestRoomReactionAtom,
  guestRoomStreamAtom,
  guestRoomViewsAtom,
  guestShareEndpointOf,
  guestShareLocation,
  guestSharesAtom,
  noteDrawn,
  isCloudShare,
  type JoinedGuestShare,
  markGuestShareOpened,
  reopeningSharesAtom,
} from "~/guest/guestShares";
import { CLOUD_BOARD_PATH } from "~/guest/boardAddress";
import { boardLinksOf } from "~/guest/boardLinks.logic";
import { boardAccountsEnabled, useAccountPictureOn, useBoardAccount } from "~/guest/boardAccount";
import { cloudBoardsHost } from "~/guest/cloudBoardsHost";
import {
  boardViewLinkOf,
  copyCloudBoard,
  renameCloudBoard,
  copyCloudBoardPictures,
  uploadCloudBoardPicture,
} from "~/guest/cloudBoards";
import { cloudDeckHistory } from "~/guest/cloudDeckHistory";
import { cloudPageHistory } from "~/guest/cloudPageHistory";
import { cloudDeletedCards } from "~/guest/cloudDeletedCards";
import { useThreadActions } from "~/hooks/useThreadActions";
import { randomUUID } from "~/lib/utils";
import { endBoardLanding, isLandingOnBoard } from "~/guestPage";
import { boardChangeRetryController } from "~/guest/boardChangeRetries";
import { deriveThreadAgentWorking } from "~/session-logic";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironment, useEnvironmentProviders } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useQuietThreadShells } from "~/state/entities";
import { environmentThreadDetails, threadEnvironment, useEnvironmentThread } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  boardContextCards,
  boardTurnSelection,
  guestBoardPromptText,
  ownerWritingArtifactId,
} from "../chat/roomBoardPrompt";
import type { MessagesTimelineHistoryControls } from "../chat/MessagesTimeline";
import { TinkjamLoading } from "../TinkjamLoading";
import { GoToTinkjam, GuestNotice } from "./GuestNotice";
import { BoardAgentAccess } from "../room/BoardAgentAccess";
import { composerDraftPick } from "../room/BoardModelPicker";
import { boardAgentEndOf } from "../room/boardAgents.logic";
import { CALL_REQUESTS_BOX_TITLE } from "../room/boardCallRequests.logic";
import { useOwnSuggestions } from "../room/useOwnSuggestions";
import {
  type BoardLocalModelPick,
  boardBoxModelPick,
  boardLocalModelPick,
  boardNewBoxModel,
} from "../room/boardBoxModel.logic";
import { markBoardGuideStep } from "../room/boardGuideState";
import { BoardChatPanel, BoardChatPanelNote, BoardConversation } from "../room/BoardChatPanel";
import { useBoardViewMode } from "../room/BoardPlan";
import { BoardMentionsProvider } from "../room/BoardMentions";
import { BoardPageHistoryContext } from "../room/pageHistory.logic";
import { type LivePresentLink, presentSender, reactionLimiter } from "../room/slides/livePresent";
import { editingSender, type LiveEditLink } from "../room/slides/liveEditing";
import { BoardSplit } from "../room/BoardSplit";
import { BoardThreadPicker } from "../room/BoardThreadPicker";
import type { BoardVoiceAccess } from "../room/BoardVoice";
import { syncLacksMethod } from "../room/boardVoiceLink.logic";
import { RoomBoard, RoomCursors } from "../room/RoomBoard";
import { BoxApproval } from "../room/RoomBoardThreadBox";
import {
  ROOM_CODE_PATCH_UNREADABLE,
  type ReadRoomCodePatch,
  type RoomCodePatchRead,
  roomCodePatchRead,
} from "../room/RoomBoardCode";
import { revealRoomReply } from "../room/RoomReplyComments";
import { useOpenPullRequest } from "../room/useOpenPullRequest";
import { useAccountBoardOpen } from "./useAccountBoardOpen";
import {
  BOARD_THREAD_MESSAGES,
  type BoardPresence,
  appendNoteToDraft,
  boardAgentCode,
  boardCursorColor,
  type BoardPoint,
  type BoardPrompt,
  boardMessages,
  boardNoteMessage,
  boardPresenceWithin,
  boardThreadBoxTitle,
} from "../room/roomBoard.logic";
import type { BoardWorkshopLink } from "../room/boardWorkshop.logic";
import { RoomLiveContext, type RoomLiveStore, createRoomLiveStore } from "../room/roomBoardLive";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { BoardTitle } from "../boards/BoardTitle";
import { InboxBell } from "../boards/InboxBell";
import { BoardAgentFolder } from "./BoardAgentFolder";
import { BringAgentDialog } from "./BringAgentDialog";
import { CloudBoardSharing } from "./CloudBoardSharing";
import { ViewOnlyBar } from "./ViewOnlyBar";
import {
  boardChangeFailureIsTemporary,
  boardChangeRetryDelayMs,
  guestShareIdOfEnvironment,
  nextAwaitingRowIds,
} from "./guestStream.logic";
import { BoardSyncNote, holdBoardChange } from "./BoardSyncNote";
import { useMeetingsOnComputer } from "../room/BoardMeetings";
import { ownAgentFailureMessage } from "./bringAgent.logic";
import {
  decodeHandoff,
  openOnMyMachine,
  postBoardWorkshop,
  postGuestAction,
  postGuestMessage,
} from "./guestRequests";
import { useJoinBoardOnComputer } from "./joinBoardOnComputer";
import { announceRoomMachineJoined } from "~/guest/roomMachineJoins";
import {
  type OwnRoomMachine,
  OwnBoxComputerPicker,
  OwnBoxModelPicker,
  useOwnRoomMachine,
} from "./ownRoomMachine";

// A cloud board never shows the conversation, so it, its timeline and its markdown load when it opens.
const GuestThread = lazy(() =>
  import("./GuestThread").then((module) => ({ default: module.GuestThread })),
);

// A reload keeps the tab's session, so it keeps which messages still wait for a row too.
const AWAITING_ROWS_KEY = "t3:guest-awaiting-rows";
const AWAITING_ROWS_LIMIT = 50;

function readAwaitingRowIds(): ReadonlySet<GuestMessageId> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(AWAITING_ROWS_KEY) ?? "[]");
    return new Set(
      Array.isArray(stored)
        ? stored.filter((id) => typeof id === "string").map((id) => GuestMessageId.make(id))
        : [],
    );
  } catch {
    return new Set();
  }
}

function writeAwaitingRowIds(ids: ReadonlySet<GuestMessageId>) {
  try {
    sessionStorage.setItem(AWAITING_ROWS_KEY, JSON.stringify([...ids].slice(-AWAITING_ROWS_LIMIT)));
  } catch {}
}

// This page's changes in the order it sent them, so the board host can drop one that arrives
// after a newer one from here replaced it.
const BOARD_CLIENT = randomUUID();
let boardSeq = 0;
const nextBoardSeq = () => (boardSeq += 1);

/**
 * Changes this page sent to each board that the host has not answered, which a page closing sends
 * again with the rest, as one may not have left the browser yet. Only those the host takes once by
 * their place in the page's order, so a copy that arrives second changes nothing.
 */
const unansweredBoardChanges = new Map<
  string,
  Map<number, { readonly change: RoomBoardChange; resent: boolean }>
>();
const BOARD_CHANGES_SENT_AGAIN: ReadonlySet<RoomBoardChange["type"]> = new Set<
  RoomBoardChange["type"]
>([
  "note.put",
  "note.remove",
  "notes.move",
  "card.move",
  "card.resize",
  "edge.put",
  "edge.remove",
  "edge.shape",
  "edge.pin",
  "artifact.write",
]);
// Keepalive requests share 64 KiB of body; the rest is left for the pointer leaving the board.
const BOARD_CLOSE_MAX_BYTES = 60 * 1024;

const boardChangeTaken = (status: number | null) =>
  status !== null && status >= 200 && status < 300;

/** The host's answer to one board change, or null when nothing answered. */
async function sendBoardChange(
  endpoint: GuestShareEndpoint,
  change: RoomBoardChange,
  // `keepalive`: sent as the page closes, which it outlives.
  how: { readonly signal: AbortSignal } | { readonly keepalive: true },
  seq: number,
  // Hears a host that says it is sent too much, with how long it asks to be left alone.
  busy?: (askedMs: number | null) => void,
): Promise<number | null> {
  try {
    const response = await guestShareRequest(endpoint, GUEST_BOARD_ROUTE, {
      params: { [GUEST_BOARD_CLIENT_PARAM]: BOARD_CLIENT, [GUEST_BOARD_SEQ_PARAM]: String(seq) },
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(change),
        ...how,
      },
    });
    if (response.status === 429) {
      busy?.(boardRetryAfterMs(response.headers.get("retry-after"), Date.now()));
    }
    return response.status;
  } catch {
    return null;
  }
}

const BOARD_HOLD_MAX_MS = 60_000;
/** Changes waiting on a held board go again over this long, not all in the same instant. */
const BOARD_HOLD_SPREAD_MS = 2_000;

/** A Retry-After header, seconds or a date, as a wait of a minute at most; null with none. */
function boardRetryAfterMs(header: string | null, now: number): number | null {
  if (header === null || header.trim() === "") return null;
  const seconds = Number(header);
  const wait = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(header) - now;
  return Number.isFinite(wait) ? Math.min(Math.max(wait, 0), BOARD_HOLD_MAX_MS) : null;
}

// A board whose host said it is sent too much: no change goes to it before `until`.
const boardHolds = new Map<string, { readonly until: number; readonly strikes: number }>();

/** Holds a board for as long as its host asked; else 2, 4, 8, then 15 seconds each time. */
function holdBusyBoard(shareId: string, askedMs: number | null) {
  const now = Date.now();
  const hold = boardHolds.get(shareId);
  // An answer to a change sent before the hold began says nothing new.
  if (hold !== undefined && now < hold.until) return;
  const strikes = (hold?.strikes ?? 0) + 1;
  const wait = askedMs ?? Math.min(1_000 * 2 ** strikes, 15_000);
  boardHolds.set(shareId, { until: now + wait, strikes });
}

/** A change's wait before its next try: its own, a little less at random, or its board's hold. */
function boardChangeWaitMs(shareId: string, own: number): number {
  const held = (boardHolds.get(shareId)?.until ?? 0) - Date.now();
  return Math.max(
    own * (1 - Math.random() / 4),
    held > 0 ? held + Math.random() * BOARD_HOLD_SPREAD_MS : 0,
  );
}

const decodeChangesResult = Schema.decodeUnknownOption(RoomBoardChangesResult);

/**
 * Sends changes as the page closes, in a way it outlives, and says which were taken. A cloud
 * board's host takes them in one request and in this order; a machine's room takes each alone.
 */
export async function sendBoardChangesAsPageCloses(
  endpoint: GuestShareEndpoint,
  changes: ReadonlyArray<RoomBoardChange>,
  cloud: boolean,
): Promise<ReadonlyArray<boolean>> {
  if (!cloud) {
    return Promise.all(
      changes.map((change) =>
        sendBoardChange(endpoint, change, { keepalive: true }, nextBoardSeq()).then(
          boardChangeTaken,
        ),
      ),
    );
  }
  const fresh = changes.map((change) => ({ seq: nextBoardSeq(), change }));
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  let room = BOARD_CLOSE_MAX_BYTES - bytes({ client: BOARD_CLIENT, changes: fresh });
  // Newest first, as the oldest most likely arrived already; one too big to go along is skipped.
  const again = [...(unansweredBoardChanges.get(endpoint.shareId) ?? [])]
    .filter(([, sent]) => !sent.resent)
    .toSorted(([a], [b]) => b - a)
    .filter(([seq, { change }]) => {
      const size = bytes({ seq, change }) + 1;
      if (size > room) return false;
      room -= size;
      return true;
    })
    .toReversed();
  const request: RoomBoardChangesRequest = {
    client: BOARD_CLIENT,
    changes: [...again.map(([seq, { change }]) => ({ seq, change })), ...fresh],
  };
  if (request.changes.length === 0) return [];
  for (const [, sent] of again) sent.resent = true;
  try {
    const response = await guestShareRequest(endpoint, GUEST_BOARD_CHANGES_ROUTE, {
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
        keepalive: true,
      },
    });
    const answer = response.ok
      ? decodeChangesResult(await response.json().catch(() => null))
      : Option.none();
    return changes.map(
      (_, index) =>
        Option.isSome(answer) &&
        boardChangeTaken(answer.value.results[again.length + index]?.status ?? null),
    );
  } catch {
    return changes.map(() => false);
  }
}

const boardChangeRetry = (waitMs: number, signal: AbortSignal) =>
  new Promise<boolean>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (again: boolean) => {
      signal.removeEventListener("abort", stop);
      window.removeEventListener("online", retry);
      if (timer !== undefined) clearTimeout(timer);
      resolve(again);
    };
    const retry = () => settle(true);
    const stop = () => settle(false);
    timer = navigator.onLine ? setTimeout(retry, waitMs) : undefined;
    if (!navigator.onLine) window.addEventListener("online", retry, { once: true });
    signal.addEventListener("abort", stop, { once: true });
  });

/**
 * Sends one change to the room's board; resolves to whether it was taken. A host down or busy gets
 * it again until it answers, unless `retry` says a newer change replaced it, which counts as taken.
 * The board's queue keeps later changes to the card behind it. A refusal (`restored` hears of one
 * made over what changed since), or leaving or ending the board, resolves false at once.
 */
export async function postBoardChange(
  endpoint: GuestShareEndpoint,
  change: RoomBoardChange,
  retry?: () => boolean,
  restored?: () => void,
): Promise<boolean> {
  let settle: (() => void) | null = null;
  const controller = boardChangeRetryController(endpoint.shareId);
  // Its tries are the same change, so the host takes it once and never over a newer one.
  const seq = nextBoardSeq();
  const unanswered = BOARD_CHANGES_SENT_AGAIN.has(change.type)
    ? (unansweredBoardChanges.get(endpoint.shareId) ??
      unansweredBoardChanges.set(endpoint.shareId, new Map()).get(endpoint.shareId))
    : undefined;
  unanswered?.set(seq, { change, resent: false });
  try {
    let own = 0;
    for (let tries = 0; ; tries += 1) {
      // Its own wait after a failed try, and its board's hold, both end before it is sent.
      for (;;) {
        if (controller.signal.aborted) return false;
        const wait = boardChangeWaitMs(endpoint.shareId, own);
        if (wait <= 0) break;
        if (settle === null) settle = holdBoardChange(endpoint.shareId);
        if (!(await boardChangeRetry(wait, controller.signal))) return false;
        if (retry?.() === false) return true;
        own = 0;
      }
      const status = await sendBoardChange(
        endpoint,
        change,
        { signal: controller.signal },
        seq,
        (askedMs) => holdBusyBoard(endpoint.shareId, askedMs),
      );
      if (controller.signal.aborted) return false;
      if (boardChangeTaken(status)) {
        const hold = boardHolds.get(endpoint.shareId);
        if (hold !== undefined && Date.now() >= hold.until) boardHolds.delete(endpoint.shareId);
        return true;
      }
      if (status === ROOM_SLIDE_RESTORED_STATUS) restored?.();
      if (!boardChangeFailureIsTemporary(status)) return false;
      // A toggle sent twice would undo itself, and a failed answer does not say it did not land.
      if (change.type === "note.react" || change.type === "artifact.restore") {
        toastManager.add({ type: "error", title: "That change was not saved. Try again." });
        return false;
      }
      if (settle === null) settle = holdBoardChange(endpoint.shareId);
      own = boardChangeRetryDelayMs(tries);
    }
  } finally {
    unanswered?.delete(seq);
    settle?.();
  }
}

const decodeCodePatch = Schema.decodeUnknownOption(RoomCodePatch);

/** One file of a code window, read by the owner's server, which has the box's thread. */
async function readRoomCodePatch(
  endpoint: GuestShareEndpoint,
  noteId: string,
  path: string,
  scope: RoomCodePatchScope,
): Promise<RoomCodePatchRead> {
  try {
    const response = await guestShareRequest(endpoint, GUEST_BOARD_CODE_ROUTE, {
      params: { note: noteId, path, scope },
    });
    if (response.status === 429) {
      return { error: "Too many files opened in a minute. Wait a moment." };
    }
    const read = response.ok
      ? decodeCodePatch(await response.json().catch(() => null))
      : Option.none();
    return Option.isSome(read) ? roomCodePatchRead(read.value) : ROOM_CODE_PATCH_UNREADABLE;
  } catch {
    return ROOM_CODE_PATCH_UNREADABLE;
  }
}

/** Asks the owner's server to read a pull request window again; the board shows the read. */
function refreshRoomPullRequest(endpoint: GuestShareEndpoint, noteId: string) {
  void guestShareRequest(endpoint, GUEST_BOARD_PULL_REQUEST_ROUTE, {
    params: { note: noteId },
    init: { method: "POST" },
  }).catch(() => {});
}

/** Shows the room where this guest's pointer is and what their board shows. A lost one is replaced soon. */
function postBoardCursor(endpoint: GuestShareEndpoint, presence: BoardPresence) {
  void guestShareRequest(endpoint, GUEST_BOARD_CURSOR_ROUTE, {
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(boardPresenceWithin(presence, ROOM_CURSOR_MAX_BYTES)),
      // The pointer leaving, or the board closing, is sent even as the page goes away.
      keepalive: presence.at === null,
    },
  }).catch(() => {});
}

/** A board's own address with no session here: a member who signs in opens it as themselves. */
function SignedOutBoardNotice() {
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  return (
    <GuestNotice
      title="This address only works for people already on this board"
      detail="If someone sent it to you, ask them for an invite link. They can copy one from Share. If you are already on this board, sign in."
    >
      <Button type="button" onClick={openAuthPrompt}>
        Sign in
      </Button>
    </GuestNotice>
  );
}

/**
 * A thread someone shared with this browser, in the app's main pane. The guest reads the
 * owner's timeline and proposes messages; nothing here can act on the owner's machine.
 */
export function GuestThreadRoute({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const share =
    useAtomValue(guestSharesAtom).find(
      (candidate) => guestEnvironmentId(candidate.shareId) === threadRef.environmentId,
    ) ?? null;
  const reopening = [...useAtomValue(reopeningSharesAtom)].some(
    (shareId) => guestEnvironmentId(shareId) === threadRef.environmentId,
  );
  // A bookmark or a pasted link on a new device: the account may open it as its own.
  const [accountAttempt, setAccountAttempt] = useState(0);
  const step = useAccountBoardOpen({
    shareId: guestShareIdOfEnvironment(threadRef.environmentId),
    hasSession: share !== null,
    reopening,
    cloud: share === null && cloudBoardsHost() !== null,
    attempt: accountAttempt,
  });
  const signedOut = useBoardAccount().status === "signed-out" && boardAccountsEnabled();
  const endedNotice =
    useAtomValue(endedShareNoticesAtom).get(
      guestShareIdOfEnvironment(threadRef.environmentId) ?? "",
    ) ?? null;
  // A cloud board opened at its long address (a bookmark, an old link) moves to its own.
  const atOwnAddress = useParams({
    strict: false,
    select: (params) =>
      params.shareId !== undefined && params.environmentId === threadRef.environmentId,
  });
  const atLongAddress = useParams({
    strict: false,
    select: (params) =>
      params.shareId === undefined && params.environmentId === threadRef.environmentId,
  });
  const location =
    share === null || share.threadId !== threadRef.threadId ? null : guestShareLocation(share);
  return (
    <SidebarInset className="flex h-svh min-h-0 flex-col overflow-hidden overscroll-y-none md:h-dvh">
      {atLongAddress && location?.to === CLOUD_BOARD_PATH ? (
        <Navigate {...location} search hash replace />
      ) : null}
      {share === null && step === "opening" ? (
        <TinkjamLoading cover={isLandingOnBoard()} label="Opening the board" />
      ) : share === null && step === "unreachable" ? (
        <GuestNotice
          title="This board could not be opened"
          detail="Could not reach Tinkjam. Check your connection and try again."
        >
          <Button type="button" onClick={() => setAccountAttempt((attempt) => attempt + 1)}>
            Try again
          </Button>
        </GuestNotice>
      ) : share === null && endedNotice !== null ? (
        <GuestNotice title={endedNotice.title} detail={endedNotice.detail}>
          <GoToTinkjam />
        </GuestNotice>
      ) : share === null && signedOut && cloudBoardsHost() !== null ? (
        <SignedOutBoardNotice />
      ) : share === null || share.threadId !== threadRef.threadId ? (
        <GuestNotice
          title={
            atOwnAddress
              ? "This link only works for people already on this board"
              : "This board has ended, or the link is not valid"
          }
          detail={
            atOwnAddress
              ? "Ask whoever sent it for an invite link. They can copy one from Share → Copy invite link."
              : "Ask whoever shared it with you for a new link."
          }
        >
          <GoToTinkjam />
        </GuestNotice>
      ) : (
        // A new session (asked-for edit access) opens the board anew.
        <GuestThreadSession
          key={`${share.shareId}:${share.token}`}
          share={share}
          threadRef={threadRef}
        />
      )}
    </SidebarInset>
  );
}

/**
 * Ends the way in from a link once a board is on screen; from there a wait leaves the sidebar
 * where it is. On commit, because a render React sets aside has put no board on screen.
 */
function BoardLanded() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- notes in guestPage's module state that this page load has drawn a board
  useEffect(endBoardLanding, []);
  return null;
}

function GuestThreadSession({
  share,
  threadRef,
}: {
  readonly share: JoinedGuestShare;
  readonly threadRef: ScopedThreadRef;
}) {
  // Stable for the share: the timeline's file and item sources hang off it.
  const [endpoint] = useState(() => guestShareEndpointOf(share));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- notes in this browser's storage when it last opened the board
  useEffect(() => markGuestShareOpened(share.shareId), [share.shareId]);
  const { view, online, viewing, running, ownerCode } = useAtomValue(guestRoomAtom(share.shareId));
  // Mounting the thread opens the share's stream, which also says who is in the room.
  const thread = useEnvironmentThread(threadRef.environmentId, threadRef.threadId);
  const retrying = useEnvironment(threadRef.environmentId)?.connection.phase === "reconnecting";
  const [struggling, setStruggling] = useState(false);
  const projection = Option.getOrNull(thread.data);
  const pendingRequests = useAtomValue(environmentThreadDetails.pendingRequestsAtom(threadRef));
  const loadEarlier = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load earlier messages",
    reportFailure: false,
  });
  // The room thread's conversation beside the board; closing it hides it without unmounting it.
  const [panelOpen, setPanelOpen] = useState(true);
  // One of this person's own thread boxes, whose conversation shows beside the board instead.
  const [sideBox, setSideBox] = useState<string | null>(null);
  // Where the box's prompt box shows in the panel while it has no conversation yet.
  const [startSlot, setStartSlot] = useState<HTMLDivElement | null>(null);
  // Read here too: Code shows a conversation itself, so none is open beside the board meanwhile.
  const [boardView, pickBoardView] = useBoardViewMode(undefined, undefined);
  const [live] = useState(createRoomLiveStore);
  // Here, not in the composer, so a note from the board can land in it.
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const navigate = useNavigate();
  // The guest's own machine in this room, whose agent runs their thread boxes.
  const { machine, machines, computers, boxOn, choose, startOver, away, forget, setBoxThread } =
    useOwnRoomMachine(share);
  // The thread behind one of this person's boxes, on whichever of their computers has it.
  const boxThread = (boxId: string) => {
    const own = boxOn(boxId).machine;
    const threadId = own?.boxes[boxId];
    return own == null || threadId === undefined
      ? undefined
      : scopeThreadRef(own.environmentId, threadId);
  };
  // Their own computer opens it, for the folder their agent joined this board with.
  const pullRequest = useOpenPullRequest(
    machine == null ? null : scopeThreadRef(machine.environmentId, machine.threadId),
  );
  const joinBoardOnComputer = useJoinBoardOnComputer();
  const meetingsOn = useMeetingsOnComputer();
  // Their agent joined from this page; this page learns which machine it is a moment later.
  const agentJoined = useRef(false);
  // The person's agent joins from one of their computers, without leaving this page.
  const bringAgentFrom = async (
    environmentId: EnvironmentId,
    project: EnvironmentProject | null,
  ): Promise<string | null> => {
    const handoff = await postGuestAction(
      endpoint,
      GUEST_HANDOFF_ROUTE,
      decodeHandoff,
      "Could not reach this board. Try again.",
    );
    if (typeof handoff === "string") return handoff;
    const failed = await joinBoardOnComputer({
      environmentId,
      project,
      source: { host: share.host, token: handoff.token },
    });
    if (failed === null) {
      agentJoined.current = true;
      // The computer just brought is the one they mean to use here.
      choose(environmentId);
      announceRoomMachineJoined(share.shareId);
    }
    return failed;
  };
  const leaveBoard = useAtomCommand(serverEnvironment.leaveSharedRoom, { reportFailure: false });
  // The way back out of Bring my agent: their computer leaves the board, their boxes stay.
  const takeAgentAway = async (own: OwnRoomMachine, quietly = false): Promise<boolean> => {
    const result = await leaveBoard({
      environmentId: own.environmentId,
      input: { threadId: own.threadId },
    });
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return false;
      toastManager.add({
        type: "error",
        title: "Could not take your agent off this board",
        description: ownAgentFailureMessage(squashAtomCommandFailure(result), "Try again."),
      });
      return false;
    }
    agentJoined.current = false;
    forget(own.environmentId);
    if (quietly) return true;
    toastManager.add({
      type: "info",
      title: "Your agent is off this board",
      description: "Press Bring my agent to bring it back.",
    });
    return true;
  };
  // The folder is chosen as the agent comes, so it comes again with the new one. The box it was
  // changed from goes: its chat stays on their computer, and the agent comes with a new box.
  const changeAgentFolder = async (own: OwnRoomMachine, boxId?: string) => {
    if (!(await takeAgentAway(own, true))) return;
    if (boxId !== undefined) void postBoardChange(endpoint, { type: "note.remove", noteId: boxId });
    setBringingAgent(true);
  };
  const ownProviders = useEnvironmentProviders();
  const promptOwnBox = useAtomCommand(serverEnvironment.promptSharedRoomBox, {
    reportFailure: false,
  });
  const promptOwnCallRequest = useAtomCommand(serverEnvironment.promptSharedRoomCallRequest, {
    reportFailure: false,
  });
  const linkOwnBox = useAtomCommand(serverEnvironment.linkSharedRoomBox, {
    reportFailure: false,
  });
  const readOwnBoxPatch = useAtomCommand(serverEnvironment.readSharedRoomBoxPatch, {
    reportFailure: false,
  });
  const interruptOwnBox = useAtomCommand(threadEnvironment.interruptTurn, "stop your agent");
  const startVoice = useAtomCommand(serverEnvironment.startBoardVoice, { reportFailure: false });
  const sayToVoice = useAtomCommand(serverEnvironment.sayToBoardVoice, { reportFailure: false });
  const stopVoice = useAtomCommand(serverEnvironment.stopBoardVoice, { reportFailure: false });
  const endVoice = useAtomCommand(serverEnvironment.endBoardVoice, { reportFailure: false });
  // The thread a request from the call just started on, before this page renders it as the box's.
  const callRequestThreads = useRef(new Map<string, ScopedThreadRef>());
  // Only a box this guest's own machine runs can be stopped from here.
  const stopBox = (boxId: string) => {
    const ref = boxThread(boxId) ?? callRequestThreads.current.get(boxId);
    if (ref === undefined) return undefined;
    return () =>
      interruptOwnBox({
        environmentId: ref.environmentId,
        input: { threadId: ref.threadId },
      });
  };
  const { deleteThread } = useThreadActions();
  // A box's chat is on this person's own machine: theirs to delete with the box.
  const boxChatDeleter = (boxId: string) => {
    const ref = boxThread(boxId);
    return ref === undefined ? undefined : () => void deleteThread(ref);
  };
  // Where the box goes once the guest picks which of their threads it is.
  const [addingAt, setAddingAt] = useState<BoardPoint | null>(null);
  // Says how to bring their agent to a cloud board, which has none of its own.
  const [bringingAgent, setBringingAgent] = useState(false);
  // Set by the board: puts this person's agent box on it, ready for their first prompt.
  const ownBox = useRef<(() => string | null) | null>(null);
  // The board keeps each of this guest's boxes' pick; this one until the board shows it.
  const [boxPicks, setBoxPicks] = useState<Readonly<Record<string, BoardLocalModelPick>>>({});
  // The guest's own machine's threads, whose records say how their boxes' runs ended.
  const ownShells = useQuietThreadShells();
  // This person's own writing, read by their own agent on their own computer. Someone who only
  // looks, or has no computer of theirs on this board, has no agent to read it. Only on a cloud
  // board: a board kept on someone else's computer could mark that person's words as this one's.
  const ownAgentThread = ownShells.find(
    (candidate) =>
      candidate.environmentId === machine?.environmentId && candidate.id === machine?.threadId,
  );
  const ownSuggestions = useOwnSuggestions({
    shareId: share.shareId,
    viewer: view?.viewOnly === true || !isCloudShare(share) ? undefined : view?.guestId,
    board: view?.board,
    agent:
      machine == null
        ? null
        : {
            environmentId: machine.environmentId,
            threadId: machine.threadId,
            driver: ownProviders
              .get(machine.environmentId)
              ?.find(
                (provider) => provider.instanceId === ownAgentThread?.modelSelection.instanceId,
              )?.driver,
            instanceId: ownAgentThread?.modelSelection.instanceId,
          },
  });
  const [awaitingRowIds, setAwaitingRowIds] = useState(readAwaitingRowIds);
  const awaiting = nextAwaitingRowIds(awaitingRowIds, view, projection?.visibleTurnItems ?? []);
  if (awaiting !== awaitingRowIds) setAwaitingRowIds(awaiting);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- persists the awaiting row ids to sessionStorage so a reload keeps them
  useEffect(() => writeAwaitingRowIds(awaitingRowIds), [awaitingRowIds]);

  // This guest's unnamed boxes whose thread on their machine has a title now, as the board names them.
  const boxTitles = (view?.board?.notes ?? []).flatMap((note) => {
    const ref = boxThread(note.id);
    if (ref === undefined || note.text.trim() !== "") return [];
    if (note.kind !== "thread" || note.guestId === undefined || note.guestId !== view?.guestId) {
      return [];
    }
    const title = ownShells
      .find((shell) => shell.environmentId === ref.environmentId && shell.id === ref.threadId)
      ?.title.trim();
    return title === undefined || title === "" ? [] : [{ note, text: boardThreadBoxTitle(title) }];
  });
  const titledBoxes = useRef(new Set<string>());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board host the title the box's thread got on this guest's machine, once per box
  useEffect(() => {
    if (view?.viewOnly === true) return;
    for (const { note, text } of boxTitles) {
      if (titledBoxes.current.has(note.id)) continue;
      titledBoxes.current.add(note.id);
      void postBoardChange(endpoint, {
        type: "note.put",
        noteId: note.id,
        text,
        x: note.x,
        y: note.y,
        kind: "thread",
      });
    }
  });
  const livePresent = useCloudLivePresent(endpoint, view);
  const liveEdit = useCloudLiveEdit(endpoint, view);
  const workshop = cloudWorkshopOf(endpoint, view);
  const seat = view?.guestId;
  useAccountPictureOn(
    seat !== undefined && (isCloudShare(share) || view?.cloud === true) ? share.shareId : null,
    view?.guests.find((guest) => guest.id === seat)?.imageUrl,
  );
  // Once the board has had to retry, the wait keeps saying so until it opens.
  if (retrying && !struggling) setStruggling(true);
  if (view === null || projection === null) {
    // The plain wait is the mark alone; only trouble gets words.
    if (!struggling && Option.isNone(thread.error)) {
      return <TinkjamLoading cover={isLandingOnBoard()} label="Opening the board" />;
    }
    return (
      <GuestNotice
        title={
          struggling
            ? "Retrying..."
            : Option.isSome(thread.error)
              ? "Could not load this board"
              : "Connecting..."
        }
        {...(struggling
          ? {
              detail: isCloudShare(share)
                ? "Tinkjam has not answered yet. Trying again."
                : "The owner's computer has not answered yet. Trying again.",
            }
          : Option.isSome(thread.error)
            ? { detail: thread.error.value }
            : {})}
      >
        {struggling ? (
          <Button type="button" onClick={() => window.location.reload()}>
            Try again
          </Button>
        ) : null}
      </GuestNotice>
    );
  }
  const historyControls: MessagesTimelineHistoryControls | undefined = shouldShowLoadEarlierControl(
    thread.history,
  )
    ? {
        hasMoreHistory: thread.history.hasMoreHistory,
        loading: thread.history.loading,
        error: thread.history.error,
        onLoadEarlier: () =>
          void loadEarlier({
            environmentId: threadRef.environmentId,
            input: { threadId: threadRef.threadId },
          }),
      }
    : undefined;
  const guestId = view.guestId;
  const reportOpenFailure = (error: string | null) => {
    if (error !== null) {
      toastManager.add({
        type: "error",
        title: "Could not open Tinkjam on your computer",
        description: error,
      });
    }
  };
  // This guest's own box's changes are on their machine; anyone else's the owner's server reads.
  const readCodePatch: ReadRoomCodePatch = async ({ note, changes, path, scope }) => {
    if (changes.guestId === undefined) return readRoomCodePatch(endpoint, note.id, path, scope);
    const own = boxOn(changes.boxId).machine;
    if (own === null) {
      return { error: "Open this on your computer, where your agent box's changes are." };
    }
    const result = await readOwnBoxPatch({
      environmentId: own.environmentId,
      input: {
        host: share.host,
        shareId: GuestShareId.make(share.shareId),
        boxId: changes.boxId,
        turnCount: changes.turnCount,
        path,
        scope,
      },
    });
    return result._tag === "Success" ? roomCodePatchRead(result.value) : ROOM_CODE_PATCH_UNREADABLE;
  };
  // The task becomes this guest's, and a draft in their own Tinkjam; neither sends anything.
  const takeTask = (task: RoomBoardNote) => {
    const opened = openOnMyMachine(endpoint, share.host, {
      task: { shareId: share.shareId, taskId: task.id, text: task.text },
    });
    if (guestId !== undefined && task.assignee?.guestId !== guestId) {
      void postBoardChange(endpoint, {
        type: "note.put",
        noteId: task.id,
        text: task.text,
        x: task.x,
        y: task.y,
        assignee: { guestId },
      });
    }
    void opened.then(reportOpenFailure);
  };
  const ownBoxNote = (boxId: string) =>
    guestId === undefined
      ? undefined
      : view.board?.notes.find(
          (note) => note.id === boxId && note.kind === "thread" && note.guestId === guestId,
        );
  // A box this guest adds starts on the model they last picked for one of theirs here.
  const newBoxSelection = guestId === undefined ? undefined : boardNewBoxModel(view.board, guestId);
  // The agent kind a new box runs on, which says whether requests from a call can run here.
  const callRequestAgent =
    machine == null
      ? undefined
      : ownProviders
          .get(machine.environmentId)
          ?.find(
            (provider) =>
              provider.instanceId ===
              (newBoxSelection ?? ownAgentThread?.modelSelection)?.instanceId,
          );
  /**
   * The model one of this guest's boxes runs on, on their machine: none leaves the box's own
   * thread on its model, or a box without one on the joined thread's.
   */
  const ownBoxSelection = (own: OwnRoomMachine, boxId: string): ModelSelection | undefined => {
    const chosen = ownBoxNote(boxId)?.boxModel;
    const boxThreadId = own.boxes[boxId];
    if (boxThreadId === undefined) {
      return boardLocalModelPick(boxPicks[boxId], chosen) ?? chosen?.selection ?? newBoxSelection;
    }
    const ref = scopeThreadRef(own.environmentId, boxThreadId);
    const run = ownShells.find(
      (candidate) => candidate.environmentId === ref.environmentId && candidate.id === ref.threadId,
    )?.latestRun;
    return boardBoxModelPick({
      picked: composerDraftPick(useComposerDraftStore.getState().getComposerDraft(ref)),
      chosen,
      lastRunAt: run === undefined ? undefined : (run?.requestedAt ?? null),
    });
  };
  // This guest's pick for one of their boxes: theirs on the board, and here until it shows there.
  const pickOwnBoxModel = (boxId: string, selection: ModelSelection, name: string) => {
    const box = ownBoxNote(boxId);
    setBoxPicks((current) => ({
      ...current,
      [boxId]: { selection, name, over: box?.boxModel?.at },
    }));
    if (box !== undefined) {
      void postBoardChange(endpoint, {
        type: "box.model",
        noteId: boxId,
        modelSelection: selection,
        name,
      });
    }
  };
  // How a run of one of this guest's boxes ended, from their own machine's record.
  const ownBoxRunEnd = (boxId: string) => {
    const own = boxOn(boxId).machine;
    const threadId = own?.boxes[boxId];
    if (own === null || ownBoxNote(boxId) === undefined) return undefined;
    if (threadId === undefined) return null;
    const found = ownShells.find(
      (candidate) => candidate.environmentId === own.environmentId && candidate.id === threadId,
    );
    return found === undefined
      ? undefined
      : (boardAgentEndOf(found.latestRun, found.source.latestRunStopRequested === true) ?? null);
  };
  /**
   * Runs a prompt to this guest's own thread box on their own agent, on their machine in this
   * room, with the model picked for the box. Resolves to whether it ran.
   */
  const promptBoxHere = async (own: OwnRoomMachine, boxId: string, prompt: BoardPrompt) => {
    // A meeting goes only to the agent on the computer whose Scribe has it.
    const meetings = prompt.meetings ?? [];
    const missing = meetings.length === 0 ? null : await meetingsOn(own.environmentId, meetings);
    if (missing !== null) {
      toastManager.add({
        type: "error",
        title: "Could not send the meeting",
        description: missing,
      });
      return false;
    }
    const selection = ownBoxSelection(own, prompt.modelOf ?? boxId);
    const turn =
      selection === undefined
        ? { modelSelection: undefined, text: prompt.text.trim() }
        : boardTurnSelection({
            selection,
            providers: ownProviders.get(own.environmentId) ?? [],
            text: prompt.text.trim(),
          });
    const result = await promptOwnBox({
      environmentId: own.environmentId,
      input: {
        host: share.host,
        shareId: GuestShareId.make(share.shareId),
        boxId,
        title: view.board?.notes.find((note) => note.id === boxId)?.text ?? "",
        text: turn.text,
        cards: boardContextCards(view.board, view.guests, prompt.cards, view.ownerName, guestId),
        ...(prompt.artifactId === null ? {} : { artifactId: prompt.artifactId }),
        ...(prompt.commentId === undefined ? {} : { commentId: prompt.commentId }),
        ...(prompt.focus === undefined ? {} : { focus: prompt.focus }),
        ...(meetings.length === 0
          ? {}
          : { meetings: meetings.map((meeting) => meeting.meetingId) }),
        ...(turn.modelSelection === undefined ? {} : { modelSelection: turn.modelSelection }),
      },
    });
    if (result._tag === "Success" && result.value.threadId !== null) {
      setBoxThread(own.environmentId, boxId, result.value.threadId);
      // A box made by asking took its pick before it was on the board; the board keeps it now.
      const local = boxPicks[boxId];
      if (local !== undefined && local.over === undefined) {
        void postBoardChange(endpoint, {
          type: "box.model",
          noteId: boxId,
          modelSelection: local.selection,
          name: local.name,
        });
      }
      return true;
    }
    if (result._tag === "Failure" && isAtomCommandInterrupted(result)) return false;
    // The computer answered that it is not on this board: the way to bring it comes back.
    if (result._tag === "Success") forget(own.environmentId);
    toastManager.add({
      type: "error",
      title: "Could not run it on your agent",
      description:
        result._tag === "Failure"
          ? ownAgentFailureMessage(
              squashAtomCommandFailure(result),
              "Your computer did not answer. Check that Tinkjam Sync is running on it, then try again.",
            )
          : isCloudShare(share) || view.cloud === true
            ? "Your agent is no longer on this board. Press Bring my agent to bring it back."
            : "Your computer is no longer on this board. Choose Continue on my computer again.",
    });
    return false;
  };
  /**
   * Runs a request made in a call on this person's own box for such requests, on the machine
   * their agent is on here, with the board's tools alone. Resolves to whether it ran.
   */
  const promptCallRequest = async (
    boxId: string,
    meetingId: string,
    request: ScribeCallRequest,
  ) => {
    const own = machine;
    if (own == null) return false;
    const selection = ownBoxSelection(own, boxId);
    const result = await promptOwnCallRequest({
      environmentId: own.environmentId,
      input: {
        host: share.host,
        shareId: GuestShareId.make(share.shareId),
        boxId,
        title: CALL_REQUESTS_BOX_TITLE,
        meetingId,
        request,
        ...(selection === undefined ? {} : { modelSelection: selection }),
      },
    });
    if (result._tag === "Success" && result.value.threadId !== null) {
      setBoxThread(own.environmentId, boxId, result.value.threadId);
      callRequestThreads.current.set(
        boxId,
        scopeThreadRef(own.environmentId, result.value.threadId),
      );
      return true;
    }
    if (result._tag === "Failure" && isAtomCommandInterrupted(result)) return false;
    toastManager.add({
      type: "error",
      title: "Could not do a request from the call",
      description:
        result._tag === "Failure"
          ? ownAgentFailureMessage(
              squashAtomCommandFailure(result),
              "Your computer did not answer. Check that Tinkjam Sync is running on it.",
            )
          : "Your agent is no longer on this board.",
    });
    return false;
  };
  /**
   * Puts one of the guest's threads on their machine in this room on the board as their own box:
   * the box goes on the room's board first, and comes off again when their machine cannot take it.
   */
  const addOwnThread = async (
    own: OwnRoomMachine,
    thread: EnvironmentThreadShell,
    at: BoardPoint,
  ) => {
    const boxId = randomUUID();
    const added = await postBoardChange(endpoint, {
      type: "note.put",
      noteId: boxId,
      text: boardThreadBoxTitle(thread.title),
      ...at,
      kind: "thread",
    });
    const result = added
      ? await linkOwnBox({
          environmentId: own.environmentId,
          input: {
            host: share.host,
            shareId: GuestShareId.make(share.shareId),
            boxId,
            threadId: thread.id,
          },
        })
      : null;
    if (result?._tag === "Success") {
      setBoxThread(own.environmentId, boxId, thread.id);
      return true;
    }
    if (added) void postBoardChange(endpoint, { type: "note.remove", noteId: boxId });
    if (result !== null && isAtomCommandInterrupted(result)) return false;
    toastManager.add({
      type: "error",
      title: "Could not add your agent box",
      description:
        result === null
          ? "The board may be full. Make room, then try again."
          : ownAgentFailureMessage(
              squashAtomCommandFailure(result),
              "Your computer could not add it. Try again.",
            ),
    });
    return false;
  };
  // On nobody's machine: no thread, owner or code of its own. Agents come from people's own
  // machines, where the host lets them.
  const cloud = isCloudShare(share) || view.cloud === true;
  const roomCloud = cloud ? { agents: view.machines === true } : undefined;
  const agents = roomCloud?.agents !== false;
  // Talking to the board: heard and acted on by this person's own computer alone, as their own box.
  const voiceMachine = agents ? machine : null;
  const boardVoice: BoardVoiceAccess = {
    computerId:
      machine?.environmentId ??
      computers.find((computer) => computer.connected)?.environmentId ??
      null,
    link:
      voiceMachine == null
        ? null
        : {
            start: async (boxId) => {
              const selection = ownBoxSelection(voiceMachine, boxId);
              const result = await startVoice({
                environmentId: voiceMachine.environmentId,
                input: {
                  host: share.host,
                  shareId: GuestShareId.make(share.shareId),
                  boxId,
                  ...(selection === undefined ? {} : { modelSelection: selection }),
                },
              });
              if (result._tag === "Success") return result.value;
              // Only a Sync that does not know the method is old: anything else may pass.
              return syncLacksMethod(result.cause) ? "unsupported" : null;
            },
            say: async (input, onEvent) => {
              const result = await sayToVoice({
                environmentId: voiceMachine.environmentId,
                input,
                onEvent,
              });
              return result._tag === "Success";
            },
            stop: async (sessionId) => {
              await stopVoice({ environmentId: voiceMachine.environmentId, input: { sessionId } });
            },
            end: async (sessionId) => {
              await endVoice({ environmentId: voiceMachine.environmentId, input: { sessionId } });
            },
          },
  };
  // A prompt from this guest's own thread box. Their own agent runs it when a machine of theirs
  // joined this room. Otherwise it is a request that waits for the owner like any message, with
  // the cards written into it, so the owner reads exactly what would reach their agent.
  const promptBox = async (boxId: string, prompt: BoardPrompt) => {
    const on = boxOn(boxId);
    // Its chat is on a computer that is not connected: never quietly run it on another one.
    if (on.machine === null && on.stranded !== null && machines.length > 0) {
      toastManager.add({
        type: "error",
        title: `${on.stranded} is not connected`,
        description:
          "This agent's chat is on that computer. Start Tinkjam Sync there, or add a new agent on another computer.",
      });
      return false;
    }
    if (on.machine !== null) {
      if (prompt.text.trim() === "" || prompt.text.length > GUEST_MESSAGE_MAX_LENGTH) {
        toastManager.add({
          type: "error",
          title: "Could not send the prompt",
          description:
            prompt.text.trim() === "" ? "Write a prompt first." : "This prompt is too long.",
        });
        return false;
      }
      return promptBoxHere(on.machine, boxId, prompt);
    }
    // A meeting is the person's own: it never goes into a request someone else's agent runs.
    if ((prompt.meetings?.length ?? 0) > 0) {
      toastManager.add({
        type: "error",
        title: "Could not send the meeting",
        description:
          "A meeting from Scribe goes only to your own agent. Bring your agent to this board, or remove the meeting.",
      });
      return false;
    }
    // A cloud board has no owner to send a request to: only their own agent can run it.
    if (cloud) {
      if (agentJoined.current && !away) {
        toastManager.add({
          type: "info",
          title: "Your agent is still joining",
          description: "Send it again in a moment.",
        });
      } else {
        setBringingAgent(true);
      }
      return false;
    }
    const text = guestBoardPromptText(
      prompt.text,
      boardContextCards(view.board, view.guests, prompt.cards, view.ownerName),
    );
    const failure =
      text === ""
        ? "Write a prompt first."
        : text.length > GUEST_MESSAGE_MAX_LENGTH
          ? "This prompt and its cards are too long. Remove a card or shorten the prompt."
          : await postGuestMessage(endpoint, text, [], {
              boxId,
              cardRefs: prompt.cards.map((card) => card.ref),
              ...(prompt.artifactId === null ? {} : { artifactId: prompt.artifactId }),
            });
    if (failure !== null) {
      toastManager.add({
        type: "error",
        title: "Could not send the prompt",
        description: failure,
      });
    }
    return failure === null;
  };
  // The same draft a task makes. The room answers only a task card, so a note answers nothing.
  const giveNote = (note: RoomBoardNote) =>
    void openOnMyMachine(endpoint, share.host, {
      task: { shareId: share.shareId, taskId: note.id, text: boardNoteMessage(note) },
    }).then(reportOpenFailure);
  const conversation = (
    <Suspense
      fallback={
        <p role="status" className="chat-content-lane px-4 py-4 text-sm text-muted-foreground">
          Opening the conversation…
        </p>
      }
    >
      <GuestThread
        endpoint={endpoint}
        host={share.host}
        view={view}
        projection={projection}
        online={online}
        awaitingRowIds={awaitingRowIds}
        historyControls={historyControls}
        onClose={guestId === undefined ? undefined : () => setPanelOpen(false)}
        onBoardChange={
          guestId === undefined ? undefined : (change) => postBoardChange(endpoint, change)
        }
        draft={draft}
        onDraftChange={setDraft}
        composerRef={composerRef}
      />
    </Suspense>
  );
  // Can only look at a cloud board: no tools, no agent, no pointer, and the host refuses changes.
  const viewOnly = cloud && view.viewOnly === true;
  const openBringAgent =
    roomCloud?.agents === true && !viewOnly ? () => setBringingAgent(true) : undefined;
  // The one guest of a link made before several could join cannot sign a note, so has no board.
  // Someone looking on from a view link is nobody on the board, so it names nobody as them.
  const boardViewer = guestId ?? (viewOnly ? LINK_VIEWER : undefined);
  if (boardViewer === undefined) return conversation;
  const sharing =
    guestId === undefined ? undefined : (
      <CloudBoardSharing
        share={share}
        title={view.title}
        guests={view.guests}
        viewer={guestId}
        maker={view.maker}
        online={online}
        links={boardLinksOf(view, share.credential)}
        manage={view.manage === true}
        viewers={view.viewers ?? NO_VIEWERS}
        viewing={viewing ?? 0}
        copies={view.copies === true}
        sharing={view.sharing}
        board={view.board}
      />
    );
  const viewOnlyBar =
    cloud && viewOnly ? (
      <ViewOnlyBar
        viewing={viewing ?? 0}
        shareId={share.shareId}
        viewCredential={share.viewOnly === true ? share.token : undefined}
        granted={view.granted}
        copy={
          view.copies === true
            ? async () => {
                const made = await copyCloudBoard(share, view.title);
                if (typeof made === "string") {
                  toastManager.add({
                    type: "error",
                    title: "Could not make a copy",
                    description: made,
                  });
                  return;
                }
                void navigate(guestShareLocation(made));
              }
            : undefined
        }
      />
    ) : null;
  // Offered only while their card shows the branch that folder is on: a box they added from
  // another folder, or another computer of theirs, may have run last.
  const ownCode =
    guestId === undefined
      ? undefined
      : boardAgentCode({
          turns: (view.turns ?? []).filter((turn) => turn.guestId === guestId),
          running: running.find((agent) => agent.guestId === guestId),
        });
  const openPullRequest =
    ownCode !== undefined && ownCode.branch === pullRequest.gitStatus?.refName
      ? pullRequest.open
      : undefined;
  const sideRef = sideBox === null ? undefined : boxThread(sideBox);
  const sideTitle =
    view.board?.notes.find((note) => note.id === sideBox)?.text.trim() || "Agent box";
  const closeSide = () => {
    setSideBox(null);
    setPanelOpen(false);
  };
  // Their computers answer a moment after the board opens: until then the panel waits.
  const stranded = sideBox === null ? null : boxOn(sideBox).stranded;
  const sidePanel =
    sideBox === null ||
    boardView === "code" ||
    (sideRef === undefined && machine === undefined) ? null : sideRef === undefined ? (
      <BoardChatPanelNote
        title={sideTitle}
        onClose={closeSide}
        startIn={stranded === null ? setStartSlot : undefined}
      >
        {stranded === null
          ? "No messages yet."
          : `This conversation is on ${stranded}, which is not connected. Open Tinkjam Sync there to see it.`}
      </BoardChatPanelNote>
    ) : (
      <BoardChatPanel
        environmentId={sideRef.environmentId}
        threadId={sideRef.threadId}
        title={sideTitle}
        onClose={closeSide}
        onPopOut={() => void navigate({ to: "/$environmentId/$threadId", params: sideRef })}
      />
    );
  const showRoomConversation = () => {
    setSideBox(null);
    setPanelOpen(true);
  };
  return (
    <RoomLiveContext value={live}>
      <BoardLanded />
      <BoardSyncNote live={thread.status === "live"} shareId={share.shareId} />
      <GuestBoardLive shareId={share.shareId} running={running} live={live} />
      <BoardSplit
        open={sidePanel !== null || (!cloud && panelOpen && boardView !== "code")}
        panel={
          sidePanel ??
          (cloud ? null : <div className="flex h-full min-h-0 flex-col">{conversation}</div>)
        }
        board={
          <BoardPageHistoryContext
            value={cloud && guestId !== undefined ? cloudPageHistory(share, !viewOnly) : undefined}
          >
            <BoardMentionsProvider
              shareId={share.shareId}
              guests={view.guests}
              viewer={guestId ?? null}
            >
              <RoomBoard
                title={view.title}
                room={view}
                shareId={share.shareId}
                viewKey={`guest:${share.shareId}`}
                view={boardView}
                onViewChange={pickBoardView}
                online={online}
                messages={boardMessages(
                  projection.visibleTurnItems.map((row) => row.item),
                  BOARD_THREAD_MESSAGES,
                  "Owner",
                )}
                agentWorking={deriveThreadAgentWorking(projection)}
                ownerCode={ownerCode}
                onOpenPullRequest={openPullRequest}
                openingPullRequest={pullRequest.opening}
                onTakeTask={agents ? takeTask : undefined}
                onGiveNote={agents ? giveNote : undefined}
                cloud={roomCloud}
                shapes={view.boardShapes === true}
                ownAgentAway={away}
                takeAgentAway={
                  roomCloud?.agents === true && machine != null
                    ? async () => void (await takeAgentAway(machine))
                    : undefined
                }
                changeAgentFolder={
                  roomCloud?.agents === true && machine != null
                    ? () => changeAgentFolder(machine)
                    : undefined
                }
                bringAgent={machine == null ? openBringAgent : undefined}
                ownBoxHandle={ownBox}
                ownerAssignable={!cloud}
                onToggleChat={
                  cloud
                    ? undefined
                    : () => {
                        setPanelOpen((open) => sideBox === null && !open);
                        setSideBox(null);
                      }
                }
                {...(cloud
                  ? {
                      backLabel: null,
                      titleEditor: viewOnly ? undefined : (
                        <BoardTitle
                          threadRef={threadRef}
                          title={view.title}
                          rename={(title) => renameCloudBoard(share, title)}
                        />
                      ),
                      sharing: (
                        <>
                          <span className="contents @max-[62rem]/board:hidden" data-board-wide-only>
                            <InboxBell nudge={view.inboxAt} />
                          </span>
                          {sharing}
                        </>
                      ),
                      sharingBanner: viewOnlyBar,
                      sharingFolds: true,
                    }
                  : {})}
                viewOnly={viewOnly}
                uploadSlidePicture={
                  cloud && !viewOnly ? (image) => uploadCloudBoardPicture(share, image) : undefined
                }
                copySlidePictures={
                  cloud && !viewOnly ? (pages) => copyCloudBoardPictures(share, pages) : undefined
                }
                presentLinks={
                  cloud
                    ? {
                        viewLink: boardViewLinkOf(share, view),
                        manage: view.manage === true,
                      }
                    : undefined
                }
                slideHistory={
                  cloud && !viewOnly ? (deck) => cloudDeckHistory(share, deck) : undefined
                }
                deletedCards={cloud && !viewOnly ? cloudDeletedCards(share) : undefined}
                marksStart={cloud ? guestId !== undefined && view.maker === guestId : false}
                viewer={boardViewer}
                ownerName={view.ownerName}
                cursorLayer={
                  <GuestBoardCursors
                    shareId={share.shareId}
                    guests={view.guests}
                    ownerName={view.ownerName}
                  />
                }
                onOpenThread={showRoomConversation}
                onOpenReply={(messageId) => {
                  revealRoomReply(messageId);
                  showRoomConversation();
                }}
                onChange={
                  viewOnly
                    ? undefined
                    : (change, retry, restored) => {
                        ownSuggestions.ownChange(change);
                        return postBoardChange(endpoint, change, retry, restored);
                      }
                }
                suggestions={ownSuggestions.suggestions}
                onChangeAsPageCloses={
                  viewOnly
                    ? undefined
                    : (changes) => sendBoardChangesAsPageCloses(endpoint, changes, cloud)
                }
                onCursor={viewOnly ? undefined : (presence) => postBoardCursor(endpoint, presence)}
                livePresent={cloud ? livePresent : undefined}
                liveEdit={cloud && !viewOnly ? liveEdit : undefined}
                workshop={cloud ? workshop : undefined}
                onPromptBox={agents ? promptBox : undefined}
                onCallRequest={agents && machine != null ? promptCallRequest : undefined}
                meetings={
                  viewOnly
                    ? undefined
                    : {
                        // The computer their agent is on here, else any of theirs that is connected.
                        computerId:
                          machine?.environmentId ??
                          computers.find((computer) => computer.connected)?.environmentId ??
                          null,
                        canAsk: agents && machine != null,
                        agentThreadId: machine?.threadId,
                        boardMeeting: cloud || view.boardMeeting === true,
                        callRequests: callRequestsOfferedBy(callRequestAgent),
                      }
                }
                stopBox={agents ? stopBox : undefined}
                voice={viewOnly ? undefined : boardVoice}
                boxChatDeleter={boxChatDeleter}
                askInComments={agents && machine != null}
                readCodePatch={readCodePatch}
                onRefreshPullRequest={
                  cloud ? undefined : (noteId) => refreshRoomPullRequest(endpoint, noteId)
                }
                onAddThread={!agents || machine == null ? undefined : setAddingAt}
                renderBoxModel={(boxId) => {
                  if (viewOnly) return null;
                  const on = boxOn(boxId);
                  // Names the computer for someone with several; nothing for someone with one.
                  const computer = (
                    <OwnBoxComputerPicker
                      computers={computers}
                      on={on}
                      onChoose={choose}
                      onBring={openBringAgent}
                      onStartOver={machines.length > 0 ? () => startOver(boxId) : undefined}
                    />
                  );
                  if (on.machine === null) {
                    return on.stranded !== null && machines.length > 0 ? (
                      computer
                    ) : (
                      <span className="truncate text-2xs text-muted-foreground">
                        {machine === null
                          ? !cloud
                            ? "Goes to the owner"
                            : away
                              ? "Your computer is not connected"
                              : "Your agent is not here"
                          : ""}
                      </span>
                    );
                  }
                  const own = on.machine;
                  const agentThread = (threadId: ThreadId) =>
                    scopeThreadRef(own.environmentId, threadId);
                  return (
                    <div className="flex min-w-0 items-center gap-0.5">
                      {computer}
                      <OwnBoxModelPicker
                        machine={own}
                        boxId={boxId}
                        pick={ownBoxSelection(own, boxId)}
                        chosen={ownBoxNote(boxId)?.boxModel}
                        onPick={(selection, name) => pickOwnBoxModel(boxId, selection, name)}
                      />
                      <BoardAgentAccess
                        shown={agentThread(own.boxes[boxId] ?? own.threadId)}
                        threads={[own.threadId, ...Object.values(own.boxes)].map(agentThread)}
                      />
                      {roomCloud?.agents === true ? (
                        <BoardAgentFolder
                          shown={agentThread(own.boxes[boxId] ?? own.threadId)}
                          onChange={() => changeAgentFolder(own, boxId)}
                        />
                      ) : null}
                    </div>
                  );
                }}
                boxRunEnd={ownBoxRunEnd}
                roomModel={view.model.name}
                guestBoxPlaceholder={
                  machine === undefined
                    ? "Ask an agent"
                    : machine === null && !cloud
                      ? "Ask the owner's agent"
                      : "Ask your agent"
                }
                conversationBoxIds={machines.flatMap((own) => Object.keys(own.boxes))}
                onOpenConversation={setSideBox}
                ownerWritingArtifactId={ownerWritingArtifactId(
                  projection.visibleTurnItems.map((row) => row.item),
                  deriveThreadStructureRuntime(projection)?.activeRunId,
                  view.shareId,
                )}
                needsApproval={(pendingRequests?.approvals.length ?? 0) > 0}
                conversationStart={
                  sidePanel === null ||
                  sideBox === null ||
                  sideRef !== undefined ||
                  startSlot === null
                    ? null
                    : { boxId: sideBox, slot: startSlot }
                }
                conversationOpen={
                  sideBox === null || sideRef === undefined
                    ? null
                    : {
                        boxId: sideBox,
                        draft: () =>
                          useComposerDraftStore.getState().getComposerDraft(sideRef)?.prompt ?? "",
                        clearDraft: () => useComposerDraftStore.getState().setPrompt(sideRef, ""),
                      }
                }
                renderConversation={(boxId) => {
                  const ref = boxThread(boxId);
                  return ref === undefined ? null : (
                    <BoardConversation
                      key={threadKey(ref)}
                      environmentId={ref.environmentId}
                      threadId={ref.threadId}
                      onPopOut={() =>
                        void navigate({ to: "/$environmentId/$threadId", params: ref })
                      }
                    />
                  );
                }}
                boxThreadKey={(boxId) => {
                  const ref = boxThread(boxId);
                  return ref === undefined ? undefined : threadKey(ref);
                }}
                renderBoxApproval={(boxId) => {
                  const ref = boxThread(boxId);
                  return ref === undefined ? null : (
                    <BoxApproval threadRef={ref} onAnswer={() => setSideBox(boxId)} />
                  );
                }}
                onUseNote={
                  cloud
                    ? undefined
                    : (text) => {
                        // Only a draft in the message box: the guest sends it, and the owner still approves it.
                        flushSync(() => {
                          setDraft((current) =>
                            appendNoteToDraft(current, text).slice(0, GUEST_MESSAGE_MAX_LENGTH),
                          );
                          setPanelOpen(true);
                        });
                        composerRef.current?.focus();
                      }
                }
              />
            </BoardMentionsProvider>
          </BoardPageHistoryContext>
        }
      />
      <BringAgentDialog
        open={bringingAgent}
        onOpenChange={setBringingAgent}
        onBring={bringAgentFrom}
        onBrought={() => {
          markBoardGuideStep("agent");
          if (ownBox.current?.() == null) return;
          toastManager.add({
            type: "info",
            title: "This is your agent. Only you can send it work.",
          });
        }}
      />
      {machine == null || addingAt === null ? null : (
        <BoardThreadPicker
          environmentId={machine.environmentId}
          excluded={new Set([machine.threadId, ...Object.values(machine.boxes)])}
          onPick={(picked) => addOwnThread(machine, picked, addingAt)}
          onClose={() => setAddingAt(null)}
        />
      )}
    </RoomLiveContext>
  );
}

/** The thread boxes' runs, read here and kept in the board's live store. */
function GuestBoardLive({
  shareId,
  running,
  live,
}: {
  readonly shareId: string;
  readonly running: ReadonlyArray<RoomAgentActivity>;
  readonly live: RoomLiveStore;
}) {
  const boxes = useAtomValue(guestRoomBoxesAtom(shareId));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the room's live runs to the board's store, which lives outside React
  useEffect(() => {
    live.setRunning(running);
    live.setBoxes(boxes);
  }, [live, running, boxes]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the store's clock once the board closes
  useEffect(
    () => () => {
      live.setRunning([]);
      live.setBoxes(undefined);
    },
    [live],
  );
  return null;
}

/**
 * Presenting to the others on a cloud board, whose host passes it on. Each part reads its own
 * atom, so a step moving on renders Present and never the board.
 */
function useCloudLivePresent(
  endpoint: GuestShareEndpoint,
  view: Pick<GuestShareView, "guests" | "guestId" | "viewOnly"> | null,
): LivePresentLink {
  const [takeReaction] = useState(reactionLimiter);
  // One sender for the page, which spaces out a laser's moves.
  const [send] = useState(() =>
    presentSender((request) =>
      guestShareRequest(endpoint, GUEST_BOARD_PRESENT_ROUTE, {
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(request),
          // Stopping, leaving, or no longer following, is sent even as the page goes away.
          keepalive:
            request.type === "stop" || request.type === "leave" || request.type === "follow",
        },
      }),
    ),
  );
  return {
    me: view?.guestId ?? null,
    canPresent: view !== null && view.viewOnly !== true,
    nameOf: (guestId) => view?.guests.find((guest) => guest.id === guestId)?.name ?? "Someone",
    presenting: guestRoomPresentingAtom(endpoint.shareId),
    presenters: guestRoomPresentersAtom(endpoint.shareId),
    reaction: guestRoomReactionAtom(endpoint.shareId),
    drawings: guestRoomDrawingsAtom(endpoint.shareId),
    audience: guestRoomAudienceAtom(endpoint.shareId),
    drawn: (deckId, slideId, strokes) =>
      noteDrawn(endpoint.shareId, { type: "draw", deckId, slideId, strokes }),
    send,
    takeReaction,
  };
}

/** A cloud board's shared timer and dot voting, which its host keeps. */
function cloudWorkshopOf(
  endpoint: GuestShareEndpoint,
  view: Pick<GuestShareView, "guests" | "guestId" | "viewOnly" | "manage"> | null,
): BoardWorkshopLink {
  const guests = view?.guests ?? [];
  return {
    state: guestRoomWorkshopAtom(endpoint.shareId),
    send: (request) => postBoardWorkshop(endpoint, request),
    me: view?.guestId ?? null,
    canEdit: view !== null && view.guestId !== undefined && view.viewOnly !== true,
    manages: view?.manage === true,
    nameOf: (guestId) => guests.find((guest) => guest.id === guestId)?.name ?? "Someone",
  };
}

/**
 * Working together in the slide editor on a cloud board, whose host passes on where each person
 * is. Each part reads its own atom, so a pointer moving renders only what draws it.
 */
function useCloudLiveEdit(
  endpoint: GuestShareEndpoint,
  view: Pick<GuestShareView, "guests" | "guestId"> | null,
): LiveEditLink {
  // One sender for the page, which spaces out a pointer's moves.
  const [send] = useState(() =>
    editingSender((request, closing) => {
      void guestShareRequest(endpoint, GUEST_BOARD_EDITING_ROUTE, {
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(request),
          // Closing the editor is sent even as the page goes away.
          keepalive: closing,
        },
      }).catch(() => undefined);
    }),
  );
  const guests = view?.guests ?? [];
  return {
    me: view?.guestId ?? null,
    nameOf: (guestId) => guests.find((guest) => guest.id === guestId)?.name ?? "Someone",
    colorOf: (guestId) => boardCursorColor(guests, guestId),
    stream: guestRoomStreamAtom(endpoint.shareId),
    editing: guestRoomEditingAtom(endpoint.shareId),
    editors: guestRoomEditorsAtom(endpoint.shareId),
    editorsNow: () => appAtomRegistry.get(guestRoomEditorsAtom(endpoint.shareId)),
    send,
  };
}

/** Everyone else's pointers and views, read here so a pointer moving renders only this. */
function GuestBoardCursors({
  shareId,
  guests,
  ownerName,
}: {
  readonly shareId: string;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly ownerName: string | undefined;
}) {
  const cursors = useAtomValue(guestRoomCursorsAtom(shareId));
  const views = useAtomValue(guestRoomViewsAtom(shareId));
  const summons = useAtomValue(guestRoomSummonsAtom(shareId));
  return (
    <RoomCursors
      cursors={cursors}
      views={views}
      summons={summons}
      guests={guests}
      ownerName={ownerName}
    />
  );
}

// No guest has this id: the board's own rules then treat whoever looks as nobody on it.
const LINK_VIEWER = GuestId.make("viewer");
const NO_VIEWERS: ReadonlyArray<GuestId> = [];
