import {
  guestEnvironmentId,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  chatTimeLabel,
  hasUnlistedChats,
  newChatProjectRef,
  privateChats,
} from "./privateChats.logic";

const computer = EnvironmentId.make("computer");
const otherComputer = EnvironmentId.make("other-computer");
const projectA = ProjectId.make("project-a");
const projectB = ProjectId.make("project-b");

function chat(
  id: string,
  fields: Partial<{
    environmentId: EnvironmentId;
    projectId: ProjectId;
    archivedAt: string;
    at: string;
    relationshipToParent: "fork" | "subagent";
    sideChat: boolean;
    delegated: boolean;
    guestShared: boolean;
    hasRoomBoard: boolean;
    roomLinked: boolean | undefined;
    boxes: string[];
  }> = {},
) {
  const threadId = ThreadId.make(id);
  return {
    environmentId: fields.environmentId ?? computer,
    id: threadId,
    projectId: fields.projectId ?? projectA,
    archivedAt: fields.archivedAt ?? null,
    deletedAt: null,
    lineage: {
      parentThreadId: fields.relationshipToParent === undefined ? null : ThreadId.make("parent"),
      relationshipToParent: fields.relationshipToParent ?? null,
      rootThreadId: threadId,
      ...(fields.sideChat === undefined ? {} : { sideChat: fields.sideChat }),
    },
    delegatedFrom:
      fields.delegated === true
        ? { environmentId: otherComputer, threadId: ThreadId.make("asker"), title: "Asker" }
        : null,
    ...(fields.guestShared === undefined ? {} : { guestShared: fields.guestShared }),
    ...(fields.hasRoomBoard === undefined ? {} : { hasRoomBoard: fields.hasRoomBoard }),
    ...(!("roomLinked" in fields)
      ? { roomLinked: false }
      : fields.roomLinked === undefined
        ? {}
        : { roomLinked: fields.roomLinked }),
    ...(fields.boxes === undefined
      ? {}
      : { boardBoxThreadIds: fields.boxes.map((box) => ThreadId.make(box)) }),
    latestUserMessageAt: fields.at ?? null,
    latestRun: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("privateChats", () => {
  it("lists the person's own chats newest first, leaving out boards and their agents", () => {
    const listed = privateChats(
      [
        chat("older", { at: "2026-12-02T00:00:00.000Z" }),
        chat("newer", { at: "2026-12-05T00:00:00.000Z" }),
        chat("archived", { archivedAt: "2026-12-03T00:00:00.000Z" }),
        chat("board", { hasRoomBoard: true, boxes: ["box"] }),
        chat("box"),
        chat("shared", { guestShared: true }),
        chat("on-their-board", { roomLinked: true }),
        chat("older-computer", { roomLinked: undefined }),
        chat("subagent", { relationshipToParent: "subagent" }),
        chat("side", { sideChat: true }),
        chat("delegated", { delegated: true }),
        chat("their-share", { environmentId: guestEnvironmentId("share") }),
        chat("fork", { relationshipToParent: "fork", at: "2026-12-04T00:00:00.000Z" }),
        chat("run-elsewhere"),
      ],
      new Set([threadKey(scopeThreadRef(computer, ThreadId.make("run-elsewhere")))]),
    );
    expect(listed.map((thread) => thread.id)).toEqual(["newer", "fork", "older"]);
  });
});

describe("newChatProjectRef", () => {
  const projects = [
    { environmentId: computer, id: projectA, archivedAt: null },
    { environmentId: computer, id: projectB, archivedAt: null },
  ];

  it("starts in the open chat's folder, then the newest chat's", () => {
    const chats = [chat("new", { projectId: projectB }), chat("old", { projectId: projectA })];
    expect(
      newChatProjectRef({
        openThread: scopeThreadRef(computer, ThreadId.make("old")),
        openDraftProject: null,
        chats,
        projects,
      }),
    ).toEqual(scopeProjectRef(computer, projectA));
    // A board on screen is not a chat, so it does not choose the folder.
    expect(
      newChatProjectRef({
        openThread: scopeThreadRef(computer, ThreadId.make("a-board")),
        openDraftProject: null,
        chats,
        projects,
      }),
    ).toEqual(scopeProjectRef(computer, projectB));
  });

  it("skips archived and shared folders, and asks when several are left with no chat to go by", () => {
    const archivedB = [projects[0]!, { ...projects[1]!, archivedAt: "2026-12-01T00:00:00.000Z" }];
    expect(
      newChatProjectRef({
        openThread: null,
        openDraftProject: null,
        chats: [chat("in-b", { projectId: projectB })],
        projects: archivedB,
      }),
    ).toEqual(scopeProjectRef(computer, projectA));
    expect(
      newChatProjectRef({
        openThread: null,
        openDraftProject: null,
        chats: [],
        projects: [
          projects[0]!,
          { environmentId: guestEnvironmentId("share"), id: projectB, archivedAt: null },
        ],
      }),
    ).toEqual(scopeProjectRef(computer, projectA));
    expect(
      newChatProjectRef({ openThread: null, openDraftProject: null, chats: [], projects }),
    ).toBeNull();
  });
});

describe("hasUnlistedChats", () => {
  it("is true only while one of the person's computers leaves board threads unmarked", () => {
    expect(hasUnlistedChats([chat("new")])).toBe(false);
    expect(hasUnlistedChats([chat("new"), chat("old", { roomLinked: undefined })])).toBe(true);
    expect(
      hasUnlistedChats([
        chat("old", { roomLinked: undefined, environmentId: guestEnvironmentId("share") }),
      ]),
    ).toBe(false);
  });
});

describe("chatTimeLabel", () => {
  it("says minutes and hours within a day, the weekday within a week, then the date", () => {
    const now = new Date(2026, 11, 8, 12, 0).getTime();
    const at = (date: Date) => chatTimeLabel(date.toISOString(), now);
    expect(at(new Date(2026, 11, 8, 11, 59, 40))).toBe("now");
    expect(at(new Date(2026, 11, 8, 11, 58))).toBe("2m");
    expect(at(new Date(2026, 11, 8, 9, 30))).toBe("2h");
    expect(at(new Date(2026, 11, 6, 9, 0))).toBe("Sun");
    expect(at(new Date(2026, 10, 19, 9, 0))).toBe("19 Nov");
    expect(chatTimeLabel("not a date", now)).toBe("");
  });
});
