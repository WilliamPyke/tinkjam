import { ROOM_ARTIFACT_MAX_LENGTH } from "@t3tools/contracts";
import { useState } from "react";

import { Button } from "../../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { boardSlideTitle, newBoardSlide } from "../boardSlide.logic";

/** What the slide editor is given: the deck it edits, and every way it changes the board. */
interface SlideEditorHostProps {
  readonly slides: ReadonlyArray<{ readonly id: string; readonly body: string }>;
  readonly slideId: string;
  /** The deck's name: its section's title, or "Slides". */
  readonly title: string;
  readonly onOpen: (slideId: string) => void;
  readonly onWrite: (slideId: string, body: string) => void;
  readonly onAdd: (afterSlideId: string, body: string) => void;
  readonly onRemove: (slideId: string) => void;
  readonly onMove: (slideId: string, toIndex: number) => void;
  readonly onPresent: (slideId: string) => void;
  readonly onClose: () => void;
}

/**
 * PLACEHOLDER until the slide editor lands: the open slide's page as text, with the deck beside
 * it. Only its inside changes when the real editor replaces it; its props stay as they are.
 */
export function SlideEditorHost(props: SlideEditorHostProps) {
  const { slides, slideId, title, onOpen, onAdd, onRemove, onMove, onPresent, onClose } = props;
  const index = slides.findIndex((slide) => slide.id === slideId);
  const slide = slides[index];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {slide === undefined
              ? "This slide is no longer on the board."
              : `Slide ${index + 1} of ${slides.length}`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex min-h-0 gap-3">
            <ol className="flex w-44 shrink-0 flex-col gap-1">
              {slides.map((each, at) => (
                <li key={each.id}>
                  <Button
                    size="xs"
                    variant={each.id === slideId ? "secondary" : "ghost"}
                    className="w-full min-w-0 justify-start"
                    onClick={() => onOpen(each.id)}
                  >
                    <span className="truncate">
                      {at + 1} · {boardSlideTitle(each.body) || "Untitled"}
                    </span>
                  </Button>
                </li>
              ))}
            </ol>
            {slide === undefined ? null : (
              <SlideSourceField key={slide.id} slide={slide} onWrite={props.onWrite} />
            )}
          </div>
        </DialogPanel>
        {slide === undefined ? null : (
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={index <= 0}
              onClick={() => onMove(slide.id, index - 1)}
            >
              Move earlier
            </Button>
            <Button
              variant="ghost"
              disabled={index >= slides.length - 1}
              onClick={() => onMove(slide.id, index + 1)}
            >
              Move later
            </Button>
            <Button variant="ghost" onClick={() => onRemove(slide.id)}>
              Delete slide
            </Button>
            <Button variant="outline" onClick={() => onAdd(slide.id, newBoardSlide())}>
              Add slide
            </Button>
            <Button onClick={() => onPresent(slide.id)}>Present</Button>
          </DialogFooter>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function SlideSourceField({
  slide,
  onWrite,
}: {
  readonly slide: { readonly id: string; readonly body: string };
  readonly onWrite: SlideEditorHostProps["onWrite"];
}) {
  const [text, setText] = useState(slide.body);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <textarea
        aria-label="Slide page"
        value={text}
        maxLength={ROOM_ARTIFACT_MAX_LENGTH}
        className="h-96 resize-none rounded-md border border-input bg-transparent p-2 font-mono text-xs outline-none"
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={text.trim() === "" || text === slide.body}
          onClick={() => onWrite(slide.id, text)}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
