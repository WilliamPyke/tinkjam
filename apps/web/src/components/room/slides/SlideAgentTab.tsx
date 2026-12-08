import { ArrowUpIcon, EyeIcon, MessagesSquareIcon, ShieldQuestionIcon } from "lucide-react";
import { type Ref, use, useSyncExternalStore } from "react";

import { randomUUID } from "~/lib/utils";

import { Button } from "../../ui/button";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { BoardAskTargetSelect } from "../BoardAsk";
import { BOARD_ASK_NEW_BOX } from "../boardAsk.logic";
import { RoomLiveContext } from "../roomBoardLive";
import { BoxAnswerContext } from "../RoomBoardThreadBox";
import type { SlideAskLink } from "./SlideAsk";
import {
  type SlideAskPlace,
  type SlideAskScope,
  slideAskAbout,
  slideAskScopeLabel,
  slideAskScopes,
  slideAskSuggestions,
} from "./slideAsk.logic";

/** What this person is writing to their agent from the slide editor, kept while they switch tabs. */
export interface SlideAsking {
  /** Null: what is picked now decides. */
  readonly scope: SlideAskScope | null;
  readonly text: string;
  /** The agent box it goes to; null: the one the board would pick. */
  readonly target: string | null;
  /** The id a new agent box takes, when it goes to a new one. */
  readonly newBoxId: string;
  readonly sending: boolean;
  readonly failed: boolean;
}

export const newSlideAsking = (target: string | null = null, text = ""): SlideAsking => ({
  scope: null,
  text,
  target,
  newBoxId: randomUUID(),
  sending: false,
  failed: false,
});

/** The agent box the tab shows: the one picked while the board still has it, else the default. */
export const slideAskTarget = (link: SlideAskLink, asking: SlideAsking): string | null =>
  asking.target !== null && link.targets.some((one) => one.id === asking.target)
    ? asking.target
    : (link.initialTarget ?? link.targets[0]?.id ?? null);

/**
 * Whether one of this person's agents waits on them, for the Agent tab's label. Reads one word
 * from the board's live store, so a run's tick renders nothing here until that changes.
 */
export function SlideAgentWaitingMark({ boxIds }: { readonly boxIds: ReadonlyArray<string> }) {
  const store = use(RoomLiveContext);
  const waiting = useSyncExternalStore(store.subscribe, () =>
    boxIds.some((boxId) => store.box(boxId)?.phase === "approval"),
  );
  return waiting ? (
    <ShieldQuestionIcon
      role="img"
      aria-label="needs you"
      className="size-3 shrink-0 text-wait-foreground"
    />
  ) : null;
}

/**
 * The slide editor's Agent tab: one of this person's own agents, what it is doing and its last
 * replies, and asking it about the part, slide, slides or deck. Only their own agents are listed,
 * and nothing goes until they press Send.
 */
export function SlideAgentTab({
  link,
  place,
  asking,
  onAsking,
  onBefore,
  onSent,
  fieldRef,
  onOpenConversation,
}: {
  readonly link: SlideAskLink;
  readonly place: SlideAskPlace;
  readonly asking: SlideAsking;
  readonly onAsking: (change: (was: SlideAsking) => SlideAsking) => void;
  /** Saves this person's unsaved changes first, so the agent sees the slide as they do. */
  readonly onBefore: () => Promise<unknown>;
  /** The ask went to `target`: the slides its reply may rewrite. */
  readonly onSent: (target: string, slides: ReadonlyArray<string>) => void;
  readonly fieldRef?: Ref<HTMLTextAreaElement> | undefined;
  /** Leaves the editor for the agent's whole conversation beside the board. */
  readonly onOpenConversation: ((boxId: string) => void) | undefined;
}) {
  const { scopes, start } = slideAskScopes(place);
  const scope = asking.scope !== null && scopes.includes(asking.scope) ? asking.scope : start;
  const target = slideAskTarget(link, asking);
  const fresh = target === BOARD_ASK_NEW_BOX;
  const model = link.targets.find((one) => one.id === target)?.model;
  const change = (patch: Partial<SlideAsking>) =>
    onAsking((was) => ({ ...was, ...patch, failed: false }));
  const send = () => {
    const text = asking.text.trim();
    if (text === "" || target === null || asking.sending) return;
    const about = slideAskAbout(scope, place);
    const sent = { ...asking, scope, target };
    onAsking(() => ({ ...sent, sending: true, failed: false }));
    void onBefore()
      .then(() => link.send(target, text, about, sent.newBoxId))
      .catch(() => false)
      .then((went) => {
        if (!went) {
          onAsking(() => ({ ...sent, sending: false, failed: true }));
          return;
        }
        // A new agent box takes the id it was made with: the tab stays with it.
        const now = target === BOARD_ASK_NEW_BOX ? sent.newBoxId : target;
        onAsking(() => ({ ...newSlideAsking(now), scope: sent.scope }));
        onSent(now, about.slides);
      });
  };
  return (
    <div className="flex h-full min-h-0 flex-col" data-slide-agent-tab>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border ps-4 pe-3">
        <div className="min-w-0 shrink">
          {target === null ? null : (
            <BoardAskTargetSelect
              targets={link.targets}
              value={target}
              label="Agent"
              onChange={(next) => change({ target: next })}
            />
          )}
        </div>
        {model === undefined ? null : (
          <span className="min-w-0 flex-1 truncate font-mono text-2xs text-faint">{model}</span>
        )}
        <span className="ms-auto flex shrink-0">
          {fresh || target === null || onOpenConversation === undefined ? null : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Open the whole conversation"
                    onClick={() => onOpenConversation(target)}
                  />
                }
              >
                <MessagesSquareIcon />
              </TooltipTrigger>
              <TooltipPopup side="bottom">Open the whole conversation on the board</TooltipPopup>
            </Tooltip>
          )}
        </span>
      </div>
      <div
        // Opens at the latest, as a conversation does.
        ref={(element) => {
          if (element !== null) element.scrollTop = element.scrollHeight;
        }}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-2"
        aria-label="Conversation"
        role="region"
      >
        {target === null ? null : fresh ? (
          <p className="text-ui-sm text-muted-foreground">
            A new agent box starts on the board when you send.
          </p>
        ) : (
          <BoxAnswerContext
            value={onOpenConversation === undefined ? null : () => onOpenConversation(target)}
          >
            {link.renderAgent?.(target)}
          </BoxAnswerContext>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 pb-4">
        <p className="flex flex-col gap-0.5 font-mono text-2xs text-faint">
          <span className="flex min-w-0 items-center gap-1.5">
            <EyeIcon aria-hidden className="size-3 shrink-0" />
            <span className="min-w-0 truncate">
              {scope === "part"
                ? `Your agent sees ${place.parts.join(", ")}`
                : scope === "deck" && link.deckNote !== null
                  ? link.deckNote
                  : "Your agent sees what you picked as it is now"}
            </span>
          </span>
          <span className="ps-4.5">Its reply replaces it for everyone.</span>
        </p>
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
        <div className="flex flex-col rounded-lg bg-sunken ring-1 ring-border ring-inset focus-within:ring-board-ring-strong has-disabled:opacity-60">
          <textarea
            ref={fieldRef}
            rows={2}
            aria-label="What to ask"
            placeholder="Ask your agent to change it"
            className="field-sizing-content max-h-40 min-h-8 w-full resize-none bg-transparent px-2.5 pt-2 text-ui-sm leading-snug outline-none placeholder:text-placeholder"
            value={asking.text}
            disabled={asking.sending}
            onChange={(event) => change({ text: event.target.value })}
            onKeyDown={(event) => {
              // As in the board's ask: Enter sends, Shift+Enter adds a line.
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
          />
          <div className="flex min-w-0 items-center gap-1.5 p-1">
            <div className="flex min-w-0 flex-1 items-center">
              {target === null ? null : link.renderModel?.(fresh ? asking.newBoxId : target)}
            </div>
            <Button
              size="icon-xs"
              variant={asking.text.trim() === "" ? "ghost" : "default"}
              aria-label="Send"
              disabled={asking.text.trim() === "" || target === null || asking.sending}
              onClick={send}
            >
              <ArrowUpIcon />
            </Button>
          </div>
        </div>
        {asking.text.trim() !== "" ? null : (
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
        )}
        {asking.failed ? (
          <p role="alert" className="text-xs text-board-danger">
            Could not send it. Nothing was added to the board. Try again.
          </p>
        ) : null}
      </div>
    </div>
  );
}
