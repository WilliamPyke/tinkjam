import {
  GuestEditingRequest,
  GuestId,
  GuestStreamEvent,
  type RoomEditingAt,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_EDITORS,
  editingEventFor,
  editingRequest,
  editingWithoutPerson,
  editingPage,
  editingWithoutStream,
  streamsEditing,
  type RoomEditors,
} from "./editing.ts";

const NOW = 1_000_000;
const decodeEvent = Schema.decodeSync(GuestStreamEvent);
const decodeRequest = Schema.decodeUnknownOption(GuestEditingRequest);
const ada = { stream: "ada-page", guestId: GuestId.make("ada") };
const bea = { stream: "bea-page", guestId: GuestId.make("bea") };

const on = (
  slideId: string,
  more: Partial<RoomEditingAt> = {},
  deckId = "deck",
): RoomEditingAt => ({
  deckId,
  slideId,
  ...more,
});

function apply(live: RoomEditors, from: typeof ada, at: RoomEditingAt | null, now = NOW) {
  return Result.getOrThrow(editingRequest(live, from, { stream: from.stream, at }, now));
}

describe("editing", () => {
  it("tells a deck's editors who is on which slide, what they selected and their pointer", () => {
    const first = apply(EMPTY_EDITORS, ada, on("s1"));
    expect(first).toMatchObject({ decks: ["deck"], joined: "deck" });
    const selected = apply(
      first.editors,
      ada,
      on("s1", { selected: [2], box: { x: 10, y: 20, width: 300, height: 80 }, typing: true }),
    );
    // A move within the deck is told to the others, and not back to the page that made it.
    expect(selected).toMatchObject({ decks: ["deck"], joined: null });
    const both = apply(selected.editors, bea, on("s2", { pointer: { x: 0.5, y: 0.25 } }));
    expect(both.joined).toBe("deck");
    const event = editingEventFor(both.editors, "deck");
    expect(decodeEvent(event)).toEqual(event);
    expect(event.editing).toEqual([
      {
        guestId: "ada",
        deckId: "deck",
        slideId: "s1",
        selected: [2],
        box: { x: 10, y: 20, width: 300, height: 80 },
        typing: true,
      },
      { guestId: "bea", deckId: "deck", slideId: "s2", pointer: { x: 0.5, y: 0.25 } },
    ]);
    expect(editingEventFor(both.editors, "other").editing).toEqual([]);
    expect([...streamsEditing(both.editors, "deck")]).toEqual([ada.stream, bea.stream]);
  });

  it("tells nobody when nothing changed, and both decks when someone opens another", () => {
    const first = apply(EMPTY_EDITORS, ada, on("s1")).editors;
    expect(apply(first, ada, on("s1"))).toMatchObject({ decks: [], joined: null });
    expect(apply(EMPTY_EDITORS, ada, null)).toMatchObject({ decks: [], joined: null });
    const moved = apply(first, ada, on("t1", {}, "other"));
    expect(moved).toMatchObject({ decks: ["deck", "other"], joined: "other" });
    expect(streamsEditing(moved.editors, "deck").size).toBe(0);
    const closed = apply(moved.editors, ada, null);
    expect(closed).toMatchObject({ decks: ["other"], joined: null });
    expect(closed.editors.editors.size).toBe(0);
  });

  it("takes a pointer's pace and refuses more from one page", () => {
    let live = EMPTY_EDITORS;
    for (let index = 0; index < 20; index += 1) {
      live = apply(live, ada, on("s1", { pointer: { x: index / 20, y: 0 } }), NOW + index).editors;
    }
    const request = { stream: ada.stream, at: on("s1") };
    expect(editingRequest(live, ada, request, NOW + 20)).toMatchObject({
      failure: { reason: "too_fast" },
    });
    // Another page is counted apart, and a second later this one may go on.
    expect(
      Result.isSuccess(editingRequest(live, bea, { ...request, stream: bea.stream }, NOW)),
    ).toBe(true);
    expect(Result.isSuccess(editingRequest(live, ada, request, NOW + 1_000))).toBe(true);
  });

  it("forgets a page that closed, and someone who may no longer change the board", () => {
    const live = apply(apply(EMPTY_EDITORS, ada, on("s1")).editors, bea, on("s2")).editors;
    expect(editingWithoutStream(live, "someone-else")).toEqual({ editors: live, decks: [] });
    const gone = editingWithoutStream(live, ada.stream);
    expect(gone.decks).toEqual(["deck"]);
    expect(editingEventFor(gone.editors, "deck").editing.map((one) => one.guestId)).toEqual([
      "bea",
    ]);
    expect(gone.editors.sent.has(ada.stream)).toBe(false);
    const viewOnly = editingWithoutPerson(live, bea.guestId);
    expect(viewOnly.decks).toEqual(["deck"]);
    expect([...streamsEditing(viewOnly.editors, "deck")]).toEqual([ada.stream]);
  });

  it("drops a message from a page the host no longer has, and refuses one from someone else's", () => {
    const pages = [
      { id: ada.stream, guestId: ada.guestId, viewHash: null },
      { id: "looking-on", guestId: ada.guestId, viewHash: "view" },
    ];
    expect(Result.getOrThrow(editingPage(pages, ada.stream, ada.guestId))).toBe(pages[0]);
    // A page that reopened its stream still sends the editor's last word on its old one.
    expect(Result.getOrThrow(editingPage(pages, "reopened", ada.guestId))).toBeNull();
    expect(Result.isFailure(editingPage(pages, ada.stream, bea.guestId))).toBe(true);
    expect(Result.isFailure(editingPage(pages, "looking-on", ada.guestId))).toBe(true);
  });

  it("reads only small requests: a few selected elements, points on the slide", () => {
    const at = (more: Record<string, unknown>) =>
      decodeRequest({ stream: "page", at: { deckId: "deck", slideId: "s1", ...more } })._tag;
    expect(at({ selected: [0, 1, 2], pointer: { x: 1, y: 0 } })).toBe("Some");
    expect(at({ selected: Array.from({ length: 51 }, (_, index) => index) })).toBe("None");
    expect(at({ selected: [-1] })).toBe("None");
    expect(at({ pointer: { x: 2, y: 0 } })).toBe("None");
    expect(at({ box: { x: 0, y: 0, width: 1e9, height: 1 } })).toBe("None");
    expect(decodeRequest({ stream: "page", at: null })._tag).toBe("Some");
  });
});
