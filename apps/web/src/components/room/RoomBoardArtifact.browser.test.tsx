import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page as browser, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import "../../index.css";

import { boardMarkSelectorOf } from "./boardMark.logic";
import { RoomArtifactBody, RoomArtifactLive } from "./RoomBoardArtifact";

const written = (body: string) => ({
  body,
  turnId: "turn-1",
  updatedAt: "2026-11-12T10:00:00.000Z",
});

describe("RoomArtifactBody", () => {
  it("shows a whole HTML page in a frame that may run scripts and nothing more", async () => {
    const page = "<!doctype html><html><body><h1>Pricing mockup</h1></body></html>";
    await using screen = await render(<RoomArtifactBody artifact={written(page)} />);
    const frame = screen.container.querySelector("iframe");
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame?.getAttribute("srcdoc")?.startsWith(page)).toBe(true);
  });

  it("leaves the wheel and the pointer to the board until its content is clicked", async () => {
    const page = "<!doctype html><html><body><h1>Pricing mockup</h1></body></html>";
    await using screen = await render(<RoomArtifactBody artifact={written(page)} />);
    const cover = () => screen.container.querySelector("[data-board-embed-cover]");
    const frame = () => screen.container.querySelector("iframe");
    expect(cover()?.textContent).toBe("Click to interact");
    expect(getComputedStyle(frame()!).pointerEvents).toBe("none");
    await screen.rerender(<RoomArtifactBody artifact={written(page)} active />);
    expect(cover()).toBeNull();
    expect(getComputedStyle(frame()!).pointerEvents).toBe("auto");
    // Text lies under the same cover, outside what the board reads as scrolling on its own.
    await screen.rerender(<RoomArtifactBody artifact={written("# Plan\n\nShip it.")} />);
    expect(cover()?.textContent).toBe("Click to scroll");
    expect(cover()?.closest("[data-board-scroll]")).toBeNull();
    await screen.rerender(<RoomArtifactBody artifact={written("# Plan\n\nShip it.")} active />);
    expect(cover()).toBeNull();
  });

  it("turns a click in a marked-up page into a pick, and what is typed into a mark", async () => {
    const onAdd = vi.fn();
    // The page clicks its own button once, the first time it is told it is marked up, as a person
    // would. Adding the mark tells the page again, and a second click would open the field again.
    const page = `<!doctype html><html><body><section class="hero"><button id="cta" onclick="document.title='pressed'">Get a quote</button></section><script>let clicked = false; addEventListener("message", (event) => { if (clicked || !event.data || event.data.type !== "mode") return; clicked = true; setTimeout(() => document.getElementById("cta").click()); });</script></body></html>`;
    await using screen = await render(
      <div style={{ display: "flex", flexDirection: "column", width: 400, height: 300 }}>
        <RoomArtifactBody
          artifact={written(page)}
          marking={{ pins: [], onAdd, onStop: () => {} }}
        />
      </div>,
    );
    expect(screen.container.querySelector("[data-board-embed-cover]")).toBeNull();
    const field = screen.getByLabelText("What should change here?");
    await userEvent.type(field, "Make it bigger{Enter}");
    expect(onAdd).toHaveBeenCalledWith(
      { selector: "#cta", tag: "button", text: "Get a quote" },
      "Make it bigger",
    );
    await expect.element(field).not.toBeInTheDocument();
  });

  it("offers the board's own menu for a link right-clicked in a page, and a spot to start at", async () => {
    const onOpenBeside = vi.fn();
    using opened = vi.spyOn(window, "open").mockReturnValue(null);
    // The page right-clicks its own link once the board has told it `after`, as a person would,
    // and names the link after whether our script had scrolled it by then.
    const page = (href: string, after: string) =>
      `<!doctype html><html><body><a id="go" href="${href}">Our menu</a><p id="far" style="margin-top:3000px">Far</p><script>addEventListener("message", (event) => { if (event.data && event.data.type === "${after}") setTimeout(() => { const go = document.getElementById("go"); if (scrollY > 0) go.textContent = "Scrolled"; go.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 10 })); }); });</script></body></html>`;
    await using screen = await render(
      <div style={{ display: "flex", flexDirection: "column", width: 400, height: 300 }}>
        <RoomArtifactBody
          artifact={written(page("menu.html", "scroll"))}
          active
          links={{ onOpenBeside, spot: "far" }}
        />
      </div>,
    );
    await userEvent.click(browser.getByRole("menuitem", { name: "Open beside this page" }));
    expect(onOpenBeside).toHaveBeenCalledWith({
      kind: "page",
      name: "Scrolled",
      copy: "menu.html",
    });
    // Someone who may only look gets no way to add a card; another site still opens in a tab.
    await screen.rerender(
      <div style={{ display: "flex", flexDirection: "column", width: 400, height: 300 }}>
        <RoomArtifactBody artifact={written(page("https://roofs.example/quote", "mode"))} active />
      </div>,
    );
    await userEvent.click(browser.getByRole("menuitem", { name: "Open in a new tab" }));
    expect(opened).toHaveBeenCalledWith(
      "https://roofs.example/quote",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("offers a download link's menu instead of letting the sandbox swallow its click", async () => {
    using opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = `<!doctype html><html><body><a id="download" href="https://roofs.example/price-list.pdf" download>Price list</a><script>addEventListener("message", (event) => { if (event.data && event.data.type === "mode") setTimeout(() => document.getElementById("download").click()); });</script></body></html>`;
    await using _screen = await render(
      <div style={{ display: "flex", flexDirection: "column", width: 400, height: 300 }}>
        <RoomArtifactBody artifact={written(page)} active />
      </div>,
    );
    await userEvent.click(browser.getByRole("menuitem", { name: "Open in a new tab" }));
    expect(opened).toHaveBeenCalledWith(
      "https://roofs.example/price-list.pdf",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("shows a page still being written as its source, never running it in a frame", async () => {
    const page = "<!doctype html><html><body><h1>Pricing mockup</h1></body></html>";
    await using screen = await render(
      <RoomArtifactBody artifact={written(page)} draft="<!doctype html><html><body><scr" />,
    );
    await expect.element(screen.getByLabelText("Page being written")).toBeVisible();
    expect(screen.container.querySelector("iframe")).toBeNull();
  });

  it("shows markdown as text, with no frame", async () => {
    await using screen = await render(
      <RoomArtifactBody artifact={written("# Release plan\n\nShip the board on Friday.")} />,
    );
    await expect.element(screen.getByText("Ship the board on Friday.")).toBeVisible();
    expect(screen.container.querySelector("iframe")).toBeNull();
  });
});

// As on its card, selected: the page's actions float above it.
const onCard = (node: ReactNode) => (
  <div data-board-selected="" className="group/item relative mt-24 flex h-80 w-96 flex-col">
    {node}
  </div>
);

describe("RoomArtifactLive", () => {
  it("opens an empty page for writing with the field focused", async () => {
    const onWrite = vi.fn().mockResolvedValue(true);
    await using screen = await render(
      onCard(
        <RoomArtifactLive
          noteId="art"
          artifact={undefined}
          author={undefined}
          writingFallback={null}
          boxName={() => "Agent"}
          onRestore={undefined}
          onWrite={onWrite}
          people={{ guests: [], viewer: null, ownerName: "Sam" }}
        />,
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Write it yourself" }));
    const field = screen.getByRole("textbox", { name: "Page text" });
    await expect.element(field).toBeVisible();
    await expect.element(field).toHaveFocus();
    await userEvent.type(field, "A page written by hand");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await vi.waitFor(() => expect(onWrite).toHaveBeenCalledWith("A page written by hand"));
  });

  it("saves or drops what was written with visible buttons", async () => {
    const onWrite = vi.fn().mockResolvedValue(true);
    await using screen = await render(
      onCard(
        <RoomArtifactLive
          noteId="art"
          artifact={undefined}
          author={undefined}
          writingFallback={null}
          boxName={() => "Agent"}
          onRestore={undefined}
          onWrite={onWrite}
          people={{ guests: [], viewer: null, ownerName: "Sam" }}
        />,
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Write it yourself" }));
    const field = screen.getByRole("textbox", { name: "Page text" });
    await userEvent.type(field, "A draft to drop");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onWrite).not.toHaveBeenCalled();
    await expect.element(field).not.toBeInTheDocument();

    // A touch browser may blur the field when Cancel is pressed, before its click.
    await userEvent.click(screen.getByRole("button", { name: "Write it yourself" }));
    await userEvent.type(field, "Another draft to drop");
    screen
      .getByRole("button", { name: "Cancel" })
      .element()
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    (field.element() as HTMLTextAreaElement).blur();
    expect(onWrite).not.toHaveBeenCalled();
    await expect.element(field).not.toBeInTheDocument();

    // Tabbing to Cancel does not save on the way.
    await userEvent.click(screen.getByRole("button", { name: "Write it yourself" }));
    await userEvent.type(field, "A draft to tab away from");
    await userEvent.tab();
    await expect.element(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onWrite).not.toHaveBeenCalled();
    await expect.element(field).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Write it yourself" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Page text" }), "A page to keep");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(onWrite).toHaveBeenCalledWith("A page to keep"));
  });

  it("keeps Done in sight while a page's code is edited, laid out to read, and saves nothing unchanged", async () => {
    const onWrite = vi.fn().mockResolvedValue(true);
    const squeezed = `<!doctype html><html><head><title>Roofs</title></head><body><main><h1>Roofs done right</h1><p>Tiles, slate and flat roofs, fixed the same week.</p><p>Call us for a quote, or ask for a visit any weekday morning.</p><p>We clear up after.</p></main></body></html>`;
    await using screen = await render(
      onCard(
        <RoomArtifactLive
          noteId="art"
          artifact={{ body: squeezed, turnId: "t", updatedAt: "2026-12-10T00:00:00.000Z" }}
          author={undefined}
          writingFallback={null}
          boxName={() => "Agent"}
          onRestore={undefined}
          onWrite={onWrite}
          people={{ guests: [], viewer: null, ownerName: "Sam" }}
        />,
      ),
    );
    // With a mouse, a page's bar shows while the pointer is over its card, selected or not.
    const card = screen.container.querySelector("[data-board-selected]");
    if (card === null) throw new Error("The card was not drawn");
    await userEvent.hover(card);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const field = screen.getByRole("textbox", { name: "Page text" });
    await expect.element(field).toHaveValue(expect.stringContaining("\n    <main>\n      <h1>"));
    const done = screen.getByRole("button", { name: "Done" });
    await expect.element(done).toBeVisible();
    await userEvent.click(done);
    await expect.element(field).not.toBeInTheDocument();
    expect(onWrite).not.toHaveBeenCalled();
    await expect.element(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("keeps what was typed when saving does not take, and can save it again", async () => {
    const onWrite = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await using screen = await render(
      onCard(
        <RoomArtifactLive
          noteId="art"
          artifact={undefined}
          author={undefined}
          writingFallback={null}
          boxName={() => "Agent"}
          onRestore={undefined}
          onWrite={onWrite}
          people={{ guests: [], viewer: null, ownerName: "Sam" }}
        />,
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Write it yourself" }));
    const field = screen.getByRole("textbox", { name: "Page text" });
    await userEvent.type(field, "A newer page");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await vi.waitFor(() => expect(onWrite).toHaveBeenCalledWith("A newer page"));
    await expect.element(field).toBeInTheDocument();
    await expect.element(field).toHaveValue("A newer page");

    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await vi.waitFor(() => expect(onWrite).toHaveBeenCalledTimes(2));
    await expect.element(field).not.toBeInTheDocument();
  });
});

describe("boardMarkSelectorOf", () => {
  it("finds each element again with a short selector, by id, class or place", async () => {
    await using screen = await render(<main />);
    // As markup, like the page an agent writes: its classes are the page's own, not the app's.
    screen.container.querySelector("main")!.innerHTML = `
      <section class="hero">
        <h2>Roofs done right</h2>
        <a class="cta primary x9_generated-name-that-is-far-too-long-to-keep">Get a quote</a>
        <a class="cta">Call us</a>
      </section>
      <ul><li>Tiles</li><li><span>Slate</span></li></ul>
      <button id="send:now">Send</button>
      <p id="twice">One</p>
      <p id="twice">Two</p>`;
    const all = [...screen.container.querySelectorAll("main, main *")];
    for (const element of all) {
      const selector = boardMarkSelectorOf(element);
      expect(document.querySelectorAll(selector), selector).toHaveLength(1);
      expect(document.querySelector(selector)).toBe(element);
    }
    const selectorOf = (text: string) =>
      boardMarkSelectorOf(all.find((element) => element.textContent === text)!);
    expect(selectorOf("Send")).toBe("#send\\:now");
    expect(selectorOf("Call us")).toBe("a.cta:nth-of-type(2)");
    expect(selectorOf("Get a quote")).toBe("a.cta.primary");
  });
});
