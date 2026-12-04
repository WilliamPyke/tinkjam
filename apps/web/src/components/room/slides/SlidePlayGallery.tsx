import {
  roomSlidePlayElement,
  type RoomSlidePlayKind,
  roomSlidePlaySettingsOf,
} from "@t3tools/shared/roomSlidePlay";
import { MousePointerClickIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tip } from "./SlideFields";

const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");

/** A new piece of `kind` with these settings attributes, as the editor inserts it. */
const piece = (
  kind: RoomSlidePlayKind,
  attrs: Readonly<Record<string, string>>,
  style: string,
  name: string,
) => {
  const settings = roomSlidePlaySettingsOf((attribute) =>
    attribute === "data-tj-play" ? kind : (attrs[attribute] ?? null),
  );
  return settings === null ? "" : roomSlidePlayElement(settings, newId(), style, name);
};

const NOTE =
  "display:grid;place-items:center;padding:32px;border-radius:12px;font:600 40px/1.2 var(--tj-heading);color:var(--tj-note-ink,var(--tj-ink));text-align:center;box-shadow:0 10px 24px -12px rgba(0,0,0,.35)";
const ZONE =
  "display:grid;place-items:start center;padding-top:24px;border:4px dashed var(--tj-line);border-radius:var(--tj-radius);font:600 32px var(--tj-body);color:var(--tj-muted)";

/** Each ready-made piece: its name, what it does, and its markup with sensible defaults. */
const SLIDE_PLAY_PIECES: ReadonlyArray<{
  readonly kind: RoomSlidePlayKind;
  readonly title: string;
  readonly does: string;
  /** Several elements placed together, as one set, in the clearest spot. */
  readonly together: boolean;
  readonly html: () => string;
}> = [
  {
    kind: "connect",
    title: "Connect",
    does: "Drag a line from one tile's dot to another's.",
    together: true,
    html: () =>
      piece(
        "connect",
        {
          "data-tj-label": "You",
          "data-tj-before": "Drag the dot across.",
          "data-tj-after": "Connected.",
        },
        "position:absolute;left:420px;top:380px;width:360px",
        "Tile",
      ) +
      piece(
        "connect",
        {
          "data-tj-label": "Us",
          "data-tj-port": "left",
          "data-tj-chip": "Open",
          "data-tj-chip-after": "Connected",
          "data-tj-after": "Welcome.",
        },
        "position:absolute;left:1140px;top:380px;width:360px",
        "Tile",
      ),
  },
  {
    kind: "reveal",
    title: "Reveal on click",
    does: "Click a card to turn it over or uncover it.",
    together: false,
    html: () =>
      piece(
        "reveal",
        { "data-tj-front": "Guess the number", "data-tj-back": "42%" },
        "position:absolute;left:640px;top:340px;width:640px;height:400px",
        "Card",
      ),
  },
  {
    kind: "compare",
    title: "Before and after",
    does: "Drag a handle across two pictures.",
    together: false,
    html: () =>
      piece(
        "compare",
        { "data-tj-before": "Before", "data-tj-after": "After" },
        "position:absolute;left:480px;top:270px;width:960px;height:540px",
        "Before and after",
      ),
  },
  {
    kind: "count",
    title: "Count up",
    does: "A number counts up when it appears or is clicked.",
    together: false,
    html: () =>
      piece(
        "count",
        { "data-tj-count-to": "1200", "data-tj-suffix": "+" },
        "position:absolute;left:660px;top:460px;width:600px;text-align:center",
        "Number",
      ),
  },
  {
    kind: "tabs",
    title: "Tabs",
    does: "Click a label to show its panel.",
    together: false,
    html: () =>
      piece(
        "tabs",
        {
          "data-tj-tabs": JSON.stringify([
            { label: "Option 1", text: "What happens if we pick this." },
            { label: "Option 2", text: "What happens if we pick that." },
          ]),
        },
        "position:absolute;left:360px;top:300px;width:1200px",
        "Tabs",
      ),
  },
  {
    kind: "hotspots",
    title: "Hotspots",
    does: "Click a numbered dot to read its note.",
    together: false,
    html: () =>
      piece(
        "hotspots",
        {
          "data-tj-spots": JSON.stringify([
            { x: 30, y: 40, text: "The first thing to notice." },
            { x: 70, y: 60, text: "And the second." },
          ]),
        },
        "position:absolute;left:480px;top:270px;width:960px;height:540px",
        "Hotspots",
      ),
  },
  {
    kind: "drag",
    title: "Drag and sort",
    does: "Move pieces into boxes while presenting.",
    together: true,
    html: () =>
      [
        ["Idea A", 1, 320],
        ["Idea B", 2, 820],
        ["Idea C", 3, 1320],
      ]
        .map(
          ([words, note, left]) =>
            `<div data-tj-play="drag" data-tj-id="${newId()}" data-tj-name="Piece" style="position:absolute;left:${left}px;top:200px;width:280px;height:200px;background:var(--tj-note-${note});${NOTE}">${words}</div>`,
        )
        .join("") +
      [
        ["Now", 320],
        ["Later", 1000],
      ]
        .map(
          ([words, left]) =>
            `<div data-tj-zone data-tj-id="${newId()}" data-tj-name="Box" style="position:absolute;left:${left}px;top:520px;width:600px;height:380px;${ZONE}">${words}</div>`,
        )
        .join(""),
  },
];

// Each preview moves only while its card is pointed at or focused, and never with reduced motion.
const PREVIEW_CSS = `
[data-tjpv] *{animation-play-state:paused!important}
[data-tjpv]:hover *,[data-tjpv]:focus-visible *{animation-play-state:running!important}
@media (prefers-reduced-motion:reduce){[data-tjpv] *{animation:none!important}}
@keyframes tjpv-line{0%,15%{transform:scaleX(0)}55%,100%{transform:scaleX(1)}}
@keyframes tjpv-lit{0%,50%{background:var(--card)}60%,100%{background:var(--primary)}}
@keyframes tjpv-flip{0%,20%{transform:rotateY(0)}50%,80%{transform:rotateY(180deg)}100%{transform:rotateY(360deg)}}
@keyframes tjpv-wipe{0%,100%{left:25%}50%{left:75%}}
@keyframes tjpv-clip{0%,100%{clip-path:inset(0 0 0 25%)}50%{clip-path:inset(0 0 0 75%)}}
@keyframes tjpv-count{0%{transform:translateY(0)}100%{transform:translateY(-80%)}}
@keyframes tjpv-tab{0%,45%{background:var(--primary)}50%,95%{background:var(--muted)}}
@keyframes tjpv-tab2{0%,45%{background:var(--muted)}50%,95%{background:var(--primary)}}
@keyframes tjpv-note{0%,30%{opacity:0;transform:scale(.8)}45%,85%{opacity:1;transform:scale(1)}100%{opacity:0}}
@keyframes tjpv-drag{0%,15%{transform:translate(0,0)}55%,100%{transform:translate(78px,30px)}}
`;

function Preview({ kind }: { readonly kind: RoomSlidePlayKind }) {
  const box = "relative h-16 w-full overflow-hidden rounded-md bg-muted";
  const loop = (name: string, seconds = 2.4) => ({
    animation: `${name} ${seconds}s ease-in-out infinite`,
  });
  switch (kind) {
    case "connect":
      return (
        <div className={box}>
          <span className="absolute top-5 left-4 size-6 rounded-md border border-border bg-card" />
          <span className="absolute top-5 right-4 size-6 rounded-md border border-border bg-card" />
          <span
            className="absolute top-[31px] right-[46px] left-[46px] h-0.5 origin-left bg-primary"
            style={loop("tjpv-line")}
          />
          <span
            className="absolute top-[27px] right-[38px] size-2.5 rounded-full border-2 border-primary"
            style={loop("tjpv-lit")}
          />
        </div>
      );
    case "reveal":
      return (
        <div className={`${box} grid place-items-center [perspective:300px]`}>
          <span className="h-10 w-16 rounded-md bg-primary" style={loop("tjpv-flip", 3)} />
        </div>
      );
    case "compare":
      return (
        <div className={box}>
          <span className="absolute inset-0 bg-card" />
          <span className="absolute inset-0 bg-primary/40" style={loop("tjpv-clip", 3)} />
          <span
            className="absolute top-0 bottom-0 w-0.5 bg-foreground"
            style={loop("tjpv-wipe", 3)}
          />
        </div>
      );
    case "count":
      return (
        <div className={`${box} grid place-items-center`}>
          <span className="h-8 overflow-hidden font-semibold text-lg leading-8 tabular-nums">
            <span className="block" style={{ animation: "tjpv-count 2.4s steps(4) infinite" }}>
              <span className="block">0</span>
              <span className="block">300</span>
              <span className="block">600</span>
              <span className="block">900</span>
              <span className="block">1,200</span>
            </span>
          </span>
        </div>
      );
    case "tabs":
      return (
        <div className={`${box} flex flex-col gap-1.5 p-2`}>
          <div className="flex gap-1">
            <span className="h-3 w-10 rounded-full" style={loop("tjpv-tab", 3)} />
            <span className="h-3 w-10 rounded-full" style={loop("tjpv-tab2", 3)} />
          </div>
          <span className="flex-1 rounded-md bg-card" />
        </div>
      );
    case "hotspots":
      return (
        <div className={box}>
          <span className="absolute top-4 left-8 size-3 rounded-full bg-primary" />
          <span className="absolute top-9 left-24 size-3 rounded-full bg-primary" />
          <span
            className="absolute top-2 left-12 h-5 w-16 rounded-sm border border-border bg-card"
            style={loop("tjpv-note")}
          />
        </div>
      );
    default:
      return (
        <div className={box}>
          <span className="absolute top-8 right-4 h-6 w-14 rounded-md border-2 border-dashed border-muted-foreground/40" />
          <span
            className="absolute top-2 left-4 h-5 w-9 rounded-sm bg-primary/70"
            style={loop("tjpv-drag")}
          />
        </div>
      );
  }
}

/** Interactive: ready-made pieces that do something while presenting, each shown moving. */
export function SlidePlayGallery({
  onInsert,
}: {
  /** `together` places a set as one, rather than each element on its own. */
  readonly onInsert: (html: string, together: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tip label="Interactive pieces for presenting">
        <PopoverTrigger
          render={
            <Button
              size="compact"
              variant="ghost"
              aria-label="Interactive"
              data-slide-insert="interactive"
            />
          }
        >
          <MousePointerClickIcon />
          <span className="max-2xl:hidden">Interactive</span>
        </PopoverTrigger>
      </Tip>
      <PopoverPopup padding="compact" width="lg">
        <style>{PREVIEW_CSS}</style>
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            These work while presenting. Click one to add it.
          </p>
          <ul className="grid grid-cols-2 gap-1.5" aria-label="Interactive pieces">
            {SLIDE_PLAY_PIECES.map((one) => (
              <li key={one.kind}>
                <button
                  type="button"
                  className="flex w-full flex-col gap-1.5 rounded-lg border border-border p-1.5 text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  data-tjpv
                  aria-label={one.title}
                  aria-describedby={`tjpv-${one.kind}`}
                  data-slide-play-piece={one.kind}
                  onClick={() => {
                    setOpen(false);
                    onInsert(one.html(), one.together);
                  }}
                >
                  <Preview kind={one.kind} />
                  <span className="px-0.5 text-xs font-medium">{one.title}</span>
                  <span id={`tjpv-${one.kind}`} className="px-0.5 text-xs text-muted-foreground">
                    {one.does}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Anything on a slide can also do something when clicked: select it, then open Animate.
          </p>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
