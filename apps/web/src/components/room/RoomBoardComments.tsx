import {
  ROOM_BOARD_MAX_REPLIES,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomBoardMention,
  type RoomBoardNote,
  type RoomBoardReaction,
  type RoomBoardReactionEmoji,
  type RoomBoardReply,
} from "@t3tools/contracts";
import { shouldPreserveAssistantLineBreaks } from "@t3tools/shared/assistantLineBreaks";
import { isRoomCardOwnedBy, roomMentionsIn } from "@t3tools/shared/roomBoard";
import {
  ArrowUpIcon,
  BotIcon,
  CircleCheckIcon,
  RotateCcwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import {
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";

import { boardTimeLabel } from "../boards/boardsHome.logic";
import { LazyChatMarkdown } from "../LazyChatMarkdown";
import { useInlineActionConfirm } from "../pullRequest/useInlineActionConfirm";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { boardChromeAt } from "./BoardChrome";
import { boardAgentIcon } from "./agentActivity.logic";
import { AgentFace, PersonFace } from "./BoardFaces";
import { MentionText, useMentionPicker } from "./BoardMentions";
import { AddReaction, ReactionChips } from "./RoomBoardReactions";
import {
  type BoardPeople,
  type BoardRect,
  type BoardSize,
  boardCommentAgentAuthor,
  boardCommentPanelSpot,
  boardCommentReplying,
  boardCursorColor,
  boardPersonName,
  boardPersonOwnName,
  boardPersonPicture,
} from "./roomBoard.logic";
import {
  boardLiveRect,
  boardLiveStyle,
  useBoardLiveDrag,
  useBoardNow,
  useCommentProgress,
} from "./roomBoardLive";
import { holdPointer } from "./roomBoardPointer";

// How far a held pointer goes before a press on a pin is a drag, not a click, in screen pixels.
const DRAG_SLOP = 4;

/** Who wrote a comment, as their own name's face, never "You"'s. */
function Avatar({
  people,
  guestId,
  large = false,
  agent,
}: {
  readonly people: BoardPeople;
  readonly guestId: string | undefined;
  readonly large?: boolean;
  /** Whose agent it is: their face with the agent kind's mark. */
  readonly agent?: { readonly model?: string | undefined } | undefined;
}) {
  const name = boardPersonOwnName(people, guestId);
  const color = boardCursorColor(people.guests, guestId);
  const imageUrl = boardPersonPicture(people, guestId);
  if (agent !== undefined) {
    return (
      <AgentFace
        name={name}
        color={color}
        imageUrl={imageUrl}
        icon={boardAgentIcon([agent.model])}
      />
    );
  }
  return (
    <PersonFace
      name={name}
      color={color}
      imageUrl={imageUrl}
      // A pin's avatar fills the teardrop its button cuts.
      className={large ? "size-full rounded-none text-sm" : "size-5 text-2xs"}
    />
  );
}

/** The sign on a pin that an agent is answering in its thread now. */
function AgentAnswering({ noteId }: { readonly noteId: string }) {
  if (useCommentProgress(noteId) === undefined) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute -right-1.5 -bottom-1.5 grid size-4 place-items-center rounded-full border border-board-hairline bg-card text-card-foreground"
    >
      <BotIcon className="size-2.5" />
    </span>
  );
}

/**
 * A comment thread on the board: a pin with its author's initial and how many replies it has.
 * Pressing it opens the thread; holding and moving it moves it.
 */
export function CommentPin({
  note,
  people,
  open,
  scale,
  itemRef,
  handle,
  movable,
  onDrag,
  onDrop,
  onToggle,
  unread,
}: {
  readonly note: RoomBoardNote;
  readonly people: BoardPeople;
  readonly open: boolean;
  /** Has a reply this viewer has not seen on this device. */
  readonly unread: boolean;
  /** Keeps the pin a readable size on screen whatever the zoom. */
  readonly scale: number;
  /** The pin as lines name it. */
  readonly itemRef: string;
  /** The grip a line is drawn from, for whoever may edit the board. */
  readonly handle: ReactNode;
  /** False when the viewer cannot edit, or the thread is not on the board yet. */
  readonly movable: boolean;
  readonly onDrag: (note: RoomBoardNote, dx: number, dy: number) => void;
  readonly onDrop: (note: RoomBoardNote) => void;
  readonly onToggle: (note: RoomBoardNote) => void;
}) {
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const replies = note.replies?.length ?? 0;
  const author = boardPersonName(people, note.guestId);
  const release = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const moved = press.current?.moved === true;
    press.current = null;
    if (moved) onDrop(note);
    else if (event.type === "pointerup") onToggle(note);
  };
  const live = boardLiveRect(note, useBoardLiveDrag(itemRef));
  return (
    <div
      className="group/item absolute size-8 origin-top-left"
      style={{
        left: note.x,
        top: note.y,
        transform: scale === 1 ? undefined : `scale(${scale})`,
        ...boardLiveStyle(note, live, scale),
      }}
      data-board-item={itemRef}
      data-board-pin
    >
      <button
        type="button"
        data-board-grip
        aria-label={`Comment from ${author}${replies === 0 ? "" : `, ${replies} ${replies === 1 ? "reply" : "replies"}`}${unread ? ", new since you last looked" : ""}${note.resolved === true ? ", resolved" : ""}`}
        aria-expanded={open}
        className={cn(
          "size-8 cursor-pointer touch-none overflow-hidden rounded-full rounded-bl-sm border-2 border-card shadow-paint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none",
          note.resolved === true && "opacity-50",
          open && "ring-2 ring-primary",
        )}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          // The board under a pin must not pan or close the thread.
          event.stopPropagation();
          holdPointer(event);
          press.current = { x: event.clientX, y: event.clientY, moved: false };
        }}
        onPointerMove={(event) => {
          const held = press.current;
          if (held === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          if (!movable) return;
          if (held.moved) return onDrag(note, event.movementX, event.movementY);
          const dx = event.clientX - held.x;
          const dy = event.clientY - held.y;
          if (Math.hypot(dx, dy) < DRAG_SLOP) return;
          held.moved = true;
          onDrag(note, dx, dy);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onClick={(event) => {
          // A pointer's press is handled when it is let go; this is the keyboard's.
          if (event.detail === 0) onToggle(note);
        }}
      >
        <Avatar people={people} guestId={note.guestId} large />
      </button>
      <AgentAnswering noteId={note.id} />
      {unread ? (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-0.5 -left-0.5 size-2.5 rounded-full border-2 border-card bg-primary"
        />
      ) : null}
      {replies === 0 ? null : (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-1.5 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full border border-board-hairline bg-card px-1 text-3xs leading-none font-medium text-muted-foreground tabular-nums"
        >
          {replies}
        </span>
      )}
      {handle}
    </div>
  );
}

// Scrolls only the thread's own list: `scrollIntoView` would scroll the page's clipped boxes
// around the board too, moving the whole board on screen.
const scrollIntoViewOnMount = (element: HTMLElement | null) => {
  let box = element?.parentElement ?? null;
  while (box !== null && !/auto|scroll/.test(getComputedStyle(box).overflowY)) {
    box = box.parentElement;
  }
  if (element === null || box === null) return;
  const below = element.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
  if (below > 0) box.scrollTop += below;
};

type InlineConfirm = ReturnType<typeof useInlineActionConfirm>;

// Like a card's hover chrome, for one comment: faded, not removed, and always shown on touch.
const COMMENT_HOVER_CHROME_CLASS =
  "transition-opacity [@media(hover:hover)]:opacity-0 group-hover/comment:opacity-100 group-focus-within/comment:opacity-100 has-[[data-popup-open]]:opacity-100";

const NO_REACTIONS: ReadonlyArray<RoomBoardReaction> = [];

function CommentEntry({
  id,
  people,
  guestId,
  agent,
  text,
  mentions,
  at,
  now,
  reactions,
  confirm,
  onReact,
  onRemove,
}: {
  /** Names the entry to the confirm its delete button asks for. */
  readonly id: string;
  readonly people: BoardPeople;
  readonly guestId: string | undefined;
  /** Set on an agent's answer: `guestId` is then whose agent. */
  readonly agent?: RoomBoardReply["agent"];
  readonly text: string;
  readonly mentions: ReadonlyArray<RoomBoardMention> | undefined;
  readonly at: string | undefined;
  readonly now: number;
  readonly reactions: ReadonlyArray<RoomBoardReaction> | undefined;
  readonly confirm: InlineConfirm;
  /** Absent for a viewer who cannot change the board. */
  readonly onReact: ((emoji: RoomBoardReactionEmoji) => void) | undefined;
  readonly onRemove: (() => void) | undefined;
}) {
  const armed = confirm.isArmed(id);
  return (
    <li ref={scrollIntoViewOnMount} className="group/comment flex flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <Avatar people={people} guestId={guestId} agent={agent} />
        <span className="min-w-0 truncate text-xs font-medium">
          {agent === undefined
            ? boardPersonName(people, guestId)
            : boardCommentAgentAuthor({ guestId, agent }, people)}
        </span>
        {at === undefined ? null : (
          <time dateTime={at} className="shrink-0 text-2xs text-muted-foreground">
            {boardTimeLabel(at, now) ?? ""}
          </time>
        )}
        <div className="ms-auto flex shrink-0 items-center gap-0.5">
          {onReact === undefined ? null : (
            <span className={cn("flex", COMMENT_HOVER_CHROME_CLASS)}>
              <AddReaction onReact={onReact} />
            </span>
          )}
          {onRemove === undefined ? null : (
            <Button
              size={armed ? "micro" : "icon-micro"}
              variant={armed ? "destructive-outline" : "ghost-muted"}
              aria-label={armed ? "Confirm delete reply" : "Delete reply"}
              {...confirm.props(id, onRemove)}
            >
              <XIcon />
              {armed ? "Delete?" : null}
            </Button>
          )}
        </div>
      </div>
      {agent === undefined ? (
        <p className="ps-6.5 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
          <MentionText text={text} mentions={mentions} />
        </p>
      ) : (
        // An agent's answer is markdown from someone's machine, so without raw HTML.
        <div className="min-w-0 ps-6.5 text-sm [overflow-wrap:anywhere]">
          <LazyChatMarkdown
            text={text}
            cwd={undefined}
            lineBreaks={shouldPreserveAssistantLineBreaks(text)}
            parseRawHtml={false}
          />
        </div>
      )}
      <ReactionChips
        reactions={reactions ?? NO_REACTIONS}
        people={people}
        onReact={onReact}
        className="ps-6.5"
      />
    </li>
  );
}

/** The line at the end of an open thread while an agent answers it, with what it is doing. */
function AgentReplying({
  noteId,
  people,
}: {
  readonly noteId: string;
  readonly people: BoardPeople;
}) {
  const progress = useCommentProgress(noteId);
  if (progress === undefined) return null;
  return (
    <li
      ref={scrollIntoViewOnMount}
      className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
    >
      <Avatar people={people} guestId={progress.guestId} agent={progress} />
      <span className="min-w-0 truncate">{boardCommentReplying(progress, people)}</span>
    </li>
  );
}

/**
 * An open comment thread, beside its pin: each comment with who wrote it and when, and a field to
 * reply. Escape closes it. `draft` is a thread not on the board yet, whose first comment its
 * field writes. `askBoxes` are the viewer's own thread boxes, whose agent they can ask to answer.
 */
export function CommentThreadPanel({
  note,
  people,
  draft,
  canEdit,
  pin,
  askBoxes,
  onSend,
  onAsk,
  onRemoveReply,
  onReact,
  onResolve,
  onDelete,
  onClose,
}: {
  readonly note: RoomBoardNote;
  readonly people: BoardPeople;
  readonly draft: boolean;
  readonly canEdit: boolean;
  /** Where the pin is on the board's surface, in screen pixels. */
  readonly pin: BoardRect;
  readonly askBoxes: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  /** Sends the first comment of a draft, or else a reply, and says whether it was taken. */
  readonly onSend: (text: string, mentions: ReadonlyArray<RoomBoardMention>) => Promise<boolean>;
  /**
   * Posts `text` as a reply, when there is any, then asks a box's agent to answer the thread.
   * Says whether the field can be cleared.
   */
  readonly onAsk: (boxId: string, text: string) => Promise<boolean>;
  readonly onRemoveReply: (replyId: string) => void;
  /**
   * Toggles the viewer's reaction on the first comment (no `replyId`) or a reply. Absent for
   * whoever may not react, and on a draft.
   */
  readonly onReact:
    | ((replyId: string | undefined, emoji: RoomBoardReactionEmoji) => void)
    | undefined;
  readonly onResolve: (resolved: boolean) => void;
  /** Absent for whoever may not delete the thread. */
  readonly onDelete: (() => void) | undefined;
  readonly onClose: () => void;
}) {
  const boardNow = useBoardNow();
  // The board's clock ticks only while a run is in flight, so the one open thread keeps its own.
  const [openNow, setOpenNow] = useState(Date.now);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a wall-clock tick so "2m ago" stays true while the thread is open
  useEffect(() => {
    const timer = window.setInterval(() => setOpenNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const now = Math.max(boardNow, openNow);
  const [text, setText] = useState("");
  // People picked with `@` for what the field says; kept while the text still names them.
  const [picked, setPicked] = useState<ReadonlyArray<RoomBoardMention>>([]);
  const mention = useMentionPicker((pick) => {
    setText(pick.text.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH));
    setPicked((current) => [...current, pick.mention]);
  });
  const [sending, setSending] = useState(false);
  const replies = note.replies ?? [];
  const full = replies.length >= ROOM_BOARD_MAX_REPLIES;
  const resolved = note.resolved === true;
  const confirm = useInlineActionConfirm(note.id);
  const deleteArmed = confirm.isArmed("thread");
  const panel = useRef<HTMLElement | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [area, setArea] = useState<(BoardSize & { readonly top: number }) | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the thread inside the board, whose size only the browser knows, before it paints
  useLayoutEffect(() => {
    const board = panel.current?.parentElement;
    if (board === null || board === undefined) return;
    const measure = () => {
      const { top } = board.getBoundingClientRect();
      const headers = board.parentElement === null ? [] : boardChromeAt(board.parentElement, "top");
      setArea({
        width: board.clientWidth,
        height: board.clientHeight,
        top: Math.max(0, ...headers.map((header) => header.getBoundingClientRect().bottom - top)),
      });
    };
    measure();
    return observeResize(board, measure);
  }, []);
  const spot = area === null ? null : boardCommentPanelSpot(pin, area);
  const placed = spot !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the field cannot take focus while the panel is hidden for measuring, so it is focused once placed
  useLayoutEffect(() => {
    if (returnFocus.current === null && document.activeElement instanceof HTMLElement) {
      returnFocus.current = document.activeElement;
    }
    if (placed) panel.current?.querySelector("textarea")?.focus({ preventScroll: true });
  }, [placed]);
  const close = () => {
    const remembered = returnFocus.current;
    let focused = false;
    if (remembered?.isConnected === true) {
      remembered.focus({ preventScroll: true });
      focused = document.activeElement === remembered;
    }
    if (!focused) {
      const board =
        panel.current?.closest<HTMLElement>('[role="application"]') ??
        document.querySelector<HTMLElement>('[role="application"]');
      board?.focus({ preventScroll: true });
    }
    onClose();
  };
  const send = async () => {
    const body = text.trim();
    if (body === "" || sending) return;
    setSending(true);
    const taken = await onSend(body, roomMentionsIn(picked, body));
    setSending(false);
    if (taken) {
      setText("");
      setPicked([]);
    }
  };
  const ask = async (boxId: string) => {
    if (sending) return;
    setSending(true);
    const taken = await onAsk(boxId, text.trim());
    setSending(false);
    if (taken) setText("");
  };
  // The question and the answer each take a reply.
  const canAsk =
    !draft &&
    askBoxes.length > 0 &&
    replies.length + (text.trim() === "" ? 1 : 2) <= ROOM_BOARD_MAX_REPLIES;
  return (
    <section
      ref={panel}
      aria-label={draft ? "New comment" : "Comments"}
      data-board-overlay
      data-board-text
      className={cn(
        "absolute z-30 flex w-72 cursor-default flex-col rounded-xl rounded-tl-sm border border-board-hairline bg-card text-card-foreground shadow-board",
        spot === null && "invisible",
      )}
      style={
        spot === null
          ? undefined
          : ({
              left: spot.left,
              top: spot.top,
              "--comment-panel-keyboard-lift":
                spot.bottom === undefined
                  ? "var(--software-keyboard-inset, 0px)"
                  : `max(0px, calc(var(--software-keyboard-inset, 0px) - ${spot.bottom}px))`,
              bottom:
                spot.bottom === undefined
                  ? undefined
                  : `calc(${spot.bottom}px + var(--comment-panel-keyboard-lift))`,
              maxHeight: `max(0px, calc(${spot.maxHeight}px - var(--comment-panel-keyboard-lift)))`,
            } as CSSProperties)
      }
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        // A menu opened from the thread is portalled elsewhere, and closes itself.
        const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
        if (event.key !== "Escape" || !inside) return;
        event.stopPropagation();
        close();
      }}
    >
      <header className="flex shrink-0 items-center gap-1 py-1.5 ps-3 pe-1.5">
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold">
          {draft ? "New comment" : resolved ? "Resolved" : "Comment"}
        </h2>
        {draft || !canEdit ? null : (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={resolved ? "Reopen" : "Resolve"}
                  onClick={() => onResolve(!resolved)}
                />
              }
            >
              {resolved ? <RotateCcwIcon /> : <CircleCheckIcon />}
            </TooltipTrigger>
            <TooltipPopup side="bottom">{resolved ? "Reopen" : "Resolve"}</TooltipPopup>
          </Tooltip>
        )}
        {draft || onDelete === undefined ? null : (
          <Button
            size={deleteArmed ? "compact" : "icon-xs"}
            variant={deleteArmed ? "destructive-outline" : "ghost-muted"}
            aria-label={
              deleteArmed
                ? `Confirm delete ${replies.length === 0 ? "comment" : "comments"}`
                : `Delete ${replies.length === 0 ? "comment" : "comments"}`
            }
            {...confirm.props("thread", onDelete)}
          >
            <Trash2Icon />
            {deleteArmed ? "Delete?" : null}
          </Button>
        )}
        <Button size="icon-xs" variant="ghost-muted" aria-label="Close" onClick={close}>
          <XIcon />
        </Button>
      </header>
      {draft ? null : (
        <ol
          data-board-scroll
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-2.5"
        >
          <CommentEntry
            id="first"
            people={people}
            guestId={note.guestId}
            text={note.text}
            mentions={note.mentions}
            at={note.createdAt}
            now={now}
            reactions={note.reactions}
            confirm={confirm}
            onReact={onReact === undefined ? undefined : (emoji) => onReact(undefined, emoji)}
            onRemove={undefined}
          />
          {replies.map((reply) => (
            <CommentEntry
              key={reply.id}
              id={`reply:${reply.id}`}
              people={people}
              guestId={reply.guestId}
              agent={reply.agent}
              text={reply.text}
              mentions={reply.mentions}
              at={reply.at}
              now={now}
              reactions={reply.reactions}
              confirm={confirm}
              onReact={onReact === undefined ? undefined : (emoji) => onReact(reply.id, emoji)}
              onRemove={
                canEdit && isRoomCardOwnedBy(reply, people.viewer)
                  ? () => onRemoveReply(reply.id)
                  : undefined
              }
            />
          ))}
          <AgentReplying noteId={note.id} people={people} />
        </ol>
      )}
      {!canEdit ? null : full ? (
        <p className="shrink-0 border-t border-board-hairline px-3 py-2 text-2xs text-muted-foreground">
          This comment has {ROOM_BOARD_MAX_REPLIES} replies. Start a new one to keep talking.
        </p>
      ) : (
        <form
          className={cn(
            "flex shrink-0 items-end gap-1.5 p-2",
            !draft && "border-t border-board-hairline",
          )}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <Textarea
            size="sm"
            rows={1}
            aria-label={draft ? "Comment" : "Reply"}
            placeholder={draft ? "Add a comment" : "Reply"}
            value={text}
            readOnly={sending}
            maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
            onChange={(event) => {
              setText(event.target.value);
              mention.track(event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (mention.keyDown(event)) return;
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void send();
            }}
            onBlur={mention.close}
          />
          {mention.popup}
          {text.length < ROOM_BOARD_NOTE_MAX_LENGTH - 40 ? null : (
            <span className="shrink-0 pb-1.5 text-2xs text-muted-foreground tabular-nums">
              {text.length}/{ROOM_BOARD_NOTE_MAX_LENGTH}
            </span>
          )}
          {canAsk ? (
            <Menu>
              <MenuTrigger
                disabled={sending}
                render={<Button size="icon-sm" variant="ghost-muted" aria-label="Ask an agent" />}
              >
                <BotIcon />
              </MenuTrigger>
              <MenuPopup align="end" side="top">
                {askBoxes.map((box) => (
                  <MenuItem key={box.id} onClick={() => void ask(box.id)}>
                    {box.label}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          ) : null}
          <Button
            type="submit"
            size="icon-sm"
            aria-label={draft ? "Post comment" : "Send reply"}
            disabled={text.trim() === "" || sending}
          >
            <ArrowUpIcon />
          </Button>
        </form>
      )}
    </section>
  );
}
