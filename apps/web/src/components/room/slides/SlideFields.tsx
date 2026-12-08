import { ChevronDownIcon } from "lucide-react";
import { createContext, type ReactNode, use, useState } from "react";

import { Button } from "../../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../../ui/input-group";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { SLIDE_PAINTS } from "./slideEdit.logic";

/** The open slide's theme colours, offered first by every colour field; none when it has no theme. */
export const SlideThemeColors = createContext<
  ReadonlyArray<{ readonly name: string; readonly value: string; readonly hex: string }>
>([]);

const SWATCH =
  "size-7 cursor-pointer rounded-md ring-1 ring-board-ring-strong ring-inset outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-primary";

export function Tip({
  label,
  side = "bottom",
  children,
}: {
  readonly label: string;
  readonly side?: "top" | "bottom" | "left" | "right";
  readonly children: React.ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side={side}>{label}</TooltipPopup>
    </Tooltip>
  );
}

/** One titled block of the side panel. */
export function PanelSection({
  title,
  meta,
  action,
  children,
}: {
  readonly title: string;
  /** What the block is about, said small beside its title: "3 of 8". */
  readonly meta?: string | undefined;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 border-b border-border p-4 last:border-b-0">
      <header className="mb-1 flex h-5 items-center justify-between gap-2">
        <h3 className="text-ui-sm font-medium">{title}</h3>
        {action ??
          (meta === undefined ? null : (
            <span className="min-w-0 truncate font-mono text-2xs text-faint">{meta}</span>
          ))}
      </header>
      {children}
    </section>
  );
}

/** Fields side by side, each taking an equal share. */
export function FieldRow({ children }: { readonly children: ReactNode }) {
  return <div className="grid auto-cols-fr grid-flow-col items-center gap-2">{children}</div>;
}

/** A field with its name to its left, for rows that are not a grid of numbers. */
export function LabelledField({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid min-h-7 grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2">
      <span className="truncate text-ui-sm text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/**
 * A number typed in a small field. Enter or leaving the field applies it as one change; the arrow
 * keys step it (Shift for ten) and apply at once, `tag`ged so a run of steps undoes as one.
 */
export function NumberField({
  label,
  prefix,
  value,
  least,
  most,
  step = 1,
  decimals = 0,
  suffix,
  disabled = false,
  mixed = false,
  onCommit,
}: {
  /** What a screen reader says. */
  readonly label: string;
  /** The short mark drawn inside the field, such as "X" or an icon. */
  readonly prefix?: ReactNode;
  readonly value: number | null;
  readonly least: number;
  readonly most: number;
  readonly step?: number;
  readonly decimals?: number;
  readonly suffix?: string;
  readonly disabled?: boolean;
  /** The selection's parts differ: empty, yet a number typed applies to each. */
  readonly mixed?: boolean;
  readonly onCommit: (value: number, tag: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const round = (number: number) => {
    const factor = 10 ** decimals;
    return Math.round(number * factor) / factor;
  };
  const clamp = (number: number) => Math.min(most, Math.max(least, round(number)));
  const shown = value === null ? "" : String(round(value));
  const commit = () => {
    if (draft === null) return;
    const number = Number(draft.replace(/[^\d.+-]/g, ""));
    setDraft(null);
    if (draft.trim() !== "" && Number.isFinite(number) && clamp(number) !== value) {
      onCommit(clamp(number), null);
    }
  };
  return (
    <InputGroup>
      {prefix === undefined ? null : (
        <InputGroupAddon>
          <span className="flex min-w-3 items-center text-xs text-muted-foreground [&_svg]:size-3.5">
            {prefix}
          </span>
        </InputGroupAddon>
      )}
      <InputGroupInput
        nativeInput
        size="compact"
        inputMode="decimal"
        aria-label={label}
        disabled={disabled || (value === null && !mixed)}
        value={draft ?? shown}
        placeholder={value === null ? "Mixed" : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            setDraft(null);
            event.currentTarget.blur();
          } else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && value !== null) {
            event.preventDefault();
            const from = draft === null ? value : Number(draft) || value;
            const next = clamp(
              from + (event.key === "ArrowUp" ? 1 : -1) * step * (event.shiftKey ? 10 : 1),
            );
            setDraft(null);
            if (next !== value) onCommit(next, `number:${label}`);
          }
        }}
      />
      {suffix === undefined ? null : (
        <InputGroupAddon align="inline-end">
          <span className="text-xs text-muted-foreground">{suffix}</span>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/** A list of choices in a small field. */
export function ChoiceField<Value extends string>({
  label,
  value,
  choices,
  onPick,
}: {
  readonly label: string;
  readonly value: Value;
  readonly choices: ReadonlyArray<{ readonly value: Value; readonly label: string }>;
  readonly onPick: (value: Value) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const found = choices.find((choice) => choice.value === next);
        if (found !== undefined) onPick(found.value);
      }}
    >
      <SelectTrigger size="xs" aria-label={label}>
        <SelectValue>
          {choices.find((choice) => choice.value === value)?.label ?? value}
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/** A colour: the slide theme's colours, the board's paints, then any colour. Dragging in the custom picker is one change. */
export function ColorField({
  label,
  value,
  onPick,
  wide = false,
}: {
  readonly label: string;
  /** `#rrggbb`, or empty for none. */
  readonly value: string;
  readonly onPick: (color: string, tag: string | null) => void;
  /** Shows the colour's name or code beside the swatch. */
  readonly wide?: boolean;
}) {
  const themed = use(SlideThemeColors);
  const lower = value.toLowerCase();
  const themeName = themed.find((paint) => paint.hex === lower)?.name;
  const name =
    themeName ?? SLIDE_PAINTS.find((paint) => paint.value === lower)?.name ?? (value || "None");
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            size="compact"
            variant="outline"
            aria-label={`${label}: ${name}`}
            data-slide-color={label}
          />
        }
      >
        <span
          aria-hidden
          className="size-3.5 shrink-0 rounded-xs ring-1 ring-board-ring-strong ring-inset"
          style={{ background: value || "transparent" }}
        />
        {wide ? <span className="min-w-0 flex-1 truncate text-start">{name}</span> : null}
        <ChevronDownIcon />
      </PopoverTrigger>
      <PopoverPopup padding="compact" align="start">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {themed.length === 0 ? null : (
            <>
              <p className="text-xs text-muted-foreground">Theme</p>
              <div className="grid grid-cols-5 gap-1.5" data-slide-theme-colors>
                {themed.map((paint) => (
                  <button
                    key={paint.value}
                    type="button"
                    aria-label={paint.name}
                    aria-pressed={paint.hex === lower}
                    className={SWATCH}
                    style={{ background: paint.hex }}
                    onClick={() => onPick(paint.value, null)}
                  />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">All colours</p>
            </>
          )}
          <div className="grid grid-cols-5 gap-1.5">
            {SLIDE_PAINTS.map((paint) => (
              <button
                key={paint.value}
                type="button"
                aria-label={paint.name}
                aria-pressed={themeName === undefined && paint.value === lower}
                className={SWATCH}
                style={{ background: paint.value }}
                onClick={() => onPick(paint.value, null)}
              />
            ))}
            <label
              className="relative grid size-7 cursor-pointer place-items-center overflow-hidden rounded-md ring-1 ring-board-ring-strong ring-inset focus-within:ring-2 focus-within:ring-ring"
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
                onChange={(event) => onPick(event.target.value, `color:${label}`)}
              />
            </label>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
