const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
let googleKeysCache = null;
let googleKeysUntil = 0;
const ALLOWED_CATS = new Set(["Commercial", "K-Drama", "Character", "Narration", "Audio Drama", "Updates"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function secureResponse(response, url) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "DENY");
  headers.set("cross-origin-opener-policy", "same-origin-allow-popups");
  if (url.protocol === "https:") headers.set("strict-transport-security", "max-age=31536000");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=(self), autoplay=(self)");
  headers.set("content-security-policy", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com; script-src 'self' https://accounts.google.com https://apis.google.com https://www.youtube.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://oauth2.googleapis.com https://www.youtube.com; frame-src https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com; media-src 'self' https: blob:; upgrade-insecure-requests");
  if (url.pathname === "/studio.html") headers.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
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
  return { email, sub, name: String(claims.name || "VOX admin").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 60) || "VOX admin" };
}
async function authorize(request, env) {
  if (!env.VOX_DB) throw new Error("The VOX_DB database binding is missing.");
  const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const user = await verifyGoogleToken(match[1], env);
  if (!user.email || !user.sub) return null;
  const ownerEmail = String(env.OWNER_EMAIL || "").trim().toLowerCase();
  if (!ownerEmail) throw new Error("The OWNER_EMAIL secret is missing.");
  if (user.email === ownerEmail) return { ...user, role: "owner" };
  const appointedOwner = await env.VOX_DB.prepare("SELECT email FROM site_owners WHERE email = ?1").bind(user.email).first();
  if (appointedOwner) return { ...user, role: "owner" };
  const admin = await env.VOX_DB.prepare("SELECT email FROM admins WHERE email = ?1").bind(user.email).first();
  return { ...user, role: admin ? "admin" : "visitor" };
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
async function handleApi(request, env, url) {
  if (["POST", "DELETE", "PUT", "PATCH"].includes(request.method) && request.headers.get("origin") !== url.origin) {
    return json({ error: "This request must come from the VOX website." }, 403);
  }
  if (url.pathname === "/api/posts" && request.method === "GET") {
    if (!env.VOX_DB) return json({ posts: [], configured: false });
    const rows = await env.VOX_DB.prepare("SELECT payload FROM posts ORDER BY created_at DESC LIMIT 50").all();
    return json({ posts: (rows.results || []).map((row) => { try { return JSON.parse(row.payload); } catch { return null; } }).filter(Boolean), configured: true });
  }
  const user = await authorize(request, env);
  if (url.pathname === "/api/session" && request.method === "GET") return user ? json({ role: user.role, name: user.name }) : json({ role: "visitor" }, 401);
  if (!user) return json({ error: "Sign in with Google first." }, 401);
  if (url.pathname === "/api/admins" && request.method === "GET") {
    if (user.role !== "owner") return json({ error: "Only the owner can manage admins." }, 403);
    const [admins, owners] = await Promise.all([
      env.VOX_DB.prepare("SELECT email, added_at FROM admins").all(),
      env.VOX_DB.prepare("SELECT email, added_at FROM site_owners").all()
    ]);
    const entries = (admins.results || []).map((row) => ({ ...row, role: "admin" })).concat((owners.results || []).map((row) => ({ ...row, role: "owner" })));
    return json({ admins: entries.sort((a, b) => String(b.added_at).localeCompare(String(a.added_at))) });
  }
  if (url.pathname === "/api/admins" && request.method === "POST") {
    if (user.role !== "owner") return json({ error: "Only the owner can appoint admins." }, 403);
    const body = await readJson(request, 8192);
    const email = String(body.email || "").trim().toLowerCase();
    const role = body.role === "owner" ? "owner" : "admin";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "Enter a valid Google account email." }, 400);
    if (email === String(env.OWNER_EMAIL).trim().toLowerCase()) return json({ error: "That account is already the primary owner." }, 400);
    if (role === "owner") {
      await env.VOX_DB.prepare("INSERT OR IGNORE INTO site_owners (email, added_at, added_by) VALUES (?1, ?2, ?3)").bind(email, new Date().toISOString(), user.email).run();
      await env.VOX_DB.prepare("DELETE FROM admins WHERE email = ?1").bind(email).run();
    } else {
      await env.VOX_DB.prepare("INSERT OR IGNORE INTO admins (email, added_at, added_by) VALUES (?1, ?2, ?3)").bind(email, new Date().toISOString(), user.email).run();
      await env.VOX_DB.prepare("DELETE FROM site_owners WHERE email = ?1").bind(email).run();
    }
    return json({ ok: true, role });
  }
  if (url.pathname === "/api/admins" && request.method === "DELETE") {
    if (user.role !== "owner") return json({ error: "Only the owner can remove admins." }, 403);
    const body = await readJson(request, 8192);
    const email = String(body.email || "").trim().toLowerCase();
    if (email === String(env.OWNER_EMAIL).trim().toLowerCase()) return json({ error: "The primary owner cannot be removed here." }, 400);
    await Promise.all([
      env.VOX_DB.prepare("DELETE FROM admins WHERE email = ?1").bind(email).run(),
      env.VOX_DB.prepare("DELETE FROM site_owners WHERE email = ?1").bind(email).run()
    ]);
    return json({ ok: true });
  }
  if (url.pathname === "/api/posts" && request.method === "POST") {
    if (user.role !== "owner" && user.role !== "admin") return json({ error: "Admin access is required to publish posts." }, 403);
    const body = await readJson(request, 200000);
    const title = String(body.title || "").trim(), excerpt = String(body.excerpt || "").trim(), content = String(body.content || "").trim();
    const category = String(body.category || "Updates");
    const video = safeMedia(body.video), poster = safeMedia(body.poster);
    const youtube = /^[A-Za-z0-9_-]{11}$/.test(String(body.youtube || "")) ? String(body.youtube) : "";
    const duration = Math.max(0, Math.min(86400, Number(body.duration) || 0));
    if (title.length < 3 || title.length > 120) return json({ error: "Title must be 3–120 characters." }, 400);
    if (excerpt.length < 10 || excerpt.length > 400) return json({ error: "Excerpt must be 10–400 characters." }, 400);
    if (content.length > 40000) return json({ error: "Post content must be 40,000 characters or less." }, 400);
    const plainContent = content.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&[a-z0-9#]+;/gi, " ").trim();
    if (plainContent.length < 10) return json({ error: "Post content needs at least 10 characters of readable text." }, 400);
    if (!ALLOWED_CATS.has(category)) return json({ error: "Choose one of the listed post categories." }, 400);
    if (body.video && !video) return json({ error: "Video URL must be HTTPS or a safe relative path without '..'." }, 400);
    if (body.poster && !poster) return json({ error: "Poster URL must be HTTPS or a safe relative path without '..'." }, 400);
    if ((video || youtube) && !duration) return json({ error: "Add the video duration in seconds." }, 400);
    const base = slugify(title); let slug = base, suffix = 2;
    while (await env.VOX_DB.prepare("SELECT slug FROM posts WHERE slug = ?1").bind(slug).first()) slug = base + "-" + suffix++;
    const letters = title.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const post = { slug, title, excerpt, category, type: (video || youtube) ? "video" : "update", date: new Date().toISOString().slice(0, 10), video: video || null, youtube: youtube || null, poster: poster || null, duration: (video || youtube) ? duration : 0, credit: null, cover: "cover-1", glyph: letters.slice(0, 2) || "VX", likes: 0, comments: [], content, custom: true, author: user.name };
    await env.VOX_DB.prepare("INSERT INTO posts (slug, payload, created_at) VALUES (?1, ?2, ?3)").bind(slug, JSON.stringify(post), new Date().toISOString()).run();
    return json({ ok: true, post });
  }
  const deleteMatch = url.pathname.match(/^\/api\/posts\/([a-z0-9-]+)$/);
  if (deleteMatch && request.method === "DELETE") {
    if (user.role !== "owner" && user.role !== "admin") return json({ error: "Admin access is required to delete posts." }, 403);
    const result = await env.VOX_DB.prepare("DELETE FROM posts WHERE slug = ?1").bind(deleteMatch[1]).run();
    return result.meta.changes ? json({ ok: true }) : json({ error: "Post not found." }, 404);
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
    try { return secureResponse(await env.ASSETS.fetch(request), url); }
    catch { return secureResponse(new Response("Service unavailable.", { status: 503 }), url); }
  },
};
