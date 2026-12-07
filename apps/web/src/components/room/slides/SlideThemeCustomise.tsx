import { ArrowLeftIcon, CircleAlertIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { ColorField, LabelledField, SlideThemeColors } from "./SlideFields";
import {
  SLIDE_FONTS,
  SLIDE_THEMES,
  type SlideCustomTheme,
  slideCustomStart,
  slideCustomThemeId,
  slideCustomWarnings,
} from "./slideTheme.logic";

const COLOR_DELAY = 200;
let sittings = 0;
const FONT_NAMES = "tj-font-names";

/**
 * Each font's name drawn in its own face, for the font lists: only the letters of the names are
 * asked for, so opening the list downloads almost nothing.
 */
export const loadSlideFontNames = () => {
  if (document.getElementById(FONT_NAMES) !== null) return;
  const letters = [...new Set(SLIDE_FONTS.flatMap((font) => [...font.family]))].join("");
  const link = document.createElement("link");
  link.id = FONT_NAMES;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${SLIDE_FONTS.map(
    (font) => `family=${encodeURIComponent(font.family).replaceAll("%20", "+")}`,
  ).join("&")}&text=${encodeURIComponent(letters)}&display=swap`;
  document.head.append(link);
};

const COLORS = [
  ["background", "Background"],
  ["text", "Text"],
  ["accent", "Accent"],
  ["surface", "Panels"],
] as const satisfies ReadonlyArray<readonly [keyof SlideCustomTheme, string]>;

function FontField({
  label,
  value,
  onPick,
}: {
  readonly label: string;
  readonly value: string;
  readonly onPick: (family: string) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") onPick(next);
      }}
    >
      <SelectTrigger size="xs" aria-label={label}>
        <SelectValue>
          <span style={{ fontFamily: `"${value}"` }}>{value}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {SLIDE_FONTS.map((font) => (
          <SelectItem key={font.family} value={font.family}>
            <span style={{ fontFamily: `"${font.family}",${font.fallback}` }}>{font.family}</span>
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/**
 * The Theme menu's Customise view: the deck's colours and fonts, applied to its slides as they
 * change, one sitting undone as one step.
 */
export function SlideThemeCustomise({
  themeId,
  onApply,
  onBack,
}: {
  readonly themeId: string | undefined;
  readonly onApply: (themeId: string, session: string) => void;
  readonly onBack: () => void;
}) {
  const [session] = useState(() => `customise-${(sittings += 1)}`);
  const [draft, setDraft] = useState<SlideCustomTheme>(
    () => slideCustomStart(themeId) ?? slideCustomStart(SLIDE_THEMES[0]!.id)!,
  );
  const timerRef = useRef(0);
  const base = SLIDE_THEMES.find((theme) => theme.id === draft.base) ?? SLIDE_THEMES[0]!;
  const apply = (next: SlideCustomTheme, later = false) => {
    setDraft(next);
    window.clearTimeout(timerRef.current);
    if (later) {
      timerRef.current = window.setTimeout(
        () => onApply(slideCustomThemeId(next), session),
        COLOR_DELAY,
      );
    } else onApply(slideCustomThemeId(next), session);
  };
  const warnings = slideCustomWarnings(draft);
  const changed = slideCustomThemeId(draft) !== base.id;
  return (
    <div className="flex flex-col gap-2.5" data-slide-customise>
      <div className="flex items-center gap-1.5">
        <Button size="icon-xs" variant="ghost" aria-label="Back to themes" onClick={onBack}>
          <ArrowLeftIcon />
        </Button>
        <p className="text-xs font-medium">Customise</p>
      </div>
      <SlideThemeColors value={[]}>
        {COLORS.map(([field, label]) => (
          <LabelledField key={field} label={label}>
            <ColorField
              wide
              label={label}
              value={draft[field]}
              onPick={(color) => {
                if (/^#[0-9a-f]{6}$/i.test(color)) {
                  apply({ ...draft, [field]: color.toLowerCase() }, true);
                }
              }}
            />
          </LabelledField>
        ))}
      </SlideThemeColors>
      <LabelledField label="Headings">
        <FontField
          label="Heading font"
          value={draft.heading}
          onPick={(heading) => apply({ ...draft, heading })}
        />
      </LabelledField>
      <LabelledField label="Body">
        <FontField
          label="Body font"
          value={draft.body}
          onPick={(body) => apply({ ...draft, body })}
        />
      </LabelledField>
      {warnings.length === 0 ? null : (
        <ul role="status" className="flex flex-col gap-1" data-slide-contrast>
          {warnings.map((warning) => (
            <li key={warning} className="flex gap-1.5 text-xs font-medium text-foreground">
              <CircleAlertIcon className="mt-px size-3.5 shrink-0" />
              {warning}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Changes every slide that follows the theme, and new slides in this deck.
      </p>
      <Button
        size="compact"
        variant="outline"
        disabled={!changed}
        onClick={() => apply(slideCustomStart(base.id)!)}
      >
        Reset to {base.name}
      </Button>
    </div>
  );
}
