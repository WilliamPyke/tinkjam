import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignHorizontalSpaceAroundIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AlignVerticalSpaceAroundIcon,
} from "lucide-react";
import type { ComponentType } from "react";

import { isMacPlatform } from "~/lib/utils";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuShortcut, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  BOARD_ARRANGE_KEYS,
  BOARD_DISTRIBUTE_MIN,
  type BoardArrangement,
} from "./boardAlign.logic";
import { type BoardKey, boardKeyLabel } from "./boardShortcuts";

/** Each way to line up or space out a selection, as its menus name and draw it. */
const BOARD_ARRANGEMENTS: ReadonlyArray<{
  readonly how: BoardArrangement;
  readonly label: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly key?: BoardKey;
}> = (
  [
    ["left", "Align left", AlignStartVerticalIcon],
    ["centre", "Align horizontal centres", AlignCenterVerticalIcon],
    ["right", "Align right", AlignEndVerticalIcon],
    ["top", "Align top", AlignStartHorizontalIcon],
    ["middle", "Align vertical middles", AlignCenterHorizontalIcon],
    ["bottom", "Align bottom", AlignEndHorizontalIcon],
    ["across", "Distribute horizontally", AlignHorizontalSpaceAroundIcon],
    ["down", "Distribute vertically", AlignVerticalSpaceAroundIcon],
  ] as const
).map(([how, label, icon]) => {
  const key = BOARD_ARRANGE_KEYS.find((one) => one.how === how);
  return {
    how,
    label,
    icon,
    ...(key === undefined ? {} : { key: { key: key.letter, alt: true, shift: key.shift } }),
  };
});

const isDistribution = (how: BoardArrangement) => how === "across" || how === "down";

/** The arrangements a selection of `count` can take. */
export const boardArrangementsFor = (count: number) =>
  BOARD_ARRANGEMENTS.filter(({ how }) => count >= (isDistribution(how) ? BOARD_DISTRIBUTE_MIN : 2));

export const boardArrangeKeyLabel = (key: BoardKey) =>
  boardKeyLabel(key, typeof navigator !== "undefined" && isMacPlatform(navigator.platform));

/** Align in the selection's bar: a button with a menu of the ways to line the cards up. */
export function BoardAlignMenu({
  count,
  docked,
  onArrange,
}: {
  /** How many are selected. */
  readonly count: number;
  /** The bar is docked: an icon only. */
  readonly docked: boolean;
  readonly onArrange: (how: BoardArrangement) => void;
}) {
  const offered = boardArrangementsFor(count);
  if (offered.length === 0) return null;
  const item = ({ how, label, icon: Icon, key }: (typeof offered)[number]) => (
    <MenuItem key={how} onClick={() => onArrange(how)}>
      <Icon />
      {label}
      {key === undefined ? null : <MenuShortcut>{boardArrangeKeyLabel(key)}</MenuShortcut>}
    </MenuItem>
  );
  return (
    <Menu>
      {docked ? (
        <MenuTrigger render={<Button size="icon-lg" variant="ghost-muted" aria-label="Align" />}>
          <AlignStartVerticalIcon />
        </MenuTrigger>
      ) : (
        // Like the bar's other actions: an icon, named in its tooltip.
        <Tooltip>
          <TooltipTrigger
            delay={200}
            render={
              <MenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label="Align" />} />
            }
          >
            <AlignStartVerticalIcon />
          </TooltipTrigger>
          <TooltipPopup side="top">Align</TooltipPopup>
        </Tooltip>
      )}
      <MenuPopup align="center" side={docked ? "top" : "bottom"}>
        {offered.filter(({ how }) => !isDistribution(how)).map(item)}
        {offered.some(({ how }) => isDistribution(how)) ? <MenuSeparator /> : null}
        {offered.filter(({ how }) => isDistribution(how)).map(item)}
      </MenuPopup>
    </Menu>
  );
}
