/** The address parameter that opens a board straight into Present at a slide. */
const PRESENT_PARAM = "present";

const SLIDE_ID = /^[\w.:-]{1,128}$/;

/** The slide this page's address asks to present, if any. */
export function presentAskedInAddress(search = window.location.search): string | null {
  const slideId = new URLSearchParams(search).get(PRESENT_PARAM);
  return slideId !== null && SLIDE_ID.test(slideId) ? slideId : null;
}

/**
 * This board's address, presenting `slideId`. Whoever can open the board here can open it: the
 * board's own address for people signed in, this browser's guest address for a guest. Opened by a
 * view link, it is that view link, so anyone it is sent to can watch.
 */
export function presentLinkOf(slideId: string, href = window.location.href, viewLink?: string) {
  const url = new URL(viewLink ?? href);
  if (viewLink === undefined) url.hash = "";
  url.searchParams.set(PRESENT_PARAM, slideId);
  return url.toString();
}

/** A link to present, who it opens Present for, and how one anyone can open would come. */
export interface PresentLink {
  readonly url: string;
  readonly opens: "anyone" | "members";
  /** This person turns the board's view link on in Share, or asks whoever made the board to. */
  readonly turnOn?: "share" | "ask" | undefined;
}

/**
 * The link to present `slideId` that opens for the most people this person may hand the board to:
 * the board's view link where it is on, which lets anyone watch and nothing more; else the board's
 * own address, which opens only for people already on it. Never an edit link.
 */
export function presentLinkFor(
  slideId: string,
  input: {
    readonly href?: string | undefined;
    /** The board's view link, where it is on and this person may hand it on. */
    readonly viewLink?: string | undefined;
    /** This person may turn the board's links on. */
    readonly manage?: boolean | undefined;
    /** A cloud board, which can have a view link. */
    readonly cloud: boolean;
  },
): PresentLink {
  const url = presentLinkOf(slideId, input.href, input.viewLink);
  if (input.viewLink !== undefined) return { url, opens: "anyone" };
  if (!input.cloud) return { url, opens: "members" };
  return { url, opens: "members", turnOn: input.manage === true ? "share" : "ask" };
}

/** What the toast says once a link to present is copied. */
export function presentLinkNote(link: PresentLink): string {
  if (link.opens === "anyone") return "Anyone with it can watch these slides, from this slide.";
  const members = "It opens these slides only for people already on this board.";
  if (link.turnOn === "share")
    return `${members} To let anyone watch, turn on the view-only link in Share.`;
  if (link.turnOn === "ask") {
    return `${members} To let anyone watch, ask whoever made the board to turn on its view-only link.`;
  }
  return members;
}

/** Takes the ask out of the address once Present ends, so a reload shows the board. */
export function presentAskCleared() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(PRESENT_PARAM)) return;
  url.searchParams.delete(PRESENT_PARAM);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}
