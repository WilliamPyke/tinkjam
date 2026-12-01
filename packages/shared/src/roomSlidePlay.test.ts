import { describe, expect, it } from "vite-plus/test";

import {
  roomSlidePlayAttributes,
  roomSlidePlayFilled,
  roomSlidePlayKit,
  roomSlidePlaySettingsOf,
} from "./roomSlidePlay.ts";

const KIT = roomSlidePlayKit();
const reading = (attrs: Readonly<Record<string, string>>) => (name: string) => attrs[name] ?? null;

describe("roomSlidePlay", () => {
  it("reads a piece's settings, clamping numbers and dropping what it cannot use", () => {
    const settings = roomSlidePlaySettingsOf(
      reading({
        "data-tj-play": " Count ",
        "data-tj-count-to": "1e9",
        "data-tj-count-from": "-5",
        "data-tj-count-ms": "999999",
        "data-tj-places": "7",
        "data-tj-prefix": "$<b>ig",
        "data-tj-src": "javascript:alert(1)",
        "data-tj-wire": "url(x)",
        "data-tj-port": "under",
      }),
    );
    expect(settings).toMatchObject({
      kind: "count",
      from: -5,
      to: 100,
      ms: 10000,
      places: 3,
      prefix: "$<b>ig",
      picture: null,
      wire: "accent",
      port: "right",
    });
    expect(roomSlidePlaySettingsOf(reading({ "data-tj-play": "script" }))).toBeNull();
    expect(KIT.picture("http://evil.example/x.png")).toBeNull();
    expect(KIT.picture("https://a.example/x.png")).toBe("https://a.example/x.png");
    expect(KIT.link("mailto:hi@example.com")).toBe("mailto:hi@example.com");
    expect(KIT.link("http://example.com/a")).toBe("http://example.com/a");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      'https://a.example/"x',
      "//evil",
    ]) {
      expect(KIT.link(bad)).toBeNull();
    }
  });

  it("keeps a tab list and hotspots in their limits", () => {
    const tabs = roomSlidePlaySettingsOf(
      reading({
        "data-tj-play": "tabs",
        "data-tj-tabs": JSON.stringify([
          { label: "", text: 7 },
          ...Array.from({ length: 9 }, () => ({ label: "x" })),
        ]),
      }),
    );
    expect(tabs?.tabs).toHaveLength(6);
    expect(tabs?.tabs[0]).toEqual({ label: "Option 1", text: "" });
    const one = roomSlidePlaySettingsOf(reading({ "data-tj-play": "tabs", "data-tj-tabs": "[" }));
    expect(one?.tabs.map((tab) => tab.label)).toEqual(["Option 1", "Option 2"]);
    const spots = roomSlidePlaySettingsOf(
      reading({
        "data-tj-play": "hotspots",
        "data-tj-spots": JSON.stringify([{ x: 140, y: -3, text: "a" }, null]),
      }),
    );
    expect(spots?.spots).toEqual([
      { x: 100, y: 0, text: "a" },
      { x: 50, y: 50, text: "" },
    ]);
  });

  it("reads actions in groups, leaving out any it does not understand, and writes them back", () => {
    const groups = KIT.actionsOf(
      "show ab12cd fade, hide ef34gh zoom; move ij56kl 120 -40 1.25 15, emph ab12cd shake; next, slide 3, link; eval(alert), show AB12CD, show ab12cd spin, slide 0, fill ab12cd url(x), fill ab12cd note-2, text ab12cd",
    );
    expect(groups).toEqual([
      [
        { do: "show", id: "ab12cd", effect: "fade" },
        { do: "hide", id: "ef34gh", effect: "zoom" },
      ],
      [
        { do: "move", id: "ij56kl", x: 120, y: -40, scale: 1.25, rotate: 15 },
        { do: "emph", id: "ab12cd", effect: "shake" },
      ],
      [{ do: "next" }, { do: "slide", number: 3 }, { do: "link" }],
      [
        { do: "fill", id: "ab12cd", colour: "note-2" },
        { do: "text", id: "ab12cd" },
      ],
    ]);
    expect(KIT.actionsOf(KIT.actionsText(groups))).toEqual(groups);
    expect(KIT.actionsOf("move ab12cd 99999 -99999 99 9999")).toEqual([
      [{ do: "move", id: "ab12cd", x: 4000, y: -4000, scale: 5, rotate: 360 }],
    ]);
    expect(KIT.actionsOf(Array(20).fill("next").join(", ")).flat()).toHaveLength(12);
    expect(KIT.triggerOf(reading({ "data-tj-do": "next", "data-tj-on": "after <x>" }))).toBeNull();
    expect(KIT.triggerOf(reading({ "data-tj-do": "next", "data-tj-on": "after ab12cd" }))).toEqual({
      on: { after: "ab12cd" },
      groups: [[{ do: "next" }]],
    });
  });

  it("takes only a shared state of short, plain pairs", () => {
    expect(
      KIT.stateOf([
        ["ab12cd", "ef34gh"],
        ["~ab12cd", "v1-fade|m1,2,1,0"],
      ]),
    ).toHaveLength(2);
    for (const bad of [
      "ab12cd",
      [["ab12cd"]],
      [["ab12cd", "<b>"]],
      [["ab12cd", "x".repeat(65)]],
      [["AB12CD", "1"]],
      [
        ["ab12cd", "1"],
        ["ab12cd", "2"],
      ],
      [["ab12cd", 1]],
    ]) {
      expect(KIT.stateOf(bad)).toBeNull();
    }
    expect(
      KIT.stateOf(Array.from({ length: 100 }, (_, at) => [`p${1000 + at}`, "1"])),
    ).toHaveLength(64);
  });

  it("draws an empty piece an agent wrote from its attributes, with every word escaped", () => {
    const page = `<section><div data-tj-play="connect" data-tj-label="&lt;img src=x onerror=alert(1)&gt;" data-tj-before='Say "hi"'></div><p data-tj-play="count" data-tj-count-to="1200" data-tj-prefix="$"></p><div data-tj-play="drag">Keep</div><div data-tj-play="tabs" data-tj-tabs='[{"label":"A","text":"1"},{"label":"B","text":"2"}]'><b>own</b></div></section>`;
    const filled = roomSlidePlayFilled(page);
    expect(filled).toContain('data-tj-part="port"');
    expect(filled).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(filled).not.toContain("<img src=x");
    expect(filled).toContain("Say &quot;hi&quot;");
    expect(filled).toContain(">$1,200</p>");
    expect(filled).toContain('<div data-tj-play="drag">Keep</div>');
    expect(filled).toContain("<b>own</b>");
    expect(roomSlidePlayFilled(filled)).toBe(filled);
  });

  it("stores only the settings that differ from an empty piece's", () => {
    const settings = roomSlidePlaySettingsOf(
      reading({ "data-tj-play": "connect", "data-tj-label": "Us", "data-tj-next": "" }),
    );
    expect(settings).not.toBeNull();
    const attributes = roomSlidePlayAttributes(settings!);
    expect(Object.entries(attributes).filter(([, value]) => value !== null)).toEqual([
      ["data-tj-label", "Us"],
      ["data-tj-next", ""],
    ]);
  });
});
