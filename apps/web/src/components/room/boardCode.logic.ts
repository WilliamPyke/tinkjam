import type { RoomBoardNote } from "@t3tools/contracts";
import { ROOM_UNTITLED_ARTIFACT } from "@t3tools/shared/roomSlides";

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
 * The row of the viewer's own agent that makes their suggestions: the one on that conversation,
 * else their first, since a guest's agent may read from a conversation no box shows.
 */
export function boardCodeSuggestionsRow<Row extends { readonly id: string; readonly own: boolean }>(
  groups: ReadonlyArray<BoardCodeGroup<Row>>,
  keyOf: (id: string) => string | undefined,
  key: string | undefined,
): string | undefined {
  const own = groups.flatMap((group) => group.rows).filter((row) => row.own);
  return (own.find((row) => key !== undefined && keyOf(row.id) === key) ?? own[0])?.id;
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

/** A deck as the Code view's pane shows it: every slide, and those the agent is connected to. */
export interface BoardCodeDeck {
  /** Every slide in the deck, in its order. */
  readonly slides: ReadonlyArray<string>;
  /** Those the agent has a line to or that go with its prompts, in the deck's order. */
  readonly connected: ReadonlyArray<string>;
}

/** An artifact an agent is connected to, as the Code view's pane offers it. */
export interface BoardCodeArtifact {
  readonly id: string;
  /** Its title; "" for an untitled one. A deck's is its section's name. */
  readonly title: string;
  /** When its current version was written, in ms; 0 while it is empty. */
  readonly changedAt: number;
  /** The agent has a line to it, so a reply of its can rewrite it. */
  readonly rewritable: boolean;
  /** Set when it stands for a deck of several slides, which the pane shows together. */
  readonly deck?: BoardCodeDeck;
}

/** The deck a slide is in, as the board reads it. */
export interface BoardCodeDeckOf {
  /** The section that holds it; absent for the slides outside every section. */
  readonly sectionId: string | undefined;
  readonly title: string;
  readonly slides: ReadonlyArray<string>;
}

/** A deck's id among an agent's artifacts: no card's id, since one deck stands for many cards. */
const boardCodeDeckId = (sectionId: string | undefined): string => `deck:${sectionId ?? ""}`;

/**
 * The artifacts an agent box is connected to: those it has a line to, which its replies can
 * rewrite, then those that go with its prompts. Each once, as the artifact a live view shows.
 * Slides of one deck are one entry, the deck, where its first slide would be; a slide alone in its
 * deck stays a slide.
 */
export function boardCodeArtifacts(input: {
  /** The artifacts the box has a line to, in the order the lines were drawn. */
  readonly rewritable: ReadonlyArray<RoomBoardNote>;
  /** The cards that go with the box's prompts, each as the artifact it is or shows, if any. */
  readonly carried: ReadonlyArray<RoomBoardNote | undefined>;
  /** The deck a card is a slide of; undefined for a card that is no slide. */
  readonly deckOf?: (noteId: string) => BoardCodeDeckOf | undefined;
  /** An artifact's name as the board reads it; without, its own title. */
  readonly nameOf?: (note: RoomBoardNote) => string;
}): ReadonlyArray<BoardCodeArtifact> {
  const found = new Map<string, BoardCodeArtifact>();
  const seen = new Set<string>();
  const add = (note: RoomBoardNote | undefined, rewritable: boolean) => {
    if (note === undefined || note.kind !== "artifact" || seen.has(note.id)) return;
    seen.add(note.id);
    const changedAt = note.artifact === undefined ? 0 : Date.parse(note.artifact.updatedAt) || 0;
    const deck = input.deckOf?.(note.id);
    if (deck === undefined || deck.slides.length < 2) {
      const title = input.nameOf?.(note) ?? note.text.trim();
      found.set(note.id, { id: note.id, title, changedAt, rewritable });
      return;
    }
    const id = boardCodeDeckId(deck.sectionId);
    const before = found.get(id);
    const connected = new Set([...(before?.deck?.connected ?? []), note.id]);
    found.set(id, {
      id,
      title: deck.title.trim(),
      changedAt: Math.max(before?.changedAt ?? 0, changedAt),
      rewritable: rewritable || before?.rewritable === true,
      deck: { slides: deck.slides, connected: deck.slides.filter((slide) => connected.has(slide)) },
    });
  };
  for (const note of input.rewritable) add(note, true);
  for (const note of input.carried) add(note, false);
  return [...found.values()];
}

/** Whether an artifact is the card `id` names, or the deck that card is a connected slide of. */
const isOrHolds = (artifact: BoardCodeArtifact, id: string | null | undefined): boolean =>
  id != null && (artifact.id === id || artifact.deck?.connected.includes(id) === true);

/**
 * The artifact the pane shows: the one this person picked for the agent while it is still
 * connected, else the one its replies rewrite, else the one changed last. A slide picked or
 * rewritten shows as its deck.
 */
export function boardCodeArtifactShown(
  artifacts: ReadonlyArray<BoardCodeArtifact>,
  picked: string | undefined,
  rewrites: string | null,
): BoardCodeArtifact | undefined {
  return (
    artifacts.find((artifact) => isOrHolds(artifact, picked)) ??
    artifacts.find((artifact) => isOrHolds(artifact, rewrites)) ??
    artifacts.toSorted((a, b) => b.changedAt - a.changedAt)[0]
  );
}

export const boardCodeArtifactName = (
  artifact: Pick<BoardCodeArtifact, "title" | "deck">,
): string =>
  artifact.title !== ""
    ? artifact.title
    : artifact.deck === undefined
      ? ROOM_UNTITLED_ARTIFACT
      : "Slides";

/**
 * What an agent's replies rewrite, in words: `Replies rewrite "Brief"`, or for a slide of a deck
 * `Replies rewrite slide 3 of "Pitch"`. Null when they rewrite none of its artifacts.
 */
export function boardCodeRewritesLine(
  artifacts: ReadonlyArray<BoardCodeArtifact>,
  rewrites: string | null,
): string | null {
  const artifact = artifacts.find((one) => isOrHolds(one, rewrites));
  if (artifact === undefined || rewrites === null) return null;
  const name = `"${boardCodeArtifactName(artifact)}"`;
  return artifact.deck === undefined
    ? `Replies rewrite ${name}`
    : `Replies rewrite slide ${artifact.deck.slides.indexOf(rewrites) + 1} of ${name}`;
}

/**
 * The slides a deck's pane rings, in the deck's order, and the one it opens scrolled to. Those the
 * agent is connected to when that is only some of the deck; when it is connected to all of it,
 * those it changed last. None ringed: it opens on the first slide.
 */
export function boardCodeDeckMarks(
  deck: BoardCodeDeck,
  /** The slides the agent changed, and when, in ms. */
  changed: ReadonlyArray<{ readonly id: string; readonly at: number }>,
): { readonly marked: ReadonlyArray<string>; readonly open: string | undefined } {
  const some = deck.connected.length < deck.slides.length;
  const latest = Math.max(0, ...changed.map((one) => one.at));
  const ringed = new Set(
    some
      ? deck.connected
      : changed.filter((one) => latest > 0 && one.at === latest).map((one) => one.id),
  );
  const marked = deck.slides.filter((slide) => ringed.has(slide));
  // All of them ringed says nothing about any one.
  if (marked.length === deck.slides.length) return { marked: [], open: deck.slides[0] };
  return { marked, open: marked[0] ?? deck.slides[0] };
}

/** "1 slide", "12 slides". */
export const boardCodeSlideCount = (count: number): string =>
  `${count} ${count === 1 ? "slide" : "slides"}`;

/** The most artifacts the pane names side by side; more are picked from a menu. */
export const BOARD_CODE_ARTIFACT_TABS = 3;

/** Below this the Code view shows the list or one agent, not both (the board's `@xl` query). */
const BOARD_CODE_LIST_ONLY_BELOW = 576;
/** Below this the agents list starts folded, unless the person chose. */
const BOARD_CODE_FOLD_BELOW = 1152;
/** The narrowest a conversation gets beside an artifact. */
const BOARD_CODE_CONVERSATION_MIN_WIDTH = 320;
export const BOARD_CODE_ARTIFACT_MIN_WIDTH = 320;

/** How the Code view lays out at its width: list or agent alone, a folded list, or all of it. */
export const boardCodeLayout = (width: number): "list-only" | "narrow" | "wide" =>
  width < BOARD_CODE_LIST_ONLY_BELOW
    ? "list-only"
    : width < BOARD_CODE_FOLD_BELOW
      ? "narrow"
      : "wide";

/** The list folds where the person folded it, else where the view is narrow; alone, never. */
export const boardCodeListFolded = (
  layout: ReturnType<typeof boardCodeLayout>,
  choice: boolean | null,
): boolean => layout !== "list-only" && (choice ?? layout === "narrow");

/** The widest the artifact pane goes in a row it shares with the conversation. */
export const boardCodeArtifactMaxWidth = (rowWidth: number): number =>
  Math.max(BOARD_CODE_ARTIFACT_MIN_WIDTH, Math.floor(rowWidth) - BOARD_CODE_CONVERSATION_MIN_WIDTH);
