import type { GuestEditingRequest, GuestId, RoomEditing, RoomEditingAt } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { MousePointer2Icon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import { PersonDot } from "../BoardChrome";
import type { SlideSelection } from "./slideEdit.logic";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "./slideEdit.logic";
import { Tip } from "./SlideFields";

/**
 * Working together in the slide editor on a board whose host passes it on: who has which slide
 * open, what they selected and where their pointer is. Each atom holds its own live state, so a
 * pointer moving renders only the layer that draws it, never the editor or the board.
 */
export interface LiveEditLink {
  readonly me: GuestId | null;
  readonly nameOf: (guestId: GuestId) => string;
  readonly colorOf: (guestId: GuestId) => string;
  /** This page's own id on the board's stream; null until the stream named it. */
  readonly stream: Atom.Atom<string | null>;
  readonly editing: Atom.Atom<{
    readonly deckId: string;
    readonly editing: ReadonlyArray<RoomEditing>;
  } | null>;
  /** Who is on which slide, changed only when that does. */
  readonly editors: Atom.Atom<{
    readonly deckId: string;
    readonly editors: ReadonlyArray<{
      readonly guestId: GuestId;
      readonly slideId: string;
      readonly typing: boolean;
    }>;
  } | null>;
  /** What `editors` holds now, read outside rendering. */
  readonly editorsNow: () => Atom.Type<LiveEditLink["editors"]>;
  readonly send: (request: GuestEditingRequest) => void;
}

/** The deck open in the editor, with the link it shares where it is through. */
export interface SlideEditLive {
  readonly link: LiveEditLink;
  readonly deckId: string;
}

// A pointer moving goes at most this often, the last one always; closing goes at once.
const EDIT_EVERY_MS = 80;

/** Sends where this page is in the editor, keeping only the latest while one waits its turn. */
export function editingSender(
  post: (request: GuestEditingRequest, closing: boolean) => void,
): (request: GuestEditingRequest) => void {
  const sent: {
    lastAt: number;
    waiting: GuestEditingRequest | null;
    timer: ReturnType<typeof setTimeout> | undefined;
  } = { lastAt: 0, waiting: null, timer: undefined };
  const go = (request: GuestEditingRequest) => {
    sent.lastAt = Date.now();
    post(request, request.at === null);
  };
  return (request) => {
    if (request.at === null) {
      clearTimeout(sent.timer);
      sent.waiting = null;
      go(request);
      return;
    }
    if (sent.waiting !== null) {
      sent.waiting = request;
      return;
    }
    const wait = sent.lastAt + EDIT_EVERY_MS - Date.now();
    if (wait <= 0) {
      go(request);
      return;
    }
    sent.waiting = request;
    sent.timer = setTimeout(() => {
      const waiting = sent.waiting;
      sent.waiting = null;
      if (waiting !== null) go(waiting);
    }, wait);
  };
}

const NO_STREAM = Atom.make<string | null>(null);

type Where = Omit<RoomEditingAt, "deckId" | "slideId">;

const roundBox = (box: NonNullable<SlideSelection["box"]>) => ({
  x: Math.round(box.x),
  y: Math.round(box.y),
  width: Math.round(box.width),
  height: Math.round(box.height),
});

/**
 * Tells the others where this person is in the editor: the slide open, what they selected, their
 * pointer. Held in a ref and sent as it changes, so nothing here renders the editor.
 */
export function useEditPresence(live: SlideEditLive | undefined, slideId: string) {
  const stream = useAtomValue(live?.link.stream ?? NO_STREAM);
  const whereRef = useRef<{
    chosen: Where;
    moving: Where["box"] | null;
    pointer: Where["pointer"];
  }>({ chosen: {}, moving: null, pointer: undefined });
  const tellOn = useStableCallback((on: string, page: string | null) => {
    if (live === undefined || page === null) return;
    const { chosen, moving, pointer } = whereRef.current;
    const box = moving ?? chosen.box;
    live.link.send({
      stream: page,
      at: {
        deckId: live.deckId,
        slideId: on,
        ...chosen,
        ...(box === undefined ? {} : { box }),
        ...(pointer === undefined ? {} : { pointer }),
      },
    });
  });
  const tell = () => tellOn(slideId, stream);
  const deckId = live?.deckId;
  // The page's one sender: the link around it is made afresh as the board renders.
  const send = live?.link.send;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board's host, another machine, which slide this page has open
  useEffect(() => {
    whereRef.current = { chosen: {}, moving: null, pointer: undefined };
    if (deckId !== undefined) tellOn(slideId, stream);
  }, [tellOn, deckId, slideId, stream]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the board's host this page closed the editor
  useEffect(() => {
    if (send === undefined || stream === null) return;
    return () => send({ stream, at: null });
  }, [send, stream]);
  return {
    selected: (selection: SlideSelection | null) => {
      const count = selection?.count ?? 0;
      whereRef.current = {
        ...whereRef.current,
        moving: null,
        chosen:
          selection === null || count === 0
            ? {}
            : {
                selected: selection.indexes.slice(0, 50),
                ...(selection.box === null ? {} : { box: roundBox(selection.box) }),
                ...(selection.editing ? { typing: true as const } : {}),
              },
      };
      tell();
    },
    pointed: (at: { x: number; y: number } | null, box: SlideSelection["box"]) => {
      const x = at === null ? -1 : at.x / SLIDE_WIDTH;
      const y = at === null ? -1 : at.y / SLIDE_HEIGHT;
      const pointer =
        x >= 0 && x <= 1 && y >= 0 && y <= 1
          ? { x: Math.round(x * 10_000) / 10_000, y: Math.round(y * 10_000) / 10_000 }
          : undefined;
      whereRef.current = {
        ...whereRef.current,
        pointer,
        moving: box === null ? null : roundBox(box),
      };
      tell();
    },
  };
}

const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

/** Everyone else in the deck, once each, from what the editors atom says. */
function othersIn<Item extends { readonly guestId: GuestId }>(
  link: LiveEditLink,
  deckId: string,
  state: { readonly deckId: string } | null,
  items: ReadonlyArray<Item>,
): ReadonlyArray<Item> {
  if (state?.deckId !== deckId) return [];
  const seen = new Map<GuestId, Item>();
  for (const item of items) if (item.guestId !== link.me) seen.set(item.guestId, item);
  return [...seen.values()];
}

/** Who else has this deck open, in the editor's top bar: press one to go to their slide. */
export function EditorPeople({
  live,
  slides,
  onOpen,
}: {
  readonly live: SlideEditLive | undefined;
  readonly slides: ReadonlyArray<{ readonly id: string }>;
  readonly onOpen: (slideId: string) => void;
}) {
  if (live === undefined) return null;
  return <EditorPeopleOf live={live} slides={slides} onOpen={onOpen} />;
}

function EditorPeopleOf({
  live: { link, deckId },
  slides,
  onOpen,
}: {
  readonly live: SlideEditLive;
  readonly slides: ReadonlyArray<{ readonly id: string }>;
  readonly onOpen: (slideId: string) => void;
}) {
  const state = useAtomValue(link.editors);
  const others = othersIn(link, deckId, state, state?.editors ?? []);
  if (others.length === 0) return null;
  return (
    <div className="flex shrink-0 items-center -space-x-1" data-slide-people>
      {others.map(({ guestId, slideId, typing }) => {
        const name = link.nameOf(guestId);
        const number = slides.findIndex((slide) => slide.id === slideId) + 1;
        const where = number === 0 ? "" : ` on slide ${number}`;
        return (
          <Tip key={guestId} label={`${name} is ${typing ? "typing" : "here"}${where}`}>
            <button
              type="button"
              aria-label={`Go to ${name}${where}`}
              onClick={() => onOpen(slideId)}
              className="grid cursor-pointer place-items-center rounded-full ring-2 ring-background outline-none focus-visible:ring-ring"
            >
              <PersonDot color={link.colorOf(guestId)} className="size-6 text-2xs font-semibold">
                {initialOf(name)}
              </PersonDot>
            </button>
          </Tip>
        );
      })}
    </div>
  );
}

/** The others who have one slide open, small on its tile in the rail. */
export function RailPeople({
  live,
  slideId,
}: {
  readonly live: SlideEditLive | undefined;
  readonly slideId: string;
}) {
  if (live === undefined) return null;
  return <RailPeopleOf live={live} slideId={slideId} />;
}

function RailPeopleOf({
  live: { link, deckId },
  slideId,
}: {
  readonly live: SlideEditLive;
  readonly slideId: string;
}) {
  const state = useAtomValue(link.editors);
  const here = othersIn(link, deckId, state, state?.editors ?? []).filter(
    (editor) => editor.slideId === slideId,
  );
  if (here.length === 0) return null;
  return (
    <span
      className="pointer-events-none absolute bottom-1 left-1 flex -space-x-1"
      data-slide-thumb-people
    >
      {here.slice(0, 4).map(({ guestId }) => (
        <PersonDot
          key={guestId}
          color={link.colorOf(guestId)}
          className="size-4 text-3xs leading-none font-semibold ring-1 ring-background"
        >
          {initialOf(link.nameOf(guestId))}
        </PersonDot>
      ))}
    </span>
  );
}

/**
 * Everyone else on the open slide, over the canvas: what they selected outlined in their colour
 * and named, said when they type in it, and their pointer. Only this re-renders as they move.
 */
export function SlidePresenceLayer({
  live,
  slideId,
  left,
  top,
  scale,
}: {
  readonly live: SlideEditLive | undefined;
  readonly slideId: string;
  /** Where the slide is drawn on the canvas, and how large. */
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}) {
  if (live === undefined) return null;
  return <PresenceLayerOf live={live} slideId={slideId} left={left} top={top} scale={scale} />;
}

function PresenceLayerOf({
  live: { link, deckId },
  slideId,
  left,
  top,
  scale,
}: {
  readonly live: SlideEditLive;
  readonly slideId: string;
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}) {
  const state = useAtomValue(link.editing);
  const here = othersIn(link, deckId, state, state?.editing ?? []).filter(
    (editor) => editor.slideId === slideId,
  );
  if (here.length === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10" data-slide-presence>
      {here.map((editor) => {
        const name = link.nameOf(editor.guestId);
        const color = link.colorOf(editor.guestId);
        const { box, pointer } = editor;
        return (
          <div key={editor.guestId} className="contents">
            {box === undefined ? null : (
              <div
                className="absolute rounded-xs border-2"
                style={{
                  left: left + box.x * scale - 2,
                  top: top + box.y * scale - 2,
                  width: box.width * scale + 4,
                  height: box.height * scale + 4,
                  borderColor: color,
                }}
                data-slide-presence-box={editor.guestId}
              >
                <span
                  className="absolute bottom-full left-[-2px] mb-0.5 max-w-48 truncate rounded-sm px-1.5 py-px text-2xs leading-4 font-semibold whitespace-nowrap text-white"
                  style={{ backgroundColor: color }}
                >
                  {editor.typing === true ? `${name} is typing` : name}
                </span>
              </div>
            )}
            {pointer === undefined ? null : (
              <div
                className="absolute top-0 left-0 flex items-start transition-transform duration-100 ease-linear"
                style={{
                  transform: `translate(${left + pointer.x * SLIDE_WIDTH * scale}px, ${
                    top + pointer.y * SLIDE_HEIGHT * scale
                  }px)`,
                  color,
                }}
              >
                <MousePointer2Icon
                  strokeWidth={1.5}
                  className="size-4.5 shrink-0 fill-current stroke-white drop-shadow-sm"
                />
                {box === undefined ? (
                  <span
                    className="-ms-0.5 mt-3.5 max-w-36 truncate rounded-full px-2 py-px text-2xs leading-4 font-semibold text-white shadow-paint"
                    style={{ backgroundColor: color }}
                  >
                    {name}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The names of the others on `slideId` now, read when needed, for a notice that names them. */
export function othersOnSlide(
  live: SlideEditLive | undefined,
  slideId: string,
): ReadonlyArray<string> {
  if (live === undefined) return [];
  const state = live.link.editorsNow();
  return othersIn(live.link, live.deckId, state, state?.editors ?? [])
    .filter((editor) => editor.slideId === slideId)
    .map((editor) => live.link.nameOf(editor.guestId));
}
