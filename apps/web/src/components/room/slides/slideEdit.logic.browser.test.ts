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
  slidePageWithSection,
  slideStillDocument,
} from "./slideEdit.logic";
import { newBoardSlide } from "../boardSlide.logic";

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
        box: { x: 10, y: 20, width: 300, height: 40 },
        text: { size: 32, weight: 600, italic: false, color: "#17141c", align: "center" },
        fill: null,
        radius: null,
        background: "#ffffff",
      },
    });
    const odd = selection({
      kind: "script",
      box: { x: 1e9, y: "20", width: 1, height: 1 },
      text: { size: 1e6, weight: 500, color: "red", align: "justify" },
      fill: "url(javascript:x)",
      background: 12,
    });
    expect(odd?.type === "selection" && odd.selection).toMatchObject({
      kind: null,
      box: null,
      text: { size: 2_000, color: "", align: "left" },
      fill: "",
      background: "",
    });
  });

  it("drops what another page posted, and sections too long to be a slide", () => {
    expect(slideFrameMessage({ source: "tinkjam-mark", type: "ready" })).toBeNull();
    expect(slideFrameMessage({ source: SLIDE_EDIT_SOURCE, type: "eval", code: "x" })).toBeNull();
    expect(slideFrameMessage(null)).toBeNull();
    expect(slideFrameMessage({ source: SLIDE_EDIT_SOURCE, type: "section", html: 4 })).toBeNull();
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
    ).toEqual({ type: "section", html: "<section></section>" });
  });
});
