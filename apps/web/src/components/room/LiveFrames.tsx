import type { RoomBoardNote } from "@t3tools/contracts";
import { startTransition, useEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";

import { boardSlideTitle } from "./boardSlide.logic";
import {
  BOARD_LIVE_FRAMES_MAX,
  boardFramesNear,
  FRAME_LINGER_MS,
  FRAME_START_BATCH,
  FRAME_START_GAP_MS,
  isLightColor,
  liveFramesOf,
  slidePaperColor,
  startedFramesOf,
} from "./liveFrames.logic";
import { type BoardSize, type BoardView, visibleBoardRect } from "./roomBoard.logic";

const NONE: ReadonlyArray<string> = [];

/** The ids that were in `current` until less than `ms` ago, the latest to leave first. */
function useRecentlyLeft(current: ReadonlySet<string>, ms: number): ReadonlyArray<string> {
  const [left, setLeft] = useState<ReadonlyArray<string>>(NONE);
  const before = useRef<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  // Its members as text, so the timers change only when they do.
  const key = [...current].toSorted().join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the timers that end each frame's grace after it left
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) window.clearTimeout(timer);
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a frame that left stays for a while on a timer, so panning back does not reload it
  useEffect(() => {
    const now = new Set(key === "" ? [] : key.split("\n"));
    const was = before.current;
    before.current = now;
    for (const id of now) {
      window.clearTimeout(timers.current.get(id));
      timers.current.delete(id);
    }
    const gone = [...was].filter((id) => !now.has(id));
    for (const id of gone) {
      timers.current.set(
        id,
        window.setTimeout(() => {
          timers.current.delete(id);
          setLeft((ids) => ids.filter((other) => other !== id));
        }, ms),
      );
    }
    setLeft((ids) => {
      const kept = ids.filter((id) => !now.has(id) && !gone.includes(id));
      return gone.length === 0 && kept.length === ids.length ? ids : [...gone, ...kept];
    });
  }, [key, ms]);
  return left;
}

/**
 * The artifact cards on a board whose pages run: the `BOARD_LIVE_FRAMES_MAX` nearest the middle
 * of those within a screen of the view and drawn wide enough, then those that left lately.
 */
export function useBoardLiveFrames(
  notes: ReadonlyArray<RoomBoardNote>,
  view: BoardView,
  area: BoardSize | null,
): ReadonlySet<string> {
  const near = boardFramesNear(
    notes,
    area === null ? null : visibleBoardRect(view, area),
    view.zoom,
  );
  const top = near.slice(0, BOARD_LIVE_FRAMES_MAX);
  const lingering = useRecentlyLeft(new Set(top), FRAME_LINGER_MS);
  const live = liveFramesOf(top, lingering, BOARD_LIVE_FRAMES_MAX);
  const [started, setStarted] = useState<ReadonlySet<string>>(() =>
    startedFramesOf(new Set(), live, FRAME_START_BATCH),
  );
  const key = [...live].join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the pages a few at a time on a timer, so a board of slides does not freeze while they all load
  useEffect(() => {
    const wanted = new Set(key === "" ? [] : key.split("\n"));
    let timer: number | undefined;
    let left = Math.max(1, Math.ceil(wanted.size / FRAME_START_BATCH));
    const step = () => {
      startTransition(() =>
        setStarted((current) => startedFramesOf(current, wanted, FRAME_START_BATCH)),
      );
      left -= 1;
      if (left > 0) timer = window.setTimeout(step, FRAME_START_GAP_MS);
    };
    step();
    return () => window.clearTimeout(timer);
  }, [key]);
  return new Set([...live].filter((id) => started.has(id)));
}

/**
 * Which of a scrolled list's rows (`ids`) are within half a screen of what it shows, and those
 * that left lately. `list` goes on the scrolling element, and each row carries `data-near-row`.
 */
export function useNearRows(ids: ReadonlyArray<string>) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [near, setNear] = useState<ReadonlySet<string>>(() => new Set());
  const supported = typeof IntersectionObserver !== "undefined";
  const key = ids.join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- watches the rows against the list's own scrolled box, which the browser reports
  useEffect(() => {
    if (root === null || !supported) return;
    const watcher = new IntersectionObserver(
      (entries) =>
        setNear((current) => {
          const next = new Set(current);
          for (const entry of entries) {
            const id = entry.target.getAttribute("data-near-row");
            if (id === null) continue;
            if (entry.isIntersecting) next.add(id);
            else next.delete(id);
          }
          return next.size === current.size && [...next].every((id) => current.has(id))
            ? current
            : next;
        }),
      { root, rootMargin: "50% 0px" },
    );
    for (const id of key === "" ? [] : key.split("\n")) {
      const row = root.querySelector(`[data-near-row="${CSS.escape(id)}"]`);
      if (row !== null) watcher.observe(row);
    }
    return () => watcher.disconnect();
  }, [root, supported, key]);
  const lingering = useRecentlyLeft(near, FRAME_LINGER_MS);
  return {
    list: setRoot,
    isLive: (id: string) => !supported || near.has(id) || lingering.includes(id),
  };
}

/**
 * What a page shows while its frame is not loaded: a slide's name on its background colour, or a
 * plain tile. Named as the frame would be, so the card reads the same.
 */
export function FrameStandIn({
  body,
  slide,
  name,
  label,
  className,
}: {
  readonly body: string;
  readonly slide: boolean;
  /** The words shown; a slide's own title when absent. */
  readonly name?: string | undefined;
  /** Its accessible name. Absent where the stand-in is hidden from assistive tech. */
  readonly label?: string | undefined;
  readonly className?: string;
}) {
  const paper = slide ? slidePaperColor(body) : null;
  const title =
    name === undefined || name.trim() === "" ? (slide ? boardSlideTitle(body) : "") : name;
  return (
    <div
      role={label === undefined ? undefined : "img"}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
      data-frame-stand-in
      className={cn(
        "grid place-items-center overflow-hidden p-2 text-center",
        paper === null && "bg-muted text-muted-foreground",
        className,
      )}
      style={
        paper === null
          ? undefined
          : { backgroundColor: paper, color: isLightColor(paper) ? "#17141c" : "#ffffff" }
      }
    >
      <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{title}</span>
    </div>
  );
}
