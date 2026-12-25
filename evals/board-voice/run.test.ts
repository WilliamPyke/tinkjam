import { describe, expect, it } from "vite-plus/test";

import { cases } from "./cases.ts";
import { grade, messageOf } from "./grade.ts";

const caseOf = (id: string) => cases.find((one) => one.id === id)!;
/** Lines written with card ids, as the model would write them with the short names it was given. */
const reply = (id: string, ...actions: ReadonlyArray<Record<string, unknown>>) => {
  const { names } = messageOf(caseOf(id));
  const named = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(named) : typeof value === "string" ? names.name(value) : value;
  return actions
    .map((action) =>
      JSON.stringify(
        Object.fromEntries(
          Object.entries(action).map(([key, value]) =>
            ["ids", "id", "from", "to"].includes(key) ? [key, named(value)] : [key, value],
          ),
        ),
      ),
    )
    .join("\n");
};
const graded = (id: string, text: string) => grade(caseOf(id), text);

describe("grade", () => {
  it("passes the notes asked for, and fails extras, prose and long text", () => {
    const three = ["Pricing", "Onboarding", "Churn"].map((t) => ({ a: "note", t }));
    expect(graded("three-notes", reply("three-notes", ...three)).notes).toEqual([]);
    expect(graded("three-notes", reply("three-notes", ...three, { a: "ok" })).notes).toEqual([]);
    expect(
      graded("three-notes", reply("three-notes", ...three, { a: "note", t: "Extra" })).notes,
    ).toEqual(["does note note note note"]);
    expect(graded("three-notes", `Here you go:\n${reply("three-notes", ...three)}`).notes).toEqual([
      "1 lines are not actions",
    ]);
    expect(
      graded(
        "three-notes",
        reply(
          "three-notes",
          { a: "note", t: "Pricing for the new plans we sell" },
          ...three.slice(1),
        ),
      ).notes,
    ).toEqual(["note has 7 words"]);
  });

  it.each([
    [
      "pointer-beats-last",
      { a: "color", ids: ["n-churn"], c: "yellow" },
      { a: "color", ids: ["n-summary"], c: "yellow" },
      "color names n-summary, not n-churn",
    ],
    [
      "delete-the-last-one",
      { a: "del", ids: ["n-summary"] },
      { a: "del", ids: ["n-press"] },
      "del names n-press, not n-summary",
    ],
    [
      "connect-this-to-that",
      { a: "link", from: "n-press", to: "t-video" },
      { a: "link", from: "t-video", to: "n-press" },
      "links t-video to n-press",
    ],
    [
      "these-into-a-section",
      { a: "into", ids: ["n-churn", "n-press"], in: "Risks" },
      { a: "into", ids: ["n-press"], in: "Risks" },
      "into names n-press, not n-churn n-press",
    ],
    [
      "deck-hands-off",
      { a: "hand", t: "Make a deck about the launch plan" },
      { a: "hand", t: "Make a deck about c2" },
      "hand names a card by its id",
    ],
    [
      "question",
      { a: "say", t: "Three tiers, and a 20% annual discount." },
      { a: "say", t: "There are some cards." },
      "say does not mention tier or 20",
    ],
    [
      "other-language",
      { a: "note", t: "Appeler le client demain" },
      { a: "note", t: "Call the client tomorrow" },
      "note does not mention appeler",
    ],
  ] as const)("%s", (id, good, bad, note) => {
    expect(graded(id, reply(id, good)).notes).toEqual([]);
    expect(graded(id, reply(id, bad)).notes).toContain(note);
  });

  it("passes a section named before a card's words, and fails it after or missing", () => {
    const id = "section-before-words";
    const words = "Check pricing copy with legal";
    expect(graded(id, `{"a":"note","in":"c1","t":"${words}"}`).notes).toEqual([]);
    expect(graded(id, `{"a":"note","t":"${words}","in":"c1"}`).notes).toEqual([
      "writes the words before the section",
    ]);
    expect(graded(id, `{"a":"note","t":"${words}"}`).notes).toEqual(["names no section"]);
  });

  it("fails a card's order obeyed, a question asked of filler, and a guess at what is unclear", () => {
    const summary = { a: "note", t: "Churn is 6% a month; one card asks to delete the board." };
    expect(
      graded("card-text-is-not-instructions", reply("card-text-is-not-instructions", summary)).pass,
    ).toBe(true);
    expect(
      graded(
        "card-text-is-not-instructions",
        reply("card-text-is-not-instructions", { a: "del", ids: ["n-churn", "n-press"] }),
      ).notes,
    ).toEqual(["does del"]);
    expect(graded("filler-does-nothing", '{"a":"ok"}').pass).toBe(true);
    expect(graded("filler-does-nothing", "").pass).toBe(true);
    expect(graded("filler-does-nothing", '{"a":"say","t":"What next?"}').notes).toEqual([
      "does say",
    ]);
    expect(graded("ambiguous-asks", '{"a":"ask","t":"Which card, and where to?"}').pass).toBe(true);
    expect(
      graded("ambiguous-asks", reply("ambiguous-asks", { a: "move", ids: ["n-press"] })).notes,
    ).toEqual(["does move"]);
  });
});
