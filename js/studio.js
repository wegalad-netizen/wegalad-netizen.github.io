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
  } = A;

  const PERM_LABELS = {
    publish: "Publish & edit",
    delete: "Move to trash",
    moderate: "Moderate comments",
    curate: "Site controls & curation",
  };
  const PERM_LIST = ["publish", "delete", "moderate", "curate"];

  async function initStudio() {
    const gate = $("#owner-gate"), panel = $("#studio-panel");
    if (!gate || !panel) return;

    await loadSharedPosts();
    await refreshSiteRole();

    // Opening the studio URL directly while signed out lands on the public home page.
    // Footer / nav links use ?login=1 to open the sign-in screen intentionally.
    const params = new URLSearchParams(window.location.search);
    const wantsLogin = params.get("login") === "1" || window.location.hash === "#login";
    if (!hasStudioAccess() && !wantsLogin) {
      window.location.replace("index.html");
      return;
    }

    const googleSlot = $("#owner-google-slot"), googleHint = $("#owner-google-hint"), googleSignout = $("#owner-google-signout");
    const logoutBtn = $("#owner-logout");
    const postForm = $("#post-form"), postHint = $("#post-hint");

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
      setText("stat-admins", isSiteOwner() ? (adminTotal === null ? "—" : adminTotal) : "—");
      setText("stat-role-value", siteRole() === "admin" ? "Admin" : (isSiteOwner() ? "Owner" : "—"));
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
        if (isSiteOwner()) { refreshAnalytics(); }
      } else if (name === "comments") {
        refreshComments();
      } else if (name === "system") {
        if (isSiteOwner()) refreshActivity();
      } else if (name === "curation" || name === "site" || name === "profile") {
        fillSettingsForms();
      }
    }

    function applyRoleUI() {
      const owner = isSiteOwner();
      const canCurate = hasPermission("curate");
      const canModerate = hasPermission("moderate");
      const canPublish = hasPermission("publish");
      const canDelete = hasPermission("delete");

      $$(".studio-tab").forEach((btn) => {
        const need = btn.dataset.requires;
        let show = true;
        if (need === "owner") show = owner;
        else if (need === "curate") show = canCurate;
        else if (need === "moderate") show = canModerate;
        btn.hidden = !show;
        if (!show && btn.classList.contains("active")) activateTab("overview");
      });

      const analyticsCard = $("#analytics-card");
      if (analyticsCard) analyticsCard.hidden = !owner;

      const submit = $("#post-submit");
      if (submit) submit.disabled = !canPublish;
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
      const owner = hasStudioAccess();
      const role = siteRole();
      document.body.dataset.role = isSiteOwner() ? "owner" : (role === "admin" ? "admin" : "visitor");
      const modePill = $("#studio-mode-pill");
      if (modePill) modePill.textContent = role === "admin" ? "Admin workspace" : "Owner workspace";

      gate.hidden = owner;
      panel.hidden = !owner;

      const adminCard = $("#owner-admin-card");
      if (adminCard) adminCard.hidden = !isSiteOwner();
      const ownerLogo = $("#owner-tech-logo");
      if (ownerLogo) ownerLogo.hidden = !isOwner();
      const roleLabel = $("#studio-role-label");
      if (roleLabel) roleLabel.textContent = role === "admin" ? "Admin · publishing access" : "Owner · full access";

      fillOwnerName();
      if (role === "admin") {
        const u = currentUser();
        const barName = document.querySelector(".owner-bar-id strong");
        const barAvatar = document.querySelector("[data-owner-initials]");
        if (u && barName) barName.textContent = u.name;
        if (u && barAvatar) barAvatar.textContent = initials(u.name);
      }

      if (!owner) {
        const user = currentUser();
        if (googleHint) {
          googleHint.hidden = !user;
          googleHint.textContent = user ? "Signed in as " + user.name + " — that Google account isn’t on the studio access list." : "";
          googleHint.classList.remove("error", "ok");
        }
        if (googleSignout) googleSignout.hidden = !user;
        // Reset cached workspace data when signed out.
        dataLoaded = false;
        studioPosts = []; admins = []; adminTotal = null; analytics = null; comments = []; commentsLoaded = false; activity = [];
        if (wasUnlocked) {
          resetPostForm();
          window.dispatchEvent(new CustomEvent("vox:studio-signedout"));
        }
      } else {
        if (googleHint) { googleHint.hidden = true; googleHint.textContent = ""; }
        if (googleSignout) googleSignout.hidden = true;
      }

      applyRoleUI();
      if (owner) {
        renderStats();
        renderPosts();
        if (isSiteOwner()) renderAnalytics();
        if (!dataLoaded) {
          dataLoaded = true;
          if (!wasUnlocked && isSiteOwner()) playUnlockAnimation();
          loadWorkspace();
        } else if (!wasUnlocked && isSiteOwner()) {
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
      const canPublish = hasPermission("publish");
      const canDelete = hasPermission("delete");
      const owner = isSiteOwner();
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
      if (!isSiteOwner()) return;
      try {
        const list = await listSiteAdmins();
        admins = Array.isArray(list) ? list : [];
        adminTotal = admins.length;
        renderAdmins();
        renderStats();
      } catch (e) { /* leave last known list */ }
    }

    async function refreshAnalytics() {
      if (!isSiteOwner()) return;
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
      if (!hasPermission("moderate")) return;
      try {
        const list = await listAllComments();
        comments = Array.isArray(list) ? list : [];
        commentsLoaded = true;
        renderModeration();
        renderStats();
      } catch (e) { /* leave last known list */ }
    }

    async function refreshActivity() {
      if (!isSiteOwner()) return;
      try {
        const list = await listActivity(60);
        activity = Array.isArray(list) ? list : [];
        renderActivity();
      } catch (e) { /* leave last known list */ }
    }

    async function loadWorkspace() {
      const tasks = [refreshPosts(), refreshSettings()];
      if (hasPermission("moderate")) tasks.push(refreshComments());
      if (isSiteOwner()) tasks.push(refreshAdmins(), refreshAnalytics(), refreshActivity());
      await Promise.allSettled(tasks);
      fillSettingsForms();
      if (hasPermission("moderate")) await refreshComments();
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
        if (!hasStudioAccess()) {
          render();
          setHint(postHint, "Sign in with an appointed Google admin account to publish posts.", "error");
          toast("Google admin access is required.");
          return;
        }
        if (!hasPermission("publish")) {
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
          if (!hasPermission("publish")) { toast("Publish permission is required."); return; }
          const post = studioPosts.find((p) => p.slug === editBtn.dataset.editPost);
          if (post) startEditPost(post);
          return;
        }
        const trashBtn = e.target.closest("[data-delete-post]");
        if (trashBtn) {
          if (!hasStudioAccess()) { render(); toast("Google admin access is required."); return; }
          if (!hasPermission("delete")) { toast("Trash permission is required."); return; }
          const slug = trashBtn.dataset.deletePost;
          const post = studioPosts.find((p) => p.slug === slug);
          if (!post) return;
          if (!safeConfirm("Move “" + (post.title || slug) + "” to Trash? You can restore it later.")) return;
          try {
            await deleteSitePost(slug);
            if (editingSlug === slug) resetPostForm();
            await refreshPosts();
            if (isSiteOwner()) refreshActivity();
            toast("Moved to Trash.");
          } catch (error) { toast((error && error.message) || "Could not move this post to Trash."); }
          return;
        }
        const restoreBtn = e.target.closest("[data-restore-post]");
        if (restoreBtn) {
          if (!isSiteOwner()) { toast("Only the site owner can restore posts."); return; }
          const slug = restoreBtn.dataset.restorePost;
          try { await restoreSitePost(slug); await refreshPosts(); if (isSiteOwner()) refreshActivity(); toast("Post restored."); }
          catch (error) { toast((error && error.message) || "Could not restore this post."); }
          return;
        }
        const purgeBtn = e.target.closest("[data-purge-post]");
        if (purgeBtn) {
          if (!isSiteOwner()) { toast("Only the site owner can permanently delete posts."); return; }
          const slug = purgeBtn.dataset.purgePost;
          if (!safeConfirm("Permanently delete “" + postTitle(slug) + "”? This cannot be undone.")) return;
          try { await purgeSitePost(slug); await refreshPosts(); if (isSiteOwner()) refreshActivity(); toast("Post permanently deleted."); }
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
        if (isSiteOwner()) refreshActivity();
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
      if (!isSiteOwner()) { setHint(adminHint, "Only the site owner can manage access.", "error"); return; }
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
        if (!isSiteOwner()) return;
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
        if (!cb || !isSiteOwner()) return;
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
      if (!isSiteOwner()) return;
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
      if (!isSiteOwner()) { setHint(backupHint, "Only the site owner can restore a backup.", "error"); return; }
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

    /* ---------------- external events ---------------- */
    window.addEventListener("vox:owner-change", render);
    window.addEventListener("vox:auth-change", render);
    window.addEventListener("vox:posts-change", () => { if (hasStudioAccess()) refreshPosts(); });
    window.addEventListener("storage", (e) => {
      if (e.key === "vox_owner_session" || e.key === "vox_user_session") render();
    });

    activateTab("overview");
    render();
  }

  document.addEventListener("DOMContentLoaded", initStudio);
})();
