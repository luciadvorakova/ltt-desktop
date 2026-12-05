# Releasing

## Current process (as it works today)

1. **Bump the version** in `package.json` (`"version": "0.0.X"`) and commit (`Bump version to 0.0.X`). There are no local git tags; tags are created on GitHub when the release is made.
2. **Build**: `./build.sh`
   - Loads `.env` into the environment (`set -a; source .env`). Required: `JIRA_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LTT_PROXY_SECRET`. `vite.config.ts` inlines them into `dist-electron/index.js` at build time. If one is missing, that feature silently breaks in the built app.
   - Runs `npm run electron:build` = `tsc && vite build && electron-builder`.
   - electron-builder config is the `build` key in `package.json` (`electron-builder.json5` is an unused template). Output goes to **`dist/`**, next to the renderer files.
3. **Output in `dist/`** (example for 0.0.25):
   | File | What |
   |---|---|
   | `Digismoothie Time Tracker-0.0.25-arm64.dmg` | Installer for Apple Silicon (what people download). |
   | `…-arm64.dmg.blockmap` | Block map for differential download of the dmg. |
   | `Digismoothie Time Tracker-0.0.25-mac.zip` | **x64** (Intel) zip: what `electron-updater` downloads on macOS. |
   | `…-mac.zip.blockmap` | Block map for the zip. |
   | `latest-mac.yml` | Update manifest: version, file URLs (spaces → **hyphens**, e.g. `Digismoothie-Time-Tracker-0.0.25-mac.zip`), sha512, size. |
   | `mac/`, `mac-arm64/` | Unpacked `.app` bundles (not uploaded). |
4. **Publish**: create a GitHub release `v0.0.X` on `luciadvorakova/ltt-desktop` (public repo) and upload files manually in the browser. `.env` has no `GH_TOKEN`, so electron-builder does not publish by itself.

### How auto-update is supposed to find a release
- electron-builder writes `app-update.yml` (provider `github`, owner `luciadvorakova`, repo `ltt-desktop`) into the app's resources.
- On launch (`mb.on('ready')`) the app calls `autoUpdater.checkForUpdatesAndNotify()`. It downloads `latest-mac.yml` from the **latest** GitHub release, compares the version, then downloads the zip listed there (the asset name must match the URL in the yml exactly) and verifies sha512.
- On `update-downloaded` the app immediately calls `quitAndInstall()` (no prompt).
- The check runs only once per app launch.

### ⚠️ What actually happens today: auto-update does not work
Checked against GitHub on 2026-12-05:
- Every release contains only **the previous version's** dmg + blockmap (e.g. release `v0.0.25` holds `Digismoothie.Time.Tracker-0.0.24-arm64.dmg`). The build in `dist/` was probably uploaded before rebuilding.
- No release contains `latest-mac.yml` or the zip, so `electron-updater` finds nothing to update to.
- GitHub's browser upload turns spaces into dots (`Digismoothie.Time.Tracker-…`). `latest-mac.yml` expects hyphens, so even uploading the yml by hand would not match unless the files are renamed first.
- The app is only **ad-hoc signed** (no Apple Developer ID, not notarized). macOS auto-update (Squirrel.Mac) refuses updates for apps without a valid signature, so updates would fail even with correct files. Gatekeeper also warns on first open.
- The zip is x64-only, so Apple Silicon Macs would get the Intel build (runs under Rosetta).

So today everyone updates by downloading the dmg from GitHub by hand.

### Checklist until automation exists
1. `npm run build` passes, `npm test` passes.
2. Bump version, commit, push.
3. `./build.sh`.
4. Check that the file names in `dist/` contain the **new** version.
5. Create release `v<version>` and upload the new `.dmg` (+ `.blockmap`). Uploading `latest-mac.yml` and the zip only helps once signing is solved and file names match.

## Planned: automated releases via GitHub Actions

TODO (next step):
- [ ] Decide on code signing: an Apple Developer ID ($99/year) is required for auto-update and to avoid the Gatekeeper warning (Lucia to decide).
- [ ] Workflow on tag push `v*` (macOS runner): `npm ci` → `npm run build` → `npm test` (needs test-user secrets) → `electron-builder --mac --publish always`.
- [ ] GitHub secrets: `JIRA_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LTT_PROXY_SECRET`, `TEST_USER_EMAIL`, `TEST_USER_PASSWORD`, signing cert + `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID` for notarization; `GH_TOKEN` is provided by Actions.
- [ ] Let electron-builder upload assets, so names match `latest-mac.yml` and the right version is always attached.
- [ ] Build an arm64 zip as well (or a universal build) so Apple Silicon updates natively.
- [ ] Add a version-bump helper (`npm version patch` → tag → push).
- [ ] Longer term: move OAuth client secrets out of the bundle (e.g. exchange tokens through the proxy).
