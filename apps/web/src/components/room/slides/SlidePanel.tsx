import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { SlideAnimate, type SlideAnimateProps } from "./SlideAnimate";
import { SlideDesign, type SlideDesignProps } from "./SlideDesign";
import { SlideLayers } from "./SlideLayers";

export type SlidePanelTab = "design" | "animate" | "comments" | "agent";

const TABS: ReadonlyArray<{
  readonly value: SlidePanelTab;
  readonly label: string;
  readonly count?: number;
  readonly mark?: ReactNode;
}> = [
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
    /** The Comments tab, with the deck's open comments counted on its label. */
    readonly comments?: { readonly open: number; readonly content: ReactNode } | undefined;
    /** The Agent tab, marked on its label while one of this person's agents waits on them. */
    readonly agent?: { readonly mark: ReactNode; readonly content: ReactNode } | undefined;
  };

/** The editor's right-hand side: Design and Animate for what is selected, and the Layers list. */
export function SlidePanel(props: SlidePanelProps) {
  const { tab, onTab, selection, comments, agent } = props;
  const tabs = [
    ...TABS,
    ...(comments === undefined
      ? []
      : [{ value: "comments" as const, label: "Comments", count: comments.open }]),
    ...(agent === undefined ? [] : [{ value: "agent" as const, label: "Agent", mark: agent.mark }]),
  ];
  const shown =
    (tab === "comments" && comments === undefined) || (tab === "agent" && agent === undefined)
      ? "design"
      : tab;
  return (
    <aside
      aria-label="Slide settings"
      className="flex w-90 shrink-0 flex-col border-s border-border bg-background max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-30 max-md:max-w-[calc(100%-2rem)] max-md:shadow-board"
      data-slide-panel
    >
      <div className="shrink-0 px-3 pt-2.5 pb-2">
        <div
          role="tablist"
          aria-label="Settings"
          className="flex gap-0.5 rounded-lg bg-sunken p-0.5 ring-1 ring-border ring-inset"
        >
          {tabs.map((one) => (
            <button
              key={one.value}
              type="button"
              role="tab"
              id={`slide-tab-${one.value}`}
              aria-selected={shown === one.value}
              aria-controls="slide-tab-panel"
              className={cn(
                "flex h-6 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.25 rounded-md px-1 text-xs whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                shown === one.value
                  ? "bg-raised font-medium text-foreground ring-1 ring-board-ring-strong"
                  : "text-faint hover:text-foreground",
              )}
              onClick={() => onTab(one.value)}
            >
              {one.label}
              {one.count === undefined || one.count === 0 ? null : (
                <span className="font-mono text-2xs font-normal tabular-nums">{one.count}</span>
              )}
              {one.mark}
            </button>
          ))}
        </div>
      </div>
      <div
        id="slide-tab-panel"
        role="tabpanel"
        aria-labelledby={`slide-tab-${shown}`}
        className="min-h-0 flex-[1_1_auto] overflow-y-auto"
      >
        {shown === "comments" ? (
          comments?.content
        ) : shown === "agent" ? (
          agent?.content
        ) : shown === "design" ? (
          <SlideDesign {...props} />
        ) : (
          <SlideAnimate {...props} />
        )}
      </div>
      {shown === "comments" || shown === "agent" ? null : (
        <SlideLayers
          layers={props.layers}
          selected={selection?.inGroup === true ? [] : (selection?.indexes ?? [])}
          onSelect={props.onLayerSelect}
          onRename={props.onRename}
          onRestack={props.onRestack}
          onFlag={props.onLayerFlag}
        />
      )}
    </aside>
  );
}
