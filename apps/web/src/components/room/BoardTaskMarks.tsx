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

const PRIORITY_LOOK: Readonly<
  Record<RoomTaskPriority, { readonly icon: LucideIcon; readonly urgent: boolean }>
> = {
  urgent: { icon: FlameIcon, urgent: true },
  high: { icon: SignalHighIcon, urgent: false },
  medium: { icon: SignalMediumIcon, urgent: false },
  low: { icon: SignalLowIcon, urgent: false },
};

const priorityTitle = (priority: RoomTaskPriority) =>
  BOARD_PLAN_PRIORITIES.find((one) => one.priority === priority)?.title ?? priority;

/** A task's small marks: quiet words beside an icon, red only for what is urgent or late. */
const MARK_CLASS = "inline-flex max-w-full shrink-0 items-center gap-1 truncate text-2xs leading-4";

const markTone = (alarm: boolean, paper: boolean) =>
  alarm
    ? "font-medium text-board-danger"
    : paper
      ? "text-paint-ink-muted"
      : "text-muted-foreground";

/** A task's priority as a small marker: its icon, with its name unless `iconOnly`. */
export function TaskPriorityMark({
  priority,
  iconOnly = false,
  paper = false,
}: {
  readonly priority: RoomTaskPriority;
  readonly iconOnly?: boolean;
  readonly paper?: boolean;
}) {
  const { icon: Icon, urgent } = PRIORITY_LOOK[priority];
  const title = priorityTitle(priority);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={`Priority: ${title}`}
            className={cn(MARK_CLASS, markTone(urgent, paper))}
          />
        }
      >
        <Icon aria-hidden className="size-3" />
        {iconOnly ? null : title}
      </TooltipTrigger>
      <TooltipPopup side="top">Priority: {title}</TooltipPopup>
    </Tooltip>
  );
}

/** The icon a priority shows with, for menus and pickers. */
export function TaskPriorityIcon({ priority }: { readonly priority: RoomTaskPriority }) {
  const { icon: Icon } = PRIORITY_LOOK[priority];
  return <Icon aria-hidden />;
}

/** A task's due day: when it is due, in red once it passed and the task is not done. */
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
    <span className={cn(MARK_CLASS, "font-mono", markTone(overdue && !done, paper))}>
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
