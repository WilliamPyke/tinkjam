import { describe, expect, it } from "vite-plus/test";

import { type RoomChart, roomSlideBlocksFilled, roomSlideChartKit } from "./roomSlideChart.ts";
import { roomReplySlide } from "./roomSlides.ts";

const kit = roomSlideChartKit();

const chart = (patch: Partial<RoomChart>): RoomChart => ({ ...kit.blank("bar"), ...patch });

describe("roomSlideChartKit", () => {
  it("picks round axis steps that cover the data", () => {
    expect(kit.ticks(0, 24)).toEqual({ list: [0, 5, 10, 15, 20, 25], step: 5 });
    expect(kit.ticks(0, 1)).toEqual({ list: [0, 0.2, 0.4, 0.6, 0.8, 1], step: 0.2 });
    expect(kit.ticks(-30, 70).list).toEqual([-40, -20, 0, 20, 40, 60, 80]);
    expect(kit.ticks(5, 5).list.length).toBeGreaterThanOrEqual(2);
    expect(kit.ticks(0, 1e12).list.length).toBeLessThanOrEqual(12);
  });

  it("writes numbers short", () => {
    expect(kit.format(1500)).toBe("1,500");
    expect(kit.format(25_000, 5_000)).toBe("25k");
    expect(kit.format(2_500_000)).toBe("2.5M");
    expect(kit.format(0.4, 0.2)).toBe("0.4");
    expect(kit.format(-12)).toBe("-12");
  });

  it("reads numbers as people type and paste them", () => {
    expect(kit.number("1,200")).toBe(1200);
    expect(kit.number(" $4.50 ")).toBe(4.5);
    expect(kit.number("12%")).toBe(12);
    expect(kit.number("(3)")).toBe(-3);
    expect(kit.number("n/a")).toBeNull();
    expect(kit.number("")).toBeNull();
  });

  it("checks and caps untrusted data", () => {
    expect(kit.parse({ type: "radar", labels: [], series: [] })).toBeNull();
    expect(kit.parse("bar")).toBeNull();
    const read = kit.parse({
      type: "line",
      title: "<b>Sales</b>\u0007",
      labels: Array.from({ length: 60 }, (_, at) => `L${at}`),
      series: Array.from({ length: 12 }, () => ({ name: 4, values: [1, "2", null, "x"] })),
      values: "yes",
    });
    expect(read?.labels).toHaveLength(kit.LABELS_MAX);
    expect(read?.series).toHaveLength(kit.SERIES_MAX);
    expect(read?.series[0]?.name).toBe("4");
    expect(read?.series[0]?.values.slice(0, 5)).toEqual([1, 2, null, null, null]);
    expect(read?.title).toBe("<b>Sales</b>");
    expect(read?.legend).toBe(true);
    expect(read?.values).toBe(false);
    expect(kit.fromText("{nope")).toBeNull();
    expect(kit.fromText(kit.attr(chart({ title: "T" })))).toEqual(chart({ title: "T" }));
    expect(kit.parse({ ...chart({}), alt: "  " })).not.toHaveProperty("alt");
    expect(kit.parse({ ...chart({}), alt: 7 })).not.toHaveProperty("alt");
    expect(kit.parse({ ...chart({}), alt: "x".repeat(900) })?.alt).toHaveLength(500);
  });

  it("draws a bar for each value, in theme colours, with its text escaped", () => {
    const svg = kit.svg(chart({ title: 'Sales & "costs"', values: true }), 960, 600);
    expect(svg.match(/<rect x=/g)).toHaveLength(8 + 2);
    expect(svg).toContain("Sales &amp; &quot;costs&quot;");
    expect(svg).toContain('aria-label="Sales &amp; &quot;costs&quot;"');
    expect(kit.svg(chart({ title: "Sales", alt: "Sales <doubled>" }), 960, 600)).toContain(
      'aria-label="Sales &lt;doubled&gt;"',
    );
    expect(svg).toContain("fill:var(--tj-accent)");
    expect(svg).toContain("oklch(from var(--tj-accent)");
    expect(svg).not.toMatch(/#[0-9a-f]{6}/i);
    const across = kit.svg(chart({ type: "hbar", legend: false }), 960, 600);
    expect(across.match(/<rect /g)).toHaveLength(8);
    const gaps = kit.svg(
      chart({ type: "line", series: [{ name: "a", values: [1, null, 3, 4] }] }),
      960,
      600,
    );
    expect(gaps.match(/<circle /g)).toHaveLength(3);
    expect(gaps).toMatch(/d="M[\d. ]+M[\d. ]+L[\d. ]+"/);
  });

  it("draws a slice per positive value, and a whole ring for one", () => {
    const pie = kit.svg(kit.blank("pie"), 720, 600);
    expect(pie.match(/<path d="M/g)?.length).toBeGreaterThanOrEqual(4);
    expect(pie).toContain(">38%<");
    const one = kit.svg(
      { ...kit.blank("donut"), labels: ["All"], series: [{ name: "", values: [5] }] },
      720,
      600,
    );
    expect(one).toContain("A");
    expect(one).not.toContain("NaN");
    const none = kit.svg({ ...kit.blank("pie"), series: [] }, 720, 600);
    expect(none).toContain("<circle");
  });

  it("keeps a chart small: a dozen labels of three series fit a slide many times over", () => {
    const big = chart({
      title: "Weekly signups",
      labels: Array.from({ length: 12 }, (_, at) => `Week ${at + 1}`),
      series: ["Web", "Phone", "Shop"].map((name, s) => ({
        name,
        values: Array.from({ length: 12 }, (_, at) => 1000 + at * 137 + s * 400),
      })),
      values: true,
    });
    const html = kit.html(big);
    expect(html).not.toContain("NaN");
    expect(html.length).toBeLessThan(9_000);
  });

  it("draws an agent's empty charts, polls and videos and styles its tables on the way in, once", () => {
    const data = kit.attr(kit.blank("line"));
    const page = `<!doctype html><html><head><meta name="tinkjam" content="slide"></head><body><section><div data-tj-name="Chart" data-tj-chart='${data}' style="position:absolute;left:128px;top:300px;width:800px;height:500px"></div><table class="tj-tb tj-ln" style="position:absolute"><tr><td>a</td></tr></table><div data-tj-chart="{nope}"></div><div data-tj-video="youtube:dQw4w9WgXcQ" style="position:absolute;width:960px;height:540px"></div><div data-tj-video="iframe:https://evil.example"></div><div data-tj-poll='{"id":"p1","question":"Lunch?","options":["Pizza","Soup &amp; bread"]}' style="position:absolute;width:960px;height:600px"></div><div data-tj-poll='{"id":"p2","options":["Only one"]}'></div></section></body></html>`;
    const filled = roomSlideBlocksFilled(page);
    // An agent's poll is drawn as the editor draws one; one that is not a poll is left alone.
    expect(filled).toMatch(
      /height:600px"><div style="box-sizing:border-box[^]*Lunch\?[^]*Soup &amp; bread/,
    );
    expect(filled).toContain(`<div data-tj-poll='{"id":"p2","options":["Only one"]}'></div>`);
    expect(filled).toContain('<svg viewBox="0 0 800 500"');
    expect(filled).toContain('style="position:absolute"><style>.tj-tb{');
    expect(filled).toContain('<div data-tj-chart="{nope}"></div>');
    // An agent's video shows a plain poster: nobody's browser asks YouTube for anything.
    expect(filled).toContain(
      'height:540px"><div style="position:absolute;left:0;top:0;width:100%;height:100%;background:#17141c"></div><svg',
    );
    expect(filled).toContain("YouTube video");
    expect(filled).not.toContain("ytimg");
    expect(filled).toContain('<div data-tj-video="iframe:https://evil.example"></div>');
    expect(roomSlideBlocksFilled(filled)).toBe(filled);
    expect(roomReplySlide(page)?.body).toBe(filled);
  });

  it("draws an agent's empty line between the sides of the items it names, once", () => {
    const box = (id: string, left: number) =>
      `<div data-tj-id="${id}" style="position:absolute;left:${left}px;top:200px;width:300px;height:200px;background:var(--tj-note-1)">${id}</div>`;
    const line = (from: string) =>
      `<svg data-tj-line data-tj-name="Flow" data-tj-from="${from}:right" data-tj-to="beta2:left" data-tj-route="elbow" data-tj-head-b="arrow" data-tj-dash="dashed"></svg>`;
    const page = `<!doctype html><html><head><meta name="tinkjam" content="slide"></head><body><section>${box("alpha1", 100)}${box("beta2", 800)}${line("alpha1")}${line("gone1")}</section></body></html>`;
    const filled = roomSlideBlocksFilled(page);
    // From alpha1's right side (400, 300) to beta2's left (800, 300), boxed with 24px around it.
    expect(filled).toContain(
      '<svg data-tj-line="" data-tj-name="Flow" data-tj-from="alpha1:right" data-tj-to="beta2:left" data-tj-route="elbow" data-tj-head-b="arrow" data-tj-dash="dashed" data-tj-ends="24 24 424 24" width="448" height="48" viewBox="0 0 448 48" style="position:absolute;left:376px;top:276px;width:448px;height:48px;overflow:visible">',
    );
    expect(filled).toContain('data-tj-stroke="" d="M24 24L224 24L224 24L409.6 24"');
    expect(filled).toContain("stroke-dasharray:18 12");
    expect(filled).toContain('<path data-tj-head="b" d="M424 24L400 34.8L400 13.2Z"');
    // One naming an item that is not there stays as written, for the editor to deal with.
    expect(filled).toContain(`${line("gone1")}</section>`);
    expect(roomSlideBlocksFilled(filled)).toBe(filled);
  });
});
