import * as Schema from "effect/Schema";
import {
  AppWindowIcon,
  LocateFixedIcon,
  PanelRightCloseIcon,
  PresentationIcon,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";

import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  BOARD_CODE_ARTIFACT_MIN_WIDTH,
  BOARD_CODE_ARTIFACT_TABS,
  type BoardCodeArtifact,
  boardCodeArtifactMaxWidth,
  boardCodeArtifactName,
} from "./boardCode.logic";

/** An artifact as the switcher names it: a deck as slides, with how many; else a page. */
function ArtifactChoice({ artifact }: { readonly artifact: BoardCodeArtifact }) {
  const name = boardCodeArtifactName(artifact);
  const Icon = artifact.deck === undefined ? AppWindowIcon : PresentationIcon;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Icon aria-hidden className="size-3.5 shrink-0 opacity-70" />
      <span className="max-w-32 truncate">{name}</span>
      {artifact.deck === undefined ? null : (
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {artifact.deck.slides.length}
        </span>
      )}
    </span>
  );
}

const Picks = Schema.Record(Schema.String, Schema.String);
const NO_PICKS: Readonly<Record<string, string>> = {};

/** The artifact this person picked to see beside each agent, by its box, kept in this browser. */
export function useBoardCodeArtifactPicks() {
  const [picks, setPicks] = useLocalStorage("tinkjam:code-artifacts:v1", NO_PICKS, Picks);
  const pick = (boxId: string, artifactId: string) =>
    setPicks((current) => ({ ...current, [boxId]: artifactId }));
  return [picks, pick] as const;
}

/** Whether this person put the artifact pane away, kept in this browser. */
export const useBoardCodeArtifactHidden = () =>
  useLocalStorage("tinkjam:code-artifact-hidden:v1", false, Schema.Boolean);

const ARTIFACT_DEFAULT_WIDTH = 520;

/**
 * The artifact an agent is connected to, beside its conversation: which one when it has several,
 * what its replies rewrite, and the artifact itself as its card shows it. In a narrow window it
 * takes the conversation's place.
 */
export function BoardCodeArtifactPane({
  artifacts,
  shown,
  onPick,
  line,
  tools,
  full,
  onShowOnBoard,
  onHide,
  children,
}: {
  readonly artifacts: ReadonlyArray<BoardCodeArtifact>;
  readonly shown: BoardCodeArtifact;
  readonly onPick: (artifact: BoardCodeArtifact) => void;
  /** What the agent's replies rewrite, in words; null where that is not this person's to know. */
  readonly line: string | null;
  /** The artifact has actions of its own, which sit over it. */
  readonly tools: boolean;
  /** A narrow window opened it over the conversation. */
  readonly full: boolean;
  readonly onShowOnBoard: () => void;
  readonly onHide: () => void;
  readonly children: ReactNode;
}) {
  // Only the cap is kept, so a window resized frame by frame redraws this pane, not the artifact.
  const [maxWidth, setMaxWidth] = useState(1200);
  const { width, setWidth, handlers } = useResizableWidth({
    storageKey: "tinkjam:code-artifact-width:v1",
    defaultWidth: ARTIFACT_DEFAULT_WIDTH,
    minWidth: BOARD_CODE_ARTIFACT_MIN_WIDTH,
    maxWidth,
    edge: "left",
  });
  const observeRow = (pane: HTMLElement | null) => {
    const row = pane?.parentElement;
    if (row == null) return;
    const measure = () => setMaxWidth(boardCodeArtifactMaxWidth(row.clientWidth));
    measure();
    return observeResize(row, measure);
  };
  const pickId = (id: string | null | undefined) => {
    const next = artifacts.find((artifact) => artifact.id === id);
    if (next !== undefined && next.id !== shown.id) onPick(next);
  };
  const tabs = artifacts.length <= BOARD_CODE_ARTIFACT_TABS;
  return (
    <aside
      ref={observeRow}
      aria-label="Artifact"
      data-code-artifact={shown.id}
      className={cn(
        "@container/artifact relative flex min-h-0 max-w-[max(50%,calc(100%-20rem))] shrink-0 flex-col border-s border-board-hairline bg-card text-card-foreground",
        "@max-xl/board:w-full! @max-xl/board:max-w-none @max-xl/board:border-s-0",
        !full && "@max-xl/board:hidden",
      )}
      style={
        {
          [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
          width: `var(${RESIZABLE_WIDTH_PROPERTY})`,
        } as CSSProperties
      }
    >
      <RightPanelResizeHandle
        handlers={handlers}
        label="Resize the artifact"
        className="@max-xl/board:hidden"
        onDoubleClick={() => setWidth(ARTIFACT_DEFAULT_WIDTH)}
      />
      <header className="flex min-h-11 shrink-0 items-center gap-1.5 border-b border-board-hairline px-3 py-1.5">
        <div className="flex min-w-0 flex-1 items-center">
          {artifacts.length === 1 ? (
            <h3 className="truncate text-ui-sm font-semibold">{boardCodeArtifactName(shown)}</h3>
          ) : (
            <>
              {/* Their names side by side while few and the pane has the room; else a menu. */}
              {tabs ? (
                <div className="flex min-w-0 @max-md/artifact:hidden">
                  <ToggleGroup
                    aria-label="Artifact shown"
                    value={[shown.id]}
                    onValueChange={(next) => pickId(next[0])}
                  >
                    {artifacts.map((artifact) => (
                      <Toggle key={artifact.id} value={artifact.id}>
                        <ArtifactChoice artifact={artifact} />
                      </Toggle>
                    ))}
                  </ToggleGroup>
                </div>
              ) : null}
              <div className={cn("min-w-0 flex-1", tabs && "hidden @max-md/artifact:block")}>
                <Select value={shown.id} onValueChange={pickId}>
                  <SelectTrigger size="xs" aria-label="Artifact shown">
                    <SelectValue>
                      <ArtifactChoice artifact={shown} />
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup align="start" alignItemWithTrigger={false}>
                    {artifacts.map((artifact) => (
                      <SelectItem key={artifact.id} value={artifact.id}>
                        <ArtifactChoice artifact={artifact} />
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            </>
          )}
        </div>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Go to it on the board"
                onClick={onShowOnBoard}
              />
            }
          >
            <LocateFixedIcon />
          </TooltipTrigger>
          <TooltipPopup side="bottom">Go to it on the board</TooltipPopup>
        </Tooltip>
        <span className="flex @max-xl/board:hidden">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Hide the artifact"
                  onClick={onHide}
                />
              }
            >
              <PanelRightCloseIcon />
            </TooltipTrigger>
            <TooltipPopup side="bottom">Hide the artifact</TooltipPopup>
          </Tooltip>
        </span>
      </header>
      {line === null ? null : (
        <p
          data-code-artifact-line
          className="shrink-0 truncate border-b border-board-hairline px-3 py-1.5 text-xs text-muted-foreground"
        >
          {line}
        </p>
      )}
      {/* The artifact's own actions float over what holds it, as over its card: room for them. */}
      <div className={cn("flex min-h-0 flex-1 flex-col", tools && "pt-11")}>
        <div
          key={shown.id}
          data-board-selected=""
          className="group/item relative flex min-h-0 flex-1 flex-col"
        >
          {children}
        </div>
      </div>
    </aside>
  );
}
