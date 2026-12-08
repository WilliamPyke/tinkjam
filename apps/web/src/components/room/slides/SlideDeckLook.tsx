import { ImageIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Switch } from "../../ui/switch";
import { slideImageAddress } from "./slideEdit.logic";
import { LabelledField, PanelSection } from "./SlideFields";
import { type SlideFurniture, slideFurnitureHidden } from "./slideFurniture.logic";
import { slideHasLayout } from "./slideLayoutChange.logic";
import { PICTURE_ADDRESS_ONLY, prepareSlidePicture, type SlidePictureUpload } from "./slidePicture";
import { slideThemeApplies } from "./slideTheme.logic";

/** Layout, with nothing selected: opens the layouts for a slide made from one. */
export function SlideLayoutChange({
  body,
  onPick,
}: {
  readonly body: string;
  readonly onPick: () => void;
}) {
  return (
    <PanelSection title="Layout">
      {slideHasLayout(body) ? (
        <>
          <Button size="compact" variant="outline" onClick={onPick} data-slide-relayout>
            Change layout
          </Button>
          <p className="text-xs text-muted-foreground">Your words move to the new layout.</p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          This slide was not made from a layout, so it has none to change.
        </p>
      )}
    </PanelSection>
  );
}

/**
 * The deck's slide numbers, footer and logo, set once for every slide that follows the theme, and
 * whether this slide leaves them off.
 */
export function SlideDeckFurniture({
  body,
  furniture,
  onFurniture,
  onHidden,
  uploadPicture,
}: {
  readonly body: string;
  readonly furniture: SlideFurniture;
  readonly onFurniture: (furniture: SlideFurniture) => void;
  readonly onHidden: (hidden: boolean) => void;
  readonly uploadPicture: SlidePictureUpload | undefined;
}) {
  const [footer, setFooter] = useState<string | null>(null);
  const commitFooter = () => {
    if (footer !== null && footer.trim() !== furniture.footer) {
      onFurniture({ ...furniture, footer: footer.trim() });
    }
    setFooter(null);
  };
  const any = furniture.numbers || furniture.footer !== "" || furniture.logo !== "";
  return (
    <PanelSection title="Deck" meta="On every slide">
      <label className="flex min-h-7 items-center justify-between gap-2 text-ui-sm text-muted-foreground">
        Slide numbers
        <Switch
          size="sm"
          checked={furniture.numbers}
          onCheckedChange={(numbers) => onFurniture({ ...furniture, numbers })}
        />
      </label>
      <LabelledField label="Footer">
        <Input
          nativeInput
          size="compact"
          aria-label="Footer"
          placeholder="None"
          maxLength={120}
          value={footer ?? furniture.footer}
          onChange={(event) => setFooter(event.target.value)}
          onBlur={commitFooter}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitFooter();
            if (event.key === "Escape") setFooter(null);
          }}
        />
      </LabelledField>
      <LabelledField label="Logo">
        <LogoField
          logo={furniture.logo}
          onLogo={(logo) => onFurniture({ ...furniture, logo })}
          uploadPicture={uploadPicture}
        />
      </LabelledField>
      {!slideThemeApplies(body) ? (
        <p className="text-xs text-muted-foreground">
          This slide keeps its own look, so these do not show on it.
        </p>
      ) : !any ? null : (
        <label className="flex min-h-7 items-center justify-between gap-2 text-ui-sm text-muted-foreground">
          Show on this slide
          <Switch
            size="sm"
            checked={!slideFurnitureHidden(body)}
            onCheckedChange={(shown) => onHidden(!shown)}
          />
        </label>
      )}
    </PanelSection>
  );
}

function LogoField({
  logo,
  onLogo,
  uploadPicture,
}: {
  readonly logo: string;
  readonly onLogo: (logo: string) => void;
  readonly uploadPicture: SlidePictureUpload | undefined;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const use = (src: string) => {
    onLogo(src);
    setOpen(false);
    setAddress("");
    setProblem(null);
  };
  const upload = async (file: File) => {
    if (uploadPicture === undefined) return setProblem(PICTURE_ADDRESS_ONLY);
    setBusy(true);
    setProblem(null);
    const ready = await prepareSlidePicture(file);
    const kept = "problem" in ready ? ready : await uploadPicture(ready.image);
    setBusy(false);
    if ("problem" in kept) setProblem(kept.problem);
    else use(kept.src);
  };
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setProblem(null);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              size="compact"
              variant="outline"
              aria-label={logo === "" ? "Add a logo" : "Change the logo"}
              data-slide-logo
            />
          }
        >
          {logo === "" ? (
            <ImageIcon />
          ) : (
            <img
              alt=""
              src={logo}
              referrerPolicy="no-referrer"
              className="h-4 max-w-16 object-contain"
            />
          )}
          <span className="min-w-0 flex-1 truncate text-start">
            {logo === "" ? "None" : busy ? "Adding…" : "Change"}
          </span>
        </PopoverTrigger>
        <PopoverPopup padding="compact" width="md" align="end">
          <div className="flex flex-col gap-2">
            {uploadPicture === undefined ? null : (
              <Button
                size="compact"
                variant="outline"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
              >
                {busy ? "Adding…" : "Choose an image file"}
              </Button>
            )}
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const url = slideImageAddress(address);
                if (url === null) setProblem("Use an image address that starts with https://");
                else use(url);
              }}
            >
              <label className="text-xs font-medium" htmlFor="slide-logo-address">
                Logo address
              </label>
              <div className="flex gap-1.5">
                <Input
                  nativeInput
                  size="compact"
                  id="slide-logo-address"
                  placeholder="https://"
                  value={address}
                  aria-invalid={problem !== null}
                  onChange={(event) => setAddress(event.target.value)}
                />
                <Button size="compact" type="submit" disabled={address.trim() === ""}>
                  Use
                </Button>
              </div>
            </form>
            {problem === null ? null : (
              <p className="text-xs text-destructive-foreground">{problem}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Shows small in the bottom corner of every slide.
            </p>
          </div>
        </PopoverPopup>
      </Popover>
      {logo === "" ? null : (
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Remove the logo"
          onClick={() => onLogo("")}
        >
          <XIcon />
        </Button>
      )}
      {uploadPicture === undefined ? null : (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="Logo file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file !== undefined) void upload(file);
          }}
        />
      )}
    </div>
  );
}
