import { describe, expect, it } from "vite-plus/test";

import { slidePlayMessage, slidePlayOf, slideTriggerSet } from "./slidePlay.logic";

const page = (children: string) =>
  `<!doctype html><html><head><meta name="tinkjam" content="slide"></head><body><section>\n${children}\n</section></body></html>`;

describe("slideTriggerSet", () => {
  it("names the element and what it acts on, and writes its actions", () => {
    const body = page(
      '<button style="left:0">Go</button>\n<p data-tj-name="Answer">42</p>\n<p data-tj-id="keep01">Kept</p>',
    );
    const edit = slideTriggerSet(body, 0, {
      groups: [
        [{ do: "show", id: "@1", effect: "rise" }],
        [{ do: "hide", id: "keep01", effect: "fade" }],
      ],
    });
    if (!edit.ok) throw new Error(edit.reason);
    const listed = slidePlayOf(edit.body);
    expect(listed).toHaveLength(1);
    const button = listed[0];
    expect(button?.index).toBe(0);
    const ids = edit.ids;
    expect(ids[1]).toMatch(/^[a-z0-9]{8}$/);
    expect(button?.groups).toEqual([
      [{ do: "show", id: ids[1], effect: "rise" }],
      [{ do: "hide", id: "keep01", effect: "fade" }],
    ]);
    expect(button?.id).toBe(ids[0]);
    // Only attributes changed: the rest of the page is as it was.
    expect(edit.body.replace(/ data-tj-[a-z-]+="[^"]*"/g, "")).toBe(
      body.replace(/ data-tj-id="keep01"/, "").replace(/ data-tj-name="Answer"/, ""),
    );

    const after = slideTriggerSet(edit.body, 2, {
      on: { after: ids[0]! },
      groups: [[{ do: "next" }]],
    });
    if (!after.ok) throw new Error(after.reason);
    expect(slidePlayOf(after.body).find((one) => one.index === 2)?.on).toEqual({ after: ids[0] });

    const cleared = slideTriggerSet(after.body, 0, { groups: [] });
    if (!cleared.ok) throw new Error(cleared.reason);
    expect(slidePlayOf(cleared.body).map((one) => one.index)).toEqual([2]);
  });

  it("makes an element draggable or a drop zone, and back", () => {
    const body = page('<div style="left:0">Note</div>');
    const on = slideTriggerSet(body, 0, { drag: true, zone: true });
    if (!on.ok) throw new Error(on.reason);
    expect(slidePlayOf(on.body)[0]).toMatchObject({ piece: "drag", zone: true });
    const off = slideTriggerSet(on.body, 0, { drag: false, zone: false });
    if (!off.ok) throw new Error(off.reason);
    expect(slidePlayOf(off.body)).toEqual([]);
    expect(slideTriggerSet(body, 5, { drag: true })).toEqual({ ok: false, reason: "no-element" });
  });

  it("keeps only a link that is safe to open", () => {
    const body = page('<button style="left:0" data-tj-do="link">Site</button>');
    const bad = slideTriggerSet(body, 0, { href: "javascript:alert(1)" });
    if (!bad.ok) throw new Error(bad.reason);
    expect(slidePlayOf(bad.body)[0]?.href).toBeNull();
    const good = slideTriggerSet(body, 0, { href: "https://tinkjam.com" });
    if (!good.ok) throw new Error(good.reason);
    expect(slidePlayOf(good.body)[0]?.href).toBe("https://tinkjam.com/");
  });
});

describe("slidePlayMessage", () => {
  it("reads only our own state messages, every pair checked", () => {
    const source = "tinkjam-slide-play";
    expect(slidePlayMessage({ source, type: "state", state: [["ab12cd", "1"]] })).toEqual({
      state: [["ab12cd", "1"]],
    });
    expect(slidePlayMessage({ source, type: "state", state: [["ab12cd", "<b>"]] })).toBeNull();
    expect(slidePlayMessage({ source: "other", type: "state", state: [] })).toBeNull();
    expect(slidePlayMessage({ source, type: "run", id: "ab12cd" })).toBeNull();
  });
});
