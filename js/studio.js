/* VOX — owner studio: sign-in gate + owner-only post composer */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, initials, ownerName, isOwner, hasStudioAccess, isSiteOwner, siteRole, ownerLogout,
    currentUser, signOutUser, mountGoogleButton, refreshSiteRole,
    customPosts, addCustomPost, deleteCustomPost, publishSitePost, deleteSitePost,
    listSiteAdmins, appointSiteAdmin, removeSiteAdmin, toast, observeReveals, ICON,
  } = A;

  async function initStudio() {
    await A.loadSharedPosts();
    await refreshSiteRole();
    // Opening the studio URL directly while signed out should land on the public home page.
    // The footer's "Owner studio" link adds ?login=1 to open the sign-in screen intentionally.
    const params = new URLSearchParams(window.location.search);
    const wantsLogin = params.get("login") === "1" || window.location.hash === "#login";
    if (!hasStudioAccess() && !wantsLogin) {
      window.location.replace("index.html");
      return;
    }
    const gate = $("#owner-gate"), panel = $("#studio-panel");
    const googleSlot = $("#owner-google-slot"), googleHint = $("#owner-google-hint"), googleSignout = $("#owner-google-signout");
    const logoutBtn = $("#owner-logout");
    const postForm = $("#post-form"), postHint = $("#post-hint");
    const listEl = $("#studio-posts"), emptyEl = $("#studio-posts-empty");
    if (!gate || !panel) return;
    if (googleSlot) mountGoogleButton(googleSlot);

    function fillOwnerName() {
      $$("[data-owner-name]").forEach((el) => { el.textContent = ownerName; });
      $$("[data-owner-initials]").forEach((el) => { el.textContent = initials(ownerName); });
    }

    let adminTotal = null;
    function renderStats() {
      const set = (id, val) => {
        const el = document.getElementById(id);
        if (!el) return;
        const v = String(val);
        if (el.dataset.v !== v) {
          el.dataset.v = v;
          el.textContent = v;
          el.classList.remove("pop");
          void el.offsetWidth;
          el.classList.add("pop");
        }
      };
      set("stat-posts", customPosts().length);
      set("stat-admins", adminTotal === null ? "—" : adminTotal);
      set("stat-role-value", siteRole() === "admin" ? "Admin" : (isSiteOwner() ? "Owner" : "—"));
    }

    function renderPosts() {
      if (!listEl) return;
      const posts = customPosts();
      if (emptyEl) emptyEl.hidden = posts.length > 0;
      listEl.innerHTML = posts.map((p) => `
        <li class="studio-post" data-post="${esc(p.slug)}" data-shared="${p.shared ? "1" : "0"}">
          <div class="studio-post-main">
            <span class="tag tag-static" data-cat="${esc(p.category)}">${esc(p.category)}</span>
            <strong><a href="post.html?slug=${esc(p.slug)}">${esc(p.title)}</a></strong>
            <span class="studio-post-meta">${fmtDate(p.date)} · ${p.video ? "Video" : "Text post"}</span>
          </div>
          <div class="studio-post-actions">
            <a class="btn btn-ghost btn-sm" href="post.html?slug=${esc(p.slug)}">View</a>
            <button class="icon-btn" type="button" data-delete-post="${esc(p.slug)}" aria-label="Delete ${esc(p.title)}">${ICON.trash}</button>
          </div>
        </li>`).join("");
    }

    function render() {
      const owner = hasStudioAccess();
      document.body.dataset.role = isSiteOwner() ? "owner" : (siteRole() === "admin" ? "admin" : "visitor");
      const modePill = $("#studio-mode-pill");
      if (modePill) modePill.textContent = siteRole() === "admin" ? "Admin workspace" : "Owner workspace";
      gate.hidden = owner;
      panel.hidden = !owner;
      const adminCard = $("#owner-admin-card");
      if (adminCard) adminCard.hidden = !isSiteOwner();
      const ownerLogo = $("#owner-tech-logo");
      if (ownerLogo) ownerLogo.hidden = !isOwner();
      const roleLabel = $("#studio-role-label");
      if (roleLabel) roleLabel.textContent = siteRole() === "admin" ? "Admin · publishing access" : "Owner · full access";
      fillOwnerName();
      if (siteRole() === "admin") {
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
          googleHint.textContent = user ? "Signed in as " + user.name + " — that Google account isn’t the VOX owner." : "";
          googleHint.classList.remove("error", "ok");
        }
        if (googleSignout) googleSignout.hidden = !user;
      }
      if (owner) { renderPosts(); renderStats(); observeReveals(panel); if (isSiteOwner()) renderAdmins(); }
    }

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

    if (postForm) {
      postForm.addEventListener("input", (e) => {
        if (e.target.classList) e.target.classList.remove("invalid");
        if (postHint && postHint.classList.contains("error")) { postHint.textContent = ""; postHint.classList.remove("error", "pop"); }
      });
      postForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!hasStudioAccess()) {
          render();
          if (postHint) { postHint.textContent = "Sign in with an appointed Google admin account to publish shared posts."; postHint.classList.add("error"); postHint.classList.remove("ok"); }
          toast("Google admin access is required.");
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
          if (postHint) { postHint.textContent = message; postHint.classList.add("error"); postHint.classList.remove("ok"); }
          return;
        }
        try {
          const post = await publishSitePost(data);
          postForm.reset();
          renderPosts();
          if (postHint) {
            postHint.innerHTML = `Published for everyone! <a href="post.html?slug=${encodeURIComponent(post.slug)}">View “${esc(post.title)}”</a>`;
            postHint.classList.remove("error"); postHint.classList.add("ok", "pop");
          }
          toast("Post published for everyone.");
        } catch (error) {
          const message = error.message || "Could not publish this post.";
          if (postHint) { postHint.textContent = message; postHint.classList.add("error"); postHint.classList.remove("ok"); }
          toast(message);
        }
      });
    }

    if (listEl) {
      listEl.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-delete-post]");
        if (!btn) return;
        if (!hasStudioAccess()) { render(); toast("Google admin access is required."); return; }
        const slug = btn.dataset.deletePost;
        const post = customPosts().find((p) => p.slug === slug);
        if (!post) return;
        if (!window.confirm("Delete “" + post.title + "” from the site? This cannot be undone.")) return;
        try {
          if (post.shared) { await deleteSitePost(slug); toast("Post deleted from the site."); }
          else {
            const result = deleteCustomPost(slug);
            if (!result.ok) throw new Error(result.error || "Could not delete this local post.");
            toast("Old local post deleted from this browser.");
          }
          renderPosts();
        } catch (error) { toast(error.message || "Could not delete this post."); }
      });
    }

    const adminForm = $("#admin-form"), adminEmail = $("#admin-email"), adminRole = $("#admin-role"), adminHint = $("#admin-hint"), adminList = $("#studio-admins");
    async function renderAdmins() {
      if (!adminList || !isSiteOwner()) return;
      try {
        const admins = await listSiteAdmins();
        adminTotal = admins.length;
        renderStats();
        adminList.innerHTML = admins.map((item) => `<li><span class="admin-email">${esc(item.email)} · ${item.role === "owner" ? "Owner" : "Site admin"}</span><button class="btn btn-ghost btn-sm" type="button" data-remove-admin="${esc(item.email)}">Remove</button></li>`).join("");
      } catch (error) {
        if (adminHint) { adminHint.textContent = error.message || "Could not load admins."; adminHint.classList.add("error"); }
      }
    }
    if (adminForm) adminForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = adminEmail ? adminEmail.value.trim().toLowerCase() : "";
      if (!email) return;
      try {
        const role = adminRole ? adminRole.value : "admin";
        await appointSiteAdmin(email, role);
        adminForm.reset();
        if (adminHint) { adminHint.textContent = role === "owner" ? "Owner access added." : "Admin appointed."; adminHint.classList.remove("error"); adminHint.classList.add("ok"); }
        await renderAdmins();
      } catch (error) {
        if (adminHint) { adminHint.textContent = error.message || "Could not appoint admin."; adminHint.classList.add("error"); adminHint.classList.remove("ok"); }
      }
    });
    if (adminList) adminList.addEventListener("click", async (e) => {
      const button = e.target.closest("[data-remove-admin]");
      if (!button || !isSiteOwner()) return;
      const email = button.dataset.removeAdmin;
      if (!window.confirm("Remove site access for " + email + "?")) return;
      try { await removeSiteAdmin(email); await renderAdmins(); toast("Site access removed."); }
      catch (error) { toast(error.message || "Could not remove admin."); }
    });

    window.addEventListener("vox:owner-change", render);
    window.addEventListener("vox:auth-change", render);
    window.addEventListener("vox:posts-change", renderPosts);
    window.addEventListener("storage", (e) => {
      if (e.key === "vox_owner_session" || e.key === "vox_user_session") render();
    });
    render();
  }

  document.addEventListener("DOMContentLoaded", initStudio);
})();
