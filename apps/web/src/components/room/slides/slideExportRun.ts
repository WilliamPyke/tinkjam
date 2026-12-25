import {
  type SlideExportFrameMessage,
  slideExportList,
  slideExportMessage,
  slideExportPage,
} from "./slideExport.logic";
import { slidePptxFile, type SlidePptxSlide } from "./slidePptx";

/** How long a slide gets to load before the export goes on without waiting for it. */
const SLIDE_WAIT_MS = 20_000;
/** The print page: 13.333 x 7.5 inches, PowerPoint's 16:9, in CSS pixels. */
const PAGE_WIDTH = 1280;
const PAGE_HEIGHT = 720;

export interface SlideExportInput {
  readonly title: string;
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  readonly signal: AbortSignal;
  /** How many of the slides are done, of how many. */
  readonly onProgress: (done: number, total: number) => void;
}

const HIDDEN_FRAME =
  "position:fixed;left:0;top:0;border:0;opacity:0;pointer-events:none;z-index:-1;overflow:hidden";

/**
 * Loads a slide's page into a frame that runs only its own scripts, inside `host`, and waits for
 * its first message: null when it never came.
 */
function loadSlide(
  host: HTMLElement,
  page: string,
  signal: AbortSignal,
): Promise<{
  readonly frame: HTMLIFrameElement;
  readonly message: SlideExportFrameMessage | null;
}> {
  return new Promise((resolve, reject) => {
    const view = host.ownerDocument.defaultView ?? window;
    // oxlint-disable-next-line react/iframe-missing-sandbox -- set on the next line
    const frame = host.ownerDocument.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.title = "Slide";
    frame.style.cssText = `display:block;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;border:0`;
    let timer = 0;
    const end = () => {
      view.removeEventListener("message", heard);
      signal.removeEventListener("abort", cancelled);
      window.clearTimeout(timer);
    };
    const heard = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.contentWindow) return;
      const message = slideExportMessage(event.data);
      if (message === null) return;
      end();
      resolve({ frame, message });
    };
    const cancelled = () => {
      end();
      frame.remove();
      reject(signal.reason);
    };
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    view.addEventListener("message", heard);
    signal.addEventListener("abort", cancelled, { once: true });
    timer = window.setTimeout(() => {
      end();
      resolve({ frame, message: null });
    }, SLIDE_WAIT_MS);
    frame.srcdoc = page;
    host.append(frame);
  });
}

/** What a PowerPoint export made, and the slides (by number) that did not come out whole. */
export interface SlidePptxExport {
  readonly file: Blob;
  /** Slides with pictures from other sites that could not be put in. */
  readonly missing: ReadonlyArray<number>;
  /** Slides that could not be pictured at all: they carry their title instead. */
  readonly failed: ReadonlyArray<number>;
}

/**
 * The deck as a PowerPoint file: each slide pictured in turn, one frame at a time. Null when it
 * shows no slides.
 */
export async function slideDeckPptx(input: SlideExportInput): Promise<SlidePptxExport | null> {
  const items = slideExportList(input.slides);
  if (items.length === 0) return null;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `${HIDDEN_FRAME};width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px`;
  document.body.append(host);
  const slides: Array<SlidePptxSlide> = [];
  const missing: Array<number> = [];
  const failed: Array<number> = [];
  try {
    for (const item of items) {
      input.onProgress(slides.length, items.length);
      const { frame, message } = await loadSlide(
        host,
        slideExportPage(item.body, "picture"),
        input.signal,
      );
      frame.remove();
      const picture = message?.type === "picture" ? message.bytes : null;
      if (picture === null) failed.push(item.number);
      else if (message?.type === "picture" && message.missing > 0) missing.push(item.number);
      slides.push({ picture, title: item.title, text: item.text, notes: item.notes });
    }
    input.onProgress(items.length, items.length);
    const file = await slidePptxFile({ title: input.title, slides, created: new Date() });
    input.signal.throwIfAborted();
    return { file, missing, failed };
  } finally {
    host.remove();
  }
}

/**
 * Opens the browser's print window on the deck, one slide per 16:9 page with no margins, each as
 * Present shows it after its last click. Resolves once the print window closes, with the slides
 * (by number) that never said they were ready. Null when it shows no slides.
 */
export async function slideDeckPrint(
  input: SlideExportInput,
): Promise<{ readonly late: ReadonlyArray<number> } | null> {
  const items = slideExportList(input.slides);
  if (items.length === 0) return null;
  const sheet = document.createElement("iframe");
  sheet.setAttribute("aria-hidden", "true");
  sheet.tabIndex = -1;
  sheet.title = input.title;
  sheet.style.cssText = `${HIDDEN_FRAME};width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px`;
  const opened = new Promise<void>((resolve) =>
    sheet.addEventListener("load", () => resolve(), { once: true }),
  );
  sheet.srcdoc = '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';
  document.body.append(sheet);
  const late: Array<number> = [];
  try {
    await opened;
    const view = sheet.contentWindow;
    const doc = sheet.contentDocument;
    if (view === null || doc === null) throw new Error("The print page did not open.");
    doc.title = input.title;
    const style = doc.createElement("style");
    style.textContent = `@page{size:${PAGE_WIDTH}px ${PAGE_HEIGHT}px;margin:0}html,body{margin:0;padding:0;background:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}.page{width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;overflow:hidden;break-after:page;break-inside:avoid}.page:last-child{break-after:auto}`;
    doc.head.append(style);
    let done = 0;
    for (const item of items) {
      input.onProgress(done, items.length);
      const page = doc.createElement("div");
      page.className = "page";
      doc.body.append(page);
      const { message } = await loadSlide(page, slideExportPage(item.body, "print"), input.signal);
      if (message === null) late.push(item.number);
      done += 1;
    }
    input.onProgress(items.length, items.length);
    input.signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        input.signal.removeEventListener("abort", cancelled);
        resolve();
      };
      const cancelled = () => {
        view.removeEventListener("afterprint", finish);
        reject(input.signal.reason);
      };
      view.addEventListener("afterprint", finish, { once: true });
      input.signal.addEventListener("abort", cancelled, { once: true });
      view.focus();
      view.print();
    });
    return { late };
  } finally {
    sheet.remove();
  }
}
