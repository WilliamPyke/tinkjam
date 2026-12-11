import { ShapesIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tip } from "./SlideFields";
import { type SlideShapeKind, slideShapeKit } from "./slideShapes.logic";

const SHAPES = slideShapeKit();

/** What the Shapes menu adds: the two plain boxes first, then the drawn shapes. */
export type SlideShapePick = "rectangle" | "ellipse" | SlideShapeKind;

const PICKS: ReadonlyArray<{ readonly kind: SlideShapePick; readonly name: string }> = [
  { kind: "rectangle", name: "Rectangle" },
  { kind: "ellipse", name: "Ellipse" },
  ...SHAPES.KINDS.map((kind) => ({ kind, name: SHAPES.NAMES[kind] ?? kind })),
];

function ShapePreview({ kind }: { readonly kind: SlideShapePick }) {
  const drawn = {
    fill: "currentColor",
    fillOpacity: 0.12,
    stroke: "currentColor",
    strokeWidth: 1.75,
    vectorEffect: "non-scaling-stroke",
    strokeLinejoin: "round",
  } as const;
  return (
    <svg viewBox="-4 -4 108 108" preserveAspectRatio="none" aria-hidden className="size-5">
      {kind === "rectangle" || kind === "rounded" ? (
        <rect x={0} y={12} width={100} height={76} rx={kind === "rounded" ? 26 : 8} {...drawn} />
      ) : kind === "ellipse" ? (
        <ellipse cx={50} cy={50} rx={50} ry={40} {...drawn} />
      ) : (
        <polygon points={SHAPES.pointsOf(kind)} {...drawn} />
      )}
    </svg>
  );
}

/** The top bar's Shapes tool: rectangles, ellipses and the drawn shapes, in one menu. */
export function SlideShapeTool({ onPick }: { readonly onPick: (kind: SlideShapePick) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tip label="Shapes">
        <PopoverTrigger
          render={
            <Button size="icon-sm" variant="ghost" aria-label="Shapes" data-slide-insert="shapes" />
          }
        >
          <ShapesIcon />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact">
        <div className="grid grid-cols-6 gap-0.5" data-slide-shapes>
          {PICKS.map((pick) => (
            <Tip key={pick.kind} label={pick.name}>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={pick.name}
                data-slide-insert={pick.kind}
                onClick={() => {
                  setOpen(false);
                  onPick(pick.kind);
                }}
              >
                <ShapePreview kind={pick.kind} />
              </Button>
            </Tip>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
