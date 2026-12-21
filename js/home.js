/* VOX — home page: Plex-style billboard, content rows, browse filters, community wall */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, fmtTime, timeAgo, initials, sortedPosts, getComments,
    observeReveals, makeCard, likeButtonHTML, ICON, reduceMotion, hasVideo, isYouTube,
  } = A;

  const BB_DUR = 7000;
  const FILTER_CATS = Array.from(new Set(sortedPosts().map((p) => p.category)));
  const state = { cat: "All", q: "" };
  let setCategory = function () {};
  let focusSearch = function () {};

  /* ---------------- billboard carousel ---------------- */
  function initBillboard(posts) {
    const root = $("#billboard");
    const bgs = $("#billboard-bgs"), host = $("#billboard-slides"), dotsEl = $("#billboard-dots");
    if (!root || !bgs || !host || !dotsEl) return;
    const slides = posts.filter(hasVideo).slice(0, 5);
    if (!slides.length) return;

    bgs.innerHTML = slides.map((p, i) => {
      const local = !isYouTube(p) && p.video;
      return `<div class="bb-bg${i === 0 ? " active" : ""}" data-bb-bg="${i}" aria-hidden="true">
        ${A.coverHTML(p, i === 0)}
        ${local ? `<video class="bb-video" muted loop playsinline preload="none" tabindex="-1" poster="${esc(p.poster || "")}" data-bb-video="${esc(p.slug)}"><source src="${esc(p.video)}" type="video/mp4"></video>` : ""}
      </div>`;
    }).join("");

    host.innerHTML = slides.map((p, i) => {
      const slug = esc(p.slug);
      const yt = isYouTube(p);
      const playLabel = yt ? "Play trailer" : "Play demo";
      return `<div class="billboard-slide${i === 0 ? " active" : ""}" data-bb-slide="${i}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${slides.length}: ${esc(p.title)}">
        <p class="bb-kicker"><span class="bb-originals">VOX</span><span class="bb-kicker-sep"></span> Featured demo · ${esc(p.category)}</p>
        <h1 class="bb-title">${esc(p.title)}</h1>
        <div class="bb-meta">
          <span class="bb-badge">${esc(p.category)}</span>
          <span>${fmtDate(p.date)}</span><span class="bb-dot"></span>
          <span>${yt ? "Official trailer" : "Video"} · ${fmtTime(p.duration)}</span><span class="bb-dot"></span>
          <span><span data-like-count="${slug}">${A.likeCount(p)}</span> likes</span>
        </div>
        <p class="bb-desc">${esc(p.excerpt)}</p>
        <div class="bb-actions">
          <button class="btn btn-primary btn-lg bb-play" type="button" data-play="${slug}" data-play-label="${playLabel}" aria-label="Play ${esc(p.title)}">
            <span class="play-icon">${ICON.play}</span><span class="bb-play-label">${playLabel}</span>
          </button>
          <a class="btn btn-ghost btn-lg" href="post.html?slug=${slug}">More info</a>
          ${likeButtonHTML(p, "like-btn-lg bb-like")}
        </div>
      </div>`;
    }).join("");

    dotsEl.innerHTML = slides.map((p, i) =>
      `<button class="billboard-dot${i === 0 ? " active" : ""}" type="button" role="tab" aria-selected="${i === 0}" aria-label="Show ${esc(p.title)}" data-bb-dot="${i}"><i></i></button>`
    ).join("");

    root.style.setProperty("--bb-dur", BB_DUR + "ms");
    const single = slides.length < 2;
    root.classList.toggle("no-autoplay", single || reduceMotion);

    const bgVideos = $$(".bb-video", bgs);
    let index = 0, timer = null, remaining = BB_DUR, startedAt = performance.now(), paused = false;
    let hovering = false, focusWithin = false, playerOpen = false;

    function clear() { if (timer) { clearTimeout(timer); timer = null; } }

    // Muted looping footage behind local-video slides; K-Drama trailers keep their poster.
    function syncBg() {
      bgVideos.forEach((v) => {
        const box = v.closest(".bb-bg");
        const active = !!(box && box.classList.contains("active"));
        const shouldPlay = active && !paused && !playerOpen && !document.hidden && !reduceMotion;
        if (shouldPlay) {
          if (v.preload === "none") v.preload = "auto";
          if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
        } else if (!v.paused) {
          try { v.pause(); } catch (e) { /* ignore */ }
        }
      });
    }

    function restartDot(el) {
      const bar = el ? el.querySelector("i") : null;
      if (!bar) return;
      bar.style.animation = "none";
      void bar.offsetWidth;
      bar.style.animation = "";
    }

    function schedule(ms) {
      clear();
      remaining = ms;
      startedAt = performance.now();
      if (!paused && !root.classList.contains("no-autoplay")) timer = setTimeout(autoNext, ms);
    }

    function go(n) {
      index = (n + slides.length) % slides.length;
      $$("[data-bb-bg]", bgs).forEach((el, i) => el.classList.toggle("active", i === index));
      $$("[data-bb-slide]", host).forEach((el, i) => el.classList.toggle("active", i === index));
      $$("[data-bb-dot]", dotsEl).forEach((el, i) => {
        const on = i === index;
        el.classList.toggle("active", on);
        el.setAttribute("aria-selected", String(on));
        if (on) restartDot(el);
      });
      schedule(BB_DUR);
      syncBg();
    }

    function autoNext() {
      const current = host.querySelector(".billboard-slide.active .bb-play");
      if (current && current.classList.contains("playing")) {
        schedule(1200);
        return;
      }
      go(index + 1);
    }

    function pause() {
      if (paused) return;
      paused = true;
      clear();
      if (!root.classList.contains("no-autoplay")) {
        remaining = Math.max(700, remaining - (performance.now() - startedAt));
        root.classList.add("paused");
      }
      syncBg();
    }

    function resume() {
      if (!paused) return;
      paused = false;
      root.classList.remove("paused");
      startedAt = performance.now();
      clear();
      if (!root.classList.contains("no-autoplay")) timer = setTimeout(autoNext, remaining);
      syncBg();
    }

    const prev = $("#bb-prev"), next = $("#bb-next");
    if (prev) prev.addEventListener("click", () => go(index - 1));
    if (next) next.addEventListener("click", () => go(index + 1));
    dotsEl.addEventListener("click", (e) => {
      const dot = e.target.closest("[data-bb-dot]");
      if (dot) go(parseInt(dot.dataset.bbDot, 10) || 0);
    });

    root.addEventListener("pointerenter", () => { hovering = true; pause(); });
    root.addEventListener("pointerleave", () => { hovering = false; if (!focusWithin && !playerOpen) resume(); });

    // Only keyboard focus should hold the carousel; a mouse click leaves focus
    // on a play button and shouldn't freeze rotation once the pointer leaves.
    let usingKeyboard = false;
    document.addEventListener("pointerdown", () => { usingKeyboard = false; }, true);
    root.addEventListener("pointerdown", () => { focusWithin = false; }, true);
    document.addEventListener("keydown", (e) => {
      if (["Tab", "Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) usingKeyboard = true;
    }, true);
    root.addEventListener("focusin", () => {
      if (!usingKeyboard) return;
      focusWithin = true;
      pause();
    });
    root.addEventListener("focusout", (e) => {
      if (!root.contains(e.relatedTarget) && focusWithin) {
        focusWithin = false;
        if (!hovering && !playerOpen) resume();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause();
      else if (!hovering && !focusWithin && !playerOpen) resume();
      syncBg();
    });

    // Pause rotation and background footage while the cinema overlay is open.
    document.addEventListener("vox:player-open", () => { playerOpen = true; pause(); syncBg(); });
    document.addEventListener("vox:player-close", () => {
      playerOpen = false;
      if (!hovering && !focusWithin) resume();
      syncBg();
    });

    go(0);
  }

  /* ---------------- horizontal rows ---------------- */
  function initRows(posts) {
    const rowsEl = $("#rows");
    if (!rowsEl) return;
    const videoPosts = posts.filter(hasVideo);
    const trending = posts.slice().sort((a, b) => (A.likeCount(b) - A.likeCount(a)) || String(b.date).localeCompare(String(a.date)));

    const configs = [
      { id: "latest", title: "Latest drops", items: videoPosts, target: "All" },
      { id: "kdrama", title: "K-Drama spotlight", items: posts.filter((p) => p.category === "K-Drama"), target: "K-Drama" },
      { id: "trending", title: "Trending now", items: trending, target: "All" },
      { id: "commercial", title: "Commercial & brand spots", items: posts.filter((p) => p.category === "Commercial"), target: "Commercial" },
      { id: "stories", title: "Stories, characters & booth notes", items: posts.filter((p) => ["Character", "Narration", "Audio Drama", "Updates"].includes(p.category)), target: "All" },
    ].filter((r) => r.items.length);

    rowsEl.innerHTML = configs.map((r, ri) => `
      <section class="row reveal" data-row="${r.id}" aria-label="${esc(r.title)}" style="--d:${Math.min(ri, 3) * 50}ms">
        <div class="row-head">
          <h2 class="row-title">
            ${esc(r.title)}
            <a class="row-more" href="#browse" data-row-cat="${esc(r.target)}" aria-label="Browse ${esc(r.title)} in all demos">
              <span class="row-more-text">Explore all</span>
              ${ICON.arrowRight}
            </a>
          </h2>
          <div class="row-arrows">
            <button class="row-arrow" type="button" data-row-prev aria-label="Scroll ${esc(r.title)} left">${ICON.arrowLeft}</button>
            <button class="row-arrow" type="button" data-row-next aria-label="Scroll ${esc(r.title)} right">${ICON.arrowRight}</button>
          </div>
        </div>
        <div class="row-track" data-row-track>${r.items.map((p, i) => makeCard(p, i)).join("")}</div>
      </section>`).join("");

    $$(".row", rowsEl).forEach((row) => {
      const track = $("[data-row-track]", row);
      const prev = $("[data-row-prev]", row), next = $("[data-row-next]", row);
      if (!track) return;
      const step = () => Math.max(240, Math.round(track.clientWidth * 0.8));
      const update = () => {
        const max = track.scrollWidth - track.clientWidth - 2;
        if (prev) prev.disabled = track.scrollLeft <= 2;
        if (next) next.disabled = track.scrollLeft >= max;
      };
      if (prev) prev.addEventListener("click", () => track.scrollBy({ left: -step(), behavior: reduceMotion ? "auto" : "smooth" }));
      if (next) next.addEventListener("click", () => track.scrollBy({ left: step(), behavior: reduceMotion ? "auto" : "smooth" }));
      track.addEventListener("scroll", update, { passive: true });
      window.addEventListener("resize", update);
      requestAnimationFrame(update);
    });

    observeReveals(rowsEl);
    if (A.video) A.video.sync();
  }

  /* ---------------- community wall ---------------- */
  function renderWall(wallEl) {
    const items = [];
    sortedPosts().forEach((p) => {
      getComments(p).forEach((c) => items.push({ name: c.name, text: c.text, date: c.date, post: p }));
    });
    items.sort((a, b) => new Date(b.date) - new Date(a.date));
    const top = items.slice(0, 3);
    wallEl.innerHTML = top.map((c, i) => `
      <article class="wall-card reveal" style="--d:${i * 90}ms">
        <span class="wall-quote-mark" aria-hidden="true">“</span>
        <p class="wall-quote">${esc(c.text)}</p>
        <div class="wall-foot">
          <span class="avatar avatar-sm">${esc(initials(c.name))}</span>
          <div class="wall-person">
            <strong>${esc(c.name)}</strong>
            <span>on <a href="post.html?slug=${esc(c.post.slug)}#comments-section">${esc(c.post.title)}</a></span>
          </div>
          <time>${timeAgo(c.date)}</time>
        </div>
      </article>`).join("");
    observeReveals(wallEl);
  }

  /* ---------------- browse all: filters + search ---------------- */
  function initBrowse(posts) {
    const gridEl = $("#posts-grid"), chipsEl = $("#category-chips"), searchEl = $("#post-search"), countEl = $("#post-count");
    if (!gridEl) return;

    const cats = ["All", ...FILTER_CATS];

    function apply() {
      const list = posts.filter((p) => {
        const inCat = state.cat === "All" || p.category === state.cat;
        const credit = p.credit ? p.credit.title + " " + p.credit.source : "";
        const hay = (p.title + " " + p.excerpt + " " + p.category + " " + (p.glyph || "") + " " + credit).toLowerCase();
        return inCat && (!state.q || hay.includes(state.q));
      });
      gridEl.innerHTML = list.length
        ? list.map((p, i) => makeCard(p, i)).join("")
        : '<div class="empty-state"><strong>No matches yet</strong>Try another category or a shorter search.</div>';
      if (countEl) countEl.textContent = list.length + (list.length === 1 ? " result" : " results");
      observeReveals(gridEl);
      if (A.video) A.video.sync();
    }

    function syncChips() {
      if (!chipsEl) return;
      $$(".chip", chipsEl).forEach((c) => {
        const on = c.dataset.cat === state.cat;
        c.classList.toggle("active", on);
        c.setAttribute("aria-pressed", String(on));
      });
    }

    if (chipsEl) {
      chipsEl.innerHTML = cats.map((c, i) =>
        `<button class="chip${i === 0 ? " active" : ""}" type="button" data-cat="${esc(c)}" aria-pressed="${i === 0}">${esc(c)}</button>`
      ).join("");
      chipsEl.addEventListener("click", (e) => {
        const chip = e.target.closest(".chip");
        if (!chip) return;
        state.cat = chip.dataset.cat;
        syncChips();
        apply();
      });
    }

    setCategory = function (cat) {
      state.cat = cats.includes(cat) ? cat : "All";
      syncChips();
      apply();
    };

    focusSearch = function () {
      if (searchEl) { searchEl.focus({ preventScroll: true }); }
    };

    let searchTimer;
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { state.q = searchEl.value.trim().toLowerCase(); apply(); }, 140);
      });
    }

    apply();
  }

  /* ---------------- header search icon ---------------- */
  function initNavSearch() {
    const link = $("[data-nav-search]");
    const searchEl = $("#post-search");
    if (!link || !searchEl) return;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const browse = $("#browse");
      if (browse) browse.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      setTimeout(focusSearch, reduceMotion ? 0 : 480);
    });
  }

  /* ---------------- boot ---------------- */
  function initHome() {
    const posts = sortedPosts();
    initBillboard(posts);
    initRows(posts);
    initBrowse(posts);
    initNavSearch();

    document.addEventListener("click", (e) => {
      const more = e.target.closest("[data-row-cat]");
      if (more) setCategory(more.dataset.rowCat || "All");
    });

    const wallEl = $("#community-wall");
    if (wallEl) renderWall(wallEl);
  }

  document.addEventListener("DOMContentLoaded", initHome);
})();
