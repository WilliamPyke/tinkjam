/**
 * A slide saves this long after its last change. Every save sends the whole board to everyone on
 * it, and a person's board changes are limited to 120 a minute, so not on every keystroke.
 */
export const SLIDE_SAVE_PAUSE_MS = 300;
/** While changes keep coming, a slide still saves at least this often. */
export const SLIDE_SAVE_MOST_MS = 1_200;

export interface SlideSaveClock {
  readonly now: () => number;
  readonly set: (run: () => void, ms: number) => number;
  readonly clear: (timer: number) => void;
}

export const windowClock: SlideSaveClock = {
  now: () => Date.now(),
  set: (run, ms) => window.setTimeout(run, ms),
  clear: (timer) => window.clearTimeout(timer),
};

/**
 * When the slide's owed changes save: `save` runs a short pause after the last change, or once the
 * oldest unsaved one waited the most, and never while a save is in flight (`busy`): the newest
 * waits for it to be answered (`answered`), then goes.
 */
export function slideSaveTimer(clock: SlideSaveClock, save: () => void, busy: () => boolean) {
  let since: number | null = null;
  let timer = 0;
  const fire = () => {
    if (!busy()) save();
  };
  const arm = () => {
    if (since === null) return;
    clock.clear(timer);
    const now = clock.now();
    timer = clock.set(
      fire,
      Math.max(0, Math.min(now + SLIDE_SAVE_PAUSE_MS, since + SLIDE_SAVE_MOST_MS) - now),
    );
  };
  return {
    /** A change is owed. */
    owed: () => {
      since ??= clock.now();
      arm();
    },
    /** What was owed went, or was dropped. */
    done: () => {
      since = null;
      clock.clear(timer);
    },
    /** Every save in flight was answered. */
    answered: arm,
  };
}
export type SlideSaveTimer = ReturnType<typeof slideSaveTimer>;

/**
 * The open slide's unsaved page, kept in this browser until the board takes it, so words typed
 * just before the browser died can be offered back the next time the slide opens here.
 */
interface SlideDraft {
  readonly body: string;
  /** The stored pages it was made over (`slideDraftHash`): the slide's, and this person's saves. */
  readonly from: ReadonlyArray<string>;
  /** The slide's restore it was made after. */
  readonly restored: number;
  readonly at: number;
}

const DRAFT_PREFIX = "tinkjam:slide-draft:";
export const SLIDE_DRAFT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Characters a draft keeps; a longer page is not kept. */
export const SLIDE_DRAFT_MAX_LENGTH = 200_000;

export const slideDraftKey = (board: string, slideId: string) =>
  `${DRAFT_PREFIX}${board}:${slideId}`;

export function slideDraftHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x2f5bea;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}:${text.length}`;
}

const storageOf = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const readDraft = (storage: Storage, key: string): SlideDraft | null => {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const { body, from, restored, at } = { ...value } as Record<string, unknown>;
    return typeof body === "string" &&
      Array.isArray(from) &&
      from.every((each) => typeof each === "string") &&
      typeof restored === "number" &&
      typeof at === "number"
      ? { body, from, restored, at }
      : null;
  } catch {
    return null;
  }
};

const removeDraft = (storage: Storage, key: string) => {
  try {
    storage.removeItem(key);
  } catch {
    // Storage that cannot be changed keeps nothing new either.
  }
};

/** Keeps `draft` under `key`, quietly not when storage is unavailable or full. */
export function keepSlideDraft(
  key: string,
  draft: SlideDraft,
  storage: Storage | null = storageOf(),
): void {
  if (storage === null) return;
  if (draft.body.length > SLIDE_DRAFT_MAX_LENGTH) {
    removeDraft(storage, key);
    return;
  }
  try {
    storage.setItem(key, JSON.stringify(draft));
  } catch {
    removeDraft(storage, key);
  }
}

/** Forgets the draft under `key`: any, or only one of page `body`, which the board took. */
export function clearSlideDraft(
  key: string,
  body?: string,
  storage: Storage | null = storageOf(),
): void {
  if (storage === null) return;
  if (body !== undefined && readDraft(storage, key)?.body !== body) return;
  removeDraft(storage, key);
}

/**
 * The unsaved page to offer back for a slide as it is stored now, or null. A draft that is old,
 * from before the slide's latest restore, made over a page the slide no longer has, or the same
 * as the slide is forgotten without a word.
 */
export function slideDraftOffer(
  key: string,
  slide: { readonly body: string; readonly restored: number },
  now: number,
  storage: Storage | null = storageOf(),
): string | null {
  if (storage === null) return null;
  const draft = readDraft(storage, key);
  if (draft === null) {
    removeDraft(storage, key);
    return null;
  }
  if (
    now - draft.at > SLIDE_DRAFT_MAX_AGE_MS ||
    draft.restored !== slide.restored ||
    draft.body === slide.body ||
    !draft.from.includes(slideDraftHash(slide.body))
  ) {
    removeDraft(storage, key);
    return null;
  }
  return draft.body;
}

/** Forgets drafts of every board that are older than drafts are kept. */
export function pruneSlideDrafts(now: number, storage: Storage | null = storageOf()): void {
  if (storage === null) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) {
      if (key === null || !key.startsWith(DRAFT_PREFIX)) continue;
      const draft = readDraft(storage, key);
      if (draft === null || now - draft.at > SLIDE_DRAFT_MAX_AGE_MS) removeDraft(storage, key);
    }
  } catch {
    // Nothing to tidy where storage cannot be read.
  }
}
