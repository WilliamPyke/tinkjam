import {
  ROOM_SLIDE_VIDEO_ATTR,
  type RoomSlideVideo,
  roomSlideVideoOf,
  roomSlideVideoStill,
  roomSlideVideoStillSource,
} from "@t3tools/shared/roomSlideVideo";

// Slides saved before stills were kept with the board point at the provider's own picture.
const PROVIDER_STILL =
  /^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com|i\.vimeocdn\.com|cdn\.loom\.com)\//i;
const PROVIDER_HOST = /\b(?:ytimg|img\.youtube|vimeocdn|cdn\.loom)\./i;

/**
 * Each video in `root` whose still is its provider's picture shows the plain poster instead, so
 * drawing the slide asks the provider nothing. True when any changed.
 */
export function slideProviderStillsHidden(root: ParentNode): boolean {
  let changed = false;
  for (const el of Array.from(root.querySelectorAll(`[${ROOM_SLIDE_VIDEO_ATTR}]`))) {
    const video = roomSlideVideoOf(el.getAttribute(ROOM_SLIDE_VIDEO_ATTR));
    const pictures = Array.from(el.querySelectorAll("img"));
    if (
      video === null ||
      !pictures.some((img) => PROVIDER_STILL.test(img.getAttribute("src") ?? ""))
    )
      continue;
    el.innerHTML = roomSlideVideoStill(video);
    changed = true;
  }
  return changed;
}

/** A slide's page as `slideProviderStillsHidden` shows it; the same text when there was none. */
export function slideWithoutProviderStills(body: string): string {
  if (!PROVIDER_HOST.test(body)) return body;
  const doc = new DOMParser().parseFromString(body, "text/html");
  return slideProviderStillsHidden(doc)
    ? `<!doctype html>\n${doc.documentElement.outerHTML}`
    : body;
}

// A still is a few hundred kilobytes; more is not one.
const STILL_MAX_BYTES = 8 * 1024 * 1024;

const read = (fetcher: typeof fetch, url: string) =>
  fetcher(url, { credentials: "omit", referrerPolicy: "no-referrer" });

/**
 * A still of a video, read once from its provider by the browser adding it, to keep with the
 * board; null when there is none or it could not be read.
 */
export async function slideVideoStillFetch(
  video: RoomSlideVideo,
  fetcher: typeof fetch = fetch,
): Promise<Blob | null> {
  const source = roomSlideVideoStillSource(video);
  if (source === null) return null;
  try {
    let address = source.url;
    if (source.kind === "oembed") {
      const answer = await read(fetcher, address);
      if (!answer.ok) return null;
      const said: unknown = await answer.json();
      const thumb =
        typeof said === "object" && said !== null && "thumbnail_url" in said
          ? said.thumbnail_url
          : null;
      if (typeof thumb !== "string" || !thumb.startsWith("https://")) return null;
      address = thumb;
    }
    const answer = await read(fetcher, address);
    if (!answer.ok) return null;
    const still = await answer.blob();
    return still.size > 0 && still.size <= STILL_MAX_BYTES ? still : null;
  } catch {
    return null;
  }
}
