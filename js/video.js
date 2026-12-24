/* ============================================================
   VOX — video engine: shared cinema overlay, card / billboard
   triggers, custom controls, YouTube trailer embeds, and the
   floating mini player.
   ============================================================ */
(function () {
  "use strict";

  const App = window.VoxApp;
  const { $, $$, getPost, fmtTime, ICON, toast, creditHTML, esc, hasVideo, isYouTube } = App;

  const state = { slug: null, playing: false, ended: false, modalOpen: false, mode: "native", loading: false };
  let modal = null, dialog = null, video = null, stage = null;
  let lastFocus = null;
  let scrubbing = false;
  let seekDragId = null;

  // YouTube IFrame API state (only loaded on demand)
  let ytPlayer = null;
  let ytReady = false;
  let ytCreating = false;
  let ytLoadedId = null;
  let ytInitialId = null;
  let ytWantAutoplay = false;
  let ytApiPromise = null;
  let ytPollTimer = null;
  let ytPreviewTime = null;
  let ytLoadTimer = null;
  let ytPendingStart = 0;
  let ytPendingSlug = "";
  const resumeRequests = {};

  // A post page can ask the cinema player to resume at ?t= seconds once the title opens.
  function setResume(slug, seconds) {
    const key = String(slug || "");
    const sec = Number(seconds);
    if (!/^[a-z0-9][a-z0-9-]{1,80}$/.test(key) || !isFinite(sec) || sec <= 0) return;
    resumeRequests[key] = Math.round(sec);
  }
  function consumeResume(slug) {
    const key = String(slug || "");
    const sec = resumeRequests[key] || 0;
    if (sec) delete resumeRequests[key];
    return sec;
  }

  const $id = (id) => document.getElementById(id);
  function emit(name, detail) {
    // Bubbles so window-level subscribers (core watch history, post Up Next) hear overlay events.
    try { document.dispatchEvent(new CustomEvent(name, { detail: detail || {}, bubbles: true })); } catch (e) { /* ignore */ }
  }

  /* ---------------- markup ---------------- */
  function injectUI() {
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="video-modal" id="video-modal" aria-hidden="true">
        <div class="video-backdrop" data-video-close></div>
        <div class="video-dialog" role="dialog" aria-modal="true" aria-labelledby="video-modal-title" tabindex="-1">
          <div class="video-dialog-head">
            <div class="video-dialog-titles">
              <p class="video-dialog-kicker"><span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span> <span id="video-modal-kicker">Now playing</span></p>
              <h2 id="video-modal-title"></h2>
            </div>
            <button class="video-icon-btn video-close" type="button" data-video-close aria-label="Close player (Esc)" title="Close (Esc)">${ICON.close}</button>
          </div>
          <div class="video-stage" id="video-stage">
            <video id="vox-video" class="vox-video" playsinline preload="metadata"></video>
            <div class="vox-yt-wrap" id="vox-yt-wrap" aria-hidden="true"><div id="yt-player"></div><button class="vox-yt-hit" id="vox-yt-hit" type="button" tabindex="-1" aria-label="Play or pause trailer"></button></div>
            <button class="video-big-play" id="video-big-play" type="button" data-video-toggle aria-label="Play video"><span class="play-icon">${ICON.play}</span></button>
            <div class="video-spinner" id="video-spinner" aria-hidden="true"></div>
          </div>
          <div class="video-controls" role="group" aria-label="Video controls">
            <button class="video-icon-btn" id="video-toggle" type="button" data-video-toggle aria-label="Play video">${ICON.play}</button>
            <span class="video-time" id="video-cur">0:00</span>
            <div class="video-track" id="video-track" role="slider" tabindex="0" aria-label="Seek video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <div class="video-track-buffer" id="video-buffered"></div>
              <div class="video-track-played" id="video-played"></div>
              <i class="video-knob" aria-hidden="true"></i>
            </div>
            <span class="video-time" id="video-dur">0:00</span>
            <button class="video-icon-btn" id="video-mute" type="button" aria-label="Mute" title="Mute (M)">${ICON.volume}</button>
            <button class="video-icon-btn" id="video-fs" type="button" aria-label="Fullscreen" title="Fullscreen (F)">${ICON.fullscreen}</button>
          </div>
          <div class="video-dialog-foot">
            <p class="video-credit" id="video-credit"></p>
            <div class="video-dialog-actions">
              <a class="btn btn-primary btn-sm video-next" id="video-next" href="#" hidden>Next episode ${ICON.arrowRight}</a>
              <a class="btn btn-ghost btn-sm video-more" id="video-more" href="#">More info ${ICON.arrowRight}</a>
            </div>
          </div>
        </div>
      </div>
      <div class="mini-player" id="mini-player" role="region" aria-label="Minimized video player">
        <button class="mini-seek" id="mini-seek" type="button" aria-label="Reopen video player"><span class="mini-bar" id="mini-bar"></span></button>
        <button class="mini-art" id="mini-art" type="button" aria-label="Reopen video player"><img id="mini-poster" alt="" width="112" height="63"></button>
        <div class="mini-info">
          <button class="mini-title" id="mini-title" type="button"></button>
          <span class="mini-sub" id="mini-sub"></span>
        </div>
        <button class="play-btn play-btn-sm" id="mini-play" type="button" aria-label="Resume video"><span class="play-icon">${ICON.play}</span></button>
        <button class="mini-close" id="mini-close" type="button" aria-label="Close player">${ICON.close}</button>
      </div>`;
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);
    modal = $id("video-modal");
    dialog = modal.querySelector(".video-dialog");
    stage = $id("video-stage");
    video = $id("vox-video");
  }

  /* ---------------- helpers ---------------- */
  const activePost = () => (state.slug ? getPost(state.slug) : null);
  const inYouTubeMode = () => state.mode === "youtube";

  function getDuration() {
    const post = activePost();
    if (inYouTubeMode()) {
      if (ytReady && ytPlayer && typeof ytPlayer.getDuration === "function") {
        try {
          const d = ytPlayer.getDuration();
          if (isFinite(d) && d > 0) return d;
        } catch (e) { /* ignore */ }
      }
      return post ? (post.duration || 0) : 0;
    }
    if (video && isFinite(video.duration) && video.duration > 0) return video.duration;
    return post ? (post.duration || 0) : 0;
  }

  function currentTime() {
    if (inYouTubeMode()) {
      if (ytPreviewTime != null) return ytPreviewTime;
      if (ytReady && ytPlayer && typeof ytPlayer.getCurrentTime === "function") {
        try {
          const t = ytPlayer.getCurrentTime();
          return isFinite(t) ? t : 0;
        } catch (e) { return 0; }
      }
      return 0;
    }
    return video && isFinite(video.currentTime) ? video.currentTime : 0;
  }

  function isMuted() {
    if (inYouTubeMode()) {
      if (ytReady && ytPlayer && typeof ytPlayer.isMuted === "function") {
        try { return !!ytPlayer.isMuted(); } catch (e) { return false; }
      }
      return false;
    }
    return !!(video && (video.muted || video.volume === 0));
  }

  function pauseInlineVideos() {
    $$("video.post-video-el").forEach((v) => {
      if (!v.paused) { try { v.pause(); } catch (e) { /* ignore */ } }
    });
  }

  function pauseNative(clearSource) {
    if (!video) return;
    try { video.pause(); } catch (e) { /* ignore */ }
    if (clearSource) {
      try { video.removeAttribute("src"); video.load(); } catch (e) { /* ignore */ }
    }
  }

  function setMediaSession(post) {
    if (!("mediaSession" in navigator)) return;
    try {
      if (typeof MediaMetadata !== "undefined") {
        const artwork = post.poster ? [{ src: new URL(post.poster, location.href).href, sizes: "1280x720", type: "image/jpeg" }] : [];
        navigator.mediaSession.metadata = new MediaMetadata({
          title: post.title, artist: "VOX", album: post.category || "Video demo", artwork,
        });
      }
      navigator.mediaSession.setActionHandler("play", () => {
        if (inYouTubeMode()) ytPlay();
        else if (video) { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
      });
      navigator.mediaSession.setActionHandler("pause", () => { if (inYouTubeMode()) ytPause(); else if (video) video.pause(); });
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        if (d && d.seekTime != null) {
          if (inYouTubeMode()) { if (ytReady && ytPlayer) { try { ytPlayer.seekTo(d.seekTime, true); } catch (e) { /* ignore */ } } }
          else if (video) video.currentTime = d.seekTime;
        }
      });
    } catch (e) { /* unsupported */ }
  }

  /* ---------------- modal meta ---------------- */
  function updateModalMeta(post) {
    const title = $id("video-modal-title");
    if (title) title.textContent = post.title;
    const kicker = $id("video-modal-kicker");
    if (kicker) {
      const isYT = isYouTube(post);
      const kind = isYT ? (post.episode ? "Sinhala dubbed episode" : "YouTube trailer") : "";
      kicker.innerHTML = `Now playing <span class="bb-dot" aria-hidden="true"></span> ${esc(post.category || "Video")}${kind ? ` <span class="bb-dot" aria-hidden="true"></span> ${esc(kind)}` : ""}`;
    }
    const credit = $id("video-credit");
    if (credit) credit.innerHTML = creditHTML(post) || "Original VOX video.";
    const more = $id("video-more");
    if (more) more.href = "post.html?slug=" + encodeURIComponent(post.slug);
    const nextEl = $id("video-next");
    if (nextEl) {
      const next = post && post.episode && typeof App.nextEpisode === "function" ? App.nextEpisode(post) : null;
      if (next) {
        const short = App.episodeShortLabel ? App.episodeShortLabel(next) : "next";
        nextEl.hidden = false;
        nextEl.href = "post.html?slug=" + encodeURIComponent(next.slug);
        nextEl.innerHTML = `Next episode <span class="video-next-ep">${esc(short)}</span> ${ICON.arrowRight}`;
        nextEl.setAttribute("aria-label", "Next episode: " + next.title);
      } else {
        nextEl.hidden = true;
        nextEl.removeAttribute("href");
      }
    }
  }

  /* ---------------- mini player ---------------- */
  function updateMini() {
    const mini = $id("mini-player");
    if (!mini) return;
    const post = activePost();
    const show = !!post && !state.modalOpen;
    if (post) {
      mini.dataset.slug = post.slug;
      const poster = $id("mini-poster");
      if (poster) {
        if (post.poster) poster.src = post.poster; else poster.removeAttribute("src");
        poster.alt = ""; poster.hidden = !post.poster;
      }
      const title = $id("mini-title");
      if (title) title.textContent = post.title;
      const art = $id("mini-art");
      if (art) art.setAttribute("aria-label", "Reopen " + post.title);
      const play = $id("mini-play");
      if (play) {
        const icon = play.querySelector(".play-icon");
        if (icon) icon.innerHTML = state.ended ? ICON.replay : ICON.play;
        play.setAttribute("aria-label", state.ended ? "Replay video" : "Resume video");
      }
    } else {
      mini.dataset.slug = "";
    }
    mini.classList.toggle("show", show);
    document.body.classList.toggle("has-mini", show);
    updateMiniProgress();
  }

  function updateMiniProgress() {
    const mini = $id("mini-player");
    if (!mini || !state.slug || mini.dataset.slug !== state.slug) return;
    const post = activePost();
    if (!post) return;
    const dur = getDuration();
    const cur = state.ended ? dur : Math.min(currentTime(), dur || Infinity);
    const pct = dur > 0 ? Math.min(1, cur / dur) : 0;
    const bar = $id("mini-bar");
    if (bar) bar.style.width = (pct * 100) + "%";
    const sub = $id("mini-sub");
    if (sub) {
      let mode = "Paused";
      if (state.ended) mode = "Finished";
      else if (state.loading && !state.playing) mode = "Loading…";
      else if (state.playing) mode = isMuted() ? "Muted" : "Playing";
      const source = isYouTube(post) ? "YouTube" : (post.category || "Video");
      sub.textContent = `${source} · ${fmtTime(cur)} / ${fmtTime(dur)} · ${mode}`;
    }
  }

  /* ---------------- progress / buffer ---------------- */
  function updateProgress() {
    if (!video) return;
    const dur = getDuration();
    const cur = Math.min(currentTime(), dur || Infinity);
    const pct = dur > 0 ? Math.min(1, cur / dur) : 0;
    const played = $id("video-played");
    if (played) played.style.width = (pct * 100) + "%";
    const curEl = $id("video-cur");
    if (curEl) curEl.textContent = fmtTime(cur);
    const durEl = $id("video-dur");
    if (durEl) durEl.textContent = fmtTime(dur);
    const track = $id("video-track");
    if (track) {
      track.setAttribute("aria-valuenow", String(Math.round(pct * 100)));
      track.setAttribute("aria-valuetext", fmtTime(cur) + " of " + fmtTime(dur));
    }
    $$("[data-bar]").forEach((el) => {
      const saved = App.watchProgress ? App.watchProgress(el.dataset.bar) * 100 : 0;
      el.style.width = (el.dataset.bar === state.slug ? pct * 100 : saved) + "%";
    });
    updateMiniProgress();
  }

  function updateBuffer() {
    const buf = $id("video-buffered");
    if (!buf) return;
    if (inYouTubeMode()) {
      if (ytReady && ytPlayer && typeof ytPlayer.getVideoLoadedFraction === "function") {
        try {
          const frac = ytPlayer.getVideoLoadedFraction();
          if (isFinite(frac)) buf.style.width = Math.max(0, Math.min(1, frac)) * 100 + "%";
        } catch (e) { /* ignore */ }
      }
      return;
    }
    if (!video || !video.buffered || !video.buffered.length) return;
    const dur = getDuration();
    if (!(dur > 0)) return;
    let end = 0;
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= currentTime() + 0.5) end = Math.max(end, video.buffered.end(i));
    }
    if (!end) end = video.buffered.end(video.buffered.length - 1);
    buf.style.width = Math.min(100, (end / dur) * 100) + "%";
  }

  /* ---------------- sync buttons ---------------- */
  function sync() {
    $$("[data-play]").forEach((btn) => {
      const slug = btn.dataset.play;
      if (!slug) return;
      const playing = slug === state.slug && state.playing;
      btn.classList.toggle("playing", playing);
      btn.setAttribute("aria-pressed", String(playing));
      const post = getPost(slug);
      btn.setAttribute("aria-label", (playing ? "Pause " : "Play ") + (post ? post.title : "video"));
      const icon = btn.querySelector(".play-icon");
      if (icon) icon.innerHTML = playing ? ICON.pause : ICON.play;
      const lbl = btn.querySelector(".bb-play-label");
      if (lbl) lbl.textContent = playing ? "Pause" : (btn.dataset.playLabel || "Play demo");
    });
    $$(".card").forEach((card) => {
      const b = card.querySelector(".card-play");
      if (b) card.classList.toggle("is-playing", b.classList.contains("playing"));
    });
    if (modal && video) {
      const iconHTML = state.playing ? ICON.pause : (state.ended ? ICON.replay : ICON.play);
      const label = state.playing ? "Pause video" : (state.ended ? "Replay video" : "Play video");
      const toggle = $id("video-toggle");
      if (toggle) { toggle.innerHTML = iconHTML; toggle.setAttribute("aria-label", label); toggle.setAttribute("title", label + " (Space)"); }
      const big = $id("video-big-play");
      if (big) { big.innerHTML = iconHTML; big.setAttribute("aria-label", label); }
      modal.classList.toggle("mode-youtube", state.mode === "youtube");
      modal.classList.toggle("loading", state.loading);
      modal.classList.toggle("playing", state.playing);
      modal.classList.toggle("ended", state.ended && !state.playing);
      const ytWrap = $id("vox-yt-wrap");
      if (ytWrap) ytWrap.setAttribute("aria-hidden", state.mode === "youtube" ? "false" : "true");
    }
    updateMini();
    updateProgress();
  }

  function syncMute() {
    const btn = $id("video-mute");
    if (!btn || !video) return;
    const muted = isMuted();
    btn.innerHTML = muted ? ICON.volumeMute : ICON.volume;
    btn.setAttribute("aria-label", muted ? "Unmute" : "Mute");
    btn.setAttribute("title", (muted ? "Unmute" : "Mute") + " (M)");
  }

  function syncFullscreen() {
    const btn = $id("video-fs");
    if (!btn) return;
    const on = !!(document.fullscreenElement || document.webkitFullscreenElement || (modal && modal.classList.contains("pseudo-fs")));
    btn.setAttribute("aria-label", on ? "Exit fullscreen" : "Fullscreen");
    btn.setAttribute("title", (on ? "Exit fullscreen" : "Fullscreen") + " (F)");
    btn.classList.toggle("is-on", on);
  }

  function setPseudoFullscreen(on) {
    if (!modal) return;
    modal.classList.toggle("pseudo-fs", on);
    syncFullscreen();
  }

  /* ---------------- YouTube IFrame API (lazy) ---------------- */
  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (ytApiPromise) return ytApiPromise;

    ytApiPromise = new Promise((resolve, reject) => {
      let settled = false;
      let poll = null;

      const finish = () => {
        if (settled) return true;
        if (!(window.YT && window.YT.Player)) return false;
        settled = true;
        if (poll) { clearInterval(poll); poll = null; }
        resolve(window.YT);
        return true;
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        if (poll) { clearInterval(poll); poll = null; }
        const s = $id("yt-iframe-api");
        if (s && !(window.YT && window.YT.Player)) { try { s.remove(); } catch (e) { /* ignore */ } }
        reject(err || new Error("YouTube player unavailable"));
      };

      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === "function") { try { prev(); } catch (e) { /* ignore */ } }
        finish();
      };

      let s = $id("yt-iframe-api");
      if (!s) {
        s = document.createElement("script");
        s.id = "yt-iframe-api";
        s.src = "https://www.youtube.com/iframe_api";
        s.async = true;
        s.onerror = () => fail(new Error("Couldn't load the YouTube player script"));
        document.head.appendChild(s);
      }

      let tries = 0;
      poll = setInterval(() => {
        tries += 1;
        if (finish()) return;
        if (tries >= 60) fail(new Error("YouTube player timed out"));
      }, 150);
      if (finish()) return;
    });

    ytApiPromise.catch(() => { ytApiPromise = null; });
    return ytApiPromise;
  }

  function buildPlayerVars(autoplay) {
    const vars = {
      autoplay: autoplay ? 1 : 0,
      controls: 0,
      rel: 0,
      modestbranding: 1,
      playsinline: 1,
      enablejsapi: 1,
      iv_load_policy: 3,
      fs: 0,
      disablekb: 1,
    };
    if (location.protocol === "http:" || location.protocol === "https:") vars.origin = location.origin;
    return vars;
  }

  function startYtPolling() {
    if (ytPollTimer) return;
    ytPollTimer = setInterval(() => {
      if (state.mode !== "youtube" || !state.slug) return;
      if (!scrubbing) updateProgress();
      updateBuffer();
    }, 250);
  }

  function stopYtPolling() {
    if (ytPollTimer) { clearInterval(ytPollTimer); ytPollTimer = null; }
  }

  function ytPlay() {
    if (!ytReady || !ytPlayer) return;
    try {
      if (state.ended) {
        state.ended = false;
        ytPlayer.seekTo(0, true);
      }
      ytPlayer.playVideo();
    } catch (e) { /* ignore */ }
  }

  function ytPause() {
    if (ytReady && ytPlayer) { try { ytPlayer.pauseVideo(); } catch (e) { /* ignore */ } }
  }

  function clearYtLoadTimer() {
    if (ytLoadTimer) { clearTimeout(ytLoadTimer); ytLoadTimer = null; }
  }

  function loadYouTubeVideo(post, autoplay, startAt) {
    ytWantAutoplay = autoplay;
    ytPendingStart = 0;
    ytPendingSlug = "";
    const start = Math.max(0, Number(startAt) || 0);
    ytLoadedId = post.youtube;
    state.loading = true;
    ytPreviewTime = null;
    const buf = $id("video-buffered");
    if (buf) buf.style.width = "0%";
    startYtPolling();
    sync();
    clearYtLoadTimer();
    const slug = post.slug;
    // Never leave the big play button hidden behind an endless spinner.
    ytLoadTimer = setTimeout(() => {
      ytLoadTimer = null;
      if (state.mode === "youtube" && state.slug === slug && state.loading && !state.playing) {
        state.loading = false;
        sync();
      }
    }, 5000);
    try {
      if (autoplay) ytPlayer.loadVideoById({ videoId: post.youtube, startSeconds: start });
      else ytPlayer.cueVideoById({ videoId: post.youtube, startSeconds: start });
    } catch (e) {
      state.loading = false;
      clearYtLoadTimer();
      sync();
    }
  }

  function ensureYouTube(autoplay, startAt) {
    const post = activePost();
    if (!post || !post.youtube) return;
    ytWantAutoplay = !!autoplay;
    const requested = Math.max(0, Number(startAt) || 0);
    // A second call while the API is still loading (e.g. tapping play early) must not wipe a ?t= resume.
    const start = (ytCreating && ytPendingSlug === post.slug && requested === 0) ? Math.max(0, Number(ytPendingStart) || 0) : requested;

    if (ytReady && ytPlayer) {
      if (ytLoadedId === post.youtube) {
        state.ended = false;
        state.loading = false;
        clearYtLoadTimer();
        sync();
        try { ytPlayer.seekTo(start, true); } catch (e) { /* ignore */ }
        if (autoplay) ytPlay();
      } else {
        loadYouTubeVideo(post, !!autoplay, start);
      }
      return;
    }

    ytPendingStart = start;
    ytPendingSlug = post.slug;
    state.loading = true;
    sync();
    if (ytCreating) return;
    ytCreating = true;

    // Watchdog: never leave the big play button hidden behind an endless spinner.
    clearYtLoadTimer();
    const pendingSlug = post.slug;
    ytLoadTimer = setTimeout(() => {
      ytLoadTimer = null;
      if (state.mode === "youtube" && state.slug === pendingSlug && state.loading && !state.playing) {
        ytCreating = false;
        state.loading = false;
        sync();
      }
    }, 9000);

    loadYouTubeApi().then((YT) => {
      if (ytPlayer) { ytCreating = false; return; }
      const cur = activePost();
      if (!cur || !cur.youtube || state.mode !== "youtube") { ytCreating = false; return; }
      if (!YT || !YT.Player) throw new Error("YouTube player unavailable");
      ytInitialId = cur.youtube;
      ytLoadedId = cur.youtube;
      ytPlayer = new YT.Player("yt-player", {
        videoId: cur.youtube,
        host: "https://www.youtube-nocookie.com",
        playerVars: buildPlayerVars(ytWantAutoplay),
        events: {
          onReady: onYtReady,
          onStateChange: onYtStateChange,
          onError: onYtError,
        },
      });
    }).catch(() => {
      clearYtLoadTimer();
      ytCreating = false;
      const cur = activePost();
      if (state.mode !== "youtube" || !cur || !cur.youtube) return;
      state.loading = false;
      state.playing = false;
      toast("Couldn't load the YouTube player — check your connection or open the trailer on YouTube.");
      sync();
    });
  }

  function onYtReady() {
    ytReady = true;
    ytCreating = false;
    const post = activePost();

    if (ytPlayer && typeof ytPlayer.getIframe === "function") {
      try {
        const ifr = ytPlayer.getIframe();
        if (ifr) {
          ifr.setAttribute("title", (post ? post.title : "Video") + " — YouTube player");
          ifr.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
          ifr.setAttribute("allowfullscreen", "");
        }
      } catch (e) { /* ignore */ }
    }

    startYtPolling();

    if (!post || state.mode !== "youtube" || !state.modalOpen) {
      ytPause();
      state.loading = false;
      sync();
      return;
    }

    if (post.youtube !== ytInitialId) {
      ytInitialId = post.youtube;
      ytLoadedId = post.youtube;
      const start = ytPendingStart;
      ytPendingStart = 0;
      ytPendingSlug = "";
      try { ytPlayer.cueVideoById({ videoId: post.youtube, startSeconds: start }); } catch (e) { /* ignore */ }
    }

    clearYtLoadTimer();
    state.loading = false;
    syncMute();
    if (ytPendingStart > 0) {
      const start = ytPendingStart;
      ytPendingStart = 0;
      ytPendingSlug = "";
      try { ytPlayer.seekTo(start, true); } catch (e) { /* ignore */ }
    } else {
      ytPendingSlug = "";
    }
    if (ytWantAutoplay) {
      state.ended = false;
      try { ytPlayer.playVideo(); } catch (e) { /* ignore */ }
    } else {
      ytPause();
    }
    sync();
  }

  function onYtStateChange(event) {
    if (state.mode !== "youtube" || !state.slug) return;
    const PS = (window.YT && window.YT.PlayerState) || { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
    switch (event && event.data) {
      case PS.PLAYING:
        if (!state.modalOpen) { ytPause(); return; }
        clearYtLoadTimer();
        state.playing = true;
        state.ended = false;
        state.loading = false;
        emit("vox:play", { slug: state.slug });
        sync();
        break;
      case PS.PAUSED:
        clearYtLoadTimer();
        state.playing = false;
        state.loading = false;
        emit("vox:pause", { slug: state.slug, ended: state.ended });
        sync();
        break;
      case PS.ENDED:
        clearYtLoadTimer();
        state.playing = false;
        state.ended = true;
        state.loading = false;
        emit("vox:pause", { slug: state.slug, ended: true });
        sync();
        break;
      case PS.BUFFERING:
        state.loading = true;
        sync();
        break;
      case PS.CUED:
        clearYtLoadTimer();
        state.loading = false;
        updateBuffer();
        updateProgress();
        sync();
        break;
      default:
        break;
    }
  }

  function onYtError() {
    if (state.mode !== "youtube") return;
    clearYtLoadTimer();
    ytCreating = false;
    state.loading = false;
    state.playing = false;
    toast("This video can't be embedded here — use “Watch on YouTube” in the credit line.");
    sync();
  }

  /* ---------------- open / close ---------------- */
  function restoreFocus() {
    if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === "function") {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    lastFocus = null;
  }

  function openModal() {
    if (state.modalOpen || !modal) return;
    lastFocus = document.activeElement;
    state.modalOpen = true;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    emit("vox:player-open", { slug: state.slug });
    pauseInlineVideos();
    updateMini();
    const toggle = $id("video-toggle");
    if (toggle) { try { toggle.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  function resetStageUi() {
    ytPreviewTime = null;
    state.loading = false;
    const buf = $id("video-buffered");
    if (buf) buf.style.width = "0%";
    const played = $id("video-played");
    if (played) played.style.width = "0%";
  }

  function openPlayer(slug, opts) {
    const post = getPost(slug);
    if (!post || !hasVideo(post) || !video) return;
    const autoplay = !(opts && opts.autoplay === false);
    const yt = isYouTube(post);
    const newSlug = state.slug !== slug;
    const modeChanged = state.mode !== (yt ? "youtube" : "native");
    const startAt = consumeResume(slug);

    if (yt) {
      if (newSlug || modeChanged) {
        pauseNative(true);
        ytPause();
        state.slug = slug;
        state.mode = "youtube";
        state.ended = false;
        state.playing = false;
        resetStageUi();
        syncMute();
        updateModalMeta(post);
        setMediaSession(post);
        openModal();
        pauseInlineVideos();
        sync();
        ensureYouTube(autoplay, startAt);
        return;
      }
      // Reopening the same trailer from the mini player: continue where it paused.
      if (state.ended) {
        state.ended = false;
        if (ytReady && ytPlayer) { try { ytPlayer.seekTo(0, true); } catch (e) { /* ignore */ } }
      }
      if (startAt > 0 && ytReady && ytPlayer) { try { ytPlayer.seekTo(startAt, true); } catch (e) { /* ignore */ } }
      syncMute();
      openModal();
      pauseInlineVideos();
      if (autoplay) {
        if (ytReady && ytPlayer) ytPlay();
        else ensureYouTube(true, startAt);
      }
      sync();
      return;
    }

    if (newSlug || modeChanged) {
      ytPause();
      clearYtLoadTimer();
      stopYtPolling();
      state.slug = slug;
      state.mode = "native";
      state.ended = false;
      state.playing = false;
      resetStageUi();
      try { video.pause(); } catch (e) { /* ignore */ }
      video.src = post.video;
      video.poster = post.poster || "";
      if (startAt > 0) {
        const applyStart = () => {
          const dur = isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
          const sec = dur ? Math.min(startAt, Math.max(0, dur - 0.25)) : startAt;
          try { video.currentTime = sec; } catch (e) { /* ignore */ }
        };
        if (video.readyState >= 1) applyStart();
        else video.addEventListener("loadedmetadata", applyStart, { once: true });
      }
      try { video.load(); } catch (e) { /* ignore */ }
      updateModalMeta(post);
      setMediaSession(post);
      syncMute();
    } else if (state.ended) {
      state.ended = false;
      try { video.currentTime = 0; } catch (e) { /* ignore */ }
    }

    openModal();
    pauseInlineVideos();
    updateMini();

    if (autoplay) {
      let p = null;
      try { p = video.play(); } catch (e) { p = null; }
      if (p && p.catch) {
        p.catch(() => {
          state.playing = false;
          sync();
          toast("Press play to start the video.");
        });
      }
    }
    sync();
  }

  function closeModal() {
    if (!state.modalOpen || !modal) return;
    if (inYouTubeMode()) ytPause();
    else pauseNative(false);
    clearYtLoadTimer();
    state.playing = false;
    state.loading = false;
    if (document.fullscreenElement && document.exitFullscreen) {
      try { document.exitFullscreen().catch(() => {}); } catch (e) { /* ignore */ }
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      try { document.webkitExitFullscreen(); } catch (e) { /* ignore */ }
    }
    state.modalOpen = false;
    modal.classList.remove("open", "loading", "pseudo-fs");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    restoreFocus();
    syncFullscreen();
    emit("vox:player-close", { slug: state.slug });
    sync();
  }

  function stopPlayer() {
    if (!video) return;
    const had = !!state.slug || state.modalOpen;
    state.playing = false;
    state.ended = false;
    state.loading = false;
    state.slug = null;
    clearYtLoadTimer();
    pauseNative(true);
    if (ytReady && ytPlayer) { try { ytPlayer.stopVideo(); } catch (e) { /* ignore */ } }
    ytLoadedId = null;
    stopYtPolling();
    ytPreviewTime = null;
    if (state.modalOpen) {
      state.modalOpen = false;
      if (modal) {
        modal.classList.remove("open", "playing", "ended", "loading", "pseudo-fs");
        modal.setAttribute("aria-hidden", "true");
      }
      document.body.classList.remove("modal-open");
      restoreFocus();
      syncFullscreen();
    }
    sync();
    if (had) emit("vox:player-close", { slug: null });
  }

  /* ---------------- playback ---------------- */
  function togglePlayback() {
    if (!state.slug) return;
    if (inYouTubeMode()) {
      if (!(ytReady && ytPlayer)) { ensureYouTube(true); return; }
      if (state.playing) {
        ytPause();
      } else {
        if (state.ended) {
          state.ended = false;
          try { ytPlayer.seekTo(0, true); } catch (e) { /* ignore */ }
        }
        ytPlay();
      }
      return;
    }
    if (!video) return;
    if (video.paused) {
      if (state.ended) {
        state.ended = false;
        try { video.currentTime = 0; } catch (e) { /* ignore */ }
      }
      let p = null;
      try { p = video.play(); } catch (e) { p = null; }
      if (p && p.catch) p.catch(() => { toast("Couldn't play that video."); });
    } else {
      try { video.pause(); } catch (e) { /* ignore */ }
    }
  }

  function togglePlay(slug) {
    const post = getPost(slug);
    if (!post || !hasVideo(post)) return;
    if (state.modalOpen && state.slug === slug) {
      togglePlayback();
      return;
    }
    openPlayer(slug, { autoplay: true });
  }

  function seekToRatio(ratio, preview) {
    if (!video) return;
    ratio = Math.min(1, Math.max(0, ratio));
    const dur = getDuration();
    if (!(dur > 0)) return;
    state.ended = false;
    if (inYouTubeMode()) {
      // While dragging, only move the preview; commit one seek on release.
      if (preview) {
        ytPreviewTime = ratio * dur;
      } else {
        ytPreviewTime = null;
        if (ytReady && ytPlayer && typeof ytPlayer.seekTo === "function") {
          try { ytPlayer.seekTo(ratio * dur, true); } catch (e) { /* ignore */ }
        }
      }
    } else {
      try { video.currentTime = ratio * dur; } catch (e) { /* ignore */ }
    }
    updateProgress();
  }

  function seekBy(seconds) {
    const dur = getDuration();
    if (!(dur > 0)) return;
    seekToRatio((currentTime() + seconds) / dur, false);
  }

  function ratioFromEvent(track, clientX) {
    const rect = track.getBoundingClientRect();
    if (!rect.width) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }

  function toggleMute() {
    if (inYouTubeMode()) {
      if (!(ytReady && ytPlayer)) return;
      try {
        if (ytPlayer.isMuted()) ytPlayer.unMute();
        else ytPlayer.mute();
      } catch (e) { /* ignore */ }
      syncMute();
      updateMiniProgress();
      return;
    }
    if (!video) return;
    video.muted = !video.muted;
    syncMute();
    updateMiniProgress();
  }

  function toggleFullscreen() {
    const target = dialog || modal;
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    if (active) {
      if (document.exitFullscreen) { try { document.exitFullscreen().catch(() => {}); } catch (e) { /* ignore */ } }
      else if (document.webkitExitFullscreen) { try { document.webkitExitFullscreen(); } catch (e) { /* ignore */ } }
      return;
    }
    if (modal && modal.classList.contains("pseudo-fs")) { setPseudoFullscreen(false); return; }
    const fallback = () => {
      // iOS Safari can only native-fullscreen a real <video>; use it for local clips.
      if (!inYouTubeMode() && video && typeof video.webkitEnterFullscreen === "function") {
        try { video.webkitEnterFullscreen(); return; } catch (e) { /* ignore */ }
      }
      // Otherwise fill the viewport with our own layout (works for YouTube too).
      setPseudoFullscreen(true);
    };
    if (target && target.requestFullscreen) {
      try {
        const p = target.requestFullscreen();
        if (p && p.catch) p.catch(fallback);
      } catch (e) { fallback(); }
    } else if (target && target.webkitRequestFullscreen) {
      try { target.webkitRequestFullscreen(); } catch (e) { fallback(); }
    } else {
      fallback();
    }
  }

  /* ---------------- native video events ---------------- */
  function bindVideoEvents() {
    if (!video) return;
    video.addEventListener("play", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.playing = true;
      state.ended = false;
      state.loading = false;
      emit("vox:play", { slug: state.slug });
      sync();
    });
    video.addEventListener("pause", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.playing = false;
      state.loading = false;
      emit("vox:pause", { slug: state.slug, ended: state.ended });
      sync();
    });
    video.addEventListener("ended", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.playing = false;
      state.ended = true;
      state.loading = false;
      emit("vox:pause", { slug: state.slug, ended: true });
      sync();
    });
    video.addEventListener("timeupdate", () => { if (state.mode === "native") { updateProgress(); updateBuffer(); } });
    video.addEventListener("loadedmetadata", () => { if (state.mode === "native") { updateProgress(); updateBuffer(); } });
    video.addEventListener("durationchange", () => { if (state.mode === "native") updateProgress(); });
    video.addEventListener("progress", () => { if (state.mode === "native") updateBuffer(); });
    video.addEventListener("waiting", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.loading = true;
      sync();
    });
    video.addEventListener("playing", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.loading = false;
      sync();
    });
    video.addEventListener("canplay", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.loading = false;
      sync();
    });
    video.addEventListener("volumechange", () => { if (state.mode === "native") { syncMute(); updateMiniProgress(); } });
    video.addEventListener("error", () => {
      if (state.mode !== "native" || !state.slug) return;
      state.playing = false;
      state.loading = false;
      toast("Couldn't play that video — the file may be missing.");
      sync();
    });
  }

  /* ---------------- UI events ---------------- */
  function bindUI() {
    // Play buttons anywhere on the page (cards, billboard, related, trailers)
    document.addEventListener("click", (e) => {
      const btn = e.target.closest && e.target.closest("[data-play]");
      if (btn) {
        e.preventDefault();
        if (btn.dataset.play) togglePlay(btn.dataset.play);
        return;
      }
      const closer = e.target.closest && e.target.closest("[data-video-close]");
      if (closer) { e.preventDefault(); closeModal(); return; }
      const tg = e.target.closest && e.target.closest("[data-video-toggle]");
      if (tg) { e.preventDefault(); togglePlayback(); return; }
    });

    // Click on the video picture toggles play/pause; double-click toggles fullscreen
    if (stage) {
      stage.addEventListener("click", (e) => {
        if (e.target.closest && e.target.closest("button, iframe")) return;
        if (!state.modalOpen) return;
        togglePlayback();
      });
      stage.addEventListener("dblclick", (e) => {
        if (e.target.closest && e.target.closest("button, iframe")) return;
        e.preventDefault();
        toggleFullscreen();
      });
    }

    // YouTube iframe sits under a click catcher so our own controls stay in charge
    const ytHit = $id("vox-yt-hit");
    if (ytHit) {
      ytHit.addEventListener("click", (e) => {
        e.preventDefault();
        if (state.modalOpen) togglePlayback();
      });
      ytHit.addEventListener("dblclick", (e) => {
        e.preventDefault();
        if (state.modalOpen) toggleFullscreen();
      });
    }

    // Controls
    const mute = $id("video-mute"); if (mute) mute.addEventListener("click", toggleMute);
    const fs = $id("video-fs"); if (fs) fs.addEventListener("click", toggleFullscreen);

    // Scrubber
    const track = $id("video-track");
    if (track) {
      track.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        scrubbing = true;
        seekDragId = e.pointerId != null ? e.pointerId : null;
        if (typeof track.setPointerCapture === "function" && e.pointerId != null) {
          try { track.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        }
        seekToRatio(ratioFromEvent(track, e.clientX), true);
      });
      document.addEventListener("pointermove", (e) => {
        if (!scrubbing) return;
        if (seekDragId != null && e.pointerId != null && e.pointerId !== seekDragId) return;
        seekToRatio(ratioFromEvent(track, e.clientX), true);
      });
      const endDrag = (e) => {
        if (!scrubbing) return;
        if (e && e.pointerId != null && seekDragId != null && e.pointerId !== seekDragId) return;
        scrubbing = false;
        seekDragId = null;
        if (inYouTubeMode() && ytPreviewTime != null && ytReady && ytPlayer && typeof ytPlayer.seekTo === "function") {
          try { ytPlayer.seekTo(ytPreviewTime, true); } catch (err) { /* ignore */ }
        }
        ytPreviewTime = null;
        updateProgress();
      };
      document.addEventListener("pointerup", endDrag);
      document.addEventListener("pointercancel", endDrag);
      track.addEventListener("keydown", (e) => {
        const dur = getDuration();
        if (!(dur > 0)) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); seekBy(5); }
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); seekBy(-5); }
        else if (e.key === "Home") { e.preventDefault(); e.stopPropagation(); seekToRatio(0, false); }
        else if (e.key === "End") { e.preventDefault(); e.stopPropagation(); seekToRatio(0.98, false); }
        else if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); togglePlayback(); }
      });
    }

    // Mini player
    const mini = $id("mini-player");
    if (mini) {
      const reopen = (e) => {
        e.preventDefault();
        if (!state.slug) return;
        openPlayer(state.slug, { autoplay: true });
      };
      ["mini-seek", "mini-art", "mini-title", "mini-play"].forEach((id) => {
        const el = $id(id);
        if (el) el.addEventListener("click", reopen);
      });
      const close = $id("mini-close");
      if (close) close.addEventListener("click", stopPlayer);
    }

    // Fullscreen changes
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);

    // Keyboard shortcuts while the overlay is open
    document.addEventListener("keydown", (e) => {
      if (!state.modalOpen) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (modal && modal.classList.contains("pseudo-fs")) { setPseudoFullscreen(false); return; }
        closeModal();
        return;
      }
      if (e.key === "Tab") { trapFocus(e); return; }
      const t = e.target;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || ""))) return;
      if (t && t.closest && t.closest("#video-track")) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === " " || key === "k") {
        if (key === " " && t && t.closest && t.closest("button, a")) return;
        e.preventDefault();
        togglePlayback();
      } else if (key === "ArrowRight") { e.preventDefault(); if (state.mode === "native" || state.modalOpen) seekBy(5); }
      else if (key === "ArrowLeft") { e.preventDefault(); if (state.mode === "native" || state.modalOpen) seekBy(-5); }
      else if (key === "m") { e.preventDefault(); toggleMute(); }
      else if (key === "f") { e.preventDefault(); toggleFullscreen(); }
    });

    // If an inline post video starts playing, stop any overlay / mini-player video
    document.addEventListener("play", (e) => {
      const v = e.target;
      if (v && v.classList && v.classList.contains("post-video-el") && (state.slug || state.modalOpen)) {
        stopPlayer();
      }
    }, true);
  }

  function trapFocus(e) {
    if (!dialog) return;
    const focusables = $$('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])', dialog);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !dialog.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last || !dialog.contains(active)) {
      e.preventDefault(); first.focus();
    }
  }

  /* ---------------- init ---------------- */
  function initVideo() {
    injectUI();
    bindVideoEvents();
    bindUI();
    syncMute();
    syncFullscreen();
    updateProgress();
    sync();
  }

  App.video = {
    open: openPlayer,
    closeModal,
    stop: stopPlayer,
    togglePlay,
    seekToRatio,
    setResume,
    sync,
    isOpen: () => state.modalOpen,
    currentSlug: () => state.slug,
    mode: () => state.mode,
  };

  document.addEventListener("DOMContentLoaded", initVideo);
})();
