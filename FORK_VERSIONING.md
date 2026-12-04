# Fork versioning

This fork (`Bootloader1z/FreeShow`, from `ChurchApps/FreeShow`) numbers its builds as

    <upstream version>.fork.<n>        e.g. 1.6.8-beta.7.fork.1

- `<upstream version>` is the ChurchApps release the fork is based on.
- When the upstream version is stable (no `-beta`), a dash is used instead: `1.7.0-fork.1`. `1.7.0.fork.1` is not valid semver.
- `<n>` counts the fork's own releases on top of it, and restarts at 1 when the fork is rebased onto a new upstream version.

The order is correct for the app's update check and for `electron-updater` (both use semver rules):
`1.6.8-beta.7` < `1.6.8-beta.7.fork.1` < `1.6.8-beta.7.fork.10` < `1.6.8-beta.8`.

## What runs on GitHub

- "Installers (unsigned)" (`installers.yml`): builds Windows x64 and macOS arm64 + x64. A `v*` tag publishes the files as a GitHub release (pre-release when the version has a `-`).
- "Release", "Publish to WinGet" (upstream's, with signing secrets): skipped on the fork by a `github.repository` check, so merging into `main` does not start a failing publish. The check is a single `if:` line per job, so upstream merges stay simple.
- If a build job is cancelled (GitHub sometimes has no free macOS runner), use "Re-run failed jobs" on the run. The release job starts after both builds pass.

## Releasing a fork build

1. `npm run version:fork` (changes `package.json` and `package-lock.json`, nothing else).
2. Add the changes to `FORK_CHANGELOG.md`.
3. Commit, tag and push the tag, as the script prints: `git tag v<version>` then `git push origin HEAD v<version>`.
4. The "Installers (unsigned)" workflow builds Windows x64 and macOS (arm64 + x64) and publishes a GitHub release for the tag. Versions with a `-` are marked pre-release.
5. Copies of the app that are older then see the release through Settings > About > Check for updates.

## Taking a new upstream version

1. Merge or rebase the upstream release into the fork and fix conflicts.
2. `node scripts/forkVersion.js --upstream <upstream version>` (gives `<upstream version>.fork.1`).
3. Continue with step 2 above.

## Where the repository is set

- `src/frontend/utils/appRepo.ts` (`APP_REPO`): the update check, the download link and the issues link.
- `package.json` `repository`: read by `electron-updater` when the app is built.

Both must name the repository that publishes the releases. Without a published release the update check finds nothing.
