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

  it("is only offered for slides made from a layout", () => {
    expect(slideHasLayout(make("quote"))).toBe(true);
    expect(slideHasLayout(newBoardSlide())).toBe(false);
    expect(slideWithLayout(newBoardSlide(), make("quote"))).toBeNull();
  });
});
