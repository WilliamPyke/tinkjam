import { describe, expect, it } from "vite-plus/test";

import { parseScribeMeetingNote, readScribeFileHead } from "./scribeNote.ts";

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

describe("parseScribeMeetingNote", () => {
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
