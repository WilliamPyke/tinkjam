import { describe, expect, it } from "vite-plus/test";

import { slideGradientFromSolid, slideGradientKit } from "./slideGradient.logic";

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
      { value: "var(--tj-paper)", hex: "#ffffff" },
      { value: "var(--tj-accent)", hex: "#2f5bea" },
    ];
    expect(slideGradientFromSolid("linear", "#FFFFFF", paper, 45)).toEqual({
      kind: "linear",
      angle: 45,
      stops: [
        { color: "var(--tj-paper)", at: 0 },
        { color: "#17141c", at: 100 },
      ],
    });
    expect(slideGradientFromSolid("radial", "#bfdfff", paper, 180).stops).toEqual([
      { color: "#bfdfff", at: 0 },
      { color: "#ffffff", at: 100 },
    ]);
    expect(slideGradientFromSolid("linear", "", paper, 180).stops[0]?.color).toBe(
      "var(--tj-paper)",
    );
    expect(slideGradientFromSolid("linear", "", [], 180).stops[0]?.color).toBe("#bfdfff");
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
