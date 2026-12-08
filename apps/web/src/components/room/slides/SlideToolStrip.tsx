import { EllipsisIcon } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";

import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tip } from "./SlideFields";
import { SLIDE_FLOAT, SlideToolButton } from "./SlideTool";

/** One tool of the editor's bar; `done` closes the More menu it may be shown in. */
interface SlideStripTool {
  readonly key: string;
  readonly render: (done: () => void) => ReactNode;
}

const MORE_WIDTH = 36;

const px = (value: string) => Number.parseFloat(value) || 0;

/**
 * The editor's insert tools in one bar under the slide, in order. Those that do not fit the room
 * its place leaves go, from the end, into a More menu at the end of the bar.
 */
export function SlideToolStrip({ tools }: { readonly tools: ReadonlyArray<SlideStripTool> }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const moreWidth = useRef(MORE_WIDTH);
  const [shown, setShown] = useState(tools.length);
  const [moreOpen, setMoreOpen] = useState(false);
  const fit = useStableCallback(() => {
    const strip = stripRef.current;
    const place = strip?.parentElement;
    if (strip === null || place === null || place === undefined) return;
    for (const part of strip.querySelectorAll<HTMLElement>("[data-slide-tool]")) {
      widths.current.set(part.dataset.slideTool ?? "", part.offsetWidth);
    }
    const more = strip.querySelector<HTMLElement>("[data-slide-tools-more]");
    if (more !== null) moreWidth.current = more.offsetWidth;
    const style = getComputedStyle(strip);
    const gap = px(style.columnGap);
    // The bar is as wide as what it holds, so the room is its place's, less its own padding.
    const room = place.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
    const sizes = tools.map((tool) => widths.current.get(tool.key) ?? 36);
    const all = sizes.reduce((sum, size) => sum + gap + size, -gap);
    let count = tools.length;
    if (all > room) {
      count = 0;
      let used = 0;
      for (const size of sizes) {
        if (used + size + gap + moreWidth.current > room) break;
        used += size + gap;
        count += 1;
      }
    }
    setShown(count);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the drawn tools after each render to fit them to the room the bar has
  useLayoutEffect(() => fit());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the room changes with the window and with the panels beside the slide
  useEffect(() => {
    const place = stripRef.current?.parentElement;
    if (place === null || place === undefined) return;
    return observeResize([place], () => fit());
  }, [fit]);
  const hidden = tools.slice(shown);
  const done = () => setMoreOpen(false);
  return (
    <div
      ref={stripRef}
      role="toolbar"
      aria-label="Add to the slide"
      data-slide-tools
      className={cn("pointer-events-auto flex items-center gap-0.5 rounded-xl p-1", SLIDE_FLOAT)}
    >
      {tools.slice(0, shown).map((tool) => (
        <span key={tool.key} data-slide-tool={tool.key} className="flex shrink-0 items-center">
          {tool.render(() => {})}
        </span>
      ))}
      {hidden.length === 0 ? null : (
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <Tip label="More tools" side="top">
            <PopoverTrigger
              render={<SlideToolButton aria-label="More tools" data-slide-tools-more />}
            >
              <EllipsisIcon />
            </PopoverTrigger>
          </Tip>
          <PopoverPopup padding="compact" align="end" side="top">
            <div className="flex flex-wrap items-center gap-0.5" data-slide-tools-overflow>
              {hidden.map((tool) => (
                <span key={tool.key} className="flex shrink-0 items-center">
                  {tool.render(done)}
                </span>
              ))}
            </div>
          </PopoverPopup>
        </Popover>
      )}
    </div>
  );
}
