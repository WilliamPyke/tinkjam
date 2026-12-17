import { EllipsisIcon } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { observeResize } from "~/lib/observeResize";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";

/** One tool of the editor's top bar; `done` closes the More menu it may be shown in. */
interface SlideStripTool {
  readonly key: string;
  readonly render: (done: () => void) => ReactNode;
}

/** The room a title in the top bar keeps before tools go into More, as its own width says. */
const TITLE_ROOM = 120;
const MORE_WIDTH = 72;

const px = (value: string) => Number.parseFloat(value) || 0;

/** The least width a group beside the strip can take: its fixed parts, and a title's room. */
function leastWidth(group: HTMLElement): number {
  const style = getComputedStyle(group);
  const parts = Array.from(group.children).filter(
    (part): part is HTMLElement => part instanceof HTMLElement && part.getClientRects().length > 0,
  );
  const packed = parts.reduce(
    (sum, part) =>
      sum +
      (part.dataset.slideTitle !== undefined
        ? Math.min(part.scrollWidth, TITLE_ROOM)
        : part.getBoundingClientRect().width),
    px(style.columnGap) * Math.max(0, parts.length - 1),
  );
  return Math.max(px(style.minWidth), packed);
}

/**
 * The editor's insert tools in one row, in order. Those that do not fit the room the title and
 * the buttons beside leave go, from the end, into a More menu at the end of the row.
 */
export function SlideToolStrip({
  fixed,
  tools,
  className,
}: {
  readonly fixed: ReactNode;
  readonly tools: ReadonlyArray<SlideStripTool>;
  readonly className: string;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const moreWidth = useRef(MORE_WIDTH);
  const [shown, setShown] = useState(tools.length);
  const [moreOpen, setMoreOpen] = useState(false);
  const fit = useStableCallback(() => {
    const strip = stripRef.current;
    const header = strip?.parentElement;
    if (strip === null || header === null || header === undefined) return;
    for (const part of strip.querySelectorAll<HTMLElement>("[data-slide-tool]")) {
      widths.current.set(part.dataset.slideTool ?? "", part.offsetWidth);
    }
    const more = strip.querySelector<HTMLElement>("[data-slide-tools-more]");
    if (more !== null) moreWidth.current = more.offsetWidth;
    const style = getComputedStyle(strip);
    const gap = px(style.columnGap);
    // Unrounded, and a group under its least width counts against the room: both keep the room
    // the same whichever tools are drawn, so the count cannot flip between two answers.
    let room = strip.getBoundingClientRect().width - px(style.paddingLeft) - px(style.paddingRight);
    // Groups in the same row give up what they hold beyond their least width.
    for (const group of Array.from(header.children)) {
      if (group === strip || !(group instanceof HTMLElement)) continue;
      if (Math.abs(group.offsetTop - strip.offsetTop) > 4) continue;
      room += group.getBoundingClientRect().width - leastWidth(group);
    }
    const fixedPart = strip.querySelector<HTMLElement>("[data-slide-tools-fixed]");
    let used = fixedPart === null ? 0 : fixedPart.offsetWidth;
    const sizes = tools.map((tool) => widths.current.get(tool.key) ?? 32);
    const all = sizes.reduce((sum, size) => sum + gap + size, used);
    let count = tools.length;
    if (all > room - 1) {
      count = 0;
      for (const size of sizes) {
        if (used + gap + size + gap + moreWidth.current > room - 1) break;
        used += gap + size;
        count += 1;
      }
    }
    setShown(count);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the drawn tools after each render to fit them to the room the bar has
  useLayoutEffect(() => fit());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the room changes with the window and with the buttons beside the strip
  useEffect(() => {
    const header = stripRef.current?.parentElement;
    if (header === null || header === undefined) return;
    return observeResize([header, ...Array.from(header.children)], () => fit());
  }, [fit]);
  const hidden = tools.slice(shown);
  const done = () => setMoreOpen(false);
  return (
    <div ref={stripRef} data-slide-tools className={className}>
      <span data-slide-tools-fixed className="flex shrink-0 items-center gap-0.5">
        {fixed}
      </span>
      {tools.slice(0, shown).map((tool) => (
        <span key={tool.key} data-slide-tool={tool.key} className="flex shrink-0 items-center">
          {tool.render(() => {})}
        </span>
      ))}
      {hidden.length === 0 ? null : (
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <PopoverTrigger
            render={
              <Button
                size="compact"
                variant="ghost"
                aria-label="More tools"
                data-slide-tools-more
              />
            }
          >
            <EllipsisIcon />
            <span className="max-lg:hidden">More</span>
          </PopoverTrigger>
          <PopoverPopup padding="compact" align="end">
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
