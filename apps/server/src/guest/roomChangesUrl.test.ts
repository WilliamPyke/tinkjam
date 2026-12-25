import type { RepositoryIdentity } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { roomChangesUrlOf } from "./roomChangesUrl.ts";

const identity = (remoteUrl: string, originUrl?: string) =>
  ({
    canonicalKey: "host/acme/app",
    locator: { source: "git-remote", remoteName: "origin", remoteUrl },
    ...(originUrl === undefined
      ? {}
      : { origin: { canonicalKey: "host/sam/app", remoteUrl: originUrl } }),
  }) as RepositoryIdentity;

it("builds the compare page of a GitHub remote, and of no other host", () => {
  const cases: ReadonlyArray<readonly [RepositoryIdentity | null, string | null]> = [
    [identity("git@github.com:Acme/app.git"), "https://github.com/Acme/app/compare/fix/a%23b"],
    [
      identity("https://user:secret@github.com/acme/app"),
      "https://github.com/acme/app/compare/fix/a%23b",
    ],
    [
      identity("ssh://git@acme.ghe.com/acme/app.git"),
      "https://acme.ghe.com/acme/app/compare/fix/a%23b",
    ],
    // A fork: the branch is pushed to origin, not to the repository it was forked from.
    [
      identity("git@github.com:acme/app.git", "git@github.com:sam/app.git"),
      "https://github.com/sam/app/compare/fix/a%23b",
    ],
    [identity("git@gitlab.com:acme/app.git"), null],
    [identity("git@git.example.com:acme/app.git"), null],
    [null, null],
  ];
  for (const [repository, url] of cases) {
    expect(roomChangesUrlOf(repository)("fix/a#b")).toBe(url);
  }
});
