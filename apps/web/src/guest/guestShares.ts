import {
  GuestConnectionRegistration,
  GuestConnectionTarget,
} from "@t3tools/client-runtime/connection";
import { guestEnvironmentId } from "@t3tools/client-runtime/environment";
import { GuestShareAccess, type GuestShareEndpoint } from "@t3tools/client-runtime/rpc";
import {
  type CloudBoardAccountBoard,
  GUEST_HOST_PARAM,
  type GuestId,
  type GuestShareView,
  type RoomAgentActivity,
  type RoomBoxProgress,
  type RoomAgentsEvent,
  type RoomAudienceEvent,
  type RoomCodeState,
  type RoomCursor,
  type RoomCursorsEvent,
  type RoomDrawEvent,
  type RoomEditing,
  type RoomEditingEvent,
  type RoomPresenting,
  type RoomPresentingEvent,
  type RoomReactionEvent,
  type RoomSummon,
  type RoomWorkshopEvent,
  type RoomViewport,
  ThreadId,
} from "@t3tools/contracts";
import { encodeBoardPreview } from "@t3tools/shared/boardPreview";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Atom, AtomRegistry } from "effect/reactivity";

import { MOVED_SHARES_KEY, mergeMovedShares } from "../domainMove.logic";
import { pageLinkOrigin } from "../hostedPairing";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { sharedThreadLocationOf } from "./boardAddress";
import { stopBoardChangeRetries } from "./boardChangeRetries";
import { linkRefusalNotice, type RefusalNotice } from "./linkRefusal.logic";
import {
  NO_AUDIENCE,
  NO_DRAWINGS,
  type PresentAudience,
  type PresentDrawings,
  withAudienceEvent,
  withDrawEvent,
} from "./presentAudience";
import {
  acceptedGuestLinkHost,
  cloudBoardsHosts,
  cloudBoardsOrigin,
  isCloudBoardsHost,
  guestHostZones,
  guestShareOriginOf,
} from "./cloudBoardsHost";

/**
 * A thread someone shared that this browser joined. The token is the guest session for that one
 * share: it reads the thread and proposes messages for a day, and opens nothing else.
 */
const JoinedGuestShare = Schema.Struct({
  /** The owner's host, which serves the share's guest routes. */
  host: Schema.String,
  shareId: Schema.String,
  threadId: ThreadId,
  token: Schema.String,
  title: Schema.String,
  /** Who shared it, once the owner's server has said. */
  owner: Schema.optional(Schema.String),
  joinedAt: Schema.String,
  /** Set when joined from a team's page, so the app can join again as the member. */
  team: Schema.optional(
    Schema.Struct({ id: Schema.String, environmentId: Schema.String, credential: Schema.String }),
  ),
  /** A cloud board's invite, kept so anyone on it can invite others. */
  credential: Schema.optional(Schema.String),
  /** Who this browser is on the board, once its stream said, so it can leave from anywhere. */
  guestId: Schema.optional(Schema.String),
  /**
   * The Tinkjam account this cloud board was made, joined or opened under on this browser. It goes
   * from here once that account is no longer signed in.
   */
  accountId: Schema.optional(Schema.String),
  /** Whether this person made the cloud board, so may delete it. */
  made: Schema.optional(Schema.Boolean),
  /** When this browser last opened the board. */
  openedAt: Schema.optional(Schema.String),
  /** Opened from a cloud board's view link, which is the token: it shows the board, nothing more. */
  viewOnly: Schema.optional(Schema.Boolean),
});
export type JoinedGuestShare = typeof JoinedGuestShare.Type;

const STORAGE_KEY = "t3code:guest-shares:v1";
const decodeStored = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Array(JoinedGuestShare)),
);

function readStored(): ReadonlyArray<JoinedGuestShare> {
  try {
    const own = Option.getOrElse(
      decodeStored(window.localStorage.getItem(STORAGE_KEY) ?? "[]"),
      () => [],
    );
    const handedOver = window.localStorage.getItem(MOVED_SHARES_KEY);
    if (handedOver === null) return own;
    // Boards our older address handed over (see domainMove.logic.ts), taken in once.
    const merged = mergeMovedShares(
      own,
      Option.getOrElse(decodeStored(handedOver), () => []),
      (requested) =>
        acceptedGuestLinkHost({
          requested,
          pageHost: window.location.host,
          zones: guestHostZones(),
          cloudHosts: cloudBoardsHosts(),
        }),
    );
    if (merged !== own) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    window.localStorage.removeItem(MOVED_SHARES_KEY);
    return merged;
  } catch {
    return [];
  }
}

export const guestSharesAtom = Atom.make<ReadonlyArray<JoinedGuestShare>>(readStored()).pipe(
  Atom.keepAlive,
  Atom.withLabel("guest-shares"),
);

export const readGuestShares = () => appAtomRegistry.get(guestSharesAtom);
export const hasGuestShares = () => readGuestShares().length > 0;
export const findGuestShare = (shareId: string) =>
  readGuestShares().find((share) => share.shareId === shareId) ?? null;

function writeGuestShares(next: ReadonlyArray<JoinedGuestShare>) {
  appAtomRegistry.set(guestSharesAtom, next);
  // Storage can be blocked. The share then lasts as long as the page does.
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

/**
 * What the host said when it ended each share, for the notice the share's page then shows. Joined
 * again, or forgotten for any other reason, a share's notice goes with it.
 */
export const endedShareNoticesAtom = Atom.make<ReadonlyMap<string, RefusalNotice>>(
  new Map<string, RefusalNotice>(),
).pipe(Atom.keepAlive, Atom.withLabel("ended-share-notices"));

function writeEndedNotice(shareId: string, detail: string | undefined) {
  const notices = appAtomRegistry.get(endedShareNoticesAtom);
  if (detail === undefined && !notices.has(shareId)) return;
  const next = new Map(notices);
  if (detail === undefined) next.delete(shareId);
  else next.set(shareId, linkRefusalNotice(detail));
  appAtomRegistry.set(endedShareNoticesAtom, next);
}

export function rememberGuestShare(share: JoinedGuestShare) {
  writeGuestShares([
    ...readGuestShares().filter((existing) => existing.shareId !== share.shareId),
    share,
  ]);
  writeEndedNotice(share.shareId, undefined);
}

/** Boards being opened again under a new session, which show as opening meanwhile. */
export const reopeningSharesAtom = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(
  Atom.keepAlive,
  Atom.withLabel("guest-shares-reopening"),
);
// Long enough for the connection to the board to close before the new one opens.
const REOPEN_GAP_MS = 300;
const reopeningWrites = new Map<string, number>();
let nextReopeningWrite = 0;

/**
 * Keeps `share` in place of the one with its id and connects to it again, so a session that
 * could only look (a view link) becomes the account's seat without reloading the page.
 */
export function reopenGuestShare(share: JoinedGuestShare) {
  const write = ++nextReopeningWrite;
  reopeningWrites.set(share.shareId, write);
  appAtomRegistry.update(reopeningSharesAtom, (current) => new Set([...current, share.shareId]));
  writeGuestShares(readGuestShares().filter((existing) => existing.shareId !== share.shareId));
  setTimeout(() => {
    if (
      reopeningWrites.get(share.shareId) !== write ||
      !appAtomRegistry.get(reopeningSharesAtom).has(share.shareId)
    ) {
      return;
    }
    reopeningWrites.delete(share.shareId);
    rememberGuestShare(share);
    appAtomRegistry.update(
      reopeningSharesAtom,
      (current) => new Set([...current].filter((shareId) => shareId !== share.shareId)),
    );
  }, REOPEN_GAP_MS);
}

/** Drops every remembered reopening, as when the account they belonged to leaves this browser. */
export function cancelReopeningShares() {
  reopeningWrites.clear();
  appAtomRegistry.set(reopeningSharesAtom, new Set());
}

// Opening a board again within this long does not count as a newer visit, so a reload writes nothing.
const OPENED_STEP_MS = 10 * 60_000;

/** Notes that this browser opened the board now, so the boards it lists come most recent first. */
export function markGuestShareOpened(shareId: string, now = new Date()) {
  const share = findGuestShare(shareId);
  if (share === null) return;
  const last = Date.parse(share.openedAt ?? share.joinedAt);
  if (Number.isFinite(last) && now.getTime() - last < OPENED_STEP_MS) return;
  rememberGuestShare({ ...share, openedAt: now.toISOString() });
}

/**
 * The signed-in account's cloud boards, as the board host lists them for every device it signs in
 * on. Null while nobody is signed in, or before the list arrives.
 */
export const accountBoardsAtom = Atom.make<ReadonlyArray<CloudBoardAccountBoard> | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("account-boards"),
);

let accountBoardsWrite = 0;

export function beginAccountBoardsWrite() {
  return ++accountBoardsWrite;
}

export function writeAccountBoards(boards: ReadonlyArray<CloudBoardAccountBoard> | null) {
  const write = beginAccountBoardsWrite();
  appAtomRegistry.set(accountBoardsAtom, boards);
  return write;
}

export function applyAccountBoards(write: number, boards: ReadonlyArray<CloudBoardAccountBoard>) {
  if (accountBoardsWrite !== write) return false;
  appAtomRegistry.set(accountBoardsAtom, boards);
  return true;
}

// Per browser: the last preview of each board this browser had open, for its tile on the home
// when the board host has none to give (signed out, or before it sent one). Apart from the shares
// so an open board's changes never re-render what reads them.
const PREVIEWS_KEY = "t3code:board-previews:v1";
const PREVIEWS_KEPT = 200;
const PREVIEW_STEP_MS = 10_000;
const decodePreviews = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

function readStoredPreviews(): Readonly<Record<string, string>> {
  try {
    return Option.getOrElse(
      decodePreviews(window.localStorage.getItem(PREVIEWS_KEY) ?? "{}"),
      () => ({}),
    );
  } catch {
    return {};
  }
}

export const localBoardPreviewsAtom = Atom.make<Readonly<Record<string, string>>>(
  readStoredPreviews(),
).pipe(Atom.keepAlive, Atom.withLabel("board-previews"));

const previewWrittenAt = new Map<string, number>();
const previewTimers = new Map<string, ReturnType<typeof setTimeout>>();

function writePreviews(next: Readonly<Record<string, string>>) {
  appAtomRegistry.set(localBoardPreviewsAtom, next);
  try {
    window.localStorage.setItem(PREVIEWS_KEY, JSON.stringify(next));
  } catch {}
}

/** Keeps the open board's preview for its tile, at most once every few seconds, the last too. */
function noteBoardPreview(shareId: string, view: GuestShareView) {
  const now = Date.now();
  const wait = (previewWrittenAt.get(shareId) ?? 0) + PREVIEW_STEP_MS - now;
  if (wait > 0) {
    if (!previewTimers.has(shareId)) {
      previewTimers.set(
        shareId,
        setTimeout(() => {
          previewTimers.delete(shareId);
          const latest = appAtomRegistry.get(guestRoomAtom(shareId)).view;
          if (latest !== null && findGuestShare(shareId) !== null) {
            noteBoardPreview(shareId, latest);
          }
        }, wait),
      );
    }
    return;
  }
  const previews = appAtomRegistry.get(localBoardPreviewsAtom);
  const preview = encodeBoardPreview(view.board);
  if (previews[shareId] === preview) return;
  previewWrittenAt.set(shareId, now);
  const { [shareId]: _old, ...others } = previews;
  const kept = Object.entries(others).slice(-(PREVIEWS_KEPT - 1));
  writePreviews({ ...Object.fromEntries(kept), [shareId]: preview });
}

/**
 * Forgets a joined share: left, removed, deleted, or the host's `endedDetail` said why its link
 * no longer opens, which the share's page then shows instead of "not valid".
 */
export function forgetGuestShare(shareId: string, endedDetail?: string) {
  stopBoardChangeRetries(shareId);
  reopeningWrites.delete(shareId);
  appAtomRegistry.update(
    reopeningSharesAtom,
    (current) => new Set([...current].filter((reopening) => reopening !== shareId)),
  );
  const shares = readGuestShares();
  if (shares.some((share) => share.shareId === shareId)) {
    writeGuestShares(shares.filter((share) => share.shareId !== shareId));
  }
  const previews = appAtomRegistry.get(localBoardPreviewsAtom);
  if (previews[shareId] !== undefined) {
    const { [shareId]: _gone, ...others } = previews;
    writePreviews(others);
  }
  // Left, removed or deleted: the host took it off the account's list too.
  beginAccountBoardsWrite();
  const listed = appAtomRegistry.get(accountBoardsAtom);
  if (listed?.some((board) => board.shareId === shareId)) {
    appAtomRegistry.set(
      accountBoardsAtom,
      listed.filter((board) => board.shareId !== shareId),
    );
  }
  writeEndedNotice(shareId, endedDetail);
}

/** Gives the account's list a board's new name, which the home shows ahead of this browser's. */
export function noteAccountBoardTitle(shareId: string, title: string) {
  const listed = appAtomRegistry.get(accountBoardsAtom);
  if (listed?.some((board) => board.shareId === shareId && board.title !== title)) {
    appAtomRegistry.set(
      accountBoardsAtom,
      listed.map((board) => (board.shareId === shareId ? { ...board, title } : board)),
    );
  }
}

/** What a share's stream last said about its room. Empty until the thread is open. */
interface GuestRoomState {
  readonly view: GuestShareView | null;
  /** The guests with the thread open now, this one included. */
  readonly online: ReadonlyArray<GuestId>;
  /** On a cloud board: how many look on from its view link now. */
  readonly viewing?: number;
  /** The guests' agents running a turn on their own machines now. */
  readonly running: ReadonlyArray<RoomAgentActivity>;
  /** Where the owner's code is, once their server said. */
  readonly ownerCode?: RoomCodeState | undefined;
}
const EMPTY_ROOM: GuestRoomState = { view: null, online: [], running: [] };
export const guestRoomAtom = Atom.family((shareId: string) =>
  Atom.make<GuestRoomState>(EMPTY_ROOM).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room:${shareId}`),
  ),
);

/**
 * Everyone else's pointers on the room's board. Apart from the room, so a pointer moving
 * renders only the pointers.
 */
export const guestRoomCursorsAtom = Atom.family((shareId: string) =>
  Atom.make<ReadonlyArray<RoomCursor>>([]).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-cursors:${shareId}`),
  ),
);

/**
 * The decks presented on a cloud board now, where each is, and the id this page's stream was
 * given for its own presenting requests. Apart from the room, so a step renders only Present.
 */
export const guestRoomPresentingAtom = Atom.family((shareId: string) =>
  Atom.make<{
    readonly presenting: ReadonlyArray<RoomPresenting>;
    readonly stream: string | null;
  }>({ presenting: [], stream: null }).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-presenting:${shareId}`),
  ),
);

/** The id this page's stream was given, for its own presenting and editing requests. */
export const guestRoomStreamAtom = Atom.family((shareId: string) =>
  Atom.map(guestRoomPresentingAtom(shareId), (presenting) => presenting.stream).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-stream:${shareId}`),
  ),
);

/** Who presents which deck, changed only when that does, for the board's notices. */
export const guestRoomPresentersAtom = Atom.family((shareId: string) =>
  Atom.make<
    ReadonlyArray<{ readonly deckId: string; readonly guestId: GuestId; readonly away?: true }>
  >([]).pipe(Atom.keepAlive, Atom.withLabel(`guest-room-presenters:${shareId}`)),
);

/** The last reaction someone sent in Present, counted so the same one twice is two. */
export const guestRoomReactionAtom = Atom.family((shareId: string) =>
  Atom.make<{ readonly deckId: string; readonly reaction: string; readonly count: number } | null>(
    null,
  ).pipe(Atom.keepAlive, Atom.withLabel(`guest-room-reaction:${shareId}`)),
);

/**
 * What is drawn over the slides of the deck this page has in Present, live, and its polls and
 * questions. Apart from the room and from where the presenter is, so a stroke renders only Present.
 */
export const guestRoomDrawingsAtom = Atom.family((shareId: string) =>
  Atom.make<{ readonly deckId: string; readonly drawings: PresentDrawings } | null>(null).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-drawings:${shareId}`),
  ),
);
export const guestRoomAudienceAtom = Atom.family((shareId: string) =>
  Atom.make<{ readonly deckId: string; readonly audience: PresentAudience } | null>(null).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-audience:${shareId}`),
  ),
);

/** Draws on this page what it drew itself, as the board host passes it on to the others. */
export function noteDrawn(shareId: string, event: RoomDrawEvent) {
  appAtomRegistry.update(guestRoomDrawingsAtom(shareId), (current) => ({
    deckId: event.deckId,
    drawings: withDrawEvent(
      current?.deckId === event.deckId ? current.drawings : NO_DRAWINGS,
      event,
    ),
  }));
}

function noteAudience(shareId: string, event: RoomAudienceEvent) {
  appAtomRegistry.update(guestRoomAudienceAtom(shareId), (current) => ({
    deckId: event.deckId,
    audience: withAudienceEvent(
      current?.deckId === event.deckId ? current.audience : NO_AUDIENCE,
      event,
    ),
  }));
}

/**
 * Everyone with a deck open in the slide editor, where and with what selected, as the deck this
 * page edits last heard. Apart from the room, so a pointer moving renders only what draws it.
 */
export const guestRoomEditingAtom = Atom.family((shareId: string) =>
  Atom.make<{ readonly deckId: string; readonly editing: ReadonlyArray<RoomEditing> } | null>(
    null,
  ).pipe(Atom.keepAlive, Atom.withLabel(`guest-room-editing:${shareId}`)),
);

/** Who is on which slide of that deck, changed only when that does, for the rail and top bar. */
export const guestRoomEditorsAtom = Atom.family((shareId: string) =>
  Atom.make<{
    readonly deckId: string;
    readonly editors: ReadonlyArray<{
      readonly guestId: GuestId;
      readonly slideId: string;
      readonly typing: boolean;
    }>;
  } | null>(null).pipe(Atom.keepAlive, Atom.withLabel(`guest-room-editors:${shareId}`)),
);

function noteEditing(shareId: string, event: RoomEditingEvent) {
  appAtomRegistry.set(guestRoomEditingAtom(shareId), event);
  const editors = {
    deckId: event.deckId,
    editors: event.editing.map(({ guestId, slideId, typing }) => ({
      guestId,
      slideId,
      typing: typing === true,
    })),
  };
  appAtomRegistry.update(guestRoomEditorsAtom(shareId), (current) =>
    JSON.stringify(current) === JSON.stringify(editors) ? current : editors,
  );
}

function notePresenting(shareId: string, event: RoomPresentingEvent | RoomReactionEvent) {
  if (event.type === "reaction") {
    appAtomRegistry.update(guestRoomReactionAtom(shareId), (last) => ({
      deckId: event.deckId,
      reaction: event.reaction,
      count: (last?.count ?? 0) + 1,
    }));
    return;
  }
  appAtomRegistry.update(guestRoomPresentingAtom(shareId), (current) => ({
    presenting: event.presenting,
    stream: event.stream ?? current.stream,
  }));
  const presenters = event.presenting.map(({ deckId, guestId, away }) => ({
    deckId,
    guestId,
    ...(away === true ? { away } : {}),
  }));
  appAtomRegistry.update(guestRoomPresentersAtom(shareId), (current) =>
    JSON.stringify(current) === JSON.stringify(presenters) ? current : presenters,
  );
  // What a presentation drew and asked ends with it.
  const presented = (deckId: string | undefined) =>
    presenters.some((presenter) => presenter.deckId === deckId);
  appAtomRegistry.update(guestRoomDrawingsAtom(shareId), (current) =>
    presented(current?.deckId) ? current : null,
  );
  appAtomRegistry.update(guestRoomAudienceAtom(shareId), (current) =>
    presented(current?.deckId) ? current : null,
  );
}

/**
 * What each thread box's agent is doing now, undefined from an older server. Apart from the room,
 * so a progress tick renders only the board's store and not the guest's whole view.
 */
export const guestRoomBoxesAtom = Atom.family((shareId: string) =>
  Atom.make<ReadonlyArray<RoomBoxProgress> | undefined>(undefined).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-boxes:${shareId}`),
  ),
);

/** Everyone else's view of the board, so this guest can follow one. Apart, like the pointers. */
export const guestRoomViewsAtom = Atom.family((shareId: string) =>
  Atom.make<ReadonlyArray<RoomViewport> | undefined>(undefined).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-views:${shareId}`),
  ),
);

const NO_SUMMONS: ReadonlyArray<RoomSummon> = [];

/** Others' asks on a cloud board to come to their view, still open. Live only. */
export const guestRoomSummonsAtom = Atom.family((shareId: string) =>
  Atom.make<ReadonlyArray<RoomSummon>>(NO_SUMMONS).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-summons:${shareId}`),
  ),
);

/** A cloud board's timer and vote as its host last sent them, and when this page got that. */
interface GuestRoomWorkshop {
  readonly event: RoomWorkshopEvent;
  /** `Date.now()` when it arrived: the timer counts down from here, whatever the host's clock. */
  readonly at: number;
}

/** A cloud board's timer and vote, null until its host sent either. Live only. */
export const guestRoomWorkshopAtom = Atom.family((shareId: string) =>
  Atom.make<GuestRoomWorkshop | null>(null).pipe(
    Atom.keepAlive,
    Atom.withLabel(`guest-room-workshop:${shareId}`),
  ),
);

/** The origin a share's guest routes are on. Tunnels are https; this page's own host is itself. */
export const guestShareOrigin = (host: string) =>
  guestShareOriginOf({ host, page: window.location, cloudOrigin: cloudBoardsOrigin() });

/** Whether a joined share is a board on the cloud board host, on nobody's machine. */
export const isCloudShare = (share: Pick<JoinedGuestShare, "host">) =>
  isCloudBoardsHost(share.host);

/** Where a joined share opens in this app: for links to it and for going to it. */
export const guestShareLocation = (
  share: Pick<JoinedGuestShare, "host" | "shareId" | "threadId">,
) => sharedThreadLocationOf(share, isCloudShare(share));

/** The link a board opened from a view link was opened with, to hand on: anyone can watch with it. */
export const guestViewLinkOf = (share: Pick<JoinedGuestShare, "host" | "token">): string => {
  const url = new URL("/guest", pageLinkOrigin());
  url.searchParams.set(GUEST_HOST_PARAM, share.host);
  url.hash = share.token;
  return url.toString();
};

export const guestShareEndpointOf = (share: JoinedGuestShare): GuestShareEndpoint => ({
  httpBaseUrl: guestShareOrigin(share.host),
  shareId: share.shareId,
  token: share.token,
});

/**
 * The owner's host a guest link names, or null when the link may not be followed. A link with
 * no `host` means this page's own host, which served the page. A `host` is whatever the link's
 * author wrote, so only this deployment's tunnels and its cloud board host are accepted.
 */
export const guestLinkHost = (requested: string | null): string | null =>
  acceptedGuestLinkHost({
    requested,
    pageHost: window.location.host,
    zones: guestHostZones(),
    cloudHosts: cloudBoardsHosts(),
  });

/** How the connection runtime reads the joined shares and reports what their streams say. */
export const layerGuestShareAccess = Layer.succeed(
  GuestShareAccess,
  GuestShareAccess.of({
    share: Effect.fn("GuestShareAccess.share")(function (shareId: string) {
      return Effect.sync(() =>
        Option.map(Option.fromNullishOr(findGuestShare(shareId)), ({ token, title }) => ({
          token,
          title,
        })),
      );
    }),
    viewed: Effect.fn("GuestShareAccess.viewed")(function (shareId: string, view: GuestShareView) {
      return Effect.sync(() => {
        appAtomRegistry.update(guestRoomAtom(shareId), (room) => ({ ...room, view }));
        const share = findGuestShare(shareId);
        if (share !== null) noteBoardPreview(shareId, view);
        noteAccountBoardTitle(shareId, view.title);
        if (
          share !== null &&
          (share.title !== view.title ||
            share.owner !== view.ownerName ||
            (view.guestId !== undefined && share.guestId !== view.guestId) ||
            (view.guestId !== undefined && view.maker === view.guestId && share.made !== true))
        ) {
          const { owner: _, ...rest } = share;
          rememberGuestShare({
            ...rest,
            title: view.title,
            ...(view.ownerName === undefined ? {} : { owner: view.ownerName }),
            ...(view.guestId === undefined ? {} : { guestId: view.guestId }),
            ...(view.guestId !== undefined && view.maker === view.guestId ? { made: true } : {}),
          });
        }
      });
    }),
    presence: Effect.fn("GuestShareAccess.presence")(function (
      shareId: string,
      online: ReadonlyArray<GuestId>,
      viewing?: number,
    ) {
      return Effect.sync(() => {
        appAtomRegistry.update(guestRoomAtom(shareId), (room) => ({
          ...room,
          online,
          viewing: viewing ?? 0,
        }));
      });
    }),
    // Untraced: pointers move many times a second.
    live: Effect.fnUntraced(function* (
      shareId: string,
      event:
        | RoomAgentsEvent
        | RoomCursorsEvent
        | RoomPresentingEvent
        | RoomReactionEvent
        | RoomEditingEvent
        | RoomDrawEvent
        | RoomAudienceEvent
        | RoomWorkshopEvent,
    ) {
      if (event.type === "workshop") {
        const at = yield* Clock.currentTimeMillis;
        appAtomRegistry.set(guestRoomWorkshopAtom(shareId), { event, at });
        return;
      }
      yield* Effect.sync(() => {
        if (event.type === "editing") noteEditing(shareId, event);
        else if (event.type === "draw") noteDrawn(shareId, event);
        else if (event.type === "audience") noteAudience(shareId, event);
        else if (event.type === "presenting" || event.type === "reaction") {
          notePresenting(shareId, event);
        } else if (event.type === "cursors") {
          appAtomRegistry.set(guestRoomCursorsAtom(shareId), event.cursors);
          appAtomRegistry.set(guestRoomViewsAtom(shareId), event.views);
          // Asks to come to someone's view ride on every pointer move, but rarely change.
          const summons = event.summons ?? NO_SUMMONS;
          appAtomRegistry.update(guestRoomSummonsAtom(shareId), (current) =>
            JSON.stringify(current) === JSON.stringify(summons) ? current : summons,
          );
        } else {
          appAtomRegistry.set(guestRoomBoxesAtom(shareId), event.boxes);
          // Box progress arrives many times a second; the room changes only when these do.
          appAtomRegistry.update(guestRoomAtom(shareId), (room) =>
            JSON.stringify([room.running, room.ownerCode]) ===
            JSON.stringify([event.running, event.owner])
              ? room
              : { ...room, running: event.running, ownerCode: event.owner },
          );
        }
      });
    }),
    ended: Effect.fn("GuestShareAccess.ended")(function (shareId: string, detail?: string) {
      // A host that ended the session without saying why still ended it.
      return Effect.sync(() => forgetGuestShare(shareId, detail ?? "ended"));
    }),
  }),
);

/** One environment per joined share, as the registry's platform source lists them. */
export const guestShareRegistrations: Stream.Stream<ReadonlyArray<GuestConnectionRegistration>> =
  AtomRegistry.toStream(appAtomRegistry, guestSharesAtom).pipe(
    Stream.map((shares) =>
      shares.map(
        (share) =>
          new GuestConnectionRegistration({
            target: new GuestConnectionTarget({
              environmentId: guestEnvironmentId(share.shareId),
              label: isCloudShare(share) ? "Cloud" : share.host,
              httpBaseUrl: guestShareOrigin(share.host),
              shareId: share.shareId,
              threadId: share.threadId,
            }),
          }),
      ),
    ),
  );
