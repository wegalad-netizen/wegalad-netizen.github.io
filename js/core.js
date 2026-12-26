/* ============================================================
   VOX — core helpers, UI builders, common page behaviour
   ============================================================ */
(function () {
  "use strict";

  const BASE_POSTS = Array.isArray(window.POSTS) ? window.POSTS : [];
  let POSTS = BASE_POSTS.slice();
  const CFG = window.VOX || {};
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const page = document.body.dataset.page || "";
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- storage ---------------- */
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (typeof raw !== "string" || !raw || raw.length > 500000) return fallback;
        return JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    remove(key) {
      try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    },
  };

  /* ============================================================
     SECURITY: hashing, owner access, sanitising, custom posts
     ============================================================ */

  /* Pure-JS SHA-256 (works on http(s) and file://, no Web Crypto needed). */
  const SHA_K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ]);

  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  function sha256Bytes(bytes) {
    const l = bytes.length;
    const paddedLen = (((l + 9) + 63) >> 6) << 6;
    const withPad = new Uint8Array(paddedLen);
    withPad.set(bytes);
    withPad[l] = 0x80;
    const dv = new DataView(withPad.buffer);
    const bitLen = l * 8;
    dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
    const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + SHA_K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i], false);
    return out;
  }

  const toHex = (bytes) => Array.from(bytes).map((x) => x.toString(16).padStart(2, "0")).join("");

  /* ---------------- owner access ---------------- */
  const ownerCfg = CFG.owner || {};
  const OWNER_NAME = String(ownerCfg.name || "autoroice dev");
  const isOwnerViaGoogle = () => currentSiteRole === "owner";
  const isOwner = isOwnerViaGoogle;
  const hasStudioAccess = () => isOwner() || currentSiteRole === "admin";
  const isSiteOwner = isOwner;

  function ownerLogout() {
    store.remove("vox_owner_session");
    try { window.dispatchEvent(new CustomEvent("vox:owner-change")); } catch (e) { /* ignore */ }
  }

  /* ============================================================
     Google sign-in (public browsing, commenting requires login)
     ============================================================ */
  const USER_SESSION_KEY = "vox_user_session";
  const USER_SESSION_DAYS = 7;
  let currentGoogleCredential = "";
  let currentSiteRole = "visitor";
  let sitePermissions = [];
  let siteSuspended = false;
  let sharedPostsCache = [];
  let sharedPostsLoaded = false;
  const GOOGLE_G_ICON = '<svg class="google-g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  function googleClientId() {
    const g = CFG.google || {};
    const id = String(g.clientId || "").trim();
    return /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(id) ? id : "";
  }

  const googleConfigured = () => !!googleClientId();

  function base64UrlDecode(str) {
    const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    try { return decodeURIComponent(escape(out)); } catch (e) { return out; }
  }

  function parseJwtPayload(token) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return null;
    try {
      const data = JSON.parse(base64UrlDecode(parts[1]));
      return data && typeof data === "object" ? data : null;
    } catch (e) { return null; }
  }

  function normalizeUser(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const name = String(raw.name || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    const email = String(raw.email || "").trim().toLowerCase().slice(0, 254);
    const sub = String(raw.sub || "").trim().slice(0, 255);
    if (name.length < 2 || !sub || /[\u0000-\u001f\u007f]/.test(sub)) return null;
    if (!email || /[\u0000-\u001f\u007f\s]/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
    const picture = safeMediaUrl(raw.picture);
    return {
      sub, name, email,
      picture: /^https:\/\//i.test(picture) ? picture : "",
      local: !!raw.local,
      emailVerified: raw.emailVerified === true,
    };
  }

  function currentUser() {
    const s = store.get(USER_SESSION_KEY, null);
    const maxExp = Date.now() + (USER_SESSION_DAYS + 1) * 86400000;
    if (!s || typeof s !== "object" || Array.isArray(s) || !Number.isFinite(s.exp) || Date.now() > s.exp || s.exp > maxExp) {
      if (s) store.remove(USER_SESSION_KEY);
      return null;
    }
    const user = normalizeUser(s.user);
    if (!user) { store.remove(USER_SESSION_KEY); return null; }
    return user;
  }

  function emitAuthChange() {
    try { window.dispatchEvent(new CustomEvent("vox:auth-change")); } catch (e) { /* ignore */ }
    try { window.dispatchEvent(new CustomEvent("vox:owner-change")); } catch (e) { /* ignore */ }
  }

  function setUserSession(user, expiresAt) {
    const exp = Math.min(expiresAt || 0, Date.now() + USER_SESSION_DAYS * 86400000);
    if (!store.set(USER_SESSION_KEY, { user, exp })) return false;
    emitAuthChange();
    return true;
  }

  function signOutUser() {
    currentGoogleCredential = "";
    currentSiteRole = "visitor";
    sitePermissions = [];
    siteSuspended = false;
    store.remove(USER_SESSION_KEY);
    try { sessionStorage.removeItem("vox_google_credential"); } catch (e) { /* ignore */ }
    try {
      if (window.google && window.google.accounts && window.google.accounts.id && window.google.accounts.id.disableAutoSelect) {
        window.google.accounts.id.disableAutoSelect();
      }
    } catch (e) { /* ignore */ }
    emitAuthChange();
  }

  /* Validate Google ID token claims (client-side gate; the Worker re-verifies
     the signature and every claim on every protected API call). */
  function googleClaimsError(payload, clientId) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "Google sign-in response was invalid.";
    const iss = typeof payload.iss === "string" ? payload.iss : "";
    if (iss !== "accounts.google.com" && iss !== "https://accounts.google.com") return "Unexpected Google token issuer.";
    if (typeof payload.aud !== "string" || payload.aud !== clientId) return "Google token was issued for a different site.";
    if (payload.azp !== undefined && (typeof payload.azp !== "string" || payload.azp !== clientId)) return "Google token was issued for a different site.";
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= now) return "Google sign-in expired. Please try again.";
    if (typeof payload.iat !== "number" || !Number.isFinite(payload.iat) || payload.iat > now + 60 || now - payload.iat > 7200) return "Google sign-in is too old. Please sign in again.";
    if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf) || payload.nbf > now + 60)) return "Google sign-in is not active yet. Please try again.";
    if (payload.email_verified !== true && payload.email_verified !== "true") return "Verify your Google account email before signing in.";
    return "";
  }

  function handleGoogleCredential(credential) {
    const clientId = googleClientId();
    if (!clientId) return { ok: false, error: "Google sign-in is not configured." };
    if (typeof credential !== "string" || !credential || credential.length > 4096) {
      return { ok: false, error: "Google sign-in response was invalid." };
    }
    const payload = parseJwtPayload(credential);
    const claimError = googleClaimsError(payload, clientId);
    if (claimError) return { ok: false, error: claimError };
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!sub || sub.length > 255 || /[\u0000-\u001f\u007f]/.test(sub) || !email || email.length > 254) {
      return { ok: false, error: "Google account details were incomplete." };
    }
    const user = normalizeUser({
      sub,
      name: typeof payload.name === "string" && payload.name.trim() ? payload.name : (email.split("@")[0] || "VOX member"),
      email,
      picture: typeof payload.picture === "string" ? payload.picture : "",
      local: false,
      emailVerified: true,
    });
    if (!user) return { ok: false, error: "Google account details were incomplete." };
    if (!setUserSession(user, payload.exp * 1000)) return { ok: false, error: "Could not save your session in this browser." };
    currentGoogleCredential = credential;
    try { sessionStorage.setItem("vox_google_credential", currentGoogleCredential); } catch (e) { /* ignore */ }
    refreshSiteRole().then(() => emitAuthChange());
    return { ok: true, user };
  }

  /* Restore this tab's Google token (sessionStorage only) so owner/admin
     access survives a reload until the token itself expires (~1 hour). */
  function restoreGoogleCredential() {
    let cred = "";
    try { cred = sessionStorage.getItem("vox_google_credential") || ""; } catch (e) { /* ignore */ }
    if (!cred) return;
    const drop = () => { try { sessionStorage.removeItem("vox_google_credential"); } catch (e) { /* ignore */ } };
    if (typeof cred !== "string" || cred.length > 4096) { drop(); return; }
    const payload = parseJwtPayload(cred);
    const clientId = googleClientId();
    if (!clientId || googleClaimsError(payload, clientId)
      || typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255 || /[\u0000-\u001f\u007f]/.test(payload.sub)
      || typeof payload.email !== "string" || !payload.email || payload.email.length > 254) {
      drop();
      return;
    }
    currentGoogleCredential = cred;
    refreshSiteRole();
  }

  /* Local sign-in fallback used only while google.clientId is empty. */
  function localSignIn(input) {
    if (googleConfigured()) return { ok: false, error: "Use the Google button to sign in." };
    const data = input && typeof input === "object" ? input : {};
    const name = String(data.name || "").trim().replace(/\s+/g, " ").slice(0, 60);
    const email = String(data.email || "").trim().toLowerCase();
    if (name.length < 2) return { ok: false, error: "Enter the name you want shown on comments." };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return { ok: false, error: "Enter a valid email address." };
    const user = normalizeUser({
      sub: "local:" + toHex(sha256Bytes(utf8Bytes(email))).slice(0, 24),
      name, email, picture: "", local: true, emailVerified: false,
    });
    if (!user) return { ok: false, error: "Could not create your sign-in." };
    if (!setUserSession(user, Date.now() + USER_SESSION_DAYS * 86400000)) {
      return { ok: false, error: "Could not save your session in this browser." };
    }
    return { ok: true, user };
  }

  /* Who is posting a comment? Owner identity wins; otherwise the signed-in user. */
  function currentCommenter() {
    const user = currentUser();
    const viaGoogle = !!(user && isOwnerViaGoogle());
    if (isOwner()) {
      const prof = siteSettingsCache.profile || {};
      const ownerPic = prof.avatar || (viaGoogle ? user.picture : "");
      return {
        name: prof.name || OWNER_NAME, owner: true, admin: false,
        picture: ownerPic, source: viaGoogle ? "google" : "owner",
      };
    }
    if (!user) return null;
    return {
      name: user.name, owner: false,
      admin: currentSiteRole === "admin" && !user.local,
      picture: user.picture, source: user.local ? "local" : "google",
    };
  }

  /* ---------------- Google Identity Services button ---------------- */
  let gisPromise = null;
  let gisInitClientId = null;

  function loadGoogleIdentity() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve(window.google.accounts.id);
    if (gisPromise) return gisPromise;
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.defer = true;
      s.onload = () => {
        const idLib = window.google && window.google.accounts && window.google.accounts.id;
        if (idLib) resolve(idLib);
        else { gisPromise = null; reject(new Error("Google Identity script did not initialise.")); }
      };
      s.onerror = () => { gisPromise = null; reject(new Error("Could not load Google sign-in.")); };
      document.head.appendChild(s);
    });
    return gisPromise;
  }

  function ensureGoogleInit(idLib) {
    const clientId = googleClientId();
    if (gisInitClientId === clientId) return;
    idLib.initialize({
      client_id: clientId,
      callback: (response) => {
        const res = handleGoogleCredential(response && response.credential);
        if (res.ok) toast("Signed in as " + res.user.name + ".");
        else toast(res.error || "Google sign-in failed.");
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      ux_mode: "popup",
    });
    gisInitClientId = clientId;
  }

  let authModal = null;
  function ensureAuthModal() {
    if (authModal) return authModal;
    const wrap = document.createElement("div");
    wrap.className = "auth-modal";
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="auth-backdrop" data-auth-close></div>
      <div class="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <button class="auth-close" type="button" data-auth-close aria-label="Close sign-in">${ICON.close}</button>
        <p class="kicker">Comments · Sign in</p>
        <h2 id="auth-modal-title">Sign in to comment</h2>
        <p class="auth-lead">Enter the display name and email you want to use for comments. Your name appears on your note; your email is never shown publicly.</p>
        <form id="auth-signin-form" novalidate>
          <div class="field">
            <label for="auth-signin-name">Display name</label>
            <input id="auth-signin-name" name="name" type="text" maxlength="60" autocomplete="name" placeholder="e.g. Sam Rivera" required>
          </div>
          <div class="field">
            <label for="auth-signin-email">Email</label>
            <input id="auth-signin-email" name="email" type="email" maxlength="120" autocomplete="email" placeholder="you@example.com" required>
          </div>
          <p class="form-hint" id="auth-signin-hint" aria-live="polite"></p>
          <div class="auth-actions">
            <button class="btn btn-ghost" type="button" data-auth-close>Cancel</button>
            <button class="btn btn-primary" type="submit">Continue</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(wrap);
    const close = () => { wrap.hidden = true; document.body.classList.remove("auth-open"); };
    wrap.addEventListener("click", (e) => { if (e.target.closest("[data-auth-close]")) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !wrap.hidden) close(); });
    const form = wrap.querySelector("#auth-signin-form");
    const hint = wrap.querySelector("#auth-signin-hint");
    form.addEventListener("input", () => { hint.textContent = ""; hint.classList.remove("error"); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const res = localSignIn({
        name: wrap.querySelector("#auth-signin-name").value,
        email: wrap.querySelector("#auth-signin-email").value,
      });
      if (!res.ok) {
        hint.textContent = res.error || "Could not sign in.";
        hint.classList.add("error");
        return;
      }
      form.reset();
      close();
      toast("Signed in as " + res.user.name + ".");
    });
    authModal = {
      wrap, close,
      open() {
        wrap.hidden = false;
        document.body.classList.add("auth-open");
        const first = wrap.querySelector("#auth-signin-name");
        if (first) first.focus();
      },
    };
    return authModal;
  }

  function openSignIn() { ensureAuthModal().open(); }

  async function mountGoogleButton(el, opts = {}) {
    if (!el) return false;
    el.innerHTML = "";
    if (googleConfigured()) {
      el.classList.add("google-slot-loading");
      try {
        const idLib = await loadGoogleIdentity();
        ensureGoogleInit(idLib);
        el.classList.remove("google-slot-loading");
        el.innerHTML = "";
        const width = Math.max(200, Math.min(320, Number(opts.width) || 280));
        idLib.renderButton(el, {
          theme: "filled_black", size: "large", shape: "pill",
          text: "continue_with", logo_alignment: "left", width,
        });
        return true;
      } catch (e) {
        el.classList.remove("google-slot-loading");
        el.innerHTML = '<p class="google-error">Google sign-in could not load. Check your connection or site settings.</p>';
        return false;
      }
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "google-btn";
    btn.innerHTML = GOOGLE_G_ICON + "<span>Continue with Google</span>";
    btn.addEventListener("click", openSignIn);
    el.appendChild(btn);
    return true;
  }

  /* ---------------- URL + HTML sanitising ---------------- */
  function safeMediaUrl(raw) {
    const s = String(raw == null ? "" : raw).trim();
    if (!s || s.length > 500 || /[\u0000-\u001f\u007f]/.test(s) || s.includes("\\")) return "";
    if (/^\/media\/[a-f0-9]{12,32}(?:\/poster)?$/.test(s)) return s;
    if (/^https:\/\/[^\s"'<>\\]+$/i.test(s)) return s;
    if (!s.includes("..") && !s.includes("//") && /^[A-Za-z0-9_][A-Za-z0-9._\/-]*$/.test(s)) return s;
    return "";
  }

  function safeHref(raw) {
    const s = String(raw == null ? "" : raw).trim();
    if (!s || s.length > 500 || /[\u0000-\u001f\u007f]/.test(s) || s.includes("\\") || s.includes("..")) return "";
    if (/^(https?:\/\/|mailto:)[^\s"'<>\\]+$/i.test(s)) return s;
    if (/^(#|\/)?[A-Za-z0-9._\/#?=&%-]*$/.test(s) && !s.includes("//")) return s;
    return "";
  }

  const ALLOWED_TAGS = new Set(["P", "BR", "H2", "H3", "H4", "UL", "OL", "LI", "STRONG", "EM", "B", "I", "BLOCKQUOTE", "A", "CODE", "PRE"]);
  const DROP_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT", "OPTION", "SVG", "MATH", "LINK", "META", "BASE", "NOSCRIPT", "TEMPLATE", "IMG", "VIDEO", "AUDIO", "SOURCE", "CANVAS"]);

  function sanitizeHTML(html) {
    const input = String(html || "");
    if (!input.trim() || typeof DOMParser === "undefined") return "";
    let doc;
    try { doc = new DOMParser().parseFromString(input, "text/html"); }
    catch (e) { return ""; }
    const source = doc && doc.body;
    if (!source) return "";
    const out = document.createElement("div");
    const clean = (src, dest) => {
      src.childNodes.forEach((node) => {
        if (node.nodeType === 3) { dest.appendChild(document.createTextNode(node.nodeValue || "")); return; }
        if (node.nodeType !== 1) return;
        const tag = node.tagName.toUpperCase();
        if (DROP_TAGS.has(tag)) return;
        if (!ALLOWED_TAGS.has(tag)) { clean(node, dest); return; }
        const el = document.createElement(tag.toLowerCase());
        if (tag === "A") {
          const href = safeHref(node.getAttribute("href"));
          if (!href) { clean(node, dest); return; }
          el.setAttribute("href", href);
          if (/^https?:\/\//i.test(href)) { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
        }
        dest.appendChild(el);
        clean(node, el);
      });
    };
    clean(source, out);
    return out.innerHTML;
  }

  /* ---------------- owner-published local posts ---------------- */
  const ALLOWED_CATS = ["Commercial", "K-Drama", "Character", "Narration", "Audio Drama", "Updates"];
  const CUSTOM_POSTS_KEY = "vox_custom_posts";
  const MAX_CUSTOM_POSTS = 50;
  const cleanStr = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

  function slugify(str) {
    return String(str || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "") || "post";
  }

  function normalizeCustomPost(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const slug = String(raw.slug || "");
    if (!/^[a-z0-9][a-z0-9-]{1,80}$/.test(slug)) return null;
    const title = cleanStr(raw.title, 120);
    const excerpt = cleanStr(raw.excerpt, 400);
    const rawContent = String(raw.content == null ? "" : raw.content);
    if (rawContent.length > 100000) return null;
    const content = sanitizeHTML(rawContent).slice(0, 80000);
    if (title.length < 3 || excerpt.length < 5 || !content) return null;
    const category = ALLOWED_CATS.includes(raw.category) ? raw.category : "Updates";
    const video = safeMediaUrl(raw.video);
    const youtube = /^[A-Za-z0-9_-]{11}$/.test(String(raw.youtube || "")) ? String(raw.youtube) : "";
    const poster = safeMediaUrl(raw.poster);
    const duration = Math.max(0, Math.min(86400, Number(raw.duration) || 0));
    const dateRaw = String(raw.date || "");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) && Number.isFinite(Date.parse(dateRaw + "T00:00:00Z")) ? dateRaw : new Date().toISOString().slice(0, 10);
    const cover = /^cover-[1-6]$/.test(String(raw.cover || "")) ? String(raw.cover) : "cover-1";
    const glyph = String(raw.glyph || "VX").replace(/[^A-Za-z0-9!?&]/g, "").slice(0, 2) || "VX";
    return {
      slug, title, excerpt, category, type: (video || youtube) ? "video" : "update", date,
      video: video || null, youtube: youtube || null, poster: poster || null,
      duration: (video || youtube) ? duration : 0, credit: null, cover, glyph,
      likes: 0, comments: [], content, custom: true, author: cleanStr(raw.author, 60) || OWNER_NAME,
    };
  }

  function localCustomPosts() {
    const raw = store.get(CUSTOM_POSTS_KEY, []);
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeCustomPost).filter(Boolean).slice(0, MAX_CUSTOM_POSTS);
  }

  function customPosts() {
    const remote = sharedPostsCache;
    const remoteSlugs = new Set(remote.map((post) => post.slug));
    return remote.concat(localCustomPosts().filter((post) => !remoteSlugs.has(post.slug)));
  }

  async function apiRequest(path, options = {}) {
    if (!currentGoogleCredential) throw new Error("Sign in with Google again to use shared studio access.");
    const headers = new Headers(options.headers || {});
    headers.set("authorization", "Bearer " + currentGoogleCredential);
    if (options.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    const response = await fetch(path, { ...options, headers, cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The server could not complete that action.");
    return data;
  }

  async function refreshSiteRole() {
    try {
      const data = await apiRequest("/api/session");
      currentSiteRole = data.role || "visitor";
      if (Array.isArray(data.permissions)) sitePermissions = data.permissions.slice();
      else sitePermissions = currentSiteRole === "owner" ? ["publish", "delete", "moderate", "curate"] : currentSiteRole === "admin" ? ["publish", "delete"] : [];
      siteSuspended = !!data.suspended;
    } catch (e) {
      currentSiteRole = "visitor";
      sitePermissions = [];
      siteSuspended = false;
    }
    try { window.dispatchEvent(new CustomEvent("vox:owner-change")); } catch (e) { /* ignore */ }
    return currentSiteRole;
  }

  function hasPermission(perm) {
    if (currentSiteRole === "owner") return true;
    return currentSiteRole === "admin" && sitePermissions.includes(String(perm || ""));
  }
  const canModerate = () => hasPermission("moderate");
  const canCurate = () => hasPermission("curate");
  const isSiteSuspended = () => !!siteSuspended;
  const googleCredentialAvailable = () => !!currentGoogleCredential;

  /* ---------------- site settings + curation ---------------- */
  const DEFAULT_SITE = { heroTitle: "", heroSubtitle: "", featuredSlug: "", ownersPicks: [], top10: [], banner: { active: false, text: "", linkLabel: "", linkUrl: "" } };
  const DEFAULT_PROFILE = { name: "", avatar: "", signature: "", tagline: "" };
  const DEFAULT_MODERATION = { bannedWords: [] };
  const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,80}$/;
  function cleanSlugList(raw, max) {
    const arr = Array.isArray(raw) ? raw : [];
    const out = [];
    for (const v of arr) {
      const s = String(v || "").trim().toLowerCase();
      if (SLUG_PATTERN.test(s) && !out.includes(s)) out.push(s);
      if (out.length >= max) break;
    }
    return out;
  }
  function normalizeSiteSettings(raw) {
    const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    const d = isObj(raw) ? raw : {};
    const s = isObj(d.site) ? d.site : {};
    const b = isObj(s.banner) ? s.banner : {};
    const p = isObj(d.profile) ? d.profile : {};
    const m = isObj(d.moderation) ? d.moderation : {};
    const featured = String(s.featuredSlug || "");
    const banned = Array.isArray(m.bannedWords) ? m.bannedWords : [];
    const words = [];
    for (const w of banned) {
      const word = cleanStr(w, 40).toLowerCase();
      if (word && !words.includes(word)) words.push(word);
      if (words.length >= 60) break;
    }
    return {
      site: {
        heroTitle: cleanStr(s.heroTitle, 80),
        heroSubtitle: cleanStr(s.heroSubtitle, 240),
        featuredSlug: SLUG_PATTERN.test(featured) ? featured : "",
        ownersPicks: cleanSlugList(s.ownersPicks, 24),
        top10: cleanSlugList(s.top10, 10),
        banner: {
          active: b.active === true || b.active === "true" || b.active === 1,
          text: cleanStr(b.text, 160),
          linkLabel: cleanStr(b.linkLabel, 30),
          linkUrl: safeHref(b.linkUrl),
        },
      },
      profile: {
        name: cleanStr(p.name, 40),
        avatar: safeMediaUrl(p.avatar),
        signature: cleanStr(p.signature, 140),
        tagline: cleanStr(p.tagline, 80),
      },
      moderation: { bannedWords: words },
      configured: d.configured !== false,
    };
  }
  let siteSettingsCache = normalizeSiteSettings(null);
  let siteSettingsLoaded = false;
  let siteSettingsPromise = null;
  function emitSettingsChange() {
    try { window.dispatchEvent(new CustomEvent("vox:settings-change")); } catch (e) { /* ignore */ }
  }
  function applySettingsData(data) {
    if (!data || typeof data !== "object") return siteSettingsCache;
    const merged = {
      site: data.site || siteSettingsCache.site,
      profile: data.profile || siteSettingsCache.profile,
      moderation: data.moderation || siteSettingsCache.moderation,
      configured: data.configured !== false,
    };
    siteSettingsCache = normalizeSiteSettings(merged);
    siteSettingsLoaded = true;
    emitSettingsChange();
    return siteSettingsCache;
  }
  async function loadSiteSettings(force = false) {
    if (siteSettingsLoaded && !force) return siteSettingsCache;
    if (siteSettingsPromise && !force) return siteSettingsPromise;
    siteSettingsPromise = (async () => {
      try {
        const res = await fetch("/api/settings", { headers: { accept: "application/json" }, cache: "no-store" });
        if (res && res.ok) {
          const data = await res.json();
          if (data && typeof data === "object") {
            applySettingsData({ site: data.site, profile: data.profile, moderation: data.moderation || siteSettingsCache.moderation, configured: data.configured });
          }
        }
      } catch (e) { /* keep current settings */ }
      siteSettingsPromise = null;
      return siteSettingsCache;
    })();
    return siteSettingsPromise;
  }
  const getSiteSettings = () => siteSettingsCache;
  const isOwnersPick = (post) => !!(post && siteSettingsCache.site.ownersPicks.includes(post.slug));

  /* Site-wide announcement bar (driven by owner site controls). */
  function applyAnnouncementBar() {
    const site = siteSettingsCache.site || {};
    const banner = site.banner || {};
    const active = !!(banner.active && banner.text);
    let bar = document.getElementById("site-announcement");
    if (!active) {
      document.body.classList.remove("has-announcement");
      document.documentElement.classList.remove("has-announcement");
      if (bar) bar.hidden = true;
      return;
    }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "site-announcement";
      bar.className = "announcement-bar";
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "Site announcement");
      document.body.insertBefore(bar, document.body.firstChild);
    }
    const link = banner.linkUrl && banner.linkLabel
      ? `<a class="announcement-link" href="${esc(safeHref(banner.linkUrl))}">${esc(banner.linkLabel)}${ICON.arrowRight}</a>`
      : "";
    bar.innerHTML = `<span class="announcement-tag">Update</span><span class="announcement-text">${esc(banner.text)}</span>${link}`;
    bar.hidden = false;
    document.body.classList.add("has-announcement");
    document.documentElement.classList.add("has-announcement");
  }
  window.addEventListener("vox:settings-change", applyAnnouncementBar);
  async function loadFullSettings() {
    const data = await apiRequest("/api/settings?full=1");
    applySettingsData(data);
    return data;
  }
  async function saveSettings(payload) {
    const data = await apiRequest("/api/settings", { method: "PUT", body: JSON.stringify(payload || {}) });
    applySettingsData(data);
    return data;
  }

  /* ---------------- shared posts / studio actions ---------------- */
  function emitPostsChange(detail) {
    try { window.dispatchEvent(new CustomEvent("vox:posts-change", { detail: detail || {} })); } catch (e) { /* ignore */ }
  }
  async function loadSharedPosts() {
    try {
      const response = await fetch("/api/posts", { headers: { accept: "application/json" }, cache: "no-store" });
      if (!response.ok) return false;
      const data = await response.json();
      if (!data.configured) return false;
      sharedPostsCache = (Array.isArray(data.posts) ? data.posts : []).map(normalizeCustomPost).filter(Boolean).map((post) => ({ ...post, shared: true })).slice(0, MAX_CUSTOM_POSTS);
      sharedPostsLoaded = true;
      return true;
    } catch (e) { return false; }
  }

  async function publishSitePost(input) {
    const data = await apiRequest("/api/posts", { method: "POST", body: JSON.stringify(input || {}) });
    const basePost = normalizeCustomPost(data.post);
    const normalized = basePost ? { ...basePost, shared: true } : null;
    if (!normalized) throw new Error("The server returned an invalid post.");
    sharedPostsCache = [normalized].concat(sharedPostsCache.filter((post) => post.slug !== normalized.slug)).slice(0, MAX_CUSTOM_POSTS);
    sharedPostsLoaded = true;
    emitPostsChange({ slug: normalized.slug });
    return normalized;
  }

  async function updateSitePost(slug, input) {
    const data = await apiRequest("/api/posts/" + encodeURIComponent(slug), { method: "PUT", body: JSON.stringify(input || {}) });
    await loadSharedPosts();
    emitPostsChange({ slug });
    return data.post;
  }

  async function deleteSitePost(slug) {
    await apiRequest("/api/posts/" + encodeURIComponent(slug), { method: "DELETE" });
    sharedPostsCache = sharedPostsCache.filter((post) => post.slug !== slug);
    emitPostsChange({ slug });
  }
  async function restoreSitePost(slug) {
    await apiRequest("/api/posts/" + encodeURIComponent(slug) + "/restore", { method: "POST" });
    await loadSharedPosts();
    emitPostsChange({ slug });
  }
  async function purgeSitePost(slug) {
    await apiRequest("/api/posts/" + encodeURIComponent(slug) + "?purge=1", { method: "DELETE" });
    await loadSharedPosts();
    emitPostsChange({ slug });
  }
  async function listStudioPosts() {
    const data = await apiRequest("/api/posts?studio=1");
    return Array.isArray(data.posts) ? data.posts : [];
  }

  /* ---------------- self-hosted media library ---------------- */
  async function listMedia() {
    const data = await apiRequest("/api/media");
    return Array.isArray(data.items) ? data.items : [];
  }
  async function initMediaUpload(input) {
    return apiRequest("/api/media/upload/init", { method: "POST", body: JSON.stringify(input || {}) });
  }
  async function uploadMediaChunk(uploadId, index, chunk, signal) {
    const id = String(uploadId || "");
    const i = Number(index);
    if (!/^[a-f0-9]{12,32}$/.test(id) || !Number.isInteger(i) || i < 0) throw new Error("Upload session is invalid.");
    const options = {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: chunk,
    };
    if (signal) options.signal = signal;
    return apiRequest("/api/media/upload/" + id + "/chunk?i=" + i, options);
  }
  async function completeMediaUpload(uploadId, input) {
    const id = String(uploadId || "");
    if (!/^[a-f0-9]{12,32}$/.test(id)) throw new Error("Upload session is invalid.");
    const data = await apiRequest("/api/media/upload/" + id + "/complete", { method: "POST", body: JSON.stringify(input || {}) });
    return data.item || null;
  }
  async function uploadMediaPoster(mediaId, blob) {
    const id = String(mediaId || "");
    if (!/^[a-f0-9]{12,32}$/.test(id)) throw new Error("Video id is invalid.");
    const type = (blob && blob.type) || "image/jpeg";
    const data = await apiRequest("/api/media/" + id + "/poster", {
      method: "POST",
      headers: { "content-type": type },
      body: blob,
    });
    return data.item || null;
  }
  async function deleteMedia(mediaId) {
    const id = String(mediaId || "");
    if (!/^[a-f0-9]{12,32}$/.test(id)) throw new Error("Video id is invalid.");
    await apiRequest("/api/media/" + id, { method: "DELETE" });
  }

  /* ---------------- access management / moderation / analytics ---------------- */
  async function listSiteAdmins() {
    const data = await apiRequest("/api/admins");
    return Array.isArray(data.admins) ? data.admins : [];
  }
  async function appointSiteAdmin(email, role = "admin", permissions) {
    const payload = { email, role };
    if (Array.isArray(permissions)) payload.permissions = permissions;
    await apiRequest("/api/admins", { method: "POST", body: JSON.stringify(payload) });
  }
  async function updateSiteAdmin(payload) {
    return apiRequest("/api/admins", { method: "PATCH", body: JSON.stringify(payload || {}) });
  }
  async function removeSiteAdmin(email) {
    await apiRequest("/api/admins", { method: "DELETE", body: JSON.stringify({ email }) });
  }
  async function getAnalytics() {
    return apiRequest("/api/analytics");
  }
  async function listActivity(limit = 40) {
    const data = await apiRequest("/api/activity?limit=" + Math.max(1, Math.min(100, Number(limit) || 40)));
    return Array.isArray(data.activity) ? data.activity : [];
  }
  async function listAllComments() {
    const data = await apiRequest("/api/comments?all=1");
    return Array.isArray(data.comments) ? data.comments : [];
  }
  async function moderateComment(id, patch) {
    return apiRequest("/api/comments/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(patch || {}) });
  }
  async function deleteComment(id) {
    return apiRequest("/api/comments/" + encodeURIComponent(id), { method: "DELETE" });
  }
  async function restoreBackup(payload) {
    const data = await apiRequest("/api/restore", { method: "POST", body: JSON.stringify(payload || {}) });
    await loadSharedPosts();
    await loadSiteSettings(true);
    emitPostsChange({});
    return data;
  }

  const allPosts = () => customPosts().concat(POSTS);

  function addCustomPost(input) {
    if (!isOwner()) return { ok: false, error: "Only " + OWNER_NAME + " can publish posts." };
    const data = input && typeof input === "object" ? input : {};
    const title = String(data.title || "").trim();
    const excerpt = String(data.excerpt || "").trim();
    const rawContent = String(data.content || "").trim();
    const content = sanitizeHTML(rawContent);
    const videoRaw = String(data.video || "").trim();
    const video = videoRaw ? safeMediaUrl(videoRaw) : "";
    const posterRaw = String(data.poster || "").trim();
    const poster = posterRaw ? safeMediaUrl(posterRaw) : "";
    const duration = Number(data.duration) || 0;
    if (title.length < 3 || title.length > 120) return { ok: false, error: "Title must be 3–120 characters." };
    if (excerpt.length < 10 || excerpt.length > 400) return { ok: false, error: "Excerpt must be 10–400 characters." };
    if (!content || content.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length < 10) {
      return { ok: false, error: "Post content needs at least 10 characters of text." };
    }
    if (videoRaw && !video) return { ok: false, error: "Video URL must be an https:// link or a relative path without “..”." };
    if (posterRaw && !poster) return { ok: false, error: "Poster URL must be an https:// link or a relative path without “..”." };
    if (video && !(duration > 0 && duration <= 86400)) return { ok: false, error: "Add the video duration in seconds (for example 13)." };
    if (!ALLOWED_CATS.includes(data.category)) return { ok: false, error: "Pick a valid category." };
    const existing = customPosts();
    if (existing.length >= MAX_CUSTOM_POSTS) return { ok: false, error: "Local post limit reached (" + MAX_CUSTOM_POSTS + "). Delete a local post first." };
    const taken = new Set(allPosts().map((p) => p.slug));
    const base = slugify(title);
    let slug = base, n = 2;
    while (taken.has(slug)) { slug = base + "-" + n; n++; }
    const letters = title.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const post = normalizeCustomPost({
      slug, title, excerpt, content, category: data.category,
      date: new Date().toISOString().slice(0, 10),
      video: video || null, poster: poster || null,
      duration: video ? duration : 0,
      cover: "cover-" + (1 + (existing.length % 6)),
      glyph: letters.slice(0, 2) || "VX",
    });
    if (!post) return { ok: false, error: "Could not save this post — check the fields and try again." };
    if (!store.set(CUSTOM_POSTS_KEY, [post].concat(existing).slice(0, MAX_CUSTOM_POSTS))) {
      return { ok: false, error: "Could not save to browser storage (quota or private mode)." };
    }
    return { ok: true, post };
  }

  function deleteCustomPost(slug) {
    if (!isOwner()) return { ok: false, error: "Only " + OWNER_NAME + " can delete posts." };
    const existing = customPosts();
    const next = existing.filter((p) => p.slug !== slug);
    if (next.length === existing.length) return { ok: false, error: "Post not found." };
    store.set(CUSTOM_POSTS_KEY, next);
    const cm = store.get("vox_comments", {});
    if (cm && typeof cm === "object" && cm[slug]) { delete cm[slug]; store.set("vox_comments", cm); }
    const likes = store.get("vox_likes", {});
    if (likes && typeof likes === "object" && likes[slug]) { delete likes[slug]; store.set("vox_likes", likes); }
    return { ok: true };
  }

  /* ---------------- icons ---------------- */
  const ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.6" y="4.8" width="3.8" height="14.4" rx="1.2"/><rect x="13.6" y="4.8" width="3.8" height="14.4" rx="1.2"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>',
    heartFill: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.2-.6L3 21l1.7-4.6A8.3 8.3 0 0 1 3 11.5a8.5 8.5 0 0 1 9-8.5 8.5 8.5 0 0 1 9 8.5z"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/></svg>',
    headphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>',
    megaphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l4 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M14 8.5a5 5 0 0 1 0 7M17 6a8.5 8.5 0 0 1 0 12"/></svg>',
    sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15.5A2.5 2.5 0 0 1 2.5 13V5.5A2.5 2.5 0 0 1 5 3h7.5A2.5 2.5 0 0 1 15 5.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/></svg>',
    volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>',
    volumeMute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4.5V9h4.5"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l.8 12.2A2 2 0 0 0 9.3 21h5.4a2 2 0 0 0 2-1.8L17.5 7M10 11v6M14 11v6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.6-2.9 8.1-7 10-4.1-1.9-7-5.4-7-10V6z"/><path d="M9 12l2 2 4-4.5"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    dice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2A9.7 9.7 0 0 0 3.6 16.8L2.3 21.7l5-1.3A9.7 9.7 0 1 0 12 2.2zm0 17.6a7.9 7.9 0 0 1-4-1.1l-.3-.2-3 .8.8-2.9-.2-.3a7.9 7.9 0 1 1 6.7 3.7zm4.4-5.9c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.4.2-.4.6-1.3.1-.2 0-.4 0-.5l-.7-1.7c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.6.6 2.3.7 3.1.6.5-.1 1.4-.6 1.6-1.2.2-.6.2-1.1.1-1.2z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 3H22l-6.8 7.8L23 21h-6.3l-4.9-6.4L6.2 21H3l7.3-8.4L1.5 3h6.4l4.4 5.8L18.9 3zm-1.1 16h1.7L7.9 4.7H6.1L17.8 19z"/></svg>',
  };

  const SOCIAL_ICON = {
    youtube: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.9 4.8 12 4.8 12 4.8s-5.9 0-7.6.4a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.7.4 7.6.4 7.6.4s5.9 0 7.6-.4a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8zM10 15.2V8.8l5.5 3.2z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="0.6" fill="currentColor"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4v10.6a3.6 3.6 0 1 1-3.1-3.57"/><path d="M14 4c.4 2.5 2.1 4.1 4.6 4.3"/></svg>',
    discord: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52 13.78 13.78 0 0 0-.63 1.29 18.27 18.27 0 0 0-5.6 0 12.9 12.9 0 0 0-.64-1.29 19.74 19.74 0 0 0-4.88 1.52C1.65 8.16.91 11.86 1.28 15.5a19.9 19.9 0 0 0 6.04 3.06 14.3 14.3 0 0 0 1.3-2.11 12.9 12.9 0 0 1-2.05-.98c.17-.13.34-.26.5-.4a14.2 14.2 0 0 0 12.1 0c.17.14.33.27.51.4-.65.38-1.34.71-2.06.98a14.3 14.3 0 0 0 1.3 2.11 19.86 19.86 0 0 0 6.04-3.06c.44-4.22-.75-7.88-3.14-11.13zM8.68 13.85c-1.18 0-2.15-1.08-2.15-2.4s.95-2.4 2.15-2.4 2.17 1.08 2.15 2.4c0 1.32-.95 2.4-2.15 2.4zm7.91 0c-1.18 0-2.15-1.08-2.15-2.4s.95-2.4 2.15-2.4 2.17 1.08 2.15 2.4c0 1.32-.95 2.4-2.15 2.4z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 3H22l-6.8 7.8L23 21h-6.3l-4.9-6.4L6.2 21H3l7.3-8.4L1.5 3h6.4l4.4 5.8L18.9 3zm-1.1 16h1.7L7.9 4.7H6.1L17.8 19z"/></svg>',
    mail: ICON.mail,
  };

  /* ---------------- formatting helpers ---------------- */
  const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function fmtDate(iso) {
    if (!iso) return "";
    const d = iso.length === 10 ? new Date(iso + "T12:00:00") : new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }

  function timeAgo(iso) {
    const d = new Date(iso);
    const diff = Date.now() - d.getTime();
    if (!isFinite(diff)) return "";
    if (diff < 0) return fmtDate(iso.slice(0, 10));
    const m = Math.floor(diff / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + "m ago";
    const h = Math.floor(m / 60);
    if (h < 24) return h + "h ago";
    const days = Math.floor(h / 24);
    if (days < 7) return days + "d ago";
    return fmtDate(iso.slice(0, 10));
  }

  const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

  /* ============================================================
     Full-episode series catalogue (Korean dramas, Sinhala dubbed)
     Compact data in js/series-data.js expands into normal posts so
     comments, likes, My List, watch history, search and playback
     all work on episode URLs like post.html?slug=...-ep-12.
     ============================================================ */
  const SERIES_SOURCE = Array.isArray(window.VOX_SERIES) ? window.VOX_SERIES : [];
  const SERIES_CATALOG = [];
  const EPISODE_POSTS = [];
  const catalogSlug = (value) => {
    const s = String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
    return s || "series";
  };
  function buildEpisodeContent(s, ep) {
    const source = s.channelUrl
      ? `<a href="${esc(s.channelUrl)}" target="_blank" rel="noopener noreferrer">${esc(s.channel)}</a>`
      : esc(s.channel);
    const facts = [
      `<li><strong>Series:</strong> ${esc(s.name)}${s.altName ? ` (${esc(s.altName)})` : ""}</li>`,
      `<li><strong>Episode:</strong> ${esc(ep.label)} of ${s.episodeCount}</li>`,
      `<li><strong>Runtime:</strong> ${fmtTime(ep.dur)}</li>`,
      (s.network || s.year) ? `<li><strong>Original run:</strong> ${esc([s.network, s.year].filter(Boolean).join(" · "))}</li>` : "",
      "<li><strong>Original language:</strong> Korean</li>",
      "<li><strong>Dub:</strong> Sinhala</li>",
      `<li><strong>Source:</strong> ${source} on YouTube</li>`,
    ].filter(Boolean).join("");
    const hub = `series.html?slug=${encodeURIComponent(s.slug)}`;
    return `
      <p><strong>${esc(s.name)}</strong> — ${esc(ep.label)} in Sinhala. This page streams the complete Sinhala-dubbed episode, embedded from YouTube via ${esc(s.channel)}.</p>
      <p>${esc(s.blurb)}</p>
      <h2>Episode details</h2>
      <ul>${facts}</ul>
      <p><a href="${hub}">Browse every episode of ${esc(s.name)}</a> for the full episode guide, watch progress and series details.</p>
      <div class="callout">
        <p><strong>Full episode · Sinhala dubbed.</strong> Playback uses the YouTube upload from ${esc(s.channel)}. VOX hosts no video footage from this series.</p>
      </div>`;
  }
  (function expandSeriesCatalog() {
    const usedSlugs = new Set(BASE_POSTS.map((p) => p.slug));
    SERIES_SOURCE.forEach((raw, si) => {
      if (!raw || typeof raw !== "object") return;
      const name = String(raw.name || "").trim();
      if (!name) return;
      const slug = /^[a-z0-9][a-z0-9-]{1,60}$/.test(String(raw.slug || "")) ? String(raw.slug) : catalogSlug(name);
      const rawEps = Array.isArray(raw.episodes) ? raw.episodes.slice() : [];
      rawEps.sort((a, b) => ((Number(a.ep) || 0) - (Number(b.ep) || 0)));
      const legacy = raw.legacyFirst && typeof raw.legacyFirst === "object" ? raw.legacyFirst : null;
      const legacySlug = legacy && /^[a-z0-9][a-z0-9-]{1,80}$/.test(String(legacy.slug || "")) ? String(legacy.slug) : "";
      const blurb = String(raw.blurb || "").trim();
      const firstSentence = (blurb.match(/^[\s\S]*?[.!?](?=\s|$)/) || [blurb])[0].trim();
      const channel = String(raw.channel || "YouTube").trim();
      const channelUrl = /^https:\/\//i.test(String(raw.channelUrl || "")) ? String(raw.channelUrl) : "";
      const altName = String(raw.altName || "").trim();
      const glyph = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "VX";
      const added = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.added || "")) ? String(raw.added) : "2026-12-24";
      const total = rawEps.filter((e) => e && /^[A-Za-z0-9_-]{11}$/.test(String(e.yt || "").trim())).length;
      if (!total) return;
      const catalog = {
        slug, name, altName, origin: String(raw.origin || "Korean"), format: String(raw.format || "Korean drama"),
        year: String(raw.year || ""), network: String(raw.network || ""), channel, channelUrl, blurb, added, order: si,
        poster: /^[a-z0-9_./-]+\.(jpe?g|png|webp|avif)$/i.test(String(raw.poster || "")) ? String(raw.poster) : `video/series/${slug}/01.jpg`,
        episodes: [], episodeCount: total, totalDuration: 0, seasons: [],
      };
      const posts = [];
      rawEps.forEach((e, i) => {
        if (!e || typeof e !== "object") return;
        const num = Number(e.ep) || (i + 1);
        const yt = String(e.yt || "").trim();
        if (!/^[A-Za-z0-9_-]{11}$/.test(yt)) return;
        const dur = Math.max(1, Math.round(Number(e.dur) || 0));
        const label = String(e.label || `Episode ${num}`).trim();
        const titleLabel = label.replace(/\s*·\s*/g, ", ");
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || "")) ? String(e.date) : added;
        const poster = /^[a-z0-9_./-]+\.(jpe?g|png|webp|avif)$/i.test(String(e.poster || "")) ? String(e.poster) : `video/series/${slug}/${String(num).padStart(2, "0")}.jpg`;
        let epSlug = legacySlug && num === 1 ? legacySlug : `${slug}-ep-${num}`;
        if (usedSlugs.has(epSlug)) epSlug = `${slug}-ep-${num}`;
        if (usedSlugs.has(epSlug)) return;
        usedSlugs.add(epSlug);
        const isLegacy = !!(legacySlug && num === 1 && epSlug === legacySlug);
        const seedComments = isLegacy && Array.isArray(legacy.comments)
          ? legacy.comments.filter((c) => c && typeof c.name === "string" && typeof c.text === "string").map((c) => ({
              name: c.name.slice(0, 60), text: c.text.slice(0, 600), date: typeof c.date === "string" ? c.date : "",
            }))
          : [];
        const post = {
          slug: epSlug,
          title: `${name} — ${titleLabel} (Sinhala Dubbed)`,
          excerpt: `${name}, ${label}: full Sinhala-dubbed episode. ${firstSentence}`.slice(0, 340),
          category: "K-Drama",
          series: name,
          seriesSlug: slug,
          epLabel: label,
          epOrder: num,
          epNumber: num,
          season: Number(e.season) || 0,
          episode: true,
          type: "video",
          date,
          added,
          video: null,
          youtube: yt,
          poster,
          duration: dur,
          credit: {
            label: "Sinhala Dubbed",
            title: `${name} — ${label}`,
            source: channel,
            url: `https://www.youtube.com/watch?v=${yt}`,
            license: "Embedded from YouTube",
          },
          cover: `cover-${(i % 6) + 1}`,
          glyph,
          likes: isLegacy ? Math.max(0, Number(legacy.likes) || 0) : 0,
          comments: seedComments,
          content: "",
          sourceViews: Number(e.views) || 0,
        };
        post.content = buildEpisodeContent(catalog, { label, dur });
        posts.push(post);
        EPISODE_POSTS.push(post);
      });
      if (!posts.length) return;
      catalog.episodes = posts;
      catalog.episodeCount = posts.length;
      catalog.totalDuration = posts.reduce((sum, p) => sum + (p.duration || 0), 0);
      catalog.seasons = [...new Set(posts.map((p) => p.season).filter(Boolean))].sort((a, b) => a - b);
      SERIES_CATALOG.push(catalog);
    });
  })();
  POSTS = BASE_POSTS.concat(EPISODE_POSTS);
  try { window.POSTS = POSTS; } catch (e) { /* ignore */ }

  const getPost = (slug) => allPosts().find((p) => p.slug === slug);
  const isYouTube = (post) => !!(post && post.youtube);
  const hasVideo = (post) => !!(post && (post.video || post.youtube));
  const seriesName = (post) => (post && post.series ? String(post.series) : "");
  const isEpisode = (post) => !!(post && post.episode);
  const sortedPosts = () => allPosts().slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const feedPosts = () => sortedPosts().filter((p) => !isEpisode(p));
  const seriesBySlug = (slug) => SERIES_CATALOG.find((s) => s.slug === slug) || null;
  const seriesForPost = (post) => (post && post.seriesSlug ? seriesBySlug(post.seriesSlug) : null);
  const seriesHubURL = (seriesOrSlug) => "series.html?slug=" + encodeURIComponent(typeof seriesOrSlug === "string" ? seriesOrSlug : (seriesOrSlug && seriesOrSlug.slug) || "");
  const seriesPosts = (post) => {
    const name = seriesName(post);
    if (!name) return [];
    if (post.seriesSlug) {
      const catalog = seriesBySlug(post.seriesSlug);
      if (catalog) return catalog.episodes.slice().sort((a, b) => ((Number(a.epOrder) || 0) - (Number(b.epOrder) || 0)) || String(a.date).localeCompare(String(b.date)));
    }
    return allPosts()
      .filter((p) => seriesName(p) === name)
      .sort((a, b) => ((Number(a.epOrder) || 0) - (Number(b.epOrder) || 0)) || String(a.date).localeCompare(String(b.date)));
  };
  const prevEpisode = (post) => {
    if (!isEpisode(post)) return null;
    const eps = seriesPosts(post);
    const i = eps.findIndex((p) => p.slug === post.slug);
    return i > 0 ? eps[i - 1] : null;
  };
  const nextEpisode = (post) => {
    if (!isEpisode(post)) return null;
    const eps = seriesPosts(post);
    const i = eps.findIndex((p) => p.slug === post.slug);
    return i >= 0 ? (eps[i + 1] || null) : null;
  };
  function episodeShortLabel(post) {
    if (!post) return "";
    const m = /Season\s+(\d+)\s*[·,-]?\s*Episode\s+(\d+)/i.exec(post.epLabel || "");
    if (m) return `S${m[1]} E${m[2]}`;
    const p = /^Part\s+(\d+)/i.exec(post.epLabel || "");
    if (p) return `P${p[1]}`;
    const n = Number(post.epNumber) || Number(post.epOrder) || 0;
    return n > 0 ? `E${n}` : String(post.epLabel || "Episode");
  }

  /* ============================================================
     SEO helpers: canonical URLs, social metadata and structured data.
     Built-in posts and series also have pre-rendered static pages
     (/watch/<slug>/, /notes/<slug>/, /shows/<slug>/) that act as the
     canonical URLs; ?slug= URLs update their metadata to match.
     ============================================================ */
  const SITE_BRAND = "VOX Voice-Over Team";
  const SITE_LOGO = "/assets/icon-512.png";
  const DEFAULT_OG_IMAGE = "/video/neon-horizons.jpg";

  function absoluteSiteURL(path) {
    const raw = String(path || "/");
    try { return new URL(raw, location.origin + "/").href; } catch (e) { return raw; }
  }
  function staticPostPath(post) {
    if (!post) return "/series";
    const root = hasVideo(post) ? "/watch/" : "/notes/";
    return root + encodeURIComponent(String(post.slug || "")) + "/";
  }
  function staticSeriesPath(seriesOrSlug) {
    const slug = typeof seriesOrSlug === "string" ? seriesOrSlug : (seriesOrSlug && seriesOrSlug.slug) || "";
    return "/shows/" + encodeURIComponent(slug) + "/";
  }
  function canonicalPostPath(post) {
    if (!post) return "/series";
    return post.custom ? "/post?slug=" + encodeURIComponent(post.slug) : staticPostPath(post);
  }
  function canonicalSeriesPath(series) {
    return series && series.slug ? staticSeriesPath(series) : "/series";
  }
  function isoDuration(sec) {
    let total = Math.max(0, Math.round(Number(sec) || 0));
    if (!total) return "";
    const h = Math.floor(total / 3600); total -= h * 3600;
    const m = Math.floor(total / 60); const s = total - m * 60;
    return "PT" + (h ? h + "H" : "") + (m ? m + "M" : "") + (s || (!h && !m) ? s + "S" : "");
  }
  function breadcrumbJSON(items) {
    const last = items && items.length ? items[items.length - 1] : null;
    return {
      "@type": "BreadcrumbList",
      "@id": absoluteSiteURL((last && last.path) || "/") + "#breadcrumb",
      itemListElement: (items || []).map((it, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: it.name,
        item: absoluteSiteURL(it.path),
      })),
    };
  }
  function orgRef() {
    return {
      "@type": "Organization",
      "@id": absoluteSiteURL("/#organization"),
      name: SITE_BRAND,
      url: absoluteSiteURL("/"),
      logo: { "@type": "ImageObject", url: absoluteSiteURL(SITE_LOGO) },
      sameAs: [
        "https://youtube.com/@VoxProductionsSL",
        "https://www.tiktok.com/@vox.productions.sl",
        "https://discord.gg/xDZDMrmg6",
      ],
    };
  }
  function videoObject(post, canonicalURL) {
    const image = absoluteSiteURL(post.poster || DEFAULT_OG_IMAGE);
    const obj = {
      "@type": "VideoObject",
      "@id": canonicalURL + "#video",
      name: post.title,
      description: post.excerpt,
      thumbnailUrl: [image],
      uploadDate: post.date || undefined,
      duration: isoDuration(post.duration) || undefined,
      url: canonicalURL,
      publisher: { "@id": absoluteSiteURL("/#organization") },
    };
    if (post.youtube) obj.embedUrl = "https://www.youtube-nocookie.com/embed/" + post.youtube;
    else if (post.video) obj.contentUrl = absoluteSiteURL(post.video);
    Object.keys(obj).forEach((k) => { if (obj[k] === undefined) delete obj[k]; });
    return obj;
  }
  function buildPostJsonLd(post, canonicalPath) {
    const canonical = absoluteSiteURL(canonicalPath || canonicalPostPath(post));
    const graph = [];
    if (isEpisode(post)) {
      const series = (post.seriesSlug && seriesBySlug(post.seriesSlug)) || null;
      const seriesURL = series ? absoluteSiteURL(staticSeriesPath(series)) : absoluteSiteURL("/series");
      graph.push({
        "@type": "TVSeries",
        "@id": seriesURL + "#series",
        name: series ? series.name : (post.series || SITE_BRAND),
        url: seriesURL,
      });
      const ep = {
        "@type": "TVEpisode",
        "@id": canonical + "#episode",
        name: post.title,
        description: post.excerpt,
        url: canonical,
        image: absoluteSiteURL(post.poster || DEFAULT_OG_IMAGE),
        episodeNumber: Number(post.epNumber) || Number(post.epOrder) || undefined,
        partOfSeries: { "@id": seriesURL + "#series" },
        datePublished: post.date || undefined,
        duration: isoDuration(post.duration) || undefined,
        video: videoObject(post, canonical),
      };
      Object.keys(ep).forEach((k) => { if (ep[k] === undefined) delete ep[k]; });
      graph.push(ep);
      graph.push(breadcrumbJSON([
        { name: "Home", path: "/" },
        { name: "Series", path: "/series" },
        ...(series ? [{ name: series.name, path: staticSeriesPath(series) }] : []),
        { name: post.title, path: canonicalPath || canonicalPostPath(post) },
      ]));
    } else if (hasVideo(post)) {
      graph.push(videoObject(post, canonical));
      graph.push(breadcrumbJSON([
        { name: "Home", path: "/" },
        { name: "Videos", path: "/#videos" },
        { name: post.title, path: canonicalPath || canonicalPostPath(post) },
      ]));
    } else {
      graph.push({
        "@type": "Article",
        "@id": canonical + "#article",
        headline: post.title,
        description: post.excerpt,
        url: canonical,
        image: absoluteSiteURL(post.poster || DEFAULT_OG_IMAGE),
        datePublished: post.date || undefined,
        dateModified: post.date || undefined,
        author: { "@type": "Organization", name: SITE_BRAND, url: absoluteSiteURL("/about") },
        publisher: orgRef(),
        mainEntityOfPage: canonical,
      });
      graph.push(breadcrumbJSON([
        { name: "Home", path: "/" },
        { name: "Booth notes", path: "/#videos" },
        { name: post.title, path: canonicalPath || canonicalPostPath(post) },
      ]));
    }
    return { "@context": "https://schema.org", "@graph": graph };
  }
  function buildSeriesJsonLd(series, canonicalPath) {
    const path = canonicalPath || canonicalSeriesPath(series);
    const canonical = absoluteSiteURL(path);
    const eps = (series && series.episodes) || [];
    const obj = {
      "@type": "TVSeries",
      "@id": canonical + "#series",
      name: series.name,
      alternateName: series.altName || undefined,
      description: series.blurb || ("Complete Sinhala-dubbed episodes of " + series.name + " on VOX."),
      url: canonical,
      image: absoluteSiteURL(series.poster || DEFAULT_OG_IMAGE),
      numberOfEpisodes: eps.length || undefined,
      inLanguage: ["en", "si"],
      genre: series.format || "Korean drama",
      publisher: { "@id": absoluteSiteURL("/#organization") },
      episode: eps.map((ep) => {
        const item = {
          "@type": "TVEpisode",
          name: ep.title,
          url: absoluteSiteURL(staticPostPath(ep)),
          image: absoluteSiteURL(ep.poster || DEFAULT_OG_IMAGE),
          episodeNumber: Number(ep.epNumber) || Number(ep.epOrder) || undefined,
          datePublished: ep.date || undefined,
          duration: isoDuration(ep.duration) || undefined,
        };
        Object.keys(item).forEach((k) => { if (item[k] === undefined) delete item[k]; });
        return item;
      }),
    };
    Object.keys(obj).forEach((k) => { if (obj[k] === undefined) delete obj[k]; });
    return {
      "@context": "https://schema.org",
      "@graph": [
        obj,
        breadcrumbJSON([
          { name: "Home", path: "/" },
          { name: "Series", path: "/series" },
          { name: series.name, path },
        ]),
      ],
    };
  }
  function buildSeriesDirectoryJsonLd(seriesList, canonicalPath = "/series") {
    const canonical = absoluteSiteURL(canonicalPath);
    const items = (seriesList || []).map((s, i) => {
      const path = s.kind === "full" && s.slug ? staticSeriesPath(s.slug) : (s.episodes && s.episodes[0] ? staticPostPath(s.episodes[0]) : "/series");
      return { "@type": "ListItem", position: i + 1, name: s.name, url: absoluteSiteURL(path) };
    });
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": canonical + "#webpage",
          name: "Sinhala-Dubbed Korean Dramas — Series & Full Episodes",
          url: canonical,
          description: "Browse complete Sinhala-dubbed Korean drama series with full episode guides and trailer collections on VOX.",
          isPartOf: { "@id": absoluteSiteURL("/#website") },
          mainEntity: { "@type": "ItemList", numberOfItems: items.length, itemListElement: items },
        },
        breadcrumbJSON([{ name: "Home", path: "/" }, { name: "Series", path: canonicalPath }]),
      ],
    };
  }
  function upsertHeadMeta(attr, name, content) {
    if (content === undefined || content === null || content === "") return;
    let el = null;
    try { el = document.head.querySelector(`meta[${attr}="${String(name).replace(/"/g, '\\"')}"]`); } catch (e) { el = null; }
    if (!el) { el = document.createElement("meta"); el.setAttribute(attr, name); document.head.appendChild(el); }
    el.setAttribute("content", content);
  }
  function setSEO(opts) {
    const o = opts || {};
    if (o.title) document.title = o.title;
    if (o.description) upsertHeadMeta("name", "description", o.description);
    if (o.robots) upsertHeadMeta("name", "robots", o.robots);
    const canonical = o.canonicalPath ? absoluteSiteURL(o.canonicalPath) : (o.canonical ? absoluteSiteURL(o.canonical) : "");
    if (canonical) {
      let link = document.head.querySelector('link[rel="canonical"]');
      if (!link) { link = document.createElement("link"); link.setAttribute("rel", "canonical"); document.head.appendChild(link); }
      link.setAttribute("href", canonical);
      upsertHeadMeta("property", "og:url", canonical);
    }
    if (o.title) {
      upsertHeadMeta("property", "og:title", o.title);
      upsertHeadMeta("name", "twitter:title", o.title);
    }
    if (o.description) {
      upsertHeadMeta("property", "og:description", o.description);
      upsertHeadMeta("name", "twitter:description", o.description);
    }
    if (o.type) upsertHeadMeta("property", "og:type", o.type);
    if (o.image) {
      const image = absoluteSiteURL(o.image);
      upsertHeadMeta("property", "og:image", image);
      upsertHeadMeta("name", "twitter:image", image);
    }
    if (o.imageAlt) upsertHeadMeta("property", "og:image:alt", o.imageAlt);
    if (o.jsonLd === null) {
      const old = document.getElementById("vox-seo-jsonld");
      if (old) old.remove();
    } else if (o.jsonLd) {
      let script = document.getElementById("vox-seo-jsonld");
      if (!script) {
        script = document.createElement("script");
        script.type = "application/ld+json";
        script.id = "vox-seo-jsonld";
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(o.jsonLd);
    }
  }
  const INDEX_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  function postSEO(post, canonicalPath, extra) {
    const path = canonicalPath || canonicalPostPath(post);
    const base = {
      title: post.title + " — " + SITE_BRAND,
      description: post.excerpt,
      robots: INDEX_ROBOTS,
      canonicalPath: path,
      image: post.poster || DEFAULT_OG_IMAGE,
      imageAlt: post.title + " — VOX",
      type: hasVideo(post) ? "video.other" : "article",
      jsonLd: buildPostJsonLd(post, path),
    };
    return Object.assign(base, extra || {});
  }
  function seriesHubSEO(series, canonicalPath, extra) {
    const path = canonicalPath || canonicalSeriesPath(series);
    const eps = (series && series.episodes) || [];
    const base = {
      title: series.name + " — Series & full episodes — VOX",
      description: `${series.name}: ${eps.length} complete Sinhala-dubbed episodes with episode guide and watch progress on VOX. ${series.blurb || ""}`.trim(),
      robots: INDEX_ROBOTS,
      canonicalPath: path,
      image: series.poster || DEFAULT_OG_IMAGE,
      imageAlt: series.name + " — Sinhala-dubbed series on VOX",
      type: "website",
      jsonLd: buildSeriesJsonLd(series, path),
    };
    return Object.assign(base, extra || {});
  }
  function seriesDirectorySEO(extra) {
    const catalogs = SERIES_CATALOG;
    const all = allSeries();
    const episodeCount = catalogs.reduce((n, s) => n + s.episodeCount, 0);
    const base = {
      title: "Sinhala-Dubbed Korean Dramas — Series & Full Episodes | " + SITE_BRAND,
      description: `Browse ${catalogs.length} complete Sinhala-dubbed Korean drama series (${episodeCount} full episodes) and trailer collections on VOX — episode guides, watch progress and full episodes.`,
      robots: INDEX_ROBOTS,
      canonicalPath: "/series",
      image: catalogs[0] ? catalogs[0].poster : DEFAULT_OG_IMAGE,
      imageAlt: "Sinhala-dubbed Korean drama series on VOX",
      type: "website",
      jsonLd: buildSeriesDirectoryJsonLd(all, "/series"),
    };
    return Object.assign(base, extra || {});
  }
  function initBaseHashLinks() {
    if (!document.querySelector("base")) return;
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a) return;
      const hash = a.getAttribute("href");
      if (!hash || hash === "#") return;
      let id = hash.slice(1);
      try { id = decodeURIComponent(id); } catch (err) { /* keep raw id */ }
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      try { history.replaceState(null, "", location.pathname + location.search + hash); } catch (err) { /* ignore */ }
    });
  }
  function seriesWatchInfo(series) {
    const eps = (series && series.episodes) || [];
    const hist = watchHistory();
    let sum = 0, watched = 0, last = null, lastRec = null;
    eps.forEach((ep) => {
      const rec = hist[ep.slug];
      const r = rec ? Math.max(0, Math.min(1, Number(rec.r) || 0)) : 0;
      sum += r;
      if (r >= 0.98) watched += 1;
      if (rec && r > 0.01 && (!lastRec || (Number(rec.t) || 0) >= (Number(lastRec.t) || 0))) { last = ep; lastRec = rec; }
    });
    let next = eps[0] || null;
    let lastRatio = 0;
    if (last && lastRec) {
      lastRatio = Math.max(0, Math.min(1, Number(lastRec.r) || 0));
      const idx = eps.indexOf(last);
      next = lastRatio >= 0.98 ? (eps[idx + 1] || null) : last;
    }
    return { total: eps.length, watched, progress: eps.length ? sum / eps.length : 0, last, lastRatio, next };
  }
  const allSeries = () => {
    const catalog = SERIES_CATALOG.map((s) => ({
      name: s.name, slug: s.slug, kind: "full", episodes: s.episodes, latest: s.added, added: s.added,
      poster: s.poster, altName: s.altName, channel: s.channel, format: s.format, totalDuration: s.totalDuration,
      order: s.order, hubUrl: seriesHubURL(s),
    }));
    const catalogNames = new Set(SERIES_CATALOG.map((s) => s.name));
    const byName = new Map();
    feedPosts().forEach((p) => {
      const name = seriesName(p);
      if (!name || catalogNames.has(name)) return;
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(p);
    });
    const collections = [...byName.entries()].map(([name, eps]) => {
      const sorted = eps.slice().sort((a, b) => ((Number(a.epOrder) || 0) - (Number(b.epOrder) || 0)) || String(a.date).localeCompare(String(b.date)));
      return {
        name, slug: "", kind: "collection", episodes: sorted,
        latest: sorted.reduce((m, p) => (String(p.date) > String(m) ? String(p.date) : m), ""),
        poster: (sorted[0] && sorted[0].poster) || "", altName: "", channel: "", format: "", totalDuration: 0, order: 0,
        hubUrl: "post.html?slug=" + encodeURIComponent(sorted[0] ? sorted[0].slug : ""),
      };
    }).sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
    return catalog.concat(collections);
  };
  function seriesTileHTML(s, index = 0) {
    if (!s) return "";
    const stagger = `style="--d:${Math.min(Math.max(index, 0), 9) * 55}ms"`;
    if (s.kind === "collection") {
      const first = s.episodes[0] || {};
      const count = s.episodes.length;
      const labels = [...new Set(s.episodes.map((e) => (e.credit && e.credit.label) || e.epLabel || "Video"))];
      return `<a class="series-tile is-collection reveal" ${stagger} href="post.html?slug=${esc(first.slug || "")}" aria-label="Open ${esc(s.name)} trailer collection">
        <span class="series-tile-media">${first.poster ? `<img src="${esc(first.poster)}" alt="" width="640" height="360" loading="lazy" decoding="async">` : `<span class="series-tile-glyph" aria-hidden="true">${esc(first.glyph || "V")}</span>`}<span class="series-tile-count">${count} ${count === 1 ? "video" : "videos"}</span></span>
        <span class="series-tile-body">
          <strong>${esc(s.name)}</strong>
          <small>Trailers &amp; clips · ${esc(labels.join(" + "))}</small>
          <span class="series-tile-cta">Open collection ${ICON.arrowRight}</span>
        </span>
      </a>`;
    }
    const info = seriesWatchInfo(s);
    const pct = Math.round((info.progress || 0) * 100);
    let state = "Start " + ((s.episodes[0] && s.episodes[0].epLabel) || "Episode 1");
    if (info.last) state = info.next ? ("Continue " + (info.next.epLabel || "next episode")) : "All episodes watched";
    const metaBits = [s.channel, s.format || "Korean drama", s.year || ""].filter(Boolean);
    return `<a class="series-tile is-full reveal" ${stagger} href="${esc(s.hubUrl || seriesHubURL(s.slug))}" aria-label="Open ${esc(s.name)} episode guide">
      <span class="series-tile-media">
        ${s.poster ? `<img src="${esc(s.poster)}" alt="" width="640" height="360" loading="lazy" decoding="async">` : `<span class="series-tile-glyph" aria-hidden="true">${esc((s.episodes[0] && s.episodes[0].glyph) || "V")}</span>`}
        <span class="series-tile-count">${info.total} ${info.total === 1 ? "episode" : "episodes"}</span>
        <span class="series-tile-dub">Sinhala Dubbed</span>
        ${pct > 0 ? `<span class="series-tile-progress" aria-hidden="true"><i style="width:${Math.min(100, pct)}%"></i></span>` : ""}
      </span>
      <span class="series-tile-body">
        <strong>${esc(s.name)}</strong>
        <small>${esc(metaBits.join(" · "))}</small>
        <span class="series-tile-state">${esc(state)}${pct > 0 ? ` · ${pct}% watched` : ""}</span>
        <span class="series-tile-cta">View episodes ${ICON.arrowRight}</span>
      </span>
    </a>`;
  }

  const readMins = (post) => Math.max(2, Math.ceil(String(post.content || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length / 190));

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg) {
    let el = $("#toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function flashLabel(btn, text) {
    const span = btn.querySelector("span");
    if (!span) return;
    if (!btn.dataset.origLabel) btn.dataset.origLabel = span.textContent;
    span.textContent = text;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => { span.textContent = btn.dataset.origLabel; }, 1800);
  }

  /* ---------------- likes ---------------- */
  const likeState = () => {
    const s = store.get("vox_likes", {});
    return s && typeof s === "object" && !Array.isArray(s) ? s : {};
  };
  const likeCount = (post) => (post.likes || 0) + (likeState()[post.slug] ? 1 : 0);

  function likeButtonHTML(post, extra = "") {
    const liked = !!likeState()[post.slug];
    return `<button class="like-btn ${extra}${liked ? " liked" : ""}" type="button" data-like="${esc(post.slug)}" aria-pressed="${liked}" aria-label="Like this post">
      <span class="like-icon">${liked ? ICON.heartFill : ICON.heart}</span>
      <span class="like-count">${likeCount(post)}</span>
    </button>`;
  }

  function syncLikes(slug) {
    const post = getPost(slug);
    if (!post) return;
    const liked = !!likeState()[slug];
    $$(`[data-like="${slug}"]`).forEach((btn) => {
      btn.classList.toggle("liked", liked);
      btn.setAttribute("aria-pressed", String(liked));
      const c = btn.querySelector(".like-count");
      if (c) c.textContent = likeCount(post);
      const icon = btn.querySelector(".like-icon");
      if (icon) icon.innerHTML = liked ? ICON.heartFill : ICON.heart;
      btn.classList.remove("pop");
      void btn.offsetWidth;
      btn.classList.add("pop");
    });
    $$(`[data-like-count="${slug}"]`).forEach((el) => { el.textContent = likeCount(post); });
  }

  function toggleLike(slug) {
    const state = likeState();
    const liked = !state[slug];
    if (liked) state[slug] = true; else delete state[slug];
    store.set("vox_likes", state);
    if (liked && slug) trackEvent("like", slug);
    syncLikes(slug);
  }

  /* ---------------- analytics events ---------------- */
  const eventSent = {};
  function trackEvent(type, slug, value) {
    if (!slug || !["view", "play", "watch", "like"].includes(type)) return;
    try {
      if (type === "view" || type === "like") {
        const key = type + ":" + slug;
        if (eventSent[key] && Date.now() - eventSent[key] < 3600000) return;
        eventSent[key] = Date.now();
      }
      fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, slug, value: Math.max(0, Math.min(86400, Number(value) || 0)) }),
        keepalive: true,
        cache: "no-store",
      }).catch(() => {});
    } catch (e) { /* analytics must never interrupt browsing */ }
  }
  let playStartedAt = 0, playStartedSlug = "";
  function finishWatch() {
    if (!playStartedSlug || !playStartedAt) return;
    const secs = Math.round((Date.now() - playStartedAt) / 1000);
    const slug = playStartedSlug;
    playStartedAt = 0; playStartedSlug = "";
    if (secs >= 1) trackEvent("watch", slug, Math.min(secs, 14400));
  }

  /* ---------------- watch history + My List ---------------- */
  const HISTORY_KEY = "vox_history";
  const MYLIST_KEY = "vox_mylist";
  function watchHistory() {
    const s = store.get(HISTORY_KEY, {});
    return s && typeof s === "object" && !Array.isArray(s) ? s : {};
  }
  function watchProgress(slug) {
    const e = watchHistory()[slug];
    const r = e ? Number(e.r) || 0 : 0;
    return Math.max(0, Math.min(1, r));
  }
  function recordWatch(slug, ratio) {
    if (!slug) return;
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    const h = watchHistory();
    h[slug] = { r, t: Date.now() };
    store.set(HISTORY_KEY, h);
    $$(`[data-bar="${slug}"]`).forEach((el) => { el.style.width = (r * 100) + "%"; });
  }
  function currentPlayerRatio() {
    const track = document.getElementById("video-track");
    const pct = track ? Number(track.getAttribute("aria-valuenow")) || 0 : 0;
    return Math.max(0, Math.min(1, pct / 100));
  }
  window.addEventListener("vox:play", (e) => {
    const slug = e.detail && e.detail.slug;
    if (!slug) return;
    recordWatch(slug, Math.max(watchProgress(slug), currentPlayerRatio()));
    if (playStartedSlug && playStartedSlug !== slug) finishWatch();
    playStartedAt = Date.now();
    playStartedSlug = slug;
    trackEvent("play", slug);
  });
  window.addEventListener("vox:pause", (e) => {
    const slug = e.detail && e.detail.slug;
    if (!slug) return;
    const ratio = e.detail.ended ? 1 : currentPlayerRatio();
    if (ratio > 0 || e.detail.ended) recordWatch(slug, ratio);
    finishWatch();
  });
  window.addEventListener("pagehide", finishWatch);
  function myList() {
    const s = store.get(MYLIST_KEY, []);
    return Array.isArray(s) ? s.filter((x) => typeof x === "string" && /^[a-z0-9][a-z0-9-]{1,80}$/.test(x)).slice(0, 100) : [];
  }
  function inMyList(slug) { return myList().includes(slug); }
  function toggleMyList(slug) {
    const list = myList();
    const i = list.indexOf(slug);
    if (i >= 0) list.splice(i, 1); else list.unshift(slug);
    store.set(MYLIST_KEY, list.slice(0, 100));
    return list.includes(slug);
  }

  /* ---------------- comments ---------------- */
  const localComments = () => {
    const s = store.get("vox_comments", {});
    return s && typeof s === "object" && !Array.isArray(s) ? s : {};
  };
  let serverCommentsBySlug = {};
  let serverCommentCounts = null;
  function normalizeComment(raw) {
    if (!raw || typeof raw !== "object" || typeof raw.text !== "string") return null;
    const out = {
      id: typeof raw.id === "string" ? raw.id : "",
      slug: typeof raw.slug === "string" ? raw.slug : "",
      name: String(raw.name || "VOX listener").slice(0, 60),
      text: raw.text.slice(0, 600),
      date: typeof raw.date === "string" ? raw.date : (typeof raw.createdAt === "string" ? raw.createdAt : ""),
      owner: !!raw.owner, admin: !!raw.admin, pinned: !!raw.pinned, featured: !!raw.featured,
      server: true,
    };
    const pic = safeMediaUrl(raw.picture);
    if (/^https:\/\//i.test(pic)) out.picture = pic;
    return out;
  }
  async function fetchComments(slug) {
    if (!slug) return [];
    try {
      const res = await fetch("/api/comments?slug=" + encodeURIComponent(slug), { headers: { accept: "application/json" }, cache: "no-store" });
      if (!res || !res.ok) return serverCommentsBySlug[slug] || [];
      const data = await res.json();
      const list = (Array.isArray(data.comments) ? data.comments : []).map(normalizeComment).filter(Boolean);
      serverCommentsBySlug[slug] = list;
      return list;
    } catch (e) { return serverCommentsBySlug[slug] || []; }
  }
  async function fetchCommentCounts() {
    try {
      const res = await fetch("/api/comments?counts=1", { headers: { accept: "application/json" }, cache: "no-store" });
      if (!res || !res.ok) return null;
      const data = await res.json();
      if (data && data.counts && typeof data.counts === "object") {
        serverCommentCounts = {};
        Object.keys(data.counts).forEach((k) => { serverCommentCounts[k] = Number(data.counts[k]) || 0; });
        return serverCommentCounts;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  async function fetchCommunityWall() {
    try {
      const res = await fetch("/api/comments?wall=1", { headers: { accept: "application/json" }, cache: "no-store" });
      if (!res || !res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data.comments)) return null;
      return data.comments.map(normalizeComment).filter(Boolean);
    } catch (e) { return null; }
  }
  async function submitComment(slug, text) {
    const data = await apiRequest("/api/comments", { method: "POST", body: JSON.stringify({ slug, text }) });
    const comment = normalizeComment(data.comment);
    if (!comment) throw new Error("The server could not save your comment.");
    const list = (serverCommentsBySlug[slug] || []).concat(comment);
    serverCommentsBySlug[slug] = list;
    if (serverCommentCounts) serverCommentCounts[slug] = (Number(serverCommentCounts[slug]) || 0) + 1;
    return comment;
  }
  const getComments = (post) => {
    const local = localComments()[post.slug];
    const extra = Array.isArray(local)
      ? local.filter((c) => c && typeof c === "object" && typeof c.name === "string" && typeof c.text === "string")
          .slice(-200)
          .map((c) => {
            const out = {
              name: c.name.slice(0, 60),
              text: c.text.slice(0, 600),
              date: typeof c.date === "string" ? c.date : "",
              local: true,
              owner: !!c.owner,
              admin: !!c.admin,
            };
            const pic = safeMediaUrl(c.picture);
            if (/^https:\/\//i.test(pic)) out.picture = pic;
            return out;
          })
      : [];
    const server = Array.isArray(serverCommentsBySlug[post.slug]) ? serverCommentsBySlug[post.slug] : [];
    const staticList = (post.comments || []).map((c) => ({ ...c, date: c.date || "" }));
    return server.concat(staticList, extra);
  };
  const commentCount = (post) => {
    const local = localComments()[post.slug];
    const localCount = Array.isArray(local) ? local.length : 0;
    let serverCount = 0;
    if (Array.isArray(serverCommentsBySlug[post.slug])) serverCount = serverCommentsBySlug[post.slug].length;
    else if (serverCommentCounts && typeof serverCommentCounts[post.slug] === "number") serverCount = serverCommentCounts[post.slug];
    return (post.comments || []).length + localCount + serverCount;
  };

  /* ---------------- UI builders ---------------- */
  function coverHTML(post, eager = false) {
    if (hasVideo(post) && post.poster) {
      return `<div class="cover ${esc(post.cover || "cover-1")} has-poster"><img class="cover-img" src="${esc(post.poster)}" alt="" width="640" height="360" loading="${eager ? "eager" : "lazy"}"${eager ? ' fetchpriority="high"' : ""} decoding="async" draggable="false"></div>`;
    }
    return `<div class="cover ${esc(post.cover || "cover-1")}"><span class="orb"></span><span class="orb two"></span><span class="glyph">${esc(post.glyph || "")}</span></div>`;
  }

  function creditHTML(post) {
    const c = post && post.credit;
    if (!c) return "";
    const url = safeHref(c.url);
    if (!url) return "";
    const label = c.label || "Preview footage";
    return `${esc(label)}: <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a> via ${esc(c.source)} — ${esc(c.license)}.`;
  }

  function makeVideoEmbed(post) {
    const slug = esc(post.slug);
    if (isYouTube(post)) {
      const c = post.credit || {};
      const playLabel = post.episode
        ? `Play ${episodeShortLabel(post) || "episode"}`
        : (!c.label || c.label === "Official trailer" ? "Play official trailer" : `Play ${c.label}`);
      const badgeLabel = post.episode
        ? "Sinhala Dubbed"
        : (!c.label || c.label === "Official trailer" ? "Official" : c.label);
      return `<figure class="post-video post-video-yt reveal" data-player-box="${slug}">
        <div class="post-video-frame has-facade">
          <button class="post-video-facade" type="button" data-play="${slug}" aria-label="${esc(playLabel)}: ${esc(post.title)}">
            <img src="${esc(post.poster || "")}" alt="" width="640" height="360" loading="eager" fetchpriority="high" decoding="async" draggable="false">
            <span class="post-video-facade-shade" aria-hidden="true"></span>
            <span class="post-video-cta">
              <span class="post-video-play"><span class="play-icon">${ICON.play}</span></span>
              <span class="post-video-cta-text"><strong>${esc(playLabel)}</strong><span>Opens in the cinema player · YouTube</span></span>
            </span>
            <span class="post-video-yt-badge">${ICON.video}<span>${esc(c.source || "YouTube")} · ${esc(badgeLabel)}</span></span>
          </button>
        </div>
        <figcaption class="post-video-foot">
          <span class="post-video-credit">${creditHTML(post)}</span>
          <span class="post-video-spec"><a href="${esc(safeHref(c.url) || "#")}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a> · ${fmtTime(post.duration)}</span>
        </figcaption>
      </figure>`;
    }
    return `<figure class="post-video reveal" data-player-box="${slug}">
      <div class="post-video-frame">
        <video class="post-video-el" id="post-video" controls playsinline preload="metadata" poster="${esc(post.poster || "")}" data-video-slug="${slug}" aria-label="Watch ${esc(post.title)}">
          <source src="${esc(post.video)}" type="video/mp4">
        </video>
      </div>
      <figcaption class="post-video-foot">
        <span class="post-video-credit">${creditHTML(post)}</span>
        <span class="post-video-spec">${fmtTime(post.duration)} · 720p MP4</span>
      </figcaption>
    </figure>`;
  }

  // "NEW" reflects the newest editorial drop, not the back-catalogue episode dates.
  const NEWEST_TS = POSTS.filter((p) => !isEpisode(p)).reduce((m, p) => Math.max(m, Date.parse(p.date || "") || 0), 0);
  const isNewPost = (post) => {
    const t = Date.parse((post && post.date) || "") || 0;
    return NEWEST_TS > 0 && t > 0 && (NEWEST_TS - t) <= 7 * 86400000;
  };

  function makeCard(post, index = 0) {
    const slug = esc(post.slug);
    const hasVid = hasVideo(post);
    const isYT = isYouTube(post);
    return `<article class="card reveal" style="--d:${Math.min(index, 5) * 70}ms">
      <div class="card-media">
        <a class="card-cover-link" href="post.html?slug=${slug}" aria-label="Open ${esc(post.title)}">
          ${coverHTML(post)}
          <span class="tag" data-cat="${esc(post.category)}">${esc(post.category)}</span>
        </a>
        <button class="bm-btn${inMyList(post.slug) ? " active" : ""}" type="button" data-mylist-toggle="${slug}" aria-pressed="${inMyList(post.slug)}" aria-label="Save ${esc(post.title)} to My List" title="My List">${ICON.bookmark}</button>
        ${isNewPost(post) ? '<span class="new-badge">NEW</span>' : ""}
        ${isOwnersPick(post) ? '<span class="pick-badge">Owner’s Pick</span>' : ""}
        ${hasVid
          ? `<button class="play-btn card-play" type="button" data-play="${slug}" aria-label="Play ${esc(post.title)}"><span class="play-icon">${ICON.play}</span></button>
             <span class="media-chip${isYT ? " is-yt" : ""}">${ICON.video}<span>${isYT ? "YouTube · " : "HD · "}${fmtTime(post.duration)}</span></span>
             <div class="card-progress" aria-hidden="true"><div data-bar="${slug}"></div></div>`
          : `<span class="type-badge">${ICON.pen} Booth note</span>`}
      </div>
      <div class="card-body">
        <div class="card-meta"><span>${fmtDate(post.date)}</span><span class="sep"></span><span>${hasVid ? (((post.credit && post.credit.label) ? esc(post.credit.label) + " · " : isYT ? "Official trailer · " : "Video · ")) + fmtTime(post.duration) : readMins(post) + " min read"}</span></div>
        <h3 class="card-title"><a href="post.html?slug=${slug}">${esc(post.title)}</a></h3>
        <p class="card-excerpt">${esc(post.excerpt)}</p>
        <div class="card-foot">
          <div class="card-actions">
            ${likeButtonHTML(post)}
            <a class="comment-link" href="post.html?slug=${slug}#comments-section" aria-label="View comments">${ICON.comment}<span>${commentCount(post)}</span></a>
          </div>
          <a class="read-more" href="post.html?slug=${slug}">${hasVid ? "Watch" : "Read"} ${ICON.arrowRight}</a>
        </div>
      </div>
    </article>`;
  }

  function makeFeatured(post) {
    const slug = esc(post.slug);
    return `<article class="featured-card reveal">
      <div class="featured-cover-wrap">
        <a class="featured-cover-link" href="post.html?slug=${slug}" aria-label="Open ${esc(post.title)}">
          ${coverHTML(post)}
          <span class="tag" data-cat="${esc(post.category)}">${esc(post.category)}</span>
        </a>
        <button class="play-btn play-btn-lg featured-play" type="button" data-play="${slug}" aria-label="Play ${esc(post.title)}"><span class="play-icon">${ICON.play}</span></button>
        <div class="card-progress" aria-hidden="true"><div data-bar="${slug}"></div></div>
      </div>
      <div class="featured-body">
        <span class="featured-label"><span class="dot"></span> Latest drop · ${esc(post.category)}</span>
        <h2><a href="post.html?slug=${slug}">${esc(post.title)}</a></h2>
        <p>${esc(post.excerpt)}</p>
        <div class="meta">
          <span>${fmtDate(post.date)}</span><span class="sep"></span>
          <span>${((post.credit && post.credit.label) ? esc(post.credit.label) + " · " : isYouTube(post) ? "Official trailer · " : "Video · ")}${fmtTime(post.duration)}</span><span class="sep"></span>
          <span><span data-like-count="${slug}">${likeCount(post)}</span> likes</span><span class="sep"></span>
          <span>${commentCount(post)} comments</span>
        </div>
      </div>
    </article>`;
  }

  /* ---------------- scroll reveal ---------------- */
  let revealObserver = null;
  function observeReveals(root = document) {
    const els = $$(".reveal:not(.in)", root);
    if (!els.length) return;
    if (reduceMotion || !("IntersectionObserver" in window)) { els.forEach((el) => el.classList.add("in")); return; }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) { entry.target.classList.add("in"); revealObserver.unobserve(entry.target); }
        });
      }, { threshold: 0.06, rootMargin: "0px 0px -24px 0px" });
    }
    els.forEach((el) => revealObserver.observe(el));
  }

  /* ---------------- counter animation ---------------- */
  function initCounters() {
    const els = $$("[data-count]");
    if (!els.length) return;
    const run = (el) => {
      const target = parseFloat(el.dataset.count) || 0;
      const dec = parseInt(el.dataset.decimals || "0", 10) || 0;
      const suffix = el.dataset.suffix || "";
      if (reduceMotion) { el.textContent = target.toFixed(dec) + suffix; return; }
      const start = performance.now(), dur = 1500;
      const tick = (now) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 4);
        el.textContent = (target * eased).toFixed(dec) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (!("IntersectionObserver" in window)) { els.forEach(run); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } });
    }, { threshold: 0.35 });
    els.forEach((el) => io.observe(el));
  }

  /* ---------------- header / footer / ambient ---------------- */
  function initHeader() {
    const header = $(".site-header");
    const onScroll = () => { if (header) header.classList.toggle("scrolled", window.scrollY > 12); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const pageMap = { home: "home", post: "videos", series: "series", hire: "hire", about: "about", studio: "studio" };
    const active = pageMap[page];
    $$(".nav-links a[data-nav]").forEach((a) => { if (a.dataset.nav === active) { a.classList.add("active"); a.setAttribute("aria-current", "page"); } });

    const toggle = $(".nav-toggle"), links = $("#nav-links");
    if (links && !document.querySelector("[data-random-nav]")) {
      const li = document.createElement("li");
      li.innerHTML = '<a class="nav-icon" href="#" data-random-nav aria-label="Random title" title="Random title">' + ICON.dice + "</a>";
      const spacer = $(".nav-spacer", links);
      if (spacer) links.insertBefore(li, spacer); else links.appendChild(li);
      const randLink = li.querySelector("a");
      if (randLink) randLink.addEventListener("click", (e) => {
        e.preventDefault();
        const pool = feedPosts().filter(hasVideo);
        const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : allPosts()[0];
        if (pick) location.href = "post.html?slug=" + encodeURIComponent(pick.slug);
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key !== "/") return;
      const t = e.target;
      const tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
      const s = $("#post-search");
      e.preventDefault();
      if (s) {
        const browse = $("#browse");
        if (browse) browse.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        setTimeout(() => s.focus({ preventScroll: true }), reduceMotion ? 0 : 450);
      } else {
        location.href = "index.html#browse";
      }
    });
    if (toggle && links) {
      const close = () => { links.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); };
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = links.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(open));
      });
      links.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
      document.addEventListener("click", (e) => { if (links.classList.contains("open") && !e.target.closest(".nav")) close(); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    }
  }

  function initBackToTop() {
    if (document.body.dataset.page === "studio" || document.getElementById("back-to-top")) return;
    const btn = document.createElement("button");
    btn.id = "back-to-top";
    btn.type = "button";
    btn.className = "back-to-top";
    btn.title = "Back to top";
    btn.setAttribute("aria-label", "Back to top");
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    document.body.appendChild(btn);
    const onScroll = () => btn.classList.toggle("show", window.scrollY > 700);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    btn.addEventListener("click", () => {
      try { window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }); }
      catch (e) { try { window.scrollTo(0, 0); } catch (e2) { /* ignore */ } }
    });
  }

  function initFooter() {
    $$("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });
    $$("[data-email]").forEach((el) => {
      if (CFG.email) { el.textContent = CFG.email; if (el.tagName === "A") el.href = "mailto:" + CFG.email; }
    });
    $$("[data-socials]").forEach((el) => {
      el.innerHTML = (CFG.socials || []).map((s) => {
        const href = safeHref(s && s.url);
        if (!href) return "";
        return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.label)}" title="${esc(s.label)}">${SOCIAL_ICON[s.id] || ICON.mail}</a>`;
      }).join("");
    });
  }

  function initAmbient() {
    const el = document.createElement("div");
    el.className = "ambient";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>';
    document.body.prepend(el);
  }

  function initNewsletter() {
    const form = $("#newsletter-form");
    if (!form) return;
    const input = $("#newsletter-email"), note = $("#newsletter-note");
    form.addEventListener("input", () => { input.classList.remove("invalid"); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = input.value.trim();
      const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (!valid) {
        note.textContent = "Please enter a valid email address.";
        note.classList.add("error"); note.classList.remove("success");
        input.classList.add("invalid"); input.focus();
        return;
      }
      const rawList = store.get("vox_newsletter", []);
      const arr = Array.isArray(rawList)
        ? rawList.slice(0, 200).map((entry) => {
            const mail = entry && typeof entry === "object" && typeof entry.email === "string"
              ? entry.email.trim().toLowerCase().slice(0, 254) : "";
            return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)
              ? { email: mail, date: cleanStr(entry.date, 32) } : null;
          }).filter(Boolean)
        : [];
      const already = arr.some((s) => s.email === email.toLowerCase());
      if (!already) {
        arr.push({ email: email.toLowerCase(), date: new Date().toISOString() });
        store.set("vox_newsletter", arr.slice(-200));
      }
      note.textContent = already ? "You're already on the list — nice!" : "You're in! New drops, bloopers and booth notes are on the way.";
      note.classList.remove("error"); note.classList.add("success");
      input.classList.remove("invalid"); input.value = "";
      toast(already ? "You're already subscribed." : "Subscribed — welcome aboard!");
    });
  }

  /* ---------------- global clicks ---------------- */
  function initGlobalClicks() {
    document.addEventListener("click", (e) => {
      const likeBtn = e.target.closest("[data-like]");
      if (likeBtn) { e.preventDefault(); toggleLike(likeBtn.dataset.like); return; }

      const bmBtn = e.target.closest("[data-mylist-toggle]");
      if (bmBtn) {
        e.preventDefault(); e.stopPropagation();
        const slug = bmBtn.dataset.mylistToggle;
        const on = toggleMyList(slug);
        $$(`[data-mylist-toggle="${slug}"]`).forEach((b) => {
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", String(on));
        });
        const postBtn = document.querySelector(`[data-mylist-slug="${slug}"]`);
        if (postBtn) {
          postBtn.classList.toggle("active", on);
          postBtn.setAttribute("aria-pressed", String(on));
          const sp = postBtn.querySelector("span");
          if (sp) sp.textContent = on ? "In My List" : "My List";
        }
        toast(on ? "Added to My List." : "Removed from My List.");
        return;
      }

      const copyLink = e.target.closest("[data-copy-link]");
      if (copyLink) {
        e.preventDefault();
        const url = copyLink.dataset.copyValue || location.href;
        copyText(url).then((ok) => {
          if (ok) {
            toast("Link copied to clipboard.");
            const span = copyLink.querySelector("span");
            if (span) { if (!copyLink.dataset.origLabel) copyLink.dataset.origLabel = span.textContent; span.textContent = "Copied!"; clearTimeout(copyLink._t); copyLink._t = setTimeout(() => { span.textContent = copyLink.dataset.origLabel; }, 1800); }
          } else toast("Couldn't copy automatically — long-press the address bar instead.");
        });
        return;
      }

      const copyEmail = e.target.closest("[data-copy-email]");
      if (copyEmail) {
        e.preventDefault();
        copyText(CFG.email || "").then((ok) => {
          if (ok) { toast("Email address copied."); flashLabel(copyEmail, "Copied!"); }
          else toast("Couldn't copy automatically.");
        });
      }
    });
  }

  /* ---------------- expose ---------------- */
  window.VoxApp = {
    POSTS, CFG, $, $$, page, reduceMotion, store, ICON, SOCIAL_ICON,
    esc, fmtDate, fmtTime, timeAgo, initials, getPost, sortedPosts, readMins,
    hasVideo, isYouTube, toast, copyText, likeState, likeCount, likeButtonHTML, toggleLike, syncLikes,
    localComments, getComments, commentCount,
    watchHistory, recordWatch, watchProgress, myList, toggleMyList, inMyList,
    coverHTML, creditHTML, makeVideoEmbed, makeCard, makeFeatured,
    observeReveals, initCounters,
    ownerName: OWNER_NAME, isOwner, hasStudioAccess, isSiteOwner, siteRole: () => currentSiteRole, ownerLogout, isOwnerViaGoogle,
    googleConfigured, googleClientId, currentUser, currentCommenter, localSignIn,
    handleGoogleCredential, signOutUser, openSignIn, mountGoogleButton,
    sanitizeHTML, safeMediaUrl, safeHref,
    customPosts, allPosts, addCustomPost, deleteCustomPost, loadSharedPosts, apiRequest, refreshSiteRole,
    publishSitePost, updateSitePost, deleteSitePost, restoreSitePost, purgeSitePost, listStudioPosts,
    listSiteAdmins, appointSiteAdmin, updateSiteAdmin, removeSiteAdmin,
    getAnalytics, listActivity, listAllComments, moderateComment, deleteComment, restoreBackup,
    loadSiteSettings, loadFullSettings, saveSettings, getSiteSettings, isOwnersPick,
    hasPermission, canModerate, canCurate, isSiteSuspended, googleCredentialAvailable,
    listMedia, initMediaUpload, uploadMediaChunk, completeMediaUpload, uploadMediaPoster, deleteMedia,
    trackEvent, fetchComments, fetchCommentCounts, fetchCommunityWall, submitComment,
    seriesName, seriesPosts, allSeries, isEpisode, feedPosts, seriesBySlug, seriesForPost,
    seriesCatalog: () => SERIES_CATALOG, seriesHubURL, seriesWatchInfo, seriesTileHTML,
    nextEpisode, prevEpisode, episodeShortLabel,
    absoluteSiteURL, staticPostPath, staticSeriesPath, canonicalPostPath, canonicalSeriesPath,
    buildPostJsonLd, buildSeriesJsonLd, buildSeriesDirectoryJsonLd,
    setSEO, postSEO, seriesHubSEO, seriesDirectorySEO,
  };

  document.addEventListener("DOMContentLoaded", () => {
    restoreGoogleCredential();
    initAmbient();
    initHeader();
    initBaseHashLinks();
    initBackToTop();
    initFooter();
    initCounters();
    initNewsletter();
    initGlobalClicks();
    observeReveals(document);
    loadSiteSettings().then(applyAnnouncementBar);
  });
})();
