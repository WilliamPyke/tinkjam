import { ChevronDownIcon, PaletteIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { SLIDE_THEMES, slideThemeApplies, slideThemeFor } from "./slideTheme.logic";
import { loadSlideFontNames, SlideThemeCustomise } from "./SlideThemeCustomise";

const ThemeDot = ({ themeId }: { readonly themeId: string | undefined }) => {
  const theme = slideThemeFor(themeId);
  return (
    <span
      aria-hidden
      className="grid size-4 shrink-0 place-items-center rounded-full border border-foreground/30"
      style={{ background: theme?.variables["--tj-bg"] ?? "transparent" }}
    >
      {theme === undefined ? null : (
        <span
          className="size-2 rounded-full"
          style={{ background: theme.variables["--tj-accent"] }}
        />
      )}
    </span>
  );
};

const slidesWord = (count: number) => `${count} ${count === 1 ? "slide" : "slides"}`;

/** The deck's theme in the editor's top bar; choosing another restyles every slide that uses one. */
export function SlideThemeMenu({
  themeId,
  bodies,
  onChoose,
  onCustomise,
}: {
  readonly themeId: string | undefined;
  /** The deck's pages, read when the menu opens. */
  readonly bodies: () => ReadonlyArray<string>;
  readonly onChoose: (themeId: string) => void;
  /** Applies a customised theme; changes with the same `session` undo as one. */
  readonly onCustomise?: ((themeId: string, session: string) => void) | undefined;
}) {
  const [counts, setCounts] = useState<{ themed: number; own: number } | null>(null);
  const [customising, setCustomising] = useState(false);
  const current = slideThemeFor(themeId);
  const name = current?.name ?? "No theme";
  const offered =
    current === undefined || SLIDE_THEMES.includes(current)
      ? SLIDE_THEMES
      : [...SLIDE_THEMES, current];
  const themed = counts?.themed ?? 0;
  const own = counts?.own ?? 0;
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) {
          setCustomising(false);
          return;
        }
        const pages = bodies();
        const applies = pages.filter(slideThemeApplies).length;
        setCounts({ themed: applies, own: pages.length - applies });
      }}
    >
      <PopoverTrigger
        render={<Button size="sm" variant="ghost" aria-label={`Theme: ${name}`} data-slide-theme />}
      >
        <ThemeDot themeId={themeId} />
        <span className="max-2xl:hidden">{name}</span>
        <ChevronDownIcon />
      </PopoverTrigger>
      <PopoverPopup padding="compact" align="end" width="md">
        {customising && onCustomise !== undefined ? (
          <SlideThemeCustomise
            themeId={themeId}
            onApply={onCustomise}
            onBack={() => setCustomising(false)}
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            <p className="text-xs font-medium">Theme</p>
            <ToggleGroup
              aria-label="Theme"
              className="flex-wrap"
              size="sm"
              variant="pill"
              disabled={themed === 0}
              value={themeId === undefined ? [] : [themeId]}
              onValueChange={(value) => {
                const next = value[0];
                if (typeof next === "string" && next !== themeId) onChoose(next);
              }}
            >
              {offered.map((theme) => (
                <ToggleGroupItem key={theme.id} value={theme.id}>
                  <ThemeDot themeId={theme.id} />
                  {theme.name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-xs text-muted-foreground" data-slide-theme-reach>
              {themed === 0
                ? "These slides keep their own look, so a theme does not change them. Slides added from a layout use one."
                : own === 0
                  ? `Changes the look of all ${slidesWord(themed)}.`
                  : `Changes the look of ${slidesWord(themed)}. ${slidesWord(own)} ${own === 1 ? "keeps its" : "keep their"} own look.`}
            </p>
            {onCustomise === undefined || themed === 0 ? null : (
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  loadSlideFontNames();
                  setCustomising(true);
                }}
                data-slide-theme-customise
              >
                <PaletteIcon />
                Customise colours and fonts
              </Button>
            )}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
