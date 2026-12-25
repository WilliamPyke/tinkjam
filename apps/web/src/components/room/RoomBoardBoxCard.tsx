import { BotIcon } from "lucide-react";
import { type ReactNode, type Ref, type RefObject, use, useRef, useSyncExternalStore } from "react";

import { cn } from "~/lib/utils";

import { artAgentIconIsInk } from "../brand/agentArt";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BOARD_HOVER_CHROME_CLASS } from "./BoardChrome";
import { boardBoxAgent, boardBoxOwnName } from "./boardBoxCard.logic";
import { type CardAction, CardActionsMenu, type CardMenu } from "./RoomBoardCardMenu";
import { boardProgressPhase, formatBoardElapsed } from "./roomBoard.logic";
import { RoomLiveContext, useBoardNow, useBoxProgress } from "./roomBoardLive";

const NO_REQUESTS: ReadonlyArray<string> = [];

/** An agent box on the board: one card, no bar across its top, at most a faint shadow at rest. */
export const BOARD_BOX_CLASS =
  "rounded-2xl border border-rule bg-raised text-card-foreground shadow-rest";

/** A box's one header line: the agent, whose it is, and its state or its menu. */
export const BOARD_BOX_HEADER_CLASS =
  "flex min-h-11 shrink-0 items-center gap-2 ps-3 pe-2 pt-1 text-ui-sm";

/**
 * The agent a box runs, as its header's mark and name. `names` are what the board knows of its
 * model, newest first; the run in flight names it too. The model's name shows on hover. A box a
 * person named shows that name in the agent's place; one that only carries the start of its
 * first request, as its chat is titled, has no name, and shows the request once, below.
 */
export function BoxAgent({
  boxId,
  names,
  model: lastModel,
  title = "",
  requests = NO_REQUESTS,
  naming = false,
  nameField,
}: {
  readonly boxId: string;
  readonly names: ReadonlyArray<string | undefined>;
  /** The name of the model it last ran on or is set to, where the board knows one. */
  readonly model?: string | undefined;
  /** What the box is called on the board, and what was asked of it lately. */
  readonly title?: string;
  readonly requests?: ReadonlyArray<string>;
  /** Someone is naming it now, so its field shows whatever it holds. */
  readonly naming?: boolean;
  /** The box's name, to read and to change. Absent where a box has no name of its own. */
  readonly nameField?: ReactNode;
}) {
  const run = useBoxProgress(boxId);
  const running = run?.model;
  const agent = boardBoxAgent([running, ...names]);
  const model = running ?? lastModel;
  const named =
    nameField !== undefined &&
    (naming || boardBoxOwnName(title, [...requests, run?.prompt]) !== "");
  const mark = (
    <span
      className="grid size-6 shrink-0 place-items-center rounded-md border border-board-hairline bg-card"
      data-box-agent-mark
    >
      {agent.icon === null ? (
        <BotIcon aria-hidden className="size-3.5 text-muted-foreground" strokeWidth={2} />
      ) : (
        <img
          src={agent.icon}
          alt=""
          className={cn("size-3.5", artAgentIconIsInk(agent.icon) && "dark:invert")}
        />
      )}
    </span>
  );
  return (
    <>
      {model === undefined ? (
        mark
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span role="img" aria-label={model} className="flex shrink-0" />}>
            {mark}
          </TooltipTrigger>
          <TooltipPopup side="top">{model}</TooltipPopup>
        </Tooltip>
      )}
      {named ? (
        nameField
      ) : (
        <span className="min-w-0 shrink truncate font-semibold" data-box-agent-name>
          {agent.name}
        </span>
      )}
    </>
  );
}

/**
 * What a box's agent is doing, as plain words where its header ends: "Thinking · 12s" in the
 * accent, the warning tone while it waits on an answer, quiet while its request waits its turn.
 */
function BoxStatus({ boxId }: { readonly boxId: string }) {
  const progress = useBoxProgress(boxId);
  const now = useBoardNow();
  if (progress === undefined) return null;
  const queued = progress.phase === "queued";
  return (
    <span
      role="status"
      data-box-status={progress.phase}
      className={cn(
        "min-w-0 truncate font-medium tabular-nums",
        queued
          ? "text-muted-foreground"
          : progress.phase === "approval"
            ? "text-warning-foreground"
            : "text-accent-text",
      )}
    >
      {queued
        ? progress.held === true
          ? "Paused"
          : "Queued"
        : `${boardProgressPhase(progress)} · ${formatBoardElapsed(now - Date.parse(progress.startedAt))}`}
    </span>
  );
}

/**
 * Where a box's header ends. While its agent works, the state in words, and the menu only on
 * hover or focus; at rest, the menu, after a quiet word such as "Offline" where there is one.
 */
export function BoxHeaderEnd({
  boxId,
  note,
  children,
}: {
  readonly boxId: string;
  readonly note?: string | undefined;
  /** The box's menu. */
  readonly children: ReactNode;
}) {
  const store = use(RoomLiveContext);
  const working = useSyncExternalStore(store.subscribe, () => store.box(boxId) !== undefined);
  return (
    <div className="ms-auto flex min-w-0 items-center gap-1 ps-1">
      {working ? (
        <BoxStatus boxId={boxId} />
      ) : note === undefined ? null : (
        <span className="min-w-0 truncate text-xs text-muted-foreground">{note}</span>
      )}
      <div className={cn("flex shrink-0 items-center", working && BOARD_HOVER_CHROME_CLASS)}>
        {children}
      </div>
    </div>
  );
}

/**
 * A box's one menu: Rename, then what the box offers, then what every card's menu has. After
 * Rename it hands the keyboard to the name; after anything else, to the board, as card menus do.
 */
export function BoxMenu({
  cardName,
  menuOf,
  actionsOf,
  onRename,
  nameRef,
}: {
  readonly cardName: string;
  /** The card's own menu, read when the box draws. */
  readonly menuOf: () => CardMenu;
  /** What the box offers: a page, a code window, its chat. */
  readonly actionsOf?: (() => ReadonlyArray<CardAction>) | undefined;
  /** Shows the name's field, ready before the menu closes. Absent where it cannot be renamed. */
  readonly onRename?: (() => void) | undefined;
  readonly nameRef?: RefObject<HTMLTextAreaElement | null> | undefined;
}) {
  const renameNext = useRef(false);
  const own = menuOf();
  const offered = [...(actionsOf?.() ?? []), ...own.actions];
  const rest = offered.filter(
    (action, index) =>
      (onRename === undefined || action.label !== "Rename") &&
      offered.findIndex((other) => other.label === action.label) === index,
  );
  const rename = (): void => {
    renameNext.current = true;
    onRename?.();
  };
  return (
    <CardActionsMenu
      {...own}
      actions={onRename === undefined ? rest : [{ label: "Rename", run: rename }, ...rest]}
      cardName={cardName}
      boardFocusTarget={
        onRename === undefined
          ? own.boardFocusTarget
          : () => {
              if (!renameNext.current) return own.boardFocusTarget?.() ?? null;
              renameNext.current = false;
              nameRef?.current?.select();
              return nameRef?.current ?? null;
            }
      }
    />
  );
}

/**
 * The name a person gave a box, in its header in place of the agent's. Like every window's
 * title it moves the card until a double-click, or Rename, puts the caret in it.
 */
export function BoxNameField({
  ref,
  value,
  readOnly,
  maxLength,
  onChange,
  onRevert,
  onLeave,
  onFocus,
  onBlur,
}: {
  readonly ref?: Ref<HTMLTextAreaElement> | undefined;
  readonly value: string;
  readonly readOnly: boolean;
  readonly maxLength: number;
  readonly onChange: (text: string) => void;
  /** Escape: puts the stored name back. */
  readonly onRevert: () => void;
  /** Gives the board the keyboard back, after Enter or Escape. */
  readonly onLeave: (field: HTMLTextAreaElement) => void;
  /** Kept in place while it has the caret, emptied or not. */
  readonly onFocus: () => void;
  readonly onBlur: () => void;
}) {
  return (
    <textarea
      ref={ref}
      aria-label="Agent box name"
      value={value}
      readOnly={readOnly}
      maxLength={maxLength}
      rows={1}
      // Where a browser cannot size a field to its words, about as wide as them.
      cols={Math.max(6, Math.min(value.length + 1, 28))}
      placeholder={readOnly ? "" : "Name this agent box"}
      className={cn(
        "field-sizing-content max-w-full min-w-12 shrink resize-none overflow-hidden rounded-sm bg-transparent font-semibold whitespace-nowrap outline-none placeholder:font-normal placeholder:text-placeholder",
        "cursor-grab focus:cursor-text data-[board-keyboard-focus]:ring-2 data-[board-keyboard-focus]:ring-ring data-[board-keyboard-focus]:ring-inset",
        readOnly && "cursor-default",
      )}
      data-board-rest="title"
      onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onRevert();
          onLeave(event.currentTarget);
        }
        if (event.key === "Enter") {
          event.preventDefault();
          onLeave(event.currentTarget);
        }
      }}
      onFocus={onFocus}
      onBlur={(event) => {
        event.currentTarget.scrollLeft = 0;
        onBlur();
      }}
    />
  );
}
