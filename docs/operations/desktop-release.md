# Releasing the Tinkjam desktop app

> For maintainers. [Release Checklist](./release.md) describes T3 Code's own release workflow, which
> Tinkjam does not run.

Installed copies update from the GitHub releases of one public repository. A build learns that
repository from one setting, `T3CODE_DESKTOP_UPDATE_REPOSITORY` (`owner/name`), read when the
installer is built. Without it the build never updates itself. The app also refuses, when it starts,
any feed whose owner is `pingdotgg` or whose repository name starts with `t3`
([`updateFeed.ts`](../../apps/desktop/src/updates/updateFeed.ts)): Tinkjam shares T3 Code's version
numbers, so T3 Code's releases would install over it.

## Set up once

1. Use `WilliamPyke/tinkjam` as the release repository. It is public and has no releases, so there
   is nothing to create. Keep to it: a copy built for one repository looks there for ever.
   - It must stay public. Installed copies read its releases without signing in.
   - Publish only desktop releases there. The app reads the repository's newest release, so a
     release of anything else stops updates until the next desktop one. This is why the Sync apps'
     repository, `WilliamPyke/tinkjam-sync`, is not used.
2. On each computer that builds, sign `gh` in (`gh auth login`) as an account that can publish
   releases to that repository. That account can put code on every installed copy: keep two-factor
   sign-in on it.
3. Windows code signing. Not set up yet. Until it is, the installer shows a SmartScreen warning and
   an update is checked only against the SHA-512 in the release's `latest.yml`. Once a signed version
   ships (`--signed`), installed copies accept only installers from the same publisher, so every
   later Windows release must be signed too.
4. Mac: a Developer ID certificate and notarisation. Until both exist, build Mac copies without
   `T3CODE_DESKTOP_UPDATE_REPOSITORY`. macOS replaces only a signed app, so an unsigned copy would
   offer updates it cannot install.

## Each release

1. Pick the version: plain `X.Y.Z`, higher than the last release. Set it in
   `apps/desktop/package.json` or pass `--build-version X.Y.Z`.
2. Empty the `release/` folder, then build on the computer for that system:

   ```sh
   T3CODE_DESKTOP_UPDATE_REPOSITORY=WilliamPyke/tinkjam pnpm exec vp run dist:desktop:win
   ```

   In PowerShell, set `$env:T3CODE_DESKTOP_UPDATE_REPOSITORY = "WilliamPyke/tinkjam"` first. Mac
   uses `dist:desktop:dmg:arm64`, Linux `dist:desktop:linux`.

3. Check what would be uploaded, then upload it as a draft:

   ```sh
   node scripts/publish-desktop-release.ts --repo WilliamPyke/tinkjam
   node scripts/publish-desktop-release.ts --repo WilliamPyke/tinkjam --publish
   ```

   It uploads only the files the update manifests name and stops if an installer is not the one its
   manifest describes. No installed copy sees a draft.

4. Repeat steps 2 and 3 on each other system. They add their files to the same draft.
5. Download an installer from the draft, install it and open a board.
6. Publish:

   ```sh
   gh release edit vX.Y.Z --repo WilliamPyke/tinkjam --draft=false --latest
   ```

   Running copies check every four minutes. They show the update, download it when the person asks,
   and install it on restart.

7. Point the download page at the new installers and add the release to both changelogs.

## Taking a release back

Make it a draft again (`gh release edit vX.Y.Z --repo WilliamPyke/tinkjam --draft=true`). Copies that
have not installed it stop being offered it. Copies that have keep it: the app never installs an
older version, so fix them with a higher one.
