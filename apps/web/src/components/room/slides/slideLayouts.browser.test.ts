import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_LAYOUTS,
  SLIDE_STARTER_DECKS,
  slideDefaultPage,
  slideStarterPages,
} from "./slideLayouts";
import { SLIDE_THEMES, slideThemeOf } from "./slideTheme.logic";

describe("slide layouts", () => {
  it("build a valid slide in every theme", () => {
    expect(SLIDE_LAYOUTS.length).toBeGreaterThanOrEqual(17);
    expect(new Set(SLIDE_LAYOUTS.map((layout) => layout.id)).size).toBe(SLIDE_LAYOUTS.length);
    for (const theme of SLIDE_THEMES) {
      for (const [layout, copy] of SLIDE_LAYOUTS.flatMap((layout) =>
        (["sample", "plain"] as const).map((copy) => [layout, copy] as const),
      )) {
        const page = layout.make(theme.id, copy);
        const label = `${layout.id} in ${theme.id}, ${copy}`;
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

  it("give a new slide or a blank deck words of its own, never a starter deck's slide", () => {
    const starters = SLIDE_STARTER_DECKS.filter((deck) => deck.id !== "blank").flatMap((deck) =>
      slideStarterPages(deck),
    );
    const blank = slideStarterPages(SLIDE_STARTER_DECKS.find((deck) => deck.id === "blank")!);
    for (const page of [...blank, slideDefaultPage(0, undefined), slideDefaultPage(3, undefined)]) {
      expect(starters).not.toContain(page);
    }
  });
});
