import { describe, expect, it } from "vite-plus/test";

import { slideGradientFromSolid, slideGradientKit } from "./slideGradient.logic";
import {
  SLIDE_THEMES,
  slideContrast,
  slideCustomThemeId,
  slideThemeColors,
  slideThemeFor,
} from "./slideTheme.logic";

const kit = slideGradientKit();
const themed = {
  kind: "linear" as const,
  angle: 135,
  stops: [
    { color: "var(--tj-accent)", at: 0 },
    { color: "#ffe58a", at: 100 },
  ],
};

describe("slideGradientKit", () => {
  it("writes a gradient and reads it back, from its own text or the browser's", () => {
    expect(kit.css(themed)).toBe("linear-gradient(135deg,var(--tj-accent) 0%,#ffe58a 100%)");
    expect(kit.parse(kit.css(themed))).toEqual(themed);
    const radial = {
      kind: "radial" as const,
      angle: 180,
      stops: [
        { color: "#ffffff", at: 0 },
        { color: "#2f5bea", at: 40 },
        { color: "#17141c", at: 100 },
      ],
    };
    expect(kit.parse(kit.css(radial))).toEqual(radial);
    // Without a theme colour the browser keeps its own spelling of the colours.
    const box = document.createElement("div");
    box.style.backgroundImage = "linear-gradient(90deg,#ff0000 0%,#00ff00 100%)";
    expect(kit.parse(box.style.backgroundImage)).toEqual({
      kind: "linear",
      angle: 90,
      stops: [
        { color: "#ff0000", at: 0 },
        { color: "#00ff00", at: 100 },
      ],
    });
    expect(kit.parse("linear-gradient(to right, #000, #fff)")?.angle).toBe(90);
  });

  it("takes only two or three stops of colours the panel offers, nothing that loads", () => {
    for (const bad of [
      "linear-gradient(90deg,#000 0%)",
      "linear-gradient(90deg,#000 0%,#111 10%,#222 20%,#333 30%)",
      "linear-gradient(90deg,red 0%,blue 100%)",
      "linear-gradient(90deg,rgba(0,0,0,0.5) 0%,#fff 100%)",
      "linear-gradient(90deg,var(--evil) 0%,#fff 100%)",
      "url(https://evil.example/x.png)",
      "linear-gradient(90deg,#000 0%,#fff 100%),url(https://evil.example/x.png)",
      "linear-gradient(90deg,#000 0%,#fff 100%))",
    ]) {
      expect(kit.parse(bad), bad).toBeNull();
    }
    expect(kit.checked({ ...themed, stops: [{ color: "#000000", at: 0 }] })).toBeNull();
  });

  it("starts a gradient from the solid fill, keeping a theme colour a theme colour", () => {
    const paper = [
      { value: "var(--tj-bg)", hex: "#ffffff" },
      { value: "var(--tj-accent)", hex: "#2f5bea" },
    ];
    expect(slideGradientFromSolid("linear", "#FFFFFF", paper, 45)).toEqual({
      kind: "linear",
      angle: 45,
      stops: [
        { color: "var(--tj-bg)", at: 0 },
        { color: "#ebebeb", at: 100 },
      ],
    });
    // A colour of the person's own goes to a shade of itself.
    expect(slideGradientFromSolid("radial", "#bfdfff", paper, 180).stops).toEqual([
      { color: "#bfdfff", at: 0 },
      { color: "#d2e9ff", at: 100 },
    ]);
    expect(slideGradientFromSolid("linear", "#121016", [], 180).stops[1]?.color).toBe("#252329");
    expect(slideGradientFromSolid("linear", "", paper, 180).stops[0]?.color).toBe("var(--tj-bg)");
    expect(slideGradientFromSolid("linear", "", [], 180).stops[0]?.color).toBe("#bfdfff");
  });

  it("fades a theme's background, notes and accent to a theme colour its text still reads on", () => {
    const custom = slideCustomThemeId({
      base: "night",
      background: "#0f2a3d",
      text: "#f2f7fa",
      accent: "#ff8a3d",
      surface: "#16384f",
      heading: "Outfit",
      body: "Outfit",
    });
    for (const themeId of [...SLIDE_THEMES.map((theme) => theme.id), custom]) {
      const v = slideThemeFor(themeId)!.variables;
      const paints = slideThemeColors(themeId);
      const hexOf = (color: string) =>
        color.startsWith("var(") ? paints.find((one) => one.value === color)?.hex : color;
      for (const [from, ink] of [
        [v["--tj-bg"], v["--tj-ink"]],
        [v["--tj-note-1"], v["--tj-note-ink"]],
        [v["--tj-note-3"], v["--tj-note-ink"]],
        [v["--tj-accent"], v["--tj-accent-ink"]],
      ] as const) {
        const stops = slideGradientFromSolid("linear", from, paints, 180).stops;
        const ends = stops.map((stop) => hexOf(stop.color) ?? "");
        expect(ends[0], `${themeId} ${from}`).toBe(from.toLowerCase());
        expect(ends[1], `${themeId} ${from}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(ends[1], `${themeId} ${from}`).not.toBe(ends[0]);
        for (const end of ends) {
          expect(slideContrast(ink, end), `${themeId}: ${ink} on ${end}`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
        if (stops[0]?.color.startsWith("var(")) {
          expect(stops[1]?.color, `${themeId} ${from}`).toMatch(/^var\(--tj-/);
        }
      }
    }
    const night = slideThemeColors("night");
    expect(slideGradientFromSolid("linear", "#121016", night, 180).stops).toEqual([
      { color: "var(--tj-bg)", at: 0 },
      { color: "var(--tj-surface)", at: 100 },
    ]);
  });

  it("makes Background a plain colour in every theme, so a gradient from it follows the theme", () => {
    const custom = slideCustomThemeId({
      base: "paper",
      background: "#f7f5ef",
      text: "#1f1d1a",
      accent: "#2349d6",
      surface: "#ffffff",
      heading: "Outfit",
      body: "Outfit",
    });
    const themeIds = [...SLIDE_THEMES.map((theme) => theme.id), custom];
    expect(themeIds).toHaveLength(10);
    const drawn = new Set<string>();
    for (const themeId of themeIds) {
      const v = slideThemeFor(themeId)!.variables;
      const paints = slideThemeColors(themeId);
      const background = paints.find((paint) => paint.name === "Background")!;
      expect(background, themeId).toEqual({
        name: "Background",
        value: "var(--tj-bg)",
        hex: v["--tj-bg"].toLowerCase(),
      });
      const gradient = slideGradientFromSolid("linear", background.hex, paints, 180);
      expect(
        gradient.stops.map((stop) => stop.color),
        themeId,
      ).toEqual(["var(--tj-bg)", "var(--tj-surface)"]);
      for (const end of [v["--tj-bg"], v["--tj-surface"]]) {
        expect(slideContrast(v["--tj-ink"], end), `${themeId} on ${end}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
      // As the slide draws it: the theme's variables, the stored gradient over them.
      const section = document.createElement("section");
      for (const [name, value] of Object.entries(v)) section.style.setProperty(name, value);
      kit.writeBackdrop(section.style, { color: "var(--tj-bg)", gradient, image: null });
      document.body.append(section);
      const style = getComputedStyle(section);
      expect(style.backgroundImage, themeId).toMatch(/^linear-gradient\(/);
      expect(style.backgroundColor, themeId).not.toBe("rgba(0, 0, 0, 0)");
      drawn.add(style.backgroundImage);
      section.remove();
    }
    // The same stored gradient looks different in each theme.
    expect(drawn.size).toBeGreaterThan(5);
  });

  it("puts a picture behind a slide, filled or fitted, darkened, over a colour or a gradient", () => {
    const section = document.createElement("section");
    const image = { src: "https://pictures.example/a.png", fit: "contain" as const, dim: 40 };
    kit.writeBackdrop(section.style, { color: "#123456", gradient: null, image });
    expect(kit.readBackdrop(section.style, "#123456")).toEqual({
      color: "#123456",
      gradient: null,
      image,
    });
    kit.writeBackdrop(section.style, { color: "", gradient: themed, image: { ...image, dim: 0 } });
    expect(kit.readBackdrop(section.style, "")).toEqual({
      color: "",
      gradient: themed,
      image: { ...image, dim: 0 },
    });
    expect(section.style.backgroundColor).toBe("");
    // A picture from anywhere but an https address is not put on.
    kit.writeBackdrop(section.style, {
      color: "",
      gradient: null,
      image: { ...image, src: 'javascript:alert(1)")' },
    });
    expect(section.getAttribute("style") ?? "").not.toContain("url");
  });
});
