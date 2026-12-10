import {
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_NOTE_COLORS,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  type RoomBoardNote,
  type RoomBoardNoteColor,
  type RoomBoardShape,
  type RoomBoardTextStyle,
} from "@t3tools/contracts";
import {
  ROOM_BOARD_SHAPE_COLOR,
  ROOM_BOARD_TEXT_PX,
  ROOM_BOARD_TEXT_WIDTH,
} from "@t3tools/shared/roomBoard";
import { BoldIcon, CaseSensitiveIcon, PaletteIcon, ShapesIcon } from "lucide-react";
import {
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BOARD_ICON_BUTTON_CLASS, BOARD_SELECTED_CHROME_CLASS } from "./BoardChrome";
import {
  BOARD_SHAPE_NAMES,
  BOARD_SHAPE_ORDER,
  BOARD_TEXT_SIZE_NAMES,
  BOARD_TEXT_SIZE_ORDER,
  boardShapePoints,
  boardShapeTextInset,
} from "./boardShape.logic";
import {
  type BoardRect,
  type BoardTarget,
  boardEditKey,
  boardNoteSize,
  clampBoardSize,
} from "./roomBoard.logic";
import { boardLiveRect, boardLiveStyle, boardLiveText, useBoardLiveDrag } from "./roomBoardLive";
import { dragHandlers, focusTextAt, holdPointer, leaveText, pressSlop } from "./roomBoardPointer";
import { useBoardSelected, useBoardSelectedAlone } from "./RoomBoardSelection";

const FILL_CLASSES: Readonly<Record<RoomBoardNoteColor, string>> = {
  yellow: "fill-paint-yellow stroke-paint-yellow-deep",
  green: "fill-paint-green stroke-paint-green-deep",
  blue: "fill-paint-blue stroke-paint-blue-deep",
  pink: "fill-paint-pink stroke-paint-pink-deep",
  purple: "fill-paint-purple stroke-paint-purple-deep",
  grey: "fill-paint-grey stroke-paint-grey-deep",
};

const INK_CLASSES: Readonly<Record<RoomBoardNoteColor, string>> = {
  yellow: "text-paint-yellow-deep",
  green: "text-paint-green-deep",
  blue: "text-paint-blue-deep",
  pink: "text-paint-pink-deep",
  purple: "text-paint-purple-deep",
  grey: "text-paint-grey-deep",
};

const INK_SWATCHES: Readonly<Record<RoomBoardNoteColor, string>> = {
  yellow: "bg-paint-yellow-deep",
  green: "bg-paint-green-deep",
  blue: "bg-paint-blue-deep",
  pink: "bg-paint-pink-deep",
  purple: "bg-paint-purple-deep",
  grey: "bg-paint-grey-deep",
};

const COLOR_NAMES: Readonly<Record<RoomBoardNoteColor, string>> = {
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  pink: "Pink",
  purple: "Purple",
  grey: "Grey",
};

const stopPointer = (event: PointerEvent) => event.stopPropagation();

/** A shape's fill, which it has until someone picks another. */
export const boardShapeFill = (note: Pick<RoomBoardNote, "color">): RoomBoardNoteColor =>
  note.color ?? ROOM_BOARD_SHAPE_COLOR;

/** A shape's outline, filled, in a box it stretches to: drawn behind its text. */
function BoardShapeOutline({
  shape,
  color,
  className,
}: {
  readonly shape: RoomBoardShape;
  readonly color: RoomBoardNoteColor;
  readonly className?: string;
}) {
  const drawn = {
    vectorEffect: "non-scaling-stroke",
    strokeWidth: 1.5,
    strokeLinejoin: "round",
  } as const;
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn("overflow-visible", FILL_CLASSES[color], className)}
    >
      {shape === "rectangle" || shape === "rounded" ? (
        <rect x={0} y={0} width={100} height={100} rx={shape === "rounded" ? 16 : 2} {...drawn} />
      ) : shape === "ellipse" ? (
        <ellipse cx={50} cy={50} rx={50} ry={50} {...drawn} />
      ) : (
        <polygon points={boardShapePoints(shape)} {...drawn} />
      )}
    </svg>
  );
}

/** A card's first words, short enough to be part of its accessible name. */
const excerptOf = (text: string) => {
  const words = text.trim().replace(/\s+/g, " ");
  return words.length > 80 ? `${words.slice(0, 79)}…` : words;
};

/** What a shape or plain text is called to a screen reader: its kind, then its first words. */
function boardShapeCardName(note: Pick<RoomBoardNote, "shape" | "textStyle" | "text">) {
  const kind = note.shape !== undefined ? BOARD_SHAPE_NAMES[note.shape] : "Text";
  const words = excerptOf(note.text);
  return words === "" ? kind : `${kind}: ${words}`;
}

/**
 * Words that grow the box they sit in, wrapping at its width: a field over a hidden copy of its
 * text, which sizes both.
 */
function GrowingText({
  value,
  className,
  style,
  ...field
}: Omit<ComponentProps<"textarea">, "value" | "ref"> & { readonly value: string }) {
  return (
    <div
      className={cn(
        "grid w-full [&>*]:col-start-1 [&>*]:row-start-1 [&>*]:[overflow-wrap:anywhere] [&>*]:whitespace-pre-wrap",
        className,
      )}
      style={style}
    >
      <div aria-hidden className="invisible">
        {/* A last empty line still takes its height. */}
        {value === "" ? field.placeholder : value}{" "}
      </div>
      <textarea
        {...field}
        value={value}
        rows={1}
        maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
        className="resize-none overflow-hidden bg-transparent p-0 outline-none placeholder:text-placeholder"
      />
    </div>
  );
}

/**
 * A shape or plain text on the board. Like a note, a drag moves it and a double-click (or Enter)
 * types in it; a shape's words sit in its middle, plain text's start at its top left and run
 * down as far as they go.
 */
export function BoardShapeCard({
  note,
  canEdit,
  handles,
  onMove,
  onDrop,
  onBlur,
  onEscape,
  onText,
}: {
  readonly note: RoomBoardNote;
  readonly canEdit: boolean;
  /** Its resize grips and line handles, as every card has them. */
  readonly handles: ReactNode;
  readonly onMove: (
    note: RoomBoardNote,
    dx: number,
    dy: number,
    event: PointerEvent<HTMLElement>,
  ) => void;
  readonly onDrop: (note: RoomBoardNote, cancelled: boolean) => void;
  readonly onBlur: (target: BoardTarget) => void;
  readonly onEscape: (target: BoardTarget) => void;
  readonly onText: (note: RoomBoardNote, text: string) => void;
}) {
  const target = { kind: "note", id: note.id } as const;
  const ref = boardEditKey(target);
  const selected = useBoardSelected(ref);
  const alone = useBoardSelectedAlone(ref);
  const liveDrag = useBoardLiveDrag(ref);
  const style = note.textStyle;
  const size = boardNoteSize(note);
  const width = size?.w ?? note.size?.w ?? ROOM_BOARD_TEXT_WIDTH;
  const live = boardLiveRect({ x: note.x, y: note.y, w: width, h: size?.h }, liveDrag);
  // Once this person types here, their own draft shows until they leave it, whoever else types.
  const [drafting, setDrafting] = useState(false);
  const text = (drafting ? null : boardLiveText(note.text, liveDrag)) ?? note.text;
  const name = boardShapeCardName({ ...note, text });
  const fieldIn = (card: Element) => card.querySelector("textarea");
  const drag = dragHandlers(
    (dx, dy, event) => onMove(note, dx, dy, event),
    (event) => onDrop(note, event.type === "pointercancel"),
    (event) => {
      // A finger types with a second tap on what it selected alone.
      const field = fieldIn(event.currentTarget);
      if (
        event.pointerType === "touch" &&
        event.currentTarget.hasAttribute("data-pressed-alone") &&
        field !== null
      ) {
        focusTextAt(field, event.clientX, event.clientY);
      }
    },
  );
  const words = (
    <GrowingText
      aria-label={note.shape === undefined ? "Text" : "Shape text"}
      value={text}
      readOnly={!canEdit}
      placeholder={note.shape === undefined ? "Type something" : ""}
      data-board-rest=""
      className={cn(
        "cursor-default [&_textarea:focus]:cursor-text",
        note.shape !== undefined &&
          "max-h-full overflow-hidden text-center [&_textarea]:text-center",
      )}
      onChange={(event) => {
        setDrafting(true);
        onText(note, event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onEscape(target);
        leaveText(event.currentTarget);
      }}
      onBlur={(event) => {
        setDrafting(false);
        event.currentTarget.scrollTop = 0;
        onBlur(target);
      }}
    />
  );
  const [top, right, bottom, left] =
    note.shape === undefined ? [0, 0, 0, 0] : boardShapeTextInset(note.shape);
  return (
    <div
      role="group"
      aria-label={name}
      className={cn(
        "group/item absolute",
        style === undefined
          ? "text-ui-md leading-snug font-medium text-paint-ink"
          : cn(
              "leading-snug",
              style.bold === true ? "font-bold" : "font-normal",
              style.color === undefined ? "text-foreground" : INK_CLASSES[style.color],
            ),
        selected &&
          cn(
            "rounded-xs ring-2 ring-primary ring-offset-2 ring-offset-board-canvas",
            BOARD_SELECTED_CHROME_CLASS,
          ),
        // Its words' keyboard focus shows as the item's own ring, as a note's does.
        "has-[textarea[data-board-keyboard-focus]]:ring-2 has-[textarea[data-board-keyboard-focus]]:ring-primary has-[textarea[data-board-keyboard-focus]]:ring-inset",
      )}
      style={{
        left: note.x,
        top: note.y,
        width: live?.w ?? width,
        height: style === undefined ? (live?.h ?? size?.h) : undefined,
        ...(style === undefined ? {} : { fontSize: ROOM_BOARD_TEXT_PX[style.size] }),
        ...boardLiveStyle(note, live),
      }}
      data-board-item={ref}
      data-board-selected={selected ? "" : undefined}
      data-board-shape={note.shape ?? "text"}
      {...drag}
      onPointerDown={(event) => {
        event.currentTarget.toggleAttribute("data-pressed-alone", alone);
        drag.onPointerDown(event);
      }}
      onDoubleClick={(event) => {
        const field = fieldIn(event.currentTarget);
        if (field !== null) focusTextAt(field, event.clientX, event.clientY);
      }}
    >
      {note.shape === undefined ? (
        words
      ) : (
        <>
          <BoardShapeOutline
            shape={note.shape}
            color={boardShapeFill(note)}
            className="absolute inset-0 size-full"
          />
          <div
            className="absolute flex items-center justify-center"
            style={{ top: `${top}%`, right: `${right}%`, bottom: `${bottom}%`, left: `${left}%` }}
          >
            {words}
          </div>
        </>
      )}
      {handles}
    </div>
  );
}

/** A small picture of a shape, for the picker. */
const ShapeGlyph = ({ shape }: { readonly shape: RoomBoardShape }) => (
  <BoardShapeOutline
    shape={shape}
    color="blue"
    className="size-5 [&>*]:fill-current/12 [&>*]:stroke-current"
  />
);

/**
 * The rail's Shape tool: a picker of shapes. Picking one waits for a click or a drag on the
 * board; picked with a key, nothing points, so the shape is added at once where it fits.
 */
export function BoardShapeTool({
  armed,
  disabled,
  side,
  className,
  onPick,
}: {
  /** The shape the tool waits to place, or null while it is not picked. */
  readonly armed: RoomBoardShape | null;
  readonly disabled: boolean;
  readonly side: "top" | "right";
  /** The look of the bar's other tools, so this one matches them. */
  readonly className: string;
  readonly onPick: (shape: RoomBoardShape, event: MouseEvent<HTMLElement>) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          delay={200}
          render={
            <PopoverTrigger
              disabled={disabled}
              render={
                <button
                  type="button"
                  className={className}
                  aria-label="Shape"
                  aria-pressed={armed !== null}
                  data-board-tool="shape"
                />
              }
            />
          }
        >
          {armed === null ? <ShapesIcon /> : <ShapeGlyph shape={armed} />}
        </TooltipTrigger>
        <TooltipPopup side={side}>Shape: rectangles, ellipses and more</TooltipPopup>
      </Tooltip>
      <PopoverPopup side={side} padding="compact">
        <div className="grid grid-cols-4 gap-0.5" role="group" aria-label="Shapes">
          {BOARD_SHAPE_ORDER.map((shape) => (
            <Tooltip key={shape}>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant={armed === shape ? "secondary" : "ghost"}
                    aria-label={BOARD_SHAPE_NAMES[shape]}
                    onClick={(event) => {
                      setOpen(false);
                      onPick(shape, event);
                    }}
                  />
                }
              >
                <ShapeGlyph shape={shape} />
              </TooltipTrigger>
              <TooltipPopup side="top">
                {BOARD_SHAPE_NAMES[shape]}
                {shape === "rectangle" ? " (R)" : shape === "ellipse" ? " (O)" : ""}
              </TooltipPopup>
            </Tooltip>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * A click places a shape or section at its default size. A drag sizes it from corner to corner.
 */
export function BoardDrawRect({
  tool,
  toBoard,
  zoom,
  onPlace,
}: {
  readonly tool: "shape" | "section";
  readonly toBoard: (clientX: number, clientY: number) => { x: number; y: number } | null;
  readonly zoom: number;
  /** A click's point, or the rect a drag drew, in board pixels. */
  readonly onPlace: (
    place: { readonly at: { x: number; y: number } } | { rect: BoardRect },
  ) => void;
}) {
  const start = useRef<{ readonly x: number; readonly y: number; readonly id: number } | null>(
    null,
  );
  const [drawn, setDrawn] = useState<{
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  } | null>(null);
  const spanOf = (event: PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (from === null || from.id !== event.pointerId) return null;
    let dx = event.clientX - from.x;
    let dy = event.clientY - from.y;
    if (event.shiftKey) {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * side;
      dy = Math.sign(dy || 1) * side;
    }
    if (drawn === null && Math.max(Math.abs(dx), Math.abs(dy)) < pressSlop(event.pointerType)) {
      return null;
    }
    if (tool === "section") {
      const size = clampBoardSize(
        { w: Math.abs(dx) / zoom, h: Math.abs(dy) / zoom },
        ROOM_BOARD_MAX_SECTION_SIZE,
      );
      dx = Math.sign(dx || 1) * size.w * zoom;
      dy = Math.sign(dy || 1) * size.h * zoom;
    }
    return {
      left: Math.min(from.x, from.x + dx),
      top: Math.min(from.y, from.y + dy),
      width: Math.abs(dx),
      height: Math.abs(dy),
    };
  };
  const cancel = () => {
    start.current = null;
    setDrawn(null);
  };
  return (
    <div
      aria-hidden
      data-board-overlay
      data-board-place={tool}
      className="absolute inset-0 z-20 cursor-crosshair touch-none"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.button !== 0 || start.current !== null) return;
        holdPointer(event);
        start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
      }}
      onPointerMove={(event) => {
        const span = spanOf(event);
        if (span === null) return;
        const box = event.currentTarget.getBoundingClientRect();
        setDrawn({ ...span, left: span.left - box.left, top: span.top - box.top });
      }}
      onPointerUp={(event) => {
        if (start.current?.id !== event.pointerId) return;
        const span = spanOf(event);
        cancel();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        const corner = span === null ? null : toBoard(span.left, span.top);
        if (span !== null && corner !== null) {
          onPlace({
            rect: {
              x: corner.x,
              y: corner.y,
              width: span.width / zoom,
              height: span.height / zoom,
            },
          });
          return;
        }
        const at = toBoard(event.clientX, event.clientY);
        if (at !== null) onPlace({ at });
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      {drawn === null ? null : (
        <div
          className="pointer-events-none absolute rounded-xs border-2 border-dashed border-primary bg-primary/8"
          style={drawn}
        />
      )}
    </div>
  );
}

/** The selection bar's look for plain text: its size, bold, and its ink. */
export function BoardTextStyleControls({
  style,
  onChange,
}: {
  /** The text's shared look, or the first one's where they differ. */
  readonly style: RoomBoardTextStyle;
  readonly onChange: (change: (style: RoomBoardTextStyle) => RoomBoardTextStyle) => void;
}) {
  const bold = style.bold === true;
  return (
    <>
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Text size: ${BOARD_TEXT_SIZE_NAMES[style.size]}`}
                    className={BOARD_ICON_BUTTON_CLASS}
                    onPointerDown={stopPointer}
                  />
                }
              />
            }
          >
            <CaseSensitiveIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">Text size</TooltipPopup>
        </Tooltip>
        <MenuPopup align="end">
          <MenuRadioGroup
            value={style.size}
            onValueChange={(value) => {
              const size = BOARD_TEXT_SIZE_ORDER.find((one) => one === value);
              if (size !== undefined) onChange((current) => ({ ...current, size }));
            }}
          >
            {BOARD_TEXT_SIZE_ORDER.map((size) => (
              <MenuRadioItem key={size} value={size} closeOnClick>
                {BOARD_TEXT_SIZE_NAMES[size]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label="Bold"
              aria-pressed={bold}
              className={cn(BOARD_ICON_BUTTON_CLASS, bold && "bg-current/10 opacity-100")}
              onPointerDown={stopPointer}
              onClick={() =>
                onChange(({ bold: _bold, ...rest }) => (bold ? rest : { ...rest, bold: true }))
              }
            />
          }
        >
          <BoldIcon className="size-3.5" />
        </TooltipTrigger>
        <TooltipPopup side="top">Bold</TooltipPopup>
      </Tooltip>
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Text colour: ${style.color === undefined ? "Default" : COLOR_NAMES[style.color]}`}
                    className={BOARD_ICON_BUTTON_CLASS}
                    onPointerDown={stopPointer}
                  />
                }
              />
            }
          >
            <PaletteIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">Text colour</TooltipPopup>
        </Tooltip>
        <MenuPopup align="end">
          <MenuRadioGroup
            value={style.color ?? "default"}
            onValueChange={(value) => {
              const color = ROOM_BOARD_NOTE_COLORS.find((one) => one === value);
              onChange(({ color: _color, ...rest }) =>
                color === undefined ? rest : { ...rest, color },
              );
            }}
          >
            {(["default", ...ROOM_BOARD_NOTE_COLORS] as const).map((choice) => (
              <MenuRadioItem key={choice} value={choice} closeOnClick>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "size-3 rounded-sm ring-1 ring-foreground/10",
                      choice === "default" ? "bg-foreground" : INK_SWATCHES[choice],
                    )}
                  />
                  {choice === "default" ? "Default" : COLOR_NAMES[choice]}
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </>
  );
}
