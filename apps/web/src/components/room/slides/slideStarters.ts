import type { RoomChart } from "@t3tools/shared/roomSlideChart";
import type { RoomTable } from "@t3tools/shared/roomSlideTable";
import { roomSlidePlayElement, roomSlidePlaySettingsOf } from "@t3tools/shared/roomSlidePlay";

import { slideCharts, slideTables } from "./slideBlocks.logic";
import {
  SLIDE_STARTER_DECKS,
  type SlideStarterDeck,
  slideLayoutPage,
  slideStarterPages,
} from "./slideLayouts";

/** A deck a new set of slides can start from. */
export interface SlideStarter {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Its pages in order, in this theme. */
  readonly pages: (themeId?: string) => ReadonlyArray<string>;
  /** Its first page alone, for a thumbnail. */
  readonly cover: (themeId?: string) => string;
}

/** A named element's texts in order, as its sample copy has them; a string for one. */
type SlideText = Readonly<Record<string, string | ReadonlyArray<string>>>;

/** One slide of a starter: a layout with its sample words swapped for these. */
interface StarterSlide {
  readonly layout: string;
  readonly text: SlideText;
  /** Elements taken out, by name, for a table or chart to take their place. */
  readonly drop?: ReadonlyArray<string>;
  /** Elements added on top, such as a table or a chart. */
  readonly add?: ReadonlyArray<string>;
  /** Next steps start with none done. */
  readonly undone?: true;
}

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (text: string) => escapeText(text).replace(/"/g, "&quot;");

/** Where element `name` is in `page`: its open tag's start and end, and its close tag's. */
function elementAt(page: string, name: string) {
  const at = page.indexOf(` data-tj-name="${name}"`);
  if (at === -1) return null;
  const start = page.lastIndexOf("<", at);
  const tag = /^<([a-z0-9]+)/i.exec(page.slice(start))?.[1];
  const openEnd = page.indexOf(">", at) + 1;
  if (tag === undefined || openEnd === 0) return null;
  const tags = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  tags.lastIndex = openEnd;
  let depth = 1;
  for (let found = tags.exec(page); found !== null; found = tags.exec(page)) {
    depth += found[1] === "/" ? -1 : 1;
    if (depth === 0) return { start, openEnd, closeStart: found.index, end: tags.lastIndex };
  }
  return null;
}

/**
 * `page` with each named element's texts swapped, in order, for the starter's words. A starter
 * that names an element the layout lacks, or gives it the wrong number of texts, is a mistake in
 * this file, which the starters' test catches.
 */
function slideWithText(page: string, slide: StarterSlide): string {
  let next = page;
  for (const [name, wanted] of Object.entries(slide.text)) {
    const texts = typeof wanted === "string" ? [wanted] : wanted;
    const found = elementAt(next, name);
    if (found === null) throw new Error(`Layout ${slide.layout} has no element ${name}.`);
    const parts = next.slice(found.openEnd, found.closeStart).split(/(<[^>]*>)/);
    let used = 0;
    const inner = parts
      .map((part) => {
        if (part.startsWith("<") || part.trim() === "") return part;
        const text = texts[used++];
        if (text === undefined) throw new Error(`${slide.layout} ${name} needs more texts.`);
        return escapeText(text);
      })
      .join("");
    if (used !== texts.length) throw new Error(`${slide.layout} ${name} has ${used} texts.`);
    next = next.slice(0, found.openEnd) + inner + next.slice(found.closeStart);
  }
  for (const name of slide.drop ?? []) {
    const found = elementAt(next, name);
    if (found === null) throw new Error(`Layout ${slide.layout} has no element ${name}.`);
    next = next.slice(0, found.start) + next.slice(found.end).replace(/^\n/, "");
  }
  if (slide.add !== undefined) {
    next = next.replace("</section>", `${slide.add.join("\n")}\n</section>`);
  }
  if (slide.undone === true) next = next.replaceAll('class="tj-box tj-on"', 'class="tj-box"');
  const named =
    slide.text.Title ??
    slide.text.Statement ??
    slide.text.Caption ??
    slide.text.Quote ??
    slide.text.Number;
  const title = typeof named === "string" ? named : named?.join(" ");
  return title === undefined
    ? next
    : next.replace(/<title>[^<]*<\/title>/, `<title>${escapeText(title)}</title>`);
}

/** A table across the slide under its title, where a title-and-body layout's body was. */
function tableBlock(cells: ReadonlyArray<ReadonlyArray<string>>, widths: ReadonlyArray<number>) {
  const table: RoomTable = {
    cells,
    header: true,
    fill: "none",
    stripes: false,
    lines: true,
    size: 30,
    widths,
    aligns: [],
  };
  return slideTables
    .html(table)
    .replace(/left:0px;top:0px;width:\d+px/, "left:128px;top:432px;width:1664px");
}

/** A chart under its title, where a title-and-body layout's body was. */
function chartBlock(chart: RoomChart) {
  const width = 1664;
  const height = 520;
  return `<div data-tj-name="Chart" data-tj-chart="${escapeAttr(slideCharts.attr(chart))}" style="position:absolute;left:128px;top:420px;width:${width}px;height:${height}px;margin:0">${slideCharts.svg(chart, width, height)}</div>`;
}

/** A Connect tile: drag from its dot to another tile's while presenting. */
function connectTile(id: string, place: string, attrs: Readonly<Record<string, string>>) {
  const settings = roomSlidePlaySettingsOf((name) =>
    name === "data-tj-play" ? "connect" : (attrs[name] ?? null),
  );
  return settings === null
    ? ""
    : roomSlidePlayElement(settings, id, `position:absolute;${place}`, "Tile");
}

const PITCH: ReadonlyArray<StarterSlide> = [
  {
    layout: "title",
    text: {
      Label: "Seed round · 2027",
      Title: "Fieldnote",
      Subtitle: "Shared notes for site teams, written while the work happens.",
      Footer: ["Ana Ortiz, Founder", "ana@example.com"],
    },
  },
  {
    layout: "title-body",
    text: {
      Label: "The problem",
      Title: "Site teams lose a day a week to paperwork",
      Body: [
        "Notes live in phones, notebooks and group chats.",
        "Reports get written at night, from memory.",
        "The office hears about problems days late.",
      ],
    },
  },
  {
    layout: "two-columns",
    text: {
      Label: "Our answer",
      Title: "Notes that write the report",
      "Column 1": [
        "Today",
        "Notes everywhere",
        "Photos in one app, measurements in another, the report typed up after hours.",
      ],
      "Column 2": [
        "With Fieldnote",
        "One shared note",
        "Everyone adds to the same note on site. The daily report is ready when they leave.",
      ],
    },
  },
  {
    layout: "picture-caption",
    text: {
      Label: "The product",
      Caption: "One note for the whole site",
      Body: "Photos, voice notes and checklists, sorted by place and time.",
    },
  },
  {
    layout: "three-numbers",
    text: {
      Label: "Market",
      Title: "Who needs this",
      "Number 1": ["1.2M", "site teams in the US and Europe"],
      "Number 2": ["$4.8B", "spent on site reporting software each year"],
      "Number 3": ["12%", "growth a year since 2022"],
    },
  },
  {
    layout: "title-body",
    text: { Label: "Traction", Title: "Weekly active teams, six months in" },
    drop: ["Body"],
    add: [
      chartBlock({
        type: "line",
        title: "Weekly active teams",
        labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
        series: [{ name: "Teams", values: [40, 65, 110, 170, 260, 380] }],
        legend: false,
        values: true,
      }),
    ],
  },
  {
    layout: "team",
    text: {
      Label: "Team",
      Title: "Who is building it",
      "Person 1": ["AO", "Ana Ortiz", "CEO", "Ran site teams for nine years."],
      "Person 2": ["TK", "Tom Kowalski", "CTO", "Built field apps at two startups."],
      "Person 3": ["LS", "Lena Schmidt", "Design", "Designs for gloves and bright sun."],
    },
  },
  {
    layout: "big-number",
    text: {
      Label: "The ask",
      Number: ["$2.5M", "to reach 2,000 paying teams in 18 months"],
      Note: "For four engineers and two people in sales.",
      Before: ["Raised so far", "$400K"],
    },
  },
  {
    layout: "title-body",
    text: { Label: "Join us", Title: "Plug in with us" },
    drop: ["Body"],
    add: [
      connectTile("asktile1", "left:420px;top:440px;width:360px", {
        "data-tj-label": "Your fund",
        "data-tj-before": "Drag the dot to Fieldnote.",
        "data-tj-after": "Plugged in.",
      }),
      connectTile("asktile2", "left:1140px;top:440px;width:360px", {
        "data-tj-label": "Fieldnote",
        "data-tj-port": "left",
        "data-tj-chip": "Open seat",
        "data-tj-chip-after": "Plugged in",
        "data-tj-before": "Room for one more investor.",
        "data-tj-after": "Welcome aboard.",
      }),
    ],
  },
  {
    layout: "thank-you",
    text: {
      Subtitle: "Questions? Write to ana@example.com.",
      Footer: ["Ana Ortiz, Founder", "fieldnote.example.com"],
    },
  },
];

const ROADMAP: ReadonlyArray<StarterSlide> = [
  {
    layout: "title",
    text: {
      Label: "Q3 plan · Mobile team",
      Title: "What we ship this quarter",
      Subtitle: "Three goals, the work behind them, and what could get in the way.",
      Footer: ["Sam Lee, Product lead", "Mobile team"],
    },
  },
  {
    layout: "statement",
    text: {
      Label: "The one goal",
      Statement: "New people reach their first finished task in under five minutes.",
      Footer: ["Nine minutes today", "Source: product analytics"],
    },
  },
  {
    layout: "three-columns",
    text: {
      Label: "Goals",
      Title: "Three goals for the quarter",
      "Column 1": [
        "01",
        "Faster first task",
        "Setup in three screens, starting on a sample project.",
      ],
      "Column 2": [
        "02",
        "Offline lists",
        "Lists and notes work on a plane and sync when back online.",
      ],
      "Column 3": ["03", "Fewer crashes", "Crash-free sessions from 98.1% to 99.5%."],
    },
  },
  {
    layout: "title-body",
    text: { Label: "Roadmap", Title: "July to September" },
    drop: ["Body"],
    add: [
      tableBlock(
        [
          ["Work", "July", "August", "September", "Owner"],
          ["Three-screen setup", "Design", "Build", "Ship", "Sam"],
          ["Sample project", "Write", "Build", "Ship", "Rita"],
          ["Offline lists", "Research", "Build", "Beta", "Omar"],
          ["Crash fixes", "Ongoing", "Ongoing", "Ongoing", "Kim"],
        ],
        [32, 17, 17, 17, 17],
      ),
    ],
  },
  {
    layout: "timeline",
    text: {
      Label: "Milestones",
      Title: "Dates we hold ourselves to",
      "Step 1": ["14 Jul", "Setup designs done", "Tested with eight new customers."],
      "Step 2": ["11 Aug", "Offline beta", "For 200 people who asked for it."],
      "Step 3": ["8 Sep", "New setup for everyone", "The old setup is switched off."],
      "Step 4": ["30 Sep", "Quarter review", "What shipped and what moved."],
    },
  },
  {
    layout: "title-body",
    text: {
      Label: "Risks",
      Title: "What could slow us down",
      Body: [
        "Offline sync needs a server change the platform team owns.",
        "Two engineers are on leave in August.",
        "App store review can add a week to each release.",
      ],
    },
  },
  {
    layout: "next-steps",
    undone: true,
    text: {
      Label: "Next steps",
      Title: "This week",
      "Step 1": ["Agree the three goals with leadership", "Sam · Fri"],
      "Step 2": ["Book eight setup tests", "Rita · Tue"],
      "Step 3": ["Ask the platform team about sync", "Omar · Wed"],
      "Step 4": ["Set up the crash dashboard", "Kim · Thu"],
    },
  },
];

const KICKOFF: ReadonlyArray<StarterSlide> = [
  {
    layout: "title",
    text: {
      Label: "Kickoff · 3 March",
      Title: "Help center redesign",
      Subtitle: "Why we are doing it, what done looks like, and how we will work.",
      Footer: ["Kai Nakamura, Project lead", "Support and design"],
    },
  },
  {
    layout: "title-body",
    text: {
      Label: "Why now",
      Title: "People can't find answers, so they write to us",
      Body: [
        "Four in ten tickets ask something the help center already answers.",
        "Search finds the right article one time in three.",
        "Most articles were last checked two years ago.",
      ],
    },
  },
  {
    layout: "three-numbers",
    text: {
      Label: "What done looks like",
      Title: "How we will know it worked",
      "Number 1": ["−30%", "tickets the help center already answers"],
      "Number 2": ["2 in 3", "searches end on the right article"],
      "Number 3": ["100%", "articles checked in the last six months"],
    },
  },
  {
    layout: "two-columns",
    text: {
      Label: "Scope",
      Title: "In and out",
      "Column 1": [
        "In",
        "Search, articles, menu",
        "New search, the top 50 articles rewritten, a simpler menu.",
      ],
      "Column 2": [
        "Out",
        "Chat and the ticket form",
        "Both stay as they are. We look at them next quarter.",
      ],
    },
  },
  {
    layout: "team",
    text: {
      Label: "Team",
      Title: "Who is on it",
      "Person 1": ["KN", "Kai Nakamura", "Project lead", "Keeps the plan and the decisions."],
      "Person 2": ["RB", "Rosa Bianchi", "Design", "Search and the menu."],
      "Person 3": ["DO", "David Okafor", "Support", "Rewrites the top 50 articles."],
    },
  },
  {
    layout: "timeline",
    text: {
      Label: "Timeline",
      Title: "Twelve weeks",
      "Step 1": ["Week 1", "Kickoff", "Goals, scope and team agreed."],
      "Step 2": ["Week 4", "Search prototype", "Tested with ten customers."],
      "Step 3": ["Week 8", "Articles rewritten", "Top 50, checked by support."],
      "Step 4": ["Week 12", "Launch", "The new help center for everyone."],
    },
  },
  {
    layout: "three-columns",
    text: {
      Label: "How we work",
      Title: "Ways of working",
      "Column 1": ["01", "Weekly check-in", "Thursdays at 10, thirty minutes, on this board."],
      "Column 2": ["02", "Decisions in writing", "Each decision gets a note: what, who and why."],
      "Column 3": ["03", "Ask early", "Stuck for a day? Say so in #help-center."],
    },
  },
  {
    layout: "next-steps",
    undone: true,
    text: {
      Label: "Next steps",
      Title: "This week",
      "Step 1": ["Share the goals with support leads", "Kai · Mon"],
      "Step 2": ["List the top 50 articles by tickets", "David · Tue"],
      "Step 3": ["Book customer tests for week 4", "Rosa · Wed"],
      "Step 4": ["Set up the project board", "Kai · Wed"],
    },
  },
];

const RESEARCH: ReadonlyArray<StarterSlide> = [
  {
    layout: "title",
    text: {
      Label: "Research readout · May",
      Title: "How small teams plan their week",
      Subtitle: "What 18 interviews told us, and what it means for planning.",
      Footer: ["Noor Haddad, Researcher", "Planning team"],
    },
  },
  {
    layout: "three-numbers",
    text: {
      Label: "Who we talked to",
      Title: "18 interviews in two weeks",
      "Number 1": ["18", "people who plan work for a team"],
      "Number 2": ["2–15", "people on their teams"],
      "Number 3": ["6", "kinds of business, from agencies to clinics"],
    },
  },
  {
    layout: "sticky-wall",
    text: {
      Label: "What we heard",
      Title: "In their words",
      "Note 1": "Monday morning is for planning, every week",
      "Note 2": "The plan lives in my head",
      "Note 3": "I copy tasks from chat into a list",
      "Note 4": "Nobody looks at the plan after Tuesday",
      "Note 5": "I want to see who has too much",
      "Note 6": "Work that repeats gets forgotten",
      "Note 7": "Our calendar and our list never match",
      "Note 8": "I plan on paper, then type it up",
    },
  },
  {
    layout: "quote",
    text: {
      Quote: "By Wednesday the plan is out of date, so we stop looking at it.",
      Person: ["JM", "Jamie Morales", "Office manager at a 12-person clinic"],
    },
  },
  {
    layout: "three-columns",
    text: {
      Label: "What it means",
      Title: "Three findings",
      "Column 1": [
        "01",
        "Planning is a habit",
        "Most teams plan on Monday. Make that hour easier.",
      ],
      "Column 2": ["02", "Plans go stale fast", "People need to update the plan as things change."],
      "Column 3": [
        "03",
        "Workload is hidden",
        "Leads can't see who has too much until someone says so.",
      ],
    },
  },
  {
    layout: "statement",
    text: {
      Label: "So what",
      Statement: "Make the Monday plan easy to keep up to date, and show who has too much.",
      Footer: ["18 interviews, April and May", "Notes on the research board"],
    },
  },
  {
    layout: "next-steps",
    undone: true,
    text: {
      Label: "What next",
      Title: "What we do next",
      "Step 1": ["Sketch a weekly plan view", "Noor · 2 Jun"],
      "Step 2": ["Test it with six teams from the study", "Noor · 16 Jun"],
      "Step 3": ["Size a workload view with engineering", "Ali · 9 Jun"],
      "Step 4": ["Share these findings with sales", "Noor · 30 May"],
    },
  },
  {
    layout: "thank-you",
    text: {
      Subtitle: "Questions, or a team we should talk to? Leave a note on the board.",
      Footer: ["Noor Haddad, Researcher", "noor@example.com"],
    },
  },
];

const UPDATE: ReadonlyArray<StarterSlide> = [
  {
    layout: "title",
    text: {
      Label: "All-hands · June",
      Title: "Platform team update",
      Subtitle: "What we shipped, how it went, and what comes next.",
      Footer: ["Priya Raman, Engineering manager", "Platform team"],
    },
  },
  {
    layout: "three-columns",
    text: {
      Label: "Highlights",
      Title: "Shipped this month",
      "Column 1": ["01", "Faster boards", "Boards open in under a second for most people."],
      "Column 2": ["02", "Single sign-on", "Teams on Okta and Google sign in with one click."],
      "Column 3": ["03", "Status page", "Outages and fixes posted as they happen."],
    },
  },
  {
    layout: "title-body",
    text: { Label: "Numbers", Title: "Time to open a board" },
    drop: ["Body"],
    add: [
      chartBlock({
        type: "bar",
        title: "Seconds to open a board",
        labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
        series: [{ name: "Seconds", values: [2.1, 1.9, 1.6, 1.2, 0.9, 0.8] }],
        legend: false,
        values: true,
      }),
    ],
  },
  {
    layout: "quote",
    text: {
      Quote: "Single sign-on took ten minutes to set up. We had blocked out an afternoon.",
      Person: ["RK", "Rachel Kim", "IT lead at a design agency"],
    },
  },
  {
    layout: "team",
    text: {
      Label: "Welcome",
      Title: "New on the team",
      "Person 1": ["BA", "Ben Adeyemi", "Engineer", "Joins from the payments team."],
      "Person 2": ["CV", "Clara Vidal", "Engineer", "Built the status page in her first month."],
      "Person 3": ["HS", "Hugo Santos", "Designer", "The first designer on platform."],
    },
  },
  {
    layout: "timeline",
    text: {
      Label: "What's next",
      Title: "The next four months",
      "Step 1": ["July", "Audit log", "See who changed what, and when."],
      "Step 2": ["August", "Data export", "Download a whole workspace."],
      "Step 3": ["September", "EU hosting", "Keep data in the EU."],
      "Step 4": ["October", "Planning", "Goals for the next half."],
    },
  },
  {
    layout: "thank-you",
    text: {
      Subtitle: "Questions? Ask in #platform or leave a note on the board.",
      Footer: ["Priya Raman", "Platform team"],
    },
  },
];

const LAUNCH: ReadonlyArray<StarterSlide> = [
  {
    layout: "title",
    text: {
      Label: "Launch plan · September",
      Title: "Recurring tasks",
      Subtitle: "What we are launching, who it is for, and who does what on the day.",
      Footer: ["Elena Petrova, Product marketing", "Launch team"],
    },
  },
  {
    layout: "title-picture",
    text: {
      Label: "What we launch",
      Title: "Tasks that come back on their own",
      Subtitle: "Set a task to repeat daily, weekly or monthly. It comes back when it is due.",
      Byline: "On every plan from 16 September",
    },
  },
  {
    layout: "two-columns",
    text: {
      Label: "Who it is for",
      Title: "Two kinds of team",
      "Column 1": [
        "Operations teams",
        "Weekly checklists",
        "Restocking, reports and reviews that happen every week.",
      ],
      "Column 2": [
        "Small offices",
        "Monthly chores",
        "Invoices, payroll and renewals that are easy to forget.",
      ],
    },
  },
  {
    layout: "three-numbers",
    text: {
      Label: "Goals",
      Title: "Success, 30 days after launch",
      "Number 1": ["20%", "of active teams set up a recurring task"],
      "Number 2": ["500", "sign-ups from the launch email"],
      "Number 3": ["−15%", "overdue tasks for teams that use it"],
    },
  },
  {
    layout: "title-body",
    text: { Label: "Launch weeks", Title: "Who does what, and when" },
    drop: ["Body"],
    add: [
      tableBlock(
        [
          ["When", "What", "Owner"],
          ["2 Sep", "Help article and video", "Marco"],
          ["9 Sep", "Email to beta users", "Elena"],
          ["16 Sep", "Launch: in-app banner, blog post, email", "Elena"],
          ["17 Sep", "Social posts and a community thread", "Aisha"],
          ["23 Sep", "First look at the numbers", "Marco"],
        ],
        [18, 62, 20],
      ),
    ],
  },
  {
    layout: "title-body",
    text: {
      Label: "Risks",
      Title: "What could go wrong",
      Body: [
        "Reminder emails could feel like spam, so we send one a day at most.",
        "Time zones can make a task repeat on the wrong day.",
        "Support needs the help article a week before launch.",
      ],
    },
  },
  {
    layout: "next-steps",
    undone: true,
    text: {
      Label: "Checklist",
      Title: "Before launch day",
      "Step 1": ["Final words for the in-app banner", "Elena · 5 Sep"],
      "Step 2": ["Record the how-to video", "Marco · 6 Sep"],
      "Step 3": ["Brief support on common questions", "Aisha · 10 Sep"],
      "Step 4": ["Turn the feature on for everyone", "Engineering · 16 Sep"],
    },
  },
  {
    layout: "thank-you",
    text: {
      Subtitle: "Questions about the launch? Ask in #launch-recurring.",
      Footer: ["Elena Petrova", "elena@example.com"],
    },
  },
];

const pageOf = (slide: StarterSlide, themeId: string | undefined) =>
  slideWithText(slideLayoutPage(slide.layout, themeId), slide);

const starter = (
  id: string,
  name: string,
  description: string,
  slides: ReadonlyArray<StarterSlide>,
): SlideStarter => ({
  id,
  name,
  description,
  pages: (themeId) => slides.map((slide) => pageOf(slide, themeId)),
  cover: (themeId) => pageOf(slides[0]!, themeId),
});

/** An original deck's own first slide, where the layout's sample words tell another deck's story. */
const OPENINGS: Readonly<Record<string, SlideText>> = {
  workshop: {
    Label: "Workshop · April",
    Title: "Where should invites go?",
    Subtitle: "Read what new teams told us, sort the ideas together, then choose one way forward.",
    Footer: ["Maya Chen, Facilitator", "Onboarding team"],
  },
};

const opened = (deck: SlideStarterDeck, page: string) => {
  const text = OPENINGS[deck.id];
  return text === undefined ? page : slideWithText(page, { layout: deck.layouts[0] ?? "", text });
};

/** Every starter, the original three first. Each is built only from layouts, so themes restyle it. */
export const SLIDE_STARTERS: ReadonlyArray<SlideStarter> = [
  ...SLIDE_STARTER_DECKS.map((deck) => ({
    id: deck.id,
    name: deck.name,
    description: deck.description,
    pages: (themeId?: string) =>
      slideStarterPages(deck, themeId).map((page, index) =>
        index === 0 ? opened(deck, page) : page,
      ),
    cover: (themeId?: string) =>
      opened(deck, slideLayoutPage(deck.layouts[0] ?? "title", themeId, deck.copy)),
  })),
  starter("pitch", "Pitch deck", "Ten slides: problem, product, market, traction, ask", PITCH),
  starter("roadmap", "Quarterly plan", "Seven slides: goals, a roadmap table, risks", ROADMAP),
  starter("kickoff", "Project kickoff", "Eight slides: why, scope, team, timeline", KICKOFF),
  starter(
    "research",
    "Research readout",
    "Eight slides: who we asked, what we heard, what next",
    RESEARCH,
  ),
  starter(
    "update",
    "Team update",
    "Seven slides: highlights, numbers, people, what's next",
    UPDATE,
  ),
  starter("launch", "Launch plan", "Eight slides: who it's for, goals, a launch table", LAUNCH),
];
