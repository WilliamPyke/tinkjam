import type { RoomSlidePlayAction, RoomSlidePlayWhen } from "@t3tools/shared/roomSlidePlay";
import { Move3DIcon, MousePointerClickIcon, PlayIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import type { SlideLayer } from "./slideEdit.logic";
import {
  ChoiceField,
  FieldRow,
  LabelledField,
  NumberField,
  PanelSection,
  Tip,
} from "./SlideFields";
import { SLIDE_BUILDS, SLIDE_EMPHASES, SLIDE_EXITS } from "./slideMotion.logic";
import type { SlidePlayElement, SlideTriggerPatch } from "./slidePlay.logic";
import { SLIDE_PLAY_TITLES } from "./SlidePlayDesign";

/** What the Animate tab needs for click actions and interactive pieces. */
export interface SlidePlayPanelProps {
  readonly play?: ReadonlyArray<SlidePlayElement> | undefined;
  /** Each element's `data-tj-id` by its index on the slide, null where it has none. */
  readonly ids?: ReadonlyArray<string | null> | undefined;
  readonly onTrigger?: ((index: number, patch: SlideTriggerPatch) => void) | undefined;
  /** Plays one element's actions over the canvas. */
  readonly onPlayTrigger?: ((index: number) => void) | undefined;
  /** Lets the person drag a ghost of the element at `index` from `from`; `done` hears where. */
  readonly onGhost?:
    | ((
        index: number,
        from: { x: number; y: number },
        done: (x: number, y: number) => void,
      ) => void)
    | undefined;
}

type Verb = RoomSlidePlayAction["do"];
const VERBS: ReadonlyArray<{ readonly value: Verb; readonly label: string }> = [
  { value: "show", label: "Show" },
  { value: "hide", label: "Hide" },
  { value: "emph", label: "Emphasis" },
  { value: "move", label: "Move" },
  { value: "fill", label: "Change fill" },
  { value: "text", label: "Change words" },
  { value: "play", label: "Play video" },
  { value: "pause", label: "Pause video" },
  { value: "next", label: "Next click" },
  { value: "slide", label: "Go to slide" },
  { value: "link", label: "Open link" },
];
const WHENS = [
  { value: "click", label: "Clicked" },
  { value: "hover", label: "Pointed at" },
  { value: "appear", label: "The slide appears" },
  { value: "after", label: "After another finishes" },
] as const;
const FILLS = [
  { value: "accent", label: "Accent" },
  { value: "surface", label: "Panel" },
  { value: "paper", label: "Slide" },
  { value: "ink", label: "Text" },
  { value: "note-1", label: "Yellow note" },
  { value: "note-2", label: "Green note" },
  { value: "note-3", label: "Blue note" },
  { value: "note-4", label: "Pink note" },
] as const;

interface Row {
  readonly action: RoomSlidePlayAction;
  /** Waits for the actions before it to finish. */
  readonly waits: boolean;
}

const rowsOf = (groups: ReadonlyArray<ReadonlyArray<RoomSlidePlayAction>>): Array<Row> =>
  groups.flatMap((group, at) =>
    group.map((action, place) => ({ action, waits: at > 0 && place === 0 })),
  );
const groupsOf = (rows: ReadonlyArray<Row>): Array<Array<RoomSlidePlayAction>> => {
  const groups: Array<Array<RoomSlidePlayAction>> = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last === undefined || row.waits) groups.push([row.action]);
    else last.push(row.action);
  }
  return groups;
};

const whenValue = (on: RoomSlidePlayWhen | null) =>
  on === null ? "click" : typeof on === "object" ? "after" : on;

/** One element's click actions: when they run, and what each does. */
export function SlidePlayWhen({
  index,
  layers,
  play = [],
  ids = [],
  onTrigger,
  onPlayTrigger,
  onGhost,
}: SlidePlayPanelProps & {
  readonly index: number;
  readonly layers: ReadonlyArray<SlideLayer>;
}) {
  if (onTrigger === undefined) return null;
  const mine = play.find((one) => one.index === index);
  const rows = rowsOf(mine?.groups ?? []);
  const others = layers.filter((layer) => layer.index !== index);
  const targetOf = (layer: SlideLayer) => ids[layer.index] ?? `@${layer.index}`;
  const itself = ids[index] ?? `@${index}`;
  const targets = [
    { value: itself, label: "This" },
    ...others.map((layer) => ({ value: targetOf(layer), label: layer.label })),
  ];
  const videos = layers
    .filter((layer) => layer.kind === "video")
    .map((layer) => ({ value: targetOf(layer), label: layer.label }));
  const verbs =
    videos.length === 0
      ? VERBS.filter((verb) => verb.value !== "play" && verb.value !== "pause")
      : VERBS;
  const labelOf = (id: string) =>
    [...targets, ...videos].find((target) => target.value === id)?.label ?? "Something removed";
  const save = (next: ReadonlyArray<Row>) => onTrigger(index, { groups: groupsOf(next) });
  const change = (at: number, row: Row) =>
    save(rows.map((one, place) => (place === at ? row : one)));
  const fresh = (verb: Verb, id: string): RoomSlidePlayAction => {
    switch (verb) {
      case "show":
        return { do: "show", id, effect: "fade" };
      case "hide":
        return { do: "hide", id, effect: "fade" };
      case "emph":
        return { do: "emph", id, effect: "pulse" };
      case "move":
        return { do: "move", id, x: 0, y: -80, scale: 1, rotate: 0 };
      case "fill":
        return { do: "fill", id, colour: "accent" };
      case "text":
        return { do: "text", id };
      case "play":
      case "pause": {
        const video = videos.some((one) => one.value === id) ? id : (videos[0]?.value ?? id);
        return { do: verb, id: video };
      }
      case "slide":
        return { do: "slide", number: 1 };
      default:
        return { do: verb };
    }
  };
  const firstTarget = others[0] === undefined ? itself : targetOf(others[0]);
  const afterChoices = play.filter(
    (one) => one.index !== index && one.groups.length > 0 && one.id !== null,
  );
  const hasText = rows.some((row) => row.action.do === "text");
  const hasLink = rows.some((row) => row.action.do === "link");
  const piece = mine?.piece ?? null;
  return (
    <PanelSection
      title="When this is clicked"
      action={
        rows.length === 0 || onPlayTrigger === undefined ? null : (
          <Tip label="Play these actions">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Play these actions"
              onClick={() => onPlayTrigger(index)}
            >
              <PlayIcon />
            </Button>
          </Tip>
        )
      }
    >
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Make something happen while presenting: show, hide or move things, change words, or go to
          another slide.
        </p>
      ) : (
        <>
          <LabelledField label="Runs when">
            <ChoiceField
              label="Runs when"
              value={whenValue(mine?.on ?? null)}
              choices={afterChoices.length === 0 ? WHENS.slice(0, 3) : WHENS}
              onPick={(when) => {
                const first = afterChoices[0]?.id;
                onTrigger(index, {
                  on:
                    when === "after"
                      ? first === undefined || first === null
                        ? null
                        : { after: first }
                      : when,
                });
              }}
            />
          </LabelledField>
          {typeof mine?.on === "object" && mine.on !== null ? (
            <LabelledField label="After">
              <ChoiceField
                label="After which"
                value={mine.on.after}
                choices={afterChoices.map((one) => ({
                  value: one.id ?? "",
                  label: layers.find((layer) => layer.index === one.index)?.label ?? "Element",
                }))}
                onPick={(after) => onTrigger(index, { on: { after } })}
              />
            </LabelledField>
          ) : null}
          <ol className="flex flex-col gap-1.5" aria-label="Actions">
            {rows.map((row, at) => (
              <li
                // oxlint-disable-next-line react/no-array-index-key -- actions are places in the list
                key={at}
                className="flex flex-col gap-1 rounded-md border border-border p-1.5"
                data-slide-action={row.action.do}
              >
                {at === 0 ? null : (
                  <ChoiceField
                    label={`When action ${at + 1} starts`}
                    value={row.waits ? "after" : "with"}
                    choices={[
                      { value: "with", label: "With the one before" },
                      { value: "after", label: "After the one before" },
                    ]}
                    onPick={(when) => change(at, { ...row, waits: when === "after" })}
                  />
                )}
                <div className="flex items-center gap-0.5">
                  <div className="min-w-0 flex-1">
                    <ChoiceField
                      label={`Action ${at + 1}`}
                      value={row.action.do}
                      choices={verbs}
                      onPick={(verb) =>
                        change(at, {
                          ...row,
                          action: fresh(verb, "id" in row.action ? row.action.id : firstTarget),
                        })
                      }
                    />
                  </div>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove action ${at + 1}`}
                    onClick={() => save(rows.filter((_, place) => place !== at))}
                  >
                    <XIcon />
                  </Button>
                </div>
                <ActionFields
                  row={row}
                  position={at}
                  targets={row.action.do === "play" || row.action.do === "pause" ? videos : targets}
                  labelOf={labelOf}
                  onChange={(action) => change(at, { ...row, action })}
                  onGhost={
                    onGhost === undefined || row.action.do !== "move"
                      ? undefined
                      : () => {
                          const action = row.action;
                          if (action.do !== "move") return;
                          const target = /^@(\d+)$/.exec(action.id);
                          const targetIndex =
                            target === null ? ids.indexOf(action.id) : Number(target[1]);
                          if (targetIndex < 0) return;
                          onGhost(targetIndex, { x: action.x, y: action.y }, (x, y) =>
                            change(at, { ...row, action: { ...action, x, y } }),
                          );
                        }
                  }
                />
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            A second click does them again: what is already shown, moved or changed stays as it is.
          </p>
          {hasText ? (
            <LabelledField label="New words">
              <TextInput
                label="New words"
                value={mine?.text ?? ""}
                onCommit={(text) => onTrigger(index, { text })}
              />
            </LabelledField>
          ) : null}
          {hasLink ? (
            <LabelledField label="Link">
              <TextInput
                label="Link to open"
                value={mine?.href ?? ""}
                placeholder="https://"
                onCommit={(href) => onTrigger(index, { href: href === "" ? null : href })}
              />
            </LabelledField>
          ) : null}
        </>
      )}
      <Button
        size="compact"
        variant="outline"
        disabled={rows.length >= 12}
        onClick={() =>
          save([
            ...rows,
            {
              action: fresh(others.length === 0 ? "emph" : "show", firstTarget),
              waits: rows.length > 0,
            },
          ])
        }
      >
        <PlusIcon />
        {rows.length === 0 ? "Add a click action" : "Add action"}
      </Button>
      {piece !== null && piece !== "drag" ? null : (
        <>
          <label className="flex items-center justify-between gap-2 text-xs">
            Can be dragged while presenting
            <Switch
              size="sm"
              checked={piece === "drag"}
              onCheckedChange={(drag) => onTrigger(index, { drag })}
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs">
            Dragged pieces snap into it
            <Switch
              size="sm"
              checked={mine?.zone === true}
              onCheckedChange={(zone) => onTrigger(index, { zone })}
            />
          </label>
        </>
      )}
    </PanelSection>
  );
}

function TextInput({
  label,
  value,
  placeholder,
  onCommit,
}: {
  readonly label: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <Input
      nativeInput
      size="compact"
      aria-label={label}
      maxLength={2048}
      placeholder={placeholder}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") setDraft(null);
      }}
    />
  );
}

function ActionFields({
  row,
  position,
  targets,
  labelOf,
  onChange,
  onGhost,
}: {
  readonly row: Row;
  readonly position: number;
  readonly targets: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly labelOf: (id: string) => string;
  readonly onChange: (action: RoomSlidePlayAction) => void;
  readonly onGhost: (() => void) | undefined;
}) {
  const action = row.action;
  const name = `action ${position + 1}`;
  const target =
    "id" in action ? (
      <ChoiceField
        label={`What ${name} changes`}
        value={action.id}
        choices={
          targets.some((one) => one.value === action.id)
            ? targets
            : [{ value: action.id, label: labelOf(action.id) }, ...targets]
        }
        onPick={(id) => onChange({ ...action, id })}
      />
    ) : null;
  if (action.do === "show" || action.do === "hide" || action.do === "emph") {
    const effects =
      action.do === "show" ? SLIDE_BUILDS : action.do === "hide" ? SLIDE_EXITS : SLIDE_EMPHASES;
    return (
      <>
        {target}
        <ChoiceField
          label={`How ${name} looks`}
          value={action.effect}
          choices={effects}
          onPick={(effect) => onChange({ ...action, effect })}
        />
      </>
    );
  }
  if (action.do === "move") {
    return (
      <>
        {target}
        <FieldRow>
          <NumberField
            label={`${name} across`}
            prefix="X"
            value={action.x}
            least={-4000}
            most={4000}
            onCommit={(x) => onChange({ ...action, x })}
          />
          <NumberField
            label={`${name} down`}
            prefix="Y"
            value={action.y}
            least={-4000}
            most={4000}
            onCommit={(y) => onChange({ ...action, y })}
          />
        </FieldRow>
        <FieldRow>
          <NumberField
            label={`${name} size`}
            prefix="Size"
            value={Math.round(action.scale * 100)}
            least={10}
            most={500}
            suffix="%"
            onCommit={(value) => onChange({ ...action, scale: value / 100 })}
          />
          <NumberField
            label={`${name} turn`}
            prefix="Turn"
            value={action.rotate}
            least={-360}
            most={360}
            suffix="°"
            onCommit={(rotate) => onChange({ ...action, rotate })}
          />
        </FieldRow>
        {onGhost === undefined ? null : (
          <Button size="compact" variant="outline" onClick={onGhost}>
            <Move3DIcon />
            Move it here
          </Button>
        )}
      </>
    );
  }
  if (action.do === "fill") {
    return (
      <>
        {target}
        <ChoiceField
          label={`Fill for ${name}`}
          value={FILLS.some((one) => one.value === action.colour) ? action.colour : "accent"}
          choices={FILLS}
          onPick={(colour) => onChange({ ...action, colour })}
        />
      </>
    );
  }
  if (action.do === "text") return target;
  if (action.do === "play" || action.do === "pause") {
    return (
      <>
        {target}
        {action.do === "play" ? (
          <p className="text-xs text-muted-foreground">
            A YouTube or Vimeo video starts without sound, as browsers allow. A Loom video cannot be
            started this way.
          </p>
        ) : null}
      </>
    );
  }
  if (action.do === "slide") {
    return (
      <LabelledField label="Slide">
        <NumberField
          label={`Slide for ${name}`}
          value={action.number}
          least={1}
          most={999}
          onCommit={(number) => onChange({ ...action, number })}
        />
      </LabelledField>
    );
  }
  return null;
}

/** What on the slide does something while presenting, for the Animate tab's order list. */
export function SlidePlayList({
  play = [],
  ids = [],
  layers,
  selected,
  onSelect,
}: {
  readonly play?: ReadonlyArray<SlidePlayElement> | undefined;
  readonly ids?: ReadonlyArray<string | null> | undefined;
  readonly layers: ReadonlyArray<SlideLayer>;
  readonly selected: ReadonlyArray<number>;
  readonly onSelect: (index: number) => void;
}) {
  const labelOf = (index: number) =>
    layers.find((layer) => layer.index === index)?.label ?? "Element";
  const byId = new Map(ids.flatMap((id, index) => (id === null ? [] : [[id, index] as const])));
  const summary = (one: SlidePlayElement) => {
    if (one.groups.length === 0) {
      return one.piece === null ? (one.zone ? "Drop zone" : "") : SLIDE_PLAY_TITLES[one.piece];
    }
    const when =
      one.on === "hover"
        ? "Pointed at"
        : one.on === "appear"
          ? "Appears"
          : typeof one.on === "object" && one.on !== null
            ? "After"
            : "Click";
    const what = one.groups
      .flat()
      .map((action) => {
        const verb = VERBS.find((verb) => verb.value === action.do)?.label ?? action.do;
        const target = "id" in action ? byId.get(action.id) : undefined;
        return target === undefined ? verb : `${verb} ${labelOf(target)}`;
      })
      .join(", ");
    return `${when} · ${what}`;
  };
  if (play.length === 0) {
    return (
      <PanelSection title="Make it interactive">
        <p className="text-xs text-muted-foreground">
          Pick something on the slide and add a click action here, or add a ready-made piece from
          Interactive in the top bar. They work while presenting.
        </p>
      </PanelSection>
    );
  }
  return (
    <PanelSection title="Interactive">
      <ul className="flex flex-col gap-0.5" aria-label="Interactive">
        {play.map((one) => (
          <li key={one.index}>
            <button
              type="button"
              className={cn(
                "flex h-7 w-full items-center gap-1.5 rounded-sm px-2 text-start text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                selected.includes(one.index) && "bg-accent",
              )}
              onClick={() => onSelect(one.index)}
            >
              <MousePointerClickIcon
                aria-hidden
                className="size-3.5 shrink-0 text-muted-foreground"
              />
              <span className="min-w-0 shrink-0 truncate">{labelOf(one.index)}</span>
              <span className="min-w-0 flex-1 truncate text-end text-muted-foreground">
                {summary(one)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </PanelSection>
  );
}
