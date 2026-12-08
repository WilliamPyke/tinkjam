import {
  AlignCenterIcon,
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignHorizontalDistributeCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AlignVerticalDistributeCenterIcon,
  AlignVerticalJustifyCenterIcon,
  AlignVerticalJustifyEndIcon,
  AlignVerticalJustifyStartIcon,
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
  Link2OffIcon,
  LinkIcon,
  ListIcon,
  ListIndentDecreaseIcon,
  ListIndentIncreaseIcon,
  ListOrderedIcon,
  LockIcon,
  RotateCwIcon,
  StrikethroughIcon,
  Trash2Icon,
  UnderlineIcon,
  UngroupIcon,
  UnlinkIcon,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import { Switch } from "../../ui/switch";
import { Toggle } from "../../ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import {
  type SlideAlign,
  type SlideList,
  type SlideSelection,
  type SlideSizing,
  type SlideVerticalAlign,
  slideImageAddress,
} from "./slideEdit.logic";
import type { RoomChart } from "@t3tools/shared/roomSlideChart";

import { type SlideTableChange, slideCharts } from "./slideBlocks.logic";
import { SlideChartDesign } from "./SlideChartDesign";
import type { SlidePoll } from "./slidePoll.logic";
import { SlidePollDesign } from "./SlidePollDesign";
import { SlidePlayDesign, type SlidePlayPictureUpload } from "./SlidePlayDesign";
import type { RoomSlidePlaySettings } from "@t3tools/shared/roomSlidePlay";
import {
  SLIDE_FONT_GROUPS,
  SLIDE_FONTS,
  SLIDE_WEIGHTS,
  type SlideWeight,
  slideFontPreviewHref,
  slideFontWeights,
  slideLinkAddress,
} from "./slideText.logic";
import {
  ChoiceField,
  ColorField,
  FieldRow,
  LabelledField,
  NumberField,
  PanelSection,
  Tip,
} from "./SlideFields";
import { DescribeField, SlideMediaDesign } from "./SlideMediaDesign";
import type { SlideBackdrop } from "./slideGradient.logic";
import type { SlideLineDash, SlideLineHead, SlideLineRoute } from "./slideConnector.logic";
import { SlideLineDesign } from "./SlideLineDesign";
import {
  SlideBackdropField,
  SlidePaintField,
  slideGradientCss,
  slideGradientOf,
} from "./SlideGradientDesign";
import { SlideTableDesign } from "./SlideTableDesign";

/** A change the panel asks the frame to make to what is selected, or to the slide. */
export interface SlideStyleChange {
  readonly size?: number;
  readonly weight?: SlideWeight;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly strike?: boolean;
  /** An offered family by name, or the theme's `var(--tj-heading)` or `var(--tj-body)`. */
  readonly font?: string;
  /** An address from `slideLinkAddress`, or empty to take the link off. */
  readonly link?: string;
  readonly color?: string;
  readonly align?: SlideAlign;
  readonly valign?: SlideVerticalAlign;
  readonly paragraph?: number;
  /** A list item a step in (1) or out (-1), where the cursor is. */
  readonly indent?: 1 | -1;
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
  /** A gradient fill as CSS (`slideGradientKit().css`). */
  readonly gradient?: string;
  /** The slide's whole background, in place of what it had. */
  readonly backdrop?: SlideBackdrop;
  /** A line's path, the heads at its start and end, its dashes and the words on it. */
  readonly route?: SlideLineRoute;
  readonly headA?: SlideLineHead;
  readonly headB?: SlideLineHead;
  readonly dash?: SlideLineDash;
  readonly label?: string;
  /** Crop mode for the selected image: in, out keeping or dropping the crop, or the whole picture. */
  readonly crop?: "start" | "done" | "cancel" | "reset";
  /** How far in the picture is while cropping: 1 just covers the frame. */
  readonly cropZoom?: number;
  readonly shape?: "rectangle" | "rounded" | "circle";
  /** A description for screen readers; empty marks an image or icon as decoration. */
  readonly alt?: string;
  /** Whether a video plays by itself when its slide appears in Present. */
  readonly autoplay?: boolean;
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
  /** The slide theme's heading and body families; null for a slide with no theme. */
  readonly themeFonts: { readonly heading: string; readonly body: string } | null;
  /** Goes up each time the slide asks for the link field (Ctrl+K). */
  readonly linkAsked: number;
  /** `name` is one someone typed, or empty; `heading` names the slide without one. */
  readonly slide: {
    readonly name: string;
    readonly heading: string;
    readonly skipped: boolean;
    /** Where it is in the deck: "3 of 8". */
    readonly at?: string | undefined;
  };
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
  /** More about the slide, shown under its own settings when nothing is selected. */
  readonly slideExtras?: ReactNode;
  readonly onTable?: ((change: SlideTableChange) => void) | undefined;
  readonly onChart?: ((chart: RoomChart) => void) | undefined;
  readonly onPoll?: ((poll: SlidePoll) => void) | undefined;
  readonly onPlayPiece?: ((settings: RoomSlidePlaySettings) => void) | undefined;
  /** Keeps a picture file for an interactive piece; absent where pictures go by address only. */
  readonly onPlayPicture?: SlidePlayPictureUpload | undefined;
  /** Puts an image file behind the slide; absent where images go by address only. */
  readonly onBackgroundPicture?: ((file: File) => void) | undefined;
  /** Gives every slide in the deck the open slide's background, as one step. */
  readonly onBackgroundToAll?: (() => void) | undefined;
}

const THEME_HEADING = "var(--tj-heading)";
const THEME_BODY = "var(--tj-body)";

const GROUP_NAMES: Readonly<Record<string, string>> = {
  Sans: "Sans serif",
  Serif: "Serif",
  Mono: "Monospace",
  Display: "Display",
};

/**
 * Focus moving into the text controls, their menus and popovers included: those are drawn
 * elsewhere in the page, so only React's tree knows they belong here. It keeps a text edit going.
 */
export const textControlFocus = new WeakSet<Event>();

const previewed = new Set<string>();

/** Loads just enough of each family to draw its own name in the font list. */
const previewFonts = (families: ReadonlyArray<string>) => {
  const href = slideFontPreviewHref(families);
  if (previewed.has(href)) return;
  previewed.add(href);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.append(link);
};

const KIND_NAMES: Readonly<Record<string, string>> = {
  text: "Text",
  note: "Note",
  shape: "Shape",
  image: "Image",
  line: "Line",
  group: "Group",
  table: "Table",
  chart: "Chart",
  poll: "Poll",
  play: "Interactive",
  icon: "Icon",
  video: "Video",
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
  if (selection === null || selection.count === 0) {
    return (
      <>
        <SlideSettings {...props} />
        {props.slideExtras}
      </>
    );
  }
  return <SelectionSettings {...props} selection={selection} />;
}

function SlideSettings({
  selection,
  slide,
  onStyle,
  onName,
  onSkip,
  onBackgroundPicture,
  onBackgroundToAll,
}: SlideDesignProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== slide.name) onName(draft);
    setDraft(null);
  };
  return (
    <PanelSection title="Slide" meta={slide.at}>
      <LabelledField label="Name">
        <Input
          nativeInput
          size="compact"
          aria-label="Slide name"
          value={draft ?? slide.name}
          placeholder={slide.heading || "Untitled"}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") setDraft(null);
          }}
        />
      </LabelledField>
      <div className="flex flex-col gap-2">
        <span className="text-ui-sm text-muted-foreground">Background</span>
        <SlideBackdropField
          backdrop={selection?.backdrop ?? { color: "", gradient: null, image: null }}
          solid={selection?.background ?? ""}
          onBackdrop={(backdrop, tag) => onStyle({ backdrop }, tag)}
          onPictureFile={onBackgroundPicture}
          onToAll={onBackgroundToAll}
        />
      </div>
      <label className="flex min-h-7 items-center justify-between gap-2 text-ui-sm text-muted-foreground">
        Skip this slide when presenting
        <Switch size="sm" checked={slide.skipped} onCheckedChange={onSkip} />
      </label>
    </PanelSection>
  );
}

function SelectionSettings({
  selection,
  themeFonts,
  linkAsked,
  onStyle,
  onArrange,
  onOrder,
  onDuplicate,
  onDelete,
  onFlag,
  onReplacePicture,
  onTable,
  onChart,
  onPoll,
  onPlayPiece,
  onPlayPicture,
}: SlideDesignProps & { readonly selection: SlideSelection }) {
  const [ratioLocked, setRatioLocked] = useState(false);
  const [toSlide, setToSlide] = useState(false);
  const one = selection.count === 1;
  const { box, text, kind } = selection;
  const title = one ? (KIND_NAMES[kind ?? "other"] ?? "Element") : `${selection.count} selected`;
  const against = one || toSlide ? "slide" : "selection";
  const ratio = box === null || box.height === 0 ? 1 : box.width / box.height;
  const fixed = selection.locked;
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
            disabled={fixed}
            least={-20_000}
            most={20_000}
            onCommit={(x, tag) => onStyle({ x }, tag)}
          />
          <NumberField
            label="Y"
            prefix="Y"
            value={box === null ? null : Math.round(box.y)}
            disabled={fixed}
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
              disabled={fixed}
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
              disabled={fixed}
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
                disabled={fixed}
                pressed={ratioLocked}
                onPressedChange={setRatioLocked}
              >
                {ratioLocked ? <LinkIcon /> : <UnlinkIcon />}
              </Toggle>
            </Tip>
          </div>
        )}
        {fixed ? (
          <p className="text-xs text-muted-foreground">Locked. Unlock it to move or resize it.</p>
        ) : null}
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
      {one && selection.table !== null && onTable !== undefined ? (
        <SlideTableDesign table={selection.table} onTable={onTable} />
      ) : null}
      {one && selection.chart !== null && onChart !== undefined ? (
        <SlideChartDesign chart={selection.chart} onChart={onChart} />
      ) : null}
      {one && selection.poll != null && onPoll !== undefined ? (
        <SlidePollDesign poll={selection.poll} onPoll={onPoll} />
      ) : null}
      {one && selection.play != null && onPlayPiece !== undefined ? (
        <SlidePlayDesign
          settings={selection.play}
          onChange={onPlayPiece}
          onUpload={onPlayPicture}
        />
      ) : null}
      {one && selection.chart !== null && onChart !== undefined ? (
        <DescribeField
          label="Describe this chart"
          decorative={false}
          value={selection.chart.alt ?? ""}
          onDescribe={(alt) => {
            const chart = selection.chart;
            if (chart !== null) onChart(slideCharts.parse({ ...chart, alt }) ?? chart);
          }}
        />
      ) : null}
      {text !== null && one ? (
        <TextSettings
          text={text}
          editing={selection.editing}
          themeFonts={themeFonts}
          linkAsked={linkAsked}
          onStyle={onStyle}
        />
      ) : null}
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
          <SlideLineDesign line={selection.line} onStyle={onStyle} />
        </PanelSection>
      ) : null}
      {one && selection.fill !== null && kind !== "line" && kind !== "icon" ? (
        <PanelSection title="Fill">
          <SlidePaintField
            label="Fill"
            solid={selection.fill}
            gradient={slideGradientOf(selection.gradient)}
            onSolid={(fill, tag) => onStyle({ fill }, tag)}
            onGradient={(gradient, tag) => onStyle({ gradient: slideGradientCss(gradient) }, tag)}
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
      {one &&
      selection.media !== null &&
      (kind === "image" || kind === "icon" || kind === "video") ? (
        <SlideMediaDesign
          kind={kind}
          media={selection.media}
          fill={selection.fill}
          onStyle={onStyle}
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
  editing,
  themeFonts,
  linkAsked,
  onStyle,
}: Pick<SlideDesignProps, "themeFonts" | "linkAsked" | "onStyle"> & {
  readonly text: NonNullable<SlideSelection["text"]>;
  readonly editing: boolean;
}) {
  const weights = SLIDE_WEIGHTS.filter((choice) =>
    slideFontWeights(text.font.family, text.font.theme !== null).includes(choice.value),
  );
  const weight = weights.reduce<(typeof SLIDE_WEIGHTS)[number] | null>(
    (best, choice) =>
      best === null || Math.abs(choice.value - text.weight) < Math.abs(best.value - text.weight)
        ? choice
        : best,
    null,
  );
  const lists = text.list !== null && text.list !== "none";
  const sizing = (
    <ChoiceField
      label="Text box"
      value={text.sizing}
      choices={SIZINGS}
      onPick={(next) => onStyle({ sizing: next })}
    />
  );
  return (
    <div className="contents" onFocus={(event) => textControlFocus.add(event.nativeEvent)}>
      <PanelSection title="Text">
        <LabelledField label="Font">
          <FontField font={text.font} themeFonts={themeFonts} onStyle={onStyle} />
        </LabelledField>
        <LabelledField label="Style">
          <div className="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-2">
            <ChoiceField
              label="Text weight"
              value={String(weight?.value ?? 400)}
              choices={weights.map((choice) => ({
                value: String(choice.value),
                label: choice.label,
              }))}
              onPick={(value) => {
                const picked = SLIDE_WEIGHTS.find((choice) => String(choice.value) === value);
                if (picked !== undefined) onStyle({ weight: picked.value });
              }}
            />
            <NumberField
              label="Text size"
              value={text.size}
              least={4}
              most={800}
              onCommit={(size, tag) => onStyle({ size }, tag)}
            />
          </div>
        </LabelledField>
        <LabelledField label="Colour">
          <div className="flex items-center justify-between gap-2">
            <ColorField
              label="Text colour"
              value={text.color}
              onPick={(color, tag) => onStyle({ color }, tag)}
            />
            <div className="flex items-center gap-0.5">
              <Tip label="Italic  Ctrl+I">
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
              <Tip label="Underline  Ctrl+U">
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
              <Tip label="Strikethrough  Ctrl+Shift+X">
                <Toggle
                  size="xs"
                  variant="ghost"
                  aria-label="Strikethrough"
                  pressed={text.strike}
                  onPressedChange={(strike) => onStyle({ strike })}
                >
                  <StrikethroughIcon />
                </Toggle>
              </Tip>
              <LinkField link={text.link} linkAsked={linkAsked} onStyle={onStyle} />
            </div>
          </div>
        </LabelledField>
        <LabelledField label="Align">
          <div className="flex items-center justify-between gap-2">
            <ToggleGroup
              variant="default"
              size="xs"
              aria-label="Alignment"
              value={[text.align]}
              onValueChange={(value) => {
                const align = value[0];
                if (
                  align === "left" ||
                  align === "center" ||
                  align === "right" ||
                  align === "justify"
                ) {
                  onStyle({ align });
                }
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
              <ToggleGroupItem value="justify" aria-label="Justify text">
                <AlignJustifyIcon />
              </ToggleGroupItem>
            </ToggleGroup>
            <ToggleGroup
              variant="default"
              size="xs"
              aria-label="Position in the box"
              value={[text.valign]}
              onValueChange={(value) => {
                const valign = value[0];
                if (valign === "top" || valign === "middle" || valign === "bottom") {
                  onStyle({ valign });
                }
              }}
            >
              <ToggleGroupItem value="top" aria-label="Text at the top">
                <AlignVerticalJustifyStartIcon />
              </ToggleGroupItem>
              <ToggleGroupItem value="middle" aria-label="Text in the middle">
                <AlignVerticalJustifyCenterIcon />
              </ToggleGroupItem>
              <ToggleGroupItem value="bottom" aria-label="Text at the bottom">
                <AlignVerticalJustifyEndIcon />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </LabelledField>
        <LabelledField label="Line height">
          <NumberField
            label="Line height"
            value={text.lineHeight}
            least={0.5}
            most={4}
            step={0.05}
            decimals={2}
            onCommit={(lineHeight, tag) => onStyle({ lineHeight }, tag)}
          />
        </LabelledField>
        <LabelledField label="Letters">
          <NumberField
            label="Letter spacing"
            value={text.letterSpacing}
            least={-50}
            most={200}
            step={0.5}
            decimals={1}
            onCommit={(letterSpacing, tag) => onStyle({ letterSpacing }, tag)}
          />
        </LabelledField>
        <LabelledField label="List">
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
            <div className="flex items-center gap-0.5">
              <Tip label="Step out  Shift+Tab">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Step out"
                  disabled={!lists || !editing}
                  onClick={() => onStyle({ indent: -1 })}
                >
                  <ListIndentDecreaseIcon />
                </Button>
              </Tip>
              <Tip label="Step in  Tab">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Step in"
                  disabled={!lists || !editing}
                  onClick={() => onStyle({ indent: 1 })}
                >
                  <ListIndentIncreaseIcon />
                </Button>
              </Tip>
            </div>
          </div>
        </LabelledField>
        {text.paragraph === null ? null : (
          <LabelledField label="Paragraphs">
            <NumberField
              label="Space between paragraphs"
              value={text.paragraph}
              least={0}
              most={400}
              onCommit={(paragraph, tag) => onStyle({ paragraph }, tag)}
            />
          </LabelledField>
        )}
        <LabelledField label="Text box">{sizing}</LabelledField>
      </PanelSection>
    </div>
  );
}

/** The font: the theme's two first, then each offered family, each drawn in its own face. */
function FontField({
  font,
  themeFonts,
  onStyle,
}: Pick<SlideDesignProps, "themeFonts" | "onStyle"> & {
  readonly font: NonNullable<SlideSelection["text"]>["font"];
}) {
  const value =
    font.theme === "heading" ? THEME_HEADING : font.theme === "body" ? THEME_BODY : font.family;
  const families = [
    ...(themeFonts === null ? [] : [themeFonts.heading, themeFonts.body]),
    ...SLIDE_FONTS.map((one) => one.family),
  ];
  return (
    <Select
      value={value}
      onOpenChange={(open) => {
        if (open) previewFonts(families);
      }}
      onValueChange={(next) => {
        if (next === value || typeof next !== "string") return;
        if (
          next === THEME_HEADING ||
          next === THEME_BODY ||
          SLIDE_FONTS.some((one) => one.family === next)
        ) {
          onStyle({ font: next });
        }
      }}
    >
      <SelectTrigger size="xs" aria-label="Font">
        <SelectValue>
          {font.family === "" ? "Font" : font.family}
          {font.theme === null ? null : (
            <span className="text-muted-foreground">
              {font.theme === "heading" ? " · Theme heading" : " · Theme body"}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {themeFonts === null ? null : (
          <SelectGroup>
            <SelectGroupLabel>Theme</SelectGroupLabel>
            <SelectItem value={THEME_HEADING}>
              <FontName family={themeFonts.heading} note="Heading" />
            </SelectItem>
            <SelectItem value={THEME_BODY}>
              <FontName family={themeFonts.body} note="Body" />
            </SelectItem>
          </SelectGroup>
        )}
        {SLIDE_FONT_GROUPS.map((group) => (
          <SelectGroup key={group}>
            <SelectGroupLabel>{GROUP_NAMES[group] ?? group}</SelectGroupLabel>
            {SLIDE_FONTS.filter((one) => one.group === group).map((one) => (
              <SelectItem key={one.family} value={one.family}>
                <FontName family={one.family} />
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectPopup>
    </Select>
  );
}

function FontName({ family, note }: { readonly family: string; readonly note?: string }) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span style={{ fontFamily: `"${family}",system-ui,sans-serif` }}>{family}</span>
      {note === undefined ? null : <span className="text-xs text-muted-foreground">{note}</span>}
    </span>
  );
}

/** Link: an address for the selected words, or the whole text; Ctrl+K opens it too. */
function LinkField({
  link,
  linkAsked,
  onStyle,
}: Pick<SlideDesignProps, "linkAsked" | "onStyle"> & {
  readonly link: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(linkAsked);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const show = (next: boolean) => {
    setOpen(next);
    if (next) {
      setDraft(link === null ? "" : link.replace(/^mailto:/, ""));
      setProblem(null);
    }
  };
  if (asked !== linkAsked) {
    setAsked(linkAsked);
    show(true);
  }
  const apply = () => {
    const address = slideLinkAddress(draft);
    if (address === null) {
      setProblem("Type a web address, such as example.com, or an email address.");
      return;
    }
    setOpen(false);
    onStyle({ link: address });
  };
  return (
    <Popover open={open} onOpenChange={show}>
      <Tip label="Link  Ctrl+K">
        <PopoverTrigger
          render={<Toggle size="xs" variant="ghost" aria-label="Link" pressed={link !== null} />}
        >
          <LinkIcon />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact" align="end">
        <form
          className="flex w-64 flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            apply();
          }}
        >
          <p className="text-xs font-medium text-muted-foreground">Link</p>
          <Input
            nativeInput
            size="compact"
            aria-label="Link address"
            placeholder="example.com"
            autoFocus
            value={draft}
            aria-invalid={problem !== null}
            onChange={(event) => setDraft(event.target.value)}
          />
          {problem === null ? null : (
            <p className="text-xs text-destructive-foreground">{problem}</p>
          )}
          <div className="flex justify-end gap-1.5">
            {link === null ? null : (
              <Button
                size="compact"
                variant="ghost"
                type="button"
                onClick={() => {
                  setOpen(false);
                  onStyle({ link: "" });
                }}
              >
                <Link2OffIcon />
                Remove link
              </Button>
            )}
            <Button size="compact" type="submit" disabled={draft.trim() === ""}>
              {link === null ? "Add link" : "Save"}
            </Button>
          </div>
        </form>
      </PopoverPopup>
    </Popover>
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
