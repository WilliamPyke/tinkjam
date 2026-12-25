import { expect, it } from "vite-plus/test";

import { restyleBoardText } from "./boardShape.logic";

it("scales text width with the font and keeps bold changes at the same width", () => {
  const note = { textStyle: { size: "medium" as const } };
  const larger = restyleBoardText(note, { size: "huge" });
  expect(larger.size?.w).toBe(640);
  expect(restyleBoardText(larger, { size: "medium" }).size?.w).toBe(240);
  expect(restyleBoardText(larger, { size: "huge", bold: true }).size).toBe(larger.size);
  expect(restyleBoardText({ ...note, size: { w: 900, h: 200 } }, { size: "huge" }).size).toEqual({
    w: 1200,
    h: 120,
  });
  expect(restyleBoardText({ ...note, size: { w: 120, h: 120 } }, { size: "small" }).size?.w).toBe(
    120,
  );
});
