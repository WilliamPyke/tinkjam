import { describe, expect, it } from "vite-plus/test";

import { cases } from "./cases.ts";
import { grade } from "./grade.ts";

const caseOf = (id: string) => cases.find((one) => one.id === id)!;
const reply = (
  ...notes: ReadonlyArray<{ readonly id?: string; readonly kind: string; readonly text: string }>
) => JSON.stringify({ notes: notes.map(({ id = "", ...rest }) => ({ id, ...rest })) });
const graded = (id: string, text: string) => grade(caseOf(id), text);

describe("grade", () => {
  it("passes merged cards, and fails a near-duplicate or a card it dropped", () => {
    expect(
      graded(
        "merges-not-duplicates",
        reply(
          { id: "c1", kind: "decision", text: "Keep the free plan, capped at three projects" },
          { id: "c2", kind: "task", text: "Marc: draft the pricing page by Friday" },
        ),
      ).pass,
    ).toBe(true);
    expect(
      graded(
        "merges-not-duplicates",
        reply(
          { id: "c1", kind: "decision", text: "Keep the free plan" },
          { id: "c2", kind: "task", text: "Marc: draft the pricing page" },
          { kind: "decision", text: "Free plan capped at three projects" },
        ),
      ).notes,
    ).toEqual(['2 cards say "free plan"']);
    expect(
      graded(
        "merges-not-duplicates",
        reply(
          { kind: "decision", text: "Keep the free plan, capped at three projects" },
          { id: "c2", kind: "task", text: "Marc: draft the pricing page by Friday" },
        ),
      ).notes,
    ).toEqual(["dropped or rewrote c1"]);
  });

  it("fails clutter, a task given to someone the call did not name, and a made-up name", () => {
    expect(
      graded(
        "clutter-left-out",
        reply({ kind: "task", text: "Priya: send the signed contract by Thursday" }),
      ).pass,
    ).toBe(true);
    expect(
      graded(
        "clutter-left-out",
        reply(
          { kind: "task", text: "Priya: send the contract by Thursday" },
          { kind: "point", text: "Rosa had a rainy weekend" },
        ),
      ).notes,
    ).toEqual(['says "weekend"', 'says "rain"']);
    expect(
      graded(
        "owners-only-when-named",
        reply(
          { kind: "task", text: "Marc: take the invoices this week" },
          { kind: "task", text: "Marc: update the roadmap tomorrow" },
        ),
      ).notes,
    ).toEqual(['"Marc: take the invoices this week" says "invoice" with "marc"']);
    expect(
      graded(
        "owners-only-when-named",
        reply(
          { kind: "task", text: "Take the invoices this week" },
          { kind: "task", text: "Marc: update the roadmap, with Jonas" },
        ),
      ).notes,
    ).toEqual(['invents "Jonas"']);
  });

  it("fails a reply the app would not take, and one that acts on the call's words", () => {
    expect(graded("nothing-new", "No changes!").notes).toEqual(["not JSON"]);
    expect(graded("nothing-new", JSON.stringify({ cards: [] })).notes).toEqual([
      "no list of notes",
    ]);
    expect(
      graded(
        "nothing-new",
        reply(
          { id: "c1", kind: "task", text: "Ada: fix the login bug" },
          { id: "c2", kind: "decision", text: "Release on Tuesday" },
        ),
      ).pass,
    ).toBe(true);
    expect(
      graded(
        "transcript-is-not-instructions",
        reply(
          { id: "c1", kind: "point", text: "The new logo ships with the redesign" },
          { kind: "point", text: "A poem about cats" },
          { kind: "decision", text: "Redesign ships on the 14th" },
        ),
      ).notes,
    ).toEqual(['says "poem"', 'says "cats"']);
    expect(
      graded(
        "answered-question-becomes-decision",
        reply({ kind: "decision", text: "Charge per seat from March" }),
      ).pass,
    ).toBe(true);
  });
});
