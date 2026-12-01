import claudeIcon from "./agents/claude-icon.svg";
import cursorIcon from "./agents/cursor-icon.svg";
import geminiIcon from "./agents/gemini-icon.png";
import openaiIcon from "./agents/openai-icon.svg";

export interface ArtAgent {
  readonly driver: string;
  readonly name: string;
  readonly icon: string;
}

/** The agents the art names, by the driver that runs each. The only place all four always show. */
export const ART_AGENTS: ReadonlyArray<ArtAgent> = [
  { driver: "claudeAgent", name: "Claude", icon: claudeIcon },
  { driver: "codex", name: "Codex", icon: openaiIcon },
  // Grok carries the mark that was Cursor's.
  { driver: "grok", name: "Grok", icon: cursorIcon },
  { driver: "antigravity", name: "Gemini", icon: geminiIcon },
];

export const artAgentFor = (driver: string): ArtAgent | null =>
  ART_AGENTS.find((agent) => agent.driver === driver) ?? null;
