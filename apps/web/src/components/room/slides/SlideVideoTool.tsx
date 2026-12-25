import { ClapperboardIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tip } from "./SlideFields";
import {
  ROOM_SLIDE_VIDEO_PROBLEM,
  type RoomSlideVideo,
  roomSlideVideoFromAddress,
  roomSlideVideoHtml,
} from "@t3tools/shared/roomSlideVideo";

/**
 * The top bar's Video tool: a YouTube, Vimeo or Loom link, or a video file's address. Its still is
 * kept with the board where `keepStill` can, else the slide shows a plain poster.
 */
export function SlideVideoTool({
  onInsert,
  keepStill,
}: {
  readonly onInsert: (html: string) => void;
  /** The board's own copy of the video's still, read once now; null when it has none. */
  readonly keepStill?: ((video: RoomSlideVideo) => Promise<string | null>) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = () => {
    const video = roomSlideVideoFromAddress(address);
    if (video === null) {
      setProblem(ROOM_SLIDE_VIDEO_PROBLEM);
      return;
    }
    setOpen(false);
    setAddress("");
    setProblem(null);
    if (keepStill === undefined) onInsert(roomSlideVideoHtml(video));
    else void keepStill(video).then((still) => onInsert(roomSlideVideoHtml(video, still)));
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setProblem(null);
      }}
    >
      <Tip label="Video">
        <PopoverTrigger
          render={
            <Button size="icon-sm" variant="ghost" aria-label="Video" data-slide-insert="video" />
          }
        >
          <ClapperboardIcon />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact" width="md">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <label className="text-xs font-medium" htmlFor="slide-video-address">
            Video link
          </label>
          <div className="flex gap-1.5">
            <Input
              nativeInput
              size="compact"
              id="slide-video-address"
              placeholder="https://youtube.com/watch?v=…"
              value={address}
              aria-invalid={problem !== null}
              onChange={(event) => setAddress(event.target.value)}
            />
            <Button size="compact" type="submit" disabled={address.trim() === ""}>
              Add
            </Button>
          </div>
          <p
            className={
              problem === null
                ? "text-xs text-muted-foreground"
                : "text-xs text-destructive-foreground"
            }
          >
            {problem ??
              "YouTube, Vimeo or Loom, or an .mp4 or .webm file. It plays when you present."}
          </p>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
