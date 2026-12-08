import { DownloadIcon, FileTextIcon, PresentationIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { boardExportFileName } from "../boardMarkdown.logic";
import { saveBoardFile } from "../boardPng";
import { Button } from "../../ui/button";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { toastManager } from "../../ui/toast";
import type { SlideExportKind } from "./slideExport.logic";
import { Tip } from "./SlideFields";

/** "3", "3 and 7", "3, 7 and 9": slide numbers as people read them. */
const slideNumbersText = (numbers: ReadonlyArray<number>): string =>
  numbers.length <= 1
    ? numbers.join("")
    : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;

/** What each kind of file is, as the menus say it. */
export const SLIDE_EXPORT_CHOICES: ReadonlyArray<{
  readonly kind: SlideExportKind;
  readonly label: string;
  readonly detail: string;
}> = [
  { kind: "pdf", label: "PDF", detail: "Opens the print window. Choose Save as PDF." },
  {
    kind: "pptx",
    label: "PowerPoint",
    detail: "Each slide is a picture, with your speaker notes. Text can't be edited.",
  },
];

const ICONS: Readonly<Record<SlideExportKind, ReactNode>> = {
  pdf: <FileTextIcon />,
  pptx: <PresentationIcon />,
};

/** Download in the slide editor's top bar: the deck as a PDF or a PowerPoint file. */
export function SlideExportMenu({
  onExport,
}: {
  readonly onExport: (kind: SlideExportKind) => void;
}) {
  return (
    <Menu>
      <Tip label="Download">
        <MenuTrigger
          render={
            <Button size="icon-sm" variant="ghost" aria-label="Download" data-slide-download />
          }
        >
          <DownloadIcon />
        </MenuTrigger>
      </Tip>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>Download slides</MenuGroupLabel>
          {SLIDE_EXPORT_CHOICES.map((choice) => (
            <MenuItem key={choice.kind} onClick={() => onExport(choice.kind)}>
              {ICONS[choice.kind]}
              <span className="flex max-w-64 flex-col py-0.5">
                <span>{choice.label}</span>
                <span className="text-xs text-muted-foreground">{choice.detail}</span>
              </span>
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

type SlideExportState =
  | {
      readonly phase: "working";
      readonly kind: SlideExportKind;
      readonly done: number;
      readonly total: number;
    }
  | { readonly phase: "printing" }
  | {
      readonly phase: "finished";
      readonly fileName: string;
      readonly missing: ReadonlyArray<number>;
      readonly failed: ReadonlyArray<number>;
    };

const NOTHING_SHOWN = "Every slide in this deck is skipped, so there is nothing to download.";

/**
 * Runs one deck export at a time, and the small panel that shows it. The panel can be shown from
 * anywhere (it is fixed to the corner), so the editor can hold it while it is open.
 */
export function useSlideExport(): {
  readonly start: (
    kind: SlideExportKind,
    title: string,
    slides: ReadonlyArray<{ readonly id: string; readonly body: string }>,
  ) => void;
  readonly panel: ReactNode;
} {
  const [state, setState] = useState<SlideExportState | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an export still running when the board goes away has its frames removed
  useEffect(() => () => controllerRef.current?.abort(), []);

  const stop = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState(null);
  };
  const start = (
    kind: SlideExportKind,
    title: string,
    slides: ReadonlyArray<{ readonly id: string; readonly body: string }>,
  ) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const current = () => controllerRef.current === controller;
    const name = title.trim() || "Slides";
    setState({ phase: "working", kind, done: 0, total: slides.length });
    const onProgress = (done: number, total: number) => {
      if (!current()) return;
      setState(
        kind === "pdf" && done === total && total > 0
          ? { phase: "printing" }
          : { phase: "working", kind, done, total },
      );
    };
    const input = { title: name, slides, signal: controller.signal, onProgress };
    void import("./slideExportRun")
      .then(async (run) => {
        if (kind === "pdf") {
          const printed = await run.slideDeckPrint(input);
          if (printed === null) {
            toastManager.add({ type: "info", title: NOTHING_SHOWN });
            return null;
          }
          const { late } = printed;
          if (late.length > 0) {
            toastManager.add({
              type: "warning",
              title: `${late.length === 1 ? "Slide" : "Slides"} ${slideNumbersText(late)} took too long to load and may look unfinished in the PDF.`,
            });
          }
          return null;
        }
        const made = await run.slideDeckPptx(input);
        if (made === null) {
          toastManager.add({ type: "info", title: NOTHING_SHOWN });
          return null;
        }
        const fileName = boardExportFileName(name, "", "pptx");
        saveBoardFile(made.file, fileName);
        if (made.missing.length === 0 && made.failed.length === 0) {
          toastManager.add({ type: "success", title: `Downloaded ${fileName}` });
          return null;
        }
        return { phase: "finished", fileName, missing: made.missing, failed: made.failed } as const;
      })
      .then(
        (finished) => {
          if (!current()) return;
          controllerRef.current = null;
          setState(finished);
        },
        () => {
          if (!current()) return;
          controllerRef.current = null;
          setState(null);
          toastManager.add({
            type: "error",
            title: "Could not make the file. Try again.",
          });
        },
      );
  };

  return {
    start,
    panel: state === null ? null : <SlideExportPanel state={state} onStop={stop} />,
  };
}

function SlideExportPanel({
  state,
  onStop,
}: {
  readonly state: SlideExportState;
  readonly onStop: () => void;
}) {
  const heading =
    state.phase === "finished"
      ? `Downloaded ${state.fileName}`
      : state.phase === "printing" || state.kind === "pdf"
        ? "Downloading as PDF"
        : "Downloading as PowerPoint";
  const progress =
    state.phase === "working" && state.total > 0
      ? state.done / state.total
      : state.phase === "printing"
        ? 1
        : 0;
  return (
    <div
      role="region"
      aria-label="Download slides"
      className="fixed right-4 bottom-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2.5 rounded-xl border border-board-hairline bg-popover p-4 text-popover-foreground shadow-board"
      data-slide-export
    >
      <p className="text-sm font-medium">{heading}</p>
      {state.phase === "finished" ? (
        <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          {state.missing.length === 0 ? null : (
            <p>
              Pictures from other sites could not be included on{" "}
              {state.missing.length === 1 ? "slide" : "slides"} {slideNumbersText(state.missing)}.
            </p>
          )}
          {state.failed.length === 0 ? null : (
            <p>
              {state.failed.length === 1 ? "Slide" : "Slides"} {slideNumbersText(state.failed)}{" "}
              could not be turned into a picture and only{" "}
              {state.failed.length === 1 ? "has its" : "have their"} title.
            </p>
          )}
        </div>
      ) : (
        <>
          <p role="status" className="text-xs text-muted-foreground">
            {state.phase === "printing"
              ? "In the print window, set Destination to Save as PDF."
              : state.done < state.total
                ? `Getting slide ${state.done + 1} of ${state.total} ready`
                : "Making the file"}
          </p>
          <div aria-hidden className="h-1 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          {state.phase === "working" && state.kind === "pdf" ? (
            <p className="text-xs text-muted-foreground">
              Then the print window opens. Choose Save as PDF.
            </p>
          ) : null}
        </>
      )}
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={onStop}>
          {state.phase === "finished" ? "Close" : "Cancel"}
        </Button>
      </div>
    </div>
  );
}
