import {
  roomBoardNoteRef,
  type RoomBoard,
  type RoomBoardNote,
  type RoomBoardShape,
} from "@t3tools/contracts";
import {
  ROOM_BOARD_SHAPE_COLOR,
  ROOM_BOARD_TEXT_PX,
  roomArtifactSource,
  roomTaskStatus,
} from "@t3tools/shared/roomBoard";
import { roomArtifactNamer } from "@t3tools/shared/roomSlides";

import { boardCardKindName, boardCardLabel } from "./boardCommands.logic";
import { boardLine, boardLineSides, type BoardLineShape } from "./boardLineRoute.logic";
import { boardHtmlText } from "./boardMarkdown.logic";
import { boardShapePolygon, boardShapeTextInset } from "./boardShape.logic";
import { boardLinkTitle } from "./boardSnapshot.logic";
import {
  BOARD_SECTION_SIZE,
  type BoardRect,
  boardBounds,
  boardLineEnds,
  boardLineSlots,
  boardNewNoteSize,
  boardNoteRect,
} from "./roomBoard.logic";

// The paints of the light theme, fixed so an image looks the same whoever made it.
const PAINTS: Readonly<Record<string, string>> = {
  yellow: "#FFE9A8",
  green: "#D4F0D2",
  blue: "#D3E5FB",
  pink: "#FAD4E0",
  purple: "#E5D9F8",
  grey: "#E7E5E4",
};
// The deep shade of each, which outlines a shape and inks plain text.
const DEEP: Readonly<Record<string, string>> = {
  yellow: "#925808",
  green: "#14733A",
  blue: "#1D4ED8",
  pink: "#BE185D",
  purple: "#6D28D9",
  grey: "#57534E",
};
const INK = "#1D1A22";
const MUTED = "#6B6570";
const CANVAS = "#FFF7EC";
const HAIRLINE = "#D9D2C8";
const CARD = "#FFFFFF";
/** The widest a line's label is drawn before it is cut short. */
const LABEL_MAX_WIDTH = 320;
const MARGIN = 48;
// The longest side an image gets, so a large board stays a file a browser can make.
const MAX_SIDE = 6_000;
const FONT = "Inter, ui-sans-serif, system-ui, sans-serif";

const rectOf = (note: RoomBoardNote, drawn: ReadonlyMap<string, BoardRect>): BoardRect => {
  const at = drawn.get(roomBoardNoteRef(note.id));
  if (at !== undefined) return at;
  if (note.shape !== undefined || note.textStyle !== undefined) return boardNoteRect(note);
  const size =
    note.size ??
    (note.section === true ? BOARD_SECTION_SIZE : boardNewNoteSize(note.kind, note.url));
  return { x: note.x, y: note.y, width: size.w, height: size.h };
};

/** Lines of `text` that fit `width`, at most `max`, the last cut with an ellipsis. */
function wrap(context: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: Array<string> = [];
  const piecesOf = (word: string) => {
    const pieces: Array<string> = [];
    let piece = "";
    for (const char of word) {
      const next = `${piece}${char}`;
      if (piece !== "" && context.measureText(next).width > width) {
        pieces.push(piece);
        piece = char;
      } else piece = next;
    }
    pieces.push(piece);
    return pieces;
  };
  let cutOff = false;
  const paragraphs = text.split("\n");
  for (const [paragraphIndex, paragraph] of paragraphs.entries()) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line === "" ? word : `${line} ${word}`;
      if (context.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line !== "") lines.push(line);
      if (context.measureText(word).width <= width) {
        line = word;
        continue;
      }
      const pieces = piecesOf(word);
      lines.push(...pieces.slice(0, -1));
      line = pieces.at(-1) ?? "";
    }
    lines.push(line);
    if (lines.length >= max) {
      cutOff = lines.length > max || paragraphIndex < paragraphs.length - 1;
      break;
    }
  }
  if (lines.length > max) lines.length = max;
  const last = lines.at(-1);
  if (cutOff && last !== undefined) {
    let cut = last;
    while (cut.length > 1 && context.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
    lines[lines.length - 1] = `${cut}…`;
  }
  return lines;
}

function roundRect(context: CanvasRenderingContext2D, rect: BoardRect, radius: number) {
  context.beginPath();
  context.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
}

export function boardPngContents(board: RoomBoard, selection?: ReadonlySet<string>) {
  const notes = board.notes.filter(
    (note) =>
      note.kind !== "comment" &&
      (selection === undefined || selection.has(roomBoardNoteRef(note.id))),
  );
  const refs = new Set(notes.map((note) => roomBoardNoteRef(note.id)));
  const edges = (board.edges ?? []).filter((edge) => refs.has(edge.from) && refs.has(edge.to));
  return { notes, edges };
}

async function drawPicture(context: CanvasRenderingContext2D, rect: BoardRect, url: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) return false;
    const picture = await createImageBitmap(await response.blob());
    try {
      const scale = Math.min(rect.width / picture.width, rect.height / picture.height);
      const width = picture.width * scale;
      const height = picture.height * scale;
      context.save();
      try {
        roundRect(context, rect, 12);
        context.clip();
        context.drawImage(
          picture,
          rect.x + (rect.width - width) / 2,
          rect.y + (rect.height - height) / 2,
          width,
          height,
        );
      } finally {
        context.restore();
      }
      return true;
    } finally {
      picture.close();
    }
  } catch {
    return false;
  }
}

/** A shape's outline as the current path. */
function shapePath(context: CanvasRenderingContext2D, shape: RoomBoardShape, rect: BoardRect) {
  context.beginPath();
  if (shape === "rectangle" || shape === "rounded") {
    const radius = shape === "rounded" ? Math.min(rect.width, rect.height) * 0.2 : 4;
    context.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
    return;
  }
  if (shape === "ellipse") {
    const rx = rect.width / 2;
    const ry = rect.height / 2;
    context.ellipse(rect.x + rx, rect.y + ry, rx, ry, 0, 0, Math.PI * 2);
    return;
  }
  for (const [index, [x, y]] of (boardShapePolygon(shape) ?? []).entries()) {
    const px = rect.x + (x / 100) * rect.width;
    const py = rect.y + (y / 100) * rect.height;
    if (index === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
}

/** Lines of text set in the middle of `box`, as many as fit it. */
function centredLines(
  context: CanvasRenderingContext2D,
  text: string,
  box: BoardRect,
  lineHeight: number,
) {
  const room = Math.max(1, Math.floor(box.height / lineHeight));
  const lines = wrap(context, text, box.width, room);
  let y = box.y + (box.height - lines.length * lineHeight) / 2;
  context.textAlign = "center";
  for (const line of lines) {
    context.fillText(line, box.x + box.width / 2, y);
    y += lineHeight;
  }
  context.textAlign = "start";
}

/**
 * Draws the board or the selected cards and their lines. `drawn` holds where the page drew each
 * card, by its ref, so sizes match.
 */
export async function boardPng(
  board: RoomBoard,
  drawn: ReadonlyMap<string, BoardRect>,
  selection?: ReadonlySet<string>,
): Promise<Blob | null> {
  const { notes, edges } = boardPngContents(board, selection);
  const artifactName = roomArtifactNamer(board);
  const rects = new Map(notes.map((note) => [roomBoardNoteRef(note.id), rectOf(note, drawn)]));
  const bounds = boardBounds([...rects.values()]);
  if (bounds === null) return null;
  const scale = Math.min(2, MAX_SIDE / (Math.max(bounds.width, bounds.height) + MARGIN * 2));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((bounds.width + MARGIN * 2) * scale);
  canvas.height = Math.ceil((bounds.height + MARGIN * 2) * scale);
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.scale(scale, scale);
  context.translate(MARGIN - bounds.x, MARGIN - bounds.y);
  context.fillStyle = CANVAS;
  context.fillRect(
    bounds.x - MARGIN,
    bounds.y - MARGIN,
    bounds.width + MARGIN * 2,
    bounds.height + MARGIN * 2,
  );
  context.textBaseline = "top";

  for (const note of notes.filter((one) => one.section === true)) {
    const rect = rects.get(roomBoardNoteRef(note.id));
    if (rect === undefined) continue;
    roundRect(context, rect, 12);
    // Its background is a soft tint of its paint, as on the board; grey is a section with none.
    const paint =
      note.color === undefined || note.color === "grey" ? undefined : PAINTS[note.color];
    context.fillStyle = paint ?? "rgba(255,255,255,0.5)";
    context.globalAlpha = paint === undefined ? 1 : 0.55;
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = HAIRLINE;
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = INK;
    context.font = `700 18px ${FONT}`;
    context.fillText(note.text.trim() || "Untitled section", rect.x + 4, rect.y - 27);
  }

  const obstacles = notes
    .filter((note) => note.section !== true)
    .map((note) => {
      const ref = roomBoardNoteRef(note.id);
      return { ref, rect: rectOf(note, drawn) };
    });
  const lines = edges.flatMap((edge) => {
    const from = rects.get(edge.from);
    const to = rects.get(edge.to);
    if (from === undefined || to === undefined) return [];
    const around = obstacles
      .filter(({ ref }) => ref !== edge.from && ref !== edge.to)
      .map(({ rect }) => rect);
    const shape: BoardLineShape = edge.shape ?? "curve";
    const sides = boardLineSides(shape, from, to, around);
    return [
      {
        id: edge.id,
        fromRef: edge.from,
        toRef: edge.to,
        from,
        to,
        shape,
        sides,
        around,
        label: edge.label,
      },
    ];
  });
  const slots = boardLineSlots(lines);
  const routes = lines.map(({ id, from, to, shape, sides, around, label }) => {
    const ends = { sides, slots: slots.get(id) };
    return {
      ...boardLine(shape, from, to, ends, around),
      ...boardLineEnds(from, to, ends),
      label,
    };
  });
  context.strokeStyle = MUTED;
  context.fillStyle = MUTED;
  context.lineWidth = 2;
  context.lineCap = "round";
  for (const { path, end, into } of routes) {
    context.stroke(new Path2D(path));
    const size = context.lineWidth * 4.5;
    const baseX = end.x + into.x * size * 0.9;
    const baseY = end.y + into.y * size * 0.9;
    context.beginPath();
    context.moveTo(end.x - into.x * size * 0.1, end.y - into.y * size * 0.1);
    context.lineTo(baseX - (into.y * size) / 2, baseY + (into.x * size) / 2);
    context.lineTo(baseX + (into.y * size) / 2, baseY - (into.x * size) / 2);
    context.closePath();
    context.fill();
  }
  // Labels after every line, so no other line crosses one; the cards still go over them.
  context.font = `500 13px ${FONT}`;
  for (const { label, middle } of routes) {
    if (label === undefined) continue;
    const [text = ""] = wrap(context, label, LABEL_MAX_WIDTH, 1);
    const width = context.measureText(text).width + 20;
    const pill = {
      x: middle.x - width / 2,
      y: middle.y - 12,
      width,
      height: 24,
    };
    roundRect(context, pill, 12);
    context.fillStyle = CARD;
    context.fill();
    context.strokeStyle = HAIRLINE;
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = INK;
    context.fillText(text, pill.x + 10, pill.y + 5);
  }

  for (const note of notes.filter((one) => one.section !== true)) {
    const rect = rects.get(roomBoardNoteRef(note.id));
    if (rect === undefined) continue;
    if (note.shape !== undefined) {
      const color = note.color ?? ROOM_BOARD_SHAPE_COLOR;
      shapePath(context, note.shape, rect);
      context.fillStyle = PAINTS[color] ?? CARD;
      context.fill();
      context.strokeStyle = DEEP[color] ?? MUTED;
      context.lineWidth = 1.5;
      context.stroke();
      const [top, right, bottom, left] = boardShapeTextInset(note.shape);
      context.fillStyle = INK;
      context.font = `500 16px ${FONT}`;
      centredLines(
        context,
        note.text,
        {
          x: rect.x + (rect.width * left) / 100,
          y: rect.y + (rect.height * top) / 100,
          width: (rect.width * (100 - left - right)) / 100,
          height: (rect.height * (100 - top - bottom)) / 100,
        },
        21,
      );
      continue;
    }
    if (note.textStyle !== undefined) {
      const px = ROOM_BOARD_TEXT_PX[note.textStyle.size];
      const color = note.textStyle.color;
      context.fillStyle = color === undefined ? INK : (DEEP[color] ?? INK);
      context.font = `${note.textStyle.bold === true ? 700 : 400} ${px}px ${FONT}`;
      let y = rect.y;
      for (const line of wrap(context, note.text, rect.width, 1_000)) {
        context.fillText(line, rect.x, y);
        y += px * 1.375;
      }
      continue;
    }
    const paper = note.kind === undefined || note.kind === "task";
    roundRect(context, rect, paper ? 4 : 12);
    context.fillStyle = paper
      ? (PAINTS[note.color ?? (note.kind === "task" ? "green" : "yellow")] ?? CARD)
      : CARD;
    context.fill();
    if (!paper) {
      context.strokeStyle = HAIRLINE;
      context.lineWidth = 1;
      context.stroke();
    }
    if (
      note.kind === "link" &&
      note.image !== undefined &&
      note.url !== undefined &&
      (await drawPicture(context, rect, note.url))
    ) {
      continue;
    }
    const inner = rect.width - 24;
    context.fillStyle = INK;
    let y = rect.y + 12;
    if (note.kind === "task") {
      const done = roomTaskStatus(note) === "done";
      context.strokeStyle = INK;
      context.lineWidth = 1.5;
      context.strokeRect(rect.x + 12, y + 1, 14, 14);
      if (done) {
        context.beginPath();
        context.moveTo(rect.x + 15, y + 8);
        context.lineTo(rect.x + 18, y + 12);
        context.lineTo(rect.x + 24, y + 4);
        context.stroke();
      }
    }
    if (!paper) {
      context.font = `600 13px ${FONT}`;
      context.fillStyle = MUTED;
      context.fillText(boardCardKindName(note), rect.x + 12, y);
      y += 20;
      context.fillStyle = INK;
    }
    const body = boardPngCardText(board, note, artifactName(note, ""));
    context.font = `${paper ? 400 : 500} 14px ${FONT}`;
    const indent = note.kind === "task" ? 22 : 0;
    const lineHeight = 19;
    const room = Math.max(1, Math.floor((rect.y + rect.height - 12 - y) / lineHeight));
    for (const line of wrap(context, body, inner - indent, room)) {
      context.fillText(line, rect.x + 12 + indent, y);
      y += lineHeight;
    }
  }

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/** The words a card shows in the picture: a page's as a person reads it, never its markup. */
export function boardPngCardText(board: RoomBoard, note: RoomBoardNote, name: string): string {
  const title =
    note.kind === "link" || note.kind === "pull-request"
      ? boardLinkTitle(note)
      : boardCardLabel(note, name);
  if (note.kind === "artifact") {
    const page = (roomArtifactSource(board, note.id) ?? note).artifact?.body ?? "";
    return `${title}\n${MARKUP.test(page) ? boardHtmlText(page) : page}`;
  }
  if (note.kind === undefined || note.kind === "task") return note.text;
  return note.url === undefined ? title : `${title}\n${note.url}`;
}

const MARKUP = /<[a-z!/][^>]*>/i;

/** Hands the browser a file to save. */
export function saveBoardFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
