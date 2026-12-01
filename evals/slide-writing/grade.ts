import { roomSlidePlayKit } from "@t3tools/shared/roomSlidePlay";
import { isBoardSlide, roomReplySlides, roomReplySlidesPosted } from "@t3tools/shared/roomSlides";

import {
  slideCuesOf,
  slideSectionCuesOf,
} from "../../apps/web/src/components/room/slides/slideMotion.logic.ts";
import type { SlideExpect } from "./cases.ts";

/** What a slide page should stay under, as the format asks: every board loads every slide. */
const PAGE_BUDGET = 15_000;
const plays = roomSlidePlayKit();

const TAG = /<([a-z][a-z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const getterOf = (attrs: string) => (name: string) => {
  const found = new RegExp(
    `\\s${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+)))?(?=[\\s/>]|$)`,
    "i",
  ).exec(attrs);
  return found === null ? null : (found[1] ?? found[2] ?? found[3] ?? "");
};
/** Each tag of a page, as a reader of its attributes. */
const tagsOf = (page: string) =>
  [...page.matchAll(TAG)].map(([, tag = "", attrs = ""]) => ({
    tag: tag.toLowerCase(),
    get: getterOf(attrs),
  }));
const words = (page: string) =>
  (/<body\b[^>]*>([\s\S]*)<\/body>/i.exec(page)?.[1] ?? page)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** What is wrong with a slide's motion and pieces: each attribute it sets must be one that plays. */
export function slideProblems(page: string): ReadonlyArray<string> {
  const problems: Array<string> = [];
  if (page.length > PAGE_BUDGET) problems.push(`page of ${page.length} characters`);
  for (const { tag, get } of tagsOf(page)) {
    if (tag === "section") {
      if (get("data-tj-transition") !== null && slideSectionCuesOf(get).transition === null) {
        problems.push(`transition "${get("data-tj-transition")}"`);
      }
      continue;
    }
    const cues = slideCuesOf(get);
    for (const [attr, cue] of [
      ["data-tj-build", cues.build],
      ["data-tj-emph", cues.emphasis],
      ["data-tj-exit", cues.exit],
    ] as const) {
      if (get(attr) !== null && cue === null) problems.push(`${attr}="${get(attr)}"`);
    }
    if (get("data-tj-play") !== null) {
      if (plays.kindOf(get("data-tj-play")) === null) {
        problems.push(`data-tj-play="${get("data-tj-play")}"`);
      }
      if (plays.idOf(get("data-tj-id")) === null) problems.push("a piece without a valid id");
    }
  }
  return problems;
}

export interface Graded {
  readonly pass: boolean;
  readonly notes: ReadonlyArray<string>;
}

/** Grades one reply against its case with the functions the board reads replies with. */
export function grade(expect: SlideExpect, reply: string, before?: string): Graded {
  const notes: Array<string> = [];
  const read = roomReplySlides(reply);
  for (const slide of read.slides) {
    if (!isBoardSlide(slide.body)) notes.push("a block that is not a slide page");
    notes.push(...slideProblems(slide.body));
  }
  const first = read.slides[0]?.body ?? "";
  switch (expect.kind) {
    case "new-deck":
      if (read.slides.length !== expect.slides) {
        notes.push(`${read.slides.length} slides, not ${expect.slides}`);
      }
      break;
    case "tighten":
      if (read.slides.length !== 1) notes.push(`${read.slides.length} slides, not 1`);
      if (before !== undefined && words(first).length >= words(before).length) {
        notes.push("no fewer words");
      }
      for (const name of expect.names) {
        if (!first.includes(`data-tj-name="${name}"`)) notes.push(`lost "${name}"`);
      }
      break;
    case "motion": {
      const tags = tagsOf(first);
      const builds = tags.filter(({ get }) => slideCuesOf(get).build !== null).length;
      if (builds < expect.builds) notes.push(`${builds} builds, not ${expect.builds}`);
      const section = tags.find(({ tag }) => tag === "section");
      const transition = section === undefined ? null : slideSectionCuesOf(section.get).transition;
      if (transition?.effect !== "fade") notes.push("no fade transition");
      break;
    }
    case "connect": {
      const ids = tagsOf(first)
        .filter(({ get }) => plays.kindOf(get("data-tj-play")) === "connect")
        .map(({ get }) => plays.idOf(get("data-tj-id")));
      if (ids.length < expect.tiles) notes.push(`${ids.length} Connect tiles`);
      if (new Set(ids).size !== ids.length || ids.includes(null)) notes.push("tile ids not unique");
      break;
    }
    case "video": {
      const tags = tagsOf(first);
      const starts = tags.some(({ get }) =>
        plays
          .actionsOf(get("data-tj-do"))
          .flat()
          .some((action) => action.do === "play" && action.id === expect.video),
      );
      if (!starts) notes.push("nothing plays the video");
      const again = tags.some(
        ({ get }) =>
          plays.kindOf(get("data-tj-play")) === "count" && get("data-tj-count-again") !== null,
      );
      if (!again) notes.push("the count does not run again");
      break;
    }
    case "partial": {
      const shown = expect.deck.map((slide) => slide.id);
      const posted = roomReplySlidesPosted(reply, { shown, changes: true });
      const touched = posted.slidesShown ?? [];
      if (touched.length !== 1 || touched[0] !== expect.change) {
        notes.push(`touched ${touched.join(", ") || "nothing"}, not ${expect.change}`);
      }
      if ((posted.slides ?? []).some((slide) => slide.id === undefined)) notes.push("added slides");
      const page = expect.deck.find((slide) => slide.id === expect.change)?.body ?? "";
      if (reply.length > page.length * 2) notes.push(`reply of ${reply.length} characters`);
      break;
    }
  }
  return { pass: notes.length === 0, notes };
}
