import {
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomBoardAssignee,
  type RoomBoardMention,
  type RoomBoardNote,
  type RoomTaskPriority,
  type RoomTaskStatus,
  type ThreadGuest,
} from "@t3tools/contracts";
import { roomMentionsIn, roomTaskStatus } from "@t3tools/shared/roomBoard";
import {
  AppWindowIcon,
  ArrowDownIcon,
  ArrowDownWideNarrowIcon,
  ArrowUpIcon,
  BotIcon,
  BotMessageSquareIcon,
  EllipsisIcon,
  LinkIcon,
  ListIcon,
  LocateFixedIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  ShapesIcon,
  SquareKanbanIcon,
  StickyNoteIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import {
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { Input } from "../ui/input";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Toggle } from "../ui/toggle";
import { Toggle as GroupToggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardChip } from "./BoardChrome";
import { PersonFace } from "./BoardFaces";
import { useMentionPicker } from "./BoardMentions";
import {
  BOARD_PLAN_COLUMNS,
  BOARD_PLAN_PRIORITIES,
  BOARD_VIEW_PARAM,
  type BoardPlanAttached,
  type BoardPlanColumns,
  type BoardPlanFilter,
  type BoardPlanSort,
  type BoardViewMode,
  NO_PLAN_FILTER,
  boardPlanAttachedLine,
  boardPlanIndexAmong,
  boardPlanPick,
  boardPlanShows,
  boardPlanSorted,
  boardPlanToday,
  boardViewModeOf,
  isPlanFiltered,
} from "./boardPlan.logic";
import {
  TaskAssigneeDot,
  TaskDueChip,
  TaskPriorityIcon,
  TaskPriorityMark,
  TaskStatusGlyph,
} from "./BoardTaskMarks";
import { BoardProgressLine } from "./RoomBoardArtifact";
import { WhyNot } from "./RoomBoardWhy";
import {
  type BoardPeople,
  boardAgentName,
  boardCursorColor,
  boardPersonName,
  boardPersonPicture,
} from "./roomBoard.logic";
import { useBoxProgress } from "./roomBoardLive";
import { BoxStateEdge } from "./RoomBoardThreadBox";

/**
 * Which view a board shows, kept in the URL: as the host keeps it when it hands one down, else in
 * this page's own address.
 */
export function useBoardViewMode(
  view: BoardViewMode | undefined,
  onView: ((view: BoardViewMode) => void) | undefined,
): readonly [BoardViewMode, (view: BoardViewMode) => void] {
  const [own, setOwn] = useState<BoardViewMode>(() =>
    boardViewModeOf(new URLSearchParams(window.location.search).get(BOARD_VIEW_PARAM)),
  );
  const pick = useStableCallback((next: BoardViewMode) => {
    if (onView !== undefined) return onView(next);
    setOwn(next);
    const url = new URL(window.location.href);
    if (next === "board") url.searchParams.delete(BOARD_VIEW_PARAM);
    else url.searchParams.set(BOARD_VIEW_PARAM, next);
    window.history.replaceState(window.history.state, "", url);
  });
  return [view ?? own, pick];
}

const VIEWS: ReadonlyArray<{
  readonly view: BoardViewMode;
  readonly title: string;
  readonly icon: ReactNode;
}> = [
  { view: "board", title: "Board", icon: <ShapesIcon /> },
  { view: "plan", title: "Plan", icon: <SquareKanbanIcon /> },
  { view: "list", title: "List", icon: <ListIcon /> },
  { view: "code", title: "Chats", icon: <BotMessageSquareIcon /> },
];

/**
 * Board | Plan | List | Chats, in the board's header. Below 60rem the views are icons alone, each
 * named in its tooltip (`compact`), so the header keeps room for the people and Share.
 */
export function BoardViewSwitch({
  view,
  onView,
  compact,
}: {
  readonly view: BoardViewMode;
  readonly onView: (view: BoardViewMode) => void;
  readonly compact: boolean;
}) {
  return (
    <ToggleGroup
      role="radiogroup"
      aria-label="View"
      value={[view]}
      onValueChange={(next) => {
        const picked = next[0];
        const found = VIEWS.find((one) => one.view === picked);
        if (found !== undefined) onView(found.view);
      }}
    >
      {VIEWS.map((one) => (
        <Tooltip key={one.view} disabled={!compact}>
          <TooltipTrigger
            delay={200}
            render={
              <GroupToggle
                value={one.view}
                role="radio"
                aria-checked={view === one.view}
                aria-pressed={undefined}
                tabIndex={view === one.view ? 0 : -1}
                aria-label={one.title}
              />
            }
          >
            {one.icon}
            <span className="@max-[60rem]/board:hidden">{one.title}</span>
          </TooltipTrigger>
          <TooltipPopup side="bottom">{one.title}</TooltipPopup>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}

/** A thread box a task runs in, or has a line to, as its Plan card names it. */
export interface BoardPlanBox {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

interface PlanTaskActions {
  readonly onShow: () => void;
  readonly onRun: (() => void) | undefined;
  readonly onTake: (() => void) | undefined;
  readonly onDelete: (() => void) | undefined;
}

const SLOP = 5;
const TOUCH_HOLD_MS = 300;
const EDGE_SCROLL = 48;
const MANUAL_SORTS: Readonly<Record<RoomTaskStatus, BoardPlanSort>> = {
  todo: "manual",
  doing: "manual",
  done: "manual",
};
const NO_PICKS: ReadonlySet<string> = new Set();
const PLAN_LIST_GROUPS: ReadonlyArray<RoomTaskStatus> = ["doing", "todo", "done"];
const SORTS: ReadonlyArray<{ readonly sort: BoardPlanSort; readonly title: string }> = [
  { sort: "manual", title: "As ordered" },
  { sort: "priority", title: "Priority" },
  { sort: "due", title: "Due date" },
];

const isPicking = (event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) =>
  event.shiftKey || event.ctrlKey || event.metaKey;

const planTaskButton = (id: string) =>
  document.querySelector<HTMLElement>(`[data-plan-card="${CSS.escape(id)}"] > button`);

const planActionsButton = (id: string) =>
  document.querySelector<HTMLElement>(`[data-plan-card="${CSS.escape(id)}"] [data-plan-actions]`);

const planSearch = () => document.querySelector<HTMLElement>("[data-plan-search]");

/** Whether a key went to something that takes typing, or a dialog or menu that has its own keys. */
const typingIn = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(
    'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"], [role="textbox"]',
  ) !== null;

/**
 * The board's tasks as columns (To do, In progress and Done) or as one list. Each card is the task
 * on the board, so a move here is a change to it there, seen by everyone as it happens.
 */
export function BoardPlan({
  layout,
  columns,
  attachments,
  people,
  guests,
  viewer,
  ownerAssignable,
  canEdit,
  cannotAdd,
  notesMakeTasks = false,
  boxOf,
  sectionOf,
  workerOf,
  history,
  onAdd,
  onChange,
  onMove,
  onMoveAll,
  onDeleteAll,
  actionsOf,
  openTask = null,
  addStamp = 0,
}: {
  /** Each new stamp opens a new task to write in To do, as the command menu asks. */
  readonly addStamp?: number;
  /** A task to open, as an inbox item asks; each new `stamp` opens it again. */
  readonly openTask?: { readonly id: string; readonly stamp: number } | null;
  readonly layout: "columns" | "list";
  readonly columns: BoardPlanColumns;
  readonly attachments: ReadonlyMap<string, BoardPlanAttached>;
  readonly people: BoardPeople;
  readonly guests: ReadonlyArray<ThreadGuest>;
  /** Who is looking: a guest, or null for the owner. */
  readonly viewer: string | null;
  readonly ownerAssignable: boolean;
  readonly canEdit: boolean;
  /** Why no task can be added now, or null. */
  readonly cannotAdd: string | null;
  /** Notes on the board can be made tasks there, which the empty Plan says. */
  readonly notesMakeTasks?: boolean;
  readonly boxOf: (task: RoomBoardNote) => BoardPlanBox | undefined;
  /** The name of the section a task sits in on the board, if it is in one. */
  readonly sectionOf: (task: RoomBoardNote) => string | undefined;
  /** Whose agent works on the task now, on their own machine. */
  readonly workerOf: (task: RoomBoardNote) => string | undefined;
  /** The board's undo and redo, which take back moves here too. */
  readonly history: ReactNode;
  readonly onAdd: (status: RoomTaskStatus, text: string) => void;
  readonly onChange: (task: RoomBoardNote, update: (task: RoomBoardNote) => RoomBoardNote) => void;
  readonly onMove: (taskId: string, to: RoomTaskStatus, index: number) => void;
  /** Moves several tasks to the bottom of a column, together. */
  readonly onMoveAll: (taskIds: ReadonlySet<string>, to: RoomTaskStatus) => void;
  /** Deletes several tasks at once, as one step to undo. */
  readonly onDeleteAll: (taskIds: ReadonlyArray<string>) => void;
  readonly actionsOf: (task: RoomBoardNote) => PlanTaskActions;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [openedStamp, setOpenedStamp] = useState<number | null>(null);
  if (openTask !== null && openTask.stamp !== openedStamp) {
    setOpenedStamp(openTask.stamp);
    setEditing(openTask.id);
  }
  const [adding, setAdding] = useState<RoomTaskStatus | null>(null);
  const [addedStamp, setAddedStamp] = useState(addStamp);
  if (addStamp !== addedStamp) {
    setAddedStamp(addStamp);
    if (canEdit && cannotAdd === null) setAdding("todo");
  }
  const [filter, setFilter] = useState<BoardPlanFilter>(NO_PLAN_FILTER);
  const [sorts, setSorts] = useState(MANUAL_SORTS);
  const [listSort, setListSort] = useState<BoardPlanSort>("manual");
  const [pickedIds, setPicked] = useState<ReadonlySet<string>>(NO_PICKS);
  // A selection belongs to the view it was made in: the Plan's is let go of in the List.
  const [pickedIn, setPickedIn] = useState(layout);
  if (pickedIn !== layout) {
    setPickedIn(layout);
    setPicked(NO_PICKS);
  }
  // The task last clicked without Shift, where a Shift-click's range starts.
  const anchor = useRef<string | null>(null);
  const [lifted, setLifted] = useState<{ readonly id: string; readonly width: number } | null>(
    null,
  );
  const [drop, setDrop] = useState<{
    readonly status: RoomTaskStatus;
    readonly index: number;
  } | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const ghostAt = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const endDrag = useRef<(() => void) | null>(null);
  const clickBlocked = useRef(false);
  // Due labels follow the day, even in a Plan left open past midnight.
  const [today, setToday] = useState(() => boardPlanToday(new Date()));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the day changes outside React, at midnight
  useEffect(() => {
    let timer: number | undefined;
    const arm = () => {
      const now = new Date();
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(() => {
        setToday(boardPlanToday(new Date()));
        arm();
      }, midnight.getTime() - now.getTime());
    };
    arm();
    return () => window.clearTimeout(timer);
  }, []);
  const all = BOARD_PLAN_COLUMNS.flatMap(({ status }) => columns[status]);
  const columnsShown = layout === "columns" && (all.length > 0 || adding !== null);
  // Tasks someone else took off, or a filter hides, leave the picked ones.
  const picked: ReadonlySet<string> =
    pickedIds.size === 0
      ? NO_PICKS
      : new Set(
          all.flatMap((task) =>
            pickedIds.has(task.id) && boardPlanShows(task, filter) ? [task.id] : [],
          ),
        );
  const shownColumns: BoardPlanColumns = {
    todo: boardPlanSorted(
      columns.todo.filter((task) => boardPlanShows(task, filter)),
      sorts.todo,
    ),
    doing: boardPlanSorted(
      columns.doing.filter((task) => boardPlanShows(task, filter)),
      sorts.doing,
    ),
    done: boardPlanSorted(
      columns.done.filter((task) => boardPlanShows(task, filter)),
      sorts.done,
    ),
  };
  const editingTask = editing === null ? undefined : all.find((task) => task.id === editing);
  const liftedTask = lifted === null ? undefined : all.find((task) => task.id === lifted.id);
  const pickedTasks = all.filter((task) => picked.has(task.id));
  const listRows = boardPlanSorted(
    BOARD_PLAN_COLUMNS.flatMap(({ status }) =>
      columns[status].filter((task) => boardPlanShows(task, filter)),
    ),
    listSort,
  );
  // As ordered, the List is grouped by status, what is under way first; sorted, it is one list.
  const listGroups =
    listSort === "manual"
      ? PLAN_LIST_GROUPS.map((status) => ({
          status,
          tasks: boardPlanSorted(
            columns[status].filter((task) => boardPlanShows(task, filter)),
            "manual",
          ),
        }))
      : null;
  const listShown = listGroups === null ? listRows : listGroups.flatMap((group) => group.tasks);
  // The order Shift-click selects along: down each column in turn, or down the list.
  const shownOrder = (
    layout === "list" ? listShown : BOARD_PLAN_COLUMNS.flatMap(({ status }) => shownColumns[status])
  ).map((task) => task.id);
  function focusAfterDelete(taskIds: ReadonlyArray<string>) {
    const deleted = new Set(taskIds);
    const remaining = shownOrder.filter((id) => !deleted.has(id));
    const first = Math.min(
      ...taskIds.map((id) => shownOrder.indexOf(id)).filter((index) => index >= 0),
    );
    const target =
      remaining.length === 0 ? undefined : remaining[Math.min(first, remaining.length - 1)];
    window.setTimeout(() => {
      const button = target === undefined ? null : planTaskButton(target);
      (button ?? planSearch())?.focus();
    }, 0);
  }
  const actionsFor = (task: RoomBoardNote): PlanTaskActions => {
    const actions = actionsOf(task);
    const remove = actions.onDelete;
    if (remove === undefined) return actions;
    return {
      ...actions,
      onDelete: () => {
        remove();
        focusAfterDelete([task.id]);
      },
    };
  };
  const changePicked = (update: (task: RoomBoardNote) => RoomBoardNote) => {
    for (const task of pickedTasks) onChange(task, update);
  };
  // Only this person's own tasks go, or any for the owner; the rest stay selected.
  const deletePicked = () => {
    const removable = pickedTasks.filter((task) => actionsOf(task).onDelete !== undefined);
    if (removable.length === 0) return;
    const ids = removable.map((task) => task.id);
    onDeleteAll(ids);
    focusAfterDelete(ids);
    setPicked(
      new Set(pickedTasks.filter((task) => !removable.includes(task)).map((task) => task.id)),
    );
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a drag's window listeners outlive the Plan unless it ends them as it closes
  useEffect(() => () => endDrag.current?.(), []);
  const quickAdd = useStableCallback((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape" && pickedIds.size > 0 && !typingIn(event.target)) {
      setPicked(NO_PICKS);
      return;
    }
    if (
      (event.key === "Delete" || event.key === "Backspace") &&
      pickedIds.size > 0 &&
      editing === null &&
      !typingIn(event.target)
    ) {
      event.preventDefault();
      deletePicked();
      return;
    }
    const key = event.key.toLowerCase();
    // N, as on the board; C is Comment there, so it adds nothing here.
    if (key !== "n" || typingIn(event.target)) return;
    if (!canEdit || cannotAdd !== null || editing !== null) return;
    event.preventDefault();
    setAdding("todo");
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- N starts a task wherever focus rests on the page, which only the window hears
  useEffect(() => {
    window.addEventListener("keydown", quickAdd);
    return () => window.removeEventListener("keydown", quickAdd);
  }, [quickAdd]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- horizontal wheel fallback needs a non-passive browser listener to prevent vertical scrolling
  useEffect(() => {
    if (!columnsShown) return;
    const scroller = scrollerRef.current;
    if (scroller === null) return;
    const sideways = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey) return;
      if (event.deltaY === 0 || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      if (scroller.scrollWidth <= scroller.clientWidth) return;
      const list =
        event.target instanceof Element ? event.target.closest("[data-plan-list]") : null;
      if (list instanceof HTMLElement) {
        const room =
          event.deltaY > 0
            ? list.scrollHeight - list.clientHeight - list.scrollTop
            : list.scrollTop;
        if (room > 1) return;
      }
      const amount =
        event.deltaY *
        (event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? scroller.clientWidth
            : 1);
      const before = scroller.scrollLeft;
      scroller.scrollLeft += amount;
      if (scroller.scrollLeft !== before) event.preventDefault();
    };
    scroller.addEventListener("wheel", sideways, { passive: false });
    return () => scroller.removeEventListener("wheel", sideways);
  }, [columnsShown]);

  const placeGhost = (element: HTMLDivElement | null) => {
    if (element === null) return;
    const { x, y } = ghostAt.current;
    element.style.transform = `translate(${x}px, ${y}px) rotate(1.5deg)`;
  };

  const press = (event: ReactPointerEvent<HTMLElement>, task: RoomBoardNote) => {
    if (!canEdit || event.button !== 0 || endDrag.current !== null || isPicking(event)) return;
    // A press in the card's menu, drawn elsewhere on the page, still bubbles here through React.
    if (
      !(event.target instanceof Element) ||
      !event.currentTarget.contains(event.target) ||
      event.target.closest("[data-plan-no-drag]") !== null
    ) {
      return;
    }
    const pointerId = event.pointerId;
    const rect = event.currentTarget.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    const grip = { x: start.x - rect.left, y: start.y - rect.top };
    let held = event.pointerType !== "touch";
    let started = false;
    let target: { status: RoomTaskStatus; index: number } | null = null;
    const aim = (x: number, y: number) => {
      ghostAt.current = { x: x - grip.x, y: y - grip.y };
      placeGhost(ghostRef.current);
      const scroller = scrollerRef.current;
      if (scroller !== null) {
        const box = scroller.getBoundingClientRect();
        if (x < box.left + EDGE_SCROLL) scroller.scrollBy({ left: -24 });
        else if (x > box.right - EDGE_SCROLL) scroller.scrollBy({ left: 24 });
      }
      const column = document
        .elementsFromPoint(x, y)
        .find(
          (element): element is HTMLElement =>
            element instanceof HTMLElement && element.dataset.planColumn !== undefined,
        );
      const list = column?.querySelector<HTMLElement>("[data-plan-list]");
      if (list !== null && list !== undefined) {
        const box = list.getBoundingClientRect();
        if (y < box.top + EDGE_SCROLL) list.scrollBy({ top: -16 });
        else if (y > box.bottom - EDGE_SCROLL) list.scrollBy({ top: 16 });
      }
      const status = column?.dataset.planColumn;
      const next =
        status === "todo" || status === "doing" || status === "done"
          ? {
              status,
              index: [...(column?.querySelectorAll<HTMLElement>("[data-plan-card]") ?? [])].filter(
                (card) => {
                  if (card.dataset.planCard === task.id) return false;
                  const drawn = card.getBoundingClientRect();
                  return drawn.top + drawn.height / 2 < y;
                },
              ).length,
            }
          : null;
      if (next?.status !== target?.status || next?.index !== target?.index) {
        target = next;
        setDrop(next);
      }
    };
    const lift = (x: number, y: number) => {
      started = true;
      ghostAt.current = { x: x - grip.x, y: y - grip.y };
      setLifted({ id: task.id, width: rect.width });
      aim(x, y);
    };
    const timer = held
      ? null
      : setTimeout(() => {
          held = true;
          lift(start.x, start.y);
        }, TOUCH_HOLD_MS);
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return;
      if (!started) {
        if (Math.hypot(moved.clientX - start.x, moved.clientY - start.y) <= SLOP) return;
        // A finger that moves before it is held scrolls the Plan instead.
        if (!held) return end();
        lift(moved.clientX, moved.clientY);
        return;
      }
      aim(moved.clientX, moved.clientY);
    };
    const hold = (touch: TouchEvent) => {
      if (started) touch.preventDefault();
    };
    const up = (released: PointerEvent) => {
      if (released.pointerId !== pointerId) return;
      if (started) {
        // The click that ends a drag opens nothing; the browser sends it before this clears.
        clickBlocked.current = true;
        setTimeout(() => {
          clickBlocked.current = false;
        }, 0);
        if (target !== null) {
          // A sorted column keeps its own order: a task dropped there goes to the bottom.
          const index =
            sorts[target.status] === "manual"
              ? boardPlanIndexAmong(
                  columns[target.status],
                  shownColumns[target.status],
                  task.id,
                  target.index,
                )
              : columns[target.status].filter((other) => other.id !== task.id).length;
          onMove(task.id, target.status, index);
        }
      }
      end();
    };
    const key = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !started) return;
      pressed.preventDefault();
      target = null;
      end();
    };
    const end = () => {
      if (timer !== null) clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("touchmove", hold);
      endDrag.current = null;
      setLifted(null);
      setDrop(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", key, true);
    window.addEventListener("touchmove", hold, { passive: false });
    endDrag.current = end;
  };

  // Ctrl or Cmd+A selects every task shown, as on the board.
  const pickAll = useStableCallback((event: KeyboardEvent) => {
    if (
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.shiftKey ||
      event.key.toLowerCase() !== "a" ||
      !canEdit ||
      event.defaultPrevented ||
      typingIn(event.target)
    ) {
      return;
    }
    event.preventDefault();
    setPicked(new Set(shownOrder));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Ctrl+A selects the tasks wherever focus rests on the page, which only the window hears
  useEffect(() => {
    window.addEventListener("keydown", pickAll);
    return () => window.removeEventListener("keydown", pickAll);
  }, [pickAll]);
  // A click selects a task, Ctrl, Cmd or Shift adds to the selection, and a click on the task
  // selected alone, or a double-click, opens it.
  const open = (event: ReactMouseEvent, task: RoomBoardNote) => {
    if (clickBlocked.current) return;
    if (!canEdit) return setEditing(task.id);
    const next = boardPlanPick(picked, anchor.current, task.id, event, shownOrder);
    if (!event.shiftKey) anchor.current = task.id;
    setPicked(next.picked);
    if (next.open || (editing !== null && !isPicking(event))) setEditing(task.id);
  };
  const moveTo = (task: RoomBoardNote, to: RoomTaskStatus) => {
    if (picked.has(task.id) && picked.size > 1) onMoveAll(picked, to);
    else onMove(task.id, to, columns[to].filter((other) => other.id !== task.id).length);
    // In another column the task is drawn anew, so its menu cannot hand focus back to it.
    window.setTimeout(() => {
      if (document.activeElement === document.body) planActionsButton(task.id)?.focus();
    }, 0);
  };
  const cardOf = (task: RoomBoardNote) => ({
    task,
    attached: attachments.get(task.id),
    box: boxOf(task),
    section: sectionOf(task),
    worker: workerOf(task),
    people,
    guests,
    today,
  });

  const total = all.length;
  const toolbar = (
    <PlanToolbar
      history={history}
      total={total}
      shown={BOARD_PLAN_COLUMNS.reduce((sum, { status }) => sum + shownColumns[status].length, 0)}
      filter={filter}
      onFilter={setFilter}
      tasks={all}
      people={people}
      guests={guests}
      viewer={viewer}
      ownerAssignable={ownerAssignable}
      picked={picked}
      onMoveAll={(to) => onMoveAll(picked, to)}
      onPriority={(priority) =>
        changePicked(({ priority: _priority, ...rest }) =>
          priority === undefined ? rest : { ...rest, priority },
        )
      }
      onAssign={(assignee) =>
        changePicked(({ assignee: _assignee, ...rest }) =>
          assignee === undefined ? rest : { ...rest, assignee },
        )
      }
      onDelete={
        pickedTasks.some((task) => actionsOf(task).onDelete !== undefined)
          ? deletePicked
          : undefined
      }
      onClearPicked={() => setPicked(NO_PICKS)}
      trailing={
        <>
          {layout === "list" ? (
            <>
              <span className="hidden font-mono text-2xs text-faint @3xl/board:inline">
                {listSort === "manual"
                  ? "Grouped by status"
                  : listSort === "priority"
                    ? "Sorted by priority"
                    : "Sorted by due date"}
              </span>
              <SortMenu sort={listSort} onSort={setListSort} label="Sort the list" />
            </>
          ) : null}
          {canEdit && total > 0 ? (
            <WhyNot reason={cannotAdd}>
              <Button
                size="sm"
                variant="outline"
                disabled={cannotAdd !== null}
                onClick={() => setAdding("todo")}
              >
                New task
                <kbd className="font-mono text-2xs text-muted-foreground pointer-coarse:hidden">
                  N
                </kbd>
              </Button>
            </WhyNot>
          ) : null}
        </>
      }
    />
  );
  if (total === 0 && adding === null) {
    return (
      <PlanFrame toolbar={toolbar}>
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{layout === "list" ? "List the work" : "Plan the work"}</EmptyTitle>
            <EmptyDescription>
              {canEdit ? (
                layout === "list" ? (
                  <>
                    The List shows this board&apos;s tasks in one list, with who they are for and
                    when they are due. Every task you add here is a card on the board too.{" "}
                    <span className="pointer-coarse:hidden">Press C to add one.</span>
                    <span className="hidden pointer-coarse:inline">Tap + to add one.</span>
                    {notesMakeTasks ? " Or select notes on the board and choose Make tasks." : null}
                  </>
                ) : (
                  <>
                    The Plan shows this board&apos;s tasks to move through, and every task you add
                    here is a card on the board too.{" "}
                    <span className="pointer-coarse:hidden">Press C to add one.</span>
                    <span className="hidden pointer-coarse:inline">Tap + to add one.</span>
                    {notesMakeTasks ? " Or select notes on the board and choose Make tasks." : null}
                  </>
                )
              ) : layout === "list" ? (
                "The List shows this board's tasks in one list. This board has none yet."
              ) : (
                "The Plan shows this board's tasks to move through. This board has none yet."
              )}
            </EmptyDescription>
          </EmptyHeader>
          {canEdit ? (
            <>
              <Button disabled={cannotAdd !== null} onClick={() => setAdding("todo")}>
                <PlusIcon />
                Add a task
              </Button>
              {cannotAdd === null ? null : (
                <p className="text-xs text-muted-foreground">{cannotAdd}</p>
              )}
            </>
          ) : null}
        </Empty>
      </PlanFrame>
    );
  }

  const panel =
    editingTask === undefined ? null : (
      <PlanTaskPanel
        key={editingTask.id}
        task={editingTask}
        attached={attachments.get(editingTask.id)}
        box={boxOf(editingTask)}
        section={sectionOf(editingTask)}
        worker={workerOf(editingTask)}
        people={people}
        guests={guests}
        ownerAssignable={ownerAssignable}
        canEdit={canEdit}
        actions={actionsFor(editingTask)}
        onChange={onChange}
        onStatus={(status) =>
          onMove(
            editingTask.id,
            status,
            columns[status].filter((task) => task.id !== editingTask.id).length,
          )
        }
        onClose={() => {
          const id = editingTask.id;
          setEditing(null);
          window.setTimeout(() => planTaskButton(id)?.focus(), 0);
        }}
      />
    );

  if (layout === "list") {
    const rowOf = (task: RoomBoardNote) => (
      <PlanListRow
        key={task.id}
        {...cardOf(task)}
        picked={picked.has(task.id)}
        opened={editing === task.id}
        canEdit={canEdit}
        actions={actionsFor(task)}
        pickedCount={picked.has(task.id) ? picked.size : 1}
        onMoveTo={(to) => moveTo(task, to)}
        onOpen={(event) => open(event, task)}
        onDetails={() => setEditing(task.id)}
      />
    );
    return (
      <PlanFrame toolbar={toolbar} panel={panel}>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <ol aria-label="Tasks">
            {listGroups === null
              ? listShown.map(rowOf)
              : listGroups.flatMap(({ status, tasks }) =>
                  tasks.length === 0
                    ? []
                    : [
                        <li
                          key={`group:${status}`}
                          data-plan-group={status}
                          className="sticky top-0 z-10 flex h-8 items-center gap-2 border-b border-board-hairline bg-sidebar px-4 @3xl/board:px-4.5"
                        >
                          <h2 className="text-ui-sm font-medium text-foreground">
                            {BOARD_PLAN_COLUMNS.find((column) => column.status === status)?.title}
                          </h2>
                          <span className="font-mono text-2xs text-faint tabular-nums">
                            {tasks.length === columns[status].length
                              ? tasks.length
                              : `${tasks.length} of ${columns[status].length}`}
                          </span>
                        </li>,
                        ...tasks.map(rowOf),
                      ],
                )}
          </ol>
          {listShown.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
              <p className="text-ui-sm text-muted-foreground">No task matches these filters.</p>
              <Button size="sm" variant="outline" onClick={() => setFilter(NO_PLAN_FILTER)}>
                <XIcon />
                Clear filters
              </Button>
            </div>
          ) : null}
          {canEdit ? (
            <div className="px-2 pt-1">
              <PlanAdd
                status="todo"
                open={adding !== null}
                cannotAdd={cannotAdd}
                onOpen={() => setAdding("todo")}
                onClose={() => setAdding(null)}
                onAdd={(text) => onAdd("todo", text)}
              />
            </div>
          ) : null}
        </div>
      </PlanFrame>
    );
  }

  return (
    <PlanFrame toolbar={toolbar} panel={panel}>
      <div
        ref={scrollerRef}
        className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-3 pt-3 pb-3 sm:snap-none @3xl/board:gap-4 @3xl/board:px-4 @3xl/board:pt-4 @3xl/board:pb-4"
      >
        {BOARD_PLAN_COLUMNS.map(({ status, title }) => {
          const tasks = shownColumns[status];
          const column = columns[status];
          const manual = sorts[status] === "manual";
          const dropHere = drop?.status === status ? drop.index : null;
          const lineAt = manual ? dropHere : null;
          let shownAt = 0;
          return (
            <section
              key={status}
              aria-label={title}
              data-plan-column={status}
              className={cn(
                // Side by side across a wide board; a narrow one scrolls them, one at a time.
                "flex max-h-full w-[min(20rem,calc(100vw-3rem))] shrink-0 snap-center flex-col rounded-xl border border-transparent bg-board-hover @3xl/board:w-auto @3xl/board:min-w-64 @3xl/board:flex-1 @3xl/board:shrink",
                dropHere !== null && "border-primary/50",
              )}
            >
              <header className="flex items-center gap-2 px-3.5 pt-3 pb-2">
                <PlanStatusMark status={status} />
                <h2 className="text-ui-sm font-medium text-foreground">{title}</h2>
                <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                  {tasks.length === column.length
                    ? column.length
                    : `${tasks.length} of ${column.length}`}
                </span>
                <span className="ms-auto">
                  <SortMenu
                    sort={sorts[status]}
                    onSort={(sort) => setSorts((current) => ({ ...current, [status]: sort }))}
                    label={`Sort ${title}`}
                  />
                </span>
              </header>
              <ol
                data-plan-list
                className="flex min-h-0 flex-col gap-1.5 overflow-y-auto px-2 pb-1"
              >
                {tasks.map((task) => {
                  const placeholder = lifted?.id === task.id;
                  const before = !placeholder && lineAt === shownAt;
                  if (!placeholder) shownAt += 1;
                  const index = tasks.findIndex((other) => other.id === task.id);
                  return (
                    <li key={task.id} className="flex flex-col gap-2">
                      {before ? <DropLine /> : null}
                      <PlanCard
                        {...cardOf(task)}
                        canEdit={canEdit}
                        placeholder={placeholder}
                        picked={picked.has(task.id)}
                        pickedCount={picked.has(task.id) ? picked.size : 1}
                        status={status}
                        canMoveUp={manual && index > 0}
                        canMoveDown={manual && index >= 0 && index < tasks.length - 1}
                        actions={actionsFor(task)}
                        onMoveTo={(to) => moveTo(task, to)}
                        onMoveBy={(by) =>
                          onMove(
                            task.id,
                            status,
                            boardPlanIndexAmong(column, tasks, task.id, index + by),
                          )
                        }
                        onOpen={(event) => open(event, task)}
                        onDetails={() => setEditing(task.id)}
                        onPress={(event) => press(event, task)}
                      />
                    </li>
                  );
                })}
                {tasks.length === 0 ? (
                  <li className="px-2 py-6 text-center text-xs text-muted-foreground">
                    {column.length === 0 ? "No tasks here." : "No task matches these filters."}
                  </li>
                ) : null}
                {lineAt !== null && lineAt >= shownAt ? (
                  <li>
                    <DropLine />
                  </li>
                ) : null}
              </ol>
              {canEdit ? (
                <PlanAdd
                  status={status}
                  open={adding === status}
                  cannotAdd={cannotAdd}
                  onOpen={() => setAdding(status)}
                  onClose={() => setAdding((current) => (current === status ? null : current))}
                  onAdd={(text) => onAdd(status, text)}
                />
              ) : null}
            </section>
          );
        })}
      </div>
      {liftedTask === undefined || lifted === null
        ? null
        : createPortal(
            <div
              ref={(element) => {
                ghostRef.current = element;
                placeGhost(element);
              }}
              aria-hidden
              className="pointer-events-none fixed top-0 left-0 z-[140]"
              style={{ width: lifted.width }}
            >
              <PlanCardBody {...cardOf(liftedTask)} lifted />
            </div>,
            document.body,
          )}
    </PlanFrame>
  );
}

function PlanFrame({
  toolbar,
  panel = null,
  children,
}: {
  readonly toolbar: ReactNode;
  /** The open task's details: beside the tasks on a wide board, over them on a narrow one. */
  readonly panel?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div
      className="relative z-10 flex min-h-0 flex-1"
      style={{ paddingBottom: "var(--software-keyboard-inset, 0px)" }}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {toolbar}
        {children}
      </div>
      {panel}
    </div>
  );
}

const EVERYONE = "everyone";
const NOBODY = "nobody";
const OWNER = "owner";

/** Whose tasks and done ones, after the search or, with tasks picked, what to do with them. */
function PlanToolbar({
  history,
  total,
  shown,
  filter,
  onFilter,
  tasks,
  people,
  guests,
  viewer,
  ownerAssignable,
  picked,
  onMoveAll,
  onPriority,
  onAssign,
  onDelete,
  onClearPicked,
  trailing,
}: {
  readonly history: ReactNode;
  readonly total: number;
  readonly shown: number;
  readonly filter: BoardPlanFilter;
  readonly onFilter: (filter: BoardPlanFilter) => void;
  readonly tasks: ReadonlyArray<RoomBoardNote>;
  readonly people: BoardPeople;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly viewer: string | null;
  readonly ownerAssignable: boolean;
  readonly picked: ReadonlySet<string>;
  readonly onMoveAll: (to: RoomTaskStatus) => void;
  /** Undefined clears it. */
  readonly onPriority: (priority: RoomTaskPriority | undefined) => void;
  readonly onAssign: (assignee: RoomBoardAssignee | undefined) => void;
  /** Absent when none of the selected tasks is this person's to delete. */
  readonly onDelete: (() => void) | undefined;
  readonly onClearPicked: () => void;
  /** What stands at the end of the bar, before undo and redo. */
  readonly trailing?: ReactNode;
}) {
  const person = filter.person;
  const personValue =
    person === null ? EVERYONE : person === "nobody" ? NOBODY : (person.guestId ?? OWNER);
  const mine = person !== null && person !== "nobody" && person.guestId === viewer;
  const choices = [
    ...(ownerAssignable ? [OWNER] : []),
    ...guests.map((guest) => guest.id as string),
  ];
  const addChoice = (choice: string) => {
    if (!choices.includes(choice)) choices.push(choice);
  };
  for (const task of tasks) {
    if (task.assignee !== undefined) addChoice(task.assignee.guestId ?? OWNER);
  }
  if (person !== null && person !== "nobody") addChoice(person.guestId ?? OWNER);
  const nameOf = (value: string) =>
    value === EVERYONE
      ? "Everyone"
      : value === NOBODY
        ? "No one"
        : boardPersonName(people, value === OWNER ? undefined : value);
  return (
    // The bar that says an agent waits floats over the top of the page: the filters move below it.
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-board-hairline px-3 py-1.5 @3xl/board:px-4 [[data-agent-waiting-bar]_&]:pt-14">
      {picked.size > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="text-xs font-medium">
            {picked.size} selected
          </span>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" />}>Move to</MenuTrigger>
            <MenuPopup align="start">
              {BOARD_PLAN_COLUMNS.map((column) => (
                <MenuItem key={column.status} onClick={() => onMoveAll(column.status)}>
                  <PlanStatusMark status={column.status} />
                  {column.title}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" />}>Priority</MenuTrigger>
            <MenuPopup align="start">
              {BOARD_PLAN_PRIORITIES.map((one) => (
                <MenuItem key={one.priority} onClick={() => onPriority(one.priority)}>
                  <TaskPriorityIcon priority={one.priority} />
                  {one.title}
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem onClick={() => onPriority(undefined)}>No priority</MenuItem>
            </MenuPopup>
          </Menu>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" />}>Assign</MenuTrigger>
            <MenuPopup align="start">
              {ownerAssignable ? (
                <MenuItem onClick={() => onAssign({})}>{nameOf(OWNER)}</MenuItem>
              ) : null}
              {guests.map((guest) => (
                <MenuItem key={guest.id} onClick={() => onAssign({ guestId: guest.id })}>
                  {nameOf(guest.id)}
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem onClick={() => onAssign(undefined)}>No one</MenuItem>
            </MenuPopup>
          </Menu>
          {onDelete === undefined ? null : (
            <Button size="xs" variant="ghost-destructive" onClick={onDelete}>
              <Trash2Icon />
              Delete
            </Button>
          )}
          <Button size="xs" variant="ghost" onClick={onClearPicked}>
            Clear
          </Button>
        </div>
      ) : (
        <div className="w-full sm:w-56">
          <Input
            size="sm"
            type="search"
            data-plan-search
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={filter.text}
            onChange={(event) => onFilter({ ...filter, text: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Escape" && filter.text !== "") {
                event.preventDefault();
                onFilter({ ...filter, text: "" });
              }
            }}
          />
        </div>
      )}
      <div className="w-36">
        <Select
          value={personValue}
          onValueChange={(next) => {
            if (typeof next !== "string") return;
            onFilter({
              ...filter,
              person:
                next === EVERYONE
                  ? null
                  : next === NOBODY
                    ? "nobody"
                    : { guestId: next === OWNER ? null : next },
            });
          }}
        >
          <SelectTrigger size="sm" aria-label="Whose tasks">
            <SelectValue>{nameOf(personValue)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value={EVERYONE}>Everyone</SelectItem>
            <SelectItem value={NOBODY}>No one</SelectItem>
            {choices.map((choice) => (
              <SelectItem key={choice} value={choice}>
                {nameOf(choice)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <Toggle
        size="sm"
        variant="outline"
        pressed={mine}
        onPressedChange={(pressed) =>
          onFilter({ ...filter, person: pressed ? { guestId: viewer } : null })
        }
      >
        Only mine
      </Toggle>
      <Toggle
        size="sm"
        variant="outline"
        pressed={filter.hideDone}
        onPressedChange={(hideDone) => onFilter({ ...filter, hideDone })}
      >
        Hide done
      </Toggle>
      {isPlanFiltered(filter) ? (
        <span className="flex items-center gap-1.5">
          <Button size="xs" variant="ghost-muted" onClick={() => onFilter(NO_PLAN_FILTER)}>
            <XIcon />
            Clear filters
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {shown} of {total}
          </span>
        </span>
      ) : picked.size > 0 ? null : (
        <p className="hidden font-mono text-2xs text-faint sm:block">
          {total === 1 ? "1 task" : `${total} tasks`}
        </p>
      )}
      <div className="ms-auto flex items-center gap-1.5">
        {trailing}
        <span className="flex items-center gap-0.5">{history}</span>
      </div>
    </div>
  );
}

function SortMenu({
  sort,
  onSort,
  label,
}: {
  readonly sort: BoardPlanSort;
  readonly onSort: (sort: BoardPlanSort) => void;
  readonly label: string;
}) {
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  size="icon-xs"
                  variant={sort === "manual" ? "ghost-muted" : "ghost"}
                  aria-label={label}
                />
              }
            />
          }
        >
          <ArrowDownWideNarrowIcon />
        </TooltipTrigger>
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>Sort by</MenuGroupLabel>
          <MenuRadioGroup
            value={sort}
            onValueChange={(next) => {
              if (next === "manual" || next === "priority" || next === "due") onSort(next);
            }}
          >
            {SORTS.map((one) => (
              <MenuRadioItem key={one.sort} value={one.sort} closeOnClick>
                {one.title}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

const DropLine = () => <div aria-hidden className="mx-1 h-0.5 shrink-0 rounded-full bg-primary" />;

/** The ring a task's card on the board wears: empty, half filled, or a green tick. */
const PlanStatusMark = ({ status }: { readonly status: RoomTaskStatus }) => (
  <TaskStatusGlyph state={status} />
);

function PlanAdd({
  status,
  open,
  cannotAdd,
  onOpen,
  onClose,
  onAdd,
}: {
  readonly status: RoomTaskStatus;
  readonly open: boolean;
  readonly cannotAdd: string | null;
  readonly onOpen: () => void;
  readonly onClose: () => void;
  readonly onAdd: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  if (!open) {
    const button = (
      <Button
        size="sm"
        variant="ghost-muted"
        disabled={cannotAdd !== null}
        onClick={onOpen}
        data-plan-add={status}
      >
        <PlusIcon />
        Add a task
      </Button>
    );
    return (
      <div className="flex px-2 pt-1 pb-2">
        <WhyNot reason={cannotAdd}>
          {status === "todo" && cannotAdd === null ? (
            <Tooltip>
              <TooltipTrigger render={button} />
              <TooltipPopup side="top">Add a task (C)</TooltipPopup>
            </Tooltip>
          ) : (
            button
          )}
        </WhyNot>
      </div>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text === "") {
      setDraft("");
      return;
    }
    if (cannotAdd !== null) return;
    onAdd(text);
    setDraft("");
  };
  return (
    <form className="flex flex-col gap-1 px-2 pt-1 pb-2" onSubmit={submit}>
      <Input
        size="sm"
        autoFocus
        aria-label={`New task in ${BOARD_PLAN_COLUMNS.find((column) => column.status === status)?.title ?? "this column"}`}
        placeholder="Write a task, then press Enter"
        maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setDraft("");
            onClose();
            window.setTimeout(() => {
              document.querySelector<HTMLElement>(`[data-plan-add="${status}"]`)?.focus();
            }, 0);
          }
        }}
        onBlur={() => {
          if (draft.trim() === "") onClose();
        }}
      />
      {cannotAdd === null ? null : (
        <p className="px-1 text-2xs text-muted-foreground">{cannotAdd}</p>
      )}
    </form>
  );
}

interface PlanCardShows {
  readonly task: RoomBoardNote;
  readonly attached: BoardPlanAttached | undefined;
  readonly box: BoardPlanBox | undefined;
  /** The section the task sits in on the board. */
  readonly section: string | undefined;
  readonly worker: string | undefined;
  readonly people: BoardPeople;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly today: string;
}

/** The task's menu: where to move it, or the picked tasks with it, and what else it does. */
function PlanCardMenu({
  taskId,
  label,
  status,
  canEdit,
  pickedCount,
  canMoveUp,
  canMoveDown,
  actions,
  onMoveTo,
  onMoveBy,
  onDetails,
  open,
  onOpenChange,
}: {
  readonly taskId: string;
  readonly label: string;
  readonly status: RoomTaskStatus;
  readonly canEdit: boolean;
  readonly pickedCount: number;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly actions: PlanTaskActions;
  readonly onMoveTo: (to: RoomTaskStatus) => void;
  readonly onMoveBy: ((by: number) => void) | undefined;
  /** Opens the task's details: its text, who it is for, priority and due day. */
  readonly onDetails: () => void;
  /** Held by the card, so a right-click on it opens this menu too. */
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Menu open={open} onOpenChange={onOpenChange}>
      <MenuTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Actions for ${label}`}
            data-plan-actions
          />
        }
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup
        align="end"
        finalFocus={(closeType) => {
          if (closeType !== "keyboard") return true;
          return planActionsButton(taskId) ?? planTaskButton(taskId) ?? false;
        }}
      >
        <MenuItem onClick={onDetails}>
          <PencilIcon />
          {canEdit ? "Edit details" : "Details"}
        </MenuItem>
        <MenuSeparator />
        {canEdit ? (
          <>
            <MenuGroup>
              <MenuGroupLabel>
                {pickedCount > 1 ? `Move ${pickedCount} picked tasks to` : "Move to"}
              </MenuGroupLabel>
              {BOARD_PLAN_COLUMNS.map((target) => (
                <MenuItem
                  key={target.status}
                  disabled={pickedCount <= 1 && target.status === status}
                  onClick={() => onMoveTo(target.status)}
                >
                  <PlanStatusMark status={target.status} />
                  {target.title}
                </MenuItem>
              ))}
            </MenuGroup>
            {onMoveBy === undefined ? null : (
              <>
                <MenuItem disabled={!canMoveUp} onClick={() => onMoveBy(-1)}>
                  <ArrowUpIcon />
                  Move up
                </MenuItem>
                <MenuItem disabled={!canMoveDown} onClick={() => onMoveBy(1)}>
                  <ArrowDownIcon />
                  Move down
                </MenuItem>
              </>
            )}
            <MenuSeparator />
          </>
        ) : null}
        <PlanTaskMenuActions actions={actions} />
      </MenuPopup>
    </Menu>
  );
}

function PlanCard({
  canEdit,
  placeholder,
  picked,
  pickedCount,
  status,
  canMoveUp,
  canMoveDown,
  actions,
  onMoveTo,
  onMoveBy,
  onOpen,
  onDetails,
  onPress,
  ...shows
}: PlanCardShows & {
  readonly canEdit: boolean;
  readonly placeholder: boolean;
  readonly picked: boolean;
  readonly pickedCount: number;
  readonly status: RoomTaskStatus;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly actions: PlanTaskActions;
  readonly onMoveTo: (to: RoomTaskStatus) => void;
  readonly onMoveBy: (by: number) => void;
  readonly onOpen: (event: ReactMouseEvent) => void;
  readonly onDetails: () => void;
  readonly onPress: (event: ReactPointerEvent<HTMLElement>) => void;
}) {
  const label = shows.task.text.trim() || "Untitled task";
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div
      data-plan-card={shows.task.id}
      className={cn(
        "group/plan relative select-none [-webkit-touch-callout:none]",
        placeholder && "opacity-40",
      )}
      onPointerDown={onPress}
      onContextMenu={(event) => {
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <PlanCardBody {...shows} picked={picked} />
      <button
        type="button"
        aria-label={`Task: ${label}`}
        aria-pressed={picked}
        className="absolute inset-0 cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || isPicking(event)) return;
          event.preventDefault();
          onDetails();
        }}
      />
      <div
        data-plan-no-drag
        className="absolute top-2 right-2 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 group-hover/plan:opacity-100 group-focus-within/plan:opacity-100 has-[[data-popup-open]]:opacity-100"
      >
        <PlanCardMenu
          taskId={shows.task.id}
          label={label}
          status={status}
          canEdit={canEdit}
          pickedCount={pickedCount}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          actions={actions}
          onMoveTo={onMoveTo}
          onMoveBy={onMoveBy}
          onDetails={onDetails}
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      </div>
    </div>
  );
}

/** One task as a row of the List: status, title, its agent, its section, priority, due day, who. */
function PlanListRow({
  canEdit,
  picked,
  opened,
  pickedCount,
  actions,
  onMoveTo,
  onOpen,
  onDetails,
  ...shows
}: PlanCardShows & {
  readonly canEdit: boolean;
  readonly picked: boolean;
  /** Its details are open in the panel. */
  readonly opened: boolean;
  readonly pickedCount: number;
  readonly actions: PlanTaskActions;
  readonly onMoveTo: (to: RoomTaskStatus) => void;
  readonly onOpen: (event: ReactMouseEvent) => void;
  readonly onDetails: () => void;
}) {
  const { task, box, section, worker, people, guests, today } = shows;
  const status = roomTaskStatus(task);
  const done = task.done === true;
  const label = task.text.trim() || "Untitled task";
  const assignee = task.assignee;
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <li
      data-plan-card={task.id}
      data-plan-opened={opened ? "" : undefined}
      className={cn(
        "group/plan relative flex min-h-10 items-center gap-2.5 border-b border-board-hairline px-4 py-1.5 hover:bg-board-hover @3xl/board:px-4.5",
        picked && "bg-primary/8",
        // The task open in the panel: a cobalt line down its leading edge.
        opened &&
          "bg-board-hover before:absolute before:inset-y-0 before:start-0 before:w-0.5 before:bg-primary",
      )}
      onContextMenu={(event) => {
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <PlanStatusMark status={status} />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate text-ui-sm font-medium",
            done && "text-muted-foreground",
            task.text.trim() === "" && "text-muted-foreground italic",
          )}
        >
          {label}
        </span>
        {assignee === undefined && task.due === undefined ? null : (
          <span className="mt-1 flex min-w-0 items-center gap-1.5 sm:hidden">
            {assignee === undefined ? null : (
              <span className="flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
                <PersonFace
                  name={boardPersonName(people, assignee.guestId)}
                  color={boardCursorColor(guests, assignee.guestId)}
                  imageUrl={boardPersonPicture(people, assignee.guestId)}
                  className="size-4 text-4xs"
                />
                <span className="truncate">{boardPersonName(people, assignee.guestId)}</span>
              </span>
            )}
            {task.due === undefined ? null : (
              <TaskDueChip due={task.due} today={today} done={done} />
            )}
          </span>
        )}
      </span>
      {box === undefined || done ? (
        worker === undefined ? null : (
          <BoardChip tone="primary" className="hidden sm:inline-flex">
            <span className="first-letter:uppercase">{worker} working</span>
          </BoardChip>
        )
      ) : (
        <span className="hidden min-w-0 shrink sm:flex">
          <PlanBoxChip box={box} />
        </span>
      )}
      <span className="hidden w-28 min-w-0 truncate font-mono text-2xs text-faint @3xl/board:block">
        {section}
      </span>
      <span
        data-plan-priority
        className={cn(
          "justify-center",
          task.priority === undefined ? "hidden sm:flex sm:w-5" : "flex w-auto sm:w-5",
        )}
      >
        {task.priority === undefined ? null : (
          <TaskPriorityMark priority={task.priority} iconOnly />
        )}
      </span>
      <span className="hidden w-24 justify-end sm:flex">
        {task.due === undefined ? null : <TaskDueChip due={task.due} today={today} done={done} />}
      </span>
      <span className="hidden w-5 sm:flex">
        {assignee === undefined ? null : (
          <TaskAssigneeDot
            assignee={assignee}
            name={boardPersonName(people, assignee.guestId)}
            color={boardCursorColor(guests, assignee.guestId)}
            imageUrl={boardPersonPicture(people, assignee.guestId)}
          />
        )}
      </span>
      <button
        type="button"
        aria-label={`Task: ${label}`}
        aria-pressed={picked}
        className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || isPicking(event)) return;
          event.preventDefault();
          onDetails();
        }}
      />
      <span className="relative">
        <PlanCardMenu
          taskId={shows.task.id}
          label={label}
          status={status}
          canEdit={canEdit}
          pickedCount={pickedCount}
          canMoveUp={false}
          canMoveDown={false}
          actions={actions}
          onMoveTo={onMoveTo}
          onMoveBy={undefined}
          onDetails={onDetails}
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      </span>
    </li>
  );
}

function PlanTaskMenuActions({ actions }: { readonly actions: PlanTaskActions }) {
  return (
    <>
      {actions.onRun === undefined ? null : (
        <MenuItem onClick={actions.onRun}>
          <PlayIcon />
          Run with an agent
        </MenuItem>
      )}
      {actions.onTake === undefined ? null : (
        <MenuItem onClick={actions.onTake}>
          <BotIcon />
          Take it to my agent
        </MenuItem>
      )}
      <MenuItem onClick={actions.onShow}>
        <LocateFixedIcon />
        Show on board
      </MenuItem>
      {actions.onDelete === undefined ? null : (
        <>
          <MenuSeparator />
          <MenuItem variant="destructive" onClick={actions.onDelete}>
            <Trash2Icon />
            Delete
          </MenuItem>
        </>
      )}
    </>
  );
}

/** What a Plan card shows of its task, also on the copy that follows a drag. */
function PlanCardBody({
  task,
  attached,
  box,
  worker,
  people,
  guests,
  today,
  lifted = false,
  picked = false,
}: PlanCardShows & { readonly lifted?: boolean; readonly picked?: boolean }) {
  const done = task.done === true;
  const line = boardPlanAttachedLine(attached);
  return (
    <div
      className={cn(
        "relative flex flex-col gap-1.5 rounded-lg border border-board-hairline bg-card p-3 text-card-foreground shadow-xs",
        lifted && "shadow-board ring-2 ring-primary/40",
        picked && "ring-2 ring-primary",
      )}
    >
      {/* The box running it, while its run is live: the edge the board gives an agent at work. */}
      {task.run === undefined || done ? null : <BoxStateEdge boxId={task.run.boxId} />}
      {task.priority === undefined ? null : (
        <div className="flex min-w-0 pe-6">
          <TaskPriorityMark priority={task.priority} />
        </div>
      )}
      <p
        className={cn(
          // Clear of the card's actions button even when a priority row sits above it.
          "line-clamp-3 pe-6 text-ui-sm leading-snug font-medium [overflow-wrap:anywhere]",
          done && "text-muted-foreground line-through",
          task.text.trim() === "" && "text-muted-foreground italic",
        )}
      >
        {task.text.trim() || "Untitled task"}
      </p>
      {worker === undefined ? null : (
        <p role="status" className="text-2xs text-muted-foreground first-letter:uppercase">
          {worker} is working on this
        </p>
      )}
      {box === undefined ? null : <PlanBoxLine box={box} running={task.run !== undefined} />}
      {task.answer === undefined || done ? null : (
        <p className="truncate text-2xs text-muted-foreground">
          <span className="font-medium">Answered:</span> {task.answer.excerpt}
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-muted-foreground">
        {task.due === undefined ? null : <TaskDueChip due={task.due} today={today} done={done} />}
        {line === "" ? null : (
          <span className="flex items-center gap-1">
            {attached !== undefined && attached.notes > 0 ? (
              <StickyNoteIcon aria-hidden className="size-3" />
            ) : attached !== undefined && attached.links > 0 ? (
              <LinkIcon aria-hidden className="size-3" />
            ) : (
              <AppWindowIcon aria-hidden className="size-3" />
            )}
            {line}
          </span>
        )}
        {task.assignee === undefined ? null : (
          <span className="ms-auto">
            <TaskAssigneeDot
              assignee={task.assignee}
              name={boardPersonName(people, task.assignee.guestId)}
              color={boardCursorColor(guests, task.assignee.guestId)}
              imageUrl={boardPersonPicture(people, task.assignee.guestId)}
            />
          </span>
        )}
      </div>
    </div>
  );
}

/** The box a task runs in, with its agent's live progress while it works. */
function PlanBoxLine({ box, running }: { readonly box: BoardPlanBox; readonly running: boolean }) {
  const progress = useBoxProgress(box.id);
  if (progress === undefined && !running) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
      <span className="flex min-w-0 items-center gap-1">
        <BotIcon aria-hidden className="size-3 shrink-0" />
        <span className="max-w-32 truncate">{box.name}</span>
      </span>
      {progress === undefined ? null : (
        <BoardChip tone={progress.phase === "approval" ? "wait" : "primary"}>
          <BoardProgressLine progress={progress} />
        </BoardChip>
      )}
    </div>
  );
}

/** What a task's agent is doing now, as one chip: cobalt at work, yellow while it waits. No clock, so a row never ticks. */
function PlanBoxChip({ box }: { readonly box: BoardPlanBox }) {
  const progress = useBoxProgress(box.id);
  if (progress === undefined) return null;
  return (
    <BoardChip tone={progress.phase === "approval" ? "wait" : "primary"}>
      <span className="max-w-28 truncate">{box.name}</span>
      {progress.phase === "approval" ? "is waiting" : "working"}
    </BoardChip>
  );
}

const NO_ONE = "none";
const NO_PRIORITY = "none";

/**
 * One task's details: beside the tasks on a wide board, over them on a narrow one. It takes the
 * keys while focus is in it, and Escape closes it.
 */
function PlanTaskPanel({
  task,
  attached,
  box,
  section,
  worker,
  people,
  guests,
  ownerAssignable,
  canEdit,
  actions,
  onChange,
  onStatus,
  onClose,
}: {
  readonly task: RoomBoardNote;
  readonly attached: BoardPlanAttached | undefined;
  readonly box: BoardPlanBox | undefined;
  readonly section: string | undefined;
  readonly worker: string | undefined;
  readonly people: BoardPeople;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly ownerAssignable: boolean;
  readonly canEdit: boolean;
  readonly actions: PlanTaskActions;
  readonly onChange: (task: RoomBoardNote, update: (task: RoomBoardNote) => RoomBoardNote) => void;
  readonly onStatus: (status: RoomTaskStatus) => void;
  readonly onClose: () => void;
}) {
  // Null until this person types, so an edit someone else makes meanwhile shows and stays.
  const [draft, setDraft] = useState<string | null>(null);
  // People picked with `@` since the last save.
  const [picked, setPicked] = useState<ReadonlyArray<RoomBoardMention>>([]);
  const mention = useMentionPicker((pick) => {
    setDraft(pick.text.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH));
    setPicked((current) => [...current, pick.mention]);
  });
  const saveText = () => {
    if (!canEdit || draft === null) return;
    setDraft(null);
    setPicked([]);
    if (draft === task.text && picked.length === 0) return;
    onChange(task, (current) => {
      const mentions = roomMentionsIn([...(current.mentions ?? []), ...picked], draft);
      return current.mentions === undefined && mentions.length === 0
        ? { ...current, text: draft }
        : { ...current, text: draft, mentions };
    });
  };
  const close = () => {
    saveText();
    onClose();
  };
  const then = (action: () => void) => () => {
    close();
    action();
  };
  const status = roomTaskStatus(task);
  const assignee = task.assignee === undefined ? NO_ONE : (task.assignee.guestId ?? OWNER);
  const choices: ReadonlyArray<RoomBoardAssignee> = [
    ...(ownerAssignable ? [{}] : []),
    ...guests.map((guest) => ({ guestId: guest.id })),
  ];
  const assign = (value: string) => {
    const choice = choices.find((one) => (one.guestId ?? OWNER) === value);
    onChange(task, ({ assignee: _assignee, ...rest }) =>
      choice === undefined ? rest : { ...rest, assignee: choice },
    );
  };
  const setDue = (due: string) =>
    onChange(task, ({ due: _due, ...rest }) => (due === "" ? rest : { ...rest, due }));
  const setPriority = (value: string) => {
    const picked = BOARD_PLAN_PRIORITIES.find((one) => one.priority === value)?.priority;
    onChange(task, ({ priority: _priority, ...rest }) =>
      picked === undefined ? rest : { ...rest, priority: picked },
    );
  };
  const line = boardPlanAttachedLine(attached);
  const nameOf = (value: string) =>
    value === NO_ONE ? "No one" : boardPersonName(people, value === OWNER ? undefined : value);
  const priorityName = (value: RoomTaskPriority | undefined) =>
    BOARD_PLAN_PRIORITIES.find((one) => one.priority === value)?.title ?? "No priority";
  const panelRef = useRef<HTMLElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focus is the browser's: the panel takes it once, as it opens, so its keys work
  useEffect(() => {
    panelRef.current?.focus();
  }, []);
  return (
    <aside
      ref={panelRef}
      role="dialog"
      aria-label="Task"
      tabIndex={-1}
      data-plan-panel
      className="absolute inset-0 z-20 flex min-h-0 flex-col gap-4 overflow-y-auto bg-sidebar px-4.5 py-4 outline-none @4xl/board:static @4xl/board:w-97 @4xl/board:shrink-0 @4xl/board:border-s @4xl/board:border-board-hairline"
      onKeyDown={(event) => {
        // A menu opened from the panel is drawn elsewhere on the page, and closes itself.
        const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
        if (event.key !== "Escape" || event.defaultPrevented || !inside) return;
        event.preventDefault();
        close();
      }}
    >
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-mono text-2xs text-faint">
          {section === undefined ? "Task" : `Task in ${section}`}
        </p>
        <Button size="icon-xs" variant="ghost-muted" aria-label="Close" onClick={close}>
          <XIcon />
        </Button>
      </div>
      <textarea
        aria-label="Task"
        rows={1}
        className="field-sizing-content w-full resize-none bg-transparent text-xl leading-tight font-medium tracking-tight text-foreground outline-none placeholder:text-faint"
        value={draft ?? task.text}
        readOnly={!canEdit}
        maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
        placeholder="Write a task"
        onChange={(event) => {
          setDraft(event.target.value);
          mention.track(event.currentTarget);
        }}
        onKeyDown={(event) => {
          mention.keyDown(event);
        }}
        onBlur={() => {
          mention.close();
          saveText();
        }}
      />
      {mention.popup}
      <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-center gap-y-2 text-ui-sm text-faint">
        <span>Status</span>
        <ToggleGroup
          aria-label="Status"
          disabled={!canEdit}
          value={[status]}
          onValueChange={(next) => {
            const picked = next[0];
            if (picked === "todo" || picked === "doing" || picked === "done") onStatus(picked);
          }}
        >
          {BOARD_PLAN_COLUMNS.map((column) => (
            <GroupToggle key={column.status} value={column.status}>
              {column.title}
            </GroupToggle>
          ))}
        </ToggleGroup>
        <span>Priority</span>
        <Select
          value={task.priority ?? NO_PRIORITY}
          disabled={!canEdit}
          onValueChange={(next) => {
            if (typeof next === "string") setPriority(next);
          }}
        >
          <SelectTrigger size="sm" aria-label="Priority">
            <SelectValue>{priorityName(task.priority)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value={NO_PRIORITY}>No priority</SelectItem>
            {BOARD_PLAN_PRIORITIES.map((one) => (
              <SelectItem key={one.priority} value={one.priority}>
                <TaskPriorityIcon priority={one.priority} />
                {one.title}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <span>Assignee</span>
        <Select
          value={assignee}
          disabled={!canEdit}
          onValueChange={(next) => {
            if (typeof next === "string") assign(next);
          }}
        >
          <SelectTrigger size="sm" aria-label="Assignee">
            <SelectValue>{nameOf(assignee)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value={NO_ONE}>No one</SelectItem>
            {choices.map((choice) => (
              <SelectItem key={choice.guestId ?? OWNER} value={choice.guestId ?? OWNER}>
                {boardPersonName(people, choice.guestId)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <span>Due</span>
        <span className="flex items-center gap-1">
          <Input
            nativeInput
            size="sm"
            type="date"
            aria-label="Due"
            disabled={!canEdit}
            value={task.due ?? ""}
            onChange={(event) => setDue(event.target.value)}
          />
          {task.due === undefined || !canEdit ? null : (
            <Button size="sm" variant="ghost" onClick={() => setDue("")}>
              Clear
            </Button>
          )}
        </span>
        {line === "" ? null : (
          <>
            <span>From</span>
            <span className="truncate text-foreground">{line}</span>
          </>
        )}
        <span>Added by</span>
        <span className="truncate text-foreground">
          {task.agent === undefined
            ? boardPersonName(people, task.guestId)
            : boardAgentName(people, task.guestId)}
        </span>
      </div>
      {box === undefined && worker === undefined && task.answer === undefined ? null : (
        <div className="flex flex-col gap-2 border-t border-board-hairline pt-4">
          {box === undefined ? null : (
            <div className="flex min-w-0 items-center gap-2">
              <BotIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate text-ui-sm font-medium">{box.name}</span>
              <PlanBoxState box={box} />
            </div>
          )}
          {worker === undefined ? null : (
            <p role="status" className="text-ui-sm text-muted-foreground first-letter:uppercase">
              {worker} is working on this
            </p>
          )}
          {task.answer === undefined ? null : (
            <p className="text-ui-sm text-muted-foreground [overflow-wrap:anywhere]">
              <span className="font-medium text-foreground">Answered:</span> {task.answer.excerpt}
            </p>
          )}
        </div>
      )}
      {/* One wrapping row at the foot, so four actions never run out of a narrow panel. */}
      <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-board-hairline pt-4">
        {actions.onDelete === undefined ? null : (
          <span className="me-auto">
            <Button size="sm" variant="destructive-outline" onClick={then(actions.onDelete)}>
              <Trash2Icon />
              Delete
            </Button>
          </span>
        )}
        <Button size="sm" variant="outline" onClick={then(actions.onShow)}>
          <LocateFixedIcon />
          Show on board
        </Button>
        {actions.onTake === undefined ? null : (
          <Button size="sm" variant="outline" onClick={then(actions.onTake)}>
            <BotIcon />
            Take it to my agent
          </Button>
        )}
        {actions.onRun === undefined ? null : (
          <Button size="sm" onClick={then(actions.onRun)}>
            <PlayIcon />
            Run with an agent
          </Button>
        )}
      </div>
    </aside>
  );
}

/** What the task's agent is doing now, in words; nothing while it rests. */
function PlanBoxState({ box }: { readonly box: BoardPlanBox }) {
  const progress = useBoxProgress(box.id);
  if (progress === undefined) return null;
  return (
    <span className="ms-auto flex shrink-0">
      <BoardChip tone={progress.phase === "approval" ? "wait" : "primary"}>
        <BoardProgressLine progress={progress} />
      </BoardChip>
    </span>
  );
}
