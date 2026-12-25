import {
  GuestId,
  type RoomBoard,
  type RoomBoardChange,
  type RoomBoardNote,
} from "@t3tools/contracts";

import { randomUUID } from "~/lib/utils";

import { type BoardPeople, boardChangeOf, settleBoardValue } from "../roomBoard.logic";
import type { SlideCommentsLink } from "./SlideComments";
import {
  slideAnchorFollowed,
  slideCommentBoardSpot,
  slideMarksOf,
  slideThreadsOf,
} from "./slideComments.logic";

/** What the board lends the slide editor's comments: its own ways of changing comment threads. */
export interface SlideCommentsDeps {
  readonly board: RoomBoard;
  readonly people: BoardPeople;
  readonly slideIds: ReadonlyArray<string>;
  /** Each "Mark up" note's number, as its page shows it. */
  readonly markNumbers: ReadonlyMap<string, number>;
  readonly opening: string | undefined;
  /** Sends a change to one thread, and says whether the board took it. */
  readonly change: (noteId: string, change: RoomBoardChange) => Promise<boolean>;
  /** Puts a thread as it now is, as moving its pin does. */
  readonly put: (note: RoomBoardNote) => void;
  readonly remove: (noteId: string) => void;
}

/**
 * The board's comment threads on a deck, as the slide editor reads and changes them, and `follow`,
 * which moves the spots on a slide with the elements they were placed on as its page is saved.
 */
export function slideCommentsLink(deps: SlideCommentsDeps): SlideCommentsLink & {
  readonly follow: (slideId: string, before: string, after: string) => void;
} {
  const { board, people, change } = deps;
  const noteOf = (id: string) => board.notes.find((note) => note.id === id);
  return {
    people,
    threads: slideThreadsOf(board, deps.slideIds),
    marks: slideMarksOf(board, deps.slideIds, deps.markNumbers),
    opening: deps.opening,
    add: async (noteId, slideId, spot, text, mentions) => {
      const slide = noteOf(slideId);
      if (slide === undefined) return false;
      const note: RoomBoardNote = {
        id: noteId,
        text,
        kind: "comment",
        ...slideCommentBoardSpot(slide, spot),
        ...(people.viewer === null ? {} : { guestId: GuestId.make(people.viewer) }),
        ...(mentions.length === 0 ? {} : { mentions }),
        anchor: { slide: slideId, ...spot },
      };
      // No line to its card: its pin sits on the slide, and only Ask an agent in the thread, or
      // the person's own choice of cards, takes it to an agent.
      return change(noteId, boardChangeOf({ kind: "note", id: noteId }, settleBoardValue(note)));
    },
    reply: (noteId, text, mentions) =>
      change(noteId, {
        type: "comment.reply",
        noteId,
        replyId: randomUUID(),
        text,
        ...(mentions.length === 0 ? {} : { mentions }),
      }),
    resolve: (noteId, resolved) =>
      void change(noteId, { type: "comment.resolve", noteId, resolved }),
    removeReply: (noteId, replyId) =>
      void change(noteId, { type: "comment.reply.remove", noteId, replyId }),
    remove: deps.remove,
    follow: (slideId, before, after) => {
      if (before === after) return;
      for (const note of board.notes) {
        if (note.kind !== "comment" || note.anchor?.slide !== slideId) continue;
        const anchor = slideAnchorFollowed(note.anchor, before, after);
        if (anchor !== note.anchor) deps.put({ ...note, anchor });
      }
    },
  };
}
