import type { OwnSuggestion } from "@t3tools/contracts";
import { LightbulbIcon } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Switch } from "../ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardChip } from "./BoardChrome";
import { SUGGESTION_KIND_LABELS, suggestionsStatusLine } from "./boardSuggestions.logic";
import type { BoardSuggestions } from "./useOwnSuggestions";

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** The row in the Agents panel that turns a person's own suggestions on and off. */
export function SuggestAsIWork({ suggestions }: { readonly suggestions: BoardSuggestions }) {
  return (
    <label className="flex items-center justify-between gap-3 border-t px-1.5 pt-2.5 pb-1">
      <span className="flex min-w-0 flex-col">
        <span className="text-ui-sm font-medium">Suggest as I work</span>
        <span className="text-xs text-muted-foreground">
          Your agent reads only what you wrote on this board and suggests what to do next. It
          changes nothing, and it uses your plan.
        </span>
      </span>
      <Switch checked={suggestions.on} onCheckedChange={suggestions.setOn} data-suggest-as-i-work />
    </label>
  );
}

/**
 * A person's own suggestions, in the board's header while they have suggesting on. Nobody else
 * sees them, and nothing here reaches the board or an agent until they press a button.
 */
export function BoardSuggestionsTray({
  suggestions,
  open,
  onOpenChange,
  canAdd,
  canRun,
  onAdd,
}: {
  readonly suggestions: BoardSuggestions;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Whether this person can add a card now. */
  readonly canAdd: boolean;
  /** Whether they have an agent to hand a task to. */
  readonly canRun: boolean;
  /** Adds it to the board as their own card; with `run`, opens their prompt on that card. */
  readonly onAdd: (suggestion: OwnSuggestion, run: boolean) => void;
}) {
  if (!suggestions.on) return null;
  const count = suggestions.items.length;
  const line = suggestionsStatusLine(suggestions.status, count, clock);
  const label = count === 0 ? "Suggestions" : `Suggestions, ${count} waiting`;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={<Button size="sm" variant="outline" aria-label={label} data-suggestions />}
            />
          }
        >
          <LightbulbIcon />
          <span className="sr-only @3xl/board:not-sr-only">Suggestions</span>
          {count === 0 ? null : (
            <Badge size="sm" variant="secondary">
              {count}
            </Badge>
          )}
        </TooltipTrigger>
        <TooltipPopup side="bottom">Suggestions, only you see them</TooltipPopup>
      </Tooltip>
      <PopoverPopup
        side="bottom"
        align="end"
        sideOffset={8}
        width="lg"
        padding="compact"
        touchBackdrop
        aria-label="Suggestions"
      >
        <div className="flex max-h-[min(32rem,70dvh)] flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-1.5">
            <PopoverTitle>Suggestions</PopoverTitle>
            <span className="text-xs text-muted-foreground">Only you see these</span>
          </div>
          {line === "" ? null : (
            <p role="status" className="px-1.5 text-ui-sm text-muted-foreground">
              {line}
            </p>
          )}
          <ol className="flex min-h-0 flex-col gap-1 overflow-y-auto pb-0.5">
            {suggestions.items.map((suggestion) => (
              <li
                key={suggestion.id}
                className="flex flex-col gap-1.5 rounded-md border border-border px-2 py-2"
                data-suggestion={suggestion.id}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <BoardChip tone={suggestion.kind === "task" ? "primary" : "neutral"}>
                    {SUGGESTION_KIND_LABELS[suggestion.kind]}
                  </BoardChip>
                  <p className="min-w-0 flex-1 text-ui-sm text-foreground">{suggestion.text}</p>
                </div>
                {suggestion.why === "" ? null : (
                  <p className="text-xs text-muted-foreground">{suggestion.why}</p>
                )}
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!canAdd}
                    onClick={() => {
                      suggestions.done(suggestion.id);
                      onAdd(suggestion, false);
                    }}
                  >
                    Add
                  </Button>
                  {canRun ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={!canAdd}
                      onClick={() => {
                        suggestions.done(suggestion.id);
                        onOpenChange(false);
                        onAdd(suggestion, true);
                      }}
                    >
                      Add and run
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant="ghost-muted"
                    onClick={() => suggestions.done(suggestion.id)}
                  >
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          {count === 0 ? null : (
            <div className="flex justify-end px-1.5 pb-1">
              <Button size="xs" variant="ghost-muted" onClick={suggestions.clear}>
                Clear all
              </Button>
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
