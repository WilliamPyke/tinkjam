import { ROOM_BOARD_EDGE_LABEL_MAX_LENGTH } from "@t3tools/contracts";
import {
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  createContext,
  memo,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import {
  type BoardLineShape,
  boardLine,
  boardLineObstaclesNear,
  boardLineSides,
} from "./boardLineRoute.logic";
import {
  type BoardBox,
  type BoardLineSlots,
  type BoardPoint,
  type BoardSide,
  boardConnector,
  type boardFarText,
  boardGripScale,
  boardLineEnds,
  boardLineScale,
  boardTouchScale,
} from "./roomBoard.logic";
import { type BoardLiveDrag, useBoardLineEnd } from "./roomBoardLive";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

/** A press on a line: where, and the keys that add it to the selection. */
export interface BoardLinePress {
  readonly clientX: number;
  readonly clientY: number;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
}

// The box a label is drawn in, around the line's middle; the label inside is as wide as its words.
const LABEL_BOX = { width: 360, height: 40 };
// How far a curve's middle moves with its control points, which sway together.
const SWAY_AT_MIDDLE = 0.75;
const LABEL_CLASS =
  "max-w-full truncate rounded-sm bg-board-canvas px-1.5 py-0.5 text-sm leading-5 text-foreground";

/** A line's end where someone, this person too, is dragging its card now, or where it is stored. */
const liveEnd = (box: BoardBox, live: BoardLiveDrag | undefined): BoardBox =>
  live === undefined
    ? box
    : {
        x: live.x ?? box.x,
        y: live.y ?? box.y,
        width: live.w ?? box.width,
        height: live.h ?? box.height,
      };

/** A stroke width in board pixels, thickened as the board zooms out; see `boardLineScale`. */
export const boardStroke = (width: number) => `calc(${width}px * var(--board-line-scale, 1))`;

// Set only on the parts that read them: set on the whole board, they restyled every card on each
// frame of a zoom. The zoom is held clamped to where the scales change, so past it nothing renders.
export const BoardScaleContext = createContext(1);
/** `boardFarText` of the board's zoom: a note fits its words anew when it changes. */
export const BoardFarContext = createContext<ReturnType<typeof boardFarText>>(null);
export const boardScaleZoom = (zoom: number) => Math.min(2, Math.max(0.25, zoom));
export const boardScaleStyle = (zoom: number) =>
  ({
    "--board-touch-scale": boardTouchScale(zoom),
    "--board-line-scale": boardLineScale(zoom),
    "--board-grip-scale": boardGripScale(zoom),
  }) as CSSProperties;

export function BoardScaled({ children }: { readonly children: ReactNode }) {
  return (
    <div className="contents" style={boardScaleStyle(use(BoardScaleContext))}>
      {children}
    </div>
  );
}

const sameBox = (a: BoardBox, b: BoardBox) =>
  a === b || (a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

export type BoardLineEnd = "from" | "to";

/** A card a line keeps out of, named as a line names its ends. */
export interface BoardLineObstacle extends BoardBox {
  readonly ref: string;
}

// The shape this person last gave a line on each board, which their next line there takes.
// Kept for the tab, so a reload does not forget it.
const lastShapes = new Map<string, BoardLineShape>();
const shapeKey = (board: string) => `tinkjam:board-line-shape:v1:${board}`;
export const lastBoardLineShape = (board: string): BoardLineShape => {
  const held = lastShapes.get(board);
  if (held !== undefined) return held;
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(shapeKey(board));
  } catch {}
  const shape = stored === "elbow" ? "elbow" : "curve";
  lastShapes.set(board, shape);
  return shape;
};
export const rememberBoardLineShape = (board: string, shape: BoardLineShape) => {
  lastShapes.set(board, shape);
  try {
    sessionStorage.setItem(shapeKey(board), shape);
  } catch {}
};

// An underdamped spring: a line's belly trails its cards, swings past once and settles in about
// 600 ms.
const STIFFNESS = 320;
const DAMPING = 21;
/** How much of its cards' movement a line's belly is left behind by. */
const LAG = 0.9;
const MAX_SWAY = 70;
/** Half a pixel: closer to rest than this, a line stops drawing. */
const SETTLED = 0.5;
// More lines than this springing at once (a big selection dragged) just follow their cards.
const MAX_SWAYING = 30;
let swaying = 0;

const limit = (value: number) => Math.max(-MAX_SWAY, Math.min(MAX_SWAY, value));

interface Sway {
  x: number;
  y: number;
  vx: number;
  vy: number;
  from: BoardBox;
  to: BoardBox;
  ends: { readonly sides: readonly [BoardSide, BoardSide]; readonly slots: BoardLineSlots };
  /** Midway between its cards' corners: it moves as they move, never as they grow. */
  spot: { readonly x: number; readonly y: number };
  frame: number;
  at: number;
  /** The path last written, so a frame that changes nothing writes nothing. */
  drawn: string;
}

interface BoardEdgeLineProps {
  readonly id: string;
  readonly fromRef: string;
  readonly toRef: string;
  readonly from: BoardBox;
  readonly to: BoardBox;
  /** Where along each end's side it attaches; see `boardLineSlots`. */
  readonly fromSlot: number;
  readonly toSlot: number;
  readonly color: string;
  readonly width: number;
  readonly marker: string;
  readonly dashed?: boolean;
  readonly shape: BoardLineShape;
  /**
   * Every card it might pass through: a curve picks sides clear of them, an elbow goes around
   * them. It minds only those near it.
   */
  readonly obstacles?: ReadonlyArray<BoardLineObstacle> | undefined;
  /** Whether a press on it selects it, for whoever may edit the board. */
  readonly selectable: boolean;
  /** Stable across renders: a line given a new one would draw again. */
  readonly onSelect: (id: string, press: BoardLinePress) => void;
  /** A double-click on it or its label writes its label. Stable too. */
  readonly onEditLabel?: ((id: string) => void) | undefined;
  /** A few words drawn at its middle. */
  readonly label?: string | undefined;
  /** Set while it is selected: a press on either end's handle moves that end. Stable too. */
  readonly onGrabEnd?:
    | ((id: string, end: BoardLineEnd, event: PointerEvent<SVGElement>) => void)
    | undefined;
  /** Set with `onGrabEnd`: Enter or Space on an end's handle, to pick its card by keyboard. */
  readonly onPickEnd?: ((id: string, end: BoardLineEnd) => void) | undefined;
  /** The layer above the cards. */
  readonly over: SVGGElement | null;
}

/**
 * Brings forward the lines on the cards `refs` names and the lines `edgeIds` names, each with its
 * faint copy above the cards, and dims the rest. With none of them, every line shows as it is and
 * no copy shows. Set on the page, not in state, so hovering a card re-renders nothing.
 */
function focusBoardLines(
  layer: HTMLElement | null,
  refs: ReadonlySet<string>,
  edgeIds: ReadonlySet<string>,
) {
  if (layer === null) return;
  let any = false;
  for (const line of layer.querySelectorAll<SVGElement>("[data-line-id]")) {
    const on =
      edgeIds.has(line.dataset.lineId ?? "") ||
      refs.has(line.dataset.lineFrom ?? "") ||
      refs.has(line.dataset.lineTo ?? "");
    any ||= on;
    line.toggleAttribute("data-line-focus", on);
  }
  layer.toggleAttribute("data-lines-focused", any);
}

/**
 * Which lines stand out: those on the cards selected or under the pointer (as one being dragged
 * is), and the lines selected or under it. Put `ref` and the handlers on the element holding every
 * line.
 */
export function useBoardLineFocus(
  selected: ReadonlySet<string>,
  selectedEdges: ReadonlySet<string>,
  lineCount: number,
) {
  const layer = useRef<HTMLDivElement | null>(null);
  const hovered = useRef<{ item: string | null; edge: string | null }>({ item: null, edge: null });
  const shown = useRef({ key: "", edges: "", lines: 0 });
  const focus = useStableCallback((key: string, edges: string, lines: number) => {
    shown.current = { key, edges, lines };
    const over = hovered.current;
    const refs = new Set(key === "" ? [] : key.split(" "));
    if (over.item !== null) refs.add(over.item);
    const edgeIds = new Set(edges === "" ? [] : edges.split(" "));
    if (over.edge !== null) edgeIds.add(over.edge);
    focusBoardLines(layer.current, lines === 0 ? new Set<string>() : refs, edgeIds);
  });
  const selectedKey = [...selected].join(" ");
  const edgesKey = [...selectedEdges].join(" ");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- marks the selection's lines on the page, as hovering does, so no line re-renders for it
  useLayoutEffect(
    () => focus(selectedKey, edgesKey, lineCount),
    [focus, selectedKey, edgesKey, lineCount],
  );
  const hover = (item: string | null, edge: string | null) => {
    if (hovered.current.item === item && hovered.current.edge === edge) return;
    hovered.current = { item, edge };
    focus(shown.current.key, shown.current.edges, shown.current.lines);
  };
  return {
    ref: layer,
    onPointerOver: (event: PointerEvent<HTMLElement>) => {
      const target = event.target instanceof Element ? event.target : null;
      const edge = target?.closest("[data-board-edge]")?.getAttribute("data-board-edge") ?? null;
      const item =
        edge === null
          ? (target?.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem ?? null)
          : null;
      hover(item, edge);
    },
    onPointerOut: (event: PointerEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node) || !event.currentTarget.contains(next)) hover(null, null);
    },
  };
}

/**
 * One line between two cards. It reads its ends' live drags itself, so a drag redraws only the
 * lines on the moving card. Its faint copy in `over`, above the cards, shows only while
 * `focusBoardLines` brings it forward, so most lines never cross cards. Ends compare by value.
 */
export const BoardEdgeLine = memo(function BoardEdgeLine({
  id,
  fromRef,
  toRef,
  from,
  to,
  fromSlot,
  toSlot,
  color,
  width,
  marker,
  dashed = false,
  shape,
  obstacles,
  selectable,
  onSelect,
  onEditLabel,
  label,
  onGrabEnd,
  onPickEnd,
  over,
}: BoardEdgeLineProps) {
  const start = liveEnd(from, useBoardLineEnd(fromRef));
  const end = liveEnd(to, useBoardLineEnd(toRef));
  const around = obstacles?.filter((other) => other.ref !== fromRef && other.ref !== toRef);
  // The sides it attaches by change only once the other pair is clearly better.
  const [held, setHeld] = useState(() => boardLineSides(shape, start, end, around));
  const sides = boardLineSides(shape, start, end, around, held);
  if (sides !== held) setHeld(sides);
  const slots = { from: fromSlot, to: toSlot };
  const elbow = shape === "elbow";
  const { path, middle } = boardLine(shape, start, end, { sides, slots }, around);
  const group = useRef<SVGGElement>(null);
  const labelBox = useRef<SVGForeignObjectElement>(null);
  const ghost = useRef<SVGPathElement>(null);
  const sway = useRef<Sway | null>(null);
  const spot = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the spring writes paths to the DOM between renders, and stops once settled
  useLayoutEffect(() => {
    if (sway.current === null) {
      sway.current = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        from: start,
        to: end,
        ends: { sides, slots },
        spot,
        frame: 0,
        at: 0,
        drawn: "",
      };
    }
    const state = sway.current;
    const dx = spot.x - state.spot.x;
    const dy = spot.y - state.spot.y;
    state.from = start;
    state.to = end;
    state.ends = { sides, slots };
    state.spot = spot;
    const draw = (rest: boolean) => {
      const drawn = boardConnector(state.from, state.to, rest ? undefined : state, state.ends);
      const d = drawn.path;
      if (d === state.drawn) return;
      state.drawn = d;
      for (const line of group.current?.querySelectorAll("path") ?? []) line.setAttribute("d", d);
      ghost.current?.setAttribute("d", d);
      const sway = rest ? 0 : SWAY_AT_MIDDLE;
      const box = labelBox.current;
      box?.setAttribute("x", String(drawn.middle.x + state.x * sway - LABEL_BOX.width / 2));
      box?.setAttribute("y", String(drawn.middle.y + state.y * sway - LABEL_BOX.height / 2));
    };
    const stop = () => {
      if (state.frame !== 0) {
        cancelAnimationFrame(state.frame);
        swaying -= 1;
      }
      state.x = state.y = state.vx = state.vy = 0;
      state.frame = 0;
    };
    const step = (now: number) => {
      const seconds = Math.min(0.032, (now - state.at) / 1000);
      state.at = now;
      state.vx += (-STIFFNESS * state.x - DAMPING * state.vx) * seconds;
      state.vy += (-STIFFNESS * state.y - DAMPING * state.vy) * seconds;
      state.x += state.vx * seconds;
      state.y += state.vy * seconds;
      // Under half a pixel this frame and from rest: nothing more worth drawing.
      const settled =
        Math.abs(state.x) < SETTLED &&
        Math.abs(state.y) < SETTLED &&
        (Math.abs(state.vx) + Math.abs(state.vy)) * seconds < SETTLED;
      if (settled) {
        stop();
        draw(true);
        return;
      }
      draw(false);
      state.frame = requestAnimationFrame(step);
    };
    state.drawn = path;
    // An elbow line keeps its corners square: it follows its cards and never springs.
    if (elbow) return stop();
    if (dx !== 0 || dy !== 0) {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false) return;
      // A line longer than the screen, or one of a great many moving at once, just follows.
      const scale = state.frame === 0 ? (group.current?.getScreenCTM()?.a ?? 1) : 1;
      const long =
        Math.hypot(end.x - start.x, end.y - start.y) * scale >
        Math.max(window.innerWidth, window.innerHeight);
      if (state.frame === 0 && (long || swaying >= MAX_SWAYING)) return;
      state.x = limit(state.x - dx * LAG);
      state.y = limit(state.y - dy * LAG);
    }
    if (state.x === 0 && state.y === 0 && state.frame === 0) return;
    // React just wrote the resting path; put the swaying one back before paint.
    draw(false);
    if (state.frame === 0) {
      swaying += 1;
      state.at = performance.now();
      state.frame = requestAnimationFrame(step);
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a frame still pending must not outlive the line
  useLayoutEffect(
    () => () => {
      const state = sway.current;
      if (state === null || state.frame === 0) return;
      cancelAnimationFrame(state.frame);
      state.frame = 0;
      swaying -= 1;
    },
    [],
  );

  return (
    <g
      ref={group}
      data-line-id={id}
      data-line-from={fromRef}
      data-line-to={toRef}
      className="[[data-lines-focused]_&]:opacity-30 data-[line-focus]:opacity-100!"
    >
      {selectable ? (
        <path
          d={path}
          fill="none"
          stroke="transparent"
          style={{ strokeWidth: boardStroke(16) }}
          // Round, so a short straight line's tilt while it sways never cuts its ends' reach.
          strokeLinecap="round"
          pointerEvents="stroke"
          data-board-edge={id}
          className="cursor-pointer"
          onPointerDown={stopPointer}
          onClick={(event) => onSelect(id, event)}
          onDoubleClick={(event) => {
            if (onEditLabel === undefined) return;
            event.stopPropagation();
            onEditLabel(id);
          }}
        />
      ) : null}
      <path
        d={path}
        fill="none"
        stroke="var(--color-background)"
        style={{ strokeWidth: boardStroke(width + 3) }}
        strokeLinecap="round"
      />
      <path
        d={path}
        fill="none"
        stroke={color}
        style={{ strokeWidth: boardStroke(width) }}
        strokeLinecap="round"
        strokeDasharray={dashed ? "7 6" : undefined}
        markerEnd={marker}
      />
      {label === undefined ? null : (
        <foreignObject
          ref={labelBox}
          x={middle.x - LABEL_BOX.width / 2}
          y={middle.y - LABEL_BOX.height / 2}
          width={LABEL_BOX.width}
          height={LABEL_BOX.height}
          className="overflow-visible"
        >
          <div className="flex h-full items-center justify-center">
            <span
              data-board-edge={selectable ? id : undefined}
              data-board-line-label=""
              className={cn(LABEL_CLASS, selectable && "pointer-events-auto cursor-pointer")}
              onPointerDown={selectable ? stopPointer : undefined}
              onClick={selectable ? (event) => onSelect(id, event) : undefined}
              onDoubleClick={
                onEditLabel === undefined
                  ? undefined
                  : (event) => {
                      event.stopPropagation();
                      onEditLabel(id);
                    }
              }
            >
              {label}
            </span>
          </div>
        </foreignObject>
      )}
      {over === null
        ? null
        : createPortal(
            <>
              <path
                ref={ghost}
                data-line-id={id}
                data-line-from={fromRef}
                data-line-to={toRef}
                aria-hidden
                className="hidden data-[line-focus]:inline"
                d={path}
                fill="none"
                stroke={color}
                strokeOpacity={0.35}
                style={{ strokeWidth: boardStroke(width) }}
                strokeLinecap="round"
                strokeDasharray="2 7"
              />
              {onGrabEnd === undefined ? null : (
                <BoardLineEndHandles
                  ends={boardLineEnds(start, end, { sides, slots })}
                  onGrab={(which, event) => onGrabEnd(id, which, event)}
                  onPick={(which) => onPickEnd?.(id, which)}
                />
              )}
            </>,
            over,
          )}
    </g>
  );
}, sameEdgeProps);

/**
 * The field a line's label is written in, at the line's middle: Enter or clicking away keeps it,
 * Escape leaves it as it was, and empty takes it off.
 */
export function BoardLineLabelField({
  at,
  style,
  initial,
  onDone,
  onCancel,
}: {
  readonly at: BoardPoint;
  readonly style?: CSSProperties | undefined;
  readonly initial: string;
  readonly onDone: (text: string) => void;
  readonly onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  // Enter or Escape moves focus to the board, whose blur must not finish it a second time.
  const finished = useRef(false);
  const finish = (keep: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (keep) onDone(text);
    else onCancel();
  };
  return (
    <input
      aria-label="Line label"
      ref={(input) => input?.focus({ preventScroll: true })}
      value={text}
      maxLength={ROOM_BOARD_EDGE_LABEL_MAX_LENGTH}
      placeholder="Label"
      data-board-overlay=""
      className={cn(
        LABEL_CLASS,
        "absolute z-20 field-sizing-content max-w-90 min-w-24 -translate-x-1/2 -translate-y-1/2 text-center outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset",
      )}
      style={{ left: at.x, top: at.y, ...style }}
      onPointerDown={stopPointer}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

/** A selected line's two ends, drawn above the cards, each a handle that moves that end. */
function BoardLineEndHandles({
  ends,
  onGrab,
  onPick,
}: {
  readonly ends: { readonly start: BoardPoint; readonly end: BoardPoint };
  readonly onGrab: (end: BoardLineEnd, event: PointerEvent<SVGElement>) => void;
  readonly onPick: (end: BoardLineEnd) => void;
}) {
  return (["from", "to"] as const).map((which) => {
    const at = which === "from" ? ends.start : ends.end;
    return (
      <g key={which}>
        <circle
          aria-hidden
          cx={at.x}
          cy={at.y}
          fill="var(--color-background)"
          stroke="var(--color-primary)"
          style={{ r: "calc(5px * var(--board-grip-scale, 1))", strokeWidth: boardStroke(2) }}
        />
        <circle
          data-board-line-end={which}
          role="button"
          tabIndex={0}
          aria-label={which === "from" ? "Move the line's start" : "Move the line's end"}
          cx={at.x}
          cy={at.y}
          fill="transparent"
          pointerEvents="all"
          className="cursor-grab outline-none focus-visible:stroke-ring"
          style={{ r: "calc(12px * var(--board-grip-scale, 1))", strokeWidth: boardStroke(2) }}
          onPointerDown={(event) => onGrab(which, event)}
          onKeyDown={(event) => {
            if ((event.key !== "Enter" && event.key !== " ") || event.repeat) return;
            event.preventDefault();
            event.stopPropagation();
            onPick(which);
          }}
        />
      </g>
    );
  });
}

function sameEdgeProps(before: BoardEdgeLineProps, after: BoardEdgeLineProps): boolean {
  for (const key of Object.keys(after) as Array<keyof BoardEdgeLineProps>) {
    if (key === "from" || key === "to") {
      if (!sameBox(before[key], after[key])) return false;
    } else if (key === "obstacles") {
      if (!sameObstacles(before.obstacles, after.obstacles, after)) return false;
    } else if (before[key] !== after[key]) return false;
  }
  return true;
}

// A card moved far from a line is no reason to draw the line again.
function sameObstacles(
  before: BoardEdgeLineProps["obstacles"],
  after: BoardEdgeLineProps["obstacles"],
  line: BoardEdgeLineProps,
): boolean {
  if (before === after) return true;
  if (before === undefined || after === undefined) return false;
  const was = boardLineObstaclesNear(line.from, line.to, before);
  const now = boardLineObstaclesNear(line.from, line.to, after);
  return (
    was.length === now.length &&
    was.every((box, index) => {
      const other = now[index];
      return other !== undefined && box.ref === other.ref && sameBox(box, other);
    })
  );
}
