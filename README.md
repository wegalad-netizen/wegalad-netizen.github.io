# VOX — Voice-Over Team Website

A dark, animated, streaming-style website for **VOX**, a voice-over team. It doubles as a content hub (voice-over videos, K-Drama trailer studies, booth notes, comments) and a hiring site (project briefs, rate estimator, services, FAQ, contact) — all written in the team's voice (“we”, “our”, “VOX”).

The look is inspired by streaming services like watch.plex.tv: a near-black canvas, Plex-gold accent (`#f9be03` / `#e5a00d`), a full-bleed hero billboard carousel, horizontal content rows with scroll arrows, hover-zoom tiles, a cinema-style video overlay, and a fixed header that turns solid on scroll.

No runtime build step — plain HTML, CSS, and JavaScript. An optional Node script (`_seo/build.mjs`) pre-renders the search-engine pages (`/watch/…/`, `/notes/…/`, `/shows/…/`, `sitemap.xml`, `robots.txt`, `404.html`) and static fallback content in the home and series pages.

**Live site (GitHub Pages, current deployment):** https://wegalad-netizen.github.io/  
**Cloudflare Pages host (Worker, media, Studio API):** https://voxwebsite.pages.dev/  
**Source repo:** https://github.com/wegalad-netizen/wegalad-netizen.github.io

## Pages

| Page | File | What's on it |
| --- | --- | --- |
| Home | `index.html` | Site announcement bar, optional owner headline + owner profile card, auto-rotating billboard (local clips play muted behind the active slide; K-Drama trailers show their poster; owner can pin and curate slides), horizontal rows with curated Top 10 order, TV Series & episodes finder (one tile per series with episode counts), browse-all grid with category chips + search, Owner’s Pick badges, community wall from featured comments, services, about strip with animated stats, CTA, newsletter |
| Post / video | `post.html?slug=…` | Cinema video player (or trailer facade → shared overlay) with custom controls, native inline `<video controls>` on local-video posts, series rail + prev/next episode navigation + Up Next autoplay for serialised episodes, TV-series episode guide (current episode, resume, watched states, season groups), article content, table of contents + scroll spy, share buttons, likes, D1-backed comments with Owner/Admin badges and moderation state, related videos, reading progress |
| Series | `series.html` | Full series directory (`series.html`) and per-series hub (`series.html?slug=…`) with poster, synopsis, progress, resume/start CTA and complete episode guide; includes 13 fully Sinhala-dubbed Korean drama series (158 episodes) plus trailer collections |
| Hire VOX | `hire.html` | Service tiers, project brief form (saved drafts + mailto), interactive rate estimator, client testimonials, FAQ accordion |
| About | `about.html` | Team bio, voice profile specs, journey timeline, contact form (opens email app with a prefilled message) |
| Owner studio | `studio.html` | Google-gated workspace (`studio.html?login=1`) with owner gold / admin steel-blue themes; posts, drafts, scheduling and trash, media library (upload videos and posters, create posts, delete), curation (featured, Owner’s Picks, Top 10), site controls and announcement bar, profile, comment moderation, analytics, granular access management, backup/restore and activity log |

Shared pieces: `js/config.js` (site settings), `js/posts.js` (all post/blog content), `js/series-data.js` (compact catalogue of full Sinhala-dubbed series, expanded in `js/core.js`), `js/core.js` (helpers + UI builders + Google sign-in), `js/video.js` (shared video engine, cinema overlay, YouTube trailer embeds + floating mini player), `js/series.js` + `css/series.css` (series directory and hub).

## Voice-over videos

These videos are **real footage** — no AI-generated footage and no text-to-speech placeholders.

- **Five local clips** (`video/*.mp4` + matching `.jpg` posters) are free-license stock footage from [Mixkit](https://mixkit.co) (Mixkit Stock Video Free License). They are stored in this repo — not hotlinked — so they play offline and on `file://`. The chosen Mixkit files are silent B-roll used as visual placeholders for the team's own recordings; each post carries a "Preview footage: … via Mixkit" credit line.
- **K-Drama posts embed YouTube videos:** official trailers (Netflix, Netflix K-Content, CJ ENM Global and others), trailer studies/clips, and **13 fully Sinhala-dubbed Korean drama series — 158 full episodes** (starting with all 67 episodes of *Boys Over Flowers*, plus *My Love from the Star*, *Aftermath* S1–S2, *Secret Queen Makers*, *7 First Kisses* and more), from Sri Lankan dubbing channels such as SL Drama Planet, DIAA Productions and others. The series catalogue lives in `js/series-data.js` and is expanded into episode posts in `js/core.js`; episodes are excluded from the home feed/browse grid and reached via the series hub, episode rail, Up Next and search. No copyrighted footage is hosted here: only local poster thumbnails (`video/kdrama-*.jpg` and `video/series/<series-slug>/<NN>.jpg`) are stored, and the privacy-enhanced `youtube-nocookie.com` host is used. The player script (`https://www.youtube.com/iframe_api`) is loaded lazily, only when a visitor plays a video. Each post carries a credit line naming its source ("Official trailer: … via …" or "Sinhala Dubbed") with a "Watch on YouTube" link. These videos are third-party promo/dubbed footage, not VOX's own performance.

All video posts share one cinema overlay (`#video-modal`) with custom play/pause, scrubber, mute, fullscreen, keyboard shortcuts (`Space`/`K` play-pause, `←`/`→` seek 5s, `M` mute, `F` fullscreen, `Esc` close) and focus trapping. Closing the overlay pauses playback and leaves a floating mini player (poster, progress, title, resume/reopen/close). Local post pages embed a native `<video controls>` inline; starting an inline video stops the overlay / mini player.

### Reliable local video playback

The Worker answers byte-range requests for `/video/*.mp4` with real `206 Partial Content`, `Content-Range`, `Content-Length` and `Accept-Ranges: bytes` responses (including open-ended and suffix ranges, plus `416` for out-of-range requests). This matters because Cloudflare Pages asset fetches ignore `Range` and omit `Content-Length`; the Worker therefore reads the media body once into a small bounded in-memory cache and slices 206 responses from it. Without this, iOS Safari and some mobile media engines refuse to start or seek MP4s. `HEAD` requests and non-media assets are unaffected.

## Access, Google sign-in & security

**Browsing is public** — every page, video, note and comment thread is visible to all visitors with no login. Login is only needed for posting:

- **Comments (`post.html`):** anyone can read comments. To post, visitors sign in with Google. While signed out the comment form is hidden behind a sign-in card; the submit handler checks sign-in status again. Comments are stored in Cloudflare D1 with Owner/Admin badges, pinned/featured/hidden states and moderation controls; the commenter’s email is kept private in D1 and never returned by public comment APIs or displayed. Owners/admins with `moderate` can hide, unhide, pin, feature or delete comments and manage the banned-word list.
- **Owner studio (`studio.html?login=1`):** owners and appointed admins sign in with Google. Signed-out visits to `studio.html` redirect to `index.html`; the `?login=1` URL (used by the footer “Owner studio” link) opens the sign-in gate. Cloudflare verifies each Google ID token on the server before accepting studio actions. `OWNER_EMAIL` is a Cloudflare secret, never a file in this repo; additional owners and admins are appointed from Owner Studio and stored in D1.
- **Sessions:** Google sign-in sessions are limited by the signed ID token expiry. The browser keeps the current Google credential in `sessionStorage` only, and “Sign out” clears the local session and in-memory credential.
- **Legacy local posts:** posts previously saved under `vox_custom_posts` remain visible in the browser that created them. New posts use the Cloudflare D1 database and appear for every visitor.
- **Security hardening:** writes require a verified Google Bearer token, an exact same-origin `Origin` (plus `Sec-Fetch-Site: same-origin` when the browser sends it), and a bounded `application/json` object body. Invalid JSON returns `400`, unsupported content types `415`, oversized bodies `413`, unsupported API methods `405` with an `Allow` header, and unexpected failures a generic `500` without internal details. The Worker verifies the token signature against Google's keys (RS256, `kid`, JWK key type/use) and checks issuer, audience, `azp`, expiry, issue time, not-before, verified email and account claims. Admin permissions, roles, suspension booleans, comment moderation flags, event types/values, slugs, emails, cover IDs, glyphs, dates, likes and backup settings are validated strictly on the server.
- **Server-side content sanitizing:** rich post HTML is sanitized by both the browser and the Worker with the same strict tag/attribute allowlist (no scripts, styles, iframes, images, embeds, inline event handlers or `javascript:` links). The Worker re-sanitizes on publish, edit, backup restore and every public/studio read, and it deep-sanitizes stored comments, credits, profiles, settings and moderation lists, so tampered D1 rows cannot inject markup.
- **Rate limits:** bounded in-memory per-isolate buckets throttle authentication attempts (`600/min` per IP), public analytics events (`120/min` per IP), comment posts (`15/min` per IP plus an `8s` per-account cooldown) and owner backup restores (`10/min` per owner). The media byte-range cache and HTML sanitizer cache are also size-bounded.
- **Static asset protection:** source, config and data files are never publicly served by the Worker — `_worker.js`, `schema.sql`, `README.md`, `wrangler.*`, package/lock files, `.env`, dotfiles/dot-directories, `functions/`, `node_modules/`, tests, scripts, backup/config/map/source extensions, encoded traversal and control characters all return `404` with `no-store`. Only `GET` and `HEAD` are allowed for static assets (`405` with `Allow: GET, HEAD` otherwise), and media byte-range handling is restricted to audio/video responses.
- **Browser headers & CSP:** responses set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, a strict `Permissions-Policy` (microphone/camera/geolocation/payment off; fullscreen for self; autoplay delegated only to YouTube embed hosts), HSTS on HTTPS, and a Content Security Policy with `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `script-src-attr 'none'`, `worker-src 'none'`, `manifest-src 'self'`, Google sign-in styles/fonts, and the YouTube/Cloudflare endpoints the site actually needs. `studio.html` / `/studio` are marked `noindex, nofollow` and served `no-store`.
- **Access model:** shared studio actions go through `_worker.js`. Owner and admin permissions are decided by the server using `OWNER_EMAIL`, appointed owners and the D1 `admins` table — never by a client-side email hash or passphrase.

### Roles and granular permissions

- **Owner** — the account whose email matches the Cloudflare secret `OWNER_EMAIL`, plus any owners appointed in D1. Owners always receive `publish`, `delete`, `moderate`, `curate`, and are the only role that can use owner-only areas: Access, Profile, Analytics, Backup/Restore, Activity log and permanent delete (purge). Owner Studio uses the gold owner theme, technical logo and access card.
- **Admin** — appointed by an owner with an explicit permission set (default `publish` + `delete`; stored as JSON in `admins.permissions`). `publish` allows creating/editing posts and uploading media (videos and posters); `delete` allows moving posts to Trash and deleting media library items; `moderate` unlocks the Comments tab (hide/unhide/pin/feature/delete + banned words); `curate` unlocks Curation (featured post, Owner’s Picks, Top 10) and Site controls (owner headline, announcement bar). The Media tab is available to admins with `publish` or `delete`. Admins see the steel-blue “Admin workspace” theme and never see owner-only tabs, cards or the technical logo. Admins can be suspended from access without deleting their record.
- **Visitor** — browses, watches and reads freely; Google sign-in is only required to comment or to enter the studio when appointed. Local fallback browser accounts can never unlock the studio.

The studio’s owner sign-in unlock animation is a short, one-shot transition (flat SVG lock + line + “Studio unlocked” label). It plays once per unlock, never loops, and is skipped entirely under `prefers-reduced-motion: reduce`.

### Studio features

- **Posts:** publish shared posts (text or video/YouTube trailer), save drafts, schedule for a future go-live time, move to Trash, restore trashed posts, permanently delete (purge, owner-only) and filter by status. Scheduled/draft/trashed posts are excluded from public APIs until live.
- **Media library:** the Media tab (shown to admins with `publish` or `delete`) lists videos stored on the self-hosted mini server. Upload MP4/M4V/WebM/MOV files up to 2 GB from a phone or computer in ordered, retryable 4 MiB chunks with progress and cancel; the browser reads the duration and captures a poster frame, with an optional custom poster (JPEG/PNG/WebP up to 4 MB). **Create post** prefills title, video URL `/media/<id>`, poster URL `/media/<id>/poster` and duration; **Delete** removes the video and poster. Uploads need `publish`; deletes need `delete`.
- **Curation:** pick the featured billboard post, mark Owner’s Picks, and order the Top 10 row with add/remove/move controls.
- **Site controls & profile:** announcement bar (text, optional link label + URL), optional homepage headline/subtitle override, and owner profile (name, avatar path/URL, tagline, signature) shown on the homepage.
- **Moderation:** review all D1 comments, pin/feature/hide/delete, and configure banned words.
- **Analytics & activity:** 14-day views/plays chart and per-post top table from D1 `events`; backup export/restore and a studio activity log (owner-only).
- **Access:** owner-only list of owners/admins with role, permission checkboxes, suspend/resume and removal. The primary `OWNER_EMAIL` account cannot be suspended or removed here.

### Set up Google sign-in

Google sign-in is configured with Google Identity Services. The browser client ID is in `google.clientId` in `js/config.js`. Site administration also verifies Google ID token signatures in the Cloudflare Worker before accepting owner or admin actions. If the client ID is ever cleared, the site falls back to a sign-in dialog that asks for a display name and email (stored only in the browser session) so commenting still works locally and on `file://`. Local fallback accounts can never unlock the owner studio.

To create or replace the OAuth client ID:

1. Open the [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → **Create credentials → OAuth client ID → Web application**.
2. Add your site's origins under **Authorized JavaScript origins** (`https://voxwebsite.pages.dev` for the Cloudflare Pages site, `https://wegalad-netizen.github.io` for the GitHub Pages mirror, and optionally `http://localhost:8099` for local preview — no trailing slash, no wildcards). Google sign-in needs an `http(s)` origin, so it will not work from `file://`.
3. Copy the client ID (it ends in `.apps.googleusercontent.com`) into `google.clientId` in `js/config.js`.
4. To enable shared administration, set the Cloudflare Pages secret `OWNER_EMAIL` to the owner's lowercase Google email. The address stays in Cloudflare settings and is not placed in the public files. The Worker accepts only verified Google accounts.
5. Set the OAuth consent screen's publishing status to **In production** so any visitor can sign in (in “Testing”, only listed test users can).
6. Reload the site. Google's official button renders and the name-and-email dialog is not used.

The popup flow uses Google Identity Services (`https://accounts.google.com/gsi/client`). The browser reads basic profile claims for display, while `_worker.js` verifies the token signature, issuer, audience, expiry and issue time with Google public keys before any shared admin or publishing action.

### Owner access security

Owner access uses verified Google sign-in and server-side role checks. Owner identity is controlled only by the Cloudflare secret `OWNER_EMAIL` plus appointed owners in D1. Do not add owner emails, passphrases, API tokens, or other credentials to public files or ZIP archives. Store `OWNER_EMAIL` as a Cloudflare secret (lowercase Google email) and appoint additional owners/admins from Owner Studio. If the secret is missing, owner-only actions fail closed.

## Media library, mini server & Studio apps

VOX Studio can host videos uploaded from a phone or computer instead of relying on YouTube or external storage. Uploaded files live on a self-hosted **mini media server** (`vox-media-server/` alongside this folder — Node 18+, zero npm dependencies) that runs on a Termux phone or a PC. The Cloudflare Worker keeps the connection details secret, proxies authenticated studio actions, and serves public playback with byte-range support.

### How uploads and playback work

1. An owner or admin opens **Studio → Media**, picks a video (MP4, M4V, WebM or MOV, up to 2 GB) and an optional poster. The browser probes the duration and can capture a poster frame from the video.
2. The browser sends 4 MiB chunks to `https://voxwebsite.pages.dev/api/media/upload/...` with the user's Google Bearer token. The Worker verifies the role and permission, then forwards each chunk to the mini server with the private `x-media-key` header. Ordered retries are idempotent, so a dropped connection can resend the same chunk safely.
3. After upload, **Create post** prefills title, video `/media/<id>`, poster `/media/<id>/poster` and duration. Publishing the post makes those same-origin URLs public for the normal player; the Worker proxies `Range` and `If-None-Match` requests and passes through `206`, `416`, `304` and `HEAD` responses, so seeking works on phones and computers.
4. Posters and videos can be deleted from the Media tab by accounts with `delete`. Deleting removes the files immediately, so posts that still point at the old URL show a `404` until edited.

### Access control

- **Studio media APIs:** `GET /api/media` requires an owner or appointed admin. Upload start/chunk/finish and poster updates require `publish`; deleting media requires `delete` (owners have all permissions). Signed-out requests get `401`. Signed-in non-admin visitors, suspended admins and suspended owners resolve to the visitor role and get `403`. Mutation requests also require a same-origin `Origin` (plus `Sec-Fetch-Site: same-origin` when sent).
- **Public playback:** `GET`/`HEAD /media/<id>` and `/media/<id>/poster` are readable without sign-in so posts play for visitors. IDs are random 16-character hex values, listed only through the authenticated studio API, and only exposed in posts created by an owner or admin. Other `/media/...` paths return `404`; methods other than `GET`/`HEAD` return `405`.
- **Mini server:** every route, including `/health`, requires `x-media-key` and returns `403` without the secret. The server binds to `127.0.0.1`; only the tunnel and the Worker can reach and authenticate to it. `MEDIA_KEY` lives only in the Worker secret and `vox-media-server/config.env` — never in browser code or this repository.
- **Studio apps:** the Android launchers add role-specific interface gating on top of the same server checks (see below).

### Connect the mini server

The companion folder `vox-media-server/` holds the server, tunnel helper scripts and its own README. In short:

```bash
cd /data/data/com.termux/files/home/vox-media-server
./start.sh                         # or: nohup ./start.sh >> server.log 2>&1 & echo $! > server.pid
bash start-tunnel.sh               # starts cloudflared, writes https://<random>.trycloudflare.com to tunnel-url.txt
node tools/set-worker-env.mjs      # sets MEDIA_ORIGIN + MEDIA_KEY on the voxwebsite Pages project (needs a Cloudflare API token)
```

Add these two variables to the `voxwebsite` Pages project (Production and Preview) before deploying:

| Variable | Type | Value |
| --- | --- | --- |
| `MEDIA_ORIGIN` | plain text | Public HTTPS origin of the mini server tunnel only, e.g. `https://example.trycloudflare.com` (no path or trailing slash) |
| `MEDIA_KEY` | secret text | 64-character shared key; must match `MEDIA_KEY` in `vox-media-server/config.env` (16+ characters) |

The same variables can be added in the Cloudflare dashboard under **Workers & Pages → voxwebsite → Settings → Variables and Secrets**. Create a new deployment after changing them; without them, studio media calls and `/media/...` return `503` with a "media server is not connected" message. Quick tunnel addresses change when a new tunnel starts; update `MEDIA_ORIGIN` and redeploy if that happens. For a permanent hostname, use a named Cloudflare Tunnel pointed at `http://127.0.0.1:8787`.

### Android Studio apps

Two release APKs in `vox-apps/dist/` open Studio in Chrome as Trusted Web Activities: `VOX-Owner.apk` (`dev.vox.owner`, `?app=owner`) and `VOX-Admin.apk` (`dev.vox.admin`, `?app=admin`). The Owner app accepts only the owner account and blocks admins and visitors; the Admin app accepts appointed admins with only their permitted tools, blocks visitors and signed-out guests, and limits an owner who signs in there to admin tools (owner-only Access, Profile, Analytics and Backup/Activity stay hidden). Blocked states in both apps do not fetch studio data. The Worker remains the authority for every request.

Chrome verifies the apps against `https://voxwebsite.pages.dev/.well-known/assetlinks.json`, which the Worker serves from the `ASSETLINKS` list in `_worker.js` using the signing-certificate SHA-256 fingerprints from `vox-apps/keys/`. If the app signing keys are regenerated, the fingerprints and asset links must be updated and the site redeployed. Full install, role rules and rebuild notes are in `vox-apps/README.md`. The media APIs and app verification require the Cloudflare Pages deployment; the GitHub Pages mirror does not run the Worker.

**App auto-updates:** both apps check `https://wegalad-netizen.github.io/updates/owner.json` or `admin.json` before opening Studio. The feed and its versioned APKs live in `updates/` in this repo, so a push publishes the update through GitHub Pages without depending on the media server tunnel. The app checks the APK's exact byte count and SHA-256 from the manifest, then hands it to Android's package installer, which always asks for confirmation and requires allowing installs from the app once. The updater arrives in version 1.1 (versionCode 2); version 1.0 apps must be replaced manually once. Releases are built, signed, staged and published automatically by the **Publish VOX Android apps** GitHub Actions workflow (`.github/workflows/publish-apps.yml`) from app source in `_apps/` and metadata in `_apps/release.json`; `_apps/publish-update.sh` does the same locally. The current release is 1.2 (versionCode 3). The Cloudflare Pages deployment also serves `/updates/` as a static mirror when the site is deployed.

## Site name, home entry & install

- The home page is `index.html` (the site root `/` serves it). Visitors always land on the public home page; nothing opens a login screen on first load.
- The owner studio is only opened from the footer’s “Owner studio” link (`studio.html?login=1`). Visiting `studio.html` directly while signed out redirects to `index.html`.
- Every page sets `<title>`, `application-name`, `og:site_name` and `apple-mobile-web-app-title` to **VOX**, and links `manifest.webmanifest` (name `VOX`, short name `VOX`, icons `assets/icon-192.png`, `assets/icon-512.png`, `assets/icon-maskable-512.png`). Use the browser’s **Add to Home Screen / Install app** option to save the site as **VOX** with the VOX icon.

## Shared studio setup (Cloudflare)

The root `_worker.js` handles the shared admin and post API. Before it can publish data, configure the existing `voxwebsite` Pages project:

1. In Cloudflare, create a D1 database and run the SQL in `schema.sql`.
2. In the Pages project, open **Settings → Bindings → Add → D1 database binding**. Use **`VOX_DB`** as the variable name and select that database, then redeploy.
3. Under the project settings, add the `GOOGLE_CLIENT_ID` variable and the `OWNER_EMAIL` secret. Set the secret to the owner Google account email in lowercase (never commit it to the repo).
4. Apply `schema.sql` to the D1 database. Fresh databases get all tables and indexes. For a database created with the earlier schema, run `schema.sql` (which creates `settings`, `events`, `comments`, `activity_log` and their indexes) and also apply these one-time column migrations:

```sql
ALTER TABLE admins ADD COLUMN permissions TEXT NOT NULL DEFAULT '["publish","delete"]';
ALTER TABLE admins ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admins ADD COLUMN last_seen_at TEXT;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
ALTER TABLE posts ADD COLUMN status TEXT NOT NULL DEFAULT 'published';
ALTER TABLE posts ADD COLUMN scheduled_at TEXT;
ALTER TABLE posts ADD COLUMN deleted_at TEXT;
ALTER TABLE posts ADD COLUMN author_email TEXT;
ALTER TABLE posts ADD COLUMN author_name TEXT;
ALTER TABLE site_owners ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_owners ADD COLUMN last_seen_at TEXT;
```

5. Deploy the project files, including `_worker.js` and `schema.sql`. An owner can then open **studio.html?login=1**, go to **Access**, enter a Google account email, choose **Owner** or **Admin**, select granular permissions, and add the account.
6. To enable the Media tab and the Android Studio apps, add `MEDIA_ORIGIN` and `MEDIA_KEY` as described in [Media library, mini server & Studio apps](#media-library-mini-server--studio-apps), then create a new deployment.

Only an owner can appoint, suspend or remove site owners and admins. Admin permissions are enforced server-side by the Worker for every POST/PUT/PATCH/DELETE request, not just hidden in the UI. Owner access is verified server-side from the `OWNER_EMAIL` secret and D1 owners; no owner email is included in the public config.

## Deploying

The site is published in two places from the same source files:

- **Cloudflare Pages (primary):** https://voxwebsite.pages.dev/ — a direct-upload Pages project named `voxwebsite` (no build step). Publish changes by uploading the folder to the `voxwebsite` Pages project (Wrangler: `wrangler pages deploy . --project-name=voxwebsite --branch=main`, or the Cloudflare dashboard → Workers & Pages → `voxwebsite` → Create deployment). Cloudflare Pages serves clean URLs (`/about`, `/post?slug=…`); `.html` links redirect automatically.
- **GitHub Pages (mirror):** https://wegalad-netizen.github.io/ — served from the `main` branch of `wegalad-netizen/wegalad-netizen.github.io` (a GitHub Pages user site). To publish changes:

```bash
git add -A && git commit -m "Update site" && git push
```

GitHub Pages redeploys automatically within a minute. If you fork or rename the repo, enable **Settings → Pages → Source: Deploy from a branch → main / (root)**.

The Media tab, `/media/<id>` playback, media APIs and `/.well-known/assetlinks.json` are served by the Cloudflare Worker. Deploy to Cloudflare Pages and set the Worker variables/secrets for those features; the GitHub Pages mirror is static and does not include them. After changing Worker variables, create a new Cloudflare Pages deployment so the values take effect. App auto-update files under `updates/` are plain static files served by both hosts; the apps read them from the GitHub Pages mirror, and the **Publish VOX Android apps** workflow updates them automatically when `_apps/` metadata changes (or when run manually from the Actions tab).

After deploying, add both origins (`https://voxwebsite.pages.dev` and `https://wegalad-netizen.github.io`) to **Authorized JavaScript origins** for your Google OAuth client ID so real Google sign-in works on the live site.

## Search engines & SEO

The site is built to be crawled and indexed for searches like **"Vox website"**, **"VOX Voice-Over Team"**, Sinhala-dubbed K-Drama titles and episode names.

- **Pre-rendered canonical pages:** `_seo/build.mjs` reads `js/posts.js` and `js/series-data.js` and writes static, crawlable pages with unique titles, descriptions, canonical URLs, Open Graph/Twitter tags and JSON-LD (Organization, WebSite, VideoObject, TVEpisode/TVSeries, Article, BreadcrumbList):
  - `/watch/<slug>/` — video posts, trailer reads and all 158 Sinhala-dubbed episodes (including the legacy `boys-over-flowers-sinhala-dubbed` slug)
  - `/notes/<slug>/` — text-only booth notes
  - `/shows/<slug>/` — full series hubs with the complete episode guide
- **Static fallbacks:** `index.html` and `series.html` contain real headings, cards, series tiles and links inside `<!-- seo:…:start/end -->` marker blocks, so crawlers see the full catalogue before JavaScript runs; the interactive JS replaces those blocks on load. The home page has one visible-for-crawlers `<h1>` (“Vox Website — VOX Voice-Over Team…”), and `/?q=…` pre-fills the browse search.
- **`post.html?slug=` and `series.html?slug=`:** JavaScript updates their canonical URL to the matching `/watch/…/`, `/notes/…/` or `/shows/…/` page and updates OG/JSON-LD metadata. Unknown slugs and the bare templates are set to `noindex, follow`. Custom posts published in Studio canonicalize to `/post?slug=<slug>`.
- **`robots.txt`, `sitemap.xml`, `404.html`:** generated at the repo root. The sitemap lists home, series, hire, about, all full series hubs, all feed posts and all episodes (190 URLs) with poster images. Studio on-page content is `noindex` and disallowed in `robots.txt`; API, media, updates and tool folders are disallowed.
- **Worker sitemap:** `_worker.js` serves `/sitemap.xml` by merging the static sitemap with published custom posts from D1 (drafts, deleted and future scheduled posts excluded) so Studio posts are discoverable on the Cloudflare deployment too. It also blocks `/_seo/` and `/_apps/` from being served.
- **IndexNow (Bing, Yandex, Seznam, Naver, Yep):** a root `<key>.txt` file verifies host ownership, `_seo/ping-indexnow.mjs` submits every sitemap URL, and `.github/workflows/seo-indexnow.yml` waits for the GitHub Pages build after each site push to `main` and submits automatically. Run manually with:

```bash
node _seo/build.mjs                  # regenerate pages, sitemap, robots, root fallbacks
node _seo/ping-indexnow.mjs --dry-run
node _seo/ping-indexnow.mjs          # submit to IndexNow after the site is live
```

- **Canonical host:** the default is `https://wegalad-netizen.github.io`. To make `https://voxwebsite.pages.dev` canonical instead (after Cloudflare can be deployed), rebuild and commit with that origin and update the workflow's `--origin`:

```bash
VOX_SITE_ORIGIN=https://voxwebsite.pages.dev node _seo/build.mjs
# also change --origin in .github/workflows/seo-indexnow.yml, then deploy the folder to Cloudflare Pages
```

- **Google Search Console (one-time manual step):** Google does not use IndexNow. Sign in to [Google Search Console](https://search.google.com/search-console) with the site owner account, add the URL-prefix property `https://wegalad-netizen.github.io/`, verify it (HTML tag `<meta name="google-site-verification" …>` in `index.html` or the provided verification HTML file in the repo root), then **Sitemaps → submit `sitemap.xml`** and use **URL Inspection → Request indexing** for `/`, `/series` and a few top `/shows/…/` and `/watch/…/` pages. Bing Webmaster Tools can also import from Search Console; IndexNow above already notifies Bing automatically.

Re-run `node _seo/build.mjs` whenever you edit `js/posts.js`, `js/series-data.js`, the post/series card data shape or the root head metadata. Indexing is not instant: search engines typically take days to a few weeks to crawl new pages, and the generic query "Vox website" competes with Vox Media, so expect the site to rank first for more specific queries (for example “Vox Website VOX Voice-Over Team” or a series/episode title) before the broad one.

## Preview locally

From this folder:

```bash
python3 -m http.server 8080
# or: npx serve -l 8080
```

Then open `http://localhost:8080`.

Local MP4 clips work offline and when opening `index.html` directly, **but K-Drama trailers need internet access and an `http(s)` origin** — run the local server so the YouTube IFrame API can embed them. If a trailer can't load, the credit row and the "Watch on YouTube" link still work.

## Project structure

```
vox-website/
├── index.html · post.html · hire.html · about.html · studio.html
├── watch/ · notes/ · shows/      Pre-rendered static SEO pages (generated by _seo/build.mjs; do not edit by hand)
├── robots.txt · sitemap.xml · 404.html  Search-engine files generated by _seo/build.mjs
├── <indexnow-key>.txt            IndexNow host-verification key file (value = file name without .txt)
├── _seo/
│   ├── build.mjs                 Static SEO generator: canonical pages, JSON-LD, sitemap, robots, root fallbacks
│   └── ping-indexnow.mjs         Submits sitemap URLs to IndexNow after deploy
├── _worker.js                    Cloudflare Worker: verified Google roles, granular admin permissions, D1 posts/drafts/scheduling/trash, settings/curation/profile, comments + moderation, analytics events, activity log, backup/restore, media library API + range streaming proxy, assetlinks.json, local video byte ranges, CSP/security headers, dynamic /sitemap.xml merge (D1 custom posts)
├── schema.sql                    D1 schema: admins (permissions/suspended), site_owners, posts (status/scheduled/deleted), settings, events, comments, activity_log
├── updates/
│   ├── owner.json · admin.json   VOX Owner / VOX Admin auto-update manifests (versions, sizes, SHA-256, notes)
│   └── VOX-Owner-<code>.apk · VOX-Admin-<code>.apk  signed update APKs staged by _apps/publish-update.sh
├── _apps/                        VOX Owner / Admin Android app source (trusted web activity launchers + auto-updater), release.json, build/stage scripts; signing keys/build/dist are git-ignored; hidden from GitHub Pages because it starts with _
├── .github/workflows/
│   ├── publish-apps.yml          Builds the Android apps with repository signing secrets, verifies fingerprints, stages updates/ and requests a GitHub Pages build
│   └── seo-indexnow.yml          Waits for the GitHub Pages build after site pushes and submits sitemap.xml to IndexNow
├── manifest.webmanifest  web app name "VOX" + icons for Add to Home Screen / install
├── css/
│   ├── motion.css       touch-aware menu, button and reveal animations
│   ├── style.css        base layout, header, hero, cards, post page, footer
│   ├── components.css   like/comment buttons, forms, comments, wall
│   ├── pages.css        services, tiers, rate estimator, FAQ, profile, specs
│   ├── plex-base.css    streaming-style reskin (tokens, buttons, tiles, all pages, announcement bar, pick badges)
│   ├── plex-video.css   poster covers, media chips, post video embeds, cinema overlay, YouTube facade, mini player, owner comment UI
│   ├── plex-home.css    billboard + content rows, community wall, owner profile, curated cards
│   ├── studio.css       studio gate, owner gold / admin steel-blue themes, one-shot unlock transition, composer, media upload/library, moderation, access + backup/log panels
│   └── motion.css       touch-aware menu, button and reveal motion
├── js/
│   ├── config.js        email, social links, owner display name, Google client ID, rate estimator settings
│   ├── posts.js         seed posts, cover art selection, seed comments
│   ├── core.js          shared helpers, icons, cards, likes, D1 comments + local fallback helpers, newsletter, Google sign-in, server-verified roles/permissions, settings + announcement bar, media API helpers, HTML sanitiser, watch history, My List, analytics events
│   ├── video.js         shared video engine: cinema overlay, custom controls, YouTube trailers, mini player
│   ├── home.js          billboard, curated rows/Top 10, filters/search (+ ?q= prefill), owner profile/hero, community wall
│   ├── post.js          post page, video embed, TOC, Google-gated D1 comments, share, related, per-post SEO/canonical updates
│   ├── hire.js          rate estimator, brief form, FAQ accordion
│   ├── about.js         contact form
│   └── studio.js        owner/admin studio: sign-in gate, unlock transition, app-mode role gating, posts/drafts/scheduling/trash, media upload/library, curation, site controls, profile, moderation, analytics, access, backup/restore, activity log
├── assets/
│   ├── logo.png                     transparent white VOX logo (header/footer/about)
│   ├── vox-technical-logo.jpg       owner-only technical logo in the studio header
│   ├── favicon.png
│   └── vox-logo-original.jpg        original logo from the gallery
└── video/
    ├── neon-horizons.mp4 / .jpg             Mixkit #41160 (city at night) — 13s
    ├── map-in-the-attic.mp4 / .jpg          Mixkit #50726 (library shelf) — 8.6s
    ├── quiet-hours.mp4 / .jpg               Mixkit #1724 (reading, close up) — 12.7s
    ├── last-train-home.mp4 / .jpg           Mixkit #1622 (subway train) — 16s
    ├── give-your-story-a-voice.mp4 / .jpg   Mixkit #2955 (studio microphone) — 12.9s
    ├── kdrama-queen-of-tears.jpg            poster for YouTube Gg2D8zrzlOA (Netflix K-Content)
    ├── kdrama-crash-landing-on-you.jpg      poster for YouTube eXMjTXL2Vks (Netflix K-Content)
    ├── kdrama-lovely-runner.jpg             poster for YouTube 5kk0dYa8Ccc (CJ ENM Global)
    └── kdrama-hometown-cha-cha-cha.jpg      poster for YouTube z66fazyp3-M (Netflix K-Content)
```

Companion folders outside this repository: `../vox-media-server/` (mini media server, tunnel scripts, storage) and `../vox-apps/` (Android Owner/Admin apps and signing keys).

## Customize

### 1. Replace the stock videos with VOX's own recordings

- **Local clip:** drop an MP4 (H.264/AAC, 16:9 — 720p keeps files small) and a 16:9 poster JPG into `video/`, update `video`, `poster` and `duration` (seconds) in `js/posts.js`, and set `credit: null` once the footage is yours. The billboard plays local videos muted in a loop; the post page embeds a native `<video controls>`.
- **Different YouTube trailer:** set `youtube` to the video id (the part after `watch?v=`), `video: null`, add a poster image, and update `credit` plus `duration`. The trailer loads only after a play click, in the shared overlay. Please keep trailer credits accurate and only embed official channels.
- **To remove the K-Drama row:** delete or recategorize those posts; rows and category chips are generated automatically from `js/posts.js`. If you remove all K-Drama posts, also remove the `kdrama` entry in the `configs` array in `js/home.js`.

The five stock clips are silent B-roll: replace them with real recordings of the team's voices before launch so the videos showcase the voice work, not just placeholder visuals.

### 2. Add or edit content

Open `js/posts.js` and copy a post block. Fields:

- `slug` — unique URL id used in `post.html?slug=…`
- `title`, `excerpt`, `category`, `date` (`YYYY-MM-DD`)
- `type` — `"video"` or `"update"` (text-only)
- `video` — local MP4 path like `"video/neon-horizons.mp4"`, or `null` (for YouTube posts and updates)
- `youtube` — YouTube video id for an embedded trailer, or `null`
- `poster` — 16:9 image path used as cover/thumbnail, or `null`
- `duration` — seconds (used on cards, billboard, mini player and progress fallback)
- `credit` — `{ label, title, source, url, license }` for third-party footage, or `null` for original VOX videos. `label` defaults to `"Preview footage"`; K-Drama trailers use `"Official trailer"`.
- `cover` — `cover-1` … `cover-6` (CSS art fallback for text-only posts; colors live in `css/style.css` / `css/plex-base.css`)
- `glyph` — big lettering on the CSS cover (`AD`, `?!`, `Aa`…)
- `likes` — starting like count
- `comments` — seed comments `{ name, text, date }`
- `content` — HTML body; `<h2>` headings are turned into the table of contents automatically

Categories are picked up automatically for the filter chips and rows. If you add a new category, you can also add a row for it in `js/home.js` (`configs` array).

### 3. Site settings

Edit `js/config.js`:

- `email` — where brief/contact mailto links go
- `socials` — footer social links (replace the placeholder URLs)
- `rates` — base fee, per-word rate, minimum words and multipliers used by the rate estimator
- `owner` — fallback owner display name; real owner access is verified by the Worker (see “Access, Google sign-in & security” above)
- `google.clientId` — Google OAuth Web client ID for commenting and studio sign-in; leave empty for the local name-and-email sign-in dialog (which never unlocks the studio)

Public homepage content is managed in **Owner Studio → Curation / Site / Profile** and stored in D1: featured billboard post, Owner’s Picks, Top 10 order, optional site headline/subtitle, announcement bar and owner profile card. `js/config.js` keeps static contact, social, rate-estimator and owner-name settings.

### 4. Header search icon

The magnifier in the header jumps to the browse section and focuses the search box on the home page; from other pages it links to `index.html#browse`. Search matches titles, excerpts, categories, glyphs and footage credits (e.g. "Netflix", "Mixkit").

## Placeholders to replace before going live

- **Email:** `hello@voxvoice.example` in `js/config.js` and the static `mailto:` fallback links in `hire.html` / `about.html`
- **Social links:** placeholder URLs in `js/config.js`
- **Owner access:** verified Google sign-in and Worker role checks; owner identity comes only from the Cloudflare secret `OWNER_EMAIL` and D1-appointed owners. No public passphrase hash or owner email is stored in the repo.
- **Google sign-in:** `google.clientId` in `js/config.js` holds the live OAuth Web client ID, so real Google accounts are used for commenting and studio access (make sure `https://voxwebsite.pages.dev` and `https://wegalad-netizen.github.io` are listed under Authorized JavaScript origins in Google Cloud Console); see “Set up Google sign-in”
- **Media server & apps:** run `../vox-media-server` and set Worker variables `MEDIA_ORIGIN` + `MEDIA_KEY`; app source lives in `_apps/` (with local signed APKs under `_apps/dist/` via the `~/vox-apps` symlink) and staged auto-update files in `updates/`. The current quick-tunnel origin is temporary; update `MEDIA_ORIGIN` and redeploy if it changes. New app releases are built and published by the **Publish VOX Android apps** GitHub Actions workflow or `_apps/publish-update.sh`.
- **Comments:** seed comments in `js/posts.js` are sample community feedback; new comments require Google sign-in and are stored in D1 when the Worker is deployed (with owner/admin badges and moderation), alongside browser-local fallback storage on static-only previews
- **Videos:** five Mixkit stock clips (silent B-roll) in `video/`, official K-Drama YouTube trailers and 13 full Sinhala-dubbed Korean drama series (third-party promo/dubbed footage; no footage hosted locally)
- **Stats:** `120+` projects, `45+` characters, `6 yrs` on the home page (also `data-count` attributes)
- **Testimonials:** three sample client quotes on `hire.html` (referencing the VOX team)
- **Rates & policies:** rate estimator numbers in `js/config.js`; turnaround, pickup, payment and privacy/AI policies in `hire.html` FAQ and tiers
- **Team bio, specs & timeline:** sample team copy on `about.html` (profile, voice profile specs, journey) and the “Hi, we’re VOX” about strip on `index.html`. If the team has named voice artists, add them here — individual cast pages aren’t built yet.

## How the interactive bits work (and their limits)

The site combines browser storage for visitor conveniences with Cloudflare D1 for shared studio data and comments:

Browser storage (per visitor/device):

- `vox_likes` — liked posts (adds +1 to the starting like count)
- `vox_mylist` — My List bookmarks
- `vox_history` — watch history
- `vox_autoplay` — autoplay preference
- `vox_comments` — legacy browser-local comments kept for fallback/static previews
- `vox_custom_posts` — legacy posts published locally before shared publishing was added
- `vox_user_session` — Google (or local fallback) sign-in profile for commenting: display name, email (kept local, never rendered on comments), optional avatar URL and expiry; the Google credential itself stays in `sessionStorage` (`vox_google_credential`) and is sent as a Bearer token to the Worker
- `vox_newsletter` — newsletter signups
- `vox_projects` — project brief drafts on the hire page

Cloudflare D1 (shared when the Worker and `VOX_DB` binding are configured):

- `admins` — appointed admins with JSON `permissions` (`publish`, `delete`, `moderate`, `curate`), `suspended` flag and `last_seen_at`
- `site_owners` — additional owners appointed by an owner (the primary owner is the `OWNER_EMAIL` secret and is not stored in this table)
- `posts` — shared posts with payload plus `status` (`published`/`draft`/`scheduled`), `scheduled_at`, `deleted_at` (Trash) and author metadata. Scheduled posts become public automatically once their time passes.
- `settings` — keyed studio settings for `site` (headline override, announcement bar, featured post, Owner’s Picks, Top 10), `profile` and `moderation` (banned words)
- `comments` — shared post comments with owner/admin badges, pinned/featured/hidden flags and private email (never returned publicly)
- `events` — anonymous view/play/watch/like analytics used by the studio chart and Top table
- `activity_log` — studio audit trail (publishes, edits, deletes, moderation, access changes, settings, backup/restore)

Uploaded videos and posters are stored on the self-hosted mini server (`vox-media-server/storage`), not in D1 or this repository; D1 records `media.upload` and `media.delete` in `activity_log`.

Comments, studio posts, curation, moderation, access and analytics are shared through D1 once the Cloudflare binding is configured. Static-only previews (e.g. `python3 -m http.server`) have no `/api/*`, so pages degrade gracefully to seed content and browser-local features. Likes, My List, watch history, newsletter signups, brief drafts and contact/brief forms remain browser-local or `mailto:` based.

Performance, accessibility & SEO notes:

- **Fonts:** only Inter (400–800) is loaded on every page; headings, body and code/label text use system stacks as fallbacks, so the studio and content pages share one consistent text rendering.
- **Social/SEO meta:** public pages carry `og:image`/`summary_large_image` cards and the home page includes Organization + WebSite JSON-LD structured data.
- **Keyboard & navigation:** pressing `/` focuses the browse search from anywhere on the home page, the active nav link exposes `aria-current="page"`, `Escape` closes the mobile menu and suggestions, and a floating back-to-top button appears after scrolling (hidden under reduced-motion transitions where applicable).
- **Print:** a print stylesheet hides chrome and players and renders articles and cards on white for clean paper output.

Video playback notes:

- Local MP4 clips are served from `video/` by the static host; the Cloudflare Worker adds real HTTP byte-range (`206 Partial Content`, `Accept-Ranges: bytes`) support so iOS Safari and mobile browsers can start and seek them reliably. They also play offline.
- K-Drama trailers are streamed by YouTube inside an iframe (`youtube-nocookie.com`). Playback requires internet access, and embedding must be allowed for that video (all embedded videos were verified embeddable). If YouTube is blocked or the embed errors, a toast points visitors to the "Watch on YouTube" link.
- Muted billboard background videos pause when the tab is hidden, when the visitor hovers/focuses the billboard, when the cinema overlay is open, and when `prefers-reduced-motion` is on.

Possible future extensions:

- **Forms (brief / contact / newsletter):** Formspree, Getform, Basin or Netlify Forms — replace the `mailto:` submit handlers in `js/hire.js`, `js/about.js`, and `js/core.js`
- **Video hosting at larger scale:** Cloudflare Stream, R2 or a CDN in front of the mini server if traffic outgrows the Termux tunnel; studio uploads are already self-hosted through `vox-media-server/`
- **More shared features:** extend the Worker and D1 schema for shared likes, briefs and newsletter signups

## Logo

The header/footer/about logo comes from your gallery image (`/storage/emulated/0/Pictures/WhatsApp/IMG-20261221-WA0037.jpg`), cropped and converted to a transparent white PNG (`assets/logo.png`). The untouched original is kept at `assets/vox-logo-original.jpg`.
