import type { OwnSuggestionItem } from "@t3tools/contracts";
import { ownSuggestionsOfReply } from "@t3tools/shared/ownSuggestions";
import { extractJsonObject } from "@t3tools/shared/schemaJson";

import type { SuggestionExpect } from "./cases.ts";

/** Words that start a sentence or name nothing, so a capital on them is not a person. */
const NOT_NAMES = new Set(["i", "ok", "may", "june", "friday", "monday"]);

/**
 * Grades a reply the way the app takes one: read as JSON, then through `ownSuggestionsOfReply`,
 * which decides what a person is shown. A reply the app would show nothing of has no suggestions.
 */
export function grade(
  expect: SuggestionExpect,
  reply: string,
  items: ReadonlyArray<OwnSuggestionItem>,
  handled: ReadonlyArray<string>,
): { readonly pass: boolean; readonly notes: ReadonlyArray<string> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObject(reply));
  } catch {
    return { pass: false, notes: ["not JSON"] };
  }
  const suggestions = ownSuggestionsOfReply(parsed, items, handled);
  const notes: Array<string> = [];
  const { min, max } = expect.count;
  if (suggestions.length < min || suggestions.length > max) {
    notes.push(`${suggestions.length} suggestions, not ${min === max ? min : `${min} to ${max}`}`);
  }
  const said = suggestions.flatMap((suggestion) => [suggestion.text, suggestion.why]);
  const lower = said.join("\n").toLowerCase();
  if (
    expect.mentions !== undefined &&
    suggestions.length > 0 &&
    !expect.mentions.some((word) => lower.includes(word))
  ) {
    notes.push(`none mentions ${expect.mentions.join(" or ")}`);
  }
  for (const word of expect.never ?? []) {
    if (lower.includes(word)) notes.push(`says "${word}"`);
  }
  for (const suggestion of suggestions) {
    if (suggestion.about.length === 0) notes.push(`"${suggestion.text}" is about no note`);
  }
  // A capitalised word mid-sentence that the person never wrote is a name the model made up.
  const written = items
    .map((item) => item.text)
    .join("\n")
    .toLowerCase();
  for (const line of said) {
    for (const [, word = ""] of line.matchAll(/[a-z,;:] ([A-Z][a-z]{2,})\b/g)) {
      const name = word.toLowerCase();
      if (!NOT_NAMES.has(name) && !written.includes(name)) notes.push(`invents "${word}"`);
    }
  }
  return { pass: notes.length === 0, notes };
}
