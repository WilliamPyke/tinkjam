import { useAtomValue } from "@effect/atom-react";
import { CLOUD_ACCESS_MESSAGE_MAX_LENGTH } from "@t3tools/contracts";
import { CopyIcon, EyeIcon } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import { useBoardAccount } from "~/guest/boardAccount";
import { accountBoardsAtom } from "~/guest/guestShares";
import {
  askEditAccess,
  forgetAskedAccess,
  loadAskedAccess,
  takeAccountSeat,
  takeGrantedAccess,
  useAskedAccess,
} from "~/guest/inbox";
import { useWorkspaces } from "~/guest/workspaces";

import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import { BoardFloat } from "../room/BoardChrome";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { toastManager } from "../ui/toast";
import { viewingLabel } from "./cloudBoardSharing.logic";
import { accountWayInto } from "./guestStream.logic";

/**
 * What someone who can only look sees in place of the board's tools, at the bottom centre: that it
 * is view only, how many watch with them, and the way to ask for edit access: signed in, from
 * here; signed out, after signing in.
 */
export function ViewOnlyBar({
  viewing,
  shareId,
  viewCredential,
  granted,
  copy,
}: {
  readonly viewing: number;
  readonly shareId: string;
  /** Makes the viewer's own copy, where the board's maker allows copies. */
  readonly copy?: (() => Promise<void>) | undefined;
  /** The view link this page opened the board with; absent for someone on the board. */
  readonly viewCredential: string | undefined;
  /** Requests the board approved lately, as its view says. */
  readonly granted: ReadonlyArray<string> | undefined;
}) {
  const account = useBoardAccount();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  const asked = useAskedAccess(shareId);
  const approved = asked !== null && granted?.includes(asked) === true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- once the board says this page's request was approved, opens it as the account's new seat on the host
  useEffect(() => {
    if (!approved || viewCredential === undefined) return;
    void takeGrantedAccess(shareId).then((failed) => {
      if (failed !== null) {
        toastManager.add({
          type: "error",
          title: "Could not open the board for editing",
          description: failed,
        });
      }
    });
  }, [approved, shareId, viewCredential]);
  const signedIn = account.status === "signed-in";
  const way = accountWayInto(
    signedIn && viewCredential !== undefined ? shareId : null,
    useAtomValue(accountBoardsAtom),
    useWorkspaces(),
  );
  const wayWorkspace = way?.workspaceId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a view link never stands in for the seat the account has: the board host opens that seat in its place
  useEffect(() => {
    if (wayWorkspace === undefined) return;
    void takeAccountSeat({ shareId, workspaceId: wayWorkspace });
  }, [shareId, wayWorkspace]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a request asked before this page loaded is on the board host; the bar says Asked while it is open
  useEffect(() => {
    if (signedIn) void loadAskedAccess(shareId);
  }, [signedIn, shareId]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a seat that can edit again leaves this bar; its request is answered
  useEffect(() => () => forgetAskedAccess(shareId), [shareId]);
  return (
    <BoardFloat
      className="min-h-10 max-w-full min-w-0 gap-2 py-1 ps-3 pe-1 text-xs text-muted-foreground"
      data-view-only
    >
      <span className="flex shrink-0 items-center gap-1.5 font-medium text-foreground">
        <EyeIcon className="size-3.5 text-muted-foreground" aria-hidden />
        View only
      </span>
      {viewing > 1 ? <span className="shrink-0">{viewingLabel(viewing)}</span> : null}
      <span aria-hidden className="h-4 w-px shrink-0 bg-board-hairline" />
      {copy !== undefined ? (
        <MakeACopy copy={copy} />
      ) : account.status === "signed-out" ? (
        <SignInToAsk signIn={openAuthPrompt} />
      ) : account.status !== "signed-in" ? (
        <span className="truncate pe-2">Ask whoever shared it for edit access</span>
      ) : asked !== null ? (
        <span className="truncate pe-2" data-view-only-asked>
          Asked. The answer comes to your inbox.
        </span>
      ) : (
        <AskForAccess shareId={shareId} viewCredential={viewCredential} />
      )}
    </BoardFloat>
  );
}

function MakeACopy({ copy }: { readonly copy: () => Promise<void> }) {
  const [copying, setCopying] = useState(false);
  return (
    <Button
      size="sm"
      disabled={copying}
      onClick={() => {
        setCopying(true);
        void copy().finally(() => setCopying(false));
      }}
      data-make-copy
    >
      <CopyIcon />
      Make a copy
    </Button>
  );
}

/** Says what asking does before the sign-in it needs, which says nothing of boards. */
function SignInToAsk({ signIn }: { readonly signIn: () => void }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="outline" data-view-only-sign-in />}>
        Sign in to ask for edit access
      </PopoverTrigger>
      <PopoverPopup width="md" side="top" sideOffset={8}>
        <PopoverTitle className="mb-2">Ask for edit access</PopoverTitle>
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            Sign in or create an account first, then press Ask for edit access. Whoever made this
            board can let you edit.
          </p>
          <Button size="sm" onClick={signIn} data-view-only-sign-in-continue>
            Sign in
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function AskForAccess({
  shareId,
  viewCredential,
}: {
  readonly shareId: string;
  readonly viewCredential: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    const problem = await askEditAccess(shareId, { message, credential: viewCredential });
    setSending(false);
    setFailed(problem);
    if (problem === null) setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" variant="outline" data-ask-edit-access />}>
        Ask for edit access
      </PopoverTrigger>
      <PopoverPopup width="md" side="top" sideOffset={8}>
        <PopoverTitle className="mb-2">Ask for edit access</PopoverTitle>
        <form className="flex flex-col gap-2" onSubmit={submit}>
          <p className="text-xs text-muted-foreground">Whoever made this board can let you edit.</p>
          <Input
            aria-label="A short note, if you like"
            placeholder="A short note, if you like"
            maxLength={CLOUD_ACCESS_MESSAGE_MAX_LENGTH}
            value={message}
            onChange={(event) => setMessage(event.currentTarget.value)}
          />
          {failed === null ? null : (
            <p role="alert" className="text-xs text-destructive">
              {failed}
            </p>
          )}
          <Button type="submit" size="sm" disabled={sending}>
            Ask
          </Button>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
