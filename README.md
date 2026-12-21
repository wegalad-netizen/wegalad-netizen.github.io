# VOX — Voice-Over Team Website

A dark, animated, streaming-style website for **VOX**, a voice-over team. It doubles as a content hub (video demos, K-Drama trailer studies, booth notes, comments) and a hiring site (project briefs, rate estimator, services, FAQ, contact) — all written in the team's voice (“we”, “our”, “VOX”).

The look is inspired by streaming services like watch.plex.tv: a near-black canvas, Plex-gold accent (`#f9be03` / `#e5a00d`), a full-bleed hero billboard carousel, horizontal content rows with scroll arrows, hover-zoom tiles, a cinema-style video overlay, and a fixed header that turns solid on scroll.

No build step — plain HTML, CSS, and JavaScript.

**Live site (Cloudflare Pages):** https://voxwebsite.pages.dev/  
**GitHub mirror (GitHub Pages):** https://wegalad-netizen.github.io/  
**Source repo:** https://github.com/wegalad-netizen/wegalad-netizen.github.io

## Pages

| Page | File | What's on it |
| --- | --- | --- |
| Home | `index.html` | Auto-rotating billboard (local clips play muted behind the active slide; K-Drama trailers show their poster), horizontal rows (Latest drops, K-Drama spotlight, Trending now, Commercial & brand spots, Stories & booth notes), browse-all grid with category chips + search, services, about strip with animated stats, community wall, CTA, newsletter |
| Post / demo | `post.html?slug=…` | Cinema video player (or trailer facade → shared overlay) with custom controls, article content, table of contents + scroll spy, share buttons, likes, comments (Google sign-in required to post), related demos, reading progress |
| Hire VOX | `hire.html` | Service tiers, project brief form (saved drafts + mailto), interactive rate estimator, client testimonials, FAQ accordion |
| About | `about.html` | Team bio, voice profile specs, journey timeline, contact form (opens email app with a prefilled message) |
| Owner studio | `studio.html` | Owner-only publishing: only `autoroice dev` can sign in (owner Google account when configured, or owner passphrase), publish new video/text posts (stored locally) and delete local posts |

Shared pieces: `js/config.js` (site settings), `js/posts.js` (all demo/blog content), `js/core.js` (helpers + UI builders + Google sign-in), `js/video.js` (shared video engine, cinema overlay, YouTube trailer embeds + floating mini player).

## Video demos

Demos are **real video** — no AI-generated footage and no text-to-speech placeholders.

- **Five local clips** (`video/*.mp4` + matching `.jpg` posters) are free-license stock footage from [Mixkit](https://mixkit.co) (Mixkit Stock Video Free License). They are stored in this repo — not hotlinked — so they play offline and on `file://`. The chosen Mixkit files are silent B-roll used as visual placeholders for the team's own recordings; each post carries a "Preview footage: … via Mixkit" credit line.
- **Four K-Drama demos** embed the **official trailers on YouTube** (Netflix K-Content and CJ ENM Global) using the YouTube IFrame Player API. No copyrighted footage is hosted here: only local poster thumbnails (`video/kdrama-*.jpg`) are stored, and the privacy-enhanced `youtube-nocookie.com` host is used. The player script (`https://www.youtube.com/iframe_api`) is loaded lazily, only when a visitor plays a trailer. Each post carries an "Official trailer: … via … — Embedded from YouTube" credit and a "Watch on YouTube" link. These trailers are third-party promo footage, not VOX's own performance.

All video posts share one cinema overlay (`#video-modal`) with custom play/pause, scrubber, mute, fullscreen, keyboard shortcuts (`Space`/`K` play-pause, `←`/`→` seek 5s, `M` mute, `F` fullscreen, `Esc` close) and focus trapping. Closing the overlay pauses playback and leaves a floating mini player (poster, progress, title, resume/reopen/close). Local post pages embed a native `<video controls>` inline; starting an inline video stops the overlay / mini player.

## Access, Google sign-in & security

**Browsing is public** — every page, video, note and comment thread is visible to all visitors with no login. Login is only needed for posting:

- **Comments (`post.html`):** anyone can read comments. To post, a visitor must sign in with Google (or with the owner passphrase). While signed out the comment form is hidden behind a “Sign in to comment” card; the submit handler re-checks sign-in status even if the form is forced visible. Signed-in comments show the person's Google display name (and avatar when available); email addresses are never stored on comments or displayed. Signing in as `autoroice dev` (passphrase or owner Google account) posts with the owner name and an “Owner” badge.
- **Owner studio (`studio.html?login=1`):** linked as “Owner studio” in the footer. Only `autoroice dev` can unlock it — either with the owner's Google account (if `owner.email` is configured) or the owner passphrase. The composer publishes new video/text posts (stored locally) and deletes local posts. `addCustomPost()` / `deleteCustomPost()` re-check owner status even if the UI is tampered with. Opening `studio.html` directly while signed out redirects to the public home page instead of showing a login screen; the footer link adds `?login=1` to open the sign-in screen intentionally.
- **Passphrase storage:** the passphrase is never stored in the code. `js/config.js` holds only a salted, iterated SHA-256 hash (`owner.salt`, `owner.iterations`, `owner.hash`), computed with the pure-JS SHA-256 in `js/core.js` so it also works on `file://`.
- **Default passphrase:** `autoroice-vox-2026` (owner name: `autoroice dev`). **Change it before sharing the site.**
- **Sessions & lockout:** owner passphrase sessions last 12 hours (`owner.sessionHours`); five wrong passphrases lock passphrase sign-in for 30 seconds. Google/local fallback user sessions last up to 7 days (or until the Google token expires). “Sign out” clears the session immediately.
- **Locally published posts:** saved under `vox_custom_posts` in the owner's browser and merged into the home feed, billboard, rows, browse grid and post pages. They are visible only in that browser — to publish for every visitor, add the post to `js/posts.js` (or connect a backend).
- **Security hardening:** custom post HTML is sanitised through a strict allowlist (no scripts, iframes, images, event handlers or `javascript:` links); media/poster URLs must be `https://` or safe relative paths without `..`; all titles, excerpts, comments and studio list items are escaped on render; Google avatar URLs are restricted to `https://` and loaded with `referrerpolicy="no-referrer"`; external links use `rel="noopener noreferrer"`; pages set `referrer` to `strict-origin-when-cross-origin`; custom post content is re-sanitised on read and on render; `localStorage` data is type-checked before use; `studio.html` is marked `noindex, nofollow`.
- **Important limit:** because the passphrase hash, Google client ID and session checks ship to the browser, a determined visitor can bypass a client-side gate (for example via devtools). Google ID tokens are decoded and claim-checked in the browser — their signature is **not** verified without a backend. Do not reuse a sensitive password. For real access control, verify tokens and enforce posting server-side (see “How the interactive bits work” below).

### Set up Google sign-in

Google sign-in is **configured** — `google.clientId` in `js/config.js` holds the site's OAuth 2.0 Web client ID (`206295208542-05faau9oce0bst9tg37q1b1t0vv0j1bs.apps.googleusercontent.com`), so visitors see Google's official “Continue with Google” button and sign in with their real Google account. If the client ID is ever cleared, the site falls back to a sign-in dialog that asks for a display name and email (stored only in the browser session) so commenting still works locally and on `file://`. Local fallback accounts can never unlock the owner studio.

To create or replace the OAuth client ID:

1. Open the [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → **Create credentials → OAuth client ID → Web application**.
2. Add your site's origins under **Authorized JavaScript origins** (`https://voxwebsite.pages.dev` for the Cloudflare Pages site, `https://wegalad-netizen.github.io` for the GitHub Pages mirror, and optionally `http://localhost:8099` for local preview — no trailing slash, no wildcards). Google sign-in needs an `http(s)` origin, so it will not work from `file://`.
3. Copy the client ID (it ends in `.apps.googleusercontent.com`) into `google.clientId` in `js/config.js`.
4. Optionally set `owner.email` to the owner's Google email. That account will then unlock `studio.html` and post owner-badged comments without the passphrase. (Only real, email-verified Google accounts are accepted for this — local fallback accounts are excluded.)
5. Set the OAuth consent screen's publishing status to **In production** so any visitor can sign in (in “Testing”, only listed test users can).
6. Reload the site. Google's official button renders and the name-and-email dialog is not used.

The redirect/popup flow uses Google Identity Services (`https://accounts.google.com/gsi/client`), loaded only when a client ID is configured. The returned ID token is decoded locally to read the name, email, picture and expiry; its `iss`, `aud` and `exp` claims are checked before a session is created. For production-grade verification, send the credential to a backend and validate it with Google's token-info endpoint or client library.

### Change the owner passphrase

Pick a new passphrase, then generate its hash (Node.js, no dependencies) using the same salt and 6000 rounds as `js/config.js`:

```bash
node -e 'const c=require("crypto");const [pass,salt="vox-owner-salt-v1",n="6000"]=process.argv.slice(1);let h=c.createHash("sha256").update(salt+":"+pass,"utf8").digest();for(let i=1;i<+n;i++)h=c.createHash("sha256").update(h).digest();console.log(h.toString("hex"))' "your-new-passphrase"
```

Paste the output into `owner.hash` in `js/config.js` (and change `owner.salt` if you like — changing either signs out existing sessions). To change the owner name, edit `owner.name`; the studio, comments and README references read from that config value.

## Site name, home entry & install

- The home page is `index.html` (the site root `/` serves it). Visitors always land on the public home page; nothing opens a login screen on first load.
- The owner studio is only opened from the footer’s “Owner studio” link (`studio.html?login=1`). Visiting `studio.html` directly while signed out redirects to `index.html`.
- Every page sets `<title>`, `application-name`, `og:site_name` and `apple-mobile-web-app-title` to **VOX**, and links `manifest.webmanifest` (name `VOX`, short name `VOX`, icons `assets/icon-192.png`, `assets/icon-512.png`, `assets/icon-maskable-512.png`). Use the browser’s **Add to Home Screen / Install app** option to save the site as **VOX** with the VOX icon.

## Deploying

The site is published in two places from the same source files:

- **Cloudflare Pages (primary):** https://voxwebsite.pages.dev/ — a direct-upload Pages project named `voxwebsite` (no build step). Publish changes by uploading the folder to the `voxwebsite` Pages project (Wrangler: `wrangler pages deploy . --project-name=voxwebsite --branch=main`, or the Cloudflare dashboard → Workers & Pages → `voxwebsite` → Create deployment). Cloudflare Pages serves clean URLs (`/about`, `/post?slug=…`); `.html` links redirect automatically.
- **GitHub Pages (mirror):** https://wegalad-netizen.github.io/ — served from the `main` branch of `wegalad-netizen/wegalad-netizen.github.io` (a GitHub Pages user site). To publish changes:

```bash
git add -A && git commit -m "Update site" && git push
```

GitHub Pages redeploys automatically within a minute. If you fork or rename the repo, enable **Settings → Pages → Source: Deploy from a branch → main / (root)**.

After deploying, add both origins (`https://voxwebsite.pages.dev` and `https://wegalad-netizen.github.io`) to **Authorized JavaScript origins** for your Google OAuth client ID so real Google sign-in works on the live site.

## Preview locally

From this folder:

```bash
python3 -m http.server 8080
# or: npx serve -l 8080
```

Then open `http://localhost:8080`.

Local MP4 demos work offline and when opening `index.html` directly, **but K-Drama trailers need internet access and an `http(s)` origin** — run the local server so the YouTube IFrame API can embed them. If a trailer can't load, the credit row and the "Watch on YouTube" link still work.

## Project structure

```
vox-website/
├── index.html · post.html · hire.html · about.html · studio.html
├── manifest.webmanifest  web app name "VOX" + icons for Add to Home Screen / install
├── css/
│   ├── style.css        base layout, header, hero, cards, post page, footer
│   ├── components.css   like/comment buttons, forms, comments, wall
│   ├── pages.css        services, tiers, rate estimator, FAQ, profile, specs
│   ├── plex-base.css    streaming-style reskin (tokens, buttons, tiles, all pages)
│   ├── plex-video.css   poster covers, media chips, post video embeds, cinema overlay, YouTube facade, mini player, owner comment UI
│   ├── plex-home.css    billboard + content rows on the home page
│   └── studio.css       owner studio gate, composer and local post list
├── js/
│   ├── config.js        email, social links, owner access hash + optional owner email, Google client ID, rate estimator settings
│   ├── posts.js         posts, cover art selection, seed comments
│   ├── core.js          shared helpers, icons, cards, likes, comments, newsletter, SHA-256 + owner auth, Google sign-in, HTML sanitiser, local custom posts
│   ├── video.js         shared video engine: cinema overlay, custom controls, YouTube trailers, mini player
│   ├── home.js          billboard, rows, filters/search, community wall
│   ├── post.js          post page, video embed, TOC, Google-gated comments, share, related
│   ├── hire.js          rate estimator, brief form, FAQ accordion
│   ├── about.js         contact form
│   └── studio.js        owner sign-in gate, composer, local post management
├── assets/
│   ├── logo.png                     transparent white VOX logo (header/footer/about)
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

## Customize

### 1. Replace the demo videos with VOX's own recordings

- **Local clip:** drop an MP4 (H.264/AAC, 16:9 — 720p keeps files small) and a 16:9 poster JPG into `video/`, update `video`, `poster` and `duration` (seconds) in `js/posts.js`, and set `credit: null` once the footage is yours. The billboard plays local videos muted in a loop; the post page embeds a native `<video controls>`.
- **Different YouTube trailer:** set `youtube` to the video id (the part after `watch?v=`), `video: null`, add a poster image, and update `credit` plus `duration`. The trailer loads only after a play click, in the shared overlay. Please keep trailer credits accurate and only embed official channels.
- **To remove the K-Drama row:** delete or recategorize those posts; rows and category chips are generated automatically from `js/posts.js`. If you remove all K-Drama posts, also remove the `kdrama` entry in the `configs` array in `js/home.js`.

The five stock clips are silent B-roll: replace them with real recordings of the team's voices before launch so the demos showcase the voice work, not just placeholder visuals.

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
- `owner` — name, optional Google email, passphrase salt/iterations/hash and session length for owner-only publishing (see “Access, Google sign-in & security” above)
- `google.clientId` — Google OAuth Web client ID for commenting; leave empty for the local name-and-email sign-in dialog

### 4. Header search icon

The magnifier in the header jumps to the browse section and focuses the search box on the home page; from other pages it links to `index.html#browse`. Search matches titles, excerpts, categories, glyphs and footage credits (e.g. "Netflix", "Mixkit").

## Placeholders to replace before going live

- **Email:** `hello@voxvoice.example` in `js/config.js` and the static `mailto:` fallback links in `hire.html` / `about.html`
- **Social links:** placeholder URLs in `js/config.js`
- **Owner passphrase:** default `autoroice-vox-2026` (hash in `js/config.js`) — change it before sharing the site, and replace the browser-side gate with server-side auth if real security is needed
- **Google sign-in:** `google.clientId` in `js/config.js` holds the live OAuth Web client ID, so real Google accounts are used for commenting (make sure `https://voxwebsite.pages.dev` and `https://wegalad-netizen.github.io` are listed under Authorized JavaScript origins in Google Cloud Console); see “Set up Google sign-in”
- **Comments:** seed comments in `js/posts.js` are sample community feedback; new comments require Google sign-in (or the owner passphrase) and are stored in the visitor's browser only
- **Demos:** five Mixkit stock clips (silent B-roll) in `video/` and four official K-Drama YouTube trailers (third-party promo footage)
- **Stats:** `120+` projects, `45+` characters, `6 yrs` on the home page (also `data-count` attributes)
- **Testimonials:** three sample client quotes on `hire.html` (referencing the VOX team)
- **Rates & policies:** rate estimator numbers in `js/config.js`; turnaround, pickup, payment and privacy/AI policies in `hire.html` FAQ and tiers
- **Team bio, specs & timeline:** sample team copy on `about.html` (profile, voice profile specs, journey) and the “Hi, we’re VOX” about strip on `index.html`. If the team has named voice artists, add them here — individual cast pages aren’t built yet.

## How the interactive bits work (and their limits)

This is a static site, so everything interactive is stored in the visitor's browser via `localStorage`:

- `vox_likes` — liked posts (adds +1 to the starting like count)
- `vox_comments` — comments posted by signed-in visitors and the owner (name, text, date, owner flag, optional https avatar URL — never email)
- `vox_custom_posts` — posts published by the owner from `studio.html`
- `vox_owner_session` / `vox_owner_guard` — owner passphrase session token + sign-in rate limit
- `vox_user_session` — Google (or local fallback) sign-in session for commenting: display name, email (kept local, never rendered on comments), optional avatar URL and expiry
- `vox_newsletter` — newsletter signups
- `vox_projects` — project brief drafts on the hire page

Comments, owner-published posts, briefs, likes and newsletter signups are therefore **local-only features** — other visitors won't see them. The brief and contact forms open the visitor's email app with a prefilled message (`mailto:`), which is how messages actually reach you. To make an owner-published post visible to every visitor, add it to `js/posts.js` or connect a backend.

Video playback notes:

- Local MP4 clips are served from `video/` by your static host. They work offline.
- K-Drama trailers are streamed by YouTube inside an iframe (`youtube-nocookie.com`). Playback requires internet access, and embedding must be allowed for that video (the four current trailers are embeddable). If YouTube is blocked or the embed errors, a toast points visitors to the "Watch on YouTube" link.
- Muted billboard background videos pause when the tab is hidden, when the visitor hovers/focuses the billboard, when the cinema overlay is open, and when `prefers-reduced-motion` is on.

When you're ready for real public interaction, swap in a hosted service:

- **Comments:** the static site gates commenting in the browser (Google sign-in or local name-and-email sign-in, owner passphrase); for real multi-user comments with server-verified identity use Giscus (GitHub Discussions) or Utterances, or add a backend that verifies Google ID tokens and stores comments
- **Owner-only publishing (real security):** replace the client-side passphrase gate with server-side auth (verify the Google ID token on a server, Netlify Identity, Supabase Auth, GitHub OAuth CMS such as Decap/Tina, or your own API) so posts and comments are enforced on the server, not in JavaScript
- **Forms (brief / contact / newsletter):** Formspree, Getform, Basin or Netlify Forms — replace the `mailto:` submit handlers in `js/hire.js`, `js/about.js`, and `js/core.js`
- **Video hosting:** your own MP4s on the static host (or a CDN / Mux / Cloudflare Stream) for local posts; replace the Mixkit clips first
- **Full backend:** Supabase, Firebase, or a small serverless API if you want accounts, real like counts, stored briefs and shared posts/comments

## Logo

The header/footer/about logo comes from your gallery image (`/storage/emulated/0/Pictures/WhatsApp/IMG-20261221-WA0037.jpg`), cropped and converted to a transparent white PNG (`assets/logo.png`). The untouched original is kept at `assets/vox-logo-original.jpg`.
