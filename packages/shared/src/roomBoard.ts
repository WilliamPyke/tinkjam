import {
  ROOM_ARTIFACT_MAX_LENGTH,
  ROOM_BOARD_AGENT_KEPT_MAX_LENGTH,
  ROOM_BOARD_AGENT_MAX_DELETES,
  ROOM_BOARD_AGENT_TURNS_MAX,
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_CODE_WINDOWS,
  ROOM_BOARD_MAX_COORDINATE,
  ROOM_BOARD_MAX_EDGES,
  ROOM_BOARD_MAX_NOTES,
  ROOM_BOARD_AGENT_TURN_MAX_CARDS,
  ROOM_BOARD_MAX_PULL_REQUESTS,
  ROOM_BOARD_MAX_REACTIONS,
  ROOM_BOARD_MAX_REPLIES,
  ROOM_BOARD_MAX_SLIDES,
  ROOM_BOARD_MAX_THREADS,
  ROOM_BOARD_MARK_SELECTOR_MAX_LENGTH,
  ROOM_BOARD_MARK_TEXT_MAX_LENGTH,
  ROOM_BOARD_REMOVED_MAX,
  ROOM_BOARD_ROOM_BOX,
  ROOM_BOARD_THREAD_CARD,
  ROOM_BOX_CARD_LABELS_MAX,
  ROOM_BOX_CONTEXT_KIND,
  ROOM_BOX_REPLY_MAX_LENGTH,
  ROOM_COMMENT_AGENT_REPLY_MAX_LENGTH,
  ROOM_COMMENT_MAX_REACTIONS,
  isRoomBoardPictureUrl,
  isRoomBoardUrl,
  isRoomSlidePage,
  roomArtifactMaxLength,
  roomPullRequestOf,
  roomBoardCardRef,
  roomBoardNoteRef,
  roomTaskAnswerExcerpt,
  RoomArtifactContextRecord,
  RoomBoxContextPayload,
  RoomCardsContextRecord,
  RoomCommentContextRecord,
  type GuestId,
  type GuestMessageId,
  type GuestShareId,
  type OrchestrationV2TurnItem,
  type RoomArtifactContent,
  type RoomBoard,
  type RoomBoardAgentCardState,
  type RoomBoardAgentMark,
  type RoomBoardAgentTurn,
  type RoomBoardChange,
  type RoomBoardContextCard,
  type RoomBoardEdge,
  type RoomBoardMark,
  type RoomBoardMention,
  type RoomBoardNote,
  type RoomBoardNoteColor,
  type RoomBoardReaction,
  type RoomBoardReactionEmoji,
  type RoomBoardSize,
  type RoomBoardTextSize,
  type RoomBoardTextStyle,
  type RoomBoxModel,
  type RoomSlideAnchor,
  type RoomTaskStatus,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { replaceComposerContextReferences } from "./composerContextReferences.ts";
import { plainLine, sanitizeLinkedPrompt } from "./promptLinks.ts";
import { isRoomEmbedPersonFrameUrl, roomEmbedOf } from "./roomEmbed.ts";

export const ROOM_BOARD_FULL = "This board has as many cards as it holds. Remove one first.";
const ROOM_BOARD_PAGES_FULL = "This board has as many pages as it holds. Remove one first.";
export const ROOM_BOARD_SLIDES_FULL =
  "This board has as many slides as it holds. Remove one first.";
export const ROOM_BOARD_ARTIFACTS_FULL =
  "The pages and slides on this board hold as much text as it keeps. Remove some first.";
/** Why a comment's spot cannot move to another slide: it follows the one it was added to. */
const ROOM_SLIDE_ANCHOR_STAYS = "A comment stays on the slide it was added to.";
export const ROOM_SECTION_LOCKED =
  "This section is locked. Unlock it from its menu to move, resize or delete it.";
export const ROOM_COMMENT_THREAD_FULL = `A comment holds ${ROOM_BOARD_MAX_REPLIES} replies. Start a new comment.`;

export const EMPTY_ROOM_BOARD: RoomBoard = { positions: {}, notes: [] };

/** How big a new note shows until its text grows it. */
export const ROOM_BOARD_NOTE_SIZE: RoomBoardSize = { w: 192, h: 144 };
/** A new task is taller than a note: its checkbox and actions sit around the text. */
export const ROOM_BOARD_TASK_SIZE: RoomBoardSize = { w: 192, h: 184 };

/** Starts the id of every reply an agent's run wrote. No reply a client sends may use it. */
export const ROOM_AGENT_REPLY_ID_PREFIX = "agent:";

/** What a board is about: the cards it has, and the people a task can be for. */
export interface RoomBoardScope {
  /** Only these cards, so the positions and arrows cannot grow without bound. */
  readonly hasCard: (cardId: string) => boolean;
  /** Called only for a named person; a task with no one named is for the room's owner. */
  readonly hasPerson: (guestId: GuestId) => boolean;
  /** Members of the board's workspace someone may `@` mention. Absent: a board in no workspace. */
  readonly hasMember?: ((memberId: string) => boolean) | undefined;
  /** Who besides the room's owner manages the board: a cloud board's maker. Absent: nobody. */
  readonly manages?: ((guestId: GuestId) => boolean) | undefined;
}

/** Names one mentioned person, whichever way they are named. */
export const roomMentionKey = (mention: Pick<RoomBoardMention, "guestId" | "memberId">) =>
  mention.guestId === undefined ? `member:${mention.memberId ?? ""}` : `guest:${mention.guestId}`;

/** The mentions whose `@Name` the text still has, each person once. */
export function roomMentionsIn(
  mentions: ReadonlyArray<RoomBoardMention>,
  text: string,
): ReadonlyArray<RoomBoardMention> {
  const seen = new Set<string>();
  return mentions.filter((mention) => {
    const key = roomMentionKey(mention);
    if (seen.has(key) || !text.includes(`@${mention.name}`)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The mentions a note or reply by `author` keeps. Each new one names exactly one person on the
 * board or in its workspace; one it already had stays while the text names it, even once they
 * left. Absent `wanted` keeps those it had. Naming yourself does nothing.
 */
function roomMentionsOf(
  scope: RoomBoardScope,
  author: GuestId | null,
  text: string,
  wanted: ReadonlyArray<RoomBoardMention> | undefined,
  had: ReadonlyArray<RoomBoardMention> | undefined,
): Result.Result<ReadonlyArray<RoomBoardMention>, string> {
  if (wanted === undefined) return Result.succeed(roomMentionsIn(had ?? [], text));
  const known = new Set((had ?? []).map(roomMentionKey));
  for (const mention of wanted) {
    if ((mention.guestId === undefined) === (mention.memberId === undefined)) {
      return Result.fail("A mention names one person.");
    }
    if (known.has(roomMentionKey(mention))) continue;
    const there =
      mention.guestId === undefined
        ? scope.hasMember?.(mention.memberId ?? "") === true
        : scope.hasPerson(mention.guestId);
    if (!there) return Result.fail("You can only mention people on this board.");
  }
  return Result.succeed(
    roomMentionsIn(
      wanted.filter(
        (mention) =>
          author === null || mention.guestId !== author || known.has(roomMentionKey(mention)),
      ),
      text,
    ),
  );
}

const sameMentions = (
  left: ReadonlyArray<RoomBoardMention> | undefined,
  right: ReadonlyArray<RoomBoardMention> | undefined,
) => (left ?? []).map(roomMentionKey).join(" ") === (right ?? []).map(roomMentionKey).join(" ");

const CARD_REF = roomBoardCardRef("");
const isOnBoard = (scope: RoomBoardScope, board: RoomBoard, ref: string) =>
  board.notes.some((note) => ref === roomBoardNoteRef(note.id)) ||
  (ref.startsWith(CARD_REF) && scope.hasCard(ref.slice(CARD_REF.length)));

/** The board with its arrows kept only where `keep` says. */
export const roomBoardWithEdges = (
  board: RoomBoard,
  keep: (edge: RoomBoardEdge) => boolean,
): RoomBoard => (board.edges === undefined ? board : { ...board, edges: board.edges.filter(keep) });

/** The board with the places and sizes of only the cards `keep` says. */
function roomBoardKeepingCards(board: RoomBoard, keep: (cardId: string) => boolean): RoomBoard {
  const kept = {
    ...board,
    positions: Object.fromEntries(
      Object.entries(board.positions).filter(([cardId]) => keep(cardId)),
    ),
  };
  return board.sizes === undefined
    ? kept
    : {
        ...kept,
        sizes: Object.fromEntries(Object.entries(board.sizes).filter(([cardId]) => keep(cardId))),
      };
}

const hasCardOutside = (board: RoomBoard, keep: (cardId: string) => boolean) =>
  [...Object.keys(board.positions), ...Object.keys(board.sizes ?? {})].some(
    (cardId) => !keep(cardId),
  );

/**
 * The board without the places, sizes and arrows of cards it no longer has. The same board when
 * every card is still there.
 */
export function roomBoardWithCards(board: RoomBoard, hasCard: (cardId: string) => boolean) {
  const strayEdge = (edge: RoomBoardEdge) =>
    [edge.from, edge.to].some(
      (ref) => ref.startsWith(CARD_REF) && !hasCard(ref.slice(CARD_REF.length)),
    );
  if (!hasCardOutside(board, hasCard) && board.edges?.some(strayEdge) !== true) return board;
  return roomBoardWithEdges(roomBoardKeepingCards(board, hasCard), (edge) => !strayEdge(edge));
}

/** The board without these cards' places and sizes; the same board when it has neither. */
export function roomBoardWithoutCards(board: RoomBoard, cardIds: ReadonlyArray<string>) {
  const keep = (cardId: string) => !cardIds.includes(cardId);
  return hasCardOutside(board, keep) ? roomBoardKeepingCards(board, keep) : board;
}

type NotePut = Extract<RoomBoardChange, { type: "note.put" }>;

/**
 * A note's change with what it `keeps` taken from the note as stored, so a move, resize or recolour
 * never writes back the words its page showed, and typing never the place or look its page showed.
 */
function notePutKept(existing: RoomBoardNote | undefined, change: NotePut): NotePut {
  if (existing === undefined || change.keeps === undefined) return change;
  if (change.keeps === "text") {
    const { mentions: _mentions, ...rest } = change;
    return { ...rest, text: existing.text };
  }
  const {
    size: _size,
    color: _color,
    framed: _framed,
    locked: _locked,
    anchor: _anchor,
    done: _done,
    status: _status,
    due: _due,
    order: _order,
    priority: _priority,
    assignee: _assignee,
    textStyle: _textStyle,
    ...rest
  } = change;
  return { ...rest, x: existing.x, y: existing.y };
}

/** A plain note or a task, which a change may turn into each other. */
export const isRoomNoteOrTask = (note: RoomBoardNote) =>
  (note.kind === undefined || note.kind === "task") &&
  note.pinnedTo === undefined &&
  note.section !== true &&
  note.shape === undefined &&
  note.textStyle === undefined &&
  note.mark === undefined;

/** The note as a task, without its colour, or as a plain note, without what made it a task. */
function asKind(note: RoomBoardNote, kind: RoomBoardNote["kind"]): RoomBoardNote {
  const {
    kind: _kind,
    color: _color,
    done: _done,
    status: _status,
    due: _due,
    order: _order,
    priority: _priority,
    assignee: _assignee,
    ...rest
  } = note;
  return kind === "task" ? { ...rest, kind } : rest;
}

/** The note a `note.put` makes or leaves, or why the board does not take it. */
function putNote(
  scope: RoomBoardScope,
  author: GuestId | null,
  existing: RoomBoardNote | undefined,
  change: NotePut,
  at: string,
): Result.Result<RoomBoardNote, string> {
  const changesKind =
    existing !== undefined && change.changesKind === true && existing.kind !== change.kind;
  if (changesKind && (!isRoomNoteOrTask(existing) || (change.kind ?? "task") !== "task")) {
    return Result.fail("Only a note can become a task, and only a task a note.");
  }
  const kind = existing === undefined || changesKind ? change.kind : existing.kind;
  // The server never fetches a link; clients open it only in a new tab. The owner's server reads
  // a pull request window's, so it takes only a github.com pull request URL, as one spelling.
  if (existing === undefined && kind === "pull-request") {
    if (change.url === undefined || roomPullRequestOf(change.url)?.url !== change.url) {
      return Result.fail("A pull request window needs the address of a pull request on GitHub.");
    }
  } else if (
    existing === undefined &&
    (change.url === undefined ? kind === "link" : kind !== "link" || !isRoomBoardUrl(change.url))
  ) {
    return Result.fail("A link card needs an http or https address, and only a link card has one.");
  }
  if (
    existing === undefined &&
    change.image !== undefined &&
    (kind !== "link" || change.url === undefined || !isRoomBoardPictureUrl(change.url))
  ) {
    return Result.fail("An image card needs the address of an image the board keeps.");
  }
  const image = existing === undefined ? change.image : existing.image;
  const assigns = change.assignee !== undefined && change.assignee !== null;
  const plans =
    change.status !== undefined ||
    (change.due !== undefined && change.due !== null) ||
    (change.priority !== undefined && change.priority !== null) ||
    change.order !== undefined;
  if (kind !== "task" && (change.done !== undefined || assigns || plans)) {
    return Result.fail("Only a task can be done, assigned or planned.");
  }
  if (
    change.status !== undefined &&
    change.done !== undefined &&
    change.done !== (change.status === "done")
  ) {
    return Result.fail("A task's status and whether it is done must agree.");
  }
  if (change.assignee?.guestId !== undefined && !scope.hasPerson(change.assignee.guestId)) {
    return Result.fail("A task can only be assigned to someone in the room.");
  }
  const pinned = existing === undefined ? change.pinnedTo : existing.pinnedTo;
  if (
    existing === undefined &&
    change.section === true &&
    (kind !== undefined || pinned !== undefined)
  ) {
    return Result.fail("A section is a frame of its own, not a card of another kind.");
  }
  if (existing === undefined && change.meetingId !== undefined && change.section !== true) {
    return Result.fail("Only a section can come from a meeting.");
  }
  if (
    change.locked === true &&
    (existing === undefined ? change.section : existing.section) !== true
  ) {
    return Result.fail("Only a section can be locked.");
  }
  const plain = kind === undefined && pinned === undefined && existing?.section !== true;
  if (
    existing === undefined &&
    (change.shape !== undefined || change.textStyle !== undefined) &&
    (!plain || change.section === true || change.mark !== undefined)
  ) {
    return Result.fail("A shape or plain text is a card of its own, not a card of another kind.");
  }
  if (existing === undefined && change.shape !== undefined && change.textStyle !== undefined) {
    return Result.fail("A card is a shape or plain text, not both.");
  }
  if (
    existing !== undefined &&
    change.textStyle !== undefined &&
    existing.textStyle === undefined
  ) {
    return Result.fail("Only plain text has a text style.");
  }
  if (change.color !== undefined && (kind !== undefined || pinned !== undefined)) {
    return Result.fail("Only a note or a section can have a colour.");
  }
  const framedUrl = existing === undefined ? change.url : existing.url;
  if (
    change.framed === true &&
    (kind !== "link" ||
      image !== undefined ||
      framedUrl === undefined ||
      !isRoomEmbedPersonFrameUrl(framedUrl))
  ) {
    return Result.fail("Only a link card with a public https address can show its page.");
  }
  if (change.anchor !== undefined) {
    if (kind !== "comment") return Result.fail("Only a comment can point at a spot on a slide.");
    if (existing !== undefined && existing.anchor === undefined) {
      return Result.fail("Only a new comment can point at a spot on a slide.");
    }
    if (existing?.anchor !== undefined && existing.anchor.slide !== change.anchor.slide) {
      return Result.fail(ROOM_SLIDE_ANCHOR_STAYS);
    }
  }
  const mentioned = roomMentionsOf(scope, author, change.text, change.mentions, existing?.mentions);
  if (Result.isFailure(mentioned)) return Result.fail(mentioned.failure);
  const mentions = mentioned.success;
  // An artifact's content, a task's answer and a thread box's turns come only from the owner's
  // server, never a change.
  const base: RoomBoardNote =
    (existing === undefined || !changesKind ? existing : asKind(existing, kind)) ??
    ({
      id: change.noteId,
      text: "",
      x: 0,
      y: 0,
      ...(author === null ? {} : { guestId: author }),
      ...(kind === undefined ? {} : { kind }),
      ...(change.url === undefined ? {} : { url: change.url }),
      ...(image === undefined ? {} : { image }),
      ...(change.pinnedTo === undefined ? {} : { pinnedTo: change.pinnedTo }),
      ...(change.pinnedTo === undefined || change.quote === undefined
        ? {}
        : { quote: change.quote }),
      // Only a plain note points into a page.
      ...(change.mark === undefined ||
      kind !== undefined ||
      change.pinnedTo !== undefined ||
      change.section === true
        ? {}
        : { mark: change.mark }),
      ...(kind === "comment" ? { createdAt: at } : {}),
      ...(change.section === true ? { section: true } : {}),
      ...(change.shape === undefined ? {} : { shape: change.shape }),
      ...(change.meetingId === undefined ? {} : { meetingId: change.meetingId }),
      ...(kind === "artifact" && change.slide === true ? { slide: true } : {}),
    } satisfies RoomBoardNote);
  const {
    done: _done,
    status: _status,
    due: _due,
    order: _order,
    priority: _priority,
    assignee: _assignee,
    size: _size,
    color: _color,
    framed: _framed,
    locked: _locked,
    mentions: _mentions,
    anchor: _anchor,
    soleWriter: _soleWriter,
    textStyle: _textStyle,
    ...rest
  } = base;
  // Kept only while every word is the same person's: someone else's edit ends it for good.
  const soleWriter =
    existing === undefined
      ? // Only cards that hold a person's own words: a note, a task, a section, a comment.
        kind !== undefined && kind !== "task" && kind !== "comment"
        ? undefined
        : author === null
          ? {}
          : { guestId: author }
      : change.text === existing.text ||
          (existing.soleWriter !== undefined && (existing.soleWriter.guestId ?? null) === author)
        ? existing.soleWriter
        : undefined;
  // Unticked, a done task goes back to to do; ticked or not, an older client's edit keeps it.
  const status =
    change.status ??
    (change.done === true
      ? "done"
      : change.done === false && base.done === true
        ? "todo"
        : roomTaskStatus(base));
  const due = change.due === undefined ? base.due : change.due;
  const order = change.order ?? base.order;
  const priority = change.priority === undefined ? base.priority : change.priority;
  const assignee = change.assignee === undefined ? base.assignee : change.assignee;
  const size = change.size ?? base.size;
  const color = change.color ?? base.color;
  const framed = change.framed ?? base.framed === true;
  const locked = change.locked ?? base.locked === true;
  const anchor = change.anchor ?? base.anchor;
  const textStyle = change.textStyle ?? base.textStyle;
  // A card edited since a prompt carried it goes with the next one again.
  const edited =
    existing !== undefined &&
    (change.text !== existing.text || status !== roomTaskStatus(existing));
  const next: RoomBoardNote = {
    ...rest,
    ...(edited ? { editedAt: at, editedBy: author } : {}),
    text: change.text,
    x: change.x,
    y: change.y,
    ...(status === "done" ? { done: true } : {}),
    ...(status === "doing" ? { status } : {}),
    ...(due === undefined || due === null ? {} : { due }),
    ...(order === undefined ? {} : { order }),
    ...(priority === undefined || priority === null ? {} : { priority }),
    ...(assignee === undefined || assignee === null ? {} : { assignee }),
    ...(size === undefined ? {} : { size }),
    ...(color === undefined ? {} : { color }),
    ...(framed ? { framed: true } : {}),
    ...(locked ? { locked: true } : {}),
    ...(mentions.length === 0 ? {} : { mentions }),
    ...(anchor === undefined ? {} : { anchor }),
    ...(textStyle === undefined ? {} : { textStyle }),
    ...(soleWriter === undefined ? {} : { soleWriter }),
  };
  // Moving or resizing a card is not changing it, for whoever catches up on the board later.
  return Result.succeed(
    existing !== undefined && sameContent(existing, next)
      ? next
      : { ...next, changed: { at, ...(author === null ? {} : { guestId: author }) } },
  );
}

const sameSize = (left: RoomBoardSize | undefined, right: RoomBoardSize | undefined) =>
  left?.w === right?.w && left?.h === right?.h;

const sameContent = (left: RoomBoardNote, right: RoomBoardNote) =>
  left.text === right.text &&
  left.done === right.done &&
  left.status === right.status &&
  left.due === right.due &&
  left.priority === right.priority &&
  left.assignee?.guestId === right.assignee?.guestId &&
  (left.assignee === undefined) === (right.assignee === undefined) &&
  left.color === right.color &&
  sameTextStyle(left.textStyle, right.textStyle) &&
  sameMentions(left.mentions, right.mentions);

const sameTextStyle = (
  left: RoomBoardNote["textStyle"],
  right: RoomBoardNote["textStyle"],
): boolean =>
  left?.size === right?.size && left?.bold === right?.bold && left?.color === right?.color;

const REMOVED_KEPT_MS = 24 * 60 * 60 * 1000;
type RemovedEntry = NonNullable<RoomBoard["removed"]>[number];
const removedLongAgo = (entry: RemovedEntry, at: string) =>
  Date.parse(at) - Date.parse(entry.at) > REMOVED_KEPT_MS;

/**
 * A card removed lately that a `note.put` of its id brings back: a comment thread whole, another
 * card's reactions.
 */
const removedNote = (board: RoomBoard, noteId: string, at: string) => {
  const entry = board.removed?.find((candidate) => candidate.note.id === noteId);
  return entry === undefined || removedLongAgo(entry, at) ? undefined : entry.note;
};

/** What the board keeps of a removed card for undo: a comment thread whole, another's reactions. */
function removedRecord(note: RoomBoardNote): RoomBoardNote | undefined {
  if (note.kind === "comment") return note;
  if (note.reactions === undefined || note.reactions.length === 0) return undefined;
  return {
    id: note.id,
    text: "",
    x: note.x,
    y: note.y,
    ...(note.kind === undefined ? {} : { kind: note.kind }),
    ...(note.guestId === undefined ? {} : { guestId: note.guestId }),
    reactions: note.reactions,
  };
}

/**
 * The removed list with `entry` added, within its slots. A comment holds replies no change can send
 * again, so reactions only ever push out reactions; a comment pushes out the oldest reactions first.
 */
function removedWith(
  removed: ReadonlyArray<RemovedEntry>,
  entry: RemovedEntry,
): ReadonlyArray<RemovedEntry> {
  if (removed.length < ROOM_BOARD_REMOVED_MAX) return [...removed, entry];
  const reactions = removed.findIndex((candidate) => candidate.note.kind !== "comment");
  if (reactions === -1)
    return entry.note.kind === "comment" ? [...removed.slice(1), entry] : removed;
  return [...removed.slice(0, reactions), ...removed.slice(reactions + 1), entry];
}

const withRemoved = (board: RoomBoard, removed: ReadonlyArray<RemovedEntry>): RoomBoard => {
  if (removed.length > 0) return { ...board, removed };
  if (board.removed === undefined) return board;
  const { removed: _gone, ...rest } = board;
  return rest;
};

// Like a card's place, its order in a Plan column is not what it says.
const sameNote = (left: RoomBoardNote, right: RoomBoardNote) =>
  sameContent(left, right) &&
  left.x === right.x &&
  left.y === right.y &&
  left.order === right.order &&
  left.framed === right.framed &&
  left.locked === right.locked &&
  sameSize(left.size, right.size) &&
  sameAnchor(left.anchor, right.anchor);

const sameAnchor = (left: RoomSlideAnchor | undefined, right: RoomSlideAnchor | undefined) =>
  left?.x === right?.x &&
  left?.y === right?.y &&
  left?.el?.i === right?.el?.i &&
  left?.el?.key === right?.el?.key;

/**
 * Which Plan column a task is in: done when ticked, whatever else it says, so a card an older
 * client or an agent ticked is done; in progress once started; else to do.
 */
export const roomTaskStatus = (note: Pick<RoomBoardNote, "done" | "status">): RoomTaskStatus =>
  note.done === true ? "done" : note.status === "doing" ? "doing" : "todo";

/**
 * Whether `person` (null for the room's owner) may remove a card or rename a thread box: the owner
 * and whoever added it. Anyone in the room moves, sizes, connects and edits the rest.
 */
export const isRoomCardOwnedBy = (note: Pick<RoomBoardNote, "guestId">, person: string | null) =>
  person === null || (note.guestId ?? null) === person;

/** Whether a card is a slide: an artifact added as one, or one whose page is a slide. */
const isRoomSlideNote = (note: Pick<RoomBoardNote, "kind" | "slide" | "artifact">) =>
  note.kind === "artifact" &&
  (note.slide === true || (note.artifact !== undefined && isRoomSlidePage(note.artifact.body)));

/**
 * What a board's limits count: its cards other than slides, the artifacts among them (pages), its
 * slides, and the characters its artifacts show and keep from the versions they replaced.
 */
export function roomBoardUsage(board: Pick<RoomBoard, "notes">) {
  let cards = 0;
  let pages = 0;
  let slides = 0;
  let shown = 0;
  let replaced = 0;
  for (const note of board.notes) {
    if (isRoomSlideNote(note)) slides++;
    else {
      cards++;
      if (note.kind === "artifact") pages++;
    }
    shown += note.artifact?.body.length ?? 0;
    replaced += note.artifact?.previous?.body.length ?? 0;
  }
  return { cards, pages, slides, shown, replaced };
}

/**
 * `next`, in which only card `noteId`'s artifact changed from `board`, or why the board does not
 * take it. With no room to keep the version it replaced as well, that version is let go.
 */
export function roomArtifactChangeWithinLimits(
  board: RoomBoard,
  next: RoomBoard,
  noteId: string,
  maxCards = ROOM_BOARD_MAX_NOTES,
): Result.Result<RoomBoard, string> {
  const before = roomBoardUsage(board);
  const after = roomBoardUsage(next);
  if (after.slides > before.slides && after.slides > ROOM_BOARD_MAX_SLIDES) {
    return Result.fail(ROOM_BOARD_SLIDES_FULL);
  }
  if (after.pages > before.pages && after.pages > ROOM_BOARD_MAX_ARTIFACTS) {
    return Result.fail(ROOM_BOARD_PAGES_FULL);
  }
  if (after.cards > before.cards && after.cards > maxCards) {
    return Result.fail(ROOM_BOARD_FULL);
  }
  if (after.shown > before.shown && after.shown > ROOM_BOARD_MAX_ARTIFACT_TOTAL) {
    return Result.fail(ROOM_BOARD_ARTIFACTS_FULL);
  }
  if (after.replaced <= before.replaced || after.replaced <= ROOM_BOARD_MAX_ARTIFACT_TOTAL) {
    return Result.succeed(next);
  }
  return Result.succeed({
    ...next,
    notes: next.notes.map((note) => {
      if (note.id !== noteId || note.artifact?.previous === undefined) return note;
      const { previous: _previous, ...shown } = note.artifact;
      return { ...note, artifact: shown };
    }),
  });
}

/**
 * Whether `person` (null for the room's owner) may swap an artifact with the version it replaced:
 * the owner, whoever added the card, and whoever asked for or whose agent wrote either version.
 */
export function canRestoreRoomArtifact(
  note: Pick<RoomBoardNote, "guestId" | "artifact">,
  person: GuestId | null,
): boolean {
  if (isRoomCardOwnedBy(note, person)) return true;
  return [note.artifact, note.artifact?.previous].some(
    (version) => version?.guestId === person || version?.askedBy === person,
  );
}

/**
 * The artifact a card shows and every write to it reaches: the card itself, or for a live view
 * the artifact it follows, through any views between. Undefined for any other card, and for a
 * view whose source is gone.
 */
export function roomArtifactSource(
  board: RoomBoard | undefined,
  noteId: string | undefined,
): RoomBoardNote | undefined {
  const find = (id: string | undefined) => board?.notes.find((note) => note.id === id);
  const seen = new Set<string>();
  let note = find(noteId);
  while (note?.kind === "artifact" && note.viewOf !== undefined && !seen.has(note.id)) {
    seen.add(note.id);
    note = find(note.viewOf);
  }
  return note?.kind === "artifact" && note.viewOf === undefined ? note : undefined;
}

const withNote = (board: RoomBoard, note: RoomBoardNote, next: RoomBoardNote): RoomBoard => ({
  ...board,
  notes: board.notes.map((other) => (other === note ? next : other)),
});

const agentCardState = (note: RoomBoardNote): RoomBoardAgentCardState => ({
  text: note.text,
  x: note.x,
  y: note.y,
  ...(note.done === true ? { done: true } : {}),
  ...(note.size === undefined ? {} : { size: note.size }),
  ...(note.kind === undefined ? {} : { kind: note.kind }),
  ...(note.section === true ? { section: true as const } : {}),
  ...taskPlanOf(note),
});

/** A task's plan as a card state keeps it: status (in progress only), due, priority, assignee. */
const taskPlanOf = (note: Pick<RoomBoardNote, "status" | "due" | "priority" | "assignee">) => ({
  ...(note.status === undefined ? {} : { status: note.status }),
  ...(note.due === undefined ? {} : { due: note.due }),
  ...(note.priority === undefined ? {} : { priority: note.priority }),
  ...(note.assignee === undefined ? {} : { assignee: note.assignee }),
});

const isInState = (note: RoomBoardNote, state: RoomBoardAgentCardState) =>
  note.text === state.text &&
  note.x === state.x &&
  note.y === state.y &&
  (note.done === true) === (state.done === true) &&
  note.status === state.status &&
  note.due === state.due &&
  note.priority === state.priority &&
  (note.assignee === undefined) === (state.assignee === undefined) &&
  note.assignee?.guestId === state.assignee?.guestId &&
  sameSize(note.size, state.size);

/** A card whose text an agent wrote or changed: no one person wrote all of it by hand. */
function withoutSoleWriter<Note extends Pick<RoomBoardNote, "soleWriter">>(
  note: Note,
): Omit<Note, "soleWriter"> {
  const { soleWriter: _soleWriter, ...rest } = note;
  return rest;
}

/**
 * The board after a change a thread box's agent made as `author` (null for the owner, or the guest
 * whose own machine runs it): a note it added marked as its own, and its turn's record of what it
 * found and left, which undoing the turn goes by.
 */
export function roomBoardWithAgentChange(
  before: RoomBoard,
  after: RoomBoard,
  change: RoomBoardChange,
  agent: RoomBoardAgentMark,
  at: string,
  author: GuestId | null = null,
): RoomBoard {
  if (after === before) return after;
  const previous =
    change.type === "note.put" ? before.notes.find((note) => note.id === change.noteId) : undefined;
  const board =
    change.type === "artifact.write"
      ? roomBoardWithAgentVersion(before, after, change.noteId, agent, author)
      : change.type === "note.put"
        ? {
            ...after,
            notes: after.notes.map((note) =>
              note.id !== change.noteId
                ? note
                : previous === undefined
                  ? { ...withoutSoleWriter(note), agent }
                  : note.text === previous.text
                    ? note
                    : withoutSoleWriter(note),
            ),
          }
        : after;
  if (agent.turnId === undefined) return board;
  const turns = board.agentTurns ?? [];
  const known = turns.find((turn) => turn.id === agent.turnId);
  // Work after an undo starts the record again: what was undone stays taken back.
  const kept = known?.undone === true ? undefined : known;
  let cards = kept?.cards ?? [];
  let edges = kept?.edges ?? [];
  let unlinked = kept?.unlinked ?? [];
  let pages = kept?.pages ?? [];
  let removed = kept?.removed ?? [];
  const addedNow = (id: string) =>
    cards.some((card) => card.id === id && card.before === undefined);
  if (change.type === "note.put") {
    const note = board.notes.find((candidate) => candidate.id === change.noteId);
    if (note === undefined) return board;
    const step = cards.find((card) => card.id === note.id);
    if (step !== undefined) {
      cards = cards.map((card) =>
        card === step ? { ...card, after: agentCardState(note) } : card,
      );
    } else if (cards.length < ROOM_BOARD_AGENT_TURN_MAX_CARDS) {
      cards = [
        ...cards,
        {
          id: note.id,
          ...(previous === undefined ? {} : { before: agentCardState(previous) }),
          after: agentCardState(note),
        },
      ];
    }
  } else if (change.type === "edge.put") {
    const drawn = board.edges?.find((edge) => edge.id === change.edgeId);
    if (drawn === undefined || before.edges?.some((edge) => edge.id === drawn.id) === true) {
      return board;
    }
    if (edges.length < ROOM_BOARD_MAX_EDGES) {
      edges = [...edges, { id: drawn.id, from: drawn.from, to: drawn.to }];
    }
  } else if (change.type === "edge.remove") {
    const gone = before.edges?.find((edge) => edge.id === change.edgeId);
    if (gone === undefined) return board;
    // A line it drew and took away again is nothing to undo.
    if (edges.some((edge) => edge.id === gone.id)) {
      edges = edges.filter((edge) => edge.id !== gone.id);
    } else if (unlinked.length < ROOM_BOARD_MAX_EDGES) unlinked = [...unlinked, lineAsDrawn(gone)];
  } else if (change.type === "artifact.write") {
    const source = roomArtifactSource(board, change.noteId);
    if (source === undefined) return board;
    if (!addedNow(source.id) && !pages.some((page) => page.id === source.id)) {
      const replaced = roomArtifactSource(before, change.noteId)?.artifact;
      pages = [
        ...pages,
        {
          id: source.id,
          ...(replaced === undefined ? {} : { was: roomArtifactVersionStamp(replaced) }),
        },
      ];
    }
  } else if (change.type === "note.remove") {
    const gone = before.notes.find((note) => note.id === change.noteId);
    if (gone === undefined) return board;
    const step = cards.find((card) => card.id === gone.id);
    cards = cards.filter((card) => card !== step);
    pages = pages.filter((page) => page.id !== gone.id);
    const ref = roomBoardNoteRef(gone.id);
    edges = edges.filter((edge) => edge.from !== ref && edge.to !== ref);
    // A card it added and deleted again is nothing to undo.
    if (
      (step === undefined || step.before !== undefined) &&
      removed.length < ROOM_BOARD_AGENT_MAX_DELETES
    ) {
      // It comes back where the turn found it, with the page it had, not the versions before.
      const found =
        step?.before === undefined
          ? gone
          : {
              ...gone,
              x: step.before.x,
              y: step.before.y,
              ...(step.before.size === undefined ? {} : { size: step.before.size }),
            };
      removed = [...removed, keptSlide(found, before.edges ?? [])];
    }
  } else {
    return board;
  }
  // More work after an undo makes the turn one to undo again.
  const turn: RoomBoardAgentTurn = {
    id: agent.turnId,
    boxId: agent.boxId,
    ...(agent.model === undefined ? {} : { model: agent.model }),
    ...(agent.askedBy === undefined ? {} : { askedBy: agent.askedBy }),
    ...(author === null ? {} : { guestId: author }),
    at,
    cards,
    ...(edges.length === 0 ? {} : { edges }),
    ...(unlinked.length === 0 ? {} : { unlinked }),
    ...(pages.length === 0 ? {} : { pages }),
    ...(removed.length === 0 ? {} : { removed }),
  };
  return withAgentTurnsKept(board, [...turns.filter((other) => other !== known), turn]);
}

/**
 * The board keeping its last agent turns of `turns`. A slide deleted in a turn that goes can no
 * longer come back. Its comments stay with their lines, left of it and clear of every slide, and
 * keep their pin naming it: like any comment on a slide, they reach no agent until someone sends
 * them.
 */
function withAgentTurnsKept(board: RoomBoard, turns: ReadonlyArray<RoomBoardAgentTurn>): RoomBoard {
  const kept = turns.slice(-ROOM_BOARD_AGENT_TURNS_MAX);
  const stillKept = new Set(kept.flatMap((turn) => (turn.removed ?? []).map((entry) => entry.id)));
  const onBoard = new Set(board.notes.map((note) => note.id));
  const gone = new Map<string, RoomBoardNote>();
  for (const turn of turns.slice(0, -ROOM_BOARD_AGENT_TURNS_MAX)) {
    for (const entry of turn.removed ?? []) {
      if (entry.note !== undefined && !stillKept.has(entry.id) && !onBoard.has(entry.id)) {
        gone.set(entry.id, entry.note);
      }
    }
  }
  const slideOf = (note: RoomBoardNote) =>
    note.kind === "comment" && note.anchor !== undefined ? gone.get(note.anchor.slide) : undefined;
  if (!board.notes.some((note) => slideOf(note) !== undefined)) {
    return { ...board, agentTurns: kept };
  }
  const clear = board.notes.filter((note) => isSlideCard(board, note));
  const notes = board.notes.map((note) => {
    const slide = slideOf(note);
    if (slide === undefined) return note;
    const size = roomBoardNoteSize(note);
    let x = slide.x - size.w - 24;
    for (;;) {
      const inWay = clear.find(
        (other) =>
          x < other.x + roomBoardNoteSize(other).w &&
          other.x < x + size.w &&
          slide.y < other.y + roomBoardNoteSize(other).h &&
          other.y < slide.y + size.h,
      );
      if (inWay === undefined) break;
      x = inWay.x - size.w - 24;
    }
    // Inside the board's limits, or the board no longer loads.
    const limit = (at: number, span: number) =>
      Math.min(ROOM_BOARD_MAX_COORDINATE - span, Math.max(-ROOM_BOARD_MAX_COORDINATE, at));
    const moved = { ...note, x: limit(x, size.w), y: limit(slide.y, size.h) };
    clear.push(moved);
    return moved;
  });
  return { ...board, notes, agentTurns: kept };
}

/** A line as drawing it by hand makes it: without the marks of what was sent along it. */
function lineAsDrawn(edge: RoomBoardEdge): RoomBoardEdge {
  const {
    sentAt: _sentAt,
    sentFor: _sentFor,
    sentCards: _sentCards,
    doneAt: _doneAt,
    doneFor: _doneFor,
    doneCards: _doneCards,
    ...line
  } = edge;
  return line;
}

const textHash = (text: string, seed: number) => {
  let value = seed;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return value.toString(36);
};

/** A short hash of a text, the same on every host. */
export const roomTextHash = (text: string): string =>
  `${textHash(text, 0x811c9dc5)}${textHash(text, 0x2f5bea)}`;

/** Names one version of a page: who wrote it, when, and what it says. */
const roomArtifactVersionStamp = (version: RoomArtifactContent): string =>
  roomTextHash(
    [
      version.updatedAt,
      version.turnId,
      version.byHand === true ? "hand" : "",
      version.guestId ?? "",
      version.boxId ?? "",
      version.body,
    ].join("\n"),
  );

/** Whether the turn's agent wrote `version` of a page in that turn, not a person by hand. */
const isTurnsPage = (version: RoomArtifactContent | undefined, turn: RoomBoardAgentTurn) =>
  version !== undefined &&
  version.byHand !== true &&
  version.turnId === turn.id &&
  version.boxId === turn.boxId;

/**
 * The board once an agent wrote an artifact's page with a board tool: the version is its agent's,
 * as a reply's is, not a person's by hand. A second write in the same turn keeps the version from
 * before the turn as the one to go back to.
 */
function roomBoardWithAgentVersion(
  before: RoomBoard,
  after: RoomBoard,
  noteId: string,
  agent: RoomBoardAgentMark,
  author: GuestId | null,
): RoomBoard {
  const note = roomArtifactSource(after, noteId);
  const written = note?.artifact;
  if (note === undefined || written === undefined) return after;
  const replaced = roomArtifactSource(before, noteId)?.artifact;
  const sameTurn =
    agent.turnId !== undefined &&
    replaced?.byHand !== true &&
    replaced?.turnId === agent.turnId &&
    replaced.boxId === agent.boxId &&
    replaced.guestId === (author ?? undefined);
  const { byHand: _byHand, guestId: _guestId, previous, ...page } = written;
  // No previous: the board had no room to keep one.
  const kept = sameTurn && previous !== undefined ? replaced.previous : previous;
  const version: RoomArtifactContent = {
    ...page,
    ...(author === null ? {} : { guestId: author }),
    ...(author === null && agent.askedBy !== undefined ? { askedBy: agent.askedBy } : {}),
    ...(agent.turnId === undefined ? {} : { turnId: agent.turnId }),
    boxId: agent.boxId,
    ...(agent.model === undefined ? {} : { model: agent.model }),
    ...(kept === undefined ? {} : { previous: kept }),
  };
  return withNote(after, note, { ...note, artifact: version });
}

/** Whether `person` (null for the room's owner) may undo or redo an agent's turn. */
export const canUndoRoomAgentTurn = (
  turn: Pick<RoomBoardAgentTurn, "askedBy">,
  person: GuestId | null,
) => person === null || turn.askedBy === person;

/** A card put back to how an agent's turn found or left it, signed as `author`'s change. */
function noteInState(
  note: RoomBoardNote,
  state: RoomBoardAgentCardState,
  author: GuestId | null,
  at: string,
): RoomBoardNote {
  const {
    done: _done,
    size: _size,
    status: _status,
    due: _due,
    priority: _priority,
    assignee: _assignee,
    ...kept
  } = note;
  // Text put back is not text its person typed again.
  const rest = note.text === state.text ? kept : withoutSoleWriter(kept);
  const edited =
    note.text !== state.text ||
    (note.done === true) !== (state.done === true) ||
    note.status !== state.status;
  return {
    ...rest,
    text: state.text,
    x: state.x,
    y: state.y,
    ...(state.done === true ? { done: true } : {}),
    ...taskPlanOf(state),
    ...(state.size === undefined ? {} : { size: state.size }),
    ...(edited
      ? {
          editedAt: at,
          editedBy: author,
          changed: { at, ...(author === null ? {} : { guestId: author }) },
        }
      : {}),
  };
}

/** Whether putting a locked section back in this state would move or resize it. */
const movesLocked = (note: RoomBoardNote, state: Pick<RoomBoardNote, "x" | "y" | "size">) =>
  note.locked === true &&
  (state.x !== note.x || state.y !== note.y || !sameSize(state.size, note.size));

/** Why taking back, or doing again, an agent's turn would leave part of it as it is. */
export type RoomBoardAgentTurnTear =
  | "changed"
  | "no-copy"
  | "no-room"
  | "no-keep"
  | "deck"
  | "theirs"
  | "line"
  | "last";

/** What taking back (`undone`) or doing again an agent's turn does to the board. */
export interface RoomBoardAgentTurnOutcome {
  readonly board: RoomBoard;
  /** Cards it added that stay, because someone took them up since. */
  readonly left: ReadonlyArray<string>;
  /** What it cannot take back or do again, and why: a turn with any is left whole. */
  readonly torn: ReadonlyArray<{ readonly id: string; readonly why: RoomBoardAgentTurnTear }>;
  /** Lines put back without their pin: only the person of the box they lead to pins them. */
  readonly unpinned: ReadonlyArray<RoomBoardEdge>;
  /** Lines not put back, because drawing them now is not allowed, and why. */
  readonly unlined: ReadonlyArray<{ readonly edge: RoomBoardEdge; readonly why: string }>;
  /** The turn's record after it: undone or not, and the deleted slides it keeps. */
  readonly record: RoomBoardAgentTurn;
}

/**
 * Lines put back on the board by `author`, as drawing and pinning them by hand now would be: one
 * that may not be drawn stays off, and a pin into someone else's agent is dropped.
 */
function withLinesBack(
  board: RoomBoard,
  scope: RoomBoardScope,
  lines: ReadonlyArray<RoomBoardEdge>,
  author: GuestId | null,
  unpinned: Array<RoomBoardEdge>,
  unlined: Array<{ readonly edge: RoomBoardEdge; readonly why: string }>,
): RoomBoard {
  const edges = [...(board.edges ?? [])];
  for (const line of lines) {
    if (
      edges.some((edge) => edge.id === line.id || (edge.from === line.from && edge.to === line.to))
    ) {
      continue;
    }
    const now = { ...board, edges };
    const why = edgePutRefusal(now, scope, line.from, line.to);
    if (why !== undefined) {
      unlined.push({ edge: line, why });
      continue;
    }
    let put = line;
    if (line.pinned === true && reachesSomeoneElsesBox(now, line, author)) {
      const { pinned: _pinned, ...rest } = line;
      put = rest;
      unpinned.push(rest);
    }
    edges.push(put);
  }
  return edges.length === (board.edges?.length ?? 0) ? board : { ...board, edges };
}

/**
 * Deleted cards put back by `person` as they were kept, at their old places, with those of `lines`
 * that touch them and can be drawn again by `withLinesBack`'s rules. A card already on the board
 * stays as it is; one past the board's limits stays off, counted in `full`.
 */
export function roomBoardWithCardsBack(
  board: RoomBoard,
  scope: RoomBoardScope,
  person: GuestId | null,
  cards: ReadonlyArray<RoomBoardNote>,
  lines: ReadonlyArray<RoomBoardEdge>,
  maxCards = ROOM_BOARD_MAX_NOTES,
): {
  readonly board: RoomBoard;
  readonly back: ReadonlyArray<string>;
  readonly full: number;
  readonly lines: number;
} {
  let next = board;
  const back: Array<string> = [];
  let full = 0;
  for (const card of cards) {
    if (next.notes.some((note) => note.id === card.id)) continue;
    const added = roomArtifactChangeWithinLimits(
      next,
      { ...next, notes: [...next.notes, card] },
      card.id,
      maxCards,
    );
    if (Result.isFailure(added)) full++;
    else {
      next = added.success;
      back.push(card.id);
    }
  }
  const refs = new Set(back.map(roomBoardNoteRef));
  const ids = new Set(back);
  // Undo's own record of these cards is spent: they are back.
  if (next.removed?.some((entry) => ids.has(entry.note.id)) === true) {
    next = withRemoved(
      next,
      next.removed.filter((entry) => !ids.has(entry.note.id)),
    );
  }
  const drawn = next.edges?.length ?? 0;
  next = withLinesBack(
    next,
    scope,
    lines.filter((line) => refs.has(line.from) || refs.has(line.to)),
    person,
    [],
    [],
  );
  return { board: next, back, full, lines: (next.edges?.length ?? 0) - drawn };
}

/** An artifact's page swapped with the version it replaced, as `artifact.restore` does. */
function withPageSwapped(board: RoomBoard, note: RoomBoardNote): RoomBoard {
  const current = note.artifact;
  if (current?.previous === undefined) return board;
  const { previous, ...shown } = current;
  return withNote(board, note, { ...note, artifact: { ...previous, previous: shown } });
}

const isSlideCard = (board: RoomBoard, note: RoomBoardNote) =>
  note.kind === "artifact" &&
  note.pinnedTo === undefined &&
  isRoomSlidePage(roomArtifactSource(board, note.id)?.artifact?.body ?? "");

/** The deck a slide reads in: the innermost section holding its middle, or "" outside every one. */
function deckKeyOf(board: RoomBoard, note: RoomBoardNote): string {
  const size = roomBoardNoteSize(note);
  const x = note.x + size.w / 2;
  const y = note.y + size.h / 2;
  let inner: RoomBoardNote | undefined;
  for (const section of board.notes) {
    if (section.section !== true || section.id === note.id) continue;
    const area = roomBoardNoteSize(section);
    if (x < section.x || x > section.x + area.w || y < section.y || y > section.y + area.h)
      continue;
    const best = inner === undefined ? undefined : roomBoardNoteSize(inner);
    if (best === undefined || area.w * area.h < best.w * best.h) inner = section;
  }
  return inner?.id ?? "";
}

/** Whether `note` reads after `than` in a deck: on a lower row, or further right on its row. */
function readsAfter(note: RoomBoardNote, than: RoomBoardNote): boolean {
  const a = roomBoardNoteSize(note);
  const b = roomBoardNoteSize(than);
  const below = note.y + a.h / 2 - (than.y + b.h / 2);
  return Math.abs(below) <= Math.min(a.h, b.h) / 2 ? note.x > than.x : below > 0;
}

/**
 * The slides an undo (`undone`) or redo of `turn`, which made `after` from `before`, would leave
 * badly placed. A whole turn undone or done again brings back a state the board had, so only what
 * changed since makes any; an undo of part of a turn never moves a slide (`roomBoardAgentTurnDeck`).
 */
function deckFaults(
  before: RoomBoard,
  after: RoomBoard,
  turn: RoomBoardAgentTurn,
  undone: boolean,
): ReadonlyArray<string> {
  const was = before.notes.filter((note) => isSlideCard(before, note));
  const now = after.notes.filter((note) => isSlideCard(after, note));
  const ids = new Set(roomBoardAgentTurnCards(turn));
  if (!now.some((note) => ids.has(note.id)) && !was.some((note) => ids.has(note.id))) return [];
  const faults = new Set<string>();
  const overlapping = (slides: ReadonlyArray<RoomBoardNote>) => {
    const pairs = new Map<string, readonly [string, string]>();
    for (const [index, one] of slides.entries()) {
      const a = roomBoardNoteSize(one);
      for (const other of slides.slice(index + 1)) {
        const b = roomBoardNoteSize(other);
        if (
          one.x < other.x + b.w &&
          other.x < one.x + a.w &&
          one.y < other.y + b.h &&
          other.y < one.y + a.h
        ) {
          pairs.set([one.id, other.id].sort().join(" "), [one.id, other.id]);
        }
      }
    }
    return pairs;
  };
  // Two slides on one spot that were not before, unless the turn itself left them so: where the
  // record puts each slide in the state the change brings back.
  const recorded = new Map<string, { readonly x: number; readonly y: number }>();
  for (const step of turn.cards) {
    const state = undone ? step.before : step.after;
    if (state !== undefined) recorded.set(step.id, state);
  }
  if (undone)
    for (const entry of turn.removed ?? []) if (entry.note) recorded.set(entry.id, entry.note);
  const asRecorded = (id: string) => {
    const note = now.find((one) => one.id === id);
    const place = recorded.get(id);
    return note !== undefined && place !== undefined && note.x === place.x && note.y === place.y;
  };
  const overlappedBefore = overlapping(was);
  for (const [key, pair] of overlapping(now)) {
    if (overlappedBefore.has(key) || !(ids.has(pair[0]) || ids.has(pair[1]))) continue;
    if (asRecorded(pair[0]) && asRecorded(pair[1])) continue;
    for (const id of pair) faults.add(id);
  }
  // A slide it takes off the board leaves none after it in its deck that the record does not
  // name: the turn moved every later slide, so such a one came since and would sit beyond a gap.
  // Slides outside every section are no deck: taking one away moves no other.
  const stays = new Set(now.map((note) => note.id));
  for (const gone of was) {
    if (stays.has(gone.id)) continue;
    const deck = deckKeyOf(before, gone);
    if (deck === "") continue;
    for (const other of was) {
      if (ids.has(other.id) || !stays.has(other.id)) continue;
      if (deckKeyOf(before, other) === deck && readsAfter(other, gone)) faults.add(other.id);
    }
  }
  return [...faults];
}

type RoomBoardKeptSlide = NonNullable<RoomBoardAgentTurn["removed"]>[number];

/** A deleted slide as a turn keeps it: its page without the versions before, its lines as drawn. */
function keptSlide(note: RoomBoardNote, edges: ReadonlyArray<RoomBoardEdge>): RoomBoardKeptSlide {
  const ref = roomBoardNoteRef(note.id);
  let artifact = note.artifact;
  if (artifact?.previous !== undefined) {
    const { previous: _previous, ...page } = artifact;
    artifact = page;
  }
  const lines = edges.filter((edge) => edge.from === ref || edge.to === ref).map(lineAsDrawn);
  return {
    id: note.id,
    note: { ...note, ...(artifact === undefined ? {} : { artifact }) },
    ...(lines.length === 0 ? {} : { edges: lines }),
  };
}

const pageStampOf = (board: RoomBoard, id: string) =>
  roomTextHash(roomArtifactSource(board, id)?.artifact?.body ?? "");

/** The characters, as stored, of the deleted slides these turns keep for undo. */
const keptLengthOf = (turns: ReadonlyArray<RoomBoardAgentTurn>): number =>
  turns.reduce(
    (total, turn) => total + (turn.removed === undefined ? 0 : JSON.stringify(turn.removed).length),
    0,
  );

/** Whose agent made a turn: its box's person, or the turn's own once the box is gone. */
const turnPerson = (board: RoomBoard, turn: RoomBoardAgentTurn) =>
  board.notes.some((note) => note.id === turn.boxId)
    ? roomBoxPerson(board, turn.boxId)
    : (turn.guestId ?? null);

/**
 * Whether a card, or the page it shows, goes to the agent of someone other than the person of the
 * turn's box: an agent never changes or deletes such a card, so doing its turn again does not.
 */
const goesToOthers = (board: RoomBoard, turn: RoomBoardAgentTurn, id: string) => {
  const person = turnPerson(board, turn);
  const source = roomArtifactSource(board, id);
  return [id, ...(source === undefined ? [] : [source.id])].some((one) =>
    [...roomBoxesReachedFrom(board, roomBoardNoteRef(one))].some(
      (boxId) => boxId !== turn.boxId && roomBoxPerson(board, boxId) !== person,
    ),
  );
};

/**
 * The board with an agent's turn, or part of one, taken back (`undone`) or done again by
 * `author`; what that cannot do and why; and the turn's record after it. Its own lines go unless
 * pinned; lines it removed come back as `author` could draw them now. Done again, it passes the
 * checks the agent's own tools would make now.
 */
export function roomBoardAfterAgentTurn(
  board: RoomBoard,
  scope: RoomBoardScope,
  turn: RoomBoardAgentTurn,
  undone: boolean,
  author: GuestId | null,
  at: string,
  maxCards = ROOM_BOARD_MAX_NOTES,
): RoomBoardAgentTurnOutcome {
  const left: Array<string> = [];
  const torn: Array<{ readonly id: string; readonly why: RoomBoardAgentTurnTear }> = [];
  const unpinned: Array<RoomBoardEdge> = [];
  const unlined: Array<{ readonly edge: RoomBoardEdge; readonly why: string }> = [];
  const tear = (id: string, why: RoomBoardAgentTurnTear) => torn.push({ id, why });
  let next = board;
  let kept: Array<RoomBoardKeptSlide> = [];
  if (undone) {
    // Its lines first, so a line still on a card it added is someone else's.
    for (const drawn of turn.edges ?? []) {
      const edge = next.edges?.find((candidate) => candidate.id === drawn.id);
      if (edge !== undefined && edge.pinned !== true) {
        next = roomBoardWithEdges(next, (other) => other !== edge);
      }
    }
    for (const step of [...turn.cards].reverse()) {
      const note = next.notes.find((candidate) => candidate.id === step.id);
      if (note === undefined) continue;
      const ref = roomBoardNoteRef(note.id);
      const stays =
        !isInState(note, step.after) ||
        (step.before === undefined ? note.locked === true : movesLocked(note, step.before)) ||
        (step.before === undefined &&
          (note.reactions !== undefined ||
            note.color !== undefined ||
            (note.artifact !== undefined && note.artifact.turnId !== turn.id) ||
            next.edges?.some((edge) => edge.from === ref || edge.to === ref) === true));
      if (stays && step.before !== undefined) tear(note.id, "changed");
      else if (stays) left.push(note.id);
      else if (step.before !== undefined) {
        next = withNote(next, note, noteInState(note, step.before, author, at));
      } else next = { ...next, notes: next.notes.filter((other) => other !== note) };
    }
    // Slides it deleted come back once the slides that closed the gap went back.
    for (const gone of [...(turn.removed ?? [])].reverse()) {
      if (next.notes.some((note) => note.id === gone.id)) continue;
      if (gone.note === undefined) {
        tear(gone.id, "no-copy");
        continue;
      }
      const back = roomArtifactChangeWithinLimits(
        next,
        {
          ...next,
          notes: [
            ...next.notes,
            { ...gone.note, changed: { at, ...(author === null ? {} : { guestId: author }) } },
          ],
        },
        gone.id,
        maxCards,
      );
      if (Result.isFailure(back)) {
        tear(gone.id, "no-room");
        continue;
      }
      next = withLinesBack(back.success, scope, gone.edges ?? [], author, unpinned, unlined);
    }
    // Back on the board, a slide needs no copy kept: a redo deletes it again only as it is.
    kept = (turn.removed ?? []).map((gone) => {
      const note = next.notes.find((candidate) => candidate.id === gone.id);
      return note === undefined
        ? gone
        : { id: gone.id, back: { x: note.x, y: note.y, page: pageStampOf(next, gone.id) } };
    });
    next = withLinesBack(next, scope, turn.unlinked ?? [], author, unpinned, unlined);
    for (const page of turn.pages ?? []) {
      const note = roomArtifactSource(next, page.id);
      if (note === undefined) continue;
      const earlier = note.artifact?.previous;
      if (!isTurnsPage(note.artifact, turn)) tear(page.id, "changed");
      // A page it wrote into an empty artifact goes, leaving it empty as it was.
      else if (page.was === undefined) {
        const { artifact: _written, ...empty } = note;
        next = withNote(next, note, empty);
      }
      // Only the version it replaced: never one undone since, or one someone restored over.
      else if (earlier === undefined || roomArtifactVersionStamp(earlier) !== page.was) {
        tear(page.id, "no-copy");
      } else next = withPageSwapped(next, note);
    }
  } else {
    for (const step of turn.cards) {
      const note = next.notes.find((candidate) => candidate.id === step.id);
      if (step.before !== undefined) {
        if (note === undefined) continue;
        if (!isInState(note, step.before) || movesLocked(note, step.after)) {
          tear(note.id, "changed");
        } else if (
          (step.before.text !== step.after.text || note.section === true) &&
          goesToOthers(next, turn, note.id)
        ) {
          tear(note.id, "theirs");
        } else next = withNote(next, note, noteInState(note, step.after, author, at));
        continue;
      }
      if (note !== undefined) continue;
      // Its page went with it, so a slide or page it added does not come back empty.
      if (step.after.kind === "artifact") {
        tear(step.id, "no-copy");
        continue;
      }
      if (roomBoardUsage(next).cards >= maxCards) {
        tear(step.id, "no-room");
        continue;
      }
      const { kind, section, ...state } = step.after;
      const agent: RoomBoardAgentMark = {
        boxId: turn.boxId,
        ...(turn.model === undefined ? {} : { model: turn.model }),
        turnId: turn.id,
        ...(turn.askedBy === undefined ? {} : { askedBy: turn.askedBy }),
      };
      const added: RoomBoardNote = {
        id: step.id,
        ...state,
        ...(kind === undefined ? {} : { kind }),
        ...(section === true ? { section } : {}),
        ...(turn.guestId === undefined ? {} : { guestId: turn.guestId }),
        agent,
        changed: { at },
      };
      next = { ...next, notes: [...next.notes, added] };
    }
    // A guest's agent draws for them.
    next = withLinesBack(
      next,
      scope,
      (turn.edges ?? []).map((drawn) =>
        turn.guestId === undefined ? drawn : { ...drawn, guestId: turn.guestId },
      ),
      author,
      unpinned,
      unlined,
    );
    for (const gone of turn.removed ?? []) {
      const note = next.notes.find((candidate) => candidate.id === gone.id);
      if (note === undefined) continue;
      const back =
        gone.back ??
        (gone.note === undefined
          ? undefined
          : { x: gone.note.x, y: gone.note.y, page: roomTextHash(gone.note.artifact?.body ?? "") });
      // Deleted again only as it came back: anyone's change since keeps it.
      if (
        back === undefined ||
        note.x !== back.x ||
        note.y !== back.y ||
        pageStampOf(next, note.id) !== back.page
      ) {
        tear(gone.id, "changed");
        continue;
      }
      if (goesToOthers(next, turn, note.id)) {
        tear(gone.id, "theirs");
        continue;
      }
      kept.push(keptSlide(note, next.edges ?? []));
      const ref = roomBoardNoteRef(note.id);
      next = roomBoardWithEdges(
        { ...next, notes: next.notes.filter((other) => other !== note) },
        (edge) => edge.from !== ref && edge.to !== ref,
      );
    }
    // As the delete itself, never a section's last slide.
    for (const gone of kept) {
      const was = board.notes.find((note) => note.id === gone.id);
      const deck = was === undefined ? "" : deckKeyOf(board, was);
      const left = next.notes.some(
        (note) => isSlideCard(next, note) && deckKeyOf(next, note) === deck,
      );
      if (deck !== "" && !left) tear(gone.id, "last");
    }
    const others = (board.agentTurns ?? []).filter((other) => other.id !== turn.id);
    const first = kept[0];
    if (
      first !== undefined &&
      keptLengthOf(others) + JSON.stringify(kept).length > ROOM_BOARD_AGENT_KEPT_MAX_LENGTH
    ) {
      tear(first.id, "no-keep");
    }
    const unlinked = new Set((turn.unlinked ?? []).map((edge) => edge.id));
    // As removing it afresh: never a line that now goes to another person's agent.
    const person = turnPerson(next, turn);
    for (const edge of next.edges ?? []) {
      if (!unlinked.has(edge.id)) continue;
      const boxes = [
        roomBoxIdOfRef(next, edge.from),
        roomBoxIdOfRef(next, edge.to),
        ...roomBoxesReachedFrom(next, edge.to),
      ];
      if (boxes.some((boxId) => boxId !== undefined && roomBoxPerson(next, boxId) !== person)) {
        tear(idOfRef(edge.from), "line");
      }
    }
    next = roomBoardWithEdges(next, (edge) => !unlinked.has(edge.id));
    for (const page of turn.pages ?? []) {
      const note = roomArtifactSource(next, page.id);
      if (note === undefined) continue;
      const shown = note.artifact;
      if (shown === undefined && page.was === undefined) tear(page.id, "no-copy");
      else if (
        shown === undefined ||
        !isTurnsPage(shown.previous, turn) ||
        roomArtifactVersionStamp(shown) !== page.was
      ) {
        tear(page.id, "changed");
      } else if (goesToOthers(next, turn, page.id)) tear(page.id, "theirs");
      else next = withPageSwapped(next, note);
    }
  }
  // Only when nothing else stops it: a card that stays as it is makes its own faults.
  if (torn.length === 0) for (const id of deckFaults(board, next, turn, undone)) tear(id, "deck");
  const { undone: _undone, removed: _removed, ...plain } = turn;
  const record: RoomBoardAgentTurn = {
    ...plain,
    ...(kept.length === 0 ? {} : { removed: kept }),
    ...(undone ? { undone: true as const } : {}),
  };
  return { board: next, left, torn, unpinned, unlined, record };
}

const ANY_ROOM_CARD: RoomBoardScope = { hasCard: () => true, hasPerson: () => true };

/**
 * What taking back (`undone`) or doing again an agent's turn cannot, and why. Going ahead would
 * leave the board half as the agent left it, so a turn with any is not taken back at all.
 */
export const roomBoardAgentTurnTorn = (
  board: RoomBoard,
  turn: RoomBoardAgentTurn,
  undone: boolean,
  author: GuestId | null,
  maxCards = ROOM_BOARD_MAX_NOTES,
): RoomBoardAgentTurnOutcome["torn"] =>
  roomBoardAfterAgentTurn(board, ANY_ROOM_CARD, turn, undone, author, turn.at, maxCards).torn;

/**
 * Whether a person's Redo could ever do this undone turn again: never once it added a slide or
 * page, or filled an empty artifact, that its undo took away, since the board keeps no copy of it.
 */
export const roomBoardAgentTurnRedoable = (board: RoomBoard, turn: RoomBoardAgentTurn): boolean =>
  !turn.cards.some(
    (step) =>
      step.before === undefined &&
      step.after.kind === "artifact" &&
      !board.notes.some((note) => note.id === step.id),
  ) &&
  !(turn.pages ?? []).some((page) => {
    const source = page.was === undefined ? roomArtifactSource(board, page.id) : undefined;
    return source !== undefined && source.artifact === undefined;
  });

/**
 * Why the board leaves an agent's turn whole, in a line for the person who pressed Undo or Redo,
 * or undefined when nothing does.
 */
export function roomBoardAgentTurnTornLine(
  torn: RoomBoardAgentTurnOutcome["torn"],
  undone: boolean,
): string | undefined {
  const count = (why: RoomBoardAgentTurnTear) => torn.filter((one) => one.why === why).length;
  const changed = count("changed");
  if (changed > 0) {
    return `Someone moved or edited ${changed === 1 ? "1 of its cards" : `${changed} of its cards`} since, so the board was left as it is.`;
  }
  if (count("no-copy") > 0) {
    return undone
      ? "The board no longer keeps the page as it was before, so the board was left as it is."
      : "Slides and pages it added cannot be added again, so the board was left as it is.";
  }
  if (count("no-room") > 0) {
    return "The board holds as many cards, slides or pages as it can, so the board was left as it is.";
  }
  if (count("no-keep") > 0) {
    return "The board has no space left to keep deleted slides so they can come back. Space frees up as agents' work is undone or gets older. The board was left as it is.";
  }
  if (count("theirs") > 0) {
    return "It would change or delete a card that now goes to someone else's agent, which an agent never does. Change it by hand if you mean to. The board was left as it is.";
  }
  if (count("line") > 0) {
    return "It would remove a line that now goes to someone else's agent, which only they remove. The board was left as it is.";
  }
  if (count("last") > 0) {
    return "It would delete the last slide of a deck, which an agent never does. The board was left as it is.";
  }
  return torn.length === 0
    ? undefined
    : "It would leave two slides on one spot or a gap in a deck, so the board was left as it is.";
}

const idOfRef = (ref: string) => ref.slice(ref.indexOf(":") + 1);

/**
 * The slides and sections a turn moved, resized, added or deleted. Only an undo of the whole turn
 * takes these back: some of them without the others would put slides where the board never had
 * them, on top of each other or with a gap between.
 */
export function roomBoardAgentTurnDeck(
  board: RoomBoard,
  turn: RoomBoardAgentTurn,
): ReadonlyArray<string> {
  const moved = turn.cards.filter((step) => {
    const note = board.notes.find((one) => one.id === step.id);
    const inDeck =
      step.after.section === true ||
      (note === undefined
        ? step.after.kind === "artifact"
        : // Added as a slide, it stays one here whatever its page says now.
          note.section === true || note.slide === true || isSlideCard(board, note));
    return (
      inDeck &&
      (step.before === undefined ||
        step.before.x !== step.after.x ||
        step.before.y !== step.after.y ||
        !sameSize(step.before.size, step.after.size))
    );
  });
  return [...moved.map((step) => step.id), ...(turn.removed ?? []).map((entry) => entry.id)];
}

export const ROOM_AGENT_UNDO_DECK_WHOLE =
  "Slides and sections the turn moved, added or deleted are taken back only with the whole turn, so the board was left as it is.";

/**
 * A turn split into the part about the cards `named` names, with the lines it drew or removed at
 * any of them, and the rest, with only the lines at none of them.
 */
export function roomBoardAgentTurnSplit(
  turn: RoomBoardAgentTurn,
  named: ReadonlySet<string>,
): { readonly part: RoomBoardAgentTurn; readonly rest: RoomBoardAgentTurn } {
  const lineAt = (edge: { readonly from: string; readonly to: string }) =>
    named.has(idOfRef(edge.from)) || named.has(idOfRef(edge.to));
  const { edges, unlinked, pages, removed, ...shared } = turn;
  const side = (mine: boolean): RoomBoardAgentTurn => {
    const keptEdges = edges?.filter((edge) => lineAt(edge) === mine) ?? [];
    const keptUnlinked = unlinked?.filter((edge) => lineAt(edge) === mine) ?? [];
    const keptPages = pages?.filter((page) => named.has(page.id) === mine) ?? [];
    const keptRemoved = removed?.filter((entry) => named.has(entry.id) === mine) ?? [];
    return {
      ...shared,
      cards: turn.cards.filter((step) => named.has(step.id) === mine),
      ...(keptEdges.length === 0 ? {} : { edges: keptEdges }),
      ...(keptUnlinked.length === 0 ? {} : { unlinked: keptUnlinked }),
      ...(keptPages.length === 0 ? {} : { pages: keptPages }),
      ...(keptRemoved.length === 0 ? {} : { removed: keptRemoved }),
    };
  };
  return { part: side(true), rest: side(false) };
}

/**
 * The ids of the cards and slides a turn touched: changed, added, rewritten or deleted, then those
 * at the ends of lines it drew or removed.
 */
export const roomBoardAgentTurnCards = (turn: RoomBoardAgentTurn): ReadonlyArray<string> => [
  ...new Set([
    ...turn.cards.map((step) => step.id),
    ...(turn.pages ?? []).map((page) => page.id),
    ...(turn.removed ?? []).map((entry) => entry.id),
    ...[...(turn.edges ?? []), ...(turn.unlinked ?? [])].flatMap((edge) => [
      idOfRef(edge.from),
      idOfRef(edge.to),
    ]),
  ]),
];

/**
 * The thread boxes of people other than `person` (null for the owner) that a card reaches on
 * `after` and did not on `before`. Only a box's own person attaches cards to its agent, so an
 * agent's undo, redo or delete that would give any is not made.
 */
export function roomBoardNewlyGiven(
  before: RoomBoard,
  after: RoomBoard,
  person: GuestId | null,
): ReadonlyArray<{ readonly card: string; readonly boxId: string }> {
  const refs = new Set([
    ...after.notes.map((note) => roomBoardNoteRef(note.id)),
    ...(after.edges ?? []).map((edge) => edge.from),
  ]);
  const given: Array<{ readonly card: string; readonly boxId: string }> = [];
  for (const ref of refs) {
    if (roomBoxIdOfRef(after, ref) !== undefined) continue;
    const boxes = [...roomBoxesReachedFrom(after, ref)].filter(
      (boxId) => roomBoxPerson(after, boxId) !== person,
    );
    if (boxes.length === 0) continue;
    const had = roomBoxesReachedFrom(before, ref);
    for (const boxId of boxes) if (!had.has(boxId)) given.push({ card: idOfRef(ref), boxId });
  }
  return given;
}

/** The characters, as stored, of the deleted slides all of a board's agent turns keep for undo. */
export const roomBoardAgentKeptLength = (board: RoomBoard): number =>
  keptLengthOf(board.agentTurns ?? []);

/**
 * Why an agent's delete of `noteId`, which made `after` from `before`, could not be undone, if it
 * could not: no turn to record it in, the turn's deletes full, or the board's kept pages. Such a
 * delete is not made, so a delete the board takes can always be undone while its turn is kept.
 */
export function roomBoardAgentDeleteUnkept(
  before: RoomBoard,
  after: RoomBoard,
  noteId: string,
  agent: RoomBoardAgentMark,
): string | undefined {
  if (!before.notes.some((note) => note.id === noteId)) return undefined;
  if (after.notes.some((note) => note.id === noteId)) return undefined;
  const was = before.agentTurns?.find((turn) => turn.id === agent.turnId && turn.undone !== true);
  // A card it added in this turn and deletes again is nothing to undo.
  if (was?.cards.some((step) => step.id === noteId && step.before === undefined) === true) {
    return undefined;
  }
  const turn = after.agentTurns?.find((candidate) => candidate.id === agent.turnId);
  if (agent.turnId === undefined || turn === undefined) {
    return "This board keeps no record of this turn's changes, so the delete could not be undone. Tell your user instead.";
  }
  if (turn.removed?.some((entry) => entry.id === noteId) !== true) {
    return `A turn deletes at most ${ROOM_BOARD_AGENT_MAX_DELETES} slides so it can undo them. Delete the rest in your next turn.`;
  }
  if (roomBoardAgentKeptLength(after) > ROOM_BOARD_AGENT_KEPT_MAX_LENGTH) {
    return `Not deleted: it does not fit now. The board keeps up to ${ROOM_BOARD_AGENT_KEPT_MAX_LENGTH.toLocaleString("en-US")} characters of slides that agents deleted, so each can be undone, and the deletes in its last ${ROOM_BOARD_AGENT_TURNS_MAX} agent turns (anyone's) fill it. Space frees up when one of those turns is undone or leaves the last ${ROOM_BOARD_AGENT_TURNS_MAX}. Delete fewer or smaller slides, or tell your user: they can delete it themselves.`;
  }
  return undefined;
}

/**
 * Whether a deleted slide's comments wait off the board: while an agent's turn that deleted it
 * keeps a copy to bring it back with them.
 */
export const roomBoardSlideKeptForUndo = (board: RoomBoard, slideId: string): boolean =>
  !board.notes.some((note) => note.id === slideId) &&
  (board.agentTurns ?? []).some(
    (turn) => turn.undone !== true && turn.removed?.some((entry) => entry.id === slideId) === true,
  );

/** Why a person could not draw a line from `from` to `to` on the board now, if they could not. */
function edgePutRefusal(
  board: RoomBoard,
  scope: RoomBoardScope,
  from: string,
  to: string,
): string | undefined {
  if (from === to) return "An arrow joins two different cards.";
  if (!isOnBoard(scope, board, from) || !isOnBoard(scope, board, to)) {
    return "An arrow joins cards that are on the board.";
  }
  const window = roomBoardNoteOfRef(board, to);
  if (
    window?.kind === "code" &&
    roomBoxIdOfRef(board, from) !== undefined &&
    roomWindowBoxId(board, window.id) !== undefined
  ) {
    return "A code window shows one agent box's changes. Remove its line from the other box first.";
  }
  if ((board.edges?.length ?? 0) >= ROOM_BOARD_MAX_EDGES) {
    return "This board has as many arrows as it holds. Remove one first.";
  }
  return undefined;
}

const ROOM_COMMENT_REACTIONS_FULL = "This comment has as many reactions as it holds.";
/** Why an edit of a card someone removed meanwhile changes nothing. */
export const ROOM_BOARD_NOTE_GONE = "This card is not on the board.";
const ROOM_LINE_NOT_YOURS =
  "This line takes its card to someone else's agent. Only they can pin it or send it again.";

/**
 * A card's or comment's reactions once `author`'s `emoji` is taken back, when they had it, or
 * added; empty when none are left, null when it holds no more.
 */
function toggledReaction(
  reactions: ReadonlyArray<RoomBoardReaction> | undefined,
  emoji: RoomBoardReactionEmoji,
  author: GuestId | null,
  comment: boolean,
): ReadonlyArray<RoomBoardReaction> | null {
  const all = reactions ?? [];
  const mine = (reaction: RoomBoardReaction) =>
    reaction.emoji === emoji && (reaction.guestId ?? null) === author;
  if (all.some(mine)) return all.filter((reaction) => !mine(reaction));
  if (all.length >= (comment ? ROOM_COMMENT_MAX_REACTIONS : ROOM_BOARD_MAX_REACTIONS)) return null;
  return [...all, { emoji, ...(author === null ? {} : { guestId: author }) }];
}

/**
 * The board after one change by `author` (null for the room's owner) at `at` (the ISO time the
 * server takes it, which signs a reply), the same board when the change does nothing, or why the
 * board does not take it. The owner's server applies it to a room's board and the relay to a
 * team's, so both take and refuse the same changes.
 */
export function applyRoomBoardChange(
  board: RoomBoard,
  scope: RoomBoardScope,
  author: GuestId | null,
  change: RoomBoardChange,
  at: string,
  maxCards = ROOM_BOARD_MAX_NOTES,
): Result.Result<RoomBoard, string> {
  if (change.type === "note.put") {
    const noteId = change.noteId;
    change = notePutKept(
      board.notes.find((note) => note.id === noteId),
      change,
    );
  }
  switch (change.type) {
    case "card.move": {
      if (!scope.hasCard(change.cardId)) return Result.fail("This card is not on the board.");
      const at = board.positions[change.cardId];
      if (at?.x === change.x && at.y === change.y) return Result.succeed(board);
      return Result.succeed({
        ...board,
        positions: { ...board.positions, [change.cardId]: { x: change.x, y: change.y } },
      });
    }
    case "card.resize": {
      if (!scope.hasCard(change.cardId)) return Result.fail("This card is not on the board.");
      const size = { w: change.w, h: change.h };
      if (sameSize(board.sizes?.[change.cardId], size)) return Result.succeed(board);
      return Result.succeed({ ...board, sizes: { ...board.sizes, [change.cardId]: size } });
    }
    case "note.put": {
      const existing = board.notes.find((note) => note.id === change.noteId);
      if (existing === undefined && change.existing === true) {
        return Result.fail(ROOM_BOARD_NOTE_GONE);
      }
      const slide = change.kind === "artifact" && change.slide === true;
      const usage = existing === undefined ? roomBoardUsage(board) : undefined;
      if (slide && usage !== undefined && usage.slides >= ROOM_BOARD_MAX_SLIDES) {
        return Result.fail(ROOM_BOARD_SLIDES_FULL);
      }
      if (!slide && usage !== undefined && usage.cards >= maxCards) {
        return Result.fail(ROOM_BOARD_FULL);
      }
      const removed = existing === undefined ? removedNote(board, change.noteId, at) : undefined;
      if (removed?.kind === "comment" && change.kind === "comment") {
        if (!isRoomCardOwnedBy(removed, author)) {
          return Result.fail("Only whoever added this comment, or the owner, can bring it back.");
        }
        return Result.succeed(
          withRemoved(
            { ...board, notes: [...board.notes, { ...removed, x: change.x, y: change.y }] },
            (board.removed ?? []).filter((entry) => entry.note.id !== removed.id),
          ),
        );
      }
      if (
        change.kind === "artifact" &&
        !slide &&
        usage !== undefined &&
        usage.pages >= ROOM_BOARD_MAX_ARTIFACTS
      ) {
        return Result.fail(ROOM_BOARD_PAGES_FULL);
      }
      if (
        existing === undefined &&
        change.kind === "thread" &&
        board.notes.filter((note) => note.kind === "thread").length >= ROOM_BOARD_MAX_THREADS
      ) {
        return Result.fail("This board has as many agent boxes as it holds. Remove one first.");
      }
      if (
        existing === undefined &&
        change.kind === "code" &&
        board.notes.filter((note) => note.kind === "code").length >= ROOM_BOARD_MAX_CODE_WINDOWS
      ) {
        return Result.fail("This board has as many code windows as it holds. Remove one first.");
      }
      if (
        existing === undefined &&
        change.kind === "pull-request" &&
        board.notes.filter((note) => note.kind === "pull-request").length >=
          ROOM_BOARD_MAX_PULL_REQUESTS
      ) {
        return Result.fail(
          "This board has as many pull request windows as it holds. Remove one first.",
        );
      }
      if (
        (existing?.kind === "thread" || existing?.section === true) &&
        change.text !== existing.text &&
        !isRoomCardOwnedBy(existing, author)
      ) {
        return Result.fail(
          existing.section === true
            ? "Only the owner and whoever added this section can rename it."
            : "Only the owner and whoever added this agent box can rename it.",
        );
      }
      if (
        existing?.kind === "comment" &&
        change.text !== existing.text &&
        !isRoomCardOwnedBy(existing, author)
      ) {
        return Result.fail("Only whoever added this comment, or the owner, can edit it.");
      }
      if (
        existing?.locked === true &&
        change.locked !== false &&
        (change.x !== existing.x ||
          change.y !== existing.y ||
          !sameSize(change.size ?? existing.size, existing.size))
      ) {
        return Result.fail(ROOM_SECTION_LOCKED);
      }
      if (
        existing === undefined &&
        change.anchor !== undefined &&
        board.notes.find((note) => note.id === change.anchor?.slide)?.kind !== "artifact"
      ) {
        return Result.fail("A comment can only point at a slide on the board.");
      }
      return Result.map(putNote(scope, author, existing, change, at), (note) => {
        // Undo puts a card back with the reactions it had, which no change can send.
        if (
          removed !== undefined &&
          removed.kind === note.kind &&
          removed.reactions !== undefined &&
          isRoomCardOwnedBy(removed, author)
        ) {
          return withRemoved(
            { ...board, notes: [...board.notes, { ...note, reactions: removed.reactions }] },
            (board.removed ?? []).filter((entry) => entry.note.id !== removed.id),
          );
        }
        if (existing === undefined) return { ...board, notes: [...board.notes, note] };
        // A note stays its author's whoever edits it.
        return sameNote(existing, note)
          ? board
          : { ...board, notes: board.notes.map((other) => (other === existing ? note : other)) };
      });
    }
    case "note.remove": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      if (note === undefined) return Result.succeed(board);
      if (!isRoomCardOwnedBy(note, author)) {
        return Result.fail("Only the owner and whoever added this card can remove it.");
      }
      if (note.locked === true) return Result.fail(ROOM_SECTION_LOCKED);
      const ref = roomBoardNoteRef(change.noteId);
      const kept = (board.removed ?? []).filter(
        (entry) => !removedLongAgo(entry, at) && entry.note.id !== change.noteId,
      );
      const record = removedRecord(note);
      // A view of the card going keeps what it showed: its content, or the source it followed.
      const notes = board.notes.flatMap((other): ReadonlyArray<RoomBoardNote> => {
        if (other.id === change.noteId) return [];
        if (other.viewOf !== change.noteId) return [other];
        const { viewOf: _viewOf, ...own } = other;
        return [
          {
            ...own,
            ...(note.viewOf === undefined ? {} : { viewOf: note.viewOf }),
            ...(note.artifact === undefined ? {} : { artifact: note.artifact }),
          },
        ];
      });
      return Result.succeed(
        roomBoardWithEdges(
          withRemoved(
            { ...board, notes },
            record === undefined ? kept : removedWith(kept, { note: record, at }),
          ),
          (edge) => edge.from !== ref && edge.to !== ref,
        ),
      );
    }
    case "notes.move": {
      const to = new Map(change.moves.map((move) => [move.noteId, move]));
      let moved = false;
      const notes = board.notes.map((note) => {
        const place = to.get(note.id);
        if (place === undefined || note.locked === true) return note;
        if (note.x === place.x && note.y === place.y) return note;
        moved = true;
        return { ...note, x: place.x, y: place.y };
      });
      return Result.succeed(moved ? { ...board, notes } : board);
    }
    case "edge.put": {
      const edges = board.edges ?? [];
      if (
        edges.some(
          (edge) =>
            edge.id === change.edgeId || (edge.from === change.from && edge.to === change.to),
        )
      ) {
        return Result.succeed(board);
      }
      const refused = edgePutRefusal(board, scope, change.from, change.to);
      if (refused !== undefined) return Result.fail(refused);
      const label = plainLine(change.label ?? "");
      return Result.succeed({
        ...board,
        edges: [
          ...edges,
          {
            id: change.edgeId,
            from: change.from,
            to: change.to,
            ...(author === null ? {} : { guestId: author }),
            ...(change.shape === undefined ? {} : { shape: change.shape }),
            ...(label === "" ? {} : { label }),
          },
        ],
      });
    }
    // Anyone who may draw or remove a line may label it.
    case "edge.label": {
      const edge = board.edges?.find((candidate) => candidate.id === change.edgeId);
      if (edge === undefined) return Result.fail("This arrow is not on the board.");
      // Every agent on the board reads a label: characters nobody sees have no place in one.
      const label = plainLine(change.label);
      if ((edge.label ?? "") === label) return Result.succeed(board);
      const { label: _label, ...rest } = edge;
      const next = label === "" ? rest : { ...rest, label };
      return Result.succeed({
        ...board,
        edges: board.edges?.map((candidate) => (candidate === edge ? next : candidate)),
      });
    }
    // Anyone who may draw or remove a line may change how it is drawn.
    case "edge.shape": {
      const edge = board.edges?.find((candidate) => candidate.id === change.edgeId);
      if (edge === undefined) return Result.fail("This arrow is not on the board.");
      if ((edge.shape ?? "curve") === change.shape) return Result.succeed(board);
      const { shape: _shape, ...rest } = edge;
      const next = change.shape === "elbow" ? { ...rest, shape: change.shape } : rest;
      return Result.succeed({
        ...board,
        edges: board.edges?.map((candidate) => (candidate === edge ? next : candidate)),
      });
    }
    case "edge.remove":
      return board.edges?.some((edge) => edge.id === change.edgeId) === true
        ? Result.succeed(roomBoardWithEdges(board, (edge) => edge.id !== change.edgeId))
        : Result.succeed(board);
    // Anyone may unpin a line; pinning one into an agent's box is that box's person's.
    case "edge.pin": {
      const edge = board.edges?.find((candidate) => candidate.id === change.edgeId);
      if (edge === undefined) return Result.fail("This arrow is not on the board.");
      if ((edge.pinned === true) === change.pinned) return Result.succeed(board);
      if (change.pinned && reachesSomeoneElsesBox(board, edge, author)) {
        return Result.fail(ROOM_LINE_NOT_YOURS);
      }
      const { pinned: _pinned, ...rest } = edge;
      const next = change.pinned ? { ...rest, pinned: true as const } : rest;
      return Result.succeed({
        ...board,
        edges: board.edges?.map((candidate) => (candidate === edge ? next : candidate)),
      });
    }
    case "edge.resend": {
      const edge = board.edges?.find((candidate) => candidate.id === change.edgeId);
      if (edge === undefined) return Result.fail("This arrow is not on the board.");
      if (reachesSomeoneElsesBox(board, edge, author)) {
        return Result.fail(ROOM_LINE_NOT_YOURS);
      }
      const next = roomEdgeToSendAgain(
        edge,
        change.card === undefined ? { kind: "all" } : { kind: "cards", cards: [change.card] },
      );
      return Result.succeed(
        next === edge
          ? board
          : { ...board, edges: board.edges?.map((other) => (other === edge ? next : other)) },
      );
    }
    // Restoring or writing a view changes the artifact it shows.
    case "artifact.restore": {
      const note = roomArtifactSource(board, change.noteId);
      const current = note?.artifact;
      if (note === undefined || current?.previous === undefined) return Result.succeed(board);
      if (!canRestoreRoomArtifact(note, author)) {
        return Result.fail(
          "Only the owner, whoever added this artifact, and the people behind its versions can restore it.",
        );
      }
      const { previous, ...shown } = current;
      return roomArtifactChangeWithinLimits(
        board,
        withNote(board, note, { ...note, artifact: { ...previous, previous: shown } }),
        note.id,
        maxCards,
      );
    }
    case "artifact.write": {
      const note = roomArtifactSource(board, change.noteId);
      if (note === undefined) return Result.fail("This artifact is not on the board.");
      // Characters nobody can see have no place in text the whole room reads.
      const body = sanitizeLinkedPrompt(change.body).text.trim();
      if (body === "") return Result.fail("Write something first.");
      if (note.artifact?.body === body) return Result.succeed(board);
      if (body.length > roomArtifactMaxLength(body)) {
        return Result.fail("This page is longer than the board keeps.");
      }
      const person = author === null ? {} : { guestId: author };
      return roomArtifactChangeWithinLimits(
        board,
        withNote(board, note, {
          ...note,
          artifact: roomArtifactAfterFill(note.artifact, {
            body,
            ...person,
            byHand: true,
            turnId: `edit:${at}`,
            updatedAt: at,
          }),
          changed: { at, ...person },
        }),
        note.id,
        maxCards,
      );
    }
    // Anyone who may draw a line may copy along it. Nobody wrote a version, so `changed` stays.
    case "artifact.copy": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      const from = board.notes.find((candidate) => candidate.id === change.fromNoteId);
      if (note?.kind !== "artifact" || from?.kind !== "artifact") {
        return Result.fail("This artifact is not on the board.");
      }
      const content = roomArtifactSource(board, from.id)?.artifact;
      if (note.artifact !== undefined) return Result.succeed(board);
      if (content === undefined && note.viewOf === undefined) return Result.succeed(board);
      // A view stops following, with what it showed as its own, which may be nothing yet.
      const { viewOf: _viewOf, ...own } = note;
      return roomArtifactChangeWithinLimits(
        board,
        withNote(board, note, { ...own, ...(content === undefined ? {} : { artifact: content }) }),
        note.id,
        maxCards,
      );
    }
    case "artifact.view": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      const from = board.notes.find((candidate) => candidate.id === change.fromNoteId);
      if (note?.kind !== "artifact" || from?.kind !== "artifact") {
        return Result.fail("This artifact is not on the board.");
      }
      const source = roomArtifactSource(board, from.id);
      // Never over content, nor of itself. The source found is no view, so no views go in a ring.
      if (
        note.artifact !== undefined ||
        source === undefined ||
        source.id === note.id ||
        note.viewOf === source.id
      ) {
        return Result.succeed(board);
      }
      return Result.succeed(withNote(board, note, { ...note, viewOf: source.id }));
    }
    case "comment.reply": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      if (note?.kind !== "comment") return Result.fail("This comment is not on the board.");
      const replies = note.replies ?? [];
      // An agent's answer is named after its run; a client that took the name would keep it out.
      if (change.replyId.startsWith(ROOM_AGENT_REPLY_ID_PREFIX)) {
        return Result.fail("This reply's id is reserved.");
      }
      if (replies.some((reply) => reply.id === change.replyId)) return Result.succeed(board);
      const text = change.text.trim();
      if (text === "") return Result.fail("A reply needs some text.");
      if (replies.length >= ROOM_BOARD_MAX_REPLIES) return Result.fail(ROOM_COMMENT_THREAD_FULL);
      const mentioned = roomMentionsOf(scope, author, text, change.mentions, undefined);
      if (Result.isFailure(mentioned)) return Result.fail(mentioned.failure);
      const reply = {
        id: change.replyId,
        text,
        ...(author === null ? {} : { guestId: author }),
        at,
        ...(mentioned.success.length === 0 ? {} : { mentions: mentioned.success }),
      };
      return Result.succeed(withNote(board, note, { ...note, replies: [...replies, reply] }));
    }
    case "comment.reply.remove": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      const reply = note?.replies?.find((candidate) => candidate.id === change.replyId);
      if (note === undefined || reply === undefined) return Result.succeed(board);
      if (!isRoomCardOwnedBy(reply, author)) {
        return Result.fail("Only the owner and whoever wrote this reply can remove it.");
      }
      const { replies: _replies, ...rest } = note;
      const kept = note.replies?.filter((candidate) => candidate !== reply) ?? [];
      return Result.succeed(
        withNote(board, note, kept.length === 0 ? rest : { ...rest, replies: kept }),
      );
    }
    case "comment.resolve": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      if (note?.kind !== "comment") return Result.fail("This comment is not on the board.");
      if ((note.resolved === true) === change.resolved) return Result.succeed(board);
      const { resolved: _resolved, ...rest } = note;
      return Result.succeed(
        withNote(board, note, change.resolved ? { ...rest, resolved: true } : rest),
      );
    }
    case "note.react": {
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      if (note === undefined) return Result.fail("This card is not on the board.");
      const comment = note.kind === "comment";
      if (change.replyId !== undefined) {
        const replies = comment ? (note.replies ?? []) : [];
        const reply = replies.find((candidate) => candidate.id === change.replyId);
        if (reply === undefined) return Result.fail("This reply is no longer on the board.");
        const reactions = toggledReaction(reply.reactions, change.emoji, author, true);
        if (reactions === null) return Result.fail(ROOM_COMMENT_REACTIONS_FULL);
        const { reactions: _reactions, ...rest } = reply;
        const next = reactions.length === 0 ? rest : { ...rest, reactions };
        return Result.succeed(
          withNote(board, note, {
            ...note,
            replies: replies.map((candidate) => (candidate === reply ? next : candidate)),
          }),
        );
      }
      const reactions = toggledReaction(note.reactions, change.emoji, author, comment);
      if (reactions === null) {
        return Result.fail(
          comment ? ROOM_COMMENT_REACTIONS_FULL : "This card has as many reactions as it holds.",
        );
      }
      const { reactions: _reactions, ...rest } = note;
      return Result.succeed(
        withNote(board, note, reactions.length === 0 ? rest : { ...rest, reactions }),
      );
    }
    case "agent-turn.undo": {
      const turn = board.agentTurns?.find((candidate) => candidate.id === change.turnId);
      if (turn === undefined) {
        return Result.fail("The board no longer keeps this agent's work to undo.");
      }
      if (!canUndoRoomAgentTurn(turn, author)) {
        return Result.fail("Only the owner and whoever asked for it can undo an agent's work.");
      }
      // Whole or not at all, checked on the board it is applied to.
      const torn = (outcome: RoomBoardAgentTurnOutcome) =>
        roomBoardAgentTurnTornLine(outcome.torn, change.undone);
      if (change.cards !== undefined) {
        if (!change.undone || turn.undone === true) {
          return Result.fail("Only work not taken back yet can be taken back in part.");
        }
        const named = new Set(change.cards);
        if (roomBoardAgentTurnDeck(board, turn).some((id) => named.has(id))) {
          return Result.fail(ROOM_AGENT_UNDO_DECK_WHOLE);
        }
        const { part, rest } = roomBoardAgentTurnSplit(turn, named);
        if (roomBoardAgentTurnCards(part).length === 0) {
          return Result.fail("This turn did not change any of these cards.");
        }
        const outcome = roomBoardAfterAgentTurn(board, scope, part, true, author, at, maxCards);
        const why = torn(outcome);
        if (why !== undefined) return Result.fail(why);
        // A turn with nothing left to take back is no longer offered.
        const empty = roomBoardAgentTurnCards(rest).length === 0;
        return Result.succeed({
          ...outcome.board,
          agentTurns: outcome.board.agentTurns?.flatMap((candidate) =>
            candidate !== turn ? [candidate] : empty ? [] : [rest],
          ),
        });
      }
      if ((turn.undone === true) === change.undone) return Result.succeed(board);
      const outcome = roomBoardAfterAgentTurn(
        board,
        scope,
        turn,
        change.undone,
        author,
        at,
        maxCards,
      );
      const why = torn(outcome);
      if (why !== undefined) return Result.fail(why);
      const next = outcome.board;
      return Result.succeed({
        ...next,
        agentTurns: next.agentTurns?.map((candidate) =>
          candidate === turn ? outcome.record : candidate,
        ),
      });
    }
    case "box.model": {
      const picked = { selection: change.modelSelection, name: change.name, at };
      const same = (current: RoomBoxModel | undefined) =>
        current !== undefined &&
        current.name === change.name &&
        JSON.stringify(current.selection) === JSON.stringify(change.modelSelection);
      if (change.noteId === ROOM_BOARD_ROOM_BOX) {
        if (author !== null)
          return Result.fail("Only the owner can pick the main agent box's model.");
        return Result.succeed(
          same(board.roomBoxModel) ? board : { ...board, roomBoxModel: picked },
        );
      }
      const box = board.notes.find((note) => note.id === change.noteId && note.kind === "thread");
      if (box === undefined) return Result.fail("This agent box is not on the board.");
      if (!isRoomCardOwnedBy(box, author)) {
        return Result.fail("Only the owner and whoever added this agent box can pick its model.");
      }
      if (same(box.boxModel)) return Result.succeed(board);
      return Result.succeed(withNote(board, box, { ...box, boxModel: picked }));
    }
    case "task.run": {
      const task = board.notes.find((candidate) => candidate.id === change.noteId);
      if (task?.kind !== "task") return Result.fail("This task is not on the board.");
      const { run: _run, ...rest } = task;
      if (change.boxId === null) {
        // A run that never went, or was cleared, leaves an unanswered task to do again.
        const { status: _status, ...open } = rest;
        return Result.succeed(
          task.run === undefined
            ? board
            : withNote(board, task, task.answer === undefined ? open : rest),
        );
      }
      const box = board.notes.find((note) => note.id === change.boxId && note.kind === "thread");
      if (box === undefined) return Result.fail("This agent box is not on the board.");
      if ((box.guestId ?? null) !== author) {
        return Result.fail("Run tasks in your own agent box.");
      }
      if (task.done === true) return Result.fail("This task is done already.");
      if (task.assignee !== undefined && (task.assignee.guestId ?? null) !== author) {
        return Result.fail("This task is someone else's.");
      }
      return Result.succeed(
        withNote(board, task, {
          ...rest,
          status: "doing",
          assignee: author === null ? {} : { guestId: author },
          run: { boxId: box.id, at },
        }),
      );
    }
    case "board.start": {
      if (author !== null && scope.manages?.(author) !== true) {
        return Result.fail("Only whoever made this board can say where visitors start.");
      }
      const { start: _start, ...rest } = board;
      if (change.noteId === null) return Result.succeed(board.start === undefined ? board : rest);
      const note = board.notes.find((candidate) => candidate.id === change.noteId);
      if (note === undefined || note.kind === "comment") {
        return Result.fail("This card is not on the board.");
      }
      return Result.succeed(board.start === note.id ? board : { ...rest, start: note.id });
    }
    case "board.meeting": {
      const { meeting: current, ...rest } = board;
      if (change.meeting === null) {
        if (current === undefined) return Result.succeed(board);
        if (
          author !== null &&
          (current.guestId ?? null) !== author &&
          scope.manages?.(author) !== true
        ) {
          return Result.fail("Only whoever takes notes from this meeting can unlink it.");
        }
        return Result.succeed(rest);
      }
      // A new link starts with no word from its note-taker's page.
      const { meetingId, title } = change.meeting;
      return Result.succeed({
        ...rest,
        meeting: { meetingId, title, ...(author === null ? {} : { guestId: author }), at },
      });
    }
    case "board.meeting.live": {
      const current = board.meeting;
      if (current === undefined) return Result.succeed(board);
      if ((current.guestId ?? null) !== author) {
        return Result.fail("Only whoever takes notes from this meeting can say how.");
      }
      const live = { at, notes: change.live.notes, acting: change.live.acting };
      return Result.succeed({ ...board, meeting: { ...current, live } });
    }
  }
}

/**
 * Where someone opening the board for the first time starts: the card or section it marks, else
 * its top-left section, else nothing (null), when the whole board shows.
 */
export function roomBoardStartNote(
  board: Pick<RoomBoard, "notes" | "start">,
): RoomBoardNote | null {
  const marked = board.notes.find((note) => note.id === board.start && note.kind !== "comment");
  if (marked !== undefined) return marked;
  return (
    board.notes
      .filter((note) => note.section === true)
      .sort((left, right) => left.y + left.x - (right.y + right.x) || left.y - right.y)[0] ?? null
  );
}

/**
 * The board once a thread box's turn shows on it: each task run in that box before the turn is
 * answered by it, as the box owner's, and stays in progress until a person ticks it off; one
 * someone else took since only loses its run. Any other board is left as it was.
 */
export function roomBoardWithBoxRunDone(
  board: RoomBoard,
  boxId: string,
  turn: { readonly id: string; readonly reply: string; readonly at: string },
): RoomBoard {
  const box = board.notes.find((note) => note.id === boxId && note.kind === "thread");
  const ran = (note: RoomBoardNote) =>
    note.run?.boxId === boxId && Date.parse(note.run.at) <= Date.parse(turn.at);
  if (box === undefined || !board.notes.some(ran)) return board;
  const person = box.guestId === undefined ? {} : { guestId: box.guestId };
  return {
    ...board,
    notes: board.notes.map((note) => {
      if (!ran(note)) return note;
      const { run: _run, ...rest } = note;
      if (note.assignee !== undefined && note.assignee.guestId !== box.guestId) return rest;
      return {
        ...rest,
        ...(note.done === true ? {} : { status: "doing" as const }),
        assignee: person,
        answer: { ...person, excerpt: roomTaskAnswerExcerpt(turn.reply), turnId: turn.id, boxId },
      };
    }),
  };
}

/**
 * An artifact's content after an agent wrote `next` into it: the version it replaces is kept,
 * without its own earlier one, so the card can go back one step.
 */
export function roomArtifactAfterFill(
  current: RoomArtifactContent | undefined,
  next: Omit<RoomArtifactContent, "previous">,
): RoomArtifactContent {
  if (current === undefined) return next;
  const { previous: _older, ...replaced } = current;
  return { ...next, previous: replaced };
}

const isRoomArtifactRecord = Schema.is(RoomArtifactContextRecord);
const isRoomCardsRecord = Schema.is(RoomCardsContextRecord);
const isRoomCommentRecord = Schema.is(RoomCommentContextRecord);
const decodeRoomBox = Schema.decodeUnknownOption(RoomBoxContextPayload);

/**
 * The artifact card of this share that one of a run's messages asked its agent to fill, the
 * guest message it was, if a guest's, and the thread box it went from. A guest's message carries
 * only records the owner's server attached, so the share id names a card of that server's own
 * board.
 */
export function roomArtifactRequestOf(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  shareId: GuestShareId,
):
  | {
      readonly noteId: string;
      readonly guestMessageId?: GuestMessageId;
      readonly boxId?: string;
      /** For a deck: the slides the message showed the agent, in order. */
      readonly shown?: ReadonlyArray<string>;
      /** The slides it showed, with their restore stamps then. Absent from an older client. */
      readonly restored?: NonNullable<RoomArtifactContextRecord["slidesRestored"]>;
      /** The reply gives only the slides it changes. Absent from an older client. */
      readonly changes?: true;
    }
  | undefined {
  for (const item of items) {
    if (item.type !== "user_message") continue;
    for (const record of item.context?.records ?? []) {
      if (!isRoomArtifactRecord(record) || record.shareId !== shareId) continue;
      const guestMessageId = item.context?.guest?.guestMessageId;
      return {
        noteId: record.noteId,
        ...(guestMessageId === undefined ? {} : { guestMessageId }),
        ...(record.boxId === undefined ? {} : { boxId: record.boxId }),
        ...(record.deck === undefined ? {} : { shown: record.deck.map((slide) => slide.id) }),
        ...(record.slidesRestored === undefined ? {} : { restored: record.slidesRestored }),
        ...(record.deck !== undefined && record.changes === true ? { changes: true as const } : {}),
      };
    }
  }
  return undefined;
}

/** The comment thread of this share that one of a run's messages asked its agent to answer. */
export function roomCommentRequestOf(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  shareId: GuestShareId,
): string | undefined {
  for (const item of items) {
    if (item.type !== "user_message") continue;
    for (const record of item.context?.records ?? []) {
      if (isRoomCommentRecord(record) && record.shareId === shareId) return record.noteId;
    }
  }
  return undefined;
}

/**
 * The thread box whose own thread a run's message was sent in, as the owner's server marked it.
 * Whether that thread really is the box's is for the owner's server to check.
 */
export function roomBoxRequestOf(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
): RoomBoxContextPayload | undefined {
  for (const item of items) {
    if (item.type !== "user_message") continue;
    for (const record of item.context?.records ?? []) {
      if (record.kind !== ROOM_BOX_CONTEXT_KIND || !("payload" in record)) continue;
      const box = decodeRoomBox(record.payload);
      if (Option.isSome(box)) return box.value;
    }
  }
  return undefined;
}

/** The labels of the board cards that went with a run's messages. */
export function roomCardLabelsOf(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
): ReadonlyArray<string> {
  return items
    .flatMap((item) =>
      item.type === "user_message"
        ? (item.context?.records ?? []).flatMap((record) =>
            isRoomCardsRecord(record) ? record.cards.map((card) => card.label) : [],
          )
        : [],
    )
    .slice(0, ROOM_BOX_CARD_LABELS_MAX);
}

/** The board cards that went with a run's messages, as arrows name them. */
export function roomCardRefsOf(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
): ReadonlyArray<string> {
  return items
    .flatMap((item) =>
      item.type === "user_message"
        ? (item.context?.records ?? []).flatMap((record) =>
            isRoomCardsRecord(record)
              ? record.cards.flatMap((card) => (card.ref === undefined ? [] : [card.ref]))
              : [],
          )
        : [],
    )
    .slice(0, ROOM_BOX_CARD_LABELS_MAX);
}

/**
 * The board with the lines that carried `refs` into a thread box marked sent at `at`: `sentAt`
 * into the box or its artifact, `sentFor` into a card other boxes reach, `sentCards` from a
 * section. With `settled`, the run that carried them ended: those sent marks get a done mark
 * beside them, or a failed run's are dropped so the cards go again.
 */
export function roomBoardWithCardsSent(
  board: RoomBoard,
  boxId: string,
  artifactId: string | undefined,
  refs: ReadonlyArray<string>,
  at: string,
  settled?: "done" | "failed",
): RoomBoard {
  const edges = board.edges ?? [];
  const box = roomBoxRef(boxId);
  // The artifacts the box has a line to, each as the one it shows: a view's is its source.
  const sources = edges.flatMap((edge) => {
    const source =
      edge.from === box
        ? roomArtifactSource(board, roomBoardNoteOfRef(board, edge.to)?.id)
        : undefined;
    return source === undefined ? [] : [roomBoardNoteRef(source.id)];
  });
  // A prompt naming none, as one asked from a comment thread, still found its cards on the
  // artifact the box rewrites, the first one it has a line to, as the board finds them.
  const named = roomArtifactSource(board, artifactId);
  const artifact =
    artifactId === undefined
      ? sources[0]
      : named === undefined
        ? undefined
        : roomBoardNoteRef(named.id);
  const rewrites = artifact !== undefined && sources.includes(artifact);
  const roots = new Set([box, ...(rewrites ? [artifact] : [])]);
  const sent = new Set(refs.filter((ref) => !roots.has(ref)));
  // Every card a prompt from this box carries, as it finds them: along lines into the box or its
  // artifact, and into those cards, never through another box. A section's line carries its cards.
  const reached = new Set<string>();
  const held = new Map<string, ReadonlyArray<string>>();
  let frontier = [...roots];
  while (frontier.length > 0) {
    const next: Array<string> = [];
    for (const edge of edges) {
      if (!frontier.includes(edge.to) || roots.has(edge.from) || reached.has(edge.from)) continue;
      const note = roomBoardNoteOfRef(board, edge.from);
      if (note === undefined || note.kind === "thread") continue;
      reached.add(edge.from);
      next.push(edge.from);
      if (note.section !== true) continue;
      const cards = roomSectionCarried(board, note).map((card) => roomBoardNoteRef(card.id));
      held.set(edge.from, cards);
      for (const ref of cards) {
        if (roots.has(ref) || reached.has(ref)) continue;
        reached.add(ref);
        next.push(ref);
      }
    }
    frontier = next;
  }
  let changed = false;
  const next = edges.map((edge) => {
    const cards = held.get(edge.from);
    if (settled !== undefined) {
      const carried =
        cards !== undefined
          ? (roots.has(edge.to) || reached.has(edge.to)) && cards.some((ref) => sent.has(ref))
          : sent.has(edge.from) && (roots.has(edge.to) || reached.has(edge.to));
      if (!carried) return edge;
      const took = cards?.filter((ref) => sent.has(ref));
      const after =
        settled === "done"
          ? roomEdgeDone(edge, boxId, roots.has(edge.to), took, at)
          : roomEdgeToSendAgain(
              edge,
              took !== undefined
                ? { kind: "cards", cards: took, boxId }
                : roots.has(edge.to)
                  ? { kind: "shared" }
                  : { kind: "box", boxId },
            );
      if (after !== edge) changed = true;
      return after;
    }
    if (cards !== undefined) {
      const took = cards.filter((ref) => sent.has(ref));
      if (took.length === 0 || (!roots.has(edge.to) && !reached.has(edge.to))) return edge;
      const before = edge.sentCards?.[boxId] ?? {};
      if (took.every((ref) => before[ref] === at)) return edge;
      const marks = Object.fromEntries([
        ...Object.entries(before).filter(([ref]) => cards.includes(ref) && !took.includes(ref)),
        ...took.map((ref) => [ref, at] as const),
      ]);
      changed = true;
      return { ...edge, sentCards: { ...edge.sentCards, [boxId]: marks } };
    }
    if (!sent.has(edge.from)) return edge;
    if (roots.has(edge.to)) {
      if (edge.sentAt === at) return edge;
      changed = true;
      return { ...edge, sentAt: at };
    }
    if (!reached.has(edge.to) || edge.sentFor?.[boxId] === at) return edge;
    changed = true;
    return { ...edge, sentFor: { ...edge.sentFor, [boxId]: at } };
  });
  return changed ? { ...board, edges: next } : board;
}

/** An edge with the sent marks a finished run from `boxId` carried along it marked done. */
function roomEdgeDone(
  edge: RoomBoardEdge,
  boxId: string,
  shared: boolean,
  took: ReadonlyArray<string> | undefined,
  at: string,
): RoomBoardEdge {
  if (took !== undefined) {
    const sent = edge.sentCards?.[boxId] ?? {};
    const before = edge.doneCards?.[boxId] ?? {};
    const done = took.filter((ref) => sent[ref] !== undefined && before[ref] !== at);
    if (done.length === 0) return edge;
    // Like the sent marks, only cards the line still carries keep theirs.
    const marks = Object.fromEntries([
      ...Object.entries(before).filter(([ref]) => sent[ref] !== undefined),
      ...done.map((ref) => [ref, at] as const),
    ]);
    return { ...edge, doneCards: { ...edge.doneCards, [boxId]: marks } };
  }
  if (shared) {
    return edge.sentAt === undefined || edge.doneAt === at ? edge : { ...edge, doneAt: at };
  }
  return edge.sentFor?.[boxId] === undefined || edge.doneFor?.[boxId] === at
    ? edge
    : { ...edge, doneFor: { ...edge.doneFor, [boxId]: at } };
}

const withoutKeys = <V>(record: Readonly<Record<string, V>>, keys: ReadonlyArray<string>) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));

/** Which of a line's sent and done marks go: every one, some cards' of a section's line, the
 * shared ones of a line into a box or its artifact, or one box's on a line between cards. */
type RoomEdgeMarks =
  | { readonly kind: "all" }
  | { readonly kind: "cards"; readonly cards: ReadonlyArray<string>; readonly boxId?: string }
  | { readonly kind: "shared" }
  | { readonly kind: "box"; readonly boxId: string };

/** An edge without those marks, so the next prompt carries its card again. */
function roomEdgeToSendAgain(edge: RoomBoardEdge, marks: RoomEdgeMarks): RoomBoardEdge {
  if (marks.kind === "all") {
    const {
      sentAt: _a,
      sentFor: _b,
      sentCards: _c,
      doneAt: _d,
      doneFor: _e,
      doneCards: _f,
      ...rest
    } = edge;
    return Object.keys(rest).length === Object.keys(edge).length ? edge : rest;
  }
  if (marks.kind === "shared") {
    if (edge.sentAt === undefined && edge.doneAt === undefined) return edge;
    const { sentAt: _sentAt, doneAt: _doneAt, ...rest } = edge;
    return rest;
  }
  const { sentFor, doneFor, sentCards, doneCards } = edge;
  if (marks.kind === "box") {
    if (sentFor?.[marks.boxId] === undefined && doneFor?.[marks.boxId] === undefined) return edge;
    const { sentFor: _sentFor, doneFor: _doneFor, ...rest } = edge;
    const others = (byBox: RoomBoardEdge["sentFor"]) => withoutKeys(byBox ?? {}, [marks.boxId]);
    const some = (byBox: Record<string, string>) => Object.keys(byBox).length > 0;
    return {
      ...rest,
      ...(some(others(sentFor)) ? { sentFor: others(sentFor) } : {}),
      ...(some(others(doneFor)) ? { doneFor: others(doneFor) } : {}),
    };
  }
  const named = (boxId: string) => marks.boxId === undefined || marks.boxId === boxId;
  const marked = (byBox: RoomBoardEdge["sentCards"]) =>
    Object.entries(byBox ?? {}).some(
      ([boxId, cards]) => named(boxId) && marks.cards.some((ref) => cards[ref] !== undefined),
    );
  if (!marked(sentCards) && !marked(doneCards)) return edge;
  const left = (byBox: NonNullable<RoomBoardEdge["sentCards"]>) =>
    Object.fromEntries(
      Object.entries(byBox).map(([boxId, cards]) => [
        boxId,
        named(boxId) ? withoutKeys(cards, marks.cards) : cards,
      ]),
    );
  return {
    ...edge,
    ...(sentCards === undefined ? {} : { sentCards: left(sentCards) }),
    ...(doneCards === undefined ? {} : { doneCards: left(doneCards) }),
  };
}

/**
 * When a card last changed in a way a prompt from `boxId` should carry again: its text or status
 * edited, a reply in its thread (except this box's own agent's answer), or new content an agent
 * wrote into it. Undefined for a card unchanged since it was added.
 */
export function roomBoardCardChangedAt(note: RoomBoardNote, boxId: string): string | undefined {
  const times = [
    note.editedAt,
    ...(note.replies ?? []).flatMap((reply) => (reply.agent?.boxId === boxId ? [] : [reply.at])),
    note.artifact?.updatedAt,
    note.changes?.updatedAt,
  ].filter((time): time is string => time !== undefined);
  return times.reduce<string | undefined>(
    (latest, time) =>
      latest === undefined || Date.parse(time) > Date.parse(latest) ? time : latest,
    undefined,
  );
}

/** What a run was asked, without the chips its cards and artifact left in the text. */
export const roomRunPromptText = (items: ReadonlyArray<OrchestrationV2TurnItem>): string =>
  replaceComposerContextReferences(
    [...items]
      .sort((left, right) => left.ordinal - right.ordinal)
      .flatMap((item) => (item.type === "user_message" ? [item.text] : []))[0] ?? "",
    () => "",
  );

/** The last thing the agent said in a run, whole, or "" when it said nothing. */
export const roomRunReplyText = (items: ReadonlyArray<OrchestrationV2TurnItem>): string =>
  [...items]
    .sort((left, right) => left.ordinal - right.ordinal)
    .flatMap((item) =>
      item.type === "assistant_message" && !item.streaming ? [item.text.trim()] : [],
    )
    .findLast((text) => text !== "") ?? "";

/** The note an arrow or a card names (`note:<id>`), if the board has it. */
export const roomBoardNoteOfRef = (board: RoomBoard | undefined, ref: string) =>
  board?.notes.find((note) => roomBoardNoteRef(note.id) === ref);

/** How big a section is until someone resizes it. */
export const ROOM_BOARD_SECTION_SIZE: RoomBoardSize = { w: 640, h: 420 };
const PIN_SIZE: RoomBoardSize = { w: 32, h: 32 };
const NOTE_SIZES: Partial<Record<NonNullable<RoomBoardNote["kind"]>, RoomBoardSize>> = {
  artifact: { w: 380, h: 400 },
  thread: { w: 340, h: 460 },
  code: { w: 560, h: 420 },
  "pull-request": { w: 360, h: 300 },
  comment: PIN_SIZE,
  task: ROOM_BOARD_TASK_SIZE,
};

/** How wide new plain text is. */
export const ROOM_BOARD_TEXT_WIDTH = 240;
/** Plain text's type size at each of its sizes, in board pixels; its lines are 1.375 of it. */
export const ROOM_BOARD_TEXT_PX: Readonly<Record<RoomBoardTextSize, number>> = {
  small: 16,
  medium: 24,
  large: 40,
  huge: 64,
};
/** How big a new shape is. */
export const ROOM_BOARD_SHAPE_SIZE: RoomBoardSize = { w: 200, h: 200 };
/** A shape's fill until someone picks one. */
export const ROOM_BOARD_SHAPE_COLOR: RoomBoardNoteColor = "blue";

/** About how tall plain text runs at its width, for where nothing can measure it. */
export function roomBoardTextHeight(
  note: Pick<RoomBoardNote, "size"> & {
    readonly text?: string | undefined;
    readonly textStyle: RoomBoardTextStyle;
  },
): number {
  const px = ROOM_BOARD_TEXT_PX[note.textStyle.size];
  const perLine = Math.max(1, Math.floor((note.size?.w ?? ROOM_BOARD_TEXT_WIDTH) / (px * 0.55)));
  const lines = (note.text ?? "")
    .split(/\r?\n/)
    .reduce((total, line) => total + Math.max(1, Math.ceil(line.length / perLine)), 0);
  return Math.ceil(lines * px * 1.375);
}

/** A card's size as the board draws it, or about, until someone resizes it. */
export const roomBoardNoteSize = (
  note: Pick<RoomBoardNote, "kind" | "size" | "section" | "textStyle"> & {
    readonly text?: string | undefined;
  },
): RoomBoardSize =>
  note.textStyle !== undefined
    ? {
        w: note.size?.w ?? ROOM_BOARD_TEXT_WIDTH,
        h: roomBoardTextHeight({ ...note, textStyle: note.textStyle }),
      }
    : (note.size ??
      (note.section === true
        ? ROOM_BOARD_SECTION_SIZE
        : note.kind === undefined
          ? ROOM_BOARD_NOTE_SIZE
          : (NOTE_SIZES[note.kind] ?? ROOM_BOARD_NOTE_SIZE)));

/**
 * The cards in a section: those whose middle is inside it, as dragging it carries them. Never
 * sections, boxes or comments.
 */
export function roomSectionCards(
  board: Pick<RoomBoard, "notes">,
  section: RoomBoardNote,
): ReadonlyArray<RoomBoardNote> {
  if (section.section !== true) return [];
  return board.notes.filter((note) => {
    if (note.section === true || note.kind === "thread" || note.kind === "comment") return false;
    if (note.pinnedTo !== undefined) return false;
    return middleInside(note, section);
  });
}

const middleInside = (note: RoomBoardNote, section: RoomBoardNote): boolean => {
  const area = roomBoardNoteSize(section);
  const size = roomBoardNoteSize(note);
  const x = note.x + size.w / 2;
  const y = note.y + size.h / 2;
  return x >= section.x && x <= section.x + area.w && y >= section.y && y <= section.y + area.h;
};

/**
 * What a line from a section carries, each as if it had a line of its own: the section's cards,
 * and the comment threads whose pin is inside it. Read whenever a line is, so one moved in or out
 * later counts or stops counting. A comment on a slide is not carried: it reaches an agent only
 * in a prompt someone sends with it.
 */
export function roomSectionCarried(
  board: Pick<RoomBoard, "notes">,
  section: RoomBoardNote,
): ReadonlyArray<RoomBoardNote> {
  if (section.section !== true) return [];
  const cards = new Set(roomSectionCards(board, section));
  return board.notes.filter(
    (note) =>
      cards.has(note) ||
      (note.kind === "comment" && note.anchor === undefined && middleInside(note, section)),
  );
}

/** A thread box as lines name it: the room thread's own card, or a thread note. */
export const roomBoxRef = (boxId: string): string =>
  boxId === ROOM_BOARD_ROOM_BOX
    ? roomBoardCardRef(ROOM_BOARD_THREAD_CARD)
    : roomBoardNoteRef(boxId);

/** The thread box a line from `ref` starts at, or undefined when it starts at anything else. */
export function roomBoxIdOfRef(board: RoomBoard, ref: string): string | undefined {
  if (ref === roomBoardCardRef(ROOM_BOARD_THREAD_CARD)) return ROOM_BOARD_ROOM_BOX;
  const note = roomBoardNoteOfRef(board, ref);
  return note?.kind === "thread" ? note.id : undefined;
}

/** Whose agent a thread box is: a guest's, or null for the owner's. */
export const roomBoxPerson = (board: RoomBoard, boxId: string): GuestId | null =>
  boxId === ROOM_BOARD_ROOM_BOX
    ? null
    : (board.notes.find((note) => note.id === boxId)?.guestId ?? null);

/**
 * Every thread box a card at `ref` would go to with a prompt: the box itself, a box whose artifact
 * it is, and those its lines lead to, or the lines of a section it is in, as a prompt from a box
 * finds its cards.
 */
export function roomBoxesReachedFrom(board: RoomBoard, ref: string): ReadonlySet<string> {
  const edges = board.edges ?? [];
  const sections = board.notes.filter((note) => note.section === true);
  const boxes = new Set<string>();
  const seen = new Set([ref]);
  let frontier = [ref];
  while (frontier.length > 0) {
    const next: Array<string> = [];
    for (const at of frontier) {
      const box = roomBoxIdOfRef(board, at);
      if (box !== undefined) {
        boxes.add(box);
        continue;
      }
      const note = roomBoardNoteOfRef(board, at);
      for (const section of sections) {
        const holder = roomBoardNoteRef(section.id);
        if (note === undefined || seen.has(holder)) continue;
        if (!roomSectionCarried(board, section).includes(note)) continue;
        seen.add(holder);
        next.push(holder);
      }
      const artifact = note?.kind === "artifact";
      for (const edge of edges) {
        const rewriter = artifact && edge.to === at ? roomBoxIdOfRef(board, edge.from) : undefined;
        if (rewriter !== undefined) boxes.add(rewriter);
        if (edge.from === at && !seen.has(edge.to)) {
          seen.add(edge.to);
          next.push(edge.to);
        }
      }
    }
    frontier = next;
  }
  return boxes;
}

/**
 * The lines that go once these tasks are done: each one's own line into a thread box, and a
 * section's when every card in the section is then a done task. A section holding an open task or
 * any other card keeps its line. Taking a line away only ever gives an agent less.
 */
export function roomLinesOfDoneTasks(
  board: RoomBoard,
  taskIds: ReadonlyArray<string>,
): ReadonlyArray<RoomBoardEdge> {
  const ticked = board.notes.filter((note) => note.kind === "task" && taskIds.includes(note.id));
  if (ticked.length === 0) return [];
  const done = (note: RoomBoardNote) =>
    note.kind === "task" && (note.done === true || ticked.includes(note));
  const finished = board.notes.filter((section) => {
    const cards = roomSectionCards(board, section);
    return cards.some((card) => ticked.includes(card)) && cards.every(done);
  });
  const from = new Set([...ticked, ...finished].map((note) => roomBoardNoteRef(note.id)));
  return (board.edges ?? []).filter(
    (edge) => from.has(edge.from) && roomBoxIdOfRef(board, edge.to) !== undefined,
  );
}

/**
 * Whether a line carries its card to an agent not `person`'s (null for the owner). Only a box's
 * own person pins a line into it or has it carry a card again.
 */
const reachesSomeoneElsesBox = (board: RoomBoard, edge: RoomBoardEdge, person: GuestId | null) =>
  [...roomBoxesReachedFrom(board, edge.to)].some((boxId) => roomBoxPerson(board, boxId) !== person);

/** Whether a line is pinned into an agent not `person`'s, so only that agent's person may redraw it. */
export const isRoomEdgePinnedForSomeoneElse = (
  board: RoomBoard,
  edge: RoomBoardEdge,
  person: GuestId | null,
) => edge.pinned === true && reachesSomeoneElsesBox(board, edge, person);

/**
 * The thread box whose changes a code window shows: the first one with a line into it, which the
 * board keeps the only one. Undefined once no box has a line to it.
 */
export function roomWindowBoxId(board: RoomBoard, noteId: string): string | undefined {
  const ref = roomBoardNoteRef(noteId);
  for (const edge of board.edges ?? []) {
    if (edge.to !== ref) continue;
    const boxId = roomBoxIdOfRef(board, edge.from);
    if (boxId !== undefined) return boxId;
  }
  return undefined;
}

/** The code windows that show this thread box's changes. */
export const roomBoxCodeWindows = (board: RoomBoard, boxId: string): ReadonlyArray<RoomBoardNote> =>
  board.notes.filter((note) => note.kind === "code" && roomWindowBoxId(board, note.id) === boxId);

/** A pull request window as a card's label names it: 'Pull request #12 "Fix login"'. */
export function roomPullRequestLabel(note: Pick<RoomBoardNote, "url" | "pullRequest">): string {
  const ref = note.url === undefined ? null : roomPullRequestOf(note.url);
  const title = note.pullRequest?.pullRequest?.title.trim().replace(/\s+/g, " ") ?? "";
  if (ref === null) return "Pull request";
  return title === ""
    ? `Pull request ${ref.repository}#${ref.number}`
    : `Pull request #${ref.number} "${title}"`;
}

/** A link card as a card's label names it: "Figma link from Sam", "Link from Sam", "Image from Sam". */
export function roomLinkLabel(url: string | undefined, by: string, image = false): string {
  if (image) return `Image from ${by}`;
  const embed = url === undefined ? null : roomEmbedOf(url);
  return embed === null || embed.source === "web"
    ? `Link from ${by}`
    : `${embed.name} link from ${by}`;
}

/**
 * What a prompt carries of a link card: its title (the one someone gave it, else the one read
 * from the address) and the address, which the agent opens with its own tools. Never the page.
 */
export function roomLinkPromptText(note: Pick<RoomBoardNote, "text" | "url" | "image">): string {
  const title =
    note.text.trim() ||
    (note.image !== undefined
      ? `An image, ${note.image.w} by ${note.image.h} pixels`
      : note.url === undefined
        ? ""
        : roomEmbedOf(note.url)?.title);
  return [title, note.url].filter(Boolean).join("\n");
}

/** What people call an element of a page, by its tag. */
export const ROOM_MARK_NOUNS: Readonly<Record<string, string>> = {
  a: "link",
  button: "button",
  img: "image",
  svg: "image",
  video: "video",
  p: "paragraph",
  li: "list item",
  input: "field",
  textarea: "field",
  select: "field",
  table: "table",
  form: "form",
  nav: "menu",
  header: "header",
  footer: "footer",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
};
const MARK_WHERE_LENGTH = 60;

// A page's text is untrusted and may be long: one line, cut, and never able to close a code span.
const markLine = (text: string | undefined, max: number) => {
  const line = (text ?? "").replace(/[\s`]+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

/** Where a marked note points, in words for people: `On the "Get a quote" button:`. */
export function roomMarkWhere(mark: RoomBoardMark): string {
  const quote = markLine(mark.quote, MARK_WHERE_LENGTH);
  if (quote !== "") return `On "${quote}":`;
  const noun = ROOM_MARK_NOUNS[mark.tag ?? ""];
  const text = markLine(mark.text, MARK_WHERE_LENGTH);
  if (text === "") return noun === undefined ? "On this part of the page:" : `On the ${noun}:`;
  return `On the "${text}" ${noun ?? "part"}:`;
}

/**
 * A marked note as a prompt carries it: the element as the page's source has it, then what the
 * person wrote, without the line that said where in words when it still starts the note.
 */
export function roomMarkPromptText(note: Pick<RoomBoardNote, "text" | "mark">): string {
  const text = note.text.trim();
  const { mark } = note;
  if (mark === undefined || text === "") return text;
  const where = roomMarkWhere(mark);
  const said = text.startsWith(where) ? text.slice(where.length).trim() : text;
  const tag = markLine(mark.tag, 32);
  const noun = ROOM_MARK_NOUNS[tag] ?? (tag === "" ? "element" : `<${tag}> element`);
  const reads = markLine(mark.text, ROOM_BOARD_MARK_TEXT_MAX_LENGTH);
  const quote = markLine(mark.quote, ROOM_BOARD_MARK_TEXT_MAX_LENGTH);
  const detail = [
    `${/^[aeio]/.test(noun) ? "an" : "a"} ${noun}${reads === "" ? "" : ` reading "${reads}"`}`,
    ...(quote === "" ? [] : [`the selected text "${quote}"`]),
  ].join(", ");
  const selector = markLine(mark.selector, ROOM_BOARD_MARK_SELECTOR_MAX_LENGTH);
  return `On the element matching \`${selector}\` (${detail}): ${said}`;
}

/**
 * Who last edited a card's text or a task's status: a guest, null for the owner, undefined when
 * nobody did or it is not known. A card from before `editedBy` was kept reads its `changed`.
 */
export function roomCardEditor(
  note: Pick<RoomBoardNote, "editedAt" | "editedBy" | "changed">,
): GuestId | null | undefined {
  if (note.editedAt === undefined) return undefined;
  if (note.editedBy !== undefined) return note.editedBy;
  return note.changed?.at === note.editedAt ? (note.changed.guestId ?? null) : undefined;
}

/**
 * A card's label and who wrote it, from the board, so it reads the same to everyone: "Note from
 * Sam", "Task from the owner", 'Artifact "Plan"'. `nameOf` names a guest, or with no id the
 * owner; an artifact's content is its last writer's agent's.
 */
export function roomBoardCardIdentity(
  note: RoomBoardNote,
  nameOf: (guestId: GuestId | undefined) => string | undefined,
): Pick<RoomBoardContextCard, "label" | "author" | "name" | "editedBy"> {
  const by = nameOf(note.guestId) ?? (note.guestId === undefined ? "the owner" : "a guest");
  const title = note.text.trim().replace(/\s+/g, " ");
  const label =
    note.kind === "artifact"
      ? title === ""
        ? "Artifact"
        : `Artifact "${title}"`
      : note.kind === "thread"
        ? title === ""
          ? "Thread box"
          : `Thread box "${title}"`
        : note.kind === "code"
          ? title === ""
            ? "Code window"
            : `Code window "${title}"`
          : note.kind === "pull-request"
            ? roomPullRequestLabel(note)
            : note.kind === "task"
              ? `Task from ${by}`
              : note.kind === "link"
                ? roomLinkLabel(note.url, by, note.image !== undefined)
                : note.kind === "comment"
                  ? `Comment thread from ${by}`
                  : note.pinnedTo === undefined
                    ? `Note from ${by}`
                    : `Comment from ${by} on a reply`;
  const writer = note.kind === "artifact" && note.artifact !== undefined ? note.artifact : note;
  const agent = writer !== note && note.artifact?.byHand !== true;
  const writerName = nameOf(writer.guestId);
  const editor = writer === note ? roomCardEditor(note) : undefined;
  const editorName = editor === undefined ? undefined : nameOf(editor ?? undefined);
  return {
    label: label.slice(0, 200),
    ...(editor === undefined || editor === (note.guestId ?? null)
      ? {}
      : {
          editedBy: {
            author: editor === null ? ("owner" as const) : ("guest" as const),
            ...(editorName === undefined ? {} : { name: editorName }),
          },
        }),
    author:
      writer.guestId === undefined
        ? agent
          ? "owner_agent"
          : "owner"
        : agent
          ? "guest_agent"
          : "guest",
    ...(writerName === undefined ? {} : { name: writerName }),
  };
}

/**
 * Text as a thread box or an artifact shows it: one paragraph of plain text, cut to `max`. Also
 * reads text already put on one line, as a live preview is, so table cells become "a · b".
 */
export function roomBoxExcerpt(text: string, max: number): string {
  const plain = text
    .replace(/(^|\s)(?:#{1,6}|-{3,}|\*{3,}|_{3,})(?=\s|$)/g, "$1")
    .replace(/^\s*>\s?/gm, "")
    .replace(/!?\[([^\]\n]*)\]\([^)\s]*\)/g, "$1")
    .replace(/```\w*|~~~\w*|`|\*\*|~~/g, "")
    .replace(/\s*\|[\s|:-]*/g, " · ")
    .replace(/\s+/g, " ")
    .replace(/([:.!?]) · /g, "$1 ")
    .replace(/^(?: ?· ?)+|(?: ?· ?)+$/g, "")
    .trim();
  return plain.length <= max
    ? plain
    : `${plain.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

const FENCE_LINE = /^ {0,3}(?:`{3,}|~{3,})/gm;

/**
 * What an agent's reply posts in a comment thread: its markdown without hidden characters, cut
 * at a line or a word break to what the thread keeps. A code block the cut leaves open is closed.
 */
export const roomCommentAnswer = (reply: string): string =>
  markdownCut(sanitizeLinkedPrompt(reply).text, ROOM_COMMENT_AGENT_REPLY_MAX_LENGTH);

function markdownCut(text: string, max: number): string {
  if (text.length <= max) return text;
  // Room for "…" and a closing fence.
  const head = text.slice(0, max - 5);
  const line = head.lastIndexOf("\n");
  const word = head.search(/\s\S*$/);
  const end = line >= max / 2 ? line : word >= max / 2 ? word : head.length;
  const cut = `${head
    .slice(0, end)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trimEnd()}…`;
  return (cut.match(FENCE_LINE)?.length ?? 0) % 2 === 1 ? `${cut}\n\`\`\`` : cut;
}

const HTML_DOCUMENT = /^(?:<!doctype html|<html)/i;
const HTML_FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*html(?:[ \t].*)?$/i;

/** The first ```html block of a reply that holds a whole page, or null. */
function htmlDocumentBlock(reply: string): string | null {
  const lines = reply.split(/\r?\n/);
  for (let start = 0; start < lines.length; start++) {
    const fence = HTML_FENCE_OPEN.exec(lines[start] ?? "")?.[1];
    if (fence === undefined) continue;
    const close = new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}[ \t]*$`);
    let end = start + 1;
    while (end < lines.length && !close.test(lines[end] ?? "")) end++;
    const content = lines
      .slice(start + 1, end)
      .join("\n")
      .trim();
    if (HTML_DOCUMENT.test(content)) return content;
    start = end;
  }
  return null;
}

/**
 * What an agent's reply puts in an artifact card: the page in its first ```html block that holds
 * a whole document (starting `<!doctype html` or `<html`, which is how clients tell a page from
 * markdown), or else the whole reply as markdown. Cut to what the board keeps.
 */
export function roomArtifactBody(reply: string): {
  readonly body: string;
  readonly truncated: boolean;
} {
  const full = htmlDocumentBlock(reply) ?? reply.trim();
  const max = roomArtifactMaxLength(full);
  if (full.length <= max) return { body: full, truncated: false };
  return { body: roomArtifactCut(full, max), truncated: true };
}

/** `body` cut to `max` characters, never through a character. */
export const roomArtifactCut = (body: string, max: number): string =>
  body.length <= max ? body : body.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

/** What an artifact being written shows so far: a reply's body, cut to a page's length. */
export const roomArtifactDraft = (reply: string): string =>
  roomArtifactCut(roomArtifactBody(reply).body, ROOM_ARTIFACT_MAX_LENGTH);

/**
 * A finished reply as its thread box keeps it: the page it wrote, when it holds a whole one, so
 * the box can show it as a page by name, or else its markdown, cut like a comment's answer.
 */
export const roomBoxReply = (reply: string): string =>
  markdownCut(
    htmlDocumentBlock(reply) ?? sanitizeLinkedPrompt(reply).text,
    ROOM_BOX_REPLY_MAX_LENGTH,
  );
