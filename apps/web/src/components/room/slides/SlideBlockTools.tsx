import type { RoomChartType } from "@t3tools/shared/roomSlideChart";
import {
  ChartBarIcon,
  ChartColumnIcon,
  ChartLineIcon,
  ChartPieIcon,
  DonutIcon,
  TableIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { slideChartInsertHtml, slideTableInsertHtml, slideTables } from "./slideBlocks.logic";
import { FieldRow, NumberField } from "./SlideFields";

export const SLIDE_CHART_KINDS: ReadonlyArray<{
  readonly type: RoomChartType;
  readonly label: string;
  readonly icon: typeof ChartColumnIcon;
}> = [
  { type: "bar", label: "Bar chart", icon: ChartColumnIcon },
  { type: "hbar", label: "Horizontal bar chart", icon: ChartBarIcon },
  { type: "line", label: "Line chart", icon: ChartLineIcon },
  { type: "pie", label: "Pie chart", icon: ChartPieIcon },
  { type: "donut", label: "Donut chart", icon: DonutIcon },
];

/** Table: pick how many rows and columns, then add it. */
export function SlideTableTool({ onInsert }: { readonly onInsert: (html: string) => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button size="compact" variant="ghost" aria-label="Table" data-slide-insert="table" />
        }
      >
        <TableIcon />
        <span className="max-lg:hidden">Table</span>
      </PopoverTrigger>
      <PopoverPopup padding="compact" width="sm">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            onInsert(slideTableInsertHtml(rows, cols));
          }}
        >
          <FieldRow>
            <NumberField
              label="Rows"
              prefix="Rows"
              value={rows}
              least={1}
              most={slideTables.ROWS_MAX}
              onCommit={setRows}
            />
            <NumberField
              label="Columns"
              prefix="Cols"
              value={cols}
              least={1}
              most={slideTables.COLS_MAX}
              onCommit={setCols}
            />
          </FieldRow>
          <Button size="compact" type="submit">
            Add table
          </Button>
        </form>
      </PopoverPopup>
    </Popover>
  );
}

/** Chart: bar, horizontal bar, line, pie or donut, with example data to replace. */
export function SlideChartTool({ onInsert }: { readonly onInsert: (html: string) => void }) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button size="compact" variant="ghost" aria-label="Chart" data-slide-insert="chart" />
        }
      >
        <ChartColumnIcon />
        <span className="max-lg:hidden">Chart</span>
      </MenuTrigger>
      <MenuPopup align="start">
        {SLIDE_CHART_KINDS.map((kind) => (
          <MenuItem key={kind.type} onClick={() => onInsert(slideChartInsertHtml(kind.type))}>
            <kind.icon />
            {kind.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
