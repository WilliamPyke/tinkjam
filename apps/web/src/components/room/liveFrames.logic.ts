import type { RoomBoardNote } from "@t3tools/contracts";

import { boardNoteSize, type BoardRect } from "./roomBoard.logic";

/** Page frames one board runs at once; the rest show a stand-in. */
export const BOARD_LIVE_FRAMES_MAX = 40;
/** Narrower than this on screen, a card's page shows a stand-in. */
const BOARD_FRAME_MIN_DRAWN_WIDTH = 80;
/** How long a frame stays loaded after it leaves the view, so panning back does not reload it. */
export const FRAME_LINGER_MS = 5_000;

/**
 * The artifact cards whose pages may load: within one screen of the view (`within`) and drawn at
 * least `BOARD_FRAME_MIN_DRAWN_WIDTH` wide, nearest the middle first.
 */
export function boardFramesNear(
  notes: ReadonlyArray<RoomBoardNote>,
  within: BoardRect | null,
  zoom: number,
): ReadonlyArray<string> {
  if (within === null) return [];
  const left = within.x - within.width;
  const top = within.y - within.height;
  const right = within.x + within.width * 2;
  const bottom = within.y + within.height * 2;
  const centre = { x: within.x + within.width / 2, y: within.y + within.height / 2 };
  const near = notes.flatMap((note) => {
    if (note.kind !== "artifact") return [];
    const size = boardNoteSize(note);
    const w = size?.w ?? 0;
    const h = size?.h ?? 0;
    if (w * zoom < BOARD_FRAME_MIN_DRAWN_WIDTH) return [];
    if (note.x + w <= left || note.y + h <= top || note.x >= right || note.y >= bottom) return [];
    return [
      { id: note.id, distance: Math.hypot(note.x + w / 2 - centre.x, note.y + h / 2 - centre.y) },
    ];
  });
  near.sort((a, b) => a.distance - b.distance);
  return near.map(({ id }) => id);
}

/**
 * The frames that run: the first `max` wanted (`top`), then those that left them lately
 * (`lingering`) while room is left under `max`.
 */
export function liveFramesOf(
  top: ReadonlyArray<string>,
  lingering: ReadonlyArray<string>,
  max: number,
): ReadonlySet<string> {
  const live = new Set(top);
  for (const id of lingering) {
    if (live.size >= max) break;
    live.add(id);
  }
  return live;
}

/** How many frames start loading at once; the rest follow a batch at a time. */
export const FRAME_START_BATCH = 8;
export const FRAME_START_GAP_MS = 80;

/**
 * The frames already started that should still run, and up to `batch` more of `live` in its
 * order: forty pages starting in one go freezes the board, so they start a few at a time.
 */
export function startedFramesOf(
  started: ReadonlySet<string>,
  live: ReadonlySet<string>,
  batch: number,
): ReadonlySet<string> {
  const next = new Set<string>();
  let added = 0;
  for (const id of live) {
    if (started.has(id)) next.add(id);
    else if (added < batch) {
      next.add(id);
      added += 1;
    }
  }
  return next.size === started.size && added === 0 ? started : next;
}

const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
const lastHex = (value: string | undefined) => value?.match(HEX)?.at(-1) ?? null;

/**
 * A slide's background colour, read from its page's text without running it: its section's own
 * style, its section rule, else its theme's paper. Null when none names a plain colour.
 */
export function slidePaperColor(body: string): string | null {
  return (
    lastHex(
      /<section\b[^>]*\bstyle\s*=\s*"[^"]*background(?:-color)?\s*:\s*([^;"]+)/i.exec(body)?.[1],
    ) ??
    lastHex(/(?:^|[}\s>])section\s*\{[^}]*background(?:-color)?\s*:\s*([^;}]+)/i.exec(body)?.[1]) ??
    lastHex(/--tj-paper\s*:\s*([^;}]+)/i.exec(body)?.[1])
  );
}

/** Whether words on this colour read better dark than light. */
export function isLightColor(hex: string): boolean {
  const digits = hex.slice(1);
  const full =
    digits.length <= 4
      ? Array.from(digits.slice(0, 3), (digit) => digit + digit).join("")
      : digits.slice(0, 6);
  const channel = (at: number) => Number.parseInt(full.slice(at, at + 2), 16) / 255;
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4) > 0.5;
}
