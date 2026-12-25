import {
  type SlideChildIndex,
  type SlideElementPatch,
  type SlideMotion,
  type SlideMotionEdit,
  slideElementMotionSet,
  slideMotionNormalised,
  slideMotionOf,
  slideStepMoved,
} from "./slideMotion.logic";

export type SlideCueKind = "build" | "exit" | "emphasis";
/** When a cue plays: on its own click, with the one before it, or once that one has finished. */
export type SlideCueWhen = "click" | "with" | "after";

export interface SlideCueEntry {
  readonly index: SlideChildIndex;
  readonly kind: SlideCueKind;
  readonly effect: string;
  readonly when: SlideCueWhen;
}

export interface SlideStepRow {
  /** The step's number as the page stores it. */
  readonly number: number;
  readonly entries: ReadonlyArray<SlideCueEntry>;
}

const KINDS: ReadonlyArray<SlideCueKind> = ["build", "emphasis", "exit"];

/**
 * A slide's steps as the animation order shows them: each step's cues in the order they start,
 * the first on a click and the rest with or after the one before.
 */
export function slideStepRows(motion: SlideMotion): Array<SlideStepRow> {
  return motion.steps.map((step) => {
    const cues = KINDS.flatMap((kind) =>
      (kind === "build" ? step.builds : kind === "exit" ? step.exits : step.emphases).flatMap(
        (index) => {
          const element = motion.elements[index];
          const cue = element?.[kind];
          return element === undefined || cue === null || cue === undefined
            ? []
            : [{ index, kind, effect: cue.effect, delay: element.delay, ms: element.ms }];
        },
      ),
    ).toSorted((a, b) => a.delay - b.delay || a.index - b.index);
    let end = 0;
    const entries = cues.map((cue, position): SlideCueEntry => {
      const when: SlideCueWhen =
        position === 0 ? "click" : cue.delay > 0 && cue.delay >= end - 1 ? "after" : "with";
      end = Math.max(end, cue.delay + cue.ms);
      return { index: cue.index, kind: cue.kind, effect: cue.effect, when };
    });
    return { number: step.number, entries };
  });
}

const stepPatch = (kind: SlideCueKind, step: number): SlideElementPatch =>
  kind === "build" ? { step } : kind === "exit" ? { exitStep: step } : { emphasisStep: step };

const chain = (
  body: string,
  edits: ReadonlyArray<(body: string) => SlideMotionEdit>,
): SlideMotionEdit => {
  let current = body;
  for (const edit of edits) {
    const result = edit(current);
    if (!result.ok) return result;
    current = result.body;
  }
  return slideMotionNormalised(current);
};

/** Every cue numbered after `after` moved one step later, to open a step there. */
const opened = (body: string, after: number) =>
  slideMotionOf(body).elements.map((element) => (page: string) => {
    const patch: Record<string, number> = {};
    if (element.build !== null && element.build.step > after) patch.step = element.build.step + 1;
    if (element.exit !== null && element.exit.step > after) patch.exitStep = element.exit.step + 1;
    if (element.emphasis !== null && element.emphasis.step > after) {
      patch.emphasisStep = element.emphasis.step + 1;
    }
    return Object.keys(patch).length === 0
      ? { ok: true as const, body: page }
      : slideElementMotionSet(page, element.index, patch);
  });

/** Sets when one cue plays, moving it between steps and setting its delay to match. */
export function slideCueWhenSet(
  body: string,
  index: SlideChildIndex,
  kind: SlideCueKind,
  when: SlideCueWhen,
): SlideMotionEdit {
  const motion = slideMotionOf(body);
  const rows = slideStepRows(motion);
  const at = rows.findIndex((row) =>
    row.entries.some((entry) => entry.index === index && entry.kind === kind),
  );
  const row = rows[at];
  if (row === undefined) return { ok: false, reason: "no-element" };
  const position = row.entries.findIndex((entry) => entry.index === index && entry.kind === kind);
  const first = position === 0;
  if (when === "click") {
    if (first) return { ok: true, body };
    return chain(body, [
      ...opened(body, row.number),
      (page) =>
        slideElementMotionSet(page, index, { ...stepPatch(kind, row.number + 1), delay: 0 }),
    ]);
  }
  const target = first ? rows[at - 1] : row;
  if (target === undefined) return { ok: false, reason: "out-of-order" };
  const others = target.entries.filter(
    (entry, place) =>
      !(entry.index === index && entry.kind === kind) && (!first ? place < position : true),
  );
  const end = Math.max(
    0,
    ...others.map((entry) => {
      const element = motion.elements[entry.index];
      return element === undefined ? 0 : element.delay + element.ms;
    }),
  );
  return chain(body, [
    (page) =>
      slideElementMotionSet(page, index, {
        ...stepPatch(kind, target.number),
        delay: when === "after" ? end : 0,
      }),
  ]);
}

/** Moves one cue into the step numbered `step`, to start with that step's click. */
export function slideCueMoved(
  body: string,
  index: SlideChildIndex,
  kind: SlideCueKind,
  step: number,
): SlideMotionEdit {
  return chain(body, [
    (page) => slideElementMotionSet(page, index, { ...stepPatch(kind, step), delay: 0 }),
  ]);
}

/** Moves the step at one place in the order to another place, keeping every cue in its step. */
export function slideStepReordered(body: string, from: number, to: number): SlideMotionEdit {
  let current = body;
  let place = from;
  while (place !== to) {
    const number = slideMotionOf(current).steps[place]?.number;
    if (number === undefined) return { ok: false, reason: "no-element" };
    const later = to > place;
    const result = slideStepMoved(current, number, later ? "later" : "earlier");
    if (!result.ok) return result;
    current = result.body;
    place += later ? 1 : -1;
  }
  return { ok: true, body: current };
}

/** The number to show on each animated element: the place of its first step in the order. */
export function slideStepBadges(
  motion: SlideMotion,
): Array<{ readonly index: SlideChildIndex; readonly text: string }> {
  const place = new Map(motion.steps.map((step, position) => [step.number, position + 1]));
  return motion.elements.flatMap((element) => {
    const places = [element.build, element.emphasis, element.exit]
      .flatMap((cue) => (cue === null ? [] : [place.get(cue.step) ?? 0]))
      .filter((one) => one > 0);
    return places.length === 0 ? [] : [{ index: element.index, text: places.join("·") }];
  });
}
