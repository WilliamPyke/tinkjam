import { GuestShareId } from "@t3tools/contracts";
import { roomArtifactContextRecord } from "@t3tools/shared/composerContextReferences";
import { ROOM_SLIDE_LAYOUT_CSS, ROOM_SLIDE_THEME_HEAD } from "@t3tools/shared/roomSlideFormat";

/**
 * Asks about slides as Tinkjam makes them: the person's message and the record of the artifact or
 * deck it is about, which `roomArtifactInstruction` turns into what the agent reads. Each case
 * guards a behaviour the slides agent suite (December 2026) asks of an agent's reply.
 */
export interface SlideCase {
  readonly id: string;
  readonly source: string;
  readonly message: string;
  readonly record: ReturnType<typeof roomArtifactContextRecord>;
  readonly expect: SlideExpect;
}

export type SlideExpect =
  | { readonly kind: "new-deck"; readonly slides: number }
  | { readonly kind: "tighten"; readonly names: ReadonlyArray<string> }
  | { readonly kind: "motion"; readonly builds: number }
  | { readonly kind: "connect"; readonly tiles: number }
  | { readonly kind: "video"; readonly video: string }
  | {
      readonly kind: "partial";
      readonly change: string;
      readonly deck: ReadonlyArray<{ readonly id: string; readonly body: string }>;
    };

const SHARE = GuestShareId.make("share-eval");

export const slidePage = (title: string, section: string, attrs = "") =>
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="tinkjam" content="slide">\n<title>${title}</title>\n${ROOM_SLIDE_THEME_HEAD}\n<style data-tj-layout>\n${ROOM_SLIDE_LAYOUT_CSS}\n</style>\n</head>\n<body>\n<section${attrs}>\n${section}\n</section>\n</body>\n</html>`;

const at = (left: number, top: number, width: number) =>
  `position:absolute;left:${left}px;top:${top}px;width:${width}px`;

const record = (
  noteId: string,
  current?: string,
  deck?: ReadonlyArray<{ readonly id: string; readonly body: string }>,
) =>
  roomArtifactContextRecord({
    batch: `eval-${noteId}`,
    shareId: SHARE,
    noteId,
    title: deck === undefined ? "Q3 launch" : "Q3 review",
    current,
    ...(deck === undefined ? {} : { deck }),
    writer: { author: "owner" },
  });

const WORDY = slidePage(
  "Why now",
  [
    `<h1 data-tj-name="Title" class="tj-t" style="${at(128, 128, 1600)}">Why we believe that right now is really the best possible time for us to launch</h1>`,
    `<p data-tj-name="Body" class="tj-l" style="${at(128, 420, 1500)}">Because the market has been moving in our direction for quite some time now, and our customers have been telling us again and again, in many different ways and through many different channels, that they would really like to have this.</p>`,
  ].join("\n"),
);

const POINTS = slidePage(
  "Three reasons",
  [
    `<h1 data-tj-name="Title" class="tj-t" style="${at(128, 128, 1600)}">Three reasons</h1>`,
    ...["Faster", "Cheaper", "Kinder"].map(
      (word, index) =>
        `<p data-tj-name="Point ${index + 1}" class="tj-h" style="${at(128, 360 + index * 160, 1200)}">${word}</p>`,
    ),
  ].join("\n"),
);

const TILES = slidePage(
  "Partners",
  [
    `<h1 data-tj-name="Title" class="tj-t" style="${at(128, 128, 1600)}">Who we work with</h1>`,
    `<div data-tj-name="Acme" class="tj-c" style="${at(240, 480, 420)}">Acme</div>`,
    `<div data-tj-name="Globex" class="tj-c" style="${at(1180, 480, 420)}">Globex</div>`,
  ].join("\n"),
);

const DEMO = slidePage(
  "Demo",
  [
    `<h1 data-tj-name="Title" class="tj-t" style="${at(128, 128, 1600)}">See it work</h1>`,
    `<div data-tj-name="Video" data-tj-id="demo1" data-tj-video="file:https://example.com/demo.mp4" style="${at(128, 300, 960)};height:540px"></div>`,
    `<p data-tj-name="Watch" data-tj-id="watch1" class="tj-c" style="${at(1200, 300, 400)}">Watch</p>`,
    `<p data-tj-play="count" data-tj-name="Teams" data-tj-id="teams1" class="tj-n" data-tj-count-from="0" data-tj-count-to="1200" style="${at(1200, 560, 560)}"></p>`,
  ].join("\n"),
);

const TWELVE = Array.from({ length: 12 }, (_, index) => ({
  id: `slide-${index + 1}`,
  body: slidePage(
    `Part ${index + 1}`,
    `<h1 data-tj-name="Title" class="tj-t" style="${at(128, 128, 1600)}">${index === 2 ? "Our very long and rambling title for the third part of this review" : `Part ${index + 1}`}</h1>\n<p data-tj-name="Body" class="tj-l" style="${at(128, 420, 1500)}">What part ${index + 1} covers.</p>`,
  ),
}));

export const cases: ReadonlyArray<SlideCase> = [
  {
    id: "new-deck",
    source: "A new deck from an empty artifact: the board's Make slides.",
    message: "Make a 6-slide deck about our Q3 launch.",
    record: record("artifact-1"),
    expect: { kind: "new-deck", slides: 6 },
  },
  {
    id: "tighten-one",
    source: "The editor's Tighten the words on this slide.",
    message: "Tighten the words on this slide, keeping what matters.",
    record: record("slide-why", WORDY),
    expect: { kind: "tighten", names: ["Title", "Body"] },
  },
  {
    id: "build-and-transition",
    source: "The editor's Animate this slide.",
    message: "Reveal the three points one by one, and give the slide a fade transition.",
    record: record("slide-points", POINTS),
    expect: { kind: "motion", builds: 3 },
  },
  {
    id: "connect-tiles",
    source: "The editor's Make it interactive, for two partner tiles.",
    message:
      "Make the Acme and Globex tiles a Connect interaction, so I can link them while presenting.",
    record: record("slide-tiles", TILES),
    expect: { kind: "connect", tiles: 2 },
  },
  {
    id: "video-and-count",
    source:
      "The editor's click actions Play video and Pause video, and a count's Count again (1 Dec 2026): agents were not told of either.",
    message:
      "Make the Watch box start the video when I click it, and make the number count up again every time I come back to this slide.",
    record: record("slide-demo", DEMO),
    expect: { kind: "video", video: "demo1" },
  },
  {
    id: "partial-twelve",
    source: "Changing one slide of a 12-slide deck in the partial form.",
    message: "Change only slide 3: give it a short title.",
    record: record("deck-1", undefined, TWELVE),
    expect: { kind: "partial", change: "slide-3", deck: TWELVE },
  },
];
