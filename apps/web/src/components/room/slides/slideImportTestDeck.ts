import JSZip from "jszip";

// A small .pptx built in the test, for the import's tests: no binary fixtures in the repo.

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const rels = (entries: ReadonlyArray<readonly [string, string, string, boolean?]>) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries
    .map(
      ([id, type, target, external]) =>
        `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${external === true ? ' TargetMode="External"' : ""}/>`,
    )
    .join("")}</Relationships>`;

export const xfrm = (x: number, y: number, cx: number, cy: number) =>
  `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`;

/** A text box shape with these paragraphs. */
export const textBox = (id: number, name: string, box: string, paragraphs: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${box}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;

export interface TestSlide {
  readonly tree: string;
  readonly rels?: ReadonlyArray<readonly [string, string, string, boolean?]>;
  readonly notes?: string;
  readonly hidden?: boolean;
}

/** A small but whole .pptx: one theme, master and layout, and these slides. */
export function zipOf(
  slides: ReadonlyArray<TestSlide>,
  size: { readonly cx: number; readonly cy: number } = { cx: 12_192_000, cy: 6_858_000 },
  picture: Uint8Array = new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
): JSZip {
  const zip = new JSZip();
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst>${slides
      .map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 10}"/>`)
      .join(
        "",
      )}</p:sldIdLst><p:sldSz cx="${size.cx}" cy="${size.cy}"/><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr><a:lvl2pPr marL="457200"><a:defRPr sz="1600"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl2pPr></p:defaultTextStyle></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    rels(slides.map((_, index) => [`rId${index + 10}`, "slide", `slides/slide${index + 1}.xml`])),
  );
  zip.file(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0"?><a:theme ${NS} name="T"><a:themeElements><a:clrScheme name="C"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F3864"/></a:dk2><a:lt2><a:srgbClr val="EEECE1"/></a:lt2><a:accent1><a:srgbClr val="FF0000"/></a:accent1><a:accent2><a:srgbClr val="00B050"/></a:accent2></a:clrScheme><a:fontScheme name="F"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`,
  );
  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0"?><p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg2"/></a:solidFill></p:bgPr></p:bg><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title Placeholder"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(609_600, 365_125, 10_972_800, 1_325_563)}</p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Logo bar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 6_705_600, 12_192_000, 152_400)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/></a:schemeClr></a:solidFill></p:spPr></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk2" bg2="lt2" tx2="dk1" accent1="accent1" accent2="accent2"/><p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4400" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr marL="228600" indent="-228600"><a:buChar char="•"/><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle></p:txStyles></p:sldMaster>`,
  );
  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    rels([["rId1", "theme", "../theme/theme1.xml"]]),
  );
  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0"?><p:sldLayout ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(1_219_200, 609_600, 9_753_600, 1_219_200)}</p:spPr></p:sp></p:spTree></p:cSld></p:sldLayout>`,
  );
  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]),
  );
  slides.forEach((slide, index) => {
    const number = index + 1;
    zip.file(
      `ppt/slides/slide${number}.xml`,
      `<?xml version="1.0"?><p:sld ${NS}${slide.hidden === true ? ' show="0"' : ""}><p:cSld><p:spTree>${slide.tree}</p:spTree></p:cSld></p:sld>`,
    );
    const slideRels: Array<readonly [string, string, string, boolean?]> = [
      ["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
      ...(slide.rels ?? []),
    ];
    if (slide.notes !== undefined) {
      slideRels.push(["rIdN", "notesSlide", `../notesSlides/notesSlide${number}.xml`]);
      zip.file(
        `ppt/notesSlides/notesSlide${number}.xml`,
        `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${slide.notes
          .split("\n")
          .map((line) => `<a:p><a:r><a:t>${line}</a:t></a:r></a:p>`)
          .join("")}</p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
      );
    }
    zip.file(`ppt/slides/_rels/slide${number}.xml.rels`, rels(slideRels));
  });
  zip.file("ppt/media/image1.png", picture);
  return zip;
}
