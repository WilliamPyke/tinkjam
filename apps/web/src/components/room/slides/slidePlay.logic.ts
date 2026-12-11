import {
  roomSlidePlayKit,
  type RoomSlidePlayAction,
  type RoomSlidePlayKind,
  type RoomSlidePlayWhen,
} from "@t3tools/shared/roomSlidePlay";
import { ROOM_SLIDE_MAX_LENGTH } from "@t3tools/contracts";

import { pageViewOf, type SlideChildIndex } from "./slideMotion.logic";

/** What tells our interactive script's messages from the slide's own. */
export const SLIDE_PLAY_MESSAGE = "tinkjam-slide-play";
/** What tells Present's messages with a slide's frame from the slide's own. */
export const SLIDE_PRESENT_SOURCE = "tinkjam-present";

/** Where the interactive script runs: Present, the editor's preview, or a download. */
export type SlidePlayMode = "present" | "preview" | "end";

/** What one slide's pieces show: pairs of a piece's id (or `~` and an id) and its value. */
export type SlidePlayState = ReadonlyArray<readonly [string, string]>;

/** One slide's state, as Present keeps and shares it. */
export interface SlidePlayAt {
  readonly slideId: string;
  readonly state: SlidePlayState;
}

export const SLIDE_PLAY_KIT = roomSlidePlayKit();

/** Two states the same, pair by pair, in any order. */
export function slidePlaySame(a: SlidePlayState | null, b: SlidePlayState | null): boolean {
  const left = a ?? [];
  const right = b ?? [];
  if (left.length !== right.length) return false;
  const map = new Map(left);
  return right.every(([key, value]) => map.get(key) === value);
}

/**
 * What a page in Present heard of the presenter's pieces: every slide's when it came in (`kept`),
 * then each slide as the presenter shows it (`slides`), newer.
 */
export interface SlidePlaysHeard {
  readonly kept: ReadonlyMap<string, SlidePlayState>;
  readonly slides: ReadonlyMap<string, SlidePlayState>;
}

const AT_REST: SlidePlayState = [];

/**
 * What was heard once every slide's came (`kept`) and the presenter shows `shown`: the same object
 * when nothing changed. A shown slide without pieces moved is back at rest.
 */
export function slidePlaysHeard(
  heard: SlidePlaysHeard,
  kept: ReadonlyMap<string, SlidePlayState>,
  shown: {
    readonly slideId: string;
    readonly play?: { readonly slideId: string; readonly state: SlidePlayState } | undefined;
  } | null,
): SlidePlaysHeard {
  const base = heard.kept === kept ? heard : { kept, slides: new Map<string, SlidePlayState>() };
  if (shown === null) return base;
  const now = shown.play?.slideId === shown.slideId ? shown.play.state : AT_REST;
  const before = base.slides.get(shown.slideId) ?? kept.get(shown.slideId) ?? AT_REST;
  return slidePlaySame(before, now)
    ? base
    : { kept, slides: new Map(base.slides).set(shown.slideId, now) };
}

/**
 * What a slide's pieces show in Present: the presenter's for someone following them; for the
 * presenter or someone who stepped away, their own once they used them, else the presenter's;
 * with nobody presenting, only their own.
 */
export function slidePlayFor(
  slideId: string,
  from: {
    readonly heard: SlidePlaysHeard;
    readonly mine: ReadonlyMap<string, SlidePlayState>;
    readonly tracking: boolean;
    readonly alone: boolean;
  },
): SlidePlayState {
  const presenter = from.heard.slides.get(slideId) ?? from.heard.kept.get(slideId);
  if (from.tracking) return presenter ?? AT_REST;
  return from.mine.get(slideId) ?? (from.alone ? undefined : presenter) ?? AT_REST;
}

/** What a slide's page said of its pieces, read as untrusted. */
export function slidePlayMessage(data: unknown): { readonly state: SlidePlayState } | null {
  if (typeof data !== "object" || data === null) return null;
  const said: Readonly<Record<string, unknown>> = { ...data };
  if (said.source !== SLIDE_PLAY_MESSAGE || said.type !== "state") return null;
  const state = SLIDE_PLAY_KIT.stateOf(said.state);
  return state === null ? null : { state };
}

/** What the shell tells a slide's page about its pieces. */
export type SlidePlayCommand =
  /** Show this state; `interactive` says whether pressing things here does anything. */
  | { readonly type: "state"; readonly state: SlidePlayState; readonly interactive: boolean }
  /** The slide is on screen, or no longer: pieces set themselves going, or go back to rest. */
  | { readonly type: "shown"; readonly on: boolean }
  /** Runs one element's actions, for the editor's preview. */
  | { readonly type: "run"; readonly id: string }
  | { readonly type: "reset" };

export const slidePlayCommand = (command: SlidePlayCommand) => ({
  source: SLIDE_PLAY_MESSAGE,
  ...command,
});

/** An element of a slide as the Animate tab lists what makes it interactive. */
export interface SlidePlayElement {
  readonly index: SlideChildIndex;
  readonly id: string | null;
  readonly name: string | null;
  readonly piece: RoomSlidePlayKind | null;
  readonly on: RoomSlidePlayWhen | null;
  readonly groups: ReadonlyArray<ReadonlyArray<RoomSlidePlayAction>>;
  readonly text: string;
  readonly href: string | null;
  readonly zone: boolean;
}

/** A slide's elements that do something while presenting, by their index on the slide. */
export function slidePlayOf(body: string): ReadonlyArray<SlidePlayElement> {
  const view = pageViewOf(body);
  return view.children.flatMap((node, index) => {
    const piece = SLIDE_PLAY_KIT.kindOf(node.get("data-tj-play"));
    const trigger = SLIDE_PLAY_KIT.triggerOf(node.get);
    const zone = node.get("data-tj-zone") !== null;
    if (piece === null && trigger === null && !zone) return [];
    const name = (node.get("data-tj-name") ?? "").trim().slice(0, 60);
    return [
      {
        index,
        id: SLIDE_PLAY_KIT.idOf(node.get("data-tj-id")),
        name: name === "" ? null : name,
        piece,
        on: trigger?.on ?? null,
        groups: trigger?.groups ?? [],
        text: SLIDE_PLAY_KIT.text(node.get("data-tj-text"), 160),
        href: SLIDE_PLAY_KIT.link(node.get("data-tj-href")),
        zone,
      },
    ];
  });
}

/** The ids of a slide's elements by index, null where one has none. */
export function slideIdsOf(body: string): ReadonlyArray<string | null> {
  return pageViewOf(body).children.map((node) => SLIDE_PLAY_KIT.idOf(node.get("data-tj-id")));
}

const freshId = (taken: ReadonlySet<string>) => {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
    if (!taken.has(id)) return id;
  }
};

/** What to change on an element's actions; a field left out stays, null clears it. */
export interface SlideTriggerPatch {
  readonly on?: RoomSlidePlayWhen | null;
  readonly groups?: ReadonlyArray<ReadonlyArray<RoomSlidePlayAction>>;
  readonly text?: string | null;
  readonly href?: string | null;
  readonly zone?: boolean;
  readonly drag?: boolean;
}

export type SlidePlayEdit =
  | { readonly ok: true; readonly body: string; readonly ids: ReadonlyArray<string | null> }
  | { readonly ok: false; readonly reason: "too-long" | "no-slide" | "no-element" };

/**
 * Sets one element's actions. Elements it acts on, and the element itself, are given a
 * `data-tj-id` where they have none; `targets` names those by index, for actions written before
 * the element had an id (`@3` stands for the element at index 3).
 */
export function slideTriggerSet(
  body: string,
  index: SlideChildIndex,
  patch: SlideTriggerPatch,
): SlidePlayEdit {
  const view = pageViewOf(body);
  if (view.section === null) return { ok: false, reason: "no-slide" };
  const node = view.children[index];
  if (node === undefined) return { ok: false, reason: "no-element" };
  const ids = view.children.map((child) => SLIDE_PLAY_KIT.idOf(child.get("data-tj-id")));
  const taken = new Set(ids.flatMap((id) => (id === null ? [] : [id])));
  const changes = new Map<number, Record<string, string | null>>();
  const idAt = (at: number): string | null => {
    const known = ids[at];
    if (known !== null && known !== undefined) return known;
    if (view.children[at] === undefined) return null;
    const id = freshId(taken);
    taken.add(id);
    ids[at] = id;
    changes.set(at, { ...changes.get(at), "data-tj-id": id });
    return id;
  };
  const mine: Record<string, string | null> = {};
  const resolved = (patch.groups ?? []).map((group) =>
    group.flatMap((action): Array<RoomSlidePlayAction> => {
      if (!("id" in action)) return [action];
      const at = /^@(\d+)$/.exec(action.id);
      const id = at === null ? SLIDE_PLAY_KIT.idOf(action.id) : idAt(Number(at[1]));
      return id === null ? [] : [{ ...action, id }];
    }),
  );
  if (patch.groups !== undefined) {
    const text = SLIDE_PLAY_KIT.actionsText(resolved.filter((group) => group.length > 0));
    mine["data-tj-do"] = text === "" ? null : text;
    if (text === "") mine["data-tj-on"] = null;
  }
  if (patch.on !== undefined) {
    const on = patch.on;
    mine["data-tj-on"] =
      on === null || on === "click"
        ? null
        : typeof on === "object"
          ? SLIDE_PLAY_KIT.idOf(on.after) === null
            ? null
            : `after ${on.after}`
          : on;
  }
  if (patch.text !== undefined) {
    const text = SLIDE_PLAY_KIT.text(patch.text ?? "", 160);
    mine["data-tj-text"] = text === "" ? null : text;
  }
  if (patch.href !== undefined) {
    mine["data-tj-href"] = patch.href === null ? null : SLIDE_PLAY_KIT.link(patch.href);
  }
  if (patch.zone !== undefined) mine["data-tj-zone"] = patch.zone ? "" : null;
  if (patch.drag !== undefined) {
    const piece = node.get("data-tj-play");
    if (patch.drag) mine["data-tj-play"] = "drag";
    else if (piece?.trim().toLowerCase() === "drag") mine["data-tj-play"] = null;
  }
  const needsId =
    (mine["data-tj-do"] ?? node.get("data-tj-do")) !== null ||
    (mine["data-tj-play"] ?? node.get("data-tj-play")) !== null;
  if (needsId) idAt(index);
  changes.set(index, { ...changes.get(index), ...mine });
  const filtered = new Map(
    Array.from(changes).map(([at, wanted]) => {
      const child = view.children[at];
      return [
        at,
        Object.fromEntries(
          Object.entries(wanted).filter(([name, value]) => child?.get(name) !== value),
        ),
      ] as const;
    }),
  );
  if (Array.from(filtered.values()).every((one) => Object.keys(one).length === 0)) {
    return { ok: true, body, ids };
  }
  const after = view.edited({ children: filtered });
  return after.length > ROOM_SLIDE_MAX_LENGTH && after.length > body.length
    ? { ok: false, reason: "too-long" }
    : { ok: true, body: after, ids };
}
