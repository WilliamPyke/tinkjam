import { cn } from "~/lib/utils";

import { boardAgentIcon } from "./agentActivity.logic";
import { type BoardAgentEntry, useAgentRuns } from "./BoardAgents";
import { boardAgentStatus, boardAgentStatusLabel, sortBoardAgents } from "./boardAgents.logic";
import { AgentFace } from "./BoardFaces";

/**
 * The board's agents on a phone, where the top bar has no room for them: one pill each, across the
 * top of the board, saying what it does now. The one that waits for this person is ringed yellow
 * and comes first. Pressing a pill goes to its agent.
 */
export function BoardAgentPills({
  entries,
  viewer,
  onShow,
}: {
  readonly entries: ReadonlyArray<BoardAgentEntry>;
  readonly viewer: string | null;
  /** Pans the board to a box and selects it. */
  readonly onShow: (boxId: string) => void;
}) {
  const runOf = useAgentRuns(entries);
  if (entries.length === 0) return null;
  const rows = sortBoardAgents(
    entries.map((entry) => {
      const run = runOf(entry);
      return {
        entry,
        run,
        activity: Math.max(entry.activity, run === undefined ? 0 : Date.parse(run.startedAt) || 0),
        status: boardAgentStatus({
          run,
          requests: entry.requests.length,
          canResolve: entry.canResolve,
          ended: entry.end?.outcome,
          answered: entry.answered,
          offline: entry.offline,
          viewer,
        }),
      };
    }),
  );
  return (
    <ul
      aria-label="Agents on the board"
      className="pointer-events-auto flex max-w-full gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:none]"
      data-board-agent-pills
    >
      {rows.map(({ entry, run, status }) => {
        const says =
          status.kind === "needs-you"
            ? "Waits for you"
            : status.kind === "working"
              ? (entry.work ?? "Working")
              : status.kind === "idle" || status.kind === "done"
                ? "Ready"
                : boardAgentStatusLabel(status, undefined, 0);
        return (
          <li key={entry.id} className="flex shrink-0">
            <button
              type="button"
              aria-label={`${entry.name}: ${says}`}
              data-agent-pill={status.kind}
              className={cn(
                "flex h-8 max-w-56 cursor-pointer items-center gap-2 rounded-full bg-card ps-1 pe-3 text-ui-sm text-card-foreground shadow-board outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                status.kind === "needs-you"
                  ? "ring-2 ring-wait"
                  : status.kind === "working"
                    ? "ring-1 ring-primary/60"
                    : "text-muted-foreground ring-1 ring-border",
              )}
              onClick={() => onShow(entry.id)}
            >
              <AgentFace
                name={entry.personName}
                color={entry.color}
                imageUrl={entry.picture}
                icon={boardAgentIcon([run?.model ?? entry.model])}
                className="size-6 text-2xs"
              />
              <span className="min-w-0 truncate">{says}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
