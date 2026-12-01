import { type RoomSlideVideo, roomSlideVideoStillSource } from "@t3tools/shared/roomSlideVideo";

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
