import { useState } from "react";

import { Input } from "../../ui/input";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import type { SlideLineDash, SlideLineHead, SlideLineRoute } from "./slideConnector.logic";
import type { SlideStyleChange } from "./SlideDesign";
import type { SlideSelection } from "./slideEdit.logic";
import { LabelledField, Tip } from "./SlideFields";

const ROUTES: ReadonlyArray<{ readonly value: SlideLineRoute; readonly label: string }> = [
  { value: "straight", label: "Straight" },
  { value: "elbow", label: "Elbow" },
  { value: "curve", label: "Curved" },
];
const DASHES: ReadonlyArray<{ readonly value: SlideLineDash; readonly label: string }> = [
  { value: "solid", label: "Solid" },
  { value: "dashed", label: "Dashed" },
  { value: "dotted", label: "Dotted" },
];
const HEADS: ReadonlyArray<{ readonly value: SlideLineHead; readonly label: string }> = [
  { value: "none", label: "None" },
  { value: "arrow", label: "Arrow" },
  { value: "dot", label: "Dot" },
  { value: "bar", label: "Bar" },
];

/** A head as a small picture, pointing right. */
function HeadIcon({ head, flip }: { readonly head: SlideLineHead; readonly flip: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d={head === "arrow" ? "M3 12h14" : head === "dot" ? "M3 12h13" : "M3 12h17"} />
      {head === "arrow" ? <path d="M14 7l6 5-6 5z" fill="currentColor" /> : null}
      {head === "dot" ? <circle cx={18} cy={12} r={3} fill="currentColor" /> : null}
      {head === "bar" ? <path d="M20 6v12" /> : null}
    </svg>
  );
}

function HeadPicker({
  label,
  value,
  flip,
  onPick,
}: {
  readonly label: string;
  readonly value: SlideLineHead;
  readonly flip: boolean;
  readonly onPick: (head: SlideLineHead) => void;
}) {
  return (
    <ToggleGroup
      variant="default"
      size="xs"
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const head = HEADS.find((one) => one.value === next[0])?.value;
        if (head !== undefined) onPick(head);
      }}
    >
      {HEADS.map((head) => (
        <Tip key={head.value} label={head.label}>
          <ToggleGroupItem value={head.value} aria-label={`${label}: ${head.label}`}>
            <HeadIcon head={head.value} flip={flip} />
          </ToggleGroupItem>
        </Tip>
      ))}
    </ToggleGroup>
  );
}

/** A line's path, heads, dashes and the words on it, under its colour and width. */
export function SlideLineDesign({
  line,
  onStyle,
}: {
  readonly line: NonNullable<SlideSelection["line"]>;
  readonly onStyle: (change: SlideStyleChange, tag?: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== line.label) onStyle({ label: draft.trim() });
    setDraft(null);
  };
  return (
    <>
      <ToggleGroup
        aria-label="Line path"
        value={[line.route]}
        onValueChange={(next) => {
          const route = ROUTES.find((one) => one.value === next[0])?.value;
          if (route !== undefined) onStyle({ route });
        }}
      >
        {ROUTES.map((route) => (
          <ToggleGroupItem key={route.value} value={route.value}>
            {route.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <LabelledField label="Start">
        <HeadPicker label="Start" value={line.headA} flip onPick={(headA) => onStyle({ headA })} />
      </LabelledField>
      <LabelledField label="End">
        <HeadPicker
          label="End"
          value={line.headB}
          flip={false}
          onPick={(headB) => onStyle({ headB })}
        />
      </LabelledField>
      <ToggleGroup
        aria-label="Line style"
        value={[line.dash]}
        onValueChange={(next) => {
          const dash = DASHES.find((one) => one.value === next[0])?.value;
          if (dash !== undefined) onStyle({ dash });
        }}
      >
        {DASHES.map((dash) => (
          <ToggleGroupItem key={dash.value} value={dash.value}>
            {dash.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <LabelledField label="Label">
        <Input
          nativeInput
          size="compact"
          aria-label="Line label"
          placeholder="Words on the line"
          value={draft ?? line.label}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") setDraft(null);
          }}
        />
      </LabelledField>
    </>
  );
}
