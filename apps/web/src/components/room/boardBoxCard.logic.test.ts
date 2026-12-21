import { GuestId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { boardBoxAgent, boardBoxOwnName, boardBoxWhose } from "./boardBoxCard.logic";

describe("boardBoxOwnName", () => {
  const asked = "Make a slide deck about the pricing risks on this board: the Pricing task";

  it.each([
    ["nothing", "", [asked], ""],
    ["the request, whole", asked, [asked], ""],
    ["the request, cut short as a chat's title is", `${asked.slice(0, 40)}…`, [asked], ""],
    ["the request in other spacing", `  ${asked.replace(" ", "\n")} `, [asked], ""],
    // The box keeps the start of a long request; its name was cut from the whole of it.
    ["more of the request than the box kept", asked, [`${asked.slice(0, 30)}…`], ""],
    ["a name someone typed", "Pricing", [asked], "Pricing"],
    [
      "a short name a request happens to start with",
      "Make a slide deck",
      [asked],
      "Make a slide deck",
    ],
    ["a name that starts as no request does", "Make it shorter", [asked], "Make it shorter"],
    ["a name on a box not asked yet", "Research", [], "Research"],
  ])("takes %s", (_what, title, requests, name) => {
    expect(boardBoxOwnName(title, requests)).toBe(name);
  });
});

describe("boardBoxWhose", () => {
  const sam = GuestId.make("sam");
  const guests = [{ id: sam, name: "Sam" }];

  it("says whose agent a box is in a word, and whose agent ran a guest's last request", () => {
    expect(boardBoxWhose({}, { guests, viewer: null })).toBe("yours");
    expect(boardBoxWhose({}, { guests, viewer: sam, ownerName: "Alex" })).toBe("Alex's");
    expect(boardBoxWhose({ guestId: sam }, { guests, viewer: sam })).toBe("yours");
    expect(boardBoxWhose({ guestId: sam }, { guests, viewer: null })).toBe("Sam's");
    expect(boardBoxWhose({ guestId: sam }, { guests, viewer: null }, { guestId: sam })).toBe(
      "Sam's",
    );
    expect(boardBoxWhose({ guestId: sam }, { guests, viewer: null }, {})).toBe(
      "Sam's, through your agent",
    );
  });
});

describe("boardBoxAgent", () => {
  it("names the agent from what the board knows of its model, newest first", () => {
    expect(boardBoxAgent([undefined, "Claude Haiku 5.5"]).name).toBe("Claude");
    expect(boardBoxAgent(["codex", "Claude Haiku 5.5"]).name).toBe("Codex");
    expect(boardBoxAgent([undefined, ""])).toEqual({ name: "Agent", icon: null });
  });
});
