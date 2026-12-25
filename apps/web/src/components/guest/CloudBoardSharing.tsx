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
  LogOutIcon,
  RefreshCwIcon,
  Trash2Icon,
  UsersIcon,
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
import { type BoardFollow, BoardFollowContext } from "../room/boardFollow";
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
    hint: "Anyone with the link can edit. Only you can start your agent.",
  },
  view: {
    name: "view-only link",
    title: "View-only link",
    copied: "View-only link copied",
    hint: "Anyone with the link can look.",
  },
};

const SHARING_WORDS: Record<
  CloudBoardLinkSharing,
  { readonly short: string; readonly title: string; readonly done: string }
> = {
  edit: {
    short: "Can edit",
    title: "Anyone with the link can edit",
    done: "Anyone with the link can edit",
  },
  view: {
    short: "Can view",
    title: "Anyone with the link can view",
    done: "Anyone with the link can view",
  },
  off: {
    short: "Off",
    title: "Off: only people already on this board",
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
  const { copyToClipboard } = useCopyToClipboard({
    onCopy: () => {
      markBoardGuideStep("invite");
      toastManager.add({
        type: "success",
        title: "Invite link copied",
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
  // Said beside the link in the panel: the panel covers the corner where a toast would show.
  const [made, setMade] = useState<MadeLink | null>(null);
  const openChange = (next: boolean) => {
    if (!next) setMade(null);
    setOpen(next);
  };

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
      setBusy(true);
      const result = await setCloudBoardLink(share, kind, true);
      setBusy(false);
      setMade({
        kind,
        replaced: current !== null,
        failed: typeof result === "string" ? result : null,
      });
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
        data-board-wide-only
      >
        {here
          .slice(0, 4)
          .map((guest, index) =>
            faceOf(
              guest,
              cn("size-7 text-xs ring-2 ring-background", index > 1 && "@max-[66rem]/board:hidden"),
            ),
          )}
        {here.length > 4 ? (
          <span className="inline-grid size-7 place-items-center rounded-full bg-muted text-2xs font-semibold text-muted-foreground ring-2 ring-background @max-[66rem]/board:hidden">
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
          <span className="inline-grid h-6 min-w-6 place-items-center rounded-full bg-muted px-1 text-2xs font-semibold text-muted-foreground tabular-nums ring-2 ring-background">
            +{here.length - 2}
          </span>
        ) : null}
      </BoardRosterPopover>
    );
  const shareMark: ReactNode = (
    <>
      {here.length === 0 ? (
        <UsersIcon aria-hidden />
      ) : (
        <UsersIcon aria-hidden className="@xl/board:hidden" />
      )}
      <span className="@max-xl/board:hidden">Share</span>
    </>
  );
  const shareBody: ReactNode = (
    <div className="flex flex-col gap-5">
      <LinkSharingSetting
        sharing={linkSharing}
        manage={controls.changeLinks}
        busy={busy}
        onChange={changeSharing}
      />
      {linkSharing === "off" ? null : (
        <div className="flex flex-col gap-4">
          {linkSharing === "edit" && links.edit !== undefined ? (
            <BoardLinkRow
              kind="edit"
              link={editLink}
              manage={controls.changeLinks}
              busy={busy}
              made={made?.kind === "edit" ? made : null}
              onNew={() => newLink("edit", links.edit ?? null)}
            />
          ) : null}
          <BoardLinkRow
            kind="view"
            link={links.view === null ? null : cloudBoardLink(share, links.view)}
            manage={controls.changeLinks}
            busy={busy}
            made={made?.kind === "view" ? made : null}
            onNew={() => newLink("view", links.view)}
          />
        </div>
      )}
      {controls.allowCopies ? (
        <label className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold">Allow copies</span>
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
      <div className="flex flex-col gap-3 pt-2">
        <p className="text-sm font-semibold" data-cloud-board-people-count>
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
    </div>
  );
  const shareTitle = (
    <span className="font-heading text-xl leading-tight font-semibold tracking-brand">
      Share this board
    </span>
  );

  return (
    <span className="flex min-w-0 items-center justify-end gap-1">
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
        // Not drawn: Share is the one way in. The board menu's "Copy invite link" presses this.
        <button
          type="button"
          hidden
          onClick={() => copyToClipboard(editLink)}
          data-cloud-board-invite
        />
      )}
      {faces}
      {phoneFaces}
      {asSheet ? (
        <Dialog open={open} onOpenChange={openChange}>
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
        <Popover open={open} onOpenChange={openChange}>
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
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Link sharing</h3>
        {manage ? null : (
          <span className="shrink-0 text-sm text-muted-foreground">{words.short}</span>
        )}
      </div>
      {manage ? (
        <ToggleGroup
          aria-label="Link sharing"
          className="w-full"
          disabled={busy}
          value={[sharing]}
          onValueChange={(value) => {
            const next = SHARINGS.find((candidate) => candidate === value[0]);
            if (next !== undefined && next !== sharing) onChange(next);
          }}
          data-cloud-board-sharing-menu
        >
          {SHARINGS.map((option) => (
            <Toggle
              key={option}
              value={option}
              className="flex-1"
              aria-label={SHARING_WORDS[option].title}
            >
              {SHARING_WORDS[option].short}
            </Toggle>
          ))}
        </ToggleGroup>
      ) : null}
      {/* Each link says who it lets in; with none shown, this says why. */}
      {sharing === "off" ? (
        <p className="text-sm text-pretty text-muted-foreground">
          Only people already on this board can open it. Turning sharing on brings back the same
          links.
        </p>
      ) : null}
    </section>
  );
}

/** One of the board's links: what it does, the link to copy, and, to manage, a new one. */
/** How making a link went, said beside that link. */
interface MadeLink {
  readonly kind: CloudBoardLinkKind;
  /** An older link stopped working. */
  readonly replaced: boolean;
  readonly failed: string | null;
}

function BoardLinkRow({
  kind,
  link,
  manage,
  busy,
  made,
  onNew,
}: {
  readonly kind: CloudBoardLinkKind;
  readonly link: string | null;
  readonly manage: boolean;
  readonly busy: boolean;
  readonly made: MadeLink | null;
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
    <section className="flex flex-col gap-2" data-cloud-board-link={kind}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{words.title}</h3>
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
      </div>
      {link === null ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">No {words.name} yet.</p>
          {manage ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={onNew}
              data-cloud-board-link-on
            >
              Make link
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex min-w-0 items-center gap-2">
            <input
              readOnly
              value={link}
              aria-label={words.title}
              className="h-9 min-w-0 flex-1 truncate rounded-lg border bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring sm:h-8"
              // Selected for a keyboard to copy; a finger would get the phone's selection handles.
              // Either way the field scrolls back to the link's start, cut off at its end.
              onFocus={(event) => {
                const field = event.currentTarget;
                if (window.matchMedia("(pointer: coarse)").matches) field.setSelectionRange(0, 0);
                else field.select();
                requestAnimationFrame(() => {
                  field.scrollLeft = 0;
                });
              }}
              data-cloud-board-invite-link={kind === "edit" ? "" : undefined}
            />
            <Button variant="outline" onClick={() => copyToClipboard(link)}>
              {isCopied ? <CheckIcon /> : <CopyIcon />}
              {isCopied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="text-xs text-pretty text-muted-foreground">{words.hint}</p>
        </>
      )}
      {made === null ? null : made.failed === null ? (
        <p
          role="status"
          className="flex items-center gap-1.5 text-xs font-medium text-success-foreground"
          data-cloud-board-link-made
        >
          <CheckIcon aria-hidden className="size-3.5 shrink-0" />
          {made.replaced ? "This link is new. The old one no longer works." : "The link is ready."}
        </p>
      ) : (
        <p role="alert" className="text-xs text-pretty text-destructive">
          The link was not made. {made.failed}
        </p>
      )}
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
          <div className="px-6 pb-4 text-sm">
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
          <label className="flex items-center gap-2 px-6 pb-4 text-sm">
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
    <ul className="flex flex-col gap-3" data-cloud-board-people-list>
      {people.map((guest) => {
        const isHere = online.includes(guest.id);
        const role: CloudBoardRole = viewers.includes(guest.id) ? "view" : "edit";
        const changeable = manage !== undefined && guest.id !== viewer && guest.id !== maker;
        const note = linkAccessNote(role, sharing);
        return (
          <li key={guest.id} className="flex min-w-0 items-center gap-3 text-sm">
            <span className="relative shrink-0">
              <PersonFace
                name={guest.name}
                color={boardCursorColor(guests, guest.id)}
                imageUrl={guest.imageUrl}
                className={cn("size-8 text-sm", !isHere && "opacity-50")}
              />
              {isHere ? (
                <span
                  aria-hidden
                  className="absolute -end-0.5 -bottom-0.5 size-3 rounded-full border-2 border-popover bg-success"
                />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">
                <span className="font-semibold">{guest.name}</span>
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
                {!isHere ? <span className="text-muted-foreground"> · away</span> : null}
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
              <span className="shrink-0 px-2 text-sm text-muted-foreground">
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
  const row = "flex w-full min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-sm";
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
