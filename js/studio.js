/* VOX — Owner Studio: sign-in gate, publishing, curation, moderation, access, backup */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, timeAgo, initials, ownerName, isOwner, hasStudioAccess, isSiteOwner, siteRole,
    ownerLogout, currentUser, signOutUser, mountGoogleButton, refreshSiteRole, loadSharedPosts,
    customPosts, publishSitePost, updateSitePost, deleteSitePost, restoreSitePost, purgeSitePost, listStudioPosts,
    listSiteAdmins, appointSiteAdmin, updateSiteAdmin, removeSiteAdmin,
    getAnalytics, listActivity, listAllComments, moderateComment, deleteComment,
    loadFullSettings, saveSettings, getSiteSettings, restoreBackup,
    hasPermission, reduceMotion, toast, observeReveals, ICON,
    listMedia, initMediaUpload, uploadMediaChunk, completeMediaUpload, uploadMediaPoster, deleteMedia,
  } = A;

  const PERM_LABELS = {
    publish: "Publish & edit",
    delete: "Move to trash",
    moderate: "Moderate comments",
    curate: "Site controls & curation",
  };
  const PERM_LIST = ["publish", "delete", "moderate", "curate"];
  const MEDIA_MAX_BYTES = 2 * 1024 * 1024 * 1024;
  const MEDIA_MAX_POSTER_BYTES = 4 * 1024 * 1024;
  const MEDIA_EXTS = /\.(mp4|m4v|webm|mov)$/i;
  const MEDIA_POSTER_TYPES = ["image/jpeg", "image/png", "image/webp"];

  async function initStudio() {
    const gate = $("#owner-gate"), panel = $("#studio-panel");
    if (!gate || !panel) return;

    const params = new URLSearchParams(window.location.search);
    const rawApp = String(params.get("app") || "").toLowerCase();
    const appMode = rawApp === "owner" || rawApp === "admin" ? rawApp : "";
    const wantsLogin = params.get("login") === "1" || window.location.hash === "#login";

    /* ---------------- app mode (VOX Owner / VOX Admin Android apps) ---------------- */
    const APP_COPY = {
      owner: {
        title: "VOX Owner · Studio",
        description: "VOX Owner app — restricted studio for the site owner.",
        eyebrow: "VOX Owner · Restricted access",
        heading: "Owner studio",
        lead: "Sign in with the site owner’s Google account. Publish posts, upload videos from this device and manage every part of the VOX studio.",
        pill: "Owner app",
      },
      admin: {
        title: "VOX Admin · Studio",
        description: "VOX Admin app — restricted studio for appointed admins.",
        eyebrow: "VOX Admin · Restricted access",
        heading: "Admin studio",
        lead: "Sign in with an appointed admin Google account. Upload videos from this device, publish posts and use the admin tools your permissions allow. Owner-only controls stay in the Owner app.",
        pill: "Admin app",
      },
    };
    function canUseStudio() {
      if (!hasStudioAccess()) return false;
      const role = siteRole();
      if (appMode === "owner") return role === "owner";
      if (appMode === "admin") return role === "admin" || role === "owner";
      return true;
    }
    function isOwnerUi() {
      return canUseStudio() && isSiteOwner() && appMode !== "admin";
    }
    function can(perm) {
      if (!canUseStudio()) return false;
      // The Admin app stays limited to standard admin tools even when the owner signs in.
      if (appMode === "admin" && siteRole() === "owner") return perm === "publish" || perm === "delete";
      return hasPermission(perm);
    }
    function applyAppBranding() {
      if (!appMode) return;
      const copy = APP_COPY[appMode];
      document.body.dataset.app = appMode;
      document.title = copy.title;
      const eyebrow = document.getElementById("gate-eyebrow");
      if (eyebrow) eyebrow.textContent = copy.eyebrow;
      const heading = document.getElementById("gate-title");
      if (heading) heading.textContent = copy.heading;
      const lead = document.getElementById("gate-lead");
      if (lead) lead.textContent = copy.lead;
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) ogTitle.setAttribute("content", copy.title);
      const desc = document.querySelector('meta[name="description"]');
      if (desc) desc.setAttribute("content", copy.description);
      const brandTag = document.querySelector(".brand-tag");
      if (brandTag) brandTag.textContent = copy.pill;
    }
    applyAppBranding();

    await loadSharedPosts();
    await refreshSiteRole();

    // Opening the studio URL directly while signed out lands on the public home page.
    // Footer / nav links use ?login=1 to open the sign-in screen intentionally.
    if (!hasStudioAccess() && !wantsLogin) {
      window.location.replace("index.html");
      return;
    }

    const googleSlot = $("#owner-google-slot"), googleHint = $("#owner-google-hint"), googleSignout = $("#owner-google-signout");
    const logoutBtn = $("#owner-logout");
    const postForm = $("#post-form"), postHint = $("#post-hint");
    const mediaFileInput = $("#media-file"), mediaFileName = $("#media-file-name"), mediaTitle = $("#media-title"),
      mediaPosterInput = $("#media-poster-file"), mediaProbeHint = $("#media-probe-hint"), mediaUploadBtn = $("#media-upload-btn"),
      mediaCancelBtn = $("#media-cancel-btn"), mediaProgressWrap = $("#media-progress-wrap"), mediaProgressBar = $("#media-progress-bar"),
      mediaProgressLabel = $("#media-progress-label"), mediaLibraryEl = $("#media-library"), mediaEmpty = $("#media-empty"),
      mediaLibraryHint = $("#media-library-hint"), mediaRefreshBtn = $("#media-refresh"), mediaUploadHint = $("#media-upload-hint");

    /* ---------------- state ---------------- */
    let studioPosts = [];
    let admins = [], adminTotal = null;
    let analytics = null;
    let comments = [], commentsLoaded = false;
    let activity = [];
    let dataLoaded = false;
    let wasUnlocked = false;
    let activeTab = "overview";
    let editingSlug = "";
    let curationDraft = { featuredSlug: "", ownersPicks: [], top10: [] };
    let mediaItems = [], mediaLoaded = false, mediaLoading = false, mediaLoadError = "";
    let selectedMediaFile = null, selectedMediaProbe = null, probeSeq = 0;
    let uploadingMedia = false, uploadAbort = false, uploadAbortController = null;

    if (googleSlot) mountGoogleButton(googleSlot);

    /* ---------------- helpers ---------------- */
    function setText(id, value) {
      const el = document.getElementById(id);
      if (!el) return;
      const text = String(value);
      if (el.textContent !== text) el.textContent = text;
    }
    function setHint(el, message, kind) {
      if (!el) return;
      el.textContent = message || "";
      el.classList.remove("error", "ok");
      if (kind === "error" || kind === "ok") el.classList.add(kind);
    }
    function withAlpha(hex, alpha) {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
      if (!m) return `rgba(0,0,0,${alpha})`;
      const n = parseInt(m[1], 16);
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    }
    function formatWatch(seconds) {
      const s = Math.max(0, Math.round(Number(seconds) || 0));
      if (s <= 0) return "0s";
      if (s >= 3600) return Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
      if (s >= 60) return Math.floor(s / 60) + "m " + (s % 60) + "s";
      return s + "s";
    }
    function postTitle(slug) {
      const sp = studioPosts.find((p) => p.slug === slug);
      if (sp && sp.title) return sp.title;
      const base = (A.POSTS || []).find((p) => p.slug === slug);
      if (base && base.title) return base.title;
      const shared = (A.allPosts ? A.allPosts() : []).find((p) => p.slug === slug);
      return (shared && shared.title) || slug;
    }
    function toLocalInput(iso) {
      if (!iso) return "";
      const d = new Date(iso);
      if (!Number.isFinite(d.getTime())) return "";
      const pad = (n) => String(n).padStart(2, "0");
      return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }
    function safeConfirm(message) {
      try { return window.confirm(message); } catch (e) { return false; }
    }

    /* ---------------- owner login unlock animation ---------------- */
    function playUnlockAnimation() {
      if (reduceMotion) return;
      if (document.querySelector(".owner-unlock")) return;
      const overlay = document.createElement("div");
      overlay.className = "owner-unlock";
      overlay.setAttribute("aria-hidden", "true");
      overlay.innerHTML = `
        <div class="owner-unlock-lock">
          <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <rect x="7" y="14" width="18" height="13" rx="2.5"></rect>
            <path class="lock-shackle" d="M11 14V10.5a5 5 0 0 1 10 0V14"></path>
            <circle cx="16" cy="20" r="1.6" fill="currentColor" stroke="none"></circle>
          </svg>
        </div>
        <span class="owner-unlock-line"></span>
        <span class="owner-unlock-label">Studio unlocked</span>`;
      document.body.appendChild(overlay);
      setTimeout(() => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 920);
    }

    /* ---------------- identity / gate ---------------- */
    function fillOwnerName() {
      $$("[data-owner-name]").forEach((el) => { el.textContent = ownerName; });
      $$("[data-owner-initials]").forEach((el) => { el.textContent = initials(ownerName); });
    }

    function renderStats() {
      const nonTrashed = studioPosts.filter((p) => !p.trashed && p.status !== "trash");
      const published = nonTrashed.filter((p) => p.status === "published").length;
      setText("stat-posts", published || nonTrashed.length || 0);
      setText("stat-admins", isOwnerUi() ? (adminTotal === null ? "—" : adminTotal) : "—");
      setText("stat-role-value", (appMode === "admin" || siteRole() === "admin") ? "Admin" : (isOwnerUi() ? "Owner" : "—"));
      const totals = analytics && analytics.totals ? analytics.totals : null;
      setText("stat-views", totals ? totals.views : "—");
      setText("stat-plays", totals ? totals.plays : "—");
      setText("stat-watch", totals ? formatWatch(totals.watchSeconds) : "—");
      setText("stat-likes", totals ? totals.likes : "—");
      setText("stat-comments", totals ? totals.comments : (commentsLoaded ? comments.filter((c) => !c.hidden).length : "—"));
    }

    /* ---------------- tabs / permissions ---------------- */
    function activateTab(name) {
      const target = document.querySelector('[data-studio-section="' + name + '"]');
      if (!target) name = "overview";
      activeTab = name;
      $$(".studio-tab").forEach((btn) => {
        const on = btn.dataset.studioTab === name;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-selected", String(on));
      });
      $$("[data-studio-section]").forEach((sec) => { sec.hidden = sec.dataset.studioSection !== name; });
      if (name === "overview") {
        if (isOwnerUi()) { refreshAnalytics(); }
      } else if (name === "media") {
        if (can("publish") || can("delete")) refreshMedia();
      } else if (name === "comments") {
        refreshComments();
      } else if (name === "system") {
        if (isOwnerUi()) refreshActivity();
      } else if (name === "curation" || name === "site" || name === "profile") {
        fillSettingsForms();
      }
    }

    function applyRoleUI() {
      const owner = isOwnerUi();
      const canCurate = can("curate");
      const canModerate = can("moderate");
      const canPublish = can("publish");
      const canDelete = can("delete");

      $$(".studio-tab").forEach((btn) => {
        const need = btn.dataset.requires;
        let show = true;
        if (need === "owner") show = owner;
        else if (need === "curate") show = canCurate;
        else if (need === "moderate") show = canModerate;
        else if (need === "media") show = canPublish || canDelete;
        btn.hidden = !show;
        if (!show && btn.classList.contains("active")) activateTab("overview");
      });

      const analyticsCard = $("#analytics-card");
      if (analyticsCard) analyticsCard.hidden = !owner;
      const mediaCard = $("#media-upload-card");
      if (mediaCard) mediaCard.hidden = !canPublish;

      const submit = $("#post-submit");
      if (submit) submit.disabled = !canPublish;
      if (mediaUploadBtn) mediaUploadBtn.disabled = !canPublish || uploadingMedia || !selectedMediaFile;
      if (!canPublish && postHint && !postHint.textContent) {
        postHint.textContent = "Your account can review posts but cannot publish or edit them.";
        postHint.classList.remove("ok", "error");
      }
      document.body.dataset.canPublish = canPublish ? "1" : "0";
      document.body.dataset.canDelete = canDelete ? "1" : "0";
      document.body.dataset.canModerate = canModerate ? "1" : "0";
      document.body.dataset.canCurate = canCurate ? "1" : "0";
    }

    function render() {
      const owner = canUseStudio();
      const realRole = siteRole();
      let displayRole = "visitor";
      if (realRole === "owner" && appMode !== "admin") displayRole = "owner";
      else if (realRole === "admin" || (realRole === "owner" && appMode === "admin")) displayRole = "admin";
      if (appMode === "owner" && realRole !== "owner") displayRole = "visitor";
      document.body.dataset.role = displayRole;

      const modePill = $("#studio-mode-pill");
      if (modePill) {
        modePill.textContent = appMode
          ? APP_COPY[appMode].pill
          : (realRole === "admin" ? "Admin workspace" : "Owner workspace");
      }

      gate.hidden = owner;
      panel.hidden = !owner;

      const adminCard = $("#owner-admin-card");
      if (adminCard) adminCard.hidden = !isOwnerUi();
      const ownerLogo = $("#owner-tech-logo");
      if (ownerLogo) ownerLogo.hidden = !(isOwnerUi() && isOwner());
      const roleLabel = $("#studio-role-label");
      if (roleLabel) {
        if (appMode === "owner") roleLabel.textContent = "Owner · full access";
        else if (appMode === "admin") roleLabel.textContent = "Admin app · permitted tools only";
        else roleLabel.textContent = realRole === "admin" ? "Admin · publishing access" : "Owner · full access";
      }

      fillOwnerName();
      if (realRole === "admin") {
        const u = currentUser();
        const barName = document.querySelector(".owner-bar-id strong");
        const barAvatar = document.querySelector("[data-owner-initials]");
        if (u && barName) barName.textContent = u.name;
        if (u && barAvatar) barAvatar.textContent = initials(u.name);
      }

      if (!owner) {
        const user = currentUser();
        if (googleHint) {
          let message = "";
          if (user) {
            if (appMode === "owner" && realRole !== "owner") {
              message = "Signed in as " + user.name + " — the VOX Owner app only accepts the site owner’s Google account. Sign out, then continue with the owner account.";
            } else if (appMode === "admin") {
              message = "Signed in as " + user.name + " — the VOX Admin app only accepts appointed admins or the site owner.";
            } else {
              message = "Signed in as " + user.name + " — that Google account isn’t on the studio access list.";
            }
          }
          googleHint.hidden = !user;
          googleHint.textContent = message;
          googleHint.classList.remove("error", "ok");
          if (user && appMode === "owner" && realRole !== "owner") googleHint.classList.add("error");
        }
        if (googleSignout) googleSignout.hidden = !user;
        // Reset cached workspace data when signed out or outside this app's role.
        dataLoaded = false;
        studioPosts = []; admins = []; adminTotal = null; analytics = null; comments = []; commentsLoaded = false; activity = [];
        mediaItems = []; mediaLoaded = false; mediaLoading = false; mediaLoadError = "";
        uploadAbort = true;
        if (uploadAbortController) { try { uploadAbortController.abort(); } catch (e) { /* ignore */ } }
        if (wasUnlocked || selectedMediaFile) {
          resetPostForm();
          clearMediaSelection();
          window.dispatchEvent(new CustomEvent("vox:studio-signedout"));
        }
      } else {
        if (googleHint) { googleHint.hidden = true; googleHint.textContent = ""; googleHint.classList.remove("error"); }
        if (googleSignout) googleSignout.hidden = true;
      }

      applyRoleUI();
      if (owner) {
        renderStats();
        renderPosts();
        renderMedia();
        if (isOwnerUi()) renderAnalytics();
        if (!dataLoaded) {
          dataLoaded = true;
          if (!wasUnlocked && isOwnerUi()) playUnlockAnimation();
          loadWorkspace();
        } else if (!wasUnlocked && isOwnerUi()) {
          playUnlockAnimation();
        }
        observeReveals(panel);
      }
      wasUnlocked = owner;
    }

    /* ---------------- settings forms ---------------- */
    function fillSettingsForms() {
      const settings = getSiteSettings();
      const site = settings.site || {};
      const profile = settings.profile || {};
      const moderation = settings.moderation || {};

      const setVal = (id, value) => { const el = document.getElementById(id); if (el) el.value = value == null ? "" : String(value); };
      const setChecked = (id, value) => { const el = document.getElementById(id); if (el) el.checked = !!value; };

      setVal("site-hero-title", site.heroTitle);
      setVal("site-hero-subtitle", site.heroSubtitle);
      const banner = site.banner || {};
      setChecked("banner-active", banner.active);
      setVal("banner-text", banner.text);
      setVal("banner-link-label", banner.linkLabel);
      setVal("banner-link-url", banner.linkUrl);

      setVal("profile-name", profile.name);
      setVal("profile-avatar", profile.avatar);
      setVal("profile-tagline", profile.tagline);
      setVal("profile-signature", profile.signature);

      const bannedEl = $("#banned-words");
      if (bannedEl && document.activeElement !== bannedEl) {
        bannedEl.value = (Array.isArray(moderation.bannedWords) ? moderation.bannedWords : []).join("\n");
      }

      loadCurationDraft(site);
    }

    /* ---------------- posts ---------------- */
    function resetPostForm() {
      if (!postForm) return;
      postForm.reset();
      editingSlug = "";
      const editSlugEl = $("#post-edit-slug"); if (editSlugEl) editSlugEl.value = "";
      const titleEl = $("#post-form-title"); if (titleEl) titleEl.textContent = "Publish content";
      const kickerEl = $("#post-form-kicker"); if (kickerEl) kickerEl.textContent = "New post";
      const submitEl = $("#post-submit"); if (submitEl) submitEl.textContent = "Publish post";
      const cancelEl = $("#post-cancel-edit"); if (cancelEl) cancelEl.hidden = true;
      const statusEl = $("#post-status"); if (statusEl) statusEl.value = "published";
      const scheduleField = $("#post-schedule-field"); if (scheduleField) scheduleField.hidden = true;
      const scheduleEl = $("#post-scheduled-at"); if (scheduleEl) scheduleEl.value = "";
      $$(".invalid", postForm).forEach((el) => el.classList.remove("invalid"));
      applyRoleUI();
    }

    function startEditPost(post) {
      if (!post || !postForm) return;
      editingSlug = post.slug;
      const setVal = (id, value) => { const el = document.getElementById(id); if (el) el.value = value == null ? "" : String(value); };
      setVal("post-edit-slug", post.slug);
      setVal("post-title", post.title);
      setVal("post-category", post.category || "Updates");
      setVal("post-excerpt", post.excerpt);
      setVal("post-content", post.content);
      setVal("post-video", post.youtube && !post.video ? "https://www.youtube.com/watch?v=" + post.youtube : (post.video || ""));
      setVal("post-poster", post.poster || "");
      setVal("post-duration", post.duration || "");
      const statusEl = $("#post-status");
      const status = post.status === "draft" || post.status === "scheduled" ? post.status : "published";
      if (statusEl) statusEl.value = status;
      const scheduleField = $("#post-schedule-field");
      if (scheduleField) scheduleField.hidden = status !== "scheduled";
      setVal("post-scheduled-at", post.scheduledAt ? toLocalInput(post.scheduledAt) : "");
      const titleEl = $("#post-form-title"); if (titleEl) titleEl.textContent = "Edit post";
      const kickerEl = $("#post-form-kicker"); if (kickerEl) kickerEl.textContent = "Editing";
      const submitEl = $("#post-submit"); if (submitEl) submitEl.textContent = "Save changes";
      const cancelEl = $("#post-cancel-edit"); if (cancelEl) cancelEl.hidden = false;
      setHint(postHint, "", "");
      activateTab("posts");
      try { postForm.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }); } catch (e) { /* ignore */ }
    }

    function statusPill(status) {
      const label = status === "published" ? "Published" : status === "draft" ? "Draft" : status === "scheduled" ? "Scheduled" : "Trash";
      return '<span class="status-pill is-' + esc(status) + '">' + esc(label) + "</span>";
    }

    function renderPosts() {
      const listEl = $("#studio-posts"), emptyEl = $("#studio-posts-empty");
      if (!listEl) return;
      const filterEl = $("#post-filter");
      const filter = filterEl ? filterEl.value : "all";
      const canPublish = can("publish");
      const canDelete = can("delete");
      const owner = isOwnerUi();
      const visible = studioPosts.filter((p) => {
        const st = p.trashed ? "trash" : (p.status || "published");
        return filter === "all" || st === filter;
      });
      if (emptyEl) {
        emptyEl.hidden = visible.length > 0;
        emptyEl.textContent = studioPosts.length ? "No posts match this filter." : "No posts in the studio yet.";
      }
      listEl.innerHTML = visible.map((p) => {
        const slug = esc(p.slug);
        const st = p.trashed ? "trash" : (p.status || "published");
        const trashed = st === "trash";
        const when = st === "scheduled" && p.scheduledAt
          ? "Goes live " + fmtDate(String(p.scheduledAt).slice(0, 10))
          : fmtDate(String(p.date || p.updatedAt || "").slice(0, 10));
        const author = p.author || ownerName;
        const actions = trashed
          ? (owner
              ? '<button class="btn btn-ghost btn-sm" type="button" data-restore-post="' + slug + '">Restore</button>' +
                '<button class="btn btn-danger btn-sm" type="button" data-purge-post="' + slug + '">Delete forever</button>'
              : "")
          : (canPublish ? '<button class="btn btn-ghost btn-sm" type="button" data-edit-post="' + slug + '">Edit</button>' : "") +
            (st === "published" ? '<a class="btn btn-ghost btn-sm" href="post.html?slug=' + slug + '">View</a>' : "") +
            (canDelete ? '<button class="btn btn-danger btn-sm" type="button" data-delete-post="' + slug + '">Trash</button>' : "");
        return '<li class="studio-post" data-post="' + slug + '" data-shared="1" data-status="' + esc(st) + '">' +
          '<div class="studio-post-main">' +
            statusPill(st) +
            '<strong class="studio-post-title">' + esc(p.title || "Untitled") + "</strong>" +
            '<span class="studio-post-meta">' + esc(p.category || "Updates") + " · " + esc(when || "") + " · " + esc(author) + "</span>" +
          "</div>" +
          '<div class="studio-post-actions">' + actions + "</div>" +
        "</li>";
      }).join("");
    }

    /* ---------------- media library ---------------- */
    function formatBytes(value) {
      const n = Number(value) || 0;
      if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
      if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
      if (n >= 1024) return Math.round(n / 1024) + " KB";
      return n + " bytes";
    }
    function formatDuration(seconds) {
      const s = Math.max(0, Math.round(Number(seconds) || 0));
      if (s <= 0) return "0:00";
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = String(s % 60).padStart(2, "0");
      return h > 0 ? h + ":" + String(m).padStart(2, "0") + ":" + sec : m + ":" + sec;
    }
    function setMediaProgress(pct, label) {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      if (mediaProgressWrap) mediaProgressWrap.hidden = false;
      if (mediaProgressBar) mediaProgressBar.style.width = clamped + "%";
      if (mediaProgressLabel) mediaProgressLabel.textContent = label || "";
    }
    function clearMediaSelection() {
      probeSeq++;
      selectedMediaFile = null;
      selectedMediaProbe = null;
      if (uploadAbortController) { try { uploadAbortController.abort(); } catch (e) { /* ignore */ } uploadAbortController = null; }
      if (mediaFileInput) mediaFileInput.value = "";
      if (mediaPosterInput) mediaPosterInput.value = "";
      if (mediaTitle) mediaTitle.value = "";
      if (mediaFileName) mediaFileName.textContent = "No video chosen yet";
      if (mediaProbeHint) { mediaProbeHint.textContent = ""; mediaProbeHint.classList.remove("error", "ok"); }
      if (mediaUploadBtn) mediaUploadBtn.disabled = true;
      if (!uploadingMedia) {
        if (mediaProgressWrap) mediaProgressWrap.hidden = true;
        if (mediaProgressBar) mediaProgressBar.style.width = "0%";
        if (mediaProgressLabel) mediaProgressLabel.textContent = "";
      }
      if (mediaUploadHint) { mediaUploadHint.textContent = ""; mediaUploadHint.classList.remove("error", "ok"); }
    }
    function probeVideoFile(file) {
      return new Promise((resolve) => {
        if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function" || typeof document.createElement !== "function") {
          resolve({ duration: 0, posterBlob: null });
          return;
        }
        let url;
        try { url = URL.createObjectURL(file); } catch (e) { resolve({ duration: 0, posterBlob: null }); return; }
        const video = document.createElement("video");
        video.preload = "auto";
        video.muted = true;
        video.playsInline = true;
        let finished = false;
        let timer = 0;
        const cleanup = () => {
          if (timer) clearTimeout(timer);
          try { video.removeAttribute("src"); video.load(); } catch (e) { /* ignore */ }
          try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        };
        const finish = (result) => {
          if (finished) return;
          finished = true;
          cleanup();
          resolve(result);
        };
        timer = setTimeout(() => finish({ duration: 0, posterBlob: null }), 9000);
        video.addEventListener("error", () => finish({ duration: 0, posterBlob: null }), { once: true });
        video.addEventListener("loadedmetadata", () => {
          const rawDur = Number(video.duration);
          const validDur = Number.isFinite(rawDur) && rawDur > 0;
          const duration = validDur ? Math.max(1, Math.round(rawDur)) : 0;
          const w = Number(video.videoWidth) || 0, h = Number(video.videoHeight) || 0;
          if (!w || !h) { finish({ duration, posterBlob: null }); return; }
          const total = validDur ? rawDur : 1;
          const seekTo = Math.min(Math.max(0.1, total * 0.08), Math.max(0, total - 0.15));
          let captured = false;
          const capture = () => {
            if (captured || finished) return;
            captured = true;
            try {
              const scale = Math.min(1, 1280 / w);
              const canvas = document.createElement("canvas");
              canvas.width = Math.max(1, Math.round(w * scale));
              canvas.height = Math.max(1, Math.round(h * scale));
              const ctx = canvas.getContext("2d");
              if (!ctx || typeof canvas.toBlob !== "function") { finish({ duration, posterBlob: null }); return; }
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              canvas.toBlob((blob) => {
                finish({ duration, posterBlob: blob && blob.size > 0 && blob.size <= MEDIA_MAX_POSTER_BYTES ? blob : null });
              }, "image/jpeg", 0.82);
            } catch (e) { finish({ duration, posterBlob: null }); }
          };
          video.addEventListener("seeked", capture, { once: true });
          try { video.currentTime = seekTo; } catch (e) { capture(); }
        }, { once: true });
        video.src = url;
        try { video.load(); } catch (e) { /* ignore */ }
      });
    }
    async function handleMediaFileChosen() {
      if (uploadingMedia) return;
      const file = mediaFileInput && mediaFileInput.files && mediaFileInput.files[0];
      if (!file) return;
      const name = String(file.name || "video");
      if (!MEDIA_EXTS.test(name)) {
        if (mediaFileInput) mediaFileInput.value = "";
        setHint(mediaProbeHint, "Choose an MP4, M4V, WebM or MOV video.", "error");
        return;
      }
      if (!(Number(file.size) > 0)) {
        if (mediaFileInput) mediaFileInput.value = "";
        setHint(mediaProbeHint, "That video file is empty.", "error");
        return;
      }
      if (Number(file.size) > MEDIA_MAX_BYTES) {
        if (mediaFileInput) mediaFileInput.value = "";
        setHint(mediaProbeHint, "Videos can be up to 2 GB.", "error");
        return;
      }
      selectedMediaFile = file;
      selectedMediaProbe = null;
      if (mediaFileName) mediaFileName.textContent = name + " · " + formatBytes(file.size);
      if (mediaTitle) {
        const base = name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
        mediaTitle.value = base || "Untitled video";
      }
      if (mediaUploadHint) { mediaUploadHint.textContent = ""; mediaUploadHint.classList.remove("error", "ok"); }
      if (mediaProgressWrap) mediaProgressWrap.hidden = true;
      if (mediaProbeHint) { mediaProbeHint.textContent = "Reading duration and poster frame…"; mediaProbeHint.classList.remove("error", "ok"); }
      if (mediaUploadBtn) mediaUploadBtn.disabled = !can("publish");
      const seq = ++probeSeq;
      const result = await probeVideoFile(file);
      if (seq !== probeSeq || selectedMediaFile !== file) return;
      selectedMediaProbe = result;
      const bits = [];
      if (result.duration > 0) bits.push("Duration " + formatDuration(result.duration));
      else bits.push("Duration unknown — enter it in the post form");
      bits.push(result.posterBlob ? "poster frame ready" : "add a poster image if you want one");
      setHint(mediaProbeHint, bits.join(" · ") + ".", result.duration > 0 ? "ok" : "");
    }
    function renderMedia() {
      if (!mediaLibraryEl) return;
      const canPublish = can("publish");
      const canDelete = can("delete");
      if (mediaLibraryHint) {
        if (mediaLoadError) setHint(mediaLibraryHint, mediaLoadError, "error");
        else if (!mediaLoading) { mediaLibraryHint.textContent = ""; mediaLibraryHint.classList.remove("error", "ok"); }
      }
      if (mediaEmpty) {
        const show = mediaItems.length === 0;
        mediaEmpty.hidden = !show;
        mediaEmpty.textContent = mediaLoading ? "Loading media library…" : (mediaLoadError ? "Media library unavailable right now." : "No videos uploaded yet.");
      }
      mediaLibraryEl.innerHTML = mediaItems.map((it) => {
        const id = /^[a-f0-9]{12,32}$/.test(String(it.id || "")) ? String(it.id) : "";
        if (!id) return "";
        const title = esc(it.title || "Untitled video");
        const mediaUrl = "/media/" + id;
        const posterUrl = it.poster ? mediaUrl + "/poster" : "";
        const meta = [formatDuration(it.duration), formatBytes(it.size), fmtDate(String(it.createdAt || "").slice(0, 10))].filter(Boolean).join(" · ");
        return '<li class="media-item" data-media-id="' + id + '">' +
          '<div class="media-thumb">' +
            (posterUrl
              ? '<img src="' + esc(posterUrl) + '" alt="" loading="lazy" decoding="async">'
              : '<span class="media-thumb-glyph" aria-hidden="true">▶</span>') +
          "</div>" +
          '<div class="media-info">' +
            '<strong class="media-title">' + title + "</strong>" +
            '<span class="media-meta">' + esc(meta) + "</span>" +
            (it.filename ? '<span class="media-meta">' + esc(it.filename) + "</span>" : "") +
          "</div>" +
          '<div class="media-actions">' +
            (canPublish ? '<button class="btn btn-primary btn-sm" type="button" data-media-post="' + id + '">Create post</button>' : "") +
            '<a class="btn btn-ghost btn-sm" href="' + esc(mediaUrl) + '" target="_blank" rel="noopener">Open</a>' +
            (canDelete ? '<button class="btn btn-danger btn-sm" type="button" data-media-delete="' + id + '">Delete</button>' : "") +
          "</div>" +
        "</li>";
      }).join("");
    }
    async function refreshMedia() {
      if (!canUseStudio()) return false;
      if (mediaLoading) return false;
      if (!can("publish") && !can("delete")) return false;
      mediaLoading = true;
      mediaLoadError = "";
      renderMedia();
      let ok = true;
      try {
        mediaItems = await listMedia();
        mediaLoaded = true;
      } catch (error) {
        ok = false;
        mediaLoadError = (error && error.message) || "Could not load the media library.";
      } finally {
        mediaLoading = false;
        renderMedia();
      }
      return ok;
    }
    function createPostFromMedia(item) {
      if (!item || !item.id) return;
      if (!can("publish")) { toast("Publish permission is required."); return; }
      if (!postForm) return;
      resetPostForm();
      activateTab("posts");
      const setVal = (id, value) => { const el = document.getElementById(id); if (el) el.value = value == null ? "" : String(value); };
      const mediaUrl = "/media/" + item.id;
      const dur = Number(item.duration) || 0;
      setVal("post-title", item.title || "");
      setVal("post-video", mediaUrl);
      setVal("post-poster", item.poster ? mediaUrl + "/poster" : "");
      setVal("post-duration", dur > 0 ? String(Math.round(dur)) : "");
      setHint(postHint, "Video added from the media library. Write an excerpt and content, then publish.", "ok");
      try { postForm.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }); } catch (e) { /* ignore */ }
      const excerpt = $("#post-excerpt");
      if (excerpt) { try { excerpt.focus(); } catch (e) { /* ignore */ } }
    }
    async function startMediaUpload() {
      if (uploadingMedia) return;
      if (!canUseStudio() || !can("publish")) {
        setHint(mediaUploadHint, "Publishing permission is required to upload videos.", "error");
        return;
      }
      const file = selectedMediaFile;
      if (!file) { setHint(mediaUploadHint, "Choose a video file first.", "error"); return; }
      if (Number(file.size) > MEDIA_MAX_BYTES) { setHint(mediaUploadHint, "Videos can be up to 2 GB.", "error"); return; }
      const title = ((mediaTitle && mediaTitle.value) || "").trim().slice(0, 120)
        || String(file.name || "Untitled video").replace(/\.[^.]+$/, "").slice(0, 120)
        || "Untitled video";
      let posterBlob = null;
      const posterFile = mediaPosterInput && mediaPosterInput.files && mediaPosterInput.files[0];
      if (posterFile) {
        if (!MEDIA_POSTER_TYPES.includes(String(posterFile.type || "").toLowerCase())) {
          setHint(mediaUploadHint, "Poster must be a JPEG, PNG or WebP image.", "error");
          return;
        }
        if (Number(posterFile.size) > MEDIA_MAX_POSTER_BYTES) {
          setHint(mediaUploadHint, "Poster image is too large (4 MB max).", "error");
          return;
        }
        posterBlob = posterFile;
      }
      uploadingMedia = true;
      uploadAbort = false;
      uploadAbortController = null;
      if (mediaUploadBtn) mediaUploadBtn.disabled = true;
      if (mediaCancelBtn) mediaCancelBtn.hidden = false;
      if (mediaRefreshBtn) mediaRefreshBtn.disabled = true;
      setHint(mediaUploadHint, "", "");
      let succeeded = false;
      try {
        let probe = selectedMediaProbe;
        if (!probe) {
          setMediaProgress(0, "Reading video details…");
          probe = await probeVideoFile(file);
          if (uploadAbort) throw new Error("UPLOAD_CANCELLED");
          selectedMediaProbe = probe;
        }
        if (!posterBlob && probe.posterBlob) posterBlob = probe.posterBlob;
        setMediaProgress(0, "Starting upload…");
        const init = await initMediaUpload({ filename: file.name, size: file.size, title });
        const uploadId = String((init && init.uploadId) || "");
        const chunkSize = Math.max(256 * 1024, Number(init && init.chunkSize) || 4 * 1024 * 1024);
        if (!/^[a-f0-9]{12,32}$/.test(uploadId)) throw new Error("The media server did not start the upload.");
        let offset = 0, index = 0, retries = 0;
        while (offset < file.size) {
          if (uploadAbort) throw new Error("UPLOAD_CANCELLED");
          const end = Math.min(file.size, offset + chunkSize);
          const chunk = file.slice(offset, end);
          uploadAbortController = typeof AbortController === "function" ? new AbortController() : null;
          try {
            await uploadMediaChunk(uploadId, index, chunk, uploadAbortController ? uploadAbortController.signal : undefined);
            offset = end;
            index++;
            retries = 0;
            const pct = Math.min(100, Math.round((offset / file.size) * 100));
            setMediaProgress(pct, "Uploading " + pct + "% · " + formatBytes(offset) + " of " + formatBytes(file.size));
          } catch (error) {
            uploadAbortController = null;
            if (uploadAbort) throw new Error("UPLOAD_CANCELLED");
            retries++;
            if (retries > 3) throw error;
            setMediaProgress(Math.min(100, Math.round((offset / file.size) * 100)), "Connection hiccup — retrying chunk " + (index + 1) + "…");
            await new Promise((resolve) => setTimeout(resolve, 900 * retries));
          }
        }
        uploadAbortController = null;
        setMediaProgress(100, "Finishing upload…");
        const item = await completeMediaUpload(uploadId, { title, duration: probe.duration || 0 });
        if (!item || !/^[a-f0-9]{12,32}$/.test(String(item.id || ""))) throw new Error("The media server did not return the saved video.");
        let saved = item;
        if (posterBlob) {
          try {
            const updated = await uploadMediaPoster(saved.id, posterBlob);
            if (updated) saved = updated;
          } catch (e) { /* the video is saved; a poster can be added later by a new upload */ }
        }
        mediaItems = [saved].concat(mediaItems.filter((it) => it.id !== saved.id));
        mediaLoaded = true;
        mediaLoadError = "";
        succeeded = true;
        uploadingMedia = false;
        clearMediaSelection();
        setMediaProgress(100, "Upload complete");
        renderMedia();
        setHint(mediaUploadHint, "Upload complete. Use “Create post” to publish it.", "ok");
        toast("Video added to the media library.");
        if (isOwnerUi()) refreshActivity();
      } catch (error) {
        const aborted = uploadAbort || (error && error.message === "UPLOAD_CANCELLED");
        setHint(mediaUploadHint, aborted ? "Upload cancelled." : ((error && error.message) || "Upload failed. Try again."), aborted ? "" : "error");
        if (!aborted) toast((error && error.message) || "Upload failed.");
      } finally {
        uploadingMedia = false;
        uploadAbort = false;
        uploadAbortController = null;
        if (mediaCancelBtn) mediaCancelBtn.hidden = true;
        if (mediaRefreshBtn) mediaRefreshBtn.disabled = false;
        if (!succeeded) {
          if (mediaUploadBtn) mediaUploadBtn.disabled = !can("publish") || !selectedMediaFile;
          applyRoleUI();
        }
      }
    }

    /* ---------------- curation ---------------- */
    function curationPostsList() {
      const map = new Map();
      studioPosts.filter((p) => !p.trashed && p.status !== "trash").forEach((p) => {
        map.set(p.slug, { slug: p.slug, title: p.title || p.slug, category: p.category || "Updates" });
      });
      (A.POSTS || []).forEach((p) => {
        if (!map.has(p.slug)) map.set(p.slug, { slug: p.slug, title: p.title, category: p.category });
      });
      return Array.from(map.values()).sort((a, b) => String(a.title).localeCompare(String(b.title)));
    }

    function loadCurationDraft(site) {
      const s = site || {};
      const defaultTop = (A.sortedPosts ? A.sortedPosts() : []).slice(0, 10).map((p) => p.slug);
      const savedTop = Array.isArray(s.top10) && s.top10.length ? s.top10.slice(0, 10) : defaultTop;
      curationDraft = {
        featuredSlug: s.featuredSlug || "",
        ownersPicks: Array.isArray(s.ownersPicks) ? s.ownersPicks.slice() : [],
        top10: savedTop.filter(Boolean).slice(0, 10),
      };
      renderCurationForm();
    }

    function renderCurationForm() {
      const list = curationPostsList();
      const featuredSel = $("#curation-featured");
      if (featuredSel) {
        const current = curationDraft.featuredSlug;
        featuredSel.innerHTML = '<option value="">None (automatic order)</option>' + list.map((p) =>
          '<option value="' + esc(p.slug) + '">' + esc(p.title) + " · " + esc(p.category || "") + "</option>"
        ).join("");
        featuredSel.value = list.some((p) => p.slug === current) ? current : "";
      }
      const picksEl = $("#curation-picks");
      if (picksEl) {
        picksEl.innerHTML = list.map((p) => {
          const checked = curationDraft.ownersPicks.includes(p.slug) ? " checked" : "";
          return '<label class="pick-option"><input type="checkbox" value="' + esc(p.slug) + '"' + checked + ">" +
            "<span><strong>" + esc(p.title) + "</strong> · " + esc(p.category || "") + "</span></label>";
        }).join("");
      }
      renderTop10Editor();
    }

    function renderTop10Editor() {
      const listEl = $("#curation-top10-list");
      const addSel = $("#curation-top10-add");
      if (!listEl) return;
      const items = curationDraft.top10;
      listEl.innerHTML = items.map((slug, i) =>
        '<li class="top10-row" data-top10-slug="' + esc(slug) + '">' +
          '<span class="top10-rank">' + (i + 1) + "</span>" +
          '<span class="top10-title">' + esc(postTitle(slug)) + "</span>" +
          '<span class="top10-controls">' +
            '<button class="icon-action" type="button" data-top10-move="up" data-index="' + i + '" aria-label="Move up"' + (i === 0 ? " disabled" : "") + ">↑</button>" +
            '<button class="icon-action" type="button" data-top10-move="down" data-index="' + i + '" aria-label="Move down"' + (i === items.length - 1 ? " disabled" : "") + ">↓</button>" +
            '<button class="icon-action" type="button" data-top10-remove="' + i + '" aria-label="Remove">×</button>' +
          "</span>" +
        "</li>"
      ).join("");
      if (addSel) {
        const available = curationPostsList().filter((p) => !items.includes(p.slug));
        addSel.innerHTML = available.length
          ? available.map((p) => '<option value="' + esc(p.slug) + '">' + esc(p.title) + "</option>").join("")
          : '<option value="">All posts are in the Top 10</option>';
        addSel.disabled = !available.length || items.length >= 10;
      }
    }

    /* ---------------- moderation ---------------- */
    function renderModeration() {
      const listEl = $("#moderation-list"), emptyEl = $("#moderation-empty");
      if (!listEl) return;
      if (emptyEl) emptyEl.hidden = comments.length > 0;
      listEl.innerHTML = comments.map((c) => {
        const id = esc(c.id || "");
        const badges = [];
        if (c.owner) badges.push('<span class="flag-pill is-on">Owner</span>');
        if (c.admin) badges.push('<span class="flag-pill">Admin</span>');
        if (c.pinned) badges.push('<span class="flag-pill is-on">Pinned</span>');
        if (c.featured) badges.push('<span class="flag-pill is-on">Featured</span>');
        if (c.hidden) badges.push('<span class="flag-pill">Hidden</span>');
        return '<li class="moderation-item' + (c.hidden ? " is-hidden" : "") + '" data-comment-id="' + id + '">' +
          '<div class="moderation-head"><strong>' + esc(c.name || "Listener") + "</strong>" + badges.join("") +
            '<span class="moderation-meta">on ' + esc(postTitle(c.slug || "")) + " · " + esc(c.date ? timeAgo(c.date) : "") + "</span></div>" +
          '<p class="moderation-text">' + esc(c.text || "") + "</p>" +
          '<div class="moderation-actions">' +
            '<button class="btn btn-ghost btn-sm" type="button" data-comment-action="pin" data-comment-id="' + id + '">' + (c.pinned ? "Unpin" : "Pin") + "</button>" +
            '<button class="btn btn-ghost btn-sm" type="button" data-comment-action="feature" data-comment-id="' + id + '">' + (c.featured ? "Unfeature" : "Feature") + "</button>" +
            '<button class="btn btn-ghost btn-sm" type="button" data-comment-action="hide" data-comment-id="' + id + '">' + (c.hidden ? "Unhide" : "Hide") + "</button>" +
            '<button class="btn btn-danger btn-sm" type="button" data-comment-action="delete" data-comment-id="' + id + '">Delete</button>' +
          "</div>" +
        "</li>";
      }).join("");
    }

    /* ---------------- analytics ---------------- */
    function renderAnalytics() {
      const chartEl = $("#analytics-chart");
      const tbody = $("#analytics-top");
      if (!analytics) return;
      const days = Array.isArray(analytics.days) ? analytics.days : [];
      if (chartEl) {
        if (!days.length) {
          chartEl.innerHTML = '<p class="chart-empty">No activity recorded yet.</p>';
        } else {
          const max = Math.max(1, ...days.map((d) => Math.max(Number(d.views) || 0, Number(d.plays) || 0)));
          chartEl.innerHTML = days.map((d) => {
            const views = Number(d.views) || 0, plays = Number(d.plays) || 0;
            const vh = Math.max(views > 0 ? 4 : 0, Math.round((views / max) * 100));
            const ph = Math.max(plays > 0 ? 4 : 0, Math.round((plays / max) * 100));
            return '<div class="chart-col" title="' + esc(d.day) + " · " + views + " views · " + plays + ' plays">' +
              '<div class="chart-bars"><span class="chart-bar views" style="height:' + vh + '%"></span><span class="chart-bar plays" style="height:' + ph + '%"></span></div>' +
              '<span class="chart-label">' + esc(String(d.day || "").slice(5)) + "</span></div>";
          }).join("");
        }
      }
      if (tbody) {
        const top = Array.isArray(analytics.top) ? analytics.top : [];
        tbody.innerHTML = top.length
          ? top.map((row) =>
              "<tr><td>" + esc(postTitle(row.slug)) + "</td><td>" + (Number(row.views) || 0) + "</td><td>" +
              (Number(row.plays) || 0) + "</td><td>" + esc(formatWatch(row.watchSeconds)) + "</td><td>" + (Number(row.likes) || 0) + "</td></tr>"
            ).join("")
          : '<tr><td colspan="5" class="empty-cell">No activity recorded yet.</td></tr>';
      }
    }

    /* ---------------- access list ---------------- */
    function renderAdmins() {
      const adminList = $("#studio-admins");
      if (!adminList) return;
      adminList.innerHTML = admins.map((item) => {
        const email = esc(item.email || "");
        const ownerRole = item.role === "owner";
        const suspended = !!item.suspended || item.status === "suspended";
        const perms = Array.isArray(item.permissions) ? item.permissions : ["publish", "delete"];
        const lastSeen = item.lastSeenAt ? "Last active " + timeAgo(item.lastSeenAt) : "No studio sign-in yet";
        const permRow = ownerRole
          ? ""
          : '<div class="admin-row-perms">' + PERM_LIST.map((p) =>
              '<label class="perm-option"><input type="checkbox" data-admin-perm="' + p + '" data-email="' + email + '"' + (perms.includes(p) ? " checked" : "") + "> " + esc(PERM_LABELS[p]) + "</label>"
            ).join("") + "</div>";
        return '<li class="admin-row" data-admin-email="' + email + '">' +
          '<div class="admin-row-main">' +
            '<span class="admin-email">' + email + "</span>" +
            '<span class="role-pill' + (ownerRole ? " is-owner" : "") + '">' + (ownerRole ? "Owner" : "Admin") + "</span>" +
            (suspended ? '<span class="role-pill is-suspended">Suspended</span>' : "") +
            '<span class="admin-meta">' + esc(lastSeen) + "</span>" +
            '<div class="admin-row-actions">' +
              '<button class="btn btn-ghost btn-sm" type="button" data-suspend-admin="' + email + '" data-suspended="' + (suspended ? "1" : "0") + '">' + (suspended ? "Reactivate" : "Suspend") + "</button>" +
              '<button class="btn btn-danger btn-sm" type="button" data-remove-admin="' + email + '">Remove</button>' +
            "</div>" +
          "</div>" + permRow +
        "</li>";
      }).join("");
    }

    /* ---------------- activity log ---------------- */
    function renderActivity() {
      const listEl = $("#activity-list"), emptyEl = $("#activity-empty");
      if (!listEl) return;
      if (emptyEl) emptyEl.hidden = activity.length > 0;
      listEl.innerHTML = activity.map((item) => {
        const action = String(item.action || "").replace(/\./g, " ");
        const detail = [item.target, item.detail].filter(Boolean).join(" — ");
        return '<li class="activity-item">' +
          '<time class="activity-time" datetime="' + esc(item.at || "") + '">' + esc(item.at ? timeAgo(item.at) : "") + "</time>" +
          '<div class="activity-body"><span class="activity-action">' + esc(action) + "</span>" +
            '<span class="activity-detail">' + esc(detail || "—") + "</span>" +
            '<span class="activity-actor">' + esc(item.actor || "Owner") + "</span></div>" +
        "</li>";
      }).join("");
    }

    /* ---------------- data loading ---------------- */
    async function refreshPosts() {
      try {
        const list = await listStudioPosts();
        studioPosts = Array.isArray(list) ? list : [];
      } catch (e) { /* keep last known list */ }
      renderPosts();
      renderStats();
      if (activeTab === "curation") renderCurationForm();
    }

    async function refreshSettings() {
      try { await loadFullSettings(); } catch (e) { /* fall back to public settings */ }
      fillSettingsForms();
    }

    async function refreshAdmins() {
      if (!isOwnerUi()) return;
      try {
        const list = await listSiteAdmins();
        admins = Array.isArray(list) ? list : [];
        adminTotal = admins.length;
        renderAdmins();
        renderStats();
      } catch (e) { /* leave last known list */ }
    }

    async function refreshAnalytics() {
      if (!isOwnerUi()) return;
      try {
        const data = await getAnalytics();
        if (data && data.totals) {
          analytics = data;
          renderAnalytics();
          renderStats();
        }
      } catch (e) { /* analytics unavailable */ }
    }

    async function refreshComments() {
      if (!can("moderate")) return;
      try {
        const list = await listAllComments();
        comments = Array.isArray(list) ? list : [];
        commentsLoaded = true;
        renderModeration();
        renderStats();
      } catch (e) { /* leave last known list */ }
    }

    async function refreshActivity() {
      if (!isOwnerUi()) return;
      try {
        const list = await listActivity(60);
        activity = Array.isArray(list) ? list : [];
        renderActivity();
      } catch (e) { /* leave last known list */ }
    }

    async function loadWorkspace() {
      const tasks = [refreshPosts(), refreshSettings()];
      if (can("moderate")) tasks.push(refreshComments());
      if (isOwnerUi()) tasks.push(refreshAdmins(), refreshAnalytics(), refreshActivity());
      await Promise.allSettled(tasks);
      fillSettingsForms();
      if (can("moderate")) await refreshComments();
    }

    /* ---------------- auth UI events ---------------- */
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        ownerLogout();
        signOutUser();
        render();
        toast("Signed out.");
      });
    }
    if (googleSignout) {
      googleSignout.addEventListener("click", () => {
        signOutUser();
        render();
        toast("Signed out.");
      });
    }

    /* ---------------- tabs ---------------- */
    $$(".studio-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.hidden) return;
        activateTab(btn.dataset.studioTab || "overview");
      });
    });

    /* ---------------- post composer ---------------- */
    if (postForm) {
      const statusEl = $("#post-status");
      const scheduleField = $("#post-schedule-field");
      if (statusEl) {
        statusEl.addEventListener("change", () => {
          if (scheduleField) scheduleField.hidden = statusEl.value !== "scheduled";
        });
      }
      postForm.addEventListener("input", (e) => {
        if (e.target && e.target.classList) e.target.classList.remove("invalid");
        if (postHint && postHint.classList.contains("error")) {
          postHint.textContent = "";
          postHint.classList.remove("error");
        }
      });
      const cancelEditBtn = $("#post-cancel-edit");
      if (cancelEditBtn) {
        cancelEditBtn.addEventListener("click", () => {
          resetPostForm();
          setHint(postHint, "", "");
        });
      }
      postForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!canUseStudio()) {
          render();
          setHint(postHint, "Sign in with an appointed Google admin account to publish posts.", "error");
          toast("Google admin access is required.");
          return;
        }
        if (!can("publish")) {
          setHint(postHint, "Your account does not have permission to publish or edit posts.", "error");
          return;
        }
        const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
        const data = {
          title: val("post-title"),
          category: val("post-category"),
          excerpt: val("post-excerpt"),
          content: val("post-content"),
          video: val("post-video"),
          poster: val("post-poster"),
          duration: val("post-duration"),
        };
        const status = val("post-status") || "published";
        data.status = status;
        if (status === "scheduled") {
          const rawTime = val("post-scheduled-at");
          const when = rawTime ? new Date(rawTime) : null;
          if (!when || !Number.isFinite(when.getTime())) {
            const field = $("#post-scheduled-at");
            if (field) { field.classList.add("invalid"); field.focus(); }
            setHint(postHint, "Pick a date and time to schedule this post.", "error");
            return;
          }
          data.scheduledAt = when.toISOString();
        }
        const yt = data.video.match(/^https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/i);
        if (yt) { data.youtube = yt[1]; data.video = ""; }
        const plainContent = data.content.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&[a-z0-9#]+;/gi, " ").trim();
        const lengthChecks = [
          ["post-title", data.title.length >= 3 && data.title.length <= 120, "Title must be 3–120 characters."],
          ["post-excerpt", data.excerpt.length >= 10 && data.excerpt.length <= 400, "Excerpt must be 10–400 characters."],
          ["post-content", plainContent.length >= 10 && data.content.length <= 40000, "Post content needs 10–40,000 characters, with at least 10 readable characters."],
        ];
        const invalidField = lengthChecks.find(([, valid]) => !valid);
        if (invalidField) {
          const [id, , message] = invalidField;
          const field = document.getElementById(id);
          if (field) { field.classList.add("invalid"); field.focus(); }
          setHint(postHint, message, "error");
          return;
        }
        const submitBtn = $("#post-submit");
        if (submitBtn) submitBtn.disabled = true;
        try {
          const editing = !!editingSlug;
          const post = editing ? await updateSitePost(editingSlug, data) : await publishSitePost(data);
          const savedStatus = (post && post.status) || status;
          const savedTitle = (post && post.title) || data.title;
          const savedSlug = (post && post.slug) || editingSlug;
          resetPostForm();
          await refreshPosts();
          if (savedStatus === "draft") {
            if (postHint) {
              postHint.innerHTML = "Draft saved privately in the studio.";
              postHint.classList.remove("error"); postHint.classList.add("ok");
            }
            toast("Draft saved.");
          } else if (savedStatus === "scheduled") {
            if (postHint) {
              postHint.innerHTML = "Scheduled for " + esc(new Date(data.scheduledAt).toLocaleString()) + ".";
              postHint.classList.remove("error"); postHint.classList.add("ok");
            }
            toast("Post scheduled.");
          } else {
            if (postHint) {
              postHint.innerHTML = (editing ? "Changes saved. " : "Published for everyone. ") +
                '<a href="post.html?slug=' + encodeURIComponent(savedSlug) + '">View “' + esc(savedTitle) + "”</a>";
              postHint.classList.remove("error"); postHint.classList.add("ok");
            }
            toast(editing ? "Post updated." : "Post published for everyone.");
          }
          if (activeTab === "curation") renderCurationForm();
        } catch (error) {
          const message = (error && error.message) || "Could not save this post.";
          setHint(postHint, message, "error");
          toast(message);
        } finally {
          applyRoleUI();
        }
      });
    }

    const postListEl = $("#studio-posts");
    if (postListEl) {
      postListEl.addEventListener("click", async (e) => {
        const editBtn = e.target.closest("[data-edit-post]");
        if (editBtn) {
          if (!can("publish")) { toast("Publish permission is required."); return; }
          const post = studioPosts.find((p) => p.slug === editBtn.dataset.editPost);
          if (post) startEditPost(post);
          return;
        }
        const trashBtn = e.target.closest("[data-delete-post]");
        if (trashBtn) {
          if (!canUseStudio()) { render(); toast("Google admin access is required."); return; }
          if (!can("delete")) { toast("Trash permission is required."); return; }
          const slug = trashBtn.dataset.deletePost;
          const post = studioPosts.find((p) => p.slug === slug);
          if (!post) return;
          if (!safeConfirm("Move “" + (post.title || slug) + "” to Trash? You can restore it later.")) return;
          try {
            await deleteSitePost(slug);
            if (editingSlug === slug) resetPostForm();
            await refreshPosts();
            if (isOwnerUi()) refreshActivity();
            toast("Moved to Trash.");
          } catch (error) { toast((error && error.message) || "Could not move this post to Trash."); }
          return;
        }
        const restoreBtn = e.target.closest("[data-restore-post]");
        if (restoreBtn) {
          if (!isOwnerUi()) { toast("Only the site owner can restore posts."); return; }
          const slug = restoreBtn.dataset.restorePost;
          try { await restoreSitePost(slug); await refreshPosts(); if (isOwnerUi()) refreshActivity(); toast("Post restored."); }
          catch (error) { toast((error && error.message) || "Could not restore this post."); }
          return;
        }
        const purgeBtn = e.target.closest("[data-purge-post]");
        if (purgeBtn) {
          if (!isOwnerUi()) { toast("Only the site owner can permanently delete posts."); return; }
          const slug = purgeBtn.dataset.purgePost;
          if (!safeConfirm("Permanently delete “" + postTitle(slug) + "”? This cannot be undone.")) return;
          try { await purgeSitePost(slug); await refreshPosts(); if (isOwnerUi()) refreshActivity(); toast("Post permanently deleted."); }
          catch (error) { toast((error && error.message) || "Could not permanently delete this post."); }
          return;
        }
      });
    }
    const postFilterEl = $("#post-filter");
    if (postFilterEl) postFilterEl.addEventListener("change", renderPosts);

    /* ---------------- curation events ---------------- */
    const curationForm = $("#curation-form");
    const curationFeatured = $("#curation-featured");
    if (curationFeatured) curationFeatured.addEventListener("change", () => { curationDraft.featuredSlug = curationFeatured.value; });
    const curationPicks = $("#curation-picks");
    if (curationPicks) curationPicks.addEventListener("change", () => {
      curationDraft.ownersPicks = $$('input[type="checkbox"]:checked', curationPicks).map((el) => el.value);
    });
    const top10List = $("#curation-top10-list");
    if (top10List) top10List.addEventListener("click", (e) => {
      const moveBtn = e.target.closest("[data-top10-move]");
      if (moveBtn) {
        const i = parseInt(moveBtn.dataset.index, 10);
        const dir = moveBtn.dataset.top10Move === "up" ? -1 : 1;
        const j = i + dir;
        if (i >= 0 && j >= 0 && i < curationDraft.top10.length && j < curationDraft.top10.length) {
          const tmp = curationDraft.top10[i];
          curationDraft.top10[i] = curationDraft.top10[j];
          curationDraft.top10[j] = tmp;
          renderTop10Editor();
        }
        return;
      }
      const removeBtn = e.target.closest("[data-top10-remove]");
      if (removeBtn) {
        const i = parseInt(removeBtn.dataset.top10Remove, 10);
        if (i >= 0) { curationDraft.top10.splice(i, 1); renderTop10Editor(); }
      }
    });
    const top10AddBtn = $("#curation-top10-add-btn");
    if (top10AddBtn) top10AddBtn.addEventListener("click", () => {
      const sel = $("#curation-top10-add");
      const slug = sel ? sel.value : "";
      if (!slug) return;
      if (!curationDraft.top10.includes(slug) && curationDraft.top10.length < 10) {
        curationDraft.top10.push(slug);
        renderTop10Editor();
      }
    });
    if (curationForm) curationForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hint = $("#curation-hint");
      if (curationFeatured) curationDraft.featuredSlug = curationFeatured.value;
      if (curationPicks) curationDraft.ownersPicks = $$('input[type="checkbox"]:checked', curationPicks).map((el) => el.value);
      try {
        await saveSettings({ site: {
          featuredSlug: curationDraft.featuredSlug,
          ownersPicks: curationDraft.ownersPicks.slice(0, 24),
          top10: curationDraft.top10.slice(0, 10),
        } });
        fillSettingsForms();
        setHint(hint, "Curation saved.", "ok");
        toast("Curation saved.");
      } catch (error) { setHint(hint, (error && error.message) || "Could not save curation.", "error"); }
    });

    /* ---------------- site controls ---------------- */
    const siteForm = $("#site-form");
    if (siteForm) siteForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hint = $("#site-hint");
      const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
      const activeEl = $("#banner-active");
      try {
        await saveSettings({ site: {
          heroTitle: val("site-hero-title"),
          heroSubtitle: val("site-hero-subtitle"),
          banner: {
            active: !!(activeEl && activeEl.checked),
            text: val("banner-text"),
            linkLabel: val("banner-link-label"),
            linkUrl: val("banner-link-url"),
          },
        } });
        fillSettingsForms();
        setHint(hint, "Site controls saved.", "ok");
        toast("Site controls saved.");
      } catch (error) { setHint(hint, (error && error.message) || "Could not save site controls.", "error"); }
    });

    /* ---------------- profile ---------------- */
    const profileForm = $("#profile-form");
    if (profileForm) profileForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hint = $("#profile-hint");
      const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
      try {
        await saveSettings({ profile: {
          name: val("profile-name"),
          avatar: val("profile-avatar"),
          tagline: val("profile-tagline"),
          signature: val("profile-signature"),
        } });
        fillSettingsForms();
        setHint(hint, "Profile saved.", "ok");
        toast("Profile saved.");
      } catch (error) { setHint(hint, (error && error.message) || "Could not save profile.", "error"); }
    });

    /* ---------------- comment moderation ---------------- */
    const moderationList = $("#moderation-list");
    if (moderationList) moderationList.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-comment-action]");
      if (!btn) return;
      const id = btn.dataset.commentId;
      const action = btn.dataset.commentAction;
      const item = comments.find((c) => c.id === id);
      if (!item) return;
      try {
        if (action === "delete") {
          if (!safeConfirm("Delete this comment permanently?")) return;
          await deleteComment(id);
          toast("Comment deleted.");
        } else if (action === "pin") {
          await moderateComment(id, { pinned: !item.pinned });
          toast(item.pinned ? "Comment unpinned." : "Comment pinned.");
        } else if (action === "feature") {
          await moderateComment(id, { featured: !item.featured });
          toast(item.featured ? "Comment unfeatured." : "Comment featured.");
        } else if (action === "hide") {
          await moderateComment(id, { hidden: !item.hidden });
          toast(item.hidden ? "Comment visible again." : "Comment hidden.");
        }
        await refreshComments();
        if (isOwnerUi()) refreshActivity();
      } catch (error) { toast((error && error.message) || "Could not moderate this comment."); }
    });
    const moderationForm = $("#moderation-form");
    if (moderationForm) moderationForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hint = $("#moderation-hint");
      const bannedEl = $("#banned-words");
      const raw = bannedEl ? bannedEl.value : "";
      const words = [];
      raw.split(/[\n,]+/).forEach((part) => {
        const w = part.trim().toLowerCase().slice(0, 40);
        if (w && !words.includes(w) && words.length < 60) words.push(w);
      });
      try {
        await saveSettings({ moderation: { bannedWords: words } });
        fillSettingsForms();
        setHint(hint, "Comment filters saved.", "ok");
        toast("Comment filters saved.");
      } catch (error) { setHint(hint, (error && error.message) || "Could not save comment filters.", "error"); }
    });
    const commentsRefresh = $("#comments-refresh");
    if (commentsRefresh) commentsRefresh.addEventListener("click", async () => { await refreshComments(); toast("Comments refreshed."); });

    /* ---------------- access management ---------------- */
    const adminForm = $("#admin-form"), adminEmail = $("#admin-email"), adminRole = $("#admin-role"), adminHint = $("#admin-hint"), adminList = $("#studio-admins");
    if (adminRole) adminRole.addEventListener("change", () => {
      const fs = $("#admin-perms-fieldset");
      if (fs) fs.disabled = adminRole.value === "owner";
    });
    if (adminForm) adminForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwnerUi()) { setHint(adminHint, "Only the site owner can manage access.", "error"); return; }
      const email = adminEmail ? adminEmail.value.trim().toLowerCase() : "";
      if (!email) { setHint(adminHint, "Enter a Google account email.", "error"); return; }
      const role = adminRole ? adminRole.value : "admin";
      const permissions = $$('input[name="admin-perm"]:checked', adminForm).map((el) => el.value);
      try {
        await appointSiteAdmin(email, role, role === "admin" ? permissions : undefined);
        adminForm.reset();
        if (adminRole) adminRole.dispatchEvent(new Event("change"));
        setHint(adminHint, role === "owner" ? "Owner access added." : "Admin access added.", "ok");
        await refreshAdmins();
        refreshActivity();
      } catch (error) { setHint(adminHint, (error && error.message) || "Could not add access.", "error"); }
    });
    if (adminList) {
      adminList.addEventListener("click", async (e) => {
        if (!isOwnerUi()) return;
        const suspendBtn = e.target.closest("[data-suspend-admin]");
        if (suspendBtn) {
          const email = suspendBtn.dataset.suspendAdmin;
          const wasSuspended = suspendBtn.dataset.suspended === "1";
          try {
            await updateSiteAdmin({ email, suspended: !wasSuspended });
            toast(wasSuspended ? "Access reactivated." : "Access suspended.");
            await refreshAdmins();
            refreshActivity();
          } catch (error) { toast((error && error.message) || "Could not update access."); }
          return;
        }
        const removeBtn = e.target.closest("[data-remove-admin]");
        if (removeBtn) {
          const email = removeBtn.dataset.removeAdmin;
          if (!safeConfirm("Remove site access for " + email + "?")) return;
          try { await removeSiteAdmin(email); await refreshAdmins(); refreshActivity(); toast("Site access removed."); }
          catch (error) { toast((error && error.message) || "Could not remove access."); }
        }
      });
      adminList.addEventListener("change", async (e) => {
        const cb = e.target.closest("[data-admin-perm]");
        if (!cb || !isOwnerUi()) return;
        const row = cb.closest("[data-admin-email]");
        if (!row) return;
        const email = row.dataset.adminEmail;
        const permissions = $$("[data-admin-perm]", row).filter((el) => el.checked).map((el) => el.dataset.adminPerm);
        try {
          await updateSiteAdmin({ email, permissions });
          toast("Permissions updated.");
          await refreshAdmins();
          refreshActivity();
        } catch (error) { toast((error && error.message) || "Could not update permissions."); await refreshAdmins(); }
      });
    }

    /* ---------------- analytics / activity refresh ---------------- */
    const analyticsRefresh = $("#analytics-refresh");
    if (analyticsRefresh) analyticsRefresh.addEventListener("click", async () => { await refreshAnalytics(); toast("Analytics refreshed."); });
    const activityRefresh = $("#activity-refresh");
    if (activityRefresh) activityRefresh.addEventListener("click", async () => { await refreshActivity(); toast("Activity refreshed."); });

    /* ---------------- backup & restore ---------------- */
    const backupJson = $("#backup-json"), backupHint = $("#backup-hint");
    const backupExport = $("#backup-export");
    if (backupExport) backupExport.addEventListener("click", async () => {
      if (!isOwnerUi()) return;
      try { await refreshPosts(); } catch (e) { /* ignore */ }
      const settings = getSiteSettings();
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        site: settings.site,
        profile: settings.profile,
        moderation: settings.moderation,
        posts: studioPosts.map((p) => ({
          slug: p.slug, title: p.title, excerpt: p.excerpt, content: p.content, category: p.category,
          video: p.video || "", youtube: p.youtube || "", poster: p.poster || "", duration: p.duration || 0,
          date: p.date, status: p.trashed ? "draft" : (p.status || "published"), scheduledAt: p.scheduledAt || "",
          author: p.author || "", cover: p.cover || "cover-1", glyph: p.glyph || "VX", likes: p.likes || 0,
        })),
      };
      const json = JSON.stringify(payload, null, 2);
      if (backupJson) backupJson.value = json;
      try {
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "vox-backup-" + new Date().toISOString().slice(0, 10) + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
        setHint(backupHint, "Backup exported. Keep the JSON file somewhere safe.", "ok");
      } catch (e) {
        setHint(backupHint, "Backup prepared below. Copy the JSON to keep it safe.", "ok");
      }
      toast("Backup prepared.");
    });
    const MAX_BACKUP_CHARS = 1900000, MAX_BACKUP_FILE = 2500000;
    const isPlainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    const backupFile = $("#backup-file");
    if (backupFile) backupFile.addEventListener("change", async () => {
      const file = backupFile.files && backupFile.files[0];
      if (!file) return;
      if (Number(file.size) > MAX_BACKUP_FILE) {
        setHint(backupHint, "That backup file is too large to restore (2 MB limit).", "error");
        return;
      }
      try {
        const text = typeof file.text === "function"
          ? await file.text()
          : await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ""));
              reader.onerror = () => reject(new Error("Could not read that file."));
              reader.readAsText(file);
            });
        if (text.length > MAX_BACKUP_CHARS) { setHint(backupHint, "That backup file is too large to restore (2 MB limit).", "error"); return; }
        if (backupJson) backupJson.value = text;
        setHint(backupHint, "Backup file loaded. Choose Restore backup to apply it.", "ok");
      } catch (error) { setHint(backupHint, (error && error.message) || "Could not read that file.", "error"); }
    });
    const backupRestore = $("#backup-restore");
    if (backupRestore) backupRestore.addEventListener("click", async () => {
      if (!isOwnerUi()) { setHint(backupHint, "Only the site owner can restore a backup.", "error"); return; }
      const raw = backupJson ? backupJson.value.trim() : "";
      if (!raw) { setHint(backupHint, "Paste a backup or choose a JSON file first.", "error"); return; }
      if (raw.length > MAX_BACKUP_CHARS) { setHint(backupHint, "That backup is too large to restore (2 MB limit).", "error"); return; }
      let payload;
      try { payload = JSON.parse(raw); } catch (e) { setHint(backupHint, "That backup is not valid JSON.", "error"); return; }
      if (!isPlainObj(payload)) {
        setHint(backupHint, "That file is not a VOX backup.", "error");
        return;
      }
      if (payload.posts !== undefined && !Array.isArray(payload.posts)) {
        setHint(backupHint, "That backup’s posts list is invalid.", "error");
        return;
      }
      for (const key of ["site", "profile", "moderation"]) {
        if (payload[key] !== undefined && !isPlainObj(payload[key])) {
          setHint(backupHint, "That backup’s " + key + " settings are invalid.", "error");
          return;
        }
      }
      if (!Array.isArray(payload.posts) && !isPlainObj(payload.site) && !isPlainObj(payload.profile) && !isPlainObj(payload.moderation)) {
        setHint(backupHint, "That file does not contain any posts or settings.", "error");
        return;
      }
      try {
        const res = await restoreBackup(payload);
        const parts = [];
        parts.push("Restored " + (Number(res.imported) || 0) + " post" + ((Number(res.imported) || 0) === 1 ? "" : "s"));
        if (Number(res.skipped)) parts.push("skipped " + Number(res.skipped));
        if (Array.isArray(res.changed) && res.changed.length) parts.push("updated " + res.changed.join(", "));
        setHint(backupHint, parts.join(" · ") + ".", "ok");
        toast("Backup restored.");
        await loadWorkspace();
      } catch (error) { setHint(backupHint, (error && error.message) || "Could not restore this backup.", "error"); }
    });

    /* ---------------- media library events ---------------- */
    if (mediaFileInput) mediaFileInput.addEventListener("change", handleMediaFileChosen);
    if (mediaPosterInput) mediaPosterInput.addEventListener("change", () => {
      const file = mediaPosterInput.files && mediaPosterInput.files[0];
      if (!file) return;
      if (!MEDIA_POSTER_TYPES.includes(String(file.type || "").toLowerCase()) || Number(file.size) > MEDIA_MAX_POSTER_BYTES) {
        mediaPosterInput.value = "";
        setHint(mediaUploadHint, "Poster must be a JPEG, PNG or WebP image up to 4 MB.", "error");
      }
    });
    if (mediaUploadBtn) mediaUploadBtn.addEventListener("click", startMediaUpload);
    if (mediaCancelBtn) mediaCancelBtn.addEventListener("click", () => {
      if (!uploadingMedia) return;
      uploadAbort = true;
      if (uploadAbortController) { try { uploadAbortController.abort(); } catch (e) { /* ignore */ } }
      setHint(mediaUploadHint, "Cancelling upload…", "");
    });
    if (mediaRefreshBtn) mediaRefreshBtn.addEventListener("click", async () => {
      const ok = await refreshMedia();
      if (ok) toast("Media library refreshed.");
    });
    if (mediaTitle) mediaTitle.addEventListener("input", () => {
      if (mediaUploadHint && mediaUploadHint.classList.contains("error")) {
        mediaUploadHint.textContent = "";
        mediaUploadHint.classList.remove("error");
      }
    });
    if (mediaLibraryEl) {
      mediaLibraryEl.addEventListener("click", async (e) => {
        const postBtn = e.target.closest("[data-media-post]");
        if (postBtn) {
          const item = mediaItems.find((it) => it.id === postBtn.dataset.mediaPost);
          if (item) createPostFromMedia(item);
          return;
        }
        const delBtn = e.target.closest("[data-media-delete]");
        if (!delBtn) return;
        if (!canUseStudio() || !can("delete")) { toast("Delete permission is required."); return; }
        const id = delBtn.dataset.mediaDelete;
        const item = mediaItems.find((it) => it.id === id);
        if (!item) return;
        if (!safeConfirm("Delete “" + (item.title || "this video") + "” from the media server? Posts already using it will stop playing.")) return;
        delBtn.disabled = true;
        try {
          await deleteMedia(id);
          mediaItems = mediaItems.filter((it) => it.id !== id);
          renderMedia();
          toast("Video deleted from the library.");
          if (isOwnerUi()) refreshActivity();
        } catch (error) {
          delBtn.disabled = false;
          toast((error && error.message) || "Could not delete this video.");
        }
      });
    }

    /* ---------------- external events ---------------- */
    window.addEventListener("vox:owner-change", render);
    window.addEventListener("vox:auth-change", render);
    window.addEventListener("vox:posts-change", () => { if (canUseStudio()) refreshPosts(); });
    window.addEventListener("storage", (e) => {
      if (e.key === "vox_owner_session" || e.key === "vox_user_session") render();
    });

    activateTab("overview");
    render();
  }

  document.addEventListener("DOMContentLoaded", initStudio);
})();
