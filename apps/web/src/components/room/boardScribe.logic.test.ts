import {
  GuestId,
  ROOM_BOARD_LEGACY_MAX_CARD_SIZE,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_NOTE_MAX_LENGTH,
} from "@t3tools/contracts";
import { ROOM_BOARD_NOTE_SIZE, ROOM_BOARD_TASK_SIZE } from "@t3tools/shared/roomBoard";
import type { ScribeMeetingNote } from "@t3tools/shared/scribeNote";
import { describe, expect, it } from "vite-plus/test";

import {
  type BoardScribePlan,
  boardScribeAssignee,
  boardScribeName,
  boardScribePlan,
  boardScribeSaid,
  boardScribeText,
} from "./boardScribe.logic";
import { boardItemsCentredIn } from "./roomBoard.logic";

const rosa = GuestId.make("rosa");
const sam = GuestId.make("sam");
const PEOPLE = [
  { name: "Marc Owner" },
  { guestId: rosa, name: "Rosa Diaz" },
  { guestId: sam, name: "Sam" },
  { guestId: GuestId.make("sam-2"), name: "Sam Lee" },
];
const MEETING: ScribeMeetingNote = {
  meetingId: "0192f3a1-0000-7000-8000-000000000000",
  title: "Pricing sync",
  date: "2026-08-12",
  participants: [],
  decisions: ["Keep the free plan", "Ship annual billing"],
  actionItems: [
    { owner: "rosa", text: "send the price list", done: false, at: "00:12:34" },
    { owner: "Marc Owner", text: "book the follow-up", done: true, at: "" },
    { owner: "Sam", text: "tell support", done: false, at: "" },
    { owner: "", text: "write it up", done: false, at: "" },
  ],
  shoutOuts: ["Jane, for the numbers", "Bo, for the demo"],
  summary: "Not for the board.",
  topics: [{ title: "Not for the board either", points: ["Since it lists decisions"] }],
};
const ids = () => {
  let next = 0;
  return () => `id-${next++}`;
};
const plan = (over: Partial<Parameters<typeof boardScribePlan>[0]> = {}) =>
  boardScribePlan({
    note: MEETING,
    cardsLeft: 100,
    viewer: sam,
    people: PEOPLE,
    older: false,
    newId: ids(),
    ...over,
  });

describe("boardScribeAssignee", () => {
  it.each([
    ["Rosa Diaz", { guestId: rosa }],
    ["ROSA", { guestId: rosa }],
    ["Rosa Smith", null],
    ["marc", {}],
    // Two people answer to Sam.
    ["Sam", null],
    ["Nobody", null],
    ["", null],
  ])("finds who %s is", (owner, expected) => {
    expect(boardScribeAssignee(owner, PEOPLE)).toEqual(expected);
  });
});

describe("boardScribeText", () => {
  it("cuts long text with an ellipsis, never through an emoji, and drops what a card refuses", () => {
    expect(boardScribeText("a\u0000b\n c", 10)).toBe("a b\n c");
    expect(boardScribeText(`${"x".repeat(9)}😀tail`, 11)).toBe(`${"x".repeat(9)}…`);
    expect(boardScribeText("y".repeat(900), ROOM_BOARD_NOTE_MAX_LENGTH)).toHaveLength(
      ROOM_BOARD_NOTE_MAX_LENGTH,
    );
  });
});

describe("boardScribePlan", () => {
  it("makes one section holding a note a decision, a task an action item and one shout-outs note", () => {
    const made = plan();
    const [section, ...inside] = made.cards;
    expect(section?.note).toMatchObject({
      text: "Pricing sync, 12 Aug 2026",
      section: true,
      guestId: sam,
      meetingId: MEETING.meetingId,
    });
    // A note whose id the board would refuse still goes on, as a section of no meeting.
    expect(plan({ note: { ...MEETING, meetingId: "a b" } }).cards[0]?.note).not.toHaveProperty(
      "meetingId",
    );
    expect(inside.map(({ note }) => [note.kind, note.text, note.done, note.assignee])).toEqual([
      [undefined, "Keep the free plan", undefined, undefined],
      [undefined, "Ship annual billing", undefined, undefined],
      ["task", "send the price list", undefined, { guestId: rosa }],
      ["task", "book the follow-up", true, {}],
      ["task", "Sam: tell support", undefined, undefined],
      ["task", "write it up", undefined, undefined],
      [undefined, "Shout-outs\nJane, for the numbers\nBo, for the demo", undefined, undefined],
    ]);
    expect(inside.every(({ note }) => note.guestId === sam)).toBe(true);
    // Every card is the size of one added by hand: it keeps no size of its own.
    expect(inside.map(({ note, rect }) => [note.size, rect.width, rect.height])).toEqual(
      inside.map(({ note }) => {
        const size = note.kind === "task" ? ROOM_BOARD_TASK_SIZE : ROOM_BOARD_NOTE_SIZE;
        return [undefined, size.w, size.h];
      }),
    );
    expect(JSON.stringify(made.cards)).not.toContain("for the board");
    // Every card sits in the section, and no two overlap.
    const items = inside.map(({ note, rect }) => ({ ref: note.id, rect }));
    expect(boardItemsCentredIn(items, section!.rect, "")).toHaveLength(inside.length);
    for (const [index, a] of items.entries()) {
      for (const b of items.slice(index + 1)) {
        expect(
          a.rect.x + a.rect.width <= b.rect.x ||
            b.rect.x + b.rect.width <= a.rect.x ||
            a.rect.y + a.rect.height <= b.rect.y ||
            b.rect.y + b.rect.height <= a.rect.y,
        ).toBe(true);
      }
    }
    expect(boardScribeSaid(made, 130)).toEqual({
      type: "success",
      title: "Added 2 decisions, 4 tasks and shout-outs from Pricing sync",
    });
  });

  it("puts down what the board has room for, decisions and action items first", () => {
    const made = plan({ cardsLeft: 4 });
    expect(made.cards.map(({ note }) => note.text)).toEqual([
      "Pricing sync, 12 Aug 2026",
      "Keep the free plan",
      "Ship annual billing",
      "send the price list",
    ]);
    expect(boardScribeSaid(made, 130)).toEqual({
      type: "info",
      title: "Added 2 decisions and 1 task from Pricing sync",
      description: "4 did not fit. The board holds 130 cards at most.",
    });
    const none = plan({ cardsLeft: 1 });
    expect(none.cards).toEqual([]);
    expect(boardScribeSaid(none, 130).title).toBe("Nothing was added from Pricing sync");
  });

  it("keeps to what an earlier Tinkjam takes on a board kept on a computer", () => {
    const long = "word ".repeat(200);
    const made = plan({
      older: true,
      cardsLeft: 100,
      note: { ...MEETING, decisions: Array.from({ length: 80 }, () => long), shoutOuts: [] },
    });
    const [section, ...inside] = made.cards;
    expect(Math.max(section!.rect.width, section!.rect.height)).toBeLessThanOrEqual(
      ROOM_BOARD_LEGACY_MAX_CARD_SIZE,
    );
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.length).toBeLessThan(84);
    expect(inside.every(({ note }) => note.text.length <= ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH)).toBe(
      true,
    );
    expect(made.leftOut).toBe(84 - inside.length);
    expect(boardScribeSaid(made, 130).description).toContain("kept on a computer");
  });

  it("says so when a note has nothing to add", () => {
    const made = plan({
      note: {
        ...MEETING,
        decisions: [],
        actionItems: [],
        shoutOuts: [],
        summary: "",
        topics: [{ title: "Only a quote", points: [] }],
      },
    });
    expect(made.cards).toEqual([]);
    expect(boardScribeSaid(made, 130).title).toBe("Nothing to add from Pricing sync");
    expect(boardScribeName({ title: "", date: "soon" })).toBe("Meeting");
  });
});

const TOPICS: ScribeMeetingNote = {
  ...MEETING,
  title: "Launch review",
  decisions: [],
  actionItems: [],
  shoutOuts: [],
  summary: "Rosa talked through the launch and asked who signs off.",
  topics: [
    {
      title: "Launch timing",
      points: ["The pricing page is not ready", "Copy is due Friday", "Sam checks it", "Ads wait"],
    },
    { title: "Only a quote", points: [] },
    { title: "Who signs off", points: ["Someone owns the go/no-go call"] },
  ],
};

const overlapping = (cards: BoardScribePlan["cards"]) =>
  cards.some(({ rect: a }, index) =>
    cards
      .slice(index + 1)
      .some(
        ({ rect: b }) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      ),
  );

describe("boardScribePlan of a note written as topics", () => {
  it("puts down the summary, then a column for each topic: its title over its points", () => {
    const made = plan({ note: TOPICS });
    const [section, ...inside] = made.cards;
    expect(section?.note).toMatchObject({ text: "Launch review, 12 Aug 2026", section: true });
    expect(inside.map(({ note }) => [note.text, note.color])).toEqual([
      ["Rosa talked through the launch and asked who signs off.", undefined],
      ["Launch timing", "blue"],
      ["The pricing page is not ready", undefined],
      ["Copy is due Friday", undefined],
      ["Sam checks it", undefined],
      // Past about a screen, the topic runs on in the next column.
      ["Ads wait", undefined],
      ["Who signs off", "blue"],
      ["Someone owns the go/no-go call", undefined],
    ]);
    const [summary, timing, , , checks, ads, signs] = inside.map(({ rect }) => rect);
    // Left to right: each column starts at the top, right of the one before.
    expect(timing!.x).toBeGreaterThan(summary!.x + summary!.width);
    expect([timing!.y, ads!.y, signs!.y]).toEqual([summary!.y, summary!.y, summary!.y]);
    expect(ads!.x).toBeGreaterThan(checks!.x);
    expect(signs!.x).toBeGreaterThan(ads!.x);
    expect(section!.rect.height).toBeLessThan(900);
    expect(overlapping(inside)).toBe(false);
    expect(
      boardItemsCentredIn(
        inside.map(({ note, rect }) => ({ ref: note.id, rect })),
        section!.rect,
        "",
      ),
    ).toHaveLength(inside.length);
    expect(boardScribeSaid(made, 130)).toEqual({
      type: "success",
      title: "Added the summary and 2 topics from Launch review",
    });
  });

  it("puts down what the board has room for, never a topic's title without a point", () => {
    // Room for the summary and the first topic's title alone.
    const made = plan({ note: TOPICS, cardsLeft: 3 });
    expect(made.cards.map(({ note }) => note.text)).toEqual([
      "Launch review, 12 Aug 2026",
      "Rosa talked through the launch and asked who signs off.",
    ]);
    expect(boardScribeSaid(made, 130)).toEqual({
      type: "info",
      title: "Added the summary from Launch review",
      description: "7 did not fit. The board holds 130 cards at most.",
    });
    expect(plan({ note: { ...TOPICS, summary: "" }, cardsLeft: 2 }).cards).toEqual([]);
  });

  it("keeps to what an earlier Tinkjam takes on a board kept on a computer", () => {
    const long = "word ".repeat(200);
    const made = plan({
      older: true,
      note: {
        ...TOPICS,
        summary: long,
        topics: Array.from({ length: 30 }, (_, index) => ({
          title: `Topic ${index}`,
          points: [long, long],
        })),
      },
    });
    const [section, ...inside] = made.cards;
    expect(Math.max(section!.rect.width, section!.rect.height)).toBeLessThanOrEqual(
      ROOM_BOARD_LEGACY_MAX_CARD_SIZE,
    );
    expect(inside.every(({ note }) => note.text.length <= ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH)).toBe(
      true,
    );
    expect(overlapping(inside)).toBe(false);
    expect(made.leftOut).toBe(91 - inside.length);
    expect(made.forSize).toBe(true);
  });
});
