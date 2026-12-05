import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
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
    <>
      <TableSettings table={table} onTable={onTable} />
      <TableCaption table={table} onTable={onTable} />
    </>
  );
}

function TableSettings({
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

/** A caption above the table, which also names it for screen readers, or read out only. */
function TableCaption({
  table,
  onTable,
}: {
  readonly table: SlideTableState;
  readonly onTable: (change: SlideTableChange) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== table.caption) {
      onTable({ op: "caption", text: draft.trim(), shown: table.captionShown });
    }
    setDraft(null);
  };
  return (
    <PanelSection title="Caption">
      <Input
        nativeInput
        size="compact"
        aria-label="Table caption"
        placeholder="What this table shows"
        maxLength={300}
        value={draft ?? table.caption}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
      <label className="flex items-center justify-between gap-2 text-xs">
        Show on the slide
        <Switch
          size="sm"
          checked={table.captionShown}
          disabled={table.caption === ""}
          onCheckedChange={(shown) => onTable({ op: "caption", text: table.caption, shown })}
        />
      </label>
      <p className="text-xs text-muted-foreground">Screen readers read it out, shown or not.</p>
    </PanelSection>
  );
}
