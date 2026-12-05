import { ROOM_POLL_LIMITS } from "@t3tools/contracts";

/**
 * Polls on slides: the `data-tj-poll` data an element holds, checked, and what it draws, for the
 * editor and for slides that arrive from agents.
 */

/** A poll on a slide: what its `data-tj-poll` attribute holds, in JSON. */
// The parts of a page's element read and written here, named because hosts with no DOM load this file too.
interface PollEl {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  innerHTML: string;
  querySelectorAll(selector: string): ArrayLike<PollEl>;
}

export interface RoomSlidePoll {
  readonly id: string;
  readonly question: string;
  readonly options: ReadonlyArray<string>;
  /** Votes per option, kept from a presentation; absent until someone keeps them. */
  readonly results?: ReadonlyArray<number>;
}

export const ROOM_SLIDE_POLL_ATTR = "data-tj-poll";
export const ROOM_SLIDE_POLL_QUESTION_MAX = 160;
export const ROOM_SLIDE_POLL_OPTION_MAX = 80;

const text = (value: unknown, most: number) =>
  typeof value === "string"
    ? value
        .replace(/\p{Cc}+/gu, " ")
        .trim()
        .slice(0, most)
    : "";

/** A poll from untrusted data, every field checked and capped; null when it is not one. */
export function roomSlidePollOf(value: unknown): RoomSlidePoll | null {
  if (typeof value !== "object" || value === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...value };
  if (typeof said.id !== "string" || !/^[A-Za-z0-9_-]{1,24}$/.test(said.id)) return null;
  const options = (Array.isArray(said.options) ? said.options : [])
    .slice(0, ROOM_POLL_LIMITS.optionsMax)
    .map((option: unknown) => text(option, ROOM_SLIDE_POLL_OPTION_MAX));
  if (options.length < ROOM_POLL_LIMITS.optionsMin) return null;
  const results = Array.isArray(said.results)
    ? options.map((_, at) => {
        const count: unknown = (said.results as ReadonlyArray<unknown>)[at];
        return typeof count === "number" && Number.isInteger(count) && count >= 0 ? count : 0;
      })
    : undefined;
  return {
    id: said.id,
    question: text(said.question, ROOM_SLIDE_POLL_QUESTION_MAX),
    options,
    ...(results === undefined ? {} : { results }),
  };
}

export function roomSlidePollFromText(value: string | null): RoomSlidePoll | null {
  if (value === null) return null;
  try {
    return roomSlidePollOf(JSON.parse(value));
  } catch {
    return null;
  }
}

/**
 * A poll's drawing, and new ids for copies. Stringified into the slide editor's frame, so it uses
 * nothing outside itself.
 */
export function roomSlidePollKit() {
  const ATTR = "data-tj-poll";
  const LETTERS = "ABCDEF";
  // @effect-diagnostics-next-line globalDate:off globalRandom:off -- also runs in the slide editor's frame, outside Effect.
  const freshId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const escape = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  /**
   * What a poll element draws inside it, in the slide theme's colours and fonts, sized to its box:
   * the question and its options, and with kept results, each option's share as a bar.
   */
  const markup = (poll: RoomSlidePoll): string => {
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
  };

  /** Copies just pasted or duplicated: each poll in them runs as its own, with no kept results. */
  const renew = (added: ReadonlyArray<PollEl>) => {
    for (const el of added) {
      for (const holder of [el, ...Array.from(el.querySelectorAll("[" + ATTR + "]"))]) {
        let said: unknown = null;
        try {
          said = JSON.parse(holder.getAttribute(ATTR) ?? "");
        } catch {
          continue;
        }
        if (typeof said !== "object" || said === null) continue;
        const { question, options, results } = { ...said } as Record<string, unknown>;
        if (typeof question !== "string" || !Array.isArray(options)) continue;
        if (!options.every((option) => typeof option === "string")) continue;
        const next = { id: freshId(), question, options };
        holder.setAttribute(ATTR, JSON.stringify(next));
        if (results !== undefined) holder.innerHTML = markup(next);
      }
    }
  };

  return { ATTR, freshId, escape, markup, renew };
}
