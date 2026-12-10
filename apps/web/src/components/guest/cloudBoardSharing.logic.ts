import type {
  CloudBoardLinkSharing,
  CloudBoardRole,
  RoomBoard,
  ThreadGuest,
} from "@t3tools/contracts";

import type { BoardLinks } from "~/guest/boardLinks.logic";

import { artAgentFor } from "../brand/agentArt";
import { boardAgentDriver } from "../room/agentActivity.logic";

export const viewingLabel = (viewing: number) => `${viewing} viewing`;

/** What Share offers one person, each only where the board host would take it from them. */
interface BoardShareControls {
  /** Copy the edit link, to bring a teammate onto the board. */
  readonly copyEditLink: boolean;
  readonly copyViewLink: boolean;
  /** Turn a link on or off, or make it anew, which ends the old one. */
  readonly changeLinks: boolean;
  readonly allowCopies: boolean;
  /** Say who can edit, and remove people. */
  readonly changePeople: boolean;
  readonly deleteBoard: boolean;
  readonly leaveBoard: boolean;
}

/**
 * The host lets anyone who can edit hand on the links it gave them, and leave. Only whoever
 * manages the board (its maker, or an owner of its workspace) changes links, copies and people,
 * and only its maker deletes it: the host answers anyone else `not_maker`.
 */
export function boardShareControls(input: {
  readonly manage: boolean;
  readonly isMaker: boolean;
  readonly links: BoardLinks;
}): BoardShareControls {
  return {
    copyEditLink: typeof input.links.edit === "string",
    copyViewLink: input.links.view !== null,
    changeLinks: input.manage,
    allowCopies: input.manage,
    changePeople: input.manage,
    deleteBoard: input.isMaker,
    leaveBoard: !input.isMaker,
  };
}

/**
 * The line above Share's list of people. The list is everyone who joined, so it counts them all,
 * and says how many are here now once someone else is: the list itself marks who is away.
 * `here` counts this person too.
 */
export function boardPeopleSummary(input: {
  readonly joined: number;
  readonly here: number;
  readonly viewing: number;
}): string {
  const people =
    input.joined <= 1
      ? "Just you so far"
      : input.here <= 1
        ? `${input.joined} people on this board`
        : `${input.joined} people · ${input.here} here now`;
  return input.viewing > 0 ? `${people} · ${viewingLabel(input.viewing)}` : people;
}

/**
 * The board's link sharing: as the host says, or, from an older host, as the links it hands out
 * say. Someone who can only look is handed no edit link, so they read it from the view link alone.
 */
export function boardLinkSharing(
  sharing: CloudBoardLinkSharing | undefined,
  links: BoardLinks,
): CloudBoardLinkSharing {
  if (sharing !== undefined) return sharing;
  if (typeof links.edit === "string") return "edit";
  return links.view === null ? "off" : "view";
}

/**
 * What removing someone leaves open, said in the dialog, or null when link sharing lets nobody in.
 * Removing never changes the links: closing them is the remover's own choice.
 */
export function removalNote(name: string, sharing: CloudBoardLinkSharing): string | null {
  if (sharing === "off") return null;
  return sharing === "edit"
    ? `Link sharing is on: anyone with the link can still join and edit, ${name} too if they kept it.`
    : `Link sharing is on: anyone with the view-only link can still look at the board, ${name} too if they kept it.`;
}

/** What moving someone to view-only leaves open, or null when the link cannot let them edit. */
export const demotionNote = (name: string, sharing: CloudBoardLinkSharing): string | null =>
  sharing === "edit"
    ? `Link sharing lets anyone with the link edit, so ${name} could join again with it to edit.`
    : null;

/** A quiet note beside someone whose own access is lower than the link's, so the list never lies. */
export const linkAccessNote = (role: CloudBoardRole, sharing: CloudBoardLinkSharing) =>
  role === "view" && sharing === "edit" ? "the link lets them edit" : null;

/** An agent someone brought to the board, as the people list names it. */
export interface BoardRosterAgent {
  readonly id: string;
  /** Its box's title, else what kind of agent it is. */
  readonly name: string;
  /** The driver that runs it, for its kind's mark, or null when its model does not say. */
  readonly driver: string | null;
  /** What kind of agent it is ("Claude"), or null when its model does not say. */
  readonly kind: string | null;
}

export interface BoardRosterPerson {
  readonly guest: ThreadGuest;
  readonly you: boolean;
  readonly here: boolean;
  readonly agents: ReadonlyArray<BoardRosterAgent>;
}

/**
 * Who the people list shows: you, then the others here now, then anyone away whose agent is on
 * the board, each with the agents they brought.
 */
export function boardRoster(input: {
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly viewer: string;
  readonly online: ReadonlyArray<string>;
  readonly board: Pick<RoomBoard, "notes"> | undefined;
}): ReadonlyArray<BoardRosterPerson> {
  const boxes = (input.board?.notes ?? []).filter((note) => note.kind === "thread");
  const people = input.guests.map((guest): BoardRosterPerson => {
    const agents = boxes
      .filter((note) => note.guestId === guest.id)
      .map((note): BoardRosterAgent => {
        const driver = boardAgentDriver([
          note.boxModel?.selection.instanceId,
          note.boxModel?.name,
          note.thread?.turns.at(-1)?.model,
        ]);
        const title = note.text.trim();
        const kind = driver === null ? null : (artAgentFor(driver)?.name ?? null);
        return { id: note.id, name: title || kind || "Agent", driver, kind };
      });
    return {
      guest,
      you: guest.id === input.viewer,
      here: guest.id === input.viewer || input.online.includes(guest.id),
      agents,
    };
  });
  const rank = (person: BoardRosterPerson) => (person.you ? 0 : person.here ? 1 : 2);
  return people
    .filter((person) => person.here || person.agents.length > 0)
    .toSorted((left, right) => rank(left) - rank(right));
}
