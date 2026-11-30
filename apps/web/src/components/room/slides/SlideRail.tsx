import { EllipsisIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu";
import { SlideThumb } from "./SlideThumb";

const THUMB_WIDTH = 168;

const showInRail = (thumb: HTMLButtonElement | null) => thumb?.scrollIntoView({ block: "nearest" });

/** The deck's slides down the editor's left side: open one, reorder, duplicate, delete, add. */
export function SlideRail({
  slides,
  openId,
  onOpen,
  onDuplicate,
  onRemove,
  onMove,
  onAdd,
}: {
  readonly slides: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly removable: boolean;
  }>;
  readonly openId: string;
  readonly onOpen: (slideId: string) => void;
  readonly onDuplicate: (slideId: string) => void;
  readonly onRemove: (slideId: string) => void;
  readonly onMove: (slideId: string, toIndex: number) => void;
  readonly onAdd: () => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const drop = () => {
    const from = slides.findIndex((slide) => slide.id === dragging);
    if (dragging !== null && dropAt !== null && from >= 0) {
      const to = dropAt > from ? dropAt - 1 : dropAt;
      if (to !== from) onMove(dragging, to);
    }
    setDragging(null);
    setDropAt(null);
  };
  return (
    <nav
      aria-label="Slides"
      className="flex w-56 shrink-0 flex-col overflow-y-auto border-e border-border bg-background"
    >
      <ol className="flex flex-col gap-1 p-3">
        {slides.map((slide, index) => {
          const open = slide.id === openId;
          return (
            <li
              key={slide.id}
              className="group/slide relative flex gap-2"
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", String(index + 1));
                setDragging(slide.id);
              }}
              onDragOver={(event) => {
                if (dragging === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const rect = event.currentTarget.getBoundingClientRect();
                setDropAt(event.clientY < rect.top + rect.height / 2 ? index : index + 1);
              }}
              onDrop={(event) => {
                event.preventDefault();
                drop();
              }}
              onDragEnd={() => {
                setDragging(null);
                setDropAt(null);
              }}
            >
              {dropAt === index && dragging !== null ? (
                <span
                  aria-hidden
                  className="absolute -top-1 right-0 left-6 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              {dropAt === index + 1 && index === slides.length - 1 && dragging !== null ? (
                <span
                  aria-hidden
                  className="absolute right-0 -bottom-1 left-6 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              <span
                className={cn(
                  "w-4 shrink-0 pt-1 text-end text-xs tabular-nums",
                  open ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {index + 1}
              </span>
              <button
                type="button"
                aria-label={`Slide ${index + 1}`}
                aria-current={open ? "true" : undefined}
                ref={open ? showInRail : undefined}
                data-slide-thumb={slide.id}
                onClick={() => onOpen(slide.id)}
                className={cn(
                  "relative scroll-my-4 cursor-pointer overflow-hidden rounded-md ring-1 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  open ? "ring-2 ring-primary" : "ring-border hover:ring-foreground/25",
                  dragging === slide.id && "opacity-50",
                )}
              >
                <SlideThumb body={slide.body} width={THUMB_WIDTH} />
              </button>
              <div className="absolute top-1 right-1 opacity-0 group-hover/slide:opacity-100 group-focus-within/slide:opacity-100 has-[[data-popup-open]]:opacity-100">
                <Menu>
                  <MenuTrigger
                    render={
                      <Button
                        size="icon-micro"
                        variant="outline"
                        aria-label={`Slide ${index + 1} actions`}
                      />
                    }
                  >
                    <EllipsisIcon />
                  </MenuTrigger>
                  <MenuPopup align="start">
                    <MenuItem onClick={() => onDuplicate(slide.id)}>Duplicate</MenuItem>
                    <MenuItem disabled={index === 0} onClick={() => onMove(slide.id, index - 1)}>
                      Move up
                    </MenuItem>
                    <MenuItem
                      disabled={index === slides.length - 1}
                      onClick={() => onMove(slide.id, index + 1)}
                    >
                      Move down
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      variant="destructive"
                      disabled={slides.length <= 1 || !slide.removable}
                      onClick={() => onRemove(slide.id)}
                    >
                      Delete
                    </MenuItem>
                    {slide.removable ? null : (
                      <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
                        Only whoever added it, or the board owner, can delete it.
                      </p>
                    )}
                  </MenuPopup>
                </Menu>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="px-3 pb-3 ps-9">
        <Button size="sm" variant="outline" onClick={onAdd} data-slide-new>
          <PlusIcon />
          New slide
        </Button>
      </div>
    </nav>
  );
}
