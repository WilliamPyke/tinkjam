import { describe, expect, it } from "vite-plus/test";

import { slideTableInsertHtml } from "./slideBlocks.logic";

describe("slideTableInsertHtml", () => {
  it("starts as a lined, striped table with a filled header row of named columns", () => {
    const html = slideTableInsertHtml(3, 3);
    expect(html).toContain('class="tj-tb tj-hs tj-st tj-ln"');
    expect(html).toContain("<th>Column 1</th><th>Column 2</th><th>Column 3</th>");
    expect(html.match(/<tr><td>/g)).toHaveLength(2);
  });
});
