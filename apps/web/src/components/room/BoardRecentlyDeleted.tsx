import {
  CLOUD_DELETED_CARDS_DAYS,
  type CloudDeletedGroup,
  type CloudDeletedRestoreResult,
} from "@t3tools/contracts";
import { type ReactNode, useState } from "react";

import { boardTimeLabel } from "../boards/boardsHome.logic";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import {
  type BoardDeletedCards,
  deletedGroupTitle,
  deletedKindName,
} from "./boardRecentlyDeleted.logic";

type Listed =
  | { readonly state: "loading" }
  | { readonly state: "ready"; readonly groups: ReadonlyArray<CloudDeletedGroup> }
  | { readonly state: "problem"; readonly problem: string };

/** Cards a group shows before "Show more". */
const GROUP_PREVIEW = 4;

/**
 * Recently deleted: the cards deleted from this board lately, newest first, grouped by who
 * deleted them and when, each group or card restored where it was. `open` reads the list again
 * and shows it; absent where the board keeps no deleted cards.
 */
export function useBoardRecentlyDeleted({
  source,
  viewer,
  onRestored,
  finalFocus,
}: {
  readonly source: BoardDeletedCards | undefined;
  readonly viewer: string | null;
  readonly onRestored: (result: CloudDeletedRestoreResult) => void;
  readonly finalFocus?: () => HTMLElement | null;
}): { readonly open: (() => void) | undefined; readonly panel: ReactNode } {
  const [shown, setShown] = useState(false);
  const [listed, setListed] = useState<Listed>({ state: "loading" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  // When the list was read, so "5 minutes ago" stays put while it is open.
  const [now, setNow] = useState(() => Date.now());

  if (source === undefined) return { open: undefined, panel: null };
  const load = async () => {
    setListed({ state: "loading" });
    const answer = await source.list();
    setNow(Date.now());
    setListed(
      "value" in answer
        ? { state: "ready", groups: answer.value.groups }
        : { state: "problem", problem: answer.problem },
    );
  };
  const open = () => {
    setShown(true);
    setProblem(null);
    setExpanded(new Set());
    void load();
  };
  const restore = async (group: string, cards?: ReadonlyArray<string>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const answer = await source.restore(group, cards);
    setBusy(false);
    if ("problem" in answer) {
      setProblem(answer.problem);
      return;
    }
    onRestored(answer.value);
    setShown(false);
  };

  const panel = (
    <Sheet open={shown} onOpenChange={setShown}>
      <SheetPopup side="right" finalFocus={finalFocus} data-board-recently-deleted>
        <SheetHeader>
          <SheetTitle>Recently deleted</SheetTitle>
          <SheetDescription>
            {`Cards deleted from this board in the last ${CLOUD_DELETED_CARDS_DAYS} days. Restore puts them back where they were.`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-6">
          {problem === null ? null : (
            <p role="alert" className="text-ui-sm text-destructive-foreground">
              {problem}
            </p>
          )}
          {listed.state === "loading" ? (
            <p className="text-ui-sm text-muted-foreground">Loading deleted cards…</p>
          ) : listed.state === "problem" ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-ui-sm text-muted-foreground">{listed.problem}</p>
              <Button size="sm" variant="outline" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          ) : listed.groups.length === 0 ? (
            <p className="text-ui-sm text-muted-foreground">No deleted cards.</p>
          ) : (
            listed.groups.map((group) => {
              const title = deletedGroupTitle(group, viewer);
              const all = expanded.has(group.id);
              const cards = all ? group.cards : group.cards.slice(0, GROUP_PREVIEW);
              const more = group.cards.length - cards.length;
              return (
                <section
                  key={group.id}
                  aria-label={title}
                  className="flex flex-col gap-2"
                  data-deleted-group={group.id}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col">
                      <p className="truncate text-ui-sm font-medium">{title}</p>
                      <p className="text-xs text-muted-foreground">
                        {boardTimeLabel(group.at, now)}
                      </p>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void restore(group.id)}
                    >
                      {group.cards.length === 1 ? "Restore" : "Restore all"}
                    </Button>
                  </div>
                  <ul className="flex flex-col gap-1">
                    {cards.map((card) => {
                      const kind = deletedKindName(card.kind);
                      const label = card.label || `Untitled ${kind.toLowerCase()}`;
                      return (
                        <li key={card.id} className="flex items-center gap-2">
                          <Badge variant="neutral" size="sm">
                            {kind}
                          </Badge>
                          <span className="min-w-0 flex-1 truncate text-ui-sm">{label}</span>
                          {group.cards.length === 1 ? null : (
                            <Button
                              size="xs"
                              variant="ghost"
                              disabled={busy}
                              aria-label={`Restore ${label}`}
                              onClick={() => void restore(group.id, [card.id])}
                            >
                              Restore
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {more === 0 ? null : (
                    <div>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setExpanded((shown) => new Set(shown).add(group.id))}
                      >
                        {`Show ${more} more`}
                      </Button>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </SheetPopup>
    </Sheet>
  );
  return { open, panel };
}
