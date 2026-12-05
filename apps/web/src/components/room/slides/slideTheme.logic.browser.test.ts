import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { SLIDE_LAYOUTS } from "./slideLayouts";
import {
  SLIDE_FONTS,
  SLIDE_THEMES,
  slideContrast,
  slideCustomStart,
  slideCustomTheme,
  slideCustomThemeId,
  slideCustomWarnings,
  slideDeckTheme,
  slideThemeFor,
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
    const page = shell("x".repeat(ROOM_SLIDE_MAX_LENGTH - shell("").length - head.length / 2));
    expect(page.length).toBeLessThanOrEqual(ROOM_SLIDE_MAX_LENGTH);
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

  it("derives a readable custom theme from four colours and two fonts", () => {
    const custom = {
      ...slideCustomStart("clean")!,
      background: "#fdf6e3",
      text: "#073642",
      accent: "#d33682",
      surface: "#eee8d5",
      heading: "Playfair Display",
      body: "Inter",
    };
    const id = slideCustomThemeId(custom);
    expect(slideCustomTheme(id)).toEqual(custom);
    const v = slideThemeFor(id)!.variables;
    expect(contrast(v["--tj-muted"], v["--tj-bg"])).toBeGreaterThan(4.5);
    expect(contrast(v["--tj-muted"], v["--tj-surface"])).toBeGreaterThan(4.5);
    expect(contrast(v["--tj-accent-ink"], v["--tj-accent"])).toBeGreaterThan(4.5);
    expect(v["--tj-heading"]).toBe('"Playfair Display",Georgia,serif');
    expect(v["--tj-radius"]).toBe(SLIDE_THEMES[0]!.variables["--tj-radius"]);
    expect(slideCustomWarnings(custom)).toEqual([]);
    expect(slideContrast("#000000", "#ffffff")).toBeCloseTo(21);
  });

  it("warns, without refusing, when custom colours are hard to read", () => {
    const custom = { ...slideCustomStart("clean")!, text: "#dddddd", accent: "#fafafa" };
    expect(slideCustomWarnings(custom)).toEqual([
      "Text will be hard to read on this background.",
      "Text will be hard to read on panels.",
      "The accent colour will be hard to see on this background.",
    ]);
    expect(slideThemeFor(slideCustomThemeId(custom))).toBeDefined();
  });

  it("stores a custom theme in the slide's head and reads it back, fonts and all", () => {
    for (const theme of SLIDE_THEMES) {
      const start = slideCustomStart(theme.id)!;
      expect(
        SLIDE_FONTS.some((font) => font.family === start.heading),
        theme.id,
      ).toBe(true);
      expect(slideCustomThemeId(start)).toBe(theme.id);
    }
    const id = slideCustomThemeId({ ...slideCustomStart("night")!, accent: "#ff6600" });
    const layout = SLIDE_LAYOUTS.find((each) => each.id === "title")!;
    const page = slideWithTheme(layout.make("clean"), id) as string;
    expect(slideThemeOf(page)).toBe(id);
    expect(slideDeckTheme([handMade, page])).toBe(id);
    expect(page).toBe(layout.make(id));
    expect(page).toContain("family=Outfit:wght@400..700&family=Instrument+Sans");
    expect(slideThemeOf(slideWithTheme(page, "night") as string)).toBe("night");
  });

  it("reads no theme from a custom id it cannot trust", () => {
    const good = slideCustomThemeId({ ...slideCustomStart("clean")!, accent: "#ff6600" });
    for (const bad of [
      good.replace("#ff6600", "red;}body{x:1"),
      good.replace("Instrument Sans", "Comic Sans"),
      good.replace(":clean:", ":nope:"),
      `${good}:extra`,
    ]) {
      expect(slideCustomTheme(bad), bad).toBeNull();
      expect(slideWithTheme(handMade, bad)).toBe(handMade);
    }
  });

  it("takes a deck's theme from its first slide that has one", () => {
    const [first, second] = SLIDE_LAYOUTS;
    expect(slideDeckTheme([handMade, first!.make("night"), second!.make("clean")])).toBe("night");
    expect(slideDeckTheme([handMade])).toBeUndefined();
  });
});
