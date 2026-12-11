import type { RepositoryIdentity } from "@t3tools/contracts";
import { repositoryPathFromRemoteUrl } from "@t3tools/source-control-core/server/SourceControlProvider";
import { remoteWebOrigin } from "@t3tools/source-control-core/shared/definition";

import { sourceControlDefinitions } from "../sourceControl/sourceControlDefinitions.ts";

/**
 * The page on the hosting site that compares a branch of the checkout's repository, or null for
 * a site whose page is not known. A fork's branches are on `origin`, so that remote is read first.
 * Only the remote's host and path are used: its URL can hold a credential.
 */
export function roomChangesUrlOf(
  identity: RepositoryIdentity | null,
): (branch: string) => string | null {
  const remoteUrl = identity?.origin?.remoteUrl ?? identity?.locator.remoteUrl;
  const provider =
    remoteUrl === undefined ? null : sourceControlDefinitions.recognizeRemote(remoteUrl);
  const path = repositoryPathFromRemoteUrl(remoteUrl ?? null);
  if (provider?.kind !== "github" || path === null) return () => null;
  try {
    const origin = remoteWebOrigin(new URL(provider.baseUrl).host, remoteUrl);
    const repository = path.split("/").map(encodeURIComponent).join("/");
    return (branch) =>
      `${origin}/${repository}/compare/${branch.split("/").map(encodeURIComponent).join("/")}`;
  } catch {
    return () => null;
  }
}
