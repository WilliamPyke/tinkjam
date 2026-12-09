import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleDotIcon,
  KeyboardIcon,
  LayoutGridIcon,
  LinkIcon,
  MaximizeIcon,
  MessageCircleQuestionIcon,
  MinimizeIcon,
  PenLineIcon,
  PresentationIcon,
  XIcon,
} from "lucide-react";
import {
  type GuestId,
  ROOM_PRESENT_REACTIONS,
  type RoomPresentReaction,
  type RoomPresenting,
  type RoomQuestion,
  type RoomStroke,
} from "@t3tools/contracts";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";

import { Button } from "../../ui/button";
import { Kbd } from "../../ui/kbd";
import { Switch } from "../../ui/switch";
import { toastManager } from "../../ui/toast";
import { type PresentLink, presentLinkNote } from "./presentLink";
import { openAudienceWindow } from "./presentWindow";
import { SlideOverview } from "./SlideOverview";
import {
  type PresentAnswer,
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
import {
  type SlidePlayAt,
  slidePlayFor,
  slidePlaySame,
  type SlidePlaysHeard,
  slidePlaysHeard,
  type SlidePlayState,
} from "./slidePlay.logic";
import {
  type PresentDrawLink,
  PresentInk,
  type PresentPen,
  PresentPenBar,
  type PresentTool,
  usePresentDrawing,
} from "./PresentDraw";
import { PresentEndSheet, presentKeptResults, presentQuestionsText } from "./PresentEnd";
import { PresentFollowerDock, PresentFollowerLayout } from "./PresentFollowerDock";
import { PresentReactions } from "./PresentReactions";
import {
  askerName,
  PresentQuestionOnScreen,
  PresentQuestionsHost,
  type PresentQuestionsLink,
} from "./PresentQuestions";
import {
  type PresentPollLink,
  PresentPollsHost,
  presentPollsOf,
  presentPollsWith,
  usePresentPollsOpen,
} from "./PresentPoll";
import { type SlidePoint, SlideStage } from "./SlideStage";
import { usePlayerFocused } from "./SlideVideoLayer";
import { PRESENT_BUTTON, PRESENT_FLOAT, PRESENT_TOOL } from "./presentChrome";

const STILL_MS = 2_000;
/** How long the controls stay after a tap asks for them, with no pointer to keep them. */
const TOUCH_SHOWN_MS = 4_000;
const NOTICE_MS = 6_000;
const NEAR_BOTTOM = 0.8;
const PROGRESS_KEY = "tinkjam:present-progress";
const NO_STROKES: ReadonlyArray<RoomStroke> = [];
const NOTES_SIZE_KEY = "tinkjam:present-notes-size";
const NO_PLAYS: ReadonlyMap<string, SlidePlayState> = new Map();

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
export interface SlidePresentLive extends PresentDrawLink, PresentPollLink, PresentQuestionsLink {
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
  /** `resume` takes back the presentation this page left when its connection dropped. */
  readonly present: (
    at: PresentAt,
    laser: SlidePoint | null,
    takeOver: boolean,
    resume?: true,
    /** What the shown slide's interactive pieces show, for everyone following. */
    play?: SlidePlayAt | null,
  ) => Promise<PresentAnswer>;
  readonly stop: () => void;
  /** This page, presenting, is going away: the presentation waits for it as when it drops. */
  readonly leave: () => void;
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
  step = 0,
  title,
  timeScale = 1,
  linkTo,
  live,
  onShow,
  onClose,
  onKeepResults,
}: {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  /** The slide to start on. One gone from the deck leaves the slide that took its place. */
  readonly slideId: string;
  /** The step of that slide to start on, as where a presentation this person left had got to. */
  readonly step?: number | undefined;
  readonly title: string;
  /** Multiplies every motion's duration, and the wait before a slide moves on by itself. */
  readonly timeScale?: number;
  /** A link that opens this presentation at a slide, for anyone who can open the board. */
  readonly linkTo?: ((slideId: string) => PresentLink | null) | undefined;
  readonly live?: SlidePresentLive | undefined;
  readonly onShow: (slideId: string) => void;
  readonly onClose: () => void;
  /** Writes a slide with its polls' final counts kept on it, as the presenter's own edit. */
  readonly onKeepResults?: ((slideId: string, body: string) => void) | undefined;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const deck = slides.map((slide) => presentSlideOf(slide.id, slide.body));
  const shown = presentShown(deck);
  const shownBodies = shown.flatMap(
    (slide) => slides.find((candidate) => candidate.id === slide.id) ?? [],
  );

  const [wanted, setWanted] = useState<PresentAt | null>(() => presentStart(deck, slideId, step));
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
  const [tool, setTool] = useState<PresentTool | null>(null);
  const [pen, setPen] = useState<PresentPen>({ ink: "red", pen: "thin" });
  const [cover, setCover] = useState<"black" | "white" | null>(null);
  const [progressOn, setProgressOn] = useState(() => stored(PROGRESS_KEY) !== "off");
  const [typed, setTyped] = useState("");
  const [notesSize, setNotesSize] = useState(() => {
    const size = Number(stored(NOTES_SIZE_KEY));
    return NOTES_SIZES.find((one) => one === size) ?? 22;
  });
  const [fullScreen, setFullScreen] = useState(false);
  const [still, poke] = useStill();
  const playerFocused = usePlayerFocused(() => ({ view: window, frame: null }));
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
      : // A presenter whose page is gone holds nobody back from presenting.
        live.follow || (show !== null && show.guestId !== live.me && show.away !== true)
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
  // The stream the board last took as presenting: polls and the pen go only once it did.
  const [accepted, setAccepted] = useState<string | null>(null);
  // The stream this page presented on, kept across a reconnect to take the presentation back.
  const presentedOn = useRef<string | null>(null);
  // The presentation ended while this page's connection was down.
  const [endedAway, setEndedAway] = useState(false);
  const [presenterAway, setPresenterAway] = useState(false);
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
  if ((show?.away === true) !== presenterAway) {
    setPresenterAway(show?.away === true);
    // The presenter is back: everyone following goes to where they are.
    if (show?.away !== true) setAway(false);
  }
  const tracking = mode === "following" && show !== null && !away;
  // What each slide's interactive pieces show for the length of the presentation: as this page
  // left them, and as the presenter did (every slide's when this page came in, then each slide as
  // they show it). Someone following sees the presenter's; on their own, their own first.
  const [mine, setMine] = useState(NO_PLAYS);
  const kept = live?.audience?.plays ?? NO_PLAYS;
  const [theirs, setTheirs] = useState<SlidePlaysHeard>({ kept, slides: NO_PLAYS });
  const heard = slidePlaysHeard(theirs, kept, show);
  if (heard !== theirs) setTheirs(heard);
  const stagePlay =
    at === null
      ? null
      : {
          states: new Map(
            deck.map(
              (slide) =>
                [
                  slide.id,
                  slidePlayFor(slide.id, { heard, mine, tracking, alone: mode === "alone" }),
                ] as const,
            ),
          ),
          interactive: !tracking,
        };
  const onPlay = useStableCallback((slideId: string, state: SlidePlayState) => {
    if (tracking) return;
    setMine((now) => {
      const before = now.get(slideId);
      return before !== undefined && slidePlaySame(before, state)
        ? now
        : new Map(now).set(slideId, state);
    });
  });
  // Someone following who clicks a piece is told, once a slide, that the presenter has it.
  const [heldOn, setHeldOn] = useState<string | null>(null);
  const hinted = useRef(new Set<string>());
  const established =
    live !== undefined && mode === "presenting" && live.stream !== null && accepted === live.stream;
  // The presenter draws for everyone following; alone, the pen draws for this page only.
  const drawing = usePresentDrawing(live, live !== undefined && mode !== "alone", established);
  const inking = mode === "following" ? null : tool;
  const atBody = at === null ? undefined : slides.find((one) => one.id === at.slideId)?.body;
  const slidePolls = presentPollsOf(atBody);
  const pollsHere =
    at === null ? [] : presentPollsWith(slidePolls, live?.audience?.polls ?? [], at.slideId);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const questions = live?.audience?.questions ?? [];
  const questionsNew = questions.filter((question) => question.answered !== true).length;
  const onScreen = questions.find((question) => question.id === live?.audience?.onScreen) ?? null;
  const asker = (question: RoomQuestion) =>
    askerName(question, (guestId) => live?.nameOf(guestId) ?? "Someone");
  const questionsHost =
    live === undefined || mode !== "presenting" ? null : (
      <PresentQuestionsHost
        questions={questions}
        onScreen={onScreen?.id ?? null}
        nameOf={asker}
        onModerate={(questionId, action) => live.moderate?.(questionId, action)}
        {...(view === "audience" ? { onClose: () => setQuestionsOpen(false), docked: true } : {})}
      />
    );
  const questionBanner = (
    <PresentQuestionOnScreen question={onScreen} name={onScreen === null ? "" : asker(onScreen)} />
  );
  const pollHost =
    live === undefined || mode !== "presenting" || pollsHere.length === 0 ? null : (
      <PresentPollsHost
        polls={pollsHere}
        docked={view === "audience"}
        onPoll={(state, change) =>
          void live.poll?.({
            slideId: state.slideId,
            pollId: state.pollId,
            options: state.options,
            shown: change.shown ?? state.shown,
            closed: change.closed ?? state.closed,
          })
        }
      />
    );
  // Someone following sees the question on screen in their dock, above the poll.
  const followerDock =
    live === undefined || mode !== "following" || view !== "audience" ? null : (
      <PresentFollowerDock
        polls={tracking && at?.slideId === show.slideId ? pollsHere : []}
        onVote={(state, option) =>
          (
            live.vote?.(state.slideId, state.pollId, option) ?? Promise.resolve("failed" as const)
          ).then((answer) => (answer === "replaced" ? null : answer === "ok"))
        }
        onScreen={onScreen === null ? null : { question: onScreen, name: asker(onScreen) }}
        questions={questions}
        nameOf={asker}
        questionsOpen={questionsOpen}
        onQuestionsOpen={setQuestionsOpen}
        onAsk={(text) =>
          (live.ask?.(text) ?? Promise.resolve("failed" as const)).then((answer) => answer === "ok")
        }
        onUpvote={(questionId, on) =>
          (live.upvote?.(questionId, on) ?? Promise.resolve("failed" as const)).then((answer) =>
            answer === "replaced" ? null : answer === "ok",
          )
        }
      />
    );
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
  // Ending a presentation people voted or asked in offers to keep what they sent first.
  const [ending, setEnding] = useState(false);
  const votedPolls = (live?.audience?.polls ?? []).filter(
    (poll) => poll.votes > 0 && poll.counts !== undefined,
  );
  const questionsAsked = live?.audience?.questions ?? [];
  const endOffers =
    live !== undefined &&
    mode === "presenting" &&
    ((votedPolls.length > 0 && onKeepResults !== undefined) || questionsAsked.length > 0);
  const quit = useStableCallback(() => {
    stopAdvance();
    closeAudience();
    if (document.fullscreenElement !== null) void document.exitFullscreen().catch(() => undefined);
    onClose();
  });
  const leave = useStableCallback(() => {
    if (endOffers) setEnding(true);
    else quit();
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
        if (ending) return setEnding(false);
        if (typed !== "") return setTyped("");
        if (cover !== null) return setCover(null);
        if (laserOn) return setLaserOn(false);
        if (inking !== null) return setTool(null);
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
        setTool(null);
        return setLaserOn((on) => !on);
      case "draw":
        if (mode === "following") return;
        setLaserOn(false);
        return setTool((now) => (now === null ? "pen" : null));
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
    } else if (message.type === "held") {
      const slideId = atRef.current?.slideId;
      if (!tracking || slideId === undefined || hinted.current.has(slideId)) return;
      hinted.current.add(slideId);
      setHeldOn(slideId);
    } else if (message.type === "next") {
      if (!tracking) goNext();
    } else if (message.type === "slide") {
      if (!tracking) goNumber(message.number);
    } else if (message.type === "link") {
      (doc.defaultView ?? window).open(message.href, "_blank", "noopener,noreferrer");
    } else if (message.type === "move") {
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
  const announce = useStableCallback(
    (to: PresentAt, laserAt: SlidePoint | null, playing: SlidePlayAt | null = null) => {
      if (live === undefined) return;
      const sentOn = live.stream;
      const resume = presentedOn.current !== null && presentedOn.current !== sentOn;
      const sent =
        playing !== null
          ? live.present(to, laserAt, false, resume ? true : undefined, playing)
          : resume
            ? live.present(to, laserAt, false, true)
            : live.present(to, laserAt, false);
      void sent.then((answer) => {
        if (answer === "ok") {
          setAccepted(sentOn);
          if (resume && presentedOn.current !== sentOn) setLiveNotice("Your connection is back");
          presentedOn.current = sentOn;
        }
        if (answer === "ended") {
          presentedOn.current = null;
          setMode("alone");
          setClaimed(false);
          setEndedAway(true);
          return;
        }
        if (answer !== "taken") return;
        setMode("following");
        setClaimed(false);
        setLiveNotice("Someone else is presenting these slides");
      });
    },
  );
  usePresentPollsOpen(live, established, at?.slideId ?? null, slidePolls, () => {
    setAccepted(null);
    const from = here();
    if (from !== null) announce(from, null);
  });
  const stream = live?.stream ?? null;
  const announcing = live !== undefined && mode === "presenting";
  const [atSlide, atStep, laserX, laserY] = [at?.slideId, at?.step, laserShown?.x, laserShown?.y];
  // What the presenter's pieces on the shown slide show, sent with their place once this page
  // changed them; left out, the presentation keeps what it had.
  const playSent = tracking || atSlide === undefined ? undefined : mine.get(atSlide);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board host where this presentation is, for everyone following it
  useEffect(() => {
    if (!announcing || stream === null || atSlide === undefined || atStep === undefined) return;
    const laserAt = laserX === undefined || laserY === undefined ? null : { x: laserX, y: laserY };
    const playing = playSent === undefined ? null : { slideId: atSlide, state: playSent };
    announce({ slideId: atSlide, step: atStep }, laserAt, playing);
  }, [announce, announcing, stream, atSlide, atStep, laserX, laserY, playSent]);
  const stopLive = useStableCallback(() => live?.stop());
  const presentingLive = live !== undefined && mode === "presenting";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ends the presentation on the board host when this page stops presenting
  useEffect(() => {
    if (!presentingLive) return;
    return () => stopLive();
  }, [presentingLive, stopLive]);
  const leaveLive = useStableCallback(() => live?.leave());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board host at once when the page presenting goes away, which it would otherwise notice only later
  useEffect(() => {
    if (!presentingLive) return;
    window.addEventListener("pagehide", leaveLive);
    return () => window.removeEventListener("pagehide", leaveLive);
  }, [presentingLive, leaveLive]);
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
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the hint that the presenter has the pieces goes after a few seconds
  useEffect(() => {
    if (heldOn === null) return;
    const timeout = setTimeout(() => setHeldOn(null), NOTICE_MS);
    return () => clearTimeout(timeout);
  }, [heldOn]);
  const takeOver = useStableCallback(() => {
    const from = here();
    if (live === undefined || from === null) return;
    const sentOn = live.stream;
    void live.present(from, null, true).then((answer) => {
      if (answer !== "ok") return;
      setAccepted(sentOn);
      presentedOn.current = sentOn;
      setEndedAway(false);
      // Taking over goes on from the pieces as the presenter left them.
      setMine(NO_PLAYS);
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
    // Presenting is said by the header, with how many follow.
    if (mode === "presenting" && claimed && show !== null) return null;
    if (endedAway && show === null) {
      return {
        text: "The presentation ended while your connection was down. Its votes, questions and drawings are gone.",
        action: {
          label: "Present again",
          onClick: () => {
            setEndedAway(false);
            setMode("presenting");
          },
        },
        fades: false,
      };
    }
    if (show === null) return null;
    const name = nameOf(show.guestId);
    if (mode === "following" && show.away === true) {
      return {
        text: `${name}'s connection dropped. Waiting for it to come back…`,
        ...(live.canPresent ? { action: { label: "Take over", onClick: takeOver } } : {}),
        fades: false,
      };
    }
    if (mode === "following" && away) {
      const number = presentPlace(deck, { slideId: show.slideId, step: show.step })?.number;
      return {
        text: number === undefined ? `${name} is presenting` : `${name} is on slide ${number}`,
        action: { label: "Back to presenter", onClick: () => setAway(false) },
        fades: false,
      };
    }
    if (mode === "following" && heldOn !== null && heldOn === at?.slideId) {
      return {
        text: `${name} is presenting. Step away to try it yourself.`,
        action: {
          label: "Step away",
          onClick: () => {
            setHeldOn(null);
            setAway(true);
          },
        },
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

  // The pen's colours stay in reach while it is on, and the controls while a video player has
  // the keys, which Present cannot hear then.
  const strip = (stripShown && (!still || stripHeld)) || inking !== null || playerFocused;
  const holdStrip = (held: boolean) => {
    setStripHeld(held);
    if (held) setStripShown(true);
  };
  const elapsed = timer.banked + (timer.since === null ? 0 : now.getTime() - timer.since);
  const label = place === null ? "No slides" : `Slide ${place.number} of ${place.total}`;
  const audienceOpen = audience !== null && !audience.closed;
  const docked =
    view === "audience" && (pollHost !== null || (questionsOpen && questionsHost !== null));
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
      {live === undefined || mode !== "presenting" ? null : (
        <ToolButton
          label={questionsNew === 0 ? "Questions" : `Questions (${questionsNew})`}
          pressed={questionsOpen}
          onClick={() => setQuestionsOpen((open) => !open)}
        >
          <MessageCircleQuestionIcon />
          {questionsNew === 0 ? null : (
            <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-primary px-1 text-3xs leading-4 text-primary-foreground tabular-nums">
              {questionsNew}
            </span>
          )}
        </ToolButton>
      )}
      {mode === "following" ? null : (
        <ToolButton
          label="Pen"
          shortcut="D"
          pressed={inking !== null}
          onClick={() => act("draw", "d", document)}
        >
          <PenLineIcon />
        </ToolButton>
      )}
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

  const atStrokes = at === null ? NO_STROKES : (drawing.drawings.get(at.slideId) ?? NO_STROKES);
  const ink = (input: boolean) =>
    at === null ? null : (
      <PresentInk
        strokes={atStrokes}
        tool={input ? inking : null}
        pen={pen}
        onStart={() => {
          if (drawing.canStart(at.slideId)) return true;
          setLiveNotice("This slide holds no more drawing. Clear it to draw more.");
          return false;
        }}
        onAdded={(stroke, points) => drawing.added(at.slideId, stroke, points)}
        onDone={(stroke) => drawing.done(at.slideId, stroke)}
        onErase={(strokeId) => drawing.erase(at.slideId, strokeId)}
      />
    );
  const penBar =
    inking === null ? null : (
      <PresentPenBar
        tool={inking}
        pen={pen}
        canClear={atStrokes.length > 0}
        onTool={setTool}
        onPen={setPen}
        onClear={() => {
          if (at !== null) drawing.erase(at.slideId, null);
        }}
      />
    );

  const stage = (primary: boolean, doc: () => Document, cursorHidden: boolean, input = false) => (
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
      videos
      play={stagePlay}
      onPlay={onPlay}
      onSettled={primary ? settled : undefined}
      onFrame={(message) => {
        if (primary || message.type === "key") framed(message, doc());
      }}
      onPointer={laserOn ? pointed : undefined}
      overlay={
        <>
          {ink(input)}
          {mode === "following" ? null : questionBanner}
        </>
      }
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
            "fixed inset-0 z-[80] overflow-hidden bg-present outline-none",
            still && view === "audience" && "cursor-none",
          )}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            moved((event.clientY - box.top) / Math.max(1, box.height));
          }}
          data-slide-present-view
        >
          {at === null ? (
            <p className="absolute inset-0 grid place-items-center text-sm text-present-ink-2">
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
              overlay={
                <>
                  {ink(true)}
                  {questionBanner}
                </>
              }
              under={penBar}
              side={
                <>
                  {pollHost}
                  {questionsHost}
                </>
              }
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
              play={stagePlay}
              onPlay={onPlay}
              onSlide={goNumber}
              onAudience={openAudience}
              onClose={leave}
              onSettled={settled}
              onFrameKey={(key) => framed({ type: "key", key }, document)}
            />
          ) : (
            // The docked panel keeps its own column, so it never covers the slide.
            <div
              className={cn(
                "absolute inset-0",
                docked && "right-[calc(min(22rem,100vw-2rem)+2rem)]",
              )}
            >
              <PresentFollowerLayout
                stage={stage(mainPrimary, () => document, still, true)}
                dock={followerDock}
              />
            </div>
          )}
          {view === "audience" && at !== null ? (
            <div
              className={cn(
                "absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 pt-10 pb-6 transition-opacity duration-200",
                strip ? "opacity-100" : "pointer-events-none opacity-0",
              )}
              onPointerEnter={() => holdStrip(true)}
              onPointerLeave={() => holdStrip(false)}
              onFocus={() => holdStrip(true)}
              onBlur={() => holdStrip(false)}
            >
              {penBar}
              <div
                role="toolbar"
                aria-label="Presenting"
                className={cn(
                  "flex h-11 max-w-[calc(100vw-1rem)] items-center gap-0.5 rounded-xl px-1.5 max-sm:gap-0 max-sm:px-1",
                  PRESENT_FLOAT,
                )}
              >
                <ToolButton label="Back" shortcut="←" disabled={place?.atStart} onClick={goBack}>
                  <ChevronLeftIcon />
                </ToolButton>
                <span
                  className="min-w-14 px-1 text-center font-mono text-xs whitespace-nowrap text-present-ink tabular-nums max-sm:min-w-10"
                  aria-live="polite"
                >
                  {place === null ? "" : `${place.number} / ${place.total}`}
                  {place !== null && place.steps > 0 ? (
                    <span className="text-present-ink-3">
                      {" "}
                      · {place.step}/{place.steps}
                    </span>
                  ) : null}
                </span>
                <ToolButton label="Next" shortcut="→" disabled={place?.atEnd} onClick={goNext}>
                  <ChevronRightIcon />
                </ToolButton>
                <div className="mx-1.5 h-4.5 w-px shrink-0 bg-present-ring-strong max-sm:mx-0.5" />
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
                <div className="mx-1.5 h-4.5 w-px shrink-0 bg-present-ring-strong max-sm:mx-0.5" />
                <button
                  type="button"
                  className={PRESENT_BUTTON}
                  aria-label="Stop presenting"
                  aria-keyshortcuts="Escape"
                  onClick={leave}
                >
                  End
                  <kbd
                    aria-hidden
                    className="rounded-xs px-1 font-mono text-2xs font-normal text-present-ink-2 ring-1 ring-present-ring-strong ring-inset max-sm:hidden"
                  >
                    Esc
                  </kbd>
                </button>
              </div>
            </div>
          ) : null}
          {typed !== "" && !overview ? (
            <p
              className="absolute top-5 left-5 z-30 rounded-lg bg-present-raised px-3 py-1.5 font-mono text-xs text-present-ink tabular-nums ring-1 ring-present-ring-strong"
              aria-live="polite"
            >
              Go to slide {typed}
            </p>
          ) : null}
          {view === "audience" &&
          live !== undefined &&
          mode === "presenting" &&
          claimed &&
          show !== null &&
          liveNotice === null ? (
            <header
              className={cn(
                "pointer-events-none absolute top-4 left-4 z-20 flex h-8 items-center gap-3 transition-opacity duration-200",
                docked ? "right-[calc(min(22rem,100vw-2rem)+2rem)]" : "right-4",
                still ? "opacity-0" : "opacity-100",
              )}
              data-slide-present-header
            >
              {/* Raised, as the header lies over the slide where the window is narrower than it. */}
              <div className="flex h-8 min-w-0 items-center gap-3 rounded-lg bg-present-raised px-3 ring-1 ring-present-ring-strong">
                <h2 className="min-w-0 truncate text-sm font-medium text-present-ink">{title}</h2>
                <span className="shrink-0 font-mono text-2xs text-present-ink-3">
                  You are presenting
                </span>
              </div>
              <span
                role="status"
                className="ms-auto flex h-7 shrink-0 items-center rounded-full bg-present-raised px-3 font-mono text-2xs text-present-ink-2 ring-1 ring-present-ring-strong"
                data-slide-present-live
              >
                {show.followers === 0 ? "No one following yet" : `${show.followers} following`}
              </span>
            </header>
          ) : null}
          {livePill === null ? null : (
            <div
              className={cn(
                "absolute top-5 left-1/2 z-20 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-present-raised py-1 ps-4 pe-1 text-xs text-present-ink ring-1 ring-present-ring-strong transition-opacity duration-200",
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
                    <button
                      type="button"
                      className={PRESENT_TOOL}
                      key={reaction}
                      aria-label={`React ${reaction}`}
                      disabled={reactionsRest}
                      onClick={() => react(reaction)}
                    >
                      {reaction}
                    </button>
                  ))}
                </div>
              ) : null}
              {livePill.action === undefined ? null : (
                <button type="button" className={PRESENT_BUTTON} onClick={livePill.action.onClick}>
                  {livePill.action.label}
                </button>
              )}
            </div>
          )}
          {live === undefined ? null : <PresentReactions reaction={live.reaction} />}
          {docked ? (
            <aside
              aria-label="Poll and questions"
              className="absolute top-4 right-4 bottom-24 z-20 flex w-[min(22rem,calc(100vw-2rem))] flex-col divide-y divide-present-ring overflow-y-auto rounded-xl bg-present-ground ring-1 ring-present-ring-strong"
              data-present-dock
            >
              {pollHost}
              {questionsOpen ? questionsHost : null}
            </aside>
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
          {ending ? (
            <PresentEndSheet
              votes={onKeepResults === undefined ? 0 : votedPolls.length}
              questions={questionsAsked.length}
              onCopy={() =>
                navigator.clipboard
                  .writeText(
                    presentQuestionsText(
                      title,
                      questionsAsked,
                      (question) => (question.by === null ? "Guest" : nameOf(question.by)),
                      new Date(),
                    ),
                  )
                  .then(
                    () => true,
                    () => false,
                  )
              }
              onEnd={(keep) => {
                if (keep) {
                  for (const kept of presentKeptResults(slides, votedPolls)) {
                    onKeepResults?.(kept.slideId, kept.body);
                  }
                }
                setEnding(false);
                quit();
              }}
              onCancel={() => setEnding(false)}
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
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={PRESENT_TOOL}
            aria-label={label}
            aria-pressed={pressed}
            aria-keyshortcuts={shortcut}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="top">
        {label}
        {shortcut === undefined ? null : (
          <span className="ms-1.5 font-mono text-2xs opacity-70">{shortcut}</span>
        )}
      </TooltipPopup>
    </Tooltip>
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
      className={cn("fixed inset-0 bg-present", still && "cursor-none")}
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
        <div className="flex items-center gap-2 rounded-full bg-present-raised py-1 pr-1 pl-4 text-xs text-present-ink-2 ring-1 ring-present-ring-strong">
          Move this window to the projector, then
          <button type="button" className={PRESENT_BUTTON} onClick={onFullScreen}>
            <MaximizeIcon />
            Full screen
          </button>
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
      className="absolute inset-0 z-30 grid place-items-center bg-present/70"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-label="Keyboard shortcuts"
        className="w-[min(420px,calc(100vw-32px))] rounded-xl bg-popover p-5 text-popover-foreground shadow-board ring-1 ring-board-ring-strong"
      >
        <div className="mb-3 flex items-center">
          <h2 className="text-ui-sm font-medium">Keyboard shortcuts</h2>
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
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-ui-sm">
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
        <label className="mt-4 flex items-center gap-3 border-t border-border pt-4 text-ui-sm">
          <Switch checked={progress} onCheckedChange={onProgress} />
          Show progress along the bottom
        </label>
      </section>
    </div>
  );
}
