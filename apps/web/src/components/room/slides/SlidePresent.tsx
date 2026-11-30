import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleDotIcon,
  KeyboardIcon,
  LayoutGridIcon,
  LinkIcon,
  MaximizeIcon,
  MinimizeIcon,
  PresentationIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Kbd } from "../../ui/kbd";
import { Switch } from "../../ui/switch";
import { toastManager } from "../../ui/toast";
import { openAudienceWindow } from "./presentWindow";
import { SlideOverview } from "./SlideOverview";
import {
  type PresentAt,
  SLIDE_PRESENT_KEYS,
  type SlidePresentFrameMessage,
  type SlidePresentKey,
  presentAdvanceAfter,
  presentBack,
  presentEnd,
  presentGoto,
  presentNext,
  presentPlace,
  presentShown,
  presentSlideOf,
  presentStart,
  slidePresentKey,
} from "./slidePresent.logic";
import { NOTES_SIZES, SlidePresenterView } from "./SlidePresenterView";
import { type SlidePoint, SlideStage } from "./SlideStage";

const STILL_MS = 2_000;
const NEAR_BOTTOM = 0.8;
const PROGRESS_KEY = "tinkjam:present-progress";
const NOTES_SIZE_KEY = "tinkjam:present-notes-size";

const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A private window may refuse; the choice lasts this presentation.
  }
};

/** Whether the pointer has been still for a moment: the pointer and controls hide. */
function useStill(): readonly [boolean, () => void] {
  const [still, setStill] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const poke = useStableCallback(() => {
    setStill(false);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStill(true), STILL_MS);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the stillness clock on mount and stops it on unmount
  useEffect(() => {
    poke();
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [poke]);
  return [still, poke];
}

const typingIn = (target: EventTarget | null) =>
  target !== null &&
  "closest" in target &&
  typeof target.closest === "function" &&
  target.closest(
    "input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=menu],[role=listbox]",
  ) !== null;
const pressingIn = (target: EventTarget | null) =>
  target !== null &&
  "closest" in target &&
  typeof target.closest === "function" &&
  target.closest("button,a[href],[role=button],[role=switch]") !== null;

/**
 * A deck shown one slide at a time, full screen where the browser allows it, on black. Each slide
 * runs its own scripts in a sandboxed frame and plays its steps and transitions; the slides either
 * side wait loaded. P opens the presenter view here and the audience view in a second window; a
 * slide that changes on the board changes in both.
 */
export function SlidePresent({
  slides,
  slideId,
  title,
  timeScale = 1,
  linkTo,
  onShow,
  onClose,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  /** The slide to start on. One gone from the deck leaves the slide that took its place. */
  readonly slideId: string;
  readonly title: string;
  /** Multiplies every motion's duration, and the wait before a slide moves on by itself. */
  readonly timeScale?: number;
  /** A link that opens this presentation at a slide, for anyone who can open the board. */
  readonly linkTo?: ((slideId: string) => string | null) | undefined;
  readonly onShow: (slideId: string) => void;
  readonly onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const deck = slides.map((slide) => presentSlideOf(slide.id, slide.body));
  const shown = presentShown(deck);
  const shownBodies = shown.flatMap(
    (slide) => slides.find((candidate) => candidate.id === slide.id) ?? [],
  );

  const [wanted, setWanted] = useState<PresentAt | null>(() => presentStart(deck, slideId));
  const [lastIndex, setLastIndex] = useState(0);
  const wantedIndex = wanted === null ? -1 : deck.findIndex((one) => one.id === wanted.slideId);
  if (wantedIndex !== -1 && wantedIndex !== lastIndex) setLastIndex(wantedIndex);
  const near = deck[Math.max(0, Math.min(lastIndex, deck.length - 1))];
  const at: PresentAt | null =
    wanted !== null && wantedIndex !== -1
      ? { slideId: wanted.slideId, step: Math.min(wanted.step, deck[wantedIndex]?.steps ?? 0) }
      : near === undefined
        ? null
        : presentStart(deck, near.id);
  const atRef = useRef(at);
  const direction = useRef<"forward" | "back" | "jump">("forward");
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const place = at === null ? null : presentPlace(deck, at);
  const next = at === null ? null : presentNext(deck, at);

  const [view, setView] = useState<"audience" | "presenter">("audience");
  const [audience, setAudience] = useState<Window | null>(null);
  const [audienceBlocked, setAudienceBlocked] = useState(false);
  const [overview, setOverview] = useState(false);
  const [selected, setSelected] = useState(0);
  const [keysShown, setKeysShown] = useState(false);
  const [laserOn, setLaserOn] = useState(false);
  const [laser, setLaser] = useState<SlidePoint | null>(null);
  const [cover, setCover] = useState<"black" | "white" | null>(null);
  const [progressOn, setProgressOn] = useState(() => stored(PROGRESS_KEY) !== "off");
  const [typed, setTyped] = useState("");
  const [notesSize, setNotesSize] = useState(() => {
    const size = Number(stored(NOTES_SIZE_KEY));
    return NOTES_SIZES.find((one) => one === size) ?? 22;
  });
  const [fullScreen, setFullScreen] = useState(false);
  const [still, poke] = useStill();
  const [stripShown, setStripShown] = useState(true);
  const [stripHeld, setStripHeld] = useState(false);
  const [timer, setTimer] = useState<{ since: number | null; banked: number }>(() => ({
    since: Date.now(),
    banked: 0,
  }));
  const [now, setNow] = useState(() => new Date());

  const stopAdvance = () => {
    if (advance.current !== null) clearTimeout(advance.current);
    advance.current = null;
  };
  const go = useStableCallback((to: PresentAt | null, way: "forward" | "back" | "jump") => {
    if (to === null) return;
    stopAdvance();
    const from = atRef.current;
    if (from !== null && from.slideId === to.slideId && from.step === to.step) return;
    atRef.current = to;
    direction.current = way;
    setWanted(to);
    if (from?.slideId !== to.slideId) onShow(to.slideId);
  });
  const here = () => {
    const mine = atRef.current;
    return mine !== null && deck.some((slide) => slide.id === mine.slideId) ? mine : at;
  };
  const goNext = useStableCallback(() => {
    const from = here();
    if (from !== null) go(presentNext(deck, from), "forward");
  });
  const goBack = useStableCallback(() => {
    const from = here();
    if (from !== null) go(presentBack(deck, from), "back");
  });
  const goNumber = useStableCallback((number: number) => {
    go(presentGoto(deck, number), "jump");
    setOverview(false);
    setTyped("");
  });
  const settled = useStableCallback((reached: PresentAt) => {
    const current = here();
    if (direction.current !== "forward" || current === null) return;
    if (current.slideId !== reached.slideId || current.step !== reached.step) return;
    const wait = presentAdvanceAfter(deck, reached);
    if (wait === null) return;
    stopAdvance();
    advance.current = setTimeout(() => {
      advance.current = null;
      const now = here();
      if (now?.slideId === reached.slideId && now.step === reached.step) goNext();
    }, wait * timeScale);
  });

  const closeAudience = () => {
    audience?.close();
    setAudience(null);
  };
  const leave = useStableCallback(() => {
    stopAdvance();
    closeAudience();
    if (document.fullscreenElement !== null) void document.exitFullscreen().catch(() => undefined);
    onClose();
  });
  const openAudience = useStableCallback(() => {
    if (audience !== null && !audience.closed) {
      audience.focus();
      return;
    }
    const opened = openAudienceWindow(title);
    setAudience(opened);
    setAudienceBlocked(opened === null);
  });
  const togglePresenter = useStableCallback(() => {
    if (view === "presenter") {
      closeAudience();
      setView("audience");
      return;
    }
    setView("presenter");
    openAudience();
  });
  const toggleFullScreen = (doc: Document) => {
    if (doc.fullscreenElement !== null) {
      void doc.exitFullscreen().catch(() => undefined);
      return;
    }
    void doc.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const copyLink = useStableCallback(() => {
    const current = here();
    const link = current === null ? null : (linkTo?.(current.slideId) ?? null);
    if (link === null) return;
    void navigator.clipboard.writeText(link).then(
      () =>
        toastManager.add({
          type: "success",
          title: "Link copied",
          description: "It opens these slides at this slide, for anyone who can open the board.",
        }),
      () => toastManager.add({ type: "error", title: "Could not copy the link" }),
    );
  });

  const act = useStableCallback((key: SlidePresentKey, raw: string, doc: Document) => {
    if (keysShown && key !== "full-screen") {
      setKeysShown(false);
      if (key === "keys" || key === "leave") return;
    }
    if (overview) {
      const columns = Math.max(1, Math.floor((doc.documentElement.clientWidth - 32) / 264));
      const moveBy = (by: number) =>
        setSelected((index) => Math.max(0, Math.min(shown.length - 1, index + by)));
      if (raw === "ArrowRight") return moveBy(1);
      if (raw === "ArrowLeft") return moveBy(-1);
      if (raw === "ArrowDown") return moveBy(columns);
      if (raw === "ArrowUp") return moveBy(-columns);
      if ((raw === "Enter" || raw === " ") && typed === "") return goNumber(selected + 1);
      if (key === "leave" || key === "overview") {
        setOverview(false);
        setTyped("");
        return;
      }
    }
    if (key !== "go" && !(raw === "Enter" && typed !== "")) setTyped("");
    switch (key) {
      case "go": {
        const number = `${typed}${raw}`.slice(-3);
        setTyped(number);
        if (overview) setSelected(Math.max(0, Math.min(shown.length - 1, Number(number) - 1)));
        return;
      }
      case "next":
        if (raw === "Enter" && typed !== "") return goNumber(Number(typed));
        if (cover !== null) return setCover(null);
        return goNext();
      case "previous":
        if (cover !== null) return setCover(null);
        return goBack();
      case "first":
        return go(presentEnd(deck, "first"), "jump");
      case "last":
        return go(presentEnd(deck, "last"), "jump");
      case "leave":
        if (typed !== "") return setTyped("");
        if (cover !== null) return setCover(null);
        if (laserOn) return setLaserOn(false);
        return leave();
      case "full-screen":
        return toggleFullScreen(doc);
      case "presenter":
        return togglePresenter();
      case "overview": {
        const index = shown.findIndex((slide) => slide.id === here()?.slideId);
        setSelected(Math.max(0, index));
        return setOverview(true);
      }
      case "laser":
        setLaser(null);
        return setLaserOn((on) => !on);
      case "black":
      case "white":
        return setCover((now) => (now === key ? null : key));
      case "keys":
        return setKeysShown(true);
    }
  });
  const keyed = useStableCallback((event: KeyboardEvent) => {
    if (typingIn(event.target)) return;
    const key = slidePresentKey(event);
    if (key === null) return;
    if ((event.key === " " || event.key === "Enter") && pressingIn(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    act(key, event.key, event.view?.document ?? document);
  });
  const moved = useStableCallback((y: number) => {
    poke();
    setStripShown(y >= NEAR_BOTTOM || stripHeld);
  });
  const framed = useStableCallback((message: SlidePresentFrameMessage, doc: Document) => {
    if (message.type === "key") {
      const key = slidePresentKey({
        key: message.key,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
      });
      if (key !== null) act(key, message.key, doc);
    } else if (message.type === "click") {
      if (cover !== null) setCover(null);
      else goNext();
    } else {
      moved(message.y);
    }
  });
  const pointed = useStableCallback((point: SlidePoint | null, click: boolean) => {
    poke();
    setLaser(point);
    if (click) goNext();
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears the keyboard on the whole page and full screen changes, outside React, and asks for full screen once on start
  useEffect(() => {
    const screenChanged = () => setFullScreen(document.fullscreenElement !== null);
    window.addEventListener("keydown", keyed, true);
    document.addEventListener("fullscreenchange", screenChanged);
    rootRef.current?.focus({ preventScroll: true });
    if (document.fullscreenEnabled && document.fullscreenElement === null) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
    return () => {
      window.removeEventListener("keydown", keyed, true);
      document.removeEventListener("fullscreenchange", screenChanged);
      if (advance.current !== null) clearTimeout(advance.current);
    };
  }, [keyed]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the audience window is outside React: hears its keyboard, notices it closing, and closes it when Present ends
  useEffect(() => {
    if (audience === null) return;
    const closed = () => {
      // A reload of the window fires this too; it is closed once the event is over.
      setTimeout(() => {
        if (audience.closed) setAudience((now) => (now === audience ? null : now));
      }, 0);
    };
    audience.addEventListener("keydown", keyed, true);
    audience.addEventListener("pagehide", closed);
    window.addEventListener("pagehide", closeOnLeave);
    function closeOnLeave() {
      audience?.close();
    }
    return () => {
      audience.removeEventListener("keydown", keyed, true);
      audience.removeEventListener("pagehide", closed);
      window.removeEventListener("pagehide", closeOnLeave);
    };
  }, [audience, keyed]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the presenter's timer and clock tick once a second while they are shown
  useEffect(() => {
    if (view !== "presenter") return;
    const tick = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(tick);
  }, [view]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the audience window closes with Present, which React cannot do for a window
  useEffect(() => () => audience?.close(), [audience]);

  const strip = stripShown && (!still || stripHeld);
  const holdStrip = (held: boolean) => {
    setStripHeld(held);
    if (held) setStripShown(true);
  };
  const elapsed = timer.banked + (timer.since === null ? 0 : now.getTime() - timer.since);
  const label = place === null ? "No slides" : `Slide ${place.number} of ${place.total}`;
  const audienceOpen = audience !== null && !audience.closed;
  const mainPrimary = view === "audience" || !audienceOpen;
  const tools = (
    <>
      <ToolButton label="All slides" shortcut="G" onClick={() => act("overview", "g", document)}>
        <LayoutGridIcon />
      </ToolButton>
      <ToolButton
        label="Laser pointer"
        shortcut="L"
        pressed={laserOn}
        onClick={() => act("laser", "l", document)}
      >
        <CircleDotIcon />
      </ToolButton>
      {linkTo === undefined ? null : (
        <ToolButton label="Copy link to present" onClick={copyLink}>
          <LinkIcon />
        </ToolButton>
      )}
      <ToolButton label="Keyboard shortcuts" shortcut="?" onClick={() => setKeysShown(true)}>
        <KeyboardIcon />
      </ToolButton>
    </>
  );

  const stage = (primary: boolean, doc: () => Document, cursorHidden: boolean) => (
    <SlideStage
      slides={slides}
      deck={deck}
      at={at}
      label={label}
      timeScale={timeScale}
      cursorHidden={cursorHidden}
      laser={laserOn ? laser : null}
      cover={cover}
      progress={progressOn && place !== null ? place.progress : null}
      onSettled={primary ? settled : undefined}
      onFrame={(message) => {
        if (primary || message.type === "key") framed(message, doc());
      }}
      onPointer={laserOn ? pointed : undefined}
      className="absolute inset-0"
    />
  );

  return (
    <>
      {createPortal(
        <div
          ref={rootRef}
          role="dialog"
          aria-modal
          aria-label={`Presenting ${title}`}
          tabIndex={-1}
          className={cn(
            "fixed inset-0 z-[80] overflow-hidden bg-black outline-none",
            still && view === "audience" && "cursor-none",
          )}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            moved((event.clientY - box.top) / Math.max(1, box.height));
          }}
          data-slide-present-view
        >
          {at === null ? (
            <p className="absolute inset-0 grid place-items-center text-sm text-white/65">
              There are no slides to show.
            </p>
          ) : view === "presenter" && place !== null ? (
            <SlidePresenterView
              slides={slides}
              deck={deck}
              at={at}
              next={next === null || next === at ? null : next}
              place={place}
              notes={deck.find((slide) => slide.id === at.slideId)?.notes ?? ""}
              notesSize={notesSize}
              elapsed={elapsed}
              timing={timer.since !== null}
              now={now}
              timeScale={timeScale}
              primary={!audienceOpen}
              audience={audienceOpen ? "open" : audienceBlocked ? "blocked" : "closed"}
              tools={
                <>
                  {tools}
                  <ToolButton label="Leave presenter view" shortcut="P" onClick={togglePresenter}>
                    <PresentationIcon />
                  </ToolButton>
                </>
              }
              laser={laserOn ? laser : null}
              onPointer={laserOn ? pointed : undefined}
              onNotesSize={(by) => {
                const index = NOTES_SIZES.findIndex((size) => size === notesSize);
                const size = NOTES_SIZES[Math.max(0, Math.min(NOTES_SIZES.length - 1, index + by))];
                if (size === undefined) return;
                setNotesSize(size);
                store(NOTES_SIZE_KEY, String(size));
              }}
              onTiming={() =>
                setTimer((now) =>
                  now.since === null
                    ? { since: Date.now(), banked: now.banked }
                    : { since: null, banked: now.banked + Date.now() - now.since },
                )
              }
              onResetTimer={() =>
                setTimer((now) => ({ since: now.since === null ? null : Date.now(), banked: 0 }))
              }
              onBack={goBack}
              onNext={goNext}
              onAudience={openAudience}
              onClose={leave}
              onSettled={settled}
              onFrameKey={(key) => framed({ type: "key", key }, document)}
            />
          ) : (
            stage(mainPrimary, () => document, still)
          )}
          {view === "audience" && at !== null ? (
            <div
              className={cn(
                "absolute inset-x-0 bottom-0 z-10 flex justify-center pt-10 pb-6 transition-opacity duration-200",
                strip ? "opacity-100" : "pointer-events-none opacity-0",
              )}
              onPointerEnter={() => holdStrip(true)}
              onPointerLeave={() => holdStrip(false)}
              onFocus={() => holdStrip(true)}
              onBlur={() => holdStrip(false)}
            >
              <div
                role="toolbar"
                aria-label="Presenting"
                className="flex items-center gap-1 rounded-full bg-black/75 p-1 text-white/80 shadow-sm ring-1 ring-white/15"
              >
                <ToolButton label="Back" shortcut="←" disabled={place?.atStart} onClick={goBack}>
                  <ChevronLeftIcon />
                </ToolButton>
                <span className="min-w-16 text-center text-xs tabular-nums" aria-live="polite">
                  {place === null ? "" : `${place.number} / ${place.total}`}
                  {place !== null && place.steps > 0 ? (
                    <span className="text-white/45">
                      {" "}
                      · {place.step}/{place.steps}
                    </span>
                  ) : null}
                </span>
                <ToolButton label="Next" shortcut="→" disabled={place?.atEnd} onClick={goNext}>
                  <ChevronRightIcon />
                </ToolButton>
                <div className="mx-1 h-4 w-px bg-white/15" />
                {tools}
                <ToolButton label="Presenter view" shortcut="P" onClick={togglePresenter}>
                  <PresentationIcon />
                </ToolButton>
                <ToolButton
                  label={fullScreen ? "Leave full screen" : "Full screen"}
                  shortcut="F"
                  onClick={() => toggleFullScreen(document)}
                >
                  {fullScreen ? <MinimizeIcon /> : <MaximizeIcon />}
                </ToolButton>
                <div className="mx-1 h-4 w-px bg-white/15" />
                <ToolButton label="Stop presenting" shortcut="Esc" onClick={leave}>
                  <XIcon />
                </ToolButton>
              </div>
            </div>
          ) : null}
          {typed !== "" && !overview ? (
            <p
              className="absolute top-5 left-5 z-30 rounded-md bg-black/75 px-3 py-1.5 text-sm text-white tabular-nums ring-1 ring-white/15"
              aria-live="polite"
            >
              Go to slide {typed}
            </p>
          ) : null}
          {overview ? (
            <SlideOverview
              slides={shownBodies}
              current={at?.slideId}
              selected={selected}
              typed={typed}
              onGo={goNumber}
              onClose={() => setOverview(false)}
            />
          ) : null}
          {keysShown ? (
            <KeysSheet
              progress={progressOn}
              onProgress={(on) => {
                setProgressOn(on);
                store(PROGRESS_KEY, on ? "on" : "off");
              }}
              onClose={() => setKeysShown(false)}
            />
          ) : null}
        </div>,
        document.body,
      )}
      {audienceOpen && view === "presenter"
        ? createPortal(
            <AudienceWindow onFullScreen={() => toggleFullScreen(audience.document)}>
              {(cursorHidden) => stage(true, () => audience.document, cursorHidden)}
            </AudienceWindow>,
            audience.document.body,
          )
        : null}
    </>
  );
}

function ToolButton({
  label,
  shortcut,
  pressed,
  disabled,
  onClick,
  children,
}: {
  readonly label: string;
  readonly shortcut?: string;
  readonly pressed?: boolean;
  readonly disabled?: boolean | undefined;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Button
      size="icon-sm"
      variant={pressed === true ? "default" : "overlay"}
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut === undefined ? label : `${label} (${shortcut})`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** The audience window: the stage alone, its pointer hidden once still, full screen on F. */
function AudienceWindow({
  onFullScreen,
  children,
}: {
  readonly onFullScreen: () => void;
  readonly children: (cursorHidden: boolean) => ReactNode;
}) {
  const [still, poke] = useStill();
  return (
    <div
      className={cn("fixed inset-0 bg-black", still && "cursor-none")}
      onPointerMove={poke}
      data-slide-audience
    >
      {children(still)}
      <div
        className={cn(
          "absolute inset-x-0 bottom-6 z-10 flex justify-center transition-opacity duration-200",
          still ? "pointer-events-none opacity-0" : "opacity-100",
        )}
      >
        <div className="flex items-center gap-2 rounded-full bg-black/75 py-1 pr-1 pl-4 text-xs text-white/75 ring-1 ring-white/15">
          Move this window to the projector, then
          <Button size="sm" variant="overlay" onClick={onFullScreen}>
            <MaximizeIcon />
            Full screen
          </Button>
        </div>
      </div>
    </div>
  );
}

function KeysSheet({
  progress,
  onProgress,
  onClose,
}: {
  readonly progress: boolean;
  readonly onProgress: (on: boolean) => void;
  readonly onClose: () => void;
}) {
  return (
    <div
      className="absolute inset-0 z-30 grid place-items-center bg-black/60"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-label="Keyboard shortcuts"
        className="w-[min(420px,calc(100vw-32px))] rounded-xl bg-popover p-5 text-popover-foreground shadow-lg ring-1 ring-border"
      >
        <div className="mb-3 flex items-center">
          <h2 className="text-sm font-medium">Keyboard shortcuts</h2>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label="Close"
            className="ml-auto"
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {SLIDE_PRESENT_KEYS.map((row) => (
            <div key={row.does} className="contents">
              <dt className="flex gap-1">
                {row.keys.split("  ").map((key) => (
                  <Kbd key={key} variant="outline">
                    {key}
                  </Kbd>
                ))}
              </dt>
              <dd className="text-muted-foreground">{row.does}</dd>
            </div>
          ))}
        </dl>
        <label className="mt-4 flex items-center gap-3 border-t border-border pt-4 text-sm">
          <Switch checked={progress} onCheckedChange={onProgress} />
          Show progress along the bottom
        </label>
      </section>
    </div>
  );
}
