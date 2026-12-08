import { guestEnvironmentId } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  agentWaitOf,
  boardsWithWaitingAgents,
  ownBoardKey,
  waitingAgents,
} from "./waitingAgents.logic";

const computer = EnvironmentId.make("computer");

const agent = (
  fields: Partial<{
    id: string;
    boxes: string[];
    environmentId: EnvironmentId;
    archivedAt: string;
    approvals: boolean;
    input: boolean;
    subagent: "approval" | "user_input";
  }> = {},
) => ({
  environmentId: fields.environmentId ?? computer,
  id: ThreadId.make(fields.id ?? "agent"),
  ...(fields.boxes === undefined
    ? {}
    : { boardBoxThreadIds: fields.boxes.map((box) => ThreadId.make(box)) }),
  archivedAt: fields.archivedAt ?? null,
  hasPendingApprovals: fields.approvals ?? false,
  hasPendingUserInput: fields.input ?? false,
  pendingSubagentRequest: fields.subagent ?? null,
});

describe("waitingAgents", () => {
  it("lists the person's own agents that stopped to ask, and says what each needs", () => {
    const approval = agent({ approvals: true });
    const answer = agent({ input: true });
    const subagent = agent({ subagent: "approval" });
    const waiting = waitingAgents([approval, agent(), answer, subagent]);
    expect(waiting).toEqual([approval, answer, subagent]);
    expect(waiting.map(agentWaitOf)).toEqual(["approval", "answer", "approval"]);
  });

  it("leaves out archived chats and agents on someone else's board", () => {
    expect(
      waitingAgents([
        agent({ approvals: true, archivedAt: "2026-12-01T00:00:00.000Z" }),
        agent({ approvals: true, environmentId: guestEnvironmentId("share") }),
      ]),
    ).toEqual([]);
  });

  it("names the boards where an agent in one of their boxes waits", () => {
    expect(
      boardsWithWaitingAgents([
        agent({ id: "board", boxes: ["box"] }),
        agent({ id: "box", approvals: true }),
        agent({ id: "quiet-board", boxes: ["quiet-box"] }),
        agent({ id: "quiet-box" }),
        agent({ id: "chat", input: true }),
      ]),
    ).toEqual(new Set([ownBoardKey(computer, "board")]));
  });
});
