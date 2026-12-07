import { XIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { Button } from "~/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { SLIDE_LAYOUTS, type SlideLayout } from "./slideLayouts";
import { SLIDE_THEMES, slideThemeFor } from "./slideTheme.logic";

const GROUPS = [...new Set(SLIDE_LAYOUTS.map((layout) => layout.group))].map((group) => ({
  group,
  layouts: SLIDE_LAYOUTS.filter((layout) => layout.group === group),
}));

/** A layout at a tenth of its size, in a frame that runs nothing, once it scrolls into view. */
function LayoutThumb({ layout, themeId }: { layout: SlideLayout; themeId: string }) {
  const [seen, setSeen] = useState(false);
  const watch = (node: HTMLDivElement | null) => {
    if (!node || seen) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    observer.observe(node);
    return () => observer.disconnect();
  };
  return (
    <div ref={watch} className="relative h-[108px] w-[192px] overflow-hidden bg-muted">
      {seen ? (
        <iframe
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 h-[1080px] w-[1920px] origin-top-left scale-10 border-0"
          sandbox=""
          srcDoc={layout.make(themeId, "plain")}
          tabIndex={-1}
          title={layout.name}
        />
      ) : null}
    </div>
  );
}

const nextTile = (tiles: readonly HTMLElement[], from: HTMLElement, key: string) => {
  const index = tiles.indexOf(from);
  if (key === "ArrowLeft") return tiles[index - 1];
  if (key === "ArrowRight") return tiles[index + 1];
  const box = from.getBoundingClientRect();
  const down = key === "ArrowDown";
  const rows = tiles.filter((tile) => {
    const top = tile.getBoundingClientRect().top;
    return down ? top > box.bottom - 1 : top < box.top - 1;
  });
  if (rows.length === 0) return undefined;
  const rowTop = rows
    .map((tile) => tile.getBoundingClientRect().top)
    .reduce((best, top) => (down ? Math.min(best, top) : Math.max(best, top)));
  const middle = box.left + box.width / 2;
  return rows
    .filter((tile) => tile.getBoundingClientRect().top === rowTop)
    .reduce((best, tile) => {
      const distance = (each: HTMLElement) => {
        const rect = each.getBoundingClientRect();
        return Math.abs(rect.left + rect.width / 2 - middle);
      };
      return distance(tile) < distance(best) ? tile : best;
    });
};

export function SlideLayoutPicker({
  themeId,
  onPick,
  onTheme,
  onClose,
  title = "New slide",
  themes = true,
}: {
  themeId: string | undefined;
  onPick: (body: string) => void;
  onTheme?: (themeId: string) => void;
  onClose: () => void;
  title?: string;
  /** Offers the themes too; off where the slide keeps the deck's. */
  themes?: boolean;
}) {
  const [chosenTheme, setChosenTheme] = useState<string>();
  const [active, setActive] = useState(SLIDE_LAYOUTS[0]!.id);
  const deckTheme = slideThemeFor(themeId);
  const shownTheme = chosenTheme ?? deckTheme?.id ?? SLIDE_THEMES[0]!.id;
  const offered =
    deckTheme === undefined || SLIDE_THEMES.includes(deckTheme)
      ? SLIDE_THEMES
      : [...SLIDE_THEMES, deckTheme];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (!event.key.startsWith("Arrow")) return;
    const from = event.target;
    if (!(from instanceof HTMLElement) || !from.dataset.layout) return;
    const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-layout]")];
    const to = nextTile(tiles, from, event.key);
    event.preventDefault();
    if (!to) return;
    to.focus();
    to.scrollIntoView({ block: "nearest" });
    setActive(to.dataset.layout!);
  };

  return (
    <div
      role="dialog"
      aria-label={title}
      className="flex max-h-full w-[632px] max-w-full flex-col overflow-hidden rounded-xl border border-board-hairline bg-popover text-popover-foreground shadow-board"
      onKeyDown={onKeyDown}
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="font-medium text-sm">{title}</h2>
        <Button aria-label="Close" size="icon-sm" variant="ghost" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      {themes ? (
        <div className="border-b px-4 py-3">
          <p className="mb-2 text-muted-foreground text-xs">Theme</p>
          <ToggleGroup
            aria-label="Theme"
            className="flex-wrap"
            size="sm"
            value={[shownTheme]}
            variant="pill"
            onValueChange={(value) => {
              const next = value[0];
              if (typeof next !== "string") return;
              setChosenTheme(next);
              onTheme?.(next);
            }}
          >
            {offered.map((theme) => (
              <ToggleGroupItem key={theme.id} value={theme.id}>
                <span
                  aria-hidden
                  className="grid size-4 place-items-center rounded-full border border-foreground/30"
                  style={{ background: theme.variables["--tj-bg"] }}
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ background: theme.variables["--tj-accent"] }}
                  />
                </span>
                {theme.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {GROUPS.map(({ group, layouts }) => (
          <section key={group} aria-label={group}>
            <h3 className="pt-4 pb-2 font-medium text-muted-foreground text-xs">{group}</h3>
            <div className="grid grid-cols-[repeat(3,192px)] gap-3 max-md:grid-cols-[repeat(auto-fill,192px)]">
              {layouts.map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  autoFocus={layout.id === SLIDE_LAYOUTS[0]!.id}
                  className="group flex flex-col gap-1.5 rounded-lg text-left outline-none"
                  data-layout={layout.id}
                  tabIndex={layout.id === active ? 0 : -1}
                  onClick={() => onPick(layout.make(shownTheme, "plain"))}
                  onFocus={() => setActive(layout.id)}
                >
                  <span className="relative block overflow-hidden rounded-md after:pointer-events-none after:absolute after:inset-0 after:rounded-md after:ring-1 after:ring-foreground/10 after:ring-inset group-hover:after:ring-foreground/24 group-focus-visible:after:ring-2 group-focus-visible:after:ring-primary">
                    <LayoutThumb layout={layout} themeId={shownTheme} />
                  </span>
                  <span className="text-xs">{layout.name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
