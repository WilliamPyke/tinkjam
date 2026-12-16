#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - A plain release step on the maintainer's computer.
// Puts a built desktop app where installed copies look for updates: a GitHub release tagged
// v<version> holding the installers and the manifests electron-updater reads. It prints the gh
// commands; --publish runs them. The release is created as a draft, which no installed copy sees.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { parseUpdateManifest } from "./lib/update-manifest.ts";

const MANIFEST_NAME = /^(latest|nightly)(-mac|-linux(-arm64)?)?\.yml$/;

export interface DesktopReleasePlan {
  readonly repository: string;
  readonly version: string;
  readonly tag: string;
  readonly prerelease: boolean;
  /** Manifests last: a copy that sees a manifest must already find the file it names. */
  readonly files: ReadonlyArray<string>;
}

function sha512Of(file: string): string {
  const hash = NodeCrypto.createHash("sha512");
  const handle = NodeFS.openSync(file, "r");
  try {
    const chunk = Buffer.allocUnsafe(4 * 1024 * 1024);
    for (
      let read = NodeFS.readSync(handle, chunk);
      read > 0;
      read = NodeFS.readSync(handle, chunk)
    ) {
      hash.update(chunk.subarray(0, read));
    }
  } finally {
    NodeFS.closeSync(handle);
  }
  return hash.digest("base64");
}

/** The release never goes to T3 Code's repository: Tinkjam shares its version numbers. */
export function requireTinkjamRepository(repository: string): string {
  const [owner, name, ...rest] = repository.trim().split("/");
  const valid = (part: string | undefined) => part !== undefined && /^[A-Za-z0-9._-]+$/.test(part);
  if (!valid(owner) || !valid(name) || rest.length > 0) {
    throw new Error(`--repo must be owner/name, not "${repository}".`);
  }
  if ([owner, name].some((part) => /^(pingdotgg$|t3)/i.test(part ?? ""))) {
    throw new Error(`${repository} is T3 Code's. Tinkjam's desktop app is never released there.`);
  }
  return `${owner}/${name}`;
}

export function planDesktopRelease(input: {
  readonly dir: string;
  readonly repository: string;
}): DesktopReleasePlan {
  const repository = requireTinkjamRepository(input.repository);
  const manifests = NodeFS.readdirSync(input.dir).filter((name) => MANIFEST_NAME.test(name));
  if (manifests.length === 0) {
    throw new Error(
      `No update manifest (latest*.yml) in ${input.dir}. Build with T3CODE_DESKTOP_UPDATE_REPOSITORY=${repository}.`,
    );
  }

  const versions = new Set<string>();
  const artifacts = new Set<string>();
  for (const name of manifests) {
    const path = NodePath.join(input.dir, name);
    const manifest = parseUpdateManifest(NodeFS.readFileSync(path, "utf8"), path, "desktop");
    versions.add(manifest.version);
    for (const file of manifest.files) {
      // A manifest names files beside it; anything else would upload from outside the folder.
      if (file.url !== NodePath.basename(file.url) || file.url.includes("\\")) {
        throw new Error(`${name} names "${file.url}", which is not a file in ${input.dir}.`);
      }
      const artifact = NodePath.join(input.dir, file.url);
      if (!NodeFS.existsSync(artifact)) {
        throw new Error(`${name} names ${file.url}, which is not in ${input.dir}.`);
      }
      if (sha512Of(artifact) !== file.sha512) {
        throw new Error(
          `${file.url} is not the file ${name} describes. Build again into an empty folder.`,
        );
      }
      artifacts.add(artifact);
      if (NodeFS.existsSync(`${artifact}.blockmap`)) artifacts.add(`${artifact}.blockmap`);
    }
  }
  const [version, ...otherVersions] = [...versions];
  if (version === undefined || otherVersions.length > 0) {
    throw new Error(
      `The manifests in ${input.dir} are for different versions: ${[...versions].join(", ")}.`,
    );
  }

  return {
    repository,
    version,
    tag: `v${version}`,
    prerelease: manifests.some((name) => name.startsWith("nightly")),
    files: [...artifacts, ...manifests.map((name) => NodePath.join(input.dir, name))],
  };
}

function gh(args: ReadonlyArray<string>, stdio: "inherit" | "ignore"): boolean {
  return NodeChildProcess.spawnSync("gh", args, { stdio }).status === 0;
}

function main(argv: ReadonlyArray<string>): void {
  const { values } = NodeUtil.parseArgs({
    args: [...argv],
    options: {
      repo: { type: "string" },
      dir: { type: "string", default: "release" },
      publish: { type: "boolean", default: false },
    },
  });
  if (values.repo === undefined) {
    throw new Error(
      "Usage: node scripts/publish-desktop-release.ts --repo <owner/name> [--dir release] [--publish]",
    );
  }
  const plan = planDesktopRelease({ dir: NodePath.resolve(values.dir), repository: values.repo });
  const target = ["--repo", plan.repository];
  const create = [
    "release",
    "create",
    plan.tag,
    ...plan.files,
    ...target,
    "--draft",
    "--title",
    `Tinkjam ${plan.version}`,
    "--notes",
    "",
    ...(plan.prerelease ? ["--prerelease"] : []),
  ];
  const upload = ["release", "upload", plan.tag, ...plan.files, ...target, "--clobber"];

  console.log(`Tinkjam ${plan.version} -> ${plan.repository} ${plan.tag}`);
  for (const file of plan.files) console.log(`  ${NodePath.basename(file)}`);
  if (!values.publish) {
    console.log("\nNothing was uploaded. Add --publish to upload these as a draft release.");
    return;
  }
  // A second computer (the Mac after the Windows PC) adds its files to the same release.
  const exists = gh(["release", "view", plan.tag, ...target], "ignore");
  if (!gh(exists ? upload : create, "inherit")) {
    throw new Error("gh did not finish. Nothing was made public.");
  }
  console.log(
    `\nUploaded. Installed copies see it once it is no longer a draft:\n  gh release edit ${plan.tag} --repo ${plan.repository} --draft=false`,
  );
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
