import { describe, expect, it } from "vite-plus/test";

import { boardsHoldingChat, chatFilesChanged, shortFilePath } from "./simpleChatPanel.logic";

const file = (path: string, additions: number, deletions: number) => ({
  path,
  kind: "modified",
  additions,
  deletions,
});

describe("chatFilesChanged", () => {
  it("adds a file's lines across steps, newest change first, and skips steps without a result", () => {
    const changed = chatFilesChanged([
      { status: "ready" as const, files: [file("src/a.ts", 2, 1), file("src/b.ts", 5, 0)] },
      { status: "missing" as const, files: [file("src/c.ts", 9, 9)] },
      { status: "ready" as const, files: [file("src/a.ts", 1, 3)] },
    ]);
    expect(changed.files).toEqual([
      { path: "src/a.ts", additions: 3, deletions: 4 },
      { path: "src/b.ts", additions: 5, deletions: 0 },
    ]);
    expect(changed.count).toBe(2);
  });

  it("counts the files a step changed but did not list", () => {
    const changed = chatFilesChanged([
      {
        status: "ready" as const,
        files: [file("a.ts", 1, 0)],
        filesTotal: { count: 40, additions: 90, deletions: 10 },
      },
    ]);
    expect(changed.count).toBe(40);
  });
});

describe("shortFilePath", () => {
  it("keeps the name and the folder it sits in", () => {
    expect(shortFilePath("apps/web/src/checkout/labels.ts")).toBe("checkout/labels.ts");
    expect(shortFilePath("C:\\work\\PayButton.tsx")).toBe("work/PayButton.tsx");
    expect(shortFilePath("README.md")).toBe("README.md");
  });
});

describe("boardsHoldingChat", () => {
  it("names the boards on the same computer with the chat in an agent box", () => {
    const threads = [
      { environmentId: "e1", id: "board", title: "Checkout", boardBoxThreadIds: ["chat"] },
      { environmentId: "e2", id: "other", title: "Elsewhere", boardBoxThreadIds: ["chat"] },
      { environmentId: "e1", id: "plain", title: "No boxes" },
      { environmentId: "e1", id: "chat", title: "The chat", boardBoxThreadIds: ["chat"] },
    ];
    expect(
      boardsHoldingChat({ environmentId: "e1", threadId: "chat" }, threads).map((b) => b.id),
    ).toEqual(["board"]);
  });
});
