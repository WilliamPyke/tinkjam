import { cn } from "~/lib/utils";

import { SlideAnimate, type SlideAnimateProps } from "./SlideAnimate";
import { SlideDesign, type SlideDesignProps } from "./SlideDesign";
import { SlideLayers } from "./SlideLayers";

export type SlidePanelTab = "design" | "animate";

const TABS: ReadonlyArray<{ readonly value: SlidePanelTab; readonly label: string }> = [
  { value: "design", label: "Design" },
  { value: "animate", label: "Animate" },
];

type SlidePanelProps = SlideDesignProps &
  SlideAnimateProps & {
    readonly tab: SlidePanelTab;
    readonly onTab: (tab: SlidePanelTab) => void;
    readonly onLayerSelect: (index: number, add: boolean) => void;
    readonly onLayerFlag: (flag: "lock" | "hide", index: number, on: boolean) => void;
    readonly onRename: (index: number, name: string) => void;
    readonly onRestack: (from: number, to: number) => void;
  };

/** The editor's right-hand side: Design and Animate for what is selected, and the Layers list. */
export function SlidePanel(props: SlidePanelProps) {
  const { tab, onTab, selection } = props;
  return (
    <aside
      aria-label="Slide settings"
      className="flex w-70 shrink-0 flex-col border-s border-border bg-background max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-30 max-md:max-w-[calc(100%-2rem)] max-md:shadow-lg"
      data-slide-panel
    >
      <div
        role="tablist"
        aria-label="Settings"
        className="flex h-10 shrink-0 items-end gap-4 border-b border-border px-3"
      >
        {TABS.map((one) => (
          <button
            key={one.value}
            type="button"
            role="tab"
            id={`slide-tab-${one.value}`}
            aria-selected={tab === one.value}
            aria-controls="slide-tab-panel"
            className={cn(
              "-mb-px h-9 cursor-pointer border-b-2 text-xs font-semibold outline-none focus-visible:text-foreground focus-visible:underline",
              tab === one.value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
            onClick={() => onTab(one.value)}
          >
            {one.label}
          </button>
        ))}
      </div>
      <div
        id="slide-tab-panel"
        role="tabpanel"
        aria-labelledby={`slide-tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {tab === "design" ? <SlideDesign {...props} /> : <SlideAnimate {...props} />}
      </div>
      <SlideLayers
        layers={props.layers}
        selected={selection?.inGroup === true ? [] : (selection?.indexes ?? [])}
        onSelect={props.onLayerSelect}
        onRename={props.onRename}
        onRestack={props.onRestack}
        onFlag={props.onLayerFlag}
      />
    </aside>
  );
}
