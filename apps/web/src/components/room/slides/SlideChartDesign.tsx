import type { RoomChart } from "@t3tools/shared/roomSlideChart";
import { PlusIcon, XIcon } from "lucide-react";
import { type ClipboardEvent, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { slideCharts, slideTables } from "./slideBlocks.logic";
import { SLIDE_CHART_KINDS } from "./SlideBlockTools";
import { LabelledField, PanelSection, Tip } from "./SlideFields";

type Grid = ReadonlyArray<ReadonlyArray<string>>;

/** The chart's data as a grid: series names across the top, a label and its values per row. */
const chartGrid = (chart: RoomChart): Grid => [
  ["", ...chart.series.map((one) => one.name)],
  ...chart.labels.map((label, row) => [
    label,
    ...chart.series.map((one) => {
      const value = one.values[row];
      return value === null || value === undefined ? "" : String(value);
    }),
  ]),
];

/** The chart with the grid's data, within its limits. */
const chartFromGrid = (chart: RoomChart, grid: Grid): RoomChart => {
  const head = grid[0] ?? [""];
  const rows = grid.slice(1, slideCharts.LABELS_MAX + 1);
  const series = Math.min(
    slideCharts.SERIES_MAX,
    Math.max(1, ...grid.map((row) => row.length - 1)),
  );
  return (
    slideCharts.parse({
      ...chart,
      labels: rows.map((row) => row[0] ?? ""),
      series: Array.from({ length: series }, (_, at) => ({
        name: head[at + 1] ?? "",
        values: rows.map((row) => slideCharts.number(row[at + 1] ?? "")),
      })),
    }) ?? chart
  );
};

const set = (grid: Grid, row: number, col: number, value: string): Grid => {
  const height = Math.max(grid.length, row + 1);
  return Array.from({ length: height }, (_, r) => {
    const was = grid[r] ?? [];
    const width = Math.max(was.length, r === row ? col + 1 : 0);
    return Array.from({ length: width }, (_, c) =>
      r === row && c === col ? value : (was[c] ?? ""),
    );
  });
};

/** The Design tab's part for a selected chart: its kind, title, data and what it shows. */
export function SlideChartDesign({
  chart,
  onChart,
}: {
  readonly chart: RoomChart;
  readonly onChart: (chart: RoomChart) => void;
}) {
  const [title, setTitle] = useState<string | null>(null);
  const [draft, setDraft] = useState<Grid | null>(null);
  const grid = draft ?? chartGrid(chart);
  const pie = chart.type === "pie" || chart.type === "donut";
  const send = (next: RoomChart) => {
    if (JSON.stringify(next) !== JSON.stringify(chart)) onChart(next);
  };
  const commit = () => {
    if (draft !== null) send(chartFromGrid(chart, draft));
    setDraft(null);
  };
  const commitTitle = () => {
    if (title !== null) send({ ...chart, title: title.trim() });
    setTitle(null);
  };
  const pasted = (row: number, col: number) => (event: ClipboardEvent<HTMLInputElement>) => {
    const rows = slideTables.grid(event.clipboardData.getData("text/plain"));
    if (rows === null) return;
    event.preventDefault();
    let next = grid;
    rows.forEach((cells, r) =>
      cells.forEach((value, c) => {
        next = set(next, row + r, col + c, value.trim());
      }),
    );
    setDraft(null);
    send(chartFromGrid(chart, next));
  };
  const cols = Math.max(2, ...grid.map((row) => row.length));
  const canAddRow = grid.length - 1 < slideCharts.LABELS_MAX;
  const canAddSeries = cols - 1 < slideCharts.SERIES_MAX && !pie;
  const without = (row: number | null, col: number | null) =>
    send(
      chartFromGrid(
        chart,
        grid.filter((_, r) => r !== row).map((cells) => cells.filter((_, c) => c !== col)),
      ),
    );
  return (
    <PanelSection title="Chart">
      <ToggleGroup
        variant="default"
        size="xs"
        aria-label="Chart type"
        value={[chart.type]}
        onValueChange={(value) => {
          const type = SLIDE_CHART_KINDS.find((kind) => kind.type === value[0])?.type;
          if (type !== undefined) send({ ...chart, type });
        }}
      >
        {SLIDE_CHART_KINDS.map((kind) => (
          <Tip key={kind.type} label={kind.label}>
            <ToggleGroupItem value={kind.type} aria-label={kind.label}>
              <kind.icon />
            </ToggleGroupItem>
          </Tip>
        ))}
      </ToggleGroup>
      <LabelledField label="Title">
        <Input
          nativeInput
          size="compact"
          aria-label="Chart title"
          placeholder="No title"
          value={title ?? chart.title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitTitle();
            if (event.key === "Escape") setTitle(null);
          }}
        />
      </LabelledField>
      <label className="flex items-center justify-between gap-2 text-xs">
        Legend
        <Switch
          size="sm"
          checked={chart.legend}
          onCheckedChange={(legend) => send({ ...chart, legend })}
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-xs">
        Show values
        <Switch
          size="sm"
          checked={chart.values}
          onCheckedChange={(values) => send({ ...chart, values })}
        />
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium">Data</span>
        <p className="text-xs text-muted-foreground">
          {pie
            ? "Labels down, values in the first column. Paste cells from a spreadsheet."
            : "Labels down, one column per series. Paste cells from a spreadsheet."}
        </p>
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0.5 text-xs">
            <tbody>
              {grid.map((cells, row) => (
                // oxlint-disable-next-line react/no-array-index-key -- rows are places in the grid
                <tr key={row}>
                  {Array.from({ length: cols }, (_, col) =>
                    row === 0 && col === 0 ? (
                      <td key={col} className="min-w-20 px-1 text-muted-foreground">
                        Label
                      </td>
                    ) : (
                      <td key={col} className={col === 0 ? "min-w-20" : "min-w-16"}>
                        <div className="flex items-center gap-0.5">
                          <Input
                            nativeInput
                            size="compact"
                            aria-label={
                              row === 0
                                ? `Series ${col} name`
                                : col === 0
                                  ? `Label ${row}`
                                  : `Row ${row}, series ${col}`
                            }
                            placeholder={row === 0 ? `Series ${col}` : col === 0 ? "" : "–"}
                            inputMode={row > 0 && col > 0 ? "decimal" : undefined}
                            value={cells[col] ?? ""}
                            onChange={(event) => setDraft(set(grid, row, col, event.target.value))}
                            onBlur={commit}
                            onPaste={pasted(row, col)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") commit();
                              if (event.key === "Escape") setDraft(null);
                            }}
                          />
                          {row === 0 && cols > 2 ? (
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label={`Remove series ${col}`}
                              onClick={() => without(null, col)}
                            >
                              <XIcon />
                            </Button>
                          ) : col === 0 && row > 0 && grid.length > 2 ? (
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label={`Remove row ${row}`}
                              onClick={() => without(row, null)}
                            >
                              <XIcon />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-1.5">
          <Button
            size="compact"
            variant="outline"
            disabled={!canAddRow}
            onClick={() => send(chartFromGrid(chart, [...grid, [`Item ${grid.length}`]]))}
          >
            <PlusIcon />
            Row
          </Button>
          {pie ? null : (
            <Button
              size="compact"
              variant="outline"
              disabled={!canAddSeries}
              onClick={() => send(chartFromGrid(chart, set(grid, 0, cols, `Series ${cols}`)))}
            >
              <PlusIcon />
              Series
            </Button>
          )}
        </div>
      </div>
    </PanelSection>
  );
}
