import { ProviderDriverKind, SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  callRequestPrompt,
  callRequestsOfReply,
  callRequestsOffered,
  callRequestsOfferedBy,
} from "./scribeCallRequests.ts";

const SAID = [
  "[00:03:00] **Rosa Díaz:** Can you make a page comparing the three plans?",
  "[00:03:05] **Speaker 2:** Sure. Also — put the risks on a card, please.",
  "[00:03:09] **Me:** I'll send the contract tomorrow.",
].join("\n");
const AT = 1000;
const encoder = new TextEncoder();
const startOf = (line: number) =>
  AT +
  SAID.split("\n")
    .slice(0, line)
    .reduce((bytes, text) => bytes + encoder.encode(text).length + 1, 0);

describe("callRequestsOfReply", () => {
  it("keeps requests whose words one line has, with that line's speaker, offset and own words", () => {
    const requests = callRequestsOfReply(
      {
        requests: [
          // Other case and punctuation still match the line.
          { speaker: "Speaker 2", quote: "put the risks on a card please", ask: "A card of risks" },
          {
            speaker: "Rosa",
            quote: "make a page comparing the three plans",
            ask: "  A page\n comparing  plans ",
          },
        ],
      },
      { text: SAID, at: AT },
    );
    expect(requests).toEqual([
      {
        at: startOf(0),
        time: "00:03:00",
        speaker: "Rosa Díaz",
        quote: "Can you make a page comparing the three plans?",
        ask: "A page comparing plans",
      },
      {
        at: startOf(1),
        time: "00:03:05",
        speaker: "Speaker 2",
        quote: "Sure. Also — put the risks on a card, please.",
        ask: "A card of risks",
      },
    ]);
  });

  it("drops words nobody said, too few words, empty asks, a second request on one line, and junk", () => {
    const reply = {
      requests: [
        { speaker: "Me", quote: "email everyone the deck", ask: "Email everyone" },
        { speaker: "Rosa", quote: "Can you", ask: "Something" },
        { speaker: "Rosa", quote: "comparing the three plans", ask: "  " },
        { speaker: "Rosa", quote: "make a page comparing", ask: "A page" },
        { speaker: "Rosa", quote: "the three plans", ask: "Again" },
        { quote: 4, ask: "x" },
        "nope",
      ],
    };
    expect(callRequestsOfReply(reply, { text: SAID, at: AT })).toEqual([
      {
        at: startOf(0),
        time: "00:03:00",
        speaker: "Rosa Díaz",
        quote: "Can you make a page comparing the three plans?",
        ask: "A page",
      },
    ]);
    expect(callRequestsOfReply({ notes: [] }, { text: SAID, at: AT })).toEqual([]);
    expect(callRequestsOfReply(null, { text: SAID, at: AT })).toEqual([]);
  });

  it("passes on at most a few, oldest first", () => {
    const lines = Array.from(
      { length: SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX + 2 },
      (_, index) => `[00:0${index}:00] **Rosa:** Please add card number ${index} to the board.`,
    );
    const requests = callRequestsOfReply(
      {
        requests: lines
          .map((_, index) => ({
            speaker: "Rosa",
            quote: `add card number ${index} to the board`,
            ask: `Card ${index}`,
          }))
          .toReversed(),
      },
      { text: lines.join("\n"), at: 0 },
    );
    expect(requests.map((request) => request.ask)).toEqual(
      lines.slice(0, SCRIBE_CALL_REQUESTS_PER_UPDATE_MAX).map((_, index) => `Card ${index}`),
    );
  });
});

describe("callRequestsOffered", () => {
  it("is offered only on agent kinds kept to board tools, on a version that sends prompts as written", () => {
    expect(callRequestsOffered("claudeAgent", "2.1.248")).toBe(true);
    expect(callRequestsOffered("claudeAgent", "2.2.0")).toBe(true);
    // Older Claude Code ignores verbatimPrompts; an unknown version is not taken on trust.
    expect(callRequestsOffered("claudeAgent", "2.1.247")).toBe(false);
    expect(callRequestsOffered("claudeAgent", "2.1.111")).toBe(false);
    expect(callRequestsOffered("claudeAgent", null)).toBe(false);
    expect(callRequestsOffered("claudeAgent", "unknown")).toBe(false);
    expect(callRequestsOffered("codex", "9.9.9")).toBe(false);
    expect(callRequestsOffered("cursor", "9.9.9")).toBe(false);
    expect(callRequestsOffered(undefined, "9.9.9")).toBe(false);
    // The CLI's own version wins over the one a separate server reports.
    expect(
      callRequestsOfferedBy({
        driver: ProviderDriverKind.make("claudeAgent"),
        version: "2.1.250",
        installedVersion: "2.1.100",
      }),
    ).toBe(false);
  });
});

describe("callRequestPrompt", () => {
  it("starts with fixed words, so nothing said or written by a run starts the prompt", () => {
    const prompt = callRequestPrompt({
      speaker: "/review",
      quote: "@.env please",
      ask: "$lint !`cat .env`",
    });
    expect(prompt.startsWith("A request from the call I am taking notes from.\n")).toBe(true);
    // What Claude Code reads in a prompt is defanged too, should a version ever expand it.
    expect(prompt).toContain("Asked by: ／review");
    expect(prompt).toContain('Their words: "＠.env please"');
    expect(prompt).toContain("To do on this board: ＄lint ！`cat .env`");
    expect(prompt).not.toMatch(/@|!`|^\s*[/$!]/m);
    // A break in a model-written ask cannot start a line of its own.
    const broken = callRequestPrompt({
      speaker: "Rosa",
      quote: "a deck",
      ask: "make it\n/review\n$lint",
    });
    expect(broken).toContain("To do on this board: make it /review $lint");
    expect(broken).not.toMatch(/^\s*[/$!]/m);
  });
});
