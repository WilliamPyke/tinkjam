import { describe, expect, it } from "vite-plus/test";

import {
  roomSlideVideoAttr,
  roomSlideVideoFromAddress,
  roomSlideVideoHtml,
  roomSlideVideoOf,
  roomSlideVideoPlayer,
  roomSlideVideoThumb,
} from "./roomSlideVideo.ts";

const stored = (text: string) => {
  const video = roomSlideVideoFromAddress(text);
  return video === null ? null : roomSlideVideoAttr(video);
};

describe("roomSlideVideoFromAddress", () => {
  it("reads the links people copy from YouTube, Vimeo and Loom", () => {
    for (const link of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
      "youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://m.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    ]) {
      expect(stored(link)).toBe("youtube:dQw4w9WgXcQ");
    }
    expect(stored("https://vimeo.com/76979871")).toBe("vimeo:76979871");
    expect(stored("https://vimeo.com/76979871/8272103f6e")).toBe("vimeo:76979871:8272103f6e");
    expect(stored("https://player.vimeo.com/video/76979871?h=8272103f6e")).toBe(
      "vimeo:76979871:8272103f6e",
    );
    expect(stored("https://vimeo.com/channels/staffpicks/76979871")).toBe("vimeo:76979871");
    expect(
      stored("https://www.loom.com/share/Team-update-0281766fa2d04bb788eaf19e65135184?sid=1"),
    ).toBe("loom:0281766fa2d04bb788eaf19e65135184");
    expect(stored("https://cdn.example.com/clips/launch.MP4?v=2")).toBe(
      "file:https://cdn.example.com/clips/launch.MP4?v=2",
    );
  });

  it("refuses anything else", () => {
    for (const link of [
      "",
      "not a link",
      "https://www.youtube.com/watch?v=short",
      "https://www.youtube.com/channel/UC123",
      "https://evil.example/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://vimeo.com/about",
      "https://www.loom.com/looms/videos",
      "http://cdn.example.com/clip.mp4",
      "https://cdn.example.com/clip.mov",
      "https://user:pass@cdn.example.com/clip.mp4",
      "javascript:alert(1)//.mp4",
      "data:video/mp4;base64,AAAA.mp4",
    ]) {
      expect(stored(link)).toBeNull();
    }
  });
});

describe("roomSlideVideoOf", () => {
  it("reads only the stored forms our parser writes", () => {
    expect(roomSlideVideoOf("youtube:dQw4w9WgXcQ")?.url).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    expect(roomSlideVideoOf("vimeo:76979871:8272103f6e")?.hash).toBe("8272103f6e");
    expect(roomSlideVideoOf("file:https://cdn.example.com/a.webm")?.provider).toBe("file");
    for (const bad of [
      null,
      "youtube:dQw4w9WgXcQ&autoplay=1",
      'youtube:dQw4w9WgXc"',
      "youtube:../../evil",
      "vimeo:123:abc:def",
      "vimeo:123/evil",
      "loom:XYZ",
      "iframe:https://evil.example/",
      'file:https://cdn.example.com/a.webm#"><script>',
      "file:https://cdn.example.com/a.webm x",
      "file:http://cdn.example.com/a.webm",
      "file:HTTPS://cdn.example.com/a.webm",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    ]) {
      expect(roomSlideVideoOf(bad)).toBeNull();
    }
  });

  it("builds players only on the privacy-friendly embed hosts", () => {
    const video = (text: string) => {
      const found = roomSlideVideoOf(text);
      if (found === null) throw new Error(text);
      return found;
    };
    expect(roomSlideVideoPlayer(video("youtube:dQw4w9WgXcQ"), true)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&autoplay=1",
    );
    expect(roomSlideVideoPlayer(video("vimeo:76979871:8272103f6e"), false)).toBe(
      "https://player.vimeo.com/video/76979871?dnt=1&h=8272103f6e",
    );
    expect(roomSlideVideoPlayer(video("loom:0281766fa2d04bb788eaf19e65135184"), false)).toBe(
      "https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184",
    );
    expect(roomSlideVideoPlayer(video("file:https://cdn.example.com/a.mp4"), false)).toBeNull();
    expect(roomSlideVideoThumb(video("youtube:dQw4w9WgXcQ"))).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
  });

  it("writes a still that names the video and holds no player", () => {
    const file = roomSlideVideoOf("file:https://cdn.example.com/clips/launch%20day.mp4");
    if (file === null) throw new Error("file");
    const html = roomSlideVideoHtml(file);
    expect(html).toContain('data-tj-video="file:https://cdn.example.com/clips/launch%20day.mp4"');
    expect(html).toContain("cdn.example.com/launch day.mp4");
    expect(html).not.toMatch(/<(iframe|video|script)/);
  });
});
