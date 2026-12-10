import type {
  CloudDeletedCardKind,
  CloudDeletedCards,
  CloudDeletedGroup,
  CloudDeletedRestoreResult,
  CloudDeletedUndoResult,
} from "@t3tools/contracts";

import type { SlideHistoryAnswer } from "./slides/slideHistory.logic";

/** A board's deleted cards, where its host keeps them; absent where it does not. */
export interface BoardDeletedCards {
  readonly list: () => Promise<SlideHistoryAnswer<CloudDeletedCards>>;
  /** The whole group, or only `cards` of it. */
  readonly restore: (
    group: string,
    cards?: ReadonlyArray<string>,
  ) => Promise<SlideHistoryAnswer<CloudDeletedRestoreResult>>;
  /** Takes back this person's own restore. */
  readonly undo: (restore: string) => Promise<SlideHistoryAnswer<CloudDeletedUndoResult>>;
}

const KIND_NAMES: Readonly<Record<CloudDeletedCardKind, string>> = {
  note: "Note",
  task: "Task",
  link: "Link",
  image: "Image",
  page: "Page",
  slide: "Slide",
  comment: "Comment",
  section: "Section",
  shape: "Shape",
  text: "Text",
};

export const deletedKindName = (kind: CloudDeletedCardKind): string => KIND_NAMES[kind];

export const cardCount = (count: number): string => (count === 1 ? "1 card" : `${count} cards`);

/** "You deleted 3 cards", "Sam deleted 1 card". */
export const deletedGroupTitle = (group: CloudDeletedGroup, viewer: string | null): string =>
  `${group.byId === viewer ? "You" : group.by || "Someone"} deleted ${cardCount(group.cards.length)}`;

/** What a restore says when some cards did not fit; null when all did. */
export const deletedNotFit = (full: number): string | null =>
  full === 0
    ? null
    : `${full === 1 ? "1 card did" : `${full} cards did`} not fit: the board is full. Delete some cards, then restore the rest from Recently deleted.`;
