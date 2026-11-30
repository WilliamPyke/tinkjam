import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { SLIDE_LAYOUTS } from "./slideLayouts";
import { SLIDE_THEMES, slideThemeOf } from "./slideTheme.logic";

describe("slide layouts", () => {
  it("build a valid slide in every theme", () => {
    expect(SLIDE_LAYOUTS.length).toBeGreaterThanOrEqual(17);
    expect(new Set(SLIDE_LAYOUTS.map((layout) => layout.id)).size).toBe(SLIDE_LAYOUTS.length);
    for (const theme of SLIDE_THEMES) {
      for (const layout of SLIDE_LAYOUTS) {
        const page = layout.make(theme.id);
        const label = `${layout.id} in ${theme.id}`;
        const doc = new DOMParser().parseFromString(page, "text/html");
        expect(page.length, label).toBeLessThan(ROOM_ARTIFACT_MAX_LENGTH / 2);
        expect(doc.head.querySelector('meta[name="tinkjam"]')?.getAttribute("content")).toBe(
          "slide",
        );
        expect(doc.querySelectorAll("section"), label).toHaveLength(1);
        expect(doc.body.children, label).toHaveLength(1);
        expect(slideThemeOf(page), label).toBe(theme.id);
        expect(doc.querySelector("script"), label).toBeNull();
        expect(page, label).not.toContain("data:");
        for (const element of doc.querySelector("section")!.children) {
          const style = (element as HTMLElement).style;
          expect(style.position, `${label} ${element.outerHTML.slice(0, 60)}`).toBe("absolute");
          expect(element.getAttribute("data-tj-name"), label).toBeTruthy();
        }
      }
    }
  });
});
