import { artAgentFor } from "../brand/agentArt";
import { boardAgentDriver } from "./agentActivity.logic";
import { type BoardPeople, type BoardThreadBox, boardPersonName } from "./roomBoard.logic";

const CUT = /(…|\.{3})$/;
/** Text on one line, and whether it was cut short, as a title or a kept request is. */
const oneLine = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return { text: line.replace(CUT, "").trimEnd(), cut: CUT.test(line) };
};

/**
 * The name a person gave a box, or "" when it has none. A box nobody named takes its chat's
 * title, which is the start of its first request: that is the request again, not a name.
 */
export function boardBoxOwnName(
  title: string,
  requests: ReadonlyArray<string | undefined>,
): string {
  const name = title.replace(/\s+/g, " ").trim();
  const named = oneLine(title);
  if (named.text === "") return name;
  const fromRequest = requests.some((request) => {
    const asked = oneLine(request ?? "");
    if (asked.text === "") return false;
    // Each is cut at its own length; a short name a request merely starts with is still a name.
    if (named.cut && asked.text.startsWith(named.text)) return true;
    if (asked.cut && named.text.startsWith(asked.text)) return true;
    return named.text === asked.text;
  });
  return fromRequest ? "" : name;
}

/** Which agent a box runs, as its header names it: "Claude", or "Agent" when nothing says. */
export function boardBoxAgent(names: ReadonlyArray<string | undefined>): {
  readonly name: string;
  readonly icon: string | null;
} {
  const driver = boardAgentDriver(names);
  const art = driver === null ? null : artAgentFor(driver);
  return { name: art?.name ?? "Agent", icon: art?.icon ?? null };
}

/**
 * Whose agent a box is, as the quiet word after its name: "yours", "Maya's". A guest's box whose
 * last request the owner's agent ran says so, as its replies came from that agent.
 */
export function boardBoxWhose(
  box: Pick<BoardThreadBox, "guestId">,
  people: BoardPeople,
  lastTurn?: { readonly guestId?: string | undefined } | undefined,
): string {
  const owners =
    people.viewer === null
      ? "your"
      : people.ownerName === undefined
        ? "the owner's"
        : `${people.ownerName}'s`;
  const ownerWord = people.viewer === null ? "yours" : owners;
  if (box.guestId === undefined) return ownerWord;
  const person = boardPersonName(people, box.guestId);
  const whose = person === "You" ? "yours" : `${person}'s`;
  return lastTurn !== undefined && lastTurn.guestId === undefined
    ? `${whose}, through ${owners} agent`
    : whose;
}

/** Who alone can ask a box that is not this person's: "Only Maya can ask this agent." */
export function boardBoxOnlyLine(
  box: Pick<BoardThreadBox, "guestId">,
  people: BoardPeople,
): string {
  const person =
    box.guestId === undefined
      ? (people.ownerName ?? "the owner")
      : boardPersonName(people, box.guestId);
  return `Only ${person} can ask this agent.`;
}
