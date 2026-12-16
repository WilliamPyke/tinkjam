import { CropIcon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Switch } from "../../ui/switch";
import { Textarea } from "../../ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import type { SlideStyleChange } from "./SlideDesign";
import type { SlideMediaState } from "./slideEdit.logic";
import { ColorField, PanelSection } from "./SlideFields";
import {
  roomSlideVideoAutoplays,
  roomSlideVideoLabel,
  roomSlideVideoOf,
} from "@t3tools/shared/roomSlideVideo";

const SHAPES = [
  { value: "rectangle", label: "Square" },
  { value: "rounded", label: "Rounded" },
  { value: "circle", label: "Circle" },
] as const;

/** The Design tab's parts for a selected image, icon or video. */
export function SlideMediaDesign({
  kind,
  media,
  fill,
  onStyle,
}: {
  readonly kind: "image" | "icon" | "video";
  readonly media: SlideMediaState;
  /** An icon's colour. */
  readonly fill: string | null;
  readonly onStyle: (change: SlideStyleChange, tag?: string | null) => void;
}) {
  return (
    <>
      {kind === "image" && media.crop !== null ? (
        <CropSettings crop={media.crop} shape={media.shape} onStyle={onStyle} />
      ) : null}
      {kind === "icon" ? (
        <PanelSection title="Icon">
          <ColorField
            wide
            label="Icon colour"
            value={fill ?? ""}
            onPick={(color, tag) => onStyle({ fill: color }, tag)}
          />
        </PanelSection>
      ) : null}
      {kind === "video" && media.video !== null ? (
        <VideoSettings video={media.video} onStyle={onStyle} />
      ) : null}
      <DescribeField
        label={DESCRIBE_LABELS[kind]}
        decorative={kind !== "video"}
        value={media.alt}
        onDescribe={(alt) => onStyle({ alt })}
      />
    </>
  );
}

function CropSettings({
  crop,
  shape,
  onStyle,
}: {
  readonly crop: NonNullable<SlideMediaState["crop"]>;
  readonly shape: SlideMediaState["shape"];
  readonly onStyle: (change: SlideStyleChange) => void;
}) {
  if (crop.cropping) {
    return (
      <PanelSection title="Crop">
        {/* The editor leaves keys in a field alone, so crop mode's own controls take these. */}
        <div
          role="group"
          aria-label="Crop controls"
          className="flex flex-col gap-2"
          onKeyDown={(event) => {
            const onButton = event.target instanceof HTMLButtonElement;
            if (event.key === "Escape" || (event.key === "Enter" && !onButton)) {
              event.preventDefault();
              event.stopPropagation();
              onStyle({ crop: event.key === "Enter" ? "done" : "cancel" });
            }
          }}
        >
          <label className="flex items-center gap-2 text-xs">
            <span className="w-10 shrink-0 text-muted-foreground">Zoom</span>
            <input
              type="range"
              aria-label="Zoom"
              min={1}
              max={5}
              step={0.05}
              value={crop.zoom}
              onChange={(event) => onStyle({ cropZoom: Number(event.target.value) })}
              className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary"
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Drag the picture to move it, or the frame's handles to change what shows.
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="compact"
              aria-label="Done cropping"
              onClick={() => onStyle({ crop: "done" })}
            >
              Done
            </Button>
            <Button
              size="compact"
              variant="outline"
              aria-label="Cancel cropping"
              onClick={() => onStyle({ crop: "cancel" })}
            >
              Cancel
            </Button>
          </div>
        </div>
      </PanelSection>
    );
  }
  return (
    <PanelSection title="Crop">
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="compact"
          variant="outline"
          disabled={!crop.can}
          onClick={() => onStyle({ crop: "start" })}
        >
          <CropIcon />
          Crop
        </Button>
        {crop.cropped ? (
          <Button size="compact" variant="ghost" onClick={() => onStyle({ crop: "reset" })}>
            <RotateCcwIcon />
            Reset crop
          </Button>
        ) : null}
      </div>
      {shape === null ? null : (
        <ToggleGroup
          variant="segmented"
          aria-label="Picture shape"
          value={[shape]}
          onValueChange={(value) => {
            const next = SHAPES.find((one) => one.value === value[0]);
            if (next !== undefined) onStyle({ shape: next.value });
          }}
        >
          {SHAPES.map((one) => (
            <ToggleGroupItem key={one.value} value={one.value}>
              {one.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </PanelSection>
  );
}

function VideoSettings({
  video,
  onStyle,
}: {
  readonly video: NonNullable<SlideMediaState["video"]>;
  readonly onStyle: (change: SlideStyleChange) => void;
}) {
  const known = roomSlideVideoOf(video.address);
  return (
    <PanelSection title="Video">
      <p className="truncate text-xs text-muted-foreground">
        {known === null ? "This video's address cannot be played." : roomSlideVideoLabel(known)}
      </p>
      {known === null || !roomSlideVideoAutoplays(known) ? null : (
        <label className="flex items-center justify-between gap-2 text-xs">
          Play when the slide appears
          <Switch
            size="sm"
            checked={video.autoplay}
            onCheckedChange={(autoplay) => onStyle({ autoplay })}
          />
        </label>
      )}
      <p className="text-xs text-muted-foreground">
        {video.autoplay && known !== null && roomSlideVideoAutoplays(known)
          ? "The video plays when you present, without sound until you turn it up. Everywhere else it shows as a picture."
          : "The video plays when you present. Everywhere else it shows as a picture."}
      </p>
    </PanelSection>
  );
}

const DESCRIBE_LABELS = {
  image: "Describe this image",
  icon: "Describe this icon",
  video: "Describe this video",
} as const;

/** A description for screen readers, saved as one change when the field is left or on Enter. */
export function DescribeField({
  label,
  decorative,
  value,
  onDescribe,
}: {
  readonly label: string;
  /** Whether leaving it empty marks the thing as decoration. */
  readonly decorative: boolean;
  readonly value: string;
  readonly onDescribe: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onDescribe(draft.trim());
    setDraft(null);
  };
  return (
    <PanelSection title="Description">
      <Textarea
        size="sm"
        rows={2}
        aria-label={label}
        placeholder={label}
        maxLength={500}
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value.replace(/\s*\n\s*/g, " "))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
      <p className="text-xs text-muted-foreground">
        {decorative
          ? "Read out by screen readers. Leave it empty if it is only decoration."
          : "Read out by screen readers."}
      </p>
    </PanelSection>
  );
}
