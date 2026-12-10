import { describe, expect, it } from "vite-plus/test";

import { boardPageCodeLaidOut } from "./boardPageCode.logic";

const squeezed = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>Roofs  done</title><style>.a > b{color:red}</style></head><body>${body}</body></html>`;

describe("boardPageCodeLaidOut", () => {
  it("lays squeezed HTML out one block per line, keeping text, inline tags and raw text as they are", () => {
    const html = squeezed(
      `<main class="hero" data-x="a>b"><h1>Roofs <em>done</em> right</h1><ul><li><a href="/q">Get a quote</a></li><li>Call</li></ul><pre><div>kept</div></pre><script>if (a<b) go("</div><div>")</script></main>`,
    );
    expect(boardPageCodeLaidOut(html)).toBe(
      [
        "<!doctype html>",
        "<html>",
        "  <head>",
        '    <meta charset="utf-8">',
        "    <title>Roofs  done</title>",
        "    <style>.a > b{color:red}</style>",
        "  </head>",
        "  <body>",
        '    <main class="hero" data-x="a>b">',
        "      <h1>Roofs <em>done</em> right</h1>",
        "      <ul>",
        '        <li><a href="/q">Get a quote</a></li>',
        "        <li>Call</li>",
        '      </ul><pre><div>kept</div></pre><script>if (a<b) go("</div><div>")</script>',
        "    </main>",
        "  </body>",
        "</html>",
      ].join("\n"),
    );
  });

  it("leaves HTML already on short lines, and pages where added whitespace could show, as stored", () => {
    expect(boardPageCodeLaidOut("<!doctype html>\n<html>\n<body><p>Hi</p></body>\n</html>")).toBe(
      null,
    );
    for (const risky of [
      `<div style="display: inline-block">A</div><div>B</div>`,
      `<div class="flex inline-flex">A</div><div>B</div>`,
      `<div style="white-space:pre-wrap"><p>A</p><p>B</p></div>`,
      `<ul id="l"><li>A</li><li>B</li></ul><script>l.firstChild.remove()</script>`,
      `<div id="d"><p>A</p></div><script>alert(d.innerHTML)</script>`,
    ]) {
      expect(boardPageCodeLaidOut(squeezed(`${risky}${"<p>Filler text</p>".repeat(12)}`))).toBe(
        null,
      );
    }
    // Writing markup or text in is not reading it back.
    expect(
      boardPageCodeLaidOut(
        squeezed(`<div id="d"></div><script>d.textContent = "Hi"</script>${"<p>x</p>".repeat(20)}`),
      ),
    ).not.toBe(null);
  });
});
