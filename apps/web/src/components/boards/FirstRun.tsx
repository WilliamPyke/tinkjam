import { useEffect, useEffectEvent, useRef, useState } from "react";

import { TinkjamLoading } from "../TinkjamLoading";
import { BoardsWelcome } from "./BoardsWelcome";
import { useStartFirstBoard } from "./newBoard";

export function FirstRun() {
  const startFirstBoard = useStartFirstBoard();
  const [failed, setFailed] = useState(false);
  const attempted = useRef(false);
  const start = useEffectEvent(async () => {
    if (attempted.current) return;
    attempted.current = true;
    if (!(await startFirstBoard())) setFailed(true);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- creates a board on the board host after a confirmed sign-up
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the fallback is shown only after the host request finishes
    void start();
  }, []);

  return failed ? <BoardsWelcome /> : <TinkjamLoading label="Starting your first board" />;
}
