import {
  type BoardVoiceAction,
  boardVoiceActionOf,
  boardVoiceLineReader,
  boardVoiceMessage,
  boardVoiceNames,
} from "@t3tools/shared/boardVoice";

import { BOARD, type VoiceCase } from "./cases.ts";

const VIEW = { x: 1_900, y: -100, w: 1_600, h: 900 };

/** A case as the model reads it, and the short names its cards were given. */
export function messageOf(entry: VoiceCase) {
  const names = boardVoiceNames();
  const { text } = boardVoiceMessage(
    {
      text: entry.said,
      selected: entry.selected ?? [],
      pointerCard: entry.pointerCard,
      view: VIEW,
      board: BOARD,
      last: entry.last,
    },
    names,
    undefined,
  );
  return { text, names };
}

const textOf = (action: BoardVoiceAction) => ("text" in action ? (action.text ?? "") : "");
const namesOf = (action: BoardVoiceAction): ReadonlyArray<string> =>
  "ids" in action ? action.ids : "id" in action && action.id !== undefined ? [action.id] : [];
const sorted = (list: ReadonlyArray<string>) => list.toSorted().join(" ");

/**
 * Grades an answer the way the computer takes one: read by the line reader, then each line as an
 * action. Anything else in the answer is a fault, though the reader would drop it.
 */
export function grade(
  entry: VoiceCase,
  reply: string,
): { readonly pass: boolean; readonly notes: ReadonlyArray<string> } {
  const { names } = messageOf(entry);
  const reader = boardVoiceLineReader();
  const lines = [...reader.push(reply), ...reader.end()];
  const all = lines.flatMap((line) => boardVoiceActionOf(line) ?? []);
  const notes: Array<string> = [];
  const written = reply.split("\n").filter((line) => line.trim() !== "").length;
  if (written !== all.length) notes.push(`${written - all.length} lines are not actions`);
  // The model often ends an answer with "ok". The computer does nothing with it, so nor does this.
  const done = all.filter((action) => action.a !== "ok");
  const actions = done.length === 0 ? all : done;

  const expect = entry.expect;
  const kinds = sorted(actions.map((action) => action.a));
  if (!expect.kinds.some((list) => sorted(list) === kinds)) {
    notes.push(`does ${kinds === "" ? "nothing" : kinds}`);
  }
  const idOf = (name: string) => names.id(name) ?? `?${name}`;
  for (const [kind, ids] of Object.entries(expect.ids ?? {})) {
    for (const action of actions.filter((one) => one.a === kind)) {
      const named = sorted(namesOf(action).map(idOf));
      if (named !== sorted(ids)) notes.push(`${kind} names ${named}, not ${sorted(ids)}`);
    }
  }
  if (expect.link !== undefined) {
    for (const action of actions) {
      if (action.a !== "link") continue;
      const drawn = `${idOf(action.from)} to ${idOf(action.to)}`;
      if (drawn !== `${expect.link.from} to ${expect.link.to}`) notes.push(`links ${drawn}`);
    }
  }
  if (expect.sectionFirst === true) {
    for (const line of reply.split("\n")) {
      if (!/^\s*\{\s*"a"\s*:\s*"(?:note|task)"/.test(line)) continue;
      const section = line.search(/"in"\s*:/);
      if (section === -1) notes.push("names no section");
      else if (section > line.search(/"t"\s*:/)) notes.push("writes the words before the section");
    }
  }
  for (const [kind, groups] of Object.entries(expect.mentions ?? {})) {
    const text = actions
      .filter((action) => action.a === kind)
      .map(textOf)
      .join("\n")
      .toLowerCase();
    for (const group of groups) {
      if (text !== "" && !group.some((word) => text.includes(word))) {
        notes.push(`${kind} does not mention ${group.join(" or ")}`);
      }
    }
  }
  for (const action of actions) {
    const text = textOf(action);
    const words = text.split(/\s+/).filter((word) => word !== "").length;
    if (expect.maxWords !== undefined && action.a !== "hand" && words > expect.maxWords) {
      notes.push(`${action.a} has ${words} words`);
    }
    // A short name means nothing to a person or to the agent a request is handed to.
    if (["say", "ask", "hand"].includes(action.a) && /\bc\d+\b/.test(text)) {
      notes.push(`${action.a} names a card by its id`);
    }
  }
  return { pass: notes.length === 0, notes };
}
