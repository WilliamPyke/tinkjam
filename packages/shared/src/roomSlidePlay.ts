/**
 * Interactive pieces and click actions on slides, stored as `data-tj-*` attributes and run only in
 * Present by our own script. A piece's settings live on its element; what it draws inside is made
 * from them here, for the editor, for slides agents write and for pasted elements alike.
 */

const ROOM_SLIDE_PLAY_KINDS = [
  "connect",
  "reveal",
  "compare",
  "count",
  "tabs",
  "hotspots",
  "drag",
] as const;
export type RoomSlidePlayKind = (typeof ROOM_SLIDE_PLAY_KINDS)[number];

export type RoomSlidePlayAction =
  | { readonly do: "show"; readonly id: string; readonly effect: string }
  | { readonly do: "hide"; readonly id: string; readonly effect: string }
  | { readonly do: "emph"; readonly id: string; readonly effect: string }
  | {
      readonly do: "move";
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly scale: number;
      readonly rotate: number;
    }
  | { readonly do: "fill"; readonly id: string; readonly colour: string }
  | { readonly do: "text"; readonly id: string }
  /** Starts or stops a video on the slide; Present plays it, outside the slide. */
  | { readonly do: "play"; readonly id: string }
  | { readonly do: "pause"; readonly id: string }
  | { readonly do: "next" }
  | { readonly do: "slide"; readonly number: number }
  | { readonly do: "link" };

export type RoomSlidePlayWhen = "click" | "hover" | "appear" | { readonly after: string };

export interface RoomSlidePlayTrigger {
  readonly on: RoomSlidePlayWhen;
  /** Each group runs after the one before finishes; actions in a group run together. */
  readonly groups: ReadonlyArray<ReadonlyArray<RoomSlidePlayAction>>;
}

export interface RoomSlidePlayTab {
  readonly label: string;
  readonly text: string;
}

export interface RoomSlidePlaySpot {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

/** A piece's settings, read from its element and checked; every field has a value. */
export interface RoomSlidePlaySettings {
  readonly kind: RoomSlidePlayKind;
  readonly label: string;
  readonly picture: string | null;
  readonly pictureAfter: string | null;
  readonly before: string;
  readonly after: string;
  readonly chip: string;
  readonly chipAfter: string;
  readonly port: "top" | "right" | "bottom" | "left";
  readonly wire: string;
  readonly dash: "solid" | "dashed" | "dotted";
  readonly next: boolean;
  readonly reveal: "flip" | "cover" | "blur";
  readonly front: string;
  readonly back: string;
  readonly at: number;
  readonly from: number;
  readonly to: number;
  readonly ms: number;
  readonly prefix: string;
  readonly suffix: string;
  readonly places: number;
  readonly onClick: boolean;
  /** A count runs again each time its slide appears, rather than once a presentation. */
  readonly again: boolean;
  readonly tabs: ReadonlyArray<RoomSlidePlayTab>;
  readonly open: number;
  readonly spots: ReadonlyArray<RoomSlidePlaySpot>;
}

export const ROOM_SLIDE_PLAY_LIMITS = {
  label: 60,
  words: 160,
  chip: 30,
  tabsMin: 2,
  tabsMax: 6,
  tabText: 400,
  spotsMax: 8,
  spotText: 240,
  actions: 12,
  stateEntries: 64,
  stateValue: 64,
} as const;

/**
 * The rules for reading and drawing pieces and actions. Stringified into the slide's page in
 * Present and into the editor's frame, so it uses nothing outside itself.
 */
export function roomSlidePlayKit() {
  const KINDS = ["connect", "reveal", "compare", "count", "tabs", "hotspots", "drag"] as const;
  const ID = /^[a-z0-9]{4,12}$/;
  const BUILDS = ["fade", "rise", "drop", "left", "right", "zoom", "wipe", "type"];
  const EXITS = ["fade", "rise", "drop", "left", "right", "zoom"];
  const EMPHASES = ["pulse", "shake", "pop"];
  const SIDES = ["top", "right", "bottom", "left"] as const;
  const DASHES = ["solid", "dashed", "dotted"] as const;
  const REVEALS = ["flip", "cover", "blur"] as const;
  const TOKENS = [
    "accent",
    "accent-ink",
    "ink",
    "muted",
    "surface",
    "paper",
    "bg",
    "line",
    "note-1",
    "note-2",
    "note-3",
    "note-4",
  ];
  const LIMITS = {
    label: 60,
    words: 160,
    chip: 30,
    tabsMin: 2,
    tabsMax: 6,
    tabText: 400,
    spotsMax: 8,
    spotText: 240,
    actions: 12,
    stateEntries: 64,
    stateValue: 64,
  };

  const text = (value: unknown, most: number): string =>
    typeof value === "string"
      ? value
          .replace(/[\u0000-\u001f\u007f]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, most)
          .trim()
      : "";
  const number = (value: unknown, least: number, most: number, fallback: number): number => {
    const said = typeof value === "number" ? String(value) : value;
    if (typeof said !== "string" || !/^\s*[+-]?\d{1,12}(?:\.\d{1,6})?\s*$/.test(said)) {
      return fallback;
    }
    const found = Number(said);
    return Number.isFinite(found) ? Math.min(most, Math.max(least, found)) : fallback;
  };
  const oneOf = <T extends string>(list: ReadonlyArray<T>, value: unknown, fallback: T): T => {
    const said = typeof value === "string" ? value.trim().toLowerCase() : "";
    return list.find((one) => one === said) ?? fallback;
  };
  /** A colour as stored: `#rrggbb` or a theme colour's name; null for anything else. */
  const colour = (value: unknown): string | null => {
    const said = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (/^#[0-9a-f]{6}$/.test(said)) return said;
    return TOKENS.includes(said) ? said : null;
  };
  const colourCss = (stored: string): string =>
    stored.startsWith("#") ? stored : "var(--tj-" + stored + ")";
  const address = (value: unknown, schemes: ReadonlyArray<string>): string | null => {
    if (typeof value !== "string") return null;
    const said = value.trim();
    if (said === "" || said.length > 2048 || /[\s<>"'`\\]/.test(said)) return null;
    try {
      const url = new URL(said);
      if (!schemes.includes(url.protocol)) return null;
      if (url.protocol === "mailto:") return url.href;
      if (url.hostname === "") return null;
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      if (url.protocol === "http:" && !local && !schemes.includes("http-any")) return null;
      return url.href;
    } catch {
      return null;
    }
  };
  /** A link a click may open: `http:`, `https:` or `mailto:`. */
  const link = (value: unknown) => address(value, ["https:", "http:", "mailto:", "http-any"]);
  /** A picture's address: `https:`, or `http:` on this computer for testing. */
  const picture = (value: unknown) => address(value, ["https:", "http:"]);
  const idOf = (value: unknown): string | null => {
    const said = typeof value === "string" ? value.trim() : "";
    return ID.test(said) ? said : null;
  };
  const kindOf = (value: unknown): (typeof KINDS)[number] | null => {
    const said = typeof value === "string" ? value.trim().toLowerCase() : "";
    return KINDS.find((one) => one === said) ?? null;
  };
  const jsonOf = (raw: string | null): unknown => {
    if (raw === null || raw.length > 8000) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const tabsOf = (raw: string | null): Array<{ label: string; text: string }> => {
    const said = jsonOf(raw);
    const list = (Array.isArray(said) ? said : []).slice(0, LIMITS.tabsMax).map((one: unknown) => {
      const item: Record<string, unknown> =
        typeof one === "object" && one !== null ? { ...one } : {};
      return { label: text(item.label, LIMITS.chip), text: text(item.text, LIMITS.tabText) };
    });
    while (list.length < LIMITS.tabsMin) {
      list.push({ label: "Option " + (list.length + 1), text: "" });
    }
    return list.map((one, at) =>
      one.label === "" ? { ...one, label: "Option " + (at + 1) } : one,
    );
  };
  const spotsOf = (raw: string | null): Array<{ x: number; y: number; text: string }> => {
    const said = jsonOf(raw);
    return (Array.isArray(said) ? said : []).slice(0, LIMITS.spotsMax).map((one: unknown) => {
      const item: Record<string, unknown> =
        typeof one === "object" && one !== null ? { ...one } : {};
      return {
        x: Math.round(number(item.x, 0, 100, 50)),
        y: Math.round(number(item.y, 0, 100, 50)),
        text: text(item.text, LIMITS.spotText),
      };
    });
  };

  /** A piece's settings from its element's attributes; null when it is no piece. */
  const settingsOf = (get: (name: string) => string | null) => {
    const kind = kindOf(get("data-tj-play"));
    if (kind === null) return null;
    const from = number(get("data-tj-count-from"), -1e9, 1e9, 0);
    return {
      kind,
      label: text(get("data-tj-label"), LIMITS.label),
      picture: picture(get("data-tj-src")),
      pictureAfter: picture(get("data-tj-src-after")),
      before: text(get("data-tj-before"), LIMITS.words),
      after: text(get("data-tj-after"), LIMITS.words),
      chip: text(get("data-tj-chip"), LIMITS.chip),
      chipAfter: text(get("data-tj-chip-after"), LIMITS.chip),
      port: oneOf(SIDES, get("data-tj-port"), "right"),
      wire: colour(get("data-tj-wire")) ?? "accent",
      dash: oneOf(DASHES, get("data-tj-wire-dash"), "solid"),
      next: get("data-tj-next") !== null,
      reveal: oneOf(REVEALS, get("data-tj-reveal"), "flip"),
      front: text(get("data-tj-front"), LIMITS.words),
      back: text(get("data-tj-back"), LIMITS.words),
      at: Math.round(number(get("data-tj-at"), 0, 100, 50)),
      from,
      to: number(get("data-tj-count-to"), -1e9, 1e9, 100),
      ms: Math.round(number(get("data-tj-count-ms"), 0, 10000, 1500)),
      prefix: text(get("data-tj-prefix"), 8),
      suffix: text(get("data-tj-suffix"), 8),
      places: Math.round(number(get("data-tj-places"), 0, 3, 0)),
      onClick: (get("data-tj-count-on") ?? "").trim().toLowerCase() === "click",
      again: get("data-tj-count-again") !== null,
      tabs: kind === "tabs" ? tabsOf(get("data-tj-tabs")) : [],
      open: Math.round(number(get("data-tj-open"), 0, LIMITS.tabsMax - 1, 0)),
      spots: kind === "hotspots" ? spotsOf(get("data-tj-spots")) : [],
    };
  };

  const effectIn = (list: ReadonlyArray<string>, value: string | undefined) =>
    value === undefined ? list[0]! : list.includes(value) ? value : null;
  /**
   * One trigger's actions as stored: `show ab12 fade, hide cd34; move ef56 120 -40 1.2 15`.
   * Actions joined by `,` run together; `;` waits for those before to finish. Anything not
   * understood is left out; at most `LIMITS.actions` actions.
   */
  const actionsOf = (raw: string | null): Array<Array<RoomSlidePlayAction>> => {
    const groups: Array<Array<RoomSlidePlayAction>> = [];
    let count = 0;
    for (const part of (raw ?? "").slice(0, 2000).split(";")) {
      const group: Array<RoomSlidePlayAction> = [];
      for (const piece of part.split(",")) {
        if (count >= LIMITS.actions) break;
        const [said = "", ...rest] = piece.trim().split(/\s+/);
        const verb = said.toLowerCase();
        const id = idOf(rest[0]);
        let action: RoomSlidePlayAction | null = null;
        if ((verb === "show" || verb === "hide" || verb === "emph") && id !== null) {
          const effect = effectIn(
            verb === "show" ? BUILDS : verb === "hide" ? EXITS : EMPHASES,
            rest[1]?.toLowerCase(),
          );
          if (effect !== null) action = { do: verb, id, effect };
        } else if (verb === "move" && id !== null) {
          action = {
            do: "move",
            id,
            x: Math.round(number(rest[1], -4000, 4000, 0)),
            y: Math.round(number(rest[2], -4000, 4000, 0)),
            scale: Math.round(number(rest[3], 0.1, 5, 1) * 100) / 100,
            rotate: Math.round(number(rest[4], -360, 360, 0)),
          };
        } else if (verb === "fill" && id !== null) {
          const stored = colour(rest[1]);
          if (stored !== null) action = { do: "fill", id, colour: stored };
        } else if ((verb === "text" || verb === "play" || verb === "pause") && id !== null) {
          action = { do: verb, id };
        } else if (verb === "next" && rest.length === 0) action = { do: "next" };
        else if (verb === "slide" && /^\d{1,6}$/.test(rest[0] ?? "")) {
          const at = Number(rest[0]);
          if (at >= 1) action = { do: "slide", number: Math.min(999, at) };
        } else if (verb === "link" && rest.length === 0) action = { do: "link" };
        if (action !== null) {
          group.push(action);
          count += 1;
        }
      }
      if (group.length > 0) groups.push(group);
    }
    return groups;
  };
  /** Actions written back as stored, the inverse of `actionsOf`. */
  const actionsText = (groups: ReadonlyArray<ReadonlyArray<RoomSlidePlayAction>>): string =>
    groups
      .map((group) =>
        group
          .map((action) => {
            if (action.do === "move") {
              return ["move", action.id, action.x, action.y, action.scale, action.rotate].join(" ");
            }
            if (action.do === "fill") return ["fill", action.id, action.colour].join(" ");
            if (action.do === "slide") return "slide " + String(action.number);
            if (action.do === "next" || action.do === "link") return action.do;
            if (action.do === "text" || action.do === "play" || action.do === "pause") {
              return action.do + " " + action.id;
            }
            return [action.do, action.id, action.effect].join(" ");
          })
          .join(", "),
      )
      .join("; ");
  /** When an element's actions run, from `data-tj-on`: click unless it says otherwise. */
  const whenOf = (raw: string | null): RoomSlidePlayWhen | null => {
    const [word = "", other] = (raw ?? "click").trim().toLowerCase().split(/\s+/);
    if (word === "hover" || word === "appear") return word;
    if (word === "after") {
      const id = idOf(other);
      return id === null ? null : { after: id };
    }
    return word === "click" || word === "" ? "click" : null;
  };
  /** An element's trigger, or null when it has no actions that can run. */
  const triggerOf = (get: (name: string) => string | null): RoomSlidePlayTrigger | null => {
    const groups = actionsOf(get("data-tj-do"));
    const on = whenOf(get("data-tj-on"));
    return groups.length === 0 || on === null ? null : { on, groups };
  };

  /** A key of what a presentation shares: a piece's id, or `~` and the id an action changed. */
  const STATE_KEY = /^~?[a-z0-9]{4,12}$/;
  const STATE_VALUE = /^[a-z0-9#.,|~-]{1,64}$/i;
  /** What one slide's pieces show, from untrusted data: pairs, each checked; null if not that. */
  const stateOf = (value: unknown): Array<[string, string]> | null => {
    if (!Array.isArray(value)) return null;
    const seen = new Set<string>();
    const pairs: Array<[string, string]> = [];
    for (const pair of value.slice(0, LIMITS.stateEntries)) {
      if (!Array.isArray(pair) || pair.length !== 2) return null;
      const [key, said] = pair as Array<unknown>;
      if (typeof key !== "string" || typeof said !== "string") return null;
      if (!STATE_KEY.test(key) || !STATE_VALUE.test(said) || seen.has(key)) return null;
      seen.add(key);
      pairs.push([key, said]);
    }
    return pairs;
  };

  const escape = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const countText = (settings: { prefix: string; suffix: string; places: number }, at: number) =>
    settings.prefix +
    at.toLocaleString("en-US", {
      minimumFractionDigits: settings.places,
      maximumFractionDigits: settings.places,
    }) +
    settings.suffix;

  const FILL = "position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box";
  const PANEL = "border-radius:var(--tj-radius);";
  const LABEL = "margin:0;font:600 26px/1.3 var(--tj-body);";
  /** A picture filling its box, or a quiet panel saying what goes there; checked again here. */
  const pictureOr = (given: string | null, part: string, words: string, extra = "") => {
    const src = picture(given);
    return src === null
      ? `<div data-tj-part="${part}" style="${FILL};display:grid;place-items:center;${PANEL}background:var(--tj-surface);color:var(--tj-muted);font-size:32px${extra}">${escape(words)}</div>`
      : `<img data-tj-part="${part}" src="${escape(src)}" alt="" style="${FILL};object-fit:cover;${PANEL}${extra.replace(/^;/, "")}">`;
  };
  const PORT_AT: Readonly<Record<string, string>> = {
    right: "right:-24px;top:50%;margin-top:-24px",
    left: "left:-24px;top:50%;margin-top:-24px",
    top: "top:-24px;left:50%;margin-left:-24px",
    bottom: "bottom:-24px;left:50%;margin-left:-24px",
  };

  /**
   * What a piece draws inside its element for its settings, in its resting state, or with
   * `state` (a tab or hotspot open). Every word and address is escaped; nothing runs.
   */
  const inner = (settings: RoomSlidePlaySettingsLike, state: number | null = null): string => {
    switch (settings.kind) {
      case "connect": {
        const src = picture(settings.picture);
        const mark =
          src === null
            ? `<span style="display:grid;place-items:center;width:136px;height:136px;border-radius:32px;background:var(--tj-ink);color:var(--tj-paper);font:700 80px/1 var(--tj-heading)">${escape((settings.label.trim()[0] ?? "?").toUpperCase())}</span>`
            : `<img src="${escape(src)}" alt="" style="width:136px;height:136px;object-fit:contain;border-radius:32px">`;
        const chip =
          settings.chip === ""
            ? ""
            : `<span data-tj-part="chip" style="display:inline-block;margin:12px 0 0;padding:4px 16px;border-radius:999px;background:var(--tj-surface);color:var(--tj-muted);font:600 24px/1.4 var(--tj-body);white-space:nowrap">${escape(settings.chip)}</span>`;
        return (
          `<div data-tj-part="box" style="position:relative;width:200px;height:200px;margin:0 auto;border-radius:44px;background:var(--tj-surface);box-shadow:0 24px 56px -24px rgba(0,0,0,.5);display:grid;place-items:center">${mark}` +
          `<span data-tj-part="port" style="position:absolute;${PORT_AT[settings.port] ?? PORT_AT.right};width:48px;height:48px;box-sizing:border-box;border:8px solid ${colourCss(settings.wire)};border-radius:50%;background:var(--tj-paper)"></span></div>` +
          `<p data-tj-part="label" style="margin:20px 0 0;text-align:center;font:600 36px/1.2 var(--tj-heading);color:var(--tj-ink)">${escape(settings.label)}</p>` +
          (chip === "" ? "" : `<p style="margin:0;text-align:center">${chip}</p>`) +
          (settings.before === "" && settings.after === ""
            ? ""
            : `<p data-tj-part="says" style="margin:8px 0 0;text-align:center;font-size:28px;line-height:1.35;color:var(--tj-muted)">${escape(settings.before)}</p>`)
        );
      }
      case "reveal": {
        const face = (part: string, words: string, accent: boolean, turned: boolean) =>
          `<div data-tj-part="${part}" style="${FILL};display:grid;place-items:center;padding:48px;${PANEL}background:var(--tj-${accent ? "accent" : "surface"});color:var(--tj-${accent ? "accent-ink" : "ink"});font:600 48px/1.2 var(--tj-heading);text-align:center;backface-visibility:hidden${turned ? ";transform:rotateY(180deg)" : ""}">${escape(words)}</div>`;
        if (settings.reveal === "blur") {
          return pictureOr(
            settings.picture,
            "back",
            settings.back || "Picture",
            ";filter:blur(24px)",
          );
        }
        if (settings.reveal === "cover") {
          return (
            (picture(settings.picture) === null
              ? face("back", settings.back, false, false)
              : pictureOr(settings.picture, "back", "")) +
            face("front", settings.front, true, false)
          );
        }
        return (
          face("front", settings.front, true, false) + face("back", settings.back, false, true)
        );
      }
      case "compare": {
        const at = Math.max(0, Math.min(100, state ?? settings.at));
        const label = (words: string, side: string) =>
          words === ""
            ? ""
            : `<p style="position:absolute;${side}:24px;bottom:24px;${LABEL}padding:4px 16px;border-radius:999px;background:var(--tj-paper);color:var(--tj-ink)">${escape(words)}</p>`;
        return (
          pictureOr(settings.picture, "before", "") +
          pictureOr(settings.pictureAfter, "after", "", `;clip-path:inset(0 0 0 ${at}%)`).replace(
            "var(--tj-surface)",
            "var(--tj-note-3)",
          ) +
          label(settings.before, "left") +
          label(settings.after, "right") +
          `<span data-tj-part="handle" style="position:absolute;top:0;bottom:0;left:${at}%;width:6px;margin-left:-3px;background:var(--tj-paper)"><span style="position:absolute;top:50%;left:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:var(--tj-paper);box-shadow:0 6px 18px rgba(0,0,0,.3)"></span></span>`
        );
      }
      case "count":
        return escape(countText(settings, settings.to));
      case "tabs": {
        const open = Math.max(0, Math.min(settings.tabs.length - 1, state ?? settings.open));
        const tabs = settings.tabs
          .map(
            (tab, at) =>
              `<button type="button" data-tj-part="tab" style="padding:14px 32px;border:0;border-radius:999px;font:600 30px/1.2 var(--tj-body);background:var(--tj-${at === open ? "accent" : "surface"});color:var(--tj-${at === open ? "accent-ink" : "ink"})">${escape(tab.label)}</button>`,
          )
          .join("");
        const panels = settings.tabs
          .map(
            (tab, at) =>
              `<div data-tj-part="panel" style="margin-top:32px;padding:48px;${PANEL}background:var(--tj-surface);color:var(--tj-ink);font-size:36px;line-height:1.4${at === open ? "" : ";display:none"}">${escape(tab.text)}</div>`,
          )
          .join("");
        return `<div style="display:flex;flex-wrap:wrap;gap:16px">${tabs}</div>${panels}`;
      }
      case "hotspots": {
        const open = state ?? -1;
        return (
          pictureOr(settings.picture, "picture", "Picture") +
          settings.spots
            .map((spot, at) => {
              const right = spot.x > 60;
              const note = `position:absolute;${right ? `right:calc(${100 - spot.x}% + 44px)` : `left:calc(${spot.x}% + 44px)`};top:calc(${spot.y}% - 28px);width:400px;margin:0;padding:24px;border-radius:16px;background:var(--tj-paper);color:var(--tj-ink);font-size:28px;line-height:1.35;box-shadow:0 12px 32px -12px rgba(0,0,0,.45)${at === open ? "" : ";display:none"}`;
              return (
                `<button type="button" data-tj-part="dot" style="position:absolute;left:${spot.x}%;top:${spot.y}%;width:56px;height:56px;margin:-28px 0 0 -28px;border:0;border-radius:50%;background:var(--tj-accent);color:var(--tj-accent-ink);font:600 28px/1 var(--tj-body);box-shadow:0 0 0 6px var(--tj-paper)">${at + 1}</button>` +
                `<p data-tj-part="note" style="${note}">${escape(spot.text)}</p>`
              );
            })
            .join("")
        );
      }
      default:
        return "";
    }
  };

  return {
    KINDS,
    ID,
    BUILDS,
    EXITS,
    EMPHASES,
    TOKENS,
    LIMITS,
    STATE_KEY,
    STATE_VALUE,
    text,
    number,
    colour,
    colourCss,
    link,
    picture,
    idOf,
    kindOf,
    settingsOf,
    actionsOf,
    actionsText,
    whenOf,
    triggerOf,
    stateOf,
    escape,
    countText,
    inner,
  };
}

/** The fields `inner` reads, so a caller can hand it settings it changed. */
type RoomSlidePlaySettingsLike = Omit<RoomSlidePlaySettings, "kind"> & {
  readonly kind: RoomSlidePlayKind;
};

export type RoomSlidePlayKit = ReturnType<typeof roomSlidePlayKit>;

const KIT = roomSlidePlayKit();

/** The attributes each piece's settings are stored in, in the order they are written. */
const ATTRIBUTES = {
  label: "data-tj-label",
  picture: "data-tj-src",
  pictureAfter: "data-tj-src-after",
  before: "data-tj-before",
  after: "data-tj-after",
  chip: "data-tj-chip",
  chipAfter: "data-tj-chip-after",
  port: "data-tj-port",
  wire: "data-tj-wire",
  dash: "data-tj-wire-dash",
  reveal: "data-tj-reveal",
  front: "data-tj-front",
  back: "data-tj-back",
  at: "data-tj-at",
  from: "data-tj-count-from",
  to: "data-tj-count-to",
  ms: "data-tj-count-ms",
  prefix: "data-tj-prefix",
  suffix: "data-tj-suffix",
  places: "data-tj-places",
  open: "data-tj-open",
} as const;

/** Which settings each piece keeps, beside the ones every piece has. */
const KEPT: Readonly<Record<RoomSlidePlayKind, ReadonlyArray<keyof typeof ATTRIBUTES>>> = {
  connect: ["label", "picture", "before", "after", "chip", "chipAfter", "port", "wire", "dash"],
  reveal: ["reveal", "front", "back", "picture"],
  compare: ["picture", "pictureAfter", "before", "after", "at"],
  count: ["from", "to", "ms", "prefix", "suffix", "places"],
  tabs: ["open"],
  hotspots: ["picture"],
  drag: [],
};

/** A piece's settings read from attributes it was given (an agent's, or the panel's). */
export function roomSlidePlaySettingsOf(
  get: (name: string) => string | null,
): RoomSlidePlaySettings | null {
  return KIT.settingsOf(get);
}

/**
 * The attributes that store `settings`: each kept setting that differs from what an empty piece
 * would read, so stored pieces stay short. `data-tj-play` and `data-tj-id` are the caller's.
 */
export function roomSlidePlayAttributes(
  settings: RoomSlidePlaySettings,
): Record<string, string | null> {
  const empty = KIT.settingsOf((name) => (name === "data-tj-play" ? settings.kind : null));
  const out: Record<string, string | null> = {};
  for (const [field, name] of Object.entries(ATTRIBUTES) as Array<
    [keyof typeof ATTRIBUTES, string]
  >) {
    const given = settings[field];
    // A picture is kept only at an address a slide may load.
    const value = field === "picture" || field === "pictureAfter" ? KIT.picture(given) : given;
    const same = empty !== null && empty[field] === value;
    out[name] =
      !KEPT[settings.kind].includes(field) || same || value === null ? null : String(value);
  }
  out["data-tj-next"] = settings.kind === "connect" && settings.next ? "" : null;
  out["data-tj-count-on"] = settings.kind === "count" && settings.onClick ? "click" : null;
  out["data-tj-count-again"] = settings.kind === "count" && settings.again ? "" : null;
  out["data-tj-tabs"] =
    settings.kind === "tabs"
      ? JSON.stringify(settings.tabs.map((tab) => ({ label: tab.label, text: tab.text })))
      : null;
  out["data-tj-spots"] =
    settings.kind === "hotspots"
      ? JSON.stringify(settings.spots.map((spot) => ({ x: spot.x, y: spot.y, text: spot.text })))
      : null;
  return out;
}

/** What a piece draws inside its element, for its settings at rest. */
export function roomSlidePlayInner(settings: RoomSlidePlaySettings): string {
  return KIT.inner(settings);
}

const attributeText = (attributes: Readonly<Record<string, string | null>>) =>
  Object.entries(attributes)
    .flatMap(([name, value]) => (value === null ? [] : [` ${name}="${KIT.escape(value)}"`]))
    .join("");

/** A whole piece's element, to put on a slide: `id` names it, `style` places it. */
export function roomSlidePlayElement(
  settings: RoomSlidePlaySettings,
  id: string,
  style: string,
  name: string,
): string {
  const tag = settings.kind === "count" ? "p" : "div";
  const kind = settings.kind === "count" ? ' class="tj-n"' : "";
  return `<${tag} data-tj-play="${settings.kind}" data-tj-id="${id}" data-tj-name="${KIT.escape(name)}"${kind}${attributeText(roomSlidePlayAttributes(settings))} style="${KIT.escape(style)}">${KIT.inner(settings)}</${tag}>`;
}

const ENTITIES: Readonly<Record<string, string>> = {
  "&quot;": '"',
  "&#34;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
};
const decoded = (value: string) =>
  value.replace(/&(?:quot|#34|#39|apos|lt|gt|amp);/g, (one) => ENTITIES[one] ?? one);

const PIECE_EMPTY =
  /<(div|p)\b((?:[^>"']|"[^"]*"|'[^']*')*?\sdata-tj-play\s*=\s*(?:"[^"]*"|'[^']*')(?:[^>"']|"[^"]*"|'[^']*')*)>\s*<\/\1\s*>/gi;
const ATTRIBUTE = /\s([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

const PIECE_OPEN =
  /<(div|p)\b((?:[^>"']|"[^"]*"|'[^']*')*?\sdata-tj-play\s*=\s*(?:"[^"]*"|'[^']*')(?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const PICTURE_ATTRIBUTE = /\s(?:data-tj-src|data-tj-src-after)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

/**
 * A page as an agent wrote it, with each empty piece's inside drawn from its attributes, as the
 * editor would draw it. A piece already drawn, or one that draws nothing (drag), is left alone. A
 * picture address a slide may not load is dropped from every piece.
 */
export function roomSlidePlayFilled(page: string): string {
  if (!page.includes("data-tj-play")) return page;
  const checked = page.replace(PIECE_OPEN, (whole, tag: string, attrs: string) => {
    const kept = attrs.replace(PICTURE_ATTRIBUTE, (one, double?: string, single?: string) =>
      KIT.picture(decoded(double ?? single ?? "")) === null ? "" : one,
    );
    return kept === attrs ? whole : `<${tag}${kept}>`;
  });
  return checked.replace(PIECE_EMPTY, (whole, tag: string, attrs: string) => {
    const found = new Map<string, string>();
    for (const match of attrs.matchAll(ATTRIBUTE)) {
      const name = (match[1] ?? "").toLowerCase();
      if (!found.has(name)) found.set(name, decoded(match[2] ?? match[3] ?? ""));
    }
    const settings = KIT.settingsOf((name) => found.get(name) ?? null);
    if (settings === null) return whole;
    const drawn = KIT.inner(settings);
    return drawn === "" ? whole : `<${tag}${attrs}>${drawn}</${tag}>`;
  });
}
