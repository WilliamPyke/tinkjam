import type * as Cause from "effect/Cause";

const said = (defect: unknown): string =>
  typeof defect === "string"
    ? defect
    : typeof defect === "object" && defect !== null && "message" in defect
      ? String(defect.message)
      : "";

/**
 * Whether a call to the person's computer failed because its Tinkjam Sync predates the method:
 * a server answers a method it does not know with the defect `Unknown request tag: <method>`.
 * Any other failure says nothing about its age: the computer may only be away.
 */
export const syncLacksMethod = (cause: Cause.Cause<unknown>): boolean =>
  cause.reasons.some(
    (reason) => reason._tag === "Die" && said(reason.defect).includes("Unknown request tag"),
  );
