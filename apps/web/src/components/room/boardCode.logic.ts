import type { RoomBoardNote } from "@t3tools/contracts";

import { type BoardAgentStatus, sortBoardAgents } from "./boardAgents.logic";

/** An agent as the Code view lists it. */
export interface BoardCodeRow {
  readonly id: string;
  /** The viewer is the one who sends it work. */
  readonly own: boolean;
  /** Whose it is, as the board names them: "Sam", or the owner's name. */
  readonly whose: string;
  /** What tells one person from another: their id on the board, or nothing for the owner. */
  readonly person: string | undefined;
  readonly status: BoardAgentStatus;
  /** When it last did something, in ms. */
  readonly activity: number;
}

/** One person's agents in the Code view's column. */
export interface BoardCodeGroup<Row> {
  /** Null for the viewer's own, which need no name over them. */
  readonly title: string | null;
  readonly rows: ReadonlyArray<Row>;
}

/**
 * The Code view's column: the viewer's own agents first, then each other person's under their
 * name, people by name. Within a person: what needs the viewer, what is working, then the rest,
 * latest first.
 */
export function boardCodeGroups<Row extends BoardCodeRow>(
  rows: ReadonlyArray<Row>,
): ReadonlyArray<BoardCodeGroup<Row>> {
  const own = sortBoardAgents(rows.filter((row) => row.own));
  const others = new Map<string, { title: string; rows: Array<Row> }>();
  for (const row of rows) {
    if (row.own) continue;
    const key = row.person ?? "";
    const group = others.get(key);
    if (group === undefined) others.set(key, { title: row.whose, rows: [row] });
    else group.rows.push(row);
  }
  return [
    ...(own.length === 0 ? [] : [{ title: null, rows: own }]),
    ...[...others.values()]
      .toSorted((a, b) => a.title.localeCompare(b.title))
      .map((group) => ({ title: group.title, rows: sortBoardAgents(group.rows) })),
  ];
}

/** The agent the Code view opens on when none was picked, or the one picked is gone: the first. */
export function boardCodeShown<Row extends { readonly id: string }>(
  groups: ReadonlyArray<BoardCodeGroup<Row>>,
  picked: string | null,
  /** A narrow window shows the list first, so it opens on nothing. */
  listFirst: boolean,
): Row | undefined {
  const rows = groups.flatMap((group) => group.rows);
  const found = picked === null ? undefined : rows.find((row) => row.id === picked);
  return found ?? (listFirst ? undefined : rows[0]);
}

/**
 * An agent's state in the Code view. One of the viewer's own that their computer says is stopped
 * until they answer needs them, whatever the board has heard of its run.
 */
export const boardCodeStatus = (
  status: BoardAgentStatus,
  waitingOnViewer: boolean,
): BoardAgentStatus =>
  waitingOnViewer && status.kind !== "needs-you" ? { kind: "needs-you", need: "approval" } : status;

/** What an agent is doing now, in words: "Working on Write the brief", "Waiting for you". */
export function boardCodeStateLine(input: {
  readonly status: BoardAgentStatus;
  readonly own: boolean;
  /** Whose it is, for someone else's: "Sam". */
  readonly whose: string;
  /** Who presses Send on a prompt waiting in it. */
  readonly sender: string;
  /** The first task it runs, when it runs any. */
  readonly task: string | undefined;
  /** What it last did to the board, when that still stands. */
  readonly work: string | undefined;
}): string {
  const { status, own } = input;
  switch (status.kind) {
    case "needs-you":
      return status.need === "approval" ? "Waiting for you" : "Waiting for you to press Send";
    case "working":
      return input.task === undefined ? "Working" : `Working on ${input.task}`;
    case "queued":
      return "Waiting its turn";
    case "paused":
      return "Paused";
    case "waiting":
      return own ? "Waiting for you" : `Waiting for ${input.whose}`;
    case "unsent":
      return `Waiting for ${input.sender} to press Send`;
    case "failed":
      return "Failed";
    case "stopped":
      return "Stopped";
    case "offline":
      return own ? "Your computer is not connected" : "Computer offline";
    case "done":
      return input.work === undefined ? "Done" : `Done · ${input.work}`;
    case "ended":
      return "Ended";
    case "idle":
      return "Nothing asked yet";
  }
}

/** How a state reads at a glance: what needs the viewer, what is going, what went wrong. */
export type BoardCodeTone = "wait" | "working" | "failed" | "quiet";

export const boardCodeTone = (status: BoardAgentStatus): BoardCodeTone =>
  status.kind === "needs-you"
    ? "wait"
    : status.kind === "working"
      ? "working"
      : status.kind === "failed"
        ? "failed"
        : "quiet";

/** What the Code view offers the viewer for getting an agent of their own here, or says why not. */
export type BoardCodeOffer = "view-only" | "no-agents-here" | "connect" | "away" | "bring" | "add";

export function boardCodeOffer(input: {
  /** The viewer can only look at this board. */
  readonly viewOnly: boolean;
  /** The board can hold agents at all. */
  readonly holdsAgents: boolean;
  /** The viewer's agent is not on this board, and they can bring it. */
  readonly canBring: boolean;
  /** A computer of the viewer's is connected to their account. */
  readonly hasComputer: boolean;
  /** Their agent was on this board, and the computer it runs on dropped. */
  readonly away: boolean;
  /** The viewer can add another agent of their own. */
  readonly canAdd: boolean;
}): BoardCodeOffer | null {
  if (input.viewOnly) return "view-only";
  if (!input.holdsAgents) return "no-agents-here";
  if (input.canBring) return !input.hasComputer ? "connect" : input.away ? "away" : "bring";
  return input.canAdd ? "add" : null;
}

/** An artifact an agent is connected to, as the Code view's pane offers it. */
export interface BoardCodeArtifact {
  readonly id: string;
  /** Its title; "" for an untitled one. */
  readonly title: string;
  /** When its current version was written, in ms; 0 while it is empty. */
  readonly changedAt: number;
  /** The agent has a line to it, so a reply of its can rewrite it. */
  readonly rewritable: boolean;
}

/**
 * The artifacts an agent box is connected to: those it has a line to, which its replies can
 * rewrite, then those that go with its prompts. Each once, as the artifact a live view shows.
 */
export function boardCodeArtifacts(input: {
  /** The artifacts the box has a line to, in the order the lines were drawn. */
  readonly rewritable: ReadonlyArray<RoomBoardNote>;
  /** The cards that go with the box's prompts, each as the artifact it is or shows, if any. */
  readonly carried: ReadonlyArray<RoomBoardNote | undefined>;
}): ReadonlyArray<BoardCodeArtifact> {
  const found = new Map<string, BoardCodeArtifact>();
  const add = (note: RoomBoardNote | undefined, rewritable: boolean) => {
    if (note === undefined || note.kind !== "artifact" || found.has(note.id)) return;
    found.set(note.id, {
      id: note.id,
      title: note.text.trim(),
      changedAt: note.artifact === undefined ? 0 : Date.parse(note.artifact.updatedAt) || 0,
      rewritable,
    });
  };
  for (const note of input.rewritable) add(note, true);
  for (const note of input.carried) add(note, false);
  return [...found.values()];
}

/**
 * The artifact the pane shows: the one this person picked for the agent while it is still
 * connected, else the one its replies rewrite, else the one changed last.
 */
export function boardCodeArtifactShown(
  artifacts: ReadonlyArray<BoardCodeArtifact>,
  picked: string | undefined,
  rewrites: string | null,
): BoardCodeArtifact | undefined {
  return (
    artifacts.find((artifact) => artifact.id === picked) ??
    artifacts.find((artifact) => artifact.id === rewrites) ??
    artifacts.toSorted((a, b) => b.changedAt - a.changedAt)[0]
  );
}

export const boardCodeArtifactName = (artifact: Pick<BoardCodeArtifact, "title">): string =>
  artifact.title === "" ? "Untitled artifact" : artifact.title;

/** The most artifacts the pane names side by side; more are picked from a menu. */
export const BOARD_CODE_ARTIFACT_TABS = 3;
