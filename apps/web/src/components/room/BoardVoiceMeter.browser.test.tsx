import { describe, expect, it } from "vite-plus/test";

import { render, stubGlobal } from "../../../test/render";

import { BoardVoiceMeter } from "./BoardVoiceMeter";
import { voiceLevels } from "./boardVoiceSpeech";

describe("the microphone's level", () => {
  it("reads two levels from each 80 ms of sound", () => {
    const pcm = new Float32Array(1_280).fill(0.1, 640);
    expect(voiceLevels(pcm)).toEqual([0, expect.closeTo(0.4)]);
  });

  it("draws only from a sound until just after it, and nothing in silence", async () => {
    const frames: Array<FrameRequestCallback> = [];
    let hear = (_levels: ReadonlyArray<number>) => {};
    const store = {
      onLevels: (listener: typeof hear) => {
        hear = listener;
        return () => {};
      },
    };
    // router: false -- the meter has no links.
    await using screen = await render(
      <BoardVoiceMeter store={store} state="on" speaking={false} metered />,
      { router: false },
    );
    using _frames = stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
      frames.push(frame),
    );
    let now = 0;
    const draw = () => {
      now += 16;
      frames.shift()?.(now);
    };
    const path = screen.container.querySelector("[data-board-voice-meter] path");
    const rest = path?.getAttribute("d");

    hear([0.01, 0.01]);
    expect(frames).toHaveLength(0);

    hear([0.4, 0.5]);
    for (let step = 0; step < 10; step += 1) draw();
    expect(path?.getAttribute("d")).not.toBe(rest);
    expect(frames).toHaveLength(1);

    // The microphone goes on sending quiet: a second of it, 80 ms at a time.
    for (let step = 0; step < 60; step += 1) {
      if (step % 5 === 0) hear([0.01, 0.01]);
      draw();
    }
    expect(frames).toHaveLength(0);
    expect(path?.getAttribute("d")).toBe(rest);
  });
});
