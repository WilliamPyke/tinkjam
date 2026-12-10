import type { RoomBoardViewport, RoomSummon } from "@t3tools/contracts";
import { createContext, type ReactNode } from "react";

/** Following someone's view of the board, for the pointers' layer and the list of who is on it. */
export interface BoardFollow {
  /** Whose view this board follows, as `boardPersonKey` or `boardAgentKey` names them, or null. */
  readonly following: string | null;
  /** Follows them, or stops following them if this board already does. */
  readonly onFollow: (person: string) => void;
  /** The followed person's view, each time it changes. */
  readonly onView: (viewport: RoomBoardViewport) => void;
  /** The followed person has no view on the board: they closed it, or never opened it. */
  readonly onGone: () => void;
  /** Asks everyone else here to come to this view. Absent where the board cannot carry it. */
  readonly onBringEveryone?: (() => void) | undefined;
  /** Others' asks to come to their view, each time the room's live stream has them. */
  readonly onSummons?: ((summons: ReadonlyArray<RoomSummon>) => void) | undefined;
}

/** The board's follow mode; null outside a board, where nobody can be followed. */
export const BoardFollowContext = createContext<BoardFollow | null>(null);

/** The board's agents count, handed to the top bar's people so it sits beside their faces. */
export const BoardHeaderAgentsContext = createContext<ReactNode>(null);
