import { ROOM_SLIDE_MAX_LENGTH, isRoomSlidePage } from "@t3tools/contracts";

/** Whether an artifact's body is a slide: an HTML page whose head says so. */
export const isBoardSlide = isRoomSlidePage;

/**
 * The default theme's fonts link and theme block, and the layout block, as the web app's slide
 * layouts write them (`slideTheme.logic.ts`, `slideLayouts.ts`). A web test keeps them the same.
 */
export const ROOM_SLIDE_THEME_HEAD =
  '<link rel="stylesheet" data-tj-fonts href="https://fonts.googleapis.com/css2?family=Outfit:wght@400..700&family=Instrument+Sans:wght@400..700&display=swap">\n' +
  '<style data-tj-theme="clean">:root{--tj-bg:#ffffff;--tj-paper:#ffffff;--tj-ink:#17141c;--tj-muted:#57525e;--tj-accent:#2f5bea;--tj-accent-ink:#ffffff;--tj-surface:#f4f3f0;--tj-line:#e6e3de;--tj-heading:"Outfit",Arial,sans-serif;--tj-body:"Instrument Sans",Arial,sans-serif;--tj-heading-weight:600;--tj-tracking:-0.025em;--tj-radius:24px;--tj-note-1:#ffe58a;--tj-note-2:#bfebc9;--tj-note-3:#bfdfff;--tj-note-4:#ffc9e0;--tj-note-ink:#1f1d1a}</style>';

export const ROOM_SLIDE_LAYOUT_CSS = [
  "body{margin:0}",
  "section{position:relative;width:1920px;height:1080px;overflow:hidden;background:var(--tj-paper);color:var(--tj-ink);font:400 34px/1.5 var(--tj-body)}",
  "section>*{margin:0;box-sizing:border-box}",
  "section h1,section h2,section h3,section p,section ul{margin:0}",
  ".tj-d,.tj-t,.tj-h,.tj-n{font-family:var(--tj-heading);font-weight:var(--tj-heading-weight);letter-spacing:var(--tj-tracking);line-height:1.06;text-wrap:balance}",
  ".tj-d{font-size:144px;line-height:1}",
  ".tj-t{font-size:88px}",
  ".tj-h{font-size:48px;line-height:1.18}",
  ".tj-n{font-size:120px;line-height:1;font-variant-numeric:tabular-nums}",
  ".tj-k{font:600 26px/1.3 var(--tj-body);letter-spacing:.14em;text-transform:uppercase;color:var(--tj-accent)}",
  ".tj-l{font-size:44px;line-height:1.4;color:var(--tj-muted);text-wrap:pretty}",
  ".tj-b{color:var(--tj-muted);text-wrap:pretty}",
  ".tj-s{font-size:28px;line-height:1.4;color:var(--tj-muted)}",
  ".tj-c{background:var(--tj-surface);border-radius:var(--tj-radius);padding:48px}",
  ".tj-col{border-top:2px solid var(--tj-line);padding-top:40px}",
  ".tj-col .tj-h{margin:16px 0 20px}",
  ".tj-p{display:grid;place-items:center;background:var(--tj-surface);color:var(--tj-muted);border-radius:var(--tj-radius)}",
  ".tj-a{display:grid;place-items:center;flex:none;width:96px;height:96px;border-radius:50%;background:var(--tj-accent);color:var(--tj-accent-ink);font:600 34px var(--tj-heading)}",
  ".tj-foot{display:flex;justify-content:space-between;border-top:2px solid var(--tj-line);padding-top:28px}",
  ".tj-list{padding:0;list-style:none}",
  ".tj-list li{position:relative;padding-left:44px;margin-top:20px}",
  ".tj-list li::before{content:'';position:absolute;left:0;top:.55em;width:14px;height:14px;border-radius:50%;background:var(--tj-accent)}",
].join("\n");

const NEW_DECK_SLIDE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>Q3 launch</title>
${ROOM_SLIDE_THEME_HEAD}
<style data-tj-layout>
${ROOM_SLIDE_LAYOUT_CSS}
</style>
</head>
<body>
<section>
<p data-tj-name="Label" class="tj-k" style="position:absolute;left:128px;top:128px;width:1096px">Product review</p>
<h1 data-tj-name="Title" class="tj-t" style="position:absolute;left:128px;top:176px;width:1380px">Q3 launch</h1>
</section>
</body>
</html>`;

/** How an agent writes Tinkjam slides: the format the slide editor, themes and Present read. */
export const ROOM_SLIDE_FORMAT = [
  "How a Tinkjam slide is written (the slide editor, themes and Present rely on it):",
  `- A slide is one complete HTML document. Keep each under about 15,000 characters: everyone on the board loads every slide, and a board holds only so much. One over ${ROOM_SLIDE_MAX_LENGTH.toLocaleString("en-US")} is cut and breaks. No scripts, and no images as data URLs.`,
  '- Its <head> has <meta name="tinkjam" content="slide">, a <title> naming the slide, the theme\'s <link data-tj-fonts> and <style data-tj-theme> block, and the <style data-tj-layout> block. Copy those unchanged from the slide you revise or the deck\'s first slide; a new deck starts from the example below. Speaker notes go in <meta name="tinkjam-notes" content="...">.',
  '- Its <body> holds exactly one <section>, 1920 by 1080 pixels. Each thing on the slide (a title, a paragraph, a list, a chart, a shape) is its own direct child of the section, placed with style="position:absolute;left:...px;top:...px;width:...px" (and a height where it needs one) inside 128px margins, with a short data-tj-name such as "Title", "Subtitle" or "Chart". People select, move and rename these in the editor.',
  "- Colours and fonts come from the theme, never fixed values, so changing the deck's theme restyles the slide: var(--tj-ink) text, var(--tj-muted) quieter text, var(--tj-accent) emphasis with var(--tj-accent-ink) on it, var(--tj-surface) panels, var(--tj-line) rules, var(--tj-paper) the background, var(--tj-note-1) to var(--tj-note-4) soft fills, var(--tj-heading) and var(--tj-body) fonts, var(--tj-radius) corners.",
  "- Classes from the layout block: tj-d display title, tj-t title, tj-h heading, tj-k small label, tj-l lead text, tj-b body text, tj-s small print, tj-n big number, tj-list bulleted list, tj-c panel, tj-col column with a rule above, tj-foot footer row.",
  '- A table is a real <table class="tj-tb tj-ln"> (add tj-st for stripes, tj-ha or tj-hs for an accent or surface header row) with a <thead> row of <th> and <tbody> rows of <td>, its style giving position, left, top, width and font-size like any element. class="tj-ar" right-aligns a cell, "tj-ac" centres it. The editor styles it.',
  '- A chart is an empty element the editor draws in theme colours and people can edit: <div data-tj-name="Chart" data-tj-chart=\'{"type":"bar","title":"","labels":["Q1","Q2"],"series":[{"name":"Sales","values":[12,19]}],"legend":true,"values":false}\' style="position:absolute;left:...px;top:...px;width:960px;height:600px"></div>. type is bar, hbar, line, pie or donut (a pie uses the first series); write \' in text as &#39;. Draw other diagrams with HTML or inline SVG in theme colours.',
  '- An icon is inline SVG in the text colour: <svg data-tj-icon="rocket" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="position:absolute;left:...px;top:...px;width:160px;height:160px">simple paths</svg>, coloured with style color.',
  '- A video is an empty <div data-tj-video="youtube:VIDEO_ID" style="position:absolute;left:...px;top:...px;width:960px;height:540px"></div> (or vimeo:ID, loom:ID, file:https://... ending .mp4 or .webm), never an iframe; it plays when presented. Describe pictures with alt="..." on each <img>.',
  "- Keep the inner parts and data-tj-* attributes of drawn shapes (div[data-tj-shape]) and lines (svg[data-tj-line]); move and resize them by their style. A line whose data-tj-from or data-tj-to names an element's data-tj-id is attached to it, and the editor redraws it to follow.",
  '- To show things one at a time when presenting, add data-tj-build="fade" (or rise, drop, left, right, zoom, wipe, type) and data-tj-step="1", "2" and so on in click order. A transition goes on the section, such as data-tj-transition="fade" (or dissolve, slide-left, push-left, zoom, smart).',
  "- One idea per slide, few words, large text.",
  "A first slide of a new deck:",
  NEW_DECK_SLIDE,
].join("\n");
