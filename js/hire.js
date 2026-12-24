/* VOX — hire page: rate estimator, project brief, FAQ accordion */
(function () {
  "use strict";
  const A = window.VoxApp;
  const { $, $$, esc, fmtDate, store, toast, ICON, CFG } = A;

  /* ---------------- rate estimator ---------------- */
  function initRateEstimator() {
    const R = CFG.rates || {};
    const typeEl = $("#rate-type"), usageEl = $("#rate-usage"), wordsEl = $("#rate-words"), rushEl = $("#rate-rush");
    const rangeEl = $("#rate-range"), breakdownEl = $("#rate-breakdown"), wordsOut = $("#rate-words-out");
    if (!typeEl || !usageEl || !wordsEl || !rushEl || !rangeEl) return;

    const cur = R.currency || "$";
    const money = (n) => cur + Math.round(n).toLocaleString("en-US");

    function calc() {
      const words = Math.max(R.minWords || 25, parseInt(wordsEl.value, 10) || 0);
      const tM = (R.typeMult && R.typeMult[typeEl.value]) || 1;
      const uM = (R.usageMult && R.usageMult[usageEl.value]) || 1;
      const rM = (R.rushMult && R.rushMult[rushEl.value]) || 1;
      const base = (R.base || 0) + words * (R.perWord || 0);
      const mid = base * tM * uM * rM;
      const low = Math.round((mid * 0.85) / 5) * 5;
      const high = Math.round((mid * 1.25) / 5) * 5;

      if (wordsOut) wordsOut.textContent = words.toLocaleString("en-US") + " words";
      rangeEl.textContent = money(low) + " – " + money(high);
      if (breakdownEl) {
        breakdownEl.innerHTML = `<strong>${money(base)}</strong> base (${words} words) <span class="sep"></span> × ${tM} type <span class="sep"></span> × ${uM} usage <span class="sep"></span> × ${rM} turnaround`;
      }
      rangeEl.classList.remove("bump");
      void rangeEl.offsetWidth;
      rangeEl.classList.add("bump");
    }

    [typeEl, usageEl, rushEl].forEach((el) => el.addEventListener("change", calc));
    wordsEl.addEventListener("input", calc);
    calc();
  }

  /* ---------------- FAQ accordion ---------------- */
  function initFaq() {
    const items = $$(".faq-item");
    if (!items.length) return;
    const setHeight = (item) => {
      const body = $(".faq-body", item);
      if (body) body.style.maxHeight = item.classList.contains("open") ? body.scrollHeight + "px" : "0px";
    };
    items.forEach((item) => {
      const summary = $("summary", item);
      if (!summary) return;
      summary.setAttribute("aria-expanded", String(item.classList.contains("open")));
      setHeight(item);
      summary.addEventListener("click", (e) => {
        e.preventDefault();
        const willOpen = !item.classList.contains("open");
        items.forEach((other) => {
          if (other === item) return;
          other.classList.remove("open");
          other.removeAttribute("open");
          const s = $("summary", other);
          if (s) s.setAttribute("aria-expanded", "false");
          setHeight(other);
        });
        item.classList.toggle("open", willOpen);
        if (willOpen) item.setAttribute("open", ""); else item.removeAttribute("open");
        summary.setAttribute("aria-expanded", String(willOpen));
        setHeight(item);
      });
    });
    window.addEventListener("resize", () => items.forEach(setHeight));
    window.addEventListener("load", () => items.forEach(setHeight));
  }

  /* ---------------- project brief ---------------- */
  function initBriefForm() {
    const form = $("#brief-form");
    if (!form) return;
    const listEl = $("#brief-list"), successEl = $("#brief-success"), emptyEl = $("#brief-empty"), countEl = $("#brief-count");
    const clamp = (v, max, multiline) => {
      const s = String(v == null ? "" : v);
      return (multiline ? s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "") : s.replace(/[\u0000-\u001f\u007f]/g, " ")).trim().slice(0, max);
    };
    const briefs = () => {
      const raw = store.get("vox_projects", []);
      if (!Array.isArray(raw)) return [];
      return raw.slice(0, 12).filter((b) => b && typeof b === "object" && !Array.isArray(b)).map((b) => ({
        id: clamp(b.id, 40),
        name: clamp(b.name, 80),
        email: clamp(b.email, 120),
        type: clamp(b.type, 40) || "Other",
        usage: clamp(b.usage, 40) || "Not sure yet",
        words: clamp(b.words, 12),
        budget: clamp(b.budget, 40),
        deadline: clamp(b.deadline, 32),
        script: clamp(b.script, 2000, true),
        created: clamp(b.created, 32),
      })).filter((b) => b.id);
    };

    function mailtoFor(b) {
      const subject = "Voice over project: " + b.type + " — " + b.name;
      const lines = [
        "Name: " + b.name,
        "Email: " + b.email,
        "Project type: " + b.type,
        "Usage: " + b.usage,
        "Word count: " + (b.words || "Not sure"),
        "Budget: " + (b.budget || "To discuss"),
        "Deadline: " + (b.deadline || "Flexible"),
        "",
        "Script / description:",
        b.script,
      ];
      return "mailto:" + (CFG.email || "") + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(lines.join("\n"));
    }

    function renderBriefs() {
      const items = briefs();
      if (emptyEl) emptyEl.style.display = items.length ? "none" : "";
      if (countEl) countEl.textContent = items.length ? items.length + (items.length === 1 ? " saved" : " saved") : "Local drafts";
      if (!listEl) return;
      listEl.innerHTML = items.map((b) => {
        const script = String(b.script || "");
        const short = script.length > 220 ? script.slice(0, 220) + "…" : script;
        return `<li class="brief-item" data-id="${esc(b.id)}">
          <div class="brief-top">
            <span class="tag tag-static" data-cat="${esc(b.type)}">${esc(b.type)}</span>
            <time>${fmtDate(b.created)}</time>
          </div>
          <p class="brief-script">${esc(short)}</p>
          <div class="brief-meta">
            <span>${ICON.mic}${esc(b.words ? b.words + " words" : "Word count TBD")}</span>
            <span>${ICON.sparkle}${esc(b.usage)}</span>
            <span>${ICON.clock}${esc(b.deadline ? "Due " + fmtDate(b.deadline) : "Flexible deadline")}</span>
            <span>${ICON.wallet}${esc(b.budget || "Budget open")}</span>
          </div>
          <div class="brief-actions">
            <a class="btn btn-ghost btn-sm" href="${esc(mailtoFor(b))}">${ICON.mail}<span>Send by email</span></a>
            <button class="icon-btn" type="button" data-delete-brief="${esc(b.id)}" aria-label="Remove this brief">${ICON.trash}</button>
          </div>
        </li>`;
      }).join("");
    }
    renderBriefs();

    form.addEventListener("input", (e) => {
      if (!e.target.classList) return;
      e.target.classList.remove("invalid");
      const field = e.target.closest(".field");
      const err = field ? field.querySelector(".field-error") : null;
      if (err) err.textContent = "";
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
      const data = {
        id: "b" + Date.now(),
        name: val("brief-name"),
        email: val("brief-email"),
        type: val("brief-type") || "Other",
        usage: val("brief-usage") || "Not sure yet",
        words: val("brief-words"),
        budget: val("brief-budget"),
        deadline: val("brief-deadline"),
        script: val("brief-script"),
        created: new Date().toISOString(),
      };
      const rules = [
        ["brief-name", data.name.length >= 2, "Please enter your name."],
        ["brief-email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email), "Please enter a valid email address."],
        ["brief-script", data.script.length >= 10, "Add a few words about your script or project (10+ characters)."],
      ];
      let firstBad = null;
      rules.forEach(([id, ok, msg]) => {
        const el = document.getElementById(id);
        if (!el) return;
        const field = el.closest(".field");
        const err = field ? field.querySelector(".field-error") : null;
        el.classList.toggle("invalid", !ok);
        el.setAttribute("aria-invalid", String(!ok));
        if (err) err.textContent = ok ? "" : msg;
        if (!ok && !firstBad) firstBad = el;
      });
      if (firstBad) {
        firstBad.focus();
        firstBad.scrollIntoView({ behavior: A.reduceMotion ? "auto" : "smooth", block: "center" });
        toast("Please fix the highlighted fields.");
        return;
      }

      const items = briefs();
      items.unshift(data);
      store.set("vox_projects", items.slice(0, 12));
      renderBriefs();

      if (successEl) {
        successEl.hidden = false;
        successEl.innerHTML = `
          <div class="success-icon">${ICON.check}</div>
          <div>
            <h3>Brief saved — nice brief, ${esc(data.name.split(" ")[0])}!</h3>
            <p>Your ${esc(data.type.toLowerCase())} project is saved below on this device. To send it to VOX for real, tap the email button — your mail app opens with everything pre-filled.</p>
            <div class="success-actions">
              <a class="btn btn-primary btn-sm" href="${esc(mailtoFor(data))}">${ICON.mail}<span>Send brief by email</span></a>
              <a class="btn btn-ghost btn-sm" href="index.html#videos">${ICON.headphone}<span>Browse videos first</span></a>
            </div>
          </div>`;
        successEl.scrollIntoView({ behavior: A.reduceMotion ? "auto" : "smooth", block: "center" });
      }
      toast("Project brief saved.");
      ["brief-script", "brief-words", "brief-deadline"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
    });

    if (listEl) {
      listEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-delete-brief]");
        if (!btn) return;
        const id = btn.dataset.deleteBrief;
        store.set("vox_projects", briefs().filter((b) => b.id !== id));
        renderBriefs();
        toast("Brief removed.");
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initRateEstimator();
    initFaq();
    initBriefForm();
  });
})();
