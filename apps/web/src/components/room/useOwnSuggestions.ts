import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  type EnvironmentId,
  type GuestId,
  OWN_SUGGESTION_HANDLED_MAX,
  type OwnSuggestion,
  type RoomBoard,
  type RoomBoardChange,
  type ThreadId,
} from "@t3tools/contracts";
import {
  isOwnWritingChange,
  ownSuggestionItems,
  ownSuggestionItemsHash,
  ownSuggestionsOffered,
} from "@t3tools/shared/ownSuggestions";
import { useEffect, useRef } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useEnvironment } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  EMPTY_SUGGESTIONS_TRAY,
  type SuggestionsStatus,
  SuggestionsTray,
  suggestionsStatus,
  suggestionsTrayKey,
  trayCleared,
  trayTurned,
  trayWithRun,
  trayWithout,
} from "./boardSuggestions.logic";

/** How long after one of the person's own edits the board may still be showing it. */
const OWN_EDIT_SHOWS_WITHIN_MS = 15_000;

/** A person's own suggestions on a board, as the board shows and changes them. */
export interface BoardSuggestions {
  readonly on: boolean;
  readonly setOn: (on: boolean) => void;
  readonly status: SuggestionsStatus;
  readonly items: ReadonlyArray<OwnSuggestion>;
  /** The conversation of the agent that makes them, by its key, when there is one. */
  readonly threadKey: string | undefined;
  /** One was added to the board or dismissed: it goes, and is not suggested again. */
  readonly done: (id: string) => void;
  readonly clear: () => void;
}

/** The person's own computer, and the thread on it their agent on this board runs from. */
export interface OwnSuggestionsAgent {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The kind of agent that thread runs on, when this client knows it. */
  readonly driver: string | undefined;
  /** Which of the computer's agents that is. */
  readonly instanceId?: string | undefined;
}

/**
 * "Suggest as I work" for the person looking at a board. Only their own edits are told to their
 * own computer, with nothing but what they wrote by hand; what comes back stays in this browser.
 * No agent of their own leaves `suggestions` undefined, unless one turned on needs a way off.
 */
export function useOwnSuggestions(input: {
  readonly shareId: string;
  /** Who is looking: a guest, null for the board's owner, undefined for nobody on the board. */
  readonly viewer: GuestId | null | undefined;
  readonly board: RoomBoard | undefined;
  readonly agent: OwnSuggestionsAgent | null;
}): {
  readonly suggestions: BoardSuggestions | undefined;
  /** Call with each change this person makes themselves, before it is sent. */
  readonly ownChange: (change: RoomBoardChange) => void;
} {
  const { shareId, board } = input;
  // Nobody on the board has no writing of their own, and so no agent to read it.
  const viewer = input.viewer ?? null;
  const agent = input.viewer === undefined ? null : input.agent;
  const [tray, setTray] = useLocalStorage(
    suggestionsTrayKey(shareId, input.viewer === undefined ? "nobody" : viewer),
    EMPTY_SUGGESTIONS_TRAY,
    SuggestionsTray,
  );
  const environment = useEnvironment(agent?.environmentId ?? null);
  const offered =
    agent !== null &&
    environment?.serverConfig?.environment.capabilities.ownSuggestions === true &&
    (ownSuggestionsOffered(agent.driver) ||
      // A dev server's free replay agent answers with a fixed reply, to try the flow unpaid.
      (import.meta.env.DEV && agent.instanceId === "devReplay"));
  const watching = offered && tray.on;
  // Mounted only while the switch is on: closing it is what stops their agent being asked.
  const watch = useEnvironmentQuery(
    watching
      ? serverEnvironment.ownSuggestions({
          environmentId: agent.environmentId,
          input: { threadId: agent.threadId },
        })
      : null,
  );
  const suggested = watch.data?.suggested;
  const takeIn = useStableCallback((run: typeof suggested) => {
    if (run !== undefined && trayWithRun(tray, run) !== tray) {
      setTray((current) => trayWithRun(current, run));
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- copies what the person's computer suggested into their browser's storage, which is outside React and is where the tray lives
  useEffect(() => takeIn(suggested), [suggested, takeIn]);

  const observe = useAtomCommand(serverEnvironment.observeOwnWriting, { reportFailure: false });
  const ownEditAt = useRef(0);
  const sent = useRef<string | undefined>(undefined);
  const handled = tray.handled;
  const tell = useStableCallback((shown: RoomBoard | undefined, on: boolean) => {
    if (!on || agent === null) return;
    if (Date.now() - ownEditAt.current > OWN_EDIT_SHOWS_WITHIN_MS) return;
    const items = ownSuggestionItems(shown, viewer);
    const hash = ownSuggestionItemsHash(items);
    if (hash === sent.current) return;
    sent.current = hash;
    void observe({
      environmentId: agent.environmentId,
      input: {
        threadId: agent.threadId,
        items: [...items],
        handled: handled.slice(-OWN_SUGGESTION_HANDLED_MAX),
      },
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the person's own computer what they wrote once the board shows their own edit; only an edit of theirs opens the window this sends in
  useEffect(() => tell(board, watching), [board, watching, tell]);

  const ownChange = (change: RoomBoardChange) => {
    if (watching && isOwnWritingChange(change, board, viewer)) ownEditAt.current = Date.now();
  };
  if (!offered && !tray.on) return { suggestions: undefined, ownChange };
  return {
    ownChange,
    suggestions: {
      on: tray.on,
      setOn: (on) => {
        sent.current = undefined;
        ownEditAt.current = 0;
        setTray((current) => trayTurned(current, on));
      },
      // No computer reached is a pause; a computer whose agent cannot suggest says so.
      status:
        agent !== null && !offered
          ? { kind: "unavailable" }
          : suggestionsStatus(offered && watch.error === null, watch.data),
      items: tray.items,
      threadKey:
        agent === null ? undefined : threadKey(scopeThreadRef(agent.environmentId, agent.threadId)),
      done: (id) => setTray((current) => trayWithout(current, id)),
      clear: () => setTray(trayCleared),
    },
  };
}
