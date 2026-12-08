import { BOARD_SLIDE_HEIGHT, BOARD_SLIDE_WIDTH } from "@t3tools/shared/roomSlides";

import { slideLayoutPromptWords } from "./slides/slideLayouts";
import { slidePromptsFound, slidePromptsHidden, slideTypedLines } from "./slides/slideLines";
import { slideWithoutProviderStills } from "./slides/slideVideoStill";

export {
  BOARD_SLIDE_CARD_SIZE,
  type BoardDeck,
  type BoardDeckMove,
  type BoardDeckSpot,
  boardDeckDropIndex,
  boardDeckGapMoves,
  boardDeckMoves,
  boardDeckOf,
  boardDeckOrderMoves,
  boardDecks,
  boardDeckShrink,
  boardDeckSpot,
  boardDeckSpots,
  boardSlideBody,
  boardSlideCardSize,
  boardSlideCardWidthFor,
  boardSlidesThatFit,
  boardSlideTitle,
  isBoardSlide,
  roomArtifactNamer,
} from "@t3tools/shared/roomSlides";

/**
 * Our code inside a slide's frame, as text: scales the 1920x1080 section to fit the frame and
 * centres it, again whenever the frame changes size. Runs before the page is first drawn. On
 * black, a section that shows its page's background through keeps that background.
 */
function boardSlideFit(config: {
  readonly width: number;
  readonly height: number;
  readonly black: boolean;
}): void {
  const slide = document.body?.querySelector(":scope > section");
  if (!(slide instanceof HTMLElement)) return;
  if (config.black) {
    const clear = (style: CSSStyleDeclaration) =>
      style.backgroundImage === "none" &&
      /^(transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/.test(style.backgroundColor);
    if (clear(getComputedStyle(slide))) {
      const page = [document.body, document.documentElement]
        .map((el) => getComputedStyle(el))
        .find((style) => !clear(style));
      if (page !== undefined) {
        slide.style.setProperty("background-color", page.backgroundColor);
        slide.style.setProperty("background-image", page.backgroundImage);
        slide.style.setProperty("background-size", page.backgroundSize);
        slide.style.setProperty("background-position", page.backgroundPosition);
        slide.style.setProperty("background-repeat", page.backgroundRepeat);
      }
    }
    for (const el of [document.documentElement, document.body]) {
      el.style.setProperty("background", "#000", "important");
    }
  }
  // A frame made before it is laid out has no size yet, and may hear no resize when it gets one:
  // a slide scaled to nothing then stays blank. So it is fitted again whenever its size is known.
  const fit = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (!(width > 0) || !(height > 0)) return false;
    const scale = Math.min(width / config.width, height / config.height);
    const left = (width - config.width * scale) / 2;
    const top = (height - config.height * scale) / 2;
    slide.style.setProperty(
      "transform",
      "translate(" + left + "px," + top + "px) scale(" + scale + ")",
      "important",
    );
    return true;
  };
  window.addEventListener("resize", fit);
  window.addEventListener("load", fit);
  window.addEventListener("pageshow", fit);
  document.addEventListener("visibilitychange", fit);
  if (typeof ResizeObserver === "function") {
    // oxlint-disable-next-line t3code/no-raw-resize-observer -- this runs as text inside the slide's own frame, where nothing can be imported
    new ResizeObserver(fit).observe(document.documentElement);
  }
  let tries = 0;
  const again = () => {
    if (!fit() && tries++ < 600) requestAnimationFrame(again);
  };
  again();
}

const slideFitParts = (black: boolean) =>
  `<style>${black ? "" : ":where(html){background:#e4e4e7}"}html,body{margin:0!important;width:100%!important;height:100%!important;overflow:hidden!important}body>section{width:${BOARD_SLIDE_WIDTH}px;height:${BOARD_SLIDE_HEIGHT}px;overflow:hidden;position:absolute!important;left:0!important;top:0!important;margin:0!important;transform-origin:0 0!important}</style>` +
  `<script>try{const s=document.body&&document.body.querySelector(":scope > section");if(s){(${slideTypedLines.toString()})(s);(${slidePromptsFound.toString()})(s,${JSON.stringify(slideLayoutPromptWords())});(${slidePromptsHidden.toString()})(s)}}catch(error){}try{(${boardSlideFit.toString()})(${JSON.stringify(
    {
      width: BOARD_SLIDE_WIDTH,
      height: BOARD_SLIDE_HEIGHT,
      black,
    },
  )})}catch(error){}</script>`;

const SLIDE_FIT = slideFitParts(false);
const SLIDE_FIT_DARK = slideFitParts(true);

/**
 * A slide as a frame shows it outside the editor: the stored page with our fit code after it, on
 * a neutral backdrop, or black for presenting. Never what is stored.
 */
export const boardSlidePage = (
  body: string,
  backdrop: "neutral" | "black" = "neutral",
  sheets: "late" | "first" = "late",
): string => {
  const shown = slideWithoutProviderStills(body);
  return `${slideWithoutFrames(sheets === "late" ? slideWithLateStylesheets(shown) : shown)}\n${backdrop === "black" ? SLIDE_FIT_DARK : SLIDE_FIT}`;
};

const SLIDE_NO_FRAMES = `<meta http-equiv="Content-Security-Policy" content="frame-src 'none'; object-src 'none'">`;

/**
 * A slide's page may not load other pages inside itself: a page someone or an agent wrote would
 * otherwise make every viewer's browser fetch any address. The policy goes first in the head,
 * since it binds only what comes after it.
 */
export function slideWithoutFrames(body: string): string {
  const head = /<head\b[^>]*>/i.exec(body);
  const start = head ?? /<html\b[^>]*>/i.exec(body) ?? /<!doctype[^>]*>/i.exec(body);
  const at = start === null ? 0 : start.index + start[0].length;
  return body.slice(0, at) + SLIDE_NO_FRAMES + body.slice(at);
}

const SLIDE_SHEET_LINK = /<link\b[^>]*>/gi;

/**
 * A stylesheet from another site (a slide's fonts) holds the whole page back until it answers, and
 * a board of slides asks for one per frame: one slow answer left its tile blank. Asked for as a
 * print sheet it holds nothing back, and becomes the page's own once it arrives.
 */
export function slideWithLateStylesheets(body: string): string {
  const headEnd = body.search(/<\/head\s*>|<body[\s>]/i);
  if (headEnd === -1) return body;
  const head = body.slice(0, headEnd).replace(SLIDE_SHEET_LINK, (tag) => {
    if (!/\srel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    if (!/\shref\s*=\s*["']?https?:\/\//i.test(tag) || /\smedia\s*=/i.test(tag)) return tag;
    return `${tag.replace(/\s*\/?>$/, "")} media="print" onload="this.media='all'">`;
  });
  return head + body.slice(headEnd);
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ??
      character,
  );

/** A new title slide, clean and white, in the slide format. */
export function newBoardSlide(title = "Title"): string {
  const name = escapeHtml(title.trim() === "" ? "Title" : title.trim());
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${name}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400..700&family=Instrument+Sans:wght@400..700&display=swap">
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#ffffff}</style>
</head>
<body>
<section>
<h1 style="position:absolute;left:128px;top:160px;width:1500px;margin:0;font:600 80px/1.1 Outfit,Arial,sans-serif;color:#17141c">${name}</h1>
<p style="position:absolute;left:128px;top:276px;width:1100px;margin:0;font:400 32px/1.4 'Instrument Sans',Arial,sans-serif;color:#4a4652">Subtitle</p>
</section>
</body>
</html>
`;
}
