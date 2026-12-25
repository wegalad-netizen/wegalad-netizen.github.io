const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
let googleKeysCache = null;
let googleKeysUntil = 0;
const ALLOWED_CATS = new Set(["Commercial", "K-Drama", "Character", "Narration", "Audio Drama", "Updates"]);
const ALL_PERMS = ["publish", "delete", "moderate", "curate"];
const ADMIN_PERMS = new Set(ALL_PERMS);
const DEFAULT_ADMIN_PERMS = ["publish", "delete"];
const POST_STATUSES = new Set(["published", "draft", "scheduled"]);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,80}$/;
/* Android Trusted Web Activity verification for the two VOX Studio apps.
   Package names and signing certificate fingerprints are filled in after the APKs are signed. */
const ASSETLINKS = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "dev.vox.owner",
      sha256_cert_fingerprints: ["22:2E:5C:BF:AB:52:DF:6F:FB:BF:91:F3:E5:BC:6F:C2:A7:BE:E7:BE:82:78:0F:4A:9E:A0:58:46:FB:9A:39:4A"],
    },
  },
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "dev.vox.admin",
      sha256_cert_fingerprints: ["7B:97:93:62:43:5F:75:9B:2A:A6:8E:1A:C1:B6:BD:A2:28:61:E3:8E:F9:F8:87:6E:23:56:7C:DD:44:26:13:91"],
    },
  },
];
const MEDIA_ID_RE = /^[a-f0-9]{12,32}$/;
const MEDIA_PATH_RE = /^\/media\/([a-f0-9]{12,32})(\/poster)?$/;
const MEDIA_MAX_BYTES = 2 * 1024 * 1024 * 1024;
const MEDIA_MAX_POSTER_BYTES = 4 * 1024 * 1024;
const MEDIA_MAX_CHUNK_BYTES = 8 * 1024 * 1024;
const MEDIA_POSTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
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
const CSP_POLICY = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com; script-src 'self' https://accounts.google.com https://apis.google.com https://www.youtube.com https://static.cloudflareinsights.com; script-src-attr 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://oauth2.googleapis.com https://www.youtube.com https://cloudflareinsights.com https://*.cloudflareinsights.com; frame-src https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com; media-src 'self' https: blob:; worker-src 'none'; manifest-src 'self'; upgrade-insecure-requests";
const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=(self), autoplay=(self \"https://www.youtube.com\" \"https://www.youtube-nocookie.com\")";
const BLOCKED_STATIC_NAMES = new Set([
  "_worker", "_worker.js", "_headers", "_redirects", "_routes.json",
  "schema", "schema.sql", "readme", "readme.md", "license", "license.md",
  "wrangler", "wrangler.toml", "wrangler.json", "wrangler.jsonc", "package", "package.json",
  "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "deno.json", "tsconfig.json",
  "vite.config.js", "vite.config.ts", "deploy.js", ".env", ".dev.vars", ".gitignore",
]);
const BLOCKED_STATIC_EXT = [
  ".md", ".sql", ".toml", ".lock", ".map", ".env", ".bak", ".orig", ".tmp", ".swp",
  ".yml", ".yaml", ".ts", ".tsx", ".jsx", ".mjs", ".cjs", ".py", ".sh", ".bash", ".php", ".rb", ".ini", ".log",
];
const BLOCKED_STATIC_DIRS = new Set(["functions", "node_modules", "tests", "test", "scripts", "_seo", "_apps"]);

class HttpError extends Error {
  constructor(status, message, headers) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.headers = headers || null;
  }
}
function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function json(data, status = 200, extraHeaders = null) {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
  if (extraHeaders) Object.assign(headers, extraHeaders);
  return new Response(JSON.stringify(data), { status, headers });
}
function safeHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "DENY");
  headers.set("cross-origin-opener-policy", "same-origin-allow-popups");
  headers.set("cross-origin-resource-policy", "same-origin");
  headers.set("x-permitted-cross-domain-policies", "none");
  return headers;
}
function secureResponse(response, url) {
  const headers = safeHeaders(response);
  if (url.protocol === "https:") headers.set("strict-transport-security", "max-age=31536000");
  headers.set("permissions-policy", PERMISSIONS_POLICY);
  headers.set("content-security-policy", CSP_POLICY);
  if (url.pathname === "/studio.html" || url.pathname === "/studio") headers.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
function isApiPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}
function isBlockedStaticPath(pathname) {
  let decoded = String(pathname || "");
  for (let i = 0; i < 5; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch { return true; }
  }
  if (!decoded || decoded.includes("\0") || decoded.includes("\\") || decoded.includes("//")) return true;
  if (/[\u0000-\u001f\u007f]/.test(decoded)) return true;
  const segments = decoded.split("/").filter(Boolean);
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || segment.startsWith(".")) return true;
  }
  const lower = segments.map((segment) => segment.toLowerCase());
  if (lower.some((segment) => BLOCKED_STATIC_DIRS.has(segment))) return true;
  const base = (lower[lower.length - 1] || "").replace(/[.\s]+$/g, "");
  if (BLOCKED_STATIC_NAMES.has(base)) return true;
  if (BLOCKED_STATIC_EXT.some((ext) => base.endsWith(ext))) return true;
  return false;
}

/* In-memory per-isolate throttles (best effort, cheap, bounded). */
const rateBuckets = new Map();
function clientKey(request) {
  const raw = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "";
  return String(raw).split(",")[0].trim().slice(0, 64) || "anonymous";
}
function allowRate(bucket, key, limit, windowMs) {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) { if (!v || v.reset <= now) rateBuckets.delete(k); }
    if (rateBuckets.size > 5000) rateBuckets.clear();
  }
  const id = bucket + ":" + key;
  let entry = rateBuckets.get(id);
  if (!entry || entry.reset <= now) { entry = { count: 0, reset: now + windowMs }; rateBuckets.set(id, entry); }
  entry.count++;
  return entry.count <= limit;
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
  if (Number.isFinite(declared) && declared > maxBytes) throw new HttpError(413, "Request body is too large.");
  if (!request.body) return {};
  const contentType = String(request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new HttpError(415, "Request body must use application/json.");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch (e) { /* ignore */ }
      throw new HttpError(413, "Request body is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new HttpError(400, "Request body must be valid JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new HttpError(400, "Request body must be a JSON object.");
  return parsed;
}
function base64urlBytes(value) {
  const s = String(value == null ? "" : value);
  if (!s || s.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(s)) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  try {
    const normalized = s.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  }
}
function decodePart(value) {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64urlBytes(value)));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    return parsed;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  }
}
async function googleKeys() {
  if (googleKeysCache && Date.now() < googleKeysUntil) return googleKeysCache;
  let response, body;
  try {
    response = await fetch(GOOGLE_KEYS_URL, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!response.ok) throw new Error("bad status");
    body = await response.json();
  } catch (e) {
    throw new HttpError(503, "Google sign-in is temporarily unavailable. Try again shortly.");
  }
  if (!body || !Array.isArray(body.keys)) throw new HttpError(503, "Google sign-in is temporarily unavailable. Try again shortly.");
  const maxAge = Number((response.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 300);
  googleKeysCache = body.keys;
  googleKeysUntil = Date.now() + Math.max(60, Math.min(Number.isFinite(maxAge) ? maxAge : 300, 3600)) * 1000;
  return googleKeysCache;
}
async function verifyGoogleToken(token, env) {
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, "Google sign-in is not configured.");
  const raw = String(token || "");
  if (!raw || raw.length > 4096) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  const parts = raw.split(".");
  if (parts.length !== 3) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(header.kid)) {
    throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  }
  let jwk = (await googleKeys()).find((key) => key && key.kid === header.kid);
  if (!jwk) {
    googleKeysUntil = 0;
    jwk = (await googleKeys()).find((key) => key && key.kid === header.kid);
  }
  if (!isPlainObject(jwk) || String(jwk.kty || "") !== "RSA"
    || (jwk.use !== undefined && jwk.use !== "sig") || (jwk.alg !== undefined && jwk.alg !== "RS256")
    || typeof jwk.n !== "string" || typeof jwk.e !== "string"
    || !/^[A-Za-z0-9_-]{64,2048}$/.test(jwk.n) || !/^[A-Za-z0-9_-]{1,32}$/.test(jwk.e)) {
    throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  }
  let valid = false;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch (e) { valid = false; }
  if (!valid) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  const clientId = String(env.GOOGLE_CLIENT_ID || "").trim();
  if (typeof claims.iss !== "string" || !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  if (typeof claims.aud !== "string" || claims.aud !== clientId) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  if (claims.azp !== undefined && (typeof claims.azp !== "string" || claims.azp !== clientId)) throw new HttpError(401, "Google sign-in could not be verified. Sign in again.");
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp * 1000 <= Date.now()) throw new HttpError(401, "Google sign-in expired. Sign in again.");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new HttpError(401, "Verify your Google account email before signing in.");
  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.iat !== "number" || !Number.isFinite(claims.iat) || claims.iat > now + 60 || now - claims.iat > 7200) throw new HttpError(401, "Google sign-in is too old. Sign in again.");
  if (claims.nbf !== undefined && (typeof claims.nbf !== "number" || !Number.isFinite(claims.nbf) || claims.nbf > now + 60)) throw new HttpError(401, "Google sign-in is not active yet. Sign in again.");
  const email = cleanEmail(typeof claims.email === "string" ? claims.email : "");
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  if (!email || !sub || sub.length > 255 || /[\u0000-\u001f\u007f]/.test(sub)) throw new HttpError(401, "Google account details were invalid.");
  const rawPic = String(claims.picture || "");
  const picture = /^https:\/\/[^\s"'<>\\]+$/i.test(rawPic) && rawPic.length <= 500 ? rawPic : "";
  const name = cleanText(claims.name, 60) || "VOX member";
  return { email, sub, name, picture };
}

/* ---------------- text + settings helpers ---------------- */
function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function cleanEmail(value) {
  const email = String(value == null ? "" : value).trim().toLowerCase();
  if (!email || email.length > 254 || /[\u0000-\u001f\u007f\s]/.test(email)) return "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}
function safeLinkUrl(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s || s.length > 500 || /[\u0000-\u001f\u007f]/.test(s) || s.includes("\\") || s.includes("..")) return "";
  if (/^(https?:\/\/|mailto:)[^\s"'<>\\]+$/i.test(s)) return s;
  if (/^(#|\/)?[A-Za-z0-9._\/#?=&%-]*$/.test(s) && !s.includes("//")) return s;
  return "";
}
function safeMedia(value) {
  const url = String(value == null ? "" : value).trim();
  if (!url || url.length > 500 || /[\u0000-\u001f\u007f]/.test(url) || url.includes("\\")) return "";
  if (/^\/media\/[a-f0-9]{12,32}(?:\/poster)?$/.test(url)) return url;
  if (/^https:\/\/[^\s"'<>\\]+$/i.test(url)) return url;
  return !url.includes("..") && !url.includes("//") && /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(url) ? url : "";
}
function isIsoDate(value) {
  const s = String(value == null ? "" : value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}
function cleanCommentText(value, max = 600) {
  return String(value == null ? "" : value).replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}
function cleanStoredComment(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.name !== "string" || typeof raw.text !== "string") return null;
  const name = cleanText(raw.name, 60);
  const text = cleanCommentText(raw.text, 600);
  if (!name || !text) return null;
  const out = {
    name, text,
    date: cleanText(raw.date || raw.createdAt || "", 40),
    owner: raw.owner === true,
    admin: raw.admin === true,
  };
  const picture = safeMedia(raw.picture);
  if (picture) out.picture = picture;
  return out;
}
function sanitizeGlyph(value) {
  return String(value == null ? "" : value).replace(/[^A-Za-z0-9!?&]/g, "").slice(0, 2);
}
function sanitizeCredit(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const url = safeLinkUrl(raw.url);
  if (!url) return null;
  return {
    label: cleanText(raw.label, 60), title: cleanText(raw.title, 120), url,
    source: cleanText(raw.source, 60), license: cleanText(raw.license, 80),
  };
}

/* ---------------- rich text sanitizer (server-side, whitelist) ---------------- */
const RICH_ALLOWED = new Set(["p", "br", "h2", "h3", "h4", "ul", "ol", "li", "strong", "em", "b", "i", "blockquote", "a", "code", "pre"]);
const RICH_VOID_DROP = new Set(["area", "base", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RICH_DROP_CONTAINER = new Set([
  "script", "style", "iframe", "object", "form", "button", "textarea", "select", "option", "optgroup",
  "svg", "math", "noscript", "template", "canvas", "video", "audio", "title", "xmp", "noembed",
  "noframes", "plaintext", "applet", "frame", "frameset",
]);
function decodeHtmlEntities(value) {
  return String(value == null ? "" : value).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);?/gi, (match, entity) => {
    const e = entity.toLowerCase();
    if (e[0] === "#") {
      const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try { return String.fromCodePoint(code); } catch (err) { return ""; }
      }
      return "";
    }
    const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", colon: ":", tab: "\t", newline: "\n", sol: "/", bsol: "\\" };
    return Object.prototype.hasOwnProperty.call(named, e) ? named[e] : match;
  });
}
function escapeHtmlAttr(value) {
  return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeHtmlText(value) {
  return String(value == null ? "" : value).replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
/* Parse one tag starting at input[start] === "<". Returns null if it is not a well-formed tag. */
function parseHtmlTag(input, start) {
  let i = start + 1;
  if (i >= input.length) return null;
  const first = input[i];
  if (first === "!") {
    if (input.startsWith("<!--", start)) {
      const end = input.indexOf("-->", start + 4);
      return { type: "comment", end: end === -1 ? input.length : end + 3 };
    }
    const end = input.indexOf(">", start + 2);
    return end === -1 ? null : { type: "decl", end: end + 1 };
  }
  if (first === "?") {
    const end = input.indexOf(">", start + 2);
    return end === -1 ? null : { type: "decl", end: end + 1 };
  }
  let closing = false;
  if (first === "/") { closing = true; i++; }
  if (!/[A-Za-z]/.test(input[i] || "")) return null;
  const nameStart = i;
  while (i < input.length && /[A-Za-z0-9:-]/.test(input[i])) i++;
  const name = input.slice(nameStart, i).toLowerCase();
  if (closing) {
    const end = input.indexOf(">", i);
    if (end === -1) return null;
    return { type: "close", name, end: end + 1 };
  }
  let href = null, hrefSeen = false, selfClosing = false;
  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i++;
    if (input[i] === "/" && input[i + 1] === ">") { selfClosing = true; return { type: "open", name, href, hrefSeen, selfClosing, end: i + 2 }; }
    if (i >= input.length) return null;
    if (input[i] === ">") return { type: "open", name, href, hrefSeen, selfClosing, end: i + 1 };
    const attrStart = i;
    while (i < input.length && !/[\s=/>]/.test(input[i])) i++;
    const attrName = input.slice(attrStart, i).toLowerCase();
    while (i < input.length && /\s/.test(input[i])) i++;
    let attrValue = "";
    if (input[i] === "=") {
      i++;
      while (i < input.length && /\s/.test(input[i])) i++;
      if (input[i] === '"' || input[i] === "'") {
        const quote = input[i++];
        const valueStart = i;
        while (i < input.length && input[i] !== quote) i++;
        if (i >= input.length) return null;
        attrValue = input.slice(valueStart, i);
        i++;
      } else {
        const valueStart = i;
        while (i < input.length && !/[\s>]/.test(input[i])) i++;
        attrValue = input.slice(valueStart, i);
      }
    }
    if (!hrefSeen && attrName === "href") { hrefSeen = true; href = attrValue; }
    if (i === attrStart) i++;
  }
  return null;
}
function skipDroppedElement(input, pos, tagName) {
  let depth = 1;
  let i = pos;
  while (i < input.length) {
    const lt = input.indexOf("<", i);
    if (lt === -1) return input.length;
    const tag = parseHtmlTag(input, lt);
    if (!tag) { i = lt + 1; continue; }
    i = tag.end;
    if (tag.type === "open" && tag.name === tagName && !tag.selfClosing) depth++;
    else if (tag.type === "close" && tag.name === tagName) {
      depth--;
      if (depth <= 0) return i;
    }
  }
  return input.length;
}
function sanitizeRichHtml(html) {
  const src = String(html == null ? "" : html).replace(/\u0000/g, "").replace(/\r\n?/g, "\n");
  let out = "";
  let i = 0;
  const stack = [];
  const closeTop = () => {
    const tag = stack.pop();
    if (tag) out += "</" + tag + ">";
  };
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt === -1) {
      out += escapeHtmlText(src.slice(i));
      break;
    }
    if (lt > i) out += escapeHtmlText(src.slice(i, lt));
    const tag = parseHtmlTag(src, lt);
    if (!tag) {
      out += "&lt;";
      i = lt + 1;
      continue;
    }
    i = tag.end;
    if (tag.type === "comment" || tag.type === "decl") continue;
    if (tag.type === "close") {
      if (!RICH_ALLOWED.has(tag.name) || tag.name === "br") continue;
      const index = stack.lastIndexOf(tag.name);
      if (index === -1) continue;
      while (stack.length > index) closeTop();
      continue;
    }
    const name = tag.name;
    if (name === "br") { out += "<br>"; continue; }
    if (RICH_VOID_DROP.has(name)) continue;
    if (RICH_DROP_CONTAINER.has(name)) {
      if (!tag.selfClosing) i = skipDroppedElement(src, i, name);
      continue;
    }
    if (!RICH_ALLOWED.has(name)) continue;
    if (name === "a") {
      while (stack.length && stack[stack.length - 1] === "a") closeTop();
      const href = tag.hrefSeen ? safeLinkUrl(decodeHtmlEntities(tag.href || "")) : "";
      if (!href) continue;
      out += '<a href="' + escapeHtmlAttr(href) + '"';
      if (/^https?:\/\//i.test(href)) out += ' target="_blank" rel="noopener noreferrer"';
      out += ">";
      stack.push("a");
      continue;
    }
    if (name === "p" && stack[stack.length - 1] === "p") closeTop();
    if (name === "li") {
      const lastLi = stack.lastIndexOf("li");
      const lastList = Math.max(stack.lastIndexOf("ul"), stack.lastIndexOf("ol"));
      if (lastLi > lastList) { while (stack.length > lastLi) closeTop(); }
    }
    out += "<" + name + ">";
    stack.push(name);
  }
  while (stack.length) closeTop();
  return out;
}
const richHtmlCache = new Map();
function cachedSanitizeRichHtml(html) {
  const src = String(html == null ? "" : html);
  if (!src) return "";
  if (richHtmlCache.has(src)) return richHtmlCache.get(src);
  const out = sanitizeRichHtml(src);
  if (richHtmlCache.size >= 60) {
    const firstKey = richHtmlCache.keys().next().value;
    richHtmlCache.delete(firstKey);
  }
  richHtmlCache.set(src, out);
  return out;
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
  const avatar = safeMedia(hasKey(src, "avatar") ? src.avatar : cur.avatar);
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
function invalidPermissionList(raw) {
  if (raw === undefined) return false;
  if (!Array.isArray(raw) || raw.length > ALL_PERMS.length) return true;
  return raw.some((p) => typeof p !== "string" || !ADMIN_PERMS.has(p.trim().toLowerCase()));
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
  if (!env.VOX_DB) throw new HttpError(503, "Studio storage is not available.");
  const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  if (!allowRate("auth", clientKey(request), 600, 60000)) throw new HttpError(429, "Too many sign-in attempts. Please wait a minute and try again.", { "retry-after": "60" });
  const user = await verifyGoogleToken(match[1], env);
  if (!user.email || !user.sub) return null;
  const ownerEmail = cleanEmail(env.OWNER_EMAIL);
  if (!ownerEmail) throw new HttpError(503, "Site ownership is not configured.");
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
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Invalid post data." };
  const rawTitle = String(body.title == null ? "" : body.title).trim();
  const rawExcerpt = String(body.excerpt == null ? "" : body.excerpt).trim();
  const rawContent = String(body.content == null ? "" : body.content).trim();
  const title = cleanText(rawTitle, 120);
  const excerpt = cleanText(rawExcerpt, 400);
  const content = sanitizeRichHtml(rawContent);
  const category = typeof body.category === "string" ? body.category : "Updates";
  const video = safeMedia(body.video);
  const poster = safeMedia(body.poster);
  const youtube = /^[A-Za-z0-9_-]{11}$/.test(String(body.youtube || "")) ? String(body.youtube) : "";
  const duration = Math.max(0, Math.min(86400, Number(body.duration) || 0));
  if (rawTitle.length < 3 || rawTitle.length > 120 || title.length < 3) return { error: "Title must be 3–120 characters." };
  if (rawExcerpt.length < 10 || rawExcerpt.length > 400 || excerpt.length < 10) return { error: "Excerpt must be 10–400 characters." };
  if (rawContent.length > 40000) return { error: "Post content must be 40,000 characters or less." };
  if (content.length > 80000) return { error: "Post content is too complex after cleaning up the HTML." };
  const plainContent = content.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&[a-z0-9#]+;/gi, " ").trim();
  if (plainContent.length < 10) return { error: "Post content needs at least 10 characters of readable text." };
  if (!ALLOWED_CATS.has(category)) return { error: "Choose one of the listed post categories." };
  if (body.video && !video) return { error: "Video URL must be HTTPS or a safe relative path without '..'." };
  if (body.poster && !poster) return { error: "Poster URL must be HTTPS or a safe relative path without '..'." };
  if ((video || youtube) && !duration) return { error: "Add the video duration in seconds." };
  let status = typeof body.status === "string" ? body.status.toLowerCase() : "published";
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
function sanitizeStoredPost(p) {
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const slug = SLUG_RE.test(String(p.slug || "")) ? String(p.slug) : "";
  const title = cleanText(p.title, 120);
  const excerpt = cleanText(p.excerpt, 400);
  const content = cachedSanitizeRichHtml(p.content);
  const category = ALLOWED_CATS.has(p.category) ? p.category : "Updates";
  const video = p.video ? safeMedia(p.video) || null : null;
  const youtube = /^[A-Za-z0-9_-]{11}$/.test(String(p.youtube || "")) ? String(p.youtube) : null;
  const poster = p.poster ? safeMedia(p.poster) || null : null;
  const rawDate = cleanText(p.date, 32);
  const validDate = isIsoDate(rawDate.slice(0, 10)) && /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(rawDate);
  const date = validDate ? rawDate : "";
  const comments = [];
  if (Array.isArray(p.comments)) {
    for (const item of p.comments.slice(0, 100)) {
      const c = cleanStoredComment(item);
      if (c) comments.push(c);
    }
  }
  const likesNum = Number(p.likes);
  return {
    slug, title, excerpt, category,
    type: (video || youtube) ? "video" : "update",
    date, video, youtube, poster,
    duration: Math.max(0, Math.min(86400, Number(p.duration) || 0)),
    credit: sanitizeCredit(p.credit),
    cover: /^cover-[1-6]$/.test(String(p.cover || "")) ? String(p.cover) : "cover-1",
    glyph: sanitizeGlyph(p.glyph) || "VX",
    likes: Number.isFinite(likesNum) && likesNum > 0 ? Math.min(1000000000, Math.floor(likesNum)) : 0,
    comments, content, custom: true,
    author: cleanText(p.author, 60) || "VOX",
  };
}
function buildPostPayload({ slug, fields, author, date, glyph, existing }) {
  const base = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
  const cover = /^cover-[1-6]$/.test(String(base.cover || "")) ? String(base.cover) : "cover-1";
  const likesNum = Number(base.likes);
  const likes = Number.isFinite(likesNum) && likesNum > 0 ? Math.min(1000000000, Math.floor(likesNum)) : 0;
  const comments = [];
  if (Array.isArray(base.comments)) {
    for (const item of base.comments.slice(0, 100)) {
      const c = cleanStoredComment(item);
      if (c) comments.push(c);
    }
  }
  const rawDate = cleanText(base.date, 32);
  const baseDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate : "";
  return {
    slug,
    title: fields.title,
    excerpt: fields.excerpt,
    category: fields.category,
    type: (fields.video || fields.youtube) ? "video" : "update",
    date: date || baseDate || new Date().toISOString().slice(0, 10),
    video: fields.video,
    youtube: fields.youtube,
    poster: fields.poster,
    duration: fields.duration,
    credit: sanitizeCredit(base.credit),
    cover,
    glyph: sanitizeGlyph(base.glyph) || sanitizeGlyph(glyph) || "VX",
    likes,
    comments,
    content: fields.content,
    custom: true,
    author: author || cleanText(base.author, 60) || "VOX",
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
  const p = sanitizeStoredPost(rowPayload(row));
  if (!p) return null;
  return { ...p, status: effectiveStatus(row), scheduledAt: row.scheduled_at || "", deletedAt: row.deleted_at || "", updatedAt: row.updated_at || "", trashed: !!row.deleted_at };
}
function publicComment(row) {
  const picture = safeMedia(row.picture || "");
  return {
    id: String(row.id || ""), slug: String(row.slug || ""),
    name: cleanText(row.name, 60) || "VOX listener",
    text: cleanCommentText(row.text, 600),
    date: cleanText(row.created_at, 40),
    picture: picture || "",
    owner: Number(row.owner) === 1, admin: Number(row.admin) === 1,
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

/* ---------------- self-hosted media server (Termux / PC mini server) ---------------- */
function mediaConfig(env) {
  const raw = String((env && env.MEDIA_ORIGIN) || "").trim();
  const key = String((env && env.MEDIA_KEY) || "");
  if (!raw || key.length < 16) return null;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (parsed.pathname && parsed.pathname !== "/") return null;
  const local = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) return null;
  return { origin: parsed.origin, key };
}
function mediaOfflineError() {
  return new HttpError(503, "The media server is not connected yet. Set MEDIA_ORIGIN and MEDIA_KEY on the Worker and start the mini server.");
}
async function mediaFetch(env, path, options = {}) {
  const cfg = mediaConfig(env);
  if (!cfg) throw mediaOfflineError();
  const headers = { ...(options.headers || {}), "x-media-key": cfg.key };
  const init = { method: options.method || "GET", headers };
  if (options.body !== undefined && options.body !== null) {
    init.body = options.body;
    if (typeof ReadableStream !== "undefined" && options.body instanceof ReadableStream) init.duplex = "half";
  }
  let response;
  try {
    response = await fetch(cfg.origin + path, init);
  } catch (e) {
    throw new HttpError(502, "The media server is offline or unreachable. Start the mini server and its secure tunnel, then try again.");
  }
  return response;
}
async function callMediaJson(env, path, options = {}) {
  const response = await mediaFetch(env, path, options);
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    const status = response.ok ? 502 : (response.status >= 400 && response.status < 600 ? response.status : 502);
    return { response: json({ error: response.ok ? "The media server returned an invalid response." : "The media server rejected that request." }, status), data: null };
  }
  const status = response.ok ? 200 : (response.status >= 400 && response.status < 600 ? response.status : 502);
  return { response: json(data, status), data };
}
function formatBytesLabel(value) {
  const n = Number(value) || 0;
  if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
  if (n >= 1024) return Math.round(n / 1024) + " KB";
  return n + " bytes";
}
function mediaPermissionMessage(user, action) {
  if (user && user.role === "admin") return "Your admin account does not have permission to " + action + " media.";
  return "Admin access is required to " + action + " media.";
}
/* Public playback proxy: GET/HEAD /media/<id> and /media/<id>/poster.
   Forwards Range headers and 206/416 responses so browsers, iOS Safari and mobile players can seek. */
async function handleMediaStream(request, env, url) {
  const match = url.pathname.match(MEDIA_PATH_RE);
  if (!match) return json({ error: "Not found." }, 404);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json({ error: "Method not allowed." }, 405, { allow: "GET, HEAD" });
  }
  const headers = {};
  const range = request.headers.get("range");
  if (range) headers.range = range;
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) headers["if-none-match"] = ifNoneMatch;
  const response = await mediaFetch(env, "/media/" + match[1] + (match[2] || ""), { method: request.method, headers });
  const out = new Headers();
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "cache-control", "content-disposition", "last-modified"]) {
    const value = response.headers.get(name);
    if (value !== null) out.set(name, value);
  }
  if (!out.has("accept-ranges")) out.set("accept-ranges", "bytes");
  if (!out.has("x-content-type-options")) out.set("x-content-type-options", "nosniff");
  const noBody = request.method === "HEAD" || response.status === 304 || response.status === 204 || response.status === 416;
  return new Response(noBody ? null : response.body, { status: response.status, statusText: response.statusText, headers: out });
}

/* ---------------- main API router ---------------- */
function apiRoute(pathname) {
  if (pathname === "/api/settings") return { allow: ["GET", "PUT"] };
  if (pathname === "/api/posts") return { allow: ["GET", "POST"] };
  if (/^\/api\/posts\/[a-z0-9-]+$/.test(pathname)) return { allow: ["PUT", "DELETE"] };
  if (/^\/api\/posts\/[a-z0-9-]+\/restore$/.test(pathname)) return { allow: ["POST"] };
  if (pathname === "/api/comments") return { allow: ["GET", "POST"] };
  if (/^\/api\/comments\/[A-Za-z0-9-]{8,64}$/.test(pathname)) return { allow: ["PATCH", "DELETE"] };
  if (pathname === "/api/events") return { allow: ["POST"] };
  if (pathname === "/api/session") return { allow: ["GET"] };
  if (pathname === "/api/admins") return { allow: ["GET", "POST", "PATCH", "DELETE"] };
  if (pathname === "/api/analytics") return { allow: ["GET"] };
  if (pathname === "/api/activity") return { allow: ["GET"] };
  if (pathname === "/api/restore") return { allow: ["POST"] };
  if (pathname === "/api/media") return { allow: ["GET"] };
  if (pathname === "/api/media/upload/init") return { allow: ["POST"] };
  if (/^\/api\/media\/upload\/[a-f0-9]{12,32}\/chunk$/.test(pathname)) return { allow: ["PUT"] };
  if (/^\/api\/media\/upload\/[a-f0-9]{12,32}\/complete$/.test(pathname)) return { allow: ["POST"] };
  if (/^\/api\/media\/[a-f0-9]{12,32}\/poster$/.test(pathname)) return { allow: ["POST"] };
  if (/^\/api\/media\/[a-f0-9]{12,32}$/.test(pathname)) return { allow: ["DELETE"] };
  return null;
}
async function handleApi(request, env, url) {
  if (["POST", "DELETE", "PUT", "PATCH"].includes(request.method)) {
    if (request.headers.get("origin") !== url.origin) {
      return json({ error: "This request must come from the VOX website." }, 403);
    }
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin") {
      return json({ error: "This request must come from the VOX website." }, 403);
    }
  }
  const route = apiRoute(url.pathname);
  if (!route) return json({ error: "Not found." }, 404);
  if (!route.allow.includes(request.method)) {
    return json({ error: "Method not allowed." }, 405, { allow: route.allow.join(", ") });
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
    const posts = (rows.results || []).filter(isPublicRow).map((row) => sanitizeStoredPost(rowPayload(row))).filter(Boolean).slice(0, 50);
    return json({ posts, configured: true });
  }
  if (url.pathname === "/api/comments" && request.method === "GET") return handleCommentsGet(request, env, url);
  if (url.pathname === "/api/events" && request.method === "POST") {
    if (!env.VOX_DB) return json({ ok: true, configured: false });
    const body = await readJson(request, 2048);
    const type = typeof body.type === "string" ? body.type : "";
    const slug = typeof body.slug === "string" ? body.slug : "";
    if (!["view", "play", "watch", "like"].includes(type) || !SLUG_RE.test(slug)) return json({ ok: false, error: "Invalid event." }, 400);
    let value = 0;
    if (type === "watch") {
      if (typeof body.value !== "number" || !Number.isFinite(body.value) || body.value < 0) {
        return json({ ok: false, error: "Invalid event." }, 400);
      }
      value = Math.min(86400, body.value);
    }
    if (!allowRate("events", clientKey(request), 120, 60000)) return json({ ok: false, error: "Too many events. Please slow down." }, 429, { "retry-after": "60" });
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

  /* ---------------- self-hosted media library ---------------- */
  if (url.pathname === "/api/media" && request.method === "GET") {
    if (!isOwnerRole(user) && !isAdminRole(user)) return json({ error: "Studio access is required." }, 403);
    const { response, data } = await callMediaJson(env, "/library");
    if (!response.ok) return response;
    return json({
      items: Array.isArray(data.items) ? data.items : [],
      configured: true,
      limits: { maxBytes: MEDIA_MAX_BYTES, maxPosterBytes: MEDIA_MAX_POSTER_BYTES },
    });
  }
  if (url.pathname === "/api/media/upload/init" && request.method === "POST") {
    if (!canPublish(user)) return json({ error: mediaPermissionMessage(user, "upload") }, 403);
    const body = await readJson(request, 16 * 1024);
    const filename = cleanText(body.filename, 180);
    const title = cleanText(body.title, 120);
    const size = Number(body.size);
    if (!filename) return json({ error: "Choose a video file first." }, 400);
    if (!Number.isFinite(size) || size <= 0) return json({ error: "Video file size is missing." }, 400);
    if (size > MEDIA_MAX_BYTES) return json({ error: "Videos can be up to 2 GB." }, 413);
    const { response } = await callMediaJson(env, "/upload/init", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename, title, size }),
    });
    return response;
  }
  const mediaChunkMatch = url.pathname.match(/^\/api\/media\/upload\/([a-f0-9]{12,32})\/chunk$/);
  if (mediaChunkMatch && request.method === "PUT") {
    if (!canPublish(user)) return json({ error: mediaPermissionMessage(user, "upload") }, 403);
    const index = Number(url.searchParams.get("i"));
    if (!Number.isInteger(index) || index < 0) return json({ error: "Chunk index is invalid." }, 400);
    const declared = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(declared) && declared > MEDIA_MAX_CHUNK_BYTES) return json({ error: "Chunk is too large." }, 413);
    if (!request.body) return json({ error: "Chunk was empty." }, 400);
    const { response } = await callMediaJson(env, "/upload/" + mediaChunkMatch[1] + "/chunk?i=" + index, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: request.body,
    });
    return response;
  }
  const mediaDoneMatch = url.pathname.match(/^\/api\/media\/upload\/([a-f0-9]{12,32})\/complete$/);
  if (mediaDoneMatch && request.method === "POST") {
    if (!canPublish(user)) return json({ error: mediaPermissionMessage(user, "upload") }, 403);
    const body = await readJson(request, 16 * 1024);
    const title = cleanText(body.title, 120);
    const duration = Math.max(0, Math.min(86400, Number(body.duration) || 0));
    const { response, data } = await callMediaJson(env, "/upload/" + mediaDoneMatch[1] + "/complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, duration }),
    });
    if (response.ok && data && data.item) {
      await logActivity(env, user, "media.upload", String(data.item.id || mediaDoneMatch[1]), cleanText(data.item.title || "Untitled video", 120) + " · " + formatBytesLabel(data.item.size));
    }
    return response;
  }
  const mediaPosterMatch = url.pathname.match(/^\/api\/media\/([a-f0-9]{12,32})\/poster$/);
  if (mediaPosterMatch && request.method === "POST") {
    if (!canPublish(user)) return json({ error: mediaPermissionMessage(user, "update") }, 403);
    const type = String(request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!MEDIA_POSTER_TYPES.has(type)) return json({ error: "Poster must be JPEG, PNG or WebP." }, 415);
    const declared = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(declared) && declared > MEDIA_MAX_POSTER_BYTES) return json({ error: "Poster image is too large (4 MB max)." }, 413);
    let buffer;
    try { buffer = await request.arrayBuffer(); } catch (e) { return json({ error: "Could not read the poster image." }, 400); }
    if (!buffer || !buffer.byteLength) return json({ error: "Poster image is empty." }, 400);
    if (buffer.byteLength > MEDIA_MAX_POSTER_BYTES) return json({ error: "Poster image is too large (4 MB max)." }, 413);
    const { response } = await callMediaJson(env, "/media/" + mediaPosterMatch[1] + "/poster", {
      method: "POST",
      headers: { "content-type": type },
      body: buffer,
    });
    return response;
  }
  const mediaDeleteMatch = url.pathname.match(/^\/api\/media\/([a-f0-9]{12,32})$/);
  if (mediaDeleteMatch && request.method === "DELETE") {
    if (!canDelete(user)) return json({ error: mediaPermissionMessage(user, "delete") }, 403);
    const { response } = await callMediaJson(env, "/media/" + mediaDeleteMatch[1], { method: "DELETE" });
    if (response.ok) await logActivity(env, user, "media.delete", mediaDeleteMatch[1], "Deleted from media library");
    return response;
  }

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
    if (requested.some((key) => !isPlainObject(body[key]))) {
      return json({ error: "Settings values must be JSON objects." }, 400);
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
    const email = cleanEmail(body.email);
    if (!email) return json({ error: "Enter a valid Google account email." }, 400);
    if (body.role !== undefined && body.role !== "owner" && body.role !== "admin") return json({ error: "Role must be owner or admin." }, 400);
    const role = body.role === "owner" ? "owner" : "admin";
    if (invalidPermissionList(body.permissions)) return json({ error: "Permissions must list publish, delete, moderate or curate." }, 400);
    const permissions = role === "admin" ? parseAdminPermissions(body.permissions) : ALL_PERMS.slice();
    if (email === cleanEmail(env.OWNER_EMAIL)) return json({ error: "That account is already the primary owner." }, 400);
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
    const email = cleanEmail(body.email);
    if (!email) return json({ error: "Choose a valid account to update." }, 400);
    if (email === cleanEmail(env.OWNER_EMAIL)) return json({ error: "The primary owner cannot be modified here." }, 400);
    if (body.role !== undefined && body.role !== "owner" && body.role !== "admin") return json({ error: "Role must be owner or admin." }, 400);
    if (body.suspended !== undefined && typeof body.suspended !== "boolean") return json({ error: "Suspended must be true or false." }, 400);
    if (invalidPermissionList(body.permissions)) return json({ error: "Permissions must list publish, delete, moderate or curate." }, 400);
    const adminRow = await env.VOX_DB.prepare("SELECT email, added_at, added_by, permissions, suspended FROM admins WHERE email = ?1").bind(email).first();
    const ownerRow = await env.VOX_DB.prepare("SELECT email, added_at, added_by, suspended FROM site_owners WHERE email = ?1").bind(email).first();
    const existing = adminRow || ownerRow;
    if (!existing) return json({ error: "That account is not on the access list." }, 404);
    const currentRole = ownerRow ? "owner" : "admin";
    const nextRole = body.role === undefined ? currentRole : body.role;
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
    const email = cleanEmail(body.email);
    if (!email) return json({ error: "Enter a valid account email." }, 400);
    if (email === cleanEmail(env.OWNER_EMAIL)) return json({ error: "The primary owner cannot be removed here." }, 400);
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
    const slug = typeof body.slug === "string" ? body.slug : "";
    const text = String(body.text == null ? "" : body.text).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
    if (!SLUG_RE.test(slug)) return json({ error: "Invalid post." }, 400);
    if (text.length < 2 || text.length > 600) return json({ error: "Comments must be 2–600 characters." }, 400);
    if (!allowRate("comments", clientKey(request), 15, 60000)) return json({ error: "Too many comments from this connection. Please wait a minute." }, 429, { "retry-after": "60" });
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
      if (body[key] !== undefined) {
        if (typeof body[key] !== "boolean") return json({ error: "Moderation flags must be true or false." }, 400);
        sets.push(key + " = ?" + (vals.length + 1));
        vals.push(body[key] ? 1 : 0);
      }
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
    if (!allowRate("restore", user.email, 10, 60000)) return json({ error: "Too many restore attempts. Please wait a minute." }, 429, { "retry-after": "60" });
    const body = await readJson(request, 2000000);
    const rawPosts = Array.isArray(body.posts) ? body.posts.slice(0, 100) : [];
    let imported = 0, skipped = 0;
    const at = new Date().toISOString();
    for (const raw of rawPosts) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) { skipped++; continue; }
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
      const dateOk = isIsoDate(raw.date);
      const cover = /^cover-[1-6]$/.test(String(raw.cover || "")) ? String(raw.cover) : "cover-1";
      const glyph = cleanText(raw.glyph, 2).replace(/[^A-Za-z0-9!?&]/g, "") || letters.slice(0, 2) || "VX";
      const likesNum = Number(raw.likes);
      const likes = Number.isFinite(likesNum) && likesNum > 0 ? Math.min(1000000000, Math.floor(likesNum)) : 0;
      const post = buildPostPayload({
        slug, fields: parsed.fields,
        author: cleanText(raw.author, 60) || await ownerAuthorName(env, user),
        date: dateOk ? String(raw.date) : (parsed.status === "scheduled" ? parsed.scheduledAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
        glyph: letters.slice(0, 2) || "VX",
        existing: { cover, glyph, likes },
      });
      await env.VOX_DB.prepare("INSERT INTO posts (slug, payload, created_at, updated_at, status, scheduled_at, deleted_at, author_email, author_name) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8) ON CONFLICT(slug) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, status = excluded.status, scheduled_at = excluded.scheduled_at, deleted_at = NULL")
        .bind(slug, JSON.stringify(post), at, at, parsed.status, parsed.scheduledAt || null, user.email, post.author).run();
      imported++;
    }
    const restoreSettings = {};
    for (const key of ["site", "profile", "moderation"]) {
      if (hasKey(body, key) && isPlainObject(body[key])) restoreSettings[key] = body[key];
    }
    const changed = await applySettings(env, user, restoreSettings);
    await logActivity(env, user, "backup.restore", imported + " posts", "Backup restored (" + skipped + " skipped" + (changed.length ? ", settings: " + changed.join(",") : "") + ")");
    return json({ ok: true, imported, skipped, changed });
  }

  return json({ error: "Not found." }, 404);
}

/* Search-engine sitemap: merges the pre-rendered static sitemap with published
   Studio posts stored in D1 so custom posts are discoverable too. */
function xmlText(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}
function isoDay(value) {
  const day = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}
async function serveSitemap(request, env, url) {
  let xml = "";
  if (env.ASSETS) {
    try {
      const asset = await env.ASSETS.fetch(new Request(new URL("/sitemap.xml", url.origin).toString(), { method: "GET" }));
      if (asset && asset.ok) xml = await asset.text();
    } catch (e) { /* fall back to generated entries */ }
  }
  if (!xml.includes("<urlset") || !xml.includes("</urlset>")) {
    const today = new Date().toISOString().slice(0, 10);
    const base = [["/", "1.0"], ["/series", "0.9"], ["/hire", "0.8"], ["/about", "0.6"]];
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      base.map(([p, pr]) => `  <url><loc>${xmlText(url.origin + p)}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`).join("\n") + "\n</urlset>\n";
  }
  let extra = "";
  if (env.VOX_DB) {
    try {
      const rows = await env.VOX_DB.prepare("SELECT slug, payload, created_at, status, scheduled_at, deleted_at FROM posts ORDER BY created_at DESC LIMIT 200").all();
      const seen = new Set();
      for (const row of rows.results || []) {
        if (!isPublicRow(row)) continue;
        const post = sanitizeStoredPost(rowPayload(row));
        if (!post || !post.slug || !SLUG_RE.test(post.slug) || seen.has(post.slug)) continue;
        seen.add(post.slug);
        const lastmod = isoDay(post.date) || isoDay(row.created_at);
        const loc = url.origin + "/post?slug=" + encodeURIComponent(post.slug);
        extra += `  <url>\n    <loc>${xmlText(loc)}</loc>\n` + (lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : "") +
          "    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n";
      }
    } catch (e) { /* static entries still serve when storage is unavailable */ }
  }
  if (extra) xml = xml.replace("</urlset>", () => extra + "</urlset>");
  const headers = { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800" };
  return new Response(request.method === "HEAD" ? null : xml, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    /* Digital Asset Links for the VOX Owner / VOX Admin Trusted Web Activity apps */
    if (url.pathname === "/.well-known/assetlinks.json") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return secureResponse(json({ error: "Method not allowed." }, 405, { allow: "GET, HEAD" }), url);
      }
      const body = JSON.stringify(ASSETLINKS);
      return secureResponse(new Response(request.method === "HEAD" ? null : body, {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" },
      }), url);
    }
    if (isApiPath(url.pathname)) {
      try {
        return secureResponse(await handleApi(request, env, url), url);
      } catch (error) {
        if (error instanceof HttpError) {
          return secureResponse(json({ error: error.message }, error.status, error.headers), url);
        }
        return secureResponse(json({ error: "The server could not complete the request." }, 500), url);
      }
    }
    /* Uploaded videos + posters streamed from the self-hosted media server */
    if (url.pathname.startsWith("/media/")) {
      try {
        return secureResponse(await handleMediaStream(request, env, url), url);
      } catch (error) {
        if (error instanceof HttpError) return secureResponse(json({ error: error.message }, error.status), url);
        return secureResponse(json({ error: "The media server is unavailable." }, 502), url);
      }
    }
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return secureResponse(json({ error: "Method not allowed." }, 405, { allow: "GET, HEAD" }), url);
      }
      if (url.pathname === "/sitemap.xml") {
        return secureResponse(await serveSitemap(request, env, url), url);
      }
      if (isBlockedStaticPath(url.pathname)) {
        return secureResponse(new Response(request.method === "HEAD" ? null : "Not found.", {
          status: 404,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        }), url);
      }
      const asset = await env.ASSETS.fetch(request);
      return secureResponse(await withMediaRanges(request, asset), url);
    }
    catch { return secureResponse(new Response("Service unavailable.", { status: 503 }), url); }
  },
};
