import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_EDIT_SOURCE,
  slideEditDocument,
  slideEditSection,
  slideFits,
  slideFrame,
  slideFrameMessage,
  slideImageAddress,
  slideImageHtml,
  slideLayersOf,
  slideMerged,
  slideNameFollowed,
  slideNameOf,
  slideNameSet,
  slidePageWithSection,
  slidePreviewDocument,
  slideSkipSet,
  slideStillDocument,
} from "./slideEdit.logic";
import { newBoardSlide } from "../boardSlide.logic";
import { slideSkipped } from "./slidePresent.logic";

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>Ask</title>
<style>.sticky{position:absolute;width:380px}</style>
<script>window.headRan = true</script>
</head>
<body>
<svg width="0" height="0"><symbol id="c"><path d="M0 0"/></symbol></svg>
<section id="ask" class="board">
  <h2 class="title" style="left:128px;top:160px">The ask</h2>
  <div class="sticky" style="left:200px;top:420px;transform:rotate(-2deg)"><p class="note">Fund it</p></div>
  <button class="port" type="button" onclick="plug()" aria-label="Plug in">Plug</button>
  <a href="javascript:alert(1)">Bad link</a>
  <p class="name" contenteditable="true">Y Combinator</p>
  <script>window.inside = 1</script>
</section>
<script>(() => { document.getElementById("ask").dataset.ready = "1" })()</script>
</body>
</html>`;

const parsed = (html: string) => new DOMParser().parseFromString(html, "text/html");
const normal = (html: string) => `<!doctype html>\n${parsed(html).documentElement.outerHTML}`;

describe("slidePageWithSection", () => {
  it("gives back the same page when the section comes back unchanged", () => {
    const plain = newBoardSlide();
    expect(slidePageWithSection(plain, slideEditSection(plain))).toBe(normal(plain));
    const page = slidePageWithSection(PAGE, slideEditSection(PAGE));
    expect(page).not.toBeNull();
    const doc = parsed(page ?? "");
    const original = parsed(PAGE);
    expect(doc.head.outerHTML).toBe(original.head.outerHTML);
    expect(Array.from(doc.scripts, (script) => script.textContent)).toEqual(
      Array.from(original.scripts, (script) => script.textContent),
    );
    expect(doc.querySelector("button")?.getAttribute("onclick")).toBe("plug()");
    expect(doc.querySelector("a")?.getAttribute("href")).toBe("javascript:alert(1)");
    expect(doc.querySelector(".name")?.getAttribute("contenteditable")).toBe("true");
    expect(page).not.toContain("data-tj-");
    // A second round trip changes nothing more.
    expect(slidePageWithSection(page ?? "", slideEditSection(page ?? ""))).toBe(page);
  });

  it("keeps an edit and nothing the frame could add to run script", () => {
    const sent = slideEditSection(PAGE)
      .replace("The ask", "The new ask")
      .replace('class="title"', 'class="title" onmouseover="steal()" data-tj-keep="0"')
      .replace(
        "</section>",
        '<script>steal()</script><a href=" javascript:steal()">x</a><iframe srcdoc="<script>steal()</script>"></iframe><img src="https://example.com/a.png" onerror="steal()"></section>',
      );
    const page = slidePageWithSection(PAGE, sent) ?? "";
    expect(page).toContain("The new ask");
    expect(page).not.toContain("steal");
    expect(page).not.toContain("data-tj-");
    expect(page).toContain('<img src="https://example.com/a.png">');
    // The page's own handler comes back only where its marker was, not on the title too.
    expect(parsed(page).querySelector(".title")?.getAttribute("onclick")).toBe("plug()");
    expect(parsed(page).querySelectorAll("[onclick]")).toHaveLength(2);
  });

  it("puts each of the page's own scripts back once, where it was", () => {
    const section = slideEditSection(PAGE);
    const holder = /<template data-tj-script="0"><\/template>/.exec(section)?.[0] ?? "";
    expect(holder).not.toBe("");
    const doubled = section.replace(
      holder,
      `${holder}${holder}<template data-tj-script="7"></template>`,
    );
    const doc = parsed(slidePageWithSection(PAGE, doubled) ?? "");
    expect(Array.from(doc.querySelectorAll("section script"), (s) => s.textContent)).toEqual([
      "window.inside = 1",
    ]);
    expect(doc.querySelectorAll("template")).toHaveLength(0);
  });

  it("takes nothing but one section", () => {
    expect(slidePageWithSection(PAGE, "<div>Not a slide</div>")).toBeNull();
    expect(slidePageWithSection(PAGE, "<section></section><section></section>")).toBeNull();
    expect(slidePageWithSection("<p>No section</p>", "<section></section>")).toBeNull();
  });
});

describe("slideEditDocument", () => {
  it("runs only our own script, under a policy that names its nonce", () => {
    const doc = parsed(slideEditDocument(PAGE, "abc123"));
    const policy = doc.head.firstElementChild;
    expect(policy?.getAttribute("http-equiv")).toBe("Content-Security-Policy");
    expect(policy?.getAttribute("content")).toContain("script-src 'nonce-abc123'");
    expect(doc.scripts).toHaveLength(1);
    expect(doc.scripts[0]?.getAttribute("nonce")).toBe("abc123");
    expect(doc.scripts[0]?.textContent).toContain(SLIDE_EDIT_SOURCE);
    expect(doc.querySelector("[onclick]")).toBeNull();
    expect(doc.querySelector("a")?.hasAttribute("href")).toBe(false);
    expect(doc.querySelector("section > button")?.getAttribute("data-tj-keep")).toBe("0");
  });

  it("shows a still picture with no script at all", () => {
    const doc = parsed(slideStillDocument(PAGE));
    expect(doc.scripts).toHaveLength(0);
    expect(doc.querySelector("[onclick]")).toBeNull();
    expect(doc.head.firstElementChild?.getAttribute("content")).toContain("script-src 'none'");
  });
});

describe("slideFrame", () => {
  it("tells a change to the slide from a change to the rest of the page", () => {
    const moved = PAGE.replace("left:200px", "left:240px");
    expect(slideFrame(moved)).toBe(slideFrame(PAGE));
    expect(slideFrame(PAGE.replace("width:380px", "width:400px"))).not.toBe(slideFrame(PAGE));
  });
});

describe("slideFits", () => {
  it("refuses a page longer than a slide holds", () => {
    expect(slideFits(newBoardSlide())).toBe(true);
    const full = newBoardSlide().replace("Subtitle", "x".repeat(ROOM_ARTIFACT_MAX_LENGTH));
    expect(slideFits(full)).toBe(false);
  });
});

describe("slideImageAddress", () => {
  it("takes only https addresses", () => {
    expect(slideImageAddress(" https://example.com/a.png ")).toBe("https://example.com/a.png");
    expect(slideImageAddress("http://example.com/a.png")).toBeNull();
    expect(slideImageAddress("http://localhost:8799/a.png")).toBe("http://localhost:8799/a.png");
    expect(slideImageAddress("data:image/png;base64,AAAA")).toBeNull();
    expect(slideImageAddress("javascript:alert(1)")).toBeNull();
    expect(slideImageAddress(`https://example.com/${"a".repeat(3_000)}`)).toBeNull();
  });

  it("writes an image that keeps its shape and cannot break out of its attribute", () => {
    const html = slideImageHtml('https://example.com/a.png?q="><script>', {
      width: 2000,
      height: 1000,
    });
    expect(html).toContain("width:960px;height:480px");
    const img = parsed(html ?? "").querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://example.com/a.png?q=%22%3E%3Cscript%3E");
    expect(parsed(html ?? "").querySelector("script")).toBeNull();
  });
});

describe("slideFrameMessage", () => {
  const selection = (fields: Record<string, unknown>) =>
    slideFrameMessage({
      source: SLIDE_EDIT_SOURCE,
      type: "selection",
      count: 1,
      kind: "text",
      box: { x: 10, y: 20, width: 300, height: 40 },
      text: { size: 32, weight: 600, italic: false, color: "#17141C", align: "center" },
      fill: null,
      radius: null,
      background: "#ffffff",
      ...fields,
    });

  it("reads a selection, checking and capping each field", () => {
    expect(selection({})).toEqual({
      type: "selection",
      selection: {
        count: 1,
        kind: "text",
        editing: false,
        inGroup: false,
        indexes: [],
        box: { x: 10, y: 20, width: 300, height: 40 },
        text: {
          size: 32,
          weight: 600,
          italic: false,
          underline: false,
          color: "#17141c",
          align: "center",
          lineHeight: 1.2,
          letterSpacing: 0,
          list: null,
          sizing: "fixed",
        },
        fill: null,
        border: null,
        shadow: null,
        radius: null,
        rotation: null,
        opacity: null,
        flip: { x: false, y: false },
        image: null,
        line: null,
        locked: false,
        hidden: false,
        background: "#ffffff",
      },
    });
    const odd = selection({
      kind: "script",
      box: { x: 1e9, y: "20", width: 1, height: 1 },
      text: { size: 1e6, weight: 500, color: "red", align: "justify" },
      fill: "url(javascript:x)",
      background: 12,
      indexes: [2, -1, 1.5, "3", 4],
      image: { fit: "stretch", src: "javascript:alert(1)" },
    });
    expect(odd?.type === "selection" && odd.selection).toMatchObject({
      kind: null,
      box: null,
      text: { size: 2_000, color: "", align: "left" },
      fill: "",
      background: "",
      indexes: [2, 4],
      image: { fit: "cover", src: "" },
    });
  });

  it("drops what another page posted, and sections too long to be a slide", () => {
    expect(slideFrameMessage({ source: "tinkjam-mark", type: "ready" })).toBeNull();
    expect(slideFrameMessage({ source: SLIDE_EDIT_SOURCE, type: "eval", code: "x" })).toBeNull();
    expect(slideFrameMessage(null)).toBeNull();
    expect(slideFrameMessage({ source: SLIDE_EDIT_SOURCE, type: "section", html: 4 })).toBeNull();
    const file = new File(["x"], "a.png", { type: "image/png" });
    expect(slideFrameMessage({ source: SLIDE_EDIT_SOURCE, type: "picture", file })).toEqual({
      type: "picture",
      file,
    });
    expect(
      slideFrameMessage({ source: SLIDE_EDIT_SOURCE, type: "picture", file: "a.png" }),
    ).toEqual({ type: "picture", file: null });
    expect(
      slideFrameMessage({
        source: SLIDE_EDIT_SOURCE,
        type: "section",
        html: "x".repeat(ROOM_ARTIFACT_MAX_LENGTH * 4 + 1),
      }),
    ).toBeNull();
    expect(
      slideFrameMessage({
        source: SLIDE_EDIT_SOURCE,
        type: "section",
        html: "<section></section>",
      }),
    ).toEqual({ type: "section", html: "<section></section>", tag: null });
  });
});

describe("slideMerged", () => {
  const slide = (children: string, section = "") =>
    normal(
      `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>Plan</title></head><body><section${section}>\n${children}\n</section></body></html>`,
    );
  const A = '<h1 style="left:10px">Title</h1>';
  const B = '<p style="left:10px">Body</p>';
  const C = '<div style="left:10px;background:#ffe58a">Note</div>';
  const base = slide([A, B, C].join("\n"));
  const elements = (page: string | null) =>
    Array.from(parsed(page ?? "").querySelectorAll("section > *"), (el) => el.outerHTML);

  it("keeps both people's changes when they touched different elements", () => {
    const mine = slide([A.replace("Title", "New title"), B, C].join("\n"));
    const theirs = slide(
      [A, B, C.replace("Note", "Their note"), '<p style="left:90px">Added</p>'].join("\n"),
    );
    expect(elements(slideMerged(base, mine, theirs))).toEqual([
      A.replace("Title", "New title"),
      B,
      C.replace("Note", "Their note"),
      '<p style="left:90px">Added</p>',
    ]);
    const removed = slide([A, C].join("\n"));
    expect(elements(slideMerged(base, mine, removed))).toEqual([
      A.replace("Title", "New title"),
      C,
    ]);
  });

  it("takes the slide's own settings and name from whoever changed them", () => {
    const mine = slide([A, B.replace("Body", "Mine"), C].join("\n"));
    const theirs = slide([A, B, C].join("\n"), ' data-tj-skip=""').replace(
      "<title>Plan</title>",
      "<title>Renamed</title>",
    );
    const merged = parsed(slideMerged(base, mine, theirs) ?? "");
    expect(merged.querySelector("section")?.hasAttribute("data-tj-skip")).toBe(true);
    expect(merged.title).toBe("Renamed");
    expect(merged.querySelector("section > p")?.textContent).toBe("Mine");
  });

  it("gives up when both changed the same element, or the same setting, differently", () => {
    const mine = slide([A.replace("Title", "Mine"), B, C].join("\n"));
    const theirs = slide([A.replace("Title", "Theirs"), B, C].join("\n"));
    expect(slideMerged(base, mine, theirs)).toBeNull();
    // Their move of another element still merges; their move of this one does not.
    expect(elements(slideMerged(base, mine, slide([B, A, C].join("\n"))))).toEqual([
      B,
      A.replace("Title", "Mine"),
      C,
    ]);
    expect(slideMerged(base, mine, slide([B, C, A].join("\n")))).toBeNull();
    expect(
      slideMerged(
        base,
        slide([A, B, C].join("\n"), ' data-tj-skip=""'),
        slide([A, B, C].join("\n"), ' data-tj-skip="1"'),
      ),
    ).toBeNull();
    expect(slideMerged(base, mine, slide("Loose words"))).toBeNull();
  });

  it("takes the one side that changed, and a change made twice once", () => {
    const mine = slide([A.replace("Title", "Same"), B, C].join("\n"));
    expect(slideMerged(base, base, mine)).toBe(mine);
    expect(slideMerged(base, mine, base)).toBe(mine);
    const both = slide([A.replace("Title", "Same"), B, C.replace("Note", "Theirs")].join("\n"));
    expect(elements(slideMerged(base, mine, both))).toEqual(elements(both));
  });
});

describe("slideLayersOf and the slide's own settings", () => {
  it("names each element from its name, its words or its kind, top-most last", () => {
    const page = newBoardSlide().replace(
      "</section>",
      '<img data-tj-name="Logo" src="https://example.com/a.png" style="position:absolute" data-tj-lock=""><svg data-tj-line=""><line/><path data-tj-tip="1"/></svg><div data-tj-group="" data-tj-hide="" style="visibility:hidden"><p>x</p></div><div style="background:#fff"></div><script>1</script></section>',
    );
    expect(
      slideLayersOf(page).map(({ index, label, kind, locked, hidden }) => [
        index,
        label,
        kind,
        locked,
        hidden,
      ]),
    ).toEqual([
      [0, "Title", "text", false, false],
      [1, "Subtitle", "text", false, false],
      [2, "Logo", "image", true, false],
      [3, "Arrow", "line", false, false],
      [4, "Group", "group", false, true],
      [5, "Shape", "shape", false, false],
    ]);
  });

  it("names the slide, marks it skipped, and keeps both through an edit in the frame", () => {
    const page = slideNameSet(slideSkipSet(newBoardSlide(), true) ?? "", "  The  ask ") ?? "";
    expect(slideNameOf(page)).toBe("The ask");
    expect(slideSkipped(page)).toBe(true);
    const edited =
      slidePageWithSection(page, slideEditSection(page).replace("Subtitle", "Why now")) ?? "";
    expect(slideSkipped(edited)).toBe(true);
    expect(slideSkipped(slideSkipSet(edited, false) ?? "")).toBe(false);
    // A name of its own stays; one that was the heading follows the retyped heading.
    expect(slideNameOf(slideNameFollowed(page, edited.replace(">Title<", ">Launch<")))).toBe(
      "The ask",
    );
    const plain = newBoardSlide("Title");
    const retyped = slidePageWithSection(
      plain,
      slideEditSection(plain).replace(">Title<", ">Launch day<"),
    )!;
    expect(slideNameOf(slideNameFollowed(plain, retyped))).toBe("Launch day");
    // Only the frame's own markers are dropped: a page's names, locks and motion stay.
    const marked = newBoardSlide().replace(
      "<h1 ",
      '<h1 data-tj-name="Headline" data-tj-lock="" data-tj-build="fade" data-tj-step="1" ',
    );
    const kept = slidePageWithSection(marked, slideEditSection(marked)) ?? "";
    expect(kept).toContain('data-tj-name="Headline"');
    expect(kept).toContain('data-tj-lock=""');
    expect(kept).toContain('data-tj-step="1"');
  });

  it("previews motion with only its own script allowed to run", () => {
    const doc = parsed(slidePreviewDocument(PAGE, "n0nce"));
    expect(
      doc.head.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content"),
    ).toContain("script-src 'nonce-n0nce'");
    expect(Array.from(doc.scripts, (script) => script.getAttribute("nonce"))).toEqual(["n0nce"]);
    expect(doc.querySelector("[onclick]")).toBeNull();
  });
});
