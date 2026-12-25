# VOX Owner & Admin Android Apps

Two small Android launchers for VOX Studio. Each one checks for a newer signed release, then opens the live Studio website in Chrome as a Trusted Web Activity (full-screen browser tab), so sign-in, uploads and playback use the same secure web app. The apps store no credentials, tokens, video files or account data themselves; the Chrome profile keeps the Google session.

| App | Package name | Launch URL | Update feed | Output |
| --- | --- | --- | --- | --- |
| VOX Owner | `dev.vox.owner` | `https://voxwebsite.pages.dev/studio?login=1&app=owner` | `https://wegalad-netizen.github.io/updates/owner.json` | `dist/VOX-Owner.apk` |
| VOX Admin | `dev.vox.admin` | `https://voxwebsite.pages.dev/studio?login=1&app=admin` | `https://wegalad-netizen.github.io/updates/admin.json` | `dist/VOX-Admin.apk` |

Both are release-signed, version 1.2 (versionCode 3), minimum Android 8.0 (API 26), target API 34. App source lives in `vox-website/_apps/`; `~/vox-apps` is a convenience symlink to it on this machine.

## Install on Android

1. Copy `dist/VOX-Owner.apk` (owner phone) and/or `dist/VOX-Admin.apk` (admin phones) to the device.
2. Open the APK in the phone's file manager. If prompted, allow installs from that app for this one install.
3. Install or update Chrome (`com.android.chrome`; Chrome Beta, Dev and Canary are also detected).
4. Open the app. A brief "Opening Owner Studio…" / "Opening Admin Studio…" screen appears while Chrome is connected, then Studio opens.
5. Sign in with Google when Studio asks.

If Chrome cannot be bound, the app shows a button to open the same Studio URL in the default browser. If no browser is available it asks you to install Chrome. Updates must be signed with the same keys in `keys/` or Android will reject them as a different app; uninstall the old app first only if you intentionally replaced the signing keys.

Version 1.0 (versionCode 1) did not include the updater, so install any newer release once by hand. Every release from 1.1 onward checks for updates automatically on launch.

## Automatic updates

- **Check on every launch:** before opening Studio, the app fetches its small JSON feed from the static GitHub Pages mirror (`vox-website/updates/`). The feed is independent of the media server tunnel, so it stays reachable when the mini server is offline. If the check fails or times out, Studio opens normally.
- **Update prompt:** when the feed's `versionCode` is newer than the installed app, a native dialog shows the new version, download size and release notes. **Later** opens Studio; **Update** downloads the signed APK over HTTPS. A feed with `minVersionCode` greater than the installed version makes the update required (no Later; Exit only).
- **Verified download:** the APK is streamed into the app cache while its SHA-256 digest and byte count are checked against the manifest. Redirects and responses that exceed the declared size are rejected. A mismatch deletes the file and shows **Try again**.
- **System installer:** Android does not allow silent self-updates for sideloaded apps, so the final install always shows the system package installer confirmation. The first update opens **Install unknown apps** for VOX Owner/Admin; after you allow installs from this app, return to the app and the download continues. The APK is shared with the installer through a non-exported, read-only content provider using a temporary per-URI permission. The app declares `REQUEST_INSTALL_PACKAGES`; it still declares only `INTERNET` as a normal permission.
- **Signature protection:** Android only accepts the update if it is signed with the same release keystore already installed on the phone. Back up `keys/`; losing it means future auto-updates will be rejected and users must uninstall/reinstall.
- **Feed validation:** the app requires HTTPS, checks the schema, package name, version bounds, 100 MB size cap, SHA-256 format, a plain `.apk` filename and a download URL on the same host as the manifest.

### Publish a release

Release metadata lives in `release.json` (`versionCode`, `versionName`, `minVersionCode`, `notes`). GitHub Actions builds, signs, stages and publishes both apps automatically:

- **Push to `main`:** edit `release.json` and bump `versionCode` (and `versionName`), then push. The `Publish VOX Android apps` workflow runs when app source or `release.json` changes, rebuilds both APKs, commits the new `updates/owner.json`, `updates/admin.json`, versioned APKs and synced `release.json`, pushes the commit, and waits for GitHub Pages to deploy it.
- **Run manually from GitHub:** open **Actions → Publish VOX Android apps → Run workflow**. Leave inputs blank to use `release.json`, or enter a new version code/name, minimum version and release notes. The resolved values are written back to `release.json` in the publish commit.
- **Local command (optional):**

```bash
cd /data/data/com.termux/files/home/vox-apps
./publish-update.sh
```

`publish-update.sh` builds both signed APKs, verifies them with `aapt2`, copies versioned files into `../vox-website/updates/` (`VOX-Owner-<code>.apk`, `VOX-Admin-<code>.apk`), writes `owner.json` and `admin.json` with each APK's byte size and SHA-256, updates `release.json`, then commits `updates/` and `release.json` and pushes. Environment variables `VERSION_CODE`, `VERSION_NAME`, `MIN_VERSION_CODE` and `RELEASE_NOTES` (or `RELEASE_NOTES_FILE`) override `release.json`. Options: `--skip-build` publishes the APKs already in `dist/`; `--stage-only` writes the files without committing or pushing.

The staging tool refuses a lower `versionCode` or a different APK reusing an already-published `versionCode`, so always bump `versionCode` for new app code. Old versioned APKs for each app are removed from `updates/` after the new manifests are written. GitHub Pages publishes the new feed within about a minute; the next app launch sees it automatically. Cloudflare Pages serves the same `/updates/` files when the site is deployed, but the apps read the GitHub Pages mirror as their primary update feed.

### GitHub Actions signing secrets

The workflow signs with the same release keys already installed on phones, so Android accepts the updates in place. The keystores and passwords are **not** committed to the public repo; they are stored as repository Actions secrets and restored into `_apps/keys/` only inside the runner:

- `VOX_OWNER_KEYSTORE_B64` — base64 of `keys/owner.keystore`
- `VOX_OWNER_KEYSTORE_PASS` — password from `keys/owner.pass`
- `VOX_ADMIN_KEYSTORE_B64` — base64 of `keys/admin.keystore`
- `VOX_ADMIN_KEYSTORE_PASS` — password from `keys/admin.pass`

The workflow verifies that both built APKs carry the expected signing-certificate SHA-256 fingerprints before committing anything. If the keys are ever rotated, update the fingerprints in `_worker.js` (`ASSETLINKS`), the workflow's **Verify signing certificates** step and the repository secrets together. The workflow never runs on `pull_request`, so fork pull requests cannot read the signing secrets. Keep a private backup of `keys/`.

## Role behaviour

### VOX Owner app (`?app=owner`)

- Signed-out visitors see the owner-only sign-in gate.
- The owner account gets the full owner workspace, including Media, Access, Profile, Analytics, Backup/Restore and Activity. The app title, description, accent colour, pill and gate copy say Owner.
- A signed-in admin or any other Google account is blocked at the gate with an explanation and a Sign out button. No studio posts, settings, analytics or media requests are sent while blocked.
- The Worker re-checks the `owner` role on every request; an admin or visitor cannot reach owner data by editing URLs or calling the API directly.

### VOX Admin app (`?app=admin`)

- Signed-out visitors see the admin-only sign-in gate.
- A signed-in appointed admin sees Overview, Posts and Media (upload requires `publish`, delete requires `delete`), plus Comments when they have `moderate` and Curation/Site when they have `curate`. The app looks and reads as the Admin workspace (steel-blue accent).
- A signed-in non-admin Google account (visitor role) and suspended admins are blocked at the gate with a Sign out button. No studio data is requested while blocked.
- If the owner signs in through the Admin app, owner-only areas are still hidden and disabled: their effective tools in this app are limited to Overview, Posts and Media (publish + delete). Access, Profile, Analytics, Backup/Restore and Activity do not appear.
- The Worker remains the security boundary. Studio's app mode only limits what the interface exposes; the server still verifies the owner, admin role, permission bits and suspension status on every API call.

The normal browser Studio (`https://voxwebsite.pages.dev/studio?login=1`) keeps its existing behaviour for both roles.

## Android App Links verification

Chrome verifies each app against `https://voxwebsite.pages.dev/.well-known/assetlinks.json`. The Worker serves that file with these entries:

| Package | SHA-256 signing certificate fingerprint |
| --- | --- |
| `dev.vox.owner` | `22:2E:5C:BF:AB:52:DF:6F:FB:BF:91:F3:E5:BC:6F:C2:A7:BE:E7:BE:82:78:0F:4A:9E:A0:58:46:FB:9A:39:4A` |
| `dev.vox.admin` | `7B:97:93:62:43:5F:75:9B:2A:A6:8E:1A:C1:B6:BD:A2:28:61:E3:8E:F9:F8:87:6E:23:56:7C:DD:44:26:13:91` |

The verification only succeeds after the Worker is deployed live with these entries. Until then Chrome opens the app as a normal Custom Tab (with browser controls) instead of the full-screen Trusted Web Activity. If the site hostname or signing keys change, update `ASSETLINKS` in `vox-website/_worker.js` and redeploy. The fingerprints in that file must match the certificate that signed the installed APK.

## Build from source

The build avoids Gradle and uses the Android SDK command-line tools directly:

```
aapt2 compile/link -> javac -> d8 -> add classes.dex -> zipalign -> apksigner
```

### Layout

| Path | Purpose |
| --- | --- |
| `template/MainActivity.java` | Launcher activity: checks the update feed, shows update/download/install UI, binds Chrome Custom Tabs, builds the Trusted Web Activity launch intent from the user's session, starts Chrome, shows fallback if binding fails |
| `template/AppUpdate.java` | HTTPS manifest fetch/validation and streaming APK download with exact size + SHA-256 verification |
| `template/UpdateFileProvider.java` | Read-only, non-exported content provider that shares the verified cached APK with the system installer via a per-URI grant |
| `template/VoxSessionExtras.java` | Package-private bridge in `androidx.browser.customtabs` that puts the session binder into the launch intent extras |
| `template/AndroidManifest.xml` | Permissions (`INTERNET`, `REQUEST_INSTALL_PACKAGES`), browser package queries, launcher activity, update file provider |
| `template/res/` | Launcher/update layout, colours, strings, styles, adaptive icon XML |
| `tools/make_icons.py` | Generates adaptive foreground and legacy launcher PNGs in all densities from the VOX logo |
| `tools/release_config.py` | Resolves `release.json` plus GitHub Actions inputs into validated release metadata |
| `tools/stage_updates.py` | Copies built APKs into `vox-website/updates/` and writes the signed-update manifests |
| `publish-update.sh` | Builds, stages, commits and pushes a new auto-update release |
| `release.json` | Current release metadata: `versionCode`, `versionName`, `minVersionCode`, release `notes` |
| `vendor/androidx-browser-cls/`, `vendor/classes.jar` | AndroidX Browser 1.8.0 classes needed to bind a Custom Tabs session (Apache 2.0); no `androidx.core` is bundled |
| `build.sh` | Rebuilds, signs and verifies both APKs using `release.json` (`VERSION_CODE`/`VERSION_NAME` can override); prints certificate fingerprints |
| `keys/` | Private signing keystores and passwords (ignored by git; keep private) |
| `dist/` | Signed APKs and icon previews (ignored by git) |
| `../.github/workflows/publish-apps.yml` | GitHub Actions workflow that builds, verifies, commits and publishes updated APKs and manifests |

### Requirements

- Linux environment with a JDK (`javac`, `keytool`, `java`), `openssl`, and Android build-tools: `aapt2`, `zipalign`, `apksigner`.
- Android platform 34 `android.jar` and the D8 jar (`com.android.tools.r8.D8`).
- Python 3 with Pillow and the DejaVu Sans Bold font at `/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf`.
- The VOX logo PNG next to `_apps` at `vox-website/assets/logo.png` (override with `LOGO=...`).

`build.sh` finds tools automatically: on Termux it uses the SDK at `/tmp/opencode` (`$SDK/sdk-platform/android-34/android.jar` and `$SDK/sdk-bt37/android-37.0/lib/d8.jar`); on GitHub Actions it uses `ANDROID_HOME` (`platforms/android-34/android.jar` and the newest `build-tools/*/lib/d8.jar`, with build-tools added to `PATH`). Set `SDK=/path/to/sdk-root`, `ANDROID_HOME`, `ANDROID_JAR` or `D8` if your tools live elsewhere. `BROWSER_CLS` can point at a different extracted AndroidX browser classes directory (with `classes.jar` next to it); `SITE_ORIGIN` changes the host used in the launch URLs (default `https://voxwebsite.pages.dev`). In CI (`CI` set), `build.sh` refuses to create a new keystore if the signing key is missing.

### Rebuild

```bash
cd /data/data/com.termux/files/home/vox-apps
./build.sh
```

Version values come from `release.json`; override them for a one-off local build with `VERSION_CODE=4 VERSION_NAME=1.3 ./build.sh`. To publish new versions for automatic updates, update `release.json`, push to GitHub (or run `./publish-update.sh`), as described under [Publish a release](#publish-a-release).

`keys/` is ignored by git and is stored on this machine, not in the repository. `build.sh` generates `keys/owner.keystore`, `keys/admin.keystore` and their `.pass` files the first time it runs locally, then reuses them; in CI it requires existing keys restored from repository secrets and refuses to generate new ones. Back up `keys/` somewhere private: losing the keystores means future builds have new fingerprints, so Android treats them as different apps and the Trusted Web Activity asset links and workflow fingerprint checks must be updated. Never commit `keys/` or share the `.pass` files.

`build.sh` uses `https://wegalad-netizen.github.io` as the update feed origin by default (`UPDATE_ORIGIN` overrides it). If you change the feed host, update the staged URLs in `vox-website/updates/`, rebuild both apps so they embed the new manifest URL, and set `UPDATE_ORIGIN` when running the publish step.

Check the signed outputs:

```bash
apksigner verify --print-certs dist/VOX-Owner.apk
apksigner verify --print-certs dist/VOX-Admin.apk
aapt2 dump badging dist/VOX-Owner.apk | head
```

`dist/preview-owner.png` and `dist/preview-admin.png` show the launcher icons.

## Security notes

- Normal permissions are `android.permission.INTERNET` only; `REQUEST_INSTALL_PACKAGES` is the special install permission needed to apply self-updates through the system installer. Cleartext traffic is disabled (HTTPS only) and backups are disabled.
- The update provider is `exported="false"`, grants read-only access per URI, and resolves filenames inside `cacheDir/updates` with canonical-path containment checks. Temporary update APKs stay in the app cache and are removed when the next download starts.
- Downloaded updates must match the exact byte count and SHA-256 digest in the HTTPS manifest; the manifest's package, schema, version bounds, filename and same-host download URL are validated in the app. Android independently rejects any APK not signed by the same release key.
- The app never holds `MEDIA_KEY` or any Cloudflare/Google secret. Uploads go from the browser to `https://voxwebsite.pages.dev/api/media/...` with the signed-in user's Google Bearer token; the Worker checks ownership/admin role and permissions, then calls the mini media server using its private key.
- Blocking inside the app is a user-experience layer on top of server enforcement. Removing the `app` query parameter only opens the standard Studio, where the same server-side role checks still apply.
