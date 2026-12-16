import type { BoardPoint } from "./roomBoard.logic";

const GLIDE_MS = 200;
const FADE_MS = 200;
/** How long the pointer stays where it last worked before it fades. */
const LINGER_MS = 2_500;
/** How long a change is waited for to be drawn, so its ring lands on the card itself. */
const LANDED_WAIT_MS = 1_500;
const LANDED_CHECK_MS = 80;

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/**
 * The pointer of the person's voice on their own board: it goes to where a change is about to
 * land, and rings what landed. Moved outside React, as agents' cursors are, each move one CSS
 * transition and each ring one short animation: nothing repaints while it rests.
 */
export interface VoiceCompanion {
  readonly attach: (plane: HTMLElement | null, pointer: HTMLElement | null) => void;
  readonly flyTo: (point: BoardPoint) => void;
  readonly flyToCard: (ref: string) => void;
  /** Rings the cards a change landed on, once the board has drawn them. */
  readonly landed: (refs: ReadonlyArray<string>) => void;
  /** Its work is over for now: it stays a moment, then fades. */
  readonly rest: () => void;
  readonly hide: () => void;
}

export function createVoiceCompanion(): VoiceCompanion {
  let plane: HTMLElement | null = null;
  let pointer: HTMLElement | null = null;
  let at: BoardPoint | null = null;
  let linger: ReturnType<typeof setTimeout> | null = null;
  const checks = new Set<ReturnType<typeof setTimeout>>();

  const itemOf = (ref: string) =>
    plane?.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(ref)}"]`) ?? null;

  const over = (element: HTMLElement, point: BoardPoint) =>
    point.x >= element.offsetLeft &&
    point.x <= element.offsetLeft + element.offsetWidth &&
    point.y >= element.offsetTop &&
    point.y <= element.offsetTop + element.offsetHeight;

  const place = (point: BoardPoint, glide: boolean) => {
    if (pointer === null) return;
    pointer.style.transition =
      glide && !reducedMotion()
        ? `transform ${GLIDE_MS}ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity ${FADE_MS}ms ease-out`
        : `opacity ${FADE_MS}ms ease-out`;
    pointer.style.transform = `translate(${point.x}px, ${point.y}px)`;
    pointer.style.opacity = "1";
    pointer.dataset.voiceCompanion = "shown";
    at = point;
  };

  const flyTo = (point: BoardPoint) => {
    if (linger !== null) clearTimeout(linger);
    linger = null;
    if (at !== null || pointer === null) return place(point, true);
    // Drawn a little way off first, so it is seen to arrive.
    place({ x: point.x - 90, y: point.y + 70 }, false);
    void pointer.offsetWidth;
    place(point, true);
  };

  const ring = (element: HTMLElement) => {
    if (plane === null || typeof element.animate !== "function") return;
    const mark = document.createElement("div");
    mark.className = "pointer-events-none absolute rounded-xl border-2 border-primary";
    mark.dataset.voiceEffect = "landed";
    mark.style.cssText = `left:${element.offsetLeft - 4}px;top:${element.offsetTop - 4}px;width:${element.offsetWidth + 8}px;height:${element.offsetHeight + 8}px`;
    plane.append(mark);
    const still = reducedMotion();
    const animation = mark.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }]
        : [
            { opacity: 0, scale: 0.97 },
            { opacity: 1, scale: 1, offset: 0.2 },
            { opacity: 0, scale: 1.05 },
          ],
      { duration: 700, easing: "ease-out", fill: "backwards" },
    );
    const remove = () => mark.remove();
    animation.addEventListener("finish", remove);
    animation.addEventListener("cancel", remove);
  };

  const hide = () => {
    if (linger !== null) clearTimeout(linger);
    linger = null;
    for (const check of checks) clearTimeout(check);
    checks.clear();
    at = null;
    if (pointer === null) return;
    pointer.style.opacity = "0";
    delete pointer.dataset.voiceCompanion;
  };

  const rest = () => {
    if (linger !== null) clearTimeout(linger);
    linger = setTimeout(hide, LINGER_MS);
  };

  return {
    attach: (nextPlane, nextPointer) => {
      plane = nextPlane;
      pointer = nextPointer;
      if (nextPointer === null) at = null;
    },
    flyTo,
    flyToCard: (ref) => {
      const element = itemOf(ref);
      if (element === null) return;
      flyTo({
        x: element.offsetLeft + element.offsetWidth / 2,
        y: element.offsetTop + element.offsetHeight / 2,
      });
    },
    landed: (refs) => {
      const until = Date.now() + LANDED_WAIT_MS;
      const waiting = new Set(refs);
      const first = refs[0];
      const look = () => {
        for (const ref of waiting) {
          const element = itemOf(ref);
          if (element === null) continue;
          waiting.delete(ref);
          if (!document.hidden) ring(element);
          // It was sent to a section, or to where a card was: it ends on what landed.
          if (ref === first && at !== null && !over(element, at)) {
            const resting = linger !== null;
            flyTo({ x: element.offsetLeft, y: element.offsetTop });
            if (resting) rest();
          }
        }
        if (waiting.size === 0 || Date.now() >= until) return;
        const check = setTimeout(() => {
          checks.delete(check);
          look();
        }, LANDED_CHECK_MS);
        checks.add(check);
      };
      look();
    },
    rest,
    hide,
  };
}
