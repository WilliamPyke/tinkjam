import { ROOM_SUMMON_EVERY_MS, type RoomSummon } from "@t3tools/contracts";
import { useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { BoardFloat } from "./BoardChrome";
import { boardPersonKey } from "./roomBoard.logic";

const summonKey = (summon: RoomSummon) => `${summon.guestId}:${summon.at}`;

/**
 * "Bring everyone here" for this person, and the ask from someone else to come to their view: a
 * prompt they answer, which follows that person as the people list does. Nothing moves anyone's
 * view until they choose to go.
 */
export function useBoardSummons({
  summon,
  following,
  onFollow,
  nameOf,
}: {
  /** Sends the ask with this board's view; false when it has none yet. Absent where it cannot. */
  readonly summon: (() => boolean) | undefined;
  /** Whom this board follows, by `boardPersonKey`. */
  readonly following: string | null;
  readonly onFollow: (person: string) => void;
  readonly nameOf: (person: string) => string;
}) {
  const [asked, setAsked] = useState<RoomSummon | null>(null);
  // Each ask is answered once: it stays on the room's stream for a while after.
  const answered = useRef(new Set<string>());
  const askedAt = useRef(Number.NEGATIVE_INFINITY);
  const onSummons = useStableCallback((summons: ReadonlyArray<RoomSummon>) => {
    const next = summons
      .filter((one) => !answered.current.has(summonKey(one)))
      .reduce<RoomSummon | null>(
        (newest, one) => (newest === null || one.at > newest.at ? one : newest),
        null,
      );
    if (next === null) {
      // An ask that ran out, or whose person left, goes.
      if (asked !== null && !summons.some((one) => summonKey(one) === summonKey(asked))) {
        setAsked(null);
      }
      return;
    }
    answered.current.add(summonKey(next));
    setAsked(following === boardPersonKey(next.guestId) ? null : next);
  });
  const bringEveryone =
    summon === undefined
      ? undefined
      : () => {
          const now = Date.now();
          if (now - askedAt.current < ROOM_SUMMON_EVERY_MS) {
            toastManager.add({
              type: "info",
              title: "You asked everyone a moment ago",
              description: "Wait a few seconds to ask again.",
            });
            return;
          }
          if (!summon()) return;
          askedAt.current = now;
          toastManager.add({ type: "success", title: "Asked everyone to come to your view" });
        };
  const name = asked === null ? "" : nameOf(boardPersonKey(asked.guestId));
  const prompt =
    asked === null ? null : (
      <BoardFloat className="gap-2 py-1 ps-3 pe-1 text-xs" data-board-summon>
        <span role="status">{name} wants to show you something</span>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            const person = boardPersonKey(asked.guestId);
            setAsked(null);
            if (following !== person) onFollow(person);
          }}
        >
          Go to {name}'s view
        </Button>
        <Button size="xs" variant="ghost" onClick={() => setAsked(null)}>
          Dismiss
        </Button>
      </BoardFloat>
    );
  return { onSummons, bringEveryone, prompt };
}
