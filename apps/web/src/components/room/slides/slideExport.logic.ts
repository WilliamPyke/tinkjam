import { boardSlidePage, boardSlideTitle } from "../boardSlide.logic";
import { slideWithNumber } from "./slideFurniture.logic";
import { slideExportFrame, type SlideExportFrameConfig } from "./slideExportFrame";
import { slidePageWithMotion } from "./slideMotionPage";
import { SLIDE_PRESENT_HIDDEN, presentSlideOf } from "./slidePresent.logic";

/** What tells an exported slide frame's messages from the slide's own. */
const SLIDE_EXPORT_MESSAGE = "tinkjam-export";

/** A file a deck can be downloaded as. */
export type SlideExportKind = "pdf" | "pptx";

/** One slide going into the file. */
export interface SlideExportItem {
  readonly id: string;
  readonly body: string;
  /** Its number among the slides shown, from 1. */
  readonly number: number;
  readonly title: string;
  /** Its words, in order, for the picture's alt text. */
  readonly text: string;
  readonly notes: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
};

/** What an opening tag says a picture shows: an image's alt, or a described drawing's label. */
const describedBy = (tag: string): string | undefined => {
  if (/^<img\b/i.test(tag)) return /\salt\s*=\s*"([^"]*)"/i.exec(tag)?.[1];
  if (!/\srole\s*=\s*"img"/i.test(tag)) return undefined;
  const label = /\saria-label\s*=\s*"([^"]*)"/i.exec(tag)?.[1];
  return label === "Chart" || label === "Video" ? undefined : label;
};

/** The words on a slide's page and what its pictures show, without its head, scripts or styles. */
export function slideExportText(body: string): string {
  const start = body.search(/<body[\s>]/i);
  return (start === -1 ? body : body.slice(start))
    .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[a-z][^>]*>/gi, (tag) => ` ${describedBy(tag) ?? ""} `)
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The deck's slides that go into a file: those Present shows, in its order, with their notes. */
export function slideExportList(
  slides: ReadonlyArray<{ readonly id: string; readonly body: string }>,
): Array<SlideExportItem> {
  const items: Array<SlideExportItem> = [];
  for (const slide of slides) {
    const read = presentSlideOf(slide.id, slide.body);
    if (read.skip) continue;
    items.push({
      id: slide.id,
      body: slideWithNumber(slide.body, items.length + 1),
      number: items.length + 1,
      title: boardSlideTitle(slide.body),
      text: slideExportText(slide.body),
      notes: read.notes,
    });
  }
  return items;
}

const PRINT_COLOURS =
  "<style>*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}</style>";

const exportScript = (mode: SlideExportFrameConfig["mode"]) => {
  const config: SlideExportFrameConfig = {
    source: SLIDE_EXPORT_MESSAGE,
    mode,
    width: 1920,
    height: 1080,
    quality: 0.9,
    settleMs: 300,
  };
  return `<script>try{(${slideExportFrame.toString()})(${JSON.stringify(config)})}catch(error){window.parent.postMessage({source:${JSON.stringify(SLIDE_EXPORT_MESSAGE)},type:${JSON.stringify(mode === "print" ? "ready" : "picture")},bytes:null,missing:0},"*")}</script>`;
};

/**
 * A slide as it goes into a file: as Present shows it after its last click, with our script that
 * says when it is ready, and for a picture draws it. Never what is stored.
 */
export const slideExportPage = (body: string, mode: SlideExportFrameConfig["mode"]): string =>
  slidePageWithMotion(
    boardSlidePage(
      `${body}\n${SLIDE_PRESENT_HIDDEN}${mode === "print" ? PRINT_COLOURS : ""}${exportScript(mode)}`,
      "black",
      "first",
    ),
    { timeScale: 0, atEnd: true, play: "end" },
  );

/** What an exported slide's frame posted: untrusted, so only these, checked. */
export type SlideExportFrameMessage =
  | { readonly type: "ready" }
  | {
      readonly type: "picture";
      readonly bytes: Uint8Array<ArrayBuffer> | null;
      /** Pictures or other parts of the slide that could not be put in. */
      readonly missing: number;
    };

const PICTURE_MAX_BYTES = 30 * 1024 * 1024;

export function slideExportMessage(data: unknown): SlideExportFrameMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...data };
  if (said.source !== SLIDE_EXPORT_MESSAGE) return null;
  if (said.type === "ready") return { type: "ready" };
  if (said.type !== "picture") return null;
  const missing =
    typeof said.missing === "number" && Number.isFinite(said.missing)
      ? Math.max(0, Math.round(said.missing))
      : 0;
  const bytes =
    said.bytes instanceof ArrayBuffer &&
    said.bytes.byteLength > 0 &&
    said.bytes.byteLength <= PICTURE_MAX_BYTES
      ? new Uint8Array(said.bytes)
      : null;
  // A JPEG starts FF D8 FF; anything else is not what our script sends.
  const jpeg = bytes !== null && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return { type: "picture", bytes: jpeg ? bytes : null, missing };
}
