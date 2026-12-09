import { EllipsisIcon, Trash2Icon, XIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type PointerEvent,
  type ReactNode,
  use,
  useLayoutEffect,
  useRef,
} from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { boardChromeAt, boardRailReach } from "./BoardChrome";
import { selectionBarSpot } from "./roomBoard.logic";
import { holdPointer } from "./roomBoardPointer";
import { WhyNot } from "./RoomBoardWhy";

const NOTHING_SELECTED: ReadonlySet<string> = new Set();

/** The cards and notes this viewer selected, by the ref lines name them by. Only theirs. */
export const BoardSelectionContext = createContext(NOTHING_SELECTED);

export const useBoardSelected = (ref: string) => use(BoardSelectionContext).has(ref);

/** Whether this item is the whole selection. */
export const useBoardSelectedAlone = (ref: string) => {
  const selected = use(BoardSelectionContext);
  return selected.size === 1 && selected.has(ref);
};

/** A key the board takes as its own: not one typed into a field. */
export const isBoardKey = (target: EventTarget | null) =>
  !(target instanceof Element) ||
  target.closest("input, textarea, select, [contenteditable]") === null;

/** Where a key went: the board itself, a text field on it, or a field in a dialog or popover. */
export const boardKeyFocus = (target: EventTarget | null): "board" | "field" | "dialog-field" =>
  isBoardKey(target)
    ? "board"
    : target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]') !== null
      ? "dialog-field"
      : "field";

interface ClientRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A rectangle dragged on the empty board. It is drawn straight to the page while the pointer
 * moves, so the board does not render again until it is let go.
 */
export function useBoardMarquee(onSelect: (rect: ClientRect, additive: boolean) => void) {
  const box = useRef<HTMLDivElement | null>(null);
  const from = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const additive = useRef(false);
  const rectTo = (event: PointerEvent<HTMLElement>): ClientRect | null => {
    const start = from.current;
    if (start === null) return null;
    return {
      x: Math.min(start.x, event.clientX),
      y: Math.min(start.y, event.clientY),
      width: Math.abs(event.clientX - start.x),
      height: Math.abs(event.clientY - start.y),
    };
  };
  return {
    layer: (
      <div
        ref={box}
        aria-hidden
        className="pointer-events-none absolute z-20 hidden rounded-xs border border-primary bg-primary/8"
      />
    ),
    start: (event: PointerEvent<HTMLElement>) => {
      from.current = { x: event.clientX, y: event.clientY };
      additive.current = event.shiftKey || event.ctrlKey || event.metaKey;
      holdPointer(event);
    },
    /** Drops a marquee being drawn, selecting nothing. */
    cancel: () => {
      from.current = null;
      if (box.current !== null) box.current.style.display = "none";
    },
    /** Says whether a marquee took the move. */
    move: (event: PointerEvent<HTMLElement>) => {
      const rect = rectTo(event);
      const drawn = box.current;
      if (rect === null) return false;
      if (drawn !== null) {
        const surface = event.currentTarget.getBoundingClientRect();
        drawn.style.left = `${rect.x - surface.left}px`;
        drawn.style.top = `${rect.y - surface.top}px`;
        drawn.style.width = `${rect.width}px`;
        drawn.style.height = `${rect.height}px`;
        drawn.style.display = "block";
      }
      return true;
    },
    /** Says whether a marquee took the release. */
    end: (event: PointerEvent<HTMLElement>) => {
      const rect = rectTo(event);
      if (rect === null) return false;
      from.current = null;
      if (box.current !== null) box.current.style.display = "none";
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      // Shift, Ctrl or Cmd held at the start or the end of the drag adds to the selection;
      // a plain drag replaces it.
      if (event.type === "pointerup") {
        onSelect(rect, additive.current || event.shiftKey || event.ctrlKey || event.metaKey);
      }
      return true;
    },
  };
}

/**
 * Something a selection can do, which the bar shows as an icon named in its tooltip, or in its
 * menu. The `primary` one keeps its words beside its icon.
 */
export interface SelectionAction {
  readonly label: string;
  readonly icon: ReactNode;
  readonly run: () => void;
  readonly primary?: boolean;
}

/** An icon on the selection's bar, named on hover and focus. */
function BarIconButton({
  label,
  tip = label,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "size" | "variant" | "aria-label"> & {
  readonly label: string;
  readonly tip?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        delay={200}
        render={<Button size="icon-sm" variant="ghost" aria-label={label} {...props} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="top">{tip}</TooltipPopup>
    </Tooltip>
  );
}

// A finger, or a board too narrow for the labels, gets the bar docked above the toolbar.
const COARSE_QUERY = "(pointer: coarse)";
const DOCKED_BELOW_WIDTH = 640;
const DOCK_GAP = 8;
// How far the box around a selection of several stands off its cards.
const SELECTION_BOX_GAP = 6;

/** The rectangle around `rects`, in `area`'s own pixels. */
function unionIn(rects: ReadonlyArray<DOMRect>, area: DOMRect): DOMRect {
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  return new DOMRect(
    left - area.left,
    top - area.top,
    Math.max(...rects.map((rect) => rect.right)) - left,
    Math.max(...rects.map((rect) => rect.bottom)) - top,
  );
}

/**
 * Whether the selection's bar docks, on a board surface this wide. The board marks its root with
 * it rather than the rest of the board asking with `:has()`, which made the browser restyle every
 * card on each change inside the board.
 */
export function useSelectionDocked(surfaceWidth: number | undefined): boolean {
  const coarse = useMediaQuery(COARSE_QUERY);
  return coarse || (surfaceWidth !== undefined && surfaceWidth < DOCKED_BELOW_WIDTH);
}

/**
 * How many cards are selected, what they can do, Delete for the ones this viewer may remove (or
 * why there is none, when every card is someone else's) and Clear. It sits beside the selected cards and steps out of the way while they move;
 * on a phone it docks above the toolbar, clear of the cards' own controls, with icons and a menu.
 */
export function SelectionBar({
  refs,
  hidden,
  docked,
  count,
  removable,
  kept = 0,
  onDelete,
  onClear,
  actions,
  children,
}: {
  /** The selected cards, by `data-board-item`, which it is placed against as they are drawn. */
  readonly refs: ReadonlySet<string>;
  /** Cards are being moved. */
  readonly hidden: boolean;
  /** From `useSelectionDocked`. */
  readonly docked: boolean;
  readonly count: number;
  readonly removable: number;
  /** How many this viewer may not remove, as they are someone else's. */
  readonly kept?: number;
  readonly actions: ReadonlyArray<SelectionAction>;
  /** Controls shown first, such as the colour picker. */
  readonly children?: ReactNode;
  readonly onDelete: () => void;
  readonly onClear: () => void;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- placed against the cards where the browser drew them, after every render that may have moved them or the view
  useLayoutEffect(() => {
    const bar = barRef.current;
    const board = bar?.offsetParent;
    if (hidden || bar === null || !(board instanceof HTMLElement)) return;
    const area = board.getBoundingClientRect();
    const rects = [...refs].flatMap((ref) => {
      const item = board.querySelector(`[data-board-item="${CSS.escape(ref)}"]`);
      if (item === null) return [];
      const drawn = item.getBoundingClientRect();
      // A section's title sits above its frame, and the bar keeps clear of it too.
      // A slide's or artifact's own controls float above it too, at the board's zoom.
      const title = item.hasAttribute("data-board-section")
        ? item.querySelector("input")?.getBoundingClientRect()
        : item.querySelector("[data-artifact-toolbar] > *")?.getBoundingClientRect();
      if (title === undefined || title.height === 0) return [drawn];
      const top = Math.min(drawn.top, title.top);
      return [new DOMRect(drawn.left, top, drawn.width, drawn.bottom - top)];
    });
    const union = rects.length === 0 ? null : unionIn(rects, area);
    const box = boxRef.current;
    if (box !== null && union !== null) {
      box.style.left = `${union.x - SELECTION_BOX_GAP}px`;
      box.style.top = `${union.y - SELECTION_BOX_GAP}px`;
      box.style.width = `${union.width + 2 * SELECTION_BOX_GAP}px`;
      box.style.height = `${union.height + 2 * SELECTION_BOX_GAP}px`;
    }
    // How far the header, and the toolbar and zoom controls, float into the board.
    const reach = (edge: "top" | "bottom", corner = false) =>
      Math.max(
        0,
        ...[
          ...(board.parentElement === null ? [] : boardChromeAt(board.parentElement, edge)),
          ...(corner ? (board.parentElement?.querySelectorAll("[data-board-corner]") ?? []) : []),
        ].map((element) => {
          const drawn = element.getBoundingClientRect();
          if (drawn.height === 0) return 0;
          return edge === "top" ? drawn.bottom - area.top : area.bottom - drawn.top;
        }),
      );
    if (docked) {
      // Above the zoom corner too, whose minimap hides while the bar is docked.
      const cover = reach("bottom", true);
      bar.style.left = `${Math.max(DOCK_GAP, (board.clientWidth - bar.offsetWidth) / 2)}px`;
      bar.style.top = `${Math.max(DOCK_GAP, board.clientHeight - cover - DOCK_GAP - bar.offsetHeight)}px`;
      return;
    }
    if (union === null) return;
    const local = (rect: DOMRect) => ({
      x: rect.left - area.left,
      y: rect.top - area.top,
      width: rect.width,
      height: rect.height,
    });
    // Another box's prompt and model, which the bar would make hard to reach, and the title of a
    // section around the cards, which it would hide.
    const controls = [
      ...board.querySelectorAll("[data-board-controls]"),
      ...[...board.querySelectorAll('[data-board-section] input[data-board-rest="title"]')].flatMap(
        (title) => (title.parentElement === null ? [] : [title.parentElement]),
      ),
    ]
      .filter((element) => element.closest("[data-board-selected]") === null)
      .map((element) => local(element.getBoundingClientRect()));
    const spot = selectionBarSpot(
      { x: union.x, y: union.y, width: union.width, height: union.height },
      { width: bar.offsetWidth, height: bar.offsetHeight },
      { width: board.clientWidth, height: board.clientHeight },
      {
        top: reach("top"),
        bottom: reach("bottom"),
        left: board.parentElement === null ? 0 : boardRailReach(board.parentElement, area.left),
      },
      rects.map(local),
      controls,
    );
    bar.style.left = `${spot.left}px`;
    bar.style.top = `${spot.top}px`;
  });
  const deleteLabel = `Delete ${removable}`;
  const keptReason = `Only whoever added ${kept === 1 ? "it" : "these"}, or the board owner, can delete`;
  return (
    <>
      {refs.size > 1 && !hidden ? (
        <div
          ref={boxRef}
          aria-hidden
          data-selection-box
          className="pointer-events-none absolute z-10 rounded-md border border-primary"
        />
      ) : null}
      <div
        ref={barRef}
        data-board-overlay
        data-selection-bar
        data-selection-docked={docked ? "" : undefined}
        className={cn(
          "absolute top-2 left-2 z-20 flex items-center gap-1 rounded-xl border border-board-hairline bg-card py-1 ps-3 pe-1 text-ui-sm text-card-foreground shadow-board",
          hidden && "invisible",
        )}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span role="status" className="whitespace-nowrap tabular-nums">
          {count} selected
        </span>
        {children}
        {docked ? (
          <>
            {actions.length === 0 ? null : (
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      size="icon-lg"
                      variant="ghost-muted"
                      aria-label="More for the selection"
                    />
                  }
                >
                  <EllipsisIcon />
                </MenuTrigger>
                <MenuPopup align="center" side="top">
                  {actions.map((action) => (
                    <MenuItem key={action.label} onClick={action.run}>
                      {action.icon}
                      {action.label}
                    </MenuItem>
                  ))}
                </MenuPopup>
              </Menu>
            )}
            {removable === 0 ? (
              kept === 0 ? null : (
                <WhyNot reason={keptReason}>
                  <Button size="icon-lg" variant="ghost-muted" aria-label="Delete" disabled>
                    <Trash2Icon />
                  </Button>
                </WhyNot>
              )
            ) : (
              <Button
                size="icon-lg"
                variant="ghost-muted"
                aria-label={deleteLabel}
                data-selection-delete
                onClick={onDelete}
              >
                <Trash2Icon />
              </Button>
            )}
            <Button
              size="icon-lg"
              variant="ghost-muted"
              aria-label="Clear selection"
              onClick={onClear}
            >
              <XIcon />
            </Button>
          </>
        ) : (
          <>
            {actions
              .filter((action) => action.primary === true)
              .map((action) => (
                <Button key={action.label} size="ui-sm" variant="ghost" onClick={action.run}>
                  {action.icon}
                  {action.label}
                </Button>
              ))}
            {actions
              .filter((action) => action.primary !== true)
              .map((action) => (
                <BarIconButton key={action.label} label={action.label} onClick={action.run}>
                  {action.icon}
                </BarIconButton>
              ))}
            {removable === 0 ? (
              kept === 0 ? null : (
                <WhyNot reason={keptReason}>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete"
                    disabled
                    data-selection-kept
                  >
                    <Trash2Icon />
                  </Button>
                </WhyNot>
              )
            ) : (
              <BarIconButton
                label={deleteLabel}
                tip="Delete"
                data-selection-delete
                onClick={onDelete}
              >
                <Trash2Icon />
              </BarIconButton>
            )}
            <BarIconButton label="Clear selection" tip="Clear selection (Esc)" onClick={onClear}>
              <XIcon />
            </BarIconButton>
          </>
        )}
      </div>
    </>
  );
}
