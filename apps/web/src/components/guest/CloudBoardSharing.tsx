import type {
  CloudBoardLinkKind,
  CloudBoardLinkSharing,
  CloudBoardRole,
  RoomBoard,
  ThreadGuest,
} from "@t3tools/contracts";
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  EyeIcon,
  LinkIcon,
  LogOutIcon,
  PencilIcon,
  RefreshCwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { type ReactNode, use, useState } from "react";

import { sharedNameIds } from "~/guest/boardAccount.logic";
import type { BoardLinks } from "~/guest/boardLinks.logic";
import {
  cloudBoardLink,
  removeFromCloudBoard,
  setCloudBoardCopies,
  setCloudBoardLink,
  setCloudBoardRole,
  setCloudBoardSharing,
} from "~/guest/cloudBoards";
import type { JoinedGuestShare } from "~/guest/guestShares";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { ensureLocalApi } from "~/localApi";

import { useDeleteCloudBoard, useForgetJoinedBoard } from "../boards/removeJoinedBoard";
import { artAgentFor } from "../brand/agentArt";
import { AgentFace, PersonFace } from "../room/BoardFaces";
import {
  type BoardFollow,
  BoardFollowContext,
  BoardHeaderAgentsContext,
} from "../room/boardFollow";
import { BoardChip } from "../room/BoardChrome";
import { boardAgentKey } from "../room/agentActivity.logic";
import { markBoardGuideStep } from "../room/boardGuideState";
import { boardCursorColor, boardPersonKey } from "../room/roomBoard.logic";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Popover, PopoverClose, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Radio, RadioGroup } from "../ui/radio-group";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  type BoardRosterPerson,
  boardLinkSharing,
  boardPeopleSummary,
  boardRoster,
  boardShareControls,
  demotionNote,
  linkAccessNote,
  removalNote,
  viewingLabel,
} from "./cloudBoardSharing.logic";

const LINK_WORDS: Record<
  CloudBoardLinkKind,
  { readonly name: string; readonly title: string; readonly copied: string; readonly hint: string }
> = {
  edit: {
    name: "invite link",
    title: "Invite link (can edit)",
    copied: "Invite link copied",
    hint: "Joins under a name and can change the board. Agents stay their owner's: nobody else can start yours.",
  },
  view: {
    name: "view-only link",
    title: "View-only link",
    copied: "View-only link copied",
    hint: "Anyone with it can look, but not comment or change anything. To get comments, send the invite link.",
  },
};

const SHARING_WORDS: Record<
  CloudBoardLinkSharing,
  { readonly short: string; readonly title: string; readonly hint: string; readonly done: string }
> = {
  edit: {
    short: "Can edit",
    title: "Anyone with the link can edit",
    hint: "The invite link lets anyone join and change the board. The view-only link lets anyone look.",
    done: "Anyone with the link can edit",
  },
  view: {
    short: "Can view",
    title: "Anyone with the link can view",
    hint: "The view-only link lets anyone look. The invite link lets nobody new in.",
    done: "Anyone with the link can view",
  },
  off: {
    short: "Off",
    title: "Off: only people already on this board",
    hint: "No link lets anyone new in. Everyone on the board keeps their access, and turning sharing on again brings back the same links.",
    done: "Link sharing is off",
  },
};
const SHARINGS: ReadonlyArray<CloudBoardLinkSharing> = ["edit", "view", "off"];

/** Removing someone or letting them only view, and what to do about the links as well. */
interface AccessChange {
  readonly kind: "remove" | "demote";
  readonly guest: ThreadGuest;
}
/** `close` turns sharing off (removing) or down to view (demoting); `renew` makes new links. */
type AlsoLinks = "keep" | "close" | "renew";

/**
 * Sharing a cloud board: its two links, "can edit" and "can view", each copied in one click, and
 * who is on the board. Whoever manages it turns each link on and off, makes it anew, and says who
 * can edit. A menu beside it leaves the board, or deletes it for its maker. On a narrow board it
 * keeps to its marks, and on a phone Share opens as a sheet, like the app's other dialogs.
 */
export function CloudBoardSharing({
  share,
  title,
  guests,
  viewer,
  maker,
  online,
  links,
  manage,
  viewers,
  viewing,
  copies = false,
  sharing,
  board,
}: {
  readonly share: JoinedGuestShare;
  readonly title: string;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly viewer: string;
  readonly maker: string | undefined;
  readonly online: ReadonlyArray<string>;
  readonly links: BoardLinks;
  /** This person turns the links on and off and says who can edit. */
  readonly manage: boolean;
  /** The people on the board who can only look. */
  readonly viewers: ReadonlyArray<string>;
  /** How many look on from the view link now. */
  readonly viewing: number;
  /** People who only look at the board may make their own copy too. */
  readonly copies?: boolean;
  /** Who the links let in, as the host says; absent from an older host. */
  readonly sharing?: CloudBoardLinkSharing | undefined;
  /** The board, for the agents people brought to it. */
  readonly board?: Pick<RoomBoard, "notes"> | undefined;
}) {
  const editLink = links.edit == null ? null : cloudBoardLink(share, links.edit);
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    onCopy: () => {
      markBoardGuideStep("invite");
      toastManager.add({
        type: "success",
        title: "Invite link copied",
        description: "Send it to a teammate. It brings them onto this board.",
      });
    },
    onError: () =>
      toastManager.add({
        type: "error",
        title: "Could not copy the link",
        description: "Your browser did not allow it. Open Share and copy the link yourself.",
      }),
  });
  const forget = useForgetJoinedBoard();
  const deleteBoard = useDeleteCloudBoard();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const isMaker = maker !== undefined && maker === viewer;
  const controls = boardShareControls({ manage, isMaker, links });
  const here = guests.filter((guest) => online.includes(guest.id));
  const asSheet = useMediaQuery("max-sm");
  const linkSharing = boardLinkSharing(sharing, links);
  const [asking, setAsking] = useState<AccessChange | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [also, setAlso] = useState<AlsoLinks>("keep");

  // A confirmation never opens over this popover: closing it first leaves nothing behind.
  const confirmed = async (question: ReadonlyArray<string>, confirmLabel: string) => {
    setOpen(false);
    return ensureLocalApi().dialogs.confirm(question.join("\n"), {
      variant: "destructive",
      confirmLabel,
    });
  };
  const run = async (work: () => Promise<string | null>, done?: string) => {
    setBusy(true);
    const failed = await work();
    setBusy(false);
    toastManager.add(
      failed === null
        ? { type: "success", title: done ?? "Done" }
        : { type: "error", title: "The sharing change was not saved", description: failed },
    );
  };
  const newLink = (kind: CloudBoardLinkKind, current: string | null) =>
    void (async () => {
      const words = LINK_WORDS[kind].name;
      if (current !== null) {
        const question = [
          `Make a new ${words}?`,
          "The old link stops working. Everyone already on the board stays.",
        ];
        if (!(await confirmed(question, "Make a new link"))) return;
      }
      await run(async () => {
        const result = await setCloudBoardLink(share, kind, true);
        return typeof result === "string" ? result : null;
      }, "The new link is ready");
      setOpen(true);
    })();
  const changeSharing = (next: CloudBoardLinkSharing) =>
    void run(() => setCloudBoardSharing(share, next), SHARING_WORDS[next].done);

  const leave = async () => {
    const question = [
      `Leave "${title}"?`,
      "It goes from your boards. Everyone else keeps it, and while link sharing is on, the link brings you back.",
    ];
    if (!(await confirmed(question, "Leave board"))) return;
    setBusy(true);
    const failed = await removeFromCloudBoard(share, viewer);
    setBusy(false);
    if (failed === null) forget(share.shareId, "You left the board");
    else
      toastManager.add({
        type: "error",
        title: "Could not leave the board",
        description: failed,
      });
  };
  // As with a confirmation, the popover closes first, so nothing is left behind the dialog.
  const ask = (change: AccessChange) => {
    setOpen(false);
    setAlso("keep");
    setAsking(change);
    setAskOpen(true);
  };
  const remove = (guest: ThreadGuest) => ask({ kind: "remove", guest });
  const setRole = (guest: ThreadGuest, role: CloudBoardRole) => {
    if (role === "view") {
      ask({ kind: "demote", guest });
      return;
    }
    void run(() => setCloudBoardRole(share, guest.id, role), `${guest.name} can edit now`);
  };
  const confirmAsked = () => {
    if (asking === null) return;
    const { kind, guest } = asking;
    const links = also;
    setAskOpen(false);
    const done =
      kind === "remove" ? `${guest.name} was removed` : `${guest.name} can only view now`;
    void run(
      async () => {
        const failed =
          kind === "remove"
            ? await removeFromCloudBoard(share, guest.id)
            : await setCloudBoardRole(share, guest.id, "view");
        if (failed !== null || links === "keep") return failed;
        if (links === "renew") return setCloudBoardSharing(share, linkSharing, true);
        return setCloudBoardSharing(share, kind === "remove" ? "off" : "view");
      },
      links === "keep"
        ? done
        : links === "renew"
          ? `${done}. The links are new`
          : `${done}. ${SHARING_WORDS[kind === "remove" ? "off" : "view"].done}`,
    );
  };

  const shareLabel = `Share this board. ${here.length <= 1 ? "Only you" : `${here.length} people`} here now.`;
  // Who is here, as overlapping faces beside Share; a narrower board has room for three circles:
  // faces, or two and a count. Either opens the list of who is on the board and the agents they
  // brought, where each can be followed. The face of whoever this board follows is ringed.
  const roster = boardRoster({ guests, viewer, online, board });
  const following = use(BoardFollowContext)?.following ?? null;
  const agents = use(BoardHeaderAgentsContext);
  const faceOf = (guest: ThreadGuest, className: string) => (
    <PersonFace
      key={guest.id}
      name={guest.name}
      color={boardCursorColor(guests, guest.id)}
      imageUrl={guest.imageUrl}
      className={cn(className, following === guest.id && "z-10 ring-primary")}
    />
  );
  const peopleLabel =
    here.length === 1 ? "1 person here. See who" : `${here.length} people here. See who`;
  const faces: ReactNode =
    here.length === 0 ? null : (
      <BoardRosterPopover
        roster={roster}
        guests={guests}
        label={peopleLabel}
        className="flex @max-[62rem]/board:hidden"
        data-cloud-board-faces
      >
        {here
          .slice(0, 4)
          .map((guest, index) =>
            faceOf(
              guest,
              cn(
                "size-6 text-2xs ring-2 ring-background",
                index > 1 && "@max-[66rem]/board:hidden",
              ),
            ),
          )}
        {here.length > 4 ? (
          <span className="inline-grid size-6 place-items-center rounded-full bg-muted text-2xs font-medium text-muted-foreground ring-2 ring-background @max-[66rem]/board:hidden">
            +{here.length - 4}
          </span>
        ) : null}
      </BoardRosterPopover>
    );
  const phoneFaces: ReactNode =
    here.length === 0 ? null : (
      <BoardRosterPopover
        roster={roster}
        guests={guests}
        label={peopleLabel}
        className="hidden @max-[62rem]/board:flex"
        data-cloud-board-phone-faces
      >
        {here
          .slice(0, here.length > 3 ? 2 : 3)
          .map((guest) => faceOf(guest, "size-6 text-2xs ring-2 ring-background"))}
        {here.length > 3 ? (
          <span className="inline-grid h-6 min-w-6 place-items-center rounded-full bg-muted px-1 text-2xs font-medium text-muted-foreground tabular-nums ring-2 ring-background">
            +{here.length - 2}
          </span>
        ) : null}
      </BoardRosterPopover>
    );
  // The board's one filled button, named at every width: sharing is how a board gets its team.
  const shareMark = "Share";
  const shareBody: ReactNode = (
    <div className="flex flex-col gap-5">
      <LinkSharingSetting
        sharing={linkSharing}
        manage={controls.changeLinks}
        busy={busy}
        onChange={changeSharing}
      />
      {linkSharing === "off" ? null : (
        <div className="flex flex-col divide-y divide-rule rounded-lg bg-sunken ring-1 ring-inset ring-rule">
          {linkSharing === "edit" && links.edit !== undefined ? (
            <BoardLinkRow
              kind="edit"
              link={editLink}
              manage={controls.changeLinks}
              busy={busy}
              onNew={() => newLink("edit", links.edit ?? null)}
            />
          ) : null}
          <BoardLinkRow
            kind="view"
            link={links.view === null ? null : cloudBoardLink(share, links.view)}
            manage={controls.changeLinks}
            busy={busy}
            onNew={() => newLink("view", links.view)}
          />
        </div>
      )}
      <div className="flex flex-col gap-3">
        <p className="text-xs font-medium text-body" data-cloud-board-people-count>
          {boardPeopleSummary({ joined: guests.length, here: here.length, viewing })}
        </p>
        <BoardPeople
          guests={guests}
          viewer={viewer}
          maker={maker}
          online={online}
          viewers={viewers}
          sharing={linkSharing}
          manage={controls.changePeople && !busy ? { remove, setRole } : undefined}
        />
      </div>
      {controls.allowCopies ? (
        <label className="flex items-center justify-between gap-3 border-t border-rule pt-4">
          <span className="flex min-w-0 flex-col">
            <span className="text-ui-sm font-medium">Allow copies</span>
            <span className="text-xs text-muted-foreground">
              People who can only look can make their own copy. Anyone who can edit always can.
            </span>
          </span>
          <Switch
            checked={copies}
            disabled={busy}
            onCheckedChange={(on) =>
              void run(
                () => setCloudBoardCopies(share, on),
                on ? "Copies allowed" : "Copies turned off",
              )
            }
            data-cloud-board-copies
          />
        </label>
      ) : null}
    </div>
  );
  const shareTitle = (
    <span className="font-heading text-base leading-tight font-medium tracking-tight">
      Share this board
    </span>
  );

  return (
    <span className="flex min-w-0 items-center justify-end gap-2">
      <AccessChangeDialog
        open={askOpen}
        change={asking}
        sharing={linkSharing}
        also={also}
        onAlso={setAlso}
        onOpenChange={setAskOpen}
        onConfirm={confirmAsked}
      />
      {viewing > 0 ? (
        <span className="flex shrink-0 items-center gap-1 px-1 text-xs text-muted-foreground @max-[66rem]/board:hidden">
          <EyeIcon className="size-3.5" aria-hidden />
          {viewingLabel(viewing)}
        </span>
      ) : null}
      {editLink === null ? null : (
        <Button
          size="sm"
          variant="ghost"
          className="@max-[62rem]/board:hidden"
          onClick={() => copyToClipboard(editLink)}
          data-cloud-board-invite
        >
          {isCopied ? <CheckIcon /> : <LinkIcon />}
          {/* Read out at every width; a narrow board shows the mark alone. Both words keep their
              place, so the button keeps its width when it says Copied. */}
          <span className="grid @max-[84rem]/board:sr-only">
            <span
              className={cn("col-start-1 row-start-1", isCopied && "invisible")}
              aria-hidden={isCopied}
            >
              Copy invite link
            </span>
            <span
              className={cn("col-start-1 row-start-1", !isCopied && "invisible")}
              aria-hidden={!isCopied}
            >
              Copied
            </span>
          </span>
        </Button>
      )}
      {/* Who is here and how many agents they brought, as one ringed group. */}
      {here.length === 0 && agents === null ? null : (
        <span
          className={cn(
            "flex shrink-0 items-center rounded-full p-0.5 ring-1 ring-border",
            agents !== null && "@xl/board:pe-1",
          )}
          data-cloud-board-here
        >
          {faces}
          {phoneFaces}
          {agents}
        </span>
      )}
      {asSheet ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger
            render={<Button size="sm" data-cloud-board-people />}
            aria-label={shareLabel}
          >
            {shareMark}
          </DialogTrigger>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Share this board</DialogTitle>
            </DialogHeader>
            <DialogPanel>{shareBody}</DialogPanel>
          </DialogPopup>
        </Dialog>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={<Button size="sm" data-cloud-board-people />}
            aria-label={shareLabel}
          >
            {shareMark}
          </PopoverTrigger>
          <PopoverPopup
            padding="none"
            align="end"
            sideOffset={8}
            className="w-[29rem] max-w-[calc(100vw-2rem)]"
          >
            <div className="flex max-h-[min(44rem,var(--available-height))] flex-col gap-5 overflow-y-auto p-6">
              <div className="flex items-start justify-between gap-3">
                <PopoverTitle>{shareTitle}</PopoverTitle>
                <PopoverClose
                  render={<Button size="icon-sm" variant="ghost-muted" aria-label="Close" />}
                >
                  <XIcon />
                </PopoverClose>
              </div>
              {shareBody}
            </div>
          </PopoverPopup>
        </Popover>
      )}
      {controls.deleteBoard ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                className="ms-2 @xl/board:@max-[62rem]/board:hidden"
                aria-label="Delete board"
                disabled={busy}
                onClick={() => void deleteBoard({ shareId: share.shareId, title })}
                data-cloud-board-delete
              />
            }
          >
            <Trash2Icon />
          </TooltipTrigger>
          <TooltipPopup side="bottom">Delete board</TooltipPopup>
        </Tooltip>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                className="ms-2 @xl/board:@max-[62rem]/board:hidden"
                aria-label="Leave board"
                disabled={busy}
                onClick={() => void leave()}
                data-cloud-board-leave
              />
            }
          >
            <LogOutIcon />
          </TooltipTrigger>
          <TooltipPopup side="bottom">Leave board</TooltipPopup>
        </Tooltip>
      )}
    </span>
  );
}

/** Who the board's links let in, as one setting; whoever manages the board changes it here. */
function LinkSharingSetting({
  sharing,
  manage,
  busy,
  onChange,
}: {
  readonly sharing: CloudBoardLinkSharing;
  readonly manage: boolean;
  readonly busy: boolean;
  readonly onChange: (sharing: CloudBoardLinkSharing) => void;
}) {
  const words = SHARING_WORDS[sharing];
  return (
    <section className="flex flex-col gap-2" data-cloud-board-sharing={sharing}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-body">Anyone with a link</h3>
        {manage ? (
          <ToggleGroup
            aria-label="Link sharing"
            disabled={busy}
            value={[sharing]}
            onValueChange={(value) => {
              const next = SHARINGS.find((candidate) => candidate === value[0]);
              if (next !== undefined && next !== sharing) onChange(next);
            }}
            data-cloud-board-sharing-menu
          >
            {SHARINGS.map((option) => (
              <Toggle key={option} value={option} aria-label={SHARING_WORDS[option].title}>
                {SHARING_WORDS[option].short}
              </Toggle>
            ))}
          </ToggleGroup>
        ) : (
          <span className="shrink-0 text-ui-sm text-quiet">{words.short}</span>
        )}
      </div>
      <p className="text-xs text-pretty text-quiet">
        <span className="text-foreground">{words.done}.</span> {words.hint}
      </p>
    </section>
  );
}

/** One of the board's links: what it does, the link to copy, and, to manage, a new one. */
function BoardLinkRow({
  kind,
  link,
  manage,
  busy,
  onNew,
}: {
  readonly kind: CloudBoardLinkKind;
  readonly link: string | null;
  readonly manage: boolean;
  readonly busy: boolean;
  /** Makes the link anew, or makes it where the board has none yet. */
  readonly onNew: () => void;
}) {
  const words = LINK_WORDS[kind];
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    onCopy: () => {
      markBoardGuideStep("invite");
      toastManager.add({ type: "success", title: words.copied });
    },
    onError: () =>
      toastManager.add({
        type: "error",
        title: "Could not copy the link",
        description: "Your browser did not allow it. Select the link and copy it yourself.",
      }),
  });
  return (
    <section className="flex flex-col gap-1.5 px-3 py-2.5" data-cloud-board-link={kind}>
      <div className="flex min-w-0 items-center gap-2.5">
        {kind === "edit" ? (
          <PencilIcon aria-hidden className="size-3.5 shrink-0 text-quiet" />
        ) : (
          <EyeIcon aria-hidden className="size-3.5 shrink-0 text-quiet" />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="text-ui-sm font-medium">{words.title}</h3>
          {link === null ? (
            <p className="font-mono text-2xs text-faint">No {words.name} yet</p>
          ) : (
            <input
              readOnly
              value={link}
              aria-label={words.title}
              className="h-4.5 min-w-0 truncate rounded-xs bg-transparent font-mono text-2xs text-faint outline-none focus-visible:text-foreground"
              // Selected for a keyboard to copy; a finger would get the phone's selection handles.
              onFocus={(event) => {
                if (!window.matchMedia("(pointer: coarse)").matches) event.currentTarget.select();
              }}
              data-cloud-board-invite-link={kind === "edit" ? "" : undefined}
            />
          )}
        </div>
        {manage && link !== null ? (
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={onNew}
            aria-label={`New ${words.name}`}
            data-cloud-board-link-new
          >
            <RefreshCwIcon aria-hidden />
            New link
          </Button>
        ) : null}
        {link === null ? (
          manage ? (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={onNew}
              data-cloud-board-link-on
            >
              Make link
            </Button>
          ) : null
        ) : (
          <Button
            size="xs"
            variant={kind === "edit" ? "default" : "outline"}
            onClick={() => copyToClipboard(link)}
          >
            {isCopied ? <CheckIcon /> : <CopyIcon />}
            {isCopied ? "Copied" : "Copy link"}
          </Button>
        )}
      </div>
      {link === null ? null : <p className="ps-6 text-xs text-pretty text-quiet">{words.hint}</p>}
    </section>
  );
}

/**
 * Asks before removing someone or letting them only view. Where link sharing would still let them
 * back in, it says so and offers to close the links as well, unticked: the choice is the asker's.
 */
function AccessChangeDialog({
  open,
  change,
  sharing,
  also,
  onAlso,
  onOpenChange,
  onConfirm,
}: {
  readonly open: boolean;
  readonly change: AccessChange | null;
  readonly sharing: CloudBoardLinkSharing;
  readonly also: AlsoLinks;
  readonly onAlso: (also: AlsoLinks) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}) {
  if (change === null) return null;
  const { name } = change.guest;
  const removing = change.kind === "remove";
  const note = removing ? removalNote(name, sharing) : demotionNote(name, sharing);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {removing ? `Remove ${name} from this board?` : `Let ${name} only view this board?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {removing
              ? "They can no longer open it. The cards they added are deleted for everyone."
              : "They keep the board but can no longer change it, and their agent stops."}
          </AlertDialogDescription>
          {note === null ? null : <AlertDialogDescription>{note}</AlertDialogDescription>}
        </AlertDialogHeader>
        {note === null ? null : removing ? (
          <div className="px-6 pb-4 text-ui-sm">
            <RadioGroup
              aria-label="What to do about the links"
              value={also}
              onValueChange={(value) =>
                onAlso(value === "close" || value === "renew" ? value : "keep")
              }
              data-cloud-board-remove-links
            >
              <label className="flex items-center gap-2">
                <Radio value="keep" />
                Leave link sharing as it is
              </label>
              <label className="flex items-center gap-2">
                <Radio value="close" />
                Also switch link sharing off
              </label>
              <label className="flex items-center gap-2">
                <Radio value="renew" />
                Or make new links, to share again with the people who should have them
              </label>
            </RadioGroup>
          </div>
        ) : (
          <label className="flex items-center gap-2 px-6 pb-4 text-ui-sm">
            <Checkbox
              checked={also === "close"}
              onCheckedChange={(checked) => onAlso(checked === true ? "close" : "keep")}
              data-cloud-board-demote-links
            />
            Also change link sharing to Can view
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>Cancel</AlertDialogClose>
          <Button variant="destructive" onClick={onConfirm} data-cloud-board-confirm-access>
            {removing ? "Remove person" : "Only view"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

const joinedOn = (at: string) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/**
 * Everyone who has joined the board, those here now first, the viewer marked as you and the
 * maker as such. Whoever manages it switches each other person between editing and viewing, and
 * removes them.
 */
function BoardPeople({
  guests,
  viewer,
  maker,
  online,
  viewers,
  sharing,
  manage,
}: {
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly viewer: string;
  readonly maker: string | undefined;
  readonly online: ReadonlyArray<string>;
  readonly viewers: ReadonlyArray<string>;
  readonly sharing: CloudBoardLinkSharing;
  readonly manage:
    | {
        readonly remove: (guest: ThreadGuest) => void;
        readonly setRole: (guest: ThreadGuest, role: CloudBoardRole) => void;
      }
    | undefined;
}) {
  const people = guests.toSorted(
    (left, right) => Number(online.includes(right.id)) - Number(online.includes(left.id)),
  );
  const sameName = sharedNameIds(guests);
  return (
    <ul className="flex flex-col gap-2" data-cloud-board-people-list>
      {people.map((guest) => {
        const isHere = online.includes(guest.id);
        const role: CloudBoardRole = viewers.includes(guest.id) ? "view" : "edit";
        const changeable = manage !== undefined && guest.id !== viewer && guest.id !== maker;
        const note = linkAccessNote(role, sharing);
        return (
          <li key={guest.id} className="flex min-w-0 items-center gap-3 text-ui-sm">
            <PersonFace
              name={guest.name}
              color={boardCursorColor(guests, guest.id)}
              imageUrl={guest.imageUrl}
              className={cn("size-6 shrink-0 text-2xs", !isHere && "opacity-50")}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate">
                <span className="font-medium">{guest.name}</span>
                {guest.id === viewer ? <span className="text-muted-foreground"> (you)</span> : null}
                {guest.id === maker ? (
                  <span className="text-muted-foreground"> · made it</span>
                ) : null}
                {sameName.has(guest.id) ? (
                  <span className="text-muted-foreground">
                    {" "}
                    · joined {joinedOn(guest.joinedAt)}
                  </span>
                ) : null}
                <span className="ps-2 font-mono text-2xs text-faint">
                  {isHere ? "Here now" : "Away"}
                </span>
              </span>
              {note === null ? null : (
                <span className="block text-xs text-muted-foreground" data-cloud-board-link-access>
                  {note}
                </span>
              )}
            </span>
            {changeable ? (
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      size="xs"
                      variant="ghost-muted"
                      aria-label={`What ${guest.name} can do`}
                      data-cloud-board-person-role
                    />
                  }
                >
                  {role === "view" ? "Can view" : "Can edit"}
                  <ChevronDownIcon />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuRadioGroup
                    value={role}
                    onValueChange={(value) => {
                      if ((value === "edit" || value === "view") && value !== role) {
                        manage.setRole(guest, value);
                      }
                    }}
                  >
                    <MenuRadioItem value="edit" closeOnClick>
                      Can edit
                    </MenuRadioItem>
                    <MenuRadioItem value="view" closeOnClick>
                      Can view
                    </MenuRadioItem>
                  </MenuRadioGroup>
                  <MenuSeparator />
                  <MenuItem
                    variant="destructive"
                    onClick={() => manage.remove(guest)}
                    data-cloud-board-remove-person
                  >
                    Remove from board
                  </MenuItem>
                </MenuPopup>
              </Menu>
            ) : (
              <span className="shrink-0 px-2 text-ui-sm text-muted-foreground">
                {role === "view" ? "Can view" : "Can edit"}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The faces of who is here, as a button that opens who is on the board: you, the others here, and
 * anyone away whose agent is on it, each with the agents they brought. Pressing someone else here,
 * or an agent, follows their view, as in FigJam; pressing them again stops. "Bring everyone here"
 * asks the others to follow this person's view, which each of them chooses to do.
 */
function BoardRosterPopover({
  roster,
  guests,
  label,
  className,
  children,
  ...props
}: {
  readonly roster: ReadonlyArray<BoardRosterPerson>;
  readonly guests: ReadonlyArray<ThreadGuest>;
  readonly label: string;
  readonly className: string;
  readonly children: ReactNode;
} & Record<`data-${string}`, boolean>) {
  const follow = use(BoardFollowContext);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className={cn(
              "relative shrink-0 cursor-pointer items-center -space-x-1.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:after:absolute pointer-coarse:after:-inset-2",
              className,
            )}
            {...props}
          />
        }
      >
        {children}
      </PopoverTrigger>
      <PopoverPopup align="end" sideOffset={8} width="sm">
        <div className="flex flex-col gap-3" data-cloud-board-roster>
          <PopoverTitle>On this board</PopoverTitle>
          <ul className="flex flex-col gap-1">
            {roster.map(({ guest, you, here, agents }) => {
              const color = boardCursorColor(guests, guest.id);
              return (
                <li key={guest.id} className="flex min-w-0 flex-col gap-1" data-roster-person>
                  <RosterRow
                    follow={follow}
                    followKey={you || !here ? null : boardPersonKey(guest.id)}
                    name={guest.name}
                  >
                    <PersonFace
                      name={guest.name}
                      color={color}
                      imageUrl={guest.imageUrl}
                      className={cn("size-6 text-2xs", !here && "opacity-50")}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{guest.name}</span>
                      {you ? <span className="text-muted-foreground"> (you)</span> : null}
                      {here ? null : <span className="text-muted-foreground"> · away</span>}
                    </span>
                  </RosterRow>
                  {agents.length === 0 ? null : (
                    <ul className="flex flex-col gap-1 ps-8">
                      {agents.map((agent) => {
                        const whose = `${you ? "Your" : `${guest.name}'s`} ${agent.kind ?? "agent"}`;
                        return (
                          <li key={agent.id} className="flex min-w-0" data-roster-agent>
                            <RosterRow
                              follow={follow}
                              followKey={boardAgentKey(agent.id)}
                              name={whose}
                            >
                              <AgentFace
                                name={guest.name}
                                color={color}
                                imageUrl={guest.imageUrl}
                                icon={
                                  agent.driver === null
                                    ? null
                                    : (artAgentFor(agent.driver)?.icon ?? null)
                                }
                                label={whose}
                              />
                              <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                            </RosterRow>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          {follow?.onBringEveryone !== undefined && roster.some(({ you, here }) => here && !you) ? (
            <PopoverClose
              render={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={follow.onBringEveryone}
                  data-cloud-board-bring-everyone
                />
              }
            >
              Bring everyone here
            </PopoverClose>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * One person or agent in the list of who is on the board: a button that follows them and closes
 * the list, or a plain row for someone who cannot be followed (you, someone away, off a board).
 */
function RosterRow({
  follow,
  followKey,
  name,
  children,
}: {
  readonly follow: BoardFollow | null;
  readonly followKey: string | null;
  readonly name: string;
  readonly children: ReactNode;
}) {
  const row = "flex w-full min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-ui-sm";
  if (follow === null || followKey === null) return <span className={row}>{children}</span>;
  const followed = follow.following === followKey;
  return (
    <PopoverClose
      render={
        <button
          type="button"
          aria-pressed={followed}
          aria-label={followed ? `Stop following ${name}` : `Follow ${name}`}
          className={cn(
            row,
            "group/follow cursor-pointer text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          )}
          onClick={() => follow.onFollow(followKey)}
          data-roster-follow={followed ? "following" : ""}
        />
      }
    >
      {children}
      {followed ? (
        <BoardChip tone="primary">Following</BoardChip>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground [@media(hover:hover)]:opacity-0 group-hover/follow:opacity-100 group-focus-visible/follow:opacity-100">
          Follow
        </span>
      )}
    </PopoverClose>
  );
}
