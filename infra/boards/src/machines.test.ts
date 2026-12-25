import {
  GUEST_HANDOFF_TTL_MS,
  GUEST_TURN_LIMIT,
  GUEST_TURN_PROMPT_MAX_LENGTH,
  GUEST_TURN_REPLY_MAX_LENGTH,
  GuestId,
  GuestShareId,
  isRoomBoardNoteTextCompact,
  ROOM_ARTIFACT_MAX_LENGTH,
  ROOM_BOARD_AGENT_KEPT_MAX_LENGTH,
  ROOM_BOARD_AGENT_TURNS_MAX,
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_EDGES,
  RoomBoardAgentView,
  ROOM_BOARD_AGENT_TURN_MAX_CARDS,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  ROOM_BOARD_MAX_REPLIES,
  ROOM_BOARD_MAX_SLIDES,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  ROOM_BOARD_REMOVED_MAX,
  SharedThreadExport,
  ThreadId,
  type GuestTurnRequest,
  type RoomBoardAgentTurn,
  type RoomBoardChange,
  type RoomBoardNote,
} from "@t3tools/contracts";
import {
  ROOM_AGENT_UNDO_DECK_WHOLE,
  roomBoardAgentKeptLength,
  roomBoardUsage,
} from "@t3tools/shared/roomBoard";
import { roomSlidePageHash } from "@t3tools/shared/roomSlides";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { assert, describe, expect, it } from "vite-plus/test";

import {
  EMPTY_AGENTS,
  agentsEvent,
  artifactFor,
  boardFor,
  changeBoardAsAgent,
  exportFor,
  machineGuestOf,
  postTurn,
  updatesFor,
  withActivity,
  withHandoff,
  withTurnPosted,
} from "./machines.ts";
import {
  ROOM_CHUNK_CHARS,
  ROOM_MAX_CHUNKS,
  storageBatches,
  changeBoard,
  createRoom,
  guestBySession,
  joinRoom,
  roomChunks,
  roomOfChunks,
  viewFor,
  type CloudRoom,
} from "./room.ts";

const NOW = "2026-11-16T10:00:00.000Z";
const NOW_MS = Date.parse(NOW);
const decodeExport = Schema.decodeUnknownSync(SharedThreadExport);
const decodeBoardView = Schema.decodeSync(RoomBoardAgentView);
const ada = GuestId.make("guest-ada");
const grace = GuestId.make("guest-grace");

const twoPeople = (): CloudRoom => {
  const room = createRoom({
    shareId: GuestShareId.make("share-one-0000"),
    threadId: ThreadId.make("board-share-one-0000"),
    title: "Launch",
    inviteHash: "invite-hash",
    maker: { id: ada, name: "Ada", sessionHash: "ada-session" },
    now: NOW,
  });
  return Result.getOrThrow(
    joinRoom(room, {
      id: grace,
      name: "Grace",
      sessionHash: "grace-session",
      inviteHash: "invite-hash",
      now: NOW,
    }),
  );
};

const change = (room: CloudRoom, by: GuestId, board: RoomBoardChange) =>
  Result.getOrThrow(changeBoard(room, by, board, NOW));

const withBox = (room: CloudRoom, by: GuestId, boxId: string) =>
  change(room, by, { type: "note.put", noteId: boxId, text: "My box", x: 0, y: 0, kind: "thread" });

/** The person's machine joined: a handoff, then the export, as `SharedThreadJoin` reads it. */
function joinMachine(room: CloudRoom, guestId: GuestId, name: string) {
  const handed = withHandoff(room, guestId, `${name}-handoff`, NOW_MS);
  const exported = Result.getOrThrow(
    exportFor(handed, {
      handoffHash: `${name}-handoff`,
      roomToken: `share-one-0000.${name}-room`,
      roomHash: `${name}-room`,
      session: `share-one-0000.${name}-machine-session`,
      sessionHash: `${name}-machine-session`,
      now: NOW_MS,
    }),
  );
  return exported;
}

const turn = (id: string, extra: Partial<GuestTurnRequest> = {}): GuestTurnRequest => ({
  id,
  prompt: "Plan the launch",
  reply: "Here is the plan.",
  ...extra,
});

describe("a person's own machine on a cloud board", () => {
  it("lets people and their agents fill the cloud board, with a bounded read for Sync", () => {
    let room = withBox(twoPeople(), ada, "box-ada");
    for (let i = 1; i < ROOM_CLOUD_BOARD_MAX_NOTES - 1; i++) {
      room = change(room, ada, { type: "note.put", noteId: `n-${i}`, text: "", x: 0, y: 0 });
    }
    const add = (on: CloudRoom, id: string) =>
      Result.getOrThrow(
        changeBoardAsAgent(
          on,
          ada,
          {
            boxId: "box-ada",
            turnId: "run-1",
            change: { add: { cards: [{ text: "Another card" }] } },
          },
          NOW,
          () => id,
        ),
      );
    const filled = add(room, "last");
    expect(filled.result).toMatchObject({ done: ["last"], refused: [] });
    expect(filled.room.board?.notes).toHaveLength(ROOM_CLOUD_BOARD_MAX_NOTES);
    expect(add(filled.room, "over").result.refused).toHaveLength(1);
    expect(
      changeBoard(
        filled.room,
        ada,
        { type: "note.put", noteId: "over", text: "", x: 0, y: 0 },
        NOW,
      ),
    ).toMatchObject(Result.fail({ reason: "board_full" }));

    const undone = change(filled.room, ada, {
      type: "agent-turn.undo",
      turnId: "run-1",
      undone: true,
    });
    expect(undone.board?.notes).toHaveLength(ROOM_CLOUD_BOARD_MAX_NOTES - 1);
    const redone = change(undone, ada, { type: "agent-turn.undo", turnId: "run-1", undone: false });
    expect(redone.board?.notes).toHaveLength(ROOM_CLOUD_BOARD_MAX_NOTES);

    const view = decodeBoardView(Result.getOrThrow(boardFor(filled.room, ada, "box-ada")));
    expect(view.cards).toHaveLength(100);
    expect(view.cards.some(({ id }) => id === "box-ada")).toBe(true);
    expect(view.omitted?.cards).toBe(ROOM_CLOUD_BOARD_MAX_NOTES - 100);
  });

  it("joins by handoff and export, and its box shows its turn", () => {
    const { room, export: exported } = joinMachine(twoPeople(), ada, "ada");
    // What the joining machine decodes, with no conversation to import.
    const decoded = decodeExport(exported);
    expect(decoded).toMatchObject({ title: "Launch", messages: [], checkout: null, board: true });
    expect(decoded.room?.shareId).toBe("share-one-0000");
    expect(machineGuestOf(room, "ada-room", "room", NOW_MS)?.id).toBe(ada);
    // The machine's session opens the board as the same person; only hashes are kept.
    expect(guestBySession(room, "ada-machine-session")?.id).toBe(ada);
    expect(JSON.stringify(room)).not.toContain("share-one-0000.ada-room");
    const boxed = withBox(room, ada, "box-ada");
    const posted = Result.getOrThrow(
      postTurn(boxed, ada, turn("run-1", { boxId: "box-ada" }), NOW),
    );
    const box = viewFor(posted, posted.guests[1]!).board?.notes.find(
      (note) => note.id === "box-ada",
    );
    expect(box?.guestId).toBe(ada);
    expect(box?.thread?.turns).toEqual([
      expect.objectContaining({ id: "run-1", reply: "Here is the plan.", guestId: ada }),
    ]);
    expect(viewFor(posted, posted.guests[0]!).machines).toBe(true);
  });

  it("opens the export only with a live handoff token", () => {
    const handed = withHandoff(twoPeople(), ada, "ada-handoff", NOW_MS);
    const late = exportFor(handed, {
      handoffHash: "ada-handoff",
      roomToken: "t",
      roomHash: "h",
      session: "s",
      sessionHash: "sh",
      now: NOW_MS + GUEST_HANDOFF_TTL_MS,
    });
    expect(Result.isFailure(late) && late.failure.status).toBe(403);
    expect(machineGuestOf(handed, "ada-handoff", "room", NOW_MS)).toBeUndefined();
  });

  it("hands each machine what others said, once, never its own", () => {
    const { room } = joinMachine(twoPeople(), grace, "grace");
    const posted = Result.getOrThrow(postTurn(room, grace, turn("run-g"), NOW));
    const first = updatesFor(posted, ada, null);
    expect(first.updates.map((update) => [update.author, update.text])).toEqual([
      ["guest", "Plan the launch"],
      ["guest_agent", "Here is the plan."],
    ]);
    expect(updatesFor(posted, ada, first.cursor).updates).toEqual([]);
    expect(updatesFor(posted, grace, null).updates).toEqual([]);
  });

  it("keeps a machine off another person's box", () => {
    const boxed = withBox(twoPeople(), grace, "box-grace");
    const posted = Result.getOrThrow(
      postTurn(boxed, ada, turn("run-a", { boxId: "box-grace" }), NOW),
    );
    const box = posted.board?.notes.find((note) => note.id === "box-grace");
    expect(box?.thread).toBeUndefined();
    const refused = boardFor(posted, ada, "box-grace");
    expect(Result.isFailure(refused) && refused.failure).toMatchObject({
      status: 404,
      reason: "not_on_board",
    });
    const live = withActivity(
      EMPTY_AGENTS,
      posted,
      ada,
      { id: "run-a", state: "running", prompt: "Hi", boxId: "box-grace" },
      NOW_MS,
    );
    expect(agentsEvent(live, NOW_MS).boxes).toEqual([]);
  });

  it("shows a box's run live until its turn is posted", () => {
    const boxed = withBox(twoPeople(), ada, "box-ada");
    const live = withActivity(
      EMPTY_AGENTS,
      boxed,
      ada,
      { id: "run-1", state: "running", prompt: "Plan", boxId: "box-ada", phase: "writing" },
      NOW_MS,
    );
    expect(agentsEvent(live, NOW_MS).boxes).toEqual([
      expect.objectContaining({ boxId: "box-ada", guestId: ada, phase: "writing" }),
    ]);
    expect(agentsEvent(withTurnPosted(live, ada, "run-1"), NOW_MS).boxes).toEqual([]);
  });

  it("lets a box's agent add a note that undoing its turn takes back", () => {
    const boxed = withBox(twoPeople(), ada, "box-ada");
    let id = 0;
    const added = Result.getOrThrow(
      changeBoardAsAgent(
        boxed,
        ada,
        { boxId: "box-ada", turnId: "run-1", change: { add: { cards: [{ text: "Ship it" }] } } },
        NOW,
        () => `card-${++id}`,
      ),
    );
    expect(added.result).toEqual({ done: ["card-1"], refused: [] });
    const note = added.room.board?.notes.find((candidate) => candidate.id === "card-1");
    expect(note).toMatchObject({ text: "Ship it", guestId: ada, agent: { boxId: "box-ada" } });
    const view = Result.getOrThrow(boardFor(added.room, ada, "box-ada"));
    expect(view.cards.find((card) => card.id === "card-1")?.by).toBe("you");
    const undone = change(added.room, ada, {
      type: "agent-turn.undo",
      turnId: "run-1",
      undone: true,
    });
    expect(undone.board?.notes.some((candidate) => candidate.id === "card-1")).toBe(false);

    // Tasks for people on the board by name, "me" being the box's person; never to Grace's agent.
    const graces = withBox(undone, grace, "box-grace");
    const planned = Result.getOrThrow(
      changeBoardAsAgent(
        graces,
        ada,
        {
          boxId: "box-ada",
          turnId: "run-2",
          change: {
            add: {
              cards: [
                { text: "Review", assignee: "grace", priority: "high" },
                { text: "Mine", assignee: "me" },
              ],
            },
          },
        },
        NOW,
        () => `card-${++id}`,
      ),
    );
    expect(planned.result.refused).toEqual([]);
    const made = "done" in planned.result ? planned.result.done : [];
    const tasks = planned.room.board?.notes.filter((note) => made.includes(note.id));
    expect(tasks?.map((note) => [note.kind, note.assignee, note.priority])).toEqual([
      ["task", { guestId: grace }, "high"],
      ["task", { guestId: ada }, undefined],
    ]);
    const lined = Result.getOrThrow(
      changeBoardAsAgent(
        planned.room,
        ada,
        {
          boxId: "box-ada",
          change: { update: { changes: [{ id: "card-2", lineTo: "box-grace" }] } },
        },
        NOW,
        () => `edge-${++id}`,
      ),
    );
    expect(lined.result.refused[0]?.reason).toContain("Grace's agent");
    expect(lined.room.board?.edges ?? []).toEqual([]);

    // Arranging is the person's too: their cards move, Grace's box does not, and undo puts back.
    const arranged = Result.getOrThrow(
      changeBoardAsAgent(
        planned.room,
        ada,
        {
          boxId: "box-ada",
          turnId: "run-3",
          change: {
            arrange: {
              ops: [
                { do: "layout", cards: ["card-3", "card-2"], as: "row" },
                { do: "resize", card: "card-2", w: 300, h: 300 },
                { do: "move", card: "box-grace", x: 900, y: 900 },
              ],
            },
          },
        },
        NOW,
        () => `id-${++id}`,
      ),
    );
    const placed = (room: CloudRoom, noteId: string) => {
      const note = room.board?.notes.find((candidate) => candidate.id === noteId);
      return note && [note.x, note.y, note.size];
    };
    const [before2, before3] = [placed(planned.room, "card-2"), placed(planned.room, "card-3")];
    expect(arranged.result).toMatchObject({
      moved: [expect.objectContaining({ id: "card-2", w: 300, h: 300 })],
      renamed: [],
      refused: [{ op: 2, reason: expect.stringContaining("Grace's agent's box") }],
    });
    expect(placed(arranged.room, "card-3")).toEqual(before3);
    expect(placed(arranged.room, "box-grace")).toEqual(placed(planned.room, "box-grace"));
    const back = change(arranged.room, ada, {
      type: "agent-turn.undo",
      turnId: "run-3",
      undone: true,
    });
    expect(placed(back, "card-2")).toEqual(before2);
  });

  it("answers a task run in a box when the box's turn comes, leaving it in progress", () => {
    const boxed = withBox(twoPeople(), ada, "box-ada");
    const tasked = change(boxed, grace, {
      type: "note.put",
      noteId: "task-1",
      text: "Write the post",
      x: 400,
      y: 0,
      kind: "task",
    });
    const running = change(tasked, ada, { type: "task.run", noteId: "task-1", boxId: "box-ada" });
    const later = "2026-11-16T10:05:00.000Z";
    const posted = Result.getOrThrow(
      postTurn(running, ada, turn("run-2", { boxId: "box-ada" }), later),
    );
    const task = posted.board?.notes.find((note) => note.id === "task-1");
    expect(task).toMatchObject({ status: "doing", assignee: { guestId: ada } });
    expect(task?.done).toBeUndefined();
    expect(task?.answer).toMatchObject({ turnId: "run-2", boxId: "box-ada" });
  });

  it("fills an artifact from a box's turn", () => {
    const boxed = withBox(twoPeople(), ada, "box-ada");
    const withDoc = change(boxed, grace, {
      type: "note.put",
      noteId: "doc",
      text: "Launch post",
      x: 0,
      y: 600,
      kind: "artifact",
    });
    const posted = Result.getOrThrow(
      postTurn(
        withDoc,
        ada,
        turn("run-3", { boxId: "box-ada", artifact: { noteId: "doc", body: "# Launch" } }),
        NOW,
      ),
    );
    expect(posted.board?.notes.find((note) => note.id === "doc")?.artifact).toMatchObject({
      body: "# Launch",
      guestId: ada,
      boxId: "box-ada",
    });
  });

  it("sets aside a slide's reply when the deck was restored after the agent read it", () => {
    const page = (title: string) =>
      `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${title}</title></head><body><section><h1>${title}</h1></section></body></html>`;
    const boxed = withBox(twoPeople(), ada, "box-ada");
    const withSlide = change(boxed, grace, {
      type: "note.put",
      noteId: "s1",
      text: "",
      x: 0,
      y: 600,
      kind: "artifact",
      slide: true,
    });
    const written = change(withSlide, grace, {
      type: "artifact.write",
      noteId: "s1",
      body: page("One"),
    });
    const read = Result.getOrThrow(artifactFor(written, "s1"));
    expect(read.slidesRestored).toEqual([{ id: "s1", n: 0, h: roomSlidePageHash(page("One")) }]);
    const ask = turn("run-4", {
      boxId: "box-ada",
      artifact: {
        noteId: "s1",
        body: page("Two"),
        slides: [{ body: page("Two") }],
        slidesRestored: read.slidesRestored,
      },
    });
    const restored: CloudRoom = {
      ...written,
      board: {
        ...written.board!,
        notes: written.board!.notes.map((note) =>
          note.id === "s1" ? { ...note, restored: { n: 1, guestId: grace } } : note,
        ),
      },
    };
    const posted = Result.getOrThrow(postTurn(restored, ada, ask, NOW));
    const slide = posted.board?.notes.find((note) => note.id === "s1");
    expect(slide?.artifact?.body).toBe(page("One"));
    expect(slide?.replySetAside).toEqual({ turnId: "run-4", guestId: ada, at: NOW });
    const applied = Result.getOrThrow(postTurn(written, ada, ask, NOW));
    expect(applied.board?.notes.find((note) => note.id === "s1")?.artifact?.body).toContain("Two");
  });

  it("lets a box's agent rewrite a slide it read, as a reply would, which one step takes back", () => {
    const page = (title: string) =>
      `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${title}</title></head><body><section><h1>${title}</h1></section></body></html>`;
    const boxed = withBox(twoPeople(), ada, "box-ada");
    const placed = change(boxed, grace, {
      type: "note.put",
      noteId: "s1",
      text: "",
      x: 0,
      y: 600,
      kind: "artifact",
      slide: true,
    });
    const written = change(placed, grace, {
      type: "artifact.write",
      noteId: "s1",
      body: page("One"),
    });
    const read = Result.getOrThrow(boardFor(written, ada, "box-ada", ["s1"]));
    expect(read.pages?.map((one) => [one.id, one.page])).toEqual([["s1", page("One")]]);
    const rewritten = Result.getOrThrow(
      changeBoardAsAgent(
        written,
        ada,
        {
          boxId: "box-ada",
          turnId: "run-5",
          model: "Claude",
          change: {
            slides: {
              slides: [{ id: "s1", version: read.pages?.[0]?.version, page: page("Two") }],
            },
          },
        },
        NOW,
        () => "unused",
      ),
    );
    expect(rewritten.result).toEqual({ done: ["s1"], refused: [] });
    const slide = rewritten.room.board?.notes.find((note) => note.id === "s1");
    expect(slide?.artifact).toMatchObject({
      body: page("Two"),
      guestId: ada,
      boxId: "box-ada",
      turnId: "run-5",
      model: "Claude",
      previous: { body: page("One"), guestId: grace, byHand: true },
    });
    expect(slide?.artifact?.byHand).toBeUndefined();
    const back = change(rewritten.room, ada, { type: "artifact.restore", noteId: "s1" });
    expect(back.board?.notes.find((note) => note.id === "s1")?.artifact?.body).toBe(page("One"));
  });

  it("lets a box's agent delete its person's slide and undo that, after a reload, never for another", () => {
    const page = (title: string) =>
      `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${title}</title></head><body><section><h1>${title}</h1></section></body></html>`;
    let room = withBox(withBox(twoPeople(), ada, "box-ada"), grace, "box-grace");
    for (const [id, x, by] of [
      ["s1", 0, ada],
      ["s2", 520, ada],
      ["s3", 1_040, grace],
    ] as const) {
      room = change(room, by, {
        type: "note.put",
        noteId: id,
        text: "",
        x,
        y: 600,
        kind: "artifact",
        slide: true,
      });
      room = change(room, by, { type: "artifact.write", noteId: id, body: page(id) });
    }
    room = change(room, grace, {
      type: "note.put",
      noteId: "c1",
      text: "Grace: the margin figure is confidential",
      x: 100,
      y: 650,
      kind: "comment",
      anchor: { slide: "s1", x: 100, y: 100 },
    });
    room = change(room, ada, { type: "note.put", noteId: "an", text: "Ada's note", x: 50, y: 50 });
    const read = Result.getOrThrow(boardFor(room, ada, "box-ada", ["s1", "s2", "s3"]));
    const version = (id: string) => read.pages?.find((one) => one.id === id)?.version ?? "";
    const asAgent = (
      on: CloudRoom,
      by: GuestId,
      boxId: string,
      request: Parameters<typeof changeBoardAsAgent>[2]["change"],
      open?: (slideId: string) => boolean,
    ) =>
      Result.getOrThrow(
        changeBoardAsAgent(
          on,
          by,
          { boxId, turnId: `${boxId}-run`, change: request },
          NOW,
          () => "unused",
          open,
        ),
      );
    const open = asAgent(
      room,
      ada,
      "box-ada",
      { deleteSlides: { slides: [{ id: "s1", version: version("s1") }] } },
      (id) => id === "s1",
    );
    expect(open.result.refused[0]?.reason).toContain("open in the slide editor");
    const deleted = asAgent(room, ada, "box-ada", {
      deleteSlides: {
        slides: [
          { id: "s1", version: version("s1") },
          { id: "s3", version: version("s3") },
        ],
      },
    });
    expect(deleted.result).toEqual({
      done: ["s1"],
      refused: [{ card: "s3", reason: expect.stringContaining("whoever added this card") }],
    });
    const xOf = (on: CloudRoom, id: string) => on.board?.notes.find((note) => note.id === id)?.x;
    // Outside every section nothing closes up: Grace's s3 stays where she put it.
    expect(["s1", "s2", "s3"].map((id) => xOf(deleted.room, id))).toEqual([undefined, 520, 1_040]);
    // Read in the same run, its work there is marked as this turn's.
    const work = Result.getOrThrow(boardFor(deleted.room, ada, "box-ada", [], "box-ada-run"));
    expect(work.yourWork?.map((one) => [one.turn, one.now])).toEqual([["box-ada-run", true]]);
    // Kept as the board is kept, and read back as a reloaded host reads it.
    const reloaded = roomOfChunks(roomChunks(deleted.room));
    const graces = asAgent(reloaded, grace, "box-grace", { undo: { turn: "box-ada-run" } });
    expect(graces.result.refused[0]?.reason).toContain("not your work");
    const undone = asAgent(reloaded, ada, "box-ada", { undo: {} });
    expect(undone.result.refused).toEqual([]);
    const back = undone.room.board?.notes.find((note) => note.id === "s1");
    expect([back?.x, back?.artifact?.body, xOf(undone.room, "s2")]).toEqual([0, page("s1"), 520]);
    // Grace's comment on s1 reaches no agent until someone sends it, while s1 can come back and
    // once it cannot: not Ada's agent, not Grace's own.
    const unsent = (on: CloudRoom) => {
      for (const [by, boxId] of [
        [ada, "box-ada"],
        [grace, "box-grace"],
      ] as const) {
        const view = JSON.stringify(Result.getOrThrow(boardFor(on, by, boxId)));
        expect(view).not.toContain("margin figure");
        expect(view).not.toContain('"c1"');
      }
    };
    unsent(deleted.room);
    let later = deleted.room;
    for (let index = 0; index < 8; index++) {
      later = Result.getOrThrow(
        changeBoardAsAgent(
          later,
          ada,
          {
            boxId: "box-ada",
            turnId: `later-${index}`,
            change: { arrange: { ops: [{ do: "move", card: "an", x: 60 + index, y: 50 }] } },
          },
          NOW,
          () => "unused",
        ),
      ).room;
    }
    expect(later.board?.agentTurns?.some((turn) => turn.id === "box-ada-run")).toBe(false);
    expect(later.board?.notes.find((note) => note.id === "c1")?.anchor?.slide).toBe("s1");
    unsent(later);
  });

  it("undoes and redoes a box's agent laying out a deck, for its person and the agent", () => {
    const page = (title: string) =>
      `<!doctype html><html><head><meta name="tinkjam" content="slide"><title>${title}</title></head><body><section><h1>${title}</h1></section></body></html>`;
    let room = withBox(twoPeople(), ada, "box-ada");
    room = change(room, ada, {
      type: "note.put",
      noteId: "d",
      text: "Deck",
      x: 8_000,
      y: 0,
      section: true,
      size: { w: 2_100, h: 500 },
    });
    for (const [id, x] of [
      ["s1", 8_040],
      ["s2", 8_544],
      ["s3", 9_048],
    ] as const) {
      room = change(room, ada, {
        type: "note.put",
        noteId: id,
        text: "",
        x,
        y: 120,
        kind: "artifact",
        slide: true,
      });
      room = change(room, ada, { type: "artifact.write", noteId: id, body: page(id) });
    }
    const spots = (on: CloudRoom) =>
      ["s1", "s2", "s3"].map((id) => {
        const note = on.board?.notes.find((one) => one.id === id);
        return [note?.x, note?.y];
      });
    const asAgent = (
      on: CloudRoom,
      turnId: string,
      request: Parameters<typeof changeBoardAsAgent>[2]["change"],
    ) =>
      Result.getOrThrow(
        changeBoardAsAgent(
          on,
          ada,
          { boxId: "box-ada", turnId, change: request },
          NOW,
          () => "unused",
        ),
      );
    const laid = asAgent(room, "run-1", {
      arrange: { ops: [{ do: "layout", cards: ["s3", "s1", "s2"], as: "row", in: "d" }] },
    });
    expect(laid.result.refused).toEqual([]);
    const undo = (on: CloudRoom, undone: boolean) =>
      changeBoard(on, ada, { type: "agent-turn.undo", turnId: "run-1", undone }, NOW);
    const undone = undo(laid.room, true);
    assert(Result.isSuccess(undone));
    expect(spots(undone.success)).toEqual(spots(room));
    const redone = undo(undone.success, false);
    assert(Result.isSuccess(redone));
    expect(spots(redone.success)).toEqual(spots(laid.room));
    const byAgent = asAgent(laid.room, "run-2", { undo: {} });
    expect(byAgent.result.refused).toEqual([]);
    expect(spots(byAgent.room)).toEqual(spots(room));
    const again = asAgent(byAgent.room, "run-2", { undo: { redo: true } });
    expect(again.result.refused).toEqual([]);
    expect(spots(again.room)).toEqual(spots(laid.room));
    // Never a part of it: one slide back alone would sit under another.
    const part = asAgent(laid.room, "run-2", { undo: { turn: "run-1", cards: ["s1"] } });
    expect(part.result).toEqual({
      done: [],
      refused: [{ card: "s1", reason: expect.stringContaining("only with the whole turn") }],
    });
    expect(spots(part.room)).toEqual(spots(laid.room));
    expect(
      changeBoard(
        laid.room,
        ada,
        { type: "agent-turn.undo", turnId: "run-1", undone: true, cards: ["s1"] },
        NOW,
      ),
    ).toEqual(
      Result.fail({ message: ROOM_AGENT_UNDO_DECK_WHOLE, reason: "rejected", status: 409 }),
    );
  });
});

describe("a cloud board's storage", () => {
  // Characters that take three bytes each, the most a UTF-16 unit takes in UTF-8, and ones JSON
  // writes as six (``), the most a character grows to in the kept room. A page loses those as
  // it is written, so the longest it keeps is a quote, which JSON writes as two.
  it.each([
    ["the most bytes", "€", "€"],
    ["the most characters", "", '"'],
  ])(
    "keeps the largest board the limits allow, with %s, in values under 128 KiB",
    (_, unit, kept) => {
      const wide = (length: number) => unit.repeat(length);
      const page = (length: number) => kept.repeat(length);
      // A card's text at its most: as long as it may be, or as long as the older limit with every
      // character one JSON writes as six, which a longer text may not hold.
      const cardText = [
        wide(ROOM_BOARD_NOTE_MAX_LENGTH),
        wide(ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH),
        kept.repeat(ROOM_BOARD_NOTE_MAX_LENGTH),
      ]
        .filter(isRoomBoardNoteTextCompact)
        .reduce((most, text) =>
          JSON.stringify(text).length > JSON.stringify(most).length ? text : most,
        );
      const comment = (id: string): RoomBoardNote => ({
        id,
        text: cardText,
        x: 0,
        y: 0,
        kind: "comment",
        replies: Array.from({ length: ROOM_BOARD_MAX_REPLIES }, (_, reply) => ({
          id: `reply-${reply}`,
          text: cardText,
          at: NOW,
        })),
      });
      const notes: Array<RoomBoardNote> = Array.from(
        { length: ROOM_CLOUD_BOARD_MAX_NOTES },
        (_, index) => {
          if (index >= ROOM_BOARD_MAX_ARTIFACTS) return comment(`note-${index}`);
          const version = { body: page(ROOM_ARTIFACT_MAX_LENGTH), updatedAt: NOW, turnId: "t" };
          return {
            id: `note-${index}`,
            text: cardText,
            x: 0,
            y: 0,
            kind: "artifact",
            artifact: { ...version, previous: version },
          };
        },
      );
      // The slides share what the pages leave of the board's total, shown and replaced alike.
      const slideLength =
        (ROOM_BOARD_MAX_ARTIFACT_TOTAL - ROOM_BOARD_MAX_ARTIFACTS * ROOM_ARTIFACT_MAX_LENGTH) /
        ROOM_BOARD_MAX_SLIDES;
      const head = `<html><head><meta name="tinkjam" content="slide"></head><body>`;
      const slide = { body: head + page(slideLength - head.length), updatedAt: NOW, turnId: "t" };
      for (let index = 0; index < ROOM_BOARD_MAX_SLIDES; index++) {
        notes.push({
          id: `slide-${index}`,
          text: cardText,
          x: 0,
          y: 0,
          kind: "artifact",
          slide: true,
          artifact: { ...slide, previous: slide },
        });
      }
      expect(roomBoardUsage({ notes })).toEqual({
        cards: ROOM_CLOUD_BOARD_MAX_NOTES,
        pages: ROOM_BOARD_MAX_ARTIFACTS,
        slides: ROOM_BOARD_MAX_SLIDES,
        shown: ROOM_BOARD_MAX_ARTIFACT_TOTAL,
        replaced: ROOM_BOARD_MAX_ARTIFACT_TOTAL,
      });
      const removed = Array.from({ length: ROOM_BOARD_REMOVED_MAX }, (_, index) => ({
        note: comment(`gone-${index}`),
        at: NOW,
      }));
      // The agent turns it keeps, each at its most: ids at their longest, cards in every field,
      // lines as a turn keeps them (with all a person draws, none of what was sent along them),
      // every page it may rewrite, and the deleted slides they keep for undo.
      const longId = (name: string) => name.padEnd(64, "-");
      const person = GuestId.make(longId("guest"));
      const state = {
        text: cardText,
        x: -1_000_000.123_456,
        y: -1_000_000.123_456,
        size: { w: 1_000.123_456, h: 1_000.123_456 },
        kind: "task" as const,
        status: "doing" as const,
        due: "2026-12-31",
        priority: "urgent" as const,
        assignee: { guestId: person },
      };
      const line = (id: string) => ({
        id: longId(id),
        from: `note:${longId(`${id}-from`)}`,
        to: `note:${longId(`${id}-to`)}`,
      });
      const drawn = (id: string) => ({
        ...line(id),
        guestId: person,
        pinned: true as const,
        shape: "elbow" as const,
      });
      const deleted = (id: string, length: number) => ({
        id: longId(id),
        note: {
          id: longId(id),
          ...state,
          kind: "artifact" as const,
          slide: true as const,
          artifact: { ...slide, body: head + page(length) },
        },
        edges: [drawn(`${id}-line`)],
      });
      // What it keeps is counted as stored, so one slide per turn fills it as many would.
      const keptLength = (length: number) => JSON.stringify([deleted("deleted-0", length)]).length;
      const perChar = keptLength(1) - keptLength(0);
      const length = Math.floor(
        (ROOM_BOARD_AGENT_KEPT_MAX_LENGTH / ROOM_BOARD_AGENT_TURNS_MAX - keptLength(0)) / perChar,
      );
      const agentTurns: Array<RoomBoardAgentTurn> = Array.from(
        { length: ROOM_BOARD_AGENT_TURNS_MAX },
        (_, turn) => ({
          id: longId(`run-${turn}`).padEnd(128, "-"),
          boxId: longId("box"),
          model: wide(64),
          askedBy: person,
          guestId: person,
          at: NOW,
          cards: Array.from({ length: ROOM_BOARD_AGENT_TURN_MAX_CARDS }, (_, card) => ({
            id: longId(`note-${card}`),
            before: state,
            after: state,
          })),
          edges: Array.from({ length: ROOM_BOARD_MAX_EDGES }, (_, at) =>
            line(`drawn-${turn}-${at}`),
          ),
          unlinked: Array.from({ length: ROOM_BOARD_MAX_EDGES }, (_, at) =>
            drawn(`gone-${turn}-${at}`),
          ),
          pages: Array.from(
            { length: ROOM_BOARD_MAX_SLIDES + ROOM_BOARD_MAX_ARTIFACTS },
            (_, at) => ({
              id: longId(`page-${at}`),
              was: roomSlidePageHash(`page-${at}`),
            }),
          ),
          removed: [deleted(`deleted-${turn}`, length)],
        }),
      );
      const keptAll = roomBoardAgentKeptLength({ positions: {}, notes: [], agentTurns });
      expect(keptAll).toBeLessThanOrEqual(ROOM_BOARD_AGENT_KEPT_MAX_LENGTH);
      expect(keptAll).toBeGreaterThan(ROOM_BOARD_AGENT_KEPT_MAX_LENGTH * 0.95);
      const room: CloudRoom = {
        ...twoPeople(),
        board: { positions: {}, notes, removed },
        turns: Array.from({ length: GUEST_TURN_LIMIT }, (_, index) => ({
          id: `turn-${index}`,
          guestId: ada,
          prompt: wide(GUEST_TURN_PROMPT_MAX_LENGTH),
          reply: wide(GUEST_TURN_REPLY_MAX_LENGTH),
          postedAt: NOW,
        })),
      };
      const chunks = roomChunks(room);
      // A quarter left over for what grows that this board does not fill: marks, reactions, names.
      expect(chunks.length).toBeLessThanOrEqual(ROOM_MAX_CHUNKS * 0.75);
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(ROOM_CHUNK_CHARS);
        expect(new TextEncoder().encode(chunk).byteLength).toBeLessThan(128 * 1024);
      }
      expect(roomOfChunks(chunks)).toEqual(room);
      // Leave headroom after keeping all the agent turn records and their deleted slides.
      const withTurns: CloudRoom = { ...room, board: { ...room.board!, agentTurns } };
      const turnChunks = roomChunks(withTurns);
      expect(turnChunks.length).toBeLessThanOrEqual(ROOM_MAX_CHUNKS * 0.92);
      for (const chunk of turnChunks) {
        expect(new TextEncoder().encode(chunk).byteLength).toBeLessThan(128 * 1024);
      }
      expect(roomOfChunks(turnChunks)).toEqual(withTurns);
      // Every change sends the board to everyone on it, without the bodies of versions replaced.
      const sent = viewFor(room, null).board ?? { notes: [] };
      expect(sent.notes.every((note) => (note.artifact?.previous?.body ?? "") === "")).toBe(true);
      expect(sent.notes.map(({ artifact: _artifact, ...rest }) => rest)).toEqual(
        notes.map(({ artifact: _artifact, ...rest }) => rest),
      );
      expect(roomBoardUsage(sent)).toMatchObject({
        shown: ROOM_BOARD_MAX_ARTIFACT_TOTAL,
        replaced: 0,
      });
    },
  );

  it("reads and writes the pieces in runs one storage call takes", () => {
    const keys = Array.from({ length: ROOM_MAX_CHUNKS + 1 }, (_, index) => index);
    const batches = storageBatches(keys);
    expect(batches.map((batch) => batch.length)).toEqual([128, 128, 128, 128, 128]);
    expect(batches.flat()).toEqual(keys);
  });
});
