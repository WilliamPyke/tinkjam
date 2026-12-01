import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon } from "lucide-react";

import { Button } from "../../ui/button";
import { Switch } from "../../ui/switch";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import type { SlideTableChange, SlideTableState } from "./slideBlocks.logic";
import { NumberField, PanelSection } from "./SlideFields";

/** The Design tab's part for a selected table. */
export function SlideTableDesign({
  table,
  onTable,
}: {
  readonly table: SlideTableState;
  readonly onTable: (change: SlideTableChange) => void;
}) {
  return (
    <PanelSection title="Table">
      <p className="text-xs text-muted-foreground">
        {table.rows} × {table.cols}.{" "}
        {table.cell === null
          ? "Click a cell to select it, double-click to type."
          : "Type to replace the cell. Tab moves on."}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="compact" variant="outline" onClick={() => onTable({ op: "row-above" })}>
          Row above
        </Button>
        <Button size="compact" variant="outline" onClick={() => onTable({ op: "row-below" })}>
          Row below
        </Button>
        <Button size="compact" variant="outline" onClick={() => onTable({ op: "column-left" })}>
          Column left
        </Button>
        <Button size="compact" variant="outline" onClick={() => onTable({ op: "column-right" })}>
          Column right
        </Button>
        <Button
          size="compact"
          variant="outline"
          disabled={table.rows <= 1}
          onClick={() => onTable({ op: "remove-row" })}
        >
          Delete row
        </Button>
        <Button
          size="compact"
          variant="outline"
          disabled={table.cols <= 1}
          onClick={() => onTable({ op: "remove-column" })}
        >
          Delete column
        </Button>
      </div>
      <label className="flex items-center justify-between gap-2 text-xs">
        Header row
        <Switch
          size="sm"
          checked={table.header}
          onCheckedChange={(on) => onTable({ op: "header", on })}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        Header fill
        <ToggleGroup
          variant="segmented"
          aria-label="Header fill"
          disabled={!table.header}
          value={[table.fill]}
          onValueChange={(value) => {
            const to = value[0];
            if (to === "none" || to === "surface" || to === "accent") onTable({ op: "fill", to });
          }}
        >
          <ToggleGroupItem value="none">None</ToggleGroupItem>
          <ToggleGroupItem value="surface">Surface</ToggleGroupItem>
          <ToggleGroupItem value="accent">Accent</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <label className="flex items-center justify-between gap-2 text-xs">
        Stripes
        <Switch
          size="sm"
          checked={table.stripes}
          onCheckedChange={(on) => onTable({ op: "stripes", on })}
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-xs">
        Lines between rows
        <Switch
          size="sm"
          checked={table.lines}
          onCheckedChange={(on) => onTable({ op: "lines", on })}
        />
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <NumberField
          label="Table text size"
          prefix="Size"
          value={table.size}
          least={8}
          most={200}
          onCommit={(to) => onTable({ op: "size", to })}
        />
        <ToggleGroup
          variant="default"
          size="xs"
          aria-label={table.cell === null ? "Align every column" : "Align this column"}
          value={[table.align]}
          onValueChange={(value) => {
            const to = value[0];
            if (to === "left" || to === "center" || to === "right") onTable({ op: "align", to });
          }}
        >
          <ToggleGroupItem value="left" aria-label="Align column left">
            <AlignLeftIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Align column centre">
            <AlignCenterIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Align column right">
            <AlignRightIcon />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </PanelSection>
  );
}
