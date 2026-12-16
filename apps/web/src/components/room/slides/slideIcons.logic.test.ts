import { describe, expect, it } from "vite-plus/test";

import { type SlideIconData, slideIconHtml, slideIconSearch } from "./slideIcons.logic";
import { SLIDE_ICON_SET } from "./slideIconSet";

describe("slideIconHtml", () => {
  it("writes inline SVG in the text colour, with lucide's keys left out", () => {
    expect(
      slideIconHtml("check", [
        ["path", { d: "M20 6 9 17l-5-5", key: "1gmf2c" }],
        ["circle", { cx: "12", cy: "12", r: ".5", fill: "currentColor", key: "x" }],
      ]),
    ).toBe(
      '<svg data-tj-icon="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="position:absolute;left:0px;top:0px;width:160px;height:160px;margin:0"><path d="M20 6 9 17l-5-5"/><circle cx="12" cy="12" r=".5" fill="currentColor"/></svg>',
    );
  });

  it("keeps nothing but plain shapes and their geometry", () => {
    const html = slideIconHtml("x", [
      ["script", { src: "https://evil.example/x.js" }],
      ["foreignObject", { width: "24" }],
      ["image", { href: "https://evil.example/x.png" }],
      ["path", { d: 'M0 0"/><script>alert(1)</script>', onload: "alert(1)" }],
      ["rect", { x: "1", y: "1", width: "4", height: "4", fill: "url(#x)", style: "fill:red" }],
      ["line", { x1: "0", y1: "0", x2: "javascript:alert(1)", y2: "4" }],
    ]);
    expect(html).not.toMatch(/script|foreignObject|image|onload|url\(|style="fill|javascript/i);
    expect(html).toContain(
      '<path/><rect x="1" y="1" width="4" height="4"/><line x1="0" y1="0" y2="4"/>',
    );
    expect(slideIconHtml('x" onload="alert(1)', [["path", { d: "M0 0" }]])).toBeNull();
    expect(slideIconHtml("x", [["script", {}]])).toBeNull();
  });

  it("gives every icon in the set a small drawing", () => {
    const names = SLIDE_ICON_SET.map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(SLIDE_ICON_SET.length).toBeGreaterThan(300);
    expect(SLIDE_ICON_SET.length).toBeLessThan(500);
    for (const [name, , nodes] of SLIDE_ICON_SET) {
      const html = slideIconHtml(name, nodes);
      expect(html).toMatch(/^<svg data-tj-icon="[a-z0-9-]+".*<\/svg>$/);
      expect(html?.length ?? Infinity).toBeLessThan(1_500);
    }
  });
});

describe("slideIconSearch", () => {
  const icons: ReadonlyArray<SlideIconData> = [
    ["arrow-up", "increase rise", []],
    ["trending-up", "growth increase chart", []],
    ["chart-bar", "graph statistics", []],
    ["rocket", "launch startup growth", []],
    ["user", "person profile", []],
    ["users", "people team group", []],
  ];
  const names = (query: string) => slideIconSearch(icons, query).map(([name]) => name);

  it("finds icons by name and by the words people use, best first", () => {
    expect(names("")).toEqual(icons.map(([name]) => name));
    expect(names("growth")).toEqual(["trending-up", "rocket"]);
    expect(names("up")).toEqual(["arrow-up", "trending-up"]);
    expect(names("user")).toEqual(["user", "users"]);
    expect(names("team")).toEqual(["users"]);
    expect(names("chart")).toEqual(["chart-bar", "trending-up"]);
    expect(names("arrow up")).toEqual(["arrow-up"]);
    expect(names("increase chart")).toEqual(["trending-up"]);
    expect(names("zebra")).toEqual([]);
  });
});
