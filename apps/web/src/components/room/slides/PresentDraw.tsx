import { EraserIcon, HighlighterIcon, PenLineIcon, Trash2Icon } from "lucide-react";
import {
  ROOM_PRESENT_INKS,
  type RoomPresentInk,
  type RoomPresentPen,
  type RoomStroke,
} from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import { NO_DRAWINGS, type PresentDrawings, withDrawEvent } from "../../../guest/presentAudience";
import { Button } from "../../ui/button";
import {
  type DrawSend,
  drawRoomLeft,
  drawSender,
  PEN_WIDTHS,
  slidePixel,
  strokeAt,
  strokePath,
  strokeWith,
} from "./presentDraw.logic";
import { SLIDE_BOX } from "./SlideStage";

/** The pen's colours, from the theme, so ink reads the same in every Present. */
const INK_COLOURS: Readonly<Record<RoomPresentInk, string>> = {
  red: "var(--destructive)",
  blue: "var(--primary)",
  green: "var(--success)",
  yellow: "var(--warning)",
  white: "var(--color-white)",
  black: "var(--color-black)",
};
const INK_NAMES: Readonly<Record<RoomPresentInk, string>> = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  white: "White",
  black: "Black",
};

/** What the pen does now: draws in a colour and width, or erases. */
export interface PresentPen {
  readonly ink: RoomPresentInk;
  readonly pen: RoomPresentPen;
}
export type PresentTool = "pen" | "eraser";

/** Drawing in Present shared with the others, where the board passes presenting on. */
export interface PresentDrawLink {
  readonly drawings?: PresentDrawings | undefined;
  /** Shows on this page what it drew, at once. */
  readonly drawn?: ((slideId: string, strokes: ReadonlyArray<RoomStroke>) => void) | undefined;
  /** Sends what the pen did to the others. */
  readonly draw?: ((request: DrawSend) => Promise<unknown>) | undefined;
}

/**
 * What is drawn over each slide of this presentation. Shared, it is the board's, kept while the
 * presentation lasts; alone, it is this page's, gone when Present closes. Never in the deck.
 */
export function usePresentDrawing(
  link: PresentDrawLink | undefined,
  shared: boolean,
  /** Whether the board took this page as presenter: what the pen does waits until then. */
  sendable: boolean,
) {
  const [own, setOwn] = useState<PresentDrawings>(NO_DRAWINGS);
  const post = useStableCallback(
    (request: DrawSend): Promise<unknown> => link?.draw?.(request) ?? Promise.resolve(),
  );
  const ready = useStableCallback(() => sendable);
  const [send] = useState(() => drawSender(post, ready));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sends to the board host what the pen did while the page was not yet its presenter
  useEffect(() => {
    if (sendable) send.resume();
  }, [send, sendable]);
  const drawings = shared ? (link?.drawings ?? NO_DRAWINGS) : own;
  const set = (slideId: string, strokes: ReadonlyArray<RoomStroke>) => {
    if (shared) link?.drawn?.(slideId, strokes);
    else setOwn((now) => withDrawEvent(now, { slideId, strokes }));
  };
  return {
    drawings,
    canStart: (slideId: string) => drawRoomLeft(drawings, slideId),
    /** Points added to a stroke being drawn, for the others to see as it is drawn. */
    added: (slideId: string, stroke: RoomStroke, points: ReadonlyArray<number>) => {
      if (!shared || points.length === 0) return;
      send({
        type: "draw",
        slideId,
        strokeId: stroke.id,
        ink: stroke.ink,
        pen: stroke.pen,
        points,
      });
    },
    done: (slideId: string, stroke: RoomStroke) =>
      set(slideId, [
        ...(drawings.get(slideId) ?? []).filter((one) => one.id !== stroke.id),
        stroke,
      ]),
    erase: (slideId: string, strokeId: string | null) => {
      const strokes = drawings.get(slideId) ?? [];
      if (strokes.length === 0) return;
      set(slideId, strokeId === null ? [] : strokes.filter((one) => one.id !== strokeId));
      if (shared) send({ type: "erase", slideId, strokeId });
    },
  };
}

/** Keeps a stroke's moves coming once the pointer leaves; a pointer already gone cannot be held. */
const capture = (element: Element, pointerId: number) => {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // The pointer lifted before its press arrived.
  }
};

const newStrokeId = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 24);

function StrokeLine({ stroke }: { readonly stroke: RoomStroke }) {
  return (
    <path
      d={strokePath(stroke.points)}
      fill="none"
      stroke={INK_COLOURS[stroke.ink]}
      strokeWidth={PEN_WIDTHS[stroke.pen]}
      strokeOpacity={stroke.pen === "marker" ? 0.4 : 1}
      strokeLinecap="round"
      strokeLinejoin="round"
      data-slide-stroke={stroke.id}
    />
  );
}

/**
 * What is drawn over the slide, in the slide's own pixels so it sits in the same place on every
 * screen, and with a pen or eraser on, a layer over the stage that takes the pointer: a tap draws
 * or erases there instead of moving on. One path per stroke; nothing repaints while nobody draws.
 */
export function PresentInk({
  strokes,
  tool,
  pen,
  onStart,
  onAdded,
  onDone,
  onErase,
}: {
  readonly strokes: ReadonlyArray<RoomStroke>;
  readonly tool: PresentTool | null;
  readonly pen: PresentPen;
  /** Whether a stroke may start: false when the slide holds no more. */
  readonly onStart: () => boolean;
  readonly onAdded: (stroke: RoomStroke, points: ReadonlyArray<number>) => void;
  readonly onDone: (stroke: RoomStroke) => void;
  readonly onErase: (strokeId: string) => void;
}) {
  const inkRef = useRef<SVGSVGElement>(null);
  const [drawing, setDrawing] = useState<RoomStroke | null>(null);
  // Moves can come faster than renders; the stroke drawn so far is here, and shown from state.
  const drawn = useRef<RoomStroke | null>(null);
  const pointer = useRef<number | null>(null);
  const draw = (stroke: RoomStroke | null) => {
    drawn.current = stroke;
    setDrawing(stroke);
  };
  const pointOf = (clientX: number, clientY: number) => {
    const box = inkRef.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) return null;
    return slidePixel((clientX - box.left) / box.width, (clientY - box.top) / box.height);
  };
  const erase = (clientX: number, clientY: number) => {
    const point = pointOf(clientX, clientY);
    const hit = point === null ? null : strokeAt(strokes, point[0], point[1]);
    if (hit !== null) onErase(hit.id);
  };
  const finish = () => {
    pointer.current = null;
    if (drawn.current !== null) onDone(drawn.current);
    draw(null);
  };
  if (strokes.length === 0 && drawing === null && tool === null) return null;
  return (
    <>
      <svg
        ref={inkRef}
        aria-hidden
        viewBox="0 0 1920 1080"
        className="pointer-events-none absolute inset-0 m-auto"
        style={SLIDE_BOX}
        data-slide-ink
      >
        {strokes.map((stroke) =>
          stroke.id === drawing?.id ? null : <StrokeLine key={stroke.id} stroke={stroke} />,
        )}
        {drawing === null ? null : <StrokeLine stroke={drawing} />}
      </svg>
      {tool === null ? null : (
        <div
          className="absolute inset-0 z-[5] cursor-crosshair touch-none"
          data-slide-ink-input={tool}
          onPointerDown={(event) => {
            if (event.button !== 0 || pointer.current !== null) return;
            capture(event.currentTarget, event.pointerId);
            pointer.current = event.pointerId;
            if (tool === "eraser") return erase(event.clientX, event.clientY);
            const point = pointOf(event.clientX, event.clientY);
            if (point === null || !onStart()) {
              pointer.current = null;
              return;
            }
            const stroke: RoomStroke = { id: newStrokeId(), ...pen, points: [...point] };
            draw(stroke);
            onAdded(stroke, stroke.points);
          }}
          onPointerMove={(event) => {
            if (pointer.current !== event.pointerId) return;
            if (tool === "eraser") return erase(event.clientX, event.clientY);
            const before = drawn.current;
            if (before === null) return;
            const moves = event.nativeEvent.getCoalescedEvents?.() ?? [];
            let points = before.points;
            for (const move of moves.length > 0 ? moves : [event]) {
              const point = pointOf(move.clientX, move.clientY);
              if (point !== null) points = strokeWith(points, point[0], point[1]);
            }
            if (points === before.points) return;
            const next = { ...before, points };
            draw(next);
            onAdded(next, points.slice(before.points.length));
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
          onClick={(event) => event.stopPropagation()}
        />
      )}
    </>
  );
}

/** The pen's colours and widths, the highlighter, the eraser and Clear, above Present's controls. */
export function PresentPenBar({
  tool,
  pen,
  canClear,
  onTool,
  onPen,
  onClear,
}: {
  readonly tool: PresentTool;
  readonly pen: PresentPen;
  readonly canClear: boolean;
  readonly onTool: (tool: PresentTool) => void;
  readonly onPen: (pen: PresentPen) => void;
  readonly onClear: () => void;
}) {
  const choose = (next: Partial<PresentPen>) => {
    onPen({ ...pen, ...next });
    onTool("pen");
  };
  const drawingWith = (name: RoomPresentPen) => tool === "pen" && pen.pen === name;
  return (
    <div
      role="toolbar"
      aria-label="Pen"
      className="flex max-w-[calc(100vw-1rem)] flex-wrap items-center justify-center gap-1 rounded-3xl bg-black/75 p-1 text-white/80 shadow-sm ring-1 ring-white/15 max-sm:gap-0"
      data-slide-pen-bar
    >
      {ROOM_PRESENT_INKS.map((ink) => (
        <Button
          key={ink}
          size="icon-sm"
          variant={tool === "pen" && pen.ink === ink ? "default" : "overlay"}
          aria-label={`${INK_NAMES[ink]} ink`}
          aria-pressed={tool === "pen" && pen.ink === ink}
          onClick={() => choose({ ink })}
        >
          <span
            aria-hidden
            className="size-3.5 rounded-full ring-1 ring-white/40"
            style={{ background: INK_COLOURS[ink] }}
          />
        </Button>
      ))}
      <div className="mx-1 h-4 w-px shrink-0 bg-white/15 max-sm:mx-0.5" />
      <Button
        size="icon-sm"
        variant={drawingWith("thin") ? "default" : "overlay"}
        aria-label="Thin pen"
        aria-pressed={drawingWith("thin")}
        onClick={() => choose({ pen: "thin" })}
      >
        <PenLineIcon className="size-3.5" />
      </Button>
      <Button
        size="icon-sm"
        variant={drawingWith("thick") ? "default" : "overlay"}
        aria-label="Thick pen"
        aria-pressed={drawingWith("thick")}
        onClick={() => choose({ pen: "thick" })}
      >
        <PenLineIcon />
      </Button>
      <Button
        size="icon-sm"
        variant={drawingWith("marker") ? "default" : "overlay"}
        aria-label="Highlighter"
        aria-pressed={drawingWith("marker")}
        onClick={() => choose({ pen: "marker" })}
      >
        <HighlighterIcon />
      </Button>
      <Button
        size="icon-sm"
        variant={tool === "eraser" ? "default" : "overlay"}
        aria-label="Eraser"
        aria-pressed={tool === "eraser"}
        onClick={() => onTool("eraser")}
      >
        <EraserIcon />
      </Button>
      <div className="mx-1 h-4 w-px shrink-0 bg-white/15 max-sm:mx-0.5" />
      <Button size="sm" variant="overlay" disabled={!canClear} onClick={onClear}>
        <Trash2Icon />
        Clear
      </Button>
    </div>
  );
}
