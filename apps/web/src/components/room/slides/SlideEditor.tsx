import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  CircleAlertIcon,
  CircleIcon,
  ImageIcon,
  PlayIcon,
  Redo2Icon,
  SquareIcon,
  StickyNoteIcon,
  TypeIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";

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
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import {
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
  slidePageWithSection,
} from "./slideEdit.logic";
import { newBoardSlide } from "../boardSlide.logic";
import { SlideRail } from "./SlideRail";
import { SlideProperties, type SlideStyleChange } from "./SlideToolbar";

export interface SlideEditorSlide {
  readonly id: string;
  /** The slide's stored page, in the slide format. Live: it changes when anyone saves the slide. */
  readonly body: string;
  /** Whether this person may delete it: whoever added it, or the board's owner. */
  readonly removable: boolean;
}

export interface SlideEditorProps {
  /** The deck's slides in order, live from the board. */
  readonly slides: ReadonlyArray<SlideEditorSlide>;
  /** The slide that is open. */
  readonly slideId: string;
  /** The deck's name (its section's title), shown in the top bar. */
  readonly title: string;
  readonly onOpen: (slideId: string) => void;
  /** Saves a slide's page to the board. */
  readonly onWrite: (slideId: string, body: string) => void;
  /** Adds a new slide with this page after `afterSlideId`; the board answers by adding it to `slides`. */
  readonly onAdd: (afterSlideId: string, body: string) => void;
  readonly onRemove: (slideId: string) => void;
  /** Moves a slide to this index in the deck. */
  readonly onMove: (slideId: string, toIndex: number) => void;
  readonly onPresent: (slideId: string) => void;
  readonly onClose: () => void;
}

const SAVE_DELAY = 1_200;
const NOTICE_MS = 5_000;
const HISTORY_MAX = 200;
/** Room around the slide on the canvas, in screen pixels. */
const CANVAS_MARGIN = 48;

interface History {
  readonly past: ReadonlyArray<string>;
  readonly future: ReadonlyArray<string>;
}
const NO_HISTORY: History = { past: [], future: [] };

interface Owed {
  readonly slideId: string;
  readonly body: string;
}

/** Measures the canvas the slide is fitted to, for as long as it is drawn. */
const canvasMeasurer =
  (onSize: (size: { width: number; height: number }) => void) =>
  (canvas: HTMLDivElement | null) => {
    if (canvas === null) return;
    return observeResize(canvas, (entries) => {
      const rect = entries[0]?.contentRect;
      if (rect !== undefined) onSize({ width: rect.width, height: rect.height });
    });
  };

const newNonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

const say = (frame: HTMLIFrameElement | null, message: Record<string, unknown>) =>
  // The frame's origin is opaque, so none can be named; nothing said here is private.
  frame?.contentWindow?.postMessage({ source: SLIDE_EDIT_SOURCE, ...message }, "*");

const TYPING = "input, textarea, select, [contenteditable='true'], [contenteditable='']";
const CONTROL = "button, a, [role='button'], [role='radio'], [role='menuitem'], [role='option']";

/**
 * The slide editor: the deck's slides down the side, the open slide on a canvas, and the tools
 * to change it. The slide is edited inside its own sandboxed frame (`slideEditFrame.ts`); this
 * shell keeps the truth, rebuilds the stored page from what the frame sends, keeps undo per
 * slide, and saves to the board a moment after the last change.
 */
export function SlideEditor({
  slides,
  slideId,
  title,
  onOpen,
  onWrite,
  onAdd,
  onRemove,
  onMove,
  onPresent,
  onClose,
}: SlideEditorProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  // Each kept as state for what is drawn and as a ref for handlers, which may run twice before
  // a render.
  const [working, setWorking] = useState<Owed | null>(null);
  const workingRef = useRef<Owed | null>(null);
  const [history, setHistory] = useState<ReadonlyMap<string, History>>(new Map());
  const historyRef = useRef<ReadonlyMap<string, History>>(history);
  const owedRef = useRef<Owed | null>(null);
  const timerRef = useRef(0);
  const clipboardRef = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef(0);
  const [selection, setSelection] = useState<SlideSelection | null>(null);
  // The slides there were when this person asked for a new one, until the board adds it.
  const addingRef = useRef<ReadonlyArray<string> | null>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [measureCanvas] = useState(() => canvasMeasurer(setArea));

  const stored = slides.find((slide) => slide.id === slideId)?.body;
  const body = working?.slideId === slideId ? working.body : (stored ?? "");
  // What the frame was loaded with; a new one loads the frame afresh.
  const [stage, setStage] = useState(() => ({ id: 0, slideId, body }));
  if (stage.slideId !== slideId && stored !== undefined) {
    setStage({ id: stage.id + 1, slideId, body });
    setSelection(null);
  }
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
  const bodyNow = () =>
    workingRef.current?.slideId === stage.slideId
      ? workingRef.current.body
      : (slides.find((slide) => slide.id === stage.slideId)?.body ?? "");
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

  const flush = useStableCallback(() => {
    window.clearTimeout(timerRef.current);
    const owed = owedRef.current;
    if (owed === null) return;
    owedRef.current = null;
    setSaving(false);
    onWrite(owed.slideId, owed.body);
  });
  const change = (next: string, remember: boolean) => {
    const id = stage.slideId;
    if (remember) {
      const kept = historyRef.current.get(id) ?? NO_HISTORY;
      setHistoryOf(id, { past: [...kept.past, bodyNow()].slice(-HISTORY_MAX), future: [] });
    }
    setWorkingBody({ slideId: id, body: next });
    owedRef.current = { slideId: id, body: next };
    setSaving(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, SAVE_DELAY);
  };
  /** Shows another version of the open slide: in place when only its section differs. */
  const show = (next: string) => {
    const current = shown();
    if (slideFrame(next) === slideFrame(current.base)) {
      const html = slideEditSection(next);
      frameStateRef.current = { stageId: current.stageId, base: next, shown: html };
      post({ type: "section", html });
      return;
    }
    setStage({ id: stage.id + 1, slideId: stage.slideId, body: next });
    setSelection(null);
  };
  const refuse = () => {
    post({ type: "section", html: shown().shown });
    window.clearTimeout(noticeTimerRef.current);
    setNotice(SLIDE_FULL);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  };
  const accept = (html: string) => {
    const current = shown();
    if (html === current.shown) return;
    const next = slidePageWithSection(current.base, html);
    if (next === null) {
      post({ type: "section", html: current.shown });
      return;
    }
    if (!slideFits(next)) {
      refuse();
      return;
    }
    frameStateRef.current = { ...current, shown: html };
    change(next, true);
  };
  const undo = () => {
    const id = stage.slideId;
    const kept = historyRef.current.get(id);
    const previous = kept?.past.at(-1);
    if (kept === undefined || previous === undefined) return;
    setHistoryOf(id, { past: kept.past.slice(0, -1), future: [...kept.future, bodyNow()] });
    show(previous);
    change(previous, false);
  };
  const redo = () => {
    const id = stage.slideId;
    const kept = historyRef.current.get(id);
    const next = kept?.future.at(-1);
    if (kept === undefined || next === undefined) return;
    setHistoryOf(id, { past: [...kept.past, bodyNow()], future: kept.future.slice(0, -1) });
    show(next);
    change(next, false);
  };
  const paste = () => {
    if (clipboardRef.current !== null) {
      post({ type: "insert", html: clipboardRef.current, place: "offset" });
    }
  };
  const scale =
    area.width === 0
      ? 0.1
      : Math.max(
          0.05,
          Math.min(
            (area.width - CANVAS_MARGIN * 2) / SLIDE_WIDTH,
            (area.height - CANVAS_MARGIN * 2) / SLIDE_HEIGHT,
          ),
        );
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
  const hear = useStableCallback((message: SlideFrameMessage) => {
    if (message.type === "ready") tellView(scale);
    else if (message.type === "selection") setSelection(message.selection);
    else if (message.type === "section") accept(message.html);
    else if (message.type === "full") refuse();
    else if (message.type === "undo") undo();
    else if (message.type === "redo") redo();
    else if (message.type === "copy") clipboardRef.current = message.html;
    else if (message.type === "paste") paste();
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
  const adopt = useStableCallback((remote: string | undefined) => {
    if (remote === undefined || owedRef.current?.slideId === stage.slideId) return;
    const mine = workingRef.current;
    const known = mine?.slideId === stage.slideId ? mine.body : shown().base;
    if (remote === known) return;
    setWorkingBody(null);
    show(remote);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows in the frame, another document, a version of this slide someone else saved; unsaved edits here win
  useEffect(() => {
    adopt(stored);
  }, [adopt, stored]);
  const open = useStableCallback((id: string) => {
    flush();
    if (id !== slideId) onOpen(id);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the slide the board added for us, once it arrives
  useEffect(() => {
    const known = addingRef.current;
    if (known === null) return;
    const added = slides.find((slide) => !known.includes(slide.id));
    if (added === undefined) return;
    addingRef.current = null;
    open(added.id);
  }, [slides, open]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the open slide was removed from the board: open another, or close
  useEffect(() => {
    if (stored !== undefined) return;
    const first = slides[0];
    if (first === undefined) onClose();
    else onOpen(first.id);
  }, [stored, slides, onOpen, onClose]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves what is owed when the editor goes away
  useEffect(() => () => flush(), [flush]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves what is owed as the page is hidden or closed, and asks the browser to warn while it still is
  useEffect(() => {
    if (!saving) return;
    const hidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const warn = (event: BeforeUnloadEvent) => {
      flush();
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", warn);
    };
  }, [saving, flush]);

  const add = (after: string, page: string) => {
    addingRef.current = slides.map((slide) => slide.id);
    onAdd(after, page);
  };
  const duplicate = (id: string) =>
    add(id, id === slideId ? body : (slides.find((slide) => slide.id === id)?.body ?? ""));
  const [deleting, setDeleting] = useState<string | null>(null);
  const deletingNumber = slides.findIndex((slide) => slide.id === deleting) + 1;
  const remove = (id: string) => {
    setDeleting(null);
    if (slides.length <= 1) return;
    if (id === slideId) {
      const index = slides.findIndex((slide) => slide.id === id);
      const neighbour = slides[index + 1] ?? slides[index - 1];
      if (neighbour !== undefined) open(neighbour.id);
    }
    onRemove(id);
  };
  const insert = (kind: SlideInsertKind) => {
    post({ type: "insert", html: slideInsertHtml(kind), place: "centre" });
    frameRef.current?.focus();
  };
  const insertImage = (html: string) => {
    post({ type: "insert", html, place: "centre" });
    frameRef.current?.focus();
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TYPING) != null) return;
    const mod = event.ctrlKey || event.metaKey;
    const letter = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (mod && (letter === "z" || letter === "y")) {
      event.preventDefault();
      if (letter === "y" || event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && letter === "v") {
      event.preventDefault();
      paste();
      return;
    }
    const always = mod
      ? ["d", "c", "x", "a", "[", "]"].includes(letter)
      : ["Escape", "Delete", "Backspace"].includes(event.key);
    const free = !mod && (event.key.startsWith("Arrow") || event.key === "Enter");
    if (always || (free && target?.closest(CONTROL) == null)) {
      event.preventDefault();
      post({ type: "key", key: event.key, shift: event.shiftKey, mod });
    }
  };
  const kept = history.get(slideId) ?? NO_HISTORY;
  return (
    <DialogPrimitive.Root open onOpenChange={() => {}}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
          initialFocus={frameRef}
          onKeyDown={keyDown}
          data-slide-editor
        >
          <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-3">
            <div className="flex min-w-24 flex-1 items-center gap-2">
              <DialogPrimitive.Title className="min-w-0 truncate text-sm font-semibold">
                {title.trim() || "Slides"}
              </DialogPrimitive.Title>
              <span
                role="status"
                className="shrink-0 text-xs text-muted-foreground"
                data-slide-saved
              >
                {saving ? "Saving…" : "Saved"}
              </span>
            </div>
            <div className="flex items-center gap-0.5">
              <Tip label="Undo  Ctrl+Z">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Undo"
                  disabled={kept.past.length === 0}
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
                  disabled={kept.future.length === 0}
                  onClick={redo}
                >
                  <Redo2Icon />
                </Button>
              </Tip>
              <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
              <Tip label="Text">
                <Button
                  size="compact"
                  variant="ghost"
                  aria-label="Text"
                  onClick={() => insert("text")}
                  data-slide-insert="text"
                >
                  <TypeIcon />
                  <span className="max-lg:hidden">Text</span>
                </Button>
              </Tip>
              <Tip label="Note">
                <Button
                  size="compact"
                  variant="ghost"
                  aria-label="Note"
                  onClick={() => insert("note")}
                  data-slide-insert="note"
                >
                  <StickyNoteIcon />
                  <span className="max-lg:hidden">Note</span>
                </Button>
              </Tip>
              <Tip label="Rectangle">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Rectangle"
                  onClick={() => insert("rectangle")}
                >
                  <SquareIcon />
                </Button>
              </Tip>
              <Tip label="Ellipse">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Ellipse"
                  onClick={() => insert("ellipse")}
                >
                  <CircleIcon />
                </Button>
              </Tip>
              <SlideImageTool onInsert={insertImage} />
            </div>
            <div className="flex flex-1 items-center justify-end gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  flush();
                  onPresent(slideId);
                }}
              >
                <PlayIcon />
                Present
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  flush();
                  onClose();
                }}
              >
                Done
              </Button>
            </div>
          </header>
          <div className="flex h-11 shrink-0 items-center overflow-x-auto border-b border-border px-3">
            <SlideProperties
              selection={selection}
              onStyle={(change: SlideStyleChange) => post({ type: "style", change })}
              onOrder={(to) => post({ type: "order", to })}
              onKey={(key, mod) => post({ type: "key", key, mod, shift: false })}
            />
          </div>
          <div className="flex min-h-0 flex-1">
            <SlideRail
              slides={slides.map((slide) => (slide.id === slideId ? { ...slide, body } : slide))}
              openId={slideId}
              onOpen={open}
              onDuplicate={duplicate}
              onRemove={setDeleting}
              onMove={onMove}
              onAdd={() => add(slideId, newBoardSlide())}
            />
            <div
              ref={measureCanvas}
              className="relative min-w-0 flex-1 overflow-hidden bg-board-canvas"
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) post({ type: "select", indexes: [] });
              }}
            >
              <div
                className="absolute overflow-hidden rounded-sm shadow-board ring-1 ring-board-hairline"
                style={{
                  width: SLIDE_WIDTH * scale,
                  height: SLIDE_HEIGHT * scale,
                  left: `calc(50% - ${(SLIDE_WIDTH * scale) / 2}px)`,
                  top: `calc(50% - ${(SLIDE_HEIGHT * scale) / 2}px)`,
                }}
              >
                <SlideFrame key={stage.id} body={stage.body} scale={scale} frameRef={frameRef} />
              </div>
              {notice === null ? null : (
                <div
                  role="alert"
                  className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-popover py-1.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
                  data-slide-notice
                >
                  <CircleAlertIcon className="size-4 shrink-0 text-destructive-foreground" />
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
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
      <AlertDialog
        open={deleting !== null && deletingNumber > 0}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete slide {deletingNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              It goes for everyone on the board, and Undo cannot bring it back.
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
                if (deleting !== null) remove(deleting);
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

function Tip({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** The open slide's editing frame, loaded once with the page it was given. */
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
      className="absolute top-0 left-0 origin-top-left border-0 bg-white"
      style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})` }}
      data-slide-frame
    />
  );
}

/** Image: asks for an `https://` address, loads it to learn its shape, and adds it. */
function SlideImageTool({ onInsert }: { readonly onInsert: (html: string) => void }) {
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
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setProblem(null);
      }}
    >
      <PopoverTrigger
        render={
          <Button size="compact" variant="ghost" aria-label="Image" data-slide-insert="image" />
        }
      >
        <ImageIcon />
        <span className="max-lg:hidden">Image</span>
      </PopoverTrigger>
      <PopoverPopup padding="compact" width="md">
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
  );
}
