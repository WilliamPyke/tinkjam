import { FrameStandIn } from "../LiveFrames";
import { SLIDE_HEIGHT, SLIDE_WIDTH, slideStillDocument } from "./slideEdit.logic";

/**
 * A still picture of a slide, `width` CSS pixels wide: its page in a frame that may run nothing,
 * scaled down, that takes no pointer. Until `live`, a stand-in of its colour and title.
 */
export function SlideThumb({
  body,
  width,
  live = true,
}: {
  readonly body: string;
  readonly width: number;
  readonly live?: boolean;
}) {
  const scale = width / SLIDE_WIDTH;
  return (
    <div
      aria-hidden
      className="relative overflow-hidden bg-white"
      style={{ width, height: Math.round(SLIDE_HEIGHT * scale) }}
    >
      {live ? null : <FrameStandIn body={body} slide className="absolute inset-0" />}
      {live ? (
        <iframe
          title="Slide"
          tabIndex={-1}
          sandbox=""
          srcDoc={slideStillDocument(body)}
          className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
          style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})` }}
        />
      ) : null}
    </div>
  );
}
