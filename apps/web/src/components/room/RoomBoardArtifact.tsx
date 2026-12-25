import {
  ROOM_ARTIFACT_MAX_LENGTH,
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  ROOM_SLIDE_MAX_LENGTH,
  isRoomBoardUrl,
  type RoomArtifactContent,
  type RoomBoardMark,
  type RoomBoardNote,
  type RoomBoxProgress,
} from "@t3tools/contracts";
import {
  CheckIcon,
  CodeXmlIcon,
  HistoryIcon,
  PencilIcon,
  PenLineIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  type RefObject,
  Suspense,
  lazy,
  use,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";

import { useRelativeTimeState } from "~/hooks/useRelativeTimeState";
import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { LazyChatMarkdown } from "../LazyChatMarkdown";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BOARD_CARD_TOUCH_CLASS, BoardChip } from "./BoardChrome";
import {
  BOARD_MARK_MESSAGE,
  type BoardMarkPick,
  type BoardMarkPin,
  type BoardPageLink,
  type BoardPageLinkSaid,
  boardMarkMessage,
  boardPageLinkOf,
  boardPageWithMarks,
} from "./boardMark.logic";
import { boardOwnHosts } from "./boardFrameCheck";
import { BoardContextMenu, type CardAction } from "./RoomBoardCardMenu";
import { BoardPageCover, useBoardPageRelease } from "./RoomBoardEmbed";
import {
  boardTouchFirst,
  type BoardPeople,
  boardCardsLine,
  boardDraftIsPage,
  boardProgressLine,
  boardRestoreLabel,
  isBoardHtmlArtifact,
} from "./roomBoard.logic";
import { useArtifactProgress, useBoardNow } from "./roomBoardLive";
import { boardPageCodeLaidOut } from "./boardPageCode.logic";
import { boardSlidePage } from "./boardSlide.logic";
import { FrameStandIn } from "./LiveFrames";
import { BoardPageHistoryContext } from "./pageHistory.logic";

const RoomArtifactCodeColors = lazy(() => import("./RoomArtifactCodeColors"));
const PageHistory = lazy(() => import("./PageHistory"));

const stopPointer = (event: PointerEvent) => event.stopPropagation();
const nothing = () => {};

/** The links in an artifact's page, and what a card one of them opened shows first. */
export interface ArtifactLinks {
  /** The spot its page opens scrolled to: this viewer's alone, for this visit. */
  readonly spot?: string | undefined;
  /** Whether it is the empty card of a page a link named, which says how to get it written. */
  readonly unmade?: boolean | undefined;
  /** Adds a card beside this one for what a link leads to. Absent for whoever may not add. */
  readonly onOpenBeside?: ((link: BoardPageLink) => void) | undefined;
}

// Opened by the board, never by the page: only an http or https address, with no way back to us.
const openInNewTab = (url: string) => {
  if (isRoomBoardUrl(url)) window.open(url, "_blank", "noopener,noreferrer");
};

const copyLink = (text: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toastManager.add({ type: "info", title: "Link copied" }),
    () =>
      toastManager.add({
        type: "error",
        title: "Could not copy the link",
        description: "Your browser did not allow it.",
      }),
  );

/** Pointing at parts of an artifact's page: its numbered marks, and how one is added. */
export interface ArtifactMarking {
  /** The marks still joined to this artifact by a line, as its page numbers them. */
  readonly pins: ReadonlyArray<BoardMarkPin>;
  /** Adds a note beside the card that says what should change there. A board edit, nothing more. */
  readonly onAdd: (mark: RoomBoardMark, words: string) => void;
}

/**
 * What an agent wrote into an artifact card: a whole HTML page in a sandboxed frame with no access
 * to this page, or markdown. Until the viewer clicks it (`active`) it lies under a cover, so the
 * wheel moves the board and a drag the card. A draft still streaming shows in place of it, a page
 * as its source so a half-written page never runs.
 */
export function RoomArtifactBody({
  artifact,
  draft,
  onWrite,
  frame = 0,
  active = false,
  onRelease = nothing,
  marking,
  links,
  title,
  onUse,
  live = true,
}: {
  /** Whether its page's frame is loaded; a stand-in shows while not, unless it is in use. */
  readonly live?: boolean;
  /** What its page's links open, and where its page starts. */
  readonly links?: ArtifactLinks | undefined;
  /** Whether the viewer clicked its content, which then scrolls and takes the pointer. */
  readonly active?: boolean;
  /** Gives the board back: a press outside it, or Escape. */
  readonly onRelease?: (() => void) | undefined;
  /** Present while the viewer points at parts of its page ("Mark up"). */
  readonly marking?: (ArtifactMarking & { readonly onStop: () => void }) | undefined;
  /** Counts the times someone pressed Refresh: a new number loads a page's frame afresh. */
  readonly frame?: number;
  readonly artifact: RoomArtifactContent | undefined;
  /** The new version as it streams in; absent until its first text arrives. */
  readonly draft?: string | undefined;
  /** Opens the field to write it by hand, offered while it is empty. */
  readonly onWrite?: (() => void) | undefined;
  /** What the artifact is called, used to name its page's frame. */
  readonly title?: string | undefined;
  /** Opens its content for use from the keyboard. */
  readonly onUse?: (() => void) | undefined;
}) {
  const bodyRef = useBoardPageRelease(active, onRelease);
  if (draft !== undefined) {
    return (
      <div
        ref={bodyRef}
        className="relative flex min-h-0 flex-1 flex-col border-t border-board-hairline"
      >
        {/* Reversed, so it opens at the newest text and stays there as more streams in. */}
        <div
          data-board-scroll
          data-board-text
          aria-busy
          className="flex min-h-0 flex-1 cursor-auto flex-col-reverse overflow-auto px-3 py-2"
          onPointerDown={stopPointer}
        >
          <div>
            {boardDraftIsPage(draft) ? (
              <pre
                aria-label="Page being written"
                className="font-mono text-2xs whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]"
              >
                {draft}
              </pre>
            ) : (
              <LazyChatMarkdown text={draft} cwd={undefined} />
            )}
          </div>
        </div>
        {active ? null : <BoardPageCover label="Click to scroll" quiet onUse={onUse} />}
      </div>
    );
  }
  if (artifact === undefined) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-start gap-2 px-3 pb-3">
        <p className="text-sm text-muted-foreground">
          {links?.unmade === true
            ? "Empty. Ask your agent to write it."
            : "Empty. Write it yourself, or ask an agent to write it."}
        </p>
        {onWrite === undefined ? null : (
          <Button
            size="sm"
            variant="outline"
            onPointerDown={stopPointer}
            onClick={onWrite}
            data-artifact-write
          >
            Write it yourself
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-board-hairline">
      <div ref={bodyRef} className="relative flex min-h-0 flex-1 flex-col">
        {isBoardHtmlArtifact(artifact.body) && !live && !active && marking === undefined ? (
          <FrameStandIn
            body={artifact.body}
            slide={false}
            name={title}
            label={artifactFrameName(title, false)}
            className="min-h-0 w-full flex-1 rounded-b-board"
          />
        ) : isBoardHtmlArtifact(artifact.body) ? (
          <ArtifactPage
            key={frame}
            body={artifact.body}
            active={active}
            marking={marking}
            links={links}
            onRelease={onRelease}
            title={title}
          />
        ) : (
          <ArtifactText body={artifact.body} links={links} />
        )}
        {active || (marking !== undefined && isBoardHtmlArtifact(artifact.body)) ? null : (
          <BoardPageCover
            label={isBoardHtmlArtifact(artifact.body) ? "Click to interact" : "Click to scroll"}
            quiet
            onUse={onUse}
          />
        )}
      </div>
      {artifact.truncated === true ? (
        <p className="shrink-0 px-3 py-1 text-2xs text-muted-foreground">
          Cut short: the reply was longer than the board keeps.
        </p>
      ) : null}
    </div>
  );
}

/**
 * An artifact's HTML page in its frame, with our script after it (`boardPageWithMarks`). The frame
 * takes the pointer only once clicked or while marked up, and never while something on the board
 * is dragged, so a drag over it does not stall.
 */
export function ArtifactPage({
  body,
  active,
  marking,
  links,
  onRelease,
  title,
  slide = false,
}: {
  /** A slide, fitted whole to its frame. */
  readonly slide?: boolean;
  readonly body: string;
  readonly active: boolean;
  readonly marking: (ArtifactMarking & { readonly onStop: () => void }) | undefined;
  readonly links: ArtifactLinks | undefined;
  readonly onRelease: () => void;
  readonly title: string | undefined;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const linkMenu = usePressedLink();
  const spot = links?.spot;
  const tellSpot = useStableCallback(() => {
    if (spot === undefined) return;
    frameRef.current?.contentWindow?.postMessage(
      { source: BOARD_MARK_MESSAGE, type: "scroll", id: spot },
      "*",
    );
  });
  // What the page says is only read: the menu is the board's own, at the pointer on our screen,
  // which the frame's pixels reach through the board's zoom.
  const pressLink = useStableCallback((said: BoardPageLinkSaid) => {
    const frame = frameRef.current;
    const link = boardPageLinkOf(said, boardOwnHosts());
    if (frame === null || link === null) return;
    const drawn = frame.getBoundingClientRect();
    const scale = frame.offsetWidth === 0 ? 1 : drawn.width / frame.offsetWidth;
    linkMenu.press(link, {
      x: drawn.left + Math.min(said.x, frame.offsetWidth) * scale,
      y: drawn.top + Math.min(said.y, frame.offsetHeight) * scale,
    });
  });
  const on = marking !== undefined;
  const pins = marking?.pins ?? NO_PINS;
  // As text, so the frame is told again only when the marks themselves change.
  const pinsJson = JSON.stringify(pins);
  const tell = useStableCallback((pointing: boolean, pinned: string) => {
    const frame = frameRef.current;
    const page = frame?.contentWindow;
    if (frame === null || page === null || page === undefined) return;
    const style = getComputedStyle(frame);
    const say = (message: Record<string, unknown>) =>
      // The frame's origin is opaque, so none can be named; nothing said here is private.
      page.postMessage({ source: BOARD_MARK_MESSAGE, ...message }, "*");
    say({ type: "pins", pins: pinned });
    say({
      type: "mode",
      on: pointing,
      color: style.getPropertyValue("--primary").trim(),
      ink: style.getPropertyValue("--primary-foreground").trim(),
    });
  });
  const leave = useStableCallback(() => (marking === undefined ? onRelease() : marking.onStop()));
  const frameName = artifactFrameName(title, slide);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears this card's own frame, another document: that its script is ready, or Escape pressed inside it
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (event.source === null || event.source !== frameRef.current?.contentWindow) return;
      const message = boardMarkMessage(event.data);
      if (message?.type === "ready") {
        tell(on, pinsJson);
        tellSpot();
      }
      if (message?.type === "escape") leave();
      // While marking up, a press picks a part of the page and this menu stays shut.
      if (message?.type === "link" && !on) pressLink(message.link);
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [tell, tellSpot, pressLink, leave, on, pinsJson]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the page's frame, another document, whether it is pointed at and where its pins are
  useEffect(() => {
    tell(on, pinsJson);
  }, [tell, on, pinsJson]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Escape pressed anywhere on the board's own page ends marking up
  useEffect(() => {
    if (!on) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") leave();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [on, leave]);
  const page = (
    <iframe
      ref={frameRef}
      aria-label={frameName}
      title={frameName}
      sandbox="allow-scripts"
      srcDoc={boardPageWithMarks(slide ? boardSlidePage(body) : body)}
      className={cn(
        "border-0 [[data-board-busy]_&]:pointer-events-none",
        slide
          ? "min-h-0 w-full flex-1 rounded-b-board"
          : // Pages are written for a whole window, larger than a card's own words. Laid out an
            // eighth wider and drawn that much smaller, they match; a phone page keeps its width.
            "absolute top-0 left-0 size-full origin-top-left @min-[480px]/page:size-[calc(100%/0.875)] @min-[480px]/page:scale-[0.875]",
        !active && !on && "pointer-events-none",
      )}
      tabIndex={active || on ? 0 : -1}
    />
  );
  return (
    <>
      {slide ? (
        page
      ) : (
        <div className="@container/page relative min-h-0 w-full flex-1 overflow-hidden rounded-b-board">
          {page}
        </div>
      )}
      {marking === undefined ? null : (
        <ArtifactMarkField
          frameRef={frameRef}
          onAdd={marking.onAdd}
          onDone={() => tell(on, pinsJson)}
        />
      )}
      {on ? null : <ArtifactLinkMenu menu={linkMenu} onOpenBeside={links?.onOpenBeside} />}
    </>
  );
}

const NO_PINS: ReadonlyArray<BoardMarkPin> = [];

function artifactFrameName(title: string | undefined, slide: boolean) {
  const named = title?.trim() ?? "";
  if (slide) return named === "" ? "Slide" : `Slide: ${named}`;
  return named === "" ? "Page" : `Page: ${named}`;
}

interface PressedLink {
  readonly link: BoardPageLink;
  /** Where the pointer was, on our own screen. */
  readonly at: { readonly x: number; readonly y: number };
  /** Tells one press from the next at the same spot, so each opens a menu of its own. */
  readonly press: number;
}

/** The link someone last pressed in an artifact, while its menu is open. */
function usePressedLink() {
  const [pressed, setPressed] = useState<PressedLink | null>(null);
  const presses = useRef(0);
  return {
    pressed,
    press: (link: BoardPageLink, at: PressedLink["at"]) => {
      presses.current += 1;
      setPressed({ link, at, press: presses.current });
    },
    // Only the menu that closed: a later press may have opened another by then.
    close: (closed: PressedLink) => setPressed((open) => (open === closed ? null : open)),
  };
}

/**
 * The board's own menu for a link pressed in an artifact: a card beside it for whoever may add
 * to the board, a new tab for an http or https address, and Copy link.
 */
function ArtifactLinkMenu({
  menu: { pressed, close },
  onOpenBeside,
}: {
  readonly menu: ReturnType<typeof usePressedLink>;
  readonly onOpenBeside: ArtifactLinks["onOpenBeside"];
}) {
  if (pressed === null) return null;
  const { link } = pressed;
  const actions: ReadonlyArray<CardAction> = [
    ...(onOpenBeside === undefined || link.kind === "tab" || link.kind === "other"
      ? []
      : [{ label: "Open beside this page", run: () => onOpenBeside(link) }]),
    ...(link.kind === "site" || link.kind === "tab"
      ? [{ label: "Open in a new tab", run: () => openInNewTab(link.url) }]
      : []),
    { label: "Copy link", run: () => copyLink(link.copy) },
  ];
  return (
    // The menu is drawn elsewhere on the page, but what happens in it still reaches the card.
    <div
      className="contents"
      onPointerDown={stopPointer}
      onKeyDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <BoardContextMenu
        key={pressed.press}
        at={pressed.at}
        card={undefined}
        groups={[actions]}
        onClose={() => close(pressed)}
      />
    </div>
  );
}

/**
 * An artifact's Markdown. A right-click on a link to another site opens the board's menu in
 * place of the chat's, so it too can open beside the card; any other link keeps what it had.
 */
function ArtifactText({
  body,
  links,
}: {
  readonly body: string;
  readonly links: ArtifactLinks | undefined;
}) {
  const linkMenu = usePressedLink();
  return (
    <div
      data-board-scroll
      data-board-text
      className="min-h-0 flex-1 cursor-auto overflow-auto px-3 py-2"
      onPointerDown={stopPointer}
      onContextMenuCapture={(event) => {
        const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (!(anchor instanceof HTMLAnchorElement)) return;
        const link = boardPageLinkOf(
          { href: anchor.getAttribute("href") ?? "", url: anchor.href, text: anchor.innerText },
          boardOwnHosts(),
        );
        if (link?.kind !== "site" && link?.kind !== "tab") return;
        event.preventDefault();
        event.stopPropagation();
        linkMenu.press(link, { x: event.clientX, y: event.clientY });
      }}
    >
      <LazyChatMarkdown text={body} cwd={undefined} />
      <ArtifactLinkMenu menu={linkMenu} onOpenBeside={links?.onOpenBeside} />
    </div>
  );
}

/**
 * While an artifact's page is marked up: what its frame says was picked, and the field that asks
 * what should change there. Enter adds it as a note, Escape drops it, and marking up goes on.
 */
function ArtifactMarkField({
  frameRef,
  onAdd,
  onDone,
}: {
  readonly frameRef: RefObject<HTMLIFrameElement | null>;
  readonly onAdd: ArtifactMarking["onAdd"];
  /** Lets the page outline what is under the pointer again. */
  readonly onDone: () => void;
}) {
  const [picked, setPicked] = useState<{
    readonly pick: BoardMarkPick;
    readonly words: string;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears what was picked in this card's own frame, another document
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      // Only this card's frame is heard. Its page's own scripts can still fake or change a pick:
      // that only changes what this person sees in their own field before they add it.
      if (event.source === null || event.source !== frameRef.current?.contentWindow) return;
      const message = boardMarkMessage(event.data);
      if (message?.type !== "pick") return;
      // The page may be drawn smaller than it is laid out, and says where in its own pixels.
      const frame = frameRef.current;
      const drawn = (frame.parentElement?.offsetWidth ?? frame.offsetWidth) / frame.offsetWidth;
      const { rect } = message.pick;
      setPicked({
        pick: {
          ...message.pick,
          rect: {
            x: rect.x * drawn,
            y: rect.y * drawn,
            width: rect.width * drawn,
            height: rect.height * drawn,
          },
        },
        words: "",
      });
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [frameRef]);
  if (picked === null) return null;
  const { rect, mark } = picked.pick;
  const done = () => {
    setPicked(null);
    onDone();
  };
  return (
    <div
      // A solid card of its own: the page under it shows through a bare field.
      className="absolute z-10 flex w-72 flex-col gap-1.5 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg"
      // Under what was picked, as the frame placed it, and always inside the card.
      style={{
        left: `clamp(0.5rem, ${rect.x}px, calc(100% - 18.5rem))`,
        top: `clamp(0.5rem, ${rect.y + rect.height + 6}px, calc(100% - 5rem))`,
      }}
      data-board-text
      data-artifact-mark-field
      onPointerDown={stopPointer}
    >
      <Input
        nativeInput
        size="compact"
        aria-label="What should change here?"
        placeholder="What should change here?"
        // Focused without scrolling: on the moved board, the browser would scroll its box.
        ref={(field) => field?.focus({ preventScroll: true })}
        value={picked.words}
        maxLength={ROOM_BOARD_NOTE_MAX_LENGTH - 100}
        onChange={(event) => setPicked({ pick: picked.pick, words: event.target.value })}
        onKeyDown={(event) => {
          // The board's own keys, and Escape ending marking up, stay out of the field.
          event.stopPropagation();
          if (event.key === "Escape") done();
          if (event.key !== "Enter" || picked.words.trim() === "") return;
          event.preventDefault();
          onAdd(mark, picked.words.trim());
          done();
        }}
      />
      <p className="px-0.5 text-2xs text-muted-foreground">Enter adds it as a note. Esc cancels.</p>
    </div>
  );
}

/** A run's phase, model and elapsed time, on the board's shared clock. */
export function BoardProgressLine({
  progress,
}: {
  readonly progress: Pick<RoomBoxProgress, "phase" | "detail" | "model" | "startedAt" | "held">;
}) {
  const now = useBoardNow();
  return <>{boardProgressLine(progress, now)}</>;
}

/**
 * An artifact's content and who changed it: the version a box is writing now as it streams, with
 * whose box and how far along, or the version that landed, with who asked for it and how.
 */
export function RoomArtifactLive({
  noteId,
  artifact,
  author,
  writingFallback,
  boxName,
  onRestore,
  onWrite,
  people,
  versionNote = null,
  onKeep,
  active = false,
  onRelease,
  marks,
  links,
  title,
  onUse,
  live = true,
}: {
  /** Whether its page's frame is loaded when nothing keeps it so (marking up, using, an agent writing). */
  readonly live?: boolean;
  /** What its page's links open, where its page starts, and whether it is a page not yet made. */
  readonly links?: ArtifactLinks | undefined;
  /** Whether the viewer clicked its content to scroll and use it, and what gives the board back. */
  readonly active?: boolean;
  readonly onRelease?: (() => void) | undefined;
  /** Marking up its page. Absent where the viewer may not add to the board. */
  readonly marks?: ArtifactMarking | undefined;
  /** On a live view: makes it its own copy of what it shows, or just stops it following. */
  readonly onKeep?: { readonly label: string; readonly run: () => Promise<boolean> } | undefined;
  /** What tells this card from another of the same box: "Same version as …", or null. */
  readonly versionNote?: string | null;
  readonly noteId: string;
  /** What the artifact is called, used to name its page's frame. */
  readonly title?: string | undefined;
  /** Opens its content for use from the keyboard. */
  readonly onUse?: (() => void) | undefined;
  readonly artifact: RoomArtifactContent | undefined;
  /** Whose agent wrote the current version; absent before anything was written. */
  readonly author: string | undefined;
  /** What an older server, or a guest's own machine, says about who is writing it. */
  readonly writingFallback: string | null;
  readonly boxName: (boxId: string) => string;
  readonly onRestore: (() => Promise<boolean>) | undefined;
  /** Saves what a person wrote as the artifact's new version. Absent where they may not. */
  readonly onWrite?: ((body: string) => Promise<boolean>) | undefined;
  readonly people: BoardPeople;
}) {
  const progress = useArtifactProgress(noteId);
  const draft = progress?.draft === undefined || progress.draft === "" ? undefined : progress.draft;
  const [editing, setEditing] = useState(false);
  const [frame, setFrame] = useState(0);
  const page = draft === undefined && artifact !== undefined && isBoardHtmlArtifact(artifact.body);
  const [markingUp, setMarkingUp] = useState(false);
  const pageHistory = use(BoardPageHistoryContext);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Its bar is out of sight unless the card is hovered, and focus cannot return to a hidden button.
  const [historyReturning, setHistoryReturning] = useState(false);
  const historyButton = useRef<HTMLButtonElement>(null);
  // Only where the board says it keeps this page's versions, and there is one to go back to.
  const counted = (artifact?.versions ?? 0) > 1;
  const [historyKept, setHistoryKept] = useState(counted);
  if (counted && !historyKept) setHistoryKept(true);
  // This person's own change shows before the board says how many versions there are now.
  const hasHistory =
    pageHistory !== undefined &&
    artifact !== undefined &&
    (counted || (historyKept && artifact.versions === undefined));
  const marking =
    markingUp && page && marks !== undefined
      ? { ...marks, onStop: () => setMarkingUp(false) }
      : undefined;
  // Not while an agent writes a new version: saving would race it.
  const edit =
    onWrite === undefined || progress !== undefined || writingFallback !== null
      ? undefined
      : () => setEditing(true);
  if (editing && onWrite !== undefined) {
    return (
      <RoomArtifactEditor
        initial={artifact?.body ?? ""}
        onDone={async (body) => {
          if (body === null) {
            setEditing(false);
            return true;
          }
          if (await onWrite(body).catch(() => false)) {
            setEditing(false);
            return true;
          }
          toastManager.add({
            type: "error",
            title: "Could not save the page",
            description: "What you wrote is still here. Try again.",
          });
          return false;
        }}
      />
    );
  }
  return (
    <>
      <RoomArtifactToolbar
        artifact={artifact}
        onRestore={onRestore}
        history={
          hasHistory
            ? {
                open: () => setHistoryOpen(true),
                pinned: historyOpen || historyReturning,
                onFocused: () => setHistoryReturning(false),
              }
            : undefined
        }
        historyButton={historyButton}
        onEdit={edit}
        onRefresh={page ? () => setFrame((current) => current + 1) : undefined}
        markUp={
          page && marks !== undefined
            ? { on: markingUp, toggle: () => setMarkingUp((current) => !current) }
            : undefined
        }
      />
      {versionNote === null && onKeep === undefined ? null : (
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 px-3 pb-1.5">
          <p className="min-w-0 flex-1 truncate text-2xs text-muted-foreground">{versionNote}</p>
          {onKeep === undefined ? null : (
            <Button
              size="micro"
              variant="ghost-muted"
              onPointerDown={stopPointer}
              onClick={() => void onKeep.run()}
              data-artifact-keep
            >
              {onKeep.label}
            </Button>
          )}
        </div>
      )}
      {progress !== undefined ? (
        <p role="status" className="flex shrink-0 px-3 pb-1.5">
          <BoardChip tone="primary">
            {boxName(progress.boxId)} · <BoardProgressLine progress={progress} />
          </BoardChip>
        </p>
      ) : writingFallback === null ? null : (
        <p role="status" className="flex shrink-0 px-3 pb-1.5">
          <BoardChip tone="primary">{writingFallback}</BoardChip>
        </p>
      )}
      <RoomArtifactBody
        artifact={artifact}
        draft={draft}
        onWrite={edit}
        frame={frame}
        active={active}
        onRelease={onRelease}
        marking={marking}
        links={links}
        title={title}
        onUse={onUse}
        live={live || progress !== undefined || writingFallback !== null}
      />
      <RoomArtifactMeta author={author} artifact={artifact} people={people} />
      {historyOpen && pageHistory !== undefined && artifact !== undefined ? (
        <Suspense fallback={null}>
          <PageHistory
            history={pageHistory}
            noteId={noteId}
            title={title}
            people={people}
            current={`${artifact.turnId} ${artifact.updatedAt}`}
            finalFocus={historyButton}
            onClose={() => {
              setHistoryOpen(false);
              setHistoryReturning(true);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}

/**
 * A slide card's content: the whole slide fitted to a 16:9 frame that never scrolls, with Edit and
 * Present above it. Its page's scripts run, but it takes the pointer only while marked up.
 */
export function RoomSlideLive({
  noteId,
  body,
  title,
  artifact,
  writingFallback,
  boxName,
  onEdit,
  onPresent,
  onRestore,
  marks,
  links,
  live = true,
  setAside = false,
}: {
  /** Whether its page's frame is loaded when nothing keeps it so (marking up, an agent writing). */
  readonly live?: boolean;
  /** Whether this person's agent's reply to it was set aside by a restore since its last change. */
  readonly setAside?: boolean;
  readonly noteId: string;
  readonly body: string;
  readonly title: string;
  readonly artifact: RoomArtifactContent | undefined;
  readonly writingFallback: string | null;
  readonly boxName: (boxId: string) => string;
  /** Opens the slide editor. Absent where the viewer may not change it. */
  readonly onEdit: (() => void) | undefined;
  readonly onPresent: () => void;
  readonly onRestore: (() => Promise<boolean>) | undefined;
  readonly marks?: ArtifactMarking | undefined;
  readonly links?: ArtifactLinks | undefined;
}) {
  const progress = useArtifactProgress(noteId);
  const [markingUp, setMarkingUp] = useState(false);
  const marking =
    markingUp && marks !== undefined ? { ...marks, onStop: () => setMarkingUp(false) } : undefined;
  // Not while an agent writes a new version: saving would race it.
  const edit = progress !== undefined || writingFallback !== null ? undefined : onEdit;
  return (
    <>
      <RoomArtifactToolbar
        slide
        artifact={artifact}
        onRestore={onRestore}
        onEdit={edit}
        onPresent={onPresent}
        onRefresh={undefined}
        markUp={
          marks === undefined
            ? undefined
            : { on: markingUp, toggle: () => setMarkingUp((current) => !current) }
        }
      />
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-b-board">
        {live || marking !== undefined || progress !== undefined || writingFallback !== null ? (
          <ArtifactPage
            slide
            body={body}
            active={false}
            marking={marking}
            links={links}
            onRelease={nothing}
            title={title}
          />
        ) : (
          <FrameStandIn
            body={body}
            slide
            name={title}
            label={artifactFrameName(title, true)}
            className="min-h-0 w-full flex-1 rounded-b-board"
          />
        )}
        {progress !== undefined ? (
          <p role="status" className="pointer-events-none absolute start-2 bottom-2 flex">
            <BoardChip tone="primary">
              {boxName(progress.boxId)} · <BoardProgressLine progress={progress} />
            </BoardChip>
          </p>
        ) : writingFallback !== null ? (
          <p role="status" className="pointer-events-none absolute start-2 bottom-2 flex">
            <BoardChip tone="primary">{writingFallback}</BoardChip>
          </p>
        ) : (
          <SlideReplyNotice artifact={artifact} setAside={setAside} />
        )}
      </div>
    </>
  );
}

export const SLIDE_REPLY_SET_ASIDE =
  "These slides changed while your agent was working, so its reply was not applied. Ask again to start from them as they are now.";

/**
 * Whether a reply set aside by a restore is `viewer`'s to hear about: their agent wrote it, or
 * they asked for it. Only until the slide changes again (`changedAt`).
 */
export const isOwnReplySetAside = (
  setAside: RoomBoardNote["replySetAside"],
  viewer: string | null,
  changedAt?: string,
): boolean =>
  setAside !== undefined &&
  ((setAside.guestId ?? null) === viewer ||
    (setAside.askedBy !== undefined && setAside.askedBy === viewer)) &&
  (changedAt === undefined || Date.parse(setAside.at) >= Date.parse(changedAt));

/**
 * What a slide's agent reply could not keep: the end of a slide too long, slides with no room, or
 * the whole reply, set aside by a restore.
 */
function SlideReplyNotice({
  artifact,
  setAside,
}: {
  readonly artifact: RoomArtifactContent | undefined;
  readonly setAside: boolean;
}) {
  const leftOut = artifact?.slidesLeftOut ?? 0;
  const parts = [
    ...(setAside ? [SLIDE_REPLY_SET_ASIDE] : []),
    ...(artifact?.truncated === true
      ? [
          // A slide cut before its own limit was cut to what the board had left.
          artifact.body.length >= ROOM_SLIDE_MAX_LENGTH - 1
            ? `Cut short: a slide holds ${ROOM_SLIDE_MAX_LENGTH.toLocaleString("en-US")} characters`
            : `Cut short: a board's pages and slides hold ${ROOM_BOARD_MAX_ARTIFACT_TOTAL.toLocaleString("en-US")} characters in all`,
        ]
      : []),
    ...(leftOut > 0
      ? [`${leftOut} more ${leftOut === 1 ? "slide" : "slides"} did not fit on the board`]
      : []),
  ];
  if (parts.length === 0) return null;
  const text = parts.join(". ");
  return (
    <p className="pointer-events-none absolute start-2 bottom-2 flex max-w-[calc(100%-1rem)]">
      <BoardChip tone="warning" title={text}>
        {text}
      </BoardChip>
    </p>
  );
}

/** Who changed a slide last and when, for its card's title bar. */
export function RoomSlideMeta({
  author,
  updatedAt,
}: {
  readonly author: string | undefined;
  readonly updatedAt: string | undefined;
}) {
  const relative = useRelativeTimeState(updatedAt ?? null);
  const updated =
    relative.status !== "relative"
      ? undefined
      : relative.suffix === null
        ? relative.value
        : `${relative.value} ${relative.suffix}`;
  const line = [author, updated].filter((part) => part !== undefined && part !== "").join(" · ");
  return line === "" ? null : <>{line}</>;
}

// The field and the coloured copy under it set their text alike, so each character lies on its own.
// Once, as it opens: the field renders again as its colours catch up, and must not take focus
// back from Cancel or Done. Without scrolling: on the moved board, the browser would scroll its box.
const focusField = (field: HTMLTextAreaElement | null) => field?.focus({ preventScroll: true });

const CODE_TEXT =
  "m-0 p-0 font-mono text-xs leading-snug whitespace-pre-wrap break-words [scrollbar-gutter:stable]";

/**
 * A person writing an artifact's text by hand: its Markdown or page source, coloured as code, a
 * squeezed page laid out one block per line. Done, Ctrl+Enter or leaving the editor saves; Cancel
 * or Escape drops the change. Empty or unchanged saves nothing.
 */
function RoomArtifactEditor({
  initial,
  onDone,
}: {
  readonly initial: string;
  readonly onDone: (body: string | null) => Promise<boolean>;
}) {
  // Laid out only to read: unless the person changes something, nothing is saved.
  const [shown] = useState(() => {
    const laidOut = isBoardHtmlArtifact(initial) ? boardPageCodeLaidOut(initial) : null;
    return laidOut !== null && laidOut.length <= ROOM_ARTIFACT_MAX_LENGTH ? laidOut : initial;
  });
  const [text, setText] = useState(shown);
  // Coloured a moment behind the typing, so a long page never slows the field.
  const colouring = useDeferredValue(text);
  const colours = useRef<HTMLPreElement | null>(null);
  // Ctrl+Enter or Escape closes the field, and the blur that may follow must not save again.
  const done = useRef(false);
  // A touch browser may blur the field on Cancel's press, before its click.
  const cancelling = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const body = text.trim();
    const changed = body !== "" && body !== shown.trim() && body !== initial.trim();
    void onDone(save && changed ? body : null).then((close) => {
      if (!close) done.current = false;
    });
  };
  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-1 border-t border-board-hairline px-3 py-2"
      // Focus moving to Done or Cancel is still the editor's: only leaving it saves.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) finish(!cancelling.current);
      }}
    >
      <div className="relative min-h-24 flex-1">
        <pre
          aria-hidden
          ref={colours}
          className={cn(CODE_TEXT, "pointer-events-none absolute inset-0 overflow-hidden")}
        >
          <Suspense fallback={colouring}>
            <RoomArtifactCodeColors
              code={colouring}
              language={isBoardHtmlArtifact(colouring) ? "html" : "markdown"}
            />
          </Suspense>
          {/* A last empty line still takes its height, as it does in the field. */}
          {"\n"}
        </pre>
        <textarea
          aria-label="Page text"
          ref={focusField}
          value={text}
          maxLength={ROOM_ARTIFACT_MAX_LENGTH}
          spellCheck={false}
          placeholder="Write here. Headings and lists work. Paste a web page's code to show the page."
          className={cn(
            CODE_TEXT,
            "absolute inset-0 resize-none overflow-y-auto bg-transparent text-transparent caret-foreground outline-none selection:bg-primary/25 selection:text-transparent placeholder:text-placeholder",
          )}
          data-board-text
          onPointerDown={stopPointer}
          onScroll={(event) => {
            if (colours.current !== null) colours.current.scrollTop = event.currentTarget.scrollTop;
          }}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // The board's own keys stay out of a field someone is typing in.
            event.stopPropagation();
            if (event.key === "Escape") {
              event.preventDefault();
              finish(false);
            } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              finish(true);
            }
          }}
        />
      </div>
      <p className="shrink-0 text-2xs text-muted-foreground">
        {boardTouchFirst()
          ? "Saves when you tap away."
          : "Saves when you click away or press Ctrl+Enter. Esc cancels."}
        {text.length > ROOM_ARTIFACT_MAX_LENGTH * 0.9
          ? ` ${text.length.toLocaleString()} of ${ROOM_ARTIFACT_MAX_LENGTH.toLocaleString()} characters.`
          : ""}
      </p>
      {/* Where the page's own actions were, in sight the whole time: the way back to the page. */}
      <ArtifactToolPill pinned>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onPointerDown={(event) => {
            cancelling.current = true;
            event.preventDefault();
          }}
          onClick={() => finish(false)}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="xs"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => finish(true)}
        >
          <CheckIcon />
          Done
        </Button>
      </ArtifactToolPill>
    </div>
  );
}

/**
 * The bar floating above an artifact's card, shown while the card is hovered or focused (or
 * selected, by touch), or always while `pinned`. Out of sight it takes no presses, so the board
 * above the card stays the board's.
 */
function ArtifactToolPill({
  pinned,
  children,
}: {
  readonly pinned: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      data-artifact-toolbar
      className={cn(
        // Its gap is its own padding, so the pointer crosses from the card to it without leaving.
        "pointer-events-none invisible absolute bottom-full left-1/2 z-20 flex -translate-x-1/2 pb-2.5",
        "[@media(hover:hover)]:group-hover/item:pointer-events-auto [@media(hover:hover)]:group-hover/item:visible",
        "group-focus-within/item:pointer-events-auto group-focus-within/item:visible",
        // A mouse shows it on hover; a finger, which has none, gets it with the selection.
        "pointer-coarse:group-data-[board-selected]/item:pointer-events-auto pointer-coarse:group-data-[board-selected]/item:visible",
        "has-[[data-popup-open]]:pointer-events-auto has-[[data-popup-open]]:visible",
        pinned && "pointer-events-auto visible",
      )}
      onPointerDown={stopPointer}
    >
      <div
        className={cn(
          "flex items-center gap-0.5 rounded-xl border border-board-hairline bg-card p-1 whitespace-nowrap text-card-foreground shadow-board",
          BOARD_CARD_TOUCH_CLASS,
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** Turns pointing at parts of a page or slide on and off. */
export function ArtifactMarkUpButton({
  on,
  onToggle,
}: {
  readonly on: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="xs"
            variant={on ? "secondary" : "ghost"}
            aria-pressed={on}
            onClick={onToggle}
            data-artifact-mark
          />
        }
      >
        <PenLineIcon />
        {on ? "Done marking" : "Mark up"}
      </TooltipTrigger>
      <TooltipPopup side="top">
        {on
          ? "Stop pointing at the page"
          : "Point at part of the page and say what should change. Each becomes a note for your next prompt."}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * An artifact's actions, floating above its card: reload its page, mark it up, write it by hand,
 * and its history, or where the board keeps none, the version it replaced (or forward again).
 */
function RoomArtifactToolbar({
  artifact,
  onRestore,
  history,
  historyButton,
  onEdit,
  onRefresh,
  markUp,
  onPresent,
  slide = false,
}: {
  /** Shows the slide's deck full window. */
  readonly onPresent?: (() => void) | undefined;
  /** A slide's: Edit opens the slide editor, so it leads. */
  readonly slide?: boolean;
  /** Turns pointing at parts of a page on and off. Absent for text, and where no one may mark. */
  readonly markUp: { readonly on: boolean; readonly toggle: () => void } | undefined;
  /** Loads a page's frame afresh. Absent for text, which has nothing to reload. */
  readonly onRefresh: (() => void) | undefined;
  readonly artifact: RoomArtifactContent | undefined;
  /** Swaps in the version it replaced. Absent when there is none, or the viewer may not. */
  readonly onRestore: (() => Promise<boolean>) | undefined;
  /** Where focus returns when the history closes. */
  readonly historyButton?: RefObject<HTMLButtonElement | null> | undefined;
  /** Opens the page's history, which takes the place of that swap. */
  readonly history?:
    | {
        readonly open: () => void;
        /** Keeps the bar in sight while the history is open and until focus is back on it. */
        readonly pinned: boolean;
        readonly onFocused: () => void;
      }
    | undefined;
  /** Opens the field to change its text by hand. */
  readonly onEdit: (() => void) | undefined;
}) {
  const [restoring, setRestoring] = useState(false);
  const restore = async () => {
    if (onRestore === undefined || restoring) return;
    setRestoring(true);
    await onRestore().catch(() => false);
    setRestoring(false);
  };
  const restorable = history === undefined && onRestore !== undefined && artifact !== undefined;
  if (
    history === undefined &&
    onRefresh === undefined &&
    markUp === undefined &&
    onEdit === undefined &&
    onPresent === undefined &&
    !restorable
  ) {
    return null;
  }
  return (
    <ArtifactToolPill pinned={markUp?.on === true || history?.pinned === true}>
      {slide && onEdit !== undefined ? (
        <Button size="xs" onClick={onEdit} data-slide-edit>
          <PencilIcon />
          Edit
        </Button>
      ) : null}
      {onPresent === undefined ? null : (
        <Button size="xs" variant="ghost" onClick={onPresent} data-slide-present>
          <PlayIcon />
          Present
        </Button>
      )}
      {onRefresh === undefined ? null : (
        <Button
          size="xs"
          variant="ghost"
          aria-label="Refresh page"
          onClick={onRefresh}
          data-artifact-refresh
        >
          <RefreshCwIcon />
          Refresh
        </Button>
      )}
      {markUp === undefined ? null : (
        <ArtifactMarkUpButton on={markUp.on} onToggle={markUp.toggle} />
      )}
      {slide || onEdit === undefined ? null : (
        <Button size="xs" variant="ghost" onClick={onEdit} data-artifact-edit>
          <CodeXmlIcon />
          Edit
        </Button>
      )}
      {history === undefined ? null : (
        <>
          {onRefresh === undefined &&
          markUp === undefined &&
          onEdit === undefined &&
          onPresent === undefined ? null : (
            <span aria-hidden className="mx-0.5 h-4.5 w-px shrink-0 bg-board-hairline" />
          )}
          <Button
            ref={historyButton}
            size="xs"
            variant="ghost"
            onClick={history.open}
            onFocus={history.onFocused}
            data-artifact-history
          >
            <HistoryIcon />
            History
          </Button>
        </>
      )}
      {!restorable || artifact === undefined ? null : (
        <>
          <span aria-hidden className="mx-0.5 h-4.5 w-px shrink-0 bg-board-hairline" />
          <Button size="xs" variant="ghost" disabled={restoring} onClick={() => void restore()}>
            <RotateCcwIcon />
            {restoring
              ? "Restoring..."
              : artifact.previous === undefined
                ? "Restore previous"
                : boardRestoreLabel({ ...artifact, previous: artifact.previous })}
          </Button>
        </>
      )}
    </ArtifactToolPill>
  );
}

/**
 * Who wrote an artifact's current version and when, and what they asked with which cards and
 * model, under what it shows.
 */
function RoomArtifactMeta({
  author,
  artifact,
  people,
}: {
  /** Absent before anything was written. */
  readonly author: string | undefined;
  readonly artifact: RoomArtifactContent | undefined;
  readonly people: BoardPeople;
}) {
  const relative = useRelativeTimeState(artifact?.updatedAt ?? null);
  if (author === undefined || artifact === undefined) return null;
  const updated =
    relative.status !== "relative"
      ? undefined
      : relative.suffix === null
        ? relative.value
        : `${relative.value} ${relative.suffix}`;
  const cards = artifact.cards ?? [];
  return (
    <div className="flex shrink-0 flex-col gap-0.5 px-3 py-2 board-far:hidden">
      <p className="min-w-0 truncate text-xs text-muted-foreground">
        {[author, artifact.model, updated]
          .filter((part) => part !== undefined && part !== "")
          .join(" · ")}
      </p>
      {artifact.prompt === undefined || artifact.prompt.trim() === "" ? null : (
        <p className="truncate border-s-2 border-foreground/15 ps-2 text-xs">{artifact.prompt}</p>
      )}
      {cards.length === 0 ? null : (
        <p className="truncate text-xs text-muted-foreground">
          With {boardCardsLine(cards, people)}
        </p>
      )}
    </div>
  );
}
