import {
  ROOM_BOARD_MIN_CARD_SIZE,
  ROOM_BOARD_SHAPES,
  ROOM_BOARD_TEXT_SIZES,
  type RoomBoardNote,
  type RoomBoardShape,
  type RoomBoardSize,
  type RoomBoardTextSize,
  type RoomBoardTextStyle,
} from "@t3tools/contracts";
import {
  ROOM_BOARD_SHAPE_SIZE,
  ROOM_BOARD_TEXT_PX,
  ROOM_BOARD_TEXT_WIDTH,
} from "@t3tools/shared/roomBoard";

import { slideShapeKit } from "./slides/slideShapes.logic";

const SLIDE_SHAPES = slideShapeKit();

/** The slide shape each drawn board shape takes its outline from. */
const DRAWN: Partial<Record<RoomBoardShape, string>> = {
  diamond: "diamond",
  triangle: "triangle",
  speech: "speech",
  arrow: "arrow-right",
};

export const BOARD_SHAPE_NAMES: Readonly<Record<RoomBoardShape, string>> = {
  rectangle: "Rectangle",
  rounded: "Rounded rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
  triangle: "Triangle",
  speech: "Speech bubble",
  arrow: "Arrow",
};

export const BOARD_SHAPE_ORDER: ReadonlyArray<RoomBoardShape> = ROOM_BOARD_SHAPES;

export const BOARD_TEXT_SIZE_NAMES: Readonly<Record<RoomBoardTextSize, string>> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Extra large",
};

export const BOARD_TEXT_SIZE_ORDER: ReadonlyArray<RoomBoardTextSize> = ROOM_BOARD_TEXT_SIZES;

const BOARD_TEXT_MAX_WIDTH = 1200;

/** Plain text restyled, its width scaled with its type size so its lines keep their shape. */
export function restyleBoardText(
  note: Pick<RoomBoardNote, "textStyle" | "size">,
  textStyle: RoomBoardTextStyle,
): Pick<RoomBoardNote, "textStyle" | "size"> {
  const before = note.textStyle?.size;
  if (before === undefined || before === textStyle.size) return { ...note, textStyle };
  const width =
    ((note.size?.w ?? ROOM_BOARD_TEXT_WIDTH) * ROOM_BOARD_TEXT_PX[textStyle.size]) /
    ROOM_BOARD_TEXT_PX[before];
  return { textStyle, size: boardTextWidthSize(Math.min(BOARD_TEXT_MAX_WIDTH, width)) };
}

/** Whether a note is a shape or plain text, which the board draws without a card's paper. */
export const isBoardShapeOrText = (note: Pick<RoomBoardNote, "shape" | "textStyle">): boolean =>
  note.shape !== undefined || note.textStyle !== undefined;

/** A drawn shape's outline in a 100 by 100 box; null for the rectangles and the ellipse. */
export const boardShapePolygon = (
  shape: RoomBoardShape,
): ReadonlyArray<readonly [number, number]> | null => {
  const drawn = DRAWN[shape];
  return drawn === undefined ? null : SLIDE_SHAPES.polygonOf(drawn);
};

/** A drawn shape's outline as SVG points, in a 100 by 100 box. */
export const boardShapePoints = (shape: RoomBoardShape): string =>
  boardShapePolygon(shape)
    ?.map(([x, y]) => `${x},${y}`)
    .join(" ") ?? "";

/** The part of a shape its text sits in: top, right, bottom and left, in percent of the box. */
export function boardShapeTextInset(
  shape: RoomBoardShape,
): readonly [number, number, number, number] {
  const drawn = DRAWN[shape];
  if (drawn !== undefined) return SLIDE_SHAPES.textInsetOf(drawn) ?? [10, 10, 10, 10];
  // An ellipse's text keeps inside the square its curve leaves.
  return shape === "ellipse" ? [15, 15, 15, 15] : [6, 6, 6, 6];
}

type Side = "left" | "right" | "top" | "bottom";

/**
 * Where a line meets a shape's outline: from `point` on its box's `side`, straight in until the
 * outline. A point the outline never reaches across (past a triangle's tip) comes in from the
 * side's middle instead. Rectangles meet their box where it is.
 */
export function boardShapeOutlinePoint(
  shape: RoomBoardShape,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  side: Side,
  point: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } {
  if (shape === "rectangle" || shape === "rounded" || box.width <= 0 || box.height <= 0) {
    return point;
  }
  const across = side === "left" || side === "right";
  // Along the side, from 0 to 100.
  const along = across
    ? ((point.y - box.y) / box.height) * 100
    : ((point.x - box.x) / box.width) * 100;
  const depth = (at: number): number | null => {
    if (shape === "ellipse") {
      const off = (at - 50) / 50;
      if (Math.abs(off) > 1) return null;
      return 50 - 50 * Math.sqrt(1 - off * off);
    }
    const polygon = boardShapePolygon(shape);
    if (polygon === null) return null;
    // Where each edge crosses the line in from this side, as a depth from it.
    let nearest: number | null = null;
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i]!;
      const b = polygon[(i + 1) % polygon.length]!;
      const [aAlong, aAcross] = across ? [a[1], a[0]] : [a[0], a[1]];
      const [bAlong, bAcross] = across ? [b[1], b[0]] : [b[0], b[1]];
      if (at < Math.min(aAlong, bAlong) || at > Math.max(aAlong, bAlong)) continue;
      const t = aAlong === bAlong ? 0 : (at - aAlong) / (bAlong - aAlong);
      const hit = aAcross + (bAcross - aAcross) * t;
      const fromSide = side === "left" || side === "top" ? hit : 100 - hit;
      if (nearest === null || fromSide < nearest) nearest = fromSide;
    }
    return nearest;
  };
  const inset = depth(along) ?? depth(50);
  if (inset === null) return point;
  const atAlong = depth(along) === null ? 50 : along;
  const size = across ? box.width : box.height;
  const inward = (inset / 100) * size;
  if (across) {
    const y = box.y + (atAlong / 100) * box.height;
    return { x: side === "left" ? box.x + inward : box.x + box.width - inward, y };
  }
  const x = box.x + (atAlong / 100) * box.width;
  return { x, y: side === "top" ? box.y + inward : box.y + box.height - inward };
}

/** How much room new plain text is given when it is placed; it grows from there. */
export const BOARD_NEW_TEXT_SIZE: RoomBoardSize = { w: ROOM_BOARD_TEXT_WIDTH, h: 32 };

/** What a new shape or new plain text starts as: a shape at its size, text at medium. */
export const boardNewShapeOrText = (
  tool: "shape" | "text",
  shape: RoomBoardShape,
): Pick<RoomBoardNote, "shape" | "textStyle" | "size"> =>
  tool === "shape" ? { shape, size: ROOM_BOARD_SHAPE_SIZE } : { textStyle: { size: "medium" } };

/**
 * A shape resized with Shift: as `wanted`, but at the shape it had when the drag began, the
 * side dragged furthest setting both. A side's grip moves one side; the other follows.
 */
export function boardEvenResize(
  from: { readonly width: number; readonly height: number },
  edges: { readonly x?: "start" | "end"; readonly y?: "start" | "end" },
  wanted: RoomBoardSize,
): RoomBoardSize {
  const ratio = from.width / from.height;
  const byWidth =
    edges.y === undefined ||
    (edges.x !== undefined &&
      Math.abs(wanted.w / from.width - 1) >= Math.abs(wanted.h / from.height - 1));
  const w = byWidth ? wanted.w : wanted.h * ratio;
  const h = byWidth ? wanted.w / ratio : wanted.h;
  // Kept at least the least side both ways, at the same shape.
  const grow = Math.max(1, ROOM_BOARD_MIN_CARD_SIZE / w, ROOM_BOARD_MIN_CARD_SIZE / h);
  return { w: Math.round(w * grow), h: Math.round(h * grow) };
}

/** Plain text's size once someone gives it a width: its height is its words', never stored. */
export const boardTextWidthSize = (width: number): RoomBoardSize => ({
  w: Math.round(Math.max(ROOM_BOARD_MIN_CARD_SIZE, width)),
  h: ROOM_BOARD_MIN_CARD_SIZE,
});
