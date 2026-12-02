import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import {
  GuestId,
  type RoomPoll,
  type RoomPresenting,
  type RoomQuestion,
  type RoomStroke,
} from "@t3tools/contracts";

import { NO_AUDIENCE } from "../../../guest/presentAudience";
import type { DrawSend } from "./presentDraw.logic";
import type { PresentAnswer } from "./slidePresent.logic";
import { slidePollHtml, slidePollsOf } from "./slidePoll.logic";
import { SlidePresent, type SlidePresentLive } from "./SlidePresent";

const slide = (title: string, children = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="tinkjam" content="slide">
<title>${title}</title>
<style>body{margin:0}section{position:relative;width:1920px;height:1080px;background:#fff}section>*{position:absolute;margin:0}</style>
</head>
<body>
<section>
<h1 style="left:100px;top:100px">${title}</h1>
${children}
</section>
</body>
</html>`;

const SLIDES = [
  { id: "a", body: slide("A") },
  { id: "b", body: slide("B") },
];

/** The slide each stage in `root` shows: the frame that is visible. */
const showing = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>("[data-slide-stage]")].map(
    (stage) =>
      [...stage.querySelectorAll<HTMLIFrameElement>(":scope > iframe[data-slide-frame]")].find(
        (frame) => frame.style.visibility === "visible",
      )?.dataset.slideFrame,
  );

const strokes = () => document.querySelectorAll("[data-slide-stroke]").length;

/** A pen stroke across the slide from `[x, y]` to `[toX, toY]`, in parts of the slide. */
function drawAcross(from: readonly [number, number], to: readonly [number, number]) {
  const layer = document.querySelector<HTMLElement>("[data-slide-ink-input]")!;
  const ink = document.querySelector<SVGSVGElement>("[data-slide-ink]")!.getBoundingClientRect();
  const at = (x: number, y: number) => ({
    clientX: ink.left + x * ink.width,
    clientY: ink.top + y * ink.height,
  });
  const send = (type: string, x: number, y: number) =>
    layer.dispatchEvent(
      new PointerEvent(type, { pointerId: 7, button: 0, bubbles: true, ...at(x, y) }),
    );
  send("pointerdown", ...from);
  for (let step = 1; step <= 4; step++) {
    send(
      "pointermove",
      from[0] + ((to[0] - from[0]) * step) / 4,
      from[1] + ((to[1] - from[1]) * step) / 4,
    );
  }
  send("pointerup", ...to);
  layer.dispatchEvent(new MouseEvent("click", { button: 0, bubbles: true, ...at(...to) }));
}

const ada = (slideId: string): RoomPresenting => ({
  deckId: "deck",
  guestId: GuestId.make("ada"),
  slideId,
  step: 0,
  followers: 1,
});

function liveWith(show: RoomPresenting | null, extra: Partial<SlidePresentLive>) {
  return {
    show,
    me: GuestId.make("me"),
    canPresent: true,
    follow: false,
    nameOf: (guestId: GuestId) => (guestId === "ada" ? "Ada" : "Bea"),
    stream: "page",
    reaction: null,
    present: async () => "ok" as const,
    stop: () => {},
    leave: () => {},
    following: () => {},
    react: () => 0,
    ...extra,
  } satisfies SlidePresentLive;
}

describe("Present's pen", () => {
  it("draws over the slide instead of moving on, keeps each slide's drawing, and clears it", async () => {
    const onShow = vi.fn();
    await using _screen = await render(
      <SlidePresent
        slides={SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        onShow={onShow}
        onClose={() => {}}
      />,
    );
    const view = page.getByRole("dialog", { name: "Presenting Pitch" });
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["a"]));
    await userEvent.keyboard("d");
    await expect.element(view.getByRole("toolbar", { name: "Pen" })).toBeVisible();
    drawAcross([0.2, 0.2], [0.6, 0.5]);
    await vi.waitFor(() => expect(strokes()).toBe(1));
    expect(onShow).not.toHaveBeenCalled();
    expect(showing(view.element())).toEqual(["a"]);

    // The keys still move between slides; each slide keeps its own drawing.
    await userEvent.keyboard("{ArrowRight}");
    await vi.waitFor(() => expect(showing(view.element())).toEqual(["b"]));
    expect(strokes()).toBe(0);
    await userEvent.keyboard("{ArrowLeft}");
    await vi.waitFor(() => expect(strokes()).toBe(1));

    await view.getByRole("button", { name: "Eraser" }).click();
    drawAcross([0.4, 0.35], [0.4, 0.36]);
    await vi.waitFor(() => expect(strokes()).toBe(0));
    await view.getByRole("button", { name: "Highlighter" }).click();
    drawAcross([0.1, 0.8], [0.9, 0.8]);
    await vi.waitFor(() => expect(strokes()).toBe(1));
    await view.getByRole("button", { name: "Clear" }).click();
    await vi.waitFor(() => expect(strokes()).toBe(0));

    // Esc puts the pen down first; a click moves on again.
    await userEvent.keyboard("{Escape}");
    await expect.element(view.getByRole("toolbar", { name: "Pen" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-slide-ink-input]")).toBeNull();
  });

  it("sends the presenter's strokes as they are drawn, and shows a follower the presenter's", async () => {
    const draw = vi.fn(async (_request: DrawSend) => "ok" as const);
    const drawn = vi.fn();
    const presenting = (
      <SlidePresent
        slides={SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(null, { draw, drawn })}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    {
      await using _screen = await render(presenting);
      await page.getByRole("button", { name: "Pen" }).click();
      drawAcross([0.1, 0.1], [0.5, 0.5]);
      await vi.waitFor(() =>
        expect(draw).toHaveBeenCalledWith(
          expect.objectContaining({ type: "draw", slideId: "a", ink: "red", pen: "thin" }),
        ),
      );
      expect(drawn).toHaveBeenCalledWith("a", [
        expect.objectContaining({ ink: "red", pen: "thin" }),
      ]);
      const kept: RoomStroke = drawn.mock.calls[0]![1][0];
      await vi.waitFor(() =>
        expect(
          draw.mock.calls.flatMap(([request]) => (request.type === "draw" ? request.points : [])),
        ).toEqual(kept.points),
      );
    }

    const theirs: RoomStroke = { id: "x", ink: "blue", pen: "thick", points: [100, 100, 900, 500] };
    await using _following = await render(
      <SlidePresent
        slides={SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(ada("a"), { drawings: new Map([["a", [theirs]]]) })}
        onShow={() => {}}
        onClose={() => {}}
      />,
    );
    await expect.element(page.getByText("Following Ada")).toBeInTheDocument();
    await vi.waitFor(() => expect(strokes()).toBe(1));
    expect(page.getByRole("button", { name: "Pen" }).query()).toBeNull();
    await userEvent.keyboard("d");
    expect(document.querySelector("[data-slide-ink-input]")).toBeNull();
  });
});

/** Present asks for full screen, and a window in full screen cannot be resized. */
const leaveFullScreen = () =>
  document.fullscreenElement === null ? Promise.resolve() : document.exitFullscreen();

const POLL = slidePollHtml({ id: "p1", question: "Lunch?", options: ["Pizza", "Soup", "Salad"] });
const POLL_SLIDES = [
  { id: "a", body: slide("A", POLL) },
  { id: "b", body: slide("B") },
];
const pollState = (extra: Partial<RoomPoll> = {}): RoomPoll => ({
  slideId: "a",
  pollId: "p1",
  options: 3,
  shown: false,
  closed: false,
  votes: 0,
  ...extra,
});

describe("Present's polls", () => {
  it("opens the slide's poll for the presenter, fills its bars, and keeps the results at the end", async () => {
    const poll = vi.fn(async (_poll: unknown) => "ok" as const);
    const onKeepResults = vi.fn();
    const onClose = vi.fn();
    const presenting = (polls: ReadonlyArray<RoomPoll>) => (
      <SlidePresent
        slides={POLL_SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(null, { poll, audience: { ...NO_AUDIENCE, polls } })}
        onShow={() => {}}
        onClose={onClose}
        onKeepResults={onKeepResults}
      />
    );
    await using screen = await render(presenting([]));
    await vi.waitFor(() =>
      expect(poll).toHaveBeenCalledWith({
        slideId: "a",
        pollId: "p1",
        options: 3,
        shown: false,
        closed: false,
      }),
    );
    await screen.rerender(presenting([pollState({ votes: 4, counts: [1, 3, 0] })]));
    const host = page.getByRole("region", { name: "Poll: Lunch?" });
    await expect.element(host.getByText("4 votes")).toBeInTheDocument();
    await expect.element(host.getByText("75% · 3")).toBeInTheDocument();
    await host.getByRole("button", { name: "Show results" }).click();
    expect(poll).toHaveBeenLastCalledWith(expect.objectContaining({ shown: true, closed: false }));
    await host.getByRole("button", { name: "Close voting" }).click();
    expect(poll).toHaveBeenLastCalledWith(expect.objectContaining({ shown: false, closed: true }));
    expect(poll).toHaveBeenCalledTimes(3);

    await userEvent.keyboard("{Escape}");
    const sheet = page.getByRole("dialog", { name: "End the presentation" });
    await sheet.getByRole("switch").click();
    await sheet.getByRole("button", { name: "End presentation" }).click();
    expect(onClose).toHaveBeenCalled();
    expect(onKeepResults).toHaveBeenCalledTimes(1);
    const [slideId, body] = onKeepResults.mock.calls[0]!;
    expect(slideId).toBe("a");
    expect(slidePollsOf(body)[0]?.results).toEqual([1, 3, 0]);
  });

  it("opens the poll of the slide it starts on once the board takes this page as presenter, and again after a refusal", async () => {
    const answers: Array<(answer: "ok") => void> = [];
    const present = vi.fn(() => new Promise<"ok">((resolve) => answers.push(resolve)));
    const poll = vi.fn(async (_poll: unknown): Promise<PresentAnswer> => "not_presenting");
    await using _screen = await render(
      <SlidePresent
        slides={POLL_SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(null, { present, poll })}
        onShow={() => {}}
        onClose={() => {}}
      />,
    );
    await vi.waitFor(() => expect(present).toHaveBeenCalledTimes(1));
    expect(poll).not.toHaveBeenCalled();
    answers[0]!("ok");
    await vi.waitFor(() => expect(poll).toHaveBeenCalledTimes(1));
    // The board had lost this page as presenter: it presents again, then opens the poll again.
    await vi.waitFor(() => expect(present).toHaveBeenCalledTimes(2));
    expect(poll).toHaveBeenCalledTimes(1);
    poll.mockImplementation(async () => "ok");
    answers[1]!("ok");
    await vi.waitFor(() => expect(poll).toHaveBeenCalledTimes(2));
    expect(poll).toHaveBeenLastCalledWith({
      slideId: "a",
      pollId: "p1",
      options: 3,
      shown: false,
      closed: false,
    });
  });

  it("takes its presentation back with its votes when the connection comes back, and says when it ended meanwhile", async () => {
    const present = vi.fn(
      async (_at: unknown, _laser: unknown, _takeOver: boolean, _resume?: true) =>
        "ok" as PresentAnswer,
    );
    const me = { ...ada("a"), guestId: GuestId.make("me") };
    const audience = { ...NO_AUDIENCE, polls: [pollState({ votes: 4, counts: [1, 3, 0] })] };
    const presenting = (stream: string, show: RoomPresenting | null) => (
      <SlidePresent
        slides={POLL_SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={{ ...liveWith(show, { present, audience }), stream }}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    await using screen = await render(presenting("page", null));
    await vi.waitFor(() =>
      expect(present).toHaveBeenCalledWith({ slideId: "a", step: 0 }, null, false),
    );
    await screen.rerender(presenting("page", me));
    await screen.rerender(presenting("page-2", { ...me, away: true }));
    await vi.waitFor(() =>
      expect(present).toHaveBeenLastCalledWith({ slideId: "a", step: 0 }, null, false, true),
    );
    await expect.element(page.getByText("Your connection is back")).toBeInTheDocument();
    await expect
      .element(page.getByRole("region", { name: "Poll: Lunch?" }).getByText("4 votes"))
      .toBeInTheDocument();

    // Down again past the wait: the board has no presentation to give back.
    present.mockImplementation(async () => "ended");
    await screen.rerender(presenting("page-3", null));
    await expect
      .element(page.getByText(/^The presentation ended while your connection was down/))
      .toBeInTheDocument();
    present.mockImplementation(async () => "ok");
    await page.getByRole("button", { name: "Present again" }).click();
    await vi.waitFor(() =>
      expect(present).toHaveBeenLastCalledWith({ slideId: "a", step: 0 }, null, false),
    );
  });

  it("gives a follower large options to tap at 360px wide, one vote they can change, and the results once shown", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await leaveFullScreen();
    await page.viewport(360, 640);
    await using _viewport = {
      [Symbol.asyncDispose]: async () => {
        await leaveFullScreen();
        await page.viewport(viewport.width, viewport.height);
      },
    };
    const deferred = () => {
      let resolve: (answer: "ok" | "failed") => void = () => {};
      const promise = new Promise<"ok" | "failed">((done) => (resolve = done));
      return { promise, resolve };
    };
    let answer = deferred();
    const vote = vi.fn(() => answer.promise);
    const following = (state: RoomPoll) => (
      <SlidePresent
        slides={POLL_SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(ada("a"), { vote, audience: { ...NO_AUDIENCE, polls: [state] } })}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    await using screen = await render(following(pollState()));
    const poll = page.getByRole("region", { name: "Poll: Lunch?" });
    const soup = poll.getByRole("button", { name: /Soup/ });
    await expect.element(soup).toBeVisible();
    for (const option of document.querySelectorAll("[data-present-poll-option]")) {
      const box = option.getBoundingClientRect();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(360);
    }
    await soup.click();
    expect(vote).toHaveBeenCalledWith("a", "p1", 1);
    await expect.element(soup).toHaveAttribute("aria-pressed", "true");
    // Chosen at once, but not said to be a vote until the board took it.
    await expect.element(poll.getByText("Sending your vote…")).toBeInTheDocument();
    answer.resolve("ok");
    await expect.element(poll.getByText(/^You voted/)).toBeInTheDocument();
    answer = deferred();
    await poll.getByRole("button", { name: /Salad/ }).click();
    answer.resolve("failed");
    await expect.element(poll.getByText(/did not go through/)).toBeInTheDocument();
    await expect
      .element(poll.getByRole("button", { name: /Salad/ }))
      .toHaveAttribute("aria-pressed", "false");
    await screen.rerender(
      following(pollState({ mine: 1, votes: 2, shown: true, counts: [1, 1, 0] })),
    );
    await expect.element(poll.getByText("50% · 1").first()).toBeInTheDocument();
    await screen.rerender(following(pollState({ mine: 1, votes: 2, closed: true })));
    await expect.element(poll.getByText("Voting is closed.")).toBeInTheDocument();
    await expect.element(soup).toBeDisabled();
  });
});

const question = (id: string, text: string, extra: Partial<RoomQuestion> = {}): RoomQuestion => ({
  id,
  text,
  by: GuestId.make("bea"),
  votes: 0,
  ...extra,
});

describe("Present for someone following", () => {
  /** Where the slide shows inside the stage: 16:9, as large as fits, in the middle. */
  const slideBox = () => {
    const stage = document.querySelector("[data-slide-stage]")!.getBoundingClientRect();
    const scale = Math.min(stage.width / 1920, stage.height / 1080);
    const width = 1920 * scale;
    const height = 1080 * scale;
    const left = stage.left + (stage.width - width) / 2;
    const top = stage.top + (stage.height - height) / 2;
    return { left, top, right: left + width, bottom: top + height };
  };
  const boxOf = (el: Element | null | undefined) => el?.getBoundingClientRect() ?? null;
  const expectApart = (size: string, parts: Record<string, ReturnType<typeof slideBox> | null>) => {
    const shown = Object.entries(parts).flatMap(([name, box]) =>
      box === null ? [] : [{ name, box }],
    );
    for (const a of shown) {
      expect(a.box.left, `${size}: ${a.name}`).toBeGreaterThanOrEqual(-0.5);
      expect(a.box.right, `${size}: ${a.name}`).toBeLessThanOrEqual(window.innerWidth + 0.5);
      expect(a.box.bottom, `${size}: ${a.name}`).toBeLessThanOrEqual(window.innerHeight + 0.5);
      for (const b of shown) {
        if (a === b) continue;
        const over =
          a.box.left < b.box.right - 0.5 &&
          a.box.right > b.box.left + 0.5 &&
          a.box.top < b.box.bottom - 0.5 &&
          a.box.bottom > b.box.top + 0.5;
        expect(over, `${size}: ${a.name} on ${b.name}`).toBe(false);
      }
    }
  };

  it("lays out the slide, the poll, the question on screen, questions and controls apart at any size", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await using _viewport = {
      [Symbol.asyncDispose]: async () => {
        await leaveFullScreen();
        await page.viewport(viewport.width, viewport.height);
      },
    };
    const audience = {
      ...NO_AUDIENCE,
      polls: [pollState()],
      questions: [
        question("q2", "Who owns pricing, and when do we decide it for the launch?", { votes: 2 }),
        question("q1", "When does it ship?", { asked: true }),
      ],
      onScreen: "q2",
    };
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      const size = `${width}x${height}`;
      await leaveFullScreen();
      await page.viewport(width, height);
      await using _screen = await render(
        <SlidePresent
          slides={POLL_SLIDES}
          slideId="a"
          title="Pitch"
          timeScale={0}
          live={liveWith(ada("a"), { vote: async () => "ok", audience })}
          onShow={() => {}}
          onClose={() => {}}
        />,
      );
      const poll = page.getByRole("region", { name: "Poll: Lunch?" });
      await expect.element(poll).toBeVisible();
      const ask = page.getByRole("button", { name: "Questions (2)" });
      const controls = () =>
        boxOf(document.querySelector("[role='toolbar'][aria-label='Presenting']"));
      const common = () => ({
        slide: slideBox(),
        live: boxOf(document.querySelector("[data-slide-present-live]")),
        onScreen: boxOf(document.querySelector("[data-present-question-on-screen]")),
        controls: controls(),
      });
      expect(common().onScreen, size).not.toBeNull();
      expectApart(size, {
        ...common(),
        poll: boxOf(document.querySelector("[data-present-poll-vote]")),
        ask: boxOf(ask.element()),
      });

      await ask.click();
      const panel = page.getByRole("dialog", { name: "Ask a question" });
      await expect.element(panel).toBeVisible();
      expectApart(size, {
        ...common(),
        questions: boxOf(document.querySelector("[data-present-questions-ask]")),
        pollButton: boxOf(page.getByRole("button", { name: "Poll", exact: true }).element()),
      });

      await page.getByRole("button", { name: "Poll", exact: true }).click();
      await expect.element(poll).toBeVisible();
      await poll.getByRole("button", { name: "Hide poll" }).click();
      expectApart(size, {
        ...common(),
        pollButton: boxOf(page.getByRole("button", { name: "Poll", exact: true }).element()),
        ask: boxOf(ask.element()),
      });
    }
  });
});

describe("Present's questions", () => {
  it("lets a follower ask and upvote, with room for a finger at 360px wide", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await leaveFullScreen();
    await page.viewport(360, 640);
    await using _viewport = {
      [Symbol.asyncDispose]: async () => {
        await leaveFullScreen();
        await page.viewport(viewport.width, viewport.height);
      },
    };
    const ask = vi.fn(async (_text: string) => "ok" as const);
    const upvote = vi.fn();
    const questions = [
      question("q2", "Is it free?", { by: null, votes: 2 }),
      question("q1", "When does it ship?", { asked: true }),
    ];
    await using _screen = await render(
      <SlidePresent
        slides={SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(ada("a"), { ask, upvote, audience: { ...NO_AUDIENCE, questions } })}
        onShow={() => {}}
        onClose={() => {}}
      />,
    );
    await page.getByRole("button", { name: "Questions (2)" }).click();
    const box = page.getByRole("dialog", { name: "Ask a question" });
    await expect.element(box.getByText("Guest")).toBeInTheDocument();
    await expect.element(box.getByText("You")).toBeInTheDocument();
    await box.getByRole("textbox", { name: "Your question" }).fill("  Can we try it?  ");
    await box.getByRole("button", { name: "Send" }).click();
    expect(ask).toHaveBeenCalledWith("Can we try it?");
    await expect.element(box.getByText("Sent to the presenter.")).toBeInTheDocument();
    await expect.element(box.getByRole("textbox", { name: "Your question" })).toHaveValue("");

    for (const button of document.querySelectorAll("[data-present-upvote]")) {
      const place = button.getBoundingClientRect();
      expect(place.height).toBeGreaterThanOrEqual(44);
      expect(place.width).toBeGreaterThanOrEqual(44);
      expect(place.right).toBeLessThanOrEqual(360);
    }
    await box.getByRole("button", { name: "Upvote: Is it free?" }).click();
    expect(upvote).toHaveBeenCalledWith("q2", true);
    await expect
      .element(box.getByRole("button", { name: "Upvote: When does it ship?" }))
      .toBeDisabled();
  });

  it("lets the presenter show a question on screen, answer or dismiss it, and copy them all at the end", async () => {
    const moderate = vi.fn();
    using clipboard = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const questions = (onScreen: string | null) => ({
      ...NO_AUDIENCE,
      questions: [
        question("q2", "Is it free?", { by: null, votes: 2 }),
        question("q1", "When does it ship?"),
      ],
      onScreen,
    });
    const presenting = (onScreen: string | null) => (
      <SlidePresent
        slides={SLIDES}
        slideId="a"
        title="Pitch"
        timeScale={0}
        live={liveWith(null, { moderate, audience: questions(onScreen) })}
        onShow={() => {}}
        onClose={() => {}}
      />
    );
    await using screen = await render(presenting(null));
    await page.getByRole("button", { name: "Questions (2)" }).click();
    const panel = page.getByRole("region", { name: "Questions" });
    await expect.element(panel.getByText("Guest · 2 upvotes")).toBeInTheDocument();
    await panel.getByRole("button", { name: "Show on screen" }).first().click();
    expect(moderate).toHaveBeenLastCalledWith("q2", "show");
    await screen.rerender(presenting("q2"));
    await vi.waitFor(() =>
      expect(document.querySelector("[data-present-question-on-screen]")?.textContent).toContain(
        "Question from GuestIs it free?",
      ),
    );
    await panel.getByRole("button", { name: "Answered" }).first().click();
    expect(moderate).toHaveBeenLastCalledWith("q2", "answer");
    await panel.getByRole("button", { name: "Dismiss" }).last().click();
    expect(moderate).toHaveBeenLastCalledWith("q1", "dismiss");

    const day = new Date(2026, 11, 1, 12);
    vi.setSystemTime(day);
    using _clock = { [Symbol.dispose]: () => vi.useRealTimers() };
    await userEvent.keyboard("{Escape}");
    const sheet = page.getByRole("dialog", { name: "End the presentation" });
    await sheet.getByRole("button", { name: "Copy questions" }).click();
    await expect.element(sheet.getByText("Copied")).toBeInTheDocument();
    const today = day.toLocaleDateString(undefined, { dateStyle: "long" });
    expect(clipboard).toHaveBeenCalledWith(
      `Questions from Pitch, ${today}\n\n1. Is it free? (Guest, 2 upvotes)\n2. When does it ship? (Bea, 0 upvotes)`,
    );
  });
});
