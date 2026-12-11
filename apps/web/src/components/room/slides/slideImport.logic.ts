import { BOARD_SLIDE_HEIGHT, BOARD_SLIDE_WIDTH } from "@t3tools/shared/roomSlides";

import { SLIDE_NOTES_MAX_LENGTH } from "./slideMotion.logic";
import { slideImageAddress } from "./slideEdit.logic";
import { slideThemeHead } from "./slideTheme.logic";
import type { PptxSimplified } from "./slideImportPptx.logic";

/** The kinds of file a deck can be brought in from. */
export type SlideImportKind = "pptx" | "pdf";

/** The most a file may be: past it, a browser tab runs short of memory reading it. */
export const SLIDE_IMPORT_MAX_BYTES = 300 * 1024 * 1024;

export const SLIDE_IMPORT_ACCEPT =
  ".pptx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation";

const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** What kind of deck a file is, by its name or type; null for anything else. */
export function slideImportKindOf(file: {
  readonly name: string;
  readonly type: string;
}): SlideImportKind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pptx") || file.type === PPTX_TYPE) return "pptx";
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  return null;
}

/**
 * Whether something being dragged over the board may be a deck to bring in. A computer that does
 * not know PowerPoint files gives them no type while they are dragged, so those count too.
 */
export function draggingDeck(data: DataTransfer | null): boolean {
  if (data === null) return false;
  return Array.from(data.items).some(
    (item) =>
      item.kind === "file" &&
      (item.type === PPTX_TYPE || item.type === "application/pdf" || item.type === ""),
  );
}

/** The first deck file among files someone dropped, or null. */
export function deckFileOf(data: DataTransfer | null): File | null {
  if (data === null) return null;
  return Array.from(data.files).find((file) => slideImportKindOf(file) !== null) ?? null;
}

/** The section's name for a deck from this file: its name without the extension. */
export function slideImportName(fileName: string): string {
  const base = fileName
    .replace(/\.(pptx|pdf)$/i, "")
    .replace(/[^\P{Cc}]/gu, "")
    .trim();
  return (base === "" ? "Slides" : base).slice(0, 120);
}

/** How many of `bodies` fit in the room left, in order: the rest do not come in. */
export function slideImportFit(
  bodies: ReadonlyArray<string>,
  room: { readonly slides: number; readonly characters: number },
): number {
  let left = room.characters;
  let count = 0;
  for (const body of bodies) {
    if (count >= room.slides || body.length > left) break;
    left -= body.length;
    count++;
  }
  return count;
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
const attr = (value: string) => escapeHtml(value).replace(/\n/g, "&#10;");

/** A PDF page's text as speaker notes: tidied, and cut to what notes hold. */
export function pdfPageNotes(text: string): { readonly notes: string; readonly cut: boolean } {
  const tidy = text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return {
    notes: tidy.slice(0, SLIDE_NOTES_MAX_LENGTH),
    cut: tidy.length > SLIDE_NOTES_MAX_LENGTH,
  };
}

/** One PDF page as a slide: its picture centred, as large as fits, and its text in the notes. */
export function pdfSlidePage(
  page: number,
  src: string | null,
  size: { readonly width: number; readonly height: number },
  notes: string,
): string {
  const scale = Math.min(BOARD_SLIDE_WIDTH / size.width, BOARD_SLIDE_HEIGHT / size.height);
  const width = Math.round(size.width * scale);
  const height = Math.round(size.height * scale);
  const left = Math.round((BOARD_SLIDE_WIDTH - width) / 2);
  const top = Math.round((BOARD_SLIDE_HEIGHT - height) / 2);
  const url = src === null ? null : slideImageAddress(src);
  const firstLine =
    notes
      .split("\n")
      .find((line) => line.trim() !== "")
      ?.trim() ?? "";
  const title = (firstLine === "" ? `Page ${page}` : firstLine).slice(0, 120);
  const picture =
    url === null
      ? `<div data-tj-name="Page ${page} (not brought in)" style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;margin:0;box-sizing:border-box;display:grid;place-items:center;background:#f4f4f5;border:3px dashed #a1a1aa;color:#52525b;font:500 32px/1.3 Inter,Arial,sans-serif">Page ${page}</div>`
      : `<img data-tj-name="Page ${page}" src="${attr(url)}" alt="" style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;margin:0;object-fit:fill">`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${escapeHtml(title)}</title>${notes === "" ? "" : `\n<meta name="tinkjam-notes" content="${attr(notes)}">`}
${slideThemeHead(undefined)}
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#ffffff}</style>
</head>
<body>
<section>
${picture}
</section>
</body>
</html>
`;
}

/** Where on the deck something was simplified. */
export type SlideImportNotes = ReadonlyMap<PptxSimplified | "pdf-notes-cut", ReadonlyArray<number>>;

const slidesList = (numbers: ReadonlyArray<number>) => {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const shown = sorted.slice(0, 12).join(", ");
  const more = sorted.length > 12 ? ` and ${sorted.length - 12} more` : "";
  return `${sorted.length === 1 ? "slide" : "slides"} ${shown}${more}`;
};

const SAID: Readonly<Record<PptxSimplified | "pdf-notes-cut", string>> = {
  chart: "Charts are shown as labelled boxes",
  smartart: "SmartArt diagrams are shown as labelled boxes",
  video: "Videos came in as their first picture, without sound or motion",
  sound: "Sounds were left out",
  object: "Embedded objects are shown as labelled boxes",
  shape: "Special shapes are shown as plain boxes",
  wordart: "Text effects were dropped; the text is plain",
  picture: "Some pictures could not be kept and are shown as labelled boxes",
  "linked-picture": "Pictures linked from outside the file are shown as labelled boxes",
  "notes-cut": `Speaker notes longer than ${SLIDE_NOTES_MAX_LENGTH.toLocaleString("en")} characters were cut short`,
  "too-big": "Slides with too much on them came in as a labelled box",
  unreadable: "Slides Tinkjam could not read came in as a labelled box",
  "pdf-notes-cut": `Page text longer than ${SLIDE_NOTES_MAX_LENGTH.toLocaleString("en")} characters was cut short in the notes`,
};

/** What was simplified, one plain line per kind, naming the slides. */
export function slideImportSummary(
  notes: SlideImportNotes,
  fonts: ReadonlyMap<string, string>,
): ReadonlyArray<string> {
  const lines: string[] = [];
  for (const [kind, numbers] of notes) {
    if (numbers.length > 0) lines.push(`${SAID[kind]}: ${slidesList(numbers)}.`);
  }
  if (fonts.size > 0) {
    const swaps = Array.from(fonts, ([from, to]) => `${from} became ${to}`);
    const shown = swaps.slice(0, 6).join(", ");
    lines.push(
      `Fonts Tinkjam does not have were swapped: ${shown}${swaps.length > 6 ? `, and ${swaps.length - 6} more` : ""}.`,
    );
  }
  return lines;
}
