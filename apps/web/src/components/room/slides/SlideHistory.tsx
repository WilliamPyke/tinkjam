import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { CloudDeckVersion, CloudDeckVersionSlides } from "@t3tools/contracts";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyPlusIcon,
  HistoryIcon,
  Trash2Icon,
} from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { observeResize } from "~/lib/observeResize";

import { useNearRows } from "../LiveFrames";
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
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../../ui/sheet";
import { Tip } from "./SlideFields";
import {
  type SlideDeckHistory,
  slideRestoreNothing,
  slideRestorePlan,
  slideRestoreSentences,
  slideVersionLine,
  slideVersionWhen,
} from "./slideHistory.logic";
import { SlideThumb } from "./SlideThumb";

type Listed =
  | { readonly state: "loading" }
  | { readonly state: "ready"; readonly versions: ReadonlyArray<CloudDeckVersion> }
  | { readonly state: "problem"; readonly problem: string };

interface Viewing {
  readonly version: CloudDeckVersion;
  readonly slides: CloudDeckVersionSlides["slides"] | null;
  readonly problem: string | null;
  readonly at: number;
}

/** Room around the slide shown in a version, in screen pixels. */
const STAGE_MARGIN = 32;

/**
 * History in the slide editor: the deck's saved versions, newest first. Choosing one shows it
 * read-only; it can be restored for everyone, or copied beside the deck as a new one.
 */
export function SlideHistoryButton({
  history,
  slides,
  onBefore,
  onRestored,
  notify,
}: {
  readonly history: SlideDeckHistory;
  /** The deck as it is now, to say what a restore would change. */
  readonly slides: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly removable: boolean;
  }>;
  /**
   * Saves this person's unsaved work first, so a version or a restore starts from it; settles once
   * the board answered.
   */
  readonly onBefore: () => Promise<unknown> | void;
  /** The deck was put back to a version, so steps to undo from before it no longer apply. */
  readonly onRestored: () => void;
  readonly notify: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [listed, setListed] = useState<Listed>({ state: "loading" });
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [confirming, setConfirming] = useState(false);
  // When the list was read, so "Today" and "Yesterday" stay put while it is open.
  const [now, setNow] = useState(() => new Date());

  const load = async () => {
    setListed({ state: "loading" });
    const answer = await history.list();
    setListed(
      "value" in answer
        ? { state: "ready", versions: answer.value.versions }
        : { state: "problem", problem: answer.problem },
    );
  };
  const openList = () => {
    setNow(new Date());
    onBefore();
    setOpen(true);
    setProblem(null);
    void load();
  };
  const save = async () => {
    const wanted = name?.trim() ?? "";
    if (wanted === "" || busy) return;
    setBusy(true);
    await onBefore();
    const answer = await history.save(wanted);
    setBusy(false);
    if ("problem" in answer) return setProblem(answer.problem);
    setName(null);
    setProblem(null);
    setListed({ state: "ready", versions: answer.value.versions });
  };
  const forget = async (version: CloudDeckVersion) => {
    setBusy(true);
    const answer = await history.forget(version.id);
    setBusy(false);
    if ("problem" in answer) return setProblem(answer.problem);
    setListed({ state: "ready", versions: answer.value.versions });
  };
  const view = async (version: CloudDeckVersion) => {
    setViewing({ version, slides: null, problem: null, at: 0 });
    const answer = await history.version(version.id);
    setViewing((current) =>
      current?.version.id !== version.id
        ? current
        : "value" in answer
          ? { ...current, slides: answer.value.slides }
          : { ...current, problem: answer.problem },
    );
  };
  const restore = async () => {
    if (viewing === null || busy) return;
    setBusy(true);
    // A save still on its way would land after the restore, which refuses it.
    await onBefore();
    const answer = await history.restore(viewing.version.id);
    setBusy(false);
    setConfirming(false);
    if ("problem" in answer) return notify(answer.problem);
    onRestored();
    setViewing(null);
    setOpen(false);
    notify("Restored. History kept the deck as it was, so you can go back to it.");
  };
  const copy = async () => {
    if (viewing === null || busy) return;
    setBusy(true);
    const answer = await history.copy(viewing.version.id);
    setBusy(false);
    if ("problem" in answer) return notify(answer.problem);
    setViewing(null);
    setOpen(false);
    notify("Copied as a new deck beside this one.");
  };

  const plan =
    viewing?.slides === null || viewing === null ? null : slideRestorePlan(slides, viewing.slides);

  return (
    <>
      <Tip label="History">
        <Button size="icon-sm" variant="ghost" aria-label="History" onClick={openList}>
          <HistoryIcon />
        </Button>
      </Tip>
      <Sheet
        open={open && viewing === null}
        onOpenChange={(next) => (next ? null : setOpen(false))}
      >
        <SheetPopup side="right">
          <SheetHeader>
            <SheetTitle>History</SheetTitle>
            <SheetDescription>
              Versions of this deck, newest first. Tinkjam keeps one as people work, and when
              everyone leaves.
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-6">
            {name === null ? (
              <Button size="sm" variant="outline" onClick={() => setName("")}>
                Save a version now
              </Button>
            ) : (
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save();
                }}
              >
                <Input
                  size="sm"
                  autoFocus
                  aria-label="Version name"
                  placeholder="Before the board review"
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setName(null);
                    }
                  }}
                />
                <Button size="sm" type="submit" disabled={busy || name.trim() === ""}>
                  Save
                </Button>
              </form>
            )}
            {problem === null ? null : (
              <p role="alert" className="text-sm text-destructive-foreground">
                {problem}
              </p>
            )}
            {listed.state === "loading" ? (
              <p className="text-sm text-muted-foreground">Loading versions…</p>
            ) : listed.state === "problem" ? (
              <div className="flex flex-col items-start gap-2">
                <p className="text-sm text-muted-foreground">{listed.problem}</p>
                <Button size="sm" variant="outline" onClick={() => void load()}>
                  Try again
                </Button>
              </div>
            ) : listed.versions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No versions yet. The first is kept a few minutes after the deck changes.
              </p>
            ) : (
              <ul className="flex flex-col gap-1" aria-label="Versions">
                {listed.versions.map((version) => (
                  <li key={version.id} className="group flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="multiline"
                      className="min-w-0 flex-1 justify-start text-start"
                      onClick={() => void view(version)}
                      data-slide-version={version.id}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">
                          {version.name ??
                            (version.restoredFrom === undefined
                              ? slideVersionWhen(version.at, now)
                              : `Restored the version from ${slideVersionWhen(version.restoredFrom, now)}`)}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {slideVersionLine(version, now)} ·{" "}
                          {version.slides === 1 ? "1 slide" : `${version.slides} slides`}
                        </span>
                      </span>
                    </Button>
                    {version.name === undefined ? null : (
                      <Tip label="Delete this version">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Delete version ${version.name}`}
                          disabled={busy}
                          onClick={() => void forget(version)}
                        >
                          <Trash2Icon />
                        </Button>
                      </Tip>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SheetPopup>
      </Sheet>
      {viewing === null ? null : (
        <VersionViewer
          viewing={viewing}
          now={now}
          busy={busy}
          onStep={(at) => setViewing({ ...viewing, at })}
          onBack={() => setViewing(null)}
          onCopy={() => void copy()}
          onRestore={() => setConfirming(true)}
          canRestore={plan !== null && !slideRestoreNothing(plan)}
        />
      )}
      <AlertDialog open={confirming && plan !== null} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this version?</AlertDialogTitle>
            <AlertDialogDescription>
              The deck goes back to how it was{" "}
              {viewing === null ? "" : slideVersionWhen(viewing.version.at, now)}, for everyone on
              the board. {plan === null ? "" : slideRestoreSentences(plan).join(" ")} History keeps
              the deck as it is now, so you can go back to it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button size="sm" disabled={busy} onClick={() => void restore()}>
              Restore
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

/** A version's slides, read-only, one at a time with the rest down the side. */
function VersionViewer({
  viewing,
  now,
  busy,
  canRestore,
  onStep,
  onBack,
  onCopy,
  onRestore,
}: {
  readonly viewing: Viewing;
  readonly now: Date;
  readonly busy: boolean;
  readonly canRestore: boolean;
  readonly onStep: (at: number) => void;
  readonly onBack: () => void;
  readonly onCopy: () => void;
  readonly onRestore: () => void;
}) {
  const [area, setArea] = useState({ width: 0, height: 0 });
  const measure = (stage: HTMLDivElement | null) => {
    if (stage === null) return;
    return observeResize(stage, (entries) => {
      const rect = entries[0]?.contentRect;
      if (rect !== undefined) setArea({ width: rect.width, height: rect.height });
    });
  };
  const slides = viewing.slides ?? [];
  const { list: nearList, isLive } = useNearRows(slides.map((slide) => slide.id));
  const at = Math.min(viewing.at, Math.max(0, slides.length - 1));
  const shown = slides[at];
  const width = Math.max(
    0,
    Math.floor(
      Math.min(area.width - STAGE_MARGIN * 2, ((area.height - STAGE_MARGIN * 2) * 16) / 9),
    ),
  );
  const step = (by: number) => onStep(Math.max(0, Math.min(slides.length - 1, at + by)));
  const keyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") step(-1);
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") step(1);
    else return;
    event.preventDefault();
  };
  const when = slideVersionWhen(viewing.version.at, now);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next) onBack();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
          onKeyDown={keyDown}
          data-slide-version-view
        >
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3 max-md:h-auto max-md:flex-wrap max-md:py-1.5">
            <Button size="sm" variant="ghost-muted" onClick={onBack}>
              <ArrowLeftIcon />
              <span className="max-md:sr-only">Back to history</span>
            </Button>
            <div className="flex min-w-0 flex-1 flex-col">
              <DialogPrimitive.Title className="truncate text-ui-sm font-medium">
                {viewing.version.name ?? `Version from ${when}`}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="truncate text-xs text-muted-foreground">
                {slideVersionLine(viewing.version, now)} · Read-only
              </DialogPrimitive.Description>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || shown === undefined}
              onClick={onCopy}
            >
              <CopyPlusIcon />
              Copy as a new deck
            </Button>
            <Button size="sm" disabled={busy || !canRestore} onClick={onRestore}>
              Restore this version
            </Button>
          </header>
          <div className="flex min-h-0 flex-1 max-md:flex-col-reverse">
            <ol
              ref={nearList}
              aria-label="Slides in this version"
              className="flex w-52 shrink-0 flex-col gap-3 overflow-y-auto border-e border-border p-3 max-md:w-full max-md:flex-row max-md:overflow-x-auto max-md:border-e-0 max-md:border-t"
            >
              {slides.map((slide, index) => (
                <li
                  key={slide.id}
                  data-near-row={slide.id}
                  className="flex shrink-0 items-start gap-2"
                >
                  <span className="w-5 pt-1 text-end text-xs text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`Slide ${index + 1}`}
                    aria-current={index === at}
                    onClick={() => onStep(index)}
                    className="overflow-hidden rounded-sm ring-1 ring-border aria-[current=true]:ring-2 aria-[current=true]:ring-primary"
                  >
                    <SlideThumb
                      body={slide.body}
                      width={144}
                      live={index === at || isLive(slide.id)}
                    />
                  </button>
                </li>
              ))}
            </ol>
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
              <div ref={measure} className="flex min-h-0 flex-1 items-center justify-center">
                {viewing.problem !== null ? (
                  <p className="text-sm text-muted-foreground">{viewing.problem}</p>
                ) : viewing.slides === null ? (
                  <p className="text-sm text-muted-foreground">Loading this version…</p>
                ) : shown === undefined || width <= 0 ? null : (
                  <div className="overflow-hidden rounded-sm shadow-sm ring-1 ring-border">
                    <SlideThumb body={shown.body} width={width} />
                  </div>
                )}
              </div>
              {slides.length === 0 ? null : (
                <div className="flex shrink-0 items-center justify-center gap-2 pb-3">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Previous slide"
                    disabled={at === 0}
                    onClick={() => step(-1)}
                  >
                    <ChevronLeftIcon />
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Slide {at + 1} of {slides.length}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Next slide"
                    disabled={at >= slides.length - 1}
                    onClick={() => step(1)}
                  >
                    <ChevronRightIcon />
                  </Button>
                </div>
              )}
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
