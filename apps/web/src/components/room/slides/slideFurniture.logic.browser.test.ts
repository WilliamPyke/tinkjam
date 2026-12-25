import { describe, expect, it } from "vite-plus/test";

import { slideSkipSet } from "./slideEdit.logic";
import {
  NO_FURNITURE,
  slideDeckFurniture,
  slideDeckNumbered,
  slideDeckNumbers,
  slideFurnished,
  slideFurnitureHidden,
  slideFurnitureHiddenSet,
  slideFurnitureOf,
  slideDeckGuides,
  slideGuidesOf,
  slideBackgroundOf,
  slideLookOf,
  slideWithFurniture,
  slideWithLook,
  slideWithNumber,
} from "./slideFurniture.logic";
import { SLIDE_LAYOUTS } from "./slideLayouts";

const layout = (id: string) => SLIDE_LAYOUTS.find((each) => each.id === id)!.make("clean");
const ALL = { numbers: true, footer: "Acme · Q3 review", logo: "https://example.com/logo.png" };

describe("deck furniture", () => {
  it("is stored in the head, read back, and taken away leaving the page as it was", () => {
    const page = layout("title-body");
    const furnished = slideWithFurniture(page, ALL) as string;
    expect(slideFurnitureOf(furnished)).toEqual(ALL);
    expect(furnished.match(/data-tj-furniture/g)).toHaveLength(1);
    const changed = slideWithFurniture(furnished, { ...ALL, numbers: false }) as string;
    expect(slideFurnitureOf(changed)).toEqual({ ...ALL, numbers: false });
    expect(changed.match(/data-tj-furniture/g)).toHaveLength(1);
    expect(slideWithFurniture(changed, NO_FURNITURE)).toBe(page);
    expect(slideWithFurniture(page, NO_FURNITURE)).toBe(page);
  });

  it("keeps a footer's words inside the style block", () => {
    const footer = 'Say "hi" </style><script>alert(1)</script> \\ end';
    const page = slideWithFurniture(layout("title"), { ...NO_FURNITURE, footer }) as string;
    const doc = new DOMParser().parseFromString(page, "text/html");
    expect(doc.querySelectorAll("script")).toHaveLength(0);
    expect(slideFurnitureOf(page).footer).toBe(footer);
    const block = doc.querySelector("style[data-tj-furniture]")!;
    expect(block.textContent).not.toContain("</style>");
  });

  it("takes no logo that is not a web address", () => {
    for (const logo of [
      "javascript:alert(1)",
      'https://x.com/a.png") ;}body{',
      "data:image/png;base64,AA",
    ]) {
      const page = slideWithFurniture(layout("title"), { ...NO_FURNITURE, logo }) as string;
      expect(slideFurnitureOf(page), logo).toEqual(NO_FURNITURE);
    }
  });

  it("goes on new slides of a deck that has it, and not of one that does not", () => {
    const deck = [slideWithFurniture(layout("title"), ALL) as string, layout("quote")];
    expect(slideDeckFurniture(deck)).toEqual(ALL);
    expect(slideFurnitureOf(slideFurnished(layout("title-body"), deck))).toEqual(ALL);
    expect(slideFurnished(layout("title-body"), [layout("title")])).toBe(layout("title-body"));
  });

  it("is left off one slide, and put back, without touching its words", () => {
    const page = layout("title");
    const hidden = slideFurnitureHiddenSet(page, true)!;
    expect(slideFurnitureHidden(hidden)).toBe(true);
    expect(slideFurnitureHidden(slideFurnitureHiddenSet(hidden, false)!)).toBe(false);
    expect(slideFurnitureHidden(page)).toBe(false);
  });

  it("changes theme and furniture together, and back again", () => {
    const page = slideWithFurniture(layout("title"), ALL) as string;
    const before = slideLookOf(page);
    const after = slideWithLook(page, { theme: "night", furniture: NO_FURNITURE }) as string;
    expect(slideLookOf(after)).toEqual({
      theme: "night",
      furniture: NO_FURNITURE,
      background: "",
      guides: { xs: [], ys: [] },
    });
    expect(slideWithLook(after, before)).toBe(page);
    expect(slideLookOf(slideWithLook(page, { theme: "mono" }) as string).furniture).toEqual(ALL);
  });
});

describe("deck guides and backgrounds", () => {
  it("keep guides in one meta in the head, read back, and taken away leaving the page as it was", () => {
    const page = layout("title-body");
    const guided = slideWithLook(page, { guides: { xs: [960, 128, 128, 5000], ys: [540.4] } });
    expect(typeof guided).toBe("string");
    expect(slideGuidesOf(guided as string)).toEqual({ xs: [128, 960], ys: [540] });
    expect((guided as string).match(/tinkjam-guides/g)).toHaveLength(1);
    expect((guided as string).indexOf("tinkjam-guides")).toBeLessThan(
      (guided as string).indexOf("</head>"),
    );
    expect(slideDeckGuides([page, guided as string])).toEqual({ xs: [128, 960], ys: [540] });
    expect(slideWithLook(guided as string, { guides: { xs: [], ys: [] } })).toBe(page);
    // Words in the slide that look like guides are not read as guides.
    const spoof = page.replace(
      "</section>",
      '<p>&lt;meta name="tinkjam-guides" content="x5"&gt;</p><meta name="tinkjam-guides" content="x7"></section>',
    );
    expect(slideGuidesOf(spoof)).toEqual({ xs: [], ys: [] });
    const typed = page.replace(
      "</head>",
      '<meta name="tinkjam-guides" content="x12 z9 y-3 y40"></head>',
    );
    expect(slideGuidesOf(typed)).toEqual({ xs: [12], ys: [40] });
  });

  it("gives another slide this slide's background, in place of its own", () => {
    const page = layout("title-body");
    const own = page.replace("<section", '<section style="background-color:#000000"');
    const background =
      "background-color:#ffe58a;background-image:linear-gradient(90deg, var(--tj-accent) 0%, #ffffff 100%)";
    const given = slideWithLook(own, { background }) as string;
    // The browser's own spelling of the colour; the theme colour kept as written.
    const read = slideBackgroundOf(given);
    expect(read).toBe(
      "background-color:rgb(255, 229, 138);background-image:linear-gradient(90deg, var(--tj-accent) 0%, #ffffff 100%)",
    );
    expect(slideBackgroundOf(slideWithLook(page, { background: read }) as string)).toBe(read);
    expect(slideBackgroundOf(slideWithLook(given, { background: "" }) as string)).toBe("");
  });
});

describe("slide numbers", () => {
  const A = "a";
  const skipped = slideSkipSet(layout("title"), true)!;

  it("count the slides an audience sees, in deck order", () => {
    expect(slideDeckNumbers([A, A, A])).toEqual([1, 2, 3]);
    expect(slideDeckNumbers([A, skipped, A, A])).toEqual([1, null, 2, 3]);
    // Moved: the skipped slide to the end; deleted: the first.
    expect(slideDeckNumbers([A, A, A, skipped])).toEqual([1, 2, 3, null]);
    expect(slideDeckNumbers([skipped, A, A])).toEqual([null, 1, 2]);
  });

  it("are filled in only where shown, and only on slides that show them", () => {
    const numbered = slideWithFurniture(layout("title"), {
      ...NO_FURNITURE,
      numbers: true,
    }) as string;
    const footerOnly = slideWithFurniture(layout("quote"), {
      ...NO_FURNITURE,
      footer: "Acme",
    }) as string;
    const shown = slideWithNumber(numbered, 7);
    expect(shown).toContain('--tj-slide-number:"7"');
    expect(shown.indexOf("data-tj-number")).toBeLessThan(shown.indexOf("</head>"));
    expect(slideWithNumber(numbered, null)).toBe(numbered);
    expect(slideWithNumber(footerOnly, 2)).toBe(footerOnly);

    const deck = [
      { id: "1", body: numbered },
      { id: "2", body: slideSkipSet(numbered, true)! },
      { id: "3", body: numbered },
    ];
    expect(slideDeckNumbered(deck).map((slide) => slide.body.match(/number:"(\d)"/)?.[1])).toEqual([
      "1",
      undefined,
      "2",
    ]);
    const plain = [{ id: "1", body: layout("title") }];
    expect(slideDeckNumbered(plain)).toBe(plain);
  });
});
