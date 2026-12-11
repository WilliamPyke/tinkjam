import { describe, expect, it } from "vite-plus/test";

import { roomSlideTableKit } from "./roomSlideTable.ts";

const kit = roomSlideTableKit();

describe("roomSlideTableKit", () => {
  it("reads spreadsheet cells, quoted cells included", () => {
    expect(kit.grid("a\tb\r\nc\td\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(kit.grid('"two\nlines"\t"say ""hi"""\n\tlast')).toEqual([
      ["two\nlines", 'say "hi"'],
      ["", "last"],
    ]);
    expect(kit.grid('5" pipe\tx')).toEqual([['5" pipe', "x"]]);
    expect(kit.grid("just words")).toBeNull();
    expect(kit.grid("one\ntwo")).toEqual([["one"], ["two"]]);
  });

  it("pastes from a cell, growing the table and escaping the text", () => {
    const table = kit.blank(2, 2);
    const pasted = kit.paste(table, 1, 1, [
      ["<b>", "x"],
      ["y", "z\nw"],
    ]);
    expect(pasted.cells).toEqual([
      ["", "", ""],
      ["", "&lt;b&gt;", "x"],
      ["", "y", "z<br>w"],
    ]);
    expect(pasted.aligns).toHaveLength(3);
    const wide = kit.paste({ ...table, widths: [70, 30] }, 0, 1, [["a", "b", "c"]]);
    expect(wide.widths).toHaveLength(4);
    expect(wide.widths?.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100, 0);
    const huge = kit.paste(table, 0, 0, [Array.from({ length: 50 }, () => "x")]);
    expect(huge.cells[0]).toHaveLength(kit.COLS_MAX);
  });

  it("adds and removes rows and columns, keeping one of each", () => {
    let table = kit.blank(1, 1);
    expect(kit.removeRow(table, 0)).toBe(table);
    expect(kit.removeColumn(table, 0)).toBe(table);
    table = kit.addColumn(kit.addRow(kit.setCell(table, 0, 0, "A"), 0), 1);
    expect(table.cells).toEqual([
      ["", ""],
      ["A", ""],
    ]);
    table = kit.align(table, 0, "right");
    table = kit.addColumn(table, 1);
    expect(table.aligns).toEqual(["right", "right", "left"]);
    expect(kit.removeColumn(table, 0).cells).toEqual([
      ["", ""],
      ["", ""],
    ]);
    expect(kit.removeRow(table, 1).cells).toEqual([["", "", ""]]);
  });

  it("moves a column edge without letting either side vanish", () => {
    const table = kit.blank(1, 4);
    expect(kit.resizeColumn(table, 1, 10).widths).toEqual([25, 35, 15, 25]);
    expect(kit.resizeColumn(table, 1, 90).widths).toEqual([25, 46, 4, 25]);
    expect(kit.resizeColumn(table, 3, 10)).toBe(table);
  });

  it("writes a real table, the header as th, and back to tab-separated text", () => {
    const table = kit.align(
      kit.paste(kit.blank(1, 1), 0, 0, [
        ["Name", "Cost"],
        ["Tea & cake", "4"],
      ]),
      1,
      "right",
    );
    const inner = kit.inner({ ...table, fill: "accent", stripes: true });
    expect(inner).toContain('<thead><tr><th>Name</th><th class="tj-ar">Cost</th></tr></thead>');
    expect(inner).toContain(
      '<tbody><tr><td>Tea &amp; cake</td><td class="tj-ar">4</td></tr></tbody>',
    );
    expect(inner).not.toContain("<colgroup>");
    expect(kit.inner({ ...table, header: false })).not.toContain("<th");
    expect(kit.inner({ ...table, caption: " Costs <2024>\n", captionShown: true })).toMatch(
      /^<caption style="[^"]*">Costs &lt;2024&gt;<\/caption><style>/,
    );
    expect(kit.inner({ ...table, caption: "Costs", captionShown: false })).toMatch(
      /^<caption class="tj-sr" style="position:absolute;[^"]*">Costs<\/caption>/,
    );
    expect(kit.inner({ ...table, caption: "  ", captionShown: true })).not.toContain("<caption");
    expect(kit.tsv(table)).toBe("Name\tCost\nTea & cake\t4");
    expect(kit.html(table)).toMatch(
      /^<table data-tj-name="Table" class="tj-tb tj-ln" style="position:absolute;/,
    );
  });

  it("keeps theme colours only, and a table small enough to fill a slide", () => {
    expect(kit.css).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
    expect(kit.css).toContain("border-bottom:2px solid color-mix(in srgb,var(--tj-ink)");
    expect(kit.css).toContain("background:color-mix(in srgb,var(--tj-ink)");
    expect(kit.css.length).toBeLessThan(800);
    const full = kit.html(
      kit.paste(
        kit.blank(1, 1),
        0,
        0,
        Array.from({ length: 20 }, () => Array.from({ length: 6 }, () => "1,234")),
      ),
    );
    // 120 cells of short figures, with room left on a 16,000-character slide.
    expect(full.length).toBeLessThan(3_000);
  });
});
