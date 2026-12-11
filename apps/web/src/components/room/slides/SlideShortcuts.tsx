import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { Kbd, KbdGroup } from "../../ui/kbd";

const GROUPS: ReadonlyArray<{
  readonly title: string;
  readonly keys: ReadonlyArray<readonly [string, ReadonlyArray<string>]>;
}> = [
  {
    title: "Select",
    keys: [
      ["From one selected thing to the next", ["Tab", "Shift+Tab"]],
      ["Select everything", ["Ctrl+A"]],
      ["Add to the selection", ["Shift+click"]],
      ["Edit text, or go into a group", ["Enter", "Double-click"]],
      ["Stop editing, leave a group, clear", ["Esc"]],
    ],
  },
  {
    title: "Change",
    keys: [
      ["Move a little, or further", ["Arrows", "Shift+arrows"]],
      ["Copy, cut, paste", ["Ctrl+C", "Ctrl+X", "Ctrl+V"]],
      ["Paste text only", ["Ctrl+Shift+V"]],
      ["Copy style, paste style", ["Ctrl+Alt+C", "Ctrl+Alt+V"]],
      ["Duplicate", ["Ctrl+D", "Alt+drag"]],
      ["Delete", ["Delete"]],
      ["Undo, redo", ["Ctrl+Z", "Ctrl+Shift+Z"]],
      ["Group, ungroup", ["Ctrl+G", "Ctrl+Shift+G"]],
      ["Ask an agent about it", ["A"]],
      ["Lock, hide", ["Ctrl+Shift+L", "Ctrl+Shift+H"]],
      ["Bring forward, send backward", ["Ctrl+]", "Ctrl+["]],
      ["Bring to front, send to back", ["Ctrl+Shift+]", "Ctrl+Shift+["]],
    ],
  },
  {
    title: "Text",
    keys: [
      ["Bold, italic, underline", ["Ctrl+B", "Ctrl+I", "Ctrl+U"]],
      ["Strikethrough", ["Ctrl+Shift+X"]],
      ["Link", ["Ctrl+K"]],
      ["List item a step in, or out", ["Tab", "Shift+Tab"]],
      ["End a list, on an empty item", ["Enter"]],
    ],
  },
  {
    title: "Line up",
    keys: [
      ["Left, centre, right", ["Alt+A", "Alt+H", "Alt+D"]],
      ["Top, middle, bottom", ["Alt+W", "Alt+V", "Alt+S"]],
      ["Drag along one line, keep a shape", ["Shift+drag"]],
      ["Resize from the middle", ["Alt+drag"]],
      ["Move without snapping", ["Ctrl+drag"]],
      ["Resize, or drop a line's end, without snapping", ["Ctrl+drag"]],
      ["Turn by 15° steps, with the handle above", ["Shift+drag"]],
    ],
  },
  {
    title: "Slides, on the left or in All slides",
    keys: [
      ["Pick several, or a run", ["Ctrl+click", "Shift+click"]],
      ["Pick every slide", ["Ctrl+A"]],
      ["Copy, cut, paste after the open slide", ["Ctrl+C", "Ctrl+X", "Ctrl+V"]],
      ["Duplicate, delete", ["Ctrl+D", "Delete"]],
      ["All slides", ["G"]],
    ],
  },
  {
    title: "View",
    keys: [
      ["Zoom in, zoom out", ["Ctrl+=", "Ctrl+-"]],
      ["Zoom to fit, actual size", ["Shift+1", "Shift+0"]],
      ["Zoom with the wheel", ["Ctrl+scroll"]],
      ["Move around", ["Space+drag", "Scroll"]],
      ["Comment on a spot", ["C"]],
      ["Rulers and guides", ["Shift+R"]],
      ["Grid to snap to", ["Ctrl+'"]],
      ["These shortcuts", ["?"]],
    ],
  },
];

export function SlideShortcuts({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>On a Mac, use Cmd for Ctrl and Option for Alt.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {GROUPS.map((group) => (
              <section key={group.title} className="flex flex-col gap-2">
                <h3 className="text-xs font-medium text-faint">{group.title}</h3>
                <dl className="flex flex-col">
                  {group.keys.map(([what, keys]) => (
                    <div
                      key={what}
                      className="flex min-h-7 items-center justify-between gap-3 border-t border-board-hairline py-1 text-ui-sm first:border-t-0"
                    >
                      <dt className="min-w-0 text-pretty text-muted-foreground">{what}</dt>
                      <dd className="shrink-0">
                        <KbdGroup alwaysShow>
                          {keys.map((key) => (
                            <Kbd key={key} alwaysShow>
                              {key}
                            </Kbd>
                          ))}
                        </KbdGroup>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
