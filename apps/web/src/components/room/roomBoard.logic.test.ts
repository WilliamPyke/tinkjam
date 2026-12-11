import {
  ROOM_ARTIFACT_MAX_LENGTH,
  GuestId,
  GuestMessageId,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_MAX_CARD_SIZE,
  ROOM_BOARD_MAX_COORDINATE,
  ROOM_BOARD_MAX_EDGES,
  ROOM_BOARD_MOVE_MAX_NOTES,
  ROOM_BOARD_MAX_REPLIES,
  ROOM_BOARD_MAX_SECTION_SIZE,
  ROOM_BOARD_MIN_CARD_SIZE,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  ROOM_BOARD_QUOTE_MAX_LENGTH,
  ROOM_CURSOR_MAX_BYTES,
  type RoomBoard,
  type RoomBoardChange,
  type RoomBoardEdge,
  type RoomBoardNote,
  type RoomBoardReply,
  type ThreadGuestMessage,
} from "@t3tools/contracts";
import {
  applyRoomBoardChange,
  roomBoardWithCardsSent,
  roomBoxReply,
} from "@t3tools/shared/roomBoard";
import * as Result from "effect/Result";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  BOARD_MAX_ZOOM,
  BOARD_MIN_ZOOM,
  BOARD_HISTORY_MAX,
  BOARD_PROMPT_MAX_CARDS,
  BOARD_SEEN_COMMENTS_MAX,
  EMPTY_ROOM_BOARD,
  INITIAL_BOARD_VIEW,
  NO_BOARD_EDITS,
  type BoardHistoryEntry,
  type BoardPoint,
  type BoardPresence,
  type BoardRect,
  type BoardResizeEdges,
  type BoardValue,
  appendNoteToDraft,
  boardEntryWithAttached,
  BOARD_SPLIT_DIVIDER,
  besideBoardItem,
  boardBounds,
  boardCardsUsedNote,
  boardBoxColumn,
  boardDragItems,
  boardTakenRects,
  boardAddSection,
  boardAddSpot,
  boardCodeEdgeIds,
  boardCodeTotals,
  boardCopySkipped,
  boardAgentCode,
  boardAgents,
  boardArtifactAuthor,
  boardArtifactVersionNote,
  boardArtifactViewSource,
  boardDrawnLineEnds,
  boardAgentFaceLabel,
  boardCommentAgentAuthor,
  boardCommentAskBoxes,
  boardCommentPromptCard,
  boardCommentReplying,
  boardCommentsSeen,
  boardCommentUnread,
  boardArtifactWriting,
  boardBoxAgentLabel,
  boardAgentWorkLabel,
  boardBoxName,
  boardBoxRequests,
  boardThreadBoxTitle,
  boardGuestWaiting,
  boardCardBox,
  boardChangeOf,
  boardChangeOutgrowsOlderHosts,
  boardChangeOutgrowsOlderPageCap,
  boardChangeQueue,
  boardChangeQueueKey,
  boardCommentLineTo,
  boardCommentPanelSpot,
  boardConnector,
  boardConnectorSides,
  boardCursorAt,
  boardCursorColor,
  boardDraftIsPage,
  boardEditKey,
  boardGroupMove,
  boardAgentTurnToUndo,
  boardAgentTurnTorn,
  boardAgentTurnsSeen,
  boardCommentsOn,
  boardDeletion,
  boardDuplicateSpot,
  boardHistoryChanges,
  boardHistoryPages,
  boardHistoryQueues,
  boardLineSlots,
  boardLineEnds,
  boardLineControlSpot,
  boardLineRedrawRefusal,
  boardHistoryRemember,
  boardStepBefore,
  boardHistoryWith,
  boardItemsInRect,
  boardItemsCentredIn,
  boardSectionSummaries,
  boardSectionsUnderCards,
  boardTaskSections,
  boardDuplicates,
  boardCentreSpot,
  BOARD_READABLE_ZOOM,
  BOARD_TOUCH_HOLD_MS,
  BOARD_TOUCH_SLOP,
  boardTouchPress,
  boardCardTouchScale,
  boardTouchScale,
  boardTypingRect,
  fitBoardOnSurface,
  boardKeyEditsNote,
  boardPasteFit,
  boardMenuEntries,
  type BoardMenuRights,
  boardTidy,
  boardGroupPlaces,
  boardSortSectionsByVotes,
  boardTidySection,
  boardPushedBelow,
  boardRoomBeside,
  boardSectionAround,
  boardSectionFrameAt,
  boardSectionHolding,
  boardItemTarget,
  boardItemRects,
  boardMessages,
  boardNewNoteSize,
  boardNoteSize,
  boardNewestReplyAt,
  boardNoteBox,
  boardNoteRect,
  boardOwnBoxFor,
  boardPointedSpot,
  boardSidePoint,
  boardPeopleOf,
  boardPersonName,
  boardPersonPicture,
  boardPanelMaxWidth,
  boardPinScale,
  boardProgressLine,
  boardProgressPhase,
  boardReactionChips,
  boardPromptCardGoes,
  boardNoteAgentState,
  boardNoteAgentStatuses,
  boardConnectedNotes,
  boardDoneNoteIds,
  boardNotesSummary,
  boardResendChanges,
  boardPromptChips,
  boardPromptContext,
  boardReplyQuote,
  boardRestoreLabel,
  boardSelectionItems,
  boardSectionCardsToDelete,
  boardSelectionRemoval,
  boardSelectionWithLines,
  boardSelectionWithoutLines,
  boardSelectedLines,
  boardLineRef,
  boardMovesLockedSection,
  boardThreadBoxes,
  boardUrlIn,
  boardViewportOf,
  canPromptBoardBox,
  clientRectToBoard,
  clientToBoard,
  cursorSender,
  boardMovesTogether,
  boardNoteChange,
  boardNoteMoveOf,
  boardPresenceWithin,
  dropBoardEdit,
  fitBoardView,
  followBoardView,
  formatBoardElapsed,
  isBoardHtmlArtifact,
  boardCardsLine,
  boardHtmlTitle,
  panToCentre,
  panToShow,
  panToShowAdded,
  pinnedCommentSpot,
  placeBoardCards,
  placeBoardItem,
  boardNextNoteSpot,
  boardDroppedImageSpots,
  putBoardEdit,
  resizeBoardRect,
  boardImageCardSize,
  resolveBoard,
  roomBoardHolds,
  roomCodeStatus,
  roomFetchCommand,
  screenToBoard,
  settleBoardEdits,
  boardEditSent,
  boardEditsUnsent,
  settleBoardValue,
  visibleBoardRect,
  openingBoardView,
  pinchBoardView,
  selectionBarSpot,
  wheelZoomFactor,
  zoomBoardAt,
  zoomBoardStep,
} from "./roomBoard.logic";
import { boardEvenResize } from "./boardShape.logic";

describe("boardCardsUsedNote", () => {
  it("speaks up 20 cards before the limit, whatever the limit", () => {
    expect(boardCardsUsedNote(109, 130)).toBeNull();
    expect(boardCardsUsedNote(110, 130)).toBe(
      "110 of 130 used. Notes, sections and comments all count.",
    );
    expect(boardCardsUsedNote(130, 130)).toBe(
      "130 of 130 used. Notes, sections and comments all count.",
    );
    expect(boardCardsUsedNote(79, 100)).toBeNull();
    expect(boardCardsUsedNote(80, 100)).toBe(
      "80 of 100 used. Notes, sections and comments all count.",
    );
  });
});

describe("zoomBoardAt", () => {
  it("keeps the board point under the cursor where it is, within the zoom limits", () => {
    const anchor = { x: 400, y: 260 };
    const panned = { x: -120, y: 35, zoom: 1 };
    const held = screenToBoard(panned, anchor);
    const zoomed = zoomBoardAt(panned, anchor, 1.5);
    expect(zoomed.zoom).toBe(1.5);
    expect(screenToBoard(zoomed, anchor).x).toBeCloseTo(held.x);
    expect(screenToBoard(zoomed, anchor).y).toBeCloseTo(held.y);

    expect(zoomBoardAt(INITIAL_BOARD_VIEW, anchor, 100).zoom).toBe(BOARD_MAX_ZOOM);
    expect(zoomBoardAt(INITIAL_BOARD_VIEW, anchor, 0.001).zoom).toBe(BOARD_MIN_ZOOM);
  });

  it("steps the zoom buttons through the same stops in and out, from wherever the zoom is", () => {
    const steps = (zoom: number, factor: number, count: number) =>
      Array.from({ length: count })
        .reduce<Array<number>>((seen) => [...seen, zoomBoardStep(seen.at(-1) ?? zoom, factor)], [])
        .map((one) => Math.round(one * 100));
    const up = steps(BOARD_MIN_ZOOM, 1.2, 26);
    expect(up).toEqual([
      6, 7, 8, 10, 12, 14, 17, 20, 24, 29, 35, 42, 50, 60, 72, 86, 100, 120, 144, 173, 200, 240,
      288, 346, 400, 400,
    ]);
    expect(steps(BOARD_MAX_ZOOM, 1 / 1.2, 26)).toEqual([
      346, 288, 240, 200, 173, 144, 120, 100, 86, 72, 60, 50, 42, 35, 29, 24, 20, 17, 14, 12, 10, 8,
      7, 6, 5, 5,
    ]);
    expect(steps(1, 1 / 1.2, 3)).toEqual([86, 72, 60]);
    expect(steps(0.6, 1.2, 3)).toEqual([72, 86, 100]);
    // After a pinch or the wheel, the next press goes to the nearest stop that way.
    expect(steps(0.865, 1.2, 1)).toEqual([100]);
    expect(steps(0.865, 1 / 1.2, 1)).toEqual([86]);
    expect(steps(0.55, 1.2, 1)).toEqual([60]);
    expect(steps(0.55, 1 / 1.2, 1)).toEqual([50]);
    for (const atHundred of [1, 1 - 1e-12, 1 + 1e-12, 0.999, 1.004]) {
      expect(steps(atHundred, 1.2, 1)).toEqual([120]);
      expect(steps(atHundred, 1 / 1.2, 1)).toEqual([86]);
    }
    // Zoom to 100% goes there from anywhere.
    expect(zoomBoardStep(0.55, 1 / 0.55)).toBe(1);
  });

  it("pinches: zooms by the fingers' spread and keeps the point between them under them", () => {
    const start = { x: -120, y: 35, zoom: 1 };
    const from = [
      { x: 100, y: 200 },
      { x: 200, y: 200 },
    ] as const;
    const held = screenToBoard(start, { x: 150, y: 200 });
    // Spread to twice as far apart, with the midpoint moved 30px right and 10px down.
    const pinched = pinchBoardView(start, from, [
      { x: 80, y: 210 },
      { x: 280, y: 210 },
    ]);
    expect(pinched.zoom).toBe(2);
    expect(screenToBoard(pinched, { x: 180, y: 210 }).x).toBeCloseTo(held.x);
    expect(screenToBoard(pinched, { x: 180, y: 210 }).y).toBeCloseTo(held.y);
    // Fingers that only move together pan; a pinch never zooms past the limits.
    expect(pinchBoardView(start, from, [from[0], from[1]])).toEqual(start);
    expect(
      pinchBoardView(start, from, [
        { x: 0, y: 200 },
        { x: 2000, y: 200 },
      ]).zoom,
    ).toBe(BOARD_MAX_ZOOM);
  });
});

describe("selectionBarSpot", () => {
  const bar = { width: 300, height: 32 };
  const board = { width: 1000, height: 700 };
  it.each([
    {
      name: "sits centred just above the selection",
      selection: { x: 400, y: 300, width: 200, height: 100 },
      spot: { left: 350, top: 260 },
    },
    {
      name: "goes below a selection at the top of the board",
      selection: { x: 400, y: 20, width: 200, height: 100 },
      spot: { left: 350, top: 128 },
    },
    {
      name: "stays inside the board beside a selection at its edge",
      selection: { x: -100, y: 300, width: 120, height: 100 },
      spot: { left: 8, top: 260 },
    },
    {
      name: "stays right of the tool rail beside a selection at the board's left",
      selection: { x: -100, y: 300, width: 120, height: 100 },
      cover: { top: 0, bottom: 60, left: 62 },
      spot: { left: 70, top: 260 },
    },
    {
      name: "stays inside the board when the selection fills it",
      selection: { x: 0, y: 0, width: 1000, height: 700 },
      spot: { left: 350, top: 660 },
    },
    {
      name: "goes below a selection just under the header rather than under it",
      selection: { x: 400, y: 70, width: 200, height: 100 },
      cover: { top: 52, bottom: 60 },
      spot: { left: 350, top: 178 },
    },
    {
      name: "stays above the toolbar when the selection fills the board",
      selection: { x: 0, y: 0, width: 1000, height: 700 },
      cover: { top: 52, bottom: 60 },
      spot: { left: 350, top: 600 },
    },
    {
      name: "sits right of a column too tall for room above or below",
      selection: { x: 100, y: 20, width: 200, height: 660 },
      spot: { left: 308, top: 20 },
    },
    {
      name: "sits left of a tall column at the board's right edge",
      selection: { x: 700, y: 20, width: 250, height: 660 },
      spot: { left: 392, top: 20 },
    },
    {
      name: "docks beside a selected card that reaches the bottom middle",
      selection: { x: 0, y: 0, width: 1000, height: 700 },
      cards: [
        { x: 340, y: 500, width: 200, height: 180 },
        { x: 600, y: 0, width: 400, height: 300 },
      ],
      spot: { left: 548, top: 660 },
    },
    {
      name: "docks in the middle when every spot covers a selected card",
      selection: { x: 0, y: 0, width: 1000, height: 700 },
      cards: [{ x: 0, y: 600, width: 1000, height: 100 }],
      spot: { left: 350, top: 660 },
    },
    {
      name: "goes below rather than over an agent box's prompt and model just above",
      selection: { x: 400, y: 300, width: 200, height: 100 },
      controls: [{ x: 380, y: 230, width: 320, height: 60 }],
      spot: { left: 350, top: 408 },
    },
    {
      name: "sits above anyway when every spot covers a box's controls",
      selection: { x: 400, y: 300, width: 200, height: 100 },
      controls: [{ x: 0, y: 0, width: 1000, height: 700 }],
      spot: { left: 350, top: 260 },
    },
  ])("$name", ({ selection, cover, cards, controls, spot }) => {
    expect(selectionBarSpot(selection, bar, board, cover, cards, controls)).toEqual(spot);
  });
});

describe("wheelZoomFactor", () => {
  it.each([
    {
      name: "a mouse notch zooms in one small step",
      deltaY: -100,
      deltaMode: 0,
      min: 1.1,
      max: 1.15,
    },
    { name: "a huge notch is still one step", deltaY: -1_000, deltaMode: 0, min: 1.1, max: 1.15 },
    { name: "a notch in lines is one step", deltaY: 3, deltaMode: 1, min: 0.87, max: 0.9 },
    { name: "a pinch's few pixels zoom a little", deltaY: -4, deltaMode: 0, min: 1.01, max: 1.03 },
    { name: "no turn, no zoom", deltaY: 0, deltaMode: 0, min: 1, max: 1 },
  ])("$name", ({ deltaY, deltaMode, min, max }) => {
    const factor = wheelZoomFactor(deltaY, deltaMode);
    expect(factor).toBeGreaterThanOrEqual(min);
    expect(factor).toBeLessThanOrEqual(max);
  });
});

describe("placeBoardCards", () => {
  it("keeps saved positions and gives a new card a free slot, not one under a saved card", () => {
    const wide = placeBoardCards(["thread", "guest:a"], {}, 3, { thread: { w: 440, h: 484 } });
    expect(wide["guest:a"]!.x).toBeGreaterThanOrEqual(wide.thread!.x + 440);
    const first = placeBoardCards(["thread", "guest:a"], {});
    expect(first.thread).not.toEqual(first["guest:a"]);

    // The owner left "guest:a" exactly where the grid would put the first card.
    const saved = { "guest:a": first.thread! };
    const placed = placeBoardCards(["thread", "guest:a", "guest:b"], saved);
    expect(placed["guest:a"]).toEqual(saved["guest:a"]);
    const spots = Object.values(placed).map((point) => `${point.x}:${point.y}`);
    expect(new Set(spots).size).toBe(3);
  });

  const overlaps = (a: BoardRect, b: BoardRect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  // The thread's card as it is drawn with a few messages, as a tester saw it.
  const thread = { width: 320, height: 423 };
  it.each([
    { name: "a fourth card, on a board nobody arranged", saved: {} },
    { name: "a card added after the thread's card was moved", saved: { thread: { x: 80, y: 72 } } },
    { name: "a card added beside a guest who was moved", saved: { "guest:a": { x: 440, y: 72 } } },
  ])("keeps $name off the thread's card at the height it is drawn", ({ saved }) => {
    const ids = ["thread", "guest:a", "guest:b", "guest:c", "agent:a"];
    const placed = placeBoardCards(ids, saved);
    const card = { ...placed.thread!, ...thread };
    for (const id of ids.slice(1)) {
      expect(overlaps({ ...placed[id]!, width: 320, height: 240 }, card)).toBe(false);
    }
  });
});

describe("placeBoardItem", () => {
  const covers = (at: BoardPoint, size: { w: number; h: number }, rect: BoardRect) =>
    at.x < rect.x + rect.width &&
    rect.x < at.x + size.w &&
    at.y < rect.y + rect.height &&
    rect.y < at.y + size.h;
  const inside = (at: BoardPoint, size: { w: number; h: number }, view: BoardRect) =>
    at.x >= view.x &&
    at.y >= view.y &&
    at.x + size.w <= view.x + view.width &&
    at.y + size.h <= view.y + view.height;

  it("lays images dropped together in a row from the drop point, clear of every card", () => {
    const view = { x: 0, y: 0, width: 2_000, height: 1_200 };
    const sizes = [
      { w: 480, h: 320 },
      { w: 240, h: 480 },
      { w: 480, h: 270 },
    ];
    const row = boardDroppedImageSpots(sizes, { x: 400, y: 300 }, view, []);
    // The first centred where it was dropped, the rest right of it, top edges level.
    expect(row).toEqual([
      { x: 160, y: 140 },
      { x: 664, y: 140 },
      { x: 928, y: 140 },
    ]);
    // A card in the row's way moves the whole row clear of it.
    const card = { x: 700, y: 200, width: 192, height: 144 };
    const moved = boardDroppedImageSpots(sizes, { x: 400, y: 300 }, view, [card]);
    moved.forEach((at, index) => expect(covers(at, sizes[index]!, card)).toBe(false));
    expect(moved.map(({ y }) => y)).toEqual([moved[0]!.y, moved[0]!.y, moved[0]!.y]);
    // One image goes where a pasted one would.
    expect(boardDroppedImageSpots([sizes[0]!], { x: 400, y: 300 }, view, [card])).toEqual([
      boardPointedSpot(sizes[0]!, { x: 400, y: 300 }, view, [card]),
    ]);
  });

  it("puts the next note just right of the last, else below it, else the nearest clear spot", () => {
    const from = { x: 100, y: 50, width: 192, height: 144 };
    const size = { w: 192, h: 144 };
    expect(boardNextNoteSpot(from, size, [from])).toEqual({ x: 316, y: 50 });
    // Something only above or below the row does not push it along.
    const beside = { x: 316, y: 60, width: 192, height: 144 };
    expect(boardNextNoteSpot(from, size, [from, { ...beside, y: 400 }])).toEqual({ x: 316, y: 50 });
    // A note already there, and a wide window after it: below, not past them.
    const window = { x: 520, y: 0, width: 400, height: 400 };
    expect(boardNextNoteSpot(from, size, [from, beside, window])).toEqual({ x: 100, y: 218 });
    // A note sitting over a thread box, which blocks right and below: beside the box, close by.
    const box = { x: 40, y: 0, width: 320, height: 420 };
    const far = { x: 1_000, y: 50, width: 192, height: 144 };
    const taken = [box, from, far];
    const spot = boardNextNoteSpot(from, size, taken);
    expect(
      taken.some(
        (rect) =>
          spot.x < rect.x + rect.width &&
          spot.x + size.w > rect.x &&
          spot.y < rect.y + rect.height &&
          spot.y + size.h > rect.y,
      ),
    ).toBe(false);
    expect(Math.hypot(spot.x - 316, spot.y - 50)).toBeLessThan(size.w);
    expect(spot).toEqual({ x: 388, y: 50 });
    // Right and below taken, the space above free: further along the row, never above.
    const under = { x: 100, y: 218, width: 192, height: 144 };
    expect(boardNextNoteSpot(from, size, [from, beside, under])).toEqual({ x: 532, y: 50 });
    // The whole row taken as far as it scans: the next row down, still never left of the note.
    const wall = { x: 300, y: 0, width: 1_200, height: 150 };
    const next = boardNextNoteSpot(from, size, [from, wall, under]);
    expect(next.x).toBeGreaterThanOrEqual(from.x);
    expect(next.y).toBeGreaterThan(from.y);
    expect(next).toEqual({ x: 308, y: 178 });
    // Nothing clear within reach: below everything.
    const sky = { x: 0, y: 0, width: 3_000, height: 2_000 };
    expect(boardNextNoteSpot(from, size, [sky])).toEqual({ x: 100, y: 2_024 });
  });

  it("centres a new item on the spot asked for when nothing is there", () => {
    expect(placeBoardItem({ w: 200, h: 100 }, { x: 500, y: 300 }, [])).toEqual({ x: 400, y: 250 });
  });

  it("lands a pasted link where the pointer is in view, else mid-view, never on a card", () => {
    const view = { x: 1_000, y: 2_000, width: 1_200, height: 800 };
    const link = boardNewNoteSize("link", "https://linear.app/acme/issue/ENG-1/x");
    // Pointing in view at a clear spot: centred on the pointer.
    expect(boardPointedSpot(link, { x: 1_300, y: 2_300 }, view, [])).toEqual({
      x: 1_300 - link.w / 2,
      y: 2_300 - link.h / 2,
    });
    // The pointer last seen somewhere the view has since panned away from: mid-view instead.
    const middle = boardPointedSpot(link, { x: 0, y: -150 }, view, []);
    expect(middle).toEqual({ x: 1_600 - link.w / 2, y: 2_400 - link.h / 2 });
    expect(boardPointedSpot(link, null, view, [])).toEqual(middle);
    // A card under the pointer: the nearest clear spot, still in view.
    const card = { x: 1_150, y: 2_150, width: 320, height: 300 };
    const beside = boardPointedSpot(link, { x: 1_300, y: 2_300 }, view, [card]);
    expect(covers(beside, link, card)).toBe(false);
    expect(inside(beside, link, view)).toBe(true);
  });

  it("lands a new artifact fully in view, clear of every card and note at its real size", () => {
    const view = { x: 0, y: 0, width: 1280, height: 800 };
    const artifact = boardNewNoteSize("artifact");
    const taken: Array<BoardRect> = [
      // The thread's card, resized and in the middle, with a guest's card and notes around it.
      { x: 440, y: 120, width: 420, height: 560 },
      { x: 80, y: 72, width: 320, height: 240 },
      { x: 900, y: 40, width: 192, height: 300 },
      { x: 900, y: 400, width: 380, height: 440 },
    ];
    const at = placeBoardItem(artifact, { x: 640, y: 400 }, taken, view);
    expect(inside(at, artifact, view)).toBe(true);
    expect(taken.some((rect) => covers(at, artifact, rect))).toBe(false);
  });

  it("keeps searching outward past nearby cards, and past the view when it has no room", () => {
    const view = { x: -200, y: -100, width: 900, height: 600 };
    const note = boardNewNoteSize(undefined);
    const middle = { x: 250, y: 200 };
    const blocker = { x: 100, y: 80, width: 300, height: 240 };
    const at = placeBoardItem(note, middle, [blocker], view);
    expect(covers(at, note, blocker)).toBe(false);
    expect(inside(at, note, view)).toBe(true);
    // A view taken up whole puts the item just outside it, clear, rather than on a card.
    const wall = { x: -200, y: -100, width: 900, height: 600 };
    const crowded = placeBoardItem(note, middle, [wall], view);
    expect(covers(crowded, note, wall)).toBe(false);
    expect(inside(crowded, note, view)).toBe(false);
  });

  it("places a thread box at its own size in a narrow view, clear of a note and the thread card", () => {
    // A board narrowed by the conversation beside it: the thread's card and a resized note.
    const view = { x: 0, y: 0, width: 760, height: 700 };
    const thread = { x: 80, y: 72, width: 320, height: 420 };
    const note = { x: 738, y: 100, width: 252, height: 160 };
    const box = boardNewNoteSize("thread");
    expect(box.w).toBeGreaterThan(boardNewNoteSize(undefined).w);
    const at = placeBoardItem(box, { x: 380, y: 350 }, [thread, note], view);
    expect(covers(at, box, thread)).toBe(false);
    expect(covers(at, box, note)).toBe(false);
  });

  it.each([
    {
      name: "the section selected alone, though the pointer is over another",
      hints: { selected: "note:b", pointer: { x: 100, y: 100 }, lastCard: null },
      into: "b",
    },
    {
      name: "the section the pointer was last over",
      hints: { selected: null, pointer: { x: 100, y: 100 }, lastCard: { x: 900, y: 100 } },
      into: "a",
    },
    {
      name: "the section holding the card last added or selected",
      hints: { selected: null, pointer: { x: 500, y: 600 }, lastCard: { x: 900, y: 100 } },
      into: "b",
    },
    {
      name: "no section when the pointer and the last card are on the open board",
      hints: { selected: null, pointer: { x: 500, y: 600 }, lastCard: null },
      into: null,
    },
    {
      name: "no section out of view",
      hints: { selected: "note:c", pointer: null, lastCard: { x: 3_000, y: 100 } },
      into: null,
    },
  ])("adds a card into $name", ({ hints, into }) => {
    const sections = {
      a: { x: 0, y: 0, width: 400, height: 300 },
      b: { x: 700, y: 0, width: 400, height: 300 },
      c: { x: 2_800, y: 0, width: 400, height: 300 },
    };
    const view = { x: 0, y: 0, width: 1_200, height: 800 };
    expect(
      boardAddSection(
        Object.entries(sections).map(([id, rect]) => ({ ref: `note:${id}`, rect })),
        view,
        hints,
      ),
    ).toEqual(into === null ? null : sections[into as keyof typeof sections]);
  });

  it.each([
    {
      name: "as near the middle of the view as is clear, not in a corner",
      taken: [{ x: 500, y: 330, width: 200, height: 140 }],
      section: null,
      check: (at: BoardPoint, size: { w: number; h: number }) =>
        Math.hypot(at.x + size.w / 2 - 600, at.y + size.h / 2 - 400) < 300,
    },
    {
      name: "into a section's free space, below its title",
      taken: [{ x: 100, y: 100, width: 200, height: 120 }],
      section: { x: 100, y: 60, width: 640, height: 420 },
      check: (at: BoardPoint, size: { w: number; h: number }) =>
        at.x >= 100 && at.x + size.w <= 740 && at.y >= 100 && at.y + size.h <= 480,
    },
    {
      name: "beside a section that is full",
      taken: [{ x: 100, y: 100, width: 640, height: 380 }],
      section: { x: 100, y: 60, width: 640, height: 420 },
      check: (at: BoardPoint) => at.x >= 740,
    },
  ])("adds a card from the toolbar $name", ({ taken, section, check }) => {
    const view = { x: 0, y: 0, width: 1_200, height: 800 };
    const note = boardNewNoteSize(undefined);
    const at = boardAddSpot(note, taken, view, section);
    expect(check(at, note)).toBe(true);
    expect(taken.some((rect) => covers(at, note, rect))).toBe(false);
  });

  it("puts a card made from another right beside it, else below it, never far off", () => {
    const box = { x: 100, y: 100, width: 340, height: 460 };
    const artifact = boardNewNoteSize("artifact");
    expect(besideBoardItem(box, artifact, [box])).toEqual({ x: 480, y: 100 });
    // A snapshot of a link whose right holds the box that reads it goes below the link.
    const neighbour = { x: 470, y: 80, width: 300, height: 300 };
    expect(besideBoardItem(box, artifact, [box, neighbour])).toEqual({ x: 100, y: 600 });
    // Both taken: the clear spot nearest its right, clear of everything and still close.
    const under = { x: 100, y: 580, width: 340, height: 200 };
    const at = besideBoardItem(box, artifact, [box, neighbour, under]);
    expect([box, neighbour, under].some((rect) => covers(at, artifact, rect))).toBe(false);
    expect(Math.hypot(at.x - 480, at.y - 100)).toBeLessThan(500);
  });

  it("puts new boxes for tasks in one column right of them, level with each, a gap apart", () => {
    const box = boardNewNoteSize("thread");
    // Two rows of two tasks, given out of order.
    const tasks = [
      { x: 300, y: 340, width: 192, height: 184 },
      { x: 100, y: 100, width: 192, height: 184 },
      { x: 300, y: 100, width: 192, height: 184 },
      { x: 100, y: 340, width: 192, height: 184 },
    ];
    const selection = boardBounds(tasks)!;
    const spots = boardBoxColumn(selection, tasks, box, tasks);
    expect(new Set(spots.map((at) => at.x))).toEqual(new Set([selection.x + selection.width + 40]));
    // Each box starts level with its task where the one above leaves room, then stacks below it.
    expect(spots.map((at) => at.y)).toEqual([
      100 + (box.h + 40) * 2,
      100,
      100 + box.h + 40,
      100 + (box.h + 40) * 3,
    ]);
    // Something in the way moves the whole column right, keeping the gap.
    const neighbour = { x: 560, y: 900, width: 200, height: 100 };
    const moved = boardBoxColumn(selection, tasks, box, [...tasks, neighbour]);
    expect(new Set(moved.map((at) => at.x))).toEqual(new Set([800]));
    // One box for the whole selection sits level with its top.
    expect(boardBoxColumn(selection, [selection], box, tasks)).toEqual([{ x: 532, y: 100 }]);
  });
});

describe("boardTakenRects", () => {
  const room = { x: 80, y: 72, width: 320, height: 165 };
  const sizeRect = (size: { w: number; h: number }) => ({ width: size.w, height: size.h });
  it.each([
    {
      name: "keeps the room thread's card as tall as it grows",
      drawn: [{ ref: "card:thread", rect: room }],
      board: { positions: {} },
      upcoming: [],
      taken: [{ ...room, height: 420 }],
    },
    {
      name: "keeps a resized card at its size",
      drawn: [{ ref: "card:thread", rect: room }],
      board: { positions: {}, sizes: { thread: { w: 320, h: 165 } } },
      upcoming: [],
      taken: [room],
    },
    {
      name: "keeps a guest's card a card row tall, and notes and pins as drawn",
      drawn: [
        { ref: "card:guest:g1", rect: { x: 440, y: 72, width: 320, height: 120 } },
        { ref: "note:a", rect: { x: 0, y: 400, width: 192, height: 90 } },
      ],
      board: { positions: {} },
      upcoming: [],
      taken: [
        { x: 440, y: 72, width: 320, height: 240 },
        { x: 0, y: 400, width: 192, height: 90 },
      ],
    },
    {
      name: "reserves the grid slot a guest's agent card will take",
      drawn: [],
      board: { positions: {} },
      upcoming: ["agent:g1"],
      taken: [{ x: 800, y: 72, width: 320, height: 240 }],
    },
    {
      name: "reserves an upcoming card where it was saved",
      drawn: [],
      board: { positions: { "agent:g1": { x: 1000, y: 900 } } },
      upcoming: ["agent:g1"],
      taken: [{ x: 1000, y: 900, width: 320, height: 240 }],
    },
    {
      name: "keeps clear of a note not drawn yet, such as one just added or a hidden resolved pin",
      drawn: [{ ref: "note:a", rect: { x: 0, y: 400, width: 192, height: 90 } }],
      board: {
        positions: {},
        notes: [
          { id: "a", text: "", x: 0, y: 400 },
          { id: "b", text: "", x: 600, y: 600, kind: "thread" as const },
          { id: "c", text: "", x: 40, y: 40, kind: "comment" as const, resolved: true as const },
        ],
      },
      upcoming: [],
      taken: [
        { x: 0, y: 400, width: 192, height: 90 },
        { x: 600, y: 600, ...sizeRect(boardNewNoteSize("thread")) },
        { x: 40, y: 40, ...sizeRect(boardNewNoteSize("comment")) },
      ],
    },
    {
      name: "leaves a section free to land in",
      drawn: [],
      board: {
        positions: {},
        notes: [
          { id: "s", text: "Plan", x: 0, y: 0, section: true as const, size: { w: 640, h: 420 } },
        ],
      },
      upcoming: [],
      taken: [],
    },
  ])("$name", ({ drawn, board, upcoming, taken }) => {
    expect(
      boardTakenRects(drawn, { notes: [], ...board }, ["thread", "guest:g1"], upcoming),
    ).toEqual(taken);
  });

  it("puts a new box clear of the room thread's card as it will grow, not as it is drawn", () => {
    // Too narrow for the box beside the card: it has to go under it.
    const view = { x: 0, y: 0, width: 520, height: 1_000 };
    const box = boardNewNoteSize("thread");
    const taken = boardTakenRects(
      [{ ref: "card:thread", rect: room }],
      { positions: {}, notes: [] },
      ["thread"],
      [],
    );
    const at = placeBoardItem(box, { x: 260, y: 400 }, taken, view);
    const grown = { ...room, height: 420 };
    expect(
      at.x < grown.x + grown.width &&
        grown.x < at.x + box.w &&
        at.y < grown.y + grown.height &&
        grown.y < at.y + box.h,
    ).toBe(false);
  });
});

describe("resolveBoard", () => {
  const thread = { kind: "card", id: "thread" } as const;
  const room = (x: number): RoomBoard => ({ positions: { thread: { x, y: 0 } }, notes: [] });

  it("shows a drag over the room's copy, then the room's copy once it moves on", () => {
    const dragging = putBoardEdit(room(0), NO_BOARD_EDITS, thread, { x: 40.4, y: 0 }, true);
    // Someone else moving the card does not pull it from under the pointer.
    expect(resolveBoard(room(900), dragging).positions.thread).toEqual({ x: 40.4, y: 0 });

    const dropped = settleBoardValue({ x: 40.4, y: 0 });
    const sent = putBoardEdit(room(0), dragging, thread, dropped, false);
    expect(boardEditsUnsent(room(0), dragging)).toBe(true);
    expect(boardEditsUnsent(room(0), sent)).toBe(true);
    // A card dropped back where it was is already on the board, though the edit stays.
    const back = putBoardEdit(room(0), NO_BOARD_EDITS, thread, { x: 0, y: 0 }, false);
    expect(settleBoardEdits(room(0), back)).toBe(back);
    expect(boardEditsUnsent(room(0), back)).toBe(false);
    const gone = { kind: "note", id: "gone" } as const;
    expect(
      boardEditsUnsent(room(0), putBoardEdit(room(0), NO_BOARD_EDITS, gone, null, false)),
    ).toBe(false);
    expect(boardChangeOf(thread, dropped)).toEqual({
      type: "card.move",
      cardId: "thread",
      x: 40,
      y: 0,
    });
    // Until the server answers, the card stays where it was dropped.
    expect(resolveBoard(room(0), sent).positions.thread).toEqual({ x: 40, y: 0 });
    // What only the server writes, such as an agent's turns, shows through the edits.
    const turn = { id: "run:1", boxId: "box", at: "2026-11-15T00:00:00.000Z", cards: [] };
    expect(resolveBoard({ ...room(0), agentTurns: [turn] }, sent).agentTurns).toEqual([turn]);
    // A later move by someone else wins, and the edit is forgotten on the next one.
    expect(resolveBoard(room(900), sent).positions.thread).toEqual({ x: 900, y: 0 });
    const note = { kind: "note", id: "n" } as const;
    expect(Object.keys(putBoardEdit(room(900), sent, note, null, false))).toEqual(["note:n"]);
  });

  it("shows words being typed over where the room's copy has the note now, in its colour", () => {
    const target = { kind: "note", id: "n" } as const;
    const written = { id: "n", text: "Gamma", x: 0, y: 0 };
    const stored: RoomBoard = { positions: {}, notes: [written] };
    const typing = putBoardEdit(
      stored,
      NO_BOARD_EDITS,
      target,
      { ...written, text: "T-start" },
      true,
      true,
    );
    const moved: RoomBoard = {
      positions: {},
      notes: [{ ...written, x: 130, size: { w: 300, h: 200 }, color: "pink" }],
    };
    expect(resolveBoard(moved, typing).notes).toEqual([
      { id: "n", text: "T-start", x: 130, y: 0, size: { w: 300, h: 200 }, color: "pink" },
    ]);
    // Let go, it stands in until the room answers, still where the room has it.
    const sent = putBoardEdit(
      moved,
      typing,
      target,
      { ...written, text: "T-start more" },
      false,
      true,
    );
    expect(resolveBoard(moved, sent).notes[0]).toMatchObject({ text: "T-start more", x: 130 });
    // A drag of it shows where it is dragged.
    const dragged = putBoardEdit(stored, NO_BOARD_EDITS, target, { ...written, x: 40 }, true);
    expect(resolveBoard(moved, dragged).notes[0]).toMatchObject({ x: 40 });
  });

  it("takes back a refused edit, unless a newer one replaced it", () => {
    const first = { x: 5, y: 5 };
    const sent = putBoardEdit(room(0), NO_BOARD_EDITS, thread, first, false);
    expect(dropBoardEdit(sent, thread, { x: 5, y: 5 })).toBe(sent);
    expect(resolveBoard(room(0), dropBoardEdit(sent, thread, first)).positions.thread).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("adds, rewrites and removes notes over the room's copy", () => {
    const target = { kind: "note", id: "n" } as const;
    const written = { id: "n", text: "Ship Friday", x: 1, y: 2 };
    const added = putBoardEdit(EMPTY_ROOM_BOARD, NO_BOARD_EDITS, target, written, false);
    expect(resolveBoard(EMPTY_ROOM_BOARD, added).notes).toEqual([written]);
    const stored: RoomBoard = { positions: {}, notes: [written] };
    const typing = putBoardEdit(stored, added, target, { ...written, text: "Ship Monday" }, true);
    expect(resolveBoard(stored, typing).notes[0]?.text).toBe("Ship Monday");
    // Typed in before the room has it, a new note still shows; once someone else deletes it, not.
    const early = putBoardEdit(EMPTY_ROOM_BOARD, added, target, { ...written, text: "Ship" }, true);
    expect(resolveBoard(EMPTY_ROOM_BOARD, early).notes).toHaveLength(1);
    expect(settleBoardEdits(EMPTY_ROOM_BOARD, typing)).toEqual(NO_BOARD_EDITS);
    const removed = putBoardEdit(stored, typing, target, null, false);
    expect(resolveBoard(stored, removed).notes).toEqual([]);
    expect(boardChangeOf(target, null)).toEqual({ type: "note.remove", noteId: "n" });
    // A colour shows until the room's copy has it, and is sent with the note.
    const green = { ...written, color: "green" as const };
    const coloured = putBoardEdit(stored, NO_BOARD_EDITS, target, green, false);
    expect(settleBoardEdits(stored, coloured)).toBe(coloured);
    expect(resolveBoard(stored, coloured).notes).toEqual([green]);
    expect(boardChangeOf(target, green)).toMatchObject({ type: "note.put", color: "green" });
    expect(boardChangeOf(target, green)).not.toHaveProperty("framed");
    // Where a note points in a page is sent with it, as the page said it.
    const mark = { selector: "a.cta", tag: "a" };
    expect(boardChangeOf(target, { ...written, mark })).toMatchObject({ mark });
    // A link card's page shows until the room's copy has it too, at a size a page is usable at,
    // and hiding it or undoing either says so, which only a link card's change does.
    const link = { id: "n", text: "", x: 0, y: 0, kind: "link" as const, url: "https://a.dev" };
    const linked: RoomBoard = { positions: {}, notes: [link] };
    const page = { ...link, framed: true as const };
    const framed = putBoardEdit(linked, NO_BOARD_EDITS, target, page, false);
    expect(settleBoardEdits(linked, framed)).toBe(framed);
    expect(settleBoardEdits({ ...linked, notes: [page] }, framed)).toEqual(NO_BOARD_EDITS);
    expect(boardChangeOf(target, page)).toMatchObject({ framed: true });
    expect(boardChangeOf(target, link)).toMatchObject({ framed: false });
    // A section's lock is said only when it changes, so a move from a page that has not seen
    // someone's lock never unlocks it.
    const section = { id: "n", text: "Plan", x: 0, y: 0, section: true as const };
    const locked = { ...section, locked: true as const };
    expect(boardChangeOf(target, locked, section)).toMatchObject({ locked: true });
    expect(boardChangeOf(target, section, locked)).toMatchObject({ locked: false });
    expect(boardChangeOf(target, { ...section, x: 9 }, section)).not.toHaveProperty("locked");
    expect(boardChangeOf(target, { ...locked, text: "P" }, locked)).not.toHaveProperty("locked");
    expect(boardNoteSize(page)?.w).toBeGreaterThan(boardNoteSize(link)?.w ?? 0);
    expect(boardNoteSize({ ...page, size: { w: 300, h: 200 } })).toEqual({ w: 300, h: 200 });
  });

  it("draws an arrow at once, and a note taken off takes its arrows", () => {
    const note = { id: "n", text: "Ship", x: 0, y: 0 };
    const stored: RoomBoard = { positions: {}, notes: [note] };
    const arrow = { kind: "edge", id: "e" } as const;
    const value = { id: "e", from: "note:n", to: "card:thread" };
    const drawn = putBoardEdit(stored, NO_BOARD_EDITS, arrow, value, false);
    expect(resolveBoard(stored, drawn).edges).toEqual([value]);
    expect(boardChangeOf(arrow, value)).toEqual({
      type: "edge.put",
      edgeId: "e",
      from: "note:n",
      to: "card:thread",
    });
    // The server's copy stands in for the edit, whatever order it wrote the fields in.
    const linked: RoomBoard = {
      ...stored,
      edges: [{ to: "card:thread", from: "note:n", id: "e" }],
    };
    expect(resolveBoard(linked, drawn).edges).toHaveLength(1);
    // Someone else drew the same line first: the server keeps theirs and takes this one as done.
    const theirs: RoomBoard = {
      ...stored,
      edges: [{ id: "f", from: "note:n", to: "card:thread" }],
    };
    expect(resolveBoard(theirs, drawn).edges).toEqual(theirs.edges);
    const gone = putBoardEdit(linked, drawn, { kind: "note", id: "n" }, null, false);
    expect(resolveBoard(linked, gone).edges).toEqual([]);
    expect(boardChangeOf(arrow, null)).toEqual({ type: "edge.remove", edgeId: "e" });

    // A new line can start as an elbow; one already there only changes its shape.
    const elbow = { ...value, shape: "elbow" as const };
    expect(boardChangeOf(arrow, elbow, null)).toMatchObject({ type: "edge.put", shape: "elbow" });
    expect(boardChangeOf(arrow, elbow, value)).toEqual({
      type: "edge.shape",
      edgeId: "e",
      shape: "elbow",
    });
    expect(boardChangeOf(arrow, value, elbow)).toMatchObject({ shape: "curve" });
    // A label goes with a new line, and one already there changes only its label.
    const labelled = { ...value, label: "then" };
    expect(boardChangeOf(arrow, labelled, null)).toMatchObject({ type: "edge.put", label: "then" });
    expect(boardChangeOf(arrow, labelled, value)).toEqual({
      type: "edge.label",
      edgeId: "e",
      label: "then",
    });
    expect(boardChangeOf(arrow, value, labelled)).toEqual({
      type: "edge.label",
      edgeId: "e",
      label: "",
    });
    const named = putBoardEdit(linked, NO_BOARD_EDITS, arrow, labelled, false);
    expect(settleBoardEdits(linked, named)).toBe(named);
    expect(settleBoardEdits({ ...stored, edges: [labelled] }, named)).toEqual({});
    // The new shape shows until the room's copy has it, and undo puts the old one back.
    const bent = putBoardEdit(linked, NO_BOARD_EDITS, arrow, elbow, false);
    expect(resolveBoard(linked, bent).edges).toEqual([elbow]);
    const taken: RoomBoard = { ...stored, edges: [elbow] };
    expect(settleBoardEdits(taken, bent)).toEqual({});
    expect(
      boardHistoryChanges(taken, [{ target: arrow, before: value, after: elbow }], "undo"),
    ).toEqual([{ target: arrow, value }]);
  });

  it("never shows an edit again once the room's copy moved past it and came back", () => {
    const note = { id: "n", text: "Ship", x: 0, y: 0 };
    const stored: RoomBoard = { positions: { thread: { x: 0, y: 0 } }, notes: [note] };
    const value = { id: "e", from: "note:n", to: "card:thread" };
    const drawn = putBoardEdit(stored, NO_BOARD_EDITS, { kind: "edge", id: "e" }, value, false);
    const moved = putBoardEdit(stored, drawn, thread, { x: 40, y: 0 }, false);
    expect(settleBoardEdits(stored, moved)).toBe(moved);
    // The room takes both, then the owner deletes the line and someone moves the card back.
    const taken: RoomBoard = { ...stored, positions: { thread: { x: 40, y: 0 } }, edges: [value] };
    const settled = settleBoardEdits(taken, moved);
    expect(settled).toEqual(NO_BOARD_EDITS);
    expect(resolveBoard(stored, settled)).toMatchObject({
      positions: { thread: { x: 0, y: 0 } },
      edges: [],
    });
  });

  it("keeps an undo over its own earlier changes as the room takes them, so redo is not skipped", () => {
    const target = { kind: "note", id: "n" } as const;
    const empty = { id: "n", text: "", x: 0, y: 0 };
    const typed = { ...empty, text: "Ship it" };
    const at = (notes: ReadonlyArray<RoomBoardNote>): RoomBoard => ({ positions: {}, notes });
    // A new note, typed in with a pause that saved part of it, then taken back at once.
    const added = putBoardEdit(at([]), NO_BOARD_EDITS, target, empty, false);
    const typing = boardEditSent(
      putBoardEdit(at([]), added, target, { ...empty, text: "Ship" }, true),
      target,
      { ...empty, text: "Ship" },
    );
    const written = putBoardEdit(at([]), typing, target, typed, false);
    let edits = putBoardEdit(at([]), written, target, null, false);
    const history = [{ target, before: null, after: typed }];
    // The room catches up with the add and the typing before it takes the undo.
    for (const room of [at([empty]), at([{ ...empty, text: "Ship" }]), at([typed])]) {
      edits = settleBoardEdits(room, edits);
      expect(resolveBoard(room, edits).notes).toEqual([]);
      expect(boardHistoryChanges(resolveBoard(room, edits), history, "redo")).not.toBeNull();
    }
    expect(settleBoardEdits(at([]), edits)).toEqual(NO_BOARD_EDITS);
  });

  it("shows a line drawn again over the one going away, in the queue the removal went in", () => {
    const note = { id: "n", text: "Ship", x: 0, y: 0 };
    const old = { id: "e", from: "note:n", to: "card:thread" };
    const stored: RoomBoard = { positions: {}, notes: [note], edges: [old] };
    const again = { id: "f", from: "note:n", to: "card:thread" };
    const removed = putBoardEdit(stored, NO_BOARD_EDITS, { kind: "edge", id: "e" }, null, false);
    const redrawn = putBoardEdit(stored, removed, { kind: "edge", id: "f" }, again, false);
    expect(resolveBoard(stored, redrawn).edges).toEqual([again]);
    // Drawn first and removed after, the order the edits sit in does not hide it either.
    const reversed = putBoardEdit(
      stored,
      putBoardEdit(stored, NO_BOARD_EDITS, { kind: "edge", id: "f" }, again, false),
      { kind: "edge", id: "e" },
      null,
      false,
    );
    expect(resolveBoard(stored, reversed).edges).toEqual([again]);
    expect(boardChangeQueueKey(stored, { kind: "edge", id: "e" }, null)).toBe(
      boardChangeQueueKey(stored, { kind: "edge", id: "f" }, again),
    );
    expect(boardChangeQueueKey(stored, thread, { x: 1, y: 1 })).toBe("card:thread");
  });

  it("resizes a card or a note while held, within the room's bounds, and sends it on release", () => {
    const size = { kind: "size", id: "thread" } as const;
    const held = putBoardEdit(room(0), NO_BOARD_EDITS, size, { w: 401.6, h: 90 }, true);
    expect(resolveBoard(room(0), held).sizes?.thread).toEqual({ w: 401.6, h: 90 });
    const dropped = settleBoardValue({ w: 401.6, h: 90 });
    expect(dropped).toEqual({ w: 402, h: ROOM_BOARD_MIN_CARD_SIZE });
    expect(boardChangeOf(size, { w: 99_999, h: 300 })).toEqual({
      type: "card.resize",
      cardId: "thread",
      w: ROOM_BOARD_MAX_CARD_SIZE,
      h: 300,
    });
    // The room taking it puts the edit away; a resize does not move the card.
    const sent = putBoardEdit(room(0), held, size, dropped, false);
    const resized: RoomBoard = { ...room(0), sizes: { thread: dropped } };
    expect(resolveBoard(resized, sent).sizes?.thread).toEqual(dropped);
    expect(resolveBoard(resized, sent).positions.thread).toEqual({ x: 0, y: 0 });

    // A side moves one edge and a corner two; the opposite edges stay, so a left or top edge
    // moves the card's origin, and an axis with no moving edge ignores the pointer.
    const card = { x: 100, y: 50, width: 300, height: 200 };
    const by = (edges: BoardResizeEdges) => resizeBoardRect(card, edges, -40, 25);
    expect(
      [
        { y: "start" },
        { x: "end" },
        { y: "end" },
        { x: "start" },
        { x: "start", y: "start" },
        { x: "end", y: "start" },
        { x: "end", y: "end" },
        { x: "start", y: "end" },
      ].map((edges) => by(edges as BoardResizeEdges)),
    ).toEqual([
      { x: 100, y: 75, size: { w: 300, h: 175 } },
      { x: 100, y: 50, size: { w: 260, h: 200 } },
      { x: 100, y: 50, size: { w: 300, h: 225 } },
      { x: 60, y: 50, size: { w: 340, h: 200 } },
      { x: 60, y: 75, size: { w: 340, h: 175 } },
      { x: 100, y: 75, size: { w: 260, h: 175 } },
      { x: 100, y: 50, size: { w: 260, h: 225 } },
      { x: 60, y: 50, size: { w: 340, h: 225 } },
    ]);
    // At the bounds the moving edges stop without pushing the card along.
    expect(resizeBoardRect(card, { x: "start", y: "start" }, 250, 500)).toEqual({
      x: 400 - ROOM_BOARD_MIN_CARD_SIZE,
      y: 250 - ROOM_BOARD_MIN_CARD_SIZE,
      size: { w: ROOM_BOARD_MIN_CARD_SIZE, h: ROOM_BOARD_MIN_CARD_SIZE },
    });
    expect(resizeBoardRect(card, { x: "end", y: "end" }, -250, -500)).toEqual({
      x: 100,
      y: 50,
      size: { w: ROOM_BOARD_MIN_CARD_SIZE, h: ROOM_BOARD_MIN_CARD_SIZE },
    });
    expect(resizeBoardRect(card, { y: "start" }, 0, -50_000)).toEqual({
      x: 100,
      y: 250 - ROOM_BOARD_MAX_CARD_SIZE,
      size: { w: 300, h: ROOM_BOARD_MAX_CARD_SIZE },
    });
    expect(resizeBoardRect(card, { x: "start" }, -50_000, 0).x).toBe(
      400 - ROOM_BOARD_MAX_CARD_SIZE,
    );
    expect(resizeBoardRect(card, { x: "start" }, -50_000, 0, ROOM_BOARD_MAX_SECTION_SIZE).x).toBe(
      400 - ROOM_BOARD_MAX_SECTION_SIZE,
    );
    // An image card keeps its picture's shape inside its edge and caption line (10 across, 32
    // down): new, at most 480 across, a tiny one grown to a card's least; resized, by the side
    // dragged.
    const photo = { w: 4000, h: 3000 };
    expect(boardImageCardSize(photo)).toEqual({ w: 490, h: 392 });
    expect(boardImageCardSize({ w: 2, h: 1 })).toEqual({ w: 250, h: 152 });
    expect(boardImageCardSize(photo, { size: { w: 810, h: 100 }, byWidth: true })).toEqual({
      w: 810,
      h: 632,
    });
    expect(boardImageCardSize(photo, { size: { w: 800, h: 332 }, byWidth: false })).toEqual({
      w: 410,
      h: 332,
    });
    // A note's move and resize from its top-left corner are one value: one change, one undo step.
    const dragged = resizeBoardRect(card, { x: "start", y: "start" }, -40, -20);
    const moved = settleBoardValue({ id: "n", text: "", ...dragged });
    expect(boardChangeOf({ kind: "note", id: "n" }, moved)).toMatchObject({
      type: "note.put",
      x: 60,
      y: 30,
      size: { w: 340, h: 220 },
    });

    const note = { id: "n", text: "Ship", x: 0.4, y: 0, size: { w: 250.2, h: 30_000 } };
    const settled = settleBoardValue(note);
    expect(settled.size).toEqual({ w: 250, h: ROOM_BOARD_MAX_CARD_SIZE });
    const put = boardChangeOf({ kind: "note", id: "n" }, settled);
    expect(put).toMatchObject({
      type: "note.put",
      x: 0,
      size: { w: 250, h: ROOM_BOARD_MAX_CARD_SIZE },
    });
    // A section goes further than a card; a host from before either refuses both.
    expect(settleBoardValue({ ...note, section: true as const }).size?.h).toBe(
      ROOM_BOARD_MAX_SECTION_SIZE,
    );
    expect(boardChangeOutgrowsOlderHosts(put)).toBe("size");
    expect(
      boardChangeOutgrowsOlderHosts(
        boardChangeOf({ kind: "note", id: "n" }, { ...note, size: { w: 1_600, h: 900 } }),
      ),
    ).toBe(null);
    expect(boardChangeOutgrowsOlderHosts(boardChangeOf(size, { w: 1_601, h: 300 }))).toBe("size");
    expect(boardChangeOutgrowsOlderHosts({ type: "edge.label", edgeId: "e", label: "x" })).toBe(
      "label",
    );
    // So does a text longer than they took.
    const long = (text: string) =>
      boardChangeOutgrowsOlderHosts(
        boardChangeOf({ kind: "note", id: "n" }, { ...note, size: { w: 300, h: 300 }, text }),
      );
    expect(long("x".repeat(ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH))).toBe(null);
    expect(long("x".repeat(ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH + 1))).toBe("text");
  });

  it("knows a new page past six is one an older host refuses", () => {
    const pages = Array.from({ length: 6 }, (_, index) => ({
      id: `page-${index}`,
      text: "",
      x: 0,
      y: 0,
      kind: "artifact" as const,
    }));
    const board: RoomBoard = { positions: {}, notes: pages };
    const put = (noteId: string, kind: "artifact" | "comment" = "artifact"): RoomBoardChange => ({
      type: "note.put",
      noteId,
      text: "",
      x: 0,
      y: 0,
      kind,
    });
    expect(boardChangeOutgrowsOlderPageCap(board, put("page-new"))).toBe(true);
    expect(boardChangeOutgrowsOlderPageCap(board, put("page-0"))).toBe(false);
    expect(boardChangeOutgrowsOlderPageCap(board, put("note", "comment"))).toBe(false);
    expect(
      boardChangeOutgrowsOlderPageCap({ ...board, notes: pages.slice(1) }, put("page-new")),
    ).toBe(false);
  });

  it("keeps what the owner's server wrote into a note while this person edits it", () => {
    const target = { kind: "note", id: "a" } as const;
    const empty = { id: "a", text: "Plan", x: 0, y: 0, kind: "artifact" as const };
    const typing = putBoardEdit(
      { positions: {}, notes: [empty] },
      NO_BOARD_EDITS,
      target,
      { ...empty, text: "Release plan" },
      true,
    );
    const artifact = { body: "# Plan", turnId: "t1", updatedAt: "2026-11-12T00:00:00.000Z" };
    const written: RoomBoard = { positions: {}, notes: [{ ...empty, artifact }] };
    expect(resolveBoard(written, typing).notes[0]).toEqual({
      ...empty,
      text: "Release plan",
      artifact,
    });
    // A thread box keeps the turns its server wrote while someone renames it.
    const box = { id: "a", text: "", x: 0, y: 0, kind: "thread" as const };
    const naming = putBoardEdit(
      { positions: {}, notes: [box] },
      NO_BOARD_EDITS,
      target,
      { ...box, text: "Pricing" },
      true,
    );
    const thread = {
      turns: [{ id: "t1", prompt: "Hi", reply: "Hello", at: "2026-11-12T00:00:00.000Z" }],
    };
    expect(resolveBoard({ positions: {}, notes: [{ ...box, thread }] }, naming).notes[0]).toEqual({
      ...box,
      text: "Pricing",
      thread,
    });
    // A comment thread keeps the replies and the resolving that land while its pin is dragged.
    const pin = { id: "a", text: "Ship it?", x: 0, y: 0, kind: "comment" as const };
    const dragging = putBoardEdit(
      { positions: {}, notes: [pin] },
      NO_BOARD_EDITS,
      target,
      { ...pin, x: 40 },
      true,
    );
    const replies = [{ id: "r", text: "Not yet", at: "2026-11-13T00:00:00.000Z" }];
    const reactions = [{ emoji: "👍" as const }];
    const answered: RoomBoard = {
      positions: {},
      notes: [{ ...pin, replies, resolved: true, reactions }],
    };
    expect(resolveBoard(answered, dragging).notes[0]).toEqual({
      ...pin,
      x: 40,
      replies,
      resolved: true,
      reactions,
    });
  });

  it("sends a task whole, so clearing its assignee or due day reaches the room", () => {
    const task = { id: "t", text: "Fix login", x: 1, y: 2, kind: "task" as const };
    const target = { kind: "note", id: "t" } as const;
    expect(boardChangeOf(target, { ...task, done: true })).toEqual({
      type: "note.put",
      noteId: "t",
      text: "Fix login",
      x: 1,
      y: 2,
      kind: "task",
      done: true,
      status: "done",
      due: null,
      priority: null,
      assignee: null,
    });
    // Ticked on the board while in progress, its status says done with it.
    expect(
      boardChangeOf(target, { ...task, done: true, status: "doing", order: 3, due: "2026-12-01" }),
    ).toMatchObject({ done: true, status: "done", order: 3, due: "2026-12-01" });
    expect(boardChangeOf(target, { ...task, status: "doing" })).toMatchObject({
      done: false,
      status: "doing",
    });
    const assigned: RoomBoard = {
      positions: {},
      notes: [{ ...task, assignee: { guestId: GuestId.make("sam") } }],
    };
    // Unassigning differs from the room's copy, so it shows until the server answers.
    const cleared = putBoardEdit(assigned, NO_BOARD_EDITS, target, task, false);
    expect(resolveBoard(assigned, cleared).notes[0]?.assignee).toBeUndefined();
  });
});

describe("boardNoteChange", () => {
  const target = { kind: "note", id: "n" } as const;
  const stored = { id: "n", text: "Gamma", x: 0, y: 0 };
  it.each([
    {
      name: "a move, which keeps the words its page shows",
      value: { ...stored, x: 130 },
      over: undefined,
      sent: { x: 130, text: "Gamma", keeps: "text" },
    },
    {
      name: "a recolour, the same",
      value: { ...stored, color: "pink" as const },
      over: undefined,
      sent: { color: "pink", keeps: "text" },
    },
    {
      name: "typing, which keeps the rest its page shows and names what it was typed over",
      value: { ...stored, text: "Gamma T" },
      over: "Gamma",
      sent: { text: "Gamma T", keeps: "rest", textWas: "Gamma" },
    },
    {
      name: "words put back, as Undo does, which keep the rest",
      value: { ...stored, text: "Before" },
      over: undefined,
      sent: { text: "Before", keeps: "rest" },
    },
    {
      name: "typing in a note this person also moved, whole and still checked",
      value: { ...stored, text: "Gamma T", x: 40 },
      over: "Gamma",
      sent: { text: "Gamma T", x: 40, textWas: "Gamma" },
    },
  ])("$name", ({ value, over, sent }) => {
    const change = boardNoteChange(target, value, stored, over);
    // An edit, which a note removed meanwhile does not take.
    expect(change).toMatchObject({ type: "note.put", noteId: "n", ...sent, existing: true });
    if (!("keeps" in sent)) expect(change).not.toHaveProperty("keeps");
    if (!("textWas" in sent)) expect(change).not.toHaveProperty("textWas");
  });

  it("says only what a move or a tick changed, so it keeps what anyone changed meanwhile", () => {
    const task = {
      id: "n",
      text: "Ship",
      x: 0,
      y: 0,
      kind: "task" as const,
      size: { w: 200, h: 120 },
      assignee: { guestId: GuestId.make("guest:priya") },
      due: "2026-12-24",
    };
    const sent = { type: "note.put", noteId: "n", text: "Ship", kind: "task", existing: true };
    const moved = boardNoteChange(target, { ...task, x: 40 }, task, undefined);
    expect(moved).toEqual({ ...sent, x: 40, y: 0, keeps: "text" });
    const ticked = boardNoteChange(target, { ...task, done: true }, task, undefined);
    expect(ticked).toEqual({ ...sent, x: 0, y: 0, done: true, status: "done", keeps: "text" });
    expect(boardNoteMoveOf(moved)).toEqual({ noteId: "n", x: 40, y: 0 });
    expect(boardNoteMoveOf(ticked)).toBeUndefined();
    const text = { id: "t", text: "Plan", x: 0, y: 0, textStyle: { size: "medium" as const } };
    const bolded = boardNoteChange(
      target,
      { ...text, textStyle: { size: "medium", bold: true } },
      text,
      undefined,
    );
    expect(boardNoteMoveOf(bolded)).toBeUndefined();
  });

  it("writes a new note whole, and other cards' changes as before", () => {
    expect(boardNoteChange(target, stored, undefined, "")).toEqual({
      ...boardChangeOf(target, stored),
      textWas: "",
    });
    expect(boardNoteChange(target, null, stored, "Gamma")).toEqual({
      type: "note.remove",
      noteId: "n",
    });
  });
});

describe("boardMovesTogether", () => {
  it("sends moves as one change for each so many, and a lone one as it is", () => {
    const moves = Array.from({ length: ROOM_BOARD_MOVE_MAX_NOTES + 1 }, (_, index) => {
      const move = { noteId: `n${index}`, x: index, y: 2 };
      return { move, change: { type: "note.put", text: "", keeps: "text", ...move } as const };
    });
    const parts = boardMovesTogether(moves);
    expect(parts.map((part) => part.items.length)).toEqual([ROOM_BOARD_MOVE_MAX_NOTES, 1]);
    expect(parts[0]?.change).toEqual({
      type: "notes.move",
      moves: moves.slice(0, ROOM_BOARD_MOVE_MAX_NOTES).map(({ move }) => move),
    });
    expect(parts[1]?.change).toBe(moves.at(-1)?.change);
  });
});

describe("boardPresenceWithin", () => {
  const at = { x: 1, y: 1 };
  const size = (presence: BoardPresence) =>
    new TextEncoder().encode(JSON.stringify(presence)).byteLength;
  it("sends what fits as it is, and a note's text too long to fit as typing without it", () => {
    const short = { at, drag: { items: [{ ref: "note:a", text: "Hi" }] } };
    expect(boardPresenceWithin(short, ROOM_CURSOR_MAX_BYTES)).toBe(short);
    const long = {
      at,
      drag: {
        items: [
          { ref: "note:a", text: "é".repeat(150) },
          { ref: "note:b", text: "Hi" },
        ],
      },
    };
    const fitted = boardPresenceWithin(long, ROOM_CURSOR_MAX_BYTES);
    expect(fitted.drag?.items).toEqual([{ ref: "note:a" }, { ref: "note:b", text: "Hi" }]);
    expect(size(fitted)).toBeLessThanOrEqual(ROOM_CURSOR_MAX_BYTES);
  });

  it("leaves out the cards past what fits of a drag of many", () => {
    const items = Array.from({ length: 20 }, (_, index) => ({
      ref: `note:n${index}`,
      x: 100_000,
      y: 100_000,
    }));
    const fitted = boardPresenceWithin({ at, drag: { items } }, ROOM_CURSOR_MAX_BYTES);
    expect(size(fitted)).toBeLessThanOrEqual(ROOM_CURSOR_MAX_BYTES);
    expect(fitted.drag?.items).toEqual(items.slice(0, fitted.drag?.items.length));
    expect(fitted.drag?.items.length).toBeGreaterThan(0);
  });
});

describe("boardChangeQueue", () => {
  it("sends a new note's text only once the room has the empty note it fills", async () => {
    const queue = boardChangeQueue();
    const started: Array<string> = [];
    let roomTakesNote: (taken: boolean) => void = () => {};
    const added = queue("note:n", () => {
      started.push("add note");
      return new Promise<boolean>((resolve) => {
        roomTakesNote = resolve;
      });
    });
    const written = queue("note:n", async () => {
      started.push("write text");
      return true;
    });
    // Another card does not wait on this note.
    await queue("card:thread", async () => {
      started.push("move card");
      return true;
    });
    expect(started).toEqual(["add note", "move card"]);
    roomTakesNote(true);
    expect([await added, await written]).toEqual([true, true]);
    expect(started).toEqual(["add note", "move card", "write text"]);
  });

  it("holds a change from when it is queued until the room answers it", async () => {
    let held = 0;
    const queue = boardChangeQueue(() => {
      held += 1;
      return () => {
        held -= 1;
      };
    });
    let roomTakesRemove: (taken: boolean) => void = () => {};
    const answer = new Promise<boolean>((resolve) => {
      roomTakesRemove = resolve;
    });
    const removed = queue("note:n", () => answer);
    // A redo pressed right after the undo waits behind it, not yet sent: leaving now loses it.
    const redone = queue("note:n", async () => true);
    expect(held).toBe(2);
    roomTakesRemove(true);
    await removed;
    await redone;
    expect(held).toBe(0);
  });

  it("sends the changes still waiting as the page goes away, in order, and not again", async () => {
    const queue = boardChangeQueue();
    const sent: Array<string> = [];
    const flushed: Array<RoomBoardChange> = [];
    const put = (noteId: string, text: string): RoomBoardChange => ({
      type: "note.put",
      noteId,
      text,
      x: 0,
      y: 0,
    });
    const send = (change: RoomBoardChange) => () => {
      sent.push(JSON.stringify(change));
      return Promise.resolve(true);
    };
    const enqueue = (key: string | ReadonlyArray<string>, change: RoomBoardChange) =>
      queue(key, send(change), change);
    let roomTakesAdd: (taken: boolean) => void = () => {};
    let addSent: () => void = () => {};
    const adding = new Promise<void>((resolve) => {
      addSent = resolve;
    });
    const added = queue(
      "note:c",
      () => {
        addSent();
        return new Promise<boolean>((resolve) => {
          roomTakesAdd = resolve;
        });
      },
      put("c", "third"),
    );
    await adding;
    const undo = { type: "note.remove", noteId: "c" } as const;
    const redo = put("c", "third");
    const react = { type: "note.react", noteId: "c", emoji: "👍" } as const;
    const afterReact = put("c", "edited");
    const settle = queue("note:a", () => Promise.resolve(true));
    const behindSettle = put("a", "first");
    const line = { type: "edge.put", edgeId: "e", from: "note:b", to: "note:c" } as const;
    const tooBig = put("b", "x".repeat(300));
    const results = [
      enqueue("note:c", undo),
      enqueue("note:c", redo),
      enqueue("note:c", react),
      enqueue("note:c", afterReact),
      enqueue("note:a", behindSettle),
      enqueue("note:b", tooBig),
      enqueue(["note:b", "note:c"], line),
      enqueue("note:d", put("d", "fourth")),
    ];
    const requests: Array<number> = [];
    const flushNow = () =>
      queue.flush((changes) => {
        requests.push(changes.length);
        flushed.push(...changes);
        return Promise.resolve(changes.map((change) => change.type !== "note.remove"));
      }, 300);
    flushNow();
    // In one request. The note being added is already on its way. A reaction is sent once only,
    // so it and what waits behind it stay queued, as does a change over the limit and the line
    // waiting on it.
    expect(requests).toEqual([3]);
    expect(flushed).toEqual([undo, redo, put("d", "fourth")]);
    flushNow();
    expect(requests).toEqual([3, 0]);
    roomTakesAdd(true);
    await Promise.all([added, settle, ...results]);
    // A flushed change the room did not take is sent again in its turn, and so is the redo
    // flushed behind it, so the undo cannot land last; the others are not.
    const sentChanges = sent.map((change) => JSON.parse(change));
    expect(sentChanges).toHaveLength(7);
    expect(sentChanges).toEqual(expect.arrayContaining([behindSettle, tooBig]));
    expect(sentChanges.filter((change) => change.noteId === "c" || change.edgeId === "e")).toEqual([
      undo,
      redo,
      react,
      afterReact,
      line,
    ]);
  });

  it("sends a page's waiting writing as the page closes, the longest a page can be", async () => {
    const queue = boardChangeQueue();
    let roomTakesFirst: (taken: boolean) => void = () => {};
    let firstSent: () => void = () => {};
    const sending = new Promise<void>((resolve) => (firstSent = resolve));
    const first = queue("note:p", () => {
      firstSent();
      return new Promise<boolean>((resolve) => (roomTakesFirst = resolve));
    });
    await sending;
    const write: RoomBoardChange = {
      type: "artifact.write",
      noteId: "p",
      body: "€".repeat(ROOM_ARTIFACT_MAX_LENGTH),
    };
    const sent: Array<RoomBoardChange> = [];
    const writing = queue("note:p", () => Promise.resolve(true), write);
    queue.flush((changes) => {
      sent.push(...changes);
      return Promise.resolve(changes.map(() => true));
    });
    expect(sent).toEqual([write]);
    roomTakesFirst(true);
    expect(await Promise.all([first, writing])).toEqual([true, true]);
  });

  it("sends a change in several queues only once each of them has gone", async () => {
    const queue = boardChangeQueue();
    const started: Array<string> = [];
    const release: Record<string, () => void> = {};
    const taken = (name: string) =>
      new Promise<boolean>((resolve) => {
        release[name] = () => resolve(true);
      });
    const promises = { a: taken("a"), b: taken("b") };
    const put = (name: "a" | "b") =>
      queue(`note:${name}`, () => {
        started.push(name);
        return promises[name];
      });
    const first = put("a");
    const second = put("b");
    const line = queue(["note:a", "note:b"], async () => {
      started.push("line");
      return true;
    });
    release.a?.();
    await first;
    expect(started).toEqual(["a", "b"]);
    release.b?.();
    await second;
    expect(await line).toBe(true);
    expect(started).toEqual(["a", "b", "line"]);
  });

  it("never lets a retry of an older change land after a newer one sent as the page hid", async () => {
    const queue = boardChangeQueue();
    const landed: Array<RoomBoardChange> = [];
    const put = (text: string): RoomBoardChange => ({
      type: "note.put",
      noteId: "n",
      text,
      x: 0,
      y: 0,
    });
    // The first try of an in-flight change fails; it is retried once the test says so.
    const failingOnce = (change: RoomBoardChange) => {
      let failed: () => void = () => {};
      const failing = new Promise<void>((resolve) => {
        failed = resolve;
      });
      let sent: () => void = () => {};
      const started = new Promise<void>((resolve) => {
        sent = resolve;
      });
      const send = async (retry: () => boolean) => {
        sent();
        await failing;
        if (!retry()) return true;
        landed.push(change);
        return true;
      };
      return { send, started, failed };
    };
    const flushNow = () =>
      queue.flush((changes) => {
        landed.push(...changes);
        return Promise.resolve(changes.map(() => true));
      });

    // Typing that replaces the text being retried makes the retry unneeded.
    const typed = failingOnce(put("old"));
    const first = queue("note:n", typed.send, put("old"));
    await typed.started;
    const later = queue("note:n", async () => true, put("new"));
    flushNow();
    typed.failed();
    expect([await first, await later]).toEqual([true, true]);
    expect(landed).toEqual([put("new")]);

    // A move sent as the page hid leaves the words alone: the typing being retried still lands.
    landed.length = 0;
    const words: RoomBoardChange = { ...put("typed"), keeps: "rest" } as RoomBoardChange;
    const moved: RoomBoardChange = { ...put("old"), x: 90, keeps: "text" } as RoomBoardChange;
    const typing = failingOnce(words);
    const saving = queue("note:n", typing.send, words);
    await typing.started;
    const moving = queue("note:n", async () => true, moved);
    flushNow();
    typing.failed();
    expect([await saving, await moving]).toEqual([true, true]);
    expect(landed).toEqual([moved, words]);

    // A redo re-adds a note the retried undo removes, with its lines, so it is sent again after.
    landed.length = 0;
    const remove = { type: "note.remove", noteId: "n" } as const;
    const undo = failingOnce(remove);
    const undone = queue("note:n", undo.send, remove);
    await undo.started;
    const redone = queue(
      "note:n",
      async () => {
        landed.push(put("new"));
        return true;
      },
      put("new"),
    );
    flushNow();
    undo.failed();
    expect([await undone, await redone]).toEqual([true, true]);
    expect(landed).toEqual([put("new"), remove, put("new")]);
  });
});

describe("boardConnector", () => {
  // A 320 by 240 card at the origin, and where the other box is relative to it.
  const card = boardCardBox({ x: 0, y: 0 });
  it.each([
    // Its tip stops just short of the note, so the note never covers the arrowhead.
    ["right of it", { x: 500, y: 40 }, ["right", "left"], "M320 120 ", " 496 112"],
    ["left of it", { x: -400, y: 100 }, ["left", "right"], "M0 120 ", " -204 172"],
    ["below it", { x: 60, y: 400 }, ["bottom", "top"], "M160 240 ", " 156 396"],
    ["above it", { x: 100, y: -300 }, ["top", "bottom"], "M160 0 ", " 196 -152"],
    // Further across than down: the wider gap decides, so the line never cuts a card.
    ["below and far right", { x: 700, y: 300 }, ["right", "left"], "M320 120 ", " 696 372"],
    ["right and far below", { x: 400, y: 600 }, ["bottom", "top"], "M180 240 ", " 476 596"],
    // Off both ways and too steep for an S: one turn, out of the higher box's side into the
    // lower one's top.
    ["below and left", { x: -400, y: 300 }, ["left", "top"], "M0 120 ", " -304 296"],
    ["above and right", { x: 500, y: -300 }, ["top", "left"], "M160 0 ", " 496 -228"],
    ["close below and right", { x: 330, y: 340 }, ["right", "top"], "M320 120 ", " 426 336"],
  ] as const)("joins the sides that suit a note %s", (_, at, sides, start, end) => {
    const note = boardNoteBox(at);
    expect(boardConnectorSides(card, note)).toEqual(sides);
    const { path } = boardConnector(card, note);
    expect(path.startsWith(start)).toBe(true);
    expect(path.endsWith(end)).toBe(true);
    // Drawn back the other way, it is the same line reversed.
    expect(boardConnectorSides(note, card)).toEqual([sides[1], sides[0]]);
  });

  it("leaves square to its sides and finds the middle of the curve", () => {
    const below = boardConnector(card, boardCardBox({ x: 0, y: 400 }));
    expect(below.path).toBe("M160 240 C160 318, 160 318, 160 396");
    expect(below.middle).toEqual({ x: 160, y: 318 });
    const ahead = boardConnector(card, boardNoteBox({ x: 500, y: 48 }));
    expect(ahead.path).toBe("M320 120 C408 120, 408 120, 496 120");
    // A gap too short to bend in gets a straight line, offset or not.
    expect(boardConnector(card, boardCardBox({ x: 340, y: 0 })).path).toBe(
      "M320 120 C325.3 120, 330.7 120, 336 120",
    );
    expect(boardConnector(card, boardCardBox({ x: 340, y: 230 })).path).toBe(
      "M320 212 C325.3 227.3, 330.7 242.7, 336 258",
    );
    // Cards a pixel apart have no room for an arrow between them: it arches over the seam.
    expect(boardConnector(card, boardCardBox({ x: 321, y: 0 })).path).toBe(
      "M160 0 C160 -100, 481 -100, 481 -4",
    );
    expect(boardConnector(card, boardCardBox({ x: 0, y: 241 })).path).toBe(
      "M320 120 C404.3 120, 404.3 361, 324 361",
    );
    // A long line bends in proportion: an even S, not two small hooks on a straight run.
    expect(boardConnector(card, boardNoteBox({ x: 2_000, y: 900 })).path).toBe(
      "M320 120 C1158 120, 1158 972, 1996 972",
    );
    // Far off to the side of a narrow gap, its ends slide along their sides until they line up.
    const tall = boardCardBox({ x: 380, y: 80 }, { w: 380, h: 600 });
    expect(boardConnector(card, tall).path).toBe("M320 212 C346.4 212, 349.6 212, 376 212");
    // A turn is one quarter curve, each end pulled along its own leg.
    expect(boardConnector(card, boardNoteBox({ x: 520, y: 620 })).path).toBe(
      "M320 120 C497.6 120, 616 318.4, 616 616",
    );
    // One whose end is behind its start, on the sides it keeps, hooks round to it.
    const behind = boardNoteBox({ x: 300, y: 400 });
    expect(boardConnector(card, behind, undefined, { sides: ["right", "left"] }).path).toBe(
      "M320 212 C380 212, 236 428, 296 428",
    );
  });

  it.each([
    // Both ends on one side, out past the further one, where neither card covers them.
    [
      "touching beside it",
      boardCardBox({ x: 320, y: 0 }),
      ["top", "top"],
      "M160 0 C160 -100, 480 -100, 480 -4",
    ],
    [
      "touching under it",
      boardNoteBox({ x: 60, y: 240 }),
      ["left", "left"],
      "M0 120 C-64 120, -64 312, 56 312",
    ],
    [
      "over its right side",
      boardNoteBox({ x: 250, y: 40 }),
      ["top", "top"],
      "M160 0 C160 -62, 346 -62, 346 36",
    ],
    [
      "over its top",
      boardNoteBox({ x: 60, y: -100 }),
      ["left", "left"],
      "M0 120 C-49.3 120, -49.3 -28, 56 -28",
    ],
    // Round the corner, when the corner is clear.
    [
      "over its corner",
      boardNoteBox({ x: 280, y: 180 }),
      ["right", "top"],
      "M320 120 C353.6 120, 376 142.4, 376 176",
    ],
    [
      "touching above it",
      boardNoteBox({ x: 200, y: -144 }),
      ["top", "left"],
      "M160 0 C160 -43.2, 174.4 -72, 196 -72",
    ],
    // Within it: from the nearest side, inside, lined up with the note, so the card covers it.
    [
      "on it",
      boardNoteBox({ x: 100, y: 60 }),
      ["right", "right"],
      "M320 132 C311.3 132, 304.7 132, 296 132",
    ],
  ] as const)(
    "joins a note %s by sides neither covers, never through either",
    (_, note, sides, path) => {
      expect(boardConnectorSides(card, note)).toEqual(sides);
      expect(boardConnector(card, note).path).toBe(path);
    },
  );

  it("joins a card and the section it is in from inside, by the nearest side", () => {
    const section = { x: 0, y: 0, width: 700, height: 500 };
    const inside = boardNoteBox({ x: 60, y: 60 });
    expect(boardConnectorSides(inside, section)).toEqual(["top", "top"]);
    // Up from the note to just under the section's top, square to both.
    expect(boardConnector(inside, section).path).toBe("M156 60 C156 33.6, 156 30.4, 156 4");
    const low = boardNoteBox({ x: 420, y: 300 });
    expect(boardConnectorSides(section, low)).toEqual(["bottom", "bottom"]);
    expect(boardConnector(section, low).path).toBe("M516 500 C516 476.2, 516 471.8, 516 448");
  });

  it("attaches at each box's own size, a measured height, or a pin's zoomed size", () => {
    const wide = boardCardBox({ x: 0, y: 0 }, { w: 450, h: 200 });
    expect(boardSidePoint(wide, "right")).toEqual({ x: 450, y: 100 });
    expect(boardSidePoint(boardCardBox({ x: 0, y: 0 }, undefined, 500), "bottom")).toEqual({
      x: 160,
      y: 500,
    });
    const artifact = boardNoteBox({ x: 0, y: 0, kind: "artifact" });
    expect(artifact.width).toBeGreaterThan(boardNoteBox({ x: 0, y: 0 }).width);
    expect(boardSidePoint(artifact, "right")).toEqual({
      x: artifact.width,
      y: artifact.height / 2,
    });
    expect(boardNoteBox({ x: 0, y: 0 }, 1, 90).height).toBe(90);
  });

  it("meets a shape at its outline, wherever along its side a line attaches", () => {
    const size = { w: 200, h: 100 };
    const far = boardCardBox({ x: 600, y: 400 });
    // A turn keeps each end where it attaches: a quarter down the right side, the far top's middle.
    const turn = { sides: ["right", "top"], slots: { from: 0.25, to: 0.5 } } as const;
    const diamond = boardNoteBox({ x: 0, y: 0, size, shape: "diamond" });
    expect(diamond).toMatchObject({ width: 200, height: 100, outline: "diamond" });
    // A diamond's side middles are its points, on its box; a quarter down, the line comes in.
    expect(boardLineEnds(diamond, far, { sides: ["right", "top"] }).start).toEqual({
      x: 200,
      y: 50,
    });
    expect(boardLineEnds(diamond, far, turn).start).toEqual({ x: 150, y: 25 });
    const ellipse = boardNoteBox({ x: 0, y: 0, size, shape: "ellipse" });
    const curve = boardLineEnds(ellipse, far, turn).start;
    expect(curve.x).toBeCloseTo(200 - 200 * (0.5 - Math.sqrt(0.75) / 2));
    expect(curve.y).toBe(25);
    // A triangle's sides slope in: a line into the middle of one ends there, not at its box.
    const triangle = boardNoteBox({ x: 600, y: 0, size, shape: "triangle" });
    const card = boardCardBox({ x: 0, y: 400 });
    expect(boardLineEnds(card, triangle, { sides: ["top", "left"] }).end.x).toBeGreaterThan(640);
    // A rectangle meets its box, as a card does.
    const rectangle = boardNoteBox({ x: 0, y: 0, size, shape: "rectangle" });
    expect(boardLineEnds(rectangle, far, turn).start).toEqual({ x: 200, y: 25 });
  });

  it("gives plain text its own width and the height its words run to", () => {
    const text = { id: "h", text: "Launch", x: 0, y: 0, textStyle: { size: "large" } } as const;
    expect(boardNoteRect(text)).toEqual({ x: 0, y: 0, width: 240, height: 55 });
    // Its stored height is never its own: the words decide, or what the page measured.
    const wide = { ...text, size: { w: 400, h: 120 } };
    expect(boardNoteRect(wide)).toEqual({ x: 0, y: 0, width: 400, height: 55 });
    expect(boardNoteBox(wide, 1, 70)).toMatchObject({ width: 400, height: 70 });
    expect(boardNoteSize(wide)).toBeUndefined();
  });

  it.each([
    ["a corner, further across", { x: "end", y: "end" }, { w: 300, h: 120 }, { w: 300, h: 150 }],
    ["a side", { x: "end" }, { w: 300, h: 100 }, { w: 300, h: 150 }],
    ["its bottom", { y: "end" }, { w: 200, h: 160 }, { w: 320, h: 160 }],
    ["smaller than a shape goes", { x: "start", y: "end" }, { w: 100, h: 50 }, { w: 240, h: 120 }],
  ] as const)("keeps a shape's proportions with Shift, dragged by %s", (_, edges, wanted, size) => {
    expect(boardEvenResize({ width: 200, height: 100 }, edges, wanted)).toEqual(size);
  });

  it("follows the swaying belly without moving its ends", () => {
    const note = boardNoteBox({ x: 500, y: 48 });
    expect(boardConnector(card, note, { x: 5, y: -10 }).path).toBe(
      "M320 120 C413 110, 413 110, 496 120",
    );
  });

  it("spreads lines leaving one side along it, in the order of their far ends", () => {
    const high = boardNoteBox({ x: 600, y: -120 });
    const low = boardNoteBox({ x: 600, y: 200 });
    const alone = boardNoteBox({ x: 0, y: 600 });
    const slots = boardLineSlots([
      { id: "low", fromRef: "card:c", toRef: "note:low", from: card, to: low },
      { id: "high", fromRef: "card:c", toRef: "note:high", from: card, to: high },
      { id: "down", fromRef: "card:c", toRef: "note:alone", from: card, to: alone },
    ]);
    // Two leave the right side: the one going up attaches higher, so they do not cross.
    expect(slots.get("high")).toEqual({ from: 1 / 3, to: 0.5 });
    expect(slots.get("low")).toEqual({ from: 2 / 3, to: 0.5 });
    // A line alone on its side keeps the middle.
    expect(slots.get("down")).toBeUndefined();
    expect(boardConnector(card, high, undefined, { slots: slots.get("high") }).path).toMatch(
      /^M320 80 /,
    );
  });

  it("keeps the sides a line uses until the other pair is clearly better", () => {
    // A note moving down past the corner, where below starts to have the wider gap.
    const beside = boardNoteBox({ x: 400, y: 200 });
    const sides = boardConnectorSides(card, beside);
    expect(sides).toEqual(["right", "left"]);
    const corner = boardNoteBox({ x: 340, y: 244 });
    expect(boardConnectorSides(card, corner)).toEqual(["right", "top"]);
    expect(boardConnectorSides(card, corner, sides)).toBe(sides);
    // Clear of the corner, it turns down into the note's top, and keeps that a little way back.
    const turned = boardConnectorSides(card, boardNoteBox({ x: 340, y: 270 }), sides);
    expect(turned).toEqual(["right", "top"]);
    expect(boardConnectorSides(card, boardNoteBox({ x: 340, y: 236 }), turned)).toBe(turned);
    expect(boardConnectorSides(card, boardNoteBox({ x: 340, y: 200 }), turned)).toEqual(sides);
    // Under the card, where no turn fits, it leaves by the bottom.
    expect(boardConnectorSides(card, boardNoteBox({ x: 200, y: 500 }), sides)).toEqual([
      "bottom",
      "top",
    ]);
    // An arch over cards side by side stays a little way apart, then runs straight across.
    const arch = boardConnectorSides(card, boardCardBox({ x: 320, y: 0 }));
    expect(arch).toEqual(["top", "top"]);
    expect(boardConnectorSides(card, boardCardBox({ x: 340, y: 0 }), arch)).toBe(arch);
    expect(boardConnectorSides(card, boardCardBox({ x: 360, y: 0 }), arch)).toEqual([
      "right",
      "left",
    ]);
    // A line to the pointer runs straight to it, however close.
    expect(boardConnectorSides(card, { x: 330, y: 120, width: 0, height: 0 })).toEqual([
      "right",
      "left",
    ]);
  });
});

describe("boardLineRedrawRefusal", () => {
  const card = (id: string, extra: Partial<RoomBoardNote> = {}): RoomBoardNote => ({
    id,
    text: id,
    x: 0,
    y: 0,
    ...extra,
  });

  it("refuses moving a line onto a code window another box already shows, as the room would", () => {
    const line: RoomBoardEdge = { id: "line", from: "note:a", to: "note:w1" };
    const board: RoomBoard = {
      positions: {},
      notes: [
        card("a", { kind: "thread" }),
        card("b", { kind: "thread" }),
        card("w1", { kind: "code" }),
        card("w2", { kind: "code" }),
        card("plain"),
      ],
      edges: [line, { id: "other", from: "note:b", to: "note:w2" }],
    };
    expect(boardLineRedrawRefusal(board, null, line, "note:a", "note:w2")).toMatch(
      /code window shows one agent box/,
    );
    expect(boardLineRedrawRefusal(board, null, line, "note:a", "note:plain")).toBeNull();
  });

  it("leaves a line pinned into someone's agent for them alone to move or flip", () => {
    const sam = GuestId.make("sam");
    const pinned: RoomBoardEdge = { id: "line", from: "note:a", to: "note:box", pinned: true };
    const board: RoomBoard = {
      positions: {},
      notes: [card("a"), card("b"), card("box", { kind: "thread", guestId: sam })],
      edges: [pinned],
    };
    expect(boardLineRedrawRefusal(board, null, pinned, "note:b", "note:box")).toMatch(
      /pinned to someone else's agent/,
    );
    expect(boardLineRedrawRefusal(board, null, pinned, "note:box", "note:a")).toMatch(
      /pinned to someone else's agent/,
    );
    expect(boardLineRedrawRefusal(board, sam, pinned, "note:b", "note:box")).toBeNull();
    const { pinned: _pinned, ...unpinned } = pinned;
    expect(boardLineRedrawRefusal(board, null, unpinned, "note:b", "note:box")).toBeNull();
  });
});

describe("boardLineControlSpot", () => {
  const area = { width: 600, height: 400 };
  const view = { x: 0, y: 0, zoom: 1 };
  const horizontalFrom = { x: 100, y: 150, width: 100, height: 80 };
  const horizontalTo = { x: 300, y: 150, width: 100, height: 80 };

  it("sits above a horizontal line, clear of the line itself", () => {
    const middle = { x: 250, y: 190 };
    expect(boardLineControlSpot(horizontalFrom, horizontalTo, middle, view, area)).toEqual({
      x: 250,
      y: 122,
    });
  });

  it("opens by the press on a long line, and where it always did on a short one", () => {
    const middle = { x: 250, y: 190 };
    const near = { x: 260, y: 190 };
    expect(
      boardLineControlSpot(horizontalFrom, horizontalTo, middle, view, area, undefined, near),
    ).toEqual({ x: 250, y: 122 });
    const tall = { x: 300, y: -3_000, width: 100, height: 6_000 };
    const pressed = { x: 250, y: 190 };
    expect(
      boardLineControlSpot(horizontalFrom, tall, middle, view, area, undefined, pressed),
    ).toEqual({
      x: 250,
      y: 162,
    });
  });

  it("keeps the controls clear of the cards a short line joins", () => {
    const spot = boardLineControlSpot(horizontalFrom, horizontalTo, { x: 250, y: 190 }, view, area);
    const controls = {
      left: spot.x - 120,
      right: spot.x + 120,
      top: spot.y - 16,
      bottom: spot.y + 16,
    };
    for (const card of [horizontalFrom, horizontalTo]) {
      const overlap =
        controls.left < card.x + card.width &&
        controls.right > card.x &&
        controls.top < card.y + card.height &&
        controls.bottom > card.y;
      expect(overlap).toBe(false);
    }
  });

  it("sits above the whole of a sloping line, so its far end and handle stay in view", () => {
    const ends = { start: { x: 200, y: 190 }, end: { x: 300, y: 120 } };
    const spot = boardLineControlSpot(
      horizontalFrom,
      { x: 300, y: 80, width: 100, height: 80 },
      { x: 250, y: 155 },
      view,
      area,
      ends,
    );
    expect(spot).toEqual({ x: 250, y: 52 });
  });

  it("goes below a horizontal line without room above", () => {
    const from = { x: 100, y: 0, width: 100, height: 40 };
    const to = { x: 300, y: 0, width: 100, height: 40 };
    expect(boardLineControlSpot(from, to, { x: 250, y: 20 }, view, area).y).toBe(68);
  });

  it("sits beside a vertical line, clear of its whole width", () => {
    const spot = boardLineControlSpot(
      { x: 250, y: 50, width: 100, height: 100 },
      { x: 250, y: 250, width: 100, height: 100 },
      { x: 300, y: 200 },
      view,
      { width: 800, height: 400 },
    );
    expect(spot).toEqual({ x: 482, y: 200 });
  });

  it("stays inside the visible board", () => {
    const spot = boardLineControlSpot(horizontalFrom, horizontalTo, { x: 590, y: 390 }, view, area);
    expect(spot.x).toBeLessThanOrEqual(600 - 128);
    expect(spot.y).toBeLessThanOrEqual(400 - 24);
  });
});

describe("followBoardView", () => {
  it("shows what someone else's board shows, on a screen of another size", () => {
    const theirs = { x: -340, y: 120, zoom: 1.5 };
    const viewport = boardViewportOf(theirs, { width: 1200, height: 800 });
    expect(viewport).toEqual({ x: 627, y: 187, zoom: 1.5 });
    const mine = followBoardView(viewport, { width: 600, height: 400 });
    // The board point in the middle of their screen is in the middle of this one.
    expect(screenToBoard(mine, { x: 300, y: 200 })).toEqual({ x: 627, y: 187 });
    expect(mine.zoom).toBe(1.5);
    expect(followBoardView({ x: 0, y: 0, zoom: 9 }, { width: 10, height: 10 }).zoom).toBe(
      BOARD_MAX_ZOOM,
    );
  });

  it("tells the room no less than 10%, which older servers refuse to hear below", () => {
    const far = { x: 0, y: 0, zoom: BOARD_MIN_ZOOM };
    expect(boardViewportOf(far, { width: 1200, height: 800 }).zoom).toBe(0.1);
    expect(boardViewportOf({ ...far, zoom: 0.12 }, { width: 1200, height: 800 }).zoom).toBe(0.12);
  });
});

describe("boardUrlIn", () => {
  it("takes pasted text as a link only when it is one http or https URL", () => {
    expect(boardUrlIn("  https://example.com/a  ")).toBe("https://example.com/a");
    expect(boardUrlIn("see https://example.com/a")).toBeNull();
    expect(boardUrlIn("data:text/html,hi")).toBeNull();
    expect(boardUrlIn("example.com")).toBeNull();
  });
});

describe("pinnedCommentSpot", () => {
  it("puts a comment beside the thread's card, clear of the notes there", () => {
    const thread = { x: 80, y: 72 };
    const first = pinnedCommentSpot({ positions: { thread }, notes: [] });
    expect(first).toEqual({ x: 440, y: 72 });
    const next = pinnedCommentSpot({
      positions: { thread },
      notes: [{ id: "c", text: "Why?", ...first, pinnedTo: "message:1" }],
    });
    expect(next).not.toEqual(first);
  });

  it("does not land on a guest's card, which sits beside the thread's until someone moves it", () => {
    const empty: RoomBoard = { positions: {}, notes: [] };
    const guestCard = placeBoardCards(["thread", "guest:sam"], {})["guest:sam"]!;
    const spot = pinnedCommentSpot(empty, ["sam"]);
    const [card] = boardItemRects(empty, ["thread", "guest:sam"]).filter(
      (rect) => rect.x === guestCard.x && rect.y === guestCard.y,
    );
    expect(card).toBeDefined();
    const clear =
      spot.x >= card!.x + card!.width ||
      spot.x + 192 <= card!.x ||
      spot.y >= card!.y + card!.height ||
      spot.y + 200 <= card!.y;
    expect(clear).toBe(true);
  });
});

describe("boardMessages", () => {
  it("shows the newest messages oldest first, naming the guest who wrote one", () => {
    const messages = boardMessages(
      [
        { id: "1", type: "user_message", text: "Old question" },
        { id: "2", type: "assistant_message", text: "Old answer" },
        { id: "3", type: "command_execution" },
        {
          id: "4",
          type: "user_message",
          text: "Message from guest Sam, sent by the owner:\n\nWhy 15 minutes?",
          context: { guest: { name: "Sam", text: "Why 15 minutes?" } },
        },
        { id: "5", type: "assistant_message", text: "  The token TTL is 900s.  " },
        { id: "6", type: "assistant_message", text: "" },
      ],
      3,
    );
    expect(messages).toEqual([
      { id: "2", author: null, text: "Old answer", markdown: "Old answer" },
      { id: "4", author: "Sam", text: "Why 15 minutes?" },
      { id: "5", author: null, text: "The token TTL is 900s.", markdown: "The token TTL is 900s." },
    ]);

    const reply = [
      "## Done",
      "",
      "- Fixed `a.ts`, see [the diff](https://example.com/diff).",
      "",
      "```ts",
      "const a = 1;",
      "```",
      "",
      "| File | Change |",
      "| --- | :-: |",
      "| a.ts | **fixed** |",
    ].join("\n");
    expect(boardMessages([{ id: "7", type: "assistant_message", text: reply }], 1)).toEqual([
      {
        id: "7",
        author: null,
        text: "Done: Fixed a.ts, see the diff. File Change a.ts fixed",
        // The agent box shows the reply as written.
        markdown: reply,
      },
    ]);
    // A reply that is only code still shows something.
    expect(
      boardMessages([{ id: "8", type: "assistant_message", text: "```sh\nls\n```" }], 1)[0]?.text,
    ).toBe("```sh ls ```");
  });

  it("quotes the start of a reply as plain text, within what the room keeps", () => {
    expect(boardReplyQuote("## Done\n\n- Fixed **login**")).toBe("Done: Fixed login");
    const quote = boardReplyQuote("word ".repeat(100));
    expect(quote.length).toBeLessThanOrEqual(ROOM_BOARD_QUOTE_MAX_LENGTH);
    expect(quote.endsWith("…")).toBe(true);
    // A cut never leaves half of a surrogate pair.
    const emoji = boardReplyQuote("\u{1F600}".repeat(200));
    expect(emoji.length).toBeLessThanOrEqual(ROOM_BOARD_QUOTE_MAX_LENGTH);
    expect(emoji.at(-2)).toBe("\uDE00");
  });
});

describe("boardCursorAt", () => {
  it("puts a pointer at whole board pixels, inside the board, whatever the pan and zoom", () => {
    expect(boardCursorAt({ x: -100, y: 20, zoom: 2 }, { x: 301, y: 120 })).toEqual({
      x: 201,
      y: 50,
    });
    expect(boardCursorAt({ x: 0, y: 0, zoom: 0.4 }, { x: 1e9, y: -1e9 })).toEqual({
      x: ROOM_BOARD_MAX_COORDINATE,
      y: -ROOM_BOARD_MAX_COORDINATE,
    });
  });
});

describe("cursorSender", () => {
  it("sends at most every interval, ending on the latest, and nothing for a still pointer", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const sent: Array<BoardPresence> = [];
    const cursor = cursorSender((presence) => sent.push(presence));
    cursor.leave();
    cursor.move({ x: 1, y: 1 });
    cursor.move({ x: 2, y: 2 });
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([{ at: { x: 2, y: 2 } }]);
    cursor.move({ x: 3, y: 3 });
    vi.advanceTimersByTime(40);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(40);
    expect(sent.at(-1)).toEqual({ at: { x: 3, y: 3 } });
    // Back where it was sent last: nothing new to say.
    vi.advanceTimersByTime(200);
    cursor.move({ x: 3, y: 3 });
    vi.advanceTimersByTime(200);
    expect(sent).toHaveLength(2);
    // Leaving drops a move not sent yet, and is said once.
    cursor.move({ x: 4, y: 4 });
    cursor.leave();
    cursor.leave();
    vi.advanceTimersByTime(200);
    expect(sent.slice(2)).toEqual([{ at: null }]);
  });

  it("sends the view with the pointer, keeps it once the pointer leaves, and drops both on close", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const sent: Array<BoardPresence> = [];
    const cursor = cursorSender((presence) => sent.push(presence));
    const view = { x: 10, y: 20, zoom: 1 };
    cursor.look(view);
    cursor.move({ x: 1, y: 1 });
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([{ at: { x: 1, y: 1 }, view }]);
    // A zoom with the pointer off the board still tells the room the view.
    cursor.leave();
    cursor.look({ ...view, zoom: 2 });
    vi.advanceTimersByTime(200);
    expect(sent.slice(1)).toEqual([{ at: null }, { at: null, view: { ...view, zoom: 2 } }]);
    // Asking everyone over goes at once, with the view to come to though it has not changed.
    expect(cursor.summon()).toBe(true);
    expect(sent.slice(3)).toEqual([{ at: null, view: { ...view, zoom: 2 }, summon: true }]);
    cursor.close();
    cursor.close();
    expect(sent.slice(4)).toEqual([{ at: null, view: null }]);
    expect(cursor.summon()).toBe(false);
    expect(sent).toHaveLength(5);
  });

  it("sends a drag with the pointer, where it landed once, then a pointer without it", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const sent: Array<BoardPresence> = [];
    const cursor = cursorSender((presence) => sent.push(presence));
    const at = { x: 1, y: 1 };
    const item = (x: number) => ({ ref: "note:a", x, y: 0 });
    cursor.move(at);
    cursor.drag([item(10)]);
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([{ at, drag: { items: [item(10)] } }]);
    // A group dragged with the pointer still: the drag alone is news.
    cursor.drag([item(20)]);
    vi.advanceTimersByTime(80);
    cursor.land([item(25)]);
    vi.advanceTimersByTime(80);
    vi.advanceTimersByTime(80);
    vi.advanceTimersByTime(200);
    expect(sent.slice(1)).toEqual([
      { at, drag: { items: [item(20)] } },
      { at, drag: { items: [item(25)], done: true } },
      { at },
    ]);
    // Nothing dragged is no drag.
    cursor.drag([]);
    vi.advanceTimersByTime(200);
    expect(sent).toHaveLength(4);
    // A drag held still is posted again each second, or the room takes its page for gone.
    cursor.drag([item(30)]);
    vi.advanceTimersByTime(200);
    vi.advanceTimersByTime(1_000);
    expect(sent.slice(4)).toEqual([
      { at, drag: { items: [item(30)] } },
      { at, drag: { items: [item(30)] } },
    ]);
    cursor.close();
    vi.advanceTimersByTime(5_000);
    expect(sent.slice(6)).toEqual([{ at: null, view: null }]);
  });

  it("sends typing with the pointer off the board from where it last was, or the view's middle", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers();
    const sent: Array<BoardPresence> = [];
    const cursor = cursorSender((presence) => sent.push(presence));
    const typed = (text: string) => [{ ref: "note:a", text }];
    // Never on the board, as a note added from the toolbar: the view's middle.
    cursor.look({ x: 50, y: 60, zoom: 1 });
    cursor.drag(typed("H"));
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([
      { at: { x: 50, y: 60 }, view: { x: 50, y: 60, zoom: 1 }, drag: { items: typed("H") } },
    ]);
    cursor.move({ x: 1, y: 1 });
    cursor.leave();
    cursor.drag(typed("Hi"));
    vi.advanceTimersByTime(200);
    cursor.land(typed("Hi"));
    vi.advanceTimersByTime(200);
    vi.advanceTimersByTime(200);
    expect(sent.slice(1)).toEqual([
      { at: { x: 1, y: 1 }, drag: { items: typed("H") } },
      { at: { x: 1, y: 1 }, drag: { items: typed("Hi") } },
      { at: { x: 1, y: 1 }, drag: { items: typed("Hi"), done: true } },
      { at: null },
    ]);
  });
});

describe("boardDragItems", () => {
  const note = { id: "a", text: "Hi", x: 0, y: 0 };
  it.each([
    {
      name: "a note moved, at the whole pixels the room takes",
      held: [["note:a", { ...note, x: 10.4, y: 20.6 }]],
      items: [{ ref: "note:a", x: 10, y: 21 }],
    },
    {
      name: "a note written in, with its text alone",
      held: [["note:a", { ...note, text: "Hello" }]],
      items: [{ ref: "note:a", text: "Hello" }],
    },
    {
      name: "a note moved while written in, with both",
      held: [["note:a", { ...note, text: "Hello", x: 5 }]],
      items: [{ ref: "note:a", x: 5, y: 0, text: "Hello" }],
    },
    {
      name: "a note resized, with its size",
      held: [["note:a", { ...note, size: { w: 300, h: 200 } }]],
      items: [{ ref: "note:a", x: 0, y: 0, w: 300, h: 200 }],
    },
    {
      name: "a card moved and resized from its left corner, as one",
      held: [
        ["size:thread", { w: 400.2, h: 500 }],
        ["card:thread", { x: -40, y: 0 }],
      ],
      items: [{ ref: "card:thread", x: -40, y: 0, w: 400, h: 500 }],
    },
    {
      name: "a guest's card, whose id has a colon",
      held: [["card:guest:g1", { x: 5, y: 5 }]],
      items: [{ ref: "card:guest:g1", x: 5, y: 5 }],
    },
    {
      name: "a note whose text the room refused, without its text",
      held: [["note:a", { ...note, text: "Hello", x: 5 }]],
      unsaved: ["note:a"],
      items: [{ ref: "note:a", x: 5, y: 0 }],
    },
  ])("$name", ({ held, items, unsaved }) => {
    expect(
      boardDragItems(
        new Map(held as Array<[string, BoardValue]>),
        new Map([["note:a", note]]),
        new Set(unsaved),
      ),
    ).toEqual(items);
  });
});

describe("boardPeopleOf", () => {
  it("names people from an earlier link as they were, apart from who is in the room", () => {
    const board = {
      people: [{ guestId: GuestId.make("old-sam"), name: "Sam" }],
    };
    const guests = [{ id: "new-sam", name: "Sam" }];
    const people = {
      guests: boardPeopleOf(guests, board, [{ id: "left", name: "Lee" }]),
      viewer: "new-sam",
    };
    // The new Sam is the viewer; the earlier Sam is someone else, named as they were.
    expect(boardPersonName(people, "new-sam")).toBe("You");
    expect(boardPersonName(people, "old-sam")).toBe("Sam");
    expect(boardPersonName(people, "left")).toBe("Lee");
    expect(boardPersonName(people, "unknown")).toBe("Guest");
    expect(boardPeopleOf(guests, undefined, [])).toBe(guests);
  });

  it("shows someone's account picture from a cloud board, else their team account's", () => {
    const people = {
      guests: [
        { id: "cloud", name: "Ada", imageUrl: "https://img.clerk.com/ada" },
        { id: "team", name: "Grace", member: { avatarUrl: "https://img.clerk.com/grace" } },
        { id: "none", name: "Lee" },
      ],
      viewer: "cloud",
    };
    expect(boardPersonPicture(people, "cloud")).toBe("https://img.clerk.com/ada");
    expect(boardPersonPicture(people, "team")).toBe("https://img.clerk.com/grace");
    expect(boardPersonPicture(people, "none")).toBeUndefined();
    expect(boardPersonPicture(people, undefined)).toBeUndefined();
  });
});

describe("boardCursorColor", () => {
  it("gives the owner and each guest their own colour, the same on every board", () => {
    const guests = [{ id: "a" }, { id: "b" }];
    const colors = [undefined, "a", "b"].map((id) => boardCursorColor(guests, id));
    expect(new Set(colors).size).toBe(3);
    expect(boardCursorColor([{ id: "z" }, ...guests], "b")).not.toBe(colors[2]);
    expect(boardCursorColor(guests, "b")).toBe(colors[2]);
  });
});

describe("boardAgents", () => {
  it("gives a guest's agent a card once it runs a turn or posted one", () => {
    const [sam, eve, alex] = ["sam", "eve", "alex"].map((id) => ({ id: GuestId.make(id) }));
    const agents = boardAgents(
      [sam!, eve!, alex!],
      [{ guestId: "sam" }],
      [{ guestId: GuestId.make("eve"), prompt: "Fix login" }],
    );
    expect(agents.map(({ guest, turns, running }) => [guest.id, turns.length, running])).toEqual([
      ["sam", 1, undefined],
      ["eve", 0, { guestId: "eve", prompt: "Fix login" }],
    ]);
  });

  it("shows where an agent's code is while it runs, and after its last turn", () => {
    const pushed = { branch: "fix/login", synced: true, ahead: 0, behind: 0 };
    const local = { branch: "fix/login", synced: false, ahead: 2, behind: 0 };
    const running = { guestId: GuestId.make("eve"), prompt: "", code: local };
    expect(boardAgentCode({ turns: [{ code: pushed }], running })).toBe(local);
    expect(boardAgentCode({ turns: [{}, { code: pushed }], running: undefined })).toBe(pushed);
    expect(boardAgentCode({ turns: [], running: undefined })).toBeUndefined();
  });
});

describe("roomCodeStatus", () => {
  it("says whether a branch is pushed, and what of it is not", () => {
    const code = { branch: "x", synced: false };
    expect(roomCodeStatus({ ...code, synced: true, ahead: 0, behind: 3 })).toBe("pushed, 3 behind");
    expect(roomCodeStatus({ ...code, ahead: 1, behind: 0 })).toBe("1 commit not pushed");
    expect(roomCodeStatus({ ...code, ahead: 2, behind: 0 })).toBe("2 commits not pushed");
    expect(roomCodeStatus({ ...code, ahead: 0, behind: 0 })).toBe("changes not committed");
    expect(roomCodeStatus(code)).toBe("not pushed");
  });
});

describe("roomFetchCommand", () => {
  it("fetches and switches to a branch, quoting what a shell would read, and refuses the rest", () => {
    expect(roomFetchCommand("feature/x")).toBe(
      "git fetch origin feature/x && git switch feature/x",
    );
    expect(roomFetchCommand("it's$(rm)")).toBe(
      "git fetch origin 'it'\\''s$(rm)' && git switch 'it'\\''s$(rm)'",
    );
    for (const unsafe of [
      "-x",
      "a b",
      "a..b",
      "a~1",
      "a:b",
      "x.lock",
      "a//b",
      "a\nb",
      `a${String.fromCharCode(0x202e)}b`,
      "@",
      "x".repeat(201),
    ]) {
      expect(roomFetchCommand(unsafe)).toBeNull();
    }
  });
});

describe("appendNoteToDraft", () => {
  it("adds a note to a draft as its own paragraph, and an empty note adds nothing", () => {
    expect(appendNoteToDraft("", " Check the cache ")).toBe("Check the cache");
    expect(appendNoteToDraft("Look at login.\n", "Check the cache")).toBe(
      "Look at login.\n\nCheck the cache",
    );
    expect(appendNoteToDraft("Keep", "  ")).toBe("Keep");
    // Pressed twice, the same card is added once.
    expect(appendNoteToDraft("Look at login.\n\nCheck the cache", "Check the cache")).toBe(
      "Look at login.\n\nCheck the cache",
    );
  });
});

describe("boardPromptContext", () => {
  const sam = GuestId.make("sam");
  const people = { guests: [{ id: sam, name: "Sam" }], viewer: null };
  const note = (id: string, fields: Partial<RoomBoardNote> = {}): RoomBoardNote => ({
    id,
    text: id,
    x: 0,
    y: 0,
    ...fields,
  });
  const arrow = (from: string, to: string) => ({ id: `${from}>${to}`, from, to });
  const board = (
    notes: ReadonlyArray<RoomBoardNote>,
    edges: ReadonlyArray<ReturnType<typeof arrow>>,
  ): RoomBoard => ({ positions: {}, notes, edges });

  it("gathers the cards pointing into the thread and into those, once each, nearest first", () => {
    const context = boardPromptContext(
      board(
        [note("a"), note("b", { guestId: sam }), note("c"), note("d"), note("lone")],
        [
          arrow("note:c", "note:a"),
          arrow("note:a", "card:thread"),
          arrow("note:b", "card:thread"),
          // A cycle, and a card that is not a note, add nothing more.
          arrow("note:a", "note:c"),
          arrow("note:a", "note:b"),
          arrow("card:guest:sam", "card:thread"),
          arrow("note:d", "note:lone"),
          arrow("card:thread", "note:d"),
        ],
      ),
      people,
    );
    expect(context.cards.map(({ ref, label, text }) => ({ ref, label, text }))).toEqual([
      { ref: "note:a", label: "Note from You", text: "a" },
      { ref: "note:b", label: "Note from Sam", text: "b" },
      { ref: "note:c", label: "Note from You", text: "c" },
    ]);
    expect([...context.edgeIds]).toEqual([
      "note:c>note:a",
      "note:a>card:thread",
      "note:b>card:thread",
      "note:a>note:c",
      "note:a>note:b",
    ]);
    expect(context.artifact).toBeNull();
  });

  it("carries a marked note as where it points in the page's source, then what it says", () => {
    const mark = { selector: "section.hero > a.cta", tag: "a", text: "Get a quote" };
    const marked = note("m", { text: 'On the "Get a quote" link:\nMake it bigger', mark });
    const context = boardPromptContext(
      board(
        [note("box", { kind: "thread" }), note("art", { kind: "artifact" }), marked],
        [arrow("note:box", "note:art"), arrow("note:m", "note:art")],
      ),
      people,
      [],
      "box",
    );
    expect(context.cards.map(({ label, text, excerpt }) => ({ label, text, excerpt }))).toEqual([
      {
        label: "Note from You",
        text: 'On the element matching `section.hero > a.cta` (a link reading "Get a quote"): Make it bigger',
        excerpt: 'On the "Get a quote" link:',
      },
    ]);
  });

  it("stops at the most cards one message carries, and leaves out cards with nothing written", () => {
    const many = Array.from({ length: BOARD_PROMPT_MAX_CARDS + 3 }, (_, index) =>
      note(`n${index}`),
    );
    const context = boardPromptContext(
      board(
        [...many, note("blank", { text: "  " })],
        [
          arrow("note:blank", "card:thread"),
          ...many.map((each) => arrow(`note:${each.id}`, "card:thread")),
        ],
      ),
      people,
    );
    expect(context.cards).toHaveLength(BOARD_PROMPT_MAX_CARDS - 1);
    expect(context.cards[0]?.ref).toBe("note:n0");
    expect(context.edgeIds.has(`note:n${BOARD_PROMPT_MAX_CARDS + 1}>card:thread`)).toBe(false);
  });

  it("names each kind of card and who wrote it, and finds the artifact the thread points to", () => {
    const artifact = {
      body: "<!doctype html><p>Hi</p>",
      turnId: "t",
      updatedAt: "2026-11-12T00:00:00.000Z",
    };
    const changes = {
      files: [
        { path: "src/login.ts", additions: 4, deletions: 1 },
        { path: "README.md", additions: 1, deletions: 0 },
      ],
      more: 1,
      additions: 5,
      deletions: 1,
      turnCount: 2,
      boxId: "box",
      turnId: "t",
      updatedAt: "2026-11-12T00:00:00.000Z",
    };
    const pullRequest = {
      readAt: "2026-11-12T00:00:00.000Z",
      pullRequest: {
        title: "Fix login",
        state: "open" as const,
        headBranch: "fix-login",
        baseBranch: "main",
        commits: 100,
        moreCommits: true as const,
        changedFiles: 1,
        additions: 4,
        deletions: 1,
        checks: { passing: 2, failing: 1, pending: 0, failingNames: ["lint"] },
        updatedAt: "2026-11-12T00:00:00.000Z",
      },
    };
    const context = boardPromptContext(
      board(
        [
          note("task", { text: "Fix login", kind: "task", done: true, guestId: sam }),
          note("link", { text: "Spec", kind: "link", url: "https://example.com/spec" }),
          note("figma", {
            text: "",
            kind: "link",
            url: "https://www.figma.com/design/BAZsTPbh6W1r66Bdo/Checkout-flow",
          }),
          note("old", { text: "Why?", pinnedTo: "m1", guestId: sam }),
          note("new", { text: "Agreed", pinnedTo: "m2", quote: "Use a 15 minute TTL" }),
          note("page", { text: "Mockup", kind: "artifact", artifact }),
          note("code", { text: "Login fix", kind: "code", changes }),
          note("pr", {
            text: "",
            kind: "pull-request",
            url: "https://github.com/acme/app/pull/12",
            pullRequest,
          }),
          note("empty", { text: "Untitled", kind: "artifact" }),
          note("other", { text: "", kind: "artifact" }),
        ],
        [
          ...["task", "link", "figma", "old", "new", "page", "code", "pr"].map((id) =>
            arrow(`note:${id}`, "card:thread"),
          ),
          arrow("card:thread", "note:task"),
          arrow("card:thread", "note:empty"),
          arrow("card:thread", "note:other"),
        ],
      ),
      { ...people, viewer: sam },
      [{ id: "m1", author: null, text: "The token TTL is 900s." }],
    );
    expect(context.cards.map(({ label, text }) => [label, text])).toEqual([
      ["Task from You", "Fix login\nStatus: done"],
      ["Link from Owner", "Spec\nhttps://example.com/spec"],
      // An embed goes as its source, title and address, for the agent to open with its own tools.
      [
        "Figma link from Owner",
        "Checkout flow\nhttps://www.figma.com/design/BAZsTPbh6W1r66Bdo/Checkout-flow",
      ],
      ["Comment from You on a reply", 'On the reply: "The token TTL is 900s."\nWhy?'],
      ["Comment from Owner on a reply", 'On the reply: "Use a 15 minute TTL"\nAgreed'],
      ['Page "Mockup"', "Mockup\n\n<!doctype html><p>Hi</p>"],
      // A code window carries its files and counts, never a patch.
      [
        'Code window "Login fix"',
        "Login fix\nChanged 3 files, +5 −1:\nsrc/login.ts +4 -1\nREADME.md +1 -0\nand 1 more file",
      ],
      // A pull request window carries what the owner's server last read of it.
      [
        'Pull request #12 "Fix login"',
        [
          "acme/app#12: Fix login",
          "State: open, fix-login into main",
          "Checks: 1 failing (lint), 2 passing",
          "100+ commits, 1 file changed, +4 -1",
          "https://github.com/acme/app/pull/12",
        ].join("\n"),
      ],
    ]);
    // What is sent is kept and shown to everyone, so it names people as everyone reads them;
    // the chip says what the card itself says.
    expect(context.cards.map(({ sharedLabel, excerpt }) => [sharedLabel, excerpt])).toEqual([
      ["Task from Sam", "Fix login"],
      ["Link from the owner", "Spec"],
      ["Figma link from the owner", "Checkout flow"],
      ["Comment from Sam on a reply", "Why?"],
      ["Comment from the owner on a reply", "Agreed"],
      ['Page "Mockup"', ""],
      ['Code window "Login fix"', ""],
      ['Pull request #12 "Fix login"', ""],
    ]);
    const named = boardPromptContext(
      board([note("n", { text: "Ship it\non Friday" })], [arrow("note:n", "card:thread")]),
      { ...people, ownerName: "Alex" },
    );
    expect(
      named.cards.map(({ label, sharedLabel, excerpt }) => [label, sharedLabel, excerpt]),
    ).toEqual([["Note from You", "Note from Alex", "Ship it"]]);
    expect(context.artifact?.id).toBe("empty");
    expect(context.artifactEdgeIds[0]).toBe("card:thread>note:empty");
  });

  it("marks the line from the box a code window shows, and sums its changes", () => {
    const code = board(
      [
        note("box", { kind: "thread" }),
        note("diff", { kind: "code" }),
        note("loose", { kind: "code" }),
        note("idea"),
      ],
      [
        arrow("note:idea", "note:diff"),
        arrow("note:box", "note:diff"),
        arrow("card:thread", "note:loose"),
        arrow("note:diff", "note:box"),
      ],
    );
    expect([...boardCodeEdgeIds(code)]).toEqual(["note:box>note:diff", "card:thread>note:loose"]);
    expect(
      boardCodeTotals({
        files: [{ path: "a", additions: 1, deletions: 0 }],
        additions: 1,
        deletions: 0,
      }),
    ).toBe("1 file, +1 −0");
    expect(boardCodeTotals({ files: [], more: 51, additions: 42, deletions: 7 })).toBe(
      "51 files, +42 −7",
    );
  });

  it("carries a comment thread whole, each comment as its author's, the newest that fit", () => {
    const reply = (id: string, text: string, guestId?: GuestId) => ({
      id,
      text,
      at: "2026-11-13T00:00:00.000Z",
      ...(guestId === undefined ? {} : { guestId }),
    });
    const talk = note("talk", {
      text: "Ship it?",
      kind: "comment",
      guestId: sam,
      resolved: true,
      replies: [
        reply("r1", "Not yet\nTests fail"),
        reply("r2", "Fixed", sam),
        // Agents' answers read as whose agent wrote them.
        { ...reply("r3", "Tests pass now.", sam), agent: { turnId: "t3", boxId: "b" } },
        { ...reply("r4", "Ship it.\n"), agent: { turnId: "t4", boxId: "thread" } },
      ],
    });
    const context = boardPromptContext(board([talk], [arrow("note:talk", "card:thread")]), {
      ...people,
      viewer: sam,
    });
    expect(
      context.cards.map(({ label, sharedLabel, text, excerpt }) => ({
        label,
        sharedLabel,
        text,
        excerpt,
      })),
    ).toEqual([
      {
        label: "Comments from You",
        sharedLabel: "Comments from Sam",
        text: "Sam: Ship it?\nThe owner: Not yet\nTests fail\nSam: Fixed\nSam's agent: Tests pass now.\nThe owner's agent: Ship it.",
        excerpt: "Ship it?",
      },
    ]);
    // Asked from the thread, the card ends with the question just sent, as its asker's.
    expect(boardCommentPromptCard(talk, { ...people, viewer: sam }, "Is it?")?.text).toBe(
      `${context.cards[0]?.text}\nSam: Is it?`,
    );
    expect(boardCommentPromptCard(talk, people, " ")?.text).toBe(context.cards[0]?.text);
    // A long thread keeps its first comment and its newest replies, and says what it left out.
    const long = "x".repeat(ROOM_BOARD_NOTE_MAX_LENGTH);
    const full = note("talk", {
      text: "Ship it?",
      kind: "comment",
      replies: Array.from({ length: ROOM_BOARD_MAX_REPLIES }, (_, index) =>
        reply(`r${index}`, `${index} ${long}`),
      ),
    });
    const [cut] = boardPromptContext(
      board([full], [arrow("note:talk", "card:thread")]),
      people,
    ).cards;
    const lines = cut?.text.split("\n") ?? [];
    expect(cut?.text.length).toBeLessThanOrEqual(4_000);
    expect(lines[0]).toBe("The owner: Ship it?");
    expect(lines[1]).toMatch(/^\(\d+ earlier replies left out\)$/);
    expect(lines.at(-1)).toBe(`The owner: ${ROOM_BOARD_MAX_REPLIES - 1} ${long}`);
    expect(Number(/\d+/.exec(lines[1] ?? "")?.[0]) + lines.length - 2).toBe(ROOM_BOARD_MAX_REPLIES);
  });

  it("carries the cards into any box and into the artifact it rewrites, never thread boxes", () => {
    const shared = board(
      [
        note("a"),
        note("b"),
        note("dark", { text: "Make it dark mode", guestId: sam }),
        note("art", { text: "Mockup", kind: "artifact" }),
        note("other", { text: "Other", kind: "artifact" }),
        note("box", { text: "Sam's box", kind: "thread", guestId: sam }),
        note("box2", { text: "", kind: "thread" }),
      ],
      [
        arrow("note:a", "note:art"),
        arrow("note:b", "note:a"),
        arrow("note:dark", "note:box"),
        // Another box pointing in is a conversation of its own, not a card.
        arrow("note:box2", "note:box"),
        arrow("note:box", "note:art"),
        arrow("note:box", "note:other"),
        arrow("note:art", "note:box"),
        arrow("card:thread", "note:art"),
      ],
    );
    const sams = boardPromptContext(shared, people, [], "box");
    expect(sams.cards.map((card) => [card.ref, card.label])).toEqual([
      ["note:a", "Note from You"],
      ["note:dark", "Note from Sam"],
      ["note:b", "Note from You"],
    ]);
    // The first artifact the box has a line to is the one its replies rewrite.
    expect(sams.artifact?.id).toBe("art");
    expect(sams.artifacts.map((artifact) => artifact.id)).toEqual(["art", "other"]);
    expect(sams.artifactEdgeIds).toEqual(["note:box>note:art", "note:box>note:other"]);
    expect([...sams.edgeIds]).toEqual(["note:a>note:art", "note:b>note:a", "note:dark>note:box"]);
    // Picking the other one rewrites it instead, and the first goes as a card like any other.
    const picked = boardPromptContext(shared, people, [], "box", "other");
    expect(picked.artifact?.id).toBe("other");
    expect(picked.artifacts).toEqual(sams.artifacts);
    expect(picked.cards.map((card) => card.ref)).toEqual([
      "note:dark",
      "note:art",
      "note:a",
      "note:b",
    ]);
    // One the box has no line to, or that is gone, is no pick: the first stays.
    expect(boardPromptContext(shared, people, [], "box", "gone").artifact?.id).toBe("art");
    expect(boardPromptContext(shared, people, [], "box2", "art").artifact).toBeNull();
    // The room thread's own card rewrites the same artifact and carries the cards into it.
    const room = boardPromptContext(shared, people);
    expect(room.cards.map((card) => card.ref)).toEqual(["note:a", "note:b"]);
    expect(room.artifactEdgeIds).toEqual(["card:thread>note:art"]);
    // A box with no line to an artifact rewrites nothing.
    expect(boardPromptContext(shared, people, [], "box2").artifact).toBeNull();
  });

  it("makes the empty artifact a new line ends on a live view, and follows a view to its source", () => {
    const version = (turnId: string) => ({ body: "# Plan", turnId, updatedAt: "2026-11-12" });
    const shared = board(
      [
        note("one", { text: "First", kind: "artifact", artifact: version("run:1") }),
        note("two", { text: "", kind: "artifact", artifact: version("run:2") }),
        note("view", { text: "Phone", kind: "artifact", viewOf: "one" }),
        note("empty", { text: "Empty", kind: "artifact" }),
        note("blank", { text: "Blank", kind: "artifact" }),
        note("plain"),
        note("box", { text: "Box", kind: "thread" }),
        note("bare", { text: "Bare", kind: "thread" }),
        note("lost", { text: "Lost", kind: "artifact", viewOf: "gone" }),
      ],
      [
        arrow("note:box", "note:blank"),
        arrow("note:box", "note:one"),
        arrow("note:box", "note:view"),
        arrow("note:box", "note:two"),
        arrow("note:box", "note:empty"),
      ],
    );
    const rows: ReadonlyArray<readonly [string, string, string | undefined, string | null]> = [
      // From an artifact: the one it shows, which may have nothing in it yet.
      ["note:two", "note:empty", undefined, "two"],
      ["note:view", "note:empty", undefined, "one"],
      ["note:blank", "note:empty", undefined, "blank"],
      // From a box: the one it rewrites, else the first it has a line to.
      ["note:box", "note:empty", undefined, "blank"],
      ["note:box", "note:empty", "two", "two"],
      ["note:box", "note:empty", "view", "one"],
      // Nothing to follow, or nowhere empty to show it: a card with content, or a view already.
      ["note:bare", "note:empty", undefined, null],
      ["note:plain", "note:empty", undefined, null],
      ["note:lost", "note:empty", undefined, null],
      ["note:one", "note:two", undefined, null],
      ["note:two", "note:view", undefined, null],
      ["note:one", "note:plain", undefined, null],
      ["note:one", "card:thread", undefined, null],
      ["note:empty", "note:empty", undefined, null],
    ];
    for (const [from, to, picked, source] of rows) {
      expect([from, to, picked, boardArtifactViewSource(shared, from, to, picked)]).toEqual([
        from,
        to,
        picked,
        source,
      ]);
    }
    // A box with an artifact and a view of it has one artifact to rewrite, however it is named.
    const context = boardPromptContext(shared, people, [], "box");
    expect(context.artifacts.map((artifact) => artifact.id)).toEqual([
      "blank",
      "one",
      "two",
      "empty",
    ]);
    expect(context.artifactEdgeIds).toHaveLength(5);
    expect(boardPromptContext(shared, people, [], "box", "view").artifact?.id).toBe("one");
    const lone = board(shared.notes, [arrow("note:bare", "note:view")]);
    expect(boardPromptContext(lone, people, [], "bare").artifacts).toEqual([shared.notes[0]]);
    expect(boardOwnBoxFor(lone, null, "one")).toBe("bare");
    // A view goes with a prompt as what it shows, and not beside the artifact itself.
    const carried = board(shared.notes, [arrow("note:view", "note:bare")]);
    expect(boardPromptContext(carried, people, [], "bare").cards.map((card) => card.text)).toEqual([
      "Phone\n\n# Plan",
    ]);
    const twice = board(shared.notes, [
      arrow("note:view", "note:bare"),
      arrow("note:one", "note:bare"),
    ]);
    expect(boardPromptContext(twice, people, [], "bare").cards.map((card) => card.ref)).toEqual([
      "note:one",
    ]);
    const [one, two, view, , , , , , lost] = shared.notes;
    expect(boardArtifactVersionNote(shared, view!, true)).toBe('Live view of "First"');
    expect(boardArtifactVersionNote(shared, one!, true)).toBe("Next reply goes here");
    expect(boardArtifactVersionNote(shared, two!, false)).toBeNull();
    expect(boardArtifactVersionNote(shared, lost!, false)).toBeNull();
  });

  it("sends a card once, again once it changed, always when pinned, and new on an old board", () => {
    const sentAt = "2026-11-13T10:00:00.000Z";
    const before = "2026-11-13T09:00:00.000Z";
    const after = "2026-11-13T11:00:00.000Z";
    const line = (from: string, fields: Partial<RoomBoardEdge> = {}): RoomBoardEdge => ({
      id: `${from}>box`,
      from: `note:${from}`,
      to: "note:box",
      ...fields,
    });
    const marked: RoomBoard = {
      positions: {},
      notes: [
        note("box", { kind: "thread", text: "Box" }),
        note("old"),
        note("sent", { editedAt: before }),
        note("edited", { editedAt: after }),
        note("talk", {
          kind: "comment",
          replies: [
            { id: "r", text: "Yes", at: before },
            // This box's own agent answering is no change to send back to it.
            { id: "agent:t", text: "Done", at: after, agent: { turnId: "t", boxId: "box" } },
          ],
        }),
        note("replied", { kind: "comment", replies: [{ id: "r", text: "No", at: after }] }),
        note("pin"),
      ],
      edges: [
        line("old"),
        line("sent", { sentAt }),
        line("edited", { sentAt }),
        line("talk", { sentAt }),
        line("replied", { sentAt }),
        line("pin", { sentAt, pinned: true }),
      ],
    };
    const context = boardPromptContext(marked, people, [], "box");
    expect(context.cards.map((card) => [card.ref, card.status, boardPromptCardGoes(card)])).toEqual(
      [
        ["note:old", "new", true],
        ["note:sent", "sent", false],
        ["note:edited", "updated", true],
        ["note:talk", "sent", false],
        ["note:replied", "updated", true],
        ["note:pin", "pinned", true],
      ],
    );
    expect(context.cards.find((card) => card.ref === "note:pin")?.edgeIds).toEqual(["pin>box"]);
    expect(context.edgeStatus.get("sent>box")).toBe("sent");
    expect(context.edgeStatus.get("old>box")).toBe("new");
    // A card newly connected by a second line goes again; one sent never uses up a prompt's room.
    const relinked = boardPromptContext(
      {
        ...marked,
        edges: [...(marked.edges ?? []), { id: "sent>talk", from: "note:sent", to: "note:talk" }],
      },
      people,
      [],
      "box",
    );
    expect(relinked.cards.find((card) => card.ref === "note:sent")?.status).toBe("new");
    const many = Array.from({ length: BOARD_PROMPT_MAX_CARDS + 2 }, (_, index) =>
      note(`s${index}`),
    );
    const crowded = boardPromptContext(
      {
        positions: {},
        notes: [note("box", { kind: "thread" }), ...many, note("fresh")],
        edges: [...many.map((each) => line(each.id, { sentAt })), line("fresh")],
      },
      people,
      [],
      "box",
    );
    expect(crowded.cards.at(-1)?.ref).toBe("note:fresh");
    // A line between cards counts as sent only for the boxes a prompt carried it to; an older
    // board's single mark on it is no box's.
    const shared: RoomBoard = {
      ...marked,
      notes: [...marked.notes, note("box2", { kind: "thread" }), note("far")],
      edges: [
        ...(marked.edges ?? []),
        { id: "far>sent", from: "note:far", to: "note:sent", sentAt, sentFor: { box: sentAt } },
        { id: "sent>box2", from: "note:sent", to: "note:box2" },
      ],
    };
    const statuses = (boxId: string) =>
      boardPromptContext(shared, people, [], boxId).cards.map((card) => [card.ref, card.status]);
    expect(statuses("box")).toContainEqual(["note:far", "sent"]);
    expect(statuses("box2")).toEqual([
      ["note:sent", "new"],
      ["note:far", "new"],
    ]);
    // What a prompt carried, marked the way the server marks it, reads back as sent, however far.
    const chain: RoomBoard = {
      positions: {},
      notes: [note("x", { kind: "thread" }), note("y", { kind: "thread" }), note("b"), note("a")],
      edges: [
        { id: "a>b", from: "note:a", to: "note:b" },
        { id: "b>x", from: "note:b", to: "note:x" },
        { id: "b>y", from: "note:b", to: "note:y" },
      ],
    };
    const carried = boardPromptContext(chain, people, [], "x").cards.map((card) => card.ref);
    const afterSend = roomBoardWithCardsSent(chain, "x", undefined, carried, sentAt);
    const read = (boxId: string) =>
      boardPromptContext(afterSend, people, [], boxId).cards.map((card) => [card.ref, card.status]);
    expect(read("x")).toEqual([
      ["note:b", "sent"],
      ["note:a", "sent"],
    ]);
    expect(read("y")).toEqual([
      ["note:b", "new"],
      ["note:a", "new"],
    ]);
  });

  it("says who else changed or connected a card, and flags a pinned card rewritten since it went", () => {
    const sentAt = "2026-11-13T10:00:00.000Z";
    const later = "2026-11-13T11:00:00.000Z";
    const board: RoomBoard = {
      positions: {},
      notes: [
        note("box", { kind: "thread" }),
        // The owner's note Sam rewrote before it ever went.
        note("mine", { editedAt: later, editedBy: sam }),
        // Pinned, and rewritten by Sam since it last went.
        note("pinned", { editedAt: later, editedBy: sam }),
        // Pinned, and changed only by the owner since.
        note("own", { editedAt: later, editedBy: null }),
        note("handed", { guestId: sam }),
      ],
      edges: [
        { id: "mine>box", from: "note:mine", to: "note:box" },
        { id: "pinned>box", from: "note:pinned", to: "note:box", sentAt, pinned: true },
        { id: "own>box", from: "note:own", to: "note:box", sentAt, pinned: true },
        { id: "handed>box", from: "note:handed", to: "note:box", guestId: sam },
      ],
    };
    const cards = boardPromptContext(board, people, [], "box").cards;
    const of = (id: string) => cards.find((card) => card.ref === `note:${id}`);
    expect(of("mine")).toMatchObject({ label: "Note from You", editedBy: "Sam", status: "new" });
    expect(of("mine")?.changedBy).toBeUndefined();
    expect(of("pinned")).toMatchObject({ status: "pinned", changedBy: "Sam" });
    expect(of("own")?.changedBy).toBeUndefined();
    expect(of("handed")).toMatchObject({ label: "Note from Sam", addedBy: "Sam" });
    expect(of("mine")?.addedBy).toBeUndefined();
  });

  it("says where a note stands with its agent, lets a done one go again, and clears done ones", () => {
    const sentAt = "2026-11-13T10:00:00.000Z";
    const doneAt = "2026-11-13T10:05:00.000Z";
    const later = "2026-11-13T11:00:00.000Z";
    const into = (from: string, fields: Partial<RoomBoardEdge> = {}): RoomBoardEdge => ({
      id: `${from}>doc`,
      from: `note:${from}`,
      to: "note:doc",
      ...fields,
    });
    const marked: RoomBoard = {
      positions: {},
      notes: [
        note("box", { kind: "thread" }),
        note("other", { kind: "thread" }),
        note("doc", { kind: "artifact" }),
        note("fresh"),
        note("sent"),
        note("done", { guestId: sam }),
        // A mark is a note like any other.
        note("mark", { mark: { selector: "h1" } }),
        note("edited", { editedAt: later }),
        note("again"),
        note("task", { kind: "task" }),
        note("pin"),
      ],
      edges: [
        { id: "box>doc", from: "note:box", to: "note:doc" },
        into("fresh"),
        into("sent", { sentAt }),
        into("done", { sentAt, doneAt }),
        into("mark", { sentAt, doneAt }),
        into("edited", { sentAt, doneAt }),
        // Sent again since the run that finished with it.
        into("again", { sentAt: later, doneAt }),
        into("task", { sentAt, doneAt }),
        { id: "pin>box", from: "note:pin", to: "note:box", sentAt, doneAt, pinned: true },
        // Done for one box and new to another reads as what is left to do.
        { id: "pin>other", from: "note:pin", to: "note:other" },
      ],
    };
    const contextsOf = (from: RoomBoard) =>
      new Map(["box", "other"].map((id) => [id, boardPromptContext(from, people, [], id)]));
    const statuses = boardNoteAgentStatuses(contextsOf(marked));
    expect([...statuses].map(([ref, status]) => [ref, status.state, status.boxId])).toEqual([
      ["note:fresh", "going", "box"],
      ["note:sent", "sent", "box"],
      ["note:done", "done", "box"],
      ["note:mark", "done", "box"],
      ["note:edited", "going", "box"],
      ["note:again", "sent", "box"],
      ["note:task", "done", "box"],
      ["note:pin", "going", "box"],
    ]);
    // With the agent only while the run its prompt started is the one running.
    const sent = statuses.get("note:sent")!;
    expect(boardNoteAgentState(sent, { startedAt: sentAt })).toBe("working");
    expect(boardNoteAgentState(sent, { startedAt: later })).toBe("sent");
    expect(boardNoteAgentState(sent, undefined)).toBe("sent");
    expect(boardNoteAgentState(statuses.get("note:done")!, { startedAt: sentAt })).toBe("done");
    expect(boardNoteAgentState(statuses.get("note:fresh")!, { startedAt: sentAt })).toBe("going");

    // Plain notes are what a box counts and clears: a task keeps its own status.
    const cards = contextsOf(marked).get("box")?.cards ?? [];
    const notes = boardConnectedNotes(marked, statuses, cards);
    expect(notes.map((one) => one.note.id)).not.toContain("task");
    expect(boardNotesSummary(notes)).toBe("7 notes: 2 done, 2 sent, 3 to send");
    expect(boardNotesSummary([])).toBeNull();
    expect(boardDoneNoteIds(notes, null)).toEqual(["done", "mark"]);
    // A guest clears only their own.
    expect(boardDoneNoteIds(notes, sam)).toEqual(["done"]);
    expect(
      boardConnectedNotes(marked, statuses, cards, "note:doc").map((one) => one.note.id),
    ).not.toContain("pin");

    // "Send again" arms the note for the next prompt and sends nothing.
    const changes = boardResendChanges(marked, statuses.get("note:done")!.card);
    expect(changes).toEqual([{ type: "edge.resend", edgeId: "done>doc" }]);
    const rearmed = Result.getOrThrow(
      applyRoomBoardChange(
        marked,
        { hasCard: () => false, hasPerson: () => true },
        // The box is the owner's: only they have its lines carry a card again.
        null,
        changes[0]!,
        later,
      ),
    );
    expect(boardNoteAgentStatuses(contextsOf(rearmed)).get("note:done")?.state).toBe("going");
    expect(rearmed.edges?.find((edge) => edge.id === "mark>doc")).toEqual(
      into("mark", { sentAt, doneAt }),
    );
  });

  it("offers a section's cards as its line's, read now, and only a prompt taking them marks them", () => {
    const sentAt = "2026-11-13T12:00:00.000Z";
    const tray: RoomBoard = {
      positions: {},
      notes: [
        note("box", { kind: "thread", x: 2_000 }),
        note("other", { kind: "thread", x: 3_000 }),
        note("tray", { section: true, text: " Tasks ", size: { w: 640, h: 420 } }),
        note("in1", { x: 20, y: 60 }),
        note("in2", { x: 240, y: 60, guestId: sam }),
        note("out", { x: 900, y: 0 }),
        note("why", { x: 900, y: 300 }),
      ],
      edges: [
        { id: "tray>box", from: "note:tray", to: "note:box" },
        { id: "why>tray", from: "note:why", to: "note:tray" },
      ],
    };
    const context = boardPromptContext(tray, people, [], "box");
    const tasks = { ref: "note:tray", title: "Tasks", edgeIds: ["tray>box"] };
    expect(
      context.cards.map(({ ref, status, edgeIds, section }) => ({ ref, status, edgeIds, section })),
    ).toEqual([
      { ref: "note:in1", status: "new", edgeIds: ["tray>box"], section: tasks },
      { ref: "note:in2", status: "new", edgeIds: ["tray>box"], section: tasks },
      { ref: "note:why", status: "new", edgeIds: ["why>tray"], section: undefined },
    ]);
    expect(context.edgeStatus.get("tray>box")).toBe("new");
    // Its owner sees the section's cards as one chip, and every other card as its own.
    expect(
      boardPromptChips(context.cards).map((chip) =>
        "section" in chip ? [chip.section.title, chip.cards.length] : [chip.card.ref],
      ),
    ).toEqual([["Tasks", 2], ["note:why"]]);
    expect(boardPromptChips(context.cards.slice(1)).map((chip) => "card" in chip)).toEqual([
      true,
      true,
    ]);
    // A box the section has no line to is offered none of it.
    expect(boardPromptContext(tray, people, [], "other").cards).toEqual([]);
    // A line drawn from a box out to a section or a note is stored going in, so it carries them.
    expect(boardDrawnLineEnds(tray, "note:other", "note:tray")).toEqual({
      from: "note:tray",
      to: "note:other",
    });
    expect(boardDrawnLineEnds(tray, "note:other", "note:out").to).toBe("note:other");
    expect(boardDrawnLineEnds(tray, "note:out", "note:tray").to).toBe("note:tray");
    expect(boardDrawnLineEnds(tray, "note:other", "note:box").to).toBe("note:box");
    // Only the cards a prompt took read as sent; one moved in since goes, one moved out is gone.
    const sent = roomBoardWithCardsSent(tray, "box", undefined, ["note:in1"], sentAt);
    const moved: RoomBoard = {
      ...sent,
      notes: sent.notes.map((card) =>
        card.id === "out"
          ? { ...card, x: 400, y: 200 }
          : card.id === "in2"
            ? { ...card, x: 1_400 }
            : card,
      ),
    };
    expect(
      boardPromptContext(moved, people, [], "box").cards.map((card) => [card.ref, card.status]),
    ).toEqual([
      ["note:in1", "sent"],
      ["note:out", "new"],
      ["note:why", "new"],
    ]);
    // A pinned section line pins every card in it.
    const pinned = {
      ...tray,
      edges: tray.edges?.map((edge) => ({ ...edge, pinned: true as const })),
    };
    expect(boardPromptContext(pinned, people, [], "box").cards.map((card) => card.status)).toEqual([
      "pinned",
      "pinned",
      "pinned",
    ]);
  });

  it("shows an artifact as a page only when it is a whole HTML document", () => {
    expect(isBoardHtmlArtifact("\n  <!DOCTYPE html><html></html>")).toBe(true);
    expect(isBoardHtmlArtifact('<html lang="en"><body>Hi</body></html>')).toBe(true);
    expect(isBoardHtmlArtifact("# Plan\n\n<html> is a tag")).toBe(false);
    expect(isBoardHtmlArtifact("<div>Hi</div>")).toBe(false);
  });

  it("names the page a box's reply wrote, bare, fenced or after a few words", () => {
    const page =
      '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <title>Launch plan</title>\n  <style>\n    body { color: #222; }\n  </style>\n</head>\n<body><h1>Plan</h1></body>\n</html>';
    for (const reply of [
      page,
      `\`\`\`html\n${page}\n\`\`\``,
      `Here is the page:\n\n\`\`\`html\n${page}\n\`\`\`\n\nOpen it in a browser.`,
    ]) {
      const kept = roomBoxReply(reply);
      expect(isBoardHtmlArtifact(kept)).toBe(true);
      expect(boardHtmlTitle(kept)).toBe("Launch plan");
    }
    expect(isBoardHtmlArtifact(roomBoxReply("Fixed **two** tests."))).toBe(false);
  });

  it.each([
    {
      html: "<!doctype html><html><head><title> Q3 &amp; Q4\n plan </title></head><h1>Other</h1>",
      title: "Q3 & Q4 plan",
    },
    {
      html: '<html><body><h2 class="x">A <em>bold</em> idea</h2></body></html>',
      title: "A bold idea",
    },
    { html: "<html><head><title></title></head><body><h1>Fallback</h1>", title: "Fallback" },
    // A reply cut short before its title closes names nothing.
    { html: "<!doctype html><html><head><title>Cut sho", title: null },
  ])("names an HTML page by its title or first heading: $title", ({ html, title }) => {
    expect(boardHtmlTitle(html)).toBe(title);
  });
});

describe("boardCardsLine", () => {
  const sam = GuestId.make("sam");
  const guests = [
    { id: sam, name: "Sam" },
    { id: "ana", name: "Ana" },
  ];
  const sent = [
    "Note from the owner",
    "Note from the owner",
    "Task from Sam",
    'Artifact "Plan"',
    "Note from Ana",
  ];
  it.each([
    {
      name: "the owner reads their own cards as theirs, counted",
      people: { guests, viewer: null },
      line: '2 notes from You, Task from Sam, Artifact "Plan", Note from Ana',
    },
    {
      name: "a guest reads the owner's by name and their own as theirs",
      people: { guests, viewer: sam, ownerName: "Theo" },
      line: '2 notes from Theo, Task from You, Artifact "Plan", Note from Ana',
    },
    {
      name: "an owner with no name shown is the owner, as the chips say",
      people: { guests, viewer: "ana" },
      line: '2 notes from Owner, Task from Sam, Artifact "Plan", Note from You',
    },
  ])("$name", ({ people, line }) => {
    expect(boardCardsLine(sent, people)).toBe(line);
  });

  it("counts the same card label of another kind without making up a plural", () => {
    expect(boardCardsLine(['Artifact "Plan"', 'Artifact "Plan"'], { guests, viewer: null })).toBe(
      'Artifact "Plan" (2)',
    );
  });

  it("counts links by their source", () => {
    const links = ["Figma link from Sam", "Figma link from Sam", "Google Sheets link from Sam"];
    expect(boardCardsLine(links, { guests, viewer: sam })).toBe(
      "2 Figma links from You, Google Sheets link from You",
    );
  });
});

describe("boardArtifactAuthor", () => {
  const sam = GuestId.make("sam");
  const eve = GuestId.make("eve");
  const guests = [
    { id: sam, name: "Sam" },
    { id: eve, name: "Eve" },
  ];

  it("names whose agent wrote an artifact, and the guest who asked the owner's", () => {
    const owner = { guests, viewer: null };
    const asSam = { guests, viewer: sam };
    expect(boardArtifactAuthor({}, owner)).toBe("Your agent");
    expect(boardArtifactAuthor({ askedBy: sam }, owner)).toBe("Your agent, asked by Sam");
    expect(boardArtifactAuthor({ askedBy: sam }, asSam)).toBe("Owner's agent, asked by you");
    expect(boardArtifactAuthor({ guestId: sam }, owner)).toBe("Sam's agent");
    expect(boardArtifactAuthor({ guestId: sam, askedBy: sam }, asSam)).toBe("Your agent");
    // A version a person wrote by hand names them, not an agent.
    expect(boardArtifactAuthor({ guestId: sam, byHand: true }, owner)).toBe("Written by Sam");
    expect(boardArtifactAuthor({ guestId: sam, byHand: true }, asSam)).toBe("Written by you");
    expect(boardArtifactAuthor({ byHand: true }, asSam)).toBe("Written by Owner");
  });

  it("names whose agent answers in a comment thread, and on what, while it replies and after", () => {
    const owner = { guests, viewer: null, ownerName: "Alex" };
    const asSam = { guests, viewer: sam };
    const agent = { turnId: "t", boxId: "b", model: "Haiku" };
    expect(boardCommentAgentAuthor({ guestId: sam, agent }, owner)).toBe("Sam's agent · Haiku");
    expect(boardCommentAgentAuthor({ agent }, asSam)).toBe("Owner's agent · Haiku");
    expect(boardCommentAgentAuthor({ agent: {} }, owner)).toBe("Your agent");
    // An agent's face says the same aloud and on hover.
    expect(boardAgentFaceLabel({ guestId: sam, agent }, owner)).toBe("Sam's agent, Haiku");
    expect(boardAgentFaceLabel({ agent: {} }, owner)).toBe("Your agent");
    // The same card the owner's agent made reads as theirs to everyone else, named.
    const replayed = { agent: { model: "Board: notes to tasks" } };
    expect(boardCommentAgentAuthor(replayed, owner)).toBe("Your agent · Board: notes to tasks");
    expect(boardCommentAgentAuthor(replayed, { ...asSam, ownerName: "Alex" })).toBe(
      "Alex's agent · Board: notes to tasks",
    );
    expect(boardCommentReplying({ guestId: sam, phase: "thinking" }, owner)).toBe(
      "Sam's agent is replying… · Thinking",
    );
    expect(boardCommentReplying({ phase: "tool", detail: "Editing files" }, owner)).toBe(
      "Your agent is replying… · Editing files",
    );
  });

  it("says which way a restore goes, by which version is older", () => {
    const older = "2026-11-12T00:00:00.000Z";
    const newer = "2026-11-12T00:05:00.000Z";
    expect(boardRestoreLabel({ updatedAt: newer, previous: { updatedAt: older } })).toBe(
      "Restore previous",
    );
    expect(boardRestoreLabel({ updatedAt: older, previous: { updatedAt: newer } })).toBe(
      "Back to latest",
    );
    expect(boardRestoreLabel({ updatedAt: older, previous: { updatedAt: older } })).toBe(
      "Restore previous",
    );
  });

  it("says whose agents are writing an artifact now, the owner's first", () => {
    const owner = { guests, viewer: null, ownerName: "Alex" };
    const running = [
      { guestId: sam, prompt: "", artifactId: "art" },
      { guestId: eve, prompt: "", artifactId: "other" },
    ];
    expect(boardArtifactWriting("art", [], null, owner)).toBeNull();
    expect(boardArtifactWriting("art", running, null, { guests, viewer: sam })).toBe(
      "Your agent is writing…",
    );
    expect(boardArtifactWriting("art", running, "art", owner)).toBe(
      "Your agent and Sam's agent are writing…",
    );
    expect(
      boardArtifactWriting(
        "art",
        [...running, { guestId: eve, prompt: "", artifactId: "art" }],
        "art",
        { guests, viewer: eve, ownerName: "Alex" },
      ),
    ).toBe("Alex's agent, Sam's agent and your agent are writing…");
  });
});

describe("thread boxes", () => {
  const sam = GuestId.make("sam");
  const eve = GuestId.make("eve");
  const guests = [
    { id: sam, name: "Sam" },
    { id: eve, name: "Eve" },
  ];
  const box = (id: string, guestId?: GuestId): RoomBoardNote => ({
    id,
    text: id === "b1" ? " Pricing " : "",
    x: 0,
    y: 0,
    kind: "thread",
    ...(guestId === undefined ? {} : { guestId }),
  });
  const shared: RoomBoard = {
    positions: {},
    notes: [
      box("b1"),
      box("b2", sam),
      { id: "art", text: "Mockup", x: 0, y: 0, kind: "artifact" },
      { id: "n", text: "Dark mode", x: 0, y: 0 },
    ],
    edges: [
      { id: "e1", from: "note:b2", to: "note:art" },
      { id: "e2", from: "card:thread", to: "note:art" },
    ],
  };

  it("lists the room thread's own box first, and lets only its person prompt each", () => {
    const boxes = boardThreadBoxes(shared, "Launch");
    expect(boxes).toEqual([
      { id: "thread", guestId: undefined, title: "Launch" },
      { id: "b1", guestId: undefined, title: "Pricing" },
      { id: "b2", guestId: sam, title: "" },
    ]);
    const [room, own, sams] = boxes;
    expect([room, own, sams].map((each) => canPromptBoardBox(each!, null))).toEqual([
      true,
      true,
      false,
    ]);
    expect([room, own, sams].map((each) => canPromptBoardBox(each!, sam))).toEqual([
      false,
      false,
      true,
    ]);
    expect(canPromptBoardBox(sams!, eve)).toBe(false);
    // A comment thread asks only the viewer's own boxes, the room thread's card first.
    expect(boardCommentAskBoxes(boxes, null)).toEqual([
      { id: "thread", label: "Your agent · Launch" },
      { id: "b1", label: "Your agent · Pricing" },
    ]);
    expect(boardCommentAskBoxes(boxes, sam)).toEqual([
      { id: "b2", label: "Your agent · Untitled agent box" },
    ]);
    expect(boardCommentAskBoxes(boxes, eve)).toEqual([]);
    // A cloud board has no thread of its own, so its boxes are only people's.
    expect(boardThreadBoxes(shared, "Launch", false).map((each) => each.id)).toEqual(["b1", "b2"]);
  });

  it("holds agents on a cloud board only when its host lets people bring theirs", () => {
    expect(roomBoardHolds(undefined)).toEqual({ room: true, agents: true, windows: true });
    expect(roomBoardHolds({ agents: true })).toEqual({ room: false, agents: true, windows: false });
    expect(roomBoardHolds({ agents: false })).toEqual({
      room: false,
      agents: false,
      windows: false,
    });
  });

  it("says whose agent runs a box, a guest's by who ran its last turn", () => {
    const sent: { readonly guestId?: string } = {};
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: eve })).toBe("Sam's agent box");
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: sam })).toBe("Your agent box");
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: eve }, { guestId: sam })).toBe(
      "Sam's agent",
    );
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: sam }, { guestId: sam })).toBe(
      "Your agent",
    );
    expect(boardBoxAgentLabel({}, { guests, viewer: null })).toBe("Your agent");
    expect(boardBoxAgentLabel({}, { guests, viewer: sam, ownerName: "Alex" })).toBe("Alex's agent");
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: null }, sent)).toBe(
      "Sam, through your agent",
    );
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: sam }, sent)).toBe(
      "You, through the owner's agent",
    );
    expect(boardBoxAgentLabel({ guestId: sam }, { guests, viewer: eve }, sent)).toBe(
      "Sam, through the owner's agent",
    );
    expect(boardBoxName({ id: "b1", title: "Pricing" }, { guests, viewer: null })).toBe(
      'Your agent box "Pricing"',
    );
    expect(boardBoxName({ id: "b2", guestId: sam, title: "" }, { guests, viewer: null })).toBe(
      "Sam's agent box",
    );
  });

  it("says whose agent worked on a card, not whose card it is", () => {
    expect(boardAgentWorkLabel({ guestId: sam }, { guests, viewer: null })).toBe(
      "Sam's agent worked here",
    );
    expect(boardAgentWorkLabel({ guestId: sam }, { guests, viewer: sam })).toBe(
      "Your agent worked here",
    );
    expect(boardAgentWorkLabel({}, { guests, viewer: null })).toBe("Your agent worked here");
    expect(boardAgentWorkLabel({}, { guests, viewer: sam, ownerName: "Alex" })).toBe(
      "Alex's agent worked here",
    );
    expect(boardAgentWorkLabel(undefined, { guests, viewer: null })).toBe("Agent worked here");
  });

  it.each([
    ["Fix  the\nlogin ", "Fix the login"],
    ["   ", "Agent box"],
    ["a".repeat(81), `${"a".repeat(79)}…`],
  ])("titles a box added for the thread %j as %j", (threadTitle, title) => {
    expect(boardThreadBoxTitle(threadTitle)).toBe(title);
  });

  it("finds the requests waiting on each box, with side-panel requests on the room thread", () => {
    const message = (id: string, fields: Partial<ThreadGuestMessage>): ThreadGuestMessage => ({
      id: GuestMessageId.make(id),
      text: id,
      status: "pending",
      submittedAt: "2026-11-12T00:00:00.000Z",
      guestId: sam,
      ...fields,
    });
    const messages = [
      message("plain", {}),
      message("first", { boxId: "b2" }),
      message("sent", { boxId: "b2", status: "sent" }),
      message("room", { boxId: "thread" }),
      message("second", { boxId: "b2", artifactId: "art" }),
    ];
    expect(boardBoxRequests(messages, "b2").map((each) => each.id)).toEqual(["first", "second"]);
    expect(boardBoxRequests(messages, "thread").map((each) => each.id)).toEqual(["plain", "room"]);
    expect(boardBoxRequests(messages, "b1")).toEqual([]);
    // A guest's card lists only what no box on the board shows.
    const boxes = boardThreadBoxes(shared, "Launch");
    expect(boardGuestWaiting(messages, sam, boxes)).toEqual([]);
    expect(boardGuestWaiting(messages, eve, boxes)).toEqual([]);
    // Its box was removed: the request shows on the guest's card again.
    expect(
      boardGuestWaiting(messages, sam, boardThreadBoxes(EMPTY_ROOM_BOARD, "Launch")).map(
        (each) => each.id,
      ),
    ).toEqual(["first", "second"]);
  });

  it("reuses the viewer's own box that already rewrites an artifact for Attach my agent", () => {
    expect(boardOwnBoxFor(shared, sam, "art")).toBe("b2");
    // The owner's room thread card counts as theirs.
    expect(boardOwnBoxFor(shared, null, "art")).toBe("thread");
    // Eve has no box on it, and a box pointing elsewhere is not one.
    expect(boardOwnBoxFor(shared, eve, "art")).toBeNull();
    expect(
      boardOwnBoxFor(
        { ...shared, edges: [{ id: "e", from: "note:b1", to: "note:n" }] },
        null,
        "art",
      ),
    ).toBeNull();
  });
});

describe("box progress", () => {
  it("says what a box's agent is doing, with its model and how long it has run", () => {
    const startedAt = "2026-11-12T10:00:00.000Z";
    const at = (seconds: number) => Date.parse(startedAt) + seconds * 1000;
    expect(boardProgressPhase({ phase: "queued" })).toBe("Queued");
    expect(boardProgressPhase({ phase: "thinking" })).toBe("Thinking");
    expect(boardProgressPhase({ phase: "tool", detail: " pnpm test " })).toBe("Running pnpm test");
    expect(boardProgressPhase({ phase: "tool" })).toBe("Running a tool");
    expect(boardProgressPhase({ phase: "tool", detail: "Running a command" })).toBe(
      "Running a command",
    );
    expect(boardProgressPhase({ phase: "tool", detail: "Editing files" })).toBe("Editing files");
    // A tool's own name is code, so the board says what it does or that a tool is in use.
    expect(boardProgressPhase({ phase: "tool", detail: "mcp__t3-code__t3_board_add" })).toBe(
      "Adding to the board",
    );
    expect(boardProgressPhase({ phase: "tool", detail: "t3-code.t3_board_read" })).toBe(
      "Reading the board",
    );
    expect(boardProgressPhase({ phase: "tool", detail: "mcp__linear__list_issues" })).toBe(
      "Using a tool",
    );
    expect(boardProgressPhase({ phase: "tool", detail: "TodoWrite" })).toBe("Using a tool");
    expect(boardProgressPhase({ phase: "writing" })).toBe("Writing");
    expect(boardProgressPhase({ phase: "approval" })).toBe("Waiting for an answer");
    expect(
      boardProgressLine({ phase: "writing", model: "Claude Opus 4.5", startedAt }, at(65)),
    ).toBe("Writing · Claude Opus 4.5 · 1m 05s");
    expect(boardProgressLine({ phase: "thinking", startedAt }, at(-3))).toBe("Thinking · 0s");
    // A queue paused by a Stop waits on its owner, so how long it has waited says nothing.
    expect(
      boardProgressLine(
        { phase: "queued", held: true, model: "Claude Opus 4.5", startedAt },
        at(720),
      ),
    ).toBe("Paused · Claude Opus 4.5");
    expect(formatBoardElapsed(8_900)).toBe("8s");
    expect(formatBoardElapsed(3_840_000)).toBe("1h 04m");
  });

  it("shows a draft that starts as markup as a page's source while it streams", () => {
    expect(boardDraftIsPage("<!doc")).toBe(true);
    expect(boardDraftIsPage("\n  <html><body>")).toBe(true);
    expect(boardDraftIsPage("# Plan\n\n<b>bold</b>")).toBe(false);
  });
});

describe("panToShow", () => {
  const size = { width: 800, height: 600 };

  it("leaves the view alone when the card is already in view, and pans once, least, when not", () => {
    const view = { x: -100, y: 50, zoom: 1 };
    expect(panToShow(view, { x: 200, y: 100, width: 300, height: 200 }, size)).toBe(view);
    // Past the right edge: it moves left just enough, and not up or down.
    expect(panToShow(view, { x: 700, y: 100, width: 300, height: 200 }, size)).toEqual({
      x: -224,
      y: 50,
      zoom: 1,
    });
    // Above the top at half zoom: it moves down just enough.
    const zoomed = { x: 0, y: 0, zoom: 0.5 };
    expect(panToShow(zoomed, { x: 100, y: -200, width: 200, height: 200 }, size)).toEqual({
      x: 0,
      y: 124,
      zoom: 0.5,
    });
    // Too wide to show whole: its start shows.
    expect(panToShow(view, { x: 0, y: 100, width: 2_000, height: 100 }, size).x).toBe(24);
  });

  it("brings a card out of view to the middle at the same zoom, and leaves one in view alone", () => {
    const view = { x: -100, y: 50, zoom: 1 };
    expect(panToCentre(view, { x: 200, y: 100, width: 300, height: 200 }, size)).toBe(view);
    // Above and to the left: its middle lands on the area's middle.
    const zoomed = { x: 0, y: 0, zoom: 0.5 };
    expect(panToCentre(zoomed, { x: -400, y: -600, width: 400, height: 200 }, size)).toEqual({
      x: 500,
      y: 550,
      zoom: 0.5,
    });
    // Taller than the area: its top shows, its middle across.
    expect(panToCentre(view, { x: 900, y: 100, width: 200, height: 1_000 }, size)).toEqual({
      x: -600,
      y: -76,
      zoom: 1,
    });
  });

  it("leaves the view alone for a new card that shows whole, and shows the rest of one that does not", () => {
    const view = { x: 0, y: 0, zoom: 1 };
    // Placed in view, even a gap from the edge: nothing moves.
    expect(panToShowAdded(view, { x: 16, y: 16, width: 380, height: 400 }, size)).toBe(view);
    expect(panToShowAdded(view, { x: 404, y: 184, width: 380, height: 400 }, size)).toBe(view);
    // A thread box whose prompt box is below the view comes up just enough to show it.
    const tall = { width: 1_200, height: 950 };
    expect(panToShowAdded(view, { x: 400, y: 570, width: 340, height: 460 }, tall).y).toBe(-104);
    // Partly past the edge, mostly past it, or past it whole: it comes into view.
    expect(panToShowAdded(view, { x: 480, y: 72, width: 380, height: 400 }, size).x).toBe(-84);
    expect(panToShowAdded(view, { x: 700, y: 72, width: 380, height: 400 }, size).x).toBe(-304);
    expect(panToShowAdded(view, { x: 100, y: 900, width: 192, height: 144 }, size).y).toBe(-468);
  });

  it("fits every card in the board's area at no more than full size", () => {
    const rects = [
      { x: 0, y: 0, width: 400, height: 300 },
      { x: 1_200, y: 400, width: 400, height: 300 },
    ];
    const fit = fitBoardView(rects, size);
    expect(fit.zoom).toBeCloseTo(720 / 1_600);
    const left = fit.x;
    const right = fit.x + 1_600 * fit.zoom;
    expect(left).toBeGreaterThanOrEqual(39);
    expect(800 - right).toBeGreaterThanOrEqual(39);
    expect(fitBoardView([{ x: 10, y: 10, width: 100, height: 100 }], size).zoom).toBe(1);
    expect(fitBoardView([], size)).toEqual(INITIAL_BOARD_VIEW);
  });
});

describe("the visible board area", () => {
  // The test window: the sidebar ends at 262, and the conversation beside the board starts at 771.
  const area = { left: 262, top: 48, width: 509, height: 700 };

  it("measures from the surface's own place on screen, not the window's", () => {
    const view = { x: -40, y: 20, zoom: 0.5 };
    expect(clientToBoard(view, area, { x: 262, y: 48 })).toEqual({ x: 80, y: -40 });
    expect(clientToBoard(view, area, { x: 362, y: 148 })).toEqual({ x: 280, y: 160 });
    expect(visibleBoardRect(view, area)).toEqual({ x: 80, y: -40, width: 1018, height: 1400 });
    expect(clientRectToBoard(view, area, { x: 312, y: 848, width: 100, height: 40 })).toEqual({
      x: 180,
      y: 1560,
      width: 200,
      height: 80,
    });
  });

  it("reopens on the view last left, unless it shows none of the cards", () => {
    const view = { x: -40, y: 20, zoom: 0.5 };
    const seen = { x: 1000, y: 100, width: 200, height: 100 };
    const away = { x: 1200, y: 100, width: 200, height: 100 };
    expect(openingBoardView(view, area, [away, seen])).toBe(view);
    expect(openingBoardView(view, area, [away])).toBeNull();
    expect(openingBoardView(view, area, [])).toBeNull();
  });

  it("places a new card inside the area beside the conversation, and needs no pan for it", () => {
    const view = { x: 0, y: 0, zoom: 1 };
    const tall = { ...area, height: 800 };
    const visible = visibleBoardRect(view, tall);
    const room = { x: 80, y: 72, width: 320, height: 200 };
    for (const kind of ["artifact", "thread"] as const) {
      const size = boardNewNoteSize(kind);
      const at = placeBoardItem(
        size,
        { x: visible.x + visible.width / 2, y: visible.y + visible.height / 2 },
        [room],
        visible,
      );
      // Its right edge stays left of the conversation's divider.
      expect(at.x + size.w).toBeLessThanOrEqual(visible.x + visible.width);
      expect(at.x).toBeGreaterThanOrEqual(visible.x);
      expect(panToShow(view, { ...at, width: size.w, height: size.h }, tall)).toBe(view);
    }
  });

  it("shows only the top-left of a card too big for the area, panning once if it must", () => {
    const narrow = { width: 348, height: 700 };
    const view = { x: 0, y: 0, zoom: 1 };
    const wide = { x: 100, y: 100, width: 380, height: 400 };
    // Its top-left is already in the first half: nothing moves.
    expect(panToShow(view, wide, narrow)).toBe(view);
    // Further right, it comes back just to the middle.
    expect(panToShow(view, { ...wide, x: 300 }, narrow).x).toBe(-126);
  });

  it("fits cards into the area beside the conversation, from their top-left when too spread", () => {
    const rects = [
      { x: 0, y: 0, width: 300, height: 200 },
      { x: 900, y: 0, width: 300, height: 200 },
    ];
    const fit = fitBoardView(rects, area);
    expect(fit.x).toBeGreaterThanOrEqual(40);
    expect(fit.x + 1_200 * fit.zoom).toBeLessThanOrEqual(area.width - 39);
    const spread = fitBoardView(
      [
        { x: -500, y: 0, width: 100, height: 100 },
        { x: 50_000, y: 0, width: 100, height: 100 },
      ],
      area,
    );
    expect(spread.zoom).toBe(BOARD_MIN_ZOOM);
    expect(spread.x + -500 * spread.zoom).toBe(40);
  });

  it("fits a row of six web pages whole, which 20% could not", () => {
    const desk = { width: 1_200, height: 800 };
    const pages = Array.from({ length: 6 }, (_, at) => ({
      x: at * 1_096,
      y: 0,
      width: 1_056,
      height: 800,
    }));
    const fit = fitBoardView(pages, desk);
    expect(fit.zoom).toBeLessThan(0.2);
    expect(fit.x).toBeGreaterThanOrEqual(40);
    expect(fit.x + 6_536 * fit.zoom).toBeLessThanOrEqual(desk.width - 39);
  });

  it("zooms to a selection past 100%, up to what it is asked for", () => {
    const desk = { width: 1_200, height: 800 };
    const note = [{ x: 100, y: 100, width: 240, height: 240 }];
    expect(fitBoardView(note, desk).zoom).toBe(1);
    const close = fitBoardOnSurface(note, desk, { top: 0, bottom: 0 }, 72, 2);
    expect(close.zoom).toBe(2);
    expect(close.x + 100 * 2 + (240 * 2) / 2).toBe(desk.width / 2);
    // A phone's page fits whole on the screen, short of the most it may zoom.
    const phone = [{ x: 0, y: 0, width: 390, height: 844 }];
    expect(fitBoardOnSurface(phone, desk, { top: 0, bottom: 0 }, 72, 2).zoom).toBeCloseTo(
      656 / 844,
    );
  });

  it("fits a phone's board between its header and toolbar, and never below 35%", () => {
    const phone = { width: 390, height: 700 };
    const covered = { top: 90, bottom: 110 };
    const rects = [
      { x: 0, y: 0, width: 600, height: 400 },
      { x: 0, y: 500, width: 300, height: 200 },
    ];
    const fit = fitBoardOnSurface(rects, phone, covered, 72);
    expect(fit.zoom).toBeCloseTo(358 / 600);
    expect(fit.x).toBe(16);
    expect(fit.y).toBeGreaterThanOrEqual(102);
    expect(fit.y + 700 * fit.zoom).toBeLessThanOrEqual(700 - 122);
    // Too big to read whole: from its top card, at 35%, just under the header.
    const big = fitBoardOnSurface(
      [
        { x: 0, y: 3_000, width: 300, height: 200 },
        { x: 2_000, y: -100, width: 300, height: 200 },
      ],
      phone,
      covered,
      72,
    );
    expect(big.zoom).toBe(BOARD_READABLE_ZOOM);
    expect(big.x + 2_000 * big.zoom).toBe(16);
    expect(big.y + -100 * big.zoom).toBe(102);
    // A wide surface with no chrome over it fits as it always has.
    const desk = { width: 1_200, height: 800 };
    expect(fitBoardOnSurface(rects, desk, { top: 0, bottom: 0 }, 72)).toEqual(
      fitBoardView(rects, desk, 72),
    );
  });

  it("fits a wide board clear of chrome floating over its bottom", () => {
    const surface = { width: 1_184, height: 844 };
    const covered = { top: 0, bottom: 194 };
    const sections = [
      { x: 440, y: 40, width: 480, height: 248 },
      { x: 960, y: 40, width: 480, height: 248 },
      { x: 440, y: 328, width: 1_000, height: 248 },
    ];
    const fit = fitBoardOnSurface(sections, surface, covered, 72);
    expect(fit.y + 576 * fit.zoom).toBeLessThanOrEqual(surface.height - covered.bottom - 12);
  });

  it("fits a board between the toolbar and an overlapping side panel", () => {
    const area = { width: 1200, height: 900 };
    const covered = { top: 70, right: 300, bottom: 170, left: 90 };
    const cards = [{ x: 20, y: 30, width: 1000, height: 450 }];
    const fit = fitBoardOnSurface(cards, area, covered, 72);
    expect(fit.zoom).toBeCloseTo(786 / 1000);
    expect(fit.x + 20 * fit.zoom).toBeCloseTo(102, 0);
    expect(fit.x + 1020 * fit.zoom).toBeCloseTo(888, 0);
    expect(fit.y + 480 * fit.zoom).toBeLessThan(900 - 182);
  });

  it("keeps the board the larger side of the row, whatever width the conversation kept", () => {
    // The board's half is its own: the divider comes out of the conversation's.
    expect(boardPanelMaxWidth(1_018)).toBe(509 - BOARD_SPLIT_DIVIDER);
    expect(boardPanelMaxWidth(1_600)).toBe(800 - BOARD_SPLIT_DIVIDER);
    expect(boardPanelMaxWidth(700)).toBe(320);
  });
});

describe("comment pins", () => {
  it("stay a readable size on screen at any zoom", () => {
    const rows: ReadonlyArray<readonly [number, number]> = [
      [1, 32],
      [0.2, 32],
      [BOARD_MIN_ZOOM, 32],
      [0.5, 32],
      [1.2, 38.4],
      [BOARD_MAX_ZOOM, 40],
    ];
    for (const [zoom, onScreen] of rows) {
      expect(32 * boardPinScale(zoom) * zoom).toBeCloseTo(onScreen);
    }
    // A line meets a pin at the middle of its side, at the size it is drawn.
    const pin = { x: 10, y: 20, kind: "comment" as const };
    expect(boardNoteBox(pin, 0.2)).toEqual({ x: 10, y: 20, width: 160, height: 160 });
  });

  it("opens a thread beside its pin, inside the board and never over the pin", () => {
    const area = { width: 800, height: 600 };
    const pin = (x: number, y: number) => ({ x, y, width: 32, height: 32 });
    const rows = [
      // Room on the right, in the top half: below the pin's top, to the right.
      [pin(100, 100), { left: 140, top: 100, maxHeight: 492 }],
      // No room on the right: to the left.
      [pin(700, 100), { left: 692 - 288, top: 100, maxHeight: 492 }],
      // In the bottom half: it grows up from the pin's bottom.
      [pin(100, 500), { left: 140, bottom: 68, maxHeight: 524 }],
      // Above the top edge, it stays inside the board.
      [pin(100, -50), { left: 140, top: 8, maxHeight: 584 }],
    ] as const;
    for (const [rect, spot] of rows) {
      expect(boardCommentPanelSpot(rect, area)).toEqual(spot);
    }
    // Too narrow for either side: below a pin in the top half, above one in the bottom half.
    const narrow = { width: 300, height: 600 };
    const narrowRows = [
      [pin(100, 100), { left: 8, top: 140, maxHeight: 452 }],
      [pin(100, 500), { left: 8, bottom: 108, maxHeight: 484 }],
    ] as const;
    for (const [rect, spot] of narrowRows) {
      expect(boardCommentPanelSpot(rect, narrow)).toEqual(spot);
    }
  });

  it("goes with the thread box or artifact it is dropped on", () => {
    const board: RoomBoard = {
      positions: {},
      notes: [
        { id: "box", text: "", x: 0, y: 0, kind: "thread" },
        { id: "page", text: "", x: 0, y: 0, kind: "artifact" },
        { id: "code", text: "", x: 0, y: 0, kind: "code" },
        { id: "idea", text: "Ship it", x: 0, y: 0 },
        { id: "pin", text: "Why?", x: 0, y: 0, kind: "comment" },
      ],
    };
    const rows = [
      ["card:thread", "card:thread"],
      ["note:box", "note:box"],
      ["note:page", "note:page"],
      ["note:code", "note:code"],
      ["note:idea", null],
      ["note:pin", null],
      ["card:guest:g1", null],
      [null, null],
    ] as const;
    for (const [under, to] of rows) {
      expect(boardCommentLineTo(board, under)).toBe(to);
    }
    // A board with all the lines it holds takes the pin without one.
    const edges = Array.from({ length: ROOM_BOARD_MAX_EDGES }, (_, index) => ({
      id: `e${index}`,
      from: "note:idea",
      to: `note:n${index}`,
    }));
    expect(boardCommentLineTo({ ...board, edges }, "note:box")).toBeNull();
  });
});

describe("unread comment threads", () => {
  const sam = GuestId.make("sam");
  const reply = (id: string, at: string, fields: Partial<RoomBoardReply> = {}): RoomBoardReply => ({
    id,
    text: id,
    at: `2026-11-13T10:0${at}:00.000Z`,
    ...fields,
  });
  const thread = (replies: ReadonlyArray<RoomBoardReply>): RoomBoardNote => ({
    id: "c",
    text: "Ship it?",
    x: 0,
    y: 0,
    kind: "comment",
    replies,
  });

  it("has a reply newer than when this viewer last had it open, unless the viewer wrote it", () => {
    const seen = "2026-11-13T10:02:00.000Z";
    const rows: ReadonlyArray<readonly [ReadonlyArray<RoomBoardReply>, string | null, boolean]> = [
      [[], null, false],
      [[reply("old", "1", { guestId: sam })], null, false],
      [[reply("new", "3", { guestId: sam })], null, true],
      // Their own reply never makes it unread, a guest's or the owner's.
      [[reply("mine", "3", { guestId: sam })], "sam", false],
      [[reply("owners", "3")], null, false],
      [[reply("owners", "3")], "sam", true],
      // An agent's answer does, even their own agent's.
      [[reply("agent", "3", { agent: { turnId: "run", boxId: "thread" } })], null, true],
    ];
    for (const [replies, viewer, unread] of rows) {
      expect(boardCommentUnread(thread(replies), viewer, seen)).toBe(unread);
    }
    // Never opened here: any reply of someone else's is new.
    expect(boardCommentUnread(thread([reply("old", "1", { guestId: sam })]), null, undefined)).toBe(
      true,
    );
  });

  it("remembers the newest reply of the thread that was open, within a cap", () => {
    const note = thread([reply("a", "3"), reply("b", "1")]);
    const at = boardNewestReplyAt(note);
    expect(at).toBe("2026-11-13T10:03:00.000Z");
    const seen = boardCommentsSeen({}, "share/c", at);
    expect(seen).toEqual({ "share/c": at });
    expect(boardCommentsSeen(seen, "share/c", at)).toBe(seen);
    expect(boardCommentsSeen(seen, "share/d", undefined)).toBe(seen);
    const full = Object.fromEntries(
      Array.from({ length: BOARD_SEEN_COMMENTS_MAX }, (_, index) => [
        `share/${index}`,
        new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      ]),
    );
    const kept = boardCommentsSeen(full, "share/c", at);
    expect(Object.keys(kept)).toHaveLength(BOARD_SEEN_COMMENTS_MAX);
    expect(kept["share/c"]).toBe(at);
    expect(kept["share/0"]).toBeUndefined();
  });
});

describe("selecting several cards", () => {
  const sam = GuestId.make("sam");
  const board: RoomBoard = {
    positions: {},
    notes: [
      { id: "mine", text: "A", x: 10, y: 10 },
      { id: "sams", text: "B", x: 300, y: 10, guestId: sam },
      { id: "pin", text: "Why?", x: 50, y: 50, kind: "comment" },
      { id: "kept", text: "Done", x: 0, y: 800, section: true, locked: true },
    ],
  };
  const positions = { thread: { x: 0, y: 400 } };

  it("selects what a marquee touches, edges included", () => {
    const items = [
      { ref: "note:mine", rect: { x: 10, y: 10, width: 100, height: 100 } },
      { ref: "note:sams", rect: { x: 300, y: 10, width: 100, height: 100 } },
      { ref: "card:thread", rect: { x: 0, y: 400, width: 320, height: 200 } },
    ];
    expect(boardItemsInRect(items, { x: 100, y: 100, width: 200, height: 0 })).toEqual([
      "note:mine",
      "note:sams",
    ]);
    expect(boardItemsInRect(items, { x: 150, y: 150, width: 100, height: 100 })).toEqual([]);
    expect(boardItemsInRect(items, { x: -50, y: 300, width: 60, height: 120 })).toEqual([
      "card:thread",
    ]);
  });

  it("says what a section holds, counting the cards centred in it by kind", () => {
    const notes: ReadonlyArray<RoomBoardNote> = [
      { id: "research", text: "Research", x: 0, y: 0, section: true, size: { w: 640, h: 380 } },
      { id: "empty", text: "Later", x: 0, y: 1000, section: true, size: { w: 300, h: 200 } },
      { id: "a", text: "One", x: 20, y: 40 },
      { id: "b", text: "Two", x: 220, y: 40 },
      // Its centre is outside, though it overlaps the section's edge.
      { id: "c", text: "Out", x: 560, y: 40 },
      { id: "t", text: "Do it", x: 20, y: 200, kind: "task" },
      { id: "l", text: "Site", x: 220, y: 200, kind: "link", url: "https://example.com" },
      {
        id: "i",
        text: "Photo",
        x: 20,
        y: 280,
        kind: "link",
        url: "https://example.com/a.png",
        image: { w: 40, h: 30 },
        size: { w: 100, h: 80 },
      },
      { id: "pin", text: "Why?", x: 30, y: 50, kind: "comment" },
    ];
    const summaries = boardSectionSummaries(notes, new Map(), () => false);
    expect(summaries.get("research")).toBe("2 notes, 1 task, 1 image, 1 link");
    expect(summaries.has("empty")).toBe(false);
    // The Plan names the section each task sits in, and no other card's.
    expect([...boardTaskSections(notes, new Map())]).toEqual([["t", "Research"]]);
    // A card over a section's top left corner hides its name; a pin there, or a card lower, does not.
    const box = (x: number, y: number) => ({ x, y, width: 168, height: 136 });
    expect([
      ...boardSectionsUnderCards(
        notes,
        new Map([
          ["note:a", box(20, 40)],
          ["note:pin", box(0, 0)],
          ["note:research", { x: 0, y: 0, width: 640, height: 380 }],
          ["card:thread", box(-100, 990)],
        ]),
      ),
    ]).toEqual(["empty"]);
  });

  it("carries what sits mostly inside a section, and frames cards in a new one", () => {
    const items = [
      { ref: "note:frame", rect: { x: 0, y: 0, width: 400, height: 300 } },
      { ref: "note:mine", rect: { x: 10, y: 10, width: 100, height: 100 } },
      // Its centre is just outside, though it overlaps.
      { ref: "note:sams", rect: { x: 340, y: 10, width: 140, height: 100 } },
      { ref: "card:thread", rect: { x: 0, y: 400, width: 320, height: 200 } },
    ];
    expect(boardItemsCentredIn(items, items[0]!.rect, "note:frame")).toEqual(["note:mine"]);
    const sections = [
      { id: "wide", rect: { x: 0, y: 0, width: 400, height: 300 } },
      { id: "low", rect: { x: 0, y: 350, width: 400, height: 300 } },
    ];
    // A right-click on its empty space, and a selection centred wholly inside it.
    expect(boardSectionHolding(sections, [{ x: 390, y: 400 }])?.id).toBe("low");
    expect(
      boardSectionHolding(sections, [
        { x: 60, y: 60 },
        { x: 300, y: 250 },
      ])?.id,
    ).toBe("wide");
    // Split across two sections, outside every one, or no points: none.
    expect(
      boardSectionHolding(sections, [
        { x: 60, y: 60 },
        { x: 60, y: 400 },
      ]),
    ).toBeUndefined();
    expect(boardSectionHolding(sections, [{ x: 500, y: 60 }])).toBeUndefined();
    expect(boardSectionHolding(sections, [])).toBeUndefined();
    // A line lands on a section near its edge, either side; its middle stays the cards'.
    expect(boardSectionFrameAt(sections, { x: 395, y: 100 }, 12)?.id).toBe("wide");
    expect(boardSectionFrameAt(sections, { x: 200, y: -8 }, 12)?.id).toBe("wide");
    expect(boardSectionFrameAt(sections, { x: 200, y: 150 }, 12)).toBeNull();
    expect(boardSectionFrameAt(sections, { x: 200, y: 330 }, 12)).toBeNull();
    expect(
      boardSectionFrameAt(
        [...sections, { id: "inner", rect: { x: 380, y: 0, width: 20, height: 20 } }],
        { x: 395, y: 10 },
        12,
      )?.id,
    ).toBe("inner");
    expect(
      boardSectionAround([
        { x: 100, y: 100, width: 200, height: 100 },
        { x: 400, y: 150, width: 100, height: 100 },
      ]),
    ).toEqual({ x: 68, y: 28, size: { w: 464, h: 254 } });
    expect(boardSectionAround([])).toBeNull();
    // A frame never grows past the largest section.
    expect(boardSectionAround([{ x: 0, y: 0, width: 30_000, height: 100 }])?.size.w).toBe(
      ROOM_BOARD_MAX_SECTION_SIZE,
    );
  });

  it("groups only the cards chosen, tidying them clear of a card between them", () => {
    const note = (ref: string, x: number) => ({
      ref,
      rect: { x, y: 100, width: 192, height: 144 },
    });
    const [left, middle, right] = [note("left", 0), note("middle", 216), note("right", 432)];
    // Side by side, they stay put.
    expect(boardGroupPlaces([left, middle], [right])).toEqual([]);
    // Round the outer two, a frame would carry the middle one: they gather clear of it.
    const places = boardGroupPlaces([left, right], [middle]);
    expect(places.map(({ ref }) => ref).toSorted()).toEqual(["left", "right"]);
    const moved = places.map(({ ref, x, y }) => ({ ref, rect: { x, y, width: 192, height: 144 } }));
    const frame = boardSectionAround(moved.map(({ rect }) => rect));
    if (frame === null) throw new Error("No frame round the moved cards");
    const area = { x: frame.x, y: frame.y, width: frame.size.w, height: frame.size.h };
    expect(boardItemsCentredIn([middle], area, "")).toEqual([]);
    // A section the cards sit in is not one more card to avoid.
    const section = {
      ref: "frame",
      rect: { x: -100, y: 0, width: 900, height: 400 },
      section: true,
    };
    expect(boardGroupPlaces([left, middle], [section, right])).toEqual([]);
  });

  it("duplicates notes, tasks, links, shapes and text as the viewer's own, and nothing else", () => {
    const notes: ReadonlyArray<RoomBoardNote> = [
      { id: "n", text: "Idea", x: 0, y: 0, guestId: sam, color: "green", size: { w: 200, h: 150 } },
      {
        id: "t",
        text: "Ship",
        x: 10,
        y: 0,
        kind: "task",
        done: true,
        assignee: { guestId: sam },
        reactions: [{ emoji: "👍" }],
      },
      { id: "l", text: "Docs", x: 20, y: 0, kind: "link", url: "https://x.dev" },
      { id: "a", text: "Page", x: 0, y: 0, kind: "artifact" },
      { id: "d", text: "Diff", x: 0, y: 0, kind: "code" },
      { id: "b", text: "Box", x: 0, y: 0, kind: "thread" },
      { id: "c", text: "Why?", x: 0, y: 0, kind: "comment" },
      { id: "s", text: "Plan", x: 0, y: 0, section: true },
      { id: "p", text: "On a reply", x: 0, y: 0, pinnedTo: "message:1" },
      { id: "o", text: "Yes?", x: 30, y: 0, shape: "diamond", size: { w: 200, h: 200 } },
      { id: "h", text: "Title", x: 40, y: 0, textStyle: { size: "huge", bold: true } },
    ];
    let next = 0;
    const copies = boardDuplicates(notes, null, () => `copy-${next++}`);
    expect(copies).toEqual([
      {
        from: "n",
        note: { id: "copy-0", text: "Idea", x: 0, y: 0, color: "green", size: { w: 200, h: 150 } },
      },
      { from: "t", note: { id: "copy-1", text: "Ship", x: 10, y: 0, kind: "task" } },
      {
        from: "l",
        note: { id: "copy-2", text: "Docs", x: 20, y: 0, kind: "link", url: "https://x.dev" },
      },
      {
        from: "o",
        note: {
          id: "copy-3",
          text: "Yes?",
          x: 30,
          y: 0,
          size: { w: 200, h: 200 },
          shape: "diamond",
        },
      },
      {
        from: "h",
        note: { id: "copy-4", text: "Title", x: 40, y: 0, textStyle: { size: "huge", bold: true } },
      },
    ]);
    expect(boardDuplicates(notes.slice(0, 1), sam, () => "mine")[0]?.note.guestId).toBe(sam);
  });

  it.each([
    {
      name: "free to its right, tops level",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      taken: [{ x: 0, y: 0, width: 100, height: 100 }],
      at: { x: 124, y: 0 },
    },
    {
      name: "its right taken, below it",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      taken: [
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 124, y: 0, width: 50, height: 50 },
      ],
      at: { x: 0, y: 124 },
    },
    {
      name: "its right and below taken, left of it, tops level",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      taken: [
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 124, y: 0, width: 100, height: 100 },
        { x: 0, y: 124, width: 100, height: 100 },
      ],
      at: { x: -124, y: 0 },
    },
    {
      name: "three sides taken, above it",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      taken: [
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 124, y: 0, width: 100, height: 100 },
        { x: 0, y: 124, width: 100, height: 100 },
        { x: -124, y: 0, width: 100, height: 100 },
      ],
      at: { x: 0, y: -124 },
    },
    {
      name: "every side taken, a small step right and down",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      taken: [{ x: -500, y: -500, width: 2_000, height: 2_000 }],
      at: { x: 24, y: 24 },
    },
    {
      name: "a copy where it steps, the next step on",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      taken: [
        { x: -500, y: -500, width: 2_000, height: 2_000 },
        { x: 24, y: 24, width: 100, height: 100 },
      ],
      at: { x: 48, y: 48 },
    },
  ] as const)("puts a duplicate $name", ({ bounds, taken, at }) => {
    expect(boardDuplicateSpot(bounds, taken)).toEqual(at);
  });

  it.each([
    { name: "nothing when all of it is copied", kinds: [undefined, "task"], cards: 0, said: null },
    {
      name: "what it left out, in one sentence",
      kinds: [undefined, "artifact", "comment", "thread", "code", "pull-request"],
      cards: 0,
      said: "Comment threads, agent boxes, code windows and pull request windows are not copied.",
    },
    {
      name: "cards for people and agents",
      kinds: [undefined],
      cards: 2,
      said: "Cards for people and agents are not copied.",
    },
  ] as const)("says on copying a selection $name", ({ kinds, cards, said }) => {
    const notes = kinds.map((kind, index) => ({
      id: `n${index}`,
      text: "",
      x: 0,
      y: 0,
      ...(kind === undefined ? {} : { kind }),
    }));
    expect(boardCopySkipped(notes, cards)).toBe(said);
  });

  it("tidies cards into a grid in reading order, with even gaps, clear of the rest", () => {
    const items = [
      { ref: "note:c", rect: { x: 410, y: 30, width: 100, height: 80 } },
      { ref: "note:a", rect: { x: 0, y: 0, width: 100, height: 100 } },
      { ref: "note:d", rect: { x: 50, y: 300, width: 100, height: 50 } },
      { ref: "note:b", rect: { x: 200, y: 20, width: 150, height: 100 } },
    ];
    // Reading order a, b, c, d; two columns as wide as their widest card, rows as tall as theirs.
    expect(boardTidy(items, [])).toEqual([
      { ref: "note:a", x: 0, y: 0 },
      { ref: "note:b", x: 124, y: 0 },
      { ref: "note:c", x: 0, y: 124 },
      { ref: "note:d", x: 124, y: 124 },
    ]);
    // An order of its own, as Sort by votes gives, fills the same grid in that order.
    expect(boardTidy(items, [], (inOrder) => inOrder.toReversed())).toEqual([
      { ref: "note:d", x: 0, y: 0 },
      { ref: "note:c", x: 174, y: 0 },
      { ref: "note:b", x: 0, y: 104 },
      { ref: "note:a", x: 174, y: 104 },
    ]);
    // Something else where the grid would go moves it clear.
    const tidied = boardTidy(items, [{ x: 0, y: 0, width: 400, height: 300 }]);
    for (const { ref, x, y } of tidied) {
      const { width, height } = items.find((item) => item.ref === ref)!.rect;
      expect(x >= 400 || y >= 300 || x + width <= 0 || y + height <= 0).toBe(true);
    }
  });

  it.each([
    { name: "where they are when nothing is in the way", taken: [], at: { x: 400, y: 300 } },
    {
      // Nearer up and to the left, but that would take the grid off where they were.
      name: "down or right, never up or left, past a card just beside the grid",
      taken: [{ x: 730, y: 300, width: 200, height: 100 }],
      at: { x: 400, y: 420 },
    },
  ])("starts a tidied grid $name", ({ taken, at }) => {
    const items = [
      { ref: "note:a", rect: { x: 400, y: 300, width: 150, height: 100 } },
      { ref: "note:b", rect: { x: 600, y: 320, width: 150, height: 100 } },
    ];
    const tidied = boardTidy(items, taken);
    expect({
      x: Math.min(...tidied.map(({ x }) => x)),
      y: Math.min(...tidied.map(({ y }) => y)),
    }).toEqual(at);
  });

  it("tidies a section's cards inside it, as many columns as fit, growing it to hold them", () => {
    const section = { x: 100, y: 100, width: 640, height: 420 };
    const items = Array.from({ length: 11 }, (_, index) => ({
      ref: `note:${index}`,
      rect: { x: 150 + (index % 4) * 30, y: 160 + index * 40, width: 200, height: 120 },
    }));
    const { places, size } = boardTidySection(items, section);
    // Two 200px columns fit in 640 less padding; six rows need it taller, never narrower.
    expect(new Set(places.map(({ x }) => x))).toEqual(new Set([132, 356]));
    expect(size.w).toBe(640);
    for (const { x, y } of places) {
      expect(x >= section.x && x + 200 <= section.x + size.w).toBe(true);
      expect(y >= section.y + 40 && y + 120 <= section.y + size.h).toBe(true);
    }
    // A roomy section keeps its size.
    expect(boardTidySection(items.slice(0, 2), section).size).toEqual({ w: 640, h: 420 });
    // Growing pushes down what it would cover, what that lands on, and a moved section's cards.
    const grown = { ...section, height: size.h };
    const below = [
      { ref: "note:under", rect: { x: 200, y: 560, width: 200, height: 120 } },
      { ref: "note:next", rect: { x: 200, y: 700, width: 200, height: 120 } },
      { ref: "note:lower", rect: { x: 900, y: 700, width: 200, height: 120 } },
      { ref: "note:beside", rect: { x: 800, y: 120, width: 200, height: 120 } },
      { ref: "note:far", rect: { x: 200, y: 3_000, width: 200, height: 120 } },
      {
        ref: "note:section",
        rect: { x: 450, y: 600, width: 400, height: 300 },
        section: true,
      },
      { ref: "note:in-section", rect: { x: 760, y: 820, width: 80, height: 60 } },
    ];
    const pushed = boardPushedBelow(section, grown, below);
    expect(pushed.dy).toBe(100 + size.h + 24 - 560);
    expect(new Set(pushed.refs)).toEqual(
      new Set(["note:under", "note:next", "note:section", "note:in-section"]),
    );
    // A section already touching the old frame still goes with a card of its own that moves.
    const touching = [
      { ref: "note:own", rect: { x: 200, y: 560, width: 200, height: 120 } },
      { ref: "note:frame", rect: { x: 150, y: 500, width: 400, height: 300 }, section: true },
    ];
    // A card drawn twice still moves once.
    const withFrame = boardPushedBelow(section, grown, [
      ...touching,
      ...touching.slice(0, 1).map((item) => ({ ...item })),
    ]);
    expect(withFrame.refs.toSorted()).toEqual(["note:frame", "note:own"]);
    // Far enough that the frame, which started higher than its card, clears the grown section.
    expect(withFrame.dy).toBe(100 + size.h + 24 - 500);
    // Nothing in the way: nothing moves.
    expect(boardPushedBelow(section, section, below)).toEqual({ dy: 0, refs: [] });
  });

  it("sorts each section by votes in turn, laying out the next one where the last one pushed it", () => {
    const card = (ref: string, x: number, y: number, votes = 0) => ({
      ref,
      rect: { x, y, width: 200, height: 120 },
      votes,
    });
    const top = { ref: "note:top", rect: { x: 0, y: 0, width: 300, height: 300 }, locked: false };
    const next = {
      ref: "note:next",
      rect: { x: 0, y: 340, width: 640, height: 420 },
      locked: false,
    };
    const items = [
      // Three cards in a narrow section: one column, so it grows down over the next section.
      card("note:a", 40, 60),
      card("note:b", 60, 90, 2),
      card("note:c", 80, 120, 5),
      card("note:low", 40, 400, 0),
      card("note:high", 300, 420, 3),
      card("note:outside", 900, 0, 9),
    ];
    const { places, sizes, locked } = boardSortSectionsByVotes([next, top], items);
    expect(locked).toBe(0);
    const grownTop = sizes.get("note:top");
    if (grownTop === undefined) throw new Error("The top section did not grow");
    expect(grownTop.w).toBe(300);
    // Most votes first, top to bottom in its one column.
    const ys = ["note:c", "note:b", "note:a"].map((ref) => places.get(ref)?.y ?? Number.NaN);
    expect(ys).toEqual(ys.toSorted((l, r) => l - r));
    // The next section moved below the grown one, and its cards were sorted where it is now.
    const movedTo = places.get("note:next");
    if (movedTo === undefined) throw new Error("The next section did not move");
    expect(movedTo.y).toBeGreaterThanOrEqual(grownTop.h);
    const high = places.get("note:high");
    const low = places.get("note:low");
    if (high === undefined || low === undefined) throw new Error("The next section's cards");
    expect(high.x).toBeLessThan(low.x);
    for (const at of [high, low]) {
      expect(at.y).toBeGreaterThan(movedTo.y);
      expect(at.y + 120).toBeLessThanOrEqual(movedTo.y + 420);
    }
    // A card in no section stays where it is.
    expect(places.has("note:outside")).toBe(false);

    // A locked section that would have to grow stays as it is; the others are still sorted.
    const held = boardSortSectionsByVotes([next, { ...top, locked: true }], items);
    expect(held.locked).toBe(1);
    expect(["note:a", "note:b", "note:c", "note:next"].some((ref) => held.places.has(ref))).toBe(
      false,
    );
    expect(held.places.get("note:high")?.x).toBeLessThan(held.places.get("note:low")?.x ?? 0);
  });

  it("makes room right of a card by pushing along only what a new card would cover", () => {
    const source = { x: 100, y: 100, width: 400, height: 300 };
    const size = { w: 400, h: 300 };
    const home = {
      ref: "note:home",
      rect: { x: 60, y: 40, width: 1200, height: 420 },
      section: true,
    };
    const items = [
      home,
      { ref: "note:covered", rect: { x: 600, y: 150, width: 200, height: 100 } },
      { ref: "note:landed-on", rect: { x: 1000, y: 150, width: 200, height: 100 } },
      { ref: "note:clear", rect: { x: 600, y: 500, width: 200, height: 100 } },
      { ref: "note:left", rect: { x: -200, y: 100, width: 200, height: 100 } },
    ];
    const room = boardRoomBeside(source, size, items);
    // A card gap right of the source, level with it; what it covers clears it by Tidy's gap.
    expect(room?.at).toEqual({ x: 540, y: 100 });
    expect(room?.dx).toBe(540 + 400 + 24 - 600);
    // The section the source sits in stays, so the source does not move with it.
    expect(room?.refs.toSorted()).toEqual(["note:covered", "note:landed-on"]);
    expect(boardRoomBeside(source, size, items.slice(3))).toEqual({
      at: { x: 540, y: 100 },
      dx: 0,
      refs: [],
    });
    // Another section goes with its card, and takes its other cards along.
    const framed = boardRoomBeside(source, size, [
      { ref: "note:covered", rect: { x: 600, y: 150, width: 200, height: 100 } },
      { ref: "note:frame", rect: { x: 580, y: 120, width: 600, height: 500 }, section: true },
      { ref: "note:inside", rect: { x: 900, y: 450, width: 200, height: 100 } },
    ]);
    expect(framed?.refs.toSorted()).toEqual(["note:covered", "note:frame", "note:inside"]);
    expect(framed?.dx).toBe(540 + 400 + 24 - 580);
    // Something that may not move, even only landed on, sends the card elsewhere.
    expect(
      boardRoomBeside(
        source,
        size,
        items.map((item) => (item.ref === "note:landed-on" ? { ...item, fixed: true } : item)),
      ),
    ).toBeNull();
  });

  it("moves every selected card and note together, one change each, and leaves pins out", () => {
    // A locked section never joins it, so nothing moves or deletes it with the rest.
    const refs = ["note:mine", "card:thread", "note:pin", "note:gone", "line:x", "note:kept"];
    const items = boardSelectionItems(board, positions, refs);
    expect(items.map(({ target }) => boardEditKey(target))).toEqual(["note:mine", "card:thread"]);
    const moved = boardGroupMove(items, 25.4, -10);
    expect(
      moved.map(({ target, value }) => boardChangeOf(target, settleBoardValue(value))),
    ).toEqual([
      { type: "note.put", noteId: "mine", text: "A", x: 35, y: 0 },
      { type: "card.move", cardId: "thread", x: 25, y: 390 },
    ]);
    expect(boardItemTarget("card:guest:sam")).toEqual({ kind: "card", id: "guest:sam" });
    expect(boardItemTarget("edge:e")).toBeNull();
  });

  it("takes the lines between the cards it holds, which Delete and a click on empty board drop", () => {
    const edges = [
      { id: "both", from: "note:mine", to: "note:sams" },
      { id: "half", from: "note:mine", to: "card:thread" },
      { id: "out", from: "note:pin", to: "note:kept" },
    ];
    const picked = boardSelectionWithLines(edges, new Set(["note:mine", "note:sams"]));
    expect([...picked]).toEqual(["note:mine", "note:sams", boardLineRef("both")]);
    expect([...boardSelectedLines(edges, picked)]).toEqual(["both"]);
    // A line taken off the board meanwhile is no longer selected.
    expect([...boardSelectedLines(edges.slice(1), picked)]).toEqual([]);
    expect([...boardSelectionWithoutLines(picked)]).toEqual(["note:mine", "note:sams"]);
    const none = new Set(["note:mine"]);
    expect(boardSelectionWithLines(edges, none)).toBe(none);
  });

  it("never moves, resizes or deletes a locked section, unless the same change unlocks it", () => {
    const section = board.notes.find((note) => note.id === "kept");
    expect(boardMovesLockedSection(section, null)).toBe(true);
    expect(boardMovesLockedSection(section, { ...section!, x: 5 })).toBe(true);
    expect(boardMovesLockedSection(section, { ...section!, size: { w: 900, h: 420 } })).toBe(true);
    expect(boardMovesLockedSection(section, { ...section!, text: "Shipped" })).toBe(false);
    const { locked: _locked, ...unlocked } = section!;
    expect(boardMovesLockedSection(section, { ...unlocked, x: 5 })).toBe(false);
    expect(boardMovesLockedSection(board.notes[0], null)).toBe(false);
  });

  it("deletes only the notes the viewer may, and counts the ones it leaves", () => {
    const refs = ["note:mine", "note:sams", "card:thread"];
    expect(boardSelectionRemoval(board, refs, null)).toEqual({
      noteIds: ["mine", "sams"],
      left: 0,
    });
    expect(boardSelectionRemoval(board, refs, "sam")).toEqual({ noteIds: ["sams"], left: 1 });
    // The cards over a section being deleted that could go with it: not what goes anyway, the
    // room's own cards, or someone else's.
    expect(boardSectionCardsToDelete(board, ["mine"], refs, null)).toEqual(["sams"]);
    expect(boardSectionCardsToDelete(board, ["sams"], refs, "sam")).toEqual([]);
  });
});

describe("undo and redo", () => {
  const note = { id: "n", text: "Ship", x: 0, y: 0 };
  const line = { id: "e", from: "note:n", to: "card:thread" };
  const board: RoomBoard = { positions: { thread: { x: 0, y: 0 } }, notes: [note], edges: [line] };
  const noteTarget = { kind: "note", id: "n" } as const;
  const card = { kind: "card", id: "thread" } as const;
  const edge = { kind: "edge", id: "e" } as const;

  it("takes back and makes again each kind of change, while the board still shows it", () => {
    const rows: ReadonlyArray<
      readonly [string, BoardHistoryEntry, RoomBoard, ReadonlyArray<unknown> | null]
    > = [
      [
        "a move",
        [{ target: card, before: { x: 10, y: 10 }, after: { x: 0, y: 0 } }],
        board,
        [{ type: "card.move", cardId: "thread", x: 10, y: 10 }],
      ],
      [
        "an edit, back to no colour",
        [{ target: noteTarget, before: note, after: { ...note, text: "Go", color: "pink" } }],
        { ...board, notes: [{ ...note, text: "Go", color: "pink" }] },
        [{ type: "note.put", noteId: "n", text: "Ship", x: 0, y: 0, color: "yellow" }],
      ],
      // Typing goes back over a move and a colour someone gave the note since, but not over words.
      [
        "typing, after someone moved and painted the note",
        [{ target: noteTarget, before: note, after: { ...note, text: "Shipped" } }],
        { ...board, notes: [{ ...note, text: "Shipped", x: 130, color: "pink" }] },
        [{ type: "note.put", noteId: "n", text: "Ship", x: 130, y: 0, color: "pink" }],
      ],
      [
        "typing someone typed over since",
        [{ target: noteTarget, before: note, after: { ...note, text: "Shipped" } }],
        { ...board, notes: [{ ...note, text: "Shipped today", x: 130 }] },
        null,
      ],
      [
        "adding a note",
        [{ target: noteTarget, before: null, after: note }],
        board,
        [{ type: "note.remove", noteId: "n" }],
      ],
      [
        "drawing a line",
        [{ target: edge, before: null, after: line }],
        board,
        [{ type: "edge.remove", edgeId: "e" }],
      ],
      [
        "deleting a line",
        [{ target: edge, before: line, after: null }],
        { ...board, edges: [] },
        [{ type: "edge.put", edgeId: "e", from: "note:n", to: "card:thread" }],
      ],
      // Someone else moved the card since: nothing is taken back.
      [
        "a move someone else moved on",
        [{ target: card, before: { x: 10, y: 10 }, after: { x: 5, y: 5 } }],
        board,
        null,
      ],
      // An agent wrote into the artifact this person added: taking it off would lose that.
      [
        "adding a card an agent then wrote into",
        [{ target: noteTarget, before: null, after: note }],
        {
          ...board,
          notes: [
            {
              ...note,
              artifact: { body: "#", turnId: "t", updatedAt: "2026-11-13T00:00:00.000Z" },
            },
          ],
        },
        null,
      ],
      // Or the changes a box's thread made, in a code window this person added.
      [
        "adding a code window a box's changes then filled",
        [{ target: noteTarget, before: null, after: note }],
        {
          ...board,
          notes: [
            {
              ...note,
              changes: {
                files: [],
                additions: 0,
                deletions: 0,
                turnCount: 1,
                boxId: "thread",
                turnId: "t",
                updatedAt: "2026-11-13T00:00:00.000Z",
              },
            },
          ],
        },
        null,
      ],
    ];
    for (const [, entry, now, changes] of rows) {
      const undo = boardHistoryChanges(now, entry, "undo");
      expect(undo?.map(({ target, value }) => boardChangeOf(target, value)) ?? null).toEqual(
        changes,
      );
    }
    // Redo makes the change again once the board shows it taken back.
    const moved = [{ target: card, before: { x: 10, y: 10 }, after: { x: 0, y: 0 } }];
    expect(boardHistoryChanges(board, moved, "redo")).toBeNull();
    expect(
      boardHistoryChanges({ ...board, positions: { thread: { x: 10, y: 10 } } }, moved, "redo"),
    ).toEqual([{ target: card, value: { x: 0, y: 0 } }]);
    // A first colour is taken back to yellow, and redo still finds the note as it left it.
    const coloured = [
      { target: noteTarget, before: note, after: { ...note, color: "purple" as const } },
    ];
    const yellow = { ...board, notes: [{ ...note, color: "yellow" as const }] };
    expect(boardHistoryChanges(yellow, coloured, "redo")).toEqual([
      { target: noteTarget, value: { ...note, color: "purple" } },
    ]);
    // A section starts grey, so that is what taking its first colour back leaves.
    const frame = { ...note, section: true as const };
    const framed = [
      { target: noteTarget, before: frame, after: { ...frame, color: "blue" as const } },
    ];
    expect(
      boardHistoryChanges({ ...board, notes: [{ ...frame, color: "blue" }] }, framed, "undo"),
    ).toEqual([{ target: noteTarget, value: { ...frame, color: "grey" } }]);
  });

  it("takes back several cards moved together, and keeps the newest entries", () => {
    const entry = [
      { target: card, before: { x: 10, y: 10 }, after: { x: 0, y: 0 } },
      { target: noteTarget, before: { ...note, x: 10 }, after: note },
    ];
    expect(boardHistoryChanges(board, entry, "undo")?.map(({ target }) => target)).toEqual([
      noteTarget,
      card,
    ]);
    // A teammate rewrote the note since: the move still goes back, and keeps their words.
    const rewritten = { ...board, notes: [{ ...note, text: "Their words" }] };
    expect(boardHistoryChanges(rewritten, entry, "undo")).toEqual([
      { target: noteTarget, value: { ...note, text: "Their words", x: 10 } },
      { target: card, value: { x: 10, y: 10 } },
    ]);
    // Moved again since, it is theirs to place: the move is not taken back.
    const movedOn = { ...board, notes: [{ ...note, x: 99 }] };
    expect(boardHistoryChanges(movedOn, entry, "undo")).toBeNull();
    let history: ReadonlyArray<BoardHistoryEntry> = [];
    for (let index = 0; index <= BOARD_HISTORY_MAX; index++) {
      history = boardHistoryWith(history, [
        { target: card, before: null, after: { x: index, y: 0 } },
      ]);
    }
    expect(history).toHaveLength(BOARD_HISTORY_MAX);
    expect(history[0]?.[0]?.after).toEqual({ x: 1, y: 0 });
    // The first text typed into a card just added is part of adding it: one undo takes it off.
    const blank = { ...note, text: "" };
    const typed = { ...note, text: "Own note" };
    const added = boardHistoryRemember([], {
      steps: [{ target: noteTarget, before: null, after: blank }],
      seen: "",
    });
    const written = boardHistoryRemember(added, {
      steps: [{ target: noteTarget, before: blank, after: typed }],
      seen: "t1",
    });
    expect(written).toEqual([
      { steps: [{ target: noteTarget, before: null, after: typed }], seen: "t1" },
    ]);
    // Editing it again later, or moving it, is a step of its own.
    const edit = { target: noteTarget, before: typed, after: { ...typed, text: "Again" } };
    expect(boardHistoryRemember(written, { steps: [edit], seen: "t1" })).toHaveLength(2);
    const move = { target: noteTarget, before: blank, after: { ...blank, x: 99 } };
    expect(boardHistoryRemember(added, { steps: [move], seen: "" })).toHaveLength(2);
  });

  it("puts a deleted note back with its text, colour, size, place and lines, and redo deletes it again", () => {
    const sized = { ...note, x: 120, y: 40, color: "pink" as const, size: { w: 260, h: 180 } };
    const other = { id: "o", text: "Other", x: 400, y: 0 };
    const line2 = { id: "e2", from: "note:o", to: "note:n" };
    const box = { id: "box", text: "", x: 0, y: 400, kind: "thread" as const };
    const boxLine = { id: "e3", from: "note:box", to: "note:n" };
    const full: RoomBoard = {
      ...board,
      notes: [sized, other, box],
      edges: [line, line2, boxLine],
    };
    // Lines on a thread box being deleted too go with it on the server, and cannot come back.
    expect(boardDeletion(full, ["n"])).toEqual({ edgeIds: ["e", "e2", "e3"], undoable: true });
    expect(boardDeletion(full, ["n", "box"])).toEqual({ edgeIds: ["e", "e2"], undoable: false });
    // Deleting sends the lines first, then the note, each recorded as it was.
    const { edgeIds } = boardDeletion(full, ["n"]);
    const entry: BoardHistoryEntry = [
      ...edgeIds.map((id) => ({ target: { kind: "edge", id } as const, after: null })),
      { target: noteTarget, after: null },
    ].map((step) => ({ ...step, before: boardStepBefore(new Map(), full, step.target) }));
    const deleted: RoomBoard = { ...full, notes: [other, box], edges: [] };
    const undo = boardHistoryChanges(deleted, entry, "undo");
    expect(undo?.map(({ target, value }) => boardChangeOf(target, value))).toEqual([
      {
        type: "note.put",
        noteId: "n",
        text: "Ship",
        x: 120,
        y: 40,
        color: "pink",
        size: { w: 260, h: 180 },
      },
      { type: "edge.put", edgeId: "e3", from: "note:box", to: "note:n" },
      { type: "edge.put", edgeId: "e2", from: "note:o", to: "note:n" },
      { type: "edge.put", edgeId: "e", from: "note:n", to: "card:thread" },
    ]);
    expect(boardHistoryChanges(full, entry, "redo")?.map(({ value }) => value)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("puts the lines between notes deleted together back once every note they join is back", () => {
    const other = { id: "o", text: "Other", x: 400, y: 0 };
    const between = { id: "e2", from: "note:o", to: "note:n" };
    const full: RoomBoard = { ...board, notes: [note, other], edges: [line, between] };
    const { edgeIds } = boardDeletion(full, ["n", "o"]);
    // Each line once, though both its notes go.
    expect(edgeIds).toEqual(["e", "e2"]);
    const entry: BoardHistoryEntry = [
      ...edgeIds.map((id) => ({ target: { kind: "edge", id } as const, after: null })),
      { target: noteTarget, after: null },
      { target: { kind: "note", id: "o" } as const, after: null },
    ].map((step) => ({ ...step, before: boardStepBefore(new Map(), full, step.target) }));
    const undo = boardHistoryChanges({ ...full, notes: [], edges: [] }, entry, "undo") ?? [];
    expect(undo.map(({ target }) => boardEditKey(target))).toEqual([
      "note:o",
      "note:n",
      "edge:e2",
      "edge:e",
    ]);
    // The line between them waits for both notes; the one to the thread's card only for its note.
    expect(boardHistoryQueues(undo)).toEqual([
      undefined,
      undefined,
      ["note:n", "note:o"],
      ["note:n"],
    ]);
  });

  it("writes each slide's page back, or forward, only while none changed since", () => {
    const pages = [
      { id: "a", before: "<p>a</p>", after: "<p>a 3 votes</p>" },
      { id: "b", before: "<p>b</p>", after: "<p>b 1 vote</p>" },
    ];
    const kept = new Map([
      ["a", "<p>a 3 votes</p>"],
      ["b", "<p>b 1 vote</p>"],
    ]);
    expect(boardHistoryPages(pages, "undo", (id) => kept.get(id))).toEqual([
      { id: "a", body: "<p>a</p>" },
      { id: "b", body: "<p>b</p>" },
    ]);
    const undone = new Map([
      ["a", "<p>a</p>"],
      ["b", "<p>b</p>"],
    ]);
    expect(boardHistoryPages(pages, "redo", (id) => undone.get(id))).toEqual([
      { id: "a", body: "<p>a 3 votes</p>" },
      { id: "b", body: "<p>b 1 vote</p>" },
    ]);
    // Someone edited a slide since, or it went: the step is skipped, not half done.
    const edited = new Map([...kept, ["b", "<p>b, edited</p>"]]);
    expect(boardHistoryPages(pages, "undo", (id) => edited.get(id))).toBeNull();
    expect(
      boardHistoryPages(pages, "undo", (id) => (id === "a" ? kept.get(id) : undefined)),
    ).toBeNull();
  });

  it("records a card an Alt-drag made as not there before, so undo takes it off", () => {
    const copy = { ...note, id: "copy", x: 40.6, y: 12.2 };
    const copyTarget = { kind: "note", id: "copy" } as const;
    // The board as drawn while the copy is held shows it already.
    const drawn = { ...board, notes: [...board.notes, copy] };
    const before = boardStepBefore(new Map([["note:copy", null]]), drawn, copyTarget);
    expect(before).toBeNull();
    const stored = { ...board, notes: [...board.notes, { ...copy, x: 41, y: 12 }] };
    expect(
      boardHistoryChanges(
        stored,
        [{ target: copyTarget, before, after: { ...copy, x: 41, y: 12 } }],
        "undo",
      ),
    ).toEqual([{ target: copyTarget, value: null }]);
    // A card the gesture did not hold is as the board shows it, at whole pixels.
    expect(boardStepBefore(new Map(), drawn, copyTarget)).toEqual({ ...copy, x: 41, y: 12 });
  });

  it("undoes the newest agent turn its viewer may undo first, when it came after their own step", () => {
    const sam = GuestId.make("sam");
    const turn = (id: string, at: string, fields: object = {}) => ({
      id,
      boxId: "box",
      at,
      cards: [],
      ...fields,
    });
    const agentBoard: RoomBoard = {
      ...board,
      agentTurns: [
        turn("for-sam", "2026-11-15T10:00:00.000Z", { askedBy: sam }),
        turn("owner's", "2026-11-15T10:01:00.000Z"),
        turn("undone", "2026-11-15T10:02:00.000Z", { askedBy: sam, undone: true }),
      ],
    };
    const own = (seen: string) => ({ steps: [], seen });
    expect(boardAgentTurnsSeen(agentBoard)).toBe("2026-11-15T10:02:00.000Z");
    expect(boardAgentTurnToUndo(agentBoard, sam, undefined)?.id).toBe("for-sam");
    expect(boardAgentTurnToUndo(agentBoard, null, undefined)?.id).toBe("owner's");
    // Sam's own step after the turn comes first; one before it comes after.
    expect(boardAgentTurnToUndo(agentBoard, sam, own("2026-11-15T10:00:00.000Z"))).toBeUndefined();
    expect(boardAgentTurnToUndo(agentBoard, sam, own(""))?.id).toBe("for-sam");
    expect(boardAgentTurnToUndo(board, null, undefined)).toBeUndefined();
    // One Undo already passed over is not tried again: the next goes to the turn before it.
    expect(boardAgentTurnToUndo(agentBoard, null, undefined, new Set(["owner's"]))?.id).toBe(
      "for-sam",
    );
  });

  it("does not take back an agent's turn that someone has moved one of its cards since", () => {
    const moved = { id: "moved", text: "A", x: 100, y: 0 };
    const added = { id: "added", text: "B", x: 0, y: 100 };
    const turn = {
      id: "arrange",
      boxId: "box",
      at: "2026-11-15T10:00:00.000Z",
      cards: [
        { id: "moved", before: { text: "A", x: 0, y: 0 }, after: { text: "A", x: 100, y: 0 } },
        { id: "added", after: { text: "B", x: 0, y: 100 } },
      ],
    };
    const asLeft = { ...board, notes: [moved, added], agentTurns: [turn] };
    expect(boardAgentTurnTorn(asLeft, turn, true, null)).toBeUndefined();
    // A card it added that someone coloured stays without tearing the rest.
    const coloured = { ...asLeft, notes: [moved, { ...added, color: "blue" as const }] };
    expect(boardAgentTurnTorn(coloured, turn, true, null)).toBeUndefined();
    // A card it moved that someone moved again would be left while the rest went back.
    const movedAgain = { ...asLeft, notes: [{ ...moved, x: 300 }, added] };
    expect(boardAgentTurnTorn(movedAgain, turn, true, null)).toBeDefined();
  });
});

describe("boardReactionChips", () => {
  it("shows each emoji once in a fixed order, with its count, who, and whether it is yours", () => {
    const sam = GuestId.make("sam");
    const people = { guests: [{ id: sam, name: "Sam" }], viewer: sam, ownerName: "Theo" };
    expect(
      boardReactionChips(
        [{ emoji: "🎉" }, { emoji: "👍", guestId: sam }, { emoji: "🎉", guestId: sam }],
        people,
      ),
    ).toEqual([
      { emoji: "👍", count: 1, mine: true, names: "You" },
      { emoji: "🎉", count: 2, mine: true, names: "Theo, You" },
    ]);
    expect(boardReactionChips([{ emoji: "👀" }], { ...people, viewer: null })).toEqual([
      { emoji: "👀", count: 1, mine: true, names: "You" },
    ]);
  });
});

describe("boardCentreSpot", () => {
  const note = { w: 200, h: 150 };
  const view = { x: 1_000, y: 2_000, width: 1_200, height: 800 };
  const centred = { x: 1_500, y: 2_325 };

  it("lands a toolbar note in the middle of the view, beside a card there, never far off", () => {
    expect(boardCentreSpot(note, [], view)).toEqual(centred);
    const blocker = { ...centred, width: 200, height: 150 };
    const beside = boardCentreSpot(note, [blocker], view);
    expect(beside).not.toEqual(centred);
    expect(Math.abs(beside.x - centred.x)).toBeLessThanOrEqual(note.w * 1.5);
    expect(Math.abs(beside.y - centred.y)).toBeLessThanOrEqual(note.h * 1.5);
  });

  it("steps over notes already stacked on the middle when nothing near the view is clear", () => {
    const wall = { x: -2_000, y: -1_000, width: 6_000, height: 6_000 };
    const stacked = [wall, { ...centred, width: 200, height: 150 }];
    expect(boardCentreSpot(note, [wall], view)).toEqual(centred);
    expect(boardCentreSpot(note, stacked, view)).toEqual({ x: 1_524, y: 2_349 });
  });

  it("never lands on a Project kickoff board's cards, at 97% in a laptop's window", () => {
    // The template as drawn: its thread box, its notes and its tasks. Sections take cards.
    const cards = [
      { x: 80, y: 40, width: 320, height: 420 },
      { x: 464, y: 96, width: 192, height: 144 },
      { x: 680, y: 96, width: 192, height: 144 },
      { x: 984, y: 96, width: 192, height: 144 },
      { x: 1_200, y: 96, width: 192, height: 144 },
      { x: 464, y: 384, width: 192, height: 184 },
      { x: 680, y: 384, width: 192, height: 184 },
      { x: 896, y: 384, width: 192, height: 184 },
    ];
    const seen = { x: 160, y: 5, width: 1_260, height: 511 };
    const meets = (a: BoardRect, b: BoardRect) =>
      a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    const taken: Array<BoardRect> = [...cards];
    for (let press = 0; press < 3; press += 1) {
      const at = boardCentreSpot({ w: 192, h: 144 }, taken, seen);
      const added = { ...at, width: 192, height: 144 };
      expect(taken.filter((card) => meets(card, added))).toEqual([]);
      taken.push(added);
    }
  });

  it("lands clear of a big card over the middle, as a thread box on a phone, still in view", () => {
    const box = { x: 1_350, y: 2_100, width: 500, height: 600 };
    const at = boardCentreSpot(note, [box], view);
    const overlaps =
      at.x < box.x + box.width &&
      at.x + note.w > box.x &&
      at.y < box.y + box.height &&
      at.y + note.h > box.y;
    expect(overlaps).toBe(false);
    expect(at.x).toBeGreaterThanOrEqual(view.x);
    expect(at.y).toBeGreaterThanOrEqual(view.y);
    expect(at.x + note.w).toBeLessThanOrEqual(view.x + view.width);
    expect(at.y + note.h).toBeLessThanOrEqual(view.y + view.height);
  });

  it("lands a phone's note off view, clear of a thread box wider than the screen", () => {
    const typing = { x: 0, y: 100, width: 390, height: 320 };
    const box = { x: -120, y: 60, width: 640, height: 560 };
    const at = boardCentreSpot(note, [box], typing);
    expect(
      at.x < box.x + box.width &&
        at.x + note.w > box.x &&
        at.y < box.y + box.height &&
        at.y + note.h > box.y,
    ).toBe(false);
  });

  it("puts a phone's new note below its header, in the half of the screen the keyboard leaves", () => {
    const area = { width: 390, height: 700 };
    expect(boardTypingRect({ x: 0, y: 0, zoom: 0.5 }, area, { top: 90, bottom: 110 })).toEqual({
      x: 0,
      y: 180,
      width: 780,
      height: 520,
    });
    // A short surface still gets a quarter of itself.
    expect(
      boardTypingRect(
        { x: -100, y: 0, zoom: 1 },
        { width: 390, height: 300 },
        { top: 90, bottom: 60 },
      ).height,
    ).toBe(75);
  });
});

describe("boardTouchPress", () => {
  it.each([
    ["a finger just down", 0, 0, "wait"],
    ["a finger resting with a little drift", BOARD_TOUCH_HOLD_MS - 1, BOARD_TOUCH_SLOP - 1, "wait"],
    ["a finger moving off at once pans", 120, BOARD_TOUCH_SLOP, "pan"],
    ["a finger resting long enough holds", BOARD_TOUCH_HOLD_MS, 2, "hold"],
  ] as const)("%s", (_, heldMs, distance, decision) => {
    expect(boardTouchPress(heldMs, distance)).toBe(decision);
  });

  it("scales touch controls up only as the board zooms out, and only so far", () => {
    expect(boardTouchScale(2)).toBe(1);
    expect(boardTouchScale(1)).toBe(1);
    expect(boardTouchScale(0.5)).toBe(2);
    expect(boardTouchScale(0.2)).toBe(4);
  });

  it.each([
    [2, 1],
    [1, 1],
    [0.8, 1.25],
    [0.7, 1.5],
    [0.6, 1.75],
    [0.5, 2],
    [0.2, 2],
  ])("grows a card's buttons at %s zoom by %s", (zoom, scale) => {
    expect(boardCardTouchScale(zoom)).toBe(scale);
  });
});

describe("boardMenuEntries", () => {
  const sam = GuestId.make("sam");
  const eve = GuestId.make("eve");
  const owner: BoardMenuRights = {
    viewer: null,
    canEdit: true,
    roomBoard: true,
    canAdd: true,
    canAddThread: true,
    canAddArtifact: true,
    canAddSlides: true,
    canPaste: false,
  };
  const guest: BoardMenuRights = { ...owner, viewer: sam };
  const looker: BoardMenuRights = {
    ...guest,
    canEdit: false,
    canAdd: false,
    canAddThread: false,
    canAddArtifact: false,
    canAddSlides: false,
  };
  const samsNote: RoomBoardNote = { id: "n", text: "Idea", x: 0, y: 0, guestId: sam };
  const evesLink: RoomBoardNote = {
    id: "l",
    text: "Docs",
    x: 0,
    y: 0,
    kind: "link",
    url: "https://x.dev",
    guestId: eve,
  };
  const evesBox: RoomBoardNote = { id: "b", text: "", x: 0, y: 0, kind: "thread", guestId: eve };

  it.each([
    {
      name: "everything to add for the owner, with paste when the clipboard is readable",
      rights: { ...owner, canPaste: true },
      entries: [
        "add-thread",
        "add-note",
        "add-task",
        "add-comment",
        "add-section",
        "add-link",
        "add-artifact",
        "add-slides",
        "paste",
        "select-all",
        "fit",
      ],
    },
    {
      name: "no thread box or page past their limits, still slides, and no paste without the clipboard",
      rights: { ...guest, canAddThread: false, canAddArtifact: false },
      entries: [
        "add-note",
        "add-task",
        "add-comment",
        "add-section",
        "add-link",
        "add-slides",
        "select-all",
        "fit",
      ],
    },
    {
      name: "notes and tasks only on a team's board",
      rights: { ...owner, roomBoard: false },
      entries: ["add-note", "add-task", "add-link", "select-all", "fit"],
    },
    {
      name: "only fitting the view for someone who may just look",
      rights: looker,
      entries: ["fit"],
    },
  ])("offers on the open board $name", ({ rights, entries }) => {
    expect(boardMenuEntries({ kind: "canvas" }, rights)).toEqual(entries);
  });

  it("offers copies and links of a card, never of a window, and nothing to a looker", () => {
    // The room thread's card, a person's or an agent's: only its own actions, never the board's.
    expect(boardMenuEntries({ kind: "fixed-card" }, owner)).toEqual([]);
    expect(boardMenuEntries({ kind: "card", note: samsNote }, guest)).toEqual([
      "edit",
      "connect",
      "duplicate",
      "copy",
    ]);
    expect(boardMenuEntries({ kind: "card", note: evesLink }, guest)).toEqual([
      "connect",
      "duplicate",
      "copy",
      "copy-link",
    ]);
    expect(boardMenuEntries({ kind: "card", note: evesBox }, guest)).toEqual(["connect"]);
    // A section copies with what is in it, and a page or slide with its page.
    for (const note of [
      { id: "s", text: "Plan", x: 0, y: 0, section: true as const },
      { id: "p", text: "Page", x: 0, y: 0, kind: "artifact" as const },
    ]) {
      expect(boardMenuEntries({ kind: "card", note }, guest)).toEqual(
        expect.arrayContaining(["duplicate", "copy"]),
      );
    }
    expect(boardMenuEntries({ kind: "card", note: evesLink }, looker)).toEqual(["copy-link"]);
    // Only whoever made the board says where new visitors start.
    expect(
      boardMenuEntries({ kind: "card", note: evesBox }, { ...guest, marksStart: true }),
    ).toEqual(["connect", "start-here"]);
  });

  it("deletes a selection only when some of it is the viewer's own, and votes only on a room's", () => {
    const both = { kind: "selection", notes: [samsNote, evesBox], count: 2 } as const;
    expect(boardMenuEntries(both, guest)).toEqual([
      "duplicate",
      "copy",
      "tidy",
      "sort-votes",
      "vote",
      "group",
      "delete",
    ]);
    const evesOnly = { kind: "selection", notes: [evesBox, evesLink], count: 3 } as const;
    expect(boardMenuEntries(evesOnly, guest)).toEqual([
      "duplicate",
      "copy",
      "tidy",
      "sort-votes",
      "vote",
      "group",
    ]);
    expect(boardMenuEntries(evesOnly, owner)).toContain("delete");
    expect(boardMenuEntries(both, { ...guest, canAdd: false })).not.toContain("group");
    expect(boardMenuEntries(both, { ...guest, roomBoard: false })).not.toContain("vote");
    expect(boardMenuEntries(both, { ...guest, roomBoard: false })).not.toContain("sort-votes");
    expect(boardMenuEntries(both, looker)).toEqual([]);
  });
});

describe("boardPasteFit", () => {
  it("says how much of a paste a note takes before its limit", () => {
    expect(boardPasteFit("", 0, "hello", 800)).toEqual({ pasted: 5, fits: 5 });
    expect(boardPasteFit("x".repeat(790), 0, "y".repeat(30), 800)).toEqual({
      pasted: 30,
      fits: 10,
    });
    // What the paste replaces makes room for it.
    expect(boardPasteFit("x".repeat(800), 100, "y".repeat(30), 800)).toEqual({
      pasted: 30,
      fits: 30,
    });
    expect(boardPasteFit("x".repeat(800), 0, "y", 800)).toEqual({ pasted: 1, fits: 0 });
    // A Windows line break is one character in the note.
    expect(boardPasteFit("", 0, "a\r\nb", 800)).toEqual({ pasted: 3, fits: 3 });
  });
});

describe("boardKeyEditsNote", () => {
  const plain = { ctrlKey: false, metaKey: false, altKey: false };
  it.each([
    { key: "Enter", modifiers: plain, edits: true },
    { key: "a", modifiers: plain, edits: false },
    { key: "l", modifiers: plain, edits: false },
    { key: "N", modifiers: { ...plain, shiftKey: true }, edits: false },
    { key: "Enter", modifiers: { ...plain, shiftKey: true }, edits: false },
    {
      key: "!",
      modifiers: { ...plain, shiftKey: true, code: "Digit1" },
      edits: false,
    },
    {
      key: ")",
      modifiers: { ...plain, shiftKey: true, code: "Digit0" },
      edits: false,
    },
    { key: "?", modifiers: { ...plain, shiftKey: true, code: "Slash" }, edits: false },
    { key: "a", modifiers: { ...plain, ctrlKey: true }, edits: false },
    { key: "a", modifiers: { ...plain, metaKey: true }, edits: false },
    { key: " ", modifiers: plain, edits: false },
    { key: "Delete", modifiers: plain, edits: false },
    { key: "ArrowUp", modifiers: plain, edits: false },
    { key: "Escape", modifiers: plain, edits: false },
  ])("edits a selected note on $key: $edits", ({ key, modifiers, edits }) => {
    expect(boardKeyEditsNote({ key, ...modifiers })).toBe(edits);
  });
});

describe("undoing a delete, through the room's own rules", () => {
  const ana = GuestId.make("guest-ana");
  const sam = GuestId.make("guest-sam");
  const scope = { hasCard: () => false, hasPerson: () => true };
  const at = "2026-11-17T10:00:00.000Z";
  const mentioned: RoomBoardNote = {
    id: "n",
    text: "Ship it @Sam",
    x: 100,
    y: 100,
    guestId: ana,
    mentions: [{ guestId: sam, name: "Sam" }],
    changed: { at, guestId: ana },
  };
  const other: RoomBoardNote = { id: "o", text: "Other", x: 400, y: 100, guestId: ana };
  const comment: RoomBoardNote = {
    id: "c",
    text: "Is this right?",
    x: 160,
    y: 90,
    kind: "comment",
    guestId: ana,
    createdAt: at,
    replies: [{ id: "r", text: "Yes", guestId: sam, at }],
  };
  // Sits on `other` with no line to it.
  const onOther: RoomBoardNote = {
    ...comment,
    id: "p",
    text: "Who owns this?",
    x: 420,
    y: 120,
    replies: [{ id: "r2", text: "Me", guestId: sam, at }],
  };
  const elsewhere: RoomBoardNote = { ...comment, id: "e", x: 900, y: 900, replies: [] };
  // Points at a spot on `n`, with no line to it and away from it.
  const onSpot: RoomBoardNote = {
    ...elsewhere,
    id: "s",
    y: 600,
    anchor: { slide: "n", x: 40, y: 60 },
  };
  const pin = { id: "pin", from: "note:c", to: "note:n" };
  const full: RoomBoard = {
    positions: {},
    notes: [mentioned, other, comment, onOther, elsewhere, onSpot],
    edges: [pin],
  };
  const applyAll = (start: RoomBoard, changes: ReadonlyArray<RoomBoardChange>) =>
    changes.reduce((current, change) => {
      const next = applyRoomBoardChange(current, scope, ana, change, at);
      if (Result.isFailure(next)) throw new Error(`${change.type}: ${next.failure}`);
      return next.success;
    }, start);

  it("takes the comment threads on a note with it, and one undo brings both back, replies and all", () => {
    // Pinned with a line, or sitting on the card: never one elsewhere.
    const comments = boardCommentsOn(full, ["n", "o"]);
    expect(comments).toEqual(["c", "p", "s"]);
    const going = ["n", "o", ...comments];
    const { edgeIds, undoable } = boardDeletion(full, going);
    expect(undoable).toBe(true);
    const entry: BoardHistoryEntry = [
      ...edgeIds.map((id) => ({ target: { kind: "edge", id } as const, after: null })),
      ...going.map((id) => ({ target: { kind: "note", id } as const, after: null })),
    ].map((step) => ({ ...step, before: boardStepBefore(new Map(), full, step.target) }));
    const deleted = applyAll(
      full,
      entry.map(({ target, after }) => boardChangeOf(target, after)),
    );
    expect(deleted.notes.map((note) => note.id)).toEqual(["e"]);
    const undo = boardHistoryChanges(deleted, entry, "undo");
    expect(undo).not.toBeNull();
    const back = applyAll(
      deleted,
      (undo ?? []).map(({ target, value }) => boardChangeOf(target, value)),
    );
    expect(back.notes.find((note) => note.id === "n")?.mentions).toEqual(mentioned.mentions);
    expect(back.notes.find((note) => note.id === "o")).toBeDefined();
    expect(back.notes.find((note) => note.id === "c")).toEqual(comment);
    expect(back.notes.find((note) => note.id === "p")).toEqual(onOther);
    expect(back.notes.find((note) => note.id === "s")).toEqual(onSpot);
    // Drawn again by whoever undid.
    expect(back.edges).toEqual([{ ...pin, guestId: ana }]);
    expect(back.removed).toBeUndefined();
    // And redo deletes them all again.
    expect(boardHistoryChanges(back, entry, "redo")).not.toBeNull();
  });

  it("takes a note's comment threads with it when its adding is taken back, and redo brings both", () => {
    const n = { kind: "note", id: "n" } as const;
    const plain: RoomBoardNote = { id: "n", text: "Ship it", x: 100, y: 100, guestId: ana };
    const own: RoomBoardNote = {
      id: "c",
      text: "Sure?",
      x: 160,
      y: 90,
      kind: "comment",
      guestId: ana,
    };
    const added: BoardHistoryEntry = [{ target: n, before: null, after: plain }];
    // Ana adds a note, then a comment sitting on it, which is not a step of her undo.
    const commented = applyAll({ positions: {}, notes: [], edges: [] }, [
      boardChangeOf(n, plain),
      boardChangeOf({ kind: "note", id: "c" }, own),
    ]);
    const ids = (board: RoomBoard) => board.notes.map((note) => note.id).toSorted();
    // One undo or redo, as the board takes it.
    const travel = (board: RoomBoard, entry: BoardHistoryEntry, direction: "undo" | "redo") => {
      const steps = boardEntryWithAttached(board, entry, direction, ana);
      const changes = boardHistoryChanges(board, steps, direction);
      if (changes === null) throw new Error(`Skipped a ${direction}`);
      const next = applyAll(
        board,
        changes.map(({ target, value }) => boardChangeOf(target, value)),
      );
      return { board: next, steps };
    };
    // Deleting the note takes its comment, and undo brings both back.
    const deleted: BoardHistoryEntry = ["n", ...boardCommentsOn(commented, ["n"])].map((id) => {
      const target = { kind: "note", id } as const;
      return { target, before: boardStepBefore(new Map(), commented, target), after: null };
    });
    expect(deleted).toHaveLength(2);
    const restored = travel(
      applyAll(
        commented,
        deleted.map(({ target, after }) => boardChangeOf(target, after)),
      ),
      deleted,
      "undo",
    );
    expect(ids(restored.board)).toEqual(["c", "n"]);
    // Taking back adding the note takes the comment on it too, in one step.
    const unadded = travel(restored.board, added, "undo");
    expect(unadded.board.notes).toEqual([]);
    // Redo brings back both, and the deleting after it deletes both again.
    const readded = travel(unadded.board, unadded.steps, "redo");
    expect(ids(readded.board)).toEqual(["c", "n"]);
    expect(travel(readded.board, restored.steps, "redo").board.notes).toEqual([]);
  });
});
