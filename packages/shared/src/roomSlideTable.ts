// The parts of a page's elements read and written here, named because hosts with no DOM load this file too.
interface TableClasses {
  contains(name: string): boolean;
  add(name: string): void;
  remove(name: string): void;
}
interface TableCellEl {
  readonly innerHTML: string;
  readonly tagName: string;
  readonly classList: TableClasses;
}
interface TableRowEl {
  readonly cells: ArrayLike<TableCellEl>;
  readonly parentElement: unknown;
  closest(selector: string): unknown;
}
interface TableEl {
  readonly tagName: string;
  readonly classList: TableClasses;
  readonly rows?: ArrayLike<TableRowEl>;
  readonly tHead?: unknown;
  readonly style?: { fontSize: string };
  innerHTML: string;
  querySelectorAll(selector: string): ArrayLike<{
    readonly tagName: string;
    readonly style?: { readonly width: string };
    readonly textContent?: string | null;
    readonly classList?: TableClasses;
  }>;
}

export type RoomTableAlign = "left" | "center" | "right";
export type RoomTableFill = "none" | "surface" | "accent";

/** A slide table as its markup says it. Cells hold their own HTML; every row is as long. */
export interface RoomTable {
  readonly cells: ReadonlyArray<ReadonlyArray<string>>;
  readonly header: boolean;
  readonly fill: RoomTableFill;
  readonly stripes: boolean;
  readonly lines: boolean;
  /** Text size in slide pixels. */
  readonly size: number;
  /** Each column's share of the width in percent, or null for equal columns. */
  readonly widths: ReadonlyArray<number> | null;
  readonly aligns: ReadonlyArray<RoomTableAlign>;
  /** What the table shows; it names the table for screen readers too. Empty for none. */
  readonly caption?: string;
  /** Whether the caption is shown on the slide, or only read out. */
  readonly captionShown?: boolean;
}

/**
 * Everything about slide tables: the markup, its one style block, and the changes the editor
 * makes. Stringified into the slide editor's frame, so it uses nothing outside itself; `read` and
 * `write` need a DOM, the rest are plain functions of their arguments.
 */
export function roomSlideTableKit() {
  const ROWS_MAX = 100;
  const COLS_MAX = 20;
  const SIZE = 28;
  const T = ".tj-tb";
  const css =
    `${T}{border-collapse:collapse;table-layout:fixed;color:var(--tj-ink);font-family:var(--tj-body);line-height:1.3;font-variant-numeric:tabular-nums}` +
    `${T} th,${T} td{height:1.3em;padding:.5em .75em;text-align:left;vertical-align:top;overflow-wrap:anywhere;font-weight:400}` +
    `${T} thead th{font-weight:600;border-bottom:3px solid var(--tj-ink)}` +
    `.tj-ln td{border-bottom:2px solid color-mix(in srgb,var(--tj-ink) 22%,var(--tj-bg))}` +
    `.tj-st tbody tr:nth-child(even){background:color-mix(in srgb,var(--tj-ink) 10%,var(--tj-surface))}` +
    `.tj-hs thead tr{background:var(--tj-surface)}.tj-hs thead th,.tj-ha thead th{border-color:transparent}` +
    `.tj-ha thead tr{background:var(--tj-accent);color:var(--tj-accent-ink)}` +
    `${T} .tj-ac{text-align:center}${T} .tj-ar{text-align:right}`;
  const CAPTION_MAX = 300;
  // Inline, so a table with no caption carries none of this.
  const CAPTION_SHOWN = "text-align:left;padding:0 0 .5em;color:var(--tj-muted);font-size:.85em";
  const CAPTION_READ_ONLY =
    "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
  const OWN = ["tj-tb", "tj-ha", "tj-hs", "tj-st", "tj-ln"];

  const clampSize = (size: number) =>
    Number.isFinite(size) ? Math.min(200, Math.max(8, Math.round(size))) : SIZE;
  const countOf = (table: RoomTable) => table.cells[0]?.length ?? 0;
  const even = (count: number) => Array.from({ length: count }, () => "");

  /** Every row as long as the longest, within the limits. */
  const squared = (cells: ReadonlyArray<ReadonlyArray<string>>): Array<Array<string>> => {
    const rows = cells.slice(0, ROWS_MAX);
    const cols = Math.min(COLS_MAX, Math.max(1, ...rows.map((row) => row.length)));
    const out = rows.map((row) => Array.from({ length: cols }, (_, at) => row[at] ?? ""));
    return out.length === 0 ? [even(cols)] : out;
  };
  const fitWidths = (widths: ReadonlyArray<number> | null, count: number) => {
    if (widths === null || widths.length !== count) return null;
    const total = widths.reduce((sum, width) => sum + Math.max(1, width), 0);
    return widths.map((width) => Math.round((Math.max(1, width) / total) * 1000) / 10);
  };
  const fitAligns = (aligns: ReadonlyArray<RoomTableAlign>, count: number) =>
    Array.from({ length: count }, (_, at): RoomTableAlign => aligns[at] ?? "left");
  /** The table made whole: rows squared, widths and aligns one per column. */
  const tidy = (table: RoomTable): RoomTable => {
    const cells = squared(table.cells);
    const count = cells[0]?.length ?? 1;
    return {
      ...table,
      cells,
      size: clampSize(table.size),
      widths: fitWidths(table.widths, count),
      aligns: fitAligns(table.aligns, count),
    };
  };

  const blank = (rows: number, cols: number): RoomTable =>
    tidy({
      cells: Array.from({ length: Math.max(1, Math.round(rows)) }, () =>
        even(Math.max(1, Math.round(cols))),
      ),
      header: true,
      fill: "none",
      stripes: false,
      lines: true,
      size: SIZE,
      widths: null,
      aligns: [],
    });

  const classes = (table: RoomTable) =>
    [
      "tj-tb",
      table.fill === "accent" ? "tj-ha" : table.fill === "surface" ? "tj-hs" : "",
      table.stripes ? "tj-st" : "",
      table.lines ? "tj-ln" : "",
    ]
      .filter((name) => name !== "")
      .join(" ");

  /** What goes inside the `<table>`: its style block, column widths, and rows. */
  const inner = (table: RoomTable) => {
    const fixed = tidy(table);
    const alignClass = (at: number) => {
      const align = fixed.aligns[at];
      return align === "center" ? ' class="tj-ac"' : align === "right" ? ' class="tj-ar"' : "";
    };
    const row = (cells: ReadonlyArray<string>, tag: string) =>
      `<tr>${cells.map((cell, at) => `<${tag}${alignClass(at)}>${cell}</${tag}>`).join("")}</tr>`;
    const [first = [], ...rest] = fixed.cells;
    const cols =
      fixed.widths === null
        ? ""
        : `<colgroup>${fixed.widths.map((width) => `<col style="width:${width}%">`).join("")}</colgroup>`;
    const head = fixed.header ? `<thead>${row(first, "th")}</thead>` : "";
    const body = (fixed.header ? rest : fixed.cells).map((cells) => row(cells, "td")).join("");
    const words = (fixed.caption ?? "")
      .replace(/[\p{Cc}]+/gu, " ")
      .trim()
      .slice(0, CAPTION_MAX);
    const caption =
      words === ""
        ? ""
        : fixed.captionShown === false
          ? `<caption class="tj-sr" style="${CAPTION_READ_ONLY}">${escape(words)}</caption>`
          : `<caption style="${CAPTION_SHOWN}">${escape(words)}</caption>`;
    return `${caption}<style>${css}</style>${cols}${head}<tbody>${body}</tbody>`;
  };

  /** A new table for a slide, about as wide as its columns need; the editor places it. */
  const html = (table: RoomTable) => {
    const fixed = tidy(table);
    const width = Math.min(1664, Math.max(560, countOf(fixed) * 300));
    return `<table data-tj-name="Table" class="${classes(fixed)}" style="position:absolute;left:0px;top:0px;width:${width}px;margin:0;font-size:${fixed.size}px">${inner(fixed)}</table>`;
  };

  const escape = (text: string) =>
    text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r\n?/g, "\n")
      .replace(/\n/g, "<br>");

  const plain = (cell: string) =>
    cell
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&");

  /**
   * Cells copied from a spreadsheet: tab-separated, a row per line, a cell in double quotes when
   * it holds a tab, a line break or a quote (written twice). Null when it is not a grid.
   */
  const grid = (text: string): Array<Array<string>> | null => {
    const source = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (!source.includes("\t") && !source.includes("\n")) return null;
    const rows: Array<Array<string>> = [[]];
    let cell = "";
    let at = 0;
    let quoted = false;
    let start = true;
    while (at < source.length) {
      const char = source[at] ?? "";
      if (quoted) {
        if (char === '"' && source[at + 1] === '"') {
          cell += '"';
          at += 2;
          continue;
        }
        if (char === '"') quoted = false;
        else cell += char;
        at += 1;
        continue;
      }
      if (start && char === '"' && source.indexOf('"', at + 1) > at) {
        quoted = true;
        start = false;
        at += 1;
        continue;
      }
      start = false;
      if (char === "\t" || char === "\n") {
        rows[rows.length - 1]?.push(cell);
        cell = "";
        start = true;
        if (char === "\n") rows.push([]);
      } else cell += char;
      at += 1;
    }
    rows[rows.length - 1]?.push(cell);
    return rows;
  };

  /** The table as tab-separated text, the way spreadsheets take it. */
  const tsv = (table: RoomTable) =>
    table.cells
      .map((row) =>
        row
          .map((cell) => {
            const text = plain(cell);
            return /[\t\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
          })
          .join("\t"),
      )
      .join("\n");

  /** Pasted cells written in from `row`, `col` on, the table growing to hold them. */
  const paste = (
    table: RoomTable,
    row: number,
    col: number,
    rows: ReadonlyArray<ReadonlyArray<string>>,
  ): RoomTable => {
    const width = Math.max(countOf(table), col + Math.max(0, ...rows.map((one) => one.length)));
    const height = Math.max(table.cells.length, row + rows.length);
    const cells = Array.from({ length: Math.min(ROWS_MAX, height) }, (_, r) =>
      Array.from({ length: Math.min(COLS_MAX, width) }, (_, c) => {
        const given = rows[r - row]?.[c - col];
        return given === undefined ? (table.cells[r]?.[c] ?? "") : escape(given);
      }),
    );
    const grown = cells[0]?.length ?? 0;
    return tidy({
      ...table,
      cells,
      widths:
        table.widths === null || grown === table.widths.length
          ? table.widths
          : [
              ...table.widths,
              ...even(grown - table.widths.length).map(() => 100 / Math.max(1, grown)),
            ],
    });
  };

  const setCell = (table: RoomTable, row: number, col: number, cell: string): RoomTable => ({
    ...table,
    cells: table.cells.map((one, r) =>
      r === row ? one.map((was, c) => (c === col ? cell : was)) : one,
    ),
  });

  /** A blank row put in at `at`; unchanged at the limit. */
  const addRow = (table: RoomTable, at: number): RoomTable => {
    if (table.cells.length >= ROWS_MAX) return table;
    const where = Math.max(0, Math.min(table.cells.length, at));
    return {
      ...table,
      cells: [...table.cells.slice(0, where), even(countOf(table)), ...table.cells.slice(where)],
    };
  };
  /** Row `at` taken out; the last row stays. */
  const removeRow = (table: RoomTable, at: number): RoomTable =>
    table.cells.length <= 1 || at < 0 || at >= table.cells.length
      ? table
      : { ...table, cells: table.cells.filter((_, r) => r !== at) };
  /** A blank column put in at `at`, as wide as the others on average; unchanged at the limit. */
  const addColumn = (table: RoomTable, at: number): RoomTable => {
    const count = countOf(table);
    if (count >= COLS_MAX) return table;
    const where = Math.max(0, Math.min(count, at));
    const insert = <Value>(list: ReadonlyArray<Value>, value: Value) => [
      ...list.slice(0, where),
      value,
      ...list.slice(where),
    ];
    return tidy({
      ...table,
      cells: table.cells.map((row) => insert(row, "")),
      widths: table.widths === null ? null : insert(table.widths, 100 / count),
      aligns: insert(
        fitAligns(table.aligns, count),
        table.aligns[Math.max(0, where - 1)] ?? "left",
      ),
    });
  };
  /** Column `at` taken out, the others sharing its width; the last column stays. */
  const removeColumn = (table: RoomTable, at: number): RoomTable => {
    const count = countOf(table);
    if (count <= 1 || at < 0 || at >= count) return table;
    const without = <Value>(list: ReadonlyArray<Value>) => list.filter((_, c) => c !== at);
    return tidy({
      ...table,
      cells: table.cells.map(without),
      widths: table.widths === null ? null : without(table.widths),
      aligns: without(fitAligns(table.aligns, count)),
    });
  };
  /** Column `col` aligned, or every column when `col` is null. */
  const align = (table: RoomTable, col: number | null, to: RoomTableAlign): RoomTable => ({
    ...table,
    aligns: fitAligns(table.aligns, countOf(table)).map((was, c) =>
      col === null || c === col ? to : was,
    ),
  });
  /** The boundary after column `col` moved by `by` percent of the table, each side kept usable. */
  const resizeColumn = (table: RoomTable, col: number, by: number): RoomTable => {
    const count = countOf(table);
    if (col < 0 || col >= count - 1 || !Number.isFinite(by)) return table;
    const widths = fitWidths(table.widths, count) ?? even(count).map(() => 100 / count);
    const pair = (widths[col] ?? 0) + (widths[col + 1] ?? 0);
    const least = Math.min(4, pair / 2);
    const left = Math.min(pair - least, Math.max(least, (widths[col] ?? 0) + by));
    return tidy({
      ...table,
      widths: widths.map((width, c) => (c === col ? left : c === col + 1 ? pair - left : width)),
    });
  };

  /** A table element as a model; a DOM is needed. */
  const read = (el: TableEl): RoomTable => {
    const rows = Array.from(el.rows ?? []).filter((row) => row.closest("table") === el);
    const cells = rows.map((row) => Array.from(row.cells, (cell) => cell.innerHTML));
    const first = rows[0];
    const header =
      first !== undefined &&
      (first.parentElement === el.tHead ||
        (first.cells.length > 0 && Array.from(first.cells).every((cell) => cell.tagName === "TH")));
    const cols = Array.from(el.querySelectorAll(":scope > colgroup > col"));
    const widths = cols.map((col) =>
      col.style !== undefined && col.style.width.endsWith("%") ? parseFloat(col.style.width) : NaN,
    );
    const aligns = Array.from(first?.cells ?? [], (cell): RoomTableAlign =>
      cell.classList.contains("tj-ac")
        ? "center"
        : cell.classList.contains("tj-ar")
          ? "right"
          : "left",
    );
    const caption = Array.from(el.querySelectorAll(":scope > caption"))[0];
    const own = el.style === undefined ? NaN : parseFloat(el.style.fontSize);
    const computed = (
      globalThis as { getComputedStyle?: (el: unknown) => { readonly fontSize: string } }
    ).getComputedStyle;
    return tidy({
      cells: cells.length === 0 ? [[""]] : cells,
      header,
      fill: el.classList.contains("tj-ha")
        ? "accent"
        : el.classList.contains("tj-hs")
          ? "surface"
          : "none",
      stripes: el.classList.contains("tj-st"),
      lines: el.classList.contains("tj-ln"),
      size: Number.isFinite(own) ? own : parseFloat(computed?.(el).fontSize ?? "") || SIZE,
      widths: widths.length > 0 && widths.every(Number.isFinite) ? widths : null,
      aligns,
      ...(caption === undefined || (caption.textContent ?? "").trim() === ""
        ? {}
        : {
            caption: (caption.textContent ?? "").trim().slice(0, CAPTION_MAX),
            captionShown: caption.classList?.contains("tj-sr") !== true,
          }),
    });
  };
  /** Puts a model into a table element, keeping the element's other classes and styles. */
  const write = (el: TableEl & { readonly style: { fontSize: string } }, table: RoomTable) => {
    const fixed = tidy(table);
    for (const name of OWN) el.classList.remove(name);
    for (const name of classes(fixed).split(" ")) el.classList.add(name);
    el.style.fontSize = fixed.size + "px";
    el.innerHTML = inner(fixed);
  };
  /** Whether an element is one of our tables. */
  const is = (el: Pick<TableEl, "tagName" | "classList">) =>
    el.tagName === "TABLE" && el.classList.contains("tj-tb");

  return {
    ROWS_MAX,
    COLS_MAX,
    css,
    blank,
    tidy,
    html,
    inner,
    escape,
    plain,
    grid,
    tsv,
    paste,
    setCell,
    addRow,
    removeRow,
    addColumn,
    removeColumn,
    align,
    resizeColumn,
    read,
    write,
    is,
  };
}

export type RoomSlideTableKit = ReturnType<typeof roomSlideTableKit>;
