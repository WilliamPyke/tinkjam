import {
  AlignCenterIcon,
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignHorizontalDistributeCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AlignVerticalDistributeCenterIcon,
  ArrowDownToLineIcon,
  ArrowDownIcon,
  ArrowUpToLineIcon,
  ArrowUpIcon,
  CopyIcon,
  EyeOffIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  GroupIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  LockIcon,
  RotateCwIcon,
  Trash2Icon,
  UnderlineIcon,
  UngroupIcon,
  UnlinkIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import { Toggle } from "../../ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import {
  type SlideAlign,
  type SlideList,
  type SlideSelection,
  type SlideSizing,
  slideImageAddress,
} from "./slideEdit.logic";
import {
  ChoiceField,
  ColorField,
  FieldRow,
  LabelledField,
  NumberField,
  PanelSection,
  Tip,
} from "./SlideFields";

/** A change the panel asks the frame to make to what is selected, or to the slide. */
export interface SlideStyleChange {
  readonly size?: number;
  readonly weight?: 400 | 600 | 700;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly color?: string;
  readonly align?: SlideAlign;
  readonly lineHeight?: number;
  readonly letterSpacing?: number;
  readonly list?: SlideList;
  readonly sizing?: SlideSizing;
  readonly fill?: string;
  readonly radius?: number;
  readonly borderColor?: string;
  readonly borderWidth?: number;
  readonly shadow?: boolean;
  readonly opacity?: number;
  readonly rotation?: number;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
  readonly fit?: "cover" | "contain";
  readonly src?: string;
  readonly strokeWidth?: number;
  readonly arrow?: boolean;
  readonly background?: string;
}

export type SlideArrangeHow =
  | "left"
  | "center"
  | "right"
  | "top"
  | "middle"
  | "bottom"
  | "distribute-x"
  | "distribute-y"
  | "group"
  | "ungroup";

export interface SlideDesignProps {
  readonly selection: SlideSelection | null;
  readonly slide: { readonly name: string; readonly skipped: boolean };
  readonly onStyle: (change: SlideStyleChange, tag?: string | null) => void;
  readonly onArrange: (how: SlideArrangeHow, against: "slide" | "selection") => void;
  readonly onOrder: (to: "forward" | "backward" | "front" | "back") => void;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
  readonly onFlag: (flag: "lock" | "hide") => void;
  readonly onName: (name: string) => void;
  readonly onSkip: (skip: boolean) => void;
  /** Puts an image file in place of the selected image; absent where images go by address only. */
  readonly onReplacePicture?: ((file: File) => void) | undefined;
}

const WEIGHTS = [
  { value: "400", label: "Regular" },
  { value: "600", label: "Semibold" },
  { value: "700", label: "Bold" },
] as const;

const weightOf = (weight: number) =>
  WEIGHTS.reduce((best, choice) =>
    Math.abs(Number(choice.value) - weight) < Math.abs(Number(best.value) - weight) ? choice : best,
  ).value;

const KIND_NAMES: Readonly<Record<string, string>> = {
  text: "Text",
  note: "Note",
  shape: "Shape",
  image: "Image",
  line: "Line",
  group: "Group",
  other: "Element",
};

const SIZINGS: ReadonlyArray<{ readonly value: SlideSizing; readonly label: string }> = [
  { value: "auto-width", label: "Grow wider" },
  { value: "auto-height", label: "Grow taller" },
  { value: "fixed", label: "Fixed size" },
];

/** The Design tab: what is selected, or the slide itself when nothing is. */
export function SlideDesign(props: SlideDesignProps) {
  const { selection } = props;
  if (selection === null || selection.count === 0) return <SlideSettings {...props} />;
  return <SelectionSettings {...props} selection={selection} />;
}

function SlideSettings({ selection, slide, onStyle, onName, onSkip }: SlideDesignProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== slide.name) onName(draft);
    setDraft(null);
  };
  return (
    <PanelSection title="Slide">
      <LabelledField label="Name">
        <Input
          nativeInput
          size="compact"
          aria-label="Slide name"
          value={draft ?? slide.name}
          placeholder="Untitled"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") setDraft(null);
          }}
        />
      </LabelledField>
      <LabelledField label="Background">
        <ColorField
          wide
          label="Background"
          value={selection?.background ?? ""}
          onPick={(background, tag) => onStyle({ background }, tag)}
        />
      </LabelledField>
      <label className="flex items-center justify-between gap-2 pt-1 text-xs">
        Skip this slide when presenting
        <Switch size="sm" checked={slide.skipped} onCheckedChange={onSkip} />
      </label>
    </PanelSection>
  );
}

function SelectionSettings({
  selection,
  onStyle,
  onArrange,
  onOrder,
  onDuplicate,
  onDelete,
  onFlag,
  onReplacePicture,
}: SlideDesignProps & { readonly selection: SlideSelection }) {
  const [ratioLocked, setRatioLocked] = useState(false);
  const [toSlide, setToSlide] = useState(false);
  const one = selection.count === 1;
  const { box, text, kind } = selection;
  const title = one ? (KIND_NAMES[kind ?? "other"] ?? "Element") : `${selection.count} selected`;
  const against = one || toSlide ? "slide" : "selection";
  const ratio = box === null || box.height === 0 ? 1 : box.width / box.height;
  return (
    <>
      <PanelSection
        title={title}
        action={
          <div className="flex items-center gap-0.5">
            <Tip label={selection.locked ? "Unlock  Ctrl+Shift+L" : "Lock  Ctrl+Shift+L"}>
              <Toggle
                size="xs"
                variant="ghost"
                aria-label="Lock"
                pressed={selection.locked}
                onPressedChange={() => onFlag("lock")}
              >
                <LockIcon />
              </Toggle>
            </Tip>
            <Tip label="Hide  Ctrl+Shift+H">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Hide"
                onClick={() => onFlag("hide")}
              >
                <EyeOffIcon />
              </Button>
            </Tip>
            <Tip label="Duplicate  Ctrl+D">
              <Button size="icon-xs" variant="ghost" aria-label="Duplicate" onClick={onDuplicate}>
                <CopyIcon />
              </Button>
            </Tip>
            <Tip label="Delete  Del">
              <Button
                size="icon-xs"
                variant="ghost-destructive"
                aria-label="Delete"
                onClick={onDelete}
              >
                <Trash2Icon />
              </Button>
            </Tip>
          </div>
        }
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center">
            <AlignButton
              label="Align left  Alt+A"
              how="left"
              onArrange={onArrange}
              against={against}
            >
              <AlignStartVerticalIcon />
            </AlignButton>
            <AlignButton
              label="Align centre  Alt+H"
              how="center"
              onArrange={onArrange}
              against={against}
            >
              <AlignCenterVerticalIcon />
            </AlignButton>
            <AlignButton
              label="Align right  Alt+D"
              how="right"
              onArrange={onArrange}
              against={against}
            >
              <AlignEndVerticalIcon />
            </AlignButton>
            <AlignButton label="Align top  Alt+W" how="top" onArrange={onArrange} against={against}>
              <AlignStartHorizontalIcon />
            </AlignButton>
            <AlignButton
              label="Align middle  Alt+V"
              how="middle"
              onArrange={onArrange}
              against={against}
            >
              <AlignCenterHorizontalIcon />
            </AlignButton>
            <AlignButton
              label="Align bottom  Alt+S"
              how="bottom"
              onArrange={onArrange}
              against={against}
            >
              <AlignEndHorizontalIcon />
            </AlignButton>
          </div>
          {selection.count >= 3 ? (
            <div className="flex items-center">
              <AlignButton
                label="Space evenly across"
                how="distribute-x"
                onArrange={onArrange}
                against="selection"
              >
                <AlignHorizontalDistributeCenterIcon />
              </AlignButton>
              <AlignButton
                label="Space evenly down"
                how="distribute-y"
                onArrange={onArrange}
                against="selection"
              >
                <AlignVerticalDistributeCenterIcon />
              </AlignButton>
            </div>
          ) : null}
        </div>
        {one ? null : (
          <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            Line up with the slide
            <Switch size="sm" checked={toSlide} onCheckedChange={setToSlide} />
          </label>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-center gap-2">
          <NumberField
            label="X"
            prefix="X"
            value={box === null ? null : Math.round(box.x)}
            least={-20_000}
            most={20_000}
            onCommit={(x, tag) => onStyle({ x }, tag)}
          />
          <NumberField
            label="Y"
            prefix="Y"
            value={box === null ? null : Math.round(box.y)}
            least={-20_000}
            most={20_000}
            onCommit={(y, tag) => onStyle({ y }, tag)}
          />
          <span aria-hidden />
        </div>
        {kind === "line" ? null : (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-center gap-2">
            <NumberField
              label="Width"
              prefix="W"
              value={box === null || !one ? null : Math.round(box.width)}
              mixed={!one}
              least={1}
              most={20_000}
              onCommit={(w, tag) =>
                onStyle(ratioLocked ? { w, h: Math.round(w / ratio) } : { w }, tag)
              }
            />
            <NumberField
              label="Height"
              prefix="H"
              value={box === null || !one ? null : Math.round(box.height)}
              mixed={!one}
              least={1}
              most={20_000}
              onCommit={(h, tag) =>
                onStyle(ratioLocked ? { h, w: Math.round(h * ratio) } : { h }, tag)
              }
            />
            <Tip label={ratioLocked ? "Keep shape: on" : "Keep shape: off"}>
              <Toggle
                size="xs"
                variant="ghost"
                aria-label="Keep shape"
                pressed={ratioLocked}
                onPressedChange={setRatioLocked}
              >
                {ratioLocked ? <LinkIcon /> : <UnlinkIcon />}
              </Toggle>
            </Tip>
          </div>
        )}
        {one && selection.rotation !== null ? (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
            <NumberField
              label="Rotation"
              prefix={<RotateCwIcon />}
              value={selection.rotation}
              least={-360}
              most={360}
              suffix="°"
              onCommit={(rotation, tag) => onStyle({ rotation }, tag)}
            />
            <div className="flex items-center justify-end gap-0.5">
              <Tip label="Flip across">
                <Toggle
                  size="xs"
                  variant="ghost"
                  aria-label="Flip across"
                  pressed={selection.flip.x}
                  onPressedChange={(flipX) => onStyle({ flipX })}
                >
                  <FlipHorizontal2Icon />
                </Toggle>
              </Tip>
              <Tip label="Flip upside down">
                <Toggle
                  size="xs"
                  variant="ghost"
                  aria-label="Flip upside down"
                  pressed={selection.flip.y}
                  onPressedChange={(flipY) => onStyle({ flipY })}
                >
                  <FlipVertical2Icon />
                </Toggle>
              </Tip>
            </div>
          </div>
        ) : null}
      </PanelSection>
      <PanelSection title="Layer">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center">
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
            <Tip label="Bring to front  Ctrl+Shift+]">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Bring to front"
                onClick={() => onOrder("front")}
              >
                <ArrowUpToLineIcon />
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
            <Tip label="Send to back  Ctrl+Shift+[">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Send to back"
                onClick={() => onOrder("back")}
              >
                <ArrowDownToLineIcon />
              </Button>
            </Tip>
          </div>
          {kind === "group" ? (
            <Button
              size="compact"
              variant="outline"
              onClick={() => onArrange("ungroup", "selection")}
            >
              <UngroupIcon />
              Ungroup
            </Button>
          ) : !one ? (
            <Button
              size="compact"
              variant="outline"
              onClick={() => onArrange("group", "selection")}
            >
              <GroupIcon />
              Group
            </Button>
          ) : null}
        </div>
        <FieldRow>
          <NumberField
            label="Opacity"
            prefix="Opacity"
            value={selection.opacity}
            mixed={!one}
            least={0}
            most={100}
            suffix="%"
            onCommit={(opacity, tag) => onStyle({ opacity }, tag)}
          />
          {one && selection.radius !== null ? (
            <NumberField
              label="Corner radius"
              prefix="Corners"
              value={selection.radius}
              least={0}
              most={1000}
              onCommit={(radius, tag) => onStyle({ radius }, tag)}
            />
          ) : null}
        </FieldRow>
      </PanelSection>
      {text !== null && one ? <TextSettings text={text} onStyle={onStyle} /> : null}
      {one && selection.line !== null ? (
        <PanelSection title="Line">
          <FieldRow>
            <ColorField
              wide
              label="Line colour"
              value={selection.fill ?? ""}
              onPick={(fill, tag) => onStyle({ fill }, tag)}
            />
            <NumberField
              label="Line width"
              prefix="Width"
              value={selection.line.width}
              least={1}
              most={80}
              onCommit={(strokeWidth, tag) => onStyle({ strokeWidth }, tag)}
            />
          </FieldRow>
          <label className="flex items-center justify-between gap-2 text-xs">
            Arrowhead
            <Switch
              size="sm"
              checked={selection.line.arrow}
              onCheckedChange={(arrow) => onStyle({ arrow })}
            />
          </label>
        </PanelSection>
      ) : null}
      {one && selection.fill !== null && kind !== "line" ? (
        <PanelSection title="Fill">
          <ColorField
            wide
            label="Fill"
            value={selection.fill}
            onPick={(fill, tag) => onStyle({ fill }, tag)}
          />
        </PanelSection>
      ) : null}
      {one && selection.border !== null ? (
        <PanelSection title="Border">
          <FieldRow>
            <ColorField
              wide
              label="Border colour"
              value={selection.border.width === 0 ? "" : selection.border.color}
              onPick={(borderColor, tag) => onStyle({ borderColor }, tag)}
            />
            <NumberField
              label="Border width"
              prefix="Width"
              value={selection.border.width}
              least={0}
              most={200}
              onCommit={(borderWidth, tag) => onStyle({ borderWidth }, tag)}
            />
          </FieldRow>
          {selection.shadow === null ? null : (
            <label className="flex items-center justify-between gap-2 text-xs">
              Shadow
              <Switch
                size="sm"
                checked={selection.shadow}
                onCheckedChange={(shadow) => onStyle({ shadow })}
              />
            </label>
          )}
        </PanelSection>
      ) : null}
      {one && selection.image !== null ? (
        <ImageSettings
          image={selection.image}
          onStyle={onStyle}
          onReplacePicture={onReplacePicture}
        />
      ) : null}
    </>
  );
}

function AlignButton({
  label,
  how,
  against,
  onArrange,
  children,
}: {
  readonly label: string;
  readonly how: SlideArrangeHow;
  readonly against: "slide" | "selection";
  readonly onArrange: SlideDesignProps["onArrange"];
  readonly children: React.ReactNode;
}) {
  return (
    <Tip label={label}>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={label.split("  ")[0]}
        onClick={() => onArrange(how, against)}
      >
        {children}
      </Button>
    </Tip>
  );
}

function TextSettings({
  text,
  onStyle,
}: {
  readonly text: NonNullable<SlideSelection["text"]>;
  readonly onStyle: SlideDesignProps["onStyle"];
}) {
  return (
    <PanelSection title="Text">
      <div className="grid grid-cols-[minmax(0,1fr)_9rem] gap-2">
        <NumberField
          label="Text size"
          prefix="Size"
          value={text.size}
          least={4}
          most={800}
          onCommit={(size, tag) => onStyle({ size }, tag)}
        />
        <ChoiceField
          label="Text weight"
          value={weightOf(text.weight)}
          choices={WEIGHTS}
          onPick={(weight) =>
            onStyle({ weight: Number(weight) === 700 ? 700 : Number(weight) === 600 ? 600 : 400 })
          }
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <ColorField
          label="Text colour"
          value={text.color}
          onPick={(color, tag) => onStyle({ color }, tag)}
        />
        <div className="flex items-center gap-0.5">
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
          <Tip label="Underline">
            <Toggle
              size="xs"
              variant="ghost"
              aria-label="Underline"
              pressed={text.underline}
              onPressedChange={(underline) => onStyle({ underline })}
            >
              <UnderlineIcon />
            </Toggle>
          </Tip>
        </div>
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
          <ToggleGroupItem value="left" aria-label="Align text left">
            <AlignLeftIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="center" aria-label="Align text centre">
            <AlignCenterIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="right" aria-label="Align text right">
            <AlignRightIcon />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <FieldRow>
        <NumberField
          label="Line height"
          prefix="Line"
          value={text.lineHeight}
          least={0.5}
          most={4}
          step={0.05}
          decimals={2}
          onCommit={(lineHeight, tag) => onStyle({ lineHeight }, tag)}
        />
        <NumberField
          label="Letter spacing"
          prefix="Letter"
          value={text.letterSpacing}
          least={-50}
          most={200}
          step={0.5}
          decimals={1}
          onCommit={(letterSpacing, tag) => onStyle({ letterSpacing }, tag)}
        />
      </FieldRow>
      <div className="flex items-center justify-between gap-2">
        <ToggleGroup
          variant="default"
          size="xs"
          aria-label="List"
          disabled={text.list === null}
          value={[text.list ?? "none"]}
          onValueChange={(value) => {
            const list = value[0] ?? "none";
            if (list === "none" || list === "bullets" || list === "numbers") onStyle({ list });
          }}
        >
          <Tip label="Bullets">
            <ToggleGroupItem value="bullets" aria-label="Bullets">
              <ListIcon />
            </ToggleGroupItem>
          </Tip>
          <Tip label="Numbers">
            <ToggleGroupItem value="numbers" aria-label="Numbers">
              <ListOrderedIcon />
            </ToggleGroupItem>
          </Tip>
        </ToggleGroup>
        <div className="w-36">
          <ChoiceField
            label="Text box"
            value={text.sizing}
            choices={SIZINGS}
            onPick={(sizing) => onStyle({ sizing })}
          />
        </div>
      </div>
    </PanelSection>
  );
}

function ImageSettings({
  image,
  onStyle,
  onReplacePicture,
}: {
  readonly image: NonNullable<SlideSelection["image"]>;
  readonly onStyle: SlideDesignProps["onStyle"];
  readonly onReplacePicture: SlideDesignProps["onReplacePicture"];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const replace = () => {
    const url = slideImageAddress(address);
    if (url === null) {
      setProblem("Use an image address that starts with https://");
      return;
    }
    setProblem(null);
    setAddress("");
    onStyle({ src: url });
  };
  return (
    <PanelSection title="Image">
      <ToggleGroup
        variant="segmented"
        aria-label="Image fit"
        value={[image.fit]}
        onValueChange={(value) => {
          const fit = value[0];
          if (fit === "cover" || fit === "contain") onStyle({ fit });
        }}
      >
        <ToggleGroupItem value="cover">Fill</ToggleGroupItem>
        <ToggleGroupItem value="contain">Fit</ToggleGroupItem>
      </ToggleGroup>
      {onReplacePicture === undefined ? null : (
        <>
          <Button size="compact" variant="outline" onClick={() => fileRef.current?.click()}>
            Replace with a file
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== undefined) onReplacePicture(file);
            }}
          />
        </>
      )}
      <form
        className="flex flex-col gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          replace();
        }}
      >
        <div className="flex gap-1.5">
          <Input
            nativeInput
            size="compact"
            aria-label="New image address"
            placeholder="https://"
            value={address}
            aria-invalid={problem !== null}
            onChange={(event) => setAddress(event.target.value)}
          />
          <Button size="compact" variant="outline" type="submit" disabled={address.trim() === ""}>
            Replace
          </Button>
        </div>
        {problem === null ? null : <p className="text-xs text-destructive-foreground">{problem}</p>}
      </form>
    </PanelSection>
  );
}
