/** What a key pressed on the board does, for the keys the board takes as FigJam does. */
type BoardKeyAction =
  | "note"
  | "task"
  | "line"
  | "section"
  | "link"
  | "comment"
  | "agent"
  | "rectangle"
  | "ellipse"
  | "text"
  | "select"
  | "hand"
  | "fit"
  | "zoom-selection"
  | "zoom-100"
  | "zoom-in"
  | "zoom-out"
  | "group"
  | "find"
  | "next-card"
  | "previous-card"
  | "shortcuts";

interface BoardKeyEvent {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

const LETTERS: Readonly<Record<string, BoardKeyAction>> = {
  n: "note",
  t: "task",
  l: "line",
  s: "section",
  k: "link",
  c: "comment",
  a: "agent",
  r: "rectangle",
  o: "ellipse",
  v: "select",
  h: "hand",
};

/**
 * The board's own key for an event, or null. Shift with 1, 2 or 0 goes by the key's place, as a
 * layout can put anything on them; letters go by what the key types.
 */
export function boardKeyAction(event: BoardKeyEvent): BoardKeyAction | null {
  if (event.altKey) return null;
  if (event.ctrlKey || event.metaKey) {
    if (event.key === "=" || event.key === "+") return "zoom-in";
    if (event.key === "-" && !event.shiftKey) return "zoom-out";
    if (event.code === "KeyG" && !event.shiftKey) return "group";
    if (event.code === "KeyF" && !event.shiftKey) return "find";
    return null;
  }
  if (event.key === "Tab") return event.shiftKey ? "previous-card" : "next-card";
  if (event.key === "?") return "shortcuts";
  if (event.shiftKey) {
    // T is a task, so text is Shift+T.
    if (event.key.toLowerCase() === "t") return "text";
    if (event.code === "Digit1") return "fit";
    if (event.code === "Digit2") return "zoom-selection";
    if (event.code === "Digit0") return "zoom-100";
    return null;
  }
  return LETTERS[event.key.toLowerCase()] ?? null;
}

/** A key as the shortcuts sheet and menus show it: `mod` is Cmd on a Mac and Ctrl elsewhere; `ctrl` is Ctrl everywhere. */
export interface BoardKey {
  readonly key: string;
  readonly mod?: boolean;
  readonly ctrl?: boolean;
  readonly shift?: boolean;
  readonly alt?: boolean;
}

export function boardKeyLabel(shortcut: BoardKey, mac: boolean): string {
  if (mac) {
    return `${shortcut.ctrl === true ? "⌃" : ""}${shortcut.alt === true ? "⌥" : ""}${shortcut.shift === true ? "⇧" : ""}${shortcut.mod === true ? "⌘" : ""}${shortcut.key}`;
  }
  return [
    ...(shortcut.mod === true || shortcut.ctrl === true ? ["Ctrl"] : []),
    ...(shortcut.alt === true ? ["Alt"] : []),
    ...(shortcut.shift === true ? ["Shift"] : []),
    shortcut.key,
  ].join("+");
}

interface BoardShortcut {
  readonly label: string;
  /** Each way to press it; most have one. */
  readonly keys: ReadonlyArray<BoardKey>;
}

interface BoardShortcutGroup {
  readonly title: string;
  readonly shortcuts: ReadonlyArray<BoardShortcut>;
}

/** Every key the board takes, as its shortcuts sheet lists them. */
export const BOARD_SHORTCUTS: ReadonlyArray<BoardShortcutGroup> = [
  {
    title: "Add and tools",
    shortcuts: [
      { label: "Note", keys: [{ key: "N" }] },
      { label: "Task", keys: [{ key: "T" }] },
      { label: "Section", keys: [{ key: "S" }] },
      { label: "Rectangle", keys: [{ key: "R" }] },
      { label: "Ellipse", keys: [{ key: "O" }] },
      { label: "Text", keys: [{ key: "T", shift: true }] },
      { label: "Line tool", keys: [{ key: "L" }] },
      { label: "Link", keys: [{ key: "K" }] },
      { label: "Comment", keys: [{ key: "C" }] },
      { label: "Agent box", keys: [{ key: "A" }] },
      { label: "Select and move", keys: [{ key: "V" }] },
      { label: "Hand tool: drag to move around", keys: [{ key: "H" }] },
      { label: "Move around while held", keys: [{ key: "Space" }] },
      { label: "Move around by dragging", keys: [{ key: "Middle mouse button" }] },
      { label: "Add the next note beside this one", keys: [{ key: "Enter", mod: true }] },
    ],
  },
  {
    title: "View",
    shortcuts: [
      { label: "Fit everything", keys: [{ key: "1", shift: true }] },
      { label: "Zoom to the selection", keys: [{ key: "2", shift: true }] },
      { label: "Zoom to 100%", keys: [{ key: "0", shift: true }] },
      { label: "Zoom in", keys: [{ key: "+", mod: true }] },
      { label: "Zoom out", keys: [{ key: "-", mod: true }] },
    ],
  },
  {
    title: "Cards",
    shortcuts: [
      { label: "Edit the selected card", keys: [{ key: "Enter" }] },
      { label: "Next card, previous card", keys: [{ key: "Tab" }, { key: "Tab", shift: true }] },
      { label: "Select all", keys: [{ key: "A", mod: true }] },
      {
        label: "Add a card to the selection, or take it out",
        keys: [
          { key: "Click", shift: true },
          { key: "Click", mod: true },
        ],
      },
      {
        label: "Copy, paste at the pointer",
        keys: [
          { key: "C", mod: true },
          { key: "V", mod: true },
        ],
      },
      { label: "Duplicate", keys: [{ key: "D", mod: true }] },
      { label: "Duplicate while dragging", keys: [{ key: "Drag", alt: true }] },
      { label: "Group in a section", keys: [{ key: "G", mod: true }] },
      { label: "Align right", keys: [{ key: "D", alt: true }] },
      { label: "Align top", keys: [{ key: "W", alt: true }] },
      { label: "Align bottom", keys: [{ key: "S", alt: true }] },
      { label: "Align horizontal centres", keys: [{ key: "H", alt: true }] },
      { label: "Distribute horizontally", keys: [{ key: "H", alt: true, shift: true }] },
      { label: "Distribute vertically", keys: [{ key: "V", alt: true, shift: true }] },
      {
        label: "Move a little, move more",
        keys: [{ key: "Arrows" }, { key: "Arrows", shift: true }],
      },
      { label: "Drag without snapping: hold while dragging", keys: [{ key: "Drag", mod: true }] },
      { label: "Delete", keys: [{ key: "Delete" }, { key: "Backspace" }] },
      {
        label: "Undo, redo",
        keys: [
          { key: "Z", mod: true },
          { key: "Z", mod: true, shift: true },
          { key: "Y", ctrl: true },
        ],
      },
      { label: "Stop: leave text, drop the tool or the selection", keys: [{ key: "Esc" }] },
    ],
  },
  {
    title: "Plan and List",
    shortcuts: [
      { label: "New task", keys: [{ key: "N" }] },
      { label: "Select every task shown", keys: [{ key: "A", mod: true }] },
      { label: "Delete the selected tasks", keys: [{ key: "Delete" }, { key: "Backspace" }] },
      { label: "Clear the selection", keys: [{ key: "Esc" }] },
    ],
  },
  {
    title: "Menus and agents",
    shortcuts: [
      { label: "Command menu", keys: [{ key: "K", mod: true }] },
      { label: "Find a card", keys: [{ key: "F", mod: true }] },
      { label: "Card menu", keys: [{ key: "F10", shift: true }, { key: "Menu" }] },
      { label: "Ask an agent about the selection", keys: [{ key: "A", alt: true }] },
      { label: "Agents on this board", keys: [{ key: "G", alt: true }] },
      { label: "Vote for the selection", keys: [{ key: "V", alt: true }] },
      { label: "This list", keys: [{ key: "?" }] },
    ],
  },
];

/** The sheet's groups with only the shortcuts whose words or keys hold every word of `query`. */
export function boardShortcutsMatching(
  groups: ReadonlyArray<BoardShortcutGroup>,
  query: string,
  mac: boolean,
): ReadonlyArray<BoardShortcutGroup> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups.flatMap((group) => {
    const shortcuts = group.shortcuts.filter((shortcut) => {
      const keys = shortcut.keys.map((key) =>
        [
          boardKeyLabel(key, mac),
          ...(key.mod === true ? [mac ? "cmd command" : "ctrl control"] : []),
          ...(key.ctrl === true ? ["ctrl control"] : []),
          ...(key.alt === true ? [mac ? "option alt" : "alt"] : []),
          ...(key.shift === true ? ["shift"] : []),
        ].join(" "),
      );
      const text = `${group.title} ${shortcut.label} ${keys.join(" ")}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    return shortcuts.length === 0 ? [] : [{ ...group, shortcuts }];
  });
}
