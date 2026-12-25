import type { RoomBoardAssignee, RoomTaskPriority } from "@t3tools/contracts";
import {
  CalendarIcon,
  FlameIcon,
  type LucideIcon,
  SignalHighIcon,
  SignalLowIcon,
  SignalMediumIcon,
} from "lucide-react";

import { cn } from "~/lib/utils";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PersonFace } from "./BoardFaces";
import { BOARD_PLAN_PRIORITIES, boardPlanDue } from "./boardPlan.logic";

const PRIORITY_ICON: Readonly<Record<RoomTaskPriority, LucideIcon>> = {
  urgent: FlameIcon,
  high: SignalHighIcon,
  medium: SignalMediumIcon,
  low: SignalLowIcon,
};

const priorityTitle = (priority: RoomTaskPriority) =>
  BOARD_PLAN_PRIORITIES.find((one) => one.priority === priority)?.title ?? priority;

/** Plain text for a task's marks; only an alert (urgent, overdue) on an open task takes colour. */
const markClass = (alert: boolean, paper: boolean) =>
  cn(
    "inline-flex shrink-0 items-center gap-1 text-2xs",
    alert ? "text-error-foreground" : paper ? "text-paint-ink-muted" : "text-muted-foreground",
  );

/** A task's priority: its icon and name. */
export function TaskPriorityMark({
  priority,
  done = false,
  paper = false,
}: {
  readonly priority: RoomTaskPriority;
  readonly done?: boolean;
  readonly paper?: boolean;
}) {
  const Icon = PRIORITY_ICON[priority];
  const title = priorityTitle(priority);
  return (
    <span
      aria-label={`Priority: ${title}`}
      className={markClass(priority === "urgent" && !done, paper)}
    >
      <Icon aria-hidden className="size-3" />
      {title}
    </span>
  );
}

/** A task in progress: a half-filled circle and the words, in the card's muted text. */
export function TaskProgressMark({ paper = false }: { readonly paper?: boolean }) {
  return (
    <span className={markClass(false, paper)}>
      <span
        aria-hidden
        className="size-3 shrink-0 rounded-full border-2 border-current bg-linear-to-r from-current from-50% to-transparent to-50%"
      />
      In progress
    </span>
  );
}

/** The icon a priority shows with, for menus and pickers. */
export function TaskPriorityIcon({ priority }: { readonly priority: RoomTaskPriority }) {
  const Icon = PRIORITY_ICON[priority];
  return <Icon aria-hidden />;
}

/** A task's due day: when it is due, in the error colour once it passed and the task is not done. */
export function TaskDueChip({
  due,
  today,
  done,
  paper = false,
}: {
  readonly due: string;
  readonly today: string;
  readonly done: boolean;
  readonly paper?: boolean;
}) {
  const { label, overdue } = boardPlanDue(due, today);
  const bareDay = !label.startsWith("Due") && !label.startsWith("Overdue");
  return (
    <span className={markClass(overdue && !done, paper)}>
      <CalendarIcon aria-hidden className="size-3" />
      {bareDay ? <span className="sr-only">{"Due "}</span> : null}
      {label}
    </span>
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
