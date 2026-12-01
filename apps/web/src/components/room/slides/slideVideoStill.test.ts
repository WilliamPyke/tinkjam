import { roomSlideVideoOf } from "@t3tools/shared/roomSlideVideo";
import { describe, expect, it } from "vite-plus/test";

import { slideVideoStillFetch } from "./slideVideoStill";

const video = (stored: string) => {
  const found = roomSlideVideoOf(stored);
  if (found === null) throw new Error(stored);
  return found;
};

/** A provider answering from a table of addresses; anything else is refused. */
const provider = (answers: Record<string, Response>) => {
  const asked: Array<string> = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    return answers[url]?.clone() ?? new Response(null, { status: 404 });
  }) as typeof fetch;
  return { asked, fetcher };
};

const JPEG = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });

describe("slideVideoStillFetch", () => {
  it("reads YouTube's still from its fixed address, and Vimeo's from the one oEmbed names", async () => {
    const youtube = provider({
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg": new Response(JPEG),
    });
    expect(
      await slideVideoStillFetch(video("youtube:dQw4w9WgXcQ"), youtube.fetcher),
    ).not.toBeNull();
    expect(youtube.asked).toHaveLength(1);

    const thumb = "https://i.vimeocdn.com/video/452001751-d_1280";
    const vimeo = provider({
      "https://vimeo.com/api/oembed.json?url=https%3A%2F%2Fvimeo.com%2F76979871&width=1280":
        Response.json({ thumbnail_url: thumb }),
      [thumb]: new Response(JPEG),
    });
    expect(await slideVideoStillFetch(video("vimeo:76979871"), vimeo.fetcher)).not.toBeNull();
    expect(vimeo.asked.at(-1)).toBe(thumb);
  });

  it("gives up without a still for a file, a refusal, or an oEmbed answer that names none", async () => {
    const none = provider({});
    expect(
      await slideVideoStillFetch(video("file:https://cdn.example.com/a.mp4"), none.fetcher),
    ).toBeNull();
    expect(none.asked).toHaveLength(0);
    expect(await slideVideoStillFetch(video("youtube:dQw4w9WgXcQ"), none.fetcher)).toBeNull();
    const plain = provider({
      "https://www.loom.com/v1/oembed?url=https%3A%2F%2Fwww.loom.com%2Fshare%2F0281766fa2d04bb788eaf19e65135184":
        Response.json({ thumbnail_url: "http://cdn.loom.com/a.jpg" }),
    });
    expect(
      await slideVideoStillFetch(video("loom:0281766fa2d04bb788eaf19e65135184"), plain.fetcher),
    ).toBeNull();
    const offline = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    expect(await slideVideoStillFetch(video("youtube:dQw4w9WgXcQ"), offline)).toBeNull();
  });
});
