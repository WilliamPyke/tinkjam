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
import {
  type GuestId,
  ROOM_PRESENT_REACTIONS,
  type RoomPresentReaction,
  type RoomPresenting,
} from "@t3tools/contracts";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Kbd } from "../../ui/kbd";
import { Switch } from "../../ui/switch";
import { toastManager } from "../../ui/toast";
import { type PresentLink, presentLinkNote } from "./presentLink";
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
import { PresentReactions } from "./PresentReactions";
import { type SlidePoint, SlideStage } from "./SlideStage";

const STILL_MS = 2_000;
/** How long the controls stay after a tap asks for them, with no pointer to keep them. */
const TOUCH_SHOWN_MS = 4_000;
const NOTICE_MS = 6_000;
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
function useStill(): readonly [boolean, (ms?: unknown) => void] {
  const [still, setStill] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const poke = useStableCallback((ms?: unknown) => {
    setStill(false);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStill(true), typeof ms === "number" ? ms : STILL_MS);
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

/** Presenting to the others on the board, or following whoever presents this deck. */
export interface SlidePresentLive {
  /** This deck's presentation now, by anyone; null while nobody presents it. */
  readonly show: RoomPresenting | null;
  readonly me: GuestId | null;
  readonly canPresent: boolean;
  /** Opened to follow: from a link to present, or the board's Follow. */
  readonly follow: boolean;
  readonly nameOf: (guestId: GuestId) => string;
  /** Names this page to the board; null until it is known, and new after a reconnect. */
  readonly stream: string | null;
  readonly reaction: { readonly reaction: string; readonly count: number } | null;
  readonly present: (
    at: PresentAt,
    laser: SlidePoint | null,
    takeOver: boolean,
  ) => Promise<"ok" | "taken" | "failed">;
  readonly stop: () => void;
  readonly following: (on: boolean) => void;
  /** Sends a reaction if the board takes one now; how long until the next may go, in ms. */
  readonly react: (reaction: RoomPresentReaction) => number;
}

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
  live,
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
  readonly linkTo?: ((slideId: string) => PresentLink | null) | undefined;
  readonly live?: SlidePresentLive | undefined;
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
  const show = live?.show ?? null;
  const [mode, setMode] = useState<"presenting" | "following" | "alone">(() =>
    live === undefined
      ? "alone"
      : live.follow || (show !== null && show.guestId !== live.me)
        ? "following"
        : live.canPresent
          ? "presenting"
          : "alone",
  );
  const [away, setAway] = useState(false);
  const [followed, setFollowed] = useState<GuestId | null>(null);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  // Whether the board showed this page presenting yet: until then, another presenter is old news.
  const [claimed, setClaimed] = useState(false);
  // The reaction buttons rest while the board would refuse another.
  const [reactionsRest, setReactionsRest] = useState(false);
  const react = (reaction: RoomPresentReaction) => {
    const wait = live?.react(reaction) ?? 0;
    if (wait <= 0) return;
    setReactionsRest(true);
    setTimeout(() => setReactionsRest(false), wait);
  };
  const nameOf = (guestId: GuestId) => live?.nameOf(guestId) ?? "Someone";
  if (mode === "presenting" && !claimed && show !== null && show.guestId === live?.me) {
    setClaimed(true);
  } else if (mode === "presenting" && claimed && show !== null && show.guestId !== live?.me) {
    setMode("following");
    setClaimed(false);
    setAway(false);
    setFollowed(show.guestId);
    setLiveNotice(`${nameOf(show.guestId)} took over presenting`);
  } else if (mode === "following" && show !== null && followed !== show.guestId) {
    setFollowed(show.guestId);
  } else if (mode === "following" && show === null && followed !== null) {
    setMode("alone");
    setAway(false);
    setFollowed(null);
    setLiveNotice(`${nameOf(followed)} stopped presenting`);
  }
  const tracking = mode === "following" && show !== null && !away;
  const presenterAt = tracking ? { slideId: show.slideId, step: show.step } : null;

  const stopAdvance = () => {
    if (advance.current !== null) clearTimeout(advance.current);
    advance.current = null;
  };
  const go = useStableCallback((to: PresentAt | null, way: "forward" | "back" | "jump") => {
    if (to === null) return;
    // Moving anywhere the presenter is not steps away from them, until "Back to presenter".
    if (tracking && (to.slideId !== show.slideId || to.step !== show.step)) setAway(true);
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
    // A follower's slides move on with the presenter's, never by themselves.
    if (tracking) return;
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
    void navigator.clipboard.writeText(link.url).then(
      () =>
        toastManager.add({
          type: "success",
          title: "Link copied",
          description: presentLinkNote(link),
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
  const showControls = () => {
    poke(TOUCH_SHOWN_MS);
    setStripShown(true);
  };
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
      // A tap at the bottom edge, or by someone following along, asks for the controls instead.
      if (message.touch && (message.y >= NEAR_BOTTOM || tracking)) showControls();
      else if (cover !== null) setCover(null);
      else goNext();
    } else if (message.type === "swipe") {
      if (message.forward) goNext();
      else goBack();
    } else if (message.type === "controls") {
      showControls();
    } else if (message.type === "link") {
      (doc.defaultView ?? window).open(message.href, "_blank", "noopener,noreferrer");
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

  const laserShown = laserOn ? laser : null;
  const announce = useStableCallback((to: PresentAt, laserAt: SlidePoint | null) => {
    void live?.present(to, laserAt, false).then((answer) => {
      if (answer !== "taken") return;
      setMode("following");
      setClaimed(false);
      setLiveNotice("Someone else is presenting these slides");
    });
  });
  const stream = live?.stream ?? null;
  const announcing = live !== undefined && mode === "presenting";
  const [atSlide, atStep, laserX, laserY] = [at?.slideId, at?.step, laserShown?.x, laserShown?.y];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board host where this presentation is, for everyone following it
  useEffect(() => {
    if (!announcing || stream === null || atSlide === undefined || atStep === undefined) return;
    const laserAt = laserX === undefined || laserY === undefined ? null : { x: laserX, y: laserY };
    announce({ slideId: atSlide, step: atStep }, laserAt);
  }, [announce, announcing, stream, atSlide, atStep, laserX, laserY]);
  const stopLive = useStableCallback(() => live?.stop());
  const presentingLive = live !== undefined && mode === "presenting";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ends the presentation on the board host when this page stops presenting
  useEffect(() => {
    if (!presentingLive) return;
    return () => stopLive();
  }, [presentingLive, stopLive]);
  const followLive = useStableCallback((on: boolean) => live?.following(on));
  // Followed again whoever presents now, and from a page that reconnected.
  const followingGuest =
    live !== undefined && mode === "following" ? (show?.guestId ?? null) : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board host this page follows, so the presenter sees how many do
  useEffect(() => {
    if (followingGuest === null || stream === null) return;
    followLive(true);
    return () => followLive(false);
  }, [followingGuest, followLive, stream]);
  const [presenterSlide, presenterStep] = [presenterAt?.slideId, presenterAt?.step];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves with the presenter, whose place arrives from the board host
  useEffect(() => {
    if (presenterSlide === undefined || presenterStep === undefined) return;
    go({ slideId: presenterSlide, step: presenterStep }, "jump");
  }, [go, presenterSlide, presenterStep]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a notice about the presenter goes after a few seconds
  useEffect(() => {
    if (liveNotice === null) return;
    const timeout = setTimeout(() => setLiveNotice(null), NOTICE_MS);
    return () => clearTimeout(timeout);
  }, [liveNotice]);
  const takeOver = useStableCallback(() => {
    const from = here();
    if (live === undefined || from === null) return;
    void live.present(from, null, true).then((answer) => {
      if (answer !== "ok") return;
      setMode("presenting");
      setAway(false);
      setFollowed(null);
    });
  });
  const followedLaser =
    tracking && show.laser !== undefined && show.slideId === at?.slideId ? show.laser : null;
  const livePill = ((): {
    readonly text: string;
    readonly action?: { readonly label: string; readonly onClick: () => void };
    readonly reactions?: boolean;
    readonly fades: boolean;
  } | null => {
    if (liveNotice !== null) return { text: liveNotice, fades: false };
    if (live === undefined) return null;
    if (mode === "presenting" && claimed && show !== null) {
      return {
        text: show.followers === 0 ? "No one following yet" : `${show.followers} following`,
        fades: true,
      };
    }
    if (show === null) return null;
    const name = nameOf(show.guestId);
    if (mode === "following" && away) {
      const number = presentPlace(deck, { slideId: show.slideId, step: show.step })?.number;
      return {
        text: number === undefined ? `${name} is presenting` : `${name} is on slide ${number}`,
        action: { label: "Back to presenter", onClick: () => setAway(false) },
        fades: false,
      };
    }
    if (mode === "following") {
      return {
        text: `Following ${name}`,
        ...(live.canPresent ? { action: { label: "Take over", onClick: takeOver } } : {}),
        reactions: true,
        fades: true,
      };
    }
    return {
      text: `${name} is presenting`,
      action: {
        label: "Follow",
        onClick: () => {
          setMode("following");
          setAway(false);
        },
      },
      fades: true,
    };
  })();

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
      laser={laserOn ? laser : followedLaser}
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
              laser={laserOn ? laser : followedLaser}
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
                className="flex max-w-[calc(100vw-1rem)] items-center gap-1 rounded-full bg-black/75 p-1 text-white/80 shadow-sm ring-1 ring-white/15 max-sm:gap-0"
              >
                <ToolButton label="Back" shortcut="←" disabled={place?.atStart} onClick={goBack}>
                  <ChevronLeftIcon />
                </ToolButton>
                <span
                  className="min-w-16 text-center text-xs tabular-nums max-sm:min-w-10"
                  aria-live="polite"
                >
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
                <div className="mx-1 h-4 w-px shrink-0 bg-white/15 max-sm:mx-0.5" />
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
                <div className="mx-1 h-4 w-px shrink-0 bg-white/15 max-sm:mx-0.5" />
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
          {livePill === null ? null : (
            <div
              className={cn(
                "absolute top-5 left-1/2 z-20 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-black/75 py-1 ps-4 pe-1 text-xs text-white/80 ring-1 ring-white/15 transition-opacity duration-200",
                livePill.fades && still ? "pointer-events-none opacity-0" : "opacity-100",
                livePill.action === undefined && livePill.reactions !== true && "py-1.5 pe-4",
              )}
              data-slide-present-live
            >
              <span role="status" className="truncate">
                {livePill.text}
              </span>
              {livePill.reactions === true ? (
                <div className="flex items-center" role="group" aria-label="React">
                  {ROOM_PRESENT_REACTIONS.map((reaction) => (
                    <Button
                      key={reaction}
                      size="icon-xs"
                      variant="overlay"
                      aria-label={`React ${reaction}`}
                      disabled={reactionsRest}
                      onClick={() => react(reaction)}
                    >
                      {reaction}
                    </Button>
                  ))}
                </div>
              ) : null}
              {livePill.action === undefined ? null : (
                <Button size="xs" variant="overlay" onClick={livePill.action.onClick}>
                  {livePill.action.label}
                </Button>
              )}
            </div>
          )}
          {live === undefined ? null : <PresentReactions reaction={live.reaction} />}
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
