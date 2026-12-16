import { type PointerEvent, useState } from "react";

import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./slideEdit.logic";

const RULER = 20;
const STEPS = [10, 20, 50, 100, 200, 500, 1000];

/** Slide pixels between numbered marks, so marks sit at least `least` screen pixels apart. */
const stepFor = (scale: number, least = 56) =>
  STEPS.find((step) => step * scale >= least) ?? STEPS[STEPS.length - 1]!;

/** One ruler's numbered marks, in slide pixels, across the part of it that shows. */
function marks(origin: number, length: number, scale: number, step: number) {
  const first = Math.ceil(-origin / scale / step) * step;
  const last = (length - origin) / scale;
  const out: Array<number> = [];
  for (let at = first; at <= last && out.length < 200; at += step) out.push(at);
  return out;
}

/**
 * Rulers along the top and left of the slide's canvas, in slide pixels. Dragging from one onto
 * the slide makes a guide: from the top ruler one across, from the left one down.
 */
export function SlideRulers({
  left,
  top,
  scale,
  width,
  height,
  onAdd,
}: {
  /** Where the slide's corner is on the canvas, in screen pixels. */
  readonly left: number;
  readonly top: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
  readonly onAdd: (axis: "x" | "y", at: number) => void;
}) {
  const [dragging, setDragging] = useState<{ axis: "x" | "y"; at: number } | null>(null);
  const step = stepFor(scale);
  const minor = (step / 5) * scale;
  const placeOf = (axis: "x" | "y", event: PointerEvent<HTMLElement>) => {
    const canvas = event.currentTarget.parentElement?.getBoundingClientRect();
    if (canvas === undefined) return 0;
    return axis === "x"
      ? (event.clientX - canvas.left - left) / scale
      : (event.clientY - canvas.top - top) / scale;
  };
  const handlers = (axis: "x" | "y") => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging({ axis, at: placeOf(axis, event) });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (dragging?.axis === axis) setDragging({ axis, at: placeOf(axis, event) });
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (dragging?.axis !== axis) return;
      setDragging(null);
      const at = Math.round(placeOf(axis, event));
      if (at >= 0 && at <= (axis === "x" ? SLIDE_WIDTH : SLIDE_HEIGHT)) onAdd(axis, at);
    },
    onPointerCancel: () => setDragging(null),
  });
  const tick = "color-mix(in srgb, var(--color-muted-foreground) 55%, transparent)";
  return (
    <>
      <div
        className="absolute top-0 right-0 left-0 z-10 cursor-row-resize touch-none overflow-hidden border-b border-border bg-background text-3xs text-muted-foreground tabular-nums select-none"
        style={{
          height: RULER,
          backgroundImage: `linear-gradient(to right, ${tick} 1px, transparent 1px)`,
          backgroundSize: `${minor}px 5px`,
          backgroundPosition: `${left}px 100%`,
          backgroundRepeat: "repeat-x",
        }}
        role="presentation"
        data-slide-ruler="top"
        {...handlers("y")}
      >
        {marks(left, width, scale, step).map((at) => (
          <span
            key={at}
            className="absolute top-0 h-full border-s border-muted-foreground/60 ps-0.5 leading-3.5"
            style={{ left: left + at * scale }}
          >
            {at}
          </span>
        ))}
      </div>
      <div
        className="absolute top-0 bottom-0 left-0 z-10 cursor-col-resize touch-none overflow-hidden border-e border-border bg-background text-3xs text-muted-foreground tabular-nums select-none"
        style={{
          width: RULER,
          backgroundImage: `linear-gradient(to bottom, ${tick} 1px, transparent 1px)`,
          backgroundSize: `5px ${minor}px`,
          backgroundPosition: `100% ${top}px`,
          backgroundRepeat: "repeat-y",
        }}
        role="presentation"
        data-slide-ruler="left"
        {...handlers("x")}
      >
        {marks(top, height, scale, step).map((at) => (
          <span
            key={at}
            className="absolute left-0 w-full border-t border-muted-foreground/60 pt-0.5 leading-none [writing-mode:vertical-lr]"
            style={{ top: top + at * scale }}
          >
            {at}
          </span>
        ))}
      </div>
      <div
        aria-hidden
        className="absolute top-0 left-0 z-10 border-e border-b border-border bg-background"
        style={{ width: RULER, height: RULER }}
      />
      {dragging === null ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute z-10 bg-primary"
          style={
            dragging.axis === "x"
              ? { left: left + dragging.at * scale, top: 0, bottom: 0, width: 1 }
              : { top: top + dragging.at * scale, left: 0, right: 0, height: 1 }
          }
        />
      )}
    </>
  );
}
