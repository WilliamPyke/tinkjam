import type {
  CloudDeckCopyResult,
  CloudDeckHistory,
  CloudDeckRestoreResult,
  CloudDeckVersion,
  CloudDeckVersionSlides,
} from "@t3tools/contracts";

export type SlideHistoryAnswer<A> = { readonly value: A } | { readonly problem: string };

/** What a slide's save answers when the board refused it as made before a restore of its deck. */
export const SLIDE_RESTORED_SINCE = "restored-since";

/** Says that this person's last changes gave way to a restore, and who restored, when known. */
export const slideRestoredNotice = (by: string | null | undefined): string =>
  by === null || by === undefined
    ? "This deck was restored to an earlier version. Your last changes were not kept."
    : `${by} restored an earlier version of this deck. Your last changes were not kept.`;

/** One deck's saved versions, where the board keeps them; absent where it cannot. */
export interface SlideDeckHistory {
  readonly list: () => Promise<SlideHistoryAnswer<CloudDeckHistory>>;
  readonly version: (id: string) => Promise<SlideHistoryAnswer<CloudDeckVersionSlides>>;
  readonly save: (name: string) => Promise<SlideHistoryAnswer<CloudDeckHistory>>;
  readonly restore: (id: string) => Promise<SlideHistoryAnswer<CloudDeckRestoreResult>>;
  readonly copy: (id: string) => Promise<SlideHistoryAnswer<CloudDeckCopyResult>>;
  readonly forget: (id: string) => Promise<SlideHistoryAnswer<CloudDeckHistory>>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86_400_000;
const two = (value: number) => String(value).padStart(2, "0");
const dayOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** When a version was kept, in the viewer's own time: "Today 14:05", "Mon 3 Nov 09:12". */
export function slideVersionWhen(at: string, now: Date): string {
  const date = new Date(at);
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`;
  const days = Math.round((dayOf(now) - dayOf(date)) / DAY_MS);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  if (days > 0 && days < 7) return `${DAYS[date.getDay()]} ${day} ${time}`;
  return date.getFullYear() === now.getFullYear()
    ? `${day} ${time}`
    : `${day} ${date.getFullYear()} ${time}`;
}

/** A version's line in the list: when, and who changed the deck since the version before. */
export function slideVersionLine(version: CloudDeckVersion, now: Date): string {
  const when = slideVersionWhen(version.at, now);
  const names = [...new Set(version.by)].filter((name) => name.trim() !== "");
  return names.length === 0 ? when : `${when} · ${names.join(", ")}`;
}

/** What restoring a version does to the deck as it is now, counted as the board host will. */
export interface SlideRestorePlan {
  readonly changed: number;
  readonly added: number;
  readonly removed: number;
  readonly kept: number;
  readonly reordered: boolean;
}

export function slideRestorePlan(
  current: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly removable: boolean;
  }>,
  version: ReadonlyArray<{ readonly id: string; readonly body: string }>,
): SlideRestorePlan {
  const now = new Map(current.map((slide) => [slide.id, slide]));
  const wanted = new Set(version.map((slide) => slide.id));
  const leaving = current.filter((slide) => !wanted.has(slide.id));
  const staying = current.filter((slide) => wanted.has(slide.id)).map((slide) => slide.id);
  const inVersion = version.filter((slide) => now.has(slide.id)).map((slide) => slide.id);
  return {
    changed: version.filter((slide) => {
      const there = now.get(slide.id);
      return there !== undefined && there.body !== slide.body;
    }).length,
    added: version.filter((slide) => !now.has(slide.id)).length,
    removed: leaving.filter((slide) => slide.removable).length,
    kept: leaving.filter((slide) => !slide.removable).length,
    reordered: staying.some((id, index) => inVersion[index] !== id),
  };
}

const slides = (count: number) => (count === 1 ? "1 slide" : `${count} slides`);

export const slideRestoreNothing = (plan: SlideRestorePlan): boolean =>
  plan.changed + plan.added + plan.removed + plan.kept === 0 && !plan.reordered;

/** The restore confirmation's sentences, in plain words with counts. */
export function slideRestoreSentences(plan: SlideRestorePlan): ReadonlyArray<string> {
  if (slideRestoreNothing(plan)) return ["The deck already looks like this version."];
  const said: Array<string> = [];
  if (plan.changed > 0) {
    said.push(
      `${slides(plan.changed)} ${plan.changed === 1 ? "goes" : "go"} back to how ${plan.changed === 1 ? "it was" : "they were"}.`,
    );
  }
  if (plan.added > 0) {
    said.push(`${slides(plan.added)} deleted since ${plan.added === 1 ? "comes" : "come"} back.`);
  }
  if (plan.removed > 0) {
    said.push(`${slides(plan.removed)} added since ${plan.removed === 1 ? "is" : "are"} deleted.`);
  }
  if (plan.kept > 0) {
    said.push(
      `${slides(plan.kept)} someone else added since ${plan.kept === 1 ? "stays" : "stay"} at the end. Only whoever added a slide can delete it.`,
    );
  }
  if (said.length === 0) said.push("The slides go back to this version's order.");
  return said;
}
