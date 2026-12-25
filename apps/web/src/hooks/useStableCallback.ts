import { useInsertionEffect, useRef, useState } from "react";

/** Call only from handlers and effects; render sees the previous commit's fn. */
export function useStableCallback<Args extends ReadonlyArray<unknown>, Result>(
  fn: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(fn);
  // Insertion effects run before every layout effect in the commit, so a
  // child's layout effect already calls this render's fn.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- updates the ref during commit, before any layout effect can call the stable callback
  useInsertionEffect(() => {
    latest.current = fn;
  });
  const [stable] = useState(
    () =>
      (...args: Args) =>
        latest.current(...args),
  );
  return stable;
}

/** `useStableCallback` for several at once, by name. The names stay the same at every render. */
export function useStableCallbacks<
  Fns extends Readonly<Record<string, (...args: never[]) => unknown>>,
>(fns: Fns): Fns {
  const latest = useRef(fns);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- updates the ref during commit, before any layout effect can call a stable callback
  useInsertionEffect(() => {
    latest.current = fns;
  });
  const [stable] = useState(
    () =>
      Object.fromEntries(
        Object.keys(fns).map((name) => [
          name,
          (...args: never[]) => latest.current[name]?.(...args),
        ]),
      ) as Fns,
  );
  return stable;
}
