import {
  type SlideBox,
  type SlideFrameKeyframe,
  slideFrameTransition,
  slideMotionCommand,
  type SlideMotionCommand,
  slideMotionMessage,
} from "./slideMotion.logic";
import {
  type PresentAt,
  type PresentSlide,
  type SlidePresentFrameMessage,
  presentStageMove,
  slidePresentCursor,
  slidePresentMessage,
} from "./slidePresent.logic";
import {
  slidePlayCommand,
  type SlidePlayCommand,
  slidePlayMessage,
  slidePlaySame,
  type SlidePlayState,
} from "./slidePlay.logic";

interface StageFrame {
  readonly element: HTMLIFrameElement;
  /** Our script in the page answered; commands other than steps sent before wait in `waiting`. */
  ready: boolean;
  loaded: boolean;
  waiting: Array<SlideMotionCommand>;
  /** The step the page was last told to be at; a page that answers is put there. */
  step: number;
  /** Whether the last thing the page was told was to play its last step. */
  stepped: boolean;
  /** Whether the page was last told it is on screen. */
  onScreen: boolean;
  /** What the page's interactive pieces show, as it last said or was told. */
  told: { readonly state: SlidePlayState; readonly interactive: boolean } | null;
}

interface Running {
  readonly to: PresentAt;
  readonly from: string | null;
  readonly animations: Array<Animation>;
  /** Waiting for the leaving page's boxes, for Smart move. */
  boxes: ((boxes: ReadonlyArray<SlideBox>) => void) | null;
}

interface SlideStageEvents {
  /** The slide on screen changed; the frames kept loaded follow it. */
  readonly onShown: (slideId: string) => void;
  /** The slide at `at` reached its last step and everything on it stopped moving. */
  readonly onSettled: (at: PresentAt) => void;
  /** A frame said something: a key from any frame, a move or a click from the one shown. */
  readonly onFrame: (message: SlidePresentFrameMessage) => void;
  /** The page of `slideId` changed what its interactive pieces show. */
  readonly onPlay?: (slideId: string, state: SlidePlayState) => void;
}

const LOAD_WAIT_MS = 1_500;
const AT_REST: SlidePlayState = [];
const BOXES_WAIT_MS = 400;

/**
 * Plays a presentation on its frames: keeps the slide shown in step with the place wanted, plays
 * each step in its page and each transition on the two frames, and parks the frames kept loaded
 * either side at the step they will be shown at. A new place while something still moves
 * finishes that at once first, so presses never pile up or drift.
 */
export class SlideStageDriver {
  private readonly frames = new Map<string, StageFrame>();
  private readonly seen = new WeakMap<HTMLIFrameElement, StageFrame>();
  private deck: ReadonlyArray<PresentSlide> = [];
  private wanted: PresentAt | null = null;
  private shown: PresentAt | null = null;
  private running: Running | null = null;
  private loadWait: ReturnType<typeof setTimeout> | null = null;
  private cursorHidden = false;
  private played: {
    readonly states: ReadonlyMap<string, SlidePlayState>;
    readonly interactive: boolean;
  } | null = null;
  private readonly heard = (event: MessageEvent) => this.hear(event);

  private root: HTMLElement | null = null;

  constructor(
    private readonly events: SlideStageEvents,
    private readonly timeScale: number,
  ) {}

  /** Starts hearing the frames, in the window `root` is in; returns how to stop. */
  connect(root: HTMLElement): () => void {
    const win = root.ownerDocument.defaultView;
    this.root = root;
    win?.addEventListener("message", this.heard);
    return () => {
      win?.removeEventListener("message", this.heard);
      this.finishRunning();
      if (this.loadWait !== null) clearTimeout(this.loadWait);
      this.loadWait = null;
      this.root = null;
    };
  }

  /** A frame for `slideId` mounted; returns how to forget it. */
  attach(slideId: string, element: HTMLIFrameElement): () => void {
    const shown = slideId === this.shown?.slideId;
    element.style.visibility = shown ? "visible" : "hidden";
    element.inert = !shown;
    element.tabIndex = shown ? 0 : -1;
    // The same frame handed over again has already loaded and answered, and will not do so twice.
    const before = this.seen.get(element);
    const frame: StageFrame = {
      element,
      ready: before?.ready ?? false,
      loaded: before?.loaded ?? false,
      waiting: [],
      step: shown ? (this.shown?.step ?? 0) : this.parkedStep(slideId),
      stepped: false,
      onScreen: shown,
      told: before?.told ?? null,
    };
    this.frames.set(slideId, frame);
    this.seen.set(element, frame);
    return () => {
      if (this.frames.get(slideId)?.element === element) this.frames.delete(slideId);
    };
  }

  /** A frame's page finished loading, the first time or after its slide changed on the board. */
  loaded(slideId: string, element: HTMLIFrameElement) {
    const frame = this.frames.get(slideId);
    if (frame === undefined || frame.element !== element) return;
    frame.loaded = true;
    this.update();
  }

  /** A frame's page is about to load again: wait for it to answer before telling it anything. */
  reloading(slideId: string) {
    const frame = this.frames.get(slideId);
    if (frame === undefined) return;
    frame.ready = false;
    frame.loaded = false;
    frame.told = null;
  }

  /** The deck and the place wanted, after each render. */
  sync(deck: ReadonlyArray<PresentSlide>, wanted: PresentAt | null) {
    this.deck = deck;
    const changed = wanted?.slideId !== this.wanted?.slideId || wanted?.step !== this.wanted?.step;
    this.wanted = wanted;
    if (changed && this.running !== null) this.finishRunning();
    this.update();
  }

  /**
   * What each slide's interactive pieces show, and whether pressing them does anything. Every
   * page kept loaded is told its own, so a slide comes back as it was left.
   */
  play(states: ReadonlyMap<string, SlidePlayState>, interactive: boolean) {
    this.played = { states, interactive };
    for (const [slideId, frame] of this.frames) this.tellState(slideId, frame);
  }

  private tellState(slideId: string, frame: StageFrame) {
    const played = this.played;
    if (!frame.ready || played === null) return;
    const state = played.states.get(slideId) ?? AT_REST;
    const told = frame.told;
    if (
      told !== null &&
      told.interactive === played.interactive &&
      slidePlaySame(told.state, state)
    ) {
      return;
    }
    frame.told = { state, interactive: played.interactive };
    this.tellPlay(slideId, { type: "state", state, interactive: played.interactive });
  }

  private tellPlay(slideId: string, command: SlidePlayCommand) {
    const frame = this.frames.get(slideId);
    if (frame?.ready === true) {
      frame.element.contentWindow?.postMessage(slidePlayCommand(command), "*");
    }
  }

  hideCursor(hidden: boolean) {
    if (hidden === this.cursorHidden) return;
    this.cursorHidden = hidden;
    for (const frame of this.frames.values()) {
      if (frame.ready) frame.element.contentWindow?.postMessage(slidePresentCursor(hidden), "*");
    }
  }

  private send(slideId: string, command: SlideMotionCommand) {
    const frame = this.frames.get(slideId);
    if (frame === undefined) return;
    if (command.type === "goto") {
      frame.step = command.step;
      frame.stepped = false;
    } else if (command.type === "step") {
      frame.step += 1;
      frame.stepped = true;
    }
    if (!frame.ready) {
      if (command.type !== "goto" && command.type !== "step") frame.waiting.push(command);
      return;
    }
    frame.element.contentWindow?.postMessage(slideMotionCommand(command), "*");
  }

  private slideOf(slideId: string) {
    return this.deck.find((slide) => slide.id === slideId);
  }

  private hear(event: MessageEvent) {
    const entry = [...this.frames].find(
      ([, frame]) =>
        frame.element.contentWindow !== null && frame.element.contentWindow === event.source,
    );
    if (entry === undefined) return;
    const [slideId, frame] = entry;
    const played = slidePlayMessage(event.data);
    if (played !== null) {
      // What the page said is what it shows: it need not be told it back.
      frame.told = { state: played.state, interactive: this.played?.interactive ?? true };
      if (frame.onScreen) this.events.onPlay?.(slideId, played.state);
      return;
    }
    const present = slidePresentMessage(event.data);
    if (present !== null) {
      if (present.type === "key" || slideId === this.shown?.slideId) this.events.onFrame(present);
      return;
    }
    const message = slideMotionMessage(event.data);
    if (message === null) return;
    if (message.type === "ready") {
      frame.ready = true;
      const waiting = frame.waiting;
      frame.waiting = [];
      if (this.cursorHidden) {
        frame.element.contentWindow?.postMessage(slidePresentCursor(true), "*");
      }
      if (frame.step !== 0) {
        frame.element.contentWindow?.postMessage(
          slideMotionCommand({ type: "goto", step: frame.step }),
          "*",
        );
      }
      for (const command of waiting) this.send(slideId, command);
      frame.told = null;
      this.tellState(slideId, frame);
      if (frame.onScreen) this.tellPlay(slideId, { type: "shown", on: true });
      this.update();
    } else if (message.type === "boxes") {
      const running = this.running;
      if (running?.boxes !== null && running?.from === slideId) running.boxes(message.boxes);
    } else if (message.type === "done") {
      const shown = this.shown;
      const slide = this.slideOf(slideId);
      if (
        shown?.slideId === slideId &&
        this.running === null &&
        frame.stepped &&
        slide !== undefined &&
        shown.step >= slide.steps
      ) {
        this.events.onSettled(shown);
      }
    }
  }

  /** Where a frame kept loaded but not shown waits: the slide before at its end, others at 0. */
  private parkedStep(slideId: string): number {
    const wanted = this.wanted;
    const slide = this.slideOf(slideId);
    if (wanted === null || slide === undefined) return 0;
    const at = this.deck.findIndex((one) => one.id === wanted.slideId);
    for (let index = at - 1; index >= 0; index--) {
      const before = this.deck[index];
      if (before !== undefined && !before.skip) return before.id === slideId ? slide.steps : 0;
    }
    return 0;
  }

  private park() {
    for (const [slideId, frame] of this.frames) {
      if (slideId === this.shown?.slideId) continue;
      const step = this.parkedStep(slideId);
      if (frame.step !== step) this.send(slideId, { type: "goto", step });
    }
  }

  private visible(slideId: string, on: boolean, layer = 0) {
    const frame = this.frames.get(slideId);
    if (frame === undefined) return;
    frame.element.style.visibility = on ? "visible" : "hidden";
    if (frame.onScreen !== on) {
      frame.onScreen = on;
      this.tellPlay(slideId, { type: "shown", on });
    }
    frame.element.style.zIndex = on && layer > 0 ? String(layer) : "";
    frame.element.inert = !on;
    frame.element.tabIndex = on ? 0 : -1;
    if (!on && this.root?.ownerDocument.activeElement === frame.element) {
      this.root.focus({ preventScroll: true });
    }
  }

  private arrive(to: PresentAt, from: string | null) {
    if (from !== null && from !== to.slideId) this.visible(from, false);
    this.visible(to.slideId, true);
    this.shown = to;
    this.running = null;
    this.events.onShown(to.slideId);
    const slide = this.slideOf(to.slideId);
    if (slide !== undefined && to.step >= slide.steps) this.events.onSettled(to);
    this.update();
  }

  private finishRunning() {
    const running = this.running;
    if (running === null) return;
    this.running = null;
    for (const animation of running.animations) animation.cancel();
    this.arrive(running.to, running.from);
  }

  private update() {
    const wanted = this.wanted;
    if (this.running !== null || wanted === null) return;
    const move = presentStageMove(this.deck, this.shown, wanted);
    if (move.kind === "none") {
      this.park();
      return;
    }
    if (move.kind === "step") {
      this.send(wanted.slideId, { type: "step" });
      this.shown = wanted;
      this.park();
      return;
    }
    if (move.kind === "goto") {
      this.send(wanted.slideId, { type: "goto", step: move.step });
      this.shown = wanted;
      const slide = this.slideOf(wanted.slideId);
      if (slide !== undefined && move.step >= slide.steps) this.events.onSettled(wanted);
      this.park();
      return;
    }
    const incoming = this.frames.get(move.to);
    if (incoming === undefined) return;
    if (incoming.step !== move.step) this.send(move.to, { type: "goto", step: move.step });
    if (!incoming.ready || !incoming.loaded) {
      // A page whose fonts never finish, or whose own scripts broke ours, is shown anyway.
      if (this.loadWait === null) {
        this.loadWait = setTimeout(() => {
          this.loadWait = null;
          incoming.loaded = true;
          incoming.ready = true;
          this.update();
        }, LOAD_WAIT_MS);
      }
      return;
    }
    if (this.loadWait !== null) {
      clearTimeout(this.loadWait);
      this.loadWait = null;
    }
    const to = { slideId: move.to, step: move.step };
    const outgoing = move.from === null ? undefined : this.frames.get(move.from);
    const reducedMotion =
      this.root?.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)")
        .matches ?? false;
    const plan = slideFrameTransition(move.transition, { reducedMotion, back: move.back });
    const duration = plan.duration * this.timeScale;
    if (outgoing === undefined || move.from === null || duration <= 0 || !outgoing.ready) {
      this.arrive(to, move.from);
      return;
    }
    const from = move.from;
    const running: Running = { to, from, animations: [], boxes: null };
    this.running = running;
    const play = () => {
      if (this.running !== running) return;
      running.boxes = null;
      this.visible(to.slideId, true, plan.incomingOnTop ? 2 : 1);
      this.visible(from, true, plan.incomingOnTop ? 1 : 2);
      const options: KeyframeAnimationOptions = {
        duration,
        easing: plan.easing,
        fill: "both",
      };
      const animate = (slideId: string, frames: ReadonlyArray<SlideFrameKeyframe>) => {
        const element = this.frames.get(slideId)?.element;
        if (element === undefined || frames.length === 0) return;
        running.animations.push(
          element.animate(
            frames.map((frame) => ({ ...frame })),
            options,
          ),
        );
      };
      animate(from, plan.outgoing);
      animate(to.slideId, plan.incoming);
      void Promise.all(running.animations.map((animation) => animation.finished)).then(
        () => {
          if (this.running === running) this.finishRunning();
        },
        () => {},
      );
    };
    if (move.transition?.effect !== "smart" || reducedMotion) {
      play();
      return;
    }
    const smart = { ms: move.transition.ms, ease: move.transition.ease };
    const wait = setTimeout(() => running.boxes?.([]), BOXES_WAIT_MS);
    running.boxes = (boxes) => {
      clearTimeout(wait);
      if (this.running !== running) return;
      this.send(to.slideId, { type: "from-boxes", boxes });
      this.send(to.slideId, { type: "enter", smart });
      play();
    };
    this.send(from, { type: "measure" });
  }
}
