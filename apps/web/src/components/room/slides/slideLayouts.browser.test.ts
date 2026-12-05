import { ROOM_ARTIFACT_MAX_LENGTH, ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";
import { isBoardSlide } from "@t3tools/shared/roomSlideFormat";
import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_LAYOUTS,
  SLIDE_STARTER_DECKS,
  slideDefaultPage,
  slideStarterPages,
} from "./slideLayouts";
import { SLIDE_STARTERS } from "./slideStarters";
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

  it("open every starter deck with a first slide of its own kind of deck", () => {
    const opening: Record<string, RegExp> = {
      blank: /^Label$/,
      review: /^Product review/,
      workshop: /^Workshop/,
      pitch: /^Seed round/,
      roadmap: /^Q3 plan/,
      kickoff: /^Kickoff/,
      research: /^Research readout/,
      update: /^All-hands/,
      launch: /^Launch plan/,
    };
    expect(Object.keys(opening).toSorted()).toEqual(SLIDE_STARTERS.map((one) => one.id).toSorted());
    for (const starter of SLIDE_STARTERS) {
      const doc = new DOMParser().parseFromString(starter.cover(), "text/html");
      const label = doc.querySelector('[data-tj-name="Label"]')?.textContent ?? "";
      expect(label, starter.id).toMatch(opening[starter.id]!);
      if (starter.id !== "review") expect(starter.cover(), starter.id).not.toMatch(/six weeks in/i);
    }
  });

  it("build every starter deck as slides the editor takes, in every theme, in its own words", () => {
    expect(SLIDE_STARTERS).toHaveLength(9);
    expect(new Set(SLIDE_STARTERS.map((starter) => starter.id)).size).toBe(9);
    const original = new Set(SLIDE_STARTER_DECKS.map((deck) => deck.id));
    for (const starter of SLIDE_STARTERS) {
      for (const theme of SLIDE_THEMES) {
        const pages = starter.pages(theme.id);
        expect(starter.cover(theme.id), starter.id).toBe(pages[0]);
        if (!original.has(starter.id)) {
          expect(pages.length, starter.id).toBeGreaterThanOrEqual(6);
          expect(pages.length, starter.id).toBeLessThanOrEqual(10);
        }
        for (const [index, page] of pages.entries()) {
          const label = `${starter.id} slide ${index + 1} in ${theme.id}`;
          expect(isBoardSlide(page), label).toBe(true);
          expect(page.length, label).toBeLessThan(ROOM_SLIDE_MAX_LENGTH / 5);
          expect(slideThemeOf(page), label).toBe(theme.id);
          const doc = new DOMParser().parseFromString(page, "text/html");
          expect(doc.querySelectorAll("section"), label).toHaveLength(1);
          expect(doc.querySelector("script"), label).toBeNull();
          for (const element of doc.querySelector("section")!.children) {
            expect((element as HTMLElement).style.position, label).toBe("absolute");
            expect(element.getAttribute("data-tj-name"), label).toBeTruthy();
          }
          // Every word is the starter's own: none of the layouts' sample story is left.
          if (!original.has(starter.id)) {
            expect(page, label).not.toMatch(/onboarding|Maya Chen|new teams|sample board/i);
          }
        }
      }
    }
  });
});
