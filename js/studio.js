/* VOX — owner studio: sign-in gate + owner-only post composer */
(function () {
  "use strict";
  const A = window.VoxApp;
  const {
    $, $$, esc, fmtDate, initials, ownerName, isOwner, ownerLogin, ownerLogout,
    currentUser, signOutUser, mountGoogleButton,
    customPosts, addCustomPost, deleteCustomPost, toast, observeReveals, ICON,
  } = A;

  function initStudio() {
    // Opening the studio URL directly while signed out should land on the public home page.
    // The footer's "Owner studio" link adds ?login=1 to open the sign-in screen intentionally.
    const params = new URLSearchParams(window.location.search);
    const wantsLogin = params.get("login") === "1" || window.location.hash === "#login";
    if (!isOwner() && !wantsLogin) {
      window.location.replace("index.html");
      return;
    }
    const gate = $("#owner-gate"), panel = $("#studio-panel");
    const loginForm = $("#owner-login-form"), passEl = $("#owner-passphrase"), loginHint = $("#owner-login-hint");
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

    function renderPosts() {
      if (!listEl) return;
      const posts = customPosts();
      if (emptyEl) emptyEl.hidden = posts.length > 0;
      listEl.innerHTML = posts.map((p) => `
        <li class="studio-post" data-post="${esc(p.slug)}">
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
      const owner = isOwner();
      gate.hidden = owner;
      panel.hidden = !owner;
      fillOwnerName();
      if (!owner) {
        const user = currentUser();
        if (googleHint) {
          googleHint.hidden = !user;
          googleHint.textContent = user ? "Signed in as " + user.name + " — that Google account isn’t the VOX owner." : "";
          googleHint.classList.remove("error", "ok");
        }
        if (googleSignout) googleSignout.hidden = !user;
      }
      if (owner) { renderPosts(); observeReveals(panel); }
    }

    if (loginForm) {
      loginForm.addEventListener("input", () => {
        if (loginHint) { loginHint.textContent = ""; loginHint.classList.remove("error", "ok"); }
      });
      loginForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const pass = passEl ? passEl.value : "";
        if (!pass) {
          if (loginHint) { loginHint.textContent = "Enter the owner passphrase."; loginHint.classList.add("error"); loginHint.classList.remove("ok"); }
          if (passEl) passEl.focus();
          return;
        }
        const res = ownerLogin(pass);
        if (res.ok) {
          if (passEl) passEl.value = "";
          if (loginHint) { loginHint.textContent = ""; loginHint.classList.remove("error", "ok"); }
          render();
          toast("Signed in as " + ownerName + ".");
        } else if (loginHint) {
          loginHint.textContent = res.error || "Incorrect passphrase.";
          loginHint.classList.add("error"); loginHint.classList.remove("ok");
          if (passEl) { passEl.value = ""; passEl.focus(); }
        }
      });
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
        if (postHint && postHint.classList.contains("error")) { postHint.textContent = ""; postHint.classList.remove("error"); }
      });
      postForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!isOwner()) {
          render();
          if (postHint) { postHint.textContent = "Only " + ownerName + " can publish posts."; postHint.classList.add("error"); postHint.classList.remove("ok"); }
          toast("Only " + ownerName + " can publish posts.");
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
        const res = addCustomPost(data);
        if (!res.ok) {
          if (postHint) { postHint.textContent = res.error || "Could not publish this post."; postHint.classList.add("error"); postHint.classList.remove("ok"); }
          toast(res.error || "Could not publish this post.");
          return;
        }
        postForm.reset();
        renderPosts();
        if (postHint) {
          postHint.innerHTML = `Published! <a href="post.html?slug=${encodeURIComponent(res.post.slug)}">View “${esc(res.post.title)}”</a>`;
          postHint.classList.remove("error"); postHint.classList.add("ok");
        }
        toast("Post published.");
      });
    }

    if (listEl) {
      listEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-delete-post]");
        if (!btn) return;
        if (!isOwner()) { render(); toast("Only " + ownerName + " can delete posts."); return; }
        const slug = btn.dataset.deletePost;
        const post = customPosts().find((p) => p.slug === slug);
        if (!post) return;
        if (!window.confirm("Delete “" + post.title + "” from this browser? This cannot be undone.")) return;
        const res = deleteCustomPost(slug);
        if (res.ok) { renderPosts(); toast("Post deleted."); }
        else toast(res.error || "Could not delete this post.");
      });
    }

    window.addEventListener("vox:owner-change", render);
    window.addEventListener("vox:auth-change", render);
    window.addEventListener("storage", (e) => {
      if (e.key === "vox_owner_session" || e.key === "vox_user_session") render();
    });
    render();
  }

  document.addEventListener("DOMContentLoaded", initStudio);
})();
