/* VOX — home page: Plex-style billboard, content rows, browse filters, community wall */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, fmtTime, timeAgo, initials, sortedPosts, getComments,
    observeReveals, makeCard, likeButtonHTML, ICON, reduceMotion, hasVideo, isYouTube,
  } = A;

  const BB_DUR = 7000;
  const state = { cat: "All", q: "", sort: "new", type: "all", letter: "all", seriesKind: "all", seriesQ: "" };
  let setCategory = function () {};
  let focusSearch = function () {};

  /* ---------------- owner site controls on the home page ---------------- */
  function applyHomeSettings() {
    const settings = A.getSiteSettings();
    const site = settings.site || {};
    const profile = settings.profile || {};
    const hero = $("#site-hero"), heroTitle = $("#site-hero-title"), heroSub = $("#site-hero-subtitle");
    if (hero && heroTitle) {
      const hasHeadline = !!(site.heroTitle || site.heroSubtitle);
      hero.hidden = !hasHeadline;
      heroTitle.textContent = site.heroTitle || "";
      heroTitle.hidden = !site.heroTitle;
      if (heroSub) {
        heroSub.textContent = site.heroSubtitle || "";
        heroSub.hidden = !site.heroSubtitle;
      }
    }
    const profileEl = $("#owner-profile");
    if (profileEl) {
      const hasProfile = !!(profile.name || profile.tagline || profile.signature);
      profileEl.hidden = !hasProfile;
      if (hasProfile) {
        const avatarEl = $("#owner-profile-avatar");
        if (avatarEl) {
          if (profile.avatar && /^[a-z0-9_./-]+\.(png|jpe?g|webp|gif|avif)$/i.test(profile.avatar) && !profile.avatar.includes("..")) {
            avatarEl.innerHTML = `<img src="${esc(profile.avatar)}" alt="" loading="lazy" decoding="async">`;
          } else if (/^https:\/\//i.test(profile.avatar || "")) {
            avatarEl.innerHTML = `<img src="${esc(profile.avatar)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
          } else {
            avatarEl.textContent = initials(profile.name || A.ownerName);
          }
        }
        const nameEl = $("#owner-profile-name");
        if (nameEl) nameEl.textContent = profile.name || A.ownerName;
        const tagEl = $("#owner-profile-tagline");
        if (tagEl) { tagEl.textContent = profile.tagline || ""; tagEl.hidden = !profile.tagline; }
        const sigEl = $("#owner-profile-signature");
        if (sigEl) { sigEl.textContent = profile.signature || ""; sigEl.hidden = !profile.signature; }
      }
    }
  }

  /* ---------------- billboard carousel ---------------- */
  function initBillboard(posts) {
    const root = $("#billboard");
    const bgs = $("#billboard-bgs"), host = $("#billboard-slides"), dotsEl = $("#billboard-dots");
    if (!root || !bgs || !host || !dotsEl) return;
    const featuredSlug = (A.getSiteSettings().site || {}).featuredSlug || "";
    const videoSlides = posts.filter(hasVideo);
    let slides = videoSlides;
    if (featuredSlug) {
      const pinned = posts.find((p) => p.slug === featuredSlug);
      if (pinned) slides = [pinned].concat(videoSlides.filter((p) => p.slug !== featuredSlug));
    }
    slides = slides.slice(0, 5);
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
      const hasVid = hasVideo(p);
      const pinned = featuredSlug && p.slug === featuredSlug;
      const playLabel = yt ? "Play trailer" : "Play";
      const primaryAction = hasVid
        ? `<button class="btn btn-primary btn-lg bb-play" type="button" data-play="${slug}" data-play-label="${playLabel}" aria-label="Play ${esc(p.title)}">
            <span class="play-icon">${ICON.play}</span><span class="bb-play-label">${playLabel}</span>
          </button>`
        : `<a class="btn btn-primary btn-lg bb-play" href="post.html?slug=${slug}">
            <span class="play-icon">${ICON.pen}</span><span class="bb-play-label">Read the note</span>
          </a>`;
      return `<div class="billboard-slide${i === 0 ? " active" : ""}" data-bb-slide="${i}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${slides.length}: ${esc(p.title)}">
        <p class="bb-kicker"><span class="bb-originals">VOX</span><span class="bb-kicker-sep"></span> ${pinned ? "Pinned to hero" : "Featured"} · ${esc(p.category)}</p>
        <h2 class="bb-title">${esc(p.title).replace(/-/g, "‑")}</h2>
        <div class="bb-meta">
          <span class="bb-badge">${esc(p.category)}</span>
          <span>${fmtDate(p.date)}</span><span class="bb-dot"></span>
          <span>${hasVid ? ((p.credit && p.credit.label) ? esc(p.credit.label) : yt ? "Official trailer" : "Video") + " · " + fmtTime(p.duration) : A.readMins(p) + " min read"}</span><span class="bb-dot"></span>
          <span><span data-like-count="${slug}">${A.likeCount(p)}</span> likes</span>
        </div>
        <p class="bb-desc">${esc(p.excerpt)}</p>
        <div class="bb-actions">
          ${primaryAction}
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
  function initRows(posts, allPostsList) {
    const rowsEl = $("#rows");
    if (!rowsEl) return;
    const allPosts = Array.isArray(allPostsList) ? allPostsList : posts;
    const videoPosts = posts.filter(hasVideo);
    const trending = posts.slice().sort((a, b) => (A.likeCount(b) - A.likeCount(a)) || String(b.date).localeCompare(String(a.date)));
    const byComments = posts.slice().sort((a, b) => (A.commentCount(b) - A.commentCount(a)) || String(b.date).localeCompare(String(a.date)));

    const configs = [
      { id: "latest", title: "Latest drops", items: videoPosts, target: "All" },
      { id: "kdrama", title: "K-Drama spotlight", items: posts.filter((p) => p.category === "K-Drama"), target: "K-Drama" },
      { id: "trending", title: "Trending now", items: trending, target: "All" },
      { id: "discussed", title: "Most discussed", items: byComments, target: "All" },
      { id: "commercial", title: "Commercial & brand spots", items: posts.filter((p) => p.category === "Commercial"), target: "Commercial" },
      { id: "stories", title: "Stories, characters & booth notes", items: posts.filter((p) => ["Character", "Narration", "Audio Drama", "Updates"].includes(p.category)), target: "All" },
    ].filter((r) => r.items.length);

    const hist = A.watchHistory ? A.watchHistory() : {};
    // Episodes are excluded from browse/home rows, but Continue watching and My List resolve them.
    const continueItems = Object.entries(hist)
      .map(([slug, v]) => ({ p: allPosts.find((x) => x.slug === slug), r: Number(v && v.r) || 0, t: Number(v && v.t) || 0 }))
      .filter((x) => x.p && x.r > 0.01 && x.r < 0.98)
      .sort((a, b) => b.t - a.t)
      .slice(0, 10);
    const myItems = (A.myList ? A.myList() : []).map((s) => allPosts.find((p) => p.slug === s)).filter(Boolean);
    const curatedOrder = (A.getSiteSettings().site || {}).top10 || [];
    const curatedTop = curatedOrder.map((slug) => posts.find((p) => p.slug === slug)).filter(Boolean);
    const top10 = curatedTop.concat(trending.filter((p) => !curatedTop.some((c) => c.slug === p.slug))).slice(0, 10);
    function rowHTML(id, title, inner) {
      return `<section class="row reveal" data-row="${id}" aria-label="${esc(title)}">
        <div class="row-head">
          <h2 class="row-title">${esc(title)}</h2>
          <div class="row-arrows">
            <button class="row-arrow" type="button" data-row-prev aria-label="Scroll ${esc(title)} left">${ICON.arrowLeft}</button>
            <button class="row-arrow" type="button" data-row-next aria-label="Scroll ${esc(title)} right">${ICON.arrowRight}</button>
          </div>
        </div>
        <div class="row-track" data-row-track>${inner}</div>
      </section>`;
    }
    let extraRows = "";
    if (continueItems.length) extraRows += rowHTML("continue", "Continue watching", continueItems.map((x) => makeCard(x.p)).join(""));
    if (myItems.length) extraRows += rowHTML("mylist", "My List", myItems.map((p, i) => makeCard(p, i)).join(""));
    if (top10.length) extraRows += rowHTML("top10", "Top 10 today", top10.map((p, i) => `<div class="top10-item"><span class="top10-num" aria-hidden="true">${i + 1}</span>${makeCard(p, i)}</div>`).join(""));

    rowsEl.innerHTML = extraRows + configs.map((r, ri) => `
      <section class="row reveal" data-row="${r.id}" aria-label="${esc(r.title)}" style="--d:${Math.min(ri, 3) * 50}ms">
        <div class="row-head">
          <h2 class="row-title">
            ${esc(r.title)}
            <a class="row-more" href="#browse" data-row-cat="${esc(r.target)}" aria-label="Browse ${esc(r.title)} in all videos">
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

    const contHead = $('[data-row="continue"] .row-head', rowsEl);
    if (contHead && continueItems.length) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn btn-ghost btn-sm";
      clearBtn.dataset.clearHistory = "1";
      clearBtn.textContent = "Clear";
      contHead.appendChild(clearBtn);
    }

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

    continueItems.forEach((x) => {
      $$(`[data-bar="${x.p.slug}"]`).forEach((el) => { el.style.width = (x.r * 100) + "%"; });
    });
    $$('[data-row="continue"] a[href*="post.html?slug="]').forEach((a) => {
      const it = continueItems.find((x) => a.href.indexOf("slug=" + x.p.slug) >= 0);
      if (it && a.href.indexOf("&t=") < 0) a.href += "&t=" + Math.round(it.r * (it.p.duration || 0));
    });

    observeReveals(rowsEl);
    if (A.video) A.video.sync();
  }

  /* ---------------- community wall ---------------- */
  async function renderWall(wallEl) {
    const items = [];
    const remote = await A.fetchCommunityWall();
    const postsNow = A.allPosts();
    if (Array.isArray(remote) && remote.length) {
      remote.forEach((c) => {
        const post = postsNow.find((p) => p.slug === c.slug);
        if (post) items.push({ name: c.name, text: c.text, date: c.date, post, owner: !!c.owner, featured: !!c.featured });
      });
    }
    if (!items.length) {
      sortedPosts().forEach((p) => {
        getComments(p).forEach((c) => items.push({ name: c.name, text: c.text, date: c.date, post: p, owner: !!c.owner }));
      });
      items.sort((a, b) => new Date(b.date) - new Date(a.date));
    }
    const top = items.slice(0, 3);
    if (!top.length) {
      wallEl.innerHTML = '<div class="empty-state"><strong>No comments yet</strong>Sign in with Google on any post to start the conversation.</div>';
      return;
    }
    wallEl.innerHTML = top.map((c, i) => `
      <article class="wall-card reveal${c.featured ? " wall-featured" : ""}" style="--d:${i * 90}ms">
        <span class="wall-quote-mark" aria-hidden="true">“</span>
        <p class="wall-quote">${esc(c.text)}</p>
        <div class="wall-foot">
          <span class="avatar avatar-sm">${esc(initials(c.name))}</span>
          <div class="wall-person">
            <strong>${esc(c.name)}${c.owner ? ' <span class="owner-badge">Owner</span>' : ""}</strong>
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

    const initialQ = (new URLSearchParams(location.search).get("q") || "").trim();
    if (initialQ) {
      state.q = initialQ.toLowerCase();
      if (searchEl) searchEl.value = initialQ;
    }

    const cats = ["All", ...Array.from(new Set(posts.map((p) => p.category)))];

    function apply() {
      let list = posts.filter((p) => {
        const inCat = state.cat === "All" || p.category === state.cat;
        const inType = state.type === "all" || (state.type === "video" ? hasVideo(p) : !hasVideo(p));
        const inLetter = state.letter === "all" || (state.letter === "#" ? !/^[a-z]/i.test(p.title) : p.title.toLowerCase().startsWith(state.letter));
        const credit = p.credit ? p.credit.title + " " + p.credit.source : "";
        const hay = (p.title + " " + p.excerpt + " " + p.category + " " + (p.glyph || "") + " " + credit).toLowerCase();
        return inCat && inType && inLetter && (!state.q || hay.includes(state.q));
      });
      if (state.sort === "liked") list = list.slice().sort((a, b) => (A.likeCount(b) - A.likeCount(a)) || String(b.date).localeCompare(String(a.date)));
      else if (state.sort === "az") list = list.slice().sort((a, b) => a.title.localeCompare(b.title));
      else if (state.sort === "short") list = list.slice().sort((a, b) => (a.duration || 0) - (b.duration || 0));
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

    /* Sort + Surprise tools */
    const controlsEl = searchEl && searchEl.closest(".controls");
    if (controlsEl) {
      const tools = document.createElement("div");
      tools.className = "browse-tools";
      tools.innerHTML = `
        <label class="sort-wrap">Sort
          <select id="post-sort" aria-label="Sort titles">
            <option value="new">Newest</option>
            <option value="liked">Most liked</option>
            <option value="az">A–Z</option>
            <option value="short">Shortest</option>
          </select>
        </label>
        <label class="sort-wrap">Type
          <select id="post-type" aria-label="Filter by type">
            <option value="all">All titles</option>
            <option value="video">Video only</option>
            <option value="note">Booth notes</option>
          </select>
        </label>
        <button class="btn btn-ghost btn-sm" type="button" id="surprise-btn">${ICON.dice}<span>Surprise me</span></button>`;
      controlsEl.appendChild(tools);
      const trend = document.createElement("div");
      trend.className = "trend-row";
      trend.innerHTML = '<span class="trend-label">Trending searches</span>' + ["K-Drama", "brand", "narration", "character", "booth"].map((t) => `<button type="button" class="trend-chip" data-trend="${esc(t)}">${esc(t)}</button>`).join("");
      controlsEl.appendChild(trend);
      trend.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-trend]");
        if (!chip || !searchEl) return;
        searchEl.value = chip.dataset.trend;
        state.q = chip.dataset.trend.toLowerCase();
        apply();
      });
      const letters = document.createElement("div");
      letters.className = "letter-row";
      letters.setAttribute("aria-label", "Filter by first letter");
      const letterList = ["all", "#"].concat("abcdefghijklmnopqrstuvwxyz".split(""));
      letters.innerHTML = letterList.map((l) => `<button type="button" class="letter-chip${l === "all" ? " active" : ""}" data-letter="${l}">${l === "all" ? "All" : (l === "#" ? "#" : l.toUpperCase())}</button>`).join("");
      controlsEl.appendChild(letters);
      letters.addEventListener("click", (e) => {
        const b = e.target.closest("[data-letter]");
        if (!b) return;
        state.letter = b.dataset.letter;
        $$(".letter-chip", letters).forEach((c) => c.classList.toggle("active", c === b));
        apply();
      });
      const sortEl = tools.querySelector("#post-sort");
      if (sortEl) sortEl.addEventListener("change", () => { state.sort = sortEl.value; apply(); });
      const typeEl = tools.querySelector("#post-type");
      if (typeEl) typeEl.addEventListener("change", () => { state.type = typeEl.value; apply(); });
      const surpriseBtn = tools.querySelector("#surprise-btn");
      if (surpriseBtn) surpriseBtn.addEventListener("click", () => {
        const pool = posts.filter(hasVideo);
        const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : posts[Math.floor(Math.random() * posts.length)];
        if (pick) location.href = "post.html?slug=" + encodeURIComponent(pick.slug);
      });
    }

    /* Search suggestions */
    const searchWrap = searchEl && searchEl.closest(".search-wrap");
    let suggestEl = null;
    if (searchWrap) {
      suggestEl = document.createElement("div");
      suggestEl.className = "search-suggest";
      suggestEl.hidden = true;
      searchWrap.appendChild(suggestEl);
    }
    function renderSuggest(raw) {
      if (!suggestEl) return;
      const q = String(raw || "").trim().toLowerCase();
      if (!q) { suggestEl.hidden = true; return; }
      const matches = posts.filter((p) => (p.title + " " + p.category + " " + p.excerpt).toLowerCase().includes(q))
        .sort((a, b) => (Number(b.title.toLowerCase().includes(q)) - Number(a.title.toLowerCase().includes(q))))
        .slice(0, 6);
      if (!matches.length) { suggestEl.hidden = true; return; }
      suggestEl.innerHTML = matches.map((p) => `
        <a class="suggest-item" href="post.html?slug=${esc(p.slug)}">
          ${p.poster ? `<img src="${esc(p.poster)}" alt="" width="64" height="36" loading="lazy" decoding="async">` : `<span class="suggest-glyph">${esc((p.glyph || "V").slice(0, 2))}</span>`}
          <span class="suggest-text"><strong>${esc(p.title)}</strong><small>${esc(p.category)} · ${esc(String(p.date || "").slice(0, 4))}${hasVideo(p) ? " · " + fmtTime(p.duration) : ""}</small></span>
        </a>`).join("");
      suggestEl.hidden = false;
    }
    let searchTimer;
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        renderSuggest(searchEl.value);
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { state.q = searchEl.value.trim().toLowerCase(); apply(); }, 140);
      });
      searchEl.addEventListener("focus", () => renderSuggest(searchEl.value));
      searchEl.addEventListener("keydown", (e) => { if (e.key === "Escape" && suggestEl) suggestEl.hidden = true; });
      document.addEventListener("mousedown", (e) => {
        if (suggestEl && searchWrap && !searchWrap.contains(e.target)) suggestEl.hidden = true;
      });
    }

    apply();
    if (initialQ) setTimeout(() => {
      const browse = $("#browse");
      if (browse && browse.scrollIntoView) browse.scrollIntoView({ block: "start" });
    }, 30);
  }

  /* ---------------- header search icon ---------------- */
  function initNavSearch() {
    const link = $("[data-nav-search]");
    const searchEl = $("#post-search");
    if (!link || !searchEl) return;
    searchEl.setAttribute("aria-keyshortcuts", "/");
    searchEl.title = "Tip: press / anywhere on this page to jump to search";
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const browse = $("#browse");
      if (browse) browse.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      setTimeout(focusSearch, reduceMotion ? 0 : 480);
    });
  }

  /* ---------------- boot ---------------- */
  /* ---------------- TV series index (series + trailer collections) ---------------- */
  function initSeriesIndex() {
    const grid = $("#series-grid"), pill = $("#series-count"), chips = $("#series-filter-chips");
    const searchEl = $("#series-search"), emptyEl = $("#series-empty");
    if (!grid || !A.allSeries) return;
    const all = A.allSeries();
    const fullCount = all.filter((s) => s.kind === "full").length;
    const collectionCount = all.length - fullCount;

    function kindLabel(s) {
      return s.kind === "collection" ? "trailers clips" : "full series episodes sinhala dubbed korean drama";
    }
    function haystack(s) {
      return [s.name, s.altName, s.channel, s.format, s.year, kindLabel(s), s.blurb || ""].join(" ").toLowerCase();
    }
    function matches(s) {
      if (state.seriesKind === "full" && s.kind !== "full") return false;
      if (state.seriesKind === "collection" && s.kind !== "collection") return false;
      if (state.seriesQ && !haystack(s).includes(state.seriesQ)) return false;
      return true;
    }
    function renderGrid() {
      const visible = all.filter(matches);
      grid.innerHTML = visible.map((s, i) => A.seriesTileHTML(s, i)).join("");
      if (emptyEl) emptyEl.hidden = visible.length > 0;
      if (A.observeReveals) A.observeReveals(grid);
      if (pill) {
        pill.textContent = (state.seriesKind === "all" && !state.seriesQ)
          ? `${all.length} series`
          : `${visible.length} of ${all.length}`;
      }
    }

    if (chips) {
      const defs = [
        { id: "all", label: `All (${all.length})` },
        { id: "full", label: `Full episodes (${fullCount})` },
        { id: "collection", label: `Trailers & clips (${collectionCount})` },
      ];
      chips.innerHTML = defs.map((d) => `<button class="chip${d.id === state.seriesKind ? " active" : ""}" type="button" data-series-kind="${d.id}" aria-pressed="${d.id === state.seriesKind}">${esc(d.label)}</button>`).join("");
      chips.addEventListener("click", (e) => {
        const b = e.target.closest("[data-series-kind]");
        if (!b) return;
        state.seriesKind = b.dataset.seriesKind;
        $$(".chip", chips).forEach((c) => {
          const on = c === b;
          c.classList.toggle("active", on);
          c.setAttribute("aria-pressed", String(on));
        });
        renderGrid();
      });
    }
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        state.seriesQ = searchEl.value.trim().toLowerCase();
        renderGrid();
      });
    }
    renderGrid();
  }

  function initHome() {
    applyHomeSettings();
    const posts = A.feedPosts ? A.feedPosts() : sortedPosts();
    const allPosts = A.allPosts ? A.allPosts() : posts;
    initBillboard(posts);
    initRows(posts, allPosts);
    initSeriesIndex();
    initBrowse(posts);
    initNavSearch();

    document.addEventListener("click", (e) => {
      const clearHist = e.target.closest("[data-clear-history]");
      if (clearHist) {
        A.store.remove("vox_history");
        initRows(posts, allPosts);
        A.toast("Watch history cleared.");
        return;
      }
      const more = e.target.closest("[data-row-cat]");
      if (more) setCategory(more.dataset.rowCat || "All");
    });

    const wallEl = $("#community-wall");
    if (wallEl) renderWall(wallEl);
    window.addEventListener("vox:settings-change", applyHomeSettings);
  }

  document.addEventListener("DOMContentLoaded", () => {
    Promise.all([A.loadSharedPosts(), A.loadSiteSettings(), A.fetchCommentCounts()]).then(initHome);
  });
})();
