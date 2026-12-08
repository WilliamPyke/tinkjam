import {
  GuestId,
  type RoomBoardMention,
  type RoomBoardNote,
  type RoomSlideAnchor,
} from "@t3tools/contracts";
import { isRoomCardOwnedBy } from "@t3tools/shared/roomBoard";
import { ChevronDownIcon, ChevronRightIcon, MessageCircleIcon } from "lucide-react";
import { type ReactElement, useState } from "react";

import { cn, randomUUID } from "~/lib/utils";

import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { CommentThreadPanel } from "../RoomBoardComments";
import { type BoardPeople, boardCursorColor, boardPersonName } from "../roomBoard.logic";
import {
  type SlideMarkNote,
  type SlideThread,
  slideAnchorAt,
  slideAnchorFollowed,
  slideSpotNumbers,
} from "./slideComments.logic";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./slideEdit.logic";
import { Tip } from "./SlideFields";
import { SlideToolButton } from "./SlideTool";

type Spot = Omit<RoomSlideAnchor, "slide">;

/**
 * The board's comment threads on a deck, for the slide editor: the same threads, replies,
 * Resolve and mentions as on the board. Nothing here reaches an agent.
 */
export interface SlideCommentsLink {
  readonly people: BoardPeople;
  /** Each slide's threads, oldest first, live from the board. */
  readonly threads: ReadonlyMap<string, ReadonlyArray<SlideThread>>;
  /** "Mark up" notes on each slide's card, shown but not changed here. */
  readonly marks: ReadonlyMap<string, ReadonlyArray<SlideMarkNote>>;
  /** The thread to open as the editor opens, as picked on the board. */
  readonly opening?: string | undefined;
  /** Starts a thread at a spot on a slide; says whether the board took it. */
  readonly add: (
    noteId: string,
    slideId: string,
    spot: Spot,
    text: string,
    mentions: ReadonlyArray<RoomBoardMention>,
  ) => Promise<boolean>;
  readonly reply: (
    noteId: string,
    text: string,
    mentions: ReadonlyArray<RoomBoardMention>,
  ) => Promise<boolean>;
  readonly resolve: (noteId: string, resolved: boolean) => void;
  readonly removeReply: (noteId: string, replyId: string) => void;
  readonly remove: (noteId: string) => void;
}

interface Draft {
  readonly id: string;
  readonly slideId: string;
  readonly spot: Spot;
}

/** The Comment tool's state in the editor: placing a comment, the one open, the one being written. */
export function useSlideCommenting(link: SlideCommentsLink | undefined) {
  const [placing, setPlacing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(() => link?.opening ?? null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const close = () => {
    setOpenId(null);
    setDraft(null);
  };
  return {
    link,
    placing: link !== undefined && placing,
    openId,
    draft,
    togglePlacing: () => {
      if (link === undefined) return;
      close();
      setPlacing(!placing);
    },
    stopPlacing: () => setPlacing(false),
    open: (noteId: string | null) => {
      setDraft(null);
      setOpenId(noteId);
    },
    close,
    /** A comment begun at a spot on `slideId`; `ask` finds the element there. */
    place: (slideId: string, x: number, y: number, ask: (x: number, y: number) => void) => {
      const id = randomUUID();
      setPlacing(false);
      setDraft({ id, slideId, spot: { x: Math.round(x), y: Math.round(y) } });
      setOpenId(id);
      ask(x, y);
    },
    /** The element the slide's frame found under a spot it was asked about. */
    heard: (hit: { x: number; y: number; index: number | null }, body: string) => {
      if (draft === null || draft.spot.el !== undefined) return;
      if (draft.spot.x !== Math.round(hit.x) || draft.spot.y !== Math.round(hit.y)) return;
      setDraft({ ...draft, spot: slideAnchorAt(body, hit.x, hit.y, hit.index) });
    },
  };
}

export type SlideCommenting = ReturnType<typeof useSlideCommenting>;

/** The Comment tool on the editor's tool bar. */
export function SlideCommentTool({ commenting }: { readonly commenting: SlideCommenting }) {
  if (commenting.link === undefined) return null;
  return (
    <Tip label="Comment" side="top">
      <SlideToolButton
        aria-label="Comment"
        shortcut="C"
        aria-pressed={commenting.placing}
        onClick={commenting.togglePlacing}
      >
        <MessageCircleIcon />
      </SlideToolButton>
    </Tip>
  );
}

/** How many open comments a slide has, on its tile. */
export function SlideCommentCount({
  count,
  className,
}: {
  readonly count: number | undefined;
  readonly className?: string;
}) {
  if (count === undefined || count === 0) return null;
  return (
    <span
      aria-label={`${count} open ${count === 1 ? "comment" : "comments"}`}
      className={cn(
        "flex items-center gap-0.5 rounded-sm bg-background/90 px-1 py-0.5 text-3xs leading-none font-medium text-muted-foreground tabular-nums ring-1 ring-border",
        className,
      )}
      data-slide-comment-count
    >
      <MessageCircleIcon aria-hidden className="size-3" />
      {count}
    </span>
  );
}

const PIN = 32;

const focusOnMount = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

/**
 * The open slide's comments over the canvas, never in the slide's page: a numbered pin at each
 * open one's spot, the thread open beside its pin, and, while placing, a layer that takes the click.
 */
export function SlideCommentLayer({
  commenting,
  slideId,
  stored,
  body,
  left,
  top,
  scale,
  ask,
  onDone,
}: {
  readonly commenting: SlideCommenting;
  readonly slideId: string;
  /** The slide's page as the board has it, which the spots were placed on. */
  readonly stored: string;
  /** The page as this person sees it now, unsaved changes and all. */
  readonly body: string;
  readonly left: number;
  readonly top: number;
  readonly scale: number;
  /** Asks the slide's frame which element is under a spot. */
  readonly ask: (x: number, y: number) => void;
  /** Gives the slide the keyboard back once a thread closes. */
  readonly onDone: () => void;
}) {
  const { link, draft, openId } = commenting;
  if (link === undefined) return null;
  const threads = link.threads.get(slideId) ?? [];
  const numbers = slideSpotNumbers(threads);
  const shownAt = (spot: Spot) => {
    const at = slideAnchorFollowed(spot, stored, body);
    return { x: left + at.x * scale, y: top + at.y * scale };
  };
  const draftHere = draft !== null && draft.slideId === slideId ? draft : null;
  const openThread =
    draftHere?.id === openId ? null : (threads.find((thread) => thread.note.id === openId) ?? null);
  const draftNote: RoomBoardNote | null =
    draftHere === null
      ? null
      : {
          id: draftHere.id,
          text: "",
          x: 0,
          y: 0,
          kind: "comment",
          ...(link.people.viewer === null ? {} : { guestId: GuestId.make(link.people.viewer) }),
        };
  const note = openThread?.note ?? (draftHere?.id === openId ? draftNote : null);
  const spot = openThread?.note.anchor ?? draftHere?.spot;
  // A comment on the whole slide opens by its top-right corner.
  const pinAt =
    spot === undefined ? { x: left + SLIDE_WIDTH * scale - PIN, y: top + PIN } : shownAt(spot);
  const people = link.people;
  return (
    // Only what is drawn here takes the pointer; the slide's frame under the rest keeps it.
    <div
      className="pointer-events-none absolute inset-0 z-10 *:pointer-events-auto"
      data-slide-comments
    >
      {commenting.placing ? (
        <div
          role="button"
          tabIndex={-1}
          aria-label="Click where the comment goes"
          ref={focusOnMount}
          className="absolute cursor-crosshair outline-none"
          style={{ left, top, width: SLIDE_WIDTH * scale, height: SLIDE_HEIGHT * scale }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - rect.left) / scale;
            const y = (event.clientY - rect.top) / scale;
            commenting.place(slideId, x, y, ask);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            commenting.stopPlacing();
          }}
          data-slide-comment-placing
        />
      ) : null}
      {threads.map(({ note: thread }) => {
        if (thread.anchor === undefined) return null;
        if (thread.resolved === true && thread.id !== openId) return null;
        const at = shownAt(thread.anchor);
        const number = numbers.get(thread.id);
        const replies = thread.replies?.length ?? 0;
        return (
          <button
            key={thread.id}
            type="button"
            aria-label={`Comment${number === undefined ? "" : ` ${number}`} from ${boardPersonName(people, thread.guestId)}${
              replies === 0 ? "" : `, ${replies} ${replies === 1 ? "reply" : "replies"}`
            }${thread.resolved === true ? ", resolved" : ""}`}
            aria-expanded={openId === thread.id}
            className={cn(
              "absolute grid size-8 cursor-pointer place-items-center rounded-full rounded-bl-sm border-2 border-card text-xs font-semibold text-white shadow-paint outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              thread.resolved === true && "opacity-50",
              openId === thread.id && "ring-2 ring-primary",
            )}
            style={{
              left: at.x,
              top: at.y - PIN,
              backgroundColor: boardCursorColor(people.guests, thread.guestId),
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => commenting.open(openId === thread.id ? null : thread.id)}
            data-slide-comment-pin={thread.id}
          >
            {number ?? <MessageCircleIcon className="size-3" />}
          </button>
        );
      })}
      {draftHere === null ? null : (
        <span
          aria-hidden
          className="absolute size-8 rounded-full rounded-bl-sm border-2 border-card shadow-paint"
          style={{
            left: shownAt(draftHere.spot).x,
            top: shownAt(draftHere.spot).y - PIN,
            backgroundColor: boardCursorColor(people.guests, people.viewer ?? undefined),
          }}
        />
      )}
      {note === null ? null : (
        <CommentThreadPanel
          key={note.id}
          note={note}
          people={people}
          draft={note === draftNote}
          canEdit
          pin={{ x: pinAt.x, y: pinAt.y - PIN, width: PIN, height: PIN }}
          askBoxes={[]}
          onSend={async (text, mentions) => {
            if (note !== draftNote || draftHere === null) {
              return link.reply(note.id, text, mentions);
            }
            const taken = await link.add(note.id, slideId, draftHere.spot, text, mentions);
            if (taken) commenting.open(note.id);
            return taken;
          }}
          onAsk={() => Promise.resolve(false)}
          onRemoveReply={(replyId) => link.removeReply(note.id, replyId)}
          onReact={undefined}
          onResolve={(resolved) => link.resolve(note.id, resolved)}
          onDelete={
            note !== draftNote && isRoomCardOwnedBy(note, people.viewer)
              ? () => {
                  commenting.close();
                  link.remove(note.id);
                }
              : undefined
          }
          onClose={() => {
            commenting.close();
            onDone();
          }}
        />
      )}
    </div>
  );
}

/** A thread in the Comments tab: its number or "Slide", who wrote it, what it says. */
function ThreadRow({
  thread,
  number,
  people,
  open,
  onOpen,
}: {
  readonly thread: RoomBoardNote;
  readonly number: number | undefined;
  readonly people: BoardPeople;
  readonly open: boolean;
  readonly onOpen: () => void;
}) {
  const replies = thread.replies?.length ?? 0;
  return (
    <li>
      <button
        type="button"
        aria-pressed={open}
        className={cn(
          "flex w-full cursor-pointer items-start gap-2 rounded-md px-1.5 py-1.5 text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          open && "bg-accent",
          thread.resolved === true && "text-muted-foreground",
        )}
        onClick={onOpen}
        data-slide-comment-row={thread.id}
      >
        <span
          aria-hidden
          className="grid size-5 shrink-0 place-items-center rounded-full rounded-bl-sm text-2xs font-semibold text-white"
          style={{ backgroundColor: boardCursorColor(people.guests, thread.guestId) }}
        >
          {number ?? <MessageCircleIcon className="size-3" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-1.5 text-xs">
            <span className="truncate font-medium">{boardPersonName(people, thread.guestId)}</span>
            {number === undefined ? (
              <span className="shrink-0 text-muted-foreground">on the whole slide</span>
            ) : null}
          </span>
          <span className="line-clamp-2 text-xs [overflow-wrap:anywhere]">{thread.text}</span>
          {replies === 0 ? null : (
            <span className="text-2xs text-muted-foreground">
              {replies} {replies === 1 ? "reply" : "replies"}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * The Comments tab: this slide's threads, open first and resolved folded under "Resolved", with
 * its "Mark up" notes; or every slide's open threads, each with its slide's number.
 */
export function SlideCommentsTab({
  commenting,
  slides,
  slideId,
  onOpenSlide,
  onPicked,
}: {
  readonly commenting: SlideCommenting;
  readonly slides: ReadonlyArray<{ readonly id: string }>;
  readonly slideId: string;
  readonly onOpenSlide: (slideId: string) => void;
  /** A thread was picked to read, where the panel would cover it. */
  readonly onPicked: () => void;
}) {
  const [all, setAll] = useState(false);
  const [resolvedOpen, setResolvedOpen] = useState(false);
  const { link } = commenting;
  if (link === undefined) return null;
  const threads = link.threads.get(slideId) ?? [];
  const numbers = slideSpotNumbers(threads);
  const open = threads.filter((thread) => thread.note.resolved !== true);
  const resolved = threads.filter((thread) => thread.note.resolved === true);
  const marks = link.marks.get(slideId) ?? [];
  const row = (thread: SlideThread, slideNumbers: ReadonlyMap<string, number>) => (
    <ThreadRow
      key={thread.note.id}
      thread={thread.note}
      number={slideNumbers.get(thread.note.id)}
      people={link.people}
      open={commenting.openId === thread.note.id}
      onOpen={() => {
        if (thread.slideId !== slideId) onOpenSlide(thread.slideId);
        const opening = commenting.openId !== thread.note.id;
        commenting.open(opening ? thread.note.id : null);
        if (opening) onPicked();
      }}
    />
  );
  return (
    <div className="flex flex-col gap-2 px-3 pt-2.5 pb-3" data-slide-comments-tab>
      <ToggleGroup
        aria-label="Which comments"
        value={[all ? "all" : "slide"]}
        onValueChange={(next) => {
          if (next[0] === "all" || next[0] === "slide") setAll(next[0] === "all");
        }}
      >
        <Toggle value="slide">This slide</Toggle>
        <Toggle value="all">All slides</Toggle>
      </ToggleGroup>
      {all ? (
        <DeckComments slides={slides} link={link} row={row} />
      ) : (
        <>
          {open.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No open comments on this slide. Press C, then click the slide to add one.
            </p>
          ) : (
            <ol className="-mx-1.5 flex flex-col">{open.map((thread) => row(thread, numbers))}</ol>
          )}
          {resolved.length === 0 ? null : (
            <section className="flex flex-col">
              <button
                type="button"
                aria-expanded={resolvedOpen}
                className="-mx-1.5 flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-xs font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => setResolvedOpen(!resolvedOpen)}
              >
                {resolvedOpen ? (
                  <ChevronDownIcon aria-hidden className="size-3.5 text-muted-foreground" />
                ) : (
                  <ChevronRightIcon aria-hidden className="size-3.5 text-muted-foreground" />
                )}
                Resolved
                <span className="font-normal text-muted-foreground">{resolved.length}</span>
              </button>
              {resolvedOpen ? (
                <ol className="-mx-1.5 flex flex-col">
                  {resolved.map((thread) => row(thread, numbers))}
                </ol>
              ) : null}
            </section>
          )}
          {marks.length === 0 ? null : (
            <section className="flex flex-col gap-1 border-t border-border pt-2">
              <h3 className="text-xs font-medium">Marks</h3>
              <p className="text-2xs text-muted-foreground">
                Made with Mark up on the board. Change them there.
              </p>
              <ol className="flex flex-col gap-1.5">
                {marks.map((mark) => (
                  <li key={mark.id} className="flex items-start gap-2 text-xs">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-2xs font-semibold text-muted-foreground tabular-nums">
                      {mark.number ?? "·"}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {mark.text}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function DeckComments({
  slides,
  link,
  row,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string }>;
  readonly link: SlideCommentsLink;
  readonly row: (thread: SlideThread, numbers: ReadonlyMap<string, number>) => ReactElement;
}) {
  const groups = slides.flatMap((slide, index) => {
    const threads = link.threads.get(slide.id) ?? [];
    const open = threads.filter((thread) => thread.note.resolved !== true);
    return open.length === 0 ? [] : [{ slide, index, open, numbers: slideSpotNumbers(threads) }];
  });
  if (groups.length === 0) {
    return <p className="text-xs text-muted-foreground">No open comments in this deck.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {groups.map(({ slide, index, open, numbers }) => (
        <section key={slide.id} className="flex flex-col">
          <h3 className="text-xs font-medium text-muted-foreground">Slide {index + 1}</h3>
          <ol className="-mx-1.5 flex flex-col">{open.map((thread) => row(thread, numbers))}</ol>
        </section>
      ))}
    </div>
  );
}
