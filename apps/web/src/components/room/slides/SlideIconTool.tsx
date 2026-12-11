import { SmileIcon } from "lucide-react";
import { createElement, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tip } from "./SlideFields";
import {
  type SlideIconData,
  slideIconHtml,
  slideIconSearch,
  slideIconShapes,
} from "./slideIcons.logic";

type Loaded = ReadonlyArray<SlideIconData> | "failed" | null;

/** The top bar's Icon tool: a searchable set of line icons, loaded the first time it opens. */
export function SlideIconTool({ onInsert }: { readonly onInsert: (html: string) => void }) {
  const [open, setOpen] = useState(false);
  const [icons, setIcons] = useState<Loaded>(null);
  const [query, setQuery] = useState("");
  const load = () => {
    if (icons !== null && icons !== "failed") return;
    setIcons(null);
    import("./slideIconSet").then(
      (set) => setIcons(set.SLIDE_ICON_SET),
      () => setIcons("failed"),
    );
  };
  const found = icons === null || icons === "failed" ? [] : slideIconSearch(icons, query);
  const add = (icon: SlideIconData | undefined) => {
    if (icon === undefined) return;
    const html = slideIconHtml(icon[0], icon[2]);
    if (html === null) return;
    setOpen(false);
    setQuery("");
    onInsert(html);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <Tip label="Icon">
        <PopoverTrigger
          render={
            <Button size="icon-sm" variant="ghost" aria-label="Icon" data-slide-insert="icon" />
          }
        >
          <SmileIcon />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact" width="md">
        <div className="flex flex-col gap-2">
          <Input
            nativeInput
            size="compact"
            autoFocus
            aria-label="Search icons"
            placeholder="Search icons"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") add(found[0]);
            }}
          />
          {icons === null ? (
            <p className="py-6 text-center text-xs text-muted-foreground">Loading icons…</p>
          ) : icons === "failed" ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Could not load the icons. Close this and try again.
            </p>
          ) : found.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No icon matches “{query.trim()}”.
            </p>
          ) : (
            <div className="grid max-h-64 grid-cols-8 gap-0.5 overflow-y-auto" data-slide-icons>
              {found.map((icon) => (
                <Button
                  key={icon[0]}
                  size="icon-sm"
                  variant="ghost"
                  aria-label={icon[0].replace(/-/g, " ")}
                  onClick={() => add(icon)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    {slideIconShapes(icon[2]).map(([tag, attributes], at) =>
                      createElement(tag, { key: at, ...attributes }),
                    )}
                  </svg>
                </Button>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Icons take the slide's text colour. Change it in the Design panel.
          </p>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
