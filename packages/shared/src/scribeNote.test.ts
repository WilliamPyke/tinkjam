import { describe, expect, it } from "vite-plus/test";

import {
  parseScribeMeetingNote,
  parseScribeSharedNote,
  readScribeFileHead,
  scribeSharedText,
} from "./scribeNote.ts";

const FULL = `---
type: meeting-note
meeting_id: 0192f3a1-0000-7000-8000-000000000000
source_transcript: transcript.md
date: 2026-08-12
created: 2026-08-12T14:30:22-04:00
meeting_start: 2026-08-12T14:30:00-04:00
title: "Pricing sync: Q3"
participants: ["Rosa <person:rosa>", "Marc (Morpho)", "Jane Doe <jane@galaxy.example>"]
duration_s: 1908
---

# Pricing sync

**Decisions**

- Keep the free plan at three boards [00:04:10]
- Annual billing ships in **September**

**Action items**

- [ ] Rosa: send the price list to finance [00:12:34]
- [x] Marc: book the follow-up: Thursday at 10:30
- [ ] write up the notes

**Shout-outs**

- Jane, for the [churn numbers](https://example.com/churn), from Rosa

---

Raw notes the person typed, which stay in Scribe.

## Billing

- A topic bullet that is not a decision
`;

const ROSA = "[Rosa Diaz](scribe://speaker/Me?card=person%3Arosa)";
const TOPICS = `---
type: meeting-note
meeting_id: 0192f3a1-0000-7000-8000-000000000001
date: 2026-09-03
duration_s: 1204
meeting_start: 2026-09-03T10:00:00-04:00
participants: ["Rosa Diaz <rosa@example.com>"]
entities: ["person:rosa-diaz"]
enrich_model: example/model
prompt_version: meeting-summarize@14
---

${ROSA} (${ROSA}) talked through how the launch should go. She said the
pricing page _isn't ready_, and asked who signs off.

## Launch timing

* The pricing page isn't ready yet, so launch moves a week. [00:02:10]
* Marketing needs the final copy by **Friday**.
  Sam checks it first.

> Hey, can we just ship it without the pricing page?
>
> — ${ROSA} · 00:03:12

## Who signs off

* In a big launch someone has to own the go/no-go call.
Rosa will ask the board.

## Quotes only

> Nobody said anything else.
`;

describe("parseScribeMeetingNote", () => {
  it("reads a note written as a summary and topics, leaving its quotes out", () => {
    expect(parseScribeMeetingNote(TOPICS)).toEqual({
      meetingId: "0192f3a1-0000-7000-8000-000000000001",
      title: "",
      date: "2026-09-03",
      participants: ["Rosa Diaz"],
      decisions: [],
      actionItems: [],
      shoutOuts: [],
      summary:
        "Rosa Diaz talked through how the launch should go. She said the pricing page isn't ready, and asked who signs off.",
      topics: [
        {
          title: "Launch timing",
          points: [
            "The pricing page isn't ready yet, so launch moves a week.",
            "Marketing needs the final copy by Friday. Sam checks it first.",
          ],
        },
        {
          title: "Who signs off",
          points: [
            "In a big launch someone has to own the go/no-go call. Rosa will ask the board.",
          ],
        },
        { title: "Quotes only", points: [] },
      ],
    });
  });

  it.each([
    ["the note Scribe writes of a call it found nothing in", "_No substantive discussion._\n", ""],
    [
      "names that differ",
      "Rosa Diaz (Rosa) and Bo (Bo Lee) met.\n",
      "Rosa Diaz (Rosa) and Bo (Bo Lee) met.",
    ],
    [
      "a Summary section after the opening",
      "We met.\n\n## Summary\nIt went well.\n",
      "We met. It went well.",
    ],
  ])("reads the summary of %s", (_name, body, summary) => {
    expect(
      parseScribeMeetingNote(`---\ntype: meeting-note\ntitle: Call\n---\n${body}`)?.summary,
    ).toBe(summary);
  });

  it("reads a bounded number of topics and points", () => {
    const many = `---\ntype: meeting-note\n---\n${"## Topic\n- a point\n- another\n".repeat(400)}`;
    const note = parseScribeMeetingNote(many);
    expect(note?.topics).toHaveLength(50);
    expect(note?.topics.flatMap((topic) => topic.points).length).toBeLessThanOrEqual(200);
  });

  it("reads a full enhanced note", () => {
    expect(parseScribeMeetingNote(FULL)).toEqual({
      meetingId: "0192f3a1-0000-7000-8000-000000000000",
      title: "Pricing sync: Q3",
      date: "2026-08-12",
      participants: ["Rosa", "Marc (Morpho)", "Jane Doe"],
      decisions: ["Keep the free plan at three boards", "Annual billing ships in September"],
      actionItems: [
        { owner: "Rosa", text: "send the price list to finance", done: false, at: "00:12:34" },
        { owner: "Marc", text: "book the follow-up: Thursday at 10:30", done: true, at: "" },
        { owner: "", text: "write up the notes", done: false, at: "" },
      ],
      shoutOuts: ["Jane, for the churn numbers, from Rosa"],
      summary: "",
      // Its headings past the rule are the person's own notes, and it lists decisions anyway.
      topics: [],
    });
  });

  it.each([
    [
      "no frontmatter, told by its bold blocks",
      "# Standup\n\n**Decisions**\n- Ship on Friday\n\n**Action items**\n- [ ] Sam: tell support\n",
      {
        title: "Standup",
        date: "",
        decisions: ["Ship on Friday"],
        actionItems: [{ owner: "Sam", text: "tell support", done: false, at: "" }],
      },
    ],
    [
      "CRLF line endings and a byte-order mark",
      "﻿---\r\ntype: enhanced-note\r\ntitle: Roadmap\r\ncreated: 2026-09-01 09:00\r\n---\r\n\r\n**Action items**\r\n\r\n- [X] Ana: draft it\r\n",
      {
        title: "Roadmap",
        date: "2026-09-01",
        decisions: [],
        actionItems: [{ owner: "Ana", text: "draft it", done: true, at: "" }],
      },
    ],
    [
      "sections the person wrote as headings, and a summary",
      "---\ntype: meeting-note\ncalendar_title: Weekly\nparticipants:\n  - Ana <person:ana>\n  - Bo\n---\n## Decisions\n- Keep it\n  on two lines\n## Summary\nWe agreed.\n\nMore.\n## Topic\n- not one\n",
      {
        title: "Weekly",
        participants: ["Ana", "Bo"],
        decisions: ["Keep it on two lines"],
        actionItems: [],
        summary: "We agreed. More.",
      },
    ],
    [
      "a typed note with every section left out",
      "---\ntype: meeting-note\ntitle: Quiet call\n---\n\nNothing was decided.\n",
      { title: "Quiet call", decisions: [], actionItems: [], shoutOuts: [] },
    ],
  ])("reads %s", (_name, text, expected) => {
    expect(parseScribeMeetingNote(text)).toMatchObject(expected);
  });

  it.each([
    ["an empty text", ""],
    ["plain words", "Remember to call the bank"],
    ["an ordinary markdown file", "# Readme\n\n## Decisions\n\n- Use tabs\n\n- [ ] todo: later\n"],
    ["bold blocks with nothing under them", "**Decisions**\n\n**Action items**\n\nSome prose.\n"],
    [
      "a transcript",
      "---\nvoice: true\ntype: transcript\nturns: 2\n---\n[00:00:01] **Me:** hello\n\n**Decisions**\n- none\n",
    ],
    ["a person's raw notes", "---\ntype: meeting\n---\n**Decisions**\n- typed by hand\n"],
  ])("does not take %s for a Scribe note", (_name, text) => {
    expect(parseScribeMeetingNote(text)).toBeNull();
  });

  it("reads a bounded part of a huge file", () => {
    const huge = `${FULL}\n${"- [ ] Rosa: again\n".repeat(200_000)}`;
    const note = parseScribeMeetingNote(huge);
    expect(note?.actionItems).toHaveLength(3);
    const endless = `**Action items**\n${"- [ ] Rosa: again\n".repeat(200_000)}`;
    expect(parseScribeMeetingNote(endless)?.actionItems).toHaveLength(200);
  });

  it("reads a hostile file as plain words, cut to a bounded length", () => {
    const hostile = `---\ntype: meeting-note\ntitle: "<img src=x onerror=alert(1)>"\nparticipants: [${"a,".repeat(5_000)}\n---\n**Decisions**\n- <script>alert(1)</script>\u0000\u0007 done\n- ${"[".repeat(50_000)}\n- ${"x".repeat(500_000)}\n**Action items**\n- [ ] ${":".repeat(10_000)} ${"[00:00](".repeat(3_000)}\n`;
    const note = parseScribeMeetingNote(hostile);
    expect(note?.title).toBe("<img src=x onerror=alert(1)>");
    expect(note?.decisions[0]).toBe("<script>alert(1)</script> done");
    expect(note?.participants.length).toBeLessThanOrEqual(200);
    for (const text of [
      ...(note?.decisions ?? []),
      ...(note?.actionItems ?? []).map((item) => item.text),
    ]) {
      expect(text.length).toBeLessThanOrEqual(2_000);
    }
  });

  it("never throws on text that is not a string", () => {
    expect(parseScribeMeetingNote(undefined as unknown as string)).toBeNull();
  });
});

describe("readScribeFileHead", () => {
  it("reads the call a file is of from its frontmatter", () => {
    expect(readScribeFileHead(FULL)).toEqual({
      type: "meeting-note",
      meetingId: "0192f3a1-0000-7000-8000-000000000000",
      title: "Pricing sync: Q3",
      date: "2026-08-12",
      started: "2026-08-12T14:30:00-04:00",
      participants: ["Rosa", "Marc (Morpho)", "Jane Doe"],
      finished: true,
      shared: false,
    });
  });

  it.each([
    ["a quoted whole number", 'duration_s: "1834"', true],
    ["no value", 'duration_s: ""', false],
    ["a fraction", "duration_s: 12.5", false],
    ["a negative number", "duration_s: -3", false],
    ["words", "duration_s: abc", false],
    ["no key, while it records", "resumed_at: 2026-08-12T15:08:11-04:00", false],
  ])("takes %s for finished or not", (_name, line, finished) => {
    const head = readScribeFileHead(
      `---\ntype: transcript\ncalendar_title: "Triage: Mezo"\ncalendar_attendees: [Kinga, Bartek]\n${line}\n---\n`,
    );
    expect(head).toMatchObject({
      title: "Triage: Mezo",
      participants: ["Kinga", "Bartek"],
      finished,
    });
  });

  it("reads none from a file with no frontmatter, or one that never closes", () => {
    expect(readScribeFileHead("# Notes\n\nduration_s: 5\n")).toBeNull();
    expect(readScribeFileHead(`---\n${"key: value\n".repeat(2_000)}`)).toBeNull();
    expect(readScribeFileHead(undefined as unknown as string)).toBeNull();
  });
});

describe("scribeSharedText", () => {
  it.each([
    ["# A\n\n## Note to Self\n\nsecret\n\n## B\n\nkept\n", "# A\n\n## B\n\nkept\n"],
    ["a\n\n### NoTeS   to SELF:\n\nsecret\n#### deeper\nsecret\n## B\nkept", "a\n\n## B\nkept"],
    ["a\n\n## **Note to Self** ##\nsecret", "a\n"],
    ["a\n\nNote to Self\n---\nsecret\n\n# B\nkept", "a\n\n# B\nkept"],
    // A heading in code ends nothing, and one set in may not be a heading to Scribe.
    ["## Note to Self\n```\n# not a heading\n```\nsecret\n  ## also secret\n", ""],
    ["# A\n\n## Notes for myself\n\nkept\n", "# A\n\n## Notes for myself\n\nkept\n"],
  ])("leaves out each Note to Self section of %j", (markdown, shared) => {
    expect(scribeSharedText(markdown)).toBe(shared);
  });
});

describe("parseScribeSharedNote", () => {
  it("reads what people typed as topics, whatever the file's type", () => {
    const note = parseScribeSharedNote(
      [
        "---",
        'title: "Pricing"',
        "date: 2026-08-12",
        'participants: ["Rosa <person:rosa>"]',
        'collab_room: "room-1"',
        "---",
        "",
        "# Pricing",
        "",
        "Annual plan first.",
        "- [ ] Rosa asks finance",
        "1. Ship in **September**",
        "",
        "---",
        "",
        "# Open questions",
        "- Who owns the page?",
        "  It may be Sam.",
      ].join("\n"),
    );
    expect(note).toMatchObject({
      meetingId: "",
      title: "Pricing",
      date: "2026-08-12",
      participants: ["Rosa"],
      decisions: [],
      actionItems: [],
      summary: "",
      topics: [
        {
          title: "Notes",
          points: ["Annual plan first.", "Rosa asks finance", "Ship in September"],
        },
        { title: "Open questions", points: ["Who owns the page? It may be Sam."] },
      ],
    });
    expect(parseScribeMeetingNote("---\ntype: meeting\n---\n\n- typed")).toBeNull();
    expect(parseScribeSharedNote("---\ntype: meeting\n---\n\n- typed")?.topics).toEqual([
      { title: "Notes", points: ["typed"] },
    ]);
  });
});
