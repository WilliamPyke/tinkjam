import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { CloudPageVersion } from "@t3tools/contracts";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { LazyChatMarkdown } from "../LazyChatMarkdown";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  type BoardPageHistory,
  pageVersionCount,
  pageVersionDetail,
  pageVersionLine,
  pageVersionMark,
} from "./pageHistory.logic";
import { ArtifactPage } from "./RoomBoardArtifact";
import { type BoardPeople, isBoardHtmlArtifact } from "./roomBoard.logic";

const stopPointer = (event: PointerEvent) => event.stopPropagation();

/** Pages read this session, by page and version; a version an agent's turn rewrote reads again. */
const pagesRead = new Map<string, string>();
const PAGES_READ_MAX = 200;
const readKey = (noteId: string, version: CloudPageVersion) =>
  `${noteId}\n${version.id}\n${version.at}`;
const keepRead = (key: string, body: string) => {
  pagesRead.set(key, body);
  const oldest = pagesRead.keys().next();
  if (pagesRead.size > PAGES_READ_MAX && oldest.done !== true) pagesRead.delete(oldest.value);
};

type Listed =
  | { readonly state: "loading" }
  | { readonly state: "problem"; readonly problem: string }
  | { readonly state: "ready"; readonly versions: ReadonlyArray<CloudPageVersion> };

/**
 * A page's history over the dimmed board: the chosen version where the page is read, the ones
 * before it behind, every version by time beside it, and a bar to step, restore and close.
 * Stepping shows a version to this person only; nothing is written until Restore.
 */
export default function PageHistory({
  history,
  noteId,
  title,
  people,
  current,
  finalFocus,
  onClose,
}: {
  readonly history: BoardPageHistory;
  readonly noteId: string;
  readonly title: string | undefined;
  readonly people: BoardPeople;
  /** What tells the page as it is now from the page it was, so the list is read again. */
  readonly current: string;
  readonly finalFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}) {
  const [listed, setListed] = useState<Listed>({ state: "loading" });
  const [chosen, setChosen] = useState<string | null>(null);
  const [failed, setFailed] = useState<Readonly<Record<string, string>>>({});
  // Counts pages read into `pagesRead`, so the one waited for draws when it arrives.
  const [, setRead] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // When the list was read, so "Today" stays put while it is open.
  const [now, setNow] = useState(() => new Date(Date.now()));
  // The step buttons are never disabled outright: one that was would drop focus, and the keys with it.
  const asked = useRef(new Set<string>());
  const popup = useRef<HTMLDivElement>(null);

  const read = async (version: CloudPageVersion) => {
    const key = readKey(noteId, version);
    if (pagesRead.has(key) || asked.current.has(key)) return;
    asked.current.add(key);
    const answer = await history.version(noteId, version.id);
    asked.current.delete(key);
    if ("value" in answer) keepRead(key, answer.value.body);
    else setFailed((before) => ({ ...before, [key]: answer.problem }));
    setRead((count) => count + 1);
  };
  const load = useStableCallback(async (note: string, _page: string) => {
    const answer = await history.list(note);
    if ("problem" in answer) return setListed({ state: "problem", problem: answer.problem });
    const { versions } = answer.value;
    setNow(new Date(Date.now()));
    setListed({ state: "ready", versions });
    const shown = versions.find((version) => version.id === chosen) ?? versions[0];
    if (shown !== undefined) void read(shown);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the page's versions from the board host as this opens, and again when the page changes under it
  useEffect(() => {
    void load(noteId, current);
  }, [load, noteId, current]);

  const versions = listed.state === "ready" ? listed.versions : [];
  const found = versions.findIndex((version) => version.id === chosen);
  const index = found === -1 ? 0 : found;
  const version = versions[index];
  const key = version === undefined ? null : readKey(noteId, version);
  const body = key === null ? undefined : pagesRead.get(key);
  const unread = key === null ? undefined : failed[key];
  const step = (to: number) => {
    const next = versions[to];
    if (next === undefined) return;
    setChosen(next.id);
    setProblem(null);
    void read(next);
  };
  const retry = () => {
    if (version === undefined || key === null) return;
    setFailed(({ [key]: _gone, ...rest }) => rest);
    void read(version);
  };
  const restore = async () => {
    if (version === undefined || index === 0 || restoring) return;
    setRestoring(true);
    const answer = await history.restore(noteId, version.id);
    setRestoring(false);
    if ("problem" in answer) return setProblem(answer.problem);
    toastManager.add({
      type: "success",
      title: "Version restored",
      description: "The versions after it are still in History.",
    });
    onClose();
  };
  const name = title?.trim() ?? "";
  const behind = Math.min(3, versions.length - 1 - index);

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          // In the app this dialog counts as nested, and a nested backdrop is not drawn unless forced.
          forceRender
          className="fixed inset-0 z-50 bg-foreground/35 dark:bg-background/75"
          onPointerDown={stopPointer}
        />
        <DialogPrimitive.Popup
          ref={popup}
          aria-label={name === "" ? "History" : `History of ${name}`}
          finalFocus={finalFocus}
          className="fixed inset-0 z-50 flex flex-col outline-none"
          data-page-history
          onPointerDown={stopPointer}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-history-part]")) {
              return;
            }
            onClose();
          }}
          onKeyDown={(event) => {
            // Escape is the dialog's own; every other key stays out of the board under it.
            if (event.key === "Escape") return;
            event.stopPropagation();
            if (event.key === "ArrowLeft") step(index + 1);
            else if (event.key === "ArrowRight") step(index - 1);
            else return;
            event.preventDefault();
          }}
        >
          <div className="flex min-h-0 flex-1 items-center justify-center gap-6 px-6 pt-14 pb-4">
            <div className="relative flex h-full max-h-[46rem] min-h-0 w-full max-w-4xl flex-col">
              {Array.from({ length: behind }, (_, at) => (
                <div
                  key={at}
                  aria-hidden
                  className="absolute h-10 rounded-t-board border border-b-0 border-board-hairline bg-card"
                  style={{
                    top: `${-(at + 1) * 0.75}rem`,
                    insetInline: `${(at + 1) * 1.25}rem`,
                    opacity: 0.8 - at * 0.2,
                    zIndex: -1 - at,
                  }}
                />
              ))}
              <section
                data-history-part
                aria-label={
                  version === undefined ? "Version" : pageVersionLine(version, people, now)
                }
                className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-board border border-board-hairline bg-card text-card-foreground shadow-board"
              >
                <p className="shrink-0 truncate px-8 pt-6 pb-3 text-xs text-muted-foreground">
                  {[name, version === undefined ? "" : pageVersionCount(index, versions.length)]
                    .filter((part) => part !== "")
                    .join(" · ")}
                </p>
                {listed.state === "problem" ? (
                  <div className="flex flex-col items-start gap-2 px-8 pb-6">
                    <p role="alert" className="text-sm text-muted-foreground">
                      {listed.problem}
                    </p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setListed({ state: "loading" });
                        void load(noteId, current);
                      }}
                    >
                      Try again
                    </Button>
                  </div>
                ) : unread !== undefined ? (
                  <div className="flex flex-col items-start gap-2 px-8 pb-6">
                    <p role="alert" className="text-sm text-muted-foreground">
                      {unread}
                    </p>
                    <Button size="sm" variant="ghost" onClick={retry}>
                      Try again
                    </Button>
                  </div>
                ) : body === undefined || version === undefined ? (
                  <p role="status" className="px-8 pb-6 text-sm text-muted-foreground">
                    {listed.state === "ready" && versions.length === 0
                      ? "This page has no versions yet."
                      : "Loading…"}
                  </p>
                ) : isBoardHtmlArtifact(body) ? (
                  <div className="flex min-h-0 flex-1 flex-col border-t border-board-hairline">
                    <ArtifactPage
                      key={version.id}
                      body={body}
                      active
                      marking={undefined}
                      links={undefined}
                      onRelease={() => popup.current?.focus()}
                      title={title}
                    />
                  </div>
                ) : (
                  <div data-page-version-text className="min-h-0 flex-1 overflow-auto px-8 pb-6">
                    <LazyChatMarkdown text={body} cwd={undefined} />
                  </div>
                )}
              </section>
            </div>
            {versions.length === 0 ? null : (
              <nav
                data-history-part
                aria-label="Versions"
                className="flex max-h-full w-40 shrink-0 flex-col overflow-y-auto rounded-2xl border border-board-hairline bg-card px-2 py-2 text-card-foreground shadow-board max-sm:hidden"
              >
                {versions.map((each, at) => (
                  <button
                    key={each.id}
                    type="button"
                    aria-current={at === index ? "true" : undefined}
                    aria-label={`${pageVersionMark(each.at, now, at === 0)}, ${pageVersionCount(at, versions.length)}`}
                    className={cn(
                      "group/mark flex shrink-0 cursor-pointer items-center justify-end gap-3 rounded-md py-1.5 ps-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                      at === index
                        ? "font-semibold text-foreground"
                        : "text-foreground/70 hover:text-foreground",
                    )}
                    onClick={() => step(at)}
                  >
                    {pageVersionMark(each.at, now, at === 0)}
                    <span
                      aria-hidden
                      className={cn(
                        "h-0.5 shrink-0 rounded-full",
                        at === index ? "w-7 bg-primary" : "w-4 bg-foreground/50",
                      )}
                    />
                  </button>
                ))}
              </nav>
            )}
          </div>
          <div className="flex shrink-0 justify-center px-4 pb-6">
            <div
              data-history-part
              className="flex max-w-full min-w-0 items-center gap-1 rounded-2xl border border-board-hairline bg-card p-2 text-card-foreground shadow-board"
            >
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Previous version"
                      aria-disabled={index >= versions.length - 1}
                      onClick={() => step(index + 1)}
                    />
                  }
                >
                  <ChevronLeftIcon />
                </TooltipTrigger>
                <TooltipPopup side="top">Previous version (←)</TooltipPopup>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Next version"
                      aria-disabled={index === 0}
                      onClick={() => step(index - 1)}
                    />
                  }
                >
                  <ChevronRightIcon />
                </TooltipTrigger>
                <TooltipPopup side="top">Next version (→)</TooltipPopup>
              </Tooltip>
              <div className="flex min-w-0 flex-1 flex-col px-2 sm:min-w-56">
                <p className="truncate text-sm font-medium">
                  {version === undefined ? "History" : pageVersionLine(version, people, now)}
                </p>
                {problem !== null ? (
                  <p role="alert" className="truncate text-xs text-destructive">
                    {problem}
                  </p>
                ) : version === undefined || pageVersionDetail(version, now) === null ? null : (
                  <p className="max-w-80 truncate text-xs text-muted-foreground">
                    {pageVersionDetail(version, now)}
                  </p>
                )}
              </div>
              {history.canRestore ? (
                <Button
                  size="sm"
                  disabled={index === 0 || body === undefined || restoring}
                  onClick={() => void restore()}
                >
                  {restoring ? "Restoring…" : "Restore this version"}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
