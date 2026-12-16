import {
  ROOM_PRESENT_DRAW_LIMITS,
  type RoomPresentInk,
  type RoomPresentPen,
  type RoomStroke,
} from "@t3tools/contracts";

/** A pen's width on the slide, in the slide's own pixels. */
export const PEN_WIDTHS: Readonly<Record<RoomPresentPen, number>> = {
  thin: 5,
  thick: 12,
  marker: 36,
};

/** How far apart, in slide pixels, two points along a stroke must be to keep both. */
const STEP = 3;
// A batch of a stroke goes at most this often, as a laser's moves do.
export const DRAW_EVERY_MS = 80;

/** A point on a 1920 by 1080 slide from one on 0 to 1, in whole pixels. */
export const slidePixel = (x: number, y: number): readonly [number, number] => [
  Math.round(Math.max(0, Math.min(1, x)) * 1920),
  Math.round(Math.max(0, Math.min(1, y)) * 1080),
];

/** `points` with `[x, y]` after them, unless it is too close to the last or the stroke is full. */
export function strokeWith(points: ReadonlyArray<number>, x: number, y: number) {
  if (points.length >= ROOM_PRESENT_DRAW_LIMITS.pointsPerStroke * 2) return points;
  const lastX = points.at(-2);
  const lastY = points.at(-1);
  if (lastX !== undefined && lastY !== undefined && Math.hypot(x - lastX, y - lastY) < STEP) {
    return points;
  }
  return [...points, x, y];
}

/** An SVG path along a stroke's points; one point is a dot. */
export function strokePath(points: ReadonlyArray<number>): string {
  if (points.length < 2) return "";
  let path = `M${points[0]} ${points[1]}`;
  if (points.length === 2) return `${path}h0.01`;
  for (let at = 2; at + 1 < points.length; at += 2) path += `L${points[at]} ${points[at + 1]}`;
  return path;
}

/** The last stroke drawn under `[x, y]`, with some room around its line; null when none is. */
export function strokeAt(
  strokes: ReadonlyArray<RoomStroke>,
  x: number,
  y: number,
  room = 12,
): RoomStroke | null {
  const near = (stroke: RoomStroke) => {
    const reach = PEN_WIDTHS[stroke.pen] / 2 + room;
    const { points } = stroke;
    for (let at = 0; at + 1 < points.length; at += 2) {
      const ax = points[at] ?? 0;
      const ay = points[at + 1] ?? 0;
      const bx = points[at + 2] ?? ax;
      const by = points[at + 3] ?? ay;
      const length = (bx - ax) ** 2 + (by - ay) ** 2;
      const along =
        length === 0
          ? 0
          : Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length));
      if (Math.hypot(x - (ax + along * (bx - ax)), y - (ay + along * (by - ay))) <= reach) {
        return true;
      }
    }
    return false;
  };
  return strokes.findLast(near) ?? null;
}

/** Whether another stroke may start: the slide and the deck each hold only so much. */
export function drawRoomLeft(
  drawings: ReadonlyMap<string, ReadonlyArray<RoomStroke>>,
  slideId: string,
): boolean {
  if ((drawings.get(slideId)?.length ?? 0) >= ROOM_PRESENT_DRAW_LIMITS.strokesPerSlide) {
    return false;
  }
  let points = 0;
  for (const strokes of drawings.values()) {
    for (const stroke of strokes) points += stroke.points.length / 2;
  }
  return (
    points + ROOM_PRESENT_DRAW_LIMITS.pointsPerStroke <= ROOM_PRESENT_DRAW_LIMITS.pointsPerDeck
  );
}

/** One request of the pen's to the board host: points added to a stroke, or an erase. */
export type DrawSend =
  | {
      readonly type: "draw";
      readonly slideId: string;
      readonly strokeId: string;
      readonly ink: RoomPresentInk;
      readonly pen: RoomPresentPen;
      readonly points: ReadonlyArray<number>;
    }
  | { readonly type: "erase"; readonly slideId: string; readonly strokeId: string | null };

/**
 * Sends the pen's requests one at a time and in order, so a stroke's points arrive as drawn, at
 * most every `DRAW_EVERY_MS`. Points added while one waits go out together with the next. Nothing
 * goes until `ready`, as the board refuses the pen of a page it has not taken as presenter yet;
 * `resume` sends what waited.
 */
export function drawSender(
  send: (request: DrawSend) => Promise<unknown>,
  ready: () => boolean = () => true,
) {
  const queue: Array<DrawSend> = [];
  let busy = false;
  let lastAt = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pump = () => {
    if (busy || timer !== null || !ready()) return;
    const next = queue[0];
    if (next === undefined) return;
    const wait = lastAt + DRAW_EVERY_MS - Date.now();
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = null;
        pump();
      }, wait);
      return;
    }
    queue.shift();
    busy = true;
    lastAt = Date.now();
    void send(next)
      .catch(() => undefined)
      .finally(() => {
        busy = false;
        pump();
      });
  };
  const add = (request: DrawSend) => {
    const last = queue.at(-1);
    if (
      request.type === "draw" &&
      last?.type === "draw" &&
      last.strokeId === request.strokeId &&
      last.slideId === request.slideId &&
      last.points.length + request.points.length <= ROOM_PRESENT_DRAW_LIMITS.pointsPerBatch * 2
    ) {
      queue[queue.length - 1] = { ...last, points: [...last.points, ...request.points] };
    } else queue.push(request);
    pump();
  };
  return Object.assign(add, { resume: pump });
}
