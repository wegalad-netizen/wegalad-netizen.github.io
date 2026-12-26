#!/usr/bin/env node
/* ============================================================
   VOX — static SEO builder.

   Generates crawlable pages from the same content files the site
   uses in the browser (js/posts.js + js/series-data.js):

     /watch/<slug>/   video posts and Sinhala-dubbed episodes
     /notes/<slug>/   text-only booth notes
     /shows/<slug>/   full series hubs
     /sitemap.xml     all built-in pages (robots.txt points here)
     /robots.txt      crawl rules + sitemap location
     /404.html        branded not-found page

   It also fills the static fallback blocks in index.html and
   series.html so crawlers see real headings and links before any
   JavaScript runs. On page load the existing JS replaces those
   blocks with the interactive UI.

   Usage:
     node _seo/build.mjs
     VOX_SITE_ORIGIN=https://voxwebsite.pages.dev node _seo/build.mjs

   The default origin is the live GitHub Pages site. Re-run this
   script after editing js/posts.js, js/series-data.js or the
   card/series data shape in js/core.js.
   ============================================================ */
import fs from "node:fs";
import nodePath from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = (process.env.VOX_SITE_ORIGIN || "https://wegalad-netizen.github.io").replace(/\/+$/, "");
const SITE_BRAND = "VOX Voice-Over Team";
const DEFAULT_OG_IMAGE = "/video/neon-horizons.jpg";
const INDEX_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
const LASTMOD = new Date().toISOString().slice(0, 10);

/* ---------------- small helpers ---------------- */
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const xml = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const abs = (p) => (/^https?:\/\//i.test(String(p || "")) ? String(p) : ORIGIN + (String(p || "/").startsWith("/") ? String(p || "/") : "/" + String(p || "")));
const safeJSON = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c");

function fmtDate(iso) {
  if (!iso) return "";
  const d = iso.length === 10 ? new Date(iso + "T12:00:00Z") : new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
function fmtLong(sec) {
  const total = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  if (h <= 0) return m + "m";
  return h + "h" + (m ? " " + m + "m" : "");
}
function isoDuration(sec) {
  let total = Math.max(0, Math.round(Number(sec) || 0));
  if (!total) return "";
  const h = Math.floor(total / 3600); total -= h * 3600;
  const m = Math.floor(total / 60); const s = total - m * 60;
  return "PT" + (h ? h + "H" : "") + (m ? m + "M" : "") + (s || (!h && !m) ? s + "S" : "");
}
function readMins(post) {
  return Math.max(2, Math.ceil(String(post.content || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length / 190));
}
function replaceBlock(html, name, content, indent = "") {
  const re = new RegExp(`<!-- seo:${name}:start -->[\\s\\S]*?<!-- seo:${name}:end -->`);
  const m = html.match(re);
  if (!m) throw new Error(`Missing SEO marker block: ${name}`);
  const body = indent ? String(content).split("\n").map((line) => (line ? indent + line : line)).join("\n") : String(content);
  return html.replace(m[0], () => `<!-- seo:${name}:start -->\n${body}\n<!-- seo:${name}:end -->`);
}

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11"/></svg>',
  arrowRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  arrowLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/></svg>',
};

/* ---------------- load content from js/posts.js + js/series-data.js ---------------- */
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(nodePath.join(ROOT, "js/posts.js"), "utf8"), sandbox, { filename: "js/posts.js" });
vm.runInContext(fs.readFileSync(nodePath.join(ROOT, "js/series-data.js"), "utf8"), sandbox, { filename: "js/series-data.js" });
const BASE_POSTS = JSON.parse(JSON.stringify(sandbox.window.POSTS || []));
const SERIES_SOURCE = JSON.parse(JSON.stringify(sandbox.window.VOX_SERIES || []));

const hasVideo = (post) => !!(post && (post.video || post.youtube));
const isYouTube = (post) => !!(post && post.youtube);
const isEpisode = (post) => !!(post && post.episode);
const staticPostPath = (post) => (hasVideo(post) ? "/watch/" : "/notes/") + encodeURIComponent(String(post.slug || "")) + "/";
const seriesPath = (seriesOrSlug) => "/shows/" + encodeURIComponent(typeof seriesOrSlug === "string" ? seriesOrSlug : (seriesOrSlug && seriesOrSlug.slug) || "") + "/";

/* ---------------- expand series exactly like js/core.js ---------------- */
function seriesSlugify(value) {
  const s = String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
  return s || "series";
}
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
  const hub = `/shows/${encodeURIComponent(s.slug)}/`;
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

const SERIES_CATALOG = [];
const EPISODE_POSTS = [];
{
  const usedSlugs = new Set(BASE_POSTS.map((p) => p.slug));
  SERIES_SOURCE.forEach((raw, si) => {
    if (!raw || typeof raw !== "object") return;
    const name = String(raw.name || "").trim();
    if (!name) return;
    const slug = /^[a-z0-9][a-z0-9-]{1,60}$/.test(String(raw.slug || "")) ? String(raw.slug) : seriesSlugify(name);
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
        category: "K-Drama", series: name, seriesSlug: slug, epLabel: label, epOrder: num, epNumber: num,
        season: Number(e.season) || 0, episode: true, type: "video", date, added, video: null, youtube: yt, poster, duration: dur,
        credit: { label: "Sinhala Dubbed", title: `${name} — ${label}`, source: channel, url: `https://www.youtube.com/watch?v=${yt}`, license: "Embedded from YouTube" },
        cover: `cover-${(i % 6) + 1}`, glyph, likes: isLegacy ? Math.max(0, Number(legacy.likes) || 0) : 0,
        comments: seedComments, content: "", sourceViews: Number(e.views) || 0,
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
}
const ALL_POSTS = BASE_POSTS.concat(EPISODE_POSTS);
const sortedPosts = () => ALL_POSTS.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
const feedPosts = () => sortedPosts().filter((p) => !isEpisode(p));
const seriesBySlug = (slug) => SERIES_CATALOG.find((s) => s.slug === slug) || null;
function seriesPosts(post) {
  const name = post && post.series ? String(post.series) : "";
  if (!name) return [];
  if (post.seriesSlug) {
    const catalog = seriesBySlug(post.seriesSlug);
    if (catalog) return catalog.episodes.slice().sort((a, b) => ((Number(a.epOrder) || 0) - (Number(b.epOrder) || 0)) || String(a.date).localeCompare(String(b.date)));
  }
  return ALL_POSTS
    .filter((p) => p.series && String(p.series) === name)
    .sort((a, b) => ((Number(a.epOrder) || 0) - (Number(b.epOrder) || 0)) || String(a.date).localeCompare(String(b.date)));
}
function allSeries() {
  const catalog = SERIES_CATALOG.map((s) => ({
    name: s.name, slug: s.slug, kind: "full", episodes: s.episodes, latest: s.added, added: s.added,
    poster: s.poster, altName: s.altName, channel: s.channel, format: s.format, year: s.year,
    totalDuration: s.totalDuration, order: s.order, hubUrl: seriesPath(s.slug),
  }));
  const catalogNames = new Set(SERIES_CATALOG.map((s) => s.name));
  const byName = new Map();
  feedPosts().forEach((p) => {
    const name = p.series ? String(p.series) : "";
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
      hubUrl: staticPostPath(sorted[0]),
    };
  }).sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
  return catalog.concat(collections);
}

/* Sanity checks keep the generated site aligned with runtime data. */
const DATA = { posts: ALL_POSTS.length, feed: feedPosts().length, series: SERIES_CATALOG.length, episodes: EPISODE_POSTS.length, slugs: new Set(ALL_POSTS.map((p) => p.slug)).size };
if (DATA.posts !== 173 || DATA.feed !== 15 || DATA.series !== 13 || DATA.episodes !== 158 || DATA.slugs !== ALL_POSTS.length) {
  throw new Error("Unexpected VOX dataset shape: " + JSON.stringify(DATA));
}

/* ---------------- structured data (mirrors js/core.js) ---------------- */
function breadcrumbJSON(items) {
  const last = items && items.length ? items[items.length - 1] : null;
  return {
    "@type": "BreadcrumbList",
    "@id": abs((last && last.path) || "/") + "#breadcrumb",
    itemListElement: (items || []).map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: abs(it.path) })),
  };
}
function orgRef() {
  return {
    "@type": "Organization", "@id": abs("/#organization"), name: SITE_BRAND, url: abs("/"),
    logo: { "@type": "ImageObject", url: abs("/assets/icon-512.png") },
    sameAs: [
      "https://youtube.com/@VoxProductionsSL",
      "https://www.tiktok.com/@vox.productions.sl",
      "https://discord.gg/xDZDMrmg6",
    ],
  };
}
function videoObject(post, canonicalURL) {
  const image = abs(post.poster || DEFAULT_OG_IMAGE);
  const obj = {
    "@type": "VideoObject", "@id": canonicalURL + "#video", name: post.title, description: post.excerpt,
    thumbnailUrl: [image], uploadDate: post.date || undefined, duration: isoDuration(post.duration) || undefined,
    url: canonicalURL, publisher: { "@id": abs("/#organization") },
  };
  if (post.youtube) obj.embedUrl = "https://www.youtube-nocookie.com/embed/" + post.youtube;
  else if (post.video) obj.contentUrl = abs(post.video);
  Object.keys(obj).forEach((k) => { if (obj[k] === undefined) delete obj[k]; });
  return obj;
}
function buildPostJsonLd(post, canonicalPath) {
  const canonical = abs(canonicalPath || staticPostPath(post));
  const graph = [];
  if (isEpisode(post)) {
    const series = (post.seriesSlug && seriesBySlug(post.seriesSlug)) || null;
    const seriesURL = series ? abs(seriesPath(series)) : abs("/series");
    graph.push({ "@type": "TVSeries", "@id": seriesURL + "#series", name: series ? series.name : (post.series || SITE_BRAND), url: seriesURL });
    const ep = {
      "@type": "TVEpisode", "@id": canonical + "#episode", name: post.title, description: post.excerpt, url: canonical,
      image: abs(post.poster || DEFAULT_OG_IMAGE), episodeNumber: Number(post.epNumber) || Number(post.epOrder) || undefined,
      partOfSeries: { "@id": seriesURL + "#series" }, datePublished: post.date || undefined,
      duration: isoDuration(post.duration) || undefined, video: videoObject(post, canonical),
    };
    Object.keys(ep).forEach((k) => { if (ep[k] === undefined) delete ep[k]; });
    graph.push(ep);
    graph.push(breadcrumbJSON([
      { name: "Home", path: "/" },
      { name: "Series", path: "/series" },
      ...(series ? [{ name: series.name, path: seriesPath(series) }] : []),
      { name: post.title, path: canonicalPath || staticPostPath(post) },
    ]));
  } else if (hasVideo(post)) {
    graph.push(videoObject(post, canonical));
    graph.push(breadcrumbJSON([
      { name: "Home", path: "/" },
      { name: "Videos", path: "/#videos" },
      { name: post.title, path: canonicalPath || staticPostPath(post) },
    ]));
  } else {
    graph.push({
      "@type": "Article", "@id": canonical + "#article", headline: post.title, description: post.excerpt, url: canonical,
      image: abs(post.poster || DEFAULT_OG_IMAGE), datePublished: post.date || undefined, dateModified: post.date || undefined,
      author: { "@type": "Organization", name: SITE_BRAND, url: abs("/about") }, publisher: orgRef(), mainEntityOfPage: canonical,
    });
    graph.push(breadcrumbJSON([
      { name: "Home", path: "/" },
      { name: "Booth notes", path: "/#videos" },
      { name: post.title, path: canonicalPath || staticPostPath(post) },
    ]));
  }
  return { "@context": "https://schema.org", "@graph": graph };
}
function buildSeriesJsonLd(series, canonicalPath) {
  const p = canonicalPath || seriesPath(series);
  const canonical = abs(p);
  const eps = (series && series.episodes) || [];
  const obj = {
    "@type": "TVSeries", "@id": canonical + "#series", name: series.name,
    alternateName: series.altName || undefined,
    description: series.blurb || ("Complete Sinhala-dubbed episodes of " + series.name + " on VOX."),
    url: canonical, image: abs(series.poster || DEFAULT_OG_IMAGE), numberOfEpisodes: eps.length || undefined,
    inLanguage: ["en", "si"], genre: series.format || "Korean drama", publisher: { "@id": abs("/#organization") },
    episode: eps.map((ep) => {
      const item = {
        "@type": "TVEpisode", name: ep.title, url: abs(staticPostPath(ep)), image: abs(ep.poster || DEFAULT_OG_IMAGE),
        episodeNumber: Number(ep.epNumber) || Number(ep.epOrder) || undefined, datePublished: ep.date || undefined,
        duration: isoDuration(ep.duration) || undefined,
      };
      Object.keys(item).forEach((k) => { if (item[k] === undefined) delete item[k]; });
      return item;
    }),
  };
  Object.keys(obj).forEach((k) => { if (obj[k] === undefined) delete obj[k]; });
  return {
    "@context": "https://schema.org",
    "@graph": [obj, breadcrumbJSON([{ name: "Home", path: "/" }, { name: "Series", path: "/series" }, { name: series.name, path: p }])],
  };
}
function buildSeriesDirectoryJsonLd(seriesList, canonicalPath = "/series") {
  const canonical = abs(canonicalPath);
  const items = (seriesList || []).map((s, i) => {
    const p = s.kind === "full" && s.slug ? seriesPath(s.slug) : (s.episodes && s.episodes[0] ? staticPostPath(s.episodes[0]) : "/series");
    return { "@type": "ListItem", position: i + 1, name: s.name, url: abs(p) };
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage", "@id": canonical + "#webpage", name: "Sinhala-Dubbed Korean Dramas — Series & Full Episodes",
        url: canonical, description: "Browse complete Sinhala-dubbed Korean drama series with full episode guides and trailer collections on VOX.",
        isPartOf: { "@id": abs("/#website") }, mainEntity: { "@type": "ItemList", numberOfItems: items.length, itemListElement: items },
      },
      breadcrumbJSON([{ name: "Home", path: "/" }, { name: "Series", path: canonicalPath }]),
    ],
  };
}

/* ---------------- shared head block ---------------- */
function seoHead({ title, description, canonical, image, imageAlt, type = "website", robots = INDEX_ROBOTS, jsonLd = null, keywords = "" }) {
  const img = abs(image || DEFAULT_OG_IMAGE);
  const url = canonical ? abs(canonical) : "";
  const lines = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
  ];
  if (keywords) lines.push(`<meta name="keywords" content="${esc(keywords)}">`);
  lines.push(`<meta name="robots" content="${esc(robots)}">`);
  if (url) lines.push(`<link rel="canonical" href="${esc(url)}">`);
  lines.push(
    `<meta property="og:site_name" content="Vox Website — VOX Voice-Over Team">`,
    `<meta property="og:locale" content="en_US">`,
    `<meta property="og:type" content="${esc(type)}">`
  );
  if (url) lines.push(`<meta property="og:url" content="${esc(url)}">`);
  lines.push(
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    `<meta property="og:image:alt" content="${esc(imageAlt || title)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`
  );
  if (jsonLd) lines.push(`<script type="application/ld+json" id="vox-seo-jsonld">\n${safeJSON(jsonLd)}\n</script>`);
  return lines.join("\n");
}

function postSEO(post) {
  const p = staticPostPath(post);
  return {
    title: post.title + " — " + SITE_BRAND,
    description: post.excerpt,
    canonical: p,
    image: post.poster || DEFAULT_OG_IMAGE,
    imageAlt: post.title + " — VOX",
    type: hasVideo(post) ? "video.other" : "article",
    robots: INDEX_ROBOTS,
    jsonLd: buildPostJsonLd(post, p),
  };
}
function seriesHubSEO(series) {
  const p = seriesPath(series);
  const eps = series.episodes || [];
  return {
    title: series.name + " — Series & full episodes — VOX",
    description: `${series.name}: ${eps.length} complete Sinhala-dubbed episodes with episode guide and watch progress on VOX. ${series.blurb || ""}`.trim(),
    canonical: p,
    image: series.poster || DEFAULT_OG_IMAGE,
    imageAlt: series.name + " — Sinhala-dubbed series on VOX",
    type: "website",
    robots: INDEX_ROBOTS,
    jsonLd: buildSeriesJsonLd(series, p),
  };
}
function seriesDirectorySEO() {
  const all = allSeries();
  const episodeCount = SERIES_CATALOG.reduce((n, s) => n + s.episodeCount, 0);
  return {
    title: "Sinhala-Dubbed Korean Dramas — Series & Full Episodes | " + SITE_BRAND,
    description: `Browse ${SERIES_CATALOG.length} complete Sinhala-dubbed Korean drama series (${episodeCount} full episodes) and trailer collections on VOX — episode guides, watch progress and full episodes.`,
    canonical: "/series",
    image: (SERIES_CATALOG[0] && SERIES_CATALOG[0].poster) || DEFAULT_OG_IMAGE,
    imageAlt: "Sinhala-dubbed Korean drama series on VOX",
    type: "website",
    robots: INDEX_ROBOTS,
    jsonLd: buildSeriesDirectoryJsonLd(all, "/series"),
  };
}

/* ---------------- static markup helpers ---------------- */
function coverHTML(post, eager = false) {
  if (hasVideo(post) && post.poster) {
    return `<div class="cover ${esc(post.cover || "cover-1")} has-poster"><img class="cover-img" src="${esc(post.poster)}" alt="" width="640" height="360" loading="${eager ? "eager" : "lazy"}"${eager ? ' fetchpriority="high"' : ""} decoding="async" draggable="false"></div>`;
  }
  return `<div class="cover ${esc(post.cover || "cover-1")}"><span class="orb"></span><span class="orb two"></span><span class="glyph">${esc(post.glyph || "")}</span></div>`;
}
function creditHTML(post) {
  const c = post && post.credit;
  if (!c || !/^https?:\/\//i.test(String(c.url || ""))) return "";
  return `${esc(c.label || "Preview footage")}: <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a> via ${esc(c.source)} — ${esc(c.license)}.`;
}
function postMetaLine(post) {
  if (isEpisode(post)) return `Sinhala Dubbed · ${esc(post.epLabel || "Episode")} · ${fmtTime(post.duration)}`;
  if (hasVideo(post)) {
    const kind = (post.credit && post.credit.label) ? esc(post.credit.label) + " · " : (isYouTube(post) ? "Official trailer · " : "Video clip · ");
    return kind + fmtTime(post.duration);
  }
  return readMins(post) + " min read";
}
function staticCard(post) {
  const href = staticPostPath(post);
  const meta = postMetaLine(post);
  return `<article class="card">
      <div class="card-media">
        <a class="card-cover-link" href="${href}" aria-label="Open ${esc(post.title)}">
          ${coverHTML(post)}
          <span class="tag" data-cat="${esc(post.category)}">${esc(post.category)}</span>
        </a>
      </div>
      <div class="card-body">
        <div class="card-meta"><span>${esc(fmtDate(post.date))}</span><span class="sep"></span><span>${meta}</span></div>
        <h3 class="card-title"><a href="${href}">${esc(post.title)}</a></h3>
        <p class="card-excerpt">${esc(post.excerpt)}</p>
      </div>
    </article>`;
}
function staticSeriesTile(s) {
  if (s.kind === "collection") {
    const first = s.episodes[0] || {};
    const count = s.episodes.length;
    const labels = [...new Set(s.episodes.map((e) => (e.credit && e.credit.label) || e.epLabel || "Video"))];
    const href = staticPostPath(first);
    return `<a class="series-tile is-collection" href="${href}" aria-label="Open ${esc(s.name)} trailer collection">
      <span class="series-tile-media">${first.poster ? `<img src="${esc(first.poster)}" alt="" loading="lazy" decoding="async" width="640" height="360">` : `<span class="series-tile-glyph" aria-hidden="true">${esc(first.glyph || "V")}</span>`}<span class="series-tile-count">${count} ${count === 1 ? "video" : "videos"}</span></span>
      <span class="series-tile-body">
        <strong>${esc(s.name)}</strong>
        <small>Trailers &amp; clips · ${esc(labels.join(" + "))}</small>
        <span class="series-tile-cta">Open collection ${ICON.arrowRight}</span>
      </span>
    </a>`;
  }
  const eps = s.episodes || [];
  const metaBits = [s.channel, s.format || "Korean drama", s.year || ""].filter(Boolean);
  const state = "Start " + ((eps[0] && eps[0].epLabel) || "Episode 1");
  return `<a class="series-tile is-full" href="${seriesPath(s.slug)}" aria-label="Open ${esc(s.name)} episode guide">
      <span class="series-tile-media">
        ${s.poster ? `<img src="${esc(s.poster)}" alt="" loading="lazy" decoding="async" width="640" height="360">` : `<span class="series-tile-glyph" aria-hidden="true">${esc((eps[0] && eps[0].glyph) || "V")}</span>`}
        <span class="series-tile-count">${eps.length} ${eps.length === 1 ? "episode" : "episodes"}</span>
        <span class="series-tile-dub">Sinhala Dubbed</span>
      </span>
      <span class="series-tile-body">
        <strong>${esc(s.name)}</strong>
        <small>${esc(metaBits.join(" · "))}</small>
        <span class="series-tile-state">${esc(state)}</span>
        <span class="series-tile-cta">View episodes ${ICON.arrowRight}</span>
      </span>
    </a>`;
}
function staticVideoEmbed(post) {
  const slug = esc(post.slug);
  if (isYouTube(post)) {
    const c = post.credit || {};
    const ytURL = /^https:\/\//i.test(String(c.url || "")) ? c.url : "https://www.youtube.com/watch?v=" + post.youtube;
    const playLabel = post.episode
      ? `Play ${post.epLabel || "episode"}`
      : (!c.label || c.label === "Official trailer" ? "Play official trailer" : `Play ${c.label}`);
    const badgeLabel = post.episode ? "Sinhala Dubbed" : (!c.label || c.label === "Official trailer" ? "Official" : c.label);
    return `<figure class="post-video post-video-yt" data-player-box="${slug}">
        <div class="post-video-frame has-facade">
          <a class="post-video-facade" href="${esc(ytURL)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(playLabel)}: ${esc(post.title)} — opens on YouTube">
            <img src="${esc(post.poster || "")}" alt="" width="640" height="360" loading="eager" fetchpriority="high" decoding="async" draggable="false">
            <span class="post-video-facade-shade" aria-hidden="true"></span>
            <span class="post-video-cta">
              <span class="post-video-play"><span class="play-icon">${ICON.play}</span></span>
              <span class="post-video-cta-text"><strong>${esc(playLabel)}</strong><span>Watch this video on YouTube</span></span>
            </span>
            <span class="post-video-yt-badge">${ICON.video}<span>${esc(c.source || "YouTube")} · ${esc(badgeLabel)}</span></span>
          </a>
        </div>
        <figcaption class="post-video-foot">
          <span class="post-video-credit">${creditHTML(post)}</span>
          <span class="post-video-spec"><a href="${esc(ytURL)}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a> · ${fmtTime(post.duration)}</span>
        </figcaption>
      </figure>`;
  }
  return `<figure class="post-video" data-player-box="${slug}">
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

function withHeadingIds(content) {
  let n = 0;
  return String(content || "").replace(/<h2(\s[^>]*)?>/gi, (m, attrs = "") => {
    n += 1;
    if (/\bid=/i.test(attrs)) return m;
    return `<h2${attrs} id="section-${n}">`;
  });
}

/* ---------------- static post page content ---------------- */
function postHeadHTML(post) {
  const series = isEpisode(post) ? seriesBySlug(post.seriesSlug) : null;
  const comments = (post.comments || []).length;
  let rail = "";
  if (series) {
    const eps = seriesPosts(post);
    const idx = eps.findIndex((p) => p.slug === post.slug);
    const prev = idx > 0 ? eps[idx - 1] : null;
    const next = idx >= 0 ? (eps[idx + 1] || null) : null;
    const label = post.epLabel || "Episode";
    rail = `<div class="series-rail" aria-label="Series navigation">
        <a class="series-rail-main" href="${seriesPath(series)}">
          <span class="series-rail-poster"><img src="${esc(series.poster)}" alt="" width="640" height="360" loading="eager" decoding="async"></span>
          <span class="series-rail-copy">
            <span class="series-rail-kicker">Korean drama · Sinhala dubbed</span>
            <strong class="series-rail-name">${esc(series.name)}</strong>
            <span class="series-rail-sub">${esc(label)} <span class="sep"></span> Episode ${idx + 1} of ${eps.length}</span>
          </span>
        </a>
        <div class="series-rail-actions">
          ${prev ? `<a class="btn btn-ghost btn-sm" href="${staticPostPath(prev)}" aria-label="Previous episode: ${esc(prev.epLabel || prev.title)}">${ICON.arrowLeft}<span>Prev episode</span></a>` : ""}
          ${next ? `<a class="btn btn-ghost btn-sm" href="${staticPostPath(next)}" aria-label="Next episode: ${esc(next.epLabel || next.title)}"><span>Next episode</span>${ICON.arrowRight}</a>` : ""}
          <a class="btn btn-primary btn-sm" href="${seriesPath(series)}"><span>All episodes</span>${ICON.arrowRight}</a>
        </div>
      </div>`;
  }
  return `<span class="tag tag-static" data-cat="${esc(post.category)}">${esc(post.category)}</span>
          <h1 class="post-title">${esc(post.title)}</h1>
          <p class="post-excerpt">${esc(post.excerpt)}</p>
          <div class="post-meta">
            <span class="author-chip"><span class="mini-avatar">VOX</span> VOX</span>
            <span class="sep"></span><span>${esc(fmtDate(post.date))}</span>
            <span class="sep"></span><span>${postMetaLine(post)}</span>
            <span class="sep"></span><span id="meta-comments">${comments} ${comments === 1 ? "comment" : "comments"}</span>
          </div>${rail}`;
}
function postSidebarHTML(post, content) {
  const p = staticPostPath(post);
  const headings = [];
  String(content || "").replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (m, inner) => {
    headings.push(String(inner).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
    return m;
  });
  const shareURL = abs(p);
  const shareText = encodeURIComponent(post.title);
  return `${headings.length ? `<nav class="side-card" aria-label="On this page">
          <h3>On this page</h3>
          <ul class="toc">
            ${headings.map((h, i) => `<li><a href="${p}#section-${i + 1}">${esc(h)}</a></li>`).join("\n            ")}
          </ul>
        </nav>` : ""}
        <div class="side-card">
          <h3>Share this</h3>
          <div class="share-row">
            <a class="share-btn" href="https://wa.me/?text=${encodeURIComponent(post.title + " — " + shareURL)}" target="_blank" rel="noopener noreferrer"><span>WhatsApp</span></a>
            <a class="share-btn" href="https://twitter.com/intent/tweet?text=${shareText}&amp;url=${encodeURIComponent(shareURL)}" target="_blank" rel="noopener noreferrer"><span>Post</span></a>
          </div>
        </div>
        <div class="side-card side-cta">
          <h3>Need a voice like this?</h3>
          <p>Custom reads in studio quality, delivered in as little as 24 hours.</p>
          <a class="btn btn-primary btn-sm" href="/hire#brief">Post a project ${ICON.arrowRight}</a>
        </div>`;
}
function seriesEpisodesSectionHTML(post) {
  if (!post.series) return `    <section class="section series-section" id="series-episodes" hidden aria-labelledby="series-episodes-title"></section>`;
  const series = post.seriesSlug ? seriesBySlug(post.seriesSlug) : null;
  const eps = seriesPosts(post);
  if (!eps.length) return `    <section class="section series-section" id="series-episodes" hidden aria-labelledby="series-episodes-title"></section>`;
  const fullSeries = !!(series && isEpisode(post));
  const title = fullSeries ? "Episode guide · " + series.name : "Episodes · " + post.series;
  const count = fullSeries
    ? `${eps.length} episodes · complete series · Sinhala dubbed`
    : `${eps.length} ${eps.length === 1 ? "episode" : "episodes"} available`;
  const rows = eps.map((e) => {
    const current = e.slug === post.slug;
    const href = staticPostPath(e);
    if (fullSeries) {
      const label = e.epLabel || e.title;
      return `<article class="ep-row${current ? " is-current" : ""}" data-ep="${esc(e.epNumber || e.epOrder || "")}" data-epslug="${esc(e.slug)}">
          <a class="ep-main" href="${href}"${current ? ' aria-current="page"' : ""}>
            <span class="ep-thumb">${e.poster ? `<img src="${esc(e.poster)}" alt="" loading="lazy" decoding="async" width="640" height="360">` : `<span class="ep-glyph" aria-hidden="true">${esc((e.glyph || "V").slice(0, 2))}</span>`}</span>
            <span class="ep-text">
              <strong>${esc(label)}</strong>
              <small>${esc(series.name)} · ${fmtTime(e.duration)} · ${esc(fmtDate(e.date))}</small>
              <small class="ep-meta">Sinhala Dubbed${current ? " · Now viewing" : ""}</small>
            </span>
          </a>
          ${current ? '<span class="ep-now">Now viewing</span>' : `<a class="ep-play" href="${href}" aria-label="Play ${esc(label)} of ${esc(series.name)}">${ICON.play}<span>Play</span></a>`}
        </article>`;
    }
    const label = e.epLabel || e.title;
    const kind = (e.credit && e.credit.label) || (isYouTube(e) ? "Official trailer" : "Video");
    return `<article class="ep-row${current ? " is-current" : ""}" data-epslug="${esc(e.slug)}">
        <a class="ep-main" href="${href}"${current ? ' aria-current="page"' : ""}>
          <span class="ep-thumb">${e.poster ? `<img src="${esc(e.poster)}" alt="" loading="lazy" decoding="async" width="640" height="360">` : `<span class="ep-glyph" aria-hidden="true">${esc((e.glyph || "V").slice(0, 2))}</span>`}</span>
          <span class="ep-text">
            <strong>${esc(label)}</strong>
            <small>${esc(e.title)}</small>
            <small class="ep-meta">${esc(fmtDate(e.date))} · ${fmtTime(e.duration)} · ${esc(kind)}</small>
          </span>
        </a>
        ${current ? '<span class="ep-now">Now viewing</span>' : `<a class="ep-play" href="${href}" aria-label="Play ${esc(e.title)}">${ICON.play}<span>Play</span></a>`}
      </article>`;
  });
  let listHTML = "";
  if (series && series.seasons && series.seasons.length > 1 && fullSeries) {
    let lastSeason = null;
    eps.forEach((e) => {
      const season = Number(e.season) || 1;
      if (season !== lastSeason) listHTML += `<h3 class="ep-season-title">Season ${season}</h3>`;
      lastSeason = season;
      listHTML += rows[eps.indexOf(e)];
    });
  } else {
    listHTML = rows.join("");
  }
  return `    <section class="section series-section" id="series-episodes" aria-labelledby="series-episodes-title">
      <div class="container">
        <div class="section-head">
          <div>
            <p class="kicker">TV Series</p>
            <h2 id="series-episodes-title">${esc(title)}</h2>
            <p id="series-episodes-count">${esc(count)}</p>
          </div>
          <a class="btn btn-ghost btn-sm" id="series-hub-link" href="${fullSeries ? seriesPath(series) : "/series"}"${fullSeries ? "" : " hidden"}>All episodes
            ${ICON.arrowRight}
          </a>
        </div>
        <div class="ep-list" id="series-episodes-list">${listHTML}</div>
      </div>
    </section>`;
}
function relatedCardsHTML(post) {
  const feed = feedPosts();
  const others = feed.filter((p) => p.slug !== post.slug);
  const related = others.slice().sort((a, b) => (Number(b.category === post.category)) - (Number(a.category === post.category))).slice(0, 3);
  return related.map((p) => staticCard(p)).join("\n      ");
}

function renderPostPage(post) {
  const seo = postSEO(post);
  const path = staticPostPath(post);
  let html = fs.readFileSync(nodePath.join(ROOT, "post.html"), "utf8");
  html = html.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n  <base href="/">');
  html = replaceBlock(html, "head", seoHead(seo), "  ");
  html = html.replace('<body data-page="post">', `<body data-page="post" data-slug="${esc(post.slug)}" data-canonical="${esc(path)}">`);
  html = html.replace('<div class="post-hero-inner" id="post-head"></div>', `<div class="post-hero-inner" id="post-head">${postHeadHTML(post)}</div>`);
  html = html.replace('<div class="post-cover" id="post-cover"></div>', hasVideo(post) ? '<div class="post-cover" id="post-cover" hidden></div>' : `<div class="post-cover" id="post-cover">${coverHTML(post)}</div>`);
  html = html.replace('<div id="post-player"></div>', `<div id="post-player">${hasVideo(post) ? staticVideoEmbed(post) : ""}</div>`);
  const content = withHeadingIds(post.content);
  html = html.replace(/<article class="post-content" id="post-content">[\s\S]*?<\/article>/, () => `<article class="post-content" id="post-content">${content}</article>`);
  html = html.replace('<aside class="post-sidebar" id="post-sidebar" aria-label="Post sidebar"></aside>', `<aside class="post-sidebar" id="post-sidebar" aria-label="Post sidebar">${postSidebarHTML(post, content)}</aside>`);
  const startMarker = "    <!-- ================= SERIES EPISODES ================= -->";
  const endMarker = "    <!-- ================= COMMENTS ================= -->";
  const s = html.indexOf(startMarker), e = html.indexOf(endMarker);
  if (s < 0 || e < 0 || e < s) throw new Error("post.html episode markers missing");
  html = html.slice(0, s) + seriesEpisodesSectionHTML(post) + "\n\n" + html.slice(e);
  const comments = (post.comments || []).length;
  const commentLabel = `${comments} ${comments === 1 ? "comment" : "comments"}`;
  html = html.replace('<span class="count-pill" id="comment-count">0 comments</span>', `<span class="count-pill" id="comment-count">${commentLabel}</span>`);
  html = html.replace('<div class="posts-grid" id="related-grid"></div>', `<div class="posts-grid" id="related-grid">${relatedCardsHTML(post)}</div>`);
  // On a static sub-page, hash-only links would resolve against <base href="/"> without JS.
  html = html.replace(/href="#([^"]*)"/g, (m, id) => (id ? `href="${path}#${id}"` : m));
  return html;
}

/* ---------------- static series hub page content ---------------- */
function seriesHubBodyHTML(series) {
  const eps = series.episodes || [];
  const total = eps.reduce((n, e) => n + (e.duration || 0), 0);
  const alt = (series.altName || "").trim();
  const altLine = alt && alt !== series.name
    ? `<p class="series-hub-alt">${esc(alt)}${series.format ? ` <span class="sep"></span> ${esc(series.format)}` : ""}</p>`
    : (series.format ? `<p class="series-hub-alt">${esc(series.format)}</p>` : "");
  const channelHTML = series.channelUrl
    ? `<a href="${esc(series.channelUrl)}" target="_blank" rel="noopener noreferrer">${esc(series.channel)}</a>`
    : esc(series.channel);
  const metaItems = [
    `<li>${eps.length} episodes</li>`,
    `<li>${fmtLong(total)} total</li>`,
    series.year ? `<li>${esc(series.year)}</li>` : "",
    series.network ? `<li>${esc(series.network)}</li>` : "",
    series.channel ? `<li>Via ${channelHTML}</li>` : "",
  ].filter(Boolean).join("");
  const firstEp = eps[0];
  const ctaHref = firstEp ? staticPostPath(firstEp) : seriesPath(series);
  const ctaLabel = "Start " + ((firstEp && firstEp.epLabel) || "Episode 1");
  const rows = eps.map((ep) => {
    const href = staticPostPath(ep);
    const label = ep.epLabel || `Episode ${ep.epNumber || ep.epOrder || ""}`.trim();
    const views = ep.sourceViews ? esc(Number(ep.sourceViews).toLocaleString("en-US")) + " views on YouTube · complete episode" : "Complete episode · embedded from YouTube";
    return `<article class="ep-row ep-guide-row" data-ep="${esc(ep.epNumber || ep.epOrder || "")}" data-epslug="${esc(ep.slug)}">
        <a class="ep-main" href="${href}" aria-label="${esc(label)} of ${esc(series.name)}">
          <span class="ep-thumb">${ep.poster ? `<img src="${esc(ep.poster)}" alt="" loading="lazy" decoding="async" width="640" height="360">` : `<span class="ep-glyph" aria-hidden="true">${esc((ep.glyph || "V").slice(0, 2))}</span>`}</span>
          <span class="ep-text">
            <strong>${esc(label)}</strong>
            <small>${fmtTime(ep.duration)} · ${esc(fmtDate(ep.date))} · Sinhala Dubbed</small>
            <small class="ep-meta">${views}</small>
          </span>
        </a>
        <span class="ep-guide-side">
          <a class="ep-play" href="${href}" aria-label="Play ${esc(label)} of ${esc(series.name)}">${ICON.play}<span>Play</span></a>
        </span>
      </article>`;
  });
  let guideHTML = "";
  if (series.seasons && series.seasons.length > 1) {
    series.seasons.forEach((season) => {
      const list = eps.filter((e) => (Number(e.season) || 1) === season);
      guideHTML += `<h3 class="ep-season-title series-season-title">Season ${season} <span>${list.length} episodes</span></h3>
          <div class="ep-list series-ep-list">${list.map((ep) => rows[eps.indexOf(ep)]).join("")}</div>`;
    });
  } else {
    guideHTML = `<div class="ep-list series-ep-list">${rows.join("")}</div>`;
  }
  const others = allSeries().filter((s) => s.kind === "full" && s.slug !== series.slug).slice(0, 4);
  return `<section class="series-hub-hero" aria-labelledby="series-hub-title">
        <div class="series-hub-backdrop" aria-hidden="true"><img src="${esc(series.poster)}" alt="" width="640" height="360" loading="eager" decoding="async"></div>
        <div class="container">
          <nav class="series-crumbs" aria-label="Breadcrumb">
            <a href="/">Home</a><span aria-hidden="true">/</span>
            <a href="/series">Series</a><span aria-hidden="true">/</span>
            <span aria-current="page">${esc(series.name)}</span>
          </nav>
          <div class="series-hub-grid">
            <div class="series-hub-poster">
              <img src="${esc(series.poster)}" alt="${esc(series.name)} episode poster" width="640" height="360" loading="eager" fetchpriority="high" decoding="async">
              <span class="series-hub-badge">Sinhala Dubbed</span>
            </div>
            <div class="series-hub-copy">
              <p class="kicker">Korean drama · Sinhala dubbed · Complete series</p>
              <h1 id="series-hub-title">${esc(series.name)}</h1>
              ${altLine}
              <p class="series-hub-blurb">${esc(series.blurb)}</p>
              <ul class="series-hub-meta">${metaItems}</ul>
              <div class="series-hub-actions">
                <a class="btn btn-primary btn-lg" href="${ctaHref}"><span class="play-icon">${ICON.play}</span><span>${esc(ctaLabel)}</span></a>
                <a class="btn btn-ghost btn-lg" href="${seriesPath(series)}#episodes">Episode guide</a>
              </div>
              <p class="series-hub-complete-note">${ICON.check} All ${eps.length} episodes are complete, publicly available and dubbed in Sinhala.</p>
            </div>
          </div>
        </div>
      </section>

      <section class="section series-guide" id="episodes" aria-labelledby="series-guide-title">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="kicker">Episode guide</p>
              <h2 id="series-guide-title">${esc(series.name)} episodes</h2>
              <p>Every episode in order — ${eps.length} complete Sinhala-dubbed episodes. Each opens in the VOX cinema player with the full episode, next-episode autoplay and comments.</p>
            </div>
            <span class="count-pill">${eps.length} episodes · ${fmtLong(total)}</span>
          </div>
          ${guideHTML}
          <p class="series-source">Full episodes are embedded from YouTube via ${channelHTML}. VOX hosts no copyrighted footage; posters and episode guides are stored locally.</p>
        </div>
      </section>

      ${others.length ? `<section class="section series-more" aria-labelledby="series-more-title">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="kicker">Keep watching</p>
              <h2 id="series-more-title">More Sinhala-dubbed series</h2>
              <p>Complete Korean dramas, episode by episode.</p>
            </div>
            <a class="btn btn-ghost btn-sm" href="/series">All series ${ICON.arrowRight}</a>
          </div>
          <div class="series-grid">${others.map((s) => staticSeriesTile(s)).join("")}</div>
        </div>
      </section>` : ""}`;
}
function seriesDirectoryHTML() {
  const all = allSeries();
  const catalogs = SERIES_CATALOG;
  const episodeCount = catalogs.reduce((n, s) => n + s.episodeCount, 0);
  const hours = fmtLong(catalogs.reduce((n, s) => n + s.totalDuration, 0));
  const full = all.filter((s) => s.kind === "full");
  const cols = all.filter((s) => s.kind === "collection");
  return `<section class="page-hero series-page-hero">
        <div class="container">
          <p class="eyebrow"><span class="dot"></span> K-Drama · Sinhala dubbed</p>
          <h1>Series &amp; <span class="grad">full episodes</span></h1>
          <p>Complete Sinhala-dubbed Korean dramas, episode by episode — ${episodeCount} full episodes across ${catalogs.length} series, about ${hours} of viewing, plus trailer collections. Pick a series for its episode guide and keep your place across every episode.</p>
          <div class="series-hero-stats">
            <span><strong>${catalogs.length}</strong> full series</span>
            <span><strong>${episodeCount}</strong> episodes</span>
            <span><strong>${hours}</strong> total</span>
            <span><strong>100%</strong> Sinhala dubbed</span>
          </div>
        </div>
      </section>
      <section class="section series-directory" id="series-directory" aria-labelledby="series-directory-title">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="kicker">Explore the catalogue</p>
              <h2 id="series-directory-title">Every series on VOX</h2>
              <p>Full Sinhala-dubbed Korean dramas come first with episode counts; trailer collections and promo studies sit together below.</p>
            </div>
            <span class="count-pill" id="series-directory-count">${all.length} series</span>
          </div>
          <div id="series-directory-results">
            <div class="series-group-head"><h3>Full Sinhala-dubbed series</h3><span>${full.length} series · complete episode runs</span></div>
            <div class="series-grid">${full.map((s) => staticSeriesTile(s)).join("")}</div>
            <div class="series-group-head"><h3>Trailers &amp; clip collections</h3><span>${cols.length} collections · official promos and dub studies</span></div>
            <div class="series-grid">${cols.map((s) => staticSeriesTile(s)).join("")}</div>
          </div>
        </div>
      </section>`;
}
function renderSeriesHubPage(series) {
  const path = seriesPath(series);
  const seo = seriesHubSEO(series);
  let html = fs.readFileSync(nodePath.join(ROOT, "series.html"), "utf8");
  html = html.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n  <base href="/">');
  html = replaceBlock(html, "head", seoHead(seo), "  ");
  html = replaceBlock(html, "series-view", seriesHubBodyHTML(series));
  html = html.replace('<body data-page="series">', `<body data-page="series" data-slug="${esc(series.slug)}" data-canonical="${esc(path)}">`);
  html = html.replace(/href="#([^"]*)"/g, (m, id) => (id ? `href="${path}#${id}"` : m));
  return html;
}

/* ---------------- home + series directory static fallbacks ---------------- */
function homeBillboard(post) {
  const bg = `<div class="bb-bg active" data-bb-bg="0" aria-hidden="true">${coverHTML(post, true)}</div>`;
  const isYT = isYouTube(post);
  const playLabel = isYT ? "Play trailer" : "Play";
  const meta = hasVideo(post)
    ? ((post.credit && post.credit.label) ? esc(post.credit.label) : (isYT ? "Official trailer" : "Video")) + " · " + fmtTime(post.duration)
    : readMins(post) + " min read";
  const slide = `<div class="billboard-slide active" data-bb-slide="0" role="group" aria-roledescription="slide" aria-label="1: ${esc(post.title)}">
        <p class="bb-kicker"><span class="bb-originals">VOX</span><span class="bb-kicker-sep"></span> Featured · ${esc(post.category)}</p>
        <h2 class="bb-title">${esc(post.title).replace(/-/g, "‑")}</h2>
        <div class="bb-meta">
          <span class="bb-badge">${esc(post.category)}</span>
          <span>${esc(fmtDate(post.date))}</span><span class="bb-dot"></span>
          <span>${meta}</span><span class="bb-dot"></span>
          <span>${Number(post.likes) || 0} likes</span>
        </div>
        <p class="bb-desc">${esc(post.excerpt)}</p>
        <div class="bb-actions">
          <a class="btn btn-primary btn-lg bb-play" href="${staticPostPath(post)}"><span class="play-icon">${ICON.play}</span><span class="bb-play-label">${escapeAttr(playLabel)}</span></a>
          <a class="btn btn-ghost btn-lg" href="${staticPostPath(post)}">More info</a>
        </div>
      </div>`;
  return { bg, slide };
}
function escapeAttr(s) { return esc(s); }
function buildIndexFallbacks() {
  let html = fs.readFileSync(nodePath.join(ROOT, "index.html"), "utf8");
  const feed = feedPosts();
  const all = allSeries();
  const hero = feed.filter(hasVideo)[0] || feed[0];
  const bb = homeBillboard(hero);
  html = replaceBlock(html, "billboard-bgs", bb.bg);
  html = replaceBlock(html, "billboard-slides", bb.slide);
  html = replaceBlock(html, "rows", `<div class="section-head">
          <div>
            <p class="kicker">Latest from VOX</p>
            <h2>Fresh reads, trailers &amp; booth notes</h2>
            <p>New voice-over clips, Sinhala-dubbed K-Drama episodes and stories from the booth.</p>
          </div>
          <a class="btn btn-ghost btn-sm" href="/series">Browse all series ${ICON.arrowRight}</a>
        </div>
        <div class="posts-grid">${feed.map((p) => staticCard(p)).join("")}</div>`);
  html = replaceBlock(html, "series-grid", all.map((s) => staticSeriesTile(s)).join(""));
  html = replaceBlock(html, "posts-grid", feed.map((p) => staticCard(p)).join(""));
  html = html.replace('<span class="count-pill" id="series-count">13 series</span>', `<span class="count-pill" id="series-count">${all.length} series</span>`);
  html = html.replace('<span class="count-pill" id="post-count">15 posts</span>', `<span class="count-pill" id="post-count">${feed.length} posts</span>`);
  return html;
}
function buildSeriesDirectory() {
  let html = fs.readFileSync(nodePath.join(ROOT, "series.html"), "utf8");
  html = replaceBlock(html, "head", seoHead(seriesDirectorySEO()), "  ");
  html = replaceBlock(html, "series-view", seriesDirectoryHTML());
  return html;
}

/* ---------------- sitemap, robots, 404 ---------------- */
function buildSitemap() {
  const entries = [];
  const add = (p, lastmod, changefreq, priority, image = "") => entries.push({ loc: abs(p), lastmod: lastmod || LASTMOD, changefreq, priority, image: image ? abs(image) : "" });
  add("/", LASTMOD, "daily", "1.0", "/video/neon-horizons.jpg");
  add("/series", LASTMOD, "weekly", "0.9", (SERIES_CATALOG[0] && SERIES_CATALOG[0].poster) || DEFAULT_OG_IMAGE);
  add("/hire", LASTMOD, "monthly", "0.8", "/video/neon-horizons.jpg");
  add("/about", LASTMOD, "monthly", "0.6", "/video/neon-horizons.jpg");
  feedPosts().forEach((p) => add(staticPostPath(p), p.date, "monthly", hasVideo(p) ? "0.7" : "0.6", p.poster));
  SERIES_CATALOG.forEach((s) => {
    const latest = s.episodes.reduce((m, p) => (String(p.date) > String(m) ? String(p.date) : m), s.added || LASTMOD);
    add(seriesPath(s), latest, "weekly", "0.8", s.poster);
  });
  EPISODE_POSTS.forEach((p) => add(staticPostPath(p), p.date, "monthly", "0.6", p.poster));
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ];
  entries.forEach((e) => {
    lines.push("  <url>");
    lines.push(`    <loc>${xml(e.loc)}</loc>`);
    lines.push(`    <lastmod>${xml(e.lastmod)}</lastmod>`);
    lines.push(`    <changefreq>${e.changefreq}</changefreq>`);
    lines.push(`    <priority>${e.priority}</priority>`);
    if (e.image) lines.push(`    <image:image><image:loc>${xml(e.image)}</image:loc></image:image>`);
    lines.push("  </url>");
  });
  lines.push("</urlset>", "");
  return { xml: lines.join("\n"), count: entries.length };
}
function buildRobots() {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /studio",
    "Disallow: /studio.html",
    "Disallow: /api/",
    "Disallow: /media/",
    "Disallow: /updates/",
    "Disallow: /_apps/",
    "Disallow: /_seo/",
    "",
    `Sitemap: ${ORIGIN}/sitemap.xml`,
    "",
  ].join("\n");
}
function build404() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <base href="/">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page not found — Vox Website | VOX Voice-Over Team</title>
  <meta name="description" content="That page could not be found on the Vox website. Browse VOX voice-over videos, Sinhala-dubbed Korean dramas, series guides, and hire VOX.">
  <meta name="robots" content="noindex, follow">
  <link rel="preload" href="/assets/fonts/inter-latin-var.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="icon" type="image/png" sizes="128x128" href="/assets/favicon.png">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/components.css">
  <link rel="stylesheet" href="/css/pages.css">
  <link rel="stylesheet" href="/css/plex-base.css">
  <link rel="stylesheet" href="/css/motion.css">
</head>
<body data-page="not-found">
  <main id="main">
    <section class="page-hero">
      <div class="container">
        <p class="eyebrow hero-anim" style="--ad:0ms"><span class="dot"></span> 404 · Page not found</p>
        <h1 class="hero-anim" style="--ad:80ms">We couldn’t find that page.</h1>
        <p class="hero-anim" style="--ad:160ms">The link may have moved. Head back to the Vox website home, browse the Sinhala-dubbed K-Drama series guide, or send VOX a project brief.</p>
        <div class="hero-actions hero-anim" style="--ad:240ms">
          <a class="btn btn-primary btn-lg" href="/">Vox website home</a>
          <a class="btn btn-ghost btn-lg" href="/series">Browse series</a>
          <a class="btn btn-ghost btn-lg" href="/hire">Hire VOX</a>
        </div>
      </div>
    </section>
  </main>
</body>
</html>
`;
}

/* ---------------- write output ---------------- */
function writeFile(rel, content) {
  const target = nodePath.join(ROOT, rel);
  fs.mkdirSync(nodePath.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

// Generated route folders are fully owned by this script; clear stale pages first.
["watch", "notes", "shows"].forEach((dir) => fs.rmSync(nodePath.join(ROOT, dir), { recursive: true, force: true }));

writeFile("index.html", buildIndexFallbacks());
writeFile("series.html", buildSeriesDirectory());

// Keep canonical / Open Graph / structured-data URLs aligned with the configured origin
// on the hand-maintained root pages (index, about, hire) as well.
for (const file of ["index.html", "about.html", "hire.html", "post.html", "series.html"]) {
  const target = nodePath.join(ROOT, file);
  const source = fs.readFileSync(target, "utf8");
  const aligned = source.replace(/https:\/\/(?:wegalad-netizen\.github\.io|voxwebsite\.pages\.dev)/g, ORIGIN);
  if (aligned !== source) fs.writeFileSync(target, aligned);
}

let postPages = 0;
ALL_POSTS.forEach((post) => {
  const p = staticPostPath(post);
  writeFile(p.slice(1) + "index.html", renderPostPage(post));
  postPages += 1;
});
let showPages = 0;
SERIES_CATALOG.forEach((series) => {
  const p = seriesPath(series);
  writeFile(p.slice(1) + "index.html", renderSeriesHubPage(series));
  showPages += 1;
});

const sitemap = buildSitemap();
writeFile("sitemap.xml", sitemap.xml);
writeFile("robots.txt", buildRobots());
writeFile("404.html", build404());

console.log(`VOX SEO build complete: ${postPages} post pages (${feedPosts().length} feed + ${EPISODE_POSTS.length} episodes), ${showPages} series hubs, ${sitemap.count} sitemap URLs, origin ${ORIGIN}`);
