import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import { slideLayersOf } from "./slideEdit.logic";
import { pdfPageNotes, pdfSlidePage, slideImportFit } from "./slideImport.logic";
import { openPptxDeck, pptxNumberLabel, pptxSlidePage } from "./slideImportPptx.logic";
import { runSlideImport } from "./slideImportRun";
import { textBox, type TestSlide, xfrm, zipOf } from "./slideImportTestDeck";

async function deckOf(
  slides: ReadonlyArray<TestSlide>,
  size?: { readonly cx: number; readonly cy: number },
) {
  // Read back as a person's file would be.
  const bytes = await zipOf(slides, size).generateAsync({ type: "arraybuffer" });
  return openPptxDeck(await JSZip.loadAsync(bytes));
}

const pageOf = async (
  slide: TestSlide,
  size?: { readonly cx: number; readonly cy: number },
  pictures: ReadonlyMap<string, string | null> = new Map(),
) => {
  const deck = await deckOf([slide], size);
  const read = await deck.read(0);
  const fonts = new Map<string, string>();
  const body = pptxSlidePage(read, deck.frame, pictures, fonts);
  const doc = new DOMParser().parseFromString(body, "text/html");
  const section = doc.querySelector("body > section");
  if (!(section instanceof HTMLElement)) throw new Error("No section");
  const named = (name: string) => {
    const el = section.querySelector(`:scope > [data-tj-name="${name}"]`);
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) throw new Error(`No ${name}`);
    return el;
  };
  return { read, body, doc, section, named, fonts };
};

describe("pptxSlidePage", () => {
  it("places a text box on the 1920x1080 slide and sizes its text from points", async () => {
    const { named, fonts } = await pageOf({
      tree: textBox(
        5,
        "TextBox 4",
        xfrm(1_219_200, 685_800, 6_096_000, 1_371_600),
        `<a:p><a:r><a:rPr lang="en-US" sz="2400"/><a:t>Hello</a:t></a:r></a:p>`,
      ),
    });
    const box = named("TextBox 4");
    expect(box.style.left).toBe("192px");
    expect(box.style.top).toBe("108px");
    expect(box.style.width).toBe("960px");
    expect(box.style.height).toBe("216px");
    expect(box.style.fontSize).toBe("48px");
    expect(box.textContent).toBe("Hello");
    // The theme's body font, Calibri, is not one the editor offers.
    expect(box.style.fontFamily).toContain("Inter");
    expect(fonts.get("Calibri")).toBe("Inter");
  });

  it("sets text in its box as PowerPoint does: no stray paragraph margins, the file's anchor and insets", async () => {
    const title = (anchor: string) =>
      textBox(
        2,
        "Title",
        xfrm(0, 0, 6_096_000, 1_000_000),
        `<a:p><a:r><a:rPr lang="en-US" sz="4400"/><a:t>Quarterly plan</a:t></a:r></a:p>`,
      ).replace(
        "<a:bodyPr/>",
        `<a:bodyPr anchor="${anchor}" lIns="0" tIns="91440" rIns="0" bIns="182880"/>`,
      );
    for (const [anchor, place] of [
      ["t", "flex-start"],
      ["ctr", "center"],
      ["b", "flex-end"],
    ] as const) {
      const { doc, section, named } = await pageOf({ tree: title(anchor) });
      const box = named("Title");
      expect(box.style.justifyContent).toBe(place);
      expect(box.style.padding).toBe("14.4px 0px 28.8px");
      // Drawn on a slide-sized page, the text stays inside its box.
      const shown = document.createElement("div");
      shown.innerHTML = `${doc.head.querySelector("style")?.outerHTML ?? ""}${section.outerHTML}`;
      document.body.append(shown);
      try {
        const drawn = shown.querySelector<HTMLElement>('[data-tj-name="Title"]');
        const words = drawn?.querySelector("p");
        if (drawn === null || words === null || words === undefined) throw new Error("No title");
        expect(getComputedStyle(words).marginTop).toBe("0px");
        expect(getComputedStyle(words).marginBottom).toBe("0px");
        expect(drawn.scrollHeight).toBeLessThanOrEqual(drawn.clientHeight);
        const inner = drawn.getBoundingClientRect();
        const text = words.getBoundingClientRect();
        if (anchor === "t") expect(text.top - inner.top).toBeCloseTo(14.4, 0);
        if (anchor === "b") expect(inner.bottom - text.bottom).toBeCloseTo(28.8, 0);
      } finally {
        shown.remove();
      }
    }
  });

  it("keeps runs' bold, italic, underline and colour, bullet levels, numbering, and safe links only", async () => {
    const { named } = await pageOf({
      rels: [
        ["rId5", "hyperlink", "https://example.com/plan", true],
        ["rId6", "hyperlink", "javascript:alert(1)", true],
      ],
      tree: textBox(
        5,
        "Body",
        xfrm(0, 0, 6_096_000, 3_000_000),
        [
          `<a:p><a:pPr algn="ctr"/><a:r><a:rPr b="1"/><a:t>Bold </a:t></a:r><a:r><a:rPr i="1" u="sng"><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></a:rPr><a:t>green</a:t></a:r></a:p>`,
          `<a:p><a:pPr marL="342900" indent="-342900"><a:buChar char="•"/></a:pPr><a:r><a:t>First point</a:t></a:r></a:p>`,
          `<a:p><a:pPr lvl="1" marL="742950" indent="-285750"><a:buFont typeface="Wingdings"/><a:buChar char="§"/></a:pPr><a:r><a:t>Inner point</a:t></a:r></a:p>`,
          `<a:p><a:pPr marL="342900"><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>Step one</a:t></a:r></a:p>`,
          `<a:p><a:pPr marL="342900"><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>Step two</a:t></a:r></a:p>`,
          `<a:p><a:r><a:rPr><a:hlinkClick r:id="rId5"/></a:rPr><a:t>Plan</a:t></a:r><a:r><a:rPr><a:hlinkClick r:id="rId6"/></a:rPr><a:t>Trap</a:t></a:r></a:p>`,
        ].join(""),
      ),
    });
    const box = named("Body");
    const first = box.querySelector("p");
    expect(first?.style.textAlign).toBe("center");
    const spans = Array.from(first?.querySelectorAll("span") ?? []);
    expect(spans.find((span) => span.textContent === "Bold ")?.style.fontWeight).toBe("700");
    const green = spans.find((span) => span.textContent === "green");
    expect(green?.style.fontStyle).toBe("italic");
    expect(green?.style.textDecoration).toContain("underline");
    expect(green?.style.color).toBe("rgb(0, 255, 0)");
    const items = Array.from(box.querySelectorAll("li"));
    expect(items.map((li) => li.textContent)).toEqual([
      "First point",
      "Inner point",
      "Step one",
      "Step two",
    ]);
    expect(items.map((li) => li.style.listStyleType)).toEqual(['"• "', '"▪ "', '"1. "', '"2. "']);
    expect(parseFloat(items[1]!.style.marginLeft)).toBeGreaterThan(
      parseFloat(items[0]!.style.marginLeft),
    );
    const links = Array.from(box.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["https://example.com/plan"]);
    expect(box.textContent).toContain("Trap");
  });

  it("resolves a placeholder's place, size and colour through its layout, master and theme", async () => {
    const { named, section, read } = await pageOf({
      tree: `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>Quarterly plan</a:t></a:r></a:p></p:txBody></p:sp>`,
    });
    const title = named("Title 1");
    // From the layout's placeholder: 1219200 EMU is 192px on a 13.33-inch slide.
    expect(title.style.left).toBe("192px");
    expect(title.style.top).toBe("96px");
    // The master's title style: 44pt, bold, centred, tx1 mapped to dk2 in the theme.
    expect(title.style.fontSize).toBe("88px");
    expect(title.style.fontWeight).toBe("700");
    expect(title.style.color).toBe("rgb(31, 56, 100)");
    expect(title.querySelector("p")?.style.textAlign).toBe("center");
    // The major font, Georgia, becomes the editor's serif.
    expect(title.style.fontFamily).toContain("Source Serif 4");
    expect(read.title).toBe("Quarterly plan");
    // The master's own shapes show, its colour darkened by lumMod; its background is bg2.
    expect(named("Logo bar").style.background).toContain("rgb(128, 0, 0)");
    expect(section.style.background).toContain("rgb(238, 236, 225)");
  });

  it("keeps speaker notes, and a hidden slide is skipped when presenting", async () => {
    const { section, doc, read } = await pageOf({
      tree: "",
      hidden: true,
      notes: "Say hello\nThen the numbers",
    });
    expect(section.hasAttribute("data-tj-skip")).toBe(true);
    expect(read.notes).toBe("Say hello\nThen the numbers");
    expect(doc.querySelector('meta[name="tinkjam-notes"]')?.getAttribute("content")).toBe(
      "Say hello\nThen the numbers",
    );
  });

  it("turns a PowerPoint table into a slide table", async () => {
    const cell = (text: string) =>
      `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1400"/><a:t>${text}</a:t></a:r></a:p></a:txBody></a:tc>`;
    const { named } = await pageOf({
      tree: `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table 3"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="609600" y="1524000"/><a:ext cx="6096000" cy="740000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid><a:gridCol w="4064000"/><a:gridCol w="2032000"/></a:tblGrid><a:tr h="370000">${cell("Team")}${cell("Score")}</a:tr><a:tr h="370000">${cell("Design &amp; &lt;b&gt;")}${cell("12")}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
    });
    const table = named("Table 3");
    expect(table.tagName).toBe("TABLE");
    expect(table.classList.contains("tj-tb")).toBe(true);
    expect(table.style.left).toBe("96px");
    expect(table.style.width).toBe("960px");
    expect(Array.from(table.querySelectorAll("th"), (th) => th.textContent)).toEqual([
      "Team",
      "Score",
    ]);
    expect(Array.from(table.querySelectorAll("td"), (td) => td.textContent)).toEqual([
      "Design & <b>",
      "12",
    ]);
    expect(table.querySelector("td b")).toBeNull();
    expect(Array.from(table.querySelectorAll("col"), (col) => col.style.width)).toEqual([
      "66.7%",
      "33.3%",
    ]);
  });

  it("centres a 4:3 deck with bars at the sides instead of stretching it", async () => {
    const { named } = await pageOf(
      {
        tree: `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Panel"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 0, 9_144_000, 6_858_000)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFCC00"/></a:solidFill></p:spPr></p:sp>`,
      },
      { cx: 9_144_000, cy: 6_858_000 },
    );
    const panel = named("Panel");
    expect(panel.style.left).toBe("240px");
    expect(panel.style.top).toBe("0px");
    expect(panel.style.width).toBe("1440px");
    expect(panel.style.height).toBe("1080px");
  });

  it("shows what it cannot bring in as labelled boxes, and pictures by their board address", async () => {
    const { section, read, body } = await pageOf(
      {
        rels: [
          ["rId7", "image", "../media/image1.png"],
          ["rId8", "chart", "../charts/chart1.xml"],
        ],
        tree: [
          `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Chart 3"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="6096000" cy="3429000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId8"/></a:graphicData></a:graphic></p:graphicFrame>`,
          `<p:sp><p:nvSpPr><p:cNvPr id="5" name="Star"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(6_096_000, 0, 1_000_000, 1_000_000)}<a:prstGeom prst="star5"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="00B0F0"/></a:solidFill></p:spPr></p:sp>`,
          `<p:pic><p:nvPicPr><p:cNvPr id="6" name="Photo" descr="Team photo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId7"/><a:srcRect l="25000" r="25000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(0, 3_429_000, 3_048_000, 1_714_500)}</p:spPr></p:pic>`,
          `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="7" name="Arrow"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(6_096_000, 3_429_000, 3_048_000, 0)}<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="38100"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`,
        ].join(""),
      },
      undefined,
      new Map([["ppt/media/image1.png", "https://boards.tinkjam.com/api/boards/pictures/s/p"]]),
    );
    expect(read.simplified).toEqual(expect.arrayContaining(["chart", "shape"]));
    expect(read.media).toEqual(["ppt/media/image1.png"]);
    const labels = Array.from(section.children, (el) => el.textContent);
    expect(labels).toEqual(expect.arrayContaining(["Chart", "Shape"]));
    const picture = section.querySelector("img");
    expect(picture?.getAttribute("src")).toBe("https://boards.tinkjam.com/api/boards/pictures/s/p");
    expect(picture?.getAttribute("alt")).toBe("Team photo");
    // Cropped in the file: the whole picture in a box the editor can crop again.
    expect(picture?.parentElement?.getAttribute("data-tj-crop")).toBe("0.25 0 0.5 1");
    expect(picture?.style.left).toBe("-50%");
    expect(picture?.style.width).toBe("200%");
    // The editor sees every part as one it can select and change, the master's bar first.
    expect(slideLayersOf(body).map((layer) => layer.kind)).toEqual([
      "shape",
      "text",
      "text",
      "image",
      "line",
    ]);
    const arrow = section.querySelector("svg[data-tj-line]");
    expect(arrow?.querySelector("[data-tj-tip]")).not.toBeNull();
  });

  it("writes nothing from the file as markup, styles or addresses", async () => {
    const { section, doc, body } = await pageOf(
      {
        rels: [["rId7", "image", "../media/image1.png"]],
        tree: [
          textBox(
            5,
            "Evil&quot; onmouseover=&quot;alert(1)",
            xfrm(0, 0, 6_096_000, 1_000_000),
            `<a:p><a:r><a:rPr><a:solidFill><a:srgbClr val="red;background:url(https://x.test/a)"/></a:solidFill><a:latin typeface="x;background:url(https://x.test/b)"/></a:rPr><a:t>&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(2)&gt;</a:t></a:r></a:p>`,
          ),
          `<p:pic><p:nvPicPr><p:cNvPr id="6" name="Photo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId7"/></p:blipFill><p:spPr>${xfrm(0, 3_429_000, 3_048_000, 1_714_500)}</p:spPr></p:pic>`,
        ].join(""),
      },
      undefined,
      new Map([["ppt/media/image1.png", "javascript:alert(3)"]]),
    );
    expect(doc.querySelector("script")).toBeNull();
    expect(section.querySelector("[onmouseover], [onerror]")).toBeNull();
    expect(section.querySelector("img")).toBeNull();
    expect(body).not.toContain("x.test");
    expect(body).not.toContain("javascript:");
    expect(section.textContent).toContain("<script>alert(1)</script>");
  });
});

describe("pptxNumberLabel", () => {
  it("writes numbers as PowerPoint's schemes do", () => {
    expect(
      [
        ["arabicPeriod", 3],
        ["arabicParenR", 2],
        ["alphaLcPeriod", 28],
        ["alphaUcParenBoth", 1],
        ["romanUcPeriod", 14],
      ].map(([scheme, value]) => pptxNumberLabel(scheme as string, value as number)),
    ).toEqual(["3.", "2)", "ab.", "(A)", "XIV."]);
  });
});

describe("slideImportFit", () => {
  it("takes slides in order while the board has room for both their number and their size", () => {
    const bodies = ["a".repeat(40), "b".repeat(40), "c".repeat(40)];
    expect(slideImportFit(bodies, { slides: 200, characters: 1_000 })).toBe(3);
    expect(slideImportFit(bodies, { slides: 2, characters: 1_000 })).toBe(2);
    expect(slideImportFit(bodies, { slides: 200, characters: 100 })).toBe(2);
    expect(slideImportFit(bodies, { slides: 0, characters: 1_000 })).toBe(0);
  });
});

describe("pdfSlidePage", () => {
  it("centres a portrait page as large as fits, with its text in the notes", () => {
    const { notes, cut } = pdfPageNotes("  Plan   for Q4 \r\n\n\n\nRevenue\u0007 up ");
    expect(notes).toBe("Plan for Q4\n\nRevenue up");
    expect(cut).toBe(false);
    expect(pdfPageNotes("x".repeat(3_000)).cut).toBe(true);
    const body = pdfSlidePage(
      2,
      "https://boards.tinkjam.com/p/1",
      { width: 1240, height: 1754 },
      notes,
    );
    const doc = new DOMParser().parseFromString(body, "text/html");
    const image = doc.querySelector("section > img");
    expect(image?.getAttribute("style")).toContain("left:578px;top:0px;width:764px;height:1080px");
    expect(doc.querySelector('meta[name="tinkjam-notes"]')?.getAttribute("content")).toBe(notes);
    expect(doc.title).toBe("Plan for Q4");
  });
});

describe("runSlideImport", () => {
  const photo = `<p:pic><p:nvPicPr><p:cNvPr id="6" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId7"/></p:blipFill><p:spPr>${xfrm(0, 0, 1_000_000, 1_000_000)}</p:spPr></p:pic>`;
  const fileOf = async (count: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 4;
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    const slides = Array.from({ length: count }, () => ({
      tree: photo,
      rels: [["rId7", "image", "../media/image1.png"]] as const,
    }));
    const zip = zipOf(slides, undefined, new Uint8Array(await png!.arrayBuffer()));
    return new File([await zip.generateAsync({ type: "blob" })], "Q4 plan.pptx");
  };

  it("keeps a picture used on every slide once, and brings in only what the board has room for", async () => {
    const kept: Blob[] = [];
    const done: number[] = [];
    const result = await runSlideImport(await fileOf(3), {
      upload: async (image) => {
        kept.push(image);
        return { src: `https://boards.tinkjam.com/api/boards/pictures/s/p${kept.length}` };
      },
      room: { slides: 2, characters: 1_000_000 },
      signal: new AbortController().signal,
      onProgress: (progress) => done.push(progress.done),
    });
    if (result.kind !== "done") throw new Error(result.kind);
    expect(result.name).toBe("Q4 plan");
    expect(result.inFile).toBe(3);
    expect(result.pages).toHaveLength(2);
    expect(kept).toHaveLength(1);
    expect(result.pages.every((page) => page.includes("/pictures/s/p1"))).toBe(true);
    expect(done.at(-1)).toBe(2);
  });

  it("stops when cancelled, and says plainly what it cannot read", async () => {
    const controller = new AbortController();
    controller.abort();
    const options = {
      upload: undefined,
      room: { slides: 200, characters: 1_000_000 },
      signal: controller.signal,
      onProgress: () => {},
    };
    expect((await runSlideImport(await fileOf(1), options)).kind).toBe("cancelled");
    const live = { ...options, signal: new AbortController().signal };
    const locked = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])], "Old.pptx");
    expect(await runSlideImport(locked, live)).toEqual({
      kind: "failed",
      message: expect.stringContaining("password"),
    });
    const pdf = new File(["%PDF-1.7"], "Pages.pdf", { type: "application/pdf" });
    expect(await runSlideImport(pdf, live)).toEqual({
      kind: "failed",
      message: expect.stringContaining("PDF pages come in as pictures"),
    });
  });
});
