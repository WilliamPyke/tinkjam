import type { RoomBoardNoteColor, RoomBoardReactionEmoji } from "@t3tools/contracts";
import { EllipsisIcon } from "lucide-react";
import { Fragment, type ComponentProps, type PointerEvent, useRef, useState } from "react";

import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { BOARD_ICON_BUTTON_CLASS } from "./BoardChrome";
import { ReactionChoices } from "./RoomBoardReactions";
import { NoteColorChoices } from "./RoomNoteColor";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

/** One of a card's header buttons, as an entry of its menu. */
export interface CardAction {
  readonly label: string;
  readonly run: () => void;
  readonly destructive?: boolean;
  /** The key that does the same, as the command menu shows it. */
  readonly shortcut?: string;
}

/** What a card's menu offers: its header buttons, and reacting and colouring where it can. */
export interface CardMenu {
  readonly actions: ReadonlyArray<CardAction>;
  readonly boardFocusTarget?: (() => HTMLElement | null) | undefined;
  /** A task's people to give it to, "No one" first. */
  readonly assign?: ReadonlyArray<CardAction> | undefined;
  readonly onReact?: ((emoji: RoomBoardReactionEmoji) => void) | undefined;
  readonly color?:
    | {
        readonly value: RoomBoardNoteColor | undefined;
        readonly onPick: (color: RoomBoardNoteColor) => void;
        /** A section's: its background, listed with "None". */
        readonly section?: boolean;
      }
    | undefined;
}

const isEmpty = (menu: CardMenu) =>
  menu.actions.length === 0 &&
  menu.assign === undefined &&
  menu.onReact === undefined &&
  menu.color === undefined;

function CardMenuItems({ actions, assign, onReact, color }: CardMenu) {
  return (
    <>
      {assign === undefined ? null : (
        <MenuSub>
          <MenuSubTrigger>Assign</MenuSubTrigger>
          <MenuSubPopup>
            {assign.map((choice) => (
              <MenuItem key={choice.label} onClick={choice.run}>
                {choice.label}
              </MenuItem>
            ))}
          </MenuSubPopup>
        </MenuSub>
      )}
      {onReact === undefined ? null : (
        <MenuSub>
          <MenuSubTrigger>React</MenuSubTrigger>
          <MenuSubPopup>
            <ReactionChoices onReact={onReact} />
          </MenuSubPopup>
        </MenuSub>
      )}
      {color === undefined ? null : (
        <MenuSub>
          <MenuSubTrigger>{color.section === true ? "Background" : "Colour"}</MenuSubTrigger>
          <MenuSubPopup>
            <NoteColorChoices
              color={color.value}
              onPick={color.onPick}
              section={color.section === true}
            />
          </MenuSubPopup>
        </MenuSub>
      )}
      {actions.map((action) => (
        <MenuItem
          key={action.label}
          variant={action.destructive === true ? "destructive" : "default"}
          onClick={action.run}
        >
          {action.label}
          {action.shortcut === undefined ? null : <MenuShortcut>{action.shortcut}</MenuShortcut>}
        </MenuItem>
      ))}
    </>
  );
}

/**
 * A card's header buttons folded into one, for a card drawn too small for them: the rest of its
 * header is left to grab, and none of them is pressed by a grab that lands a little off.
 */
export function CardActionsMenu({
  cardName,
  boardFocusTarget,
  onShow,
  ...menu
}: CardMenu & {
  readonly cardName?: string | undefined;
  /** Told as its items show and as they go. */
  readonly onShow?: ((showing: boolean) => void) | undefined;
}) {
  // Every card on a zoomed-out board has one, and the board renders them all as it pans: closed,
  // the menu holds no items, so it renders again only when it opens.
  const [open, setOpen] = useState(false);
  const [showing, setShowing] = useState(false);
  const [choseAction, setChoseAction] = useState(false);
  if (isEmpty(menu)) return null;
  return (
    <Menu
      open={open}
      onOpenChange={(next, details) => {
        setChoseAction(!next && details.reason === "item-press");
        setOpen(next);
        if (next) {
          setShowing(true);
          onShow?.(true);
        }
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          setShowing(false);
          onShow?.(false);
        }
      }}
    >
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={cardName === undefined ? "Card actions" : `Actions for ${cardName}`}
            className={BOARD_ICON_BUTTON_CLASS}
            onPointerDown={stopPointer}
          />
        }
      >
        <EllipsisIcon className="size-3.5" />
      </MenuTrigger>
      <MenuPopup
        align="end"
        // Only after an action: a target given otherwise would take focus back from whatever the
        // click that closed this menu opened.
        finalFocus={choseAction && boardFocusTarget !== undefined ? boardFocusTarget : true}
      >
        {showing ? <CardMenuItems {...menu} /> : null}
      </MenuPopup>
    </Menu>
  );
}

/**
 * The board's right-click menu, open at a point on screen: a card's own menu first, then groups of
 * the board's entries, with a line between groups and the destructive ones last.
 */
export function BoardContextMenu({
  at,
  card,
  groups,
  collisionPadding,
  onClose,
}: {
  readonly at: { readonly x: number; readonly y: number };
  readonly card: CardMenu | undefined;
  readonly groups: ReadonlyArray<ReadonlyArray<CardAction>>;
  readonly collisionPadding?: ComponentProps<typeof MenuPopup>["collisionPadding"];
  /**
   * Once the menu has closed, so focus given then stays: while it is open it takes focus back. It
   * puts focus back itself; the menu leaves it alone.
   */
  readonly onClose: (choseAction: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const choseAction = useRef(false);
  const parts = [
    ...(card === undefined || isEmpty(card) ? [] : [card]),
    ...groups.filter((group) => group.length > 0).map((actions) => ({ actions })),
  ];
  if (parts.length === 0) return null;
  return (
    <Menu
      open={open}
      onOpenChange={(next, details) => {
        choseAction.current = !next && details.reason === "item-press";
        setOpen(next);
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onClose(choseAction.current);
      }}
    >
      <MenuPopup
        anchor={{ getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) }}
        align="start"
        side="bottom"
        sideOffset={0}
        collisionPadding={collisionPadding}
        finalFocus={false}
      >
        {parts.map((part, index) => (
          <Fragment key={part.actions.map((action) => action.label).join() || "card"}>
            {index === 0 ? null : <MenuSeparator />}
            <CardMenuItems {...part} />
          </Fragment>
        ))}
      </MenuPopup>
    </Menu>
  );
}
