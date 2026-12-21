/* VOX — about page: contact form (opens the visitor's email app) */
(function () {
  "use strict";
  const A = window.VoxApp;
  const { $, CFG, toast } = A;

  function initContactForm() {
    const form = $("#contact-form");
    if (!form) return;
    const hint = $("#contact-hint");
    const fields = {
      name: $("#contact-name"),
      email: $("#contact-email"),
      topic: $("#contact-topic"),
      message: $("#contact-message"),
    };

    form.addEventListener("input", (e) => {
      if (e.target.classList) e.target.classList.remove("invalid");
      if (hint && hint.classList.contains("error")) { hint.textContent = ""; hint.classList.remove("error"); }
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = fields.name.value.trim();
      const email = fields.email.value.trim();
      const topic = fields.topic.value || "General question";
      const message = fields.message.value.trim();

      const checks = [
        [fields.name, name.length >= 2],
        [fields.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)],
        [fields.topic, !!topic],
        [fields.message, message.length >= 5],
      ];
      let ok = true, firstBad = null;
      checks.forEach(([el, valid]) => {
        if (!el) return;
        el.classList.toggle("invalid", !valid);
        el.setAttribute("aria-invalid", String(!valid));
        if (!valid) { ok = false; if (!firstBad) firstBad = el; }
      });
      if (!ok) {
        if (hint) { hint.textContent = "Please add your name, a valid email and a short message."; hint.classList.add("error"); hint.classList.remove("ok"); }
        if (firstBad) firstBad.focus();
        return;
      }

      const subject = topic + " — message from " + name;
      const body = message + "\n\n— " + name + "\n" + email;
      const href = "mailto:" + (CFG.email || "") + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
      window.location.href = href;
      if (hint) {
        hint.textContent = "Your email app should open with the message ready to send. If it doesn't, copy the address above and email " + (CFG.email || "") + " directly.";
        hint.classList.remove("error");
        hint.classList.add("ok");
      }
      toast("Opening your email app…");
      fields.message.value = "";
    });
  }

  document.addEventListener("DOMContentLoaded", initContactForm);
})();
