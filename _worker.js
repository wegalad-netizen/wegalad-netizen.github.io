const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
let googleKeysCache = null;
let googleKeysUntil = 0;
const ALLOWED_CATS = new Set(["Commercial", "K-Drama", "Character", "Narration", "Audio Drama", "Updates"]);
const ALL_PERMS = ["publish", "delete", "moderate", "curate"];
const ADMIN_PERMS = new Set(ALL_PERMS);
const DEFAULT_ADMIN_PERMS = ["publish", "delete"];
const POST_STATUSES = new Set(["published", "draft", "scheduled"]);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,80}$/;
const DEFAULT_SITE = {
  heroTitle: "",
  heroSubtitle: "",
  featuredSlug: "",
  ownersPicks: [],
  top10: [],
  banner: { active: false, text: "", linkLabel: "", linkUrl: "" },
};
const DEFAULT_PROFILE = { name: "", avatar: "", signature: "", tagline: "" };
const DEFAULT_MODERATION = { bannedWords: [] };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function safeHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "DENY");
  headers.set("cross-origin-opener-policy", "same-origin-allow-popups");
  return headers;
}
function secureResponse(response, url) {
  const headers = safeHeaders(response);
  if (url.protocol === "https:") headers.set("strict-transport-security", "max-age=31536000");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=(self), autoplay=(self \"https://www.youtube.com\" \"https://www.youtube-nocookie.com\")");
  headers.set("content-security-policy", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com; script-src 'self' https://accounts.google.com https://apis.google.com https://www.youtube.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://oauth2.googleapis.com https://www.youtube.com https://cloudflareinsights.com https://*.cloudflareinsights.com; frame-src https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com; media-src 'self' https: blob:; upgrade-insecure-requests");
  if (url.pathname === "/studio.html") headers.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
/* Parse a single HTTP byte range. Returns null for unsupported/invalid syntax (serve 200),
   "unsatisfiable" for a 416, or { start, end } (inclusive, 0-based). */
function parseByteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(header || "").trim());
  if (!match) return null;
  const [, first, last] = match;
  if (!first && !last) return null;
  if (!first) {
    const suffix = Number(last);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  if (!Number.isFinite(start) || start >= size) return "unsatisfiable";
  let end = size - 1;
  if (last) {
    end = Math.min(Number(last), size - 1);
    if (!Number.isFinite(end) || end < start) return null;
  }
  return { start, end };
}
/* Slice a ReadableStream to the inclusive byte range [start, end] without buffering the whole file.
   Needed because Cloudflare Pages asset fetches ignore Range headers; iOS Safari and mobile media
   engines require real 206 Partial Content responses to start/seek MP4 playback. */
function sliceBody(body, start, end) {
  const reader = body.getReader();
  let offset = 0;
  return new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) { controller.close(); return; }
          if (!value || !value.byteLength) continue;
          const chunkStart = offset;
          const chunkEnd = chunkStart + value.byteLength - 1;
          offset += value.byteLength;
          if (chunkEnd < start) continue;
          if (chunkStart > end) {
            try { await reader.cancel(); } catch (e) { /* ignore */ }
            controller.close();
            return;
          }
          const from = Math.max(0, start - chunkStart);
          const to = Math.min(value.byteLength, end - chunkStart + 1);
          controller.enqueue(value.subarray(from, to));
          if (chunkEnd >= end) {
            try { await reader.cancel(); } catch (e) { /* ignore */ }
            controller.close();
            return;
          }
          return;
        }
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
}
/* Cloudflare Pages' env.ASSETS.fetch ignores Range and omits Content-Length, returning the
   whole media file as a stream. Cache small media bodies in module memory (bounded LRU) so
   range requests can be answered with exact 206 slices without re-pulling the whole file. */
const MEDIA_CACHE_MAX_TOTAL = 32 * 1024 * 1024;
const MEDIA_CACHE_MAX_ITEM = 16 * 1024 * 1024;
const mediaBodyCache = new Map();
let mediaCacheBytes = 0;
function getCachedMedia(pathname) {
  const entry = mediaBodyCache.get(pathname);
  if (!entry) return null;
  mediaBodyCache.delete(pathname);
  mediaBodyCache.set(pathname, entry);
  return entry;
}
function cacheMedia(pathname, buffer) {
  if (!buffer || buffer.byteLength <= 0 || buffer.byteLength > MEDIA_CACHE_MAX_ITEM) return;
  const old = mediaBodyCache.get(pathname);
  if (old) { mediaCacheBytes -= old.byteLength; mediaBodyCache.delete(pathname); }
  while (mediaBodyCache.size && mediaCacheBytes + buffer.byteLength > MEDIA_CACHE_MAX_TOTAL) {
    const oldestKey = mediaBodyCache.keys().next().value;
    const oldest = mediaBodyCache.get(oldestKey);
    mediaBodyCache.delete(oldestKey);
    mediaCacheBytes -= oldest.byteLength;
  }
  mediaBodyCache.set(pathname, buffer);
  mediaCacheBytes += buffer.byteLength;
}
async function cancelBody(body) {
  if (!body) return;
  try { await body.cancel(); } catch (e) { /* ignore */ }
}
async function withMediaRanges(request, response) {
  const headers = safeHeaders(response);
  const type = headers.get("content-type") || "";
  if (!/^(video|audio)\//i.test(type) || response.status >= 300) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  headers.set("accept-ranges", "bytes");
  if (response.status === 206 || request.method !== "GET") {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const range = request.headers.get("range");
  const declaredSize = Number(headers.get("content-length"));
  if (!range) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const pathname = new URL(request.url).pathname;
  let buffer = null;
  let size = Number.isFinite(declaredSize) && declaredSize > 0 ? declaredSize : 0;
  if (!size) {
    const cached = getCachedMedia(pathname);
    if (cached) {
      buffer = cached;
      size = buffer.byteLength;
      await cancelBody(response.body);
    } else if (response.body) {
      buffer = await response.arrayBuffer();
      size = buffer.byteLength;
      cacheMedia(pathname, buffer);
    }
  }
  if (!size) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const parsed = parseByteRange(range, size);
  if (parsed === "unsatisfiable") {
    await cancelBody(response.body);
    const missHeaders = safeHeaders(response);
    missHeaders.set("accept-ranges", "bytes");
    missHeaders.set("content-range", "bytes */" + size);
    missHeaders.set("content-length", "0");
    return new Response(null, { status: 416, statusText: "Range Not Satisfiable", headers: missHeaders });
  }
  if (!parsed) {
    if (buffer) {
      headers.set("content-length", String(size));
      return new Response(new Uint8Array(buffer), { status: response.status, statusText: response.statusText, headers });
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const length = parsed.end - parsed.start + 1;
  headers.set("content-range", "bytes " + parsed.start + "-" + parsed.end + "/" + size);
  headers.set("content-length", String(length));
  const body = buffer
    ? new Uint8Array(buffer, parsed.start, length)
    : (response.body ? sliceBody(response.body, parsed.start, parsed.end) : null);
  return new Response(body, { status: 206, statusText: "Partial Content", headers });
}
async function readJson(request, maxBytes = 200000) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("Request body is too large.");
  if (!request.body) return {};
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw new Error("Request body is too large."); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("Request body must be valid JSON."); }
}
function base64urlBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
function decodePart(value) {
  return JSON.parse(new TextDecoder().decode(base64urlBytes(value)));
}
async function googleKeys() {
  if (googleKeysCache && Date.now() < googleKeysUntil) return googleKeysCache;
  const response = await fetch(GOOGLE_KEYS_URL, { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!response.ok) throw new Error("Could not load Google signing keys.");
  const body = await response.json();
  const maxAge = Number((response.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 300);
  googleKeysCache = body.keys || [];
  googleKeysUntil = Date.now() + Math.max(60, Math.min(maxAge, 3600)) * 1000;
  return googleKeysCache;
}
async function verifyGoogleToken(token, env) {
  if (!env.GOOGLE_CLIENT_ID) throw new Error("Google sign-in is not configured on the server.");
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("Invalid Google sign-in token.");
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported Google sign-in token.");
  let jwk = (await googleKeys()).find((key) => key.kid === header.kid);
  if (!jwk) {
    googleKeysUntil = 0;
    jwk = (await googleKeys()).find((key) => key.kid === header.kid);
  }
  if (!jwk) throw new Error("Google signing key was not found. Sign in again.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!valid) throw new Error("Google token signature check failed. Sign in again.");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) throw new Error("Google token issuer check failed.");
  if (String(claims.aud || "") !== String(env.GOOGLE_CLIENT_ID || "").trim()) throw new Error("Google client ID mismatch. Check the Production GOOGLE_CLIENT_ID setting in Cloudflare.");
  if (!Number.isFinite(Number(claims.exp)) || Number(claims.exp) * 1000 <= Date.now()) throw new Error("Google sign-in token expired. Sign in again.");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new Error("Google account email is not verified.");
  const now = Math.floor(Date.now() / 1000);
  const issuedAt = Number(claims.iat);
  if (!Number.isFinite(issuedAt) || issuedAt > now + 60 || now - issuedAt > 7200) throw new Error("Google sign-in token is too old. Sign in again.");
  const email = String(claims.email || "").trim().toLowerCase();
  const sub = String(claims.sub || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !sub || sub.length > 255) throw new Error("Google account details were invalid.");
  const rawPic = String(claims.picture || "");
  const picture = /^https:\/\/[^\s"'<>]+$/i.test(rawPic) && rawPic.length <= 500 ? rawPic : "";
  return { email, sub, name: String(claims.name || "VOX member").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 60) || "VOX member", picture };
}

/* ---------------- text + settings helpers ---------------- */
function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function safeLinkUrl(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 300) return "";
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  if (/^(?!\/)(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._#?=&%/-]*$/.test(s)) return s;
  return "";
}
function safeMedia(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (/^https:\/\//i.test(url)) return url.length <= 500 ? url : "";
  return !url.includes("..") && !url.startsWith("/") && /^[a-z0-9_./-]+$/i.test(url) && url.length <= 500 ? url : "";
}
function slugify(value) {
  return String(value || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "") || "post";
}
function cleanSlugList(value, max) {
  const arr = Array.isArray(value) ? value : [];
  const out = [];
  for (const v of arr) {
    const s = String(v || "").trim().toLowerCase();
    if (SLUG_RE.test(s) && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}
function sanitizeBanner(raw) {
  const b = raw && typeof raw === "object" ? raw : {};
  return {
    active: b.active === true || b.active === "true" || b.active === 1,
    text: cleanText(b.text, 160),
    linkLabel: cleanText(b.linkLabel, 30),
    linkUrl: safeLinkUrl(b.linkUrl),
  };
}
function hasKey(obj, key) { return !!obj && Object.prototype.hasOwnProperty.call(obj, key); }
function sanitizeSite(raw, base) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cur = base || DEFAULT_SITE;
  const curBanner = cur.banner || DEFAULT_SITE.banner;
  const bannerSrc = hasKey(src, "banner") ? { ...curBanner, ...(src.banner && typeof src.banner === "object" ? src.banner : {}) } : curBanner;
  return {
    heroTitle: hasKey(src, "heroTitle") ? cleanText(src.heroTitle, 80) : cleanText(cur.heroTitle, 80),
    heroSubtitle: hasKey(src, "heroSubtitle") ? cleanText(src.heroSubtitle, 240) : cleanText(cur.heroSubtitle, 240),
    featuredSlug: hasKey(src, "featuredSlug") ? (SLUG_RE.test(String(src.featuredSlug || "")) ? String(src.featuredSlug) : "") : (SLUG_RE.test(String(cur.featuredSlug || "")) ? String(cur.featuredSlug) : ""),
    ownersPicks: hasKey(src, "ownersPicks") ? cleanSlugList(src.ownersPicks, 24) : cleanSlugList(cur.ownersPicks, 24),
    top10: hasKey(src, "top10") ? cleanSlugList(src.top10, 10) : cleanSlugList(cur.top10, 10),
    banner: sanitizeBanner(bannerSrc),
  };
}
function sanitizeProfile(raw, base) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cur = base || DEFAULT_PROFILE;
  let avatar = hasKey(src, "avatar") ? String(src.avatar || "").trim() : String(cur.avatar || "");
  if (avatar && !safeMedia(avatar)) avatar = "";
  return {
    name: hasKey(src, "name") ? cleanText(src.name, 40) : cleanText(cur.name, 40),
    avatar,
    signature: hasKey(src, "signature") ? cleanText(src.signature, 140) : cleanText(cur.signature, 140),
    tagline: hasKey(src, "tagline") ? cleanText(src.tagline, 80) : cleanText(cur.tagline, 80),
  };
}
function sanitizeModeration(raw, base) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cur = base || DEFAULT_MODERATION;
  if (!hasKey(src, "bannedWords")) return { bannedWords: Array.isArray(cur.bannedWords) ? cur.bannedWords.slice(0, 60) : [] };
  const arr = Array.isArray(src.bannedWords) ? src.bannedWords : [];
  const out = [];
  for (const w of arr) {
    const s = cleanText(w, 40).toLowerCase();
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= 60) break;
  }
  return { bannedWords: out };
}
function parseAdminPermissions(raw) {
  if (raw == null || raw === "") return DEFAULT_ADMIN_PERMS.slice();
  let arr = raw;
  if (typeof raw === "string") { try { arr = JSON.parse(raw); } catch { arr = raw.split(","); } }
  if (!Array.isArray(arr)) return DEFAULT_ADMIN_PERMS.slice();
  const out = [];
  for (const p of arr) {
    const s = String(p || "").trim().toLowerCase();
    if (ADMIN_PERMS.has(s) && !out.includes(s)) out.push(s);
  }
  return out;
}
async function readSetting(env, key, fallback) {
  if (!env.VOX_DB) return fallback;
  try {
    const row = await env.VOX_DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(key).first();
    if (!row || !row.value) return fallback;
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch { return fallback; }
}
async function writeSetting(env, key, value, actor) {
  const at = new Date().toISOString();
  await env.VOX_DB.prepare("INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by")
    .bind(key, JSON.stringify(value), at, actor || "").run();
}
async function publicSettings(env) {
  const siteRaw = await readSetting(env, "site", DEFAULT_SITE);
  const profileRaw = await readSetting(env, "profile", DEFAULT_PROFILE);
  return {
    site: sanitizeSite(siteRaw, DEFAULT_SITE),
    profile: sanitizeProfile(profileRaw, DEFAULT_PROFILE),
    configured: !!env.VOX_DB,
  };
}
async function applySettings(env, user, body) {
  const changed = [];
  if (body && hasKey(body, "site")) {
    const cur = sanitizeSite(await readSetting(env, "site", DEFAULT_SITE), DEFAULT_SITE);
    await writeSetting(env, "site", sanitizeSite(body.site, cur), user.email);
    changed.push("site");
  }
  if (body && hasKey(body, "profile")) {
    const cur = sanitizeProfile(await readSetting(env, "profile", DEFAULT_PROFILE), DEFAULT_PROFILE);
    await writeSetting(env, "profile", sanitizeProfile(body.profile, cur), user.email);
    changed.push("profile");
  }
  if (body && hasKey(body, "moderation")) {
    const cur = sanitizeModeration(await readSetting(env, "moderation", DEFAULT_MODERATION), DEFAULT_MODERATION);
    await writeSetting(env, "moderation", sanitizeModeration(body.moderation, cur), user.email);
    changed.push("moderation");
  }
  return changed;
}
async function logActivity(env, actor, action, target, detail) {
  if (!env.VOX_DB) return;
  try {
    await env.VOX_DB.prepare("INSERT INTO activity_log (at, actor_email, actor_name, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(new Date().toISOString(), (actor && actor.email) || "", (actor && actor.name) || "", String(action || ""), String(target || "").slice(0, 200), String(detail || "").slice(0, 400)).run();
  } catch (e) { /* the audit log must never break the main action */ }
}

/* ---------------- auth ---------------- */
async function touchSeen(env, table, email, last) {
  if (last && Date.now() - Date.parse(last) < 5 * 60000) return;
  try { await env.VOX_DB.prepare("UPDATE " + table + " SET last_seen_at = ?1 WHERE email = ?2").bind(new Date().toISOString(), email).run(); } catch (e) { /* ignore */ }
}
async function authorize(request, env) {
  if (!env.VOX_DB) throw new Error("The VOX_DB database binding is missing.");
  const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const user = await verifyGoogleToken(match[1], env);
  if (!user.email || !user.sub) return null;
  const ownerEmail = String(env.OWNER_EMAIL || "").trim().toLowerCase();
  if (!ownerEmail) throw new Error("The OWNER_EMAIL secret is missing.");
  if (user.email === ownerEmail) return { ...user, role: "owner", permissions: ALL_PERMS.slice(), suspended: false };
  const ownerRow = await env.VOX_DB.prepare("SELECT email, suspended, last_seen_at FROM site_owners WHERE email = ?1").bind(user.email).first();
  if (ownerRow) {
    if (Number(ownerRow.suspended) === 1) return { ...user, role: "visitor", permissions: [], suspended: true };
    await touchSeen(env, "site_owners", user.email, ownerRow.last_seen_at);
    return { ...user, role: "owner", permissions: ALL_PERMS.slice(), suspended: false };
  }
  const adminRow = await env.VOX_DB.prepare("SELECT email, permissions, suspended, last_seen_at FROM admins WHERE email = ?1").bind(user.email).first();
  if (adminRow) {
    if (Number(adminRow.suspended) === 1) return { ...user, role: "visitor", permissions: [], suspended: true };
    await touchSeen(env, "admins", user.email, adminRow.last_seen_at);
    return { ...user, role: "admin", permissions: parseAdminPermissions(adminRow.permissions), suspended: false };
  }
  return { ...user, role: "visitor", permissions: [], suspended: false };
}
const isOwnerRole = (user) => !!user && user.role === "owner";
const isAdminRole = (user) => !!user && user.role === "admin";
const hasPerm = (user, perm) => isOwnerRole(user) || (isAdminRole(user) && (user.permissions || []).includes(perm));
const canPublish = (user) => hasPerm(user, "publish");
const canDelete = (user) => hasPerm(user, "delete");
const canModerate = (user) => hasPerm(user, "moderate");
const canCurate = (user) => hasPerm(user, "curate");

/* ---------------- post helpers ---------------- */
function parsePostBody(body) {
  const title = String(body.title || "").trim();
  const excerpt = String(body.excerpt || "").trim();
  const content = String(body.content || "").trim();
  const category = String(body.category || "Updates");
  const video = safeMedia(body.video);
  const poster = safeMedia(body.poster);
  const youtube = /^[A-Za-z0-9_-]{11}$/.test(String(body.youtube || "")) ? String(body.youtube) : "";
  const duration = Math.max(0, Math.min(86400, Number(body.duration) || 0));
  if (title.length < 3 || title.length > 120) return { error: "Title must be 3–120 characters." };
  if (excerpt.length < 10 || excerpt.length > 400) return { error: "Excerpt must be 10–400 characters." };
  if (content.length > 40000) return { error: "Post content must be 40,000 characters or less." };
  const plainContent = content.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&[a-z0-9#]+;/gi, " ").trim();
  if (plainContent.length < 10) return { error: "Post content needs at least 10 characters of readable text." };
  if (!ALLOWED_CATS.has(category)) return { error: "Choose one of the listed post categories." };
  if (body.video && !video) return { error: "Video URL must be HTTPS or a safe relative path without '..'." };
  if (body.poster && !poster) return { error: "Poster URL must be HTTPS or a safe relative path without '..'." };
  if ((video || youtube) && !duration) return { error: "Add the video duration in seconds." };
  let status = String(body.status || "published").toLowerCase();
  if (!POST_STATUSES.has(status)) status = "published";
  let scheduledAt = "";
  if (status === "scheduled") {
    const t = Date.parse(String(body.scheduledAt || ""));
    if (!Number.isFinite(t)) return { error: "Pick a valid date and time to schedule this post." };
    if (t <= Date.now() + 15000) return { error: "Scheduled time must be in the future." };
    scheduledAt = new Date(t).toISOString();
  }
  return {
    fields: { title, excerpt, content, category, video: video || null, youtube: youtube || null, poster: poster || null, duration: (video || youtube) ? duration : 0 },
    status, scheduledAt,
  };
}
function buildPostPayload({ slug, fields, author, date, glyph, existing }) {
  const base = existing && typeof existing === "object" ? existing : {};
  return {
    ...base,
    slug,
    title: fields.title,
    excerpt: fields.excerpt,
    category: fields.category,
    type: (fields.video || fields.youtube) ? "video" : "update",
    date: date || (typeof base.date === "string" && base.date) || new Date().toISOString().slice(0, 10),
    video: fields.video,
    youtube: fields.youtube,
    poster: fields.poster,
    duration: fields.duration,
    credit: base.credit || null,
    cover: base.cover || "cover-1",
    glyph: base.glyph || glyph || "VX",
    likes: Number.isFinite(Number(base.likes)) ? Number(base.likes) : 0,
    comments: Array.isArray(base.comments) ? base.comments : [],
    content: fields.content,
    custom: true,
    author: author || base.author || "VOX",
  };
}
function rowPayload(row) {
  try { const p = JSON.parse(row.payload); return p && typeof p === "object" ? p : null; } catch { return null; }
}
function effectiveStatus(row) {
  if (!row) return "published";
  if (row.deleted_at) return "trash";
  const st = String(row.status || "published");
  if (st === "scheduled") {
    const t = Date.parse(row.scheduled_at || "");
    if (Number.isFinite(t) && t <= Date.now()) return "published";
  }
  return POST_STATUSES.has(st) ? st : "published";
}
function isPublicRow(row) {
  if (!row || row.deleted_at) return false;
  const st = String(row.status || "published");
  if (st === "published") return true;
  if (st === "scheduled") {
    const t = Date.parse(row.scheduled_at || "");
    return Number.isFinite(t) && t <= Date.now();
  }
  return false;
}
function studioPost(row) {
  const p = rowPayload(row);
  if (!p) return null;
  return { ...p, status: effectiveStatus(row), scheduledAt: row.scheduled_at || "", deletedAt: row.deleted_at || "", updatedAt: row.updated_at || "", trashed: !!row.deleted_at };
}
function publicComment(row) {
  return {
    id: row.id, slug: row.slug, name: row.name, text: row.text, date: row.created_at,
    picture: row.picture || "", owner: Number(row.owner) === 1, admin: Number(row.admin) === 1,
    pinned: Number(row.pinned) === 1, featured: Number(row.featured) === 1,
    hidden: Number(row.hidden) === 1,
  };
}
async function uniqueSlug(env, title) {
  const base = slugify(title);
  let slug = base, suffix = 2;
  while (await env.VOX_DB.prepare("SELECT slug FROM posts WHERE slug = ?1").bind(slug).first()) slug = base + "-" + (suffix++);
  return slug;
}
async function ownerAuthorName(env, user) {
  if (user.role === "owner") {
    const profile = sanitizeProfile(await readSetting(env, "profile", DEFAULT_PROFILE), DEFAULT_PROFILE);
    if (profile.name) return profile.name;
  }
  return user.name;
}

/* ---------------- comments ---------------- */
async function handleCommentsGet(request, env, url) {
  if (url.searchParams.get("all") === "1") {
    const user = await authorize(request, env);
    if (!user) return json({ error: "Sign in with Google first." }, 401);
    if (!canModerate(user)) return json({ error: "Moderation permission is required to review comments." }, 403);
    if (!env.VOX_DB) return json({ comments: [], configured: false });
    const rows = await env.VOX_DB.prepare("SELECT * FROM comments ORDER BY created_at DESC LIMIT 300").all();
    return json({ comments: (rows.results || []).map(publicComment), configured: true });
  }
  if (!env.VOX_DB) {
    if (url.searchParams.get("counts") === "1") return json({ counts: {}, configured: false });
    return json({ comments: [], configured: false });
  }
  if (url.searchParams.get("counts") === "1") {
    const rows = await env.VOX_DB.prepare("SELECT slug, COUNT(*) AS count FROM comments WHERE hidden = 0 GROUP BY slug").all();
    const map = {};
    (rows.results || []).forEach((r) => { map[r.slug] = Number(r.count) || 0; });
    return json({ counts: map, configured: true });
  }
  if (url.searchParams.get("wall") === "1") {
    let rows = await env.VOX_DB.prepare("SELECT * FROM comments WHERE hidden = 0 AND featured = 1 ORDER BY created_at DESC LIMIT 3").all();
    if (!rows.results || !rows.results.length) rows = await env.VOX_DB.prepare("SELECT * FROM comments WHERE hidden = 0 ORDER BY created_at DESC LIMIT 3").all();
    return json({ comments: (rows.results || []).map(publicComment), configured: true });
  }
  const slug = url.searchParams.get("slug") || "";
  if (SLUG_RE.test(slug)) {
    const rows = await env.VOX_DB.prepare("SELECT * FROM comments WHERE slug = ?1 AND hidden = 0 ORDER BY pinned DESC, created_at DESC LIMIT 200").bind(slug).all();
    return json({ comments: (rows.results || []).map(publicComment), configured: true });
  }
  return json({ error: "Specify a valid slug, counts, wall or all." }, 400);
}

/* ---------------- main API router ---------------- */
async function handleApi(request, env, url) {
  if (["POST", "DELETE", "PUT", "PATCH"].includes(request.method) && request.headers.get("origin") !== url.origin) {
    return json({ error: "This request must come from the VOX website." }, 403);
  }

  /* Public read endpoints */
  if (url.pathname === "/api/settings" && request.method === "GET") {
    const pub = await publicSettings(env);
    if (url.searchParams.get("full") === "1") {
      try {
        const user = await authorize(request, env);
        if (user && canModerate(user)) {
          const moderation = sanitizeModeration(await readSetting(env, "moderation", DEFAULT_MODERATION), DEFAULT_MODERATION);
          return json({ ...pub, moderation });
        }
      } catch (e) { /* fall through to public settings */ }
    }
    return json(pub);
  }
  if (url.pathname === "/api/posts" && request.method === "GET" && url.searchParams.get("studio") !== "1") {
    if (!env.VOX_DB) return json({ posts: [], configured: false });
    const rows = await env.VOX_DB.prepare("SELECT slug, payload, created_at, status, scheduled_at, deleted_at FROM posts ORDER BY created_at DESC LIMIT 200").all();
    const posts = (rows.results || []).filter(isPublicRow).map((row) => rowPayload(row)).filter(Boolean).slice(0, 50);
    return json({ posts, configured: true });
  }
  if (url.pathname === "/api/comments" && request.method === "GET") return handleCommentsGet(request, env, url);
  if (url.pathname === "/api/events" && request.method === "POST") {
    if (!env.VOX_DB) return json({ ok: true, configured: false });
    let body;
    try { body = await readJson(request, 2048); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    const type = String(body.type || "");
    const slug = String(body.slug || "");
    if (!["view", "play", "watch", "like"].includes(type) || !SLUG_RE.test(slug)) return json({ ok: false }, 400);
    const value = type === "watch" ? Math.max(0, Math.min(86400, Number(body.value) || 0)) : 0;
    const at = new Date().toISOString();
    await env.VOX_DB.prepare("INSERT INTO events (type, slug, value, day, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(type, slug, value, at.slice(0, 10), at).run();
    return json({ ok: true });
  }

  /* Everything below requires a verified Google token */
  const user = await authorize(request, env);
  if (url.pathname === "/api/session" && request.method === "GET") {
    if (!user) return json({ role: "visitor", permissions: [] }, 401);
    return json({
      role: user.role, name: user.name, email: user.email,
      permissions: user.role === "owner" ? ALL_PERMS.slice() : (user.permissions || []),
      suspended: !!user.suspended,
    });
  }
  if (!user) return json({ error: "Sign in with Google first." }, 401);

  /* Studio post list (all statuses incl. drafts, scheduled and trash) */
  if (url.pathname === "/api/posts" && request.method === "GET" && url.searchParams.get("studio") === "1") {
    if (user.role !== "owner" && user.role !== "admin") return json({ error: "Studio access is required." }, 403);
    const rows = await env.VOX_DB.prepare("SELECT slug, payload, created_at, status, scheduled_at, deleted_at, updated_at, author_email, author_name FROM posts ORDER BY created_at DESC LIMIT 200").all();
    const posts = (rows.results || []).map(studioPost).filter(Boolean);
    return json({ posts, configured: true });
  }

  /* Site settings update (owner: everything · admin: curate → site, moderate → moderation) */
  if (url.pathname === "/api/settings" && request.method === "PUT") {
    const body = await readJson(request, 65536);
    const allowed = {
      site: isOwnerRole(user) || canCurate(user),
      profile: isOwnerRole(user),
      moderation: isOwnerRole(user) || canModerate(user),
    };
    const requested = ["site", "profile", "moderation"].filter((key) => hasKey(body, key));
    if (!requested.length) return json({ error: "Nothing to update." }, 400);
    if (requested.some((key) => !allowed[key])) {
      return json({ error: "Your account does not have permission to change that setting." }, 403);
    }
    const filtered = {};
    requested.forEach((key) => { filtered[key] = body[key]; });
    const changed = await applySettings(env, user, filtered);
    await logActivity(env, user, "settings.update", changed.join(", "), "Settings updated");
    const pub = await publicSettings(env);
    const response = { ok: true, ...pub, changed };
    if (canModerate(user)) response.moderation = sanitizeModeration(await readSetting(env, "moderation", DEFAULT_MODERATION), DEFAULT_MODERATION);
    return json(response);
  }

  /* Access management */
  if (url.pathname === "/api/admins" && request.method === "GET") {
    if (user.role !== "owner") return json({ error: "Only the owner can manage admins." }, 403);
    const [admins, owners] = await Promise.all([
      env.VOX_DB.prepare("SELECT email, added_at, added_by, permissions, suspended, last_seen_at FROM admins").all(),
      env.VOX_DB.prepare("SELECT email, added_at, added_by, suspended, last_seen_at FROM site_owners").all(),
    ]);
    const entries = (admins.results || []).map((row) => {
      const suspended = Number(row.suspended) === 1;
      return {
        email: row.email, role: "admin", permissions: parseAdminPermissions(row.permissions),
        suspended, addedAt: row.added_at, added_at: row.added_at, addedBy: row.added_by || "",
        lastSeenAt: row.last_seen_at || "", status: suspended ? "suspended" : (row.last_seen_at ? "active" : "pending"),
      };
    }).concat((owners.results || []).map((row) => {
      const suspended = Number(row.suspended) === 1;
      return {
        email: row.email, role: "owner", permissions: ALL_PERMS.slice(),
        suspended, addedAt: row.added_at, added_at: row.added_at, addedBy: row.added_by || "",
        lastSeenAt: row.last_seen_at || "", status: suspended ? "suspended" : (row.last_seen_at ? "active" : "pending"),
      };
    }));
    entries.sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")));
    return json({ admins: entries });
  }
  if (url.pathname === "/api/admins" && request.method === "POST") {
    if (user.role !== "owner") return json({ error: "Only the owner can appoint admins." }, 403);
    const body = await readJson(request, 8192);
    const email = String(body.email || "").trim().toLowerCase();
    const role = body.role === "owner" ? "owner" : "admin";
    const permissions = role === "admin" ? parseAdminPermissions(body.permissions) : ALL_PERMS.slice();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "Enter a valid Google account email." }, 400);
    if (email === String(env.OWNER_EMAIL || "").trim().toLowerCase()) return json({ error: "That account is already the primary owner." }, 400);
    const at = new Date().toISOString();
    if (role === "owner") {
      await env.VOX_DB.prepare("INSERT INTO site_owners (email, added_at, added_by, suspended) VALUES (?1, ?2, ?3, 0) ON CONFLICT(email) DO UPDATE SET suspended = 0").bind(email, at, user.email).run();
      await env.VOX_DB.prepare("DELETE FROM admins WHERE email = ?1").bind(email).run();
    } else {
      await env.VOX_DB.prepare("INSERT INTO admins (email, added_at, added_by, permissions, suspended) VALUES (?1, ?2, ?3, ?4, 0) ON CONFLICT(email) DO UPDATE SET permissions = excluded.permissions, suspended = 0").bind(email, at, user.email, JSON.stringify(permissions)).run();
      await env.VOX_DB.prepare("DELETE FROM site_owners WHERE email = ?1").bind(email).run();
    }
    await logActivity(env, user, "admin.appoint", email, role === "owner" ? "Appointed owner" : "Appointed admin (" + (permissions.join(", ") || "no permissions") + ")");
    return json({ ok: true, role, permissions });
  }
  if (url.pathname === "/api/admins" && request.method === "PATCH") {
    if (user.role !== "owner") return json({ error: "Only the owner can update admins." }, 403);
    const body = await readJson(request, 8192);
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) return json({ error: "Choose an account to update." }, 400);
    if (email === String(env.OWNER_EMAIL || "").trim().toLowerCase()) return json({ error: "The primary owner cannot be modified here." }, 400);
    const adminRow = await env.VOX_DB.prepare("SELECT email, added_at, added_by, permissions, suspended FROM admins WHERE email = ?1").bind(email).first();
    const ownerRow = await env.VOX_DB.prepare("SELECT email, added_at, added_by, suspended FROM site_owners WHERE email = ?1").bind(email).first();
    const existing = adminRow || ownerRow;
    if (!existing) return json({ error: "That account is not on the access list." }, 404);
    const currentRole = ownerRow ? "owner" : "admin";
    const nextRole = body.role === "owner" ? "owner" : body.role === "admin" ? "admin" : currentRole;
    const nextSuspended = body.suspended === undefined ? (Number(existing.suspended) === 1 ? 1 : 0) : (body.suspended ? 1 : 0);
    const addedAt = existing.added_at || new Date().toISOString();
    const addedBy = existing.added_by || user.email;
    let permissions = ALL_PERMS.slice();
    if (nextRole === "owner") {
      await env.VOX_DB.prepare("INSERT INTO site_owners (email, added_at, added_by, suspended) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(email) DO UPDATE SET suspended = excluded.suspended").bind(email, addedAt, addedBy, nextSuspended).run();
      await env.VOX_DB.prepare("DELETE FROM admins WHERE email = ?1").bind(email).run();
    } else {
      permissions = adminRow ? parseAdminPermissions(adminRow.permissions) : ["publish", "delete"];
      if (body.permissions !== undefined) permissions = parseAdminPermissions(body.permissions);
      await env.VOX_DB.prepare("INSERT INTO admins (email, added_at, added_by, permissions, suspended) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(email) DO UPDATE SET permissions = excluded.permissions, suspended = excluded.suspended").bind(email, addedAt, addedBy, JSON.stringify(permissions), nextSuspended).run();
      await env.VOX_DB.prepare("DELETE FROM site_owners WHERE email = ?1").bind(email).run();
    }
    const detail = "role=" + nextRole + (nextRole === "admin" ? " permissions=" + (permissions.join(", ") || "none") : "") + " " + (nextSuspended ? "suspended" : "active");
    await logActivity(env, user, "admin.update", email, detail);
    return json({ ok: true, role: nextRole, permissions, suspended: !!nextSuspended });
  }
  if (url.pathname === "/api/admins" && request.method === "DELETE") {
    if (user.role !== "owner") return json({ error: "Only the owner can remove admins." }, 403);
    const body = await readJson(request, 8192);
    const email = String(body.email || "").trim().toLowerCase();
    if (email === String(env.OWNER_EMAIL || "").trim().toLowerCase()) return json({ error: "The primary owner cannot be removed here." }, 400);
    await Promise.all([
      env.VOX_DB.prepare("DELETE FROM admins WHERE email = ?1").bind(email).run(),
      env.VOX_DB.prepare("DELETE FROM site_owners WHERE email = ?1").bind(email).run(),
    ]);
    await logActivity(env, user, "admin.remove", email, "Access removed");
    return json({ ok: true });
  }

  /* Publishing */
  if (url.pathname === "/api/posts" && request.method === "POST") {
    if (!canPublish(user)) return json({ error: user.role === "admin" ? "Your admin account does not have publishing permission." : "Admin access is required to publish posts." }, 403);
    const body = await readJson(request, 200000);
    const parsed = parsePostBody(body);
    if (parsed.error) return json({ error: parsed.error }, 400);
    const slug = await uniqueSlug(env, parsed.fields.title);
    const author = await ownerAuthorName(env, user);
    const letters = parsed.fields.title.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const date = parsed.status === "scheduled" ? parsed.scheduledAt.slice(0, 10) : new Date().toISOString().slice(0, 10);
    const post = buildPostPayload({ slug, fields: parsed.fields, author, date, glyph: letters.slice(0, 2) || "VX" });
    const at = new Date().toISOString();
    await env.VOX_DB.prepare("INSERT INTO posts (slug, payload, created_at, updated_at, status, scheduled_at, deleted_at, author_email, author_name) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8)")
      .bind(slug, JSON.stringify(post), at, at, parsed.status, parsed.scheduledAt || null, user.email, author).run();
    const action = parsed.status === "draft" ? "post.draft" : parsed.status === "scheduled" ? "post.schedule" : "post.publish";
    await logActivity(env, user, action, slug, post.title);
    return json({ ok: true, post: { ...post, status: parsed.status, scheduledAt: parsed.scheduledAt } });
  }
  const postMatch = url.pathname.match(/^\/api\/posts\/([a-z0-9-]+)$/);
  if (postMatch && request.method === "PUT") {
    if (!canPublish(user)) return json({ error: user.role === "admin" ? "Your admin account does not have publishing permission." : "Admin access is required to edit posts." }, 403);
    const row = await env.VOX_DB.prepare("SELECT slug, payload, created_at, status, scheduled_at, deleted_at, author_email, author_name FROM posts WHERE slug = ?1").bind(postMatch[1]).first();
    if (!row) return json({ error: "Post not found." }, 404);
    if (row.deleted_at) return json({ error: "Restore this post from Trash before editing." }, 400);
    const body = await readJson(request, 200000);
    const parsed = parsePostBody(body);
    if (parsed.error) return json({ error: parsed.error }, 400);
    const existing = rowPayload(row) || {};
    const author = existing.author || row.author_name || user.name;
    const post = buildPostPayload({ slug: postMatch[1], fields: parsed.fields, author, existing });
    if (parsed.status === "scheduled") post.date = parsed.scheduledAt.slice(0, 10);
    await env.VOX_DB.prepare("UPDATE posts SET payload = ?1, updated_at = ?2, status = ?3, scheduled_at = ?4 WHERE slug = ?5")
      .bind(JSON.stringify(post), new Date().toISOString(), parsed.status, parsed.scheduledAt || null, postMatch[1]).run();
    const action = parsed.status === "draft" ? "post.draft" : parsed.status === "scheduled" ? "post.schedule" : "post.update";
    await logActivity(env, user, action, postMatch[1], post.title);
    return json({ ok: true, post: { ...post, status: parsed.status, scheduledAt: parsed.scheduledAt } });
  }
  if (postMatch && request.method === "DELETE") {
    if (!canDelete(user)) return json({ error: user.role === "admin" ? "Your admin account does not have delete permission." : "Admin access is required to delete posts." }, 403);
    const row = await env.VOX_DB.prepare("SELECT slug, payload, deleted_at FROM posts WHERE slug = ?1").bind(postMatch[1]).first();
    if (!row) return json({ error: "Post not found." }, 404);
    const title = (rowPayload(row) || {}).title || "";
    if (url.searchParams.get("purge") === "1") {
      if (user.role !== "owner") return json({ error: "Only the site owner can permanently delete posts." }, 403);
      await env.VOX_DB.prepare("DELETE FROM posts WHERE slug = ?1").bind(postMatch[1]).run();
      await logActivity(env, user, "post.purge", postMatch[1], title);
      return json({ ok: true, purged: true });
    }
    if (!row.deleted_at) {
      const at = new Date().toISOString();
      await env.VOX_DB.prepare("UPDATE posts SET deleted_at = ?1, updated_at = ?1 WHERE slug = ?2").bind(at, postMatch[1]).run();
    }
    await logActivity(env, user, "post.trash", postMatch[1], title);
    return json({ ok: true });
  }
  const restoreMatch = url.pathname.match(/^\/api\/posts\/([a-z0-9-]+)\/restore$/);
  if (restoreMatch && request.method === "POST") {
    if (user.role !== "owner") return json({ error: "Only the site owner can restore posts." }, 403);
    const row = await env.VOX_DB.prepare("SELECT slug, payload, deleted_at FROM posts WHERE slug = ?1").bind(restoreMatch[1]).first();
    if (!row) return json({ error: "Post not found." }, 404);
    if (!row.deleted_at) return json({ error: "This post is not in Trash." }, 400);
    await env.VOX_DB.prepare("UPDATE posts SET deleted_at = NULL, updated_at = ?1 WHERE slug = ?2").bind(new Date().toISOString(), restoreMatch[1]).run();
    await logActivity(env, user, "post.restore", restoreMatch[1], (rowPayload(row) || {}).title || "");
    return json({ ok: true });
  }

  /* Comments (posting + moderation) */
  if (url.pathname === "/api/comments" && request.method === "POST") {
    if (user.suspended) return json({ error: "This account has been suspended." }, 403);
    const body = await readJson(request, 8192);
    const slug = String(body.slug || "");
    const text = String(body.text || "").replace(/\r\n/g, "\n").trim();
    if (!SLUG_RE.test(slug)) return json({ error: "Invalid post." }, 400);
    if (text.length < 2 || text.length > 600) return json({ error: "Comments must be 2–600 characters." }, 400);
    const moderation = sanitizeModeration(await readSetting(env, "moderation", DEFAULT_MODERATION), DEFAULT_MODERATION);
    const lower = text.toLowerCase();
    if (moderation.bannedWords.some((w) => w && lower.includes(w))) return json({ error: "Your comment contains a word blocked by the site owner." }, 400);
    const recent = await env.VOX_DB.prepare("SELECT created_at FROM comments WHERE email = ?1 ORDER BY created_at DESC LIMIT 1").bind(user.email).first();
    if (recent && Date.now() - Date.parse(recent.created_at) < 8000) return json({ error: "Please wait a few seconds before posting another comment." }, 429);
    const owner = user.role === "owner";
    const admin = user.role === "admin";
    let name = user.name;
    let picture = user.picture || "";
    if (owner) {
      const profile = sanitizeProfile(await readSetting(env, "profile", DEFAULT_PROFILE), DEFAULT_PROFILE);
      if (profile.name) name = profile.name;
      if (profile.avatar) picture = profile.avatar;
    }
    const id = crypto.randomUUID();
    const at = new Date().toISOString();
    await env.VOX_DB.prepare("INSERT INTO comments (id, slug, name, email, text, picture, owner, admin, pinned, featured, hidden, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, 0, 0, ?9)")
      .bind(id, slug, name, user.email, text, picture, owner ? 1 : 0, admin ? 1 : 0, at).run();
    return json({ ok: true, comment: publicComment({ id, slug, name, text, picture, owner: owner ? 1 : 0, admin: admin ? 1 : 0, pinned: 0, featured: 0, hidden: 0, created_at: at }) });
  }
  const commentMatch = url.pathname.match(/^\/api\/comments\/([A-Za-z0-9-]{8,64})$/);
  if (commentMatch && request.method === "PATCH") {
    if (!canModerate(user)) return json({ error: "Moderation permission is required to moderate comments." }, 403);
    const body = await readJson(request, 2048);
    const sets = [], vals = [];
    for (const key of ["pinned", "featured", "hidden"]) {
      if (body[key] !== undefined) { sets.push(key + " = ?" + (vals.length + 1)); vals.push(body[key] ? 1 : 0); }
    }
    if (!sets.length) return json({ error: "Nothing to update." }, 400);
    vals.push(commentMatch[1]);
    const res = await env.VOX_DB.prepare("UPDATE comments SET " + sets.join(", ") + " WHERE id = ?" + vals.length).bind(...vals).run();
    if (!res.meta || !res.meta.changes) return json({ error: "Comment not found." }, 404);
    await logActivity(env, user, "comment.moderate", commentMatch[1].slice(0, 8), sets.map((s, i) => s.replace(" = ?" + (i + 1), "=" + (vals[i] ? "yes" : "no"))).join(" "));
    return json({ ok: true });
  }
  if (commentMatch && request.method === "DELETE") {
    if (!canModerate(user)) return json({ error: "Moderation permission is required to moderate comments." }, 403);
    const res = await env.VOX_DB.prepare("DELETE FROM comments WHERE id = ?1").bind(commentMatch[1]).run();
    if (!res.meta || !res.meta.changes) return json({ error: "Comment not found." }, 404);
    await logActivity(env, user, "comment.delete", commentMatch[1].slice(0, 8), "Comment removed");
    return json({ ok: true });
  }

  /* Analytics */
  if (url.pathname === "/api/analytics" && request.method === "GET") {
    if (user.role !== "owner") return json({ error: "Only the site owner can view analytics." }, 403);
    const emptyTotals = { views: 0, plays: 0, watchSeconds: 0, likes: 0, comments: 0 };
    if (!env.VOX_DB) return json({ totals: emptyTotals, top: [], days: [] });
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));
    const startDay = start.toISOString().slice(0, 10);
    const [byType, topRows, dayRows, commentRow] = await Promise.all([
      env.VOX_DB.prepare("SELECT type, COUNT(*) AS c, COALESCE(SUM(value), 0) AS s FROM events GROUP BY type").all(),
      env.VOX_DB.prepare("SELECT slug, SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views, SUM(CASE WHEN type = 'play' THEN 1 ELSE 0 END) AS plays, SUM(CASE WHEN type = 'watch' THEN value ELSE 0 END) AS watchSeconds, SUM(CASE WHEN type = 'like' THEN 1 ELSE 0 END) AS likes FROM events GROUP BY slug ORDER BY views DESC, plays DESC LIMIT 12").all(),
      env.VOX_DB.prepare("SELECT day, SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views, SUM(CASE WHEN type = 'play' THEN 1 ELSE 0 END) AS plays FROM events WHERE day >= ?1 GROUP BY day ORDER BY day ASC").bind(startDay).all(),
      env.VOX_DB.prepare("SELECT COUNT(*) AS c FROM comments WHERE hidden = 0").first(),
    ]);
    const totals = { ...emptyTotals };
    (byType.results || []).forEach((row) => {
      if (row.type === "view") totals.views = Number(row.c) || 0;
      else if (row.type === "play") totals.plays = Number(row.c) || 0;
      else if (row.type === "watch") totals.watchSeconds = Math.round(Number(row.s) || 0);
      else if (row.type === "like") totals.likes = Number(row.c) || 0;
    });
    totals.comments = Number(commentRow && commentRow.c) || 0;
    const top = (topRows.results || []).map((row) => ({
      slug: row.slug, views: Number(row.views) || 0, plays: Number(row.plays) || 0,
      watchSeconds: Math.round(Number(row.watchSeconds) || 0), likes: Number(row.likes) || 0,
    }));
    const dayMap = {};
    (dayRows.results || []).forEach((row) => { dayMap[row.day] = { views: Number(row.views) || 0, plays: Number(row.plays) || 0 }; });
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i)).toISOString().slice(0, 10);
      days.push({ day: d, views: (dayMap[d] && dayMap[d].views) || 0, plays: (dayMap[d] && dayMap[d].plays) || 0 });
    }
    return json({ totals, top, days });
  }

  /* Activity log */
  if (url.pathname === "/api/activity" && request.method === "GET") {
    if (user.role !== "owner") return json({ error: "Only the site owner can view the activity log." }, 403);
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 40));
    const rows = await env.VOX_DB.prepare("SELECT id, at, actor_name, action, target, detail FROM activity_log ORDER BY id DESC LIMIT ?1").bind(limit).all();
    return json({
      activity: (rows.results || []).map((r) => ({ id: r.id, at: r.at, actor: r.actor_name || "Owner", action: r.action, target: r.target || "", detail: r.detail || "" })),
    });
  }

  /* Backup restore (owner only) */
  if (url.pathname === "/api/restore" && request.method === "POST") {
    if (user.role !== "owner") return json({ error: "Only the site owner can restore a backup." }, 403);
    const body = await readJson(request, 2000000);
    const rawPosts = Array.isArray(body.posts) ? body.posts.slice(0, 100) : [];
    let imported = 0, skipped = 0;
    const at = new Date().toISOString();
    for (const raw of rawPosts) {
      if (!raw || typeof raw !== "object") { skipped++; continue; }
      let status = POST_STATUSES.has(String(raw.status || "")) ? String(raw.status) : "published";
      let scheduledAt = String(raw.scheduledAt || raw.scheduled_at || "");
      if (status === "scheduled") {
        const t = Date.parse(scheduledAt);
        if (!Number.isFinite(t) || t <= Date.now() + 15000) { status = "published"; scheduledAt = ""; }
        else scheduledAt = new Date(t).toISOString();
      } else scheduledAt = "";
      const parsed = parsePostBody({ ...raw, status, scheduledAt });
      if (parsed.error) { skipped++; continue; }
      let slug = SLUG_RE.test(String(raw.slug || "")) ? String(raw.slug) : "";
      if (!slug) slug = await uniqueSlug(env, parsed.fields.title);
      const letters = parsed.fields.title.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || ""));
      const post = buildPostPayload({
        slug, fields: parsed.fields,
        author: cleanText(raw.author, 60) || await ownerAuthorName(env, user),
        date: dateOk ? String(raw.date) : (parsed.status === "scheduled" ? parsed.scheduledAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
        glyph: letters.slice(0, 2) || "VX",
        existing: { cover: raw.cover, glyph: cleanText(raw.glyph, 2), likes: Number(raw.likes) || 0 },
      });
      await env.VOX_DB.prepare("INSERT INTO posts (slug, payload, created_at, updated_at, status, scheduled_at, deleted_at, author_email, author_name) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8) ON CONFLICT(slug) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, status = excluded.status, scheduled_at = excluded.scheduled_at, deleted_at = NULL")
        .bind(slug, JSON.stringify(post), at, at, parsed.status, parsed.scheduledAt || null, user.email, post.author).run();
      imported++;
    }
    const restoreSettings = {};
    for (const key of ["site", "profile", "moderation"]) if (hasKey(body, key)) restoreSettings[key] = body[key];
    const changed = await applySettings(env, user, restoreSettings);
    await logActivity(env, user, "backup.restore", imported + " posts", "Backup restored (" + skipped + " skipped" + (changed.length ? ", settings: " + changed.join(",") : "") + ")");
    return json({ ok: true, imported, skipped, changed });
  }

  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try { return secureResponse(await handleApi(request, env, url), url); }
      catch (error) {
        const status = error && error.message === "Request body is too large." ? 413 : 500;
        return secureResponse(json({ error: status === 413 ? "Request body is too large." : "The server could not complete the request. Check the Worker, Google sign-in, and D1 settings." }, status), url);
      }
    }
    try {
      const asset = await env.ASSETS.fetch(request);
      return secureResponse(await withMediaRanges(request, asset), url);
    }
    catch { return secureResponse(new Response("Service unavailable.", { status: 503 }), url); }
  },
};
