import type { RoomSlideChartKit } from "@t3tools/shared/roomSlideChart";
import type { RoomSlideTableKit, RoomTable, RoomTableAlign } from "@t3tools/shared/roomSlideTable";

/** What the slide editor's frame lends the table and chart tools. */
export interface SlideBlockHost {
  readonly selected: () => ReadonlyArray<Element>;
  readonly editingBlock: () => HTMLElement | null;
  readonly startEditing: (el: Element, block: HTMLElement) => void;
  readonly stopEditing: () => void;
  readonly commit: () => void;
  readonly report: () => void;
  readonly draw: () => void;
  readonly scale: () => number;
  readonly color: () => string;
  readonly ink: () => string;
  readonly setCursor: (cursor: string) => void;
}

/**
 * Tables and charts inside the slide editor's frame: picking and typing in cells, moving between
 * them, pasting spreadsheet cells, column edges, and charts drawn again for a new size or data.
 * Stringified into the frame with `slideEditPage`, so it uses nothing outside itself and its
 * arguments; that page calls these hooks at the points named.
 */
export function slideBlockFrame(
  host: SlideBlockHost,
  tables: RoomSlideTableKit,
  charts: RoomSlideChartKit,
) {
  let cell: { table: HTMLTableElement; row: number; col: number } | null = null;
  let column: {
    table: HTMLTableElement;
    col: number;
    x: number;
    width: number;
    model: RoomTable;
  } | null = null;

  const soleTable = (): HTMLTableElement | null => {
    const list = host.selected();
    const one = list.length === 1 ? list[0] : undefined;
    return one instanceof HTMLTableElement && tables.is(one) ? one : null;
  };
  const cellAt = (table: HTMLTableElement, row: number, col: number) =>
    table.rows[row]?.cells[col] ?? null;
  const current = () => {
    const table = soleTable();
    if (cell === null || table === null || cell.table !== table) return null;
    const el = cellAt(table, cell.row, cell.col);
    return el === null ? null : { table, row: cell.row, col: cell.col, el };
  };
  const cellOf = (node: EventTarget | Node | null): HTMLTableCellElement | null => {
    const start = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
    const found = start?.closest("td, th") ?? null;
    return found instanceof HTMLTableCellElement ? found : null;
  };
  const place = (el: HTMLTableCellElement) => {
    const table = el.closest("table");
    const row = el.parentElement;
    if (!(table instanceof HTMLTableElement) || !(row instanceof HTMLTableRowElement)) return;
    cell = { table, row: row.rowIndex, col: el.cellIndex };
  };
  const pick = (table: HTMLTableElement, row: number, col: number) => {
    cell = { table, row, col };
    host.report();
    host.draw();
  };
  const apply = (table: HTMLTableElement, change: (model: RoomTable) => RoomTable) => {
    const before = tables.read(table);
    const after = change(before);
    tables.write(table, after);
    host.commit();
    return after;
  };
  /** Starts typing in a cell, its text all selected, or the caret at its end. */
  const edit = (table: HTMLTableElement, row: number, col: number, atEnd: boolean) => {
    const el = cellAt(table, row, col);
    if (el === null) return;
    cell = { table, row, col };
    host.startEditing(table, el);
    if (atEnd) window.getSelection()?.collapseToEnd();
  };
  /** The cell after or before one, a new row after the last when `grow`. */
  const step = (
    table: HTMLTableElement,
    row: number,
    col: number,
    back: boolean,
    grow: boolean,
  ) => {
    const cols = table.rows[0]?.cells.length ?? 1;
    const at = row * cols + col + (back ? -1 : 1);
    if (at < 0) return { row, col };
    if (at >= table.rows.length * cols) {
      if (!grow) return { row, col };
      const model = apply(table, (was) => tables.addRow(was, was.cells.length));
      return model.cells.length > row + 1 ? { row: row + 1, col: 0 } : { row, col };
    }
    return { row: Math.floor(at / cols), col: at % cols };
  };
  const plus = (table: HTMLTableElement) => {
    const rect = table.getBoundingClientRect();
    const size = 22 / host.scale();
    const gap = 14 / host.scale();
    return {
      size,
      // At the left, clear of the size shown under the middle of whatever is selected.
      row: { x: rect.left + size / 2, y: rect.bottom + gap + size / 2 },
      col: { x: rect.right + gap + size / 2, y: rect.top + rect.height / 2 },
    };
  };
  const near = (a: { x: number; y: number }, x: number, y: number, reach: number) =>
    Math.abs(a.x - x) <= reach && Math.abs(a.y - y) <= reach;
  /** The column boundary under a point: the column to its left. */
  const edgeAt = (table: HTMLTableElement, x: number, y: number): number | null => {
    const rect = table.getBoundingClientRect();
    if (y < rect.top || y > rect.bottom) return null;
    const reach = 5 / host.scale();
    const first = table.rows[0];
    if (first === undefined) return null;
    const cells = Array.from(first.cells);
    for (let at = 0; at < cells.length - 1; at++) {
      const right = cells[at]?.getBoundingClientRect().right ?? 0;
      if (Math.abs(right - x) <= reach) return at;
    }
    return null;
  };
  const upright = (el: Element) => {
    const style = getComputedStyle(el);
    return (
      (style.rotate === "none" || style.rotate === "" || style.rotate === "0deg") &&
      (style.transform === "none" || style.transform === "")
    );
  };

  /** Pasted cells written in from the selected one. */
  const pasteAt = (
    table: HTMLTableElement,
    row: number,
    col: number,
    rows: Array<Array<string>>,
  ) => {
    apply(table, (was) => tables.paste(was, row, col, rows));
    pick(table, row, col);
  };

  const cellKey = (name: string, shift: boolean, mod: boolean, alt: boolean): boolean => {
    const table = soleTable();
    if (table === null || host.editingBlock() !== null || mod || alt) return false;
    const now = current();
    if (now === null) {
      if (name !== "Enter") return false;
      pick(table, 0, 0);
      return true;
    }
    const rows = table.rows.length;
    const cols = table.rows[0]?.cells.length ?? 1;
    if (name === "Escape") {
      cell = null;
      host.report();
      host.draw();
    } else if (name === "Tab") {
      const next = step(table, now.row, now.col, shift, !shift);
      pick(table, next.row, next.col);
    } else if (name === "ArrowLeft") pick(table, now.row, Math.max(0, now.col - 1));
    else if (name === "ArrowRight") pick(table, now.row, Math.min(cols - 1, now.col + 1));
    else if (name === "ArrowUp") pick(table, Math.max(0, now.row - 1), now.col);
    else if (name === "ArrowDown") pick(table, Math.min(rows - 1, now.row + 1), now.col);
    else if (name === "Enter" || name === "F2") edit(table, now.row, now.col, true);
    else if (name === "Delete" || name === "Backspace") {
      if (now.el.innerHTML !== "") {
        apply(table, (was) => tables.setCell(was, now.row, now.col, ""));
        pick(table, now.row, now.col);
      }
    } else return false;
    return true;
  };

  return {
    /** `kindOf`: a table or a chart, else null. */
    kind(el: Element): string | null {
      if (tables.is(el)) return "table";
      if (charts.is(el)) return "chart";
      if (el.hasAttribute("data-tj-poll")) return "poll";
      return null;
    },
    /** `report`: what the panel shows for a table or chart. */
    report(): Record<string, unknown> {
      const table = soleTable();
      if (cell !== null && cell.table !== table) cell = null;
      const list = host.selected();
      const chartEl =
        list.length === 1 && list[0] !== undefined && charts.is(list[0]) ? list[0] : null;
      const pollEl =
        list.length === 1 && list[0]?.hasAttribute("data-tj-poll") === true ? list[0] : null;
      if (table === null)
        return {
          table: null,
          chart: chartEl === null ? null : charts.read(chartEl),
          poll: pollEl?.getAttribute("data-tj-poll") ?? null,
        };
      const model = tables.read(table);
      const now = current();
      return {
        table: {
          rows: model.cells.length,
          cols: model.cells[0]?.length ?? 0,
          header: model.header,
          fill: model.fill,
          stripes: model.stripes,
          lines: model.lines,
          size: model.size,
          align: model.aligns[now?.col ?? 0] ?? "left",
          cell: now === null ? null : { row: now.row, col: now.col },
          caption: model.caption ?? "",
          captionShown: model.captionShown !== false,
        },
        chart: null,
      };
    },
    /** `draw`: the selected cell, and the buttons that add a row or a column. */
    draw(layer: (css: string) => HTMLDivElement, px: number) {
      const table = soleTable();
      if (table === null) return;
      const now = current();
      if (now !== null) {
        const rect = now.el.getBoundingClientRect();
        const div = layer("");
        div.style.left = rect.left + "px";
        div.style.top = rect.top + "px";
        div.style.width = rect.width + "px";
        div.style.height = rect.height + "px";
        div.style.border = 2 * px + "px solid " + host.color();
      }
      if (host.editingBlock() !== null || !upright(table)) return;
      const at = plus(table);
      for (const point of [at.row, at.col]) {
        const div = layer(
          "display:grid;place-items:center;border-radius:999px;font-family:system-ui,sans-serif;font-weight:600;line-height:1",
        );
        div.textContent = "+";
        div.style.left = point.x - at.size / 2 + "px";
        div.style.top = point.y - at.size / 2 + "px";
        div.style.width = at.size + "px";
        div.style.height = at.size + "px";
        div.style.fontSize = 16 * px + "px";
        div.style.background = host.color();
        div.style.color = host.ink();
      }
    },
    /** `pointerdown`, main button: true when it was a table's own control. */
    down(event: PointerEvent): boolean {
      const table = soleTable();
      if (table === null) {
        cell = null;
        return false;
      }
      if (upright(table)) {
        const at = plus(table);
        if (near(at.row, event.clientX, event.clientY, at.size / 2 + 2 / host.scale())) {
          const model = apply(table, (was) => tables.addRow(was, was.cells.length));
          pick(table, model.cells.length - 1, current()?.col ?? 0);
          return true;
        }
        if (near(at.col, event.clientX, event.clientY, at.size / 2 + 2 / host.scale())) {
          const model = apply(table, (was) => tables.addColumn(was, was.cells[0]?.length ?? 0));
          pick(table, current()?.row ?? 0, (model.cells[0]?.length ?? 1) - 1);
          return true;
        }
        const edge = edgeAt(table, event.clientX, event.clientY);
        if (edge !== null) {
          const model = tables.read(table);
          const width = table.getBoundingClientRect().width || 1;
          const first = table.rows[0];
          const measured = Array.from(
            first?.cells ?? [],
            (one) => (one.getBoundingClientRect().width / width) * 100,
          );
          column = {
            table,
            col: edge,
            x: event.clientX,
            width,
            model: { ...model, widths: model.widths ?? measured },
          };
          document.documentElement.setPointerCapture(event.pointerId);
          return true;
        }
      }
      const hit = cellOf(event.target);
      if (hit !== null && table.contains(hit) && hit.closest("table") === table) place(hit);
      else cell = null;
      return false;
    },
    /** A right click: picks the cell under it in the selected table. */
    aim(event: PointerEvent) {
      const table = soleTable();
      const hit = cellOf(event.target);
      if (table === null || hit === null || hit.closest("table") !== table) return;
      place(hit);
      host.report();
      host.draw();
    },
    /** `pointermove`: true when a column edge is dragged or pointed at. */
    move(event: PointerEvent): boolean {
      if (column !== null) {
        const by = ((event.clientX - column.x) / column.width) * 100;
        tables.write(column.table, tables.resizeColumn(column.model, column.col, by));
        host.draw();
        return true;
      }
      if (event.buttons !== 0 || host.editingBlock() !== null) return false;
      const table = soleTable();
      if (table === null || !upright(table)) return false;
      const at = plus(table);
      const reach = at.size / 2 + 2 / host.scale();
      if (
        near(at.row, event.clientX, event.clientY, reach) ||
        near(at.col, event.clientX, event.clientY, reach)
      ) {
        host.setCursor("pointer");
        return true;
      }
      if (edgeAt(table, event.clientX, event.clientY) !== null) {
        host.setCursor("col-resize");
        return true;
      }
      return false;
    },
    /** `pointerup`: true when it ended a column drag. */
    up(): boolean {
      if (column === null) return false;
      column = null;
      host.setCursor("default");
      host.commit();
      return true;
    },
    /** The frame's `keydown`, before anything else: true when it was a table's. */
    keydown(event: KeyboardEvent): boolean {
      const block = host.editingBlock();
      const mod = event.ctrlKey || event.metaKey;
      if (block !== null) {
        const el = cellOf(block);
        const table = el?.closest("table");
        if (el === null || !(table instanceof HTMLTableElement) || !tables.is(table)) return false;
        const row = el.parentElement instanceof HTMLTableRowElement ? el.parentElement.rowIndex : 0;
        const col = el.cellIndex;
        if (event.key === "Tab" && !mod && !event.altKey) {
          event.preventDefault();
          host.stopEditing();
          const next = step(table, row, col, event.shiftKey, !event.shiftKey);
          edit(table, next.row, next.col, false);
          return true;
        }
        if (event.key === "Enter" && !event.shiftKey && !mod && !event.altKey) {
          event.preventDefault();
          host.stopEditing();
          pick(table, Math.min(table.rows.length - 1, row + 1), col);
          return true;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          host.stopEditing();
          pick(table, row, col);
          return true;
        }
        return false;
      }
      const now = current();
      if (now !== null && mod && !event.altKey && event.key.toLowerCase() === "v") return true;
      if (now !== null && event.key.length === 1 && !mod && !event.altKey) {
        event.preventDefault();
        edit(now.table, now.row, now.col, false);
        document.execCommand("insertText", false, event.key);
        return true;
      }
      if (cellKey(event.key, event.shiftKey, mod, event.altKey)) {
        event.preventDefault();
        return true;
      }
      return false;
    },
    /** `key`, for keys pressed in the editor around the frame. */
    key: cellKey,
    /** The frame's `paste`, before anything else: true when it filled cells. */
    paste(event: ClipboardEvent): boolean {
      const text = event.clipboardData?.getData("text/plain") ?? "";
      const block = host.editingBlock();
      if (block !== null) {
        const el = cellOf(block);
        const table = el?.closest("table");
        const rows = tables.grid(text);
        if (
          el === null ||
          rows === null ||
          !(table instanceof HTMLTableElement) ||
          !tables.is(table)
        ) {
          return false;
        }
        event.preventDefault();
        const row = el.parentElement instanceof HTMLTableRowElement ? el.parentElement.rowIndex : 0;
        const col = el.cellIndex;
        host.stopEditing();
        pasteAt(table, row, col, rows);
        return true;
      }
      const now = current();
      if (now === null || text === "") return false;
      // Slide elements and slides copied in Tinkjam go on the slide or the deck, not into the cell.
      const html = event.clipboardData?.getData("text/html") ?? "";
      if (
        html.includes("position:absolute") ||
        html.includes("data-tinkjam-clip") ||
        Array.from(event.clipboardData?.types ?? []).includes("application/x-tinkjam-slides")
      ) {
        return false;
      }
      event.preventDefault();
      pasteAt(now.table, now.row, now.col, tables.grid(text) ?? [[text]]);
      return true;
    },
    /** After the section was swapped for another version: keeps the cell where it still is. */
    replaced() {
      const table = soleTable();
      if (cell === null || table === null || cellAt(table, cell.row, cell.col) === null) {
        cell = null;
        return;
      }
      cell = { ...cell, table };
    },
    /** After a resize: a chart drawn again for its new size. */
    resized(el: Element) {
      if (charts.is(el) && el instanceof HTMLElement) charts.write(el, charts.read(el));
    },
    /** A change from the panel: `{ table }` or `{ chart }`. */
    message(said: Readonly<Record<string, unknown>>) {
      const list = host.selected();
      const one = list.length === 1 ? list[0] : undefined;
      if (one === undefined) return;
      if (charts.is(one) && one instanceof HTMLElement && typeof said.chart === "object") {
        const spec = charts.parse(said.chart);
        if (spec === null) return;
        charts.write(one, spec);
        host.commit();
        return;
      }
      const poll = said.poll;
      if (one.hasAttribute("data-tj-poll") && typeof poll === "object" && poll !== null) {
        const { attr, html } = poll as Readonly<Record<string, unknown>>;
        if (typeof attr !== "string" || typeof html !== "string") return;
        one.setAttribute("data-tj-poll", attr);
        one.innerHTML = html;
        host.commit();
        return;
      }
      const table = soleTable();
      const change = said.table;
      if (table === null || typeof change !== "object" || change === null) return;
      const op: Readonly<Record<string, unknown>> = { ...change };
      host.stopEditing();
      const now = current();
      const model = tables.read(table);
      const rows = model.cells.length;
      const cols = model.cells[0]?.length ?? 1;
      const row = now?.row ?? rows - 1;
      const col = now?.col ?? cols - 1;
      let next: RoomTable = model;
      let to: { row: number; col: number } | null = now === null ? null : { row, col };
      if (op.op === "row-above") {
        next = tables.addRow(model, now === null ? 0 : row);
        to = { row: now === null ? 0 : row, col: now?.col ?? 0 };
      } else if (op.op === "row-below") {
        next = tables.addRow(model, row + 1);
        to = { row: row + 1, col: now?.col ?? 0 };
      } else if (op.op === "column-left") {
        next = tables.addColumn(model, now === null ? 0 : col);
        to = { row: now?.row ?? 0, col: now === null ? 0 : col };
      } else if (op.op === "column-right") {
        next = tables.addColumn(model, col + 1);
        to = { row: now?.row ?? 0, col: col + 1 };
      } else if (op.op === "remove-row") {
        next = tables.removeRow(model, row);
        to = now === null ? null : { row: Math.min(row, next.cells.length - 1), col };
      } else if (op.op === "remove-column") {
        next = tables.removeColumn(model, col);
        to = now === null ? null : { row, col: Math.min(col, (next.cells[0]?.length ?? 1) - 1) };
      } else if (op.op === "header" && typeof op.on === "boolean")
        next = { ...model, header: op.on };
      else if (op.op === "stripes" && typeof op.on === "boolean")
        next = { ...model, stripes: op.on };
      else if (op.op === "lines" && typeof op.on === "boolean") next = { ...model, lines: op.on };
      else if (
        op.op === "fill" &&
        (op.to === "none" || op.to === "surface" || op.to === "accent")
      ) {
        next = { ...model, fill: op.to };
      } else if (
        op.op === "caption" &&
        typeof op.text === "string" &&
        op.text.length <= 1000 &&
        typeof op.shown === "boolean"
      ) {
        next = { ...model, caption: op.text, captionShown: op.shown };
      } else if (op.op === "size" && typeof op.to === "number" && Number.isFinite(op.to)) {
        next = { ...model, size: op.to };
      } else if (
        op.op === "align" &&
        (op.to === "left" || op.to === "center" || op.to === "right")
      ) {
        const align: RoomTableAlign = op.to;
        next = tables.align(model, now === null ? null : col, align);
      } else return;
      tables.write(table, next);
      if (to !== null && cellAt(table, to.row, to.col) !== null) cell = { table, ...to };
      else cell = null;
      host.commit();
    },
  };
}
