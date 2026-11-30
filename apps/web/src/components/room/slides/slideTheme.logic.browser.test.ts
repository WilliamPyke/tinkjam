import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { SLIDE_LAYOUTS } from "./slideLayouts";
import {
  SLIDE_THEMES,
  slideDeckTheme,
  slideThemeApplies,
  slideThemeHead,
  slideThemeOf,
  slideWithTheme,
} from "./slideTheme.logic";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
};

const handMade = `<!DOCTYPE html>
<html lang="en">
<head>
<meta name="tinkjam" content="slide">
<!-- <style data-tj-theme="night"></style> -->
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora&display=swap">
<style>section{background:#fafafa}</style>
</head>
<body>
<section><x-chart data-points="1,2,3" style="position:absolute;left:10px">Chart</x-chart></section>
<script>const block = '<style data-tj-theme="clean"></style>';</script>
</body>
</html>`;

const withoutTheme = (page: string) =>
  page
    .replace(/<link rel="stylesheet" data-tj-fonts[^>]*>\n?/, "")
    .replace(/<style data-tj-theme="[^"]*">:root[^<]*<\/style>\n?/, "");

describe("slide themes", () => {
  it("keep body text readable in every theme", () => {
    for (const { id, variables: v } of SLIDE_THEMES) {
      const pairs = [
        [v["--tj-ink"], v["--tj-bg"], 4.5],
        [v["--tj-muted"], v["--tj-bg"], 4.5],
        [v["--tj-ink"], v["--tj-surface"], 4.5],
        [v["--tj-muted"], v["--tj-surface"], 4.5],
        [v["--tj-accent-ink"], v["--tj-accent"], 4.5],
        [v["--tj-accent"], v["--tj-bg"], 3],
        ...(["--tj-note-1", "--tj-note-2", "--tj-note-3", "--tj-note-4"] as const).map(
          (note) => [v["--tj-note-ink"], v[note], 4.5] as const,
        ),
      ] as const;
      for (const [text, background, least] of pairs) {
        expect(contrast(text, background), `${id}: ${text} on ${background}`).toBeGreaterThan(
          least,
        );
      }
    }
  });

  it("adds a theme to a slide without one and changes nothing else", () => {
    const page = slideWithTheme(handMade, "night");
    expect(typeof page).toBe("string");
    expect(slideThemeOf(page as string)).toBe("night");
    expect(withoutTheme(page as string)).toBe(handMade);
  });

  it("swaps one theme for another, keeping the doctype, scripts, comments and unknown markup", () => {
    const clean = slideWithTheme(handMade, "clean") as string;
    const paper = slideWithTheme(clean, "paper") as string;
    expect(slideThemeOf(paper)).toBe("paper");
    expect(paper.match(/data-tj-theme="paper"/g)).toHaveLength(1);
    expect(paper.match(/data-tj-fonts/g)).toHaveLength(1);
    expect(withoutTheme(paper)).toBe(handMade);
    expect(paper.startsWith("<!DOCTYPE html>")).toBe(true);
  });

  it("restyles a layout by replacing only its head's theme", () => {
    const layout = SLIDE_LAYOUTS.find((each) => each.id === "three-columns")!;
    const clean = layout.make("clean");
    const mono = slideWithTheme(clean, "mono") as string;
    expect(mono).toBe(layout.make("mono"));
    expect(slideThemeOf(mono)).toBe("mono");
  });

  it("refuses a theme that would make the slide too long", () => {
    const head = slideThemeHead("clean");
    const shell = (filler: string) =>
      `<html><head></head><body><section>${filler}</section></body></html>`;
    const page = shell("x".repeat(ROOM_ARTIFACT_MAX_LENGTH - shell("").length - head.length / 2));
    expect(page.length).toBeLessThanOrEqual(ROOM_ARTIFACT_MAX_LENGTH);
    expect(slideWithTheme(page, "clean")).toEqual({ tooLong: true });
  });

  it("leaves a slide alone for a theme it does not know", () => {
    expect(slideWithTheme(handMade, "nope")).toBe(handMade);
    expect(slideThemeOf(handMade)).toBeUndefined();
  });

  it("tells a slide that follows the theme from one with its own look", () => {
    expect(slideThemeApplies(handMade)).toBe(false);
    expect(slideThemeApplies(slideWithTheme(handMade, "clean") as string)).toBe(false);
    for (const layout of SLIDE_LAYOUTS) {
      expect(slideThemeApplies(layout.make("clean")), layout.id).toBe(true);
    }
  });

  it("takes a deck's theme from its first slide that has one", () => {
    const [first, second] = SLIDE_LAYOUTS;
    expect(slideDeckTheme([handMade, first!.make("night"), second!.make("clean")])).toBe("night");
    expect(slideDeckTheme([handMade])).toBeUndefined();
  });
});
