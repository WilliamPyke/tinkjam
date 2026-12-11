import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  GuestRedeemRequest,
  ROOM_ARTIFACT_MAX_LENGTH,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  ROOM_SLIDE_MAX_LENGTH,
  RoomBoard,
  RoomBoardAgentAddInput,
  RoomBoardAgentUpdateInput,
  RoomBoardChange,
  RoomCodeState,
  roomCodeStateOf,
} from "./guestShare.ts";

const isRedeem = Schema.is(GuestRedeemRequest);
const isCodeState = Schema.is(RoomCodeState);

describe("artifact.write", () => {
  const isChange = Schema.is(RoomBoardChange);
  const write = (body: string) => ({ type: "artifact.write", noteId: "a", body });
  const slide = (length: number) => {
    const page = `<!DOCTYPE html><html><head><meta content="slide" name="Tinkjam"></head><body>`;
    return page + "x".repeat(length - page.length);
  };

  it("takes a slide longer than any other page, up to a slide's own limit", () => {
    expect(isChange(write("x".repeat(ROOM_ARTIFACT_MAX_LENGTH)))).toBe(true);
    expect(isChange(write("x".repeat(ROOM_ARTIFACT_MAX_LENGTH + 1)))).toBe(false);
    expect(isChange(write(slide(ROOM_SLIDE_MAX_LENGTH)))).toBe(true);
    expect(isChange(write(slide(ROOM_SLIDE_MAX_LENGTH + 1)))).toBe(false);
    // A page that only mentions slides past its head is not one.
    const body = `<html><head></head><body><meta name="tinkjam" content="slide">`;
    expect(isChange(write(body + "x".repeat(ROOM_ARTIFACT_MAX_LENGTH)))).toBe(false);
  });
});

describe("a card's text", () => {
  const isChange = Schema.is(RoomBoardChange);
  const isAgentAdd = Schema.is(RoomBoardAgentAddInput);
  const put = (text: string) => ({ type: "note.put", noteId: "n", text, x: 0, y: 0 });
  const reply = (text: string) => ({ type: "comment.reply", noteId: "c", replyId: "r", text });
  // Characters JSON writes as six: a control character, and half an emoji.
  const control = String.fromCharCode(1);
  const half = String.fromCharCode(0xd83d);
  const emoji = String.fromCharCode(0xd83d, 0xde00);
  const older = "x".repeat(ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH);

  it("takes up to its limit, and past the older one nothing JSON writes as six characters", () => {
    for (const change of [put, reply]) {
      expect(isChange(change("x".repeat(ROOM_BOARD_NOTE_MAX_LENGTH)))).toBe(true);
      expect(isChange(change("x".repeat(ROOM_BOARD_NOTE_MAX_LENGTH + 1)))).toBe(false);
      // A text no longer than before may hold them, as it could.
      expect(isChange(change(control.repeat(ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH)))).toBe(true);
      expect(isChange(change(older + control))).toBe(false);
      expect(isChange(change(older + half))).toBe(false);
      expect(isChange(change(`${older}${emoji}\n\t"`))).toBe(true);
    }
    const card = (text: string) => isAgentAdd({ cards: [{ text }] });
    expect(card("x".repeat(ROOM_BOARD_NOTE_MAX_LENGTH))).toBe(true);
    expect(card(`${older}${control}x`)).toBe(false);
  });
});

describe("roomCodeStateOf", () => {
  const status = {
    isRepo: true,
    refName: "fix/login",
    hasUpstream: true,
    aheadCount: 1,
    behindCount: 0,
    hasWorkingTreeChanges: false,
    pr: null,
  };
  const changesUrlOf = (branch: string) => `https://github.com/acme/app/compare/${branch}`;
  const pr = (state: string) => ({ number: 7, url: "https://github.com/acme/app/pull/7", state });

  it("names the page that compares a branch its remote has, until a pull request is open", () => {
    const changesUrl = "https://github.com/acme/app/compare/fix/login";
    expect(roomCodeStateOf(status, null, changesUrlOf)?.changesUrl).toBe(changesUrl);
    expect(roomCodeStateOf({ ...status, pr: pr("merged") }, null, changesUrlOf)?.changesUrl).toBe(
      changesUrl,
    );
    expect(roomCodeStateOf({ ...status, pr: pr("open") }, null, changesUrlOf)).toEqual({
      branch: "fix/login",
      synced: false,
      ahead: 1,
      behind: 0,
      pullRequest: { number: 7, url: "https://github.com/acme/app/pull/7" },
    });
    // A branch only on this computer has no page to compare.
    expect(
      roomCodeStateOf({ ...status, hasUpstream: false }, null, changesUrlOf)?.changesUrl,
    ).toBeUndefined();
    expect(roomCodeStateOf(status, null)?.changesUrl).toBeUndefined();
    for (const unsafe of ["javascript:alert(1)", `https://github.com/${"x".repeat(2_048)}`]) {
      expect(roomCodeStateOf(status, null, () => unsafe)?.changesUrl).toBeUndefined();
      expect(isCodeState({ branch: "fix/login", synced: true, changesUrl: unsafe })).toBe(false);
    }
  });
});

describe("board tool inputs", () => {
  const failure = (exit: Exit.Exit<unknown, Schema.SchemaError>) =>
    Exit.isFailure(exit) ? String(exit.cause) : "";
  const changes = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `t${index}`, status: "doing" }));
  const cards = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ text: `${index}` }));

  // An agent that turns 20 notes into tasks then plans them sends one change for each note and
  // one more for each task; a cap it trips must say how to recover.
  it("takes an update for every card one add makes, and says how to send more", () => {
    const update = Schema.decodeUnknownExit(RoomBoardAgentUpdateInput);
    expect(Exit.isSuccess(update({ changes: changes(40) }))).toBe(true);
    expect(failure(update({ changes: changes(41) }))).toContain(
      "At most 40 changes per call; send the rest in a second call.",
    );
    const add = Schema.decodeUnknownExit(RoomBoardAgentAddInput);
    expect(Exit.isSuccess(add({ cards: cards(20) }))).toBe(true);
    expect(failure(add({ cards: cards(21) }))).toContain(
      "At most 20 cards per call; add the rest in a second call.",
    );
  });
});

describe("RoomBoard", () => {
  it("reads an agent turn's page writes as saved before each kept a stamp", () => {
    const turn = { id: "run:1", boxId: "box:me", at: "2026-12-01T10:00:00.000Z", cards: [] };
    const read = Schema.decodeUnknownSync(RoomBoard);
    const board = (pages: ReadonlyArray<unknown>) => ({
      positions: {},
      notes: [],
      agentTurns: [{ ...turn, pages }],
    });
    expect(read(board(["pg", { id: "qq", was: "abc" }])).agentTurns?.[0]?.pages).toEqual([
      { id: "pg" },
      { id: "qq", was: "abc" },
    ]);
  });
});

describe("GuestRedeemRequest", () => {
  it("accepts a one-line name and rejects names that break the attribution line", () => {
    expect(isRedeem({ credential: "invite", name: "Maya Chen" })).toBe(true);
    for (const name of [
      "Maya\nowner",
      "Maya owner",
      "Maya owner",
      "Maya\u0007",
      "Theo\u202E (owner)",
      "Theo\u2066x",
    ]) {
      expect(isRedeem({ credential: "invite", name })).toBe(false);
    }
  });
});
