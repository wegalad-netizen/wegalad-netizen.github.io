/* VOX — single post page: player, TOC, comments, share, related */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, fmtTime, timeAgo, initials, getPost, sortedPosts, readMins,
    getComments, store, likeButtonHTML, coverHTML, makeVideoEmbed, makeCard,
    hasVideo, isYouTube, observeReveals, toast, ICON,
    isOwner, ownerName, ownerLogout, sanitizeHTML, safeMediaUrl,
    currentCommenter, signOutUser, mountGoogleButton,
    fetchComments, submitComment, trackEvent,
    isEpisode, seriesBySlug, seriesWatchInfo, seriesHubURL, episodeShortLabel,
  } = A;

  function initComments(post) {
    const listEl = $("#comment-list"), form = $("#comment-form"), countEl = $("#comment-count"), hint = $("#comment-hint");
    if (!listEl || !form) return;
    const textEl = $("#comment-text"), identityEl = $("#comment-identity");
    const signinEl = $("#comment-signin"), googleSlot = $("#comment-google-slot");

    function isOwnerComment(c) {
      return !!(c && c.owner);
    }
    function isAdminComment(c) {
      return !!(c && c.admin && !c.owner);
    }

    function avatarHTML(name, picture, extraClass) {
      const pic = safeMediaUrl(picture || "");
      const inner = /^https:\/\//i.test(pic)
        ? `<img class="avatar-img" src="${esc(pic)}" alt="" referrerpolicy="no-referrer" loading="lazy">`
        : esc(initials(name));
      return `<span class="avatar${extraClass ? " " + extraClass : ""}">${inner}</span>`;
    }

    function syncAuthUI() {
      const who = currentCommenter();
      const signedIn = !!who;
      form.hidden = !signedIn;
      if (signinEl) signinEl.hidden = signedIn;
      if (identityEl && who) {
        const isOwnerIdentity = !!who.owner;
        const isAdminIdentity = !!who.admin && !isOwnerIdentity;
        const label = isOwnerIdentity ? "Owner · posting with owner badge" : (isAdminIdentity ? "Admin · posting with admin badge" : "Signed in");
        identityEl.innerHTML = `
          ${avatarHTML(who.name, who.picture, isOwnerIdentity ? "avatar-owner" : (isAdminIdentity ? "avatar-admin" : ""))}
          <div><strong>${esc(who.name)}</strong><span>${esc(label)}</span></div>
          <button class="identity-signout" type="button" id="comment-signout">Sign out</button>`;
      }
    }

    function render() {
      const items = getComments(post).slice().sort((a, b) => (Number(!!b.pinned) - Number(!!a.pinned)) || (new Date(b.date) - new Date(a.date)));
      const label = items.length + (items.length === 1 ? " comment" : " comments");
      if (countEl) countEl.textContent = label;
      const mc = $("#meta-comments"); if (mc) mc.textContent = label;
      const quick = $(".post-actions .pill-link[href='#comments-section'] span"); if (quick) quick.textContent = label;
      if (!items.length) {
        listEl.innerHTML = '<li class="comment-empty">No comments yet. Sign in with Google and start the conversation.</li>';
        return;
      }
      listEl.innerHTML = items.map((c) => {
        const ownerComment = isOwnerComment(c);
        const adminComment = isAdminComment(c);
        const badge = ownerComment
          ? '<span class="owner-badge">Owner</span>'
          : (adminComment ? '<span class="admin-badge">Admin</span>' : "");
        const pinned = c.pinned ? '<span class="pin-badge">Pinned</span>' : "";
        return `
        <li class="comment${c.local ? " comment-local" : ""}${adminComment ? " comment-admin" : ""}${ownerComment ? " comment-owner" : ""}${c.pinned ? " comment-pinned" : ""}">
          ${avatarHTML(c.name, c.picture, ownerComment ? "avatar-owner" : (adminComment ? "avatar-admin" : ""))}
          <div class="comment-main">
            <div class="comment-meta">
              <strong>${esc(c.name)}</strong>${badge}${pinned}
              <span class="sep"></span><time datetime="${esc(c.date)}">${timeAgo(c.date)}</time>
            </div>
            <p>${esc(c.text)}</p>
          </div>
        </li>`;
      }).join("");
    }
    render();
    fetchComments(post.slug).then((list) => { if (Array.isArray(list) && list.length) render(); });
    syncAuthUI();
    if (googleSlot) mountGoogleButton(googleSlot);

    window.addEventListener("vox:auth-change", syncAuthUI);
    window.addEventListener("vox:owner-change", syncAuthUI);
    window.addEventListener("storage", (e) => {
      if (e.key === "vox_user_session" || e.key === "vox_owner_session") syncAuthUI();
    });

    if (identityEl) {
      identityEl.addEventListener("click", (e) => {
        if (!e.target.closest("#comment-signout")) return;
        ownerLogout();
        signOutUser();
        syncAuthUI();
        toast("Signed out.");
      });
    }

    form.addEventListener("input", (e) => {
      if (e.target.classList) e.target.classList.remove("invalid");
      if (hint && hint.classList.contains("error")) hint.classList.remove("error");
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const who = currentCommenter();
      if (!who) {
        syncAuthUI();
        if (hint) { hint.textContent = "Sign in with Google to post a comment."; hint.classList.add("error"); hint.classList.remove("ok"); }
        toast("Sign in with Google to post a comment.");
        return;
      }
      const text = textEl.value.trim();
      let err = "";
      if (text.length < 2) err = "Please write a comment first.";
      else if (text.length > 600) err = "Comments are limited to 600 characters.";
      if (err) {
        if (hint) { hint.textContent = err; hint.classList.add("error"); hint.classList.remove("ok"); }
        textEl.classList.add("invalid");
        textEl.focus();
        return;
      }
      const isOwnerPost = !!who.owner;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const comment = await submitComment(post.slug, text);
        textEl.value = "";
        render();
        const shown = comment && comment.owner ? "Owner" : (comment && comment.admin ? "Admin" : "");
        if (hint) {
          hint.textContent = isOwnerPost
            ? "Comment posted as " + ownerName + "."
            : (shown === "Admin" ? "Comment posted with your admin badge." : "Thanks! Your comment is live below.");
          hint.classList.remove("error");
          hint.classList.add("ok");
        }
        const first = listEl.querySelector(".comment-owner") || listEl.firstElementChild;
        if (first && first.classList.contains("comment")) {
          first.classList.add("fresh");
          first.scrollIntoView({ behavior: A.reduceMotion ? "auto" : "smooth", block: "nearest" });
        }
        toast(isOwnerPost ? "Comment posted as " + ownerName + "." : "Comment posted — thanks for joining in!");
      } catch (error) {
        const message = (error && error.message) || "Could not post your comment. Try again.";
        if (hint) { hint.textContent = message; hint.classList.add("error"); hint.classList.remove("ok"); }
        toast(message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function initTocSpy() {
    const links = $$("#toc a");
    if (!links.length) return;
    links[0].classList.add("active");
    if (!("IntersectionObserver" in window)) return;
    const map = new Map(links.map((a) => [a.dataset.toc, a]));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          links.forEach((l) => l.classList.remove("active"));
          const a = map.get(en.target.id);
          if (a) a.classList.add("active");
        }
      });
    }, { rootMargin: "-100px 0px -62% 0px", threshold: 0 });
    map.forEach((a, id) => { const h = document.getElementById(id); if (h) io.observe(h); });
  }

  function initReadingProgress() {
    const bar = $("#reading-progress");
    if (!bar) return;
    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
      bar.style.width = pct + "%";
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  function initPostPage() {
    const params = new URLSearchParams(location.search);
    const requestedSlug = params.get("slug") || (document.body && document.body.dataset.slug) || "";
    const foundPost = getPost(requestedSlug);
    const post = foundPost || ((A.feedPosts ? A.feedPosts() : sortedPosts())[0]);
    const headEl = $("#post-head"), coverEl = $("#post-cover"), playerEl = $("#post-player");
    const contentEl = $("#post-content"), sidebarEl = $("#post-sidebar"), relatedEl = $("#related-grid");
    if (!post || !headEl || !contentEl) return;

    const notFound = !!(requestedSlug && !foundPost);
    const templateOnly = !requestedSlug;
    const staticCanonical = document.body && document.body.dataset.canonical;
    const canonicalPath = (notFound || templateOnly) ? "/post" : (staticCanonical || A.canonicalPostPath(post));
    if (A.setSEO && A.postSEO) {
      const seoExtra = notFound ? {
        title: "Post not found — VOX Voice-Over Team",
        description: "This VOX post could not be found. Browse videos, K-Drama series and booth notes on the VOX website.",
        image: "/video/neon-horizons.jpg",
        robots: "noindex, follow",
        jsonLd: null,
      } : (templateOnly ? { robots: "noindex, follow" } : {});
      A.setSEO(A.postSEO(post, canonicalPath, seoExtra));
    } else {
      document.title = post.title + " — VOX";
      const metaDesc = $('meta[name="description"]');
      if (metaDesc) metaDesc.setAttribute("content", post.excerpt);
    }
    trackEvent("view", post.slug);
    const ownersPick = A.isOwnersPick && A.isOwnersPick(post);

    const totalComments = getComments(post).length;
    const isVideoPost = hasVideo(post);
    const series = isEpisode(post) ? seriesBySlug(post.seriesSlug) : null;
    const episodeLabel = isEpisode(post) ? String(post.epLabel || "Episode") : "";
    const metaType = isEpisode(post)
      ? `Sinhala Dubbed · ${esc(episodeLabel)} · ${fmtTime(post.duration)}`
      : isVideoPost
        ? (((post.credit && post.credit.label) ? esc(post.credit.label) + " · " : isYouTube(post) ? "Official trailer · " : "Video clip · ")) + fmtTime(post.duration)
        : readMins(post) + " min read";
    const authorLabel = post.custom ? (post.author || ownerName) : "VOX";
    const authorInitials = initials(authorLabel);

    const seriesEps = series && A.seriesPosts ? A.seriesPosts(post) : [];
    const epIndex = seriesEps.findIndex((p) => p.slug === post.slug);
    const prevEp = epIndex > 0 ? seriesEps[epIndex - 1] : null;
    const nextEp = epIndex >= 0 ? (seriesEps[epIndex + 1] || null) : null;
    const watchInfo = series ? seriesWatchInfo(series) : null;
    const railPct = watchInfo ? Math.round((watchInfo.progress || 0) * 100) : 0;
    const railPos = `Episode ${epIndex + 1} of ${seriesEps.length}${railPct ? ` <span class="sep"></span> ${railPct}% watched` : ""}`;
    const railSub = new RegExp("^Episode\\s+" + (epIndex + 1) + "$", "i").test(episodeLabel)
      ? railPos
      : `${esc(episodeLabel)} <span class="sep"></span> ${railPos}`;
    const seriesRail = series ? `
      <div class="series-rail" aria-label="Series navigation">
        <a class="series-rail-main" href="${seriesHubURL(series)}">
          <span class="series-rail-poster"><img src="${esc(series.poster)}" alt="" width="640" height="360" loading="eager" decoding="async"></span>
          <span class="series-rail-copy">
            <span class="series-rail-kicker">Korean drama · Sinhala dubbed</span>
            <strong class="series-rail-name">${esc(series.name)}</strong>
            <span class="series-rail-sub">${railSub}</span>
            ${railPct ? `<span class="series-rail-bar" aria-hidden="true"><i style="width:${Math.min(100, railPct)}%"></i></span>` : ""}
          </span>
        </a>
        <div class="series-rail-actions">
          ${prevEp ? `<a class="btn btn-ghost btn-sm" href="post.html?slug=${esc(prevEp.slug)}" aria-label="Previous episode: ${esc(prevEp.epLabel || prevEp.title)}">${ICON.arrowLeft}<span>Prev episode</span></a>` : ""}
          ${nextEp ? `<a class="btn btn-ghost btn-sm" href="post.html?slug=${esc(nextEp.slug)}" aria-label="Next episode: ${esc(nextEp.epLabel || nextEp.title)}"><span>Next episode</span>${ICON.arrowRight}</a>` : ""}
          <a class="btn btn-primary btn-sm" href="${seriesHubURL(series)}"><span>All episodes</span>${ICON.arrowRight}</a>
        </div>
      </div>` : "";

    headEl.innerHTML = `
      <span class="tag tag-static" data-cat="${esc(post.category)}">${esc(post.category)}</span>
      ${ownersPick ? '<span class="pick-badge pick-badge-lg">Owner’s Pick</span>' : ""}
      <h1 class="post-title">${esc(post.title)}</h1>
      <p class="post-excerpt">${esc(post.excerpt)}</p>
      <div class="post-meta">
        <span class="author-chip"><span class="mini-avatar">${esc(authorInitials)}</span> ${esc(authorLabel)}</span>
        <span class="sep"></span><span>${fmtDate(post.date)}</span>
        <span class="sep"></span><span>${metaType}</span>
        <span class="sep"></span><span id="meta-comments">${totalComments} comments</span>
      </div>${seriesRail}`;
    if (coverEl) {
      coverEl.innerHTML = isVideoPost ? "" : coverHTML(post);
      coverEl.hidden = isVideoPost;
    }
    playerEl.innerHTML = isVideoPost ? makeVideoEmbed(post) : "";
    contentEl.innerHTML = post.custom ? sanitizeHTML(post.content) : post.content;

    // Build table of contents from H2s
    const headings = $$("h2", contentEl);
    headings.forEach((h, i) => { h.id = "section-" + (i + 1); });

    sidebarEl.innerHTML = `
      ${headings.length ? `<nav class="side-card" aria-label="On this page">
        <h3>On this page</h3>
        <ul class="toc" id="toc">${headings.map((h, i) => `<li><a href="#section-${i + 1}" data-toc="section-${i + 1}">${esc(h.textContent)}</a></li>`).join("")}</ul>
      </nav>` : ""}
      <div class="side-card">
        <h3>Share this</h3>
        <div class="share-row">
          <button class="share-btn" data-copy-link type="button">${ICON.copy}<span>Copy</span></button>
          <a class="share-btn" data-share="whatsapp" target="_blank" rel="noopener noreferrer">${ICON.whatsapp}<span>WhatsApp</span></a>
          <a class="share-btn" data-share="x" target="_blank" rel="noopener noreferrer">${ICON.x}<span>Post</span></a>
        </div>
      </div>
      <div class="side-card side-cta">
        <h3>Need a voice like this?</h3>
        <p>Custom reads in studio quality, delivered in as little as 24 hours.</p>
        <a class="btn btn-primary btn-sm" href="hire.html#brief">Post a project ${ICON.arrowRight}</a>
      </div>`;

    // Quick action row under the cover / player
    const actionsEl = document.createElement("div");
    actionsEl.className = "post-actions";
    actionsEl.innerHTML = `
      ${likeButtonHTML(post, "like-btn-lg")}
      <button class="pill-link${A.inMyList(post.slug) ? " active" : ""}" type="button" data-mylist data-mylist-slug="${esc(post.slug)}" aria-pressed="${A.inMyList(post.slug)}">${ICON.bookmark}<span>${A.inMyList(post.slug) ? "In My List" : "My List"}</span></button>
      ${isVideoPost ? `<button class="pill-link" type="button" data-theater aria-pressed="false">${ICON.fullscreen}<span>Theater</span></button>` : ""}
      ${isVideoPost && !isYouTube(post) && post.video ? `<a class="pill-link" href="${esc(post.video)}" download>${ICON.download}<span>Download</span></a>` : ""}
      <a class="pill-link" href="#comments-section">${ICON.comment}<span>${totalComments} comments</span></a>
      <button class="pill-link" type="button" data-copy-link>${ICON.copy}<span>Copy link</span></button>`;
    (isVideoPost ? playerEl : coverEl).insertAdjacentElement("afterend", actionsEl);
    const theaterBtn = actionsEl.querySelector("[data-theater]");
    if (theaterBtn) {
      const setTheater = (on) => {
        document.body.classList.toggle("lights-off", on);
        theaterBtn.setAttribute("aria-pressed", String(on));
        theaterBtn.classList.toggle("active", on);
      };
      theaterBtn.addEventListener("click", () => setTheater(!document.body.classList.contains("lights-off")));
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") setTheater(false); });
    }
    const myBtn = actionsEl.querySelector("[data-mylist]");
    if (myBtn) myBtn.addEventListener("click", () => {
      const on = A.toggleMyList(post.slug);
      myBtn.classList.toggle("active", on);
      myBtn.setAttribute("aria-pressed", String(on));
      const sp = myBtn.querySelector("span");
      if (sp) sp.textContent = on ? "In My List" : "My List";
      toast(on ? "Added to My List." : "Removed from My List.");
    });

    /* Resume position + watch progress + Up Next */
    const feedOrdered = A.feedPosts ? A.feedPosts() : sortedPosts().filter((p) => !isEpisode(p));
    let prevPost = null, nextPost = null, endOfSeries = false;
    if (isEpisode(post)) {
      // Episodes stay inside their series: previous/next episode and autoplay the next one.
      prevPost = prevEp;
      nextPost = nextEp;
      endOfSeries = !nextPost && !!series;
    } else {
      const idx = feedOrdered.findIndex((p) => p.slug === post.slug);
      nextPost = feedOrdered.length ? feedOrdered[(idx + 1) % feedOrdered.length] : null;
      prevPost = idx > 0 ? feedOrdered[idx - 1] : null;
    }
    let upTimer = null;
    const upEl = document.createElement("div");
    upEl.className = "up-next";
    upEl.hidden = true;
    if (nextPost) {
      upEl.innerHTML = `
        <span class="up-next-label">${isEpisode(post) ? "Next episode" : "Up next"}</span>
        <a class="up-next-title" href="post.html?slug=${esc(nextPost.slug)}">${esc(nextPost.title)}</a>
        <span class="up-next-count" aria-live="polite"></span>
        <button class="btn btn-ghost btn-sm" type="button" data-up-autoplay>Autoplay: ${A.store.get("vox_autoplay", true) ? "On" : "Off"}</button>
        <button class="btn btn-ghost btn-sm" type="button" data-up-cancel>Stay here</button>`;
      actionsEl.insertAdjacentElement("afterend", upEl);
      const cancelBtn = upEl.querySelector("[data-up-cancel]");
      if (cancelBtn) cancelBtn.addEventListener("click", cancelUpNext);
      const autoBtn = upEl.querySelector("[data-up-autoplay]");
      if (autoBtn) autoBtn.addEventListener("click", () => {
        const next = !A.store.get("vox_autoplay", true);
        A.store.set("vox_autoplay", next);
        autoBtn.textContent = "Autoplay: " + (next ? "On" : "Off");
        if (!next) cancelUpNext();
        toast(next ? "Autoplay on — the next episode starts automatically." : "Autoplay off.");
      });
    } else if (endOfSeries && series) {
      upEl.className = "up-next up-next-end";
      upEl.innerHTML = `
        <span class="up-next-label">Series complete</span>
        <span class="up-next-title">You reached the final episode of ${esc(series.name)}.</span>
        <a class="btn btn-ghost btn-sm" href="${seriesHubURL(series)}">Episode guide ${ICON.arrowRight}</a>`;
      upEl.hidden = false;
      actionsEl.insertAdjacentElement("afterend", upEl);
    }
    function cancelUpNext() {
      if (upTimer) { clearInterval(upTimer); upTimer = null; }
      upEl.hidden = true;
    }
    function showUpNext() {
      if (!nextPost || A.reduceMotion || !A.store.get("vox_autoplay", true)) return;
      cancelUpNext();
      let n = 5;
      const countEl = upEl.querySelector(".up-next-count");
      if (!countEl) return;
      upEl.hidden = false;
      countEl.textContent = "Starting in " + n + "…";
      upTimer = setInterval(() => {
        n -= 1;
        if (n <= 0) {
          cancelUpNext();
          location.href = "post.html?slug=" + encodeURIComponent(nextPost.slug);
          return;
        }
        countEl.textContent = "Starting in " + n + "…";
      }, 1000);
    }
    const startAt = Math.max(0, Number(params.get("t")) || 0);
    const inlineVid = document.getElementById("post-video");
    if (startAt > 0) {
      if (inlineVid) {
        inlineVid.addEventListener("loadedmetadata", () => {
          try {
            const dur = inlineVid.duration || 0;
            inlineVid.currentTime = dur > 0 ? Math.min(startAt, Math.max(0, dur - 0.25)) : startAt;
          } catch (e) { /* ignore */ }
        }, { once: true });
      } else if (A.video && A.video.setResume) {
        A.video.setResume(post.slug, startAt);
      }
    }
    if (inlineVid) {
      let lastPct = -1;
      inlineVid.addEventListener("timeupdate", () => {
        const d = inlineVid.duration || 0;
        if (!(d > 0)) return;
        const pct = Math.round((inlineVid.currentTime / d) * 100);
        if (pct !== lastPct) { lastPct = pct; A.recordWatch(post.slug, inlineVid.currentTime / d); }
      });
      inlineVid.addEventListener("play", () => {
        cancelUpNext();
        trackEvent("play", post.slug);
      });
      inlineVid.addEventListener("pause", () => {
        const secs = Math.round(inlineVid.currentTime || 0);
        if (secs > 0 && !inlineVid.ended) trackEvent("watch", post.slug, Math.min(secs, 14400));
      });
      inlineVid.addEventListener("ended", () => { A.recordWatch(post.slug, 1); showUpNext(); });
    }
    // Overlay events now bubble from document to window (video.js emit uses bubbles: true).
    window.addEventListener("vox:pause", (e) => {
      if (e.detail && e.detail.slug === post.slug && e.detail.ended) showUpNext();
    });
    window.addEventListener("vox:play", (e) => {
      if (e.detail && e.detail.slug === post.slug) cancelUpNext();
    });

    /* Previous / next navigation */
    {
      const nav = document.createElement("nav");
      nav.className = "prev-next";
      nav.setAttribute("aria-label", isEpisode(post) ? "More episodes in this series" : "More to watch");
      const prevLabel = isEpisode(post) ? "Previous episode" : "Previous";
      const nextLabel = isEpisode(post) ? "Next episode" : "Next up";
      const prevHTML = prevPost
        ? `<a class="pn-link" href="post.html?slug=${esc(prevPost.slug)}"><span>${prevLabel}</span><strong>${esc(prevPost.title)}</strong></a>`
        : '<span class="pn-spacer"></span>';
      const nextHTML = nextPost
        ? `<a class="pn-link pn-next" href="post.html?slug=${esc(nextPost.slug)}"><span>${nextLabel}</span><strong>${esc(nextPost.title)}</strong></a>`
        : (endOfSeries && series
          ? `<a class="pn-link pn-next" href="${seriesHubURL(series)}"><span>Series guide</span><strong>${esc(series.name)} — all episodes</strong></a>`
          : '<span class="pn-spacer"></span>');
      nav.innerHTML = prevHTML + nextHTML;
      contentEl.insertAdjacentElement("afterend", nav);
    }

    // Share links
    const url = location.href;
    const wa = $('[data-share="whatsapp"]', sidebarEl);
    if (wa) wa.href = "https://wa.me/?text=" + encodeURIComponent(post.title + " — " + url);
    const xs = $('[data-share="x"]', sidebarEl);
    if (xs) xs.href = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(post.title) + "&url=" + encodeURIComponent(url);

    // Related posts (same category first; full-episode catalogue stays in its own guide)
    if (relatedEl) {
      const others = feedOrdered.filter((p) => p.slug !== post.slug);
      const related = others
        .slice()
        .sort((a, b) => (Number(b.category === post.category)) - (Number(a.category === post.category)))
        .slice(0, 3);
      relatedEl.innerHTML = related.map((p, i) => makeCard(p, i)).join("");
    }

    // Episode list for this post's series (trailers, clips, or the full dubbed run)
    const epSection = $("#series-episodes"), epListEl = $("#series-episodes-list");
    if (epSection && epListEl && post.series && A.seriesPosts) {
      const eps = A.seriesPosts(post);
      if (eps.length) {
        epSection.hidden = false;
        const fullSeries = !!(series && isEpisode(post));
        const titleEl = $("#series-episodes-title"), countEl = $("#series-episodes-count"), hubLink = $("#series-hub-link");
        if (titleEl) titleEl.textContent = fullSeries ? "Episode guide · " + series.name : "Episodes · " + post.series;
        if (countEl) {
          if (fullSeries) {
            const watchedCount = eps.filter((e) => A.watchProgress(e.slug) >= 0.98).length;
            countEl.textContent = `${eps.length} episodes · complete series · Sinhala dubbed${watchedCount ? ` · ${watchedCount} watched` : ""}`;
          } else {
            countEl.textContent = eps.length + (eps.length === 1 ? " episode available — more coming soon" : " episodes available");
          }
        }
        if (hubLink) {
          hubLink.hidden = !fullSeries;
          if (fullSeries) hubLink.href = seriesHubURL(series);
        }
        const rowHTML = (e) => {
          const current = e.slug === post.slug;
          if (fullSeries) {
            const label = e.epLabel || e.title;
            const ratio = A.watchProgress(e.slug);
            const watched = ratio >= 0.98;
            const partial = ratio > 0.01 && ratio < 0.98;
            const resumeAt = partial ? Math.round(ratio * (e.duration || 0)) : 0;
            const href = "post.html?slug=" + encodeURIComponent(e.slug) + (resumeAt > 0 ? "&t=" + resumeAt : "");
            const meta = watched ? "Watched" : (partial ? "Resume at " + fmtTime(resumeAt) : "Sinhala Dubbed");
            const action = current
              ? '<span class="ep-now">Now viewing</span>'
              : `<a class="ep-play" href="${href}" aria-label="Play ${esc(label)} of ${esc(series.name)}">${ICON.play}<span>${watched ? "Rewatch" : (partial ? "Resume" : "Play")}</span></a>`;
            return `<article class="ep-row${current ? " is-current" : ""}${watched ? " is-watched" : ""}">
              <a class="ep-main" href="${href}"${current ? ' aria-current="page"' : ""}>
                <span class="ep-thumb">${e.poster ? `<img src="${esc(e.poster)}" alt="" width="640" height="360" loading="lazy" decoding="async">` : `<span class="ep-glyph" aria-hidden="true">${esc(e.glyph || "V")}</span>`}</span>
                <span class="ep-text">
                  <strong>${esc(label)}</strong>
                  <small>${esc(series.name)} · ${fmtTime(e.duration)} · ${fmtDate(e.date)}</small>
                  <small class="ep-meta">${esc(meta)}${current ? " · Now viewing" : ""}</small>
                </span>
              </a>
              ${action}
            </article>`;
          }
          const label = e.epLabel || e.title;
          const kind = (e.credit && e.credit.label) || (isYouTube(e) ? "Official trailer" : "Video");
          return `<article class="ep-row${current ? " is-current" : ""}">
            <a class="ep-main" href="post.html?slug=${esc(e.slug)}"${current ? ' aria-current="page"' : ""}>
              <span class="ep-thumb">${e.poster ? `<img src="${esc(e.poster)}" alt="" width="640" height="360" loading="lazy" decoding="async">` : `<span class="ep-glyph" aria-hidden="true">${esc(e.glyph || "V")}</span>`}</span>
              <span class="ep-text">
                <strong>${esc(label)}</strong>
                <small>${esc(e.title)}</small>
                <small class="ep-meta">${fmtDate(e.date)} · ${fmtTime(e.duration)} · ${esc(kind)}</small>
              </span>
            </a>
            ${current
              ? '<span class="ep-now">Now viewing</span>'
              : `<button class="ep-play" type="button" data-play="${esc(e.slug)}" aria-label="Play ${esc(e.title)}">${ICON.play}<span>Play</span></button>`}
          </article>`;
        };
        if (fullSeries && series.seasons && series.seasons.length > 1) {
          let lastSeason = null;
          epListEl.innerHTML = eps.map((e) => {
            const season = Number(e.season) || 1;
            const head = season !== lastSeason ? `<h3 class="ep-season-title">Season ${season}</h3>` : "";
            lastSeason = season;
            return head + rowHTML(e);
          }).join("");
        } else {
          epListEl.innerHTML = eps.map(rowHTML).join("");
        }
      }
    }

    initComments(post);
    initTocSpy();
    initReadingProgress();
    observeReveals(document);
    if (A.video) A.video.sync();
  }

  document.addEventListener("DOMContentLoaded", () => {
    Promise.all([A.loadSharedPosts(), A.loadSiteSettings()]).then(initPostPage);
  });
})();
