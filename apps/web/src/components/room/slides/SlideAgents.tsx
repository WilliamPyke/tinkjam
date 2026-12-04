import { MousePointer2Icon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import {
  AGENT_LINGER_MS,
  AGENT_STEP_MS,
  type AgentActivityStore,
  type AgentFill,
  AgentMark,
  type AgentWho,
} from "../AgentCursors";
import { agentStepsQueued, slideElementSpot } from "../agentActivity.logic";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./slideEdit.logic";
import { Tip } from "./SlideFields";
import { slideElementsChanged } from "./slideMerge.logic";

/**
 * Agents' replies landing on the deck open in the slide editor: who wrote which slide, and on the
 * open slide a cursor that visits what changed. Display only: nothing here touches the slide or
 * this person's unsaved changes.
 */
export type SlideAgentsLink = Pick<AgentActivityStore, "subscribeFills" | "fills" | "who">;

const NO_FILLS: ReadonlyArray<AgentFill> = [];

function useFills(agents: SlideAgentsLink | undefined): ReadonlyArray<AgentFill> {
  return useSyncExternalStore(
    agents?.subscribeFills ?? noSubscribe,
    agents?.fills ?? noFills,
    agents?.fills ?? noFills,
  );
}
const noSubscribe = () => () => {};
const noFills = () => NO_FILLS;

const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** The agents whose replies just rewrote slides of this deck, in the editor's top bar. */
export function EditorAgents({
  agents,
  slides,
  onOpen,
}: {
  readonly agents: SlideAgentsLink | undefined;
  readonly slides: ReadonlyArray<{ readonly id: string }>;
  readonly onOpen: (slideId: string) => void;
}) {
  const fills = useFills(agents);
  const [followed, setFollowed] = useState<string | null>(null);
  const deck = new Set(slides.map((slide) => slide.id));
  const follow = useStableCallback(() => {
    const last = agents?.fills().at(-1);
    if (last === undefined || last.boxId !== followed || !deck.has(last.noteId)) return;
    onOpen(last.noteId);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- goes to each slide a followed agent rewrites, as its replies arrive from the board
  useEffect(() => agents?.subscribeFills(follow), [agents, follow]);
  if (agents === undefined) return null;
  const latest = new Map<string, { who: AgentWho; slideId: string | null }>();
  for (const fill of fills) {
    if (!deck.has(fill.noteId)) continue;
    const who = agents.who(fill.boxId);
    if (who !== null) latest.set(fill.boxId, { who, slideId: fill.noteId });
  }
  if (followed !== null && !latest.has(followed)) {
    const who = agents.who(followed);
    if (who !== null) latest.set(followed, { who, slideId: null });
  }
  if (latest.size === 0) return null;
  return (
    <div className="flex shrink-0 items-center -space-x-1" data-slide-agents>
      {[...latest.values()].map(({ who, slideId }) => {
        const number = slideId === null ? 0 : slides.findIndex((slide) => slide.id === slideId) + 1;
        const on = followed === who.boxId;
        return (
          <Tip
            key={who.boxId}
            label={
              on
                ? `Following ${who.name}`
                : number === 0
                  ? `Follow ${who.name}`
                  : `${who.name} changed slide ${number}. Follow`
            }
          >
            <button
              type="button"
              aria-pressed={on}
              aria-label={on ? `Stop following ${who.name}` : `Follow ${who.name}`}
              onClick={() => {
                setFollowed(on ? null : who.boxId);
                if (!on && slideId !== null) onOpen(slideId);
              }}
              className="grid size-6 cursor-pointer place-items-center rounded-full ring-2 ring-background outline-none focus-visible:ring-ring"
              style={{ backgroundColor: who.color }}
            >
              <AgentMark icon={who.icon} />
            </button>
          </Tip>
        );
      })}
    </div>
  );
}

/** A small mark on a slide's tile in the rail, for a slide an agent's reply just rewrote. */
export function RailAgent({
  agents,
  slideId,
}: {
  readonly agents: SlideAgentsLink | undefined;
  readonly slideId: string;
}) {
  const fills = useFills(agents);
  const fill = fills.findLast((candidate) => candidate.noteId === slideId);
  const who = fill === undefined ? null : (agents?.who(fill.boxId) ?? null);
  if (who === null) return null;
  return (
    <span
      className="pointer-events-none absolute top-1 right-1 grid size-4 place-items-center rounded-full ring-1 ring-background"
      style={{ backgroundColor: who.color }}
      data-slide-thumb-agent={who.boxId}
      aria-hidden
    >
      <AgentMark icon={who.icon} size="xs" />
    </span>
  );
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const elementsOf = (body: string | undefined): ReadonlyArray<string> => {
  if (body === undefined) return [];
  const section = new DOMParser()
    .parseFromString(body, "text/html")
    .querySelector("body > section");
  return section === null ? [] : Array.from(section.children, (child) => child.outerHTML);
};

/** Where an agent's reply changed a slide: each new or changed element, a few at most. */
function spotsOf(fill: AgentFill): ReadonlyArray<Spot> {
  const after = elementsOf(fill.after);
  const spots = slideElementsChanged(elementsOf(fill.before), after).flatMap((index) => {
    const spot = slideElementSpot(after[index] ?? "");
    return spot === null ? [] : [spot];
  });
  return spots.length === 0
    ? [{ x: SLIDE_WIDTH / 2 - 160, y: SLIDE_HEIGHT / 2 - 60, width: 320, height: 120 }]
    : agentStepsQueued([], spots);
}

/**
 * The agent whose reply just landed on the open slide: its cursor visits each element the reply
 * changed, each outlined a moment in its colour, then fades. Only replies that land while the
 * slide is open play.
 */
export function SlideAgentLayer({
  agents,
  slideId,
  left,
  top,
  scale,
}: {
  readonly agents: SlideAgentsLink | undefined;
  readonly slideId: string;
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}) {
  const fills = useFills(agents);
  const [opened] = useState(() => agents?.fills().at(-1)?.n ?? 0);
  const fill = fills.findLast((candidate) => candidate.noteId === slideId);
  const playing = fill !== undefined && fill.n > opened ? fill : undefined;
  if (playing === undefined || agents === undefined) return null;
  const who = agents.who(playing.boxId);
  if (who === null) return null;
  return (
    <AgentVisit
      key={playing.n}
      who={who}
      spots={spotsOf(playing)}
      left={left}
      top={top}
      scale={scale}
    />
  );
}

function AgentVisit({
  who,
  spots,
  left,
  top,
  scale,
}: {
  readonly who: AgentWho;
  readonly spots: ReadonlyArray<Spot>;
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}) {
  const [at, setAt] = useState(-1);
  const [gone, setGone] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- steps the agent's cursor through what it changed at a pace a person can follow, then lets it fade
  useEffect(() => {
    const last = spots.length - 1;
    const timer =
      at < last
        ? setTimeout(() => setAt(at + 1), at === -1 ? 60 : AGENT_STEP_MS)
        : setTimeout(() => setGone(true), AGENT_LINGER_MS);
    return () => clearTimeout(timer);
  }, [at, spots.length]);
  if (gone) return null;
  const spot = spots[Math.max(0, at)];
  if (spot === undefined) return null;
  const still = reducedMotion();
  // It comes in from the slide's top right corner, then goes from one change to the next.
  const x =
    at === -1 ? left + (SLIDE_WIDTH - 60) * scale : left + (spot.x + spot.width / 2) * scale;
  const y = at === -1 ? top + 30 * scale : top + (spot.y + Math.min(spot.height, 120) / 2) * scale;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10" data-slide-agent>
      {at === -1 ? null : (
        <div
          key={at}
          ref={(element) => {
            if (element === null || typeof element.animate !== "function") return;
            element.animate(
              [
                { opacity: 0 },
                { opacity: 1, offset: 0.15 },
                { opacity: 1, offset: 0.6 },
                { opacity: 0 },
              ],
              { duration: 1_400, easing: "ease-out", fill: "backwards" },
            );
          }}
          className="absolute rounded-xs border-2"
          style={{
            left: left + spot.x * scale - 3,
            top: top + spot.y * scale - 3,
            width: spot.width * scale + 6,
            height: spot.height * scale + 6,
            borderColor: who.color,
            opacity: 0,
          }}
          data-slide-agent-highlight
        />
      )}
      <div
        className="absolute top-0 left-0 flex items-start"
        style={{
          transform: `translate(${x}px, ${y}px)`,
          color: who.color,
          transition: still ? undefined : "transform 450ms cubic-bezier(0.2, 0.7, 0.2, 1)",
        }}
        data-slide-agent-cursor
      >
        <MousePointer2Icon
          strokeWidth={1.5}
          className="size-4.5 shrink-0 fill-current stroke-white drop-shadow-sm"
        />
        <span
          className="-ms-0.5 mt-3.5 flex max-w-48 items-center gap-1 rounded-full py-px ps-0.5 pe-2 text-2xs leading-4 font-semibold text-white shadow-paint"
          style={{ backgroundColor: who.color }}
        >
          <AgentMark icon={who.icon} />
          <span className="truncate">{who.name}</span>
        </span>
      </div>
    </div>
  );
}
