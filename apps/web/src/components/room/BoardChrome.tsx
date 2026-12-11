import { ArrowDownIcon } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { useOptionalSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PersonFace } from "./BoardFaces";

/**
 * The board's shared looks, in Graphite: the theme's card under a 1px see-through ring and a soft
 * shadow. Cobalt (the theme's primary) is the only accent and yellow (`board-wait`) only ever says
 * an agent waits for the person, so the colour on a board comes from its notes and its people.
 * Every colour and radius is a theme token, so a custom theme restyles the board with the app.
 */

/** A window on the board: an agent box, an artifact, a code or pull request window. */
export const BOARD_WINDOW_CLASS =
  "rounded-xl border border-board-hairline bg-card text-card-foreground shadow-board";

/** A card on the canvas: a task, a picture, a link. Smaller and flatter than a window. */
export const BOARD_CARD_CLASS =
  "rounded-lg border border-board-hairline bg-card shadow-board-card hover:border-board-ring-strong hover:outline-4 hover:outline-board-hover";

/** A window's title bar: a leading mark, a semibold title, muted meta on the right. */
export const BOARD_TITLE_BAR_CLASS =
  "flex min-h-10 shrink-0 items-center gap-2 border-b border-board-hairline px-3 py-1.5 text-ui-sm";

/**
 * Chrome on a card that shows only while it is hovered, focused or has a menu open: its action
 * row and resize grips. Faded, not removed, so it keeps its hit area and keyboard reach; touch
 * screens, which cannot hover, always show it. Focus shows it at once, so a focus ring is never
 * drawn on a button still fading in.
 */
export const BOARD_HOVER_CHROME_CLASS =
  "transition-opacity [@media(hover:hover)]:opacity-0 group-hover/item:opacity-100 group-focus-within/item:opacity-100 group-focus-within/item:transition-none has-[[data-popup-open]]:opacity-100";

/** On a selected card or section: its resize and line grips show, and work, without a hover. */
export const BOARD_SELECTED_CHROME_CLASS =
  "[&_[data-board-grip]]:opacity-100 [&_[data-board-link]]:pointer-events-auto";

/**
 * On a card selected with others, as in FigJam: a thin ring and none of its own grips or buttons.
 * The selection's one box and its bar act for every card in it.
 */
export const BOARD_MULTI_SELECTED_CLASS =
  "ring-1 ring-primary [&_[data-board-grip]]:hidden [&_[data-board-card-chrome]]:hidden";

/**
 * A small icon button in a card's header; it takes the card's text colour, paint or window. A
 * finger gets a 40px target, spaced so it never takes a tap meant for its neighbour.
 */
export const BOARD_ICON_BUTTON_CLASS =
  "relative grid size-6 shrink-0 place-items-center rounded-md opacity-60 pointer-coarse:mx-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 transition-[opacity,background-color] hover:bg-current/8 hover:opacity-100 focus-visible:bg-current/8 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none";

/**
 * On a touch screen, grows the buttons inside a card as the board zooms out, so they stay
 * finger-sized; the board sets the scale in steps (`boardCardTouchScale`).
 */
export const BOARD_CARD_TOUCH_CLASS = "pointer-coarse:[zoom:var(--board-card-touch-scale,1)]";

/** Below this window width a board opens with the app's sidebar folded away. */
const BOARD_ROOMY_WIDTH = 1100;

/**
 * On a window narrower than 1100px a board opens with the app's sidebar folded, one click from its
 * toggle. The fold is never saved, so the rest of the app, and a reload, keep the person's choice.
 */
export function useFoldSidebarOnNarrowBoard() {
  const sidebar = useOptionalSidebar();
  const fold = useEffectEvent(() => {
    if (sidebar === null || sidebar.isMobile || !sidebar.open) return false;
    if (window.innerWidth >= BOARD_ROOMY_WIDTH) return false;
    sidebar.setOpenUnsaved(false);
    return true;
  });
  const unfold = useEffectEvent(() => sidebar?.restoreSavedOpen());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the sidebar's open state lives in its own store, shared by every page.
  useEffect(() => {
    const folded = fold();
    return () => {
      if (folded) unfold();
    };
  }, []);
}

/** Floating chrome over the canvas: the tool rail, the zoom pill, passing notices. */
export function BoardFloat({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex items-center rounded-xl border border-board-hairline bg-card text-card-foreground shadow-board",
        className,
      )}
      {...props}
    />
  );
}

/** A passing notice over the board: an icon, a line or two, and its actions at the end. */
export function BoardNotice({ className, ...props }: ComponentProps<"div">) {
  return (
    <BoardFloat
      className={cn(
        "pointer-events-auto w-[min(32rem,100%)] min-w-0 gap-2 py-1.5 ps-3 pe-1.5 text-sm",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The chrome drawn along one edge of the board, inside `root`: the header at the top; the zoom
 * corner and, while it lies along the bottom of a narrow board, the tool rail at the bottom. Beside
 * the board, upright, the rail covers neither edge.
 */
export function boardChromeAt(root: ParentNode, edge: "top" | "bottom"): Array<HTMLElement> {
  return [
    ...root.querySelectorAll<HTMLElement>(
      `[data-board-chrome="${edge}"], [data-board-chrome="rail"]`,
    ),
  ].filter(
    (chrome) =>
      chrome.dataset.boardChrome !== "rail" ||
      (edge === "bottom" && chrome.offsetWidth > chrome.offsetHeight),
  );
}

/** How far the tool rail, upright beside a wide board, reaches in from `left` (screen pixels). */
export function boardRailReach(root: ParentNode, left: number): number {
  return Math.max(
    0,
    ...[...root.querySelectorAll<HTMLElement>('[data-board-chrome="rail"]')]
      .filter((rail) => rail.offsetHeight > rail.offsetWidth)
      .map((rail) => (rail.firstElementChild ?? rail).getBoundingClientRect().right - left),
  );
}

/**
 * A card's body that scrolls on its own and stays at its newest text while it grows, so a
 * streaming reply never stretches the card. `column-reverse` anchors the scroll to the bottom;
 * `mb-auto` keeps short content at the top of a card taller than it. Scrolled up, a way back to
 * the newest text shows below it, where it covers none of the text.
 */
export function BoardScrollTail({ className, children }: ComponentProps<"div">) {
  const [away, setAway] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  return (
    <>
      <div
        ref={scroller}
        data-board-scroll
        className={cn(
          // Text scrolled under the top edge fades out there instead of showing a sliced line.
          "flex min-h-0 flex-col-reverse overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,black_0.5rem)]",
          className,
        )}
        // `column-reverse` counts scrollTop down from 0 at the bottom.
        onScroll={(event) => setAway(event.currentTarget.scrollTop < -24)}
      >
        <div className="mb-auto flex shrink-0 flex-col gap-2">{children}</div>
      </div>
      {away ? (
        <div className="flex shrink-0 justify-center pb-1.5">
          <Button
            size="micro"
            variant="outline"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => scroller.current?.scrollTo({ top: 0 })}
          >
            <ArrowDownIcon />
            Latest
          </Button>
        </div>
      ) : null}
    </>
  );
}

export type BoardChipTone =
  | "wait"
  | "primary"
  | "progress"
  | "success"
  | "warning"
  | "error"
  | "info"
  | "neutral"
  | "live";

const CHIP_TONES: Readonly<Record<BoardChipTone, string>> = {
  // The one yellow: an agent waits for this person.
  wait: "bg-board-wait-soft text-board-wait-text",
  // Accent as text: the theme's primary, lifted toward the text colour in dark for contrast.
  primary:
    "bg-primary/9 text-primary dark:bg-primary/15 dark:text-[color-mix(in_srgb,var(--color-primary)_62%,var(--color-foreground))]",
  progress:
    "bg-primary/9 text-primary dark:bg-primary/15 dark:text-[color-mix(in_srgb,var(--color-primary)_62%,var(--color-foreground))]",
  success: "bg-board-ok/10 text-board-ok dark:bg-board-ok/12",
  // Not yellow: a caution that is nobody's agent waiting stays graphite, a little stronger.
  warning: "bg-foreground/6 text-foreground",
  error: "bg-board-danger/10 text-board-danger dark:bg-board-danger/12",
  info: "bg-foreground/6 text-muted-foreground",
  neutral: "bg-foreground/6 text-muted-foreground",
  // A page that follows its agent.
  live: "bg-primary text-primary-foreground",
};

/**
 * A small state label: a tinted tag with text in the deeper tone, and no dot before it. The words
 * carry the state, so it never rests on colour alone. `dashed` is the quiet outline for something
 * already done.
 */
export function BoardChip({
  tone = "neutral",
  dashed = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<"span">, "children"> & {
  readonly tone?: BoardChipTone;
  readonly dashed?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full shrink-0 items-center gap-1 truncate rounded-sm px-1.5 py-px text-2xs leading-4 font-medium",
        dashed
          ? "border border-dashed border-board-ring-strong text-muted-foreground"
          : CHIP_TONES[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

/** How many agents wait for this person: the board's one yellow, as a small count. */
export function BoardWaitCount({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "inline-grid h-4 min-w-4 shrink-0 place-items-center rounded-sm bg-board-wait px-1 font-mono text-2xs leading-none font-semibold text-paint-ink",
        className,
      )}
      {...props}
    />
  );
}

/** A round mark in someone's person colour: their dot on an agent's title bar, or an avatar. */
export function PersonDot({
  color,
  className,
  children,
  ...props
}: ComponentProps<"span"> & { readonly color: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-grid shrink-0 place-items-center rounded-full text-white", className)}
      style={{ backgroundColor: color }}
      {...props}
    >
      {children}
    </span>
  );
}

/**
 * Who put a card on the board: their picture, or their initial in their colour, named on hover, or
 * beside it in a card's footer (`named`).
 */
export function AddedBy({
  name,
  color,
  imageUrl,
  named = false,
}: {
  readonly name: string;
  readonly color: string;
  readonly imageUrl: string | undefined;
  readonly named?: boolean;
}) {
  const dot = (
    <PersonFace name={name} color={color} imageUrl={imageUrl} className="size-4 text-3xs" />
  );
  if (named) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        {dot}
        <span className="truncate">Added by {name}</span>
      </span>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<span aria-label={`Added by ${name}`} className="flex shrink-0" />}>
        {dot}
      </TooltipTrigger>
      <TooltipPopup side="top">Added by {name}</TooltipPopup>
    </Tooltip>
  );
}

/** The board's canvas as a still backdrop, for pages around a board: the join page, notices. */
export function BoardBackdrop({ className, style, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("bg-board-canvas", className)}
      style={{
        backgroundImage: "radial-gradient(var(--color-board-dot) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
        ...style,
      }}
      {...props}
    />
  );
}
