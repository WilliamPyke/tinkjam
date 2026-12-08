import type { ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";

import { WorkspacePageHeader } from "./WorkspacePageHeader";

/**
 * The bar across the top of a page: its name, a short fact about it in mono, and the page's own
 * actions at the end. Every page beside the sidebar opens with one.
 */
export function PageTopBar({
  title,
  meta,
  children,
}: {
  readonly title: ReactNode;
  /** One short fact: "7 boards", "3 need you". */
  readonly meta?: ReactNode;
  /** The page's actions, at the end of the bar. */
  readonly children?: ReactNode;
}) {
  return (
    <WorkspacePageHeader
      electron={isElectron}
      className="sticky top-0 z-20 gap-2 border-b border-rule bg-sidebar"
      data-page-top-bar
    >
      <h1 className="shrink-0 text-ui-sm font-medium text-foreground">{title}</h1>
      {meta === undefined || meta === null ? null : (
        <p
          className={cn(
            "min-w-0 shrink truncate font-mono text-2xs text-faint",
            // On a phone the page's actions need the room.
            children === undefined ? null : "max-sm:hidden",
          )}
        >
          {meta}
        </p>
      )}
      {children === undefined ? null : (
        <div className="ms-auto flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
          {children}
        </div>
      )}
    </WorkspacePageHeader>
  );
}
