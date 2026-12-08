import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";
import type { RuntimeMode, ScopedThreadRef } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { FolderIcon, LaptopIcon, LockIcon, ShieldIcon, UsersIcon } from "lucide-react";
import type { ReactNode } from "react";

import { guestShareLocation, guestSharesAtom } from "~/guest/guestShares";
import { cn } from "~/lib/utils";
import type { ProviderInstanceEntry } from "~/providerInstances";
import {
  useQuietThreadProjection,
  useQuietThreadShell,
  useQuietThreadShells,
} from "~/state/entities";

import { boardPaint } from "../boards/boardsHome.logic";
import { BOARD_ACCESS_SHORT } from "../room/boardAccess.logic";
import { roomBoardLocation } from "../room/roomBoardNavigation";
import { paintSwatchClassName } from "../room/RoomNoteColor";
import { ScrollArea } from "../ui/scroll-area";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { boardsHoldingChat, chatFilesChanged, shortFilePath } from "./simpleChatPanel.logic";

// As many files as fit without pushing the boards out of sight; the rest open with the changes.
const FILES_SHOWN = 6;

function Section({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count?: number;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5 px-4 pt-5 first:pt-4">
      <h2 className="flex items-baseline gap-2 text-ui-sm font-medium text-foreground">
        {title}
        {count === undefined ? null : (
          <span className="font-mono text-2xs font-normal text-faint tabular-nums">{count}</span>
        )}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-6.5 items-center gap-2 text-ui-sm">
      <dt className="w-18 shrink-0 text-quiet">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center gap-1.5 text-foreground [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-quiet">
        {children}
      </dd>
    </div>
  );
}

/**
 * Simple's panel beside a chat: which agent it is, where it runs, what it may do and who sees it,
 * the files it changed, and the boards it is on. It shows; nothing here sends anything.
 */
export function SimpleChatPanel({
  threadRef,
  isServerThread,
  agent,
  model,
  runsOn,
  runtimeMode,
  folder,
  checkpoints,
  onOpenChanges,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly isServerThread: boolean;
  readonly agent: ProviderInstanceEntry | null;
  /** The model's name as its agent lists it. */
  readonly model: string | null;
  /** The computer the agent runs on, by name. */
  readonly runsOn: string;
  readonly runtimeMode: RuntimeMode;
  readonly folder: string | null;
  readonly checkpoints: ReadonlyArray<ThreadCheckpointSummary>;
  readonly onOpenChanges?: (() => void) | undefined;
}) {
  const shell = useQuietThreadShell(isServerThread ? threadRef : null);
  const shells = useQuietThreadShells();
  const roomLink =
    useQuietThreadProjection(isServerThread ? threadRef : null)?.projection.thread.roomLink ?? null;
  const joined = useAtomValue(guestSharesAtom);
  const room = joined.find((share) => share.shareId === roomLink?.shareId) ?? null;
  const ownBoards = boardsHoldingChat(threadRef, shells);
  const changed = chatFilesChanged(checkpoints);
  const onBoard =
    ownBoards.length > 0 ||
    room !== null ||
    shell?.hasRoomBoard === true ||
    shell?.roomLinked === true;
  const shared = onBoard || shell?.guestShared === true;
  // An older Tinkjam Sync does not say whether a chat shows on a board: then the row is left out.
  const seenBy = shared
    ? onBoard
      ? "People on its board"
      : "People with its link"
    : !isServerThread || shell?.roomLinked === false
      ? "Only you"
      : null;
  const hidden = Math.max(0, changed.count - Math.min(FILES_SHOWN, changed.files.length));

  return (
    <aside
      aria-label="About this chat"
      className="flex w-72 shrink-0 flex-col border-l border-rule bg-background"
      data-simple-chat-panel
    >
      <ScrollArea scrollFade className="min-h-0 flex-1">
        <div className="flex flex-col pb-5">
          <Section title="This chat">
            <dl className="flex flex-col">
              {agent === null ? null : (
                <Row label="Agent">
                  <ProviderInstanceIcon
                    driverKind={agent.driverKind}
                    displayName={agent.displayName}
                    acpRegistryAgentId={agent.acpRegistryAgentId}
                    acpRegistryIconUrl={agent.acpRegistryIconUrl}
                    showBadge={false}
                    iconClassName="size-3.5"
                  />
                  <span className="min-w-0 truncate">{agent.displayName}</span>
                  {model === null ? null : (
                    <span className="min-w-0 truncate font-mono text-2xs text-faint">{model}</span>
                  )}
                </Row>
              )}
              <Row label="Runs on">
                <LaptopIcon aria-hidden />
                <span className="min-w-0 truncate">{runsOn}</span>
              </Row>
              <Row label="May">
                <ShieldIcon aria-hidden />
                <span className="min-w-0 truncate">{BOARD_ACCESS_SHORT[runtimeMode]}</span>
              </Row>
              {folder === null ? null : (
                <Row label="Folder">
                  <FolderIcon aria-hidden />
                  <span className="min-w-0 truncate font-mono text-xs">{folder}</span>
                </Row>
              )}
              {seenBy === null ? null : (
                <Row label="Seen by">
                  {shared ? <UsersIcon aria-hidden /> : <LockIcon aria-hidden />}
                  <span className="min-w-0 truncate" data-simple-chat-seen-by>
                    {seenBy}
                  </span>
                </Row>
              )}
            </dl>
          </Section>

          {changed.files.length === 0 ? null : (
            <Section title="Files changed" count={changed.count}>
              <ul className="flex flex-col" data-simple-chat-files>
                {changed.files.slice(0, FILES_SHOWN).map((file) => (
                  <li
                    key={file.path}
                    className="flex h-7.5 items-center gap-2 border-b border-rule font-mono text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate text-body">
                      {shortFilePath(file.path)}
                    </span>
                    <span className="shrink-0 text-diff-addition-foreground tabular-nums">
                      +{file.additions}
                    </span>
                    <span className="w-7 shrink-0 text-end text-diff-deletion-foreground tabular-nums">
                      -{file.deletions}
                    </span>
                  </li>
                ))}
              </ul>
              {hidden > 0 || onOpenChanges !== undefined ? (
                <button
                  type="button"
                  className={cn(
                    "flex h-7 items-center self-start rounded-sm font-mono text-xs text-faint outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    onOpenChanges !== undefined && "cursor-pointer hover:text-foreground",
                  )}
                  disabled={onOpenChanges === undefined}
                  onClick={onOpenChanges}
                  data-simple-chat-files-more
                >
                  {hidden > 0 ? `${hidden} more` : "See the changes"}
                </button>
              ) : null}
            </Section>
          )}

          {ownBoards.length === 0 && room === null ? null : (
            <Section title="On boards">
              <ul className="-mx-1.5 flex flex-col" data-simple-chat-boards>
                {ownBoards.map((board) => (
                  <li key={board.id}>
                    <Link
                      {...roomBoardLocation(scopeThreadRef(board.environmentId, board.id))}
                      className="flex h-7.5 items-center gap-2.5 rounded-md px-1.5 text-ui-sm text-body outline-none hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-2.25 shrink-0 rounded-xs ring-1 ring-inset ring-board-ring-strong",
                          paintSwatchClassName(
                            boardPaint({ key: `own:${board.environmentId}:${board.id}` }),
                          ),
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">{board.title}</span>
                    </Link>
                  </li>
                ))}
                {room === null ? null : (
                  <li>
                    <Link
                      {...guestShareLocation(room)}
                      className="flex h-7.5 items-center gap-2.5 rounded-md px-1.5 text-ui-sm text-body outline-none hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-2.25 shrink-0 rounded-xs ring-1 ring-inset ring-board-ring-strong",
                          paintSwatchClassName(boardPaint({ key: `joined:${room.shareId}` })),
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">{room.title}</span>
                    </Link>
                  </li>
                )}
              </ul>
            </Section>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
