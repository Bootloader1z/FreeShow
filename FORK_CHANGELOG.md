# Fork changelog

Changes in this fork compared with upstream `ChurchApps/FreeShow`. Versions are explained in `FORK_VERSIONING.md`.

## 1.6.8-beta.8.fork.2

- Installers workflow: macOS Apple Silicon and Intel build separately, Linux x64 and arm64 added, and each app is checked for the right processor.
- The release needs Windows x64, macOS Apple Silicon and Linux x64. macOS Intel and Linux arm64 are added when they built.

## 1.6.8-beta.8.fork.1

Based on upstream `164c0938` (1.6.8-beta.8).

### Lyric web search
- Rewritten as a coordinator with one provider per source, a 15 s timeout per source, a 10 min pause for a source that answers 403/429, and a 10 min result cache.
- New sources: LRCLIB and Hymnal.net. Genius works through its official API when you add your client ID and secret in Settings > Connection; its lyrics come from LRCLIB for the same song. The unofficial Genius web endpoint (Cloudflare challenge) is no longer used.
- LRCLIB retries by track name and splits "title by artist". Hymnary searches hymn text when no title matches.

### AI
- New provider "Custom (OpenAI-compatible)": endpoint URL, optional key, model list. Plain http is allowed for this computer, the local network and Tailscale only.
- Optional, off by default, in Settings > Smart: a filter that lists only Christian songs in web search, and a smart search that fixes misspelled titles or finds a song from a typed lyric line.

### Dependencies
- `npm audit`: 38 issues down to 27; production issues 11 down to 1 (`tar`, needs a major upgrade).
- `music-metadata` 7 to 13 and `@googleapis/drive` 8 to 27, with the code changes they needed.

### Updates and builds
- The update check, download link and issues link use `Bootloader1z/FreeShow`. Versions are compared as semver.
- `scripts/windows/build-windows.ps1` builds the Windows installer; the "Installers (unsigned)" workflow builds Windows and macOS and publishes releases for `v*` tags.
- Local builds skip macOS notarization.
