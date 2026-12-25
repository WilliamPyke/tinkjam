import { CLOUD_BOARD_PICTURES_ROUTE } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { cloudPicturesElsewhere, cloudPicturesMoved } from "./cloudBoardPictures.logic";

const HOSTS = ["boards.tinkjam.com", "boards.trellium.org"];
const SOURCE = "11111111-2222-3333-4444-555555555555";
const HERE = "66666666-7777-8888-9999-000000000000";
const ONE = "a".repeat(22);
const TWO = "b".repeat(22);
const at = (host: string, board: string, id: string) =>
  `https://${host}${CLOUD_BOARD_PICTURES_ROUTE}/${board}/${id}`;

describe("images on pasted slides", () => {
  const pages = [
    `<img src="${at("boards.tinkjam.com", SOURCE, ONE)}"><img src="${at("boards.tinkjam.com", SOURCE, ONE)}">`,
    `<div style="background:url(${at("boards.trellium.org", SOURCE, TWO)})"></div>`,
    `<img src="${at("boards.tinkjam.com", HERE, TWO)}"><img src="${at("evil.example", SOURCE, TWO)}">`,
  ];

  it("finds those kept with another board on the board host, each once", () => {
    expect(cloudPicturesElsewhere(pages, HERE, HOSTS)).toEqual(new Map([[SOURCE, [ONE, TWO]]]));
    expect(cloudPicturesElsewhere([pages[2]!], HERE, HOSTS).size).toBe(0);
  });

  it("names this board's copies of those it kept, and leaves the rest as they were", () => {
    const moved = cloudPicturesMoved(pages, SOURCE, HERE, new Set([ONE]), HOSTS);
    expect(moved[0]).toBe(
      `<img src="${at("boards.tinkjam.com", HERE, ONE)}"><img src="${at("boards.tinkjam.com", HERE, ONE)}">`,
    );
    expect(moved.slice(1)).toEqual(pages.slice(1));
  });
});
