import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  newlyWaiting,
  waitingAgentBoard,
  waitingAgentsOf,
  waitingTitle,
} from "./agentWaiting.logic";

const own = EnvironmentId.make("own");
const keyOf = (environmentId: string, threadId: string) => `${environmentId}:${threadId}`;
const thread = (
  id: string,
  request: {
    readonly kind: "command" | "user_input" | "auth_refresh" | "dynamic_tool_call" | "file-change";
    readonly at: number;
    readonly blocking?: boolean;
  } | null,
  archived = false,
) => ({
  id: ThreadId.make(id),
  title: `Agent ${id}`,
  archivedAt: archived ? DateTime.makeUnsafe(0) : null,
  pendingRuntimeRequest:
    request === null
      ? null
      : {
          id: RuntimeRequestId.make(`request-${id}`),
          kind: request.kind,
          createdAt: DateTime.makeUnsafe(request.at),
          ...(request.blocking === undefined ? {} : { blocking: request.blocking }),
        },
});

describe("waitingAgentsOf", () => {
  it("lists the agents stopped on their person, oldest first, and what each wants", () => {
    const waiting = waitingAgentsOf(
      [
        {
          environmentId: own,
          threads: [
            thread("idle", null),
            thread("late", { kind: "file-change", at: 2_000 }),
            thread("early", { kind: "command", at: 1_000 }),
            thread("asks", { kind: "user_input", at: 3_000 }),
          ],
        },
      ],
      keyOf,
    );
    expect(waiting.map((agent) => [agent.threadId, agent.wants])).toEqual([
      ["early", "command"],
      ["late", "file-change"],
      ["asks", "question"],
    ]);
  });

  it("leaves out what does not stop the agent or is not the person's to answer", () => {
    const waiting = waitingAgentsOf(
      [
        {
          environmentId: own,
          threads: [
            thread("async", { kind: "user_input", at: 1, blocking: false }),
            thread("sign-in", { kind: "auth_refresh", at: 1 }),
            thread("tool", { kind: "dynamic_tool_call", at: 1 }),
            thread("archived", { kind: "command", at: 1 }, true),
          ],
        },
      ],
      keyOf,
    );
    expect(waiting).toEqual([]);
  });
});

describe("newlyWaiting", () => {
  it("announces each request once, and a new request from the same agent again", () => {
    const first = waitingAgentsOf(
      [{ environmentId: own, threads: [thread("a", { kind: "command", at: 1 })] }],
      keyOf,
    );
    const once = newlyWaiting(new Set(), first);
    expect(once.fresh).toHaveLength(1);
    expect(newlyWaiting(once.seen, first).fresh).toEqual([]);
    const again = first.map((agent) => ({ ...agent, requestId: "request-a-2" }));
    expect(newlyWaiting(once.seen, again).fresh).toHaveLength(1);
  });
});

describe("waitingTitle", () => {
  it("names the tab only while something waits", () => {
    expect(waitingTitle(0)).toBeNull();
    expect(waitingTitle(1)).toBe("Needs you");
    expect(waitingTitle(3)).toBe("Needs you (3)");
  });
});

describe("waitingAgentBoard", () => {
  const board = (id: string, boxes: ReadonlyArray<string>, archived = false) => ({
    id: ThreadId.make(id),
    archivedAt: archived ? DateTime.makeUnsafe(0) : null,
    hasRoomBoard: true,
    boardBoxThreadIds: boxes.map((box) => ThreadId.make(box)),
  });
  it("finds the board whose box runs the agent, or the agent's own board", () => {
    const threads = [
      board("old", ["box"], true),
      board("room", ["box"]),
      { ...board("box", []), hasRoomBoard: false },
    ];
    expect(waitingAgentBoard(threads, ThreadId.make("box"))).toBe("room");
    expect(waitingAgentBoard(threads, ThreadId.make("room"))).toBe("room");
    expect(waitingAgentBoard(threads, ThreadId.make("elsewhere"))).toBeNull();
  });
});
