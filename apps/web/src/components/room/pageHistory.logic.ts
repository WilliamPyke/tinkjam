import type { CloudPageHistory, CloudPageVersion, CloudPageVersionBody } from "@t3tools/contracts";
import { createContext } from "react";

import { type BoardPeople, boardAgentName, boardPersonName } from "./roomBoard.logic";

export type PageHistoryAnswer<A> = { readonly value: A } | { readonly problem: string };

/** The versions of a board's pages, where the board keeps them. */
export interface BoardPageHistory {
  /** Whether this person may make a version the page again. */
  readonly canRestore: boolean;
  /** A page's versions, newest first: the first is the page as it is now. */
  readonly list: (noteId: string) => Promise<PageHistoryAnswer<CloudPageHistory>>;
  readonly version: (
    noteId: string,
    versionId: string,
  ) => Promise<PageHistoryAnswer<CloudPageVersionBody>>;
  /** Makes a version the page's newest, answered with the versions then. */
  readonly restore: (
    noteId: string,
    versionId: string,
  ) => Promise<PageHistoryAnswer<CloudPageHistory>>;
}

/** Absent where the board keeps no history of its pages: there a page goes back one step only. */
export const BoardPageHistoryContext = createContext<BoardPageHistory | undefined>(undefined);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86_400_000;
const two = (value: number) => String(value).padStart(2, "0");
const dayOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** The day a version was made, in the viewer's own days: "Today", "Monday", "12 Dec". */
function pageVersionDay(date: Date, now: Date): string {
  const days = Math.round((dayOf(now) - dayOf(date)) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return DAYS[date.getDay()] ?? "";
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? day : `${day} ${date.getFullYear()}`;
}

/** When a version was made, to the minute: "Today 14:02", "Monday 09:12", "12 Dec 09:12". */
function pageVersionWhen(at: string, now: Date): string {
  const date = new Date(at);
  return `${pageVersionDay(date, now)} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** A version's place in the list beside the page: the newest is "Now", today's carry their time. */
export function pageVersionMark(at: string, now: Date, newest: boolean): string {
  if (newest) return "Now";
  const day = pageVersionDay(new Date(at), now);
  return day === "Today" ? pageVersionWhen(at, now) : day;
}

/**
 * Whose a version is: the person for one written by hand, their agent for a reply, and who put it
 * back for one restored. Someone who left the board keeps the name they had.
 */
function pageVersionWho(version: CloudPageVersion, people: BoardPeople): string {
  if (version.restoredFrom !== undefined) {
    return version.restoredBy === undefined ? "Restored" : `Restored by ${version.restoredBy}`;
  }
  const { guestId } = version;
  const here: BoardPeople =
    guestId === undefined || people.guests.some((guest) => guest.id === guestId)
      ? people
      : { ...people, guests: [...people.guests, { id: guestId, name: version.name ?? "Someone" }] };
  if (version.byHand === true) return boardPersonName(here, guestId);
  const agent = boardAgentName(here, guestId);
  return `${agent.charAt(0).toUpperCase()}${agent.slice(1)}`;
}

/** The line that says when a version was made and whose it is. */
export const pageVersionLine = (version: CloudPageVersion, people: BoardPeople, now: Date) =>
  `${pageVersionWhen(version.at, now)} · ${pageVersionWho(version, people)}`;

/** What goes under that line: the version it puts back, else the start of the request behind it. */
export function pageVersionDetail(version: CloudPageVersion, now: Date): string | null {
  if (version.restoredFrom !== undefined) {
    return `The version from ${pageVersionWhen(version.restoredFrom, now)}`;
  }
  const prompt = version.prompt?.trim() ?? "";
  if (prompt !== "") return prompt;
  return version.model ?? null;
}

/** "version 6 of 9": versions count from the oldest, and `index` from the newest. */
export const pageVersionCount = (index: number, total: number) =>
  `version ${total - index} of ${total}`;
