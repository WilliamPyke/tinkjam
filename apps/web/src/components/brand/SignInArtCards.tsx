import { ArtCard } from "./BrandArtPanel";

/** The frame's illustration: a teammate's note, a board card and a cursor. Not product state. */
export function SignInArtCards() {
  return (
    <>
      <ArtCard className="bottom-37.5 left-13 w-50 border-transparent bg-paint-yellow p-3.5 text-paint-ink">
        Bigger photos on the landing page, and lose the carousel.
        <div className="mt-3 text-xs text-paint-ink-muted">Priya</div>
      </ArtCard>
      <ArtCard className="right-12 bottom-16 w-78">
        <div className="flex items-center gap-2 border-b border-rule px-3 py-2 font-medium">
          Landing page
          <span className="ms-auto font-mono text-2xs text-success-foreground">Live</span>
        </div>
        <div className="p-3">
          <div className="h-28 rounded-md bg-accent-tint" />
          <div className="mt-3 text-sm font-semibold tracking-tight">Spring collection</div>
          <div className="mt-2.5 flex gap-2">
            <span className="h-10 flex-1 rounded-sm bg-panel" />
            <span className="h-10 flex-1 rounded-sm bg-panel" />
            <span className="h-10 flex-1 rounded-sm bg-panel" />
          </div>
        </div>
      </ArtCard>
      <div className="absolute bottom-44 left-67 flex items-start gap-0.5">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
          <path d="M2 2l5.5 13 2-5.5 5.5-2z" className="fill-person-1 stroke-background" />
        </svg>
        <span className="mt-3 rounded-sm bg-person-1 px-1.5 py-0.5 text-2xs font-medium text-white">
          Sam
        </span>
      </div>
    </>
  );
}
