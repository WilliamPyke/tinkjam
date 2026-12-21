/** One action item of a Scribe meeting note: `- [ ] owner: action [hh:mm:ss]`. */
export interface ScribeActionItem {
  /** Who took it on, as the note names them; empty when the line names nobody. */
  readonly owner: string;
  readonly text: string;
  readonly done: boolean;
  /** The moment of the call it comes from, as written (`00:12:34`); empty when it cites none. */
  readonly at: string;
}

/** One topic of a Scribe note written as topics: its heading and the points under it. */
export interface ScribeTopic {
  readonly title: string;
  readonly points: ReadonlyArray<string>;
}

/** What a Scribe meeting note says, read from its markdown. */
export interface ScribeMeetingNote {
  /** The call's `meeting_id`, which outlasts a rename; empty when the note carries none. */
  readonly meetingId: string;
  readonly title: string;
  /** The meeting's day, `YYYY-MM-DD`; empty when the note carries none. */
  readonly date: string;
  /** Display names, without the card or address Scribe writes after them. */
  readonly participants: ReadonlyArray<string>;
  readonly decisions: ReadonlyArray<string>;
  readonly actionItems: ReadonlyArray<ScribeActionItem>;
  readonly shoutOuts: ReadonlyArray<string>;
  /**
   * A note with decisions, action items or shout-outs: its Summary section. Otherwise the
   * paragraphs it opens with, or its Summary section.
   */
  readonly summary: string;
  /** The topics of a note with no decisions, action items or shout-outs; its quotes are left out. */
  readonly topics: ReadonlyArray<ScribeTopic>;
}

// Past these, the rest of a file is not read: a note's opening sections are short.
const MAX_INPUT = 400_000;
const MAX_LINES = 6_000;
const MAX_LINE = 4_000;
const MAX_FRONTMATTER_LINES = 400;
const MAX_ITEMS = 200;
const MAX_ITEM_LENGTH = 2_000;
const MAX_SUMMARY_LENGTH = 4_000;
const MAX_PARTICIPANTS = 200;
const MAX_OWNER_LENGTH = 80;
const MAX_TOPICS = 50;
const MAX_TOPIC_TITLE = 300;

const NOTE_TYPES = new Set(["meeting-note", "enhanced-note"]);

type Block = "decisions" | "actions" | "shoutOuts" | "summary";

const BLOCK_NAMES: ReadonlyArray<readonly [RegExp, Block]> = [
  [/^decisions$/, "decisions"],
  [/^action items$/, "actions"],
  [/^shout[- ]?outs$/, "shoutOuts"],
  [/^summary$/, "summary"],
];

const blockNamed = (name: string): Block | null => {
  const plain = name.replace(/:$/, "").trim().toLowerCase();
  return BLOCK_NAMES.find(([pattern]) => pattern.test(plain))?.[1] ?? null;
};

/** The block a line opens, and whether it is one Scribe writes (bold) or a heading. */
const blockOpened = (line: string): { readonly block: Block; readonly bold: boolean } | null => {
  const trimmed = line.trim();
  if (trimmed.length > 40) return null;
  const bold = /^\*\*([^*]+)\*\*:?$/.exec(trimmed);
  if (bold?.[1] !== undefined) {
    const block = blockNamed(bold[1]);
    return block === null ? null : { block, bold: true };
  }
  const heading = /^#{1,6}\s+(.+)$/.exec(trimmed);
  if (heading?.[1] === undefined) return null;
  const block = blockNamed(heading[1].replace(/\*\*/g, ""));
  return block === null ? null : { block, bold: false };
};

const unquoted = (raw: string): string => {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  const comment = value.search(/\s#/);
  return (comment === -1 ? value : value.slice(0, comment)).trim();
};

/** A flow list's items, split at the commas outside quotes. */
const flowItems = (inner: string): Array<string> => {
  const items: Array<string> = [];
  let current = "";
  let quote = "";
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index] ?? "";
    if (quote !== "") {
      current += char;
      if (char === "\\" && quote === '"') {
        current += inner[index + 1] ?? "";
        index += 1;
      } else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === ",") {
      items.push(current);
      current = "";
    } else current += char;
  }
  items.push(current);
  return items.map(unquoted).filter((item) => item !== "");
};

interface Frontmatter {
  readonly scalars: ReadonlyMap<string, string>;
  readonly lists: ReadonlyMap<string, ReadonlyArray<string>>;
  /** The line the body starts on. */
  readonly bodyFrom: number;
}

/** The top-level keys of a file's opening YAML block, each read once; null when it has none. */
const frontmatterOf = (lines: ReadonlyArray<string>): Frontmatter | null => {
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex(
    (line, index) => index > 0 && index <= MAX_FRONTMATTER_LINES && line.trim() === "---",
  );
  if (end === -1) return null;
  const scalars = new Map<string, string>();
  const lists = new Map<string, ReadonlyArray<string>>();
  for (let index = 1; index < end; index += 1) {
    const entry = /^([A-Za-z_][\w-]*):(.*)$/.exec(lines[index] ?? "");
    if (entry?.[1] === undefined || scalars.has(entry[1]) || lists.has(entry[1])) continue;
    const key = entry[1];
    const rest = (entry[2] ?? "").trim();
    if (rest.startsWith("[")) {
      // A flow list may run on over the lines under it.
      let whole = rest;
      while (!whole.includes("]") && index + 1 < end && /^\s/.test(lines[index + 1] ?? "")) {
        index += 1;
        whole += ` ${(lines[index] ?? "").trim()}`;
      }
      const close = whole.lastIndexOf("]");
      lists.set(key, flowItems(whole.slice(1, close === -1 ? undefined : close)));
    } else if (rest === "") {
      const items: Array<string> = [];
      while (index + 1 < end) {
        const item = /^\s*-\s+(.*)$/.exec(lines[index + 1] ?? "");
        if (item === null) break;
        index += 1;
        const value = unquoted(item[1] ?? "");
        if (value !== "") items.push(value);
      }
      if (items.length > 0) lists.set(key, items);
    } else scalars.set(key, unquoted(rest));
  }
  return { scalars, lists, bodyFrom: end + 1 };
};

const dayOf = (stamp: string | undefined): string => {
  const day = /^(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(stamp ?? "");
  if (day === null) return "";
  const month = Number(day[2]);
  const date = Number(day[3]);
  return month >= 1 && month <= 12 && date >= 1 && date <= 31 ? day[0] : "";
};

/** Markdown read as the words it shows: links as their text, no bold, code or control marks. */
const wordsOf = (markdown: string): string =>
  markdown
    .replace(/!?\[([^\]]{0,300})\]\([^)]{0,600}\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Scribe's words as plain text: also without `_emphasis_`, and a name Scribe writes twice when
 * someone's display and full names match ("Rosa Diaz (Rosa Diaz)") read once.
 */
const plainOf = (markdown: string): string =>
  wordsOf(markdown)
    .replace(/(^|[\s("])([*_])([^*_\s](?:[^*_]{0,600}?[^*_\s])?)\2(?=$|[\s).,;:!?"'])/g, "$1$3")
    .replace(/ \(([^()]{1,200})\)/g, (whole, name: string, at: number, text: string) =>
      text.slice(0, at).endsWith(name) ? "" : whole,
    );

const STAMP = /\s*\[(\d{1,2}:\d{2}(?::\d{2})?)\](?:\([^)]{0,600}\))?\s*$/;

/** An item's words, and the moment of the call cited at its end. */
const cited = (raw: string): { readonly text: string; readonly at: string } => {
  const stamp = STAMP.exec(raw);
  return stamp === null
    ? { text: wordsOf(raw), at: "" }
    : { text: wordsOf(raw.slice(0, stamp.index)), at: stamp[1] ?? "" };
};

const actionItemOf = (raw: string): ScribeActionItem | null => {
  const box = /^\[([ xX]?)\]\s*(.*)$/.exec(raw);
  const { text, at } = cited(box === null ? raw : (box[2] ?? ""));
  if (text === "") return null;
  const done = box !== null && box[1]?.toLowerCase() === "x";
  const colon = text.search(/:\s/);
  const owner = colon > 0 && colon <= MAX_OWNER_LENGTH ? text.slice(0, colon).trim() : "";
  const action = owner === "" ? text : text.slice(colon + 1).trim();
  return action === "" ? { owner: "", text, done, at } : { owner, text: action, done, at };
};

const participantName = (entry: string): string =>
  wordsOf(entry.replace(/<[^>]{0,300}>\s*$/, "")).slice(0, 200);

/** What the frontmatter of one of a call's files says of the call. */
export interface ScribeFileHead {
  /** `transcript`, `meeting`, `meeting-note`…; empty when the file names none. */
  readonly type: string;
  readonly meetingId: string;
  readonly title: string;
  /** The call's day, `YYYY-MM-DD`; empty when the file carries none. */
  readonly date: string;
  /** When the call started, as written; empty when the file carries none. */
  readonly started: string;
  readonly participants: ReadonlyArray<string>;
  /** Scribe finished writing the file: its `duration_s` is a whole number of seconds. */
  readonly finished: boolean;
  /** The note is on a share now, by Scribe's own rule: a `collab_room`, and `collab_live` true. */
  readonly shared: boolean;
}

const HEAD_PARTICIPANTS = 50;

/**
 * The call a Scribe file is of, read from the start of the file: only its frontmatter is looked
 * at, so the first few thousand characters are enough. Null when it opens with no frontmatter.
 */
export function readScribeFileHead(start: string): ScribeFileHead | null {
  if (typeof start !== "string") return null;
  const lines = start
    .slice(0, MAX_INPUT)
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/, MAX_FRONTMATTER_LINES + 2)
    .map((line) => (line.length > MAX_LINE ? line.slice(0, MAX_LINE) : line));
  const frontmatter = frontmatterOf(lines);
  if (frontmatter === null) return null;
  const { scalars, lists } = frontmatter;
  const text = (key: string) => wordsOf(scalars.get(key) ?? "");
  const started = [text("meeting_start"), text("created")].find((stamp) => dayOf(stamp) !== "");
  const named = lists.get("participants") ?? lists.get("calendar_attendees") ?? [];
  return {
    type: text("type").toLowerCase(),
    meetingId: text("meeting_id").slice(0, 128),
    title: (text("title") || text("calendar_title") || text("slug")).slice(0, 300),
    date: [text("date"), started ?? ""].map(dayOf).find((day) => day !== "") ?? "",
    started: (started ?? "").slice(0, 64),
    participants: named
      .slice(0, HEAD_PARTICIPANTS)
      .map(participantName)
      .filter((name) => name !== ""),
    finished: /^\d+$/.test(text("duration_s")),
    shared: text("collab_room") !== "" && text("collab_live").toLowerCase() === "true",
  };
}

const FENCE = /^ {0,3}(```|~~~)/;
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;

const isNoteToSelf = (heading: string): boolean =>
  /^notes? to self:?$/i.test(
    heading
      .replace(/[ \t]+#+$/, "")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );

/**
 * A Scribe note's markdown without what Scribe keeps to the person alone: each section under a
 * "Note to Self" or "Notes to Self" heading, up to the next heading of its level or above. Where
 * Scribe's own reading of a heading could differ, more is left out, never less: only a heading
 * that starts its line ends a section.
 */
export function scribeSharedText(markdown: string): string {
  const kept: Array<string> = [];
  let fenced = false;
  // The level of the Note to Self heading whose section is being left out.
  let own: number | null = null;
  const lines = markdown.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").replace(/\r$/, "");
    if (FENCE.test(line)) fenced = !fenced;
    const atx = fenced ? null : ATX.exec(line);
    const under = fenced ? null : /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[index + 1] ?? "");
    const heading: {
      readonly level: number;
      readonly text: string;
      readonly flush: boolean;
      readonly lines: number;
    } | null =
      atx !== null
        ? { level: atx[1]?.length ?? 1, text: atx[2] ?? "", flush: line.startsWith("#"), lines: 1 }
        : under !== null && line.trim() !== "" && own === null
          ? { level: under[1]?.startsWith("=") ? 1 : 2, text: line, flush: false, lines: 2 }
          : null;
    if (own !== null && heading !== null && heading.flush && heading.level <= own) own = null;
    if (own === null && heading !== null && isNoteToSelf(heading.text)) {
      own = heading.level;
      index += heading.lines - 1;
      continue;
    }
    if (own === null) kept.push(lines[index] ?? "");
  }
  return kept.join("\n");
}

/**
 * A Scribe meeting note read from its markdown, or null when the text is not one. A note is told
 * by its frontmatter `type` (`meeting-note` or `enhanced-note`), or, with no frontmatter type, by
 * the bold `**Decisions**` or `**Action items**` block Scribe opens it with. A transcript, raw
 * notes and any other markdown are not notes. Reads a bounded part of the text and never throws.
 */
export function parseScribeMeetingNote(markdown: string): ScribeMeetingNote | null {
  return parseNote(markdown, false);
}

/**
 * A note people share in Scribe, read as what they typed: every heading is a topic, the lines
 * under it its points, and what comes before the first heading a topic of its own. Its meeting
 * note, where Scribe wrote one, is read with `parseScribeMeetingNote` instead.
 */
export function parseScribeSharedNote(markdown: string): ScribeMeetingNote | null {
  return parseNote(markdown, true);
}

const RAW_TOPIC = "Notes";

function parseNote(markdown: string, raw: boolean): ScribeMeetingNote | null {
  if (typeof markdown !== "string") return null;
  const lines = markdown
    .slice(0, MAX_INPUT)
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/, MAX_LINES)
    .map((line) => (line.length > MAX_LINE ? line.slice(0, MAX_LINE) : line));
  const frontmatter = frontmatterOf(lines);
  const type = frontmatter?.scalars.get("type");
  if (!raw && type !== undefined && !NOTE_TYPES.has(type.toLowerCase())) return null;
  const typed = raw || type !== undefined;

  const decisions: Array<string> = [];
  const actionItems: Array<ScribeActionItem> = [];
  const shoutOuts: Array<string> = [];
  const summary: Array<string> = [];
  let heading = "";
  let boldBlock = false;
  let block: Block | null = null;
  // The item being read, which the lines set in under it carry on.
  let item: string | null = null;
  const close = () => {
    if (item === null || block === null) return;
    const raw = item.slice(0, MAX_ITEM_LENGTH);
    item = null;
    if (block === "actions") {
      const action = actionItemOf(raw);
      if (action !== null && actionItems.length < MAX_ITEMS) actionItems.push(action);
      return;
    }
    const { text } = cited(raw);
    const into = block === "decisions" ? decisions : shoutOuts;
    if (text !== "" && into.length < MAX_ITEMS) into.push(text);
  };
  // A note written as topics: the paragraphs before its first heading, then each heading's points.
  const lead: Array<string> = [];
  let leadLength = 0;
  const topics: Array<{ readonly title: string; readonly points: Array<string> }> = [];
  let inTopics = false;
  let topic: (typeof topics)[number] | null = null;
  let point: string | null = null;
  let points = 0;
  // Past a rule come the person's own notes, which stay in Scribe.
  let ruled = false;
  const closePoint = () => {
    if (point === null || topic === null) return;
    const raw = point.slice(0, MAX_ITEM_LENGTH);
    const stamp = STAMP.exec(raw);
    const text = plainOf(stamp === null ? raw : raw.slice(0, stamp.index));
    point = null;
    if (text === "" || points >= MAX_ITEMS) return;
    topic.points.push(text);
    points += 1;
  };
  const readOpen = (line: string) => {
    const trimmed = line.trim();
    // Of what people typed, only the line that names the note is passed over.
    const names = /^#\s+\S/.test(trimmed) && wordsOf(trimmed.replace(/^#\s+/, "")) === heading;
    if (raw ? names && !inTopics : ruled || /^#\s/.test(trimmed)) return;
    const named = (raw ? /^#{1,6}\s+(.+)$/ : /^#{2,6}\s+(.+)$/).exec(trimmed);
    if (named !== null) {
      closePoint();
      inTopics = true;
      const title = plainOf(named[1] ?? "").slice(0, MAX_TOPIC_TITLE);
      topic = title === "" || topics.length >= MAX_TOPICS ? null : { title, points: [] };
      if (topic !== null) topics.push(topic);
      return;
    }
    // A quote of what someone said stays in Scribe: one remark, not a point the meeting made.
    if (trimmed === "" || trimmed.startsWith(">")) return closePoint();
    if (/^(---|\*\*\*|___)$/.test(trimmed)) {
      closePoint();
      ruled = !raw;
      return;
    }
    const bullet = (
      raw ? /^(?:[-*+]|\d{1,3}[.)])\s+(?:\[[ xX]?\]\s+)?(.*)$/ : /^[-*+]\s+(.*)$/
    ).exec(trimmed);
    if (raw && !inTopics) {
      inTopics = true;
      topic = { title: RAW_TOPIC, points: [] };
      topics.push(topic);
    }
    if (!inTopics) {
      if (leadLength >= MAX_SUMMARY_LENGTH) return;
      const words = bullet === null ? trimmed : (bullet[1] ?? "");
      lead.push(words);
      leadLength += words.length + 1;
      return;
    }
    if (topic === null) return;
    if (bullet !== null) {
      closePoint();
      point = bullet[1] ?? "";
    } else if (point === null) point = trimmed;
    else if (point.length < MAX_ITEM_LENGTH) point += ` ${trimmed}`;
  };
  let fenced = false;
  for (let index = frontmatter?.bodyFrom ?? 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (/^\s*(```|~~~)/.test(line)) {
      close();
      closePoint();
      block = null;
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const opened = raw ? null : blockOpened(line);
    if (opened !== null) {
      close();
      closePoint();
      topic = null;
      block = opened.block;
      if (opened.bold && (opened.block === "decisions" || opened.block === "actions")) {
        boldBlock = true;
      }
      continue;
    }
    if (heading === "" && /^#\s+\S/.test(line)) heading = wordsOf(line.replace(/^#\s+/, ""));
    if (block !== null && line.trim() === "") {
      close();
      continue;
    }
    if (block === "summary") {
      // A heading or rule ends the summary, and is read as it would be outside it.
      if (!/^(#{1,6}\s|\s*(---|\*\*\*|___)\s*$)/.test(line)) {
        summary.push(line.trim());
        continue;
      }
      block = null;
    } else if (block !== null) {
      const bullet = /^ {0,3}[-*+]\s+(.*)$/.exec(line);
      if (bullet !== null) {
        close();
        item = bullet[1] ?? "";
        continue;
      }
      if (item !== null && /^\s/.test(line)) {
        if (item.length < MAX_ITEM_LENGTH) item += ` ${line.trim().replace(/^[-*+]\s+/, "")}`;
        continue;
      }
      close();
      block = null;
    }
    readOpen(line);
  }
  close();
  closePoint();

  // Without a type, only a note that opens the way Scribe writes one is taken for one.
  if (!typed && (!boldBlock || decisions.length + actionItems.length === 0)) return null;

  const scalars = frontmatter?.scalars;
  const title = wordsOf(
    [scalars?.get("title"), scalars?.get("calendar_title"), heading, scalars?.get("slug")].find(
      (one) => one !== undefined && one.trim() !== "",
    ) ?? "",
  ).slice(0, 300);
  const date =
    [scalars?.get("date"), scalars?.get("meeting_start"), scalars?.get("created")]
      .map(dayOf)
      .find((day) => day !== "") ?? "";
  const listed = frontmatter?.lists.get("participants") ?? [];
  const opening = lead.join(" ");
  // Scribe writes a call it found nothing in as one line in italics.
  const notice = /^([*_])[^*_]+\1$/.test(opening);
  const asTopics = decisions.length + actionItems.length + shoutOuts.length === 0;
  return {
    meetingId: wordsOf(scalars?.get("meeting_id") ?? "").slice(0, 128),
    title,
    date,
    participants: listed
      .slice(0, MAX_PARTICIPANTS)
      .map(participantName)
      .filter((name) => name !== ""),
    decisions,
    actionItems,
    shoutOuts,
    summary: asTopics
      ? plainOf([notice ? "" : opening, ...summary].join(" ").slice(0, MAX_SUMMARY_LENGTH))
      : wordsOf(summary.join(" ").slice(0, MAX_SUMMARY_LENGTH)),
    topics: asTopics ? topics : [],
  };
}
