import { describe, expect, it } from "vite-plus/test";

import { presentAskedInAddress, presentLinkOf } from "./presentLink";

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
