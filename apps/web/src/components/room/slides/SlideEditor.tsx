import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CircleAlertIcon,
  CloudAlertIcon,
  CloudCheckIcon,
  CloudUploadIcon,
  EllipsisIcon,
  ImageIcon,
  KeyboardIcon,
  MinusIcon,
  PanelRightIcon,
  PlayIcon,
  PlusIcon,
  Redo2Icon,
  SlashIcon,
  StickyNoteIcon,
  TypeIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import type { RoomSlideVideo } from "@t3tools/shared/roomSlideVideo";
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useStableCallback } from "~/hooks/useStableCallback";
import { observeResize } from "~/lib/observeResize";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../ui/alert-dialog";
import { cn, isMacPlatform } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuShortcut, MenuTrigger } from "../../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { boardKeyLabel } from "../boardShortcuts";
import { boardSlideTitle } from "../boardSlide.logic";
import {
  type SlideCueKind,
  slideCueMoved,
  slideCueWhenSet,
  slideStepBadges,
  slideStepReordered,
} from "./slideAnimate.logic";
import { SlideChartTool, SlideTableTool } from "./SlideBlockTools";
import { slidePageRenewed } from "./slidePoll.logic";
import { SlidePollTool, slidePollChange } from "./SlidePollDesign";
import { SlideIconTool } from "./SlideIconTool";
import { type SlideShapePick, SlideShapeTool } from "./SlideShapeTool";
import { slideShapeKit } from "./slideShapes.logic";
import { slideVideoStillFetch } from "./slideVideoStill";
import { SlideVideoTool } from "./SlideVideoTool";
import { type SlideArrangeHow, type SlideStyleChange, textControlFocus } from "./SlideDesign";
import {
  SLIDE_EDIT_MARGIN,
  SLIDE_EDIT_SOURCE,
  SLIDE_FULL,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  type SlideFrameMessage,
  type SlideInsertKind,
  type SlideSelection,
  slideEditDocument,
  slideEditSection,
  slideFits,
  slideFrame,
  slideFrameMessage,
  slideImageAddress,
  slideImageHtml,
  slideInsertHtml,
  slideLayersOf,
  slideMergedKeeping,
  slideNameFollowed,
  slideNameOf,
  slideNameSet,
  slidePageWithSection,
  slideSkipSet,
} from "./slideEdit.logic";
import { SlideThemeColors, Tip } from "./SlideFields";
import { SlideLayoutPicker } from "./SlideLayoutPicker";
import { slideDefaultPage } from "./slideLayouts";
import { SlideMotionPreview, type SlidePreviewPlan } from "./SlideMotionPreview";
import { SlidePlayGallery } from "./SlidePlayGallery";
import { slidePlayChange } from "./SlidePlayDesign";
import { type SlidePlayEdit, slideIdsOf, slidePlayOf, slideTriggerSet } from "./slidePlay.logic";
import {
  type SlideChildIndex,
  type SlideMotionEdit,
  slideAdvanceSet,
  slideElementMotionSet,
  slideMotionOf,
  slideNotesSet,
  slideTransitionSet,
} from "./slideMotion.logic";
import { SLIDE_EXPORT_CHOICES, SlideExportMenu } from "./SlideExport";
import type { SlideExportKind } from "./slideExport.logic";
import { SlideNotes } from "./SlideNotes";
import { slideSkipped } from "./slidePresent.logic";
import { AgentWaitingBar } from "../AgentWaiting";
import { SlidePanel, type SlidePanelTab } from "./SlidePanel";
import {
  PICTURE_ADDRESS_ONLY,
  PICTURE_UNREADABLE,
  draggingFiles,
  pictureFileOf,
  prepareSlidePicture,
  type SlidePictureUpload,
} from "./slidePicture";
import {
  EditorPeople,
  type SlideEditLive,
  SlidePresenceLayer,
  othersOnSlide,
  useEditPresence,
} from "./liveEditing";
import { EditorAgents, SlideAgentLayer, type SlideAgentsLink } from "./SlideAgents";
import {
  SlideAgentTab,
  SlideAgentWaitingMark,
  type SlideAsking,
  newSlideAsking,
} from "./SlideAgentTab";
import { SlideAgentStrip, SlideAskButton, type SlideAskLink } from "./SlideAsk";
import { slideAskParts } from "./slideAsk.logic";
import { slideClashNotice, slideElementContentChanged } from "./slideMerge.logic";
import { slideClipboardOf, slideLookKept } from "./slideClipboard";
import { SlideRail, type SlideRailSet } from "./SlideRail";
import { SlideShortcuts } from "./SlideShortcuts";
import { SlideSorter } from "./SlideSorter";
import { type SlidesAdded, useSlideSet } from "./useSlideSet";
import { slideThemeFonts } from "./slideText.logic";
import { SlideDeckFurniture, SlideLayoutChange } from "./SlideDeckLook";
import {
  type SlideLook,
  slideDeckFurniture,
  slideDeckNumbered,
  slideDeckNumbers,
  slideFurnitureHiddenSet,
  type SlideGuides,
  slideBackgroundOf,
  slideDeckGuides,
  slideLookOf,
  slideShowsNumber,
  slideFurnished,
  slideWithLook,
  slideWithNumber,
} from "./slideFurniture.logic";
import { slideWithLayout } from "./slideLayoutChange.logic";
import {
  slideDeckTheme,
  slideThemeApplies,
  slideThemeColors,
  slideThemeOf,
} from "./slideTheme.logic";
import { SlideThemeMenu } from "./SlideThemeMenu";
import { SLIDE_FLOAT, SlideToolButton } from "./SlideTool";
import { SlideToolStrip } from "./SlideToolStrip";
import { SlideRulers } from "./SlideRulers";
import { SlideViewMenu, useSlideView } from "./SlideViewMenu";
import { SlideHistoryButton } from "./SlideHistory";
import {
  SlideCommentLayer,
  type SlideCommentsLink,
  SlideCommentsTab,
  SlideCommentTool,
  useSlideCommenting,
} from "./SlideComments";
import { slideOpenCounts } from "./slideComments.logic";
import {
  SLIDE_RESTORED_SINCE,
  slideRestoredNotice,
  type SlideDeckHistory,
} from "./slideHistory.logic";
import {
  clearSlideDraft,
  keepSlideDraft,
  pruneSlideDrafts,
  slideDraftHash,
  slideDraftKey,
  slideDraftOffer,
  slideSaveTimer,
  type SlideSaveTimer,
  windowClock,
} from "./slideSave.logic";

export interface SlideEditorSlide {
  readonly id: string;
  /** The slide's stored page, in the slide format. Live: it changes when anyone saves the slide. */
  readonly body: string;
  /** Whether this person may delete it: whoever added it, or the board's owner. */
  readonly removable: boolean;
  /**
   * The last restore of the deck that put this slide back: its number, higher with each, and the
   * name of who restored (null: this person). A later one than the editor saw wins over its changes.
   */
  readonly restored?: { readonly n: number; readonly by: string | null } | undefined;
  /** The page an agent's reply wrote over, while that reply is the slide's latest version. */
  readonly agent?:
    | { readonly who: string; readonly before: string; readonly undo: (() => void) | undefined }
    | undefined;
  /** Why this person's ask about the slide was not applied, while that is news. */
  readonly setAside?: string | undefined;
}

export interface SlideEditorProps {
  /** The deck's slides in order, live from the board. */
  readonly slides: ReadonlyArray<SlideEditorSlide>;
  /** The slide that is open. */
  readonly slideId: string;
  /** The deck's name (its section's title), shown in the top bar. */
  readonly title: string;
  /** The board the deck is on, named before the deck in the top bar. */
  readonly boardName?: string | undefined;
  readonly onOpen: (slideId: string) => void;
  /**
   * Saves a slide's page, made from the slide's restore `against`, to the board; what it answers
   * settles once the board took it or not, as `SLIDE_RESTORED_SINCE` when a restore came since.
   */
  readonly onWrite: (slideId: string, body: string, against?: number) => Promise<unknown> | void;
  /** Adds a new slide with this page after `afterSlideId`; the board answers by adding it to `slides`. */
  readonly onAdd: (afterSlideId: string, body: string) => void;
  /** Deletes slides together. */
  readonly onRemove: (slideIds: ReadonlyArray<string>) => void;
  /** Moves a slide to this index in the deck. */
  readonly onMove: (slideId: string, toIndex: number) => void;
  /** Puts these slides of the deck in this order, in the places they hold. */
  readonly onArrange?: ((order: ReadonlyArray<string>) => void) | undefined;
  /**
   * The board's own undo for adding, deleting and moving the deck's slides: `mark` makes a change
   * as one named step (null when it made none), which `travel` takes back or does again while it
   * is still the board's newest. Absent: those changes cannot be undone here.
   */
  readonly deckSteps?:
    | {
        readonly mark: (change: () => void) => string | null;
        readonly travel: (mark: string, direction: "undo" | "redo") => boolean;
      }
    | undefined;
  /** Adds slides with these pages after `afterSlideId`, as many as the board has room for. */
  readonly onAddSlides?:
    | ((afterSlideId: string, pages: ReadonlyArray<string>) => SlidesAdded)
    | undefined;
  readonly onPresent: (slideId: string) => void;
  /** Downloads the deck as a file. */
  readonly onExport?: ((kind: SlideExportKind) => void) | undefined;
  /** A running download's progress, shown inside the editor while it is open. */
  readonly exportPanel?: ReactNode;
  readonly onClose: () => void;
  /**
   * Keeps an image file with the board, for pasting, dropping and choosing image files. Absent
   * where the board cannot keep files, and for someone who cannot change it: images go by address.
   */
  readonly uploadPicture?: SlidePictureUpload | undefined;
  /** The deck's saved versions. Absent where the board keeps none, as on someone's own computer. */
  readonly history?: SlideDeckHistory | undefined;
  /** Who else has the deck open, where the board's host passes that on. */
  readonly live?: SlideEditLive | undefined;
  /** The board's comment threads on the deck's slides. */
  readonly comments?: SlideCommentsLink | undefined;
  /** Polls can be added: the board passes a presentation on to the people following it. */
  readonly polls?: boolean;
  /** The board, naming the unsaved pages this browser keeps for its slides. Absent: none kept. */
  readonly draftsFor?: string | undefined;
  /** Agents' replies as they land on the deck's slides, where the board shows agents at work. */
  readonly agents?: SlideAgentsLink | undefined;
  /** Asking this person's own agent about the slide or the deck. Absent where they cannot. */
  readonly ask?: (SlideAskLink & { readonly sectionId: string | undefined }) | undefined;
  /**
   * The agent whose conversation was open beside the board, which the editor opens on: its Agent
   * tab on that agent, with what was being written to it.
   */
  readonly agentStart?:
    | {
        readonly boxId: string;
        readonly draft: string;
        /** Empties that conversation's own message box once its words went from here. */
        readonly clearDraft: () => void;
      }
    | undefined;
  /** Opens the Agent tab on one of this person's agents, from outside the editor. */
  readonly agentHandle?: Ref<(boxId: string) => void> | undefined;
}

const DRAFT_OFFER = "You had changes on this slide that were not saved. Restore them?";
const NOTICE_MS = 5_000;
const HISTORY_MAX = 200;
/** How long a run of steps from one field stays one undo step. */
const COALESCE_MS = 1_500;
/** Room around the slide on the canvas, in screen pixels. */
const CANVAS_MARGIN = 40;
// Under the slide the notes sit close, as in a deck's outline.
const CANVAS_MARGIN_Y = 24;
const ZOOM_LEAST = 0.05;
const ZOOM_MOST = 4;
const SENT_KEPT = 8;
/** How soon after this person's save another's can still have been made without it. */
const CONCURRENT_MS = 10_000;
const PANEL_KEY = "tinkjam:slide-panel-open";
const TABLE_MENU = [
  { op: "row-above", label: "Add row above" },
  { op: "row-below", label: "Add row below" },
  { op: "column-left", label: "Add column left" },
  { op: "column-right", label: "Add column right" },
  { op: "remove-row", label: "Delete row" },
  { op: "remove-column", label: "Delete column" },
] as const;

/** A page undo or redo puts back, and when it was kept, to order it among the deck's steps. */
interface Kept {
  readonly body: string;
  readonly at: number;
}
interface History {
  readonly past: ReadonlyArray<Kept>;
  readonly future: ReadonlyArray<Kept>;
}
const NO_HISTORY: History = { past: [], future: [] };
const NO_COLORS: ReturnType<typeof slideThemeColors> = [];

interface Owed {
  readonly slideId: string;
  readonly body: string;
}

/** A change to the deck's slides, named on the board's history, which undoes it. */
interface DeckStep {
  readonly mark: string;
  readonly at: number;
  /** The slide open before the change, and after it: Undo and Redo open them again. */
  readonly before: string;
  readonly after?: string;
}
interface DeckSteps {
  readonly undo: ReadonlyArray<DeckStep>;
  readonly redo: ReadonlyArray<DeckStep>;
}
const NO_DECK_STEPS: DeckSteps = { undo: [], redo: [] };

/** The last deck-wide look change: each changed slide's look before it, and the one chosen. */
interface ThemeStep {
  readonly before: ReadonlyMap<string, SlideLook>;
  readonly to: SlideLook;
  readonly undone: boolean;
  readonly at: number;
  /** Changes made in one sitting of the same panel, undone as one. */
  readonly session?: string | null;
}

const MOTION_REFUSALS: Readonly<Record<string, string>> = {
  "too-long": SLIDE_FULL,
  "out-of-order": "That would make it leave or move before it appears.",
  "no-element": "That part of the slide is gone. Try again.",
  "no-slide": "This page has no slide to animate.",
};

/** Measures the canvas the slide is fitted to, for as long as it is drawn, and hears its wheel. */
const canvasMeasurer =
  (
    onSize: (size: { width: number; height: number }) => void,
    onWheel: (event: WheelEvent) => void,
  ) =>
  (canvas: HTMLDivElement | null) => {
    if (canvas === null) return;
    const stopObserving = observeResize(canvas, (entries) => {
      const rect = entries[0]?.contentRect;
      if (rect !== undefined) onSize({ width: rect.width, height: rect.height });
    });
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stopObserving();
      canvas.removeEventListener("wheel", onWheel);
    };
  };

const newNonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

const say = (frame: HTMLIFrameElement | null, message: Record<string, unknown>) =>
  // The frame's origin is opaque, so none can be named; nothing said here is private.
  frame?.contentWindow?.postMessage({ source: SLIDE_EDIT_SOURCE, ...message }, "*");

const TYPING = "input, textarea, select, [contenteditable='true'], [contenteditable='']";
const CONTROL =
  "button, a, [role='button'], [role='radio'], [role='menuitem'], [role='option'], [role='tab']";

// The rail's and the side panel's widths (`w-41`, `w-90`).
const RAIL_WIDTH = 164;
const PANEL_WIDTH = 360;
/** Whether the side panel would leave the slide narrower than about half the window. */
const panelCramps = () =>
  window.innerWidth - RAIL_WIDTH - PANEL_WIDTH - CANVAS_MARGIN * 2 < window.innerWidth / 2;

/** Open unless closed before, or this session's choice; a cramped window starts it closed. */
const readPanelOpen = () => {
  try {
    const chosen =
      window.sessionStorage.getItem(PANEL_KEY) ??
      (panelCramps() ? "0" : window.localStorage.getItem(PANEL_KEY));
    return chosen !== "0";
  } catch {
    return !panelCramps();
  }
};

/**
 * The slide editor: the deck's slides down the side, the open slide on a canvas, and Design,
 * Animate and Layers beside it. The slide is edited inside its own sandboxed frame
 * (`slideEditFrame.ts`); this shell keeps the truth, rebuilds the stored page from what the
 * frame sends, keeps undo per slide, and saves to the board a moment after the last change.
 */
export function SlideEditor({
  slides,
  slideId,
  title,
  boardName,
  onOpen,
  onWrite,
  onAdd,
  onRemove,
  onMove,
  onArrange,
  deckSteps,
  onAddSlides,
  onPresent,
  onExport,
  exportPanel,
  onClose,
  uploadPicture,
  history: deckHistory,
  live,
  comments,
  polls = false,
  draftsFor,
  agents,
  ask,
  agentStart,
  agentHandle,
}: SlideEditorProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  // Hears where the ghost for "move it here" was dragged, once.
  const ghostDone = useRef<((x: number, y: number) => void) | null>(null);
  // Each kept as state for what is drawn and as a ref for handlers, which may run twice before
  // a render.
  const [working, setWorking] = useState<Owed | null>(null);
  const workingRef = useRef<Owed | null>(null);
  const [history, setHistory] = useState<ReadonlyMap<string, History>>(new Map());
  const historyRef = useRef<ReadonlyMap<string, History>>(history);
  const owedRef = useRef<Owed | null>(null);
  // The stored version this person's working copy started from, to merge someone else's into.
  const baseRef = useRef<Owed | null>(null);
  const sentRef = useRef<ReadonlyArray<string>>([]);
  // This person's last save as the board took it back, and the version it was made from: a save
  // someone made at the same time, from that older version, lands after it.
  const echoRef = useRef<{ slideId: string; body: string; from: string | null; at: number } | null>(
    null,
  );
  const lastTagRef = useRef<{ tag: string; at: number; slideId: string } | null>(null);
  const saveTimerRef = useRef<SlideSaveTimer | null>(null);
  const hashesRef = useRef<ReadonlyMap<string, string>>(new Map());
  const [saving, setSaving] = useState(false);
  // Saves sent and not yet answered.
  const [sending, setSending] = useState(0);
  // Pages whose newest save the board did not take, by slide, until one is taken.
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(() => new Map());
  const newestSaveRef = useRef(new Map<string, number>());
  const savesRef = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef(0);
  const [selection, setSelection] = useState<SlideSelection | null>(null);
  // What this person writes to their agent, and which one, kept while they switch tabs.
  const [asking, setAsking] = useState<SlideAsking>(() =>
    newSlideAsking(agentStart?.boxId ?? null, agentStart?.draft ?? ""),
  );
  const askFieldRef = useRef<HTMLTextAreaElement>(null);
  // The words carried over from the conversation beside the board, until they go from here.
  const carriedRef = useRef(agentStart !== undefined && agentStart.draft.trim() !== "");
  // The agent note under the slide this person closed, by slide and the page it was about.
  const [stripHidden, setStripHidden] = useState<string | null>(null);
  // The slides there were when this person asked for a new one, until the board adds it.
  const addingRef = useRef<ReadonlyArray<string> | null>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [tab, setTab] = useState<SlidePanelTab>(
    agentStart !== undefined && ask !== undefined ? "agent" : "design",
  );
  const presence = useEditPresence(live, slideId);
  const commenting = useSlideCommenting(comments);
  const commentCounts = comments === undefined ? undefined : slideOpenCounts(comments.threads);
  // While an element is dragged or resized, someone else's save waits until it lands.
  const movingRef = useRef(false);
  const heldRef = useRef(false);
  // Opened beside an agent's conversation, the panel stays open on it; this choice is not kept.
  const [panelOpen, setPanelOpen] = useState(() =>
    agentStart !== undefined && ask !== undefined ? true : readPanelOpen(),
  );
  // A narrow window has no room beside the slide: the panel opens over it, only when asked for.
  const narrow = useMediaQuery("max-md");
  const [panelOver, setPanelOver] = useState(false);
  const panelShown = narrow ? panelOver : panelOpen;
  const [zoom, setZoom] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [menu, setMenu] = useState<{ x: number; y: number; on: boolean } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [relayout, setRelayout] = useState(false);
  const [themeStep, setThemeStep] = useState<ThemeStep | null>(null);
  const themeStepRef = useRef<ThemeStep | null>(null);
  const [deckStepsNow, setDeckSteps] = useState<DeckSteps>(NO_DECK_STEPS);
  const deckStepsRef = useRef<DeckSteps>(NO_DECK_STEPS);
  // Orders the slide's own steps, the deck's and the look's, so Undo always takes the newest.
  const clockRef = useRef(0);
  const tick = () => ++clockRef.current;
  // Pages written here to slides that are not open, until the board's copy catches up.
  const wroteRef = useRef<ReadonlyMap<string, { readonly over: string; readonly body: string }>>(
    new Map(),
  );
  // Each slide's restore as this editor last took it in, once it has; saves say they were made
  // from it, and a later one wins over everything here.
  const restoresRef = useRef<ReadonlyMap<string, number> | null>(null);
  // Saves sent and not answered yet.
  const pendingRef = useRef(new Set<Promise<unknown>>());
  const [preview, setPreview] = useState<{
    id: number;
    body: string;
    plan: SlidePreviewPlan;
  } | null>(null);

  const openSlide = slides.find((slide) => slide.id === slideId);
  const stored = openSlide?.body;
  const stripKey = `${slideId}|${stored?.length ?? 0}|${openSlide?.setAside ?? ""}`;
  const body = working?.slideId === slideId ? working.body : (stored ?? "");
  const restoreOf = (id: string) =>
    restoresRef.current?.get(id) ?? slides.find((slide) => slide.id === id)?.restored?.n ?? 0;
  const draftKeyOf = (id: string) =>
    draftsFor === undefined ? undefined : slideDraftKey(draftsFor, id);
  /** This browser's unsaved page for the slide as it opens, when one is worth offering back. */
  const draftOfferFor = (id: string, page: string | undefined) => {
    const key = draftKeyOf(id);
    if (key === undefined || page === undefined) return null;
    const restored = slides.find((slide) => slide.id === id)?.restored?.n ?? 0;
    const draft = slideDraftOffer(key, { body: page, restored }, Date.now());
    return draft === null ? null : { slideId: id, body: draft };
  };
  // What the frame was loaded with; a new one loads the frame afresh.
  const [stage, setStage] = useState(() => ({ id: 0, slideId, body }));
  const [draftOffer, setDraftOffer] = useState(() => {
    if (draftsFor !== undefined) pruneSlideDrafts(Date.now());
    return draftOfferFor(slideId, stored);
  });
  if (stage.slideId !== slideId && stored !== undefined) {
    setStage({ id: stage.id + 1, slideId, body });
    setSelection(null);
    setPreview(null);
    setDraftOffer(draftOfferFor(slideId, stored));
  }
  const motion = slideMotionOf(body);
  const layers = slideLayersOf(body);
  const deckBodies = () => slides.map((slide) => (slide.id === slideId ? body : slide.body));
  const deckTheme = slideDeckTheme(deckBodies());
  const deckFurniture = slideDeckFurniture(deckBodies());
  const deckGuides = slideDeckGuides(deckBodies());
  const [view, changeView] = useSlideView();
  const openNumber = slideShowsNumber(body)
    ? (slideDeckNumbers(deckBodies())[slides.findIndex((slide) => slide.id === slideId)] ?? null)
    : null;
  // The frame draws the slide's number; it loads afresh when the slide moves to another place.
  const [numbered, setNumbered] = useState({ stageId: stage.id, number: openNumber });
  if (numbered.stageId !== stage.id) setNumbered({ stageId: stage.id, number: openNumber });
  else if (numbered.number !== openNumber && stage.slideId === slideId) {
    setStage({ id: stage.id + 1, slideId, body });
    setSelection(null);
  }
  const openTheme = body.includes("data-tj-theme") ? slideThemeOf(body) : undefined;
  const themeColors = openTheme === undefined ? NO_COLORS : slideThemeColors(openTheme);
  const [linkAsked, setLinkAsked] = useState(0);
  // The page the frame's section came from and the section it shows: for handlers only.
  const frameStateRef = useRef<{ stageId: number; base: string; shown: string } | null>(null);
  const shown = () => {
    const current = frameStateRef.current;
    if (current !== null && current.stageId === stage.id) return current;
    const fresh = { stageId: stage.id, base: stage.body, shown: slideEditSection(stage.body) };
    frameStateRef.current = fresh;
    return fresh;
  };
  const post = (message: Record<string, unknown>) => say(frameRef.current, message);
  const storedNow = () => slides.find((slide) => slide.id === stage.slideId)?.body ?? "";
  const bodyNow = () =>
    workingRef.current?.slideId === stage.slideId ? workingRef.current.body : storedNow();
  const setWorkingBody = (next: Owed | null) => {
    workingRef.current = next;
    setWorking(next);
  };
  const setHistoryOf = (id: string, next: History) => {
    const all = new Map(historyRef.current);
    all.set(id, next);
    historyRef.current = all;
    setHistory(all);
  };
  const notify = (text: string) => {
    window.clearTimeout(noticeTimerRef.current);
    setNotice(text);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  };

  const lostToRestore = useStableCallback((id: string) =>
    notify(slideRestoredNotice(slides.find((slide) => slide.id === id)?.restored?.by)),
  );
  const saveTimer = () =>
    (saveTimerRef.current ??= slideSaveTimer(
      windowClock,
      () => flush(),
      () => pendingRef.current.size > 0,
    ));
  /** Saves a page as made from the slide's restore this editor last took in. */
  const write = (id: string, page: string) => {
    const sent = onWrite(id, page, restoreOf(id));
    if (sent === undefined) return undefined;
    const pending = pendingRef.current;
    pending.add(sent);
    const n = ++savesRef.current;
    newestSaveRef.current.set(id, n);
    const settled = () => {
      pending.delete(sent);
      if (pending.size === 0) saveTimer().answered();
    };
    const answered = (taken: boolean) => {
      settled();
      // A newer save of the slide carries the whole page, and answers for it.
      if (newestSaveRef.current.get(id) !== n) return;
      setFailed((was) => {
        if (taken ? !was.has(id) : was.get(id) === page) return was;
        const next = new Map(was);
        if (taken) next.delete(id);
        else next.set(id, page);
        return next;
      });
    };
    void sent.then(
      (answer) => {
        answered(answer !== false);
        if (answer === SLIDE_RESTORED_SINCE) lostToRestore(id);
        const key = draftKeyOf(id);
        if (key !== undefined && (answer === true || answer === SLIDE_RESTORED_SINCE)) {
          clearSlideDraft(key, page);
        }
      },
      () => answered(false),
    );
    return sent;
  };
  /** Keeps the slide's unsaved page in this browser, made over its stored page or a save of it. */
  const keepDraft = (id: string, page: string) => {
    const key = draftKeyOf(id);
    if (key === undefined) return;
    const over = [slides.find((slide) => slide.id === id)?.body ?? "", ...sentRef.current];
    // Hashed once each: a draft is kept on every change, as often as typing is posted.
    const hashes = new Map(
      [...new Set(over)].map((one) => [one, hashesRef.current.get(one) ?? slideDraftHash(one)]),
    );
    hashesRef.current = hashes;
    keepSlideDraft(key, {
      body: page,
      from: [...hashes.values()],
      restored: restoreOf(id),
      at: Date.now(),
    });
  };
  const send = (id: string, page: string) => {
    const sent = write(id, page);
    if (sent === undefined) return;
    setSending((count) => count + 1);
    const answered = () => setSending((count) => count - 1);
    void sent.then(answered, answered);
  };
  const retry = () => {
    for (const [id, page] of failed) {
      if (slides.some((slide) => slide.id === id)) send(id, page);
    }
  };
  const flush = useStableCallback(() => {
    saveTimer().done();
    const owed = owedRef.current;
    if (owed === null) return;
    owedRef.current = null;
    setSaving(false);
    sentRef.current = [...sentRef.current, owed.body].slice(-SENT_KEPT);
    send(owed.slideId, owed.body);
  });
  /** Saves what is owed, settled once the board answered every save still on its way. */
  const flushed = useStableCallback(() => {
    flush();
    return Promise.allSettled(pendingRef.current);
  });
  const owe = (id: string, next: string) => {
    owedRef.current = { slideId: id, body: next };
    setSaving(true);
    keepDraft(id, next);
    if (document.visibilityState === "hidden") flush();
    else saveTimer().owed();
  };
  const setDeckStepsTo = (next: DeckSteps) => {
    deckStepsRef.current = next;
    setDeckSteps(next);
  };
  const setThemeStepTo = (next: ThemeStep | null) => {
    themeStepRef.current = next;
    setThemeStep(next);
  };
  /** A new look for the deck: nothing undone before it can be done again. */
  const newThemeStep = (next: ThemeStep | null) => {
    setThemeStepTo(next);
    if (next !== null && deckStepsRef.current.redo.length > 0) {
      setDeckStepsTo({ ...deckStepsRef.current, redo: [] });
    }
  };
  const change = (next: string, remember: boolean, tag: string | null = null) => {
    const id = stage.slideId;
    if (remember && themeStepRef.current !== null) setThemeStepTo(null);
    if (remember && deckStepsRef.current.redo.length > 0) {
      setDeckStepsTo({ ...deckStepsRef.current, redo: [] });
    }
    if (baseRef.current?.slideId !== id) baseRef.current = { slideId: id, body: storedNow() };
    if (remember) {
      const now = Date.now();
      const last = lastTagRef.current;
      const joined =
        tag !== null &&
        last !== null &&
        last.tag === tag &&
        last.slideId === id &&
        now - last.at < COALESCE_MS;
      lastTagRef.current = tag === null ? null : { tag, at: now, slideId: id };
      if (!joined) {
        const kept = historyRef.current.get(id) ?? NO_HISTORY;
        setHistoryOf(id, {
          past: [...kept.past, { body: bodyNow(), at: tick() }].slice(-HISTORY_MAX),
          future: [],
        });
      }
    }
    setWorkingBody({ slideId: id, body: next });
    owe(id, next);
  };
  /** Shows another version of the open slide: in place when only its section differs. */
  const show = (next: string) => {
    const current = shown();
    if (slideFrame(next) === slideFrame(current.base)) {
      const html = slideEditSection(next);
      frameStateRef.current = { stageId: current.stageId, base: next, shown: html };
      if (html !== current.shown) post({ type: "section", html });
      return;
    }
    setStage({ id: stage.id + 1, slideId: stage.slideId, body: next });
    setSelection(null);
  };
  const refuse = () => {
    post({ type: "section", html: shown().shown });
    notify(SLIDE_FULL);
  };
  const accept = (html: string, tag: string | null) => {
    const current = shown();
    if (html === current.shown) return;
    const edited = slidePageWithSection(current.base, html);
    if (edited === null) {
      post({ type: "section", html: current.shown });
      return;
    }
    const next = slideNameFollowed(current.base, edited);
    if (!slideFits(next)) {
      refuse();
      return;
    }
    frameStateRef.current = { ...current, base: next, shown: html };
    change(next, true, tag);
  };
  /** Puts a page made here, not in the frame, on the slide: shown, saved, and one undo step. */
  const applyPage = (next: string | null, tag: string | null = null) => {
    if (next === null || next === bodyNow()) return;
    if (!slideFits(next)) {
      notify(SLIDE_FULL);
      return;
    }
    show(next);
    change(next, true, tag);
  };
  const applyMotion = (edit: SlideMotionEdit, tag: string | null = null) => {
    if (!edit.ok) {
      notify(MOTION_REFUSALS[edit.reason] ?? SLIDE_FULL);
      return;
    }
    applyPage(edit.body, tag);
  };
  /**
   * Puts slides of the deck in another look (`lookOf` says which, by slide), the open one shown
   * and saved like any change and the rest saved at once. Their undo histories follow, so undoing
   * an older change on a slide keeps its new look. Answers each changed slide's look before.
   */
  const restyleDeck = (lookOf: (slideId: string) => SlideLook | undefined) => {
    const before = new Map<string, SlideLook>();
    let full = 0;
    for (const slide of slides) {
      const look = lookOf(slide.id);
      if (look === undefined) continue;
      const open = slide.id === stage.slideId;
      const wrote = wroteRef.current.get(slide.id);
      const current = open
        ? bodyNow()
        : wrote !== undefined && wrote.over === slide.body
          ? wrote.body
          : slide.body;
      const next = slideWithLook(current, look);
      if (typeof next !== "string") {
        full += 1;
        continue;
      }
      if (next === current) continue;
      before.set(slide.id, slideLookOf(current));
      const kept = historyRef.current.get(slide.id);
      if (kept !== undefined) {
        const restyled = (page: Kept) => {
          const done = slideWithLook(page.body, look);
          return typeof done === "string" ? { ...page, body: done } : page;
        };
        setHistoryOf(slide.id, {
          past: kept.past.map(restyled),
          future: kept.future.map(restyled),
        });
      }
      if (open) {
        lastTagRef.current = null;
        show(next);
        change(next, false);
      } else {
        wroteRef.current = new Map(wroteRef.current).set(slide.id, {
          over: slide.body,
          body: next,
        });
        write(slide.id, next);
      }
    }
    if (full > 0) {
      notify(
        `${full} ${full === 1 ? "slide is" : "slides are"} too full to change. Remove something from ${full === 1 ? "it" : "them"} first.`,
      );
    }
    return before;
  };
  /** Changes the look of every slide that follows the theme; one sitting of a panel is one step. */
  const changeLook = (look: SlideLook, session: string | null = null) => {
    const applies = new Set(
      slides
        .filter((slide) => slideThemeApplies(slide.id === slideId ? body : slide.body))
        .map((slide) => slide.id),
    );
    const before = restyleDeck((id) => (applies.has(id) ? look : undefined));
    const step = themeStepRef.current;
    if (session !== null && step !== null && !step.undone && step.session === session) {
      const all = new Map(step.before);
      for (const [id, was] of before) if (!all.has(id)) all.set(id, was);
      setThemeStepTo({ ...step, before: all, to: { ...step.to, ...look } });
      return;
    }
    newThemeStep(
      before.size === 0 ? null : { before, to: look, undone: false, at: tick(), session },
    );
  };
  const chooseTheme = (themeId: string) => changeLook({ theme: themeId });
  /** The deck's guides changed: every slide keeps them, as one step. */
  const changeGuides = (guides: SlideGuides) => {
    const before = restyleDeck(() => ({ guides }));
    newThemeStep(
      before.size === 0
        ? null
        : { before, to: { guides }, undone: false, at: tick(), session: null },
    );
  };
  /** Every slide in the deck gets the open slide's background, as one step. */
  const backgroundToAll = () => {
    const background = slideBackgroundOf(bodyNow());
    const before = restyleDeck(() => ({ background }));
    newThemeStep(
      before.size === 0
        ? null
        : { before, to: { background }, undone: false, at: tick(), session: null },
    );
  };
  const furnished = (page: string) => slideFurnished(page, deckBodies());
  /** Takes a change to the deck's slides back on the board, or does it again. */
  const travelDeck = (step: DeckStep, direction: "undo" | "redo") => {
    flush();
    const steps = deckStepsRef.current;
    const went = deckSteps?.travel(step.mark, direction) === true;
    const rest = steps[direction].slice(0, -1);
    if (!went) {
      setDeckStepsTo({ ...steps, [direction]: rest });
      notify(
        `That cannot be ${direction === "undo" ? "undone" : "redone"}: the slides changed since.`,
      );
      return;
    }
    // The slide each side of the step is open again, so its own steps are the next to take.
    if (direction === "undo") {
      const moved = { ...step, at: tick(), after: stage.slideId };
      setDeckStepsTo({ undo: rest, redo: [...steps.redo, moved] });
      if (step.before !== stage.slideId) onOpen(step.before);
    } else {
      setDeckStepsTo({ undo: [...steps.undo, { ...step, at: tick() }], redo: rest });
      if (step.after !== undefined && step.after !== stage.slideId) onOpen(step.after);
    }
  };
  // Undo takes the newest of the open slide's own steps, the deck's and the look's; Redo the one
  // undone last.
  const undo = () => {
    const deck = deckStepsRef.current.undo.at(-1);
    const step = themeStepRef.current;
    const theme = step !== null && !step.undone ? step : undefined;
    const id = stage.slideId;
    const kept = historyRef.current.get(id);
    const previous = kept?.past.at(-1);
    const newest = Math.max(deck?.at ?? -1, theme?.at ?? -1, previous?.at ?? -1);
    if (deck !== undefined && deck.at === newest) {
      travelDeck(deck, "undo");
      return;
    }
    if (theme !== undefined && theme.at === newest) {
      restyleDeck((slideId) => theme.before.get(slideId));
      setThemeStepTo({ ...theme, undone: true, at: tick() });
      return;
    }
    if (kept === undefined || previous === undefined) return;
    lastTagRef.current = null;
    setHistoryOf(id, {
      past: kept.past.slice(0, -1),
      future: [...kept.future, { body: bodyNow(), at: tick() }],
    });
    show(previous.body);
    change(previous.body, false);
  };
  const redo = () => {
    const deck = deckStepsRef.current.redo.at(-1);
    const step = themeStepRef.current;
    const theme = step !== null && step.undone ? step : undefined;
    const id = stage.slideId;
    const kept = historyRef.current.get(id);
    const next = kept?.future.at(-1);
    const newest = Math.max(deck?.at ?? -1, theme?.at ?? -1, next?.at ?? -1);
    if (deck !== undefined && deck.at === newest) {
      travelDeck(deck, "redo");
      return;
    }
    if (theme !== undefined && theme.at === newest) {
      restyleDeck((slideId) => (theme.before.has(slideId) ? theme.to : undefined));
      setThemeStepTo({ ...theme, undone: false, at: tick() });
      return;
    }
    if (kept === undefined || next === undefined) return;
    lastTagRef.current = null;
    setHistoryOf(id, {
      past: [...kept.past, { body: bodyNow(), at: tick() }],
      future: kept.future.slice(0, -1),
    });
    show(next.body);
    change(next.body, false);
  };
  const open = useStableCallback((id: string) => {
    flush();
    if (id !== slideId) onOpen(id);
  });
  /**
   * Changes the deck's slides as one step Undo takes back, newest of all: nothing undone before it
   * can be done again. Answers whether it is a step.
   */
  const deckStep = (made: () => void) => {
    if (deckSteps === undefined) {
      made();
      return false;
    }
    const mark = deckSteps.mark(made);
    if (mark === null) return false;
    lastTagRef.current = null;
    if (themeStepRef.current?.undone === true) setThemeStepTo(null);
    const all = new Map(
      [...historyRef.current].map(([id, kept]) => [id, { past: kept.past, future: [] }] as const),
    );
    historyRef.current = all;
    setHistory(all);
    setDeckStepsTo({
      undo: [...deckStepsRef.current.undo, { mark, at: tick(), before: stage.slideId }].slice(
        -HISTORY_MAX,
      ),
      redo: [],
    });
    return true;
  };
  // Nothing made here before a restore can be undone back.
  const forgetDeckSteps = () => setDeckStepsTo(NO_DECK_STEPS);
  const moveSlide = (id: string, toIndex: number) => deckStep(() => onMove(id, toIndex));
  const add = (after: string, page: string) => {
    addingRef.current = slides.map((slide) => slide.id);
    deckStep(() => onAdd(after, page));
  };
  const duplicate = (id: string) =>
    add(
      id,
      slidePageRenewed(
        id === slideId ? body : (slides.find((slide) => slide.id === id)?.body ?? ""),
      ),
    );
  const [deleting, setDeleting] = useState<ReadonlyArray<string> | null>(null);
  /**
   * Deletes slides as one step that Undo brings back; more than one asks first. Slides that are
   * someone else's stay, and a deck keeps one slide.
   */
  const removeSlides = (ids: ReadonlyArray<string>, ask = true) => {
    setDeleting(null);
    const mine = slides.filter((slide) => ids.includes(slide.id) && slide.removable);
    const others = ids.length - mine.length;
    if (mine.length === 0) {
      if (others > 0) notify("Only whoever added a slide, or the board owner, can delete it.");
      return;
    }
    if (mine.length >= slides.length) {
      notify("A deck keeps at least one slide.");
      return;
    }
    if (ask && mine.length > 1) {
      setDeleting(mine.map((slide) => slide.id));
      return;
    }
    const going = mine.map((slide) => slide.id);
    if (going.includes(slideId)) {
      const index = slides.findIndex((slide) => slide.id === slideId);
      const neighbour =
        slides.slice(index + 1).find((slide) => !going.includes(slide.id)) ??
        slides
          .slice(0, index)
          .toReversed()
          .find((slide) => !going.includes(slide.id));
      if (neighbour !== undefined) open(neighbour.id);
    } else flush();
    const undoable = deckStep(() => onRemove(going));
    const count = going.length === 1 ? "Slide" : `${going.length} slides`;
    const back = undoable ? ` Undo brings ${going.length === 1 ? "it" : "them"} back.` : "";
    const stayed =
      others === 0
        ? ""
        : ` ${others} ${others === 1 ? "is" : "are"} someone else's, so ${others === 1 ? "it stays" : "they stay"}.`;
    notify(`${count} deleted.${back}${stayed}`);
  };
  const skipSlides = (ids: ReadonlyArray<string>, skip: boolean) => {
    for (const id of ids) {
      if (id === stage.slideId) {
        applyPage(slideSkipSet(bodyNow(), skip));
        continue;
      }
      const page = slides.find((slide) => slide.id === id)?.body;
      const next = page === undefined ? null : slideSkipSet(page, skip);
      if (page !== undefined && next !== null && next !== page) write(id, next);
    }
  };
  const slideSet = useSlideSet({
    slides,
    openId: slideId,
    pageOf: (id) => (id === slideId ? body : (slides.find((slide) => slide.id === id)?.body ?? "")),
    open,
    onArrange: onArrange === undefined ? undefined : (order) => deckStep(() => onArrange(order)),
    onAddSlides:
      onAddSlides === undefined
        ? undefined
        : (after, pages) => {
            let added: SlidesAdded = { added: [], why: null };
            deckStep(() => {
              added = onAddSlides(after, pages);
            });
            return added;
          },
    duplicateOne: duplicate,
    remove: (ids) => removeSlides(ids),
    skip: skipSlides,
    notify,
    adding: () => {
      flush();
      addingRef.current = slides.map((slide) => slide.id);
    },
  });
  // Made when a handler needs it, from what is true then.
  const clipboard = () =>
    slideClipboardOf({
      slideId: stage.slideId,
      themed: () => bodyNow().includes("data-tj-theme"),
      selectedElements: () => {
        if (selection === null || selection.inGroup || selection.editing) return null;
        const section = new DOMParser()
          .parseFromString(bodyNow(), "text/html")
          .querySelector("section");
        if (section === null) return null;
        return selection.indexes.flatMap((index) => {
          const el = section.children[index];
          return el === undefined ? [] : [el.outerHTML];
        });
      },
      selection,
      insert: (html, place) => {
        post({ type: "insert", html, place });
        frameRef.current?.focus();
      },
      style: (change) => post({ type: "style", change, tag: null }),
      addPicture: (file) => void addPicture(file),
      pasteSlides: (pages) => slideSet.paste(pages),
      notify: (text) => notify(text),
    });
  const paste = () => clipboard().pasteFromMenu();
  // Ctrl+Shift+V outside the frame: the paste event that follows asks for text alone.
  const pastePlainRef = useRef(false);

  const fit =
    area.width === 0
      ? 0.1
      : Math.max(
          ZOOM_LEAST,
          Math.min(
            (area.width - CANVAS_MARGIN * 2) / SLIDE_WIDTH,
            (area.height - CANVAS_MARGIN_Y * 2) / SLIDE_HEIGHT,
          ),
        );
  const scale = zoom ?? fit;
  const offset = zoom === null ? { x: 0, y: 0 } : pan;
  const slideLeft = area.width / 2 - (SLIDE_WIDTH * scale) / 2 + offset.x;
  const slideTop = area.height / 2 - (SLIDE_HEIGHT * scale) / 2 + offset.y;
  /** Zooms to `next`, keeping the canvas point `about` (its middle by default) still. */
  const zoomTo = (next: number | null, about?: { x: number; y: number }) => {
    if (next === null) {
      setZoom(null);
      setPan({ x: 0, y: 0 });
      return;
    }
    const target = Math.min(ZOOM_MOST, Math.max(ZOOM_LEAST, next));
    const at = about ?? { x: area.width / 2, y: area.height / 2 };
    const sx = (at.x - slideLeft) / scale;
    const sy = (at.y - slideTop) / scale;
    setZoom(target);
    setPan({
      x: at.x - sx * target - (area.width / 2 - (SLIDE_WIDTH * target) / 2),
      y: at.y - sy * target - (area.height / 2 - (SLIDE_HEIGHT * target) / 2),
    });
  };
  const panBy = (dx: number, dy: number) => {
    if (zoom === null) setZoom(fit);
    setPan((was) => ({ x: (zoom === null ? 0 : was.x) + dx, y: (zoom === null ? 0 : was.y) + dy }));
  };
  const wheel = (dx: number, dy: number, zooming: boolean, at: { x: number; y: number }) => {
    if (zooming) zoomTo(scale * Math.exp(-dy * 0.0025), at);
    else if (zoom !== null) panBy(-dx, -dy);
  };
  const canvasWheel = useStableCallback((event: WheelEvent) => {
    if (!(event.ctrlKey || event.metaKey) && zoom === null) return;
    event.preventDefault();
    const canvas = event.currentTarget;
    if (!(canvas instanceof HTMLElement)) return;
    const rect = canvas.getBoundingClientRect();
    wheel(event.deltaX, event.deltaY, event.ctrlKey || event.metaKey, {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  });
  const [measureCanvas] = useState(() => canvasMeasurer(setArea, (event) => canvasWheel(event)));
  const frameLeft = slideLeft - SLIDE_EDIT_MARGIN * scale;
  const frameTop = slideTop - SLIDE_EDIT_MARGIN * scale;

  /** Keys the editor itself answers, wherever the focus is. True when it was one of them. */
  /** Shows the Agent tab, on `boxId` when given, ready to write in. */
  const openAgent = (boxId?: string) => {
    flushSync(() => {
      setTab("agent");
      if (boxId !== undefined) setAsking((was) => ({ ...was, target: boxId, failed: false }));
      if (narrow) setPanelOver(true);
      else setPanelOpen(true);
    });
    askFieldRef.current?.focus();
  };
  useImperativeHandle(agentHandle, () => openAgent);
  const shellKey = (key: string, shift: boolean, mod: boolean): boolean => {
    if (mod && (key === "=" || key === "+")) zoomTo(scale * 1.25);
    else if (mod && (key === "-" || key === "_")) zoomTo(scale / 1.25);
    else if (mod && key === "0") zoomTo(1);
    else if (!mod && shift && (key === "!" || key === "1")) zoomTo(null);
    else if (!mod && shift && (key === ")" || key === "0")) zoomTo(1);
    else if (!mod && key === "?") setShortcutsOpen(true);
    else if (!mod && shift && (key === "R" || key === "r")) changeView({ rulers: !view.rulers });
    else if (mod && key === "'") changeView({ grid: view.grid === 0 ? 40 : 0 });
    else if (!mod && (key === "g" || key === "G")) slideSet.setSorting(!slideSet.sorting);
    else if (!mod && (key === "a" || key === "A") && ask !== undefined) openAgent();
    else if (!mod && (key === "c" || key === "C") && comments !== undefined) {
      commenting.togglePlacing();
    } else return false;
    return true;
  };

  const badges = tab === "animate" ? slideStepBadges(motion) : [];
  const pasteTimerRef = useRef(0);
  /** Keeps an image file with the board, then adds it, or puts it in place of the selected image. */
  const addPicture = async (file: Blob | null, replace = false, behind = false) => {
    if (uploadPicture === undefined) return notify(PICTURE_ADDRESS_ONLY);
    if (file === null) return notify(PICTURE_UNREADABLE);
    notify(replace ? "Replacing the image…" : "Adding the image…");
    const ready = await prepareSlidePicture(file);
    if ("problem" in ready) return notify(ready.problem);
    const kept = await uploadPicture(ready.image);
    if ("problem" in kept) return notify(kept.problem);
    window.clearTimeout(noticeTimerRef.current);
    setNotice(null);
    if (replace) {
      post({ type: "style", change: { src: kept.src }, tag: null });
      return;
    }
    if (behind) {
      const backdrop = selection?.backdrop ?? { color: "", gradient: null, image: null };
      const change: SlideStyleChange = {
        backdrop: { ...backdrop, image: { src: kept.src, fit: "cover", dim: 0 } },
      };
      post({ type: "style", change, tag: null });
      return;
    }
    const html = slideImageHtml(kept.src, ready);
    if (html === null) return;
    post({ type: "insert", html, place: "centre" });
    frameRef.current?.focus();
  };
  /** The video's still, read from its provider once and kept with the board like any image. */
  const keepVideoStill =
    uploadPicture === undefined
      ? undefined
      : async (video: RoomSlideVideo) => {
          notify("Adding the video…");
          const still = await slideVideoStillFetch(video);
          const ready = still === null ? null : await prepareSlidePicture(still);
          const kept =
            ready === null || "problem" in ready ? null : await uploadPicture(ready.image);
          window.clearTimeout(noticeTimerRef.current);
          setNotice(null);
          return kept === null || "problem" in kept ? null : kept.src;
        };
  const tellView = useStableCallback((drawn: number) => {
    const frame = frameRef.current;
    if (frame === null) return;
    const style = getComputedStyle(frame);
    say(frame, {
      type: "view",
      scale: drawn,
      color: style.getPropertyValue("--primary").trim(),
      ink: style.getPropertyValue("--primary-foreground").trim(),
    });
  });
  // As text, so the frame hears again only when one of these changed.
  const guidesSaid = JSON.stringify({
    type: "guides",
    xs: deckGuides.xs,
    ys: deckGuides.ys,
    shown: view.rulers,
    grid: view.grid,
    margins: view.margins,
  });
  const tellGuides = useStableCallback((said: string) => {
    const message: unknown = JSON.parse(said);
    if (typeof message === "object" && message !== null) post({ ...message });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the frame, another document, the deck's guides and what this person shows
  useEffect(() => {
    tellGuides(guidesSaid);
  }, [tellGuides, guidesSaid]);
  const tellBadges = useStableCallback((items: ReadonlyArray<{ index: number; text: string }>) =>
    post({ type: "badges", items }),
  );
  const adopt = useStableCallback((remote: string | undefined) => {
    if (remote === undefined) return;
    if (movingRef.current) {
      heldRef.current = true;
      return;
    }
    heldRef.current = false;
    const id = stage.slideId;
    const mine = workingRef.current?.slideId === id ? workingRef.current.body : null;
    const known = mine ?? shown().base;
    const base = baseRef.current?.slideId === id ? baseRef.current.body : null;
    baseRef.current = { slideId: id, body: remote };
    const sent = sentRef.current.indexOf(remote);
    if (sent !== -1) {
      // Taken, as were those sent before it: a page like one of them that comes again is not this.
      sentRef.current = sentRef.current.slice(sent + 1);
      echoRef.current = { slideId: id, body: remote, from: base, at: Date.now() };
      // It gave way to someone else's save that the board then took this one over.
      if (mine === null && owedRef.current === null && remote !== known) show(remote);
      return;
    }
    if (remote === known) return;
    if (mine === null) {
      // What this person types stays while they type: the frame keeps their words in place.
      const typing = selection?.editing === true ? selection.indexes[0] : undefined;
      if (typing !== undefined && slideElementContentChanged(known, remote, typing)) {
        notify(slideClashNotice(othersOnSlide(live, id), "typing"));
      }
      show(remote);
      return;
    }
    // Someone else saved this slide while this person has changes of their own. The very page
    // this person's last save was made from puts that save back, as a restore does: it was not
    // made without it.
    const echo = echoRef.current;
    const from =
      echo !== null &&
      echo.slideId === id &&
      echo.body === base &&
      echo.from !== null &&
      echo.from !== remote &&
      Date.now() - echo.at < CONCURRENT_MS
        ? echo.from
        : base;
    // Where both changed the same thing, unsaved edits here win and saved ones give way.
    const keep = owedRef.current?.slideId === id ? "mine" : "theirs";
    const merged = from === null ? null : slideMergedKeeping(from, mine, remote, keep);
    if (merged !== null && slideFits(merged.body)) {
      const next = merged.body;
      setWorkingBody(next === remote ? null : { slideId: id, body: next });
      show(next);
      if (next !== remote) owe(id, next);
      else if (owedRef.current?.slideId === id) owedRef.current = null;
      if (merged.clashes > 0) notify(slideClashNotice(othersOnSlide(live, id), keep));
      return;
    }
    // Too unsure to merge: unsaved edits here win, saved ones give way.
    if (owedRef.current?.slideId === id) return;
    setWorkingBody(null);
    show(remote);
  });
  // A restored version wins: nothing of this person's from before it stays, or comes back as theirs.
  const restored = useStableCallback(() => {
    forgetDeckSteps();
    setThemeStepTo(null);
    historyRef.current = new Map();
    setHistory(historyRef.current);
    sentRef.current = [];
    echoRef.current = null;
    baseRef.current = null;
    if (owedRef.current !== null) return;
    setWorkingBody(null);
    if (storedNow() !== shown().base) show(storedNow());
  });
  const hear = useStableCallback((message: SlideFrameMessage) => {
    if (message.type === "ready") {
      tellView(scale);
      tellBadges(badges);
      tellGuides(guidesSaid);
    } else if (message.type === "selection") {
      setSelection(message.selection);
      presence.selected(message.selection);
      if (movingRef.current) {
        movingRef.current = false;
        if (heldRef.current) adopt(stored);
      }
    } else if (message.type === "pointer") {
      movingRef.current = message.box !== null;
      presence.pointed(message.at, message.box);
    } else if (message.type === "section") accept(message.html, message.tag);
    else if (message.type === "full") refuse();
    else if (message.type === "undo") undo();
    else if (message.type === "redo") redo();
    else if (message.type === "copy") clipboard().heardCopy(message.html);
    else if (message.type === "paste") clipboard().heardPaste(message.plain, message.data);
    else if (message.type === "picture") void addPicture(message.file);
    else if (message.type === "menu") {
      const rect = frameRef.current?.getBoundingClientRect();
      if (rect !== undefined) {
        setMenu({
          x: rect.left + message.x * scale,
          y: rect.top + message.y * scale,
          on: message.on,
        });
      }
    } else if (message.type === "wheel") {
      wheel(message.dx, message.dy, message.zoom, {
        x: frameLeft + message.x * scale,
        y: frameTop + message.y * scale,
      });
    } else if (message.type === "pan") panBy(message.dx, message.dy);
    else if (message.type === "hit") commenting.heard(message, body);
    else if (message.type === "ghost") {
      if (message.kept) ghostDone.current?.(message.x, message.y);
      ghostDone.current = null;
    } else if (message.type === "unheard") {
      if (!(message.mod && message.alt && clipboard().lookKey(message.key))) {
        shellKey(message.key, message.shift, message.mod);
      }
    } else if (message.type === "link") {
      setTab("design");
      setLinkAsked((asked) => asked + 1);
    } else if (message.type === "guides") {
      changeGuides({ xs: message.xs, ys: message.ys });
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears the slide's own frame, another document
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (event.source === null || event.source !== frameRef.current?.contentWindow) return;
      const message = slideFrameMessage(event.data);
      if (message !== null) hear(message);
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [hear]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the frame, another document, how large it is drawn
  useEffect(() => {
    tellView(scale);
  }, [tellView, scale]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws the animation order's numbers in the frame, another document
  useEffect(() => {
    tellBadges(badges);
  }, [tellBadges, badges]);
  /**
   * A restore of the deck came, which puts slides `ids` back as they were and may delete others:
   * nothing made here before it stays, is merged in, or can be undone back. Says so when that
   * loses changes.
   */
  const yieldToRestore = useStableCallback((ids: ReadonlySet<string>, by: string | null) => {
    const hit = (id: string) => ids.has(id) || !slides.some((slide) => slide.id === id);
    const owed = owedRef.current;
    const dropped = owed !== null && hit(owed.slideId);
    const open = hit(stage.slideId);
    const lost = dropped || (open && selection?.typed === true);
    if (dropped) {
      saveTimer().done();
      owedRef.current = null;
      setSaving(false);
    }
    setFailed((was) => new Map([...was].filter(([id]) => !hit(id))));
    forgetDeckSteps();
    setThemeStepTo(null);
    historyRef.current = new Map();
    setHistory(historyRef.current);
    sentRef.current = [];
    echoRef.current = null;
    baseRef.current = null;
    lastTagRef.current = null;
    wroteRef.current = new Map([...wroteRef.current].filter(([id]) => !ids.has(id)));
    if (open) setWorkingBody(null);
    const page = open ? slides.find((slide) => slide.id === stage.slideId)?.body : undefined;
    if (page !== undefined) {
      // Typing or dragging ends with a fresh frame; the element may be gone from the page.
      if (
        selection?.editing === true ||
        movingRef.current ||
        slideFrame(page) !== slideFrame(shown().base)
      ) {
        movingRef.current = false;
        heldRef.current = false;
        setStage({ id: stage.id + 1, slideId: stage.slideId, body: page });
        setSelection(null);
      } else if (page !== shown().base) show(page);
      frameStateRef.current = { stageId: stage.id, base: page, shown: slideEditSection(page) };
    }
    if (lost) notify(slideRestoredNotice(by));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a restore of the deck, which the board brings, wins over unsaved changes here; ahead of `adopt`, which would merge them in
  useEffect(() => {
    const known = restoresRef.current;
    restoresRef.current = new Map(slides.map((slide) => [slide.id, slide.restored?.n ?? 0]));
    if (known === null) return;
    const advanced = slides.filter(
      (slide) => (slide.restored?.n ?? 0) > (known.get(slide.id) ?? Number.POSITIVE_INFINITY),
    );
    const first = advanced[0];
    if (first === undefined) return;
    yieldToRestore(new Set(advanced.map((slide) => slide.id)), first.restored?.by ?? null);
  }, [slides, yieldToRestore]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows in the frame, another document, a version of this slide someone else saved, merged with unsaved edits here
  useEffect(() => {
    adopt(stored);
  }, [adopt, stored]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the slide the board added for us, once it arrives
  useEffect(() => {
    const known = addingRef.current;
    if (known === null) return;
    const added = slides.find((slide) => !known.includes(slide.id));
    if (added === undefined) return;
    addingRef.current = null;
    open(added.id);
  }, [slides, open]);
  // The deck's order while the open slide was in it, to find its neighbours once it is gone.
  const orderRef = useRef<ReadonlyArray<string>>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the open slide was removed from the board: open the nearest one left, or close
  useEffect(() => {
    if (stored !== undefined) {
      orderRef.current = slides.map((slide) => slide.id);
      return;
    }
    const left = new Set(slides.map((slide) => slide.id));
    const was = orderRef.current;
    const at = was.indexOf(slideId);
    const nearest =
      at === -1
        ? undefined
        : [...was.slice(at + 1), ...was.slice(0, at).toReversed()].find((id) => left.has(id));
    const next = nearest ?? slides[0]?.id;
    if (next === undefined) onClose();
    else onOpen(next);
  }, [stored, slides, slideId, onOpen, onClose]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves what is owed when the editor goes away
  useEffect(() => () => flush(), [flush]);
  const typed = selection?.typed === true;
  const saveBusy = saving || sending > 0 || typed;
  const notSaved = !saveBusy && slides.some((slide) => failed.has(slide.id));
  const unsaved = saveBusy || notSaved;
  const endTyping = useStableCallback(() => {
    post({ type: "end-edit" });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves what is owed as the page is hidden or closed, and asks the browser to warn while it still is
  useEffect(() => {
    if (!unsaved) return;
    const hidden = () => {
      if (document.visibilityState !== "hidden") return;
      endTyping();
      flush();
    };
    const warn = (event: BeforeUnloadEvent) => {
      flush();
      event.preventDefault();
    };
    // In the capture phase, ahead of the board, which sends what is queued as the page goes.
    document.addEventListener("visibilitychange", hidden, true);
    window.addEventListener("pagehide", flush, true);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", hidden, true);
      window.removeEventListener("pagehide", flush, true);
      window.removeEventListener("beforeunload", warn);
    };
  }, [unsaved, flush, endTyping]);

  const focusFrame = () => frameRef.current?.focus();
  const insert = (kind: SlideInsertKind) => {
    post({ type: "insert", html: slideInsertHtml(kind, openTheme !== undefined), place: "centre" });
    focusFrame();
  };
  const insertShape = (kind: SlideShapePick) => {
    if (kind === "rectangle" || kind === "ellipse") insert(kind);
    else {
      post({ type: "insert", html: SHAPES.html(kind, openTheme !== undefined), place: "centre" });
      focusFrame();
    }
  };
  const insertImage = (html: string) => {
    post({ type: "insert", html, place: "centre" });
    focusFrame();
  };
  const pasted = (event: ClipboardEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TYPING) != null) return;
    window.clearTimeout(pasteTimerRef.current);
    slideSet.pasted();
    clipboard().pasteEvent(event, pastePlainRef.current);
    pastePlainRef.current = false;
  };
  const copySlides = (ids: ReadonlyArray<string>, event?: ClipboardEvent<HTMLElement>) =>
    clipboard().copySlides(slideSet.pagesOf(ids), event);
  const cutSlides = (ids: ReadonlyArray<string>, event?: ClipboardEvent<HTMLElement>) => {
    copySlides(ids, event);
    slideSet.removeOwn(ids);
  };
  const railSet: SlideRailSet = {
    ...slideSet.rail,
    onCopy: (id) => copySlides(slideSet.targets(id)),
    onCut: (id) => cutSlides(slideSet.targets(id)),
    onPaste: paste,
  };
  const copied = (event: ClipboardEvent<HTMLDivElement>, cut: boolean) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TYPING) != null) return;
    if (target?.closest("[data-slide-set]") != null) {
      if (cut) cutSlides(slideSet.picked, event);
      else copySlides(slideSet.picked, event);
    } else clipboard().copyEvent(event);
  };
  const draggedOver = (event: DragEvent<HTMLDivElement>) => {
    if (!draggingFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const dropped = (event: DragEvent<HTMLDivElement>) => {
    if (!draggingFiles(event.dataTransfer)) return;
    event.preventDefault();
    void addPicture(pictureFileOf(event.dataTransfer));
  };
  const key = (name: string, mod: boolean, shift = false) =>
    post({ type: "key", key: name, mod, shift });
  const style = (change: SlideStyleChange, tag: string | null = null) =>
    post({ type: "style", change, tag });
  const arrange = (how: SlideArrangeHow, against: "slide" | "selection") =>
    post({ type: "arrange", how, against });
  const selectOnly = (indexes: ReadonlyArray<number>) => post({ type: "select", indexes });

  const playOne = (index: SlideChildIndex, cue: SlideCueKind) => {
    const element = motion.elements[index];
    const step = element?.[cue]?.step;
    if (element === undefined || step === undefined) return;
    const position = motion.steps.findIndex((one) => one.number === step);
    setPreview({
      id: Date.now(),
      body: bodyNow(),
      plan: {
        kind: "one",
        position: Math.max(0, position),
        index,
        cue,
        ms: element.delay + element.ms,
      },
    });
  };
  const playAll = () => {
    const steps = motion.steps.map((step) =>
      Math.max(
        0,
        ...[...step.builds, ...step.exits, ...step.emphases].map((index) => {
          const element = motion.elements[index];
          return element === undefined ? 0 : element.delay + element.ms;
        }),
      ),
    );
    if (steps.length === 0) return;
    setPreview({ id: Date.now(), body: bodyNow(), plan: { kind: "all", steps } });
  };
  const stopPreview = useStableCallback(() => setPreview(null));
  const play = slidePlayOf(body);
  const applyPlay = (edit: SlidePlayEdit) => {
    if (!edit.ok) {
      notify(edit.reason === "too-long" ? SLIDE_FULL : "That element is gone from the slide.");
      return;
    }
    applyPage(edit.body);
  };
  const playTrigger = (index: SlideChildIndex) => {
    const element = slidePlayOf(bodyNow()).find((one) => one.index === index);
    if (element?.id == null || element.groups.length === 0) return;
    setPreview({
      id: Date.now(),
      body: bodyNow(),
      plan: { kind: "actions", id: element.id, ms: element.groups.length * 700 },
    });
  };
  const startGhost = (
    index: number,
    from: { x: number; y: number },
    done: (x: number, y: number) => void,
  ) => {
    ghostDone.current = done;
    post({ type: "play-ghost", index, x: from.x, y: from.y });
    focusFrame();
  };
  const addAnimation = () => {
    setTab("animate");
    setPanelOpen(true);
    const index = selection?.indexes.length === 1 ? selection.indexes[0] : undefined;
    if (index === undefined) return;
    const element = motion.elements[index];
    if (element !== undefined && element.build === null) {
      applyMotion(slideElementMotionSet(bodyNow(), index, { build: "fade" }));
    }
  };
  const applyTransitionToAll = () => {
    const transition = motion.transition;
    let changed = 0;
    for (const slide of slides) {
      if (slide.id === slideId) continue;
      const edit = slideTransitionSet(slide.body, transition);
      if (edit.ok && edit.body !== slide.body) {
        write(slide.id, edit.body);
        changed += 1;
      }
    }
    notify(
      changed === 0
        ? "Every slide already arrives this way."
        : `${changed} other ${changed === 1 ? "slide" : "slides"} now arrive this way.`,
    );
  };

  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TYPING) != null) return;
    const mod = event.ctrlKey || event.metaKey;
    if (preview !== null && event.key === "Escape") {
      event.preventDefault();
      setPreview(null);
      return;
    }
    if (
      target?.closest("[data-slide-set]") != null &&
      slideSet.key(event, () => clipboard().pasteKept(false))
    ) {
      return;
    }
    if (mod && event.altKey && (event.code === "KeyC" || event.code === "KeyV")) {
      event.preventDefault();
      clipboard().lookKey(event.code === "KeyC" ? "c" : "v");
      return;
    }
    if (shellKey(event.key, event.shiftKey, mod)) {
      event.preventDefault();
      return;
    }
    const letter = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (mod && (letter === "z" || letter === "y")) {
      event.preventDefault();
      if (letter === "y" || event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && letter === "v") {
      // The paste event that follows may hold an image file; this answers for a browser that
      // sends none.
      window.clearTimeout(pasteTimerRef.current);
      const plain = event.shiftKey;
      pastePlainRef.current = plain;
      pasteTimerRef.current = window.setTimeout(() => clipboard().pasteKept(plain), 0);
      return;
    }
    const always = mod
      ? ["d", "c", "x", "a", "g", "[", "]", "{", "}"].includes(letter) ||
        (event.shiftKey && (letter === "l" || letter === "h"))
      : ["Escape", "Delete", "Backspace"].includes(event.key);
    const free = !mod && (event.key.startsWith("Arrow") || event.key === "Enter");
    if (always || (free && target?.closest(CONTROL) == null)) {
      // Copy and cut go on to the clipboard event, which writes what is selected.
      if (!(mod && (letter === "c" || letter === "x"))) event.preventDefault();
      post({ type: "key", key: event.key, shift: event.shiftKey, mod, alt: event.altKey });
    }
  };
  const kept = history.get(slideId) ?? NO_HISTORY;
  const canUndo =
    deckStepsNow.undo.length > 0 ||
    (themeStep !== null && !themeStep.undone) ||
    kept.past.length > 0;
  const canRedo =
    deckStepsNow.redo.length > 0 || themeStep?.undone === true || kept.future.length > 0;
  const menuAnchor = {
    getBoundingClientRect: () =>
      DOMRect.fromRect({ x: menu?.x ?? 0, y: menu?.y ?? 0, width: 0, height: 0 }),
  };
  const askPlace = {
    slideId,
    picked: slideSet.picked,
    deck: slides.map((slide) => slide.id),
    sectionId: ask?.sectionId,
    parts: selection === null || selection.inGroup ? [] : slideAskParts(layers, selection.indexes),
  };
  const togglePanel = () => {
    if (narrow) {
      setPanelOver(!panelOver);
      return;
    }
    const next = !panelOpen;
    setPanelOpen(next);
    try {
      window.sessionStorage.setItem(PANEL_KEY, next ? "1" : "0");
      window.localStorage.setItem(PANEL_KEY, next ? "1" : "0");
    } catch {
      // Remembering is a convenience.
    }
  };
  return (
    <DialogPrimitive.Root open onOpenChange={() => {}}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          className="fixed inset-0 z-[45] flex flex-col bg-background text-foreground outline-none"
          initialFocus={frameRef}
          onKeyDown={keyDown}
          onFocus={(event) => {
            if (event.target !== frameRef.current && !textControlFocus.has(event.nativeEvent)) {
              endTyping();
            }
          }}
          onPaste={pasted}
          onCopy={(event) => copied(event, false)}
          onCut={(event) => copied(event, true)}
          onDragOver={draggedOver}
          onDrop={dropped}
          data-slide-editor
        >
          {/* On a phone the bar is two rows: where you are and the way out, then the controls. */}
          <header className="flex min-h-11 shrink-0 items-center gap-2 border-b border-border bg-background ps-2 pe-2.5 max-md:flex-wrap max-md:gap-x-1 max-md:gap-y-0 max-md:px-1.5 max-md:py-1">
            <div className="flex min-w-0 flex-1 items-center gap-2 max-md:contents">
              <Tip label="Back to board">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Back to board"
                  onClick={() => {
                    flush();
                    onClose();
                  }}
                >
                  <ArrowLeftIcon />
                </Button>
              </Tip>
              <span className="max-w-48 shrink truncate text-ui-sm text-muted-foreground max-lg:hidden">
                {boardName?.trim() || "Board"}
              </span>
              <span aria-hidden className="text-ui-sm text-faint max-lg:hidden">
                /
              </span>
              <Tip label={title.trim() || "Slides"}>
                <DialogPrimitive.Title
                  className="w-30 max-w-fit grow truncate text-ui-sm font-medium max-md:order-1 max-md:max-w-none max-md:flex-1"
                  data-slide-title
                >
                  {title.trim() || "Slides"}
                </DialogPrimitive.Title>
              </Tip>
              <span
                className="ms-1 shrink-0 font-mono text-2xs text-faint max-md:hidden"
                data-slide-count
              >
                Slide {Math.max(1, slides.findIndex((slide) => slide.id === slideId) + 1)} of{" "}
                {slides.length}
              </span>
              <span className="ms-2 flex shrink-0 items-center gap-0.5 max-md:order-3 max-md:ms-0">
                <Tip label="Undo  Ctrl+Z">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Undo"
                    disabled={!canUndo}
                    onClick={undo}
                  >
                    <Undo2Icon />
                  </Button>
                </Tip>
                <Tip label="Redo  Ctrl+Shift+Z">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Redo"
                    disabled={!canRedo}
                    onClick={redo}
                  >
                    <Redo2Icon />
                  </Button>
                </Tip>
                {deckHistory === undefined ? null : (
                  <SlideHistoryButton
                    history={deckHistory}
                    slides={slides}
                    onBefore={flushed}
                    onRestored={restored}
                    notify={notify}
                  />
                )}
              </span>
            </div>
            <div className="flex shrink-0 items-center justify-end gap-1.5 max-md:contents">
              <div className="flex shrink-0 items-center justify-end gap-1.5 max-md:order-4 max-md:ms-auto max-md:gap-1">
                <span
                  role="status"
                  className="me-1 flex shrink-0 font-mono text-2xs text-faint max-md:me-0"
                  data-slide-saved
                >
                  {saveBusy ? (
                    <CloudUploadIcon aria-hidden className="size-4 xl:hidden" />
                  ) : notSaved ? (
                    <CloudAlertIcon aria-hidden className="size-4 text-destructive xl:hidden" />
                  ) : (
                    <CloudCheckIcon aria-hidden className="size-4 xl:hidden" />
                  )}
                  <span className="max-xl:sr-only">
                    {saveBusy ? "Saving…" : notSaved ? "Not saved" : "Saved"}
                  </span>
                </span>
                {notSaved ? (
                  <Button size="xs" variant="outline" className="shrink-0" onClick={retry}>
                    Retry
                  </Button>
                ) : null}
                {ask === undefined ? null : <SlideAskButton onOpen={() => openAgent()} />}
                <EditorAgents agents={agents} slides={slides} onOpen={open} />
                <EditorPeople live={live} slides={slides} onOpen={open} />
                <SlideThemeMenu
                  themeId={deckTheme}
                  bodies={deckBodies}
                  onChoose={chooseTheme}
                  onCustomise={(themeId, session) => changeLook({ theme: themeId }, session)}
                />
                {narrow ? (
                  <Menu>
                    <MenuTrigger
                      render={<Button size="icon-sm" variant="ghost" aria-label="More" />}
                    >
                      <EllipsisIcon />
                    </MenuTrigger>
                    <MenuPopup align="end">
                      <MenuItem onClick={() => setShortcutsOpen(true)}>
                        <KeyboardIcon />
                        Keyboard shortcuts
                      </MenuItem>
                      {onExport === undefined ? null : (
                        <>
                          <MenuSeparator />
                          {SLIDE_EXPORT_CHOICES.map((choice) => (
                            <MenuItem
                              key={choice.kind}
                              onClick={() => {
                                flush();
                                onExport(choice.kind);
                              }}
                            >
                              Download as {choice.label}
                            </MenuItem>
                          ))}
                        </>
                      )}
                    </MenuPopup>
                  </Menu>
                ) : (
                  <Tip label="Keyboard shortcuts  ?">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Keyboard shortcuts"
                      onClick={() => setShortcutsOpen(true)}
                    >
                      <KeyboardIcon />
                    </Button>
                  </Tip>
                )}
                <Tip label={panelShown ? "Hide the side panel" : "Show the side panel"}>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Side panel"
                    aria-pressed={panelShown}
                    onClick={togglePanel}
                  >
                    <PanelRightIcon />
                  </Button>
                </Tip>
                {onExport === undefined || narrow ? null : (
                  <SlideExportMenu
                    onExport={(kind) => {
                      flush();
                      onExport(kind);
                    }}
                  />
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 max-md:order-2 max-md:basis-auto">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    flush();
                    onClose();
                  }}
                >
                  Done
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    flush();
                    onPresent(slideId);
                  }}
                >
                  <PlayIcon className="md:hidden" />
                  <span className="max-md:sr-only">Present</span>
                </Button>
              </div>
              <span aria-hidden className="hidden basis-full max-md:order-2 max-md:block" />
            </div>
          </header>
          <div className="relative flex min-h-0 flex-1 max-md:flex-col">
            {picking ? (
              <>
                <div
                  aria-hidden
                  className="absolute inset-0 z-30"
                  onPointerDown={() => setPicking(false)}
                />
                <div className="absolute inset-y-3 left-43 z-30 flex max-w-[calc(100%-11.5rem)] max-md:inset-x-3 max-md:max-w-none">
                  <SlideLayoutPicker
                    themeId={deckTheme}
                    onPick={(page) => {
                      setPicking(false);
                      add(slideId, furnished(page));
                    }}
                    onClose={() => {
                      setPicking(false);
                      focusFrame();
                    }}
                  />
                </div>
              </>
            ) : null}
            {relayout ? (
              <>
                <div
                  aria-hidden
                  className="absolute inset-0 z-30"
                  onPointerDown={() => setRelayout(false)}
                />
                <div className="absolute inset-y-3 right-92 z-30 flex max-w-[calc(100%-24rem)]">
                  <SlideLayoutPicker
                    title="Layout"
                    themes={false}
                    themeId={deckTheme}
                    onPick={(page) => {
                      setRelayout(false);
                      applyPage(slideWithLayout(bodyNow(), page));
                      focusFrame();
                    }}
                    onClose={() => {
                      setRelayout(false);
                      focusFrame();
                    }}
                  />
                </div>
              </>
            ) : null}
            <SlideRail
              slides={slideDeckNumbered(
                slides.map((slide) => (slide.id === slideId ? { ...slide, body } : slide)),
              )}
              openId={slideId}
              onOpen={open}
              onDuplicate={slideSet.duplicate}
              onRemove={slideSet.remove}
              onMove={moveSlide}
              onAdd={() => add(slideId, furnished(slideDefaultPage(slides.length, deckTheme)))}
              onPickLayout={() => setPicking((was) => !was)}
              picking={picking}
              live={live}
              agents={agents}
              commentCounts={commentCounts}
              set={railSet}
            />
            {slideSet.sorting ? (
              <SlideSorter
                slides={slideDeckNumbered(
                  slides.map((slide) => (slide.id === slideId ? { ...slide, body } : slide)),
                )}
                openId={slideId}
                set={railSet}
                onOpen={(id) => {
                  open(id);
                  slideSet.setSorting(false);
                }}
                onMove={moveSlide}
                onDuplicate={slideSet.duplicate}
                onRemove={slideSet.remove}
                live={live}
                commentCounts={commentCounts}
                onClose={() => {
                  slideSet.setSorting(false);
                  focusFrame();
                }}
              />
            ) : null}
            <div className="@container relative flex min-w-0 flex-1 flex-col bg-board-canvas">
              <div
                ref={measureCanvas}
                className="relative min-h-0 shrink grow-1000 basis-0 overflow-hidden"
                // Fitted, the canvas is no taller than the slide needs, so the notes sit under it.
                style={
                  zoom === null
                    ? {
                        maxHeight: `calc((100cqw - ${CANVAS_MARGIN * 2}px) * ${SLIDE_HEIGHT / SLIDE_WIDTH} + ${CANVAS_MARGIN_Y * 2}px)`,
                      }
                    : undefined
                }
                onPointerDown={(event) => {
                  if (event.target === event.currentTarget) selectOnly([]);
                }}
                data-slide-canvas
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute rounded-md bg-white shadow-board ring-1 ring-board-ring-strong"
                  style={{
                    left: slideLeft,
                    top: slideTop,
                    width: SLIDE_WIDTH * scale,
                    height: SLIDE_HEIGHT * scale,
                  }}
                />
                <div
                  className="absolute"
                  style={{
                    left: frameLeft,
                    top: frameTop,
                    width: (SLIDE_WIDTH + SLIDE_EDIT_MARGIN * 2) * scale,
                    height: (SLIDE_HEIGHT + SLIDE_EDIT_MARGIN * 2) * scale,
                  }}
                >
                  <SlideFrame
                    key={stage.id}
                    body={slideWithNumber(stage.body, openNumber)}
                    scale={scale}
                    frameRef={frameRef}
                  />
                </div>
                <SlidePresenceLayer
                  live={live}
                  slideId={slideId}
                  left={slideLeft}
                  top={slideTop}
                  scale={scale}
                />
                <SlideAgentLayer
                  agents={agents}
                  slideId={slideId}
                  left={slideLeft}
                  top={slideTop}
                  scale={scale}
                />
                <SlideCommentLayer
                  commenting={commenting}
                  slideId={slideId}
                  stored={stored ?? body}
                  body={body}
                  left={slideLeft}
                  top={slideTop}
                  scale={scale}
                  ask={(x, y) => post({ type: "hit", x, y })}
                  onDone={focusFrame}
                />
                {preview === null ? null : (
                  <div
                    className="absolute overflow-hidden rounded-md"
                    style={{
                      left: slideLeft,
                      top: slideTop,
                      width: SLIDE_WIDTH * scale,
                      height: SLIDE_HEIGHT * scale,
                    }}
                  >
                    <SlideMotionPreview
                      key={preview.id}
                      body={preview.body}
                      scale={scale}
                      plan={preview.plan}
                      onDone={stopPreview}
                    />
                  </div>
                )}
                {notice !== null || draftOffer?.slideId !== stage.slideId ? null : (
                  <div
                    role="status"
                    className={cn(
                      "absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg py-1.5 ps-3 pe-1.5 text-ui-sm",
                      SLIDE_FLOAT,
                    )}
                    data-slide-draft
                  >
                    <CircleAlertIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span>{DRAFT_OFFER}</span>
                    <Button
                      size="compact"
                      variant="outline"
                      onClick={() => {
                        setDraftOffer(null);
                        applyPage(draftOffer.body);
                      }}
                    >
                      Restore
                    </Button>
                    <Button
                      size="compact"
                      variant="ghost"
                      onClick={() => {
                        setDraftOffer(null);
                        const key = draftKeyOf(draftOffer.slideId);
                        if (key !== undefined) clearSlideDraft(key, draftOffer.body);
                      }}
                    >
                      Discard
                    </Button>
                  </div>
                )}
                <SlideAgentStrip
                  writing={ask?.writing(slideId) ?? null}
                  setAside={stripHidden === stripKey ? undefined : openSlide?.setAside}
                  changed={
                    openSlide?.agent === undefined ||
                    stripHidden === stripKey ||
                    stored === undefined
                      ? undefined
                      : { ...openSlide.agent, after: stored }
                  }
                  onDismiss={() => setStripHidden(stripKey)}
                />
                {notice === null ? null : (
                  <div
                    role="alert"
                    className={cn(
                      "absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg py-1.5 ps-3 pe-1.5 text-ui-sm",
                      SLIDE_FLOAT,
                    )}
                    data-slide-notice
                  >
                    <CircleAlertIcon className="size-4 shrink-0 text-muted-foreground" />
                    {notice}
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Dismiss"
                      onClick={() => setNotice(null)}
                    >
                      <XIcon />
                    </Button>
                  </div>
                )}
                {view.rulers ? (
                  <SlideRulers
                    left={slideLeft}
                    top={slideTop}
                    scale={scale}
                    width={area.width}
                    height={area.height}
                    onAdd={(axis, at) =>
                      changeGuides(
                        axis === "x"
                          ? { ...deckGuides, xs: [...deckGuides.xs, at] }
                          : { ...deckGuides, ys: [...deckGuides.ys, at] },
                      )
                    }
                  />
                ) : null}
              </div>
              <SlideNotes
                key={slideId}
                notes={motion.notes}
                width={area.width === 0 ? undefined : SLIDE_WIDTH * scale}
                onCommit={(notes) => applyMotion(slideNotesSet(bodyNow(), notes), "notes")}
              />
              <div aria-hidden className="min-h-17 flex-1 max-md:min-h-13" />
              <div
                className={cn(
                  "pointer-events-none absolute inset-x-4 bottom-4.5 z-20 flex items-end gap-3 max-md:inset-x-2 max-md:bottom-2 max-md:gap-2",
                  // All slides covers the stage: its bars stay mounted, out of sight.
                  slideSet.sorting && "invisible",
                )}
              >
                <div
                  className={cn(
                    "pointer-events-auto flex h-8 shrink-0 items-center rounded-lg px-1",
                    SLIDE_FLOAT,
                  )}
                  data-slide-zoom-bar
                >
                  <span className="flex max-md:hidden">
                    <SlideViewMenu view={view} onChange={changeView} />
                  </span>
                  <Tip label="Zoom out  Ctrl+-" side="top">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Zoom out"
                      onClick={() => zoomTo(scale / 1.25)}
                    >
                      <MinusIcon />
                    </Button>
                  </Tip>
                  <span
                    className="w-10 text-center font-mono text-2xs font-medium text-foreground tabular-nums"
                    data-slide-zoom
                  >
                    <span className="sr-only">Zoom </span>
                    {Math.round(scale * 100)}%
                  </span>
                  <Tip label="Zoom in  Ctrl+=" side="top">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Zoom in"
                      onClick={() => zoomTo(scale * 1.25)}
                    >
                      <PlusIcon />
                    </Button>
                  </Tip>
                  <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-board-ring-strong" />
                  <Tip label="Zoom to fit  Shift+1" side="top">
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label="Zoom to fit"
                      aria-keyshortcuts="Shift+1"
                      onClick={() => zoomTo(null)}
                    >
                      Fit
                      <kbd
                        aria-hidden
                        className="font-mono text-2xs font-normal text-muted-foreground pointer-coarse:hidden"
                      >
                        {boardKeyLabel(
                          { key: "1", shift: true },
                          isMacPlatform(navigator.platform),
                        )}
                      </kbd>
                    </Button>
                  </Tip>
                </div>
                {/* As wide as its tools, and wider where there is room: the spacer after it gives way first. */}
                <div className="flex min-w-0 flex-auto justify-center">
                  <SlideToolStrip
                    tools={[
                      ...SLIDE_SHAPE_TOOLS.flatMap((tool) => [
                        {
                          key: tool.kind,
                          render: (done: () => void) => (
                            <Tip label={tool.label} side="top">
                              <SlideToolButton
                                aria-label={tool.label}
                                onClick={() => {
                                  insert(tool.kind);
                                  done();
                                }}
                                data-slide-insert={tool.kind}
                              >
                                <tool.Icon />
                              </SlideToolButton>
                            </Tip>
                          ),
                        },
                        ...(tool.kind === "note"
                          ? [
                              {
                                key: "shapes",
                                render: (done: () => void) => (
                                  <SlideShapeTool
                                    onPick={(kind) => {
                                      insertShape(kind);
                                      done();
                                    }}
                                  />
                                ),
                              },
                            ]
                          : []),
                      ]),
                      {
                        key: "image",
                        render: (done: () => void) => (
                          <SlideImageTool
                            onInsert={(html) => {
                              insertImage(html);
                              done();
                            }}
                            onUpload={
                              uploadPicture === undefined
                                ? undefined
                                : (file) => {
                                    void addPicture(file);
                                    done();
                                  }
                            }
                          />
                        ),
                      },
                      {
                        key: "table",
                        render: (done: () => void) => (
                          <SlideTableTool
                            onInsert={(html) => {
                              insertImage(html);
                              done();
                            }}
                          />
                        ),
                      },
                      {
                        key: "chart",
                        render: (done: () => void) => (
                          <SlideChartTool
                            onInsert={(html) => {
                              insertImage(html);
                              done();
                            }}
                          />
                        ),
                      },
                      ...(polls
                        ? [
                            {
                              key: "poll",
                              render: (done: () => void) => (
                                <SlidePollTool
                                  onInsert={(html) => {
                                    insertImage(html);
                                    done();
                                  }}
                                />
                              ),
                            },
                          ]
                        : []),
                      {
                        key: "interactive",
                        render: (done: () => void) => (
                          <SlidePlayGallery
                            onInsert={(html, together) => {
                              post({ type: "insert", html, place: together ? "group" : "centre" });
                              focusFrame();
                              done();
                            }}
                          />
                        ),
                      },
                      {
                        key: "icon",
                        render: (done: () => void) => (
                          <SlideIconTool
                            onInsert={(html) => {
                              insertImage(html);
                              done();
                            }}
                          />
                        ),
                      },
                      {
                        key: "video",
                        render: (done: () => void) => (
                          <SlideVideoTool
                            onInsert={(html) => {
                              insertImage(html);
                              done();
                            }}
                            keepStill={keepVideoStill}
                          />
                        ),
                      },
                      ...(commenting.link === undefined
                        ? []
                        : [
                            {
                              key: "comment",
                              render: () => <SlideCommentTool commenting={commenting} />,
                            },
                          ]),
                    ]}
                  />
                </div>
                <div aria-hidden className="w-44 shrink-1000 max-md:hidden" />
              </div>
            </div>
            {panelShown ? (
              <SlideThemeColors value={themeColors}>
                <SlidePanel
                  tab={tab}
                  onTab={setTab}
                  selection={selection}
                  themeFonts={slideThemeFonts(openTheme)}
                  linkAsked={linkAsked}
                  slide={{
                    name: slideNameOf(body),
                    heading: boardSlideTitle(body),
                    skipped: slideSkipped(body),
                    at: `${Math.max(1, slides.findIndex((slide) => slide.id === slideId) + 1)} of ${slides.length}`,
                  }}
                  onAskAgent={ask === undefined ? undefined : () => openAgent()}
                  motion={motion}
                  layers={layers}
                  onStyle={style}
                  onArrange={arrange}
                  onOrder={(to) => post({ type: "order", to })}
                  onDuplicate={() => key("d", true)}
                  onDelete={() => key("Delete", false)}
                  onFlag={(flag) => post({ type: "flag", flag })}
                  onName={(name) => applyPage(slideNameSet(bodyNow(), name))}
                  onSkip={(skip) => applyPage(slideSkipSet(bodyNow(), skip))}
                  slideExtras={
                    <>
                      <SlideLayoutChange body={body} onPick={() => setRelayout(true)} />
                      <SlideDeckFurniture
                        body={body}
                        furniture={deckFurniture}
                        onFurniture={(furniture) => changeLook({ furniture })}
                        onHidden={(hidden) => applyPage(slideFurnitureHiddenSet(bodyNow(), hidden))}
                        uploadPicture={uploadPicture}
                      />
                    </>
                  }
                  onReplacePicture={
                    uploadPicture === undefined ? undefined : (file) => void addPicture(file, true)
                  }
                  onBackgroundPicture={
                    uploadPicture === undefined
                      ? undefined
                      : (file) => void addPicture(file, false, true)
                  }
                  onBackgroundToAll={slides.length > 1 ? backgroundToAll : undefined}
                  onTable={(change) => post({ type: "block", table: change })}
                  onChart={(chart) => post({ type: "block", chart })}
                  onPoll={(poll) => post({ type: "block", poll: slidePollChange(poll) })}
                  onPlayPiece={(settings) => post({ type: "play", ...slidePlayChange(settings) })}
                  onPlayPicture={
                    uploadPicture === undefined
                      ? undefined
                      : async (file) => {
                          const ready = await prepareSlidePicture(file);
                          return "problem" in ready ? ready : uploadPicture(ready.image);
                        }
                  }
                  play={play}
                  ids={slideIdsOf(body)}
                  onTrigger={(index, patch) => applyPlay(slideTriggerSet(bodyNow(), index, patch))}
                  onPlayTrigger={playTrigger}
                  onGhost={startGhost}
                  onElement={(index, patch, tag) =>
                    applyMotion(slideElementMotionSet(bodyNow(), index, patch), tag ?? null)
                  }
                  onWhen={(index, kind, when) =>
                    applyMotion(slideCueWhenSet(bodyNow(), index, kind, when))
                  }
                  onCueMoved={(index, kind, step) =>
                    applyMotion(slideCueMoved(bodyNow(), index, kind, step))
                  }
                  onStepReordered={(from, to) =>
                    applyMotion(slideStepReordered(bodyNow(), from, to))
                  }
                  onTransition={(transition, tag) =>
                    applyMotion(slideTransitionSet(bodyNow(), transition), tag ?? null)
                  }
                  onApplyToAll={applyTransitionToAll}
                  onAdvance={(ms, tag) => applyMotion(slideAdvanceSet(bodyNow(), ms), tag ?? null)}
                  onPlay={playOne}
                  onPlayAll={playAll}
                  onSelect={(index) => selectOnly([index])}
                  onLayerSelect={(index, more) => {
                    const now = selection?.inGroup === true ? [] : (selection?.indexes ?? []);
                    selectOnly(
                      !more
                        ? [index]
                        : now.includes(index)
                          ? now.filter((other) => other !== index)
                          : [...now, index],
                    );
                  }}
                  onRename={(index, name) => post({ type: "name", index, name })}
                  onRestack={(from, to) => post({ type: "restack", from, to })}
                  onLayerFlag={(flag, index, on) =>
                    post({ type: "flag", flag, indexes: [index], on })
                  }
                  agent={
                    ask === undefined
                      ? undefined
                      : {
                          mark: <SlideAgentWaitingMark boxIds={ask.targets.map((one) => one.id)} />,
                          content: (
                            <SlideAgentTab
                              link={ask}
                              place={askPlace}
                              asking={asking}
                              onAsking={setAsking}
                              onBefore={flushed}
                              fieldRef={askFieldRef}
                              onSent={(target) => {
                                setStripHidden(null);
                                if (carriedRef.current && target === agentStart?.boxId) {
                                  carriedRef.current = false;
                                  agentStart.clearDraft();
                                }
                              }}
                              onOpenConversation={
                                ask.openConversation === undefined
                                  ? undefined
                                  : (boxId) => {
                                      flush();
                                      onClose();
                                      ask.openConversation?.(boxId);
                                    }
                              }
                            />
                          ),
                        }
                  }
                  comments={
                    comments === undefined
                      ? undefined
                      : {
                          open: [...(commentCounts?.values() ?? [])].reduce((a, b) => a + b, 0),
                          content: (
                            <SlideCommentsTab
                              commenting={commenting}
                              slides={slides}
                              slideId={slideId}
                              onOpenSlide={open}
                              onPicked={() => setPanelOver(false)}
                            />
                          ),
                        }
                  }
                />
              </SlideThemeColors>
            ) : null}
          </div>
          {exportPanel}
          <AgentWaitingBar />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
      <Menu
        open={menu !== null}
        onOpenChange={(next) => {
          if (!next) setMenu(null);
        }}
      >
        <MenuPopup anchor={menuAnchor} align="start" side="bottom" sideOffset={2}>
          {menu?.on === true ? (
            <>
              <EditorMenuItem
                label="Copy"
                shortcut="Ctrl+C"
                onPick={() => {
                  clipboard().copyFromMenu();
                  key("c", true);
                }}
                after={focusFrame}
              />
              <EditorMenuItem label="Paste" shortcut="Ctrl+V" onPick={paste} after={focusFrame} />
              <EditorMenuItem
                label="Copy style"
                shortcut="Ctrl+Alt+C"
                onPick={() => clipboard().lookKey("c")}
                after={focusFrame}
              />
              {slideLookKept() ? (
                <EditorMenuItem
                  label="Paste style"
                  shortcut="Ctrl+Alt+V"
                  onPick={() => clipboard().lookKey("v")}
                  after={focusFrame}
                />
              ) : null}
              <EditorMenuItem
                label="Duplicate"
                shortcut="Ctrl+D"
                onPick={() => key("d", true)}
                after={focusFrame}
              />
              <EditorMenuItem
                label="Delete"
                shortcut="Del"
                onPick={() => key("Delete", false)}
                after={focusFrame}
              />
              <MenuSeparator />
              <EditorMenuItem
                label="Bring to front"
                shortcut="Ctrl+Shift+]"
                onPick={() => post({ type: "order", to: "front" })}
                after={focusFrame}
              />
              <EditorMenuItem
                label="Send to back"
                shortcut="Ctrl+Shift+["
                onPick={() => post({ type: "order", to: "back" })}
                after={focusFrame}
              />
              {selection?.kind === "group" ? (
                <EditorMenuItem
                  label="Ungroup"
                  shortcut="Ctrl+Shift+G"
                  onPick={() => arrange("ungroup", "selection")}
                  after={focusFrame}
                />
              ) : (selection?.count ?? 0) > 1 ? (
                <EditorMenuItem
                  label="Group"
                  shortcut="Ctrl+G"
                  onPick={() => arrange("group", "selection")}
                  after={focusFrame}
                />
              ) : null}
              <EditorMenuItem
                label={selection?.locked === true ? "Unlock" : "Lock"}
                shortcut="Ctrl+Shift+L"
                onPick={() => post({ type: "flag", flag: "lock" })}
                after={focusFrame}
              />
              {selection?.table?.cell != null ? (
                <>
                  <MenuSeparator />
                  {TABLE_MENU.map((item) => (
                    <EditorMenuItem
                      key={item.op}
                      label={item.label}
                      onPick={() => post({ type: "block", table: { op: item.op } })}
                      after={focusFrame}
                    />
                  ))}
                </>
              ) : null}
              <MenuSeparator />
              <EditorMenuItem label="Add animation" onPick={addAnimation} after={focusFrame} />
            </>
          ) : (
            <>
              <EditorMenuItem label="Paste" shortcut="Ctrl+V" onPick={paste} after={focusFrame} />
              <EditorMenuItem
                label="Select all"
                shortcut="Ctrl+A"
                onPick={() => key("a", true)}
                after={focusFrame}
              />
              <EditorMenuItem
                label="Slide background"
                onPick={() => {
                  setTab("design");
                  setPanelOpen(true);
                }}
                after={focusFrame}
              />
            </>
          )}
        </MenuPopup>
      </Menu>
      <SlideShortcuts open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.length ?? 0} slides?</AlertDialogTitle>
            <AlertDialogDescription>
              They go for everyone on the board. Undo brings them back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (deleting !== null) removeSlides(deleting, false);
              }}
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </DialogPrimitive.Root>
  );
}

function EditorMenuItem({
  label,
  shortcut,
  onPick,
  after,
}: {
  readonly label: string;
  readonly shortcut?: string;
  readonly onPick: () => void;
  readonly after: () => void;
}) {
  return (
    <MenuItem
      onClick={() => {
        onPick();
        after();
      }}
    >
      {label}
      {shortcut === undefined ? null : <MenuShortcut>{shortcut}</MenuShortcut>}
    </MenuItem>
  );
}

/** The open slide's editing frame, loaded once with the page it was given, with room around it. */
function SlideFrame({
  body,
  scale,
  frameRef,
}: {
  readonly body: string;
  readonly scale: number;
  readonly frameRef: RefObject<HTMLIFrameElement | null>;
}) {
  const [page] = useState(() => slideEditDocument(body, newNonce()));
  return (
    <iframe
      ref={frameRef}
      title="Slide"
      sandbox="allow-scripts"
      srcDoc={page}
      className="absolute top-0 left-0 origin-top-left border-0 bg-transparent [color-scheme:light]"
      style={{
        width: SLIDE_WIDTH + SLIDE_EDIT_MARGIN * 2,
        height: SLIDE_HEIGHT + SLIDE_EDIT_MARGIN * 2,
        transform: `scale(${scale})`,
      }}
      data-slide-frame
    />
  );
}

const SHAPES = slideShapeKit();

/** The tool bar's insert tools before Image, in order, Shapes after Note. */
const SLIDE_SHAPE_TOOLS: ReadonlyArray<{
  readonly kind: SlideInsertKind;
  readonly label: string;
  readonly Icon: typeof TypeIcon;
}> = [
  { kind: "text", label: "Text", Icon: TypeIcon },
  { kind: "note", label: "Note", Icon: StickyNoteIcon },
  { kind: "line", label: "Line", Icon: SlashIcon },
  { kind: "arrow", label: "Arrow", Icon: ArrowUpRightIcon },
];

/**
 * Image: a file from this computer, where the board keeps files, or an `https://` address, which
 * it loads to learn its shape before adding it.
 */
function SlideImageTool({
  onInsert,
  onUpload,
}: {
  readonly onInsert: (html: string) => void;
  readonly onUpload: ((file: File) => void) | undefined;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const add = () => {
    const url = slideImageAddress(address);
    if (url === null) {
      setProblem("Use an image address that starts with https://");
      return;
    }
    setLoading(true);
    setProblem(null);
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.addEventListener("load", () => {
      setLoading(false);
      const html = slideImageHtml(url, { width: image.naturalWidth, height: image.naturalHeight });
      if (html === null) return;
      setOpen(false);
      setAddress("");
      onInsert(html);
    });
    image.addEventListener("error", () => {
      setLoading(false);
      setProblem("Could not load that image. Check the address.");
    });
    image.src = url;
  };
  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setProblem(null);
        }}
      >
        <Tip label="Image" side="top">
          <PopoverTrigger render={<SlideToolButton aria-label="Image" data-slide-insert="image" />}>
            <ImageIcon />
          </PopoverTrigger>
        </Tip>
        <PopoverPopup padding="compact" width="md">
          {onUpload === undefined ? null : (
            <div className="mb-3 flex flex-col gap-1.5">
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  setOpen(false);
                  fileRef.current?.click();
                }}
              >
                Choose an image file
              </Button>
              <p className="text-xs text-muted-foreground">
                Or drop an image on the slide, or paste one.
              </p>
            </div>
          )}
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <label className="text-xs font-medium" htmlFor="slide-image-address">
              Image address
            </label>
            <div className="flex gap-1.5">
              <Input
                nativeInput
                size="compact"
                id="slide-image-address"
                placeholder="https://"
                value={address}
                aria-invalid={problem !== null}
                onChange={(event) => setAddress(event.target.value)}
              />
              <Button size="compact" type="submit" disabled={loading || address.trim() === ""}>
                {loading ? "Adding…" : "Add"}
              </Button>
            </div>
            {problem === null ? null : (
              <p className="text-xs text-destructive-foreground">{problem}</p>
            )}
          </form>
        </PopoverPopup>
      </Popover>
      {onUpload === undefined ? null : (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="Image file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file !== undefined) onUpload(file);
          }}
        />
      )}
    </>
  );
}
