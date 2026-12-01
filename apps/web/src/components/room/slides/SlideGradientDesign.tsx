import { MinusIcon, PlusIcon } from "lucide-react";
import { type PointerEvent, use, useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { slideImageAddress } from "./slideEdit.logic";
import { ColorField, FieldRow, NumberField, SlideThemeColors } from "./SlideFields";
import { type SlideBackdrop, type SlideGradient, slideGradientKit } from "./slideGradient.logic";

const KIT = slideGradientKit();

type Mode = "solid" | "linear" | "radial";

/** A theme colour as the panel can draw it; any other colour as it is. */
function useShown() {
  const themed = use(SlideThemeColors);
  return (color: string) => themed.find((paint) => paint.value === color)?.hex ?? color;
}

/** Two or three colour stops on a bar, each dragged along it, and the chosen one's colour. */
function GradientStops({
  label,
  gradient,
  onChange,
}: {
  readonly label: string;
  readonly gradient: SlideGradient;
  readonly onChange: (gradient: SlideGradient, tag: string | null) => void;
}) {
  const shown = useShown();
  const barRef = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState(0);
  const [dragging, setDragging] = useState<SlideGradient | null>(null);
  const now = dragging ?? gradient;
  const at = Math.min(chosen, now.stops.length - 1);
  const stop = now.stops[at];
  const drawn = (value: SlideGradient, angle: number) =>
    KIT.css({
      ...value,
      angle,
      stops: value.stops.map((one) => ({ ...one, color: shown(one.color) })),
    });
  const moved = (index: number, place: number): SlideGradient => ({
    ...now,
    stops: now.stops.map((one, i) =>
      i === index ? { ...one, at: Math.max(0, Math.min(100, Math.round(place))) } : one,
    ),
  });
  const placeOf = (event: PointerEvent<HTMLElement>) => {
    const rect = barRef.current?.getBoundingClientRect();
    return rect === undefined || rect.width === 0
      ? 0
      : ((event.clientX - rect.left) / rect.width) * 100;
  };
  const sorted = (value: SlideGradient, index: number) => {
    const order = value.stops.map((one, i) => ({ one, i })).sort((a, b) => a.one.at - b.one.at);
    setChosen(order.findIndex((entry) => entry.i === index));
    return { ...value, stops: order.map((entry) => entry.one) };
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="size-7 shrink-0 rounded-md ring-1 ring-foreground/20 ring-inset"
          style={{ background: drawn(now, now.angle) }}
        />
        <div
          ref={barRef}
          className="relative mx-2 h-4 flex-1 rounded-full ring-1 ring-foreground/20 ring-inset"
          style={{ background: drawn({ ...now, kind: "linear" }, 90) }}
        >
          {now.stops.map((one, index) => (
            <button
              // oxlint-disable-next-line react/no-array-index-key -- a stop is known by its place alone
              key={index}
              type="button"
              aria-label={`${label} stop ${index + 1} of ${now.stops.length}, at ${one.at}%`}
              aria-pressed={index === at}
              className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-full border-2 border-background shadow-sm ring-1 ring-foreground/40 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-inset"
              style={{ left: `${one.at}%`, background: shown(one.color) }}
              onPointerDown={(event) => {
                setChosen(index);
                event.currentTarget.setPointerCapture(event.pointerId);
                setDragging(now);
              }}
              onPointerMove={(event) => {
                if (dragging === null) return;
                setDragging(moved(index, placeOf(event)));
              }}
              onPointerUp={() => {
                if (dragging === null) return;
                setDragging(null);
                if (dragging !== gradient) onChange(sorted(dragging, index), null);
              }}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 10 : 1;
                const by =
                  event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
                if (by === 0) return;
                event.preventDefault();
                onChange(sorted(moved(index, one.at + by), index), `gradient-stop:${label}`);
              }}
            />
          ))}
        </div>
        {gradient.stops.length < 3 ? (
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={`Add a stop to ${label.toLowerCase()}`}
            onClick={() => {
              const [first, last] = [gradient.stops[0], gradient.stops.at(-1)];
              if (first === undefined || last === undefined) return;
              setChosen(1);
              onChange(
                {
                  ...gradient,
                  stops: [first, { color: first.color, at: (first.at + last.at) / 2 }, last],
                },
                null,
              );
            }}
          >
            <PlusIcon />
          </Button>
        ) : (
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={`Remove the chosen stop from ${label.toLowerCase()}`}
            onClick={() => {
              setChosen(0);
              onChange({ ...gradient, stops: gradient.stops.filter((_, i) => i !== at) }, null);
            }}
          >
            <MinusIcon />
          </Button>
        )}
      </div>
      <FieldRow>
        {stop === undefined ? null : (
          <ColorField
            label={`${label} stop colour`}
            value={shown(stop.color)}
            onPick={(color, tag) =>
              onChange(
                {
                  ...gradient,
                  stops: gradient.stops.map((one, i) => (i === at ? { ...one, color } : one)),
                },
                tag,
              )
            }
          />
        )}
        {gradient.kind === "linear" ? (
          <NumberField
            label={`${label} angle`}
            prefix="Angle"
            value={gradient.angle}
            least={0}
            most={359}
            suffix="°"
            onCommit={(angle, tag) => onChange({ ...gradient, angle }, tag)}
          />
        ) : null}
      </FieldRow>
    </div>
  );
}

/**
 * A fill that is one colour or a gradient: Solid, Linear or Radial, and the colour or the
 * gradient's stops. Theme colours stay theme colours, so the fill follows the theme.
 */
export function SlidePaintField({
  label,
  solid,
  gradient,
  onSolid,
  onGradient,
}: {
  readonly label: string;
  /** `#rrggbb` or empty. */
  readonly solid: string;
  readonly gradient: SlideGradient | null;
  readonly onSolid: (color: string, tag: string | null) => void;
  readonly onGradient: (gradient: SlideGradient, tag: string | null) => void;
}) {
  const themed = use(SlideThemeColors);
  const mode: Mode = gradient?.kind ?? "solid";
  const pick = (next: Mode) => {
    if (next === mode) return;
    if (next === "solid") {
      onSolid(gradient?.stops[0]?.color ?? (solid || "#ffffff"), null);
      return;
    }
    if (gradient !== null) {
      onGradient({ ...gradient, kind: next }, null);
      return;
    }
    const start = solid || themed[0]?.value || "#bfdfff";
    onGradient(
      {
        kind: next,
        angle: 180,
        stops: [
          { color: start, at: 0 },
          { color: start === "#ffffff" ? "#17141c" : "#ffffff", at: 100 },
        ],
      },
      null,
    );
  };
  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup
        aria-label={`${label} kind`}
        value={[mode]}
        onValueChange={(value) => {
          const next = value[0];
          if (next === "solid" || next === "linear" || next === "radial") pick(next);
        }}
      >
        <ToggleGroupItem value="solid">Solid</ToggleGroupItem>
        <ToggleGroupItem value="linear">Linear</ToggleGroupItem>
        <ToggleGroupItem value="radial">Radial</ToggleGroupItem>
      </ToggleGroup>
      {gradient === null ? (
        <ColorField wide label={label} value={solid} onPick={onSolid} />
      ) : (
        <GradientStops label={label} gradient={gradient} onChange={onGradient} />
      )}
    </div>
  );
}

/** A picture for the slide's background: a file from this computer, or an `https://` address. */
function BackdropPicture({
  onAddress,
  onFile,
}: {
  readonly onAddress: (src: string) => void;
  readonly onFile: ((file: File) => void) | undefined;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setProblem(null);
        }}
      >
        <PopoverTrigger render={<Button size="compact" variant="outline" />}>
          Add a picture
        </PopoverTrigger>
        <PopoverPopup padding="compact" width="md">
          <div className="flex flex-col gap-2">
            {onFile === undefined ? null : (
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  setOpen(false);
                  fileRef.current?.click();
                }}
              >
                Choose an image file
              </Button>
            )}
            <form
              className="flex gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                const src = slideImageAddress(address);
                if (src === null || !src.startsWith("https://")) {
                  setProblem("Use an image address that starts with https://");
                  return;
                }
                setOpen(false);
                setAddress("");
                onAddress(src);
              }}
            >
              <Input
                nativeInput
                size="compact"
                aria-label="Background picture address"
                placeholder="https://"
                value={address}
                aria-invalid={problem !== null}
                onChange={(event) => setAddress(event.target.value)}
              />
              <Button size="compact" type="submit" disabled={address.trim() === ""}>
                Add
              </Button>
            </form>
            {problem === null ? null : (
              <p className="text-xs text-destructive-foreground">{problem}</p>
            )}
          </div>
        </PopoverPopup>
      </Popover>
      {onFile === undefined ? null : (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="Background picture file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file !== undefined) onFile(file);
          }}
        />
      )}
    </>
  );
}

/**
 * The slide's background: a colour or a gradient, and a picture over it, filling the slide or
 * fitted inside it, darkened so text on it stays readable. "Apply to all slides" gives every
 * slide in the deck this background as one step.
 */
export function SlideBackdropField({
  backdrop,
  solid,
  onBackdrop,
  onPictureFile,
  onToAll,
}: {
  readonly backdrop: SlideBackdrop;
  /** The background colour as drawn, `#rrggbb` or empty. */
  readonly solid: string;
  readonly onBackdrop: (backdrop: SlideBackdrop, tag: string | null) => void;
  readonly onPictureFile: ((file: File) => void) | undefined;
  readonly onToAll: (() => void) | undefined;
}) {
  const { image } = backdrop;
  return (
    <div className="flex flex-col gap-2">
      <SlidePaintField
        label="Background"
        solid={solid}
        gradient={backdrop.gradient}
        onSolid={(color, tag) => onBackdrop({ ...backdrop, color, gradient: null }, tag)}
        onGradient={(gradient, tag) => onBackdrop({ ...backdrop, gradient }, tag)}
      />
      {image === null ? (
        <BackdropPicture
          onAddress={(src) =>
            onBackdrop({ ...backdrop, image: { src, fit: "cover", dim: 0 } }, null)
          }
          onFile={onPictureFile}
        />
      ) : (
        <>
          <FieldRow>
            <ToggleGroup
              aria-label="Background picture size"
              value={[image.fit]}
              onValueChange={(value) => {
                const fit = value[0];
                if (fit === "cover" || fit === "contain") {
                  onBackdrop({ ...backdrop, image: { ...image, fit } }, null);
                }
              }}
            >
              <ToggleGroupItem value="cover">Fill</ToggleGroupItem>
              <ToggleGroupItem value="contain">Fit</ToggleGroupItem>
            </ToggleGroup>
            <NumberField
              label="Darken the picture"
              prefix="Dim"
              value={image.dim}
              least={0}
              most={KIT.DIM_MOST}
              suffix="%"
              onCommit={(dim, tag) => onBackdrop({ ...backdrop, image: { ...image, dim } }, tag)}
            />
          </FieldRow>
          <Button
            size="compact"
            variant="outline"
            onClick={() => onBackdrop({ ...backdrop, image: null }, null)}
          >
            Remove the picture
          </Button>
        </>
      )}
      {onToAll === undefined ? null : (
        <Button size="compact" variant="ghost" onClick={onToAll}>
          Apply to all slides
        </Button>
      )}
    </div>
  );
}

export const slideGradientOf = (css: string | null) => KIT.parse(css);
export const slideGradientCss = (gradient: SlideGradient) => KIT.css(gradient);
