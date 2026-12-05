# Releasing

Releases are built and published by GitHub Actions ([.github/workflows/release.yml](../.github/workflows/release.yml)) when a tag `v<version>` is pushed. Nobody uploads files by hand.

## How to release

1. `npm run build`, `npm run test:unit` and `npm test` (E2E) pass locally. E2E is not run in CI (needs a display and the test account).
2. Bump `"version"` in `package.json`, commit (`Release 0.0.X`), push to main.
3. Tag and push: `git tag v0.0.X && git push origin v0.0.X`. The tag **must** equal `v` + the package.json version (the workflow fails otherwise).
4. Watch the run: `gh run watch` (≈5 min). It runs `npm ci` → `npm run build` → `npm run test:unit` → `electron-builder --mac --publish always`.
5. Check `gh release view v0.0.X`: it is the **latest** release and has `Digismoothie-Time-Tracker-0.0.X-arm64.dmg` (+ `.blockmap`; electron-builder also uploads `latest-mac.yml`, which is unused and harmless).
6. Add release notes in plain language: `gh release edit v0.0.X --notes "…"`.

If a run fails after the release was created, delete the release and tag (`gh release delete v0.0.X --cleanup-tag`), fix, and tag again.

## What the workflow needs

Repository secrets (Settings → Secrets and variables → Actions), inlined into `dist-electron/index.js` by `vite.config.ts`. A missing one would silently break that feature, so the workflow stops if any is empty:
`JIRA_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LTT_PROXY_SECRET`.
`GH_TOKEN` comes from Actions (`secrets.GITHUB_TOKEN`, `contents: write`).

To set or rotate them from `.env` without printing values:
```sh
bash -c 'set -a; source .env; set +a
  for n in JIRA_CLIENT_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET LTT_PROXY_SECRET; do
    printf "%s" "${!n}" | gh secret set "$n"; done'
```
(Run it with `bash`: `${!n}` does not work in zsh.)

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs build + unit tests on every push to main and on PRs (no secrets needed).

## Build config (package.json `build`)

- Only an **arm64 dmg** is built, named `Digismoothie-Time-Tracker-${version}-${arch}.dmg` (no spaces, so GitHub does not rename it).
- `publish`: GitHub `luciadvorakova/ltt-desktop`, `releaseType: release` (published, not a draft, so it becomes "latest").
- Signing: no Apple Developer ID (decided 2026-12-05, internal tool). `mac.identity: null` + `afterPack: scripts/adhoc-sign.cjs` ad-hoc signs the app (`codesign --sign -`). Without it the signature is broken and the app will not launch on Apple Silicon. Gatekeeper blocks the first open ("Not Opened"): Done → System Settings → Privacy & Security → Open Anyway (right-click → Open no longer works on recent macOS). Or `xattr -dr com.apple.quarantine "/Applications/Digismoothie Time Tracker.app"`.
- `electron-builder.json5` is an unused template; package.json wins.
- Local build without publishing: `./build.sh` (loads `.env`, output in `dist/`).

## Updates in the app

There is no self-update (impossible without Apple signing; `electron-updater` was removed). `src/main/update-check.ts` reads `releases/latest` on GitHub at start, every hour and on window open (if the last check is older than 30 min) and shows "New version available → Download" (also in Settings → App). It needs the release tag `v<version>` to be the latest release and the dmg name to contain the version, which the workflow guarantees.

## History

Before 0.0.26 releases were made by hand and every release contained the **previous** version's dmg (e.g. `v0.0.25` held the 0.0.24 dmg). Do not use those as a reference.

## Later
- Move OAuth client secrets out of the bundle (e.g. token exchange through the proxy).
