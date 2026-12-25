import { describe, expect, it } from "vite-plus/test";

import {
  type VoiceCommand,
  voiceCardNamed,
  voiceCommand,
  voiceDictation,
} from "./boardVoiceGrammar.logic";

const CARDS = [
  { ref: "note:pricing", label: "Pricing" },
  { ref: "note:onboarding", label: "Onboarding is too long for new teams" },
  { ref: "note:risks", label: "Risks" },
  { ref: "note:churn-a", label: "Churn in Q3" },
  { ref: "note:churn-b", label: "Churn in Q4" },
  { ref: "note:launch", label: "Launch plan" },
];
const ON_BOARD = { cards: CARDS, presenting: false };
const PRESENTING = { cards: CARDS, presenting: true };

const ROWS: ReadonlyArray<readonly [string, VoiceCommand | null, typeof ON_BOARD?]> = [
  // The view.
  ["zoom in", { type: "zoom", factor: 1.5 }],
  ["Zoom in.", { type: "zoom", factor: 1.5 }],
  ["please zoom in a bit", { type: "zoom", factor: 1.2 }],
  ["can you zoom in a lot, please", { type: "zoom", factor: 2 }],
  ["zoom out", { type: "zoom", factor: 1 / 1.5 }],
  ["okay zoom out a little", { type: "zoom", factor: 1 / 1.2 }],
  ["fit everything", { type: "fit" }],
  ["show me everything", { type: "fit" }],
  ["Show the whole board.", { type: "fit" }],
  ["zoom to fit", { type: "fit" }],
  ["zoom all the way out", { type: "fit" }],
  ["zoom to pricing", { type: "zoom-to", ref: "note:pricing" }],
  ["Zoom to the pricing section.", { type: "zoom-to", ref: "note:pricing" }],
  ["go to risks", { type: "zoom-to", ref: "note:risks" }],
  ["show me the launch plan", { type: "zoom-to", ref: "note:launch" }],
  ["zoom to prising", { type: "zoom-to", ref: "note:pricing" }],
  ["zoom in on onboarding is too long", { type: "zoom-to", ref: "note:onboarding" }],
  ["find lunch plan", { type: "zoom-to", ref: "note:launch" }],
  ["zoom to this", { type: "zoom-selection" }],
  ["zoom in on these", { type: "zoom-selection" }],
  ["focus on that", { type: "zoom-selection" }],
  ["scroll left", { type: "pan", dx: -320, dy: 0 }],
  ["go down", { type: "pan", dx: 0, dy: 320 }],
  // The selection.
  ["select all", { type: "select-all" }],
  ["select everything", { type: "select-all" }],
  ["select all the cards", { type: "select-all" }],
  ["clear selection", { type: "clear-selection" }],
  ["clear the selection", { type: "clear-selection" }],
  ["deselect", { type: "clear-selection" }],
  ["select nothing", { type: "clear-selection" }],
  ["next card", { type: "step", direction: 1 }],
  ["previous card", { type: "step", direction: -1 }],
  ["next", { type: "step", direction: 1 }],
  // Taking things back.
  ["undo", { type: "undo" }],
  ["Undo that.", { type: "undo" }],
  ["take that back", { type: "undo" }],
  ["redo", { type: "redo" }],
  ["redo that please", { type: "redo" }],
  ["undo what my agent did", { type: "undo-agent" }],
  ["undo what the agent just did", { type: "undo-agent" }],
  ["undo my agent's last change", { type: "undo-agent" }],
  // Adding.
  ["add a note", { type: "add", kind: "note", text: "" }],
  ["add a note: pricing is too high", { type: "add", kind: "note", text: "Pricing is too high" }],
  ["Add a note, pricing is too high.", { type: "add", kind: "note", text: "Pricing is too high" }],
  ["add a note saying talk to Sam", { type: "add", kind: "note", text: "Talk to Sam" }],
  [
    "make a sticky note that says ship on Friday",
    { type: "add", kind: "note", text: "Ship on Friday" },
  ],
  ["new note buy milk and eggs", { type: "add", kind: "note", text: "Buy milk and eggs" }],
  ["add a note saying thank you", { type: "add", kind: "note", text: "Thank you" }],
  ["note: remember the demo", { type: "add", kind: "note", text: "Remember the demo" }],
  ["add a task to call the bank", { type: "add", kind: "task", text: "Call the bank" }],
  ["create a task: review the deck", { type: "add", kind: "task", text: "Review the deck" }],
  ["add a to-do book the room", { type: "add", kind: "task", text: "Book the room" }],
  ["new section called risks", { type: "section", name: "Risks" }],
  ["add a section named Next steps", { type: "section", name: "Next steps" }],
  ["make a new section", { type: "section", name: "" }],
  ["create a section for ideas", { type: "section", name: "Ideas" }],
  // What is selected or pointed at.
  ["connect these", { type: "connect" }],
  ["link them together", { type: "connect" }],
  ["connect these two", { type: "connect" }],
  ["draw a line between these", { type: "connect" }],
  ["group these", { type: "group" }],
  ["group them together in a section", { type: "group" }],
  ["put these in a section", { type: "group" }],
  ["make a section for these", { type: "group" }],
  ["tidy this", { type: "tidy" }],
  ["tidy up", { type: "tidy" }],
  ["tidy these up", { type: "tidy" }],
  ["line these up", { type: "tidy" }],
  ["duplicate", { type: "duplicate" }],
  ["duplicate this", { type: "duplicate" }],
  ["make a copy of that", { type: "duplicate" }],
  ["delete that", { type: "delete" }],
  ["remove these", { type: "delete" }],
  ["get rid of it", { type: "delete" }],
  ["move it left", { type: "move", dx: -48, dy: 0 }],
  ["move this to the right", { type: "move", dx: 48, dy: 0 }],
  ["nudge it up a bit", { type: "move", dx: 0, dy: -12 }],
  ["move these down a lot", { type: "move", dx: 0, dy: 192 }],
  // Slides.
  ["present", { type: "present" }],
  ["start presenting", { type: "present" }],
  ["start the presentation", { type: "present" }],
  ["next slide", { type: "slide", direction: 1 }],
  ["previous slide", { type: "slide", direction: -1 }],
  ["next", { type: "slide", direction: 1 }, PRESENTING],
  ["go back", { type: "slide", direction: -1 }, PRESENTING],
  // Stopping, and the big agent.
  ["stop", { type: "stop" }],
  ["Stop!", { type: "stop" }],
  ["never mind", { type: "stop" }],
  ["cancel that", { type: "stop" }],
  ["ask my agent to make a deck about this", { type: "ask-agent", text: "Make a deck about this" }],
  ["Ask my agent: what is missing here?", { type: "ask-agent", text: "What is missing here" }],
  [
    "tell the agent to research our competitors",
    { type: "ask-agent", text: "Research our competitors" },
  ],
  // Two asks in one, or work that needs thought: the model's.
  ["add a note saying hi and put it in risks", null],
  ["add three notes: pricing, onboarding, churn", null],
  ["add notes for each risk", null],
  ["add a note summarising this section", null],
  ["add a note with the key points", null],
  ["add a task for each person", null],
  ["new section called risks and move these into it", null],
  ["make a section called days with two notes: monday, tuesday", null],
  ["new section called risks with three cards", null],
  ["zoom in and select all", null],
  ["select all and delete them", null],
  ["delete that and undo", null],
  ["group these and call it risks", null],
  ["connect these to the pricing card", null],
  ["make these yellow", null],
  ["turn these into tasks", null],
  ["move it into risks", null],
  ["move it next to pricing", null],
  ["delete everything", null],
  ["delete the pricing note", null],
  ["tidy the whole board", null],
  ["summarise this section in one note", null],
  ["make a deck about this", null],
  ["zoom to budget", null],
  ["zoom to churn", null],
  ["go back", null],
  ["what is on this board", null],
  ["undo the last three things", null],
  ["stop adding notes", null],
  ["ask my agent", null],
  ["", null],
  ["please", null],
];

describe("voiceCommand", () => {
  it.each(
    ROWS.map(([said, command, context]) => ({ said, command, context: context ?? ON_BOARD })),
  )("$said", ({ said, command, context }) => {
    expect(voiceCommand(said, context)).toEqual(command);
  });
});

describe("voiceDictation", () => {
  it.each([
    ["add a note", { kind: "note", text: "" }],
    ["Add a note. Pricing is", { kind: "note", text: "Pricing is" }],
    ["um add a task call Sam tomorrow", { kind: "task", text: "Call Sam tomorrow" }],
    ["add a note pricing is too high and put it in risks", null],
    ["add notes", null],
    ["zoom in", null],
  ] as const)("%j", (said, dictated) => {
    expect(voiceDictation(said)).toEqual(dictated);
  });
});

describe("voiceCardNamed", () => {
  it.each([
    ["pricing", "note:pricing"],
    ["the Pricing", "note:pricing"],
    ["prizing", "note:pricing"],
    ["onboarding", "note:onboarding"],
    ["onboarding is too long", "note:onboarding"],
    ["launch", "note:launch"],
    ["churn in q4", "note:churn-b"],
    // Two cards start the same way: neither is guessed.
    ["churn", null],
    ["budget", null],
    ["", null],
  ] as const)("%j", (spoken, ref) => {
    expect(voiceCardNamed(spoken, CARDS)).toBe(ref);
  });
});
