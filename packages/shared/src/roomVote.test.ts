import { GuestId, ROOM_BOARD_MAX_REACTIONS, type RoomBoard } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { roomBoardWithVoteResults, roomVoteTally } from "./roomVote.ts";

const ada = GuestId.make("ada");

describe("roomVoteTally", () => {
  it("puts the most votes first, keeps the board's order in a tie and leaves out unvoted cards", () => {
    const ballots = [
      new Map([
        ["b", 2],
        ["c", 1],
      ]),
      new Map([["a", 2]]),
    ];
    expect(roomVoteTally(ballots, [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }])).toEqual([
      { noteId: "a", votes: 2 },
      { noteId: "b", votes: 2 },
      { noteId: "c", votes: 1 },
    ]);
  });
});

describe("roomBoardWithVoteResults", () => {
  it("keeps a card's other reactions and as many votes as still fit", () => {
    const others = Array.from({ length: ROOM_BOARD_MAX_REACTIONS - 2 }, () => ({
      emoji: "🎉" as const,
    }));
    const board: RoomBoard = {
      positions: {},
      notes: [{ id: "a", text: "a", x: 0, y: 0, reactions: others }],
    };
    const kept = roomBoardWithVoteResults(
      board,
      new Set(["a"]),
      new Map([[ada, new Map([["a", 5]])]]),
    );
    expect(kept.notes[0]?.reactions).toEqual([
      ...others,
      { emoji: "👍", guestId: ada },
      { emoji: "👍", guestId: ada },
    ]);
    // Results that change nothing keep the board as it was.
    expect(roomBoardWithVoteResults(board, new Set(["a"]), new Map())).toBe(board);
  });
});
