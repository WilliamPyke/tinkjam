import { describe, expect, it } from "vite-plus/test";

import { newBoardSlide } from "../boardSlide.logic";
import { slideCharts, slideTables } from "./slideBlocks.logic";
import {
  slideClipRead,
  slideClipWrite,
  slidePastedBox,
  slideStyleCopied,
} from "./slideClipboard.logic";
import type { SlideSelection } from "./slideEdit.logic";

/** The one element a paste makes: its tag and what it holds, without its placing style. */
const box = (html: string | null) => {
  const template = document.createElement("template");
  template.innerHTML = html ?? "";
  const el = template.content.firstElementChild;
  return {
    tag: el?.tagName.toLowerCase(),
    inner: el?.innerHTML,
    count: template.content.children.length,
  };
};

/** Every element and attribute in pasted markup is one the editor itself writes. */
const ownMarkupOnly = (html: string | null) => {
  const template = document.createElement("template");
  template.innerHTML = html ?? "";
  for (const el of Array.from(template.content.querySelectorAll("*"))) {
    expect(["p", "div", "span", "a", "ul", "ol", "li", "br"]).toContain(el.tagName.toLowerCase());
    const allowed = el.tagName === "A" ? ["href", "target", "rel"] : ["style"];
    for (const name of el.getAttributeNames()) expect(allowed).toContain(name);
    const style = el.getAttribute("style") ?? "";
    expect(style).not.toMatch(/url\(|expression|javascript/i);
  }
};

const paste = (html: string, text = "") =>
  slidePastedBox({ html, text }, { plain: false, themed: false });

describe("the slide clipboard", () => {
  const title =
    '<p data-tj-keep="2" style="position:absolute;left:10px;top:20px" data-tj-name="Title" data-tj-build="fade" data-tj-step="1">Hello <b>you</b></p>';
  const picture = '<img src="https://example.com/a.png" style="position:absolute;left:0px">';
  const restored = [
    '<p style="position:absolute;left:10px;top:20px" data-tj-name="Title" data-tj-build="fade" data-tj-step="1">Hello <b>you</b></p>',
    picture,
  ];

  it("restores copied elements exactly, by its own type or the marked html, without the page's markers", () => {
    const forms = slideClipWrite({ kind: "elements", items: [title, picture] });
    expect(slideClipRead({ custom: forms.custom, html: "" })).toEqual({
      kind: "elements",
      items: restored,
    });
    // As a browser hands back html put on the clipboard: wrapped, with the type left behind.
    const wrapped = `<html><body><!--StartFragment--><meta charset="utf-8">${forms.html}<!--EndFragment--></body></html>`;
    expect(slideClipRead({ custom: "", html: wrapped })).toEqual({
      kind: "elements",
      items: restored,
    });
  });

  it("gives other apps plain html and text: the words, and pictures by address", () => {
    const forms = slideClipWrite({ kind: "elements", items: [title, picture] });
    expect(forms.text).toBe("Hello you");
    expect(forms.html).toContain('<p>Hello you</p><img src="https://example.com/a.png" alt="">');
    const slides = slideClipWrite({
      kind: "slides",
      items: [newBoardSlide("Plan"), newBoardSlide("Ask")],
    });
    expect(slides.text).toBe("Plan\n\nSubtitle\n\nAsk\n\nSubtitle");
    expect(slideClipRead({ custom: slides.custom, html: "" })?.items).toHaveLength(2);
  });

  it("pastes a table with its style and a chart drawn from its data, not from the clipboard", () => {
    const table = slideTables.html(slideTables.blank(2, 2));
    const chart = slideCharts
      .html(slideCharts.blank("bar"))
      .replace(
        /<svg[\s\S]*<\/svg>/,
        '<svg><a href="https://evil.example"><text>x</text></a></svg>',
      );
    const read = slideClipRead({
      custom: slideClipWrite({ kind: "elements", items: [table, chart] }).custom,
      html: "",
    });
    expect(read?.items).toHaveLength(2);
    expect(read?.items[0]).toBe(table);
    expect(read?.items[1]).toContain("data-tj-chart");
    expect(read?.items[1]).toContain('role="img"');
    expect(read?.items[1]).not.toContain("evil.example");
    const text = slideClipWrite({ kind: "elements", items: [table.replace(/<th>/g, "<th>Cell")] });
    expect(text.text).toBe("Cell Cell");
  });

  it("takes nothing that could run, load a page, or is not a slide from a pasted clip", () => {
    const hostile = JSON.stringify({
      tinkjam: 1,
      kind: "elements",
      items: [
        "<script>alert(1)</script>",
        '<div onclick="steal()" style="left:0"><iframe src="https://evil.example"></iframe><a href=" javascript:alert(1)">a</a><style>body{display:none}</style>ok</div>',
        '<svg data-tj-icon="check" viewBox="0 0 24 24"><path d="M1 1"/><foreignObject><div>x</div></foreignObject><animate attributeName="href" to="javascript:alert(1)"/><set attributeName="onclick" to="alert(1)"/><use href="https://evil.example/x.svg#a"/><use href="#a"/><image href="https://evil.example/x.png"/><a href="https://evil.example"><path d="M2 2"/></a></svg>',
        '<div data-tj-video="iframe:https://evil.example" data-tj-autoplay=""><img src="https://i.ytimg.com/vi/x/hqdefault.jpg" alt=""></div>',
        '<div data-tj-video="youtube:dQw4w9WgXcQ" data-tj-autoplay="" role="img" aria-label="Launch film"></div>',
        '<div data-tj-crop="0 0 9 9"><img src="https://a.example/p.png" alt="Team"></div>',
        '<div data-tj-crop="0.1 0 0.5 1"><img src="https://a.example/p.png" alt="Team"></div>',
        '<div data-tj-shape="star" style="position:absolute;filter:drop-shadow(0 2px 3px #000)"><div data-tj-fill="" style="clip-path:polygon(50% 0%,100% 100%,0% 100%);background:var(--tj-accent)"></div><svg data-tj-outline="" viewBox="0 0 100 100" onload="alert(1)"><polygon points="50,0 100,100 0,100" vector-effect="non-scaling-stroke"/><foreignObject><div>x</div></foreignObject></svg></div>',
        '<div data-tj-shape="toString"><div data-tj-fill="" style="clip-path:url(https://evil.example/c.svg#a);background:red"></div><svg data-tj-outline="" viewBox="0 0 100 100"><polygon points="0,0 1,1"/><image href="https://evil.example/x.png"/></svg></div>',
        '<svg data-tj-line="" data-tj-route="elbow" data-tj-from="x:left" data-tj-to="abcd1234:left"><path d="M0 0"/><text data-tj-label="">Hi</text></svg>',
        '<div data-tj-id="&quot;]evil" data-tj-from="abcd1234:left"></div>',
        '<div data-tj-play="reveal" data-tj-id="ab12cd34" data-tj-reveal="blur" data-tj-src="javascript:alert(1)" data-tj-wire="url(https://evil.example)"><img src="x" onerror="alert(1)"></div>',
        '<button data-tj-do="show ab12cd34 fade, link; eval(alert(1)), move ab12cd34 9e9 0" data-tj-on="after &lt;b&gt;" data-tj-href="javascript:alert(1)" data-tj-text="Hi">Go</button>',
        '<div data-tj-play="evil" data-tj-tabs="[1" data-tj-do="eval">x</div>',
      ],
    });
    expect(slideClipRead({ custom: hostile, html: "" })).toEqual({
      kind: "elements",
      items: [
        '<div style="left:0"><a>a</a>ok</div>',
        '<svg data-tj-icon="check" viewBox="0 0 24 24"><path d="M1 1"></path><use href="#a"></use></svg>',
        '<div><img src="https://i.ytimg.com/vi/x/hqdefault.jpg" alt=""></div>',
        expect.stringMatching(
          /^<div data-tj-video="youtube:dQw4w9WgXcQ" data-tj-autoplay="" role="img" aria-label="Launch film"><div style=[^>]*><\/div><svg viewBox="0 0 960 540" aria-hidden="true"(?:(?!ytimg)[^])*$/,
        ),
        '<div><img src="https://a.example/p.png" alt="Team"></div>',
        '<div data-tj-crop="0.1 0 0.5 1"><img src="https://a.example/p.png" alt="Team"></div>',
        '<div data-tj-shape="star" style="position:absolute;filter:drop-shadow(0 2px 3px #000)"><div data-tj-fill="" style="clip-path:polygon(50% 0%,100% 100%,0% 100%);background:var(--tj-accent)"></div><svg data-tj-outline="" viewBox="0 0 100 100"><polygon points="50,0 100,100 0,100" vector-effect="non-scaling-stroke"></polygon></svg></div>',
        '<div><div data-tj-fill="" style="background: red;"></div><svg data-tj-outline="" viewBox="0 0 100 100"><polygon points="0,0 1,1"></polygon></svg></div>',
        '<svg data-tj-line="" data-tj-route="elbow" data-tj-to="abcd1234:left"><path d="M0 0"></path><text data-tj-label="">Hi</text></svg>',
        '<div data-tj-from="abcd1234:left"></div>',
        '<div data-tj-play="reveal" data-tj-id="ab12cd34" data-tj-reveal="blur"><div data-tj-part="back" style="position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;display:grid;place-items:center;border-radius:var(--tj-radius);background:var(--tj-surface);color:var(--tj-muted);font-size:32px;filter:blur(24px)">Picture</div></div>',
        '<button data-tj-do="show ab12cd34 fade, link; move ab12cd34 0 0 1 0" data-tj-text="Hi">Go</button>',
        "<div>x</div>",
      ],
    });
    const notSlides = JSON.stringify({ tinkjam: 1, kind: "slides", items: ["<p>Hi</p>"] });
    expect(slideClipRead({ custom: notSlides, html: "" })).toBeNull();
    expect(slideClipRead({ custom: "{not json", html: "" })).toBeNull();
    expect(
      slideClipRead({
        custom: JSON.stringify({ tinkjam: 2, kind: "elements", items: ["<p>x</p>"] }),
        html: "",
      }),
    ).toBeNull();
    expect(slideClipRead({ custom: "", html: "<p>Just text</p>" })).toBeNull();
  });
});

describe("slidePastedBox", () => {
  it("keeps bold, italic, underline and links from rich text, in the slide's own text style", () => {
    const pasted = paste(
      '<p class="lead" style="font-family:Comic Sans MS;font-size:40px;color:red">Hello <b>bold</b>, <em>soft</em>, <u>marked</u> and <a href="https://example.com" title="x">a link</a></p>',
    );
    expect(box(pasted)).toEqual({
      tag: "p",
      count: 1,
      inner:
        'Hello <span style="font-weight:700">bold</span>, <span style="font-style:italic">soft</span>, <span style="text-decoration-line:underline">marked</span> and <a href="https://example.com/" target="_blank" rel="noopener noreferrer">a link</a>',
    });
    expect(pasted).toContain("color:#17141c");
    expect(pasted).not.toContain("Comic");
    expect(
      slidePastedBox({ html: "<p>Hi</p>", text: "" }, { plain: false, themed: true }),
    ).toContain("font-family:var(--tj-body)");
  });

  it("reads bold and italic from a document's inline styles, as a word processor copies them", () => {
    const docs =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-size:11pt;font-weight:700;">Bold</span><span style="font-weight:400;font-style:italic"> soft</span></p></b>';
    expect(box(paste(docs)).inner).toBe(
      '<span style="font-weight:700">Bold</span><span style="font-style:italic"> soft</span>',
    );
  });

  it("keeps lists and paragraphs, nested lists inside their item", () => {
    const pasted = paste(
      "<h2>Plan</h2><ul><li>One</li><li>Two<ul><li>Deep</li></ul></li></ul><ol><li>First</li></ol>",
    );
    expect(box(pasted).tag).toBe("div");
    expect(pasted).toContain(
      '<p style="margin:0 0 16px"><span style="font-weight:700">Plan</span></p>',
    );
    expect(pasted).toContain(
      '<li>One</li><li>Two<ul style="margin:0;padding-left:1.2em"><li>Deep</li></ul></li></ul>',
    );
    expect(pasted).toContain('list-style-type:decimal"><li>First</li></ol>');
    ownMarkupOnly(pasted);
  });

  it("drops scripts, handlers, styles, classes, frames, pictures and script links from pasted html", () => {
    const hostile = `<p>Hi<script>alert(1)</script><img src=x onerror="alert(2)"><a href="JaVaScRiPt:alert(3)">click</a><a href="java\tscript:alert(4)">tab</a><svg onload="alert(5)"><text>svg</text></svg><iframe src="https://evil.example"></iframe><style>p{color:red}</style><span class="x" style="background:url(https://evil.example/t.png);color:red" onclick="alert(6)">safe</span><math><mi xlink:href="javascript:alert(7)">m</mi></math></p><noscript><p title="</noscript><img src=x onerror=alert(8)>"></p></noscript><form action="https://evil.example"><input value="typed"><button>Go</button></form>&lt;script&gt;alert(9)&lt;/script&gt;`;
    const pasted = paste(hostile);
    ownMarkupOnly(pasted);
    for (const gone of [
      "<script",
      "onerror",
      "onclick",
      "javascript",
      "evil.example",
      "<img",
      "<svg",
      "<iframe",
      "class=",
      "alert(1)",
      "alert(8)",
      "typed",
    ]) {
      expect(pasted).not.toContain(gone);
    }
    expect(pasted).toContain("Hi");
    expect(pasted).toContain("click");
    expect(pasted).toContain("safe");
    // Text that looks like markup stays text.
    expect(pasted).toContain("&lt;script&gt;alert(9)&lt;/script&gt;");
  });

  it("makes cells from a spreadsheet into a table, and keeps them text when asked for text alone", () => {
    const sheet = "Name\tScore\nAda\t3\n";
    const table = paste("<table><tr><td>Name</td><td>Score</td></tr></table>", sheet);
    const template = document.createElement("template");
    template.innerHTML = table ?? "";
    const el = template.content.firstElementChild;
    expect(el !== null && slideTables.is(el)).toBe(true);
    expect(slideTables.read(el as HTMLTableElement).cells).toEqual([
      ["Name", "Score"],
      ["Ada", "3"],
    ]);
    expect(slideTables.read(el as HTMLTableElement).header).toBe(true);
    // One column, as a spreadsheet copies it: lines of text and a table of one column.
    const column = box(paste("<table><tr><td>Q1</td></tr><tr><td>Q2</td></tr></table>", "Q1\nQ2"));
    expect(column.tag).toBe("table");
    expect(box(paste("<p>Q1</p><p>Q2</p>", "Q1\nQ2")).tag).toBe("div");
    expect(box(paste("", "<b>x</b>\ty")).inner).toContain("<th>&lt;b&gt;x&lt;/b&gt;</th>");
    expect(
      box(slidePastedBox({ html: "", text: sheet }, { plain: true, themed: false })).inner,
    ).toBe("Name\u2003Score<br>Ada\u20033");
    // Rows of different lengths are not a sheet's cells.
    expect(box(paste("", "\tindented\nnot")).tag).toBe("p");
    // Indented lines, as code or an outline copies them, are not cells either.
    expect(box(paste("", "\tfirst()\n\tsecond()")).tag).not.toBe("table");
    expect(box(paste("", "Plan\tA\n\tStep one")).tag).not.toBe("table");
    expect(box(paste("<table><tr><td></td><td>x</td></tr></table>", "\tx\n\ty")).tag).toBe("table");
  });

  it("makes a web address alone into a link, and lines into lines", () => {
    expect(box(paste("", "https://tinkjam.com/docs/")).inner).toBe(
      '<a href="https://tinkjam.com/docs/" target="_blank" rel="noopener noreferrer">tinkjam.com/docs</a>',
    );
    const lines = box(paste("", "One\nTwo\n\nThree"));
    expect(lines.tag).toBe("div");
    expect(lines.inner).toBe(
      '<p style="margin:0 0 16px">One<br>Two</p><p style="margin:0 0 16px">Three</p>',
    );
    expect(paste("", "  \n ")).toBeNull();
  });

  it("takes the text alone when asked, even from rich text", () => {
    const plain = slidePastedBox(
      { html: "<p><b>Bold</b></p>", text: "Bold" },
      { plain: true, themed: false },
    );
    expect(box(plain).inner).toBe("Bold");
  });
});

const SELECTED: SlideSelection = {
  count: 1,
  kind: "note",
  editing: false,
  typed: false,
  inGroup: false,
  indexes: [0],
  box: null,
  text: {
    size: 34,
    weight: 640,
    italic: true,
    underline: false,
    strike: false,
    color: "#1f1d1a",
    font: { family: "Outfit", theme: "heading" },
    link: null,
    align: "center",
    valign: "top",
    paragraph: null,
    lineHeight: 1.3,
    letterSpacing: 0,
    list: "none",
    sizing: "fixed",
  },
  fill: "#ffe58a",
  border: { color: "", width: 0 },
  shadow: true,
  radius: 8,
  rotation: 0,
  opacity: 100,
  flip: { x: false, y: false },
  image: null,
  line: null,
  table: null,
  chart: null,
  media: null,
  locked: false,
  hidden: false,
  background: "",
  gradient: null,
  backdrop: { color: "", gradient: null, image: null },
};

describe("slideStyleCopied", () => {
  it("takes a note's text styles and its fill, border, shadow and corners", () => {
    expect(slideStyleCopied(SELECTED)).toEqual({
      size: 34,
      weight: 600,
      italic: true,
      underline: false,
      strike: false,
      color: "#1f1d1a",
      font: "var(--tj-heading)",
      align: "center",
      lineHeight: 1.3,
      letterSpacing: 0,
      fill: "#ffe58a",
      borderWidth: 0,
      shadow: true,
      radius: 8,
      opacity: 100,
    });
  });

  it("takes only a shape's look from a shape, and nothing from several things or none", () => {
    const gradient = "linear-gradient(90deg,var(--tj-accent) 0%,#ffffff 100%)";
    expect(slideStyleCopied({ ...SELECTED, kind: "shape", text: null, gradient })?.gradient).toBe(
      gradient,
    );
    expect(slideStyleCopied({ ...SELECTED, kind: "shape", text: null, shadow: false })).toEqual({
      fill: "#ffe58a",
      borderWidth: 0,
      shadow: false,
      radius: 8,
      opacity: 100,
    });
    expect(slideStyleCopied({ ...SELECTED, count: 2 })).toBeNull();
    expect(slideStyleCopied(null)).toBeNull();
  });
});
