import type {
  BoardVoiceCard,
  BoardVoiceChangeKind,
  BoardVoiceErrorReason,
  BoardVoiceEvent,
  BoardVoiceSayInput,
  RoomBoardAgentArrangeInput,
  RoomBoardAgentArrangeResult,
  RoomBoardAgentResult,
  SharedThreadJoinError,
} from "@t3tools/contracts";
import type { ProviderTextSessionError } from "@t3tools/provider-core/server/errors";
import { BOARD_TIDY_GAP } from "@t3tools/shared/boardLayout";
import {
  type BoardVoiceAction,
  type BoardVoiceRect,
  boardVoiceActionOf,
  boardVoiceFreeSpot,
  boardVoiceLineReader,
  boardVoiceMessage,
  type boardVoiceNames,
  boardVoiceOrigin,
} from "@t3tools/shared/boardVoice";
import { ROOM_BOARD_SECTION_SIZE, roomBoardNoteSize } from "@t3tools/shared/roomBoard";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Stream from "effect/Stream";

import type { BoardEdit } from "./SharedRoomLink.ts";

/** Board changes one clause makes at most: a slip of the tongue never fills a board. */
const CLAUSE_MAX_CHANGES = 24;
/** Cards a clause deletes at most. */
const CLAUSE_MAX_DELETES = 20;
/** New cards sit this many to a row before the next row starts. */
const ROW = 4;
/** How much of a card's text stands in for its short name in words said or handed on. */
const SPOKEN_CARD_MAX = 60;
/** How long a card this computer added is kept for a browser whose board does not show it yet. */
const PENDING_MS = 15_000;

/** What a voice session remembers between clauses. */
export interface BoardVoiceMemory {
  readonly names: ReturnType<typeof boardVoiceNames>;
  /** The board lines the model was last given, by card id. Undefined: it has read none. */
  told: ReadonlyMap<string, string> | undefined;
  /** The cards the last clause made or changed. */
  last: ReadonlyArray<string>;
  /** Cards this session added, until the browser's own board shows them. */
  readonly pending: Map<string, { readonly card: BoardVoiceCard; readonly at: number }>;
}

export interface BoardVoiceClauseDeps {
  /** Sends the clause to the small model and gives its answer as it is written. */
  readonly reply: (message: string) => Stream.Stream<string, ProviderTextSessionError>;
  readonly stopReply: Effect.Effect<void>;
  /** One board tool call as the person's own box, in this clause's turn. */
  readonly change: (
    change: BoardEdit,
  ) => Effect.Effect<RoomBoardAgentResult, SharedThreadJoinError>;
  readonly arrange: (
    input: RoomBoardAgentArrangeInput,
  ) => Effect.Effect<RoomBoardAgentArrangeResult, SharedThreadJoinError>;
  readonly emit: (event: BoardVoiceEvent) => Effect.Effect<void>;
  readonly now: Effect.Effect<number>;
  /** The agent turn this clause's changes are under. */
  readonly turnId: string;
}

const NOTE_SIZE = roomBoardNoteSize({});
const TASK_SIZE = roomBoardNoteSize({ kind: "task" });

const boardReason = (error: SharedThreadJoinError): BoardVoiceErrorReason =>
  error.reason === "room_ended" || error.reason === "not_in_room"
    ? "room_ended"
    : error.reason === "too_fast"
      ? "too_fast"
      : "board_unreachable";

const BOARD_MESSAGES: Record<BoardVoiceErrorReason, string> = {
  no_session: "Talking to the board was switched off. Switch it on again.",
  signed_out: "Your agent is signed out on your computer.",
  model_failed: "Your agent did not answer. Say it again.",
  board_unreachable: "Your computer could not reach the board. Say it again.",
  room_ended: "This board is no longer open to your computer.",
  too_fast: "The board is taking too many changes. Try again in a minute.",
};

export const boardVoiceError = (
  clauseId: string,
  reason: BoardVoiceErrorReason,
): BoardVoiceEvent => ({ type: "error", clauseId, reason, message: BOARD_MESSAGES[reason] });

/**
 * Runs one spoken clause: gives it to the small model with the board, and does each line of the
 * answer the moment it is complete. Every board change is posted as the person's own box, by the
 * board's rules for them, after saying where it will land. Ends with `end`, also when stopped.
 */
export const runBoardVoiceClause = Effect.fn("BoardVoice.runClause")(function* (
  input: BoardVoiceSayInput,
  memory: BoardVoiceMemory,
  deps: BoardVoiceClauseDeps,
) {
  const startedAt = yield* deps.now;
  const clauseId = input.clauseId;
  const timing: { firstLine?: number; firstChange?: number } = {};
  let changed = 0;
  const touched: Array<string> = [];

  // The board as the browser has it, with the cards this session added that it does not show yet.
  for (const [id, added] of memory.pending) {
    if (startedAt - added.at > PENDING_MS || input.board.some((card) => card.id === id)) {
      memory.pending.delete(id);
    }
  }
  const board = new Map<string, BoardVoiceCard>(
    [...input.board, ...[...memory.pending.values()].map((added) => added.card)].map((card) => [
      card.id,
      card,
    ]),
  );
  // Names the model gave its new cards in this answer, and sections it made by title.
  const refs = new Map<string, string>();
  const sectionsMade = new Map<string, string>();

  const cardOf = (name: string): BoardVoiceCard | undefined => {
    const id = refs.get(name) ?? memory.names.id(name);
    return id === undefined ? undefined : board.get(id);
  };
  const idsOf = (names: ReadonlyArray<string>) => [
    ...new Set(names.flatMap((name) => cardOf(name)?.id ?? [])),
  ];
  /** A section the model named, by id or by the title a section has or will have. */
  const sectionOf = (name: string): { readonly id?: string; readonly title: string } => {
    const card = cardOf(name);
    if (card?.kind === "section") return { id: card.id, title: card.id };
    const title = name.trim().toLowerCase();
    const made = sectionsMade.get(title);
    if (made !== undefined) return { id: made, title: made };
    const found = [...board.values()].find(
      (candidate) => candidate.kind === "section" && candidate.text.trim().toLowerCase() === title,
    );
    return found === undefined ? { title: name } : { id: found.id, title: found.id };
  };

  const rects = (sections: boolean): Array<BoardVoiceRect> =>
    [...board.values()].filter((card) => sections || card.kind !== "section");
  let origin = boardVoiceOrigin(input.view, input.pointer);
  const rowStart = origin;
  let inRow = 0;
  let rowBottom = origin.y;
  /** Where the next new card of this clause goes, moving on past it. */
  const nextSpot = (size: { readonly w: number; readonly h: number }, sections: boolean) => {
    const spot = boardVoiceFreeSpot(size, origin, rects(sections));
    inRow += 1;
    rowBottom = Math.max(rowBottom, spot.y + spot.h);
    origin =
      inRow % ROW === 0
        ? { x: rowStart.x, y: rowBottom + BOARD_TIDY_GAP }
        : { x: spot.x + spot.w + BOARD_TIDY_GAP, y: spot.y };
    return spot;
  };

  const emit = deps.emit;
  /** Words for a person or another agent, with a card's short name read as its text. */
  const spoken = (text: string) =>
    text.replace(/\bc\d+\b/g, (name) => {
      const card = cardOf(name);
      return card === undefined ? name : `"${card.text.slice(0, SPOKEN_CARD_MAX)}"`;
    });
  const target = (
    change: BoardVoiceChangeKind,
    at: { readonly id?: string; readonly x?: number; readonly y?: number },
  ) => emit({ type: "target", clauseId, change, ...at });
  const done = Effect.fnUntraced(function* (
    change: BoardVoiceChangeKind,
    ids: ReadonlyArray<string>,
    refused: ReadonlyArray<string>,
  ) {
    if (ids.length > 0) {
      changed += 1;
      touched.push(...ids);
      timing.firstChange ??= (yield* deps.now) - startedAt;
    }
    yield* emit({
      type: "done",
      clauseId,
      change,
      ids: [...ids],
      ...(refused.length === 0 ? {} : { refused: [...refused] }),
    });
  });
  const remember = (card: BoardVoiceCard, at: number) => {
    board.set(card.id, card);
    memory.pending.set(card.id, { card, at });
    memory.names.name(card.id);
  };

  const addCard = Effect.fnUntraced(function* (
    action: Extract<BoardVoiceAction, { readonly a: "note" | "task" | "sec" }>,
  ) {
    const now = yield* deps.now;
    const isSection = action.a === "sec";
    const section =
      isSection || action.section === undefined ? undefined : sectionOf(action.section);
    const size = action.a === "task" ? TASK_SIZE : NOTE_SIZE;
    const card = isSection
      ? []
      : [
          {
            text: action.text,
            ...(action.a === "task" ? { task: true } : {}),
            ...(action.a === "task" && action.who !== undefined ? { assignee: action.who } : {}),
          },
        ];
    // Into a section already there: the board finds the free place in it.
    if (section?.id !== undefined) {
      yield* target("add", { id: section.id });
      const result = yield* deps.change({ add: { cards: card, section: section.title } });
      const id = result.done[0];
      const home = board.get(section.id);
      if (id !== undefined) {
        const at = result.placed?.find((placed) => placed.id === id);
        remember(
          {
            id,
            kind: action.a,
            text: action.text,
            x: at?.x ?? home?.x ?? 0,
            y: at?.y ?? home?.y ?? 0,
            ...size,
            section: section.id,
            by: "agent",
          },
          now,
        );
        if (action.ref !== undefined) refs.set(action.ref, id);
      }
      yield* done(
        "add",
        result.done,
        result.refused.map((refusal) => refusal.reason),
      );
      return;
    }
    // A new section, alone or around its first card, or a card on its own: where the person points.
    const title = isSection ? action.text : section?.title;
    const spot =
      title === undefined
        ? nextSpot(size, false)
        : nextSpot(
            {
              w: Math.max(ROOM_BOARD_SECTION_SIZE.w, size.w + BOARD_TIDY_GAP * 2),
              h: ROOM_BOARD_SECTION_SIZE.h,
            },
            true,
          );
    yield* target(title === undefined ? "add" : "section", { x: spot.x, y: spot.y });
    const result = yield* deps.change({
      add: { cards: card, ...(title === undefined ? {} : { section: title }) },
      at: { x: spot.x, y: spot.y },
    });
    const made = result.sections?.[0];
    if (made !== undefined && title !== undefined) {
      const at = result.placed?.find((placed) => placed.id === made.id);
      sectionsMade.set(title.trim().toLowerCase(), made.id);
      remember(
        {
          id: made.id,
          kind: "section",
          text: made.title,
          x: at?.x ?? spot.x,
          y: at?.y ?? spot.y,
          w: spot.w,
          h: spot.h,
          by: "agent",
        },
        now,
      );
      if (isSection && action.ref !== undefined) refs.set(action.ref, made.id);
      yield* done("section", [made.id], []);
    }
    const id = result.done[0];
    if (id === undefined) {
      if (made === undefined || result.refused.length > 0) {
        yield* done(
          "add",
          [],
          result.refused.map((refusal) => refusal.reason),
        );
      }
      return;
    }
    let at = result.placed?.find((placed) => placed.id === id);
    // A board host from before `at` put the card by the box: it is moved to where it was said to go.
    if (result.placed === undefined && title === undefined) {
      const moved = yield* deps.arrange({ ops: [{ do: "move", card: id, x: spot.x, y: spot.y }] });
      at = moved.moved.find((placed) => placed.id === id) ?? { id, x: spot.x, y: spot.y };
    }
    remember(
      {
        id,
        kind: action.a,
        text: action.text,
        x: at?.x ?? spot.x,
        y: at?.y ?? spot.y,
        ...size,
        ...(made === undefined ? {} : { section: made.id }),
        by: "agent",
      },
      now,
    );
    if (!isSection && action.ref !== undefined) refs.set(action.ref, id);
    yield* done(
      "add",
      [id],
      result.refused.map((refusal) => refusal.reason),
    );
  });

  /** Does one line. Returns true when nothing more of the answer is to be done. */
  const act = Effect.fnUntraced(function* (action: BoardVoiceAction) {
    switch (action.a) {
      case "ok":
        return false;
      case "say":
        yield* emit({ type: "say", clauseId, text: spoken(action.text) });
        return false;
      case "ask":
        yield* emit({ type: "ask", clauseId, text: spoken(action.text) });
        return true;
      case "hand":
        yield* emit({ type: "handoff", clauseId, prompt: spoken(action.text) });
        return true;
      case "fit":
      case "next":
      case "prev":
        yield* emit({ type: "view", clauseId, view: { do: action.a } });
        return false;
      case "present": {
        const deck = action.id === undefined ? undefined : cardOf(action.id)?.id;
        yield* emit({
          type: "view",
          clauseId,
          view: { do: "present", ...(deck === undefined ? {} : { id: deck }) },
        });
        return false;
      }
      case "zoom":
      case "sel": {
        const ids = idsOf(action.ids);
        if (ids.length > 0) {
          yield* emit({
            type: "view",
            clauseId,
            view: { do: action.a === "zoom" ? "zoom" : "select", ids },
          });
        }
        return false;
      }
      case "color": {
        const ids = idsOf(action.ids);
        if (ids.length > 0) {
          yield* emit({ type: "edit", clauseId, edit: { do: "color", ids, color: action.color } });
        }
        return false;
      }
      case "del": {
        // Never an agent's box: removing one ends its conversation on the board.
        const ids = idsOf(action.ids)
          .filter((id) => board.get(id)?.kind !== "thread")
          .slice(0, CLAUSE_MAX_DELETES);
        if (ids.length > 0) {
          yield* emit({ type: "edit", clauseId, edit: { do: "delete", ids } });
          for (const id of ids) board.delete(id);
        }
        return false;
      }
      case "totask": {
        const ids = idsOf(action.ids).filter((id) => board.get(id)?.kind === "note");
        if (ids.length > 0) {
          yield* emit({
            type: "edit",
            clauseId,
            edit: {
              do: "tasks",
              ids,
              ...(action.who?.toLowerCase() === "me" ? { mine: true } : {}),
            },
          });
        }
        return false;
      }
      default:
        break;
    }
    if (changed >= CLAUSE_MAX_CHANGES) return true;
    switch (action.a) {
      case "note":
      case "task":
      case "sec":
        yield* addCard(action);
        return false;
      case "edit": {
        const card = cardOf(action.id);
        if (card === undefined) return false;
        yield* target("edit", { id: card.id });
        // A section's title is the board's to arrange, not a card's text.
        if (card.kind === "section") {
          if (action.text === undefined) return false;
          const renamed = yield* deps.arrange({
            ops: [{ do: "rename", card: card.id, title: action.text }],
          });
          if (renamed.renamed.length > 0) board.set(card.id, { ...card, text: action.text });
          yield* done(
            "edit",
            renamed.renamed.map((one) => one.id),
            renamed.refused.map((refusal) => refusal.reason),
          );
          return false;
        }
        const result = yield* deps.change({
          update: {
            changes: [
              {
                id: card.id,
                ...(action.text === undefined ? {} : { text: action.text }),
                ...(action.status === undefined ? {} : { status: action.status }),
                ...(action.who === undefined ? {} : { assignee: action.who }),
              },
            ],
          },
        });
        if (action.text !== undefined && result.done.length > 0) {
          board.set(card.id, { ...card, text: action.text });
        }
        yield* done(
          "edit",
          result.done,
          result.refused.map((refusal) => refusal.reason),
        );
        return false;
      }
      case "into": {
        const ids = idsOf(action.ids).filter((id) => {
          const kind = board.get(id)?.kind;
          return kind !== "section" && kind !== "thread";
        });
        if (ids.length === 0) return false;
        const section = sectionOf(action.section);
        const shown = section.id ?? ids[0];
        yield* target("arrange", shown === undefined ? {} : { id: shown });
        const result = yield* deps.arrange({
          ops: [{ do: "layout", cards: ids, as: "grid", in: section.title }],
        });
        const made = result.sections?.[0];
        if (made !== undefined) sectionsMade.set(action.section.trim().toLowerCase(), made.id);
        const home = made?.id ?? section.id;
        for (const moved of result.moved) {
          const card = board.get(moved.id);
          if (card !== undefined) {
            board.set(moved.id, {
              ...card,
              x: moved.x,
              y: moved.y,
              ...(home === undefined || moved.id === home ? {} : { section: home }),
            });
          }
        }
        yield* done(
          "arrange",
          result.refused.length > 0 ? [] : [...(home === undefined ? [] : [home]), ...ids],
          result.refused.map((refusal) => refusal.reason),
        );
        // A new section is made below everything on the board, which may be off screen.
        if (made !== undefined) {
          yield* emit({ type: "view", clauseId, view: { do: "zoom", ids: [made.id] } });
        }
        return false;
      }
      case "link":
      case "unlink": {
        const from = cardOf(action.from);
        const to = cardOf(action.to);
        if (from === undefined || to === undefined || from.id === to.id) return false;
        yield* target("connect", { id: from.id });
        const result = yield* deps.change({
          update: {
            changes: [
              action.a === "link"
                ? {
                    id: from.id,
                    lineTo: to.id,
                    ...(action.label === undefined ? {} : { lineLabel: action.label }),
                  }
                : { id: from.id, removeLineTo: to.id },
            ],
          },
        });
        yield* done(
          "connect",
          result.done.length > 0 ? [from.id, to.id] : [],
          result.refused.map((refusal) => refusal.reason),
        );
        return false;
      }
      case "move": {
        const ids = idsOf(action.ids);
        const beside = action.of === undefined ? undefined : cardOf(action.of);
        if (ids.length === 0) return false;
        const moving = new Set(ids);
        const ops: Array<RoomBoardAgentArrangeInput["ops"][number]> = [];
        for (const id of ids) {
          const card = board.get(id);
          if (card === undefined) continue;
          if (action.side !== undefined && beside !== undefined) {
            if (beside.id !== id)
              ops.push({ do: "place", card: id, side: action.side, of: beside.id });
            continue;
          }
          const spot = boardVoiceFreeSpot(
            card,
            origin,
            rects(card.kind === "section").filter(
              (rect) => !moving.has((rect as BoardVoiceCard).id),
            ),
          );
          origin = { x: spot.x + spot.w + BOARD_TIDY_GAP, y: spot.y };
          moving.delete(id);
          board.set(id, { ...card, x: spot.x, y: spot.y });
          ops.push({ do: "move", card: id, x: spot.x, y: spot.y });
        }
        const first = ops[0];
        if (first === undefined) return false;
        yield* target(
          "move",
          first.do === "move" ? { id: first.card, x: first.x, y: first.y } : {},
        );
        const result = yield* deps.arrange({ ops });
        for (const moved of result.moved) {
          const card = board.get(moved.id);
          if (card !== undefined) board.set(moved.id, { ...card, x: moved.x, y: moved.y });
        }
        yield* done(
          "move",
          result.moved.map((moved) => moved.id),
          result.refused.map((refusal) => refusal.reason),
        );
        return false;
      }
      case "tidy": {
        const section = cardOf(action.id);
        if (section?.kind !== "section") return false;
        yield* target("arrange", { id: section.id });
        const result = yield* deps.arrange({ ops: [{ do: "tidy", section: section.id }] });
        yield* done(
          "arrange",
          result.moved.map((moved) => moved.id),
          result.refused.map((refusal) => refusal.reason),
        );
        return false;
      }
      default:
        return false;
    }
  });

  const message = boardVoiceMessage(
    {
      text: input.text,
      selected: input.selected,
      pointerCard: input.pointer?.card,
      view: input.view,
      board: [...board.values()],
      lines: input.lines,
      last: memory.last,
    },
    memory.names,
    memory.told,
  );
  const reader = boardVoiceLineReader();
  let over = false;
  let lines = 0;
  const run = Effect.fnUntraced(function* (parsed: ReadonlyArray<Record<string, unknown>>) {
    for (const line of parsed) {
      if (over) return;
      const action = boardVoiceActionOf(line);
      if (action === null) continue;
      lines += 1;
      timing.firstLine ??= (yield* deps.now) - startedAt;
      if (yield* act(action)) {
        over = true;
        yield* deps.stopReply;
      }
    }
  });

  yield* deps.reply(message.text).pipe(
    Stream.runForEach((chunk) => run(reader.push(chunk))),
    Effect.andThen(Effect.suspend(() => run(reader.end()))),
    Effect.tap(() =>
      Effect.suspend(() =>
        lines === 0 ? emit(boardVoiceError(clauseId, "model_failed")) : Effect.void,
      ),
    ),
    Effect.catchTags({
      ProviderTextSessionError: (error) =>
        emit(
          boardVoiceError(clauseId, error.reason === "signed_out" ? "signed_out" : "model_failed"),
        ),
      SharedThreadJoinError: (error) => emit(boardVoiceError(clauseId, boardReason(error))),
    }),
    Effect.onExit((exit) =>
      Effect.gen(function* () {
        // The model has read this board whatever came of its answer.
        memory.told = message.told;
        if (touched.length > 0) memory.last = [...new Set(touched)];
        yield* emit({
          type: "end",
          clauseId,
          ...(changed === 0 ? {} : { turnId: deps.turnId }),
          changed,
          ...(Exit.hasInterrupts(exit) ? { stopped: true as const } : {}),
          ms: { ...timing, total: (yield* deps.now) - startedAt },
        });
      }),
    ),
  );
});
