// @effect-diagnostics nodeBuiltinImport:off - Plans a release from real files, as the plain-Node release step does.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { planDesktopRelease } from "./publish-desktop-release.ts";

const sha512 = (content: string) =>
  NodeCrypto.createHash("sha512").update(content).digest("base64");

function manifest(version: string, file: string, content: string): string {
  return [
    `version: ${version}`,
    "files:",
    `  - url: ${file}`,
    `    sha512: ${sha512(content)}`,
    `    size: ${content.length}`,
    `path: ${file}`,
    `sha512: ${sha512(content)}`,
    "releaseDate: '2026-12-16T00:00:00.000Z'",
    "",
  ].join("\n");
}

function releaseDir(files: Record<string, string>) {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "tinkjam-desktop-release-"));
  for (const [name, content] of Object.entries(files)) {
    NodeFS.writeFileSync(NodePath.join(dir, name), content);
  }
  return { dir, [Symbol.dispose]: () => NodeFS.rmSync(dir, { recursive: true, force: true }) };
}

const windows = {
  "Tinkjam-1.2.3-x64.exe": "installer",
  "Tinkjam-1.2.3-x64.exe.blockmap": "blockmap",
  "latest.yml": manifest("1.2.3", "Tinkjam-1.2.3-x64.exe", "installer"),
};
const repository = "WilliamPyke/tinkjam";

describe("planDesktopRelease", () => {
  it("uploads what the manifests name, manifests last, and nothing else in the folder", () => {
    using release = releaseDir({
      ...windows,
      "Tinkjam-1.2.2-x64.exe": "last version's installer",
      "builder-debug.yml": "version: 1.2.3",
    });
    const plan = planDesktopRelease({ dir: release.dir, repository });
    expect({ ...plan, files: plan.files.map((file) => NodePath.basename(file)) }).toEqual({
      repository,
      version: "1.2.3",
      tag: "v1.2.3",
      prerelease: false,
      files: ["Tinkjam-1.2.3-x64.exe", "Tinkjam-1.2.3-x64.exe.blockmap", "latest.yml"],
    });
  });

  it.each([
    ["an installer the manifest does not describe", { "Tinkjam-1.2.3-x64.exe": "rebuilt" }],
    [
      "a manifest for another version beside it",
      {
        "Tinkjam-1.2.4.dmg": "mac",
        "latest-mac.yml": manifest("1.2.4", "Tinkjam-1.2.4.dmg", "mac"),
      },
    ],
    [
      "a manifest that names a file outside the folder",
      {
        "latest.yml": manifest("1.2.3", "../Tinkjam-1.2.3-x64.exe", "installer"),
      },
    ],
    ["a folder with no manifest", { "latest.yml": undefined }],
  ])("refuses %s", (_case, change) => {
    const files = Object.fromEntries(
      Object.entries({ ...windows, ...change }).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    );
    using release = releaseDir(files);
    expect(() => planDesktopRelease({ dir: release.dir, repository })).toThrow();
  });

  it.each(["pingdotgg/t3code", "PingDotGG/tinkjam", "WilliamPyke/T3Code", "WilliamPyke", "a/b/c"])(
    "refuses to release to %s",
    (target) => {
      using release = releaseDir(windows);
      expect(() => planDesktopRelease({ dir: release.dir, repository: target })).toThrow();
    },
  );
});
