import { useState, useSyncExternalStore } from "react";

import { cn } from "~/lib/utils";
import {
  pictureBackdrop,
  samplePictureBackdrop,
  subscribePictureBackdrops,
} from "~/lib/pictureBackdrop";

/**
 * A person's account picture. Once loaded it paints its own backdrop, white or ink to suit the
 * picture, so nothing behind it shows through a see-through picture. Size and shape it with
 * `className`.
 */
export function AccountPicture({
  src,
  className,
  onLoad,
  onError,
}: {
  readonly src: string;
  readonly className?: string | undefined;
  readonly onLoad?: (() => void) | undefined;
  readonly onError?: (() => void) | undefined;
}) {
  const backdrop = useSyncExternalStore(subscribePictureBackdrops, () => pictureBackdrop(src));
  const [loaded, setLoaded] = useState<string | null>(null);
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      // The picture's host never learns which page shows it.
      referrerPolicy="no-referrer"
      className={cn(
        "object-cover",
        loaded === src && (backdrop === "dark" ? "bg-brand-ink" : "bg-white"),
        className,
      )}
      data-picture-backdrop={loaded === src ? backdrop : undefined}
      onLoad={() => {
        setLoaded(src);
        samplePictureBackdrop(src);
        onLoad?.();
      }}
      onError={onError}
    />
  );
}
