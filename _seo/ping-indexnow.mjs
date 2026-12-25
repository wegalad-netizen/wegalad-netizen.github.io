#!/usr/bin/env node
/* ============================================================
   VOX — submit the generated sitemap to IndexNow (Bing, Yandex,
   Seznam, Naver, Yep and other participating engines).

   The key file lives at the site root as <key>.txt so search
   engines can verify ownership of the host. Run this after the
   generated site has been deployed and sitemap.xml is live:

     node _seo/ping-indexnow.mjs
     VOX_SITE_ORIGIN=https://voxwebsite.pages.dev node _seo/ping-indexnow.mjs
     node _seo/ping-indexnow.mjs --dry-run

   Google does not use IndexNow; submit sitemap.xml in Google
   Search Console as described in README.md.
   ============================================================ */
import fs from "node:fs";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), "..");
const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : "";
};
const ORIGIN = (argValue("--origin") || process.env.VOX_SITE_ORIGIN || "https://wegalad-netizen.github.io").replace(/\/+$/, "");
const ENDPOINT = argValue("--endpoint") || "https://api.indexnow.org/indexnow";
const DRY_RUN = process.argv.includes("--dry-run");
const MAX_URLS = 10000;

function findKey() {
  const explicit = argValue("--key");
  if (explicit) {
    if (!/^[A-Za-z0-9-]{8,128}$/.test(explicit)) throw new Error("Invalid IndexNow key format.");
    return explicit;
  }
  const candidates = fs.readdirSync(ROOT)
    .filter((name) => /^[a-z0-9-]{8,128}\.txt$/i.test(name) && name.toLowerCase() !== "robots.txt")
    .filter((name) => {
      const key = name.replace(/\.txt$/i, "");
      try { return fs.readFileSync(nodePath.join(ROOT, name), "utf8").trim() === key; } catch (e) { return false; }
    });
  if (candidates.length !== 1) {
    throw new Error("Expected exactly one root <key>.txt IndexNow key file, found " + candidates.length);
  }
  return candidates[0].replace(/\.txt$/i, "");
}

function sitemapUrls() {
  const xml = fs.readFileSync(nodePath.join(ROOT, "sitemap.xml"), "utf8");
  const origin = new URL(ORIGIN).origin;
  const urls = [];
  const seen = new Set();
  const re = /<loc>([\s\S]*?)<\/loc>/g;
  let m;
  while ((m = re.exec(xml))) {
    const raw = m[1].trim().replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    let parsed;
    try { parsed = new URL(raw); } catch (e) { continue; }
    if (parsed.origin !== origin) continue;
    const href = parsed.href;
    if (!seen.has(href)) { seen.add(href); urls.push(href); }
  }
  return urls;
}

async function main() {
  const key = findKey();
  const allUrls = sitemapUrls();
  if (!allUrls.length) throw new Error("No sitemap URLs matched " + ORIGIN + ". Build with VOX_SITE_ORIGIN set to this origin.");
  const urls = allUrls.slice(0, MAX_URLS);
  const keyLocation = ORIGIN + "/" + key + ".txt";
  const payload = { host: new URL(ORIGIN).host, key, keyLocation, urlList: urls };
  if (DRY_RUN) {
    console.log("IndexNow dry run:", keyLocation, urls.length, "URLs");
    console.log(urls.slice(0, 5).join("\n") + (urls.length > 5 ? "\n…" : ""));
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8", "user-agent": "VOX-Website-IndexNow/1.0" },
    body: JSON.stringify(payload),
  });
  const reply = (await res.text().catch(() => "")).slice(0, 500);
  console.log("IndexNow:", res.status, res.statusText, "-", urls.length, "URLs submitted for", payload.host, reply ? "(" + reply + ")" : "");
  if (res.status !== 200 && res.status !== 202) process.exitCode = 1;
}

main().catch((err) => {
  console.error("IndexNow submission failed:", err && err.message ? err.message : err);
  process.exitCode = 1;
});
