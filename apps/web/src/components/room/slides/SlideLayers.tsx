import {
  ChevronDownIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  ImageIcon,
  LockIcon,
  MinusIcon,
  PlayIcon,
  SmileIcon,
  SquareIcon,
  TypeIcon,
  UnlockIcon,
  BoxesIcon,
} from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import type { SlideLayer } from "./slideEdit.logic";
import { useListDrag } from "./useListDrag";

const KIND_ICONS = {
  text: TypeIcon,
  image: ImageIcon,
  line: MinusIcon,
  group: BoxesIcon,
  shape: SquareIcon,
  icon: SmileIcon,
  video: PlayIcon,
} as const;

const OPEN_KEY = "tinkjam:slide-layers-open";

const readOpen = () => {
  try {
    return window.localStorage.getItem(OPEN_KEY) !== "0";
  } catch {
    return true;
  }
};

/**
 * The slide's elements, top-most first: click selects, double-click renames, drag restacks, and
 * each row can be locked (no picking it on the slide) or hidden (not shown, not presented).
 */
export function SlideLayers({
  layers,
  selected,
  onSelect,
  onRename,
  onRestack,
  onFlag,
}: {
  readonly layers: ReadonlyArray<SlideLayer>;
  /** Section indexes that are selected. */
  readonly selected: ReadonlyArray<number>;
  readonly onSelect: (index: number, add: boolean) => void;
  readonly onRename: (index: number, name: string) => void;
  /** Moves the element at one section index to where the element at another is. */
  readonly onRestack: (from: number, to: number) => void;
  readonly onFlag: (flag: "lock" | "hide", index: number, on: boolean) => void;
}) {
  const [open, setOpen] = useState(readOpen);
  const [renaming, setRenaming] = useState<{ index: number; draft: string } | null>(null);
  const shown = layers.toReversed();
  const drag = useListDrag("layer", "between", (from, at) => {
    const to = at > from ? at - 1 : at;
    const moving = shown[from];
    const target = shown[to];
    if (to === from || moving === undefined || target === undefined) return;
    onRestack(moving.index, target.index);
  });
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      window.localStorage.setItem(OPEN_KEY, next ? "1" : "0");
    } catch {
      // Remembering is a convenience.
    }
  };
  const finish = () => {
    if (renaming !== null) onRename(renaming.index, renaming.draft);
    setRenaming(null);
  };
  return (
    <section
      aria-label="Layers"
      // The selection's controls get the room first; open Layers gives way down to a few rows.
      className={cn(
        "flex flex-col border-t border-border",
        open ? "max-h-[36%] min-h-24 shrink-[1000]" : "shrink-0",
      )}
    >
      <button
        type="button"
        className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-xs font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        aria-expanded={open}
        onClick={toggle}
      >
        {open ? (
          <ChevronDownIcon aria-hidden className="size-3.5 text-muted-foreground" />
        ) : (
          <ChevronRightIcon aria-hidden className="size-3.5 text-muted-foreground" />
        )}
        Layers
        <span className="font-normal text-muted-foreground">{layers.length}</span>
      </button>
      {open ? (
        <ol className="min-h-0 overflow-y-auto px-1.5 pb-2" data-drag-list>
          {shown.map((layer, position) => {
            const Icon = KIND_ICONS[layer.kind];
            const isSelected = selected.includes(layer.index);
            return (
              <li
                key={layer.index}
                data-drag-row="layer"
                data-slide-layer={layer.index}
                className="group/layer relative"
              >
                {drag.drag !== null && drag.drag.at === position ? (
                  <span
                    aria-hidden
                    className="absolute -top-px right-1 left-1 h-0.5 rounded-full bg-primary"
                  />
                ) : null}
                {drag.drag !== null &&
                drag.drag.at === shown.length &&
                position === shown.length - 1 ? (
                  <span
                    aria-hidden
                    className="absolute right-1 -bottom-px left-1 h-0.5 rounded-full bg-primary"
                  />
                ) : null}
                <div
                  className={cn(
                    "flex h-7 items-center gap-1.5 rounded-sm ps-2 pe-1 text-xs",
                    isSelected ? "bg-primary/12 text-foreground" : "hover:bg-accent",
                    layer.hidden && "text-muted-foreground",
                    drag.drag?.from === position && "opacity-50",
                  )}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  {renaming?.index === layer.index ? (
                    <Input
                      nativeInput
                      size="compact"
                      autoFocus
                      aria-label="Layer name"
                      value={renaming.draft}
                      onChange={(event) =>
                        setRenaming({ index: layer.index, draft: event.target.value })
                      }
                      onBlur={finish}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") finish();
                        if (event.key === "Escape") setRenaming(null);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="h-full min-w-0 flex-1 cursor-default touch-none truncate text-start outline-none focus-visible:underline"
                      aria-pressed={isSelected}
                      onPointerDown={(event) => drag.begin(event, position)}
                      onClick={(event) =>
                        onSelect(layer.index, event.shiftKey || event.ctrlKey || event.metaKey)
                      }
                      onDoubleClick={() =>
                        setRenaming({ index: layer.index, draft: layer.named ? layer.label : "" })
                      }
                    >
                      {layer.label}
                    </button>
                  )}
                  <span
                    className={cn(
                      "flex",
                      !layer.locked &&
                        "opacity-0 group-hover/layer:opacity-100 focus-within:opacity-100",
                    )}
                  >
                    <Button
                      size="icon-micro"
                      variant="ghost-muted"
                      aria-label={layer.locked ? `Unlock ${layer.label}` : `Lock ${layer.label}`}
                      aria-pressed={layer.locked}
                      onClick={() => onFlag("lock", layer.index, !layer.locked)}
                    >
                      {layer.locked ? <LockIcon /> : <UnlockIcon />}
                    </Button>
                  </span>
                  <span
                    className={cn(
                      "flex",
                      !layer.hidden &&
                        "opacity-0 group-hover/layer:opacity-100 focus-within:opacity-100",
                    )}
                  >
                    <Button
                      size="icon-micro"
                      variant="ghost-muted"
                      aria-label={layer.hidden ? `Show ${layer.label}` : `Hide ${layer.label}`}
                      aria-pressed={layer.hidden}
                      onClick={() => onFlag("hide", layer.index, !layer.hidden)}
                    >
                      {layer.hidden ? <EyeOffIcon /> : <EyeIcon />}
                    </Button>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
