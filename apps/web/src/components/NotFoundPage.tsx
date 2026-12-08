import { Link } from "@tanstack/react-router";

import { TinkjamMark } from "./TinkjamLogo";
import { Button } from "./ui/button";
import { SidebarInset } from "./ui/sidebar";

function NotFoundContent() {
  return (
    <div className="flex max-w-sm flex-col items-center text-center" data-not-found>
      <TinkjamMark aria-hidden className="size-8" />
      <h1 className="mt-4 font-heading text-base font-medium tracking-tight text-foreground">
        This page does not exist.
      </h1>
      <p className="mt-1 text-ui-sm text-muted-foreground">
        The link may be cut short, or what it led to was deleted.
      </p>
      <div className="mt-5">
        <Button render={<Link to="/" replace />}>Go to your boards</Button>
      </div>
    </div>
  );
}

/** An address that leads nowhere, on its own. */
export function NotFoundPage() {
  return (
    <main className="flex h-dvh min-w-0 flex-1 items-center justify-center bg-background p-6 text-foreground">
      <NotFoundContent />
    </main>
  );
}

/** An address that leads nowhere, beside the sidebar. */
export function ShellNotFoundPage() {
  return (
    <SidebarInset className="h-dvh min-h-0">
      <div className="flex flex-1 items-center justify-center p-6">
        <NotFoundContent />
      </div>
    </SidebarInset>
  );
}
