import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";
import { ROOM_SLIDE_LAYOUT_CSS, ROOM_SLIDE_THEME_HEAD } from "@t3tools/shared/roomSlideFormat";
import { roomReplySlide } from "@t3tools/shared/roomSlides";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  SLIDE_EDIT_SOURCE,
  type SlideElementKind,
  slideEditDocument,
  slideEditSection,
  slideFits,
  slideFrame,
  slideFrameMessage,
  slideImageAddress,
  slideImageHtml,
  slideLayersOf,
  slideMerged,
  slideMergedKeeping,
  slideNameFollowed,
  slideNameOf,
  slideNameSet,
  slidePageWithSection,
  slidePreviewDocument,
  slideSkipSet,
  slideStillDocument,
} from "./slideEdit.logic";
import { boardSlidePage, boardSlideTitle, newBoardSlide } from "../boardSlide.logic";
import { slideDefaultPage, slideLayoutPage } from "./slideLayouts";
import { slideTypedLines } from "./slideLines";
import { slideSkipped } from "./slidePresent.logic";
import { slideFontsUsed, slideLinkAddress, slideTextKit } from "./slideText.logic";
import { slideWithoutProviderStills } from "./slideVideoStill";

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

  it("loads the fonts picked on the slide, and no others", () => {
    const plain = newBoardSlide();
    const lora = slidePageWithSection(
      plain,
      slideEditSection(plain).replace("Outfit,Arial,sans-serif", "Lora,Georgia,serif"),
    );
    const links = (page: string | null) =>
      Array.from(parsed(page ?? "").head.querySelectorAll("link[data-tj-font]"), (link) =>
        link.getAttribute("href"),
      );
    expect(links(lora)).toEqual([
      "https://fonts.googleapis.com/css2?family=Lora:wght@400..700&display=swap",
    ]);
    // A font change alone does not reload the editing frame: it loads fonts by itself.
    expect(slideFrame(lora ?? "")).toBe(slideFrame(plain));
    const dropped = slidePageWithSection(lora ?? "", slideEditSection(plain));
    expect(links(dropped)).toEqual([]);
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

  it("shows the lines of a text box saved before they were kept as line breaks", () => {
    const old = newBoardSlide().replace(
      "</section>",
      '<p style="position:absolute;left:0px;top:0px;width:720px;margin:0">Alpha\nBeta\nGamma\nDelta</p></section>',
    );
    const box = (html: string) => parsed(html).querySelector("section > p:last-child")?.innerHTML;
    expect(box(`<section>${slideEditSection(old)}</section>`)).toBe(
      "Alpha<br>Beta<br>Gamma<br>Delta",
    );
    expect(box(slideStillDocument(old))).toBe("Alpha<br>Beta<br>Gamma<br>Delta");
  });

  it("shows a plain poster for a video saved with YouTube's own still, asking YouTube nothing", () => {
    const old = newBoardSlide().replace(
      "</section>",
      '<div data-tj-name="Video" data-tj-video="youtube:dQw4w9WgXcQ" style="position:absolute;left:0px;top:0px;width:960px;height:540px"><div style="position:absolute;left:0;top:0;width:100%;height:100%;background:#17141c"></div><img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" alt="" style="position:absolute"><svg viewBox="0 0 960 540"></svg></div></section>',
    );
    for (const shown of [
      slideStillDocument(old),
      slideEditDocument(old, "n"),
      slideEditSection(old),
      boardSlidePage(old),
    ]) {
      expect(shown).not.toContain("ytimg");
      expect(shown).toContain("YouTube video");
    }
    // What is stored stays as it is; a slide with the board's own still, or none, is not touched.
    expect(old).toContain("i.ytimg.com");
    const kept = old.replace(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      "https://images.example/s.jpg",
    );
    expect(boardSlidePage(kept)).toContain("https://images.example/s.jpg");
    expect(slideWithoutProviderStills(kept)).toBe(kept);
  });

  it("shows a layout's placeholders faded in the editor and thumbnails only, typed words everywhere", () => {
    const plain = slideDefaultPage(1, undefined);
    const prompts = (doc: Document) => [
      ...doc.querySelectorAll<HTMLElement>("section [data-tj-prompt]"),
    ];
    const doc = parsed(plain);
    expect(prompts(doc).map((el) => el.textContent)).toEqual([
      "Label",
      "Title",
      "First point",
      "Second point",
      "Third point",
    ]);
    prompts(doc)[0]!.textContent = "Why now";
    doc.querySelector("section h1")!.textContent = "Our plan";
    const typed = `<!doctype html>
${doc.documentElement.outerHTML}`;
    const still = parsed(slideStillDocument(typed));
    expect(
      prompts(still).map((el) => [el.textContent, el.style.opacity, el.style.visibility]),
    ).toEqual([
      ["Why now", "", ""],
      ["Our plan", "", ""],
      ["First point", "0.45", ""],
      ["Second point", "0.45", ""],
      ["Third point", "0.45", ""],
    ]);
    expect(
      prompts(parsed(slidePreviewDocument(typed, "n"))).map((el) => el.style.visibility),
    ).toEqual(["", "", "hidden", "hidden", "hidden"]);
    expect(prompts(parsed(slideEditDocument(typed, "n"))).map((el) => el.style.visibility)).toEqual(
      ["", "", "", "", ""],
    );
    // Saved before placeholders were marked: a layout's words in their own parts are known again.
    const unmarked = plain.replace(/ data-tj-prompt="[^"]*"/g, "");
    const words = ["Label", "Title", "First point", "Second point", "Third point"];
    for (const shown of [slideStillDocument(unmarked), slideEditDocument(unmarked, "n")]) {
      expect(prompts(parsed(shown)).map((el) => el.textContent)).toEqual(words);
    }
    expect(prompts(parsed(slideStillDocument(slideLayoutPage("title-body"))))).toEqual([]);
  });
});

describe("slideTypedLines", () => {
  const lines = (html: string) => {
    const root = document.createElement("section");
    root.innerHTML = html;
    slideTypedLines(root);
    return root.innerHTML;
  };

  it("makes each typed line a line break, blank lines and lines after bold words too", () => {
    expect(lines("<p>Alpha\nBeta\n\nGamma</p>")).toBe("<p>Alpha<br>Beta<br><br>Gamma</p>");
    expect(lines("<p><b>Alpha</b>\nBeta</p>")).toBe("<p><b>Alpha</b><br>Beta</p>");
  });

  it("leaves the page's own layout of its markup alone", () => {
    for (const html of [
      "<p>\n  Hello\n  world\n</p>",
      "<div>\n<p>A</p>\n<p>B</p>\n</div>",
      "<p>One<br>\nTwo</p>",
      "<p>One\n<br>Two</p>",
      "<style>a{color:red}\nb{color:blue}</style>",
      "<pre>a\nb</pre>",
      "<svg><text>a\nb</text></svg>",
    ]) {
      const root = document.createElement("section");
      root.innerHTML = html;
      expect(slideTypedLines(root)).toBe(0);
    }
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
    const full = newBoardSlide().replace("Subtitle", "x".repeat(ROOM_SLIDE_MAX_LENGTH));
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
        typed: false,
        inGroup: false,
        indexes: [],
        box: { x: 10, y: 20, width: 300, height: 40 },
        text: {
          size: 32,
          weight: 600,
          italic: false,
          underline: false,
          strike: false,
          color: "#17141c",
          font: { family: "", theme: null },
          link: null,
          align: "center",
          valign: "top",
          paragraph: null,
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
        gradient: null,
        backdrop: { color: "", gradient: null, image: null },
        table: null,
        chart: null,
        media: null,
      },
    });
    const odd = selection({
      kind: "script",
      box: { x: 1e9, y: "20", width: 1, height: 1 },
      text: {
        size: 1e6,
        weight: 500,
        color: "red",
        align: "sideways",
        font: { family: '"Lora"><b', theme: "title" },
        link: "javascript:alert(1)",
      },
      fill: "url(javascript:x)",
      background: 12,
      indexes: [2, -1, 1.5, "3", 4],
      image: { fit: "stretch", src: "javascript:alert(1)" },
      media: { alt: 5, crop: { zoom: 99, can: "yes" }, shape: "star", video: { address: 7 } },
      gradient: "linear-gradient(90deg,#000 0%,#fff 100%),url(https://evil.example/x.png)",
      backdrop: {
        color: "red",
        gradient: { kind: "linear", angle: 0, stops: "x" },
        image: { src: "javascript:alert(1)", fit: "contain", dim: 50 },
      },
      line: { width: 2, route: "zigzag", headA: "skull", dash: 4, label: 9 },
    });
    expect(odd?.type === "selection" && odd.selection).toMatchObject({
      kind: null,
      box: null,
      text: {
        size: 2_000,
        color: "",
        align: "left",
        font: { family: "Lorab", theme: null },
        link: null,
      },
      fill: "",
      background: "",
      indexes: [2, 4],
      image: { fit: "cover", src: "" },
      media: {
        alt: "",
        crop: { can: false, cropped: false, cropping: false, zoom: 5 },
        shape: null,
        video: null,
      },
      gradient: null,
      backdrop: { color: "", gradient: null, image: null },
      line: {
        width: 2,
        arrow: false,
        route: "straight",
        headA: "none",
        headB: "none",
        dash: "solid",
        label: "",
      },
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
        html: "x".repeat(ROOM_SLIDE_MAX_LENGTH * 4 + 1),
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

  it("keeps the fonts both people picked", () => {
    const head = (font: string) => `<link rel="stylesheet" data-tj-font="${font}" href="x">`;
    const mine = slide(
      [A.replace("left:10px", "left:10px;font-family:Lora"), B, C].join("\n"),
    ).replace("<title>", `${head("Lora")}<title>`);
    const theirs = slide(
      [A, B, C.replace("left:10px", "left:10px;font-family:Caveat")].join("\n"),
    ).replace("<title>", `${head("Caveat")}<title>`);
    const merged = parsed(slideMerged(base, mine, theirs) ?? "");
    expect(
      Array.from(merged.head.querySelectorAll("link[data-tj-font]"), (link) =>
        link.getAttribute("data-tj-font"),
      ),
    ).toEqual(["Lora", "Caveat"]);
  });

  it("takes the one side that changed, and a change made twice once", () => {
    const mine = slide([A.replace("Title", "Same"), B, C].join("\n"));
    expect(slideMerged(base, base, mine)).toBe(mine);
    expect(slideMerged(base, mine, base)).toBe(mine);
    const both = slide([A.replace("Title", "Same"), B, C.replace("Note", "Theirs")].join("\n"));
    expect(elements(slideMerged(base, mine, both))).toEqual(elements(both));
  });
});

describe("slideMergedKeeping", () => {
  const slide = (children: string, section = "") =>
    normal(
      `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>Plan</title></head><body><section${section}>\n${children}\n</section></body></html>`,
    );
  const A = '<h1 style="left:10px;top:10px">Title</h1>';
  const B = '<p style="left:10px;top:200px">Body</p>';
  const C = '<div style="left:10px;top:400px;background:#ffe58a">Note</div>';
  const base = slide([A, B, C].join("\n"));
  const merged = (mine: string, theirs: string, keep: "mine" | "theirs" = "mine") => {
    const result = slideMergedKeeping(base, mine, theirs, keep);
    return {
      elements: Array.from(
        parsed(result?.body ?? "").querySelectorAll("section > *"),
        (el) => el.outerHTML,
      ),
      clashes: result?.clashes ?? null,
    };
  };

  it("keeps both people's changes to different properties of one element", () => {
    const mine = slide([A, B, C.replace("#ffe58a", "#aaccff")].join("\n"));
    const theirs = slide([A, B, C.replace("left:10px", "left:500px")].join("\n"));
    expect(merged(mine, theirs)).toEqual({
      elements: [A, B, '<div style="left:500px;top:400px;background:#aaccff">Note</div>'],
      clashes: 0,
    });
    // An attribute and a style both change, and neither is lost.
    const named = slide([A, B, C.replace("<div ", '<div data-tj-name="Ask" ')].join("\n"));
    expect(merged(named, theirs).elements[2]).toBe(
      '<div data-tj-name="Ask" style="left:500px;top:400px;background:#ffe58a">Note</div>',
    );
  });

  it("keeps whoever's change `keep` names where both changed the same property, and counts it", () => {
    const mine = slide([A, B, C.replace("#ffe58a", "#aaccff")].join("\n"));
    const theirs = slide(
      [A.replace("Title", "Theirs"), B, C.replace("#ffe58a", "#ff0000")].join("\n"),
    );
    expect(merged(mine, theirs, "mine")).toEqual({
      elements: [A.replace("Title", "Theirs"), B, C.replace("#ffe58a", "#aaccff")],
      clashes: 1,
    });
    expect(merged(mine, theirs, "theirs")).toEqual({
      elements: [A.replace("Title", "Theirs"), B, C.replace("#ffe58a", "#ff0000")],
      clashes: 1,
    });
  });

  it("keeps one person's words when both retyped the same text, and the other's move of it", () => {
    const mine = slide([A.replace("Title", "Mine"), B, C].join("\n"));
    const theirs = slide(
      [A.replace("Title", "Theirs").replace("top:10px", "top:50px"), B, C].join("\n"),
    );
    expect(merged(mine, theirs, "mine")).toEqual({
      elements: ['<h1 style="left:10px;top:50px">Mine</h1>', B, C],
      clashes: 1,
    });
    expect(merged(mine, theirs, "theirs").elements[0]).toBe(
      '<h1 style="left:10px;top:50px">Theirs</h1>',
    );
  });

  it("decides an element one deleted and the other changed by `keep`, and deletes an untouched one", () => {
    const mineDeleted = slide([A, C].join("\n"));
    const theirsChanged = slide(
      [A, B.replace("Body", "Theirs"), C.replace("Note", "Theirs")].join("\n"),
    );
    expect(merged(mineDeleted, theirsChanged, "mine")).toEqual({
      elements: [A, C.replace("Note", "Theirs")],
      clashes: 1,
    });
    expect(merged(mineDeleted, theirsChanged, "theirs")).toEqual({
      elements: [A, B.replace("Body", "Theirs"), C.replace("Note", "Theirs")],
      clashes: 1,
    });
    const mineChanged = slide([A, B.replace("Body", "Mine"), C].join("\n"));
    const theirsDeleted = slide([A, C.replace("Note", "Theirs")].join("\n"));
    expect(merged(mineChanged, theirsDeleted, "mine").elements).toEqual([
      A,
      B.replace("Body", "Mine"),
      C.replace("Note", "Theirs"),
    ]);
    expect(merged(mineChanged, theirsDeleted, "theirs").elements).toEqual([
      A,
      C.replace("Note", "Theirs"),
    ]);
    // Deleted by one and left alone by the other: gone, with nothing to tell.
    expect(merged(slide([A, B].join("\n")), slide([A, C].join("\n")))).toEqual({
      elements: [A],
      clashes: 0,
    });
  });

  it("follows an element one person restacked while the other changed it", () => {
    const mineRestacked = slide([B, C, A].join("\n"));
    const theirs = slide(
      [A.replace("Title", "Theirs"), B, C, '<p style="left:90px">Added</p>'].join("\n"),
    );
    expect(merged(mineRestacked, theirs)).toEqual({
      elements: [B, C, '<p style="left:90px">Added</p>', A.replace("Title", "Theirs")],
      clashes: 0,
    });
    // Both restacked differently: `keep`'s order, and the clash is told.
    const theirsRestacked = slide([C, A, B].join("\n"));
    expect(merged(mineRestacked, theirsRestacked, "mine")).toEqual({
      elements: [B, C, A],
      clashes: 1,
    });
    expect(merged(mineRestacked, theirsRestacked, "theirs")).toEqual({
      elements: [C, A, B],
      clashes: 1,
    });
    // The same restacking twice is no clash.
    expect(merged(mineRestacked, slide([B, C, A].join("\n").replace("Body", "Theirs")))).toEqual({
      elements: [B.replace("Body", "Theirs"), C, A],
      clashes: 0,
    });
  });

  it("keeps what each added, once when both added the same, and a slide setting by `keep`", () => {
    const D = '<p style="left:90px">Same</p>';
    const mine = slide([A, B, C, D].join("\n"), ' data-tj-skip=""');
    const theirs = slide(
      [A, B, C, D, '<p style="left:5px">Theirs</p>'].join("\n"),
      ' data-tj-skip="1"',
    );
    const result = slideMergedKeeping(base, mine, theirs, "theirs");
    expect(result?.clashes).toBe(1);
    const page = parsed(result?.body ?? "");
    expect(page.querySelector("section")?.getAttribute("data-tj-skip")).toBe("1");
    expect(Array.from(page.querySelectorAll("section > *"), (el) => el.outerHTML)).toEqual([
      A,
      B,
      C,
      D,
      '<p style="left:5px">Theirs</p>',
    ]);
    expect(slideMergedKeeping(base, mine, slide("Loose words"), "mine")).toBeNull();
  });
});

describe("slideLayersOf and the slide's own settings", () => {
  it("names each element from its name, its words or its kind, top-most last", () => {
    const page = newBoardSlide().replace(
      "</section>",
      '<img data-tj-name="Logo" src="https://example.com/a.png" style="position:absolute" data-tj-lock=""><svg data-tj-line=""><line/><path data-tj-tip="1"/></svg><div data-tj-group="" data-tj-hide="" style="visibility:hidden"><p>x</p></div><div style="background:#fff"></div><div style="border-radius:50%"></div><div data-tj-shape="star"><div data-tj-fill=""></div></div><p data-tj-name="Body">First item and more</p><p data-tj-name="Key point" data-tj-named="">Typed</p><div data-tj-shape="speech"><div data-tj-fill=""></div><div data-tj-text=""><div>Hello</div></div></div><div data-tj-shape="speech"><div data-tj-fill=""></div></div><div data-tj-shape="rectangle" style="background:#fff;padding:24px"><div>Costs</div></div><div data-tj-shape="ellipse" style="border-radius:50%"></div><script>1</script></section>',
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
      [5, "Rectangle", "shape", false, false],
      [6, "Ellipse", "shape", false, false],
      [7, "Star", "shape", false, false],
      // A name the layout gave gives way to the words; one the person typed stays.
      [8, "First item and more", "text", false, false],
      [9, "Key point", "text", false, false],
      // A shape holding words goes by its words, a shape still; empty, by its kind.
      [10, "Hello", "shape", false, false],
      [11, "Speech bubble", "shape", false, false],
      [12, "Costs", "shape", false, false],
      [13, "Ellipse", "shape", false, false],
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
    // A typed name wins over the heading and stays through a retyped heading.
    expect(boardSlideTitle(page)).toBe("The ask");
    const relabelled = slideNameFollowed(page, edited.replace(">Title<", ">Launch<"));
    expect(slideNameOf(relabelled)).toBe("The ask");
    expect(boardSlideTitle(relabelled)).toBe("The ask");
    // Cleared, the slide goes by its heading again, and follows it.
    const cleared = slideNameSet(relabelled, " ") ?? "";
    expect(slideNameOf(cleared)).toBe("");
    expect(boardSlideTitle(cleared)).toBe("Launch");
    const plain = newBoardSlide("Title");
    const retyped = slidePageWithSection(
      plain,
      slideEditSection(plain).replace(">Title<", ">Launch day<"),
    )!;
    const followed = slideNameFollowed(plain, retyped);
    expect(slideNameOf(followed)).toBe("");
    expect(parsed(followed).title).toBe("Launch day");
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

describe("slideLinkAddress", () => {
  it("takes web and email addresses, and nothing that could run", () => {
    expect(slideLinkAddress(" example.com/plan ")).toBe("https://example.com/plan");
    expect(slideLinkAddress("http://example.com")).toBe("http://example.com/");
    expect(slideLinkAddress("example.com:8080")).toBe("https://example.com:8080/");
    expect(slideLinkAddress("sam@example.com")).toBe("mailto:sam@example.com");
    expect(slideLinkAddress("mailto:sam@example.com")).toBe("mailto:sam@example.com");
    for (const bad of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,x",
      "ftp://example.com",
      "vbscript:x",
      "plan",
      "example.com/a b",
      'https://example.com/"><script>',
      `https://example.com/${"a".repeat(3_000)}`,
    ]) {
      expect(slideLinkAddress(bad)).toBeNull();
    }
  });
});

describe("slideTextKit", () => {
  const kit = slideTextKit();
  /** Text on the page, so styles are worked out; taken off at the end of the test. */
  const mount = (html: string) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    document.body.append(holder);
    const root = holder.firstElementChild;
    if (!(root instanceof HTMLElement)) throw new Error("nothing mounted");
    return { root, [Symbol.dispose]: () => holder.remove() };
  };
  const words = (root: HTMLElement, word: string) => {
    const at = (root.textContent ?? "").indexOf(word);
    return kit.rangeAt(root, at, at + word.length);
  };

  it("styles part of the text and styles it back to how it was", () => {
    using text = mount("<p>Hello big world</p>");
    const { root } = text;
    const range = kit.styleRun(root, words(root, "big"), { css: { "font-weight": "700" } });
    expect(root.innerHTML).toBe('Hello <span style="font-weight: 700;">big</span> world');
    expect(range.toString()).toBe("big");
    kit.styleRun(root, range, { css: { "font-weight": "400" } });
    expect(root.innerHTML).toBe("Hello big world");
  });

  it("joins runs that overlap into one", () => {
    using text = mount("<p>Hello big world</p>");
    const { root } = text;
    kit.styleRun(root, words(root, "Hello big"), { css: { "font-weight": "700" } });
    kit.styleRun(root, words(root, "big world"), { css: { "font-weight": "700" } });
    expect(root.innerHTML).toBe('<span style="font-weight: 700;">Hello big world</span>');
    kit.styleRun(root, words(root, "big"), { css: { "font-family": '"Lora", Georgia, serif' } });
    expect(slideFontsUsed(root)).toEqual(["Lora"]);
  });

  it("takes a line off one word of underlined text, and keeps the other line", () => {
    using text = mount('<p style="text-decoration-line: underline">one two three</p>');
    const { root } = text;
    kit.styleRun(root, words(root, "two"), { underline: false });
    expect(root.getAttribute("style")).toBe("");
    expect(root.innerHTML).toBe(
      '<span style="text-decoration-line: underline;">one </span>two<span style="text-decoration-line: underline;"> three</span>',
    );
    kit.styleRun(root, words(root, "two"), { underline: true, strike: true });
    expect(root.querySelector("span:nth-child(2)")?.getAttribute("style")).toBe(
      "text-decoration-line: underline line-through;",
    );
  });

  it("puts a link on words and takes it off", () => {
    using text = mount('<p>Hello <span style="font-style: italic;">big</span> world</p>');
    const { root } = text;
    kit.styleRun(root, words(root, "big world"), { link: "https://example.com/" });
    const link = root.querySelector("a");
    expect(link?.textContent).toBe("big world");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link?.getAttribute("target")).toBe("_blank");
    kit.styleRun(root, words(root, "big world"), { link: "" });
    expect(root.innerHTML).toBe('Hello <span style="font-style: italic;">big</span> world');
  });

  it("nests list items a step at a time, and brings them back out", () => {
    using text = mount("<ul><li>One</li><li>Two</li><li>Three</li></ul>");
    const { root } = text;
    const item = (name: string) =>
      Array.from(root.querySelectorAll("li")).find((li) => kit.ownText(li) === name)!;
    const outline = () =>
      Array.from(
        root.querySelectorAll("li"),
        (li) => "-".repeat(kit.depthOf(li, root)) + kit.ownText(li),
      );
    expect(kit.indent(item("One"), root)).toBe(false);
    expect(kit.indent(item("Two"), root)).toBe(true);
    expect(kit.indent(item("Three"), root)).toBe(true);
    expect(outline()).toEqual(["-One", "--Two", "--Three"]);
    expect(root.querySelectorAll("ul")).toHaveLength(1);
    expect(kit.indent(item("Three"), root)).toBe(true);
    expect(outline()).toEqual(["-One", "--Two", "---Three"]);
    expect(kit.indent(item("Three"), root)).toBe(false);
    expect(kit.outdent(item("Two"), root)).toBe(true);
    expect(outline()).toEqual(["-One", "-Two", "--Three"]);
    expect(kit.outdent(item("One"), root)).toBe(false);
    expect(kit.outdent(item("Three"), root)).toBe(true);
    expect(outline()).toEqual(["-One", "-Two", "-Three"]);
    expect(root.querySelectorAll("ul")).toHaveLength(0);
  });

  it("numbers a nested list by letters, and takes the items after an item out with it", () => {
    using text = mount("<ol><li>A</li><li>B</li><li>C</li><li>D</li></ol>");
    const { root } = text;
    const items = Array.from(root.querySelectorAll("li"));
    for (const li of items.slice(1)) kit.indent(li, root);
    expect(root.querySelector("ol ol")?.getAttribute("style")).toContain("lower-alpha");
    kit.outdent(items[2]!, root);
    expect(
      Array.from(
        root.querySelectorAll("li"),
        (li) => "-".repeat(kit.depthOf(li, root)) + kit.ownText(li),
      ),
    ).toEqual(["-A", "--B", "-C", "--D"]);
  });

  it("breaks an item in two at the cursor, and leaves an empty one ready to type in", () => {
    using text = mount("<ul><li>Hello <b>big</b> world</li></ul>");
    const { root } = text;
    const first = root.querySelector("li")!;
    const next = kit.splitItem(first, kit.rangeAt(root, 7, 7));
    expect(first.innerHTML).toBe("Hello <b>b</b>");
    expect(next.innerHTML).toBe("<b>ig</b> world");
    const last = kit.splitItem(next, kit.rangeAt(root, 15, 15));
    expect(kit.ownText(last)).toBe("");
    expect(last.querySelector("br")).not.toBeNull();
  });
});

describe("a slide an agent writes as the format says", () => {
  const at = (left: number, top: number, width: number, height?: number) =>
    `position:absolute;left:${left}px;top:${top}px;width:${width}px${height === undefined ? "" : `;height:${height}px`}`;
  const PARTS: ReadonlyArray<readonly [name: string, kind: SlideElementKind, html: string]> = [
    [
      "Title",
      "text",
      `<h1 data-tj-name="Title" class="tj-t" data-tj-build="rise" data-tj-step="1" data-tj-delay="200" style="${at(128, 96, 1200)}">Q3 launch</h1>`,
    ],
    [
      "Points",
      "text",
      `<ul data-tj-name="Points" class="tj-list" data-tj-build="fade" data-tj-step="2" data-tj-exit="fade" data-tj-exit-step="4" style="${at(128, 260, 700)}"><li>Ship</li><li>Learn</li></ul>`,
    ],
    [
      "Chart",
      "chart",
      `<div data-tj-name="Chart" data-tj-chart='{"type":"bar","labels":["Q1","Q2"],"series":[{"name":"Sales","values":[12,19]}]}' style="${at(900, 260, 600, 360)}"></div>`,
    ],
    [
      "Table",
      "table",
      `<table data-tj-name="Table" class="tj-tb tj-ln tj-st" style="${at(128, 560, 600)};font-size:28px"><thead><tr><th>Team</th><th class="tj-ar">Score</th></tr></thead><tbody><tr><td>A</td><td class="tj-ar">3</td></tr></tbody></table>`,
    ],
    [
      "Poll",
      "poll",
      `<div data-tj-name="Poll" data-tj-poll='{"id":"p1","question":"Lunch?","options":["Pizza","Soup"]}' style="${at(1520, 96, 320, 300)}"></div>`,
    ],
    [
      "Video",
      "video",
      `<div data-tj-name="Video" data-tj-video="youtube:dQw4w9WgXcQ" style="${at(1520, 420, 320, 180)}"></div>`,
    ],
    [
      "Star",
      "icon",
      `<svg data-tj-name="Star" data-tj-icon="star" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="${at(1520, 640, 96, 96)};color:var(--tj-accent)"><path d="M12 2l3 7h7l-6 4 2 7-6-4-6 4 2-7-6-4h7z"/></svg>`,
    ],
    [
      "Photo",
      "image",
      `<img data-tj-name="Photo" alt="The team" src="https://example.com/team.png" style="${at(760, 560, 240, 160)}">`,
    ],
    [
      "Start",
      "note",
      `<div data-tj-name="Start" data-tj-id="start1" data-tj-shape="rounded" data-tj-emph="pulse" data-tj-emph-step="3" style="${at(1040, 560, 200, 120)};border-radius:24px;background:var(--tj-note-2)">Start</div>`,
    ],
    [
      "Dot",
      "shape",
      `<div data-tj-name="Dot" data-tj-id="dot1" data-tj-shape="ellipse" style="${at(1300, 580, 80, 80)};border-radius:50%;background:var(--tj-accent)"></div>`,
    ],
    [
      "Flow",
      "line",
      `<svg data-tj-line data-tj-name="Flow" data-tj-from="start1:right" data-tj-to="dot1:left" data-tj-head-b="arrow"></svg>`,
    ],
    [
      "Acme",
      "play",
      `<div data-tj-name="Acme" data-tj-id="acme1" data-tj-play="connect" data-tj-label="Acme" data-tj-before="Drag the dot to us." data-tj-after="Connected." data-tj-port="right" style="${at(128, 800, 360)}"></div>`,
    ],
    [
      "Total",
      "play",
      `<p data-tj-name="Total" data-tj-id="total1" data-tj-play="count" class="tj-n" data-tj-count-from="0" data-tj-count-to="1200" data-tj-prefix="$" style="${at(560, 820, 400)}"></p>`,
    ],
    [
      "Next",
      "text",
      `<p data-tj-name="Next" class="tj-s" data-tj-do="show dot1 zoom; next" style="${at(1500, 960, 300)}">Next</p>`,
    ],
  ];
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="tinkjam" content="slide"><title data-tj-named>Everything</title><meta name="tinkjam-notes" content="Say hello.">${ROOM_SLIDE_THEME_HEAD}<style data-tj-layout>${ROOM_SLIDE_LAYOUT_CSS}</style></head><body><section data-tj-transition="smart" data-tj-advance="5000" style="background:linear-gradient(135deg,var(--tj-paper),var(--tj-note-3))">${PARTS.map(([, , html]) => html).join("")}</section></body></html>`;

  const frameOf = (doc: string) => {
    const frame = document.createElement("iframe");
    frame.sandbox.add("allow-scripts");
    frame.style.cssText = "width:960px;height:540px";
    const heard: Array<NonNullable<ReturnType<typeof slideFrameMessage>>> = [];
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const message = slideFrameMessage(event.data);
      if (message !== null) heard.push(message);
    };
    window.addEventListener("message", hear);
    const loaded = new Promise<void>((done) =>
      frame.addEventListener("load", () => done(), { once: true }),
    );
    frame.srcdoc = doc;
    document.body.append(frame);
    return {
      heard,
      loaded,
      say: (message: Record<string, unknown>) =>
        frame.contentWindow?.postMessage({ source: SLIDE_EDIT_SOURCE, ...message }, "*"),
      [Symbol.dispose]: () => {
        window.removeEventListener("message", hear);
        frame.remove();
      },
    };
  };

  it("keeps everything as it comes in, and the editor knows each part for what it is", async () => {
    const slide = roomReplySlide(page);
    expect(slide?.truncated).toBeUndefined();
    const body = slide?.body ?? "";
    expect(slideNameOf(body)).toBe("Everything");
    expect(slideSkipped(body)).toBe(false);
    expect(PARTS.filter(([name]) => !body.includes(`data-tj-name="${name}"`))).toEqual([]);
    using frame = frameOf(slideEditDocument(body, "agentformat"));
    await frame.loaded;
    await vi.waitFor(() => expect(frame.heard.some((one) => one.type === "ready")).toBe(true));
    const kinds: Array<string | null> = [];
    for (const index of PARTS.keys()) {
      frame.say({ type: "select", indexes: [index] });
      const selection = await vi.waitFor(() => {
        const last = frame.heard.findLast((one) => one.type === "selection");
        const picked = last?.type === "selection" ? last.selection : null;
        expect(picked?.indexes).toEqual([index]);
        return picked;
      });
      kinds.push(selection?.kind ?? null);
    }
    expect(kinds).toEqual(PARTS.map(([, kind]) => kind));
  });
});
