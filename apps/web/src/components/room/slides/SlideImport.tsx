import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "../../ui/button";
import { toastManager } from "../../ui/toast";
import { slideImportKindOf, type SlideImportKind } from "./slideImport.logic";
import type { SlideImportProgress } from "./slideImportRun";
import type { SlidePictureUpload } from "./slidePicture";

type SlideImportState =
  | {
      readonly phase: "working";
      readonly kind: SlideImportKind;
      readonly fileName: string;
      readonly progress: SlideImportProgress | null;
    }
  | {
      readonly phase: "finished";
      readonly added: number;
      readonly inFile: number;
      readonly name: string;
      readonly summary: ReadonlyArray<string>;
    };

/**
 * Brings one deck file in at a time, with the small panel that shows how far it is. Everything runs
 * in this browser; `onAdd` puts the finished slides on the board as a new section and answers how
 * many it took, or null when the board took none.
 */
export function useSlideImport({
  upload,
  onAdd,
}: {
  readonly upload: SlidePictureUpload | undefined;
  readonly onAdd: (name: string, pages: ReadonlyArray<string>) => number | null;
}): {
  readonly start: (
    file: File,
    room: { readonly slides: number; readonly characters: number },
  ) => void;
  readonly panel: ReactNode;
} {
  const [state, setState] = useState<SlideImportState | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an import still running when the board goes away stops reading and keeping images
  useEffect(() => () => controllerRef.current?.abort(), []);

  const stop = () => {
    const running = controllerRef.current !== null;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState(null);
    if (running) {
      toastManager.add({ type: "info", title: "Stopped. Nothing was added to the board." });
    }
  };
  const start = (file: File, room: { readonly slides: number; readonly characters: number }) => {
    const kind = slideImportKindOf(file);
    if (kind === null) {
      toastManager.add({
        type: "info",
        title: "Tinkjam can bring in PowerPoint (.pptx) and PDF files.",
        description: "From Keynote or Google Slides, download the deck as PowerPoint or PDF first.",
      });
      return;
    }
    if (controllerRef.current !== null) {
      toastManager.add({
        type: "info",
        title: "Another deck is still coming in. Wait for it to finish.",
      });
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    const current = () => controllerRef.current === controller;
    setState({ phase: "working", kind, fileName: file.name, progress: null });
    void import("./slideImportRun")
      .then((run) =>
        run.runSlideImport(file, {
          upload,
          room,
          signal: controller.signal,
          onProgress: (progress) => {
            if (current()) setState({ phase: "working", kind, fileName: file.name, progress });
          },
        }),
      )
      .then(
        (result) => {
          if (!current()) return;
          controllerRef.current = null;
          if (result.kind === "cancelled") {
            setState(null);
            return;
          }
          if (result.kind === "failed") {
            setState(null);
            toastManager.add({
              type: "error",
              title: "Could not bring in the deck",
              description: result.message,
            });
            return;
          }
          const added = result.pages.length === 0 ? null : onAdd(result.name, result.pages);
          if (added === null) {
            setState(null);
            toastManager.add({
              type: "info",
              title: "This board is full",
              description: "There is no room for more slides. Delete some slides, then try again.",
            });
            return;
          }
          setState({
            phase: "finished",
            added,
            inFile: result.inFile,
            name: result.name,
            summary: result.summary,
          });
        },
        () => {
          if (!current()) return;
          controllerRef.current = null;
          setState(null);
          toastManager.add({ type: "error", title: "Could not bring in the deck. Try again." });
        },
      );
  };

  return {
    start,
    panel: state === null ? null : <SlideImportPanel state={state} onStop={stop} />,
  };
}

const slidesWord = (count: number) => (count === 1 ? "slide" : "slides");

function SlideImportPanel({
  state,
  onStop,
}: {
  readonly state: SlideImportState;
  readonly onStop: () => void;
}) {
  const working = state.phase === "working" ? state : null;
  const progress = working?.progress ?? null;
  const fraction = progress === null || progress.total === 0 ? 0 : progress.done / progress.total;
  const heading =
    state.phase === "finished"
      ? `Added ${state.added} ${slidesWord(state.added)} from ${state.name}`
      : `Bringing in ${state.fileName}`;
  return (
    <div
      role="region"
      aria-label="Bring in a deck"
      className="fixed right-4 bottom-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2.5 rounded-xl border border-board-hairline bg-popover p-4 text-popover-foreground shadow-board"
      data-slide-import
    >
      <p className="text-sm font-medium [overflow-wrap:anywhere]">{heading}</p>
      {state.phase === "finished" ? (
        <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto text-xs text-muted-foreground">
          {state.added < state.inFile ? (
            <p className="text-foreground">
              The board had room for {state.added} of the {state.inFile} {slidesWord(state.inFile)}.
              The last {state.inFile - state.added} did not come in.
            </p>
          ) : null}
          {state.summary.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {state.added >= state.inFile && state.summary.length === 0 ? (
            <p>Everything came in as it was.</p>
          ) : null}
          <p>Undo takes the whole deck back off the board.</p>
        </div>
      ) : (
        <>
          <p role="status" className="text-xs text-muted-foreground">
            {progress === null
              ? "Opening the file"
              : progress.waiting
                ? "Waiting a moment: the board takes 30 images a minute"
                : progress.done < progress.total
                  ? `Bringing in slide ${progress.done + 1} of ${progress.total}`
                  : "Adding the slides"}
          </p>
          <div aria-hidden className="h-1 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary"
              style={{ width: `${Math.round(fraction * 100)}%` }}
            />
          </div>
          {progress !== null && progress.total < progress.inFile ? (
            <p className="text-xs text-muted-foreground">
              The board has room for {progress.total} of the {progress.inFile}{" "}
              {slidesWord(progress.inFile)}.
            </p>
          ) : null}
          {working?.kind === "pdf" ? (
            <p className="text-xs text-muted-foreground">
              PDF pages come in as pictures, with each page's text in the speaker notes.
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
