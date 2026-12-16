import {
  type GuestId,
  ROOM_BOARD_LEGACY_MAX_CARD_SIZE,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomBoardAssignee,
  type RoomBoardNote,
  ScribeMeetingId,
} from "@t3tools/contracts";
import {
  BOARD_SECTION_PADDING,
  BOARD_SECTION_TITLE_HEIGHT,
  BOARD_TIDY_GAP,
  boardGrid,
} from "@t3tools/shared/boardLayout";
import { ROOM_BOARD_NOTE_SIZE, roomBoardNoteSize } from "@t3tools/shared/roomBoard";
import type { ScribeMeetingNote } from "@t3tools/shared/scribeNote";
import * as Schema from "effect/Schema";

import type { BoardRect } from "./roomBoard.logic";

/** Someone a task can be for: the board's owner when `guestId` is absent. */
export interface BoardScribePerson {
  readonly guestId?: GuestId;
  readonly name: string;
}

const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Who on the board an action item's owner is: the one person whose full name is the owner's, or
 * whose first name is when either is a first name alone. Nobody, or more than one: null.
 */
export function boardScribeAssignee(
  owner: string,
  people: ReadonlyArray<BoardScribePerson>,
): RoomBoardAssignee | null {
  const wanted = nameKey(owner);
  if (wanted === "") return null;
  const [wantedFirst, ...wantedRest] = wanted.split(" ");
  const matches = people.filter(({ name }) => {
    const theirs = nameKey(name);
    if (theirs === "") return false;
    if (theirs === wanted) return true;
    const [first, ...rest] = theirs.split(" ");
    return first === wantedFirst && (rest.length === 0 || wantedRest.length === 0);
  });
  const [only] = matches;
  if (matches.length !== 1 || only === undefined) return null;
  return only.guestId === undefined ? {} : { guestId: only.guestId };
}

// What the board refuses in a card's text, but for a line break.
const UNSTORABLE =
  /[\u0000-\u0009\u000B-\u001F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** `text` as a card keeps it: at most `max` long, cut with an ellipsis, never through an emoji. */
export function boardScribeText(text: string, max: number): string {
  const clean = text.replace(UNSTORABLE, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean
    .slice(0, max - 1)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trimEnd()}…`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The meeting's name on the board: its title and its day, as "Pricing sync, 12 Aug 2026". */
export function boardScribeName(note: Pick<ScribeMeetingNote, "title" | "date">): string {
  const title = note.title.trim() === "" ? "Meeting" : note.title.trim();
  const [year, month, day] = note.date.split("-").map(Number);
  const named = MONTHS[(month ?? 0) - 1];
  return year === undefined || day === undefined || named === undefined
    ? title
    : `${title}, ${day} ${named} ${year}`;
}

const COLUMNS = 4;
const OLDER_MAX_COLUMNS = 6;
const isMeetingId = Schema.is(ScribeMeetingId);

export interface BoardScribePlan {
  /** The section first, then its cards, placed from the section's own corner at 0, 0. */
  readonly cards: ReadonlyArray<{ readonly note: RoomBoardNote; readonly rect: BoardRect }>;
  /** The meeting's title, for saying what was added. */
  readonly title: string;
  readonly decisions: number;
  readonly tasks: number;
  readonly shoutOuts: boolean;
  /** Of a note with none of those, whether its summary went down, and how many of its topics. */
  readonly summary: boolean;
  readonly topics: number;
  /** How many decisions, action items, shout-out, summary and topic notes did not fit. */
  readonly leftOut: number;
  /** Whether what was left out was for the section's size, not for the board being full. */
  readonly forSize: boolean;
}

// A card keeps no size, so it shows as one added by hand does.
type Draft = Omit<RoomBoardNote, "id" | "x" | "y" | "guestId">;

/**
 * The section and cards a Scribe note puts down: a note a decision, a task an action item, one
 * note of shout-outs; nothing else of it. A note with none of those, as Scribe now writes them,
 * puts down its summary and topics instead. `older` is a board whose keeper may run an earlier
 * Tinkjam, which takes shorter text and a smaller section.
 */
export function boardScribePlan(input: {
  readonly note: ScribeMeetingNote;
  readonly cardsLeft: number;
  readonly viewer: GuestId | null;
  readonly people: ReadonlyArray<BoardScribePerson>;
  readonly older: boolean;
  readonly newId: () => string;
}): BoardScribePlan {
  const { note, older } = input;
  const maxText = older ? ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH : ROOM_BOARD_NOTE_MAX_LENGTH;
  const maxSide = older ? ROOM_BOARD_LEGACY_MAX_CARD_SIZE : ROOM_BOARD_MAX_SECTION_SIZE;
  const decisions = note.decisions.flatMap((decision): Draft[] => {
    const text = boardScribeText(decision, maxText);
    return text === "" ? [] : [{ text }];
  });
  const tasks = note.actionItems.flatMap((item): Draft[] => {
    const assignee = boardScribeAssignee(item.owner, input.people);
    const text = boardScribeText(
      assignee !== null || item.owner === "" ? item.text : `${item.owner}: ${item.text}`,
      maxText,
    );
    if (text === "") return [];
    return [
      {
        text,
        kind: "task",
        ...(item.done ? { done: true } : {}),
        ...(assignee === null ? {} : { assignee }),
      },
    ];
  });
  const praise = boardScribeText(
    note.shoutOuts.length === 0 ? "" : ["Shout-outs", ...note.shoutOuts].join("\n"),
    maxText,
  );
  const shoutOuts: Draft[] = praise === "" ? [] : [{ text: praise, color: "pink" }];
  const title = note.title.trim() === "" ? "the meeting" : note.title.trim();
  if (decisions.length + tasks.length + shoutOuts.length === 0) {
    return boardScribeTopicsPlan({ ...input, maxText, maxSide, title });
  }
  const wanted = decisions.length + tasks.length + shoutOuts.length;
  const none = {
    cards: [],
    title,
    decisions: 0,
    tasks: 0,
    shoutOuts: false,
    summary: false,
    topics: 0,
    leftOut: wanted,
    forSize: false,
  };
  // The section is a card too.
  let room = Math.min(wanted, input.cardsLeft - 1);
  if (room < 1) return none;

  const laidOut = (count: number, columns: number) => {
    const groups = [
      decisions.slice(0, count),
      tasks.slice(0, Math.max(0, count - decisions.length)),
      shoutOuts.slice(0, Math.max(0, count - decisions.length - tasks.length)),
    ];
    let top = BOARD_SECTION_PADDING + BOARD_SECTION_TITLE_HEIGHT;
    let width = 0;
    const placed = groups.flatMap((group) => {
      if (group.length === 0) return [];
      const grid = boardGrid(
        group.map((draft, index) => {
          const size = roomBoardNoteSize(draft);
          return { ref: String(index), rect: { x: 0, y: 0, width: size.w, height: size.h } };
        }),
        columns,
      );
      const at = grid.at({ x: BOARD_SECTION_PADDING, y: top });
      top += grid.height + BOARD_TIDY_GAP;
      width = Math.max(width, grid.width);
      return group.flatMap((draft, index) => {
        const spot = at[index];
        return spot === undefined ? [] : [{ draft, x: spot.x, y: spot.y }];
      });
    });
    return {
      groups,
      placed,
      size: {
        w: Math.max(width, ROOM_BOARD_NOTE_SIZE.w * 2 + BOARD_TIDY_GAP) + BOARD_SECTION_PADDING * 2,
        h: top - BOARD_TIDY_GAP + BOARD_SECTION_PADDING,
      },
    };
  };
  let columns = COLUMNS;
  let layout = laidOut(room, columns);
  let forSize = false;
  while (layout.size.h > maxSide || layout.size.w > maxSide) {
    if (layout.size.h > maxSide && columns < OLDER_MAX_COLUMNS) columns += 1;
    else {
      room -= 1;
      forSize = true;
    }
    if (room < 1) return { ...none, forSize: true };
    layout = laidOut(room, columns);
  }

  const owned = input.viewer === null ? {} : { guestId: input.viewer };
  const section: RoomBoardNote = {
    id: input.newId(),
    text: boardScribeText(boardScribeName(note), maxText),
    x: 0,
    y: 0,
    ...owned,
    section: true,
    // So anyone on the board can find the meeting again; a note may name none a board takes.
    ...(isMeetingId(note.meetingId) ? { meetingId: note.meetingId } : {}),
    size: layout.size,
  };
  const [someDecisions = [], someTasks = [], someShoutOuts = []] = layout.groups;
  return {
    cards: [
      { note: section, rect: { x: 0, y: 0, width: layout.size.w, height: layout.size.h } },
      ...layout.placed.map(({ draft, x, y }) => {
        const size = roomBoardNoteSize(draft);
        return {
          note: { id: input.newId(), x, y, ...owned, ...draft },
          rect: { x, y, width: size.w, height: size.h },
        };
      }),
    ],
    title,
    decisions: someDecisions.length,
    tasks: someTasks.length,
    shoutOuts: someShoutOuts.length > 0,
    summary: false,
    topics: 0,
    leftOut: wanted - room,
    forSize,
  };
}

// About a screen of cards a column holds before the next starts to its right.
const TOPIC_COLUMN_HEIGHT = ROOM_BOARD_NOTE_SIZE.h * 4 + BOARD_TIDY_GAP * 3;
const SUMMARY_WIDTH = ROOM_BOARD_NOTE_SIZE.w * 2 + BOARD_TIDY_GAP;

/** A summary's card: two notes wide, and as tall as its words need, up to a column. */
const summaryDraft = (text: string): Draft => {
  const rows = Math.min(4, Math.max(1, Math.ceil(text.length / 200)));
  return {
    text,
    size: {
      w: SUMMARY_WIDTH,
      h: ROOM_BOARD_NOTE_SIZE.h * rows + BOARD_TIDY_GAP * (rows - 1),
    },
  };
};

/**
 * A note written as topics: its summary first, then a column for each topic, a blue note of its
 * title over a note for each point, left to right. A topic runs on into the next column past
 * about a screen. A topic with no points, as one only quoting someone, stays off.
 */
function boardScribeTopicsPlan(input: {
  readonly note: ScribeMeetingNote;
  readonly cardsLeft: number;
  readonly viewer: GuestId | null;
  readonly newId: () => string;
  readonly maxText: number;
  readonly maxSide: number;
  readonly title: string;
}): BoardScribePlan {
  const { note, maxText, maxSide, title } = input;
  const summary = boardScribeText(note.summary, maxText);
  const groups: ReadonlyArray<ReadonlyArray<Draft>> = [
    ...(summary === "" ? [] : [[summaryDraft(summary)]]),
    ...note.topics.flatMap((topic) => {
      const points = topic.points.flatMap((point): Draft[] => {
        const text = boardScribeText(point, maxText);
        return text === "" ? [] : [{ text }];
      });
      const heading = boardScribeText(topic.title, maxText);
      return points.length === 0 || heading === ""
        ? []
        : [[{ text: heading, color: "blue" } satisfies Draft, ...points]];
    }),
  ];
  const wanted = groups.reduce((total, group) => total + group.length, 0);
  const none = {
    cards: [],
    title,
    decisions: 0,
    tasks: 0,
    shoutOuts: false,
    summary: false,
    topics: 0,
    leftOut: wanted,
    forSize: false,
  };
  const top = BOARD_SECTION_PADDING + BOARD_SECTION_TITLE_HEIGHT;
  const laidOut = (count: number, columnHeight: number) => {
    let left = count;
    let x = BOARD_SECTION_PADDING;
    let bottom = top;
    const placed: Array<{ readonly draft: Draft; readonly x: number; readonly y: number }> = [];
    const taken = groups.flatMap((group) => {
      // A topic's title goes down only with a point under it.
      const some = group.slice(0, left > 1 || group.length === 1 ? left : 0);
      left -= some.length;
      if (some.length === 0) return [];
      let y = top;
      let width = 0;
      for (const draft of some) {
        const size = roomBoardNoteSize(draft);
        if (y > top && y + size.h > top + columnHeight) {
          x += width + BOARD_TIDY_GAP;
          y = top;
          width = 0;
        }
        placed.push({ draft, x, y });
        width = Math.max(width, size.w);
        y += size.h + BOARD_TIDY_GAP;
        bottom = Math.max(bottom, y - BOARD_TIDY_GAP);
      }
      x += width + BOARD_TIDY_GAP;
      return [some];
    });
    return {
      taken,
      placed,
      size: {
        w:
          Math.max(x - BOARD_TIDY_GAP, BOARD_SECTION_PADDING + SUMMARY_WIDTH) +
          BOARD_SECTION_PADDING,
        h: bottom + BOARD_SECTION_PADDING,
      },
    };
  };
  // The section is a card too.
  let room = Math.min(wanted, input.cardsLeft - 1);
  if (room < 1) return none;
  let columnHeight = TOPIC_COLUMN_HEIGHT;
  let layout = laidOut(room, columnHeight);
  let forSize = false;
  const tallest = maxSide - top - BOARD_SECTION_PADDING;
  while (layout.size.w > maxSide || layout.size.h > maxSide) {
    // Too wide: taller columns while they fit, then fewer cards.
    const taller = columnHeight + ROOM_BOARD_NOTE_SIZE.h + BOARD_TIDY_GAP;
    if (layout.size.h <= maxSide && taller <= tallest) columnHeight = taller;
    else {
      room -= 1;
      forSize = true;
    }
    if (room < 1) return { ...none, forSize: true };
    layout = laidOut(room, columnHeight);
  }
  const put = layout.placed.length;
  if (put === 0) return none;

  const owned = input.viewer === null ? {} : { guestId: input.viewer };
  const section: RoomBoardNote = {
    id: input.newId(),
    text: boardScribeText(boardScribeName(note), maxText),
    x: 0,
    y: 0,
    ...owned,
    section: true,
    ...(isMeetingId(note.meetingId) ? { meetingId: note.meetingId } : {}),
    size: layout.size,
  };
  const withSummary = summary !== "" && layout.taken.length > 0;
  return {
    cards: [
      { note: section, rect: { x: 0, y: 0, width: layout.size.w, height: layout.size.h } },
      ...layout.placed.map(({ draft, x, y }) => {
        const size = roomBoardNoteSize(draft);
        return {
          note: { id: input.newId(), x, y, ...owned, ...draft },
          rect: { x, y, width: size.w, height: size.h },
        };
      }),
    ],
    title,
    decisions: 0,
    tasks: 0,
    shoutOuts: false,
    summary: withSummary,
    topics: layout.taken.length - (withSummary ? 1 : 0),
    leftOut: wanted - put,
    forSize,
  };
}

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** What to tell someone after a Scribe note was dropped or pasted. */
export function boardScribeSaid(
  plan: Omit<BoardScribePlan, "cards">,
  maxCards: number,
): {
  readonly type: "success" | "info";
  readonly title: string;
  readonly description?: string;
} {
  const parts = [
    plan.summary ? "the summary" : null,
    plan.topics === 0 ? null : counted(plan.topics, "topic"),
    plan.decisions === 0 ? null : counted(plan.decisions, "decision"),
    plan.tasks === 0 ? null : counted(plan.tasks, "task"),
    plan.shoutOuts ? "shout-outs" : null,
  ].filter((part) => part !== null);
  if (parts.length === 0) {
    return plan.leftOut === 0
      ? {
          type: "info",
          title: `Nothing to add from ${plan.title}`,
          description: "This Scribe note has no summary, topics, decisions or tasks.",
        }
      : {
          type: "info",
          title: `Nothing was added from ${plan.title}`,
          description: `The board holds ${maxCards} cards at most. Delete some, then try again.`,
        };
  }
  const list =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  const title = `Added ${list} from ${plan.title}`;
  if (plan.leftOut === 0) return { type: "success", title };
  return {
    type: "info",
    title,
    description: `${plan.leftOut} did not fit. ${
      plan.forSize
        ? "This board is kept on a computer that may take a smaller section."
        : `The board holds ${maxCards} cards at most.`
    }`,
  };
}

const MARKDOWN_FILE = /\.(md|markdown)$/i;
// A Scribe note is a few thousand characters; a file past this is not read.
const MARKDOWN_FILE_MAX_BYTES = 2_000_000;

/** Whether something being dragged over the board may be a markdown file. */
export const draggingMarkdown = (data: DataTransfer | null): boolean =>
  data !== null &&
  Array.from(data.items).some(
    (item) => item.kind === "file" && /^text\/(x-)?markdown$/.test(item.type),
  );

/** The first markdown file among files someone dropped, small enough to read, or null. */
export function markdownFileOf(data: DataTransfer | null): File | null {
  if (data === null) return null;
  return (
    Array.from(data.files).find(
      (file) => MARKDOWN_FILE.test(file.name) && file.size <= MARKDOWN_FILE_MAX_BYTES,
    ) ?? null
  );
}
