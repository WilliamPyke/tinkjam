import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import {
  type CloudDeletedRestoreResult,
  type GuestId,
  ROOM_BOARD_LEGACY_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_ARTIFACT_TOTAL,
  ROOM_BOARD_MAX_ARTIFACTS,
  ROOM_BOARD_MAX_CODE_WINDOWS,
  ROOM_BOARD_MAX_PULL_REQUESTS,
  ROOM_BOARD_MAX_REACTIONS,
  ROOM_COMMENT_MAX_REACTIONS,
  roomPullRequestOf,
  ROOM_BOARD_EDGE_LABEL_MAX_LENGTH,
  ROOM_BOARD_MAX_EDGES,
  ROOM_BOARD_MAX_NOTES,
  ROOM_CLOUD_BOARD_MAX_NOTES,
  SCRIBE_PROMPT_MEETINGS_MAX,
  ROOM_BOARD_MAX_SLIDES,
  ROOM_BOARD_MAX_THREADS,
  ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH,
  ROOM_BOARD_NOTE_MAX_LENGTH,
  ROOM_BOARD_ROOM_BOX,
  ROOM_BOARD_THREAD_CARD,
  ROOM_BOX_REPLY_MAX_LENGTH,
  type OwnSuggestion,
  type RoomAgentActivity,
  type RoomBoardAgentTurn,
  type RoomBoardAssignee,
  type RoomBoardChange,
  type RoomBoardMark,
  type RoomBoardMention,
  type RoomBoardNote,
  type RoomBoardNoteColor,
  type RoomBoardReaction,
  type RoomBoardEdge,
  type RoomBoardImage,
  type RoomBoardReactionEmoji,
  type RoomBoardShape,
  type RoomBoardSize,
  type RoomBoardTextStyle,
  type RoomBoardViewport,
  type RoomTaskStatus,
  type RoomCodeState,
  type RoomCursor,
  type RoomSummon,
  type ScribeCallRequest,
  type RoomVoteScope,
  type RoomViewport,
  type ThreadGuest,
  type ThreadGuestMessage,
  type ThreadGuestShare,
  roomBoardAgentCard,
  roomBoardGuestCard,
} from "@t3tools/contracts";
import {
  AppWindowIcon,
  ArrowLeftIcon,
  ArrowRightLeftIcon,
  BotIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CodeXmlIcon,
  CopyIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  EyeOffIcon,
  FileTextIcon,
  FrameIcon,
  GitBranchIcon,
  ImageIcon,
  LayoutGridIcon,
  LinkIcon,
  ListOrderedIcon,
  ListTodoIcon,
  MapIcon,
  MessageCircleIcon,
  MessageSquareShareIcon,
  MessageSquareTextIcon,
  MicIcon,
  MinusIcon,
  MousePointer2Icon,
  PencilIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  PresentationIcon,
  SplineIcon,
  SquareCheckIcon,
  SquareDashedIcon,
  SquareIcon,
  ThumbsUpIcon,
  Trash2Icon,
  TypeIcon,
  XIcon,
} from "lucide-react";
import {
  type ClipboardEvent,
  type ComponentProps,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  memo,
  startTransition,
  use,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal, flushSync } from "react-dom";

import {
  canRestoreRoomArtifact,
  canUndoRoomAgentTurn,
  isRoomCardOwnedBy,
  ROOM_BOARD_ARTIFACTS_FULL,
  roomArtifactSource,
  roomBoardAfterAgentTurn,
  roomBoardAgentTurnRedoable,
  roomBoardSlideKeptForUndo,
  roomBoardUsage,
  roomBoardNoteOfRef,
  roomBoxCodeWindows,
  roomBoxIdOfRef,
  roomLinesOfDoneTasks,
  roomBoxExcerpt,
  roomMarkWhere,
  roomMentionsIn,
  roomSectionCarried,
  roomTaskStatus,
  roomWindowBoxId,
  ROOM_BOARD_FULL,
  type RoomBoardScope,
} from "@t3tools/shared/roomBoard";
import { parseScribeMeetingNote, type ScribeMeetingNote } from "@t3tools/shared/scribeNote";

import {
  readTextFromClipboard,
  useCopyToClipboard,
  writeTextToClipboard,
} from "~/hooks/useCopyToClipboard";
import { useClientSettings } from "~/hooks/useSettings";
import { useHasComputer } from "~/state/environments";
import { holdChunkReload } from "~/lib/chunkReloadGuard";
import { observeResize } from "~/lib/observeResize";
import { useStableCallback, useStableCallbacks } from "~/hooks/useStableCallback";

import { cn, isMacPlatform, randomUUID } from "~/lib/utils";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

import { holdSendingBoardChange } from "../guest/BoardSyncNote";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { BOARD_TEMPLATES, boardTemplateCopy } from "../boards/boardTemplates";
import { Checkbox } from "../ui/checkbox";
import { Group, GroupSeparator } from "../ui/group";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  BOARD_CARD_WIDTH,
  BOARD_PIN_SIZE,
  type BoardArea,
  type BoardBox,
  type BoardEdits,
  type BoardHistoryEntry,
  type BoardHistoryItem,
  type BoardPageStep,
  type BoardMessage,
  type BoardNoteAgentStatus,
  type BoardPeople,
  type BoardPoint,
  type BoardPresence,
  type BoardPrompt,
  type BoardPromptCard,
  type BoardRect,
  type BoardStep,
  type BoardTarget,
  type BoardThreadBox,
  type BoardValue,
  type BoardView,
  EMPTY_ROOM_BOARD,
  boardAgentCode,
  boardAgentName,
  INITIAL_BOARD_VIEW,
  NO_BOARD_EDITS,
  besideBoardItem,
  BOARD_CARDS_COUNT,
  boardBounds,
  boardCardsUsedNote,
  boardBoxColumn,
  boardDuplicates,
  boardNoteRect,
  isBoardCopyable,
  isBoardHtmlArtifact,
  boardCentreSpot,
  boardGroupPlaces,
  boardKeyEditsNote,
  boardPasteFit,
  type BoardMenuEntry,
  boardMenuEntries,
  boardPushedBelow,
  boardRoomBeside,
  boardTidy,
  boardTidySection,
  boardDragItems,
  boardTakenRects,
  boardAddSection,
  boardAddSpot,
  boardCardTouchScale,
  boardFarText,
  boardCopySkipped,
  boardCodeEdgeIds,
  boardAgents,
  boardArtifactAuthor,
  boardArtifactVersionNote,
  boardArtifactViewSource,
  boardArtifactWriting,
  boardAgentWorkLabel,
  boardBoxName,
  boardAgentTurnLine,
  boardBoxRef,
  boardBoxRequests,
  boardGuestWaiting,
  boardCardBox,
  boardChangeOf,
  boardMovesTogether,
  boardNoteAsTask,
  boardNoteCanBeTask,
  boardNoteChange,
  boardNoteMoveOf,
  boardSortSectionsByVotes,
  type BoardNoteMove,
  boardNoteWordsOnly,
  boardChangeOutgrowsOlderHosts,
  boardChangeOutgrowsOlderPageCap,
  boardChangeQueue,
  boardChangeQueueKey,
  boardLineRedrawRefusal,
  boardEditSent,
  boardAgentFaceLabel,
  boardCommentAgentAuthor,
  boardCommentLineTo,
  boardConnector,
  type BoardSide,
  boardMaxSide,
  boardPointedSpot,
  boardCursorAt,
  clientRectToBoard,
  clientToBoard,
  BOARD_PERSON_COLORS,
  boardCursorColor,
  boardEditKey,
  boardGroupMove,
  boardAgentTurnToUndo,
  boardAgentTurnLinesLine,
  boardAgentTurnTorn,
  boardAgentTurnsSeen,
  boardEntryWithAttached,
  boardHistoryChanges,
  boardHistoryQueues,
  boardHistoryRemember,
  boardHistoryPages,
  boardHistoryWith,
  boardStepBefore,
  boardItemsInRect,
  boardItemsCentredIn,
  boardSectionAround,
  boardSectionCardsToDelete,
  boardSectionFrameAt,
  boardSectionHolding,
  BOARD_SECTION_SIZE,
  type BoardSelected,
  boardNoteBox,
  boardNoteMessage,
  boardNewNoteSize,
  boardImageCardSize,
  boardDroppedImageSpots,
  boardNextNoteSpot,
  boardNoteQuote,
  boardNoteAgentStatuses,
  boardConnectedNotes,
  boardDoneNoteIds,
  boardNotesSummary,
  boardResendChanges,
  boardNoteSize,
  boardOwnBoxFor,
  boardPeopleOf,
  boardPersonKey,
  boardPersonName,
  boardPersonOwnName,
  boardPersonPicture,
  boardPinScale,
  boardPromptCard,
  boardPromptContext,
  boardThreadBoxTitle,
  boardLineRef,
  boardMovesLockedSection,
  boardSelectedLines,
  boardSelectionItems,
  boardSelectionWithLines,
  boardSelectionWithoutLines,
  boardSelectionRemoval,
  boardCommentsOn,
  boardDeletion,
  boardDuplicateSpot,
  boardLineSlots,
  boardLineControlSpot,
  boardLineEnds,
  boardDrawnLineEnds,
  boardNoteRestorable,
  boardThreadBoxes,
  BOARD_COMMENT_ASK_TEXT,
  BOARD_PAGE_TO_ARTIFACT_TEXT,
  BOARD_MAX_ZOOM,
  BOARD_MIN_ZOOM,
  boardCommentAskBoxes,
  boardCommentPromptCard,
  boardEmbedOf,
  boardTypedUrl,
  boardUrlIn,
  boardValueOf,
  boardViewportOf,
  canPromptBoardBox,
  clampBoardSize,
  type RoomBoardCloud,
  roomBoardHolds,
  cursorSender,
  dropBoardEdit,
  dropHeldBoardEdits,
  fitBoardOnSurface,
  type BoardResizeEdges,
  boardTypingRect,
  openingBoardView,
  followBoardView,
  centreBoardRect,
  panBoardBy,
  panToCentre,
  panToShow,
  panToShowAdded,
  placeBoardCards,
  placeBoardItem,
  putBoardEdit,
  resizeBoardRect,
  resolveBoard,
  settleBoardEdits,
  boardEditsUnsent,
  roomCodeStatus,
  roomFetchCommand,
  settleBoardValue,
  visibleBoardRect,
  wheelZoomFactor,
  zoomBoardAt,
  zoomBoardStep,
} from "./roomBoard.logic";
import {
  forgetRoomBoardFitOnOpen,
  rememberRoomBoardView,
  rememberedRoomBoardView,
  roomBoardFitAwaits,
} from "./roomBoardNavigation";
import { type ArtifactLinks, type ArtifactMarking, RoomArtifactLive } from "./RoomBoardArtifact";
import { type BoardMarkPin, type BoardPageLink, boardMarks } from "./boardMark.logic";
import { useBoardDrawnHeights } from "./roomBoardHeights";
import { useBoardTextFit } from "./boardTextFit";
import { BoardGuide } from "./BoardGuide";
import { boardGuideStepOfChange } from "./boardGuide.logic";
import { type BoardLineShape, boardLine, createBoardLineSides } from "./boardLineRoute.logic";
import { markBoardGuideStep, showBoardGuide } from "./boardGuideState";
import { BoardEmbedIcon, RoomEmbedBody, useBoardSurfaceSize } from "./RoomBoardEmbed";
import {
  BOARD_EMBED_MIN_ZOOM,
  boardCanFramePage,
  boardEmbedTitleOf,
  boardEmbedTitleUrl,
  boardLiveEmbeds,
} from "./boardEmbed.logic";
import { boardOwnHosts } from "./boardFrameCheck";
import { type ReadRoomCodePatch, RoomCodeWindow } from "./RoomBoardCode";
import { PullRequestStateIcon, RoomPullRequestWindow } from "./RoomBoardPullRequest";
import { CommentPin, CommentThreadPanel } from "./RoomBoardComments";
import { useCommentUnread } from "./roomCommentSeen";
import { NoteColorPicker, noteColorClassName, useLastNoteColor } from "./RoomNoteColor";
import {
  BoardContextMenu,
  type CardAction,
  CardActionsMenu,
  type CardMenu,
} from "./RoomBoardCardMenu";
import { type BoardMeetingsSource, boardSectionMeeting, useBoardMeetings } from "./BoardMeetings";
import type { BoardCallRequestsHost } from "./BoardLiveNotes";
import { CALL_REQUESTS_BOX_TITLE } from "./boardCallRequests.logic";
import type { BoardPromptMeeting } from "./boardMeetings.logic";
import { BoardMinimap, useBoardMinimap } from "./BoardMinimap";
import { WhatItDoes, WhyNot } from "./RoomBoardWhy";
import { BoardHistoryButtons } from "./RoomBoardHistory";
import { AddReaction, ReactionChips } from "./RoomBoardReactions";
import { CatchUpMark, CatchUpPill, useBoardCatchUp } from "./BoardCatchUp";
import {
  AgentCursorsLayer,
  AgentsAtWorkButton,
  useAgentActivity,
  useAgentsAtWork,
} from "./AgentCursors";
import { boardAgentIcon, boardAgentKeyBox } from "./agentActivity.logic";
import { AgentFace } from "./BoardFaces";
import { BoardAlignMenu } from "./BoardAlign";
import { useBoardSummons } from "./BoardSummon";
import {
  BoardVoteBanner,
  BoardVoteLayer,
  BoardWorkshopTools,
  useBoardVoteDismissal,
} from "./BoardWorkshop";
import { type BoardWorkshopLink, boardVoteCardIds } from "./boardWorkshop.logic";
import { boardArrange, boardArrangeKey, type BoardArrangement } from "./boardAlign.logic";
import { type BoardFollow, BoardFollowContext } from "./boardFollow";
import { VoteButton, boardVoteShortcut } from "./BoardVote";
import {
  AgentWorkMark,
  type BoardAsking,
  BoardAskPopover,
  BoardBoxPicker,
  boardAskShortcut,
  isBoardAskKey,
  lastBoardAskTarget,
  newBoardAsking,
  rememberBoardAskTarget,
  useBoardAgentWork,
} from "./BoardAsk";
import {
  BOARD_ASK_NEW_BOX,
  boardAskCards,
  boardAskDeck,
  boardAskDeckNote,
  boardAskDefaultTarget,
  boardAskLines,
  boardAskSuggestions,
  boardAskTargets,
  boardDraftBox,
} from "./boardAsk.logic";
import { type BoardRunning, BoardRunPopover, TaskRunChip, newBoardRunning } from "./BoardRun";
import { NoteAgentChip } from "./BoardNoteAgent";
import { BoardDockButton, BoardIsland, NoteToolMark } from "./BoardDock";
import {
  BOARD_RUN_MAX_BOXES,
  type BoardRunMode,
  boardRunPrompt,
  boardRunTargets,
  boardRunTasks,
  canRunBoardTask,
} from "./boardRun.logic";
import {
  BOARD_VOTE,
  boardByVotes,
  boardVotable,
  boardVoteCount,
  boardVotedBy,
  boardVoteToggles,
  isBoardVoteKey,
} from "./boardVotes.logic";
import {
  BoardSelectionContext,
  SelectionBar,
  useSelectionDocked,
  boardKeyFocus,
  isBoardKey,
  useBoardMarquee,
  useBoardSelected,
} from "./RoomBoardSelection";
import { BoardPromptBox } from "./RoomBoardPrompt";
import { BoardBringInButton, useBoardBringIn } from "./BoardBringIn";
import { boardLinkTextWithSnapshot } from "./boardSnapshot.logic";
import {
  type BoardCopy,
  type BoardPasteData,
  type BoardPastePlan,
  type BoardRoomLeft,
  boardClipOf,
  boardCopyOfSelection,
  boardPasteDataOf,
  boardPastedImage,
  boardPastePlan,
  boardPasteSaid,
  readBoardClipboard,
  rememberBoardCopy,
  writeBoardClipEvent,
} from "./boardClipboard";
import { useBoardPower } from "./BoardPower";
import { type BoardVoiceAccess, BoardVoiceCompanionLayer, useBoardVoice } from "./BoardVoice";
import { boardCardLabel } from "./boardCommands.logic";
import { useBoardRecentlyDeleted } from "./BoardRecentlyDeleted";
import { type BoardDeletedCards, cardCount, deletedNotFit } from "./boardRecentlyDeleted.logic";
import { boardKeyLabel } from "./boardShortcuts";
import { BoardCode } from "./BoardCode";
import { useBoardCodeArtifactPicks } from "./BoardCodeArtifact";
import { BoardCodeDeckView } from "./BoardCodeDeck";
import {
  type BoardCodeArtifact,
  boardCodeArtifacts,
  boardCodeDeckMarks,
  boardCodeOffer,
} from "./boardCode.logic";
import { BoardPlan, BoardViewSwitch, useBoardViewMode } from "./BoardPlan";
import {
  type BoardPlanSpot,
  type BoardViewMode,
  boardPlanAppendOrder,
  boardPlanAttachments,
  boardPlanColumns,
  boardPlanMove,
  boardPlanMoveAll,
  boardPlanTaskPlace,
  boardPlanToday,
  boardPlanUntick,
  boardPlanWithStatus,
} from "./boardPlan.logic";
import {
  type BoardLineEnd,
  type BoardLineObstacle,
  BoardEdgeLine,
  BoardLineLabelField,
  type BoardLinePress,
  BoardFarContext,
  BoardScaleContext,
  BoardScaled,
  boardScaleStyle,
  boardScaleZoom,
  boardStroke,
  lastBoardLineShape,
  rememberBoardLineShape,
  useBoardLineFocus,
} from "./RoomBoardEdge";
import { TaskAssigneeDot, TaskDueChip, TaskPriorityMark, TaskProgressMark } from "./BoardTaskMarks";
import { MentionChips, useMentionPicker } from "./BoardMentions";
import { type BoardFocus, useBoardFocusRequest } from "./boardFocus";
import { boardStartRect } from "./boardFirstView";
import { holdCaretIn } from "./boardTypeIn";
import { firstBoardView } from "./boardFirstView.logic";
import {
  CLICK_SLOP,
  boardPressKind,
  dragHandlers,
  dropHeldPointer,
  focusTextAt,
  holdPointer,
  isInside,
  isTouchResting,
  leaveText,
  pressSlop,
} from "./roomBoardPointer";
import { useBoardPinch } from "./roomBoardPinch";
import { BoardSection } from "./RoomBoardSection";
import {
  BoardDrawRect,
  BoardShapeCard,
  BoardShapeTool,
  BoardTextStyleControls,
  boardShapeFill,
} from "./RoomBoardShape";
import {
  BOARD_NEW_TEXT_SIZE,
  boardEvenResize,
  boardNewShapeOrText,
  boardTextWidthSize,
  isBoardShapeOrText,
  restyleBoardText,
} from "./boardShape.logic";
import {
  BOARD_SNAP_SCREEN_PX,
  type BoardSnapTargets,
  boardRectsBounds,
  boardSnapMove,
  boardSnapResize,
  boardSnapTargets,
  NO_SNAP_DRAWN,
} from "./boardSnap.logic";
import { BoardSnapGuides, createBoardSnapStore } from "./RoomBoardSnapGuides";
import {
  AddedBy,
  BOARD_HOVER_CHROME_CLASS,
  BOARD_CARD_TOUCH_CLASS,
  BOARD_ICON_BUTTON_CLASS,
  BOARD_SELECTED_CHROME_CLASS,
  BOARD_TITLE_BAR_CLASS,
  BOARD_WINDOW_CLASS,
  BoardChip,
  type BoardChipTone,
  BoardFloat,
  boardChromeAt,
  boardRailReach,
  BoardScrollTail,
  PersonDot,
  useFoldSidebarOnBoard,
} from "./BoardChrome";
import {
  BoxBoardWork,
  BoxMarkdown,
  BoxProgress,
  BoxRequests,
  BoxStateEdge,
  BoxTurns,
} from "./RoomBoardThreadBox";
import {
  BOARD_BOX_CLASS,
  BOARD_BOX_HEADER_CLASS,
  BoxAgent,
  BoxHeaderEnd,
  BoxMenu,
  BoxNameField,
} from "./RoomBoardBoxCard";
import { boardBoxOnlyLine, boardBoxWhose } from "./boardBoxCard.logic";
import {
  type BoardAgentEntry,
  type BoardAgentRecent,
  BoardAgents,
  BoardAgentsMoreButton,
  BoardAgentsNeedsBadge,
} from "./BoardAgents";
import {
  type BoardAgentEnd,
  boardAgentActivity,
  boardAgentModel,
  boardAgentRecentTurns,
  boardAgentRunTasks,
  boardAltShortcutAllowed,
  isBoardAgentsKey,
} from "./boardAgents.logic";
import {
  type BoardOwnRect,
  RoomLiveContext,
  boardLiveRect,
  boardLiveText,
  boardLiveStyle,
  useBoardLiveDrag,
  useBoxProgress,
  useBoxQueued,
  useRoomHasProgress,
  useRoomRunning,
} from "./roomBoardLive";
import {
  BOARD_SLIDE_CARD_SIZE,
  type BoardDeck,
  type BoardDeckMove,
  boardDeckDropIndex,
  boardDeckGapMoves,
  boardDeckMoves,
  boardDeckOf,
  boardDeckOrderMoves,
  boardDeckShrink,
  boardDeckSpot,
  boardDeckSpots,
  boardDecks,
  boardSlideBody,
  boardSlideCardSize,
  boardSlideCardWidthFor,
  boardSlidesThatFit,
  boardSlideTitle,
  roomArtifactNamer,
  isBoardSlide,
} from "./boardSlide.logic";
import {
  type BoardScribePerson,
  boardScribePlan,
  boardScribeSaid,
  draggingMarkdown,
  markdownFileOf,
} from "./boardScribe.logic";
import { AgentListedInCode, RegisterAgentPlaces } from "./AgentWaiting";
import { BoardSuggestionsTray, SuggestAsIWork } from "./BoardSuggestions";
import { suggestionCard } from "./boardSuggestions.logic";
import type { BoardSuggestions } from "./useOwnSuggestions";
import type { SlideEditorSlide } from "./slides/SlideEditor";
import { fetchSlidesAhead, SlideEditorLater } from "./slides/slidesLater";
import type { SlideAskAbout } from "./slides/slideAsk.logic";
import { dropRoomBoardCardDraft, takeRoomBoardCardToDraft } from "../chat/roomTaskDraft";
import { SlideCommentCount } from "./slides/SlideComments";
import {
  boardWithSlideCommentSpots,
  slideOpenCounts,
  slideThreadsOf,
} from "./slides/slideComments.logic";
import { slideCommentsLink } from "./slides/slideCommentsLink";
import { SLIDE_RESTORED_SINCE, type SlideDeckHistory } from "./slides/slideHistory.logic";
import {
  type SlidePictureUpload,
  draggingFiles,
  pictureFilesOf,
  prepareSlidePicture,
} from "./slides/slidePicture";
import { slidePageRenewed } from "./slides/slidePoll.logic";
import { SlideLayoutPicker } from "./slides/SlideLayoutPicker";
import { slideDefaultPage } from "./slides/slideLayouts";
import { SlideStarterItem } from "./slides/SlideStarterItem";
import { SLIDE_STARTERS, type SlideStarter } from "./slides/slideStarters";
import { slideSkipped } from "./slides/slidePresent.logic";
import { slideDeckTheme } from "./slides/slideTheme.logic";
import {
  slideDeckNumbered,
  slideDeckNumbers,
  slideFurnished,
  slideWithNumber,
} from "./slides/slideFurniture.logic";
import { presentAskCleared, presentAskedInAddress, presentLinkFor } from "./slides/presentLink";
import {
  LiveSlidePresent,
  type LivePresentLink,
  PresentingNotices,
  deckIdOf,
} from "./slides/livePresent";
import type { LiveEditLink } from "./slides/liveEditing";
import { useSlideExport } from "./slides/SlideExport";
import { useSlideImport } from "./slides/SlideImport";
import { SLIDE_IMPORT_ACCEPT, deckFileOf, draggingDeck } from "./slides/slideImport.logic";
import type { SlideExportKind } from "./slides/slideExport.logic";
import {
  isOwnReplySetAside,
  RoomSlideLive,
  RoomSlideMeta,
  SLIDE_REPLY_SET_ASIDE,
} from "./RoomBoardArtifact";
import { useBoardLiveFrames } from "./LiveFrames";

const guestCardId = (guest: ThreadGuest) => roomBoardGuestCard(guest.id);
const agentCardId = (guest: ThreadGuest) => roomBoardAgentCard(guest.id);
const cardRef = (id: string) => boardEditKey({ kind: "card", id });
const NEXT_GUEST_CARD = "next-guest";
const NEXT_AGENT_CARD = "next-agent";
const noteRef = (id: string) => boardEditKey({ kind: "note", id });

/** An image kept with the board, waiting to go on it. */
interface LandingImage {
  readonly src: string;
  readonly image: RoomBoardImage;
  readonly name: string;
}

/** What a slide card shows and does beside a page card's own. */
interface BoardSlideCard {
  readonly body: string;
  /** The page as its tile shows it, its number filled in. */
  readonly page: string;
  /** Its place in its deck, from 1. */
  readonly number: number;
  readonly title: string;
  /** Opens the slide editor on it. Absent for whoever may not change the board. */
  readonly onEdit: (() => void) | undefined;
  readonly onPresent: () => void;
  /** Adds a slide after it, from a layout's page when one was picked. */
  readonly onAddAfter: ((body?: string) => void) | undefined;
  /** Reads its deck's theme when the layouts offered where it ends open. */
  readonly themeId: (() => string | undefined) | undefined;
  /** Whether it ends its deck, where a hover offers the next slide. */
  readonly last: boolean;
  /** Left out when presenting. */
  readonly skipped: boolean;
  /** Its open comments, if any. */
  readonly comments: number | undefined;
}

interface SlideOpen {
  readonly slideId: string;
  readonly sectionId: string | undefined;
  /** A comment on it to open, picked on the board. */
  readonly comment?: string;
}
const GRID = 22;
// How far past the cards and notes the arrows' drawing area reaches.
const EDGE_MARGIN = 400;
const FOLLOW_NOTICE_MS = 4_000;
const VIEW_SAVE_DELAY_MS = 500;
// Below this zoom a card's header buttons are too small to miss, and fold into one menu.
const COMPACT_CARD_ZOOM = 0.8;
// Fitting keeps cards clear of the header pills and the toolbar floating over the board's edges.
const FIT_MARGIN = 72;
/** How close Zoom to selection goes for a small selection, as one note. */
const ZOOM_TO_SELECTION_MAX = 2;
// The bottom toolbar's height with its gap below, which the board's own view keeps cards out of.
const BOARD_TOOLBAR_BAND = 60;
// A new card lands this far below the top of the view, where its selection bar fits above it.
const SELECTION_BAR_ROOM = 48;
/** How close to its limit a note's text gets before its count shows while it is written in. */
const NOTE_COUNT_SHOWN_WITHIN = 100;
/** How far an arrow key moves the selection, in board pixels, and with Shift. */
const NUDGE_STEP = 4;
const NUDGE_STEP_LARGE = 40;
// Nudges this close together are one move, sent once and undone at once.
const NUDGE_SETTLE_MS = 500;
// Text being typed reaches the room this long after typing pauses, and at least this often.
const TYPING_SAVE_MS = 600;
const TYPING_SAVE_MAX_MS = 3_000;
const NUDGES: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Ctrl or Cmd with Z undoes; with Shift, or Ctrl+Y, redoes. */
const boardHistoryKey = (event: {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if ((key === "z" && event.shiftKey) || (key === "y" && !event.metaKey)) return "redo";
  return key === "z" ? "undo" : null;
};

const OWN_KEYS_OUTSIDE =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="menubar"], [role="listbox"], [role="combobox"], [role="grid"], [role="tree"], [role="application"], [role="textbox"]';

/** A focused element outside the board whose keys the board may take: not a field or a widget. */
const isBoardKeyOutside = (target: Element) =>
  isBoardKey(target) && target.closest(OWN_KEYS_OUTSIDE) === null;
/** Whether the board's Alt+G and Alt+A act from where this key went. */
const altShortcutHere = (target: EventTarget | null) =>
  boardAltShortcutAllowed(boardKeyFocus(target), isMacPlatform(navigator.platform));
// About what three clamped lines of a quote hold on a note of the default width.
const QUOTE_CLAMP_LENGTH = 90;

/**
 * What a line does: carries a card into a box's next prompt (`context`), every prompt (`pinned`),
 * or carried it already and waits for it to change (`sent`); or takes the box's replies.
 */
type EdgeRole = "plain" | "context" | "sent" | "pinned" | "artifact";
type EdgeStroke = EdgeRole | "selected";
// The accent carries context; dashed and muted, it was sent already. A line that rewrites an
// artifact takes its agent's person colour, drawn per line (see `lineColor`).
const EDGE_STROKE_COLORS: Readonly<Record<EdgeStroke, string>> = {
  plain: "color-mix(in srgb, var(--color-muted-foreground) 70%, transparent)",
  context: "var(--color-primary)",
  sent: "var(--color-muted-foreground)",
  pinned: "var(--color-primary)",
  artifact: "var(--color-muted-foreground)",
  selected: "var(--color-primary)",
};
const EDGE_STROKE_WIDTHS: Readonly<Record<EdgeStroke, number>> = {
  plain: 2.5,
  context: 2.5,
  sent: 2.5,
  pinned: 3.5,
  artifact: 2.5,
  selected: 3.5,
};
const EDGE_STROKES = Object.entries(EDGE_STROKE_COLORS);

// Which artifact each box's next reply goes into, by box id, for this tab: a reload keeps it.
const REPLY_CARDS_KEY = "tinkjam:board-reply-cards:v1";
const readReplyCards = (): Readonly<Record<string, string>> => {
  try {
    const held: unknown = JSON.parse(sessionStorage.getItem(REPLY_CARDS_KEY) ?? "{}");
    if (typeof held !== "object" || held === null) return {};
    return Object.fromEntries(
      Object.entries(held).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
};
const keepReplyCards = (cards: Readonly<Record<string, string>>) => {
  try {
    sessionStorage.setItem(REPLY_CARDS_KEY, JSON.stringify(cards));
  } catch {}
  return cards;
};

/** The board's own agent box, named like the boxes people add rather than after its chat. */
const MAIN_BOX_TITLE = "Main agent box";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

/** Text this person typed in a note that the room refused: someone else changed it meanwhile. */
interface RefusedText {
  readonly mine: string;
  /** Who changed it, when their typing showed here; null when it did not. */
  readonly by: string | null;
  /** Still being typed: the note shows `mine`, and nobody else sees it as it is typed. */
  readonly typing: boolean;
}
const NO_REFUSED_TEXT: ReadonlyMap<string, RefusedText> = new Map();
const reactionLimitReached = (
  reactions: ReadonlyArray<RoomBoardReaction> | undefined,
  emoji: RoomBoardReactionEmoji,
  viewer: GuestId | null,
  limit: number,
) => {
  const all = reactions ?? [];
  const mine = all.some(
    (reaction) => reaction.emoji === emoji && (reaction.guestId ?? null) === viewer,
  );
  return !mine && all.length >= limit;
};

/**
 * Renders what `build` makes, or nothing for null. `build` runs as this renders, not as the board
 * does: the menu it builds holds the board's handlers, which the board's render must not call.
 */
function Built<Parts>({
  build,
  children,
}: {
  readonly build: () => Parts | null;
  readonly children: (parts: Parts) => ReactNode;
}) {
  const parts = build();
  return parts === null ? null : children(parts);
}

/** Focuses an element as it mounts without the browser scrolling the board to it. */
const focusInPlace = (element: HTMLElement | null) => {
  element?.focus({ preventScroll: true, focusVisible: false });
};

/** Text-like controls match `:focus-visible` even when a mouse put the caret in them. */
const textLikeFocus = (target: Element) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement &&
    !["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"].includes(
      target.type,
    )) ||
  (target instanceof HTMLElement && target.isContentEditable);

/** Runs `run` with `flag` up, and puts it down after, even when `run` throws. */
function withFlag(flag: { current: boolean }, run: () => void) {
  flag.current = true;
  try {
    run();
  } finally {
    flag.current = false;
  }
}

/** Whether the person keeps the board's tools along the bottom, whatever the board's width. */
const useToolsAlongBottom = () => useClientSettings((settings) => settings.boardDock === "bottom");

// In a row a finger's extra width would cover the next tool; in a column, its extra height.
const BOARD_TOUCH_ROW = "[&_button]:pointer-coarse:after:min-w-auto";
const BOARD_TOUCH_COLUMN = "[&_button]:pointer-coarse:after:min-h-auto";
const BOARD_TOUCH_COLUMN_OR_ROW = cn(
  `@xl/board:${BOARD_TOUCH_COLUMN}`,
  `@max-xl/board:${BOARD_TOUCH_ROW}`,
);

/** A tool on the board's dock: an icon, named on hover and to screen readers. */
function BoardTool({
  label,
  hint,
  children,
  ...props
}: ComponentProps<typeof BoardDockButton> & { readonly label: string; readonly hint?: string }) {
  return (
    <Tooltip>
      {/* A tool's name shows soon after the pointer rests on it: the tools are icons only. */}
      <TooltipTrigger delay={200} render={<BoardDockButton aria-label={label} {...props} />}>
        {children}
      </TooltipTrigger>
      <TooltipPopup side={useToolsAlongBottom() ? "top" : "right"}>{hint ?? label}</TooltipPopup>
    </Tooltip>
  );
}

type ArmedCardTool = "note" | "task" | "section" | "shape" | "text";

/**
 * What a picked tool waits for, above the toolbar and the zoom corner. A keyboard stops it with
 * Esc; a finger has none, so it gets a Cancel.
 */
function BoardToolHint({
  onCancel,
  children,
  ...props
}: ComponentProps<"p"> & { readonly onCancel: () => void }) {
  const touch = touchFirst();
  const alongBottom = useToolsAlongBottom();
  return (
    <p
      {...props}
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-32 z-30 flex justify-center px-4",
        // Mid-width, the zoom corner reaches under the middle: the hint sits above its bar.
        !alongBottom && "@3xl/board:bottom-14 @6xl/board:bottom-5",
        // On a narrower board the open Getting started card reaches the middle too: above it.
        "@max-3xl/board:group-has-[[data-board-guide=open]]/room:-translate-y-32 @3xl/board:@max-4xl/board:group-has-[[data-board-guide=open]]/room:-translate-y-48",
      )}
    >
      <span className="flex items-center gap-1 rounded-full border border-board-hairline bg-card py-1 ps-3.5 pe-1 text-center text-xs text-muted-foreground shadow-board">
        <span className="py-0.5 pe-2">
          {children}
          {touch ? null : " Esc to stop."}
        </span>
        {touch ? (
          <span className="pointer-events-auto flex">
            <Button size="xs" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </span>
        ) : null}
      </span>
    </p>
  );
}

// Across the rail, or upright in the narrow board's bottom bar. A phone's bar has no room for
// them: without, its last tool stays inside it.
const BoardToolDivider = () => (
  <span
    aria-hidden
    className={cn(
      "my-1 h-px w-7 shrink-0 bg-board-hairline @max-xl/board:mx-1 @max-xl/board:my-0 @max-xl/board:h-5 @max-xl/board:w-px @max-md/board:hidden",
      useToolsAlongBottom() && "mx-1 my-0 h-5 w-px",
    )}
  />
);

/** A toolbar button's words, read out but not shown while the board is too narrow for them. */
const ToolLabel = ({ children }: { readonly children: ReactNode }) => (
  <span className="sr-only @5xl/board:not-sr-only">{children}</span>
);

/** Whether a wheel turned over a card's text or content can still scroll that, not the board. */
/** Whether the page may read the clipboard without the browser asking; Paste is offered only then. */
async function clipboardReadable(): Promise<boolean> {
  try {
    // "clipboard-read" is Chromium's, and missing from the DOM's permission names.
    const status = await navigator.permissions.query({ name: "clipboard-read" as PermissionName });
    return status.state === "granted";
  } catch {
    return false;
  }
}

function scrollsInside(event: WheelEvent): boolean {
  const scroller =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-board-scroll], textarea")
      : null;
  if (scroller === null) return false;
  // Anything that scrolls on the wheel's axis keeps the wheel, even at its end, so scrolling a
  // reply to its newest line never carries on into panning the board.
  const { scrollHeight, scrollWidth, clientHeight, clientWidth } = scroller;
  return Math.abs(event.deltaY) >= Math.abs(event.deltaX)
    ? scrollHeight > clientHeight + 1
    : scrollWidth > clientWidth + 1;
}

// How far a card's resize grips reach, in screen pixels at any zoom: a side's band 2px out and 5px
// in, a corner's square 12px reaching 4px out. So a press just beside the card is the board's, and
// its buttons, text and title bar stay their own. A finger gets more on a selected card.
const GRIP_REACH = cn(
  "[--o:calc(2px*var(--board-grip-scale,1))] [--i:calc(5px*var(--board-grip-scale,1))]",
  "[--co:calc(4px*var(--board-grip-scale,1))] [--c:calc(12px*var(--board-grip-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--o:calc(10px*var(--board-grip-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--i:calc(8px*var(--board-grip-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--co:calc(12px*var(--board-grip-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--c:calc(28px*var(--board-grip-scale,1))]",
);
// A section's frame moves it, so only the outer 5px of its 16px edge band resizes it (`--i` is
// negative: the band ends outside the frame), and its corners cover the band's corners.
const FRAME_GRIP_REACH = cn(
  "[--o:calc(8px*var(--board-line-scale,1))] [--i:calc(-3px*var(--board-line-scale,1))]",
  "[--co:calc(8px*var(--board-line-scale,1))] [--c:calc(12px*var(--board-line-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--o:calc(14px*var(--board-line-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--co:calc(14px*var(--board-line-scale,1))]",
  "pointer-coarse:group-data-[board-selected]/item:[--c:calc(28px*var(--board-line-scale,1))]",
);
// A side's band has no z-index: a card lying over this one's edge covers it, and the line grip in
// the side's middle (z-10) is pressed before it.
const GRIP_ROW =
  "inset-x-[calc(var(--c)_-_var(--co))] h-[calc(var(--o)_+_var(--i))] cursor-ns-resize";
const GRIP_COLUMN =
  "inset-y-[calc(var(--c)_-_var(--co))] w-[calc(var(--o)_+_var(--i))] cursor-ew-resize";
const GRIP_CORNER = "size-(--c)";
// Only the bottom corners are marked and taken by a finger on a card that is not selected; a
// finger on the other grips of such a card moves it or pans, as it always has.
const GRIP_SELECTED_TOUCH =
  "pointer-coarse:pointer-events-none pointer-coarse:group-data-[board-selected]/item:pointer-events-auto";

/** Each grip a card is resized by: the bottom corners first, then the top ones, then the sides. */
const RESIZE_GRIPS: ReadonlyArray<{
  readonly name: string;
  readonly edges: BoardResizeEdges;
  readonly className: string;
  readonly mark?: string;
}> = [
  {
    name: "sw",
    edges: { x: "start", y: "end" },
    className: cn(GRIP_CORNER, "-bottom-(--co) -left-(--co) cursor-nesw-resize"),
    mark: "bottom-(--co) left-(--co) rounded-bl-xs border-s-2",
  },
  {
    name: "se",
    edges: { x: "end", y: "end" },
    className: cn(GRIP_CORNER, "-right-(--co) -bottom-(--co) cursor-nwse-resize"),
    mark: "right-(--co) bottom-(--co) rounded-br-xs border-e-2",
  },
  {
    name: "nw",
    edges: { x: "start", y: "start" },
    className: cn(GRIP_CORNER, GRIP_SELECTED_TOUCH, "-top-(--co) -left-(--co) cursor-nwse-resize"),
  },
  {
    name: "ne",
    edges: { x: "end", y: "start" },
    className: cn(GRIP_CORNER, GRIP_SELECTED_TOUCH, "-top-(--co) -right-(--co) cursor-nesw-resize"),
  },
  { name: "n", edges: { y: "start" }, className: cn(GRIP_ROW, GRIP_SELECTED_TOUCH, "-top-(--o)") },
  {
    name: "e",
    edges: { x: "end" },
    className: cn(GRIP_COLUMN, GRIP_SELECTED_TOUCH, "-right-(--o)"),
  },
  {
    name: "s",
    edges: { y: "end" },
    className: cn(GRIP_ROW, GRIP_SELECTED_TOUCH, "-bottom-(--o)"),
  },
  {
    name: "w",
    edges: { x: "start" },
    className: cn(GRIP_COLUMN, GRIP_SELECTED_TOUCH, "-left-(--o)"),
  },
];

/**
 * A side or corner a card or note is resized by. It reports where the card was and how big when
 * it was taken, in board pixels, and how far the pointer went since, in screen pixels, so the size
 * never drifts from the pointer.
 */
function ResizeHandle({
  className,
  mark,
  onResize,
  onEnd,
}: {
  readonly className: string;
  /** The small corner drawn on a bottom corner's grip, placed on the card's own corner. */
  readonly mark: string | undefined;
  /** `even`: Shift is held, for even proportions. */
  readonly onResize: (from: BoardRect, dx: number, dy: number, even: boolean) => void;
  readonly onEnd: () => void;
}) {
  const start = useRef<{ readonly x: number; readonly y: number; from: BoardRect } | null>(null);
  const release = (event: PointerEvent<HTMLElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    start.current = null;
    onEnd();
  };
  return (
    <div
      aria-hidden
      data-board-grip
      className={cn("absolute touch-none", BOARD_HOVER_CHROME_CLASS, className)}
      onPointerDown={(event) => {
        // A section's grips sit in a `display: contents` wrapper, which measures 0 by 0.
        const box = event.currentTarget.closest<HTMLElement>("[data-board-item]");
        if (event.button !== 0 || box === null) return;
        // Neither the board nor the card under the corner moves.
        event.stopPropagation();
        event.preventDefault();
        holdPointer(event);
        start.current = {
          x: event.clientX,
          y: event.clientY,
          from: {
            x: box.offsetLeft,
            y: box.offsetTop,
            width: box.offsetWidth,
            height: box.offsetHeight,
          },
        };
      }}
      onPointerMove={(event) => {
        const held = start.current;
        if (held === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        onResize(held.from, event.clientX - held.x, event.clientY - held.y, event.shiftKey);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {mark === undefined ? null : (
        <span className={cn("absolute size-2 border-b-2 border-muted-foreground", mark)} />
      )}
    </div>
  );
}

const ACROSS_GRIPS = RESIZE_GRIPS.filter((grip) => grip.edges.y === undefined);

const THREAD_DROP = "thread";
const CLOUD_NO_AGENTS = "This board cannot run agents. Make a board on your computer to use them.";
const OWN_AGENT_DROP = "own-agent";

/**
 * The board surface's place and size on screen: the one measure every conversion between the
 * window, the surface and the board goes through.
 */
const boardAreaOf = (surface: HTMLElement | null): BoardArea | null => {
  if (surface === null) return null;
  const bounds = surface.getBoundingClientRect();
  return {
    left: bounds.left + surface.clientLeft,
    top: bounds.top + surface.clientTop,
    width: surface.clientWidth,
    height: surface.clientHeight,
  };
};

/** Whether this device's main pointer is a finger, so typing brings up an on-screen keyboard. */
const touchFirst = () =>
  typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

/**
 * How far the chrome floating over the surface reaches into it from the top and from the bottom
 * (the zoom corner, and the tools on a narrow board), and from the left (the tool rail beside a
 * wide board), in screen pixels.
 */
const chromeCoverOf = (surface: HTMLElement | null) => {
  const area = boardAreaOf(surface);
  const root = surface?.parentElement;
  if (area === null || root === null || root === undefined) return { top: 0, bottom: 0, left: 0 };
  const reach = (edge: "top" | "bottom") =>
    Math.max(
      0,
      ...boardChromeAt(root, edge).map((chrome) => {
        const drawn = chrome.getBoundingClientRect();
        return edge === "top" ? drawn.bottom - area.top : area.top + area.height - drawn.top;
      }),
    );
  return { top: reach("top"), bottom: reach("bottom"), left: boardRailReach(root, area.left) };
};

/** The part of the surface not under its floating chrome, unless that leaves too little to use. */
const boardClearArea = (
  area: BoardArea,
  cover: { readonly top: number; readonly bottom: number; readonly left: number },
) => {
  const height = area.height - cover.top - cover.bottom;
  const vertical = height >= area.height / 2;
  const left = area.width - cover.left < area.width / 2 ? 0 : cover.left;
  return {
    left,
    top: vertical ? cover.top : 0,
    width: area.width - left,
    height: vertical ? height : area.height,
  };
};

/** A note or task, which Ctrl+Enter and its + follow with a blank one beside it. */
const followsOn = (note: RoomBoardNote) =>
  note.section !== true &&
  note.pinnedTo === undefined &&
  (note.kind === undefined || note.kind === "task");

/** Where an item is drawn on the board and how big, in board pixels. */
const drawnRect = (element: HTMLElement): BoardRect => ({
  x: element.offsetLeft,
  y: element.offsetTop,
  width: element.offsetWidth,
  height: element.offsetHeight,
});

/** Everything on a board at the size the browser drew it. */
const drawnRectsIn = (surface: HTMLElement | null): Array<BoardRect> =>
  [...(surface?.querySelectorAll<HTMLElement>("[data-board-item]") ?? [])].map(drawnRect);

/** Where an element inside a board item lies on the board, in board pixels. */
const drawnRectInside = (item: HTMLElement, element: HTMLElement): BoardRect => {
  let x = 0;
  let y = 0;
  let at: HTMLElement | null = element;
  while (at !== null && at !== item) {
    x += at.offsetLeft;
    y += at.offsetTop;
    at = at.offsetParent instanceof HTMLElement ? at.offsetParent : null;
  }
  if (at !== item) return drawnRect(item);
  return {
    x: item.offsetLeft + x,
    y: item.offsetTop + y,
    width: element.offsetWidth,
    height: element.offsetHeight,
  };
};

/** The value of a `data-*` attribute on whatever is under a point on the screen. */
const dataAt = (x: number, y: number, key: "boardDrop" | "boardItem") =>
  document
    .elementsFromPoint(x, y)
    .find(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && element.dataset[key] !== undefined,
    )?.dataset[key] ?? null;

/** What the board shows of a room: who joined, what they wait on, and what is arranged. */
type BoardRoom = Pick<ThreadGuestShare, "guests" | "messages" | "turns" | "board">;

/** Where Escape closes or leaves something of its own, rather than stopping following. */
const ESCAPE_KEEPERS =
  'input, textarea, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

const NOT_FOLLOWING: BoardFollow = {
  following: null,
  onFollow: () => {},
  onView: () => {},
  onGone: () => {},
};

/** A card a board shows in place of the thread's and the room's people's, as a team's has. */
export interface BoardCardSpec {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly dashed?: boolean;
  readonly children: ReactNode;
}

/** A link being drawn from a card or note, to wherever the pointer is. */
interface Linking {
  readonly from: string;
  readonly box: BoardBox;
  readonly to: BoardPoint;
  /** Where on screen the grip was pressed. */
  readonly press: BoardPoint;
  /** The pointer dragging the line; absent while the Line tool waits for its second click. */
  readonly pointerId?: number;
  readonly tool?: true;
  /** A line's end being moved to another card; `from` is then the end that stays. */
  readonly again?: { readonly edge: RoomBoardEdge; readonly end: BoardLineEnd };
}

const edgeAt = (x: number, y: number) => {
  // Hit-test the paths' geometry rather than the browser's painted hit region: a transparent
  // stroke is not part of `elementsFromPoint` until its first paint, which makes a fast press
  // at a line's edge depend on paint timing.
  const at = new DOMPoint(x, y);
  const paths = [...document.querySelectorAll<SVGGeometryElement>("path[data-board-edge]")];
  for (const path of paths.reverse()) {
    const transform = path.getScreenCTM();
    if (transform !== null && path.isPointInStroke(at.matrixTransform(transform.inverse()))) {
      return path.dataset.boardEdge ?? null;
    }
  }
  return null;
};

/** A grip's band reaches outside its card; past the card's edge a press it covers is the line's. */
const linePressOnGrip = (target: EventTarget | null, x: number, y: number) => {
  if (!(target instanceof Element) || target.closest("[data-board-grip]") === null) return null;
  const box = target.closest<HTMLElement>("[data-board-item]")?.getBoundingClientRect();
  if (box === undefined || (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) {
    return null;
  }
  return edgeAt(x, y);
};

/**
 * A shared thread laid out as a board: the thread boxes everyone added, each its own
 * conversation, each person in the room, and their cards, with lines between them. The
 * arrangement and the cards are the room's: the owner and every guest see the same ones.
 */
const NO_FORMER_PEOPLE: BoardPeople["guests"] = [];
const NO_BOXES: ReadonlySet<string> = new Set();
const NO_SELECTION: ReadonlySet<string> = new Set();
const NO_AGENT_TURNS: ReadonlyArray<RoomBoardAgentTurn> = [];
const NO_REACTIONS: ReadonlyArray<RoomBoardReaction> = [];
const NO_MARK_PINS: ReadonlyArray<BoardMarkPin> = [];
const NO_CODE_ARTIFACTS: ReadonlyArray<BoardCodeArtifact> = [];
const NO_HISTORY: {
  readonly undo: ReadonlyArray<BoardHistoryItem>;
  readonly redo: ReadonlyArray<BoardHistoryItem>;
} = { undo: [], redo: [] };
// Which cards an undo leaves depends only on the cards themselves.
// An undo or redo of this many cards or more says what it did.
const UNDO_ANNOUNCE_CARDS = 5;
const ANY_CARD: RoomBoardScope = { hasCard: () => true, hasPerson: () => true };
const NO_GUEST_MESSAGES: ReadonlyArray<ThreadGuestMessage> = [];

export function RoomBoard({
  title,
  room,
  shareId,
  viewKey,
  online,
  messages,
  agentWorking = false,
  viewer,
  ownerName,
  cursorLayer,
  onOpenThread,
  onBack,
  onOpenReply,
  onChange,
  onChangeAsPageCloses,
  onCursor,
  livePresent,
  liveEdit,
  workshop,
  onUseNote,
  ownerCode,
  onTakeTask,
  onGiveNote,
  onOpenPullRequest,
  openingPullRequest,
  cards,
  summary,
  sharing,
  sharingBanner,
  sharingFolds = false,
  titleEditor,
  backLabel = "Thread",
  ownerAssignable = true,
  formerPeople = NO_FORMER_PEOPLE,
  onPromptBox,
  onCallRequest,
  meetings,
  onAddThread,
  renderBoxModel,
  suggestions,
  onOpenConversation,
  conversationBoxIds,
  guestBoxPlaceholder = "Ask the owner's agent",
  renderRequestModel,
  onResolveRequest,
  resolvingRequests = NO_BOXES,
  ownerWritingArtifactId = null,
  needsApproval = false,
  renderBoxApproval,
  boxThreadKey,
  conversationOpen = null,
  conversationStart = null,
  renderConversation,
  askInComments = false,
  readCodePatch,
  onRefreshPullRequest,
  boxPullRequestUrl,
  stopBox,
  resumeBox,
  boxChatDeleter,
  boxRunEnd,
  roomModel,
  cloud,
  bringAgent,
  ownAgentAway = false,
  takeAgentAway,
  changeAgentFolder,
  ownBoxHandle,
  view: viewMode,
  onViewChange,
  onToggleChat,
  viewOnly = false,
  presentLinks,
  marksStart,
  uploadSlidePicture,
  copySlidePictures,
  slideHistory,
  deletedCards,
  shapes = false,
  voice: voiceAccess,
}: {
  /** How this person's voice reaches their own computer; absent where talking is not offered. */
  readonly voice?: BoardVoiceAccess | undefined;
  /**
   * The board keeps shapes and plain text, so its tools offer them. A cloud board always does;
   * one a Sync from before them keeps would keep them as notes.
   */
  readonly shapes?: boolean | undefined;
  readonly title: string;
  /** Null when the thread is not shared, so there is no room to arrange a board for. */
  readonly room: BoardRoom | null;
  /** The share the board is, which names what this device remembers of it. */
  readonly shareId?: string | undefined;
  /** Names the view this device remembers for the board, so it reopens where it was left. */
  readonly viewKey?: string | undefined;
  readonly online: ReadonlyArray<GuestId>;
  readonly messages: ReadonlyArray<BoardMessage>;
  /** The owner's agent is working on the room thread, for a server that reports no box runs. */
  readonly agentWorking?: boolean;
  /** The guest looking at the board, or null for the owner. */
  readonly viewer: GuestId | null;
  /** What the owner is called, when they chose a name to show. */
  readonly ownerName: string | undefined;
  /** Everyone else's pointers, drawn in board space. A component of its own reads them. */
  readonly cursorLayer: ReactNode;
  /** Shows the room thread's conversation, from its box. */
  readonly onOpenThread: () => void;
  /** The header's way back; `onOpenThread` when absent. */
  readonly onBack?: (() => void) | undefined;
  /** Opens the thread at the message a comment is pinned to. */
  readonly onOpenReply: (messageId: string) => void;
  /**
   * Sends one change to the room and says whether it was taken. Absent when they may not. One
   * that sends it again calls `retry` first, and does not when it says false. `restored` hears
   * of a change refused as made over what changed since: a slide's page made before a restore of
   * its deck, or a note's text typed over text someone else changed.
   */
  readonly onChange:
    | ((change: RoomBoardChange, retry?: () => boolean, restored?: () => void) => Promise<boolean>)
    | undefined;
  /**
   * Sends changes in a way that still arrives once the page has closed, where there is one, in
   * order, and says which were taken.
   */
  readonly onChangeAsPageCloses?:
    | ((changes: ReadonlyArray<RoomBoardChange>) => Promise<ReadonlyArray<boolean>>)
    | undefined;
  /** Tells the room where this person's pointer is and what their board shows. */
  readonly onCursor: ((presence: BoardPresence) => void) | undefined;
  /** Presenting slides to the others, and following who does, where the host passes it on. */
  readonly livePresent?: LivePresentLink | undefined;
  /** Who else has a deck open in the slide editor, where the host passes it on. */
  readonly liveEdit?: LiveEditLink | undefined;
  /** The board's shared timer and dot voting: a cloud board's only. */
  readonly workshop?: BoardWorkshopLink | undefined;
  /** Puts a card's text in this person's message box for the thread. It sends nothing. */
  readonly onUseNote: ((text: string) => void) | undefined;
  /** Where the owner's code is, once known. */
  readonly ownerCode?: RoomCodeState | undefined;
  /**
   * Gives a task to this person and opens it as a draft for their own agent. It sends nothing.
   * Absent when they have no agent to take it to.
   */
  readonly onTakeTask?: ((task: RoomBoardNote) => void) | undefined;
  /**
   * Opens a note as a draft for this guest's own agent, on their machine. It sends nothing, and
   * is offered once their agent has a card on the board.
   */
  readonly onGiveNote?: ((note: RoomBoardNote) => void) | undefined;
  /**
   * Opens a pull request for this person's own branch, on their own computer, from their own
   * card: the owner's thread card, or a guest's agent card. Absent when they cannot.
   */
  readonly onOpenPullRequest?: (() => void) | undefined;
  readonly openingPullRequest?: boolean | undefined;
  /** Replaces the thread boxes and the room's people and agents. */
  readonly cards?: ReadonlyArray<BoardCardSpec>;
  /** Said beside the title instead of who joined the room. */
  readonly summary?: string;
  /** Who is in the room and the way to share it, shown after the title in place of the summary. */
  readonly sharing?: ReactNode;
  /** A sharing state the board keeps visible under its header at every width. */
  readonly sharingBanner?: ReactNode;
  /**
   * `sharing` narrows itself to its Share button on a narrow board, and the rest folds behind a
   * menu; a phone keeps Share alone (its sheet has the invite link, the sidebar the inbox).
   */
  readonly sharingFolds?: boolean;
  /** Shown in place of the title in the header, to rename the board there. */
  readonly titleEditor?: ReactNode;
  /** Null shows no way back in the header: a board opened from Boards has the sidebar for that. */
  readonly backLabel?: string | null;
  /** Whether a task can be for the owner, who has no card of their own. */
  readonly ownerAssignable?: boolean;
  /** People named on a note who can no longer be given one. */
  readonly formerPeople?: BoardPeople["guests"];
  /**
   * Sends a prompt from one of the viewer's own thread boxes and says whether it went. Absent:
   * no prompt boxes.
   */
  readonly onPromptBox?: ((boxId: string, prompt: BoardPrompt) => Promise<boolean>) | undefined;
  /**
   * Runs a request made in a call, which the viewer turned on acting on, on their own box for
   * such requests with the board's tools alone, and says whether it went. Absent: not offered.
   */
  readonly onCallRequest?:
    | ((boxId: string, meetingId: string, request: ScribeCallRequest) => Promise<boolean>)
    | undefined;
  /**
   * The viewer's meetings in Scribe on their own computer, to put on the board or hand to their
   * own agent. Absent: the board offers none.
   */
  readonly meetings?: BoardMeetingsSource | undefined;
  /**
   * Offers to put one of the viewer's own threads on the board as a thread box, at a free spot.
   * Absent: the Thread button adds only new thread boxes.
   */
  readonly onAddThread?: ((at: BoardPoint) => void) | undefined;
  /** Which model the viewer's own box runs, and the way to change it. */
  readonly renderBoxModel?: ((boxId: string) => ReactNode) | undefined;
  /** This person's own suggestions, where they have an agent of their own to make them. */
  readonly suggestions?: BoardSuggestions | undefined;
  /** Opens a box's conversation: beside the board for the owner, their own thread for a guest. */
  readonly onOpenConversation?: ((boxId: string) => void) | undefined;
  /** The boxes whose conversation the viewer can open. Absent: every box's, as for the owner. */
  readonly conversationBoxIds?: ReadonlyArray<string> | undefined;
  /** What the prompt box of a guest's own thread box says before they type. */
  readonly guestBoxPlaceholder?: string | undefined;
  /** Which model a guest's waiting request on a box would run on, shown to the owner. */
  readonly renderRequestModel?: ((boxId: string) => ReactNode) | undefined;
  /** Sends or dismisses a guest's request waiting on a box; the owner's. */
  readonly onResolveRequest?:
    | ((message: ThreadGuestMessage, decision: "send" | "dismiss") => void)
    | undefined;
  readonly resolvingRequests?: ReadonlySet<string>;
  /** The artifact the owner's running turn will fill, for a server that reports no box runs. */
  readonly ownerWritingArtifactId?: string | null | undefined;
  /** The owner's thread is waiting for the owner to approve something. */
  readonly needsApproval?: boolean | undefined;
  /**
   * What a box whose agent is this viewer's asks them to approve, shown on it while it waits.
   * Absent, or null for a box: others see only that it waits.
   */
  readonly renderBoxApproval?: ((boxId: string) => ReactNode) | undefined;
  /** The thread behind one of the viewer's own boxes, by its key, where this client has it. */
  readonly boxThreadKey?: ((boxId: string) => string | undefined) | undefined;
  /**
   * The box whose conversation is open beside the board, with what is written in its message
   * box: the slide editor opens on that agent, and empties it once those words went from there.
   */
  readonly conversationOpen?: {
    readonly boxId: string;
    readonly draft: () => string;
    readonly clearDraft: () => void;
  } | null;
  /**
   * The panel beside the board, open on one of the viewer's own boxes that has no conversation
   * yet: the box's prompt box is shown there too, so the first message can be written in the panel.
   */
  readonly conversationStart?: { readonly boxId: string; readonly slot: HTMLElement } | null;
  /**
   * The conversation of one of the viewer's own boxes, for the Code view: the chat this client has
   * of it, or null where it has none. Never asked for a box that is someone else's.
   */
  readonly renderConversation?: ((boxId: string) => ReactNode) | undefined;
  /**
   * The viewer's own boxes run on their own agent, so a comment thread can ask one to answer it
   * through `onPromptBox`. Off for a guest whose box prompts wait for the owner.
   */
  readonly askInComments?: boolean | undefined;
  /** Reads one file of a code window from the machine that has its box's thread. */
  readonly readCodePatch?: ReadRoomCodePatch | undefined;
  /** Asks the owner's server to read a pull request window's pull request again. */
  readonly onRefreshPullRequest?: ((noteId: string) => void) | undefined;
  /**
   * The pull request a thread box's thread is linked to, where this client knows it. The room's
   * own box falls back to the one its branch has.
   */
  readonly boxPullRequestUrl?: ((boxId: string) => string | undefined) | undefined;
  /** Stops the run of a box's agent, where this viewer may: absent for a box they may not. */
  readonly stopBox?:
    | ((boxId: string) => (() => Promise<AtomCommandResult<unknown, unknown>>) | undefined)
    | undefined;
  /** Runs a box's queue a Stop paused, where this viewer may: absent for a box they may not. */
  readonly resumeBox?:
    | ((boxId: string) => (() => Promise<AtomCommandResult<unknown, unknown>>) | undefined)
    | undefined;
  /** Deletes a box's chat, where it is this viewer's own here: absent for a box whose it is not. */
  readonly boxChatDeleter?: ((boxId: string) => (() => void) | undefined) | undefined;
  /**
   * How a box's last run ended, from the machine that ran it, where this client reads that
   * machine: null when none ended yet there. Undefined for a box whose machine it cannot read.
   */
  readonly boxRunEnd?: ((boxId: string) => BoardAgentEnd | null | undefined) | undefined;
  /** The model the room thread's own agent runs on, as this client can name it. */
  readonly roomModel?: string | undefined;
  /** The board is on the cloud host, on nobody's machine. */
  readonly cloud?: RoomBoardCloud | undefined;
  /**
   * Keeps an image file with the board, for a slide or an image card; absent where slides take
   * image addresses only and no image card can be added.
   */
  readonly uploadSlidePicture?: SlidePictureUpload | undefined;
  /**
   * Pages pasted from another board with their images kept with this one; null when they name
   * none to bring. Absent where images are not kept with the board.
   */
  readonly copySlidePictures?:
    | ((pages: ReadonlyArray<string>) => Promise<ReadonlyArray<string>> | null)
    | undefined;
  /** A deck's saved versions, by `ROOM_LOOSE_DECK` or its section's id; absent where none are kept. */
  readonly slideHistory?: ((deckId: string) => SlideDeckHistory) | undefined;
  /** Cards deleted from the board lately, to restore; absent where none are kept. */
  readonly deletedCards?: BoardDeletedCards | undefined;
  /**
   * The viewer has no agent on this board yet: Thread, Ask an agent, Run with an agent and
   * Attach my agent open this instead, which says how to bring one.
   */
  readonly bringAgent?: (() => void) | undefined;
  /** The viewer's agent was on this board, and their computer is not connected now. */
  readonly ownAgentAway?: boolean | undefined;
  /** The viewer's agent is on this board: takes it off again, the way out of bringing it. */
  readonly takeAgentAway?: (() => Promise<void>) | undefined;
  /** The viewer's agent is on this board: brings it again in another folder. */
  readonly changeAgentFolder?: (() => Promise<void>) | undefined;
  /**
   * Set by the board: adds the viewer's own agent box mid-view, selected, with the caret in its
   * prompt, as when their agent has just come. Returns its id, or null when it cannot.
   */
  readonly ownBoxHandle?: Ref<(() => string | null) | null> | undefined;
  /** Board or Plan, as the host's URL keeps it. Absent: the board keeps it in the page's URL. */
  readonly view?: BoardViewMode | undefined;
  readonly onViewChange?: ((view: BoardViewMode) => void) | undefined;
  /** Shows or hides the conversation beside the board, where it has one. */
  readonly onToggleChat?: (() => void) | undefined;
  /** The viewer can only look: the tools to add, undo and redo are not shown at all. */
  readonly viewOnly?: boolean | undefined;
  /**
   * On a cloud board: its view link where it is on and this person may hand it on, which a link to
   * present then is, and whether this person turns the board's links on.
   */
  readonly presentLinks?:
    | { readonly viewLink: string | undefined; readonly manage: boolean }
    | undefined;
  /**
   * The viewer says where new visitors start: a cloud board's maker. Absent: the room's owner
   * (no `viewer`) does.
   */
  readonly marksStart?: boolean | undefined;
}) {
  const board = room?.board ?? EMPTY_ROOM_BOARD;
  const maxCards = cloud === undefined ? ROOM_BOARD_MAX_NOTES : ROOM_CLOUD_BOARD_MAX_NOTES;
  const keepsShapes = cards === undefined && (cloud !== undefined || shapes);
  const [pickedView, pickView] = useBoardViewMode(viewMode, onViewChange);
  // The agent picked in the Code view, by its box; none until this person picks one.
  const [codeAgent, setCodeAgent] = useState<string | null>(null);
  const [codeArtifactPicks, pickCodeArtifact] = useBoardCodeArtifactPicks();
  // The slide the deck in Code's pane shows first, which "Go to it on the board" centres.
  const codeDeckSlide = useRef<string | null>(null);
  // The page or slide last opened in Chats from its card, beside the agent it opened with. Kept in
  // this tab, told to no one.
  const [chatsCard, setChatsCard] = useState<{
    readonly boxId: string;
    readonly artifactId: string;
  } | null>(null);
  // The composer it waits in sends through this board, so it goes when the board does.
  const chatsCardKey = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drops the card from a composer store that outlives the board
  useEffect(
    () => () => {
      if (chatsCardKey.current !== null) dropRoomBoardCardDraft(chatsCardKey.current);
    },
    [],
  );
  const hasComputer = useHasComputer();
  const running = useRoomRunning();
  const hasProgress = useRoomHasProgress();
  const [edits, setEdits] = useState(NO_BOARD_EDITS);
  // What each drag or draft has reached, read when it is let go. A render may not have caught up.
  const held = useRef(new Map<string, NonNullable<BoardValue>>());
  // How each card held now looked before the drag or the typing began, for undo.
  const gestureFrom = useRef(new Map<string, BoardValue>());
  const batch = useRef<{
    readonly steps: Array<BoardStep>;
    readonly seen: string;
    readonly mark?: string;
  } | null>(null);
  // The slide editor's name for the change being made, which the next entry carries.
  const marking = useRef<string | null>(null);
  const deletedSlideBodies = useRef(new Map<string, string>());
  // Pages pasted here, which undo can take off and redo write again, as slides.
  const pastedPages = useRef(new Set<string>());
  // A slide written here shows at once, until the board brings any newer version of it.
  const [slideDrafts, setSlideDrafts] = useState<
    ReadonlyMap<
      string,
      { readonly body: string; readonly base: string | undefined; readonly against?: number }
    >
  >(() => new Map());
  const unrecorded = useRef(false);
  const [history, setHistory] = useState(NO_HISTORY);
  // A deletion Undo could not fully take back, waiting for a yes.
  const [confirmingDelete, setConfirmingDelete] = useState<{
    readonly noteIds: ReadonlyArray<string>;
    readonly lineIds: ReadonlySet<string>;
  } | null>(null);
  // A section being deleted with cards over it: what goes anyway, and the cards that could.
  const [deletingSection, setDeletingSection] = useState<{
    readonly noteIds: ReadonlyArray<string>;
    readonly cardIds: ReadonlyArray<string>;
    readonly lineIds: ReadonlySet<string>;
  } | null>(null);
  // The viewer's own boxes a draft could go to, while they pick one.
  const [pickingBox, setPickingBox] = useState<{
    readonly ids: ReadonlyArray<string>;
    readonly onPick: (boxId: string) => void;
  } | null>(null);
  // Whether deleting the boxes among them deletes their chats too: off unless the person ticks it.
  const [deletingChats, setDeletingChats] = useState(false);
  const [queueChange] = useState(() => boardChangeQueue(holdSendingBoardChange));
  const sendWaitingChanges = useStableCallback(() => {
    if (onChangeAsPageCloses !== undefined) queueChange.flush(onChangeAsPageCloses);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sends changes still queued as the page closes; on a phone, hidden is the only sure sign it may
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") sendWaitingChanges();
    };
    window.addEventListener("pagehide", sendWaitingChanges);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", sendWaitingChanges);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [sendWaitingChanges]);
  // The view left here last time, which the board reopens on when it still shows a card.
  const [remembered] = useState(() =>
    viewKey === undefined ? undefined : rememberedRoomBoardView(viewKey),
  );
  const [view, renderView] = useState<BoardView>(remembered ?? INITIAL_BOARD_VIEW);
  const unsavedView = useRef<BoardView | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  // The view as it is on screen. A wheel, pinch or drag moves the board itself and renders once
  // the movement pauses, so `view` can be a moment behind this while the board is moving.
  const liveView = useRef(view);
  const renderedView = useRef(view);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const worldOf = (surface: HTMLElement | null) =>
    surface?.querySelector<HTMLElement>("[data-board-world]") ?? null;
  const paintView = (next: BoardView) => {
    const surface = surfaceRef.current;
    const world = worldOf(surface);
    if (surface === null || world === null) return false;
    world.style.transform = boardWorldTransform(next);
    Object.assign(surface.style, boardGridPlace(next));
    return true;
  };
  const setView = useStableCallback((next: BoardView | ((current: BoardView) => BoardView)) => {
    // A movement left the board somewhere React has not rendered, which a render to the same view would not undo.
    const moved = renderedView.current !== liveView.current;
    clearTimeout(settling.current);
    settling.current = undefined;
    liveView.current = typeof next === "function" ? next(liveView.current) : next;
    if (moved) paintView(liveView.current);
    renderView(liveView.current);
  });
  // A big board takes a while to render, so a movement that stopped renders in the background.
  const settleView = useStableCallback(() => {
    settling.current = undefined;
    startTransition(() => renderView(liveView.current));
  });
  const glideView = useStableCallback((move: (current: BoardView) => BoardView) => {
    const next = move(liveView.current);
    liveView.current = next;
    if (!paintView(next)) return setView(next);
    clearTimeout(settling.current);
    settling.current = setTimeout(settleView, VIEW_SETTLE_MS);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a render begun before the board moved again writes the older view onto the board; this puts back where it is
  useLayoutEffect(() => {
    renderedView.current = view;
    if (liveView.current !== view) paintView(liveView.current);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a press or key during a movement must find the handlers rendered for where the board is now, before React hands it to them
  useEffect(() => {
    const settle = () => {
      if (renderedView.current !== liveView.current) flushSync(() => setView(liveView.current));
    };
    window.addEventListener("pointerdown", settle, true);
    window.addEventListener("keydown", settle, true);
    return () => {
      window.removeEventListener("pointerdown", settle, true);
      window.removeEventListener("keydown", settle, true);
      clearTimeout(settling.current);
    };
  }, [setView]);
  // Laid over the cards while the wheel moves the view, so cards sliding under the pointer do not
  // each fade in their hover controls.
  const wheelShieldRef = useRef<HTMLDivElement | null>(null);
  const keyFocusAt = useRef(Number.NEGATIVE_INFINITY);
  const lastKey = useRef<string | null>(null);
  const keyboardFocused = useRef<Element | null>(null);
  const glideTimer = useRef<number | null>(null);
  const fitted = useRef(false);
  // The view the board opened on, refitted as the surface settles (a sidebar folding as the board
  // opens) until the viewer moves it.
  const openedOn = useRef<BoardView | null>(null);
  // The view the board opened on when it showed only its start; a hint offers the rest until it moves.
  const [firstView, setFirstView] = useState<BoardView | null>(null);
  const canEdit = room !== null && onChange !== undefined;
  // Each board the room sends retires the edits it moved past, before any can show again.
  const settledEdits = settleBoardEdits(board, edits);
  if (settledEdits !== edits) setEdits(settledEdits);
  // A comment on a spot of a slide is drawn at that spot on the slide's card, wherever it is.
  const shown = boardWithSlideCommentSpots(resolveBoard(board, settledEdits));
  const unsent = boardEditsUnsent(board, settledEdits);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the page from reloading for a new deploy while edits here are not yet on the board
  useEffect(() => (unsent ? holdChunkReload() : undefined), [unsent]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps window key and pointer listeners while the board is mounted
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      keyFocusAt.current = performance.now();
      lastKey.current = event.key;
    };
    const pointer = () => {
      keyFocusAt.current = Number.NEGATIVE_INFINITY;
      surfaceRef.current?.removeAttribute("data-board-tabbed");
      keyboardFocused.current?.removeAttribute("data-board-keyboard-focus");
      keyboardFocused.current = null;
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", pointer, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", pointer, true);
      if (glideTimer.current !== null) window.clearTimeout(glideTimer.current);
    };
  }, []);
  const edges = shown.edges ?? [];
  const marks = boardMarks(shown);
  // The card a note held over would be handed to, and what that does.
  const [dropTarget, setDropTarget] = useState<{
    readonly on: string;
    readonly label: string;
  } | null>(null);
  // The line whose label is being written: only while it is selected alone.
  const [labelling, setLabelling] = useState<string | null>(null);
  // Where on the board the selected line was pressed, which its controls open beside.
  const [edgePress, setEdgePress] = useState<{
    readonly id: string;
    readonly at: BoardPoint;
  } | null>(null);
  // The layer above the cards, where each line draws a faint copy of itself.
  const [edgesOver, setEdgesOver] = useState<SVGGElement | null>(null);
  // The card whose own menu is open.
  const [menuOn, setMenuOn] = useState<string | null>(null);
  // The right-click menu: where it opened on screen and on the board, and the note it is for.
  const [contextMenu, setContextMenu] = useState<{
    readonly x: number;
    readonly y: number;
    readonly at: BoardPoint;
    readonly ref: string | null;
    /** The section whose empty space it opened on, by note id; its frame takes no pointer. */
    readonly section: string | undefined;
    readonly canPaste: boolean;
    readonly collisionPadding: ComponentProps<typeof BoardContextMenu>["collisionPadding"];
  } | null>(null);
  const [linking, setLinking] = useState<Linking | null>(null);
  // The Line tool: picking a card, then another, draws a line between them.
  const [lineTool, setLineTool] = useState(false);
  const linkPath = useRef<SVGPathElement | null>(null);
  const linkTarget = useRef<HTMLElement | null>(null);
  const skipLineClick = useRef(false);
  const drawnHeights = useBoardDrawnHeights(surfaceRef);
  // The card a line being drawn would land on, outlined; set on the page, not in state, so a
  // pointer moving over the board draws only the line.
  const markLinkTarget = (element: HTMLElement | null) => {
    const before = linkTarget.current;
    if (before === element) return;
    before?.style.removeProperty("outline");
    before?.style.removeProperty("outline-offset");
    linkTarget.current = element;
    element?.style.setProperty("outline", "2px solid var(--color-primary)");
    element?.style.setProperty("outline-offset", "4px");
  };
  const stopLinking = () => {
    markLinkTarget(null);
    setLinking(null);
  };
  // Where this person's last choice of line shape is kept, for the next line they draw here.
  const lineBoard = viewKey ?? shareId ?? title;
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  // The embeds this viewer clicked to show, newest last, and the one they are using now.
  const [embedsOpened, setEmbedsOpened] = useState<ReadonlyArray<string>>([]);
  const [embedInUse, setEmbedInUse] = useState<string | null>(null);
  // The pages people chose to show that this viewer asked to load, for this visit to the board.
  const [pagesShown, setPagesShown] = useState<ReadonlySet<string>>(() => new Set());
  const surfaceSize = useBoardSurfaceSize(surfaceRef);
  const selectionDocked = useSelectionDocked(surfaceSize?.width);
  const liveEmbeds = boardLiveEmbeds(
    shown.notes,
    surfaceSize === null ? null : visibleBoardRect(view, surfaceSize),
    view.zoom,
    embedsOpened,
    pagesShown,
    touchFirst(),
  );
  const liveFrames = useBoardLiveFrames(shown.notes, view, surfaceSize);
  const showEmbed = (noteId: string) => {
    setEmbedsOpened((opened) => [...opened.filter((id) => id !== noteId), noteId].slice(-8));
    setPagesShown((pages) => (pages.has(noteId) ? pages : new Set(pages).add(noteId)));
  };
  const openEmbed = (noteId: string) => {
    showEmbed(noteId);
    setEmbedInUse(noteId);
    // Too far out for its page to load, a click zooms in to the card instead.
    if (view.zoom < BOARD_EMBED_MIN_ZOOM) zoomToCard(noteRef(noteId));
  };
  // What the address typed in the toolbar adds: a link card or a pull request window.
  const [draftKind, setDraftKind] = useState<"link" | "pull-request">("link");
  const draftUrl = (text: string) =>
    draftKind === "pull-request" ? (roomPullRequestOf(text)?.url ?? null) : boardTypedUrl(text);
  type Following = { person: string; seen: boolean } | null;
  const [following, renderFollowing] = useState<Following>(null);
  // Every wheel step says to stop following. Said to React while following nobody, it would render
  // the whole board again whenever a background render is waiting, so it is said only when needed.
  const mayFollow = useRef(false);
  const setFollowing = useStableCallback(
    (next: Following | ((current: Following) => Following)) => {
      if (next === null && !mayFollow.current) return;
      mayFollow.current = next !== null;
      renderFollowing(next);
    },
  );
  const [notice, setNotice] = useState<string | null>(null);
  // Choosing Comment, then pressing the board, starts a thread there.
  const [placingComment, setPlacingComment] = useState(false);
  const [armedTool, setArmedTool] = useState<ArmedCardTool | null>(null);
  // The shape the Shape tool places, once someone picked one.
  const [armedShape, setArmedShape] = useState<RoomBoardShape>("rectangle");
  const [openComment, setOpenComment] = useState<string | null>(null);
  // A thread started here and not written yet: only this person sees it, and closing drops it.
  // `on` is the card it was dropped on, which a line from it joins once it is written.
  const [draftComment, setDraftComment] = useState<
    (BoardPoint & { readonly id: string; readonly on: string | null }) | null
  >(null);
  const [showResolved, setShowResolved] = useState(false);
  // The colour this viewer last gave a note, which their new notes take.
  const [noteColor, setNoteColor] = useLastNoteColor();
  // Cards by ref, and lines by `boardLineRef`.
  const [selection, setSelection] = useState<ReadonlySet<string>>(NO_SELECTION);
  // A line picked alone, which takes the selection; null takes only the lines out of it.
  const setSelectedEdge = (edgeId: string | null) =>
    setSelection((current) =>
      edgeId === null ? boardSelectionWithoutLines(current) : new Set([boardLineRef(edgeId)]),
    );
  // A press on a card (its ref) or on the empty board (null), to tell a click from a drag.
  const press = useRef<{
    readonly on: string | null;
    readonly x: number;
    readonly y: number;
    moved: boolean;
  } | null>(null);
  const marquee = useBoardMarquee((rect, additive) => {
    const area = boardAreaOf(surfaceRef.current);
    if (area === null) return;
    // A section is selected by its title bar, so a marquee over one picks out its cards.
    const items = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin]):not([data-board-section])",
      ) ?? []),
    ].flatMap((element) => {
      const ref = element.dataset.boardItem;
      return ref === undefined ? [] : [{ ref, rect: drawnRect(element) }];
    });
    const touched = boardItemsInRect(items, clientRectToBoard(view, area, rect));
    // Plain drag replaces the selection, as in FigJam; Shift, Ctrl or Cmd adds to it. Either
    // way it takes the lines between the cards it ends with.
    setSelection((current) =>
      boardSelectionWithLines(
        edges,
        additive ? new Set([...current, ...touched]) : new Set(touched),
      ),
    );
  });
  const sendCursor = useStableCallback((presence: BoardPresence) => onCursor?.(presence));
  const [cursor] = useState(() => cursorSender(sendCursor));
  const pointing = onCursor !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes this person's pointer, view and drag off everyone else's board when the board or its page closes
  useEffect(() => {
    const close = () => cursor.close();
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [cursor]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the room what this board shows, so others can follow it
  useEffect(() => {
    const area = boardAreaOf(surfaceRef.current);
    if (!pointing || area === null) return;
    cursor.look(boardViewportOf(view, area));
  }, [cursor, pointing, view]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a follow notice is brief: a timer takes it away
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), FOLLOW_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  // Where a pointer is on the board, measured against the surface's own place on screen.
  const pointerOnBoard = (event: { readonly clientX: number; readonly clientY: number }) => {
    const area = boardAreaOf(surfaceRef.current);
    return area === null
      ? null
      : clientToBoard(liveView.current, area, { x: event.clientX, y: event.clientY });
  };
  const trackCursor = (event: PointerEvent<HTMLElement>) => {
    const area = boardAreaOf(surfaceRef.current);
    if (!pointing || area === null) return;
    cursor.move(
      boardCursorAt(liveView.current, {
        x: event.clientX - area.left,
        y: event.clientY - area.top,
      }),
    );
  };
  const pan = dragHandlers((dx, dy) => {
    setFollowing(null);
    glideView((current) => panBoardBy(current, dx, dy));
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a wheel listener must be non-passive to stop the browser's own pinch zoom, which React's onWheel cannot be
  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;
    // A wheel gesture that is panning the board keeps panning when it passes over a card that
    // scrolls, as the browser latches a scroll to where it began.
    let pannedAt = Number.NEGATIVE_INFINITY;
    let shieldTimer: ReturnType<typeof setTimeout> | undefined;
    const shield = (shown: boolean) => {
      const element = wheelShieldRef.current;
      if (element !== null) element.hidden = !shown;
    };
    const onWheel = (event: WheelEvent) => {
      // An open comment thread scrolls itself, and is never zoomed with the board.
      if (event.target instanceof Element && event.target.closest("[data-board-overlay]")) {
        if (event.ctrlKey || event.metaKey) event.preventDefault();
        return;
      }
      const zooming = event.ctrlKey || event.metaKey;
      if (!zooming && event.timeStamp - pannedAt > 300 && scrollsInside(event)) return;
      if (!zooming) pannedAt = event.timeStamp;
      event.preventDefault();
      const area = boardAreaOf(surface);
      if (area === null) return;
      const anchor = { x: event.clientX - area.left, y: event.clientY - area.top };
      setFollowing(null);
      glideView((current) =>
        event.ctrlKey || event.metaKey
          ? zoomBoardAt(current, anchor, wheelZoomFactor(event.deltaY, event.deltaMode))
          : panBoardBy(current, -event.deltaX, -event.deltaY),
      );
      shield(true);
      clearTimeout(shieldTimer);
      shieldTimer = setTimeout(() => shield(false), 150);
    };
    surface.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      surface.removeEventListener("wheel", onWheel);
      clearTimeout(shieldTimer);
    };
  }, [glideView, setFollowing]);
  // A phone's keyboard covers the lower part of the board: the field typed in is panned into what
  // it leaves in sight, below the header and above the zoom controls and a docked selection bar.
  const keepTypingInSight = useStableCallback(() => {
    const viewport = window.visualViewport;
    const surface = surfaceRef.current;
    const area = boardAreaOf(surface);
    const field = document.activeElement;
    if (
      viewport === null ||
      area === null ||
      !(field instanceof HTMLElement) ||
      surface?.contains(field) !== true ||
      !field.matches("textarea, input") ||
      field.closest("[data-board-overlay]") !== null
    ) {
      return;
    }
    const cover = chromeCoverOf(surface);
    const bar = surface.parentElement?.querySelector("[data-selection-bar][data-selection-docked]");
    const top = Math.max(0, viewport.offsetTop - area.top, cover.top);
    const bottom = Math.min(
      area.height - cover.bottom,
      bar === null || bar === undefined ? area.height : bar.getBoundingClientRect().top - area.top,
      viewport.offsetTop + viewport.height - area.top,
    );
    if (bottom - top < 48) return;
    // The whole card where it fits, else the field.
    const card = field.closest("[data-board-item]")?.getBoundingClientRect();
    const drawn =
      card !== undefined && card.height <= bottom - top ? card : field.getBoundingClientRect();
    const rect = clientRectToBoard(view, area, {
      x: drawn.left,
      y: drawn.top,
      width: drawn.width,
      height: drawn.height,
    });
    const shifted = { ...view, y: view.y - top };
    const next = panToShow(shifted, rect, { width: area.width, height: bottom - top });
    if (next === shifted) return;
    setFollowing(null);
    setView({ ...next, y: next.y + top });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the on-screen keyboard, which only the visual viewport reports
  useEffect(() => {
    const viewport = window.visualViewport;
    if (viewport === null) return;
    viewport.addEventListener("resize", keepTypingInSight);
    return () => viewport.removeEventListener("resize", keepTypingInSight);
  }, [keepTypingInSight]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a keyboard that shrinks the page moves the docked chrome, which is only where it lands once the smaller board is laid out
  useEffect(() => {
    if (surfaceSize !== null && touchFirst()) keepTypingInSight();
  }, [keepTypingInSight, surfaceSize]);
  // The board opens showing every card, once: after that the view is the viewer's to move. A
  // board just made from a template waits for its cards, which can reach it after it opens.
  const [fitAwaits] = useState(() => (viewKey === undefined ? 0 : roomBoardFitAwaits(viewKey)));
  const fittable =
    (cards === undefined ? room !== null : cards.length + shown.notes.length > 0) &&
    shown.notes.length >= fitAwaits;
  const fitFirst = useStableCallback(() => {
    const area = boardAreaOf(surfaceRef.current);
    const refit = fitted.current && view === openedOn.current;
    if (
      (fitted.current && !refit) ||
      !fittable ||
      area === null ||
      area.width === 0 ||
      area.height === 0
    ) {
      return;
    }
    fitted.current = true;
    if (viewKey !== undefined) forgetRoomBoardFitOnOpen(viewKey);
    const rects = drawnRectsIn(surfaceRef.current);
    // Readable from the first moment: a board too big to read whole opens on its start.
    const first = firstBoardView({
      rects,
      start: boardStartRect(surfaceRef.current, shown),
      area,
      covered: chromeCoverOf(surfaceRef.current),
      margin: FIT_MARGIN,
      fromTemplate: fitAwaits > 0,
    });
    const opens =
      refit ||
      view === INITIAL_BOARD_VIEW ||
      (view === remembered && openingBoardView(view, area, rects) === null);
    setFirstView(first.whole ? null : first.view);
    if (!opens) return;
    openedOn.current = first.view;
    setView(first.view);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the first view is measured from the cards and the surface as the browser laid them out
  useLayoutEffect(fitFirst, [fitFirst, fittable, surfaceSize]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the view in this device's storage, written once it settles
  useEffect(() => {
    if (viewKey === undefined || !fitted.current) return;
    unsavedView.current = view;
    const timer = setTimeout(() => {
      unsavedView.current = null;
      rememberRoomBoardView(viewKey, view);
    }, VIEW_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [view, viewKey]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a view still settling when the board closes is kept too
  useEffect(
    () => () => {
      if (viewKey !== undefined && unsavedView.current !== null) {
        rememberRoomBoardView(viewKey, unsavedView.current);
      }
    },
    [viewKey],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the browser scrolls a box that hides its overflow to bring a focused element into view, which no React event reports
  useEffect(() => {
    // Focus on a card far out on the board would scroll a clipped box around it, moving the
    // whole board on screen. Such a box is never scrolled on purpose: put it back.
    const unscroll = (event: Event) => {
      const box = event.target;
      const surface = surfaceRef.current;
      if (!(box instanceof Element) || surface === null || !box.contains(surface)) return;
      if (box.scrollTop === 0 && box.scrollLeft === 0) return;
      if (!/hidden|clip/.test(getComputedStyle(box).overflow)) return;
      box.scrollTop = 0;
      box.scrollLeft = 0;
    };
    document.addEventListener("scroll", unscroll, true);
    return () => document.removeEventListener("scroll", unscroll, true);
  }, []);
  const headerRef = useRef<HTMLElement | null>(null);
  // How far the header floats into the canvas, which the selected line's controls keep below.
  const [headerHeight, setHeaderHeight] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the rail starts below the header as drawn, which a narrow board wraps onto more rows
  useEffect(() => {
    const header = headerRef.current;
    const room = header?.parentElement?.parentElement;
    if (header === null || room === null || room === undefined) return;
    return observeResize(header, () => {
      room.style.setProperty("--board-header-height", `${header.offsetHeight}px`);
      setHeaderHeight(header.offsetHeight);
    });
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the board's on-screen size, which a conversation opening beside it shrinks
  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;
    let last = boardAreaOf(surface) ?? { width: 0, height: 0 };
    return observeResize(surface, () => {
      // Laid out under the Plan at another size, the board keeps the view it was left at, and
      // comes back to it at the size it had.
      if (surface.inert) return;
      fitFirst();
      const size = boardAreaOf(surface);
      if (size === null) return;
      const shrank = size.width < last.width || size.height < last.height;
      last = size;
      const bounds = boardBounds(drawnRectsIn(surface));
      if (!shrank || bounds === null) return;
      // Cards that all fit in what is left stay in view; more than that is the Fit button's.
      setView((current) =>
        bounds.width * current.zoom <= size.width - 48 &&
        bounds.height * current.zoom <= size.height - 48
          ? panToShow(current, bounds, size)
          : current,
      );
    });
  }, [fitFirst, setView]);

  const guests = room?.guests ?? [];
  const people: BoardPeople = {
    guests: boardPeopleOf(guests, room?.board, formerPeople),
    viewer,
    ownerName,
  };
  // Box turns whose reply a restore set aside, as this person's to hear about.
  const setAsideTurns = new Set(
    shown.notes.flatMap(({ replySetAside: aside }) =>
      aside !== undefined && isOwnReplySetAside(aside, viewer)
        ? [`${aside.guestId ?? ""}\n${aside.turnId}`]
        : [],
    ),
  );
  const holds = roomBoardHolds(cloud);
  // A cloud board has no owner to wait on, so nobody gets a card of their own there.
  const guestCards = cards === undefined && holds.room ? guests : [];
  const agents =
    cards === undefined && holds.agents ? boardAgents(guests, room?.turns ?? [], running) : [];
  const canGive = onGiveNote !== undefined && agents.some(({ guest }) => guest.id === viewer);
  const cardIds = cards?.map((card) => card.id) ?? [
    ...(holds.room ? [ROOM_BOARD_THREAD_CARD] : []),
    ...guestCards.map(guestCardId),
    ...agents.map(({ guest }) => agentCardId(guest)),
  ];
  // Cards the board will add on its own grid: each guest's agent once it runs, and whoever joins
  // next with theirs. New cards keep clear of their slots.
  const upcomingCardIds =
    cards === undefined && holds.agents
      ? [
          ...guestCards
            .filter((guest) => !agents.some((agent) => agent.guest.id === guest.id))
            .map(agentCardId),
          ...(holds.room ? [NEXT_GUEST_CARD] : []),
          NEXT_AGENT_CARD,
        ]
      : [];
  const positions = placeBoardCards(cardIds, shown.positions, undefined, shown.sizes);
  const sizes = shown.sizes ?? {};
  // What someone else took off the board leaves the selection.
  const selectedItems = boardSelectionItems(shown, positions, selection);
  const selected: ReadonlySet<string> = new Set(
    selectedItems.map(({ target }) => boardEditKey(target)),
  );
  const selectedLines = boardSelectedLines(edges, selection);
  // A line selected alone shows its own controls.
  const selectedEdge =
    selected.size === 0 && selectedLines.size === 1 ? ([...selectedLines][0] ?? null) : null;
  const labellingEdge = labelling !== null && labelling === selectedEdge ? labelling : null;
  // On a narrow board the selection's bar docks along the bottom, where the minimap would be.
  const dockedSelection = selectionDocked && selected.size > 0;
  const removal = boardSelectionRemoval(shown, selected, viewer);
  const { ref: linesRef, ...lineHover } = useBoardLineFocus(selected, selectedLines, edges.length);
  const inGroup = (target: BoardTarget) => selected.size > 1 && selected.has(boardEditKey(target));
  const commentNotes = shown.notes.filter((note) => note.kind === "comment");
  const resolvedComments = commentNotes.filter((note) => note.resolved === true).length;
  // Resolved threads are hidden until someone asks for them; an open one stays while it is open.
  // A thread on a deleted slide waits off the board, to come back with the slide on an undo.
  const hiddenComment = (note: RoomBoardNote) =>
    note.kind === "comment" &&
    ((note.resolved === true && !showResolved && note.id !== openComment) ||
      (note.anchor !== undefined && roomBoardSlideKeptForUndo(shown, note.anchor.slide)));
  // A pin on a slide follows the slide. One whose slide can no longer come back is moved by hand.
  const shownIds = new Set(shown.notes.map((note) => note.id));
  const pinFree = (note: RoomBoardNote) =>
    note.anchor === undefined || !shownIds.has(note.anchor.slide);
  const draftNote: RoomBoardNote | null =
    draftComment === null
      ? null
      : {
          id: draftComment.id,
          x: draftComment.x,
          y: draftComment.y,
          text: "",
          kind: "comment",
          ...(viewer === null ? {} : { guestId: viewer }),
        };
  const openNote =
    openComment === null
      ? null
      : draftNote?.id === openComment
        ? draftNote
        : (commentNotes.find((note) => note.id === openComment) ?? null);
  const unread = useCommentUnread(shareId, openNote === draftNote ? null : openNote, viewer);
  const catchUp = useBoardCatchUp(viewKey ?? shareId, board, viewer, people);
  const catchUpLabels = new Map(
    catchUp.changes.map(({ note }) => [
      note.id,
      `${boardPersonName(people, note.changed?.guestId)} added or changed this since you were here`,
    ]),
  );
  const pinScale = boardPinScale(view.zoom);
  const boxes = new Map<string, BoardBox>([
    ...Object.entries(positions).map(
      ([id, at]) =>
        [cardRef(id), boardCardBox(at, sizes[id], drawnHeights.get(cardRef(id)))] as const,
    ),
    ...shown.notes
      .filter((note) => !hiddenComment(note))
      .map(
        (note) =>
          [
            noteRef(note.id),
            boardNoteBox(note, view.zoom, drawnHeights.get(noteRef(note.id))),
          ] as const,
      ),
  ]);
  const threadBoxes =
    cards === undefined && holds.agents ? boardThreadBoxes(shown, MAIN_BOX_TITLE, holds.room) : [];
  // Where an agent is working: the cards its turn just added or changed, in its box's colour.
  const agentWork = useBoardAgentWork(room === null ? null : (shown.agentTurns ?? NO_AGENT_TURNS));
  // With agents at work shown, their cursors and the cards' own animations say who changed what.
  const [agentsAtWork, toggleAgentsAtWork] = useAgentsAtWork();
  const agentActivity = useAgentActivity({
    board: room === null || cards !== undefined ? null : shown,
    boxes: threadBoxes,
    people,
    guests,
    enabled: agentsAtWork,
  });
  const agentWorkOf = (noteId: string) => {
    const work = agentWork.get(noteId);
    if (work === undefined) return undefined;
    const box = threadBoxes.find((candidate) => candidate.id === work.boxId);
    return {
      name: boardAgentWorkLabel(box, people),
      color: boardCursorColor(guests, box?.guestId),
      stamp: work.stamp,
    };
  };
  // Which of a box's several artifacts this person's next reply rewrites, by box, until they leave.
  const [replyCards, setReplyCards] = useState(readReplyCards);
  const contexts = new Map(
    threadBoxes.map((box) => [
      box.id,
      boardPromptContext(shown, people, messages, box.id, replyCards[box.id]),
    ]),
  );
  // Said on a card only where the viewer's own box has several to choose from.
  const replyTargets = new Set(
    threadBoxes.flatMap((box) => {
      const context = contexts.get(box.id);
      return context !== undefined &&
        context.artifact !== null &&
        context.artifacts.length > 1 &&
        onPromptBox !== undefined &&
        canPromptBoardBox(box, viewer)
        ? [context.artifact.id]
        : [];
    }),
  );
  const contextEdges = new Set([...contexts.values()].flatMap((context) => [...context.edgeIds]));
  // A line into several boxes reads as the most a card does along it: pinned, then going, then sent.
  const pinnedEdges = new Set<string>();
  const goingEdges = new Set<string>();
  for (const context of contexts.values()) {
    for (const [id, status] of context.edgeStatus) {
      if (status === "pinned") pinnedEdges.add(id);
      else if (status !== "sent") goingEdges.add(id);
    }
  }
  // A box's line to the code window that shows its changes fills it, as one to its artifact does.
  const artifactEdges = new Set([
    ...[...contexts.values()].flatMap((context) => context.artifactEdgeIds),
    ...(cards === undefined ? boardCodeEdgeIds(shown) : []),
  ]);
  const edgeRole = (id: string): EdgeRole =>
    pinnedEdges.has(id)
      ? "pinned"
      : goingEdges.has(id)
        ? "context"
        : contextEdges.has(id)
          ? "sent"
          : artifactEdges.has(id)
            ? "artifact"
            : "plain";
  // Where each connected card stands with the agents its lines reach.
  const noteStatuses = boardNoteAgentStatuses(contexts);
  // A box's connected notes, or with `into` only those on that artifact.
  const connectedNotes = (boxIds: ReadonlyArray<string>, into?: string) =>
    boxIds.flatMap((boxId) =>
      boardConnectedNotes(shown, noteStatuses, contexts.get(boxId)?.cards ?? [], into),
    );
  // Said on plain notes, marks among them: a task has its own status, a window its own bar.
  const noteStatusOf = (note: RoomBoardNote) =>
    note.kind === undefined ? noteStatuses.get(noteRef(note.id)) : undefined;
  // The notes with a line into an artifact, a view's being those of the artifact it shows.
  const artifactNotes = (note: RoomBoardNote) => {
    const source = roomArtifactSource(shown, note.id) ?? note;
    return connectedNotes(
      threadBoxes
        .filter((box) => contexts.get(box.id)?.artifact?.id === source.id)
        .map((box) => box.id),
      noteRef(source.id),
    );
  };
  // Only arms the card for the next prompt someone sends themselves; nothing is sent here.
  const resendCard = (card: BoardPromptCard) => {
    if (onChange === undefined) return;
    for (const change of boardResendChanges(shown, card)) {
      void queueChange(
        boardChangeQueueKey(shown, { kind: "edge", id: change.edgeId }, null),
        (retry) => onChange(change, retry),
        change,
      );
    }
  };
  // Pinning takes one of the card's lines; unpinning clears every pinned one.
  const pinPromptCard = (card: BoardPromptCard, pinned: boolean) => {
    if (onChange === undefined) return;
    const lines = (shown.edges ?? []).filter(
      (edge) => card.edgeIds?.includes(edge.id) === true && (edge.pinned === true) !== pinned,
    );
    for (const edge of pinned ? lines.slice(0, 1) : lines) {
      const change: RoomBoardChange = { type: "edge.pin", edgeId: edge.id, pinned };
      void queueChange(
        boardChangeQueueKey(shown, { kind: "edge", id: edge.id }, null),
        (retry) => onChange(change, retry),
        change,
      );
    }
  };
  // On a cloud board a box runs only on its person's machine: theirs is away while they are not on
  // the board, and the viewer's own until they bring their agent. A viewer cannot prompt anyway.
  const boxOffline = (box: Pick<BoardThreadBox, "guestId">) =>
    !viewOnly &&
    cloud !== undefined &&
    box.guestId !== undefined &&
    (box.guestId === viewer
      ? bringAgent !== undefined
      : !online.some((id) => id === box.guestId) &&
        !running.some((agent) => agent.guestId === box.guestId));
  // Why a box cannot run now, in the words of whoever looks at it: their own is theirs to fix.
  const boxOfflineNote = (box: Pick<BoardThreadBox, "guestId">) =>
    !boxOffline(box)
      ? undefined
      : box.guestId !== viewer
        ? "Offline"
        : ownAgentAway
          ? "Your computer is not connected"
          : "Your agent is not here";
  const boxName = (boxId: string) =>
    boardBoxName(
      threadBoxes.find((box) => box.id === boxId) ?? { id: boxId, guestId: undefined, title: "" },
      people,
    );
  const restoreOf = (note: RoomBoardNote) =>
    onChange === undefined ||
    !canEdit ||
    note.artifact?.previous === undefined ||
    !canRestoreRoomArtifact(note, viewer)
      ? undefined
      : () =>
          queueChange(noteRef(note.id), () =>
            onChange({ type: "artifact.restore", noteId: note.id }),
          );
  // The last restore of a deck that put this slide back, as this page has the board.
  const slideRestoreOf = (id: string) => {
    const note = shown.notes.find((candidate) => candidate.id === id);
    const source = roomArtifactSource(shown, id);
    return Math.max(note?.restored?.n ?? 0, source?.restored?.n ?? 0);
  };
  // `against`: the slide's restore the page was made from, by default the one the board shows.
  const writeOf = (note: RoomBoardNote) =>
    onChange === undefined || !canEdit || note.kind !== "artifact"
      ? undefined
      : (body: string, against = slideRestoreOf(note.id), restored?: () => void) => {
          const change: RoomBoardChange = {
            type: "artifact.write",
            noteId: note.id,
            body,
            ...(against === 0 ? {} : { against }),
          };
          return queueChange(
            noteRef(note.id),
            (retry) => onChange(change, retry, restored),
            change,
          );
        };
  // A view that takes what it shows as its own and stops following, so two versions sit side by
  // side. One of an artifact still empty only stops following.
  const keepOf = (view: RoomBoardNote, source: RoomBoardNote | undefined) =>
    onChange === undefined || !canEdit || view.viewOf === undefined
      ? undefined
      : {
          label: source?.artifact === undefined ? "Stop following" : "Keep this version",
          run: () => {
            const change: RoomBoardChange = {
              type: "artifact.copy",
              noteId: view.id,
              fromNoteId: source?.id ?? view.id,
            };
            return queueChange(noteRef(view.id), (retry) => onChange(change, retry), change);
          },
        };
  const liveStore = use(RoomLiveContext);
  // What a drag moves on the page, by edit key: the element and where it was drawn as the drag
  // began, found on its first step after that.
  const framed = useRef(new Map<string, { el: HTMLElement; x: number; y: number } | null>());
  // Elements a landed drag moved, put back once the board renders them where they landed.
  const landedFrames = useRef<Array<HTMLElement>>([]);
  // Something is being dragged, resized or nudged.
  const [moving, setMoving] = useState(false);
  // This person's own drag or resize: what it moves from where, how far the pointer went in board
  // pixels, and what it snaps to (gathered once as it starts; null when it does not snap).
  const gesture = useRef<{
    readonly key: string;
    readonly items: ReadonlyArray<BoardSelected>;
    readonly box: BoardRect | null;
    readonly targets: BoardSnapTargets | null;
    dx: number;
    dy: number;
  } | null>(null);
  const [snapStore] = useState(createBoardSnapStore);
  // Ctrl or Cmd held as the pointer moves: this drag goes where it is put, as in FigJam.
  const snapOff = useRef(false);
  const endSnap = () => {
    gesture.current = null;
    snapStore.set(NO_SNAP_DRAWN);
  };
  const paintFrames = () => {
    const rects = new Map<string, BoardOwnRect>();
    const put = (ref: string, rect: BoardOwnRect) => rects.set(ref, { ...rects.get(ref), ...rect });
    for (const [key, drawn] of framed.current) {
      const value = held.current.get(key);
      if (value === undefined || value === null) continue;
      if ("w" in value) {
        put(cardRef(key.slice(key.indexOf(":") + 1)), { w: value.w, h: value.h });
        continue;
      }
      if (!("x" in value)) continue;
      const was = gestureFrom.current.get(key);
      const sized =
        "size" in value &&
        value.size !== undefined &&
        (was === null ||
          was === undefined ||
          !("size" in was) ||
          was.size?.w !== value.size.w ||
          was.size?.h !== value.size.h);
      put(key, {
        x: value.x,
        y: value.y,
        ...(sized && "size" in value && value.size !== undefined
          ? { w: value.size.w, h: value.size.h }
          : {}),
      });
      let at = drawn;
      if (at === null) {
        const el =
          surfaceRef.current?.querySelector<HTMLElement>(
            `[data-board-item="${CSS.escape(key)}"]`,
          ) ?? null;
        if (el === null) continue;
        at = { el, x: el.offsetLeft, y: el.offsetTop };
        framed.current.set(key, at);
      }
      at.el.style.setProperty("translate", `${value.x - at.x}px ${value.y - at.y}px`);
    }
    liveStore.setOwnDrags(rects);
  };
  const letFrameGo = (key: string) => {
    const drawn = framed.current.get(key);
    if (drawn === undefined) return;
    framed.current.delete(key);
    if (drawn !== null) landedFrames.current.push(drawn.el);
    if (framed.current.size === 0) setMoving(false);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a landed drag's cards are moved back on the page in the same paint the board draws them where they landed
  useLayoutEffect(() => {
    if (landedFrames.current.length === 0) return;
    for (const el of landedFrames.current) el.style.removeProperty("translate");
    landedFrames.current = [];
    paintFrames();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the live store outlives this board; a drag it closes on would hold the lines on its cards in place there
  useEffect(() => () => liveStore.setOwnDrags(new Map()), [liveStore]);
  // Text being typed is also saved when typing pauses, so a tab closed mid-note keeps it. Those
  // saves are not history: the blur that ends the writing is its one undo step.
  // `pause` fires once typing pauses, `cap` a few seconds after the first unsaved key.
  const typingSaves = useRef(
    new Map<
      string,
      {
        pause: ReturnType<typeof setTimeout> | null;
        cap: ReturnType<typeof setTimeout> | null;
        saved: boolean;
      }
    >(),
  );
  // The text this person's typing in a note goes over: what the note said as they began, then
  // what their last save of it said. A cloud board refuses a save over text changed since.
  const typedOver = useRef(new Map<string, string>());
  const [refusedText, setRefusedText] = useState(NO_REFUSED_TEXT);
  const unsavedText = (also?: string) =>
    new Set([
      ...[...refusedText].flatMap(([key, refused]) => (refused.typing ? [key] : [])),
      ...(also === undefined ? [] : [also]),
    ]);
  const dragItems = () => boardDragItems(held.current, gestureFrom.current, unsavedText());
  // What they typed stays theirs, kept from everyone else's view, until they keep it or take
  // the other person's.
  const refuseText = useStableCallback((target: BoardTarget, fallback: string) => {
    const key = boardEditKey(target);
    const now = held.current.get(key);
    const typing = now !== undefined && now !== null && "text" in now;
    const refused: RefusedText = {
      mine: typing ? now.text : fallback,
      by: liveStore.drag(key)?.name ?? refusedText.get(key)?.by ?? null,
      typing,
    };
    setRefusedText((current) => new Map(current).set(key, refused));
    if (pointing && typing) {
      cursor.drag(boardDragItems(held.current, gestureFrom.current, unsavedText(key)));
    }
  });
  const clearTypingTimers = (pending: {
    pause: ReturnType<typeof setTimeout> | null;
    cap: ReturnType<typeof setTimeout> | null;
  }) => {
    if (pending.pause !== null) clearTimeout(pending.pause);
    if (pending.cap !== null) clearTimeout(pending.cap);
    pending.pause = null;
    pending.cap = null;
  };
  /** Stops saving this text as it is typed; true when some of it already reached the room. */
  const stopSavingTyping = (key: string) => {
    const pending = typingSaves.current.get(key);
    if (pending === undefined) return false;
    clearTypingTimers(pending);
    typingSaves.current.delete(key);
    return pending.saved;
  };
  const saveTyping = useStableCallback((target: BoardTarget) => {
    const key = boardEditKey(target);
    const pending = typingSaves.current.get(key);
    const value = held.current.get(key);
    if (pending === undefined || onChange === undefined) return;
    clearTypingTimers(pending);
    if (value === undefined || value === null || !("text" in value)) return;
    if (settledEdits[key] === undefined || refusedText.get(key)?.typing === true) return;
    pending.saved = true;
    const saved = settleBoardValue(value);
    const over = typedOver.current.get(key);
    typedOver.current.set(key, saved.text);
    const change = boardNoteChange(target, saved, gestureFrom.current.get(key), over);
    setEdits((current) => boardEditSent(current, target, saved));
    void queueChange(
      key,
      (retry) => onChange(change, retry, () => refuseText(target, saved.text)),
      change,
    );
  });
  const scheduleTypingSave = (target: BoardTarget, value: RoomBoardNote) => {
    // A comment posts when it is sent, never half-written.
    if (value.kind === "comment") return;
    const key = boardEditKey(target);
    if (refusedText.get(key)?.typing === true) return;
    const pending = typingSaves.current.get(key) ?? { pause: null, cap: null, saved: false };
    if (pending.pause !== null) clearTimeout(pending.pause);
    pending.pause = setTimeout(() => saveTyping(target), TYPING_SAVE_MS);
    // Steady typing still saves every few seconds. Not `??=`: the React Compiler skips this
    // whole component when it meets one.
    if (pending.cap === null) {
      pending.cap = setTimeout(() => saveTyping(target), TYPING_SAVE_MAX_MS);
    }
    typingSaves.current.set(key, pending);
  };
  const slideContentRestorable = (note: RoomBoardNote) =>
    note.artifact?.body !== undefined &&
    (isBoardSlide(note.artifact.body) || pastedPages.current.has(note.id));
  const noteRestorable = (note: RoomBoardNote) =>
    boardNoteRestorable(note) || slideContentRestorable(note);
  // `after` names the queue a change waits in: a line to a new card goes once the card is there.
  const send = (
    target: BoardTarget,
    value: BoardValue,
    after?: string | ReadonlyArray<string>,
    onRefused?: () => void,
  ) => {
    if (onChange === undefined) return;
    if (
      target.kind === "note" &&
      boardMovesLockedSection(
        shown.notes.find((note) => note.id === target.id),
        value,
      )
    ) {
      toastManager.add({
        type: "info",
        title: "This section is locked",
        description: "Unlock it from its menu to move, resize or delete it.",
      });
      return;
    }
    const key = boardEditKey(target);
    stopSavingTyping(key);
    held.current.delete(key);
    letFrameGo(key);
    const over = typedOver.current.get(key);
    typedOver.current.delete(key);
    const before = boardStepBefore(gestureFrom.current, shown, target);
    gestureFrom.current.delete(key);
    // A deleted card comes back with what a change can send again; `removeNotes` takes its lines
    // off first so the same undo draws them again.
    const undoable =
      !(
        target.kind === "note" &&
        value === null &&
        (before === null || !("text" in before) || !noteRestorable(before))
      ) && !(value !== null && "kind" in value && value.kind === "comment");
    if (undoable && !unrecorded.current) remember({ target, before, after: value });
    const queue = after ?? boardChangeQueueKey(shown, target, value);
    setEdits((current) =>
      putBoardEdit(board, current, target, value, false, boardNoteWordsOnly(before, value)),
    );
    const change = boardNoteChange(target, value, before, over);
    // The guide ticks for what this person does, not for what the board does on the way to
    // something else, as an ask's lines, or replays from history.
    const guideStep = unrecorded.current ? null : boardGuideStepOfChange(change, before === null);
    let changedUnder = false;
    const sent = (retry: () => boolean) =>
      onChange(change, retry, () => {
        changedUnder = true;
      });
    const settle = (taken: boolean) => {
      if (taken) {
        if (guideStep !== null) markBoardGuideStep(guideStep);
        return;
      }
      setEdits((current) => dropBoardEdit(current, target, value));
      if (changedUnder && value !== null && "text" in value) {
        if (value.text !== over) refuseText(target, value.text);
        return;
      }
      onRefused?.();
      const outgrows = boardChangeOutgrowsOlderHosts(change);
      if (outgrows !== null) {
        toastManager.add({
          type: "info",
          title:
            outgrows === "size"
              ? "That card cannot be made bigger"
              : outgrows === "label"
                ? "That line cannot have a label yet"
                : `This board can hold ${ROOM_BOARD_LEGACY_NOTE_MAX_LENGTH} characters a card for now`,
          description:
            "The computer keeping this board has an older version of Tinkjam. Update it there, then try again.",
        });
      } else if (boardChangeOutgrowsOlderPageCap(shown, change)) {
        toastManager.add({
          type: "info",
          title: `This board can hold ${ROOM_BOARD_LEGACY_MAX_ARTIFACTS} pages for now`,
          description: "It can hold more once its owner updates Tinkjam Sync.",
        });
      }
    };
    // A cloud board takes the moves of one gesture as one change, as its host counts changes.
    const move = cloud === undefined ? undefined : boardNoteMoveOf(change);
    if (move !== undefined) {
      if (heldMoves.current === null) {
        heldMoves.current = [];
        queueMicrotask(sendMoves);
      }
      heldMoves.current.push({ queue, change, move, settle });
      return;
    }
    sendMoves();
    void queueChange(queue, sent, change).then(settle);
  };
  // The moves `send` holds until the gesture or undo that made them has sent them all.
  const heldMoves = useRef<Array<{
    readonly queue: string | ReadonlyArray<string>;
    readonly change: RoomBoardChange;
    readonly move: BoardNoteMove;
    readonly settle: (taken: boolean) => void;
  }> | null>(null);
  const sendMoves = () => {
    const batch = heldMoves.current;
    heldMoves.current = null;
    if (batch === null || onChange === undefined) return;
    for (const part of boardMovesTogether(batch)) {
      const queues = part.items.flatMap((item) => item.queue);
      void queueChange(queues, (retry) => onChange(part.change, retry), part.change).then(
        (taken) => {
          for (const item of part.items) item.settle(taken);
        },
      );
    }
  };
  // A drag, nudge or resize (`frame`) renders the board once as it starts; after that each step
  // moves the cards on the page and tells the lines on them, and the board renders as it lands.
  const hold = (target: BoardTarget, value: NonNullable<BoardValue>, frame = false) => {
    const key = boardEditKey(target);
    const first = !held.current.has(key);
    if (first) gestureFrom.current.set(key, boardValueOf(shown, target));
    held.current.set(key, value);
    if (frame && !first && framed.current.has(key)) return paintFrames();
    if (frame) {
      framed.current.set(key, null);
      setMoving(true);
    }
    // Typing shows the rest of the note as the room has it, moved or recoloured meanwhile.
    const wordsOnly = boardNoteWordsOnly(gestureFrom.current.get(key), value);
    setEdits((current) => putBoardEdit(board, current, target, value, true, wordsOnly));
  };
  const recordBatch = (item: NonNullable<typeof batch.current>) => {
    if (batch.current !== item) return;
    batch.current = null;
    setHistory((current) => ({ undo: boardHistoryRemember(current.undo, item), redo: [] }));
  };
  // Everything sent in one go, as a drag of several cards, is one entry to take back.
  const remember = (step: BoardStep) => {
    if (batch.current === null) {
      const mark = marking.current;
      const steps: Array<BoardStep> = [];
      const item = {
        steps,
        seen: boardAgentTurnsSeen(shown),
        ...(mark === null ? {} : { mark }),
      };
      batch.current = item;
      queueMicrotask(() => recordBatch(item));
    }
    batch.current.steps.push(step);
  };
  // Everything one agent turn did, taken back or done again in one change.
  const undoAgentTurn = (turn: RoomBoardAgentTurn, undone: boolean): boolean => {
    if (onChange === undefined) return false;
    const torn = boardAgentTurnTorn(shown, turn, undone, viewer, maxCards);
    if (torn !== undefined) {
      toastManager.add({
        type: "info",
        title: undone ? "Did not undo the agent's work" : "Did not redo the agent's work",
        description: torn,
      });
      return false;
    }
    const outcome = roomBoardAfterAgentTurn(
      shown,
      ANY_CARD,
      turn,
      undone,
      viewer,
      turn.at,
      maxCards,
    );
    const left = outcome.left;
    const lines = boardAgentTurnLinesLine(outcome);
    void queueChange(`agent-turn:${turn.id}`, () =>
      onChange({ type: "agent-turn.undo", turnId: turn.id, undone }),
    );
    if (left.length > 0) {
      toastManager.add({
        type: "info",
        title: left.length === 1 ? "Left 1 card as it is" : `Left ${left.length} cards as they are`,
        description: "Someone changed them after the agent did.",
      });
    }
    if (lines !== undefined) {
      toastManager.add({
        type: "info",
        title: "Some lines came back differently",
        description: lines,
      });
    }
    return true;
  };
  /** Undo or Redo for one agent turn, absent for whoever may not take it back or never could. */
  const agentTurnUndo = (turn: RoomBoardAgentTurn) =>
    canEdit &&
    onChange !== undefined &&
    canUndoRoomAgentTurn(turn, viewer) &&
    (turn.undone !== true || roomBoardAgentTurnRedoable(shown, turn))
      ? (undone: boolean) => undoAgentTurn(turn, undone)
      : undefined;
  // A link card's title read from its source, once it arrives: only while nobody named it.
  const nameLink = useStableCallback((id: string, title: string) => {
    const note = shown.notes.find((candidate) => candidate.id === id);
    if (
      note?.kind !== "link" ||
      note.text !== "" ||
      held.current.has(boardEditKey({ kind: "note", id }))
    ) {
      return;
    }
    send({ kind: "note", id }, settleBoardValue({ ...note, text: title }));
  });
  // The room hears of a drag or a draft once, when it ends.
  const letGo = (target: BoardTarget, after?: string) => {
    const key = boardEditKey(target);
    const value = held.current.get(key);
    if (value === undefined) return;
    // Someone else deleted the note held here (see `settleBoardEdits`): it is not put back.
    if (settledEdits[key] === undefined) {
      stopSavingTyping(key);
      held.current.delete(key);
      gestureFrom.current.delete(key);
      typedOver.current.delete(key);
      letFrameGo(key);
      return;
    }
    // Text the room refused is not sent again: the note shows what it says, and they choose.
    const refused = refusedText.get(key);
    if (refused?.typing === true && value !== null && "text" in value) {
      setRefusedText((current) =>
        new Map(current).set(key, { ...refused, mine: value.text, typing: false }),
      );
      stopSavingTyping(key);
      held.current.delete(key);
      gestureFrom.current.delete(key);
      typedOver.current.delete(key);
      letFrameGo(key);
      setEdits((current) => dropHeldBoardEdits(current, new Set([key])));
      return;
    }
    send(target, settleBoardValue(value), after);
  };
  // What a note whose text the room refused says about it, until the note says what they wrote.
  const refusedOf = (note: RoomBoardNote) => {
    const key = boardEditKey({ kind: "note", id: note.id });
    const refused = refusedText.get(key);
    if (refused === undefined || (!refused.typing && refused.mine === note.text)) return undefined;
    return {
      by: refused.by,
      mine: refused.typing ? null : refused.mine,
      onKeep: () => keepRefusedText(note),
      onDrop: () => forgetRefusedText(key),
    };
  };
  const forgetRefusedText = (key: string) =>
    setRefusedText((current) => {
      const next = new Map(current);
      next.delete(key);
      return next;
    });
  // Over whatever the note says now, which goes back with Undo.
  const keepRefusedText = (note: RoomBoardNote) => {
    const target = { kind: "note", id: note.id } as const;
    const key = boardEditKey(target);
    const refused = refusedText.get(key);
    if (refused === undefined) return;
    forgetRefusedText(key);
    typedOver.current.set(key, note.text);
    send(target, settleBoardValue({ ...note, text: refused.mine }));
  };
  // Typed text goes to the room when its field blurs, but a phone leaving the board, or hiding
  // the page, unmounts or freezes the field without one: send what is typed then too.
  const sendTyping = useStableCallback(() => {
    for (const value of held.current.values()) {
      if ("text" in value) letGo({ kind: "note", id: value.id });
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sends typed text when the page is hidden or the board unmounts, which no React event reports
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") sendTyping();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", sendTyping);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", sendTyping);
      sendTyping();
    };
  }, [sendTyping]);
  // Everyone else sees a drag as it goes, with this person's pointer, and where it landed.
  const sendDrag = () => {
    if (pointing) cursor.drag(dragItems());
  };
  const release = (go: () => void) => {
    const dragged = dragItems();
    endSnap();
    go();
    if (!pointing || dragged.length === 0) return;
    const still = dragItems();
    if (still.length > 0) cursor.drag(still);
    else cursor.land(dragged);
  };
  // A selection dragged together lands together: one change for each card in it.
  const dropItem = (target: BoardTarget) =>
    release(() => {
      const group = inGroup(target)
        ? withSectionCards(selectedItems)
        : carried.current.get(boardEditKey(target));
      carried.current.clear();
      if (group === undefined) return letGo(target);
      for (const item of group) letGo(item.target);
    });
  // A section dragged on its own carries what sits over it when the drag starts.
  const carried = useRef(new Map<string, ReadonlyArray<BoardSelected>>());
  // The copies an Alt-drag carries, and how far it has gone in board pixels, until it lands.
  const altCopies = useRef<{
    readonly notes: ReadonlyArray<RoomBoardNote>;
    readonly box: BoardRect | null;
    readonly targets: BoardSnapTargets | null;
    dx: number;
    dy: number;
  } | null>(null);
  // Escape mid-gesture: everything held goes back where it was, nothing is sent, and everyone
  // else's view of the drag ends now rather than landing.
  const cancelGesture = () => {
    const keys = new Set(held.current.keys());
    altCopies.current = null;
    endSnap();
    held.current.clear();
    gestureFrom.current.clear();
    for (const key of keys) letFrameGo(key);
    carried.current.clear();
    press.current = null;
    setEdits((current) => dropHeldBoardEdits(current, keys));
    setDropTarget(null);
    stopLinking();
    marquee.cancel();
    if (pointing) cursor.drag([]);
  };
  useBoardPinch(surfaceRef, {
    view: useStableCallback(() => liveView.current),
    onStart: useStableCallback(() => {
      if (dropHeldPointer()) cancelGesture();
      else marquee.cancel();
      press.current = null;
      setFollowing(null);
    }),
    onView: useStableCallback((next: BoardView) => glideView(() => next)),
  });
  const sectionGroup = (target: BoardTarget): ReadonlyArray<BoardSelected> | null => {
    const key = boardEditKey(target);
    const known = carried.current.get(key);
    if (known !== undefined) return known;
    const section =
      target.kind === "note" ? shown.notes.find((note) => note.id === target.id) : undefined;
    const element = drawnItem(key);
    if (section?.section !== true || element === null) return null;
    const items = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin])",
      ) ?? []),
    ].map((item) => ({ ref: item.dataset.boardItem ?? "", rect: drawnRect(item) }));
    const group = boardSelectionItems(shown, positions, [
      key,
      ...boardItemsCentredIn(items, drawnRect(element), key),
    ]);
    carried.current.set(key, group);
    return group;
  };
  const isSectionRef = (ref: string) =>
    shown.notes.some((note) => note.section === true && noteRef(note.id) === ref);
  // A selection moved together takes what sits over each section in it, once.
  const withSectionCards = (items: ReadonlyArray<BoardSelected>): ReadonlyArray<BoardSelected> => {
    const all = new Map(items.map((item) => [boardEditKey(item.target), item]));
    for (const { target } of items) {
      for (const item of sectionGroup(target) ?? []) {
        const key = boardEditKey(item.target);
        if (!all.has(key)) all.set(key, item);
      }
    }
    return [...all.values()];
  };
  const groupOf = (target: BoardTarget) =>
    inGroup(target) ? withSectionCards(selectedItems) : sectionGroup(target);
  // What a gesture snaps to: the cards in sight, less what it moves and what others drag now.
  const snapTargetsFor = (moving: ReadonlySet<string>, box: BoardRect | null) => {
    const surface = surfaceRef.current;
    const area = boardAreaOf(surface);
    if (box === null || surface === null || area === null) return null;
    const items = [
      ...surface.querySelectorAll<HTMLElement>("[data-board-item]:not([data-board-pin])"),
    ].flatMap((element) => {
      const ref = element.dataset.boardItem ?? "";
      const live = liveStore.drag(ref);
      if (moving.has(ref) || (live !== undefined && live.own !== true)) return [];
      return [{ rect: drawnRect(element), section: element.hasAttribute("data-board-section") }];
    });
    return boardSnapTargets(items, box, visibleBoardRect(view, area));
  };
  // The gesture going on for this edit key, or a new one when it is not held yet.
  const gestureFor = (key: string, start: () => NonNullable<typeof gesture.current>) => {
    const now = gesture.current;
    if (now !== null && now.key === key && held.current.has(key)) return now;
    gesture.current = start();
    return gesture.current;
  };
  const snapThreshold = () => BOARD_SNAP_SCREEN_PX / view.zoom;
  // How far a drag moves its box: as far as the pointer went, snapped unless Ctrl or Cmd is held.
  const snappedShift = (now: {
    readonly box: BoardRect | null;
    readonly targets: BoardSnapTargets | null;
    readonly dx: number;
    readonly dy: number;
  }) => {
    if (now.box === null || now.targets === null || snapOff.current) {
      snapStore.set(NO_SNAP_DRAWN);
      return { dx: now.dx, dy: now.dy };
    }
    const box = { ...now.box, x: now.box.x + now.dx, y: now.box.y + now.dy };
    const snapped = boardSnapMove(box, now.targets, snapThreshold());
    snapStore.set(snapped);
    return { dx: now.dx + snapped.dx, dy: now.dy + snapped.dy };
  };
  // The drawn box of the cards a drag takes, by their refs.
  const drawnBounds = (refs: Iterable<string>) =>
    boardRectsBounds(
      [...refs].flatMap((ref) => {
        const element = drawnItem(ref);
        return element === null ? [] : [drawnRect(element)];
      }),
    );
  // A drag moves what it took from where it was by how far the pointer went, snapped by its box.
  const dragBy = (target: BoardTarget, from: BoardPoint, dx: number, dy: number, snap = true) => {
    if (!canEdit) return;
    const key = boardEditKey(target);
    const now = gestureFor(key, () => {
      const group = groupOf(target);
      const items = (group ?? [{ target, value: from }]).map((item) => {
        const last = held.current.get(boardEditKey(item.target));
        return last !== undefined && "x" in last ? { ...item, value: last } : item;
      });
      const moving = new Set(items.map((item) => boardEditKey(item.target)));
      // A section carrying what sits over it snaps by its own frame.
      const box = drawnBounds(group !== null && !inGroup(target) ? [key] : moving);
      return { key, items, box, targets: snap ? snapTargetsFor(moving, box) : null, dx: 0, dy: 0 };
    });
    now.dx += dx / view.zoom;
    now.dy += dy / view.zoom;
    const shift = snappedShift(now);
    for (const item of boardGroupMove(now.items, shift.dx, shift.dy)) {
      hold(item.target, item.value, true);
    }
    sendDrag();
  };
  // Arrow keys move the selection as a drag does, and it lands once they stop.
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nudged = useRef(new Map<string, BoardTarget>());
  const endNudge = useStableCallback(() => {
    nudgeTimer.current = null;
    const targets = [...nudged.current.values()];
    nudged.current.clear();
    carried.current.clear();
    release(() => {
      for (const target of targets) letGo(target);
    });
  });
  const nudge = (dx: number, dy: number) => {
    if (!canEdit || selectedItems.length === 0) return;
    const now = withSectionCards(selectedItems).map((item) => {
      const last = held.current.get(boardEditKey(item.target));
      return last !== undefined && "x" in last ? { ...item, value: last } : item;
    });
    for (const item of boardGroupMove(now, dx, dy)) {
      nudged.current.set(boardEditKey(item.target), item.target);
      hold(item.target, item.value, true);
    }
    sendDrag();
    if (nudgeTimer.current !== null) clearTimeout(nudgeTimer.current);
    nudgeTimer.current = setTimeout(endNudge, NUDGE_SETTLE_MS);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a board closing mid-nudge sends where the keys left the cards
  useEffect(
    () => () => {
      if (nudgeTimer.current === null) return;
      clearTimeout(nudgeTimer.current);
      endNudge();
    },
    [endNudge],
  );
  const noteNow = (note: RoomBoardNote): RoomBoardNote => {
    const last = held.current.get(noteRef(note.id));
    return last !== undefined && "text" in last ? last : note;
  };
  // A step that changed slides' pages outside the editor, written back or forward again.
  const travelPages = useStableCallback(
    (
      item: Extract<BoardHistoryItem, { readonly pages: unknown }>,
      now: BoardHistoryItem,
      direction: "undo" | "redo",
    ) => {
      const noteOf = (id: string) => shown.notes.find((candidate) => candidate.id === id);
      const writes = boardHistoryPages(item.pages, direction, (id) => {
        const note = noteOf(id);
        return note === undefined
          ? undefined
          : (slideDrafts.get(id)?.body ?? boardSlideBody(shown, note));
      });
      setHistory((current) =>
        direction === "undo"
          ? {
              undo: current.undo.slice(0, -1),
              redo: writes === null ? current.redo : [...current.redo, item],
            }
          : {
              undo: writes === null ? current.undo : [...current.undo, now],
              redo: current.redo.slice(0, -1),
            },
      );
      if (writes === null) {
        toastManager.add({
          type: "info",
          title: direction === "undo" ? "Skipped an undo" : "Skipped a redo",
          description: "Someone changed that slide since, so it was left as it is.",
        });
        return;
      }
      for (const { id, body } of writes) {
        const note = noteOf(id);
        const source = note === undefined ? undefined : (roomArtifactSource(shown, id) ?? note);
        const write = source === undefined ? undefined : writeOf(source);
        if (source === undefined || write === undefined) continue;
        const against = slideRestoreOf(source.id);
        const base = source.artifact?.body;
        setSlideDrafts((drafts) => new Map(drafts).set(source.id, { body, base, against }));
        void write(body, against).then((taken) => {
          if (taken) return;
          setSlideDrafts((drafts) => {
            if (drafts.get(source.id)?.body !== body) return drafts;
            const kept = new Map(drafts);
            kept.delete(source.id);
            return kept;
          });
          toastManager.add({ type: "error", title: "Could not save the slide. Try again." });
        });
      }
    },
  );
  // Cards a restore put back, shown once the board host's change has brought them.
  const [revealing, setRevealing] = useState<ReadonlyArray<string> | null>(null);
  const restoreStepOf = (restore: string, cards: number): BoardHistoryItem => ({
    restored: { restore, cards },
    seen: boardAgentTurnsSeen(shown),
  });
  // A restore from Recently deleted, taken back or done again by the board host.
  const travelRestore = useStableCallback(
    (
      item: Extract<BoardHistoryItem, { readonly restored: unknown }>,
      direction: "undo" | "redo",
    ) => {
      setHistory((current) =>
        direction === "undo"
          ? { ...current, undo: current.undo.slice(0, -1) }
          : { ...current, redo: current.redo.slice(0, -1) },
      );
      if (deletedCards === undefined) return;
      const skipped = (problem: string) =>
        toastManager.add({
          type: "info",
          title: direction === "undo" ? "Skipped an undo" : "Skipped a redo",
          description: problem,
        });
      const step = item.restored;
      if ("restore" in step) {
        void deletedCards.undo(step.restore).then((answer) => {
          if ("problem" in answer) return skipped(answer.problem);
          const { group, cards, kept } = answer.value;
          if (group !== null && cards.length > 0) {
            const redo: BoardHistoryItem = { restored: { group, cards }, seen: item.seen };
            setHistory((current) => ({ ...current, redo: boardHistoryWith(current.redo, redo) }));
          }
          toastManager.add({
            type: "info",
            title:
              cards.length === 0 ? "Nothing to undo" : `Deleted ${cardCount(cards.length)} again`,
            ...(kept === 0
              ? {}
              : { description: `Left ${cardCount(kept)} that someone changed since.` }),
          });
        });
        return;
      }
      void deletedCards.restore(step.group, step.cards).then((answer) => {
        if ("problem" in answer) return skipped(answer.problem);
        const undo = restoreStepOf(answer.value.restore, answer.value.cards.length);
        setHistory((current) => ({ ...current, undo: boardHistoryWith(current.undo, undo) }));
        setRevealing(answer.value.cards);
        toastManager.add({
          type: "info",
          title: `Restored ${cardCount(answer.value.cards.length)}`,
          ...(deletedNotFit(answer.value.full) === null
            ? {}
            : { description: deletedNotFit(answer.value.full) }),
        });
      });
    },
  );
  // Agent turns Undo found someone had changed since: passed over, not asked about again.
  const skippedTurns = useRef(new Set<string>());
  // What the undo or redo under way did, for `travelTold` to say.
  const told = useRef<{
    readonly direction: "undo" | "redo";
    readonly cards: number;
    readonly agent: boolean;
    readonly pushed: BoardHistoryItem;
  } | null>(null);
  /**
   * Takes the newest step back or does it again. With `mark`, only the slide editor's step of that
   * name, and only while it is the newest: answers whether it went.
   */
  const travel = (direction: "undo" | "redo", mark?: string): boolean => {
    if (!canEdit) return false;
    const stack = direction === "undo" ? history.undo : history.redo;
    let item = stack.at(-1);
    let at = shown;
    if (mark === undefined) {
      if (direction === "undo" && nudgeTimer.current !== null) {
        clearTimeout(nudgeTimer.current);
        endNudge();
        const landing = batch.current;
        if (landing === null) return true;
        recordBatch(landing);
        item = landing;
        // Frame moves may be ahead of the board React last rendered.
        at = resolveBoard(
          shown,
          landing.steps.reduce<BoardEdits>(
            (edits, { target, after }) => putBoardEdit(shown, edits, target, after, false),
            {},
          ),
        );
      }
      const newer =
        direction === "undo"
          ? boardAgentTurnToUndo(at, viewer, item, skippedTurns.current)
          : undefined;
      if (newer !== undefined) {
        // Not tried again, so the next Undo reaches the step before it.
        if (!undoAgentTurn(newer, true)) {
          skippedTurns.current.add(newer.id);
          return true;
        }
        const pushed = { turnId: newer.id, seen: newer.at };
        setHistory((current) => ({
          ...current,
          redo: boardHistoryWith(current.redo, pushed),
        }));
        told.current = { direction: "undo", cards: newer.cards.length, agent: true, pushed };
        return true;
      }
    }
    if (item === undefined) return false;
    if (mark !== undefined && !("steps" in item && item.mark === mark)) return false;
    const now = { ...item, seen: boardAgentTurnsSeen(shown) };
    if ("turnId" in item) {
      const turn = shown.agentTurns?.find((candidate) => candidate.id === item.turnId);
      const went = turn !== undefined && undoAgentTurn(turn, direction === "undo");
      const pushed = direction === "undo" ? item : now;
      setHistory((current) =>
        direction === "undo"
          ? {
              undo: current.undo.slice(0, -1),
              redo: went ? [...current.redo, pushed] : current.redo,
            }
          : {
              undo: went ? [...current.undo, pushed] : current.undo,
              redo: current.redo.slice(0, -1),
            },
      );
      if (turn === undefined) {
        toastManager.add({
          type: "info",
          title: direction === "undo" ? "Skipped an undo" : "Skipped a redo",
          description: "The board no longer keeps that agent's work.",
        });
      }
      if (went) told.current = { direction, cards: turn.cards.length, agent: true, pushed };
      return went;
    }
    if ("pages" in item) {
      travelPages(item, now, direction);
      return true;
    }
    if ("restored" in item) {
      travelRestore(item, direction);
      return true;
    }
    const steps = boardEntryWithAttached(
      at,
      item.steps,
      direction,
      viewer,
      (id) =>
        surfaceRef.current?.querySelector<HTMLElement>(
          `[data-board-item="${CSS.escape(noteRef(id))}"]`,
        )?.offsetHeight,
    );
    const changes = boardHistoryChanges(at, steps, direction, slideContentRestorable);
    const pushed = direction === "undo" ? { ...item, steps } : { ...now, steps };
    setHistory((current) =>
      direction === "undo"
        ? {
            undo: current.undo.slice(0, -1),
            redo: changes === null ? current.redo : [...current.redo, pushed],
          }
        : {
            undo: changes === null ? current.undo : [...current.undo, pushed],
            redo: current.redo.slice(0, -1),
          },
    );
    if (changes === null) {
      // The slide editor says so itself.
      if (mark === undefined) {
        toastManager.add({
          type: "info",
          title: direction === "undo" ? "Skipped an undo" : "Skipped a redo",
          description: "Someone changed that card since, so it was left as it is.",
        });
      }
      return false;
    }
    // A slide card taken off keeps its page here, so the step taken back the other way can
    // write it again: a card put back on the board comes without its page.
    const travelled = steps.map((step) => ({
      target: step.target,
      from: direction === "undo" ? step.after : step.before,
      to: direction === "undo" ? step.before : step.after,
    }));
    for (const { target, from, to } of travelled) {
      if (target.kind !== "note" || from === null || to !== null) continue;
      const note = shown.notes.find((candidate) => candidate.id === target.id);
      const body = slideDrafts.get(target.id)?.body ?? note?.artifact?.body;
      if (body !== undefined && (isBoardSlide(body) || pastedPages.current.has(target.id))) {
        deletedSlideBodies.current.set(target.id, body);
      }
    }
    const restoredSlides = travelled.flatMap(({ target, from, to }) => {
      if (target.kind !== "note" || from !== null || to === null || !("text" in to)) return [];
      const body = deletedSlideBodies.current.get(target.id) ?? to.artifact?.body;
      return body !== undefined && (isBoardSlide(body) || pastedPages.current.has(target.id))
        ? [{ id: target.id, body }]
        : [];
    });
    const queues = boardHistoryQueues(changes);
    withFlag(unrecorded, () => {
      changes.forEach(({ target, value }, index) => send(target, value, queues[index]));
    });
    if (onChange !== undefined) {
      for (const { id, body } of restoredSlides) {
        deletedSlideBodies.current.delete(id);
        if (isBoardSlide(body)) {
          setSlideDrafts((drafts) => new Map(drafts).set(id, { body, base: undefined }));
        }
        const change: RoomBoardChange = { type: "artifact.write", noteId: id, body };
        void queueChange(noteRef(id), (retry) => onChange(change, retry), change);
      }
    }
    if (mark === undefined) {
      const cards = changes.filter(({ target }) => target.kind === "note").length;
      told.current = { direction, cards, agent: false, pushed };
    }
    return true;
  };
  // Toasts with an Undo or Redo of one step, which they lose once the step is no longer the newest
  // that way, rather than doing nothing when pressed. `seen`: it has been the newest.
  const historyToasts = useRef(
    new Map<string, { readonly live: (current: typeof history) => boolean; seen: boolean }>(),
  );
  const offerHistoryStep = (toast: string, live: (current: typeof history) => boolean) => {
    historyToasts.current.set(toast, { live, seen: false });
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- toasts live outside React: a newer edit takes their Undo or Redo away
  useEffect(() => {
    for (const [toast, step] of historyToasts.current) {
      if (step.live(history)) step.seen = true;
      else if (step.seen) {
        historyToasts.current.delete(toast);
        toastManager.update(toast, { actionProps: undefined });
      }
    }
  }, [history]);
  const isNewestDeletion = (current: typeof history, steps: BoardHistoryEntry) => {
    const last = current.undo.at(-1);
    return last !== undefined && "steps" in last && last.steps === steps;
  };
  // A toast's Redo or Undo, while what it names is still the newest step that way.
  const travelBack = useStableCallback(
    (direction: "undo" | "redo", item: BoardHistoryItem): void => {
      if ((direction === "undo" ? history.undo : history.redo).at(-1) === item) travel(direction);
    },
  );
  // An undo or redo that changed many cards, or an agent's work, says so, with the way back: the
  // cards may be off screen, where nobody would see them move.
  const toldNow = () => told.current;
  /** Undo or Redo pressed: the step, then what it did when that was a lot. */
  const travelTold = useStableCallback((direction: "undo" | "redo"): boolean => {
    told.current = null;
    const went = travel(direction);
    // Read through a call: TypeScript would hold it to the null set just above.
    const done = toldNow();
    told.current = null;
    if (done === null) return went;
    const { cards, agent, pushed } = done;
    if (!agent && cards < UNDO_ANNOUNCE_CARDS) return went;
    const what = agent
      ? `the agent's work${cards === 0 ? "" : ` on ${cards === 1 ? "1 card" : `${cards} cards`}`}`
      : `a change to ${cards} cards`;
    const back = done.direction === "undo" ? "redo" : "undo";
    const id = toastManager.add({
      type: "info",
      title: `${done.direction === "undo" ? "Undid" : "Redid"} ${what}`,
      actionProps: {
        children: back === "redo" ? "Redo" : "Undo",
        onClick: () => {
          toastManager.close(id);
          travelBack(back, pushed);
        },
      },
    });
    offerHistoryStep(
      id,
      (current) => (back === "undo" ? current.undo : current.redo).at(-1) === pushed,
    );
    return went;
  });
  /** A restore from the panel: one step this person can undo, and the cards shown. */
  const restoredFromPanel = (result: CloudDeletedRestoreResult) => {
    const item = restoreStepOf(result.restore, result.cards.length);
    setHistory((current) => ({ undo: boardHistoryWith(current.undo, item), redo: [] }));
    setRevealing(result.cards);
    const notFit = deletedNotFit(result.full);
    const toast = toastManager.add({
      type: "success",
      title: `Restored ${cardCount(result.cards.length)}`,
      ...(notFit === null ? {} : { description: notFit }),
      actionProps: {
        children: "Undo",
        onClick: () => {
          toastManager.close(toast);
          travelBack("undo", item);
        },
      },
    });
    offerHistoryStep(toast, (current) => current.undo.at(-1) === item);
  };
  const recentlyDeleted = useBoardRecentlyDeleted({
    source: canEdit && !viewOnly ? deletedCards : undefined,
    viewer,
    onRestored: restoredFromPanel,
    finalFocus: () => surfaceRef.current,
  });
  /** Makes a change of the slide editor's as one step named for its own Undo; null when none. */
  const markSlideStep = (change: () => void): string | null => {
    const mark = randomUUID();
    const before = batch.current;
    marking.current = mark;
    try {
      change();
    } finally {
      marking.current = null;
    }
    return batch.current !== null && batch.current !== before ? mark : null;
  };
  // A toast's Undo takes back its own deleting, while it is still the newest step.
  const undoDeletion = useStableCallback((steps: BoardHistoryEntry): boolean => {
    if (!isNewestDeletion(history, steps)) return false;
    travel("undo");
    return true;
  });
  // Undo and redo reach the board while focus rests on a plain control outside it, such as the
  // sidebar's toggle; fields, dialogs, menus and other widgets keep their keys.
  const historyKeyOutside = useStableCallback((event: KeyboardEvent) => {
    const surface = surfaceRef.current;
    const target = event.target;
    if (event.defaultPrevented || surface === null || surface.getClientRects().length === 0) {
      return;
    }
    if (target instanceof Node && surface.contains(target)) return;
    if (target instanceof Element && !isBoardKeyOutside(target)) return;
    const direction = boardHistoryKey(event);
    if (direction === null || !canEdit) return;
    event.preventDefault();
    travelTold(direction);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keys pressed with focus outside the board reach only the window
  useEffect(() => {
    window.addEventListener("keydown", historyKeyOutside);
    return () => window.removeEventListener("keydown", historyKeyOutside);
  }, [historyKeyOutside]);
  // Where a resize from a side or corner takes a card (`ref`, held as `key`): the pointer's way,
  // its moving edges snapped unless Ctrl or Cmd is held. The opposite edges stay where they are.
  const resized = (
    key: string,
    ref: string,
    edges: BoardResizeEdges,
    from: BoardRect,
    dx: number,
    dy: number,
    max?: number,
  ) => {
    const x = edges.x === undefined ? 0 : dx / view.zoom;
    const y = edges.y === undefined ? 0 : dy / view.zoom;
    const pointed = {
      x: edges.x === "start" ? from.x + x : from.x,
      y: edges.y === "start" ? from.y + y : from.y,
      width: from.width + (edges.x === "start" ? -x : x),
      height: from.height + (edges.y === "start" ? -y : y),
    };
    const now = gestureFor(key, () => ({
      key,
      items: [],
      box: from,
      targets: snapTargetsFor(new Set([ref]), from),
      dx: 0,
      dy: 0,
    }));
    let rect = pointed;
    if (now.targets !== null && !snapOff.current) {
      const snapped = boardSnapResize(pointed, edges, now.targets, snapThreshold());
      snapStore.set(snapped);
      rect = snapped.rect;
    } else snapStore.set(NO_SNAP_DRAWN);
    return resizeBoardRect(
      from,
      edges,
      edges.x === "start" ? rect.x - from.x : rect.width - from.width,
      edges.y === "start" ? rect.y - from.y : rect.height - from.height,
      max,
    );
  };
  // A left or top edge moves the card's origin as it resizes.
  const movesOrigin = (edges: BoardResizeEdges) => edges.x === "start" || edges.y === "start";
  const resizeCard = (
    id: string,
    edges: BoardResizeEdges,
    from: BoardRect,
    dx: number,
    dy: number,
  ) => {
    if (!canEdit) return;
    const next = resized(boardEditKey({ kind: "size", id }), cardRef(id), edges, from, dx, dy);
    hold({ kind: "size", id }, next.size, true);
    if (movesOrigin(edges)) hold({ kind: "card", id }, { x: next.x, y: next.y }, true);
    sendDrag();
  };
  // A card's size and place are two changes; one queue sends them in order, as one step to undo.
  const endCardResize = (id: string, edges: BoardResizeEdges) =>
    release(() => {
      const queue = boardEditKey({ kind: "size", id });
      letGo({ kind: "size", id });
      if (movesOrigin(edges)) letGo({ kind: "card", id }, queue);
    });
  // A note's place and size are one value, so a resize from any side is one change.
  const resizeNote = (
    note: RoomBoardNote,
    edges: BoardResizeEdges,
    from: BoardRect,
    dx: number,
    dy: number,
    even = false,
  ) => {
    if (!canEdit) return;
    const now = noteNow(note);
    const ref = noteRef(note.id);
    const next = resized(ref, ref, edges, from, dx, dy, boardMaxSide(note));
    // A slide's page stays 16:9: the side dragged sets the other, from the corner held still.
    // An image keeps its own shape the same way.
    const image = note.kind === "link" ? note.image : undefined;
    const slide = slideBodyOf(note) !== undefined;
    const evenShape = even && note.shape !== undefined;
    const shaped = slide || image !== undefined || evenShape;
    const size = slide
      ? boardSlideCardSize(
          edges.x === undefined ? boardSlideCardWidthFor(next.size.h) : next.size.w,
        )
      : image !== undefined
        ? boardImageCardSize(image, { size: next.size, byWidth: edges.x !== undefined })
        : evenShape
          ? boardEvenResize(from, edges, next.size)
          : note.textStyle !== undefined
            ? boardTextWidthSize(next.size.w)
            : next.size;
    hold(
      { kind: "note", id: note.id },
      {
        ...now,
        ...(edges.x === "start"
          ? { x: shaped ? Math.round(from.x + from.width - size.w) : next.x }
          : {}),
        ...(edges.y === "start"
          ? { y: shaped ? Math.round(from.y + from.height - size.h) : next.y }
          : {}),
        size,
      },
      true,
    );
    sendDrag();
  };
  const dragNote = (
    note: RoomBoardNote,
    dx: number,
    dy: number,
    event: PointerEvent<HTMLElement>,
  ) => {
    const target = { kind: "note", id: note.id } as const;
    // Alt held as a drag starts leaves the originals, and their lines, where they are: copies
    // follow the pointer instead.
    if (
      altCopies.current === null &&
      event.altKey &&
      canEdit &&
      !held.current.has(boardEditKey(target))
    ) {
      const copies = boardDuplicates(
        (inGroup(target) ? selectedNotes : [note]).map(noteNow),
        viewer,
        randomUUID,
      ).slice(0, Math.max(0, maxCards - roomBoardUsage(shown).cards));
      if (copies.length > 0) {
        // The copies start over their originals, which stay behind to snap to.
        const box = drawnBounds(copies.map(({ from }) => noteRef(from)));
        altCopies.current = {
          notes: copies.map(({ note }) => note),
          box,
          targets: snapTargetsFor(new Set(), box),
          dx: 0,
          dy: 0,
        };
      }
    }
    const copying = altCopies.current;
    if (copying !== null) {
      copying.dx += dx / view.zoom;
      copying.dy += dy / view.zoom;
      const shift = snappedShift(copying);
      for (const copy of copying.notes) {
        hold(
          { kind: "note", id: copy.id },
          { ...copy, x: copy.x + shift.dx, y: copy.y + shift.dy },
          true,
        );
      }
      return sendDrag();
    }
    dragBy(target, note, dx, dy);
    if (onUseNote === undefined && !canGive) return;
    // Only a card a drop does something on lights up, with what that is; over any other it moves.
    const on = inGroup(target) ? null : dataAt(event.clientX, event.clientY, "boardDrop");
    const label = on === null ? undefined : handOf(note, on)?.label;
    setDropTarget((current) =>
      label === undefined || on === null
        ? null
        : current?.on === on && current.label === label
          ? current
          : { on, label },
    );
  };
  const takeOf = (note: RoomBoardNote) =>
    onTakeTask === undefined ||
    note.kind !== "task" ||
    note.done === true ||
    note.text.trim() === "" ||
    // Someone else's task stays theirs: the owner's is assigned with no guest.
    (note.assignee !== undefined && (note.assignee.guestId ?? null) !== viewer)
      ? undefined
      : () => onTakeTask(note);
  const messageOf = (note: RoomBoardNote) =>
    onUseNote === undefined ||
    note.kind === "artifact" ||
    note.kind === "code" ||
    note.kind === "pull-request" ||
    note.kind === "thread" ||
    note.kind === "comment" ||
    boardNoteMessage(note).trim() === ""
      ? undefined
      : () => onUseNote(boardNoteMessage(note));
  const giveOf = (note: RoomBoardNote) =>
    onGiveNote === undefined ||
    !canGive ||
    note.kind === "task" ||
    note.kind === "artifact" ||
    note.kind === "code" ||
    note.kind === "pull-request" ||
    note.kind === "thread" ||
    note.kind === "comment" ||
    boardNoteMessage(note).trim() === ""
      ? undefined
      : () => onGiveNote(note);
  // The owner's own agent works on the thread; a guest's has a card of its own.
  const handOf = (
    note: RoomBoardNote,
    onto: string,
  ): { readonly label: string; readonly run: () => void } | undefined => {
    const own = onto === OWN_AGENT_DROP || (onto === THREAD_DROP && viewer === null);
    const take = own ? takeOf(note) : undefined;
    if (take !== undefined) return { label: "Take it to my agent", run: take };
    const use = onto === THREAD_DROP ? messageOf(note) : undefined;
    if (use !== undefined) return { label: "Use as message", run: use };
    const give = onto === OWN_AGENT_DROP ? giveOf(note) : undefined;
    return give === undefined ? undefined : { label: "Give to my agent", run: give };
  };
  // Dropped on the thread or on this person's own agent, a card becomes a draft and goes back.
  const dropNote = (note: RoomBoardNote, cancelled = false) => {
    const copying = altCopies.current;
    if (copying !== null) {
      altCopies.current = null;
      release(() => {
        for (const copy of copying.notes) letGo({ kind: "note", id: copy.id });
      });
      setSelection(new Set(copying.notes.map((copy) => noteRef(copy.id))));
      return;
    }
    const target = { kind: "note", id: note.id } as const;
    // A drag the system cancelled only moves the card: a drop onto an agent needs a release.
    const hand =
      dropTarget === null || inGroup(target) || cancelled
        ? undefined
        : handOf(note, dropTarget.on)?.run;
    setDropTarget(null);
    if (hand === undefined) {
      const reorder = inGroup(target) ? undefined : slideDropOrder(note);
      dropItem(target);
      reorder?.();
      return;
    }
    endSnap();
    const value = held.current.get(boardEditKey(target));
    held.current.delete(boardEditKey(target));
    gestureFrom.current.delete(boardEditKey(target));
    letFrameGo(boardEditKey(target));
    if (value !== undefined) setEdits((current) => dropBoardEdit(current, target, value));
    // It goes back where it was: nobody else is told it landed.
    sendDrag();
    hand();
  };
  // Everyone else reads the text as it is typed, with the pointer; the board stores it on blur.
  const writeNote = (note: RoomBoardNote, text: string, added?: RoomBoardMention) => {
    // Written in once, a new note is kept: emptied later, Escape still leaves it on the board.
    if (justAdded.current === note.id) justAdded.current = null;
    const current = noteNow(note);
    // Someone picked with `@` stays mentioned while the text names them.
    const mentions = roomMentionsIn([...(current.mentions ?? []), ...(added ? [added] : [])], text);
    const target = { kind: "note", id: note.id } as const;
    const key = boardEditKey(target);
    // Typing that starts on a note held for a drag or nudge names what it went over all the same.
    if (!typedOver.current.has(key)) typedOver.current.set(key, current.text);
    hold(
      target,
      current.mentions === undefined && mentions.length === 0
        ? { ...current, text }
        : { ...current, text, mentions },
    );
    scheduleTypingSave(target, current);
    sendDrag();
  };
  const leaveNoteText = (target: BoardTarget) => {
    if (justAdded.current === target.id) justAdded.current = null;
    release(() => letGo(target));
  };
  // Escape in a new note nobody wrote in takes it away again.
  const escapeNoteText = (target: BoardTarget) => {
    const note = shown.notes.find((each) => each.id === target.id);
    if (justAdded.current !== target.id || note?.text !== "") return;
    justAdded.current = null;
    send(target, null);
  };
  // Escape in a title: back to what was stored, sending nothing unless a pause already saved some.
  const revertText = (target: BoardTarget) => {
    const key = boardEditKey(target);
    const was = gestureFrom.current.get(key);
    if (stopSavingTyping(key) && onChange !== undefined && was !== undefined && was !== null) {
      // Over the words saved as they were typed: someone else's since are kept, not undone.
      const change = boardNoteChange(
        target,
        settleBoardValue(was),
        held.current.get(key),
        typedOver.current.get(key),
      );
      void queueChange(key, (retry) => onChange(change, retry), change);
    }
    held.current.delete(key);
    gestureFrom.current.delete(key);
    typedOver.current.delete(key);
    if (refusedText.get(key)?.typing === true) forgetRefusedText(key);
    setEdits((current) => dropHeldBoardEdits(current, new Set([key])));
    sendDrag();
  };
  const changeNote: ChangeNote = (note, update) =>
    send({ kind: "note", id: note.id }, settleBoardValue(update(noteNow(note))));
  // A task ticked done leaves the agent boxes it had a line into, in the same step as the tick,
  // so one Undo puts both back.
  const unlineDone = (taskIds: ReadonlyArray<string>) => {
    for (const edge of roomLinesOfDoneTasks(shown, taskIds)) {
      send({ kind: "edge", id: edge.id }, null);
    }
  };
  // Where each task this person ticked was in the Plan before, for as long as this board is open.
  const beforeDone = useRef(new Map<string, BoardPlanSpot>());
  // Unticked, a task goes back to where it was before it was done, else to the bottom of To do.
  const tickTask = (note: RoomBoardNote, done: boolean) => {
    if (done) {
      if (note.done !== true) {
        beforeDone.current.set(note.id, { status: roomTaskStatus(note), order: note.order });
      }
      changeNote(note, (current) => ({ ...current, done: true }));
      if (note.done !== true) unlineDone([note.id]);
      return;
    }
    const before = beforeDone.current.get(note.id);
    beforeDone.current.delete(note.id);
    placeTasks(boardPlanUntick(boardPlanColumns(shown.notes), note.id, before));
  };
  // A team's relay may not keep a colour yet, so only a room's notes offer one.
  const pickColor =
    canEdit && cards === undefined
      ? (note: RoomBoardNote, color: RoomBoardNoteColor) => {
          setNoteColor(color);
          changeNote(note, (current) => ({ ...current, color }));
        }
      : undefined;
  // A computer's older Tinkjam Sync keeps a note's kind whatever a change says, so only a cloud
  // board makes notes tasks. Sent together, they are one step to undo.
  const canMakeTasks = canEdit && cloud !== undefined && cards === undefined;
  const makeTasks = (notes: ReadonlyArray<RoomBoardNote>) => {
    for (const note of notes) {
      if (boardNoteCanBeTask(note)) changeNote(note, boardNoteAsTask);
    }
  };
  const openImage = (url: string | undefined) => {
    if (url !== undefined) window.open(url, "_blank", "noopener,noreferrer");
  };
  // Shows a link card's own page in it, or hides it, for everyone; whoever shows it has asked to
  // load it. A team's relay may not keep it yet, so only a room's cards offer it.
  const framePage =
    canEdit && cards === undefined
      ? (note: RoomBoardNote, framed: boolean) => {
          if (framed) showEmbed(note.id);
          changeNote(note, ({ framed: _framed, ...rest }) =>
            framed ? { ...rest, framed: true } : rest,
          );
        }
      : undefined;
  // A team's relay may not take reactions yet, so only a room's cards offer them.
  const reactTo =
    canEdit && cards === undefined && onChange !== undefined
      ? (note: RoomBoardNote, emoji: RoomBoardReactionEmoji) => {
          if (reactionLimitReached(note.reactions, emoji, viewer, ROOM_BOARD_MAX_REACTIONS)) {
            toastManager.add({
              type: "info",
              title: "No more reactions fit",
              description: "Take one off this card before adding another.",
            });
            return;
          }
          void queueChange(noteRef(note.id), () =>
            onChange({ type: "note.react", noteId: note.id, emoji }),
          );
        }
      : undefined;
  // A vote is the thumbs-up reaction. On several cards it votes for all, or takes them all back.
  const voteOn = (notes: ReadonlyArray<RoomBoardNote>) => {
    if (reactTo === undefined) return;
    for (const note of boardVoteToggles(notes, viewer)) reactTo(note, BOARD_VOTE);
  };
  const [minimapShown, toggleMinimap] = useBoardMinimap();
  useFoldSidebarOnBoard();
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const zoomBy = (factor: number) => {
    const area = boardAreaOf(surfaceRef.current);
    const center = { x: (area?.width ?? 0) / 2, y: (area?.height ?? 0) / 2 };
    setFollowing(null);
    setView((current) =>
      zoomBoardAt(current, center, zoomBoardStep(current.zoom, factor) / current.zoom),
    );
  };
  const usage = roomBoardUsage(shown);
  const full = usage.cards >= maxCards;
  // Only someone who can add cards is told how close the board is to holding no more.
  const cardsUsedNote =
    room === null || !canEdit ? null : boardCardsUsedNote(usage.cards, maxCards);
  const artifactsFull = usage.pages >= ROOM_BOARD_MAX_ARTIFACTS;
  const threadsFull =
    shown.notes.filter((note) => note.kind === "thread").length >= ROOM_BOARD_MAX_THREADS;
  // Why the toolbar cannot add a card for this person now, said on its disabled buttons.
  const cannotAdd =
    room === null
      ? "Share this board before adding cards."
      : !canEdit
        ? "This link lets you look at the board, not change it"
        : full
          ? `The board holds ${maxCards} cards at most. ${BOARD_CARDS_COUNT} Delete one to add another.`
          : null;
  const cannotAddLine =
    room === null || !canEdit
      ? cannotAdd
      : edges.length >= ROOM_BOARD_MAX_EDGES
        ? `The board holds ${ROOM_BOARD_MAX_EDGES} lines at most. Delete one to add another.`
        : null;
  const cannotAddThread =
    cannotAdd ??
    (!holds.agents
      ? CLOUD_NO_AGENTS
      : threadsFull
        ? `The board holds ${ROOM_BOARD_MAX_THREADS} agent boxes at most. Delete one to add another.`
        : null);
  const cannotAddArtifact =
    cannotAdd ??
    (artifactsFull
      ? `The board holds ${ROOM_BOARD_MAX_ARTIFACTS} pages at most. Delete one to add another.`
      : null);
  // Slides count apart from the board's other cards, so a full board can still take a slide.
  const cannotAddSlides =
    room === null || !canEdit
      ? cannotAdd
      : usage.slides >= ROOM_BOARD_MAX_SLIDES
        ? `The board holds ${ROOM_BOARD_MAX_SLIDES} slides at most. Delete one to add another.`
        : usage.shown >= ROOM_BOARD_MAX_ARTIFACT_TOTAL
          ? ROOM_BOARD_ARTIFACTS_FULL
          : null;
  // A new deck is a section too, which is a card like any other.
  const cannotAddDeck = cannotAdd ?? cannotAddSlides;
  const codeFull =
    shown.notes.filter((note) => note.kind === "code").length >= ROOM_BOARD_MAX_CODE_WINDOWS;
  const cannotAddCode =
    cannotAdd ??
    (codeFull
      ? `The board holds ${ROOM_BOARD_MAX_CODE_WINDOWS} code windows at most. Delete one to add another.`
      : null);
  const pullRequestsFull =
    shown.notes.filter((note) => note.kind === "pull-request").length >=
    ROOM_BOARD_MAX_PULL_REQUESTS;
  const cannotAddPullRequest =
    cannotAdd ??
    (pullRequestsFull
      ? `The board holds ${ROOM_BOARD_MAX_PULL_REQUESTS} pull request windows at most. Delete one to add another.`
      : null);
  // A cloud board has no machine to read code or pull requests from, so it offers neither.
  const machineTools = cards === undefined && holds.windows;
  const drawnRects = () => drawnRectsIn(surfaceRef.current);
  const takenRects = () =>
    boardTakenRects(
      // A new card may land over a section.
      [
        ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
          "[data-board-item]:not([data-board-section])",
        ) ?? []),
      ].map((element) => ({ ref: element.dataset.boardItem ?? "", rect: drawnRect(element) })),
      shown,
      cardIds,
      upcomingCardIds,
    );
  const drawnItem = (ref: string) =>
    surfaceRef.current?.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(ref)}"]`) ??
    null;
  // Pans once, and only when the rect is not already in view whole: a card just added as little
  // as it takes, anything else shown to the middle of what the header and toolbar leave in sight.
  const reveal = (rect: BoardRect, added = false, band = BOARD_TOOLBAR_BAND) => {
    const surface = boardAreaOf(surfaceRef.current);
    if (surface === null) return;
    const cover = chromeCoverOf(surfaceRef.current);
    // Right of the tool rail beside a wide board, where nothing hides under it.
    const left = surface.width - cover.left < surface.width / 2 ? 0 : cover.left;
    if (added) {
      // What the bottom toolbar covers is out of view: a card added is shown above it.
      const shifted = { ...view, x: view.x - left };
      const next = panToShowAdded(shifted, rect, {
        width: surface.width - left,
        height: Math.max(surface.height / 2, surface.height - band),
      });
      if (next === shifted) return;
      setFollowing(null);
      setView({ ...next, x: next.x + left });
      return;
    }
    const clear = boardClearArea(surface, cover);
    const shifted = { ...view, x: view.x - clear.left, y: view.y - clear.top };
    const next = panToCentre(shifted, rect, {
      width: clear.width,
      height: clear.height,
    });
    if (next === shifted) return;
    setFollowing(null);
    setView({ ...next, x: next.x + clear.left, y: next.y + clear.top });
  };
  // Far enough in for a card's page to load, as `reveal` centres it, when the board is too far out.
  const zoomToCard = (ref: string) => {
    const element = drawnItem(ref);
    const area = boardAreaOf(surfaceRef.current);
    if (element === null || area === null) return;
    const rect = drawnRect(element);
    const clear = boardClearArea(area, chromeCoverOf(surfaceRef.current));
    const zoomed = {
      ...view,
      zoom: Math.max(view.zoom, BOARD_EMBED_MIN_ZOOM),
      x: view.x - clear.left,
      y: view.y - clear.top,
    };
    const next = centreBoardRect(zoomed, rect, {
      width: clear.width,
      height: clear.height,
    });
    setFollowing(null);
    setView({ ...next, x: next.x + clear.left, y: next.y + clear.top });
  };
  const glideTo = (next: BoardView) => {
    const layer = linesRef.current;
    if (
      layer !== null &&
      layer !== undefined &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      layer.setAttribute("data-board-gliding", "");
      if (glideTimer.current !== null) window.clearTimeout(glideTimer.current);
      glideTimer.current = window.setTimeout(() => {
        linesRef.current?.removeAttribute("data-board-gliding");
        glideTimer.current = null;
      }, 220);
    }
    setFollowing(null);
    setView(next);
  };
  const revealKeyboardFocus = (target: Element) => {
    const area = boardAreaOf(surfaceRef.current);
    if (area === null) return;
    const item = target.closest<HTMLElement>("[data-board-item]");
    if (item === null) return;
    const prompt = target.closest<HTMLElement>("[data-board-prompt]");
    const rect = prompt === null ? drawnRect(item) : drawnRectInside(item, prompt);
    const clear = boardClearArea(area, chromeCoverOf(surfaceRef.current));
    const shifted = { ...view, x: view.x - clear.left, y: view.y - clear.top };
    const next = panToShow(shifted, rect, { width: clear.width, height: clear.height });
    if (next === shifted) return;
    glideTo({ ...next, x: next.x + clear.left, y: next.y + clear.top });
  };
  // The card this person last added or selected alone, which a new card joins in its section.
  const lastCard = useRef<string | null>(null);
  // A blank note this person just added and has not written in: Escape takes it off the board,
  // while leaving its text any other way keeps it.
  const justAdded = useRef<string | null>(null);
  const lastPointer = useRef<BoardPoint | null>(null);
  // A new card lands where this person is working: in the section they are on, else nearest the
  // middle of the view, clear of everything there at drawn sizes.
  const freeSpot = (
    kind: RoomBoardNote["kind"],
    size: RoomBoardSize = boardNewNoteSize(kind),
    intoSection = true,
  ): BoardPoint => {
    const area = boardAreaOf(surfaceRef.current) ?? { width: 600, height: 400 };
    // Clear of the chrome floating over the board, where it would hide, and low enough for its
    // selection bar to fit above it.
    const cover = chromeCoverOf(surfaceRef.current);
    const left = cover.left / view.zoom;
    const headroom = (cover.top + SELECTION_BAR_ROOM) / view.zoom;
    const seen = visibleBoardRect(view, area);
    const within = {
      x: seen.x + left,
      y: seen.y + headroom,
      width: Math.max(0, seen.width - left),
      height: Math.max(0, seen.height - headroom - cover.bottom / view.zoom),
    };
    const sections = shown.notes.flatMap((note) => {
      if (note.section !== true) return [];
      const { w, h } = note.size ?? BOARD_SECTION_SIZE;
      return [{ ref: noteRef(note.id), rect: { x: note.x, y: note.y, width: w, height: h } }];
    });
    const last = lastCard.current === null ? null : drawnItem(lastCard.current);
    const lastRect = last === null ? null : drawnRect(last);
    if (!intoSection) {
      return boardAddSpot(
        size,
        [...takenRects(), ...sections.map(({ rect }) => rect)],
        within,
        null,
      );
    }
    const paper = kind === undefined || kind === "task";
    const section = boardAddSection(sections, within, {
      selected: selected.size === 1 ? ([...selected][0] ?? null) : null,
      // A note or task joins a section only when it is selected; else it lands mid-view.
      pointer: paper ? null : lastPointer.current,
      lastCard:
        paper || lastRect === null
          ? null
          : { x: lastRect.x + lastRect.width / 2, y: lastRect.y + lastRect.height / 2 },
    });
    if (paper && section === null) {
      return boardCentreSpot(
        size,
        takenRects(),
        // On a touch screen the keyboard opens for it: it goes where the keyboard leaves in sight.
        touchFirst() ? boardTypingRect(view, area, chromeCoverOf(surfaceRef.current)) : within,
      );
    }
    return boardAddSpot(size, takenRects(), within, section);
  };
  const newNote = (
    fields: Partial<
      Pick<RoomBoardNote, "kind" | "url" | "text" | "mark" | "shape" | "textStyle" | "size">
    >,
    at: BoardPoint,
    pointed = false,
  ) => {
    const id = randomUUID();
    const value = settleBoardValue({
      id,
      text: fields.text ?? "",
      ...at,
      ...(viewer === null ? {} : { guestId: viewer }),
      ...(fields.kind === undefined ? {} : { kind: fields.kind }),
      ...(fields.url === undefined ? {} : { url: fields.url }),
      ...(fields.mark === undefined ? {} : { mark: fields.mark }),
      ...(fields.shape === undefined ? {} : { shape: fields.shape }),
      ...(fields.textStyle === undefined ? {} : { textStyle: fields.textStyle }),
      ...(fields.size === undefined ? {} : { size: fields.size }),
      // A sticky takes the colour this person last gave one; a shape or text starts plain.
      ...(fields.kind !== undefined || noteColor === null || isBoardShapeOrText(fields)
        ? {}
        : { color: noteColor }),
    });
    send({ kind: "note", id }, value);
    lastCard.current = noteRef(id);
    if (fields.kind === undefined && value.text === "") {
      justAdded.current = id;
      agentActivity.store.setDown(id);
    }
    const size = fields.size ?? boardNewNoteSize(fields.kind, fields.url);
    const rect = { x: value.x, y: value.y, width: size.w, height: size.h };
    // A card put where a finger pointed stays under it: the keyboard, once it opens, moves the board.
    if (touchFirst() && (fields.kind === undefined || fields.kind === "task")) {
      if (!pointed) revealForTyping(rect);
    } else reveal(rect, true);
    return id;
  };
  // A note typed on a phone shows below the header, where its keyboard leaves the board in sight.
  const revealForTyping = (rect: BoardRect) => {
    const surface = surfaceRef.current;
    const area = boardAreaOf(surface);
    if (area === null) return;
    const cover = chromeCoverOf(surface);
    const typing = boardTypingRect(view, area, cover);
    const shifted = { ...view, y: view.y - cover.top };
    const next = panToShowAdded(shifted, rect, {
      width: area.width,
      height: typing.height * view.zoom,
    });
    if (next === shifted) return;
    setFollowing(null);
    setView({ ...next, y: next.y + cover.top });
  };
  const addCard = (fields: Pick<RoomBoardNote, "kind" | "url">, wanted?: BoardPoint) => {
    if (!canEdit || full) return null;
    return newNote(
      fields,
      wanted ?? freeSpot(fields.kind, boardNewNoteSize(fields.kind, fields.url)),
      wanted !== undefined,
    );
  };
  // Draws the card added at once and puts the caret in its text, so what is typed next goes there
  // and never to the button that added it.
  const typeIn = (id: string) => {
    holdCaretIn(() => {
      const item = drawnItem(noteRef(id));
      // The text first: a task's checkbox comes before its text. A new agent box has no name to
      // type, so its caret goes where it is asked.
      return (
        item?.querySelector<HTMLElement>("textarea:not([data-box-prompt])") ??
        item?.querySelector<HTMLElement>("input:not([type=checkbox])") ??
        item?.querySelector<HTMLElement>("[data-box-prompt]") ??
        null
      );
    });
  };
  const addAndType = (add: () => string | null) => {
    const id = flushSync(add);
    if (id !== null) typeIn(id);
  };
  // A card the right-click menu added, whose text takes the caret once the menu has closed.
  const typeInAfterMenu = useRef<string | null>(null);
  const typeAfterMenu = useStableCallback((id: string | null) => {
    typeInAfterMenu.current = id;
  });
  /** Adds a section in view, or round the rects given, as one change of this viewer's. */
  const addSection = (
    around?: ReadonlyArray<BoardRect>,
    wanted?: BoardPoint & { readonly size?: RoomBoardSize; readonly text?: string },
  ) => {
    if (!canEdit || full) return null;
    const framed = around === undefined ? null : boardSectionAround(around);
    const size = framed?.size ?? wanted?.size ?? BOARD_SECTION_SIZE;
    const at = framed ?? wanted ?? freeSpot(undefined, size, false);
    const id = randomUUID();
    const value = settleBoardValue({
      id,
      text: wanted?.text ?? "",
      x: at.x,
      y: at.y,
      size,
      section: true,
      ...(viewer === null ? {} : { guestId: viewer }),
    });
    send({ kind: "note", id }, value);
    lastCard.current = noteRef(id);
    reveal({ x: value.x, y: value.y, width: size.w, height: size.h }, true);
    return id;
  };
  const roomSlideBodyOf = (id: string) => {
    const note = shown.notes.find((candidate) => candidate.id === id);
    return note === undefined ? undefined : roomArtifactSource(shown, note.id)?.artifact?.body;
  };
  const staleDrafts = [...slideDrafts].filter(
    ([id, { base, against }]) =>
      roomSlideBodyOf(id) !== base || (against !== undefined && slideRestoreOf(id) > against),
  );
  if (staleDrafts.length > 0) {
    const kept = new Map(slideDrafts);
    for (const [id] of staleDrafts) kept.delete(id);
    setSlideDrafts(kept);
  }
  const slideBodyOf = (note: RoomBoardNote) =>
    slideDrafts.get(note.id)?.body ?? boardSlideBody(shown, note);
  const slideBoard: typeof shown =
    slideDrafts.size === 0
      ? shown
      : {
          ...shown,
          notes: shown.notes.map((note) => {
            const draft = slideDrafts.get(note.id)?.body;
            if (draft === undefined) return note;
            const { viewOf: _viewOf, ...own } = note;
            return {
              ...own,
              artifact: { ...note.artifact, body: draft, turnId: "draft", updatedAt: "" },
            };
          }),
        };
  const slideDecks = boardDecks(slideBoard);
  // An artifact's name wherever the board says it: an untitled slide is "Slide 3".
  const artifactName = roomArtifactNamer(slideBoard, slideDecks);
  const slidePlaces = new Map(
    slideDecks.flatMap((deck) => {
      const shownNumbers = slideDeckNumbers(deck.slides.map((slide) => slideBodyOf(slide) ?? ""));
      return deck.slides.map(
        (slide, index) =>
          [slide.id, { deck, number: index + 1, shown: shownNumbers[index] ?? null }] as const,
      );
    }),
  );
  const slideComments = slideOpenCounts(slideThreadsOf(shown, [...slidePlaces.keys()]));
  // The slide open in the editor or presented, and its deck's section, which keeps the deck shown
  // when that slide goes.
  const [slideEditor, setSlideEditor] = useState<SlideOpen | null>(null);
  // Opens the slide editor's Agent tab on one of this person's agents, while it is open.
  const slideEditorAgent = useRef<((boxId: string) => void) | null>(null);
  // Presenting from the editor goes back to it, on the slide presented last; from a link, to
  // the deck.
  const [presenting, setPresenting] = useState<
    | (SlideOpen & {
        readonly fromEditor: boolean;
        readonly fromLink?: boolean;
        readonly follow?: boolean;
        /** The step to start on, going on with a presentation this person's page left. */
        readonly step?: number;
      })
    | null
  >(null);
  const [presentAsked, setPresentAsked] = useState(presentAskedInAddress);
  const slideExport = useSlideExport();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetches code once the board has shown
  useEffect(() => {
    const timer = setTimeout(fetchSlidesAhead, 2_000);
    return () => clearTimeout(timer);
  }, []);
  const slideOpen = (slideId: string): SlideOpen => ({
    slideId,
    sectionId: slidePlaces.get(slideId)?.deck.sectionId,
  });
  const openSlideEditor = (noteId: string) => setSlideEditor(slideOpen(noteId));
  // Set while the slide editor closes for Present, whose view takes the keys itself.
  const editorClosesToPresent = useRef(false);
  const presentSlides = (noteId: string, fromEditor = false) => {
    editorClosesToPresent.current = slideEditor !== null;
    setSlideEditor(null);
    setPresenting({ ...slideOpen(noteId), fromEditor });
  };
  if (presentAsked !== null && presenting === null && slidePlaces.has(presentAsked)) {
    setPresentAsked(null);
    setPresenting({ ...slideOpen(presentAsked), fromEditor: false, fromLink: true, follow: true });
  }
  const deckOfOpen = (open: SlideOpen): BoardDeck =>
    slidePlaces.get(open.slideId)?.deck ??
    slideDecks.find((deck) => deck.sectionId === open.sectionId) ?? {
      sectionId: open.sectionId,
      title: "Slides",
      slides: [],
    };
  const writeSlide = (slideId: string, body: string, against?: number) => {
    const note = shown.notes.find((candidate) => candidate.id === slideId);
    const source = note === undefined ? undefined : (roomArtifactSource(shown, note.id) ?? note);
    const write = source === undefined ? undefined : writeOf(source);
    if (source === undefined || write === undefined) return;
    const grows = body.length - (source.artifact?.body.length ?? 0);
    if (grows > 0 && usage.shown + grows > ROOM_BOARD_MAX_ARTIFACT_TOTAL) {
      toastManager.add({
        type: "error",
        title: "Could not save the slide",
        description: ROOM_BOARD_ARTIFACTS_FULL,
      });
      return;
    }
    const base = roomSlideBodyOf(source.id);
    const made = against ?? slideRestoreOf(source.id);
    setSlideDrafts((drafts) => new Map(drafts).set(source.id, { body, base, against: made }));
    let restoredSince = false;
    return write(body, made, () => {
      restoredSince = true;
    }).then((taken): boolean | typeof SLIDE_RESTORED_SINCE => {
      if (taken) return taken;
      setSlideDrafts((drafts) => {
        if (drafts.get(source.id)?.body !== body) return drafts;
        const kept = new Map(drafts);
        kept.delete(source.id);
        return kept;
      });
      // The slide editor says what a restore did to it.
      if (restoredSince) return SLIDE_RESTORED_SINCE;
      toastManager.add({ type: "error", title: "Could not save the slide. Try again." });
      return taken;
    });
  };
  // Results a presentation's end kept on its slides, all of them, are one step to take back.
  const keptPages = useRef<Array<BoardPageStep> | null>(null);
  const keepResults = (slideId: string, body: string) => {
    const note = shown.notes.find((candidate) => candidate.id === slideId);
    const before = note === undefined ? undefined : slideBodyOf(note);
    if (before === undefined || writeSlide(slideId, body) === undefined) return;
    if (keptPages.current === null) {
      const pages: Array<BoardPageStep> = [];
      const seen = boardAgentTurnsSeen(shown);
      keptPages.current = pages;
      queueMicrotask(() => {
        keptPages.current = null;
        setHistory((current) => ({
          undo: boardHistoryWith(current.undo, { pages, seen }),
          redo: [],
        }));
      });
    }
    keptPages.current.push({ id: slideId, before, after: body });
  };
  // A new slide in a deck, after one of its slides, written at once: a board edit, nothing more.
  const addSlideAfter = (afterId: string, chosen?: string) => {
    if (!canEdit || onChange === undefined) return null;
    const deck = boardDeckOf(slideBoard, afterId);
    const deckBodies = deck.slides.map((slide) => slideBodyOf(slide) ?? "");
    const body =
      chosen ??
      slideFurnished(slideDefaultPage(deck.slides.length, slideDeckTheme(deckBodies)), deckBodies);
    const refusal =
      cannotAddSlides ??
      (usage.shown + body.length > ROOM_BOARD_MAX_ARTIFACT_TOTAL
        ? ROOM_BOARD_ARTIFACTS_FULL
        : null);
    if (refusal !== null) {
      toastManager.add({ type: "info", title: "This board is full", description: refusal });
      return null;
    }
    const spot = boardDeckSpot(slideBoard, deck, afterId);
    const section =
      spot.grow === undefined
        ? undefined
        : shown.notes.find((note) => note.id === spot.grow?.sectionId);
    if (section !== undefined && spot.grow !== undefined) {
      const size = spot.grow.size;
      changeNote(section, (current) => ({ ...current, size }));
    }
    moveNotesTo(spot.moves);
    const id = randomUUID();
    send(
      { kind: "note", id },
      settleBoardValue({
        id,
        text: "",
        x: spot.x,
        y: spot.y,
        kind: "artifact",
        slide: true,
        size: spot.size,
        ...(viewer === null ? {} : { guestId: viewer }),
      }),
    );
    lastCard.current = noteRef(id);
    setSlideDrafts((drafts) => new Map(drafts).set(id, { body, base: undefined }));
    const change: RoomBoardChange = { type: "artifact.write", noteId: id, body };
    void queueChange(noteRef(id), (retry) => onChange(change, retry), change);
    // Behind the slide editor the board stays put, its deck's name and first slide in view.
    if (slideEditor === null) {
      reveal({ x: spot.x, y: spot.y, width: spot.size.w, height: spot.size.h }, true);
    }
    return id;
  };
  // Slides added together after one of a deck's slides, as many as the board has room for.
  const addSlidesAfter = (afterId: string, bodies: ReadonlyArray<string>) => {
    if (!canEdit || onChange === undefined) return { added: [], why: cannotAdd };
    const fit = boardSlidesThatFit(
      bodies.map((body) => body.length),
      ROOM_BOARD_MAX_SLIDES - usage.slides,
      ROOM_BOARD_MAX_ARTIFACT_TOTAL - usage.shown,
    );
    const why =
      fit.full === "slides"
        ? `The board holds ${ROOM_BOARD_MAX_SLIDES} slides at most.`
        : fit.full === "room"
          ? ROOM_BOARD_ARTIFACTS_FULL
          : null;
    const ids = bodies.slice(0, fit.count).map(() => randomUUID());
    const placed = boardDeckSpots(slideBoard, boardDeckOf(slideBoard, afterId), afterId, ids);
    const grow = placed.grow;
    const section =
      grow === undefined ? undefined : shown.notes.find((note) => note.id === grow.sectionId);
    if (section !== undefined && grow !== undefined) {
      changeNote(section, (current) => ({ ...current, size: grow.size }));
    }
    moveNotesTo(placed.moves);
    placed.spots.forEach((spot, index) => {
      const body = bodies[index] ?? "";
      send(
        { kind: "note", id: spot.id },
        settleBoardValue({
          id: spot.id,
          text: "",
          x: spot.x,
          y: spot.y,
          kind: "artifact",
          slide: true,
          size: spot.size,
          ...(viewer === null ? {} : { guestId: viewer }),
        }),
      );
      setSlideDrafts((drafts) => new Map(drafts).set(spot.id, { body, base: undefined }));
      const change: RoomBoardChange = { type: "artifact.write", noteId: spot.id, body };
      void queueChange(noteRef(spot.id), (retry) => onChange(change, retry), change);
    });
    const first = placed.spots[0];
    if (first !== undefined) {
      lastCard.current = noteRef(first.id);
      if (slideEditor === null) {
        reveal({ x: first.x, y: first.y, width: first.size.w, height: first.size.h }, true);
      }
    }
    return { added: ids, why };
  };
  // A section titled "Slides" holding a starter deck, opened in the editor.
  const addSlides = (wanted?: BoardPoint, starter: SlideStarter = SLIDE_STARTERS[0]!) =>
    addDeck(starter.pages(), starter.id === "blank" ? "Slides" : starter.name, wanted, true)?.[0] ??
    null;
  // A section named `name` holding these slides, four to a row, room for one more: one undo step.
  const addDeck = (
    allPages: ReadonlyArray<string>,
    name: string,
    wanted: BoardPoint | undefined,
    open: boolean,
  ) => {
    if (!canEdit || onChange === undefined || cannotAddDeck !== null) return null;
    let left = ROOM_BOARD_MAX_ARTIFACT_TOTAL - usage.shown;
    const pages: Array<string> = [];
    for (const page of allPages.slice(0, ROOM_BOARD_MAX_SLIDES - usage.slides)) {
      left -= page.length;
      if (left < 0) break;
      pages.push(page);
    }
    if (pages.length === 0) {
      toastManager.add({
        type: "info",
        title: "This board is full",
        description: ROOM_BOARD_ARTIFACTS_FULL,
      });
      return null;
    }
    const pad = 32;
    const title = 40;
    const gap = 24;
    const columns = 4;
    const rows = Math.ceil((pages.length + 1) / columns);
    const size = {
      w: pad * 2 + BOARD_SLIDE_CARD_SIZE.w * columns + gap * (columns - 1),
      h: title + pad * 2 + BOARD_SLIDE_CARD_SIZE.h * rows + gap * (rows - 1),
    };
    const at = wanted ?? freeSpot(undefined, size, false);
    const sectionId = randomUUID();
    send(
      { kind: "note", id: sectionId },
      settleBoardValue({
        id: sectionId,
        text: name,
        x: at.x,
        y: at.y,
        size,
        section: true,
        ...(viewer === null ? {} : { guestId: viewer }),
      }),
    );
    const ids = pages.map((body, index) => {
      const id = randomUUID();
      send(
        { kind: "note", id },
        settleBoardValue({
          id,
          text: "",
          x: at.x + pad + (index % columns) * (BOARD_SLIDE_CARD_SIZE.w + gap),
          y: at.y + title + pad + Math.floor(index / columns) * (BOARD_SLIDE_CARD_SIZE.h + gap),
          kind: "artifact",
          slide: true,
          size: BOARD_SLIDE_CARD_SIZE,
          ...(viewer === null ? {} : { guestId: viewer }),
        }),
      );
      setSlideDrafts((drafts) => new Map(drafts).set(id, { body, base: undefined }));
      const change: RoomBoardChange = { type: "artifact.write", noteId: id, body };
      void queueChange(noteRef(id), (retry) => onChange(change, retry), change);
      return id;
    });
    const first = ids[0]!;
    lastCard.current = noteRef(first);
    reveal({ x: at.x, y: at.y, width: size.w, height: size.h }, true);
    if (open) setSlideEditor({ slideId: first, sectionId });
    return ids;
  };
  // A deck brought in from a PowerPoint or PDF file, where it was dropped or in a free spot.
  const importAt = useRef<BoardPoint | undefined>(undefined);
  const importInput = useRef<HTMLInputElement>(null);
  const addImportedDeck = useStableCallback(
    (name: string, pages: ReadonlyArray<string>) =>
      addDeck(pages, name, importAt.current, false)?.length ?? null,
  );
  const slideImport = useSlideImport({ upload: uploadSlidePicture, onAdd: addImportedDeck });
  const importDeck = (file: File, at?: BoardPoint) => {
    if (cannotAddDeck !== null) {
      toastManager.add({
        type: "info",
        title: "Could not bring in the deck",
        description: cannotAddDeck,
      });
      return;
    }
    importAt.current = at;
    slideImport.start(file, {
      slides: ROOM_BOARD_MAX_SLIDES - usage.slides,
      characters: ROOM_BOARD_MAX_ARTIFACT_TOTAL - usage.shown,
    });
  };
  // A slide dropped on another in its deck takes that one's place, the rest moving along.
  const slideDropOrder = (note: RoomBoardNote) => {
    const key = noteRef(note.id);
    const before = gestureFrom.current.get(key);
    const after = held.current.get(key);
    if (
      slideBodyOf(note) === undefined ||
      before === undefined ||
      before === null ||
      !("text" in before) ||
      after === undefined ||
      !("text" in after)
    ) {
      return undefined;
    }
    const deck = boardDeckOf(
      {
        ...slideBoard,
        notes: slideBoard.notes.map((each) =>
          each.id === note.id ? { ...each, x: before.x, y: before.y } : each,
        ),
      },
      note.id,
    );
    const to = boardDeckDropIndex(deck, note.id, after);
    return to === null ? undefined : () => moveSlide(deck, note.id, to);
  };
  const moveNotesTo = (moves: ReadonlyArray<BoardDeckMove>) => {
    for (const move of moves) {
      const note = shown.notes.find((candidate) => candidate.id === move.noteId);
      if (note !== undefined) changeNote(note, (current) => ({ ...current, x: move.x, y: move.y }));
    }
  };
  const moveSlide = (deck: BoardDeck, slideId: string, toIndex: number) =>
    moveNotesTo(boardDeckMoves(deck, slideId, toIndex));
  const slideEditorDeck = slideEditor === null ? undefined : deckOfOpen(slideEditor);
  const presentedDeck = presenting === null ? undefined : deckOfOpen(presenting);
  // What the editor says of an agent on a slide: this person's reply set aside, or the latest
  // version an agent's reply wrote over another, which one step takes back.
  const slideAgentOf = (slide: RoomBoardNote): Pick<SlideEditorSlide, "agent" | "setAside"> => {
    const source = roomArtifactSource(shown, slide.id) ?? slide;
    const artifact = source.artifact;
    if (isOwnReplySetAside(source.replySetAside, viewer, artifact?.updatedAt)) {
      return { setAside: SLIDE_REPLY_SET_ASIDE };
    }
    if (artifact === undefined || artifact.byHand === true || artifact.previous === undefined) {
      return {};
    }
    const who = boardAgentName(people, artifact.guestId);
    return {
      agent: {
        who: who.charAt(0).toUpperCase() + who.slice(1),
        before: artifact.previous.body,
        undo: restoreOf(source),
      },
    };
  };
  const deckSlides = (deck: BoardDeck): Array<SlideEditorSlide> =>
    deck.slides.map((slide) => ({
      id: slide.id,
      body: slideBodyOf(slide) ?? "",
      removable: isRoomCardOwnedBy(slide, viewer),
      ...slideAgentOf(slide),
      ...(slide.restored === undefined
        ? {}
        : {
            restored: {
              n: slide.restored.n,
              by:
                slide.restored.guestId === (viewer ?? undefined)
                  ? null
                  : boardPersonName(people, slide.restored.guestId),
            },
          }),
    }));
  // Anyone who can see the board can download its decks, as they can its other exports.
  const exportSlides = (noteId: string, kind: SlideExportKind) => {
    const deck = slidePlaces.get(noteId)?.deck;
    if (deck !== undefined) slideExport.start(kind, deck.title, deckSlides(deck));
  };
  const exportActions = (noteId: string): ReadonlyArray<CardAction> => [
    { label: "Download slides as PDF", run: () => exportSlides(noteId, "pdf") },
    { label: "Download slides as PowerPoint", run: () => exportSlides(noteId, "pptx") },
  ];
  const slideCardOf = (note: RoomBoardNote): BoardSlideCard | undefined => {
    const body = slideBodyOf(note);
    if (body === undefined) return undefined;
    const place = slidePlaces.get(note.id);
    const writes = canEdit && onChange !== undefined;
    return {
      body,
      page: slideWithNumber(body, place?.shown ?? null),
      number: place?.number ?? 1,
      title: boardSlideTitle(body),
      onEdit: writes ? () => openSlideEditor(note.id) : undefined,
      onPresent: () => presentSlides(note.id),
      onAddAfter:
        writes && cannotAddSlides === null
          ? (body) => void addSlideAfter(note.id, body)
          : undefined,
      themeId:
        place === undefined
          ? undefined
          : () => slideDeckTheme(place.deck.slides.map((slide) => slideBodyOf(slide) ?? "")),
      last: place?.deck.slides.at(-1)?.id === note.id,
      skipped: slideSkipped(body),
      comments: slideComments.get(note.id),
    };
  };
  // The keys act on a tool's new card next, so what was selected before lets go. A section
  // selected alone stays: the next card added by key lands in it.
  const letGoForNewCard = () =>
    setSelection((current) => {
      const [only] = current;
      return current.size === 0 || (current.size === 1 && only !== undefined && isSectionRef(only))
        ? current
        : NO_SELECTION;
    });
  /**
   * Adds a tool's card at `at`, kept in the part of the view the floating chrome leaves; caret in
   * it. `clear` when `at` was only pointed at, as by a key: it goes beside a card already there.
   */
  const addToolCard = (
    tool: ArmedCardTool,
    at: BoardPoint | null,
    shape = armedShape,
    clear = false,
  ) => {
    letGoForNewCard();
    if (tool === "shape" || tool === "text") {
      const fields = boardNewShapeOrText(tool, shape);
      const size = fields.size ?? BOARD_NEW_TEXT_SIZE;
      const wanted =
        at === null
          ? freeSpot(undefined, size)
          : boardPointedSpot(size, at, seenRect(), clear ? takenRects() : []);
      addAndType(() => (!canEdit || full ? null : newNote(fields, wanted)));
      return;
    }
    const size =
      tool === "section"
        ? BOARD_SECTION_SIZE
        : boardNewNoteSize(tool === "task" ? "task" : undefined);
    // Notes and tasks land where tapped. A default-sized section looks for clear space nearby.
    const obstacles =
      tool === "section"
        ? [...takenRects(), ...drawnSections().map(({ rect }) => rect)]
        : clear
          ? takenRects()
          : [];
    const wanted = at === null ? undefined : boardPointedSpot(size, at, seenRect(), obstacles);
    addAndType(() =>
      tool === "section"
        ? addSection(undefined, wanted)
        : addCard(tool === "task" ? { kind: "task" } : {}, wanted),
    );
  };
  // A page or agent box from its tool: added in view, its name ready to type.
  const addToolWindow = (kind: "artifact" | "thread") => {
    letGoForNewCard();
    addAndType(() => addCard({ kind }));
  };
  const selectedNotes = selectedItems.flatMap(({ value }) => ("id" in value ? [value] : []));
  const canDuplicate = canEdit && cards === undefined && selectedNotes.some(isBoardCopyable);
  // The cards drawn over a section, as a section's drag carries them.
  const sectionContents = (section: RoomBoardNote) => {
    const key = noteRef(section.id);
    const element = drawnItem(key);
    if (element === null) return [];
    const items = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin])",
      ) ?? []),
    ].map((item) => ({ ref: item.dataset.boardItem ?? "", rect: drawnRect(item) }));
    return boardItemsCentredIn(items, drawnRect(element), key).flatMap((ref) =>
      ref.startsWith("note:") ? [ref.slice("note:".length)] : [],
    );
  };
  // What the selection copies, with what is in its sections, each card as it is drawn now.
  const copyOfSelection = () =>
    boardCopyOfSelection({
      board: shown,
      selected: selectedNotes,
      inSection: sectionContents,
      rectOf: (id) => {
        const element = drawnItem(noteRef(id));
        return element === null ? null : drawnRect(element);
      },
      pageOf: (note) => slideBodyOf(note) ?? roomArtifactSource(shown, note.id)?.artifact?.body,
    });
  const roomLeft = (): BoardRoomLeft => ({
    maxCards,
    cards: maxCards - usage.cards,
    pages: ROOM_BOARD_MAX_ARTIFACTS - usage.pages,
    slides: ROOM_BOARD_MAX_SLIDES - usage.slides,
    characters: ROOM_BOARD_MAX_ARTIFACT_TOTAL - usage.shown,
    lines: ROOM_BOARD_MAX_EDGES - edges.length,
  });
  // Pasted or duplicated cards land together, clear of the cards there (and of sections, when
  // they bring one), with their pages, their lines, and say what did not fit: one undo step.
  const landPaste = (
    plan: BoardPastePlan,
    place: (bounds: BoardRect, taken: ReadonlyArray<BoardRect>) => BoardPoint,
    action?: "Added",
  ): BoardRect | null => {
    const bounds = boardBounds(plan.cards.map(({ rect }) => rect));
    const said = boardPasteSaid(plan, action);
    if (said !== null) {
      toastManager.add({ type: "info", title: said.title, description: said.description });
    }
    if (!canEdit || onChange === undefined || bounds === null) return null;
    const sections = plan.cards.some(({ note }) => note.section === true)
      ? shown.notes.filter((note) => note.section === true).map(boardNoteRect)
      : [];
    const spot = place(bounds, [...takenRects(), ...sections]);
    const dx = spot.x - bounds.x;
    const dy = spot.y - bounds.y;
    for (const { note, page } of plan.cards) {
      send(
        { kind: "note", id: note.id },
        settleBoardValue({ ...note, x: note.x + dx, y: note.y + dy }),
      );
      if (page === undefined) continue;
      if (isBoardSlide(page)) {
        setSlideDrafts((drafts) => new Map(drafts).set(note.id, { body: page, base: undefined }));
      } else pastedPages.current.add(note.id);
      const change: RoomBoardChange = { type: "artifact.write", noteId: note.id, body: page };
      void queueChange(noteRef(note.id), (retry) => onChange(change, retry), change);
    }
    for (const line of plan.lines) {
      const queue = boardChangeQueueKey(shown, { kind: "edge", id: line.id }, line);
      send({ kind: "edge", id: line.id }, line, [queue, line.from, line.to]);
    }
    setSelection(new Set(plan.cards.map(({ note }) => noteRef(note.id))));
    const placed = { ...spot, width: bounds.width, height: bounds.height };
    reveal(placed, true);
    return placed;
  };
  // Copying a mixed selection says what it left out, as Delete does.
  const copySkipped = (considered: ReadonlyArray<RoomBoardNote>) =>
    boardCopySkipped(
      considered,
      selectedItems.filter(({ target }) => target.kind === "card").length,
    );
  const sayCopied = (considered: ReadonlyArray<RoomBoardNote>, copied: number) => {
    const skipped = copySkipped(considered);
    if (skipped !== null) {
      toastManager.add({ type: "info", title: `Copied ${copied}`, description: skipped });
    }
  };
  const duplicateSelection = () => {
    if (!canDuplicate) return;
    const { copy, considered } = copyOfSelection();
    if (copy.cards.length === 0) return;
    sayCopied(considered, copy.cards.length);
    landPaste(
      boardPastePlan(copy, roomLeft(), viewer, randomUUID, slidePageRenewed),
      boardDuplicateSpot,
    );
  };
  /** A blank note of the same kind, paint and size just right of `note`, selected; null if none fits. */
  const addNextNote = (note: RoomBoardNote) => {
    const element = drawnItem(noteRef(note.id));
    if (!canEdit || full || !followsOn(note) || element === null) return null;
    const from = drawnRect(element);
    const size = note.size ?? boardNewNoteSize(note.kind);
    const id = randomUUID();
    const value = settleBoardValue({
      id,
      text: "",
      ...boardNextNoteSpot(from, size, takenRects()),
      ...(viewer === null ? {} : { guestId: viewer }),
      ...(note.kind === undefined ? {} : { kind: note.kind }),
      ...(note.size === undefined ? {} : { size: note.size }),
      ...(note.color === undefined ? {} : { color: note.color }),
    });
    send({ kind: "note", id }, value);
    lastCard.current = noteRef(id);
    if (note.kind === undefined) {
      justAdded.current = id;
      agentActivity.store.setDown(id);
    }
    setSelection(new Set([noteRef(id)]));
    reveal({ x: value.x, y: value.y, width: size.w, height: size.h }, true);
    return id;
  };
  const viewCentre = () => {
    const within = visibleBoardRect(
      view,
      boardAreaOf(surfaceRef.current) ?? { width: 0, height: 0 },
    );
    return { x: within.x + within.width / 2, y: within.y + within.height / 2 };
  };
  /** Copies the selection's cards, saying what it left out: the forms to put on the clipboard. */
  const copyCards = (say = true) => {
    const copying = canDuplicate ? copyOfSelection() : null;
    if (copying === null || copying.copy.cards.length === 0) return null;
    if (say) sayCopied(copying.considered, copying.copy.cards.length);
    return {
      forms: rememberBoardCopy(copying.copy),
      copied: copying.copied,
      skipped: copySkipped(copying.considered),
    };
  };
  const copySelection = (event: ClipboardEvent<HTMLDivElement>) => {
    // Text someone selected on a card or in a field is theirs to copy.
    if (!isBoardKey(event.target) || !window.getSelection()?.isCollapsed) return;
    const copied = copyCards();
    if (copied === null) return;
    event.preventDefault();
    writeBoardClipEvent(event.clipboardData, copied.forms);
  };
  // A cut copies, then deletes what was copied that this person may delete and Undo can put back.
  const cutSelection = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!isBoardKey(event.target) || !window.getSelection()?.isCollapsed) return;
    const copied = copyCards(false);
    if (copied === null) return;
    event.preventDefault();
    writeBoardClipEvent(event.clipboardData, copied.forms);
    const theirs = copied.copied.filter((note) => !isRoomCardOwnedBy(note, viewer));
    const kept = copied.copied.filter(
      (note) => isRoomCardOwnedBy(note, viewer) && !noteRestorable(note),
    );
    const going = copied.copied.filter(
      (note) => isRoomCardOwnedBy(note, viewer) && noteRestorable(note),
    );
    const steps =
      going.length === 0
        ? undefined
        : removeNotes(
            going.map(({ id }) => id),
            "quietly",
          );
    const left = [
      theirs.length === 0
        ? null
        : `Left ${theirs.length} that ${theirs.length === 1 ? "is" : "are"} someone else's.`,
      kept.length === 0
        ? null
        : `Left ${kept.length} ${kept.length === 1 ? "page" : "pages"}: Undo could not bring ${kept.length === 1 ? "it" : "them"} back. Delete ${kept.length === 1 ? "it" : "them"} instead.`,
      copied.skipped,
    ].filter((line) => line !== null);
    const toast = toastManager.add({
      type: "info",
      title: going.length === 0 ? "Copied, nothing cut" : `Cut ${going.length}`,
      ...(left.length === 0 ? {} : { description: left.join(" ") }),
      ...(steps === undefined
        ? {}
        : {
            actionProps: {
              children: "Undo",
              onClick: () => {
                toastManager.close(toast);
                undoDeletion(steps);
              },
            },
          }),
    });
    if (steps !== undefined) offerHistoryStep(toast, (current) => isNewestDeletion(current, steps));
  };
  // The part of the board people see, clear of the chrome floating over it.
  const seenRect = (): BoardRect => {
    const seen = visibleBoardRect(view, boardAreaOf(surfaceRef.current) ?? { width: 0, height: 0 });
    const cover = chromeCoverOf(surfaceRef.current);
    const left = cover.left / view.zoom;
    const within =
      seen.width - left < seen.width / 2
        ? seen
        : { ...seen, x: seen.x + left, width: seen.width - left };
    const height = within.height - (cover.top + cover.bottom) / view.zoom;
    return height < within.height / 2
      ? within
      : { ...within, y: within.y + cover.top / view.zoom, height };
  };
  /** Where something pasted or dropped lands: at the pointer when it points into view, else mid-view. */
  const pointedSpot = (size: RoomBoardSize, pointer: BoardPoint | null) =>
    boardPointedSpot(size, pointer, seenRect(), takenRects());
  /** A card just pasted or dropped becomes the selection, so the person sees what came in. */
  const selectAdded = (id: string | null) => {
    if (id === null) return;
    setSelection(new Set([noteRef(id)]));
    lastCard.current = noteRef(id);
  };
  /**
   * Puts what was copied on the board at `pointer` when it points into view, else mid-view, clear
   * of every card, and selects it; says whether it took it.
   */
  const pasteData = (data: BoardPasteData, pointer: BoardPoint | null): boolean => {
    if (!canEdit) return false;
    const copy = cards === undefined ? boardClipOf(data) : null;
    if (copy === null) {
      const image = cards === undefined ? boardPastedImage(data) : null;
      const meeting =
        image === null && cards === undefined ? parseScribeMeetingNote(data.text) : null;
      if (meeting !== null) {
        landMeeting(meeting, pointer);
        return true;
      }
      if (image === null) return pasteText(data.text, pointer);
      addImages([{ file: image, name: "" }], pointer);
      return true;
    }
    // A slide's page and an image card name images, which come along to be kept with this board.
    const pages = copy.cards.flatMap(({ page }) => (page === undefined ? [] : [page]));
    const images = copy.cards.flatMap(({ image, url }) =>
      image === undefined || url === undefined ? [] : [url],
    );
    const named = [...pages, ...images];
    const brought = named.length === 0 ? null : (copySlidePictures?.(named) ?? null);
    if (brought === null) {
      pasteCopy(copy, pointer);
      return true;
    }
    void brought.then(
      (moved) => {
        let at = 0;
        const next = () => moved[at++];
        const withPages = copy.cards.map((card) =>
          card.page === undefined ? card : { ...card, page: next() ?? card.page },
        );
        pasteCopy(
          {
            ...copy,
            cards: withPages.map((card) =>
              card.image === undefined || card.url === undefined
                ? card
                : { ...card, url: next() ?? card.url },
            ),
          },
          pointer,
        );
      },
      () => pasteCopy(copy, pointer),
    );
    return true;
  };
  /**
   * Images pasted or dropped: made ready, kept with the board, then put down at their own shape in
   * a row from where they were pointed at, as many as the board has room for. A board on someone's
   * computer keeps no images, so it says so.
   */
  const addImages = (
    files: ReadonlyArray<{ readonly file: Blob; readonly name: string }>,
    pointer: BoardPoint | null,
  ) => {
    if (!canEdit || files.length === 0) return;
    if (full) return sayImageNotAdded(ROOM_BOARD_FULL);
    const upload = uploadSlidePicture;
    if (upload === undefined) {
      return sayImageNotAdded(
        "This board cannot keep pictures because it runs on someone's computer.",
      );
    }
    const fits = files.slice(0, Math.max(0, roomLeft().cards));
    const left = files.length - fits.length;
    if (left > 0) sayImagesLeftOut(left);
    void (async () => {
      // One at a time, as a large photo takes a lot of memory to make ready; kept side by side.
      const keeping: Array<Promise<LandingImage | null>> = [];
      for (const { file, name } of fits) {
        const ready = await prepareSlidePicture(file, true);
        if ("problem" in ready) {
          sayImageNotAdded(ready.problem);
          continue;
        }
        keeping.push(
          upload(ready.image).then((kept) => {
            if ("problem" in kept) {
              sayImageNotAdded(kept.problem);
              return null;
            }
            return { src: kept.src, image: { w: ready.width, h: ready.height }, name };
          }),
        );
      }
      const kept = (await Promise.all(keeping)).filter((image) => image !== null);
      landImages(kept, pointer);
    })();
  };
  const sayImageNotAdded = (problem: string) => {
    toastManager.add({ type: "error", title: "Image not added", description: problem });
  };
  const sayImagesLeftOut = (count: number) => {
    toastManager.add({
      type: "info",
      title: `${count === 1 ? "1 image" : `${count} images`} did not fit: the board is full`,
    });
  };
  // Lands once the images are kept, so it reads the board as it is then.
  const landImages = useStableCallback(
    (images: ReadonlyArray<LandingImage>, pointer: BoardPoint | null) => {
      if (!canEdit || images.length === 0) return;
      const fits = images.slice(0, Math.max(0, roomLeft().cards));
      if (fits.length < images.length) sayImagesLeftOut(images.length - fits.length);
      if (fits.length === 0) return;
      const sizes = fits.map(({ image }) => boardImageCardSize(image));
      const spots = boardDroppedImageSpots(sizes, pointer, seenRect(), takenRects());
      const ids = fits.map(({ src, image, name }, index) => {
        const id = randomUUID();
        send(
          { kind: "note", id },
          settleBoardValue({
            id,
            text: name.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH),
            ...spots[index]!,
            ...(viewer === null ? {} : { guestId: viewer }),
            kind: "link",
            url: src,
            image,
            size: sizes[index]!,
          }),
        );
        return id;
      });
      setSelection(new Set(ids.map(noteRef)));
      lastCard.current = noteRef(ids.at(-1)!);
      const bounds = boardBounds(
        spots.map((at, index) => ({ ...at, width: sizes[index]!.w, height: sizes[index]!.h })),
      );
      if (bounds !== null) reveal(bounds, true);
    },
  );
  /**
   * A Scribe meeting note pasted or dropped: one section of its decisions, action items and
   * shout-outs, as this person's cards and one undo step. The rest of the note stays off the
   * board, and no agent hears of it.
   */
  const landScribe = useStableCallback((meeting: ScribeMeetingNote, pointer: BoardPoint | null) => {
    if (!canEdit || onChange === undefined) return;
    const assignable: ReadonlyArray<BoardScribePerson> = [
      ...(ownerAssignable && ownerName !== undefined ? [{ name: ownerName }] : []),
      ...guests.map((guest) => ({ guestId: guest.id, name: guest.name })),
    ];
    const { cards: added, ...plan } = boardScribePlan({
      note: meeting,
      cardsLeft: maxCards - usage.cards,
      viewer,
      people: assignable,
      // A board on someone's computer may be kept by an earlier Tinkjam.
      older: cloud === undefined,
      newId: randomUUID,
    });
    landPaste(
      { cards: added, lines: [], wanted: added.length, why: null, linesLeftOut: 0 },
      (bounds, taken) =>
        boardPointedSpot({ w: bounds.width, h: bounds.height }, pointer, seenRect(), taken),
    );
    toastManager.add(boardScribeSaid(plan, maxCards));
  });
  // A note of a call the person's agent can read: it offers to write the notes from the transcript.
  const landMeeting = (meeting: ScribeMeetingNote, pointer: BoardPoint | null) => {
    if (boardMeetings.offerNotes?.(meeting, () => landScribe(meeting, pointer)) !== true) {
      landScribe(meeting, pointer);
    }
  };
  // A markdown file that is not a Scribe meeting note goes on as a dropped file did before.
  const addMarkdownFile = (file: File, pointer: BoardPoint | null, otherwise: () => void) => {
    void file.text().then(
      (text) => {
        const meeting = parseScribeMeetingNote(text);
        if (meeting === null) otherwise();
        else landMeeting(meeting, pointer);
      },
      () => otherwise(),
    );
  };
  // Lands after any images were brought, so it reads the board as it is then.
  const pasteCopy = useStableCallback(
    (copy: BoardCopy, pointer: BoardPoint | null, action?: "Added") =>
      landPaste(
        boardPastePlan(copy, roomLeft(), viewer, randomUUID, slidePageRenewed),
        (bounds, taken) =>
          boardPointedSpot({ w: bounds.width, h: bounds.height }, pointer, seenRect(), taken),
        action,
      ),
  );
  const pasteText = (text: string, pointer: BoardPoint | null): boolean => {
    if (!canEdit) return false;
    const url = boardUrlIn(text);
    // A pull request pasted on a room's board shows itself, live, instead of as a plain link.
    const pullRequest =
      url === null || cards !== undefined || !holds.windows || pullRequestsFull
        ? null
        : roomPullRequestOf(url);
    if (pullRequest !== null) {
      selectAdded(
        addCard(
          { kind: "pull-request", url: pullRequest.url },
          pointedSpot(boardNewNoteSize("pull-request"), pointer),
        ),
      );
      return true;
    }
    if (url !== null) {
      selectAdded(addLink(url, pointedSpot(boardNewNoteSize("link", url), pointer)));
      return true;
    }
    if (text.trim() === "" || full) return false;
    selectAdded(
      newNote(
        { text: text.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH) },
        pointedSpot(boardNewNoteSize(undefined), pointer),
      ),
    );
    return true;
  };
  // Whether the pointer is over the board now: a paste after it left lands mid-view.
  const pointerOver = useRef(false);
  // N, T or S pressed with the pointer on the board adds the card under the pointer, or beside
  // the card already there.
  const addAtPointer = (
    tool: ArmedCardTool,
    atPointer: boolean | undefined,
    shape: RoomBoardShape = armedShape,
  ) =>
    addToolCard(
      tool,
      atPointer === true && pointerOver.current ? lastPointer.current : null,
      shape,
      true,
    );
  const pasteOnBoard = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!isBoardKey(event.target)) return;
    const data = boardPasteDataOf(event.clipboardData);
    if (pasteData(data, pointerOver.current ? lastPointer.current : null)) event.preventDefault();
  };
  // A link dragged in from a browser tab or another app lands as a card where it is dropped. A
  // drop on a text field is that field's.
  const takesDrop = (event: DragEvent<HTMLDivElement>) =>
    canEdit &&
    !full &&
    isBoardKey(event.target) &&
    ["text/uri-list", "text/plain"].some((type) => event.dataTransfer.types.includes(type));
  // A PowerPoint or PDF file dropped anywhere on the board comes in as a deck.
  const takesDeckDrop = (event: DragEvent<HTMLDivElement>) =>
    cards === undefined && canEdit && isBoardKey(event.target) && draggingDeck(event.dataTransfer);
  // An image file dropped on the board comes in as an image card where it lands.
  const takesImageDrop = (event: DragEvent<HTMLDivElement>) =>
    cards === undefined &&
    canEdit &&
    isBoardKey(event.target) &&
    draggingFiles(event.dataTransfer) &&
    Array.from(event.dataTransfer.items).some(
      (item) => item.kind === "file" && item.type.startsWith("image/"),
    );
  // A markdown file may be a Scribe meeting note, which comes in as a section of what was decided.
  const takesMarkdownDrop = (event: DragEvent<HTMLDivElement>) =>
    cards === undefined &&
    canEdit &&
    isBoardKey(event.target) &&
    draggingFiles(event.dataTransfer) &&
    (draggingMarkdown(event.dataTransfer) || markdownFileOf(event.dataTransfer) !== null);
  const dragOverBoard = (event: DragEvent<HTMLDivElement>) => {
    if (takesImageDrop(event) || takesDeckDrop(event) || takesMarkdownDrop(event)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      return;
    }
    if (!takesDrop(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const dropOnBoard = (event: DragEvent<HTMLDivElement>) => {
    const images = takesImageDrop(event) ? pictureFilesOf(event.dataTransfer) : [];
    if (images.length > 0) {
      event.preventDefault();
      addImages(
        images.map((file) => ({ file, name: file.name })),
        pointerOnBoard(event),
      );
      return;
    }
    const deck = takesDeckDrop(event);
    const markdown =
      deckFileOf(event.dataTransfer) === null && takesMarkdownDrop(event)
        ? markdownFileOf(event.dataTransfer)
        : null;
    if (markdown !== null) {
      event.preventDefault();
      const at = pointerOnBoard(event);
      addMarkdownFile(markdown, at, () => {
        if (deck) importDeck(markdown, at ?? undefined);
      });
      return;
    }
    if (deck) {
      event.preventDefault();
      // Anything else gets a word on what can come in.
      const file = deckFileOf(event.dataTransfer) ?? event.dataTransfer.files[0];
      if (file !== undefined) importDeck(file, pointerOnBoard(event) ?? undefined);
      return;
    }
    if (!takesDrop(event)) return;
    const listed = event.dataTransfer
      .getData("text/uri-list")
      .split(/\r?\n/)
      .find((line) => line.trim() !== "" && !line.startsWith("#"));
    const url = boardUrlIn(listed ?? event.dataTransfer.getData("text/plain"));
    const at = pointerOnBoard(event);
    if (url === null || at === null) return;
    event.preventDefault();
    selectAdded(addLink(url, pointedSpot(boardNewNoteSize("link", url), at)));
  };
  /**
   * A plain note centred on `at`, in this viewer's last colour: exactly there when `exact`, as for
   * a double-click, else as near as it fits beside what is there.
   */
  const noteAt = (at: BoardPoint, text = "", exact = false) => {
    if (!canEdit || full) return null;
    const size = boardNewNoteSize(undefined);
    return newNote(
      { text },
      exact
        ? { x: Math.round(at.x - size.w / 2), y: Math.round(at.y - size.h / 2) }
        : placeBoardItem(size, at, takenRects()),
    );
  };
  // Plain notes in the selection, which its colour control recolours together.
  const colorable = selectedNotes.filter(
    (note) =>
      note.kind === undefined &&
      note.pinnedTo === undefined &&
      note.section !== true &&
      note.textStyle === undefined,
  );
  const taskable = canMakeTasks ? selectedNotes.filter(boardNoteCanBeTask) : [];
  const paintOf = (note: RoomBoardNote) =>
    note.shape === undefined ? (note.color ?? "yellow") : boardShapeFill(note);
  const firstColor = colorable[0] === undefined ? "yellow" : paintOf(colorable[0]);
  const sharedColor = colorable.every((note) => paintOf(note) === firstColor)
    ? firstColor
    : undefined;
  const selectedText = selectedNotes.flatMap((note) =>
    note.textStyle === undefined ? [] : [note.textStyle],
  );
  const restyleText = (change: (style: RoomBoardTextStyle) => RoomBoardTextStyle) => {
    for (const note of selectedNotes) {
      if (note.textStyle === undefined) continue;
      changeNote(note, (current) =>
        current.textStyle === undefined
          ? current
          : { ...current, ...restyleBoardText(current, change(current.textStyle)) },
      );
    }
  };
  const colorSelection = (color: RoomBoardNoteColor) => {
    setNoteColor(color);
    for (const note of colorable) changeNote(note, (current) => ({ ...current, color }));
  };
  /**
   * Lays these items out as Tidy does, most-voted first when `byVotes`, as one undo step. In a
   * section, the grid fills it from its top-left and the section grows to keep it inside.
   */
  const tidyItems = (
    chosen: ReadonlyArray<BoardSelected>,
    byVotes = false,
    section?: { readonly note: RoomBoardNote; readonly rect: BoardRect },
  ) => {
    if (!canEdit) return;
    const items = chosen.flatMap((item) => {
      const element = drawnItem(boardEditKey(item.target));
      return element === null
        ? []
        : [{ ...item, ref: boardEditKey(item.target), rect: drawnRect(element) }];
    });
    if (items.length < (section === undefined ? 2 : 1)) return;
    const order = byVotes
      ? (inOrder: ReadonlyArray<(typeof items)[number]>) =>
          boardByVotes(inOrder, ({ value }) => ("text" in value ? boardVoteCount(value) : 0))
      : undefined;
    const taken = () =>
      [
        ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
          "[data-board-item]:not([data-board-section])",
        ) ?? []),
      ].flatMap((element) =>
        items.some((item) => item.ref === element.dataset.boardItem) ? [] : [drawnRect(element)],
      );
    const laid =
      section === undefined
        ? { places: boardTidy(items, taken(), order), size: null, fits: true }
        : boardTidySection(items, section.rect, order);
    if (section?.note.locked === true && !laid.fits) {
      toastManager.add({
        type: "info",
        title: "This section is locked",
        description: "Unlock it to make room.",
      });
      return;
    }
    for (const { ref, x, y } of laid.places) {
      const item = items.find((candidate) => candidate.ref === ref);
      if (item === undefined) continue;
      const now = "text" in item.value ? noteNow(item.value) : item.value;
      send(item.target, settleBoardValue({ ...now, x, y }));
    }
    if (
      section !== undefined &&
      laid.size !== null &&
      (laid.size.w > section.rect.width || laid.size.h > section.rect.height)
    ) {
      send(
        { kind: "note", id: section.note.id },
        settleBoardValue({ ...noteNow(section.note), size: laid.size }),
      );
      // What the grown section would cover moves down, in the same undo step.
      const self = noteRef(section.note.id);
      const others = [
        ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
          "[data-board-item]:not([data-board-pin])",
        ) ?? []),
      ].flatMap((element) => {
        const ref = element.dataset.boardItem ?? "";
        return ref === self || items.some((item) => item.ref === ref)
          ? []
          : [
              {
                ref,
                rect: drawnRect(element),
                section: element.hasAttribute("data-board-section"),
              },
            ];
      });
      const grown = { ...section.rect, width: laid.size.w, height: laid.size.h };
      const pushed = boardPushedBelow(section.rect, grown, others);
      for (const { target, value } of boardSelectionItems(shown, positions, pushed.refs)) {
        const now = "text" in value ? noteNow(value) : value;
        send(target, settleBoardValue({ ...now, y: now.y + pushed.dy }));
      }
    }
  };
  // The sections where the browser drew them, but those in `leaving`.
  const drawnSections = (leaving: ReadonlySet<string> = NO_SELECTION) =>
    shown.notes.flatMap((note) => {
      if (note.section !== true || leaving.has(noteRef(note.id))) return [];
      const element = drawnItem(noteRef(note.id));
      return element === null ? [] : [{ note, rect: drawnRect(element) }];
    });
  // A selection that sits wholly in one section is tidied inside it, not moved out of it.
  const sectionOfSelection = () =>
    boardSectionHolding(
      drawnSections(selected),
      selectedItems.flatMap((item) => {
        const element = drawnItem(boardEditKey(item.target));
        if (element === null) return [];
        const rect = drawnRect(element);
        return [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }];
      }),
    );
  const tidySelection = () => tidyItems(selectedItems, false, sectionOfSelection());
  // Lines the selection up or spaces it out, sent as Tidy sends, in one undo step. A section
  // takes what sits over it; a card over a selected section moves with it.
  const arrangeSelection = (how: BoardArrangement) => {
    if (!canEdit || selectedItems.length < 2) return;
    const groups = new Map(
      selectedItems.map((item) => [boardEditKey(item.target), sectionGroup(item.target) ?? [item]]),
    );
    const carriedAlong = new Set(
      [...groups].flatMap(([ref, group]) =>
        group.map((one) => boardEditKey(one.target)).filter((key) => key !== ref),
      ),
    );
    const units = selectedItems.flatMap((item) => {
      const ref = boardEditKey(item.target);
      const element = drawnItem(ref);
      if (carriedAlong.has(ref) || element === null) return [];
      // A comment's pin on a slide goes where the slide goes.
      if ("text" in item.value && !pinFree(item.value)) return [];
      return [{ ref, rect: drawnRect(element) }];
    });
    const moved = new Map<string, BoardSelected>();
    for (const { ref, dx, dy } of boardArrange(units, how)) {
      const now = (groups.get(ref) ?? []).map((item) =>
        "text" in item.value ? { ...item, value: noteNow(item.value) } : item,
      );
      for (const item of boardGroupMove(now, dx, dy)) {
        const key = boardEditKey(item.target);
        if (!moved.has(key)) moved.set(key, item);
      }
    }
    carried.current.clear();
    for (const { target, value } of moved.values()) send(target, settleBoardValue(value));
  };
  const showChange = (note: RoomBoardNote) => {
    const ref = noteRef(note.id);
    const element = drawnItem(ref);
    if (note.kind === "comment") {
      setDraftComment(null);
      setOpenComment(note.id);
    } else {
      setSelection(new Set([ref]));
      lastCard.current = ref;
    }
    if (element !== null) reveal(drawnRect(element));
  };
  const sortSelectionByVotes = () => tidyItems(selectedItems, true, sectionOfSelection());
  // What sits over a section, as dragging it would carry, laid out inside it.
  const tidySection = (section: RoomBoardNote, byVotes = false) => {
    const key = noteRef(section.id);
    const element = drawnItem(key);
    if (element === null) return;
    const items = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin]):not([data-board-section])",
      ) ?? []),
    ].map((item) => ({ ref: item.dataset.boardItem ?? "", rect: drawnRect(item) }));
    const rect = drawnRect(element);
    tidyItems(
      boardSelectionItems(shown, positions, boardItemsCentredIn(items, rect, key)),
      byVotes,
      { note: section, rect },
    );
  };
  const sortSectionByVotes = (section: RoomBoardNote) => tidySection(section, true);
  // A computer's older Tinkjam Sync has no timer or votes; only a cloud board's host keeps them.
  const workshopLink = cloud === undefined ? undefined : workshop;
  const { closed: voteClosed, close: closeVote } = useBoardVoteDismissal(
    workshopLink === undefined ? undefined : shareId,
    workshopLink?.me ?? null,
  );
  const sortVoteByVotes = (scope: RoomVoteScope) => {
    const section =
      scope.kind === "section"
        ? shown.notes.find((note) => note.id === scope.sectionId)
        : undefined;
    if (section !== undefined) sortSectionByVotes(section);
    if (scope.kind === "cards") {
      tidyItems(boardSelectionItems(shown, positions, scope.noteIds.map(noteRef)), true);
    }
    // A board with sections sorts inside each, as their places mean something.
    if (scope.kind === "board" && shown.notes.some((note) => note.section === true)) {
      sortSectionsByVotes();
    } else if (scope.kind === "board") {
      const ids = [...boardVoteCardIds(shown, scope)];
      tidyItems(boardSelectionItems(shown, positions, ids.map(noteRef)), true);
    }
  };
  // Every section sorted by votes, sent together as one step to undo.
  const sortSectionsByVotes = () => {
    if (!canEdit) return;
    const drawn = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin])",
      ) ?? []),
    ].map((element) => ({
      ref: element.dataset.boardItem ?? "",
      rect: drawnRect(element),
      section: element.hasAttribute("data-board-section"),
    }));
    const found = boardSelectionItems(
      shown,
      positions,
      drawn.map(({ ref }) => ref),
    );
    const valueOf = new Map(found.map((item) => [boardEditKey(item.target), item]));
    const laid = boardSortSectionsByVotes(
      drawn.flatMap(({ ref, rect, section }) => {
        const value = valueOf.get(ref)?.value;
        return section && value !== undefined && "text" in value
          ? [{ ref, rect, locked: value.locked === true }]
          : [];
      }),
      drawn.flatMap(({ ref, rect, section }) => {
        const value = valueOf.get(ref)?.value;
        return section || value === undefined
          ? []
          : [{ ref, rect, votes: "text" in value ? boardVoteCount(value) : 0 }];
      }),
    );
    if (laid.locked > 0) {
      toastManager.add({
        type: "info",
        title:
          laid.locked === 1
            ? "A locked section stayed as it is"
            : `${laid.locked} locked sections stayed as they are`,
        description: "Unlock a section to make room in it.",
      });
    }
    for (const ref of new Set([...laid.places.keys(), ...laid.sizes.keys()])) {
      const item = valueOf.get(ref);
      if (item === undefined) continue;
      const at = laid.places.get(ref);
      const size = laid.sizes.get(ref);
      const now = "text" in item.value ? noteNow(item.value) : item.value;
      send(
        item.target,
        settleBoardValue({ ...now, ...at, ...(size === undefined ? {} : { size }) }),
      );
    }
  };
  const soleSection =
    selected.size === 1 ? selectedNotes.find((note) => note.section === true) : undefined;
  // A slide's own bar is drawn at the board's zoom, too small to use when zoomed far out.
  const farSlide =
    selected.size === 1 && view.zoom < BOARD_EMBED_MIN_ZOOM
      ? selectedNotes.find((note) => slideBodyOf(note) !== undefined)?.id
      : undefined;
  const groupInSection = () => {
    const chosen = selectedItems.flatMap((item) => {
      const ref = boardEditKey(item.target);
      const element = drawnItem(ref);
      return element === null ? [] : [{ ...item, ref, rect: drawnRect(element) }];
    });
    if (chosen.length === 0) return;
    const others = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin])",
      ) ?? []),
    ].flatMap((element) => {
      const ref = element.dataset.boardItem ?? "";
      return selected.has(ref)
        ? []
        : [{ ref, rect: drawnRect(element), section: element.hasAttribute("data-board-section") }];
    });
    // A section moved would leave what it holds behind, so a selection with one stays put.
    const places = chosen.some(({ ref }) => isSectionRef(ref))
      ? []
      : boardGroupPlaces(chosen, others);
    addAndType(() => {
      for (const { ref, x, y } of places) {
        const item = chosen.find((candidate) => candidate.ref === ref);
        if (item === undefined) continue;
        const now = "text" in item.value ? noteNow(item.value) : item.value;
        send(item.target, settleBoardValue({ ...now, x, y }));
      }
      return addSection(
        chosen.map(({ ref, rect }) => {
          const moved = places.find((place) => place.ref === ref);
          return moved === undefined ? rect : { ...rect, x: moved.x, y: moved.y };
        }),
      );
    });
  };
  /** Adds a card of `kind` beside an item, with a line between them in the direction given. */
  const addBeside = (
    ref: string,
    kind: "artifact" | "thread" | "code" | "pull-request",
    direction: "from" | "to",
    url?: string,
    text?: string,
  ) => {
    const element = drawnItem(ref);
    if (!canEdit || full || element === null) return null;
    // It lands beside what it came from, and the view follows it there.
    const id = newNote(
      { kind, ...(url === undefined ? {} : { url }), ...(text === undefined ? {} : { text }) },
      besideBoardItem(drawnRect(element), boardNewNoteSize(kind), takenRects()),
    );
    const line = randomUUID();
    const added = noteRef(id);
    send(
      { kind: "edge", id: line },
      direction === "from"
        ? { id: line, from: ref, to: added }
        : { id: line, from: added, to: ref },
      boardEditKey({ kind: "note", id }),
    );
    return id;
  };
  // A mark on an artifact's page: a note beside the card it was made on, with a line into the
  // artifact that card shows, so it goes with the next prompt of whoever rewrites it, as any card
  // with a line into an artifact does. A board edit: it sends nothing and starts nothing.
  const markArtifact = (
    on: RoomBoardNote,
    artifact: RoomBoardNote,
    mark: RoomBoardMark,
    words: string,
  ) => {
    const element = drawnItem(noteRef(on.id));
    if (!canEdit || element === null) return;
    if (full || edges.length >= ROOM_BOARD_MAX_EDGES) {
      toastManager.add({
        type: "info",
        title: "This board is full",
        description: "Remove a card or a line first, then mark the page again.",
      });
      return;
    }
    const id = newNote(
      { text: `${roomMarkWhere(mark)}\n${words}`.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH), mark },
      besideBoardItem(drawnRect(element), boardNewNoteSize(undefined), takenRects()),
    );
    const line = randomUUID();
    send(
      { kind: "edge", id: line },
      { id: line, from: noteRef(id), to: noteRef(artifact.id) },
      boardEditKey({ kind: "note", id }),
    );
  };
  // The spot each card a page's link opened starts scrolled to: this viewer's, for this visit.
  const [pageSpots, setPageSpots] = useState<ReadonlyMap<string, string>>(() => new Map());
  // What a link in an artifact's page leads to, in a card right of the card it was pressed in,
  // with a line to it and room made for it, as one undo step. Another site is a link card showing
  // its page, a spot on the page a live view opened there, any other address an empty artifact
  // for the page nobody made yet. A board edit: it sends nothing and starts nothing.
  const openLinkBeside = (on: RoomBoardNote, link: BoardPageLink) => {
    const from = noteRef(on.id);
    const element = drawnItem(from);
    if (!canEdit || element === null || link.kind === "tab" || link.kind === "other") return;
    const kind = link.kind === "site" ? "link" : "artifact";
    if (full || edges.length >= ROOM_BOARD_MAX_EDGES || (kind === "artifact" && artifactsFull)) {
      toastManager.add({
        type: "info",
        title: "This board is full",
        description: "Remove a card or a line first, then open the link again.",
      });
      return;
    }
    const rect = drawnRect(element);
    const url = link.kind === "site" ? link.url : undefined;
    const framed =
      framePage !== undefined && url !== undefined && boardCanFramePage(url, boardOwnHosts());
    // As big as the card it came from, but a link card that only names its address.
    const size =
      kind === "artifact" || framed ? clampBoardSize({ w: rect.width, h: rect.height }) : undefined;
    const taking = size ?? boardNewNoteSize(kind, url);
    // Never moved: another person's agent box or card, and a section that feeds one.
    const theirs = new Set(
      shown.notes
        .filter((note) => note.kind === "thread" && (note.guestId ?? null) !== viewer)
        .map((note) => noteRef(note.id)),
    );
    const mine =
      viewer === null
        ? [cardRef(ROOM_BOARD_THREAD_CARD)]
        : [cardRef(roomBoardGuestCard(viewer)), cardRef(roomBoardAgentCard(viewer))];
    const fixed = (ref: string) =>
      theirs.has(ref) ||
      (ref.startsWith("card:") && !mine.includes(ref)) ||
      edges.some((edge) => edge.from === ref && theirs.has(edge.to));
    const room = boardRoomBeside(
      rect,
      taking,
      [
        ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
          "[data-board-item]:not([data-board-pin])",
        ) ?? []),
      ].flatMap((item) => {
        const ref = item.dataset.boardItem ?? "";
        return ref === from
          ? []
          : [
              {
                ref,
                rect: drawnRect(item),
                section: item.hasAttribute("data-board-section"),
                fixed: fixed(ref),
              },
            ];
      }),
    );
    const at = room?.at ?? besideBoardItem(rect, taking, takenRects());
    const id = randomUUID();
    const added: RoomBoardNote = settleBoardValue({
      id,
      text: link.kind === "page" ? link.name : "",
      ...at,
      kind,
      ...(viewer === null ? {} : { guestId: viewer }),
      ...(url === undefined ? {} : { url }),
      ...(framed ? { framed: true as const } : {}),
      ...(size === undefined ? {} : { size }),
    });
    const to = noteRef(id);
    send({ kind: "note", id }, added);
    for (const { target, value } of boardSelectionItems(shown, positions, room?.refs ?? [])) {
      const now = "text" in value ? noteNow(value) : value;
      send(target, settleBoardValue({ ...now, x: now.x + (room?.dx ?? 0) }));
    }
    const line = randomUUID();
    send({ kind: "edge", id: line }, { id: line, from, to }, to);
    // Whoever opened it asked for its page, so it loads for them at once.
    if (framed) showEmbed(id);
    if (link.kind === "spot") {
      setPageSpots((spots) => new Map(spots).set(id, link.id));
      viewArtifactAlong(from, to, to, { ...shown, notes: [...shown.notes, added] });
    }
    lastCard.current = to;
    setEmbedInUse(null);
    reveal({ ...at, width: taking.w, height: taking.h }, true);
  };
  // The page a box's agent last wrote, in a new artifact beside the box: the box is asked to write
  // it there, as its replies fill any artifact it has a line to.
  const pageToArtifact = async (boxId: string, title: string | null) => {
    if (onPromptBox === undefined) return;
    const name = title?.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH);
    const id = addBeside(boardBoxRef(boxId), "artifact", "from", undefined, name);
    if (id === null) return;
    // The artifact and its line wait in the note's queue; the prompt naming it goes after them.
    await queueChange(noteRef(id), () => Promise.resolve(true));
    await onPromptBox(boxId, { text: BOARD_PAGE_TO_ARTIFACT_TEXT, cards: [], artifactId: id });
  };
  // Asking an agent about the selection: the cards go along lines into a box, as drawn ones do,
  // so everyone sees what it was given. A selected artifact is the one the ask edits: the box gets
  // a line to it and the prompt names it, so the reply rewrites that artifact alone.
  const [asking, setAsking] = useState<BoardAsking | null>(null);
  const askAfterMenu = useRef(false);
  // Where the menu's Add comment puts its comment, once the menu has closed and given focus back.
  const commentAfterMenu = useRef<BoardPoint | null>(null);
  const askKey = viewKey ?? shareId ?? title;
  // A selected section of slides, or several of its slides, is a deck the ask rewrites whole: its
  // slides go as the deck, not as cards.
  const askDeck = boardAskDeck(shown, selectedNotes);
  const inAskDeck = new Set(askDeck?.slides.map((slide) => slide.id));
  // Asking about a view asks about the artifact it shows.
  const askNotes = [
    ...new Set(
      selectedNotes
        .filter(
          (note) => note.kind !== "thread" && note.section !== true && !inAskDeck.has(note.id),
        )
        .map((note) => roomArtifactSource(shown, note.id) ?? note),
    ),
  ];
  const askCards = boardAskCards(
    askNotes,
    (note) => {
      const card = boardPromptCard(note, people, boardNoteQuote(note, messages));
      // A link goes with what its snapshot says, unless the snapshot is asked about too.
      return card === null
        ? null
        : {
            ...card,
            text: boardLinkTextWithSnapshot(shown, note, card.text, (ref) => selected.has(ref)),
          };
    },
    askDeck !== null,
  );
  const askTargets =
    cards !== undefined || onPromptBox === undefined || !canEdit
      ? []
      : boardAskTargets(
          threadBoxes,
          viewer,
          cannotAddThread === null,
          (boxId) => shown.notes.find((note) => note.id === boxId)?.thread?.turns.at(-1)?.model,
        );
  const canAsk =
    (askCards.cards.length > 0 || askCards.artifact !== null || askDeck !== null) &&
    askTargets.length > 0;
  // Whose agents are writing a slide, or its deck, now: as the slide's card says it.
  const slideWriting = (noteId: string) =>
    boardArtifactWriting(noteId, running, hasProgress ? null : ownerWritingArtifactId, people);
  // An ask whose cards went, or that this person may no longer send, closes and stays closed.
  if (asking !== null && !canAsk) setAsking(null);
  // With no agent of this person's here, Ask brings one first, with or without a selection.
  const openAsk = () => {
    if (bringAgent !== undefined) bringAgent();
    else if (canAsk) setAsking(newBoardAsking(selected));
  };
  // The artifact card's own way in: on that artifact alone, or, when it is selected, as the
  // selection's Ask with it first, since the first selected artifact is the one edited.
  const askAboutArtifact = (note: RoomBoardNote) => {
    if (bringAgent !== undefined) return bringAgent();
    const ref = noteRef(note.id);
    const refs = selected.has(ref) ? [ref, ...[...selected].filter((one) => one !== ref)] : [ref];
    setSelection(new Set(refs));
    lastCard.current = ref;
    setAsking(newBoardAsking(refs));
  };
  // A suggestion becomes this person's own card beside the note it is about, as one undo step.
  // With `run` their prompt opens on that card: nothing is sent until they press Send.
  const addSuggestion = (suggestion: OwnSuggestion, run: boolean) => {
    if (!canEdit || full) return;
    const card = suggestionCard(suggestion);
    const size = boardNewNoteSize(card.kind);
    const about = suggestion.about
      .map((id) => drawnItem(noteRef(id.split("/")[0] ?? id)))
      .find((item) => item !== null);
    const beside = about == null ? null : drawnRect(about);
    const id = newNote(
      card,
      beside === null
        ? freeSpot(card.kind, size)
        : placeBoardItem(
            size,
            { x: beside.x + beside.width + 24 + size.w / 2, y: beside.y + size.h / 2 },
            takenRects(),
          ),
    );
    if (!run) return;
    const ref = noteRef(id);
    setSelection(new Set([ref]));
    setAsking(newBoardAsking([ref]));
  };
  // "Write a page from these": an empty page beside the cards asked about, and the ask open again
  // on it and them with its prompt written in. Nothing is sent until they press Send.
  const askForNewPage = (ask: BoardAsking, target: string, prompt: string) => {
    if (cannotAddArtifact !== null) return;
    const around = boardBounds(
      [...ask.refs].flatMap((ref) => {
        const element = drawnItem(ref);
        return element === null ? [] : [drawnRect(element)];
      }),
    );
    if (around === null) return;
    const id = newNote(
      { kind: "artifact" },
      besideBoardItem(around, boardNewNoteSize("artifact"), takenRects()),
    );
    const refs = [noteRef(id), ...ask.refs];
    setSelection(new Set(refs));
    setAsking({ ...ask, refs: new Set(refs), text: prompt, target, failed: false });
  };
  // It closes at once; a failure opens it again on the same cards, with what was typed.
  const sendAsk = (ask: BoardAsking, target: string, text: string) => {
    setAsking(null);
    void askAgent(target, text, ask).then((sent) => {
      if (sent) return;
      setSelection(new Set(ask.refs));
      setAsking({ ...ask, text, target, failed: true });
    });
  };
  // Where the cards asked about are drawn, kept inside the board, for the ask to sit beside.
  const askAnchor = (refs: ReadonlySet<string>) => {
    const area = surfaceRef.current?.getBoundingClientRect() ?? new DOMRect();
    const rects = [...refs].flatMap((ref) => drawnItem(ref)?.getBoundingClientRect() ?? []);
    if (rects.length === 0) return area;
    const left = Math.max(area.left, Math.min(...rects.map((rect) => rect.left)));
    const top = Math.max(area.top, Math.min(...rects.map((rect) => rect.top)));
    const right = Math.min(area.right, Math.max(...rects.map((rect) => rect.right)));
    const bottom = Math.min(area.bottom, Math.max(...rects.map((rect) => rect.bottom)));
    return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  };
  const revealItem = useStableCallback((ref: string) => {
    const element = drawnItem(ref);
    if (element !== null) reveal(drawnRect(element));
  });
  // Each section with what its line would give an agent, so cards that are all of one go along
  // one line from it.
  const askSections = () =>
    shown.notes
      .filter((note) => note.section === true)
      .map((section) => ({
        ref: noteRef(section.id),
        cards: roomSectionCarried(shown, section)
          .filter((card) => boardPromptCard(card, people) !== null)
          .map((card) => noteRef(card.id)),
      }));
  const askAgent = async (
    target: string,
    text: string,
    ask: Pick<BoardAsking, "refs" | "newBoxId">,
    // An ask from the slide editor or Chats: the card it edits, not the board's selection.
    about?: Pick<SlideAskAbout, "artifactId" | "focus">,
    // Said to the board: the view stays where the person has it.
    stay = false,
  ): Promise<boolean> => {
    if (onPromptBox === undefined || onChange === undefined) return false;
    const made = target === BOARD_ASK_NEW_BOX;
    const boxId = made ? ask.newBoxId : target;
    const boxRef = boardBoxRef(boxId);
    // The box, its lines and then the prompt go in this order.
    const queue = made ? noteRef(boxId) : `ask:${boxId}`;
    const going = about === undefined ? askCards.cards : [];
    const edited =
      about === undefined
        ? askCards.artifact
        : (shown.notes.find((note) => note.id === about.artifactId) ?? null);
    const plan = boardAskLines(
      edges,
      going.map((card) => card.ref),
      boxRef,
      ROOM_BOARD_MAX_EDGES,
      edited === null ? null : noteRef(edited.id),
      askSections(),
    );
    const lines = plan.add.map((line) => ({ id: randomUUID(), ...line }));
    // Part of asking, which undo does not take back: the lines are marked sent once it goes.
    withFlag(unrecorded, () => {
      if (made) {
        const bounds = boardBounds(
          [...ask.refs].flatMap((ref) => {
            const element = drawnItem(ref);
            return element === null ? [] : [drawnRect(element)];
          }),
        );
        const size = boardNewNoteSize("thread");
        const at =
          (bounds === null ? undefined : boardBoxColumn(bounds, [bounds], size, takenRects())[0]) ??
          freeSpot("thread", size, false);
        send(
          { kind: "note", id: boxId },
          settleBoardValue({
            id: boxId,
            text: boardThreadBoxTitle(text),
            ...at,
            kind: "thread",
            ...(viewer === null ? {} : { guestId: viewer }),
          }),
          queue,
        );
      }
      for (const line of lines) send({ kind: "edge", id: line.id }, line, queue);
    });
    await queueChange(queue, () => Promise.resolve(true));
    const lined = new Set(plan.going);
    // Else, as from the box's own prompt, the artifact the box already rewrites.
    const artifact = edited ?? (made ? null : (contexts.get(boxId)?.artifact ?? null));
    const sent = await onPromptBox(boxId, {
      text,
      cards: going.filter((card) => lined.has(card.ref)),
      artifactId: about?.artifactId ?? askDeck?.sectionId ?? artifact?.id ?? null,
      ...(about?.focus === undefined ? {} : { focus: about.focus }),
    }).catch(() => false);
    if (!sent) {
      withFlag(unrecorded, () => {
        for (const line of lines) send({ kind: "edge", id: line.id }, null, queue);
        if (made) send({ kind: "note", id: boxId }, null, queue);
      });
      return false;
    }
    rememberBoardAskTarget(askKey, boxId);
    if (!stay) revealItem(boxRef);
    return true;
  };
  // Send from a Chats composer a card was opened into: Ask on that card alone, as the board is now.
  const sendChatsCard = useStableCallback((boxId: string, artifactId: string, text: string) =>
    askAgent(
      boxId,
      text,
      { refs: new Set([noteRef(artifactId)]), newBoxId: boxId },
      { artifactId },
    ),
  );
  // Running tasks with an agent: as with an ask, each task goes along a line into its box as a
  // card, first marked as run there so everyone sees which box has it; that box's next turn on the
  // board answers it. Only idle boxes are offered, so that next turn is the run's.
  const live = use(RoomLiveContext);
  const boxWaiting = (boxId: string) =>
    boardBoxRequests(room?.messages ?? NO_GUEST_MESSAGES, boxId).length > 0;
  // A task a box is on now: its box runs, or a request for that box waits on the owner.
  const taskBusy = (task: RoomBoardNote) =>
    task.run !== undefined &&
    task.done !== true &&
    (live.box(task.run.boxId) !== undefined || boxWaiting(task.run.boxId));
  const runTargets = boardRunTargets(askTargets, (boxId) => live.box(boxId) !== undefined);
  const runTasksOf = (notes: ReadonlyArray<RoomBoardNote>, busy = taskBusy) =>
    runTargets.length === 0 ? { tasks: [], left: 0 } : boardRunTasks(notes, viewer, busy);
  const selectionRun = runTasksOf(selectedNotes);
  const [runningTasks, setRunningTasks] = useState<BoardRunning | null>(null);
  const runAfterMenu = useRef(false);
  // Once open, it keeps the tasks it was opened on while they can still run.
  const runPlan = runTasksOf(
    runningTasks === null
      ? []
      : shown.notes.filter((note) => runningTasks.refs.has(noteRef(note.id))),
    () => false,
  );
  if (runningTasks !== null && runPlan.tasks.length === 0) setRunningTasks(null);
  const threadCount = shown.notes.filter((note) => note.kind === "thread").length;
  const boxesLeft =
    cannotAddThread === null
      ? Math.max(0, Math.min(ROOM_BOARD_MAX_THREADS - threadCount, maxCards - usage.cards))
      : 0;
  const openRun = (notes: ReadonlyArray<RoomBoardNote>) => {
    const { tasks } = runTasksOf(notes);
    if (tasks.length === 0) return false;
    if (bringAgent !== undefined) {
      bringAgent();
      return true;
    }
    const refs = tasks.map((task) => noteRef(task.id));
    setSelection(new Set(refs));
    lastCard.current = refs[0] ?? null;
    setAsking(null);
    setRunningTasks(newBoardRunning(refs));
    return true;
  };
  // A section's open tasks: what sits over it, as Tidy takes it.
  const runSection = (section: RoomBoardNote) => {
    const element = drawnItem(noteRef(section.id));
    if (element === null) return;
    const items = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin]):not([data-board-section])",
      ) ?? []),
    ].map((item) => ({ ref: item.dataset.boardItem ?? "", rect: drawnRect(item) }));
    const refs = new Set(boardItemsCentredIn(items, drawnRect(element), noteRef(section.id)));
    if (!openRun(shown.notes.filter((note) => refs.has(noteRef(note.id))))) {
      setNotice("This section has no open tasks you can run.");
    }
  };
  type RunGroup = {
    readonly tasks: ReadonlyArray<RoomBoardNote>;
    readonly boxId: string;
    readonly at: BoardPoint | null;
  };
  // One box's share of a run: its box if new, the lines in, the tasks marked, then the prompt.
  // A prompt that does not go takes back all it added.
  const runGroup = async (group: RunGroup, modelOf: string | undefined): Promise<boolean> => {
    if (onPromptBox === undefined || onChange === undefined) return false;
    const queue = group.at === null ? `ask:${group.boxId}` : noteRef(group.boxId);
    const cards = group.tasks.flatMap((task) => boardPromptCard(task, people) ?? []);
    const plan = boardAskLines(
      edges,
      cards.map((card) => card.ref),
      boardBoxRef(group.boxId),
      ROOM_BOARD_MAX_EDGES,
      null,
      askSections(),
    );
    const lines = plan.add.map((line) => ({ id: randomUUID(), ...line }));
    withFlag(unrecorded, () => {
      if (group.at !== null) {
        send(
          { kind: "note", id: group.boxId },
          settleBoardValue({
            id: group.boxId,
            text: boardThreadBoxTitle(group.tasks.map((task) => task.text).join("; ")),
            ...group.at,
            kind: "thread",
            ...(viewer === null ? {} : { guestId: viewer }),
          }),
          queue,
        );
      }
      for (const line of lines) send({ kind: "edge", id: line.id }, line, queue);
    });
    const mark = (task: RoomBoardNote, boxId: string | null) =>
      queueChange(queue, () => onChange({ type: "task.run", noteId: task.id, boxId }));
    const marked = await Promise.all(group.tasks.map((task) => mark(task, group.boxId)));
    // The task always goes in the prompt, with a line into the box or, on a full board, without.
    const sent =
      marked.every(Boolean) &&
      (await onPromptBox(group.boxId, {
        text: boardRunPrompt(group.tasks.length),
        cards,
        artifactId: null,
        modelOf,
      }).catch(() => false));
    if (sent) return true;
    for (const task of group.tasks) void mark(task, null);
    withFlag(unrecorded, () => {
      for (const line of lines) send({ kind: "edge", id: line.id }, null, queue);
      if (group.at !== null) send({ kind: "note", id: group.boxId }, null, queue);
    });
    return false;
  };
  // It closes at once; boxes run one after another, and what did not go opens it again.
  const runTasks = async (run: BoardRunning, mode: BoardRunMode, target: string) => {
    const tasks = runPlan.tasks;
    setRunningTasks(null);
    const size = boardNewNoteSize("thread");
    const drawn = tasks.map((task) => {
      const element = drawnItem(noteRef(task.id));
      return element === null ? null : drawnRect(element);
    });
    const bounds = boardBounds(drawn.filter((rect) => rect !== null));
    // New boxes go in one column right of the tasks, each level with its own task.
    const spots = (items: ReadonlyArray<BoardRect | null>): ReadonlyArray<BoardPoint> =>
      bounds === null
        ? items.map(() => freeSpot("thread", size, false))
        : boardBoxColumn(
            bounds,
            items.map((rect) => rect ?? bounds),
            size,
            takenRects(),
          );
    const eachAt = mode === "each" ? spots(drawn) : [];
    const groups: ReadonlyArray<RunGroup> =
      mode === "each"
        ? tasks.map((task, index) => ({
            tasks: [task],
            boxId: index === 0 ? run.newBoxId : randomUUID(),
            at: eachAt[index] ?? null,
          }))
        : [
            target === BOARD_ASK_NEW_BOX
              ? { tasks, boxId: run.newBoxId, at: spots([bounds])[0] ?? null }
              : { tasks, boxId: target, at: null },
          ];
    const failed: Array<RunGroup> = [];
    for (const group of groups) {
      // New boxes all run on the model picked for the first.
      if (!(await runGroup(group, group.at === null ? undefined : run.newBoxId))) {
        failed.push(group);
      }
    }
    if (mode === "one" && target !== BOARD_ASK_NEW_BOX) rememberBoardAskTarget(askKey, target);
    if (failed.length === 0) {
      const first = groups[0];
      if (first !== undefined) revealItem(boardBoxRef(first.boxId));
      return;
    }
    const refs = new Set(failed.flatMap((group) => group.tasks.map((task) => noteRef(task.id))));
    setSelection(refs);
    setRunningTasks({
      ...run,
      refs,
      mode,
      target,
      failed:
        groups.length === 1
          ? "Could not run it. Nothing was added to the board."
          : `Could not run ${failed.length} of ${groups.length}. Nothing was added for ${failed.length === 1 ? "it" : "them"}.`,
    });
  };
  // Brings an item into view if it is not, and puts the caret in its prompt box.
  const focusItem = (ref: string) => {
    const element = drawnItem(ref);
    if (element === null) return;
    reveal(drawnRect(element));
    element.querySelector<HTMLElement>("[data-box-prompt]")?.focus({ preventScroll: true });
  };
  useImperativeHandle(ownBoxHandle, () => () => {
    const id = flushSync(() => addCard({ kind: "thread" }, freeSpot("thread", undefined, false)));
    if (id === null) return null;
    const ref = noteRef(id);
    flushSync(() => setSelection(new Set([ref])));
    focusItem(ref);
    return id;
  });
  // The viewer's own boxes by name and model, to pick one from.
  const askTargetsFor = boardAskTargets(threadBoxes, viewer, false, (boxId) => {
    if (boxId === ROOM_BOARD_ROOM_BOX) return shown.roomBoxModel?.name ?? roomModel;
    const box = shown.notes.find((note) => note.id === boxId);
    return box?.boxModel?.name ?? box?.thread?.turns.at(-1)?.model;
  });
  // Which of the viewer's own boxes a draft for their agent goes to, asking when nothing says.
  const chooseDraftBox = (preferred: string | null, then: (boxId: string) => void) => {
    const own = threadBoxes
      .filter((box) => (box.guestId ?? null) === viewer)
      .map((box) => ({
        id: box.id,
        ranAt: shown.notes.find((note) => note.id === box.id)?.thread?.turns.at(-1)?.at,
      }));
    const choice = boardDraftBox(own, {
      selected: own.map((box) => box.id).filter((id) => selected.has(boardBoxRef(id))),
      preferred,
      lastUsed: lastBoardAskTarget(askKey),
    });
    if (choice === null) return false;
    const go = (boxId: string) => {
      rememberBoardAskTarget(askKey, boxId);
      then(boxId);
    };
    if ("boxId" in choice) go(choice.boxId);
    else setPickingBox({ ids: choice.pick, onPick: go });
    return true;
  };
  const bringIn = useBoardBringIn({
    board: shown,
    people,
    viewer,
    boxes: threadBoxes,
    canPrompt: onPromptBox !== undefined && cards === undefined && holds.agents && room !== null,
    canEdit,
    canAddArtifact: !full && !artifactsFull,
    canAddBox: cannotAddThread === null,
    bringAgent: cards === undefined && holds.agents ? bringAgent : undefined,
    addBeside: (ref, kind, title) => addBeside(ref, kind, "from", undefined, title),
    settle: (ref) => queueChange(ref, () => Promise.resolve(true)),
    prompt: (boxId, prompt) => onPromptBox?.(boxId, prompt) ?? Promise.resolve(false),
    focusBox: (boxId) => focusItem(boardBoxRef(boxId)),
    chooseBox: (preferred, then) => void chooseDraftBox(preferred, then),
  });
  // Meetings waiting to go with the next prompt of one of the viewer's own boxes.
  const [boxMeetings, setBoxMeetings] = useState<
    Readonly<Record<string, ReadonlyArray<BoardPromptMeeting>>>
  >({});
  /** Attaches a meeting to the next prompt of one of the viewer's own boxes. It sends nothing. */
  const askAboutMeeting = (meeting: BoardPromptMeeting) => {
    const attach = (boxId: string) => {
      setBoxMeetings((current) => ({
        ...current,
        [boxId]: [
          ...(current[boxId] ?? []).filter((one) => one.meetingId !== meeting.meetingId),
          meeting,
        ].slice(-SCRIBE_PROMPT_MEETINGS_MAX),
      }));
      // Once it is drawn with its chip.
      window.requestAnimationFrame(() => focusItem(boardBoxRef(boxId)));
    };
    if (chooseDraftBox(null, attach)) return;
    const made =
      cards === undefined && holds.agents && bringAgent === undefined && cannotAddThread === null
        ? flushSync(() => addCard({ kind: "thread" }, freeSpot("thread", undefined, false)))
        : null;
    if (made !== null) return attach(made);
    if (bringAgent !== undefined) return bringAgent();
    toastManager.add({
      type: "info",
      title: "Add your agent box first",
      description: "A meeting goes with a prompt to your own agent.",
    });
  };
  // The viewer's own box that runs requests from the call: theirs, outside their undo, as a box
  // made by asking is.
  const callsHost: BoardCallRequestsHost = {
    addBox: () => {
      if (!canEdit || full || cannotAddThread !== null) return null;
      const boxId = randomUUID();
      const size = boardNewNoteSize("thread");
      withFlag(unrecorded, () =>
        send(
          { kind: "note", id: boxId },
          settleBoardValue({
            id: boxId,
            text: CALL_REQUESTS_BOX_TITLE,
            ...freeSpot("thread", size, false),
            kind: "thread",
            ...(viewer === null ? {} : { guestId: viewer }),
          }),
          noteRef(boxId),
        ),
      );
      return boxId;
    },
    hasBox: (boxId) =>
      shown.notes.some(
        (note) =>
          note.id === boxId && note.kind === "thread" && note.guestId === (viewer ?? undefined),
      ),
    run: (boxId, meetingId, request) =>
      onCallRequest === undefined
        ? Promise.resolve(false)
        : queueChange(noteRef(boxId), () => Promise.resolve(true)).then(() =>
            onCallRequest(boxId, meetingId, request).catch(() => false),
          ),
    running: (boxId) => live.box(boxId) !== undefined,
    stop: (boxId) => stopBox?.(boxId),
    undo: (boxId, since) => {
      const turn = (shown.agentTurns ?? []).findLast(
        (candidate) =>
          candidate.boxId === boxId &&
          candidate.undone !== true &&
          Date.parse(candidate.at) >= since,
      );
      const undo = turn === undefined ? undefined : agentTurnUndo(turn);
      return undo === undefined ? undefined : () => void undo(true);
    },
    show: (boxId) => revealItem(boardBoxRef(boxId)),
  };
  // The box live notes are written from: the owner's room box, else a guest's own agent box.
  const ownAgentBoxes = threadBoxes.filter((box) => (box.guestId ?? null) === viewer);
  const liveNotesBox =
    ownAgentBoxes.find((box) => box.id === ROOM_BOARD_ROOM_BOX) ??
    ownAgentBoxes.find((box) => box.title !== CALL_REQUESTS_BOX_TITLE) ??
    ownAgentBoxes[0];
  const boardMeetings = useBoardMeetings({
    source: cards === undefined && canEdit ? meetings : undefined,
    boardKey: viewKey ?? shareId ?? title,
    link:
      cards !== undefined
        ? undefined
        : {
            meeting: shown.meeting,
            viewer,
            nameOf: (guestId) => boardPersonOwnName(people, guestId),
            faceOf: (guestId) => {
              const picture = boardPersonPicture(people, guestId);
              return {
                color: boardCursorColor(guests, guestId),
                ...(picture === undefined ? {} : { imageUrl: picture }),
              };
            },
            send: onChange,
          },
    onAdd: (note) => landScribe(note, null),
    onAsk: onPromptBox === undefined || meetings?.canAsk !== true ? undefined : askAboutMeeting,
    liveNotes:
      !canEdit || onChange === undefined
        ? undefined
        : {
            boardKey: viewKey ?? shareId ?? title,
            board: shown,
            viewer,
            viewerName:
              viewer === null
                ? people.ownerName
                : people.guests.find((guest) => guest.id === viewer)?.name,
            older: cloud === undefined,
            cardsLeft: maxCards - usage.cards,
            // Live notes' own cards, as this person's, kept out of their undo.
            write: ({ puts, removes, section }) =>
              withFlag(unrecorded, () => {
                for (const note of [...puts, ...(section === null ? [] : [section])]) {
                  send({ kind: "note", id: note.id }, settleBoardValue(note));
                }
                for (const id of removes) send({ kind: "note", id }, null);
              }),
            placeSection: (size) =>
              boardPointedSpot(size, null, seenRect(), [
                ...takenRects(),
                ...shown.notes.filter((note) => note.section === true).map(boardNoteRect),
              ]),
            reveal: (rect) => reveal(rect, true),
            calls: onCallRequest === undefined || cards !== undefined ? undefined : callsHost,
            agent:
              liveNotesBox === undefined
                ? undefined
                : {
                    boxId: liveNotesBox.id,
                    working: agentActivity.store.setAlsoWorking,
                    wrote: agentActivity.pushOnDraw,
                  },
          },
  });
  const fitAll = () => {
    const area = boardAreaOf(surfaceRef.current);
    if (area === null) return;
    setFollowing(null);
    setView(fitBoardOnSurface(drawnRects(), area, chromeCoverOf(surfaceRef.current), FIT_MARGIN));
  };
  /** `rect` in the middle of the view, zoomed out as far as it takes to show it whole. */
  const showWhole = (rect: BoardRect) => {
    const area = boardAreaOf(surfaceRef.current);
    if (area === null) return;
    setFollowing(null);
    setView(
      fitBoardOnSurface([rect], area, chromeCoverOf(surfaceRef.current), FIT_MARGIN, view.zoom),
    );
  };
  const zoomToSelection = () => {
    const rects = [...selection].flatMap((ref) => {
      const element = drawnItem(ref);
      return element === null ? [] : [drawnRect(element)];
    });
    const area = boardAreaOf(surfaceRef.current);
    if (area === null || rects.length === 0) return;
    setFollowing(null);
    setView(
      fitBoardOnSurface(
        rects,
        area,
        chromeCoverOf(surfaceRef.current),
        FIT_MARGIN,
        ZOOM_TO_SELECTION_MAX,
      ),
    );
  };
  /** The cards given in the middle of the view, as close as shows them whole. */
  const frameCards = (refs: ReadonlyArray<string>) => {
    const rects = refs.flatMap((ref) => {
      const element = drawnItem(ref);
      return element === null ? [] : [drawnRect(element)];
    });
    const area = boardAreaOf(surfaceRef.current);
    if (area === null || rects.length === 0) return;
    setFollowing(null);
    setView(
      fitBoardOnSurface(
        rects,
        area,
        chromeCoverOf(surfaceRef.current),
        FIT_MARGIN,
        ZOOM_TO_SELECTION_MAX,
      ),
    );
  };
  const showCards = (noteIds: ReadonlyArray<string>) => {
    const refs = noteIds.map(noteRef).filter((ref) => drawnItem(ref) !== null);
    if (refs.length === 0) return;
    setSelection(new Set(refs));
    const rects = refs.flatMap((ref) => {
      const element = drawnItem(ref);
      return element === null ? [] : [drawnRect(element)];
    });
    const area = boardAreaOf(surfaceRef.current);
    const bounds = boardBounds(rects);
    if (area === null || bounds === null) return;
    // Pans when they fit in view as it is, else zooms out to show them all.
    if (
      bounds.width * view.zoom <= area.width - FIT_MARGIN * 2 &&
      bounds.height * view.zoom <= area.height - FIT_MARGIN * 2
    ) {
      reveal(bounds);
      return;
    }
    setFollowing(null);
    setView(fitBoardOnSurface(rects, area, chromeCoverOf(surfaceRef.current), FIT_MARGIN));
  };
  const showRestored = useStableCallback((ids: ReadonlyArray<string>) => {
    setRevealing(null);
    showCards(ids);
  });
  const restoredHere =
    revealing !== null && revealing.every((id) => shown.notes.some((note) => note.id === id));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- restored cards arrive from the board host around its answer, and are shown once they are drawn
  useEffect(() => {
    if (!restoredHere || revealing === null) return;
    const frame = window.requestAnimationFrame(() => showRestored(revealing));
    return () => window.cancelAnimationFrame(frame);
  }, [restoredHere, revealing, showRestored]);
  // Stable, as a toast's Show keeps it after the view has moved on.
  const showBox = useStableCallback((boxId: string) => {
    const ref = boardBoxRef(boxId);
    const element = drawnItem(ref);
    if (element === null) return;
    setSelection(new Set([ref]));
    lastCard.current = ref;
    reveal(drawnRect(element));
  });
  const boxOnScreen = useStableCallback((boxId: string) => {
    const drawn = drawnItem(boardBoxRef(boxId))?.getBoundingClientRect();
    const area = surfaceRef.current?.getBoundingClientRect();
    return (
      drawn !== undefined &&
      area !== undefined &&
      drawn.right > area.left &&
      drawn.left < area.right &&
      drawn.bottom > area.top &&
      drawn.top < area.bottom
    );
  });
  const attachAgentOf = (note: RoomBoardNote) => {
    if (note.kind !== "artifact" || cards !== undefined || !holds.agents || room === null) {
      return undefined;
    }
    const existing = boardOwnBoxFor(shown, viewer, note.id);
    if (existing !== null) {
      return { label: "Show my agent box", run: () => focusItem(boardBoxRef(existing)) };
    }
    if (!canEdit || full || threadsFull) return undefined;
    return {
      label: "Attach my agent",
      hint:
        viewer === null
          ? "Its replies rewrite this page for everyone."
          : holds.room
            ? "Its replies rewrite this page; the owner's agent answers when yours is not connected."
            : "Runs on your computer, and its replies rewrite this page for everyone.",
      run: bringAgent ?? (() => addBeside(noteRef(note.id), "thread", "to")),
    };
  };
  const codeWindowOf = (note: RoomBoardNote) => {
    const boxId = roomWindowBoxId(shown, note.id);
    const changes = note.changes;
    // The owner opens the thread of a box of their own, where the whole diff is.
    const openThread =
      viewer !== null || changes === undefined || changes.guestId !== undefined
        ? undefined
        : changes.boxId === ROOM_BOARD_ROOM_BOX
          ? onOpenThread
          : onOpenConversation === undefined
            ? undefined
            : () => onOpenConversation(changes.boxId);
    return (
      <RoomCodeWindow
        note={note}
        boxId={boxId}
        boxName={boxName}
        people={people}
        readPatch={readCodePatch}
        onOpenThread={openThread}
      />
    );
  };
  const addLink = (url: string, wanted?: BoardPoint) => {
    const id = addCard({ kind: "link", url }, wanted);
    const from = boardEmbedTitleUrl(url);
    // A video's real title, read by this person's browser from its source's public oEmbed (the
    // server never fetches it), names the card unless someone named it first.
    if (id !== null && from !== null) {
      void fetch(from, { credentials: "omit", referrerPolicy: "no-referrer" })
        .then((response) => (response.ok ? response.json() : null))
        .then((answer: unknown) => {
          const title = boardEmbedTitleOf(answer);
          if (title !== null) nameLink(id, title);
        })
        .catch(() => undefined);
    }
    return id;
  };
  // A URL pasted in an empty note makes that note a link card.
  const pasteLinkInto = (note: RoomBoardNote, url: string) => {
    send({ kind: "note", id: note.id }, null);
    addLink(url, { x: note.x, y: note.y });
  };
  // A menu hands its trigger the focus back as it closes, after the field mounted, so a
  // frame on the field takes it; preventScroll keeps the page where the bar left it.
  const linkFieldRef = useRef<HTMLInputElement | null>(null);
  const linkField = useStableCallback((element: HTMLInputElement | null) => {
    linkFieldRef.current = element;
    if (element === null) return;
    window.requestAnimationFrame(() => element.focus({ preventScroll: true }));
  });
  // While the link bar is open, keys typed with focus on the board or the page are the bar's:
  // a letter goes into its field, never to a board shortcut, and Escape closes it.
  const linkBarKey = useStableCallback((event: KeyboardEvent) => {
    const field = linkFieldRef.current;
    const focus = document.activeElement;
    if (field === null || (focus !== surfaceRef.current && focus !== document.body)) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      setLinkDraft(null);
      return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    // Focus moved during keydown takes the typed character, as the key is not prevented.
    event.stopPropagation();
    field.focus({ preventScroll: true });
  });
  const linkBarOpen = linkDraft !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keys pressed while focus rests on the page reach only the window, before the board's own key handlers
  useEffect(() => {
    if (!linkBarOpen) return;
    window.addEventListener("keydown", linkBarKey, true);
    return () => window.removeEventListener("keydown", linkBarKey, true);
  }, [linkBarOpen, linkBarKey]);
  const startLinkDraft = () => {
    setDraftKind("link");
    setLinkDraft("");
  };
  const startPullRequest = () => {
    setDraftKind("pull-request");
    setLinkDraft("");
  };
  const submitLinkDraft = (andBringIn = false) => {
    const url = linkDraft === null ? null : draftUrl(linkDraft);
    if (url === null) return;
    letGoForNewCard();
    if (andBringIn && draftKind === "link") {
      const id = flushSync(() => {
        setLinkDraft(null);
        return addLink(url);
      });
      if (id !== null) bringIn.bringInOf({ id, kind: "link", url, text: "", x: 0, y: 0 })?.run?.();
      return;
    }
    addAndType(() => {
      setLinkDraft(null);
      return draftKind === "pull-request" ? addCard({ kind: "pull-request", url }) : addLink(url);
    });
  };
  const pullRequestWindowOf = (note: RoomBoardNote) => (
    <RoomPullRequestWindow
      note={note}
      onRefresh={
        onRefreshPullRequest === undefined ? undefined : () => onRefreshPullRequest(note.id)
      }
    />
  );
  // After a toolbar action that types nothing, the board's own keys work again at once.
  const thenBoard = (action: () => void) => {
    action();
    surfaceRef.current?.focus({ preventScroll: true });
  };

  /**
   * The card or note under a point a line from `from` may end on, if any: a section by its title
   * or near its edge, as its middle is the board's and its cards'.
   */
  const linkTargetAt = (x: number, y: number, from: string | null) => {
    const hit = document
      .elementsFromPoint(x, y)
      .find(
        (each): each is HTMLElement =>
          each instanceof HTMLElement &&
          !each.hasAttribute("data-board-section-body") &&
          each.closest("[data-board-item]") !== null,
      );
    const at = hit === undefined ? pointerOnBoard({ clientX: x, clientY: y }) : null;
    const frame =
      at === null
        ? null
        : boardSectionFrameAt(drawnSections(), at, LINK_FRAME_BAND / view.zoom)?.note;
    const element =
      hit?.closest<HTMLElement>("[data-board-item]") ??
      (frame === undefined || frame === null ? null : drawnItem(noteRef(frame.id)));
    const ref = element?.dataset.boardItem;
    return element === null || ref === undefined || ref === from ? null : { ref, element };
  };
  // While drawing, the line snaps to the card under the pointer, as it will land there.
  const drawLinkTo = (event: { readonly clientX: number; readonly clientY: number }) => {
    const at = pointerOnBoard(event);
    if (linking === null || at === null) return;
    const target = linkTargetAt(event.clientX, event.clientY, linking.from);
    markLinkTarget(target?.element ?? null);
    const box = (target === null ? undefined : boxes.get(target.ref)) ?? {
      ...at,
      width: 0,
      height: 0,
    };
    linkPath.current?.setAttribute("d", linkingPath(linking, box));
  };
  const linkingPath = ({ box, again }: Linking, at: BoardBox) => {
    const shape =
      again === undefined ? lastBoardLineShape(lineBoard) : (again.edge.shape ?? "curve");
    return again?.end === "from" ? boardLine(shape, at, box).path : boardLine(shape, box, at).path;
  };
  // A new line into an empty artifact makes it a live view of the artifact at its start, once the
  // line is on the board. A board edit only, and not an undo step: "Stop following" is its way
  // out. A board held by an older server refuses it, and the card stays empty as it was.
  const viewArtifactAlong = (from: string, to: string, queue: string, on = shown) => {
    if (onChange === undefined) return;
    const boxId = roomBoxIdOfRef(on, from);
    const fromNoteId = boardArtifactViewSource(
      on,
      from,
      to,
      boxId === undefined ? undefined : contexts.get(boxId)?.artifact?.id,
    );
    const noteId = roomBoardNoteOfRef(on, to)?.id;
    if (fromNoteId === null || noteId === undefined) return;
    const change: RoomBoardChange = { type: "artifact.view", noteId, fromNoteId };
    void queueChange(queue, (retry) => onChange(change, retry), change);
  };
  /** A box's "New artifact": a second one opens as a live view of the one the box rewrites. */
  const addBoxArtifact = (from: string) => {
    const id = addBeside(from, "artifact", "from");
    if (id === null) return;
    const added: RoomBoardNote = { id, text: "", x: 0, y: 0, kind: "artifact" };
    const to = noteRef(id);
    viewArtifactAlong(from, to, to, { ...shown, notes: [...shown.notes, added] });
  };
  const putEdge = (
    from: string,
    to: string,
    shape: BoardLineShape,
    after?: string,
    onRefused?: () => void,
    label?: string,
  ) => {
    const id = randomUUID();
    const line = {
      id,
      from,
      to,
      ...(shape === "elbow" ? { shape } : {}),
      ...(label === undefined ? {} : { label }),
    };
    const queue = boardChangeQueueKey(shown, { kind: "edge", id }, line);
    send({ kind: "edge", id }, line, after === undefined ? undefined : [queue, after], onRefused);
    viewArtifactAlong(from, to, queue);
    return id;
  };
  /** Draws a line between two cards, unless one is there or the board holds no more. */
  const addEdge = (start: string, end: string) => {
    const { from, to } = boardDrawnLineEnds(shown, start, end);
    if (to === from || edges.length >= ROOM_BOARD_MAX_EDGES) return;
    if (edges.some((edge) => edge.from === from && edge.to === to)) return;
    putEdge(from, to, lastBoardLineShape(lineBoard));
  };
  /**
   * A new line between `from` and `to` in a line's place, as one undo step. New, so nothing the
   * old one carried to an agent, or its pin, comes with it. It goes out once the old one is off,
   * and the old one comes back if the room refuses it, so the line is never lost.
   */
  const redrawEdge = (edge: RoomBoardEdge, from: string, to: string) => {
    if (from === to || edges.some((other) => other.from === from && other.to === to)) return;
    const refused = boardLineRedrawRefusal(shown, viewer, edge, from, to);
    if (refused !== null) {
      toastManager.add({
        type: "info",
        title: "The line stays where it was",
        description: refused,
      });
      return;
    }
    const old = { kind: "edge", id: edge.id } as const;
    const after = boardChangeQueueKey(shown, old, null);
    send(old, null);
    const id = putEdge(
      from,
      to,
      edge.shape ?? "curve",
      after,
      () => {
        if (onChange === undefined) return;
        const change = boardChangeOf(old, edge);
        setEdits((current) => putBoardEdit(board, current, old, edge, false));
        setSelection((current) =>
          current.has(boardLineRef(id)) ? new Set([boardLineRef(edge.id)]) : current,
        );
        void queueChange(after, (retry) => onChange(change, retry), change).then((taken) => {
          if (!taken) setEdits((current) => dropBoardEdit(current, old, edge));
        });
      },
      edge.label,
    );
    setSelectedEdge(id);
  };
  // The line as it is now: someone may have changed or deleted it while its end was moving.
  const moveEdgeEnd = (id: string, end: BoardLineEnd, ref: string) => {
    const edge = edges.find((each) => each.id === id);
    if (edge === undefined) return;
    redrawEdge(edge, end === "from" ? ref : edge.from, end === "to" ? ref : edge.to);
  };
  const selectEdgeAt = useStableCallback((id: string, press: BoardLinePress) => {
    // Shift, Ctrl or Cmd and a click on a line adds it to the selection, or takes it out.
    if (press.shiftKey || press.metaKey || (press.ctrlKey && !isMacPlatform(navigator.platform))) {
      const ref = boardLineRef(id);
      setSelection((current) => {
        const next = new Set(current);
        if (!next.delete(ref)) next.add(ref);
        return next;
      });
      return;
    }
    // A click made by the keyboard has no place of its own.
    const at = press.clientX === 0 && press.clientY === 0 ? null : pointerOnBoard(press);
    setEdgePress(at === null ? null : { id, at });
    setSelectedEdge(id);
  });
  // A double-click on a line, or its label, writes its label.
  const editEdgeLabel = useStableCallback((id: string) => {
    if (!canEdit) return;
    setSelectedEdge(id);
    setLabelling(id);
  });
  const labelEdge = (edge: RoomBoardEdge, text: string) => {
    setLabelling(null);
    const label = text.trim().slice(0, ROOM_BOARD_EDGE_LABEL_MAX_LENGTH);
    if ((edge.label ?? "") === label) return;
    const { label: _label, ...rest } = edge;
    send({ kind: "edge", id: edge.id }, label === "" ? rest : { ...rest, label });
  };
  const grabEdgeEnd = useStableCallback(
    (id: string, end: BoardLineEnd, event: PointerEvent<SVGElement>) => {
      const edge = edges.find((each) => each.id === id);
      const stays = edge === undefined ? undefined : end === "from" ? edge.to : edge.from;
      const box = stays === undefined ? undefined : boxes.get(stays);
      const at = pointerOnBoard(event);
      if (edge === undefined || stays === undefined || box === undefined || at === null) return;
      if (!canEdit || event.button !== 0) return;
      event.stopPropagation();
      holdPointer(event);
      setLinking({
        from: stays,
        box,
        to: at,
        press: { x: event.clientX, y: event.clientY },
        pointerId: event.pointerId,
        again: { edge, end },
      });
    },
  );
  // Enter on a selected line's end: the Line tool then picks the card that end moves to.
  const pickEdgeEnd = useStableCallback((id: string, end: BoardLineEnd) => {
    const edge = edges.find((each) => each.id === id);
    if (edge === undefined || !canEdit) return;
    const box = boxes.get(end === "from" ? edge.to : edge.from);
    const moving = boxes.get(end === "from" ? edge.from : edge.to);
    if (box === undefined || moving === undefined) return;
    setPlacingComment(false);
    setArmedTool(null);
    setLineTool(true);
    const at = { x: moving.x + moving.width / 2, y: moving.y + moving.height / 2 };
    setLinking({
      from: end === "from" ? edge.to : edge.from,
      box,
      to: at,
      press: at,
      again: { edge, end },
    });
    surfaceRef.current?.focus({ preventScroll: true });
  });
  const startLink = (from: string, event: PointerEvent<HTMLElement>) => {
    const box = boxes.get(from);
    const at = pointerOnBoard(event);
    if (box === undefined || at === null || !canEdit) return;
    event.stopPropagation();
    holdPointer(event);
    setSelectedEdge(null);
    setLinking({
      from,
      box,
      to: at,
      press: { x: event.clientX, y: event.clientY },
      pointerId: event.pointerId,
    });
  };
  type LinkPointer = Pick<globalThis.PointerEvent, "clientX" | "clientY" | "pointerId" | "type">;
  const moveLink = useStableCallback((event: LinkPointer) => {
    if (linking?.pointerId === event.pointerId) drawLinkTo(event);
  });
  const endLink = useStableCallback((event: LinkPointer) => {
    if (linking === null || linking.pointerId !== event.pointerId) return;
    dropHeldPointer();
    const { from, press, again, tool } = linking;
    if (event.type !== "pointercancel") {
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) >= CLICK_SLOP;
      if (!moved && again === undefined && tool === true) {
        skipLineClick.current = true;
        markLinkTarget(null);
        setLinking({ from, box: linking.box, to: linking.to, press, tool });
        return;
      }
    }
    stopLinking();
    if (again !== undefined && edges.some((edge) => edge.id === again.edge.id)) {
      setSelectedEdge(again.edge.id);
    }
    if (event.type === "pointercancel") return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) >= CLICK_SLOP;
    // A grip sits on the end of any line drawn from it, so a click there is the line's.
    if (!moved && again === undefined) {
      setSelectedEdge(edgeAt(event.clientX, event.clientY));
      return;
    }
    if (tool === true) {
      skipLineClick.current = true;
      setLineTool(false);
      surfaceRef.current?.focus({ preventScroll: true });
    }
    const to = moved ? linkTargetAt(event.clientX, event.clientY, from) : null;
    if (to === null) return;
    if (again === undefined) addEdge(from, to.ref);
    else moveEdgeEnd(again.edge.id, again.end, to.ref);
  });
  // A line drawn from a grip follows its pointer anywhere: over other cards, off the grip after
  // a fast flick, and where the browser could not capture it, such as a scripted drag.
  const linkPointer = linking?.pointerId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens on the window for the pointer a grip drag holds, wherever it goes, until it lets go
  useEffect(() => {
    if (linkPointer === undefined) return;
    window.addEventListener("pointermove", moveLink, true);
    window.addEventListener("pointerup", endLink, true);
    window.addEventListener("pointercancel", endLink, true);
    return () => {
      window.removeEventListener("pointermove", moveLink, true);
      window.removeEventListener("pointerup", endLink, true);
      window.removeEventListener("pointercancel", endLink, true);
    };
  }, [linkPointer, moveLink, endLink]);
  const pressLineTool = (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    skipLineClick.current = false;
    if (event.button !== 0 || linking !== null || !canEdit) return;
    const target = linkTargetAt(event.clientX, event.clientY, null);
    const at = pointerOnBoard(event);
    const box = target === null ? undefined : boxes.get(target.ref);
    if (target === null || at === null || box === undefined) return;
    holdPointer(event);
    setSelectedEdge(null);
    markLinkTarget(null);
    setLinking({
      from: target.ref,
      box,
      to: at,
      press: { x: event.clientX, y: event.clientY },
      pointerId: event.pointerId,
      tool: true,
    });
  };
  /** With the Line tool: a click picks the card a line starts from, the next the one it ends on. */
  const pickLineEnd = (event: MouseEvent<HTMLElement>) => {
    if (skipLineClick.current) {
      skipLineClick.current = false;
      return;
    }
    const target = linkTargetAt(event.clientX, event.clientY, linking?.from ?? null);
    const at = pointerOnBoard(event);
    if (target === null || at === null) {
      stopLinking();
      setLineTool(false);
      return;
    }
    pickLineCard(target.ref, at, { x: event.clientX, y: event.clientY });
  };
  const pickLineCard = (ref: string, at: BoardPoint, press: BoardPoint) => {
    if (!canEdit) {
      stopLinking();
      setLineTool(false);
      return;
    }
    if (linking === null) {
      const box = boxes.get(ref);
      if (box === undefined) return;
      markLinkTarget(null);
      setLinking({ from: ref, box, to: at, press });
      return;
    }
    if (linking.again === undefined) addEdge(linking.from, ref);
    else moveEdgeEnd(linking.again.edge.id, linking.again.end, ref);
    stopLinking();
    setLineTool(false);
    surfaceRef.current?.focus({ preventScroll: true });
  };
  const startLineTool = () => {
    stopLinking();
    setPlacingComment(false);
    setArmedTool(null);
    setLineTool((on) => !on);
    surfaceRef.current?.focus({ preventScroll: true });
  };
  const startLinkNow = useStableCallback(startLink);
  const [linkHandlers] = useState<LinkHandlers>(() => ({ onStart: startLinkNow }));
  const link = canEdit ? linkHandlers : undefined;

  const closeComment = () => {
    setOpenComment(null);
    setDraftComment(null);
  };
  const startComment = () => {
    closeComment();
    setLineTool(false);
    stopLinking();
    setArmedTool(null);
    setPlacingComment((placing) => !placing);
    // Escape on the board stops placing.
    surfaceRef.current?.focus({ preventScroll: true });
  };
  // A card tool clicked waits for a click on the board; picked with a key, nothing points, so its
  // card is added at once where it fits.
  const pickCardTool = (tool: ArmedCardTool, event: MouseEvent<HTMLElement>) => {
    if (event.detail === 0) return addToolCard(tool, null);
    closeComment();
    setLineTool(false);
    stopLinking();
    setPlacingComment(false);
    setArmedTool((armed) => (armed === tool ? null : tool));
    surfaceRef.current?.focus({ preventScroll: true });
  };
  const placeToolCard = (event: MouseEvent<HTMLElement>) => {
    setArmedTool(null);
    const at = pointerOnBoard(event);
    if (armedTool !== null && at !== null) addToolCard(armedTool, at);
  };
  const pickShapeTool = (shape: RoomBoardShape, event: MouseEvent<HTMLElement>) => {
    setArmedShape(shape);
    if (event.detail === 0) return addToolCard("shape", null, shape);
    closeComment();
    setLineTool(false);
    stopLinking();
    setPlacingComment(false);
    setArmedTool("shape");
    surfaceRef.current?.focus({ preventScroll: true });
  };
  const placeDrawnCard = (
    tool: "shape" | "section",
    place: { readonly at: BoardPoint } | { readonly rect: BoardRect },
  ) => {
    setArmedTool(null);
    if ("at" in place) return addToolCard(tool, place.at);
    const { rect } = place;
    letGoForNewCard();
    if (tool === "section") {
      return addAndType(() =>
        addSection(undefined, { x: rect.x, y: rect.y, size: { w: rect.width, h: rect.height } }),
      );
    }
    addAndType(() =>
      !canEdit || full
        ? null
        : newNote(
            {
              ...boardNewShapeOrText("shape", armedShape),
              size: clampBoardSize({ w: rect.width, h: rect.height }),
            },
            { x: rect.x, y: rect.y },
            true,
          ),
    );
  };
  // On click, not on press: the press's own focus change would take the caret out of the field.
  const placeComment = (event: MouseEvent<HTMLElement>) =>
    placeCommentAt(pointerOnBoard(event), dataAt(event.clientX, event.clientY, "boardItem"));
  const placeCommentAt = (at: BoardPoint | null, under: string | null) => {
    setPlacingComment(false);
    if (at === null || !canEdit || full) return;
    const size = BOARD_PIN_SIZE * pinScale;
    const half = size / 2;
    const id = randomUUID();
    const on = under === null || isSectionRef(under) ? null : under;
    const target = on === null ? undefined : boxes.get(on);
    const spot =
      target === undefined
        ? { x: at.x - half, y: at.y - half }
        : {
            x: target.x + target.width + 8 / view.zoom,
            y: at.y - half,
          };
    setDraftComment({ id, on, ...settleBoardValue(spot) });
    setOpenComment(id);
  };
  // Enter or Space on a card, or a control in it, picks the card for the Line or Comment tool as a
  // click does, and on a line grip starts a line from its card. On the board itself, the Comment
  // tool comments in the middle of the view. Whether it took the key.
  const pickByKey = (event: ReactKeyboardEvent<HTMLElement>) => {
    const target = event.target;
    if ((event.key !== "Enter" && event.key !== " ") || event.repeat) return false;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
    if (!(target instanceof Element) || !event.currentTarget.contains(target)) return false;
    if (!isBoardKey(target)) return false;
    const item = target.closest<HTMLElement>("[data-board-item]");
    const ref = item?.dataset.boardItem;
    const box = ref === undefined ? undefined : boxes.get(ref);
    const grip = canEdit && target.closest("[data-board-link]") !== null;
    if (placingComment) {
      const area = boardAreaOf(surfaceRef.current);
      if (box !== undefined && ref !== undefined) {
        placeCommentAt({ x: box.x + box.width, y: box.y }, ref);
      } else if (target === event.currentTarget && area !== null) {
        const seen = visibleBoardRect(view, area);
        placeCommentAt({ x: seen.x + seen.width / 2, y: seen.y + seen.height / 2 }, null);
      } else return false;
    } else if (lineTool || grip) {
      if (item === null || box === undefined || ref === undefined) return false;
      if (!lineTool) {
        setPlacingComment(false);
        setArmedTool(null);
        setLineTool(true);
      }
      const drawn = item.getBoundingClientRect();
      const press = { x: drawn.left + drawn.width / 2, y: drawn.top + drawn.height / 2 };
      const out = { x: box.x + box.width + 48, y: box.y + box.height / 2 };
      if (linking?.from !== ref) pickLineCard(ref, out, press);
    } else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  const dragPin = (note: RoomBoardNote, dx: number, dy: number) =>
    dragBy({ kind: "note", id: note.id }, note, dx, dy, false);
  const dropPin = (note: RoomBoardNote) => release(() => letGo({ kind: "note", id: note.id }));
  const togglePin = (note: RoomBoardNote) => {
    // A comment on a spot of a slide opens there, in the slide editor, for whoever can edit.
    const onSlide = note.anchor?.slide;
    if (onSlide !== undefined && canEdit && slidePlaces.has(onSlide)) {
      closeComment();
      setSlideEditor({ ...slideOpen(onSlide), comment: note.id });
      return;
    }
    setDraftComment(null);
    setOpenComment((open) => (open === note.id ? null : note.id));
  };
  const changeComment = (noteId: string, change: RoomBoardChange) =>
    onChange === undefined
      ? Promise.resolve(false)
      : queueChange(noteRef(noteId), (retry) => onChange(change, retry), change);
  const sendComment = async (
    note: RoomBoardNote,
    text: string,
    mentions: ReadonlyArray<RoomBoardMention> = [],
  ) => {
    const named = mentions.length === 0 ? {} : { mentions };
    if (note.id !== draftNote?.id) {
      return changeComment(note.id, {
        type: "comment.reply",
        noteId: note.id,
        replyId: randomUUID(),
        text,
        ...named,
      });
    }
    const target = { kind: "note" as const, id: note.id };
    const taken = await changeComment(
      note.id,
      boardChangeOf(target, settleBoardValue({ ...note, text, ...named })),
    );
    if (!taken) return false;
    const to = boardCommentLineTo(shown, draftComment?.on ?? null);
    if (to !== null) {
      const line = randomUUID();
      // Part of starting the thread, which undo does not take back.
      withFlag(unrecorded, () => {
        send(
          { kind: "edge", id: line },
          { id: line, from: noteRef(note.id), to },
          boardEditKey(target),
        );
      });
    }
    setDraftComment(null);
    return true;
  };
  const askBoxes =
    askInComments && canEdit && onPromptBox !== undefined
      ? boardCommentAskBoxes(threadBoxes, viewer)
      : [];
  // The question goes in the thread as the asker's reply, then to the box with the whole thread.
  const askInComment = async (note: RoomBoardNote, boxId: string, text: string) => {
    if (onPromptBox === undefined) return false;
    if (text !== "") {
      const taken = await changeComment(note.id, {
        type: "comment.reply",
        noteId: note.id,
        replyId: randomUUID(),
        text,
      });
      if (!taken) return false;
    }
    // The board may not show the question yet, so the card adds it as the asker's.
    const card = boardCommentPromptCard(note, people, text);
    const sent = await onPromptBox(boxId, {
      text: text === "" ? BOARD_COMMENT_ASK_TEXT : text,
      cards: card === null ? [] : [card],
      artifactId: null,
      commentId: note.id,
    });
    // A question already in the thread leaves the field either way.
    return sent || text !== "";
  };
  const commentPanel = () => {
    if (openNote === null) return null;
    const pin = BOARD_PIN_SIZE * pinScale * view.zoom;
    return (
      <CommentThreadPanel
        key={openNote.id}
        note={openNote}
        people={people}
        draft={openNote === draftNote}
        canEdit={canEdit}
        pin={{
          x: view.x + openNote.x * view.zoom,
          y: view.y + openNote.y * view.zoom,
          width: pin,
          height: pin,
        }}
        askBoxes={askBoxes}
        onSend={(text, mentions) => sendComment(openNote, text, mentions)}
        onAsk={(boxId, text) => askInComment(openNote, boxId, text)}
        onRemoveReply={(replyId) =>
          void changeComment(openNote.id, {
            type: "comment.reply.remove",
            noteId: openNote.id,
            replyId,
          })
        }
        onReact={
          reactTo === undefined || openNote === draftNote
            ? undefined
            : (replyId, emoji) => {
                const entry =
                  replyId === undefined
                    ? openNote
                    : openNote.replies?.find((reply) => reply.id === replyId);
                if (
                  reactionLimitReached(entry?.reactions, emoji, viewer, ROOM_COMMENT_MAX_REACTIONS)
                ) {
                  toastManager.add({
                    type: "info",
                    title: "No more reactions fit",
                    description: "Take one off this comment before adding another.",
                  });
                  return;
                }
                void changeComment(openNote.id, {
                  type: "note.react",
                  noteId: openNote.id,
                  emoji,
                  ...(replyId === undefined ? {} : { replyId }),
                });
              }
        }
        onResolve={(resolved) => {
          const change = {
            type: "comment.resolve" as const,
            noteId: openNote.id,
            resolved,
          };
          void changeComment(openNote.id, change).then((taken) => {
            if (!taken || !resolved) return;
            toastManager.add({
              type: "success",
              title: "Comment resolved",
              description: "Find it again with Show resolved.",
              actionProps: {
                children: "Undo",
                onClick: () => void changeComment(openNote.id, { ...change, resolved: false }),
              },
            });
          });
        }}
        onDelete={
          canEdit && isRoomCardOwnedBy(openNote, viewer)
            ? () => {
                closeComment();
                send({ kind: "note", id: openNote.id }, null);
              }
            : undefined
        }
        onClose={closeComment}
      />
    );
  };
  const putSlideComment = useStableCallback((note: RoomBoardNote) =>
    send({ kind: "note", id: note.id }, note),
  );
  const removeSlideComment = useStableCallback((noteId: string) =>
    send({ kind: "note", id: noteId }, null),
  );
  // The deck's comment threads in the slide editor, changed as the board changes them here.
  const editorComments =
    slideEditor === null || slideEditorDeck === undefined || !canEdit
      ? undefined
      : slideCommentsLink({
          board: shown,
          people,
          slideIds: slideEditorDeck.slides.map((slide) => slide.id),
          markNumbers: marks.numbers,
          opening: slideEditor.comment,
          change: changeComment,
          put: putSlideComment,
          remove: removeSlideComment,
        });
  // What Select all takes: every card and section, as in FigJam, so moving it all keeps the frames.
  const selectableRefs = () =>
    [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin]):not([data-board-locked])",
      ) ?? []),
    ].flatMap((element) => element.dataset.boardItem ?? []);
  const selectAll = () => setSelection(boardSelectionWithLines(edges, new Set(selectableRefs())));
  const toggleSelected = (ref: string) =>
    setSelection((current) => {
      const next = new Set(current);
      if (!next.delete(ref)) next.add(ref);
      return next;
    });
  // Deleting takes effect at once, since Undo, or the toast's, puts it back. What Undo cannot put
  // back, as a thread box's conversation, asks first.
  // The comment threads on a deleted card go with it, and the same undo brings them back.
  const withCommentsOn = (noteIds: ReadonlyArray<string>) => [
    ...noteIds,
    ...boardCommentsOn(shown, noteIds, (id) => drawnItem(noteRef(id))?.offsetHeight).filter(
      (id) => {
        const comment = shown.notes.find((note) => note.id === id);
        return comment !== undefined && isRoomCardOwnedBy(comment, viewer);
      },
    ),
  ];
  const slideDeletions = (chosen: ReadonlyArray<string>) => {
    const deleting = new Set(chosen);
    const decks = new Map<BoardDeck, Array<string>>();
    for (const id of deleting) {
      const place = slidePlaces.get(id);
      if (
        place === undefined ||
        (place.deck.sectionId !== undefined && deleting.has(place.deck.sectionId))
      ) {
        continue;
      }
      decks.set(place.deck, [...(decks.get(place.deck) ?? []), id]);
    }
    return [...decks].map(([deck, noteIds]) => ({
      moves: boardDeckGapMoves(deck, noteIds),
      shrink: boardDeckShrink(slideBoard, deck, noteIds),
    }));
  };
  // `quietly`: undone from the board's history, as the slide editor does, with no toast.
  const removeNotes = (
    chosen: ReadonlyArray<string>,
    offerUndo: boolean | "quietly" = true,
    lineIds: ReadonlySet<string> = NO_SELECTION,
  ) => {
    const closing = slideDeletions(chosen);
    const noteIds = withCommentsOn(chosen);
    for (const id of noteIds) {
      const note = shown.notes.find((candidate) => candidate.id === id);
      const body = slideDrafts.get(id)?.body ?? note?.artifact?.body;
      if (body !== undefined && (isBoardSlide(body) || pastedPages.current.has(id))) {
        deletedSlideBodies.current.set(id, body);
      }
    }
    const { edgeIds } = boardDeletion(shown, noteIds, noteRestorable);
    const going = new Set(noteIds.map(noteRef));
    const sendDeletion = () => {
      for (const edge of edges) {
        if (lineIds.has(edge.id) && !going.has(edge.from) && !going.has(edge.to)) {
          send({ kind: "edge", id: edge.id }, null);
        }
      }
      for (const id of edgeIds) send({ kind: "edge", id }, null);
      for (const id of noteIds) send({ kind: "note", id }, null);
      for (const { moves, shrink } of closing) {
        moveNotesTo(moves);
        const section =
          shrink === undefined
            ? undefined
            : shown.notes.find((note) => note.id === shrink.sectionId);
        if (section !== undefined && shrink !== undefined) {
          changeNote(section, (current) => ({ ...current, size: shrink.size }));
        }
      }
    };
    if (offerUndo !== false) sendDeletion();
    else withFlag(unrecorded, sendDeletion);
    const steps = batch.current?.steps;
    if (steps === undefined || offerUndo !== true) return steps;
    const toast = toastManager.add({
      type: "info",
      title: chosen.length === 1 ? "Deleted" : `Deleted ${chosen.length}`,
      actionProps: {
        children: "Undo",
        onClick: () => {
          toastManager.close(toast);
          undoDeletion(steps);
        },
      },
    });
    offerHistoryStep(toast, (current) => isNewestDeletion(current, steps));
    return steps;
  };
  const deleteNow = (noteIds: ReadonlyArray<string>, lineIds: ReadonlySet<string>) => {
    if (boardDeletion(shown, withCommentsOn(noteIds), noteRestorable).undoable) {
      removeNotes(noteIds, true, lineIds);
    } else setConfirmingDelete({ noteIds, lineIds });
  };
  // A section with cards over it asks whether they go with it; they stay unless chosen.
  const deleteNotes = (noteIds: ReadonlyArray<string>, lineIds = NO_SELECTION) => {
    if (noteIds.length === 0) {
      if (lineIds.size > 0) removeNotes(noteIds, "quietly", lineIds);
      return;
    }
    const items = [
      ...(surfaceRef.current?.querySelectorAll<HTMLElement>(
        "[data-board-item]:not([data-board-pin]):not([data-board-section])",
      ) ?? []),
    ].map((item) => ({ ref: item.dataset.boardItem ?? "", rect: drawnRect(item) }));
    const over = drawnSections().flatMap(({ note, rect }) =>
      noteIds.includes(note.id) ? boardItemsCentredIn(items, rect, noteRef(note.id)) : [],
    );
    const cardIds = boardSectionCardsToDelete(shown, noteIds, over, viewer);
    if (cardIds.length === 0) deleteNow(noteIds, lineIds);
    else setDeletingSection({ noteIds, cardIds, lineIds });
  };
  // A box's chat stays where it is unless its owner, asked, deletes it too.
  const deletingBoxes = shown.notes.filter(
    (note) => note.kind === "thread" && confirmingDelete?.noteIds.includes(note.id) === true,
  );
  const boxChats = deletingBoxes.flatMap((box) => boxChatDeleter?.(box.id) ?? []);
  // Plain notes go without asking, except the done ones someone clears away together.
  const deletingDoneNotes =
    confirmingDelete?.noteIds.every(
      (id) => shown.notes.find((note) => note.id === id)?.kind === undefined,
    ) === true;
  // What is someone else's stays on the board, and selected; what goes leaves the selection with
  // it, and comes back selected with an undo.
  const deleteSelection = () => {
    deleteNotes(removal.noteIds, selectedLines);
    if (removal.left > 0) {
      toastManager.add({
        type: "info",
        title: `Left ${removal.left} ${removal.left === 1 ? "card" : "cards"} that ${removal.left === 1 ? "is" : "are"} someone else's`,
        description: "Only the owner and whoever added a card can delete it.",
      });
    }
  };
  const resize: CardResize | undefined = canEdit
    ? { onResize: resizeCard, onEnd: endCardResize }
    : undefined;
  // Locking keeps a section where it is; the cards over it stay free. It leaves the selection.
  const lockSection = (note: RoomBoardNote, locked: boolean) => {
    changeNote(note, ({ locked: _locked, ...rest }) =>
      locked ? { ...rest, locked: true as const } : rest,
    );
    if (locked) {
      setSelection((current) => {
        const next = new Set(current);
        return next.delete(noteRef(note.id)) ? next : current;
      });
    }
  };
  const shapeEdge = (edge: RoomBoardEdge, shape: BoardLineShape) => {
    rememberBoardLineShape(lineBoard, shape);
    if ((edge.shape ?? "curve") === shape) return;
    const { shape: _shape, ...rest } = edge;
    send({ kind: "edge", id: edge.id }, shape === "elbow" ? { ...rest, shape } : rest);
  };
  const removeEdge = (id: string) => {
    setSelectedEdge(null);
    send({ kind: "edge", id }, null);
  };
  // A card's "…" menu, which its right-click menu starts with too.
  // A slide's own actions, and Present on a section that holds slides.
  const slideMenuActions = (note: RoomBoardNote): ReadonlyArray<CardAction> => {
    if (note.section === true) {
      const first = slideDecks.find((deck) => deck.sectionId === note.id)?.slides[0];
      return first === undefined
        ? []
        : [{ label: "Present", run: () => presentSlides(first.id) }, ...exportActions(first.id)];
    }
    const slide = slideCardOf(note);
    if (slide === undefined) return [];
    return [
      ...(slide.onEdit === undefined ? [] : [{ label: "Edit slide", run: slide.onEdit }]),
      { label: "Present", run: slide.onPresent },
      ...(slide.onAddAfter === undefined ? [] : [{ label: "Add slide", run: slide.onAddAfter }]),
      ...exportActions(note.id),
    ];
  };
  const chatsMenuAction = (note: RoomBoardNote): ReadonlyArray<CardAction> => {
    const open = chatsOpenerFor(note);
    return open === undefined ? [] : [{ label: "Open in Chats", run: open }];
  };
  // A section made from a meeting in Scribe, which the viewer's own computer is asked for.
  const sectionMeetingActions = (note: RoomBoardNote): ReadonlyArray<CardAction> => {
    if (
      note.section !== true ||
      boardMeetings.open === undefined ||
      onPromptBox === undefined ||
      meetings?.canAsk !== true
    ) {
      return [];
    }
    const meeting = boardSectionMeeting(note, viewKey ?? shareId ?? title);
    return meeting === null
      ? []
      : [{ label: "Ask your agent about this meeting", run: () => askAboutMeeting(meeting) }];
  };
  const noteMenu = (note: RoomBoardNote): CardMenu => {
    const section = note.section === true;
    const plain = note.kind === undefined && note.pinnedTo === undefined;
    const use = section ? undefined : messageOf(note);
    const give = section ? undefined : giveOf(note);
    const canDelete = canEdit && isRoomCardOwnedBy(note, viewer) && note.locked !== true;
    const task = note.kind === "task";
    const take = task ? takeOf(note) : undefined;
    const assignTo = (assignee: RoomBoardAssignee | undefined) =>
      changeNote(note, ({ assignee: _assignee, ...rest }) =>
        assignee === undefined ? rest : { ...rest, assignee },
      );
    return {
      boardFocusTarget: () => surfaceRef.current,
      assign:
        task && canEdit
          ? [
              { label: "No one", run: () => assignTo(undefined) },
              ...(ownerAssignable ? [{}] : []).map((owner) => ({
                label: boardPersonName(people, undefined),
                run: () => assignTo(owner),
              })),
              ...guests.map((guest) => ({
                label: boardPersonName(people, guest.id),
                run: () => assignTo({ guestId: guest.id }),
              })),
            ]
          : undefined,
      onReact:
        section || reactTo === undefined || isBoardShapeOrText(note)
          ? undefined
          : (emoji) => reactTo(note, emoji),
      color:
        plain && note.textStyle === undefined && pickColor !== undefined
          ? {
              value: note.shape === undefined ? note.color : boardShapeFill(note),
              section,
              onPick: section
                ? (color) => changeNote(note, (current) => ({ ...current, color }))
                : (color) => pickColor(note, color),
            }
          : undefined,
      actions: [
        ...(section && canEdit ? [{ label: "Tidy", run: () => tidySection(note) }] : []),
        // A computer's older Tinkjam Sync drops the lock unsaid, so locking is offered on cloud boards.
        ...(section && canEdit && (note.locked === true || cloud !== undefined)
          ? [
              note.locked === true
                ? { label: "Unlock section", run: () => lockSection(note, false) }
                : { label: "Lock section", run: () => lockSection(note, true) },
            ]
          : []),
        ...(section && runTargets.length > 0
          ? [{ label: "Run this section's tasks", run: () => runSection(note) }]
          : []),
        ...sectionMeetingActions(note),
        ...(reactTo === undefined
          ? []
          : section
            ? [{ label: "Sort by votes", run: () => sortSectionByVotes(note) }]
            : boardVotable(note)
              ? [
                  {
                    label: boardVotedBy(note, viewer) ? "Remove my +1" : "+1",
                    run: () => voteOn([note]),
                  },
                ]
              : []),
        ...(canMakeTasks && boardNoteCanBeTask(note)
          ? [{ label: "Make it a task", run: () => makeTasks([note]) }]
          : []),
        ...(take === undefined ? [] : [{ label: "Take it to my agent", run: take }]),
        ...(task && canRunBoardTask(note, viewer) && runTargets.length > 0 && !taskBusy(note)
          ? [{ label: "Run with an agent", run: () => void openRun([note]) }]
          : []),
        ...(use === undefined ? [] : [{ label: "Use as message", run: use }]),
        ...(give === undefined ? [] : [{ label: "Give to my agent", run: give }]),
        ...(note.kind === "link" && note.image !== undefined && note.url !== undefined
          ? [{ label: "Open image", run: () => openImage(note.url) }]
          : []),
        ...(framePage !== undefined &&
        note.kind === "link" &&
        note.image === undefined &&
        boardCanFramePage(note.url, boardOwnHosts())
          ? [
              {
                label: note.framed === true ? "Hide page" : "Show page here",
                run: () => framePage(note, note.framed !== true),
              },
            ]
          : []),
        ...chatsMenuAction(note),
        ...slideMenuActions(note),
        ...(note.kind === "artifact" ? removeDoneAction(artifactNotes(note)) : []),
        ...(canDelete
          ? [
              {
                label: section ? "Delete section" : plain ? "Delete note" : "Delete card",
                run: () => deleteNotes([note.id]),
                destructive: true,
              },
            ]
          : []),
      ],
    };
  };
  const menuNoteOf = (ref: string | null) =>
    ref === null
      ? undefined
      : shown.notes.find((note) => note.kind !== "comment" && noteRef(note.id) === ref);
  // The room thread's card, and a person's or an agent's: not notes, with menus of their own.
  const isFixedCard = (ref: string | null) =>
    ref !== null && menuNoteOf(ref) === undefined && ref.startsWith(cardRef(""));
  const followAction = (guest: { readonly id: GuestId; readonly name: string }) =>
    online.includes(guest.id) && guest.id !== viewer
      ? [{ label: `Follow ${guest.name}`, run: () => follow.onFollow(guest.id) }]
      : [];
  const fixedCardActions = (ref: string): ReadonlyArray<CardAction> => {
    const box = threadBoxes.find((candidate) => boardBoxRef(candidate.id) === ref);
    const guest = guestCards.find((one) => cardRef(guestCardId(one)) === ref);
    const agent = agents.find((one) => cardRef(agentCardId(one.guest)) === ref);
    const workingOn = agent?.running?.artifactId ?? agent?.running?.taskId;
    const workedOn = workingOn === undefined ? null : drawnItem(noteRef(workingOn));
    return [
      ...(box === undefined ? [] : boxMenuActions(box)),
      ...(ref === cardRef(ROOM_BOARD_THREAD_CARD)
        ? [{ label: "Open chat", run: onOpenThread }]
        : []),
      ...(guest === undefined ? [] : followAction(guest)),
      ...(workingOn === undefined || workedOn === null
        ? []
        : [
            {
              label: "Show what it's working on",
              run: () => {
                setSelection(new Set([noteRef(workingOn)]));
                reveal(drawnRect(workedOn));
              },
            },
          ]),
      ...(agent === undefined ? [] : followAction(agent.guest)),
    ];
  };
  /** Opens the right-click menu at a point on screen, for the card there, which it selects. */
  const openMenu = (x: number, y: number, ref: string | null) => {
    const note = menuNoteOf(ref)?.id;
    const on = note !== undefined ? noteRef(note) : isFixedCard(ref) ? ref : null;
    if (on !== null && !selected.has(on)) {
      setSelection(new Set([on]));
      lastCard.current = on;
    }
    setSelectedEdge(null);
    const at = pointerOnBoard({ clientX: x, clientY: y }) ?? viewCentre();
    const guide = document
      .querySelector<HTMLElement>('[data-board-guide="open"]')
      ?.getBoundingClientRect();
    setContextMenu({
      x,
      y,
      at,
      ref: on,
      section: on === null ? boardSectionHolding(drawnSections(), [at])?.note.id : undefined,
      canPaste: false,
      collisionPadding:
        guide === undefined
          ? undefined
          : {
              top: 5,
              left: 5,
              right: 5,
              bottom: Math.max(5, window.innerHeight - guide.top + 8),
            },
    });
    void clipboardReadable().then((canPaste) => {
      if (!canPaste) return;
      setContextMenu((open) => (open?.x === x && open.y === y ? { ...open, canPaste } : open));
    });
  };
  const contextMenuParts = () => {
    if (contextMenu === null) return null;
    const { at, ref } = contextMenu;
    const note = menuNoteOf(ref);
    const several = ref !== null && selected.size > 1 && selected.has(ref);
    const fixed = !several && isFixedCard(ref);
    const entries = boardMenuEntries(
      several
        ? { kind: "selection", notes: selectedNotes, count: selected.size }
        : note !== undefined
          ? { kind: "card", note }
          : fixed
            ? { kind: "fixed-card" }
            : { kind: "canvas" },
      {
        viewer,
        canEdit,
        roomBoard: cards === undefined,
        canAdd: cannotAdd === null,
        canAddThread: cannotAddThread === null,
        canAddArtifact: cannotAddArtifact === null,
        canAddSlides: cannotAddDeck === null,
        meetings: boardMeetings.open !== undefined,
        canPaste: contextMenu.canPaste,
        marksStart: canEdit && (marksStart ?? viewer === null),
      },
    );
    const near = (kind: RoomBoardNote["kind"]) =>
      placeBoardItem(boardNewNoteSize(kind), at, takenRects());
    const runs: Record<BoardMenuEntry, CardAction> = {
      "add-note": {
        label: "Add note",
        shortcut: "N",
        run: () => typeAfterMenu(noteAt(at, "", true)),
      },
      "add-task": {
        label: "Add task",
        shortcut: "T",
        run: () => typeAfterMenu(addCard({ kind: "task" }, near("task"))),
      },
      "add-section": {
        label: "Add section",
        shortcut: "S",
        run: () =>
          typeAfterMenu(addSection(undefined, { x: Math.round(at.x), y: Math.round(at.y) })),
      },
      "add-link": {
        label: "Add link here",
        run: () => {
          // A link on the clipboard lands at once; else the link field opens.
          void readTextFromClipboard().then(
            (text) => {
              const url = boardUrlIn(text);
              if (url === null) startLinkDraft();
              else selectAdded(addLink(url, near("link")));
            },
            () => startLinkDraft(),
          );
        },
      },
      edit: {
        label: "Edit text",
        shortcut: "Enter",
        run: () => {
          if (ref === null) return;
          // Once the menu has closed, so focus stays in the text.
          window.requestAnimationFrame(() =>
            drawnItem(ref)
              ?.querySelector<HTMLElement>(
                'textarea[data-board-rest=""]:not([readonly]), input:not([type=checkbox]):not([readonly])',
              )
              ?.focus({ preventScroll: true }),
          );
        },
      },
      connect: {
        label: "Connect to…",
        shortcut: "L",
        run: () => {
          const box = ref === null ? undefined : boxes.get(ref);
          if (ref === null || box === undefined || cannotAddLine !== null) return;
          setPlacingComment(false);
          setLineTool(true);
          setLinking({
            from: ref,
            box,
            to: { x: box.x + box.width, y: box.y + box.height / 2 },
            press: { x: contextMenu.x, y: contextMenu.y },
          });
        },
      },
      "add-thread": {
        label: "Add agent box",
        run: bringAgent ?? (() => typeAfterMenu(addCard({ kind: "thread" }, near("thread")))),
      },
      "add-comment": {
        label: "Add comment",
        run: () => {
          commentAfterMenu.current = at;
        },
      },
      "add-artifact": {
        label: "Add page",
        run: () => typeAfterMenu(addCard({ kind: "artifact" }, near("artifact"))),
      },
      "add-slides": {
        label: "Add slides",
        run: () => void addSlides(at),
      },
      "add-meeting": {
        label: "Add from a meeting…",
        run: () => boardMeetings.open?.(),
      },
      paste: {
        label: "Paste",
        run: () =>
          void readBoardClipboard().then((data) => {
            if (data !== null) pasteData(data, at);
          }),
      },
      "select-all": {
        label: "Select all",
        shortcut: boardKeyLabel({ key: "A", mod: true }, isMacPlatform(navigator.platform)),
        run: selectAll,
      },
      fit: {
        label: "Fit to view",
        shortcut: boardKeyLabel({ key: "1", shift: true }, isMacPlatform(navigator.platform)),
        run: fitAll,
      },
      duplicate: {
        label: "Duplicate",
        shortcut: boardKeyLabel({ key: "D", mod: true }, isMacPlatform(navigator.platform)),
        run: duplicateSelection,
      },
      copy: {
        label: "Copy",
        shortcut: boardKeyLabel({ key: "C", mod: true }, isMacPlatform(navigator.platform)),
        run: () => {
          const copied = copyCards();
          if (copied === null) return;
          const { html, text } = copied.forms;
          void writeTextToClipboard(
            text,
            "text",
            html === "" ? undefined : { "text/html": html },
          ).catch(() => undefined);
        },
      },
      "start-here": {
        label:
          note !== undefined && shown.start === note.id
            ? "Stop starting new visitors here"
            : "Start here for new visitors",
        run: () => {
          if (note === undefined) return;
          onChange?.({ type: "board.start", noteId: shown.start === note.id ? null : note.id });
        },
      },
      "copy-link": {
        label: "Copy link",
        run: () => {
          if (note?.url !== undefined)
            void writeTextToClipboard(note.url, "link").catch(() => undefined);
        },
      },
      tidy: { label: "Tidy", run: tidySelection },
      "sort-votes": { label: "Sort by votes", run: sortSelectionByVotes },
      vote: {
        label: boardVoteToggles(selectedNotes, viewer).every((one) => boardVotedBy(one, viewer))
          ? "Remove my +1s"
          : "+1",
        run: () => voteOn(selectedNotes),
      },
      group: {
        label: "Group in a section",
        shortcut: boardKeyLabel({ key: "G", mod: true }, isMacPlatform(navigator.platform)),
        run: groupInSection,
      },
      delete: { label: "Delete", shortcut: "Delete", run: deleteSelection },
    };
    const pick = (...wanted: ReadonlyArray<BoardMenuEntry>) =>
      entries.filter((entry) => wanted.includes(entry)).map((entry) => runs[entry]);
    const box =
      several || ref === null
        ? undefined
        : threadBoxes.find((candidate) => boardBoxRef(candidate.id) === ref);
    const boxEntries = box === undefined ? [] : boxMenuActions(box);
    // Empty space in a section offers the section's own actions beside the board's.
    const menuNote =
      ref === null
        ? shown.notes.find((one) => one.section === true && one.id === contextMenu.section)
        : note;
    const own = several || menuNote === undefined ? undefined : noteMenu(menuNote);
    const card: CardMenu | undefined =
      own !== undefined
        ? { ...own, actions: [...boxEntries, ...own.actions] }
        : fixed && ref !== null
          ? { actions: fixedCardActions(ref) }
          : undefined;
    return {
      card:
        card === undefined
          ? undefined
          : { ...card, actions: card.actions.filter((action) => action.destructive !== true) },
      groups: [
        pick("edit", "connect"),
        pick(
          "add-thread",
          "add-note",
          "add-task",
          "add-comment",
          "add-section",
          "add-link",
          "add-artifact",
          "add-slides",
          "add-meeting",
        ),
        // The ask and the run open once the menu has closed, so it does not take their focus back.
        [
          ...(ref !== null && canAsk
            ? [
                {
                  label: "Ask an agent…",
                  run: () => {
                    askAfterMenu.current = true;
                  },
                },
              ]
            : []),
          ...(ref !== null && selectionRun.tasks.length > 0
            ? [
                {
                  label: "Run with an agent…",
                  run: () => {
                    runAfterMenu.current = true;
                  },
                },
              ]
            : []),
        ],
        pick("vote", "paste", "duplicate", "copy", "copy-link"),
        pick("tidy", "sort-votes", "group", "select-all", "fit"),
        [
          ...(card?.actions.filter((action) => action.destructive === true) ?? []),
          ...pick("delete").map((entry) => ({ ...entry, destructive: true })),
        ],
      ],
    };
  };

  const personName = (person: string) =>
    agentActivity.nameOf(person) ??
    boardPersonName(people, person === boardPersonKey(undefined) ? undefined : person);
  const summons = useBoardSummons({
    summon: cloud !== undefined && pointing && !viewOnly ? cursor.summon : undefined,
    following: following?.person ?? null,
    onFollow: (person) => follow.onFollow(person),
    nameOf: personName,
  });
  const followView = useStableCallback((viewport: RoomBoardViewport) => {
    const area = boardAreaOf(surfaceRef.current);
    if (area === null) return;
    setView(followBoardView(viewport, area));
    setFollowing((current) =>
      current === null || current.seen ? current : { ...current, seen: true },
    );
  });
  const followGone = useStableCallback(() => {
    if (following === null) return;
    const name = personName(following.person);
    setNotice(following.seen ? `${name} left the board` : `${name} is not on the board`);
    setFollowing(null);
  });
  const follow: BoardFollow = {
    following: following?.person ?? null,
    onFollow: (person) => {
      setNotice(null);
      if (following?.person === person) {
        setFollowing(null);
        return;
      }
      const boxId = boardAgentKeyBox(person);
      // A person's view arrives with their next view; an agent's only when it next changes
      // something, so the board goes to where it points now, or to its box.
      if (boxId !== null) {
        const cursor = agentActivity.store.cursors().find((one) => one.boxId === boxId);
        const box = drawnItem(boardBoxRef(boxId));
        if (cursor !== undefined) followView({ x: cursor.x, y: cursor.y, zoom: view.zoom });
        else if (box !== null) reveal(drawnRect(box));
      }
      setFollowing({ person, seen: false });
    },
    onView: followView,
    onGone: followGone,
    onBringEveryone: summons.bringEveryone,
    onSummons: summons.onSummons,
  };
  const isFollowing = following !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Escape stops following wherever focus is, as in FigJam: the header that starts it sits outside the board
  useEffect(() => {
    if (!isFollowing) return;
    const stop = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape in a field, menu or popover is theirs.
      if (event.target instanceof Element && event.target.closest(ESCAPE_KEEPERS) !== null) return;
      setFollowing(null);
    };
    window.addEventListener("keydown", stop);
    return () => window.removeEventListener("keydown", stop);
  }, [isFollowing, setFollowing]);
  const followButton = (person: string, name: string) => (
    <Button
      size="micro"
      variant={following?.person === person ? "secondary" : "ghost-muted"}
      aria-pressed={following?.person === person}
      onPointerDown={stopPointer}
      onClick={() => follow.onFollow(person)}
    >
      {following?.person === person ? "Following" : `Follow ${name}`}
    </Button>
  );

  // The Code view lists the board's agents, so only a board that has a room and its own boxes.
  const openInCode =
    cards !== undefined || room === null
      ? undefined
      : (boxId: string) => {
          setSelection(NO_SELECTION);
          setSelectedEdge(null);
          setCodeAgent(boxId);
          pickView("code");
        };
  /** What a thread box offers below its conversation, as its buttons and its right-click menu. */
  const boxActions = (box: BoardThreadBox) => {
    const context = contexts.get(box.id);
    // A box with several keeps a version in each: a reply rewrites the one its prompt box names.
    const canAddArtifact = canEdit && !full && !artifactsFull && context !== undefined;
    // Offered once per box; a box's changes show in each window it has a line to.
    const canAddCode =
      machineTools &&
      canEdit &&
      !full &&
      !codeFull &&
      roomBoxCodeWindows(shown, box.id).length === 0;
    // The pull request the box's thread is linked to, once, beside the box.
    const linkedPullRequest =
      cards !== undefined || !canEdit || full || pullRequestsFull
        ? null
        : roomPullRequestOf(
            boxPullRequestUrl?.(box.id) ??
              (box.id === ROOM_BOARD_ROOM_BOX ? ownerCode?.pullRequest?.url : undefined) ??
              "",
          );
    const boxPullRequest =
      linkedPullRequest !== null &&
      !shown.notes.some(
        (note) => note.kind === "pull-request" && note.url === linkedPullRequest.url,
      )
        ? linkedPullRequest
        : null;
    // Always offered to the owner: a box with no conversation yet says so in the panel.
    // A box whose last turn ran on a guest's machine has its conversation there, not here.
    const ranElsewhere =
      conversationBoxIds === undefined &&
      shown.notes.find((note) => note.id === box.id)?.thread?.turns.at(-1)?.guestId !== undefined;
    const conversation =
      onOpenConversation === undefined ||
      ranElsewhere ||
      (conversationBoxIds !== undefined && !conversationBoxIds.includes(box.id))
        ? undefined
        : () => onOpenConversation(box.id);
    return {
      from: boardBoxRef(box.id),
      artifact: canAddArtifact,
      code: canAddCode,
      pullRequest: boxPullRequest?.url ?? null,
      // The room thread's card opens its thread instead.
      conversation: box.id === ROOM_BOARD_ROOM_BOX ? undefined : conversation,
      inCode: openInCode === undefined ? undefined : () => openInCode(box.id),
    };
  };
  // Clears away the notes an agent is done with; it asks first, and one Undo brings them back.
  const removeDoneAction = (
    notes: ReturnType<typeof boardConnectedNotes>,
  ): ReadonlyArray<CardAction> => {
    const done = canEdit ? boardDoneNoteIds(notes, viewer) : [];
    return done.length === 0
      ? []
      : [
          {
            label: done.length === 1 ? "Remove 1 done note" : `Remove ${done.length} done notes`,
            run: () => setConfirmingDelete({ noteIds: done, lineIds: NO_SELECTION }),
            destructive: true,
          },
        ];
  };
  /**
   * Opens a box's conversation beside the board, as a double-click asks. A guest's own box opens
   * even before their computer answers, which the host waits for; anyone else's says whose it is.
   */
  const openBoxConversation = (box: BoardThreadBox) => {
    if (onOpenConversation === undefined) return;
    const open = boxActions(box).conversation;
    if (open !== undefined) {
      open();
      return;
    }
    if (viewer !== null && box.guestId === viewer) {
      onOpenConversation(box.id);
      return;
    }
    const ranBy =
      viewer === null
        ? shown.notes.find((note) => note.id === box.id)?.thread?.turns.at(-1)?.guestId
        : box.guestId;
    toastManager.add({
      type: "info",
      title: `This conversation is on ${boardPersonName(people, ranBy)}'s computer`,
      description: "Only they can open it.",
    });
  };
  /** A thread box's actions as entries of its right-click menu. */
  const boxMenuActions = (box: BoardThreadBox): ReadonlyArray<CardAction> => {
    const { from, artifact, code, pullRequest, conversation, inCode } = boxActions(box);
    return [
      ...removeDoneAction(connectedNotes([box.id])),
      ...(artifact ? [{ label: "New page", run: () => addBoxArtifact(from) }] : []),
      ...(code ? [{ label: "New code window", run: () => addBeside(from, "code", "from") }] : []),
      ...(pullRequest === null
        ? []
        : [
            {
              label: "Show pull request",
              run: () => addBeside(from, "pull-request", "from", pullRequest),
            },
          ]),
      ...(conversation === undefined ? [] : [{ label: "Open chat", run: conversation }]),
      ...(inCode === undefined ? [] : [{ label: "Open in Chats", run: inCode }]),
    ];
  };
  /** The box has replied or changed the board at least once. */
  const boxAnswered = (boxId: string) =>
    (boxId === ROOM_BOARD_ROOM_BOX
      ? messages.some((message) => message.author === null)
      : (shown.notes.find((note) => note.id === boxId)?.thread?.turns.length ?? 0) > 0) ||
    (shown.agentTurns ?? []).some((turn) => turn.boxId === boxId);
  /** The prompt box of a thread box, for the person it belongs to. */
  const boxPrompt = (box: BoardThreadBox, autoFocus = false) => {
    const context = contexts.get(box.id);
    return onPromptBox === undefined ||
      context === undefined ||
      !canPromptBoardBox(box, viewer) ? undefined : (
      <BoardPromptBox
        autoFocus={autoFocus}
        boxId={box.id}
        onStop={stopBox?.(box.id)}
        cards={context.cards}
        artifact={
          context.artifact === null
            ? null
            : { id: context.artifact.id, title: artifactName(context.artifact) }
        }
        artifacts={context.artifacts.map((artifact) => ({
          id: artifact.id,
          title: artifactName(artifact),
          updatedAt: artifact.artifact?.updatedAt,
        }))}
        onPickArtifact={(artifactId) => {
          setReplyCards((current) => keepReplyCards({ ...current, [box.id]: artifactId }));
          // Code shows the artifact the replies go into.
          pickCodeArtifact(box.id, artifactId);
        }}
        label={box.title === "" ? "Prompt this agent box" : `Prompt ${box.title}`}
        placeholder={box.guestId === undefined ? "Ask your agent" : guestBoxPlaceholder}
        model={renderBoxModel?.(box.id)}
        meetings={boardMeetings.open === undefined ? undefined : boxMeetings[box.id]}
        onRemoveMeeting={(meetingId) =>
          setBoxMeetings((current) => ({
            ...current,
            [box.id]: (current[box.id] ?? []).filter((one) => one.meetingId !== meetingId),
          }))
        }
        onPrompt={(prompt) => {
          rememberBoardAskTarget(askKey, box.id);
          return onPromptBox(box.id, prompt).then((sent) => {
            // Gone with the prompt: the next one starts without it.
            if (sent && (prompt.meetings?.length ?? 0) > 0) {
              setBoxMeetings(({ [box.id]: _sent, ...rest }) => rest);
            }
            return sent;
          });
        }}
        onPin={canEdit && onChange !== undefined ? pinPromptCard : undefined}
        summary={boardNotesSummary(connectedNotes([box.id]))}
        draft={bringIn.draftFor(box.id)}
      />
    );
  };
  const startBox =
    conversationStart === null
      ? undefined
      : threadBoxes.find((box) => box.id === conversationStart.boxId);
  /** What a thread box shows below its title, and its prompt box for the person it belongs to. */
  const boxParts = (box: BoardThreadBox, tail: ReactNode, fallback?: ReactNode) => {
    const work = shown.agentTurns?.findLast((turn) => turn.boxId === box.id);
    const prompt = boxPrompt(box);
    const body = (
      <>
        {tail}
        <BoxProgress
          boxId={box.id}
          headed
          stopInField={prompt !== undefined}
          fallback={fallback}
          approval={renderBoxApproval?.(box.id)}
          onStop={stopBox?.(box.id)}
          onResume={resumeBox?.(box.id)}
          ended={boxRunEnd?.(box.id)?.outcome ?? (boxAnswered(box.id) ? "done" : undefined)}
        />
        {work === undefined ? null : (
          <BoxBoardWork
            turn={work}
            onShow={() => showCards(work.cards.map((card) => card.id))}
            onUndo={agentTurnUndo(work)}
          />
        )}
        <BoxRequests
          requests={boardBoxRequests(room?.messages ?? [], box.id)}
          board={shown}
          people={people}
          onResolve={onResolveRequest}
          resolving={resolvingRequests}
          model={renderRequestModel?.(box.id)}
        />
      </>
    );
    const note = shown.notes.find((candidate) => candidate.id === box.id);
    const own = canPromptBoardBox(box, viewer);
    const isRoom = box.id === ROOM_BOARD_ROOM_BOX;
    const picked = isRoom ? shown.roomBoxModel : note?.boxModel;
    const model = isRoom
      ? (picked?.name ?? roomModel ?? work?.model)
      : boardAgentModel([
          note?.thread?.turns.at(-1),
          work,
          picked === undefined ? undefined : { model: picked.name, at: picked.at },
        ]);
    return {
      body,
      prompt,
      onOpen: onOpenConversation === undefined ? undefined : () => openBoxConversation(box),
      // The header: which agent, whose, and what the box offers, all in its one menu.
      names: [picked?.selection.instanceId, model],
      model,
      whose: boardBoxWhose(box, people, note?.thread?.turns.at(-1)),
      actionsOf: () => boxMenuActions(box),
      // Their own they can fix, so it is said in full by the field; anyone else's is just away.
      offline: boxOffline(box) && !own ? "Offline" : undefined,
      fieldNote: own ? boxOfflineNote(box) : undefined,
      only: own ? undefined : boardBoxOnlyLine(box, people),
    };
  };
  const roomBox = threadBoxes.find((box) => box.id === ROOM_BOARD_ROOM_BOX);
  const roomParts =
    roomBox === undefined
      ? null
      : boxParts(
          roomBox,
          <ThreadMessages messages={messages} />,
          hasProgress ? undefined : needsApproval ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="min-w-0 flex-1 text-xs font-medium text-warning">
                {viewer === null ? "Waiting for your approval" : "Waiting for the owner's approval"}
              </p>
              <Button size="xs" onPointerDown={stopPointer} onClick={onOpenThread}>
                Open chat
              </Button>
            </div>
          ) : undefined,
        );
  // Every thread box as the Agents panel lists it; their runs it reads from the live store.
  const agentEntries = threadBoxes.map((box): BoardAgentEntry => {
    const note = shown.notes.find((candidate) => candidate.id === box.id);
    const turn = note?.thread?.turns.at(-1);
    const work = shown.agentTurns?.findLast((candidate) => candidate.boxId === box.id);
    const workLine = work === undefined || work.undone === true ? "" : boardAgentTurnLine(work);
    const isRoom = box.id === ROOM_BOARD_ROOM_BOX;
    const picked = note?.boxModel;
    return {
      id: box.id,
      name: box.title || "Untitled agent box",
      whose: boardPersonName(people, box.guestId),
      own: canPromptBoardBox(box, viewer),
      person: box.guestId,
      personName: boardPersonOwnName(people, box.guestId),
      picture: boardPersonPicture(people, box.guestId),
      sender: people.ownerName ?? "the owner",
      color: boardCursorColor(guests, box.guestId),
      model: isRoom
        ? (roomModel ?? work?.model)
        : boardAgentModel([
            turn,
            work,
            picked === undefined ? undefined : { model: picked.name, at: picked.at },
          ]),
      end: boxRunEnd?.(box.id),
      work: workLine === "" ? undefined : workLine,
      tasks: boardAgentRunTasks(shown.notes, box.id),
      stop: stopBox?.(box.id),
      requests: boardBoxRequests(room?.messages ?? NO_GUEST_MESSAGES, box.id),
      canResolve: onResolveRequest !== undefined,
      answered: (isRoom ? messages.length > 0 : turn !== undefined) || work !== undefined,
      activity: boardAgentActivity([turn?.at, work?.at]),
      turnKey: `${isRoom ? (messages.at(-1)?.id ?? "") : (turn?.id ?? "")}|${work?.id ?? ""}|${work?.at ?? ""}`,
      offline: boxOffline(box),
      offlineOwn:
        !boxOffline(box) || box.guestId !== viewer ? undefined : ownAgentAway ? "away" : "absent",
      fallback:
        !isRoom || hasProgress
          ? undefined
          : needsApproval
            ? "approval"
            : agentWorking
              ? "working"
              : undefined,
    };
  });

  const agentRecent = boardAgentRecentTurns(shown.agentTurns ?? NO_AGENT_TURNS).map(
    ({ turn, line }): BoardAgentRecent => {
      const box = threadBoxes.find((candidate) => candidate.id === turn.boxId);
      return {
        id: turn.id,
        name: box === undefined ? "Removed agent box" : box.title || "Untitled agent box",
        color: boardCursorColor(guests, box?.guestId ?? turn.guestId),
        line,
        at: turn.at,
        undone: turn.undone === true,
        onShow: () => showCards(turn.cards.map((card) => card.id)),
        onUndo: agentTurnUndo(turn),
      };
    },
  );

  const linkBringIn = (note: RoomBoardNote) => {
    const action = note.kind === "link" ? bringIn.bringInOf(note) : null;
    return action === null
      ? undefined
      : { label: action.label, hint: action.hint, runs: action.run !== undefined };
  };
  // The same functions at every render, so a card whose own props did not change skips it.
  const noteDo = useStableCallbacks({
    move: dragNote,
    drop: dropNote,
    blur: leaveNoteText,
    revert: revertText,
    escape: escapeNoteText,
    text: writeNote,
    tick: tickTask,
    resize: resizeNote,
    pasteLink: pasteLinkInto,
    remove: (target: BoardTarget) => deleteNotes([target.id]),
    openReply: onOpenReply,
    use: (note: RoomBoardNote) => messageOf(note)?.(),
    give: (note: RoomBoardNote) => giveOf(note)?.(),
    addNext: (note: RoomBoardNote) => addAndType(() => addNextNote(note)),
    pickColor: (note: RoomBoardNote, color: RoomBoardNoteColor) => pickColor?.(note, color),
    framePage: (note: RoomBoardNote, framed: boolean) => framePage?.(note, framed),
    react: (note: RoomBoardNote, emoji: RoomBoardReactionEmoji) => reactTo?.(note, emoji),
    menu: noteMenu,
    bringIn: (note: RoomBoardNote) => bringIn.bringInOf(note)?.run?.(),
    resend: (note: RoomBoardNote) => {
      const status = noteStatusOf(note);
      if (status !== undefined) resendCard(status.card);
    },
    enterEmbed: (note: RoomBoardNote) => {
      if (note.kind === "link") return openEmbed(note.id);
      if (view.zoom < BOARD_EMBED_MIN_ZOOM) zoomToCard(noteRef(note.id));
      setEmbedInUse(note.id);
    },
    releaseEmbed: () => setEmbedInUse(null),
  });
  // As `pickColor`, `framePage` and `reactTo` are offered.
  const editsRoomCards = canEdit && cards === undefined;
  const boxNames = Object.fromEntries(threadBoxes.map(({ id }) => [id, boxName(id)]));
  const edgeArea = drawingArea([...boxes.values()]);
  const scaleZoom = boardScaleZoom(view.zoom);
  const farText = boardFarText(view.zoom);
  const scales = boardScaleStyle(scaleZoom);
  // What a line keeps out of: every card but the sections and comment pins it may cross.
  const lineObstacles: ReadonlyArray<BoardLineObstacle> = shown.notes
    .filter((note) => note.section !== true && note.kind !== "comment")
    .map((note) => noteRef(note.id))
    .concat(Object.keys(positions).map(cardRef))
    .flatMap((ref) => {
      const box = boxes.get(ref);
      return box === undefined ? [] : [{ ref, ...box }];
    });
  const [lineSidesOf] = useState(createBoardLineSides);
  const lineSides = lineSidesOf(edges, boxes, lineObstacles);
  const lineSlots = boardLineSlots(
    edges.flatMap((edge) => {
      const from = boxes.get(edge.from);
      const to = boxes.get(edge.to);
      return from === undefined || to === undefined
        ? []
        : [
            {
              id: edge.id,
              fromRef: edge.from,
              toRef: edge.to,
              from,
              to,
              sides: lineSides.get(edge.id),
            },
          ];
    }),
  );
  // Marker ids land in `url(#…)`, which takes no colons.
  // The person colour of whoever owns the card a line starts from: the agent that rewrites.
  const lineColor = (ref: string) =>
    boardCursorColor(guests, shown.notes.find((note) => noteRef(note.id) === ref)?.guestId);
  const markerId = `board-arrow${useId().replace(/[^\w-]/g, "")}`;
  // The Plan is the same tasks as the board's: a team's relay may not keep their status yet.
  const plannable = cards === undefined && room !== null;
  // Off the canvas: the Plan, the list or Code. The canvas stays laid out under each.
  const planShown = plannable && pickedView !== "board";
  const codeShown = planShown && pickedView === "code";
  const toolsAlongBottom = useToolsAlongBottom();
  // A selection belongs to the view it was made in: switching views lets go of it.
  const switchView = (next: BoardViewMode) => {
    setSelection(NO_SELECTION);
    setSelectedEdge(null);
    pickView(next);
  };
  const planColumns = planShown && !codeShown ? boardPlanColumns(shown.notes) : null;
  const planAttachments = planShown && !codeShown ? boardPlanAttachments(shown) : null;
  // A task an inbox item opened in the Plan.
  // Each new stamp opens a new task to write in the Plan, as the command menu asks.
  const [planAdd, setPlanAdd] = useState(0);
  const [planTask, setPlanTask] = useState<{ readonly id: string; readonly stamp: number } | null>(
    null,
  );
  const showFocus = (focus: BoardFocus) => {
    const done = showFocusedCard(focus);
    if (done && focus.conversation === true) openBoxConversationById(focus.noteId);
    return done;
  };
  /** One of this person's own agent boxes in the slide editor's Agent tab, as the box shows it. */
  const renderSlideAgent = (boxId: string) => (
    <>
      {boxId === ROOM_BOARD_ROOM_BOX ? (
        <ThreadMessages messages={messages} />
      ) : (
        <BoxTurns
          boxId={boxId}
          turns={shown.notes.find((note) => note.id === boxId)?.thread?.turns ?? []}
          setAside={setAsideTurns}
          people={people}
        />
      )}
      <BoxProgress
        boxId={boxId}
        approval={renderBoxApproval?.(boxId)}
        onStop={stopBox?.(boxId)}
        onResume={resumeBox?.(boxId)}
        ended={boxRunEnd?.(boxId)?.outcome ?? (boxAnswered(boxId) ? "done" : undefined)}
      />
      <BoxRequests
        requests={boardBoxRequests(room?.messages ?? [], boxId)}
        board={shown}
        people={people}
        onResolve={onResolveRequest}
        resolving={resolvingRequests}
        model={renderRequestModel?.(boxId)}
      />
    </>
  );
  const openBoxConversationById = (boxId: string) => {
    if (boxId === ROOM_BOARD_ROOM_BOX) {
      onOpenThread();
      return;
    }
    const box = threadBoxes.find((candidate) => candidate.id === boxId);
    if (box !== undefined) openBoxConversation(box);
  };
  const showFocusedCard = (focus: BoardFocus) => {
    const roomBox = focus.noteId === ROOM_BOARD_ROOM_BOX;
    if (!roomBox && !shown.notes.some((note) => note.id === focus.noteId)) return room !== null;
    if (roomBox) {
      if (planShown) {
        pickView("board");
        return false;
      }
      // The room thread's own box is a card, not a note: a board without one lets the ask go.
      if (drawnItem(boardBoxRef(focus.noteId)) === null) return room !== null;
      showBox(focus.noteId);
      return true;
    }
    if (focus.plan && plannable) {
      if (!planShown || codeShown) pickView("plan");
      setPlanTask({ id: focus.noteId, stamp: focus.stamp });
      return true;
    }
    if (planShown) {
      pickView("board");
      return false;
    }
    if (drawnItem(noteRef(focus.noteId)) === null) return false;
    showCards([focus.noteId]);
    return true;
  };
  useBoardFocusRequest(shareId, showFocus);
  // The owner's own board is asked by its view key: a board list knows no share id for it.
  useBoardFocusRequest(viewKey, showFocus);
  const placeTasks = (
    placements: ReadonlyArray<{ id: string; status: RoomTaskStatus; order: number }>,
  ) => {
    const ticked = placements.filter(
      ({ id, status }) =>
        status === "done" && shown.notes.some((note) => note.id === id && note.done !== true),
    );
    for (const placement of placements) {
      const note = shown.notes.find((candidate) => candidate.id === placement.id);
      if (note === undefined) continue;
      changeNote(note, (current) => ({
        ...boardPlanWithStatus(current, placement.status),
        order: placement.order,
      }));
    }
    unlineDone(ticked.map(({ id }) => id));
  };
  // Where each task this person moved to Done was before, so unticking it takes it back there.
  const rememberUndone = (placements: ReadonlyArray<{ id: string; status: RoomTaskStatus }>) => {
    for (const placement of placements) {
      const note = shown.notes.find((candidate) => candidate.id === placement.id);
      if (note === undefined || placement.status !== "done" || note.done === true) continue;
      beforeDone.current.set(note.id, { status: roomTaskStatus(note), order: note.order });
    }
  };
  const movePlanTask = (taskId: string, to: RoomTaskStatus, index: number) => {
    if (!canEdit || planColumns === null) return;
    const placements = boardPlanMove(planColumns, taskId, to, index);
    rememberUndone(placements);
    placeTasks(placements);
  };
  const movePlanTasks = (taskIds: ReadonlySet<string>, to: RoomTaskStatus) => {
    if (!canEdit || planColumns === null) return;
    const placements = boardPlanMoveAll(planColumns, taskIds, to);
    rememberUndone(placements);
    placeTasks(placements);
  };
  const addPlanTask = (status: RoomTaskStatus, text: string) => {
    if (!canEdit || full || planColumns === null) return;
    const { order, placements } = boardPlanAppendOrder(planColumns[status]);
    placeTasks(placements);
    const id = randomUUID();
    const { grow, ...at } = boardPlanTaskPlace(shown, [...cardIds, ...upcomingCardIds], (note) =>
      drawnHeights.get(noteRef(note.id)),
    );
    // The section it lands in grows first, so it never shows the task over its edge.
    const frame = grow === undefined ? undefined : shown.notes.find((note) => note.id === grow.id);
    if (frame !== undefined && grow !== undefined) {
      changeNote(frame, (current) => ({ ...current, size: grow.size }));
    }
    send(
      { kind: "note", id },
      settleBoardValue({
        ...boardPlanWithStatus(
          {
            id,
            text: text.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH),
            ...at,
            kind: "task",
            ...(viewer === null ? {} : { guestId: viewer }),
          },
          status,
        ),
        order,
      }),
    );
  };
  const showOnBoard = (task: RoomBoardNote) => {
    pickView("board");
    showCards([task.id]);
  };
  const planBox = (task: RoomBoardNote) => {
    const boxId = task.run?.boxId ?? planAttachments?.get(task.id)?.boxIds[0];
    if (boxId === undefined) return undefined;
    const box = threadBoxes.find((candidate) => candidate.id === boxId);
    return {
      id: boxId,
      name: box === undefined ? "Agent box" : box.title || boardBoxName(box, people),
      color: boardCursorColor(guests, box?.guestId),
    };
  };
  const planActions = (task: RoomBoardNote) => {
    const take = takeOf(task);
    return {
      onShow: () => showOnBoard(task),
      onRun:
        canRunBoardTask(task, viewer) && runTargets.length > 0 && !taskBusy(task)
          ? () => {
              showOnBoard(task);
              openRun([task]);
            }
          : undefined,
      onTake: take,
      onDelete:
        canEdit && isRoomCardOwnedBy(task, viewer) ? () => deleteNotes([task.id]) : undefined,
    };
  };
  const canAddOwnBox =
    cards === undefined && holds.agents && bringAgent === undefined && cannotAddThread === null;
  const codeOffer = boardCodeOffer({
    viewOnly,
    holdsAgents: cards === undefined && holds.agents,
    canBring: bringAgent !== undefined,
    hasComputer,
    away: ownAgentAway,
    canAdd: canAddOwnBox,
  });
  /**
   * An agent in the Code view. One of this person's own shows its conversation where this client
   * has it. Anyone else's shows what its box shows everyone, and takes nothing from this person.
   */
  const renderCodeAgent = (entry: BoardAgentEntry) => {
    const box = threadBoxes.find((candidate) => candidate.id === entry.id);
    if (box === undefined) return null;
    const own = canPromptBoardBox(box, viewer);
    const chat = own ? renderConversation?.(box.id) : null;
    if (chat != null) return chat;
    const work = shown.agentTurns?.findLast((turn) => turn.boxId === box.id);
    // The same prompt box its card has, for the person it belongs to only.
    const prompt = boxParts(box, null).prompt;
    return (
      <div className="flex min-h-0 flex-1 flex-col" data-code-agent-shared>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 scrollbar-gutter-both">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
            {own ? null : (
              <p className="text-xs text-muted-foreground">Only {entry.whose} can send it work.</p>
            )}
            {box.id === ROOM_BOARD_ROOM_BOX ? (
              <ThreadMessages messages={messages} />
            ) : (
              <BoxTurns
                boxId={box.id}
                box={box}
                turns={shown.notes.find((note) => note.id === box.id)?.thread?.turns ?? []}
                setAside={setAsideTurns}
                people={people}
              />
            )}
            <BoxProgress
              boxId={box.id}
              stopInField={prompt !== undefined}
              approval={renderBoxApproval?.(box.id)}
              onStop={stopBox?.(box.id)}
              onResume={resumeBox?.(box.id)}
              ended={boxRunEnd?.(box.id)?.outcome ?? (boxAnswered(box.id) ? "done" : undefined)}
            />
            {work === undefined ? null : (
              <BoxBoardWork
                turn={work}
                onShow={() => {
                  pickView("board");
                  showCards(work.cards.map((card) => card.id));
                }}
                onUndo={agentTurnUndo(work)}
              />
            )}
            <BoxRequests
              requests={boardBoxRequests(room?.messages ?? NO_GUEST_MESSAGES, box.id)}
              board={shown}
              people={people}
              onResolve={onResolveRequest}
              resolving={resolvingRequests}
              model={renderRequestModel?.(box.id)}
            />
          </div>
        </div>
        {prompt === undefined ? null : (
          <div className="shrink-0 border-t border-board-hairline p-3">
            <div className="mx-auto w-full max-w-2xl">{prompt}</div>
          </div>
        )}
      </div>
    );
  };
  const codeDeckOf = (noteId: string) => {
    const deck = slidePlaces.get(noteId)?.deck;
    return deck === undefined
      ? undefined
      : {
          sectionId: deck.sectionId,
          title: deck.title,
          slides: deck.slides.map((slide) => slide.id),
        };
  };
  /** A page or slide as Code lists it beside an agent with no line to it or to its deck. */
  const codeArtifactOf = (note: RoomBoardNote) => {
    const [artifact] = boardCodeArtifacts({
      rewritable: [],
      carried: [note],
      nameOf: artifactName,
      deckOf: codeDeckOf,
    });
    return artifact?.deck === undefined
      ? artifact
      : { ...artifact, deck: { ...artifact.deck, connected: [] } };
  };
  /** The artifacts an agent in the Code view is connected to, and the one its replies rewrite. */
  const codeArtifactsOf = (entry: BoardAgentEntry) => {
    const context = contexts.get(entry.id);
    const artifacts =
      context === undefined
        ? NO_CODE_ARTIFACTS
        : boardCodeArtifacts({
            rewritable: context.artifacts,
            carried: context.cards.map((card) =>
              roomArtifactSource(shown, roomBoardNoteOfRef(shown, card.ref)?.id),
            ),
            nameOf: artifactName,
            deckOf: codeDeckOf,
          });
    // A card opened in Chats with this agent shows beside it, connected or not.
    const openedNote =
      chatsCard?.boxId === entry.id
        ? shown.notes.find((note) => note.id === chatsCard.artifactId)
        : undefined;
    const opened = openedNote === undefined ? undefined : codeArtifactOf(openedNote);
    return {
      artifacts:
        opened === undefined || artifacts.some((artifact) => artifact.id === opened.id)
          ? artifacts
          : [...artifacts, opened],
      rewrites: context?.artifact?.id ?? null,
    };
  };
  const ownCodeAgent = (entry: BoardAgentEntry) => {
    const box = threadBoxes.find((candidate) => candidate.id === entry.id);
    return box !== undefined && onPromptBox !== undefined && canPromptBoardBox(box, viewer);
  };
  /**
   * Shows another of an agent's artifacts in Code. For this person's own agent, one its replies
   * can rewrite becomes the one they rewrite, as "Reply goes into" on its prompt picks it: kept in
   * this tab, told to no one. For anyone else's agent it changes only what this person sees. A deck
   * is no one card a reply goes into, so picking it leaves that as it is.
   */
  const pickCodeArtifactFor = (entry: BoardAgentEntry, artifact: BoardCodeArtifact) => {
    pickCodeArtifact(entry.id, artifact.id);
    if (artifact.deck === undefined && artifact.rewritable && ownCodeAgent(entry)) {
      setReplyCards((current) => keepReplyCards({ ...current, [entry.id]: artifact.id }));
    }
  };
  /**
   * Opens a page or slide in Chats beside this person's agent that rewrites it, else one connected
   * to it, else the one used last, with the card waiting in its prompt as Ask would send it. Nothing
   * goes until they press Send. Someone who cannot prompt sees it beside an agent connected to it.
   */
  const chatsOpenerFor = (note: RoomBoardNote): (() => void) | undefined => {
    if (openInCode === undefined || note.kind !== "artifact") return undefined;
    const source = roomArtifactSource(shown, note.id) ?? note;
    const deck = slidePlaces.get(source.id)?.deck;
    const inDeck = deck !== undefined && deck.slides.length > 1;
    // A slide's agent may work on another slide of its deck: Chats shows the deck.
    const ids = new Set([source.id, ...(inDeck ? deck.slides.map((slide) => slide.id) : [])]);
    const rewrites = (entry: BoardAgentEntry) => {
      const artifact = contexts.get(entry.id)?.artifact;
      return artifact != null && ids.has(artifact.id);
    };
    const connected = (entry: BoardAgentEntry) => {
      const context = contexts.get(entry.id);
      return (
        context !== undefined &&
        (context.artifacts.some((artifact) => ids.has(artifact.id)) ||
          context.cards.some((card) => {
            const carried = roomArtifactSource(shown, roomBoardNoteOfRef(shown, card.ref)?.id);
            return carried !== undefined && ids.has(carried.id);
          }))
      );
    };
    const pickFrom = (entries: ReadonlyArray<BoardAgentEntry>) =>
      entries.find(rewrites) ??
      entries.find(connected) ??
      entries.toSorted((a, b) => b.activity - a.activity)[0];
    // As Ask does: with no agent of this person's here, it brings one first.
    if (canEdit && bringAgent !== undefined) return bringAgent;
    const own = agentEntries.filter((entry) => askTargets.some((target) => target.id === entry.id));
    const agent =
      own.length > 0
        ? pickFrom(own)
        : pickFrom(agentEntries.filter((entry) => rewrites(entry) || connected(entry)));
    if (agent === undefined) return undefined;
    return () => {
      setSelection(NO_SELECTION);
      setSelectedEdge(null);
      setCodeAgent(agent.id);
      setChatsCard({ boxId: agent.id, artifactId: source.id });
      pickCodeArtifact(agent.id, codeArtifactOf(source)?.id ?? source.id);
      if (inDeck) codeDeckSlide.current = source.id;
      pickView("code");
      if (!own.includes(agent)) return;
      // As picking it in Chats does: a page its replies can rewrite becomes the one they do.
      if (!inDeck && contexts.get(agent.id)?.artifacts.some((one) => one.id === source.id)) {
        setReplyCards((current) => keepReplyCards({ ...current, [agent.id]: source.id }));
      }
      const key = boxThreadKey?.(agent.id);
      if (key === undefined) return;
      // One card waits at a time.
      if (chatsCardKey.current !== null && chatsCardKey.current !== key) {
        dropRoomBoardCardDraft(chatsCardKey.current);
      }
      chatsCardKey.current = key;
      takeRoomBoardCardToDraft(key, {
        title: artifactName(source),
        slide: slideCardOf(source) !== undefined,
        send: (text) => sendChatsCard(agent.id, source.id, text),
        focus: true,
      });
    };
  };
  /**
   * A deck in the Code view: all its slides, ringed where the agent is connected to some of them or
   * changed them last. Beside someone else's agent it is only looked at and presented.
   */
  const renderCodeDeck = (entry: BoardAgentEntry, deck: NonNullable<BoardCodeArtifact["deck"]>) => {
    const notes = new Map(shown.notes.map((note) => [note.id, note]));
    const slides = deck.slides.flatMap((id) => {
      const note = notes.get(id);
      const slide = note === undefined ? undefined : slideCardOf(note);
      return slide === undefined
        ? []
        : [{ id, page: slide.page, title: slide.title, writing: slideWriting(id) }];
    });
    if (slides.length === 0) return null;
    // What this agent wrote: its replies' slides, and the cards its last change to the board left.
    const work = shown.agentTurns?.findLast((turn) => turn.boxId === entry.id);
    const turnIds = new Set([
      ...(notes.get(entry.id)?.thread?.turns ?? []).map((turn) => turn.id),
      ...(shown.agentTurns ?? []).flatMap((turn) => (turn.boxId === entry.id ? [turn.id] : [])),
    ]);
    const changed = [
      ...(work?.cards ?? []).map((card) => ({ id: card.id, at: Date.parse(work?.at ?? "") || 0 })),
      ...slides.flatMap(({ id }) => {
        const version = roomArtifactSource(shown, id)?.artifact;
        return version === undefined || !turnIds.has(version.turnId)
          ? []
          : [{ id, at: Date.parse(version.updatedAt) || 0 }];
      }),
    ];
    const ringed = boardCodeDeckMarks(deck, changed);
    const edits = canEdit && onChange !== undefined && ownCodeAgent(entry);
    return {
      tools: false,
      node: (
        <BoardCodeDeckView
          slides={slides}
          marked={ringed.marked}
          mark={deck.connected.length < deck.slides.length ? "Connected" : "Changed last"}
          open={
            chatsCard?.boxId === entry.id && deck.slides.includes(chatsCard.artifactId)
              ? chatsCard.artifactId
              : ringed.open
          }
          boxName={boxName}
          onPresent={presentSlides}
          onEdit={edits ? openSlideEditor : undefined}
          marksOf={
            edits
              ? (slideId) => {
                  const note = roomArtifactSource(shown, slideId) ?? notes.get(slideId);
                  return {
                    pins: marks.pins.get(slideId) ?? NO_MARK_PINS,
                    onAdd: (mark: RoomBoardMark, words: string) => {
                      if (note !== undefined) markArtifact(note, note, mark, words);
                    },
                  };
                }
              : undefined
          }
          onView={(slideId) => {
            codeDeckSlide.current = slideId;
          }}
        />
      ),
    };
  };
  /** An artifact in the Code view, as its card shows it. Only looked at beside someone else's agent. */
  const renderCodeArtifact = (entry: BoardAgentEntry, artifact: BoardCodeArtifact) => {
    if (artifact.deck !== undefined) return renderCodeDeck(entry, artifact.deck);
    const note = roomArtifactSource(shown, artifact.id);
    if (note === undefined) return null;
    const edits = canEdit && onChange !== undefined && ownCodeAgent(entry);
    const slide = slideCardOf(note);
    const artifactMarks = edits
      ? {
          pins: marks.pins.get(note.id) ?? NO_MARK_PINS,
          onAdd: (mark: RoomBoardMark, words: string) => markArtifact(note, note, mark, words),
        }
      : undefined;
    const links = { spot: pageSpots.get(note.id) };
    return {
      // What its card floats over it: a page can always be refreshed, a slide presented.
      tools:
        edits ||
        slide !== undefined ||
        (note.artifact !== undefined && isBoardHtmlArtifact(note.artifact.body)),
      node:
        slide !== undefined ? (
          <RoomSlideLive
            noteId={note.id}
            body={slide.page}
            title={slide.title}
            artifact={note.artifact}
            writingFallback={slideWriting(note.id)}
            boxName={boxName}
            onEdit={undefined}
            onPresent={slide.onPresent}
            onRestore={edits ? restoreOf(note) : undefined}
            marks={artifactMarks}
            links={links}
            setAside={isOwnReplySetAside(
              note.replySetAside,
              people.viewer,
              note.artifact?.updatedAt,
            )}
          />
        ) : (
          <RoomArtifactLive
            noteId={note.id}
            title={note.text}
            artifact={note.artifact}
            author={
              note.artifact === undefined ? undefined : boardArtifactAuthor(note.artifact, people)
            }
            writingFallback={slideWriting(note.id)}
            boxName={boxName}
            onRestore={edits ? restoreOf(note) : undefined}
            onWrite={edits ? writeOf(note) : undefined}
            people={people}
            // No canvas pans or drags under it here, so the page is always in use, as a frame
            // elsewhere on the page is; only its card on the board lies under a cover.
            active
            marks={artifactMarks}
            links={links}
          />
        ),
    };
  };
  // The guide's steps, stable so a pan or a drag does not render the guide again. The invite link
  // and Share live in the header the host gives the board.
  // Only a control that is drawn: a narrow board folds some away, and a popover opened from a
  // hidden button would have nowhere to open from.
  const inviteFromGuide = useStableCallback(() => {
    const control = (selector: string) =>
      [...(surfaceRef.current?.parentElement?.querySelectorAll<HTMLElement>(selector) ?? [])].find(
        (element) => element.getClientRects().length > 0,
      ) ?? null;
    const invite =
      control("[data-cloud-board-invite]") ??
      control("[data-board-share], [data-cloud-board-people]") ??
      control("[data-board-share-more]");
    if (invite === null) {
      toastManager.add({ type: "info", title: "You cannot invite anyone to this board" });
      return;
    }
    invite.click();
  });
  const noteFromGuide = useStableCallback((event: MouseEvent<HTMLElement>) =>
    pickCardTool("note", event),
  );
  // Dot vote where the header has room for it, else the one button for Timer and Dot vote.
  const workshopFromGuide = useStableCallback(() => {
    const start = [
      ...(surfaceRef.current?.parentElement?.querySelectorAll<HTMLElement>(
        "[data-board-vote-start], [data-board-workshop-start], [data-board-timer-start]",
      ) ?? []),
    ].find((element) => element.getClientRects().length > 0);
    start?.click();
  });
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const power = useBoardPower({
    surfaceRef,
    onBoard: !planShown,
    onRecentlyDeleted: recentlyDeleted.open,
    onAddTemplate:
      canEdit && cards === undefined && !viewOnly
        ? () => {
            if (planShown) pickView("board");
            setTemplatePickerOpen(true);
          }
        : undefined,
    viewOnly,
    onShowGuide: canEdit
      ? () => {
          if (planShown) pickView("board");
          showBoardGuide();
        }
      : undefined,
    onAddTaskInPlan:
      planShown && !codeShown && canEdit && cannotAdd === null
        ? () => setPlanAdd((stamp) => stamp + 1)
        : undefined,
    title,
    board: shown,
    people,
    followable: guests
      .filter((guest) => guest.id !== viewer && online.includes(guest.id))
      .map((guest) => ({ id: guest.id, name: boardPersonName(people, guest.id) })),
    onFollow: follow.onFollow,
    zoom: view.zoom,
    selection: selected,
    onSelect: setSelection,
    onShowCard: (ref) => {
      setSelection(new Set([ref]));
      lastCard.current = ref;
      const element = drawnItem(ref);
      if (element !== null) reveal(drawnRect(element));
    },
    ...(cannotAdd === null && !viewOnly
      ? {
          onAddNote: (atPointer?: boolean) => addAtPointer("note", atPointer),
          onAddTask: (atPointer?: boolean) => addAtPointer("task", atPointer),
          onAddSection:
            cards === undefined
              ? (atPointer?: boolean) => addAtPointer("section", atPointer)
              : undefined,
          ...(keepsShapes
            ? {
                onAddShape: (shape: RoomBoardShape, atPointer?: boolean) =>
                  addAtPointer("shape", atPointer, shape),
                onAddText: (atPointer?: boolean) => addAtPointer("text", atPointer),
              }
            : {}),
          onAddLink: (url: string | null) =>
            url === null ? startLinkDraft() : selectAdded(addLink(url)),
        }
      : {}),
    onAddAgentBox:
      cards === undefined && holds.agents && !viewOnly
        ? (bringAgent ?? (cannotAddThread === null ? () => addToolWindow("thread") : undefined))
        : undefined,
    onLineTool: cannotAddLine === null && !viewOnly ? startLineTool : undefined,
    onSelectTool: () => {
      stopLinking();
      setLineTool(false);
      setPlacingComment(false);
    },
    onFit: fitAll,
    onZoomToSelection: zoomToSelection,
    onZoomBy: zoomBy,
    onPanBy: (dx, dy) => {
      setFollowing(null);
      glideView((current) => panBoardBy(current, dx, dy));
    },
    onGroup: cannotAdd === null && cards === undefined ? groupInSection : undefined,
    onMakeTasks: taskable.length === 0 ? undefined : () => makeTasks(taskable),
    onArrange: canEdit ? arrangeSelection : undefined,
    onSelectAll: canEdit ? selectAll : undefined,
    onUndo: canEdit ? () => travelTold("undo") : undefined,
    onRedo: canEdit ? () => travelTold("redo") : undefined,
    view: planShown ? pickedView : "board",
    onView: plannable ? switchView : undefined,
    chooseOwnBox: (then) => chooseDraftBox(null, (boxId) => then(boardBoxRef(boxId))),
    onAddOwnBox: canAddOwnBox
      ? () => {
          const id = flushSync(() =>
            addCard({ kind: "thread" }, freeSpot("thread", undefined, false)),
          );
          return id === null ? null : noteRef(id);
        }
      : undefined,
    onBringAgent: cards === undefined && !viewOnly ? bringAgent : undefined,
    onMeetings: boardMeetings.open,
    // Code shows a conversation itself, so none opens beside it.
    onToggleChat: codeShown ? undefined : onToggleChat,
  });
  // This person's own boxes, the one their words go to first: never the one for call requests.
  const voiceBoxes = ownAgentBoxes.filter((box) => box.title !== CALL_REQUESTS_BOX_TITLE);
  const voiceLastBox = lastBoardAskTarget(askKey);
  const voice = useBoardVoice({
    access: viewOnly || cards !== undefined || room === null || !canEdit ? undefined : voiceAccess,
    shown: !planShown,
    host: {
      surfaceRef,
      board: shown,
      viewer,
      selection: selected,
      presenting: presenting !== null,
      undoDepth: history.undo.length,
      labelOf: (note) => boardCardLabel(note, artifactName(note)),
      pointer: () => (pointerOver.current ? lastPointer.current : null),
      seen: seenRect,
      onSelect: setSelection,
      onShowCard: (ref) => {
        setSelection(new Set([ref]));
        lastCard.current = ref;
        const element = drawnItem(ref);
        if (element !== null) reveal(drawnRect(element));
      },
      onZoomToCard: zoomToCard,
      onFrame: frameCards,
      onFit: fitAll,
      onZoomToSelection: zoomToSelection,
      onZoomBy: zoomBy,
      onPanBy: (dx, dy) => {
        setFollowing(null);
        glideView((current) => panBoardBy(current, dx, dy));
      },
      onSelectAll: selectAll,
      onUndo: () => travelTold("undo"),
      onRedo: () => travelTold("redo"),
      ...(cannotAdd === null
        ? {
            onAdd: (kind, text, at) => {
              const fields = kind === "task" ? ({ kind: "task", text } as const) : { text };
              return flushSync(() =>
                newNote(fields, pointedSpot(boardNewNoteSize(fields.kind), at), at !== null),
              );
            },
            onAddSection: (name, at) =>
              flushSync(() =>
                addSection(undefined, {
                  ...(at === null
                    ? freeSpot(undefined, BOARD_SECTION_SIZE, false)
                    : pointedSpot(BOARD_SECTION_SIZE, at)),
                  text: name,
                }),
              ),
            onGroup: groupInSection,
          }
        : {}),
      onWrite: (noteId, text) => {
        const note = shown.notes.find((candidate) => candidate.id === noteId);
        if (note !== undefined) writeNote(note, text);
      },
      onSettle: (noteId) => leaveNoteText({ kind: "note", id: noteId }),
      onConnect: cannotAddLine === null ? addEdge : undefined,
      onTidy: tidySelection,
      onDuplicate: duplicateSelection,
      onDelete: deleteSelection,
      onNudge: nudge,
      onColor: (noteIds, color) => {
        const notes = shown.notes.filter(
          (note) =>
            noteIds.includes(note.id) &&
            note.kind === undefined &&
            note.pinnedTo === undefined &&
            note.section !== true &&
            note.textStyle === undefined,
        );
        for (const note of notes) changeNote(note, (current) => ({ ...current, color }));
        return notes.length;
      },
      onTasks: canMakeTasks
        ? (noteIds, mine) => {
            const assignee = viewer === null ? {} : { guestId: viewer };
            const notes = shown.notes.filter(
              (note) => noteIds.includes(note.id) && boardNoteCanBeTask(note),
            );
            for (const note of notes) {
              changeNote(note, (current) =>
                mine ? { ...boardNoteAsTask(current), assignee } : boardNoteAsTask(current),
              );
            }
            return notes.length;
          }
        : undefined,
      // The strip sits over the bottom of the board: what it points at is shown above it.
      onReveal: (rect) => {
        const area = boardAreaOf(surfaceRef.current);
        const strip = surfaceRef.current?.parentElement?.querySelector("[data-board-voice]");
        const under =
          area === null || strip == null
            ? 0
            : area.top + area.height - strip.getBoundingClientRect().top;
        reveal(rect, true, Math.max(BOARD_TOOLBAR_BAND, under));
      },
      boxWorking: (boxId) => liveStore.box(boxId) !== undefined,
      boxEnd: boxRunEnd,
      onPresent: (id) => {
        const deck =
          id === undefined
            ? (slideDecks.find(
                (candidate) =>
                  (candidate.sectionId !== undefined &&
                    selected.has(noteRef(candidate.sectionId))) ||
                  candidate.slides.some((slide) => selected.has(noteRef(slide.id))),
              ) ?? slideDecks[0])
            : slideDecks.find(
                (candidate) =>
                  candidate.sectionId === id || candidate.slides.some((slide) => slide.id === id),
              );
        const first = deck?.slides[0];
        if (first === undefined) return false;
        presentSlides(first.id);
        return true;
      },
      ownBox: voiceBoxes.find((box) => box.id === voiceLastBox)?.id ?? voiceBoxes[0]?.id ?? null,
      ownBoxes: ownAgentBoxes.map((box) => box.id),
      // Theirs, outside their undo, as the box for requests from the call is.
      onAddOwnBox: canAddOwnBox
        ? () => {
            const boxId = randomUUID();
            flushSync(() =>
              withFlag(unrecorded, () =>
                send(
                  { kind: "note", id: boxId },
                  settleBoardValue({
                    id: boxId,
                    text: "",
                    ...freeSpot("thread", boardNewNoteSize("thread"), false),
                    kind: "thread",
                    ...(viewer === null ? {} : { guestId: viewer }),
                  }),
                  noteRef(boxId),
                ),
              ),
            );
            return boxId;
          }
        : undefined,
      onAsk:
        onPromptBox === undefined
          ? undefined
          : (boxId, text) =>
              askAgent(boxId, text, { refs: selected, newBoxId: boxId }, undefined, true),
      onStopBox: (boxId) => void stopBox?.(boxId)?.(),
      onUndoAgent: (turnId) => {
        const turns = shown.agentTurns ?? NO_AGENT_TURNS;
        const own = new Set(ownAgentBoxes.map((box) => box.id));
        const turn =
          turnId === undefined
            ? turns.findLast((candidate) => own.has(candidate.boxId) && candidate.undone !== true)
            : turns.find((candidate) => candidate.id === turnId);
        return (turn === undefined ? undefined : agentTurnUndo(turn))?.(true) ?? false;
      },
      onQuietAgent: agentActivity.store.setQuiet,
    },
  });

  return (
    <div className="@container/board flex min-h-0 min-w-0 flex-1 flex-col overflow-clip overscroll-none">
      {/* The board fills this below its header; the tools, zoom and minimap float over the canvas. */}
      <div
        className={cn(
          "group/room relative flex min-h-0 flex-1 flex-col",
          planShown && "bg-background",
        )}
        data-selection-docked={dockedSelection ? "" : undefined}
      >
        {power.overlay}
        {voice.strip}
        {recentlyDeleted.panel}
        <Dialog open={templatePickerOpen} onOpenChange={setTemplatePickerOpen}>
          <DialogPopup finalFocus={() => surfaceRef.current}>
            <DialogHeader>
              <DialogTitle>Add from template</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {BOARD_TEMPLATES.filter((template) => template.items.length > 0).map((template) => (
                  <Button
                    key={template.id}
                    variant="ghost"
                    onClick={() => {
                      flushSync(() => setTemplatePickerOpen(false));
                      // Now, not once the picker has faded out: Ctrl+Z right after undoes it.
                      surfaceRef.current?.focus({ preventScroll: true });
                      const placed = pasteCopy(boardTemplateCopy(template), null, "Added");
                      if (placed !== null) showWhole(placed);
                    }}
                  >
                    {template.name}
                  </Button>
                ))}
              </div>
            </DialogPanel>
          </DialogPopup>
        </Dialog>
        <div
          className={cn(
            "z-30 shrink-0",
            // Over the canvas its groups float and the board shows between them.
            planShown ? "relative" : "pointer-events-none absolute inset-x-0 top-0",
          )}
        >
          {/* The same three groups above the canvas and the Plan: the board's name, its views, its people. */}
          <header
            ref={headerRef}
            data-board-chrome="top"
            className={cn(
              // One row where it fits; a narrow board puts the views on a row of their own.
              "relative z-30 flex shrink-0 items-start gap-3 px-2 pt-1.5 pb-2",
              "@max-[41rem]/board:flex-wrap @max-[41rem]/board:gap-x-2 @max-[41rem]/board:gap-y-2",
            )}
          >
            {/* Never narrower than its controls and the first word or so of the title. */}
            <div className="flex min-w-44 flex-1 basis-0 @max-[41rem]/board:min-w-0">
              {/* Folded, the sidebar's toggle rests in this group's left end. */}
              <BoardIsland
                className={cn("min-w-0 gap-1 pl-3", COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS)}
              >
                {backLabel === null ? null : (
                  <>
                    <Button size="sm" variant="ghost" onClick={onBack ?? onOpenThread}>
                      <ArrowLeftIcon />
                      <ToolLabel>{backLabel}</ToolLabel>
                    </Button>
                    <span aria-hidden className="me-1.5 h-4 w-px shrink-0 bg-board-hairline" />
                  </>
                )}
                <h1 className="min-w-12 max-w-72 truncate text-ui-md font-semibold text-foreground">
                  {titleEditor ?? title}
                  {sharing === undefined ? (
                    <span className="ms-2 text-ui-sm font-normal text-muted-foreground">
                      {room === null ? "Not shared" : (summary ?? roomSummary(room, online.length))}
                    </span>
                  ) : null}
                </h1>
                {power.menu}
              </BoardIsland>
            </div>
            {plannable ? (
              // A share of the row like either side; the views show their names only where it fits them.
              <div
                className={cn(
                  "@container/views flex min-w-40 flex-1 basis-0 justify-center @max-[41rem]/board:order-last @max-[41rem]/board:basis-full",
                )}
              >
                <BoardIsland className="px-1">
                  <BoardViewSwitch view={planShown ? pickedView : "board"} onView={switchView} />
                </BoardIsland>
              </div>
            ) : null}
            <div className="flex min-w-max flex-1 basis-0 justify-end @max-[41rem]/board:flex-none">
              {/* A phone hides the wide-only controls; with no other to hold, the group goes too. */}
              <BoardIsland className="gap-1.5 @max-xl/board:not-has-[button:not([data-board-wide-only],[data-board-wide-only]_*)]:hidden">
                {boardMeetings.control}
                {workshopLink === undefined ? null : (
                  <BoardWorkshopTools link={workshopLink} selectedNotes={selectedNotes} />
                )}
                {cards !== undefined || room === null || suggestions === undefined ? null : (
                  <BoardSuggestionsTray
                    suggestions={suggestions}
                    open={suggestionsOpen}
                    onOpenChange={setSuggestionsOpen}
                    canAdd={canEdit && !full}
                    canRun={askTargets.length > 0}
                    onAdd={addSuggestion}
                  />
                )}
                {cards !== undefined || room === null ? null : (
                  <BoardAgents
                    suggest={
                      suggestions === undefined ? null : (
                        <SuggestAsIWork suggestions={suggestions} />
                      )
                    }
                    entries={agentEntries}
                    viewer={viewer}
                    open={agentsOpen}
                    onOpenChange={setAgentsOpen}
                    onShow={(boxId) => {
                      if (planShown) pickView("board");
                      showBox(boxId);
                    }}
                    onShowTask={(noteId) => {
                      if (planShown) pickView("board");
                      showCards([noteId]);
                    }}
                    isOnScreen={boxOnScreen}
                    hasThreadBoxes={threadBoxes.some((box) => box.id !== ROOM_BOARD_ROOM_BOX)}
                    cloud={!holds.agents}
                    viewing={viewOnly}
                    bringAgent={bringAgent}
                    takeAgentAway={takeAgentAway}
                    changeAgentFolder={changeAgentFolder}
                    recent={agentRecent}
                    onOpenInCode={openInCode}
                    renderNeeds={(entry, need) =>
                      need === "approval" ? (
                        (renderBoxApproval?.(entry.id) ?? null)
                      ) : (
                        <BoxRequests
                          requests={entry.requests}
                          board={shown}
                          people={people}
                          onResolve={onResolveRequest}
                          resolving={resolvingRequests}
                          model={renderRequestModel?.(entry.id)}
                        />
                      )
                    }
                  />
                )}
                {sharing === undefined ? null : (
                  <BoardFollowContext value={follow}>
                    <div
                      className={cn(
                        "flex min-w-0 items-center justify-end gap-2 overflow-hidden @max-xl/board:gap-1",
                        !sharingFolds && "@max-xl/board:hidden",
                      )}
                    >
                      {sharing}
                    </div>
                    <div
                      data-board-wide-only={sharingFolds ? "" : undefined}
                      className={
                        sharingFolds
                          ? "hidden @xl/board:@max-[62rem]/board:flex"
                          : "flex @xl/board:hidden"
                      }
                    >
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label="Share and people"
                              data-board-share-more
                            />
                          }
                        >
                          <EllipsisIcon />
                        </PopoverTrigger>
                        <PopoverPopup side="bottom" align="end" sideOffset={8}>
                          <div className="flex flex-wrap items-center gap-1.5 [&_:is([data-board-share],[data-cloud-board-people],[data-cloud-board-faces])]:hidden">
                            {sharing}
                          </div>
                        </PopoverPopup>
                      </Popover>
                    </div>
                  </BoardFollowContext>
                )}
              </BoardIsland>
            </div>
          </header>
          {sharingBanner === undefined || sharingBanner === null ? null : (
            <div className="pointer-events-auto">{sharingBanner}</div>
          )}
          {/* Passing states sit under the header's right end (and any banner), never squeezing the title. */}
          <div className="pointer-events-auto absolute end-2 top-full flex flex-col items-end gap-2">
            {firstView === null || view !== firstView || planShown || selected.size > 0 ? null : (
              <BoardFloat className="gap-2 py-1 ps-3 pe-1 text-xs" data-board-first-view>
                Showing where to start
                <Button size="xs" variant="ghost" onClick={() => thenBoard(fitAll)}>
                  Fit board
                </Button>
              </BoardFloat>
            )}
            {cardsUsedNote === null ? null : (
              <BoardFloat className="px-3 py-1.5" data-board-cards-used>
                <span className="text-xs text-muted-foreground">{cardsUsedNote}</span>
              </BoardFloat>
            )}
            {notice === null ? null : (
              <BoardFloat className="px-3 py-1.5">
                <span role="status" className="text-xs text-muted-foreground">
                  {notice}
                </span>
              </BoardFloat>
            )}
            {summons.prompt}
            {workshopLink === undefined ? null : (
              <BoardVoteBanner
                link={workshopLink}
                board={shown}
                closed={voteClosed}
                onClose={closeVote}
                onSortByVotes={canEdit ? sortVoteByVotes : undefined}
              />
            )}
            <PresentingNotices
              link={livePresent}
              decks={slideDecks}
              presentingDeckId={presentedDeck === undefined ? null : deckIdOf(presentedDeck)}
              onFollow={(slideId) => {
                setSlideEditor(null);
                setPresenting({ ...slideOpen(slideId), fromEditor: false, follow: true });
              }}
              onGoOn={(slideId, step) => {
                setSlideEditor(null);
                setPresenting({ ...slideOpen(slideId), fromEditor: false, step });
              }}
            />
            {following === null ? null : (
              <BoardFloat className="gap-2 py-1 ps-3 pe-1 text-xs">
                Following {personName(following.person)}
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => thenBoard(() => setFollowing(null))}
                >
                  Stop following
                </Button>
              </BoardFloat>
            )}
          </div>
        </div>
        {/* Someone who can only look gets no tools at all, not hidden ones. */}
        {viewOnly ? null : (
          <div
            data-board-chrome="rail"
            inert={planShown}
            className={cn(
              // A rail down the board's left, centred between the header and the zoom corner. A
              // narrow board lays it along the bottom instead, as a phone's thumb expects.
              "pointer-events-none absolute top-[calc(var(--board-header-height,3.5rem)+0.875rem)] bottom-[8.75rem] left-2 z-30 flex items-center",
              "@max-xl/board:inset-x-3 @max-xl/board:top-auto @max-xl/board:bottom-3 @max-xl/board:justify-center",
              toolsAlongBottom && "inset-x-3 top-auto bottom-2 justify-center",
              planShown && "invisible",
            )}
          >
            {/* Tighter on the narrowest phones, so the last tool stays inside it. */}
            <BoardFloat
              className={cn(
                "pointer-events-auto max-h-full max-w-full gap-0.5 overflow-y-auto p-1 @max-xl/board:flex-row @max-xl/board:overflow-x-auto @max-xl/board:overflow-y-visible @max-sm/board:gap-0 @max-sm/board:px-0.5",
                toolsAlongBottom || linkDraft !== null
                  ? BOARD_TOUCH_ROW
                  : BOARD_TOUCH_COLUMN_OR_ROW,
                linkDraft === null && "flex-col",
                toolsAlongBottom && "flex-row overflow-x-auto overflow-y-visible",
                "[scrollbar-width:none]",
                "pointer-fine:[scrollbar-width:thin]",
              )}
            >
              {linkDraft === null ? (
                <>
                  <WhyNot reason={cannotAdd}>
                    <BoardTool
                      label="Note"
                      hint="Note (N)"
                      aria-pressed={armedTool === "note"}
                      disabled={cannotAdd !== null}
                      onClick={(event) => pickCardTool("note", event)}
                    >
                      <NoteToolMark color={noteColor} />
                    </BoardTool>
                  </WhyNot>
                  <WhyNot reason={cannotAdd}>
                    <BoardTool
                      label="Task"
                      hint="Task (T)"
                      aria-pressed={armedTool === "task"}
                      disabled={cannotAdd !== null}
                      onClick={(event) => pickCardTool("task", event)}
                    >
                      <SquareCheckIcon />
                    </BoardTool>
                  </WhyNot>
                  {cards === undefined ? (
                    <span className="contents @max-xl/board:hidden">
                      <WhyNot reason={cannotAdd}>
                        <BoardTool
                          label="Section"
                          hint="Section (S)"
                          aria-pressed={armedTool === "section"}
                          disabled={cannotAdd !== null}
                          onClick={(event) => pickCardTool("section", event)}
                        >
                          <FrameIcon />
                        </BoardTool>
                      </WhyNot>
                    </span>
                  ) : null}
                  {keepsShapes ? (
                    // Like Section, off the narrow board's bar, which has room for the main few.
                    <span className="contents @max-xl/board:hidden">
                      <WhyNot reason={cannotAdd}>
                        <BoardShapeTool
                          armed={armedTool === "shape" ? armedShape : null}
                          disabled={cannotAdd !== null}
                          side={toolsAlongBottom ? "top" : "right"}
                          onPick={pickShapeTool}
                        />
                      </WhyNot>
                      <WhyNot reason={cannotAdd}>
                        <BoardTool
                          label="Text"
                          hint="Text (Shift+T)"
                          aria-pressed={armedTool === "text"}
                          disabled={cannotAdd !== null}
                          onClick={(event) => pickCardTool("text", event)}
                        >
                          <TypeIcon />
                        </BoardTool>
                      </WhyNot>
                    </span>
                  ) : null}
                  {cards !== undefined ? null : <BoardToolDivider />}
                  <WhyNot reason={cannotAddLine}>
                    <BoardTool
                      label="Line"
                      hint="Line (L): click a card, then another"
                      aria-pressed={lineTool}
                      disabled={cannotAddLine !== null}
                      onClick={startLineTool}
                    >
                      <SplineIcon />
                    </BoardTool>
                  </WhyNot>
                  {cards === undefined ? (
                    <WhyNot reason={cannotAdd}>
                      <BoardTool
                        label="Comment"
                        aria-pressed={placingComment}
                        disabled={cannotAdd !== null}
                        onClick={() => thenBoard(startComment)}
                      >
                        <MessageCircleIcon />
                      </BoardTool>
                    </WhyNot>
                  ) : null}
                  {cards !== undefined ? null : <BoardToolDivider />}
                  {cards !== undefined || !holds.agents ? null : onAddThread === undefined ? (
                    <WhyNot reason={cannotAddThread}>
                      <BoardTool
                        label="Agent box"
                        hint="Agent box: everyone sees its replies"
                        disabled={cannotAddThread !== null}
                        onClick={bringAgent ?? (() => addToolWindow("thread"))}
                      >
                        <BotIcon />
                      </BoardTool>
                    </WhyNot>
                  ) : (
                    <Menu>
                      <WhyNot reason={cannotAddThread}>
                        <Tooltip>
                          <TooltipTrigger
                            delay={200}
                            render={
                              <MenuTrigger
                                disabled={cannotAddThread !== null}
                                render={<BoardDockButton aria-label="Agent box" />}
                              />
                            }
                          >
                            <BotIcon />
                          </TooltipTrigger>
                          <TooltipPopup side={toolsAlongBottom ? "top" : "right"}>
                            Agent box: everyone sees its replies
                          </TooltipPopup>
                        </Tooltip>
                      </WhyNot>
                      {/* The new box's name field keeps the caret it took. */}
                      <MenuPopup
                        align="start"
                        finalFocus={() => isBoardKey(document.activeElement)}
                      >
                        <MenuItem onClick={() => addToolWindow("thread")}>New agent box</MenuItem>
                        <MenuItem
                          onClick={() => {
                            const at = freeSpot("thread");
                            const size = boardNewNoteSize("thread");
                            reveal({ ...at, width: size.w, height: size.h }, true);
                            onAddThread(at);
                          }}
                        >
                          Add one of your chats…
                        </MenuItem>
                      </MenuPopup>
                    </Menu>
                  )}
                  {/* Page and Slides wait in More on a phone, so the bar fits its width. */}
                  {cards === undefined ? (
                    <span className="contents @max-xl/board:hidden">
                      <WhyNot reason={cannotAddArtifact}>
                        <BoardTool
                          label="Page"
                          hint="Page: a document your agent writes, or you write, for everyone to see"
                          disabled={cannotAddArtifact !== null}
                          onClick={() => addToolWindow("artifact")}
                        >
                          <FileTextIcon />
                        </BoardTool>
                      </WhyNot>
                    </span>
                  ) : null}
                  {cards === undefined ? (
                    <span className="contents @max-xl/board:hidden">
                      <Menu>
                        <WhyNot reason={cannotAddDeck}>
                          <Tooltip>
                            <TooltipTrigger
                              delay={200}
                              render={
                                <MenuTrigger
                                  disabled={cannotAddDeck !== null}
                                  render={<BoardDockButton aria-label="Slides" />}
                                />
                              }
                            >
                              <PresentationIcon />
                            </TooltipTrigger>
                            <TooltipPopup side={toolsAlongBottom ? "top" : "right"}>
                              Slides: a deck of slides in a section, to edit together and present
                            </TooltipPopup>
                          </Tooltip>
                        </WhyNot>
                        {/* The slide editor takes the focus: back on the tool, its tip would stay open. */}
                        <MenuPopup align="start" finalFocus={false}>
                          {SLIDE_STARTERS.map((starter) => (
                            <SlideStarterItem
                              key={starter.id}
                              starter={starter}
                              onPick={() => void addSlides(undefined, starter)}
                            />
                          ))}
                          <MenuItem data-slide-import onClick={() => importInput.current?.click()}>
                            <span className="flex flex-col">
                              Import a PowerPoint or PDF
                              <span className="text-xs text-muted-foreground">
                                Or drop the file on the board
                              </span>
                            </span>
                          </MenuItem>
                        </MenuPopup>
                      </Menu>
                    </span>
                  ) : null}
                  <span className="contents @max-xl/board:hidden">
                    <WhyNot reason={cannotAdd}>
                      <BoardTool
                        label="Link"
                        disabled={cannotAdd !== null}
                        onClick={startLinkDraft}
                      >
                        <LinkIcon />
                      </BoardTool>
                    </WhyNot>
                  </span>
                  {machineTools ? (
                    <span className="contents @max-xl/board:hidden">
                      <WhyNot reason={cannotAddCode}>
                        <BoardTool
                          label="Code"
                          hint="Code: shows the files an agent changed. Draw a line to it from that agent's box."
                          disabled={cannotAddCode !== null}
                          onClick={() => addAndType(() => addCard({ kind: "code" }))}
                        >
                          <CodeXmlIcon />
                        </BoardTool>
                      </WhyNot>
                    </span>
                  ) : null}
                  {machineTools ? (
                    <span className="contents @max-xl/board:hidden">
                      <WhyNot reason={cannotAddPullRequest}>
                        <BoardTool
                          label="GitHub pull request"
                          hint="Shows a GitHub pull request on the board, kept up to date by the board owner's GitHub sign-in."
                          disabled={cannotAddPullRequest !== null}
                          onClick={startPullRequest}
                        >
                          <PullRequestGlyph.pullRequest />
                        </BoardTool>
                      </WhyNot>
                    </span>
                  ) : null}
                  {voice.offered ? <BoardToolDivider /> : null}
                  {voice.offered ? (
                    <BoardTool
                      label="Talk to the board"
                      hint={voice.on ? "Turn the microphone off (M)" : "Talk to the board (M)"}
                      aria-pressed={voice.on}
                      onClick={() => thenBoard(voice.toggle)}
                    >
                      <MicIcon />
                    </BoardTool>
                  ) : null}
                  {cards === undefined && resolvedComments > 0 ? (
                    // Only while something is resolved; a narrow board keeps it in More.
                    <span className="flex @max-xl/board:hidden">
                      <Button
                        size="sm"
                        variant={showResolved ? "secondary" : "ghost"}
                        aria-pressed={showResolved}
                        onClick={() => thenBoard(() => setShowResolved((shown) => !shown))}
                      >
                        <CircleCheckIcon />
                        {showResolved ? "Hide resolved" : `Show resolved (${resolvedComments})`}
                      </Button>
                    </span>
                  ) : null}
                  <span className="contents @xl/board:hidden">
                    <Menu>
                      <MenuTrigger
                        render={<BoardAgentsMoreButton entries={agentEntries} viewer={viewer} />}
                      >
                        <EllipsisIcon />
                      </MenuTrigger>
                      <MenuPopup
                        side="top"
                        align="end"
                        finalFocus={() => isBoardKey(document.activeElement)}
                      >
                        {keepsShapes ? (
                          <>
                            <MenuItem
                              disabled={cannotAdd !== null}
                              onClick={() => addToolCard("shape", null, "rectangle")}
                            >
                              <SquareIcon />
                              Shape
                            </MenuItem>
                            <MenuItem
                              disabled={cannotAdd !== null}
                              onClick={() => addToolCard("text", null)}
                            >
                              <TypeIcon />
                              Text
                            </MenuItem>
                          </>
                        ) : null}
                        {cards === undefined ? (
                          <MenuItem
                            disabled={cannotAdd !== null}
                            onClick={() => addAndType(() => addSection())}
                          >
                            <SquareDashedIcon />
                            Section
                          </MenuItem>
                        ) : null}
                        <MenuItem disabled={cannotAdd !== null} onClick={startLinkDraft}>
                          <LinkIcon />
                          Link
                        </MenuItem>
                        {cards === undefined ? (
                          <MenuItem
                            disabled={cannotAddArtifact !== null}
                            onClick={() => addToolWindow("artifact")}
                          >
                            <AppWindowIcon />
                            Page
                          </MenuItem>
                        ) : null}
                        {cards === undefined ? (
                          <MenuSub>
                            <MenuSubTrigger disabled={cannotAddDeck !== null}>
                              <PresentationIcon />
                              Slides
                            </MenuSubTrigger>
                            <MenuSubPopup>
                              {SLIDE_STARTERS.map((starter) => (
                                <SlideStarterItem
                                  key={starter.id}
                                  starter={starter}
                                  onPick={() => void addSlides(undefined, starter)}
                                />
                              ))}
                              <MenuItem onClick={() => importInput.current?.click()}>
                                Import a PowerPoint or PDF
                              </MenuItem>
                            </MenuSubPopup>
                          </MenuSub>
                        ) : null}
                        {machineTools ? (
                          <MenuItem
                            disabled={cannotAddCode !== null}
                            onClick={() => addAndType(() => addCard({ kind: "code" }))}
                          >
                            <CodeXmlIcon />
                            Code window
                          </MenuItem>
                        ) : null}
                        {machineTools ? (
                          <MenuItem
                            disabled={cannotAddPullRequest !== null}
                            onClick={startPullRequest}
                          >
                            <PullRequestGlyph.pullRequest />
                            GitHub pull request
                          </MenuItem>
                        ) : null}
                        {cards === undefined && resolvedComments > 0 ? (
                          <MenuItem
                            onClick={() => thenBoard(() => setShowResolved((shown) => !shown))}
                          >
                            <CircleCheckIcon />
                            {showResolved
                              ? "Hide resolved comments"
                              : `Show resolved comments (${resolvedComments})`}
                          </MenuItem>
                        ) : null}
                        {cards === undefined && room !== null ? (
                          <MenuItem onClick={() => setAgentsOpen(true)}>
                            <BotIcon />
                            Agents
                            <BoardAgentsNeedsBadge entries={agentEntries} viewer={viewer} />
                          </MenuItem>
                        ) : null}
                      </MenuPopup>
                    </Menu>
                  </span>
                </>
              ) : (
                <form
                  className="flex items-center gap-1.5 ps-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitLinkDraft();
                  }}
                >
                  <Input
                    size="sm"
                    aria-label={draftKind === "pull-request" ? "Pull request address" : "Link"}
                    placeholder={
                      draftKind === "pull-request"
                        ? "Paste a GitHub pull request link"
                        : "Paste or type a link"
                    }
                    ref={linkField}
                    value={linkDraft}
                    aria-invalid={linkDraft.trim() !== "" && draftUrl(linkDraft) === null}
                    onChange={(event) => setLinkDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") thenBoard(() => setLinkDraft(null));
                    }}
                  />
                  <Button size="sm" type="submit" disabled={draftUrl(linkDraft) === null}>
                    Add
                  </Button>
                  {draftKind === "link" && cards === undefined && holds.agents ? (
                    <WhatItDoes hint="Adds the link and writes a prompt in your agent box asking your agent to read it onto the board. Nothing runs until you press Send.">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={draftUrl(linkDraft) === null}
                        onClick={() => submitLinkDraft(true)}
                      >
                        Add and ask an agent
                      </Button>
                    </WhatItDoes>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => thenBoard(() => setLinkDraft(null))}
                  >
                    Cancel
                  </Button>
                </form>
              )}
            </BoardFloat>
          </div>
        )}
        <div
          data-board-corner
          inert={planShown}
          className={cn(
            // Below the rail; above the bottom bar of a narrow board, and in its corner when the
            // board has no tools to lay along the bottom.
            "absolute bottom-2 left-2 z-30 flex flex-col items-start gap-2",
            // Clear of the toolbar along the bottom, with room for its scrollbar where one shows.
            !viewOnly && "@max-xl/board:bottom-20",
            !viewOnly && toolsAlongBottom && "bottom-20 @7xl/board:bottom-2",
            planShown && "invisible",
          )}
        >
          {catchUp.away.length === 0 ? null : (
            <CatchUpPill
              changes={catchUp.changes}
              away={catchUp.away}
              onShow={showChange}
              onShowCards={showCards}
              onDismiss={catchUp.dismiss}
            />
          )}
          {/* A narrow board stacks the minimap above the zoom bar, so the bar stays on screen. */}
          <div className="flex flex-col items-start gap-2">
            {/* A selection docked above the toolbar would sit under it. */}
            {minimapShown && !dockedSelection ? (
              <BoardMinimap
                board={shown}
                cardIds={cardIds}
                view={view}
                surfaceRef={surfaceRef}
                onView={(next) => {
                  setFollowing(null);
                  setView(next);
                }}
              />
            ) : null}
            <BoardFloat
              data-board-chrome="bottom"
              className={cn("h-10 gap-0.5 px-1.5 pointer-coarse:[&_button]:w-10", BOARD_TOUCH_ROW)}
            >
              {viewOnly ? null : (
                <>
                  <BoardHistoryButtons
                    side="top"
                    canUndo={
                      canEdit &&
                      (history.undo.length > 0 ||
                        boardAgentTurnToUndo(shown, viewer, undefined) !== undefined)
                    }
                    canRedo={canEdit && history.redo.length > 0}
                    onUndo={() => thenBoard(() => travelTold("undo"))}
                    onRedo={() => thenBoard(() => travelTold("redo"))}
                  />
                  <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-board-hairline" />
                </>
              )}
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Zoom out"
                disabled={view.zoom <= BOARD_MIN_ZOOM}
                onClick={() => thenBoard(() => zoomBy(1 / 1.2))}
              >
                <MinusIcon />
              </Button>
              <Menu>
                <MenuTrigger render={<Button size="xs" variant="ghost" />}>
                  <span className="sr-only">Zoom </span>
                  {/* As wide at 5% as at 400%, so the buttons beside it stay put. */}
                  <span className="inline-block min-w-8 text-center tabular-nums">
                    {Math.round(view.zoom * 100)}%
                  </span>
                </MenuTrigger>
                <MenuPopup side="top" align="center">
                  <MenuItem onClick={() => thenBoard(fitAll)}>
                    Fit board
                    <MenuShortcut>
                      {boardKeyLabel({ key: "1", shift: true }, isMacPlatform(navigator.platform))}
                    </MenuShortcut>
                  </MenuItem>
                  <MenuItem
                    disabled={selection.size === 0}
                    onClick={() => thenBoard(zoomToSelection)}
                  >
                    Zoom to selection
                    <MenuShortcut>
                      {boardKeyLabel({ key: "2", shift: true }, isMacPlatform(navigator.platform))}
                    </MenuShortcut>
                  </MenuItem>
                  <MenuItem onClick={() => thenBoard(() => zoomBy(1 / view.zoom))}>
                    100%
                    <MenuShortcut>
                      {boardKeyLabel({ key: "0", shift: true }, isMacPlatform(navigator.platform))}
                    </MenuShortcut>
                  </MenuItem>
                </MenuPopup>
              </Menu>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Zoom in"
                disabled={view.zoom >= BOARD_MAX_ZOOM}
                onClick={() => thenBoard(() => zoomBy(1.2))}
              >
                <PlusIcon />
              </Button>
              <span aria-hidden className="mx-1 h-4 w-px shrink-0" />
              {/* The selection docked along a narrow board's bottom takes the minimap's place. */}
              {dockedSelection ? null : (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size="icon-xs"
                        variant={minimapShown ? "secondary" : "ghost"}
                        aria-label="Minimap"
                        aria-pressed={minimapShown}
                        onClick={() => thenBoard(toggleMinimap)}
                      />
                    }
                  >
                    <MapIcon />
                  </TooltipTrigger>
                  <TooltipPopup side="top">
                    {minimapShown ? "Hide minimap" : "Show minimap"}
                  </TooltipPopup>
                </Tooltip>
              )}
              {cards === undefined && room !== null && holds.agents ? (
                <AgentsAtWorkButton
                  shown={agentsAtWork}
                  onToggle={() => thenBoard(toggleAgentsAtWork)}
                />
              ) : null}
              {cards === undefined && room !== null ? <LineLegend windows={holds.windows} /> : null}
            </BoardFloat>
          </div>
        </div>
        <BoardGuide
          canEdit={canEdit && !viewOnly}
          canInvite={sharing !== undefined && (marksStart ?? viewer === null)}
          othersJoined={guests.some((guest) => guest.id !== viewer)}
          canWorkshop={workshopLink?.canEdit === true && !viewOnly}
          agent={
            cards !== undefined || !holds.agents
              ? "none"
              : bringAgent !== undefined
                ? "absent"
                : takeAgentAway !== undefined
                  ? "here"
                  : "none"
          }
          hidden={planShown}
          noteColor={noteColor ?? undefined}
          onNote={cannotAdd === null ? noteFromGuide : undefined}
          onInvite={inviteFromGuide}
          onWorkshop={workshopFromGuide}
          onAgent={bringAgent}
        />
        <div
          ref={surfaceRef}
          role="application"
          aria-label="Board"
          // Focusable so a link pasted on the board lands as a card. Clipped, not hidden, so
          // focusing a card at the edge cannot scroll the board out from under the pointer.
          tabIndex={0}
          className={cn(
            "relative min-h-0 flex-1 touch-none overflow-clip bg-board-canvas outline-none data-[board-tabbed]:ring-2 data-[board-tabbed]:ring-ring data-[board-tabbed]:ring-inset",
            // Select mode's drag draws the box; the grab cursor is only for boards one cannot edit,
            // where a drag still pans, and while the hand tool or Space overrides it inline.
            canEdit ? "cursor-default" : "cursor-grab active:cursor-grabbing",
            // A note's text field scrolls itself, so until it is written in a finger's drag on it
            // would be the browser's. A resting finger never selects text or opens the browser's
            // callout; a card it picked up lifts a little.
            "[&_[data-board-rest]:not(:focus)]:touch-none data-[board-resting]:select-none data-[board-resting]:[-webkit-touch-callout:none] [&_[data-board-resting]]:select-none [&_[data-board-resting]]:[-webkit-touch-callout:none] [&_[data-board-lifted]]:shadow-lg",
            following !== null && "transition-[background-position,background-size] duration-200",
            // Laid out still under the Plan, so Show on board finds each card where it is.
            planShown && "absolute inset-0 invisible",
          )}
          inert={planShown}
          style={boardGridPlace(view)}
          {...pan}
          // While a pointer is held on the board, artifact pages let it through; see RoomArtifactBody.
          onPointerDownCapture={(event) => {
            press.current = null;
            if (power.panning && event.pointerType === "touch") return;
            event.currentTarget.dataset.boardBusy = "";
            // Cards stop their presses from reaching the board, and a press on one closes the thread too.
            const target = event.target;
            if (
              openComment !== null &&
              target instanceof Element &&
              event.currentTarget.contains(target) &&
              target.closest("[data-board-overlay], [data-board-pin]") === null
            ) {
              closeComment();
            }
            if (event.button !== 0 || !isInside(event) || boardPressKind(target) !== "gesture") {
              return;
            }
            // Keys act on the board during and after a gesture: Escape, Delete, the arrows.
            const linkBar = linkFieldRef.current;
            const leftLinkBar = linkBar !== null && document.activeElement !== linkBar;
            event.currentTarget.focus({ preventScroll: true, focusVisible: false });
            // With the link bar open, a press on the empty board keeps a typed link in its field;
            // with none typed, the first press only leaves the field and a second closes the bar.
            if (
              linkBar !== null &&
              target instanceof Element &&
              target.closest("[data-board-item]") === null
            ) {
              if (linkBar.value.trim() !== "") linkBar.focus({ preventScroll: true });
              else if (leftLinkBar) setLinkDraft(null);
            }
            // A press past a card's edge that a grip's band covers is the line's; claiming it
            // here keeps the grip from starting a resize, and the click selects the line.
            if (linePressOnGrip(target, event.clientX, event.clientY) !== null) {
              event.preventDefault();
              event.stopPropagation();
            }
            if (
              !canEdit ||
              !(target instanceof Element) ||
              target.closest("[data-board-overlay], [data-board-grip], [data-board-pin]") !== null
            ) {
              return;
            }
            const ref = target.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem ?? null;
            // Shift, Ctrl or Cmd and a press on a card selects it, or takes it out of the selection.
            // A Mac's Ctrl-click is its right-click.
            if (
              event.shiftKey ||
              event.metaKey ||
              (event.ctrlKey && !isMacPlatform(navigator.platform))
            ) {
              // The inside of a selected section is the board's then, as while it is not selected.
              if (ref === null || target.hasAttribute("data-board-section-body")) return;
              event.stopPropagation();
              return toggleSelected(ref);
            }
            press.current = { on: ref, x: event.clientX, y: event.clientY, moved: false };
          }}
          onClickCapture={(event) => {
            // The line a covered grip's press belongs to (see onPointerDownCapture).
            const edge = linePressOnGrip(event.target, event.clientX, event.clientY);
            if (edge === null) return;
            event.preventDefault();
            event.stopPropagation();
            setSelectedEdge(edge);
          }}
          onMouseDownCapture={(event) => {
            // A press that moves, pans, selects or draws would also select the page's text, or start
            // a native drag of it, and take focus off the board. A right press would put the caret in
            // a note's text, and its menu would then be the browser's.
            if (
              (event.button === 0 || event.button === 2) &&
              isInside(event) &&
              boardPressKind(event.target) === "gesture"
            ) {
              event.preventDefault();
            }
          }}
          onPointerMoveCapture={(event) => {
            snapOff.current = event.ctrlKey || event.metaKey;
            const held = press.current;
            if (held === null || held.moved) return;
            const distance = Math.hypot(event.clientX - held.x, event.clientY - held.y);
            if (distance < pressSlop(event.pointerType)) return;
            held.moved = true;
            // A finger moving off a card it did not rest on pans the board, picking out nothing.
            if (
              event.pointerType === "touch" &&
              surfaceRef.current?.querySelector("[data-board-lifted]") === null
            ) {
              return;
            }
            // A card dragged from outside the selection goes alone, and becomes the selection.
            if (held.on !== null && !selected.has(held.on)) setSelection(new Set([held.on]));
            if (held.on !== null) lastCard.current = held.on;
          }}
          onPointerUpCapture={(event) => {
            delete event.currentTarget.dataset.boardBusy;
            const held = press.current;
            press.current = null;
            if (held === null || held.moved) return;
            const distance = Math.hypot(event.clientX - held.x, event.clientY - held.y);
            if (distance >= pressSlop(event.pointerType)) return;
            if (held.on === null) {
              const additive =
                event.shiftKey ||
                event.metaKey ||
                (event.ctrlKey && !isMacPlatform(navigator.platform));
              if (!additive) setSelection(NO_SELECTION);
            } else {
              setSelection(new Set([held.on]));
              lastCard.current = held.on;
            }
          }}
          onPointerCancelCapture={(event) => {
            delete event.currentTarget.dataset.boardBusy;
            press.current = null;
          }}
          onPointerDown={(event) => {
            if (!isInside(event)) return;
            // With Shift, Ctrl or Cmd a marquee adds to the selection, its lines too.
            if (!event.shiftKey && !event.metaKey && !event.ctrlKey) setSelectedEdge(null);
            if (boardPressKind(event.target) !== "gesture") return;
            // Hand and Space take their drags before they reach the board.
            if (
              canEdit &&
              event.button === 0 &&
              (event.pointerType === "mouse" ||
                event.pointerType === "pen" ||
                event.shiftKey ||
                (event.pointerType === "touch" && press.current?.on === null))
            ) {
              return marquee.start(event);
            }
            pan.onPointerDown(event);
          }}
          // Escape leaves a note's text with the note selected; the note gives the board focus.
          onKeyDownCapture={(event) => {
            if (pickByKey(event)) return;
            const ref =
              event.key === "Escape" && event.target instanceof Element
                ? event.target
                    .closest("[data-board-rest]")
                    ?.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem
                : undefined;
            if (ref === undefined) return;
            setSelection(new Set([ref]));
            lastCard.current = ref;
          }}
          onKeyDown={(event) => {
            // A menu or popover opened from a card or the selection is drawn elsewhere on the
            // page; its keys, Escape among them, are its own.
            if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) {
              return;
            }
            if (event.key === "Escape") {
              if (dropHeldPointer()) cancelGesture();
              else if (placingComment) setPlacingComment(false);
              else if (armedTool !== null) setArmedTool(null);
              else if (lineTool) {
                stopLinking();
                setLineTool(false);
              } else if (openComment !== null) closeComment();
              else if (selection.size > 0 && isBoardKey(event.target)) setSelection(NO_SELECTION);
              return;
            }
            // Ctrl+Enter on a note selected alone, or while typing in one, starts the next beside it.
            if (
              (event.ctrlKey || event.metaKey) &&
              event.key === "Enter" &&
              !event.altKey &&
              !event.shiftKey
            ) {
              const typing =
                event.target instanceof HTMLTextAreaElement &&
                event.target.matches("[data-board-rest]")
                  ? event.target
                  : null;
              const ref =
                typing !== null
                  ? typing.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem
                  : event.target === event.currentTarget && selected.size === 1
                    ? [...selected][0]
                    : undefined;
              const note = shown.notes.find((candidate) => noteRef(candidate.id) === ref);
              if (note !== undefined && followsOn(note) && canEdit && !full) {
                event.preventDefault();
                if (typing !== null) leaveText(typing);
                addAndType(() => addNextNote(note));
                return;
              }
            }
            if ((event.ctrlKey || event.metaKey) && !event.altKey && isBoardKey(event.target)) {
              const key = event.key.toLowerCase();
              const direction = boardHistoryKey(event);
              if (direction !== null) {
                event.preventDefault();
                travelTold(direction);
                return;
              }
              if (key === "d" && !event.shiftKey && selected.size > 0) {
                event.preventDefault();
                duplicateSelection();
                return;
              }
              if (key === "a" && !event.shiftKey && canEdit) {
                event.preventDefault();
                selectAll();
                return;
              }
            }
            if (
              (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) &&
              boardPressKind(event.target) !== "text"
            ) {
              event.preventDefault();
              const focused =
                event.target instanceof Element
                  ? (event.target.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem ??
                    null)
                  : null;
              const ref = focused ?? [...selected][0] ?? null;
              const drawn = (
                (ref === null ? null : drawnItem(ref)) ?? event.currentTarget
              ).getBoundingClientRect();
              openMenu(
                ref === null ? drawn.left + drawn.width / 2 : drawn.left + 12,
                ref === null ? drawn.top + drawn.height / 2 : drawn.top + 12,
                ref,
              );
              return;
            }
            if (isBoardVoteKey(event) && isBoardKey(event.target) && selected.size > 0) {
              event.preventDefault();
              voteOn(selectedNotes);
              return;
            }
            const arrangement = boardArrangeKey(event);
            if (arrangement !== null && isBoardKey(event.target) && canEdit && selected.size > 1) {
              event.preventDefault();
              arrangeSelection(arrangement);
              return;
            }
            if (
              isBoardAskKey(event) &&
              altShortcutHere(event.target) &&
              (canAsk || bringAgent !== undefined)
            ) {
              event.preventDefault();
              openAsk();
              return;
            }
            if (
              isBoardAgentsKey(event) &&
              altShortcutHere(event.target) &&
              cards === undefined &&
              room !== null
            ) {
              event.preventDefault();
              setAgentsOpen((shown) => !shown);
              return;
            }
            // Enter on a note selected alone starts writing in it; letters stay the board's tools.
            const only = selected.size === 1 ? [...selected][0] : undefined;
            if (
              only !== undefined &&
              event.target === event.currentTarget &&
              boardKeyEditsNote(event)
            ) {
              const field = drawnItem(only)?.querySelector<HTMLTextAreaElement>(
                'textarea[data-board-rest=""]:not([readonly])',
              );
              if (field !== null && field !== undefined) {
                if (event.key === "Enter") event.preventDefault();
                const end = field.value.length;
                field.focus({ preventScroll: true });
                field.setSelectionRange(end, end);
                return;
              }
            }
            const direction = NUDGES[event.key];
            if (
              direction !== undefined &&
              event.target === event.currentTarget &&
              selected.size > 0
            ) {
              event.preventDefault();
              const step = event.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
              nudge(direction[0] * step, direction[1] * step);
              return;
            }
            // Delete takes the selection at once wherever focus is on the board but in text, a
            // button's own keys, or a menu.
            if (
              (event.key === "Delete" || event.key === "Backspace") &&
              boardPressKind(event.target) !== "text" &&
              isBoardKey(event.target) &&
              canEdit &&
              (removal.noteIds.length > 0 || removal.left > 0 || selectedLines.size > 0)
            ) {
              event.preventDefault();
              deleteSelection();
            }
          }}
          onPointerMove={(event) => {
            if (!marquee.move(event)) pan.onPointerMove(event);
            lastPointer.current = pointerOnBoard(event);
            pointerOver.current = true;
            trackCursor(event);
          }}
          onDoubleClick={(event) => {
            const target = event.target;
            if (
              !isInside(event) ||
              boardPressKind(target) !== "gesture" ||
              (target instanceof Element &&
                !target.hasAttribute("data-board-section-body") &&
                target.closest("[data-board-item], [data-board-overlay], [data-board-grip]") !==
                  null)
            ) {
              return;
            }
            const at = pointerOnBoard(event);
            if (at !== null) addAndType(() => noteAt(at, "", true));
          }}
          onContextMenu={(event) => {
            const target = event.target;
            // A resting finger's menu is the board's, opened when it lets go without moving.
            if (isTouchResting()) {
              event.preventDefault();
              return;
            }
            // Text, links, comment threads and pins keep the browser's own menu.
            if (
              !isInside(event) ||
              !(target instanceof Element) ||
              boardPressKind(target) === "text" ||
              target.closest("a[href], [data-board-overlay], [data-board-pin]") !== null
            ) {
              return;
            }
            const ref = target.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem ?? null;
            // A card with nothing to offer leaves the browser's menu, never an empty one.
            if (
              ref !== null &&
              isFixedCard(ref) &&
              !(selected.size > 1 && selected.has(ref)) &&
              fixedCardActions(ref).length === 0
            ) {
              return;
            }
            event.preventDefault();
            openMenu(event.clientX, event.clientY, ref);
          }}
          onCopy={copySelection}
          onCut={cutSelection}
          onPointerUp={(event) => {
            if (!marquee.end(event)) pan.onPointerUp(event);
          }}
          onPointerCancel={(event) => {
            if (!marquee.end(event)) pan.onPointerCancel(event);
          }}
          onPointerLeave={() => {
            pointerOver.current = false;
            cursor.leave();
          }}
          onPaste={pasteOnBoard}
          onDragOver={dragOverBoard}
          onDrop={dropOnBoard}
          onBlurCapture={(event) => {
            if (!(event.target instanceof Element)) return;
            event.target.removeAttribute("data-board-keyboard-focus");
            event.target.removeAttribute("data-board-tabbed");
            if (keyboardFocused.current === event.target) keyboardFocused.current = null;
          }}
          // A keyboard focus off the board brings what it lands on into view; a prompt's whole
          // box comes with it, Send button included.
          onFocusCapture={(event) => {
            // A keyboard already open for another field stays open for this one.
            if (touchFirst()) keepTypingInSight();
            if (!(event.target instanceof Element)) return;
            const target = event.target;
            const keyDriven = performance.now() - keyFocusAt.current < 150;
            // The whole board is ringed only when Tab brought the focus to it, not each time a
            // shortcut or Escape hands the keys back.
            if (target === event.currentTarget && keyDriven && lastKey.current === "Tab") {
              target.setAttribute("data-board-tabbed", "");
            }
            const keyboard =
              keyDriven || (!textLikeFocus(target) && target.matches(":focus-visible"));
            keyboardFocused.current?.removeAttribute("data-board-keyboard-focus");
            keyboardFocused.current = null;
            if (keyboard) {
              target.setAttribute("data-board-keyboard-focus", "");
              keyboardFocused.current = target;
            }
            if (!keyboard || target.closest("[data-board-item]") === null) return;
            revealKeyboardFocus(target);
          }}
        >
          <BoardSelectionContext value={selected}>
            <BoardScaleContext value={scaleZoom}>
              <BoardFarContext value={farText}>
                <div
                  ref={linesRef}
                  {...lineHover}
                  data-board-world
                  data-board-far={farText ?? undefined}
                  className={cn(
                    // Cards are placed and sized in board pixels, so spacing inside the world is
                    // pinned to pixels: a person's text size changes the words, never the geometry.
                    "absolute top-0 left-0 origin-top-left [--spacing:4px] data-[board-gliding]:transition-transform data-[board-gliding]:duration-200 data-[board-gliding]:ease-out",
                    following !== null && "transition-transform duration-200 ease-out",
                  )}
                  style={
                    {
                      transform: boardWorldTransform(view),
                      "--board-card-touch-scale": boardCardTouchScale(view.zoom),
                      "--board-far-text": farText === null ? undefined : `${farText}px`,
                    } as CSSProperties
                  }
                >
                  {shown.notes.map((note) => {
                    if (note.section !== true) return null;
                    const target = { kind: "note", id: note.id } as const;
                    const own = canEdit && isRoomCardOwnedBy(note, viewer);
                    const locked = note.locked === true;
                    return (
                      <BoardSection
                        key={note.id}
                        note={note}
                        canRename={own}
                        canDelete={own && !locked}
                        canMove={canEdit && !locked}
                        onUnlock={canEdit && locked ? () => lockSection(note, false) : undefined}
                        onMove={(dx, dy) => dragBy(target, note, dx, dy)}
                        onDrop={() => dropItem(target)}
                        handles={
                          <ItemHandles
                            from={noteRef(note.id)}
                            link={link}
                            frame
                            onResize={
                              canEdit && !locked
                                ? (edges, from, dx, dy) => resizeNote(note, edges, from, dx, dy)
                                : undefined
                            }
                            onEnd={() => release(() => letGo(target))}
                          />
                        }
                        onText={(text) => writeNote(note, text)}
                        onBlur={() => release(() => letGo(target))}
                        onRevert={() => revertText(target)}
                        onDelete={() => deleteNotes([note.id])}
                        onPickColor={
                          canEdit && cards === undefined
                            ? (color) => changeNote(note, (current) => ({ ...current, color }))
                            : undefined
                        }
                      />
                    );
                  })}
                  <svg
                    aria-hidden
                    className="pointer-events-none absolute overflow-visible"
                    style={{ left: edgeArea.x, top: edgeArea.y, ...scales }}
                    width={edgeArea.width}
                    height={edgeArea.height}
                  >
                    <defs>
                      {EDGE_STROKES.map(([state, color]) => (
                        <marker
                          key={state}
                          id={`${markerId}-${state}`}
                          viewBox="0 0 10 10"
                          refX="9"
                          refY="5"
                          markerWidth="4.5"
                          markerHeight="4.5"
                          orient="auto"
                        >
                          <path d="M0 0 L10 5 L0 10 z" fill={color} />
                        </marker>
                      ))}
                      {BOARD_PERSON_COLORS.map((color, index) => (
                        <marker
                          key={color}
                          id={`${markerId}-person-${index}`}
                          viewBox="0 0 10 10"
                          refX="9"
                          refY="5"
                          markerWidth="4.5"
                          markerHeight="4.5"
                          orient="auto"
                        >
                          <path d="M0 0 L10 5 L0 10 z" fill={color} />
                        </marker>
                      ))}
                    </defs>
                    <g transform={`translate(${-edgeArea.x} ${-edgeArea.y})`}>
                      {agents.map(({ guest }) => {
                        const from = boxes.get(cardRef(guestCardId(guest)));
                        const to = boxes.get(cardRef(agentCardId(guest)));
                        if (from === undefined || to === undefined) return null;
                        return (
                          <path
                            key={guest.id}
                            d={boardConnector(from, to).path}
                            fill="none"
                            stroke="var(--color-muted-foreground)"
                            strokeOpacity={0.6}
                            style={{ strokeWidth: boardStroke(2) }}
                            strokeDasharray="4 5"
                          />
                        );
                      })}
                      {edges.map((edge) => {
                        const from = boxes.get(edge.from);
                        const to = boxes.get(edge.to);
                        if (from === undefined || to === undefined) return null;
                        if (linking?.again?.edge.id === edge.id) return null;
                        const selected = selectedLines.has(edge.id);
                        const state: EdgeStroke = selected ? "selected" : edgeRole(edge.id);
                        const slots = lineSlots.get(edge.id);
                        return (
                          <BoardEdgeLine
                            key={edge.id}
                            id={edge.id}
                            fromRef={edge.from}
                            toRef={edge.to}
                            from={from}
                            to={to}
                            fromSlot={slots?.from ?? 0.5}
                            toSlot={slots?.to ?? 0.5}
                            color={
                              state === "artifact"
                                ? lineColor(edge.from)
                                : EDGE_STROKE_COLORS[state]
                            }
                            width={EDGE_STROKE_WIDTHS[state]}
                            dashed={state === "sent"}
                            shape={edge.shape ?? "curve"}
                            obstacles={lineObstacles}
                            marker={
                              state === "artifact"
                                ? `url(#${markerId}-person-${BOARD_PERSON_COLORS.indexOf(lineColor(edge.from))})`
                                : `url(#${markerId}-${state})`
                            }
                            selectable={canEdit}
                            onSelect={selectEdgeAt}
                            onEditLabel={canEdit ? editEdgeLabel : undefined}
                            label={labellingEdge === edge.id ? undefined : edge.label}
                            onGrabEnd={
                              selectedEdge === edge.id && canEdit ? grabEdgeEnd : undefined
                            }
                            onPickEnd={pickEdgeEnd}
                            over={edgesOver}
                          />
                        );
                      })}
                    </g>
                  </svg>
                  <BoardSnapGuides store={snapStore} zoom={view.zoom} />
                  {cards?.map((card) => (
                    <BoardCard
                      key={card.id}
                      at={positions[card.id]!}
                      title={card.title}
                      kind={card.kind}
                      dashed={card.dashed === true}
                      id={card.id}
                      size={sizes[card.id]}
                      link={link}
                      resize={resize}
                      onMove={dragBy}
                      onDrop={dropItem}
                    >
                      {card.children}
                    </BoardCard>
                  ))}
                  {roomParts !== null ? (
                    <BoardCard
                      at={positions[ROOM_BOARD_THREAD_CARD]!}
                      title={MAIN_BOX_TITLE}
                      kind={
                        hasProgress
                          ? "agent box"
                          : needsApproval
                            ? "needs approval"
                            : agentWorking
                              ? "agent working"
                              : "agent box"
                      }
                      id={ROOM_BOARD_THREAD_CARD}
                      size={sizes[ROOM_BOARD_THREAD_CARD]}
                      dropTarget={onUseNote === undefined ? undefined : THREAD_DROP}
                      dropLabel={dropTarget?.on === THREAD_DROP ? dropTarget.label : undefined}
                      link={link}
                      resize={resize}
                      onMove={dragBy}
                      onDrop={dropItem}
                      footer={roomParts.prompt}
                      onOpen={onOpenThread}
                      steadyFor={
                        roomBox === undefined
                          ? undefined
                          : { boxId: roomBox.id, begun: messages.length > 0 || agentWorking }
                      }
                      box={{
                        agent: (
                          <BoxAgent
                            boxId={ROOM_BOARD_ROOM_BOX}
                            names={roomParts.names}
                            model={roomParts.model}
                          />
                        ),
                        whose: roomParts.whose,
                        // From a computer whose Tinkjam Sync does not report its runs.
                        note: hasProgress
                          ? undefined
                          : needsApproval
                            ? "Needs approval"
                            : agentWorking
                              ? "Working"
                              : undefined,
                        menu: (
                          <BoxMenu
                            cardName={MAIN_BOX_TITLE}
                            menuOf={() => ({
                              actions: fixedCardActions(cardRef(ROOM_BOARD_THREAD_CARD)),
                            })}
                          />
                        ),
                      }}
                    >
                      {roomParts.body}
                      <RoomCode
                        code={ownerCode}
                        onOpenPullRequest={viewer === null ? onOpenPullRequest : undefined}
                        openingPullRequest={openingPullRequest}
                      />
                      {roomParts.prompt !== undefined || roomParts.only === undefined ? null : (
                        <p className="text-xs text-muted-foreground" data-box-only>
                          {roomParts.only}
                        </p>
                      )}
                    </BoardCard>
                  ) : null}
                  {guestCards.map((guest) => {
                    const id = guestCardId(guest);
                    const here = online.includes(guest.id);
                    return (
                      <BoardCard
                        key={id}
                        at={positions[id]!}
                        title={guest.name}
                        kind={here ? "viewing now" : "away"}
                        color={boardCursorColor(guests, guest.id)}
                        dashed
                        id={id}
                        size={sizes[id]}
                        action={
                          here && guest.id !== viewer
                            ? followButton(guest.id, guest.name)
                            : undefined
                        }
                        link={link}
                        resize={resize}
                        onMove={dragBy}
                        onDrop={dropItem}
                      >
                        <GuestDetails
                          guest={guest}
                          messages={room?.messages ?? NO_GUEST_MESSAGES}
                          boxes={threadBoxes}
                          viewer={viewer}
                        />
                      </BoardCard>
                    );
                  })}
                  {agents.map((agent) => {
                    const { guest, turns, running: now } = agent;
                    const id = agentCardId(guest);
                    const latest = turns.at(-1);
                    const own = canGive && guest.id === viewer;
                    return (
                      <BoardCard
                        key={id}
                        at={positions[id]!}
                        title={guest.id === viewer ? "Your agent" : `${guest.name}'s agent`}
                        color={boardCursorColor(guests, guest.id)}
                        kind={
                          now !== undefined
                            ? "working"
                            : `${turns.length} ${turns.length === 1 ? "answer" : "answers"}`
                        }
                        id={id}
                        size={sizes[id]}
                        dropTarget={own ? OWN_AGENT_DROP : undefined}
                        dropLabel={
                          own && dropTarget?.on === OWN_AGENT_DROP ? dropTarget.label : undefined
                        }
                        link={link}
                        resize={resize}
                        onMove={dragBy}
                        onDrop={dropItem}
                      >
                        <p className="text-2xs text-muted-foreground">Runs on their computer</p>
                        {now !== undefined ? (
                          <p
                            role="status"
                            className="text-xs font-medium text-primary first-letter:uppercase"
                          >
                            {boardAgentName(people, guest.id)} is working
                          </p>
                        ) : latest !== undefined ? (
                          <>
                            {latest.prompt ? (
                              <p className="line-clamp-2 border-s-2 border-foreground/15 ps-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                {latest.prompt}
                              </p>
                            ) : null}
                            <p className="line-clamp-6 text-xs [overflow-wrap:anywhere]">
                              {roomBoxExcerpt(latest.reply, ROOM_BOX_REPLY_MAX_LENGTH)}
                            </p>
                          </>
                        ) : null}
                        <RoomCode
                          code={boardAgentCode(agent)}
                          onOpenPullRequest={guest.id === viewer ? onOpenPullRequest : undefined}
                          openingPullRequest={openingPullRequest}
                        />
                      </BoardCard>
                    );
                  })}
                  {shown.notes.map((note) => {
                    if (note.kind === "comment" || note.section === true) return null;
                    if (note.kind === undefined && isBoardShapeOrText(note)) {
                      return (
                        <SteadyBoardShape
                          key={note.id}
                          note={note}
                          selected={selected.has(noteRef(note.id))}
                          alone={selected.size === 1 && selected.has(noteRef(note.id))}
                          canEdit={canEdit}
                          link={link}
                          onResize={noteDo.resize}
                          onMove={noteDo.move}
                          onDrop={noteDo.drop}
                          onBlur={noteDo.blur}
                          onEscape={noteDo.escape}
                          onText={noteDo.text}
                        />
                      );
                    }
                    // A live view shows, restores and edits the artifact it follows.
                    const artifactSource =
                      note.viewOf === undefined ? undefined : roomArtifactSource(shown, note.id);
                    const artifactOf = artifactSource ?? note;
                    const threadBox = {
                      id: note.id,
                      guestId: note.guestId,
                      title: note.text.trim(),
                    };
                    // Like "New artifact", and only for whoever can prompt the box.
                    const canPage =
                      onPromptBox !== undefined &&
                      canEdit &&
                      !full &&
                      !artifactsFull &&
                      canPromptBoardBox(threadBox, viewer) &&
                      contexts.get(note.id)?.artifact === null;
                    const box =
                      note.kind === "thread" && cards === undefined
                        ? boxParts(
                            threadBox,
                            <BoxTurns
                              boxId={note.id}
                              box={threadBox}
                              turns={note.thread?.turns ?? []}
                              setAside={setAsideTurns}
                              people={people}
                              onPageToArtifact={
                                canPage ? (title) => void pageToArtifact(note.id, title) : undefined
                              }
                            />,
                          )
                        : undefined;
                    return (
                      <SteadyBoardNote
                        key={note.id}
                        note={note}
                        selected={selected.has(noteRef(note.id))}
                        alone={selected.size === 1 && selected.has(noteRef(note.id))}
                        slide={slideCardOf(note)}
                        people={people}
                        guests={guests}
                        canEdit={canEdit}
                        link={link}
                        quote={boardNoteQuote(note, messages)}
                        onResize={canEdit ? noteDo.resize : undefined}
                        onEmbedUse={noteDo.enterEmbed}
                        onEmbedRelease={noteDo.releaseEmbed}
                        embed={
                          note.kind === "link"
                            ? {
                                live: liveEmbeds.has(note.id),
                                active: embedInUse === note.id && liveEmbeds.has(note.id),
                                zoomedOut: view.zoom < BOARD_EMBED_MIN_ZOOM,
                              }
                            : note.kind === "artifact"
                              ? {
                                  live: liveFrames.has(note.id),
                                  active: embedInUse === note.id,
                                }
                              : undefined
                        }
                        markNumber={marks.numbers.get(note.id)}
                        artifactMarks={
                          note.kind === "artifact" && canEdit && onChange !== undefined
                            ? {
                                pins: marks.pins.get(artifactOf.id) ?? NO_MARK_PINS,
                                onAdd: (mark, words) => markArtifact(note, artifactOf, mark, words),
                              }
                            : undefined
                        }
                        artifactLinks={
                          note.kind === "artifact"
                            ? {
                                spot: pageSpots.get(note.id),
                                unmade:
                                  note.viewOf === undefined &&
                                  note.artifact === undefined &&
                                  edges.some(
                                    (edge) =>
                                      edge.to === noteRef(note.id) &&
                                      roomBoardNoteOfRef(shown, edge.from)?.kind === "artifact",
                                  ),
                                onOpenBeside:
                                  canEdit && onChange !== undefined
                                    ? (link) => openLinkBeside(note, link)
                                    : undefined,
                              }
                            : undefined
                        }
                        onAddNext={canEdit && !full && followsOn(note) ? noteDo.addNext : undefined}
                        onMove={noteDo.move}
                        onDrop={noteDo.drop}
                        onBlur={noteDo.blur}
                        onRevert={noteDo.revert}
                        onEscape={noteDo.escape}
                        onText={noteDo.text}
                        onTick={noteDo.tick}
                        onPasteLink={full ? undefined : noteDo.pasteLink}
                        onDelete={noteDo.remove}
                        onOpenReply={noteDo.openReply}
                        worker={running.find((agent) => agent.taskId === note.id)}
                        taskRun={
                          note.kind === "task" && note.run !== undefined ? (
                            <TaskRunChip
                              run={note.run}
                              done={note.done === true}
                              boxName={boxName(note.run.boxId)}
                              color={boardCursorColor(
                                guests,
                                threadBoxes.find((box) => box.id === note.run?.boxId)?.guestId,
                              )}
                              waiting={boxWaiting(note.run.boxId)}
                              end={boxRunEnd?.(note.run.boxId)}
                              onShowBox={() => note.run !== undefined && showBox(note.run.boxId)}
                              onStop={stopBox?.(note.run.boxId)}
                              onClear={
                                canEdit && onChange !== undefined
                                  ? () =>
                                      void queueChange(noteRef(note.id), () =>
                                        onChange({
                                          type: "task.run",
                                          noteId: note.id,
                                          boxId: null,
                                        }),
                                      )
                                  : undefined
                              }
                            />
                          ) : null
                        }
                        onUse={messageOf(note) === undefined ? undefined : noteDo.use}
                        onGive={giveOf(note) === undefined ? undefined : noteDo.give}
                        artifactSource={artifactSource}
                        onKeepArtifact={keepOf(note, artifactSource)}
                        artifactAuthor={
                          artifactOf.artifact === undefined
                            ? undefined
                            : boardArtifactAuthor(artifactOf.artifact, people)
                        }
                        artifactWriting={
                          note.kind === "artifact"
                            ? boardArtifactWriting(
                                artifactOf.id,
                                running,
                                hasProgress ? null : ownerWritingArtifactId,
                                people,
                              )
                            : null
                        }
                        artifactVersionNote={
                          note.kind === "artifact"
                            ? boardArtifactVersionNote(shown, note, replyTargets.has(note.id))
                            : null
                        }
                        boxNames={boxNames}
                        onRestore={restoreOf(artifactOf)}
                        onAttachAgent={attachAgentOf(note)}
                        bringIn={linkBringIn(note)}
                        onBringIn={noteDo.bringIn}
                        snapshotMark={bringIn.snapshotOf(note)}
                        onWrite={writeOf(artifactOf)}
                        onAsk={
                          note.kind === "artifact" && askTargets.length > 0
                            ? () => askAboutArtifact(note)
                            : undefined
                        }
                        onOpenInChats={
                          note.kind === "artifact" && openInCode !== undefined
                            ? () => {
                                const open = chatsOpenerFor(note);
                                open?.();
                                return open !== undefined;
                              }
                            : undefined
                        }
                        onPickColor={editsRoomCards ? noteDo.pickColor : undefined}
                        onFramePage={editsRoomCards ? noteDo.framePage : undefined}
                        onReact={
                          editsRoomCards && onChange !== undefined ? noteDo.react : undefined
                        }
                        changedLabel={catchUpLabels.get(note.id)}
                        refused={refusedOf(note)}
                        agentWork={agentsAtWork ? undefined : agentWorkOf(note.id)}
                        agentStatus={noteStatusOf(note)}
                        onResend={canEdit && onChange !== undefined ? noteDo.resend : undefined}
                        compact={view.zoom < COMPACT_CARD_ZOOM}
                        // Its menu follows the board while it is open, so then the card does too.
                        menuOf={menuOn === note.id ? noteMenu : noteDo.menu}
                        onMenu={setMenuOn}
                        box={
                          box === undefined
                            ? undefined
                            : {
                                ...box,
                                footer: box.prompt,
                                requests: (note.thread?.turns ?? []).map((turn) => turn.prompt),
                              }
                        }
                        codeWindow={
                          note.kind === "code"
                            ? codeWindowOf(note)
                            : note.kind === "pull-request"
                              ? pullRequestWindowOf(note)
                              : null
                        }
                      />
                    );
                  })}
                  {[...commentNotes, ...(draftNote === null ? [] : [draftNote])].map((note) =>
                    hiddenComment(note) ? null : (
                      <CommentPin
                        key={note.id}
                        note={note}
                        people={people}
                        open={openComment === note.id}
                        scale={pinScale}
                        itemRef={noteRef(note.id)}
                        handle={
                          note === draftNote ? null : (
                            <PinLinkHandle from={noteRef(note.id)} link={link} />
                          )
                        }
                        movable={canEdit && note !== draftNote && pinFree(note)}
                        onDrag={dragPin}
                        onDrop={dropPin}
                        onToggle={togglePin}
                        unread={unread(note)}
                      />
                    ),
                  )}
                  {edges.map((edge) => {
                    const from = boxes.get(edge.from);
                    const to = boxes.get(edge.to);
                    if (selectedEdge !== edge.id || from === undefined || to === undefined)
                      return null;
                    if (linking?.again?.edge.id === edge.id) return null;
                    const shape = edge.shape ?? "curve";
                    const ends = { sides: lineSides.get(edge.id), slots: lineSlots.get(edge.id) };
                    const { middle } = boardLine(
                      shape,
                      from,
                      to,
                      ends,
                      lineObstacles.filter((box) => box.ref !== edge.from && box.ref !== edge.to),
                    );
                    const spot = boardLineControlSpot(
                      from,
                      to,
                      middle,
                      view,
                      { ...(surfaceSize ?? { width: 600, height: 400 }), top: headerHeight },
                      boardLineEnds(from, to, ends),
                      edgePress?.id === edge.id ? edgePress.at : undefined,
                    );
                    const flipped = edges.some(
                      (other) => other.from === edge.to && other.to === edge.from,
                    );
                    if (labellingEdge === edge.id) {
                      return (
                        <BoardLineLabelField
                          key={edge.id}
                          at={middle}
                          style={scales}
                          initial={edge.label ?? ""}
                          onDone={(text) => thenBoard(() => labelEdge(edge, text))}
                          onCancel={() => thenBoard(() => setLabelling(null))}
                        />
                      );
                    }
                    return (
                      <div
                        key={edge.id}
                        // Kept at least its own size as the board zooms out, so it stays readable and pressable.
                        className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-lg border border-border bg-popover p-1 shadow-sm outline-none [scale:var(--board-line-scale,1)]"
                        style={{ left: spot.x, top: spot.y, ...scales }}
                        role="toolbar"
                        aria-label="Line"
                        tabIndex={-1}
                        // The toolbar, not a button in it, so the keys work at once and no tooltip
                        // opens. Without scrolling: the browser would scroll the moved board's box.
                        ref={focusInPlace}
                        onPointerDown={stopPointer}
                        // On the group, so the keys work from the shape buttons too.
                        onKeyDown={(event) => {
                          if (event.key === "Delete" || event.key === "Backspace") {
                            event.stopPropagation();
                            thenBoard(() => removeEdge(edge.id));
                          }
                          if (event.key === "Escape") thenBoard(() => setSelectedEdge(null));
                        }}
                      >
                        <ToggleGroup
                          aria-label="Line shape"
                          value={[shape]}
                          onValueChange={(next) => {
                            const picked = next[0];
                            if (picked === "curve" || picked === "elbow") shapeEdge(edge, picked);
                          }}
                        >
                          <Toggle value="curve">Curved</Toggle>
                          <Toggle value="elbow">Elbow</Toggle>
                        </ToggleGroup>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                size="xs"
                                variant="outline"
                                aria-label={edge.label === undefined ? "Add label" : "Edit label"}
                                onPointerDown={stopPointer}
                                onClick={() => setLabelling(edge.id)}
                              />
                            }
                          >
                            <TypeIcon />
                            <span className="hidden sm:inline">
                              {edge.label === undefined ? "Add label" : "Edit label"}
                            </span>
                          </TooltipTrigger>
                          <TooltipPopup side="top">
                            {edge.label === undefined ? "Add label" : "Edit label"}
                          </TooltipPopup>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                size="xs"
                                variant="outline"
                                aria-label="Flip line"
                                disabled={flipped}
                                onPointerDown={stopPointer}
                                onClick={() => redrawEdge(edge, edge.to, edge.from)}
                              />
                            }
                          >
                            <ArrowRightLeftIcon />
                            <span className="hidden sm:inline">Flip</span>
                          </TooltipTrigger>
                          <TooltipPopup side="top">
                            {flipped ? "A line already goes the other way" : "Flip line"}
                          </TooltipPopup>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                size="xs"
                                variant="outline"
                                aria-label="Delete line"
                                onPointerDown={stopPointer}
                                onClick={() => thenBoard(() => removeEdge(edge.id))}
                              />
                            }
                          >
                            <Trash2Icon />
                            <span className="hidden sm:inline">Delete</span>
                          </TooltipTrigger>
                          <TooltipPopup side="top">Delete line</TooltipPopup>
                        </Tooltip>
                      </div>
                    );
                  })}
                  <svg
                    className="pointer-events-none absolute overflow-visible"
                    style={{ left: edgeArea.x, top: edgeArea.y, ...scales }}
                    width={edgeArea.width}
                    height={edgeArea.height}
                  >
                    <g
                      ref={setEdgesOver}
                      tabIndex={-1}
                      transform={`translate(${-edgeArea.x} ${-edgeArea.y})`}
                    />
                    {linking === null ? null : (
                      <g transform={`translate(${-edgeArea.x} ${-edgeArea.y})`}>
                        <path
                          ref={linkPath}
                          d={linkingPath(linking, { ...linking.to, width: 0, height: 0 })}
                          fill="none"
                          stroke="var(--color-primary)"
                          style={{ strokeWidth: boardStroke(2.5) }}
                          strokeDasharray="6 5"
                          markerEnd={`url(#${markerId}-selected)`}
                        />
                      </g>
                    )}
                  </svg>
                  {workshopLink === undefined ? null : (
                    <BoardVoteLayer
                      link={workshopLink}
                      board={shown}
                      surfaceRef={surfaceRef}
                      closed={voteClosed}
                    />
                  )}
                  <BoardFollowContext value={follow}>{cursorLayer}</BoardFollowContext>
                  <AgentCursorsLayer
                    activity={agentActivity}
                    following={follow.following}
                    onFollow={follow.onFollow}
                    onView={follow.onView}
                    onGone={follow.onGone}
                    zoom={view.zoom}
                  />
                  {voice.offered ? (
                    <BoardVoiceCompanionLayer store={voice.store} zoom={view.zoom} />
                  ) : null}
                </div>
              </BoardFarContext>
            </BoardScaleContext>
          </BoardSelectionContext>
          <div
            ref={wheelShieldRef}
            hidden
            className="absolute inset-0"
            onPointerMove={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
          {marquee.layer}
          {selected.size === 0 ? null : (
            <SelectionBar
              refs={selected}
              hidden={moving}
              docked={selectionDocked}
              // Lines in the selection go with it, so they count too.
              count={selected.size + selectedLines.size}
              removable={canEdit ? removal.noteIds.length + selectedLines.size : 0}
              kept={canEdit ? removal.left : 0}
              onDelete={() => thenBoard(deleteSelection)}
              onClear={() => thenBoard(() => setSelection(NO_SELECTION))}
              actions={[
                ...(farSlide === undefined || !canEdit || onChange === undefined
                  ? []
                  : [
                      {
                        label: "Edit slide",
                        icon: <PencilIcon />,
                        run: () => openSlideEditor(farSlide),
                      },
                    ]),
                ...(farSlide === undefined
                  ? []
                  : [{ label: "Present", icon: <PlayIcon />, run: () => presentSlides(farSlide) }]),
                ...(canAsk ? [{ label: "Ask an agent", icon: <BotIcon />, run: openAsk }] : []),
                ...(selectionRun.tasks.length > 0
                  ? [
                      {
                        label: "Run with an agent",
                        icon: <PlayIcon />,
                        run: () => openRun(selectedNotes),
                      },
                    ]
                  : []),
                ...(canEdit && selected.size > 1
                  ? [{ label: "Tidy", icon: <LayoutGridIcon />, run: tidySelection }]
                  : []),
                ...(reactTo !== undefined && boardVoteToggles(selectedNotes, viewer).length > 0
                  ? [
                      {
                        label: boardVoteToggles(selectedNotes, viewer).every((one) =>
                          boardVotedBy(one, viewer),
                        )
                          ? "Remove my +1s"
                          : "+1",
                        icon: <ThumbsUpIcon />,
                        run: () => voteOn(selectedNotes),
                      },
                    ]
                  : []),
                ...(taskable.length === 0
                  ? []
                  : [
                      {
                        label: taskable.length === 1 ? "Make it a task" : "Make tasks",
                        icon: <ListTodoIcon />,
                        run: () => makeTasks(taskable),
                      },
                    ]),
                ...(selected.size > 1 && reactTo !== undefined
                  ? [
                      {
                        label: "Sort by votes",
                        icon: <ListOrderedIcon />,
                        run: sortSelectionByVotes,
                      },
                    ]
                  : []),
                ...(canEdit && soleSection !== undefined
                  ? [
                      {
                        label: "Tidy",
                        icon: <LayoutGridIcon />,
                        run: () => tidySection(soleSection),
                      },
                    ]
                  : []),
                ...(canEdit && soleSection !== undefined && reactTo !== undefined
                  ? [
                      {
                        label: "Sort by votes",
                        icon: <ListOrderedIcon />,
                        run: () => sortSectionByVotes(soleSection),
                      },
                    ]
                  : []),
                ...(canDuplicate
                  ? [{ label: "Duplicate", icon: <CopyIcon />, run: duplicateSelection }]
                  : []),
                ...(canEdit && cards === undefined && !full
                  ? [{ label: "Group in a section", icon: <FrameIcon />, run: groupInSection }]
                  : []),
              ]}
            >
              {canEdit && cards === undefined && colorable.length > 0 ? (
                <NoteColorPicker color={sharedColor} onPick={colorSelection} />
              ) : null}
              {canEdit && selectedText[0] !== undefined ? (
                <BoardTextStyleControls style={selectedText[0]} onChange={restyleText} />
              ) : null}
              {canEdit ? (
                <BoardAlignMenu
                  count={selected.size}
                  docked={selectionDocked}
                  onArrange={arrangeSelection}
                />
              ) : null}
            </SelectionBar>
          )}
          {slideEditor !== null && slideEditorDeck !== undefined && canEdit
            ? null
            : slideExport.panel}
          {slideImport.panel}
          {boardMeetings.dialog}
          {boardMeetings.notice}
          <input
            ref={importInput}
            type="file"
            accept={SLIDE_IMPORT_ACCEPT}
            hidden
            aria-label="Import a PowerPoint or PDF"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file !== undefined) importDeck(file);
            }}
          />
          {pickingBox === null ? null : (
            <BoardBoxPicker
              boxes={pickingBox.ids.map((id) => {
                const target = askTargetsFor.find((candidate) => candidate.id === id);
                const title = threadBoxes.find((box) => box.id === id)?.title ?? "";
                return {
                  id,
                  title: target?.label ?? (title === "" ? "Untitled agent box" : title),
                  ...(target?.model === undefined ? {} : { model: target.model }),
                };
              })}
              onPick={(boxId) => {
                setPickingBox(null);
                pickingBox.onPick(boxId);
              }}
              onClose={() => setPickingBox(null)}
            />
          )}
          <AlertDialog
            open={confirmingDelete !== null}
            onOpenChange={(open) => {
              if (open) return;
              setConfirmingDelete(null);
              setDeletingChats(false);
            }}
          >
            <AlertDialogPopup finalFocus={surfaceRef}>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {deletingDoneNotes
                    ? confirmingDelete?.noteIds.length === 1
                      ? "Remove this done note?"
                      : `Remove ${confirmingDelete?.noteIds.length ?? 0} done notes?`
                    : confirmingDelete?.noteIds.length !== 1
                      ? `Delete ${confirmingDelete?.noteIds.length ?? 0} cards?`
                      : deletingBoxes.length === 1
                        ? "Delete this agent box?"
                        : "Delete this card?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {deletingDoneNotes
                    ? "An agent finished with them. Undo brings them back."
                    : deletingBoxes.length === 0
                      ? "Undo cannot bring back cards written by an agent, code windows, or pull request windows."
                      : `Undo can't bring ${deletingBoxes.length === 1 ? "the box" : "the boxes"} back. ${
                          boxChats.length > 0
                            ? `${boxChats.length === 1 ? "The chat stays" : "The chats stay"} in your list.`
                            : "The chat stays with whoever runs the box."
                        }`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {boxChats.length > 0 ? (
                <label className="flex cursor-pointer items-center gap-2 px-6 pb-4 text-sm">
                  <Checkbox
                    checked={deletingChats}
                    onCheckedChange={(checked) => setDeletingChats(checked === true)}
                  />
                  {boxChats.length === 1 ? "Also delete the chat" : "Also delete the chats"}
                </label>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogClose render={<Button variant="outline" size="sm" />}>
                  Cancel
                </AlertDialogClose>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    if (confirmingDelete !== null) {
                      removeNotes(confirmingDelete.noteIds, true, confirmingDelete.lineIds);
                    }
                    if (deletingChats) for (const deleteChat of boxChats) deleteChat();
                    setConfirmingDelete(null);
                    setDeletingChats(false);
                  }}
                >
                  Delete
                </Button>
              </AlertDialogFooter>
            </AlertDialogPopup>
          </AlertDialog>
          <AlertDialog
            open={deletingSection !== null}
            onOpenChange={(open) => {
              if (!open) setDeletingSection(null);
            }}
          >
            <AlertDialogPopup finalFocus={surfaceRef}>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {deletingSection?.noteIds.length === 1
                    ? "Delete this section?"
                    : "Delete the selection?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {deletingSection?.cardIds.length === 1
                    ? "1 card sits on a section you are deleting. Keep it on the board, or delete it too."
                    : `${deletingSection?.cardIds.length ?? 0} cards sit on a section you are deleting. Keep them on the board, or delete them too.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogClose render={<Button variant="outline" size="sm" />}>
                  Cancel
                </AlertDialogClose>
                <Button
                  variant="destructive-outline"
                  size="sm"
                  onClick={() => {
                    if (deletingSection === null) return;
                    setDeletingSection(null);
                    deleteNow(
                      [...deletingSection.noteIds, ...deletingSection.cardIds],
                      deletingSection.lineIds,
                    );
                  }}
                >
                  {deletingSection?.noteIds.length === 1
                    ? `Delete section and ${deletingSection.cardIds.length} ${deletingSection.cardIds.length === 1 ? "card" : "cards"}`
                    : deletingSection?.cardIds.length === 1
                      ? "Also delete that card"
                      : `Also delete those ${deletingSection?.cardIds.length ?? 0} cards`}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    if (deletingSection === null) return;
                    setDeletingSection(null);
                    deleteNow(deletingSection.noteIds, deletingSection.lineIds);
                  }}
                >
                  {deletingSection?.noteIds.length === 1
                    ? "Delete section only"
                    : deletingSection?.cardIds.length === 1
                      ? "Keep that card"
                      : "Keep those cards"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogPopup>
          </AlertDialog>
          {placingComment ? (
            <div
              aria-hidden
              data-board-overlay
              className="absolute inset-0 z-20 cursor-crosshair"
              onPointerDown={stopPointer}
              onClick={placeComment}
            />
          ) : null}
          {armedTool === null ? null : armedTool === "shape" || armedTool === "section" ? (
            <BoardDrawRect
              tool={armedTool}
              toBoard={(clientX, clientY) => pointerOnBoard({ clientX, clientY })}
              zoom={view.zoom}
              onPlace={(place) => placeDrawnCard(armedTool, place)}
            />
          ) : (
            <div
              aria-hidden
              data-board-overlay
              data-board-place={armedTool}
              className="absolute inset-0 z-20 cursor-crosshair"
              onPointerDown={stopPointer}
              onClick={placeToolCard}
            />
          )}
          {lineTool ? (
            <div
              aria-hidden
              data-board-overlay
              className="absolute inset-0 z-20 cursor-crosshair"
              onPointerDown={pressLineTool}
              onPointerMove={(event) => {
                if (linking !== null) return drawLinkTo(event);
                const target = linkTargetAt(event.clientX, event.clientY, null);
                markLinkTarget(target?.element ?? null);
              }}
              onPointerLeave={() => markLinkTarget(null)}
              onClick={pickLineEnd}
            />
          ) : null}
          {armedTool === null ? null : (
            <BoardToolHint data-board-place-hint onCancel={() => setArmedTool(null)}>
              {armedTool === "shape" || armedTool === "section"
                ? `${touchFirst() ? "Tap" : "Click"} the board, or drag to draw the ${armedTool}.`
                : `${touchFirst() ? "Tap" : "Click"} the board where the ${armedTool} goes.`}
            </BoardToolHint>
          )}
          {lineTool ? (
            <BoardToolHint
              role="status"
              onCancel={() => {
                stopLinking();
                setLineTool(false);
              }}
            >
              {linking === null
                ? `${touchFirst() ? "Tap" : "Click or drag from"} the card the line starts from.`
                : linking.again?.end === "from"
                  ? `Now ${touchFirst() ? "tap" : "click"} the card the line starts from.`
                  : `Now ${touchFirst() ? "tap" : "click"} the card it points to.`}
            </BoardToolHint>
          ) : null}
          {placingComment ? (
            <BoardToolHint role="status" onCancel={() => setPlacingComment(false)}>
              {touchFirst() ? "Tap" : "Click"} a card or the board to comment.
            </BoardToolHint>
          ) : null}
          {commentPanel()}
          {room === null ? (
            <p className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center px-4">
              <span className="rounded-full border border-board-hairline bg-card px-3 py-1.5 text-center text-xs text-muted-foreground shadow-board">
                Share this board and each person who joins gets a card here.
              </span>
            </p>
          ) : null}
        </div>
        {/* The slide editor and Present float over the board in portals; outside the surface, no
            key, paste or copy meant for them reaches the board behind. */}
        {boxThreadKey === undefined ? null : (
          <RegisterAgentPlaces
            places={threadBoxes.flatMap((box) => {
              const key = canPromptBoardBox(box, viewer) ? boxThreadKey(box.id) : undefined;
              return key === undefined
                ? []
                : [{ key, boxId: box.id, name: box.title || "Untitled agent box" }];
            })}
            open={
              slideEditor === null
                ? (boxId) => {
                    // Code shows the conversation itself; the board opens it beside the box.
                    if (codeShown) return setCodeAgent(boxId);
                    showBox(boxId);
                    openBoxConversationById(boxId);
                  }
                : askTargets.length === 0
                  ? null
                  : (boxId) => slideEditorAgent.current?.(boxId)
            }
          />
        )}
        {slideEditor === null || slideEditorDeck === undefined || !canEdit ? null : (
          <SlideEditorLater
            slides={deckSlides(slideEditorDeck)}
            slideId={slideEditor.slideId}
            title={slideEditorDeck.title}
            onOpen={(slideId) => setSlideEditor({ slideId, sectionId: slideEditorDeck.sectionId })}
            onWrite={(slideId, body, against) => {
              const slide = slideEditorDeck.slides.find((one) => one.id === slideId);
              const before = slide === undefined ? undefined : slideBodyOf(slide);
              if (before !== undefined) editorComments?.follow(slideId, before, body);
              // Nothing sent, as when the board is full: the editor says it is not saved.
              return writeSlide(slideId, body, against) ?? Promise.resolve(false);
            }}
            comments={editorComments}
            polls={livePresent !== undefined}
            draftsFor={shareId ?? viewKey}
            onAdd={(afterSlideId, body) => {
              const id = addSlideAfter(afterSlideId, body);
              if (id !== null)
                setSlideEditor({ slideId: id, sectionId: slideEditorDeck.sectionId });
            }}
            onRemove={(slideIds) => {
              const deck = slideEditorDeck.slides;
              const at = deck.findIndex((slide) => slideIds.includes(slide.id));
              const left = deck.filter((slide) => !slideIds.includes(slide.id));
              const next = left.find((slide) => deck.indexOf(slide) > at) ?? left.at(-1);
              // The editor's Undo brings them back, so the board's deleting toast does not offer it.
              removeNotes(slideIds, "quietly");
              if (next === undefined) setSlideEditor(null);
              else if (slideIds.includes(slideEditor.slideId)) {
                setSlideEditor({ slideId: next.id, sectionId: slideEditorDeck.sectionId });
              }
            }}
            deckSteps={{
              mark: markSlideStep,
              travel: (mark, direction) => travel(direction, mark),
            }}
            onMove={(slideId, toIndex) => moveSlide(slideEditorDeck, slideId, toIndex)}
            onArrange={(order) => moveNotesTo(boardDeckOrderMoves(slideEditorDeck, order))}
            onAddSlides={addSlidesAfter}
            onPresent={(slideId) => presentSlides(slideId, true)}
            uploadPicture={uploadSlidePicture}
            history={slideHistory?.(deckIdOf(slideEditorDeck))}
            live={
              liveEdit === undefined
                ? undefined
                : { link: liveEdit, deckId: deckIdOf(slideEditorDeck) }
            }
            onExport={(kind) =>
              slideExport.start(kind, slideEditorDeck.title, deckSlides(slideEditorDeck))
            }
            exportPanel={slideExport.panel}
            agents={agentsAtWork ? agentActivity.store : undefined}
            ask={
              askTargets.length === 0
                ? undefined
                : {
                    targets: askTargets,
                    initialTarget: boardAskDefaultTarget(askTargets, {
                      selectedBoxes: [],
                      lastUsed: lastBoardAskTarget(askKey),
                    }),
                    renderModel: renderBoxModel,
                    sectionId: slideEditorDeck.sectionId,
                    deckNote: boardAskDeckNote(shown, slideEditorDeck),
                    send: (target, text, about, newBoxId) =>
                      askAgent(
                        target,
                        text,
                        { refs: new Set([noteRef(about.artifactId)]), newBoxId },
                        about,
                      ),
                    writing: (slideId) =>
                      slideWriting(slideId) ??
                      (slideEditorDeck.sectionId === undefined
                        ? null
                        : slideWriting(slideEditorDeck.sectionId)),
                    renderAgent: renderSlideAgent,
                    openConversation: (boxId) => {
                      showBox(boxId);
                      openBoxConversationById(boxId);
                    },
                  }
            }
            agentStart={
              conversationOpen !== null &&
              askTargets.some((target) => target.id === conversationOpen.boxId)
                ? {
                    boxId: conversationOpen.boxId,
                    draft: conversationOpen.draft(),
                    clearDraft: conversationOpen.clearDraft,
                  }
                : undefined
            }
            agentHandle={slideEditorAgent}
            onClose={() => setSlideEditor(null)}
            // Not back on the Slides tool that opened it, whose tip would show over the slides.
            finalFocus={() => {
              const presenting = editorClosesToPresent.current;
              editorClosesToPresent.current = false;
              return presenting ? false : surfaceRef.current;
            }}
          />
        )}
        {startBox === undefined || conversationStart === null
          ? null
          : createPortal(boxPrompt(startBox, true), conversationStart.slot)}
        {presenting === null || presentedDeck === undefined ? null : (
          <LiveSlidePresent
            link={livePresent}
            deckId={deckIdOf(presentedDeck)}
            follow={presenting.follow === true}
            slides={slideDeckNumbered(deckSlides(presentedDeck))}
            slideId={presenting.slideId}
            step={presenting.step}
            title={presentedDeck.title}
            linkTo={(slideId) =>
              presentLinkFor(slideId, { ...presentLinks, cloud: presentLinks !== undefined })
            }
            onKeepResults={canEdit ? keepResults : undefined}
            onShow={(slideId) =>
              setPresenting({ ...presenting, slideId, sectionId: presentedDeck.sectionId })
            }
            onClose={() => {
              const shownId =
                presentedDeck.slides.find((slide) => slide.id === presenting.slideId)?.id ??
                presentedDeck.slides[0]?.id;
              if (presenting.fromEditor && canEdit && shownId !== undefined) {
                setSlideEditor({ slideId: shownId, sectionId: presentedDeck.sectionId });
              }
              if (presenting.fromLink === true) {
                presentAskCleared();
                const deckCard = presentedDeck.sectionId ?? shownId;
                if (deckCard !== undefined) showCards([deckCard]);
              }
              setPresenting(null);
            }}
          />
        )}
        {planColumns === null || planAttachments === null ? null : (
          <BoardPlan
            layout={pickedView === "list" ? "list" : "columns"}
            columns={planColumns}
            attachments={planAttachments}
            people={people}
            guests={guests}
            ownerAssignable={ownerAssignable}
            canEdit={canEdit}
            cannotAdd={cannotAdd}
            notesMakeTasks={canMakeTasks}
            boxOf={planBox}
            workerOf={(task) => {
              const worker = running.find((agent) => agent.taskId === task.id);
              return worker === undefined ? undefined : boardAgentName(people, worker.guestId);
            }}
            history={
              <BoardHistoryButtons
                canUndo={
                  canEdit &&
                  (history.undo.length > 0 ||
                    boardAgentTurnToUndo(shown, viewer, undefined) !== undefined)
                }
                canRedo={canEdit && history.redo.length > 0}
                onUndo={() => travelTold("undo")}
                onRedo={() => travelTold("redo")}
              />
            }
            onAdd={addPlanTask}
            onChange={changeNote}
            onMove={movePlanTask}
            onMoveAll={movePlanTasks}
            onDeleteAll={deleteNotes}
            actionsOf={planActions}
            openTask={planTask}
            addStamp={planAdd}
          />
        )}
        {/* Code marks each of this person's agents that waits on them: the app's bar leaves those be. */}
        {codeShown && boxThreadKey !== undefined
          ? threadBoxes.flatMap((box) => {
              const key = canPromptBoardBox(box, viewer) ? boxThreadKey(box.id) : undefined;
              return key === undefined ? [] : [<AgentListedInCode key={key} threadKey={key} />];
            })
          : null}
        {codeShown ? (
          <BoardCode
            entries={agentEntries}
            viewer={viewer}
            picked={codeAgent}
            onPick={setCodeAgent}
            offer={codeOffer}
            onOffer={
              codeOffer === "connect" || codeOffer === "away" || codeOffer === "bring"
                ? bringAgent
                : codeOffer === "add"
                  ? () => {
                      const id = flushSync(() =>
                        addCard({ kind: "thread" }, freeSpot("thread", undefined, false)),
                      );
                      if (id !== null) setCodeAgent(id);
                    }
                  : undefined
            }
            onShowOnBoard={(boxId) => {
              pickView("board");
              showBox(boxId);
            }}
            renderAgent={renderCodeAgent}
            threadKeyOf={boxThreadKey}
            suggestions={
              suggestions?.on === true && suggestions.items.length > 0 && room !== null
                ? {
                    waiting: suggestions.items.length,
                    threadKey: suggestions.threadKey,
                    onOpen: () => setSuggestionsOpen(true),
                  }
                : undefined
            }
            artifactsOf={codeArtifactsOf}
            artifactPicks={codeArtifactPicks}
            onPickArtifact={pickCodeArtifactFor}
            renderArtifact={renderCodeArtifact}
            onShowArtifactOnBoard={(artifact) => {
              pickView("board");
              // A deck: the slide its column shows, else all of it.
              showCards(
                artifact.deck === undefined
                  ? [artifact.id]
                  : codeDeckSlide.current !== null &&
                      artifact.deck.slides.includes(codeDeckSlide.current)
                    ? [codeDeckSlide.current]
                    : artifact.deck.slides,
              );
            }}
          />
        ) : null}
        {contextMenu === null ? null : (
          <Built build={contextMenuParts}>
            {(menuParts) => (
              // A right-click on the open menu, or the Menu key in it, opens no browser menu over it.
              <div className="contents" onContextMenu={(event) => event.preventDefault()}>
                <BoardContextMenu
                  key={`${contextMenu.x},${contextMenu.y}`}
                  at={contextMenu}
                  card={menuParts.card}
                  groups={menuParts.groups}
                  collisionPadding={contextMenu.collisionPadding}
                  onClose={(choseAction) => {
                    setContextMenu(null);
                    const added = typeInAfterMenu.current;
                    typeInAfterMenu.current = null;
                    if (added !== null) return typeIn(added);
                    if (askAfterMenu.current) {
                      askAfterMenu.current = false;
                      return openAsk();
                    }
                    const commentAt = commentAfterMenu.current;
                    commentAfterMenu.current = null;
                    if (commentAt !== null) return placeCommentAt(commentAt, null);
                    if (runAfterMenu.current) {
                      runAfterMenu.current = false;
                      openRun(selectedNotes);
                      return;
                    }
                    const surface = surfaceRef.current;
                    const active = document.activeElement;
                    if (
                      surface !== null &&
                      (surface.contains(active)
                        ? choseAction && active?.closest(OWN_KEYS_OUTSIDE) === surface
                        : active === null ||
                          isBoardKeyOutside(active) ||
                          active.closest('[data-slot="menu-popup"][data-closed]') !== null)
                    ) {
                      surface.focus({ preventScroll: true });
                    }
                  }}
                />
              </div>
            )}
          </Built>
        )}
        {asking === null || !canAsk ? null : (
          <BoardAskPopover
            // A new page among the cards starts it again, with the prompt written in.
            key={[...asking.refs].join(" ")}
            anchor={{ getBoundingClientRect: () => askAnchor(asking.refs) }}
            count={askCards.cards.length}
            left={askCards.left}
            artifactTitle={
              askDeck?.title ??
              (askCards.artifact == null ? null : artifactName(askCards.artifact, ""))
            }
            deckSlides={askDeck?.slides.length}
            note={boardAskDeckNote(shown, askDeck)}
            suggestions={boardAskSuggestions(
              askNotes.filter((note) =>
                askCards.cards.some((card) => card.ref === noteRef(note.id)),
              ),
              askCards.artifact,
              askDeck !== null,
              cannotAddArtifact === null,
            )}
            targets={askTargets}
            initialTarget={
              boardAskDefaultTarget(askTargets, {
                selectedBoxes: [
                  ...(asking.target === null ? [] : [asking.target]),
                  ...threadBoxes
                    .filter((box) => asking.refs.has(boardBoxRef(box.id)))
                    .map((box) => box.id),
                ],
                artifactBox:
                  askCards.artifact === null
                    ? null
                    : boardOwnBoxFor(shown, viewer, askCards.artifact.id),
                lastUsed: lastBoardAskTarget(askKey),
              }) ?? BOARD_ASK_NEW_BOX
            }
            initialText={asking.text}
            failed={asking.failed}
            newBoxId={asking.newBoxId}
            renderModel={renderBoxModel}
            finalFocus={surfaceRef}
            board={surfaceRef}
            onSend={(target, text) => sendAsk(asking, target, text)}
            onNewPage={(target, prompt) => askForNewPage(asking, target, prompt)}
            onClose={() => setAsking(null)}
          />
        )}
        {runningTasks === null ? null : (
          <BoardRunPopover
            anchor={{ getBoundingClientRect: () => askAnchor(runningTasks.refs) }}
            count={runPlan.tasks.length}
            left={runPlan.left}
            targets={runTargets}
            initialTarget={
              boardAskDefaultTarget(runTargets, {
                selectedBoxes: runningTasks.target === null ? [] : [runningTasks.target],
                lastUsed: lastBoardAskTarget(askKey),
              }) ?? BOARD_ASK_NEW_BOX
            }
            initialMode={runningTasks.mode}
            newBoxId={runningTasks.newBoxId}
            boxesLeft={boxesLeft}
            maxBoxes={BOARD_RUN_MAX_BOXES}
            failed={runningTasks.failed}
            renderModel={renderBoxModel}
            finalFocus={surfaceRef}
            board={surfaceRef}
            onRun={(mode, target) => void runTasks(runningTasks, mode, target)}
            onClose={() => setRunningTasks(null)}
          />
        )}
      </div>
    </div>
  );
}

function roomSummary(room: BoardRoom, online: number): string {
  const joined = room.guests?.length ?? 0;
  if (joined === 0) return "Shared, no one has joined yet";
  return `${joined} guest${joined === 1 ? "" : "s"}, ${online} viewing now`;
}

/** The part of the board the arrows are drawn in, so the browser finds a pointer over one. */
function drawingArea(boxes: ReadonlyArray<BoardBox>) {
  const xs = boxes.flatMap((box) => [box.x, box.x + box.width]);
  const ys = boxes.flatMap((box) => [box.y, box.y + box.height]);
  const x = Math.min(0, ...xs) - EDGE_MARGIN;
  const y = Math.min(0, ...ys) - EDGE_MARGIN;
  return {
    x,
    y,
    width: Math.max(0, ...xs) + EDGE_MARGIN - x,
    height: Math.max(0, ...ys) + EDGE_MARGIN * 2 - y,
  };
}

// How long the board has stopped moving before it renders where it is.
const VIEW_SETTLE_MS = 200;

const boardWorldTransform = (view: BoardView) =>
  `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;

// Closer than this the dots are a grey wash that is costly to paint, so the board shows none.
const GRID_MIN_DRAWN = 4;

const boardGridPlace = (view: BoardView) => ({
  backgroundImage:
    GRID * view.zoom < GRID_MIN_DRAWN
      ? "none"
      : "radial-gradient(var(--color-board-dot) 1px, transparent 1px)",
  backgroundSize: `${GRID * view.zoom}px ${GRID * view.zoom}px`,
  backgroundPosition: `${view.x}px ${view.y}px`,
});

type DragBy = (target: BoardTarget, from: BoardPoint, dx: number, dy: number) => void;
/** Sends a card as `update` makes it from how it reads now. */
type ChangeNote = (note: RoomBoardNote, update: (note: RoomBoardNote) => RoomBoardNote) => void;

/** Draws an arrow from a card or note: hold it and let go over another. The board follows the drag. */
interface LinkHandlers {
  readonly onStart: (from: string, event: PointerEvent<HTMLElement>) => void;
}

/** Resizes a card by its id and a side or corner: while the grip is held, then once let go. */
interface CardResize {
  readonly onResize: (
    id: string,
    edges: BoardResizeEdges,
    from: BoardRect,
    dx: number,
    dy: number,
  ) => void;
  readonly onEnd: (id: string, edges: BoardResizeEdges) => void;
}

/**
 * What the coloured lines do, said where people see them. Folded away until asked for, so it never
 * covers a card.
 */
function LineLegend({
  windows,
}: {
  /** The board can hold code windows. */ readonly windows: boolean;
}) {
  const swatch = "h-0 w-5 shrink-0 border-t-2";
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="What the lines mean"
                  onPointerDown={stopPointer}
                />
              }
            />
          }
        >
          <CircleHelpIcon />
        </TooltipTrigger>
        <TooltipPopup side="top">What the lines mean</TooltipPopup>
      </Tooltip>
      <PopoverPopup side="top" align="start" width="md" padding="compact">
        <div className="flex flex-col gap-1.5 text-2xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span aria-hidden className={cn(swatch, "border-primary")} />
            Into an agent box or page: goes with the next message. From a section, all its cards go.
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className={cn(swatch, "border-t-3 border-primary")} />
            Always sent: the card goes to the agent with every message
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className={cn(swatch, "border-dashed border-muted-foreground")} />
            Sent: goes again when the card changes.
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className={cn(swatch, "border-person-2")} />
            {windows
              ? "From an agent box: its replies rewrite the page, or fill the code window."
              : "From an agent box: its replies rewrite the page."}
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className={cn(swatch, "border-muted-foreground/70")} />
            Any other line: only joins two cards
          </span>
          <span className="mt-1 border-t border-board-hairline pt-1.5 pointer-coarse:hidden">
            {boardVoteShortcut()} votes for the selected cards, or takes your votes back
          </span>
          <span className="pointer-coarse:hidden">
            {boardAskShortcut()} asks an agent about the selected cards
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** How near a section's edge, in screen pixels, a line being drawn lands on the section. */
const LINK_FRAME_BAND = 16;

/** Where each side's grip sits: 28px, mostly outside the side's middle, its dot just outside. */
const LINK_HANDLE_SPOTS: Readonly<Record<BoardSide, string>> = {
  top: "-top-5 left-1/2 -translate-x-1/2",
  right: "-right-5 top-1/2 -translate-y-1/2",
  bottom: "-bottom-5 left-1/2 -translate-x-1/2",
  left: "-left-5 top-1/2 -translate-y-1/2",
};
const LINK_SIDES = Object.keys(LINK_HANDLE_SPOTS) as ReadonlyArray<BoardSide>;

/**
 * A grip in the middle of one side of a card, shown while the card is hovered or selected: drag
 * from it to another card to draw a line. Hidden, it takes no presses, so the board pans there.
 */
function LinkHandle({
  from,
  link,
  side,
  pin = false,
  near = false,
}: {
  readonly from: string;
  readonly link: LinkHandlers;
  readonly side: BoardSide;
  /** A section's extra grip by its title: the middle of a big section's side can be far off. */
  readonly near?: boolean;
  /** A comment pin's sits further out, so the pin itself stays easy to press. */
  readonly pin?: boolean;
}) {
  return (
    <button
      type="button"
      data-board-grip
      data-board-link
      // Pointer only: the keyboard draws a line with the Line tool.
      tabIndex={-1}
      aria-hidden="true"
      className={cn(
        "group/link pointer-events-none absolute z-10 grid size-7 cursor-crosshair touch-none place-items-center opacity-0 transition-opacity group-hover/item:pointer-events-auto group-hover/item:opacity-100 group-data-[board-selected]/item:pointer-events-auto group-data-[board-selected]/item:opacity-100",
        // A pin's touches its right side, so the pointer reaches it without leaving the pin.
        pin ? "-right-7 top-0.5" : near ? "-top-5 left-8" : LINK_HANDLE_SPOTS[side],
      )}
      onPointerDown={(event) => link.onStart(from, event)}
    >
      <span className="size-3 rounded-full border-2 border-primary bg-background transition-transform group-hover/link:scale-150 group-hover/link:bg-primary" />
    </button>
  );
}

/** The grip a line is drawn from on a comment pin, for whoever may edit the board. */
function PinLinkHandle({
  from,
  link,
}: {
  readonly from: string;
  readonly link: LinkHandlers | undefined;
}) {
  return link === undefined ? null : <LinkHandle from={from} link={link} side="right" pin />;
}

/**
 * A card's, note's or section's grips, for whoever may edit the board: a line grip in the middle
 * of each side, and a resize grip along every side and on every corner.
 */
function ItemHandles({
  from,
  link,
  frame = false,
  across = false,
  onResize,
  onEnd,
}: {
  readonly from: string;
  readonly link: LinkHandlers | undefined;
  /** A section's: its frame moves it, so its sides resize it by their outer few pixels only. */
  readonly frame?: boolean;
  /** Resized only across, by its sides, as plain text whose words decide its height. */
  readonly across?: boolean;
  readonly onResize:
    | ((edges: BoardResizeEdges, from: BoardRect, dx: number, dy: number, even: boolean) => void)
    | undefined;
  readonly onEnd: (edges: BoardResizeEdges) => void;
}) {
  return (
    <>
      {link === undefined
        ? null
        : LINK_SIDES.map((side) => <LinkHandle key={side} from={from} link={link} side={side} />)}
      {link === undefined || !frame ? null : <LinkHandle from={from} link={link} side="top" near />}
      {onResize === undefined ? null : (
        <BoardScaled>
          {(across ? ACROSS_GRIPS : RESIZE_GRIPS).map((grip) => (
            <ResizeHandle
              key={grip.name}
              className={cn(
                frame ? FRAME_GRIP_REACH : GRIP_REACH,
                // A card's corners stay above what it shows, without rising over a card above it.
                !frame && grip.edges.x !== undefined && grip.edges.y !== undefined && "z-10",
                grip.className,
              )}
              mark={grip.mark}
              onResize={(rect, dx, dy, even) => onResize(grip.edges, rect, dx, dy, even)}
              onEnd={() => onEnd(grip.edges)}
            />
          ))}
        </BoardScaled>
      )}
    </>
  );
}

/**
 * A selected note's finger-sized controls on a touch screen: above the note, or below it where the
 * board's header would cover them.
 */
// A note's hover actions float above its top edge, where they never cover its words, and take
// no clicks while hidden. A touch screen has no hover: they stay in the note's top strip.
const NOTE_ACTIONS_FLOAT_CLASS =
  "[@media(hover:hover)]:absolute [@media(hover:hover)]:right-0 [@media(hover:hover)]:bottom-full [@media(hover:hover)]:z-20 [@media(hover:hover)]:mb-1.5 [@media(hover:hover)]:gap-0.5 [@media(hover:hover)]:rounded-lg [@media(hover:hover)]:border [@media(hover:hover)]:border-board-hairline [@media(hover:hover)]:bg-card [@media(hover:hover)]:p-0.5 [@media(hover:hover)]:text-card-foreground [@media(hover:hover)]:shadow-board [@media(hover:hover)]:pointer-events-none group-hover/item:pointer-events-auto group-focus-within/item:pointer-events-auto has-[[data-popup-open]]:pointer-events-auto [@media(hover:hover)]:after:absolute [@media(hover:hover)]:after:inset-x-0 [@media(hover:hover)]:after:top-full [@media(hover:hover)]:after:h-1.5";

function TouchNoteControls({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scales = boardScaleStyle(use(BoardScaleContext));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- placed against the header where the browser drew it, after every render that may have panned the note
  useLayoutEffect(() => {
    const controls = ref.current;
    const note = controls?.parentElement;
    if (controls === null || note === null || note === undefined) return;
    const header =
      note
        .closest('[role="application"]')
        ?.parentElement?.querySelectorAll('[data-board-chrome="top"]') ?? [];
    const cover = Math.max(0, ...[...header].map((each) => each.getBoundingClientRect().bottom));
    const height = controls.getBoundingClientRect().height;
    controls.toggleAttribute("data-below", note.getBoundingClientRect().top - height < cover);
  });
  return (
    <div
      ref={ref}
      className="absolute bottom-full left-0 z-20 hidden origin-bottom-left pb-2 [scale:var(--board-touch-scale,1)] pointer-coarse:flex data-below:top-full data-below:bottom-auto data-below:origin-top-left data-below:pt-2 data-below:pb-0"
      style={scales}
      onPointerDown={stopPointer}
    >
      {children}
    </div>
  );
}

/** A card's first words, short enough to be part of a control's accessible name. */
const boardCardExcerpt = (text: string) => {
  const words = text.trim().replace(/\s+/g, " ");
  return words.length > 80 ? `${words.slice(0, 79)}…` : words;
};

/** Everyone else writing in a note, named over it, each in their colour. */
function TypingMark({
  typing,
}: {
  readonly typing: ReadonlyArray<{ readonly name: string; readonly color: string }>;
}) {
  const names = typing.map((one) => one.name);
  const label =
    names.length === 1
      ? `${names[0]} is typing`
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are typing`;
  // Two people may share a name.
  const seen = new Map<string, number>();
  const dots = typing.map((one) => {
    const count = (seen.get(one.name) ?? 0) + 1;
    seen.set(one.name, count);
    return { ...one, key: `${one.name}:${count}` };
  });
  return (
    <span
      className="pointer-events-none absolute -top-6 left-0 z-10 flex max-w-48 items-center gap-1 rounded-sm border border-board-hairline bg-card px-1.5 py-0.5 text-2xs font-medium text-card-foreground"
      data-board-typing
    >
      {dots.map((one) => (
        <span
          key={one.key}
          aria-hidden
          className="size-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: one.color }}
        />
      ))}
      <span className="truncate">{label}</span>
    </span>
  );
}

interface RefusedTextChoice {
  readonly by: string | null;
  /** What they wrote, when the note no longer shows it. */
  readonly mine: string | null;
  readonly onKeep: () => void;
  readonly onDrop: () => void;
}

/** Under a note: someone else changed it while this person typed, and whose words to keep. */
function RefusedTextBar({ refused }: { readonly refused: RefusedTextChoice }) {
  return (
    <div
      role="alert"
      className="absolute top-full left-0 z-20 mt-2 flex w-64 cursor-default flex-col gap-2 rounded-lg border border-board-hairline bg-card p-2.5 text-xs text-card-foreground shadow-board"
      onPointerDown={stopPointer}
      onDoubleClick={(event) => event.stopPropagation()}
      data-board-refused-text
    >
      <p>{refused.by ?? "Someone else"} changed this note while you were typing.</p>
      {refused.mine === null ? null : (
        <p className="line-clamp-3 break-words whitespace-pre-wrap text-muted-foreground">
          You wrote: {refused.mine}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button size="xs" onClick={refused.onKeep}>
          Keep mine
        </Button>
        <Button size="xs" variant="outline" onClick={refused.onDrop}>
          {refused.by === null ? "Use theirs" : `Use ${refused.by}'s`}
        </Button>
      </div>
    </div>
  );
}

/**
 * An image card's picture, never stretched. It loads as it nears the view and decodes off the
 * page's work; the browser stops a GIF's frames while it is out of view, as for any image.
 */
function BoardImageFill({ src, alt }: { readonly src: string; readonly alt: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl">
      {failed ? (
        <p className="px-3 text-center text-xs text-muted-foreground">This image could not load.</p>
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

function BoardNote({
  note,
  selected,
  alone,
  people,
  guests,
  canEdit,
  link,
  quote,
  onResize,
  onMove,
  onDrop,
  onBlur,
  onRevert,
  onEscape,
  onText,
  onTick,
  onPasteLink,
  onDelete,
  onOpenReply,
  worker,
  taskRun,
  onUse,
  onGive,
  artifactAuthor,
  artifactWriting,
  artifactVersionNote,
  artifactSource,
  onKeepArtifact,
  boxNames,
  onRestore,
  onAttachAgent,
  onWrite,
  onAsk,
  onOpenInChats,
  onPickColor,
  onFramePage,
  onReact,
  box,
  codeWindow,
  compact,
  menuOf,
  onMenu,
  onAddNext,
  changedLabel,
  refused,
  agentStatus,
  onResend,
  agentWork,
  embed,
  onEmbedUse,
  onEmbedRelease,
  bringIn,
  onBringIn,
  snapshotMark,
  markNumber,
  artifactMarks,
  artifactLinks,
  slide,
}: {
  /** A slide's tile in place of the page card: its place in its deck, and its actions. */
  readonly slide?: BoardSlideCard | undefined;
  readonly selected: boolean;
  /** Whether it is the whole selection. */
  readonly alone: boolean;
  /** What the links in an artifact's page open, and what a card one of them opened shows first. */
  readonly artifactLinks?: ArtifactLinks | undefined;
  /** A link card's Bring in, and whether it can run now. */
  readonly bringIn?:
    | { readonly label: string; readonly hint: string; readonly runs: boolean }
    | undefined;
  readonly onBringIn: (note: RoomBoardNote) => void;
  /** A snapshot artifact's mark with Refresh. */
  readonly snapshotMark?: ReactNode;
  /** A marked note's number on the artifact it points into, while a line joins them. */
  readonly markNumber?: number | undefined;
  /** An artifact's marks and how one is added. Absent where the viewer may not add to the board. */
  readonly artifactMarks?: ArtifactMarking | undefined;
  /** A link card's page or an artifact's content: whether it loads and is in use, and the ways in and out. */
  readonly embed?:
    | {
        readonly live: boolean;
        readonly active: boolean;
        /** The board is too far out for a framed page to load. */
        readonly zoomedOut?: boolean;
      }
    | undefined;
  readonly onEmbedUse: (note: RoomBoardNote) => void;
  readonly onEmbedRelease: () => void;
  /** Why it is marked as changed since this person was last here; absent when it is not. */
  readonly changedLabel?: string | undefined;
  /** Text this person typed here that the room refused, and their choice of whose to keep. */
  readonly refused?: RefusedTextChoice | undefined;
  /** Where a connected note stands with the agent its line reaches. */
  readonly agentStatus?: BoardNoteAgentStatus | undefined;
  /** Sends it again with the next prompt. Absent where the viewer may not. */
  readonly onResend?: ((note: RoomBoardNote) => void) | undefined;
  /** The box whose agent just added or changed it, for a few seconds. */
  readonly agentWork?:
    | { readonly name: string; readonly color: string; readonly stamp: number }
    | undefined;
  /** Adds a blank note beside this one, ready to type. Absent where none can be added. */
  readonly onAddNext?: ((note: RoomBoardNote) => void) | undefined;
  /** Drawn too small for its header's buttons, which fold into one menu. */
  readonly compact: boolean;
  /** Its header's buttons as one menu, which its right-click menu starts with too. */
  readonly menuOf: (note: RoomBoardNote) => CardMenu;
  /** Its menu opening, by its id, or closing. */
  readonly onMenu: (noteId: string | null) => void;
  readonly note: RoomBoardNote;
  readonly people: BoardPeople;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly canEdit: boolean;
  readonly link: LinkHandlers | undefined;
  /** The start of the reply a comment is pinned to. */
  readonly quote: string | undefined;
  readonly onResize:
    | ((
        note: RoomBoardNote,
        edges: BoardResizeEdges,
        from: BoardRect,
        dx: number,
        dy: number,
      ) => void)
    | undefined;
  readonly onMove: (
    note: RoomBoardNote,
    dx: number,
    dy: number,
    event: PointerEvent<HTMLElement>,
  ) => void;
  readonly onDrop: (note: RoomBoardNote, cancelled: boolean) => void;
  readonly onBlur: (target: BoardTarget) => void;
  readonly onRevert: (target: BoardTarget) => void;
  /** Escape in the text, where a title's is `onRevert` instead. */
  readonly onEscape: ((target: BoardTarget) => void) | undefined;
  /** `added`: someone just picked with `@`. */
  readonly onText: (note: RoomBoardNote, text: string, added?: RoomBoardMention) => void;
  /** Ticks a task done, or unticks it back to where it was in the Plan. */
  readonly onTick: (note: RoomBoardNote, done: boolean) => void;
  /** Absent when a pasted link cannot become a card of its own, on a full board. */
  readonly onPasteLink: ((note: RoomBoardNote, url: string) => void) | undefined;
  readonly onDelete: (target: BoardTarget) => void;
  readonly onOpenReply: (messageId: string) => void;
  /** The guest's agent working on this task now. */
  readonly worker: RoomAgentActivity | undefined;
  /** Which box runs this task and how that goes, while it has a run. */
  readonly taskRun?: ReactNode;
  readonly onUse: ((note: RoomBoardNote) => void) | undefined;
  /** Opens the note as a draft for this guest's own agent. */
  readonly onGive: ((note: RoomBoardNote) => void) | undefined;
  /** Whose agent wrote the artifact's current version. */
  readonly artifactAuthor: string | undefined;
  /** Who is writing the artifact now, from a guest's machine or an older server, or null. */
  readonly artifactWriting: string | null;
  /** What tells this artifact from another of the same box, or null. */
  readonly artifactVersionNote: string | null;
  /** The artifact a live view shows, whose content, progress and edits the card carries. */
  readonly artifactSource: RoomBoardNote | undefined;
  /** Makes a live view its own copy of what it shows, or just stops it following. */
  readonly onKeepArtifact:
    | { readonly label: string; readonly run: () => Promise<boolean> }
    | undefined;
  /** What each box on the board is called, by its id. */
  readonly boxNames: Readonly<Record<string, string>>;
  readonly onRestore: (() => Promise<boolean>) | undefined;
  /** Gives the viewer a thread box that rewrites this artifact, or shows the one they have. */
  readonly onAttachAgent:
    | { readonly label: string; readonly hint?: string; readonly run: () => void }
    | undefined;
  /** Opens Ask an agent on this artifact alone. Absent where the viewer cannot ask. */
  readonly onAsk?: (() => void) | undefined;
  /** Opens this page or slide in Chats; false where nothing opened. Absent where Chats is not. */
  readonly onOpenInChats?: (() => boolean) | undefined;
  /** Saves an artifact's text a person wrote by hand. Absent where they may not. */
  readonly onWrite?: ((body: string) => Promise<boolean>) | undefined;
  /** Colours a plain note. Absent where notes are not coloured. */
  readonly onPickColor: ((note: RoomBoardNote, color: RoomBoardNoteColor) => void) | undefined;
  /** Shows a link card's own page in it, or hides it. Absent where the viewer may not. */
  readonly onFramePage: ((note: RoomBoardNote, framed: boolean) => void) | undefined;
  /** Toggles the viewer's own reaction. Absent where they cannot react. */
  readonly onReact: ((note: RoomBoardNote, emoji: RoomBoardReactionEmoji) => void) | undefined;
  /** A thread box's agent, conversation and prompt box, and how a double-click opens it. */
  readonly box:
    | {
        /** What the board knows of its model, to say which agent it is, and that model's name. */
        readonly names: ReadonlyArray<string | undefined>;
        readonly model: string | undefined;
        /** "yours", "Maya's". */
        readonly whose: string;
        /** What was asked of it lately: a name that only repeats one is no name. */
        readonly requests: ReadonlyArray<string>;
        /** What it offers, in its menu after Rename. */
        readonly actionsOf: () => ReadonlyArray<CardAction>;
        /** A quiet word where its header ends, such as "Offline". */
        readonly offline: string | undefined;
        /** Why their own box cannot run now, said by its field. */
        readonly fieldNote: string | undefined;
        /** Who alone can ask it, for everyone else. */
        readonly only: string | undefined;
        readonly body: ReactNode;
        readonly footer: ReactNode;
        readonly onOpen: (() => void) | undefined;
      }
    | undefined;
  /** A code window's files and diffs, or a pull request window's pull request. */
  readonly codeWindow: ReactNode;
}) {
  const target = { kind: "note", id: note.id } as const;
  const boxName = (id: string) =>
    boxNames[id] ?? boardBoxName({ id, guestId: undefined, title: "" }, people);
  const author =
    note.agent === undefined
      ? boardPersonName(people, note.guestId)
      : boardCommentAgentAuthor({ guestId: note.guestId, agent: note.agent }, people);
  const authorColor = boardCursorColor(people.guests, note.guestId);
  const authorPicture = boardPersonPicture(people, note.guestId);
  // An agent's card shows whose agent it is as a face with its kind's mark; the words go on hover.
  const agentFace =
    note.agent === undefined ? null : (
      <AgentFace
        name={boardPersonOwnName(people, note.guestId)}
        color={authorColor}
        imageUrl={authorPicture}
        icon={boardAgentIcon([note.agent.model])}
        label={boardAgentFaceLabel({ guestId: note.guestId, agent: note.agent }, people)}
      />
    );
  const plain = note.kind === undefined && note.pinnedTo === undefined;
  const artifact = note.kind === "artifact";
  const slideCard = artifact ? slide : undefined;
  const thread = note.kind === "thread";
  const code = note.kind === "code";
  const pullRequest = note.kind === "pull-request";
  // An image card is its picture, with its bar over it while hovered or selected.
  const image = note.kind === "link" && note.image !== undefined ? (note.url ?? null) : null;
  // A link card is a window named after its source, with the page when the source frames it.
  const linked =
    note.kind === "link" && note.url !== undefined && image === null
      ? boardEmbedOf(note.url)
      : null;
  const titled = artifact || thread || code || pullRequest || linked !== null;
  const titleLine = titled;
  const mine = isRoomCardOwnedBy(note, people.viewer);
  const canChange = canEdit && (!thread || mine);
  const canDelete = canEdit && mine;
  const size = boardNoteSize(note);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [slideLayoutsOpen, setSlideLayoutsOpen] = useState(false);
  // An agent box's name: its field shows once a person named it, or while Rename has it open.
  const [naming, setNaming] = useState(false);
  const boxNameRef = useRef<HTMLTextAreaElement | null>(null);
  // The day the card was drawn on, which its due day is read against.
  const [today] = useState(() => boardPlanToday(new Date()));
  // Handlers that keep their identity let a card's menus, tooltips and grips skip its renders.
  const use = useStableCallback(() => onUse?.(note));
  const give = useStableCallback(() => onGive?.(note));
  const addNext = useStableCallback(() => onAddNext?.(note));
  const runBringIn = useStableCallback(() => onBringIn(note));
  const resend = useStableCallback(() => onResend?.(note));
  const enterEmbed = useStableCallback(() => onEmbedUse(note));
  const menuOpen = useStableCallback((open: boolean) => onMenu(open ? note.id : null));
  const react = useStableCallback((emoji: RoomBoardReactionEmoji) => onReact?.(note, emoji));
  const vote = useStableCallback(() => onReact?.(note, BOARD_VOTE));
  const pickColor = useStableCallback((color: RoomBoardNoteColor) => onPickColor?.(note, color));
  const resize = useStableCallback(
    (edges: BoardResizeEdges, from: BoardRect, dx: number, dy: number) =>
      onResize?.(note, edges, from, dx, dy),
  );
  const endResize = useStableCallback(() => onBlur(target));
  const liveDrag = useBoardLiveDrag(noteRef(note.id));
  const live = boardLiveRect({ x: note.x, y: note.y, w: size?.w, h: size?.h }, liveDrag);
  // Once this person types here, their own draft shows until they leave it, whoever else types.
  const [drafting, setDrafting] = useState(false);
  const text = (drafting ? null : boardLiveText(note.text, liveDrag)) ?? note.text;
  const excerpt = boardCardExcerpt(text);
  const mention = useMentionPicker((pick) =>
    onText(note, pick.text.slice(0, ROOM_BOARD_NOTE_MAX_LENGTH), pick.mention),
  );
  // Notes and tasks are paper in a paint; titled cards, links among them, are windows.
  const paper = note.kind === undefined || note.kind === "task";
  const statusChip =
    agentStatus === undefined ? null : (
      <NoteAgentChip
        status={agentStatus}
        boxName={boxName(agentStatus.boxId)}
        onResend={onResend === undefined ? undefined : resend}
      />
    );
  const reactions = note.reactions ?? NO_REACTIONS;
  const paperVotes = paper ? reactions.filter(({ emoji }) => emoji === BOARD_VOTE) : NO_REACTIONS;
  const voteChip =
    paperVotes.length === 0 ? null : (
      <ReactionChips
        reactions={paperVotes}
        people={people}
        onReact={onReact === undefined ? undefined : react}
        className="ms-auto"
      />
    );
  // Paper keeps its size and its words shrink to fit it, as a sticky note's do.
  const far = useContext(BoardFarContext);
  const fitRef = useBoardTextFit(text, paper, far);
  // From afar a note's words spread over its top strip and its hidden footer. Both keep their
  // place, so a card is the same size at every zoom.
  const spreads =
    far !== null &&
    paper &&
    note.kind !== "task" &&
    note.pinnedTo === undefined &&
    !note.mentions?.length;
  const textRows = note.kind === "link" ? 2 : titleLine ? 1 : note.kind === "task" ? 3 : 4;
  const cardExcerpt = excerpt === "" ? boardCardExcerpt(linked?.title ?? "") : excerpt;
  const cardKind =
    note.kind === "task"
      ? "Task"
      : image !== null
        ? `Image by ${author}`
        : note.kind === "link"
          ? `Link by ${author}`
          : slideCard !== undefined
            ? `Slide ${slideCard.number}`
            : artifact
              ? "Page"
              : code
                ? "Code window"
                : pullRequest
                  ? "Pull request"
                  : thread
                    ? `Agent box for ${author}`
                    : note.pinnedTo !== undefined
                      ? `Comment by ${author}`
                      : `Note by ${author}`;
  const cardName = cardExcerpt === "" ? cardKind : `${cardKind}: ${cardExcerpt}`;
  // A task's actions sit in its menu, as on its Plan card: a card full of buttons is easy to
  // press by mistake. Any card drawn small folds its buttons into the menu too.
  const folded = compact || note.kind === "task";
  // A card's text moves the card like the rest of it. As in FigJam, a double-click (or Enter)
  // types in it, and a click on a card already selected keeps it selected, so Delete still
  // deletes the card. A finger, which a board without browser gestures gives no double-tap,
  // types with a second tap on the card it selected alone.
  const typesAt = (on: EventTarget | null, x: number, y: number) => {
    if (
      (paper || titled) &&
      on instanceof HTMLTextAreaElement &&
      on.hasAttribute("data-board-rest")
    ) {
      focusTextAt(on, x, y);
    }
  };
  // Whether it was selected alone is kept from the press: the board selects on release before
  // this card hears it, so `alone` then would make the tap that selected it type too.
  const drag = dragHandlers(
    (dx, dy, event) => onMove(note, dx, dy, event),
    (event) => onDrop(note, event.type === "pointercancel"),
    (event, on) => {
      if (event.pointerType === "touch" && event.currentTarget.hasAttribute("data-pressed-alone")) {
        typesAt(on, event.clientX, event.clientY);
      }
      // A click on an embed's page, not a drag, hands the page the pointer.
      if (on instanceof Element && on.closest("[data-board-embed-cover]") !== null) enterEmbed();
    },
  );
  // A page, code or pull request window keeps its name in its bar; a link's is below its source.
  const titleInBar = titled && linked === null && !thread;
  const wordsField =
    slideCard !== undefined ||
    image !== null ||
    (pullRequest && note.text === "") ||
    box !== undefined ? null : (
      <textarea
        aria-label={
          note.kind === "task"
            ? "Task"
            : note.kind === "link"
              ? "Title"
              : artifact
                ? "Page title"
                : code
                  ? "Code window title"
                  : pullRequest
                    ? "Pull request window title"
                    : thread
                      ? "Agent box name"
                      : "Note"
        }
        ref={fitRef}
        value={text}
        readOnly={!canChange}
        maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
        rows={textRows}
        // Paper's rows at its own size, whatever size its words shrink to.
        style={
          paper && size === undefined
            ? {
                height: `calc(${textRows} * 1.375 * var(--text-ui-md) + ${spreads ? "3.125rem" : "0.375rem"})`,
              }
            : undefined
        }
        placeholder={
          note.kind === "task"
            ? "Write a task"
            : note.kind === "link"
              ? (linked?.title ?? "Add a title")
              : artifact
                ? "Name this page"
                : code
                  ? "Name this code window"
                  : pullRequest
                    ? "Add a title"
                    : thread
                      ? canChange
                        ? "Name this agent box"
                        : "Untitled agent box"
                      : "Write a note, or paste a link"
        }
        className={cn(
          "peer resize-none bg-transparent px-3 pb-3 text-sm leading-snug outline-none placeholder:text-placeholder",
          // Paper shows where the keyboard is with the card's ring.
          !paper &&
            "data-[board-keyboard-focus]:ring-2 data-[board-keyboard-focus]:ring-ring data-[board-keyboard-focus]:ring-inset",
          // Paper reads like the designs' sticky notes: larger, medium-weight words. Words
          // that do not fit at the smallest size fade at the bottom while there is more.
          paper &&
            "px-4 pt-0.5 pb-1 leading-snug font-medium placeholder:text-paint-ink-muted data-[text-more]:mask-b-from-75%",
          paper && (note.kind === "task" ? "text-ui-md" : "text-base/snug"),
          spreads && "relative -mt-2.5 -mb-8.5 px-3",
          note.kind === "task" && note.done === true && "text-paint-ink-muted line-through",
          // Finished with, so it reads quieter; its words stay as they were written.
          agentStatus?.state === "done" && "text-paint-ink-muted",
          titleInBar
            ? "h-[1.6em] w-full p-0 text-ui-md/[1.6] font-semibold whitespace-nowrap board-far:text-(length:--board-far-text)"
            : titleLine
              ? "mb-2 shrink-0 pt-2.5 pb-0 text-ui-md/snug font-semibold board-far:text-(length:--board-far-text)"
              : size !== undefined && "min-h-0 flex-1",
          !canChange && "cursor-default",
          paper && "cursor-default focus:cursor-text",
          titled && "cursor-grab focus:cursor-text",
          // A link's title read from its address shows as its title until someone names it.
          linked !== null && "placeholder:text-card-foreground focus:placeholder:text-placeholder",
        )}
        // A window's title, like a note's text, moves its card until a click on the card
        // selected alone puts the caret in it.
        data-board-rest={paper ? "" : titled ? "title" : undefined}
        onPointerDown={paper || titled ? undefined : stopPointer}
        onChange={(event) => {
          setDrafting(true);
          onText(note, event.target.value);
          if (paper) mention.track(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (mention.keyDown(event)) return;
          // A title goes back to what is stored on Escape; a note's text is kept, and saved.
          if (event.key === "Escape") {
            event.stopPropagation();
            if (titleLine) onRevert(target);
            else onEscape?.(target);
            leaveText(event.currentTarget);
          }
          if (titleLine && event.key === "Enter") {
            event.preventDefault();
            leaveText(event.currentTarget);
          }
        }}
        onBlur={(event) => {
          setDrafting(false);
          mention.close();
          // A long note rests at its first lines, not where typing left it scrolled.
          event.currentTarget.scrollTop = 0;
          onBlur(target);
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text/plain");
          const url = boardUrlIn(pasted);
          if (plain && note.text === "" && onPasteLink !== undefined && url !== null) {
            event.preventDefault();
            onPasteLink(note, url);
            return;
          }
          if (!paper) return;
          const field = event.currentTarget;
          const fit = boardPasteFit(
            field.value,
            field.selectionEnd - field.selectionStart,
            pasted,
            ROOM_BOARD_NOTE_MAX_LENGTH,
          );
          if (fit.fits === fit.pasted) return;
          const holds = `${note.kind === "task" ? "A task" : "A note"} holds ${ROOM_BOARD_NOTE_MAX_LENGTH} characters.`;
          toastManager.add({
            type: "info",
            title:
              fit.fits === 0 ? "Nothing pasted" : `Pasted ${fit.fits} of ${fit.pasted} characters`,
            description: fit.fits === 0 ? `${holds} This one is full.` : holds,
          });
        }}
      />
    );
  return (
    <div
      role="group"
      aria-label={cardName}
      className={cn(
        "group/item absolute flex flex-col",
        size === undefined && live?.w === undefined && "w-48",
        selected &&
          cn(
            "ring-2 ring-primary ring-offset-2 ring-offset-board-canvas",
            BOARD_SELECTED_CHROME_CLASS,
          ),
        paper
          ? cn(
              "board-paper rounded-sm shadow-paint",
              // Its text's keyboard focus shows as the card's own rounded ring, never a square in it.
              "has-[textarea[data-board-keyboard-focus]]:ring-2 has-[textarea[data-board-keyboard-focus]]:ring-primary has-[textarea[data-board-keyboard-focus]]:ring-inset",
              noteColorClassName(note.kind === "task" ? (note.color ?? "green") : note.color),
            )
          : box !== undefined
            ? BOARD_BOX_CLASS
            : titled
              ? cn(BOARD_WINDOW_CLASS, linked !== null && "rounded-xl")
              : "rounded-xl border border-board-hairline bg-card text-card-foreground shadow-paint",
      )}
      style={{
        left: note.x,
        top: note.y,
        width: live?.w ?? size?.w,
        height: live?.h ?? size?.h,
        ...boardLiveStyle(note, live),
      }}
      data-board-item={noteRef(note.id)}
      data-board-selected={selected ? "" : undefined}
      {...drag}
      onPointerDown={(event) => {
        event.currentTarget.toggleAttribute("data-pressed-alone", alone);
        drag.onPointerDown(event);
      }}
      onDoubleClick={(event) => {
        // The card holds the pointer while pressed, so the click lands on it, not on its text.
        const under = document.elementFromPoint(event.clientX, event.clientY);
        const field =
          under !== null && event.currentTarget.contains(under) && under.matches("textarea")
            ? under
            : paper
              ? event.currentTarget.querySelector('textarea[data-board-rest=""]')
              : null;
        typesAt(field, event.clientX, event.clientY);
        if (!opensOnDoubleClick(under, event.currentTarget)) return;
        box?.onOpen?.();
        if (!artifact || onOpenInChats?.() !== true) slideCard?.onEdit?.();
      }}
    >
      {image === null ? null : <BoardImageFill src={image} alt={text.trim() || cardKind} />}
      {changedLabel === undefined ? null : <CatchUpMark label={changedLabel} />}
      {liveDrag?.typing === undefined || liveDrag.landed ? null : (
        <TypingMark typing={liveDrag.typing} />
      )}
      {refused === undefined ? null : <RefusedTextBar refused={refused} />}
      {agentWork === undefined ? null : (
        <AgentWorkMark key={agentWork.stamp} name={agentWork.name} color={agentWork.color} />
      )}
      {box === undefined ? null : <BoxStateEdge boxId={note.id} halo />}
      {slideCard !== undefined ? (
        <div className="flex h-[33px] shrink-0 cursor-grab items-center gap-1.5 border-b border-board-hairline ps-3 pe-1.5 text-ui-sm active:cursor-grabbing">
          <Tooltip>
            <TooltipTrigger
              render={<span className="flex min-w-0 flex-1 items-baseline gap-1.5" />}
              data-slide-label
            >
              <span className="shrink-0 font-medium text-muted-foreground tabular-nums">
                {slideCard.number}
              </span>
              <span aria-hidden className="shrink-0 text-muted-foreground">
                ·
              </span>
              <span className="min-w-0 truncate font-medium">
                {slideCard.title === "" ? "Untitled" : slideCard.title}
              </span>
              {slideCard.skipped ? (
                <span
                  className="flex shrink-0 items-center gap-1 self-center text-xs text-muted-foreground"
                  data-slide-skipped
                >
                  <EyeOffIcon aria-hidden className="size-3" />
                  Skipped
                </span>
              ) : null}
              <SlideCommentCount count={slideCard.comments} className="self-center" />
            </TooltipTrigger>
            <TooltipPopup side="top">
              <RoomSlideMeta
                author={artifactAuthor}
                updatedAt={(artifactSource ?? note).artifact?.updatedAt}
              />
            </TooltipPopup>
          </Tooltip>
          {note.viewOf !== undefined ? <BoardChip tone="live">Live</BoardChip> : null}
          <div className={cn("flex items-center gap-0.5", !selected && BOARD_HOVER_CHROME_CLASS)}>
            <CardActionsMenu {...menuOf(note)} cardName={cardName} onShow={menuOpen} />
            {canDelete ? (
              <button
                type="button"
                aria-label={`Delete ${cardName}`}
                className={BOARD_ICON_BUTTON_CLASS}
                onPointerDown={stopPointer}
                onClick={() => onDelete(target)}
              >
                <XIcon className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : box !== undefined ? (
        <div
          className={cn("cursor-grab active:cursor-grabbing", BOARD_BOX_HEADER_CLASS)}
          data-box-header
        >
          <BoxAgent
            boxId={note.id}
            names={box.names}
            model={box.model}
            title={text}
            requests={box.requests}
            naming={naming}
            nameField={
              <BoxNameField
                ref={boxNameRef}
                value={text}
                readOnly={!canChange}
                maxLength={ROOM_BOARD_NOTE_MAX_LENGTH}
                onChange={(value) => {
                  setDrafting(true);
                  onText(note, value);
                }}
                onRevert={() => onRevert(target)}
                onLeave={leaveText}
                onFocus={() => setNaming(true)}
                onBlur={() => {
                  setDrafting(false);
                  setNaming(false);
                  onBlur(target);
                }}
              />
            }
          />
          <span
            className="min-w-0 shrink-[2] truncate text-muted-foreground board-far:hidden"
            data-box-whose
          >
            {box.whose}
          </span>
          <BoxHeaderEnd boxId={note.id} note={box.offline}>
            <BoxMenu
              cardName={cardName}
              menuOf={() => menuOf(note)}
              actionsOf={box.actionsOf}
              onRename={canChange ? () => flushSync(() => setNaming(true)) : undefined}
              nameRef={boxNameRef}
            />
          </BoxHeaderEnd>
        </div>
      ) : (
        <div
          className={cn(
            "flex cursor-grab items-center gap-1 active:cursor-grabbing",
            // At least its own height: grown for a finger, its buttons push the words down.
            titled ? BOARD_TITLE_BAR_CLASS : "min-h-6 ps-3 pe-3",
            image !== null &&
              cn(
                "absolute inset-x-0 top-0 z-10 h-7 rounded-t-xl bg-card/90 ps-2 pe-1",
                !selected && BOARD_HOVER_CHROME_CLASS,
              ),
          )}
        >
          {note.kind === "task" ? (
            <span
              // A finger gets more of the corner than the box itself.
              className="flex items-center pointer-coarse:[&_[data-slot=checkbox]]:after:absolute pointer-coarse:[&_[data-slot=checkbox]]:after:-inset-2.5"
              onPointerDown={stopPointer}
            >
              {/* A box that does not tick says why, as the tools a full board turns off do. */}
              <WhyNot reason={canEdit ? null : "You can only view this board"}>
                <Checkbox
                  aria-label={excerpt === "" ? "Done" : `Done: ${excerpt}`}
                  checked={note.done === true}
                  disabled={!canEdit}
                  onCheckedChange={(done) => onTick(note, done)}
                />
              </WhyNot>
              {roomTaskStatus(note) === "doing" ? (
                <span className="ms-1.5 flex">
                  <TaskProgressMark paper={paper} />
                </span>
              ) : null}
            </span>
          ) : linked !== null ? (
            <BoardEmbedIcon source={linked.source} />
          ) : image !== null ? (
            <ImageIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          ) : note.kind === "link" ? (
            <LinkIcon aria-hidden className="size-3 shrink-0 opacity-60" />
          ) : artifact ? null : thread ? (
            <PersonDot color={boardCursorColor(people.guests, note.guestId)} className="size-2" />
          ) : code ? null : pullRequest ? (
            <PullRequestStateIcon note={note} />
          ) : note.pinnedTo !== undefined ? (
            <MessageSquareTextIcon aria-hidden className="size-3 shrink-0 opacity-60" />
          ) : null}
          {markNumber === undefined ? null : (
            <BoardChip tone="primary" aria-label={`Mark ${markNumber} on the page`} data-board-mark>
              {markNumber}
            </BoardChip>
          )}
          {titleInBar && wordsField !== null ? (
            <div className="min-w-0 flex-1">{wordsField}</div>
          ) : (
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                titled ? "font-medium text-muted-foreground" : "text-2xs opacity-60",
              )}
            >
              {thread
                ? "Agent box"
                : artifact
                  ? "Page"
                  : code
                    ? "Code window"
                    : pullRequest
                      ? "Pull request"
                      : linked !== null
                        ? linked.kind
                        : note.pinnedTo === undefined
                          ? paper
                            ? null
                            : author
                          : `${author} on a reply`}
            </span>
          )}
          {artifact && note.viewOf !== undefined ? <BoardChip tone="live">Live</BoardChip> : null}
          {titled && linked === null && !thread
            ? (agentFace ?? <AddedBy name={author} color={authorColor} imageUrl={authorPicture} />)
            : null}
          <div
            className={cn(
              "flex items-center gap-1",
              !selected && BOARD_HOVER_CHROME_CLASS,
              paper && !folded && NOTE_ACTIONS_FLOAT_CLASS,
              // The selection bar takes that place above a selected note.
              paper && !folded && selected && "[@media(hover:hover)]:hidden",
            )}
            onPointerDown={paper ? stopPointer : undefined}
          >
            {folded ? (
              <CardActionsMenu {...menuOf(note)} cardName={cardName} onShow={menuOpen} />
            ) : null}
            {/* Selected, the selection's bar offers Ask in its place. */}
            {!artifact || onAsk === undefined || selected ? null : (
              <WhatItDoes hint="Ask an agent to change this page. Its reply replaces what it shows, for everyone. You can go back to this version.">
                <button
                  type="button"
                  aria-label="Ask an agent"
                  className={cn(BOARD_ICON_BUTTON_CLASS, BOARD_CARD_TOUCH_CLASS)}
                  onPointerDown={stopPointer}
                  onClick={onAsk}
                >
                  <BotIcon className="size-3.5" />
                </button>
              </WhatItDoes>
            )}
            {!artifact || onAttachAgent === undefined ? null : (
              <WhatItDoes hint={`${onAttachAgent.label}. ${onAttachAgent.hint}`}>
                <button
                  type="button"
                  aria-label={onAttachAgent.label}
                  className={cn(BOARD_ICON_BUTTON_CLASS, BOARD_CARD_TOUCH_CLASS)}
                  onPointerDown={stopPointer}
                  onClick={onAttachAgent.run}
                >
                  <PlugIcon className="size-3.5" />
                </button>
              </WhatItDoes>
            )}
            {folded || onUse === undefined ? null : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Use as message"
                      className={BOARD_ICON_BUTTON_CLASS}
                      onPointerDown={stopPointer}
                      onClick={use}
                    />
                  }
                >
                  <MessageSquareShareIcon className="size-3.5" />
                </TooltipTrigger>
                <TooltipPopup side="top">Use as message</TooltipPopup>
              </Tooltip>
            )}
            {folded || onGive === undefined ? null : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Give to my agent"
                      className={BOARD_ICON_BUTTON_CLASS}
                      onPointerDown={stopPointer}
                      onClick={give}
                    />
                  }
                >
                  <BotIcon className="size-3.5" />
                </TooltipTrigger>
                <TooltipPopup side="top">Give to my agent, as a draft</TooltipPopup>
              </Tooltip>
            )}
            {folded || onReact === undefined || !paper ? null : (
              <VoteButton note={note} viewer={people.viewer} onVote={vote} />
            )}
            {folded || onReact === undefined ? null : <AddReaction onReact={react} />}
            {!folded && plain && onPickColor !== undefined ? (
              <NoteColorPicker color={note.color} onPick={pickColor} />
            ) : null}
            {!folded && !paper && canDelete ? (
              <button
                type="button"
                aria-label={`Delete ${cardName}`}
                className={BOARD_ICON_BUTTON_CLASS}
                onPointerDown={stopPointer}
                onClick={() => onDelete(target)}
              >
                <XIcon className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      )}
      <div className={cn("flex flex-col", size !== undefined && "min-h-0 flex-1 overflow-hidden")}>
        {quote === undefined ? null : (
          <div className="mx-3 mb-1.5 flex shrink-0 flex-col items-start gap-0.5">
            <blockquote
              className={cn(
                "border-s-2 border-current/30 ps-2 text-2xs italic opacity-70 [overflow-wrap:anywhere]",
                !quoteOpen && "line-clamp-3",
                quoteOpen && size !== undefined && "max-h-40 overflow-y-auto",
              )}
              data-board-scroll={quoteOpen ? "" : undefined}
            >
              {quote}
            </blockquote>
            {quote.length > QUOTE_CLAMP_LENGTH ? (
              <button
                type="button"
                aria-expanded={quoteOpen}
                className="text-2xs underline-offset-2 opacity-60 hover:underline hover:opacity-100"
                onPointerDown={stopPointer}
                onClick={() => setQuoteOpen((open) => !open)}
              >
                {quoteOpen ? "Show less" : "Show all"}
              </button>
            ) : null}
          </div>
        )}
        {titleInBar ? null : wordsField}
        {paper && text.length > ROOM_BOARD_NOTE_MAX_LENGTH - NOTE_COUNT_SHOWN_WITHIN ? (
          // Quiet, and only while writing near the limit.
          <span className="pointer-events-none absolute right-3 bottom-1 hidden text-2xs text-paint-ink-muted tabular-nums peer-focus:block">
            {text.length}/{ROOM_BOARD_NOTE_MAX_LENGTH}
          </span>
        ) : null}
        {mention.popup}
        {paper ? <MentionChips mentions={note.mentions} /> : null}
        {note.kind === "task" ? (
          <TaskProgress note={note} people={people} worker={worker} boxName={boxName} />
        ) : null}
        {note.kind === "task" ? taskRun : null}
        {/* Paper says where it stands with its agent beside who wrote it, in its footer. */}
        {(paper && note.pinnedTo === undefined) || statusChip === null ? null : (
          <div className="px-3 pb-1.5">{statusChip}</div>
        )}
        {note.kind === "task" &&
        (note.priority !== undefined || note.due !== undefined || note.assignee !== undefined) ? (
          <div className="flex min-w-0 items-center gap-1 px-3 pb-2">
            <span className="flex min-w-0 flex-wrap items-center gap-1">
              {note.priority === undefined ? null : (
                <TaskPriorityMark priority={note.priority} done={note.done === true} paper />
              )}
              {note.due === undefined ? null : (
                <TaskDueChip due={note.due} today={today} done={note.done === true} paper />
              )}
            </span>
            {note.assignee === undefined ? null : (
              <span className="ms-auto shrink-0">
                <TaskAssigneeDot
                  assignee={note.assignee}
                  name={boardPersonName(people, note.assignee.guestId)}
                  color={boardCursorColor(guests, note.assignee.guestId)}
                  imageUrl={boardPersonPicture(people, note.assignee.guestId)}
                />
              </span>
            )}
          </div>
        ) : null}
        {note.pinnedTo === undefined ? null : (
          <div className="flex items-center gap-2 px-2 pb-2">
            <Button
              size="micro"
              variant="ghost-muted"
              onPointerDown={stopPointer}
              onClick={() => note.pinnedTo !== undefined && onOpenReply(note.pinnedTo)}
            >
              Go to reply
            </Button>
            {voteChip}
          </div>
        )}
        {/* A task's footer names no one: under its assignee, a name reads as who does it. An
            agent's face stays, as it says the task came from an agent. The row keeps a task as
            tall as the board places it. */}
        {paper && note.pinnedTo === undefined ? (
          <div className="mt-auto flex min-h-8.5 shrink-0 items-center justify-between gap-2 px-4 pt-1 pb-2.5 board-far:invisible">
            {note.kind === "task"
              ? (agentFace ?? null)
              : (agentFace ?? (
                  <p className="min-w-0 truncate text-xs text-paint-ink-muted">{author}</p>
                ))}
            {voteChip}
            {statusChip}
          </div>
        ) : null}
        {artifact && slideCard === undefined ? snapshotMark : null}
        {slideCard !== undefined ? (
          <RoomSlideLive
            noteId={(artifactSource ?? note).id}
            body={slideCard.page}
            title={slideCard.title}
            artifact={(artifactSource ?? note).artifact}
            writingFallback={artifactWriting}
            boxName={boxName}
            onEdit={slideCard.onEdit}
            onPresent={slideCard.onPresent}
            onRestore={onRestore}
            marks={artifactMarks}
            links={artifactLinks}
            live={embed?.live !== false || selected}
            setAside={isOwnReplySetAside(
              (artifactSource ?? note).replySetAside,
              people.viewer,
              (artifactSource ?? note).artifact?.updatedAt,
            )}
          />
        ) : artifact ? (
          <RoomArtifactLive
            noteId={(artifactSource ?? note).id}
            title={text}
            artifact={(artifactSource ?? note).artifact}
            onKeep={onKeepArtifact}
            author={artifactAuthor}
            writingFallback={artifactWriting}
            versionNote={artifactVersionNote}
            boxName={boxName}
            onRestore={onRestore}
            onWrite={onWrite}
            people={people}
            active={embed?.active === true}
            onRelease={embed === undefined ? undefined : onEmbedRelease}
            onUse={embed === undefined ? undefined : enterEmbed}
            marks={artifactMarks}
            links={artifactLinks}
            live={embed?.live !== false || selected}
          />
        ) : null}
        {code || pullRequest ? codeWindow : null}
        {linked === null || note.url === undefined ? null : (
          <RoomEmbedBody
            embed={linked}
            url={note.url}
            live={embed?.live === true}
            active={embed?.active === true}
            zoomedOut={embed?.zoomedOut === true}
            onRelease={onEmbedRelease}
            onUse={embed === undefined ? undefined : enterEmbed}
            framed={note.framed === true}
            onFrame={onFramePage === undefined ? undefined : (framed) => onFramePage(note, framed)}
            addedBy={<AddedBy name={author} color={authorColor} imageUrl={authorPicture} named />}
            actions={
              bringIn === undefined ? undefined : (
                <BoardBringInButton
                  action={{
                    label: bringIn.label,
                    hint: bringIn.hint,
                    run: bringIn.runs ? runBringIn : undefined,
                  }}
                />
              )
            }
          />
        )}
        {box === undefined ? null : (
          <>
            <BoardScrollTail
              className={cn("px-3 pt-1 pb-2", size === undefined ? "max-h-80" : "flex-1")}
            >
              {box.body}
            </BoardScrollTail>
            {box.fieldNote === undefined ? null : (
              <p className="shrink-0 px-3.5 pb-1.5 text-xs text-muted-foreground">
                {box.fieldNote}
              </p>
            )}
            {box.footer === undefined ? (
              box.only === undefined ? null : (
                <p
                  className="shrink-0 px-3 pb-3 text-xs text-muted-foreground board-far:hidden"
                  data-box-only
                >
                  {box.only}
                </p>
              )
            ) : (
              <div data-board-controls className="shrink-0 px-2 pb-2">
                {box.footer}
              </div>
            )}
          </>
        )}
      </div>
      <ReactionChips
        reactions={
          paperVotes.length === 0
            ? reactions
            : reactions.filter(({ emoji }) => emoji !== BOARD_VOTE)
        }
        people={people}
        onReact={onReact === undefined ? undefined : (emoji) => onReact(note, emoji)}
        // A window's body (a page, a diff, a prompt box) runs to its edges, so its chips get a
        // band of their own with the card's inset; paper has its text's inset already above. A
        // slide's page keeps its 16:9, so they hang over its bottom edge.
        className={
          slideCard !== undefined
            ? "pointer-events-auto absolute start-3 -bottom-2.5 z-10"
            : titled
              ? "px-3 py-2"
              : "px-4 pb-3"
        }
      />
      {slideCard?.last === true && slideCard.onAddAfter !== undefined ? (
        <span
          className={cn(
            "absolute top-1/2 left-full z-10 -translate-y-1/2 ps-3 pointer-coarse:hidden",
            !selected && BOARD_HOVER_CHROME_CLASS,
          )}
          onPointerDown={stopPointer}
          data-slide-add-after
        >
          <Group aria-label="Add slide">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label="Add slide"
                    onClick={() => slideCard.onAddAfter?.()}
                  />
                }
              >
                <PlusIcon />
              </TooltipTrigger>
              <TooltipPopup side="top">Add slide</TooltipPopup>
            </Tooltip>
            <GroupSeparator />
            <Popover open={slideLayoutsOpen} onOpenChange={setSlideLayoutsOpen}>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <PopoverTrigger
                      render={
                        <Button
                          size="icon-sm"
                          variant="outline"
                          aria-label="New slide from a layout"
                          aria-expanded={slideLayoutsOpen}
                        />
                      }
                    />
                  }
                >
                  <ChevronDownIcon />
                </TooltipTrigger>
                <TooltipPopup side="top">New slide from a layout</TooltipPopup>
              </Tooltip>
              <PopoverPopup side="bottom" align="end" sideOffset={8} padding="none">
                {slideLayoutsOpen ? (
                  <SlideLayoutPicker
                    themeId={slideCard.themeId?.()}
                    onPick={(body) => {
                      setSlideLayoutsOpen(false);
                      slideCard.onAddAfter?.(body);
                    }}
                    onClose={() => setSlideLayoutsOpen(false)}
                  />
                ) : null}
              </PopoverPopup>
            </Popover>
          </Group>
        </span>
      ) : null}
      <ItemHandles
        from={noteRef(note.id)}
        link={link}
        onResize={onResize === undefined ? undefined : resize}
        onEnd={endResize}
      />
      {alone && paper && (onAddNext !== undefined || onReact !== undefined) ? (
        // A touch screen has no hover: the selected note's +1 and next note sit above it,
        // finger-sized at any zoom.
        <TouchNoteControls>
          <BoardFloat className="gap-1 p-1">
            {onReact === undefined ? null : (
              <VoteButton
                note={note}
                viewer={people.viewer}
                touch
                onVote={() => onReact(note, BOARD_VOTE)}
              />
            )}
            {onAddNext === undefined ? null : (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Add a note beside it"
                onClick={addNext}
              >
                <PlusIcon />
              </Button>
            )}
          </BoardFloat>
        </TouchNoteControls>
      ) : null}
      {alone && onAddNext !== undefined ? (
        <span
          className="absolute top-1/2 -right-9 z-10 -translate-y-1/2 pointer-coarse:hidden"
          onPointerDown={stopPointer}
          data-board-add-next
        >
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="outline"
                  aria-label="Add a note beside it"
                  onClick={addNext}
                />
              }
            >
              <PlusIcon />
            </TooltipTrigger>
            <TooltipPopup side="right">Add a note beside it (Ctrl+Enter)</TooltipPopup>
          </Tooltip>
        </span>
      ) : null}
    </div>
  );
}

// Props the board makes anew at each render, compared by what they say.
const CARD_PROPS_BY_VALUE: ReadonlySet<string> = new Set([
  "note",
  "people",
  "guests",
  "boxNames",
  "embed",
  "worker",
  "agentStatus",
  "bringIn",
]);

const sameCardProps = <Props extends object>(before: Props, after: Props) => {
  const changed = (Object.keys(after) as Array<keyof Props & string>).filter(
    (name) => !Object.is(before[name], after[name]),
  );
  return (
    changed.every((name) => CARD_PROPS_BY_VALUE.has(name)) &&
    changed.every((name) => JSON.stringify(before[name]) === JSON.stringify(after[name]))
  );
};

/** A card that renders only when its own props change, not each time the board does. */
const SteadyBoardNote = memo(BoardNote, sameCardProps);

/** A shape or plain text with its grips, which renders only when its own props change. */
const SteadyBoardShape = memo(function SteadyBoardShape({
  link,
  onResize,
  ...card
}: Omit<ComponentProps<typeof BoardShapeCard>, "handles"> & {
  readonly link: LinkHandlers | undefined;
  readonly onResize: (
    note: RoomBoardNote,
    edges: BoardResizeEdges,
    from: BoardRect,
    dx: number,
    dy: number,
    even: boolean,
  ) => void;
}) {
  const { note, canEdit, onBlur } = card;
  return (
    <BoardShapeCard
      {...card}
      handles={
        <ItemHandles
          from={noteRef(note.id)}
          link={link}
          across={note.textStyle !== undefined}
          onResize={
            canEdit
              ? (edges, from, dx, dy, even) => onResize(note, edges, from, dx, dy, even)
              : undefined
          }
          onEnd={() => onBlur({ kind: "note", id: note.id })}
        />
      }
    />
  );
}, sameCardProps);

/** A guest's agent working on a task, or the start of the reply that answered it. */
function TaskProgress({
  note,
  people,
  worker,
  boxName,
}: {
  readonly note: RoomBoardNote;
  readonly people: BoardPeople;
  readonly worker: RoomAgentActivity | undefined;
  readonly boxName: (boxId: string) => string;
}) {
  if (worker !== undefined) {
    return (
      <p role="status" className="px-3 pb-2 text-2xs text-paint-ink-muted first-letter:uppercase">
        {boardAgentName(people, worker.guestId)} is working on this
      </p>
    );
  }
  if (note.answer === undefined) return null;
  const by = `Answered by ${
    note.answer.boxId === undefined
      ? boardAgentName(people, note.answer.guestId)
      : boxName(note.answer.boxId)
  }`;
  // One line, so a finished task keeps its size and never grows over the card below it.
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <p className="truncate px-3 pb-2 text-2xs font-medium text-paint-ink-muted">
            {by}: <span className="font-normal">{note.answer.excerpt}</span>
          </p>
        }
      />
      <TooltipPopup side="bottom" className="max-w-80">
        <p className="font-medium">{by}</p>
        <p className="line-clamp-8 whitespace-pre-line [overflow-wrap:anywhere]">
          {note.answer.excerpt}
        </p>
      </TooltipPopup>
    </Tooltip>
  );
}

/** A card's state chip: working in the accent, waiting on someone in the warning tone. */
const boardCardKindTone = (kind: string): BoardChipTone =>
  kind === "working" || kind === "agent working"
    ? "primary"
    : kind === "needs approval"
      ? "warning"
      : "neutral";

/**
 * Whether a double-click on a card opens it: not one that types in its text or prompt box, or
 * lands on one of its controls.
 */
function opensOnDoubleClick(under: Element | null, card: Element): boolean {
  return (
    under !== null &&
    card.contains(under) &&
    under.closest(
      "textarea, input, button, a, select, [contenteditable], [data-board-grip], [data-board-link]",
    ) === null
  );
}

function BoardCard({
  at,
  title,
  kind,
  dashed = false,
  id,
  size,
  dropTarget,
  dropLabel,
  action,
  link,
  resize,
  onMove,
  onDrop,
  footer,
  color,
  steadyFor,
  onOpen,
  box,
  children,
}: {
  /** The board's own agent box, drawn as every agent box is: its title names it only aloud. */
  readonly box?:
    | {
        readonly agent: ReactNode;
        readonly whose: string;
        readonly note: string | undefined;
        readonly menu: ReactNode;
      }
    | undefined;
  readonly at: BoardPoint;
  readonly title: string;
  readonly kind: string;
  /**
   * The conversation this card shows. Once it has begun, its content keeps one height and
   * scrolls, so a run starting or ending does not resize the card under anyone.
   */
  readonly steadyFor?: { readonly boxId: string; readonly begun: boolean } | undefined;
  /** Whose card it is, as a dot in their person colour on its title bar. */
  readonly color?: string | undefined;
  readonly dashed?: boolean;
  readonly id: string;
  /** Absent until someone resizes it: it is as tall as what it shows. */
  readonly size: RoomBoardSize | undefined;
  /** What a note dropped here does, as `dataAt` reads it from the page. */
  readonly dropTarget?: string | undefined;
  /** What letting go of the note held over this card does, while one is. */
  readonly dropLabel?: string | undefined;
  readonly action?: ReactNode;
  readonly link: LinkHandlers | undefined;
  readonly resize: CardResize | undefined;
  readonly onMove: DragBy;
  readonly onDrop: (target: BoardTarget) => void;
  /** Kept in view below the card's content when that scrolls. */
  readonly footer?: ReactNode;
  /** What a double-click on the card opens, where it opens anything. */
  readonly onOpen?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const target = { kind: "card", id } as const;
  const selected = useBoardSelected(cardRef(id));
  const live = boardLiveRect(
    { x: at.x, y: at.y, w: size?.w, h: size?.h },
    useBoardLiveDrag(cardRef(id)),
  );
  const running = useBoxProgress(steadyFor?.boxId ?? "") !== undefined;
  const steady = steadyFor !== undefined && (steadyFor.begun || running);
  return (
    <section
      className={cn(
        "group/item absolute flex flex-col",
        box === undefined ? BOARD_WINDOW_CLASS : BOARD_BOX_CLASS,
        dashed && "border-dashed border-foreground/20",
        (dropLabel !== undefined || selected) && "ring-2 ring-primary",
        selected && BOARD_SELECTED_CHROME_CLASS,
      )}
      style={{
        left: at.x,
        top: at.y,
        width: live?.w ?? size?.w ?? BOARD_CARD_WIDTH,
        height: live?.h ?? size?.h,
        ...boardLiveStyle(at, live),
      }}
      data-board-drop={dropTarget}
      data-board-item={cardRef(id)}
      data-board-selected={selected ? "" : undefined}
      {...dragHandlers(
        (dx, dy) => onMove(target, at, dx, dy),
        () => onDrop(target),
      )}
      onDoubleClick={(event) => {
        const under = document.elementFromPoint(event.clientX, event.clientY);
        if (opensOnDoubleClick(under, event.currentTarget)) onOpen?.();
      }}
    >
      {steadyFor === undefined ? null : (
        <BoxStateEdge boxId={steadyFor.boxId} halo={box !== undefined} />
      )}
      {dropLabel === undefined ? null : (
        <span className="pointer-events-none absolute -top-8 left-0 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow-board">
          {dropLabel}
        </span>
      )}
      {box === undefined ? (
        <header className={cn("cursor-grab active:cursor-grabbing", BOARD_TITLE_BAR_CLASS)}>
          {color === undefined ? null : <PersonDot color={color} className="size-2" />}
          <h2 className="min-w-0 flex-1 truncate font-semibold">{title}</h2>
          {action}
          {boardCardKindTone(kind) === "neutral" ? (
            <span className="shrink-0 text-xs text-muted-foreground">{kind}</span>
          ) : (
            <BoardChip tone={boardCardKindTone(kind)}>{kind}</BoardChip>
          )}
        </header>
      ) : (
        <header
          className={cn("cursor-grab active:cursor-grabbing", BOARD_BOX_HEADER_CLASS)}
          data-box-header
        >
          {box.agent}
          <h2 className="sr-only">{title}</h2>
          <span
            className="min-w-0 shrink-[2] truncate text-muted-foreground board-far:hidden"
            data-box-whose
          >
            {box.whose}
          </span>
          <BoxHeaderEnd boxId={steadyFor?.boxId ?? id} note={box.note}>
            {box.menu}
          </BoxHeaderEnd>
        </header>
      )}
      <BoardScrollTail
        className={cn(
          box === undefined ? "p-3" : "px-3 pt-1 pb-2",
          size !== undefined ? "flex-1" : steady ? "h-80" : "max-h-80",
        )}
      >
        {children}
      </BoardScrollTail>
      {footer === undefined ? null : (
        <div
          data-board-controls
          className={
            box === undefined
              ? "shrink-0 border-t border-board-hairline px-3 pt-2 pb-3"
              : "shrink-0 px-2 pb-2"
          }
        >
          {footer}
        </div>
      )}
      <ItemHandles
        from={cardRef(id)}
        link={link}
        onResize={
          resize === undefined
            ? undefined
            : (edges, from, dx, dy) => resize.onResize(id, edges, from, dx, dy)
        }
        onEnd={(edges) => resize?.onEnd(id, edges)}
      />
    </section>
  );
}

/** Someone's branch and whether it is pushed, with how to get it and its pull request. */
function RoomCode({
  code,
  onOpenPullRequest,
  openingPullRequest = false,
}: {
  readonly code: RoomCodeState | undefined;
  /** Offered on the viewer's own card, for a branch with no pull request yet. */
  readonly onOpenPullRequest?: (() => void) | undefined;
  readonly openingPullRequest?: boolean | undefined;
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "fetch command" });
  if (code === undefined) return null;
  const command = code.synced ? roomFetchCommand(code.branch) : null;
  const openPullRequest = code.pullRequest === undefined ? onOpenPullRequest : undefined;
  const changesUrl = code.pullRequest === undefined ? code.changesUrl : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex min-w-0 items-center gap-1.5 text-2xs text-muted-foreground">
        <GitBranchIcon aria-hidden className="size-3 shrink-0" />
        <span className="min-w-0 truncate font-mono">{code.branch}</span>
        <span className="shrink-0">· {roomCodeStatus(code)}</span>
      </p>
      {command === null &&
      code.pullRequest === undefined &&
      changesUrl === undefined &&
      openPullRequest === undefined ? null : (
        <div className="flex flex-wrap gap-1">
          {openPullRequest === undefined ? null : (
            <Button
              size="micro"
              variant="outline"
              disabled={openingPullRequest}
              onPointerDown={stopPointer}
              onClick={openPullRequest}
            >
              <PullRequestGlyph.pullRequest />
              {openingPullRequest ? "Opening pull request..." : "Open pull request"}
            </Button>
          )}
          {command === null ? null : (
            <Button
              size="micro"
              variant="outline"
              onPointerDown={stopPointer}
              onClick={() => copyToClipboard(command, undefined)}
            >
              {isCopied ? "Copied" : "Copy fetch command"}
            </Button>
          )}
          {changesUrl === undefined ? null : (
            <Button
              size="micro"
              variant="outline"
              onPointerDown={stopPointer}
              render={<a href={changesUrl} target="_blank" rel="noreferrer noopener" />}
            >
              <ExternalLinkIcon />
              See changes
            </Button>
          )}
          {code.pullRequest === undefined ? null : (
            <Button
              size="micro"
              variant="outline"
              onPointerDown={stopPointer}
              render={<a href={code.pullRequest.url} target="_blank" rel="noreferrer noopener" />}
            >
              <ExternalLinkIcon />
              Pull request #{code.pullRequest.number}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ThreadMessages({ messages }: { readonly messages: ReadonlyArray<BoardMessage> }) {
  const running = useBoxProgress(ROOM_BOARD_ROOM_BOX);
  const queued = [
    ...(running?.phase === "queued" ? [running] : []),
    ...useBoxQueued(ROOM_BOARD_ROOM_BOX),
  ].filter((run) => (run.prompt ?? "") !== "");
  if (messages.length === 0 && queued.length === 0) return null;
  return (
    <ol className="flex flex-col gap-1.5">
      {messages.map((message) => (
        <li key={message.id} className="text-sm">
          {message.markdown !== undefined ? (
            <BoxMarkdown text={message.markdown} />
          ) : message.author === null ? (
            <p className="line-clamp-3 [overflow-wrap:anywhere]">{message.text}</p>
          ) : (
            // What was asked, once, in the quiet tone; whose it was only where it was not theirs.
            <p className="mt-1.5 line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">
              {message.author === "You" ? null : (
                <span className="font-medium">{message.author} asked: </span>
              )}
              {message.text}
            </p>
          )}
        </li>
      ))}
      {queued.map((run) => (
        <li key={run.startedAt} className="text-sm text-muted-foreground">
          <p className="line-clamp-2 [overflow-wrap:anywhere]">
            <span className="font-medium">Queued: </span>
            {run.prompt}
          </p>
        </li>
      ))}
    </ol>
  );
}

function GuestDetails({
  guest,
  messages,
  boxes,
  viewer,
}: {
  readonly guest: ThreadGuest;
  readonly messages: ReadonlyArray<ThreadGuestMessage>;
  /** The thread boxes on the board: a request waiting on one shows there, not here. */
  readonly boxes: ReadonlyArray<BoardThreadBox>;
  readonly viewer: GuestId | null;
}) {
  const waiting = boardGuestWaiting(messages, guest.id, boxes);
  const onBoxes = boardGuestWaiting(messages, guest.id, []).length - waiting.length;
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {guest.account === undefined ? "Not signed in" : `@${guest.account.login}`}
        {guest.trusted === true ? " · sends without asking" : ""}
      </p>
      {waiting.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {onBoxes > 0
            ? `${onBoxes} waiting on ${onBoxes === 1 ? "an agent box" : "agent boxes"}.`
            : viewer === null
              ? "Nothing waiting for you."
              : "Nothing waiting for the owner."}
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {waiting.map((message) => (
            <li
              key={message.id}
              className="line-clamp-3 rounded-md border border-dashed border-foreground/15 px-2 py-1 text-xs [overflow-wrap:anywhere]"
            >
              {message.text || "Sent files"}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/**
 * Everyone else's pointers, in board space, each named and in that person's colour. Clicking a
 * name follows that person's view, which this layer hands the board as it changes.
 */
export function RoomCursors({
  cursors,
  views,
  summons,
  guests,
  ownerName,
}: {
  readonly cursors: ReadonlyArray<RoomCursor>;
  /** Absent from an older server, which sends no views. */
  readonly views: ReadonlyArray<RoomViewport> | undefined;
  /** Others' asks to come to their view: a cloud board's only. */
  readonly summons?: ReadonlyArray<RoomSummon> | undefined;
  readonly guests: ReadonlyArray<ThreadGuest>;
  /** What the owner's pointer is labelled; "Owner" when they set no name. */
  readonly ownerName: string | undefined;
}) {
  const { following, onView, onGone, onFollow, onSummons } =
    use(BoardFollowContext) ?? NOT_FOLLOWING;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands others' asks to come to their view, which arrive on the room's live stream, to the board's prompt
  useEffect(() => {
    if (summons !== undefined) onSummons?.(summons);
  }, [summons, onSummons]);
  const followed =
    following === null
      ? undefined
      : views?.find((viewport) => boardPersonKey(viewport.guestId) === following);
  const [x, y, zoom] = [followed?.x, followed?.y, followed?.zoom];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves this board to the followed person's view, which arrives on the room's live stream
  useEffect(() => {
    if (following === null || boardAgentKeyBox(following) !== null) return;
    if (x === undefined || y === undefined || zoom === undefined) onGone();
    else onView({ x, y, zoom });
  }, [following, x, y, zoom, onGone, onView]);
  const live = use(RoomLiveContext);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands what others drag to the board's live store, so only the cards they move render
  useEffect(() => {
    live.setDraggers(
      cursors.map((cursor) => {
        const name =
          cursor.guestId === undefined
            ? (ownerName ?? "Owner")
            : guests.find((guest) => guest.id === cursor.guestId)?.name;
        return {
          color: boardCursorColor(guests, cursor.guestId),
          ...(name === undefined ? {} : { name }),
          drag: cursor.drag,
        };
      }),
    );
  }, [live, cursors, guests, ownerName]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands everyone's pointers to the live store, so the minimap's dots move without the board rendering
  useEffect(() => {
    live.setPointers(
      cursors.flatMap((cursor) =>
        cursor.guestId === undefined || guests.some((guest) => guest.id === cursor.guestId)
          ? [
              {
                key: boardPersonKey(cursor.guestId),
                color: boardCursorColor(guests, cursor.guestId),
                x: cursor.x,
                y: cursor.y,
              },
            ]
          : [],
      ),
    );
  }, [live, cursors, guests]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a board that closes takes everyone's drags and pointers off its live store
  useEffect(
    () => () => {
      live.setDraggers([]);
      live.setPointers([]);
    },
    [live],
  );
  return cursors.map((cursor) => {
    const name =
      cursor.guestId === undefined
        ? (ownerName ?? "Owner")
        : guests.find((guest) => guest.id === cursor.guestId)?.name;
    if (name === undefined) return null;
    const color = boardCursorColor(guests, cursor.guestId);
    const person = boardPersonKey(cursor.guestId);
    return (
      <div
        key={person}
        className="pointer-events-none absolute top-0 left-0 flex items-start transition-transform duration-100 ease-linear"
        style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)`, color }}
      >
        <MousePointer2Icon
          aria-hidden
          strokeWidth={1.5}
          className="size-4.5 shrink-0 fill-current stroke-white drop-shadow-sm"
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-pressed={following === person}
                aria-label={following === person ? `Stop following ${name}` : `Follow ${name}`}
                className="pointer-events-auto -ms-0.5 mt-3.5 max-w-36 cursor-pointer truncate rounded-full px-2.5 py-0.5 text-2xs leading-4 font-semibold text-white shadow-paint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                style={{ backgroundColor: color }}
                onPointerDown={stopPointer}
                onClick={() => onFollow(person)}
              />
            }
          >
            {name}
          </TooltipTrigger>
          <TooltipPopup side="bottom">
            {following === person ? "Stop following" : "Follow"}
          </TooltipPopup>
        </Tooltip>
      </div>
    );
  });
}
