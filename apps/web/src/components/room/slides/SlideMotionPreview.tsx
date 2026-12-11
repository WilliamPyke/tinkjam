import { useEffect, useRef, useState } from "react";

import { SLIDE_HEIGHT, SLIDE_WIDTH, slidePreviewDocument } from "./slideEdit.logic";
import {
  slideMotionCommand,
  slideMotionMessage,
  type SlideMotionCommand,
} from "./slideMotion.logic";
import { slidePlayCommand } from "./slidePlay.logic";

/** What to play: one cue from where its step starts, or every step from the top. */
export type SlidePreviewPlan =
  | {
      readonly kind: "one";
      readonly position: number;
      readonly index: number;
      readonly cue: "build" | "exit" | "emphasis";
      readonly ms: number;
    }
  | { readonly kind: "all"; readonly steps: ReadonlyArray<number> }
  /** One element's click actions, from the slide at rest. */
  | { readonly kind: "actions"; readonly id: string; readonly ms: number };

const PAUSE = 450;

const newNonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

/**
 * The slide's animations played over the canvas, in a frame of their own that runs only the
 * motion script, then gone. A click on it stops it.
 */
export function SlideMotionPreview({
  body,
  scale,
  plan,
  onDone,
}: {
  readonly body: string;
  readonly scale: number;
  readonly plan: SlidePreviewPlan;
  readonly onDone: () => void;
}) {
  const [page] = useState(() => slidePreviewDocument(body, newNonce()));
  const frameRef = useRef<HTMLIFrameElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears the preview's own frame, another document, and plays the plan on its clock
  useEffect(() => {
    const timers: Array<number> = [];
    const tell = (command: SlideMotionCommand) =>
      // The frame's origin is opaque, so none can be named; nothing said here is private.
      frameRef.current?.contentWindow?.postMessage(slideMotionCommand(command), "*");
    const later = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    let started = false;
    const heard = (event: MessageEvent) => {
      if (event.source === null || event.source !== frameRef.current?.contentWindow) return;
      const message = slideMotionMessage(event.data);
      if (message?.type !== "ready" || started) return;
      started = true;
      if (plan.kind === "actions") {
        frameRef.current?.contentWindow?.postMessage(
          slidePlayCommand({ type: "run", id: plan.id }),
          "*",
        );
        later(plan.ms + PAUSE, onDone);
        return;
      }
      if (plan.kind === "one") {
        tell({ type: "goto", step: plan.position });
        tell({ type: "preview", index: plan.index, cue: plan.cue });
        later(plan.ms + PAUSE, onDone);
        return;
      }
      tell({ type: "reset" });
      let at = PAUSE;
      for (const ms of plan.steps) {
        later(at, () => tell({ type: "step" }));
        at += ms + PAUSE;
      }
      later(at + PAUSE, onDone);
    };
    window.addEventListener("message", heard);
    return () => {
      window.removeEventListener("message", heard);
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [plan, onDone]);
  return (
    <div
      className="absolute inset-0 z-10 cursor-pointer"
      role="presentation"
      onPointerDown={onDone}
      data-slide-preview
    >
      <iframe
        ref={frameRef}
        title="Animation preview"
        sandbox="allow-scripts"
        srcDoc={page}
        tabIndex={-1}
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-white"
        style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})` }}
      />
    </div>
  );
}
