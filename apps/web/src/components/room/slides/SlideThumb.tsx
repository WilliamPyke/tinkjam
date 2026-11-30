import { SLIDE_HEIGHT, SLIDE_WIDTH, slideStillDocument } from "./slideEdit.logic";

/**
 * A still picture of a slide, `width` CSS pixels wide: its page in a frame that may run nothing,
 * scaled down, that takes no pointer.
 */
export function SlideThumb({ body, width }: { readonly body: string; readonly width: number }) {
  const scale = width / SLIDE_WIDTH;
  return (
    <div
      aria-hidden
      className="relative overflow-hidden bg-white"
      style={{ width, height: Math.round(SLIDE_HEIGHT * scale) }}
    >
      <iframe
        title="Slide"
        tabIndex={-1}
        sandbox=""
        srcDoc={slideStillDocument(body)}
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
        style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})` }}
      />
    </div>
  );
}
