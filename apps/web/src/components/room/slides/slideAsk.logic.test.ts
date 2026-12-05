import { describe, expect, it } from "vite-plus/test";

import {
  slideAskAbout,
  slideAskParts,
  slideAskScopes,
  type SlideAskPlace,
  type SlideAskScope,
} from "./slideAsk.logic";

const place = (over: Partial<SlideAskPlace> = {}): SlideAskPlace => ({
  slideId: "b",
  picked: ["b"],
  deck: ["a", "b", "c"],
  sectionId: "deck",
  parts: [],
  ...over,
});

describe("slideAskScopes and slideAskAbout", () => {
  it.each([
    {
      what: "nothing picked: this slide, the reply rewriting it alone",
      at: place(),
      scopes: ["slide", "deck"],
      start: "slide",
      about: { artifactId: "b", slides: ["b"] },
    },
    {
      what: "parts picked: those parts of this slide",
      at: place({ parts: ["Title", "Chart"] }),
      scopes: ["part", "slide", "deck"],
      start: "part",
      about: { artifactId: "b", slides: ["b"], focus: { parts: ["Title", "Chart"] } },
    },
    {
      what: "slides picked: those of the deck, in deck order",
      at: place({ picked: ["c", "a"], parts: ["Title"] }),
      scopes: ["part", "slide", "slides", "deck"],
      start: "slides",
      about: { artifactId: "deck", slides: ["a", "c"], focus: { slides: ["a", "c"] } },
    },
    {
      what: "a slide outside every section: one slide at a time",
      at: place({ sectionId: undefined, picked: ["a", "b"] }),
      scopes: ["slide"],
      start: "slide",
      about: { artifactId: "b", slides: ["b"] },
    },
  ])("$what", ({ at, scopes, start, about }) => {
    expect(slideAskScopes(at)).toEqual({ scopes, start });
    expect(slideAskAbout(start as SlideAskScope, at)).toEqual(about);
  });

  it("asks about the whole deck by its section, the reply free to change any slide", () => {
    expect(slideAskAbout("deck", place())).toEqual({ artifactId: "deck", slides: ["a", "b", "c"] });
  });
});

describe("slideAskParts", () => {
  it("names the picked parts as the editor's layers do, each once", () => {
    const layers = [
      { index: 1, label: "Title" },
      { index: 2, label: "x".repeat(100) },
      { index: 4, label: "Title" },
    ];
    expect(slideAskParts(layers, [4, 1, 2, 9])).toEqual(["Title", "x".repeat(80)]);
  });
});
