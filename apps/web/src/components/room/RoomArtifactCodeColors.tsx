import { useRenderedAppearance } from "~/hooks/useTheme";

import { HighlightedTokens } from "../chat/HighlightedTokens";

/**
 * A page's code coloured in the app's light or dark palette. Its own module, loaded only once
 * someone edits a page, so the highlighter stays out of the board until then. Suspends while the
 * language loads.
 */
export default function RoomArtifactCodeColors({
  code,
  language,
}: {
  readonly code: string;
  readonly language: "html" | "markdown";
}) {
  const theme = useRenderedAppearance();
  return <HighlightedTokens code={code} language={language} theme={theme} />;
}
