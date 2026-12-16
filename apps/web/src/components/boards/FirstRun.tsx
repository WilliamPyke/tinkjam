import * as Schema from "effect/Schema";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";

import { TinkjamLoading } from "../TinkjamLoading";
import { BoardsWelcome } from "./BoardsWelcome";
import { useStartFirstBoard } from "./newBoard";

// Per install: the desktop app starts a first board once, so deleting it does not bring another.
const OFFERED_KEY = "t3code:first-run-offered:v1";

export const readFirstRunOffered = () => {
  try {
    return getLocalStorageItem(OFFERED_KEY, Schema.Boolean) === true;
  } catch {
    return false;
  }
};

export function FirstRun() {
  const startFirstBoard = useStartFirstBoard();
  const [failed, setFailed] = useState(false);
  const attempted = useRef(false);
  const start = useEffectEvent(async () => {
    if (attempted.current) return;
    attempted.current = true;
    try {
      setLocalStorageItem(OFFERED_KEY, true, Schema.Boolean);
    } catch {}
    if (!(await startFirstBoard())) setFailed(true);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- creates a board on the board host after a confirmed sign-up
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the fallback is shown only after the host request finishes
    void start();
  }, []);

  return failed ? <BoardsWelcome /> : <TinkjamLoading label="Starting your first board" />;
}
