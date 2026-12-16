import { describe, expect, it } from "vite-plus/test";

import {
  SLIDE_DRAFT_MAX_AGE_MS,
  SLIDE_DRAFT_MAX_LENGTH,
  SLIDE_SAVE_MOST_MS,
  SLIDE_SAVE_PAUSE_MS,
  clearSlideDraft,
  keepSlideDraft,
  pruneSlideDrafts,
  slideDraftHash,
  slideDraftKey,
  slideDraftOffer,
  slideSaveTimer,
} from "./slideSave.logic";

/** A clock that runs its timers only when moved on. */
function fakeClock() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; run: () => void }>();
  return {
    now: () => now,
    set: (run: () => void, ms: number) => {
      timers.set(next, { at: now + ms, run });
      return next++;
    },
    clear: (timer: number) => {
      timers.delete(timer);
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, timer]) => timer.at <= end)
          .toSorted(([, a], [, b]) => a.at - b.at)[0];
        if (due === undefined) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].run();
      }
      now = end;
    },
  };
}

/** The editor's side: what is owed, the save in flight, and when each save went. */
function editor(answerAfter: number) {
  const clock = fakeClock();
  let owed: string | null = null;
  let flying = false;
  const saves: Array<{ at: number; body: string }> = [];
  const timer = slideSaveTimer(
    clock,
    () => {
      timer.done();
      if (owed === null) return;
      saves.push({ at: clock.now(), body: owed });
      owed = null;
      flying = true;
      clock.set(() => {
        flying = false;
        timer.answered();
      }, answerAfter);
    },
    () => flying,
  );
  return {
    clock,
    saves,
    type: (body: string) => {
      owed = body;
      timer.owed();
    },
    inFlight: () => flying,
  };
}

describe("slideSaveTimer", () => {
  it("saves a short pause after the last change", () => {
    const one = editor(100);
    one.type("a");
    one.clock.advance(SLIDE_SAVE_PAUSE_MS - 1);
    expect(one.saves).toEqual([]);
    one.clock.advance(1);
    expect(one.saves).toEqual([{ at: SLIDE_SAVE_PAUSE_MS, body: "a" }]);
  });

  it("saves at least every so often while typing goes on, and always the last keystroke", () => {
    const one = editor(150);
    for (let at = 0; at < 5_000; at += 80) {
      one.type(`text ${at}`);
      one.clock.advance(80);
    }
    one.clock.advance(SLIDE_SAVE_PAUSE_MS);
    const gaps = one.saves.slice(1).map((save, index) => save.at - one.saves[index]!.at);
    expect(gaps.every((gap) => gap <= SLIDE_SAVE_MOST_MS + 80)).toBe(true);
    // Within a person's 120 board changes a minute, with room to spare.
    expect(one.saves.length).toBeLessThanOrEqual(Math.ceil(5_000 / SLIDE_SAVE_MOST_MS) + 2);
    expect(one.saves.at(-1)?.body).toBe(`text ${4_960}`);
  });

  it("keeps one save in flight, the newest waiting behind it and going once it is answered", () => {
    const slow = editor(3_000);
    for (let at = 0; at < 4_000; at += 100) {
      slow.type(`text ${at}`);
      expect(slow.saves.filter((save) => save.at > slow.clock.now() - 3_000).length).toBeLessThan(
        2,
      );
      slow.clock.advance(100);
    }
    slow.clock.advance(10_000);
    expect(slow.saves.map((save) => save.at)).toEqual([
      SLIDE_SAVE_MOST_MS,
      SLIDE_SAVE_MOST_MS + 3_000,
    ]);
    expect(slow.saves.at(-1)?.body).toBe("text 3900");
    expect(slow.inFlight()).toBe(false);
  });
});

/** Storage in memory, which can be made to refuse writes. */
function memoryStorage(): Storage & { full: boolean } {
  const items = new Map<string, string>();
  return {
    full: false,
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem(key, value) {
      if (this.full) throw new Error("QuotaExceededError");
      items.set(key, value);
    },
  };
}

describe("slide drafts", () => {
  const key = slideDraftKey("board-1", "slide-a");
  const stored = "<section>Stored</section>";
  const sent = "<section>Stored and sent</section>";
  const draft = (extra: Partial<Parameters<typeof keepSlideDraft>[1]> = {}) => ({
    body: "<section>Stored and typed</section>",
    from: [slideDraftHash(stored), slideDraftHash(sent)],
    restored: 2,
    at: 1_000,
    ...extra,
  });

  it("offers an unsaved page back over the page it was made on, or a save of it", () => {
    const storage = memoryStorage();
    keepSlideDraft(key, draft(), storage);
    const offer = (body: string) => slideDraftOffer(key, { body, restored: 2 }, 2_000, storage);
    expect(offer(stored)).toBe(draft().body);
    expect(offer(sent)).toBe(draft().body);
  });

  it("forgets a stale draft without offering it", () => {
    const cases: ReadonlyArray<[string, ReturnType<typeof draft>, string, number, number]> = [
      ["the slide changed since", draft(), "<section>Someone else's</section>", 2, 2_000],
      ["a restore came since", draft(), stored, 3, 2_000],
      ["it is old", draft(), stored, 2, 1_000 + SLIDE_DRAFT_MAX_AGE_MS + 1],
      ["the board has it", draft({ body: stored }), stored, 2, 2_000],
    ];
    for (const [why, kept, body, restored, now] of cases) {
      const storage = memoryStorage();
      keepSlideDraft(key, kept, storage);
      expect(slideDraftOffer(key, { body, restored }, now, storage), why).toBeNull();
      expect(storage.getItem(key), why).toBeNull();
    }
  });

  it("is cleared once the board took that page, and kept for a newer one", () => {
    const storage = memoryStorage();
    keepSlideDraft(key, draft(), storage);
    clearSlideDraft(key, "<section>An older page</section>", storage);
    expect(storage.getItem(key)).not.toBeNull();
    clearSlideDraft(key, draft().body, storage);
    expect(storage.getItem(key)).toBeNull();
  });

  it("fails quietly when storage is full or missing, and keeps no page that is too long", () => {
    const storage = memoryStorage();
    keepSlideDraft(key, draft(), storage);
    storage.full = true;
    expect(() => keepSlideDraft(key, draft({ body: "newer" }), storage)).not.toThrow();
    // An older draft is not left to be offered in place of the newer one.
    expect(storage.getItem(key)).toBeNull();
    storage.full = false;
    keepSlideDraft(key, draft({ body: "x".repeat(SLIDE_DRAFT_MAX_LENGTH + 1) }), storage);
    expect(storage.getItem(key)).toBeNull();
    expect(() => keepSlideDraft(key, draft(), null)).not.toThrow();
    expect(slideDraftOffer(key, { body: stored, restored: 2 }, 2_000, null)).toBeNull();
  });

  it("tidies away old drafts of every board", () => {
    const storage = memoryStorage();
    keepSlideDraft(key, draft(), storage);
    keepSlideDraft(
      slideDraftKey("board-2", "b"),
      draft({ at: 1_000 + SLIDE_DRAFT_MAX_AGE_MS }),
      storage,
    );
    storage.setItem("someone-else", "kept");
    pruneSlideDrafts(1_000 + SLIDE_DRAFT_MAX_AGE_MS + 10, storage);
    expect(storage.getItem(key)).toBeNull();
    expect(storage.getItem(slideDraftKey("board-2", "b"))).not.toBeNull();
    expect(storage.getItem("someone-else")).toBe("kept");
  });
});
