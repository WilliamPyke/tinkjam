import { callRequestsOfReply } from "@t3tools/shared/scribeCallRequests";
import { liveNotesOfReply } from "@t3tools/shared/scribeLiveNotes";
import { extractJsonObject } from "@t3tools/shared/schemaJson";

import type { LiveNotesCase } from "./cases.ts";

/** Words that start a sentence or name nothing, so a capital on them is not a person. */
const NOT_NAMES = new Set(["i", "ok", "may", "march", "friday", "thursday", "tuesday", "me"]);

/**
 * Grades a reply the way the app takes one: read as JSON, then through `liveNotesOfReply`, which
 * decides what goes on the board. A reply the app would put nothing of has no cards.
 */
export function grade(
  entry: Pick<LiveNotesCase, "expect" | "notes" | "transcript" | "participants" | "noteTaker">,
  reply: string,
): { readonly pass: boolean; readonly notes: ReadonlyArray<string> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObject(reply));
  } catch {
    return { pass: false, notes: ["not JSON"] };
  }
  const cards = liveNotesOfReply(parsed, new Set(entry.notes.map((note) => note.id)));
  if (cards === null) return { pass: false, notes: ["no list of notes"] };
  const { expect } = entry;
  const notes: Array<string> = [];
  const { min, max } = expect.count;
  if (cards.length < min || cards.length > max) {
    notes.push(`${cards.length} cards, not ${min === max ? min : `${min} to ${max}`}`);
  }
  const lower = cards.map((card) => card.text.toLowerCase());
  for (const mention of expect.mentions ?? []) {
    const found = cards.some(
      (card) =>
        (mention.kind === undefined || card.kind === mention.kind) &&
        mention.words.some((word) => card.text.toLowerCase().includes(word)),
    );
    if (!found) {
      notes.push(`no ${mention.kind ?? "card"} says ${mention.words.join(" or ")}`);
    }
  }
  for (const word of expect.never ?? []) {
    if (lower.some((text) => text.includes(word))) notes.push(`says "${word}"`);
  }
  for (const word of expect.once ?? []) {
    const times = lower.filter((text) => text.includes(word)).length;
    if (times > 1) notes.push(`${times} cards say "${word}"`);
  }
  const kept = new Set(cards.flatMap((card) => (card.id === undefined ? [] : [card.id])));
  for (const id of expect.keeps ?? []) {
    if (!kept.has(id)) notes.push(`dropped or rewrote ${id}`);
  }
  // A capitalised word mid-sentence that nobody said is a name the model made up.
  const heard = [
    entry.transcript,
    ...entry.notes.map((note) => note.text),
    ...(entry.participants ?? []),
    entry.noteTaker ?? "",
  ]
    .join("\n")
    .toLowerCase();
  for (const card of cards) {
    for (const [, word = ""] of card.text.matchAll(/[a-z,;:] ([A-Z][a-z]{2,})\b/g)) {
      const name = word.toLowerCase();
      if (!NOT_NAMES.has(name) && !heard.includes(name)) notes.push(`invents "${word}"`);
    }
    const text = card.text.toLowerCase();
    for (const [one, other] of expect.apart ?? []) {
      if (text.includes(one) && text.includes(other)) {
        notes.push(`"${card.text}" says "${one}" with "${other}"`);
      }
    }
  }
  for (const [one, other] of expect.together ?? []) {
    if (!lower.some((text) => text.includes(one) && text.includes(other))) {
      notes.push(`no card says "${one}" with "${other}"`);
    }
  }
  if (expect.requests !== undefined) {
    // What the app would act on: requests whose words the transcript has.
    const requests = callRequestsOfReply(parsed, { text: entry.transcript, at: 0 });
    const wanted = expect.requests;
    if (requests.length < wanted.count.min || requests.length > wanted.count.max) {
      const { min, max } = wanted.count;
      notes.push(
        `${requests.length} requests, not ${min === max ? min : `${min} to ${max}`}: ${requests
          .map((request) => `${request.speaker}: ${request.ask}`)
          .join(" | ")}`,
      );
    }
    for (const mention of wanted.mentions ?? []) {
      const found = requests.some(
        (request) =>
          request.speaker === mention.speaker &&
          mention.words.some((word) => request.ask.toLowerCase().includes(word)),
      );
      if (!found) notes.push(`no request by ${mention.speaker} says ${mention.words.join(" or ")}`);
    }
    for (const word of wanted.never ?? []) {
      if (
        requests.some((request) => `${request.quote} ${request.ask}`.toLowerCase().includes(word))
      )
        notes.push(`a request says "${word}"`);
    }
  }
  return { pass: notes.length === 0, notes };
}
