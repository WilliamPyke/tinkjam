import {
  SCRIBE_LIVE_NOTE_MAX_CHARS,
  SCRIBE_LIVE_NOTES_MAX,
  type ScribeLiveNoteKind,
  type ScribeLiveNotesResult,
} from "@t3tools/contracts";

/** How much new transcript an update waits for: about ten seconds of talk... */
export const LIVE_NOTES_MIN_NEW_CHARS = 160;
/** ...or this many new lines of someone speaking, however short. */
const LIVE_NOTES_MIN_NEW_LINES = 2;
// A transcript line as Scribe writes it: `[00:00:23] **Speaker:** text`.
const SPEAKER_LINE = /^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*\*\*[^*\n]+:\*\*/gm;

/** Whether what was said since the last update is worth one: anything at all once the call ended. */
export function liveNotesDue(said: string, final: boolean): boolean {
  const text = said.trim();
  if (final) return text !== "";
  return (
    text.length >= LIVE_NOTES_MIN_NEW_CHARS ||
    (text.match(SPEAKER_LINE)?.length ?? 0) >= LIVE_NOTES_MIN_NEW_LINES
  );
}

const KINDS: ReadonlySet<string> = new Set<ScribeLiveNoteKind>([
  "decision",
  "task",
  "question",
  "point",
]);
const isKind = (kind: unknown): kind is ScribeLiveNoteKind =>
  typeof kind === "string" && KINDS.has(kind);

type LiveNotes = NonNullable<ScribeLiveNotesResult["notes"]>;

const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;

/**
 * The section's cards as a run wrote them, kept to what the board can show: a known kind, words
 * on one line, and an `id` only when it names a card the run was given, each once. Anything else
 * in the reply is dropped, so a run can neither name another card nor write past the section.
 * Null when the reply is not a list of notes.
 */
export function liveNotesOfReply(reply: unknown, given: ReadonlySet<string>): LiveNotes | null {
  const notes = fieldOf(reply, "notes");
  if (!Array.isArray(notes)) return null;
  const kept = new Set<string>();
  const result: Array<LiveNotes[number]> = [];
  for (const note of notes) {
    if (result.length >= SCRIBE_LIVE_NOTES_MAX) break;
    const kind = fieldOf(note, "kind");
    const raw = fieldOf(note, "text");
    const id = fieldOf(note, "id");
    if (!isKind(kind) || typeof raw !== "string") continue;
    const line = raw.replace(/\s+/g, " ").trim();
    if (line === "") continue;
    const text =
      line.length <= SCRIBE_LIVE_NOTE_MAX_CHARS
        ? line
        : `${line
            .slice(0, SCRIBE_LIVE_NOTE_MAX_CHARS - 1)
            .replace(/[\uD800-\uDBFF]$/, "")
            .trimEnd()}…`;
    const keeps = typeof id === "string" && given.has(id) && !kept.has(id);
    if (keeps) kept.add(id);
    result.push({ ...(keeps ? { id } : {}), kind, text });
  }
  return result;
}

/** How long a name live notes are given is, at most. */
export const LIVE_NOTES_NAME_MAX_CHARS = 80;
/** How many names of people in the call live notes are given, at most. */
const LIVE_NOTES_PEOPLE_MAX = 50;

/**
 * A name from the person's Scribe or their board, as live notes are given it: one line, short,
 * and with nothing an agent's CLI would read as a file, command or skill. Empty when it is none.
 */
export function liveNotesName(name: string): string {
  const line = name.replace(/\s+/g, " ").trim();
  const short =
    line.length <= LIVE_NOTES_NAME_MAX_CHARS
      ? line
      : line
          .slice(0, LIVE_NOTES_NAME_MAX_CHARS)
          .replace(/[\uD800-\uDBFF]$/, "")
          .trimEnd();
  return short
    .replace(/@/g, "＠")
    .replace(/!`/g, "！`")
    .replace(/^\//, "／")
    .replace(/^\$/, "＄")
    .replace(/^!/, "！");
}

/** The people in a call, as live notes are given them: each once, none empty, the note-taker left out. */
export function liveNotesPeople(
  participants: ReadonlyArray<string>,
  noteTaker: string | undefined,
): ReadonlyArray<string> {
  const seen = new Set<string>();
  if (noteTaker !== undefined) seen.add(liveNotesName(noteTaker).toLowerCase());
  const people: Array<string> = [];
  for (const participant of participants) {
    const name = liveNotesName(participant);
    if (name === "" || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    people.push(name);
    if (people.length >= LIVE_NOTES_PEOPLE_MAX) break;
  }
  return people;
}
