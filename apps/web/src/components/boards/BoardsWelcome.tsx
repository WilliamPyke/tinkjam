import { CLOUD_BOARD_TITLE_MAX_LENGTH, GUEST_NAME_MAX_LENGTH } from "@t3tools/contracts";
import { CircleCheckIcon, PlusIcon, StickyNoteIcon } from "lucide-react";
import { useLocation } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import { boardAccountsEnabled, useBoardAccount } from "~/guest/boardAccount";
import { emailNameGuess } from "~/guest/boardAccount.logic";
import { knownBoardName, rememberBoardName, suggestedBoardName } from "~/guest/cloudBoards";
import { cloudBoardsOrigin } from "~/guest/cloudBoardsHost";
import { clearWelcomeDraft, keepWelcomeDraft, readWelcomeDraft } from "~/guest/welcomeDraft";
import type { WelcomeDraft } from "~/guest/welcomeDraft.logic";
import { cn } from "~/lib/utils";
import { sampleBoardHref } from "~/sampleBoard";
import { useHasComputer } from "~/state/environments";

import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import { openConnectComputer } from "../ConnectComputerDialog";
import { BoardBackdrop } from "../room/BoardChrome";
import { boardTouchFirst } from "../room/roomBoard.logic";
import { TinkjamWordmark } from "../TinkjamLogo";
import { Button, InlineButton } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { AccountCorner } from "./BoardsAccount";
import {
  BLANK_BOARD_TEMPLATE,
  STARTER_BOARD_TEMPLATES,
  boardTemplateHasTasks,
  boardTemplateSummary,
} from "./boardTemplates";
import { HomeCard } from "./HomeCard";
import { UNTITLED_BOARD } from "./boardsHome.logic";
import { useFirstRunFocusOffered } from "./homeFocus";
import { openBoardTemplates, useNewBoardWaiting, useStartNewBoard } from "./newBoard";
import { CreateWorkspaceButton } from "./Workspaces";

const STARTER_IDS = STARTER_BOARD_TEMPLATES.map((choice) => choice.id);

/**
 * The home before a person has any board: what Tinkjam is, and one button that starts a board,
 * blank or from a starter, under a name they can keep. Signing in is offered, never required, and
 * nothing here moves or empties when they do: the form is kept across it.
 */
export function BoardsWelcome() {
  const account = useBoardAccount();
  const hasComputer = useHasComputer();
  const cloud = cloudBoardsOrigin() !== null;
  const sample = cloud ? sampleBoardHref() : null;
  const alone = useFirstRunFocusOffered();
  return (
    <BoardBackdrop
      className="relative flex min-h-full flex-1 flex-col px-4 pt-20 pb-8 motion-safe:animate-page-fade sm:pt-16 sm:pb-10"
      data-boards-welcome
    >
      {/* Alone on the page, the welcome carries the name the sidebar otherwise shows. */}
      {alone ? (
        <TinkjamWordmark
          className="absolute start-4 top-5 inline-flex items-center gap-2 sm:start-7 sm:top-6"
          markClassName="size-6 shrink-0"
          wordClassName="text-wordmark-sm"
        />
      ) : null}
      <AccountCorner />
      {/* Top-anchored on a phone, so the line under the card can change without moving the card. */}
      <div className="mx-auto mb-auto flex w-full max-w-[26.25rem] flex-col motion-safe:animate-page-rise sm:my-auto">
        <StartBoardForm
          className="flex w-full flex-col gap-5 rounded-dialog border border-rule bg-raised p-6 text-card-foreground shadow-modal sm:p-8"
          heading={
            <h1 className="font-heading text-base font-medium tracking-tight text-balance text-foreground">
              Your team and your agents, on one board
            </h1>
          }
        >
          {sample === null && !boardAccountsEnabled() ? null : (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule pt-4 pointer-coarse:-mx-1.5 pointer-coarse:pt-2">
              {sample === null ? (
                <span />
              ) : (
                <InlineButton
                  tone="accent"
                  touchTarget="padded"
                  render={<a href={sample} />}
                  data-welcome-sample-board
                >
                  Look around a sample board
                </InlineButton>
              )}
              {boardAccountsEnabled() ? (
                account.status === "signed-out" ? (
                  <WelcomeSignIn />
                ) : account.status === "signed-in" ? (
                  <div className="flex flex-wrap items-center gap-2 pointer-coarse:px-1.5">
                    <CreateWorkspaceButton />
                    {hasComputer ? null : (
                      <InlineButton
                        tone="accent"
                        touchTarget="padded"
                        onClick={openConnectComputer}
                      >
                        Connect a computer
                      </InlineButton>
                    )}
                  </div>
                ) : null
              ) : null}
            </div>
          )}
        </StartBoardForm>
      </div>
    </BoardBackdrop>
  );
}

/**
 * Starting a board, blank or from a starter, under a name the person can keep. What is typed is
 * kept for the tab, so signing in or changing page never empties it.
 */
export function StartBoardForm({
  className,
  heading,
  children,
}: {
  readonly className: string;
  /** Between the starters and the fields. */
  readonly heading?: ReactNode;
  readonly children?: ReactNode;
}) {
  const account = useBoardAccount();
  const startNewBoard = useStartNewBoard();
  const waiting = useNewBoardWaiting();
  const cloud = cloudBoardsOrigin() !== null;
  const helpId = useId();
  const [draft, setDraft] = useState(() => readWelcomeDraft(STARTER_IDS));
  // A name is asked for here, once, only of someone who has none. Its place then stays put.
  const [asked] = useState(() => cloud && knownBoardName() === null);
  const [suggested] = useState(suggestedBoardName);
  const [submitted, setSubmitted] = useState(false);
  // The caret starts in the first field to type in; on a touch screen that would open the keyboard.
  const [caret] = useState(() => !boardTouchFirst());
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState(false);
  // The board is made and its page is loading: the button keeps saying so until it takes over.
  // Any other way off this page, as signing in, is not the board starting.
  const leaving = useLocation({ select: (location) => location.pathname !== "/" });
  const busy = starting || waiting || (started && leaving);
  const template =
    STARTER_BOARD_TEMPLATES.find((choice) => choice.id === draft.templateId) ??
    STARTER_BOARD_TEMPLATES[0]!;
  const accountName = account.status === "signed-in" ? account.name : null;
  // Signing in from here with an account that has a name: it shows where the field was.
  const named = asked && accountName !== null && !submitted;
  const typing = asked && !named;
  const name =
    draft.name ??
    (suggested || (account.status === "signed-in" ? emailNameGuess(account.email) : ""));
  const needsName = typing && name.trim() === "";
  const change = (patch: Partial<WelcomeDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    keepWelcomeDraft(next);
  };
  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || needsName) return;
    if (typing) {
      setSubmitted(true);
      rememberBoardName(name);
    }
    setStarting(true);
    try {
      if (await startNewBoard(template, undefined, draft.title.trim() || null)) {
        setStarted(true);
        clearWelcomeDraft();
      }
    } finally {
      setStarting(false);
    }
  };
  return (
    <form className={cn("@container", className)} onSubmit={start}>
      {heading}
      <div className="flex flex-col gap-3.5">
        {typing ? (
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-body">
            Your name
            <Input
              autoFocus={caret}
              autoComplete="name"
              maxLength={GUEST_NAME_MAX_LENGTH}
              value={name}
              aria-invalid={needsName || undefined}
              aria-describedby={needsName ? helpId : undefined}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => change({ name: event.currentTarget.value })}
              data-welcome-name
            />
          </label>
        ) : null}
        {named ? (
          <div className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-body">
            Your name
            <span
              className="flex h-8 items-center truncate text-ui-sm font-normal text-foreground"
              data-welcome-account-name
            >
              {accountName}
            </span>
          </div>
        ) : null}
        <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-body">
          Board name
          <Input
            autoFocus={caret && !typing}
            maxLength={CLOUD_BOARD_TITLE_MAX_LENGTH}
            placeholder={template.id === BLANK_BOARD_TEMPLATE.id ? UNTITLED_BOARD : template.name}
            value={draft.title}
            onChange={(event) => change({ title: event.currentTarget.value })}
            data-welcome-title
          />
        </label>
        {needsName ? (
          <p id={helpId} className="text-xs text-danger" role="alert">
            Add your name to start a board.
          </p>
        ) : null}
      </div>
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 text-xs font-medium text-body">Start from</legend>
        <ul className="grid grid-cols-1 gap-2 @md:grid-cols-3" data-welcome-templates>
          {STARTER_BOARD_TEMPLATES.map((choice) => {
            const selected = choice.id === template.id;
            return (
              <li key={choice.id}>
                <HomeCard
                  icon={
                    choice.id === BLANK_BOARD_TEMPLATE.id ? (
                      <PlusIcon />
                    ) : boardTemplateHasTasks(choice) ? (
                      <CircleCheckIcon />
                    ) : (
                      <StickyNoteIcon />
                    )
                  }
                  name={choice.id === BLANK_BOARD_TEMPLATE.id ? "Empty board" : choice.name}
                  meta={boardTemplateSummary(choice)}
                  selected={selected}
                  aria-pressed={selected}
                  data-welcome-template={choice.id}
                  onClick={() => change({ templateId: choice.id })}
                />
              </li>
            );
          })}
        </ul>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          size="md"
          disabled={busy || needsName}
          aria-busy={busy || undefined}
          data-welcome-start
        >
          {busy ? <Spinner aria-hidden /> : null}
          Start a board
        </Button>
        <Button
          type="button"
          size="md"
          variant="ghost"
          onClick={openBoardTemplates}
          data-welcome-more-templates
        >
          More templates
        </Button>
      </div>
      {children}
    </form>
  );
}

/** The way to an account; optional, and the boards made before it stay. */
function WelcomeSignIn() {
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  return (
    <InlineButton tone="accent" touchTarget="padded" onClick={openAuthPrompt} data-welcome-sign-in>
      Sign in
    </InlineButton>
  );
}
