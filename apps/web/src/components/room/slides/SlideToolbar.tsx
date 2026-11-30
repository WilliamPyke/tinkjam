import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  CopyIcon,
  ItalicIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Toggle } from "../../ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { SLIDE_PAINTS, type SlideAlign, type SlideSelection } from "./slideEdit.logic";

/** A change the toolbar asks the frame to make to what is selected, or to the slide. */
export interface SlideStyleChange {
  readonly size?: number;
  readonly weight?: 400 | 600 | 700;
  readonly italic?: boolean;
  readonly color?: string;
  readonly align?: SlideAlign;
  readonly fill?: string;
  readonly radius?: number;
  readonly background?: string;
}

const SIZES = [12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128];
const WEIGHTS = [
  { value: 400, label: "Regular" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
] as const;

const weightOf = (weight: number) =>
  WEIGHTS.reduce((best, choice) =>
    Math.abs(choice.value - weight) < Math.abs(best.value - weight) ? choice : best,
  );

const KIND_NAMES: Readonly<Record<string, string>> = {
  text: "Text",
  note: "Note",
  shape: "Shape",
  image: "Image",
  other: "Element",
};

function Labelled({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

function Tip({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** A number typed in a small field, applied on Enter or when the field is left. */
function NumberInput({
  label,
  value,
  least,
  most,
  onCommit,
}: {
  readonly label: string;
  readonly value: number;
  readonly least: number;
  readonly most: number;
  readonly onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const number = Number(draft);
    setDraft(null);
    if (Number.isFinite(number) && draft.trim() !== "" && number !== value) {
      onCommit(Math.min(most, Math.max(least, Math.round(number))));
    }
  };
  return (
    <div className="w-14">
      <Input
        nativeInput
        size="compact"
        type="number"
        aria-label={label}
        value={draft ?? String(Math.round(value))}
        min={least}
        max={most}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setDraft(null);
        }}
      />
    </div>
  );
}

/** A colour: the board's paints, then any colour. */
function SlideColor({
  label,
  value,
  onPick,
}: {
  readonly label: string;
  /** `#rrggbb`, or empty for none. */
  readonly value: string;
  readonly onPick: (color: string) => void;
}) {
  const name = SLIDE_PAINTS.find((paint) => paint.value === value)?.name ?? (value || "None");
  return (
    <Popover>
      <Tip label={label}>
        <PopoverTrigger
          render={
            <Button
              size="compact"
              variant="ghost"
              aria-label={`${label}: ${name}`}
              data-slide-color={label}
            />
          }
        >
          <span
            aria-hidden
            className="size-4 rounded-full ring-1 ring-foreground/15 ring-inset"
            style={{ background: value || "transparent" }}
          />
          <ChevronDownIcon />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact" align="start">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {SLIDE_PAINTS.map((paint) => (
              <button
                key={paint.value}
                type="button"
                aria-label={paint.name}
                aria-pressed={paint.value === value}
                className="size-7 cursor-pointer rounded-full ring-1 ring-foreground/15 ring-inset outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-primary"
                style={{ background: paint.value }}
                onClick={() => onPick(paint.value)}
              />
            ))}
            <label
              className="relative grid size-7 cursor-pointer place-items-center overflow-hidden rounded-full ring-1 ring-foreground/15 ring-inset focus-within:ring-2 focus-within:ring-ring"
              style={{
                background:
                  "conic-gradient(#ff5f5f, #ffd84d, #61d67b, #4dc3ff, #8b6dff, #ff5fbf, #ff5f5f)",
              }}
            >
              <span className="sr-only">Custom colour</span>
              <input
                type="color"
                className="absolute inset-0 cursor-pointer opacity-0"
                value={value || "#ffffff"}
                onChange={(event) => onPick(event.target.value)}
              />
            </label>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The controls for what is selected on the slide, docked under the top bar so they never cover
 * it: text, fill and corners as they apply, then order, duplicate and delete. With nothing
 * selected, the slide's background.
 */
export function SlideProperties({
  selection,
  onStyle,
  onOrder,
  onKey,
}: {
  readonly selection: SlideSelection | null;
  readonly onStyle: (change: SlideStyleChange) => void;
  readonly onOrder: (to: "forward" | "backward") => void;
  readonly onKey: (key: string, mod: boolean) => void;
}) {
  if (selection === null || selection.count === 0) {
    return (
      <div className="flex min-w-0 items-center gap-3">
        <span className="text-xs font-medium">Slide</span>
        <Labelled label="Background">
          <SlideColor
            label="Background"
            value={selection?.background ?? ""}
            onPick={(background) => onStyle({ background })}
          />
        </Labelled>
      </div>
    );
  }
  const { text, kind } = selection;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="me-2 text-xs font-medium">
        {selection.count > 1
          ? `${selection.count} selected`
          : (KIND_NAMES[kind ?? "other"] ?? "Element")}
      </span>
      {text === null || selection.count > 1 ? null : (
        <>
          <NumberInput
            key={text.size}
            label="Text size"
            value={text.size}
            least={4}
            most={800}
            onCommit={(size) => onStyle({ size })}
          />
          <Menu>
            <Tip label="Text sizes">
              <MenuTrigger
                render={<Button size="icon-xs" variant="ghost" aria-label="Text sizes" />}
              >
                <ChevronDownIcon />
              </MenuTrigger>
            </Tip>
            <MenuPopup align="start">
              <MenuRadioGroup
                value={Math.round(text.size)}
                onValueChange={(size: number) => onStyle({ size })}
              >
                {SIZES.map((size) => (
                  <MenuRadioItem key={size} value={size} closeOnClick>
                    {size}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
          <Menu>
            <MenuTrigger
              render={<Button size="compact" variant="ghost" aria-label="Text weight" />}
            >
              {weightOf(text.weight).label}
              <ChevronDownIcon />
            </MenuTrigger>
            <MenuPopup align="start">
              <MenuRadioGroup
                value={weightOf(text.weight).value}
                onValueChange={(weight: 400 | 600 | 700) => onStyle({ weight })}
              >
                {WEIGHTS.map((weight) => (
                  <MenuRadioItem key={weight.value} value={weight.value} closeOnClick>
                    {weight.label}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
          <Tip label="Italic">
            <Toggle
              size="xs"
              variant="ghost"
              aria-label="Italic"
              pressed={text.italic}
              onPressedChange={(italic) => onStyle({ italic })}
            >
              <ItalicIcon />
            </Toggle>
          </Tip>
          <SlideColor
            label="Text colour"
            value={text.color}
            onPick={(color) => onStyle({ color })}
          />
          <ToggleGroup
            variant="default"
            size="xs"
            aria-label="Alignment"
            value={[text.align]}
            onValueChange={(value) => {
              const align = value[0];
              if (align === "left" || align === "center" || align === "right") onStyle({ align });
            }}
          >
            <ToggleGroupItem value="left" aria-label="Align left">
              <AlignLeftIcon />
            </ToggleGroupItem>
            <ToggleGroupItem value="center" aria-label="Align centre">
              <AlignCenterIcon />
            </ToggleGroupItem>
            <ToggleGroupItem value="right" aria-label="Align right">
              <AlignRightIcon />
            </ToggleGroupItem>
          </ToggleGroup>
        </>
      )}
      {selection.fill === null || selection.count > 1 ? null : (
        <>
          <Divider />
          <Labelled label="Fill">
            <SlideColor label="Fill" value={selection.fill} onPick={(fill) => onStyle({ fill })} />
          </Labelled>
        </>
      )}
      {selection.radius === null || selection.count > 1 ? null : (
        <Labelled label="Corners">
          <NumberInput
            key={selection.radius}
            label="Corner radius"
            value={selection.radius}
            least={0}
            most={1000}
            onCommit={(radius) => onStyle({ radius })}
          />
        </Labelled>
      )}
      <Divider />
      <Tip label="Bring forward  Ctrl+]">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Bring forward"
          onClick={() => onOrder("forward")}
        >
          <ArrowUpIcon />
        </Button>
      </Tip>
      <Tip label="Send backward  Ctrl+[">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Send backward"
          onClick={() => onOrder("backward")}
        >
          <ArrowDownIcon />
        </Button>
      </Tip>
      <Tip label="Duplicate  Ctrl+D">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Duplicate"
          onClick={() => onKey("d", true)}
        >
          <CopyIcon />
        </Button>
      </Tip>
      <Tip label="Delete">
        <Button
          size="icon-xs"
          variant="ghost-destructive"
          aria-label="Delete"
          onClick={() => onKey("Delete", false)}
        >
          <Trash2Icon />
        </Button>
      </Tip>
    </div>
  );
}
