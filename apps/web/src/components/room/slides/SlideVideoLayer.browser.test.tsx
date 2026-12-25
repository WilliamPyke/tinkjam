import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../../test/render";

import { SlideVideoLayer, slideVideoSpots } from "./SlideVideoLayer";

const slide = (children: string) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="tinkjam" content="slide"><title>Film</title></head>
<body><section>${children}</section></body>
</html>`;

const FILM =
  '<div data-tj-video="youtube:dQw4w9WgXcQ" data-tj-autoplay role="img" aria-label="Launch film" style="position:absolute;left:192px;top:108px;width:960px;height:540px;border-radius:16px"></div>';
const CLIP =
  '<div data-tj-video="file:https://example.invalid/clip.mp4" data-tj-build="fade" data-tj-step="2" style="position:absolute;left:0px;top:0px;width:480px;height:270px"></div>';
const SMUGGLED = [
  '<iframe src="https://evil.example/" style="position:absolute;left:0px;top:0px;width:100px;height:100px"></iframe>',
  '<div data-tj-video="iframe:https://evil.example/" style="position:absolute;left:0px;top:0px;width:100px;height:100px"></div>',
  '<div data-tj-video="youtube:dQw4w9WgXcQ&amp;autoplay=1" style="position:absolute;left:0px;top:0px;width:100px;height:100px"></div>',
  '<div data-tj-video="youtube:dQw4w9WgXcQ" data-tj-hide style="position:absolute;left:0px;top:0px;width:100px;height:100px"></div>',
  '<div data-tj-video="youtube:dQw4w9WgXcQ" style="position:absolute;left:0px;top:0px"></div>',
].join("");

describe("slideVideoSpots", () => {
  it("reads each video from its checked address and its place, nothing else", () => {
    const spots = slideVideoSpots(
      slide(
        `${FILM}<div data-tj-group style="position:absolute;left:100px;top:50px;width:600px;height:400px">${CLIP}</div><p data-tj-build="fade" data-tj-step="1">One</p>${SMUGGLED}`,
      ),
    );
    expect(spots).toEqual([
      {
        id: null,
        video: expect.objectContaining({ provider: "youtube", id: "dQw4w9WgXcQ" }),
        autoplay: true,
        label: "Launch film",
        box: { x: 192, y: 108, w: 960, h: 540 },
        radius: "16px",
        from: 0,
        until: null,
      },
      {
        id: null,
        video: expect.objectContaining({ provider: "file" }),
        autoplay: false,
        label: "Video",
        box: { x: 100, y: 50, w: 480, h: 270 },
        radius: "",
        // Its group appears with no step of its own; the clip's own step is ignored.
        from: 0,
        until: null,
      },
    ]);
    const stepped = slideVideoSpots(
      slide(`<p data-tj-build="fade" data-tj-step="1">One</p>${CLIP}`),
    );
    expect(stepped[0]).toMatchObject({ from: 2, until: null });
  });
});

describe("SlideVideoLayer", () => {
  it("builds a privacy-friendly player from the address, and a file's when its step is reached", async () => {
    const body = slide(`<p data-tj-build="fade" data-tj-step="1">One</p>${FILM}${CLIP}${SMUGGLED}`);
    const style = { width: 960, height: 540 };
    {
      await using screen = await render(<SlideVideoLayer body={body} step={1} style={style} />, {
        router: false, // A layer of Present, which has no routes.
      });
      const frames = screen.container.querySelectorAll("iframe");
      expect(frames).toHaveLength(1);
      const player = frames[0];
      expect(player?.getAttribute("src")).toBe(
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&autoplay=1&mute=1",
      );
      expect(player?.getAttribute("sandbox")).toBe(
        "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox",
      );
      expect(player?.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
      expect(player?.getAttribute("title")).toBe("Launch film");
      expect(player?.parentElement?.style.left).toBe("10%");
      expect(player?.parentElement?.style.width).toBe("50%");
      expect(screen.container.querySelector("video")).toBeNull();
    }
    {
      await using screen = await render(<SlideVideoLayer body={body} step={2} style={style} />, {
        router: false, // A layer of Present, which has no routes.
      });
      const clip = screen.container.querySelector("video");
      expect(clip?.getAttribute("src")).toBe("https://example.invalid/clip.mp4");
      expect(clip?.hasAttribute("autoplay")).toBe(false);
    }
  });

  it("starts and stops a video when a click action on the slide asks", async () => {
    const body = slide(
      `${FILM.replace("data-tj-autoplay ", 'data-tj-id="film01" ')}${CLIP.replace(/ data-tj-build="fade" data-tj-step="2"/, ' data-tj-id="clip01"').replace("left:0px", "left:1200px")}`,
    );
    const style = { width: 960, height: 540 };
    using play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    using pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
    await using screen = await render(<SlideVideoLayer body={body} step={0} style={style} />, {
      router: false, // A layer of Present, which has no routes.
    });
    const film = () => screen.container.querySelector("iframe")?.getAttribute("src");
    expect(film()).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1");
    await screen.rerender(
      <SlideVideoLayer
        body={body}
        step={0}
        style={style}
        playing={
          new Map([
            ["film01", true],
            ["clip01", true],
          ])
        }
      />,
    );
    // Started by an action, a YouTube video loads again without sound, as browsers allow.
    expect(film()).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&autoplay=1&mute=1&enablejsapi=1",
    );
    expect(play).toHaveBeenCalledTimes(1);
    await screen.rerender(
      <SlideVideoLayer body={body} step={0} style={style} playing={new Map([["clip01", false]])} />,
    );
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it("offers a way back to Present's keys while the player has them", async () => {
    await using screen = await render(
      <SlideVideoLayer body={slide(FILM)} step={0} style={{ width: 960, height: 540 }} />,
      { router: false }, // A layer of Present, which has no routes.
    );
    const back = page.getByRole("button", {
      name: "Click here or press Tab to use the arrow keys",
    });
    expect(back.query()).toBeNull();
    screen.container.querySelector("iframe")!.focus();
    await expect.element(back).toBeVisible();
    await back.click();
    await expect.element(back).not.toBeInTheDocument();
  });
});
