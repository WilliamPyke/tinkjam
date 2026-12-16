import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { deriveThreadStructureRuntime } from "@t3tools/client-runtime/state/thread-execution";
import {
  GUEST_NAME_MAX_LENGTH,
  type GuestShareId,
  type ModelSelection,
  ROOM_BOARD_ROOM_BOX,
  type RoomBoardChange,
  type RoomBoardNote,
  type ScopedThreadRef,
  type ServerProvider,
  type ThreadGuest,
  type ThreadGuestMessage,
  type ThreadId,
  roomCodeStateOf,
  unsharedRoomId,
} from "@t3tools/contracts";
import { roomArtifactSource } from "@t3tools/shared/roomBoard";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useThreadActions } from "~/hooks/useThreadActions";
import { randomUUID } from "~/lib/utils";
import { deriveThreadAgentWorking } from "~/session-logic";
import {
  useQuietThreadProjection,
  useQuietThreadShells,
  useThreadShell,
  useThreadVisibleTurnItems,
} from "~/state/entities";
import { useEnvironment, useEnvironmentProviders } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { environmentThreadDetails, threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

import { useOwnSuggestions } from "./useOwnSuggestions";

import { useGuestMessageResolver } from "../chat/GuestShareControls";
import {
  boardContextCards,
  boardTurnSelection,
  ownerWritingArtifactId,
} from "../chat/roomBoardPrompt";
import { takeRoomTaskToDraft } from "../chat/roomTaskDraft";
import { SidebarInset } from "../ui/sidebar";
import { BoardTitle } from "../boards/BoardTitle";
import { BoardChatPanel, BoardChatPanelNote, BoardConversation } from "./BoardChatPanel";
import { BoardSharing } from "./BoardSharing";
import { BoardThreadPicker } from "./BoardThreadPicker";
import { BoardAgentAccess } from "./BoardAgentAccess";
import { toastManager } from "../ui/toast";
import { useMeetingsOnComputer } from "./BoardMeetings";
import { BoardModelPicker, ThreadBoardModelPicker, composerDraftPick } from "./BoardModelPicker";
import { boardAgentEndOf, boardQueuedRunToRemove } from "./boardAgents.logic";
import {
  type BoardLocalModelPick,
  boardBoxModelPick,
  boardLocalModelPick,
  boardModelName,
  boardNewBoxModel,
} from "./boardBoxModel.logic";
import type { BoardViewMode } from "./boardPlan.logic";
import { BoardSplit } from "./BoardSplit";
import { RoomBoard, RoomCursors } from "./RoomBoard";
import { RoomReplyProvider, revealRoomReply } from "./RoomReplyComments";
import { BoxApproval } from "./RoomBoardThreadBox";
import {
  ROOM_CODE_PATCH_UNREADABLE,
  type ReadRoomCodePatch,
  roomCodePatchRead,
} from "./RoomBoardCode";
import {
  BOARD_THREAD_MESSAGES,
  EMPTY_ROOM_BOARD,
  appendNoteToDraft,
  type BoardPoint,
  type BoardPrompt,
  boardChangeOutgrowsOlderHosts,
  boardChangeOutgrowsOlderPageCap,
  boardMessages,
} from "./roomBoard.logic";
import { roomBoardViewKey } from "./roomBoardNavigation";
import { RoomLiveContext, type RoomLiveStore, createRoomLiveStore } from "./roomBoardLive";
import { useOpenPullRequest } from "./useOpenPullRequest";

const NO_GUESTS: ReadonlyArray<ThreadGuest> = [];
const NO_PROVIDERS: ReadonlyArray<ServerProvider> = [];
const NO_BOARD_THREADS: Readonly<Record<string, ThreadId>> = {};
const NO_GUEST_MESSAGES: ReadonlyArray<ThreadGuestMessage> = [];

/** The share of a thread its owner reads, and how they change its board when they may. */
function useOwnerRoom(threadRef: ScopedThreadRef | null) {
  const structure = useQuietThreadProjection(threadRef)?.projection ?? null;
  const share = structure?.thread.guestShare ?? null;
  const kept = structure?.thread.roomBoard ?? null;
  const canChange = useAtomValue(
    serverEnvironment.changeGuestBoard.permissionAtom(threadRef?.environmentId ?? null),
  );
  const changeBoard = useAtomCommand(serverEnvironment.changeGuestBoard, "change the board");
  // A server from before artifact views and copies, the larger card sizes or the longer texts
  // refuses them, and the card stays as it was; the board says so for a size, a text, and a page
  // past the older cap. Live notes' word on the meeting is silent: an older server refuses it.
  const changeBoardQuietly = useAtomCommand(serverEnvironment.changeGuestBoard, {
    reportFailure: false,
    reportDefect: false,
  });
  const onChange =
    threadRef !== null && canChange
      ? (change: RoomBoardChange) =>
          (change.type === "artifact.copy" ||
            change.type === "artifact.view" ||
            change.type === "board.meeting.live" ||
            boardChangeOutgrowsOlderHosts(change) !== null ||
            boardChangeOutgrowsOlderPageCap(kept?.board ?? null, change)
            ? changeBoardQuietly
            : changeBoard)({
            environmentId: threadRef.environmentId,
            input: { threadId: threadRef.threadId, change },
          }).then((result) => result._tag === "Success")
      : undefined;
  return { structure, share, kept, onChange };
}

/**
 * The owner's timeline with the room's comments on its replies, while the thread has a board.
 * Comments live on the board, so they never reach the agent.
 */
export function OwnerRoomReplies({
  threadRef,
  children,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly children: ReactNode;
}) {
  const { share, kept, onChange } = useOwnerRoom(threadRef);
  return (
    <RoomReplyProvider
      room={
        share === null && kept === null
          ? null
          : {
              board: share?.board ?? kept?.board ?? EMPTY_ROOM_BOARD,
              people: { guests: share?.guests ?? NO_GUESTS, viewer: null },
              onChange,
            }
      }
    >
      {children}
    </RoomReplyProvider>
  );
}

/**
 * The owner's board of a thread, shared or not, read from the thread and changed on its server, with
 * a conversation beside it. `chat` names the thread box whose conversation is open, from the URL.
 */
export function ThreadRoomBoard({
  threadRef,
  chat,
  onChat,
  view,
  onView,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly chat: string | null;
  readonly onChat: (chat: string | null) => void;
  readonly view: BoardViewMode;
  readonly onView: (view: BoardViewMode) => void;
}) {
  const navigate = useNavigate();
  const shell = useThreadShell(threadRef);
  const { structure, share, kept, onChange } = useOwnerRoom(threadRef);
  // Unshared, the owner works alone on the board the thread keeps, or an empty one it starts.
  const room = share ?? {
    board: kept?.board ?? EMPTY_ROOM_BOARD,
    messages: NO_GUEST_MESSAGES,
  };
  const roomId = share?.id ?? unsharedRoomId(threadRef.threadId);
  const items = useThreadVisibleTurnItems(threadRef);
  const [live] = useState(createRoomLiveStore);
  const { data: presence } = useEnvironmentQuery(
    serverEnvironment.guestPresence({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId },
    }),
  );
  const canPoint = useAtomValue(
    serverEnvironment.moveGuestRoomCursor.permissionAtom(threadRef.environmentId),
  );
  const moveCursor = useAtomCommand(serverEnvironment.moveGuestRoomCursor, {
    label: "show your pointer",
    reportFailure: false,
  });
  // Boards come first: the header's way back is the boards home; the thread opens from its box.
  const openPanel = (boxId: string = ROOM_BOARD_ROOM_BOX) => onChat(boxId);
  const putInDraft = (text: string) => {
    // Only a draft: the owner reads it and sends it themselves.
    const store = useComposerDraftStore.getState();
    const draft = store.getComposerDraft(threadRef)?.prompt ?? "";
    store.setPrompt(threadRef, appendNoteToDraft(draft, text));
    openPanel();
  };
  // The task becomes the owner's, and a draft whose send answers it once the turn finishes.
  const takeTask = (task: RoomBoardNote) => {
    if (task.assignee === undefined || task.assignee.guestId !== undefined) {
      void onChange?.({
        type: "note.put",
        noteId: task.id,
        text: task.text,
        x: task.x,
        y: task.y,
        assignee: {},
      });
    }
    putInDraft(task.text);
    takeRoomTaskToDraft({ threadRef, shareId: roomId, taskId: task.id, text: task.text });
  };
  const agentWorking = structure !== null && deriveThreadAgentWorking(structure);
  const writingArtifactId =
    structure === null
      ? null
      : ownerWritingArtifactId(
          items.map((projected) => projected.item),
          deriveThreadStructureRuntime(structure)?.activeRunId,
          roomId,
        );
  const pendingRequests = useAtomValue(environmentThreadDetails.pendingRequestsAtom(threadRef));
  const providers = useEnvironmentProviders().get(threadRef.environmentId) ?? NO_PROVIDERS;
  // The computer keeps the board: one from before shapes would keep them as notes.
  const keeper = useEnvironment(threadRef.environmentId)?.serverConfig?.environment.capabilities;
  const keepsShapes = keeper?.boardShapes === true;
  // One from before keeps no link to a meeting, so the owner's stays in their browser.
  const keepsMeeting = keeper?.boardMeeting === true;
  // As guests see it, so what the owner sends names them the way the room does.
  const ownerName = useEnvironmentSettings(
    threadRef.environmentId,
    (settings) =>
      settings.guestOwnerName.trim().slice(0, GUEST_NAME_MAX_LENGTH).trim() || undefined,
  );
  const canPrompt = useAtomValue(
    serverEnvironment.promptRoomBox.permissionAtom(threadRef.environmentId),
  );
  const promptRoomBox = useAtomCommand(serverEnvironment.promptRoomBox, "send the prompt");
  const meetingsOn = useMeetingsOnComputer();
  // A file that cannot be read says so in its window instead of in a toast.
  const readPatch = useAtomCommand(serverEnvironment.readRoomCodePatch, { reportFailure: false });
  const readCodePatch: ReadRoomCodePatch = ({ note, path, scope }) =>
    readPatch({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, noteId: note.id, path, scope },
    }).then((result) =>
      result._tag === "Success" ? roomCodePatchRead(result.value) : ROOM_CODE_PATCH_UNREADABLE,
    );
  const boardThreads = share?.boardThreads ?? kept?.boardThreads ?? NO_BOARD_THREADS;
  const canRefreshPullRequest = useAtomValue(
    serverEnvironment.refreshRoomPullRequest.permissionAtom(threadRef.environmentId),
  );
  // A read that cannot be asked for shows as the window's own state, not a toast.
  const refreshPullRequest = useAtomCommand(serverEnvironment.refreshRoomPullRequest, {
    reportFailure: false,
  });
  const onRefreshPullRequest = (noteId: string) =>
    void refreshPullRequest({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, noteId },
    });
  // The pull request each of the owner's box threads is linked to, as this app tracks it.
  const shells = useQuietThreadShells();
  const boxPullRequestUrl = (boxId: string) => {
    const boxThreadId = boxId === ROOM_BOARD_ROOM_BOX ? threadRef.threadId : boardThreads[boxId];
    const shell = shells.find(
      (candidate) =>
        candidate.environmentId === threadRef.environmentId && candidate.id === boxThreadId,
    );
    return (
      shell?.pullRequests.findLast((link) => link.source !== "stack-dismissed")?.url ??
      shell?.linkedPullRequest?.url
    );
  };
  const canAddThread = useAtomValue(
    serverEnvironment.addRoomBoxThread.permissionAtom(threadRef.environmentId),
  );
  const addRoomBoxThread = useAtomCommand(
    serverEnvironment.addRoomBoxThread,
    "add the agent box to the board",
  );
  // Where the box goes once the owner picks which of their threads it is.
  const [addingAt, setAddingAt] = useState<BoardPoint | null>(null);
  // What the room thread's composer would send with now; a new box starts from it.
  const roomPick = useComposerDraftStore((store) =>
    composerDraftPick(store.getComposerDraft(threadRef)),
  );
  // The board keeps the room box's pick too: another provider's waits for a turn to reach the thread.
  const roomSelection =
    boardBoxModelPick({
      picked: roomPick,
      chosen: room.board?.roomBoxModel,
      lastRunAt: shell === null ? undefined : (shell.latestRun?.requestedAt ?? null),
    }) ??
    shell?.modelSelection ??
    null;
  // The board keeps each of the owner's boxes' pick; this one until the board shows it.
  const [boxPicks, setBoxPicks] = useState<Readonly<Record<string, BoardLocalModelPick>>>({});
  // Only the owner's own boxes: a guest's box pick names a model on the guest's machine.
  const ownBox = (boxId: string) =>
    room.board?.notes.find(
      (note) => note.id === boxId && note.kind === "thread" && note.guestId === undefined,
    );
  const ownBoxModel = (boxId: string) =>
    boxId === ROOM_BOARD_ROOM_BOX ? room.board?.roomBoxModel : ownBox(boxId)?.boxModel;
  // A box the owner adds starts on the model they last picked for one of theirs here.
  const newBoxSelection = boardNewBoxModel(room.board, null) ?? roomSelection;
  const boxThreadRef = (boxId: string) => {
    if (boxId === ROOM_BOARD_ROOM_BOX) return threadRef;
    const threadId = boardThreads[boxId];
    return threadId === undefined ? null : scopeThreadRef(threadRef.environmentId, threadId);
  };
  const boxShell = (ref: ScopedThreadRef) =>
    shells.find(
      (candidate) => candidate.environmentId === ref.environmentId && candidate.id === ref.threadId,
    );
  // The pick a box's prompt runs with; none leaves its own thread's model.
  const boxSelection = (boxId: string): ModelSelection | undefined => {
    const ref = boxThreadRef(boxId);
    const box = ownBox(boxId);
    const chosen = box?.boxModel;
    if (ref === null) {
      const local = boardLocalModelPick(boxPicks[boxId], chosen);
      // A guest's box, whose request the owner sends: on the owner's pick for it, or the room's.
      if (box === undefined && room.board?.notes.some((note) => note.id === boxId)) {
        return local ?? roomSelection ?? undefined;
      }
      return local ?? chosen?.selection ?? newBoxSelection ?? undefined;
    }
    if (boxId === ROOM_BOARD_ROOM_BOX) return roomSelection ?? undefined;
    const picked = composerDraftPick(useComposerDraftStore.getState().getComposerDraft(ref));
    const run = boxShell(ref)?.latestRun;
    return boardBoxModelPick({
      picked,
      chosen,
      lastRunAt: run === undefined ? undefined : (run?.requestedAt ?? null),
    });
  };
  // The owner's pick for one of their boxes: theirs on the board, and here until it shows there.
  const pickBoxModel = (boxId: string, selection: ModelSelection, name: string) => {
    // The room thread's composer draft holds this device's pick until the board shows it.
    if (boxId === ROOM_BOARD_ROOM_BOX) {
      void onChange?.({ type: "box.model", noteId: boxId, modelSelection: selection, name });
      return;
    }
    const box = ownBox(boxId);
    setBoxPicks((current) => ({
      ...current,
      [boxId]: { selection, name, over: box?.boxModel?.at },
    }));
    if (box !== undefined) {
      void onChange?.({ type: "box.model", noteId: boxId, modelSelection: selection, name });
    }
  };
  // The owner's own writing, read by the agent this board's thread runs on.
  const own = useOwnSuggestions({
    shareId: roomId,
    viewer: null,
    board: room.board,
    agent: {
      environmentId: threadRef.environmentId,
      threadId: threadRef.threadId,
      driver: providers.find((provider) => provider.instanceId === shell?.modelSelection.instanceId)
        ?.driver,
      instanceId: shell?.modelSelection.instanceId,
    },
  });
  const sendingRef = useRef(false);
  const promptBox = async (boxId: string, prompt: BoardPrompt) => {
    if (sendingRef.current) return false;
    const selection = boxSelection(prompt.modelOf ?? boxId);
    // As the composer sends it: the options picked, and an effort the model reads from the prompt.
    const turn =
      selection === undefined
        ? { modelSelection: undefined, text: prompt.text }
        : boardTurnSelection({ selection, providers, text: prompt.text });
    // The version the owner saw: the server refuses the prompt once the artifact shows another.
    const artifact =
      prompt.artifactId === null ? undefined : roomArtifactSource(room.board, prompt.artifactId);
    // A meeting goes only to the agent on the computer whose Scribe has it.
    const meetings = prompt.meetings ?? [];
    const missing =
      meetings.length === 0 ? null : await meetingsOn(threadRef.environmentId, meetings);
    if (missing !== null) {
      toastManager.add({
        type: "error",
        title: "Could not send the meeting",
        description: missing,
      });
      return false;
    }
    sendingRef.current = true;
    const result = await promptRoomBox({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        boxId,
        text: turn.text,
        cards: boardContextCards(
          room.board,
          share?.guests ?? NO_GUESTS,
          prompt.cards,
          ownerName,
          null,
        ),
        ...(prompt.artifactId === null ? {} : { artifactId: prompt.artifactId }),
        ...(artifact === undefined
          ? {}
          : { artifactUpdatedAt: artifact.artifact?.updatedAt ?? null }),
        ...(prompt.commentId === undefined ? {} : { commentId: prompt.commentId }),
        ...(prompt.focus === undefined ? {} : { focus: prompt.focus }),
        ...(meetings.length === 0
          ? {}
          : { meetings: meetings.map((meeting) => meeting.meetingId) }),
        ...(turn.modelSelection === undefined ? {} : { modelSelection: turn.modelSelection }),
      },
    });
    sendingRef.current = false;
    // A box made by asking took its pick before it was on the board; the board keeps it now.
    const local = boxPicks[boxId];
    const guests = room.board?.notes.some(
      (note) => note.id === boxId && note.guestId !== undefined,
    );
    if (result._tag === "Success" && local !== undefined && local.over === undefined && !guests) {
      void onChange?.({
        type: "box.model",
        noteId: boxId,
        modelSelection: local.selection,
        name: local.name,
      });
    }
    return result._tag === "Success";
  };
  const { deleteThread } = useThreadActions();
  // Only the owner's own boxes: the room thread is the board's, and a guest's box is theirs.
  const boxChatDeleter = (boxId: string) => {
    const ref = ownBox(boxId) === undefined ? null : boxThreadRef(boxId);
    return ref === null ? undefined : () => void deleteThread(ref);
  };
  const interruptTurn = useAtomCommand(threadEnvironment.interruptTurn, "stop the agent");
  const cancelQueuedRun = useAtomCommand(threadEnvironment.cancelQueuedRun, {
    reportFailure: false,
  });
  const resumeQueue = useAtomCommand(threadEnvironment.resumeThreadQueue, {
    reportFailure: false,
  });
  // The owner's agent runs their own boxes and the guests' requests they sent, in the box's thread.
  // Stop on a prompt still waiting its turn takes it out of the queue; there is no run to stop.
  const stopBox = (boxId: string) => {
    const ref = boxThreadRef(boxId);
    if (ref === null) return undefined;
    return () => {
      const runId = boardQueuedRunToRemove(live.box(boxId));
      return runId === undefined
        ? interruptTurn({ environmentId: ref.environmentId, input: { threadId: ref.threadId } })
        : cancelQueuedRun({
            environmentId: ref.environmentId,
            input: { threadId: ref.threadId, runId },
          });
    };
  };
  const resumeBox = (boxId: string) => {
    const ref = boxThreadRef(boxId);
    return ref === null
      ? undefined
      : () => resumeQueue({ environmentId: ref.environmentId, input: { threadId: ref.threadId } });
  };
  const requests = useGuestMessageResolver(threadRef);
  const resolveRequest = (message: ThreadGuestMessage, decision: "send" | "dismiss") =>
    void requests.resolve(message.id, decision, boxSelection(message.boxId ?? ROOM_BOARD_ROOM_BOX));
  const thread = structure?.thread ?? null;
  const projectId = thread?.projectId ?? null;
  // Every box here runs on the owner's agent, on this computer, as the board's own thread does.
  const agentThreads = [
    threadRef,
    ...Object.values(boardThreads).map((id) => scopeThreadRef(threadRef.environmentId, id)),
  ];
  const renderBoxModel = (boxId: string) => {
    const ref = boxThreadRef(boxId);
    const chosen = ownBoxModel(boxId);
    const access = <BoardAgentAccess shown={ref ?? threadRef} threads={agentThreads} />;
    if (ref !== null) {
      return (
        <div className="flex min-w-0 items-center gap-0.5">
          <ThreadBoardModelPicker
            threadRef={ref}
            projectId={projectId}
            fallback={chosen?.selection ?? roomSelection}
            chosen={chosen}
            onPicked={(selection, name) => pickBoxModel(boxId, selection, name)}
          />
          {access}
        </div>
      );
    }
    const selection = boxSelection(boxId) ?? null;
    return selection === null ? null : (
      <div className="flex min-w-0 items-center gap-0.5">
        <BoardModelPicker
          environmentId={threadRef.environmentId}
          projectId={projectId}
          selection={selection}
          onChange={(next, name) => pickBoxModel(boxId, next, name)}
        />
        {access}
      </div>
    );
  };
  // How each box's last run ended, from its thread's record here.
  const boxRunEnd = (boxId: string) => {
    // A guest's box runs on their machine too, whose record this client cannot read.
    if (room.board?.notes.some((note) => note.id === boxId && note.guestId !== undefined)) {
      return undefined;
    }
    const ref = boxThreadRef(boxId);
    if (ref === null) return null;
    const found = boxShell(ref);
    return found === undefined
      ? undefined
      : (boardAgentEndOf(found.latestRun, found.source.latestRunStopRequested === true) ?? null);
  };
  const pullRequest = useOpenPullRequest(share === null ? null : threadRef);
  const ownerCode =
    pullRequest.gitStatus === null || thread === null
      ? undefined
      : (roomCodeStateOf(pullRequest.gitStatus, thread.branch) ?? undefined);
  const title = shell?.title ?? "Board";
  const chatBox =
    chat === null || chat === ROOM_BOARD_ROOM_BOX
      ? undefined
      : room.board?.notes.find((note) => note.id === chat && note.kind === "thread");
  const chatRef = chat === null ? null : boxThreadRef(chat);
  const chatShell = useThreadShell(chatRef);
  // A box taken off the board, or whose thread is gone, opens on the room thread instead.
  const panelChat =
    chat !== null &&
    chat !== ROOM_BOARD_ROOM_BOX &&
    (chatBox === undefined || (chatRef !== null && chatShell === null))
      ? ROOM_BOARD_ROOM_BOX
      : chat;
  const panelRef = panelChat === chat ? chatRef : threadRef;
  // Where the box's prompt box shows in the panel while it has no conversation yet.
  const [startSlot, setStartSlot] = useState<HTMLDivElement | null>(null);
  const boxGone =
    structure !== null && chat !== null && chat !== ROOM_BOARD_ROOM_BOX && chatBox === undefined;
  const showRoomChat = useStableCallback(() => onChat(ROOM_BOARD_ROOM_BOX));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the URL names the open box; once that box is off the board, it names the room thread's conversation the panel shows instead
  useEffect(() => {
    if (boxGone) showRoomChat();
  }, [boxGone, showRoomChat]);
  const panelTitle =
    panelChat === null || panelChat === ROOM_BOARD_ROOM_BOX
      ? title
      : chatBox?.text.trim() || "Agent box";
  const closePanel = useStableCallback(() => onChat(null));
  const popOut = useStableCallback(() => {
    if (panelRef === null) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: panelRef.environmentId, threadId: panelRef.threadId },
    });
  });
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-none">
      <RoomLiveContext value={live}>
        <OwnerBoardLive threadRef={threadRef} shareId={roomId} live={live} />
        <BoardSplit
          // Code shows a conversation itself, and a conversation is mounted once.
          open={chat !== null && view !== "code"}
          board={
            <RoomBoard
              title={title}
              room={room}
              shareId={roomId}
              viewKey={roomBoardViewKey(threadRef)}
              shapes={keepsShapes}
              view={view}
              onViewChange={onView}
              onToggleChat={() => (chat === null ? openPanel() : closePanel())}
              sharing={<BoardSharing threadRef={threadRef} shared={share !== null} />}
              titleEditor={<BoardTitle threadRef={threadRef} title={title} />}
              online={presence?.online ?? []}
              messages={boardMessages(
                items.map((projected) => projected.item),
                BOARD_THREAD_MESSAGES,
              )}
              agentWorking={agentWorking}
              viewer={null}
              ownerName={ownerName}
              cursorLayer={
                share === null ? null : (
                  <OwnerBoardCursors
                    threadRef={threadRef}
                    shareId={share.id}
                    guests={share.guests ?? NO_GUESTS}
                  />
                )
              }
              onOpenThread={() => openPanel()}
              backLabel={null}
              onOpenReply={(messageId) => {
                revealRoomReply(messageId);
                openPanel();
              }}
              onChange={
                onChange === undefined
                  ? undefined
                  : (change) => {
                      own.ownChange(change);
                      return onChange(change);
                    }
              }
              suggestions={own.suggestions}
              onCursor={
                share !== null && canPoint
                  ? (presence) =>
                      void moveCursor({
                        environmentId: threadRef.environmentId,
                        input: { threadId: threadRef.threadId, shareId: share.id, ...presence },
                      })
                  : undefined
              }
              onUseNote={putInDraft}
              ownerCode={ownerCode}
              onTakeTask={takeTask}
              onOpenPullRequest={pullRequest.open}
              openingPullRequest={pullRequest.opening}
              onPromptBox={canPrompt ? promptBox : undefined}
              // The board is kept on this person's computer, which is where their Scribe is read.
              meetings={{
                computerId: threadRef.environmentId,
                canAsk: canPrompt,
                agentThreadId: threadRef.threadId,
                boardMeeting: keepsMeeting,
              }}
              stopBox={canPrompt ? stopBox : undefined}
              // This computer keeps the board and hears them; past simple commands, their box answers.
              voice={{ computerId: threadRef.environmentId, link: null }}
              resumeBox={canPrompt ? resumeBox : undefined}
              boxChatDeleter={boxChatDeleter}
              boxRunEnd={boxRunEnd}
              roomModel={
                roomSelection === null ? undefined : boardModelName(roomSelection, providers)
              }
              askInComments
              readCodePatch={readCodePatch}
              onRefreshPullRequest={canRefreshPullRequest ? onRefreshPullRequest : undefined}
              boxPullRequestUrl={boxPullRequestUrl}
              onAddThread={canAddThread ? setAddingAt : undefined}
              renderBoxModel={renderBoxModel}
              onOpenConversation={openPanel}
              renderRequestModel={renderBoxModel}
              onResolveRequest={requests.canOperate ? resolveRequest : undefined}
              resolvingRequests={requests.busyIds}
              ownerWritingArtifactId={writingArtifactId}
              needsApproval={(pendingRequests?.approvals.length ?? 0) > 0}
              conversationStart={
                panelChat === null || view === "code" || panelRef !== null || startSlot === null
                  ? null
                  : { boxId: panelChat, slot: startSlot }
              }
              conversationOpen={
                panelChat === null || panelRef === null
                  ? null
                  : {
                      boxId: panelChat,
                      draft: () =>
                        useComposerDraftStore.getState().getComposerDraft(panelRef)?.prompt ?? "",
                      clearDraft: () => useComposerDraftStore.getState().setPrompt(panelRef, ""),
                    }
              }
              renderConversation={(boxId) => {
                const ref = boxThreadRef(boxId);
                return ref === null || boxShell(ref) === undefined ? null : (
                  <BoardConversation
                    key={threadKey(ref)}
                    environmentId={ref.environmentId}
                    threadId={ref.threadId}
                    onPopOut={() => void navigate({ to: "/$environmentId/$threadId", params: ref })}
                  />
                );
              }}
              boxThreadKey={(boxId) => {
                const ref = boxThreadRef(boxId);
                return ref === null ? undefined : threadKey(ref);
              }}
              renderBoxApproval={(boxId) => {
                const ref = boxThreadRef(boxId);
                return ref === null ? null : (
                  <BoxApproval
                    threadRef={ref}
                    onOpen={boxId === ROOM_BOARD_ROOM_BOX ? () => openPanel() : undefined}
                    onAnswer={() => openPanel(boxId)}
                  />
                );
              }}
            />
          }
          panel={
            panelChat === null || view === "code" ? null : panelRef === null ? (
              <BoardChatPanelNote title={panelTitle} onClose={closePanel} startIn={setStartSlot}>
                No messages yet.
              </BoardChatPanelNote>
            ) : (
              <BoardChatPanel
                environmentId={panelRef.environmentId}
                threadId={panelRef.threadId}
                title={panelTitle}
                onClose={closePanel}
                onPopOut={popOut}
              />
            )
          }
        />
        {addingAt === null ? null : (
          <BoardThreadPicker
            environmentId={threadRef.environmentId}
            excluded={new Set([threadRef.threadId, ...Object.values(boardThreads)])}
            onPick={(picked) =>
              addRoomBoxThread({
                environmentId: threadRef.environmentId,
                input: {
                  threadId: threadRef.threadId,
                  boxId: randomUUID(),
                  boxThreadId: picked.id,
                  ...addingAt,
                },
              }).then((result) => result._tag === "Success")
            }
            onClose={() => setAddingAt(null)}
          />
        )}
      </RoomLiveContext>
    </SidebarInset>
  );
}

/**
 * What runs in the room now, read here and kept in the board's live store, so a progress tick
 * renders only the cards it changes and never the whole board.
 */
function OwnerBoardLive({
  threadRef,
  shareId,
  live,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly shareId: GuestShareId;
  readonly live: RoomLiveStore;
}) {
  const { data } = useEnvironmentQuery(
    serverEnvironment.guestRoomAgents({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, shareId },
    }),
  );
  const running = data?.running;
  const boxes = data?.boxes;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the room's live runs to the board's store, which lives outside React
  useEffect(() => {
    live.setRunning(running ?? []);
    live.setBoxes(boxes);
  }, [live, running, boxes]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the store's clock once the board closes
  useEffect(
    () => () => {
      live.setRunning([]);
      live.setBoxes(undefined);
    },
    [live],
  );
  return null;
}

/** The guests' pointers and views, read here so a pointer moving renders only this. */
function OwnerBoardCursors({
  threadRef,
  shareId,
  guests,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly shareId: GuestShareId;
  readonly guests: ReadonlyArray<ThreadGuest>;
}) {
  const { data } = useEnvironmentQuery(
    serverEnvironment.guestRoomCursors({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, shareId },
    }),
  );
  return (
    <RoomCursors
      cursors={data?.cursors ?? []}
      views={data?.views}
      guests={guests}
      ownerName={undefined}
    />
  );
}
