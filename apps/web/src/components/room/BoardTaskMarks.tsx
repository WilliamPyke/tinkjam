import type { RoomBoardAssignee, RoomTaskPriority } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PersonFace } from "./BoardFaces";
import { BOARD_PLAN_PRIORITIES, boardPlanDue } from "./boardPlan.logic";

/** How many of a priority's three bars are filled. Urgent fills all three, in red. */
const PRIORITY_BARS: Readonly<Record<RoomTaskPriority, number>> = {
  urgent: 3,
  high: 3,
  medium: 2,
  low: 1,
};

const priorityTitle = (priority: RoomTaskPriority) =>
  BOARD_PLAN_PRIORITIES.find((one) => one.priority === priority)?.title ?? priority;

/** A task's small marks: quiet words beside a mark, red only for what is urgent or late. */
const MARK_CLASS =
  "inline-flex max-w-full shrink-0 items-center gap-1.5 truncate text-2xs leading-4";

const markTone = (alarm: boolean, paper: boolean) =>
  alarm ? "text-board-danger" : paper ? "text-paint-ink-muted" : "text-faint";

/** Three rising bars, filled up to the priority; the rest stay as faint as a hairline. */
function PriorityBars({
  priority,
  className,
  ...props
}: ComponentProps<"svg"> & { readonly priority: RoomTaskPriority }) {
  const filled = PRIORITY_BARS[priority];
  return (
    <svg
      aria-hidden
      viewBox="0 0 12 10"
      className={cn(
        "h-2.5 w-3 shrink-0",
        priority === "urgent" ? "text-board-danger" : "text-current",
        className,
      )}
      {...props}
    >
      {[4, 7, 10].map((height, index) => (
        <rect
          key={height}
          x={index * 4.5}
          y={10 - height}
          width={3}
          height={height}
          rx={1}
          fill="currentColor"
          opacity={index < filled ? 1 : 0.28}
        />
      ))}
    </svg>
  );
}

/** A task's priority: its bars and name. */
export function TaskPriorityMark({
  priority,
  done = false,
  paper = false,
}: {
  readonly priority: RoomTaskPriority;
  readonly done?: boolean;
  readonly paper?: boolean;
}) {
  const title = priorityTitle(priority);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={`Priority: ${title}`}
            className={cn(MARK_CLASS, markTone(priority === "urgent" && !done, paper))}
          />
        }
      >
        <PriorityBars priority={priority} />
        {title}
      </TooltipTrigger>
      <TooltipPopup side="top">Priority: {title}</TooltipPopup>
    </Tooltip>
  );
}

/** A task in progress, in words; the ring beside its title draws the half-filled circle. */
export function TaskProgressMark({ paper = false }: { readonly paper?: boolean }) {
  return <span className={cn(MARK_CLASS, markTone(false, paper))}>In progress</span>;
}

/** The bars a priority shows with, for menus and pickers. */
export function TaskPriorityIcon({ priority }: { readonly priority: RoomTaskPriority }) {
  return <PriorityBars priority={priority} />;
}

/** A task's due day in mono: when it is due, in red once it passed and the task is not done. */
export function TaskDueChip({
  due,
  today,
  done,
  paper = false,
  ruled = false,
}: {
  readonly due: string;
  readonly today: string;
  readonly done: boolean;
  readonly paper?: boolean;
  /** Stands after another mark, behind a hairline rule. */
  readonly ruled?: boolean;
}) {
  const { label, overdue } = boardPlanDue(due, today);
  const bareDay = !label.startsWith("Due") && !label.startsWith("Overdue");
  return (
    <span
      className={cn(
        MARK_CLASS,
        "text-3xs",
        markTone(overdue && !done, paper),
        ruled && "border-s border-board-ring-strong ps-2",
      )}
    >
      {bareDay ? <span className="sr-only">{"Due "}</span> : null}
      {label}
    </span>
  );
}

type TaskRingState = "todo" | "doing" | "done";

const RING_NAMES: Readonly<Record<TaskRingState, string>> = {
  todo: "Not started",
  doing: "In progress",
  done: "Done",
};

/** Where a task stands, drawn as a ring: empty, half filled in the accent, or a green tick. */
export function TaskStatusGlyph({
  state,
  className,
}: {
  readonly state: TaskRingState;
  readonly className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 14 14"
      data-task-ring={state}
      className={cn(
        "size-3.5 shrink-0",
        state === "done" ? "text-board-ok" : state === "doing" ? "text-primary" : "text-faint",
        className,
      )}
    >
      {state === "done" ? (
        <>
          <circle cx="7" cy="7" r="7" fill="currentColor" />
          <path
            d="M4.2 7.2 6.2 9.2 9.9 5.2"
            fill="none"
            className="stroke-card"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle cx="7" cy="7" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
          {state === "doing" ? <path d="M7 3.5a3.5 3.5 0 0 1 0 7Z" fill="currentColor" /> : null}
        </>
      )}
    </svg>
  );
}

/**
 * A task's status ring as its tick box: a press marks it done, or not done again. Named for
 * what a press does, so it reads as a checkbox; where it stands shows on hover.
 */
export function TaskStatusRing({
  state,
  label,
  disabled,
  onTick,
}: {
  readonly state: TaskRingState;
  readonly label: string;
  readonly disabled: boolean;
  readonly onTick: (done: boolean) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            role="checkbox"
            aria-checked={state === "done"}
            aria-label={label}
            disabled={disabled}
            data-slot="checkbox"
            className="relative grid size-3.5 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset enabled:cursor-pointer pointer-coarse:after:absolute pointer-coarse:after:-inset-3"
            onClick={() => onTick(state !== "done")}
          />
        }
      >
        <TaskStatusGlyph state={state} />
      </TooltipTrigger>
      <TooltipPopup side="top">{RING_NAMES[state]}</TooltipPopup>
    </Tooltip>
  );
}

/** Who a task is for: their picture, or their initial in their colour, named on hover. */
export function TaskAssigneeDot({
  assignee,
  name,
  color,
  imageUrl,
}: {
  readonly assignee: RoomBoardAssignee;
  readonly name: string;
  readonly color: string;
  readonly imageUrl: string | undefined;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={`For ${name}`}
            data-assignee={assignee.guestId ?? "owner"}
            className="flex shrink-0"
          />
        }
      >
        <PersonFace name={name} color={color} imageUrl={imageUrl} className="size-5 text-3xs" />
      </TooltipTrigger>
      <TooltipPopup side="top">For {name}</TooltipPopup>
    </Tooltip>
  );
}
