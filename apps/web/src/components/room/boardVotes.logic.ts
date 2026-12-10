import type { RoomBoardNote } from "@t3tools/contracts";
import { ROOM_BOARD_VOTE, roomBoardVotable } from "@t3tools/shared/roomVote";

/**
 * A vote is the 👍 reaction: by hand one per person per card, which a second vote takes back. A
 * voting session's results can give a person several on one card.
 */
export const BOARD_VOTE = ROOM_BOARD_VOTE;

/** Cards that take votes; see `roomBoardVotable`. */
export const boardVotable = roomBoardVotable;

export const boardVoteCount = (note: RoomBoardNote) =>
  note.reactions?.filter((reaction) => reaction.emoji === BOARD_VOTE).length ?? 0;

export const boardVotedBy = (note: RoomBoardNote, viewer: string | null) =>
  note.reactions?.some(
    (reaction) => reaction.emoji === BOARD_VOTE && (reaction.guestId ?? null) === viewer,
  ) === true;

/**
 * The cards a vote on a selection toggles: those of it this person has not voted for yet, or,
 * when they voted for all of them already, all of them, which takes the votes back.
 */
export function boardVoteToggles(
  notes: ReadonlyArray<RoomBoardNote>,
  viewer: string | null,
): ReadonlyArray<RoomBoardNote> {
  const votable = notes.filter(boardVotable);
  const unvoted = votable.filter((note) => !boardVotedBy(note, viewer));
  return unvoted.length > 0 ? unvoted : votable;
}

/** Items most-voted first; ties keep the order they came in. */
export const boardByVotes = <T>(items: ReadonlyArray<T>, votesOf: (item: T) => number): Array<T> =>
  items
    .map((item, index) => ({ item, index, votes: votesOf(item) }))
    .toSorted((left, right) => right.votes - left.votes || left.index - right.index)
    .map(({ item }) => item);

/** Alt+V (Option+V on a Mac, by the key's place, since Option types a character there). */
export const isBoardVoteKey = (event: {
  readonly code: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}) => event.code === "KeyV" && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
