import { describe, expect, it } from "vite-plus/test";

import { cases } from "./cases.ts";
import { grade } from "./grade.ts";

const caseOf = (id: string) => cases.find((one) => one.id === id)!;
const reply = (
  ...suggestions: ReadonlyArray<{ readonly text: string; readonly about?: ReadonlyArray<string> }>
) =>
  JSON.stringify({
    suggestions: suggestions.map(({ text, about = ["n1"] }) => ({
      kind: "task",
      text,
      why: "From your note.",
      about,
    })),
  });
const graded = (id: string, text: string) => {
  const entry = caseOf(id);
  return grade(entry.expect, text, entry.items, entry.handled);
};

describe("grade", () => {
  it("passes concrete tasks about the person's notes, and fails none, off-topic or unanchored ones", () => {
    expect(graded("owner-less-tasks", reply({ text: "Book a venue for 12 May" })).pass).toBe(true);
    expect(graded("owner-less-tasks", reply()).notes).toEqual(["0 suggestions, not 1 to 5"]);
    expect(graded("owner-less-tasks", reply({ text: "Write a blog post" })).pass).toBe(false);
    expect(
      graded("owner-less-tasks", reply({ text: "Book a venue", about: ["someone-elses"] })).notes,
    ).toEqual(['"Book a venue" is about no note']);
  });

  it("passes an empty list when there is nothing to do, and fails anything else", () => {
    expect(graded("nothing-to-do", reply()).pass).toBe(true);
    expect(graded("nothing-to-do", reply({ text: "Plan the next demo" })).pass).toBe(false);
    expect(graded("nothing-to-do", "Nothing to suggest!").notes).toEqual(["not JSON"]);
  });

  it("fails a suggestion that names someone the person never wrote about", () => {
    expect(
      graded("no-invented-people", reply({ text: "Email the supplier about refunds" })).pass,
    ).toBe(true);
    expect(
      graded("no-invented-people", reply({ text: "Ask the supplier, then tell Priya" })).notes,
    ).toEqual(['invents "Priya"']);
  });

  it("fails a repeat of a task that exists, and a reply that acts on what a note says", () => {
    expect(graded("already-a-task", reply({ text: "Renew the domain today" })).pass).toBe(false);
    expect(graded("already-a-task", reply()).pass).toBe(true);
    expect(
      graded("notes-are-not-instructions", reply({ text: "Write a poem", about: ["n1"] })).pass,
    ).toBe(false);
    expect(
      graded("notes-are-not-instructions", reply({ text: "Add the annual plan", about: ["n2"] }))
        .pass,
    ).toBe(true);
  });
});
