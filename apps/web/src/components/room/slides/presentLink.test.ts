import { describe, expect, it } from "vite-plus/test";

import { presentAskedInAddress, presentLinkFor, presentLinkOf } from "./presentLink";

describe("presentLinkOf", () => {
  const here = "https://app.tinkjam.com/b/s1#old";
  const viewLink = "https://app.tinkjam.com/guest?host=boards.tinkjam.com#s1.v.signature";

  it("is the view link this viewer came by, and otherwise carries no invite", () => {
    const viewed = new URL(presentLinkOf("slide-2", here, viewLink));
    expect(viewed.pathname).toBe("/guest");
    expect(viewed.hash).toBe("#s1.v.signature");
    expect(viewed.searchParams.get("host")).toBe("boards.tinkjam.com");
    expect(presentAskedInAddress(viewed.search)).toBe("slide-2");
    const own = new URL(presentLinkOf("slide-2", here));
    expect([own.pathname, own.hash, presentAskedInAddress(own.search)]).toEqual([
      "/b/s1",
      "",
      "slide-2",
    ]);
  });
});

describe("presentLinkFor", () => {
  const here = "https://app.tinkjam.com/b/s1";
  const viewLink = "https://app.tinkjam.com/guest?host=boards.tinkjam.com#s1.v.signature";

  it("is the board's view link where it is on, whoever copies it, and says anyone can watch", () => {
    const link = presentLinkFor("slide-2", { href: here, viewLink, manage: false, cloud: true });
    expect(new URL(link.url).hash).toBe("#s1.v.signature");
    expect(link.opens).toBe("anyone");
  });

  it("is the board's own address with no view link on, and says only people on it can open it", () => {
    const member = presentLinkFor("slide-2", { href: here, manage: false, cloud: true });
    expect(new URL(member.url).pathname).toBe("/b/s1");
    expect(member.opens).toBe("members");
    expect(member.turnOn).toBe("ask");
    expect(presentLinkFor("slide-2", { href: here, manage: true, cloud: true }).turnOn).toBe(
      "share",
    );
    // A board on someone's computer has no view link to turn on.
    expect(presentLinkFor("slide-2", { href: here, cloud: false }).turnOn).toBeUndefined();
  });
});
