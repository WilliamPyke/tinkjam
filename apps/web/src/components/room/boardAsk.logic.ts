import {
  type RoomBoard,
  type RoomBoardAgentTurn,
  type RoomBoardEdge,
  type RoomBoardNote,
} from "@t3tools/contracts";
import { boardSectionDeck, roomDeckAskFits } from "@t3tools/shared/roomSlides";

import {
  BOARD_PROMPT_MAX_CARDS,
  type BoardPromptCard,
  type BoardThreadBox,
  canPromptBoardBox,
  isBoardHtmlArtifact,
} from "./roomBoard.logic";
import { type BoardDeck, boardDeckOf, boardSlideBody, isBoardSlide } from "./boardSlide.logic";

/** The target that adds a thread box beside the selection. Box ids are UUIDs or "thread". */
export const BOARD_ASK_NEW_BOX = "new";

/** How long a card an agent just added or changed keeps its box's mark. */
export const BOARD_AGENT_WORK_MS = 4_000;

/**
 * What an ask about the selection takes: the artifact it edits, the first one selected, even an
 * empty one, whose reply then rewrites it; and the other cards, as a prompt carries them, at most
 * as many as one prompt takes. Thread boxes and sections never go; nor does a card with nothing
 * written. Other artifacts go as cards.
 */
export function boardAskCards(
  notes: ReadonlyArray<RoomBoardNote>,
  toCard: (note: RoomBoardNote) => BoardPromptCard | null,
  /** The ask rewrites a deck, so every artifact goes as a card. */
  deck = false,
): {
  readonly artifact: RoomBoardNote | null;
  readonly cards: ReadonlyArray<BoardPromptCard>;
  readonly left: number;
} {
  const artifact = deck ? null : (notes.find((note) => note.kind === "artifact") ?? null);
  const cards = notes.flatMap((note) => {
    if (note === artifact || note.kind === "thread" || note.section === true) return [];
    const card = toCard(note);
    return card === null ? [] : [card];
  });
  return {
    artifact,
    cards: cards.slice(0, BOARD_PROMPT_MAX_CARDS),
    left: Math.max(0, cards.length - BOARD_PROMPT_MAX_CARDS),
  };
}

/**
 * The deck an ask rewrites whole: a selected section holding slides, or the section whose deck two
 * or more selected slides are in. Null otherwise, and for slides outside every section.
 */
export function boardAskDeck(
  board: RoomBoard,
  selected: ReadonlyArray<RoomBoardNote>,
): (BoardDeck & { readonly sectionId: string }) | null {
  const sectionDeck = (sectionId: string | undefined) => {
    const deck = sectionId === undefined ? undefined : boardSectionDeck(board, sectionId);
    return deck?.sectionId === undefined || deck.slides.length === 0
      ? null
      : { ...deck, sectionId: deck.sectionId };
  };
  for (const note of selected) {
    const deck = note.section === true ? sectionDeck(note.id) : null;
    if (deck !== null) return deck;
  }
  const slides = selected.filter((note) => boardSlideBody(board, note) !== undefined);
  if (slides.length < 2) return null;
  const sections = new Set(slides.map((slide) => boardDeckOf(board, slide.id).sectionId));
  return sections.size === 1 ? sectionDeck([...sections][0]) : null;
}

const BOARD_ASK_DECK_LONG =
  "This deck is long, so the agent gets its first slides in full and the rest as one line each. To change later slides, pick them in the slide editor and ask about those.";

/** What an ask about `deck` says when its slides are more than one ask shows an agent whole. */
export const boardAskDeckNote = (board: RoomBoard, deck: BoardDeck | null): string | null =>
  deck === null ||
  roomDeckAskFits(deck.slides.map((slide) => ({ body: boardSlideBody(board, slide) ?? "" })))
    ? null
    : BOARD_ASK_DECK_LONG;

export interface BoardAskSuggestion {
  readonly label: string;
  /** What is sent when it is picked. */
  readonly prompt: string;
  /** Picked, it adds an empty page and only writes `prompt` in, for this person to send. */
  readonly newPage?: true;
}

const suggestion = (label: string, prompt: string): BoardAskSuggestion => ({ label, prompt });

const BOARD_ASK_NEW_PAGE_PROMPT = "Write this page from the cards I sent.";

/**
 * A few asks that fit what is selected: edits to the artifact the ask rewrites when there is one,
 * else by the kinds of the cards that go.
 */
export function boardAskSuggestions(
  notes: ReadonlyArray<Pick<RoomBoardNote, "kind">>,
  artifact: { readonly artifact?: { readonly body: string } | undefined } | null = null,
  deck = false,
  /** This person can add a page here. */
  canAddPage = false,
): ReadonlyArray<BoardAskSuggestion> {
  if (deck) {
    return [
      suggestion("Make it shorter", "Make this deck shorter, keeping what matters."),
      suggestion("Tighten every slide", "Tighten the words on every slide of this deck."),
      suggestion("Add a summary slide", "Add a last slide that sums up this deck."),
    ];
  }
  if (artifact !== null) {
    const withCards = notes.length > 0;
    const body = artifact.artifact?.body.trim() ?? "";
    if (body === "") {
      return [
        suggestion("Write a first draft", "Write a first draft of this page."),
        ...(withCards
          ? [suggestion("Write it from the cards", "Write this page from the cards I sent.")]
          : []),
        suggestion("Make a web page", "Write this page as a complete web page."),
        suggestion("Make slides", "Make a short slide deck for this."),
      ];
    }
    return [
      suggestion("Rewrite this", "Rewrite this page so it reads clearly."),
      suggestion("Make it shorter", "Make this page shorter, keeping what matters."),
      ...(isBoardSlide(body)
        ? []
        : [
            isBoardHtmlArtifact(body)
              ? suggestion("Make it a document", "Rewrite this page as a plain markdown document.")
              : suggestion("Make it a web page", "Write this page as a complete web page."),
            suggestion("Make it slides", "Turn this page into a short slide deck."),
          ]),
      ...(withCards
        ? [suggestion("Work in the cards", "Rewrite this page to take in the cards I sent.")]
        : []),
    ];
  }
  const one = notes.length === 1;
  const all = (kind: RoomBoardNote["kind"]) => notes.every((note) => note.kind === kind);
  const any = (kind: RoomBoardNote["kind"]) => notes.some((note) => note.kind === kind);
  const these = one ? "this card" : "these cards";
  const summarise = suggestion("Summarise", `Summarise ${these}.`);
  const missing = suggestion("Find what's missing", `Say what is missing from ${these}.`);
  if (all(undefined)) {
    return [
      suggestion("Make tasks", `Make tasks from ${one ? "this note" : "these notes"}.`),
      one
        ? suggestion("Expand on this", "Expand on this note.")
        : suggestion("Group by theme", "Group these notes by theme."),
      summarise,
      ...(canAddPage
        ? [
            {
              label: one ? "Write a page from this" : "Write a page from these",
              prompt: BOARD_ASK_NEW_PAGE_PROMPT,
              newPage: true as const,
            },
          ]
        : []),
    ];
  }
  if (all("task")) {
    return [
      ...(one ? [] : [suggestion("Order by priority", "Order these tasks by priority.")]),
      suggestion(
        "Split into smaller steps",
        `Split ${one ? "this task" : "these tasks"} into smaller steps.`,
      ),
      missing,
    ];
  }
  if (any("code") || any("pull-request")) {
    return [suggestion("Review the changes", "Review these changes."), summarise];
  }
  return [summarise, suggestion("Make tasks", `Make tasks from ${these}.`), missing];
}

export interface BoardAskTarget {
  readonly id: string;
  readonly label: string;
  /** The model the box last ran on, when it ran. */
  readonly model?: string | undefined;
}

/** Where this person can send an ask: their own thread boxes, then a new box when they may add one. */
export function boardAskTargets(
  boxes: ReadonlyArray<BoardThreadBox>,
  viewer: string | null,
  canAddBox: boolean,
  modelOf: (boxId: string) => string | undefined = () => undefined,
): ReadonlyArray<BoardAskTarget> {
  return [
    ...boxes
      .filter((box) => canPromptBoardBox(box, viewer))
      .map((box) => {
        const model = modelOf(box.id);
        return {
          id: box.id,
          label: box.title === "" ? "Untitled agent box" : box.title,
          ...(model === undefined || model.trim() === "" ? {} : { model }),
        };
      }),
    ...(canAddBox ? [{ id: BOARD_ASK_NEW_BOX, label: "New agent box" }] : []),
  ];
}

/**
 * Which target an ask starts on: a box selected with the cards, else the box that already writes
 * the artifact asked about, else the box last asked from here, else the first box, else a new one.
 */
export function boardAskDefaultTarget(
  targets: ReadonlyArray<BoardAskTarget>,
  hints: {
    readonly selectedBoxes: ReadonlyArray<string>;
    readonly artifactBox?: string | null;
    readonly lastUsed: string | null;
  },
): string | null {
  const offered = (id: string | null | undefined): id is string =>
    id !== null && id !== undefined && targets.some((target) => target.id === id);
  const selected = hints.selectedBoxes.find(offered);
  if (selected !== undefined) return selected;
  if (offered(hints.artifactBox)) return hints.artifactBox;
  if (offered(hints.lastUsed)) return hints.lastUsed;
  return (targets.find((target) => target.id !== BOARD_ASK_NEW_BOX) ?? targets[0])?.id ?? null;
}

/** Where a draft for the viewer's own agent goes: a box, or a choice for them to make. */
export type BoardDraftBox =
  | { readonly boxId: string }
  | { readonly pick: ReadonlyArray<string> }
  | null;

/**
 * Which of the viewer's own boxes (`own`, never anyone else's) a draft for their agent goes to:
 * the one selected when exactly one is, else `preferred` (as the box that wrote what is being
 * refreshed), else the one they used last on this board, else the one that ran last, else their
 * only one. With several and nothing to go on, they pick. Null when they have none.
 */
export function boardDraftBox(
  own: ReadonlyArray<{ readonly id: string; readonly ranAt?: string | undefined }>,
  hints: {
    readonly selected: ReadonlyArray<string>;
    readonly preferred?: string | null | undefined;
    readonly lastUsed: string | null;
  },
): BoardDraftBox {
  const ids = own.map((box) => box.id);
  const selected = hints.selected.filter((id) => ids.includes(id));
  if (selected.length === 1 && selected[0] !== undefined) return { boxId: selected[0] };
  for (const hint of [hints.preferred, hints.lastUsed]) {
    if (typeof hint === "string" && ids.includes(hint)) return { boxId: hint };
  }
  const ran = own
    .filter((box) => box.ranAt !== undefined)
    .toSorted((a, b) => (b.ranAt ?? "").localeCompare(a.ranAt ?? ""))[0];
  if (ran !== undefined) return { boxId: ran.id };
  if (ids.length === 0) return null;
  return ids.length === 1 && ids[0] !== undefined ? { boxId: ids[0] } : { pick: ids };
}

/** A section and everything a line from it carries, as refs. */
export interface BoardAskSection {
  readonly ref: string;
  readonly cards: ReadonlyArray<string>;
}

/**
 * The lines an ask draws while the board has room: the box's line to the artifact it edits, then
 * one into the box per card not carried there yet, or one from a section for cards that are all
 * it carries. `going` is every card then carried; one left without does not go.
 */
export function boardAskLines(
  edges: ReadonlyArray<Pick<RoomBoardEdge, "from" | "to">>,
  refs: ReadonlyArray<string>,
  boxRef: string,
  maxEdges: number,
  artifactRef: string | null = null,
  sections: ReadonlyArray<BoardAskSection> = [],
): {
  readonly add: ReadonlyArray<{ readonly from: string; readonly to: string }>;
  readonly going: ReadonlyArray<string>;
} {
  const add: Array<{ readonly from: string; readonly to: string }> = [];
  const going: Array<string> = [];
  const room = () => edges.length + add.length < maxEdges;
  if (
    artifactRef !== null &&
    !edges.some((edge) => edge.from === boxRef && edge.to === artifactRef) &&
    room()
  ) {
    add.push({ from: boxRef, to: artifactRef });
  }
  const asked = new Set(refs);
  const lined = (from: string) =>
    edges.some((edge) => edge.from === from && edge.to === boxRef) ||
    add.some((line) => line.from === from && line.to === boxRef);
  for (const ref of refs) {
    const around = sections.filter((section) => section.cards.includes(ref));
    if (lined(ref) || around.some((section) => lined(section.ref))) {
      going.push(ref);
      continue;
    }
    if (!room()) continue;
    // Only a section that carries nothing else: its line must not take along cards nobody chose.
    const whole = around.find(
      (section) =>
        section.cards.every((card) => asked.has(card)) &&
        section.cards.filter((card) => !lined(card)).length > 1,
    );
    add.push({ from: whole?.ref ?? ref, to: boxRef });
    going.push(ref);
  }
  return { add, going };
}

const sameCard = (
  a: RoomBoardAgentTurn["cards"][number]["after"],
  b: RoomBoardAgentTurn["cards"][number]["after"],
) =>
  a.text === b.text &&
  a.x === b.x &&
  a.y === b.y &&
  a.done === b.done &&
  a.size?.w === b.size?.w &&
  a.size?.h === b.size?.h;

/**
 * The cards an agent turn added or changed between two boards, each with the box whose agent did
 * it. A turn taken back or done again is a person's doing, so it marks nothing.
 */
export function boardAgentWorkFresh(
  before: ReadonlyArray<RoomBoardAgentTurn>,
  after: ReadonlyArray<RoomBoardAgentTurn>,
): ReadonlyArray<{ readonly id: string; readonly boxId: string }> {
  const fresh = new Map<string, string>();
  for (const turn of after) {
    if (turn.undone === true) continue;
    const previous = before.find((candidate) => candidate.id === turn.id);
    if (previous !== undefined && (previous.at === turn.at || previous.undone === true)) continue;
    for (const card of turn.cards) {
      const was = previous?.cards.find((candidate) => candidate.id === card.id);
      if (was === undefined || !sameCard(was.after, card.after)) fresh.set(card.id, turn.boxId);
    }
  }
  return [...fresh].map(([id, boxId]) => ({ id, boxId }));
}

const POPOVER_SIDE_GAP = 12;

/**
 * Where a popover drawn under its anchor (start-aligned, `offset` below) anchors: the selection,
 * with its floating `bar`, while the popover fits below or above; else a flat line beside it,
 * right then left; else a line `room.height` above the bounds' bottom, so it covers only the
 * selection's lower part instead of being cut short by the toolbar.
 */
export function boardPopoverAnchor(
  selected: BoardScreenRect,
  bounds: BoardScreenRect | undefined,
  room: { readonly width: number; readonly height: number },
  offset = 0,
  bar?: BoardScreenRect,
): BoardScreenRect {
  const selection = bar === undefined ? selected : boardPopoverAvoid(selected, bar);
  if (bounds === undefined) return selection;
  const bottom = bounds.y + bounds.height;
  const selectionBottom = selection.y + selection.height;
  if (bottom - selectionBottom >= room.height || selection.y - bounds.y >= room.height) {
    return selection;
  }
  const right = selection.x + selection.width + POPOVER_SIDE_GAP;
  const left = selection.x - POPOVER_SIDE_GAP - room.width;
  const beside =
    right + room.width <= bounds.x + bounds.width ? right : left >= bounds.x ? left : undefined;
  if (beside !== undefined) {
    const besideTop = Math.max(bounds.y, Math.min(selection.y, bottom - room.height));
    return { x: beside, y: besideTop - offset, width: room.width, height: 0 };
  }
  const line = Math.max(bounds.y, Math.min(selectionBottom, bottom - room.height));
  const top = Math.min(selection.y, line);
  return { x: selection.x, y: top, width: selection.width, height: line - top };
}

/**
 * The selection grown to take in its bar: down or up only, keeping the selection's left edge for
 * the popover to align to, while the bar is above or below it; both ways when it is beside it.
 */
function boardPopoverAvoid(selection: BoardScreenRect, bar: BoardScreenRect): BoardScreenRect {
  const top = Math.min(selection.y, bar.y);
  const bottom = Math.max(selection.y + selection.height, bar.y + bar.height);
  const stacked = bar.y >= selection.y + selection.height || bar.y + bar.height <= selection.y;
  if (stacked) return { x: selection.x, y: top, width: selection.width, height: bottom - top };
  const left = Math.min(selection.x, bar.x);
  const right = Math.max(selection.x + selection.width, bar.x + bar.width);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export interface BoardScreenRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
