import { ArrowUpIcon, BotIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { randomUUID } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Textarea } from "../../ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { BoardAskTargetSelect } from "../BoardAsk";
import { BOARD_ASK_NEW_BOX, type BoardAskTarget } from "../boardAsk.logic";
import {
  type SlideAskAbout,
  type SlideAskPlace,
  type SlideAskScope,
  slideAgentChangeText,
  slideAskAbout,
  slideAskParts,
  slideAskScopeLabel,
  slideAskScopes,
  slideAskSuggestions,
} from "./slideAsk.logic";
import { slideLayersOf } from "./slideEdit.logic";
import { slideElementsChanged } from "./slideMerge.logic";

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
}

interface Asking {
  /** Null: what is picked now decides. */
  readonly scope: SlideAskScope | null;
  readonly text: string;
  readonly target: string | null;
  readonly newBoxId: string;
  readonly failed: boolean;
}

/**
 * "Ask an agent" in the editor's top bar: what the ask is about (the parts picked, this slide,
 * the slides picked, or the whole deck), what to ask, and which of this person's agent boxes takes
 * it. Nothing goes until they press Send; a suggestion only fills in the ask.
 */
export function SlideAskButton({
  link,
  place,
  open,
  onOpenChange,
  onBefore,
  onSent,
}: {
  readonly link: SlideAskLink;
  readonly place: SlideAskPlace;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Saves this person's unsaved changes first, so the agent sees the slide as they do. */
  readonly onBefore: () => Promise<unknown>;
  /** The ask went: the slides its reply may rewrite. */
  readonly onSent: (slides: ReadonlyArray<string>) => void;
}) {
  const { scopes, start } = slideAskScopes(place);
  const [asking, setAsking] = useState<Asking | null>(null);
  const opening = (next: boolean) => {
    if (next && asking === null) {
      setAsking({ scope: null, text: "", target: null, newBoxId: randomUUID(), failed: false });
    }
    onOpenChange(next);
  };
  const now = asking ?? { scope: null, text: "", target: null, newBoxId: "", failed: false };
  const scope = now.scope !== null && scopes.includes(now.scope) ? now.scope : start;
  const target = now.target ?? link.initialTarget ?? link.targets[0]?.id ?? null;
  const change = (patch: Partial<Asking>) =>
    setAsking((was) => (was === null ? was : { ...was, ...patch, failed: false }));
  const send = () => {
    const text = now.text.trim();
    if (text === "" || target === null) return;
    const about = slideAskAbout(scope, place);
    const sent = { ...now, scope, target };
    onOpenChange(false);
    void onBefore()
      .then(() => link.send(target, text, about, sent.newBoxId))
      .catch(() => false)
      .then((went) => {
        if (went) {
          setAsking(null);
          onSent(about.slides);
          return;
        }
        setAsking({ ...sent, failed: true });
        onOpenChange(true);
      });
  };
  return (
    <Popover open={open} onOpenChange={opening}>
      <PopoverTrigger
        render={<Button size="sm" variant="outline" aria-label="Ask an agent" data-slide-ask />}
      >
        <BotIcon />
        <span className="max-lg:sr-only">Ask an agent</span>
      </PopoverTrigger>
      <PopoverPopup
        side="bottom"
        align="end"
        width="md"
        padding="compact"
        aria-label="Ask an agent"
      >
        <div className="flex flex-col gap-2">
          <ToggleGroup
            aria-label="Ask about"
            className="flex-wrap"
            size="sm"
            variant="pill"
            value={[scope]}
            onValueChange={(value) => {
              const next = scopes.find((one) => one === value[0]);
              if (next !== undefined) change({ scope: next });
            }}
          >
            {scopes.map((one) => (
              <ToggleGroupItem key={one} value={one}>
                {slideAskScopeLabel(one, place.picked.length)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {scope === "part" ? (
            <p className="truncate text-2xs text-muted-foreground">{place.parts.join(", ")}</p>
          ) : scope === "deck" && link.deckNote !== null ? (
            <p className="text-2xs text-muted-foreground">{link.deckNote}</p>
          ) : null}
          <Textarea
            size="sm"
            rows={3}
            autoFocus
            aria-label="What to ask"
            placeholder="How should the agent change it?"
            value={now.text}
            onChange={(event) => change({ text: event.target.value })}
            onKeyDown={(event) => {
              // As in the board's ask: Enter sends, Shift+Enter adds a line.
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
          />
          <div className="flex flex-wrap gap-1">
            {slideAskSuggestions(scope).map((one) => (
              <Button
                key={one.label}
                size="micro"
                variant="outline"
                onClick={() => change({ text: one.prompt })}
              >
                {one.label}
              </Button>
            ))}
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            <div className="min-w-24 flex-1">
              {target === null ? null : (
                <BoardAskTargetSelect
                  targets={link.targets}
                  value={target}
                  onChange={(next) => change({ target: next })}
                />
              )}
            </div>
            <div className="flex max-w-60 min-w-0 shrink-0 items-center">
              {target === null
                ? null
                : link.renderModel?.(target === BOARD_ASK_NEW_BOX ? now.newBoxId : target)}
            </div>
            <Button
              size="icon-xs"
              aria-label="Send"
              disabled={now.text.trim() === "" || target === null}
              onClick={send}
            >
              <ArrowUpIcon />
            </Button>
          </div>
          <p className="text-2xs text-muted-foreground">
            Your agent sees what you picked as it is now. Its reply replaces it for everyone.
          </p>
          {now.failed ? (
            <p role="alert" className="text-2xs text-error-foreground">
              Could not send it. Nothing was added to the board. Try again.
            </p>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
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
      className="absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-lg bg-popover py-1.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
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
