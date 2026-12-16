/**
 * Which update feeds Tinkjam accepts. Tinkjam is a fork of T3 Code and shares its version
 * numbers, so a feed that reaches T3 Code's releases would install T3 Code over Tinkjam.
 *
 * @module updateFeed
 */

export type UpdateFeed = Readonly<Record<string, string>>;

const unquote = (value: string | undefined) => (value ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");

function namesT3Code(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === "pingdotgg" || lower.startsWith("t3");
}

function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function urlRefusal(raw: string): string | null {
  if (!URL.canParse(raw)) return "its address cannot be read";
  const url = new URL(raw);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback(url.hostname))) {
    return "it is not served over https";
  }
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return "its address cannot be read";
  }
  return [...url.hostname.split("."), ...path.split("/")].some(namesT3Code)
    ? "it points at T3 Code"
    : null;
}

/** Why this feed must not be used, or `null` when Tinkjam may update from it. */
export function updateFeedRefusal(feed: UpdateFeed): string | null {
  const provider = unquote(feed.provider);
  if (provider === "github") {
    const owner = unquote(feed.owner);
    const repo = unquote(feed.repo);
    if (!owner || !repo) return "it names no repository";
    if (namesT3Code(owner) || namesT3Code(repo)) return "it points at T3 Code";
    // A `host` moves the feed off github.com, where the owner and repo prove nothing.
    return feed.host === undefined ? null : "it names its own GitHub host";
  }
  if (provider === "generic") return urlRefusal(unquote(feed.url));
  return `its provider "${provider}" is not one Tinkjam uses`;
}
