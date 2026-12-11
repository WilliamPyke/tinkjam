import { XMLValidator } from "fast-xml-parser";
import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import { type SlidePptxSlide, slidePptxFile, slidePptxParts } from "./slidePptx";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const slide = (
  title: string,
  notes: string,
  picture: Uint8Array | null = JPEG,
): SlidePptxSlide => ({
  picture,
  title,
  text: `${title} words`,
  notes,
});
const created = new Date("2026-11-30T12:00:00.000Z");

describe("slidePptxParts", () => {
  it("lists every slide in order, each with its notes and picture, and only valid XML", () => {
    const parts = slidePptxParts({
      title: "Q4 <plan> & more",
      slides: [
        slide("One", "Say hello\n\nThen the <numbers> & \u0007more"),
        slide("Two", ""),
        slide("Three", "Last", null),
      ],
      created,
    });
    for (const [path, content] of parts) {
      if (typeof content === "string") expect(XMLValidator.validate(content), path).toBe(true);
    }
    const presentation = parts.get("ppt/presentation.xml") as string;
    expect(
      Array.from(presentation.matchAll(/<p:sldId id="(\d+)" r:id="(rId\d+)"\/>/g), (m) => [
        m[1],
        m[2],
      ]),
    ).toEqual([
      ["256", "rId10"],
      ["257", "rId11"],
      ["258", "rId12"],
    ]);
    const rels = parts.get("ppt/_rels/presentation.xml.rels") as string;
    expect(rels).toContain(
      'Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"',
    );
    expect(rels).toContain(
      'Id="rId12" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"',
    );

    const types = parts.get("[Content_Types].xml") as string;
    for (const n of [1, 2, 3]) {
      expect(types).toContain(`PartName="/ppt/slides/slide${n}.xml"`);
      expect(types).toContain(`PartName="/ppt/notesSlides/notesSlide${n}.xml"`);
      expect(parts.get(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`)).toContain(
        `Target="../slides/slide${n}.xml"`,
      );
    }

    expect(parts.get("ppt/media/image1.jpeg")).toBe(JPEG);
    expect(parts.get("ppt/slides/slide1.xml")).toContain('<a:blip r:embed="rId2"/>');
    expect(parts.get("ppt/slides/slide1.xml")).toContain('descr="One words"');
    expect(parts.get("ppt/slides/_rels/slide1.xml.rels")).toContain(
      'Target="../media/image1.jpeg"',
    );
    // A slide that could not be pictured carries its title as text, and no picture.
    expect(parts.has("ppt/media/image3.jpeg")).toBe(false);
    expect(parts.get("ppt/slides/_rels/slide3.xml.rels")).not.toContain("image");
    expect(parts.get("ppt/slides/slide3.xml")).toContain("<a:t>Three</a:t>");

    const notes = parts.get("ppt/notesSlides/notesSlide1.xml") as string;
    expect(Array.from(notes.matchAll(/<a:t>(.*?)<\/a:t>/g), (m) => m[1])).toEqual([
      "Say hello",
      "Then the &lt;numbers&gt; &amp; more",
    ]);
    expect(parts.get("docProps/core.xml")).toContain(
      "<dc:title>Q4 &lt;plan&gt; &amp; more</dc:title>",
    );
  });
});

describe("slidePptxFile", () => {
  it("zips every part, the content types first", async () => {
    const input = { title: "Deck", slides: [slide("One", "First"), slide("Two", "")], created };
    const zip = await JSZip.loadAsync(await (await slidePptxFile(input)).arrayBuffer());
    const names = Object.keys(zip.files).filter((name) => !zip.files[name]!.dir);
    expect(names[0]).toBe("[Content_Types].xml");
    expect(names.toSorted()).toEqual(Array.from(slidePptxParts(input).keys()).toSorted());
    expect(await zip.file("ppt/media/image1.jpeg")!.async("uint8array")).toEqual(JPEG);
  });
});
