import {
  ROOM_SLIDE_PLAY_LIMITS,
  roomSlidePlayAttributes,
  roomSlidePlayInner,
  type RoomSlidePlaySettings,
} from "@t3tools/shared/roomSlidePlay";
import { PlusIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import { ChoiceField, FieldRow, LabelledField, NumberField, PanelSection } from "./SlideFields";
import { SLIDE_PLAY_KIT } from "./slidePlay.logic";
import type { SlidePictureUpload } from "./slidePicture";

/** What the slide editor's frame needs to change a piece: its attributes and what it draws. */
export const slidePlayChange = (settings: RoomSlidePlaySettings) => ({
  attrs: roomSlidePlayAttributes(settings),
  html: roomSlidePlayInner(settings),
});

export const SLIDE_PLAY_TITLES: Readonly<Record<RoomSlidePlaySettings["kind"], string>> = {
  connect: "Connect",
  reveal: "Reveal on click",
  compare: "Before and after",
  count: "Count up",
  tabs: "Tabs",
  hotspots: "Hotspots",
  drag: "Drag and sort",
};

const COLOURS = [
  { value: "accent", label: "Accent" },
  { value: "ink", label: "Text" },
  { value: "muted", label: "Quiet text" },
  { value: "note-1", label: "Yellow note" },
  { value: "note-2", label: "Green note" },
  { value: "note-3", label: "Blue note" },
  { value: "note-4", label: "Pink note" },
] as const;

/** Words typed in a small field, applied on Enter or on leaving it; kept when `onCommit` refuses. */
function WordsField({
  label,
  value,
  most,
  placeholder,
  invalid,
  onCommit,
}: {
  readonly label: string;
  readonly value: string;
  readonly most: number;
  readonly placeholder?: string;
  readonly invalid?: boolean;
  readonly onCommit: (value: string) => boolean | void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value && onCommit(draft.trim()) === false) return;
    setDraft(null);
  };
  return (
    <Input
      nativeInput
      size="compact"
      aria-label={label}
      aria-invalid={invalid === true ? true : undefined}
      maxLength={most}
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

function Words(props: {
  readonly label: string;
  readonly value: string;
  readonly most?: number;
  readonly placeholder?: string;
  readonly onCommit: (value: string) => void;
}) {
  return (
    <LabelledField label={props.label}>
      <WordsField {...props} most={props.most ?? ROOM_SLIDE_PLAY_LIMITS.words} />
    </LabelledField>
  );
}

/** Keeps an image file with the board, ready for a piece: its address, or what went wrong. */
export type SlidePlayPictureUpload = (file: File) => ReturnType<SlidePictureUpload>;

const PICTURE_REFUSED = "Use an image address that starts with https://";

/**
 * A picture's address, empty for none, or a file kept with the board. Only an address a slide may
 * load is ever written; another stays in the field with the reason.
 */
function Picture({
  label,
  value,
  onCommit,
  onUpload,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly onCommit: (value: string | null) => void;
  readonly onUpload: SlidePlayPictureUpload | undefined;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (file: File) => {
    if (onUpload === undefined) return;
    setAdding(true);
    setProblem(null);
    const kept = await onUpload(file);
    setAdding(false);
    const src = "src" in kept ? SLIDE_PLAY_KIT.picture(kept.src) : null;
    if (src === null) setProblem("problem" in kept ? kept.problem : PICTURE_REFUSED);
    else onCommit(src);
  };
  return (
    <>
      <LabelledField label={label}>
        <WordsField
          label={`${label} address`}
          value={value ?? ""}
          most={2048}
          placeholder="https://"
          invalid={problem !== null}
          onCommit={(typed) => {
            const src = typed === "" ? null : SLIDE_PLAY_KIT.picture(typed);
            if (typed !== "" && src === null) {
              setProblem(PICTURE_REFUSED);
              return false;
            }
            setProblem(null);
            onCommit(src);
          }}
        />
      </LabelledField>
      {onUpload === undefined ? null : (
        <>
          <Button
            size="compact"
            variant="outline"
            disabled={adding}
            onClick={() => fileRef.current?.click()}
          >
            {adding ? "Adding the image…" : "Choose an image file"}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            aria-label={`${label} file`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== undefined) void upload(file);
            }}
          />
        </>
      )}
      {problem === null ? null : <p className="text-xs text-destructive-foreground">{problem}</p>}
    </>
  );
}

/** The Design tab's part for a selected interactive piece. */
export function SlidePlayDesign({
  settings,
  onChange,
  onUpload,
}: {
  readonly settings: RoomSlidePlaySettings;
  readonly onChange: (settings: RoomSlidePlaySettings) => void;
  /** Keeps a picture file with the board; absent where pictures go by address only. */
  readonly onUpload?: SlidePlayPictureUpload | undefined;
}) {
  const set = (patch: Partial<RoomSlidePlaySettings>) => onChange({ ...settings, ...patch });
  return (
    <PanelSection title={SLIDE_PLAY_TITLES[settings.kind]}>
      {settings.kind === "connect" ? (
        <ConnectFields settings={settings} set={set} onUpload={onUpload} />
      ) : null}
      {settings.kind === "reveal" ? (
        <RevealFields settings={settings} set={set} onUpload={onUpload} />
      ) : null}
      {settings.kind === "compare" ? (
        <>
          <Picture
            label="Before"
            value={settings.picture}
            onCommit={(picture) => set({ picture })}
            onUpload={onUpload}
          />
          <Picture
            label="After"
            value={settings.pictureAfter}
            onCommit={(pictureAfter) => set({ pictureAfter })}
            onUpload={onUpload}
          />
          <Words
            label="Left label"
            value={settings.before}
            most={ROOM_SLIDE_PLAY_LIMITS.chip}
            onCommit={(before) => set({ before })}
          />
          <Words
            label="Right label"
            value={settings.after}
            most={ROOM_SLIDE_PLAY_LIMITS.chip}
            onCommit={(after) => set({ after })}
          />
          <LabelledField label="Starts at">
            <NumberField
              label="Handle starts at"
              value={settings.at}
              least={0}
              most={100}
              suffix="%"
              onCommit={(at) => set({ at })}
            />
          </LabelledField>
        </>
      ) : null}
      {settings.kind === "count" ? <CountFields settings={settings} set={set} /> : null}
      {settings.kind === "tabs" ? <TabsFields settings={settings} set={set} /> : null}
      {settings.kind === "hotspots" ? (
        <HotspotFields settings={settings} set={set} onUpload={onUpload} />
      ) : null}
      <p className="text-xs text-muted-foreground">
        Works while presenting, and stays as it was left when you come back to this slide.
      </p>
    </PanelSection>
  );
}

interface FieldsProps {
  readonly settings: RoomSlidePlaySettings;
  readonly set: (patch: Partial<RoomSlidePlaySettings>) => void;
  readonly onUpload?: SlidePlayPictureUpload | undefined;
}

function ConnectFields({ settings, set, onUpload }: FieldsProps) {
  return (
    <>
      <Words
        label="Name"
        value={settings.label}
        most={ROOM_SLIDE_PLAY_LIMITS.label}
        onCommit={(label) => set({ label })}
      />
      <Picture
        label="Picture"
        value={settings.picture}
        onCommit={(picture) => set({ picture })}
        onUpload={onUpload}
      />
      <Words label="Before" value={settings.before} onCommit={(before) => set({ before })} />
      <Words label="After" value={settings.after} onCommit={(after) => set({ after })} />
      <Words
        label="Tag before"
        value={settings.chip}
        most={ROOM_SLIDE_PLAY_LIMITS.chip}
        onCommit={(chip) => set({ chip })}
      />
      <Words
        label="Tag after"
        value={settings.chipAfter}
        most={ROOM_SLIDE_PLAY_LIMITS.chip}
        onCommit={(chipAfter) => set({ chipAfter })}
      />
      <LabelledField label="Dot">
        <ChoiceField
          label="Dot side"
          value={settings.port}
          choices={[
            { value: "right", label: "Right" },
            { value: "left", label: "Left" },
            { value: "top", label: "Top" },
            { value: "bottom", label: "Bottom" },
          ]}
          onPick={(port) => set({ port })}
        />
      </LabelledField>
      <LabelledField label="Line">
        <ChoiceField
          label="Line colour"
          value={COLOURS.some((one) => one.value === settings.wire) ? settings.wire : "accent"}
          choices={COLOURS}
          onPick={(wire) => set({ wire })}
        />
      </LabelledField>
      <LabelledField label="Line style">
        <ChoiceField
          label="Line style"
          value={settings.dash}
          choices={[
            { value: "solid", label: "Solid" },
            { value: "dashed", label: "Dashed" },
            { value: "dotted", label: "Dotted" },
          ]}
          onPick={(dash) => set({ dash })}
        />
      </LabelledField>
      <label className="flex items-center justify-between gap-2 text-xs">
        Connecting moves to the next click
        <Switch size="sm" checked={settings.next} onCheckedChange={(next) => set({ next })} />
      </label>
      <p className="text-xs text-muted-foreground">
        Drag from this tile&apos;s dot to another tile&apos;s while presenting.
      </p>
    </>
  );
}

function RevealFields({ settings, set, onUpload }: FieldsProps) {
  return (
    <>
      <LabelledField label="Style">
        <ChoiceField
          label="Reveal style"
          value={settings.reveal}
          choices={[
            { value: "flip", label: "Flip card" },
            { value: "cover", label: "Cover slides away" },
            { value: "blur", label: "Blurred picture" },
          ]}
          onPick={(reveal) => set({ reveal })}
        />
      </LabelledField>
      {settings.reveal === "blur" ? null : (
        <Words
          label={settings.reveal === "flip" ? "Front" : "Cover"}
          value={settings.front}
          onCommit={(front) => set({ front })}
        />
      )}
      {settings.reveal === "blur" || settings.picture === null ? (
        <Words
          label={settings.reveal === "flip" ? "Back" : "Under"}
          value={settings.back}
          onCommit={(back) => set({ back })}
        />
      ) : null}
      {settings.reveal === "flip" ? null : (
        <Picture
          label="Picture"
          value={settings.picture}
          onCommit={(picture) => set({ picture })}
          onUpload={onUpload}
        />
      )}
    </>
  );
}

function CountFields({ settings, set }: FieldsProps) {
  return (
    <>
      <FieldRow>
        <NumberField
          label="Count from"
          prefix="From"
          value={settings.from}
          least={-1e9}
          most={1e9}
          decimals={settings.places}
          onCommit={(from) => set({ from })}
        />
        <NumberField
          label="Count to"
          prefix="To"
          value={settings.to}
          least={-1e9}
          most={1e9}
          decimals={settings.places}
          onCommit={(to) => set({ to })}
        />
      </FieldRow>
      <FieldRow>
        <WordsField
          label="Before the number"
          value={settings.prefix}
          most={8}
          placeholder="Before"
          onCommit={(prefix) => set({ prefix })}
        />
        <WordsField
          label="After the number"
          value={settings.suffix}
          most={8}
          placeholder="After"
          onCommit={(suffix) => set({ suffix })}
        />
      </FieldRow>
      <FieldRow>
        <NumberField
          label="Count for"
          prefix="Time"
          value={settings.ms / 1000}
          least={0}
          most={10}
          step={0.1}
          decimals={1}
          suffix="s"
          onCommit={(value) => set({ ms: Math.round(value * 1000) })}
        />
        <NumberField
          label="Decimal places"
          prefix=".0"
          value={settings.places}
          least={0}
          most={3}
          onCommit={(places) => set({ places })}
        />
      </FieldRow>
      <LabelledField label="Starts">
        <ChoiceField
          label="When it counts"
          value={settings.onClick ? "click" : "appear"}
          choices={[
            { value: "appear", label: "When it appears" },
            { value: "click", label: "When clicked" },
          ]}
          onPick={(on) => set({ onClick: on === "click" })}
        />
      </LabelledField>
      {settings.onClick ? null : (
        <label className="flex items-center justify-between gap-2 text-xs">
          Count again each time the slide is shown
          <Switch size="sm" checked={settings.again} onCheckedChange={(again) => set({ again })} />
        </label>
      )}
    </>
  );
}

function TabsFields({ settings, set }: FieldsProps) {
  const tabs = settings.tabs;
  const change = (at: number, patch: Partial<RoomSlidePlaySettings["tabs"][number]>) =>
    set({ tabs: tabs.map((tab, index) => (index === at ? { ...tab, ...patch } : tab)) });
  return (
    <>
      {tabs.map((tab, at) => (
        // oxlint-disable-next-line react/no-array-index-key -- tabs are places in the row
        <div key={at} className="flex flex-col gap-1 rounded-md border border-border p-1.5">
          <div className="flex items-center gap-0.5">
            <WordsField
              label={`Tab ${at + 1} label`}
              value={tab.label}
              most={ROOM_SLIDE_PLAY_LIMITS.chip}
              onCommit={(label) => change(at, { label })}
            />
            {tabs.length > ROOM_SLIDE_PLAY_LIMITS.tabsMin ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove tab ${at + 1}`}
                onClick={() =>
                  set({
                    tabs: tabs.filter((_, index) => index !== at),
                    open: Math.min(settings.open, tabs.length - 2),
                  })
                }
              >
                <XIcon />
              </Button>
            ) : null}
          </div>
          <WordsField
            label={`Tab ${at + 1} words`}
            value={tab.text}
            most={ROOM_SLIDE_PLAY_LIMITS.tabText}
            placeholder="What this tab shows"
            onCommit={(text) => change(at, { text })}
          />
        </div>
      ))}
      <Button
        size="compact"
        variant="outline"
        disabled={tabs.length >= ROOM_SLIDE_PLAY_LIMITS.tabsMax}
        onClick={() => set({ tabs: [...tabs, { label: `Option ${tabs.length + 1}`, text: "" }] })}
      >
        <PlusIcon />
        Add tab
      </Button>
      <LabelledField label="Open first">
        <ChoiceField
          label="Tab open first"
          value={String(Math.min(settings.open, tabs.length - 1))}
          choices={tabs.map((tab, at) => ({ value: String(at), label: tab.label }))}
          onPick={(open) => set({ open: Number(open) })}
        />
      </LabelledField>
    </>
  );
}

function HotspotFields({ settings, set, onUpload }: FieldsProps) {
  const spots = settings.spots;
  const change = (at: number, patch: Partial<RoomSlidePlaySettings["spots"][number]>) =>
    set({ spots: spots.map((spot, index) => (index === at ? { ...spot, ...patch } : spot)) });
  return (
    <>
      <Picture
        label="Picture"
        value={settings.picture}
        onCommit={(picture) => set({ picture })}
        onUpload={onUpload}
      />
      {spots.map((spot, at) => (
        // oxlint-disable-next-line react/no-array-index-key -- dots are numbered by their place
        <div key={at} className="flex flex-col gap-1 rounded-md border border-border p-1.5">
          <div className="flex items-center gap-1">
            <span className="w-4 text-center text-xs font-semibold">{at + 1}</span>
            <NumberField
              label={`Dot ${at + 1} across`}
              prefix="X"
              value={spot.x}
              least={0}
              most={100}
              suffix="%"
              onCommit={(x) => change(at, { x })}
            />
            <NumberField
              label={`Dot ${at + 1} down`}
              prefix="Y"
              value={spot.y}
              least={0}
              most={100}
              suffix="%"
              onCommit={(y) => change(at, { y })}
            />
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={`Remove dot ${at + 1}`}
              onClick={() => set({ spots: spots.filter((_, index) => index !== at) })}
            >
              <XIcon />
            </Button>
          </div>
          <WordsField
            label={`Dot ${at + 1} note`}
            value={spot.text}
            most={ROOM_SLIDE_PLAY_LIMITS.spotText}
            placeholder="What this dot says"
            onCommit={(text) => change(at, { text })}
          />
        </div>
      ))}
      <Button
        size="compact"
        variant="outline"
        disabled={spots.length >= ROOM_SLIDE_PLAY_LIMITS.spotsMax}
        onClick={() => set({ spots: [...spots, { x: 50, y: 50, text: "" }] })}
      >
        <PlusIcon />
        Add dot
      </Button>
    </>
  );
}
