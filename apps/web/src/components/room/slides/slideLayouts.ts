import { slideThemeHead } from "./slideTheme.logic";

export interface SlideLayout {
  readonly id: string;
  readonly name: string;
  readonly group: string;
  readonly make: (themeId: string | undefined) => string;
}

const SHARED = [
  "body{margin:0}",
  "section{position:relative;width:1920px;height:1080px;overflow:hidden;background:var(--tj-paper);color:var(--tj-ink);font:400 34px/1.5 var(--tj-body)}",
  "section>*{margin:0;box-sizing:border-box}",
  "section h1,section h2,section h3,section p,section ul{margin:0}",
  ".tj-d,.tj-t,.tj-h,.tj-n{font-family:var(--tj-heading);font-weight:var(--tj-heading-weight);letter-spacing:var(--tj-tracking);line-height:1.06;text-wrap:balance}",
  ".tj-d{font-size:144px;line-height:1}",
  ".tj-t{font-size:88px}",
  ".tj-h{font-size:48px;line-height:1.18}",
  ".tj-n{font-size:120px;line-height:1;font-variant-numeric:tabular-nums}",
  ".tj-k{font:600 26px/1.3 var(--tj-body);letter-spacing:.14em;text-transform:uppercase;color:var(--tj-accent)}",
  ".tj-l{font-size:44px;line-height:1.4;color:var(--tj-muted);text-wrap:pretty}",
  ".tj-b{color:var(--tj-muted);text-wrap:pretty}",
  ".tj-s{font-size:28px;line-height:1.4;color:var(--tj-muted)}",
  ".tj-c{background:var(--tj-surface);border-radius:var(--tj-radius);padding:48px}",
  ".tj-col{border-top:2px solid var(--tj-line);padding-top:40px}",
  ".tj-col .tj-h{margin:16px 0 20px}",
  ".tj-p{display:grid;place-items:center;background:var(--tj-surface);color:var(--tj-muted);border-radius:var(--tj-radius)}",
  ".tj-a{display:grid;place-items:center;flex:none;width:96px;height:96px;border-radius:50%;background:var(--tj-accent);color:var(--tj-accent-ink);font:600 34px var(--tj-heading)}",
  ".tj-foot{display:flex;justify-content:space-between;border-top:2px solid var(--tj-line);padding-top:28px}",
  ".tj-list{padding:0;list-style:none}",
  ".tj-list li{position:relative;padding-left:44px;margin-top:20px}",
  ".tj-list li::before{content:'';position:absolute;left:0;top:.55em;width:14px;height:14px;border-radius:50%;background:var(--tj-accent)}",
].join("\n");

const PICTURE =
  '<svg width="88" height="88" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-10 9"/></svg>';

/** Column `index` of a 12-column grid inside 128px margins, and the width of `span` columns. */
const col = (index: number) => 128 + index * 142;
const span = (count: number) => count * 142 - 40;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h?: number;
}

const at = ({ x, y, w, h }: Box, style = "") =>
  `position:absolute;left:${x}px;top:${y}px;width:${w}px${h === undefined ? "" : `;height:${h}px`}${style ? `;${style}` : ""}`;

const el = (tag: string, name: string, className: string, box: Box, inner: string, style = "") =>
  `<${tag} data-tj-name="${name}"${className ? ` class="${className}"` : ""} style="${at(box, style)}">${inner}</${tag}>`;

const picture = (name: string, box: Box, style = "") =>
  el("div", name, "tj-p", box, PICTURE, style);

const page = (title: string, themeId: string | undefined, elements: readonly string[], css = "") =>
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${title}</title>
${slideThemeHead(themeId)}
<style data-tj-layout>
${SHARED}${css ? `\n${css}` : ""}
</style>
</head>
<body>
<section>
${elements.join("\n")}
</section>
</body>
</html>
`;

const kicker = (text: string, y = 128) =>
  el("p", "Label", "tj-k", { x: col(0), y, w: span(8) }, text);

const title = (text: string, y = 176, w = span(10)) =>
  el("h1", "Title", "tj-t", { x: col(0), y, w }, text);

const footer = (left: string, right: string, y = 872) =>
  el(
    "div",
    "Footer",
    "tj-foot tj-s",
    { x: col(0), y, w: span(12) },
    `<span>${left}</span><span>${right}</span>`,
  );

const column = (name: string, box: Box, label: string, heading: string, text: string) =>
  el(
    "div",
    name,
    "tj-col",
    box,
    `<p class="tj-k">${label}</p><h3 class="tj-h">${heading}</h3><p class="tj-b">${text}</p>`,
  );

const list = (items: readonly string[]) =>
  `<ul class="tj-list">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

const BARS = [
  ["Week 1", 41],
  ["Week 2", 44],
  ["Week 3", 57],
  ["Week 4", 61],
  ["Week 5", 65],
  ["Week 6", 68],
] as const;

const MILESTONES = [
  ["2 Mar", "Pilot with 50 teams", "Sample board and the four-step setup.", false],
  ["16 Mar", "Half of new teams", "Watch day-one setup and support tickets.", false],
  ["6 Apr", "Every new team", "The old setup is switched off.", true],
  ["May", "Invites, round two", "Suggest teammates from comments on the board.", true],
] as const;

const PEOPLE = [
  ["MC", "Maya Chen", "Product lead", "Ran the interviews and set the goal."],
  ["JB", "Jonas Berg", "Design", "Took setup from eleven steps to four."],
  ["PN", "Priya Nair", "Engineering", "Built the sample board and the new invites."],
] as const;

const NOTES = [
  "Too many questions before I saw anything",
  "I didn't know who to invite yet",
  "The sample board made it click",
  "I wanted to try it on my own first",
  "Setup felt like a form, not a product",
  "Loved that the agent could start the plan",
  "Where do I find my boards again?",
  "Inviting at the end felt natural",
];

const STEPS = [
  ["Switch every new team to the new setup", "Priya · 6 Apr", true],
  ["Write the help page for the sample board", "Jonas · 10 Apr", false],
  ["Share the results with sales and support", "Maya · 14 Apr", false],
  ["Start interviews for invites, round two", "Maya · 28 Apr", false],
] as const;

export const SLIDE_LAYOUTS: readonly SlideLayout[] = [
  {
    id: "title",
    name: "Title",
    group: "Start",
    make: (themeId) =>
      page("New onboarding, six weeks in", themeId, [
        kicker("Product review · March"),
        el(
          "div",
          "Shape",
          "",
          { x: 1728, y: 128, w: 64, h: 64 },
          "",
          "border-radius:50%;background:var(--tj-accent)",
        ),
        el(
          "h1",
          "Title",
          "tj-d",
          { x: col(0), y: 300, w: span(10) },
          "New onboarding, six weeks in",
        ),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(0), y: 628, w: span(7) },
          "What we shipped, what changed for new teams, and what we do next.",
        ),
        footer("Maya Chen, Product lead", "Onboarding team"),
      ]),
  },
  {
    id: "title-picture",
    name: "Title with picture",
    group: "Start",
    make: (themeId) =>
      page("Setup now takes four minutes", themeId, [
        picture("Picture", { x: 1008, y: 0, w: 912, h: 1080 }, "border-radius:0"),
        kicker("Product review · March"),
        el(
          "h1",
          "Title",
          "tj-t",
          { x: col(0), y: 300, w: span(5) + 60 },
          "Setup now takes four minutes",
        ),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(0), y: 628, w: span(5) },
          "We cut eleven steps to four and moved invites to the end.",
        ),
        el("p", "Byline", "tj-s", { x: col(0), y: 900, w: span(5) }, "Maya Chen, Product lead"),
      ]),
  },
  {
    id: "section",
    name: "Section break",
    group: "Start",
    make: (themeId) =>
      page("What we learned", themeId, [
        el("div", "Panel", "", { x: 0, y: 0, w: 696, h: 1080 }, "", "background:var(--tj-accent)"),
        el(
          "p",
          "Number",
          "tj-n",
          { x: col(0), y: 128, w: 440 },
          "02",
          "font-size:200px;color:var(--tj-accent-ink)",
        ),
        el("h1", "Title", "tj-d", { x: col(5), y: 380, w: span(7) }, "What we learned"),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(5), y: 708, w: span(6) },
          "Five things the interviews and the numbers agree on.",
        ),
      ]),
  },
  {
    id: "blank",
    name: "Blank",
    group: "Start",
    make: (themeId) => page("Blank slide", themeId, []),
  },
  {
    id: "title-body",
    name: "Title and body",
    group: "Text",
    make: (themeId) =>
      page("New teams stalled before they saw the board", themeId, [
        kicker("Why we changed it"),
        title("New teams stalled before they saw the board"),
        el(
          "div",
          "Body",
          "tj-b",
          { x: col(0), y: 452, w: span(8) },
          list([
            "Setup asked eleven questions before showing anything.",
            "Half of new teams stopped at the invite step.",
            "People who reached the board stayed, so the board had to come first.",
          ]),
          "font-size:40px",
        ),
      ]),
  },
  {
    id: "two-columns",
    name: "Two columns",
    group: "Text",
    make: (themeId) =>
      page("Setup, before and after", themeId, [
        kicker("What changed"),
        title("Setup, before and after"),
        column(
          "Column 1",
          { x: col(0), y: 520, w: span(6) },
          "Before",
          "Eleven steps",
          "Three of them asked for teammates before anyone had seen the product. Half of new teams stopped at step four.",
        ),
        column(
          "Column 2",
          { x: col(6), y: 520, w: span(6) },
          "After",
          "Four steps",
          "People land on a sample board they can change. Invites wait until there is something worth sharing.",
        ),
      ]),
  },
  {
    id: "three-columns",
    name: "Three columns",
    group: "Text",
    make: (themeId) =>
      page("Three things we changed", themeId, [
        kicker("The redesign"),
        title("Three things we changed"),
        column(
          "Column 1",
          { x: col(0), y: 520, w: span(4) },
          "01",
          "Fewer steps",
          "Four screens instead of eleven. Anything optional moved to settings.",
        ),
        column(
          "Column 2",
          { x: col(4), y: 520, w: span(4) },
          "02",
          "A board to start",
          "New teams begin on a sample board, not an empty page.",
        ),
        column(
          "Column 3",
          { x: col(8), y: 520, w: span(4) },
          "03",
          "Invites later",
          "We ask for teammates once there is something to show them.",
        ),
      ]),
  },
  {
    id: "statement",
    name: "Big statement",
    group: "Text",
    make: (themeId) =>
      page("Teams that finish setup in one go come back", themeId, [
        kicker("What the numbers say"),
        el(
          "h1",
          "Statement",
          "tj-t",
          { x: col(0), y: 300, w: span(11) },
          "Teams that finish setup in one sitting are three times as likely to come back.",
          "font-size:112px",
        ),
        footer("2,400 new teams, January and February", "Source: product analytics"),
      ]),
  },
  {
    id: "quote",
    name: "Quote",
    group: "Text",
    make: (themeId) =>
      page("Quote from an interview", themeId, [
        el(
          "p",
          "Quote mark",
          "tj-n",
          { x: col(0), y: 96, w: 200 },
          "“",
          "font-size:280px;line-height:1;color:var(--tj-accent)",
        ),
        el(
          "p",
          "Quote",
          "tj-h",
          { x: col(0), y: 352, w: span(10) },
          "I just wanted to see the board before I asked my team to join it.",
          "font-size:80px;line-height:1.14",
        ),
        el(
          "div",
          "Person",
          "",
          { x: col(0), y: 792, w: span(8) },
          '<span class="tj-a">SR</span><span class="tj-s"><b style="display:block;color:var(--tj-ink)">Sam Rivera</b>Design lead at a 40-person studio</span>',
          "display:flex;align-items:center;gap:28px",
        ),
      ]),
  },
  {
    id: "big-number",
    name: "Big number",
    group: "Numbers",
    make: (themeId) =>
      page("68% finish setup on day one", themeId, [
        kicker("Six weeks in"),
        el(
          "p",
          "Number",
          "tj-n",
          { x: col(0) - 12, y: 196, w: span(8) },
          "68%",
          "font-size:400px;line-height:1;color:var(--tj-accent)",
        ),
        el(
          "h2",
          "Label",
          "tj-h",
          { x: col(0), y: 640, w: span(7) },
          "of new teams finish setup on their first day",
        ),
        el(
          "p",
          "Note",
          "tj-b",
          { x: col(0), y: 812, w: span(7) },
          "Measured across 2,400 new teams over six weeks.",
        ),
        el(
          "div",
          "Before",
          "tj-c",
          { x: col(8), y: 640, w: span(4) },
          '<p class="tj-s">Before the redesign</p><p class="tj-n" style="font-size:96px;margin-top:12px">41%</p>',
        ),
      ]),
  },
  {
    id: "three-numbers",
    name: "Three numbers",
    group: "Numbers",
    make: (themeId) =>
      page("The numbers so far", themeId, [
        kicker("Six weeks in"),
        title("The numbers so far"),
        ...(
          [
            ["4 min", "to finish setup, down from 19"],
            ["68%", "of teams finish setup on day one, up from 41%"],
            ["2.3×", "more teammates invited in the first week"],
          ] as const
        ).map(([number, label], index) =>
          el(
            "div",
            `Number ${index + 1}`,
            "tj-col",
            { x: col(index * 4), y: 520, w: span(4) },
            `<p class="tj-n" style="color:var(--tj-accent)">${number}</p><p class="tj-b" style="margin-top:24px">${label}</p>`,
          ),
        ),
      ]),
  },
  {
    id: "bar-chart",
    name: "Bar chart",
    group: "Numbers",
    make: (themeId) =>
      page(
        "Day-one setup keeps climbing",
        themeId,
        [
          kicker("Teams finishing setup on day one"),
          title("Day-one setup keeps climbing"),
          el(
            "p",
            "Note",
            "tj-b",
            { x: col(0), y: 452, w: span(4) },
            "The jump in week three is when the sample board shipped. It has held since.",
          ),
          el(
            "div",
            "Baseline",
            "",
            { x: col(5), y: 870, w: span(7), h: 2 },
            "",
            "background:var(--tj-line)",
          ),
          ...BARS.map(([label, value], index) => {
            const height = Math.round((value / 68) * 400);
            return el(
              "div",
              `Bar ${index + 1}`,
              "tj-bar",
              { x: col(5) + index * 168, y: 870 - height, w: 114, h: height },
              `<b>${value}%</b><span>${label}</span>`,
              index === BARS.length - 1 ? "background:var(--tj-accent)" : "",
            );
          }),
        ],
        [
          ".tj-bar{background:color-mix(in srgb,var(--tj-accent) 30%,var(--tj-bg));border-radius:min(var(--tj-radius),14px) min(var(--tj-radius),14px) 0 0}",
          ".tj-bar b,.tj-bar span{position:absolute;left:-20px;right:-20px;text-align:center}",
          ".tj-bar b{bottom:100%;margin-bottom:12px;font:600 30px var(--tj-heading)}",
          ".tj-bar span{top:100%;margin-top:22px;font-size:24px;color:var(--tj-muted)}",
        ].join("\n"),
      ),
  },
  {
    id: "timeline",
    name: "Timeline",
    group: "Numbers",
    make: (themeId) =>
      page(
        "From pilot to every new team",
        themeId,
        [
          kicker("Rollout"),
          title("From pilot to every new team"),
          el(
            "div",
            "Line",
            "",
            { x: col(0), y: 584, w: span(12), h: 4 },
            "",
            "background:var(--tj-line)",
          ),
          ...MILESTONES.map(([date, heading, text, later], index) =>
            el(
              "div",
              `Step ${index + 1}`,
              later ? "tj-m tj-later" : "tj-m",
              { x: col(index * 3), y: 570, w: span(3) },
              `<p class="tj-k">${date}</p><h3 class="tj-h" style="font-size:42px;margin:12px 0 14px">${heading}</h3><p class="tj-s">${text}</p>`,
            ),
          ),
        ],
        [
          ".tj-m{padding-top:76px}",
          ".tj-m::before{content:'';position:absolute;left:0;top:0;width:32px;height:32px;box-sizing:border-box;border-radius:50%;background:var(--tj-accent)}",
          ".tj-later::before{background:var(--tj-bg);border:4px solid var(--tj-accent)}",
        ].join("\n"),
      ),
  },
  {
    id: "team",
    name: "Team of three",
    group: "People and things",
    make: (themeId) =>
      page("The onboarding team", themeId, [
        kicker("Who worked on it"),
        title("The onboarding team"),
        ...PEOPLE.map(([initials, name, role, text], index) =>
          el(
            "div",
            `Person ${index + 1}`,
            "tj-c",
            { x: col(index * 4), y: 420, w: span(4), h: 532 },
            `<span class="tj-a" style="width:120px;height:120px;font-size:42px;background:var(--tj-note-${index + 1});color:var(--tj-note-ink)">${initials}</span><h3 class="tj-h" style="margin-top:48px">${name}</h3><p class="tj-k" style="margin:8px 0 24px">${role}</p><p class="tj-b">${text}</p>`,
          ),
        ),
      ]),
  },
  {
    id: "comparison",
    name: "Comparison",
    group: "People and things",
    make: (themeId) =>
      page("Where should invites go?", themeId, [
        kicker("Decision needed"),
        title("Where should invites go?"),
        el(
          "div",
          "Option 1",
          "tj-c tj-b",
          { x: col(0), y: 452, w: span(6), h: 440 },
          `<p class="tj-k" style="color:var(--tj-muted)">Option A</p><h3 class="tj-h" style="margin:16px 0 12px;color:var(--tj-ink)">Ask during setup</h3>${list(["More invites sent on day one", "Half of people skip the step", "Teammates arrive to an empty board"])}`,
        ),
        el(
          "div",
          "Option 2",
          "tj-c tj-b",
          { x: col(6), y: 452, w: span(6), h: 440 },
          `<p class="tj-k">Option B · We recommend</p><h3 class="tj-h" style="margin:16px 0 12px;color:var(--tj-ink)">Ask after the first plan</h3>${list(["Fewer invites, twice as many accepted", "Teammates arrive to a real plan", "One more screen to design"])}`,
          "box-shadow:inset 0 0 0 4px var(--tj-accent)",
        ),
      ]),
  },
  {
    id: "picture-caption",
    name: "Picture with caption",
    group: "People and things",
    make: (themeId) =>
      page("Every new team starts here", themeId, [
        picture("Picture", { x: col(0), y: 128, w: span(8), h: 824 }),
        el("p", "Label", "tj-k", { x: col(8), y: 596, w: span(4) }, "The sample board"),
        el(
          "h2",
          "Caption",
          "tj-h",
          { x: col(8), y: 644, w: span(4) },
          "Every new team starts here",
        ),
        el(
          "p",
          "Body",
          "tj-b",
          { x: col(8), y: 800, w: span(4) },
          "Six notes, a short plan and an agent, ready to change.",
        ),
      ]),
  },
  {
    id: "sticky-wall",
    name: "Sticky-note wall",
    group: "People and things",
    make: (themeId) =>
      page(
        "What new teams told us",
        themeId,
        [
          kicker("From 24 interviews"),
          title("What new teams told us"),
          ...NOTES.map((text, index) =>
            el(
              "div",
              `Note ${index + 1}`,
              "tj-note",
              { x: col((index % 4) * 3), y: index < 4 ? 344 : 664, w: span(3), h: 288 },
              text,
              `background:var(--tj-note-${((index + Math.floor(index / 4)) % 4) + 1})`,
            ),
          ),
        ],
        ".tj-note{padding:36px;font:500 34px/1.3 var(--tj-body);color:var(--tj-note-ink);border-radius:min(var(--tj-radius),8px);box-shadow:0 2px 3px rgb(0 0 0/8%),0 14px 28px -14px rgb(0 0 0/30%);text-wrap:pretty}",
      ),
  },
  {
    id: "next-steps",
    name: "Next steps",
    group: "End",
    make: (themeId) =>
      page(
        "What happens this month",
        themeId,
        [
          kicker("Next steps"),
          title("What happens this month"),
          ...STEPS.map(([text, owner, done], index) =>
            el(
              "div",
              `Step ${index + 1}`,
              "tj-row",
              { x: col(0), y: 380 + index * 136, w: span(12), h: 112 },
              `<span class="${done ? "tj-box tj-on" : "tj-box"}"></span><span>${text}</span><span class="tj-s" style="margin-left:auto">${owner}</span>`,
            ),
          ),
        ],
        [
          ".tj-row{display:flex;align-items:center;gap:36px;border-bottom:2px solid var(--tj-line);font-size:40px}",
          ".tj-box{flex:none;width:44px;height:44px;box-sizing:border-box;border:3px solid var(--tj-accent);border-radius:min(var(--tj-radius),12px)}",
          ".tj-on{background:var(--tj-accent)}",
          ".tj-on::after{content:'';display:block;width:10px;height:20px;margin:5px 0 0 13px;border:solid var(--tj-accent-ink);border-width:0 4px 4px 0;transform:rotate(45deg)}",
        ].join("\n"),
      ),
  },
  {
    id: "thank-you",
    name: "Thank you",
    group: "End",
    make: (themeId) =>
      page("Thank you", themeId, [
        el(
          "div",
          "Shape",
          "",
          { x: 1440, y: -200, w: 680, h: 680 },
          "",
          "border-radius:50%;background:var(--tj-accent)",
        ),
        el(
          "h1",
          "Title",
          "tj-d",
          { x: col(0), y: 340, w: span(9) },
          "Thank you",
          "font-size:200px",
        ),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(0), y: 600, w: span(7) },
          "Questions? Leave a note on the board or find us in #onboarding.",
        ),
        footer("Maya Chen, Product lead", "maya@example.com"),
      ]),
  },
];

const layoutById = (layoutId: string): SlideLayout =>
  SLIDE_LAYOUTS.find((layout) => layout.id === layoutId) ?? SLIDE_LAYOUTS[0]!;

/** A new slide from the layout with this id (the first layout when none has it), in this theme. */
export const slideLayoutPage = (layoutId: string, themeId?: string): string =>
  layoutById(layoutId).make(themeId);

/** The slide a plain "New slide" adds: a title to start a deck, then a title and body. */
export const slideDefaultPage = (deckLength: number, themeId: string | undefined): string =>
  layoutById(deckLength === 0 ? "title" : "title-body").make(themeId);

export interface SlideStarterDeck {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly layouts: readonly string[];
}

/** Decks a new set of slides can start from, each a run of layouts. */
export const SLIDE_STARTER_DECKS: readonly SlideStarterDeck[] = [
  { id: "blank", name: "Blank deck", description: "A title slide", layouts: ["title"] },
  {
    id: "review",
    name: "Product review",
    description: "Six slides: results, numbers, a timeline",
    layouts: ["title", "title-body", "three-numbers", "bar-chart", "timeline", "next-steps"],
  },
  {
    id: "workshop",
    name: "Workshop",
    description: "Five slides: sections, ideas, a choice",
    layouts: ["title", "section", "sticky-wall", "comparison", "thank-you"],
  },
];

/** The pages of a starter deck, in order, in this theme. */
export const slideStarterPages = (deck: SlideStarterDeck, themeId?: string): string[] =>
  deck.layouts.map((layoutId) => layoutById(layoutId).make(themeId));
