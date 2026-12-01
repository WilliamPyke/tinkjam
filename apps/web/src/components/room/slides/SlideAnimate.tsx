import { GripVerticalIcon, LogInIcon, LogOutIcon, PlayIcon, SparklesIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Switch } from "../../ui/switch";
import { type SlideCueKind, type SlideCueWhen, slideStepRows } from "./slideAnimate.logic";
import type { SlideLayer, SlideSelection } from "./slideEdit.logic";
import {
  ChoiceField,
  FieldRow,
  LabelledField,
  NumberField,
  PanelSection,
  Tip,
} from "./SlideFields";
import {
  SLIDE_BUILDS,
  SLIDE_EASES,
  SLIDE_EMPHASES,
  SLIDE_EXITS,
  SLIDE_TRANSITIONS,
  type SlideChildIndex,
  type SlideEase,
  type SlideElementPatch,
  type SlideMotion,
  type SlideTransitionEffect,
} from "./slideMotion.logic";
import { useListDrag } from "./useListDrag";
import { SlidePlayList, type SlidePlayPanelProps, SlidePlayWhen } from "./SlidePlayWhen";

export interface SlideAnimateProps extends SlidePlayPanelProps {
  readonly motion: SlideMotion;
  readonly selection: SlideSelection | null;
  readonly layers: ReadonlyArray<SlideLayer>;
  readonly onElement: (
    index: SlideChildIndex,
    patch: SlideElementPatch,
    tag?: string | null,
  ) => void;
  readonly onWhen: (index: SlideChildIndex, kind: SlideCueKind, when: SlideCueWhen) => void;
  readonly onCueMoved: (index: SlideChildIndex, kind: SlideCueKind, step: number) => void;
  readonly onStepReordered: (from: number, to: number) => void;
  readonly onTransition: (
    transition: { effect: SlideTransitionEffect; ms?: number; ease?: SlideEase } | null,
    tag?: string | null,
  ) => void;
  readonly onApplyToAll: () => void;
  readonly onAdvance: (ms: number | null, tag?: string | null) => void;
  readonly onPlay: (index: SlideChildIndex, kind: SlideCueKind) => void;
  readonly onPlayAll: () => void;
  readonly onSelect: (index: SlideChildIndex) => void;
}

const NONE = "none";
const WHENS: ReadonlyArray<{ readonly value: SlideCueWhen; readonly label: string }> = [
  { value: "click", label: "On click" },
  { value: "with", label: "With previous" },
  { value: "after", label: "After previous" },
];
const CUES: ReadonlyArray<{
  readonly kind: SlideCueKind;
  readonly title: string;
  readonly effects: ReadonlyArray<{ readonly value: string; readonly label: string }>;
}> = [
  { kind: "build", title: "Appear", effects: SLIDE_BUILDS },
  { kind: "emphasis", title: "Emphasis", effects: SLIDE_EMPHASES },
  { kind: "exit", title: "Disappear", effects: SLIDE_EXITS },
];
const CUE_ICONS = { build: LogInIcon, emphasis: SparklesIcon, exit: LogOutIcon } as const;

const effectLabel = (kind: SlideCueKind, effect: string) =>
  CUES.find((cue) => cue.kind === kind)?.effects.find((one) => one.value === effect)?.label ??
  effect;

/** The patch that sets one kind of cue to an effect from its list, or clears it. */
const cuePatch = (kind: SlideCueKind, effect: string): SlideElementPatch => {
  if (kind === "build") {
    return { build: SLIDE_BUILDS.find((one) => one.value === effect)?.value ?? null };
  }
  if (kind === "exit") {
    return { exit: SLIDE_EXITS.find((one) => one.value === effect)?.value ?? null };
  }
  return { emphasis: SLIDE_EMPHASES.find((one) => one.value === effect)?.value ?? null };
};

const seconds = (ms: number) => Math.round(ms / 100) / 10;

/** The Animate tab: the selected element's animation, or the slide's arrival; then the order. */
export function SlideAnimate(props: SlideAnimateProps) {
  const { selection, motion } = props;
  const index =
    selection !== null && selection.count === 1 && selection.indexes.length === 1
      ? selection.indexes[0]
      : undefined;
  const element = index === undefined ? undefined : motion.elements[index];
  return (
    <>
      {selection === null || selection.count === 0 ? (
        <SlideArrival {...props} />
      ) : element === undefined ? (
        <PanelSection title="Animation">
          <p className="text-xs text-muted-foreground">
            Select one thing on the slide to animate it.
          </p>
        </PanelSection>
      ) : (
        <>
          <ElementAnimation {...props} element={element} />
          <SlidePlayWhen {...props} index={element.index} />
        </>
      )}
      <AnimationOrder {...props} />
      <SlidePlayList
        play={props.play}
        ids={props.ids}
        layers={props.layers}
        selected={selection?.indexes ?? []}
        onSelect={props.onSelect}
      />
    </>
  );
}

function ElementAnimation({
  motion,
  element,
  onElement,
  onWhen,
  onPlay,
}: SlideAnimateProps & { readonly element: SlideMotion["elements"][number] }) {
  const rows = slideStepRows(motion);
  const whenOf = (kind: SlideCueKind) =>
    rows
      .flatMap((row) => row.entries)
      .find((entry) => entry.index === element.index && entry.kind === kind)?.when ?? "click";
  const animated = element.build !== null || element.exit !== null || element.emphasis !== null;
  const opening = rows[0]?.entries[0];
  return (
    <PanelSection title="Animation">
      {CUES.map(({ kind, title, effects }) => {
        const cue = element[kind];
        return (
          <div key={kind} className="flex flex-col gap-1.5" data-slide-cue={kind}>
            <LabelledField label={title}>
              <div className="flex min-w-0 items-center gap-1">
                <div className="min-w-0 flex-1">
                  <ChoiceField
                    label={title}
                    value={cue?.effect ?? NONE}
                    choices={[{ value: NONE, label: "None" }, ...effects]}
                    onPick={(effect) => onElement(element.index, cuePatch(kind, effect))}
                  />
                </div>
                <Tip label={`Play ${title.toLowerCase()}`}>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Play ${title.toLowerCase()}`}
                    disabled={cue === null}
                    onClick={() => onPlay(element.index, kind)}
                  >
                    <PlayIcon />
                  </Button>
                </Tip>
              </div>
            </LabelledField>
            {cue === null ? null : (
              <LabelledField label="Starts">
                <ChoiceField
                  label={`When ${title.toLowerCase()} starts`}
                  value={whenOf(kind)}
                  choices={
                    opening?.index === element.index && opening.kind === kind
                      ? WHENS.slice(0, 1)
                      : WHENS
                  }
                  onPick={(when) => onWhen(element.index, kind, when)}
                />
              </LabelledField>
            )}
          </div>
        );
      })}
      {animated ? (
        <>
          <FieldRow>
            <NumberField
              label="Duration"
              prefix="Duration"
              value={seconds(element.ms)}
              least={0.1}
              most={5}
              step={0.1}
              decimals={1}
              suffix="s"
              onCommit={(value, tag) =>
                onElement(element.index, { ms: Math.round(value * 1000) }, tag)
              }
            />
            <NumberField
              label="Delay"
              prefix="Delay"
              value={seconds(element.delay)}
              least={0}
              most={5}
              step={0.1}
              decimals={1}
              suffix="s"
              onCommit={(value, tag) =>
                onElement(element.index, { delay: Math.round(value * 1000) }, tag)
              }
            />
          </FieldRow>
          <LabelledField label="Easing">
            <ChoiceField
              label="Easing"
              value={element.ease}
              choices={SLIDE_EASES}
              onPick={(ease) => onElement(element.index, { ease })}
            />
          </LabelledField>
          <p className="text-xs text-muted-foreground">
            Timing applies to each of this element&apos;s animations.
          </p>
        </>
      ) : null}
    </PanelSection>
  );
}

function SlideArrival({ motion, onTransition, onApplyToAll, onAdvance }: SlideAnimateProps) {
  const transition = motion.transition;
  return (
    <PanelSection title="Transition">
      <LabelledField label="Style">
        <ChoiceField
          label="Transition"
          value={transition?.effect ?? "none"}
          choices={SLIDE_TRANSITIONS}
          onPick={(effect) =>
            onTransition(
              effect === "none"
                ? null
                : transition === null
                  ? { effect }
                  : { effect, ms: transition.ms, ease: transition.ease },
            )
          }
        />
      </LabelledField>
      {transition === null ? null : (
        <>
          <LabelledField label="Duration">
            <NumberField
              label="Transition duration"
              value={seconds(transition.ms)}
              least={0.1}
              most={3}
              step={0.1}
              decimals={1}
              suffix="s"
              onCommit={(value, tag) =>
                onTransition({ ...transition, ms: Math.round(value * 1000) }, tag)
              }
            />
          </LabelledField>
          <LabelledField label="Easing">
            <ChoiceField
              label="Transition easing"
              value={transition.ease}
              choices={SLIDE_EASES}
              onPick={(ease) => onTransition({ ...transition, ease })}
            />
          </LabelledField>
        </>
      )}
      <Button size="compact" variant="outline" onClick={onApplyToAll}>
        Apply to all slides
      </Button>
      <label className="flex items-center justify-between gap-2 pt-1 text-xs">
        Move on by itself
        <Switch
          size="sm"
          checked={motion.advance !== null}
          onCheckedChange={(on) => onAdvance(on ? 5_000 : null)}
        />
      </label>
      {motion.advance === null ? null : (
        <LabelledField label="After">
          <NumberField
            label="Move on after"
            value={seconds(motion.advance)}
            least={0}
            most={60}
            step={0.5}
            decimals={1}
            suffix="s"
            onCommit={(value, tag) => onAdvance(Math.round(value * 1000), tag)}
          />
        </LabelledField>
      )}
    </PanelSection>
  );
}

function AnimationOrder({
  motion,
  layers,
  selection,
  onStepReordered,
  onCueMoved,
  onPlayAll,
  onSelect,
}: SlideAnimateProps) {
  const rows = slideStepRows(motion);
  const steps = useListDrag("step", "between", (from, at) => {
    const to = at > from ? at - 1 : at;
    if (to !== from) onStepReordered(from, to);
  });
  const cueDrag = useListDrag("step", "into", (from, at) => {
    const entry = rows.flatMap((row) => row.entries)[from];
    const target = rows[at];
    if (entry === undefined || target === undefined) return;
    if (target.entries.some((one) => one.index === entry.index && one.kind === entry.kind)) return;
    onCueMoved(entry.index, entry.kind, target.number);
  });
  const labelOf = (index: number) =>
    layers.find((layer) => layer.index === index)?.label ?? "Element";
  const selectedIndexes = selection?.indexes ?? [];
  const firstCue = rows.map((_, position) =>
    rows.slice(0, position).reduce((sum, row) => sum + row.entries.length, 0),
  );
  return (
    <PanelSection
      title="Animation order"
      action={
        <Button size="compact" variant="ghost" disabled={rows.length === 0} onClick={onPlayAll}>
          <PlayIcon />
          Play all
        </Button>
      }
    >
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nothing on this slide moves yet. Select something, then choose how it appears.
        </p>
      ) : (
        <ol className="flex flex-col gap-1" data-drag-list aria-label="Animation order">
          {rows.map((row, position) => (
            <li
              key={row.number}
              data-drag-row="step"
              data-slide-step={position + 1}
              className={cn(
                "relative rounded-md border border-border bg-background",
                cueDrag.drag !== null && cueDrag.drag.at === position && "border-primary",
                steps.drag?.from === position && "opacity-60",
              )}
            >
              {steps.drag !== null && steps.drag.at === position ? (
                <span
                  aria-hidden
                  className="absolute -top-1 right-0 left-0 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              {steps.drag !== null &&
              steps.drag.at === rows.length &&
              position === rows.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute right-0 -bottom-1 left-0 h-0.5 rounded-full bg-primary"
                />
              ) : null}
              <div
                className="flex h-7 cursor-grab touch-none items-center gap-1.5 border-b border-border px-1.5 text-xs font-medium text-muted-foreground active:cursor-grabbing"
                onPointerDown={(event) => steps.begin(event, position)}
              >
                <GripVerticalIcon aria-hidden className="size-3.5" />
                Click {position + 1}
              </div>
              <ul className="flex flex-col py-0.5">
                {row.entries.map((entry, place) => {
                  const flat = (firstCue[position] ?? 0) + place;
                  const Icon = CUE_ICONS[entry.kind];
                  return (
                    <li key={`${entry.index}-${entry.kind}`}>
                      <button
                        type="button"
                        className={cn(
                          "flex h-7 w-full cursor-grab touch-none items-center gap-1.5 rounded-sm px-2 text-start text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:cursor-grabbing",
                          selectedIndexes.includes(entry.index) && "bg-accent",
                        )}
                        onPointerDown={(event) => cueDrag.begin(event, flat)}
                        onClick={() => onSelect(entry.index)}
                      >
                        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{labelOf(entry.index)}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {entry.when === "click"
                            ? ""
                            : entry.when === "with"
                              ? "With · "
                              : "After · "}
                          {effectLabel(entry.kind, entry.effect)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {rows.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Drag a click to reorder it, or drag one thing onto another click.
        </p>
      ) : null}
    </PanelSection>
  );
}
