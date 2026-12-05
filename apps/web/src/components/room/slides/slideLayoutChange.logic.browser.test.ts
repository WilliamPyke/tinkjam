import { describe, expect, it } from "vite-plus/test";

import { newBoardSlide } from "../boardSlide.logic";
import { slideSkipSet } from "./slideEdit.logic";
import { slideHasLayout, slideWithLayout } from "./slideLayoutChange.logic";
import { SLIDE_LAYOUTS } from "./slideLayouts";
import { slideThemeOf } from "./slideTheme.logic";

const make = (id: string, themeId = "clean") =>
  SLIDE_LAYOUTS.find((each) => each.id === id)!.make(themeId);
const parts = (page: string) => {
  const section = new DOMParser().parseFromString(page, "text/html").querySelector("section")!;
  return [...section.children];
};
const part = (page: string, name: string) =>
  parts(page).find((el) => el.getAttribute("data-tj-name") === name);

const plain = (id: string) => SLIDE_LAYOUTS.find((each) => each.id === id)!.make("clean", "plain");
const sectionOfPage = (page: string) =>
  new DOMParser().parseFromString(page, "text/html").querySelector("section")!;
const textNodes = (root: Node): Text[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if ((node.textContent ?? "").trim() !== "") found.push(node as Text);
  }
  return found;
};

const wordsIn = (root: Node) =>
  textNodes(root)
    .map((node) => node.textContent)
    .join(" ");

/** A layout's plain slide with every placeholder typed over, and which part has each word. */
const typedEverywhere = (id: string) => {
  const doc = new DOMParser().parseFromString(plain(id), "text/html");
  const tokens = new Map<string, string>();
  for (const node of textNodes(doc.querySelector("section")!)) {
    const owner = node.parentElement!.closest("section > *")!;
    const name = owner.getAttribute("data-tj-name") ?? "";
    if (name === "Quote mark") continue;
    const token = `Typed${tokens.size + 1}`;
    tokens.set(token, name);
    node.textContent = token;
  }
  return { page: `<!doctype html>\n${doc.documentElement.outerHTML}`, tokens };
};

/** The slide drawn at full size, with where each of its parts is. */
const rendered = async (frame: HTMLIFrameElement, page: string) => {
  await new Promise<void>((resolve) => {
    frame.addEventListener("load", () => resolve(), { once: true });
    frame.srcdoc = page.replace(/<link[^>]*>/g, "");
  });
  const section = frame.contentDocument!.querySelector("section")!;
  return [...section.children].map((el) => ({
    name: el.getAttribute("data-tj-name") ?? "",
    text: (el.textContent ?? "").trim() !== "",
    rect: el.getBoundingClientRect(),
  }));
};
const overlaps = (a: DOMRect, b: DOMRect) =>
  a.width > 0 &&
  b.width > 0 &&
  a.left < b.right &&
  a.right > b.left &&
  a.top < b.bottom &&
  a.bottom > b.top;

/** A layout's slide with a person's own words in its parts. */
const written = (id: string, words: Record<string, string>) => {
  let page = make(id);
  for (const [name, html] of Object.entries(words)) {
    page = page.replace(
      new RegExp(`(data-tj-name="${name}"[^>]*>)[\\s\\S]*?(</(?:h1|h2|p|div)>\\n)`),
      `$1${html}$2`,
    );
  }
  return page;
};

describe("changing a slide's layout", () => {
  it("moves words to parts of the same name, and keeps the name and section marks", () => {
    const before = slideSkipSet(
      written("title", { Title: "Our plan", Subtitle: "Three bets", Label: "Kickoff" }),
      true,
    )!;
    const after = slideWithLayout(before, make("section"))!;
    expect(part(after, "Title")?.innerHTML).toBe("Our plan");
    expect(part(after, "Subtitle")?.innerHTML).toBe("Three bets");
    expect(part(after, "Title")?.className).toBe("tj-d");
    expect(after).toContain("<section data-tj-skip");
    expect(new DOMParser().parseFromString(after, "text/html").title).toBe(
      new DOMParser().parseFromString(before, "text/html").title,
    );
    // Its label has no place in a section break, so it stays where it was.
    expect(part(after, "Label")?.innerHTML).toBe("Kickoff");
    // The title layout's shapes go; the section break's panel comes.
    expect(part(after, "Shape")).toBeUndefined();
    expect(part(after, "Panel")).toBeDefined();
  });

  it("puts a list where the new layout has text, and a heading in its heading", () => {
    const before = written("title-body", { Title: "Why it stalled" });
    const after = slideWithLayout(before, make("picture-caption"))!;
    expect(part(after, "Caption")?.innerHTML).toBe("Why it stalled");
    const body = part(after, "Body")!;
    expect(body.localName).toBe("div");
    expect(body.querySelectorAll("li")).toHaveLength(3);
    expect(parts(after).filter((el) => el.querySelector("ul"))).toHaveLength(1);
  });

  it("moves a picture someone put in, to the new layout's place for one", () => {
    const before = make("title-picture").replace(
      /(<div data-tj-name="Picture" class="tj-p"[^>]*>)[\s\S]*?(<\/div>)/,
      '$1<img src="https://example.com/team.jpg" alt="">$2',
    );
    const after = slideWithLayout(before, make("picture-caption"))!;
    const picture = part(after, "Picture") as HTMLElement;
    expect(picture.querySelector("img")?.getAttribute("src")).toBe("https://example.com/team.jpg");
    expect(picture.style.left).toBe("128px");
    expect(picture.style.top).toBe("128px");
    expect(parts(after).filter((el) => el.getAttribute("data-tj-name") === "Picture")).toHaveLength(
      1,
    );
  });

  it("keeps what the person added themselves", () => {
    const before = make("title").replace(
      "</section>",
      '<p style="position:absolute;left:40px;top:40px">My own note</p>\n</section>',
    );
    const after = slideWithLayout(before, make("quote"))!;
    expect(parts(after).at(-1)?.textContent).toBe("My own note");
  });

  it("keeps the old layout's own styles that the new one lacks", () => {
    const after = slideWithLayout(make("bar-chart"), make("title"))!;
    expect(after).toContain(".tj-bar{");
    expect(slideThemeOf(after)).toBe("clean");
  });

  it("moves the title to the new heading and deals the body across columns, with no sample left", () => {
    const before = plain("title-body")
      .replace(">Title</h1>", ">Our own title</h1>")
      .replace(
        /<ul class="tj-list">[\s\S]*?<\/ul>/,
        '<ul class="tj-list"><li>Alpha point</li><li>Beta point</li></ul>',
      );
    const two = slideWithLayout(before, plain("two-columns"))!;
    expect(part(two, "Title")?.textContent).toBe("Our own title");
    expect(part(two, "Column 1")?.querySelector(".tj-b")?.textContent).toBe("Alpha point");
    expect(part(two, "Column 2")?.querySelector(".tj-b")?.textContent).toBe("Beta point");
    expect(part(two, "Column 1")?.querySelector("h3")?.textContent).toBe("Heading");
    expect(part(two, "Body")).toBeUndefined();
    const three = slideWithLayout(before, plain("three-columns"))!;
    expect(part(three, "Column 3")?.querySelector(".tj-b")?.textContent).toBe(
      part(plain("three-columns"), "Column 3")?.querySelector(".tj-b")?.textContent,
    );
    const sides = slideWithLayout(before, plain("comparison"))!;
    expect(
      [...part(sides, "Option 2")!.querySelectorAll("li")].map((li) => li.textContent),
    ).toEqual(["Beta point"]);
    const statement = slideWithLayout(before, plain("statement"))!;
    expect(part(statement, "Statement")?.textContent).toBe("Our own title");
    expect(part(statement, "Footer")?.textContent).not.toContain("point");
    expect(part(statement, "Body")?.textContent).toBe("Alpha pointBeta point");
    const quote = slideWithLayout(before, plain("quote"))!;
    expect(part(quote, "Quote")?.textContent).toBe("Our own title");
    expect(parts(quote).filter((el) => el.textContent === "Our own title")).toHaveLength(1);
    // Back to one body: the columns join in order.
    expect(
      [...part(slideWithLayout(two, plain("title-body"))!, "Body")!.querySelectorAll("li")].map(
        (li) => li.textContent,
      ),
    ).toEqual(["Alpha point", "Beta point"]);
  });

  it("shares a list out evenly across like parts, still a list, and joins it back in order", () => {
    const points = ["Fix sign-in", "Cut load time", "Launch to 50 teams"];
    const before = plain("title-body").replace(
      /<ul class="tj-list">[\s\S]*?<\/ul>/,
      `<ul class="tj-list">${points.map((point) => `<li>${point}</li>`).join("")}</ul>`,
    );
    const named = (name: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${name} ${index + 1}`);
    const cases: ReadonlyArray<readonly [string, ReadonlyArray<string>, ReadonlyArray<number>]> = [
      ["two-columns", named("Column", 2), [2, 1]],
      ["three-columns", named("Column", 3), [1, 1, 1]],
      ["comparison", named("Option", 2), [2, 1]],
      ["three-numbers", named("Number", 3), [1, 1, 1]],
      ["timeline", named("Step", 4), [1, 1, 1, 0]],
      ["team", named("Person", 3), [1, 1, 1]],
      ["sticky-wall", named("Note", 8), [1, 1, 1, 0, 0, 0, 0, 0]],
      // A row's words are one line, with no room for a bullet.
      ["next-steps", named("Step", 4), [1, 1, 1, 0]],
    ];
    for (const [id, names, shares] of cases) {
      const after = slideWithLayout(before, plain(id))!;
      const held = names.map((name) =>
        points.filter((point) => part(after, name)?.textContent?.includes(point)),
      );
      expect(
        held.map((each) => each.length),
        id,
      ).toEqual(shares);
      expect(held.flat(), id).toEqual(points);
      const bullets = names.flatMap((name) =>
        [...part(after, name)!.querySelectorAll("li")].map((li) => li.textContent),
      );
      expect(bullets, id).toEqual(id === "next-steps" ? [] : points);
      const back = part(slideWithLayout(after, plain("title-body"))!, "Body")!;
      expect(
        [...back.querySelectorAll("li")].map((li) => li.textContent),
        `${id} and back`,
      ).toEqual(points);
    }
  });

  it("keeps every typed word, in its place, between every pair of layouts", async () => {
    const ids = SLIDE_LAYOUTS.map((layout) => layout.id).filter((id) => id !== "bar-chart");
    const placeholders = new Set(
      SLIDE_LAYOUTS.flatMap((layout) =>
        textNodes(sectionOfPage(plain(layout.id))).map((node) => node.textContent!.trim()),
      ),
    );
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:0;top:0;width:1920px;height:1080px;border:0";
    document.body.append(frame);
    try {
      for (const from of ids) {
        const { page: before, tokens } = typedEverywhere(from);
        for (const to of ids) {
          const label = `${from} → ${to}`;
          const target = plain(to);
          const after = slideWithLayout(before, target)!;
          const section = sectionOfPage(after);
          const text = wordsIn(section);
          for (const [token, partName] of tokens) {
            expect
              .soft(text.match(new RegExp(`\\b${token}\\b`, "g")), `${label}: ${token}`)
              .toHaveLength(1);
            const holder = [...section.children].find((el) =>
              new RegExp(`\\b${token}\\b`).test(el.textContent ?? ""),
            );
            const holderName = holder?.getAttribute("data-tj-name") ?? "";
            if (holderName === "Footer" || holderName === "Label") {
              expect(partName, `${label}: ${token} in ${holderName}`).toBe(holderName);
            }
          }
          for (const node of textNodes(section)) {
            if (!/\bTyped\d+\b/.test(node.textContent ?? "")) continue;
            const siblings = [...node.parentElement!.childNodes].filter((n) => n.nodeType === 3);
            for (const sibling of siblings) {
              expect(
                placeholders.has(sibling.textContent!.trim()),
                `${label}: beside a token`,
              ).toBe(false);
            }
          }
          // What has no place in the new layout sits clear of its parts.
          const names = new Set(parts(target).map((el) => el.getAttribute("data-tj-name")));
          const shown = await rendered(frame, after);
          const own = shown.filter((each) => names.has(each.name) && each.text);
          for (const loose of shown.filter((each) => !names.has(each.name))) {
            for (const other of own) {
              expect
                .soft(overlaps(loose.rect, other.rect), `${label}: ${loose.name} on ${other.name}`)
                .toBe(false);
            }
          }
        }
      }
    } finally {
      frame.remove();
    }
  });

  it("is only offered for slides made from a layout", () => {
    expect(slideHasLayout(make("quote"))).toBe(true);
    expect(slideHasLayout(newBoardSlide())).toBe(false);
    expect(slideWithLayout(newBoardSlide(), make("quote"))).toBeNull();
  });
});
