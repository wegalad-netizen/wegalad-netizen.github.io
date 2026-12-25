/* VOX — series directory + full-episode series guide (series.html) */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, fmtTime, ICON, seriesBySlug, allSeries,
    seriesTileHTML, seriesWatchInfo, seriesHubURL, episodeShortLabel, watchProgress,
    observeReveals,
  } = A;

  const view = $("#series-view");
  const state = { kind: "all", q: "" };

  function fmtLong(sec) {
    const total = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.round((total % 3600) / 60);
    if (h <= 0) return m + "m";
    return h + "h" + (m ? " " + m + "m" : "");
  }
  function safeChannelLink(series) {
    const url = String(series.channelUrl || "");
    const name = esc(series.channel || "YouTube");
    if (/^https:\/\/(www\.)?youtube\.com\//i.test(url)) {
      return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${name}</a>`;
    }
    return name;
  }
  function epHref(ep, resumeSec) {
    return "post.html?slug=" + encodeURIComponent(ep.slug) + (resumeSec > 0 ? "&t=" + Math.round(resumeSec) : "");
  }
  function epProgress(ep) {
    const ratio = Math.max(0, Math.min(1, Number(watchProgress(ep.slug)) || 0));
    return {
      ratio,
      watched: ratio >= 0.98,
      partial: ratio > 0.01 && ratio < 0.98,
      resume: ratio > 0.01 && ratio < 0.98 ? Math.round(ratio * (ep.duration || 0)) : 0,
    };
  }
  function setMeta(description) {
    const el = $('meta[name="description"]');
    if (el) el.setAttribute("content", description);
  }

  /* ---------------- directory ---------------- */
  function directoryHero() {
    const catalogs = A.seriesCatalog ? A.seriesCatalog() : [];
    const seriesCount = catalogs.length;
    const episodeCount = catalogs.reduce((n, s) => n + s.episodeCount, 0);
    const hours = fmtLong(catalogs.reduce((n, s) => n + s.totalDuration, 0));
    return `
      <section class="page-hero series-page-hero">
        <div class="container">
          <p class="eyebrow hero-anim" style="--ad:0ms"><span class="dot"></span> K-Drama · Sinhala dubbed</p>
          <h1 class="hero-anim" style="--ad:80ms">Series &amp; <span class="grad">full episodes</span></h1>
          <p class="hero-anim" style="--ad:160ms">Complete Sinhala-dubbed Korean dramas, episode by episode — ${episodeCount} full episodes across ${seriesCount} series, about ${hours} of viewing, plus trailer collections. Pick a series for its episode guide and keep your place across every episode.</p>
          <div class="series-hero-stats hero-anim" style="--ad:240ms">
            <span><strong>${seriesCount}</strong> full series</span>
            <span><strong>${episodeCount}</strong> episodes</span>
            <span><strong>${hours}</strong> total</span>
            <span><strong>100%</strong> Sinhala dubbed</span>
          </div>
        </div>
      </section>`;
  }

  function directoryMatches(s) {
    if (state.kind === "full" && s.kind !== "full") return false;
    if (state.kind === "collection" && s.kind !== "collection") return false;
    if (!state.q) return true;
    const hay = [
      s.name, s.altName, s.channel, s.format, s.year || "", s.blurb || "",
      s.kind === "collection" ? "trailers clips collection" : "full series episodes sinhala dubbed korean drama",
    ].join(" ").toLowerCase();
    return hay.includes(state.q);
  }

  function renderDirectory(notice) {
    const all = allSeries();
    const fullCount = all.filter((s) => s.kind === "full").length;
    const collectionCount = all.length - fullCount;
    const catalogs = A.seriesCatalog ? A.seriesCatalog() : [];
    if (A.setSEO && A.seriesDirectorySEO) {
      const seo = A.seriesDirectorySEO(notice ? {
        title: "Series not found — Series & full episodes — VOX",
        robots: "noindex, follow",
      } : {});
      A.setSEO(seo);
    } else {
      document.title = "Series & full episodes — VOX";
      setMeta(`Browse ${catalogs.length} complete Sinhala-dubbed Korean drama series and trailer collections on VOX — episode guides, watch progress and full episodes.`);
    }
    view.innerHTML = `
      ${directoryHero()}
      <section class="section series-directory" id="series-directory" aria-labelledby="series-directory-title">
        <div class="container">
          ${notice ? `<div class="series-notice" role="status">${esc(notice)}</div>` : ""}
          <div class="section-head">
            <div>
              <p class="kicker">Explore the catalogue</p>
              <h2 id="series-directory-title">Every series on VOX</h2>
              <p>Full Sinhala-dubbed Korean dramas come first with episode counts and watch progress; trailer collections and promo studies sit together below.</p>
            </div>
            <span class="count-pill" id="series-directory-count">${all.length} series</span>
          </div>
          <div class="series-tools">
            <div class="chips" id="series-directory-chips" role="group" aria-label="Filter series">
              <button class="chip active" type="button" data-series-kind="all" aria-pressed="true">All (${all.length})</button>
              <button class="chip" type="button" data-series-kind="full" aria-pressed="false">Full episodes (${fullCount})</button>
              <button class="chip" type="button" data-series-kind="collection" aria-pressed="false">Trailers &amp; clips (${collectionCount})</button>
            </div>
            <div class="search-wrap series-search-wrap">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
              <input class="search-input" id="series-directory-search" type="search" placeholder="Search series, channels or titles…" aria-label="Search series" autocomplete="off" value="${esc(state.q)}">
            </div>
          </div>
          <div id="series-directory-results"></div>
          <div class="empty-state" id="series-directory-empty" hidden><strong>No series match</strong>Try another search or filter.</div>
        </div>
      </section>`;

    const resultsEl = $("#series-directory-results"), emptyEl = $("#series-directory-empty"), countEl = $("#series-directory-count");
    const chipsEl = $("#series-directory-chips"), searchEl = $("#series-directory-search");

    function renderResults() {
      const matched = all.filter(directoryMatches);
      const full = matched.filter((s) => s.kind === "full");
      const cols = matched.filter((s) => s.kind === "collection");
      let html = "";
      if (full.length) {
        html += `<div class="series-group-head"><h3>Full Sinhala-dubbed series</h3><span>${full.length} ${full.length === 1 ? "series" : "series"} · complete episode runs</span></div>`;
        html += `<div class="series-grid">${full.map((s, i) => seriesTileHTML(s, i)).join("")}</div>`;
      }
      if (cols.length) {
        html += `<div class="series-group-head"><h3>Trailers &amp; clip collections</h3><span>${cols.length} ${cols.length === 1 ? "collection" : "collections"} · official promos and dub studies</span></div>`;
        html += `<div class="series-grid">${cols.map((s, i) => seriesTileHTML(s, i)).join("")}</div>`;
      }
      resultsEl.innerHTML = html;
      if (emptyEl) emptyEl.hidden = matched.length > 0;
      if (countEl) countEl.textContent = (state.kind === "all" && !state.q) ? `${all.length} series` : `${matched.length} of ${all.length}`;
      observeReveals(resultsEl);
    }

    if (chipsEl) {
      chipsEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-series-kind]");
        if (!btn) return;
        state.kind = btn.dataset.seriesKind;
        $$(".chip", chipsEl).forEach((c) => {
          const on = c === btn;
          c.classList.toggle("active", on);
          c.setAttribute("aria-pressed", String(on));
        });
        renderResults();
      });
    }
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        state.q = searchEl.value.trim().toLowerCase();
        renderResults();
      });
    }
    renderResults();
    observeReveals(view);
  }

  /* ---------------- series hub ---------------- */
  function hubCTA(series, info) {
    const eps = series.episodes || [];
    if (!eps.length) return { href: "series.html", label: "Browse series" };
    if (!info.last) {
      const ep = eps[0];
      return { href: epHref(ep, 0), label: "Start " + (ep.epLabel || "Episode 1") };
    }
    if (info.next) {
      const ep = info.next;
      const p = epProgress(ep);
      const short = episodeShortLabel(ep);
      return {
        href: epHref(ep, p.resume),
        label: p.partial ? `Continue ${short} · ${fmtTime(p.resume)}` : `Continue ${short}`,
      };
    }
    const ep = eps[0];
    return { href: epHref(ep, 0), label: "Rewatch " + (ep.epLabel || "Episode 1") };
  }

  function seasonGroups(series) {
    const eps = series.episodes || [];
    if (!(series.seasons && series.seasons.length > 1)) return [{ title: "", episodes: eps }];
    const groups = [];
    eps.forEach((ep) => {
      const season = Number(ep.season) || 1;
      let group = groups.find((g) => g.season === season);
      if (!group) { group = { season, title: "Season " + season, episodes: [] }; groups.push(group); }
      group.episodes.push(ep);
    });
    return groups;
  }

  function guideRow(series, ep) {
    const p = epProgress(ep);
    const href = epHref(ep, p.resume);
    const label = ep.epLabel || `Episode ${ep.epNumber || ep.epOrder || ""}`.trim();
    let stateHTML = "";
    let cta = "Play";
    if (p.watched) {
      stateHTML = `<span class="ep-state is-done">${ICON.check}<span>Watched</span></span>`;
      cta = "Rewatch";
    } else if (p.partial) {
      stateHTML = `<span class="ep-state is-partial">${Math.round(p.ratio * 100)}% watched</span>`;
      cta = "Resume · " + fmtTime(p.resume);
    }
    return `<article class="ep-row ep-guide-row${p.watched ? " is-watched" : ""}${p.partial ? " is-progress" : ""}" data-ep="${esc(ep.epNumber || ep.epOrder || "")}" data-epslug="${esc(ep.slug)}">
      <a class="ep-main" href="${href}" aria-label="${esc(label)} of ${esc(series.name)}">
        <span class="ep-thumb">${ep.poster ? `<img src="${esc(ep.poster)}" alt="" loading="lazy" decoding="async" width="640" height="360">` : `<span class="ep-glyph" aria-hidden="true">${esc((ep.glyph || "V").slice(0, 2))}</span>`}</span>
        <span class="ep-text">
          <strong>${esc(label)}</strong>
          <small>${fmtTime(ep.duration)} · ${fmtDate(ep.date)} · Sinhala Dubbed</small>
          <small class="ep-meta">${ep.sourceViews ? esc(Number(ep.sourceViews).toLocaleString("en-US")) + " views on YouTube · complete episode" : "Complete episode · embedded from YouTube"}</small>
        </span>
      </a>
      <span class="ep-guide-side">
        ${stateHTML}
        <a class="ep-play" href="${href}" aria-label="${esc(cta)}: ${esc(label)} of ${esc(series.name)}">${ICON.play}<span>${esc(cta)}</span></a>
      </span>
    </article>`;
  }

  function renderHub(series) {
    const info = seriesWatchInfo(series);
    const eps = series.episodes || [];
    const pct = Math.round((info.progress || 0) * 100);
    const cta = hubCTA(series, info);
    const total = eps.reduce((n, e) => n + (e.duration || 0), 0);
    const seasons = seasonGroups(series);
    const otherSeries = allSeries().filter((s) => s.kind === "full" && s.slug !== series.slug).slice(0, 4);
    const alt = (series.altName || "").trim();
    const altLine = alt && alt !== series.name
      ? `<p class="series-hub-alt">${esc(alt)}${series.format ? ` <span class="sep"></span> ${esc(series.format)}` : ""}</p>`
      : (series.format ? `<p class="series-hub-alt">${esc(series.format)}</p>` : "");
    const metaItems = [
      `<li>${eps.length} episodes</li>`,
      `<li>${fmtLong(total)} total</li>`,
      series.year ? `<li>${esc(series.year)}</li>` : "",
      series.network ? `<li>${esc(series.network)}</li>` : "",
      series.channel ? `<li>Via ${safeChannelLink(series)}</li>` : "",
    ].filter(Boolean).join("");
    const progressHTML = info.progress > 0.001
      ? `<div class="series-hub-progress">
          <div class="series-hub-progress-head"><span>${info.watched} of ${info.total} episodes watched</span><strong>${pct}%</strong></div>
          <div class="series-bar" role="img" aria-label="${pct}% of ${esc(series.name)} watched"><i style="width:${Math.min(100, pct)}%"></i></div>
        </div>`
      : `<p class="series-hub-complete-note">${ICON.check} All ${eps.length} episodes are complete, publicly available and dubbed in Sinhala.</p>`;

    const staticCanonical = document.body && document.body.dataset.canonical;
    const canonicalPath = staticCanonical || (A.canonicalSeriesPath ? A.canonicalSeriesPath(series) : "/series");
    if (A.setSEO && A.seriesHubSEO) {
      A.setSEO(A.seriesHubSEO(series, canonicalPath));
    } else {
      document.title = series.name + " — Series & full episodes — VOX";
      setMeta(`${series.name}: ${eps.length} complete Sinhala-dubbed episodes with episode guide and watch progress on VOX. ${series.blurb}`);
    }

    view.innerHTML = `
      <section class="series-hub-hero" aria-labelledby="series-hub-title">
        <div class="series-hub-backdrop" aria-hidden="true"><img src="${esc(series.poster)}" alt="" width="640" height="360" loading="eager" decoding="async"></div>
        <div class="container">
          <nav class="series-crumbs" aria-label="Breadcrumb">
            <a href="index.html">Home</a><span aria-hidden="true">/</span>
            <a href="series.html">Series</a><span aria-hidden="true">/</span>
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
                <a class="btn btn-primary btn-lg" href="${cta.href}"><span class="play-icon">${ICON.play}</span><span>${esc(cta.label)}</span></a>
                <a class="btn btn-ghost btn-lg" href="#episodes">Episode guide</a>
              </div>
              ${progressHTML}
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
          ${seasons.map((group) => `
            ${group.title ? `<h3 class="ep-season-title series-season-title">${esc(group.title)} <span>${group.episodes.length} episodes</span></h3>` : ""}
            <div class="ep-list series-ep-list">${group.episodes.map((ep) => guideRow(series, ep)).join("")}</div>
          `).join("")}
          <p class="series-source">Full episodes are embedded from YouTube via ${safeChannelLink(series)}. VOX hosts no copyrighted footage; posters and episode guides are stored locally.</p>
        </div>
      </section>

      ${otherSeries.length ? `
      <section class="section series-more" aria-labelledby="series-more-title">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="kicker">Keep watching</p>
              <h2 id="series-more-title">More Sinhala-dubbed series</h2>
              <p>Complete Korean dramas, episode by episode.</p>
            </div>
            <a class="btn btn-ghost btn-sm" href="series.html">All series ${ICON.arrowRight}</a>
          </div>
          <div class="series-grid">${otherSeries.map((s, i) => seriesTileHTML(s, i)).join("")}</div>
        </div>
      </section>` : ""}`;
    observeReveals(view);
  }

  /* ---------------- boot ---------------- */
  function init() {
    if (!view) return;
    const slug = new URLSearchParams(location.search).get("slug") || (document.body && document.body.dataset.slug) || "";
    if (!slug) {
      renderDirectory("");
      return;
    }
    const series = seriesBySlug(slug);
    if (!series) {
      renderDirectory("We couldn't find a series with that link. Browse the full catalogue below.");
      return;
    }
    renderHub(series);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
