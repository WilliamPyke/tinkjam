import { BotIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import type { BoardAskTarget } from "../boardAsk.logic";
import { type SlideAskAbout, slideAgentChangeText, slideAskParts } from "./slideAsk.logic";
import { slideLayersOf } from "./slideEdit.logic";
import { Tip } from "./SlideFields";
import { slideElementsChanged } from "./slideMerge.logic";
import { SLIDE_FLOAT } from "./SlideTool";

const sectionChildren = (body: string): ReadonlyArray<string> => {
  const section = new DOMParser()
    .parseFromString(body, "text/html")
    .querySelector("body > section");
  return section === null ? [] : Array.from(section.children, (child) => child.outerHTML);
};

/** The parts of a slide an agent's reply added or changed, by the names the editor shows. */
function slideAgentChangedParts(before: string, after: string): ReadonlyArray<string> {
  return slideAskParts(
    slideLayersOf(after),
    slideElementsChanged(sectionChildren(before), sectionChildren(after)),
  );
}

/** Asking this person's own agent from the slide editor, through the board's ask. */
export interface SlideAskLink {
  /** This person's own agent boxes, then a new one when they may add one. */
  readonly targets: ReadonlyArray<BoardAskTarget>;
  /** The box an ask starts on. */
  readonly initialTarget: string | null;
  /** The model picker a box's own prompt has; absent where the board has none. */
  readonly renderModel: ((boxId: string) => ReactNode) | undefined;
  /**
   * Sends what the person wrote to the box they picked, as the board's ask does: a line from the
   * box to the slide or deck, then the prompt. False when it did not go.
   */
  readonly send: (
    target: string,
    text: string,
    about: SlideAskAbout,
    newBoxId: string,
  ) => Promise<boolean>;
  /** Who is writing this slide now, as its card says it, or null. */
  readonly writing: (slideId: string) => string | null;
  /** What an ask about the whole deck will not show the agent, when it is long. */
  readonly deckNote: string | null;
  /** One of this person's own agent boxes as the board shows it: what it does now, its replies. */
  readonly renderAgent?: ((boxId: string) => ReactNode) | undefined;
  /** Shows a box's whole conversation beside the board, once the editor has closed. */
  readonly openConversation?: ((boxId: string) => void) | undefined;
}

/**
 * "Ask an agent" in the editor's top bar: the quick way to the Agent tab, ready to write in.
 * Nothing goes until the person presses Send there.
 */
export function SlideAskButton({ onOpen }: { readonly onOpen: () => void }) {
  return (
    <Tip label="Ask an agent  A">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Ask an agent"
        data-slide-ask
        onClick={onOpen}
      >
        <BotIcon />
      </Button>
    </Tip>
  );
}

/**
 * Under the slide: an agent writing it now, a reply that was set aside, or the last reply that
 * changed it, which one press takes back.
 */
export function SlideAgentStrip({
  writing,
  setAside,
  changed,
  onDismiss,
}: {
  readonly writing: string | null;
  readonly setAside: string | undefined;
  /** The open slide's latest version, when an agent's reply wrote it over an earlier one. */
  readonly changed:
    | {
        readonly who: string;
        readonly before: string;
        readonly after: string;
        readonly undo: (() => void) | undefined;
      }
    | undefined;
  readonly onDismiss: () => void;
}) {
  const names =
    writing !== null || setAside !== undefined || changed === undefined
      ? []
      : slideAgentChangedParts(changed.before, changed.after);
  const text =
    writing !== null
      ? `${writing} If you change this slide before it lands, your changes stay and the reply is set aside.`
      : (setAside ??
        (changed === undefined ? undefined : slideAgentChangeText(changed.who, names)));
  if (text === undefined) return null;
  const undo = writing === null && setAside === undefined ? changed?.undo : undefined;
  return (
    <div
      role="status"
      className={cn(
        "absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-lg py-1.5 ps-3 pe-1.5 text-ui-sm",
        SLIDE_FLOAT,
      )}
      data-slide-agent-strip
    >
      <BotIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0">{text}</span>
      {undo === undefined ? null : (
        <Button size="compact" variant="outline" onClick={undo}>
          Undo agent's change
        </Button>
      )}
      {writing !== null ? null : (
        <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
          <XIcon />
        </Button>
      )}
    </div>
  );
}
