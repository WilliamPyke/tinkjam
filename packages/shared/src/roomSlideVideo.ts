/**
 * Videos on slides. A slide stores only `data-tj-video="<provider>:<id>"` (checked strictly here)
 * and a still picture of it; the player is built from those by our own code, in Present alone, and
 * never from markup a slide carries.
 */

export type RoomSlideVideoProvider = "youtube" | "vimeo" | "loom" | "file";

export interface RoomSlideVideo {
  readonly provider: RoomSlideVideoProvider;
  /** The provider's id for it, or for a file its `https:` address. */
  readonly id: string;
  /** An unlisted Vimeo video's privacy hash. */
  readonly hash: string | null;
  /** Where the video is watched on the web. */
  readonly url: string;
}

export const ROOM_SLIDE_VIDEO_ATTR = "data-tj-video";
export const ROOM_SLIDE_VIDEO_AUTOPLAY_ATTR = "data-tj-autoplay";
export const ROOM_SLIDE_VIDEO_PROBLEM =
  "Use a YouTube, Vimeo or Loom link, or the address of an .mp4 or .webm file.";

const ADDRESS_MAX_LENGTH = 2_048;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
const VIMEO_HASH = /^[0-9a-f]{6,20}$/;
const LOOM_ID = /^[0-9a-f]{32}$/;
const FILE_PATH = /\.(mp4|webm)$/i;

const urlOf = (text: string): URL | null => {
  if (text.length > ADDRESS_MAX_LENGTH) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
};

const youtube = (id: string): RoomSlideVideo => ({
  provider: "youtube",
  id,
  hash: null,
  url: `https://www.youtube.com/watch?v=${id}`,
});
const vimeo = (id: string, hash: string | null): RoomSlideVideo => ({
  provider: "vimeo",
  id,
  hash,
  url: `https://vimeo.com/${id}${hash === null ? "" : `/${hash}`}`,
});
const loom = (id: string): RoomSlideVideo => ({
  provider: "loom",
  id,
  hash: null,
  url: `https://www.loom.com/share/${id}`,
});

/** A video file's address when it is a plain `https:` one ending in .mp4 or .webm. */
function fileOf(text: string): RoomSlideVideo | null {
  const url = urlOf(text);
  if (url === null || url.protocol !== "https:" || url.hostname === "") return null;
  if (url.username !== "" || url.password !== "" || !FILE_PATH.test(url.pathname)) return null;
  const href = url.href;
  if (href.length > ADDRESS_MAX_LENGTH || /["'<>\s\\]/.test(href)) return null;
  return { provider: "file", id: href, hash: null, url: href };
}

/** The video a stored `data-tj-video` value names, checked strictly; null for anything else. */
export function roomSlideVideoOf(stored: string | null): RoomSlideVideo | null {
  if (stored === null || stored.length > ADDRESS_MAX_LENGTH + 5) return null;
  const colon = stored.indexOf(":");
  if (colon < 0) return null;
  const provider = stored.slice(0, colon);
  const rest = stored.slice(colon + 1);
  if (provider === "youtube") return YOUTUBE_ID.test(rest) ? youtube(rest) : null;
  if (provider === "loom") return LOOM_ID.test(rest) ? loom(rest) : null;
  if (provider === "vimeo") {
    const [id = "", hash, extra] = rest.split(":");
    if (extra !== undefined || !VIMEO_ID.test(id)) return null;
    if (hash !== undefined && !VIMEO_HASH.test(hash)) return null;
    return vimeo(id, hash ?? null);
  }
  if (provider === "file") {
    const video = fileOf(rest);
    // Stored as the parser writes it, so nothing else can pass for it.
    return video !== null && video.id === rest ? video : null;
  }
  return null;
}

/** The stored form of a video. */
export const roomSlideVideoAttr = (video: RoomSlideVideo): string =>
  video.provider === "vimeo" && video.hash !== null
    ? `vimeo:${video.id}:${video.hash}`
    : `${video.provider}:${video.id}`;

const hostIs = (url: URL, ...hosts: ReadonlyArray<string>) =>
  hosts.includes(url.hostname.toLowerCase().replace(/^www\./, ""));

/** The video a link someone typed or pasted points to: YouTube, Vimeo, Loom or a video file. */
export function roomSlideVideoFromAddress(text: string): RoomSlideVideo | null {
  const typed = text.trim();
  const url = urlOf(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) return null;
  const parts = url.pathname.split("/").filter((part) => part !== "");
  if (hostIs(url, "youtu.be")) {
    const id = parts[0] ?? "";
    return YOUTUBE_ID.test(id) ? youtube(id) : null;
  }
  if (hostIs(url, "youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com")) {
    const id =
      parts[0] === "watch"
        ? (url.searchParams.get("v") ?? "")
        : ["embed", "shorts", "live", "v"].includes(parts[0] ?? "")
          ? (parts[1] ?? "")
          : "";
    return YOUTUBE_ID.test(id) ? youtube(id) : null;
  }
  if (hostIs(url, "vimeo.com", "player.vimeo.com")) {
    const at = parts.findIndex((part) => VIMEO_ID.test(part));
    if (at < 0) return null;
    const id = parts[at] ?? "";
    const next = parts[at + 1] ?? url.searchParams.get("h") ?? "";
    return vimeo(id, VIMEO_HASH.test(next) ? next : null);
  }
  if (hostIs(url, "loom.com")) {
    if (parts[0] !== "share" && parts[0] !== "embed") return null;
    const id = /([0-9a-f]{32})$/.exec(parts[1] ?? "")?.[1];
    return id === undefined ? null : loom(id);
  }
  return url.protocol === "https:" ? fileOf(url.href) : null;
}

/** Whether a video can play by itself when its slide appears: not Loom, which documents no way. */
export const roomSlideVideoAutoplays = (video: RoomSlideVideo): boolean =>
  video.provider !== "loom";

/**
 * The player's address for a provider's video, always on the provider's privacy-friendly embed
 * host (youtube-nocookie.com, player.vimeo.com with dnt, loom.com); null for a file, which plays in
 * `<video>`. Browsers start a frame's video by itself only without sound, so autoplay is muted.
 */
export function roomSlideVideoPlayer(video: RoomSlideVideo, autoplay: boolean): string | null {
  if (video.provider === "youtube") {
    return `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&playsinline=1${autoplay ? "&autoplay=1&mute=1" : ""}`;
  }
  if (video.provider === "vimeo") {
    return `https://player.vimeo.com/video/${video.id}?dnt=1${video.hash === null ? "" : `&h=${video.hash}`}${autoplay ? "&autoplay=1&muted=1" : ""}`;
  }
  if (video.provider === "loom") return `https://www.loom.com/embed/${video.id}`;
  return null;
}

/**
 * Where the browser adding a video reads a still of it once, to keep with the board: YouTube's
 * fixed picture address, or Vimeo's and Loom's oEmbed answer, which names one. All three let a
 * page on another site read them. Null for a file, which has none.
 */
export function roomSlideVideoStillSource(
  video: RoomSlideVideo,
): { readonly kind: "image" | "oembed"; readonly url: string } | null {
  const of = encodeURIComponent(video.url);
  if (video.provider === "youtube") {
    return { kind: "image", url: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` };
  }
  if (video.provider === "vimeo") {
    return { kind: "oembed", url: `https://vimeo.com/api/oembed.json?url=${of}&width=1280` };
  }
  if (video.provider === "loom") {
    return { kind: "oembed", url: `https://www.loom.com/v1/oembed?url=${of}` };
  }
  return null;
}

/** What to call the video where there is no picture of it. */
export function roomSlideVideoLabel(video: RoomSlideVideo): string {
  if (video.provider === "youtube") return "YouTube video";
  if (video.provider === "vimeo") return "Vimeo video";
  if (video.provider === "loom") return "Loom video";
  const url = new URL(video.id);
  let name = url.pathname.split("/").at(-1) ?? "";
  try {
    name = decodeURIComponent(name);
  } catch {
    // A file name that is not valid percent-encoding shows as it is written.
  }
  return `${url.hostname}/${name}`.slice(0, 80);
}

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The video's address as shown on its poster: without `https://` and `www.`. */
const shortAddress = (video: RoomSlideVideo) =>
  video.url.replace(/^https:\/\/(www\.)?/, "").slice(0, 80);

/**
 * A still of the video, for wherever a slide is drawn without Present (the editor, thumbnails, the
 * board, downloads): `picture`, one of the board's own images, or else a plain poster naming the
 * video, under a play mark. Never the provider's picture, so opening a board asks it nothing.
 */
export function roomSlideVideoStill(video: RoomSlideVideo, picture: string | null = null): string {
  const shown =
    picture === null
      ? ""
      : `<img src="${escapeText(picture)}" alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;margin:0;object-fit:cover">`;
  const caption =
    picture === null
      ? `<text x="480" y="392" text-anchor="middle" fill="#ffffff" fill-opacity="0.8" font-family="Arial,sans-serif" font-size="28">${escapeText(roomSlideVideoLabel(video))}</text>${
          video.provider === "file"
            ? ""
            : `<text x="480" y="432" text-anchor="middle" fill="#ffffff" fill-opacity="0.55" font-family="Arial,sans-serif" font-size="20">${escapeText(shortAddress(video))}</text>`
        }`
      : "";
  return `<div style="position:absolute;left:0;top:0;width:100%;height:100%;background:#17141c"></div>${shown}<svg viewBox="0 0 960 540" aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:100%"><circle cx="480" cy="270" r="64" fill="#000000" fill-opacity="0.6"/><path d="M458 234L514 270L458 306Z" fill="#ffffff"/>${caption}</svg>`;
}

/** A new video element for a slide, 16:9, with its still; the frame places it. */
export function roomSlideVideoHtml(video: RoomSlideVideo, picture: string | null = null): string {
  return `<div data-tj-name="Video" ${ROOM_SLIDE_VIDEO_ATTR}="${escapeText(roomSlideVideoAttr(video))}" role="img" aria-label="Video" style="position:absolute;left:0px;top:0px;width:960px;height:540px;margin:0;overflow:hidden;border-radius:16px">${roomSlideVideoStill(video, picture)}</div>`;
}
