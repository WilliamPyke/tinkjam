import {
  CLOUD_BOARD_PICTURE_COPY_MAX,
  CLOUD_BOARD_PICTURE_MAX_BYTES,
  CLOUD_BOARD_PICTURES_ROUTE,
  type RoomBoard,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import { roomFailure, type RoomFailure } from "./room.ts";
import { isShareId } from "./secrets.ts";

/** Under the 2 MiB a stored value may be. */
const PICTURE_CHUNK_BYTES = 1024 * 1024;
export const BOARD_PICTURES_MAX_BYTES = 200 * 1024 * 1024;
export const BOARD_PICTURES_MAX_COUNT = 400;
/** Per person, per minute. */
export const PICTURE_RATE_LIMIT = 30;

export type PictureType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

export interface StoredPicture {
  readonly type: PictureType;
  readonly size: number;
  readonly chunks: number;
  readonly at: string;
}

/** A board's images by id. */
export type PictureIndex = Readonly<Record<string, StoredPicture>>;

const TOO_BIG = "This image is too big. Use one under 5 MB.";
const NOT_AN_IMAGE = "Tinkjam takes PNG, JPEG, GIF and WebP images.";
const BOARD_PICTURES_FULL =
  "This board holds as many images as it can. Delete slides with images you no longer use, then try again.";

const startsWith = (bytes: Uint8Array, at: number, expected: ReadonlyArray<number>) =>
  expected.every((byte, index) => bytes[at + index] === byte);

/** What kind of image `bytes` are, read from the bytes alone; null for anything else, SVG too. */
export function pictureTypeOf(bytes: Uint8Array): PictureType | null {
  if (startsWith(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, 0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, 0, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (
    startsWith(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, 8, [0x57, 0x45, 0x42, 0x50])
  ) {
    return "image/webp";
  }
  return null;
}

const PICTURE_ID = /^[A-Za-z0-9_-]{22}$/;
export const isPictureId = (value: string): boolean => PICTURE_ID.test(value);

/** 128 random bits: the address is the only thing that lets someone read the image. */
export function makePictureId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export const picturePath = (shareId: string, id: string) =>
  `${CLOUD_BOARD_PICTURES_ROUTE}/${shareId}/${id}`;

/** The board and image a GET path names, or null when it names none. */
export function pictureOfPath(path: string): { shareId: string; id: string } | null {
  const prefix = `${CLOUD_BOARD_PICTURES_ROUTE}/`;
  if (!path.startsWith(prefix)) return null;
  const parts = path.slice(prefix.length).split("/");
  if (parts.length !== 2) return null;
  const [shareId = null, id = ""] = parts;
  return isShareId(shareId) && isPictureId(id) ? { shareId, id } : null;
}

const pictureAddresses = (shareId: string) =>
  new RegExp(`${CLOUD_BOARD_PICTURES_ROUTE}/${shareId}/([A-Za-z0-9_-]{22})`, "g");

/** The ids of this board's own images that anything in `value` (a board, or cards) names. */
export function picturesIn(value: unknown, shareId: string): ReadonlySet<string> {
  if (value === undefined) return new Set();
  const text = JSON.stringify(value);
  return new Set(Array.from(text.matchAll(pictureAddresses(shareId)), (match) => match[1] ?? ""));
}

/**
 * Whether `bytes` may be kept as a new image on a board that has `index`: its kind, and which
 * images no card names any more to drop first when the board would hold too many. Deleting a
 * slide keeps its images so Undo can bring them back; they go only when room is needed.
 */
export function checkNewPicture(
  index: PictureIndex,
  bytes: Uint8Array,
  named: ReadonlySet<string>,
): Result.Result<{ type: PictureType; drop: ReadonlyArray<string> }, RoomFailure> {
  if (bytes.byteLength > CLOUD_BOARD_PICTURE_MAX_BYTES) {
    return Result.fail(roomFailure("too_large", TOO_BIG));
  }
  const type = bytes.byteLength === 0 ? null : pictureTypeOf(bytes);
  if (type === null) return Result.fail(roomFailure("bad_request", NOT_AN_IMAGE));
  const fits = (ids: ReadonlyArray<string>) =>
    ids.length + 1 <= BOARD_PICTURES_MAX_COUNT &&
    ids.reduce((total, id) => total + (index[id]?.size ?? 0), bytes.byteLength) <=
      BOARD_PICTURES_MAX_BYTES;
  const ids = Object.keys(index);
  if (fits(ids)) return Result.succeed({ type, drop: [] });
  const kept = ids.filter((id) => named.has(id));
  if (!fits(kept)) return Result.fail(roomFailure("limit", BOARD_PICTURES_FULL));
  return Result.succeed({ type, drop: ids.filter((id) => !named.has(id)) });
}

/** `bytes` in pieces a stored value holds. */
export function pictureChunks(bytes: Uint8Array): ReadonlyArray<Uint8Array> {
  const chunks: Array<Uint8Array> = [];
  for (let at = 0; at < bytes.byteLength; at += PICTURE_CHUNK_BYTES) {
    chunks.push(bytes.slice(at, at + PICTURE_CHUNK_BYTES));
  }
  return chunks;
}

/**
 * The images of board `from` that a paste on board `to` asks to keep: each id once, as many as
 * one request takes. Null when `from` is no board, or is `to` itself.
 */
export function picturesToCopy(
  from: string,
  to: string,
  ids: ReadonlyArray<string>,
): ReadonlyArray<string> | null {
  if (!isShareId(from) || from === to) return null;
  return [...new Set(ids)].filter(isPictureId).slice(0, CLOUD_BOARD_PICTURE_COPY_MAX);
}

/** A copied board's cards, naming the copy's images where they named the source's. */
export function withPicturesMoved(board: RoomBoard, from: string, to: string): RoomBoard {
  if (!isShareId(from) || !isShareId(to)) return board;
  const text = JSON.stringify(board);
  const moved = text.replaceAll(
    `${CLOUD_BOARD_PICTURES_ROUTE}/${from}/`,
    `${CLOUD_BOARD_PICTURES_ROUTE}/${to}/`,
  );
  return moved === text ? board : (JSON.parse(moved) as RoomBoard);
}

/**
 * How an image is answered: only as an image, never as a page that could run anything on this
 * host, kept by the viewer's browser and no shared cache, and loadable from a slide's frame.
 */
export function pictureResponse(type: PictureType, bytes: Uint8Array<ArrayBuffer>): Response {
  return new Response(bytes, {
    headers: {
      "content-type": type,
      "content-length": String(bytes.byteLength),
      "cache-control": "private, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "cross-origin",
      "access-control-allow-origin": "*",
      "referrer-policy": "no-referrer",
    },
  });
}
