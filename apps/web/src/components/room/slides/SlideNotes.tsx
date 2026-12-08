import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";

import { SLIDE_NOTES_MAX_LENGTH } from "./slideMotion.logic";

const SAVE_DELAY = 700;
const HEIGHT_KEY = "tinkjam:slide-notes-height";
const OPEN_KEY = "tinkjam:slide-notes-open";
const LEAST = 44;
const MOST = 480;
const NEAR_LIMIT = SLIDE_NOTES_MAX_LENGTH - 300;

const remembered = <Value,>(
  key: string,
  read: (stored: string) => Value | null,
  fallback: Value,
) => {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === null ? fallback : (read(stored) ?? fallback);
  } catch {
    return fallback;
  }
};
const remember = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Remembering is a convenience.
  }
};

/**
 * The open slide's speaker notes, under the canvas: typed changes are applied a moment after the
 * last key, or when the field is left. It can be folded away and its height dragged.
 */
export function SlideNotes({
  notes,
  width,
  onCommit,
}: {
  readonly notes: string;
  /** The slide's drawn width, which the notes keep to where the window has the room. */
  readonly width?: number | undefined;
  readonly onCommit: (notes: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(() => remembered(OPEN_KEY, (stored) => stored !== "0", true));
  const [height, setHeight] = useState(() =>
    remembered(
      HEIGHT_KEY,
      (stored) => {
        const value = Number(stored);
        return Number.isFinite(value) ? Math.min(MOST, Math.max(LEAST, value)) : null;
      },
      LEAST,
    ),
  );
  const timerRef = useRef(0);
  const commit = (text: string) => {
    window.clearTimeout(timerRef.current);
    onCommit(text);
  };
  const text = draft ?? notes;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    remember(OPEN_KEY, next ? "1" : "0");
  };
  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = height;
    let last = startHeight;
    const move = (moved: PointerEvent) => {
      last = Math.min(MOST, Math.max(LEAST, startHeight + startY - moved.clientY));
      setHeight(last);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      remember(HEIGHT_KEY, String(Math.round(last)));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };
  return (
    <section
      aria-label="Speaker notes"
      className="relative mx-auto flex w-full max-w-[calc(100%-2rem)] min-w-0 shrink-0 flex-col rounded-lg bg-background ring-1 ring-border max-md:max-w-[calc(100%-1rem)]"
      style={width === undefined ? undefined : { width: Math.max(width, 280) }}
    >
      {open ? (
        <div
          aria-hidden
          className="absolute inset-x-0 -top-1 z-10 h-2 cursor-ns-resize"
          onPointerDown={resize}
        />
      ) : null}
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 px-3.5">
        <button
          type="button"
          aria-expanded={open}
          className="flex cursor-pointer items-center gap-1.5 rounded-sm text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={toggle}
        >
          {open ? (
            <ChevronDownIcon aria-hidden className="size-3.5 text-faint" />
          ) : (
            <ChevronUpIcon aria-hidden className="size-3.5 text-faint" />
          )}
          Speaker notes
        </button>
        {text.length >= NEAR_LIMIT ? (
          <span
            className={cn(
              "font-mono text-2xs tabular-nums",
              text.length >= SLIDE_NOTES_MAX_LENGTH ? "text-destructive-foreground" : "text-faint",
            )}
          >
            {text.length.toLocaleString()} / {SLIDE_NOTES_MAX_LENGTH.toLocaleString()}
          </span>
        ) : null}
      </div>
      {open ? (
        <textarea
          aria-label="Speaker notes"
          placeholder="What to say on this slide. Only you see these while presenting."
          className="w-full resize-none bg-transparent px-3.5 pb-3 text-ui-sm leading-relaxed text-muted-foreground outline-none placeholder:text-placeholder focus:text-foreground"
          style={{ height }}
          maxLength={SLIDE_NOTES_MAX_LENGTH}
          value={text}
          data-slide-notes
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => onCommit(next), SAVE_DELAY);
          }}
          onBlur={() => {
            if (draft !== null) commit(draft);
            setDraft(null);
          }}
        />
      ) : null}
    </section>
  );
}
