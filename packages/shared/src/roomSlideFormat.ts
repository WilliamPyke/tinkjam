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
  "How to write a Tinkjam slide, so people can edit it and change its theme:",
  `- Each slide is one complete HTML page, best under 15,000 characters (everyone on the board loads every slide; over ${ROOM_SLIDE_MAX_LENGTH.toLocaleString("en-US")} is cut and breaks). No scripts, no data: URLs.`,
  '- <head>: <meta name="tinkjam" content="slide">, a <title> naming the slide (<title data-tj-named> keeps that name over its heading), then the <link data-tj-fonts>, <style data-tj-theme> and <style data-tj-layout> blocks copied unchanged from the slide you revise, the deck\'s first slide or the example below. Speaker notes: <meta name="tinkjam-notes" content="...">.',
  '- <body>: one 1920x1080 <section>. Each item is a direct child of it, placed with style="position:absolute;left:...px;top:...px;width:...px" (and a height where needed) inside 128px margins, with a short data-tj-name ("Title", "Chart"), and a data-tj-id of 4 to 12 lowercase letters or digits when a line, action or piece names it. Give each <img> an alt. Keep the data-tj-* attributes and inner parts of items already there; words equal to their data-tj-prompt are an unfilled placeholder, not content.',
  "- Colours and fonts only from theme variables: var(--tj-ink) text, --tj-muted quieter text, --tj-accent with --tj-accent-ink on it, --tj-surface panels, --tj-line rules, --tj-paper the slide's own background and --tj-bg that colour for fills, --tj-note-1 to --tj-note-4 soft fills, --tj-heading and --tj-body fonts, --tj-radius corners.",
  "- Layout classes: tj-d display title, tj-t title, tj-h heading, tj-k label, tj-l lead, tj-b body, tj-s small print, tj-n big number, tj-list bullets, tj-c panel, tj-col ruled column, tj-foot footer row.",
  "- Left empty, these are drawn for you; write ' inside their data as &#39;:",
  '  chart <div data-tj-chart=\'{"type":"bar","labels":["Q1","Q2"],"series":[{"name":"Sales","values":[12,19]}]}\'></div> (type bar, hbar, line, pie or donut), about 960x600;',
  '  poll <div data-tj-poll=\'{"id":"p1","question":"Lunch?","options":["Pizza","Soup"]}\'></div> (2 to 6 options, an id unique on the slide), voted on while presenting, about 960x600;',
  '  video <div data-tj-video="youtube:ID"></div> (or vimeo:ID, loom:ID, file:https://... .mp4 or .webm), never an iframe, about 960x540.',
  '- Table: <table class="tj-tb tj-ln"> with <thead> <th> and <tbody> <td> rows, font-size in its style; add tj-st for stripes, tj-ha or tj-hs for an accent or surface header; tj-ar or tj-ac on a cell aligns it right or centre.',
  '- Icon: <svg data-tj-icon="name" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">simple paths</svg>, coloured by style color.',
  '- Shape with words: <div data-tj-shape="rectangle" (or rounded, ellipse)> with a theme background (border-radius:50% for an ellipse). Draw other diagrams in HTML or inline SVG in theme colours.',
  '- Line between two items with a data-tj-id and a set height, drawn for you: <svg data-tj-line data-tj-from="ID:right" data-tj-to="ID2:left" data-tj-route="elbow" data-tj-head-b="arrow"></svg> (sides top, right, bottom, left; route straight, elbow or curve; data-tj-head-a or -b arrow, dot or bar; data-tj-dash="dashed" or "dotted").',
  "- Background: on the section's style, a theme colour, a linear-gradient of theme colours, or url(https://...) center/cover.",
  '- Interactive while presenting (run by Tinkjam, so never write scripts), each with a data-tj-id; left empty, these are drawn for you. Connect tiles, two or more, drag a dot onto another tile: <div data-tj-play="connect" data-tj-label="Acme" data-tj-before="Drag the dot to us." data-tj-after="Connected." data-tj-chip="Open" data-tj-chip-after="Joined" data-tj-port="right"></div>, about 360 wide. data-tj-play="reveal" with data-tj-reveal="flip", "cover" or "blur", data-tj-front and data-tj-back words (data-tj-src a picture). "compare" with data-tj-src and data-tj-src-after. <p data-tj-play="count" data-tj-id="sales1" class="tj-n" data-tj-count-from="0" data-tj-count-to="1200" data-tj-prefix="$" data-tj-suffix="k"></p> (data-tj-count-on="click" waits for a click; data-tj-count-again counts each time the slide appears). "tabs" with data-tj-tabs=\'[{"label":"A","text":"..."}]\' (2 to 6). "hotspots" with data-tj-src and data-tj-spots=\'[{"x":30,"y":40,"text":"..."}]\' (x and y in %, up to 8). data-tj-play="drag" on any element lets it be dragged; data-tj-zone marks a box it snaps into.',
  '- Click actions on any element: data-tj-do="show ID rise, move ID2 120 -40 1.2 15; hide ID3" (comma: together; semicolon: after those finish). Actions: show ID [build effect], hide ID [fade, rise, drop, left, right, zoom], emph ID [pulse, shake, pop], move ID across down size turn, fill ID accent|surface|note-1..note-4|#rrggbb, text ID (to the element\'s data-tj-text), play ID or pause ID (a video\'s data-tj-id), next, slide N, link (to its data-tj-href, https or mailto). data-tj-on="hover", "appear" or "after ID" runs them then instead of on a click. What a show action shows is hidden until then.',
  '- Motion: data-tj-build="fade" (or rise, drop, left, right, zoom, wipe, type) with data-tj-step="1", "2"... shows an item on that click; data-tj-emph="pulse" (or shake, pop) with data-tj-emph-step, and data-tj-exit="fade" (or rise, drop, left, right, zoom) with data-tj-exit-step, at later steps. One step plays together; data-tj-delay and data-tj-ms in ms.',
  '- On the section: data-tj-transition="fade" (or dissolve, slide-left, slide-right, slide-up, slide-down, push-left, push-right, zoom, flip, smart), smart moving items with the same data-tj-name as on the slide before; data-tj-advance="5000" to move on by itself; data-tj-skip to leave it out when presenting.',
  "- Leave out the deck's footer, logo and slide numbers: Tinkjam adds them. One idea per slide, few words, large text.",
  "A new deck's first slide:",
  NEW_DECK_SLIDE,
].join("\n");
