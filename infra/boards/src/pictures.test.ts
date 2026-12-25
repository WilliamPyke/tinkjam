import {
  CLOUD_BOARD_PICTURE_COPY_MAX,
  CLOUD_BOARD_PICTURE_MAX_BYTES,
  type RoomBoard,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import {
  BOARD_PICTURES_MAX_BYTES,
  BOARD_PICTURES_MAX_COUNT,
  checkNewPicture,
  makePictureId,
  pictureChunks,
  pictureOfPath,
  picturePath,
  pictureResponse,
  picturesIn,
  picturesToCopy,
  pictureTypeOf,
  withPicturesMoved,
  type PictureIndex,
} from "./pictures.ts";

const SHARE = "11111111-2222-3333-4444-555555555555";
const COPY = "66666666-7777-8888-9999-000000000000";
const png = (size = 16) => {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
};
const text = (value: string) => new TextEncoder().encode(value);
const stored = (size: number) => ({ type: "image/png" as const, size, chunks: 1, at: "x" });
const slideWith = (src: string): RoomBoard =>
  ({
    notes: [
      {
        id: "s",
        text: "Slide",
        x: 0,
        y: 0,
        kind: "artifact",
        artifact: { body: `<section><img src="${src}"></section>`, guestId: "g" },
      },
    ],
  }) as unknown as RoomBoard;

describe("pictureTypeOf", () => {
  it("knows an image only by its bytes, and never takes SVG or a page", () => {
    expect(pictureTypeOf(png())).toBe("image/png");
    expect(pictureTypeOf(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(pictureTypeOf(text("GIF89a"))).toBe("image/gif");
    expect(pictureTypeOf(text("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(pictureTypeOf(text("RIFF\0\0\0\0WAVEfmt "))).toBeNull();
    expect(
      pictureTypeOf(text('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')),
    ).toBeNull();
    expect(pictureTypeOf(text("<!doctype html><script>steal()</script>"))).toBeNull();
    expect(pictureTypeOf(new Uint8Array())).toBeNull();
  });
});

describe("checkNewPicture", () => {
  it("refuses what is not an image, or is over the size, in plain words", () => {
    const svg = checkNewPicture({}, text("<svg/>"), new Set());
    expect(Result.isFailure(svg) && svg.failure).toMatchObject({
      status: 400,
      message: expect.stringContaining("PNG"),
    });
    const big = checkNewPicture({}, png(CLOUD_BOARD_PICTURE_MAX_BYTES + 1), new Set());
    expect(Result.isFailure(big) && big.failure).toMatchObject({ reason: "too_large" });
    expect(
      Result.getOrThrow(checkNewPicture({}, png(CLOUD_BOARD_PICTURE_MAX_BYTES), new Set())),
    ).toEqual({
      type: "image/png",
      drop: [],
    });
  });

  it("makes room by dropping only images no card names, and refuses when those are not enough", () => {
    const half = BOARD_PICTURES_MAX_BYTES / 2;
    const index: PictureIndex = { named: stored(half), unnamed: stored(half) };
    expect(Result.getOrThrow(checkNewPicture(index, png(), new Set(["named"])))).toEqual({
      type: "image/png",
      drop: ["unnamed"],
    });
    const full = checkNewPicture(index, png(), new Set(["named", "unnamed"]));
    expect(Result.isFailure(full) && full.failure).toMatchObject({ reason: "limit", status: 409 });

    const many: PictureIndex = Object.fromEntries(
      Array.from({ length: BOARD_PICTURES_MAX_COUNT }, (_, at) => [`p${at}`, stored(1)]),
    );
    const named = new Set(Object.keys(many).slice(1));
    expect(Result.getOrThrow(checkNewPicture(many, png(), named)).drop).toEqual(["p0"]);
  });
});

describe("picture addresses", () => {
  it("names one board and one image, and nothing else", () => {
    const id = makePictureId();
    expect(pictureOfPath(picturePath(SHARE, id))).toEqual({ shareId: SHARE, id });
    expect(pictureOfPath(`${picturePath(SHARE, id)}/x`)).toBeNull();
    expect(pictureOfPath(picturePath(SHARE, "short"))).toBeNull();
    expect(pictureOfPath(picturePath("..", id))).toBeNull();
    expect(makePictureId()).not.toBe(id);
  });

  it("finds this board's images on its cards, and moves them to a copy", () => {
    const id = makePictureId();
    const other = makePictureId();
    const board = {
      notes: [
        ...slideWith(`https://boards.tinkjam.com${picturePath(SHARE, id)}`).notes,
        ...slideWith(`https://boards.tinkjam.com${picturePath(COPY, other)}`).notes,
      ],
    } as unknown as RoomBoard;
    expect([...picturesIn(board, SHARE)]).toEqual([id]);
    const moved = withPicturesMoved(board, SHARE, COPY);
    expect([...picturesIn(moved, SHARE)]).toEqual([]);
    expect([...picturesIn(moved, COPY)].sort()).toEqual([id, other].sort());
  });

  it("copies another board's images to a paste's board: each once, real ids, at most 50", () => {
    const id = makePictureId();
    expect(picturesToCopy(SHARE, COPY, [id, id, "../x", "short"])).toEqual([id]);
    const many = Array.from({ length: 60 }, () => makePictureId());
    expect(picturesToCopy(SHARE, COPY, many)).toEqual(many.slice(0, CLOUD_BOARD_PICTURE_COPY_MAX));
    // Not from itself, and only from a board.
    expect(picturesToCopy(COPY, COPY, [id])).toBeNull();
    expect(picturesToCopy("..", COPY, [id])).toBeNull();
  });
});

describe("storing and serving", () => {
  it("keeps an image in pieces that put it back together", () => {
    const bytes = png(2.5 * 1024 * 1024);
    bytes[bytes.length - 1] = 7;
    const chunks = pictureChunks(bytes);
    expect(chunks.map((chunk) => chunk.byteLength > 1024 * 1024)).toEqual([false, false, false]);
    const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
    let at = 0;
    for (const chunk of chunks) {
      joined.set(chunk, at);
      at += chunk.byteLength;
    }
    expect(joined.every((byte, index) => byte === bytes[index])).toBe(true);
  });

  it("answers only as an image that can run nothing", () => {
    const { headers } = pictureResponse("image/png", png());
    expect(headers.get("content-type")).toBe("image/png");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("content-security-policy")).toContain("sandbox");
    expect(headers.get("cache-control")).toContain("private");
  });
});
