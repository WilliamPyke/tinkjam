import { ROOM_POLL_LIMITS } from "@t3tools/contracts";

/** A poll on a slide: what its `data-tj-poll` attribute holds, in JSON. */
export interface SlidePoll {
  readonly id: string;
  readonly question: string;
  readonly options: ReadonlyArray<string>;
  /** Votes per option, kept from a presentation; absent until someone keeps them. */
  readonly results?: ReadonlyArray<number>;
}

export const SLIDE_POLL_ATTR = "data-tj-poll";
export const SLIDE_POLL_QUESTION_MAX = 160;
export const SLIDE_POLL_OPTION_MAX = 80;
const LETTERS = "ABCDEF";

const text = (value: unknown, most: number) =>
  typeof value === "string"
    ? value
        .replace(/\p{Cc}+/gu, " ")
        .trim()
        .slice(0, most)
    : "";

/** A poll from untrusted data, every field checked and capped; null when it is not one. */
export function slidePollOf(value: unknown): SlidePoll | null {
  if (typeof value !== "object" || value === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...value };
  if (typeof said.id !== "string" || !/^[A-Za-z0-9_-]{1,24}$/.test(said.id)) return null;
  const options = (Array.isArray(said.options) ? said.options : [])
    .slice(0, ROOM_POLL_LIMITS.optionsMax)
    .map((option: unknown) => text(option, SLIDE_POLL_OPTION_MAX));
  if (options.length < ROOM_POLL_LIMITS.optionsMin) return null;
  const results = Array.isArray(said.results)
    ? options.map((_, at) => {
        const count: unknown = (said.results as ReadonlyArray<unknown>)[at];
        return typeof count === "number" && Number.isInteger(count) && count >= 0 ? count : 0;
      })
    : undefined;
  return {
    id: said.id,
    question: text(said.question, SLIDE_POLL_QUESTION_MAX),
    options,
    ...(results === undefined ? {} : { results }),
  };
}

export function slidePollFromText(value: string | null): SlidePoll | null {
  if (value === null) return null;
  try {
    return slidePollOf(JSON.parse(value));
  } catch {
    return null;
  }
}

export const slidePollBlank = (): SlidePoll => ({
  id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
  question: "What should we do next?",
  options: ["Option A", "Option B", "Option C"],
});

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * What a poll element draws inside it, in the slide theme's colours and fonts, sized to its box:
 * the question and its options, and with kept results, each option's share as a bar.
 */
export function slidePollMarkup(poll: SlidePoll): string {
  const total = poll.results?.reduce((sum, count) => sum + count, 0) ?? 0;
  const rows = poll.options.length + (poll.results === undefined ? 2.2 : 3);
  const size = `min(${(100 / (rows * 1.75)).toFixed(2)}cqh,4.2cqw)`;
  const options = poll.options
    .map((option, at) => {
      const count = poll.results?.[at];
      const share = count === undefined || total === 0 ? 0 : Math.round((count / total) * 100);
      return `<li style="position:relative;display:flex;align-items:center;gap:0.6em;padding:0.35em 0.7em;border:2px solid var(--tj-line);border-radius:var(--tj-radius,0.4em);background:var(--tj-surface);overflow:hidden">${
        count === undefined
          ? ""
          : `<span style="position:absolute;left:0;top:0;bottom:0;width:${share}%;background:color-mix(in oklab,var(--tj-accent) 26%,transparent)"></span>`
      }<span style="position:relative;font-weight:600;color:var(--tj-accent)">${LETTERS[at] ?? ""}</span><span style="position:relative;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escape(option)}</span>${
        count === undefined
          ? ""
          : `<span style="position:relative;color:var(--tj-muted);font-variant-numeric:tabular-nums">${share}% · ${count}</span>`
      }</li>`;
    })
    .join("");
  return `<div style="box-sizing:border-box;width:100%;height:100%;container-type:size;overflow:hidden"><div style="display:flex;flex-direction:column;gap:0.5em;font:400 ${size}/1.3 var(--tj-body);color:var(--tj-ink)"><p style="margin:0;font-family:var(--tj-heading);font-weight:var(--tj-heading-weight,600);font-size:1.3em;line-height:1.2">${escape(poll.question || "Question")}</p><ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0.35em">${options}</ol>${
    poll.results === undefined
      ? ""
      : `<p style="margin:0;color:var(--tj-muted);font-size:0.8em">${total === 1 ? "1 vote" : `${total} votes`}</p>`
  }</div></div>`;
}

/** A new poll element for a slide; the editor places it. */
export const slidePollHtml = (poll: SlidePoll) =>
  `<div data-tj-name="Poll" ${SLIDE_POLL_ATTR}="${escape(JSON.stringify(poll))}" style="position:absolute;left:0px;top:0px;width:960px;height:600px;margin:0">${slidePollMarkup(poll)}</div>`;

/** The polls on a slide's page, each once, as many as a presentation runs. */
export function slidePollsOf(body: string): ReadonlyArray<SlidePoll> {
  const doc = new DOMParser().parseFromString(body, "text/html");
  const polls: Array<SlidePoll> = [];
  for (const el of doc.querySelectorAll(`section [${SLIDE_POLL_ATTR}]`)) {
    const poll = slidePollFromText(el.getAttribute(SLIDE_POLL_ATTR));
    if (poll === null || polls.some((one) => one.id === poll.id)) continue;
    polls.push(poll);
    if (polls.length === ROOM_POLL_LIMITS.pollsPerSlide) break;
  }
  return polls;
}

/** A slide's page with each poll in `results` keeping those counts; null when none is there. */
export function slidePageWithResults(
  body: string,
  results: ReadonlyMap<string, ReadonlyArray<number>>,
): string | null {
  const doc = new DOMParser().parseFromString(body, "text/html");
  let kept = false;
  for (const el of doc.querySelectorAll(`section [${SLIDE_POLL_ATTR}]`)) {
    const poll = slidePollFromText(el.getAttribute(SLIDE_POLL_ATTR));
    const counts = poll === null ? undefined : results.get(poll.id);
    if (poll === null || counts === undefined) continue;
    const next: SlidePoll = { ...poll, results: poll.options.map((_, at) => counts[at] ?? 0) };
    el.setAttribute(SLIDE_POLL_ATTR, JSON.stringify(next));
    el.innerHTML = slidePollMarkup(next);
    kept = true;
  }
  return kept ? `<!doctype html>\n${doc.documentElement.outerHTML}` : null;
}
