import { useState } from "react";

const RISE_MS = 2_200;
const MOST_SHOWN = 12;

interface Floating {
  readonly id: number;
  readonly reaction: string;
  /** Across the slide's lower right, from 0 to 1. */
  readonly x: number;
}

/**
 * Reactions people following sent, each rising once over the slide's corner and gone. They
 * animate only while one rises, with the compositor's transform and opacity.
 */
export function PresentReactions({
  reaction,
}: {
  readonly reaction: { readonly reaction: string; readonly count: number } | null;
}) {
  const [seen, setSeen] = useState(reaction?.count ?? 0);
  const [floating, setFloating] = useState<ReadonlyArray<Floating>>([]);
  if (reaction !== null && reaction.count !== seen) {
    setSeen(reaction.count);
    setFloating((now) =>
      [
        ...now,
        // Spread along the corner by the golden ratio, so reactions in a row never stack.
        { id: reaction.count, reaction: reaction.reaction, x: (reaction.count * 0.618) % 1 },
      ].slice(-MOST_SHOWN),
    );
  }
  const gone = (id: number) => setFloating((now) => now.filter((one) => one.id !== id));
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {floating.map((one) => (
        <span
          key={one.id}
          className="absolute bottom-16 text-4xl opacity-0"
          style={{ right: `${4 + one.x * 18}%` }}
          ref={(element) => {
            if (element === null || element.getAnimations().length > 0) return;
            element.animate(
              [
                { transform: "translateY(0) scale(0.8)", opacity: 0 },
                { transform: "translateY(-4rem) scale(1)", opacity: 1, offset: 0.15 },
                { transform: "translateY(-18rem) scale(1)", opacity: 0 },
              ],
              { duration: RISE_MS, easing: "ease-out" },
            ).onfinish = () => gone(one.id);
          }}
        >
          {one.reaction}
        </span>
      ))}
    </div>
  );
}
