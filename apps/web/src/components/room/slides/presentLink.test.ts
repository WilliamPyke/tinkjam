import { describe, expect, it } from "vite-plus/test";

import { presentAskedInAddress, presentLinkOf } from "./presentLink";

describe("presentLinkOf", () => {
  const here = "https://app.tinkjam.com/guest?host=boards.tinkjam.com&share=s1#old";

  it("carries the view link this viewer came by, and no other invite", () => {
    const viewed = new URL(presentLinkOf("slide-2", here, "s1.v.signature"));
    expect(viewed.hash).toBe("#s1.v.signature");
    expect(presentAskedInAddress(viewed.search)).toBe("slide-2");
    expect(viewed.searchParams.get("share")).toBe("s1");
    expect(new URL(presentLinkOf("slide-2", here)).hash).toBe("");
  });
});
