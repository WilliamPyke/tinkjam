import { boardSlideNamedByLayout } from "@t3tools/shared/roomSlides";

import { slideThemeHead } from "./slideTheme.logic";

/** Sample copy shows what a layout is for; plain copy says what goes where, for a slide of one's own. */
export type SlideLayoutCopy = "sample" | "plain";

export interface SlideLayout {
  readonly id: string;
  readonly name: string;
  readonly group: string;
  readonly make: (themeId: string | undefined, copy?: SlideLayoutCopy) => string;
}

/** Plain copy, marked as a placeholder: shown in the editor until typed over, and nowhere else. */
const prompt = (text: string) => `<span data-tj-prompt="${text}">${text}</span>`;
const PROMPT = /^<span data-tj-prompt="([^"]*)">([^<]*)<\/span>$/;

const words =
  (copy: SlideLayoutCopy | undefined) =>
  (sample: string, plain: string): string =>
    copy === "plain" ? prompt(plain) : sample;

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

const el = (tag: string, name: string, className: string, box: Box, inner: string, style = "") => {
  const whole = PROMPT.exec(inner);
  return `<${tag} data-tj-name="${name}"${whole === null ? "" : ` data-tj-prompt="${whole[1]}"`}${className ? ` class="${className}"` : ""} style="${at(box, style)}">${whole === null ? inner : whole[2]}</${tag}>`;
};

const picture = (name: string, box: Box, style = "") =>
  el("div", name, "tj-p", box, PICTURE, style);

const page = (title: string, themeId: string | undefined, elements: readonly string[], css = "") =>
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${title.replace(/<[^>]*>/g, "")}</title>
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
  `<ul class="tj-list">${items
    .map((item) => {
      const whole = PROMPT.exec(item);
      return whole === null
        ? `<li>${item}</li>`
        : `<li data-tj-prompt="${whole[1]}">${whole[2]}</li>`;
    })
    .join("")}</ul>`;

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

const LAYOUTS: readonly SlideLayout[] = [
  {
    id: "title",
    name: "Title",
    group: "Start",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("New onboarding, six weeks in", "Title"), themeId, [
        kicker(say("Product review · March", "Label")),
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
          say("New onboarding, six weeks in", "Title"),
        ),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(0), y: 628, w: span(7) },
          say("What we shipped, what changed for new teams, and what we do next.", "Subtitle"),
        ),
        footer(say("Maya Chen, Product lead", "Name and role"), say("Onboarding team", "Team")),
      ]);
    },
  },
  {
    id: "title-picture",
    name: "Title with picture",
    group: "Start",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("Setup now takes four minutes", "Title"), themeId, [
        picture("Picture", { x: 1008, y: 0, w: 912, h: 1080 }, "border-radius:0"),
        kicker(say("Product review · March", "Label")),
        el(
          "h1",
          "Title",
          "tj-t",
          { x: col(0), y: 300, w: span(5) + 60 },
          say("Setup now takes four minutes", "Title"),
        ),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(0), y: 628, w: span(5) },
          say("We cut eleven steps to four and moved invites to the end.", "Subtitle"),
        ),
        el(
          "p",
          "Byline",
          "tj-s",
          { x: col(0), y: 900, w: span(5) },
          say("Maya Chen, Product lead", "Name and role"),
        ),
      ]);
    },
  },
  {
    id: "section",
    name: "Section break",
    group: "Start",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("What we learned", "Section title"), themeId, [
        el("div", "Panel", "", { x: 0, y: 0, w: 696, h: 1080 }, "", "background:var(--tj-accent)"),
        el(
          "p",
          "Number",
          "tj-n",
          { x: col(0), y: 128, w: 440 },
          say("02", "01"),
          "font-size:200px;color:var(--tj-accent-ink)",
        ),
        el(
          "h1",
          "Title",
          "tj-d",
          { x: col(5), y: 380, w: span(7) },
          say("What we learned", "Section title"),
        ),
        el(
          "p",
          "Subtitle",
          "tj-l",
          { x: col(5), y: 708, w: span(6) },
          say("Five things the interviews and the numbers agree on.", "What this part covers"),
        ),
      ]);
    },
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
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("New teams stalled before they saw the board", "Title"), themeId, [
        kicker(say("Why we changed it", "Label")),
        title(say("New teams stalled before they saw the board", "Title")),
        el(
          "div",
          "Body",
          "tj-b",
          { x: col(0), y: 452, w: span(8) },
          list(
            copy === "plain"
              ? ["First point", "Second point", "Third point"].map(prompt)
              : [
                  "Setup asked eleven questions before showing anything.",
                  "Half of new teams stopped at the invite step.",
                  "People who reached the board stayed, so the board had to come first.",
                ],
          ),
          "font-size:40px",
        ),
      ]);
    },
  },
  {
    id: "two-columns",
    name: "Two columns",
    group: "Text",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("Setup, before and after", "Title"), themeId, [
        kicker(say("What changed", "Label")),
        title(say("Setup, before and after", "Title")),
        column(
          "Column 1",
          { x: col(0), y: 520, w: span(6) },
          say("Before", "Label"),
          say("Eleven steps", "Heading"),
          say(
            "Three of them asked for teammates before anyone had seen the product. Half of new teams stopped at step four.",
            "A sentence or two about this side.",
          ),
        ),
        column(
          "Column 2",
          { x: col(6), y: 520, w: span(6) },
          say("After", "Label"),
          say("Four steps", "Heading"),
          say(
            "People land on a sample board they can change. Invites wait until there is something worth sharing.",
            "A sentence or two about this side.",
          ),
        ),
      ]);
    },
  },
  {
    id: "three-columns",
    name: "Three columns",
    group: "Text",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("Three things we changed", "Title"), themeId, [
        kicker(say("The redesign", "Label")),
        title(say("Three things we changed", "Title")),
        column(
          "Column 1",
          { x: col(0), y: 520, w: span(4) },
          "01",
          say("Fewer steps", "Heading"),
          say(
            "Four screens instead of eleven. Anything optional moved to settings.",
            "A sentence or two about this point.",
          ),
        ),
        column(
          "Column 2",
          { x: col(4), y: 520, w: span(4) },
          "02",
          say("A board to start", "Heading"),
          say(
            "New teams begin on a sample board, not an empty page.",
            "A sentence or two about this point.",
          ),
        ),
        column(
          "Column 3",
          { x: col(8), y: 520, w: span(4) },
          "03",
          say("Invites later", "Heading"),
          say(
            "We ask for teammates once there is something to show them.",
            "A sentence or two about this point.",
          ),
        ),
      ]);
    },
  },
  {
    id: "statement",
    name: "Big statement",
    group: "Text",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("Teams that finish setup in one go come back", "Statement"), themeId, [
        kicker(say("What the numbers say", "Label")),
        el(
          "h1",
          "Statement",
          "tj-t",
          { x: col(0), y: 300, w: span(11) },
          say(
            "Teams that finish setup in one sitting are three times as likely to come back.",
            "One sentence you want people to remember.",
          ),
          "font-size:112px",
        ),
        footer(
          say("2,400 new teams, January and February", "What it is based on"),
          say("Source: product analytics", "Source"),
        ),
      ]);
    },
  },
  {
    id: "quote",
    name: "Quote",
    group: "Text",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("Quote from an interview", "Quote"), themeId, [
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
          say(
            "I just wanted to see the board before I asked my team to join it.",
            "What they said, in their own words.",
          ),
          "font-size:80px;line-height:1.14",
        ),
        el(
          "div",
          "Person",
          "",
          { x: col(0), y: 792, w: span(8) },
          `<span class="tj-a">${say("SR", "AB")}</span><span class="tj-s"><b style="display:block;color:var(--tj-ink)">${say("Sam Rivera", "Name")}</b>${say("Design lead at a 40-person studio", "Role")}</span>`,
          "display:flex;align-items:center;gap:28px",
        ),
      ]);
    },
  },
  {
    id: "big-number",
    name: "Big number",
    group: "Numbers",
    make: (themeId, copy) => {
      const say = words(copy);
      const number = say("68%", "00%");
      const label = say("of new teams finish setup on their first day", "What the number counts");
      return page(`${number} ${label}`, themeId, [
        kicker(say("Six weeks in", "Label")),
        el(
          "h2",
          "Number",
          "tj-h",
          { x: col(0) - 12, y: 196, w: span(8) },
          `<span class="tj-n" style="display:block;font-size:400px;line-height:1;color:var(--tj-accent)">${number}</span><span style="display:block;width:${span(7)}px;margin:44px 0 0 12px">${label}</span>`,
        ),
        el(
          "p",
          "Note",
          "tj-b",
          { x: col(0), y: 812, w: span(7) },
          say("Measured across 2,400 new teams over six weeks.", "Where the number comes from."),
        ),
        el(
          "div",
          "Before",
          "tj-c",
          { x: col(8), y: 640, w: span(4) },
          `<p class="tj-s">${say("Before the redesign", "To compare with")}</p><p class="tj-n" style="font-size:96px;margin-top:12px">${say("41%", "00%")}</p>`,
        ),
      ]);
    },
  },
  {
    id: "three-numbers",
    name: "Three numbers",
    group: "Numbers",
    make: (themeId, copy) => {
      const say = words(copy);
      const numbers =
        copy === "plain"
          ? (Array.from({ length: 3 }, () => [
              prompt("00"),
              prompt("What the number counts"),
            ]) as ReadonlyArray<readonly [string, string]>)
          : ([
              ["4 min", "to finish setup, down from 19"],
              ["68%", "of teams finish setup on day one, up from 41%"],
              ["2.3×", "more teammates invited in the first week"],
            ] as const);
      return page(say("The numbers so far", "Title"), themeId, [
        kicker(say("Six weeks in", "Label")),
        title(say("The numbers so far", "Title")),
        ...numbers.map(([number, label], index) =>
          el(
            "div",
            `Number ${index + 1}`,
            "tj-col",
            { x: col(index * 4), y: 520, w: span(4) },
            `<p class="tj-n" style="color:var(--tj-accent)">${number}</p><p class="tj-b" style="margin-top:24px">${label}</p>`,
          ),
        ),
      ]);
    },
  },
  {
    id: "bar-chart",
    name: "Bar chart",
    group: "Numbers",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(
        say("Day-one setup keeps climbing", "Title"),
        themeId,
        [
          kicker(say("Teams finishing setup on day one", "Label")),
          title(say("Day-one setup keeps climbing", "Title")),
          el(
            "p",
            "Note",
            "tj-b",
            { x: col(0), y: 452, w: span(4) },
            say(
              "The jump in week three is when the sample board shipped. It has held since.",
              "What the chart shows.",
            ),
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
              `<b>${value}%</b><span>${say(label, `Bar ${index + 1}`)}</span>`,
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
      );
    },
  },
  {
    id: "timeline",
    name: "Timeline",
    group: "Numbers",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(
        say("From pilot to every new team", "Title"),
        themeId,
        [
          kicker(say("Rollout", "Label")),
          title(say("From pilot to every new team", "Title")),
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
              `<p class="tj-k">${say(date, "Date")}</p><h3 class="tj-h" style="font-size:42px;margin:12px 0 14px">${say(heading, "Milestone")}</h3><p class="tj-s">${say(text, "What happens then.")}</p>`,
            ),
          ),
        ],
        [
          ".tj-m{padding-top:76px}",
          ".tj-m::before{content:'';position:absolute;left:0;top:0;width:32px;height:32px;box-sizing:border-box;border-radius:50%;background:var(--tj-accent)}",
          ".tj-later::before{background:var(--tj-bg);border:4px solid var(--tj-accent)}",
        ].join("\n"),
      );
    },
  },
  {
    id: "team",
    name: "Team of three",
    group: "People and things",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("The onboarding team", "Title"), themeId, [
        kicker(say("Who worked on it", "Label")),
        title(say("The onboarding team", "Title")),
        ...PEOPLE.map(([initials, name, role, text], index) =>
          el(
            "div",
            `Person ${index + 1}`,
            "tj-c",
            { x: col(index * 4), y: 420, w: span(4), h: 532 },
            `<span class="tj-a" style="width:120px;height:120px;font-size:42px;background:var(--tj-note-${index + 1});color:var(--tj-note-ink)">${say(initials, "AB")}</span><h3 class="tj-h" style="margin-top:48px">${say(name, "Name")}</h3><p class="tj-k" style="margin:8px 0 24px">${say(role, "Role")}</p><p class="tj-b">${say(text, "What they do.")}</p>`,
          ),
        ),
      ]);
    },
  },
  {
    id: "comparison",
    name: "Comparison",
    group: "People and things",
    make: (themeId, copy) => {
      const say = words(copy);
      const points = ["First point", "Second point", "Third point"].map(prompt);
      return page(say("Where should invites go?", "Title"), themeId, [
        kicker(say("Decision needed", "Label")),
        title(say("Where should invites go?", "Title")),
        el(
          "div",
          "Option 1",
          "tj-c tj-b",
          { x: col(0), y: 452, w: span(6), h: 440 },
          `<p class="tj-k" style="color:var(--tj-muted)">Option A</p><h3 class="tj-h" style="margin:16px 0 12px;color:var(--tj-ink)">${say("Ask during setup", "Heading")}</h3>${list(copy === "plain" ? points : ["More invites sent on day one", "Half of people skip the step", "Teammates arrive to an empty board"])}`,
        ),
        el(
          "div",
          "Option 2",
          "tj-c tj-b",
          { x: col(6), y: 452, w: span(6), h: 440 },
          `<p class="tj-k">${say("Option B · We recommend", "Option B")}</p><h3 class="tj-h" style="margin:16px 0 12px;color:var(--tj-ink)">${say("Ask after the first plan", "Heading")}</h3>${list(copy === "plain" ? points : ["Fewer invites, twice as many accepted", "Teammates arrive to a real plan", "One more screen to design"])}`,
          "box-shadow:inset 0 0 0 4px var(--tj-accent)",
        ),
      ]);
    },
  },
  {
    id: "picture-caption",
    name: "Picture with caption",
    group: "People and things",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(say("Every new team starts here", "Caption"), themeId, [
        picture("Picture", { x: col(0), y: 128, w: span(8), h: 824 }),
        el(
          "p",
          "Label",
          "tj-k",
          { x: col(8), y: 596, w: span(4) },
          say("The sample board", "Label"),
        ),
        el(
          "h2",
          "Caption",
          "tj-h",
          { x: col(8), y: 644, w: span(4) },
          say("Every new team starts here", "Caption"),
        ),
        el(
          "p",
          "Body",
          "tj-b",
          { x: col(8), y: 800, w: span(4) },
          say(
            "Six notes, a short plan and an agent, ready to change.",
            "A sentence about the picture.",
          ),
        ),
      ]);
    },
  },
  {
    id: "sticky-wall",
    name: "Sticky-note wall",
    group: "People and things",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(
        say("What new teams told us", "Title"),
        themeId,
        [
          kicker(say("From 24 interviews", "Label")),
          title(say("What new teams told us", "Title")),
          ...NOTES.map((text, index) =>
            el(
              "div",
              `Note ${index + 1}`,
              "tj-note",
              { x: col((index % 4) * 3), y: index < 4 ? 344 : 664, w: span(3), h: 288 },
              say(text, "Note"),
              `background:var(--tj-note-${((index + Math.floor(index / 4)) % 4) + 1})`,
            ),
          ),
        ],
        ".tj-note{padding:36px;font:500 34px/1.3 var(--tj-body);color:var(--tj-note-ink);border-radius:min(var(--tj-radius),8px);box-shadow:0 2px 3px rgb(0 0 0/8%),0 14px 28px -14px rgb(0 0 0/30%);text-wrap:pretty}",
      );
    },
  },
  {
    id: "next-steps",
    name: "Next steps",
    group: "End",
    make: (themeId, copy) => {
      const say = words(copy);
      return page(
        say("What happens this month", "Title"),
        themeId,
        [
          kicker(say("Next steps", "Label")),
          title(say("What happens this month", "Title")),
          ...STEPS.map(([text, owner, done], index) =>
            el(
              "div",
              `Step ${index + 1}`,
              "tj-row",
              { x: col(0), y: 380 + index * 136, w: span(12), h: 112 },
              `<span class="${done && copy !== "plain" ? "tj-box tj-on" : "tj-box"}"></span><span>${say(text, "A step")}</span><span class="tj-s" style="margin-left:auto">${say(owner, "Who · when")}</span>`,
            ),
          ),
        ],
        [
          ".tj-row{display:flex;align-items:center;gap:36px;border-bottom:2px solid var(--tj-line);font-size:40px}",
          ".tj-box{flex:none;width:44px;height:44px;box-sizing:border-box;border:3px solid var(--tj-accent);border-radius:min(var(--tj-radius),12px)}",
          ".tj-on{background:var(--tj-accent)}",
          ".tj-on::after{content:'';display:block;width:10px;height:20px;margin:5px 0 0 13px;border:solid var(--tj-accent-ink);border-width:0 4px 4px 0;transform:rotate(45deg)}",
        ].join("\n"),
      );
    },
  },
  {
    id: "thank-you",
    name: "Thank you",
    group: "End",
    make: (themeId, copy) => {
      const say = words(copy);
      return page("Thank you", themeId, [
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
          say(
            "Questions? Leave a note on the board or find us in #onboarding.",
            "Where people can reach you",
          ),
        ),
        footer(say("Maya Chen, Product lead", "Name and role"), say("maya@example.com", "Email")),
      ]);
    },
  },
];

/** The layouts; a slide in plain copy is named by its layout until its heading is typed. */
export const SLIDE_LAYOUTS: readonly SlideLayout[] = LAYOUTS.map((layout) => ({
  ...layout,
  make: (themeId, copy) => {
    const made = layout.make(themeId, copy);
    return copy === "plain" ? boardSlideNamedByLayout(made, layout.name) : made;
  },
}));

let promptWords: ReadonlyArray<readonly [string, string]> | null = null;
/**
 * Each part's placeholder words, as (part name, word), for slides saved before placeholders were
 * marked. Words with no lowercase letter ("01", "00%", "AB") could as well be someone's own.
 */
export const slideLayoutPromptWords = (): ReadonlyArray<readonly [string, string]> => {
  if (promptWords !== null) return promptWords;
  const found = new Map<string, readonly [string, string]>();
  for (const layout of LAYOUTS) {
    for (const line of layout.make(undefined, "plain").split("\n")) {
      const name = /^<\w+ data-tj-name="([^"]+)"/.exec(line)?.[1];
      if (name === undefined) continue;
      for (const [, word] of line.matchAll(/data-tj-prompt="([^"]*)"/g)) {
        if (/[a-z]/.test(word!)) found.set(`${name}\n${word}`, [name, word!]);
      }
    }
  }
  promptWords = [...found.values()];
  return promptWords;
};

const layoutById = (layoutId: string): SlideLayout =>
  SLIDE_LAYOUTS.find((layout) => layout.id === layoutId) ?? SLIDE_LAYOUTS[0]!;

/** A new slide from the layout with this id (the first layout when none has it), in this theme. */
export const slideLayoutPage = (
  layoutId: string,
  themeId?: string,
  copy: SlideLayoutCopy = "sample",
): string => layoutById(layoutId).make(themeId, copy);

/** The slide a plain "New slide" adds: a title to start a deck, then a title and body. */
export const slideDefaultPage = (deckLength: number, themeId: string | undefined): string =>
  layoutById(deckLength === 0 ? "title" : "title-body").make(themeId, "plain");

export interface SlideStarterDeck {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly layouts: readonly string[];
  readonly copy: SlideLayoutCopy;
}

/** Decks a new set of slides can start from, each a run of layouts. */
export const SLIDE_STARTER_DECKS: readonly SlideStarterDeck[] = [
  {
    id: "blank",
    name: "Blank deck",
    description: "A title slide",
    layouts: ["title"],
    copy: "plain",
  },
  {
    id: "review",
    name: "Product review",
    description: "Six slides: results, numbers, a timeline",
    layouts: ["title", "title-body", "three-numbers", "bar-chart", "timeline", "next-steps"],
    copy: "sample",
  },
  {
    id: "workshop",
    name: "Workshop",
    description: "Five slides: sections, ideas, a choice",
    layouts: ["title", "section", "sticky-wall", "comparison", "thank-you"],
    copy: "sample",
  },
];

/** The pages of a starter deck, in order, in this theme. */
export const slideStarterPages = (deck: SlideStarterDeck, themeId?: string): string[] =>
  deck.layouts.map((layoutId) => layoutById(layoutId).make(themeId, deck.copy));
