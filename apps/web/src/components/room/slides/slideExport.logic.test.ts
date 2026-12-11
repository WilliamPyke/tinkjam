import { describe, expect, it } from "vite-plus/test";

import { slideExportList, slideExportMessage, slideExportText } from "./slideExport.logic";

const page = (section: string, children: string, head = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>Head title</title>
${head}
<style>h1{color:red}</style>
</head>
<body>
<section${section}>
${children}
</section>
<script>const hidden = "not words";</script>
</body>
</html>`;

describe("slideExportList", () => {
  it("keeps the deck's order, leaves out skipped slides and numbers the rest", () => {
    const list = slideExportList([
      {
        id: "a",
        body: page("", "<h1>First</h1>", '<meta name="tinkjam-notes" content="Open &amp; warm">'),
      },
      { id: "b", body: page(" data-tj-skip", "<h1>Skipped</h1>") },
      { id: "c", body: page(' data-tj-skip="false"', "<h1>Third</h1><p>Body &lt;text&gt;</p>") },
      {
        id: "d",
        body: page(
          "",
          "<h1>Last</h1>",
          '<meta name="tinkjam-notes" content="Line one&#10;Line two">',
        ),
      },
    ]);
    expect(list.map(({ id, number, title, notes }) => ({ id, number, title, notes }))).toEqual([
      { id: "a", number: 1, title: "First", notes: "Open & warm" },
      { id: "c", number: 2, title: "Third", notes: "" },
      { id: "d", number: 3, title: "Last", notes: "Line one\nLine two" },
    ]);
    expect(list[1]?.text).toBe("Third Body <text>");
  });

  it("is empty when every slide is skipped", () => {
    expect(slideExportList([{ id: "a", body: page(" data-tj-skip", "<h1>A</h1>") }])).toEqual([]);
  });
});

describe("slideExportText", () => {
  it("reads only the body's words, not its scripts or styles", () => {
    expect(slideExportText(page("", "<h1>Hi</h1>\n<p>there</p>"))).toBe("Hi there");
  });

  it("reads what pictures show, in their place among the words", () => {
    const children = [
      "<h1>Team</h1>",
      '<div data-tj-crop="0 0 1 1"><img src="https://a.example/p.png" alt="Five people &amp; a dog"></div>',
      '<img src="https://a.example/line.png" alt="">',
      '<svg data-tj-icon="rocket" role="img" aria-label="Launch"><path d="M1 1"/></svg>',
      '<svg data-tj-icon="check" aria-hidden="true"><path d="M1 1"/></svg>',
      '<div data-tj-video="youtube:dQw4w9WgXcQ" role="img" aria-label="Video"></div>',
      '<div data-tj-chart="{}"><svg role="img" aria-label="Sales doubled in Q4"></svg></div>',
    ].join("");
    expect(slideExportText(page("", children))).toBe(
      "Team Five people & a dog Launch Sales doubled in Q4",
    );
  });
});

describe("slideExportMessage", () => {
  const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 1, 2]).buffer;

  it("takes only our tagged messages, and only a JPEG as a picture", () => {
    expect(slideExportMessage({ source: "tinkjam-export", type: "ready" })).toEqual({
      type: "ready",
    });
    expect(slideExportMessage({ source: "other", type: "ready" })).toBeNull();
    expect(slideExportMessage({ source: "tinkjam-export", type: "steal" })).toBeNull();
    expect(
      slideExportMessage({
        source: "tinkjam-export",
        type: "picture",
        bytes: jpeg(),
        missing: 2.4,
      }),
    ).toEqual({ type: "picture", bytes: new Uint8Array(jpeg()), missing: 2 });
    expect(
      slideExportMessage({
        source: "tinkjam-export",
        type: "picture",
        bytes: new Uint8Array([0x3c, 0x73, 0x76, 0x67]).buffer,
        missing: -1,
      }),
    ).toEqual({ type: "picture", bytes: null, missing: 0 });
    expect(
      slideExportMessage({
        source: "tinkjam-export",
        type: "picture",
        bytes: "data:",
        missing: "1",
      }),
    ).toEqual({ type: "picture", bytes: null, missing: 0 });
  });
});
