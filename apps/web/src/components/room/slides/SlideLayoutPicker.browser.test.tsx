import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import "../../../index.css";

import { SlideLayoutPicker } from "./SlideLayoutPicker";
import { SLIDE_LAYOUTS } from "./slideLayouts";
import { slideThemeOf } from "./slideTheme.logic";

describe("SlideLayoutPicker", () => {
  it("picks a layout with the keyboard, in the deck's theme", async () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    // Three layouts to a row, as in a laptop-wide editor.
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1440, 900);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    await using screen = await render(
      <SlideLayoutPicker themeId="night" onPick={onPick} onClose={onClose} />,
    );
    await expect.element(screen.getByRole("button", { name: "Title", exact: true })).toHaveFocus();

    await userEvent.keyboard("{ArrowRight}");
    await expect.element(screen.getByRole("button", { name: "Title with picture" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(screen.getByRole("button", { name: "Blank" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(screen.getByRole("button", { name: "Title and body" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(onPick).toHaveBeenCalledTimes(1);
    const body = onPick.mock.calls[0]![0] as string;
    expect(body).toBe(
      SLIDE_LAYOUTS.find((layout) => layout.id === "title-body")!.make("night", "plain"),
    );
    const doc = new DOMParser().parseFromString(body, "text/html");
    expect(doc.querySelector('meta[name="tinkjam"]')?.getAttribute("content")).toBe("slide");
    expect(doc.querySelectorAll("section")).toHaveLength(1);
    expect(slideThemeOf(body)).toBe("night");

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
