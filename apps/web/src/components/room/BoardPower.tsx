import { roomBoardNoteRef, type RoomBoard } from "@t3tools/contracts";
import { roomArtifactNamer } from "@t3tools/shared/roomSlides";
import {
  ArchiveRestoreIcon,
  BotIcon,
  BotMessageSquareIcon,
  EllipsisIcon,
  ClipboardCopyIcon,
  CommandIcon,
  DownloadIcon,
  FileDownIcon,
  FrameIcon,
  HandIcon,
  ImageDownIcon,
  KeyboardIcon,
  LayoutGridIcon,
  LinkIcon,
  ListChecksIcon,
  ListTodoIcon,
  MessagesSquareIcon,
  MicIcon,
  MousePointer2Icon,
  PencilIcon,
  Redo2Icon,
  ScanIcon,
  ScanSearchIcon,
  SearchIcon,
  SparklesIcon,
  SplineIcon,
  SquareDashedIcon,
  StickyNoteIcon,
  Undo2Icon,
  UserPlusIcon,
  UsersIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useStableCallback } from "~/hooks/useStableCallback";
import { isMacPlatform } from "~/lib/utils";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Kbd, KbdGroup } from "../ui/kbd";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "../ui/menu";
import { toastManager } from "../ui/toast";
import { boardArrangeKeyLabel, boardArrangementsFor } from "./BoardAlign";
import type { BoardArrangement } from "./boardAlign.logic";
import { BoardFloat } from "./BoardChrome";
import {
  boardAskQuery,
  boardCardKindName,
  boardCardLabel,
  boardNextCard,
  boardReadingOrder,
} from "./boardCommands.logic";
import { boardExportFileName, boardMarkdown, boardPlanMarkdown } from "./boardMarkdown.logic";
import { type BoardCommand, useBoardPalette } from "./boardPalette";
import type { BoardViewMode } from "./boardPlan.logic";
import { boardPng, saveBoardFile } from "./boardPng";
import {
  BOARD_SHORTCUTS,
  type BoardKey,
  boardKeyAction,
  boardKeyLabel,
  boardShortcutsMatching,
} from "./boardShortcuts";
import { type BoardPeople, type BoardRect, boardEditKey, boardUrlIn } from "./roomBoard.logic";
import { boardPressKind } from "./roomBoardPointer";
import { isBoardKey } from "./RoomBoardSelection";

/** What the board can do, handed to its keys, its command menu entries and its board menu. */
export interface BoardPowerProps {
  readonly surfaceRef: RefObject<HTMLDivElement | null>;
  /** The board, not the Plan, is on screen. */
  readonly onBoard: boolean;
  /** The viewer can only look: nothing that changes the board, or asks an agent, is offered. */
  readonly viewOnly?: boolean | undefined;
  /** Opens a new task to write in the Plan, while the Plan is on screen. */
  readonly onAddTaskInPlan?: (() => void) | undefined;
  readonly title: string;
  readonly board: RoomBoard;
  readonly people: BoardPeople;
  /** Others on the board now whom the viewer can follow. */
  readonly followable: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly onFollow: (person: string) => void;
  readonly zoom: number;
  readonly selection: ReadonlySet<string>;
  readonly onSelect: (refs: ReadonlySet<string>) => void;
  /** Selects a card alone and brings it into view. */
  readonly onShowCard: (ref: string) => void;
  /** Each absent where the viewer may not; a key passes `atPointer`, to add under the pointer. */
  readonly onAddTemplate?: (() => void) | undefined;
  /** Opens Recently deleted; absent where the board keeps no deleted cards. */
  readonly onRecentlyDeleted?: (() => void) | undefined;
  readonly onAddNote?: ((atPointer?: boolean) => void) | undefined;
  readonly onAddTask?: ((atPointer?: boolean) => void) | undefined;
  readonly onAddSection?: ((atPointer?: boolean) => void) | undefined;
  /** Absent where the board keeps no shapes or plain text. */
  readonly onAddShape?: ((shape: "rectangle" | "ellipse", atPointer?: boolean) => void) | undefined;
  readonly onAddText?: ((atPointer?: boolean) => void) | undefined;
  /** Adds a link card for an address, or opens the link field when there is none. */
  readonly onAddLink?: ((url: string | null) => void) | undefined;
  /** Adds the viewer's own agent box, or says how to bring their agent. */
  readonly onAddAgentBox?: (() => void) | undefined;
  readonly onLineTool?: (() => void) | undefined;
  /** Waits for a click to pin a comment. Absent where none can be added. */
  readonly onCommentTool?: (() => void) | undefined;
  readonly onSelectTool: () => void;
  readonly onFit: () => void;
  /** Frames the selected cards. */
  readonly onZoomToSelection: () => void;
  readonly onZoomBy: (factor: number) => void;
  readonly onPanBy: (dx: number, dy: number) => void;
  readonly onGroup?: (() => void) | undefined;
  /** Makes the selection's plain notes tasks; absent when it has none or the board cannot. */
  readonly onMakeTasks?: (() => void) | undefined;
  /** Lines the selection up or spaces it out. */
  readonly onArrange?: ((how: BoardArrangement) => void) | undefined;
  readonly onSelectAll?: (() => void) | undefined;
  readonly onUndo?: (() => void) | undefined;
  readonly onRedo?: (() => void) | undefined;
  readonly view: BoardViewMode;
  readonly onView?: ((view: BoardViewMode) => void) | undefined;
  /**
   * Picks which of the viewer's own agent boxes takes a draft, asking them when nothing says, then
   * runs `then` with its ref. False when they have none.
   */
  readonly chooseOwnBox: (then: (ref: string) => void) => boolean;
  /** Adds the viewer's own agent box and gives its ref, where they can; null when it could not. */
  readonly onAddOwnBox?: (() => string | null) | undefined;
  readonly onBringAgent?: (() => void) | undefined;
  /** Opens the viewer's meetings in Scribe, to add one to the board. */
  readonly onMeetings?: (() => void) | undefined;
  readonly onToggleChat?: (() => void) | undefined;
  /** Brings the first-run guide back; absent for someone it has no steps for. */
  readonly onShowGuide?: (() => void) | undefined;
}

const mac = () => typeof navigator !== "undefined" && isMacPlatform(navigator.platform);
const label = (key: BoardKey) => boardKeyLabel(key, mac());

// Keys a focused widget outside the board keeps: fields, menus, dialogs and the like.
const OWN_KEYS =
  'input, textarea, select, [contenteditable], [role="dialog"], [role="alertdialog"], [role="menu"], [role="menubar"], [role="listbox"], [role="combobox"], [role="grid"], [role="tree"], [role="textbox"]';

const HIGHLIGHT_MS = 1_600;

/** Rings a card for a moment, so the eye finds it after a jump. Drawn once, never animated. */
function flash(element: HTMLElement) {
  element.style.setProperty("outline", "3px solid var(--color-primary)");
  element.style.setProperty("outline-offset", "6px");
  window.setTimeout(() => {
    element.style.removeProperty("outline");
    element.style.removeProperty("outline-offset");
  }, HIGHLIGHT_MS);
}

/** Types `text` into a field React owns, as if a person had: its own change handler takes it. */
function typeInto(field: HTMLTextAreaElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(field, text);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.focus({ preventScroll: true });
  field.setSelectionRange(text.length, text.length);
}

/**
 * The board's power tools: FigJam's keys, the board's entries in the app's command menu, a
 * board menu with Export and the shortcuts, and the shortcuts sheet. Nothing here sends a prompt:
 * "Ask my agent" only puts the words in the viewer's own agent box for them to send.
 */
export function useBoardPower(props: BoardPowerProps): {
  readonly menu: ReactNode;
  readonly overlay: ReactNode;
  readonly panning: boolean;
} {
  const { surfaceRef } = props;
  const [sheetOpen, setSheetOpen] = useState(false);
  // What had focus when the shortcuts opened, which gets it back when they close.
  const sheetOpener = useRef<Element | null>(null);
  const openSheet = () => {
    sheetOpener.current = document.activeElement;
    setSheetOpen(true);
  };
  const sheetFinalFocus = () => {
    const opener = sheetOpener.current;
    if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
      return opener;
    }
    return props.onBoard ? surfaceRef.current : true;
  };
  const [hand, setHand] = useState(false);

  const itemOf = (ref: string) =>
    surfaceRef.current?.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(ref)}"]`) ??
    null;
  const showCard = (ref: string) => {
    props.onShowCard(ref);
    window.requestAnimationFrame(() => {
      const element = itemOf(ref);
      if (element !== null) flash(element);
      surfaceRef.current?.focus({ preventScroll: true });
    });
  };
  const drawnRects = (): Map<string, BoardRect> =>
    new Map(
      [...(surfaceRef.current?.querySelectorAll<HTMLElement>("[data-board-item]") ?? [])].map(
        (element) => [
          element.dataset.boardItem ?? "",
          {
            x: element.offsetLeft,
            y: element.offsetTop,
            width: element.offsetWidth,
            height: element.offsetHeight,
          },
        ],
      ),
    );
  // Cards in reading order, as Tab steps through them; comments' pins are not cards.
  const cardOrder = () =>
    boardReadingOrder(
      [...drawnRects()]
        .filter(([ref]) => {
          const element = itemOf(ref);
          return (
            element !== null &&
            !element.hasAttribute("data-board-pin") &&
            !element.hasAttribute("data-board-section")
          );
        })
        .map(([ref, rect]) => ({ ref, rect })),
    ).map(({ ref }) => ref);

  const askMyAgent = (text: string) => {
    const prompt = (ref: string) =>
      itemOf(ref)?.querySelector<HTMLTextAreaElement>(
        "textarea[data-box-prompt]:not([readonly])",
      ) ?? null;
    const fill = (ref: string) => {
      props.onShowCard(ref);
      window.requestAnimationFrame(() => {
        const field = prompt(ref);
        if (field !== null) typeInto(field, text);
        else {
          toastManager.add({
            type: "info",
            title: "That agent box is busy",
            description: "Wait for it to finish, or pick another box, then ask again.",
          });
        }
      });
    };
    if (props.chooseOwnBox(fill)) return;
    const added = props.onAddOwnBox?.() ?? null;
    if (added !== null) return fill(added);
    if (props.onBringAgent !== undefined) {
      props.onBringAgent();
      return;
    }
    toastManager.add({
      type: "info",
      title: "You have no agent box on this board",
      description: "Add your agent to the board first, then ask it here.",
    });
  };

  const copyText = (text: string, what: string) =>
    void writeTextToClipboard(text).then(
      () => toastManager.add({ type: "success", title: `Copied ${what}` }),
      () =>
        toastManager.add({
          type: "error",
          title: "Could not copy",
          description: "Your browser did not allow it.",
        }),
    );
  const hasPngSelection =
    props.onBoard &&
    props.board.notes.some(
      (note) => note.kind !== "comment" && props.selection.has(roomBoardNoteRef(note.id)),
    );
  const downloadPng = (selection?: ReadonlySet<string>) =>
    void boardPng(props.board, drawnRects(), selection).then((blob) => {
      if (blob === null) {
        toastManager.add({
          type: "info",
          title:
            selection === undefined ? "Nothing on the board to save yet" : "Select cards to save",
        });
        return;
      }
      saveBoardFile(
        blob,
        boardExportFileName(props.title, selection === undefined ? "" : "selection", "png"),
      );
    });
  const exports = {
    copyBoard: () =>
      copyText(boardMarkdown(props.board, props.title, props.people), "the board as Markdown"),
    downloadBoard: () =>
      saveBoardFile(
        new Blob([boardMarkdown(props.board, props.title, props.people)], {
          type: "text/markdown",
        }),
        boardExportFileName(props.title, "", "md"),
      ),
    copyPlan: () =>
      copyText(boardPlanMarkdown(props.board, props.title, props.people), "the Plan as Markdown"),
    downloadPlan: () =>
      saveBoardFile(
        new Blob([boardPlanMarkdown(props.board, props.title, props.people)], {
          type: "text/markdown",
        }),
        boardExportFileName(props.title, "plan", "md"),
      ),
    downloadPng: () => downloadPng(),
    downloadSelectionPng: () => downloadPng(props.selection),
  };

  // Rename, Share and the invite link live in the header the host gives the board.
  const headerControl = (selector: string) =>
    surfaceRef.current?.parentElement?.querySelector<HTMLElement>(selector) ?? null;

  const icon = (Icon: typeof StickyNoteIcon) => <Icon className="size-4 text-icon-muted" />;
  const has = <T,>(value: T | undefined, command: (value: T) => BoardCommand) =>
    value === undefined ? [] : [command(value)];

  useBoardPalette(() => {
    const onBoard = props.onBoard;
    const looks = props.viewOnly === true;
    // From the Plan, a note goes on the board, which shows first; a task is added in the Plan.
    const onTheBoard = (run: () => void) =>
      onBoard
        ? run
        : () => {
            props.onView?.("board");
            window.requestAnimationFrame(() => window.requestAnimationFrame(run));
          };
    const commands: Array<BoardCommand> = [
      ...(!onBoard && !looks
        ? [
            ...has(props.onAddNote, (run) => ({
              id: "add-note",
              title: "Add note",
              keywords: ["sticky"],
              description: "On the board",
              icon: icon(StickyNoteIcon),
              run: onTheBoard(run),
            })),
            ...has(props.onAddTaskInPlan ?? props.onAddTask, (run) => ({
              id: "add-task",
              title: "Add task",
              keywords: ["todo"],
              icon: icon(ListTodoIcon),
              run: props.onAddTaskInPlan ?? onTheBoard(run),
            })),
          ]
        : []),
      ...has(props.onAddTemplate, (run) => ({
        id: "add-template",
        title: "Add from template…",
        keywords: ["layout", "workshop"],
        icon: icon(LayoutGridIcon),
        run,
      })),
      ...has(props.onRecentlyDeleted, (run) => ({
        id: "recently-deleted",
        title: "Recently deleted…",
        keywords: ["restore", "undelete", "bring back", "trash", "deleted cards", "recover"],
        icon: icon(ArchiveRestoreIcon),
        run,
      })),
      ...(onBoard
        ? [
            ...has(props.onAddNote, (run) => ({
              id: "add-note",
              title: "Add note",
              keywords: ["sticky"],
              shortcut: "N",
              icon: icon(StickyNoteIcon),
              run,
            })),
            ...has(props.onAddTask, (run) => ({
              id: "add-task",
              title: "Add task",
              keywords: ["todo"],
              shortcut: "T",
              icon: icon(ListTodoIcon),
              run,
            })),
            ...has(props.onAddSection, (run) => ({
              id: "add-section",
              title: "Add section",
              keywords: ["frame", "group"],
              shortcut: "S",
              icon: icon(SquareDashedIcon),
              run,
            })),
            ...has(props.onAddLink, (add) => ({
              id: "add-link",
              title: "Add link…",
              keywords: ["url", "embed", "paste"],
              icon: icon(LinkIcon),
              run: () => add(null),
            })),
            ...has(props.onAddAgentBox, (run) => ({
              id: "add-agent-box",
              title: "Add my agent box",
              keywords: ["thread", "agent", "bot"],
              icon: icon(BotIcon),
              run,
            })),
            ...has(props.onMeetings, (run) => ({
              id: "meetings",
              title: "Meetings",
              keywords: ["scribe", "call", "notes", "import", "decisions"],
              description: "Add decisions and tasks from a meeting in Scribe",
              icon: icon(MicIcon),
              run,
            })),
            ...has(props.onLineTool, (run) => ({
              id: "line-tool",
              title: "Draw a line",
              keywords: ["connect", "arrow"],
              shortcut: "L",
              icon: icon(SplineIcon),
              run,
            })),
            {
              id: "zoom-fit",
              title: "Zoom to fit",
              keywords: ["fit", "everything"],
              shortcut: label({ key: "1", shift: true }),
              icon: icon(ScanIcon),
              run: props.onFit,
            },
            ...(props.selection.size > 0
              ? [
                  {
                    id: "zoom-selection",
                    title: "Zoom to selection",
                    keywords: ["fit", "selected", "focus"],
                    shortcut: label({ key: "2", shift: true }),
                    icon: icon(ScanSearchIcon),
                    run: props.onZoomToSelection,
                  },
                ]
              : []),
            {
              id: "zoom-100",
              title: "Zoom to 100%",
              keywords: ["actual size", "reset zoom"],
              shortcut: label({ key: "0", shift: true }),
              icon: icon(ZoomInIcon),
              run: () => props.onZoomBy(1 / props.zoom),
            },
            {
              id: "zoom-in",
              title: "Zoom in",
              shortcut: label({ key: "+", mod: true }),
              icon: icon(ZoomInIcon),
              run: () => props.onZoomBy(1.2),
            },
            {
              id: "zoom-out",
              title: "Zoom out",
              shortcut: label({ key: "-", mod: true }),
              icon: icon(ZoomOutIcon),
              run: () => props.onZoomBy(1 / 1.2),
            },
            ...has(props.onSelectAll, (run) => ({
              id: "select-all",
              title: "Select all",
              shortcut: label({ key: "A", mod: true }),
              icon: icon(MousePointer2Icon),
              run,
            })),
            ...boardArrangementsFor(props.onArrange === undefined ? 0 : props.selection.size).map(
              ({ how, label, icon: Icon, key }): BoardCommand => ({
                id: `arrange-${how}`,
                title: label,
                keywords: ["align", "distribute", "space", "line up", "even"],
                ...(key === undefined ? {} : { shortcut: boardArrangeKeyLabel(key) }),
                icon: <Icon className="size-4 text-icon-muted" />,
                run: () => props.onArrange?.(how),
              }),
            ),
            ...(props.selection.size > 0
              ? has(props.onGroup, (run) => ({
                  id: "group",
                  title: "Group selection in a section",
                  shortcut: label({ key: "G", mod: true }),
                  icon: icon(FrameIcon),
                  run,
                }))
              : []),
            ...has(props.onMakeTasks, (run) => ({
              id: "make-tasks",
              title: "Make tasks",
              keywords: ["task", "to do", "plan", "turn into"],
              icon: icon(ListTodoIcon),
              run,
            })),
          ]
        : []),
      ...(props.onView === undefined
        ? []
        : (["board", "plan", "list", "code"] as const)
            .filter((view) => view !== props.view)
            .map((view): BoardCommand => ({
              id: `view-${view}`,
              title:
                view === "board"
                  ? "Show the board"
                  : view === "plan"
                    ? "Show the Plan"
                    : view === "list"
                      ? "Show the list"
                      : "Show Chats",
              keywords:
                view === "code"
                  ? ["view", "switch", "chats", "code", "agents", "conversations"]
                  : ["view", "switch", view === "plan" ? "kanban" : view],
              icon: icon(
                view === "board"
                  ? LayoutGridIcon
                  : view === "code"
                    ? BotMessageSquareIcon
                    : ListTodoIcon,
              ),
              run: () => props.onView?.(view),
            }))),
      ...has(props.onUndo, (run) => ({
        id: "undo",
        title: "Undo",
        shortcut: label({ key: "Z", mod: true }),
        icon: icon(Undo2Icon),
        run,
      })),
      ...has(props.onRedo, (run) => ({
        id: "redo",
        title: "Redo",
        shortcut: label({ key: "Z", mod: true, shift: true }),
        icon: icon(Redo2Icon),
        run,
      })),
      ...(headerControl("[data-cloud-board-invite]") === null
        ? []
        : [
            {
              id: "copy-invite",
              title: "Copy invite link",
              keywords: ["share", "invite"],
              icon: icon(UserPlusIcon),
              run: () => headerControl("[data-cloud-board-invite]")?.click(),
            },
          ]),
      ...(headerControl("[data-board-share], [data-cloud-board-people]") === null
        ? []
        : [
            {
              id: "share",
              title: "Share…",
              keywords: ["invite", "people"],
              icon: icon(UsersIcon),
              run: () => headerControl("[data-board-share], [data-cloud-board-people]")?.click(),
            },
          ]),
      ...(headerControl("[data-board-title]") === null
        ? []
        : [
            {
              id: "rename",
              title: "Rename board",
              keywords: ["title", "name"],
              icon: icon(PencilIcon),
              run: () => headerControl("[data-board-title]")?.click(),
            },
          ]),
      ...has(props.onToggleChat, (run) => ({
        id: "toggle-chat",
        title: "Show or hide the side chat",
        keywords: ["conversation", "panel", "thread"],
        icon: icon(MessagesSquareIcon),
        run,
      })),
      ...has(looks ? undefined : props.onBringAgent, (run) => ({
        id: "bring-agent",
        title: "Bring my agent",
        keywords: ["connect", "machine"],
        icon: icon(BotIcon),
        run,
      })),
      ...(looks
        ? []
        : [
            {
              id: "ask-agent",
              title: "Ask my agent…",
              keywords: ["prompt", "question"],
              icon: icon(SparklesIcon),
              run: () => askMyAgent(""),
            },
          ]),
      {
        id: "export-copy",
        title: "Copy board as Markdown",
        keywords: ["export"],
        icon: icon(ClipboardCopyIcon),
        run: exports.copyBoard,
      },
      {
        id: "export-download",
        title: "Download board as Markdown",
        keywords: ["export", "file"],
        icon: icon(FileDownIcon),
        run: exports.downloadBoard,
      },
      {
        id: "export-plan",
        title: "Copy Plan as Markdown",
        keywords: ["export", "tasks"],
        icon: icon(ClipboardCopyIcon),
        run: exports.copyPlan,
      },
      {
        id: "export-plan-download",
        title: "Download Plan as Markdown",
        keywords: ["export", "tasks", "file"],
        icon: icon(FileDownIcon),
        run: exports.downloadPlan,
      },
      {
        id: "export-png",
        title: "Download board as PNG",
        keywords: ["export", "image", "picture"],
        icon: icon(ImageDownIcon),
        run: exports.downloadPng,
      },
      ...(hasPngSelection
        ? [
            {
              id: "export-selection-png",
              title: "Download selection as PNG",
              keywords: ["export", "image", "picture"],
              icon: icon(ImageDownIcon),
              run: exports.downloadSelectionPng,
            },
          ]
        : []),
      ...has(props.onShowGuide, (run) => ({
        id: "getting-started",
        title: "Getting started",
        keywords: ["guide", "help", "first steps", "tour"],
        icon: icon(ListChecksIcon),
        run,
      })),
      {
        id: "shortcuts",
        title: "Keyboard shortcuts",
        keywords: ["keys", "help"],
        shortcut: "?",
        icon: icon(KeyboardIcon),
        run: openSheet,
      },
    ];
    const artifactName = roomArtifactNamer(props.board);
    const finds: Array<BoardCommand> = [
      ...props.board.notes
        .filter((note) => note.kind !== "comment")
        .map((note): BoardCommand => ({
          id: `card:${note.id}`,
          title: boardCardLabel(note, artifactName(note, "")),
          keywords: [note.text, ...(note.url === undefined ? [] : [note.url])],
          description: `${boardCardKindName(note)} on this board`,
          icon: icon(SearchIcon),
          run: () => {
            props.onView?.("board");
            showCard(boardEditKey({ kind: "note", id: note.id }));
          },
        })),
      ...props.followable.map((person): BoardCommand => ({
        id: `follow:${person.id}`,
        title: `Follow ${person.name}`,
        keywords: [person.name, "cursor", "jump to"],
        description: "Go where they are looking, and follow as they move",
        icon: icon(UsersIcon),
        run: () => {
          props.onView?.("board");
          props.onFollow(person.id);
        },
      })),
    ];
    return {
      commands,
      finds,
      typed: (query) => {
        if (looks) return [];
        const url = boardUrlIn(query);
        const addLink = props.onAddLink;
        if (url !== null) {
          return addLink === undefined || !onBoard
            ? []
            : [
                {
                  id: "add-link-url",
                  title: `Add link: ${url}`,
                  keywords: [query],
                  icon: icon(LinkIcon),
                  run: () => addLink(url),
                },
              ];
        }
        const asked = boardAskQuery(query);
        return asked === ""
          ? []
          : [
              {
                id: "ask-agent-typed",
                title: `Ask my agent: ${asked}`,
                keywords: [query],
                description: "Puts it in your agent box to send",
                secondary: true,
                icon: icon(SparklesIcon),
                run: () => askMyAgent(asked),
              },
            ];
      },
    };
  });

  // Space held, or the hand tool, moves around the board with a drag from anywhere on it. The
  // middle button does at any time, as in other canvas apps.
  const [spaceHeld, setSpaceHeld] = useState(false);
  const panning = hand || spaceHeld;
  const panBy = useStableCallback(props.onPanBy);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes pan gestures before cards and the board, after pinch has seen a touch
  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;
    const rest = () => {
      if (panning) surface.style.cursor = "grab";
      else surface.style.removeProperty("cursor");
    };
    rest();
    let last: { x: number; y: number } | null = null;
    const pans = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !surface.contains(event.target)) return false;
      // A middle click on a link still opens it in a new tab.
      if (event.button === 1) return event.target.closest("a[href]") === null;
      return panning && event.button === 0 && boardPressKind(event.target) !== "text";
    };
    const down = (event: PointerEvent) => {
      if (!pans(event)) return;
      event.stopPropagation();
      event.preventDefault();
      last = { x: event.clientX, y: event.clientY };
      surface.style.cursor = "grabbing";
    };
    // The browser's own middle-button scrolling starts on mousedown, not pointerdown.
    const mouseDown = (event: MouseEvent) => {
      if (event.button === 1 && pans(event)) event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      if (last === null) return;
      panBy(event.clientX - last.x, event.clientY - last.y);
      last = { x: event.clientX, y: event.clientY };
    };
    const up = () => {
      if (last === null) return;
      last = null;
      rest();
    };
    const downFromWindow = (event: PointerEvent) => {
      if (event.pointerType !== "touch") down(event);
    };
    const downFromSurface = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      if (event.cancelBubble) up();
      else down(event);
    };
    window.addEventListener("pointerdown", downFromWindow, true);
    surface.addEventListener("pointerdown", downFromSurface, true);
    window.addEventListener("mousedown", mouseDown, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      surface.style.removeProperty("cursor");
      window.removeEventListener("pointerdown", downFromWindow, true);
      surface.removeEventListener("pointerdown", downFromSurface, true);
      window.removeEventListener("mousedown", mouseDown, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [panning, surfaceRef, panBy]);

  const onKey = useStableCallback((event: KeyboardEvent) => {
    const surface = surfaceRef.current;
    if (event.defaultPrevented || surface === null) return;
    if (surface.getClientRects().length === 0) return;
    const target = event.target;
    // In the Plan and the List only "?" is the board's: they take their own keys.
    if (!props.onBoard) {
      const typing = target instanceof Element && target.closest(OWN_KEYS) !== null;
      if (boardKeyAction(event) !== "shortcuts" || typing) return;
      event.preventDefault();
      openSheet();
      return;
    }
    const onSurface = target === surface;
    const inside = target instanceof Node && surface.contains(target);
    const root = surface.parentElement;
    // The board's keys act from the board, its own chrome, or nowhere in particular; never while
    // typing, in a menu or dialog, or once a key has put the caret in a card.
    const fromBoard =
      onSurface ||
      target === document.body ||
      (target instanceof Element &&
        (inside || root?.contains(target) === true) &&
        isBoardKey(target) &&
        boardPressKind(target) !== "text" &&
        target.closest(OWN_KEYS) === null &&
        (target.closest('[role="application"]') ?? surface) === surface);
    if (!fromBoard || !isBoardKey(document.activeElement)) return;
    if (event.key === " " && !event.repeat && (onSurface || target === document.body)) {
      event.preventDefault();
      setSpaceHeld(true);
      return;
    }
    if (event.key === "Escape" && hand) {
      setHand(false);
      return;
    }
    const action = boardKeyAction(event);
    if (action === null) return;
    // Held down, a letter would add a card for each repeat.
    if (event.repeat && !action.startsWith("zoom")) return;
    const run = (go: ((atPointer?: boolean) => void) | undefined) => {
      if (go === undefined) return;
      event.preventDefault();
      go(true);
    };
    switch (action) {
      case "note":
        return run(props.onAddNote);
      case "task":
        return run(props.onAddTask);
      case "section":
        return run(props.onAddSection);
      case "rectangle":
      case "ellipse": {
        const add = props.onAddShape;
        return run(add === undefined ? undefined : (atPointer) => add(action, atPointer));
      }
      case "text":
        return run(props.onAddText);
      case "line":
        return run(props.onLineTool);
      case "link":
        return run(props.onAddLink === undefined ? undefined : () => props.onAddLink?.(null));
      case "comment":
        return run(props.onCommentTool);
      case "agent":
        return run(props.onAddAgentBox);
      case "select":
        return run(() => {
          setHand(false);
          props.onSelectTool();
        });
      case "hand":
        return run(() => setHand((on) => !on));
      case "fit":
        return run(props.onFit);
      case "zoom-selection":
        return run(props.selection.size > 0 ? props.onZoomToSelection : undefined);
      case "zoom-100":
        return run(() => props.onZoomBy(1 / props.zoom));
      case "zoom-in":
        return run(() => props.onZoomBy(1.2));
      case "zoom-out":
        return run(() => props.onZoomBy(1 / 1.2));
      case "group":
        return run(props.selection.size > 0 ? props.onGroup : undefined);
      case "shortcuts":
        return run(openSheet);
      case "find":
        return run(() => openCommandPalette());
      case "next-card":
      case "previous-card": {
        // Tab steps through cards only from the board with a card selected; else it moves focus.
        if (!onSurface || props.selection.size === 0) return;
        const next = boardNextCard(cardOrder(), props.selection, action === "next-card" ? 1 : -1);
        return run(next === null ? undefined : () => showCard(next));
      }
    }
  });
  const onKeyUp = useStableCallback((event: KeyboardEvent) => {
    if (event.key === " ") setSpaceHeld(false);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the board's keys also act while focus rests on its chrome or the page, which only the window hears
  useEffect(() => {
    const blur = () => setSpaceHeld(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", blur);
    };
  }, [onKey, onKeyUp]);

  const menu = (
    <Menu>
      <MenuTrigger
        render={
          <Button size="icon-sm" variant="ghost" aria-label={`Board menu for ${props.title}`} />
        }
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {props.onAddTemplate === undefined ? null : (
          <MenuItem onClick={props.onAddTemplate}>
            <LayoutGridIcon />
            Add from template…
          </MenuItem>
        )}
        {props.onRecentlyDeleted === undefined ? null : (
          <MenuItem onClick={props.onRecentlyDeleted} data-board-recently-deleted-open>
            <ArchiveRestoreIcon />
            Recently deleted…
          </MenuItem>
        )}
        {props.onAddTemplate === undefined && props.onRecentlyDeleted === undefined ? null : (
          <MenuSeparator />
        )}
        <MenuGroup>
          <MenuGroupLabel>Export</MenuGroupLabel>
          <MenuItem onClick={exports.copyBoard}>
            <ClipboardCopyIcon />
            Copy board as Markdown
          </MenuItem>
          <MenuItem onClick={exports.downloadBoard}>
            <DownloadIcon />
            Download board as Markdown
          </MenuItem>
          <MenuItem onClick={exports.copyPlan}>
            <ClipboardCopyIcon />
            Copy Plan as Markdown
          </MenuItem>
          <MenuItem onClick={exports.downloadPlan}>
            <DownloadIcon />
            Download Plan as Markdown
          </MenuItem>
          <MenuItem onClick={exports.downloadPng}>
            <ImageDownIcon />
            Download board as PNG
          </MenuItem>
          <MenuItem disabled={!hasPngSelection} onClick={exports.downloadSelectionPng}>
            <ImageDownIcon />
            Download selection as PNG
          </MenuItem>
        </MenuGroup>
        <MenuSeparator />
        {props.onShowGuide === undefined ? null : (
          <MenuItem onClick={props.onShowGuide}>
            <ListChecksIcon />
            Getting started
          </MenuItem>
        )}
        <MenuItem onClick={() => openCommandPalette()}>
          <CommandIcon />
          Command menu
          <MenuShortcut>{label({ key: "K", mod: true })}</MenuShortcut>
        </MenuItem>
        <MenuItem onClick={openSheet}>
          <KeyboardIcon />
          Keyboard shortcuts
          <MenuShortcut>?</MenuShortcut>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );

  const overlay = (
    <>
      {hand ? (
        <div className="pointer-events-none absolute top-15 left-1/2 z-30 -translate-x-1/2">
          <BoardFloat className="gap-2 px-3 py-1.5 text-xs text-muted-foreground" role="status">
            <HandIcon className="size-3.5" aria-hidden />
            Hand tool: drag to move around. V or Esc to stop.
          </BoardFloat>
        </div>
      ) : null}
      <BoardShortcutsSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        finalFocus={sheetFinalFocus}
      />
    </>
  );
  return { menu, overlay, panning };
}

/** Every key the board takes, grouped, with a search. */
function BoardShortcutsSheet({
  open,
  onOpenChange,
  finalFocus,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly finalFocus: () => HTMLElement | boolean | null;
}) {
  const [query, setQuery] = useState("");
  const groups = boardShortcutsMatching(BOARD_SHORTCUTS, query, mac());
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
    >
      <DialogPopup className="sm:max-w-lg" finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Keys work whenever you are not typing.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <Input
            size="sm"
            autoFocus
            aria-label="Search shortcuts"
            placeholder="Search shortcuts"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">No shortcut matches that.</p>
          ) : (
            groups.map((group) => (
              <section key={group.title} aria-label={group.title}>
                <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{group.title}</h3>
                <ul className="flex flex-col gap-1">
                  {group.shortcuts.map((shortcut) => (
                    <li
                      key={shortcut.label}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span>{shortcut.label}</span>
                      <KbdGroup alwaysShow>
                        {shortcut.keys.map((key) => (
                          <Kbd key={label(key)} alwaysShow>
                            {label(key)}
                          </Kbd>
                        ))}
                      </KbdGroup>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
