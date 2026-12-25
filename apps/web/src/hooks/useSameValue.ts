import { useState } from "react";

/**
 * `next`, or the value given before it while the two say the same as JSON. Live data arrives as new
 * objects each time; this keeps what did not change from rendering everything that reads it.
 */
export function useSameValue<Value>(next: Value): Value {
  const [kept, keep] = useState(next);
  if (kept === next || JSON.stringify(kept) === JSON.stringify(next)) return kept;
  keep(() => next);
  return next;
}
