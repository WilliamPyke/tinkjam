import { type RoomChart, roomSlideChartKit } from "@t3tools/shared/roomSlideChart";
import {
  type RoomTableAlign,
  type RoomTableFill,
  roomSlideTableKit,
} from "@t3tools/shared/roomSlideTable";

export const slideTables = roomSlideTableKit();
export const slideCharts = roomSlideChartKit();

/** A selected table as the Design panel shows it. */
export interface SlideTableState {
  readonly rows: number;
  readonly cols: number;
  readonly header: boolean;
  readonly fill: RoomTableFill;
  readonly stripes: boolean;
  readonly lines: boolean;
  readonly size: number;
  /** The selected cell's column's alignment, or the first column's. */
  readonly align: RoomTableAlign;
  readonly cell: { readonly row: number; readonly col: number } | null;
  /** Empty for none. */
  readonly caption: string;
  readonly captionShown: boolean;
}

/** A change the Design panel asks of the selected table. */
export type SlideTableChange =
  | {
      readonly op:
        | "row-above"
        | "row-below"
        | "column-left"
        | "column-right"
        | "remove-row"
        | "remove-column";
    }
  | { readonly op: "header" | "stripes" | "lines"; readonly on: boolean }
  | { readonly op: "fill"; readonly to: RoomTableFill }
  | { readonly op: "size"; readonly to: number }
  | { readonly op: "caption"; readonly text: string; readonly shown: boolean }
  | { readonly op: "align"; readonly to: RoomTableAlign };

const count = (value: unknown, most: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most
    ? value
    : null;

/** What the editing frame said about a selected table, checked; null when it is none. */
export function slideTableStateOf(value: unknown): SlideTableState | null {
  if (typeof value !== "object" || value === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...value };
  const rows = count(said.rows, slideTables.ROWS_MAX);
  const cols = count(said.cols, slideTables.COLS_MAX);
  const size = typeof said.size === "number" && Number.isFinite(said.size) ? said.size : null;
  if (rows === null || cols === null || size === null) return null;
  const cell = typeof said.cell === "object" && said.cell !== null ? { ...said.cell } : null;
  const row = cell === null ? null : count((cell as Record<string, unknown>).row, rows);
  const col = cell === null ? null : count((cell as Record<string, unknown>).col, cols);
  return {
    rows,
    cols,
    header: said.header === true,
    fill: said.fill === "surface" || said.fill === "accent" ? said.fill : "none",
    stripes: said.stripes === true,
    lines: said.lines === true,
    size: Math.min(200, Math.max(1, Math.round(size))),
    align: said.align === "center" || said.align === "right" ? said.align : "left",
    cell: row === null || col === null ? null : { row, col },
    caption: typeof said.caption === "string" ? said.caption.slice(0, 300) : "",
    captionShown: said.captionShown !== false,
  };
}

/** What the editing frame said about a selected chart, checked; null when it is none. */
export const slideChartOf = (value: unknown): RoomChart | null => slideCharts.parse(value);

/** A new table of `rows` by `cols` for the frame to place. */
export const slideTableInsertHtml = (rows: number, cols: number) => {
  const blank = slideTables.blank(rows, cols);
  return slideTables.html({
    ...blank,
    fill: "surface",
    stripes: true,
    cells: blank.cells.map((row, rowIndex) =>
      row.map((cell, colIndex) => (rowIndex === 0 ? `Column ${colIndex + 1}` : cell)),
    ),
  });
};

/** A new chart of a kind, with example data to replace, for the frame to place. */
export const slideChartInsertHtml = (type: RoomChart["type"]) =>
  slideCharts.html(slideCharts.blank(type));
