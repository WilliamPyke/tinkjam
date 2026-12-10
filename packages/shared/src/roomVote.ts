import {
  type GuestId,
  ROOM_BOARD_MAX_REACTIONS,
  type RoomBoard,
  type RoomBoardNote,
  type RoomBoardReaction,
  type RoomBoardReactionEmoji,
  type RoomVoteCount,
  type RoomVoteScope,
} from "@t3tools/contracts";

import { roomSectionCards } from "./roomBoard.ts";

/** A vote is the 👍 reaction; a voting session's results are kept as them. */
export const ROOM_BOARD_VOTE: RoomBoardReactionEmoji = "👍";

/**
 * Cards that take votes: anything a reaction goes on, but not a section, a comment pin, a shape
 * or plain text, which show no reactions.
 */
export const roomBoardVotable = (note: RoomBoardNote) =>
  note.section !== true &&
  note.kind !== "comment" &&
  note.shape === undefined &&
  note.textStyle === undefined;

/**
 * The cards a vote covers on the board as it is now: a card added to the board or moved into the
 * section while the vote is open counts too. Chosen cards stay the ones chosen.
 */
export function roomVoteCards(
  board: Pick<RoomBoard, "notes">,
  scope: RoomVoteScope,
): ReadonlyArray<RoomBoardNote> {
  if (scope.kind === "board") return board.notes.filter(roomBoardVotable);
  if (scope.kind === "cards") {
    const chosen = new Set(scope.noteIds);
    return board.notes.filter((note) => chosen.has(note.id) && roomBoardVotable(note));
  }
  const section = board.notes.find((note) => note.id === scope.sectionId);
  return section === undefined ? [] : roomSectionCards(board, section).filter(roomBoardVotable);
}

/** Everyone's votes on each of `cards`, most first; a tie keeps the board's order. */
export function roomVoteTally(
  ballots: Iterable<ReadonlyMap<string, number>>,
  cards: ReadonlyArray<Pick<RoomBoardNote, "id">>,
): ReadonlyArray<RoomVoteCount> {
  const totals = new Map<string, number>();
  for (const ballot of ballots) {
    for (const [noteId, votes] of ballot) totals.set(noteId, (totals.get(noteId) ?? 0) + votes);
  }
  return cards
    .map((card, index) => ({ noteId: card.id, votes: totals.get(card.id) ?? 0, index }))
    .filter((card) => card.votes > 0)
    .sort((left, right) => right.votes - left.votes || left.index - right.index)
    .map(({ noteId, votes }) => ({ noteId, votes }));
}

/**
 * The board once a vote's results are kept on it: on each card the vote covered, the voters'
 * votes, one 👍 each, take the place of the 👍 it had, so its count and "Sort by votes" are the
 * vote's. Other reactions stay; a card past its reactions' cap keeps as many votes as fit.
 */
export function roomBoardWithVoteResults(
  board: RoomBoard,
  cards: ReadonlySet<string>,
  ballots: ReadonlyMap<GuestId, ReadonlyMap<string, number>>,
): RoomBoard {
  let changed = false;
  const notes = board.notes.map((note) => {
    if (!cards.has(note.id)) return note;
    const others = (note.reactions ?? []).filter((reaction) => reaction.emoji !== ROOM_BOARD_VOTE);
    const votes = [...ballots]
      .sort(([left], [right]) => left.localeCompare(right))
      .flatMap(([guestId, ballot]) =>
        Array.from({ length: ballot.get(note.id) ?? 0 }, (): RoomBoardReaction => ({
          emoji: ROOM_BOARD_VOTE,
          guestId,
        })),
      );
    const reactions = [...others, ...votes].slice(0, ROOM_BOARD_MAX_REACTIONS);
    if (JSON.stringify(reactions) === JSON.stringify(note.reactions ?? [])) return note;
    changed = true;
    const { reactions: _old, ...rest } = note;
    return reactions.length === 0 ? rest : { ...rest, reactions };
  });
  return changed ? { ...board, notes } : board;
}
