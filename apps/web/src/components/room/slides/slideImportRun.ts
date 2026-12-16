import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";

import {
  SLIDE_IMPORT_MAX_BYTES,
  pdfPageNotes,
  pdfSlidePage,
  slideImportFit,
  slideImportKindOf,
  slideImportName,
  slideImportSummary,
  type SlideImportNotes,
} from "./slideImport.logic";
import { prepareSlidePicture, type SlidePictureUpload } from "./slidePicture";

// Loaded only when someone brings a deck in: it pulls in the file readers.

export interface SlideImportProgress {
  /** Slides finished so far. */
  readonly done: number;
  /** Slides being brought in: the deck's, or fewer when the board has room for fewer. */
  readonly total: number;
  /** Slides in the file. */
  readonly inFile: number;
  /** Waiting before more images, which the board takes only so many of a minute. */
  readonly waiting: boolean;
}

type SlideImportResult =
  | {
      readonly kind: "done";
      readonly name: string;
      readonly pages: ReadonlyArray<string>;
      /** Slides in the file, some of which may not have fit. */
      readonly inFile: number;
      readonly summary: ReadonlyArray<string>;
    }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "cancelled" };

interface SlideImportOptions {
  readonly upload: SlidePictureUpload | undefined;
  readonly room: { readonly slides: number; readonly characters: number };
  readonly signal: AbortSignal;
  readonly onProgress: (progress: SlideImportProgress) => void;
}

const DAMAGED =
  "Tinkjam could not read this file. It may be damaged. Open it in PowerPoint, Keynote or Google Slides, save it again as .pptx or PDF, then try again.";
const LOCKED_PPTX =
  "This file is locked with a password, or saved in an older PowerPoint format. Remove the password and save it as .pptx, then try again.";
const LOCKED_PDF =
  "This PDF is locked with a password. Save a copy without the password, then try again.";
const TOO_BIG = "This file is too big to bring in. Use one under 300 MB.";
const NOT_A_DECK = "Tinkjam can bring in PowerPoint (.pptx) and PDF files.";
const NO_SLIDES = "This file has no slides in it.";
const PDF_NEEDS_PICTURES =
  "PDF pages come in as pictures, and this board cannot keep pictures because it runs on someone's computer. Use a PowerPoint file instead.";
const NO_PICTURES_HERE =
  "This board cannot keep pictures because it runs on someone's computer, so pictures are shown as labelled boxes.";

const checkAbort = (signal: AbortSignal) => signal.throwIfAborted();

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", stop, { once: true });
  });

/** The board takes 30 images a minute from one person; this keeps under that. */
const PICTURES_PER_MINUTE = 28;

/**
 * Keeps images with the board one at a time, paced to the board's limit. After three refusals in a
 * row it stops asking, and every image after that is left out.
 */
function pictureKeeper(
  upload: SlidePictureUpload,
  signal: AbortSignal,
  onWait: (waiting: boolean) => void,
) {
  const sent: number[] = [];
  let refusals = 0;
  let problem: string | null = null;
  const keep = async (image: Blob): Promise<string | null> => {
    if (refusals >= 3) return null;
    const ready = await prepareSlidePicture(image);
    checkAbort(signal);
    if ("problem" in ready) return null;
    const now = Date.now();
    while (sent.length > 0 && now - sent[0]! > 60_000) sent.shift();
    if (sent.length >= PICTURES_PER_MINUTE) {
      onWait(true);
      await pause(60_000 - (now - sent[0]!) + 500, signal);
      onWait(false);
      sent.shift();
    }
    sent.push(Date.now());
    const kept = await upload(ready.image);
    checkAbort(signal);
    if ("problem" in kept) {
      refusals++;
      problem ??= kept.problem;
      return null;
    }
    refusals = 0;
    return kept.src;
  };
  return { keep, problem: () => problem };
}

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jpe: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
};

const startsWith = (bytes: Uint8Array, expected: ReadonlyArray<number>) =>
  expected.every((byte, index) => bytes[index] === byte);

/** Brings a PowerPoint or PDF file in as slide pages, entirely in this browser. */
export async function runSlideImport(
  file: File,
  options: SlideImportOptions,
): Promise<SlideImportResult> {
  const kind = slideImportKindOf(file);
  if (kind === null) return { kind: "failed", message: NOT_A_DECK };
  if (file.size > SLIDE_IMPORT_MAX_BYTES) return { kind: "failed", message: TOO_BIG };
  if (kind === "pdf" && options.upload === undefined) {
    return { kind: "failed", message: PDF_NEEDS_PICTURES };
  }
  try {
    const bytes = await file.arrayBuffer();
    checkAbort(options.signal);
    return kind === "pptx"
      ? await importPptx(file.name, bytes, options)
      : await importPdf(file.name, bytes, options);
  } catch {
    if (options.signal.aborted) return { kind: "cancelled" };
    return { kind: "failed", message: DAMAGED };
  }
}

const addNote = (notes: Map<string, number[]>, kind: string, slide: number) => {
  const list = notes.get(kind) ?? [];
  list.push(slide);
  notes.set(kind, list);
};

async function importPptx(
  fileName: string,
  bytes: ArrayBuffer,
  options: SlideImportOptions,
): Promise<SlideImportResult> {
  const head = new Uint8Array(bytes.slice(0, 8));
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0])) return { kind: "failed", message: LOCKED_PPTX };
  if (!startsWith(head, [0x50, 0x4b])) return { kind: "failed", message: DAMAGED };
  const [{ default: JSZip }, pptx] = await Promise.all([
    import("jszip"),
    import("./slideImportPptx.logic"),
  ]);
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return { kind: "failed", message: DAMAGED };
  }
  checkAbort(options.signal);
  let deck: Awaited<ReturnType<typeof pptx.openPptxDeck>>;
  try {
    deck = await pptx.openPptxDeck(zip);
  } catch {
    return { kind: "failed", message: DAMAGED };
  }
  if (deck.count === 0) return { kind: "failed", message: NO_SLIDES };
  const total = Math.min(deck.count, Math.max(0, options.room.slides));
  const progress = { done: 0, total, inFile: deck.count, waiting: false };
  const tell = () => options.onProgress({ ...progress });
  tell();
  const keeper =
    options.upload === undefined
      ? null
      : pictureKeeper(options.upload, options.signal, (waiting) => {
          progress.waiting = waiting;
          tell();
        });
  const pictures = new Map<string, string | null>();
  const fonts = new Map<string, string>();
  const notes = new Map<string, number[]>();
  const pages: string[] = [];
  let anyPicture = false;
  for (let index = 0; index < total; index++) {
    checkAbort(options.signal);
    const number = index + 1;
    let page: string;
    try {
      const slide = await deck.read(index);
      for (const media of slide.media) {
        anyPicture = true;
        if (pictures.has(media)) continue;
        if (keeper === null) {
          pictures.set(media, null);
          continue;
        }
        const entry = zip.file(media);
        const extension = media.slice(media.lastIndexOf(".") + 1).toLowerCase();
        const type = MEDIA_TYPES[extension];
        const data = entry === null || type === undefined ? null : await entry.async("arraybuffer");
        checkAbort(options.signal);
        pictures.set(
          media,
          data === null || type === undefined
            ? null
            : await keeper.keep(new Blob([data], { type })),
        );
      }
      for (const media of slide.media) {
        if (pictures.get(media) === null && keeper !== null) addNote(notes, "picture", number);
      }
      for (const simplified of slide.simplified) addNote(notes, simplified, number);
      page = pptx.pptxSlidePage(slide, deck.frame, pictures, fonts);
      if (page.length > ROOM_SLIDE_MAX_LENGTH) {
        addNote(notes, "too-big", number);
        page = pptx.pptxStandInPage(
          slide.title,
          slide.hidden,
          "this slide had too much on it to bring in",
        );
      }
    } catch (cause) {
      if (options.signal.aborted) throw cause;
      addNote(notes, "unreadable", number);
      page = pptx.pptxStandInPage(`Slide ${number}`, false, "Tinkjam could not read this slide");
    }
    pages.push(page);
    progress.done = number;
    tell();
    // Gives the page a moment to draw between slides.
    await pause(0, options.signal);
  }
  const summary = slideImportSummary(notes as SlideImportNotes, fonts);
  const problem = keeper?.problem() ?? null;
  return finish(fileName, pages, deck.count, options, [
    ...(keeper === null && anyPicture ? [NO_PICTURES_HERE] : []),
    ...(problem === null ? [] : [`Some pictures could not be kept: ${problem}`]),
    ...summary,
  ]);
}

async function importPdf(
  fileName: string,
  bytes: ArrayBuffer,
  options: SlideImportOptions,
): Promise<SlideImportResult> {
  const pdf = await import("./slideImportPdf");
  const opened = await pdf.openPdfDeck(bytes).catch(() => null);
  if (opened === null) return { kind: "failed", message: DAMAGED };
  if (opened === "locked") return { kind: "failed", message: LOCKED_PDF };
  const deck = opened;
  try {
    if (deck.count === 0) return { kind: "failed", message: NO_SLIDES };
    const total = Math.min(deck.count, Math.max(0, options.room.slides));
    const progress = { done: 0, total, inFile: deck.count, waiting: false };
    const tell = () => options.onProgress({ ...progress });
    tell();
    const keeper = pictureKeeper(options.upload!, options.signal, (waiting) => {
      progress.waiting = waiting;
      tell();
    });
    const notes = new Map<string, number[]>();
    const pages: string[] = [];
    for (let index = 0; index < total; index++) {
      checkAbort(options.signal);
      const number = index + 1;
      const rendered = await deck.page(index).catch(() => null);
      checkAbort(options.signal);
      const text = pdfPageNotes(rendered?.text ?? "");
      if (text.cut) addNote(notes, "pdf-notes-cut", number);
      const src = rendered === null ? null : await keeper.keep(rendered.image);
      if (src === null) addNote(notes, "picture", number);
      pages.push(pdfSlidePage(number, src, rendered ?? { width: 1920, height: 1080 }, text.notes));
      progress.done = number;
      tell();
    }
    const problem = keeper.problem();
    return finish(fileName, pages, deck.count, options, [
      ...(problem === null ? [] : [`Some pages could not be kept: ${problem}`]),
      ...slideImportSummary(notes as SlideImportNotes, new Map()),
    ]);
  } finally {
    deck.close();
  }
}

function finish(
  fileName: string,
  pages: ReadonlyArray<string>,
  inFile: number,
  options: SlideImportOptions,
  summary: ReadonlyArray<string>,
): SlideImportResult {
  const fit = slideImportFit(pages, options.room);
  return {
    kind: "done",
    name: slideImportName(fileName),
    pages: pages.slice(0, fit),
    inFile,
    summary,
  };
}
