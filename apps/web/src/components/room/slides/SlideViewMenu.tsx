import { RulerIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Switch } from "../../ui/switch";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { Tip } from "./SlideFields";

/** What this person shows over the slide while editing; kept on this computer only. */
export interface SlideView {
  readonly rulers: boolean;
  /** The grid's step in slide pixels; 0 for none. */
  readonly grid: number;
  readonly margins: boolean;
}

const VIEW_KEY = "tinkjam:slide-view";
const GRIDS = [20, 40, 80] as const;
const PLAIN: SlideView = { rulers: false, grid: 0, margins: false };

const readView = (): SlideView => {
  try {
    const said: unknown = JSON.parse(window.localStorage.getItem(VIEW_KEY) ?? "null");
    if (typeof said !== "object" || said === null) return PLAIN;
    const { rulers, grid, margins } = { ...said } as Record<string, unknown>;
    return {
      rulers: rulers === true,
      grid: GRIDS.find((step) => step === grid) ?? 0,
      margins: margins === true,
    };
  } catch {
    return PLAIN;
  }
};

/** The view settings, remembered on this computer. */
export function useSlideView() {
  const [view, setView] = useState(readView);
  const change = (next: Partial<SlideView>) => {
    const done = { ...view, ...next };
    setView(done);
    try {
      window.localStorage.setItem(VIEW_KEY, JSON.stringify(done));
    } catch {
      // Remembering is a convenience.
    }
  };
  return [view, change] as const;
}

/** The canvas's View settings: rulers and guides, a grid to snap to, and the safe margins. */
export function SlideViewMenu({
  view,
  onChange,
}: {
  readonly view: SlideView;
  readonly onChange: (next: Partial<SlideView>) => void;
}) {
  return (
    <Popover>
      <Tip label="View" side="top">
        <PopoverTrigger render={<Button size="icon-xs" variant="ghost" aria-label="View" />}>
          <RulerIcon />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact" side="top" align="end">
        <div className="flex w-56 flex-col gap-3 text-xs">
          <label className="flex items-center justify-between gap-2">
            <span>
              Rulers and guides <span className="text-muted-foreground">Shift+R</span>
            </span>
            <Switch
              size="sm"
              checked={view.rulers}
              onCheckedChange={(rulers) => onChange({ rulers })}
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span>
              Grid to snap to <span className="text-muted-foreground">Ctrl+'</span>
            </span>
            <ToggleGroup
              aria-label="Grid"
              value={[String(view.grid)]}
              onValueChange={(value) => {
                const grid = Number(value[0]);
                if (grid === 0 || GRIDS.some((step) => step === grid)) onChange({ grid });
              }}
            >
              <ToggleGroupItem value="0">Off</ToggleGroupItem>
              {GRIDS.map((step) => (
                <ToggleGroupItem key={step} value={String(step)} aria-label={`Grid of ${step}`}>
                  {step}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <label className="flex items-center justify-between gap-2">
            Safe margins
            <Switch
              size="sm"
              checked={view.margins}
              onCheckedChange={(margins) => onChange({ margins })}
            />
          </label>
          <p className="text-muted-foreground">
            Drag from a ruler onto the slide to add a guide. Drag a guide off the slide to remove
            it.
          </p>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
