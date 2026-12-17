import { useEffect, useState } from "react";

import { TinkjamLoading } from "../TinkjamLoading";
import { Button } from "../ui/button";

const SLOW_AFTER_MS = 8_000;

/** True once a wait has lasted long enough that the screen should say so. */
export function useSlowWait(): boolean {
  const [slow, setSlow] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer, so a long wait gets words and a way forward
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return slow;
}

/**
 * The loading mark, which is wordless while a wait is short. On a slow connection it then says
 * what it is waiting for and offers to load the page again, so nobody watches a still logo.
 */
export function SlowWait({
  label,
  cover = false,
}: {
  readonly label: string;
  readonly cover?: boolean;
}) {
  const slow = useSlowWait();
  return (
    <>
      <TinkjamLoading label={label} cover={cover} />
      {slow ? (
        <div
          className="fixed inset-x-0 top-1/2 z-40 mt-14 flex flex-col items-center gap-3 px-6 text-center"
          data-slow-wait
        >
          <p role="status" className="max-w-sm text-sm text-muted-foreground">
            {label}. This is taking longer than usual. Check your internet connection, or load the
            page again.
          </p>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      ) : null}
    </>
  );
}
