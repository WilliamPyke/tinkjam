import { MenuItem } from "../../ui/menu";
import type { SlideStarter } from "./slideStarters";
import { SlideThumb } from "./SlideThumb";

const THUMB_WIDTH = 96;

/**
 * One starter in the Slides tool's menu: its first slide, its name and what it holds. The menu
 * draws its items only while it is open, so the thumbnails load only then.
 */
export function SlideStarterItem({
  starter,
  onPick,
}: {
  readonly starter: SlideStarter;
  readonly onPick: () => void;
}) {
  return (
    <MenuItem data-slide-starter={starter.id} onClick={onPick}>
      <span className="flex items-center gap-3">
        <span className="shrink-0 overflow-hidden rounded-sm ring-1 ring-border">
          <SlideThumb body={starter.cover()} width={THUMB_WIDTH} />
        </span>
        <span className="flex min-w-0 flex-col">
          {starter.name}
          <span className="text-xs text-muted-foreground">{starter.description}</span>
        </span>
      </span>
    </MenuItem>
  );
}
