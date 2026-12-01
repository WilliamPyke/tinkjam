import type {
  RoomAudienceEvent,
  RoomDrawEvent,
  RoomPoll,
  RoomQuestion,
  RoomStroke,
} from "@t3tools/contracts";

/** What is drawn over each slide of one deck's presentation, by slide. */
export type PresentDrawings = ReadonlyMap<string, ReadonlyArray<RoomStroke>>;

export const NO_DRAWINGS: PresentDrawings = new Map();

/** The drawings once `event` came: a slide's whole drawing, or points added to one stroke. */
export function withDrawEvent(
  drawings: PresentDrawings,
  event: Pick<RoomDrawEvent, "slideId" | "strokes" | "add">,
): PresentDrawings {
  const next = new Map(drawings);
  if (event.strokes !== undefined) {
    if (event.strokes.length === 0) next.delete(event.slideId);
    else next.set(event.slideId, event.strokes);
    return next;
  }
  const add = event.add;
  if (add === undefined) return drawings;
  const strokes = drawings.get(event.slideId) ?? [];
  const before = strokes.find((stroke) => stroke.id === add.id);
  next.set(
    event.slideId,
    before === undefined
      ? [...strokes, add]
      : strokes.map((stroke) =>
          stroke === before ? { ...before, points: [...before.points, ...add.points] } : stroke,
        ),
  );
  return next;
}

/** A presentation's polls and questions as this page last heard them. */
export interface PresentAudience {
  readonly polls: ReadonlyArray<RoomPoll>;
  readonly questions: ReadonlyArray<RoomQuestion>;
  readonly onScreen: string | null;
}

export const NO_AUDIENCE: PresentAudience = { polls: [], questions: [], onScreen: null };

/** The polls and questions once `event` came; a part it leaves out stays as it was. */
export const withAudienceEvent = (
  audience: PresentAudience,
  event: RoomAudienceEvent,
): PresentAudience => ({
  polls: event.polls ?? audience.polls,
  questions: event.questions ?? audience.questions,
  onScreen: event.onScreen === undefined ? audience.onScreen : event.onScreen,
});
