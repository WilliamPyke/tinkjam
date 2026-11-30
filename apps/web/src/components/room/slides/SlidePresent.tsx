import { ChevronLeftIcon, ChevronRightIcon, MaximizeIcon, MinimizeIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import {
  type SlidePresentStep,
  slidePresentMessage,
  slidePresentPage,
  slidePresentStep,
} from "./slidePresent.logic";

const CONTROLS_SHOWN_MS = 2_000;

/**
 * A deck shown one slide at a time, full window, on black. Each slide runs its own scripts in a
 * sandboxed frame, so a slide someone can click or drag works here. The slides either side wait
 * loaded and hidden, so moving on never flashes; a slide that changes on the board changes here.
 */
export function SlidePresent({
  slides,
  slideId,
  title,
  onShow,
  onClose,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  /** The slide shown. One gone from the deck leaves the slide that took its place. */
  readonly slideId: string;
  readonly title: string;
  readonly onShow: (slideId: string) => void;
  readonly onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const [lastIndex, setLastIndex] = useState(0);
  const found = slides.findIndex((slide) => slide.id === slideId);
  if (found !== -1 && found !== lastIndex) setLastIndex(found);
  const index = found === -1 ? Math.max(0, Math.min(lastIndex, slides.length - 1)) : found;
  const current = slides[index];
  const [controls, setControls] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showControls = useStableCallback(() => {
    setControls(true);
    if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), CONTROLS_SHOWN_MS);
  });
  const leave = useStableCallback(() => {
    if (document.fullscreenElement !== null) void document.exitFullscreen().catch(() => undefined);
    onClose();
  });
  const go = useStableCallback((step: SlidePresentStep) => {
    if (step === "leave") return leave();
    const to =
      step === "next"
        ? index + 1
        : step === "previous"
          ? index - 1
          : step === "first"
            ? 0
            : slides.length - 1;
    const slide = slides[Math.max(0, Math.min(slides.length - 1, to))];
    if (slide !== undefined && slide.id !== current?.id) onShow(slide.id);
  });
  const toggleFullScreen = () => {
    if (document.fullscreenElement !== null) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    void rootRef.current?.requestFullscreen().catch(() => undefined);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears the keyboard on the whole page, the presented slide's frame, and full screen changes, all outside React
  useEffect(() => {
    const keyed = (event: KeyboardEvent) => {
      const step = slidePresentStep(event);
      if (step === null) return;
      event.preventDefault();
      event.stopPropagation();
      go(step);
    };
    const heard = (event: MessageEvent) => {
      const own = [...frames.current.values()].some(
        (frame) => frame.contentWindow !== null && frame.contentWindow === event.source,
      );
      if (!own) return;
      const message = slidePresentMessage(event.data);
      if (message?.type === "key") go(message.step);
      if (message?.type === "move") showControls();
    };
    const screenChanged = () => setFullScreen(document.fullscreenElement === rootRef.current);
    window.addEventListener("keydown", keyed, true);
    window.addEventListener("message", heard);
    document.addEventListener("fullscreenchange", screenChanged);
    showControls();
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", keyed, true);
      window.removeEventListener("message", heard);
      document.removeEventListener("fullscreenchange", screenChanged);
      if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    };
  }, [go, showControls]);
  const near = new Set(
    [index - 1, index, index + 1].flatMap((at) =>
      slides[at] === undefined ? [] : [slides[at].id],
    ),
  );
  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal
      aria-label={`Presenting ${title}`}
      tabIndex={-1}
      className={cn("fixed inset-0 z-[80] bg-black outline-none", !controls && "cursor-none")}
      onPointerMove={showControls}
      data-slide-present-view
    >
      {slides.map((slide) =>
        near.has(slide.id) ? (
          <iframe
            key={slide.id}
            ref={(frame) => {
              if (frame === null) frames.current.delete(slide.id);
              else frames.current.set(slide.id, frame);
            }}
            title={slide.id === current?.id ? `Slide ${index + 1}` : "Next slide"}
            sandbox="allow-scripts"
            srcDoc={slidePresentPage(slide.body)}
            inert={slide.id !== current?.id}
            tabIndex={slide.id === current?.id ? 0 : -1}
            className={cn(
              "absolute inset-0 size-full border-0",
              slide.id !== current?.id && "invisible",
            )}
          />
        ) : null,
      )}
      {current === undefined ? (
        <p className="absolute inset-0 grid place-items-center text-sm text-white/65">
          This deck has no slides.
        </p>
      ) : null}
      <div
        className={cn(
          "absolute inset-x-0 bottom-6 flex justify-center transition-opacity duration-200",
          controls ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="flex items-center gap-1 rounded-full bg-black/70 p-1 text-white/80 shadow-sm ring-1 ring-white/15">
          <Button
            size="icon-sm"
            variant="overlay"
            aria-label="Previous slide"
            disabled={index <= 0}
            onClick={() => go("previous")}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="min-w-14 text-center text-xs tabular-nums" aria-live="polite">
            {slides.length === 0 ? "0 / 0" : `${index + 1} / ${slides.length}`}
          </span>
          <Button
            size="icon-sm"
            variant="overlay"
            aria-label="Next slide"
            disabled={index >= slides.length - 1}
            onClick={() => go("next")}
          >
            <ChevronRightIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="overlay"
            aria-label={fullScreen ? "Leave full screen" : "Full screen"}
            onClick={toggleFullScreen}
          >
            {fullScreen ? <MinimizeIcon /> : <MaximizeIcon />}
          </Button>
          <Button size="icon-sm" variant="overlay" aria-label="Stop presenting" onClick={leave}>
            <XIcon />
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
