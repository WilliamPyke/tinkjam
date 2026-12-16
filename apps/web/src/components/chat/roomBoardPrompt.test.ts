import { GuestId, type RoomBoard, roomBoardNoteRef } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { boardContextCards } from "./roomBoardPrompt";

const sam = GuestId.make("guest:sam");
const board = {
  positions: {},
  notes: [
    { id: "owners", text: "Ship", x: 0, y: 0 },
    { id: "sams", text: "Plan", x: 0, y: 0, guestId: sam },
  ],
} as unknown as RoomBoard;
const cards = ["owners", "sams"].map((id) => ({
  ref: roomBoardNoteRef(id),
  sharedLabel: id,
  text: id,
}));
const mine = (user?: string | null) =>
  boardContextCards(board, [], cards, undefined, user).map((card) => card.mine === true);

describe("boardContextCards", () => {
  it("marks only the cards of the person whose agent gets them as theirs", () => {
    expect(mine(null)).toEqual([true, false]);
    expect(mine(sam)).toEqual([false, true]);
    // Cards a guest sends the owner's agent are nobody's own words there.
    expect(mine()).toEqual([false, false]);
  });
});
