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

/** Takes the ask out of the address once Present ends, so a reload shows the board. */
export function presentAskCleared() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(PRESENT_PARAM)) return;
  url.searchParams.delete(PRESENT_PARAM);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}
