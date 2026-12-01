import { ROOM_POLL_LIMITS } from "@t3tools/contracts";
import {
  ROOM_SLIDE_POLL_ATTR,
  ROOM_SLIDE_POLL_OPTION_MAX,
  ROOM_SLIDE_POLL_QUESTION_MAX,
  type RoomSlidePoll,
  roomSlidePollFromText,
  roomSlidePollKit,
  roomSlidePollOf,
} from "@t3tools/shared/roomSlidePoll";

export type SlidePoll = RoomSlidePoll;
export const SLIDE_POLL_ATTR = ROOM_SLIDE_POLL_ATTR;
export const SLIDE_POLL_QUESTION_MAX = ROOM_SLIDE_POLL_QUESTION_MAX;
export const SLIDE_POLL_OPTION_MAX = ROOM_SLIDE_POLL_OPTION_MAX;
export const slidePollOf = roomSlidePollOf;
export const slidePollFromText = roomSlidePollFromText;
export const slidePollKit = roomSlidePollKit;

const KIT = roomSlidePollKit();

export const slidePollBlank = (): SlidePoll => ({
  id: KIT.freshId(),
  question: "What should we do next?",
  options: ["Option A", "Option B", "Option C"],
});

export const slidePollMarkup = (poll: SlidePoll): string => KIT.markup(poll);

/** A new poll element for a slide; the editor places it. */
export const slidePollHtml = (poll: SlidePoll) =>
  `<div data-tj-name="Poll" ${SLIDE_POLL_ATTR}="${KIT.escape(JSON.stringify(poll))}" style="position:absolute;left:0px;top:0px;width:960px;height:600px;margin:0">${slidePollMarkup(poll)}</div>`;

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

/** A copy of a slide's page whose polls run as their own, with no kept results. */
export function slidePageRenewed(body: string): string {
  const doc = new DOMParser().parseFromString(body, "text/html");
  const polls = Array.from(doc.querySelectorAll(`section [${SLIDE_POLL_ATTR}]`));
  if (polls.length === 0) return body;
  KIT.renew(polls);
  return `<!doctype html>
${doc.documentElement.outerHTML}`;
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
