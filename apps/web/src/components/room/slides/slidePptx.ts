/** One slide of an exported deck: a picture of it as presented, its notes and its words. */
export interface SlidePptxSlide {
  /** A JPEG of the whole slide, or null when it could not be pictured. */
  readonly picture: Uint8Array | null;
  readonly title: string;
  /** The slide's words, for the picture's alt text. */
  readonly text: string;
  readonly notes: string;
}

// 13.333 x 7.5 inches, PowerPoint's own 16:9.
const SLIDE_CX = 12_192_000;
const SLIDE_CY = 6_858_000;
const NOTES_CX = 6_858_000;
const NOTES_CY = 9_144_000;
const ALT_TEXT_MAX = 2_000;

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CORE_REL =
  "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";
const CT = "application/vnd.openxmlformats-officedocument";

/** Leaves out what XML cannot hold: most control characters, and halves of broken pairs. */
const xmlSafe = (text: string) => {
  let out = "";
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (
      code === 0x9 ||
      code === 0xa ||
      code === 0xd ||
      (code >= 0x20 && code < 0xd800) ||
      (code >= 0xe000 && code < 0xfffe) ||
      code >= 0x10000
    ) {
      out += character;
    }
  }
  return out;
};

const xmlText = (text: string) =>
  xmlSafe(text).replace(
    /[&<>"]/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character] ?? character,
  );

const relationships = (
  items: ReadonlyArray<{ readonly id: string; readonly type: string; readonly target: string }>,
) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(
      (item) =>
        `<Relationship Id="${item.id}" Type="${item.type.includes("://") ? item.type : `${REL}/${item.type}`}" Target="${item.target}"/>`,
    )
    .join("")}</Relationships>`;

const GROUP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const CLR_MAP =
  'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';
const MASTER_MAPPING = "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>";

const paragraphs = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line === ""
        ? '<a:p><a:endParaRPr lang="en-US" dirty="0"/></a:p>'
        : `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${xmlText(line)}</a:t></a:r></a:p>`,
    )
    .join("");

const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Tinkjam"><a:themeElements><a:clrScheme name="Tinkjam"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="17141C"/></a:dk2><a:lt2><a:srgbClr val="F4F4F5"/></a:lt2><a:accent1><a:srgbClr val="2F5BEA"/></a:accent1><a:accent2><a:srgbClr val="E8710A"/></a:accent2><a:accent3><a:srgbClr val="1E8E3E"/></a:accent3><a:accent4><a:srgbClr val="9334E6"/></a:accent4><a:accent5><a:srgbClr val="D93025"/></a:accent5><a:accent6><a:srgbClr val="12A4AF"/></a:accent6><a:hlink><a:srgbClr val="2F5BEA"/></a:hlink><a:folHlink><a:srgbClr val="7A4FD6"/></a:folHlink></a:clrScheme><a:fontScheme name="Tinkjam"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Tinkjam"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const MASTER = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}</p:spTree></p:cSld><p:clrMap ${CLR_MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;

const LAYOUT = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld>${MASTER_MAPPING}</p:sldLayout>`;

const NOTES_MASTER = `${XML}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="381000" y="685800"/><a:ext cx="6096000" cy="3429000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4343400"/><a:ext cx="5486400" cy="4114800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap ${CLR_MAP}/></p:notesMaster>`;

const slideXml = (slide: SlidePptxSlide, number: number) => {
  const name = `Slide ${number}`;
  const alt = xmlText((slide.text || slide.title).slice(0, ALT_TEXT_MAX));
  const shape =
    slide.picture === null
      ? `<p:sp><p:nvSpPr><p:cNvPr id="2" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="609600" y="609600"/><a:ext cx="10972800" cy="1371600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs(slide.title || name)}</p:txBody></p:sp>`
      : `<p:pic><p:nvPicPr><p:cNvPr id="2" name="${name}" descr="${alt}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${SLIDE_CX}" cy="${SLIDE_CY}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  return `${XML}<p:sld ${NS}><p:cSld><p:spTree>${GROUP}${shape}</p:spTree></p:cSld>${MASTER_MAPPING}</p:sld>`;
};

const notesXml = (notes: string) =>
  `${XML}<p:notes ${NS}><p:cSld><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs(notes)}</p:txBody></p:sp></p:spTree></p:cSld>${MASTER_MAPPING}</p:notes>`;

/**
 * The parts of a PowerPoint file for these slides, by path inside the package: one slide each,
 * in order, a picture filling it and its notes beside it. Zip them to have the file.
 */
export function slidePptxParts(input: {
  readonly title: string;
  readonly slides: ReadonlyArray<SlidePptxSlide>;
  readonly created: Date;
}): Map<string, string | Uint8Array> {
  const parts = new Map<string, string | Uint8Array>();
  const numbers = input.slides.map((_, index) => index + 1);
  const overrides = [
    ["/ppt/presentation.xml", `${CT}.presentationml.presentation.main+xml`],
    ["/ppt/slideMasters/slideMaster1.xml", `${CT}.presentationml.slideMaster+xml`],
    ["/ppt/slideLayouts/slideLayout1.xml", `${CT}.presentationml.slideLayout+xml`],
    ["/ppt/notesMasters/notesMaster1.xml", `${CT}.presentationml.notesMaster+xml`],
    ["/ppt/theme/theme1.xml", `${CT}.theme+xml`],
    ["/ppt/theme/theme2.xml", `${CT}.theme+xml`],
    ["/ppt/presProps.xml", `${CT}.presentationml.presProps+xml`],
    ["/ppt/viewProps.xml", `${CT}.presentationml.viewProps+xml`],
    ["/ppt/tableStyles.xml", `${CT}.presentationml.tableStyles+xml`],
    ["/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml"],
    ...numbers.flatMap((n) => [
      [`/ppt/slides/slide${n}.xml`, `${CT}.presentationml.slide+xml`],
      [`/ppt/notesSlides/notesSlide${n}.xml`, `${CT}.presentationml.notesSlide+xml`],
    ]),
  ];
  parts.set(
    "[Content_Types].xml",
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/>${overrides
      .map(([path, type]) => `<Override PartName="${path}" ContentType="${type}"/>`)
      .join("")}</Types>`,
  );
  parts.set(
    "_rels/.rels",
    relationships([
      { id: "rId1", type: "officeDocument", target: "ppt/presentation.xml" },
      { id: "rId2", type: CORE_REL, target: "docProps/core.xml" },
    ]),
  );
  parts.set(
    "docProps/core.xml",
    `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(input.title)}</dc:title><dc:creator>Tinkjam</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${input.created.toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>`,
  );
  parts.set(
    "ppt/presentation.xml",
    `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>${
      numbers.length === 0
        ? ""
        : `<p:sldIdLst>${numbers.map((n) => `<p:sldId id="${255 + n}" r:id="rId${9 + n}"/>`).join("")}</p:sldIdLst>`
    }<p:sldSz cx="${SLIDE_CX}" cy="${SLIDE_CY}"/><p:notesSz cx="${NOTES_CX}" cy="${NOTES_CY}"/></p:presentation>`,
  );
  parts.set(
    "ppt/_rels/presentation.xml.rels",
    relationships([
      { id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" },
      { id: "rId2", type: "notesMaster", target: "notesMasters/notesMaster1.xml" },
      { id: "rId3", type: "presProps", target: "presProps.xml" },
      { id: "rId4", type: "viewProps", target: "viewProps.xml" },
      { id: "rId5", type: "theme", target: "theme/theme1.xml" },
      { id: "rId6", type: "tableStyles", target: "tableStyles.xml" },
      ...numbers.map((n) => ({ id: `rId${9 + n}`, type: "slide", target: `slides/slide${n}.xml` })),
    ]),
  );
  parts.set("ppt/presProps.xml", `${XML}<p:presentationPr ${NS}/>`);
  parts.set(
    "ppt/viewProps.xml",
    `${XML}<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`,
  );
  parts.set(
    "ppt/tableStyles.xml",
    `${XML}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
  );
  parts.set("ppt/theme/theme1.xml", THEME);
  parts.set("ppt/theme/theme2.xml", THEME);
  parts.set("ppt/slideMasters/slideMaster1.xml", MASTER);
  parts.set(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    relationships([
      { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
      { id: "rId2", type: "theme", target: "../theme/theme1.xml" },
    ]),
  );
  parts.set("ppt/slideLayouts/slideLayout1.xml", LAYOUT);
  parts.set(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    relationships([
      { id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" },
    ]),
  );
  parts.set("ppt/notesMasters/notesMaster1.xml", NOTES_MASTER);
  parts.set(
    "ppt/notesMasters/_rels/notesMaster1.xml.rels",
    relationships([{ id: "rId1", type: "theme", target: "../theme/theme2.xml" }]),
  );
  input.slides.forEach((slide, index) => {
    const n = index + 1;
    parts.set(`ppt/slides/slide${n}.xml`, slideXml(slide, n));
    parts.set(
      `ppt/slides/_rels/slide${n}.xml.rels`,
      relationships([
        { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
        ...(slide.picture === null
          ? []
          : [{ id: "rId2", type: "image", target: `../media/image${n}.jpeg` }]),
        { id: "rId3", type: "notesSlide", target: `../notesSlides/notesSlide${n}.xml` },
      ]),
    );
    if (slide.picture !== null) parts.set(`ppt/media/image${n}.jpeg`, slide.picture);
    parts.set(`ppt/notesSlides/notesSlide${n}.xml`, notesXml(slide.notes));
    parts.set(
      `ppt/notesSlides/_rels/notesSlide${n}.xml.rels`,
      relationships([
        { id: "rId1", type: "notesMaster", target: "../notesMasters/notesMaster1.xml" },
        { id: "rId2", type: "slide", target: `../slides/slide${n}.xml` },
      ]),
    );
  });
  return parts;
}

/** The PowerPoint file for these slides. Loads the zip writer only when asked. */
export async function slidePptxFile(input: Parameters<typeof slidePptxParts>[0]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const [path, content] of slidePptxParts(input)) {
    zip.file(path, content, { compression: path.endsWith(".jpeg") ? "STORE" : "DEFLATE" });
  }
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
