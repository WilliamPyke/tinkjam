import claudeIcon from "./agents/claude-icon.svg";
import cursorIcon from "./agents/cursor-icon.svg";
import geminiIcon from "./agents/gemini-icon.png";
import openaiIcon from "./agents/openai-icon.svg";

export interface ArtAgent {
  readonly driver: string;
  readonly name: string;
  readonly icon: string;
  /** A one-colour dark mark, which turns light to show on a dark surface. */
  readonly ink?: true;
}

/** The agents the art names, by the driver that runs each. The only place all four always show. */
export const ART_AGENTS: ReadonlyArray<ArtAgent> = [
  { driver: "claudeAgent", name: "Claude", icon: claudeIcon },
  { driver: "codex", name: "Codex", icon: openaiIcon, ink: true },
  // Grok carries the mark that was Cursor's.
  { driver: "grok", name: "Grok", icon: cursorIcon, ink: true },
  { driver: "antigravity", name: "Gemini", icon: geminiIcon },
];

export const artAgentFor = (driver: string): ArtAgent | null =>
  ART_AGENTS.find((agent) => agent.driver === driver) ?? null;

/** Whether this mark is one of the one-colour dark ones. */
export const artAgentIconIsInk = (icon: string): boolean =>
  ART_AGENTS.some((agent) => agent.icon === icon && agent.ink === true);
